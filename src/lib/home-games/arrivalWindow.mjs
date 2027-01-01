// When "I'm Here" can be tapped: from two hours before a game starts to six
// hours after. The database decides (smarter_private.hg_arrival_window); this
// only keeps a button that would be refused off the screen.
import { homeGameErrorMessage } from './dbRefusal.mjs';

const HOUR = 3600000;
export const ARRIVAL_OPENS_MS = 2 * HOUR;
export const ARRIVAL_CLOSES_MS = 6 * HOUR;

/** 'early', 'open', 'closed', or null when the start is not known. */
export function arrivalWindow(starts, now = Date.now()) {
  const start = typeof starts === 'number' ? starts : Date.parse(starts || '');
  if (!Number.isFinite(start)) return null;
  return now < start - ARRIVAL_OPENS_MS ? 'early' : now > start + ARRIVAL_CLOSES_MS ? 'closed' : 'open';
}

/** Records the arrival and answers the time it was recorded. Safe to repeat. */
export async function markHere(db, game) {
  const { data, error, status } = await db.rpc('hg_player_here', { p_game: game });
  if (error) throw Object.assign(new Error(homeGameErrorMessage(error) || 'Could Not Confirm. Try Again.'), { status });
  if (data?.ok !== true || !data.here) throw new Error('Could Not Confirm. Try Again.');
  return data.here;
}
