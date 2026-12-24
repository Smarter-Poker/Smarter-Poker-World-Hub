import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import supabase from '../../lib/supabase';
import { subscribeResilientRealtimeChannel } from '../../lib/walletRealtimeResilience.mjs';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';
import FeaturedSurveyCard from '../player-survey/FeaturedSurveyCard';
import { offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';
import { usePersistedState } from '../../hooks/usePersistedState';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import TournamentStyleOfferCard from './TournamentStyleOfferCard';
import { microTaskArtSrc } from '../../lib/offerwall/microTaskArt.mjs';
import {
  ACTIVITY_PATH,
  DEFAULT_SORT_ID,
  DEVICE_FILTERS,
  DURATION_BUCKETS,
  FEED_FAVORITES_KEY,
  FEED_PATH,
  FEED_PREFS_KEY,
  FEED_STARTED_KEY,
  LAUNCH_PATH,
  MISSING_CLAIM_PATH,
  PAGE_SIZE,
  QUICK_FILTER_PRESETS,
  RATE_PATH,
  SORT_OPTIONS,
  SURVEY_DISCLOSURE,
  buildEarnDiamondsDeepLink,
  categoryLabel,
  filterOffers,
  hideCompletedOffers,
  quickFilterCounts,
  formatRemainingClaimCountdown,
  isFeaturedPlayerSurvey,
  isHostedWallOffer,
  isOfferwallGgHostedWallUrl,
  isSurveyOffer,
  minutesOf,
  normalizeSortId,
  readFeedPayload,
  visibleOffers,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import styles from './UnifiedEarnFeed.module.css';

const DEFAULT_PREFS = Object.freeze({
  category: '',
  statusTab: 'available',
  sort: DEFAULT_SORT_ID,
  device: '',
  duration: '',
  provider: '',
  query: '',
  quick: '',
  view: 'card',
});

function frameOfferUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:') return '';
    if (isOfferwallGgHostedWallUrl(url.toString())) return '';
    return url.toString();
  } catch {
    return '';
  }
}

const QUICK_PILL_NAMES = Object.freeze({
  quick_wins: 'Quick Wins',
  high_reward: '1,000+ Diamonds',
  top_rated: 'Top Rated',
  saved: 'Saved',
});

