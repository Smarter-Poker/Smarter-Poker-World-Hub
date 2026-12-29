import { RELIABILITY_PLATFORM_SENDER_ID } from '../messenger/reliabilityIncident.mjs';

// The shared conversation preview predates account-only hides. Only the
// private page reader knows which official message this recipient can see.
export async function officialInboxPreview(db, userId, inbox) {
    const threads = new Map();
    for (const row of [...(inbox.conversations || []), inbox.conversation]) {
        if (!row?.id || row.is_group || row.isAccounting || row.otherUser?.id !== RELIABILITY_PLATFORM_SENDER_ID) continue;
        row.last_message_preview = null;
        if (!threads.has(row.id)) threads.set(row.id, []);
        threads.get(row.id).push(row);
    }
    for (const [id, rows] of threads) {
        try {
            const { data, error } = await db.rpc('fn_messenger_private_message_page', {
                p_user_id: userId, p_conversation_id: id, p_before: null, p_before_id: null, p_limit: 1,
            });
            const latest = data?.[0];
            if (error || latest?.conversation_id !== id || latest.is_deleted || typeof latest.content !== 'string') continue;
            for (const row of rows) row.last_message_preview = latest.content.slice(0, 200);
        } catch {
            // A failed preview must not expose the shared text or block the inbox.
            console.warn('[Messenger] Official preview unavailable');
        }
    }
    return inbox;
}
