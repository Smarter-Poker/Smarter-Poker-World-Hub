/**
 * Big-offer alerts. A player who opted in is told when a new, screened,
 * high-paying, well-rated Micro Task goes live. Default is off. Frequency is
 * capped: one alert a Chicago day and three in seven days. A row is written
 * before the phone is told, so two runs send one.
 *
 * High-paying: published payout of at least 1,000 Diamonds after unreachable
 * milestones are withheld. Well-rated: at least three player ratings averaging
 * 4.0 or higher, or a measured success rate of 50% or higher when players have
 * not yet rated it. An unrated offer with no measured success is not well-rated.
 * Screened: publishableTask. Only offers first seen in the last seven days.
 */
import { gateDecision, loadGateContext } from '../push/push-gate.js';
import { publishableTask } from './campaignScreen.mjs';
import { publishedReviewedOffer } from './reviewedTasks.mjs';
import { chicagoDay } from './streakBonus.mjs';
import { microTaskLink, taskWords } from './sendToPhone.mjs';
import { buildPlayerRatings, playerRatingOf, ratingKeyOf } from './ratings.mjs';

export const BIG_OFFER_TYPE = 'micro_task_big_offer';
export const BIG_OFFER_MIN_DIAMONDS = 1000;
export const BIG_OFFER_MIN_PLAYER_RATING = 4;
export const BIG_OFFER_MIN_PLAYER_RATINGS = 3;
export const BIG_OFFER_MIN_SUCCESS = 0.5;
export const BIG_OFFER_NEW_DAYS = 7;
export const BIG_OFFER_PER_DAY = 1;
export const BIG_OFFER_PER_WEEK = 3;

const DAY_MS = 86_400_000;
const PAGE = 1000;
const ID_CHUNK = 100;

export function publishedPayout(row) {
  const published = publishedReviewedOffer(row);
  return Math.max(0, Math.floor(Number(published?.payout_diamonds ?? published?.payoutDiamonds ?? row?.payout_diamonds) || 0));
}

export function isWellRated(row, ratingInfo = null) {
  const count = Math.max(0, Math.floor(Number(ratingInfo?.playerRatingsCount ?? ratingInfo?.ratingCount) || 0));
  const rating = Number(ratingInfo?.rating);
  if (count >= BIG_OFFER_MIN_PLAYER_RATINGS) {
    return Number.isFinite(rating) && rating >= BIG_OFFER_MIN_PLAYER_RATING;
  }
  const success = Number(row?.measured_success_rate ?? row?.successRate);
  return Number.isFinite(success) && success >= BIG_OFFER_MIN_SUCCESS;
}

export function isBigOffer(row, { ratingInfo = null, now = Date.now() } = {}) {
  if (!row || !publishableTask(row)) return false;
  const seen = Date.parse(row.first_seen_at || row.firstSeenAt || '');
  if (!Number.isFinite(seen) || now - seen > BIG_OFFER_NEW_DAYS * DAY_MS || seen > now + 60_000) return false;
  if (publishedPayout(row) < BIG_OFFER_MIN_DIAMONDS) return false;
  return isWellRated(row, ratingInfo);
}

export function pickBigOffer(rows, { ratings = new Map(), already = new Set(), now = Date.now() } = {}) {
  const eligible = (Array.isArray(rows) ? rows : [])
    .filter((row) => isBigOffer(row, { ratingInfo: playerRatingOf(ratings.get(ratingKeyOf(row))), now }))
    .filter((row) => !already.has(String(row.id)))
    .sort((a, b) => publishedPayout(b) - publishedPayout(a) || String(a.id).localeCompare(String(b.id)));
  return eligible[0] || null;
}

export function alertWords(row) {
  const diamonds = publishedPayout(row);
  const name = taskWords(row.title);
  return {
    title: `New High Pay Task: ${diamonds.toLocaleString('en-US')} Diamonds`,
    body: `${name} Is Live. Never Pay To Earn Diamonds.`,
  };
}

async function rows(query, what) {
  const { data, error } = await query;
  if (error || !Array.isArray(data)) throw new Error(`${what} could not be read: ${error?.message || 'no answer'}`);
  return data;
}

async function everyPage(build, what) {
  const all = [];
  for (let page = 0; page < 10; page += 1) {
    const batch = await rows(build().range(page * PAGE, (page + 1) * PAGE - 1), what);
    all.push(...batch);
    if (batch.length < PAGE) break;
  }
  return all;
}

function optedIn(prefs) {
  return prefs?.push_type_prefs?.micro_task_big_offer === true;
}

/**
 * Tell opted-in players about one new big offer. Called from the existing
 * catalog sync and light refresh, never from a new cron.
 */
