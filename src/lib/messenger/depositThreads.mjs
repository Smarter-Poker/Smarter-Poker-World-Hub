import { isPersonalDirect } from './peopleSearch.mjs';

// Only the signed-in recipient's database receipts can identify a request.
// A message body, editable media metadata or a link cannot grant access.
const uuid = value => typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export function depositThreads(rows, actorId, blocked = []) {
    const hidden = new Set(blocked);
    const byThread = new Map();
    const byMessage = new Map();
    for (const row of Array.isArray(rows) ? rows : []) {
        if (!row || row.recipient_id !== actorId || row.player_id === actorId || hidden.has(row.player_id)
            || ![actorId, row.request_id, row.conversation_id, row.message_id, row.club_id, row.player_id].every(uuid)) continue;
        byMessage.set(row.message_id, row);
        const previous = byThread.get(row.conversation_id);
        if (!previous || (row.unread && !previous.unread)) byThread.set(row.conversation_id, row);
    }
    return { byMessage, byThread };
}

export function threadReceipt(index, conversation, message) {
    if (!isPersonalDirect(conversation)
        || message?.is_deleted || message?.is_unsent || message?.is_edited) return null;
    const row = message ? index.byMessage.get(message.id) : index.byThread.get(conversation.id);
    if (!row || row.conversation_id !== conversation.id || row.player_id !== conversation.otherUser?.id) return null;
    if (message && (message.sender_id !== row.player_id || message.conversation_id !== conversation.id)) return null;
    return row;
}

export function filteredDeposits(index, pins, query, unreadOnly) {
    const needle = String(query || '').trim().replace(/^[@#]/, '').toLowerCase();
    const pinned = new Set(pins);
    return [...index.byThread.values()].filter(row => (!unreadOnly || row.unread)
        && (!needle || [row.username, row.player_number, row.display_name].some(v => String(v || '').toLowerCase().includes(needle))))
        .sort((a,b) => Number(Boolean(b.unread)) - Number(Boolean(a.unread))
            || Number(pinned.has(b.conversation_id)) - Number(pinned.has(a.conversation_id)));
}
