/**
 * Pure normalization helpers for Waitlist Squads (/hub/commander/squads/*).
 *
 * Bridges response shapes across Commander's squad endpoints:
 *   - GET /api/commander/squads/my -> `{ data: { squads, completed, invitations } }`
 *     (where rows carry `squad_status` / `status` / `group_status`, `venue.name` / `venue_name`,
 *      `members` / `commander_waitlist_group_members`)
 *   - GET /api/commander/squads/:id -> `{ data: { squad } }` or `{ squad }`
 *     (where members carry `member_status` = 'active'|'invited'|'declined' OR `status` = 'confirmed'|'pending')
 *   - GET/POST /api/commander/squads/join/:code -> `{ data: { squad } }` / `{ data: { squad_id } }`
 */

export function normalizeSquadMemberStatus(member) {
  if (!member || typeof member !== 'object') return 'pending';
  const raw = String(member.status || member.member_status || '').trim().toLowerCase();
  if (raw === 'confirmed' || raw === 'active') return 'confirmed';
  if (raw === 'declined' || raw === 'removed' || raw === 'left') return 'declined';
  if (raw === 'invited' || raw === 'pending') return 'pending';
  if (member.is_leader) return 'confirmed';
  return 'confirmed';
}

export function normalizeSquadRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = String(raw.group_status || raw.status || raw.squad_status || 'forming')
    .trim()
    .toLowerCase();
  const rawMembers = Array.isArray(raw.commander_waitlist_group_members)
    ? raw.commander_waitlist_group_members
    : Array.isArray(raw.members)
      ? raw.members
      : [];
  const members = rawMembers.map((m) => ({
    ...m,
    status: normalizeSquadMemberStatus(m),
    is_leader: Boolean(m.is_leader || (raw.leader_id && String(m.player_id) === String(raw.leader_id))),
  }));
  const venueObj = raw.poker_venues || raw.venue || null;
  const venueName = raw.venue_name || venueObj?.name || null;

  return {
    ...raw,
    status,
    group_status: status,
    venue_name: venueName,
    poker_venues: venueObj || (venueName ? { id: raw.venue_id ?? null, name: venueName } : null),
    members,
    commander_waitlist_group_members: members,
    member_count: Number.isFinite(Number(raw.member_count)) ? Number(raw.member_count) : members.length,
  };
}

export function extractSquadFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const candidate = payload.data?.squad || payload.data?.group || payload.squad || payload.group || null;
  return normalizeSquadRecord(candidate);
}

export function extractMySquadsPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { squads: [], invitations: [] };
  }
  const container = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const primary = Array.isArray(container.squads)
    ? container.squads
    : Array.isArray(container.groups)
      ? container.groups
      : [];
  const completed = Array.isArray(container.completed) ? container.completed : [];

  const seen = new Set();
  const merged = [];
  for (const item of [...primary, ...completed]) {
    const normalized = normalizeSquadRecord(item);
    if (!normalized || !normalized.id) continue;
    const key = String(normalized.id);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(normalized);
  }

  const invitations = Array.isArray(container.invitations) ? container.invitations : [];
  return { squads: merged, invitations };
}
