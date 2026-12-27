import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import InviteFriendsCard from '../../src/components/growth/InviteFriendsCard';

export default function PokerArenaInvitesPage() {
    return (
        <>
            <SEOHead
                title="Invite Friends To Poker Arena"
                description="Invite Friends To Smarter.Poker Poker Arena Private Clubs, Free Daily Tournaments, And Practice Tables. No Buy-In Necessary."
                canonical="/hub/poker-arena"
            />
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
                    <h1 style={{ margin: '0 0 8px', color: 'var(--sd-white, #f4f8ff)', fontSize: 28, lineHeight: 1.2 }}>
                        Invite Friends To Poker Arena
                    </h1>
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
