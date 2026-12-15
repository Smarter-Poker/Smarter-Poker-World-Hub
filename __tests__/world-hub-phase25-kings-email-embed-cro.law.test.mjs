import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildKingsClubInviteReminderEmail,
  runKingsClubInviteOffers,
  OWNER_USER_ID,
} from '../src/lib/acquisition/kingsClubInviteOffers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 25: KINGS CLUB invite 72-hour reminder sends once with Array `to`, and owner conversion alert fires on claim', async () => {
  const rem = buildKingsClubInviteReminderEmail({ name: 'Keith Gould', amount: 25 });
  assert.match(rem.subject, /Reminder: Your 25 Free KINGS CLUB Chips Are Still Waiting/);
  assert.match(rem.html, /https:\/\/smarter\.poker\/i\/ZG9YGMZ/);
  assert.match(rem.html, /smarter\.poker\/hub\/settings/);

  const now = Date.parse('2026-12-20T12:00:00Z');
  const sentEmails = [];
  const ownerAlerts = [];
  const updatedNotes = [];

  const mockSb = {
    async rpc(fnName) {
      if (fnName === 'fn_claim_club_invite_chip_offers') {
        return {
          data: {
            claimed_count: 1,
            failed_count: 0,
            claimed: [{ user_id: 'u-joined', club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', amount: 25 }],
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
    from(table) {
      if (table === 'club_invite_chip_offers') {
        return {
          select() {
            return {
              eq() {
                return {
                  async limit() {
                    return {
                      data: [
                        {
                          id: 'offer-old',
                          user_id: 'u-old',
                          club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4',
                          invite_code: 'ZG9YGMZ',
                          amount: 25,
                          note: 'Owner-authorized',
                          email_sent_at: '2026-12-16T00:00:00Z',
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
          update(patch) {
            return {
              async eq(_col, id) {
                updatedNotes.push({ id, patch });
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
                  data: [{ id: 'u-old', username: 'kewago56', full_name: 'Keith Gould', email: 'keith557444@gmail.com', phone: null }],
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
    autoSeedIndependent: false,
    now,
    sendEmail: async (payload) => {
      assert.ok(Array.isArray(payload.to), 'sendEmail must always receive to as an Array');
      sentEmails.push(payload);
      return { ok: true, id: 'rem-1' };
    },
    notifyOwner: async (alert) => {
      ownerAlerts.push(alert);
    },
  });

  assert.equal(res.claimed, 1);
  assert.equal(res.owner_alerts_sent, 1);
  assert.equal(ownerAlerts[0].userId, OWNER_USER_ID);
  assert.equal(res.reminders_72h_sent, 1);
  assert.deepEqual(sentEmails[0].to, ['keith557444@gmail.com']);
  assert.ok(updatedNotes.some((u) => String(u.patch.note || '').includes('[reminder_72h_sent]')));
});

test('Phase 25: /embed/series-2027 widget and cron owner-alert wiring conform to #SMARTERDESIGN & SEO laws', () => {
  const embed = read('pages/embed/series-2027.js');
  assert.match(embed, /SERIES_2027_SCHEDULES/);
  assert.match(embed, /borderRadius:\s*0/);
  assert.match(embed, /2027 Major Poker Series Schedules/);
  assert.match(embed, /Powered By Smarter\.Poker/);
  assert.ok(!/[\u2014\u2013]/.test(embed), 'Zero em/en dashes in embed UI');

  const cron = read('pages/api/cron/signup-welcome-back.js');
  assert.match(cron, /notifyOwner:/);
});
