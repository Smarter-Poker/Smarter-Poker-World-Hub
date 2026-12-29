/**
 * GET /api/internal/commander-tournament-watch-money - Open Claw entry point for
 * Club Commander's nightly closeout check (every event finished in the last 36 hours balances).
 * Relay logic: src/lib/commanderTournamentWatchRelay.js.
 * Not under pages/api/cron/ on purpose: CLAUDE.md 11.3 freezes that directory.
 */
import { relayTournamentWatch } from '../../../src/lib/commanderTournamentWatchRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return relayTournamentWatch(req, res, 'money');
}
