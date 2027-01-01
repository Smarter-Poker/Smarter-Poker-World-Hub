import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Message Host API - Send an initial outreach to a home game host
 * POST /api/home-games/message-host
 *
 * Body: { host_id, game_id, game_name, message }
 * Auth: Bearer token required
 *
 * Anti-spam: 1 initial outreach per host per user per 24h, measured on the
 * shared 1:1 DM thread (see the note at the check itself).
 * After first contact, users chat freely in Messenger.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { deliverCommittedMessagePushes } from '../../../src/lib/push/message-delivery';
import { playersBlocked } from '../../../src/lib/home-games/playerBlocks.server.mjs';
import { randomUUID } from 'node:crypto';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('home-games/message-host');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * Resolve the existing 1:1 DM thread shared by two users, if any.
 *
 * The previous implementation matched ANY conversation both users belong to.
 * If the pair also shared a club or event group chat, the private
 * "I want to join your home game" inquiry was posted into that group thread
 * where every other participant could read it. social_conversations marks 1:1
 * threads with is_group=false (there is no `type` column), so the candidate
 * set is verified against that before reuse.
 *
 * Returns the earliest-created matching DM (id as tie-break) so concurrent
 * callers deterministically converge on the same thread.
 */
const PARTICIPANT_PAGE_SIZE = 500;
const MAX_PARTICIPANT_SCAN_ROWS = 10_000;
const IN_CHUNK_SIZE = 200;

export async function fetchPagedConversationRows(
    buildQuery,
    { pageSize = PARTICIPANT_PAGE_SIZE, maxRows = MAX_PARTICIPANT_SCAN_ROWS } = {}
) {
    const rows = [];
    for (let offset = 0; offset < maxRows; offset += pageSize) {
        const baseQuery = buildQuery();
        const supportsRange = typeof baseQuery?.range === 'function';
        const pageQuery = supportsRange
            ? baseQuery.range(offset, offset + pageSize - 1)
            : typeof baseQuery?.limit === 'function'
                ? baseQuery.limit(pageSize)
                : baseQuery;
        const { data, error } = await pageQuery;
        if (error) return { data: null, error };
        const batch = Array.isArray(data) ? data : [];
        rows.push(...batch);
        if (!supportsRange || batch.length < pageSize) break;
    }
    return { data: rows.slice(0, maxRows), error: null };
}

