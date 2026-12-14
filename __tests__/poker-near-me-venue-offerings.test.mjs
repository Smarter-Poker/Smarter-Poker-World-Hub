/**
 * Poker Near Me shows a Club Commander room's opt-in Membership Plans and
 * Earned Rewards ladder (2026-12-13). The feed is the zero-PII Commander
 * endpoint; a room that has not opted in shows nothing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  normalizeVenueOfferings,
  planPriceLabel,
  planPerks,
  safeOfferingColor,
  fetchVenueOfferings,
  __resetVenueOfferingsCache,
} from '../src/lib/poker-near-me/venueOfferings.mjs';

const FEED = {
  success: true,
  data: {
    membership_plans_published: true,
    earned_rewards_published: true,
    membership_plans: [
      { tier: 'monthly', name: 'Monthly', price_monthly: 49, comp_multiplier: 1.5, seat_fee_discount_pct: 10, priority_waitlist: true, color: '#1054AE', custom_perks: ['Free Coffee'] },
    ],
    earned_rewards: {
      program_name: 'JAQK Rewards', points_per_hour: 10, points_per_tournament: 25, promo_multiplier: 2, promo_multiplier_label: 'Morning Grinder', reset_cadence: 'monthly',
      tiers: [{ tier: 'standard', label: 'Silver', points: 0 }, { tier: 'gold', label: 'Gold', points: 500, perk: '5% Off Seat Time', color: 'url(javascript:x)' }],
    },
  },
};

test('a published room yields plans and a ladder', () => {
  const o = normalizeVenueOfferings(FEED);
  assert.equal(o.plans[0].price, '$49 / Month');
  assert.deepEqual(o.plans[0].perks, ['1.5x Comps', '10% Off Seat Time', 'Priority Waitlist', 'Free Coffee']);
  assert.equal(o.rewards.name, 'JAQK Rewards');
  assert.equal(o.rewards.promo, '2x Morning Grinder');
  assert.equal(o.rewards.cadence, 'Resets Monthly');
  assert.equal(o.rewards.tiers[1].color, '#1054AE');
});

test('a room that opted in to nothing shows nothing', () => {
  assert.equal(normalizeVenueOfferings({ success: true, data: { membership_plans: null, earned_rewards: null } }), null);
  assert.equal(normalizeVenueOfferings({ success: false }), null);
  assert.equal(normalizeVenueOfferings(null), null);
  assert.equal(normalizeVenueOfferings({ success: true, data: { ...FEED.data, membership_plans_published: false, earned_rewards_published: false } }), null);
  const onlyPlans = normalizeVenueOfferings({ success: true, data: { ...FEED.data, earned_rewards_published: false } });
  assert.equal(onlyPlans.rewards, null);
  const onlyRewards = normalizeVenueOfferings({ success: true, data: { ...FEED.data, membership_plans_published: false } });
  assert.deepEqual(onlyRewards.plans, []);
});

test('prices and colors are never invented', () => {
  assert.equal(planPriceLabel({}), '');
  assert.equal(planPriceLabel({ price_daily: 7.5 }), '$7.50 / Day');
  assert.deepEqual(planPerks({ comp_multiplier: 1 }), []);
  assert.equal(safeOfferingColor('red'), '#1054AE');
});

test('many cards for one room make one request, and a bad id makes none', async () => {
  __resetVenueOfferingsCache();
  let calls = 0;
  const fake = async (url) => { calls += 1; assert.match(url, /^\/api\/commander\/public\/venue-offerings\?venue_id=42$/); return { ok: true, json: async () => FEED }; };
  await Promise.all([fetchVenueOfferings(42, fake), fetchVenueOfferings('42', fake), fetchVenueOfferings(42, fake)]);
  assert.equal(calls, 1);
  assert.equal(await fetchVenueOfferings('abc', fake), null);
  assert.equal(await fetchVenueOfferings('9999999999999999', fake), null);
  assert.equal(calls, 1);
});

test('the club page and the venue card are wired to the feed', () => {
  const page = fs.readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  assert.match(page, /<VenueMembershipRewards venueId=\{venue\.id\}/);
  const card = fs.readFileSync(new URL('../src/components/poker-near-me/VenueCard.js', import.meta.url), 'utf8');
  assert.match(card, /<VenueOfferingsChip venueId=\{venue\.id\} \/>/);
  assert.match(card, /IntersectionObserver/);
  assert.match(card, /data-testid="venue-card-rewards-cta"/);
  const floor = fs.readFileSync(new URL('../src/components/social/LiveClubFloorPanel.jsx', import.meta.url), 'utf8');
  assert.match(floor, /<VenueMembershipRewards venueId=\{resolvedVenueId\}/);
  assert.match(floor, /showVenueOfferings && !compact/);
  const social = fs.readFileSync(new URL('../pages/hub/social-pages/[pageId].js', import.meta.url), 'utf8');
  assert.match(social, /<LiveClubFloorPanel\s+showVenueOfferings/);
  const panel = fs.readFileSync(new URL('../src/components/poker-near-me/VenueMembershipRewards.jsx', import.meta.url), 'utf8');
  assert.match(panel, /receipt\?\.scope === scope/);
  assert.match(panel, /data-testid="check-my-rewards-cta"/);
});
