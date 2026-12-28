import { shouldOfferPhoneWelcome } from '../../src/lib/phoneWelcome';
import { waitForHubOpening } from '../../src/lib/firstSignInOpening.mjs';
import { hubFirstScreen, owesSignupDetails } from '../../src/lib/firstStops.mjs';
import { cityWelcomeAccount, cityWelcomeDue } from '../../src/lib/growth/cityWelcome.mjs';
import { readWelcomeSteps } from '../../src/lib/welcomeProgress.mjs';
/* ═══════════════════════════════════════════════════════════════════════════
   MASTER HUB NODE — Re-exports WorldHub for /hub route
   Empire Hub Synchronization Protocol | Next.js Unified
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import { hubCollectionSchema } from '../../src/lib/seo/hubPageSchema';

// The hub is an index of products, so CollectionPage describes its metadata.
// Launch renders only the lobby; product descriptions live on their own pages.
const HUB_SCHEMA = hubCollectionSchema({
    path: '/hub',
    name: 'Smarter.Poker Hub',
    description:
        'Every Smarter.Poker Product In One Place: Poker Academy, GTO Training, Private Clubs In Poker Arena, Club Commander Room Management, Poker Near Me, Home Games And The Bankroll Manager.',
    trail: [['Hub', '/hub']],
});
import dynamic from 'next/dynamic';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getHubSectionBackFallback } from '../../src/orbs/manifest/hubCardSections';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import WelcomePackageNudge from '../../src/components/hub/WelcomePackageNudge';
import { isDecemberSignup } from '../../src/lib/decemberSignupChips.mjs';
import PendingInviteForward from '../../src/components/gates/PendingInviteForward';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import { getAccessToken, getAuthUser } from '../../src/lib/authUtils';
import { claimReward } from '../../src/lib/claimReward';
import { warmCache } from '../../src/lib/cacheWarmer';
import { reapStaleCaches } from '../../src/lib/cacheReaper';
import { CardCustomizerPanel } from '../../src/world/components/CardCustomizerPanel';
import { HubErrorBoundary } from '../../src/components/ui/HubErrorBoundary';
import { useHubSwitches } from '../../src/hooks/useHubSwitches';
import { HUB_VIEW_CHANGED, readHubView, saveHubView } from '../../src/world/hubViewPreference.mjs';

// Dynamic import with SSR disabled to prevent hydration mismatches from R3F/WebGL
// Error handling on the dynamic import itself catches module-level init failures
const WorldHub = dynamic(
    () => import('../../src/world/WorldHub').catch(err => {
        console.warn('[HubPage] WorldHub module failed to load:', err);
        // Return a safe fallback module when the import itself throws
        return {
            default: function WorldHubReloadFallback() {
                useEffect(() => {
                    const timer = setTimeout(() => window.location.reload(), 3000);
                    return () => clearTimeout(timer);
                }, []);
                return (
                    <div style={{ minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0a0f', flexDirection: 'column', gap: 16 }}>
                        <div style={{ color: '#00d4ff', fontFamily: 'Orbitron, sans-serif', fontSize: 18 }}>World Hub - Reloading...</div>
                        <button onClick={() => window.location.reload()} style={{ background: '#1877f2', color: '#fff', border: 'none', borderRadius: 20, padding: '10px 24px', cursor: 'pointer', fontFamily: 'inherit' }}>Refresh</button>
                    </div>
                );
            }
        };
    }),
    {
        ssr: false,
        // This shell is also the server's first paint. Keep it opaque and empty
        // until the actual lobby bundle is ready; no summary or loading page flashes.
        loading: () => (
            <div
                data-hub-launch-shell
                aria-hidden="true"
                style={{ position: 'fixed', inset: 0, zIndex: 9990, background: '#000' }}
            />
        ),
    }
);

// EVERY unverified player sees the welcome screen once (2026-10-08, Dan):
// the 14-day window that used to exempt older OAuth signups is gone. One
// Skip (phone_prompt_dismissed_at in user metadata) ends the interstitial
// for good; after that the hamburger item and the transient nudge remain.

export default function HubPage() {
    const router = useRouter();
    const [menuOpen, setMenuOpen] = useState(false);
    const [user, setUser] = useState(null);
    const [cardCustomizerOpen, setCardCustomizerOpen] = useState(false);
    const [inviteSettled, setInviteSettled] = useState(false);
    const [vipTourArrival, setVipTourArrival] = useState(false);
    // null = unknown yet, true/false once the profile row has been read.
    const [phonePromptEligible, setPhonePromptEligible] = useState(null);
    const [pendingVipChipsNudge, setPendingVipChipsNudge] = useState(false);
    // Historical slip-through gate (2026-12-20): accounts created via /auth/login OAuth
    // prior to PR #4376 with auto-generated Player<hex> handles & null birth_year.
    const [placeholderAliasNudge, setPlaceholderAliasNudge] = useState(false);
    // Unclubbed organic-user KINGS CLUB discovery nudge (Phase 69A): shown only
    // in the existing transient corner slot when the player has 0 club memberships.
    const [unclubbedKingsClubNudge, setUnclubbedKingsClubNudge] = useState(false);
    const [cityNudge, setCityNudge] = useState(false);
    // True while the hub is handing a player to the welcome screen, so the
    // transient nudge never spends its once-per-session showing on the way out.
    const [redirectingToWelcome, setRedirectingToWelcome] = useState(false);
    // The player has been sent to their first screen and this page is only waiting
    // for it to load. A check that ran in that gap read "already sent", took the
    // flag above down, and the Hub's own tutorial played before the opening.
    const sentToFirstScreen = useRef(false);

    // ── PHONE VERIFICATION / WELCOME PACKAGE (2026-10-07, Dan) ────────────
    // The signup form no longer collects a phone. A brand-new player sees
    // /hub/verify-phone first (claim the 500 phone Diamonds, never VIP since 2026-12-17, or
    // skip); anyone unverified keeps a "Verify Phone Number" menu item.
    useEffect(() => {
        const authUser = getAuthUser();
        if (!authUser?.id) return undefined;
        let cancelled = false;
        let generation = 0;
        const checkPhoneWelcome = async () => {
            if (sentToFirstScreen.current) return;
            const request = ++generation;
            setPhonePromptEligible(null);
            try {
                const { data: profile, error } = await supabase
                    .from('profiles')
                    .select('phone_verified, is_vip, vip_tier, username')
                    .eq('id', authUser.id)
                    .maybeSingle();
                if (error) throw error;
                if (cancelled || request !== generation || !profile) return;
                const eligible = shouldOfferPhoneWelcome(profile);
                const dismissed = !!authUser.user_metadata?.phone_prompt_dismissed_at;
                let skippedThisSession = false;
                try { skippedThisSession = sessionStorage.getItem('phone_prompt_skipped') === '1'; } catch (_e) { /* ignore */ }
                let shownThisSession = false;
                try { shownThisSession = sessionStorage.getItem('phone_prompt_shown') === '1'; } catch (_e) { /* ignore */ }
                // Step 2 is owed whatever the phone says, and skipping a phone offer
                // is not skipping it: verified players with no age were never asked.
                const owesDetails = owesSignupDetails(authUser);
                const willAsk = !shownThisSession && (owesDetails || (eligible && !dismissed && !skippedThisSession));
                // Together: published apart, the Hub's own tutorial could start (and be
                // spent) before the player was sent to the welcome screens. A newer
                // check also takes the flag down when it has nobody to send.
                setRedirectingToWelcome(willAsk);
                setPhonePromptEligible(eligible);
                setPendingVipChipsNudge(profile.phone_verified === false && profile.is_vip === true);
                setPlaceholderAliasNudge(
                    typeof profile.username === 'string'
                    && /^Player[0-9a-f]{8,}$/i.test(profile.username.trim())
                    && authUser?.app_metadata?.signup_profile_details_completed !== true
                );
                try {
                    const { data: memberships } = await supabase
                        .from('club_members')
                        .select('club_id')
                        .eq('user_id', authUser.id)
                        .limit(1);
                    if (!cancelled && request === generation) {
                        setUnclubbedKingsClubNudge(!memberships || memberships.length === 0);
                    }
                } catch (_clubErr) {
                    // Fail open: never block the hub on club membership lookup
                }
                if (!eligible && !owesDetails) return;
                if (willAsk) {
                    // A new player with no referral gets the tutorial and the
                    // welcome cards, once per account, never the referral offer card.
                    const firstScreen = await hubFirstScreen({
                        user: authUser,
                        storage: window.localStorage,
                        readSteps: () => readWelcomeSteps({ token: getAccessToken() }),
                    });
                    if (firstScreen) await waitForHubOpening(authUser.id);
                    // A newer check has taken over (the profile settled while the
                    // account answered): it decides. Nothing may be marked as
                    // shown before this line, or the newer check reads "already
                    // shown" and the player gets no welcome (live, 2026-12-25).
                    if (cancelled || request !== generation) return;
                    // Once per session: leaving the welcome screen by any route
                    // (header, back button) does not bounce the player back.
                    try { sessionStorage.setItem('phone_prompt_shown', '1'); } catch (_e) { /* ignore */ }
                    if (firstScreen) {
                        sentToFirstScreen.current = true;
                        Promise.resolve(router.replace(firstScreen)).catch(() => {
                            sentToFirstScreen.current = false;
                            if (!cancelled) setRedirectingToWelcome(false);
                        });
                    } else setRedirectingToWelcome(false);
                }
            } catch (_e) {
                /* never block the hub on this */
                if (!cancelled && request === generation) setRedirectingToWelcome(false);
            }
        };
        void checkPhoneWelcome();
        window.addEventListener('profile-updated', checkPhoneWelcome);
        window.addEventListener('phone-verified', checkPhoneWelcome);
        return () => {
            cancelled = true;
            window.removeEventListener('profile-updated', checkPhoneWelcome);
            window.removeEventListener('phone-verified', checkPhoneWelcome);
        };
    }, [router, user?.id]);

    // The city welcome is one more line in the corner reminder below, for a new
    // player who has finished their first screens and given no city. It moves
    // nobody: CLAUDE.md 10.73 owns what a new player is sent to. Asked only once
    // the first-screen check has answered "verified, nothing owed", never in the
    // visit that showed those screens, and only for accounts it can apply to.
    useEffect(() => {
        const authUser = getAuthUser();
        if (phonePromptEligible !== false || !inviteSettled || redirectingToWelcome || sentToFirstScreen.current) return undefined;
        if (!cityWelcomeAccount(authUser) || owesSignupDetails(authUser)) return undefined;
        try { if (sessionStorage.getItem('phone_prompt_shown') === '1') return undefined; } catch (_e) { return undefined; }
        let cancelled = false;
        fetch('/api/growth/home-city', { headers: { Authorization: `Bearer ${getAccessToken()}` }, cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .then((answer) => { if (!cancelled) setCityNudge(cityWelcomeDue({ user: authUser, answer })); })
            .catch(() => { /* a reminder is never worth a broken Hub */ });
        return () => { cancelled = true; };
    }, [user?.id, phonePromptEligible, inviteSettled, redirectingToWelcome]);

    // Special unlocked card IDs for this user (for the customizer panel)
    const [unlockedSpecialIds, setUnlockedSpecialIds] = useState([]);

    useEffect(() => {
        // getAuthUser is synchronous, returns user or null
        const authUser = getAuthUser();
        setUser(authUser);
        // Hold this decision for the entire visit. Geeves clears the marker on
        // opening, and a later render must not redirect during the tutorial.
        try {
            if (authUser?.id) setVipTourArrival(sessionStorage.getItem('vip-tour:' + authUser.id) === '1');
        } catch (_e) { /* Without a marker, keep the usual invite flow. */ }

        // Warm cache — prefetch profile/friends/stats (once per session, fire-and-forget)
        warmCache(authUser);

        // Reap stale caches — clean entries older than 30 min (once per session, idle)
        reapStaleCaches();

        // Award daily login diamonds (fire-and-forget, once per session, with toast)
        if (authUser?.id && !sessionStorage.getItem('dailyLoginClaimed')) {
            sessionStorage.setItem('dailyLoginClaimed', 'true');
            claimReward('/api/rewards/daily-login', { userId: authUser.id }, 'Daily Login Reward');
        }

        // Birthday reward — 300💎 if today is user's birthday (fire-and-forget, once per session)
        // API handles all validation: birthday match, 60-day account age, yearly dedup
        if (authUser?.id && !sessionStorage.getItem('birthdayRewardChecked')) {
            sessionStorage.setItem('birthdayRewardChecked', 'true');
            claimReward('/api/rewards/birthday-reward', {}, 'Happy Birthday! 🎂');
        }

        // Detect which special cards are unlocked for this user
        const unlocked = ['toke-tracker']; // Always unlocked for all authenticated users
        try {
            // Commander account detection via localStorage cache (set by WorldHub on load)
            const commStored = localStorage.getItem('commander_staff');
            if (commStored) {
                const parsed = JSON.parse(commStored);
                if (parsed?.id || parsed?.venue_id || parsed?.role) unlocked.push('club-commander');
            }
            // Employee Portal removed — Work Schedule merged into Toke Tracker
        } catch (e) { console.warn('[App] Handled exception:', e); }
        setUnlockedSpecialIds(unlocked);
    }, []);

    // The view choice lives in the menu (owner, 2026-12-22). WorldHub listens
    // for the same saved-view event, so the menu and the page never disagree.
    const isOn = useHubSwitches();
    const [hubView, setHubView] = useState('carousel');
    useEffect(() => {
        const sync = () => setHubView(readHubView());
        sync();
        window.addEventListener(HUB_VIEW_CHANGED, sync);
        return () => window.removeEventListener(HUB_VIEW_CHANGED, sync);
    }, []);

    const handlers = {
        openCardCustomizer: () => {
            setMenuOpen(false);
            setTimeout(() => setCardCustomizerOpen(true), 150); // slight delay after menu closes
        },
        setHubView: saveHubView,
        explainHub: isOn('whats-this') && (() => window.dispatchEvent(new Event('sp:hub-explain'))),
    };

    // 🔴 BUS LISTENER — 'hub-open-customizer' can be dispatched from anywhere
    // (UniversalHeader, Settings page, etc.) to open the customizer panel
    useEffect(() => {
        const handleOpenCustomizer = () => setCardCustomizerOpen(true);
        window.addEventListener('hub-open-customizer', handleOpenCustomizer);
        return () => window.removeEventListener('hub-open-customizer', handleOpenCustomizer);
    }, []);

    const menuConfig = getMenuConfig('hub-home', user, { phoneUnverified: phonePromptEligible === true, hubView: isOn('views') && hubView }, handlers);

    return (
        <>
            <SEOHead
                title="Poker Hub: Training, Clubs And Live Games"
                description="Smarter.Poker World Hub: Free Poker Academy, GTO Training, Private Clubs In Poker Arena, Poker Near Me, Home Games, Bankroll Tracking, Trivia And Poker News."
                canonical="/hub"
                jsonLd={HUB_SCHEMA}
            />
            <h1
                style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    padding: 0,
                    margin: -1,
                    overflow: 'hidden',
                    clip: 'rect(0, 0, 0, 0)',
                    whiteSpace: 'nowrap',
                    border: 0,
                }}
            >
                Smarter.Poker World Hub: Free GTO Training, Private Poker Clubs, Live Venues And Tools
            </h1>
            <Head>
                {/* The hub's largest paint is the circuit-brain background that
                    WorldHub sets from JavaScript. Preloading it lets the fetch
                    start with the HTML instead of after the bundle runs. */}
                <link rel="preload" as="image" href="/circuit-brain-bg.webp" />
            </Head>
            <UniversalHeader
                pageDepth={1}
                hideLeftIcon
                onBackClick={getHubSectionBackFallback(router)}
                onMenuClick={() => setMenuOpen(true)}
            />
            <HamburgerMenu
                isOpen={menuOpen}
                onClose={() => setMenuOpen(false)}
                direction="left"
                theme="dark"
                user={user}
                showProfile={true}
                menuItems={menuConfig.menuItems}
                bottomLinks={menuConfig.bottomLinks}
            />
            {/* NO ADVERT RENDERS ON THE HUB HOME. Dan, 2026-08-29: "DO NOT PUT
               ADS IN RANDOM PLACES OR OVERLAPPING IMAGES EVER."

               HubPromoStrip was mounted here on 2026-08-28 with a comment
               reasoning that the 3D carousel is position:fixed "so nothing
               moves". That is precisely why it was wrong: a fixed carousel is
               not in the flow, so a strip placed in the flow does not sit
               above it in an empty band - it sits ON it. In production it
               covered the featured cards, which are the page.

               The house-ad surface for the Hub is the promotions rail on
               /hub/promotions, which is in-page, in-flow, and owns its space.
               The hub_promotions slot still serves there; nothing in the
               catalog changed. Do not re-add an ad to this page. */}

            {/* Card Visibility Customizer Panel — isolated in its own error boundary */}
            <HubErrorBoundary name="Card Customizer" fallback={<></>}>
                <CardCustomizerPanel
                    isOpen={cardCustomizerOpen}
                    onClose={() => setCardCustomizerOpen(false)}
                    unlockedSpecialIds={unlockedSpecialIds}
                />
            </HubErrorBoundary>

            {/* The lobby is the launch surface. Product descriptions remain on
                their own pages; no text summary sits beneath the fixed carousel. */}

            {/* Transient reminder for a player who skipped the welcome screen:
                same corner and lifetime as DiamondToast, once per session. */}
            <HubErrorBoundary name="Welcome Package Nudge" fallback={<></>}>
                <WelcomePackageNudge
                    eligible={!redirectingToWelcome && (
                        (user?.app_metadata?.signup_profile_details_pending === true && user?.app_metadata?.signup_profile_details_completed !== true)
                        || placeholderAliasNudge === true
                        || phonePromptEligible === true
                        || pendingVipChipsNudge === true
                        || unclubbedKingsClubNudge === true
                        || cityNudge === true
                    )}
                    userId={user?.id}
                    isVip={pendingVipChipsNudge === true}
                    phoneUnverified={phonePromptEligible === true}
                    decemberChips={isDecemberSignup(user?.created_at)}
                    unclubbedKingsClub={unclubbedKingsClubNudge === true}
                    cityMissing={cityNudge === true}
                    step2Pending={
                        (user?.app_metadata?.signup_profile_details_pending === true && user?.app_metadata?.signup_profile_details_completed !== true)
                        || placeholderAliasNudge === true
                    }
                    step2ClubName={user?.app_metadata?.signup_referral?.clubName || ''}
                />
                {/* A pending club invite continues to its join page, once a
                    session, but never on top of the welcome-screen redirect. */}
                <PendingInviteForward enabled={phonePromptEligible !== null && !redirectingToWelcome && !vipTourArrival} onSettled={setInviteSettled} />
            </HubErrorBoundary>

            {/* NO FLOATING TOP-BAND BARS ON THE HUB HOME (Dan, 2026-12-15):
                Floating Academy resume and Seat Ticket countdown bars previously
                mounted here at top: 54px behind the desktop UniversalHeader
                (up to 168px tall), peeking out beneath the global header on
                /hub. Keep /hub clean below UniversalHeader; the Seat Ticket
                reminder remains inline inside TriviaLobby and TriviaConsole. */}

            {/* WorldHub 3D carousel — isolated so a bad orb/import NEVER crashes the page */}
            <HubErrorBoundary name="World Hub">
                <WorldHub tutorialReady={(vipTourArrival || inviteSettled) && !redirectingToWelcome} onOpenCardCustomizer={() => setCardCustomizerOpen(true)} sentToFirstScreen={sentToFirstScreen} />
            </HubErrorBoundary>
        </>
    );
}
