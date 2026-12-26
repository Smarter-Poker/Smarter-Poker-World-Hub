import { CURRENT_MEMBER } from '../clubMembership.mjs';

async function any(query) {
  const { data, error } = await query.limit(1);
  // "Could not tell" is not "no": the caller decides what a failed read means.
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

/** Who may read a page that is not public: its owner, a current member of the
 *  club it is linked to, and the staff of the venue it is linked to. One yes is
 *  enough, whatever else could not be read; it throws only when nothing said yes
 *  and something could not say. */
export async function maySeePrivatePage(db, viewerId, page) {
  if (!viewerId || !page) return false;
  if (page.owner_id && page.owner_id === viewerId) return true;
  const asked = [];
  if (page.linked_entity_type === 'club' && page.linked_entity_id) {
    asked.push(any(db.from('club_members').select('club_id').eq('club_id', page.linked_entity_id).eq('user_id', viewerId)
      // in-list: bounded, two words
      .in('status', CURRENT_MEMBER)));
  }
  // Both staff tables hold a venue by its whole number; anything else is no venue of theirs.
  const venue = String(page.linked_venue_id ?? '').trim();
  if (/^[0-9]{1,9}$/.test(venue)) {
    asked.push(
      any(db.from('venue_managers').select('id').eq('venue_id', Number(venue)).eq('user_id', viewerId).eq('is_active', true)),
      any(db.from('commander_staff').select('id').eq('venue_id', Number(venue)).eq('is_active', true)
        .or(`user_id.eq.${viewerId},linked_user_id.eq.${viewerId}`)),
    );
  }
  const answers = await Promise.allSettled(asked);
  if (answers.some(answer => answer.status === 'fulfilled' && answer.value)) return true;
  const unread = answers.find(answer => answer.status === 'rejected');
  if (unread) throw unread.reason;
  return false;
}
