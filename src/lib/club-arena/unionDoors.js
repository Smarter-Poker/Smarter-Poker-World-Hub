/**
 * A CLUB ENTERS AND LEAVES A UNION THROUGH THE DATABASE'S OWN DOORS (2027-01-02).
 *
 * The routes used to write union_clubs, clubs and the request row themselves, one
 * call at a time. An approved leave took a club out in the middle of a raked week,
 * which stopped the whole union's Monday payout, and a failure half way left a club
 * half in a union. Club Arena migration 20270102063118 does each move in one
 * transaction and answers in the words a person should read. No route writes
 * union_clubs again: __tests__/a-club-moves-through-the-union-doors.law.test.mjs.
 */

/** Words for a refusal the database put into words itself, or null when it allowed the move. */
export function refusedMove(data) {
  if (data?.success === true) return null;
  const words = typeof data?.message === 'string' ? data.message.trim() : '';
  return {
    success: false,
    code: data?.error || 'refused',
    error: words || 'The Union Refused This. Nothing Was Changed.',
    ...(Array.isArray(data?.steps) && data.steps.length ? { steps: data.steps } : {}),
  };
}

/**
 * Runs one door. Answers the request itself when the move did not happen, and then returns null;
 * returns the database's answer when it did. Nothing is half done: either answer leaves the club whole.
 */
export async function runUnionDoor(db, res, name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error || !data || typeof data.success !== 'boolean') {
    console.error(`[union-doors] ${name} did not answer:`, error || data);
    res.status(500).json({ success: false, error: 'That Could Not Be Done Right Now. Nothing Was Changed. Please Try Again.' });
    return null;
  }
  const refused = refusedMove(data);
  if (refused) {
    const missing = ['request_not_found', 'application_not_found', 'club_not_found', 'club_not_in_union'];
    res.status(missing.includes(refused.code) ? 404 : 409).json(refused);
    return null;
  }
  return data;
}

/** True when a write was refused because the club already has one open request of that kind. */
export const alreadyOpen = (error) => error?.code === '23505';
