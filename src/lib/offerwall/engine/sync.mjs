/**
 * Daily Micro Task catalog sync.
 * Pulls every enabled provider, normalizes, gates, learns, upserts, and
 * keeps last-good offers when a provider fails.
 */

import { diamondsFromUsd } from '../money.mjs';
import { idBatches } from '../../inBatches.mjs';
import { SURVEY_MINUTES } from '../../playerSurvey/constants.mjs';
import { fetchOfferwallGgSteps, STEPS_PER_RUN } from '../adapters/offerwallgg.mjs';
import { releaseDueHolds } from '../payoutHold.mjs';
import { settlePendingSurveyReferrals } from '../../playerSurvey/referralChips.mjs';
import { dedupeKey, dedupeOffersByHighestPayout, statedOfferMinutes, isolateProvider } from '../adapters/contract.mjs';
import { storableAppImage } from '../appArt.mjs';
import { inspectOfferLaunch, launchVerdict } from '../launchInspect.mjs';
import { buildPlayerRatings, playerRatingOf } from '../ratings.mjs';
import { assignOfferCategory, FEATURED_SURVEY_ID, LEGACY_FEATURED_SURVEY_ID, microTaskArtSrc } from './art.mjs';
import { fetchProviderCatalog } from './fetchCatalog.mjs';
import {
  LAUNCH_FAILED_REASON,
  PARTNER_ENDED_REASON,
  UNPAID_CLAIMS_REASON,
  normalizeGeoList,
  offerOpenIn,
  payoutBoostColumns,
} from '../feedIntelligence.mjs';
import { SURVEY_FEATURED_ID, SURVEY_PROVIDER } from '../../playerSurvey/constants.mjs';
import { learningDecision, pickFeaturedOffers, summarizeOfferActivity } from './learn.mjs';
import { displayStats } from '../offerQuality.mjs';
import {
  funnelForOffer,
  funnelsByOfferKey,
  intelligenceHideDecision,
  shouldAutoHideDislikedOffer,
  summarizeOfferFunnels,
  thumbsFromRatings,
} from '../offerIntelligence.mjs';
import { loadRegisteredAdapters } from './loadAdapters.mjs';
import { evaluateCatalogQuality } from './quality.mjs';
import { CATALOG_COUNTRY, getMicroTaskProvider, providerEnabled } from './registry.mjs';
import { catalogHideReason } from '../campaignScreen.mjs';
import { runBigOfferAlerts } from '../bigOfferAlerts.mjs';
import { killedProviderSet, loadPartnerKillState } from '../partnerKillSwitch.mjs';

export const LOW_PLAYER_RATING_MIN_COUNT = 10;
export const LOW_PLAYER_RATING_MAX_AVG = 3.0;
export const ANOMALY_REVERSAL_RATE_THRESHOLD = 0.15;
export const ANOMALY_WINDOW_DAYS = 7;

/** Hide a task once enough real players have rated it badly. */
export function shouldAutoHidePoorPlayerRating(ratingInfo) {
  return Number(ratingInfo?.playerRatingsCount) >= LOW_PLAYER_RATING_MIN_COUNT
    && Number(ratingInfo.rating) < LOW_PLAYER_RATING_MAX_AVG;
}

