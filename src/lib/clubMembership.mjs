/** The two words this database uses for a member in good standing. Older members
 *  are stored as 'approved'; asking for 'active' alone leaves them out. */
export const CURRENT_MEMBER = ['active', 'approved'];

/** The same members with `last_active` from their real visits. The column of that
 *  name on club_members is stamped once, at the join, and never moves again. */
export async function withRealActivity(db, members) {
  const ids = members.map(member => member.user_id);
  const seen = new Map();
  for (let at = 0; at < ids.length; at += 200) {
    // in-list: bounded, 200 ids at a time
    const { data, error } = await db.from('profiles').select('id, last_seen, last_login').in('id', ids.slice(at, at + 200));
    // An unread visit is not an absence: say nothing instead of calling members gone.
    if (error) throw error;
    for (const { id, last_seen, last_login } of data ?? []) seen.set(id, [last_seen, last_login].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() ?? null);
  }
  return members.map(member => ({ ...member, last_active: seen.get(member.user_id) ?? null }));
}
