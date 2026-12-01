/**
 * WHAT A VENUE CHECK-IN LEADERBOARD MAY SAY ABOUT A PERSON (2026-11-30).
 *
 * The ranking (how many check-ins the top visitors of a room have) is public.
 * Who those visitors are is presence data: it tells a stranger who is at a
 * given poker room, and how often. "Who's here" (pages/api/poker/checkins/
 * whos-here.js) names only the caller and the caller's accepted friends, and
 * shows everyone else as a headcount. The leaderboard follows the same rule:
 *
 *   - no entry ever carries a user_id, for anybody;
 *   - the caller and their accepted friends are named with their public
 *     display name (never the owner-only legal name), username and avatar;
 *   - everyone else is "Player", with no username and no avatar.
 *
 * `full_name` and `user_name` are kept for the venue page that renders this
 * list; both carry only the public label.
 *
 * Pure: no imports.
 */

export const ANONYMOUS_LEADER_LABEL = 'Player';

/**
 * @param leaders   [{ user_id, user_name, count }] sorted by count
 * @param visibleIds Set of user ids the caller may see named
 * @param viewerId  the caller's id (or null)
 * @param profiles  { [user_id]: { username, display_name, avatar_url } }
 */
export function publicLeaderboardEntries(leaders = [], { visibleIds = new Set(), viewerId = null, profiles = {} } = {}) {
  return (Array.isArray(leaders) ? leaders : []).map((leader, index) => {
    const named = Boolean(leader?.user_id) && visibleIds.has(leader.user_id);
    const profile = named ? profiles[leader.user_id] : null;
    const label = named
      ? (profile?.display_name || profile?.username || leader.user_name || ANONYMOUS_LEADER_LABEL)
      : ANONYMOUS_LEADER_LABEL;
    return {
      rank: index + 1,
      count: Number(leader?.count) || 0,
      full_name: label,
      user_name: label,
      username: named ? (profile?.username || null) : null,
      avatar_url: named ? (profile?.avatar_url || null) : null,
      is_you: Boolean(viewerId) && leader?.user_id === viewerId,
      is_named: named,
    };
  });
}
