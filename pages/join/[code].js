/**
 * /join/<code> — personal player invite landing.
 *
 * Binds the same signup referral cookie /auth/signup?ref= uses, then sends
 * the visitor to signup with that code. Preview crawlers are not counted.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { BridgeInviteHandoff } from '../../src/components/landing/BridgeAuthShell';
import { isLinkPreviewBot } from '../../src/lib/clubInvite';
import { bindSignupReferral, resolveSignupReferralCode, signupHrefForBinding } from '../../src/lib/signupReferralBinding';
import { normalizePlayerInviteCode, playerInviteSignupHref } from '../../src/lib/growth/playerInviteLink.mjs';
import { recordFirstTouch } from '../../src/lib/acquisition/firstTouch.mjs';

export async function getServerSideProps({ params, req, res }) {
    res.setHeader('Cache-Control', 'private, no-store');
    const code = normalizePlayerInviteCode(params?.code);
    if (!code) return { notFound: true };
    const preview = isLinkPreviewBot(req.headers['user-agent']);
    let referral = null;
    try {
        referral = preview
            ? await resolveSignupReferralCode(code)
            : await bindSignupReferral(req, res, code);
    } catch {
        referral = null;
    }
    if (!referral) return { notFound: true };
    return {
        props: {
            code: referral.playerNumber || referral.code,
            alias: referral.alias || null,
            signupHref: signupHrefForBinding(referral) || playerInviteSignupHref(code),
            preview,
        },
    };
}

export default function PlayerInviteLanding({ code, alias, signupHref, preview }) {
    const router = useRouter();
    useEffect(() => {
        try { recordFirstTouch(); } catch { /* attribution is optional */ }
        if (preview) return;
        router.replace(signupHref);
    }, [preview, router, signupHref]);

    const title = alias ? `${alias} Invited You To Smarter.Poker` : 'You Were Invited To Smarter.Poker';
    return (
        <>
            <Head>
                <title>{title}</title>
                <meta name="description" content="Join Smarter.Poker With A Friend Invite. Every Player Gets 500+ Free Diamonds When They Sign Up." />
                <meta property="og:type" content="website" />
                <meta property="og:site_name" content="Smarter.Poker" />
                <meta property="og:title" content={title} />
                <meta property="og:description" content="Join Smarter.Poker With A Friend Invite. Every Player Gets 500+ Free Diamonds When They Sign Up." />
                <meta property="og:image" content="https://smarter.poker/images/og-card.jpg" />
                <meta name="robots" content="noindex" />
            </Head>
            <BridgeInviteHandoff title="Friend Invitation" signupHref={signupHref} />
            <p style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>{code}</p>
        </>
    );
}
