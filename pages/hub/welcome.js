/**
 * /hub/welcome - the first screens for a new player with NO referral code
 * (Dan, 2026-12-25): "THEY GO STRAIGHT TO THE TUTORIAL, AND AFTER THE TUTORIAL
 * IS WATCHED (OR SKIPPED) DO THEY GET THERE WELCOME OFFER THEN ... IF THEY
 * CLICK THE CLAIM 500 DIAMONDS, THEY NEED TO VERIFY THERE NUMBER ... AND WHEN
 * THAT IS COMPLETED, OR SKIPPED, THEY SHOULD GET THIS 2ND POP UP".
 *
 * Order on this page: the opening (CLAUDE.md 10.73), the First Table tutorial,
 * the Welcome Aboard card. ?step=first-stop is where phone verification
 * returns, verified or skipped: the Choose Your First Stop card.
 *
 * The tutorial never blocks the card: switched off, already seen or failing to
 * load, the card shows at once.
 */
import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import WelcomeAboardCard, { WELCOME_ABOARD_ART } from '../../src/components/gates/WelcomeAboardCard';
import ChooseFirstStopCard, { FIRST_STOP_ART } from '../../src/components/gates/ChooseFirstStopCard';
import { useFirstSignInOpening } from '../../src/world/components/FirstSignInOpening';
import { getAccessToken, getAuthUserId, useRequireAuth } from '../../src/lib/authUtils';
import { startWorldTour } from '../../src/tutorials/worldTour';
import { recordWelcomeStep } from '../../src/lib/welcomeProgress.mjs';
import { playTutorialOnce } from '../../src/tutorials/whenTutorialEnds.mjs';
import { useFirstGame } from '../../src/components/gates/ChipsLanded';
import { HOME_PATH, TAKE_A_SEAT_PATH, claimDiamondsPath, recordWelcomeCards, welcomeNextFromQuery, welcomePath, welcomeStepFromQuery } from '../../src/lib/firstStops.mjs';

// What a player chose, as the account's record names it.
const reached = (step) => recordWelcomeStep(step.replace(/-/g, '_'), { token: getAccessToken() });

export default function WelcomePage() {
    const router = useRouter();
    const step = welcomeStepFromQuery(router.query.step);
    const next = welcomeNextFromQuery(router.query.next);
    const { user, checking: authChecking } = useRequireAuth(welcomePath({ step, next }));
    const userId = user?.id || null;
    const firstCard = router.isReady && step === 'welcome';
    const { openingSettled, OpeningComponent } = useFirstSignInOpening({ ready: router.isReady, enabled: step === 'welcome', userId });
    const [tutorialDone, setTutorialDone] = useState(false);
    const [leaving, setLeaving] = useState(false);

    // The hub never bounces this player to the older phone prompt afterwards.
    useEffect(() => {
        try { sessionStorage.setItem('phone_prompt_shown', '1'); } catch { /* storage is optional */ }
    }, []);

    // The tutorial, once the opening has been shown. Watched or skipped, the
    // card follows; unavailable, the card follows at once.
    useEffect(() => {
        if (!firstCard || !userId || !openingSettled || tutorialDone) return undefined;
        const controller = new AbortController();
        let current = true;
        playTutorialOnce({
            start: () => startWorldTour({ world: 'poker', accountId: userId, currentUser: getAuthUserId, token: getAccessToken, signal: controller.signal }),
            doc: document,
            signal: controller.signal,
            onShown: () => reached('tutorial'),
        }).then(() => { if (current) setTutorialDone(true); });
        return () => { current = false; controller.abort(); };
    }, [firstCard, userId, openingSettled, tutorialDone]);

    const go = useCallback((path) => {
        setLeaving(true);
        // Club Arena is a separate app behind a rewrite: a document navigation.
        window.location.assign(path);
    }, []);
    // Coming back with the Back button restores this page as it was left.
    useEffect(() => {
        const restored = () => setLeaving(false);
        window.addEventListener('pageshow', restored);
        return () => window.removeEventListener('pageshow', restored);
    }, []);
    // Chips already in this player's wallet and a game they cover: Kings Club means that
    // game. Its usual address asks a player who is already a member to join the club.
    const game = useFirstGame(step === 'first-stop' ? userId : null);
    const goStop = useCallback((stop) => { reached(stop.id); go(stop.id === 'kings-club' && game ? TAKE_A_SEAT_PATH : stop.href); }, [go, game]);
    const leave = useCallback(() => { reached('skip'); go(next || HOME_PATH); }, [go, next]);
    const claim = useCallback(() => { reached('claim'); go(claimDiamondsPath(next)); }, [go, next]);

    const ready = router.isReady && !authChecking && Boolean(userId);
    const showWelcome = ready && step === 'welcome' && openingSettled && tutorialDone;
    const showFirstStop = ready && step === 'first-stop';
    useEffect(() => { if (ready && firstCard && openingSettled) reached('opening'); }, [ready, firstCard, openingSettled]);
    // The World Hub asks this so it never sends the player back here: the device
    // answers at once, the account answers on every other device.
    useEffect(() => {
        if (!showWelcome && !showFirstStop) return;
        recordWelcomeCards(userId, window.localStorage);
        reached(showWelcome ? 'welcome_card' : 'first_stop_card');
    }, [showWelcome, showFirstStop, userId]);
    return (
        <>
            {OpeningComponent}
            <SEOHead title="Welcome To Smarter.Poker" description="Your Free Smarter.Poker Account Is Ready." canonical="/hub/welcome" noindex />
            {/* Requested while the opening and the tutorial play, so the card is never a black screen. */}
            <Head>
                <link key="welcome-art" rel="preload" as="image" href={step === 'first-stop' ? FIRST_STOP_ART : WELCOME_ABOARD_ART} />
            </Head>
            {showWelcome && (
                <WelcomeAboardCard signedUpAt={user?.created_at} onClaim={claim} onStop={goStop} onSkip={leave} onClose={leave} busy={leaving} />
            )}
            {showFirstStop && (
                <ChooseFirstStopCard onStop={goStop} onSkip={leave} onClose={leave} busy={leaving} backdropArt={WELCOME_ABOARD_ART} />
            )}
            {!showWelcome && !showFirstStop && (
                <main style={{ position: 'fixed', inset: 0, background: '#04070D' }} aria-busy="true" />
            )}
        </>
    );
}
