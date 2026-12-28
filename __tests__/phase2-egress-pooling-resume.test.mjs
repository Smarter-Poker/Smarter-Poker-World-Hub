import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { uploadBankrollImage } from '../src/lib/bankroll/receiptStorage.js';
import { fetchJsonWithDeadline } from '../src/lib/server/fetchJsonWithDeadline.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('1. Supabase Storage uploads set immutable 31536000 or mutable 86400 cacheControl headers', async () => {
  const immutableFiles = [
    'pages/api/social/upload.js',
    'pages/api/trivia/render-gto-panel.js',
    'src/lib/bankroll/receiptStorage.js',
    'pages/api/avatar/edit-avatar.js',
    'pages/api/avatar/generate-from-photo.js',
    'pages/api/avatar/generate-from-text.js',
  ];
  for (const rel of immutableFiles) {
    const src = read(rel);
    assert.match(
      src,
      /cacheControl:\s*'31536000'/,
      `${rel} must set cacheControl: '31536000' for unique/content-hashed storage paths`
    );
  }

  const mutableFiles = [
    'pages/api/horses/generate-avatars.js',
    'pages/api/news/magazine-pdf.js',
  ];
  for (const rel of mutableFiles) {
    const src = read(rel);
    assert.match(
      src,
      /cacheControl:\s*'86400'/,
      `${rel} must set cacheControl: '86400' for mutable in-place upsert storage paths`
    );
  }

  // Behavioral check on uploadBankrollImage
  let capturedOpts = null;
  const mockSupabase = {
    storage: {
      from: (bucket) => ({
        upload: async (_path, _blob, opts) => {
          capturedOpts = opts;
          return { error: null };
        },
        getPublicUrl: (path) => ({ data: { publicUrl: `https://example.invalid/storage/v1/object/public/${bucket}/${path}` } }),
      }),
    },
  };
  const url = await uploadBankrollImage(mockSupabase, 'user-123', Buffer.from('img'), 'image/png');
  assert.ok(url.includes('user-123/bankroll/'));
  assert.deepEqual(capturedOpts, {
    contentType: 'image/png',
    cacheControl: '31536000',
    upsert: false,
  });
});

