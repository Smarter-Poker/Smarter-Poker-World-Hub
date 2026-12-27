import { gameStart, getLocalDateKey } from './playerSchedule.mjs';

export function offeredGames(group, event) {
  const tables = Array.isArray(group.settings?.tables) ? group.settings.tables : [];
  return [...new Set([group.default_game_type, event?.game_type, ...tables.map(t => t?.game_type)]
    .filter(value => typeof value === 'string' && /^[a-z0-9 /'-]{1,36}$/i.test(value))
    .map(value => value.toUpperCase().replace(/^NLHE?$/, 'NLH')))];
}

export function gameMatches(games, target) {
  const key = String(target).toUpperCase().replace(/^NLHE?$/, 'NLH');
  return games.some(game => game === key || (key === 'PLO' && game.startsWith('PLO')));
}

// A recurring plan has no event id. Only an upcoming, bookable occurrence
// can supply a dated card, including on the standalone and social surfaces.
export function tournamentCard(group, game, now = Date.now()) {
  if (!game?.id || game.format !== 'tournament' || String(game.group_id) !== String(group.id)
      || !['scheduled', 'confirmed'].includes(game.status)) return [];
  const zone = game.timezone || group.timezone;
  if (!zone || !(gameStart(game, zone) > now)) return [];
  const today = getLocalDateKey(zone, new Date(now));
  const days = (Date.parse(game.scheduled_date) - Date.parse(today)) / 86400000;
  return [{ id: game.id, tournament_name: game.title || 'Poker Tournament',
    start_time: game.start_time || '19:00', buy_in: game.buyin_min ?? null,
    scheduled_date: game.scheduled_date, timezone: zone,
    _is_today: days === 0, _days_away: days }];
}