export function detectPartnerAnomalies({
  providers = [],
  recentSyncs = [],
  ledgerRows = [],
  now = Date.now(),
} = {}) {
  const anomalies = [];
  const enabledProviders = (Array.isArray(providers) ? providers : []).filter((p) => p && p.enabled !== false);
  const orderedSyncs = [...(Array.isArray(recentSyncs) ? recentSyncs : [])].sort(
    (a, b) => (Date.parse(b?.started_at || b?.finished_at || '') || 0) - (Date.parse(a?.started_at || a?.finished_at || '') || 0),
  );

  for (const provider of enabledProviders) {
    const pid = String(provider.id || '').trim().toLowerCase();
    if (!pid || pid === 'smarter' || pid === 'smarterpoker') continue;
    if (getMicroTaskProvider(pid)?.wallOnly || getMicroTaskProvider(pid)?.perPlayer) continue;

    // Check 2 consecutive 0-offer syncs.
    const counts = [];
    for (const syncRow of orderedSyncs) {
      const list = Array.isArray(syncRow?.provider_counts) ? syncRow.provider_counts : [];
      const entry = list.find((item) => String(item?.id || '').trim().toLowerCase() === pid);
      if (!entry) continue;
      if (entry.enabled === false) continue;
      const rawCount = Number(entry.rawCount ?? entry.raw_count ?? 0) || 0;
      const gatedCount = Number(entry.gatedCount ?? entry.gated_count ?? 0) || 0;
      counts.push(Math.max(rawCount, gatedCount));
      if (counts.length >= 2) break;
    }
    if (counts.length >= 2 && counts[0] === 0 && counts[1] === 0) {
      anomalies.push({
        provider: pid,
        code: 'zero_offer_streak',
        detail: '2 consecutive syncs returned 0 offers',
      });
    }
  }

  // Check 7-day reversal rate > 15% per enabled partner.
  const cutoffMs = now - ANOMALY_WINDOW_DAYS * 24 * 3_600_000;
  const statsByProvider = new Map();
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const pid = String(row?.provider || '').trim().toLowerCase();
    if (!pid || pid === 'smarter' || pid === 'smarterpoker') continue;
    const ts = Date.parse(row?.created_at || '');
    if (Number.isFinite(ts) && ts < cutoffMs) continue;
    const status = String(row?.status || '').trim().toLowerCase();
    if (status !== 'credited' && status !== 'reversed') continue;
    // A payment taken back is two rows: the credit, now reversed, and the reversal.
    if (status === 'reversed' && row.kind === 'credit') continue;
    const bucket = statsByProvider.get(pid) || { credited: 0, reversed: 0 };
    if (status === 'credited') bucket.credited += 1;
    else if (status === 'reversed') bucket.reversed += 1;
    statsByProvider.set(pid, bucket);
  }

  const enabledIds = new Set(enabledProviders.map((p) => String(p?.id || '').trim().toLowerCase()).filter(Boolean));
  for (const [pid, bucket] of statsByProvider.entries()) {
    if (enabledIds.size > 0 && !enabledIds.has(pid)) continue;
    const total = bucket.credited + bucket.reversed;
    if (bucket.reversed > 0 && total > 0) {
      const rate = bucket.reversed / total;
      if (rate > ANOMALY_REVERSAL_RATE_THRESHOLD) {
        anomalies.push({
          provider: pid,
          code: 'reversal_spike',
          reversalRate: Math.round(rate * 1000) / 1000,
          detail: `7-day reversal rate ${Math.round(rate * 100)}% (${bucket.reversed}/${total}) exceeds 15%`,
        });
      }
    }
  }

  return anomalies;
}

const LINK_CHECK_TIMEOUT_MS = 2500;

function isSurveyProvider(provider) {
  const pid = String(provider || '').trim().toLowerCase();
  return pid === SURVEY_PROVIDER || pid === 'smarter';
}

const FEATURED_SURVEY = Object.freeze({
  id: FEATURED_SURVEY_ID,
  provider: SURVEY_PROVIDER,
  offerId: SURVEY_FEATURED_ID,
  title: 'Smarter.Poker Survey',
  description: 'Complete the first-party player survey to earn Diamonds.',
  category: 'surveys',
  payoutDiamonds: 1000,
  payoutUsd: 10,
  estimatedMinutes: SURVEY_MINUTES,
  devices: [],
  geo: [],
  requirements: 'Answer the player survey once.',
  trackingUrl: '/hub/player-survey',
  clickUrl: '/hub/player-survey',
  kind: 'offer',
  repeatable: false,
});

function storedSteps(existing, offer) {
  const steps = Array.isArray(existing?.milestones) ? existing.milestones : [];
  return steps.length && Number(existing.payout_diamonds) === Number(offer.payoutDiamonds) ? steps : [];
}

/**
 * Give each Offerwall.GG multi-step offer its steps. The partner allows 60
 * single-offer calls a minute, so offers with no steps, or whose reward changed,
 * go first and the rest take turns by day. Every other offer keeps the steps it
 * has. `turns: false` leaves the daily turns alone and asks only for the first group.
 */
