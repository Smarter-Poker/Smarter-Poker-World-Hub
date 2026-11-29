/**
 * Friend normalization and null-safe search for the Commander Squad Builder.
 *
 * GET /api/friends (action=list) returns profile rows shaped as
 * { id, display_name, username, avatar_url, is_vip } with NO `name` field.
 * pages/hub/commander/squads/create.js previously called f.name.toLowerCase()
 * directly on those rows, throwing TypeError on the first render for every
 * player with at least one friend (alert 450503, 2026-11-28/29).
 */

function asText(value) {
  return typeof value === 'string' ? value : '';
}

export function normalizeFriend(row) {
  if (!row || typeof row !== 'object') return null;
  if (row.id === undefined || row.id === null || row.id === '') return null;

  const displayName = asText(row.display_name).trim();
  const explicitName = asText(row.name).trim();
  const fullName = asText(row.full_name).trim();
  const username = asText(row.username).trim();
  const name = displayName || explicitName || fullName || username || 'Player';

  return {
    ...row,
    id: row.id,
    name,
    display_name: displayName || name,
    username,
  };
}

export function normalizeFriends(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map(normalizeFriend).filter(Boolean);
}

export function filterFriends(friends, query) {
  const list = Array.isArray(friends) ? friends : [];
  const q = asText(query).trim().toLowerCase();
  if (!q) return list;
  return list.filter(
    (f) =>
      asText(f?.name).toLowerCase().includes(q) ||
      asText(f?.display_name).toLowerCase().includes(q) ||
      asText(f?.username).toLowerCase().includes(q)
  );
}
