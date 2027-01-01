import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

function sanitizeSponsorHref(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return null;
}

function sendSponsorBeacon(freerollId, metric, { keepalive = false } = {}) {
  if (!freerollId || typeof fetch !== 'function') return;
  try {
    fetch(`/api/commander/freerolls/${encodeURIComponent(freerollId)}/sponsor-metric`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metric }),
      ...(keepalive ? { keepalive: true } : {}),
    }).catch(() => {});
  } catch (_) {
    /* best-effort beacon */
  }
}

function formatBannerDate(isoStr) {
  if (!isoStr) return 'Schedule TBA';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return 'Schedule TBA';
  try {
    return dt.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch (_) {
    return dt.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function formatStatusLabel(status) {
  const s = String(status || 'upcoming').toLowerCase();
  if (s === 'running') return 'Live Now';
  if (s === 'qualifying') return 'Qualifying Open';
  if (s === 'closed') return 'Roster Locked';
  return 'Upcoming';
}

/**
 * Dynamically loaded Poker Near Me discovery strip for active public Club Commander
 * cardroom freerolls. Renders nothing when 0 public freerolls match so rooms without
 * active Commander freerolls incur zero layout shift or height overhead.
 */
export default function LiveClubFreerollsBanner({
  venueId = null,
  state = '',
  city = '',
  limit = 4,
  title = 'Live Club Freerolls',
}) {
  const [freerolls, setFreerolls] = useState([]);
  const impressedSponsorIdsRef = useRef(new Set());

  useEffect(() => {
    if (!Array.isArray(freerolls) || freerolls.length === 0) return;
    for (const ev of freerolls) {
      if (!ev?.id || !ev?.sponsor?.name) continue;
      if (impressedSponsorIdsRef.current.has(ev.id)) continue;
      impressedSponsorIdsRef.current.add(ev.id);
      sendSponsorBeacon(ev.id, 'impression');
    }
  }, [freerolls]);

  useEffect(() => {
    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    const params = new URLSearchParams();
    if (venueId != null && String(venueId).trim() !== '') {
      params.set('venue_id', String(venueId).trim());
    }
    if (state && String(state).trim() !== '') {
      params.set('state', String(state).trim());
    }
    if (city && String(city).trim() !== '') {
      params.set('city', String(city).trim());
    }
    params.set('limit', String(Math.min(Math.max(Number(limit) || 4, 1), 20)));

    fetch(`/api/freerolls/live?${params.toString()}`, controller ? { signal: controller.signal } : undefined)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active) return;
        const rows = Array.isArray(payload?.data?.freerolls) ? payload.data.freerolls : [];
        setFreerolls(rows);
      })
      .catch(() => {
        if (!active) return;
        setFreerolls([]);
      });

    return () => {
      active = false;
      if (controller) controller.abort();
    };
  }, [venueId, state, city, limit]);

  if (!Array.isArray(freerolls) || freerolls.length === 0) {
    return null;
  }

  const icsHref = venueId != null && String(venueId).trim() !== ''
    ? `/api/calendar/freerolls.ics?venue_id=${encodeURIComponent(String(venueId).trim())}`
    : '/api/calendar/freerolls.ics';

  return (
    <section
      aria-label={title}
      data-testid="pnm-live-club-freerolls-banner"
      style={{
        margin: '0 0 16px',
        padding: '14px 16px',
        backgroundColor: '#0b1c2c',
        border: '1px solid rgba(56, 189, 248, 0.42)',
        borderRadius: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '8px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '3px 10px',
            backgroundColor: 'rgba(148, 207, 255, 0.14)',
            border: '1px solid rgba(148, 207, 255, 0.45)',
            color: '#94cfff',
            fontSize: '12px',
            fontWeight: 700,
          }}>
            Club Commander
          </span>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#F0F4F8' }}>
            {title}
          </h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <a
            href={icsHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '44px',
              padding: '6px 12px',
              backgroundColor: 'rgba(148, 207, 255, 0.1)',
              border: '1px solid rgba(148, 207, 255, 0.35)',
              color: '#94cfff',
              textDecoration: 'none',
              fontSize: '12px',
              fontWeight: 700,
            }}
          >
            Subscribe (.Ics)
          </a>
          <Link
            href="/freerolls#live-cardroom-freerolls"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '44px',
              padding: '6px 12px',
              backgroundColor: 'rgba(78, 156, 255, 0.14)',
              border: '1px solid rgba(78, 156, 255, 0.4)',
              color: '#4E9CFF',
              textDecoration: 'none',
              fontSize: '12px',
              fontWeight: 700,
            }}
          >
            All Freerolls
          </Link>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
        gap: '10px',
      }}>
        {freerolls.map((ev) => {
          const effPool = Math.max(0, Number(ev?.effective_prize_pool) || 0);
          const progPool = Math.max(0, Number(ev?.progressive_pool_accrued) || 0);
          const venueName = ev?.venue?.name || '';
          const cityState = [ev?.venue?.city, ev?.venue?.state].filter(Boolean).join(', ');
          const standingsHref = ev?.public_standings_url || `/commander/freerolls/public/${encodeURIComponent(ev.id)}`;
          const venueHref = ev?.pnm_venue_url || (ev?.venue ? `/hub/venues/${encodeURIComponent(ev.venue.slug || ev.venue.id)}` : null);

          return (
            <div
              key={ev.id}
              style={{
                padding: '12px 14px',
                backgroundColor: '#101924',
                border: '1px solid #1E2D3D',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '8px',
                minWidth: 0,
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '4px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8' }}>
                    {formatStatusLabel(ev?.status)}
                  </span>
                  <span style={{ fontSize: '12px', color: '#8BA5C2' }}>
                    {formatBannerDate(ev?.scheduled_date)}
                  </span>
                </div>

                <div style={{ fontSize: '14px', fontWeight: 700, color: '#FFFFFF', marginBottom: '4px' }}>
                  {ev.name}
                </div>

                {!venueId && (venueName || cityState) && (
                  <div style={{ fontSize: '12px', color: '#BACCDD', marginBottom: '6px' }}>
                    {[venueName, cityState].filter(Boolean).join(' · ')}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#94cfff' }}>
                    {effPool > 0
                      ? `$${effPool.toLocaleString('en-US')} Prize Pool`
                      : (ev.prize_description || 'Club Qualifier')}
                  </span>
                  {progPool > 0 && (
                    <span style={{
                      padding: '2px 6px',
                      backgroundColor: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}>
                      +${progPool.toLocaleString('en-US')} Progressive
                    </span>
                  )}
                </div>

                <div style={{ fontSize: '12px', color: '#8BA5C2', marginTop: '4px' }}>
                  {ev?.qualification_summary?.label || 'Club Qualifier'} · {Number(ev?.qualified_count) || 0} Qualified
                </div>

                {ev?.sponsor?.name && (() => {
                  const sponsorHref = sanitizeSponsorHref(ev.sponsor.url);
                  const badgeStyle = {
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginTop: '8px',
                    padding: '4px 8px',
                    backgroundColor: 'rgba(78, 156, 255, 0.1)',
                    border: '1px solid rgba(78, 156, 255, 0.35)',
                    borderRadius: 0,
                    color: '#BACCDD',
                    fontSize: '12px',
                    fontWeight: 600,
                    textDecoration: 'none',
                  };
                  if (sponsorHref) {
                    return (
                      <a
                        href={sponsorHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`pnm-sponsor-badge-${ev.id}`}
                        onClick={() => sendSponsorBeacon(ev.id, 'click', { keepalive: true })}
                        style={badgeStyle}
                      >
                        <span>
                          Presented By <strong style={{ color: '#4E9CFF' }}>{ev.sponsor.name}</strong>
                        </span>
                      </a>
                    );
                  }
                  return (
                    <div
                      data-testid={`pnm-sponsor-badge-${ev.id}`}
                      style={badgeStyle}
                    >
                      <span>
                        Presented By <strong style={{ color: '#EBF3FC' }}>{ev.sponsor.name}</strong>
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '6px' }}>
                <a
                  href={standingsHref}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '44px',
                    padding: '6px 12px',
                    backgroundColor: '#1877F2',
                    color: '#FFFFFF',
                    textDecoration: 'none',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                >
                  Live Standings
                </a>
                {!venueId && venueHref && (
                  <Link
                    href={venueHref}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      padding: '6px 12px',
                      backgroundColor: 'rgba(78, 156, 255, 0.12)',
                      border: '1px solid rgba(78, 156, 255, 0.35)',
                      color: '#4E9CFF',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    View Venue
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