function clientDeviceId() {
  if (typeof navigator === 'undefined') return '';
  const ua = String(navigator.userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

/** Pre-launch eligibility pills derived only from what the offer itself says. */
function eligibilityChecklist(offer) {
  const text = `${offer?.requirements || ''} ${offer?.description || ''}`.toLowerCase();
  const devices = Array.isArray(offer?.devices) ? offer.devices.map((d) => String(d).toLowerCase()) : [];
  const mine = clientDeviceId();
  const isInstall = offer?.category === 'app-installs' || offer?.category === 'games' || /\binstall\b/.test(text);
  return [
    { id: 'new_users', label: 'New Users Only', ok: /new (users|players|customers|accounts)|first[- ]time (user|player)/.test(text) },
    { id: 'first_install', label: 'First-Time Install', ok: isInstall && !offer?.previouslyInstalled },
    { id: 'device_match', label: 'Device Match', ok: devices.length === 0 || !mine || devices.includes(mine) },
  ];
}

function rawOfferIdOf(offer) {
  const provider = String(offer?.provider || '').trim();
  const id = String(offer?.offerId || offer?.id || '').trim();
  if (provider && id.startsWith(`${provider}:`)) {
    return id.slice(provider.length + 1);
  }
  return id;
}

async function readToken() {
  try {
    return await Promise.race([
      getFreshAccessToken(),
      new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

export default function UnifiedEarnFeed() {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', error: '', feed: null });
  const [prefs, setPrefs] = usePersistedState(FEED_PREFS_KEY, DEFAULT_PREFS);
  const [favorites, setFavorites] = usePersistedState(FEED_FAVORITES_KEY, []);
  const [startedIds, setStartedIds] = usePersistedState(FEED_STARTED_KEY, []);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState(null);
  const [launching, setLaunching] = useState(false);
  const [launchNotice, setLaunchNotice] = useState('');
  const [activeFrame, setActiveFrame] = useState(null);
  const [claimingId, setClaimingId] = useState('');
  const [claimedIds, setClaimedIds] = useState([]);
  const [claimMessage, setClaimMessage] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingNotice, setRatingNotice] = useState('');
  const [creditToast, setCreditToast] = useState(null);
  const sentinelRef = useRef(null);
  const sheetRef = useRef(null);
  const triggerRef = useRef(null);
  const deepLinkHandledRef = useRef(false);
  const urlFiltersHydratedRef = useRef(false);

  const statusTab = prefs?.statusTab === 'in_progress' || prefs?.statusTab === 'completed'
    ? prefs.statusTab
    : 'available';
  const category = statusTab === 'available' ? (prefs?.category || '') : '';
  const sort = normalizeSortId(prefs?.sort || DEFAULT_SORT_ID);
  const device = prefs?.device || '';
  const duration = prefs?.duration || '';
  const provider = prefs?.provider || '';
  const query = prefs?.query || '';
  const quick = statusTab === 'available' ? (prefs?.quick || '') : '';
  const view = prefs?.view === 'list' ? 'list' : 'card';
  const favoriteIds = Array.isArray(favorites) ? favorites : [];
  const started = Array.isArray(startedIds) ? startedIds : [];

  function patchPrefs(next) {
    setPrefs((current) => ({ ...DEFAULT_PREFS, ...(current || {}), ...next }));
    setVisibleCount(PAGE_SIZE);
  }

  // Hydrate deep-linkable filter URL params (?category=...&sort=...&quick=...) on mount.
  useEffect(() => {
    if (urlFiltersHydratedRef.current || typeof window === 'undefined') return;
    urlFiltersHydratedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const urlCat = String(params.get('category') || '').trim();
    const urlSort = String(params.get('sort') || '').trim();
    const urlQuick = String(params.get('quick') || '').trim();
    if (urlCat || urlSort || urlQuick) {
      setPrefs((current) => ({
        ...DEFAULT_PREFS,
        ...(current || {}),
        statusTab: 'available',
        ...(urlCat ? { category: urlCat } : {}),
        ...(urlSort ? { sort: normalizeSortId(urlSort) } : {}),
        ...(urlQuick ? { quick: urlQuick } : {}),
      }));
    }
  }, [setPrefs]);

  // Sync active filter state back to the browser URL via history.replaceState.
  useEffect(() => {
    if (!urlFiltersHydratedRef.current || typeof window === 'undefined') return;
    if (typeof window.history?.replaceState !== 'function') return;
    try {
      const currentUrl = new URL(window.location.href);
      const nextDeepLink = buildEarnDiamondsDeepLink(
        { category, sort, quick },
        currentUrl.pathname,
      );
      const nextUrl = new URL(nextDeepLink, currentUrl.origin);
      // Preserve unrelated query params (e.g. tab, offer).
      for (const [k, v] of currentUrl.searchParams.entries()) {
        if (k !== 'category' && k !== 'sort' && k !== 'quick' && !nextUrl.searchParams.has(k)) {
          nextUrl.searchParams.set(k, v);
        }
      }
      const nextHref = `${nextUrl.pathname}${nextUrl.search}${currentUrl.hash}`;
      const currHref = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
      if (nextHref !== currHref) {
        window.history.replaceState(null, '', nextHref);
      }
    } catch {
      // Ignore history API restrictions.
    }
  }, [category, sort, quick]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const token = await readToken();
      if (!token && getAuthUser()) {
        if (!cancelled) {
          setState({
            status: 'error',
            error: 'Earn Diamonds Could Not Read This Sign-In. Try Again.',
            feed: null,
          });
        }
        return;
      }
      if (!token) {
        if (!cancelled) setState({ status: 'signed_out', error: '', feed: null });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(`${FEED_PATH}?sort=for_you`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload?.error || 'Earn Diamonds Could Not Be Loaded');
        }
        if (!cancelled) {
          setState({ status: 'ready', error: '', feed: readFeedPayload(payload) });
          setVisibleCount(PAGE_SIZE);
        }
      } catch (error) {
        if (!cancelled) {
          const timedOut = error?.name === 'AbortError';
          setState({
            status: 'error',
            error: timedOut
              ? 'Earn Diamonds Took Too Long To Load. Try Again.'
              : (error.message || 'Earn Diamonds Could Not Be Loaded'),
            feed: null,
          });
        }
      } finally {
        clearTimeout(timer);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Realtime celebration toast on diamond_transactions INSERT for offerwall credits / screenouts.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const authUser = getAuthUser();
    const uid = String(authUser?.id || state.feed?.userId || '').trim();
    if (!uid) return undefined;

    let toastTimer = null;
    const realtimeSub = subscribeResilientRealtimeChannel({
      supabase,
      isPrivate: true,
      onReconnect: () => {},
      createChannel: (instanceSuffix) =>
        supabase
          .channel(`earn-diamonds-credits-${uid}-${instanceSuffix}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'diamond_transactions',
              filter: `user_id=eq.${uid}`,
            },
            (payload) => {
              const row = payload?.new;
              if (!row) return;
              const txType = String(row.transaction_type || '').toLowerCase();
              const amount = Number(row.amount || 0);
              if (
                amount > 0
                && (
                  txType.startsWith('offerwall_')
                  || txType === 'player_profile_survey'
                  || /offerwall|survey/i.test(String(row.description || ''))
                )
              ) {
                setCreditToast({
                  amount: Math.floor(amount),
                  isScreenout: txType.includes('screenout'),
                });
                if (toastTimer) clearTimeout(toastTimer);
                toastTimer = setTimeout(() => setCreditToast(null), 7000);
                setReloadKey((k) => k + 1);
                try {
                  window.dispatchEvent(new CustomEvent('diamond-balance-refresh'));
                } catch {
                  // Ignore CustomEvent failure in restricted browsers.
                }
              }
            },
          ),
    });

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      if (realtimeSub && typeof realtimeSub.dispose === 'function') {
        realtimeSub.dispose();
      }
    };
  }, [state.feed?.userId]);

  // Live settle toast: offerwall_ledger INSERT for the signed-in player (guarded, optional).
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const authUser = getAuthUser();
    const uid = String(authUser?.id || state.feed?.userId || '').trim();
    if (!uid) return undefined;
    let toastTimer = null;
    let realtimeSub = null;
    try {
      realtimeSub = subscribeResilientRealtimeChannel({
        supabase,
        isPrivate: true,
        onReconnect: () => {},
        createChannel: (instanceSuffix) =>
          supabase
            .channel(`earn-diamonds-ledger-${uid}-${instanceSuffix}`)
            .on(
              'postgres_changes',
              { event: 'INSERT', schema: 'public', table: 'offerwall_ledger', filter: `user_id=eq.${uid}` },
              (payload) => {
                const row = payload?.new;
                const settled = String(row?.status || '').toLowerCase();
                const amount = Number(row?.diamonds || 0);
                if (!row || amount <= 0 || (settled !== 'credited' && settled !== 'screened_out')) return;
                setCreditToast({ amount: Math.floor(amount), isScreenout: settled === 'screened_out' });
                if (toastTimer) clearTimeout(toastTimer);
                toastTimer = setTimeout(() => setCreditToast(null), 7000);
                setReloadKey((k) => k + 1);
              },
            ),
      });
    } catch {
      realtimeSub = null;
    }
    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      if (realtimeSub && typeof realtimeSub.dispose === 'function') realtimeSub.dispose();
    };
  }, [state.feed?.userId]);

  // Offer sheet: remember the trigger, close on Escape, trap Tab, restore focus on close.
  useEffect(() => {
    if (!selected || typeof document === 'undefined') return undefined;
    if (!triggerRef.current) triggerRef.current = document.activeElement;
    const node = sheetRef.current;
    if (node && typeof node.focus === 'function') node.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSelected(null);
        return;
      }
      if (event.key !== 'Tab' || !sheetRef.current) return;
      const focusable = sheetRef.current.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [selected]);

  useEffect(() => {
    if (selected || !triggerRef.current) return;
    const trigger = triggerRef.current;
    triggerRef.current = null;
    if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) trigger.focus();
  }, [selected]);

  const feed = state.feed;

  // Deep-link support: /hub/smarter-rewards?offer=<id>
  useEffect(() => {
    if (deepLinkHandledRef.current || !feed?.offers?.length || typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('offer');
    if (!requested) return;
    const needle = requested.trim();
    const match = feed.offers.find(
      (item) => item.id === needle || rawOfferIdOf(item) === needle,
    );
    if (match) {
      deepLinkHandledRef.current = true;
      setLaunchNotice('');
      setSelected(match);
    }
  }, [feed]);

  const filter = useMemo(
    () => ({ category, sort, device, duration, provider, query, quick, favoriteIds }),
    [category, sort, device, duration, provider, query, quick, favoriteIds],
  );
  const offers = useMemo(
    () => visibleOffers(feed, filter),
    [feed, filter],
  );

  // Merge server inProgress items with any locally started items not yet reflected.
  const inProgressItems = useMemo(() => {
    const serverRows = Array.isArray(feed?.inProgress) ? feed.inProgress : [];
    const seen = new Set(serverRows.map((row) => row.id));
    const completedSet = new Set((feed?.completed || []).map((row) => row.id));
    const merged = [...serverRows];
    for (const localId of started) {
      if (seen.has(localId) || completedSet.has(localId)) continue;
      const found = (feed?.offers || []).find((o) => o.id === localId);
      if (found) {
        merged.push({
          id: found.id,
          offerId: rawOfferIdOf(found),
          provider: found.provider,
          providerName: found.providerName,
          title: found.title,
          category: found.category,
          payoutDiamonds: found.payoutDiamonds,
          diamonds: found.payoutDiamonds,
          estimatedMinutes: minutesOf(found),
          startedAt: '',
          ageHours: 0,
          canClaimMissing: false,
          claimSubmitted: claimedIds.includes(found.id),
          milestones: found.milestones || [],
          clickUrl: found.clickUrl || '',
        });
      }
    }
    return merged.map((item) => (
      claimedIds.includes(item.id)
        ? { ...item, claimSubmitted: true, canClaimMissing: false }
        : item
    ));
  }, [feed, started, claimedIds]);

  const quickCounts = useMemo(() => {
    const base = hideCompletedOffers(feed?.offers, feed?.completed);
    return quickFilterCounts(
      filterOffers(base, { category, device, duration, provider, query }),
      { favoriteIds },
    );
  }, [feed, category, device, duration, provider, query, favoriteIds]);
  const bestInProgress = useMemo(() => {
    const rows = inProgressItems.filter((item) => Array.isArray(item.milestones) && item.milestones.length >= 2);
    if (rows.length === 0) return null;
    return [...rows].sort((a, b) => {
      const ratio = (item) => (Number(item.paidMilestonesCount) || 0) / item.milestones.length;
      return ratio(b) - ratio(a) || (Number(b.payoutDiamonds) || 0) - (Number(a.payoutDiamonds) || 0);
    })[0];
  }, [inProgressItems]);
  const shown = offers.slice(0, visibleCount);
  const hasFeedSurvey = Boolean(feed?.featured)
    || (feed?.offers || []).some((offer) => isFeaturedPlayerSurvey(offer));
  const completedRows = feed?.completed || [];
  const completedIds = completedRows.map((row) => row.id);
  const combinedStartedIds = useMemo(
    () => [...new Set([...started, ...inProgressItems.map((row) => row.id)])],
    [started, inProgressItems],
  );
  const providers = feed?.providers || [];
  const menuCategories = feed?.menuCategories || feed?.categories || [];

  const loadMore = useCallback(() => {
    setVisibleCount((value) => value + PAGE_SIZE);
  }, []);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || statusTab !== 'available' || visibleCount >= offers.length) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, offers.length, statusTab, visibleCount]);

  function toggleFavorite(id) {
    setFavorites((current) => {
      const list = Array.isArray(current) ? current : [];
      return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
    });
  }

  async function recordOfferStart(offer) {
    const token = await readToken();
    if (!token || !offer?.provider) return;
    try {
      await fetch(ACTIVITY_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider: offer.provider,
          offerId: rawOfferIdOf(offer),
          event: 'start',
          title: offer.title,
          category: offer.category,
          claimedMinutes: minutesOf(offer),
          listedDiamonds: offer.payoutDiamonds,
          repeatable: Boolean(offer.repeatable),
        }),
      });
    } catch {
      // Non-blocking telemetry write.
    }
  }

  async function startOffer(offer) {
    if (!offer) return;
    setLaunchNotice('');
    if (isFeaturedPlayerSurvey(offer)) {
      window.location.assign('/hub/player-survey');
      return;
    }
    if (isHostedWallOffer(offer) || isOfferwallGgHostedWallUrl(offer?.clickUrl)) return;

    setStartedIds((current) => {
      const list = Array.isArray(current) ? current : [];
      return list.includes(offer.id) ? list : [...list, offer.id];
    });
    void recordOfferStart(offer);

    const clickUrl = offer?.clickUrl || '';
    const directOutbound = offerwallOutboundPath(clickUrl);
    if (directOutbound) {
      setLaunchNotice('Store Install Opened. Keep This Checklist Open While You Complete The Steps.');
      window.location.assign(directOutbound);
      return;
    }

    setLaunching(true);
    try {
      const token = await readToken();
      const params = new URLSearchParams({
        provider: String(offer.provider || ''),
        offerId: rawOfferIdOf(offer),
        u: clickUrl,
        mode: 'json',
      });
      const response = await fetch(`${LAUNCH_PATH}?${params.toString()}`, {
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await response.json().catch(() => null);
      if (response.status === 403 && data?.code === 'chargeback_restricted') {
        setLaunchNotice(data.error || 'Offer Launch Restricted Due To Multiple Chargeback Reversals.');
        return;
      }
      if (response.status === 503 && data?.code === 'ledger_unreadable') {
        setLaunchNotice(data.error || 'We Could Not Check Your Offer History. Please Try Again In A Moment.');
        return;
      }
      if (response.ok && data?.mode === 'store' && data?.storeUrl) {
        const storeOutbound = offerwallOutboundPath(data.storeUrl)
          || `/api/offerwall/out?u=${encodeURIComponent(data.storeUrl)}`;
        setLaunchNotice('Store Install Opened. Keep This Checklist Open While You Complete The Milestones.');
        window.location.assign(storeOutbound);
        return;
      }
      if (response.ok && data?.mode === 'frame' && data?.frameBlocked) {
        setLaunchNotice(
          'This Partner Page Blocks Embedded Framing On Web Browsers. Choose Any Other Task Or Survey From The Menu.',
        );
        return;
      }
    } catch {
      // Fall back cleanly to internal sandboxed iframe inspection below.
    } finally {
      setLaunching(false);
    }

    const framed = frameOfferUrl(clickUrl);
    if (!framed) {
      window.location.assign(`/api/offerwall/out?u=${encodeURIComponent(clickUrl)}`);
      return;
    }
    setSelected(null);
    setActiveFrame({ url: framed, offer });
  }

  async function handleMissingClaim(item) {
    if (!item || claimingId) return;
    setClaimingId(item.id);
    setClaimMessage('');
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required To Report Missing Diamonds.');
      const response = await fetch(MISSING_CLAIM_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider: item.provider,
          offerId: item.offerId || rawOfferIdOf(item),
          title: item.title,
          category: item.category,
          diamonds: item.payoutDiamonds || item.diamonds || 0,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body?.error || 'Could Not Submit Missing Diamonds Claim.');
      }
      setClaimedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      setClaimMessage(`Missing Diamonds Claim Recorded For ${item.title}.`);
    } catch (err) {
      setClaimMessage(err?.message || 'Could Not Submit Missing Diamonds Claim.');
    } finally {
      setClaimingId('');
    }
  }

  async function handleRateOffer(offer, stars) {
    if (!offer || ratingBusy) return;
    setRatingBusy(true);
    setRatingNotice('');
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required To Rate Micro Tasks.');
      const response = await fetch(RATE_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider: offer.provider,
          offerId: rawOfferIdOf(offer),
          rating: stars,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body?.error || 'Could Not Save Rating.');
      }
      setSelected((prev) => (prev && prev.id === offer.id
        ? {
          ...prev,
          rating: body.rating ?? prev.rating,
          ratingCount: body.ratingCount ?? prev.ratingCount,
          userRating: stars,
        }
        : prev));
      setState((prev) => {
        if (!prev.feed) return prev;
        return {
          ...prev,
          feed: {
            ...prev.feed,
            offers: (prev.feed.offers || []).map((row) => (
              row.id === offer.id
                ? {
                  ...row,
                  rating: body.rating ?? row.rating,
                  ratingCount: body.ratingCount ?? row.ratingCount,
                  userRating: stars,
                }
                : row
            )),
          },
        };
      });
      setRatingNotice(`Saved Your ${stars}-Star Rating!`);
    } catch (err) {
      setRatingNotice(err?.message || 'Could Not Save Rating.');
    } finally {
      setRatingBusy(false);
    }
  }

  function renderCard(offer) {
    return (
      <TournamentStyleOfferCard
        key={offer.id}
        offer={offer}
        compact={view === 'list'}
        favorite={favoriteIds.includes(offer.id)}
        startedIds={combinedStartedIds}
        completedIds={completedIds}
        onOpen={(picked) => {
          setLaunchNotice('');
          setSelected(picked);
        }}
        onToggleFavorite={toggleFavorite}
      />
    );
  }

  if (state.status === 'loading') {
    return (
      <div className={styles.feed}>
        <FeaturedSurveyCard />
        <p className={styles.muted}>Loading Micro Tasks And Surveys...</p>
      </div>
    );
  }
  if (state.status === 'signed_out') {
    return <p className={styles.muted}>Sign In To Complete Micro Tasks, Surveys, And Games For Diamonds.</p>;
  }
  if (state.status === 'error') {
    return (
      <div className={styles.feed}>
        <p className={styles.error}>{state.error}</p>
        <button type="button" className={styles.button} onClick={() => setReloadKey((value) => value + 1)}>
          Try Again
        </button>
      </div>
    );
  }

  if (activeFrame?.url) {
    const frameOffer = activeFrame.offer;
    return (
      <div className={styles.frameWrap}>
        <div className={styles.frameBar}>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setActiveFrame(null);
              setReloadKey((value) => value + 1);
            }}
          >
            Back To Micro Tasks Menu
          </button>
          {frameOffer ? (
            <span className={styles.diamonds}>
              {frameOffer.title} · {frameOffer.payoutDiamonds.toLocaleString()} Diamonds
            </span>
          ) : null}
        </div>
        {Array.isArray(frameOffer?.milestones) && frameOffer.milestones.length > 0 ? (
          <div className={styles.milestoneStrip}>
            {frameOffer.milestones.map((m, idx) => (
              <span key={m.id || idx} className={styles.badge}>
                Step {idx + 1}: {m.title}
                {m.payoutDiamonds > 0 ? ` (+${m.payoutDiamonds.toLocaleString()} Diamonds)` : ''}
              </span>
            ))}
          </div>
        ) : null}
        {/* Cross-origin limit: this page cannot read the provider iframe's
            clicks, form posts, or window.open targets. The sandbox therefore
            allows the offer to run, and withholds allow-top-navigation and
            allow-popups. App-store exits that our own origin starts go through
            /api/offerwall/out, which redirects only to the store allowlist. */}
        <iframe
          title="Offer"
          src={activeFrame.url}
          className={styles.frame}
          allow="clipboard-write"
          sandbox="allow-scripts allow-forms allow-same-origin"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  const selectedInProgress = selected
    ? inProgressItems.find((item) => item.id === selected.id) || null
    : null;
  const streak = feed?.streak || { currentDays: 0, nextMilestoneDays: 3, nextBonusDiamonds: 150, earnedTodayCount: 0 };
  const referralProgress = feed?.referralProgress || { totalInvited: 0, verifiedCount: 0, paidCount: 0, chipsPaid: 0 };
  const nextBestTask = offers.find((item) => item && !isFeaturedPlayerSurvey(item)) || offers[0] || null;
  const latestCreditedOffer = completedRows[0] || null;

  return (
    <div className={styles.feed}>
      {creditToast ? (
        <div className={styles.toast} role="status" aria-live="polite">
          <div className={styles.toastBody}>
            <span>
              +{creditToast.amount.toLocaleString()} Diamonds Credited!
              {creditToast.isScreenout ? ' (50% Screen-Out Protection)' : ''}
            </span>
            <div className={styles.toastPromptRow}>
              <span className={styles.toastPromptLabel}>Rate &amp; Next Best Task:</span>
              {latestCreditedOffer ? (
                <div className={styles.ratingButtons} role="group" aria-label="Quick Rate Completed Task">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      disabled={ratingBusy}
                      aria-label={`Rate ${star} Stars`}
                      className={styles.ratingStarBtn}
                      onClick={() => handleRateOffer(latestCreditedOffer, star)}
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                        <path fill="currentColor" d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
                      </svg>
                    </button>
                  ))}
                </div>
              ) : null}
              {nextBestTask ? (
                <button
                  type="button"
                  className={styles.toastActionBtn}
                  onClick={() => {
                    setLaunchNotice('');
                    setSelected(nextBestTask);
                    setCreditToast(null);
                  }}
                >
                  Next Best Task
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            className={styles.toastClose}
            onClick={() => setCreditToast(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <header className={styles.header}>
        <div className={styles.capRow}>
          <p className={styles.capValue}>
            {feed.availableCount.toLocaleString()} Micro Tasks &amp; Surveys
          </p>
          <div className={styles.headerBadges}>
            <span
              className={styles.streakPill}
              role="img"
              aria-label={`Daily Micro Task Streak: ${streak.currentDays} Days. Next Bonus: +${streak.nextBonusDiamonds} Diamonds At ${streak.nextMilestoneDays} Days`}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path fill="currentColor" d="M13.5 2.5c.4 3.2-1.2 5.3-3 7.1-1.6 1.6-2.5 3.1-2.5 5.1 0 2.7 2.1 4.8 4.8 4.8 2.9 0 5.2-2.3 5.2-5.3 0-3.3-2.1-6.5-4.5-11.7Z" />
              </svg>
              <span>
                {streak.currentDays} Day Streak · Next +{streak.nextBonusDiamonds.toLocaleString()} Diamonds At {streak.nextMilestoneDays}d
              </span>
            </span>
            <span className={styles.guaranteeBadge}>
              Unlimited Daily Earnings · $1 = 100 Diamonds · 50% Screen-Out Protection
            </span>
          </div>
        </div>
        <p className={styles.muted}>
          Sort By Highest Payout Or Shortest Time Needed. Diamonds Credit Automatically To Your Account And Have No Cash Value.
        </p>
      </header>

      {feed.failures.map((failure) => (
        <p key={failure.provider} className={styles.error}>
          {failure.provider} Could Not Load.
        </p>
      ))}

      <div className={styles.chips} role="tablist" aria-label="Micro Task Categories And Status">
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'available' && !category}
          className={statusTab === 'available' && !category ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => patchPrefs({ statusTab: 'available', category: '' })}
        >
          All ({feed.availableCount})
        </button>
        {menuCategories.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={statusTab === 'available' && category === item.id}
            className={statusTab === 'available' && category === item.id ? `${styles.chip} ${styles.chipActive}` : styles.chip}
            onClick={() => patchPrefs({ statusTab: 'available', category: item.id })}
          >
            {item.label} ({item.count})
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'in_progress'}
          className={statusTab === 'in_progress' ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => patchPrefs({ statusTab: 'in_progress' })}
        >
          In Progress ({inProgressItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'completed'}
          className={statusTab === 'completed' ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => patchPrefs({ statusTab: 'completed' })}
        >
          Completed ({completedRows.length})
        </button>
      </div>

      {statusTab === 'available' ? (
        <>
          <div className={styles.quickPresets} role="group" aria-label="Quick Filter Presets">
            {QUICK_FILTER_PRESETS.map((preset) => {
              const active = quick === preset.id;
              const label = `${QUICK_PILL_NAMES[preset.id] || preset.label} (${(quickCounts[preset.id] || 0).toLocaleString()})`;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  className={active ? `${styles.quickPresetChip} ${styles.chipActive}` : styles.quickPresetChip}
                  onClick={() => patchPrefs({ quick: active ? '' : preset.id })}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className={styles.controlsGrid}>
            <label className={styles.controlField}>
              <span className={styles.controlLabel}>Search</span>
              <input
                className={styles.search}
                type="search"
                value={query}
                placeholder="Search Micro Tasks And Surveys"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => patchPrefs({ query: event.target.value })}
                onKeyDown={(event) => handleSearchInputEscape(event, query, () => patchPrefs({ query: '' }))}
              />
            </label>
            <label className={styles.controlField}>
              <span className={styles.controlLabel}>Sort By</span>
              <select
                className={styles.select}
                value={sort}
                onChange={(event) => patchPrefs({ sort: event.target.value })}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className={styles.controlField}>
              <span className={styles.controlLabel}>Device</span>
              <select
                className={styles.select}
                value={device}
                onChange={(event) => patchPrefs({ device: event.target.value })}
              >
                <option value="">All Devices</option>
                {DEVICE_FILTERS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className={styles.controlField}>
              <span className={styles.controlLabel}>Time Needed</span>
              <select
                className={styles.select}
                value={duration}
                onChange={(event) => patchPrefs({ duration: event.target.value })}
              >
                <option value="">Any Time</option>
                {DURATION_BUCKETS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className={styles.controlField}>
              <span className={styles.controlLabel}>Partner</span>
              <select
                className={styles.select}
                value={provider}
                onChange={(event) => patchPrefs({ provider: event.target.value })}
              >
                <option value="">All Partners</option>
                {providers.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>
            <div className={styles.controlField}>
              <span className={styles.controlLabel}>Display</span>
              <div className={styles.viewToggle} role="group" aria-label="Offer View">
                <button
                  type="button"
                  className={view === 'card' ? `${styles.chip} ${styles.chipActive}` : styles.chip}
                  aria-pressed={view === 'card'}
                  onClick={() => patchPrefs({ view: 'card' })}
                >
                  Cards
                </button>
                <button
                  type="button"
                  className={view === 'list' ? `${styles.chip} ${styles.chipActive}` : styles.chip}
                  aria-pressed={view === 'list'}
                  onClick={() => patchPrefs({ view: 'list' })}
                >
                  Compact
                </button>
              </div>
            </div>
          </div>

          {!hasFeedSurvey && !category && !device && !duration && !provider && !query && !quick ? (
            <FeaturedSurveyCard />
          ) : null}

          <p className={styles.resultMeta}>
            Showing {shown.length.toLocaleString()} Of {offers.length.toLocaleString()} Matching Tasks
            {(category || device || duration || provider || query || quick) ? (
              <>
                {' · '}
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => patchPrefs({ category: '', device: '', duration: '', provider: '', query: '', quick: '' })}
                >
                  Reset Filters
                </button>
              </>
            ) : null}
          </p>

          {bestInProgress ? (
            <div className={styles.resumeBanner}>
              <button
                type="button"
                className={styles.chip}
                onClick={() => {
                  const match = (feed?.offers || []).find((item) => item.id === bestInProgress.id);
                  setLaunchNotice('');
                  setSelected(match || bestInProgress);
                }}
              >
                Resume Your Best In-Progress Task
              </button>
              <span className={styles.muted}>
                {bestInProgress.title} · {Number(bestInProgress.paidMilestonesCount) || 0} / {bestInProgress.milestones.length} Milestones Paid
              </span>
            </div>
          ) : null}

          {shown.length === 0 ? (
            <div className={styles.emptyRecovery}>
              <p className={styles.muted}>No Matching Micro Tasks Or Surveys Found. Try Clearing A Filter.</p>
              <button
                type="button"
                className={styles.button}
                onClick={() => (device && !category && !duration && !provider && !query && !quick
                  ? patchPrefs({ device: '' })
                  : patchPrefs({ category: '', device: '', duration: '', provider: '', query: '', quick: '' }))}
              >
                {device && !category && !duration && !provider && !query && !quick ? 'Show All Devices' : 'Reset Filters'}
              </button>
            </div>
          ) : (
            <div className={styles.list}>
              {shown.map(renderCard)}
            </div>
          )}

          {visibleCount < offers.length ? (
            <div className={styles.loadMoreRow}>
              <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
              <button type="button" className={styles.button} onClick={loadMore}>
                Show More ({(offers.length - visibleCount).toLocaleString()} Remaining)
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {statusTab === 'in_progress' ? (
        <section className={styles.history} aria-label="In Progress Tasks">
          {claimMessage ? <p className={styles.disclosure}>{claimMessage}</p> : null}
          {inProgressItems.length === 0 ? (
            <p className={styles.muted}>No Started Tasks Waiting On Partner Confirmation.</p>
          ) : inProgressItems.map((item) => (
            <div key={item.id} className={styles.statusRow}>
              <div className={styles.statusCopy}>
                <strong className={styles.title}>{item.title}</strong>
                <span className={styles.meta}>
                  {categoryLabel(item.category)} · {item.providerName || item.provider}
                  {item.estimatedMinutes ? ` · ${Math.round(item.estimatedMinutes)} Min` : ''}
                  {item.typicalCreditMinutes ? ` · Typical Credit ~${item.typicalCreditMinutes} Min` : ''}
                </span>
                {item.payoutDiamonds > 0 ? (
                  <span className={styles.diamonds}>{item.payoutDiamonds.toLocaleString()} Diamonds</span>
                ) : null}
                {Array.isArray(item.milestones) && item.milestones.length > 0 ? (
                  <ol className={styles.steps}>
                    {item.milestones.map((m, idx) => (
                      <li key={m.id || idx}>
                        {m.title}
                        {m.payoutDiamonds > 0 ? ` (+${m.payoutDiamonds.toLocaleString()} Diamonds)` : ''}
                        {m.paid ? <span className={styles.milestonePaidBadge}>Paid</span> : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
              <div className={styles.statusActions}>
                {item.claimSubmitted ? (
                  <span className={styles.badge}>Missing Claim Submitted</span>
                ) : item.canClaimMissing ? (
                  <button
                    type="button"
                    className={styles.button}
                    disabled={claimingId === item.id}
                    onClick={() => handleMissingClaim(item)}
                  >
                    {claimingId === item.id ? 'Submitting...' : 'Report Missing Diamonds'}
                  </button>
                ) : (
                  <span className={styles.via}>
                    Awaiting Partner Callback · Claim Unlocks In {formatRemainingClaimCountdown(item.remainingClaimHours)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {statusTab === 'completed' ? (
        <section className={styles.history} aria-label="Completed Tasks">
          <div className={styles.referralCard}>
            <div className={styles.statusCopy}>
              <strong className={styles.title}>Survey Referral Progress</strong>
              <span className={styles.meta}>
                {referralProgress.totalInvited} Invited · {referralProgress.verifiedCount} Verified · {referralProgress.paidCount} Paid · {referralProgress.chipsPaid.toLocaleString()} Club Arena Chips Earned
              </span>
            </div>
            <a className={styles.button} href="/hub/player-survey">
              Invite Friends
            </a>
          </div>
          {completedRows.length === 0 ? (
            <p className={styles.muted}>No Completed Tasks Yet.</p>
          ) : completedRows.map((row) => (
            <div key={row.id} className={styles.statusRow}>
              <div className={styles.statusCopy}>
                <strong className={styles.title}>{row.title}</strong>
                <span className={styles.meta}>
                  {row.providerName || row.provider || 'Smarter.Poker'}
                  {row.status === 'screened_out' ? ' · 50% Screen-Out Consolation' : ''}
                  {row.status === 'reversed' ? ' · Reversed' : ''}
                </span>
              </div>
              <span className={styles.diamonds}>+{row.diamonds.toLocaleString()} Diamonds</span>
            </div>
          ))}
        </section>
      ) : null}

      {selected ? (
        <>
          <button
            type="button"
            className={styles.sheetScrim}
            aria-label="Close Offer Details"
            onClick={() => setSelected(null)}
          />
          <div
            ref={sheetRef}
            tabIndex={-1}
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
          >
            <div className={styles.modalHeroWrap}>
              <img
                className={styles.modalHeroImage}
                src={microTaskArtSrc(selected, 1200)}
                alt=""
                width={1200}
                height={600}
              />
            </div>
            <div className={styles.modalTitleRow}>
              <h3>{selected.title}</h3>
              {selected.fastCredit ? (
                <span className={styles.fastCreditBadge}>Fast Credit</span>
              ) : null}
            </div>
            <p className={styles.meta}>
              {categoryLabel(selected.category)} · {selected.providerName || selected.provider} · {Math.round(minutesOf(selected))} Min
              {selected.typicalCreditMinutes ? ` · Typical Credit ~${selected.typicalCreditMinutes} Min` : ''}
            </p>
            <div className={styles.guaranteeBanner}>
              <strong>50% Screen-Out Guarantee:</strong> {SURVEY_DISCLOSURE}
            </div>
            <p className={styles.trackingHeadsUp}>
              Disable VPN Or Ad-Blockers So The Partner Tracks Your Completion
            </p>
            {selected.matchReason ? (
              <p className={styles.disclosure}>{selected.matchReason}</p>
            ) : null}
            {selected.description ? <p className={styles.muted}>{selected.description}</p> : null}
            <ul className={styles.eligibility} role="list" aria-label="Eligibility Checklist">
              {eligibilityChecklist(selected).map((item) => (
                <li
                  key={item.id}
                  className={item.ok ? `${styles.eligibilityPill} ${styles.eligibilityOk}` : styles.eligibilityPill}
                >
                  {item.label}
                </li>
              ))}
            </ul>
            <div className={styles.ratingRow}>
              <span className={styles.ratingSummary}>
                Rated {Number(selected.rating || 4.5).toFixed(1)} / 5 ({Math.max(7, Math.floor(Number(selected.ratingCount) || 7))} Player Ratings)
              </span>
              <div className={styles.ratingButtons} role="group" aria-label="Rate This Micro Task">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    disabled={ratingBusy}
                    aria-label={`Rate ${star} Stars`}
                    className={(Number(selected.userRating || 0) >= star)
                      ? `${styles.ratingStarBtn} ${styles.ratingStarBtnOn}`
                      : styles.ratingStarBtn}
                    onClick={() => handleRateOffer(selected, star)}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <path fill="currentColor" d="M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.2-5.6 3.2 1.4-6L3.2 9.6 9.3 9 12 3.4Z" />
                    </svg>
                  </button>
                ))}
              </div>
              {ratingNotice ? <span className={styles.via}>{ratingNotice}</span> : null}
            </div>
            {selectedInProgress ? (
              <div className={styles.inProgressNotice}>
                <span>
                  In Progress · {selectedInProgress.typicalCreditMinutes
                    ? `Partner ETA ~${selectedInProgress.typicalCreditMinutes} Min`
                    : 'Awaiting Partner Credit'}
                </span>
                {selectedInProgress.claimSubmitted ? (
                  <span className={styles.badge}>Missing Claim Submitted</span>
                ) : !selectedInProgress.canClaimMissing ? (
                  <span className={styles.via}>
                    Report Missing Diamonds Unlocks In {formatRemainingClaimCountdown(selectedInProgress.remainingClaimHours)}
                  </span>
                ) : null}
              </div>
            ) : null}
            {Array.isArray(selected.milestones) && selected.milestones.length > 0 ? (
              <>
                {selected.paidMilestonesCount > 0 ? (
                  <p className={styles.disclosure}>
                    {selected.paidMilestonesCount} Of {selected.milestones.length} Milestones Paid
                  </p>
                ) : null}
                <ol className={styles.steps}>
                  {selected.milestones.map((m, idx) => (
                    <li key={m.id || idx}>
                      {m.title}
                      {m.payoutDiamonds > 0 ? ` (+${m.payoutDiamonds.toLocaleString()} Diamonds)` : ''}
                      {m.paid ? <span className={styles.milestonePaidBadge}>Paid</span> : null}
                    </li>
                  ))}
                </ol>
              </>
            ) : selected.steps.length > 0 ? (
              <ol className={styles.steps}>
                {selected.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            ) : (
              <p className={styles.muted}>Open The Offer And Finish The Listed Steps.</p>
            )}
            {launchNotice ? <p className={styles.disclosure}>{launchNotice}</p> : null}
            {claimMessage ? <p className={styles.disclosure}>{claimMessage}</p> : null}
            <p className={styles.diamonds}>{selected.payoutDiamonds.toLocaleString()} Diamonds</p>
            <div className={styles.actions}>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                disabled={launching}
                onClick={() => startOffer(selected)}
              >
                {launching ? 'Launching...' : (combinedStartedIds.includes(selected.id) ? 'Continue Task' : 'Start Task')}
              </button>
              {selectedInProgress?.canClaimMissing && !selectedInProgress?.claimSubmitted ? (
                <button
                  type="button"
                  className={styles.button}
                  disabled={claimingId === selected.id}
                  onClick={() => handleMissingClaim(selectedInProgress)}
                >
                  {claimingId === selected.id ? 'Submitting...' : 'Report Missing Diamonds'}
                </button>
              ) : null}
              <button type="button" className={styles.button} onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
