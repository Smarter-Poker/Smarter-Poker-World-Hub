// Lifecycle phase and player outlook for one Home Game, as the host desk shows it.
//
// Pure: every input is passed in, including `now`. The desk already receives
// the scheduled start and the decision deadline as instants from hg_game_desk,
// so every boundary here is instant arithmetic. The room time zone is used for
// one question only (is the start on the room's calendar day), and it is the
// zone the desk was given. A missing or unusable zone is never replaced with
// another zone: the calendar-day question falls back to "less than 24 hours".

export const DOORS_OPEN_MS = 60 * 60000;
const DAY_MS = 24 * 60 * 60000;

export const PHASE_LABELS = {
  between: 'Between Games',
  upcoming: 'Upcoming',
  game_day: 'Game Day',
  doors_open: 'Doors Open',
  running: 'Game Running',
  finished: 'Game Finished',
};

export const OUTLOOK_LABELS = {
  needs_players: 'Players Needed',
  one_more: 'One More Needed',
  minimum_reached: 'Minimum Reached',
  full: 'Full Game',
  second_table: 'Second Table Opportunity',
};

// Counts arrive as JSON numbers, but a missing or null count must read as zero
// instead of leaking NaN into a comparison or onto the screen.
const count = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

const instant = value => {
  if (value == null || value === '') return null;
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

function roomDay(ms, zone) {
  if (!zone || typeof zone !== 'string') return null;
  try {
    return new Intl.DateTimeFormat('sv-SE', {timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(ms));
  } catch {
    return null;
  }
}

// Whole-number share of a total, or null when there is nothing to divide by.
// Callers render nothing for null, so a group with no history shows no figure.
export function percent(part, total) {
  const p = Number(part), t = Number(total);
  if (!Number.isFinite(p) || !Number.isFinite(t) || t <= 0 || p < 0) return null;
  return Math.min(100, Math.round(100 * p / t));
}

// Seats still available, never negative. Null when the game has no player cap.
// Before the game this is the cap minus confirmed players. While the game runs,
// the desk also reports how many players are physically seated (`playing`), and
// a walk-in can be seated without a confirmed RSVP, so the larger of the two is
// the number of seats actually spoken for.
export function openSeats(counts, running = false) {
  const max = count(counts?.max);
  if (!max) return null;
  const taken = running ? Math.max(count(counts?.yes), count(counts?.playing)) : count(counts?.yes);
  return Math.max(0, max - taken);
}

export function gamePhase({game, counts, start, decision, zone, now} = {}) {
  const at = instant(now) ?? Date.now();
  const status = game?.status;
  const none = {outlook: null, atRisk: false, need: 0, open: null};
  if (!game || status === 'cancelled') return {phase: 'between', ...none};
  if (status === 'completed') return {phase: 'finished', ...none};
  if (status === 'in_progress') return {phase: 'running', ...none, open: openSeats(counts, true)};

  const begins = instant(start);
  let phase = 'upcoming';
  if (begins != null) {
    if (begins - at <= DOORS_OPEN_MS) phase = 'doors_open';
    else {
      const today = roomDay(at, zone), day = roomDay(begins, zone);
      if (today && day ? today === day : begins - at < DAY_MS) phase = 'game_day';
    }
  }

  const yes = count(counts?.yes), minimum = count(counts?.minimum), max = count(counts?.max);
  const need = Math.max(0, minimum - yes);
  let outlook = 'minimum_reached';
  if (need > 1) outlook = 'needs_players';
  else if (need === 1) outlook = 'one_more';
  else if (max > 0 && yes >= max) outlook = count(counts?.waiting) >= 4 ? 'second_table' : 'full';

  const due = instant(decision);
  return {phase, outlook, atRisk: need > 0 && due != null && due <= at, need, open: openSeats(counts, false)};
}

export default gamePhase;
