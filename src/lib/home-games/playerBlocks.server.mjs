// A block applies to Home Games too (2026-12-30).
//
// A block hides messages, calls, friend requests and follows between two players,
// but Home Games never read it: a player could still be shown the listing of a
// host who blocked them, and follow, vouch for or ask for a seat at it. Every
// Home Games reader and writer asks here.
//
//   - either direction counts: it does not matter who blocked whom;
//   - an unreadable block list THROWS. Unknown is not "not blocked", so a write
//     is refused and a listing request fails rather than showing the host;
//   - no answer ever says a block exists or who made it.

const BATCH = 100;
const batches = (ids) => Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH));

/** The signed-in viewer of an optional-auth request, or null for a guest or an expired session. */
export async function optionalViewerId(req, db) {
  const header = req?.headers?.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (data?.user?.id) return data.user.id;
  if (error && !(error.status >= 400 && error.status < 500)) throw error;
  return null;
}

/** Which of `otherIds` have blocked the viewer or been blocked by them. */
export async function blockedCounterparts(db, viewerId, otherIds) {
  const blocked = new Set();
  const ids = [...new Set((otherIds || []).filter(Boolean).map(String))].filter((id) => id !== String(viewerId));
  if (!viewerId) return blocked;
  for (const batch of batches(ids)) {
    // in-list: at most 100 account ids per request
    const [byViewer, byOthers] = await Promise.all([
      db.from('blocked_users').select('blocked_id').eq('blocker_id', viewerId).in('blocked_id', batch),
      db.from('blocked_users').select('blocker_id').eq('blocked_id', viewerId).in('blocker_id', batch),
    ]);
    for (const [answer, column] of [[byViewer, 'blocked_id'], [byOthers, 'blocker_id']]) {
      if (answer.error || !Array.isArray(answer.data)) throw answer.error || new Error('Player Blocks Unavailable');
      for (const row of answer.data) blocked.add(String(row[column]));
    }
  }
  return blocked;
}

/** Public listing rows without the ones hosted by somebody on either side of a block. */
export async function withoutBlockedHosts(db, viewerId, groups) {
  if (!viewerId || !groups?.length) return groups;
  const blocked = await blockedCounterparts(db, viewerId, groups.map((group) => group.host?.id));
  return blocked.size ? groups.filter((group) => !blocked.has(String(group.host?.id))) : groups;
}

/** True when the player and any of the hosts are blocked either way. The rule itself is the database's. */
export async function playersBlocked(db, userId, hostIds) {
  if (!userId) throw new Error('Player Blocks Unavailable');
  for (const hostId of new Set((hostIds || []).filter(Boolean).map(String))) {
    if (hostId === String(userId)) continue;
    const { data, error } = await db.rpc('fn_players_are_blocked', { p_a: userId, p_b: hostId });
    if (error || typeof data !== 'boolean') throw error || new Error('Player Blocks Unavailable');
    if (data) return true;
  }
  return false;
}