export async function findSharedDmConversationId(userId, hostId, db = getSupabase()) {
    const { data: myConvos } = await fetchPagedConversationRows(() => {
        const q = db
            .from('social_conversation_participants')
            .select('conversation_id')
            .eq('user_id', userId);
        return typeof q?.order === 'function'
            ? q.order('conversation_id', { ascending: true })
            : q;
    });

    if (!myConvos || myConvos.length === 0) return null;

    const myConvoIds = Array.from(new Set(myConvos.map((c) => c.conversation_id).filter(Boolean)));
    if (myConvoIds.length === 0) return null;

    const hostMatches = [];
    for (let i = 0; i < myConvoIds.length; i += IN_CHUNK_SIZE) {
        const chunk = myConvoIds.slice(i, i + IN_CHUNK_SIZE);
        const { data: chunkRows } = await fetchPagedConversationRows(() =>
            db
                .from('social_conversation_participants')
                .select('conversation_id')
                .eq('user_id', hostId)
                .in('conversation_id', chunk)
        );
        if (Array.isArray(chunkRows) && chunkRows.length > 0) {
            hostMatches.push(...chunkRows);
        }
    }

    if (hostMatches.length === 0) return null;

    const sharedIds = Array.from(new Set(hostMatches.map((c) => c.conversation_id).filter(Boolean)));
    if (sharedIds.length === 0) return null;

    const candidateDms = [];
    for (let i = 0; i < sharedIds.length; i += IN_CHUNK_SIZE) {
        const chunk = sharedIds.slice(i, i + IN_CHUNK_SIZE);
        const { data: dmRows } = await db
            .from('social_conversations')
            .select('id, created_at')
            .in('id', chunk)
            .eq('is_group', false)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .limit(1);
        if (Array.isArray(dmRows) && dmRows.length > 0) {
            candidateDms.push(dmRows[0]);
        }
    }

    if (candidateDms.length === 0) return null;
    candidateDms.sort((a, b) => {
        const tsA = Date.parse(String(a?.created_at || '')) || 0;
        const tsB = Date.parse(String(b?.created_at || '')) || 0;
        if (tsA !== tsB) return tsA - tsB;
        return String(a?.id || '').localeCompare(String(b?.id || ''));
    });
    return candidateDms[0]?.id || null;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    try {
        if (!applyRateLimit(req, res, LIMITS.write)) return;

        if (req.method !== 'POST') {
            return res.status(405).json({ success: false, error: 'Method Not Allowed' });
        }

        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
            return res.status(500).json({ success: false, error: 'Service Key Not Configured' });
        }

        // Auth verification
        const token = req.headers.authorization?.replace('Bearer ', '');
        if (!token) return res.status(401).json({ success: false, error: 'Auth Required' });

        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        const user = authData?.user;
        if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid Token' });

        const userId = user.id;
        const { host_id, game_id, game_name, message } = req.body;

        // Validate required fields as UUIDs — the prior code trusted raw
        // strings, which meant two failure modes:
        //   (a) malformed IDs produced opaque PostgREST errors later, and
        //   (b) an attacker could supply any UUID as host_id + an
        //       attacker-invented game_id and trigger an outbound DM to
        //       ANY platform user. The rate-limit check is keyed on the
        //       game_id tag, so any fresh random UUID bypasses it.
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!host_id || typeof host_id !== 'string' || !UUID_RE.test(host_id)) {
            return res.status(400).json({ success: false, error: 'host_id Must Be A UUID' });
        }
        if (!game_id || typeof game_id !== 'string' || !UUID_RE.test(game_id)) {
            return res.status(400).json({ success: false, error: 'game_id Must Be A UUID' });
        }

        // Can't message yourself
        if (host_id === userId) {
            return res.status(400).json({ success: false, error: "You Can't Message Yourself" });
        }

        // CRITICAL: verify host_id actually hosts game_id. Without this check
        // the endpoint is a "DM any user, rate-limited per made-up game_id"
        // backchannel — an attacker who knows a victim's UUID can spam them
        // indefinitely by rotating fake game_ids.
        const { data: gameRow, error: gameErr } = await getSupabase()
            .from('commander_home_games')
            .select('id, host_id, group_id, title')
            .eq('id', game_id)
            .maybeSingle();
        if (gameErr) {
            console.warn('[MessageHost] Game lookup failed:', gameErr?.message);
            return res.status(500).json({ success: false, error: 'Game Lookup Failed' });
        }
        if (!gameRow) {
            return res.status(404).json({ success: false, error: 'Game Not Found' });
        }
        if (String(gameRow.host_id) !== String(host_id)) {
            // Don't leak whether the game exists with a different host —
            // just reject with the same message. Prevents host enumeration.
            return res.status(400).json({ success: false, error: 'host_id Does Not Match Game' });
        }

        if (gameRow.group_id) {
            const { data: memberRow } = await getSupabase()
                .from('commander_home_members')
                .select('status')
                .eq('group_id', gameRow.group_id)
                .eq('user_id', userId)
                .maybeSingle();
            if (memberRow?.status === 'banned') {
                return res.status(403).json({ success: false, error: 'You Cannot Message The Host Of This Group.' });
            }
        }

        // The conversation and message are written with the service key, so the
        // block Messenger applies has to be asked for here. A lookup that fails
        // throws: nothing is sent.
        if (await playersBlocked(getSupabase(), userId, [host_id])) {
            return res.status(403).json({ success: false, error: 'You Cannot Message The Host Of This Group.' });
        }

        // Sanitize the user-supplied message here. 2000 char cap mirrors the
        // broadcast endpoint and is above fn_send_message's own ceiling.
        if (message != null && (typeof message !== 'string' || message.length > 2000)) {
            return res.status(400).json({ success: false, error: 'Message Too Long (Max 2000 Chars)' });
        }

        // Find or create a DM conversation between user and host
        // Step 1: Check for an existing 1:1 DM.
        let conversationId = await findSharedDmConversationId(userId, host_id);

        // Anti-spam: one outreach per host per 24h.
        //
        // This used to be keyed on a `[HOME_GAME_INQUIRY:<game_id>]` marker
        // matched with ilike against social_messages.content — which meant the
        // marker had to be concatenated onto the body, and the host read the
        // raw internal token at the end of every first-contact message. There
        // is no metadata column on social_messages to move the marker into and
        // fn_send_message only takes (conversation, sender, content), so the
        // window is now keyed on the DM thread itself: if this user already
        // sent anything into their 1:1 thread with this host in the last 24h,
        // the thread is open and further outreach belongs in Messenger, not in
        // another injected inquiry. Slightly stricter than per-game (a second
        // inquiry about a different game inside the same day is deferred to
        // Messenger) and it leaks nothing into the conversation.
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        if (conversationId) {
            const { data: recentMessages, error: recentErr } = await getSupabase()
                .from('social_messages')
                .select('id')
                .eq('conversation_id', conversationId)
                .eq('sender_id', userId)
                .gte('created_at', twentyFourHoursAgo)
                .limit(1);

            // Log rather than swallow: a failed lookup silently disables the
            // anti-spam window, and that should be visible.
            if (recentErr) {
                console.warn('[MessageHost] Anti-spam lookup failed:', recentErr.message);
            }

            if (recentMessages && recentMessages.length > 0) {
                return res.status(429).json({
                    success: false,
                    error: "You've Already Messaged This Host Today. Check Your Messenger For Their Reply.",
                    alreadyMessaged: true,
                    conversationId,
                });
            }
        }

        // Step 2: Create new conversation if none exists
        if (!conversationId) {
            // social_conversations discriminates 1:1 threads with is_group=false
            // (there is no `type` column) — same shape the messenger RPC uses.
            const { data: newConvo, error: convoErr } = await getSupabase()
                .from('social_conversations')
                .insert({ is_group: false })
                .select('id')
                .maybeSingle();

            if (convoErr || !newConvo) {
                console.warn('[MessageHost] Failed to create conversation:', convoErr?.message);
                return res.status(500).json({ success: false, error: 'Failed To Create Conversation' });
            }

            conversationId = newConvo.id;

            // Add both participants
            const { error: err_social_conversation_participants_7zo80 } = await getSupabase()
              .from('social_conversation_participants')
              .insert([
                    { conversation_id: conversationId, user_id: userId },
                    { conversation_id: conversationId, user_id: host_id },
                ]);
            if (err_social_conversation_participants_7zo80) {
                // A conversation nobody is in would swallow the message.
                console.warn('[MessageHost] Participants were not added:', err_social_conversation_participants_7zo80.message);
                await getSupabase().from('social_conversations').delete().eq('id', conversationId);
                return res.status(500).json({ success: false, error: 'Failed To Create Conversation' });
            }

            // Step 2b: Check-then-insert above is not atomic — two concurrent
            // first-contact requests both see "no DM" and both create one.
            // Re-resolve and take the deterministic winner (earliest created,
            // id as tie-break). Both racers converge on the SAME thread, so the
            // messages land together instead of in two split conversations.
            const settledId = await findSharedDmConversationId(userId, host_id);
            if (settledId) conversationId = settledId;
        }

        // Step 3: Send the message. Nothing internal is appended — the host
        // reads exactly what the player wrote.
        // Use the authoritative title from the game row. body.game_name is
        // caller-controlled and unbounded — it must never be interpolated raw,
        // or it bypasses the 2000-char cap enforced on `message`.
        const safeGameName = (typeof game_name === 'string' && game_name.trim())
            ? game_name.trim().slice(0, 120)
            : null;
        const gameName = (typeof gameRow.title === 'string' && gameRow.title.trim())
            ? gameRow.title.trim().slice(0, 120)
            : (safeGameName || 'A Home Game');
        const userMessage = message?.trim()
            ? message.trim()
            : `Hey! I'm Interested In Joining ${gameName}. Is There Room For A New Player?`;

        const requestId = randomUUID();
        const preview = Array.from(String(userMessage || '')).slice(0, 140).join('');

        const { data: msgId, error: msgErr } = await getSupabase().rpc('fn_send_message_once', {
            p_conversation_id: conversationId,
            p_sender_id: userId,
            p_request_id: requestId,
            p_content: userMessage,
            p_message_type: 'text',
            p_metadata: null,
            p_notification_preview: preview,
        });

        if (msgErr) {
            console.warn('[MessageHost] Send message error:', msgErr.message);
            return res.status(500).json({ success: false, error: 'Failed To Send Message' });
        }

        // Unwrap in-band RPC rejection cleanly.
        if (msgId && typeof msgId === 'object' && msgId.success === false) {
            console.warn('[MessageHost] fn_send_message_once rejected:', msgId.error);
            return res.status(400).json({
                success: false,
                error: msgId.error || 'Failed To Send Message',
            });
        }
        const sentMessageId =
            (msgId && typeof msgId === 'object') ? (msgId.message_id ?? null) : msgId;

        // Deliver the committed push notification to the home game host.
        const outboxIds = Array.isArray(msgId?.push_outbox_ids) ? msgId.push_outbox_ids : [];
        if (msgId?.notifications_committed && outboxIds.length > 0) {
            try {
                await deliverCommittedMessagePushes(getSupabase(), userId, requestId, outboxIds);
            } catch (notifyErr) {
                console.warn('[MessageHost] committed push delivery incomplete:', notifyErr?.message || notifyErr);
            }
        }

        return res.json({
            success: true,
            conversationId,
            msgId: sentMessageId,
            message: 'Message Sent! Check Your Messenger For Updates.',
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[MessageHost API Error]', err);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'Internal Server Error' });
        }
    }
}
