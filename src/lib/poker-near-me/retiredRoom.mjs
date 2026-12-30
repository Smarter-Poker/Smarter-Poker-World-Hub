/**
 * Does this exact address belong to a room that left the directory?
 * A retired address must never be matched by name to a different room: the
 * closed Legends Poker Room (Houston) opened Legends Casino (Washington) until
 * 2026-12-30. Returns null when the address was never ours.
 */
export async function findRetiredRoom(db, slugs) {
  const { data, error } = await db.from('poker_venues')
    .select('id, canonical_venue_id')
    // in-list: bounded max 4 spellings of one address, from the caller
    .in('slug', slugs)
    .eq('is_suppressed', true)
    .limit(1);
  if (error || !Array.isArray(data) || !data[0]) return null;
  return { id: data[0].id, keptAs: data[0].canonical_venue_id || null };
}
