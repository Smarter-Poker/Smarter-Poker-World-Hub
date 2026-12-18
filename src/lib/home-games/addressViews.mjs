// Who has seen a game's address (2026-12-18). hg_address_view_log(p_game)
// returns, for the group's host and co-hosts, one row per viewer per day:
// { viewer, name, source, viewedAt }. This shapes it for the desk: the latest
// view per person first, with a count, so a host can answer "someone I did not
// approve showed up". `approvedIds` are the group's approved members; without
// it nobody is marked either way. Pinned by home-game-address-views.test.mjs
// and, against the real function, home-game-round3-postgres.test.mjs.
export function summarizeAddressViews(rows, approvedIds = null) {
  const people = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const at = Date.parse(row?.viewedAt);
    if (!row?.viewer || !Number.isFinite(at)) throw new Error('Unreadable Address Log');
    const prior = people.get(row.viewer);
    if (!prior) people.set(row.viewer, { key: row.viewer, name: row.name || 'Account Removed', last: at, views: 1, approved: approvedIds ? approvedIds.has(row.viewer) : null });
    else { prior.views += 1; prior.last = Math.max(prior.last, at); }
  }
  return [...people.values()].sort((a, b) => b.last - a.last);
}

export async function readAddressViews(db, { game, group }) {
  const log = await db.rpc('hg_address_view_log', { p_game: game });
  if (log.error) throw log.error;
  if (!Array.isArray(log.data)) throw new Error('Unreadable Address Log');
  const viewers = [...new Set(log.data.map((r) => r.viewer))];
  if (!viewers.length) return [];
  let approved = group ? new Set() : null;
  for (let i = 0; approved && i < viewers.length; i += 100) {
    const { data, error } = await db.from('commander_home_members').select('user_id').eq('group_id', group).eq('status', 'approved').in('user_id', viewers.slice(i, i + 100));
    if (error) approved = null; // unknown: mark nobody
    else data.forEach((m) => approved.add(m.user_id));
  }
  return summarizeAddressViews(log.data, approved);
}