export async function attachPartnerSteps(offers, { existingById = new Map(), env = process.env, fetchImpl = fetch, now = new Date(), turns = true } = {}) {
  const wanting = [];
  const known = [];
  for (const offer of offers) {
    if (offer?.provider !== 'offerwallgg' || !offer.multiStep || offer.milestones?.length) continue;
    const kept = storedSteps(existingById.get(offerKey(offer).id), offer);
    if (kept.length) offer.milestones = kept;
    (kept.length ? known : wanting).push(offer);
  }
  const turn = known.length ? (Math.floor(now.getTime() / 86_400_000) * STEPS_PER_RUN) % known.length : 0;
  const order = [...wanting, ...(turns ? [...known.slice(turn), ...known.slice(0, turn)] : [])].slice(0, STEPS_PER_RUN);
  if (!order.length) return 0;
  const steps = await fetchOfferwallGgSteps(order.map((offer) => offerKey(offer).offerId), { env, fetchImpl });
  for (const offer of order) {
    const found = steps.get(offerKey(offer).offerId);
    if (found?.length) offer.milestones = found;
  }
  return steps.size;
}

export function offerKey(offer) {
  const provider = String(offer.provider || '').trim();
  const raw = String(offer.id || '').trim();
  const offerId = raw.startsWith(`${provider}:`) ? raw.slice(provider.length + 1) : raw;
  return { provider, offerId, id: `${provider}:${offerId}` };
}

async function withRetry(work, attempts = 3) {
  let lastError = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await work();
    } catch (error) {
      lastError = error;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
      }
    }
  }
  throw lastError;
}

/** Ask every shared-catalog partner for its list. One partner's failure never stops another. */
export async function pullPartners({ env = process.env, fetchImpl = fetch, killedProviders = new Set() } = {}) {
  const adapters = await loadRegisteredAdapters();
  const providerReports = [];
  const pulled = [];

  for (const { provider, adapter } of adapters) {
    const report = {
      id: provider.id,
      name: provider.name,
      enabled: providerEnabled(provider, env),
      ok: true,
      rawCount: 0,
      gatedCount: 0,
      health: 'ok',
      error: null,
      keptLastGood: false,
    };
    providerReports.push(report);
    if (!report.enabled) {
      report.health = provider.id === 'rapidoreach' ? 'disabled' : 'missing_credentials';
      continue;
    }
    if (killedProviders.has(provider.id)) {
      report.health = 'killed';
      report.keptLastGood = true;
      continue;
    }
    if (provider.perPlayer) {
      report.health = 'per_player';
      continue;
    }

    const missing = new Set();
    const result = await isolateProvider(provider.id, () => withRetry(() => {
      missing.clear();
      return fetchProviderCatalog({ provider, adapter, env, fetchImpl, onIncomplete: (reason) => missing.add(reason) });
    }));
    if (!result.ok) {
      Object.assign(report, { ok: false, health: 'error', error: result.error, keptLastGood: true });
      continue;
    }

    const rows = Array.isArray(result.value) ? result.value : [];
    pulled.push(...rows.map((row) => ({ ...row, provider: row.provider || provider.id })));
    Object.assign(report, {
      rawCount: rows.length,
      health: provider.wallOnly ? 'wall_only' : 'ok',
      adapterPresent: Boolean(adapter),
      ...(missing.size ? { incomplete: [...missing] } : {}),
      // No list and a stated reason is a failure, not a partner with no tasks.
      ...(missing.size && rows.length === 0 ? { health: 'no_answer', error: [...missing].join(', ') } : {}),
    });
  }
  return { providerReports, pulled };
}

/** The offers that may be listed: they pass the gate, and the partner does not say they are closed here. */
export function gateOffers(pulled) {
  const gated = [];
  const dropped = [];
  for (const offer of pulled) {
    const quality = evaluateCatalogQuality(offer);
    // Before the duplicates are settled: a German copy that pays more must not
    // push out the one a United States player can finish.
    const reasons = offerOpenIn(offer, CATALOG_COUNTRY) ? quality.reasons : [...quality.reasons, 'closed_in_catalog_country'];
    if (reasons.length) {
      dropped.push({ id: offer.id, reasons });
      continue;
    }
    gated.push({
      ...offer,
      category: assignOfferCategory(offer),
      estimatedMinutes: statedOfferMinutes(offer),
      payoutDiamonds: offer.payoutDiamonds > 0 ? offer.payoutDiamonds : diamondsFromUsd(offer.payoutUsd, 1),
    });
  }
  return { offers: dedupeOffersByHighestPayout(gated), dropped };
}

const STORED_COLUMNS = 'id,provider,offer_id,status,hidden_reason,first_seen_at,last_seen_at,payout_diamonds,previous_payout_diamonds,payout_boosted_at,title,milestones';
const STORED_PAGE = 1000;

