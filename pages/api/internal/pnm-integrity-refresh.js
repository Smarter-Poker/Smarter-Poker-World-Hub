/**
 * GET /api/internal/pnm-integrity-refresh
 *
 * Daily Open Claw entry point for the Poker Near Me venue-integrity queue.
 * Row-change triggers keep ordinary edits current, but freshness is also a
 * function of elapsed time. This exact refresh makes venues cross the 30-day
 * stale boundary even when their source row has not changed.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { syncVenueIntegrityState } from '../../../src/lib/poker-near-me/venueIntegrityState';
import { discoveryDown, refreshDueSources } from '../../../src/lib/home-games/collectorSchedule.mjs';
import { refreshDueContacts } from '../../../src/lib/poker-near-me/organizerContactSchedule.mjs';
import { addNewTowns, confirmLeagueNights, placeAddresses, recheckFoundGames, recheckNumbers } from '../../../src/lib/home-games/foundGames.mjs';
import { checkClaimPath, queueGameInvitations } from '../../../src/lib/growth/claimInvitations.server.mjs';
import { validateCronAuth } from '../../../src/utils/cron-auth';

export const config = { maxDuration: 300 };

let _supabase = null;

function getSupabase() {
  if (!_supabase) _supabase = createClient();
  return _supabase;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (!validateCronAuth(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  } catch (_error) {
    return res.status(500).json({ ok: false, error: 'Cron authentication is not configured' });
  }

  try {
    const result = await syncVenueIntegrityState(getSupabase());
    if (result.source_rows !== result.synced_rows) {
      return res.status(503).json({
        ok: false,
        error: 'Venue integrity refresh did not synchronize every source row',
        ...result,
      });
    }
    // Use the same authenticated Open Claw slot. Only aggregate outcomes
    // belong in cron health, never source URLs, advertisements or contacts.
    let discovery;
    try {
      discovery = await refreshDueSources(getSupabase());
    } catch {
      return res.status(503).json({ ok: false, ...result, error: 'Discovery registry unavailable' });
    }
    // Some leagues refuse a robot on their own site, and another public site prints
    // their week. Read daily, because one day shows only the next few nights.
    const leagueNights = await confirmLeagueNights(getSupabase())
      .catch((error) => ({ error: String(error?.message || error).slice(0, 160) }));
    // Pages a person read are opened again every two weeks. One that no longer
    // advertises its game is ordinary: the listing ends on its own date.
    const foundGames = await recheckFoundGames(getSupabase())
      .catch((error) => ({ error: String(error?.message || error).slice(0, 160) }));
    // A town we cannot place hides its games from every nearby search, and a bar changes
    // its number without telling anybody. A few of each are looked up every day.
    const quiet = (work) => work.catch((error) => ({ error: String(error?.message || error).slice(0, 160) }));
    const newTowns = await quiet(addNewTowns(getSupabase()));
    const places = await quiet(placeAddresses(getSupabase()));
    const numbers = await quiet(recheckNumbers(getSupabase()));
    // A website that refuses collection is an ordinary outcome, not a job
    // failure. Only an unreadable schedule makes this run unhealthy.
    let contacts;
    try {
      contacts = await refreshDueContacts(getSupabase());
      console.log('[pnm-integrity-refresh] venue contacts', JSON.stringify(contacts));
    } catch {
      return res.status(503).json({ ok: false, discovery, ...result, error: 'Contact schedule unavailable' });
    }
    // Proves daily that an invited venue can still claim its listing. Every row it
    // writes is undone, and no invitation is sent on a day this fails.
    const claims = await checkClaimPath(getSupabase());
    // Public games and leagues share the venue invitations' daily limit and queue. The
    // outreach job sends them. A failure here never marks the venue refresh unhealthy.
    const gameInvitations = await queueGameInvitations(getSupabase(), { check: async () => claims })
      .catch((error) => ({ queued: 0, reason: 'unavailable', error: String(error?.message || error).slice(0, 160) }));
    const down = discoveryDown(discovery) || !claims.ok;
    return res.status(down ? 503 : 200).json({
      ok: !down,
      claims,
      gameInvitations,
      leagueNights,
      foundGames,
      newTowns,
      places,
      numbers,
      discovery,
      contacts,
      ...result,
      refreshed_at: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('[pnm-integrity-refresh] failed:', error?.message || error);
    return res.status(500).json({ ok: false, error: 'Venue integrity refresh failed' });
  }
}

export default withCronHealth('pnm-integrity-refresh', handler);
