import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';
import FeaturedSurveyCard from '../player-survey/FeaturedSurveyCard';
import { offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';
import { usePersistedState } from '../../hooks/usePersistedState';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import TournamentStyleOfferCard from './TournamentStyleOfferCard';
import {
  DEVICE_FILTERS,
  DURATION_BUCKETS,
  FEED_FAVORITES_KEY,
  FEED_PATH,
  FEED_PREFS_KEY,
  FEED_STARTED_KEY,
  PAGE_SIZE,
  SORT_OPTIONS,
  SURVEY_DISCLOSURE,
  isFeaturedPlayerSurvey,
  isHostedWallOffer,
  isOfferwallGgHostedWallUrl,
  isSurveyOffer,
  quickWinOffers,
  readFeedPayload,
  visibleOffers,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import styles from './UnifiedEarnFeed.module.css';

const DEFAULT_PREFS = Object.freeze({
  category: '',
  sort: 'rate',
  device: '',
  duration: '',
  provider: '',
  query: '',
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

function GroupDivider({ label }) {
  return <h3 className={styles.divider}>{label}</h3>;
}

export default function UnifiedEarnFeed() {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', error: '', feed: null });
  const [prefs, setPrefs] = usePersistedState(FEED_PREFS_KEY, DEFAULT_PREFS);
  const [favorites, setFavorites] = usePersistedState(FEED_FAVORITES_KEY, []);
  const [startedIds, setStartedIds] = usePersistedState(FEED_STARTED_KEY, []);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState(null);
  const [frameUrl, setFrameUrl] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const sentinelRef = useRef(null);

  const category = prefs?.category || '';
  const sort = prefs?.sort || 'rate';
  const device = prefs?.device || '';
  const duration = prefs?.duration || '';
  const provider = prefs?.provider || '';
  const query = prefs?.query || '';
  const view = prefs?.view === 'list' ? 'list' : 'card';
  const favoriteIds = Array.isArray(favorites) ? favorites : [];
  const started = Array.isArray(startedIds) ? startedIds : [];

  function patchPrefs(next) {
    setPrefs((current) => ({ ...DEFAULT_PREFS, ...(current || {}), ...next }));
    setVisibleCount(PAGE_SIZE);
  }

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
        const response = await fetch(FEED_PATH, {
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

  const feed = state.feed;
  const filter = { category, sort, device, duration, provider, query };
  const offers = useMemo(
    () => visibleOffers(feed, filter),
    [feed, category, sort, device, duration, provider, query],
  );
  const quickWins = useMemo(
    () => quickWinOffers(feed, filter),
    [feed, category, sort, device, duration, provider, query],
  );
  const featured = offers.filter((offer) => isFeaturedPlayerSurvey(offer));
  const featuredIds = new Set(featured.map((offer) => offer.id));
  const quickIds = new Set(quickWins.map((offer) => offer.id));
  const rest = offers.filter((offer) => !featuredIds.has(offer.id) && !quickIds.has(offer.id));
  const shown = rest.slice(0, visibleCount);
  const hasFeedSurvey = Boolean(feed?.featured)
    || (feed?.offers || []).some((offer) => isFeaturedPlayerSurvey(offer));
  const completedIds = (feed?.completed || []).map((row) => row.id);
  const providers = feed?.providers || [];

  const loadMore = useCallback(() => {
    setVisibleCount((value) => value + PAGE_SIZE);
  }, []);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || visibleCount >= rest.length) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { rootMargin: '160px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, rest.length, visibleCount, shown.length]);

  function toggleFavorite(id) {
    setFavorites((current) => {
      const list = Array.isArray(current) ? current : [];
      return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
    });
  }

  function startOffer(offer) {
    if (isFeaturedPlayerSurvey(offer)) {
      window.location.assign('/hub/player-survey');
      return;
    }
    if (isHostedWallOffer(offer) || isOfferwallGgHostedWallUrl(offer?.clickUrl)) return;
    setStartedIds((current) => {
      const list = Array.isArray(current) ? current : [];
      return list.includes(offer.id) ? list : [...list, offer.id];
    });
    const clickUrl = offer?.clickUrl || '';
    const outbound = offerwallOutboundPath(clickUrl);
    if (outbound) {
      window.location.assign(outbound);
      return;
    }
    const framed = frameOfferUrl(clickUrl);
    if (!framed) {
      window.location.assign(`/api/offerwall/out?u=${encodeURIComponent(clickUrl)}`);
      return;
    }
    setSelected(null);
    setFrameUrl(framed);
  }

  function renderCard(offer) {
    return (
      <TournamentStyleOfferCard
        key={offer.id}
        offer={offer}
        compact={view === 'list'}
        favorite={favoriteIds.includes(offer.id)}
        startedIds={started}
        completedIds={completedIds}
        onOpen={setSelected}
        onToggleFavorite={toggleFavorite}
      />
    );
  }

  if (state.status === 'loading') {
    return (
      <div className={styles.feed}>
        <FeaturedSurveyCard />
        <p className={styles.muted}>Loading Earn Diamonds...</p>
      </div>
    );
  }
  if (state.status === 'signed_out') {
    return <p className={styles.muted}>Sign In To Complete Surveys, Offers, And Games For Diamonds.</p>;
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

  if (frameUrl) {
    return (
      <div className={styles.frameWrap}>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            setFrameUrl('');
            setReloadKey((value) => value + 1);
          }}
        >
          Back To Offers
        </button>
        {/* Cross-origin limit: this page cannot read the provider iframe's
            clicks, form posts, or window.open targets. The sandbox therefore
            allows the offer to run, and withholds allow-top-navigation and
            allow-popups. App-store exits that our own origin starts go through
            /api/offerwall/out, which redirects only to the store allowlist. */}
        <iframe
          title="Offer"
          src={frameUrl}
          className={styles.frame}
          allow="clipboard-write"
          sandbox="allow-scripts allow-forms allow-same-origin"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  return (
    <div className={styles.feed}>
      <header className={styles.header}>
        <div className={styles.capRow}>
          <p className={styles.capValue}>
            {feed.earnedToday === null
              ? `Daily Limit ${feed.dailyCap} Diamonds`
              : `Today ${feed.earnedToday} / ${feed.dailyCap} Diamonds`}
          </p>
        </div>
        <p className={styles.muted}>
          Complete A Task And Diamonds Are Credited To Your Account. Diamonds Are Play Money With No Cash Value.
        </p>
      </header>

      {feed.failures.map((failure) => (
        <p key={failure.provider} className={styles.error}>
          {failure.provider} Could Not Load.
        </p>
      ))}

      <label className={styles.muted}>
        Search
        <input
          className={styles.search}
          type="search"
          value={query}
          placeholder="Search Offers"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => patchPrefs({ query: event.target.value })}
          onKeyDown={(event) => handleSearchInputEscape(event, query, () => patchPrefs({ query: '' }))}
        />
      </label>

      <div className={styles.chips} role="tablist" aria-label="Offer Categories">
        <button
          type="button"
          role="tab"
          aria-selected={!category}
          className={!category ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => patchPrefs({ category: '' })}
        >
          All {feed.availableCount}
        </button>
        {feed.categories.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={category === item.id ? `${styles.chip} ${styles.chipActive}` : styles.chip}
            onClick={() => patchPrefs({ category: item.id })}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>

      <div className={styles.filters}>
        <label className={styles.muted}>
          Sort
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
        <label className={styles.muted}>
          Device
          <select
            className={styles.select}
            value={device}
            onChange={(event) => patchPrefs({ device: event.target.value })}
          >
            <option value="">Any Device</option>
            {DEVICE_FILTERS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className={styles.muted}>
          Duration
          <select
            className={styles.select}
            value={duration}
            onChange={(event) => patchPrefs({ duration: event.target.value })}
          >
            <option value="">Any Duration</option>
            {DURATION_BUCKETS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className={styles.muted}>
          Provider
          <select
            className={styles.select}
            value={provider}
            onChange={(event) => patchPrefs({ provider: event.target.value })}
          >
            <option value="">Any Provider</option>
            {providers.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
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
            Compact List
          </button>
        </div>
      </div>

      {featured.length > 0 ? (
        <section aria-label="Featured">
          <GroupDivider label="Featured" />
          <div className={styles.list}>{featured.map(renderCard)}</div>
        </section>
      ) : (!hasFeedSurvey && !category && !device && !duration && !provider && !query ? (
        <FeaturedSurveyCard />
      ) : null)}

      {quickWins.length > 0 ? (
        <section aria-label="Quick Tasks">
          <GroupDivider label="Quick Tasks" />
          <div className={styles.list}>{quickWins.map(renderCard)}</div>
        </section>
      ) : null}

      {feed.pending.length > 0 ? (
        <p className={styles.muted}>{feed.pending.length} Pending</p>
      ) : null}

      {shown.length === 0 && featured.length === 0 ? (
        <p className={styles.muted}>No Offers Are Available Right Now.</p>
      ) : (
        <div className={styles.list}>
          {shown.map(renderCard)}
        </div>
      )}

      {visibleCount < rest.length ? (
        <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
      ) : null}

      <button
        type="button"
        className={styles.button}
        onClick={() => setHistoryOpen((value) => !value)}
      >
        Completed
      </button>
      {historyOpen ? (
        <section className={styles.history} aria-label="Completed">
          {feed.completed.length === 0 ? (
            <p className={styles.muted}>No Completed Offers Yet.</p>
          ) : feed.completed.map((row) => (
            <p key={row.id} className={styles.muted}>
              {row.title}: {row.diamonds} Diamonds
              {row.status === 'reversed' ? ' · Reversed' : ''}
            </p>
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
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
          >
            <h3>{selected.title}</h3>
            {selected.description ? <p className={styles.muted}>{selected.description}</p> : null}
            {isSurveyOffer(selected) && !isFeaturedPlayerSurvey(selected) ? (
              <p className={styles.disclosure}>{SURVEY_DISCLOSURE}</p>
            ) : null}
            {selected.steps.length > 0 ? (
              <ol className={styles.steps}>
                {selected.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            ) : (
              <p className={styles.muted}>Open The Offer And Finish The Listed Steps.</p>
            )}
            <p className={styles.diamonds}>{selected.payoutDiamonds} Diamonds</p>
            <div className={styles.actions}>
              <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={() => startOffer(selected)}>
                Start
              </button>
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
