/**
 * Can this task still be opened? Asked at Start, before anything is recorded.
 *
 *   'open'        yes, or nobody could tell. A player is never stopped by a guess.
 *   'ended'       the partner says it no longer lists the task
 *   'closed_here' the partner states countries, and the player's is not one
 *
 * The partner is asked where it has a single-offer address (`stillListed` in its
 * adapter), for at most ASK_MS. Otherwise the last refresh answers.
 */
import { ensureOfferwallAdaptersLoaded, getOfferwallAdapter } from './adapters/index.mjs';
import { clearSharedFeedCaches, offerOpenIn, PARTNER_ENDED_REASON } from './feedIntelligence.mjs';
import { CATALOG_COUNTRY } from './engine/registry.mjs';
import { reviewedTask } from './reviewedTasks.mjs';
import { publishableTask, screenCampaign } from './campaignScreen.mjs';
import { rawOfferId } from './listedTerms.mjs';

export const ASK_MS = 1200;
const REMEMBER_MS = 60_000;
const answers = new Map();

export const TASK_ENDED = Object.freeze({ ok: false, code: 'task_ended', error: 'This Task Has Ended. Please Pick Another One.' });
export const CLOSED_HERE = Object.freeze({ ok: false, code: 'not_in_your_country', error: 'This Task Is Not Open In Your Country. Please Pick Another One.' });

export function forgetTaskAnswers() {
  answers.clear();
}

/** true, false, or null when the partner did not say. Launch and Start ask once between them. */
async function askPartner(provider, offerId, { env, fetchImpl, now }) {
  const key = `${provider}:${offerId}`;
  const known = answers.get(key);
  if (known && now - known.at < REMEMBER_MS) return known.listed;
  await ensureOfferwallAdaptersLoaded();
  const adapter = getOfferwallAdapter(provider);
  if (typeof adapter?.stillListed !== 'function') return null;
  let listed = null;
  try {
    listed = await adapter.stillListed({ offerId, env, fetchImpl, signal: AbortSignal.timeout(ASK_MS) });
  } catch {
    return null;
  }
  if (answers.size > 1000) answers.clear();
  if (listed !== null) answers.set(key, { listed, at: now });
  return listed;
}

async function readRow(supabase, id) {
  try {
    const { data, error } = await supabase.from('micro_task_offers').select('id, provider, offer_id, title, category, description, requirements, payout_diamonds, milestones, tracking_url, status, hidden_reason, geo, devices').eq('id', id).maybeSingle();
    return error ? null : data || null;
  } catch {
    return null;
  }
}

/** Nobody else is shown it. The next refresh brings it back if the partner lists it again. */
async function markEnded(supabase, id) {
  try {
    const { error } = await supabase
      .from('micro_task_offers')
      .update({ status: 'expired', featured: false, hidden_reason: PARTNER_ENDED_REASON, updated_at: new Date().toISOString() })
      .eq('id', id)
      .is('hidden_reason', null);
    if (error) throw new Error(error.message);
    clearSharedFeedCaches();
  } catch (error) {
    console.error('[offerwall] an ended task was not marked', id, error?.message || error);
  }
}

export async function taskStanding(supabase, { provider: rawProvider, offerId: rawId, country = '', review = null }, {
  env = process.env, fetchImpl = fetch, now = Date.now(),
} = {}) {
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = rawOfferId(provider, rawId);
  if (review && (!provider || !offerId || offerId === 'wall')) return 'ended';
  if (review && (provider === 'smarterpoker' || provider === 'smarter')) {
    return review === 'start' && ['player-survey', 'player_profile_survey'].includes(offerId) ? 'open' : 'ended';
  }
  if (!provider || !offerId || offerId === 'wall' || provider === 'smarterpoker' || provider === 'smarter') return 'open';
  const id = `${provider}:${offerId}`;
  const row = await readRow(supabase, id);
  if (row) {
    const decision = screenCampaign(row, { country });
    if (!decision.publish && decision.state !== 'review' && decision.state !== 'closed') return 'ended';
  }
  if (review) {
    if (!row || !publishableTask(row, { country }) || !reviewedTask(row) || row.id !== id) return 'ended';
    if (review !== 'start') {
      await ensureOfferwallAdaptersLoaded();
      if (!review(row)) return 'ended';
    }
  }
  const listed = await askPartner(provider, offerId, { env, fetchImpl, now });
  if (listed === false) {
    if (row && row.status !== 'expired') await markEnded(supabase, id);
    return 'ended';
  }
  // The refresh reads each list as a player in CATALOG_COUNTRY sees it, so "no longer
  // listed" there says nothing about another country's list.
  const refreshed = !/^[A-Z]{2}$/.test(country) || country === CATALOG_COUNTRY;
  if (refreshed && listed === null && row?.status === 'expired' && row.hidden_reason === PARTNER_ENDED_REASON) return 'ended';
  if (row && statedGeoClosed(row, country)) return 'closed_here';
  return 'open';
}

function statedGeoClosed(row, country) {
  const geo = Array.isArray(row?.geo) ? row.geo : [];
  if (!geo.length) return false;
  if (!/^[A-Z]{2}$/.test(String(country || '').trim().toUpperCase())) return true;
  return !offerOpenIn(row, country);
}
