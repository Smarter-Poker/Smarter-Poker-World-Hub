/**
 * GET /api/offerwall/feed
 * Signed-in players receive one merged, catalog-backed Earn Diamonds offer
 * list from every registered adapter + `micro_task_offers`, along with
 * server-side `completed` and `inProgress` history and profile matching.
 * Identity comes from the session JWT, never a query id.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { playerSessionVerdict } from '../../../src/lib/horses/playerSessionAccess.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { buildOfferFeed } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import {
  applyForYouRanking,
  baseCatalogCache,
  createBaseCatalogCache,
  computeOfferSignals,
  filterOffersByGeo,
  geoBucketOf,
  markPreviouslyInstalled,
  normalizeGeoBucket,
  priorListedPayouts,
  scrubOfferCopy,
} from '../../../src/lib/offerwall/feedIntelligence.mjs';

async function loadSurveyRow(supabase, userId) {
  if (typeof supabase?.from !== 'function') return null;
  try {
    const query = supabase
      .from('player_profile_survey')
      .select('completed_at, rewarded_at, status, attempt_count, answers, phone_os, age_range, stakes_range')
      .eq('user_id', userId);
    if (typeof query?.maybeSingle !== 'function') return null;
    const { data, error } = await query.maybeSingle();
    return error ? null : (data || null);
  } catch {
    return null;
  }
}

async function loadLedgerRows(supabase, userId) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('offerwall_ledger')
      .select('provider, status, diamonds, created_at, raw_payload')
      .eq('user_id', userId);
    if (typeof query?.in !== 'function') return [];
    const filtered = query.in('status', ['credited', 'screened_out']);
    const ordered = typeof filtered?.order === 'function'
      ? filtered.order('created_at', { ascending: false })
      : filtered;
    const limited = typeof ordered?.limit === 'function' ? ordered.limit(500) : ordered;
    const { data, error } = await limited;
    if (error) console.error('[offerwall/feed] completed offers could not be read:', error.message);
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function loadActivityRows(supabase, userId) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('offerwall_user_activity')
      .select('provider, offer_id, event, diamonds, listed_diamonds, claimed_minutes, title, category, repeatable, created_at')
      .eq('user_id', userId);
    if (typeof query?.order !== 'function') return [];
    const ordered = query.order('created_at', { ascending: false });
    const limited = typeof ordered?.limit === 'function' ? ordered.limit(1000) : ordered;
    const { data, error } = await limited;
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function loadCatalogRowsUncached(supabase) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('micro_task_offers')
      .select('id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, previous_payout_diamonds, estimated_minutes, claimed_minutes, requirements, milestones, tracking_url, hero_image, rating, conversion, status, featured, hidden_reason, measured_success_rate, first_seen_at, updated_at');
    if (typeof query?.in !== 'function') return [];
    const filtered = query.in('status', ['live', 'featured', 'probation']);
    const limited = typeof filtered?.limit === 'function' ? filtered.limit(3000) : filtered;
    const { data, error } = await limited;
    if (error || !Array.isArray(data)) return [];
    return data.filter((row) => String(row?.hidden_reason || '').trim() === '');
  } catch {
    return [];
  }
}

/**
 * Rows every player shares. Kept 60 seconds beside the catalog, so a warm
 * request reads only the signed-in player's own rows.
 */
const ratingRowsCache = createBaseCatalogCache();
const outcomeRowsCache = createBaseCatalogCache();

/** Gated base catalog: 60s stale-while-revalidate, cleared by an admin sync. */
function loadCatalogRows(supabase) {
  return baseCatalogCache.get(() => loadCatalogRowsUncached(supabase));
}

/** Lightweight per-user overlay applied on top of the shared base catalog. */
export function applyUserOverlay(offers, { geoBucket, sort, surveyRow, activityRows, now = Date.now() } = {}) {
  const prior = priorListedPayouts(activityRows);
  let rows = filterOffersByGeo(offers, geoBucket).map((offer) => {
    const scrubbed = scrubOfferCopy(offer);
    const signals = computeOfferSignals(scrubbed, { priorPayouts: prior, now });
    return {
      ...scrubbed,
      ...(signals.payoutBoosted ? { payoutBoosted: true, previousPayoutDiamonds: signals.previousPayoutDiamonds } : {}),
      ...(signals.endingSoon ? { endingSoon: true } : {}),
    };
  });
  rows = markPreviouslyInstalled(rows, activityRows);
  if (sort === 'for_you') rows = applyForYouRanking(rows, { surveyRow, activityRows });
  return rows;
}

