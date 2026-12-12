/**
 * POST /api/messenger/attachment-url  { url }
 *
 * A SHORT-LIVED LINK TO A PRE-2026-12-11 MESSENGER ATTACHMENT, FOR A
 * PARTICIPANT ONLY (2026-12-11, security lane X3).
 *
 * Until 2026-12-11 the main Messenger uploaded attachments into the PUBLIC
 * social-media bucket under messages/<uid>/ and stored the public URL in the
 * message. New attachments are private (messenger_media, participant policy).
 * The old objects are not moved or deleted (owner rule: existing files are
 * never deleted), so the app stops showing their permanent public address:
 * every reader asks here instead, and is answered only when it takes part in
 * a conversation that holds a message naming that object, and that it may
 * open (authorizeMessengerConversation, the same boundary as reading it).
 *
 * Answer: { success, signedUrl, expiresIn } (five minutes), or 400/401/403/404.
 * Nothing about the object is returned to anyone else.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizeMessengerConversation } from '../../../src/lib/messengerWorkspace.mjs';
import {
    MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS,
    legacyMessageAttachmentPathFrom,
} from '../../../src/lib/messenger/privateMessengerMedia.mjs';

const LEGACY_BUCKET = 'social-media';
const CONVERSATION_CHUNK = 200;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

const likeLiteral = value => String(value).replace(/[\\%_]/g, ch => `\\${ch}`);

/** The conversation (one the caller takes part in) holding a message that names this object, or null. */
export async function findParticipantConversationFor(db, userId, objectPath) {
    const { data: rows, error } = await db
        .from('social_conversation_participants')
        .select('conversation_id')
        .eq('user_id', userId)
        .limit(5000);
    if (error) throw Object.assign(new Error('participant lookup failed'), { status: 503 });
    const ids = [...new Set((rows || []).map(r => r.conversation_id).filter(Boolean))];
    for (let i = 0; i < ids.length; i += CONVERSATION_CHUNK) {
        const chunk = ids.slice(i, i + CONVERSATION_CHUNK);
        const { data: hit, error: hitError } = await db
            .from('social_messages')
            .select('conversation_id')
            .in('conversation_id', chunk)
            .ilike('content', `%${likeLiteral(objectPath)}%`)
            .limit(1);
        if (hitError) throw Object.assign(new Error('message lookup failed'), { status: 503 });
        if (Array.isArray(hit) && hit[0]?.conversation_id) return hit[0].conversation_id;
    }
    return null;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return res.status(405).json({ success: false, error: 'Method Not Allowed' });
        }
        if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

        const db = getSupabase();
        const { user, error: authError } = await getServerUserWithFallback(req, db);
        if (authError || !user?.id) return res.status(401).json({ success: false, error: 'Sign In Required' });

        const objectPath = legacyMessageAttachmentPathFrom(req.body?.url);
        if (!objectPath) return res.status(400).json({ success: false, error: 'Not A Messenger Attachment' });

        let conversationId;
        try {
            conversationId = await findParticipantConversationFor(db, user.id, objectPath);
        } catch (lookupError) {
            return res.status(lookupError.status || 503).json({ success: false, error: 'Could Not Check The Conversation' });
        }
        if (!conversationId) return res.status(404).json({ success: false, error: 'Attachment Not Found' });

        try {
            await authorizeMessengerConversation(db, user.id, conversationId);
        } catch (_denied) {
            return res.status(403).json({ success: false, error: 'Not Allowed' });
        }

        const { data, error } = await db.storage
            .from(LEGACY_BUCKET)
            .createSignedUrl(objectPath, MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS);
        if (error || !data?.signedUrl) return res.status(404).json({ success: false, error: 'Attachment Not Found' });

        return res.status(200).json({
            success: true,
            signedUrl: data.signedUrl,
            expiresIn: MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS,
        });
    } catch (err) {
        try { reportApiError(err, req); } catch (_reportError) { /* logging must not mask the answer */ }
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal Server Error' });
        return undefined;
    }
}
