/**
 * The light refresh between two daily syncs: is each task still listed, and at
 * what price and steps?
 *
 * Dan, 2026-12-23, moved the whole sync to 4 AM Chicago. On 2026-12-25 he asked
 * for a list that stays true through the day. This reads the same partners
 * through the same gate, and leaves the daily sync's work alone: no postback
 * check, no alert (the daily sync tells of a failing partner once), no learning,
 * no Featured pick, no daily turn of the steps, and no row in
 * micro_task_sync_log, from which two empty daily answers in a row are counted.
 */
import { idBatches } from '../../inBatches.mjs';
import { clearSharedFeedCaches, LAUNCH_FAILED_REASON, PARTNER_ENDED_REASON } from '../feedIntelligence.mjs';
import { microTaskArtSrc } from './art.mjs';
import { catalogHideReason } from '../campaignScreen.mjs';
import { runBigOfferAlerts } from '../bigOfferAlerts.mjs';
import { killedProviderSet, loadPartnerKillState } from '../partnerKillSwitch.mjs';
import {
  attachPartnerSteps,
  expireRows,
  gateOffers,
  offerKey,
  offerTerms,
  pullPartners,
  readStoredOffers,
  recordProviderReports,
  recheckHiddenLinks,
  rowsToExpire,
} from './sync.mjs';

async function write(query) {
  const { error } = await query;
  if (error) throw new Error(error.message);
}

/** A task that is back goes live, unless we had hidden it for a reason of our own. */
async function bringBack(supabase, rows, { answersAgain, nowIso }) {
  const screened = (row) => catalogHideReason({ ...row, status: 'live' });
  const free = rows.filter((row) => (!row.hidden_reason || row.hidden_reason === PARTNER_ENDED_REASON
    || (row.hidden_reason === LAUNCH_FAILED_REASON && answersAgain.has(row.id))) && !screened(row));
  const ours = rows.filter((row) => !free.includes(row));
  for (const [group, patch] of [[free, { status: 'live', probation: false, hidden_reason: null, launch_failures: null }], [ours, { status: 'hidden' }]]) {
    for (const batch of idBatches(group.map((row) => row.id))) {
      await write(supabase.from('micro_task_offers').update({ ...patch, updated_at: nowIso }).in('id', batch));
    }
  }
}

export async function runLightRefresh({ supabase, env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  if (!supabase) throw new Error('supabase_required');
  const nowIso = now.toISOString();
  const killState = await loadPartnerKillState(supabase);
  const [{ providerReports, pulled }, stored] = await Promise.all([
    pullPartners({ env, fetchImpl, killedProviders: killedProviderSet(killState) }),
    readStoredOffers(supabase),
  ]);
  const { offers } = gateOffers(pulled);
  const storedById = new Map(stored.map((row) => [row.id, row]));
  await attachPartnerSteps(offers, { existingById: storedById, env, fetchImpl, now, turns: false });

  const answersAgain = await recheckHiddenLinks(offers, { existingById: storedById, fetchImpl, now });

  const known = [];
  const added = [];
  const returned = [];
  const keptIds = new Set();
  for (const offer of offers) {
    const key = offerKey(offer);
    const existing = storedById.get(key.id);
    const terms = offerTerms(offer, key, existing, now);
    keptIds.add(key.id);
    if (existing) {
      // No status here: a task hidden while this ran must stay hidden.
      known.push(terms);
      if (existing.status === 'expired' || answersAgain.has(existing.id)) returned.push(existing);
    } else {
      const hide = catalogHideReason({
        ...offer,
        ...terms,
        status: 'live',
      });
      added.push({
        ...terms,
        estimated_minutes: offer.estimatedMinutes,
        hero_image: microTaskArtSrc({ ...offer, id: key.id }),
        rating: offer.rating,
        conversion: offer.conversion,
        status: hide ? 'hidden' : 'probation',
        featured: false,
        probation: !hide,
        hidden_reason: hide,
        first_seen_at: nowIso,
      });
    }
  }

  if (known.length) await write(supabase.from('micro_task_offers').upsert(known, { onConflict: 'id' }));
  if (added.length) await write(supabase.from('micro_task_offers').upsert(added, { onConflict: 'id' }));
  await bringBack(supabase, returned, { answersAgain, nowIso });
  const expiring = rowsToExpire({ stored, keptIds, providerReports, now });
  await expireRows(supabase, expiring, { partnerIds: new Set(pulled.map((offer) => offerKey(offer).id)), nowIso });
  // The daily sync used to be the only writer of this table, so a partner
  // switched on between two daily syncs stocked offers and stayed invisible.
  await recordProviderReports(supabase, providerReports, { upserts: [...known, ...added], nowIso });
  clearSharedFeedCaches();

  return {
    ok: providerReports.every((report) => report.ok),
    updated: known.length,
    added: added.length,
    returned: returned.length,
    expired: expiring.length,
    providers: providerReports.filter((report) => report.enabled)
      .map(({ id, ok, rawCount, health, error, keptLastGood, incomplete }) => ({ id, ok, rawCount, health, error, keptLastGood, incomplete })),
    bigOfferAlerts: await runBigOfferAlerts(supabase, {
      notify: async (db, args) => (await import('../../notify.js')).notify(db, args),
      now,
    }).catch((error) => ({ ok: false, error: error?.message || 'big_offer_alerts_failed' })),
  };
}
