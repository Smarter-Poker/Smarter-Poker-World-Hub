import { academyCounts } from '../src/content/academy/publicCounts.mjs';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../src/components/seo/SEOHead';
import { trackSeoFunnelEvent } from '../src/lib/seo/seoFunnelTelemetry';

const RECOVERY_ROUTES = [
    {
        title: 'Daily GTO Spot Of The Day',
        subtitle: 'Solve Today\'s Free Solver-Backed Poker Spot & Share Your Score Grid',
        href: '/daily-spot',
        badge: 'Updated Daily',
    },
    {
        title: 'Zero-To-Hero Poker Academy',
        subtitle: 'Always-Free 5-Phase, 20-Course, 100-Lesson Interactive Course & Certificate',
        href: '/hub/poker-academy',
        badge: 'Always Free',
    },
    {
        title: 'The Felt Lab 6-Max Practice Table',
        subtitle: 'Playable 6-Max Coaching Table With Step-By-Step Training Wheels',
        href: '/hub/training/academy/felt-lab',
        badge: 'Playable Lab',
    },
    {
        title: 'Bilingual Poker Lingo Dictionary',
        subtitle: `${academyCounts.glossary} Poker Terms & Hand Rankings In English, Spanish & Portuguese`,
        href: '/hub/poker-academy/lingo',
        badge: 'EN · ES · PT',
    },
    {
        title: 'Universal Search Directory',
        subtitle: 'Instant Search Across All 400+ Calculators, Hands, Rules & Guides',
        href: '/search',
        badge: 'Search Hub',
    },
    {
        title: 'All Free Poker Tools & Solvers',
        subtitle: '52 Interactive Calculators, ICM Solvers & GTO Range Tools',
        href: '/tools',
        badge: 'Tools Hub',
    },
    {
        title: 'Poker Odds Calculator',
        subtitle: 'Instant Holdem & Omaha Equity Engine',
        href: '/tools/poker-odds-calculator',
        badge: 'Free Tool',
    },
    {
        title: 'Preflop Range Matrix',
        subtitle: 'Interactive 169-Hand GTO Preflop Charts',
        href: '/tools/preflop-ranges',
        badge: 'GTO Matrix',
    },
    {
        title: 'Pre-Flop Hand Matchups',
        subtitle: '25 Canonical All-In Equity & Flop Texture Guides (AA Vs KK, AKs Vs QQ)',
        href: '/learn/matchups',
        badge: '25 Matchups',
    },
    {
        title: 'Poker Position Strategy Hub',
        subtitle: '9-Max & 6-Max Seat-By-Seat GTO RFI %, 3-Bet % & Winrates',
        href: '/learn/positions',
        badge: '9 Positions',
    },
    {
        title: 'Tournament Series Guides',
        subtitle: '10 Major Festival Blueprints: WSOP, WPT, MSPT, Wynn & Borgata',
        href: '/poker-series/guides',
        badge: '10 Series',
    },
    {
        title: '169 Starting Hand Guides',
        subtitle: 'Combinatorics, 100BB Ranges & Head-To-Head Matchups',
        href: '/learn/hands',
        badge: 'Encyclopedia',
    },
    {
        title: 'Official Poker Rules & TDA',
        subtitle: '30 Casino Floor Rulings, Showdown Order & Chip Rules',
        href: '/rules',
        badge: '30 Rules',
    },
    {
        title: 'Poker Variants & Mixed Games',
        subtitle: '15 Complete Game Guides: Holdem, PLO, Short Deck & Stud',
        href: '/games',
        badge: '15 Games',
    },
    {
        title: 'Poker Hand Rankings Chart',
        subtitle: '5-Card & 7-Card Combinatorics, Short Deck & Lowball',
        href: '/learn/poker-hand-rankings',
        badge: 'Cheat Sheet',
    },
    {
        title: 'Regional Poker Market Guides',
        subtitle: '12 US Destination Guides: Vegas, LA, Texas & Florida',
        href: '/poker-rooms/guides',
        badge: '12 Markets',
    },
    {
        title: 'Live Poker Rooms Directory',
        subtitle: 'Listed Poker Rooms, Cash Games & Daily Schedules',
        href: '/hub/poker-near-me/lobby',
        badge: 'Live Directory',
    },
    {
        title: 'Poker Industry Research Hub',
        subtitle: '15 Research Pages On Rake, ICM, PKO & Tokes',
        href: '/research',
        badge: '15 Studies',
    },
    {
        title: 'Daily Freerolls',
        subtitle: 'Free Daily Tournaments With Zero Deposit Required',
        href: '/freerolls',
        badge: 'Free Prizes',
    },
    {
        title: 'Poker Video Library',
        subtitle: 'Curated Cash Game Streams, Final Tables & Pro Profiles',
        href: '/hub/video-library',
        badge: 'Watch Free',
    },
    {
        title: 'Club Arena Free Games',
        subtitle: 'Play Free Texas Holdem, PLO & Tournaments In Your Browser',
        href: '/hub/club-arena',
        badge: 'Play Free',
    },
    {
        title: 'Poker Math Formulas Hub',
        subtitle: '15 Core GTO & ICM Equations With LaTeX Proofs & Worked Examples',
        href: '/learn/formulas',
        badge: '15 Formulas',
    },
    {
        title: 'Live Poker Rooms & Corridors',
        subtitle: '10 Airport Travel Corridors, 6 Game-Format Directories & State Taxes',
        href: '/poker-rooms',
        badge: 'Geo Hubs',
    },
    {
        title: '20-Scenario Decision Matrix',
        subtitle: 'Quantitative Best-X-For-Y Poker Software & Market Recommendations',
        href: '/compare/decision-matrix',
        badge: 'Best X For Y',
    },
    {
        title: '2026 Annual Poker Whitepaper',
        subtitle: 'Flagship Live & Online Industry Report, Benchmarks & Entity Facts',
        href: '/research/annual-state-of-poker-2026',
        badge: '2026 Report',
    },
    {
        title: 'Canonical Entity Fact Sheet',
        subtitle: 'Verified Platform Ground-Truth Ledger & 4 E-E-A-T Research Desks',
        href: '/facts',
        badge: 'Verified Facts',
    },
];

