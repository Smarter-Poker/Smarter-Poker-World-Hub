/**
 * GET /api/internal/commander-tournament-watch-live - Open Claw entry point for
 * Club Commander's hourly live tournament check (money report loads, no payout over the pool, no chips beyond those issued).
 * Relay logic: src/lib/commanderTournamentWatchRelay.js.
 * Not under pages/api/cron/ on purpose: CLAUDE.md 11.3 freezes that directory.
 */
import { relayTournamentWatch } from '../../../src/lib/commanderTournamentWatchRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return relayTournamentWatch(req, res, 'live');
}
