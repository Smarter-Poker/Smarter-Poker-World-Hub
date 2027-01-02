import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { buildVenueNavigationLinks } from '../../lib/poker-near-me/tournamentValue.mjs';
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import { manualArea } from '../../lib/poker-near-me/manualOrigin.mjs';
import { milesBetween } from '../../lib/poker-near-me/nearbyRooms.mjs';
import { rememberHeading } from '../../lib/poker-near-me/arrivalAsk.mjs';
import { acceptGuestOffer } from '../seo/GuestConversionBar';
import { getActiveGuestOffer, guestOfferForPath, subscribeGuestOffers } from '../../lib/seo/guestOffers.mjs';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

/**
 * Sticky thumb-friendly mobile action bar for venue detail pages.
 * Once a guest scrolls, the free-account offer is the last button here, in place of Report
 * Issue (the page has its own Report A Problem), and never a second bar on top of this one.
 * Keeps Save Venue in the single hero deck action while surfacing Directions,
 * Ride Share, Call Floor For Waitlist, Log Session, and Report Issue at the bottom of mobile viewports.
 */
const LONG_DRIVE_MILES = 60;

/** Far enough that a wrong table count costs an evening. Only from the area the player chose. */
export function isLongDrive(venue, area) {
  const spot = (lat, lng) => (lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng) });
  const from = spot(area?.lat, area?.lng);
  const to = spot(venue?.latitude ?? venue?.lat, venue?.longitude ?? venue?.lng);
  return Boolean(from && to) && milesBetween(from, to) >= LONG_DRIVE_MILES;
}

export default function VenueMobileActionBar({
  venue,
  locationConflict = false,
  onReportProblem,
}) {
  // The guest offer's turn at the bottom of the screen, as one button of this bar.
  const guest = useSyncExternalStore(subscribeGuestOffers, getActiveGuestOffer, () => null) === 'mobile-sticky';
  const [far, setFar] = useState(false);
  useEffect(() => {
    try { setFar(isLongDrive(venue, manualArea(window.localStorage))); } catch { setFar(false); }
  }, [venue]);
  if (!venue) return null;
  const joinFree = () => {
    const currentPath = window.location.pathname;
    trackSeoFunnelEvent('mobile_sticky_cta_click', { path: '/hub/venues/[id]' });
    acceptGuestOffer({ offer: guestOfferForPath(currentPath), spot: null, currentPath, unlockKey: 'mobile-sticky-vip', source: 'mobile-sticky-cta' });
  };
  const navLinks = !locationConflict ? buildVenueNavigationLinks(venue) : null;
  const phoneDigits = venue.phone ? String(venue.phone).replace(/[^0-9+]/g, '') : '';
  const hasValidPhone = phoneDigits.replace(/\D/g, '').length >= 7;
  const bankrollHref = venue.name
    ? `/hub/bankroll-manager?view=log-session&category=cash&venue_id=${encodeURIComponent(venue.id || '')}&venue_name=${encodeURIComponent(venue.name)}`
    : null;

  const callButton = hasValidPhone ? (
    <a
      href={`tel:${phoneDigits}`}
      className={`venue-mobile-sticky-btn${far ? ' venue-mobile-sticky-btn--primary' : ''}`}
      title="Call Poker Floor For Live Waitlist Call-In"
      data-testid="call-waitlist-btn"
      onClick={() => trackPnmAttribution('call_waitlist', { surface: 'venue_mobile_bar', venueId: venue.id, target: 'call_waitlist' })}
    >
      {far ? 'Call First' : 'Call Waitlist'}
    </a>
  ) : null;

  return (
    <nav
      className="venue-mobile-sticky-bar"
      aria-label="Quick Venue Actions"
      data-testid="venue-mobile-action-bar"
    >
      {/* An estimate is not worth an hour's drive: past sixty miles the phone comes first. */}
      {far && hasValidPhone && callButton}
      {navLinks?.googleMaps && (
        <a
          href={navLinks.googleMaps}
          target="_blank"
          rel="noopener noreferrer"
          className={`venue-mobile-sticky-btn${far && hasValidPhone ? '' : ' venue-mobile-sticky-btn--primary'}`}
          onClick={() => { rememberHeading(venue); trackPnmAttribution('directions_click', { surface: 'venue_mobile_bar', venueId: venue.id, target: 'google_maps' }); }}
        >
          Directions
        </a>
      )}
      {(navLinks?.uber || navLinks?.lyft) && (
        <a
          href={navLinks.uber || navLinks.lyft}
          target="_blank"
          rel="noopener noreferrer"
          className="venue-mobile-sticky-btn"
          aria-label="Request Ride To Room"
          onClick={() => { rememberHeading(venue); trackPnmAttribution('directions_click', { surface: 'venue_mobile_bar', venueId: venue.id, target: navLinks.uber ? 'uber' : 'lyft' }); }}
        >
          {navLinks.uber ? 'Uber' : 'Lyft'}
        </a>
      )}
      {!(far && hasValidPhone) && callButton}
      {bankrollHref && (
        <Link href={bankrollHref} className="venue-mobile-sticky-btn" onClick={() => trackPnmAttribution('bankroll_prefill', { surface: 'venue_mobile_bar', venueId: venue.id, target: 'cash' })}>
          Log Session
        </Link>
      )}
      {guest && (
        <button type="button" className="venue-mobile-sticky-btn" data-testid="venue-bar-join" onClick={joinFree}>Save Room Free</button>
      )}
      {!guest && typeof onReportProblem === 'function' && (
        <button
          type="button"
          className="venue-mobile-sticky-btn"
          onClick={onReportProblem}
        >
          Report Issue
        </button>
      )}

      {/* Global: a scoped rule never reaches the Link, which drew as bare text. */}
      <style jsx global>{`
        .venue-mobile-sticky-bar {
          display: none;
        }
        @media (max-width: 768px) {
          .venue-mobile-sticky-bar {
            position: fixed;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 95;
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(0, 1fr);
            gap: 6px;
            padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px));
            background: rgba(10, 15, 28, 0.96);
            border-top: 1px solid rgba(148, 163, 184, 0.22);
            backdrop-filter: blur(12px);
          }
          .venue-mobile-sticky-btn {
            min-width: 0;
            min-height: 44px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 4px;
            border-radius: 10px;
            border: 1px solid rgba(148, 163, 184, 0.28);
            background: rgba(30, 41, 59, 0.85);
            color: #f8fafc;
            font-family: inherit;
            /* Wins over the page's larger control text, which ran out of the button. */
            font-size: clamp(11px, 3.3vw, 13px) !important;
            font-weight: 600;
            line-height: 1.15;
            text-decoration: none;
            text-align: center;
            cursor: pointer;
          }
          .venue-mobile-sticky-btn--primary {
            background: #2563eb;
            border-color: #3b82f6;
            color: #ffffff;
          }
        }
      `}</style>
    </nav>
  );
}
