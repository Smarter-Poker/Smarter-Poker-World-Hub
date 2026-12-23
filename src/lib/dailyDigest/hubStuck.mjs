/**
 * Where Players Got Stuck: the World Hub's week, in Monday's digest only.
 *
 * The five biggest totals from hub_navigation_daily for the seven Central days
 * ending on the digest's day (a Sunday), and the notes players chose to send.
 * A card, never a Needs Your Attention item: it says what to improve next.
 */
import { PLAYERS_ONLY_SINCE, navigationReport } from '../admin/hubNavigation.mjs';

const int = value => Math.round(Number(value) || 0).toLocaleString('en-US');

export function isHubStuckDay(day) {
  return /^\d{4}-\d\d-\d\d$/.test(String(day)) && new Date(day + 'T12:00:00Z').getUTCDay() === 0;
}

export async function loadHubStuck(sb, day) {
  if (!isHubStuckDay(day)) return null;
  try {
    const week = new Date(Date.parse(day + 'T00:00:00Z') - 6 * 86_400_000).toISOString().slice(0, 10);
    const since = week > PLAYERS_ONLY_SINCE ? week : PLAYERS_ONLY_SINCE;
    const [counts, notes] = await Promise.all([
      sb.from('hub_navigation_daily').select('kind,target,source,total').in('kind', ['none', 'trouble', 'explain', 'tour'])
        .gte('day', since).lte('day', day).order('total', { ascending: false }).limit(1000),
      sb.from('hub_looking_for').select('words').gte('day', since).lte('day', day).order('id', { ascending: false }).limit(5),
    ]);
    const error = counts.error || notes.error;
    if (error) return { error: error.message };
    const report = navigationReport(counts.data || []);
    const stuck = [
      ...report.trouble.map(row => ({ what: row.name, count: row.count, how: 'Players Who Said So' })),
      { what: 'Searches That Found Nothing', count: report.missed, how: 'Words Are Not Kept Unless A Player Sends Them' },
      ...report.explained.map(row => ({ what: 'What Is ' + row.name + '?', count: row.count, how: "Asked With What's This?" })),
      ...report.tour.left.map(row => ({ what: 'Left The First Tour At ' + row.name, count: row.count, how: `${int(report.tour.finished)} Players Finished It` })),
    ].filter(row => row.count > 0).sort((a, b) => b.count - a.count).slice(0, 5);
    return { since, stuck, notes: (notes.data || []).map(row => row.words) };
  } catch (error) { return { error: String(error?.message || error) }; }
}

/** [label, value, detail, red] rows; none on any other day of the week. */
export function hubStuckRows(digest) {
  const week = digest?.hub_stuck;
  if (!week) return [];
  if (week.error) return [['World Hub Week', 'Unavailable', String(week.error).slice(0, 160), true]];
  const rows = week.stuck.map(row => [row.what, int(row.count), row.how, false]);
  if (!rows.length) rows.push(['Nothing Reported', '0', 'No Player Asked For Help Or Searched Without A Result', false]);
  if (week.notes.length) rows.push(['Looking For', int(week.notes.length), week.notes.join(' · '), false]);
  return rows;
}
