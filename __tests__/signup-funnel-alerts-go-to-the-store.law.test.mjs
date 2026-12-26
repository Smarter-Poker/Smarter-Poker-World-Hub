// A SIGNUP FUNNEL PROBLEM IS A PRODUCTION ALERT, NOT A PHONE MESSAGE (2026-12-22).
//
// The hourly funnel check pushed "Signup Funnel Health Alert" to the owner's
// phone and inbox on 12-20, 12-21 and 12-22 and never wrote to the alert store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TERMS_REFUSAL_MESSAGE, evaluateSilentFunnelHealth, runTicketQueueReconcileAndAlerts,
} from '../src/lib/acquisition/ticketQueueReconcile.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const load = () => import('../src/lib/acquisition/funnelHealthAlerts.mjs');
const NOON = Date.parse('2026-12-22T18:00:00Z'); // 12:00 Central
const NIGHT = Date.parse('2026-12-22T08:00:00Z'); // 02:00 Central
const ENV = { META_CAPI_TOKEN: 'tok' };

// Minimal PostgREST stand-in: every filter returns the same thenable.
function db({ tables = {}, signups = { counts: { new_users_7d: 1 }, users: [] }, writes = [], filters = [] } = {}) {
  return {
    writes,
    filters,
    rpc: async (name) => (name === 'fn_real_human_signup_activity' && signups
      ? { data: signups, error: null } : { data: null, error: { message: 'refused' } }),
    from(table) {
      const answer = tables[table] || { data: [], error: null };
      const q = new Proxy({}, {
        get: (_, key) => {
          if (key === 'then') return (ok, no) => Promise.resolve(answer).then(ok, no);
          if (key === 'catch') return (no) => Promise.resolve(answer).catch(no);
          return (...args) => {
            if (['insert', 'upsert'].includes(key)) writes.push(table);
            if (key === 'or') filters.push([table, ...args]);
            return q;
          };
        },
      });
      return q;
    },
  };
}
const offers = { data: Array.from({ length: 21 }, () => ({ status: 'pending' })), error: null };

test('a funnel problem is recorded once in the store and never sent to a person', async () => {
  const { recordFunnelHealth, FUNNEL_HEALTH_SOURCE } = await load();
  const sb = db({ tables: { club_invite_chip_offers: offers } });
  const sent = [];
  const out = await runTicketQueueReconcileAndAlerts(sb, {
    env: {},
    notifyFn: () => { throw new Error('the owner was messaged'); },
    recordHealthFn: (health) => recordFunnelHealth(sb, health, { nowMs: NOON, record: async (e) => sent.push(...e) }),
  });
  const row = sent.find((e) => e.payload.subject === 'chip_offers_zero_claims');
  assert.equal(row.source, FUNNEL_HEALTH_SOURCE);
  assert.equal(row.status, 'firing');
  assert.equal(row.event_key, 'SignupFunnelHealth:chip_offers_zero_claims:2026-12-22');
  assert.match(row.payload.summary, /21 pending/);
  assert.equal(out.alertsRecorded, sent.length);
  assert.equal(sb.writes.includes('notifications'), false);
});

test('players who cannot accept the terms are a critical alert, one old tab is not', async () => {
  const codes = async (ids) => (await evaluateSilentFunnelHealth(db({
    tables: { client_error_events: { data: ids.map((user_id) => ({ user_id })), error: null } },
  }), { env: ENV, nowMs: NIGHT })).issues.filter((i) => i.code === 'club_arena_terms_refused');
  assert.deepEqual(await codes(['a', 'a', 'a', null]), []);
  const [issue] = await codes(['a', 'b', 'b', 'c']);
  assert.equal(issue.severity, 'critical');
  assert.match(issue.message, /^3 players/);
  // The check looks for the words the route really answers with.
  assert.ok(read('pages/api/club-arena/accept-tos.js').includes(`error: '${TERMS_REFUSAL_MESSAGE}'`));
});

test('an open problem is not recorded again, and closes when it ends', async () => {
  const { funnelHealthEvents } = await load();
  const openRows = [{ id: 7, payload: { subject: 'oauth_error_spike' } }];
  const issue = { code: 'oauth_error_spike', severity: 'warning', message: 'm' };
  assert.deepEqual(funnelHealthEvents({ issues: [issue], unreadCodes: [] }, openRows, NOON), []);
  const [closed, ...rest] = funnelHealthEvents({ issues: [], unreadCodes: [] }, openRows, NOON);
  assert.equal(rest.length, 0);
  assert.equal(closed.status, 'resolved');
  assert.deepEqual(closed.payload.resolves_event_ids, [7]);
});

