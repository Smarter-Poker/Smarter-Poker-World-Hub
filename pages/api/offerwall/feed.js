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
import { buildOfferFeed, extractPaidMilestonesByOffer } from '../../../src/lib/offerwall/feed/aggregate.mjs';
import { fillMissingStepsLater } from '../../../src/lib/offerwall/engine/missingSteps.mjs';
import {
  applyForYouRanking,
  baseCatalogCache,
  computeOfferSignals,
  filterOffersByGeo,
  geoBucketOf,
  markPreviouslyInstalled,
  normalizeGeoBucket,
  outcomeRowsCache,
  priorListedPayouts,
  ratingRowsCache,
  scrubOfferCopy,
} from '../../../src/lib/offerwall/feedIntelligence.mjs';
import {
  feedGuidance,
  readDiamondBalance,
  readGoalPrices,
  readRecentPayouts,
  within,
} from '../../../src/lib/offerwall/feed/playerGuidance.mjs';
import { releaseDueHolds } from '../../../src/lib/offerwall/payoutHold.mjs';
import { loadActivityRows, loadLedgerRows } from '../../../src/lib/offerwall/playerRows.mjs';
import { readMissingCreditTickets } from '../../../src/lib/offerwall/missingCreditTicket.mjs';
import { settleUnfinishedFor } from '../../../src/lib/offerwall/postbackInbox.mjs';
import { readSavedTasks } from '../../../src/lib/offerwall/savedTasks.mjs';
import { publishableTask } from '../../../src/lib/offerwall/campaignScreen.mjs';
import { surveyIsOver } from '../../../src/lib/playerSurvey/constants.mjs';
import { loadEarnConsent } from '../../../src/lib/offerwall/earnConsent.mjs';
import { isNativeAppRequest } from '../../../src/lib/offerwall/nativeAppMode.mjs';
import { readBigOfferOptIn } from '../../../src/lib/offerwall/bigOfferAlerts.mjs';
import { DEVICE_TEST_TABLE, confirmDeviceTestAccount, publicDeviceTestKit } from '../../../src/lib/offerwall/deviceTestKit.mjs';
import { playerCountryFromRequest, playerDeviceFromRequest } from '../../../src/lib/offerwall/playerTargeting.mjs';
import { ensureFeaturedOfferOfTheDay } from '../../../src/lib/offerwall/featuredOfferOfTheDay.mjs';
import { loadSpendOptions } from '../../../src/lib/offerwall/diamondSpendOptions.mjs';
import {
  lifetimeTaskDiamonds, milestoneState, loadClaimedMilestoneIds, readLiveChipRate,
} from '../../../src/lib/offerwall/chipMilestones.mjs';
import { inAppNudgeFromHistory } from '../../../src/lib/offerwall/comebackNudges.mjs';
import { filterOffersByKill, loadPartnerKillState } from '../../../src/lib/offerwall/partnerKillSwitch.mjs';

async function deviceTestKitFor(supabase, user, req, surveyRow) {
  if (!(await confirmDeviceTestAccount(supabase, user))) return publicDeviceTestKit({ visible: false });
  let evidence = [];
  try {
    const { data, error } = await supabase
      .from(DEVICE_TEST_TABLE)
      .select('id, kind, outcome, device_class, spent, real_device, simulated')
      .eq('user_id', user.id)
      .limit(50);
    if (!error && Array.isArray(data)) evidence = data;
  } catch {
    evidence = [];
  }
  return publicDeviceTestKit({
    visible: true,
    evidence,
    country: playerCountryFromRequest(req),
    device: playerDeviceFromRequest(req, surveyRow),
  });
}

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

const CATALOG_COLUMNS = 'id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, previous_payout_diamonds, estimated_minutes, claimed_minutes, requirements, milestones, tracking_url, hero_image, rating, conversion, status, featured, hidden_reason, measured_success_rate, measured_median_minutes, first_seen_at, updated_at';

function readCatalog(supabase, columns) {
  const query = supabase.from('micro_task_offers').select(columns);
  if (typeof query?.in !== 'function') return { data: [], error: null };
  const filtered = query.in('status', ['live', 'featured', 'probation']);
  return typeof filtered?.limit === 'function' ? filtered.limit(3000) : filtered;
}

