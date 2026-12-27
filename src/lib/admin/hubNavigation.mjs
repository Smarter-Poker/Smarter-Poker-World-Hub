import { HUB_DESTINATIONS, getHubDestination } from '../hub/navigation.mjs';
import { PINNED_KINDS, TOUR_STEPS, TROUBLE } from '../hub/navigationCounts.mjs';
import { hubTask } from '../hub/tasks.mjs';

const nameOf = {
  open: id => PINNED_KINDS[id] ?? getHubDestination(id)?.label, pin: id => PINNED_KINDS[id] ?? getHubDestination(id)?.label, guide: id => getHubDestination(id)?.label,
  explain: id => getHubDestination(id)?.label, task: id => hubTask(id)?.label,
  trouble: id => TROUBLE.find(item => item.id === id)?.label,
};

// The first whole Central day on which only players were counted. Earlier rows
// mix in automated checks and cannot be separated, so no report reads them.
export const PLAYERS_ONLY_SINCE = '2026-12-24';

/** New accounts that are real people, and how far they got. Each row is one Central day. */
export function newPlayerProgress(rows, today) {
  const sum = (key, list = rows) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  // Somebody who joined today has not had another day to come back on.
  const earlier = rows.filter(row => row.day < today);
  return {
    joined: sum('joined'), toured: sum('toured'), inClub: sum('in_club'), playedHand: sum('played_hand'),
    cameBack: sum('came_back', earlier), couldComeBack: sum('joined', earlier),
    days: rows.map(row => ({ day: row.day, joined: Number(row.joined) || 0, playedHand: Number(row.played_hand) || 0,
      cameBack: row.day < today ? Number(row.came_back) || 0 : null })).reverse(),
  };
}

/** Turn daily totals into the questions Dan asks: what is used, missed and confusing. */
export function navigationReport(rows) {
  const totals = { open: new Map(), guide: new Map(), explain: new Map(), task: new Map(), trouble: new Map(), pin: new Map() };
  const sources = new Map();
  let searches = 0;
  let missed = 0;
  let finished = 0;
  const left = new Map();
  for (const { kind, target, source, total } of rows) {
    const count = Number(total) || 0;
    if (kind === 'none') { missed += count; continue; }
    if (kind === 'tour') {
      if (source === 'done') finished += count;
      else left.set(target, (left.get(target) || 0) + count);
      continue;
    }
    if (!totals[kind]) continue;
    totals[kind].set(target, (totals[kind].get(target) || 0) + count);
    if (kind === 'open') {
      sources.set(source, (sources.get(source) || 0) + count);
      if (source === 'search') searches += count;
    }
  }
  const ranked = kind => [...totals[kind]].map(([id, count]) => ({ name: nameOf[kind](id) ?? id, count })).sort((a, b) => b.count - a.count);
  return {
    opened: ranked('open'), guides: ranked('guide'), explained: ranked('explain'), tasks: ranked('task'), trouble: ranked('trouble'), pinned: ranked('pin'),
    neverOpened: HUB_DESTINATIONS.filter(item => item.id !== 'hub' && !totals.open.has(item.id)).map(item => item.label),
    sources: [...sources].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    searches, missed,
    tour: { finished, left: [...left].map(([id, count]) => ({ name: TOUR_STEPS[id] ?? id, count })).sort((a, b) => b.count - a.count) },
  };
}
