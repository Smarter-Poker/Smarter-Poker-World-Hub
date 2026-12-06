import React, { useEffect, useRef, useState } from 'react';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';

const DEFAULT_ORIGIN = 'https://smarter.poker';

export function resolveAbsoluteCalendarUrls(webcalHref, httpsHref) {
  const origin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : DEFAULT_ORIGIN;

  const normalizeAbsolute = (raw, targetProtocol) => {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^webcal:\/\//i.test(trimmed)) {
      return targetProtocol === 'webcal'
        ? trimmed
        : trimmed.replace(/^webcal:\/\//i, 'https://');
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return targetProtocol === 'webcal'
        ? trimmed.replace(/^https?:\/\//i, 'webcal://')
        : trimmed;
    }
    const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    const absHttps = `${origin}${path}`;
    return targetProtocol === 'webcal'
      ? absHttps.replace(/^https?:\/\//i, 'webcal://')
      : absHttps;
  };

  const resolvedWebcal = normalizeAbsolute(webcalHref || httpsHref, 'webcal');
  const resolvedHttps = normalizeAbsolute(httpsHref || webcalHref, 'https');
  return { resolvedWebcal, resolvedHttps };
}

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
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus?.();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = menuRef.current ? Array.from(menuRef.current.querySelectorAll('[role="menuitem"]')) : [];
        if (items.length === 0) return;
        e.preventDefault();
        const idx = items.indexOf(document.activeElement);
        const nextIdx = e.key === 'ArrowDown'
          ? (idx + 1) % items.length
          : (idx <= 0 ? items.length - 1 : idx - 1);
        items[nextIdx]?.focus?.();
      }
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
  const { resolvedWebcal, resolvedHttps } = resolveAbsoluteCalendarUrls(webcalHref, httpsHref);
  if (!resolvedWebcal && !resolvedHttps) return null;
  const googleCalUrl = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(resolvedWebcal)}`;

  const handleTrack = (provider) => {
    trackPnmAttribution('calendar_subscribe', { surface, venueId, target: provider });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} data-testid="calendar-subscribe-menu" style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        type="button"
        className={buttonClassName || undefined}
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        style={{
          minHeight: '44px',
          padding: '0 14px',
          borderRadius: '8px',
          border: '1px solid rgba(56, 189, 248, 0.45)',
          background: 'rgba(15, 23, 42, 0.88)',
          color: '#e0f2fe',
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </button>

      {open && (
        <div
          ref={menuRef}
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
