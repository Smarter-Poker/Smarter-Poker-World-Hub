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
import { allowedStoreUrl, inspectOfferLaunch } from '../launchInspect.mjs';
import { buildPlayerRatings, playerRatingOf } from '../ratings.mjs';
import { assignOfferCategory, FEATURED_SURVEY_ID, LEGACY_FEATURED_SURVEY_ID, microTaskArtSrc } from './art.mjs';
import { fetchProviderCatalog } from './fetchCatalog.mjs';
import { LAUNCH_FAILED_REASON, UNPAID_CLAIMS_REASON, normalizeGeoList, payoutBoostColumns } from '../feedIntelligence.mjs';
import { SURVEY_FEATURED_ID, SURVEY_PROVIDER } from '../../playerSurvey/constants.mjs';
import { learningDecision, pickFeaturedOffers, summarizeOfferActivity } from './learn.mjs';
import { loadRegisteredAdapters } from './loadAdapters.mjs';
import { evaluateCatalogQuality, isAppStoreInstall } from './quality.mjs';
import { getMicroTaskProvider, providerEnabled } from './registry.mjs';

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

export const FRAME_PROBE_TIMEOUT_MS = 2500;
export const FRAME_PROBE_CONCURRENCY = 12;
export const FRAME_PROBE_MAX_URLS = 60;

export async function probeCatalogFrameability(rows, {
  existingById = new Map(),
  fetchImpl = fetch,
  timeoutMs = FRAME_PROBE_TIMEOUT_MS,
  concurrency = FRAME_PROBE_CONCURRENCY,
  maxUrls = FRAME_PROBE_MAX_URLS,
} = {}) {
  const candidates = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || isSurveyProvider(row.provider) || row.status === 'hidden') continue;
    const prev = existingById.get(row.id);
    if (prev?.hidden_reason === 'x_frame_blocked') {
      row.status = 'hidden';
      row.probation = false;
      row.featured = false;
      row.hidden_reason = 'x_frame_blocked';
      continue;
    }
    if (prev) continue;
    if (row.category === 'app-installs' || isAppStoreInstall({ category: row.category, clickUrl: row.tracking_url })) {
      continue;
    }
    const url = String(row.tracking_url || '').trim();
    if (!/^https?:\/\//i.test(url) || allowedStoreUrl(url)) continue;
    candidates.push(row);
    if (candidates.length >= maxUrls) break;
  }

  if (!candidates.length) return { checked: 0, blocked: 0 };

  let cursor = 0;
  let blockedCount = 0;
  const workerCount = Math.max(1, Math.min(concurrency, candidates.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < candidates.length) {
        const index = cursor;
        cursor += 1;
        const row = candidates[index];
        const inspected = await inspectOfferLaunch({
          clickUrl: row.tracking_url,
          fetchImpl,
          budgetMs: timeoutMs,
          maxHops: 4,
          method: 'HEAD',
        });
        if (inspected.mode === 'frame' && inspected.frameBlocked === true) {
          row.status = 'hidden';
          row.probation = false;
          row.featured = false;
          row.hidden_reason = 'x_frame_blocked';
          blockedCount += 1;
        }
      }
    }),
  );

  return { checked: candidates.length, blocked: blockedCount };
}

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
 * has.
 */
