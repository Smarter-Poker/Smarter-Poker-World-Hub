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
  extractMetaAdIdFromParams,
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
