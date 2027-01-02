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
import { refreshPublicGames } from '../../../src/lib/home-games/foundGames.mjs';
import { checkClaimPath, queueGameInvitations } from '../../../src/lib/growth/claimInvitations.server.mjs';
import { validateCronAuth } from '../../../src/utils/cron-auth';

export const config = { maxDuration: 300 };
// Leaves a minute for the slowest single answer and for the rest of the job.
const PUBLIC_GAMES_MS = 235000;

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

  const started = Date.now();
  let publicGames;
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
    // The public game round waits on other websites, and so does the contact schedule below,
    // which may take two minutes of this job's five. They wait side by side: one after the
    // other ran to the cutoff, and a job cut off there loses the claim check and its report.
    publicGames = refreshPublicGames(getSupabase(), { until: started + PUBLIC_GAMES_MS });
    // A website that refuses collection is an ordinary outcome, not a job
    // failure. Only an unreadable schedule makes this run unhealthy.
    let contacts;
    try {
      contacts = await refreshDueContacts(getSupabase());
      console.log('[pnm-integrity-refresh] venue contacts', JSON.stringify(contacts));
    } catch {
      return res.status(503).json({ ok: false, discovery, ...(await publicGames), ...result, error: 'Contact schedule unavailable' });
    }
    // Proves daily that an invited venue can still claim its listing. Every row it
    // writes is undone, and no invitation is sent on a day this fails.
    const claims = await checkClaimPath(getSupabase());
    // Public games and leagues share the venue invitations' daily limit and queue. The
    // outreach job sends them. A failure here never marks the venue refresh unhealthy.
    const gameInvitations = await queueGameInvitations(getSupabase(), { check: async () => claims })
      .catch((error) => ({ queued: 0, reason: 'unavailable', error: String(error?.message || error).slice(0, 160) }));
    const games = await publicGames;
    console.log('[pnm-integrity-refresh] public games', JSON.stringify(games));
    // A website that will not answer is counted inside its step. A step with an error did not
    // do its work, and a run that hides that is how a month of games ends at once.
    const broken = Object.entries(games).filter(([, step]) => step.error).map(([name, step]) => `${name}: ${step.error}`).join('; ');
    if (broken) res.cronFailureReason = broken;
    const down = discoveryDown(discovery) || !claims.ok || Boolean(broken);
    return res.status(down ? 503 : 200).json({
      ok: !down,
      claims,
      gameInvitations,
      ...games,
      discovery,
      contacts,
      ...result,
      refreshed_at: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('[pnm-integrity-refresh] failed:', error?.message || error);
    // Answering now would stop the public games half way, with no record of what they changed.
    await publicGames?.catch(() => null);
    return res.status(500).json({ ok: false, error: 'Venue integrity refresh failed' });
  }
}

export default withCronHealth('pnm-integrity-refresh', handler);
