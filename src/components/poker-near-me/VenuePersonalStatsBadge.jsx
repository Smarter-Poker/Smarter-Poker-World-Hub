import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getAccessToken } from '../../lib/authUtils';
import { extractVenueAmenities, buildWebcalFeedUrl } from '../../lib/poker-near-me/tournamentValue.mjs';

/**
 * Displays:
 *  - Verified poker amenity chips (Open 24/7, Time-Rake Club, Commander Verified, 18+/21+, etc.)
 *  - Signed-in player's personal Bankroll Manager record at this room (when available)
 *  - Quick Compare, Live Calendar Feed (webcal://), and Customizable Embed Schedule Widget
 */
export default function VenuePersonalStatsBadge({ venue, part = 'facts' }) {
  const tools = part === 'tools';
  const [summary, setSummary] = useState(null);
  const [embedCopied, setEmbedCopied] = useState(false);
  const [showEmbedCustomizer, setShowEmbedCustomizer] = useState(false);
  const [embedTheme, setEmbedTheme] = useState('dark');
  const [embedView, setEmbedView] = useState('both');
  const copyTimerRef = useRef(null);

  const venueId = venue?.id;
  const venueSlug = venue?.slug || venueId;
  const amenities = extractVenueAmenities(venue);
  const isNumericVenueId = Boolean(venueId && /^\d+$/.test(String(venueId).trim()));
  const webcalHref = isNumericVenueId
    ? buildWebcalFeedUrl(`/api/poker/calendar-feed?venue_id=${encodeURIComponent(venueId)}`)
    : '';

  useEffect(() => {
    setSummary(null);
    if (tools || !venueId || !/^\d+$/.test(String(venueId).trim())) return;
    const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
    if (!token) return;
    let cancelled = false;
    fetch(`/api/bankroll/venue-summary?venue_id=${encodeURIComponent(venueId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.success) setSummary(data);
      })
      .catch(() => { /* optional auth badge */ });
    return () => { cancelled = true; };
  }, [venueId, tools]);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const buildEmbedSnippet = (theme = embedTheme, view = embedView) => {
    const qs = new URLSearchParams();
    if (theme === 'light') qs.set('theme', 'light');
    if (view === 'cash' || view === 'tournaments') qs.set('view', view);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return `<iframe src="https://smarter.poker/embed/poker-venue/${encodeURIComponent(venueSlug)}${suffix}" width="100%" height="460" style="border:0;border-radius:12px;" loading="lazy"></iframe>`;
  };

  const handleCopyEmbed = () => {
    if (!venueSlug || typeof window === 'undefined') return;
    const snippet = buildEmbedSnippet();
    const onCopied = () => {
      setEmbedCopied(true);
      fetch('/api/poker/search-telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_type: 'embed_copied', surface: 'venue_detail' }),
      }).catch(() => {});
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setEmbedCopied(false), 2500);
    };
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = snippet;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) onCopied();
      } catch { /* non-fatal */ }
    };
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(snippet).then(onCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  if (!venueId || (!tools && !amenities.length && !summary?.hasHistory)) return null;

  const isPositive = summary && Number(summary.totalNet) >= 0;
  const formattedNet = summary
    ? `${isPositive ? '+' : '-'}$${Math.abs(Number(summary.totalNet) || 0).toLocaleString()}`
    : null;

  return (
    <div className="pnm-venue-intel-strip">
      {!tools && amenities.length > 0 && (
        <div className="pnm-amenity-row" aria-label="Room Features">
          {amenities.map((chip) => (
            <span
              key={chip.id}
              className={`pnm-amenity-chip ${chip.id === 'commander_live' ? 'pnm-amenity-chip-live' : ''}`}
            >
              {chip.label}
            </span>
          ))}
        </div>
      )}

      {(tools || summary?.hasHistory) && <div className="pnm-intel-actions-row">
        {!tools && summary?.hasHistory && (
          <Link
            href={`/hub/bankroll-manager?view=log-session&category=cash&venue_name=${encodeURIComponent(venue.name || '')}${venueId ? `&venue_id=${encodeURIComponent(String(venueId))}` : ''}`}
            className={`pnm-personal-roi ${isPositive ? 'pnm-personal-roi-pos' : 'pnm-personal-roi-neg'}`}
          >
            Your Record Here: {formattedNet} ({summary.sessionCount} {summary.sessionCount === 1 ? 'Session' : 'Sessions'} · {summary.winRatePct}% Win)
          </Link>
        )}

        {tools && webcalHref && (
          <a href={webcalHref} className="pnm-intel-btn">
            Subscribe Calendar
          </a>
        )}

        {tools && <button
          type="button"
          onClick={() => setShowEmbedCustomizer((prev) => !prev)}
          className="pnm-intel-btn"
          aria-expanded={showEmbedCustomizer}
        >
          {showEmbedCustomizer ? 'Hide Embed Builder' : 'Embed Live Widget'}
        </button>}
      </div>}

      {showEmbedCustomizer && (
        <div className="pnm-embed-builder" role="region" aria-label="Venue Embed Customizer">
          <div className="pnm-embed-controls">
            <div className="pnm-embed-group">
              <span className="pnm-embed-label">Theme</span>
              <button
                type="button"
                aria-pressed={embedTheme === 'dark'}
                onClick={() => setEmbedTheme('dark')}
                className={`pnm-embed-pill ${embedTheme === 'dark' ? 'is-active' : ''}`}
              >
                Dark
              </button>
              <button
                type="button"
                aria-pressed={embedTheme === 'light'}
                onClick={() => setEmbedTheme('light')}
                className={`pnm-embed-pill ${embedTheme === 'light' ? 'is-active' : ''}`}
              >
                Light
              </button>
            </div>
            <div className="pnm-embed-group">
              <span className="pnm-embed-label">View</span>
              {[
                { id: 'both', label: 'Both' },
                { id: 'cash', label: 'Cash Games' },
                { id: 'tournaments', label: 'Tournaments' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={embedView === opt.id}
                  onClick={() => setEmbedView(opt.id)}
                  className={`pnm-embed-pill ${embedView === opt.id ? 'is-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCopyEmbed}
              className="pnm-intel-btn"
              aria-live="polite"
            >
              {embedCopied ? 'Embed Code Copied' : 'Copy Embed Code'}
            </button>
          </div>
          <code className="pnm-embed-code">{buildEmbedSnippet()}</code>
        </div>
      )}

      <style jsx>{`
        .pnm-venue-intel-strip {
          margin: 12px 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .pnm-amenity-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .pnm-amenity-chip {
          padding: 5px 10px;
          border-radius: 999px;
          background: rgba(30, 41, 59, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.28);
          color: #cbd5e1;
          font-size: 12px;
          font-weight: 600;
        }
        .pnm-amenity-chip-live {
          background: rgba(56, 189, 248, 0.16);
          border-color: rgba(56, 189, 248, 0.45);
          color: #7dd3fc;
        }
        .pnm-intel-actions-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .pnm-personal-roi {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          padding: 0 12px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
        }
        .pnm-personal-roi-pos {
          background: rgba(56, 189, 248, 0.16);
          border: 1px solid rgba(56, 189, 248, 0.4);
          color: #7dd3fc;
        }
        .pnm-personal-roi-neg {
          background: rgba(239, 68, 68, 0.14);
          border: 1px solid rgba(239, 68, 68, 0.35);
          color: #fca5a5;
        }
        .pnm-intel-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 44px;
          padding: 0 12px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.9);
          border: 1px solid rgba(56, 189, 248, 0.32);
          color: #7dd3fc;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
          cursor: pointer;
        }
        .pnm-embed-builder {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 12px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.92);
          border: 1px solid rgba(56, 189, 248, 0.28);
        }
        .pnm-embed-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .pnm-embed-group {
          display: inline-flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .pnm-embed-label {
          font-size: 12px;
          font-weight: 700;
          color: #94a3b8;
        }
        .pnm-embed-pill {
          min-height: 36px;
          padding: 0 10px;
          border-radius: 6px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: rgba(30, 41, 59, 0.85);
          color: #cbd5e1;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .pnm-embed-pill.is-active {
          border-color: #38bdf8;
          background: rgba(56, 189, 248, 0.2);
          color: #f8fafc;
        }
        .pnm-embed-code {
          display: block;
          padding: 8px 10px;
          border-radius: 6px;
          background: rgba(2, 6, 23, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.2);
          color: #cbd5e1;
          font-size: 12px;
          overflow-x: auto;
          word-break: break-all;
        }
      `}</style>
    </div>
  );
}
