import { useEffect, useState } from 'react';
import { getAuthUser, getFreshAccessToken } from '../../lib/authUtils';
import { offerwallOutboundPath } from '../../../lib/offerwall/allowedExternal';
import { SCREENOUT_DISCLOSURE } from '../../lib/offerwall/screenout.mjs';

const panelStyle = {
  display: 'grid',
  gap: 16,
};

const cardRowStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
};

const buttonStyle = {
  minHeight: 44,
  padding: '8px 14px',
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.45)',
  background: 'rgba(8, 20, 40, 0.85)',
  color: '#f2f7ff',
  cursor: 'pointer',
};

const activeButtonStyle = {
  ...buttonStyle,
  background: 'linear-gradient(180deg, #1981ec, #0c55c0)',
  color: '#f4f8ff',
};

const offerRowStyle = {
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

export default function OfferwallEarnPanel() {
  const [state, setState] = useState({ status: 'loading', walls: [], dailyCap: 0, error: '' });
  const [activeId, setActiveId] = useState('');
  const [openOffer, setOpenOffer] = useState(null);
  const [frameFailed, setFrameFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  async function recordStart(provider, offer) {
    try {
      const token = await getFreshAccessToken();
      if (!token) return;
      await fetch('/api/offerwall/start', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider,
          offerId: offer?.id || 'wall',
          title: offer?.name || '',
        }),
      });
    } catch {
      // Opening the offer still proceeds if the start ping fails.
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      // Read the same stored session the rest of the store uses. getSession()
      // alone can hang on the auth lock or return empty while the header still
      // shows the signed-in account, which left this panel on its sign-in line.
      let token = null;
      try {
        token = await Promise.race([
          getFreshAccessToken(),
          new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
      } catch {
        token = null;
      }
      if (!token && getAuthUser()) {
        if (!cancelled) {
          setState({
            status: 'error',
            walls: [],
            dailyCap: 0,
            error: 'Offer Walls Could Not Read This Sign-In. Try Again.',
          });
        }
        return;
      }
      if (!token) {
        if (!cancelled) setState({ status: 'signed_out', walls: [], dailyCap: 0, error: '' });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch('/api/offerwall/walls', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || 'Offer Walls Could Not Be Loaded');
        if (cancelled) return;
        const walls = (Array.isArray(payload.walls) ? payload.walls : []).filter((wall) => (
          wall && typeof wall.id === 'string' && wall.id
        ));
        setState({
          status: 'ready',
          walls,
          dailyCap: payload.dailyCap || 0,
          disclosure: payload.disclosure || SCREENOUT_DISCLOSURE,
          error: '',
        });
        setActiveId(walls[0]?.id || '');
        const first = walls[0];
        if (first && first.kind !== 'native' && first.wallUrl) {
          recordStart(first.id, { id: 'wall', name: first.name });
        }
      } catch (error) {
        if (!cancelled) {
          const timedOut = error?.name === 'AbortError';
          setState({
            status: 'error',
            walls: [],
            dailyCap: 0,
            error: timedOut ? 'Offer Walls Took Too Long To Load. Try Again.' : (error.message || 'Offer Walls Could Not Be Loaded'),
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

  if (state.status === 'loading') {
    return <p style={{ color: '#bdd0e2' }}>Loading Offer Walls...</p>;
  }
  if (state.status === 'signed_out') {
    return <p style={{ color: '#bdd0e2' }}>Sign In To Complete Surveys, Offers, And Games For Diamonds.</p>;
  }
  if (state.status === 'error') {
    return (
      <div style={{ display: 'grid', gap: 8 }}>
        <p style={{ color: '#ff8a93', margin: 0 }}>{state.error}</p>
        <button type="button" style={buttonStyle} onClick={() => setReloadKey((value) => value + 1)}>
          Try Again
        </button>
      </div>
    );
  }
  if (state.walls.length === 0) {
    return (
      <p style={{ color: '#bdd0e2' }}>
        Partner Offer Walls Appear Here After Their Keys Are Configured. Diamonds Have No Cash Value.
      </p>
    );
  }

  const active = state.walls.find((wall) => wall.id === activeId) || state.walls[0];
  const native = active.kind === 'native';
  const offers = Array.isArray(active.offers) ? active.offers : [];

  function openNativeOffer(offer) {
    recordStart(active.id, offer);
    const outbound = offerwallOutboundPath(offer.link);
    if (outbound) {
      window.location.assign(outbound);
      return;
    }
    const framed = frameOfferUrl(offer.link);
    if (!framed) {
      window.location.assign(`/api/offerwall/out?u=${encodeURIComponent(offer.link || '')}`);
      return;
    }
    setOpenOffer({ ...offer, frameUrl: framed });
  }

  return (
    <div style={panelStyle}>
      <p style={{ color: '#bdd0e2', margin: 0 }}>
        Complete A Task With A Partner Wall. The Partner Pays Smarter.Poker, And Diamonds Are Credited
        To Your Account. Diamonds Are Play Money With No Cash Value. Offerwall Earnings Are Limited To{' '}
        {state.dailyCap} Diamonds Per Day.
      </p>
      <p style={{ color: '#bdd0e2', margin: 0 }}>{state.disclosure || SCREENOUT_DISCLOSURE}</p>
      <div style={cardRowStyle} role="tablist" aria-label="Offer Wall Providers">
        {state.walls.map((wall) => (
          <button
            key={wall.id}
            type="button"
            role="tab"
            aria-selected={wall.id === active.id}
            onClick={() => {
              setActiveId(wall.id);
              setOpenOffer(null);
              setFrameFailed(false);
              if (wall.kind !== 'native' && wall.wallUrl) {
                recordStart(wall.id, { id: 'wall', name: wall.name });
              }
            }}
            style={wall.id === active.id ? activeButtonStyle : buttonStyle}
          >
            {wall.name}
          </button>
        ))}
      </div>
      {/* Cross-origin limit: this page cannot read the provider iframe's
          clicks, form posts, or window.open targets. The sandbox therefore
          allows the wall to run, and withholds allow-top-navigation and
          allow-popups. A popup the parent cannot see cannot be forced through
          /api/offerwall/out, so popups stay off. App-store exits that our own
          origin starts go through that handler, which redirects only to the
          store allowlist and otherwise returns the player to the wall. The
          native webview must apply the same allowlist itself. */}
      {active.error ? (
        <p style={{ color: '#ff8a93', margin: 0 }}>{active.error}</p>
      ) : native ? (
        openOffer ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <button type="button" style={buttonStyle} onClick={() => setOpenOffer(null)}>
              Back To Offers
            </button>
            <iframe
              title={`${openOffer.name} Offer`}
              src={openOffer.frameUrl}
              style={{ width: '100%', minHeight: 720, border: 0, background: '#06101f' }}
              allow="clipboard-write"
              sandbox="allow-scripts allow-forms allow-same-origin"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : offers.length === 0 ? (
          <p style={{ color: '#bdd0e2', margin: 0 }}>No Offers Are Available Right Now.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {offers.map((offer) => (
              <button
                key={offer.id}
                type="button"
                style={offerRowStyle}
                onClick={() => openNativeOffer(offer)}
              >
                {offer.picture ? (
                  <img
                    src={offer.picture}
                    alt=""
                    width={56}
                    height={56}
                    style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, background: '#0b1a30' }}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 8,
                      display: 'grid',
                      placeItems: 'center',
                      background: '#0b1a30',
                      color: '#86daff',
                      fontWeight: 700,
                    }}
                  >
                    {(offer.name || 'O').slice(0, 1)}
                  </span>
                )}
                <span>
                  <strong style={{ display: 'block', color: '#f4f8ff' }}>{offer.name}</strong>
                  <span style={{ display: 'block', color: '#bdd0e2', marginTop: 4 }}>{offer.description}</span>
                  <span style={{ display: 'block', color: '#bdd0e2', marginTop: 4 }}>
                    {offer.disclosure || SCREENOUT_DISCLOSURE}
                  </span>
                </span>
                <span style={{ color: '#86daff', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                  {offer.diamonds} Diamonds
                </span>
              </button>
            ))}
          </div>
        )
      ) : frameFailed || !active.wallUrl ? (
        <p style={{ color: '#ff8a93', margin: 0 }}>{active.name} Could Not Be Opened.</p>
      ) : (
        <>
          <p style={{ color: '#bdd0e2', margin: 0 }}>{active.disclosure || SCREENOUT_DISCLOSURE}</p>
          <iframe
            title={`${active.name} Offer Wall`}
            src={active.wallUrl}
            style={{ width: '100%', minHeight: 720, border: 0, background: '#06101f' }}
            allow="clipboard-write"
            sandbox="allow-scripts allow-forms allow-same-origin"
            referrerPolicy="no-referrer"
            onError={() => setFrameFailed(true)}
          />
        </>
      )}
    </div>
  );
}
