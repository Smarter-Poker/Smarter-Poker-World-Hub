import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hydrateNumericAutoInferredMetaAds, loadAutoInferredMetaAdMappings } from '../src/lib/meta/adCreativeRoi.mjs';
import { formatTopDbBlocker, alertFixLines } from '../src/lib/dailyDigest/render.mjs';
import { isStaleBundleTdzError, tryStaleBundleTdzReload } from '../src/lib/chunkRecovery.js';

function makeMockSupabase({ rows = [], updates = [] } = {}) {
  return {
    from(table) {
      assert.equal(table, 'club_invite_ad_offer_map');
      return {
        select() {
          const state = { source: null };
          const chain = {
            eq(col, val) {
              if (col === 'source') state.source = val;
              return chain;
            },
            gte() { return chain; },
            order() { return chain; },
            limit() {
              const filtered = state.source ? rows.filter((r) => r.source === state.source) : rows;
              return Promise.resolve({ data: filtered, error: null });
            },
          };
          return chain;
        },
        update(payload) {
          const filters = {};
          const chain = {
            eq(col, val) {
              filters[col] = val;
              if (Object.keys(filters).length >= 2) {
                updates.push({ payload, filters: { ...filters } });
                return Promise.resolve({ error: null });
              }
              return chain;
            },
          };
          return chain;
        },
      };
    },
  };
}

test('hydrateNumericAutoInferredMetaAds hydrates numeric auto_inferred rows and NEVER touches operator rows', async () => {
  const updates = [];
  const supabase = makeMockSupabase({
    rows: [
      {
        ad_or_campaign_id: '120249467533800539',
        label: '120249467533780539',
        offer_type: 'chips25',
        source: 'auto_inferred',
        created_at: new Date().toISOString(),
      },
      {
        ad_or_campaign_id: '120249378368230539',
        label: '120249378368230539',
        offer_type: 'chips25',
        source: 'operator',
        created_at: new Date().toISOString(),
      },
    ],
    updates,
  });

  const fetchedUrls = [];
  const fetchImpl = async (url) => {
    fetchedUrls.push(url);
    return {
      ok: true,
      async json() {
        return { id: '120249467533800539', name: 'Nightly $35 Tournament Ticket Ad' };
      },
    };
  };

  const items = await loadAutoInferredMetaAdMappings(supabase, {
    fetchImpl,
    accessToken: 'test-token',
  });

  assert.equal(fetchedUrls.length, 1);
  assert.match(fetchedUrls[0], /120249467533800539/);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].filters.ad_or_campaign_id, '120249467533800539');
  assert.equal(updates[0].filters.source, 'auto_inferred');
  assert.equal(updates[0].payload.label, 'Nightly $35 Tournament Ticket Ad');
  assert.equal(updates[0].payload.offer_type, 'ticket35');
  assert.equal(items[0].label, 'Nightly $35 Tournament Ticket Ad');
  assert.equal(items[0].offerType, 'ticket35');
});

test('hydrateNumericAutoInferredMetaAds skips non-numeric labels and fails silently without token', async () => {
  const updates = [];
  const supabase = makeMockSupabase({ updates });
  const res = await hydrateNumericAutoInferredMetaAds(supabase, {
    rows: [{ adId: '120249467533800539', label: 'Already Named Ad', offerType: 'chips25', source: 'auto_inferred' }],
    fetchImpl: async () => { throw new Error('should not fetch'); },
    accessToken: 'test-token',
  });
  assert.deepEqual(res, { hydrated: [], checked: 0 });
  assert.equal(updates.length, 0);
});

