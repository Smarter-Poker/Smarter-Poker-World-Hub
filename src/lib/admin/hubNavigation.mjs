import { HUB_DESTINATIONS, getHubDestination } from '../hub/navigation.mjs';
import { TOUR_STEPS, TROUBLE } from '../hub/navigationCounts.mjs';
import { hubTask } from '../hub/tasks.mjs';

const nameOf = {
  open: id => getHubDestination(id)?.label, guide: id => getHubDestination(id)?.label,
  explain: id => getHubDestination(id)?.label, task: id => hubTask(id)?.label,
  trouble: id => TROUBLE.find(item => item.id === id)?.label,
};

/** Turn daily totals into the questions Dan asks: what is used, missed and confusing. */
export function navigationReport(rows) {
  const totals = { open: new Map(), guide: new Map(), explain: new Map(), task: new Map(), trouble: new Map() };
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
    opened: ranked('open'), guides: ranked('guide'), explained: ranked('explain'), tasks: ranked('task'), trouble: ranked('trouble'),
    neverOpened: HUB_DESTINATIONS.filter(item => item.id !== 'hub' && !totals.open.has(item.id)).map(item => item.label),
    sources: [...sources].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    searches, missed,
    tour: { finished, left: [...left].map(([id, count]) => ({ name: TOUR_STEPS[id] ?? id, count })).sort((a, b) => b.count - a.count) },
  };
}