export async function runBigOfferAlerts(supabase, { notify, now = new Date(), dryRun = false, env = process.env } = {}) {
  const summary = { ok: true, dryRun, offers: 0, players: 0, sent: 0, skipped: {}, failed: 0 };
  const skip = (reason) => { summary.skipped[reason] = (summary.skipped[reason] || 0) + 1; };
  const day = chicagoDay(now.getTime());
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const newSince = new Date(now.getTime() - BIG_OFFER_NEW_DAYS * DAY_MS).toISOString();

  let catalog;
  let ratingRows;
  try {
    catalog = await everyPage(() => supabase.from('micro_task_offers')
      .select('id, provider, offer_id, title, description, category, devices, geo, payout_usd, payout_diamonds, requirements, milestones, tracking_url, hero_image, rating, conversion, status, hidden_reason, measured_success_rate, first_seen_at')
      .in('status', ['live', 'featured', 'probation'])
      .gte('first_seen_at', newSince)
      .order('id', { ascending: true }), 'catalog');
    ratingRows = await everyPage(() => supabase.from('micro_task_player_ratings')
      .select('offer_key, rating, user_id')
      .order('offer_key', { ascending: true }), 'ratings');
  } catch (error) {
    return { ...summary, ok: false, error: error.message };
  }

  const ratings = buildPlayerRatings(ratingRows);
  const offer = pickBigOffer(catalog, { ratings, now: now.getTime() });
  if (!offer) return summary;
  summary.offers = 1;
  const words = alertWords(offer);

  let opted;
  try {
    opted = await everyPage(() => supabase.from('notification_preferences')
      .select('user_id, push_type_prefs, push_enabled, mute_all')
      .order('user_id', { ascending: true }), 'preferences');
  } catch (error) {
    return { ...summary, ok: false, error: error.message };
  }
  const players = opted.filter((row) => optedIn(row) && row.push_enabled !== false && row.mute_all !== true).map((row) => row.user_id);
  summary.players = players.length;

  for (let i = 0; i < players.length; i += ID_CHUNK) {
    const chunk = players.slice(i, i + ID_CHUNK);
    let gates;
    let past;
    try {
      [gates, past] = await Promise.all([
        loadGateContext(supabase, chunk, { strict: true }),
        everyPage(() => supabase.from('micro_task_offer_alerts')
          .select('user_id, day, offer_key')
          .in('user_id', chunk)
          .gte('created_at', weekAgo)
          .order('user_id', { ascending: true }), 'past alerts'),
      ]);
    } catch (error) {
      summary.failed += 1;
      console.error('[micro-task-big-offer]', error?.message || error);
      continue;
    }
    for (const userId of chunk) {
      const mine = past.filter((row) => row.user_id === userId);
      if (mine.some((row) => String(row.day).slice(0, 10) === day)) { skip('told_today'); continue; }
      if (mine.length >= BIG_OFFER_PER_WEEK) { skip('week_cap'); continue; }
      if (mine.some((row) => row.offer_key === offer.id)) { skip('already_told'); continue; }
      const gate = gateDecision(gates.get(userId), BIG_OFFER_TYPE, { now });
      if (!gate.allowed) { skip(gate.reason); continue; }
      if (!optedIn(gates.get(userId)?.prefs)) { skip('opted_out'); continue; }
      summary.due = (summary.due || 0) + 1;
      if (dryRun) continue;
      try {
        const { error } = await supabase.from('micro_task_offer_alerts')
          .insert({ user_id: userId, day, offer_key: offer.id });
        if (error?.code === '23505') { skip('told_today'); continue; }
        if (error) throw new Error(`alert not recorded: ${error.message}`);
        const result = await notify(supabase, {
          userId,
          type: BIG_OFFER_TYPE,
          title: words.title,
          body: words.body,
          url: microTaskLink(offer.id),
          tag: 'micro-task-big-offer',
          data: { source: 'micro_tasks', kind: 'big_offer', offer_key: offer.id },
        });
        if (!result?.ok) throw new Error('a recorded alert was not delivered');
        summary.sent += 1;
      } catch (error) {
        summary.failed += 1;
        console.error('[micro-task-big-offer]', error?.message || error);
      }
    }
  }
  return { ...summary, ok: summary.failed === 0 };
}

export async function readBigOfferOptIn(supabase, userId) {
  if (!supabase || !userId || typeof supabase.from !== 'function') return false;
  try {
    const query = supabase.from('notification_preferences').select('push_type_prefs').eq('user_id', userId);
    if (typeof query?.maybeSingle !== 'function') return false;
    const { data, error } = await query.maybeSingle();
    if (error || !data) return false;
    return data.push_type_prefs?.micro_task_big_offer === true;
  } catch {
    return false;
  }
}
