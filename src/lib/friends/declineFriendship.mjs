/**
 * Decline a friend request. The database removes the request and leaves the person
 * who asked following you, in one transaction (decline_friendship, 2026-12-26). A
 * browser may not write that follow itself, which is why it never used to happen.
 * A request that is already gone is declined, not an error. Throws on a refusal.
 */
export async function declineFriendship(client, { friendshipId, requesterId, userId }) {
    let id = friendshipId;
    if (!id) {
        const { data, error } = await client.from('friendships').select('id')
            .eq('user_id', requesterId).eq('friend_id', userId).eq('status', 'pending').maybeSingle();
        if (error) throw error;
        if (!data) return { followed: false };
        id = data.id;
    }
    const { data, error } = await client.rpc('decline_friendship', { p_friendship_id: id });
    if (error) throw error;
    return { followed: data?.success === true };
}
