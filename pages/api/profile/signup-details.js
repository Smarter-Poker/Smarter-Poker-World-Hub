import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { readSignupReferralBinding, clearSignupReferralBinding } from '../../../src/lib/signupReferralBinding';
import { signupReferralMetadata, referralDestination } from '../../../src/lib/signupReferralAccount.mjs';
import { bindArenaInvite } from '../../../src/lib/growth/growthServer.mjs';
import * as clubInviteLib from '../../../src/lib/clubInvite';
const { isSafeRelativePath, claimInvite, autoJoinInvitedClub } = clubInviteLib;
import { chosenIdentity, mayBeginSocialSignup, socialProfileValues } from '../../../src/lib/signupProfileDetails.mjs';

import { signupAliasAvailable } from '../../../src/lib/signupAlias.mjs';
import { settleReferralWithFraud } from '../../../src/lib/growth/settleReferralWithFraud.mjs';

const PROFILE_COLUMNS = 'city,state,country,birth_year,username';

// The RPCs return business outcomes inside a successful HTTP response.
async function applySocialReferral(db, accountId, token, referral, admission) {
    if (referral.kind === 'arena') {
        const { ok, result } = await bindArenaInvite(db, { userId: accountId, code: referral.code, accessToken: token });
        if (ok && result?.ok) return null;
        if (ok && result?.reason === 'already_referred') {
            const { data, error } = await db.from('arena_invites').select('code').eq('referee_id', accountId).maybeSingle();
            if (!error && data?.code) return data.code === referral.code ? null : 'An Earlier Arena Referral Is Already On Your Account.';
        }
        if (ok && ['self_referral', 'unknown_code', 'invalid_code'].includes(result?.reason)) return 'This Arena Invite Could Not Be Applied To Your Account.';
        throw new Error('Arena Invite Could Not Be Saved');
    }
    if (referral.kind === 'club') {
        const claimed = await claimInvite(token, referral);
        if (claimed?.first_wins) return 'An Earlier Invite To This Club Is Already On Your Account.';
        if (claimed?.status === 'blocked' || ['self_referral', 'invalid_code', 'expired', 'club_unavailable'].includes(claimed?.code)) {
            return 'This Club Invite Could Not Be Applied To Your Account.';
        }
        if (!claimed?.success) throw new Error('Club Invite Could Not Be Claimed');
        if (typeof autoJoinInvitedClub === 'function') {
            const clubNum = claimed?.club?.club_id ?? referral.clubNumber;
            const clubId = claimed?.club?.id || null;
            if (clubNum != null || clubId) {
                try {
                    const joined = await autoJoinInvitedClub(token, {
                        clubId,
                        clubNumber: clubNum,
                        referralCode: referral.playerNumber || null,
                        userId: accountId,
                    });
                    if (joined?.success === true && ['active', 'approved', 'automatic'].includes(joined.status)) {
                        admission.confirmed = true;
                        await import('../../../src/lib/push/fastClubJoin.mjs')
                            .then(({ afterJoin }) => afterJoin(db, accountId, clubId))
                            .catch(() => console.warn('[JoinPush] Dispatch deferred'));
                    }

                } catch {
                    /* non-blocking: club join page retries idempotently */
                }
            }
        }
    }
    const data = await settleReferralWithFraud(db, accountId);
    const error = null;
    if (error) throw new Error('Referral Could Not Be Recorded');
    if (data?.reason === 'self_referral') return 'You Cannot Apply Your Own Referral Code.';
    if (data?.reason === 'award_refused' && data.referrer_id) return 'Your Referral Was Recorded. The Full Referral Reward Has Not Been Granted.';
    if (!data?.ok || data.reason === 'no_referral') throw new Error('Referral Could Not Be Confirmed');
    return null;
}


