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
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import WelcomeAboardCard, { WELCOME_ABOARD_ART } from '../../src/components/gates/WelcomeAboardCard';
import ChooseFirstStopCard from '../../src/components/gates/ChooseFirstStopCard';
import { useFirstSignInOpening } from '../../src/world/components/FirstSignInOpening';
import { getAccessToken, getAuthUserId, useRequireAuth } from '../../src/lib/authUtils';
import { startWorldTour } from '../../src/tutorials/worldTour';
import { playTutorialOnce } from '../../src/tutorials/whenTutorialEnds.mjs';
import { HOME_PATH, claimDiamondsPath, recordWelcomeCards, welcomeNextFromQuery, welcomePath, welcomeStepFromQuery } from '../../src/lib/firstStops.mjs';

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
    const goStop = useCallback((stop) => go(stop.href), [go]);
    const leave = useCallback(() => go(next || HOME_PATH), [go, next]);

    const ready = router.isReady && !authChecking && Boolean(userId);
    const showWelcome = ready && step === 'welcome' && openingSettled && tutorialDone;
    const showFirstStop = ready && step === 'first-stop';
    // The World Hub asks this so it never sends the player back here.
    useEffect(() => {
        if (showWelcome || showFirstStop) recordWelcomeCards(userId, window.localStorage);
    }, [showWelcome, showFirstStop, userId]);
    return (
        <>
            {OpeningComponent}
            <SEOHead title="Welcome To Smarter.Poker" description="Your Free Smarter.Poker Account Is Ready." canonical="/hub/welcome" noindex />
            {showWelcome && (
                <WelcomeAboardCard onClaim={() => go(claimDiamondsPath(next))} onStop={goStop} onSkip={leave} onClose={leave} busy={leaving} />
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
