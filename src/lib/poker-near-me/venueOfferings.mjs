/**
 * Club Commander opt-in public offerings (membership plans, earned rewards
 * ladder, and active poker leagues) for Poker Near Me. Reads the zero-PII
 * Commander feed GET /api/commander/public/venue-offerings?venue_id=<id>, with
 * fallback to GET /api/commander/leagues/active?venue_id=<id> for active room
 * leagues.
 */
import { getScoringLabel, formatPrizePoolSummary } from '../commanderLeagueDisplay.js';
import { publicVenueLeaguesUrl, normalizePublicVenueLeague } from '../commanderPublicReads.js';
import { retryAfterMs } from '../retryAfter.mjs';

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PERIODS = [
  ['price_daily', 'Day'],
  ['price_weekly', 'Week'],
  ['price_monthly', 'Month'],
  ['price_yearly', 'Year'],
];
const CADENCE = {
  lifetime: 'Lifetime Points',
  monthly: 'Resets Monthly',
  quarterly: 'Resets Quarterly',
  annual: 'Resets Yearly',
  yearly: 'Resets Yearly',
};

export function safeOfferingColor(raw, fallback = '#1054AE') {
  const s = String(raw || '').trim();
  return HEX.test(s) ? s : fallback;
}

function cleanText(v, max = 80) {
  return String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return null;
  return Number.isInteger(v) ? `$${v}` : `$${v.toFixed(2)}`;
}

export function planPriceLabel(plan) {
  for (const [key, unit] of PERIODS) {
    const m = plan && plan[key] != null ? money(plan[key]) : null;
    if (m) return `${m} / ${unit}`;
  }
  return '';
}

export function planPerks(plan) {
  if (!plan) return [];
  const out = [];
  const comp = Number(plan.comp_multiplier || 1);
  if (comp > 1) out.push(`${comp}x Comps`);
  const seat = Number(plan.seat_fee_discount_pct || 0);
  if (seat > 0) out.push(`${seat}% Off Seat Time`);
  const tourn = Number(plan.tournament_discount_pct || 0);
  if (tourn > 0) out.push(`${tourn}% Off Tournaments`);
  if (plan.priority_waitlist) out.push('Priority Waitlist');
  if (plan.reserved_seating) out.push('Reserved Seating');
  if (plan.free_food_drinks) out.push('Free Food And Drinks');
  if (plan.free_parking) out.push('Free Parking');
  const guests = Number(plan.guest_passes_per_month || 0);
  if (guests > 0) out.push(`${guests} Guest Pass${guests === 1 ? '' : 'es'} / Month`);
  for (const p of Array.isArray(plan.custom_perks) ? plan.custom_perks : []) {
    const t = cleanText(typeof p === 'string' ? p : p?.label || p?.name, 48);
    if (t) out.push(t);
  }
  return out.slice(0, 8);
}

/** Normalize the feed into what the page draws, or null when nothing is published. */
export function normalizeVenueOfferings(json) {
  const d = json && json.success === true ? json.data : null;
  if (!d) return null;
  const plans = d.membership_plans_published === true && Array.isArray(d.membership_plans)
    ? d.membership_plans
        .map((p) => ({
          key: cleanText(p.tier || p.name, 40),
          name: cleanText(p.name || p.tier, 40),
          description: cleanText(p.description, 140),
          color: safeOfferingColor(p.color),
          price: planPriceLabel(p),
          perks: planPerks(p),
        }))
        .filter((p) => p.name)
    : [];
  const r = d.earned_rewards;
  const rewards = d.earned_rewards_published === true && r && Array.isArray(r.tiers) && r.tiers.length
    ? {
        name: cleanText(r.program_name, 48) || 'Earned Rewards',
        pointsPerHour: Number(r.points_per_hour || 0),
        pointsPerTournament: Number(r.points_per_tournament || 0),
        promo: Number(r.promo_multiplier || 1) > 1
          ? `${Number(r.promo_multiplier)}x ${cleanText(r.promo_multiplier_label, 32) || 'Points Active'}`.trim()
          : '',
        cadence: CADENCE[r.reset_cadence] || CADENCE.lifetime,
        tiers: r.tiers.map((t) => ({
          key: cleanText(t.tier, 24),
          label: cleanText(t.label, 32),
          points: Math.max(0, Number(t.points || 0)),
          perk: cleanText(t.perk, 80),
          color: safeOfferingColor(t.color),
        })).filter((t) => t.label),
      }
    : null;
  const rawLeagues = d.leagues_published === false
    ? []
    : (Array.isArray(d.leagues) ? d.leagues : (Array.isArray(d.active_leagues) ? d.active_leagues : []));
  const leagues = rawLeagues
    .map((l) => normalizePublicVenueLeague(l, { getScoringLabel, formatPrizePoolSummary }))
    .filter(Boolean);
  if (!plans.length && !(rewards && rewards.tiers.length) && !leagues.length) return null;
  return { plans, rewards: rewards && rewards.tiers.length ? rewards : null, leagues };
}

