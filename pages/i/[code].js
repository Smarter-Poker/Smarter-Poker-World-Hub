/**
 * /i/[code] - a player's Share & Invite link (Dan 2026-10-15)
 * ═══════════════════════════════════════════════════════════════════════════
 * One short code per player per club, so the person who sends the link is the
 * person credited. This page:
 *   - is server-rendered, so iMessage, WhatsApp, Discord, Telegram and the rest
 *     draw a preview card ("KingFish Invited You To The Felt Society", the club's
 *     logo, members and players playing) instead of a bare URL;
 *   - sets the first-party attribution cookie on the response (30 days, first
 *     link wins) and mirrors it to localStorage on the client;
 *   - opens the new signup form directly with the resolved, locked invite, or
 *     Sign In when the link was sent to an existing account (?member=1);
 *   - sends a player who is already signed in straight to the club's join page.
 *
 * Preview crawlers are not counted as opens.
 */
import { useEffect, useState } from 'react';
import Head from 'next/head';
import {
    CLUB_INVITE_COOKIE,
    CLUB_INVITE_TTL_MS,
    inviteCookieValue,
    inviteDescription,
    inviteFigureLines,
    inviteHeadline,
    isInviteFresh,
    isLinkPreviewBot,
    normalizeInviteCode,
    parseInviteCookieValue,
    readCookie,
    rememberInvite,
    resolveInviteServer,
} from '../../src/lib/clubInvite';
import {
    bindResolvedSignupReferral, enrichClubReferralHost, readSignupReferralBinding, referralFromResolvedClub, signupHrefForBinding, upgradeSignupReferralOffer,
} from '../../src/lib/signupReferralBinding';
import { getSessionToken } from '../../src/lib/authUtils';
// Route A personal links: the lead's details move into a short-lived cookie and
// this page redirects to its clean address, so no script ever sees them in a URL.
import { hasPrefillParams, searchWithoutPrefill, writePrefillCookie } from '../../src/lib/signupPrefill.mjs';

import { BridgeInviteHandoff } from '../../src/components/landing/BridgeAuthShell';
import { recordFirstTouch } from '../../src/lib/acquisition/firstTouch.mjs';
import styles from '../../styles/ClubInvite.module.css';

const ORIGIN = 'https://smarter.poker';