/** Complete the caller's month-precision profile. Pending enrollment is server-owned. */
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    try {
        const db = getSupabaseAdmin();
        const { user: caller, error: authError, status } = await getServerUserWithFallback(req, db);
        if (status === 503) return res.status(503).json({ error: 'Your Session Could Not Be Checked. Please Try Again.' });
        if (authError || !caller || caller.id !== req.body?.accountId) {
            return res.status(401).json({ error: 'Please Sign In To Finish Your Profile' });
        }
        const { data, error: lookupError } = await db.auth.admin.getUserById(caller.id);
        if (lookupError || !data?.user) throw new Error('Account Read Failed');
        const account = data.user;
        const membership = account.app_metadata || {};
        if (!['google', 'facebook'].includes(membership.provider)) {
            return res.status(403).json({ error: 'This Signup Step Is For A New Social Account' });
        }
        if (membership.signup_profile_details_completed === true) {
            const completedReferral = membership.signup_referral || readSignupReferralBinding(req) || null;
            const rawCompletedNext = membership.signup_profile_next || req.body.next;
            const safeCompletedNext = isSafeRelativePath(rawCompletedNext) && !/^\/auth(?:\/|\?|$)/.test(rawCompletedNext) ? rawCompletedNext : '/hub';
            const completedNext = referralDestination(safeCompletedNext, completedReferral);
            let completedAlias = account.user_metadata?.username || account.user_metadata?.poker_alias || null;
            if (!completedAlias && completedReferral?.kind === 'club') {
                try {
                    const { data: prof } = await db.from('profiles').select('username').eq('id', caller.id).maybeSingle();
                    if (prof?.username) completedAlias = prof.username;
                } catch { /* non-blocking */ }
            }
            return res.status(200).json({
                success: true,
                completed: true,
                referralNotice: membership.signup_referral_notice || null,
                ...(completedReferral ? { referral: completedReferral } : {}),
                ...(completedAlias ? { username: completedAlias } : {}),
                next: completedNext,
            });
        }
        if (membership.signup_profile_details_pending !== true && !mayBeginSocialSignup(account)) {
            return res.status(403).json({ error: 'Use Edit Profile To Change An Existing Account' });
        }
        const previouslyBound = membership.signup_referral || null;
        const cookie = readSignupReferralBinding(req);
        const referral = previouslyBound || cookie;
        // Read only: who referred this account, without starting Step 2 for one nobody referred.
        if (req.body.action === 'referral') return res.status(200).json({ success: true, referral: referral ? { code: referral.code, kind: referral.kind } : null });
        if (req.body.referralExpected && String(req.body.referralExpected).toUpperCase() !== String(referral?.code || '').toUpperCase()) {
            return res.status(409).json({ error: 'Your Referral Could Not Be Confirmed. Please Check Your Original Signup Link.' });
        }
        const rawNext = membership.signup_profile_next || req.body.next;
        const safeNext = isSafeRelativePath(rawNext) && !/^\/auth(?:\/|\?|$)/.test(rawNext) ? rawNext : '/hub';
        const next = referralDestination(safeNext, referral);
        if (req.body.action === 'begin') {
            if (membership.signup_profile_details_pending !== true || (referral && !previouslyBound)) {
                const { error } = await db.auth.admin.updateUserById(caller.id, {
                    ...(referral ? { user_metadata: signupReferralMetadata(referral) } : {}),
                    app_metadata: { signup_profile_details_pending: true, signup_profile_next: next, ...(referral ? { signup_referral: referral } : {}) },
                });
                if (error) throw new Error('Signup Could Not Be Resumed');
            }
            // The referrer is now on the account, so record the referral now, as an
            // email signup does. Until 2026-12-22 it was recorded only when Step 2 was
            // finished: 6 of 46 Google and Facebook referrals were never on record.
            // It joins nobody and pays nobody before phone, email and club are true.
            if (referral && referral.kind !== 'arena') {
                let recordError = null;
                try { await settleReferralWithFraud(db, caller.id); } catch (err) { recordError = err; }
                // The database records it again on the phone, the join and the next app open.
                if (recordError) console.warn('[Referral] Not Recorded At Signup:', recordError.message || recordError);
            }
            // Do NOT auto-join the club during action:'begin' (Dan, 2026-12-19):
            // players must pick their Poker Alias and Avatar on Step 2 before
            // joining Kings Club so no placeholder Player... handle joins or alerts the host.
            if (cookie && referral?.code === cookie.code) clearSignupReferralBinding(res);
            // The name and portrait they already play under, if they chose any.
            let chosen = null;
            try {
                const { data: held } = await db.from('profiles').select('username,arena_avatar_url').eq('id', caller.id).maybeSingle();
                chosen = chosenIdentity(held);
            } catch { /* the form suggests a name instead */ }
            return res.status(200).json({ success: true, referral, next, ...(chosen ? { chosen } : {}) });
        }
        const { error, profile, metadata } = socialProfileValues(req.body);
        if (error) return res.status(400).json({ error });
        const aliasConflict = () => res.status(409).json({ code: 'alias_taken', error: 'Poker Alias Not Available. Choose Another.' });
        if (!await signupAliasAvailable(db, req.body.pokerAlias, caller.id)) return aliasConflict();
        // The signup trigger creates the profile with a null birth_year. Elect the first
        // submitted year/location in the existing row. A concurrent request may only finish
        // that same profile. The uncollected day is never part of either write.
        const { data: saved, error: profileError } = await db.from('profiles').update(profile)
            .eq('id', caller.id).is('birth_year', null).select('id').maybeSingle();
        if (profileError?.code === '23505' && /username/i.test(profileError.message || '')) return aliasConflict();
        if (profileError) throw new Error('Profile Save Failed');
        if (!saved) {
            const { data: prior, error: priorError } = await db.from('profiles').select(PROFILE_COLUMNS).eq('id', caller.id).maybeSingle();
            if (priorError || !prior) throw new Error('Profile Read Failed');
            if (Object.keys(prior).some(key => key in profile && profile[key] !== prior[key])) {
                return res.status(409).json({ error: 'Review The Details Already Saved For Your Account And Confirm Again.', prior });
            }
        }
        // Bind before settlement. A failed grant or claim leaves the exact account-bound
        // referral pending. Existing settlement RPCs own eligibility and idempotency.
        let referralNotice = null;
        const admission = { confirmed: false };
        if (referral) {
            const { error: bindError } = await db.auth.admin.updateUserById(caller.id, {
                user_metadata: signupReferralMetadata(referral), app_metadata: { signup_referral: referral },
            });
            if (bindError) throw new Error('Referral Could Not Be Saved');
            const token = (req.headers.authorization || '').replace(/^Bearer /i, '');
            referralNotice = await applySocialReferral(db, caller.id, token, referral, admission);
        }
        const { error: metadataError } = await db.auth.admin.updateUserById(caller.id, {
            user_metadata: metadata,
            app_metadata: { signup_profile_details_completed: true, signup_profile_details_pending: false,
                signup_profile_next: null, ...(referralNotice ? { signup_referral_notice: referralNotice } : {}), signup_terms_confirmed_at: new Date().toISOString() },
        });
        if (metadataError) throw new Error('Signup Details Save Failed');
        if (cookie && referral?.code === cookie.code) clearSignupReferralBinding(res);
        // Queue the ticket silently. The membership receipt notifies the host.
        if (referral?.kind === 'club' && referral?.code) {
            try {
                const { recordClubInviteSignup } = await import('../../../src/lib/acquisition/hostInviteTicketAlert.mjs');
                const { readMetaCookiesFromRequest } = await import('../../../src/lib/meta/capiServer.mjs');
                const { attr } = readMetaCookiesFromRequest(req);
                const fullName = account.user_metadata?.full_name || account.user_metadata?.name || '';
                const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
                const resolvedAuthProvider = (
                    (typeof account.app_metadata?.provider === 'string' && account.app_metadata.provider.trim())
                    || (Array.isArray(account.identities) && account.identities[0]?.provider)
                    || membership.provider
                    || 'oauth'
                );
                const chosenAlias = profile?.username || req.body?.pokerAlias || '';
                await recordClubInviteSignup(db, {
                    userId: caller.id,
                    email: account.email || '',
                    firstName: account.user_metadata?.first_name || parts[0] || '',
                    lastName: account.user_metadata?.last_name || parts.slice(1).join(' ') || '',
                    username: chosenAlias,
                    inviteCode: referral.code,
                    clubId: referral.clubId || undefined,
                    inviterId: referral.inviterId || referral.referredBy || undefined,
                    authMethod: resolvedAuthProvider,
                    utm: attr || null,
                    phoneVerified: false,
                });
                // Seed bound Kings Club ad offer (25 Chips or 35 Ticket) so auto-payout
                // triggers automatically once BOTH phone and email are verified — and fire
                // immediately if this player already verified both before completing Step 2.
                try {
                    const [
                        { seedKingsClubAdOffer, attemptKingsClubAdOfferAutoPayout },
                        { readDeviceIdFromRequest, isVerifiedGoogleOAuthUser, isVerifiedFacebookOAuthUser },
                    ] = await Promise.all([
                        import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs'),
                        import('../../../src/lib/acquisition/deviceIdCookie.mjs'),
                    ]);
                    // Verified Google / Facebook OAuth accounts or players arriving from a signed
                    // email-inbox link (?p= token with emailProven: true matching account.email)
                    // already proved inbox ownership — auto-stamp profiles.email_verified.
                    let emailAutoVerified = isVerifiedGoogleOAuthUser(account) || isVerifiedFacebookOAuthUser(account);
                    if (!emailAutoVerified && account.email) {
                        try {
                            const { readEmailProvenFromRequest, clearEmailProvenCookie } = await import('../../../src/lib/signupPrefillToken.js');
                            const provenEmail = readEmailProvenFromRequest(req);
                            if (provenEmail && provenEmail === String(account.email).trim().toLowerCase()) {
                                emailAutoVerified = true;
                                clearEmailProvenCookie(res);
                            }
                        } catch { /* non-blocking email-proven cookie check */ }
                    }
                    if (emailAutoVerified) {
                        try {
                            await db
                                .from('profiles')
                                .update({ email_verified: true })
                                .eq('id', caller.id)
                                .neq('email_verified', true);
                        } catch { /* non-blocking email_verified stamp */ }
                    }
                    const fwdHeader = req.headers?.['x-forwarded-for'];
                    const clientIp = typeof fwdHeader === 'string' && fwdHeader.trim()
                        ? fwdHeader.split(',')[0].trim()
                        : String(req.socket?.remoteAddress || '').trim();
                    const deviceId = readDeviceIdFromRequest(req);
                    const seededOffer = await seedKingsClubAdOffer(db, {
                        userId: caller.id,
                        offerType: referral.adOffer || account.user_metadata?.club_invite_offer || null,
                        inviteCode: referral.code,
                        adId: referral.adId || account.user_metadata?.club_invite_ad_id || null,
                        formId: referral.formId || account.user_metadata?.club_invite_form_id || null,
                        utmCampaign: attr?.utmCampaign || account.user_metadata?.acquisition_utm_campaign || null,
                        utmContent: attr?.utmContent || account.user_metadata?.acquisition_utm_content || null,
                        email: account.email || '',
                        clientIp,
                    });
                    if (seededOffer?.seeded) {
                        await attemptKingsClubAdOfferAutoPayout(db, {
                            userId: caller.id,
                            explicitOffer: seededOffer.offerType,
                            email: account.email || '',
                            deviceId,
                            clientIp,
                        });
                    }
                } catch { /* non-blocking ad offer seed/payout */ }
                if (admission.confirmed) {
                    // Automatic in-app welcome message from the club host so the new player
                    // immediately sees a warm greeting and 1-tap link into the club lobby.
                    try {
                        const { notify } = await import('../../../src/lib/notify.js');
                        const hostLabel = referral.inviterAlias || 'KingFish';
                        const clubTitle = referral.clubName || 'KINGS CLUB';
                        await notify(db, {
                            userId: caller.id,
                            type: 'club_invite_joined',
                            title: `Welcome To ${clubTitle}, ${chosenAlias || 'Player'}!`,
                            body: `${hostLabel} Welcomed You To ${clubTitle}. Tap To Open The Club Lobby And Claim Your Seat.`,
                            url: next && next.startsWith('/hub/club-arena') ? next : '/hub/club-arena',
                            tag: `club_host_welcome:${caller.id}:${referral.code}`,
                            data: { club_code: referral.code, host_alias: hostLabel, source: 'club_host_auto_welcome' },
                        });
                    } catch { /* welcome notification never blocks signup completion */ }
                    // Fire deduplicated server-side Meta CAPI KingsClubJoined event once
                    // the player has chosen their Poker Alias + Avatar and joined Kings Club.
                    if (String(referral.clubNumber || '') === '25450' || /^kings\s+club$/i.test(String(referral.clubName || ''))) {
                        try {
                            const { sendMetaActivationEvent } = await import('../../../src/lib/meta/conversionsApi.mjs');
                            const { readMetaCookiesFromRequest: readMetaReq, extractClientIp } = await import('../../../src/lib/meta/capiServer.mjs');
                            const { claimMetaConversionReceipt, markMetaConversionReceiptSent, lookupAndMatchLeadId } = await import('../../../src/lib/meta/capiReceipts.mjs');
                            const metaCtx = readMetaReq(req);
                            const kcEventId = `kc_join_${caller.id}_25450`;
                            let kcLeadId = metaCtx?.attr?.leadId || '';
                            if (!kcLeadId && typeof lookupAndMatchLeadId === 'function') {
                                try {
                                    kcLeadId = await lookupAndMatchLeadId(db, {
                                        email: account.email || '',
                                        phone: account.phone || profile?.phone || '',
                                        userId: caller.id,
                                    }) || '';
                                } catch { /* non-blocking lead_id lookup */ }
                            }
                            const kcClaim = await claimMetaConversionReceipt(db, {
                                userId: caller.id,
                                eventName: 'KingsClubJoined',
                                dedupeKey: kcEventId,
                                eventId: kcEventId,
                                leadId: kcLeadId || undefined,
                            });
                            if (kcClaim.claimed) {
                                const kcRes = await sendMetaActivationEvent({
                                    eventName: 'KingsClubJoined',
                                    eventId: kcEventId,
                                    userId: caller.id,
                                    email: account.email || '',
                                    phone: account.phone || profile?.phone || undefined,
                                    firstName: account.user_metadata?.first_name || parts[0] || '',
                                    lastName: account.user_metadata?.last_name || parts.slice(1).join(' ') || '',
                                    city: profile?.city || '',
                                    state: profile?.state || '',
                                    country: profile?.country || '',
                                    leadId: kcLeadId || undefined,
                                    clientIp: extractClientIp(req),
                                    userAgent: String(req.headers?.['user-agent'] || ''),
                                    fbp: metaCtx?.fbp || '',
                                    fbc: metaCtx?.fbc || '',
                                    fbclid: metaCtx?.attr?.fbclid || '',
                                    eventSourceUrl: 'https://smarter.poker/auth/signup',
                                    customData: { club_number: '25450', invite_code: referral.code, auth_method: membership.provider || 'oauth' },
                                });
                                if (kcRes?.sent === true) {
                                    await markMetaConversionReceiptSent(db, {
                                        userId: caller.id,
                                        eventName: 'KingsClubJoined',
                                        dedupeKey: kcEventId,
                                    });
                                }
                            }
                        } catch { /* non-blocking CAPI signal */ }
                    }
                }
            } catch {
                /* ticket tracking never blocks signup completion */
            }
        }
        return res.status(200).json({ success: true, next, referralNotice });
    } catch {
        return res.status(503).json({ error: 'Your Profile Could Not Be Saved. Please Try Again.' });
    }
}
