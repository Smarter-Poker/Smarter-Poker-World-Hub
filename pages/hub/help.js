/* ═══════════════════════════════════════════════════════════════════════════
   HELP & SUPPORT PAGE — User assistance and FAQs
   ═══════════════════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { guideForScreen, takeHelpOrigin } from '../../src/lib/guides/helpContext.mjs';
import SEOHead from '../../src/components/seo/SEOHead';
import Link from 'next/link';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import HubPageSummary from '../../src/components/seo/HubPageSummary';
import HubTrouble from '../../src/world/components/HubTrouble';
import TutorialLibrary from '../../src/components/help/TutorialLibrary';
import BusinessHubGuide from '../../src/components/help/BusinessHubGuide';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';

const C = {
    bg: '#071321',
    card: '#0d1f33',
    border: '#2b4663',
    text: '#f2f7ff',
    textSec: '#bdd0e2',
    accent: '#38bdf8',
};

export default function HelpPage() {
    const [menuOpen, setMenuOpen] = useState(false);
    const [expandedFaq, setExpandedFaq] = useState(null);
    // The guide for the screen Help was opened from, if one explains it. The
    // map loads only when there is an origin, so it costs other visits nothing.
    const [screenGuide, setScreenGuide] = useState(null);
    useEffect(() => {
        const origin = takeHelpOrigin();
        if (!origin) return undefined;
        let live = true;
        import('../../src/content/field-guides/screen-guides.json').then((mod) => {
            const found = guideForScreen(origin, mod.default || mod);
            if (live && found) setScreenGuide(found);
        }).catch(() => {});
        return () => { live = false; };
    }, []);

    const menuConfig = getMenuConfig('help', null, {}, {});

    const faqSections = [
        {
            title: 'Getting Started',
            questions: [
                {
                    q: 'How do I create an account?',
                    a: 'Click "Sign Up" on the homepage and enter your email, username, and password. You\'ll receive a verification email to activate your account.'
                },
                {
                    q: 'How do I customize my profile?',
                    a: 'Go to Settings → Account, then click "Edit Profile". You can update your avatar, bio, and display preferences.'
                },
                {
                    q: 'What is the Diamond economy?',
                    a: 'Diamonds are play-money virtual currency with no cash value. They cannot be redeemed for cash, gift cards, cash-out prizes, or tournament buy-ins. Players may transfer Diamonds to each other; a transfer is not a sale for cash. Optional purchases are separate from free play and do not improve reward chances. Funded Diamond games are not open for play yet.'
                }
            ]
        },
        {
            title: 'Social Features',
            questions: [
                {
                    q: 'How do I add friends?',
                    a: 'Visit the Friends page, search for users by username, and send a friend request. They\'ll receive a notification to accept.'
                },
                {
                    q: 'How do I send messages?',
                    a: 'Tap Inbox in the header, choose a friend, and start chatting. You can also send images and videos.'
                },
                {
                    q: 'Can I go live?',
                    a: 'Yes! Click the "Go Live" button on the social feed to start broadcasting. You can stream poker gameplay, tutorials, or just chat with the community.'
                }
            ]
        },
        {
            title: 'Training & Gameplay',
            questions: [
                {
                    q: 'What is GTO Training?',
                    a: 'Game Theory Optimal (GTO) training helps you learn mathematically sound poker strategies through interactive scenarios and AI-powered feedback.'
                },
                {
                    q: 'How do I join a tournament?',
                    a: 'Open Poker Arena, enter your club, and tap Tournaments. Choose an event, check the buy-in and start time, then tap Register.'
                },
                {
                    q: 'What is the Diamond Arena?',
                    a: 'Diamond Arena is a selection inside Poker Arena. It no longer has a page of its own. Open Poker Arena from the Hub and select Diamond Arena. Every player is automatically a member. Funded Diamond games are not open for play yet.'
                }
            ]
        },
        {
            title: 'Account & Security',
            questions: [
                {
                    q: 'How do I change my password?',
                    a: 'Go to Settings → Account → Account Security, then click "Change Password". You\'ll receive a password reset email.'
                },
                {
                    /* 2026-08-27: this said 2FA was "coming soon". It has shipped —
                       pages/auth/mfa.js, six /api/auth/mfa/* routes, and a toggle in
                       Settings. The help centre was talking users out of enabling a
                       security control that already exists, which is the one kind of
                       stale copy that makes accounts less safe. */
                    q: 'Is two-factor authentication available?',
                    a: 'Yes. Go to Settings → Account → Account Security and choose "Turn On Two-Factor Authentication". Codes are sent by text message to your verified phone number, and a device you trust is remembered for 30 days so you are not asked on every sign-in.'
                },
                {
                    q: 'How do I delete my account?',
                    a: 'Go to Settings → Data Export → Danger Zone. Please note that account deletion is permanent and cannot be undone.'
                }
            ]
        }
    ];

    return (
        <>
            <SEOHead
                title="Help Center - Support & FAQ"
                description="Get Help With Smarter.Poker Features. FAQ, Tutorials, And Live Support With Geeves, Your Poker Help Assistant."
                canonical="/hub/help"
            />

            <div style={{
                minHeight: '100vh', paddingBottom: 70, width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box',
                background: C.bg,
                fontFamily: 'Inter, -apple-system, sans-serif',
                paddingBottom: 80,
            }}>
                {/* Header */}
                <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} />
                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="right"
                    theme="dark"
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                {/* Page Title */}
                <div style={{
                    padding: '24px 20px',
                    borderBottom: `1px solid ${C.border}`,
                }}>
                    <h1 style={{
                        margin: 0,
                        fontSize: 28,
                        fontWeight: 700,
                        color: C.text,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                    }}>
                        Help & Support
                    </h1>
                    <p style={{
                        margin: '8px 0 0',
                        color: C.textSec,
                        fontSize: 15,
                    }}>
                        Find Answers To Common Questions And Get Support
                    </p>
                </div>

                <section aria-label="Guides" style={{ padding: '20px 20px 0' }}>
                    {screenGuide && (
                        <Link href={screenGuide.href} style={{
                            display: 'block',
                            textDecoration: 'none',
                            background: C.card,
                            border: `1px solid ${C.accent}`,
                            padding: '14px 16px',
                            marginBottom: 12,
                            color: C.text,
                        }}>
                            <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.accent, marginBottom: 4 }}>
                                Help For The Screen You Were On
                            </span>
                            <span style={{ fontSize: 15, fontWeight: 600 }}>{screenGuide.title}</span>
                        </Link>
                    )}
                    <p style={{ margin: 0, fontSize: 14, color: C.textSec }}>
                        Step-By-Step Guides For Every Screen, Calculator And Training Game:{' '}
                        <Link href="/guides" style={{ color: C.accent, fontWeight: 600 }}>Browse All Guides</Link>
                        {' · '}
                        <Link href="/guides/topics" style={{ color: C.accent, fontWeight: 600 }}>A To Z Index</Link>
                    </p>
                </section>

                <TutorialLibrary />
                <div style={{ padding: '0 20px' }}><HubTrouble source="help" /></div>

                <BusinessHubGuide />

                {/* Quick Contact Cards */}
                {/* id="contact" is load-bearing: the help hamburger menu has
                    always linked to /hub/help#contact, and this page carried no
                    id attributes at all, so the anchor resolved to nothing and
                    the row opened the FAQ at the top — the same place the FAQ
                    row above it went. See src/config/hamburgerMenus.js. */}
                <div id="contact" style={{
                    scrollMarginTop: 80,
                    padding: '20px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                    gap: 16,
                }}>
                    <Link href="/hub/messenger?chat=jarvis" style={{
                        textDecoration: 'none',
                        background: C.card,
                        border: `1px solid ${C.border}`,
                        borderRadius: 0,
                        padding: 20,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        transition: 'all 0.2s ease',
                    }}>
                        <div style={{
                            width: 48,
                            height: 48,
                            borderRadius: 0,
                            background: 'linear-gradient(135deg, #10b981, #059669)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 24,
                        }}>

                        </div>
                        <div>
                            <div style={{ color: C.text, fontWeight: 600, fontSize: 16, marginBottom: 4 }}>
                                Live Chat With Geeves
                            </div>
                            <div style={{ color: C.textSec, fontSize: 13 }}>
                                Your AI Support Assistant
                            </div>
                        </div>
                    </Link>

                    <a href="mailto:support@smarter.poker" style={{
                        textDecoration: 'none',
                        background: C.card,
                        border: `1px solid ${C.border}`,
                        borderRadius: 0,
                        padding: 20,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        transition: 'all 0.2s ease',
                    }}>
                        <div style={{
                            width: 48,
                            height: 48,
                            borderRadius: 0,
                            background: 'linear-gradient(135deg, #00D4FF, #0088cc)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 24,
                        }}>

                        </div>
                        <div>
                            <div style={{ color: C.text, fontWeight: 600, fontSize: 16, marginBottom: 4 }}>
                                Email Support
                            </div>
                            <div style={{ color: C.textSec, fontSize: 13 }}>
                                Support@Smarter.Poker
                            </div>
                        </div>
                    </a>
                </div>

                {/* FAQ Sections */}
                <div style={{ padding: '0 20px 40px' }}>
                    <h2 style={{
                        fontSize: 22,
                        fontWeight: 700,
                        color: C.text,
                        marginBottom: 20,
                    }}>
                        Frequently Asked Questions
                    </h2>

                    {faqSections.map((section, sectionIdx) => (
                        <div key={sectionIdx} style={{ marginBottom: 32 }}>
                            <h3 style={{
                                fontSize: 18,
                                fontWeight: 600,
                                color: C.accent,
                                marginBottom: 16,
                            }}>
                                {section.title}
                            </h3>

                            {section.questions.map((faq, faqIdx) => {
                                const faqId = `${sectionIdx}-${faqIdx}`;
                                const isExpanded = expandedFaq === faqId;

                                return (
                                    <div
                                        key={faqIdx}
                                        style={{
                                            background: C.card,
                                            border: `1px solid ${C.border}`,
                                            borderRadius: 0,
                                            marginBottom: 12,
                                            overflow: 'hidden',
                                        }}
                                    >
                                        <button
                                            onClick={() => setExpandedFaq(isExpanded ? null : faqId)}
                                            style={{
                                                width: '100%',
                                                padding: '16px 20px',
                                                background: 'none',
                                                border: 'none',
                                                color: C.text,
                                                fontSize: 15,
                                                fontWeight: 500,
                                                textAlign: 'left',
                                                cursor: 'pointer',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 12,
                                            }}
                                        >
                                            <span>{faq.q}</span>
                                            <span style={{
                                                transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                                                transition: 'transform 0.2s ease',
                                                fontSize: 12,
                                            }}>
                                                ▼
                                            </span>
                                        </button>

                                        {isExpanded && (
                                            <div style={{
                                                padding: '0 20px 20px',
                                                color: C.textSec,
                                                fontSize: 14,
                                                lineHeight: 1.6,
                                                borderTop: `1px solid ${C.border}`,
                                                paddingTop: 16,
                                            }}>
                                                {faq.a}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>

                {/* Additional Resources */}
                <div style={{
                    padding: '0 20px 40px',
                }}>
                    <h2 style={{
                        fontSize: 22,
                        fontWeight: 700,
                        color: C.text,
                        marginBottom: 20,
                    }}>
                        Additional Resources
                    </h2>

                    <div style={{
                        background: C.card,
                        border: `1px solid ${C.border}`,
                        borderRadius: 0,
                        padding: 20,
                    }}>
                        <div style={{ marginBottom: 16 }}>
                            <Link href="/terms" style={{
                                color: C.accent,
                                textDecoration: 'none',
                                fontSize: 15,
                                fontWeight: 500,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '12px 0',
                            }}>
                                Terms Of Service
                                <span style={{ marginLeft: 'auto', color: C.textSec }}>→</span>
                            </Link>
                        </div>
                        <div style={{ marginBottom: 16, borderTop: `1px solid ${C.border}`, paddingTop: 16 }}>
                            <Link href="/privacy" style={{
                                color: C.accent,
                                textDecoration: 'none',
                                fontSize: 15,
                                fontWeight: 500,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '12px 0',
                            }}>
                                Privacy Policy
                                <span style={{ marginLeft: 'auto', color: C.textSec }}>→</span>
                            </Link>
                        </div>
                        <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 16 }}>
                            <Link href="/hub/settings?section=account" style={{
                                color: C.accent,
                                textDecoration: 'none',
                                fontSize: 15,
                                fontWeight: 500,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '12px 0',
                            }}>
                                <span></span>
                                Account Settings
                                <span style={{ marginLeft: 'auto', color: C.textSec }}>→</span>
                            </Link>
                        </div>
                    </div>
                </div>

                <div style={{ padding: '0 20px 40px', maxWidth: 1080, margin: '0 auto' }}>
                    <SmarterAccountUnlockGate
                        variant="study-deck"
                        context="help-center"
                        redirectPath="/hub/help"
                    />
                </div>
            </div>
          {/* Server rendered: measured on production this page returned
              almost nothing to a crawler (AEO phase 3, 2026-09-17). */}
          <HubPageSummary page="help" />
        </>
    );
}
