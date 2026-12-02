/**
 * A SERIES' HEADLINE FIGURES COME FROM ITS EVENTS (2026-11-30).
 *
 * Every series page said "The schedule features a TBD Main Event buy-in with
 * competitive prize pools in total guarantees". 55 of the 57 upcoming series
 * carry no main_event_buyin on the parent row and none carries a guarantee,
 * but their events do: the 2026 Aria Poker Open publishes 44 events, 36 of
 * them guaranteed, and its "Day 1A/1B BetMGM NLH Championship" is a $1,100
 * buy-in with a $300K guarantee. The parent row is read first; when it is
 * silent the figures are derived from the events it publishes, never guessed.
 *
 * The rules, so the same figure prints everywhere:
 *
 *   main event   the parent's main_event_buyin; otherwise an event flagged
 *                is_main_event or named "Main Event"; otherwise one named
 *                "Championship" (not a high roller). Satellites and
 *                qualifiers are never the main event. Among candidates the
 *                largest guarantee wins, then the largest buy-in.
 *   guarantees   the parent's total_guaranteed (or main_event_guaranteed, as
 *                before); otherwise the sum over the events. Day 1A and Day 1B
 *                of one event share ONE guarantee, so the flights of an event
 *                count once, at their largest stated guarantee.
 *   buy-ins      the lowest and highest published event buy-in.
 *
 * Accepts the API's snake_case events (event_name, buy_in, guarantee) and
 * the server props' camelCase ones (name, buyin, guarantee).
 */

const positive = (value) => {
  const n = typeof value === 'string' ? Number(value.replace(/[$,\s]/g, '')) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};

const SATELLITE = /\b(satellite|qualifier|mega|step)\b/i;
const MAIN_EVENT = /\bmain\s*event\b/i;
const CHAMPIONSHIP = /\bchampionship\b/i;
const HIGH_ROLLER = /\bhigh\s*roller\b/i;
const FLIGHT_TOKEN = /\b(?:day|flight)\s*\d+\s*[a-z]?\b|\bflight\s*[a-z]\b|\(\s*\)|\//gi;

function eventView(event) {
  if (!event || typeof event !== 'object') return null;
  const name = String(event.event_name || event.tournament_name || event.name || '').trim();
  if (!name) return null;
  const flight = String(event.flight || '').trim();
  const hasFlightToken = /\b(?:day|flight)\s*\d+\s*[a-z]?\b|\bflight\s*[a-z]\b/i.test(name) || Boolean(flight);
  const core = name.replace(FLIGHT_TOKEN, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  return {
    name,
    buyin: positive(event.buy_in ?? event.buyin),
    guarantee: positive(event.guarantee ?? event.guaranteed),
    date: String(event.start_date || event.startDate || '').slice(0, 10),
    isFlight: hasFlightToken,
    core,
    flaggedMain: event.is_main_event === true,
  };
}

/**
 * Collapse flights of one event into one entry; keep every other event as
 * its own entry (the same $250 event on twenty dates is twenty events).
 */
function eventGroups(events) {
  const groups = new Map();
  for (const raw of Array.isArray(events) ? events : []) {
    const view = eventView(raw);
    if (!view) continue;
    const key = view.isFlight
      ? `flight|${view.core}|${view.buyin ?? ''}`
      : `event|${view.name.toLowerCase()}|${view.date}|${view.buyin ?? ''}|${view.guarantee ?? ''}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...view, guarantee: view.guarantee });
    } else {
      if ((view.guarantee ?? 0) > (group.guarantee ?? 0)) group.guarantee = view.guarantee;
      if (view.flaggedMain) group.flaggedMain = true;
    }
  }
  return [...groups.values()];
}

function pickMainEvent(groups) {
  const eligible = groups.filter((g) => !SATELLITE.test(g.name));
  const tiers = [
    eligible.filter((g) => g.flaggedMain || MAIN_EVENT.test(g.name)),
    eligible.filter((g) => CHAMPIONSHIP.test(g.name) && !HIGH_ROLLER.test(g.name)),
  ];
  for (const tier of tiers) {
    const withBuyin = tier.filter((g) => g.buyin);
    if (!withBuyin.length) continue;
    return withBuyin.sort((a, b) => ((b.guarantee ?? 0) - (a.guarantee ?? 0)) || (b.buyin - a.buyin))[0];
  }
  return null;
}

export function seriesHeadlineFigures(series) {
  const groups = eventGroups(series?.events);
  const main = pickMainEvent(groups);
  const parentBuyin = positive(series?.main_event_buyin ?? series?.mainEventBuyin);
  const parentMainGtd = positive(series?.main_event_guaranteed ?? series?.mainEventGuaranteed);
  const parentTotal = positive(series?.total_guaranteed ?? series?.totalGuaranteed);
  const eventTotal = groups.reduce((sum, g) => sum + (g.guarantee ?? 0), 0) || null;
  const buyins = groups.map((g) => g.buyin).filter(Boolean);

  return {
    mainEventBuyin: parentBuyin ?? main?.buyin ?? null,
    mainEventGuaranteed: parentMainGtd ?? (parentBuyin ? null : main?.guarantee ?? null),
    mainEventName: parentBuyin ? null : main?.name ?? null,
    totalGuaranteed: parentTotal ?? parentMainGtd ?? eventTotal,
    eventGuaranteed: eventTotal,
    buyinMin: buyins.length ? Math.min(...buyins) : null,
    buyinMax: buyins.length ? Math.max(...buyins) : null,
    source: parentBuyin || parentTotal || parentMainGtd ? 'series' : (groups.length ? 'events' : null),
  };
}
