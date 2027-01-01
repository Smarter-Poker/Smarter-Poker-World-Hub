/**
 * GET / POST /api/email/verify-code
 *
 * In-page 6-digit email verification code + 1-tap resend + email typo fix
 * for Kings Club ad-offer players (eliminates Facebook/Instagram In-App Browser
 * tab-switching drop-off after SMS verification).
 *
 * Security invariants:
 *   - Caller identity comes strictly from verified `Authorization: Bearer <jwt>`.
 *   - 6-digit code is stored only as HMAC-SHA256 hash in `club_invite_promo_offers`.
 *   - Attempts are incremented BEFORE comparison (max 5 attempts, 30-min TTL).
 *   - Resend enforces a 60-second cooldown unless `newEmail` fixes a typo.
 *   - `newEmail` typo fix is only allowed while `profiles.email_verified !== true`.
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { countDurable } from '../../../src/lib/security/frontDoorGate.mjs';
import { emailCodeSendLimit } from '../../../src/lib/security/crossServerCaps.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { isDisposableEmail } from '../../../src/lib/antiAbuse';
import { sendEmailVerification } from '../../../src/lib/email/sendEmailVerification.mjs';
import {
    EMAIL_CODE_TTL_MS,
    EMAIL_CODE_MAX_ATTEMPTS,
    EMAIL_CODE_RESEND_COOLDOWN_MS,
    generateSixDigitEmailCode,
    normalizeSixDigitEmailCode,
    hashEmailVerifyCode,
    verifyEmailVerifyCodeHash,
    maskEmailAddress,
} from '../../../src/lib/email/emailVerifyCode.mjs';
import {
    resolveUserKingsClubAdOffer,
    seedKingsClubAdOffer,
    attemptKingsClubAdOfferAutoPayout,
    lookupNextKingsClub35Tournament,
    sendDuplicateAccountDenialMessengerNotice,
} from '../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const PLACEHOLDER_ALIAS_RE = /^Player[0-9a-f]{8,}$/i;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        _supabase = createClient(url, requireServiceRoleKey('email/verify-code'));
    }
    return _supabase;
}

async function resolveAuthedUser(req, supabase) {
    const raw = req.headers?.authorization || '';
    if (!raw.startsWith('Bearer ')) return { userId: null };
    const token = raw.slice(7).trim();
    if (!token) return { userId: null };
    try {
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data?.user?.id) {
            return { userId: null, error: 'Invalid Or Expired Session' };
        }
        return {
            userId: data.user.id,
            email: typeof data.user.email === 'string' ? data.user.email.trim() : '',
            appMetadata: data.user.app_metadata || {},
            emailConfirmedAt: data.user.email_confirmed_at || null,
        };
    } catch {
        return { userId: null, error: 'Invalid Or Expired Session' };
    }
}

function extractClientIp(req) {
    const fwd = req.headers?.['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
    return String(req.socket?.remoteAddress || '').trim();
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
        if (req.method !== 'GET' && req.method !== 'POST') {
            return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
        }
        if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) {
            return undefined;
        }

        const supabase = getSupabase();
        const { userId, email: authedEmail, appMetadata, emailConfirmedAt, error: authErr } = await resolveAuthedUser(req, supabase);
        if (authErr || !userId) {
            return res.status(401).json({ ok: false, error: authErr || 'Sign In Required' });
        }

        const { data: profile, error: profErr } = await supabase
            .from('profiles')
            .select('id, username, phone_verified, email_verified')
            .eq('id', userId)
            .maybeSingle();
        if (profErr || !profile) {
            return res.status(503).json({ ok: false, error: 'Profile Temporarily Unavailable' });
        }

            const currentEmail = (authedEmail || '').trim().toLowerCase();
            // Ensure returning sessions & hub/lobby visitors also carry a signed sp_did device cookie.
            let deviceIdFromCookie = null;
            try {
                const { ensureDeviceIdCookie } = await import('../../../src/lib/acquisition/deviceIdCookie.mjs');
                deviceIdFromCookie = ensureDeviceIdCookie(req, res);
            } catch { /* non-blocking device cookie */ }

            if (req.method === 'GET') {
                // If this authenticated player arrived via a signed email-inbox link
                // (HttpOnly sp_signup_email_proven cookie matching their exact account email),
                // auto-stamp profiles.email_verified = true so they never need a second email code.
                if (profile.email_verified !== true && currentEmail) {
                    try {
                        const { readEmailProvenFromRequest, clearEmailProvenCookie } = await import('../../../src/lib/signupPrefillToken.js');
                        const provenEmail = readEmailProvenFromRequest(req);
                        if (provenEmail && provenEmail === currentEmail) {
                            const { data: stampedProf, error: stampErr } = await supabase
                                .from('profiles')
                                .update({ email_verified: true })
                                .eq('id', userId)
                                .select('id');
                            if (!stampErr && Array.isArray(stampedProf) && stampedProf.length > 0) {
                                profile.email_verified = true;
                                clearEmailProvenCookie(res);
                                if (appMetadata?.email_ownership === 'unproven' || !emailConfirmedAt) {
                                    try {
                                        await supabase.auth.admin.updateUserById(userId, {
                                            email_confirm: true,
                                            app_metadata: { ...(appMetadata || {}), email_ownership: 'proven' },
                                        });
                                    } catch { /* non-blocking auth metadata sync */ }
                                }
                            }
                        }
                    } catch { /* non-blocking email-proven cookie check */ }
                }

                const [{ data: offerRow }, { data: clubMemberRow }] = await Promise.all([
                    supabase
                        .from('club_invite_promo_offers')
                        .select('offer_type, status, amount, hold_reason, ticket_id, expires_at, email_code_sent_at, email_bounce_reason, updated_at')
                        .eq('user_id', userId)
                        .maybeSingle(),
                    supabase
                        .from('club_members')
                        .select('club_id, status, is_active')
                        .eq('club_id', 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4')
                        .eq('user_id', userId)
                        .maybeSingle(),
                ]);

                let resolvedOffer = offerRow;
                if (!resolvedOffer) {
                    const inferred = await resolveUserKingsClubAdOffer(supabase, { userId, email: currentEmail });
                    if (inferred?.offerType) {
                        resolvedOffer = {
                            offer_type: inferred.offerType,
                            status: 'pending',
                            amount: inferred.offerType === 'ticket35' ? 35 : 25,
                            hold_reason: null,
                            ticket_id: null,
                            expires_at: null,
                            email_code_sent_at: null,
                            email_bounce_reason: null,
                        };
                    }
                }

                // Derive alias & club-join readiness from LIVE profile + club_members state
                // (never from a stale historical `hold_reason` left before the player picked an alias).
                const currentUsername = typeof profile.username === 'string' ? profile.username.trim() : '';
                const needsAlias = !currentUsername || PLACEHOLDER_ALIAS_RE.test(currentUsername);
                const isActiveKingsMember = Boolean(
                    clubMemberRow
                    && clubMemberRow.is_active !== false
                    && ['active', 'approved'].includes(String(clubMemberRow.status || 'active').toLowerCase()),
                );
                const needsClubJoin = !isActiveKingsMember;

                // If the player just cleared their last blocker (e.g. picked their Poker Alias
                // or joined KINGS CLUB) and already verified both phone & email, auto-release now!
                let autoUnlocked = false;
                let autoPayoutRes = null;
                if (
                    resolvedOffer
                    && resolvedOffer.status === 'pending'
                    && profile.phone_verified === true
                    && profile.email_verified === true
                    && !needsAlias
                    && !needsClubJoin
                ) {
                    try {
                        autoPayoutRes = await attemptKingsClubAdOfferAutoPayout(supabase, {
                            userId,
                            explicitOffer: resolvedOffer.offer_type,
                            email: currentEmail,
                            deviceId: deviceIdFromCookie,
                            clientIp: extractClientIp(req),
                        });
                        if (autoPayoutRes?.success && (autoPayoutRes.status === 'auto_issued' || autoPayoutRes.status === 'already_issued')) {
                            autoUnlocked = true;
                            resolvedOffer = {
                                ...resolvedOffer,
                                status: 'auto_issued',
                                hold_reason: null,
                                ticket_id: autoPayoutRes.ticketId || resolvedOffer.ticket_id,
                                expires_at: autoPayoutRes.expiresAt || resolvedOffer.expires_at,
                            };
                        } else if (autoPayoutRes?.status === 'declined') {
                            resolvedOffer = {
                                ...resolvedOffer,
                                status: 'declined',
                                hold_reason: autoPayoutRes.reason || resolvedOffer.hold_reason || 'duplicate_device',
                            };
                        }
                    } catch { /* non-blocking auto-release check */ }
                }

                const sentAtMs = resolvedOffer?.email_code_sent_at ? Date.parse(resolvedOffer.email_code_sent_at) : 0;
                const cooldownRemainingSec = sentAtMs > 0
                    ? Math.max(0, Math.ceil((sentAtMs + EMAIL_CODE_RESEND_COOLDOWN_MS - Date.now()) / 1000))
                    : 0;

                const nextTournament35 = autoPayoutRes?.nextTournament35
                    || (resolvedOffer?.offer_type === 'ticket35'
                        ? await lookupNextKingsClub35Tournament(supabase)
                        : null);

                // For authenticated unverified-phone leads, recover their own phone number
                // from their matched meta_lead_ads_intake.encrypted_prefill so /hub/verify-phone
                // can prefill it cleanly even across browser/session switches (owner-only).
                let suggestedPhone = null;
                if (profile.phone_verified !== true) {
                    try {
                        const [{ openPrefillToken }, { hashEmailForCrm }] = await Promise.all([
                            import('../../../src/lib/signupPrefillToken.js'),
                            import('../../../src/lib/meta/conversionsApi.mjs'),
                        ]);
                        let intakeRow = null;
                        const { data: byUser } = await supabase
                            .from('meta_lead_ads_intake')
                            .select('encrypted_prefill')
                            .eq('matched_user_id', userId)
                            .not('encrypted_prefill', 'is', null)
                            .order('created_at', { ascending: false })
                            .limit(1)
                            .maybeSingle();
                        intakeRow = byUser || null;
                        if (!intakeRow?.encrypted_prefill && currentEmail) {
                            const emailHash = hashEmailForCrm(currentEmail);
                            if (emailHash) {
                                const { data: byEmail } = await supabase
                                    .from('meta_lead_ads_intake')
                                    .select('encrypted_prefill')
                                    .eq('email_sha256', emailHash)
                                    .not('encrypted_prefill', 'is', null)
                                    .order('created_at', { ascending: false })
                                    .limit(1)
                                    .maybeSingle();
                                intakeRow = byEmail || null;
                            }
                        }
                        if (intakeRow?.encrypted_prefill) {
                            const opened = openPrefillToken(intakeRow.encrypted_prefill);
                            if (opened?.phone) suggestedPhone = opened.phone;
                        }
                    } catch { /* non-blocking lead phone suggestion */ }
                }

                const deniedDuplicateAccount = Boolean(
                    resolvedOffer
                    && resolvedOffer.status === 'declined'
                    && ['duplicate_device', 'duplicate_identity'].includes(String(resolvedOffer.hold_reason || '').toLowerCase()),
                );

                // Self-heal: ensure the idempotent KingFish <-> player Messenger notice exists
                // even if an earlier first-attempt insert transiently failed.
                if (deniedDuplicateAccount) {
                    try {
                        await sendDuplicateAccountDenialMessengerNotice(supabase, {
                            userId,
                            offerType: resolvedOffer.offer_type || 'chips25',
                            reason: resolvedOffer.hold_reason || 'duplicate_device',
                        });
                    } catch { /* non-blocking self-heal */ }
                }

                return res.status(200).json({
                    ok: true,
                    userId,
                    emailMasked: maskEmailAddress(currentEmail),
                    emailVerified: profile.email_verified === true,
                    phoneVerified: profile.phone_verified === true,
                    needsAlias,
                    needsClubJoin,
                    ...(suggestedPhone ? { suggestedPhone } : {}),
                    ...(autoUnlocked ? { autoUnlocked: true, adOffer: autoPayoutRes, playUrl: autoPayoutRes?.playUrl || '/hub/club-arena/' } : {}),
                    ...(deniedDuplicateAccount ? { deniedDuplicateAccount: true } : {}),
                    offer: resolvedOffer ? {
                        offerType: resolvedOffer.offer_type,
                        status: resolvedOffer.status,
                        amount: Number(resolvedOffer.amount || 0),
                        holdReason: resolvedOffer.hold_reason || null,
                        ticketId: resolvedOffer.ticket_id || null,
                        expiresAt: resolvedOffer.expires_at || null,
                        emailBounceReason: resolvedOffer.email_bounce_reason || null,
                        cooldownRemainingSec,
                    } : null,
                    nextTournament35,
                });
            }

        // POST — either `resend` (with optional `newEmail` typo fix) or `verify_code`
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const action = typeof body.action === 'string' && body.action.trim()
            ? body.action.trim().toLowerCase()
            : (body.code ? 'verify_code' : 'resend');

        if (action !== 'verify_code' && action !== 'resend') {
            return res.status(400).json({ ok: false, error: 'Invalid Action' });
        }

        if (action === 'resend') {
            // [2026-12-21] Counted in the database, per verified account, before
            // the address is rewritten or anything is sent. The in-memory
            // limiter above starts at zero on every new server instance, the
            // 60 second cooldown below is skipped whenever `newEmail` changes
            // the address (and does not exist for an account with no offer
            // row), and every send makes a new code with five fresh guesses.
            // A counter that cannot be read refuses.
            const sendLimit = emailCodeSendLimit(userId);
            const counted = await countDurable(supabase, sendLimit.key, sendLimit);
            if (counted === 'error') {
                return res.status(503).json({ ok: false, error: 'Unable To Send A Code Right Now. Please Try Again.' });
            }
            if (counted !== 'ok') {
                res.setHeader('Retry-After', String(sendLimit.windowSeconds));
                return res.status(429).json({
                    ok: false,
                    error: 'Too Many Email Codes Requested. Please Try Again Later.',
                    retryAfter: sendLimit.windowSeconds,
                });
            }

            let targetEmail = currentEmail;
            let emailChanged = false;
            const rawNewEmail = typeof body.newEmail === 'string' ? body.newEmail.trim().toLowerCase() : '';

            if (rawNewEmail && rawNewEmail !== currentEmail) {
                if (profile.email_verified === true) {
                    return res.status(409).json({ ok: false, error: 'Your Email Address Is Already Verified.' });
                }
                if (rawNewEmail.length > 254 || !EMAIL_RE.test(rawNewEmail)) {
                    return res.status(400).json({ ok: false, error: 'Please Enter A Valid Email Address.' });
                }
                if (isDisposableEmail(rawNewEmail)) {
                    return res.status(400).json({ ok: false, error: 'Please Use A Real Personal Email Address (No Disposable Inboxes).' });
                }
                const { error: authUpdErr } = await supabase.auth.admin.updateUserById(userId, {
                    email: rawNewEmail,
                    email_confirm: false,
                });
                if (authUpdErr) {
                    const msg = String(authUpdErr.message || '').toLowerCase();
                    if (msg.includes('already') || msg.includes('exists') || msg.includes('duplicate')) {
                        return res.status(409).json({ ok: false, error: 'That Email Address Is Already Linked To Another Account.' });
                    }
                    return res.status(400).json({ ok: false, error: 'Could Not Update Email Address. Please Check The Spelling And Try Again.' });
                }
                await supabase
                    .from('profiles')
                    .update({ email: rawNewEmail })
                    .eq('id', userId);
                targetEmail = rawNewEmail;
                emailChanged = true;
            }

            if (!targetEmail || !EMAIL_RE.test(targetEmail)) {
                return res.status(400).json({ ok: false, error: 'No Valid Email Address On File. Enter Your Email To Receive A Code.' });
            }
            if (isDisposableEmail(targetEmail)) {
                return res.status(400).json({ ok: false, error: 'Disposable Email Addresses Cannot Unlock Free Club Offers.' });
            }

            // If the user fixed an email typo, re-match against Meta Lead Ads intake
            // so leads whose original Meta form email differed can bind their offer.
            if (emailChanged) {
                try {
                    const { lookupAndMatchLeadId } = await import('../../../src/lib/meta/capiReceipts.mjs');
                    await lookupAndMatchLeadId(supabase, { email: targetEmail, userId });
                } catch { /* non-blocking lead re-match */ }
            }

            // Ensure offer row exists if this account belongs to a Kings Club ad offer
            let { data: offerRow } = await supabase
                .from('club_invite_promo_offers')
                .select('offer_type, status, email_code_sent_at')
                .eq('user_id', userId)
                .maybeSingle();

            if (!offerRow) {
                const seeded = await seedKingsClubAdOffer(supabase, {
                    userId,
                    email: targetEmail,
                    clientIp: extractClientIp(req),
                });
                if (seeded?.seeded) {
                    offerRow = { offer_type: seeded.offerType, status: 'pending', email_code_sent_at: null };
                }
            }

            const sentAtMs = offerRow?.email_code_sent_at ? Date.parse(offerRow.email_code_sent_at) : 0;
            if (!emailChanged && sentAtMs > 0) {
                const remainingSec = Math.ceil((sentAtMs + EMAIL_CODE_RESEND_COOLDOWN_MS - Date.now()) / 1000);
                if (remainingSec > 0) {
                    return res.status(429).json({
                        ok: false,
                        error: `Please Wait ${remainingSec} Seconds Before Requesting Another Email Code.`,
                        retryAfter: remainingSec,
                    });
                }
            }

            const freshCode = generateSixDigitEmailCode();
            const codeHash = hashEmailVerifyCode({ userId, email: targetEmail, code: freshCode });
            const nowIso = new Date().toISOString();
            const expiresIso = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();

            if (offerRow) {
                const { error: storeErr } = await supabase
                    .from('club_invite_promo_offers')
                    .update({
                        email_code_hash: codeHash,
                        email_code_expires_at: expiresIso,
                        email_code_attempts: 0,
                        email_code_sent_at: nowIso,
                        ...(emailChanged ? { email_bounce_reason: null } : {}),
                        updated_at: nowIso,
                    })
                    .eq('user_id', userId);
                if (storeErr) {
                    return res.status(503).json({ ok: false, error: 'Unable To Save Verification Code Right Now. Please Try Again.' });
                }
            }

            const sendRes = await sendEmailVerification({
                userId,
                email: targetEmail,
                adOffer: offerRow?.offer_type || null,
                emailCode: offerRow ? freshCode : null,
                bypassHourlyDedupe: true,
            });
            if (!sendRes?.ok) {
                return res.status(502).json({ ok: false, error: 'Could Not Send Verification Email Right Now. Please Try Again.' });
            }

            return res.status(200).json({
                ok: true,
                sent: true,
                emailMasked: maskEmailAddress(targetEmail),
                emailChanged,
                cooldownSec: Math.round(EMAIL_CODE_RESEND_COOLDOWN_MS / 1000),
            });
        }

        // action === 'verify_code'
        const cleanCode = normalizeSixDigitEmailCode(body.code);
        if (!cleanCode) {
            return res.status(400).json({ ok: false, error: 'Please Enter The 6-Digit Code From Your Email.' });
        }

        const { data: offerRow, error: rowErr } = await supabase
            .from('club_invite_promo_offers')
            .select('offer_type, status, email_code_hash, email_code_expires_at, email_code_attempts')
            .eq('user_id', userId)
            .maybeSingle();
        if (rowErr) {
            return res.status(503).json({ ok: false, error: 'Unable To Verify Code Right Now. Please Try Again.' });
        }

        if (!offerRow?.email_code_hash || !offerRow?.email_code_expires_at) {
            return res.status(400).json({
                ok: false,
                expired: true,
                error: 'No Active Email Code Found. Tap Send New Code To Receive A Fresh 6-Digit Code.',
            });
        }

        if (Date.now() > Date.parse(offerRow.email_code_expires_at)) {
            return res.status(400).json({
                ok: false,
                expired: true,
                error: 'That Email Code Expired. Tap Send New Code For A Fresh 6-Digit Code.',
            });
        }

        const currentAttempts = Number(offerRow.email_code_attempts || 0);
        if (currentAttempts >= EMAIL_CODE_MAX_ATTEMPTS) {
            return res.status(429).json({
                ok: false,
                tooManyAttempts: true,
                error: 'Too Many Incorrect Attempts. Tap Send New Code To Get A Fresh 6-Digit Code.',
            });
        }

        // Increment attempts BEFORE comparison so no guess is ever free.
        const nextAttempts = currentAttempts + 1;
        const { error: incErr } = await supabase
            .from('club_invite_promo_offers')
            .update({ email_code_attempts: nextAttempts, updated_at: new Date().toISOString() })
            .eq('user_id', userId);
        if (incErr) {
            return res.status(503).json({ ok: false, error: 'Unable To Verify Code Right Now. Please Try Again.' });
        }

        const matched = verifyEmailVerifyCodeHash({
            userId,
            email: currentEmail,
            code: cleanCode,
            expectedHash: offerRow.email_code_hash,
        });
        if (!matched) {
            const remaining = Math.max(0, EMAIL_CODE_MAX_ATTEMPTS - nextAttempts);
            return res.status(400).json({
                ok: false,
                invalid: true,
                remainingAttempts: remaining,
                error: remaining > 0
                    ? `Invalid Email Code. ${remaining} Attempt${remaining === 1 ? '' : 's'} Remaining.`
                    : 'Too Many Incorrect Attempts. Tap Send New Code For A Fresh 6-Digit Code.',
            });
        }

        // Code matched! Stamp profiles.email_verified = true (fail closed).
        const { data: updatedProf, error: profUpdErr } = await supabase
            .from('profiles')
            .update({ email_verified: true })
            .eq('id', userId)
            .select('id');
        if (profUpdErr || !updatedProf || updatedProf.length === 0) {
            return res.status(503).json({ ok: false, error: 'Your Code Matched But We Could Not Save Verification. Please Try Again.' });
        }

        if (appMetadata?.email_ownership === 'unproven' || !emailConfirmedAt) {
            try {
                await supabase.auth.admin.updateUserById(userId, {
                    email_confirm: true,
                    app_metadata: { ...(appMetadata || {}), email_ownership: 'proven' },
                });
            } catch { /* non-blocking auth metadata sync */ }
        }

        try {
            await supabase
                .from('club_invite_promo_offers')
                .update({
                    email_code_hash: null,
                    email_code_expires_at: null,
                    email_code_attempts: 0,
                    email_bounce_reason: null,
                    updated_at: new Date().toISOString(),
                })
                .eq('user_id', userId);
        } catch { /* non-blocking code clear */ }

        let deviceId = deviceIdFromCookie;
        if (!deviceId) {
            try {
                const { readDeviceIdFromRequest } = await import('../../../src/lib/acquisition/deviceIdCookie.mjs');
                deviceId = readDeviceIdFromRequest(req);
            } catch { /* non-blocking device cookie read */ }
        }
        let adOffer = await attemptKingsClubAdOfferAutoPayout(supabase, {
            userId,
            explicitOffer: offerRow.offer_type,
            email: currentEmail,
            deviceId,
            clientIp: extractClientIp(req),
        });
        // The reserved offer can still wait on a screen name or a club. The signup
        // door (as in /api/email/verify) decides for itself and pays once.
        if (adOffer?.success !== true && offerRow.offer_type === 'chips25') {
            const { data: bonus, error: bonusErr } = await supabase.rpc('fn_ca_kingfish_signup_bonus', { p_user_id: userId });
            if (bonusErr) console.warn('[verify-code] fn_ca_kingfish_signup_bonus failed:', bonusErr.message);
            else if (bonus?.success === true && bonus?.status === 'granted') {
                adOffer = { success: true, status: 'auto_issued', offerType: 'chips25', amount: Number(bonus.amount || 25), playUrl: '/hub/club-arena/' };
            }
        }

        return res.status(200).json({
            ok: true,
            verified: true,
            adOffer,
            nextTournament35: adOffer?.nextTournament35 || null,
            playUrl: adOffer?.playUrl || '/hub/club-arena/',
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return undefined;
        try { reportApiError(err, req); } catch { /* ignore */ }
        if (!res.headersSent) {
            return res.status(500).json({ ok: false, error: 'Unable To Verify Email Code Right Now.' });
        }
        return undefined;
    }
}
