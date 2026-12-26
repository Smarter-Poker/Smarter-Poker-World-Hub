/**
 * POST /api/admin/host-ticket-action
 *
 * Admin-only action endpoint for the Kings Club Pending Tickets queue in
 * /admin/signup-health:
 *   - mark_issued: marks a player's tournament ticket issued
 *   - mark_duplicate / mark_declined: marks duplicate or declined leads
 *   - send_reminder: sends a 1-tap "Your Kings Club Tournament Ticket Is Ready"
 *     email (and optional SMS if verified phone exists) with a direct link into
 *     Kings Club, idempotently stamped on `club_invite_ticket_queue.reminder_sent_at`.
 */
import { withAdminSecondFactor, isPlatformAdminProfile } from '../../../src/lib/adminSecondFactor.js';
function isAuthorizedAdminProfile(profile) {
    if (typeof isPlatformAdminProfile === 'function') {
        return isPlatformAdminProfile(profile);
    }
    if (!profile || typeof profile !== 'object') return false;
    if (profile.is_admin === true) return true;
    const role = typeof profile.role === 'string' ? profile.role.trim().toLowerCase() : '';
    return role === 'admin' || role === 'superadmin' || role === 'god';
}
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { sendTransactionalEmail } from '../../../src/lib/email/transactionalEmail.mjs';
import { sendEmailVerification } from '../../../src/lib/email/sendEmailVerification.mjs';
import {
    EMAIL_CODE_TTL_MS,
    generateSixDigitEmailCode,
    hashEmailVerifyCode,
} from '../../../src/lib/email/emailVerifyCode.mjs';
import { sendSms } from '../../../src/lib/dailyDigest/delivery.mjs';
import { createPromoLimit } from '../../../src/lib/promoCampaigns/promoLimit.mjs';
import { sealPrefillToken } from '../../../src/lib/signupPrefillToken.js';
import { reconcileTicketQueueStatuses, flushPendingMetaCapiReceipts, evaluateSilentFunnelHealth } from '../../../src/lib/acquisition/ticketQueueReconcile.mjs';
import { normalizeKingsClubAdOffer } from '../../../src/lib/acquisition/kingsClubAdOffers.mjs';
import { attemptKingsClubAdOfferAutoPayout } from '../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const ALLOWED_ACTIONS = new Set([
    'retry_join_notice',
    'mark_issued',
    'mark_duplicate',
    'mark_declined',
    'send_reminder',
    'batch_send_reminder',
    'reconcile_queue',
    'generate_prefill_link',
    'approve_and_payout',
    'resend_verify_email',
    'update_ad_offer_controls',
    'upsert_ad_offer_map',
    'delete_ad_offer_map',
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function logTicketOperatorAudit(adm, { actorId, action, targetId = null, details = {} }) {
    if (!adm || typeof adm.from !== 'function') return;
    try {
        await adm.from('admin_audit_log').insert({
            admin_user_id: actorId || null,
            actor_role: actorId ? 'admin' : 'admin_secret',
            action: `host_ticket_${action}`,
            target_type: action === 'retry_join_notice' ? 'club_join_deliveries' : 'club_invite_ticket_queue',
            target_id: targetId || null,
            details,
        });
    } catch {
        /* non-blocking audit record */
    }
}

