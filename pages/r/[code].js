import { useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { BridgeInviteHandoff } from '../../src/components/landing/BridgeAuthShell';
import { normalizeArenaInviteCode, rememberArenaInvite } from '../../src/lib/growth/arenaReferral.mjs';

import { isLinkPreviewBot } from '../../src/lib/clubInvite';
import { bindSignupReferral, resolveSignupReferralCode, signupHrefForBinding } from '../../src/lib/signupReferralBinding';

export async function getServerSideProps({ params, req, res }) {
    res.setHeader('Cache-Control', 'private, no-store');
    const code = normalizeArenaInviteCode(params?.code);
    if (!code) return { notFound: true };
    const preview = isLinkPreviewBot(req.headers['user-agent']);
    const referral = preview ? await resolveSignupReferralCode(code, 'arena') : await bindSignupReferral(req, res, code, 'arena');
    if (!referral) return { notFound: true };
    return { props: { arenaCode: referral.kind === 'arena' ? referral.code : null, signupHref: signupHrefForBinding(referral), preview } };
}

export default function ArenaReferralLanding({ arenaCode, signupHref, preview }) {
    const router = useRouter();
    useEffect(() => {
        if (preview) return;
        if (arenaCode) rememberArenaInvite(arenaCode);
        router.replace(signupHref);
    }, [arenaCode, signupHref, preview, router]);

    return (
        <>
            <Head>
                <title>Friend Invite - Smarter.Poker</title>
            </Head>
            <BridgeInviteHandoff title="Friend Invitation" signupHref={signupHref} />
        </>
    );
}
