import { CURRENT_MEMBER } from '../clubMembership.mjs';

async function any(query) {
  const { data, error } = await query.limit(1);
  // "Could not tell" is not "no": the caller decides what a failed read means.
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

/** Who may read a page that is not public: its owner, a current member of the
 *  club it is linked to, and the staff of the venue it is linked to. */
export async function maySeePrivatePage(db, viewerId, page) {
  if (!viewerId || !page) return false;
  if (page.owner_id && page.owner_id === viewerId) return true;
  if (page.linked_entity_type === 'club' && page.linked_entity_id
    && await any(db.from('club_members').select('club_id').eq('club_id', page.linked_entity_id).eq('user_id', viewerId)
      // in-list: bounded, two words
      .in('status', CURRENT_MEMBER))) return true;
  const venue = String(page.linked_venue_id ?? '').trim();
  if (!/^[0-9]{1,12}$|^[0-9a-f-]{36}$/i.test(venue)) return false;
  if (/^[0-9]+$/.test(venue)
    && await any(db.from('venue_managers').select('id').eq('venue_id', Number(venue)).eq('user_id', viewerId).eq('is_active', true))) return true;
  return any(db.from('commander_staff').select('id').eq('venue_id', venue).eq('is_active', true)
    .or(`user_id.eq.${viewerId},linked_user_id.eq.${viewerId}`));
}
