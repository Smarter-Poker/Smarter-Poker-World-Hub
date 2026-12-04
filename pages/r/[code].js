import { useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { normalizeArenaInviteCode, rememberArenaInvite } from '../../src/lib/growth/arenaReferral.mjs';

export async function getServerSideProps({ params }) {
    const code = normalizeArenaInviteCode(params?.code);
    if (!code) return { notFound: true };
    return { props: { code } };
}

export default function ArenaReferralLanding({ code }) {
    const router = useRouter();
    useEffect(() => {
        rememberArenaInvite(code);
        router.replace(`/auth/signup?invite=${encodeURIComponent(code)}`);
    }, [code, router]);

    return (
        <>
            <Head>
                <title>Friend Invite - Smarter.Poker</title>
            </Head>
            <main style={{
                minHeight: '100vh',
                background: '#05080d',
                color: 'var(--sd-white-ink, #f4f8ff)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 24,
                textAlign: 'center',
            }}
            >
                <div>
                    <h1 style={{ fontSize: 22, marginBottom: 8 }}>Friend Invite</h1>
                    <p style={{ color: 'var(--sd-silver, #bdd0e2)' }}>Taking You To Sign Up</p>
                    <p>
                        <a href={`/auth/signup?invite=${encodeURIComponent(code)}`} style={{ color: 'var(--sd-ice, #86daff)' }}>
                            Continue To Sign Up
                        </a>
                    </p>
                </div>
            </main>
        </>
    );
}
