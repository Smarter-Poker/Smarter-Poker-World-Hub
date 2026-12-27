/* ═══════════════════════════════════════════════════════════════════════════
   HELP & SUPPORT PAGE — User assistance and FAQs
   ═══════════════════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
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
import { openSearch } from '../../src/lib/hub/openSearch.mjs';
import styles from '../../src/components/help/HelpPage.module.css';

/** One tap to open, and a link to anything inside it opens it too. */
function Part({ id, title, note, children }) {
    const part = useRef(null);
    useEffect(() => {
        const reveal = () => {
            const name = decodeURIComponent(window.location.hash.slice(1));
            const target = name && part.current?.querySelector('#' + CSS.escape(name));
            if (name !== id && !target) return;
            part.current.open = true;
            (target || part.current).scrollIntoView({ block: 'start' });
        };
        reveal();
        window.addEventListener('hashchange', reveal);
        return () => window.removeEventListener('hashchange', reveal);
    }, [id]);
    return (
        <details ref={part} id={id} className={styles.part} data-help-part={id}>
            <summary><h2>{title}</h2><small>{note}</small></summary>
            <div>{children}</div>
        </details>
    );
}

export default function HelpPage() {
    const [menuOpen, setMenuOpen] = useState(false);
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
                    q: 'How Do I Create An Account?',
                    a: 'Click "Sign Up" on the homepage and enter your email, username, and password. You\'ll receive a verification email to activate your account.'
                },
                {
                    q: 'How Do I Customize My Profile?',
                    a: 'Go to Settings → Account, then click "Edit Profile". You can update your avatar, bio, and display preferences.'
                },
                {
                    q: 'What Is The Diamond Economy?',
                    a: 'Diamonds are play-money virtual currency with no cash value. They cannot be redeemed for cash, gift cards, cash-out prizes, or tournament buy-ins. Players may transfer Diamonds to each other; a transfer is not a sale for cash. Optional purchases are separate from free play and do not improve reward chances. Funded Diamond games are not open for play yet.'
                }
            ]
        },
        {
            title: 'Social Features',
            questions: [
                {
                    q: 'How Do I Add Friends?',
                    a: 'Visit the Friends page, search for users by username, and send a friend request. They\'ll receive a notification to accept.'
                },
                {
                    q: 'How Do I Send Messages?',
                    a: 'Tap Inbox in the header, choose a friend, and start chatting. You can also send images and videos.'
                },
                {
                    q: 'Can I Go Live?',
                    a: 'Yes! Click the "Go Live" button on the social feed to start broadcasting. You can stream poker gameplay, tutorials, or just chat with the community.'
                }
            ]
        },
        {
            title: 'Training & Gameplay',
            questions: [
                {
                    q: 'What Is GTO Training?',
                    a: 'Game Theory Optimal (GTO) training helps you learn mathematically sound poker strategies through interactive scenarios and AI-powered feedback.'
                },
                {
                    q: 'How Do I Join A Tournament?',
                    a: 'Open Poker Arena, enter your club, and tap Tournaments. Choose an event, check the buy-in and start time, then tap Register.'
                },
                {
                    q: 'What Is The Diamond Arena?',
                    a: 'Diamond Arena is a selection inside Poker Arena. It no longer has a page of its own. Open Poker Arena from the Hub and select Diamond Arena. Every player is automatically a member. Funded Diamond games are not open for play yet.'
                }
            ]
        },
        {
            title: 'Account & Security',
            questions: [
                {
                    q: 'How Do I Change My Password?',
                    a: 'Go to Settings → Account → Account Security, then click "Change Password". You\'ll receive a password reset email.'
                },
                {
                    /* 2026-08-27: this said 2FA was "coming soon". It has shipped —
                       pages/auth/mfa.js, six /api/auth/mfa/* routes, and a toggle in
                       Settings. The help centre was talking users out of enabling a
                       security control that already exists, which is the one kind of
                       stale copy that makes accounts less safe. */
                    q: 'Is Two-Factor Authentication Available?',
                    a: 'Yes. Go to Settings → Account → Account Security and choose "Turn On Two-Factor Authentication". Codes are sent by text message to your verified phone number, and a device you trust is remembered for 30 days so you are not asked on every sign-in.'
                },
                {
                    q: 'How Do I Delete My Account?',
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

            <div className={styles.shell}>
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

                <div className={styles.page}>
                    <header className={styles.title}>
                        <h1>Help & Support</h1>
                        <button type="button" className={styles.search} aria-haspopup="dialog" onClick={() => openSearch()}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" /></svg>
                            What Do You Need Help With?
                        </button>
                        <HubTrouble source="help" />
                    </header>

                    {screenGuide && (
                        <Link href={screenGuide.href} className={styles.guide}>
                            <small>Help For The Screen You Were On</small>
                            <b>{screenGuide.title}</b>
                        </Link>
                    )}

                    {/* id="contact" is load-bearing: the help menu links to it. */}
                    <section id="contact" aria-label="Contact Us" className={styles.contact}>
                        <Link href="/hub/messenger?chat=jarvis"><b>Chat With Geeves</b><small>Ask Our AI Assistant Anything, Any Time</small></Link>
                        <a href="mailto:support@smarter.poker"><b>Email Support</b><small>Support@Smarter.Poker</small></a>
                    </section>

                    {/* Everything below opens on a tap. The words stay in the page,
                        so search engines and Find On Page still see all of them. */}
                    <Part id="tutorials-list" title="Watch A Tutorial" note="Geeves Shows You, Step By Step">
                        <TutorialLibrary />
                    </Part>

                    <Part id="faq" title="Common Questions" note="Accounts, Friends, Games And Security">
                        {faqSections.map(section => (
                            <section key={section.title} className={styles.questions}>
                                <h3>{section.title}</h3>
                                {section.questions.map(faq => (
                                    <details key={faq.q}>
                                        <summary>{faq.q}</summary>
                                        <p>{faq.a}</p>
                                    </details>
                                ))}
                            </section>
                        ))}
                    </Part>

                    <Part id="next-step" title="Find Your Next Step" note="Which Part Of Smarter.Poker Fits What You Want · English Or Spanish">
                        <BusinessHubGuide />
                    </Part>

                    <Part id="more" title="Guides, Settings And Policies" note="Every Written Guide, Your Account And The Rules">
                        <ul className={styles.links}>
                            <li><Link href="/guides">Browse All Guides</Link></li>
                            <li><Link href="/reviews">Read Or Write A Review</Link></li>
                            <li><Link href="/guides/topics">A To Z Index</Link></li>
                            <li><Link href="/hub/settings?section=account">Account Settings</Link></li>
                            <li><Link href="/terms">Terms Of Service</Link></li>
                            <li><Link href="/privacy">Privacy Policy</Link></li>
                        </ul>
                        <SmarterAccountUnlockGate variant="study-deck" context="help-center" redirectPath="/hub/help" />
                    </Part>
                </div>
            </div>
          {/* Server rendered: measured on production this page returned
              almost nothing to a crawler (AEO phase 3, 2026-09-17). */}
          <HubPageSummary page="help" />
        </>
    );
}