export async function attachPartnerSteps(offers, { existingById = new Map(), env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  const wanting = [];
  const known = [];
  for (const offer of offers) {
    if (offer?.provider !== 'offerwallgg' || !offer.multiStep || offer.milestones?.length) continue;
    const kept = storedSteps(existingById.get(offerKey(offer).id), offer);
    if (kept.length) offer.milestones = kept;
    (kept.length ? known : wanting).push(offer);
  }
  const turn = known.length ? (Math.floor(now.getTime() / 86_400_000) * STEPS_PER_RUN) % known.length : 0;
  const order = [...wanting, ...known.slice(turn), ...known.slice(0, turn)].slice(0, STEPS_PER_RUN);
  if (!order.length) return 0;
  const steps = await fetchOfferwallGgSteps(order.map((offer) => offerKey(offer).offerId), { env, fetchImpl });
  for (const offer of order) {
    const found = steps.get(offerKey(offer).offerId);
    if (found?.length) offer.milestones = found;
  }
  return steps.size;
}

function offerKey(offer) {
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
  const adapters = await loadRegisteredAdapters();
  const providerReports = [];
  const pulled = [];

  for (const { provider, adapter } of adapters) {
    const enabled = providerEnabled(provider, env);
    if (!enabled) {
      providerReports.push({
        id: provider.id,
        name: provider.name,
        enabled: false,
        ok: true,
        rawCount: 0,
        gatedCount: 0,
        health: provider.id === 'rapidoreach' ? 'disabled' : 'missing_credentials',
        error: null,
        keptLastGood: false,
      });
      continue;
    }

    if (provider.perPlayer) {
      providerReports.push({
        id: provider.id,
        name: provider.name,
        enabled: true,
        ok: true,
        rawCount: 0,
        gatedCount: 0,
        health: 'per_player',
        error: null,
        keptLastGood: false,
      });
      continue;
    }

    const result = await isolateProvider(provider.id, () => withRetry(
      () => fetchProviderCatalog({ provider, adapter, env, fetchImpl }),
    ));

    if (!result.ok) {
      providerReports.push({
        id: provider.id,
        name: provider.name,
        enabled: true,
        ok: false,
        rawCount: 0,
        gatedCount: 0,
        health: 'error',
        error: result.error,
        keptLastGood: true,
      });
      continue;
    }

    const rows = Array.isArray(result.value) ? result.value : [];
    pulled.push(...rows.map((row) => ({ ...row, provider: row.provider || provider.id })));
    providerReports.push({
      id: provider.id,
      name: provider.name,
      enabled: true,
      ok: true,
      rawCount: rows.length,
      gatedCount: 0,
      health: provider.wallOnly ? 'wall_only' : 'ok',
      error: null,
      keptLastGood: false,
      adapterPresent: Boolean(adapter),
    });
  }

  const beforeGate = pulled.length;
  const gated = [];
  const gateDropped = [];
  for (const offer of pulled) {
    const quality = evaluateCatalogQuality(offer);
    if (!quality.ok) {
      gateDropped.push({ id: offer.id, reasons: quality.reasons });
      continue;
    }
    const category = assignOfferCategory(offer);
    const payoutDiamonds = offer.payoutDiamonds > 0
      ? offer.payoutDiamonds
      : diamondsFromUsd(offer.payoutUsd, 1);
    const estimatedMinutes = statedOfferMinutes(offer);
    gated.push({
      ...offer,
      category,
      estimatedMinutes,
      payoutDiamonds,
    });
  }

  const deduped = dedupeOffersByHighestPayout(gated.map((offer) => ({
    ...offer,
    payoutDiamonds: offer.payoutDiamonds,
  })));

  const { data: activityRows } = await supabase
    .from('offerwall_user_activity')
    .select('user_id,provider,offer_id,event,diamonds,duration_seconds,claimed_minutes,created_at')
    .limit(5000);
  const summaries = summarizeOfferActivity(activityRows || []);
  const summariesByKey = new Map(summaries.map((item) => [item.key, item]));

  let playerRatingRows = [];
  try {
    const ratingRes = await supabase
      .from('micro_task_player_ratings')
      .select('offer_key,user_id,rating,source')
      .limit(5000);
    if (!ratingRes?.error && Array.isArray(ratingRes?.data)) {
      playerRatingRows = ratingRes.data;
    }
  } catch {
    playerRatingRows = [];
  }
  const playerRatings = buildPlayerRatings(playerRatingRows);

  const { data: surveyRows } = await supabase
    .from('player_profile_survey')
    .select('user_id')
    .not('completed_at', 'is', null)
    .limit(1);
  const surveyCompletedGlobally = false;
  void surveyRows;

  const { data: existingRows } = await supabase
    .from('micro_task_offers')
    .select('id,provider,offer_id,status,hidden_reason,first_seen_at,payout_diamonds,previous_payout_diamonds,payout_boosted_at,title,milestones');
  const existingById = new Map((existingRows || []).map((row) => [row.id, row]));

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

  for (const offer of [surveyOffer, ...deduped]) {
    const isSurvey = isSurveyProvider(offer.provider);
    const key = isSurvey
      ? { provider: SURVEY_PROVIDER, offerId: SURVEY_FEATURED_ID, id: FEATURED_SURVEY_ID }
      : offerKey(offer);
    const summary = summariesByKey.get(key.id) || summariesByKey.get(`${key.provider}:${key.offerId}`);
    const learned = learningDecision(offer, summary, { now: now.getTime() });
    const lowPlayerRating = !isSurvey
      && shouldAutoHidePoorPlayerRating(playerRatingOf(playerRatings.get(key.id.toLowerCase())));
    if (learned.demote && !isSurvey) demotedIds.add(key.id);
    const hiddenReasons = [...(learned.reasons || [])];
    if (lowPlayerRating && !hiddenReasons.includes('low_player_rating')) {
      hiddenReasons.push('low_player_rating');
    }
    const existing = existingById.get(key.id) || (isSurvey ? existingById.get(LEGACY_FEATURED_SURVEY_ID) : undefined);
    const existingReasons = String(existing?.hidden_reason || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const launchFailed = existing?.hidden_reason === LAUNCH_FAILED_REASON || existingReasons.includes(LAUNCH_FAILED_REASON);
    if (launchFailed && !hiddenReasons.includes(LAUNCH_FAILED_REASON)) {
      hiddenReasons.push(LAUNCH_FAILED_REASON);
    }
    // Hidden for claims stays hidden until the partner pays somebody for it.
    const unpaidClaims = (existing?.hidden_reason === UNPAID_CLAIMS_REASON || existingReasons.includes(UNPAID_CLAIMS_REASON)) && !(summary?.credits > 0);
    if (unpaidClaims && !hiddenReasons.includes(UNPAID_CLAIMS_REASON)) hiddenReasons.push(UNPAID_CLAIMS_REASON);
    const shouldHide = (learned.hide || lowPlayerRating || unpaidClaims || launchFailed) && !isSurvey;
    let status = existing?.status === 'featured' ? 'live' : (existing?.status || 'probation');
    if (!existing) status = 'probation';
    if (shouldHide) status = 'hidden';
    else if (existing && existing.status === 'probation') status = 'live';
    else if (status === 'hidden' && !shouldHide) status = 'live';

    keptIds.add(key.id);
    upserts.push({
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
      estimated_minutes: summary?.medianMinutes || offer.estimatedMinutes,
      claimed_minutes: offer.estimatedMinutes,
      requirements: offer.requirements || '',
      milestones: Array.isArray(offer.milestones) && offer.milestones.length > 0 ? offer.milestones : null,
      external_offer_id: offer.externalOfferId || null,
      tracking_url: offer.trackingUrl || offer.clickUrl,
      hero_image: microTaskArtSrc({ ...offer, id: key.id }),
      rating: offer.rating,
      conversion: offer.conversion,
      status,
      featured: false,
      probation: status === 'probation',
      hidden_reason: shouldHide ? hiddenReasons.join(',') : null,
      measured_success_rate: summary?.successRate ?? (learned.reasons.includes('no_payout') ? 0 : null),
      measured_screenout_rate: summary?.screenoutRate ?? null,
      measured_median_minutes: summary?.medianMinutes ?? null,
      diamonds_per_minute: summary?.diamondsPerMinute ?? null,
      last_seen_at: nowIso,
      first_seen_at: existing?.first_seen_at || nowIso,
      updated_at: nowIso,
    });
  }

  await probeCatalogFrameability(upserts, {
    existingById,
    fetchImpl,
  });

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

  const failedProviders = new Set(providerReports.filter((item) => item.keptLastGood).map((item) => item.id));
  const expireIds = (existingRows || [])
    .filter((row) => !keptIds.has(row.id) && !failedProviders.has(row.provider) && !isSurveyProvider(row.provider))
    .map((row) => row.id);
  if (expireIds.length) {
    for (const batch of idBatches(expireIds)) {
      const { error } = await supabase
        .from('micro_task_offers')
        .update({ status: 'expired', featured: false, updated_at: nowIso })
        .in('id', batch);
      if (error) throw new Error(error.message);
    }
  }

  for (const report of providerReports) {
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

  const afterGate = upserts.filter((row) => !isSurveyProvider(row.provider) && row.status !== 'hidden' && row.status !== 'expired').length;
  const failed = providerReports.filter((item) => item.ok === false);
  const logRow = {
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    kind: 'daily',
    status: failed.length ? 'partial' : 'ok',
    before_gate: beforeGate,
    after_gate: afterGate,
    expired_count: expireIds.length,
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
      .select('provider,status,created_at')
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
    expired: expireIds.length,
    providers: providerReports,
    anomalies,
    featured: [...featuredIds],
    dropped: gateDropped.length,
    payoutBoosts: upserts.filter((row) => row.payout_boosted_at === now.toISOString()).length,
    referralSweep,
    heldRewards: { released: holds.released.length, failed: holds.failed },
  };
}

export { FEATURED_SURVEY, dedupeKey };
