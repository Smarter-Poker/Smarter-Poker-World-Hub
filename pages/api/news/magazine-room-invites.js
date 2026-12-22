/**
 * Print copies for poker rooms: the Club Commander room invite (/api/news/magazine-room-invites).
 *
 * Dan approved this on 2026-12-22 on one condition: room invites wait for his
 * approval before going out.
 *
 * GET  (admin session, CRON_SECRET or the operator key): the drafted invite for
 *      each Club Commander room, the address it would go to and where that
 *      address came from, and every room left out with the reason. Sends nothing.
 *
 * POST (a signed-in platform admin ONLY, one room per request): sends the
 *      invite to ONE room, and only when the body carries the admin's
 *      confirmation for that room, that address and that exact draft
 *      ({ venueId, email, draftHash, confirmedByAdmin: true }). There is no
 *      bulk send, no cron send and no key-only send. Each send is claimed in
 *      magazine_room_invite_sends first, so the same draft never reaches the
 *      same room twice. Pinned by __tests__/magazine-rooms-players.law.test.mjs.
 */
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { resendApiKey, resendFrom } from '../../../src/lib/email/resendAccount.mjs';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { loadRoomInviteRecipients } from '../../../src/lib/magazine/roomInviteServer.mjs';
import { verifyRoomInviteConfirmation } from '../../../src/lib/magazine/roomInvites.mjs';
import { authorizeRoomAdmin, isBlockedMagazineRoomEmail } from './magazine-rooms.js';

const INVITE_FROM = 'Dan at Smarter.Poker <news@smarter.poker>';

let _supabase = null;
async function getSupabase(req) {
    if (req?._supabase) return req._supabase;
    if (!_supabase) {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        _supabase = createClient();
    }
    return _supabase;
}

const READ_CAP = { max: 30, windowMs: 60_000, scope: 'magazine-room-invites' };
const WRITE_CAP = { max: 10, windowMs: 60_000, scope: 'magazine-room-invites' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

async function claimSend(sb, recipient, adminUserId) {
    // A send that failed before may be tried again: re-claim that same row,
    // only while it still reads failed, so two clicks cannot both send.
    if (recipient.sendStatus === 'failed') {
        return sb
            .from('magazine_room_invite_sends')
            .update({ status: 'sending', confirmed_by: adminUserId, failure_reason: null })
            .eq('poker_venue_id', recipient.venueId)
            .eq('draft_hash', recipient.draftHash)
            .eq('status', 'failed')
            .select('id')
            .limit(1);
    }
    return sb
        .from('magazine_room_invite_sends')
        .insert({
            poker_venue_id: recipient.venueId,
            room_name: recipient.roomName,
            recipient_email: recipient.email,
            email_source: recipient.source,
            draft_hash: recipient.draftHash,
            subject: recipient.subject,
            status: 'sending',
            confirmed_by: adminUserId,
        })
        .select('id')
        .limit(1);
}

async function sendOne(sb, { recipient, adminUserId, fetchImpl }) {
    const claim = await claimSend(sb, recipient, adminUserId);
    if (claim.error) {
        if (String(claim.error.code) === '23505') return { status: 409, body: { success: false, error: 'This Invite Was Already Sent To This Room.' } };
        throw claim.error;
    }
    const claimId = Array.isArray(claim.data) ? claim.data[0]?.id : null;
    if (!claimId) return { status: 409, body: { success: false, error: 'This Invite Is Already Being Sent.' } };

    const apiKey = resendApiKey();
    const send = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
    let ok = false;
    let providerId = null;
    let failure = null;
    if (!apiKey || typeof send !== 'function') {
        failure = 'mail_unavailable';
    } else {
        try {
            const res = await send('https://api.resend.com/emails', {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: resendFrom(INVITE_FROM),
                    to: [recipient.email],
                    reply_to: 'support@smarter.poker',
                    subject: recipient.subject,
                    text: recipient.text,
                }),
                signal: AbortSignal.timeout(8000),
            });
            ok = Boolean(res?.ok);
            if (ok) {
                const body = await res.json().catch(() => ({}));
                providerId = body?.id ? String(body.id).slice(0, 120) : null;
            } else {
                failure = `provider_${Number(res?.status || 0)}`;
            }
        } catch {
            failure = 'network_error';
        }
    }
    const update = await sb
        .from('magazine_room_invite_sends')
        .update(
            ok
                ? { status: 'sent', sent_at: new Date().toISOString(), provider_message_id: providerId }
                : { status: 'failed', failure_reason: failure }
        )
        .eq('id', claimId)
        .select('id')
        .limit(1);
    if (update.error) throw update.error;
    if (!Array.isArray(update.data) || update.data.length !== 1) throw new Error('Invite send outcome was not recorded');
    return ok
        ? { status: 200, body: { success: true, sent: true, venueId: recipient.venueId } }
        : { status: 502, body: { success: false, sent: false, error: 'The Invite Did Not Send. Nothing Reached The Room.', reason: failure } };
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-room-invites')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;

    const sb = await getSupabase(req);
    try {
        const auth = await authorizeRoomAdmin(req, sb);
        if (!auth) return res.status(401).json({ success: false, error: 'Administrator Access Required.' });

        const plan = await loadRoomInviteRecipients(sb, { isBlockedEmail: isBlockedMagazineRoomEmail });

        if (req.method === 'GET') {
            return res.status(200).json({ success: true, ...plan });
        }

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        if (body.action !== 'send') {
            return res.status(400).json({ success: false, error: 'Unknown Action.' });
        }
        const venueId = Number(body.venueId);
        const recipient = plan.recipients.find((r) => r.venueId === venueId) || null;
        const verdict = verifyRoomInviteConfirmation({ auth, recipient, confirmation: body.confirm });
        if (!verdict.ok) {
            const status = verdict.reason === 'admin_session_required' ? 403 : verdict.reason === 'not_a_recipient' ? 404 : 409;
            return res.status(status).json({ success: false, error: 'Confirm This Exact Invite Before Sending.', reason: verdict.reason });
        }
        if (recipient.sendStatus === 'sent' || recipient.sendStatus === 'sending') {
            return res.status(409).json({ success: false, error: 'This Invite Was Already Sent To This Room.' });
        }
        const outcome = await sendOne(sb, { recipient, adminUserId: auth.userId, fetchImpl: req?._fetchImpl });
        return res.status(outcome.status).json(outcome.body);
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'Magazine Room Invite Operation Failed.' });
    }
}