const isClubArenaHref = (href) =>
    typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

export default function Custom404() {
    const router = useRouter();
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        if (typeof window === 'undefined') return;
        trackSeoFunnelEvent('seo_404_hit', {
            path: window.location.pathname || '',
            referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
        });
    }, []);

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const trimmed = searchQuery.trim();
        if (trimmed) {
            router.push(`/hub/poker-near-me/lobby?q=${encodeURIComponent(trimmed)}`);
        } else {
            router.push('/hub/poker-near-me/lobby');
        }
    };

    return (
        <div
            style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'radial-gradient(circle at 50% 20%, #111827 0%, #0a0a12 70%)',
                color: '#fff',
                fontFamily: 'var(--font-inter), Inter, sans-serif',
                padding: '32px 16px',
            }}
        >
            <SEOHead
                title="Page Not Found"
                description="The Requested Page Could Not Be Found. Search Live Poker Rooms Or Jump Directly To Our Free GTO Poker Calculators And Directories."
                noindex={true}
            />
            <div style={{ maxWidth: 680, width: '100%', textAlign: 'center' }}>
                <div
                    style={{
                        display: 'inline-block',
                        padding: '6px 14px',
                        borderRadius: 999,
                        background: 'rgba(0, 212, 255, 0.12)',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        color: '#00D4FF',
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: 1.2,
                        textTransform: 'uppercase',
                        marginBottom: 16,
                    }}
                >
                    HTTP 404 Error
                </div>
                <h1
                    style={{
                        fontSize: 56,
                        fontWeight: 800,
                        margin: '0 0 12px',
                        color: '#00D4FF',
                        letterSpacing: '-0.02em',
                    }}
                >
                    Page Not Found
                </h1>
                <p
                    style={{
                        fontSize: 16,
                        lineHeight: 1.6,
                        color: 'rgba(255, 255, 255, 0.72)',
                        maxWidth: 520,
                        margin: '0 auto 28px',
                    }}
                >
                    The Table Or Tournament Page You Requested Has Moved Or Ended. Search Live Poker Rooms Below Or Explore Our Top Destinations.
                </p>

                <form
                    onSubmit={handleSearchSubmit}
                    role="search"
                    aria-label="Search Live Poker Rooms And Tools"
                    style={{
                        display: 'flex',
                        gap: 10,
                        maxWidth: 540,
                        margin: '0 auto 32px',
                    }}
                >
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                        placeholder="Search Poker Rooms, Cities, Or States..."
                        aria-label="Search Poker Rooms, Cities, Or States"
                        style={{
                            flex: 1,
                            padding: '13px 16px',
                            borderRadius: 10,
                            border: '1px solid rgba(255, 255, 255, 0.18)',
                            background: 'rgba(15, 23, 42, 0.85)',
                            color: '#fff',
                            fontSize: 16,
                            outline: 'none',
                        }}
                    />
                    <button
                        type="submit"
                        style={{
                            padding: '13px 22px',
                            borderRadius: 10,
                            border: 'none',
                            background: '#00D4FF',
                            color: '#000',
                            fontWeight: 700,
                            fontSize: 15,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        Search Rooms
                    </button>
                </form>

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                        gap: 14,
                        textAlign: 'left',
                        marginBottom: 28,
                    }}
                >
                    {RECOVERY_ROUTES.map((item) => {
                        const CardTag = isClubArenaHref(item.href) ? 'a' : Link;
                        return (
                        <CardTag
                            key={item.href}
                            href={item.href}
                            style={{
                                display: 'block',
                                padding: '16px 18px',
                                borderRadius: 12,
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                textDecoration: 'none',
                                color: '#fff',
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 6,
                                }}
                            >
                                <span style={{ fontWeight: 700, fontSize: 15, color: '#fff' }}>
                                    {item.title}
                                </span>
                                <span
                                    style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        padding: '3px 8px',
                                        borderRadius: 6,
                                        background: 'rgba(0, 212, 255, 0.14)',
                                        color: '#00D4FF',
                                    }}
                                >
                                    {item.badge}
                                </span>
                            </div>
                            <div style={{ fontSize: 13, color: 'rgba(255, 255, 255, 0.65)' }}>
                                {item.subtitle}
                            </div>
                        </CardTag>
                        );
                    })}
                </div>

                <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        data-testid="404-free-account-rescue-cta"
                        onClick={() => {
                            trackSeoFunnelEvent('seo_404_rescue_signup_clicked', { path: router?.asPath || '/404' });
                            if (typeof window !== 'undefined') {
                                window.dispatchEvent(
                                    new CustomEvent('sp:open-quick-signup', {
                                        detail: {
                                            source: '404-organic-rescue',
                                            unlockKey: '404-organic-rescue',
                                            context: '404-organic-rescue',
                                            redirectPath: '/hub',
                                            title: 'Create Your Free Account & Claim 500 Diamonds',
                                        },
                                    })
                                );
                            }
                        }}
                        style={{
                            display: 'inline-block',
                            padding: '12px 28px',
                            background: '#00D4FF',
                            color: '#000',
                            border: 'none',
                            borderRadius: 8,
                            fontWeight: 800,
                            fontSize: 15,
                            cursor: 'pointer',
                        }}
                    >
                        Create Free Account (500 Diamonds)
                    </button>
                    <Link
                        href="/daily-tournaments"
                        style={{
                            display: 'inline-block',
                            padding: '12px 24px',
                            background: 'rgba(255, 255, 255, 0.07)',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            color: '#fff',
                            textDecoration: 'none',
                            borderRadius: 8,
                            fontWeight: 600,
                            fontSize: 15,
                        }}
                    >
                        Daily Tournaments
                    </Link>
                    <Link
                        href="/club-commander"
                        style={{
                            display: 'inline-block',
                            padding: '12px 24px',
                            background: 'rgba(255, 255, 255, 0.07)',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            color: '#fff',
                            textDecoration: 'none',
                            borderRadius: 8,
                            fontWeight: 600,
                            fontSize: 15,
                        }}
                    >
                        Club Commander
                    </Link>
                    <Link
                        href="/hub"
                        style={{
                            display: 'inline-block',
                            padding: '12px 24px',
                            background: 'rgba(255, 255, 255, 0.07)',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            color: '#fff',
                            textDecoration: 'none',
                            borderRadius: 8,
                            fontWeight: 600,
                            fontSize: 15,
                        }}
                    >
                        Go To World Hub
                    </Link>
                </div>
            </div>
        </div>
    );
}