test('a problem that could not be checked is never reported as ended', async () => {
  const { funnelHealthEvents } = await load();
  const refused = { data: null, error: { message: 'refused' } };
  const health = await evaluateSilentFunnelHealth(db({
    signups: null,
    tables: {
      meta_conversion_receipts: refused, meta_lead_ads_intake: refused, club_invite_funnel_events: refused,
      club_invite_chip_offers: refused, client_crash_log: refused,
      client_error_events: refused,
    },
  }), { env: ENV, nowMs: NOON });
  const codes = ['meta_capi_zero_delivery', 'meta_capi_partial_failures', 'meta_lead_followups_stalled',
    'oauth_error_spike', 'chip_offers_zero_claims', 'client_auth_errors_spike', 'club_arena_terms_refused', 'oauth_email_step_failing', 'signup_silence_6h',
    'provider_drop_facebook', 'provider_drop_google'];
  assert.deepEqual([...health.unreadCodes].sort(), [...codes].sort());
  const openRows = codes.map((subject, id) => ({ id: id + 1, payload: { subject } }));
  assert.deepEqual(funnelHealthEvents(health, openRows, NOON), []);
});

// 2026-12-23: "facebook returned a session with no email address" was counted as an
// error, so five people on the email step opened alert 462842.
const askedForEmail = (n, { at = NOON - 2 * 3600_000 } = {}) => ({
  error: null,
  data: Array.from({ length: n }, (_, i) => ({
    section: 'oauth_no_email', created_at: new Date(at).toISOString(),
    url: `https://smarter.poker/auth/callback?signup_profile=1&attr=${'abcdef0123456789'[i]}1#`,
  })),
});
function emailStepDb(crash, emails, getUserError = null) {
  const sb = db({ tables: {
    client_crash_log: crash,
    profiles: { data: emails.map((_, id) => ({ id })), error: null },
  } });
  sb.auth = { admin: { getUserById: async (id) => (getUserError
    ? { data: null, error: getUserError }
    : { data: { user: { email: emails[id], app_metadata: { provider: 'facebook' } } }, error: null }) } };
  return sb;
}
const codesOf = (health) => health.issues.map((i) => i.code);

test('the email step after Facebook sign-in is not an error while people finish it', async () => {
  const health = await evaluateSilentFunnelHealth(
    emailStepDb(askedForEmail(5), ['a@example.com', null, 'b@example.com', null, 'c@example.com']),
    { env: ENV, nowMs: NOON },
  );
  assert.equal(codesOf(health).includes('client_auth_errors_spike'), false);
  assert.equal(codesOf(health).includes('oauth_email_step_failing'), false);
  assert.equal(health.metrics.clientAuthErrors.total24h, 0);
  assert.deepEqual(health.metrics.emailStep, { asked24h: 5, unfinished24h: 2 });
});

test('real sign-in errors still open an alert beside the email step', async () => {
  const crash = askedForEmail(1);
  crash.data.push(...Array.from({ length: 5 }, () => ({ section: 'signup_oauth_init' })));
  const health = await evaluateSilentFunnelHealth(emailStepDb(crash, []), { env: ENV, nowMs: NOON });
  assert.ok(codesOf(health).includes('client_auth_errors_spike'));
});

test('an email step nobody finishes is a critical alert', async () => {
  const sb = emailStepDb(askedForEmail(3), [null, null, null]);
  const health = await evaluateSilentFunnelHealth(sb, { env: ENV, nowMs: NOON });
  // The signup trigger stores '' for a missing email, never NULL.
  assert.deepEqual(sb.filters, [['profiles', 'email.is.null,email.eq.']]);
  assert.equal(health.issues.find((i) => i.code === 'oauth_email_step_failing')?.severity, 'critical');
});

test('people asked within the hour, or one person asked three times, open nothing', async () => {
  const now = await evaluateSilentFunnelHealth(
    emailStepDb(askedForEmail(3, { at: NOON - 60_000 }), [null, null, null]), { env: ENV, nowMs: NOON },
  );
  const again = askedForEmail(3);
  again.data.forEach((r) => { r.url = again.data[0].url; });
  const same = await evaluateSilentFunnelHealth(emailStepDb(again, [null]), { env: ENV, nowMs: NOON });
  for (const health of [now, same]) assert.equal(codesOf(health).includes('oauth_email_step_failing'), false);
});

