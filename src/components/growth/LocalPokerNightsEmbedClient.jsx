import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { STATE_CHARITY_GUIDES } from '../../lib/growth/stateCharityGuides.mjs';

const VERTICAL_OPTIONS = [
  { id: 'all', label: 'All Nights' },
  { id: 'charities', label: 'Charity Galas' },
  { id: 'bar_leagues', label: 'Bar & Pub Leagues' },
];

export default function LocalPokerNightsEmbedClient({
  initialEvents = [],
  initialState = '',
  initialVertical = 'all',
}) {
  const router = useRouter();
  const [selectedState, setSelectedState] = useState(
    String(initialState || '').trim().toUpperCase().slice(0, 2)
  );
  const [verticalFilter, setVerticalFilter] = useState(initialVertical || 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmbedCode, setShowEmbedCode] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    if (typeof router.query.state === 'string') {
      setSelectedState(router.query.state.trim().toUpperCase().slice(0, 2));
    }
    if (typeof router.query.vertical === 'string') {
      const v = router.query.vertical.trim().toLowerCase();
      if (v === 'charities' || v === 'bar_leagues' || v === 'all') {
        setVerticalFilter(v);
      }
    }
  }, [router.isReady, router.query.state, router.query.vertical]);

  const filteredEvents = useMemo(() => {
    const list = Array.isArray(initialEvents) ? initialEvents : [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((ev) => {
      if (!ev || !ev.href) return false;
      if (verticalFilter !== 'all' && ev.kind !== verticalFilter) return false;
      if (selectedState && String(ev.state || '').toUpperCase() !== selectedState) return false;
      if (q) {
        const hay = [ev.title, ev.organizer, ev.city, ev.state, ev.codeOrSlug]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialEvents, verticalFilter, selectedState, searchQuery]);

  const embedSnippet = useMemo(() => {
    const params = new URLSearchParams();
    if (selectedState) params.set('state', selectedState);
    if (verticalFilter !== 'all') params.set('vertical', verticalFilter);
    const qs = params.toString();
    const src = `https://smarter.poker/embed/local-poker-nights${qs ? `?${qs}` : ''}`;
    return `<iframe src="${src}" title="Local Charity Galas & Pub Poker Nights" width="100%" height="520" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`;
  }, [selectedState, verticalFilter]);

  const handleCopySnippet = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(embedSnippet)
        .then(() => {
          setCopiedSnippet(true);
          window.setTimeout(() => setCopiedSnippet(false), 2400);
        })
        .catch(() => {});
    }
  };

  return (
    <div
      data-testid="local-poker-nights-embed-widget"
      style={{
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        background: '#060d1a',
        color: '#f8fafc',
        minHeight: '100vh',
        padding: '16px',
        boxSizing: 'border-box',
        display: 'grid',
        gap: '14px',
        alignContent: 'start',
        minWidth: 0,
        maxWidth: '100%',
        overflowX: 'hidden',
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          paddingBottom: '12px',
          borderBottom: '1px solid rgba(56, 189, 248, 0.28)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
            Zero-Cookie Community Poker Calendar
          </div>
          <h1 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
            {selectedState
              ? `Local Charity Galas & Pub Poker (${selectedState})`
              : 'Local Charity Galas & Pub Poker Nights'}
          </h1>
        </div>

        <div
          role="group"
          aria-label="Filter Event Vertical"
          style={{
            display: 'inline-flex',
            flexWrap: 'wrap',
            gap: '4px',
            background: '#081121',
            border: '1px solid rgba(148, 184, 224, 0.26)',
            borderRadius: '10px',
            padding: '3px',
          }}
        >
          {VERTICAL_OPTIONS.map((opt) => {
            const active = verticalFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVerticalFilter(opt.id)}
                style={{
                  minHeight: '34px',
                  padding: '0 10px',
                  borderRadius: '7px',
                  border: 'none',
                  background: active ? '#1d4ed8' : 'transparent',
                  color: active ? '#f8fafc' : '#cbd5e1',
                  fontWeight: 800,
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
          gap: '8px',
        }}
      >
        <select
          value={selectedState}
          onChange={(e) => setSelectedState(e.target.value)}
          aria-label="Filter By State"
          style={{
            width: '100%',
            minHeight: '42px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            background: '#081121',
            color: '#f8fafc',
            padding: '0 12px',
            fontSize: '16px',
            fontWeight: 700,
            boxSizing: 'border-box',
          }}
        >
          <option value="">All States</option>
          {STATE_CHARITY_GUIDES.map((st) => (
            <option key={st.code} value={st.code}>
              {`${st.name} (${st.code})`}
            </option>
          ))}
        </select>

        <input
          type="search"
          autoComplete="off"
          spellCheck={false}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setSearchQuery('');
            }
          }}
          placeholder="Search City, Charity, Or Tavern"
          aria-label="Search Local Poker Nights"
          style={{
            width: '100%',
            minHeight: '42px',
            borderRadius: '10px',
            border: '1px solid rgba(148, 184, 224, 0.28)',
            background: '#081121',
            color: '#f8fafc',
            padding: '0 12px',
            fontSize: '16px',
            boxSizing: 'border-box',
          }}
        />
      </div>

      <section
        style={{
          background: '#081121',
          border: '1px solid rgba(148, 184, 224, 0.25)',
          borderRadius: '14px',
          overflow: 'hidden',
          minWidth: 0,
        }}
      >
        {filteredEvents.length === 0 ? (
          <div style={{ padding: '22px 16px', textAlign: 'center', color: '#cbd5e1', fontSize: '13.5px', lineHeight: 1.5 }}>
            <div>
              {selectedState
                ? `No Public Charity Galas Or Bar Leagues Listed In ${selectedState} Yet.`
                : 'No Matching Public Poker Nights Found For This Filter.'}
            </div>
            <a
              href="https://smarter.poker/start/hub?utm_source=partner_embed&utm_medium=local_events_widget"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: '12px',
                minHeight: '40px',
                padding: '0 16px',
                borderRadius: '9px',
                background: '#38bdf8',
                color: '#060d1a',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '13px',
              }}
            >
              List Your Poker Night Free
            </a>
          </div>
        ) : (
          <div style={{ display: 'grid' }}>
            {filteredEvents.map((ev) => {
              const loc = [ev.city, ev.state].filter(Boolean).join(', ');
              const isCharity = ev.kind === 'charities';
              return (
                <div
                  key={ev.id}
                  style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.14)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 210px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: isCharity
                            ? 'rgba(244, 248, 255, 0.18)'
                            : 'rgba(56, 189, 248, 0.16)',
                          color: isCharity ? '#f4f8ff' : '#38bdf8',
                          fontSize: '10.5px',
                          fontWeight: 900,
                        }}
                      >
                        {isCharity ? 'CHARITY GALA' : 'FREE PUB LEAGUE'}
                      </span>
                      {loc ? (
                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#cbd5e1' }}>
                          {loc}
                        </span>
                      ) : null}
                      {ev.eventDate ? (
                        <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#38bdf8' }}>
                          {ev.eventDate}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#f8fafc' }}>
                      {ev.title}
                    </div>
                    <div style={{ fontSize: '12px', color: '#cbd5e1' }}>{ev.organizer}</div>
                  </div>

                  <a
                    href={ev.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '38px',
                      padding: '0 14px',
                      borderRadius: '9px',
                      background: isCharity ? '#38bdf8' : '#1d4ed8',
                      color: isCharity ? '#060d1a' : '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isCharity ? 'Donor RSVP' : 'Standings'}
                  </a>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showEmbedCode ? (
        <section
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.36)',
            borderRadius: '12px',
            padding: '12px',
            display: 'grid',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8' }}>
              Copy Zero-Cookie Calendar Widget Snippet
            </span>
            <button
              type="button"
              onClick={handleCopySnippet}
              style={{
                minHeight: '34px',
                padding: '0 12px',
                borderRadius: '8px',
                border: 'none',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              {copiedSnippet ? 'Copied Iframe!' : 'Copy Iframe'}
            </button>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '10px',
              borderRadius: '8px',
              background: '#060d1a',
              color: '#cbd5e1',
              fontSize: '11.5px',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {embedSnippet}
          </pre>
        </section>
      ) : null}

      <footer
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          paddingTop: '10px',
          borderTop: '1px solid rgba(148, 184, 224, 0.2)',
          fontSize: '12.5px',
        }}
      >
        <a
          href="/start/hub?utm_source=partner_embed&utm_medium=local_events_widget"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: '#38bdf8',
            fontWeight: 900,
            textDecoration: 'none',
          }}
        >
          Powered By Smarter.Poker - List Your Poker Night Free
        </a>

        <button
          type="button"
          onClick={() => setShowEmbedCode((v) => !v)}
          style={{
            minHeight: '34px',
            padding: '0 10px',
            borderRadius: '8px',
            border: '1px solid rgba(56, 189, 248, 0.36)',
            background: '#081121',
            color: '#38bdf8',
            fontWeight: 800,
            fontSize: '12px',
            cursor: 'pointer',
          }}
        >
          {showEmbedCode ? 'Hide Embed Code' : 'Embed This Calendar'}
        </button>
      </footer>
    </div>
  );
}