function mergeSafeInviteAttribution(href, safeSearch) {
    if (typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//') || !safeSearch) return href;
    try {
        const url = new URL(href, ORIGIN);
        const incoming = new URLSearchParams(String(safeSearch).replace(/^\?/, ''));
        for (const [key, val] of incoming.entries()) {
            if (!url.searchParams.has(key) && val) url.searchParams.set(key, val);
        }
        return `${url.pathname}${url.search}${url.hash}`;
    } catch {
        return href;
    }
}

export async function getServerSideProps({ params, req, res, query = {} }) {
    const code = normalizeInviteCode(String(params?.code || ''));
    if (!code) return { props: { invite: null, code: null } };

    const bot = isLinkPreviewBot(req.headers['user-agent']);
    // Link-preview bots (iMessage, WhatsApp, Facebook) render the clean OG card
    // directly with zero redirect hop and zero cookie, even on a personal prefill
    // link, because some messaging crawlers do not follow 307 redirects.
    if (!bot && hasPrefillParams(query)) {
        let decrypted = null;
        let writeEmailProven = null;
        const rawP = Array.isArray(query.p) ? query.p[0] : query.p;
        if (typeof rawP === 'string' && rawP.trim()) {
            try {
                const tokenMod = await import('../../src/lib/signupPrefillToken');
                decrypted = tokenMod.openPrefillToken(rawP);
                writeEmailProven = tokenMod.writeEmailProvenCookie;
            } catch {
                decrypted = null;
            }
        }
        writePrefillCookie(res, query, undefined, decrypted);
        if (decrypted?.emailProven === true && decrypted?.email && typeof writeEmailProven === 'function') {
            writeEmailProven(res, rawP);
        }
        if (!bot) {
        try {
            const { ensureDeviceIdCookie } = await import('../../src/lib/acquisition/deviceIdCookie.mjs');
            ensureDeviceIdCookie(req, res);
        } catch { /* non-blocking device cookie stamp */ }
    }
    res.setHeader('Cache-Control', 'private, no-store');
        return { redirect: { destination: `/i/${code}${searchWithoutPrefill(query, ['code'])}`, permanent: false } };
    }
    const existing = parseInviteCookieValue(readCookie(req.headers.cookie, CLUB_INVITE_COOKIE));
    // One click per person: a preview crawler, or a browser already carrying
    // this same code (a reload, a second tap), is not a new open.
    const countClick = !bot && existing?.code !== code;
    let invite = null;
    try {
        invite = await resolveInviteServer(code, { countClick });
    } catch (err) {
        console.warn('[club-invite] resolve failed:', err?.message || err);
    }
    if (!invite?.found) {
        res.setHeader('Cache-Control', 'no-store');
        return { props: { invite: null, code } };
    }

    if (countClick) {
        try {
            const [{ getSupabaseAdmin }, { readMetaCookiesFromRequest }, { encodeFunnelBrowserSessionHash }] = await Promise.all([
                import('../../lib/supabaseAdmin'),
                import('../../src/lib/meta/capiServer.mjs'),
                import('../../src/lib/acquisition/metaLeadPipelineSummary.mjs'),
            ]);
            const adminDb = typeof getSupabaseAdmin === 'function' ? getSupabaseAdmin() : null;
            if (adminDb) {
                const { attr } = readMetaCookiesFromRequest(req);
                const oneQ = (v) => (Array.isArray(v) ? v[0] : v);
                await adminDb.from('club_invite_funnel_events').insert({
                    invite_code: code,
                    step: 'click',
                    utm_source: String(oneQ(query?.utm_source) || attr?.utmSource || '').trim().slice(0, 64) || null,
                    utm_medium: String(oneQ(query?.utm_medium) || attr?.utmMedium || '').trim().slice(0, 64) || null,
                    utm_campaign: String(oneQ(query?.utm_campaign) || attr?.utmCampaign || '').trim().slice(0, 120) || null,
                    utm_content: String(oneQ(query?.utm_content) || attr?.utmContent || '').trim().slice(0, 120) || null,
                    session_hash: encodeFunnelBrowserSessionHash(req.headers['user-agent']),
                });
            }
        } catch {
            /* funnel click telemetry never blocks redirect */
        }
    }

    // Share previews use the clicked club. Attribution for a new account uses
    // the first verified referral, including a still-live pre-upgrade club invite.
    let clickedOffer = null;
    let clickedAdId = null;
    let forwardAttrSearch = '';
    try {
        const [offerMod, adminMod] = await Promise.all([
            import('../../src/lib/acquisition/kingsClubAdOffers.mjs'),
            import('../../lib/supabaseAdmin').catch(() => null),
        ]);
        if (!bot && typeof offerMod?.extractSafeAttributionSearch === 'function') {
            forwardAttrSearch = offerMod.extractSafeAttributionSearch(query);
        }
        const adminDb = typeof adminMod?.getSupabaseAdmin === 'function' ? adminMod.getSupabaseAdmin() : null;
        const resolvedOffer = await Promise.race([
            offerMod.resolveKingsClubAdOfferWithMap(adminDb, {
                offer: query?.offer,
                adId: query?.ad_id,
                utmCampaign: query?.utm_campaign,
                utmContent: query?.utm_content,
                utmSource: query?.utm_source,
                fbclid: query?.fbclid,
            }),
            new Promise((resolve) => setTimeout(() => resolve({
                offerType: offerMod.inferKingsClubAdOfferFromCampaign({
                    offer: query?.offer,
                    utmCampaign: query?.utm_campaign,
                    utmContent: query?.utm_content,
                    utmSource: query?.utm_source,
                    fbclid: query?.fbclid,
                }),
                adId: offerMod.extractMetaAdIdFromParams({
                    adId: query?.ad_id,
                    utmContent: query?.utm_content,
                }),
            }), 1200)),
        ]);
        clickedOffer = resolvedOffer?.offerType || null;
        clickedAdId = resolvedOffer?.adId || null;
    } catch {
        clickedOffer = null;
        clickedAdId = null;
    }
    const clickedReferral = referralFromResolvedClub(invite);
    let referral = clickedReferral;
    if (!bot && clickedReferral) {
        const bound = readSignupReferralBinding(req);
        if (bound) {
            referral = ((clickedOffer || clickedAdId) && bound.code === code && typeof upgradeSignupReferralOffer === 'function')
                ? upgradeSignupReferralOffer(req, res, { adOffer: clickedOffer, adId: clickedAdId })
                : bound;
        } else {
            const hasLegacy = isInviteFresh(existing);
            if (hasLegacy && existing.code !== code) {
                const previous = await resolveInviteServer(existing.code, { countClick: false });
                referral = referralFromResolvedClub(previous) || clickedReferral;
            }
            const firstSeen = hasLegacy && existing.code === referral.code ? existing.firstSeen : Date.now();
            const enriched = typeof enrichClubReferralHost === 'function' ? await enrichClubReferralHost(referral) : referral;
            const withOffer = (clickedOffer || clickedAdId)
                ? {
                    ...(enriched || referral),
                    ...(clickedOffer ? { adOffer: clickedOffer } : {}),
                    ...(clickedAdId ? { adId: clickedAdId } : {}),
                }
                : enriched;
            referral = bindResolvedSignupReferral(req, res, withOffer, firstSeen);
        }
    }
    if (!bot && referral?.kind === 'club' && (!isInviteFresh(existing) || existing.code !== referral.code)) {
        res.setHeader(
            'Set-Cookie',
            [
                ...[].concat(res.getHeader('Set-Cookie') || []),
                `${CLUB_INVITE_COOKIE}=${encodeURIComponent(inviteCookieValue(referral.code, referral.firstSeen))}; Max-Age=${Math.ceil((referral.firstSeen + CLUB_INVITE_TTL_MS - Date.now()) / 1000)}; Path=/; SameSite=Lax; Secure`,
            ]
        );
    }
    if (!bot) {
        try {
            const { ensureDeviceIdCookie } = await import('../../src/lib/acquisition/deviceIdCookie.mjs');
            ensureDeviceIdCookie(req, res);
        } catch { /* non-blocking device cookie stamp */ }
    }
    res.setHeader('Cache-Control', 'private, no-store');

    const signupHref = signupHrefForBinding(referral);
    const loginHref = signupHref?.replace('/auth/signup?', '/auth/login?') || null;
    // A link sent to someone who already has an account carries member=1: signed
    // out, they go to Sign In with the club kept, never to Create Account.
    const forMember = [].concat(query?.member)[0] === '1';

    const resolvedCardOffer = (referral?.adOffer === 'ticket35' || referral?.adOffer === 'chips25')
        ? referral.adOffer
        : ((clickedOffer === 'ticket35' || clickedOffer === 'chips25') ? clickedOffer : null);

    return {
        props: {
            code,
            preview: bot,
            signupHref,
            loginHref,
            entryHref: forMember ? loginHref : signupHref,
            forwardAttrSearch,
            adOffer: resolvedCardOffer,
            signupClubCode: referral?.kind === 'club' ? referral.code : null,
            invite: {
                code: invite.code,
                joinPath: clickedReferral?.joinPath || '/hub/club-arena/clubs-list',
                club: {
                    name: invite.club?.name || 'A Smarter.Poker Club',
                    clubNumber: invite.club?.club_id ?? null,
                    description: invite.club?.description || null,
                    logoUrl: invite.club?.logo_url || null,
                    figureLines: inviteFigureLines(invite.club),
                },
                inviter: {
                    alias: invite.inviter?.alias || 'A Club Member',
                    playerNumber: invite.inviter?.player_number || null,
                },
            },
        },
    };
}

export default function ClubInviteLanding({ invite, code, preview, signupHref, loginHref, entryHref: rawEntryHref, signupClubCode, forwardAttrSearch = '', adOffer = null }) {
    const entryHref = mergeSafeInviteAttribution(rawEntryHref, forwardAttrSearch);

    const [failedLogoUrl, setFailedLogoUrl] = useState(null);

    useEffect(() => {
        if (!invite || preview) return;
        // Record UTM / fbclid / referrer synchronously BEFORE replacing location so
        // ad attribution never loses the async _app.js dynamic-import race.
        try { recordFirstTouch(window); } catch { /* storage may be blocked */ }
        if (getSessionToken()) {
            rememberInvite(invite.code);
            window.location.replace(invite.joinPath);
            return;
        }
        if (entryHref) {
            if (signupClubCode) rememberInvite(signupClubCode);
            window.location.replace(entryHref);
        }
    }, [invite, preview, entryHref, signupClubCode]);

    if (!invite) {
        return (
            <main className={styles.page}>
                <Head>
                    <title>Invite Not Found | Smarter.Poker</title>
                    <meta name="robots" content="noindex" />
                </Head>
                <div className={styles.ticket}>
                    <div className={styles.panel}>
                        <h1 className={styles.title}>This Invite Did Not Work</h1>
                        <p className={styles.sub}>The Link May Be Mistyped Or The Club Is No Longer Available. You Can Still Create Your Free Account And Claim 500 Welcome Diamonds.</p>
                        <div className={styles.actions}>
                            <a href="/auth/signup" className={styles.primary} data-testid="invite-fallback-signup">Create Free Account (500 Welcome Diamonds)</a>
                            <a href="/hub/club-arena/clubs-list" className={styles.secondary}>Browse Clubs</a>
                        </div>
                    </div>
                </div>
            </main>
        );
    }

    const { club, inviter } = invite;
    const pageUrl = `${ORIGIN}/i/${code}`;
    const offerParam = adOffer === 'ticket35' || adOffer === 'chips25' ? `&offer=${encodeURIComponent(adOffer)}` : '';
    const ogImage = `${ORIGIN}/api/og/club-invite?code=${encodeURIComponent(code)}${offerParam}`;
    const forwarding = !preview && Boolean(signupHref);
    const baseHeadline = inviteHeadline(inviter.alias, club.name);
    const baseDescription = inviteDescription(club.figureLines, club.clubNumber);
    const headline = adOffer === 'ticket35'
        ? `Free 35 Ticket For Nightly $35K GTD - ${club.name} On Smarter.Poker`
        : adOffer === 'chips25'
            ? `25 Free Bankroll Builder Chips - ${club.name} On Smarter.Poker`
            : baseHeadline;
    const description = adOffer === 'ticket35'
        ? `${inviter.alias} Invited You To ${club.name} On Smarter.Poker. Create Your Free Account In Seconds To Claim Your Free Nightly $35K Tournament Ticket.`
        : adOffer === 'chips25'
            ? `${inviter.alias} Invited You To ${club.name} On Smarter.Poker. Create Your Free Account In Seconds To Unlock 25 Free Chips.`
            : baseDescription;

    return (
        <>
            <Head>
                <title>{headline}</title>
                <meta name="description" content={description} />
                <meta name="robots" content="noindex" />
                <link rel="preconnect" href="https://www.facebook.com" />
                <link rel="preconnect" href="https://graph.facebook.com" />
                <link rel="preconnect" href="https://kuklfnapbkmacvwxktbh.supabase.co" />
                <link key="canonical" rel="canonical" href={pageUrl} />
                <meta key="og-type" property="og:type" content="website" />
                <meta key="og-site-name" property="og:site_name" content="Smarter.Poker" />
                <meta key="og-url" property="og:url" content={pageUrl} />
                <meta key="og-title" property="og:title" content={headline} />
                <meta key="og-description" property="og:description" content={description} />
                <meta key="og-image" property="og:image" content={ogImage} />
                <meta key="og-image-alt" property="og:image:alt" content={headline} />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="og-image-type" property="og:image:type" content="image/png" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-title" name="twitter:title" content={headline} />
                <meta key="twitter-description" name="twitter:description" content={description} />
                <meta key="twitter-image" name="twitter:image" content={ogImage} />
            </Head>

            {forwarding ? <BridgeInviteHandoff title="Club Invitation" signupHref={entryHref} label={entryHref === loginHref ? 'Continue To Sign In' : undefined} /> : (
                <main className={styles.page}>
                    <article className={styles.ticket}>
                        <header className={styles.mast}>
                            <span className={styles.wordmark}>Smarter.Poker</span>
                            <span>Club Invitation</span>
                        </header>
                        <section className={styles.hero}>
                            {failedLogoUrl !== club.logoUrl && club.logoUrl ? (
                                <div className={styles.medal}>
                                    <img src={club.logoUrl} alt="" onError={() => setFailedLogoUrl(club.logoUrl)} />
                                </div>
                            ) : null}
                            <div className={styles.identity}>
                                <p className={styles.kicker}><strong>{inviter.alias}</strong> Invited You To Join</p>
                                <h1 className={styles.title}>{club.name}</h1>
                                {club.description && <p className={styles.desc}>{club.description}</p>}
                            </div>
                        </section>
                        <div className={styles.panel}>
                            {signupHref ? (
                                <>
                                    <h2 className={styles.heading}>Join The Club</h2>
                                    <p className={styles.sub}>Create Your Free Account And Verify Your Phone To Join.</p>
                                    <div className={styles.actions}>
                                        <a href={signupHref} className={styles.primary}>Sign Up</a>
                                        <a href={loginHref} className={styles.secondary}>Sign In</a>
                                    </div>
                                    {inviter.playerNumber && <p className={styles.referral}>Referral Number {inviter.playerNumber} Is Saved For You.</p>}
                                </>
                            ) : <p role="status">This Referral Could Not Be Verified. Please Ask The Sender For A New Link.</p>}
                        </div>
                        {(club.clubNumber || club.figureLines.length > 0) && (
                            <footer className={styles.details}>
                                <div className={styles.detailHead}>
                                    <h2>Club Details</h2>
                                    {club.clubNumber && <span>Club ID: {club.clubNumber}</span>}
                                </div>
                                <ul>{club.figureLines.map((line) => <li key={line}>{line}</li>)}</ul>
                            </footer>
                        )}
                    </article>
                </main>
            )}
        </>
    );
}
