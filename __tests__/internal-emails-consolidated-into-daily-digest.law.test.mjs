/**
 * INTERNAL EMAILS CONSOLIDATED INTO ONE DAILY DIGEST (owner order, 2026-12-28).
 *
 * Internal cron probes and per-signup/EOD signup alerts must NOT send separate
 * standalone emails to support@smarter.poker or admin@smarter.poker. They write
 * durable heartbeats/records and are summarized inside the single morning
 * Smarter.Poker Daily Digest email (`pages/api/cron/daily-digest.js`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dailyUpdateRows } from '../src/lib/dailyDigest/render.mjs';

function read(rel) {
  return fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

const RETIRED_STANDALONE_EMAIL_CRONS = [
  'pages/api/cron/table-socket-probe.js',
  'pages/api/cron/login-probe.js',
  'pages/api/cron/auth-integrity-audit.js',
  'pages/api/cron/trigger-audit.js',
  'pages/api/cron/email-deliverability-check.js',
];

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

test('Law 3: Daily Digest renders the consolidated Independent Signups row', () => {
  const rows = dailyUpdateRows({
    day: '2026-12-28',
    metrics: { growth: { signups: 5, active_humans: 12 }, sales: { revenue_usd: 0 }, money: {}, play: {}, diamonds: {} },
    independent_signups: {
      day: '2026-12-28',
      total_signups: 5,
      kings_club_count: 2,
      non_kings_club_count: 3,
      non_kings_club_usernames: ['nedi206', 'tolol', 'jojok59'],
    },
  });
  const row = rows.find((r) => r[0] === 'Independent Signups (No KINGS CLUB)');
  assert.ok(row, 'expected Independent Signups row in dailyUpdateRows');
  assert.equal(row[1], '3 of 5');
  assert.match(row[2], /2 joined KINGS CLUB/);
  assert.match(row[2], /nedi206/);
  assert.match(row[2], /tolol/);
});
