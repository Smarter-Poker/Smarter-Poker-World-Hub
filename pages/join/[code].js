/**
 * /join/<code> - a player's personal invite link.
 *
 * Binds the same signed signup referral /auth/signup?ref= uses (first link
 * wins, 30 days), then opens the signup form. Preview crawlers bind nothing.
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
    const rawParam = Array.isArray(params?.code) ? params.code[0] : params?.code;
    const upperCode = typeof rawParam === 'string' ? rawParam.trim().toUpperCase() : '';
    if (!upperCode) return { notFound: true };

    const code = normalizePlayerInviteCode(rawParam);
    const preview = isLinkPreviewBot(req?.headers?.['user-agent']);
    if (code) {
        let referral;
        try {
            referral = preview ? await resolveSignupReferralCode(code) : await bindSignupReferral(req, res, code);
        } catch (error) {
            // Could not look it up is not "no such player": the form reads ref= again.
            console.warn('[join] invite lookup failed:', error?.message || error);
            return { props: { alias: null, signupHref: playerInviteSignupHref(code), preview } };
        }
        if (referral) {
            return { props: { alias: referral.alias || null, signupHref: signupHrefForBinding(referral), preview } };
        }
    }

    const growthTableCodeRe = /^(?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{3,16}$/i;
    const sixCharClockRe = /^[A-Z0-9]{6}$/;
    let shouldRedirectToTableScan = growthTableCodeRe.test(upperCode);
    if (
        !shouldRedirectToTableScan &&
        sixCharClockRe.test(upperCode) &&
        typeof process !== 'undefined' &&
        Boolean(process?.env?.SUPABASE_SECRET_KEY || process?.env?.SUPABASE_SERVICE_ROLE_KEY)
    ) {
        try {
            const { getServiceSupabase } = await import('../../src/lib/apiSupabase.js');
            const adm = getServiceSupabase();
            if (adm && typeof adm.from === 'function') {
                const [clockRes, leadRes] = await Promise.all([
                    Promise.resolve(
                        adm.from('growth_live_clocks').select('table_code').eq('table_code', upperCode).maybeSingle()
                    ).catch(() => ({ data: null })),
                    Promise.resolve(
                        adm.from('growth_captured_leads').select('table_code').eq('table_code', upperCode).maybeSingle()
                    ).catch(() => ({ data: null })),
                ]);
                shouldRedirectToTableScan = Boolean(clockRes?.data?.table_code || leadRes?.data?.table_code);
            }
        } catch {
            shouldRedirectToTableScan = false;
        }
    }

    if (shouldRedirectToTableScan) {
        return {
            redirect: {
                destination: `/table-scan/${encodeURIComponent(upperCode)}`,
                permanent: false,
            },
        };
    }

    return { notFound: true };
}

export default function PlayerInviteLanding({ alias, signupHref, preview }) {
    const router = useRouter();
    useEffect(() => {
        recordFirstTouch();
        if (!preview) router.replace(signupHref);
    }, [preview, router, signupHref]);

    const title = alias ? `${alias} Invited You To Smarter.Poker` : 'You Were Invited To Smarter.Poker';
    const description = 'Accept Your Friend Invite To Join Smarter.Poker For Free GTO Training, Private Poker Clubs And Live Poker Rooms.';
    return (
        <>
            <Head>
                <title>{title}</title>
                <meta name="description" content={description} />
                <meta property="og:type" content="website" />
                <meta property="og:site_name" content="Smarter.Poker" />
                <meta property="og:title" content={title} />
                <meta property="og:description" content={description} />
                <meta property="og:image" content="https://smarter.poker/images/og-card.jpg" />
                <meta name="twitter:card" content="summary_large_image" />
                <meta name="twitter:title" content={title} />
                <meta name="twitter:description" content={description} />
                <meta name="robots" content="noindex" />
            </Head>
            <BridgeInviteHandoff title="Friend Invitation" signupHref={signupHref} />
        </>
    );
}
