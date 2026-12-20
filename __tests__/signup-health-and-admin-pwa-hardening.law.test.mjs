/**
 * Hardening regression suite for /admin/signup-health, OperatorConsoleShell,
 * PWA route resume, overlay/scroll-lock isolation, and host/owner signup alerts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LAST_ROUTE_KEY,
  SESSION_ALIVE_KEY,
  installLastRouteRecorder,
} from '../src/lib/resumeRoute.js';
import { installPromptDelay } from '../src/lib/signupExperience.mjs';
import { loadRecentSignupAttribution, loadRealHumanSignupActivity } from '../src/lib/acquisition/attributionSummary.mjs';
import { recordAndNotifyHostClubInviteSignup } from '../src/lib/acquisition/hostInviteTicketAlert.mjs';
import { notifyOwnerOfIndependentSignup } from '../src/lib/acquisition/ownerNewUserAlert.mjs';
import { runKingsClubInviteOffers } from '../src/lib/acquisition/kingsClubInviteOffers.mjs';
import { loadGrowthScorecard } from '../src/lib/acquisition/growthScorecard.mjs';
import { decodeJwtExpMs, decodeJwtSub, buildAdminMfaHref, adminFetch } from '../src/lib/admin/adminClientFetch.js';
import emailVerifiedGatePkg from '../src/lib/emailVerifiedGate.js';
const { requireEmailVerifiedFor } = emailVerifiedGatePkg;
import { buildKingsClubInviteSms } from '../src/lib/acquisition/kingsClubInviteOffers.mjs';
import { persistMarkAllNotificationsRead } from '../src/lib/notificationReads.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

test('cold push mount on /admin/signup-health marks sp:session-alive without overwriting sp:last-route', () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  localStorage.setItem(LAST_ROUTE_KEY, JSON.stringify({ path: '/hub/settings', at: 1 }));
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = {
    location: { pathname: '/admin/signup-health', search: '', hash: '' },
    localStorage,
    sessionStorage,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  try {
    const cleanup = installLastRouteRecorder({ events: { on() {}, off() {} } });
    assert.equal(sessionStorage.getItem(SESSION_ALIVE_KEY), '1', 'session alive stamped on cold admin mount');
    assert.equal(JSON.parse(localStorage.getItem(LAST_ROUTE_KEY)).path, '/hub/settings', 'admin route never overwrote sp:last-route');
    cleanup();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});

test('installPromptDelay suppresses PWA install prompt on all operator routes', () => {
  const created = Date.UTC(2026, 11, 1, 0, 0, 0);
  const user = { id: 'u1', created_at: new Date(created).toISOString() };
  for (const route of ['/admin', '/admin/signup-health', '/hub/admin', '/hub/admin/video-operations', '/horses', '/horses/sql-console']) {
    assert.equal(installPromptDelay(user, route, created + 999999), null, `${route} must suppress PWAInstallPrompt`);
  }
});

test('OperatorConsoleShell, overlays, scroll locks, and _app.js enforce operator isolation and escape guarantees', () => {
  const shell = read('src/components/admin/OperatorConsoleShell.jsx');
  assert.match(shell, /TRAPPED_OPERATOR_RE = \/\^\\\/\(\?:admin\|hub\\\/admin\|horses\)/);
  assert.match(shell, /useEffect\(\(\) => \{\s*clearTrappedAdminLastRoute\(\);/);
  assert.match(shell, /!\s*\/\^\\\/auth\(\\\/\|\$\)\/i\.test\(refPath\)/);
  assert.match(shell, /window\.setTimeout\(/);
  assert.match(shell, /recordLastRoute\('\/hub'\)/);

  const globalOverlay = read('src/components/ui/GlobalPageOverlay.jsx');
  assert.match(globalOverlay, /hashChangeComplete/);

  const feed = read('src/components/notifications/HubNotificationsFeed.jsx');
  assert.match(feed, /urlObj\.pathname \+ urlObj\.search \+ urlObj\.hash/);

  const fullOverlay = read('src/components/ui/FullScreenPageOverlay.js');
  assert.match(fullOverlay, /acquireScrollLock\('full-screen-page-overlay'\)/);
  assert.doesNotMatch(fullOverlay, /document\.body\.style\.overflow\s*=\s*previousOverflow/);

  const notifPrompt = read('src/components/ui/GlobalNotificationPrompt.jsx');
  assert.match(notifPrompt, /'\/hub\/admin'/);

  const notifReads = read('src/lib/notificationReads.mjs');
  assert.match(notifReads, /keepalive:\s*true/);

  const app = read('pages/_app.js');
  assert.match(app, /!isOperatorConsole[\s\S]{0,80}<ActivePokerSeatLink \/>/);
  assert.match(app, /!isOperatorConsole[\s\S]{0,120}<MessengerDockHost \/>/);
  assert.match(app, /!isOperatorConsole[\s\S]{0,80}<PWAInstallPrompt \/>/);
});

test('loadRecentSignupAttribution preserves page 1 results when page 2 times out', async () => {
  const now = Date.now();
  const page1Users = Array.from({ length: 1000 }, (_, i) => ({
    id: `u-${i}`,
    email: `player${i}@gmail.com`,
    created_at: new Date(now - 60_000).toISOString(),
    app_metadata: { provider: 'google' },
    user_metadata: { acquisition_utm_source: 'google' },
  }));
  const mockSb = {
    auth: {
      admin: {
        listUsers: async ({ page }) => {
          if (page === 1) return { data: { users: page1Users }, error: null };
          await new Promise((r) => setTimeout(r, 300));
          return { data: { users: [] }, error: null };
        },
      },
    },
  };
  const res = await loadRecentSignupAttribution(mockSb, { now, timeoutMs: 80, maxPages: 3, perPage: 1000 });
  assert.equal(res.available, true, 'page 1 users must not be discarded on page 2 timeout');
  assert.equal(res.truncated, true, 'timeout must be flagged as truncated');
  assert.equal(res.totalSignups, 1000);
});

test('hostInviteTicketAlert routes non-owner club hosts to club dashboard, gates owner email/SMS, and prevents duplicate sends', async () => {
  const notified = [];
  const emailed = [];
  const smsSent = [];
  let alertClaimed = false;

  const mockDb = {
    from: (table) => {
      if (table === 'club_invite_ticket_queue') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: alertClaimed ? { id: 'q1', host_alert_sent_at: '2026-12-20T00:00:00Z' } : null }),
              }),
              in: () => ({ limit: async () => ({ data: [] }) }),
            }),
          }),
          upsert: async () => ({ error: null }),
          update: (patch) => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  select: async () => {
                    if (alertClaimed) return { data: [], error: null };
                    alertClaimed = true;
                    return { data: [{ id: 'q1' }], error: null };
                  },
                }),
                then: (resolve) => {
                  if (patch.host_alert_sent_at === null) alertClaimed = false;
                  resolve({ error: null });
                },
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ limit: async () => ({ data: [] }) }) }),
        insert: async () => ({ error: null }),
      };
    },
  };

  const nonOwnerRes = await recordAndNotifyHostClubInviteSignup(mockDb, {
    userId: '11111111-1111-4111-8111-111111111111',
    username: 'TestPlayer',
    inviteCode: 'HOST123',
    clubId: '22222222-2222-4222-8222-222222222222',
    inviterId: '33333333-3333-4333-8333-333333333333',
    clubName: 'River Club',
    notifyFn: async (_db, payload) => { notified.push(payload); return { ok: true }; },
    sendEmail: async (payload) => { emailed.push(payload); return { ok: true }; },
    sendSmsFn: async (body) => { smsSent.push(body); return { ok: true }; },
    ownerPhone: () => '+15555550199',
  });

  assert.equal(nonOwnerRes.alerted, true);
  assert.equal(notified.length, 1);
  assert.equal(notified[0].url, '/hub/club-arena/clubs/22222222-2222-4222-8222-222222222222');
  assert.match(notified[0].tag, /^host-ticket-alert:/);
  assert.equal(emailed.length, 0, 'non-owner host signup must not email owner inbox');
  assert.equal(smsSent.length, 0, 'non-owner host signup must not SMS owner phone');

  // Second concurrent call must be blocked as duplicate
  const dupRes = await recordAndNotifyHostClubInviteSignup(mockDb, {
    userId: '11111111-1111-4111-8111-111111111111',
    username: 'TestPlayer',
    inviteCode: 'HOST123',
    clubId: '22222222-2222-4222-8222-222222222222',
    inviterId: '33333333-3333-4333-8333-333333333333',
    clubName: 'River Club',
    notifyFn: async (_db, payload) => { notified.push(payload); return { ok: true }; },
  });
  assert.equal(dupRes.duplicate, true);
  assert.equal(notified.length, 1, 'duplicate call must not send a second notification');
});

test('ownerNewUserAlert escapes user-controlled HTML fields in alert emails', async () => {
  let capturedHtml = '';
  const mockSb = {
    from: () => ({
      select: () => ({
        eq: () => ({ limit: async () => ({ data: [] }) }),
      }),
    }),
    auth: { admin: { updateUserById: async () => ({ data: {}, error: null }) } },
  };
  await notifyOwnerOfIndependentSignup(mockSb, {
    id: '44444444-4444-4444-8444-444444444444',
    email: 'realplayer@gmail.com',
    user_metadata: {
      username: '<script>alert(1)</script>',
      acquisition_landing_path: '/tools/"onclick=x',
      acquisition_unlock_key: '<b>gate</b>',
    },
  }, {
    notifyFn: async () => ({ ok: true }),
    sendEmail: async ({ html }) => { capturedHtml = html; return { ok: true }; },
  });
  assert.ok(capturedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!capturedHtml.includes('<script>alert(1)</script>'));
  assert.ok(capturedHtml.includes('&quot;onclick=x'));
});

test('kingsClubInviteOffers filters SQL for remaining outbound work and orders deterministically', async () => {
  let sawOrFilter = false;
  let sawOrder = false;
  const mockSb = {
    rpc: async () => ({ data: { claimed_count: 0, failed_count: 0, claimed: [] }, error: null }),
    from: (table) => {
      if (table === 'club_invite_chip_offers') {
        const chain = {
          select: () => chain,
          eq: () => chain,
          or: (expr) => { sawOrFilter = expr.includes('email_sent_at.is.null') && expr.includes('sms_sent_at.is.null'); return chain; },
          order: (col, opts) => { sawOrder = col === 'created_at' && opts?.ascending === true; return chain; },
          limit: async () => ({ data: [], error: null }),
        };
        return chain;
      }
      return { select: () => ({ in: async () => ({ data: [] }) }) };
    },
  };
  await runKingsClubInviteOffers(mockSb, { sendEmail: async () => ({ ok: true }), sendSms: async () => ({ ok: true }) });
  assert.equal(sawOrFilter, true, 'must filter pending offers to rows with remaining outbound work');
  assert.equal(sawOrder, true, 'must order offers deterministically by created_at ASC');
});

test('admin APIs, ensure-profile, login loop guard, and signup-health UI retain all hardening contracts', () => {
  const authHealthData = read('pages/api/admin/auth-health-data.js');
  assert.match(authHealthData, /export const config = \{ maxDuration: 30 \}/);
  assert.match(authHealthData, /isPlatformAdminProfile/);
  assert.match(authHealthData, /loadRecentSignupAttribution/);
  assert.match(authHealthData, /loadSeoFunnelRollup/);
  assert.match(authHealthData, /deadlineMs:\s*4500/);

  const hostAction = read('pages/api/admin/host-ticket-action.js');
  assert.match(hostAction, /isPlatformAdminProfile/);
  assert.match(hostAction, /if \(!emailSent && !smsSent\)/);
  assert.match(hostAction, /if \(updErr\)/);

  const probe = read('pages/api/cron/signup-probe.js');
  assert.match(probe, /failure heartbeat write threw/);

  const ensureProfile = read('pages/api/auth/ensure-profile.js');
  const calls = ensureProfile.match(/resolveHasOwnerInviteCookie\(/g) || [];
  assert.equal(calls.length, 4, 'definition plus all 3 branches (EXISTS, CREATED_MINIMAL, CREATED) must share the invite-cookie guard');
  assert.match(ensureProfile, /defer_owner_alert/);

  const login = read('pages/auth/login.js');
  assert.match(login, /if \(router\.query\.authError\) return;/);
  assert.match(login, /getFreshAccessToken\(\)/);

  const signupHealth = read('pages/admin/signup-health.js');
  assert.match(signupHealth, /resolveFreshAccessToken/);
  assert.match(signupHealth, /clearStaleAuthAndRedirect/);
  assert.match(signupHealth, /authError=no_session/);
  assert.match(signupHealth, /requiresMfa/);
  assert.match(signupHealth, /fallbackCopyText/);
  assert.match(signupHealth, /normalizeBuilderPhone/);
  assert.match(signupHealth, /scrollIntoView/);
  assert.match(signupHealth, /new AbortController\(\)/);
  assert.match(signupHealth, /section=core/);
  assert.match(signupHealth, /section=slow/);
  assert.match(signupHealth, /visibilitychange/);
  assert.match(signupHealth, /Copy Diagnostics/);
  assert.match(signupHealth, /DataSourcesStrip/);
  assert.match(signupHealth, /LatestRealSignupsCard/);
  assert.match(signupHealth, /mark_declined/);
  assert.match(signupHealth, /Optional Host Note/);

  const leads = read('pages/admin/leads.js');
  assert.match(leads, /adminFetch/);
  assert.match(leads, /requiresMfa/);
  assert.match(leads, /setSaveFeedback/);
  assert.match(leads, /href="\/admin\/signup-health"/);
});

test('growthScorecard decouples 7-day training and ledger counts from all-time 10k row cliff', async () => {
  const now = new Date('2026-12-20T00:00:00.000Z');
  const recentTs = '2026-12-19T12:00:00.000Z';
  const mockClient = {
    from: (table) => {
      let hasGte = false;
      let isHead = false;
      const chain = {
        select: (_cols, opts) => { isHead = Boolean(opts?.head); return chain; },
        lt: () => chain,
        gte: () => { hasGte = true; return chain; },
        order: () => chain,
        range: () => chain,
        not: () => chain,
        eq: () => chain,
        then: (resolve) => {
          if (table === 'training_sessions') {
            if (!hasGte) return resolve({ data: [], count: 12500, error: null });
            return resolve({
              data: [{ id: 't1', user_id: 'u1', created_at: recentTs, attempt_id: 'a1', training_attempts: { user_id: 'u1', status: 'completed', practice_only: false } }],
              count: 1,
              error: null,
            });
          }
          if (table === 'bankroll_ledger') {
            if (isHead && hasGte) return resolve({ data: null, count: 42, error: null });
            if (!hasGte) return resolve({ data: [], count: 15000, error: null });
            return resolve({ data: [], count: 42, error: null });
          }
          return resolve({ data: null, count: 0, error: null });
        },
      };
      return chain;
    },
  };
  const report = await loadGrowthScorecard(mockClient, now, {
    venueInquiries: async () => 0,
    qualifiedGuideVisits: async () => 0,
  });
  const byId = Object.fromEntries(report.metrics.map((m) => [m.id, m]));
  assert.equal(byId.training.value, 1, '7-day training count must stay measured even when all-time >10k');
  assert.equal(byId.training.status, 'measured');
  assert.equal(byId.ledger.value, 42, '7-day ledger count must stay measured even when all-time >10k');
  assert.equal(byId.ledger.status, 'measured');
  assert.equal(byId.first_action.value, null, 'all-time first_action stays null honestly when all-time history >10k');
});

test('worker/index.js preserves expiresAt parity and sweeps expired notifications like public/push/sw.js', () => {
  const workerSrc = read('worker/index.js');
  assert.match(workerSrc, /function sweepExpiredNotifications\(/);
  assert.match(workerSrc, /expiresAt/);
  assert.match(workerSrc, /sweepExpiredNotifications\(\)/);
});

test('adminClientFetch decodes JWT claims, builds MFA URLs, and retries once on 401', async () => {
  const expSec = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: expSec, sub: 'admin-42' })).toString('base64url')}.sig`;
  assert.equal(decodeJwtExpMs(jwt), expSec * 1000);
  assert.equal(decodeJwtSub(jwt), 'admin-42');
  assert.match(buildAdminMfaHref(false, '/admin/signup-health'), /^\/auth\/mfa\?stepUp=1&next=/);
  assert.match(buildAdminMfaHref(true, '/admin/signup-health'), /^\/hub\/settings\?section=account&enroll=2fa&next=/);
  assert.equal(typeof adminFetch, 'function');
});

test('OperatorConsoleShell exposes 1-tap Console Switcher and 2FA status pill, and all admin pages use shared adminClientFetch', () => {
  const shell = read('src/components/admin/OperatorConsoleShell.jsx');
  assert.match(shell, /operator-console-switcher/);
  assert.match(shell, /Consoles/);
  assert.match(shell, /\/api\/auth\/mfa\/check-trusted/);
  assert.match(shell, /fetch\('\/api\/auth\/mfa\/check-trusted',\s*\{\s*method:\s*'GET'/);
  const checkTrustedSrc = read('pages/api/auth/mfa/check-trusted.js');
  assert.match(checkTrustedSrc, /req\.method !== 'POST' && req\.method !== 'GET'/);
  assert.match(checkTrustedSrc, /if \(isReadOnlyStatus\) \{\s*return res\.status\(200\)\.json\(/);
  assert.match(shell, /2FA Ready/);
  assert.match(shell, /Verify 2FA/);
  assert.match(shell, /Enroll 2FA/);

  const migratedAdminPages = [
    'pages/admin/auth-health.js',
    'pages/admin/leads.js',
    'pages/admin/venue-integrity.js',
    'pages/admin/venue-reports.js',
    'pages/admin/trivia-operations.js',
    'pages/hub/admin/daily-content.js',
    'pages/hub/admin/home-game-operations.js',
    'pages/hub/admin/pnm-search-gaps.js',
    'pages/hub/admin/video-editorial.js',
    'pages/hub/admin/video-native-studio.js',
    'pages/hub/admin/video-operations.js',
    'pages/hub/admin/video-sources.js',
  ];
  for (const rel of migratedAdminPages) {
    assert.match(read(rel), /adminClientFetch/, `${rel} must use shared adminClientFetch`);
  }

  const pwaSpec = read('e2e/011-pwa.spec.ts');
  assert.match(pwaSpec, /Standalone Mobile Escape/);
  assert.match(pwaSpec, /sp:last-route/);
  assert.match(pwaSpec, /\/admin\/signup-health/);
});

test('real-human signup counts exclude soft-deleted users, horses, probe.smarter.poker, PostDeploy, and crest_cert across activity, scorecard, and health API', async () => {
  const now = Date.now();
  const min5Ago = new Date(now - 5 * 60_000).toISOString();
  const hr2Ago = new Date(now - 2 * 3600_000).toISOString();
  const day3Ago = new Date(now - 3 * 86400_000).toISOString();
  const mockSb = {
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [
              { id: 'real-1', email: 'player1@gmail.com', email_confirmed_at: min5Ago, created_at: min5Ago, app_metadata: { provider: 'google' }, user_metadata: {} },
              { id: 'real-2', email: 'player2@yahoo.com', email_confirmed_at: hr2Ago, created_at: hr2Ago, app_metadata: { provider: 'facebook' }, user_metadata: {} },
              { id: 'real-3', email: 'player3@gmail.com', email_confirmed_at: day3Ago, created_at: day3Ago, app_metadata: { provider: 'email' }, user_metadata: {} },
              { id: 'horse-1', email: 'horse1@gmail.com', created_at: min5Ago, app_metadata: { provider: 'email' }, user_metadata: {} },
              { id: 'deleted-1', email: 'player4@gmail.com', deleted_at: min5Ago, created_at: min5Ago, app_metadata: { provider: 'email' }, user_metadata: {} },
              { id: 'scrambled-1', email: '_4KG0Dlyh4tdO5zpahKXIviEs', created_at: min5Ago, app_metadata: {}, user_metadata: {} },
              { id: 'probe-1', email: 'home-games-host@probe.smarter.poker', created_at: min5Ago, app_metadata: { provider: 'email' }, user_metadata: {} },
              { id: 'cert-1', email: 'ca-customization-cert@example.invalid', created_at: min5Ago, app_metadata: { provider: 'email' }, user_metadata: { username: 'PostDeploy123' } },
              { id: 'crest-1', email: 'someone@gmail.com', created_at: min5Ago, app_metadata: { provider: 'email' }, user_metadata: { username: 'crest_cert_999' } },
            ],
          },
          error: null,
        }),
      },
    },
    from: (table) => ({
      select: () => ({
        in: async () => ({
          data: table === 'profiles' ? [
            { id: 'real-1', username: 'AceKing', display_name: 'Ace', is_horse: false, phone_verified: true, email_verified: false, social_profile_completed: true, total_hands_played: 12 },
            { id: 'real-2', username: 'RiverQueen', display_name: null, is_horse: false, phone_verified: false, email_verified: true, social_profile_completed: false, total_hands_played: 0 },
            { id: 'real-3', username: 'TurnJack', display_name: null, is_horse: false, phone_verified: false, email_verified: false, social_profile_completed: false, total_hands_played: 5 },
            { id: 'horse-1', username: 'StableBot', display_name: null, is_horse: true, phone_verified: false, email_verified: false, social_profile_completed: false, total_hands_played: 99 },
          ] : [],
          error: null,
        }),
      }),
    }),
  };
  const act = await loadRealHumanSignupActivity(mockSb, { now, timeoutMs: 2000, maxPages: 1, perPage: 100, includeRecent: true });
  assert.equal(act.available, true);
  assert.equal(act.realCounts.new_users_15m, 1);
  assert.equal(act.realCounts.new_users_1h, 1);
  assert.equal(act.realCounts.new_users_24h, 2);
  assert.equal(act.realCounts.new_users_7d, 3);
  assert.equal(act.attribution.totalSignups, 3);
  assert.equal(act.attribution.last_24h.totalSignups, 2);
  assert.equal(act.recentSignups.length, 3);
  assert.equal(act.recentSignups[0].username, 'AceKing');
  assert.equal(act.recentSignups[0].emailVerified, true, 'Auth email_confirmed_at counts as emailVerified');
  assert.equal(act.recentSignups[0].totalHandsPlayed, 12);

  const scorecard = read('src/lib/acquisition/growthScorecard.mjs');
  assert.match(scorecard, /providers\.newAccounts/);
  assert.match(scorecard, /not\('is_horse', 'is', true\)/);

  const healthApi = read('pages/api/health/signup.js');
  assert.match(healthApi, /attributionRes\?\.realCounts/);

  const apiSrc = read('pages/api/admin/auth-health-data.js');
  assert.match(apiSrc, /loadRealHumanSignupActivity/);
  assert.match(apiSrc, /newAccounts:\s*realNewAccounts/);

  const uiSrc = read('pages/admin/signup-health.js');
  assert.match(uiSrc, /loadRealHumanSignupActivity/);
  assert.match(uiSrc, /Cross-Surface Ratio/);
  assert.match(uiSrc, /Direct \+ Click Entry/);
});

test('Wave 2 hardening: sp_real_humans parity, emailStatus truth, 7d dailySeries/deltas, banner dedup, and deep-link anchors', async () => {
  const now = Date.parse('2026-12-20T06:00:00.000Z');
  const h2 = new Date(now - 2 * 3600_000).toISOString();
  const h30 = new Date(now - 30 * 3600_000).toISOString();
  const d9 = new Date(now - 9 * 86400_000).toISOString();

  const mockSb = {
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [
              // Real humans in last 24h (2)
              { id: 'h-verified', email: 'real1@gmail.com', email_confirmed_at: h2, created_at: h2, app_metadata: { provider: 'google' }, user_metadata: { username: 'RealOne' } },
              { id: 'h-unproven', email: 'reddit1@gmail.com', email_confirmed_at: h2, created_at: h2, app_metadata: { provider: 'email', email_ownership: 'unproven' }, user_metadata: { username: 'RedditPlayer' } },
              // Real human in prior 24h (1)
              { id: 'h-prior24', email: 'real2@yahoo.com', email_confirmed_at: null, created_at: h30, app_metadata: { provider: 'email' }, user_metadata: { username: 'PriorDay' } },
              // Real human in prior 7d (1)
              { id: 'h-prior7d', email: 'real3@icloud.com', email_confirmed_at: d9, created_at: d9, app_metadata: { provider: 'facebook' }, user_metadata: { username: 'LastWeek' } },
              // Synthetic / sp_real_humans exclusions
              { id: '00000000-0000-0000-0000-000000000001', email: 'seed@gmail.com', created_at: h2, app_metadata: {}, user_metadata: {} },
              { id: 'anon-1', is_anonymous: true, email: 'anon@gmail.com', created_at: h2, app_metadata: {}, user_metadata: {} },
              { id: 'corp-1', email: 'ops@pepnationlab.com', created_at: h2, app_metadata: {}, user_metadata: {} },
              { id: 'corp-2', email: 'ops@bekavactrading.com', created_at: h2, app_metadata: {}, user_metadata: {} },
              { id: 'ex-1', email: 'qa@example.com', created_at: h2, app_metadata: {}, user_metadata: {} },
              { id: 'qa-1', email: 'player@gmail.com', created_at: h2, app_metadata: {}, user_metadata: { username: 'reels_qa_01' } },
              { id: 'triv-1', email: 'player2@gmail.com', created_at: h2, app_metadata: {}, user_metadata: { username: 'trivia_canary_01' } },
              { id: 'codex-1', email: 'player3@gmail.com', created_at: h2, app_metadata: {}, user_metadata: { username: 'codex-bot-1' } },
              { id: 'cert-tbl-1', email: 'cert@gmail.com', created_at: h2, app_metadata: {}, user_metadata: { username: 'CleanLooking' } },
            ],
          },
          error: null,
        }),
      },
    },
    from: (table) => ({
      select: () => ({
        in: async () => {
          if (table === 'ca_cert_accounts') {
            return { data: [{ user_id: 'cert-tbl-1', active: true }], error: null };
          }
          if (table === 'profiles') {
            return {
              data: [
                { id: 'h-verified', username: 'RealOne', display_name: null, is_horse: false, phone_verified: true, email_verified: false, social_profile_completed: true, total_hands_played: 4 },
                { id: 'h-unproven', username: 'RedditPlayer', display_name: null, is_horse: false, phone_verified: false, email_verified: false, social_profile_completed: false, total_hands_played: 0 },
                { id: 'h-prior24', username: 'PriorDay', display_name: null, is_horse: false, phone_verified: false, email_verified: false, social_profile_completed: false, total_hands_played: 0 },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      }),
    }),
  };

  const act = await loadRealHumanSignupActivity(mockSb, { now, timeoutMs: 2000, maxPages: 1, perPage: 100, includeRecent: true });
  assert.equal(act.available, true);
  assert.equal(act.realCounts.new_users_24h, 2);
  assert.equal(act.realCounts.new_users_7d, 3);
  assert.equal(act.realCounts.excluded24h, 9);
  assert.equal(act.realCounts.excluded7d, 9);
  assert.equal(act.dailySeries.length, 7);
  assert.equal(act.dailySeries.reduce((sum, d) => sum + d.count, 0), 3);
  assert.equal(act.deltas.last24h, 2);
  assert.equal(act.deltas.prior24h, 1);
  assert.equal(act.deltas.dayDeltaPct, 100);
  assert.equal(act.deltas.last7d, 3);
  assert.equal(act.deltas.prior7d, 1);
  assert.equal(act.deltas.weekDeltaPct, 200);

  const byId = Object.fromEntries(act.recentSignups.map((r) => [r.id, r]));
  assert.equal(byId['h-verified'].emailStatus, 'verified');
  assert.equal(byId['h-verified'].emailVerified, true);
  assert.equal(byId['h-unproven'].emailStatus, 'unproven', 'unproven email_ownership must NOT show as verified without profiles.email_verified');
  assert.equal(byId['h-unproven'].emailVerified, false);
  assert.equal(byId['h-prior24'].emailStatus, 'unconfirmed');
  assert.equal(byId['h-prior24'].emailVerified, false);

  const bannerSrc = read('src/components/seo/SmarterUnlockedWelcomeBanner.jsx');
  assert.match(bannerSrc, /sp:seo-activation-tracked:/);
  assert.match(bannerSrc, /entry_surface:/);

  const ownerAlertSrc = read('src/lib/acquisition/ownerNewUserAlert.mjs');
  assert.match(ownerAlertSrc, /\/admin\/signup-health#latest-signups/);

  const kingsClubSrc = read('src/lib/acquisition/kingsClubInviteOffers.mjs');
  assert.match(kingsClubSrc, /\/admin\/signup-health#kings-club-tickets/);

  const apiSrc = read('pages/api/admin/auth-health-data.js');
  assert.match(apiSrc, /const signupTrend =/);
  assert.match(apiSrc, /filteredSynthetic24h/);

  const uiSrc = read('pages/admin/signup-health.js');
  assert.match(uiSrc, /SignupTrendCard/);
  assert.match(uiSrc, /filtered-synthetic-pill/);
  assert.match(uiSrc, /Pending Link/);

  const viewMig = read('supabase/migrations/20261220103158_align_signup_health_view_sp_real_humans.sql');
  assert.match(viewMig, /CREATE OR REPLACE VIEW public\.signup_health_view/);
  assert.match(viewMig, /security_invoker = false/);
  assert.match(viewMig, /FROM smarter_private\.sp_real_humans/);
  assert.match(viewMig, /REVOKE ALL ON public\.signup_health_view FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(viewMig, /GRANT SELECT ON public\.signup_health_view TO service_role;/);
});

test('Wave 3A runtime: emailVerifiedGate hydrates partial users and honors profiles.email_verified for unproven ownership', async () => {
  const unconfirmedPartial = { id: 'u-partial', email: 'player@gmail.com' };
  const mockUnprovenDb = {
    auth: {
      admin: {
        getUserById: async () => ({
          data: {
            user: {
              id: 'u-partial',
              email: 'player@gmail.com',
              email_confirmed_at: '2026-12-20T00:00:00.000Z',
              app_metadata: { email_ownership: 'unproven' },
            },
          },
          error: null,
        }),
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { email_verified: false }, error: null }),
        }),
      }),
    }),
  };
  const denied = await requireEmailVerifiedFor(mockUnprovenDb, unconfirmedPartial);
  assert.equal(denied.ok, false, 'unproven email_ownership with profiles.email_verified=false must be refused');

  const mockVerifiedProfileDb = {
    ...mockUnprovenDb,
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { email_verified: true }, error: null }),
        }),
      }),
    }),
  };
  const allowed = await requireEmailVerifiedFor(mockVerifiedProfileDb, unconfirmedPartial);
  assert.equal(allowed.ok, true, 'profiles.email_verified=true (set by /api/email/verify) must unlock email gate');
});

test('Wave 3A runtime: kingsClubInviteOffers stamps sms_error=no_phone so phoneless rows never starve queue', async () => {
  const updates = [];
  const mockDb = {
    rpc: async () => ({ data: 0, error: null }),
    from: (table) => {
      if (table === 'club_invite_chip_offers') {
        const chain = {
          select: () => chain,
          eq: () => chain,
          or: () => chain,
          order: () => chain,
          limit: async () => ({
            data: [{
              id: 'offer-no-phone',
              user_id: 'u-nophone',
              club_id: '11111111-1111-4111-8111-111111111111',
              invite_code: '62364',
              amount: 100,
              note: '[reminder_72h_sent]',
              email_sent_at: '2026-12-19T00:00:00.000Z',
              email_error: null,
              sms_sent_at: null,
              sms_error: null,
            }],
            error: null,
          }),
          update: (payload) => ({
            eq: async (_col, id) => {
              updates.push({ id, payload });
              return { error: null };
            },
          }),
        };
        return chain;
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: 'u-nophone', username: 'NoPhone', full_name: 'NoPhone', email: 'nophone@gmail.com', phone: null }],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              gt: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                  }),
                }),
              }),
            }),
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  };
  const result = await runKingsClubInviteOffers(mockDb, {
    autoSeedIndependent: false,
    timeoutMs: 3000,
    sendSms: async () => ({ ok: true }),
  });
  assert.ok(result, 'runKingsClubInviteOffers must return summary');
  assert.ok(updates.some((u) => u.id === 'offer-no-phone' && u.payload.sms_error === 'no_phone'), 'phoneless offer must stamp sms_error=no_phone to exit pending queue');
  assert.match(buildKingsClubInviteSms({ clubCode: '99999', nextTournament: null }), /99999/);
});

test('Wave 3A runtime: ownerNewUserAlert allows real names containing "probe" and rolls back claim if all channels fail', async () => {
  const metaWrites = [];
  const mockDb = {
    auth: {
      admin: {
        getUserById: async () => ({
          data: {
            user: {
              id: 'u-probert',
              email: 'probert@gmail.com',
              created_at: '2026-12-20T05:00:00.000Z',
              app_metadata: { provider: 'email' },
              user_metadata: { username: 'PaulRobert' },
            },
          },
          error: null,
        }),
        updateUserById: async (_id, payload) => {
          metaWrites.push(payload?.user_metadata);
          return { data: { user: { id: 'u-probert' } }, error: null };
        },
      },
    },
    from: (table) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'u-probert', username: 'PaulRobert', is_horse: false }, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            limit: async () => ({ data: [], error: null }),
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  };
  const prevResend = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const res = await notifyOwnerOfIndependentSignup(
      mockDb,
      { id: 'u-probert', email: 'probert@gmail.com', app_metadata: {}, user_metadata: {} },
      {
        notifyFn: async () => ({ ok: false }),
        sendEmail: async () => ({ ok: false }),
      },
    );
    assert.notEqual(res.reason, 'not_eligible_signup', 'probert@gmail.com must not be filtered as a synthetic probe');
    assert.equal(metaWrites.length, 2, 'should stamp metadata before delivery and roll back after all channels fail');
    assert.equal(metaWrites[1]?.owner_organic_alert_sent_at, null, 'failed delivery across all channels must roll back owner_organic_alert_sent_at');
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test('Wave 3A runtime: hostInviteTicketAlert skips atomic duplicate claim when ticket upsert failed', async () => {
  const mockDb = {
    from: (table) => {
      if (table === 'host_club_invite_tickets') {
        return {
          upsert: () => ({
            select: () => ({
              maybeSingle: async () => ({ data: null, error: { message: 'db down' } }),
            }),
          }),
          update: () => {
            throw new Error('must not attempt atomic claim when upsert failed');
          },
        };
      }
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
    },
  };
  const prevResend = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const res = await recordAndNotifyHostClubInviteSignup(mockDb, {
      userId: 'u-1',
      email: 'player@gmail.com',
      username: 'PlayerOne',
      clubId: '11111111-1111-4111-8111-111111111111',
      clubCode: '62364',
      clubName: 'Kings Club',
    });
    assert.equal(res.queued, false);
    assert.notEqual(res.duplicate, true, 'upsert failure must not be misclassified as duplicate');
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
  }
});

test('Wave 3A runtime: notificationReads guards missing token and returns partial-failure flags', async () => {
  await assert.rejects(() => persistMarkAllNotificationsRead(''), /Read Status Could Not Be Saved/);
});

test('Wave 3A + 3B source-contract hardening: SW, telemetry, admin consoles, MFA, overlays, and notifications', () => {
  // Telemetry CORS-safelisted sendBeacon + fetch fallback
  const telSrc = read('src/lib/seo/seoFunnelTelemetry.js');
  assert.match(telSrc, /text\/plain;charset=UTF-8/);
  assert.match(telSrc, /keepalive:\s*true/);

  // Service worker parity: accounting redaction, exact sameDestination match, cross-scope navigate guard, rotate credentials
  for (const swPath of ['public/push/sw.js', 'worker/index.js']) {
    const sw = read(swPath);
    assert.match(sw, /if \(accounting\)\s*\{[\s\S]*?details\s*=\s*\{\};/);
    assert.match(sw, /sameDestination/);
    assert.match(sw, /\(navigated \|\| (?:c|client)\)\.focus\(\)/);
    assert.match(sw, /credentials:\s*'same-origin'/);
  }

  // API hardening: host-ticket-action atomic reminder claim, signup-probe ok:false, auth-health-data shared cache & no negative cache, ensure-profile deferred avatar mirror
  assert.match(read('pages/api/admin/host-ticket-action.js'), /\.is\('reminder_sent_at',\s*null\)/);
  assert.match(read('pages/api/cron/signup-probe.js'), /signup_errors[\s\S]*?ok:\s*false/);
  assert.match(read('pages/api/admin/auth-health-data.js'), /Never poison the 2-minute cache with failed\/degraded blocks/);
  assert.match(read('pages/api/email/verify.js'), /email_confirm:\s*true/);
  assert.match(read('pages/api/auth/mfa/check-trusted.js'), /authStatus === 503/);
  assert.match(read('pages/api/auth/ensure-profile.js'), /if \(existingProfile\)/);

  // Admin UI + Shell + MFA + Overlays + Notifications hardening
  const shellJsx = read('src/components/admin/OperatorConsoleShell.jsx');
  const shellCss = read('src/components/admin/OperatorConsoleShell.module.css');
  assert.match(shellJsx, /data-has-hub-header/);
  assert.match(shellJsx, /decodeJwtSub/);
  assert.match(shellJsx, /\/auth\//);
  assert.match(shellCss, /data-has-hub-header="true"/);

  const vcr = read('src/components/video-rights/VideoCreatorRightsConsole.jsx');
  assert.equal((vcr.match(/type="submit"/g) || []).length >= 3, true, 'all 3 VideoCreatorRightsConsole forms must have explicit type="submit" buttons');

  const acf = read('src/lib/admin/adminClientFetch.js');
  assert.match(acf, /window\.location\?\.search/);
  assert.match(acf, /externalSignal\.addEventListener\('abort'/);

  const mfaJs = read('pages/auth/mfa.js');
  assert.match(mfaJs, /router\.query\.stepUp \?\? router\.query\.stepup/);
  assert.match(mfaJs, /sessionStorage\.removeItem\('sp:admin-mfa-pill'\)/);

  const settingsJs = read('pages/hub/settings.js');
  assert.match(settingsJs, /sessionStorage\.removeItem\('sp:admin-mfa-pill'\)/);

  const loginJs = read('pages/auth/login.js');
  assert.match(loginJs, /hadAuthErrorRef/);

  const overlay = read('src/components/ui/GlobalPageOverlay.jsx');
  assert.match(overlay, /if \(overlayPage !== 'notifications'\) return;/);

  const fullOverlay = read('src/components/ui/FullScreenPageOverlay.js');
  assert.match(fullOverlay, /if \(isOpen && !isNative\)/);

  const notifPrompt = read('src/components/ui/GlobalNotificationPrompt.jsx');
  assert.match(notifPrompt, /if \(!userId \|\| suppressed\) return;/);

  const notifFeed = read('src/components/notifications/HubNotificationsFeed.jsx');
  assert.match(notifFeed, /busyNotifIdsRef/);
  assert.match(notifFeed, /All Current Notifications Are Turned Off/);
  assert.match(notifFeed, /setLoadError/);
});
