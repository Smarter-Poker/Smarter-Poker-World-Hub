/**
 * INTERNAL EMAILS CONSOLIDATED INTO ONE DAILY DIGEST (owner order, 2026-12-28).
 *
 * Hardening laws preventing regression back to hundreds of separate internal
 * emails daily:
 *   1. Retired internal cron probes/audits never send standalone OPS_ALERT_EMAIL emails.
 *   2. Owner signup alerts and EOD signup summary send zero standalone emails.
 *   3. Magazine watchdog alerts are consolidated into the Daily Digest (not emailed by critical-pager).
 *   4. Offerwall weekly owner summary defaults to consolidated Daily Digest (no separate weekly email).
 *   5. Repo-wide Internal Email Allowlist: no unapproved file in pages/ or src/ may send
 *      internal staff/owner emails to admin@smarter.poker, support@smarter.poker,
 *      OPS_ALERT_EMAIL, OWNER_SIGNUP_ALERT_EMAIL, or adminRecipients.
 *   6. Daily Digest renders Independent Signups, Owner Action triage, Internal Email Audit,
 *      and Offerwall Weekly Summary cleanly.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  attentionHtml,
  dailyUpdateRows,
  isOwnerActionAttentionItem,
  weeklyUpdateRows,
} from '../src/lib/dailyDigest/render.mjs';
import { resendInternalEmailAudit } from '../src/lib/dailyDigest/delivery.mjs';

const ROOT = new URL('../', import.meta.url);

function read(rel) {
  return fs.readFileSync(new URL(rel, ROOT), 'utf8');
}

function walk(dir) {
  return fs
    .readdirSync(new URL(dir, ROOT), { withFileTypes: true, recursive: true })
    .filter((f) => f.isFile() && /\.(m?js|jsx|tsx?)$/.test(f.name))
    .map((f) => `${(f.parentPath || f.path).replace(new URL('.', ROOT).pathname, '').replace(/\/$/, '')}/${f.name}`);
}

const RETIRED_STANDALONE_EMAIL_CRONS = [
  'pages/api/cron/table-socket-probe.js',
  'pages/api/cron/login-probe.js',
  'pages/api/cron/auth-integrity-audit.js',
  'pages/api/cron/trigger-audit.js',
  'pages/api/cron/email-deliverability-check.js',
];

// Explicit allowlist of files permitted to send internal/owner/support emails.
// Any NEW file sending internal emails fails CI unless explicitly reviewed.
const INTERNAL_EMAIL_ALLOWLIST = new Set([
  'pages/api/cron/daily-digest.js',
  'pages/api/cron/critical-pager.js',
  'pages/api/live-help/report-bug.js',
  'src/lib/emailService.js',
  'src/lib/dailyDigest/delivery.mjs',
  'src/lib/rateLimitRefusalAlert.mjs',
  'src/lib/offerwall/runWeeklyOwnerSummary.mjs',
  // External card-room invite/contact routes (only use reply_to: support@smarter.poker)
  'pages/api/news/magazine-room-invites.js',
  'pages/api/news/magazine-rooms.js',
]);

test('Law 1: internal probe and audit crons never send standalone OPS_ALERT_EMAIL emails', () => {
  for (const rel of RETIRED_STANDALONE_EMAIL_CRONS) {
    const src = read(rel);
    assert.ok(!src.includes('api.resend.com/emails'), `${rel} must not POST to api.resend.com/emails`);
    assert.ok(!src.includes('process.env.OPS_ALERT_EMAIL'), `${rel} must not read process.env.OPS_ALERT_EMAIL`);
  }
});

test('Law 2: owner signup alerts and EOD signup summary send zero standalone emails', () => {
  const realTime = read('src/lib/acquisition/ownerNewUserAlert.mjs');
  const eod = read('src/lib/acquisition/ownerEndOfDaySignupSummary.mjs');
  assert.ok(!realTime.includes('api.resend.com/emails'), 'ownerNewUserAlert must not send email');
  assert.ok(!eod.includes('await sendEmailFn('), 'ownerEndOfDaySignupSummary must not send a second daily email');
});

test('Law 3: critical-pager suppresses standalone emails for magazine_* non-money alerts', () => {
  const pager = read('pages/api/cron/critical-pager.js');
  assert.match(pager, /p\.rule\.startsWith\('magazine_'\)/, 'critical-pager must route magazine_* alerts to daily_digest');
  assert.match(pager, /destination:\s*'daily_digest'/);
});

test('Law 4: offerwall weekly owner summary defaults to consolidated Daily Digest (no standalone email)', () => {
  const src = read('src/lib/offerwall/runWeeklyOwnerSummary.mjs');
  assert.match(src, /sendStandaloneEmail\s*=\s*false/, 'runWeeklyOwnerSummary must default sendStandaloneEmail to false');
  assert.match(src, /consolidated_into_daily_digest/);
});

test('Law 5: repo-wide Internal Email Allowlist blocks any new unapproved internal email sender', () => {
  const sendsEmailRe = /api\.resend\.com\/emails|\bsendEmail\s*\(|\bsendTransactionalEmail\s*\(|\.emails\.send\s*\(/;
  const internalTargetRe = /process\.env\.OPS_ALERT_EMAIL|process\.env\.OWNER_SIGNUP_ALERT_EMAIL|adminRecipients\s*\(|['"](?:admin|support)@smarter\.poker['"]/;
  const offenders = [];
  for (const rel of [...walk('pages/'), ...walk('src/')]) {
    if (INTERNAL_EMAIL_ALLOWLIST.has(rel)) continue;
    const src = read(rel);
    if (sendsEmailRe.test(src) && internalTargetRe.test(src)) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Unapproved internal email sender(s) detected: ${offenders.join(', ')}. Consolidate into the single Daily Digest instead.`
  );
});

test('Law 6: Daily Digest renders Independent Signups, Owner Action triage, Audit row, and Offerwall Weekly', () => {
  const digest = {
    day: '2026-12-28',
    metrics: {
      growth: { signups: 5, active_humans: 12 },
      sales: { revenue_usd: 0 },
      money: {},
      play: {},
      diamonds: {},
      health: { probe_failures: { 'table-socket-probe': 2 } },
    },
    attention: [
      { rule: 'stripe_revenue_mismatch', severity: 'warning', status: 'not_picked_up', title: 'Stripe gross charges differ' },
      { rule: 'openclaw_silence', severity: 'critical', status: 'in_progress', title: 'OpenClaw fleet silent' },
    ],
    attention_status: { fixed: 0, in_progress: 1, recovered: 0, not_picked_up: 1, tracked: 0 },
    independent_signups: {
      day: '2026-12-28',
      total_signups: 5,
      kings_club_count: 2,
      non_kings_club_count: 3,
      non_kings_club_usernames: ['nedi206', 'tolol', 'jojok59'],
    },
    offerwall_weekly: {
      week_start: '2026-12-21',
      activeOffers: 14,
    },
  };

  assert.equal(isOwnerActionAttentionItem(digest.attention[0]), true);
  assert.equal(isOwnerActionAttentionItem(digest.attention[1]), false);

  const html = attentionHtml(digest);
  assert.match(html, /Requires Owner Action \(1\)/);
  assert.match(html, /Tracked by System &amp; Fleet \(1\)/);

  const rows = dailyUpdateRows(digest);
  const indep = rows.find((r) => r[0] === 'Independent Signups (No KINGS CLUB)');
  assert.ok(indep, 'expected Independent Signups row');
  assert.equal(indep[1], '3 of 5');

  const audit = rows.find((r) => r[0] === 'Internal Alerts & Email Audit');
  assert.ok(audit, 'expected Internal Alerts & Email Audit row');
  assert.equal(audit[1], '1 Daily Digest Email');
  assert.match(audit[2], /Probes: 2 failures/);
  assert.match(audit[2], /Owner actions: 1/);

  const weekly = weeklyUpdateRows(digest);
  const ow = weekly.find((r) => r[0] === 'Offerwall Weekly Summary');
  assert.ok(ow, 'expected Offerwall Weekly Summary row');
  assert.match(ow[1], /2026-12-21/);
});

test('Law 7: resendInternalEmailAudit counts 24h internal emails, detects unexpected leaks, fails open, and renders in Daily Digest', async () => {
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      data: [
        { created_at: '2026-12-28T13:00:00Z', to: ['admin@smarter.poker'], subject: 'Smarter.Poker Daily Digest - Dec 27' },
        { created_at: '2026-12-28T15:00:00Z', to: ['support@smarter.poker'], subject: '[MEDIUM] Support Ticket #1234' },
        { created_at: '2026-12-28T16:00:00Z', to: ['admin@smarter.poker'], subject: 'Rogue External Script Alert' },
        { created_at: '2026-12-28T17:00:00Z', to: ['player@gmail.com'], subject: 'Welcome to Smarter.Poker' },
        { created_at: '2026-12-20T12:00:00Z', to: ['admin@smarter.poker'], subject: 'Old Out-of-Window Email' },
      ],
    }),
  });
  const res = await resendInternalEmailAudit('2026-12-28', {
    fetchImpl: fakeFetch,
    env: { RESEND_BULK_API_KEY: 're_test_key' },
  });
  assert.equal(res.ok, true);
  assert.equal(res.total, 3);
  assert.equal(res.unexpected, 1);
  assert.equal(res.by_recipient['admin@smarter.poker'], 2);
  assert.equal(res.by_recipient['support@smarter.poker'], 1);
  assert.deepEqual(res.sample_unexpected, ['Rogue External Script Alert']);

  const failOpen = await resendInternalEmailAudit('2026-12-28', {
    fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    env: { RESEND_BULK_API_KEY: 're_test_key' },
  });
  assert.equal(failOpen.ok, false);
  assert.match(failOpen.error, /500/);

  const rows = dailyUpdateRows({
    day: '2026-12-28',
    metrics: { growth: {}, sales: {}, money: {}, play: {}, diamonds: {} },
    internal_email_audit: res,
  });
  const auditRow = rows.find((r) => r[0] === 'Internal Alerts & Email Audit');
  assert.equal(auditRow[1], '3 Sent (1 Unexpected)');
});
