/**
 * Friend rows for the Commander squad builder.
 *
 * /api/friends returns profile rows shaped { id, display_name, username,
 * avatar_url, is_vip }. There is no `name` column: a player's legal name is
 * owner-only (profileColumns.js, 2026-09-30). /hub/commander/squads/create
 * read `f.name.toLowerCase()` on every render, so any signed-in player with at
 * least one friend crashed the page (client_crash_log, 66 rows from
 * 2026-11-28 to 2026-11-29; operational_alert_events 450503).
 *
 * normalizeFriend is the one place the page turns an API row into what it
 * renders, so every field it reads is a string whatever the API sends.
 */

function text(value) {
  return typeof value === 'string' ? value : '';
}

export function normalizeFriend(row) {
  if (!row || typeof row !== 'object' || row.id == null) return null;
  const username = text(row.username);
  const name = text(row.display_name) || text(row.name) || username || 'Player';
  return { ...row, id: row.id, name, username };
}

export function normalizeFriends(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map(normalizeFriend).filter(Boolean);
}

export function filterFriends(friends, query) {
  const list = Array.isArray(friends) ? friends : [];
  const q = text(query).trim().toLowerCase();
  if (!q) return list;
  return list.filter((f) =>
    text(f?.name).toLowerCase().includes(q) || text(f?.username).toLowerCase().includes(q)
  );
}
