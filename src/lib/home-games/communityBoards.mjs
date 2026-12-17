// Community page boards: season leaderboard, season calendar and the
// shareable recap card text. Pure, so what can appear on a shared image is
// pinned by tests: hg_game_desk only scores players who opted into standings
// (hg_badges.listed), and the card carries exactly the server's 'card' fields.

export function leaderboard(people, season) {
  const rows = (Array.isArray(people) ? people : [])
    .filter((p) => p && p.score != null && Number.isFinite(Number(p.score)))
    .map((p) => ({ name: p.person || 'Player', score: Number(p.score) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0, last = null;
  return rows.map((r, i) => {
    if (r.score !== last) { rank = i + 1; last = r.score; }
    return { ...r, rank, qualified: !!season && Number.isFinite(Number(season.qualify)) && r.score >= Number(season.qualify) };
  });
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function seasonCalendar(games, season) {
  if (!season?.first_day || !season?.last_day) return [];
  const inSeason = (Array.isArray(games) ? games : [])
    .filter((g) => g?.scheduled_date && g.scheduled_date >= season.first_day && g.scheduled_date <= season.last_day
      && g.status !== 'cancelled')
    .sort((a, b) => (a.scheduled_date + (a.start_time || '')).localeCompare(b.scheduled_date + (b.start_time || '')));
  const months = [];
  for (const g of inSeason) {
    const [y, m] = g.scheduled_date.split('-').map(Number);
    const label = MONTHS[m - 1] + ' ' + y;
    let bucket = months.find((x) => x.label === label);
    if (!bucket) { bucket = { label, games: [] }; months.push(bucket); }
    bucket.games.push({ id: g.id, title: g.title || 'Poker Night', date: g.scheduled_date, time: g.start_time ? String(g.start_time).slice(0, 5) : '', zone: g.timezone || '' });
  }
  return months;
}

const plural = (n, one, many) => n + ' ' + (Number(n) === 1 ? one : many);

/** The only text a recap card may draw. Nothing outside the server card. */
export function recapCardLines(card) {
  if (!card) return null;
  const lines = [String(card.group || 'Home Game'), (card.title ? card.title + ' · ' : '') + String(card.date || '')];
  const stats = [plural(Number(card.players) || 0, 'Player', 'Players'), plural(Number(card.tables) || 0, 'Table', 'Tables')];
  if (card.hours != null && Number(card.hours) > 0) stats.push(plural(Number(card.hours), 'Hour', 'Hours'));
  lines.push(stats.join(' · '));
  if (card.champion) lines.push('Champion · ' + card.champion);
  lines.push('Smarter.Poker Home Games');
  return lines;
}

export function recapFileName(card) {
  const slug = String(card?.group || 'home-game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'home-game';
  return slug + '-recap-' + String(card?.date || '').replace(/[^0-9-]/g, '') + '.png';
}