/** Every stored row. A catalog that cannot be read is an error, never an empty catalog. */
/** Every row, in one order. An unread table stops the refresh: nothing learned looked like nothing wrong. */
async function readAll(supabase, table, columns) {
  const rows = [];
  for (let from = 0; ; from += STORED_PAGE) {
    const query = supabase.from(table).select(columns);
    const paged = typeof query.range === 'function';
    const { data, error } = await (paged ? query.order('id').range(from, from + STORED_PAGE - 1) : query);
    if (error) throw new Error(`${table} unread: ${error.message}`);
    rows.push(...(data || []));
    if (!paged || (data || []).length < STORED_PAGE) return rows;
  }
}

export async function readStoredOffers(supabase) {
  return readAll(supabase, 'micro_task_offers', STORED_COLUMNS);
}

/** What a partner says about an offer now. Our own findings (status, rating, times) are not in it. */
export function offerTerms(offer, key, existing, now) {
  const kept = offer.provider === 'offerwallgg' ? storedSteps(existing, offer) : [];
  const steps = offer.milestones?.length ? offer.milestones : kept;
  return {
    id: key.id,
    provider: key.provider,
    offer_id: key.offerId,
    title: offer.title,
    description: offer.description || '',
    category: offer.category,
    devices: offer.devices || [],
    geo: normalizeGeoList(offer.geo),
    payout_usd: offer.payoutUsd || (offer.payoutDiamonds / 100),
    payout_diamonds: offer.payoutDiamonds,
    ...payoutBoostColumns(existing, offer.payoutDiamonds, now.getTime()),
    claimed_minutes: offer.estimatedMinutes,
    requirements: offer.requirements || '',
    milestones: steps.length ? steps : null,
    external_offer_id: offer.externalOfferId || null,
    tracking_url: offer.trackingUrl || offer.clickUrl,
    app_image: storableAppImage(offer.image),
    last_seen_at: now.toISOString(),
    updated_at: now.toISOString(),
  };
}

const LISTED = new Set(['live', 'featured', 'probation']);
export const SUSPICIOUS_MIN_LISTED = 8;
export const SUSPICIOUS_SHARE = 0.25;
export const KEEP_UNSEEN_MS = 48 * 3_600_000;

/**
 * Which stored rows may no longer be listed. A task is missing only when a whole
 * answer lacks it: a failed partner, an answer with a part missing, an empty one
 * and one that shrank to under a quarter all keep the last good list. Such a
 * list is kept for two days after each task was last seen, so a partner that
 * really emptied its list does not leave dead tasks up for ever.
 */
export function rowsToExpire({ stored, keptIds, providerReports, now }) {
  const doubted = new Set();
  for (const report of providerReports) {
    if (report.enabled && report.ok === false) continue;
    const listed = stored.filter((row) => row.provider === report.id && LISTED.has(row.status)).length;
    if (!report.enabled || !listed || getMicroTaskProvider(report.id)?.perPlayer) continue;
    if (report.incomplete?.length || report.rawCount === 0
      || (listed >= SUSPICIOUS_MIN_LISTED && report.rawCount < listed * SUSPICIOUS_SHARE)) {
      doubted.add(report.id);
      report.keptLastGood = true;
    }
  }
  const failed = new Set(providerReports.filter((report) => report.ok === false).map((report) => report.id));
  const killed = new Set(providerReports.filter((report) => report.health === 'killed').map((report) => report.id));
  return stored.filter((row) => row.status !== 'expired' && !keptIds.has(row.id) && !isSurveyProvider(row.provider)
    && !failed.has(row.provider)
    && !killed.has(row.provider)
    && !(doubted.has(row.provider) && now.getTime() - Date.parse(row.last_seen_at || '') < KEEP_UNSEEN_MS));
}

/** `partnerIds` are the ids in the partners' own answers, before our gate and duplicates. */
export async function expireRows(supabase, rows, { partnerIds, nowIso }) {
  const ended = [];
  const others = [];
  // A reason we hid the task for is ours and outlives the task.
  for (const row of rows) (!row.hidden_reason && !partnerIds.has(row.id) ? ended : others).push(row.id);
  for (const [ids, extra] of [[ended, { hidden_reason: PARTNER_ENDED_REASON }], [others, {}]]) {
    for (const batch of idBatches(ids)) {
      const { error } = await supabase
        .from('micro_task_offers')
        .update({ status: 'expired', featured: false, updated_at: nowIso, ...extra })
        .in('id', batch);
      if (error) throw new Error(error.message);
    }
  }
}