async function deliverTicketReminder(adm, row, nowIso) {
    if (row.ticket_status === 'duplicate' || row.ticket_status === 'declined') {
        return { status: 409, ok: false, error: `Cannot send reminder for a ${row.ticket_status} ticket entry.` };
    }
    if (row.reminder_sent_at) {
        return { status: 200, ok: true, alreadySent: true, row };
    }

    const [{ data: authLookup }, { data: prof }] = await Promise.all([
        adm.auth.admin.getUserById(row.user_id).catch(() => ({ data: null })),
        adm.from('profiles').select('username, phone, phone_verified').eq('id', row.user_id).maybeSingle(),
    ]);

    const playerEmail = authLookup?.user?.email || '';
    const verifiedPhone = prof?.phone_verified === true && typeof prof?.phone === 'string' && /^\+[1-9]\d{7,14}$/.test(prof.phone.trim())
        ? prof.phone.trim()
        : '';
    if (!playerEmail && !verifiedPhone) {
        return { status: 422, ok: false, error: 'Player has neither an email address nor a verified phone number for reminder delivery.' };
    }

    // Atomically claim reminder_sent_at BEFORE calling external email/SMS APIs
    // so concurrent clicks or double-taps cannot send duplicate Twilio SMS.
    const { data: claimedRow, error: claimErr } = await adm
        .from('club_invite_ticket_queue')
        .update({ reminder_sent_at: nowIso, updated_at: nowIso })
        .eq('id', row.id)
        .is('reminder_sent_at', null)
        .select('*')
        .maybeSingle();
    if (claimErr) {
        return { status: 500, ok: false, error: claimErr.message || 'Could not claim reminder delivery slot.' };
    }
    if (!claimedRow) {
        return { status: 200, ok: true, alreadySent: true, row };
    }

    const playerName = row.username || prof?.username || row.display_name || 'Player';
    const lobbyUrl = `https://smarter.poker/hub/club-arena/invite/${encodeURIComponent(row.club_id)}?i=${encodeURIComponent(row.invite_code)}`;
    let emailSent = false;
    let smsSent = false;
    let held = false;
    let refused = '';
    // A reminder from a host is a promotion: the same hours and the same choices.
    const gate = createPromoLimit(adm, { sendEmail: sendTransactionalEmail, sendSms });
    const messageKey = `kings-ticket-ready:${row.id}`;

    if (playerEmail) {
        const subject = 'Your Kings Club Tournament Ticket Is Ready On Smarter.Poker';
        const text = [
            `Hi ${playerName},`,
            '',
            'Your Kings Club host Dan (KingFish) has your tournament ticket ready on Smarter.Poker.',
            'Open the Kings Club lobby now to take your seat before the next tournament starts:',
            lobbyUrl,
            '',
            'Free to play social poker. No real-money gambling.',
        ].join('\n');
        const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#0a1220;color:#eef6ff;border:1px solid #2b4663;">
          <p style="margin:0 0 8px;color:#38bdf8;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;">Smarter.Poker · Kings Club</p>
          <h2 style="margin:0 0 12px;color:#ffffff;font-size:22px;">Your Tournament Ticket Is Ready, ${escapeHtml(playerName)}!</h2>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#d6e4f2;">Your host Dan (KingFish) has prepared your Kings Club tournament ticket. Jump straight into the Kings Club lobby to register before the next scheduled tournament starts.</p>
          <p style="margin:0 0 18px;"><a href="${escapeHtml(lobbyUrl)}" style="display:inline-block;padding:13px 22px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;">Open Kings Club Lobby</a></p>
          <p style="margin:0;font-size:12px;color:#94a3b8;">Smarter.Poker is a free-to-play social poker platform. No real-money gambling.</p>
        </div>`;
        const eRes = await gate.sendEmail({
            messageKey,
            userId: row.user_id,
            to: playerEmail,
            subject,
            html,
            text,
            idempotencyKey: messageKey,
        });
        emailSent = Boolean(eRes && eRes.ok === true);
        held ||= eRes?.held === true;
        if (eRes?.blocked) refused = eRes.error;
    }

    if (verifiedPhone) {
        const smsRes = await gate.sendSms(
            `Smarter.Poker Kings Club: ${playerName}, your host Dan has your tournament ticket ready! Open Kings Club: ${lobbyUrl}`,
            { to: verifiedPhone, sb: adm, messageKey, userId: row.user_id }
        );
        smsSent = Boolean(smsRes?.ok);
        held ||= smsRes?.held === true;
        if (smsRes?.blocked) refused ||= smsRes.error;
    }

    if (!emailSent && !smsSent) {
        // Roll back the atomic claim so an operator can cleanly retry.
        const { error: updErr } = await adm
            .from('club_invite_ticket_queue')
            .update({ reminder_sent_at: null, updated_at: new Date().toISOString() })
            .eq('id', row.id)
            .eq('reminder_sent_at', nowIso);
        if (updErr) console.warn('[host-ticket-action] reminder claim rollback failed:', updErr.message);
        if (held) return { status: 409, ok: false, error: 'Reminders Go Out From 9 AM To 8 PM Central. Try Again Then.', emailSent, smsSent };
        if (refused) return { status: 409, ok: false, error: `This Player Can Not Be Sent A Reminder (${refused.replace('not sent: ', '')}).`, emailSent, smsSent };
        return {
            status: 502,
            ok: false,
            error: 'Reminder delivery failed on all available channels. Ticket was not stamped so you can retry.',
            emailSent: false,
            smsSent: false,
        };
    }

    return { status: 200, ok: true, emailSent, smsSent, row: claimedRow };
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Allow', 'POST');

    try {
        if (req.method !== 'POST') {
            return res.status(405).json({ error: 'Method not allowed' });
        }

        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
        const srKey = requireServiceRoleKey('api/admin/host-ticket-action');
        if (!url || !anonKey) {
            return res.status(500).json({ error: 'Server misconfigured (missing Supabase env)' });
        }

        const adm = createClient(url, srKey, { auth: { persistSession: false } });
        const hasAdminSecret = authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret');
        let actorId = req.adminSecondFactor?.userId || null;

        if (!hasAdminSecret && !actorId) {
            const auth = req.headers.authorization;
            if (!auth?.startsWith('Bearer ')) {
                return res.status(401).json({ error: 'Auth token required' });
            }
            const sb = createClient(url, anonKey, { auth: { persistSession: false } });
            const { data: userData, error: uErr } = await sb.auth.getUser(auth.slice(7));
            if (uErr || !userData?.user) {
                return res.status(401).json({ error: 'Invalid or expired token' });
            }
            const { data: profile } = await adm
                .from('profiles')
                .select('is_admin, role')
                .eq('id', userData.user.id)
                .maybeSingle();
            if (!isAuthorizedAdminProfile(profile)) {
                return res.status(403).json({ error: 'Forbidden - admin only' });
            }
            actorId = userData.user.id;
        }

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        const action = typeof body.action === 'string' ? body.action.trim() : '';
        const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : undefined;
        if (!ALLOWED_ACTIONS.has(action)) {
            return res.status(400).json({ error: 'Invalid ticket queue action payload.' });
        }

        if (action === 'retry_join_notice') {
            if (!UUID_RE.test(id) || !Number.isSafeInteger(body.attempt) || body.attempt < 1) {
                return res.status(400).json({ error: 'Invalid delivery receipt' });
            }
            const { data: outcome, error } = await adm.rpc('retry_failed_club_join', {
                p_notice: id, p_attempt: body.attempt,
            });
            if (error || !outcome) return res.status(503).json({ error: 'Delivery state unknown' });
            await logTicketOperatorAudit(adm, { actorId, action, targetId: id, details: { attempt: body.attempt, outcome } });
            return res.status(outcome === 'queued' ? 200 : 409).json({ ok: outcome === 'queued', outcome });
        }

        if (action === 'update_ad_offer_controls') {
            const updates = [];
            if (body.dailyCap !== undefined) {
                const cap = Math.floor(Number(body.dailyCap));
                if (!Number.isFinite(cap) || cap < 0 || cap > 500) {
                    return res.status(400).json({ error: 'Daily Cap Must Be Between 0 And 500.' });
                }
                updates.push({
                    key: 'kings_club_ad_offer_daily_cap',
                    value: cap,
                    note: 'Max automatic Kings Club ad-offer payouts per Central calendar day',
                });
            }
            if (body.minPromoWallet !== undefined) {
                const floor = Math.floor(Number(body.minPromoWallet));
                if (!Number.isFinite(floor) || floor < 0 || floor > 1000000) {
                    return res.status(400).json({ error: 'Promo Wallet Floor Must Be Between 0 And 1,000,000.' });
                }
                updates.push({
                    key: 'kings_club_ad_offer_min_promo_wallet',
                    value: floor,
                    note: 'Minimum Midway Union promo_wallet balance reserved for regular club/VIP ops',
                });
            }
            if (typeof body.pausedAll === 'boolean') {
                updates.push({
                    key: 'kings_club_ad_offer_paused_all',
                    value: body.pausedAll ? 1 : 0,
                    note: '1 = pause all Kings Club ad-offer auto-payouts into manual_review',
                });
            }
            if (typeof body.pausedChips25 === 'boolean') {
                updates.push({
                    key: 'kings_club_ad_offer_paused_chips25',
                    value: body.pausedChips25 ? 1 : 0,
                    note: '1 = pause 25-chip Bankroll Builder ad auto-payouts into manual_review',
                });
            }
            if (typeof body.pausedTicket35 === 'boolean') {
                updates.push({
                    key: 'kings_club_ad_offer_paused_ticket35',
                    value: body.pausedTicket35 ? 1 : 0,
                    note: '1 = pause 35-chip tournament ticket ad auto-payouts into manual_review',
                });
            }
            if (updates.length === 0) {
                return res.status(400).json({ error: 'Provide At Least One Control Setting To Update.' });
            }
            const { error: upsertErr } = await adm
                .from('sp_digest_settings')
                .upsert(updates, { onConflict: 'key' });
            if (upsertErr) {
                return res.status(500).json({ error: upsertErr.message || 'Could Not Save Control Settings.' });
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                details: Object.fromEntries(updates.map((u) => [u.key, u.value])),
            });
            return res.status(200).json({ ok: true, updated: updates });
        }

        if (action === 'upsert_ad_offer_map') {
            const adOrCampaignId = typeof body.adOrCampaignId === 'string'
                ? body.adOrCampaignId.trim().slice(0, 120)
                : '';
            const mappedOffer = normalizeKingsClubAdOffer(body.offerType);
            const label = typeof body.label === 'string' ? body.label.trim().slice(0, 140) : '';
            const shouldBackfill = body.backfill !== false;

            if (!adOrCampaignId || !/^[A-Za-z0-9._:-]{3,120}$/.test(adOrCampaignId)) {
                return res.status(400).json({ error: 'Enter A Valid Meta Ad ID Or Campaign ID (3 To 120 Characters).' });
            }
            if (!mappedOffer) {
                return res.status(400).json({ error: 'Select Either 25 Free Chips (chips25) Or 35 Free Ticket (ticket35).' });
            }
            const entry = {
                ad_or_campaign_id: adOrCampaignId,
                offer_type: mappedOffer,
                label: label || `Mapped ${mappedOffer} (${adOrCampaignId})`,
            };
            const { error: mapErr } = await adm
                .from('club_invite_ad_offer_map')
                .upsert(entry, { onConflict: 'ad_or_campaign_id' });
            if (mapErr) {
                return res.status(500).json({ error: mapErr.message || 'Could Not Save Ad ID Offer Mapping.' });
            }

            let backfilledLeads = 0;
            let autoPaidCount = 0;
            if (shouldBackfill) {
                try {
                    const since14d = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
                    const { data: untaggedLeads } = await adm
                        .from('meta_lead_ads_intake')
                        .select('leadgen_id, matched_user_id')
                        .eq('ad_id', adOrCampaignId)
                        .is('offer_type', null)
                        .gte('created_at', since14d)
                        .limit(50);
                    if (Array.isArray(untaggedLeads) && untaggedLeads.length > 0) {
                        const leadIds = untaggedLeads.map((r) => r.leadgen_id).filter(Boolean);
                        if (leadIds.length > 0) {
                            const { error: bfErr } = await adm
                                .from('meta_lead_ads_intake')
                                .update({ offer_type: mappedOffer })
                                .in('leadgen_id', leadIds.slice(0, 50));
                            if (!bfErr) backfilledLeads = leadIds.length;
                        }
                        const matchedUids = [...new Set(untaggedLeads.map((r) => r.matched_user_id).filter(Boolean))].slice(0, 30);
                        const { seedKingsClubAdOffer } = await import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs');
                        for (const uid of matchedUids) {
                            await seedKingsClubAdOffer(adm, {
                                userId: uid,
                                offerType: mappedOffer,
                                adId: adOrCampaignId,
                                offerSource: 'ad_offer_map_backfill',
                            });
                            const payRes = await attemptKingsClubAdOfferAutoPayout(adm, {
                                userId: uid,
                                explicitOffer: mappedOffer,
                            });
                            if (payRes?.success && payRes?.status === 'auto_issued' && !payRes?.replayed) {
                                autoPaidCount += 1;
                            }
                        }
                    }
                } catch { /* non-blocking backfill */ }
            }

            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                details: { adOrCampaignId, offerType: mappedOffer, label: entry.label, backfilledLeads, autoPaidCount },
            });
            return res.status(200).json({ ok: true, entry, backfilledLeads, autoPaidCount });
        }

        if (action === 'delete_ad_offer_map') {
            const adOrCampaignId = typeof body.adOrCampaignId === 'string'
                ? body.adOrCampaignId.trim().slice(0, 120)
                : '';
            if (!adOrCampaignId) {
                return res.status(400).json({ error: 'Missing Meta Ad ID Or Campaign ID.' });
            }
            const { error: delErr } = await adm
                .from('club_invite_ad_offer_map')
                .delete()
                .eq('ad_or_campaign_id', adOrCampaignId);
            if (delErr) {
                return res.status(500).json({ error: delErr.message || 'Could Not Remove Ad ID Mapping.' });
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                details: { adOrCampaignId },
            });
            return res.status(200).json({ ok: true, removed: adOrCampaignId });
        }

        if (action === 'reconcile_queue') {
            const [reconcile, capiFlush] = await Promise.all([
                reconcileTicketQueueStatuses(adm),
                flushPendingMetaCapiReceipts(adm),
            ]);
            const health = await evaluateSilentFunnelHealth(adm);
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                details: { updated: reconcile?.updated || 0, backfilled: reconcile?.backfilled || 0, capiSent: capiFlush?.sent || 0 },
            });
            return res.status(200).json({ ok: true, reconcile, capiFlush, health });
        }

        if (action === 'batch_send_reminder') {
            const rawIds = Array.isArray(body.ids) ? body.ids : [];
            const ids = [...new Set(rawIds.map((x) => (typeof x === 'string' ? x.trim() : '')).filter((x) => UUID_RE.test(x)))].slice(0, 25);
            if (ids.length === 0) {
                return res.status(400).json({ error: 'Provide at least one valid ticket ID for batch reminder delivery.' });
            }
            const { data: batchRows, error: batchErr } = await adm
                .from('club_invite_ticket_queue')
                .select('*')
                // in-list: bounded to <= 25 validated UUIDs (.slice(0, 25))
                .in('id', ids);
            if (batchErr) {
                return res.status(500).json({ error: batchErr.message || 'Failed to load ticket queue batch.' });
            }
            const nowIso = new Date().toISOString();
            let sent = 0;
            let alreadySent = 0;
            let skipped = 0;
            let failed = 0;
            const updatedRows = [];
            for (const item of batchRows || []) {
                const r = await deliverTicketReminder(adm, item, nowIso);
                if (r.ok && r.alreadySent) {
                    alreadySent += 1;
                } else if (r.ok) {
                    sent += 1;
                    if (r.row) updatedRows.push(r.row);
                } else if (r.status === 409 || r.status === 422) {
                    skipped += 1;
                } else {
                    failed += 1;
                }
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                details: { requested: ids.length, sent, alreadySent, skipped, failed },
            });
            return res.status(200).json({ ok: true, sent, alreadySent, skipped, failed, updatedRows });
        }

        if (action === 'generate_prefill_link') {
            const rawCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : 'ZG9YGMZ';
            const inviteCode = /^[A-HJ-NP-Z2-9]{7}$/.test(rawCode) ? rawCode : 'ZG9YGMZ';
            const firstName = typeof body.firstName === 'string' ? body.firstName.trim().slice(0, 64) : '';
            const lastName = typeof body.lastName === 'string' ? body.lastName.trim().slice(0, 64) : '';
            const email = typeof body.email === 'string' ? body.email.trim().slice(0, 120) : '';
            const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
            const offerType = normalizeKingsClubAdOffer(body.offerType || body.offer);
            const token = sealPrefillToken({ firstName, lastName, email, phone, offer: offerType || undefined });
            if (!token) {
                return res.status(400).json({ error: 'Enter At Least A First Name, Email, Phone Number, Or Offer.' });
            }
            const url = `https://smarter.poker/i/${inviteCode}?p=${encodeURIComponent(token)}${offerType ? `&offer=${encodeURIComponent(offerType)}` : ''}`;
            const offerText = offerType === 'chips25'
                ? 'verify your phone & email and your 25 free Bankroll Builder chips drop right in automatically!'
                : offerType === 'ticket35'
                    ? 'verify your phone & email and your 35 free tournament ticket (valid 30 days) drops right in automatically!'
                    : 'send me your poker username once you finish and I will drop your tournament ticket right in!';
            const smsText = firstName
                ? `Hey ${firstName}, here is your personal Kings Club link with your info already filled in so it takes 15 seconds: ${url} - ${offerText}`
                : `Here is your personal Kings Club link with your info ready so it takes 15 seconds: ${url} - ${offerText}`;
            return res.status(200).json({ ok: true, inviteCode, offerType: offerType || null, url, smsText });
        }

        if (!UUID_RE.test(id)) {
            return res.status(400).json({ error: 'Invalid ticket queue action payload.' });
        }

        const { data: row, error: loadErr } = await adm
            .from('club_invite_ticket_queue')
            .select('*')
            .eq('id', id)
            .maybeSingle();
        if (loadErr) {
            return res.status(500).json({ error: loadErr.message || 'Failed to load ticket queue entry.' });
        }
        if (!row) {
            return res.status(404).json({ error: 'Ticket queue entry not found.' });
        }

        const nowIso = new Date().toISOString();

        if (action === 'resend_verify_email') {
            if (row.ticket_status === 'duplicate' || row.ticket_status === 'declined') {
                return res.status(409).json({ error: `Cannot Send Verification Email For A ${row.ticket_status} Entry.` });
            }
            const { data: authLookup } = await adm.auth.admin.getUserById(row.user_id).catch(() => ({ data: null }));
            const playerEmail = typeof authLookup?.user?.email === 'string' ? authLookup.user.email.trim() : '';
            if (!playerEmail) {
                return res.status(422).json({ error: 'Player Has No Email Address On File.' });
            }
            const freshCode = generateSixDigitEmailCode();
            const codeHash = hashEmailVerifyCode({ userId: row.user_id, email: playerEmail, code: freshCode });
            const expiresIso = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();
            const { data: existingOffer } = await adm
                .from('club_invite_promo_offers')
                .select('offer_type')
                .eq('user_id', row.user_id)
                .maybeSingle();
            if (existingOffer && codeHash) {
                await adm
                    .from('club_invite_promo_offers')
                    .update({
                        email_code_hash: codeHash,
                        email_code_expires_at: expiresIso,
                        email_code_attempts: 0,
                        email_code_sent_at: nowIso,
                        updated_at: nowIso,
                    })
                    .eq('user_id', row.user_id);
            }
            const sent = await sendEmailVerification({
                userId: row.user_id,
                email: playerEmail,
                adOffer: existingOffer?.offer_type || row.offer_type || null,
                emailCode: existingOffer ? freshCode : null,
                bypassHourlyDedupe: true,
            });
            if (!sent?.ok) {
                return res.status(502).json({ error: 'Verification Email Delivery Failed.' });
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                targetId: id,
                details: {
                    username: row.username || row.display_name || null,
                    offerType: existingOffer?.offer_type || row.offer_type || null,
                },
            });
            return res.status(200).json({ ok: true, sent: true });
        }

        if (action === 'approve_and_payout') {
            const requestedOffer = normalizeKingsClubAdOffer(body.offerType || row.offer_type);
            if (!requestedOffer) {
                return res.status(400).json({ error: 'Select Either 25 Free Chips (chips25) Or 35 Free Ticket (ticket35) To Auto-Pay.' });
            }
            const payoutRes = await attemptKingsClubAdOfferAutoPayout(adm, {
                userId: row.user_id,
                explicitOffer: requestedOffer,
                adminOverride: true,
            });
            if (!payoutRes?.success) {
                return res.status(422).json({
                    ok: false,
                    error: `Auto-Payout Not Released (${payoutRes?.status || 'refused'}${payoutRes?.reason ? `: ${payoutRes.reason}` : ''}). Both Verified Phone, Verified Email, And Active Kings Club Membership Are Required.`,
                    payout: payoutRes,
                });
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                targetId: id,
                details: {
                    username: row.username || row.display_name || null,
                    offerType: requestedOffer,
                    amount: payoutRes.amount || null,
                    ticketId: payoutRes.ticketId || null,
                    transactionId: payoutRes.transactionId || null,
                },
            });
            const { data: refreshed } = await adm
                .from('club_invite_ticket_queue')
                .select('*')
                .eq('id', id)
                .maybeSingle();
            return res.status(200).json({ ok: true, row: refreshed || row, payout: payoutRes });
        }

        if (action === 'mark_issued' || action === 'mark_duplicate' || action === 'mark_declined') {
            const nextStatus =
                action === 'mark_issued'
                    ? 'issued'
                    : action === 'mark_duplicate'
                        ? 'duplicate'
                        : 'declined';
            const patch = {
                ticket_status: nextStatus,
                updated_at: nowIso,
                ...(action === 'mark_issued'
                    ? { ticket_issued_at: nowIso, ticket_issued_by: actorId }
                    : { ticket_issued_at: null, ticket_issued_by: null }),
                ...(notes !== undefined ? { notes } : {}),
            };
            const { data: updated, error: updErr } = await adm
                .from('club_invite_ticket_queue')
                .update(patch)
                .eq('id', id)
                .select('*')
                .maybeSingle();
            if (updErr) return res.status(500).json({ error: updErr.message || 'Update failed' });
            // Keep club_invite_promo_offers in lockstep when an admin declines or marks duplicate,
            // so a declined/duplicate account can NEVER later auto-pay on verification.
            if ((action === 'mark_declined' || action === 'mark_duplicate') && row.user_id) {
                try {
                    await adm
                        .from('club_invite_promo_offers')
                        .update({
                            status: 'declined',
                            hold_reason: `admin_${action}`,
                            updated_at: nowIso,
                        })
                        .eq('user_id', row.user_id)
                        .in('status', ['pending', 'manual_review']);
                } catch { /* non-blocking offer decline sync */ }
            }
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                targetId: id,
                details: { username: row.username || row.display_name || null, nextStatus, hasNote: Boolean(notes) },
            });
            return res.status(200).json({ ok: true, row: updated });
        }

        // action === 'send_reminder'
        const reminderResult = await deliverTicketReminder(adm, row, nowIso);
        if (!reminderResult.ok) {
            return res.status(reminderResult.status || 500).json({
                error: reminderResult.error,
                ...(reminderResult.emailSent !== undefined ? { emailSent: reminderResult.emailSent, smsSent: reminderResult.smsSent } : {}),
            });
        }
        if (!reminderResult.alreadySent) {
            await logTicketOperatorAudit(adm, {
                actorId,
                action,
                targetId: id,
                details: {
                    username: row.username || row.display_name || null,
                    emailSent: Boolean(reminderResult.emailSent),
                    smsSent: Boolean(reminderResult.smsSent),
                },
            });
        }
        return res.status(200).json({
            ok: true,
            ...(reminderResult.alreadySent ? { alreadySent: true } : { emailSent: reminderResult.emailSent, smsSent: reminderResult.smsSent }),
            row: reminderResult.row,
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch { /* non-blocking */ }
        if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
    }
}

export default withAdminSecondFactor(handler);
