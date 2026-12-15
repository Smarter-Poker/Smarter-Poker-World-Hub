import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  validateSignupEmail,
  suggestEmailDomainFix,
} from '../src/lib/acquisition/emailValidation.mjs';
import {
  buildKingsClubInviteEmail,
  buildKingsClubInviteSms,
  runKingsClubInviteOffers,
} from '../src/lib/acquisition/kingsClubInviteOffers.mjs';
import { loadRecentSignupAttribution } from '../src/lib/acquisition/attributionSummary.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 24: emailValidation blocks TLD-less and typo domains like derrick170.ds@gmail', () => {
  const missingTld = validateSignupEmail('derrick170.ds@gmail');
  assert.equal(missingTld.valid, false);
  assert.equal(missingTld.suggestion, 'derrick170.ds@gmail.com');
  assert.match(missingTld.error, /Did You Mean derrick170\.ds@gmail\.com/i);

  const typo = validateSignupEmail('player@gmial.com');
  assert.equal(typo.valid, false);
  assert.equal(typo.suggestion, 'player@gmail.com');

  const yahooTypo = suggestEmailDomainFix('Test@YAHO.COM');
  assert.equal(yahooTypo, 'test@yahoo.com');

  const valid = validateSignupEmail('real.player+1@gmail.com');
  assert.equal(valid.valid, true);
  assert.equal(valid.suggestion, null);
  assert.equal(valid.error, null);
});

test('Phase 24: loadRecentSignupAttribution excludes tombstoned base64 probe emails lacking @', async () => {
  const now = Date.now();
  const recentIso = new Date(now - 60_000).toISOString();
  const fakeSb = {
    auth: {
      admin: {
        async listUsers() {
          return {
            data: {
              users: [
                {
                  id: 'probe-1',
                  email: 'edHb5rIY7f41xW76a2HEf67hKPZbM39-lGjGY7oIxVA',
                  created_at: recentIso,
                  user_metadata: {},
                },
                {
                  id: 'probe-2',
                  email: 'agv7probe@mail.tm',
                  created_at: recentIso,
                  user_metadata: {},
                },
                {
                  id: 'human-1',
                  email: 'realplayer@gmail.com',
                  created_at: recentIso,
                  app_metadata: { provider: 'google' },
                  user_metadata: {
                    acquisition_utm_source: 'google',
                    acquisition_utm_medium: 'organic',
                    acquisition_landing_path: '/daily-tournaments/nevada',
                  },
                },
              ],
            },
            error: null,
          };
        },
      },
    },
  };

  const summary = await loadRecentSignupAttribution(fakeSb, { now, maxPages: 1 });
  assert.equal(summary.available, true);
  assert.equal(summary.totalSignups, 1);
  assert.equal(summary.channels.organic_google, 1);
  assert.equal(summary.channels.direct, 0);
});

test('Phase 24: kingsClubInviteOffers builds branded messages, claims joins, sends email/SMS, and skips invalid emails', async () => {
  const emailMsg = buildKingsClubInviteEmail({ name: 'Keith Gould', amount: 25 });
  assert.match(emailMsg.subject, /KINGS CLUB/);
  assert.match(emailMsg.subject, /25 Free Chips/);
  assert.match(emailMsg.html, /https:\/\/smarter\.poker\/i\/ZG9YGMZ/);

  const smsBody = buildKingsClubInviteSms({ name: 'T J', amount: 25 });
  assert.match(smsBody, /25 FREE chips/);
  assert.match(smsBody, /https:\/\/smarter\.poker\/i\/ZG9YGMZ/);

  const sentEmails = [];
  const sentSms = [];
  const updates = [];

  const mockSb = {
    async rpc(fnName) {
      assert.equal(fnName, 'fn_claim_club_invite_chip_offers');
      return { data: { claimed_count: 1, failed_count: 0 }, error: null };
    },
    from(table) {
      if (table === 'club_invite_chip_offers') {
        return {
          select() {
            return {
              eq() {
                return {
                  or() {
                    return {
                      async limit() {
                        return {
                          data: [
                            {
                              id: 'offer-1',
                              user_id: 'u-1',
                              club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4',
                              invite_code: 'ZG9YGMZ',
                              amount: 25,
                              email_sent_at: null,
                              email_error: null,
                              sms_sent_at: null,
                              sms_error: null,
                            },
                            {
                              id: 'offer-2',
                              user_id: 'u-2',
                              club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4',
                              invite_code: 'ZG9YGMZ',
                              amount: 25,
                              email_sent_at: null,
                              email_error: null,
                              sms_sent_at: null,
                              sms_error: null,
                            },
                          ],
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          update(patch) {
            return {
              async eq(_col, id) {
                updates.push({ id, patch });
                return { error: null };
              },
            };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select() {
            return {
              async in() {
                return {
                  data: [
                    { id: 'u-1', username: 'kewago56', full_name: 'Keith Gould', email: 'keith557444@gmail.com', phone: '+18042145540' },
                    { id: 'u-2', username: 'Player0a3cd08d6', full_name: '', email: 'derrick170.ds@gmail', phone: null },
                  ],
                  error: null,
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  const res = await runKingsClubInviteOffers(mockSb, {
    sendEmail: async (payload) => {
      sentEmails.push(payload);
      return { ok: true, id: 'email-1' };
    },
    sendSms: async (body, opts) => {
      sentSms.push({ body, ...opts });
      return { ok: true, id: 'sms-1' };
    },
  });

  assert.equal(res.claimed, 1);
  assert.equal(res.emails_sent, 1);
  assert.equal(res.emails_skipped_invalid, 1);
  assert.equal(res.sms_sent, 1);
  assert.equal(sentEmails[0].to, 'keith557444@gmail.com');
  assert.equal(sentSms[0].to, '+18042145540');
  assert.ok(updates.some((u) => u.id === 'offer-2' && String(u.patch.email_error || '').startsWith('invalid_email:')));
});

test('Phase 24: source wiring for KINGS CLUB 25-chip migration, join-club, cron, email guard & final-table-sim SEO', () => {
  const migration = read('supabase/migrations/20261215022753_club_invite_chip_offers_explicit_grants.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.club_invite_chip_offers/);
  assert.match(migration, /fn_claim_club_invite_chip_offers/);
  assert.match(migration, /fn_promo_disburse/);
  assert.ok(!/REFERENCES\s+public\.(profiles|clubs|unions)/i.test(migration), 'Must not take FK locks on live tables');
  assert.match(migration, /'1022207'/);
  assert.match(migration, /'1009603'/);

  const joinClub = read('pages/api/club-arena/join-club.js');
  assert.match(joinClub, /fn_claim_club_invite_chip_offers/);

  const cron = read('pages/api/cron/signup-welcome-back.js');
  assert.match(cron, /runKingsClubInviteOffers/);

  const quickSheet = read('src/components/seo/SmarterQuickSignupSheet.jsx');
  assert.match(quickSheet, /validateSignupEmail/);

  const signupPage = read('pages/auth/signup.js');
  assert.match(signupPage, /validateSignupEmail/);

  const gameEntry = read('src/components/training/TrainingGameEntry.jsx');
  assert.match(gameEntry, /seoMetaDescription/);
});
