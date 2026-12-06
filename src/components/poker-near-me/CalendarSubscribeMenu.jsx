import React, { useEffect, useRef, useState } from 'react';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

/**
 * Android-Safe 3-Option Calendar Subscribe Menu.
 * Provides Apple Calendar (webcal://), Google Calendar (?cid=), and direct .ics Download
 * so Android Chrome users (where webcal:// is often unhandled) can subscribe in 1 tap.
 */
export default function CalendarSubscribeMenu({
  webcalHref,
  httpsHref,
  label = 'Subscribe Calendar',
  venueId = null,
  surface = 'venue_detail',
  buttonClassName = '',
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  if (!webcalHref && !httpsHref) return null;
  const resolvedWebcal = webcalHref || httpsHref.replace(/^https?:\/\//i, 'webcal://');
  const resolvedHttps = httpsHref || webcalHref.replace(/^webcal:\/\//i, 'https://');
  const googleCalUrl = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(resolvedWebcal)}`;

  const handleTrack = (provider) => {
    trackPnmAttribution('calendar_subscribe', { surface, venueId, target: provider });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} data-testid="calendar-subscribe-menu" style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        className={buttonClassName || undefined}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        style={
          buttonClassName
            ? undefined
            : {
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '8px',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#e0f2fe',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }
        }
      >
        {label}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Calendar Subscription Options"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            zIndex: 60,
            minWidth: '220px',
            padding: '6px',
            borderRadius: '10px',
            background: '#0f172a',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <a
            role="menuitem"
            href={resolvedWebcal}
            onClick={() => handleTrack('apple_webcal')}
            style={{
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              padding: '0 12px',
              borderRadius: '8px',
              color: '#f8fafc',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
              background: 'rgba(30, 41, 59, 0.7)',
            }}
          >
            Apple Calendar (IOS / Mac)
          </a>
          <a
            role="menuitem"
            href={googleCalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleTrack('google_cal')}
            style={{
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              padding: '0 12px',
              borderRadius: '8px',
              color: '#f8fafc',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
              background: 'rgba(30, 41, 59, 0.7)',
            }}
          >
            Google Calendar (Android / Web)
          </a>
          <a
            role="menuitem"
            href={resolvedHttps}
            download
            onClick={() => handleTrack('ics_download')}
            style={{
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              padding: '0 12px',
              borderRadius: '8px',
              color: '#7dd3fc',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
              background: 'rgba(30, 41, 59, 0.45)',
            }}
          >
            Download .ICS File
          </a>
        </div>
      )}
    </div>
  );
}
