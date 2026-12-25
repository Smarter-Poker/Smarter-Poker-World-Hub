import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RECENT_SIGNUP_HINT_KEY,
  RECENT_SIGNUP_HINT_TTL_MS,
  maskSignupAlias,
  writeRecentSignupHint,
  readRecentSignupHint,
  clearRecentSignupHint,
} from '../src/lib/acquisition/recentSignupHint.mjs';
import {
  buildAutoPayoutWelcomeSms,
  attemptKingsClubAdOfferAutoPayout,
} from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Root cause 1: Dec 23-31 25-chip SQL triggers never hijack bound ticket35 offers', () => {
  const mig = readRepo('supabase/migrations/20261225191907_protect_ticket35_from_december_chip_trigger.sql');
  assert.match(mig, /CREATE OR REPLACE FUNCTION smarter_private\.is_december_free_signup/);
  assert.match(mig, /CREATE OR REPLACE FUNCTION public\.fn_ca_signup_bonus_on_member/);
  assert.match(mig, /CREATE OR REPLACE FUNCTION public\.fn_ca_kingfish_signup_bonus_on_event/);
  // All three must check club_invite_promo_offers for ticket35
  assert.equal((mig.match(/offer_type = 'ticket35'/g) || []).length >= 3, true);
  // Paid $1 VIP qualification & transient SQLSTATE rethrows must stay intact
  assert.match(mig, /vip_signup_promo_qualified/);
  assert.equal((mig.match(/40P01/g) || []).length >= 2, true);
});

test('Root cause 2: Personal host welcome SMS formats cleanly and fires once on auto_issued while respecting sms_opt_out', async () => {
  const chipsSms = buildAutoPayoutWelcomeSms({ offerType: 'chips25', username: 'Austin99' });
  assert.match(chipsSms, /Dan from KINGS CLUB/i);
  assert.match(chipsSms, /25 Free/i);
  assert.match(chipsSms, /Reply STOP to opt out\./);
  assert.equal(chipsSms.includes('—'), false, 'SMS must never contain em dashes');

  const ticketSms = buildAutoPayoutWelcomeSms({
    offerType: 'ticket35',
    username: 'Quincy8524',
    nextTournament35: { url: 'https://smarter.poker/hub/club-arena/tournaments/nightly-35k' },
  });
  assert.match(ticketSms, /35 Free Nightly 35K Tournament Ticket/i);
  assert.match(ticketSms, /nightly-35k/);
  assert.match(ticketSms, /Reply STOP to opt out\./);

  // Verify attemptKingsClubAdOfferAutoPayout sends host welcome SMS when opted in
  const smsCalls = [];
  const makeSupabase = (smsOptOut) => ({
    from: (table) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (table === 'profiles') {
              return { data: { username: 'Austin99', phone: '+15551234567', sms_opt_out: smsOptOut }, error: null };
            }
            return { data: null, error: null };
          },
          order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        }),
        in: () => ({ limit: async () => ({ data: [], error: null }) }),
      }),
      upsert: async () => ({ error: null }),
    }),
    rpc: async (fn) => {
      if (fn === 'fn_claim_kings_club_ad_offer') {
        return { data: { success: true, status: 'auto_issued', offer_type: 'ticket35', amount: 35, replayed: false }, error: null };
      }
      return { data: null, error: null };
    },
  });

  await attemptKingsClubAdOfferAutoPayout(makeSupabase(false), {
    userId: '11111111-1111-4111-8111-111111111111',
    explicitOffer: 'ticket35',
    email: 'player@example.com',
    phone: '+15551234567',
    sendEmail: null,
    sendCapi: null,
    notifyPlayer: () => {},
    sendSms: async (body, opts) => {
      smsCalls.push({ body, opts });
      return { ok: true };
    },
  });
  assert.equal(smsCalls.length, 1);
  assert.equal(smsCalls[0].opts.to, '+15551234567');
  assert.match(smsCalls[0].opts.messageKey, /^kc-ad-offer-welcome-sms:/);

  // Respects sms_opt_out = true
  const optOutCalls = [];
  await attemptKingsClubAdOfferAutoPayout(makeSupabase(true), {
    userId: '11111111-1111-4111-8111-111111111111',
    explicitOffer: 'ticket35',
    email: 'player@example.com',
    phone: '+15551234567',
    sendEmail: null,
    sendCapi: null,
    notifyPlayer: () => {},
    sendSms: async (body, opts) => {
      optOutCalls.push({ body, opts });
      return { ok: true };
    },
  });
  assert.equal(optOutCalls.length, 0, 'Opted-out player must never receive welcome SMS');
});

