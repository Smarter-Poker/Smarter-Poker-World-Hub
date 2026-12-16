// The periods keep camera sessions outside the call-token room alphabet
// and the UUIDs used by /api/live/token and /api/live/preview-token.
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function roomScope({ group, venue }) {
  if (typeof group === 'string' && uuid.test(group) && venue === undefined)
    return { kind: 'group', id: group.toLowerCase() };
  if (typeof venue === 'string' && /^[1-9]\d{0,11}$/.test(venue) && group === undefined)
    return { kind: 'venue', id: venue };
  return null;
}

async function row(query) {
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

export async function roomAccess(db, { kind, id }, userId) {
  if (kind === 'group') {
    const group = await row(db.from('commander_home_groups').select('owner_id,name')
      .eq('id', id).eq('is_active', true));
    if (!group) return null;
    const host = group.owner_id === userId;
    if (!host) {
      const member = await row(db.from('commander_home_members').select('user_id,banned_at')
        .eq('user_id', userId).eq('group_id', id).eq('status', 'approved'));
      if (!member || member.banned_at) return null;
    }
    return { host, title: group.name, audience: 'Approved members only' };
  }
  if (kind !== 'venue') return null;
  const venue = await row(db.from('poker_venues').select('name,commander_tier,is_active,venue_type,home_group_id')
    .eq('id', id).eq('commander_enabled', true));
  // Some linked Home Game venues also carry a commercial plan.
  if (!venue?.is_active || venue.home_group_id !== null || ['home_group', 'home_game'].includes(venue.venue_type)
      || !['club', 'charity', 'casino'].includes(venue.commander_tier)) return null;
  const staff = await row(db.from('commander_staff').select('id')
    .eq('venue_id', id).eq('is_active', true).in('role', ['owner', 'manager', 'admin'])
    .or(`user_id.eq.${userId},linked_user_id.eq.${userId}`).limit(1));
  return { host: Boolean(staff), title: venue.name, audience: 'Anyone signed in to Smarter.Poker with this link' };
}

export function eligibleVenueMember(member, now = Date.now()) {
  if (!member?.membership_active || member.membership_status !== 'active') return false;
  // Prefer the exact expiry when provided. Legacy memberships also use
  // a date-only expiry, valid through that day.
  const ends = member.membership_expires_at || member.membership_expires;
  if (!ends) return true;
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(ends) ? ends + 'T23:59:59.999Z' : ends) > now;
}

export function roomGrant(name, publish) {
  return { room: name, roomJoin: true, roomAdmin: false, roomList: false, roomCreate: false,
    canPublish: publish, canPublishData: false, canSubscribe: !publish };
}

export function cameraPrefix(scope) {
  return `camera.${scope.kind}.${scope.id}.`;
}

export async function activeCamera(service, scope, { publishing = false } = {}) {
  const prefix = cameraPrefix(scope);
  const rooms = (await service.listRooms()).filter(({ name }) => {
    if (!name.startsWith(prefix)) return false;
    const suffix = name.slice(prefix.length);
    return uuid.test(suffix) || (scope.kind === 'venue' && suffix.startsWith('members.') && uuid.test(suffix.slice(8)));
  });
  for (const room of rooms) {
    const people = await service.listParticipants(room.name);
    // A publisher occupies the room before its track becomes discoverable.
    // Only viewers require a confirmed, unmuted video track.
    if (people.some(p => p.identity === 'camera' &&
      (publishing || p.tracks.some(t => t.type === 1 && !t.muted)))) return room.name;
  }
  return null;
}
