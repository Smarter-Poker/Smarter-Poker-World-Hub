import Head from 'next/head';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import InviteFriendsCard from '../../src/components/growth/InviteFriendsCard';

export default function PokerArenaInvitesPage() {
    return (
        <>
            <Head>
                <title>Invite Friends - Poker Arena | Smarter.Poker</title>
                <meta name="description" content="Invite friends to Smarter.Poker Club Arena private poker clubs, free daily tournaments, and zero-rake practice tables." />
                <link rel="canonical" href="https://smarter.poker/hub/poker-arena" />
            </Head>
            <UniversalHeader />
            <main style={{
                minHeight: '100vh',
                background: '#05080d',
                padding: '96px 16px 32px',
                display: 'flex',
                justifyContent: 'center',
            }}
            >
                <div style={{ width: '100%', maxWidth: 560 }}>
                    <p style={{ margin: '0 0 8px', color: 'var(--sd-silver-dim, #9fbacc)', fontSize: 13 }}>
                        Poker Arena
                    </p>
                    <InviteFriendsCard />
                    <p style={{ margin: '16px 0 0' }}>
                        <a href="/hub/club-arena" style={{ color: 'var(--sd-ice, #86daff)', fontWeight: 700 }}>
                            Open Poker Arena
                        </a>
                    </p>
                </div>
            </main>
        </>
    );
}