async function loadPlayerRatingRows(supabase) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('micro_task_player_ratings')
      .select('offer_key, user_id, rating');
    const limited = typeof query?.limit === 'function' ? query.limit(5000) : query;
    const { data, error } = await limited;
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function loadGlobalOutcomeRows(supabase) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('offerwall_user_activity')
      .select('user_id, provider, offer_id, event, duration_seconds, created_at');
    if (typeof query?.in !== 'function') return [];
    const filtered = query.in('event', ['start', 'credit', 'screenout', 'reversal']);
    const limited = typeof filtered?.limit === 'function' ? filtered.limit(5000) : filtered;
    const { data, error } = await limited;
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function loadReferralProgress(supabase, userId) {
  const empty = { totalInvited: 0, verifiedCount: 0, paidCount: 0, chipsPaid: 0 };
  if (typeof supabase?.from !== 'function' || !userId) return empty;
  try {
    const [refRes, awardRes] = await Promise.all([
      supabase
        .from('referrals')
        .select('referee_id, status')
        .eq('referrer_id', userId)
        .limit(500),
      supabase
        .from('player_survey_referral_chip_awards')
        .select('referee_id, chips')
        .eq('referrer_id', userId)
        .limit(500),
    ]);
    const referrals = !refRes?.error && Array.isArray(refRes?.data) ? refRes.data : [];
    const awards = !awardRes?.error && Array.isArray(awardRes?.data) ? awardRes.data : [];
    const awardedSet = new Set(awards.map((row) => String(row?.referee_id || '').trim()).filter(Boolean));
    const invitedSet = new Set(referrals.map((row) => String(row?.referee_id || '').trim()).filter(Boolean));
    for (const id of awardedSet) invitedSet.add(id);
    const verifiedSet = new Set(awardedSet);
    for (const row of referrals) {
      const status = String(row?.status || '').trim().toLowerCase();
      const rid = String(row?.referee_id || '').trim();
      if (rid && (status === 'verified' || status === 'completed' || status === 'active' || status === 'rewarded')) {
        verifiedSet.add(rid);
      }
    }
    const chipsPaid = awards.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row?.chips) || 0)), 0);
    return {
      totalInvited: invitedSet.size,
      verifiedCount: verifiedSet.size,
      paidCount: awards.length,
      chipsPaid,
    };
  } catch {
    return empty;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/feed'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  // The token is verified here without a network call. Whether its session is
  // still alive is asked at the same time as the player's rows, and nothing is
  // answered until that says alive.
  const started = Date.now();
  let token = '';
  const { user } = await getServerUserWithFallback(req, supabase, {
    verifySession: async (_user, bearer) => { token = bearer; return 'alive'; },
  });
  if (!user) return res.status(401).json({ error: 'Invalid token' });
  const verified = Date.now();

  const stableId = stableOfferwallUserId(user.id);
  if (!stableId) return res.status(400).json({ error: 'Account id cannot be used with offerwalls' });

  const [session, surveyRow, ledgerRows, activityRows, catalogRows, playerRatingRows, globalOutcomeRows, referralProgress] = await Promise.all([
    playerSessionVerdict(supabase, user.id, token),
    loadSurveyRow(supabase, stableId),
    loadLedgerRows(supabase, stableId),
    loadActivityRows(supabase, stableId),
    loadCatalogRows(supabase),
    ratingRowsCache.get(() => loadPlayerRatingRows(supabase)),
    outcomeRowsCache.get(() => loadGlobalOutcomeRows(supabase)),
    loadReferralProgress(supabase, stableId),
  ]);
  if (session === 'revoked') return res.status(401).json({ error: 'SESSION_REVOKED' });
  if (session !== 'alive') return res.status(503).json({ error: 'SESSION_CHECK_UNAVAILABLE' });
  const loaded = Date.now();

  const surveyCompleted = Boolean(
    surveyRow?.rewarded_at
    || (surveyRow?.completed_at && surveyRow?.status !== 'failed')
    || (surveyRow?.completed_at && Number(surveyRow?.attempt_count || 0) >= 2),
  );

  const feed = await buildOfferFeed({
    req,
    userId: stableId,
    env: process.env,
    surveyCompleted,
    surveyRow,
    ledgerRows,
    activityRows,
    catalogRows,
    playerRatingRows,
    globalOutcomeRows,
    referralProgress,
  });

  const requestedGeo = normalizeGeoBucket(Array.isArray(req.query?.geo) ? req.query.geo[0] : req.query?.geo);
  const geoBucket = requestedGeo || geoBucketOf(req.headers?.['x-vercel-ip-country'] || '');
  const sort = String(Array.isArray(req.query?.sort) ? req.query.sort[0] : (req.query?.sort || '')).trim().toLowerCase();
  const overlaid = applyUserOverlay(feed.offers, { geoBucket, sort, surveyRow, activityRows });

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Server-Timing', `auth;dur=${verified - started}, load;dur=${loaded - verified}, build;dur=${Date.now() - loaded}`);
  return res.status(200).json({
    geo: geoBucket,
    userId: stableId,
    dailyCap: feed.dailyCap,
    unlimited: feed.unlimited,
    categories: feed.categories,
    featured: feed.featured || null,
    offers: overlaid,
    completed: feed.completed,
    inProgress: feed.inProgress,
    streak: feed.streak,
    referralProgress: feed.referralProgress,
    anomalies: feed.anomalies,
    failures: feed.failures,
    providers: feed.providers,
    beforeGate: feed.beforeGate,
    afterGate: feed.afterGate,
    cached: feed.cached,
    generatedAt: feed.generatedAt,
  });
}
