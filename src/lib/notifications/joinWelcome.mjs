// A welcome is still sent from Messenger by the operator. The selected
// suggestion keeps its notification UUID through edits and explicit retries.
// A different conversation or a cleared draft must not consume that UUID.
export function welcomeDraftKey(suggestion, conversation, actorId) {
    if (!suggestion?.noticeId || !actorId || !conversation?.id ||
        conversation.is_group || conversation.otherUser?.isGroupChat ||
        conversation.otherUser?.id !== suggestion.recipientId) return null;
    return [actorId, conversation.id, suggestion.noticeId].join(':');
}

export function canUseWelcome(row, actorId, recipientId, noticeId) {
    return Boolean(row && row.id === noticeId && row.user_id === actorId &&
        row.joinNotice?.playerId === recipientId && !row.joinNotice.requested &&
        row.joinNotice.state === 'active' && row.joinNotice.canWelcome === true &&
        row.joinNotice.welcomeLink && !row.joinNotice.welcomed);
}
