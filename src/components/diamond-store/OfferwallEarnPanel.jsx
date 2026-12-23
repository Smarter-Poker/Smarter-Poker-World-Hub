import { useEffect, useMemo, useState } from 'react';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';
import { allowedOfferwallExternalUrl, offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';

const PAGE = 12;

const panelStyle = { display: 'grid', gap: 16 };
const chipStyle = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.45)',
  background: 'rgba(8, 20, 40, 0.85)',
  color: '#f2f7ff',
  cursor: 'pointer',
};
const activeChipStyle = {
  ...chipStyle,
  background: 'linear-gradient(180deg, #1981ec, #0c55c0)',
};
const cardStyle = {
  display: 'grid',
  gridTemplateColumns: '56px 1fr auto',
  gap: 12,
  alignItems: 'center',
  width: '100%',
  minHeight: 72,
  padding: 10,
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.28)',
  background: 'rgba(8, 20, 40, 0.72)',
  color: '#f2f7ff',
  textAlign: 'left',
  cursor: 'pointer',
};

function frameOfferUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:') return '';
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

export default function OfferwallEarnPanel() {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', error: '', feed: null });
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('rate');
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [selected, setSelected] = useState(null);
  const [frameUrl, setFrameUrl] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const token = await readToken();
      if (!token && getAuthUser()) {
        if (!cancelled) setState({ status: 'error', error: 'Offer Feed Could Not Read This Sign-In. Try Again.', feed: null });
        return;
      }
      if (!token) {
        if (!cancelled) setState({ status: 'signed_out', error: '', feed: null });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const params = new URLSearchParams({ sort });
        if (category) params.set('category', category);
        const response = await fetch(`/api/offerwalls/feed?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || 'Offer Feed Could Not Be Loaded');
        if (!cancelled) setState({ status: 'ready', error: '', feed: payload });
      } catch (error) {
        if (!cancelled) {
          const timedOut = error?.name === 'AbortError';
          setState({
            status: 'error',
            error: timedOut ? 'Offer Feed Took Too Long To Load. Try Again.' : (error.message || 'Offer Feed Could Not Be Loaded'),
            feed: null,
          });
        }
      } finally {
        clearTimeout(timer);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [reloadKey, sort, category]);

  const feed = state.feed;
  const offers = feed?.offers || [];
  const shown = offers.slice(0, visibleCount);

  const healthLabel = useMemo(() => {
    if (!feed) return '';
    if (feed.health === 'live') return 'Offer Index Live';
    if (feed.health === 'degraded') return 'Offer Index Partial';
    return 'Offers Unavailable';
  }, [feed]);

  async function startOffer(offer) {
    const token = await readToken();
    if (token) {
      fetch('/api/offerwalls/start', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: offer.provider,
          offerId: offer.offerId,
          title: offer.title,
          repeatable: offer.repeatable,
        }),
      }).catch(() => {});
    }
    const framed = frameOfferUrl(offer.clickUrl);
    const external = allowedOfferwallExternalUrl(offer.clickUrl);
    if (external) {
      const outbound = offerwallOutboundPath(external);
      if (outbound) window.location.assign(outbound);
      return;
    }
    if (framed) setFrameUrl(framed);
    setSelected(null);
  }

  if (state.status === 'loading') return <p style={{ color: '#bdd0e2' }}>Loading Earn Diamonds...</p>;
  if (state.status === 'signed_out') return <p style={{ color: '#bdd0e2' }}>Sign In To Earn Diamonds.</p>;
  if (state.status === 'error') {
    return (
      <div style={panelStyle}>
        <p style={{ color: '#ff8a93', margin: 0 }}>{state.error}</p>
        <button type="button" style={chipStyle} onClick={() => setReloadKey((value) => value + 1)}>Try Again</button>
      </div>
    );
  }

  if (frameUrl) {
    return (
      <div style={panelStyle}>
        <button type="button" style={chipStyle} onClick={() => { setFrameUrl(''); setReloadKey((value) => value + 1); }}>
          Back To Offers
        </button>
        {/* A cross-origin offer frame cannot navigate the top window. */}
        <iframe
          title="Offer"
          src={frameUrl}
          style={{ width: '100%', minHeight: 720, border: 0, background: '#06101f' }}
          allow="clipboard-write"
          sandbox="allow-scripts allow-forms allow-same-origin"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  return (
    <div style={panelStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <p style={{ margin: 0, color: '#f4f8ff' }}>
          Today {feed.earnedToday} / {feed.dailyCap} Diamonds
        </p>
        <p style={{ margin: 0, color: feed.health === 'live' ? '#86daff' : '#ff8a93' }}>{healthLabel}</p>
      </div>

      {(feed.providers || []).filter((provider) => !provider.ok).map((provider) => (
        <p key={provider.id} style={{ margin: 0, color: '#ff8a93' }}>{provider.error}</p>
      ))}

      {(feed.quickWins || []).length > 0 && (
        <section aria-label="Quick Wins">
          <h3 style={{ margin: '0 0 8px', color: '#f4f8ff' }}>Quick Wins (Under 5 Min)</h3>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {feed.quickWins.map((offer) => (
              <button key={offer.id} type="button" style={{ ...cardStyle, minWidth: 220 }} onClick={() => setSelected(offer)}>
                <span style={{ color: '#86daff' }}>{offer.diamonds}</span>
                <span>
                  <strong style={{ display: 'block' }}>{offer.title}</strong>
                  <span style={{ color: '#bdd0e2' }}>{offer.estimatedMinutes} Min</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" style={category ? chipStyle : activeChipStyle} onClick={() => { setCategory(''); setVisibleCount(PAGE); }}>
          All {feed.availableCount}
        </button>
        {(feed.categories || []).map((item) => (
          <button
            key={item.id}
            type="button"
            style={category === item.id ? activeChipStyle : chipStyle}
            onClick={() => { setCategory(item.id); setVisibleCount(PAGE); }}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>

      <label style={{ color: '#bdd0e2' }}>
        Sort
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          style={{ ...chipStyle, marginLeft: 8 }}
        >
          <option value="rate">Best Diamonds Per Minute</option>
          <option value="reward">Highest Reward</option>
          <option value="fastest">Fastest To Complete</option>
          <option value="newest">Newest</option>
        </select>
      </label>

      {(feed.pending || []).length > 0 && (
        <p style={{ margin: 0, color: '#86daff' }}>{feed.pending.length} Pending</p>
      )}

      {shown.length === 0 ? (
        <p style={{ color: '#bdd0e2' }}>No Offers Are Available Right Now.</p>
      ) : shown.map((offer) => (
        <button key={offer.id} type="button" style={cardStyle} onClick={() => setSelected(offer)}>
          {offer.image ? (
            <img src={offer.image} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
          ) : (
            <span style={{ width: 56, height: 56, display: 'grid', placeItems: 'center', borderRadius: 8, background: '#0c1c33' }}>
              {offer.title.slice(0, 1)}
            </span>
          )}
          <span>
            <strong style={{ display: 'block', color: '#f4f8ff' }}>{offer.title}</strong>
            <span style={{ display: 'block', color: '#bdd0e2', marginTop: 4 }}>
              {(feed.categories || []).find((item) => item.id === offer.category)?.label || 'Other'} · {offer.estimatedMinutes} Min
              {offer.pending ? ' · Pending' : ''}
              {offer.reversed ? ' · Reversed' : ''}
            </span>
            <span style={{ display: 'block', color: '#bdd0e2', marginTop: 4 }}>Via {offer.providerName}</span>
          </span>
          <span style={{ color: '#86daff', whiteSpace: 'nowrap' }}>{offer.diamonds} Diamonds</span>
        </button>
      ))}

      {visibleCount < offers.length && (
        <button type="button" style={chipStyle} onClick={() => setVisibleCount((value) => value + PAGE)}>Load More</button>
      )}

      <button type="button" style={chipStyle} onClick={() => setHistoryOpen((value) => !value)}>
        Completed
      </button>
      {historyOpen && (
        <section aria-label="Completed">
          {(feed.completed || []).length === 0 ? (
            <p style={{ color: '#bdd0e2' }}>No Completed Offers Yet.</p>
          ) : (feed.completed || []).map((row, index) => (
            <p key={`${row.offerId}-${index}`} style={{ margin: 0, color: '#f4f8ff' }}>
              {row.title}: {row.diamonds} Diamonds{row.status === 'reversed' ? ' · Reversed' : ''}
            </p>
          ))}
        </section>
      )}

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selected.title}
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 40,
            padding: 16,
            background: '#071422',
            borderTop: '1px solid rgba(134, 218, 255, 0.35)',
          }}
        >
          <h3 style={{ marginTop: 0, color: '#f4f8ff' }}>{selected.title}</h3>
          <p style={{ color: '#bdd0e2' }}>{selected.description}</p>
          <ul style={{ color: '#f4f8ff' }}>
            {(selected.requirements || []).map((step) => <li key={step}>{step}</li>)}
          </ul>
          <p style={{ color: '#86daff' }}>{selected.remainingDiamonds || selected.diamonds} Diamonds</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={activeChipStyle} onClick={() => startOffer(selected)}>Start</button>
            <button type="button" style={chipStyle} onClick={() => setSelected(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
