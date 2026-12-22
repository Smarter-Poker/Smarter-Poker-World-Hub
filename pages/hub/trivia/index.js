/**
 * TRIVIA HUB - Main lobby page
 * Route: /hub/trivia
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../../../src/lib/supabase';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import * as wireCatalog from '../../../src/lib/newsletter/weeklyWireCatalog.mjs';

import PageTransition from '../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import TriviaLobby from '../../../src/components/trivia/TriviaLobby';
import TriviaLobbyMasteryBar from '../../../src/components/trivia/TriviaLobbyMasteryBar';
import { getMenuConfig } from '../../../src/config/hamburgerMenus';
import { listPublicQuizTopics } from '../../../src/lib/trivia/publicQuizTopics.mjs';
import { captureTriviaReferral } from '../../../src/lib/trivia/referralAttribution.mjs';
import { initTriviaRumTelemetry } from '../../../src/lib/trivia/triviaRumTelemetry.mjs';
import { LOBBY_MODE_PREFETCH_DELAY_MS, runAfterLoadIdle } from '../../../src/lib/trivia/afterLoadIdle.mjs';
// Rendered on the server too, so its slot is in the first paint and the lobby never jumps.
import NightlyCountdownBanner from '../../../src/components/trivia/NightlyCountdownBanner';
const NightlyReminderButton = dynamic(
    () => import('../../../src/components/trivia/NightlyReminderButton'),
    { ssr: false },
);

const GuestSampleQuizCard = dynamic(
    () => import('../../../src/components/trivia/GuestSampleQuizCard'),
    { ssr: false },
);
const HamburgerMenu = dynamic(
    () => import('../../../src/components/ui/HamburgerMenu'),
    { ssr: false },
);
import { getTriviaPreferences, updateTriviaPreferences } from '../../../src/services/triviaPreferences';
import {
    notifyTriviaPreferenceRuntime,
    TRIVIA_RUNTIME_SETTINGS_KEY,
} from '../../../src/hooks/useTriviaPreferenceRuntime';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';
import styles from '../../../src/styles/trivia/TriviaHub.module.css';
import * as triviaAudio from '../../../src/lib/trivia/triviaAudio';
import { isTriviaPvpReleased } from '../../../src/lib/trivia/pvpReleaseControl.mjs';
import { areTriviaTournamentsReleased } from '../../../src/lib/trivia/tournamentReleaseControl.mjs';
import {
    getTriviaMode,
    getTriviaModeRoute,
    resolveTriviaModeAvailability,
} from '../../../src/config/triviaModeRegistry.mjs';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { HubPageSummarySchema } from '../../../src/components/seo/HubPageSummary';
import { readOwnProfile } from '../../../src/lib/ownProfile';
import {
    createTriviaLobbyAccountRequestGuard,
    projectTriviaLobbyProfileRead,
} from '../../../src/lib/trivia/lobbyAccountIsolation.mjs';

const GAME_SETTINGS_KEY = TRIVIA_RUNTIME_SETTINGS_KEY;
const FREE_PREFETCH_ROUTES = Object.freeze([
    '/hub/trivia/daily',
    '/hub/trivia/history',
    '/hub/trivia/rules',
    '/hub/trivia/pro',
]);

function mirrorGamePreference(key, value) {
    if (typeof window === 'undefined') return;
    if (key === 'soundEffects') triviaAudio.setMuted(!value);
    if (key === 'shotClockTicks' && typeof triviaAudio.setShotClockTicksEnabled === 'function') {
        triviaAudio.setShotClockTicksEnabled(value !== false);
    }
    try {
        const parsed = JSON.parse(localStorage.getItem(GAME_SETTINGS_KEY) || '{}');
        const existing = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        const merged = key === 'soundEffects'
            ? { ...existing, audio: value === true, soundEffects: value === true }
            : { ...existing, [key]: value };
        localStorage.setItem(GAME_SETTINGS_KEY, JSON.stringify(merged));
        notifyTriviaPreferenceRuntime(merged);
    } catch (error) {
        console.warn('[TriviaHub] Could not mirror game preference:', error);
    }
}

function WeeklyWireTriviaBanner({ router }) {
    const rawQ = Array.isArray(router?.query?.wire_q) ? router.query.wire_q[0] : router?.query?.wire_q;
    const rawPick = Array.isArray(router?.query?.pick) ? router.query.pick[0] : router?.query?.pick;
    const cleanSlug = typeof rawQ === 'string' ? rawQ.trim().toLowerCase() : '';

    const catalog = wireCatalog.TRIVIA_OF_THE_WEEK_CATALOG || [];
    const matchedTrivia = cleanSlug
        ? catalog.find((item) => String(item.slug || '').toLowerCase() === cleanSlug)
        : null;

    // The pick is stored with the slug it answers, so moving to another ?wire_q= question can never
    // show the previous question's pick against the new options.
    const [pickState, setPickState] = useState({ slug: '', key: '' });
    const userPick = pickState.slug === cleanSlug ? pickState.key : '';
    const optionKeys = (matchedTrivia?.options || []).map((opt) => String(opt.key));

    useEffect(() => {
        if (!cleanSlug || typeof rawPick !== 'string') return;
        const upper = rawPick.trim().toUpperCase();
        if (['A', 'B', 'C', 'D'].includes(upper) && optionKeys.includes(upper)) {
            setPickState({ slug: cleanSlug, key: upper });
        }
        // optionKeys derives from cleanSlug, so the slug and pick are the complete dependency set.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cleanSlug, rawPick]);

    if (!matchedTrivia) return null;

    const isCorrect = userPick && userPick === matchedTrivia.answerKey;

    return (
        <section
            data-weekly-wire-trivia-card="true"
            aria-label="Weekly Wire Trivia Of The Week"
            className="smarterdesign sd-panel"
            style={{
                marginBottom: 20,
                padding: '18px 20px',
                color: 'var(--sd-text, #f2f7ff)',
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <span style={{ color: 'var(--sd-ice, #86daff)', fontSize: 13, fontWeight: 700, letterSpacing: '0.03em' }}>
                    Weekly Wire Trivia Of The Week
                </span>
                {matchedTrivia.categoryLabel && (
                    <span style={{ color: 'var(--sd-ice, #86daff)', fontSize: 12, fontWeight: 700, background: 'rgba(134, 218, 255, 0.12)', border: '1px solid rgba(134, 218, 255, 0.35)', padding: '2px 10px', borderRadius: 4 }}>
                        {matchedTrivia.categoryLabel}
                    </span>
                )}
            </div>
            <h2 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 700, color: 'var(--sd-text, #f2f7ff)', lineHeight: 1.35 }}>
                {matchedTrivia.question}
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginTop: 12 }}>
                {(matchedTrivia.options || []).map((opt) => {
                    const isSelected = userPick === opt.key;
                    const isTheAnswer = userPick && opt.key === matchedTrivia.answerKey;
                    return (
                        <button
                            key={opt.key}
                            type="button"
                            className={`sd-button${isSelected ? ' sd-primary' : ''}`}
                            aria-pressed={isSelected}
                            onClick={() => setPickState({ slug: cleanSlug, key: opt.key })}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                minHeight: 44,
                                padding: '10px 14px',
                                textAlign: 'left',
                                fontSize: 14,
                                fontWeight: 700,
                                borderColor: isTheAnswer ? '#4ade80' : undefined,
                            }}
                        >
                            <span>{`${opt.key}. ${opt.label}`}</span>
                            {isTheAnswer && (
                                <span style={{ color: '#4ade80', fontSize: 12, fontWeight: 700 }}>
                                    Correct
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
            {userPick && (
                <div
                    role="status"
                    style={{
                        marginTop: 14,
                        padding: '12px 16px',
                        background: 'var(--sd-ink, #040d18)',
                        border: isCorrect ? '1px solid #4ade80' : '1px solid #86daff',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        {isCorrect ? (
                            <span style={{ color: '#4ade80', fontSize: 13, fontWeight: 700 }}>
                                Correct Solver Pick
                            </span>
                        ) : (
                            <span style={{ color: '#86daff', fontSize: 13, fontWeight: 700 }}>
                                {`Missed - Option ${matchedTrivia.answerKey} Is Correct`}
                            </span>
                        )}
                    </div>
                    {matchedTrivia.explanation && (
                        <p style={{ margin: 0, color: 'var(--sd-silver, #bdd0e2)', fontSize: 13, lineHeight: 1.5 }}>
                            {matchedTrivia.explanation}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}

export default function TriviaHubPage({
    modeAvailability,
    featuredQuizTopics = [],
    totalQuizTopics = 32,
}) {
    const router = useRouter();
    useTrainingBus('trivia-hub');
    const { user, loading: authLoading } = useAvatar();
    const userId = user?.id;
    const [userDiamonds, setUserDiamonds] = useState(0);
    const [isVip, setIsVip] = useState(false);
    const [arcadeTicketCount, setArcadeTicketCount] = useState(0);
    const [dailyCompleted, setDailyCompleted] = useState(false);
    const [currentStreak, setCurrentStreak] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [playerDataStatus, setPlayerDataStatus] = useState({
        profile: 'loading',
        daily: 'loading',
        streak: 'loading',
    });
    const [menuOpen, setMenuOpen] = useState(false);
    const [seatTicketPillVisible, setSeatTicketPillVisible] = useState(false);
    const playerDataRequestGuardRef = useRef(null);
    if (!playerDataRequestGuardRef.current) {
        playerDataRequestGuardRef.current = createTriviaLobbyAccountRequestGuard();
    }
    const latestUserIdRef = useRef(userId || null);
    latestUserIdRef.current = userId || null;
    const inFlightFetchKeyRef = useRef(null);
    const lastCompletedFetchKeyRef = useRef(null);
    const deepLinkHandledRef = useRef('');

    // Warm the free one-tap mode routes, but only after the page has loaded:
    // a timer counted from mount still lands inside a slow cold load and costs
    // the first view its query budget (afterLoadIdle.mjs explains the cause).
    useEffect(() => runAfterLoadIdle(() => {
        FREE_PREFETCH_ROUTES.forEach((route) => {
            router.prefetch(route).catch(() => {});
        });
    }, { delayMs: LOBBY_MODE_PREFETCH_DELAY_MS }), [router]);

    // Deep-link support: honor ?mode=<slug> cleanly once router is ready.
    useEffect(() => {
        if (!router.isReady) return;
        const rawMode = Array.isArray(router.query.mode) ? router.query.mode[0] : router.query.mode;
        const cleanMode = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : '';
        if (!cleanMode || deepLinkHandledRef.current === cleanMode) return;
        const matched = getTriviaMode(cleanMode);
        if (!matched) return;
        const availability = resolveTriviaModeAvailability(matched.id, modeAvailability);
        deepLinkHandledRef.current = cleanMode;
        if (availability.enabled) {
            void router.replace(getTriviaModeRoute(matched.id));
        }
    }, [modeAvailability, router, router.isReady, router.query.mode]);

    useEffect(() => {
        if (!router.isReady) return;
        captureTriviaReferral(router.query);
    }, [router.isReady, router.query]);

    useEffect(() => initTriviaRumTelemetry('lobby'), []);

    // Account-owned values must never survive an identity transition.
    useEffect(() => {
        playerDataRequestGuardRef.current.invalidate();
        inFlightFetchKeyRef.current = null;
        lastCompletedFetchKeyRef.current = null;
        setUserDiamonds(0);
        setIsVip(false);
        setArcadeTicketCount(0);
        setDailyCompleted(false);
        setCurrentStreak(0);
        setPlayerDataStatus({
            profile: 'loading',
            daily: 'loading',
            streak: 'loading',
        });
        setIsLoading(true);
    }, [userId]);

    // Hamburger menu preferences
    const [preferences, setPreferences] = useState({
        soundEffects: true,
        timerEnabled: true,
    });

    useEffect(() => {
        let cancelled = false;
        if (userId) {
            getTriviaPreferences(userId)
                .then(p => {
                    if (cancelled) return;
                    setPreferences(p);
                    Object.entries(p || {}).forEach(([key, value]) => mirrorGamePreference(key, value));
                })
                .catch(e => console.warn('[TriviaHub] Failed to load prefs:', e));
        }
        return () => { cancelled = true; };
    }, [userId]);

    const updatePreference = useCallback(async (key, value) => {
        const previousValue = preferences[key];
        const newPrefs = { ...preferences, [key]: value };
        setPreferences(newPrefs);
        mirrorGamePreference(key, value);

        if (userId) {
            try {
                await updateTriviaPreferences(userId, { [key]: value });
            } catch (error) {
                console.warn('Failed to save preference, reverting:', error);
                setPreferences(prev => ({ ...prev, [key]: previousValue }));
                mirrorGamePreference(key, previousValue);
                return false;
            }
        }
        return true;
    }, [preferences, userId]);

    const menuConfig = getMenuConfig('trivia', user, {
        ...preferences,
        timerEnabled: preferences.timerEnabled,
    }, {
        setSoundEffects: (val) => updatePreference('soundEffects', val),
        setTimerEnabled: (val) => updatePreference('timerEnabled', val),
    });

    const loadUserData = useCallback(async ({ force = false } = {}) => {
        if (authLoading) return;
        const requestUserId = userId || null;
        if (requestUserId !== latestUserIdRef.current) return;

        if (!userId) {
            const request = playerDataRequestGuardRef.current.begin(null);
            if (playerDataRequestGuardRef.current.isCurrent(request, latestUserIdRef.current)) {
                setUserDiamonds(0);
                setIsVip(false);
                setArcadeTicketCount(0);
                setDailyCompleted(false);
                setCurrentStreak(0);
                setPlayerDataStatus({
                    profile: 'signed-out',
                    daily: 'signed-out',
                    streak: 'signed-out',
                });
                setIsLoading(false);
            }
            return;
        }

        // Deduplicate concurrent and recently completed identical reads for the same signed-in user.
        const fetchKey = `${requestUserId}:${getTodayCST()}`;
        if (!force && (inFlightFetchKeyRef.current === fetchKey || lastCompletedFetchKeyRef.current === fetchKey)) return;
        inFlightFetchKeyRef.current = fetchKey;

        const request = playerDataRequestGuardRef.current.begin(requestUserId);
        const requestIsCurrent = () => playerDataRequestGuardRef.current
            .isCurrent(request, latestUserIdRef.current);

        if (!requestIsCurrent()) return;
        setIsLoading(true);
        setPlayerDataStatus((previous) => ({
            profile: previous.profile === 'ready' ? 'refreshing' : 'loading',
            daily: previous.daily === 'ready' ? 'refreshing' : 'loading',
            streak: previous.streak === 'ready' ? 'refreshing' : 'loading',
        }));
        try {
            const today = getTodayCST();

            // Run independent reads in a single parallel batch.
            const [profileRead, dailyPlayRead, streakRead, ticketRead] = await Promise.allSettled([
                readOwnProfile(supabase, 'diamonds, is_vip', { expectId: userId }),
                supabase
                    .from('daily_trivia_plays')
                    .select('id')
                    .eq('user_id', userId)
                    .eq('played_date', today)
                    .limit(1),
                supabase
                    .from('trivia_streaks')
                    .select('current_streak')
                    .eq('user_id', userId)
                    .maybeSingle(),
                supabase
                    .from('trivia_user_items')
                    .select('item_type, quantity')
                    .eq('user_id', userId)
                    .eq('item_type', 'arcade_ticket')
                    .maybeSingle(),
            ]);

            if (!requestIsCurrent()) return;

            const profileProjection = projectTriviaLobbyProfileRead(profileRead);
            const dailyPlayRes = dailyPlayRead.status === 'fulfilled' ? dailyPlayRead.value : null;
            const streakRes = streakRead.status === 'fulfilled' ? streakRead.value : null;
            const ticketRes = ticketRead.status === 'fulfilled' ? ticketRead.value : null;
            const nextStatus = {
                profile: profileProjection.status,
                daily: dailyPlayRead.status === 'fulfilled' && dailyPlayRes && !dailyPlayRes.error ? 'ready' : 'error',
                streak: streakRead.status === 'fulfilled' && streakRes && !streakRes.error ? 'ready' : 'error',
            };

            if (profileProjection.applyValue) {
                setUserDiamonds(profileProjection.userDiamonds);
                setIsVip(profileProjection.isVip);
            }

            if (profileProjection.applyValue && !profileProjection.profileExists) {
                setDailyCompleted(false);
                setCurrentStreak(0);
                setArcadeTicketCount(0);
            } else {
                if (nextStatus.daily === 'ready') {
                    const dailyPlay = dailyPlayRes?.data;
                    setDailyCompleted(!!(dailyPlay && dailyPlay.length > 0));
                }
                if (nextStatus.streak === 'ready') {
                    const streakData = streakRes?.data;
                    setCurrentStreak(streakData?.current_streak || 0);
                }
                if (ticketRes && !ticketRes.error) {
                    setArcadeTicketCount(Math.max(0, Number(ticketRes.data?.quantity) || 0));
                }
            }
            setPlayerDataStatus(nextStatus);
            lastCompletedFetchKeyRef.current = fetchKey;
        } catch (error) {
            if (!requestIsCurrent()) return;
            console.warn('Error loading user data:', error);
            setPlayerDataStatus({ profile: 'error', daily: 'error', streak: 'error' });
        } finally {
            if (inFlightFetchKeyRef.current === fetchKey) {
                inFlightFetchKeyRef.current = null;
            }
        }
        if (requestIsCurrent()) setIsLoading(false);
    }, [userId, authLoading]);

    useEffect(() => {
        loadUserData();
    }, [loadUserData]);

    // BUS LISTENER: Keep diamond balance in sync with other pages via EventBus
    useEffect(() => {
        const handleBalanceRefresh = () => { loadUserData({ force: true }); };
        const unsubEarned = eventBus.on(EventType.DIAMONDS_EARNED, handleBalanceRefresh);
        const unsubSpent = eventBus.on(EventType.DIAMONDS_SPENT, handleBalanceRefresh);
        return () => { unsubEarned(); unsubSpent(); };
    }, [loadUserData]);

    // Realtime subscription - live updates with self-healing reconnect
    useEffect(() => {
        if (!user?.id) return;
        let disposed = false;
        let sub = null;
        const reloadForce = () => { loadUserData({ force: true }); };
        import('../../../src/lib/walletRealtimeResilience.mjs')
            .then(({ subscribeResilientRealtimeChannel }) => {
                if (disposed) return;
                sub = subscribeResilientRealtimeChannel({
                    supabase,
                    isPrivate: true,
                    onReconnect: reloadForce,
                    createChannel: (instanceSuffix) =>
                        supabase
                            .channel(`trivia-hub:${user?.id}:${instanceSuffix}`)
                            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'daily_trivia_plays', filter: `user_id=eq.${user?.id}` }, reloadForce)
                            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'trivia_streaks', filter: `user_id=eq.${user?.id}` }, reloadForce),
                });
            })
            .catch(() => {});
        return () => {
            disposed = true;
            if (sub) sub.dispose();
        };
    }, [user?.id, loadUserData]);

    const [chicagoHour, setChicagoHour] = useState(null);

    useEffect(() => {
        const readChicagoHour = () => {
            try {
                const raw = new Intl.DateTimeFormat('en-US', {
                    timeZone: 'America/Chicago',
                    hour: 'numeric',
                    hour12: false,
                }).format(new Date());
                const parsed = Number.parseInt(raw, 10);
                setChicagoHour(Number.isFinite(parsed) ? (parsed % 24) : null);
            } catch {
                setChicagoHour(null);
            }
        };
        readChicagoHour();
        const intervalId = window.setInterval(readChicagoHour, 60_000);
        return () => window.clearInterval(intervalId);
    }, []);

    const isEveningStreakAtRisk = Boolean(
        userId && !authLoading && currentStreak > 0 && !dailyCompleted && chicagoHour !== null && chicagoHour >= 18
    );

    return (
        <PageTransition disableInitialAnimation>
            <SEOHead
                title="Poker Trivia - Test Your Knowledge"
                description="Explore 12 Poker Trivia Games, Starting With 1v1 Battle And Daily Tournament. Play Free Daily Trivia, Strategy Challenges, Poker History, And More."
                canonical="/hub/trivia"
                ogImage="https://smarter.poker/api/og/tool-card?tool=trivia&badge=POKER+TRIVIA+ARENA&title=Smarter.Poker+Trivia+Arena&subtitle=1v1+PvP+Battles+%7C+1+PM+Matinee+%26+8+PM+Nightly+CT+%7C+Free+Daily+Trivia"
            />
            <HubPageSummarySchema page="trivia" />

            <div className={`${styles.page} smarterdesign`} style={{ background: 'var(--tc-black, #040d18)' }}>
                <span className={styles.horizontalClip} hidden />
                <UniversalHeader
                    pageDepth={1}
                    commandMenuOpen={menuOpen}
                    onCommandMenuOpenChange={setMenuOpen}
                    onMenuClick={() => setMenuOpen(true)}
                />

                <HamburgerMenu
                    isOpen={menuOpen}
                    onClose={() => setMenuOpen(false)}
                    direction="left"
                    theme="dark"
                    user={user || null}
                    showProfile={!!user}
                    menuItems={menuConfig.menuItems}
                    bottomLinks={menuConfig.bottomLinks}
                />

                <main className={styles.content}>
                    <WeeklyWireTriviaBanner router={router} />
                    <div
                        style={modeAvailability?.tournaments === true ? { minHeight: seatTicketPillVisible ? '72px' : '132px' } : undefined}
                        data-nightly-banner-slot="true"
                    >
                        <NightlyCountdownBanner
                            enabled={modeAvailability?.tournaments === true}
                            signedIn={Boolean(userId)}
                            suppressed={false}
                        />
                    </div>
                    <TriviaLobby
                        userDiamonds={userDiamonds}
                        isVip={isVip}
                        arcadeTicketCount={arcadeTicketCount}
                        dailyCompleted={dailyCompleted}
                        currentStreak={currentStreak}
                        modeAvailability={modeAvailability}
                        authState={authLoading ? 'loading' : userId ? 'authenticated' : 'signed-out'}
                        accountKey={userId || null}
                        playerDataLoading={isLoading}
                        playerDataStatus={playerDataStatus}
                        onRetryPlayerData={() => loadUserData({ force: true })}
                        onSeatTicketVisibilityChange={setSeatTicketPillVisible}
                        onDiamondsChange={(delta) => setUserDiamonds(prev => prev + delta)}
                        helpSummary={<HubPageSummary page="trivia" />}
                    />
                    {!authLoading && !userId ? (
                        <GuestSampleQuizCard tournamentsEnabled={modeAvailability?.tournaments === true} />
                    ) : null}
                    {featuredQuizTopics.length > 0 ? (
                        <section
                            className="smarterdesign sd-panel"
                            data-trivia-public-quiz-strip="true"
                            aria-label="Free Poker Quizzes"
                            style={{
                                maxWidth: 1100,
                                margin: '16px auto 0',
                                padding: '16px 18px',
                                borderRadius: 12,
                                background: '#0a1829',
                                border: '1px solid #445e77',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 12,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                                <div>
                                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f2f7ff' }}>
                                        Free Topic Poker Quizzes ({totalQuizTopics} Topics)
                                    </h2>
                                    <span style={{ fontSize: 12, color: '#bdd0e2' }}>
                                        Zero Sign-In Required | Instant Explanations
                                    </span>
                                </div>
                                <Link
                                    href="/hub/trivia/quiz"
                                    prefetch={false}
                                    data-quiz-library-link="true"
                                    className="sd-button sd-primary"
                                    style={{
                                        minHeight: 44,
                                        padding: '0 14px',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        color: '#f2f7ff',
                                        background: '#0c4ea9',
                                        border: '1px solid #86daff',
                                        borderRadius: 8,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    Browse All {totalQuizTopics} Free Quizzes
                                </Link>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8 }}>
                                {featuredQuizTopics.map((topic) => (
                                    <Link
                                        key={topic.slug}
                                        href={`/hub/trivia/quiz/${topic.slug}`}
                                        prefetch={false}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            borderRadius: 8,
                                            background: '#040d18',
                                            border: '1px solid #445e77',
                                            color: '#86daff',
                                            fontSize: 13,
                                            fontWeight: 600,
                                            textDecoration: 'none',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            justifyContent: 'center',
                                            gap: 2,
                                        }}
                                    >
                                        <span style={{ color: '#f2f7ff', fontWeight: 700 }}>{topic.title}</span>
                                        <span style={{ fontSize: 12, color: '#bdd0e2' }}>
                                            {topic.difficulty || 'Intermediate'} | {topic.questionCount || 5} Questions
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    ) : null}
                    {userId && !authLoading ? (
                        <section
                            className="smarterdesign sd-panel"
                            aria-label="Today's Trivia Checklist"
                            data-trivia-daily-checklist="true"
                            style={{
                                maxWidth: 1100,
                                margin: '16px auto 0',
                                padding: '16px 18px',
                                borderRadius: 12,
                                background: '#0a1829',
                                border: '1px solid #445e77',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#f2f7ff' }}>
                                    {"Today's Trivia Checklist"}
                                </h2>
                                <span style={{ fontSize: 12, color: isEveningStreakAtRisk ? '#ef4444' : '#86daff', fontWeight: 700 }}>
                                    {isEveningStreakAtRisk
                                        ? `Streak At Risk: ${currentStreak}-Day Streak Expires At Midnight`
                                        : currentStreak > 0
                                            ? `${currentStreak}-Day Active Streak`
                                            : 'Start Your Streak Today'}
                                </span>
                            </div>
                            {isEveningStreakAtRisk ? (
                                <div
                                    data-streak-at-risk-banner="true"
                                    role="status"
                                    style={{
                                        padding: '8px 12px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: '1px solid #ef4444',
                                        color: '#f2f7ff',
                                        fontSize: 12,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: 8,
                                    }}
                                >
                                    <span>Complete Daily Trivia Before Midnight Or Equip A Streak Freeze.</span>
                                    <Link
                                        href="/hub/trivia/achievements"
                                        prefetch={false}
                                        style={{
                                            color: '#86daff',
                                            fontWeight: 700,
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            minHeight: 44,
                                            padding: '0 4px',
                                        }}
                                    >
                                        Streak Freeze Shield
                                    </Link>
                                </div>
                            ) : null}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                <Link
                                    href="/hub/trivia/daily"
                                    prefetch={false}
                                    style={{
                                        minHeight: 44,
                                        padding: '8px 12px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: `1px solid ${dailyCompleted ? '#4ade80' : '#86daff'}`,
                                        color: dailyCompleted ? '#4ade80' : '#f2f7ff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    {dailyCompleted ? 'Daily Trivia Complete' : 'Play Daily Trivia'}
                                </Link>
                                <Link
                                    href="/hub/trivia/study?filter=due"
                                    prefetch={false}
                                    style={{
                                        minHeight: 44,
                                        padding: '8px 12px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: '1px solid #445e77',
                                        color: '#86daff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    Study Due Misses
                                </Link>
                                <Link
                                    href="/hub/trivia/achievements"
                                    prefetch={false}
                                    style={{
                                        minHeight: 44,
                                        padding: '8px 12px',
                                        borderRadius: 8,
                                        background: '#050607',
                                        border: '1px solid #445e77',
                                        color: '#f2f7ff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        textDecoration: 'none',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                    }}
                                >
                                    Check Claimable Achievements
                                </Link>
                                {modeAvailability?.tournaments ? (
                                    <Link
                                        href="/hub/trivia/tournaments"
                                        prefetch={false}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 12px',
                                            borderRadius: 8,
                                            background: '#0a1829',
                                            border: '1px solid #86daff',
                                            color: '#f2f7ff',
                                            fontSize: 13,
                                            fontWeight: 700,
                                            textDecoration: 'none',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                        }}
                                    >
                                        Enter 1 PM Matinee &amp; 8 PM Nightly CT
                                    </Link>
                                ) : null}
                            </div>
                            {modeAvailability?.tournaments === true ? (
                                <div data-lobby-nightly-reminder="true" style={{ marginTop: 4 }}>
                                    <NightlyReminderButton
                                        signedIn={Boolean(userId)}
                                        onSignIn={() => router.push('/auth/login?redirect=%2Fhub%2Ftrivia')}
                                    />
                                </div>
                            ) : null}
                        </section>
                    ) : null}
                    <TriviaLobbyMasteryBar userId={userId} authLoading={authLoading} />
                </main>
            </div>
        </PageTransition>
    );
}

/**
 * Keep the lobby capability display on the same server-only controls as the
 * destination routes. No private environment value is serialized; only the
 * two resolved booleans required to render an accurate launch state.
 */
export function getServerSideProps({ res } = {}) {
    if (res && typeof res.setHeader === 'function') {
        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    }
    const allTopics = listPublicQuizTopics();
    const featuredQuizTopics = allTopics.slice(0, 6).map((topic) => ({
        slug: topic.slug,
        title: topic.title,
        category: topic.category || topic.eyebrow || '',
        difficulty: topic.educationalLevel || 'Intermediate',
        questionCount: Array.isArray(topic.questions) ? topic.questions.length : 5,
    }));
    return {
        props: {
            modeAvailability: {
                pvp: isTriviaPvpReleased(process.env),
                tournaments: areTriviaTournamentsReleased(process.env),
            },
            featuredQuizTopics,
            totalQuizTopics: allTopics.length,
        },
    };
}
