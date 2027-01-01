import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import supabase from '../../lib/supabase';
import { getAuthUser } from '../../lib/authUtils';
import FeaturedSurveyCard from '../player-survey/FeaturedSurveyCard';
import { usePersistedState } from '../../hooks/usePersistedState';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import TournamentStyleOfferCard from './TournamentStyleOfferCard';
import TaskSheet, { ThumbKeys } from './TaskSheet';
import ProblemSheet from './ProblemSheet';
import TaskFrame from './TaskFrame';
import useTaskLaunch, { readToken } from './useTaskLaunch';
import { CompletedTasks, HoldScreen, InProgressTasks } from './TaskProgress';
import { CREDIT_WATCH_MS, justFinished, readNewCredits } from '../../lib/offerwall/creditWatch.mjs';
import { TASK_ENDED, rawOfferIdOf } from '../../lib/offerwall/openTask.mjs';
import {
  becausePicks,
  FEED_FAVORITES_KEY,
  ACTIVITY_PATH,
  FEED_PATH,
  FEED_STARTED_KEY,
  VIEW_EVENT,
  MISSING_CLAIM_PATH,
  PAGE_SIZE,
  RATE_PATH,
  SAVED_PATH,
  TASK_KEYS,
  isFeaturedPlayerSurvey,
  listTasks,
  minutesOf,
  needsPhone,
  newerFeed,
  nextEasyTask,
  readFeedPayload,
  openingTaskKey,
  shownTaskKeys,
  taskKeyFromLink,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import { nativeAppRequestHeaders } from '../../lib/offerwall/nativeAppClient.mjs';
import DeviceTestKit from './DeviceTestKit';
import { readFeedCache, writeFeedCache } from '../../lib/offerwall/feedClientCache.mjs';
import { createOfferwallViewBatcher } from '../../lib/offerwall/viewImpressionBatcher.mjs';
import styles from './UnifiedEarnFeed.module.css';

const SURVEYS_AGAIN_MS = 4000;
// Before December 26, 2026 these belonged to the browser, whoever was signed in.
const FAVORITES_ON_ACCOUNT_KEY = 'smarter-earn-feed-favorites-on-account';
const TO_SEND_KEY = 'smarter-earn-feed-favorites-to-send';

export default function UnifiedEarnFeed() {
  const [reloadKey, setReloadKey] = useState(0);
  const [alertsUnsaved, setAlertsUnsaved] = useState(false);
  const [state, setState] = useState({ status: 'loading', error: '', feed: null });
  // Until the player presses one, the first key is lit.
  const [pressedKey, setPressedKey] = useState('');
  const [query, setQuery] = useState('');
  const [chosenTab, setChosenTab] = useState('available');
  const [allDevices, setAllDevices] = useState(false);
  const [endedIds, setEndedIds] = useState([]);
  // What this browser remembers is one player's, not the next player's.
  const creditUserId = String(state.feed?.userId || '').trim();
  const [favorites, setFavorites] = usePersistedState(`${FEED_FAVORITES_KEY}:${creditUserId}`, []);
  const [startedIds, setStartedIds] = usePersistedState(`${FEED_STARTED_KEY}:${creditUserId}`, []);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState(null);
  const [endedNotice, setEndedNotice] = useState('');
  const [activeFrame, setActiveFrame] = useState(null);
  const [claimingId, setClaimingId] = useState('');
  const [claimedIds, setClaimedIds] = useState([]);
  const [claimMessage, setClaimMessage] = useState('');
  const [problemOffer, setProblemOffer] = useState(null);
  const [spendNotice, setSpendNotice] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingNotice, setRatingNotice] = useState('');
  const [creditToast, setCreditToast] = useState(null);
  const sentinelRef = useRef(null);
  const endedNoticeRef = useRef(null);
  const deepLinkHandledRef = useRef(false);
  const surveysReadAgainRef = useRef(false);
  const viewedIdsRef = useRef(new Set());
  const viewBatcherRef = useRef(null);

  const favoriteIds = Array.isArray(favorites) ? favorites : [];
  const started = Array.isArray(startedIds) ? startedIds : [];

  // A link saved with the old filters opens the nearest key.
  useEffect(() => {
    setPressedKey(taskKeyFromLink(window.location.search));
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Tasks already on screen stay there when a later read fails.
    const failed = (error) => setState((current) => (current.feed ? current : { status: 'error', error, feed: null }));
    async function load() {
      const token = await readToken();
      if (!token && getAuthUser()) {
        if (!cancelled) failed('Your Sign-In Could Not Be Read. Please Try Again.');
        return;
      }
      if (!token) {
        if (!cancelled) setState({ status: 'signed_out', error: '', feed: null });
        return;
      }
      const cachedUser = getAuthUser()?.id || '';
      const cached = typeof window !== 'undefined' ? readFeedCache(window.sessionStorage, cachedUser) : null;
      if (cached?.payload && !cancelled) {
        const warm = readFeedPayload(cached.payload);
        setState((current) => (current.feed ? current : { status: 'ready', error: '', feed: warm }));
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(FEED_PATH, {
          headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}` }),
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({}));
        if (response.status === 401 || payload?.error === 'SESSION_REVOKED') {
          if (!cancelled) setState({ status: 'signed_out', error: '', feed: null });
          return;
        }
        if (!response.ok) {
          throw new Error('feed_not_read');
        }
        if (!cancelled) {
          const next = readFeedPayload(payload);
          writeFeedCache(window.sessionStorage, next.userId, payload);
          setState((current) => ({ status: 'ready', error: '', feed: newerFeed(current.feed, next) }));
          fetch('/api/offerwall/leaderboard', {
            headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}` }),
          }).then((boardRes) => boardRes.json()).then((board) => {
            if (cancelled || !Array.isArray(board?.entries)) return;
            setState((current) => (current.feed
              ? { ...current, feed: { ...current.feed, leaderboard: board.entries, leaderboardOptOut: board.optedOut === true } }
              : current));
          }).catch(() => {});
        }
      } catch (error) {
        if (!cancelled) {
          failed(error?.name === 'AbortError'
            ? 'Tasks Took Too Long To Load. Please Try Again.'
            : 'Tasks Could Not Be Loaded. Please Try Again.');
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

  useEffect(() => {
    viewedIdsRef.current.clear();
    if (viewBatcherRef.current) {
      viewBatcherRef.current.dispose({ flush: true });
      viewBatcherRef.current = null;
    }
    if (typeof window === 'undefined' || !creditUserId) return undefined;
    const batcher = createOfferwallViewBatcher({
      sendBatch: async (views, { unloading = false } = {}) => {
        if (!Array.isArray(views) || views.length === 0) return;
        const token = await readToken();
        if (!token) return;
        await fetch(ACTIVITY_PATH, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ event: VIEW_EVENT, views }),
          ...(unloading ? { keepalive: true } : {}),
        }).catch(() => {});
      },
    });
    viewBatcherRef.current = batcher;
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        batcher.flushIfDue({ unloading: true });
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      batcher.dispose({ flush: true });
      if (viewBatcherRef.current === batcher) viewBatcherRef.current = null;
    };
  }, [creditUserId]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof document.querySelectorAll !== 'function' || !creditUserId) return undefined;
    const cards = Array.from(document.querySelectorAll('[data-offer-id]'));
    if (!cards.length) return undefined;
    const seen = viewedIdsRef.current;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.getAttribute('data-offer-id');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const offer = (state.feed?.offers || []).find((row) => row.id === id);
        if (!offer || isFeaturedPlayerSurvey(offer)) continue;
        viewBatcherRef.current?.enqueue({
          provider: offer.provider,
          offerId: rawOfferIdOf(offer),
          title: offer.title,
          category: offer.category,
          listingProof: offer.listingProof || undefined,
        });
      }
    }, { threshold: 0.5 });
    for (const card of cards) observer.observe(card);
    return () => observer.disconnect();
  }, [creditUserId, state.feed, visibleCount, pressedKey, query]);

  // Surveys come from slow partners. The list did not wait for them, so it is read once more.
  const surveysPending = state.feed?.surveysPending === true;
  useEffect(() => {
    if (!surveysPending || surveysReadAgainRef.current) return undefined;
    const timer = setTimeout(() => {
      surveysReadAgainRef.current = true;
      setReloadKey((value) => value + 1);
    }, SURVEYS_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [surveysPending]);

  // Credit toast: read this player's new payments on opening, on coming back to
  // the page, and every 30 seconds while it is on screen.
  useEffect(() => {
    if (typeof window === 'undefined' || !creditUserId) return undefined;
    const storageKey = `earn-diamonds-credit-seen:${creditUserId}`;
    let since = '';
    try {
      since = window.localStorage.getItem(storageKey) || '';
    } catch {
      // Private browsing: this visit still works, the next one starts fresh.
    }
    let stopped = false;
    let reading = false;
    async function check() {
      if (stopped || reading || document.visibilityState !== 'visible') return;
      reading = true;
      const found = await readNewCredits(supabase, { userId: creditUserId, since }).catch(() => null);
      reading = false;
      if (stopped || !found) return;
      const before = since;
      since = found.since;
      try {
        window.localStorage.setItem(storageKey, since);
      } catch {
        // As above.
      }
      if (found.amount <= 0) return;
      setRatingNotice('');
      setCreditToast({ amount: found.amount, isScreenout: found.isScreenout, before, stars: 0 });
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new CustomEvent('diamond-balance-refresh'));
    }
    check();
    const timer = setInterval(check, CREDIT_WATCH_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [creditUserId]);

  // A task the partner has ended leaves the list at once.
  const feed = useMemo(() => (state.feed && endedIds.length > 0
    ? { ...state.feed, offers: state.feed.offers.filter((offer) => !endedIds.includes(offer.id)) }
    : state.feed), [state.feed, endedIds]);

  useEffect(() => {
    if (endedNotice) endedNoticeRef.current?.focus();
  }, [endedNotice]);

  // Deep-link support: /hub/smarter-rewards?offer=<id>
  useEffect(() => {
    if (deepLinkHandledRef.current || !feed?.offers?.length || typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('offer');
    if (!requested) return;
    const needle = requested.trim();
    const named = (item) => item.id === needle || rawOfferIdOf(item) === needle;
    const match = feed.offers.find(named) || feed.inProgress.find(named);
    // It may be one of the surveys still on their way.
    if (!match && feed.surveysPending && !surveysReadAgainRef.current) return;
    deepLinkHandledRef.current = true;
    if (match) setSelected(match);
    else setEndedNotice(TASK_ENDED);
  }, [feed]);

  const keys = shownTaskKeys(feed?.offers, favoriteIds);
  // Taking the last saved task away takes its key away too.
  const pressed = keys.find((key) => key.id === pressedKey);
  const lit = pressed || keys.find((key) => key.id === openingTaskKey(feed)) || TASK_KEYS[1];
  // Opened on Highest Pay because nothing here is easy: our survey still leads, as under Easy.
  const opening = !pressed && lit.id === 'top';
  const searching = Boolean(query.trim());
  const { tasks: listed, elsewhere } = useMemo(
    () => listTasks(feed, { key: lit.id, query, savedIds: favoriteIds, allDevices, surveyFirst: opening }),
    [feed, lit.id, query, favorites, allDevices, opening],
  );
  const picks = (lit.id === 'easy' || opening) && !searching ? becausePicks(feed) : [];
  const offers = picks.length > 0 ? listed.filter((offer) => !picks.includes(offer)) : listed;
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [lit.id, query, allDevices]);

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

  const shown = offers.slice(0, visibleCount);
  const hasFeedSurvey = Boolean(feed?.featured)
    || (feed?.offers || []).some((offer) => isFeaturedPlayerSurvey(offer));
  const completedRows = feed?.completed || [];
  const completedIds = completedRows.map((row) => row.id);
  const combinedStartedIds = useMemo(
    () => [...new Set([...started, ...inProgressItems.map((row) => row.id)])],
    [started, inProgressItems],
  );
  // Nothing started means nothing to look for: a new player sees tasks, not tabs.
  const holdRows = Array.isArray(feed?.holds) ? feed.holds : [];
  const hasStarted = inProgressItems.length + completedRows.length + holdRows.length > 0;
  const statusTab = hasStarted ? chosenTab : 'available';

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

  async function saveOnAccount(offerId, isSaved) {
    const token = await readToken();
    if (!token) return null;
    const response = await fetch(SAVED_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ offerId, saved: isSaved }),
    });
    const body = await response.json().catch(() => ({}));
    return Array.isArray(body?.saved) ? body.saved : null;
  }

  // Saved tasks belong to the account. What this browser held from before is
  // sent up once, then the account's list is the list.
  const accountSaved = state.feed?.saved || null;
  useEffect(() => {
    if (!accountSaved) return;
    const toSendKey = `${TO_SEND_KEY}:${creditUserId}`;
    let older = [];
    try {
      const store = window.localStorage;
      const unsent = store.getItem(FAVORITES_ON_ACCOUNT_KEY) === '1' ? null : store.getItem(FEED_FAVORITES_KEY);
      if (unsent) store.setItem(toSendKey, unsent);
      store.removeItem(FEED_FAVORITES_KEY);
      store.removeItem(FEED_STARTED_KEY);
      const held = JSON.parse(store.getItem(toSendKey) || '[]');
      older = (Array.isArray(held) ? held : []).filter((id) => !accountSaved.includes(id)).slice(0, 50);
    } catch {
      // Without storage there is nothing older to send.
    }
    setFavorites([...accountSaved, ...older]);
    (async () => {
      for (const id of older) if (!await saveOnAccount(id, true)) return;
      window.localStorage.removeItem(toSendKey);
    })().catch(() => {});
    // Runs when the feed brings a list, not when a star is pressed.
  }, [accountSaved]);

  function toggleFavorite(id) {
    const isSaved = !favoriteIds.includes(id);
    setFavorites(isSaved ? [...favoriteIds, id] : favoriteIds.filter((item) => item !== id));
    saveOnAccount(id, isSaved)
      .then((list) => { if (list) setFavorites(list); })
      .catch(() => {});
  }

  const launch = useTaskLaunch({
    onEnded(offer, words) {
      setEndedIds((current) => [...current, offer.id]);
      setSelected(null);
      setEndedNotice(words);
      setReloadKey((value) => value + 1);
    },
    onStarted(offer) {
      setStartedIds((current) => {
        const list = Array.isArray(current) ? current : [];
        return list.includes(offer.id) ? list : [...list, offer.id];
      });
    },
    onFrame(offer, url) {
      setSelected(null);
      setActiveFrame({ url, offer });
    },
  });

  function openSheet(offer) {
    setEndedNotice('');
    launch.reset();
    setRatingNotice('');
    setClaimMessage('');
    setSelected(offer);
    // Its key says Send To My Phone, so one press sends it.
    if (needsPhone(offer)) launch.sendToPhone(offer);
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
      const ticket = body?.ticket ? ` Ticket ${body.ticket}` : '';
      const status = body?.ticketStatusWords ? ` · ${body.ticketStatusWords}` : '';
      setClaimMessage(`Your Report For ${item.title} Is Open.${ticket}${status}. Diamonds Are Paid Only After The Partner Confirms.`);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setClaimMessage(err?.message || 'Could Not Submit Missing Diamonds Claim.');
    } finally {
      setClaimingId('');
    }
  }

  /** The report is asked for on its own sheet, which also gives the answer. */
  function askOfferProblem(offer) {
    launch.reset();
    setSelected(null);
    setProblemOffer(offer);
  }

  async function sendOfferProblem({ reason, note }) {
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required To Report A Problem.');
      const response = await fetch('/api/offerwall/offer-problem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          provider: problemOffer.provider, offerId: rawOfferIdOf(problemOffer), reason, note,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body?.ok !== true) throw new Error(body?.error || 'Could Not Open A Support Ticket.');
      const ticket = body.ticket ? ` Your Ticket Is ${body.ticket}.` : '';
      const words = !body.duplicate ? 'We Have Your Report.'
        : body.added === false ? 'You Already Have A Report Open, And It Is Full. Our Team Will Read It.'
          : 'Added To The Report You Already Have Open.';
      return { ok: true, words: `${words}${ticket}` };
    } catch (err) {
      return { ok: false, words: err?.message || 'Could Not Open A Support Ticket.' };
    }
  }

  async function handleSpend(optionId) {
    setSpendNotice('');
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required To Spend Diamonds.');
      const response = await fetch('/api/offerwall/spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ optionId, requestId: crypto.randomUUID() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'That Spend Did Not Go Through.');
      if (body.href) {
        window.location.assign(body.href);
        return;
      }
      setSpendNotice(`Converted ${Number(body.diamonds || 0).toLocaleString()} Diamonds Into ${Number(body.chips || 0).toLocaleString()} Promo Chips.`);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setSpendNotice(err?.message || 'That Spend Did Not Go Through.');
    }
  }

  async function handleMilestone(milestoneId) {
    setSpendNotice('');
    try {
      const token = await readToken();
      if (!token) throw new Error('Sign In Required To Convert Diamonds.');
      const response = await fetch('/api/offerwall/chip-milestones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ milestoneId, requestId: crypto.randomUUID() }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'That Conversion Did Not Go Through.');
      setSpendNotice(`Converted ${Number(body.diamonds || 0).toLocaleString()} Diamonds Into ${Number(body.chips || 0).toLocaleString()} Promo Chips.`);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setSpendNotice(err?.message || 'That Conversion Did Not Go Through.');
    }
  }

  async function handleRateOffer(offer, stars, thumb) {
    if (!offer || ratingBusy) return false;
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
          ...(thumb ? { thumb } : {}),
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
      setRatingNotice(thumb ? (thumb === 'up' ? 'Saved Your Thumbs Up.' : 'Saved Your Thumbs Down.') : `Saved Your ${stars}-Star Rating!`);
      return true;
    } catch (err) {
      setRatingNotice(err?.message || 'Could Not Save Rating.');
      return false;
    } finally {
      setRatingBusy(false);
    }
  }

  function pressKey(id) {
    setPressedKey(id);
    setQuery('');
    setEndedNotice('');
  }

  function retry() {
    setState({ status: 'loading', error: '', feed: null });
    setReloadKey((value) => value + 1);
  }

  if (state.status === 'loading') {
    return <p className={styles.muted} role="status">Loading Tasks...</p>;
  }
  if (state.status === 'signed_out') {
    return (
      <div className={styles.feed}>
        <p className={styles.muted}>Sign In To Get Diamonds For Easy Tasks, Games And Surveys.</p>
        <div className={styles.actions}>
          <a href="/auth/login" className={`${styles.button} ${styles.buttonPrimary}`}>
            Sign In To Earn Diamonds
          </a>
        </div>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className={styles.feed}>
        <p className={styles.error} role="alert">{state.error}</p>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={retry}>
          Try Again
        </button>
      </div>
    );
  }

  if (activeFrame?.url) {
    return (
      <TaskFrame
        url={activeFrame.url}
        offer={activeFrame.offer}
        onBack={() => {
          setActiveFrame(null);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  const selectedInProgress = selected
    ? inProgressItems.find((item) => item.id === selected.id) || null
    : null;
  const { streak } = feed;
  const nextBestTask = nextEasyTask(feed)
    || listTasks(feed, { key: openingTaskKey(feed) }).tasks.find((offer) => !isFeaturedPlayerSurvey(offer))
    || null;
  const finishedTask = creditToast ? justFinished(completedRows, creditToast.before) : null;

  const card = (offer) => (
    <TournamentStyleOfferCard
      key={offer.id}
      offer={offer}
      favorite={favoriteIds.includes(offer.id)}
      started={combinedStartedIds.includes(offer.id)}
      onOpen={openSheet}
      onToggleFavorite={toggleFavorite}
      onProblem={askOfferProblem}
    />
  );

  return (
    <div className={styles.feed}>
      {creditToast ? (
        <div className={styles.toast} role="status" aria-live="polite">
          <div className={styles.toastBody}>
            <strong>
              +{creditToast.amount.toLocaleString()} Diamonds Credited!
              {creditToast.isScreenout ? ' (Survey Screen-Out)' : ''}
            </strong>
            {finishedTask ? (
              <div className={styles.toastRow}>
                <span>How Was {finishedTask.title}?</span>
                <ThumbKeys
                  label="Rate Your Finished Task"
                  value={creditToast.thumb || ''}
                  busy={ratingBusy}
                  onThumb={async (thumb) => {
                    if (await handleRateOffer(finishedTask, thumb === 'up' ? 5 : 1, thumb)) {
                      setCreditToast((toast) => toast && { ...toast, thumb, stars: thumb === 'up' ? 5 : 1 });
                    }
                  }}
                />
                {ratingNotice && !selected ? <span>{ratingNotice}</span> : null}
              </div>
            ) : null}
            <div className={styles.toastRow}>
              {nextBestTask ? (
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={() => {
                    openSheet(nextBestTask);
                    setCreditToast(null);
                  }}
                >
                  Next Task
                </button>
              ) : null}
              <button type="button" className={styles.button} onClick={() => setCreditToast(null)}>Dismiss</button>
            </div>
          </div>
        </div>
      ) : null}

      <p className={styles.muted}>
        {feed.unlimited
          ? 'No Daily Limit On Completed Tasks'
          : `Up To ${feed.dailyCap.toLocaleString()} Diamonds A Day`} · Diamonds Have No Cash Value
        {' · '}
        <a href="/diamonds-terms">Diamonds Terms</a>
        {' · '}
        <a href="/privacy">Privacy Policy</a>
      </p>
      {feed.storeSafe ? (
        <p className={styles.notice} role="status">
          In The App, Earn Diamonds Shows Surveys And Smarter.Poker Tasks. Game Install Offers Stay On The Website.
        </p>
      ) : null}
      <DeviceTestKit />
      {!feed.diamondsTermsAccepted ? (
        <div className={styles.notice} role="region" aria-label="Diamonds Terms">
          <p>Accept The Diamonds Terms Before Opening A Partner Offer. Holds, Reversals, No Cash Value, And Fraud Rules Are On The Terms Page.</p>
          <p><a href="/diamonds-terms">Read The Diamonds Terms</a></p>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={async () => {
              const token = await readToken();
              if (!token) return;
              const response = await fetch('/api/offerwall/earn-consent', {
                method: 'POST',
                headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
                body: JSON.stringify({ diamondsTerms: true, privacyAcknowledged: true }),
              });
              if (response.ok) setReloadKey((value) => value + 1);
            }}
          >
            Accept Diamonds Terms
          </button>
        </div>
      ) : null}
      <label className={styles.muted}>
        <input
          type="checkbox"
          checked={feed.surveyMatchOptIn === true}
          onChange={async (event) => {
            const token = await readToken();
            if (!token) return;
            await fetch('/api/offerwall/earn-consent', {
              method: 'POST',
              headers: nativeAppRequestHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
              body: JSON.stringify({ surveyMatchOptIn: event.target.checked }),
            });
            setReloadKey((value) => value + 1);
          }}
        />
        {' '}Share Survey Matching Details With Survey Partners. Off Unless You Turn It On.
      </label>
      {feed.comebackNudge ? (
        <div className={styles.notice} role="status">
          <p>{feed.comebackNudge.title}</p>
          <p>{feed.comebackNudge.body}</p>
        </div>
      ) : null}
      <p className={styles.muted}>
        <button
          type="button"
          className={styles.button}
          onClick={async () => {
            const token = await readToken();
            if (!token) return;
            await fetch('/api/offerwall/comeback', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ optOut: feed.comebackOptOut !== true }),
            });
            setReloadKey((value) => value + 1);
          }}
        >
          {feed.comebackOptOut ? 'Turn Comeback Reminders Back On' : 'Turn Off Comeback Reminders'}
        </button>
      </p>

      {streak.currentDays > 0 ? (
        <p className={styles.streak}>
          {streak.currentDays} Day Streak
          {streak.nextDailyDiamonds > 0
            ? ` · +${streak.nextDailyDiamonds.toLocaleString()} Diamonds Each Further Day`
            : ''}
          {streak.nextBonusDiamonds > 0
            ? ` · +${streak.nextBonusDiamonds.toLocaleString()} Diamonds At ${streak.nextMilestoneDays} Days`
            : ''}
        </p>
      ) : null}

      <p className={styles.muted}>
        <button
          type="button"
          className={styles.button}
          aria-pressed={feed.bigOfferOptIn === true}
          onClick={async () => {
            const token = await readToken();
            if (!token) return;
            const saved = await fetch('/api/notifications/push-types', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({ key: 'micro_task_big_offer', enabled: feed.bigOfferOptIn !== true }),
            }).then((res) => res.ok, () => false);
            setAlertsUnsaved(!saved);
            if (saved) setReloadKey((value) => value + 1);
          }}
        >
          {feed.bigOfferOptIn ? 'High Pay Alerts On' : 'Turn On High Pay Alerts'}
        </button>
      </p>
      {alertsUnsaved ? <p className={styles.muted} role="alert">That Setting Was Not Saved. Please Try Again.</p> : null}

      {feed.historyUnread ? (
        <div className={styles.notice} role="status">
          <p>Your Started And Finished Tasks Could Not Be Read.</p>
          <button type="button" className={styles.button} onClick={() => setReloadKey((value) => value + 1)}>Try Again</button>
        </div>
      ) : null}

      {hasStarted ? (
        <div className={styles.keys} role="group" aria-label="Your Tasks">
          {[
            ['available', `Available (${feed.offers.length.toLocaleString()})`],
            ['in_progress', `In Progress (${inProgressItems.length.toLocaleString()})`],
            ['completed', `Completed (${completedRows.length.toLocaleString()})`],
            ['holds', `Holds (${holdRows.length.toLocaleString()})`],
          ].map(([id, label]) => (
            <button key={id} type="button" className={styles.key} aria-pressed={statusTab === id} onClick={() => setChosenTab(id)}>
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {endedNotice ? <p ref={endedNoticeRef} tabIndex={-1} role="status" className={styles.notice}>{endedNotice}</p> : null}

      {statusTab === 'available' ? (
        <>
          <input
            className={styles.search}
            type="search"
            aria-label="Search Tasks"
            value={query}
            placeholder="Search Tasks"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => handleSearchInputEscape(event, query, () => setQuery(''))}
          />
          {/* THE WHOLE FILTER BAR (Dan, 2026-12-25: "AS EASY AND SIMPLE TO USE AS POSSIBLE"). */}
          <div className={styles.keys} role="group" aria-label="Choose Tasks">
            {keys.map((key) => (
              <button
                key={key.id}
                type="button"
                className={styles.key}
                aria-pressed={!searching && lit.id === key.id}
                onClick={() => pressKey(key.id)}
              >
                {key.label}
              </button>
            ))}
          </div>

          {!hasFeedSurvey && !searching && lit.id !== 'games' && lit.id !== 'saved' ? <FeaturedSurveyCard /> : null}

          {feed.featuredDaily?.offer && !searching ? (
            <section className={styles.list} aria-label="Featured Offer Of The Day">
              <h3 className={styles.subhead}>Featured Offer Of The Day</h3>
              <p className={styles.muted}>Finish This Task Today For {Number(feed.featuredDaily.bonusDiamonds || 25).toLocaleString()} Extra Diamonds After The Partner Confirms.</p>
              {card(feed.featuredDaily.offer)}
            </section>
          ) : null}

          <section className={styles.list} aria-label="This Week Top Earners">
            <h3 className={styles.subhead}>This Week Top Earners</h3>
            {(feed.leaderboard || []).length > 0 ? (
              <ol className={styles.leaderboard} role="list">
                {feed.leaderboard.map((row) => (
                  <li key={`${row.rank}-${row.username}`}>{row.rank}. {row.username} · {Number(row.diamonds).toLocaleString()} Diamonds</li>
                ))}
              </ol>
            ) : (
              <p className={styles.muted}>No Credited Task Diamonds This Week Yet. Usernames Only.</p>
            )}
            <button
              type="button"
              className={styles.button}
              onClick={async () => {
                const token = await readToken();
                if (!token) return;
                await fetch('/api/offerwall/leaderboard-privacy', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ optOut: feed.leaderboardOptOut !== true }),
                });
                setReloadKey((value) => value + 1);
              }}
            >
              {feed.leaderboardOptOut ? 'Show Me On The Leaderboard' : 'Hide Me From The Leaderboard'}
            </button>
          </section>

          {(feed.spendOptions || []).length > 0 ? (
            <section className={styles.list} aria-label="Spend Diamonds">
              <h3 className={styles.subhead}>Spend Diamonds</h3>
              <p className={styles.muted}>{Number(feed.chipRate || 100).toLocaleString()} Diamonds Convert To 1 Kings Club Promo Chip At The Live Rate. Diamonds Never Buy VIP.</p>
              {feed.spendOptions.map((option) => (
                <button key={option.id} type="button" className={styles.button} onClick={() => handleSpend(option.id)}>
                  {option.label} · {Number(option.diamonds || 0).toLocaleString()} Diamonds
                </button>
              ))}
              {(feed.chipMilestones || []).map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className={styles.button}
                  disabled={!row.unlocked || row.claimed}
                  onClick={() => handleMilestone(row.id)}
                >
                  {row.claimed ? 'Claimed' : row.unlocked ? 'Convert' : 'Earn'} {Number(row.diamonds).toLocaleString()} Diamonds Milestone
                </button>
              ))}
              {spendNotice ? <p className={styles.notice} role="status">{spendNotice}</p> : null}
            </section>
          ) : null}

          {picks.length > 0 ? (
            <section className={styles.list} aria-label={feed.because.title}>
              <h3 className={styles.subhead}>{feed.because.title}</h3>
              {picks.map(card)}
              {offers.length > 0 ? <h3 className={styles.subhead}>{opening ? 'More Tasks' : 'More Easy Tasks'}</h3> : null}
            </section>
          ) : null}

          {offers.length === 0 && picks.length > 0 ? null : offers.length === 0 ? (
            <div className={styles.empty} role="status">
              {feed.offers.length === 0 && feed.failures.length > 0 ? (
                <>
                  <p>Tasks Could Not Be Loaded. Please Try Again.</p>
                  <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={retry}>Try Again</button>
                </>
              ) : (
                <>
                  <p>{searching ? 'No Task Matches That Search' : `${lit.none} ${elsewhere > 0 ? 'For This Device' : 'Right Now'}`}</p>
                  {(searching || lit.id !== 'top') && feed.offers.length > 0 ? (
                    <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => pressKey('top')}>See Highest Pay</button>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className={styles.list}>
              {shown.map(card)}
            </div>
          )}

          {visibleCount < offers.length ? (
            <div ref={sentinelRef} className={styles.more}>
              <button type="button" className={styles.button} onClick={loadMore}>
                Show More ({(offers.length - visibleCount).toLocaleString()})
              </button>
            </div>
          ) : elsewhere > 0 ? (
            <div className={styles.more}>
              <button type="button" className={styles.button} onClick={() => setAllDevices(true)}>
                Show {elsewhere.toLocaleString()} {elsewhere === 1 ? 'Task' : 'Tasks'} For Other Devices
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {statusTab === 'in_progress' ? (
        <InProgressTasks
          items={inProgressItems}
          message={claimMessage}
          claimingId={claimingId}
          onContinue={(item) => openSheet(feed.offers.find((offer) => offer.id === item.id) || item)}
          onClaim={handleMissingClaim}
        />
      ) : null}

      {statusTab === 'completed' ? <CompletedTasks rows={completedRows} referral={feed.referralProgress} /> : null}

      {statusTab === 'holds' ? <HoldScreen rows={holdRows} /> : null}

      {selected ? (
        <TaskSheet
          offer={selected}
          inProgress={selectedInProgress}
          started={combinedStartedIds.includes(selected.id)}
          // The server decides who may rate. This only avoids offering it to somebody it would refuse.
          canRate={combinedStartedIds.includes(selected.id) || completedIds.includes(selected.id)}
          launch={launch}
          claimMessage={claimMessage}
          claiming={claimingId === selected.id}
          ratingBusy={ratingBusy}
          ratingNotice={ratingNotice}
          onClaim={handleMissingClaim}
          onRate={(star) => handleRateOffer(selected, star)}
          onProblem={askOfferProblem}
          onClose={() => {
            launch.reset();
            setSelected(null);
          }}
        />
      ) : null}

      {problemOffer ? (
        <ProblemSheet offer={problemOffer} onSend={sendOfferProblem} onClose={() => setProblemOffer(null)} />
      ) : null}
    </div>
  );
}