async function loadCatalogRowsUncached(supabase) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    let { data, error } = await readCatalog(supabase, `${CATALOG_COLUMNS}, app_image`);
    // app_image arrives with its migration. The list never waits for it.
    if (error?.code === '42703') ({ data, error } = await readCatalog(supabase, CATALOG_COLUMNS));
    if (error || !Array.isArray(data)) return [];
    return data.filter((row) => String(row?.hidden_reason || '').trim() === '');
  } catch {
    return [];
  }
}

/** Gated base catalog: 60s stale-while-revalidate, cleared by an admin sync or quarantine. */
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
      .select('offer_key, user_id, rating, source');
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
      .select('user_id, provider, offer_id, event, diamonds, duration_seconds, created_at');
    if (typeof query?.in !== 'function') return [];
    // in-list: the two events a time to credit is measured from
    const filtered = query.in('event', ['start', 'credit']);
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

// Reading a page never waits long for a payment that is finishing.
const SETTLE_BUDGET_MS = 2500;
const GUIDANCE_BUDGET_MS = 1500;

/** Finish what a partner reported and pay what is due, then read what the player has. */
async function loadPlayerMoney(supabase, userId) {
  await within(SETTLE_BUDGET_MS, async () => {
    // In this order: a settled payment can be one that is already due.
    await settleUnfinishedFor(supabase, userId, process.env);
    await releaseDueHolds(supabase, { userId });
  });
  return Promise.all([
    loadLedgerRows(supabase, userId),
    loadActivityRows(supabase, userId),
    within(GUIDANCE_BUDGET_MS, () => readDiamondBalance(supabase, userId)),
  ]);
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

  const [
    session, surveyRow, [ledgerRows, activityRows, balance], catalogRows, playerRatingRows, globalOutcomeRows,
    referralProgress, prices, recentPayouts, saved, earnConsent, ticketRows,
    spendOptions,
    claimedMilestones,
    chipRate,
    killState,
  ] = await Promise.all([
    playerSessionVerdict(supabase, user.id, token),
    loadSurveyRow(supabase, stableId),
    loadPlayerMoney(supabase, stableId),
    loadCatalogRows(supabase),
    ratingRowsCache.get(() => loadPlayerRatingRows(supabase)),
    outcomeRowsCache.get(() => loadGlobalOutcomeRows(supabase)),
    loadReferralProgress(supabase, stableId),
    within(GUIDANCE_BUDGET_MS, () => readGoalPrices(supabase, stableId), []),
    within(GUIDANCE_BUDGET_MS, () => readRecentPayouts(supabase), []),
    within(GUIDANCE_BUDGET_MS, () => readSavedTasks(supabase, stableId)),
    loadEarnConsent(supabase, stableId),
    within(GUIDANCE_BUDGET_MS, () => readMissingCreditTickets(supabase, stableId), []),
    within(GUIDANCE_BUDGET_MS, () => loadSpendOptions(supabase), []),
    within(GUIDANCE_BUDGET_MS, () => loadClaimedMilestoneIds(supabase, stableId), []),
    within(GUIDANCE_BUDGET_MS, () => readLiveChipRate(supabase), 100),
    loadPartnerKillState(supabase),
  ]);
  const pricedSpend = await within(
    GUIDANCE_BUDGET_MS,
    () => loadSpendOptions(supabase, { rate: chipRate || 100 }),
    spendOptions || [],
  );
  const visibleCatalogRows = filterOffersByKill(catalogRows, killState);
  const featuredDay = await within(
    GUIDANCE_BUDGET_MS,
    () => ensureFeaturedOfferOfTheDay(supabase, { catalogRows: visibleCatalogRows, now: Date.now() }),
    null,
  );
  if (session === 'revoked') return res.status(401).json({ error: 'SESSION_REVOKED' });
  if (session !== 'alive') return res.status(503).json({ error: 'SESSION_CHECK_UNAVAILABLE' });
  const loaded = Date.now();

  const surveyCompleted = surveyIsOver(surveyRow);

  const feed = await buildOfferFeed({
    reviewedOnly: true,
    req,
    userId: stableId,
    env: process.env,
    surveyCompleted,
    surveyRow,
    ledgerRows,
    activityRows,
    catalogRows: visibleCatalogRows,
    playerRatingRows,
    globalOutcomeRows,
    referralProgress,
    surveyMatchOptIn: earnConsent?.surveyMatchOptIn === true,
    ticketRows,
    killState,
  });

  // After the answer: a few tasks learn their goals, for the next player too.
  fillMissingStepsLater(supabase, catalogRows);

  const requestedGeo = normalizeGeoBucket(Array.isArray(req.query?.geo) ? req.query.geo[0] : req.query?.geo);
  const geoBucket = requestedGeo || geoBucketOf(req.headers?.['x-vercel-ip-country'] || '');
  const sort = String(Array.isArray(req.query?.sort) ? req.query.sort[0] : (req.query?.sort || '')).trim().toLowerCase();
  const overlaid = applyUserOverlay(feed.offers, { geoBucket, sort, surveyRow, activityRows });
  const guidance = feedGuidance({ offers: overlaid, inProgress: feed.inProgress, completed: feed.completed, balance, prices });

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Server-Timing', `auth;dur=${verified - started}, load;dur=${loaded - verified}, build;dur=${Date.now() - loaded}`);
  return res.status(200).json({
    geo: geoBucket,
    userId: stableId,
    dailyCap: feed.dailyCap,
    unlimited: feed.unlimited,
    categories: feed.categories,
    featured: feed.featured || null,
    offers: guidance.offers,
    phonePreviews: feed.phonePreviews || [],
    completed: feed.completed,
    inProgress: feed.inProgress,
    holds: Array.isArray(feed.holds) ? feed.holds : [],
    // A history that could not be read is not an empty one: a page keeps what it holds.
    historyKnown: ledgerRows !== null && activityRows !== null,
    starters: guidance.starters,
    goal: guidance.goal,
    because: guidance.because,
    recentPayouts,
    saved: (saved || []).filter((key) => {
      const row = catalogRows.find((item) => item.id === key);
      return !row || publishableTask(row);
    }),
    // An unread list is not an empty one: a page keeps what it holds.
    savedKnown: saved !== null,
    streak: feed.streak,
    bigOfferOptIn: await readBigOfferOptIn(supabase, stableId),
    referralProgress: feed.referralProgress,
    anomalies: feed.anomalies,
    failures: feed.failures,
    // A survey partner is still answering: ask once more in a few seconds.
    surveysPending: feed.surveysPending === true,
    storeSafe: feed.storeSafe === true || isNativeAppRequest(req),
    deviceTestKit: await deviceTestKitFor(supabase, user, req, surveyRow),
    diamondsTermsAccepted: earnConsent?.diamondsTermsAccepted === true,
    surveyMatchOptIn: earnConsent?.surveyMatchOptIn === true,
    leaderboardOptOut: earnConsent?.leaderboardOptOut === true,
    comebackOptOut: earnConsent?.comebackOptOut === true,
    featuredDaily: featuredDay && overlaid.find((offer) => offer.id === featuredDay.offer_key)
      ? {
        offer: overlaid.find((offer) => offer.id === featuredDay.offer_key),
        bonusDiamonds: featuredDay.bonus_diamonds || 25,
        day: featuredDay.day,
      }
      : null,
    leaderboard: [],
    leaderboardWeekStart: '',
    spendOptions: pricedSpend || spendOptions || [],
    chipMilestones: milestoneState({
      earned: lifetimeTaskDiamonds(ledgerRows || []),
      claimedIds: claimedMilestones || [],
      rate: chipRate || 100,
    }),
    chipRate: chipRate || 100,
    comebackNudge: earnConsent?.comebackOptOut === true
      ? null
      : inAppNudgeFromHistory({
        inProgress: feed.inProgress,
        offers: overlaid,
        paid: extractPaidMilestonesByOffer(ledgerRows || []),
      }),
    providers: feed.providers,
    beforeGate: feed.beforeGate,
    afterGate: feed.afterGate,
    cached: feed.cached,
    generatedAt: feed.generatedAt,
  });
}