test('accounts that could not be read leave the email step unknown, not ended', async () => {
  const health = await evaluateSilentFunnelHealth(
    emailStepDb(askedForEmail(3), [null], { message: 'refused' }), { env: ENV, nowMs: NOON },
  );
  assert.ok(health.unreadCodes.includes('oauth_email_step_failing'));
});

test('overnight quiet does not close a daytime silence alert, but a signup does', async () => {
  const quiet = { counts: { new_users_7d: 40 }, users: [] };
  const night = await evaluateSilentFunnelHealth(db({ signups: quiet }), { env: ENV, nowMs: NIGHT });
  assert.deepEqual(night.unreadCodes, ['signup_silence_6h']);
  const users = [{ created_at: new Date(NIGHT - 60_000).toISOString(), provider: 'google' }];
  const back = await evaluateSilentFunnelHealth(db({ signups: { ...quiet, users } }), { env: ENV, nowMs: NIGHT });
  assert.deepEqual(back.unreadCodes, []);
});

test('a quiet provider is not a broken one while people still sign in through it', async () => {
  // 2026-12-24, alert 463608: no new Facebook signup for 12 hours overnight,
  // while three Facebook members signed in without trouble.
  const now = Date.parse('2026-12-24T13:17:00.000Z');
  const ago = (hours) => new Date(now - hours * 3600_000).toISOString();
  const member = (id, provider, hours, providers = [provider]) => ({ id, provider, created_at: ago(hours), app_metadata: { providers } });
  const run = async ({ newestFacebook = 13, ways, getUserById }) => {
    const users = [
      ...Array.from({ length: 6 }, (_, i) => member(`e-${i}`, 'email', 4)),
      ...Array.from({ length: 14 }, (_, i) => member(`fb-${i}`, 'facebook', newestFacebook + i, ways)),
    ];
    const c = { select: () => c, gte: () => c, lte: () => c, is: () => c, limit: async () => ({ data: [], error: null }) };
    const health = await evaluateSilentFunnelHealth({
      from: () => c,
      rpc: async () => ({ data: { counts: { new_users_7d: 20 }, users }, error: null }),
      ...(getUserById ? { auth: { admin: { getUserById } } } : {}),
    }, { env: { META_CAPI_TOKEN: 'configured-token' }, nowMs: now });
    return health.issues.some((i) => i.code === 'provider_drop_facebook');
  };
  const signedIn = (hours) => async () => ({ data: { user: { last_sign_in_at: ago(hours) } }, error: null });

  assert.equal(await run({ getUserById: signedIn(2) }), false, 'a member signed in 2 hours ago: the provider works');
  assert.equal(await run({ getUserById: signedIn(13) }), true, 'nobody signed in within 12 hours');
  assert.equal(await run({ getUserById: signedIn(2), newestFacebook: 25 }), true, 'a day without a signup is reported even if sign-in works');
  assert.equal(await run({ getUserById: signedIn(2), ways: ['facebook', 'google'] }), true, 'that sign-in may have been through Google');
  assert.equal(await run({ getUserById: async () => ({ data: null, error: { message: 'down' } }) }), true, 'an unreadable account proves nothing');
  assert.equal(await run({ getUserById: async () => { throw new Error('down'); } }), true);
  assert.equal(await run({}), true, 'no way to ask');
});

test('a store that cannot be read or written fails the step instead of hiding it', async () => {
  const { recordFunnelHealth } = await load();
  const health = { issues: [{ code: 'x', severity: 'warning', message: 'm' }], unreadCodes: [] };
  const refused = db({ tables: { operational_alert_events: { data: null, error: { message: 'down' } } } });
  await assert.rejects(recordFunnelHealth(refused, health, { record: async () => {} }), /down/);
  await assert.rejects(recordFunnelHealth(db(), health, { record: async () => { throw new Error('no write'); } }), /no write/);
});

test('the funnel check has no path to the owner', () => {
  const lib = read('src/lib/acquisition/ticketQueueReconcile.mjs');
  assert.doesNotMatch(lib, /notifyFn|OWNER_USER_ID|from\('notifications'\)|Funnel Health Alert/);
  const cron = read('pages/api/cron/signup-welcome-back.js');
  const at = cron.indexOf('await runTicketQueueReconcileAndAlerts(');
  assert.ok(at > 0);
  const call = cron.slice(at, cron.indexOf('} catch', at));
  assert.match(call, /recordFunnelHealth\(sb, await withQuietFeatures\(sb, withLowChipsHealth\(health, lowChips, promoLimit\.summary\)\)\)/);
  assert.doesNotMatch(call, /notify|withPush/);
});