test('Root cause 3: /i/[code] and /api/og/club-invite render offer-aware OG metadata and OAuth preconnect hints', () => {
  const inviteSrc = readRepo('pages/i/[code].js');
  assert.match(inviteSrc, /adOffer:\s*resolvedCardOffer/);
  assert.match(inviteSrc, /&offer=\$\{encodeURIComponent\(adOffer\)\}/);
  assert.match(inviteSrc, /Free 35 Ticket For Nightly \$35K GTD/);
  assert.match(inviteSrc, /25 Free Bankroll Builder Chips/);
  assert.match(inviteSrc, /rel="preconnect" href="https:\/\/www\.facebook\.com"/);
  assert.match(inviteSrc, /rel="preconnect" href="https:\/\/graph\.facebook\.com"/);

  const ogSrc = readRepo('pages/api/og/club-invite.js');
  assert.match(ogSrc, /NIGHTLY \$35,000 GTD - FREE TICKET INCLUDED/);
  assert.match(ogSrc, /25 FREE BANKROLL BUILDER CHIPS/);
  assert.match(ogSrc, /offerBadge/);

  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(signupSrc, /rel="preconnect" href="https:\/\/www\.facebook\.com"/);
  assert.match(signupSrc, /rel="preconnect" href="https:\/\/graph\.facebook\.com"/);
});

test('Root cause 4: Returning-device duplicate signup hint stores zero PII, expires after 24h, and wires into /auth/signup', () => {
  assert.equal(maskSignupAlias('rebecca@gmail.com'), 're***@gmail.com');
  assert.equal(maskSignupAlias('Beccaaa'), 'Bec***a');
  assert.equal(maskSignupAlias('Ab'), 'A**');

  const store = makeMemoryStorage();
  const t0 = 1_700_000_000_000;
  writeRecentSignupHint(store, { provider: 'facebook', alias: 'RebeccaSchultz@gmail.com', nowMs: t0 });
  const raw = store.getItem(RECENT_SIGNUP_HINT_KEY);
  assert.equal(raw.includes('RebeccaSchultz'), false, 'Raw email must never be persisted');

  const fresh = readRecentSignupHint(store, t0 + 60_000);
  assert.equal(fresh.provider, 'facebook');
  assert.equal(fresh.providerLabel, 'Facebook');
  assert.equal(fresh.maskedAlias, 'Re***@gmail.com');

  const expired = readRecentSignupHint(store, t0 + RECENT_SIGNUP_HINT_TTL_MS + 1000);
  assert.equal(expired, null);
  assert.equal(store.getItem(RECENT_SIGNUP_HINT_KEY), null);

  clearRecentSignupHint(store);

  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(signupSrc, /data-testid="signup-returning-device-hint"/);
  assert.match(signupSrc, /writeRecentSignupHint/);
  assert.match(signupSrc, /readRecentSignupHint/);
});

test('Root cause 5: Invite funnel filters synthetic/bot UAs and internal Kings Club lead feed is x-lead-key gated and filters cert accounts', () => {
  const funnelSrc = readRepo('pages/api/analytics/invite-funnel.js');
  assert.match(funnelSrc, /export function isSyntheticFunnelUserAgent/);
  assert.match(funnelSrc, /headlesschrome/i);
  assert.match(funnelSrc, /playwright/i);
  assert.match(funnelSrc, /facebookexternalhit/i);
  assert.match(funnelSrc, /if \(isSyntheticFunnelUserAgent\(req\.headers\['user-agent'\]\)\)/);

  const feedSrc = readRepo('pages/api/internal/kings-club-lead-feed.js');
  assert.match(feedSrc, /fn_service_lead_key_ok/);
  assert.match(feedSrc, /x-lead-key/);
  assert.match(feedSrc, /status\(401\)/);
  assert.match(feedSrc, /export function isSyntheticProfileRow/);
  assert.match(feedSrc, /postdeploy\|crest_cert\|certchan/i);
  assert.match(feedSrc, /action === 'signups'/);
  assert.match(feedSrc, /action === 'funnel_health'/);
});
