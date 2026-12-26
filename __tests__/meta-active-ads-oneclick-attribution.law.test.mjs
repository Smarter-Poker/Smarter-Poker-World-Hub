/**
 * LAW: ACTIVE META ADS RESOLVE EXACT OFFER + AD_ID AND PROMOTE 1-CLICK FACEBOOK SIGNUP (2026-12-25)
 *
 * Root causes permanently hardened against regression:
 *   1. `/i/[code]` and `/auth/signup` previously ran regex-only
 *      `inferKingsClubAdOfferFromCampaign` on numeric Meta `utm_content={{ad.id}}`
 *      params without consulting `public.club_invite_ad_offer_map`, so clicks on
 *      the 4 Nightly 35K Website Conversion ads (`120249467533840539`,
 *      `120249467533830539`, `120249467579180539`, `120249467579210539`) fell
 *      back to `chips25` instead of `ticket35`.
 *   2. `resolveUserKingsClubAdOffer` skipped hydrating `adId` when `explicitOffer`
 *      was already present, leaving `club_invite_promo_offers.ad_id = NULL` on
 *      100% of Website Conversion signups.
 *   3. Facebook ad visitors landing on `/auth/signup` lacked explicit 1-click
 *      automatic account creation guidance explaining that Facebook imports
 *      their Name & Email automatically with no form to re-enter.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  appendSafeAttributionQuery,
  extractMetaAdIdFromParams,
  extractSafeAttributionSearch,
  resolveKingsClubAdOfferWithMap,
} from '../src/lib/acquisition/kingsClubAdOffers.mjs';
import {
  resolveUserKingsClubAdOffer,
  seedKingsClubAdOffer,
} from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

function mockOfferMapDb(rows = []) {
  return {
    from(table) {
      assert.equal(table, 'club_invite_ad_offer_map');
      return {
        select() {
          return {
            in(_col, keys) {
              return {
                limit() {
                  return Promise.resolve({
                    data: rows.filter((r) => keys.includes(r.ad_or_campaign_id)),
                  });
                },
              };
            },
          };
        },
      };
    },
  };
}

test('extractMetaAdIdFromParams accepts 8-24 digit Meta ad IDs and rejects arbitrary labels', () => {
  assert.equal(extractMetaAdIdFromParams({ utmContent: '120249467533840539' }), '120249467533840539');
  assert.equal(extractMetaAdIdFromParams({ adId: '120249467579210539', utmContent: 'other' }), '120249467579210539');
  assert.equal(extractMetaAdIdFromParams({ utmContent: 'nightly_35k_banner' }), null);
  assert.equal(extractMetaAdIdFromParams({ adId: '12345' }), null);
});

test('resolveKingsClubAdOfferWithMap resolves mapped ticket35 ads BEFORE generic Facebook chips25 fallback', async () => {
  const db = mockOfferMapDb([
    { ad_or_campaign_id: '120249467533840539', offer_type: 'ticket35', label: 'New Leads Ad - Nightly 35K Trailer v6' },
    { ad_or_campaign_id: '120249467579200539', offer_type: 'chips25', label: 'Deposit Players Lightning 2' },
  ]);

  const ticketRes = await resolveKingsClubAdOfferWithMap(db, {
    utmSource: 'fb',
    utmCampaign: '120249467533780539',
    utmContent: '120249467533840539',
    fbclid: 'IwZXh0bgNhZW0CMTAA_valid_click_id',
  });
  assert.equal(ticketRes.offerType, 'ticket35');
  assert.equal(ticketRes.offerSource, 'ad_offer_map');
  assert.equal(ticketRes.adId, '120249467533840539');

  const chipsRes = await resolveKingsClubAdOfferWithMap(db, {
    utmSource: 'fb',
    utmCampaign: '120249467579170539',
    utmContent: '120249467579200539',
  });
  assert.equal(chipsRes.offerType, 'chips25');
  assert.equal(chipsRes.offerSource, 'ad_offer_map');
  assert.equal(chipsRes.adId, '120249467579200539');

  // Unmapped Facebook ad still defaults to chips25 while preserving numeric adId
  const unmappedFb = await resolveKingsClubAdOfferWithMap(db, {
    utmSource: 'fb',
    utmContent: '120249999999999999',
  });
  assert.equal(unmappedFb.offerType, 'chips25');
  assert.equal(unmappedFb.offerSource, 'facebook_welcome_default');
  assert.equal(unmappedFb.adId, '120249999999999999');

  // Explicit ?offer= always wins while still preserving adId
  const explicit = await resolveKingsClubAdOfferWithMap(db, {
    offer: 'ticket35',
    utmSource: 'fb',
    utmContent: '120249467579200539',
  });
  assert.equal(explicit.offerType, 'ticket35');
  assert.equal(explicit.offerSource, 'explicit_param');
  assert.equal(explicit.adId, '120249467579200539');
});

test('resolveUserKingsClubAdOffer & seedKingsClubAdOffer always hydrate ad_id even when explicitOffer is set', async () => {
  const upserts = [];
  const fakeSb = {
    auth: {
      admin: {
        async getUserById() {
          return {
            data: {
              user: {
                email: 'player@example.com',
                app_metadata: {
                  signup_referral: {
                    code: 'ZG9YGMZ',
                    adOffer: 'ticket35',
                    adId: '120249467533840539',
                  },
                },
                user_metadata: {
                  acquisition_utm_campaign: '120249467533780539',
                  acquisition_utm_content: '120249467533840539',
                  acquisition_utm_source: 'fb',
                },
              },
            },
          };
        },
      },
    },
    from(table) {
      if (table === 'club_invite_promo_offers') {
        return {
          select() {
            return { eq() { return { maybeSingle: async () => ({ data: null }) }; } };
          },
          upsert(row) {
            upserts.push(row);
            return Promise.resolve({ error: null });
          },
        };
      }
      return {
        update() { return { eq() { return { is: async () => ({ error: null }) }; } }; },
      };
    },
  };

  const resolved = await resolveUserKingsClubAdOffer(fakeSb, {
    userId: '11111111-1111-4111-8111-111111111111',
    explicitOffer: 'ticket35',
  });
  assert.equal(resolved.offerType, 'ticket35');
  assert.equal(resolved.adId, '120249467533840539');
  assert.equal(resolved.utmCampaign, '120249467533780539');

  const seeded = await seedKingsClubAdOffer(fakeSb, {
    userId: '11111111-1111-4111-8111-111111111111',
    offerType: 'ticket35',
    utmCampaign: '120249467533780539',
    utmContent: '120249467533840539',
  });
  assert.equal(seeded.seeded, true);
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].offer_type, 'ticket35');
  assert.equal(upserts[0].ad_id, '120249467533840539');
  assert.equal(upserts[0].utm_campaign, '120249467533780539');
});

test('pages/i/[code].js and pages/auth/signup.js wire resolveKingsClubAdOfferWithMap, adId binding, and 1-click Facebook helper copy', () => {
  const inviteSrc = read('pages/i/[code].js');
  assert.match(inviteSrc, /resolveKingsClubAdOfferWithMap/);
  assert.match(inviteSrc, /adId:\s*clickedAdId/);

  const signupSrc = read('pages/auth/signup.js');
  assert.match(signupSrc, /resolveKingsClubAdOfferWithMap/);
  assert.match(signupSrc, /adId: initialPrefill\?\.adId \|\| resolvedOffer\?\.adId \|\| null/);
  assert.match(signupSrc, /data-testid="signup-facebook-oneclick-note"/);
  assert.match(signupSrc, /Uses Your Facebook Name &amp; Email Automatically/);

  const mig = read('supabase/migrations/20261225164843_seed_dec24_active_meta_ads_offer_map.sql');
  for (const adId of [
    '120249467533820539',
    '120249467533810539',
    '120249467533790539',
    '120249467533840539',
    '120249467533830539',
    '120249467579190539',
    '120249467579200539',
    '120249467579230539',
    '120249467579180539',
    '120249467579210539',
  ]) {
    assert.ok(mig.includes(adId), `migration must seed active Meta ad ID ${adId}`);
  }
});

test('extractSafeAttributionSearch and appendSafeAttributionQuery preserve utm_* and fbclid while stripping PII', () => {
  const qs = extractSafeAttributionSearch({
    utm_source: 'fb',
    utm_medium: 'paid',
    utm_campaign: '120249467533780539',
    utm_content: '120249467533840539',
    fbclid: 'IwZXh0bgNhZW0CMTAA_valid_click_id',
    email: 'secret@example.com',
    phone: '+15125550100',
    fn: 'Jane',
    p: 'encrypted-token',
    evil: '<script>alert(1)</script>',
  });
  assert.match(qs, /utm_source=fb/);
  assert.match(qs, /utm_content=120249467533840539/);
  assert.match(qs, /fbclid=IwZXh0bgNhZW0CMTAA_valid_click_id/);
  assert.doesNotMatch(qs, /email|phone|fn=|secret|512555|encrypted|script/i);

  const out = appendSafeAttributionQuery('/auth/signup?invite=ZG9YGMZ&ref=1&offer=ticket35', qs);
  const parsed = new URL(out, 'https://smarter.poker');
  assert.equal(parsed.pathname, '/auth/signup');
  assert.equal(parsed.searchParams.get('invite'), 'ZG9YGMZ');
  assert.equal(parsed.searchParams.get('offer'), 'ticket35');
  assert.equal(parsed.searchParams.get('utm_source'), 'fb');
  assert.equal(parsed.searchParams.get('utm_content'), '120249467533840539');
  assert.equal(parsed.searchParams.get('fbclid'), 'IwZXh0bgNhZW0CMTAA_valid_click_id');
  assert.equal(parsed.searchParams.get('email'), null);

  // Rejects protocol-relative or external URLs
  assert.equal(appendSafeAttributionQuery('https://evil.example/x', qs), 'https://evil.example/x');
  assert.equal(appendSafeAttributionQuery('//evil.example/x', qs), '//evil.example/x');

  const inviteSrc = read('pages/i/[code].js');
  assert.match(inviteSrc, /extractSafeAttributionSearch\(query\)/);
  assert.match(inviteSrc, /mergeSafeInviteAttribution\(rawEntryHref,\s*forwardAttrSearch\)/);
});

test('1-click Facebook CTA renders ABOVE the Meta IAB escape banner on /auth/signup for mobile above-the-fold conversion', () => {
  const signupSrc = read('pages/auth/signup.js');
  const fbCtaIdx = signupSrc.indexOf('data-testid="signup-mobile-facebook-cta"');
  const oneClickNoteIdx = signupSrc.indexOf('data-testid="signup-facebook-oneclick-note"');
  const escapeBannerIdx = signupSrc.indexOf('data-testid="signup-iab-escape-banner"');
  assert.ok(fbCtaIdx > 0 && oneClickNoteIdx > fbCtaIdx, '1-click helper note must sit right beneath the Facebook CTA');
  assert.ok(escapeBannerIdx > oneClickNoteIdx, 'Meta IAB escape banner must render AFTER the 1-click Facebook CTA so it never pushes the primary CTA below the fold');
});

test('bound ticket35 ad offers are protected from legacy 25-chip club_invite_chip_offers hijacking across verify-otp, join-club, and cron seeding', () => {
  const verifyOtp = read('pages/api/sms/verify-otp.js');
  assert.match(verifyOtp, /const holdsTicket35Offer = resolvedAdOfferType === 'ticket35' \|\| adOffer\?\.offer_type === 'ticket35'/);
  assert.match(verifyOtp, /if \(!isDisposable && !holdsTicket35Offer\)/);

  const joinClub = read('pages/api/club-arena/join-club.js');
  assert.match(joinClub, /\.from\('club_invite_promo_offers'\)\s*\.select\('offer_type'\)\s*\.eq\('user_id', user\.id\)\s*\.eq\('offer_type', 'ticket35'\)/);

  const cronOffers = read('src/lib/acquisition/kingsClubInviteOffers.mjs');
  assert.match(cronOffers, /sb\.from\('club_invite_promo_offers'\)\.select\('user_id'\)\.eq\('offer_type', 'ticket35'\)/);
  assert.match(cronOffers, /hasTicket35Set\.has\(c\.id\)/);
});

test('duplicated Meta ad creative 120249477013670539 is seeded and meta-leads auto-registers new creatives without clobbering overrides', () => {
  const mig = read('supabase/migrations/20261226144500_map_bankroll_ad_3_v10_copy_offer.sql');
  assert.match(mig, /'120249477013670539',\s*'chips25',\s*'New Leads Ad - Bankroll Ad 3 v10 - Copy'/);

  const webhook = read('pages/api/webhooks/meta-leads.js');
  assert.match(webhook, /\.from\('club_invite_ad_offer_map'\)\s*\.upsert\(/);
  assert.match(webhook, /onConflict:\s*'ad_or_campaign_id',\s*ignoreDuplicates:\s*true/);
  assert.match(webhook, /source:\s*'auto_inferred'/);
});

test('resolveKingsClubAdOfferWithMap auto-registers unmapped Website Conversion Meta ads with source=auto_inferred without clobbering operator rows', async () => {
  const upserts = [];
  const db = {
    from(table) {
      assert.equal(table, 'club_invite_ad_offer_map');
      return {
        select() {
          return {
            in() {
              return { limit: () => Promise.resolve({ data: [] }) };
            },
          };
        },
        upsert(row, opts) {
          upserts.push({ row, opts });
          return Promise.resolve({ error: null });
        },
      };
    },
  };
  const res = await resolveKingsClubAdOfferWithMap(db, {
    utmSource: 'fb',
    utmContent: '120249999999999999',
    utmCampaign: 'New Leads Ad - Nightly 35K Trailer v7',
  });
  assert.equal(res.offerType, 'ticket35');
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].row.ad_or_campaign_id, '120249999999999999');
  assert.equal(upserts[0].row.offer_type, 'ticket35');
  assert.equal(upserts[0].row.source, 'auto_inferred');
  assert.deepEqual(upserts[0].opts, { onConflict: 'ad_or_campaign_id', ignoreDuplicates: true });
});