test('2. Read-only API endpoints emit bounded Cache-Control headers', () => {
  const expectedHeaders = [
    ['pages/api/avatars.js', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'],
    ['pages/api/poker/checkins/batch-counts.js', 'public, s-maxage=60, stale-while-revalidate=300'],
    ['pages/api/poker/checkins/popular-hours.js', 'public, s-maxage=3600, stale-while-revalidate=86400'],
    ['pages/api/club-arena/sticker-assets.js', 'private, max-age=300, stale-while-revalidate=3600'],
    ['pages/api/club-arena/bbj.js', 'private, max-age=15, stale-while-revalidate=30'],
  ];

  for (const [rel, headerVal] of expectedHeaders) {
    const src = read(rel);
    assert.ok(
      src.includes(`res.setHeader('Cache-Control', '${headerVal}')`),
      `${rel} must set Cache-Control: ${headerVal}`
    );
  }
});

test('3. Direct Postgres Pools enforce max: 1 and bounded idleTimeoutMillis', () => {
  const execSql = read('pages/api/admin/execute-sql.js');
  const execSqlPool = execSql.slice(execSql.indexOf('new Pool({'), execSql.indexOf('});', execSql.indexOf('new Pool({')) + 3);
  assert.match(execSqlPool, /max:\s*1\b/);
  assert.match(execSqlPool, /idleTimeoutMillis:\s*1000\b/);

  const scripts = [
    'scripts/orb-sql-deploy.js',
    'scripts/apply_video_migrations.js',
    'scripts/fix_ledger.js',
    'scripts/check-farming-cap.js',
    'scripts/check_constraints.js',
  ];
  for (const rel of scripts) {
    const src = read(rel);
    const start = src.indexOf('new Pool(');
    assert.ok(start !== -1, `${rel} should contain new Pool(...)`);
    const slice = src.slice(start, start + 350);
    assert.match(slice, /max:\s*1\b/, `${rel} Pool must set max: 1`);
    assert.match(slice, /idleTimeoutMillis:\s*5000\b/, `${rel} Pool must set idleTimeoutMillis: 5000`);
  }
});

test('4. All 7 mobile foreground-resume surfaces track hiddenAt >= 5000ms and handle pageshow', () => {
  const surfaces = [
    { rel: 'src/components/social/LiveClubsFeedStrip.jsx', handlers: 1 },
    { rel: 'src/components/social/PublicGameBoard.jsx', handlers: 1 },
    { rel: 'src/components/social/ClubPageDashboard.jsx', handlers: 1 },
    { rel: 'src/components/social/ClubPagesView.jsx', handlers: 1 },
    { rel: 'pages/club/[id].js', handlers: 1 },
    { rel: 'pages/hub/social-pages/[pageId].js', handlers: 2 },
    { rel: 'pages/hub/social-pages/index.js', handlers: 1 },
  ];

  for (const { rel, handlers } of surfaces) {
    const src = read(rel);
    const hiddenAtMatches = src.match(/let hiddenAt = 0;/g) || [];
    assert.ok(
      hiddenAtMatches.length >= handlers,
      `${rel} must declare hiddenAt in all ${handlers} visibility handler(s)`
    );
    const awayChecks = src.match(/hiddenAt > 0 && Date\.now\(\) - hiddenAt >= 5000/g) || [];
    assert.ok(
      awayChecks.length >= handlers,
      `${rel} must check hiddenAt > 0 && Date.now() - hiddenAt >= 5000 on resume`
    );
    const addPageShow = src.match(/window\.addEventListener\('pageshow', onPageShow\)/g) || [];
    const remPageShow = src.match(/window\.removeEventListener\('pageshow', onPageShow\)/g) || [];
    assert.ok(addPageShow.length >= handlers, `${rel} must attach pageshow listener`);
    assert.ok(remPageShow.length >= handlers, `${rel} must clean up pageshow listener`);
    assert.match(src, /if \(e\?\.persisted/, `${rel} pageshow listener must check e?.persisted`);
  }
});

test('5. AvatarContext deduplicates ensureUserProfile on World Hub <-> Club Arena return handoff, and always asks the server for VIP', async () => {
  const avatar = read('src/contexts/AvatarContext.jsx');
  const effectStart = avatar.indexOf('        async function ensureUserProfile');
  const effectEnd = avatar.indexOf('    }, [automaticPlayerWrites]);', effectStart);
  const effect = avatar.slice(effectStart, effectEnd);
  const vipStart = avatar.indexOf('    async function fetchVipStatus');
  const vipEnd = avatar.indexOf('    // Refresh user session', vipStart);
  const vip = avatar.slice(vipStart, vipEnd);

  assert.match(avatar, /sessionStorage\.setItem\('sp_vip_force_refresh', '1'\)/, 'vip-status-changed must set sp_vip_force_refresh');

  function makeStorage(map) {
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); },
    };
  }

  function createHarness({ throwingSessionStorage = false, initialLocal = [], initialSession = [] } = {}) {
    const localMap = new Map(initialLocal);
    const sessionMap = new Map(initialSession);
    let now = 1_700_000_000_000;
    const requests = [];
    const state = { isVip: null, vipResolved: null, vipHint: null, vipCheckFailed: null, user: null };
    let authCallback = null;

    const sessionStorageMock = throwingSessionStorage
      ? {
          getItem() { throw new Error('SecurityError'); },
          setItem() { throw new Error('SecurityError'); },
          removeItem() { throw new Error('SecurityError'); },
        }
      : makeStorage(sessionMap);
    const localStorageMock = makeStorage(localMap);

    const identityRef = { current: { id: null, generation: 0 } };
    const harness = { failVip: false };
    const globals = {
      playerWritesAllowedRef: { current: true },
      identityRef,
      vipRequestRef: { current: 0 },
      vipRetryRef: { current: null },
      setVipHint: (v) => { state.vipHint = v; },
      setVipCheckFailed: (v) => { state.vipCheckFailed = v; },
      recordIdentity: (id) => {
        if (identityRef.current.id === id) return;
        identityRef.current = { id, generation: identityRef.current.generation + 1 };
      },
      fetchJsonWithDeadline: (url, options) => fetchJsonWithDeadline(url, { ...options, fetchImpl: globals.fetch }),
      fetch: async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET' });
        if (harness.failVip && url.startsWith('/api/vip/')) return { ok: false, status: 503, json: async () => ({}) };
        return {
          ok: true,
          json: async () => (url.startsWith('/api/vip/') ? { isVip: true } : { created: false }),
        };
      },
      supabase: {
        auth: {
          onAuthStateChange: (cb) => {
            authCallback = cb;
            return { data: { subscription: { unsubscribe: () => {} } } };
          },
        },
      },
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      Date: { now: () => now },
      getAuthUser: () => null,
      setUser: (u) => { state.user = u; },
      setIsVip: (v) => { state.isVip = v; },
      setVipResolved: (v) => { state.vipResolved = v; },
      setInitializing: () => {},
      setShowWelcomeModal: () => {},
      writeVipProof: (uid, isVip) => {
        if (isVip) {
          localMap.set('sp-vip-proof', JSON.stringify({ u: String(uid), v: true, exp: now + 24 * 60 * 60 * 1000 }));
        } else {
          localMap.delete('sp-vip-proof');
        }
      },
      readVipProof: (uid) => {
        const raw = localMap.get('sp-vip-proof');
        if (!raw) return false;
        const p = JSON.parse(raw);
        return p.v === true && String(p.u) === String(uid) && p.exp > now;
      },
      clearVipProof: () => { localMap.delete('sp-vip-proof'); },
      invalidateHeaderStats: () => {},
      busEmit: { diamondsEarned: () => {} },
    };

    const mount = new Function(...Object.keys(globals), 'automaticPlayerWrites', vip + effect);
    const cleanup = mount(...Object.values(globals), true);
    Object.assign(harness, {
      vipRetryRef: globals.vipRetryRef,
      requests,
      state,
      localMap,
      sessionMap,
      advance(ms) { now += ms; },
      get now() { return now; },
      async fire(event, user) {
        authCallback(event, user ? { user, access_token: 'synthetic-token' } : null);
        await new Promise((r) => setImmediate(r));
        await new Promise((r) => setImmediate(r));
      },
      cleanup,
    });
    return harness;
  }

  const userA = { id: 'user-a', email: 'a@example.com', user_metadata: {} };

  // (a) First INITIAL_SESSION runs both ensure-profile and check-status, and stamps sessionStorage
  const h = createHarness();
  try {
    await h.fire('INITIAL_SESSION', userA);
    assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 1);
    assert.equal(h.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 1);
    assert.ok(h.sessionMap.has(`sp_ensure_profile_ok:${userA.id}`));

    // (b) Return handoff within 2 minutes: ensure-profile is skipped. The VIP
    // question is NOT (2026-12-22): a "fresh" sp-vip-proof is a value on the
    // device, and taking it as the answer let anybody who wrote one be VIP
    // with no request at all. It may paint the hint; the server is still asked.
    // Pinned by __tests__/no-gate-grants-from-the-device.law.test.mjs.
    h.advance(2 * 60 * 1000);
    h.state.isVip = null;
    h.state.vipResolved = null;
    await h.fire('INITIAL_SESSION', userA);
    assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 1, 'ensure-profile must be skipped within 10-min TTL');
    assert.equal(h.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 2, 'check-status is asked even when a fresh VIP proof is on the device');
    assert.equal(h.state.vipHint, true, 'the proof paints the display hint');
    assert.equal(h.state.isVip, true, 'isVip is what the server answered');
    assert.equal(h.state.vipResolved, true);

    // (c) Forced refresh via sp_vip_force_refresh bypasses the fresh VIP proof cache
    h.sessionMap.set('sp_vip_force_refresh', '1');
    await h.fire('INITIAL_SESSION', userA);
    assert.equal(h.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 3, 'vip-status-changed must force /api/vip/check-status');
    assert.equal(h.sessionMap.has('sp_vip_force_refresh'), false, 'force-refresh flag clears after server answer');

    // (d) After 6 minutes (> 5 min VIP TTL, < 10 min ensure-profile TTL): check-status runs, ensure-profile still skipped
    h.advance(6 * 60 * 1000);
    await h.fire('INITIAL_SESSION', userA);
    assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 1, 'ensure-profile still within 10-min TTL');
    assert.equal(h.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 4, 'check-status runs on every session start');

    // (e) After another 5 minutes (13 min total > 10 min TTL): ensure-profile runs again
    h.advance(5 * 60 * 1000);
    await h.fire('INITIAL_SESSION', userA);
    assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 2, 'ensure-profile runs after 10-min TTL expires');

  // (f) Redundant same-user SIGNED_IN (e.g. Supabase focus recovery) within the
  // 10-min TTL does NOT hammer /api/auth/ensure-profile; a fresh sign-in after
  // SIGNED_OUT clears both sessionStorage and localStorage gates and runs it.
  await h.fire('SIGNED_IN', userA);
  assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 2, 'redundant same-user SIGNED_IN within 10-min TTL must not re-fire ensure-profile');
  await h.fire('SIGNED_OUT', null);
  assert.equal(h.sessionMap.has(`sp_ensure_profile_ok:${userA.id}`), false);
  assert.equal(h.localMap.has(`sp_ensure_profile_ok:${userA.id}`), false);
  assert.equal(h.localMap.has('sp-vip-proof'), false);
  await h.fire('SIGNED_IN', userA);
  assert.equal(h.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 3, 'fresh SIGNED_IN after SIGNED_OUT must clear gate and run ensure-profile');

  // (g) SIGNED_OUT clears ensure-profile gate and VIP proof
  await h.fire('SIGNED_OUT', null);
  assert.equal(h.sessionMap.has(`sp_ensure_profile_ok:${userA.id}`), false);
  assert.equal(h.localMap.has(`sp_ensure_profile_ok:${userA.id}`), false);
  assert.equal(h.localMap.has('sp-vip-proof'), false);
  } finally {
    h.cleanup();
  }

  // (g2) A forged proof with the server unreachable is "unknown": never VIP,
  // never settled as not-VIP, and the request is scheduled again.
  const forged = JSON.stringify({ u: userA.id, v: true, exp: 1_700_000_000_000 + 60 * 60 * 1000, ts: 1_700_000_000_000 });
  const hForged = createHarness({ initialLocal: [['sp-vip-proof', forged], ['sp-vip-status', 'true']] });
  try {
    hForged.failVip = true;
    await hForged.fire('INITIAL_SESSION', userA);
    assert.equal(hForged.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 1, 'the server is asked despite the proof');
    assert.notEqual(hForged.state.isVip, true, 'a proof on the device never makes the account VIP');
    assert.notEqual(hForged.state.vipResolved, true, 'an unanswered VIP question stays open (unknown)');
    assert.equal(hForged.state.vipCheckFailed, true, 'and is reported as a failed check');
    assert.ok(hForged.vipRetryRef.current, 'and is asked again');
  } finally {
    clearTimeout(hForged.vipRetryRef.current);
    hForged.cleanup();
  }

  // (h) Private-mode Safari throwing sessionStorage does not break INITIAL_SESSION
  const hPrivate = createHarness({ throwingSessionStorage: true });
  try {
    await hPrivate.fire('INITIAL_SESSION', userA);
    assert.equal(hPrivate.requests.filter((r) => r.url === '/api/auth/ensure-profile').length, 1);
    assert.equal(hPrivate.requests.filter((r) => r.url.startsWith('/api/vip/check-status')).length, 1);
  } finally {
    hPrivate.cleanup();
  }
});