import {
  readPnmOfflineCache,
  writePnmOfflineCache,
  STATE_PACK_TTL_MS,
} from './offlineCache.js';

const cache = new Map();
const leaguesCache = new Map();
const TTL_MS = 60_000;

function matchesVenueScope(leagueEntry, numericVenueId) {
  if (!leagueEntry) return false;
  if (Number.isFinite(leagueEntry.venueId) && leagueEntry.venueId > 0) {
    return leagueEntry.venueId === numericVenueId;
  }
  if (Array.isArray(leagueEntry.venues) && leagueEntry.venues.length > 0) {
    return leagueEntry.venues.includes(numericVenueId);
  }
  // When the endpoint already scoped by ?venue_id=<id> and omitted venue columns, accept the row.
  return true;
}

/** Normalize `/api/commander/leagues/active?venue_id=<id>` response payload. */
export function normalizeVenueActiveLeaguesResponse(json, venueId = null) {
  const rawList = Array.isArray(json?.data?.leagues)
    ? json.data.leagues
    : (Array.isArray(json?.leagues) ? json.leagues : (Array.isArray(json?.data) ? json.data : []));
  const numericVenueId = Number(venueId);
  const hasScope = Number.isSafeInteger(numericVenueId) && numericVenueId > 0;
  return rawList
    .map((l) => normalizePublicVenueLeague(l, { getScoringLabel, formatPrizePoolSummary }))
    .filter((entry) => Boolean(entry) && (!hasScope || matchesVenueScope(entry, numericVenueId)));
}

/** One shared request per venue per minute, so many cards never stampede the feed. */
export function fetchVenueOfferings(venueId, fetchImpl = (typeof fetch === 'function' ? fetch : null)) {
  const id = String(venueId ?? '');
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)) || !fetchImpl) return Promise.resolve(null);
  const hit = cache.get(id);
  if (hit && Math.abs(Date.now() - hit.at) < TTL_MS) return hit.promise;
  const offlineKey = `venue_offerings:${id}`;
  const promise = fetchImpl(`/api/commander/public/venue-offerings?venue_id=${id}`)
    .then(async (res) => {
      if (!res || !res.ok) {
        // REFUSED-RETRIES-WAIT-FOR-THE-SERVER-1 (2026-12-21): a refusal (429)
        // used to drop this venue's shared answer, so the next card that mounted
        // asked again at once, inside the window the server had just refused.
        // The refused answer now stands for exactly the wait the server named.
        if (res?.status === 429) {
          const refusedFor = retryAfterMs(res, null, { maxMs: TTL_MS });
          cache.set(id, { at: Date.now() - TTL_MS + refusedFor, promise });
          return readPnmOfflineCache(offlineKey, { allowExpiredWhenOffline: true })?.data || null;
        }
        const isTransient = !res || (typeof res.status === 'number' && (res.status >= 500 || res.status === 408));
        if (isTransient) {
          cache.delete(id);
          return readPnmOfflineCache(offlineKey, { allowExpiredWhenOffline: true })?.data || null;
        }
        return null;
      }
      const json = await res.json();
      if (!json || json.success !== true) {
        cache.delete(id);
        return readPnmOfflineCache(offlineKey, { allowExpiredWhenOffline: true })?.data || null;
      }
      const normalized = normalizeVenueOfferings(json);
      if (normalized != null) {
        writePnmOfflineCache(offlineKey, normalized, STATE_PACK_TTL_MS);
      }
      return normalized;
    })
    .catch(() => {
      cache.delete(id);
      return readPnmOfflineCache(offlineKey, { allowExpiredWhenOffline: true })?.data || null;
    });
  if (!cache.has(id) && cache.size >= 200) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(id, { at: Date.now(), promise });
  return promise;
}

/**
 * Fetch active Club Commander poker leagues for a venue:
 *   1. Uses `venue-offerings` `leagues` field when already published there.
 *   2. Falls back to `/api/commander/leagues/active?venue_id=<id>`.
 */
export function fetchVenueActiveLeagues(venueId, fetchImpl = (typeof fetch === 'function' ? fetch : null)) {
  const id = String(venueId ?? '');
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)) || !fetchImpl) return Promise.resolve([]);
  const hit = leaguesCache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;

  const promise = (async () => {
    const offerings = await fetchVenueOfferings(id, fetchImpl);
    if (offerings && Array.isArray(offerings.leagues) && offerings.leagues.length > 0) {
      return offerings.leagues.filter((entry) => matchesVenueScope(entry, Number(id)));
    }
    try {
      const res = await fetchImpl(publicVenueLeaguesUrl(id));
      if (!res || !res.ok) return [];
      const json = await res.json();
      if (json && json.success === false) return [];
      return normalizeVenueActiveLeaguesResponse(json, id);
    } catch {
      return [];
    }
  })();

  leaguesCache.set(id, { at: Date.now(), promise });
  return promise;
}

export function __resetVenueOfferingsCache() {
  cache.clear();
  leaguesCache.clear();
}