export const RECHECK_LINKS = 20;

const hiddenForItsLink = (row) => String(row?.hidden_reason || '').split(',').some((reason) => reason.trim() === LAUNCH_FAILED_REASON);

/**
 * Tasks we hid because their link did not work, and the partner still lists: the
 * ids whose link answers now. More than RECHECK_LINKS of them take turns by the hour.
 */
export async function recheckHiddenLinks(offers, { existingById, fetchImpl = fetch, now = new Date() }) {
  const waiting = offers.map((offer) => ({ id: offerKey(offer).id, url: offer.trackingUrl || offer.clickUrl }))
    .filter((item) => hiddenForItsLink(existingById.get(item.id)));
  const turn = waiting.length ? (Math.floor(now.getTime() / 3_600_000) * RECHECK_LINKS) % waiting.length : 0;
  const batch = [...waiting.slice(turn), ...waiting.slice(0, turn)].slice(0, RECHECK_LINKS);
  const looked = await Promise.all(batch.map(async ({ id, url }) => (
    launchVerdict(await inspectOfferLaunch({ clickUrl: url, fetchImpl, budgetMs: LINK_CHECK_TIMEOUT_MS })) === 'answers' ? id : null
  )));
  return new Set(looked.filter(Boolean));
}

export async function runMicroTaskSync({
  supabase,
  env = process.env,
  fetchImpl = fetch,
  now = new Date(),
  canary = null,
} = {}) {
  if (!supabase) throw new Error('supabase_required');

  const startedAt = now.toISOString();
  // First, so a partner catalog that fails cannot keep a due reward waiting.
  const holds = await releaseDueHolds(supabase);
  const killState = await loadPartnerKillState(supabase);
  const { providerReports, pulled } = await pullPartners({ env, fetchImpl, killedProviders: killedProviderSet(killState) });
  const beforeGate = pulled.length;
  const { offers: deduped, dropped: gateDropped } = gateOffers(pulled);

  const activityRows = await readAll(supabase, 'offerwall_user_activity', 'id,user_id,provider,offer_id,event,diamonds,duration_seconds,claimed_minutes,created_at');
  const summaries = summarizeOfferActivity(activityRows);
  const summariesByKey = new Map(summaries.map((item) => [item.key, item]));
  const funnelsByKey = funnelsByOfferKey(summarizeOfferFunnels(activityRows));

  const playerRatingRows = await readAll(supabase, 'micro_task_player_ratings', 'id,offer_key,user_id,rating,source');
  const playerRatings = buildPlayerRatings(playerRatingRows);
  const thumbsByKey = thumbsFromRatings(playerRatingRows);

  const { data: surveyRows } = await supabase
    .from('player_profile_survey')
    .select('user_id')
    .not('completed_at', 'is', null)
    .limit(1);
  const surveyCompletedGlobally = false;
  void surveyRows;

  const existingRows = await readStoredOffers(supabase);
  const existingById = new Map(existingRows.map((row) => [row.id, row]));

  const keptIds = new Set();
  const demotedIds = new Set();
  const upserts = [];
  const nowIso = now.toISOString();

  const surveyOffer = {
    ...FEATURED_SURVEY,
    category: 'surveys',
    heroImage: microTaskArtSrc(FEATURED_SURVEY),
    status: 'featured',
    featured: true,
  };

  await attachPartnerSteps(deduped, { existingById, env, fetchImpl, now });
  const answersAgain = await recheckHiddenLinks(deduped, { existingById, fetchImpl, now });

  for (const offer of [surveyOffer, ...deduped]) {
    const isSurvey = isSurveyProvider(offer.provider);
    const key = isSurvey
      ? { provider: SURVEY_PROVIDER, offerId: SURVEY_FEATURED_ID, id: FEATURED_SURVEY_ID }
      : offerKey(offer);
    const summary = summariesByKey.get(key.id) || summariesByKey.get(`${key.provider}:${key.offerId}`);
    const learned = learningDecision({ ...offer, conversion: offer.conversion, claimedMinutes: offer.estimatedMinutes }, summary, { now: now.getTime() });
    const shown = displayStats({ ...offer, claimedMinutes: offer.estimatedMinutes }, summary);
    const lowPlayerRating = !isSurvey
      && shouldAutoHidePoorPlayerRating(playerRatingOf(playerRatings.get(key.id.toLowerCase())));
    const disliked = !isSurvey && shouldAutoHideDislikedOffer(thumbsByKey.get(key.id.toLowerCase()));
    const funnel = funnelForOffer(funnelsByKey, { provider: key.provider, offerId: key.offerId, id: key.id });
    const intelligence = isSurvey ? { hide: false, reasons: [] } : intelligenceHideDecision(offer, funnel);
    if (learned.demote && !isSurvey) demotedIds.add(key.id);
    const hiddenReasons = [...(learned.reasons || [])];
    if (lowPlayerRating && !hiddenReasons.includes('low_player_rating')) {
      hiddenReasons.push('low_player_rating');
    }
    if (disliked && !hiddenReasons.includes('disliked_by_players')) {
      hiddenReasons.push('disliked_by_players');
    }
    for (const reason of intelligence.reasons) {
      if (!hiddenReasons.includes(reason)) hiddenReasons.push(reason);
    }
    const existing = existingById.get(key.id) || (isSurvey ? existingById.get(LEGACY_FEATURED_SURVEY_ID) : undefined);
    const existingReasons = String(existing?.hidden_reason || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const launchFailed = existingReasons.includes(LAUNCH_FAILED_REASON) && !answersAgain.has(key.id);
    if (launchFailed && !hiddenReasons.includes(LAUNCH_FAILED_REASON)) {
      hiddenReasons.push(LAUNCH_FAILED_REASON);
    }
    // Hidden for claims stays hidden until the partner pays somebody for it.
    const unpaidClaims = (existing?.hidden_reason === UNPAID_CLAIMS_REASON || existingReasons.includes(UNPAID_CLAIMS_REASON)) && !(summary?.credits > 0);
    if (unpaidClaims && !hiddenReasons.includes(UNPAID_CLAIMS_REASON)) hiddenReasons.push(UNPAID_CLAIMS_REASON);
    const screened = isSurvey ? null : catalogHideReason({
      ...offer,
      id: key.id,
      provider: key.provider,
      offer_id: key.offerId,
      status: 'live',
      payout_diamonds: offer.payoutDiamonds,
      tracking_url: offer.trackingUrl || offer.clickUrl,
    });
    if (screened && !hiddenReasons.includes(screened)) hiddenReasons.push(screened);
    const shouldHide = (learned.hide || lowPlayerRating || disliked || intelligence.hide || unpaidClaims || launchFailed || Boolean(screened)) && !isSurvey;
    let status = existing?.status === 'featured' ? 'live' : (existing?.status || 'probation');
    if (!existing) status = 'probation';
    if (shouldHide) status = 'hidden';
    else if (existing && existing.status === 'probation') status = 'live';
    // An expired task the partner lists again is back.
    else if (status === 'hidden' || status === 'expired') status = 'live';

    keptIds.add(key.id);
    upserts.push({
      ...offerTerms(offer, key, existing, now),
      estimated_minutes: shown.timeSource === 'measured' ? shown.estimatedMinutes : offer.estimatedMinutes,
      hero_image: microTaskArtSrc({ ...offer, id: key.id }),
      rating: offer.rating,
      conversion: offer.conversion,
      status,
      featured: false,
      probation: status === 'probation',
      hidden_reason: shouldHide ? hiddenReasons.join(',') : null,
      measured_success_rate: shown.successSource === 'measured' ? shown.successRate : (learned.reasons.includes('no_payout') ? 0 : null),
      measured_screenout_rate: summary?.screenoutRate ?? null,
      measured_median_minutes: shown.timeSource === 'measured' ? shown.estimatedMinutes : null,
      diamonds_per_minute: summary?.diamondsPerMinute ?? null,
      first_seen_at: existing?.first_seen_at || nowIso,
    });
  }

  const featuredIds = new Set(pickFeaturedOffers(
    upserts.filter((row) => !demotedIds.has(row.id)).map((row) => ({
      id: row.id,
      provider: row.provider,
      status: row.status,
      payoutDiamonds: row.payout_diamonds,
      estimatedMinutes: row.estimated_minutes,
    })),
    summariesByKey,
    { surveyCompleted: surveyCompletedGlobally },
  ));
  for (const row of upserts) {
    if (featuredIds.has(row.id) && row.status !== 'hidden') {
      row.featured = true;
      row.status = 'featured';
      row.probation = false;
    }
  }
  const surveyRow = upserts.find((row) => row.id === FEATURED_SURVEY_ID);
  if (surveyRow) {
    surveyRow.featured = true;
    surveyRow.status = 'featured';
    surveyRow.probation = false;
  }

  if (upserts.length) {
    const { error } = await supabase.from('micro_task_offers').upsert(upserts, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (answersAgain.size) {
    // at most RECHECK_LINKS ids
    const { error } = await supabase.from('micro_task_offers').update({ launch_failures: null }).in('id', [...answersAgain]);
    if (error) throw new Error(error.message);
  }

  const expiring = rowsToExpire({ stored: existingRows, keptIds, providerReports, now });
  await expireRows(supabase, expiring, { partnerIds: new Set(pulled.map((offer) => offerKey(offer).id)), nowIso });

  await recordProviderReports(supabase, providerReports, { canary, upserts, nowIso });

  const afterGate = upserts.filter((row) => !isSurveyProvider(row.provider) && row.status !== 'hidden' && row.status !== 'expired').length;
  const failed = providerReports.filter((item) => item.ok === false);
  const logRow = {
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    kind: 'daily',
    status: failed.length ? 'partial' : 'ok',
    before_gate: beforeGate,
    after_gate: afterGate,
    expired_count: expiring.length,
    provider_counts: providerReports,
    error: failed.length ? failed.map((item) => `${item.id}:${item.error}`).join('; ') : null,
  };
  await supabase.from('micro_task_sync_log').insert(logRow);

  let recentSyncs = [logRow];
  let recentLedgerRows = [];
  try {
    const syncRes = await supabase
      .from('micro_task_sync_log')
      .select('started_at,finished_at,provider_counts')
      .order('started_at', { ascending: false })
      .limit(5);
    if (!syncRes?.error && Array.isArray(syncRes?.data) && syncRes.data.length > 0) {
      recentSyncs = syncRes.data;
    }
  } catch {
    // Use current logRow only when mock supabase omits sync log select.
  }
  try {
    const ledgerRes = await supabase
      .from('offerwall_ledger')
      .select('provider,kind,status,created_at')
      .in('status', ['credited', 'reversed'])
      .limit(5000);
    if (!ledgerRes?.error && Array.isArray(ledgerRes?.data)) {
      recentLedgerRows = ledgerRes.data;
    }
  } catch {
    recentLedgerRows = [];
  }
  const anomalies = detectPartnerAnomalies({
    providers: providerReports,
    recentSyncs,
    ledgerRows: recentLedgerRows,
    now: now.getTime(),
  });

  let referralSweep = null;
  if (supabase && typeof supabase.from === 'function') {
    referralSweep = await settlePendingSurveyReferrals(supabase).catch(() => null);
  }

  return {
    ok: failed.length === 0,
    beforeGate,
    afterGate,
    expired: expiring.length,
    providers: providerReports,
    anomalies,
    featured: [...featuredIds],
    dropped: gateDropped.length,
    payoutBoosts: upserts.filter((row) => row.payout_boosted_at === now.toISOString()).length,
    referralSweep,
    heldRewards: { released: holds.released.length, failed: holds.failed },
    bigOfferAlerts: await runBigOfferAlerts(supabase, {
      notify: async (db, args) => (await import('../../notify.js')).notify(db, args),
      now,
    }).catch((error) => ({ ok: false, error: error?.message || 'big_offer_alerts_failed' })),
  };
}

/** Write every partner the sync asked, including one that was off yesterday. */
export async function recordProviderReports(supabase, providerReports, { canary = null, upserts = [], nowIso } = {}) {
  for (const report of Array.isArray(providerReports) ? providerReports : []) {
    const proof = canary?.results?.find((row) => row.id === report.id);
    if (proof) report.canary = proof;
    report.gatedCount = upserts.filter((row) => row.provider === report.id && row.status !== 'hidden' && row.status !== 'expired').length;
    await supabase.from('micro_task_providers').upsert({
      id: report.id,
      name: report.name,
      enabled: report.enabled,
      adapter: `${report.id}.mjs`,
      health: report.health,
      last_error: report.error,
      last_sync_at: nowIso,
      last_raw_count: report.rawCount,
      last_gated_count: report.gatedCount,
      kept_last_good: report.keptLastGood,
      updated_at: nowIso,
    }, { onConflict: 'id' });
  }
}

export { FEATURED_SURVEY, dedupeKey };