test('formatTopDbBlocker and alertFixLines surface db_activity_snapshot top blocker cleanly without em dashes', () => {
  const snapshot = [
    {
      pid: 4242,
      state: 'active',
      wait_event_type: 'Lock',
      wait_event: 'relation',
      age_s: 14.2,
      query_prefix: 'DELETE FROM public.operational_alert_events WHERE id = ANY($1)',
    },
  ];
  const formatted = formatTopDbBlocker(snapshot);
  assert.equal(
    formatted,
    '[Top blocker: Lock:relation (14.2s): DELETE FROM public.operational_alert_events WHERE id = ANY($1)]',
  );
  assert.ok(!formatted.includes('\u2014'), 'must not contain em dashes');

  const lines = alertFixLines({
    fixes: [
      {
        alertname: 'fn_ca_post_commit_lag_watch',
        total: 1,
        verified: 0,
        recovered: 1,
        fixes: [],
        db_activity_snapshot: snapshot,
      },
    ],
  });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\[Top blocker: Lock:relation \(14\.2s\): DELETE FROM public\.operational_alert_events/);
});

test('isStaleBundleTdzError detects Chrome/Firefox/Safari TDZ errors and rejects ordinary errors', () => {
  assert.equal(isStaleBundleTdzError(new ReferenceError("Cannot access 'ae' before initialization")), true);
  assert.equal(isStaleBundleTdzError(new ReferenceError("can't access lexical declaration 'foo' before initialization")), true);
  assert.equal(isStaleBundleTdzError(new ReferenceError('Cannot access uninitialized variable.')), true);
  assert.equal(isStaleBundleTdzError(new TypeError("Cannot read properties of undefined (reading 'x')")), false);
  assert.equal(isStaleBundleTdzError(null), false);
});

test('tryStaleBundleTdzReload reloads once per session ONLY when live /api/health SHA differs from local build SHA', async () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
  };
  let reloaded = 0;
  let beforeReloadCalled = 0;
  const tdzErr = new ReferenceError("Cannot access 'B' before initialization");

  // Case 1: Live SHA matches local SHA -> genuine live bug, DO NOT reload
  const sameSha = await tryStaleBundleTdzReload(tdzErr, {
    currentBuildSha: 'abcdef123456',
    storage,
    canReloadFn: () => true,
    fetchImpl: async () => ({ ok: true, json: async () => ({ commitSha: 'abcdef123456' }) }),
    onReload: () => { reloaded += 1; },
  });
  assert.equal(sameSha, false);
  assert.equal(reloaded, 0);

  // Case 2: Live SHA differs -> stale bundle confirmed, reload once
  const staleSha = await tryStaleBundleTdzReload(tdzErr, {
    currentBuildSha: 'abcdef123456',
    storage,
    canReloadFn: () => true,
    fetchImpl: async () => ({ ok: true, json: async () => ({ commitSha: '999999999999' }) }),
    onBeforeReload: () => { beforeReloadCalled += 1; },
    onReload: () => { reloaded += 1; },
  });
  assert.equal(staleSha, true);
  assert.equal(beforeReloadCalled, 1);
  assert.equal(reloaded, 1);

  // Case 3: Second attempt in same session -> guarded by sessionStorage, DO NOT loop
  const secondAttempt = await tryStaleBundleTdzReload(tdzErr, {
    currentBuildSha: 'abcdef123456',
    storage,
    canReloadFn: () => true,
    fetchImpl: async () => ({ ok: true, json: async () => ({ commitSha: '999999999999' }) }),
    onReload: () => { reloaded += 1; },
  });
  assert.equal(secondAttempt, false);
  assert.equal(reloaded, 1);
});

test('PageErrorBoundary and HubErrorBoundary both wire tryStaleBundleTdzReload', () => {
  const pageSrc = readFileSync(resolve(process.cwd(), 'src/components/ui/PageErrorBoundary.jsx'), 'utf8');
  const hubSrc = readFileSync(resolve(process.cwd(), 'src/components/ui/HubErrorBoundary.jsx'), 'utf8');
  assert.match(pageSrc, /tryStaleBundleTdzReload/);
  assert.match(hubSrc, /tryStaleBundleTdzReload/);
});
