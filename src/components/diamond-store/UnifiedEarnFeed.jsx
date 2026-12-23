import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';
import FeaturedSurveyCard from '../player-survey/FeaturedSurveyCard';
import { offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';
import {
  FEED_PATH,
  PAGE_SIZE,
  SORT_OPTIONS,
  SURVEY_DISCLOSURE,
  categoryLabel,
  isHostedWallOffer,
  isOfferwallGgHostedWallUrl,
  isFeaturedPlayerSurvey,
  isSurveyOffer,
  minutesOf,
  providerVia,
  quickWinOffers,
  readFeedPayload,
  visibleOffers,
} from '../../lib/offerwall/unifiedEarnFeed.mjs';
import styles from './UnifiedEarnFeed.module.css';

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

function OfferThumb({ offer }) {
  if (offer.image) {
    return (
      <img
        className={styles.thumb}
        src={offer.image}
        alt=""
        width={56}
        height={56}
      />
    );
  }
  return (
    <span className={styles.thumbFallback} aria-hidden="true">
      {(offer.title || 'O').slice(0, 1)}
    </span>
  );
}

function OfferCard({ offer, onOpen, compact }) {
  const minutes = minutesOf(offer);
  const via = providerVia(offer);
  return (
    <button
      type="button"
      className={compact ? styles.quickCard : styles.card}
      onClick={() => onOpen(offer)}
    >
      <OfferThumb offer={offer} />
      <span>
        <strong className={styles.title}>
          {offer.title}
          {offer.pending ? <span className={styles.badge}>Pending</span> : null}
        </strong>
        <span className={styles.meta}>
          {categoryLabel(offer.category)}
          {minutes ? ` · ${Math.round(minutes)} Min` : ''}
        </span>
        {via ? <span className={styles.via}>Via {via}</span> : null}
        {isSurveyOffer(offer) && !isFeaturedPlayerSurvey(offer) ? (
          <span className={styles.disclosure}>{SURVEY_DISCLOSURE}</span>
        ) : null}
      </span>
      <span className={styles.diamonds}>{offer.payoutDiamonds} Diamonds</span>
    </button>
  );
}

export default function UnifiedEarnFeed() {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', error: '', feed: null });
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('rate');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState(null);
  const [frameUrl, setFrameUrl] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const sentinelRef = useRef(null);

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
  const offers = useMemo(
    () => visibleOffers(feed, { category, sort }).filter((offer) => !isFeaturedPlayerSurvey(offer)),
    [feed, category, sort],
  );
  const quickWins = useMemo(
    () => quickWinOffers(feed, { category, sort }),
    [feed, category, sort],
  );
  const shown = offers.slice(0, visibleCount);

  const loadMore = useCallback(() => {
    setVisibleCount((value) => value + PAGE_SIZE);
  }, []);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || visibleCount >= offers.length) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { rootMargin: '160px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, offers.length, visibleCount, shown.length]);

  function startOffer(offer) {
    if (isFeaturedPlayerSurvey(offer)) {
      window.location.assign('/hub/player-survey');
      return;
    }
    if (isHostedWallOffer(offer) || isOfferwallGgHostedWallUrl(offer?.clickUrl)) return;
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
      <FeaturedSurveyCard />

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

      {quickWins.length > 0 ? (
        <section aria-label="Quick Wins">
          <h3 className={styles.sectionTitle}>Quick Wins Under 5 Min</h3>
          <div className={styles.quickRow}>
            {quickWins.map((offer) => (
              <OfferCard key={`quick-${offer.id}`} offer={offer} onOpen={setSelected} compact />
            ))}
          </div>
        </section>
      ) : null}

      <div className={styles.chips} role="tablist" aria-label="Offer Categories">
        <button
          type="button"
          role="tab"
          aria-selected={!category}
          className={!category ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          onClick={() => {
            setCategory('');
            setVisibleCount(PAGE_SIZE);
          }}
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
            onClick={() => {
              setCategory(item.id);
              setVisibleCount(PAGE_SIZE);
            }}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>

      <label className={styles.muted}>
        Sort
        <select
          className={styles.select}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </select>
      </label>

      {feed.pending.length > 0 ? (
        <p className={styles.muted}>{feed.pending.length} Pending</p>
      ) : null}

      {shown.length === 0 ? (
        <p className={styles.muted}>No Offers Are Available Right Now.</p>
      ) : (
        <div className={styles.list}>
          {shown.map((offer) => (
            <OfferCard key={offer.id} offer={offer} onOpen={setSelected} />
          ))}
        </div>
      )}

      {visibleCount < offers.length ? (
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
