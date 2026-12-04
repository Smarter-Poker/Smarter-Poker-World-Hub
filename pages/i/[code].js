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
 *   - shows who invited them and to which club, with Create Account first;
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
    safeClubArenaPath,
} from '../../src/lib/clubInvite';
import { getSessionToken } from '../../src/lib/authUtils';

import styles from '../../styles/ClubInvite.module.css';

const ORIGIN = 'https://smarter.poker';

export async function getServerSideProps({ params, req, res }) {
    const code = normalizeInviteCode(String(params?.code || ''));
    if (!code) return { props: { invite: null, code: null } };

    const bot = isLinkPreviewBot(req.headers['user-agent']);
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

    // First link wins: only set the cookie when there is no live one already.
    if (!bot && !isInviteFresh(existing)) {
        res.setHeader(
            'Set-Cookie',
            `${CLUB_INVITE_COOKIE}=${encodeURIComponent(inviteCookieValue(code, Date.now()))}; Max-Age=${Math.floor(
                CLUB_INVITE_TTL_MS / 1000
            )}; Path=/; SameSite=Lax; Secure`
        );
    }
    res.setHeader('Cache-Control', 'private, no-store');

    return {
        props: {
            code,
            invite: {
                code: invite.code,
                joinPath: safeClubArenaPath(invite.join_path) || '/hub/club-arena/clubs-list',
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

export default function ClubInviteLanding({ invite, code }) {
    const [signedIn, setSignedIn] = useState(false);

    useEffect(() => {
        if (!invite) return;
        rememberInvite(invite.code);
        // A stored session token, not the cached header user: a signed-out
        // visitor with a stale header cache must still see Create Account.
        if (getSessionToken()) {
            setSignedIn(true);
            // Already a Smarter.Poker player: the club join page claims the
            // invite and admits them. replace() keeps Back sensible.
            window.location.replace(invite.joinPath);
        }
    }, [invite]);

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
                        <p className={styles.sub}>The Link May Be Mistyped Or The Club Is No Longer Available.</p>
                        <a href="/hub/club-arena/clubs-list" className={styles.primary}>Browse Clubs</a>
                    </div>
                </div>
            </main>
        );
    }

    const { club, inviter } = invite;
    const signupHref =
        `/auth/signup?invite=${encodeURIComponent(invite.code)}` +
        (inviter.playerNumber ? `&ref=${encodeURIComponent(inviter.playerNumber)}` : '') +
        `&redirect=${encodeURIComponent(invite.joinPath)}`;
    const loginHref = signupHref.replace('/auth/signup?', '/auth/login?');
    const pageUrl = `${ORIGIN}/i/${code}`;
    const ogImage = `${ORIGIN}/api/og/club-invite?code=${encodeURIComponent(code)}`;
    const headline = inviteHeadline(inviter.alias, club.name);
    const description = inviteDescription(club.figureLines, club.clubNumber);

    return (
        <main className={styles.page}>
            <Head>
                <title>{headline}</title>
                <meta name="description" content={description} />
                <meta name="robots" content="noindex" />
                <link key="canonical" rel="canonical" href={pageUrl} />
                <meta key="og-type" property="og:type" content="website" />
                <meta key="og-site-name" property="og:site_name" content="Smarter.Poker" />
                <meta key="og-url" property="og:url" content={pageUrl} />
                <meta key="og-title" property="og:title" content={headline} />
                <meta key="og-description" property="og:description" content={description} />
                <meta key="og-image" property="og:image" content={ogImage} />
                <meta key="og-image-width" property="og:image:width" content="1200" />
                <meta key="og-image-height" property="og:image:height" content="630" />
                <meta key="og-image-type" property="og:image:type" content="image/png" />
                <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
                <meta key="twitter-title" name="twitter:title" content={headline} />
                <meta key="twitter-description" name="twitter:description" content={description} />
                <meta key="twitter-image" name="twitter:image" content={ogImage} />
            </Head>

            <article className={styles.ticket}>
                <header className={styles.mast}>
                    <span className={styles.wordmark}>Smarter.Poker</span>
                    <span>Club Invitation</span>
                </header>
                <section className={styles.hero}>
                    <div className={styles.medal}>
                        <img src={club.logoUrl || '/brand/smarter-poker-crest.webp'} alt=""
                            onError={(event) => {
                                const image = event.currentTarget;
                                if (image.getAttribute('src') !== '/brand/smarter-poker-crest.webp') {
                                    image.src = '/brand/smarter-poker-crest.webp';
                                }
                            }} />
                    </div>
                    <div className={styles.identity}>
                        <p className={styles.kicker}><strong>{inviter.alias}</strong> Invited You To Join</p>
                        <h1 className={styles.title}>{club.name}</h1>
                        {club.description && <p className={styles.desc}>{club.description}</p>}
                    </div>
                </section>
                <div className={styles.panel}>
                    {signedIn ? <p role="status">Taking You To The Club...</p> : (
                        <>
                            <h2 className={styles.heading}>Join The Club</h2>
                            <p className={styles.sub}>Create Your Free Account And Verify Your Phone To Join.</p>
                            <div className={styles.actions}>
                                <a href={signupHref} className={styles.primary}>Sign Up</a>
                                <a href={loginHref} className={styles.secondary}>Sign In</a>
                            </div>
                            {inviter.playerNumber && <p className={styles.referral}>Referral Number {inviter.playerNumber} Is Saved For You.</p>}
                        </>
                    )}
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
    );
}
