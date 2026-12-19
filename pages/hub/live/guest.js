import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { getAuthUser } from '../../../src/lib/authUtils';

const GoLiveModal = dynamic(() => import('../../../src/components/social/GoLiveModal'), {
    ssr: false,
});

export default function GuestJoinPage() {
    const router = useRouter();
    const { room, invite } = router.query;
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);
        const authUser = getAuthUser();
        setUser(authUser);
        setLoading(false);
    }, []);

    if (!isClient || loading || !router.isReady) {
        return <div style={{ background: '#000', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>Loading...</div>;
    }

    if (!user) {
        return (
            <div style={{ background: '#000', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                <p>Please Log In To Join The Broadcast.</p>
            </div>
        );
    }

    if (!room || !invite) {
        return (
            <div style={{ background: '#000', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                <p>Invalid Invite Link.</p>
            </div>
        );
    }

    return (
        <>
            <Head>
                <title>Join As Guest | Smarter.Poker</title>
                <meta name="description" content="Join a live Smarter.Poker broadcast stream as a guest speaker or poker panelist directly from your browser." />
                <link rel="canonical" href="https://smarter.poker/hub/live/guest" />
            </Head>
            <div style={{ minHeight: '100vh', background: '#050505', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
                <GoLiveModal 
                    isOpen={true} 
                    onClose={() => router.push('/hub')} 
                    user={user} 
                    guestMode={true} 
                    initialRoomId={room} 
                    initialInviteCode={invite} 
                />
            </div>
        </>
    );
}

export async function getServerSideProps() {
    return { props: {} };
}

