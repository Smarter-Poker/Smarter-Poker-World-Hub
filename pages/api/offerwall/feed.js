/**
 * GET /api/offerwall/feed
 * Signed-in players receive one merged, catalog-backed Earn Diamonds offer
 * list from every registered adapter + `micro_task_offers`, along with
 * server-side `completed` and `inProgress` history and profile matching.
 * Identity comes from the session JWT, never a query id.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { buildOfferFeed } from '../../../src/lib/offerwall/feed/aggregate.mjs';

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
      .select('provider, offer_id, event, diamonds, title, category, repeatable, created_at')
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

async function loadCatalogRows(supabase) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('micro_task_offers')
      .select('id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, estimated_minutes, claimed_minutes, requirements, tracking_url, hero_image, rating, conversion, status, featured, hidden_reason, measured_success_rate, first_seen_at, updated_at');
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
      .select('provider, offer_id, event');
    if (typeof query?.in !== 'function') return [];
    const filtered = query.in('event', ['credit', 'screenout', 'reversal']);
    const limited = typeof filtered?.limit === 'function' ? filtered.limit(5000) : filtered;
    const { data, error } = await limited;
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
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

  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ error: 'Account id cannot be used with offerwalls' });

  const [surveyRow, ledgerRows, activityRows, catalogRows, playerRatingRows, globalOutcomeRows] = await Promise.all([
    loadSurveyRow(supabase, stableId),
    loadLedgerRows(supabase, stableId),
    loadActivityRows(supabase, stableId),
    loadCatalogRows(supabase),
    loadPlayerRatingRows(supabase),
    loadGlobalOutcomeRows(supabase),
  ]);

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
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    userId: stableId,
    dailyCap: feed.dailyCap,
    unlimited: feed.unlimited,
    categories: feed.categories,
    featured: feed.featured || null,
    offers: feed.offers,
    completed: feed.completed,
    inProgress: feed.inProgress,
    failures: feed.failures,
    providers: feed.providers,
    beforeGate: feed.beforeGate,
    afterGate: feed.afterGate,
    cached: feed.cached,
    generatedAt: feed.generatedAt,
  });
}
