import SEOHead from '../../src/components/seo/SEOHead';
import Link from 'next/link';
import { hubCollectionSchema } from '../../src/lib/seo/hubPageSchema';

// AEO phase 3 (2026-09-17): this page had copy and no structured data.
const RULES_SCHEMA = hubCollectionSchema({
  pageType: 'WebPage',
  path: '/legal/official-rules',
  name: 'Official Rules | Smarter.Poker',
  description:
    'The Official Rules For Smarter.Poker Diamonds: Play-Money Virtual Currency With No Cash Value, No Prize Redemption, And Transfers Only Between Users.',
  trail: [['Official Rules', '/legal/official-rules']],
});

export default function OfficialRules() {
    return (
        <>
            <SEOHead
                title="Official Rules - Promotions & Contests"
                description="The Official Rules For Smarter.Poker Diamonds: Play-Money Virtual Currency With No Cash Value That Cannot Be Redeemed For Cash, Gift Cards, Or Prizes."
                canonical="/legal/official-rules"
              jsonLd={RULES_SCHEMA}
            />

            <div style={styles.container}>
                {/* Background Effects */}
                <div style={styles.backgroundGrid} />
                <div style={styles.glowEffect} />

                {/* Header */}
                <header style={styles.header}>
                    <Link href="/" style={styles.logo}>
                        <div style={styles.logoOrb} />
                        <span style={styles.logoText}>Smarter.Poker</span>
                    </Link>
                    <Link href="/terms" style={{ display: 'inline-block' }}>
                        <img src="/images/btn-back.png" alt="Back" style={{ height: 32 }}  loading="lazy" />
                    </Link>
                </header>

                {/* Main Content */}
                <main style={styles.main}>
                    <div style={styles.card}>
                        <div style={styles.content}>
                            <h1 style={styles.title}>Official Rules</h1>
                            <p style={styles.intro}>
                                Smarter.Poker Diamonds Are Play-Money Virtual Currency
                            </p>

                            <h2 style={styles.heading}>1. What Diamonds Are</h2>
                            <p style={styles.paragraph}>
                                Diamonds Are <strong>Play-Money Virtual Currency</strong> For Use Inside Smarter.Poker.
                                They Have <strong>No Cash Value</strong>. They Are Not A Sweepstakes Entry, A Prize,
                                Or A Cash Balance.
                            </p>
                            <ul style={styles.list}>
                                <li>Diamonds Cannot Be Redeemed For Cash, Cash-Out Prizes, Retailer Gift Cards, Or Tournament Buy-Ins</li>
                                <li>Diamonds Cannot Be Sold, Bought, Or Traded Between Users For Money</li>
                                <li>A User May Transfer Diamonds To Another User. That Transfer Is A Gift Of Play-Money, Not A Sale</li>
                                <li>The Platform May Sell Diamond Packages For In-Platform Use. Buying A Package Does Not Give Those Diamonds Cash Value</li>
                            </ul>

                            <h2 style={styles.heading}>2. Who May Hold An Account</h2>
                            <p style={styles.paragraph}>
                                Smarter.Poker Is Open To People Who Are At Least 18 Years Of Age. One Account Per Person.
                            </p>

                            <h2 style={styles.heading}>3. How Diamonds Are Used</h2>
                            <p style={styles.paragraph}>
                                Diamonds Can Be Earned Through Ordinary Platform Activity And Spent On In-Platform
                                Features Such As Training, Cosmetics, Club Shop Items, And VIP. They Cannot Buy
                                Physical Merchandise. None Of Those Uses Is A Wager, And None Of Them Pays Cash.
                            </p>
                            <p style={styles.paragraph}>
                                There Is No Mail-In Entry, No Alternative Method Of Entry, And No Prize Drawing.
                            </p>

                            <h2 style={styles.heading}>4. Transfers</h2>
                            <p style={styles.paragraph}>
                                Transfers Move Diamonds From One Account To Another Inside Smarter.Poker. They Do Not
                                Move Money. Users May Not Offer, Request, Or Accept Cash Or Anything Of Cash Value
                                In Exchange For A Transfer.
                            </p>

                            <h2 style={styles.heading}>5. No Cash-Out</h2>
                            <p style={styles.paragraph}>
                                Smarter.Poker Does Not Pay Cash, Gift Cards, Or Live-Event Entries For Diamonds.
                                Requests To Redeem Diamonds For Those Things Are Refused. Existing Diamond Balances
                                Stay On The Account As Play-Money.
                            </p>

                            <h2 style={styles.heading}>6. Changes</h2>
                            <ul style={styles.list}>
                                <li>Smarter.Poker May Change How Diamonds Are Earned Or Spent Inside The Platform</li>
                                <li>Those Changes Cannot Turn Diamonds Into Cash Or A Cash Equivalent</li>
                                <li>Fraudulent Activity Can End An Account</li>
                                <li>These Rules Sit With The Terms Of Service</li>
                            </ul>

                            <h2 style={styles.heading}>7. Contact</h2>
                            <p style={styles.paragraph}>
                                <strong>Smarter.Poker</strong><br />
                                Email: <a href="mailto:support@smarter.poker" style={styles.link}>Support@Smarter.Poker</a><br />
                                Website: <a href="https://smarter.poker" style={styles.link}>Https://Smarter.Poker</a>
                            </p>

                            <h2 style={styles.heading}>8. Governing Law</h2>
                            <p style={styles.paragraph}>
                                These Rules Are Governed By The Laws Of The State Of Illinois, Without Regard To
                                Conflict Of Law Principles. Disputes Are Resolved In The State Or Federal Courts
                                Located In Cook County, Illinois.
                            </p>
                        </div>

                        {/* Footer */}
                        <div style={styles.footer}>
                            <p style={styles.lastUpdated}>Last Updated: November 28, 2026</p>
                            <p style={styles.contact}>
                                Questions? Contact Us at{' '}
                                <a href="mailto:support@smarter.poker" style={styles.link}>
                                    Support@Smarter.Poker
                                </a>
                            </p>
                        </div>
                    </div>
                </main>
            </div>

            <style dangerouslySetInnerHTML={{ __html: `
                * {
                    box-sizing: border-box;
                    margin: 0;
                    padding: 0;
                }
                html, body {
                    background: #0a1628;
                    color: #e0e0e0;
                    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    min-height: 100vh;
                }
                a {
                    text-decoration: none;
                }
                ::selection {
                    background: rgba(0, 212, 255, 0.3);
                }
            ` }} />
        </>
    );
}

