// Reads that cover more than the one displayed conversation: the
// one-row-per-issuer invoice inbox (pages/api/messenger/mark-read.js) and Mark
// All Read (pages/api/messenger/mark-all-read.js). Owner, 2026-12-05: "message
// notifications need to disappear after you read them, even if they are
// invoice notifications. or add a mark as read button."
import { authorizeMessengerConversation } from './messengerWorkspace.mjs';

/** Most sibling threads one issuer row can carry (one per club the reader runs). */
const MAX_ISSUER_SIBLINGS = 50;
/** Most conversations one Mark All Read may touch in a request. */
export const MAX_MARK_ALL = 500;

/**
 * Read each conversation through its own newest live message. Every one
 * passes the same participant and visibility checks a single read does, and
 * the read RPC itself refuses a non-participant. A conversation that cannot be
 * authorized or read is skipped and counted as failed.
 */
export async function markConversationsReadToNewest(db, userId, conversationIds, { authorize = authorizeMessengerConversation } = {}) {
    let marked = 0;
    let failed = 0;
    for (const id of [...new Set(conversationIds || [])].slice(0, MAX_MARK_ALL)) {
        if (!id) continue;
        try {
            await authorize(db, userId, id);
            const { data: newest, error: newestError } = await db.from('social_messages')
                .select('id').eq('conversation_id', id).not('is_deleted', 'is', true)
                .order('created_at', { ascending: false }).limit(1).maybeSingle();
            if (newestError) { failed += 1; continue; }
            if (!newest?.id) continue;
            const { data: receipt, error } = await db.rpc('fn_mark_messages_read_through', {
                p_conversation_id: id, p_user_id: userId, p_through_message_id: newest.id,
            });
            if (!error && receipt?.success === true) marked += 1;
            else failed += 1;
        } catch {
            failed += 1;
        }
    }
    return { marked, failed };
}

/**
 * Mark read every other private accounting thread the same issuer sent this
 * reader (the threads collapseIssuerThreads folds into the one row the reader
 * opened). Only a thread the reader RECEIVED folds, so only those are read.
 */
export async function markIssuerSiblingThreads(db, userId, conversationId, { authorize = authorizeMessengerConversation } = {}) {
    const { data: primary, error: primaryError } = await db.from('accounting_conversations')
        .select('conversation_id,issuer_type,issuer_id,recipient_id')
        .eq('conversation_id', conversationId).limit(1).maybeSingle();
    if (primaryError || !primary || primary.recipient_id !== userId || !primary.issuer_id) return 0;
    const { data: siblings, error: siblingError } = await db.from('accounting_conversations')
        .select('conversation_id')
        .eq('issuer_type', primary.issuer_type)
        .eq('issuer_id', primary.issuer_id)
        .eq('recipient_id', userId)
        .neq('conversation_id', conversationId)
        .limit(MAX_ISSUER_SIBLINGS);
    if (siblingError || !Array.isArray(siblings)) return 0;
    const { marked } = await markConversationsReadToNewest(db, userId, siblings.map(s => s?.conversation_id), { authorize });
    return marked;
}
