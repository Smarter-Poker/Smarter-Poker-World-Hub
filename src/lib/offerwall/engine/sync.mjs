/**
 * Daily Micro Task catalog sync.
 * Pulls every enabled provider, normalizes, gates, learns, upserts, and
 * keeps last-good offers when a provider fails.
 */

import { diamondsFromUsd } from '../money.mjs';
import { idBatches } from '../../inBatches.mjs';
import { settlePendingSurveyReferrals } from '../../playerSurvey/referralChips.mjs';
import { dedupeKey, dedupeOffersByHighestPayout, estimateOfferMinutes, isolateProvider } from '../adapters/contract.mjs';
import { allowedStoreUrl, inspectOfferLaunch } from '../launchInspect.mjs';
import { assignOfferCategory, FEATURED_SURVEY_ID, microTaskArtSrc } from './art.mjs';
import { fetchProviderCatalog } from './fetchCatalog.mjs';
import { learningDecision, pickFeaturedOffers, summarizeOfferActivity } from './learn.mjs';
import { loadRegisteredAdapters } from './loadAdapters.mjs';
import { evaluateCatalogQuality, isAppStoreInstall } from './quality.mjs';
import { providerEnabled } from './registry.mjs';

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
    if (!row || row.provider === 'smarter' || row.status === 'hidden') continue;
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

const FEATURED_SURVEY = Object.freeze({
  id: FEATURED_SURVEY_ID,
  provider: 'smarter',
  offerId: 'player_profile_survey',
  title: 'Smarter.Poker Survey',
  description: 'Complete the first-party player survey to earn Diamonds.',
  category: 'surveys',
  payoutDiamonds: 1000,
  payoutUsd: 10,
  estimatedMinutes: 8,
  devices: [],
  geo: [],
  requirements: 'Answer the player survey once.',
  trackingUrl: '/hub/player-survey',
  clickUrl: '/hub/player-survey',
  kind: 'offer',
  repeatable: false,
});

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
} = {}) {
  if (!supabase) throw new Error('supabase_required');

  const startedAt = now.toISOString();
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
      health: 'ok',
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
    const estimatedMinutes = estimateOfferMinutes({ ...offer, category, payoutDiamonds });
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
    .select('provider,offer_id,event,diamonds,duration_seconds,claimed_minutes')
    .limit(5000);
  const summaries = summarizeOfferActivity(activityRows || []);
  const summariesByKey = new Map(summaries.map((item) => [item.key, item]));

  const { data: surveyRows } = await supabase
    .from('player_profile_survey')
    .select('user_id')
    .not('completed_at', 'is', null)
    .limit(1);
  const surveyCompletedGlobally = false;
  void surveyRows;

  const { data: existingRows } = await supabase
    .from('micro_task_offers')
    .select('id,provider,offer_id,status,hidden_reason,first_seen_at,payout_diamonds,title');
  const existingById = new Map((existingRows || []).map((row) => [row.id, row]));

  const keptIds = new Set();
  const upserts = [];
  const nowIso = new Date().toISOString();

  const surveyOffer = {
    ...FEATURED_SURVEY,
    category: 'surveys',
    heroImage: microTaskArtSrc(FEATURED_SURVEY),
    status: 'featured',
    featured: true,
  };

  for (const offer of [surveyOffer, ...deduped]) {
    const key = offer.provider === 'smarter'
      ? { provider: 'smarter', offerId: 'player_profile_survey', id: FEATURED_SURVEY_ID }
      : offerKey(offer);
    const summary = summariesByKey.get(key.id) || summariesByKey.get(`${key.provider}:${key.offerId}`);
    const learned = learningDecision(offer, summary);
    const existing = existingById.get(key.id);
    let status = existing?.status === 'featured' ? 'live' : (existing?.status || 'probation');
    if (!existing) status = 'probation';
    if (learned.hide && offer.provider !== 'smarter') status = 'hidden';
    else if (existing && existing.status === 'probation') status = 'live';
    else if (status === 'hidden' && !learned.hide) status = 'live';

    keptIds.add(key.id);
    upserts.push({
      id: key.id,
      provider: key.provider,
      offer_id: key.offerId,
      title: offer.title,
      description: offer.description || '',
      category: offer.category,
      devices: offer.devices || [],
      geo: offer.geo || [],
      payout_usd: offer.payoutUsd || (offer.payoutDiamonds / 100),
      payout_diamonds: offer.payoutDiamonds,
      estimated_minutes: summary?.medianMinutes || offer.estimatedMinutes,
      claimed_minutes: offer.estimatedMinutes,
      requirements: offer.requirements || '',
      tracking_url: offer.trackingUrl || offer.clickUrl,
      hero_image: microTaskArtSrc({ ...offer, id: key.id }),
      rating: offer.rating,
      conversion: offer.conversion,
      status,
      featured: false,
      probation: status === 'probation',
      hidden_reason: learned.hide ? learned.reasons.join(',') : null,
      measured_success_rate: summary?.successRate ?? null,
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
    upserts.map((row) => ({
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
    .filter((row) => !keptIds.has(row.id) && !failedProviders.has(row.provider) && row.provider !== 'smarter')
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

  const afterGate = upserts.filter((row) => row.provider !== 'smarter' && row.status !== 'hidden' && row.status !== 'expired').length;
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
    featured: [...featuredIds],
    dropped: gateDropped.length,
    referralSweep,
  };
}

export { FEATURED_SURVEY, dedupeKey };