// Styles
const styles = {
    container: {
        minHeight: '100vh',
        position: 'relative',
        overflow: 'hidden',
    },
    backgroundGrid: {
        position: 'fixed',
        inset: 0,
        backgroundImage: `
            linear-gradient(rgba(0,212,255,0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0,212,255,0.03) 1px, transparent 1px)
        `,
        backgroundSize: '50px 50px',
        pointerEvents: 'none',
        zIndex: 0,
    },
    glowEffect: {
        position: 'fixed',
        top: '-20%',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '80%',
        height: '50%',
        background: 'radial-gradient(ellipse, rgba(0,212,255,0.1) 0%, transparent 70%)',
        pointerEvents: 'none',
        zIndex: 0,
    },
    header: {
        position: 'relative',
        zIndex: 10,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '24px 48px',
        borderBottom: '1px solid rgba(0,212,255,0.1)',
    },
    logo: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        textDecoration: 'none',
    },
    logoOrb: {
        width: '40px',
        height: '40px',
        borderRadius: '8px',
        background: 'linear-gradient(135deg, #0a1628, #1a2a4a)',
        border: '2px solid #00D4FF',
        boxShadow: '0 0 20px rgba(0,212,255,0.5)',
    },
    logoText: {
        fontSize: '24px',
        fontWeight: '700',
        color: '#fff',
    },
    backButton: {
        padding: '10px 20px',
        background: 'rgba(0,212,255,0.1)',
        border: '1px solid rgba(0,212,255,0.3)',
        borderRadius: '8px',
        color: '#00D4FF',
        fontSize: '14px',
        fontWeight: '500',
        cursor: 'pointer',
        transition: 'all 0.2s ease',
    },
    main: {
        position: 'relative',
        zIndex: 10,
        maxWidth: '1000px',
        margin: '0 auto',
        padding: '40px 24px',
    },
    card: {
        background: 'rgba(10, 22, 40, 0.8)',
        backdropFilter: 'blur(20px)',
        borderRadius: '20px',
        border: '1px solid rgba(0,212,255,0.2)',
        overflow: 'hidden',
    },
    content: {
        padding: '40px',
        maxHeight: '80vh',
        overflowY: 'auto',
    },
    title: {
        fontSize: '32px',
        fontWeight: '700',
        color: '#00D4FF',
        marginBottom: '16px',
        letterSpacing: '-0.02em',
    },
    intro: {
        fontSize: '16px',
        lineHeight: '1.7',
        color: 'rgba(255,255,255,0.7)',
        marginBottom: '32px',
        paddingBottom: '24px',
        borderBottom: '1px solid rgba(0,212,255,0.1)',
    },
    amoeBox: {
        marginBottom: '32px',
        padding: '24px',
        background: 'rgba(0,212,255,0.1)',
        border: '2px solid #00D4FF',
        borderRadius: '12px',
        textAlign: 'center',
    },
    amoeTitle: {
        fontSize: '20px',
        fontWeight: '700',
        color: '#00D4FF',
        marginBottom: '12px',
    },
    amoeText: {
        fontSize: '14px',
        lineHeight: '1.7',
        color: 'rgba(255,255,255,0.9)',
    },
    heading: {
        fontSize: '20px',
        fontWeight: '600',
        color: '#fff',
        marginTop: '32px',
        marginBottom: '12px',
    },
    subheading: {
        fontSize: '16px',
        fontWeight: '600',
        color: 'rgba(255,255,255,0.9)',
        marginTop: '20px',
        marginBottom: '10px',
    },
    paragraph: {
        fontSize: '15px',
        lineHeight: '1.8',
        color: 'rgba(255,255,255,0.7)',
        marginBottom: '16px',
    },
    list: {
        marginLeft: '24px',
        marginBottom: '16px',
        listStyle: 'disc',
        color: 'rgba(255,255,255,0.7)',
        fontSize: '15px',
        lineHeight: '2',
    },
    link: {
        color: '#00D4FF',
        textDecoration: 'underline',
    },
    table: {
        width: '100%',
        borderCollapse: 'collapse',
        marginBottom: '20px',
        marginTop: '12px',
    },
    tableHeader: {
        background: 'rgba(0,212,255,0.1)',
    },
    th: {
        padding: '12px 16px',
        textAlign: 'left',
        borderBottom: '1px solid rgba(0,212,255,0.2)',
        color: '#00D4FF',
        fontWeight: '600',
        fontSize: '14px',
    },
    tableRow: {
        borderBottom: '1px solid rgba(255,255,255,0.1)',
    },
    td: {
        padding: '12px 16px',
        fontSize: '14px',
        color: 'rgba(255,255,255,0.8)',
    },
    footer: {
        padding: '24px 40px',
        background: 'rgba(0,0,0,0.2)',
        borderTop: '1px solid rgba(0,212,255,0.1)',
        textAlign: 'center',
    },
    lastUpdated: {
        fontSize: '13px',
        color: 'rgba(255,255,255,0.4)',
        marginBottom: '8px',
    },
    contact: {
        fontSize: '14px',
        color: 'rgba(255,255,255,0.6)',
    },
};
