/**
 * PERSONAL ASSISTANT · Approved #SMARTERDESIGN Landing Hub
 * /hub/personal-assistant
 *
 * Approved landing hierarchy:
 * 1. Review My Play (first & primary selection, A♠ K♠ illustration -> /hub/personal-assistant/review)
 * 2. Virtual Sandbox (major illustrated selection, A♥ 4♠ 5♠ illustration -> /hub/personal-assistant/sandbox)
 * 3. My Leaks (third illustrated selection, K♥ Q♥ illustration -> /hub/personal-assistant/leaks)
 * 4. Quick access bar: Log A Hand (in-app modal) & My Coaching Plan (/hub/personal-assistant/leaks?tab=plan)
 *    plus Settings in the top bar (/hub/personal-assistant/leaks?settings=1).
 *
 * All landing-page body controls open functionality inside Personal Assistant.
 * Locked global header (UniversalHeader) and fixed global footer (HubPageShell + bottom-nav-routes) are preserved.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  AlertTriangle,
  ChevronRight,
  RotateCw,
} from 'lucide-react';

import SEOHead from '../../../src/components/seo/SEOHead';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import PageTransition from '../../../src/components/transitions/PageTransition';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import HubPageShell from '../../../src/components/ui/HubPageShell';
import PullToRefresh from '../../../src/components/ui/PullToRefresh';
import toast from '../../../src/stores/toastStore';
import { useLoadFailsafe } from '../../../src/hooks/useLoadFailsafe';
import { useOnlineStatus, OFFLINE_TOAST } from '../../../src/hooks/useOnlineStatus';
import { useHaptics } from '../../../src/hooks/useHaptics';
import { useModalHistory } from '../../../src/hooks/useModalHistory';
import { getMenuConfig } from '../../../src/config/hamburgerMenus';
import { getFreshAccessToken } from '../../../src/lib/authUtils';
import { useRecentSessions, useAssistantStats } from '../../../src/hooks/useAssistant';
import { useFeatureGate } from '../../../src/components/gates/FeatureGatePopup';
import styles from '../../../src/styles/worlds/PersonalAssistantHub.module.css';
import PersonalAssistantCopyPolicy from '../../../src/components/personal-assistant/PersonalAssistantCopyPolicy';
import { APPROVED_LANDING_SPRITE, ApprovedChrome, ApprovedIllustration, ApprovedTitleLight } from '../../../src/components/personal-assistant/ApprovedLandingArt';
import { recordPaMilestone } from '../../../src/lib/personal-assistant/telemetry.mjs';

const LiveSpotQuickEntry = dynamic(
  () => import('../../../src/components/personal-assistant/LiveSpotQuickEntry'),
  { ssr: false },
);

const PA_SEO_FAQS = Object.freeze([
  {
    q: 'How Does Personal Assistant Identify Statistical Poker Leaks Instead Of Single-Hand Variance?',
    a: 'Personal Assistant Groups Your Audited Decisions By Street, Table Position, Pot Geometry, And Action Class Rather Than Judging One Isolated Cooler. A Pattern Is Flagged As An Active Leak Only When Repeated Deviations From Audited Solver Baselines Compound Measurable Expected Value Loss Over Multiple Samples, Keeping Normal Card Variance Separate From True Strategic Habits.',
  },
  {
    q: 'Can I Use Personal Assistant During Live Cash Games Or Active Online Tournaments?',
    a: 'No. Personal Assistant Is Strictly A Post-Session Study And Hand Review Workspace Built For Off-Table Improvement. Every Audit, Virtual Sandbox Exploration, And Corrective Review Drill Operates On Completed Hands And Archived Training Sessions To Uphold Fair Play Standards Across Live Cardrooms And Online Clubs.',
  },
  {
    q: 'How Do Saved Hands, Virtual Sandbox, And My Leaks Connect Into One Improvement Loop?',
    a: 'Start By Logging A Live Hand Or Importing Your Completed Club Arena Hands Inside Review My Play. Next, Explore Alternative Sizing Lines And Runouts Inside Virtual Sandbox To Understand Why Certain Combos Shift Frequency. Finally, Track Recurring Patterns Inside My Leaks And Schedule Spaced-Repetition Corrective Drills Until Live Results Confirm The Fix.',
  },
]);

export default function PersonalAssistantPage() {
  const router = useRouter();
  const { user, initializing: authInitializing } = useAvatar();
  const [mounted, setMounted] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [liveSpotOpen, setLiveSpotOpen] = useState(false);

  const haptic = useHaptics();
  const online = useOnlineStatus();

  const requireOnline = useCallback(() => {
    if (online) return true;
    toast.error(OFFLINE_TOAST);
    return false;
  }, [online]);

  const closeMenu = useCallback(() => setShowMenu(false), []);
  useModalHistory(showMenu, closeMenu);
  const closeLiveSpot = useCallback(() => setLiveSpotOpen(false), []);
  useModalHistory(liveSpotOpen, closeLiveSpot);

  const { guardAction, UpgradePopup } = useFeatureGate('personal_assistant');
  const menuConfig = getMenuConfig('personal-assistant', user, {}, {});

  const {
    isLoading: sessionsLoading,
    error: sessionsError,
    refetch: refetchSessions,
  } = useRecentSessions(5, { userId: user?.id, ready: !authInitializing });

  const {
    stats,
    isLoading: statsLoading,
    isDemo: statsDemo,
    error: statsError,
    refetch: refetchStats,
  } = useAssistantStats({ userId: user?.id, ready: !authInitializing });

  const [dataLoading, setDataLoading] = useState(true);
  useEffect(() => {
    setDataLoading(true);
  }, [user?.id]);
  useEffect(() => {
    if (!statsLoading && !sessionsLoading) setDataLoading(false);
  }, [statsLoading, sessionsLoading]);
  useLoadFailsafe(dataLoading, setDataLoading);
  const statsBusy = statsLoading && dataLoading;
  const sessionsBusy = sessionsLoading && dataLoading;

  useEffect(() => { setMounted(true); }, []);

  // Direct deep-link handoff: ?hand=<uuid>, ?leak=<id>, or ?tab=<tab> routes inside Personal Assistant.
  useEffect(() => {
    if (router?.isReady === false) return;
    const searchParams = typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
    const readParam = (key) => {
      const val = router?.query?.[key];
      const raw = Array.isArray(val) ? val[0] : (val ?? searchParams?.get(key));
      return typeof raw === 'string' ? raw.trim() : '';
    };
    const handId = readParam('hand') || readParam('handId');
    const leakId = readParam('leak') || readParam('leakId');
    const tabVal = readParam('tab');
    if (!handId && !leakId && !tabVal) return;

    const params = new URLSearchParams();
    if (handId) params.set('hand', handId);
    if (leakId) params.set('leak', leakId);
    if (tabVal) params.set('tab', tabVal);
    params.set('source', readParam('source') || 'personal-assistant');
    for (const extra of ['format', 'drill', 'status', 'view']) {
      const v = readParam(extra);
      if (v) params.set(extra, v);
    }
    const targetUrl = `/hub/personal-assistant/leaks?${params.toString()}`;
    if (typeof router?.replace === 'function') {
      router.replace(targetUrl);
    } else if (typeof router?.push === 'function') {
      router.push(targetUrl);
    }
  }, [
    router,
    router?.isReady,
    router?.query?.hand,
    router?.query?.handId,
    router?.query?.leak,
    router?.query?.leakId,
    router?.query?.tab,
    router?.query?.source,
    router?.query?.format,
    router?.query?.drill,
    router?.query?.status,
    router?.query?.view,
  ]);

  const [reloadKey, setReloadKey] = useState(0);
  const [savedHandsCount, setSavedHandsCount] = useState(null);
  const [unreviewedHandsCount, setUnreviewedHandsCount] = useState(null);
  const [savedHandsLoading, setSavedHandsLoading] = useState(false);
  const [coachingSnapshot, setCoachingSnapshot] = useState(null);
  const activeUserIdRef = useRef(user?.id || null);
  activeUserIdRef.current = user?.id || null;
  const prevOverviewUserIdRef = useRef(user?.id || null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleAssistantUpdate = () => {
      try { refetchSessions?.(); } catch (_) {}
      try { refetchStats?.(); } catch (_) {}
      setReloadKey((n) => n + 1);
    };
    window.addEventListener('pa-sandbox-updated', handleAssistantUpdate);
    window.addEventListener('pa-leak-review-updated', handleAssistantUpdate);
    return () => {
      window.removeEventListener('pa-sandbox-updated', handleAssistantUpdate);
      window.removeEventListener('pa-leak-review-updated', handleAssistantUpdate);
    };
  }, [refetchSessions, refetchStats]);

  // Fetch owner's live saved hands counts + coaching focus when signed in (with AbortController + timeout).
  useEffect(() => {
    const currentUserId = user?.id || null;
    if (prevOverviewUserIdRef.current !== currentUserId) {
      prevOverviewUserIdRef.current = currentUserId;
      setSavedHandsCount(null);
      setUnreviewedHandsCount(null);
      setCoachingSnapshot(null);
    }

    if (authInitializing || !currentUserId) {
      setSavedHandsCount(null);
      setUnreviewedHandsCount(null);
      setSavedHandsLoading(false);
      setCoachingSnapshot(null);
      return undefined;
    }

    const expectedUserId = currentUserId;
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), 8000)
      : null;
    setSavedHandsLoading(true);

    const loadPersonalOverview = async () => {
      try {
        const token = await getFreshAccessToken();
        if (cancelled || activeUserIdRef.current !== expectedUserId) return;
        if (!token) {
          setSavedHandsCount(null);
          setUnreviewedHandsCount(null);
          setCoachingSnapshot(null);
          setSavedHandsLoading(false);
          return;
        }
        const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
        const [savedRes, coachRes] = await Promise.allSettled([
          fetch('/api/poker/saved-hands?limit=1', { cache: 'no-store', headers, signal: controller.signal }),
          fetch('/api/assistant/coaching', { cache: 'no-store', headers, signal: controller.signal }),
        ]);

        if (cancelled || activeUserIdRef.current !== expectedUserId) return;

        if (savedRes.status === 'fulfilled' && savedRes.value.ok) {
          const payload = await savedRes.value.json().catch(() => null);
          if (!cancelled && activeUserIdRef.current === expectedUserId) {
            if (payload?.success && Array.isArray(payload.hands)) {
              const countsComplete = payload.countsComplete !== false
                && Number.isFinite(payload.totalCount) && Number.isFinite(payload.unreviewedCount);
              const total = countsComplete ? payload.totalCount : null;
              const unreviewed = countsComplete ? payload.unreviewedCount : null;
              setSavedHandsCount(total);
              setUnreviewedHandsCount(unreviewed);
            } else {
              setSavedHandsCount(null);
              setUnreviewedHandsCount(null);
            }
          }
        } else if (!cancelled && activeUserIdRef.current === expectedUserId) {
          setSavedHandsCount(null);
          setUnreviewedHandsCount(null);
        }

        if (coachRes.status === 'fulfilled' && coachRes.value.ok) {
          const payload = await coachRes.value.json().catch(() => null);
          if (!cancelled && activeUserIdRef.current === expectedUserId) {
            setCoachingSnapshot(payload?.success && payload?.snapshot ? payload.snapshot : null);
          }
        } else if (!cancelled && activeUserIdRef.current === expectedUserId) {
          setCoachingSnapshot(null);
        }
      } catch (err) {
        if (!cancelled && activeUserIdRef.current === expectedUserId) {
          setSavedHandsCount(null);
          setUnreviewedHandsCount(null);
          setCoachingSnapshot(null);
          if (err?.name !== 'AbortError') {
            console.warn('[Personal Assistant] overview fetch skipped:', err?.message || err);
          }
        }
      } finally {
        if (timeoutId !== null && typeof window !== 'undefined') {
          window.clearTimeout(timeoutId);
        }
        if (!cancelled && activeUserIdRef.current === expectedUserId) {
          setSavedHandsLoading(false);
        }
      }
    };

    loadPersonalOverview();
    return () => {
      cancelled = true;
      if (timeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeoutId);
      }
      controller.abort();
    };
  }, [authInitializing, user?.id, reloadKey]);

  const openInternalRoute = useCallback((route) => {
    haptic('light');
    router.push(route);
  }, [haptic, router]);

  const openLiveSpot = useCallback(() => {
    haptic('light');
    if (!guardAction()) return;
    setLiveSpotOpen(true);
  }, [haptic, guardAction]);

  const retryAssistantData = useCallback(async () => {
    if (isRetrying) return;
    if (!requireOnline()) return;
    haptic('light');
    setIsRetrying(true);
    setDataLoading(true);
    try {
      setReloadKey((n) => n + 1);
      await Promise.allSettled([
        Promise.resolve(refetchStats?.()),
        Promise.resolve(refetchSessions?.()),
      ]);
    } finally {
      setIsRetrying(false);
      setDataLoading(false);
    }
  }, [isRetrying, requireOnline, haptic, refetchStats, refetchSessions]);

  const dataSyncError = statsError || sessionsError;
  const isSignedOut = !user?.id;
  const isSampleStats = Boolean(statsDemo || stats?.isDemo);
  const statsUnavailable = isSignedOut || isSampleStats || Boolean(statsError) || statsBusy;
  const parseMetric = (val) => (
    !statsUnavailable && typeof val === 'number' && Number.isFinite(val) ? val : null
  );
  const activeLeakCount = parseMetric(stats?.leaksFound);
  const resolvedLeakCount = parseMetric(stats?.resolvedLeaks);
  const topFocusTitle = coachingSnapshot?.priorities?.[0]?.title
    || coachingSnapshot?.trainingPlan?.modules?.[0]?.title
    || null;
  const hasDebriefPending = !isSignedOut
    && (((unreviewedHandsCount ?? 0) > 0) || ((activeLeakCount ?? 0) > 0));
  const defaultFocus = 'Your Saved Hands. Your Next Improvement.';
  const dynamicFocusSubtitle = topFocusTitle
    ? `Focus: ${topFocusTitle}`
    : !isSignedOut && (unreviewedHandsCount ?? 0) > 0
      ? `Next Best Action: Debrief ${unreviewedHandsCount.toLocaleString()} Unreviewed ${unreviewedHandsCount === 1 ? 'Hand' : 'Hands'}`
      : !isSignedOut && (activeLeakCount ?? 0) > 0
        ? `Next Best Action: Fix ${activeLeakCount.toLocaleString()} Active ${activeLeakCount === 1 ? 'Leak' : 'Leaks'}`
        : defaultFocus;

  const checkingHands = 'Checking Your Saved Hands…';
  const readyToReviewText = isSignedOut
    ? 'Sign In To Access Your Saved Hands'
    : savedHandsLoading
      ? checkingHands
      : savedHandsCount === null
        ? 'Open Your Saved Hands Queue'
        : savedHandsCount === 0
          ? 'No Saved Hands Yet'
          : (unreviewedHandsCount ?? 0) > 0
            ? `${unreviewedHandsCount.toLocaleString()} ${unreviewedHandsCount === 1 ? 'Review' : 'Reviews'} Ready`
            : 'All Saved Hands Reviewed';

  const leaksSummaryText = isSignedOut
    ? 'Sign In To Inspect Your Patterns'
    : statsBusy
      ? 'Syncing Leak Summary…'
      : resolvedLeakCount !== null && activeLeakCount !== null
        ? `${resolvedLeakCount.toLocaleString()} Leaks Fixed · ${activeLeakCount.toLocaleString()} Open`
        : 'Run A Club Arena Leak Audit';

  const skeleton = (
    <div className={styles.skel} aria-hidden="true">
      <div className={`${styles.skelBlock} ${styles.skelCard}`} />
      <div className={`${styles.skelBlock} ${styles.skelCard}`} />
    </div>
  );

  return (
    <PageTransition disableInitialAnimation>
      <Head><link rel="preload" as="image" href={APPROVED_LANDING_SPRITE} fetchPriority="high" /></Head>
      <SEOHead
        title="Personal Poker Assistant Home"
        description="Review Your Saved Hands, Explore Scenarios In Virtual Sandbox, And Fix Leaks Inside Personal Assistant On Smarter.Poker."
        canonical="/hub/personal-assistant"
        jsonLd={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'SoftwareApplication',
              name: 'Smarter.Poker Personal Assistant',
              applicationCategory: 'EducationalApplication',
              operatingSystem: 'Web, iOS, Android',
              url: 'https://smarter.poker/hub/personal-assistant',
              description: 'Review Your Saved Hands, Explore Scenarios In Virtual Sandbox, And Fix Leaks Inside Personal Assistant On Smarter.Poker.',
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
              publisher: { '@id': 'https://smarter.poker/#organization' },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
                { '@type': 'ListItem', position: 2, name: 'World Hub', item: 'https://smarter.poker/hub' },
                { '@type': 'ListItem', position: 3, name: 'Personal Assistant', item: 'https://smarter.poker/hub/personal-assistant' },
              ],
            },
            {
              '@type': 'FAQPage',
              '@id': 'https://smarter.poker/hub/personal-assistant#faq',
              url: 'https://smarter.poker/hub/personal-assistant',
              inLanguage: 'en-US',
              mainEntity: PA_SEO_FAQS.map((item) => ({
                '@type': 'Question',
                name: item.q,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: item.a,
                },
              })),
            },
          ],
        }}
      />

      <PersonalAssistantCopyPolicy />
      <HubPageShell
        className="pa"
        maxWidth={1200}
        header={<UniversalHeader pageDepth={1} onMenuClick={() => setShowMenu(!showMenu)} />}
      >
        <div className={styles.page}>
          <HamburgerMenu
            isOpen={showMenu}
            onClose={closeMenu}
            direction="left"
            theme="pa"
            user={user}
            menuItems={menuConfig.menuItems}
            bottomLinks={menuConfig.bottomLinks}
          />

          <PullToRefresh onRefresh={retryAssistantData} disabled={showMenu}>
            <div className={styles.landingMain} id="overview" data-tutorial="activity">
              {/* First-frame server-rendered hero header (no data-dependent values) */}
              <section className={`${styles.frame} ${styles.hero}`} aria-labelledby="assistant-title" data-tutorial="nav">
                <div className={styles.landingHeader}>
                  <ApprovedTitleLight className={styles.titleLight} />
                  <div className={styles.landingTitleBlock}>
                    <ApprovedChrome kind="title" className={styles.chromeOverlay} />
                    <h1 id="assistant-title" className={styles.landingTitle}>Personal Assistant</h1>
                  </div>
                  <button
                    type="button"
                    className={styles.settingsButton}
                    aria-label="Review Settings"
                    title="Review Settings"
                    onClick={() => openInternalRoute('/hub/personal-assistant/leaks?settings=1')}
                  >
                    <ApprovedChrome kind="settings" className={styles.chromeOverlay} />
                    <ApprovedIllustration kind="settings" className={styles.settingsIcon} />
                    <span>Review Settings</span>
                  </button>
                </div>
              </section>

              {/* Paint the primary illustration before loading personalized details. */}
                  {mounted && dataSyncError && (
                    <div className={styles.syncAlert} role="alert">
                      <span className={styles.syncAlertIcon} aria-hidden="true">
                        <AlertTriangle size={18} />
                      </span>
                      <span className={styles.syncAlertCopy}>
                        <strong>Live Data Could Not Refresh</strong>
                        <small>Your Saved Poker Data Is Unchanged. Retry To Refresh Sessions And Stats.</small>
                      </span>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={retryAssistantData}
                        disabled={isRetrying}
                      >
                        <RotateCw size={14} aria-hidden="true" />
                        {isRetrying ? 'Retrying' : 'Retry Now'}
                      </button>
                    </div>
                  )}

                  {/* Three Approved Illustrated Primary Selections */}
                  <div className={styles.deck}>
                    {/* 1. Review My Play (First & Primary Selection) */}
                    <section
                      className={`${styles.featureCard} ${styles.featureCardPrimary}`}
                      aria-labelledby="card-review-title"
                      data-tutorial="mission"
                      data-card-href="/hub/personal-assistant/review"
                      onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest('a, button')) return;
                        openInternalRoute('/hub/personal-assistant/review');
                      }}
                    >
                      <ApprovedChrome kind="review" className={styles.chromeOverlay} />
                      <div className={styles.featureArtWrap}>
                        <ApprovedIllustration
                          kind="review"
                          label="Review My Play Featuring Ace Of Spades And King Of Spades With Magnifying Glass"
                          className={styles.featureArt}
                        />
                      </div>
                      <div className={styles.featureBody}>
                        <div className={styles.featureEyebrowRow}>
                          <span className={styles.featureEyebrow}>Recommended</span>
                        </div>
                        <h2 id="card-review-title" className={styles.featureTitle}>Review My Play</h2>
                        <p className={styles.featureFocus}>
                          {mounted ? dynamicFocusSubtitle : defaultFocus}
                        </p>
                        <p className={styles.featureMeta} aria-live="polite">
                          <ApprovedIllustration kind="target" className={styles.statusIcon} />
                          <span>{mounted ? readyToReviewText : checkingHands}</span>
                        </p>
                        <div className={styles.featureActions}>
                          <Link
                            href="/hub/personal-assistant/review"
                            className={styles.featureCtaPrimary}
                            onClick={(event) => {
                              event.preventDefault();
                              openInternalRoute('/hub/personal-assistant/review');
                            }}
                          >
                            <ApprovedChrome kind="primaryButton" className={styles.chromeOverlay} />
                            <span>Start Review</span>
                          </Link>
                        </div>
                      </div>
                    </section>

                    {!mounted ? skeleton : (<>
                    {/* 2. Virtual Sandbox (Second Major Illustrated Selection: A♥ 4♠ 5♠) */}
                    <section
                      className={`${styles.featureCard} ${styles.featureCardSandbox}`}
                      aria-labelledby="card-sandbox-title"
                      data-tutorial="systems"
                      data-card-href="/hub/personal-assistant/sandbox"
                      onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest('a, button')) return;
                        openInternalRoute('/hub/personal-assistant/sandbox');
                      }}
                    >
                      <ApprovedChrome kind="sandbox" className={styles.chromeOverlay} />
                      <div className={styles.featureArtWrap}>
                        <ApprovedIllustration
                          kind="sandbox"
                          label="Virtual Sandbox Poker Table Displaying Ace Of Hearts, Four Of Spades, And Five Of Spades"
                          className={styles.featureArt}
                        />
                      </div>
                      <div className={styles.featureBody}>
                        <h2 id="card-sandbox-title" className={styles.featureTitle}>Virtual Sandbox</h2>
                        <p className={styles.featureSubtitle}>
                          Explore Poker Scenarios Inside Your Assistant.
                        </p>
                        <div className={styles.featureActions}>
                          <Link
                            prefetch={false}
                            href="/hub/personal-assistant/sandbox"
                            className={styles.featureCtaSecondary}
                            onClick={(event) => {
                              event.preventDefault();
                              openInternalRoute('/hub/personal-assistant/sandbox');
                            }}
                          >
                            <ApprovedChrome kind="secondaryButton" className={styles.chromeOverlay} />
                            <span>Open Sandbox</span>
                          </Link>
                        </div>
                      </div>
                    </section>

                    {/* 3. My Leaks (Third Illustrated Selection: K♥ Q♥, Aligned 1:1 With Virtual Sandbox Above It) */}
                    <section
                      className={`${styles.featureCard} ${styles.featureCardLeaks}`}
                      aria-labelledby="card-leaks-title"
                      data-tutorial="stats"
                      data-card-href="/hub/personal-assistant/leaks"
                      onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest('a, button')) return;
                        openInternalRoute('/hub/personal-assistant/leaks');
                      }}
                    >
                      <ApprovedChrome kind="leaks" className={styles.chromeOverlay} />
                      <div className={styles.featureArtWrap}>
                        <ApprovedIllustration
                          kind="leaks"
                          label="My Leaks Magnifying Glass Over King Of Hearts And Queen Of Hearts"
                          className={styles.featureArt}
                        />
                      </div>
                      <div className={styles.featureBody}>
                        <div className={styles.leaksHeadRow}>
                          <h2 id="card-leaks-title" className={styles.featureTitle}>My Leaks</h2>
                          <p className={styles.featureStatusRow} aria-live="polite">
                            <ApprovedIllustration kind="check" className={styles.statusIcon} />
                            {resolvedLeakCount !== null && activeLeakCount !== null ? (
                              <span>
                                <strong title={`${activeLeakCount.toLocaleString()} Open`}>{resolvedLeakCount.toLocaleString()} Leaks Fixed</strong>
                              </span>
                            ) : <span className={styles.statusMessage}>{leaksSummaryText}</span>}
                          </p>
                        </div>
                        <p className={styles.featureSubtitle}>
                          See The Patterns In Your Play That Need Work.
                        </p>
                        <div className={styles.featureActions}>
                          <Link
                            href="/hub/personal-assistant/leaks"
                            className={styles.featureCtaSecondary}
                            onClick={(event) => {
                              event.preventDefault();
                              openInternalRoute('/hub/personal-assistant/leaks');
                            }}
                          >
                            <ApprovedChrome kind="secondaryButton" className={styles.chromeOverlay} />
                            <span>View My Leaks</span>
                          </Link>
                        </div>
                      </div>
                    </section>
                    </>)}
                  </div>

                  {/* Dedicated Matching Metallic Chrome Post-Session Debrief Action (Never Crowding Review My Play) */}
                  {mounted && hasDebriefPending && (
                    <div className={styles.debriefStrip}>
                      <Link
                        href="/hub/personal-assistant/review"
                        className={styles.debriefChromeBtn}
                        data-post-session-debrief="true"
                        onClick={(event) => {
                          event.preventDefault();
                          recordPaMilestone('post_session_debrief_clicked', { surface: 'landing' });
                          openInternalRoute('/hub/personal-assistant/review');
                        }}
                      >
                        <ApprovedChrome kind="secondaryButton" className={styles.chromeOverlay} />
                        <ApprovedIllustration kind="target" className={styles.debriefIcon} />
                        <span>Post-Session Debrief</span>
                        <ChevronRight size={20} aria-hidden="true" />
                      </Link>
                    </div>
                  )}

                  {/* Quick Access Utility Strip: Log A Hand & My Coaching Plan (All Inside Personal Assistant) */}
                  {mounted && <section className={styles.utilityBar} aria-label="Quick Assistant Tools" data-tutorial="loop">
                    <button
                      type="button"
                      className={styles.utilityCard}
                      data-live-spot-card="home"
                      onClick={openLiveSpot}
                    >
                      <span className={styles.utilityIcon} aria-hidden="true">
                        <ApprovedIllustration kind="log" className={styles.utilityArt} />
                      </span>
                      <span className={styles.utilityCopy}>
                        <strong>Log A Hand</strong>
                        <span>Enter Or Paste A Hand</span>
                      </span>
                    </button>

                    <Link
                      href="/hub/personal-assistant/leaks?tab=plan"
                      className={styles.utilityCard}
                      onClick={(event) => {
                        event.preventDefault();
                        openInternalRoute('/hub/personal-assistant/leaks?tab=plan');
                      }}
                    >
                      <span className={styles.utilityIcon} aria-hidden="true">
                        <ApprovedIllustration kind="coaching" className={styles.utilityArt} />
                      </span>
                      <span className={styles.utilityCopy}>
                        <strong>My Coaching Plan</strong>
                        <span>
                          {sessionsBusy
                            ? 'Syncing Coaching Plan…'
                            : 'Goals And Weekly Focus'}
                        </span>
                      </span>
                    </Link>
                  </section>}

              {/* Server-Rendered Educational Methodology & FAQ Guide */}
              <section
                data-pa-seo-guide="true"
                aria-labelledby="pa-methodology-heading"
                style={{
                  marginTop: 28,
                  padding: '22px 20px',
                  borderRadius: 8,
                  background: 'rgba(10, 26, 43, 0.9)',
                  border: '1px solid rgba(56, 189, 248, 0.24)',
                  color: '#E4E6EB',
                  display: 'grid',
                  gap: 18,
                }}
              >
                <header style={{ display: 'grid', gap: 6 }}>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                    Post-Session Poker Study Methodology
                  </p>
                  <h2 id="pa-methodology-heading" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#E4E6EB', lineHeight: 1.3 }}>
                    How Smarter.Poker Personal Assistant Turns Raw Hands Into Measurable Winrate Gains
                  </h2>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
                    Most Poker Players Study In Circles Because They Rewatch Isolated Bad Beats Without Separating Card Variance From Repeatable Strategic Mistakes. Smarter.Poker Personal Assistant Replaces Guesswork With A Structured Post-Session Study Loop Connecting Saved Hand Reviews, Multi-Street Scenario Exploration In Virtual Sandbox, Provenance-Audited Leak Detection, And Spaced-Repetition Corrective Drills Inside One Workspace.
                  </p>
                </header>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                  <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                      1. Capture And Audit Every Key Decision
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                      Log Live Casino Spots Using Plain-English Shorthand Or Import Your Private Club Arena Sessions Directly Into Review My Play. Every Completed Hand Is Preserved Street By Street With Exact Stacks, Pot Sizes, Positions, And Board Cards. Whenever An Exact Solver Node Exists, Decisions Receive Transparent Action-EV Grading; Unmatched Lines Remain Replay-Only Rather Than Fabricating Approximations.
                    </p>
                  </article>

                  <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                      2. Stress-Test Lines In Virtual Sandbox
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                      Open Any Reviewed Spot Directly On The Virtual Sandbox Table To Test Alternate Bet Sizes, Villain Ranges, Turn Overcards, And River Runouts Across Holdem And Pot-Limit Omaha. Real-Time Pot Odds, Minimum Defense Frequency, And Range Advantage Displays Help You Internalize Why Certain Hands Prefer Checking For Showdown Value While Other Combos Barrel For Fold Equity And Thin Value.
                    </p>
                  </article>

                  <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                      3. Eliminate Recurring Leaks With Spaced Repetition
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                      My Leaks Surfaces Statistical Habits Ranked By Total Big Blind Bleed Across Preflop 3-Bet Pots, Flop Continuation Bets, Turn Double Barrels, And River Bluff-Catching. Each Confirmed Leak Automatically Enters A Spaced-Repetition Drill Queue Paired With Validated PioSOLVER Sister Spots And Weekly Coaching Focus Plans So Corrections Stick Under Real Table Pressure.
                    </p>
                  </article>
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                    Core Standards Of Evidence-Backed Post-Session Study
                  </h3>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: '#94a3b8' }}>
                    Reliable Poker Coaching Demands Strict Honesty About Sample Size And Solver Provenance. Personal Assistant Separates Exact Solver Matches From Heuristic Notes, Never Reveals Unshown Opponent Hole Cards From Non-Showdown Hands, And Tracks Trend Sparklines Across Consecutive Audits So You Can Verify When An Emerging Weakness Transitions To Improving And Finally To Verified Fixed In Live Play.
                  </p>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: '#94a3b8' }}>
                    Whether You Grind 6-Max No-Limit Holdem Cash Tables, Multi-Table Tournaments With Independent Chip Model Bubble Pressure, Or Four-Card And Five-Card Pot-Limit Omaha Sessions, Consistent Weekly Review Beats Marathon Study Cramming. Spend Ten Minutes After Each Session Logging Your Two Toughest River Or Turn Decisions, Inspecting Range Equity Shifts Inside Virtual Sandbox, And Completing One Due Spaced-Repetition Drill Before Sitting Down Again. Over Thirty Days Of Disciplined Review, Small Big Blind Savings On Recurring Turn Barrels, Blind-Versus-Blind Defenses, And Polarized River Decisions Compound Directly Into Measurable Winrate Stability Across Both Live Cardrooms And Private Online Clubs.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <Link href="/hub/personal-assistant/review" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      Open Review My Play
                    </Link>
                    <Link prefetch={false} href="/hub/personal-assistant/sandbox" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      Open Virtual Sandbox
                    </Link>
                    <Link href="/hub/personal-assistant/leaks" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      Inspect My Leaks
                    </Link>
                    <Link href="/hub/personal-assistant/leaks?tab=plan" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      Open My Coaching Plan
                    </Link>
                    <Link href="/hub/personal-assistant/leaks?settings=1" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      Configure Review Settings
                    </Link>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                    Frequently Asked Questions
                  </h3>
                  {PA_SEO_FAQS.map((faq) => (
                    <article
                      key={faq.q}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 6,
                        background: '#040d18',
                        border: '1px solid rgba(56, 189, 248, 0.16)',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#38BDF8', lineHeight: 1.4 }}>
                        {faq.q}
                      </h4>
                      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                        {faq.a}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          </PullToRefresh>
        </div>
      </HubPageShell>

      {liveSpotOpen && (
        <LiveSpotQuickEntry
          open
          onClose={closeLiveSpot}
          onAnalyzed={() => setReloadKey((n) => n + 1)}
        />
      )}

      {UpgradePopup}
    </PageTransition>
  );
}
