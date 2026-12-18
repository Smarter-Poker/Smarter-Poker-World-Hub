// Who has seen a game's address (2026-12-18). hg_address_view_log(p_game)
// returns, for the game's host only, one row per view. This shapes it for the
// desk: the latest view per person first, with a count, so a host can answer
// "someone I did not approve showed up". Pinned by __tests__/home-game-address-views.test.mjs.
export function summarizeAddressViews(rows) {
  const people = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const at = Date.parse(row?.viewed_at || row?.at || row?.created_at);
    if (!Number.isFinite(at)) continue;
    const key = row.viewer || row.user_id || row.viewer_id || row.name || row.display_name || 'unknown';
    const name = row.name || row.display_name || row.viewer_name || 'Unknown Viewer';
    const approved = row.approved ?? row.member ?? null;
    const prior = people.get(key);
    if (!prior) people.set(key, { key, name, last: at, views: 1, approved });
    else { prior.views += 1; prior.last = Math.max(prior.last, at); }
  }
  return [...people.values()].sort((a, b) => b.last - a.last);
}
