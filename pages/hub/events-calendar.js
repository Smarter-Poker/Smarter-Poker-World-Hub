import useOriginPicker from '../../src/components/poker-near-me/useOriginPicker';
import { manualOnly, manualArea } from '../../src/lib/poker-near-me/manualOrigin.mjs';
import { savedDiscovery } from '../../src/lib/poker-near-me/localDiscovery.mjs';
/**
 * EVENTS CALENDAR — Unified Tournament Search Engine
 * ===================================================
 * Aggregates ALL tournament data into one searchable page:
 *   - 9,697 daily venue tournaments (recurring + dated)
 *   - 208 poker series
 *   - 598+ tour stop events
 *   - Public Commander home-game tournaments
 *
 * Features:
 *   - Always-visible horizontal filter dropdowns (matching Poker Near Me)
 *   - Date ranges up to 1 year out
 *   - List view (date-grouped) and Calendar view (monthly grid)
 *   - Map view
 *   - Smart aggregation for wide date ranges (recurring events show next occurrence)
 */

import SEOHead from '../../src/components/seo/SEOHead';
import Link from 'next/link';
import { useState, useEffect, useRef, useMemo, memo, useDeferredValue } from 'react';
import { useRouter } from 'next/router';
import useSWR from 'swr';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../src/components/poker-near-me/PnmImageHeader';
import PokerIdentityMark from '../../src/components/poker-near-me/PokerIdentityMark';
import { PokerNearMeConsoleIcon, PokerNearMePanelShell } from '../../src/components/poker-near-me/PokerNearMeConsole';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import useVenueRealtime from '../../src/hooks/useVenueRealtime';
import { resolveCityCoords } from '../../src/data/city-coordinates';
import dynamic from 'next/dynamic';
import { resolveEntityCoordinates, haversineDistance } from '../../src/lib/geoUtils';
import { fetchJsonWithDeadline } from '../../src/lib/server/fetchJsonWithDeadline';
import { hubCollectionSchema } from '../../src/lib/seo/hubPageSchema';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import useAccessibleDialog from '../../src/hooks/useAccessibleDialog';
import PrintScheduleButton from '../../src/components/poker-near-me/PrintScheduleButton';
import VenueOfflineBanner from '../../src/components/poker-near-me/VenueOfflineBanner';
import SkipToMainLink from '../../src/components/poker-near-me/SkipToMainLink';
import useDistanceUnit from '../../src/hooks/useDistanceUnit';
import { formatDistance, formatRadiusOption } from '../../src/lib/poker-near-me/constants.mjs';
import { mapPoint, aggregateEventsCalendarVenues } from '../../src/lib/poker-near-me/mapPoint.mjs';

// AEO phase 3 (2026-09-17): this page had copy and no structured data.
const EVENTS_CALENDAR_FAQS = [
  {
    question: 'What Types Of Poker Events Are Included In The Smarter.Poker Calendar?',
    answer: 'The Smarter.Poker Events Calendar Aggregates Recurring Daily Casino Tournaments, Multi-Event Venue Series, National Traveling Tour Stops (WSOP, WPT, MSPT, RGPS), And Verified Public Home Games In One Searchable Directory.',
  },
  {
    question: 'Can I Search The Poker Events Calendar By City, State, Or Buy-In?',
    answer: 'Yes. Players Can Filter Live Poker Tournaments By State, City, Date Range, Buy-In Tier, Guaranteed Prize Pool ($GTD), Game Type (NLH, PLO, Mixed), And Distance.',
  },
  {
    question: 'Is The Smarter.Poker Events Calendar Free To Use?',
    answer: 'Yes. Browsing All Live Tournament Schedules, Series Dates, And Venue Structure Links On Smarter.Poker Is 100% Free With Zero Subscription Paywalls.',
  },
];

const EVENTS_SCHEMA = hubCollectionSchema({
  path: '/hub/events-calendar',
  name: 'Poker Events Calendar | Smarter.Poker',
  description:
    'Live Poker Tournaments, Series, Tour Stops And Public Home Games By Date, Location, Buy In And Game Type, In One Calendar.',
  trail: [['Hub', '/hub'], ['Events Calendar', '/hub/events-calendar']],
  faqs: EVENTS_CALENDAR_FAQS,
});
const VenueMap = dynamic(() => import('../../src/components/poker-near-me/VenueMap').then(m => m.default || m), { ssr: false });

// -- COMPONENT DOM VIRTUALIZATION ENGINE --
function LazyRender({ children, height = '120px' }) {
  const [isVisible, setIsVisible] = useState(false);
  const domRef = useRef();

  useEffect(() => {
    let observer;
    if (domRef.current) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '400px 0px' });
      observer.observe(domRef.current);
    }
    return () => { if (observer) observer.disconnect(); };
  }, []);

  return (
    <div ref={domRef} style={{ minHeight: isVisible ? 'auto' : height }}>
      {isVisible ? children : null}
    </div>
  );
}
// ----------------------------------------

/* ───── Constants ───── */
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const DATE_RANGES = [
  { key: 'today',    label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'week',     label: 'This Week' },
  { key: 'weekend',  label: 'This Weekend' },
  { key: '14days',   label: 'Next 14 Days' },
  { key: '30days',   label: 'Next 30 Days' },
  { key: '60days',   label: 'Next 60 Days' },
  { key: '90days',   label: 'Next 3 Months' },
  { key: '180days',  label: 'Next 6 Months' },
  { key: '365days',  label: 'Next 12 Months' },
];

const BUY_IN_TIERS = [
  { key: 'all',       label: 'All Buy-Ins', min: null, max: null },
  { key: '0-100',     label: 'Under $100',  min: 0,    max: 100 },
  { key: '100-300',   label: '$100 - $300', min: 100,  max: 300 },
  { key: '300-1000',  label: '$300 - $1K',  min: 300,  max: 1000 },
  { key: '1000-5000', label: '$1K - $5K',   min: 1000, max: 5000 },
  { key: '5000+',     label: '$5K+',        min: 5000, max: null },
];

const GAME_TYPES = [
  { key: 'all',   label: 'All Games' },
  { key: 'NLH',   label: 'NLH' },
  { key: 'PLO',   label: 'PLO' },
  { key: 'Mixed', label: 'Mixed' },
  { key: 'HORSE', label: 'HORSE' },
];

const EVENT_TYPES = [
  { key: 'all',    label: 'All Events' },
  { key: 'daily',  label: 'Daily Tournaments' },
  { key: 'series', label: 'Poker Series' },
  { key: 'tour',   label: 'Tour Events' },
  { key: 'home_game', label: 'Home-Game Tournaments' },
];

const SORT_OPTIONS = [
  { key: 'date',       label: 'Soonest' },
  { key: 'buyin',      label: 'Cheapest' },
  { key: 'buyin_desc', label: 'Most Expensive' },
  { key: 'distance',   label: 'Nearest' },
];

const DISTANCE_OPTIONS = [
  { key: '150', label: '150 Miles' },
  { key: '10', label: '10 Miles' },
  { key: '25',  label: '25 Miles' },
  { key: '50',  label: '50 Miles' },
  { key: '100', label: '100 Miles' },
  { key: '200', label: '200 Miles' },
  { key: '500', label: '500 Miles' },
  { key: 'any', label: 'Any Distance' },
];

const POPULAR_CITIES = [
  'Las Vegas, NV', 'Los Angeles, CA', 'Houston, TX', 'Miami, FL',
  'Chicago, IL', 'Phoenix, AZ', 'Dallas, TX', 'Atlanta, GA',
  'Denver, CO', 'New York, NY', 'Tampa, FL', 'Nashville, TN',
];

const US_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
  'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
  'VA','WA','WV','WI','WY','DC',
];

const STATE_TZ = {
  'AL': 'CT', 'AK': 'AKT', 'AZ': 'MT', 'AR': 'CT', 'CA': 'PT', 'CO': 'MT', 
  'CT': 'ET', 'DE': 'ET', 'FL': 'ET', 'GA': 'ET', 'HI': 'HT', 'ID': 'MT', 
  'IL': 'CT', 'IN': 'ET', 'IA': 'CT', 'KS': 'CT', 'KY': 'ET', 'LA': 'CT', 
  'ME': 'ET', 'MD': 'ET', 'MA': 'ET', 'MI': 'ET', 'MN': 'CT', 'MS': 'CT', 
  'MO': 'CT', 'MT': 'MT', 'NE': 'CT', 'NV': 'PT', 'NH': 'ET', 'NJ': 'ET', 
  'NM': 'MT', 'NY': 'ET', 'NC': 'ET', 'ND': 'CT', 'OH': 'ET', 'OK': 'CT', 
  'OR': 'PT', 'PA': 'ET', 'RI': 'ET', 'SC': 'ET', 'SD': 'CT', 'TN': 'CT', 
  'TX': 'CT', 'UT': 'MT', 'VT': 'ET', 'VA': 'ET', 'WA': 'PT', 'WV': 'ET', 
  'WI': 'CT', 'WY': 'MT', 'DC': 'ET'
};

/* ───── Utility Functions ───── */
function formatMoney(amount) {
  if (!amount && amount !== 0) return '--';
  if (amount >= 1000000) return '$' + (amount / 1000000).toFixed(1) + 'M';
  if (amount >= 1000) return '$' + (amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1) + 'K';
  return '$' + amount.toLocaleString();
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatDateFull(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T12:00:00Z');
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function formatTime(timeStr) {
  if (!timeStr) return '';
  const str = String(timeStr).trim().toUpperCase();
  
  if (str.includes('AM') || str.includes('PM')) {
    return str.replace(/([AP]M)$/, ' $1').replace(/\s+/g, ' ').trim();
  }

  const match24 = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (match24) {
    let h = parseInt(match24[1]);
    const m = match24[2];
    
    const ampm = h >= 12 ? 'PM' : 'AM';
    if (h === 0) h = 12;
    else if (h > 12) h -= 12;
    return `${h}:${m} ${ampm}`;
  }
  return timeStr;
}

function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getDaysInMonth(year, month) { return new Date(Date.UTC(year, month + 1, 0)).getUTCDate(); }
function getFirstDayOfMonth(year, month) { return new Date(Date.UTC(year, month, 1)).getUTCDay(); }

/* ───── Source Labels ───── */
const SOURCE_LABELS = {
  daily: 'Daily',
  series: 'Series',
  tour: 'Tour',
  home_game: 'Home Game',
};

const ecEtagCache = new Map();
async function fetchCalendarData(url) {
  const cached = ecEtagCache.get(url);
  const headers = cached?.etag ? { 'If-None-Match': cached.etag } : undefined;
  const response = await fetch(url, headers ? { headers } : undefined);
  if (response.status === 304 && cached) return cached.data;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data?.success === false) throw new Error(data.error || 'Failed to fetch events');
  const nextEtag = typeof response.headers?.get === 'function' ? response.headers.get('etag') : null;
  if (nextEtag && data) {
    if (!ecEtagCache.has(url) && ecEtagCache.size >= 80) {
      const oldest = ecEtagCache.keys().next().value;
      if (oldest !== undefined) ecEtagCache.delete(oldest);
    }
    ecEtagCache.set(url, { etag: nextEtag, data });
  }
  return data;
}

function formatChipStack(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/,/g, '');
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num.toLocaleString() : null;
  }
  return trimmed;
}

function formatBountyAmount(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/^\$/, '').replace(/,/g, '').trim();
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? `$${num.toLocaleString()}` : null;
  }
  return trimmed.startsWith('$') ? trimmed : `$${trimmed}`;
}

function formatLateRegistration(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? `Lvl ${trimmed}` : trimmed;
}

/* ───── Event Card Component ───── */
const EventCard = memo(function EventCard({ event, todayKey }) {
  const distanceUnit = useDistanceUnit();
  const sourceLabel = SOURCE_LABELS[event.source] || SOURCE_LABELS.daily;
  const dateIsToday = event.event_date === todayKey;
  const stackDisplay = formatChipStack(event.starting_stack || event.starting_chips);
  const bountyDisplay = formatBountyAmount(event.bounty_amount);
  const lateRegDisplay = formatLateRegistration(event.late_registration);
  const structurePdfUrl = event.structure_sheet_url || event.structure_pdf_url || '';
  const hasStructurePdf = /^https?:\/\//i.test(structurePdfUrl);
  const hasSchedulePdf = /^https?:\/\//i.test(event.schedule_pdf_url || '');
  const hasStructureMeta = Boolean(
    stackDisplay
    || event.structure
    || event.level_duration_minutes
    || event.blind_levels
    || lateRegDisplay
    || event.rebuy_addon
    || bountyDisplay
    || hasStructurePdf
    || hasSchedulePdf
  );

  const href = useMemo(() => {
    if (event.venue_id && event.source === 'daily') return `/hub/venues/${event.venue_slug || event.venue_id}`;
    if (event.series_id) return `/hub/series/${event.series_id}`;
    if (event.tour_code && event.source === 'tour') return `/hub/tours/${encodeURIComponent(event.tour_code)}`;
    if (event.source === 'home_game' && event.club_code) return `/home-game/${encodeURIComponent(event.club_code)}`;
    if (event.source === 'home_game' && event.home_game_id) return '/hub/home-games';
    return null;
  }, [event.venue_id, event.venue_slug, event.series_id, event.tour_code, event.source, event.club_code, event.home_game_id]);

  return (
    <PokerNearMePanelShell as="article" className="ev-card" bodyClassName="ev-card__body" data-today={dateIsToday ? '1' : ''}>
      {/* ── LEFT: Identity mark (zero third-party favicon probes) ── */}
      <div className="ev-card-logo">
          <PokerIdentityMark
            src={event.logo_url}
            name={event.venue_name || event.event_name || 'Poker Event'}
            size={52}
            className="ev-logo-img"
          />
      </div>

      {/* ── RIGHT: All tournament data ── */}
      <div className="ev-card-data">
        {/* Top row: source badge + buy-in/GTD */}
        <div className="ev-data-top">
          <div className="ev-data-heading">
            <span className="ev-source" data-source={event.source || 'daily'}>
              {sourceLabel}
            </span>
            {event.is_commander_tournament && (
              <span
                className="ev-source"
                data-testid="ec-commander-verified-badge"
                style={{ borderColor: 'rgba(56, 189, 248, 0.55)', background: 'rgba(14, 165, 233, 0.18)', color: '#e0f2fe' }}
              >
                Official Commander{Number(event.current_entries) > 0 ? ` • ${Number(event.current_entries)} Entries` : ''}
              </span>
            )}

            <h3 className="ev-name">
              {href ? (
                <Link href={href} className="ev-name-link">{event.event_name || 'Tournament'}</Link>
              ) : (
                event.event_name || 'Tournament'
              )}
            </h3>
          </div>

          <div className="ev-data-numbers">
            {event.buy_in != null && event.buy_in > 0 && (
              <div className="ev-buyin">{formatMoney(event.buy_in)}</div>
            )}
            {event.buy_in_range && event.source === 'series' && (
              <div className="ev-buyin-range">{event.buy_in_range}</div>
            )}
            {event.guaranteed != null && event.guaranteed > 0 && (
              <div className="ev-gtd">{formatMoney(event.guaranteed)} GTD</div>
            )}
          </div>
        </div>

        {/* Meta row */}
        <div className="ev-meta">
          {event.venue_name && (
            <span className="ev-meta-item">
              <PokerNearMeConsoleIcon name="location" className="ec-inline-icon" />
              {event.venue_id ? (
                <Link href={`/hub/venues/${event.venue_id}`} className="ev-venue-link">{event.venue_name}</Link>
              ) : event.venue_name}
            </span>
          )}
          {(event.city || event.state) && (
            <span className="ev-meta-item ev-location">
              &middot; {[event.city, event.state].filter(Boolean).join(', ')}
            </span>
          )}
          {event.start_time && (
            <span className="ev-meta-item ev-start-time">
              <PokerNearMeConsoleIcon name="calendar" className="ec-inline-icon" />
              {formatTime(event.start_time)} {event.state && STATE_TZ[event.state] ? STATE_TZ[event.state] : ''}
            </span>
          )}
          {event.distance_mi != null && (
            <span className="ev-meta-item ev-distance">
              {formatDistance(event.distance_mi, distanceUnit) || `${event.distance_mi < 1 ? '<1' : Math.round(event.distance_mi)} mi`}
            </span>
          )}
          {event.recurrence_label && (
            <span className="ev-meta-item ev-recurrence">
              <PokerNearMeConsoleIcon name="event-ticket" className="ec-inline-icon" />
              {event.recurrence_label}
            </span>
          )}
          {event.game_type && event.game_type !== 'Unknown' && (
            <span className="ev-game-type">{event.game_type}</span>
          )}
          {event.is_stale && (
            <span
              className="ev-meta-item ev-stale"
              title={event.last_verified ? `Last Verified ${String(event.last_verified).slice(0, 10)}` : 'Not Recently Verified'}
            >
              Unverified
            </span>
          )}
          {event.events_count && event.source === 'series' && (
            <span className="ev-event-count">{event.events_count} Events</span>
          )}
        </div>

        {/* Structure & PDF Details Row */}
        {hasStructureMeta && (
          <div className="ev-meta" style={{ marginTop: 4, gap: 10 }}>
            {stackDisplay && (
              <span className="ev-meta-item">
                Stack: {stackDisplay}
              </span>
            )}
            {event.structure && (
              <span className="ev-meta-item">
                Structure: {event.structure}
              </span>
            )}
            {(event.level_duration_minutes || event.blind_levels) && (
              <span className="ev-meta-item">
                Blinds: {event.level_duration_minutes ? `${event.level_duration_minutes}m` : event.blind_levels}
              </span>
            )}
            {lateRegDisplay && (
              <span className="ev-meta-item">
                Late Reg: {lateRegDisplay}
              </span>
            )}
            {event.rebuy_addon && (
              <span className="ev-meta-item">
                Rules: {event.rebuy_addon}
              </span>
            )}
            {bountyDisplay && (
              <span className="ev-meta-item">
                Bounty: {bountyDisplay}
              </span>
            )}
            {hasStructurePdf && (
              <a
                href={structurePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ev-venue-link"
              >
                Structure PDF
              </a>
            )}
            {hasSchedulePdf && (
              <a
                href={event.schedule_pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ev-venue-link"
              >
                Schedule PDF
              </a>
            )}
          </div>
        )}

        <div className="ev-meta" style={{ marginTop: 4 }}>
          {event.is_commander_tournament && event.commander_tournament_id && (
            <>
              <Link
                href={`/hub/commander/tournament/${encodeURIComponent(String(event.commander_tournament_id))}/register?ref=pnm_events_calendar`}
                className="ev-venue-link"
                data-testid="ec-commander-prereg-link"
              >
                Pre-Register
              </Link>
              <Link
                href={`/hub/commander/tournament/${encodeURIComponent(String(event.commander_tournament_id))}/clock?ref=pnm_events_calendar`}
                className="ev-venue-link"
                data-testid="ec-commander-clock-link"
              >
                Live Clock
              </Link>
            </>
          )}
          {(event.commander_enabled || event.is_commander_tournament) && event.venue_id != null && /^\d+$/.test(String(event.venue_id)) && (
            <Link
              href={`/hub/commander/waitlist/${encodeURIComponent(String(event.venue_id))}?ref=pnm_events_calendar`}
              className="ev-venue-link"
              data-testid="ec-commander-waitlist-link"
            >
              Join Waitlist
            </Link>
          )}
          <Link
            href={`/hub/bankroll-manager?view=log-session&category=poker_mtt${event.venue_id != null && /^\d+$/.test(String(event.venue_id)) && Number(event.venue_id) > 0 ? `&venue_id=${encodeURIComponent(String(event.venue_id))}` : ''}${event.venue_name ? `&venue_name=${encodeURIComponent(String(event.venue_name).slice(0, 120))}` : ''}${event.buy_in > 0 ? `&buy_in=${encodeURIComponent(String(Math.round(event.buy_in)))}` : ''}${event.event_name ? `&description=${encodeURIComponent(String(event.event_name).slice(0, 160))}` : ''}${event.game_type ? `&game_type=${encodeURIComponent(String(event.game_type).slice(0, 40))}` : ''}`}
            className="ev-venue-link"
            data-testid="ec-log-tournament-link"
          >
            Log Tournament
          </Link>
        </div>

        {/* Tour badge row */}
        {(event.tour_code || (event.stop_name && event.source === 'tour')) && (
          <div className="ev-badges">
            {event.tour_code && (
              <span className="ev-tour-code">{event.tour_code}</span>
            )}
            {event.stop_name && event.source === 'tour' && (
              <span className="ev-stop-name">{event.stop_name}</span>
            )}
          </div>
        )}
      </div>
    </PokerNearMePanelShell>
  );
});

/* ───── Location Modal ───── */
function LocationModal({ isOpen, onClose, onSetLocation, currentLocation }) {
  const [cityInput, setCityInput] = useState('');
  const [stateInput, setStateInput] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [locError, setLocError] = useState('');
  const isMountedRef = useRef(true);
  const gpsRequestRef = useRef(0);
  const invalidateGps = () => { gpsRequestRef.current += 1; };
  const closeModal = () => {
    invalidateGps();
    setGpsLoading(false);
    onClose();
  };
  const { dialogRef, initialFocusRef } = useAccessibleDialog({
    open: isOpen,
    onClose: closeModal,
  });
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; invalidateGps(); };
  }, []);
  useEffect(() => {
    if (!isOpen) { invalidateGps(); setGpsLoading(false); }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUseGps = () => {
    const request = ++gpsRequestRef.current;
    setLocError('');
    setGpsLoading(true);
    if (!navigator.geolocation) {
      setGpsLoading(false);
      setLocError('GPS Not Available. Please Enter A City.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isMountedRef.current || request !== gpsRequestRef.current) return;
        const pt = mapPoint({ lat: pos?.coords?.latitude, lng: pos?.coords?.longitude });
        if (!pt) {
          setGpsLoading(false);
          setLocError('GPS Coordinates Invalid. Please Enter A City.');
          return;
        }
        onSetLocation({ lat: Number(pt.lat), lng: Number(pt.lng), label: 'My Location (GPS)', source: 'gps' });
        setGpsLoading(false);
        closeModal();
      },
      () => {
        if (!isMountedRef.current || request !== gpsRequestRef.current) return;
        setGpsLoading(false);
        setLocError('GPS Not Available. Please Enter A City.');
      },
      { timeout: 8000 }
    );
  };

  const handleCitySelect = (cityStr) => {
    invalidateGps();
    setGpsLoading(false);
    setLocError('');
    const coords = mapPoint(resolveCityCoords(cityStr));
    if (coords) {
      onSetLocation({ lat: Number(coords.lat), lng: Number(coords.lng), label: cityStr, source: 'city' });
      closeModal();
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    invalidateGps();
    setGpsLoading(false);
    setLocError('');
    const locationStr = stateInput ? `${cityInput}, ${stateInput}` : cityInput;
    const coords = mapPoint(resolveCityCoords(locationStr));
    if (coords) {
      onSetLocation({ lat: Number(coords.lat), lng: Number(coords.lng), label: locationStr, source: 'manual' });
      closeModal();
    } else if (stateInput) {
      onSetLocation({ lat: null, lng: null, label: stateInput, source: 'state', state: stateInput });
      closeModal();
    } else {
      setLocError('City Not Found. Try Selecting From The List Or Enter A State.');
    }
  };

  return (
    <div className="loc-overlay" onClick={closeModal}>
      <PokerNearMePanelShell
        as="section"
        className="loc-modal"
        bodyClassName="loc-modal__body"
        surfaceRef={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="loc-modal-title"
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        <div className="loc-modal-header">
          <h2 id="loc-modal-title">Change Location</h2>
          <button ref={initialFocusRef} type="button" className="loc-close sp-icon-btn" onClick={closeModal} aria-label="Close">
            <PokerNearMeConsoleIcon name="close" className="ec-control-icon" />
          </button>
        </div>

        {locError && (
          <p className="loc-error" role="alert">
            <PokerNearMeConsoleIcon name="alert" className="ec-inline-icon" />
            {locError}
          </p>
        )}

        <button type="button" className="loc-gps-btn" onClick={handleUseGps} disabled={gpsLoading}>
          <PokerNearMeConsoleIcon name="location" className="ec-control-icon" />
          {gpsLoading ? 'Getting Location...' : 'Use My GPS Location'}
        </button>

        <form className="loc-form" onSubmit={handleManualSubmit}>
          <div className="loc-inputs">
            <div className="loc-field">
              <label htmlFor="loc-city-input" className="loc-input-label">City</label>
              <input
                id="loc-city-input"
                type="text"
                placeholder="Example: Las Vegas"
                value={cityInput}
                onChange={e => setCityInput(e.target.value)}
                className="loc-input"
              />
            </div>
            <div className="loc-field loc-field--state">
              <label htmlFor="loc-state-input" className="loc-input-label">State</label>
              <select id="loc-state-input" value={stateInput} onChange={e => setStateInput(e.target.value)} className="loc-select">
                <option value="">Any</option>
                {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <button type="submit" className="loc-submit">Search This Area</button>
        </form>

        <div className="loc-popular">
          <span className="loc-popular-label">Popular Cities</span>
          <div className="loc-popular-grid">
            {POPULAR_CITIES.map(city => (
              <button type="button" key={city} className="loc-city-btn" onClick={() => handleCitySelect(city)}>
                {city}
              </button>
            ))}
          </div>
        </div>

        {currentLocation && (
          <button type="button" className="loc-clear" onClick={() => { onSetLocation(null); onClose(); }}>
            Clear Location Filter
          </button>
        )}
      </PokerNearMePanelShell>
    </div>
  );
}


export async function getServerSideProps(context) {
  // Render date-dependent controls from one server-owned calendar key aligned
  // with /api/poker/events-calendar's America/New_York default so SSR and API
  // agree during evening UTC rollover (00:00-05:00 UTC).
  const initialDateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  try {
    const protocol = process.env.NODE_ENV === 'production' ? 'https' : 'http';
    const host = context.req.headers.host || 'localhost:3000';
    // [B3 FIX] Match server-side default (week, limit=500, sort=date, compact=1) to client apiUrl so swrFallback hits immediately
    const url = `${protocol}://${host}/api/poker/events-calendar?dateRange=week&limit=500&sort=date&compact=1`;
    const data = await fetchJsonWithDeadline(url, { timeoutMs: 5_000 });
    if (data?.success) {
      context.res?.setHeader?.(
        'Cache-Control',
        'public, max-age=0, s-maxage=300, stale-while-revalidate=1800'
      );
      const compactEvents = Array.isArray(data.events)
        ? data.events.slice(0, 120).map((ev) => {
            if (!ev || typeof ev !== 'object') return ev;
            const out = {};
            for (const [k, v] of Object.entries(ev)) {
              if (v !== null && v !== undefined && v !== '') out[k] = v;
            }
            return out;
          })
        : data.events;
      return { props: { fallbackData: { ...data, events: compactEvents }, initialDateKey } };
    }
    return { props: { fallbackData: null, initialDateKey } };
  } catch (err) {
    return { props: { fallbackData: null, initialDateKey } };
  }
}

/* ───── Main Page Component ───── */
export default function EventsCalendarPage({ fallbackData, initialDateKey }) {
  const distanceUnit = useDistanceUnit();
  const router = useRouter();
  const initialDate = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(initialDateKey || '');
    if (!match) return { year: 1970, month: 0, dayIndex: 4, key: '1970-01-01' };
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return {
      year,
      month,
      dayIndex: new Date(Date.UTC(year, month, day)).getUTCDay(),
      key: initialDateKey,
    };
  }, [initialDateKey]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuConfig = useMemo(() => getMenuConfig('events'), []);
  
  // View states: 'list' | 'calendar' | 'map'
  const [viewMode, setViewMode] = useState('map');
  const [calYear, setCalYear] = useState(initialDate.year);
  const [calMonth, setCalMonth] = useState(initialDate.month);
  const [todayKey, setTodayKey] = useState(initialDate.key);
  const [todayDayIndex, setTodayDayIndex] = useState(initialDate.dayIndex);
  const [selectedCalDate, setSelectedCalDate] = useState(null);
  const [showLocationModal, setShowLocationModal] = useState(false);

  // Filters — always visible horizontally
  const [dateRange, setDateRange] = useState('week');
  const [buyInTier, setBuyInTier] = useState('all');
  const [minGuaranteed, setMinGuaranteed] = useState('');
  const [gameType, setGameType] = useState('all');
  const [eventType, setEventType] = useState('all');
  const [sortBy, setSortBy] = useState('date');
  const [searchQuery, setSearchQuery] = useState('');
  const [distance, setDistance] = useState('50');
  const [dayOfWeek, setDayOfWeek] = useState('');
  const [mapBounds, setMapBounds] = useState(null);

  // Location
  const [userLocation, setUserLocation] = useState(null);
  const locationRequestRef = useRef(0);

  // Pagination
  const [visibleCount, setVisibleCount] = useState(50);
  // After hydration, move the marker to the visitor's local calendar day. The
  // first client render remains byte-for-byte aligned with SSR.
  useEffect(() => {
    const localDateKey = getTodayKey();
    const localNow = new Date();
    setTodayKey(localDateKey);
    setTodayDayIndex(localNow.getDay());
    if (localDateKey.slice(0, 7) !== initialDate.key.slice(0, 7)) {
      setCalYear(localNow.getFullYear());
      setCalMonth(localNow.getMonth());
    }
  }, [initialDate.key]);

  // Try GPS on mount and restore previous location from PNM
  useEffect(() => {
    let isMounted = true;
    const request = ++locationRequestRef.current;
    
    // Attempt to restore location from localStorage (poker-near-me shared state)
    const saved = savedDiscovery() && (manualOnly() ? JSON.stringify(manualArea()) : localStorage.getItem('sp-user-gps'));
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const savedPoint = parsed
          ? mapPoint({
              lat: parsed.coordinates ? parsed.coordinates.lat : parsed.lat,
              lng: parsed.coordinates ? parsed.coordinates.lng : parsed.lng,
            })
          : null;
        if (savedPoint) {
          setUserLocation({
            lat: Number(savedPoint.lat),
            lng: Number(savedPoint.lng),
            label: parsed.location || parsed.label || 'My Location'
          });
          setDistance(String(savedDiscovery()?.radius || parsed.radius || parsed.distance || 50));
          return;
        }
      } catch (error) {
        const storageError = error instanceof Error ? error.message : String(error);
        console.warn('[EventsCalendar] Failed to parse saved location:', storageError);
      }
    }
    if (!manualOnly() && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!isMounted || request !== locationRequestRef.current) return;
          const gpsPoint = mapPoint({ lat: pos?.coords?.latitude, lng: pos?.coords?.longitude });
          if (!gpsPoint) return;
          setUserLocation({
            lat: Number(gpsPoint.lat),
            lng: Number(gpsPoint.lng),
            label: 'My Location',
            source: 'gps',
          });
        },
        () => { /* GPS not available, no problem */ },
        { timeout: 5000 }
      );
    }
    return () => { isMounted = false; locationRequestRef.current += 1; };
  }, []);

  // Deferred search for 120hz unblocked input
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Build API URL from filters
  // When in calendar view, load events for the viewed calendar month
  const apiUrl = useMemo(() => {
    const params = new URLSearchParams();

    if (viewMode === 'calendar') {
      // Load data for the viewed calendar month
      const monthStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
      params.set('calMonth', monthStr);
    } else {
      params.set('dateRange', dateRange);
    }

    params.set('limit', '500');
    if (eventType !== 'all') params.set('eventType', eventType);
    if (gameType !== 'all') params.set('gameType', gameType);
    if (minGuaranteed) params.set('minGuaranteed', minGuaranteed);
    if (sortBy) params.set('sort', sortBy);
    params.set('compact', '1');
    if (deferredSearchQuery) params.set('search', deferredSearchQuery);

    const buyInConfig = BUY_IN_TIERS.find(t => t.key === buyInTier);
    if (buyInConfig?.min != null) params.set('minBuyin', buyInConfig.min);
    if (buyInConfig?.max != null) params.set('maxBuyin', buyInConfig.max);

    if (mapBounds) {
      params.set('north', String(mapBounds.north));
      params.set('south', String(mapBounds.south));
      params.set('east', String(mapBounds.east));
      params.set('west', String(mapBounds.west));
    } else {
      const geoPoint = mapPoint(userLocation);
      if (geoPoint) {
        params.set('lat', String(Number(geoPoint.lat)));
        params.set('lng', String(Number(geoPoint.lng)));
        if (distance && distance !== 'any') params.set('radius', distance);
      }
      if (userLocation?.state) {
        params.set('state', userLocation.state);
      }
    }

    return `/api/poker/events-calendar?${params.toString()}`;
  }, [dateRange, buyInTier, minGuaranteed, gameType, eventType, sortBy, deferredSearchQuery, userLocation, distance, viewMode, calYear, calMonth, mapBounds]);

  const initSsrUrl = useMemo(
    () => `/api/poker/events-calendar?dateRange=week&limit=500&sort=date&compact=1`,
    []
  );
  const swrFallback = useMemo(
    () => (fallbackData ? { [initSsrUrl]: fallbackData } : {}),
    [fallbackData, initSsrUrl]
  );

  const [offlineFallbackData, setOfflineFallbackData] = useState(null);
  const [offlineFallbackMeta, setOfflineFallbackMeta] = useState(null);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  useEffect(() => { setHasHydrated(true); }, []);

  // Desktop power-user keyboard shortcuts: '/' focuses search, m/l/c switches Map/List/Calendar
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || showLocationModal || menuOpen) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable || e.target?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
      if (e.key === '/') {
        const input = document.getElementById('ec-search-input');
        if (input) { e.preventDefault(); input.focus(); }
      } else if (e.key === 'm' || e.key === 'M') {
        setViewMode('map');
      } else if (e.key === 'l' || e.key === 'L') {
        setViewMode('list');
      } else if (e.key === 'c' || e.key === 'C') {
        setViewMode('calendar');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLocationModal, menuOpen]);

  // Hydrate shareable filter query parameters on initial route readiness.
  // Using React state (not a ref) guarantees the sync effect below runs
  // ONLY after hydrated filter state commits, preventing mount clobber.
  useEffect(() => {
    if (urlHydrated || !router?.isReady) return;
    const q = router.query || {};
    if (typeof q.dateRange === 'string' && DATE_RANGES.some((r) => r.key === q.dateRange)) setDateRange(q.dateRange);
    if (typeof q.eventType === 'string' && EVENT_TYPES.some((t) => t.key === q.eventType)) setEventType(q.eventType);
    if (typeof q.gameType === 'string' && q.gameType) setGameType(q.gameType);
    else if (typeof q.game === 'string' && q.game) setGameType(q.game);
    if (typeof q.buyInTier === 'string' && BUY_IN_TIERS.some((b) => b.key === q.buyInTier)) setBuyInTier(q.buyInTier);
    else if (typeof q.maxBuyin === 'string' && /^\d+$/.test(q.maxBuyin)) {
      const mb = Number(q.maxBuyin);
      const matchedTier = BUY_IN_TIERS.find((b) => b.max != null && mb <= b.max);
      if (matchedTier) setBuyInTier(matchedTier.key);
    }
    if (typeof q.state === 'string' && /^[a-z]{2}$/i.test(q.state.trim())) {
      const abbr = q.state.trim().toUpperCase();
      setUserLocation({ lat: null, lng: null, label: abbr, source: 'state', state: abbr });
    }
    if (typeof q.day === 'string' && q.day.trim()) {
      const cleanDay = q.day.trim();
      if (cleanDay.toLowerCase() === 'weekend' || ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].includes(cleanDay)) {
        setDayOfWeek(cleanDay.toLowerCase() === 'weekend' ? 'weekend' : cleanDay);
      }
    }
    if (typeof q.minGuaranteed === 'string' && /^\d+$/.test(q.minGuaranteed)) setMinGuaranteed(q.minGuaranteed);
    if (typeof q.sort === 'string' && q.sort) setSortBy(q.sort);
    if (typeof q.view === 'string' && ['map', 'list', 'calendar'].includes(q.view)) setViewMode(q.view);
    if (typeof q.q === 'string' && q.q.trim()) {
      setSearchInput(q.q.trim());
      setSearchQuery(q.q.trim());
    }
    setUrlHydrated(true);
  }, [urlHydrated, router?.isReady, router?.query]);

  // Keep active non-default filters shareable in the URL bar without clobbering unknown params
  useEffect(() => {
    if (!urlHydrated || !router?.isReady || typeof router?.replace !== 'function') return;
    const OWNED_KEYS = ['dateRange', 'eventType', 'gameType', 'buyInTier', 'minGuaranteed', 'sort', 'q', 'day', 'view', 'state'];
    const currentQuery = router.query || {};
    const nextQuery = {};
    Object.keys(currentQuery).forEach((k) => {
      if (!OWNED_KEYS.includes(k)) nextQuery[k] = currentQuery[k];
    });
    if (dateRange && dateRange !== 'week') nextQuery.dateRange = dateRange;
    if (eventType && eventType !== 'all') nextQuery.eventType = eventType;
    if (gameType && gameType !== 'all') nextQuery.gameType = gameType;
    if (buyInTier && buyInTier !== 'all') nextQuery.buyInTier = buyInTier;
    if (minGuaranteed) nextQuery.minGuaranteed = minGuaranteed;
    if (sortBy && sortBy !== 'date') nextQuery.sort = sortBy;
    if (deferredSearchQuery) nextQuery.q = deferredSearchQuery;
    if (dayOfWeek && dayOfWeek !== 'all') nextQuery.day = dayOfWeek;
    if (viewMode && viewMode !== 'map') nextQuery.view = viewMode;
    if (userLocation?.state) nextQuery.state = userLocation.state;
    const changed = OWNED_KEYS.some((k) => String(currentQuery[k] ?? '') !== String(nextQuery[k] ?? ''));
    if (changed) {
      router.replace({ pathname: '/hub/events-calendar', query: nextQuery }, undefined, { shallow: true }).catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlHydrated, dateRange, eventType, gameType, buyInTier, minGuaranteed, sortBy, deferredSearchQuery, dayOfWeek, viewMode, userLocation?.state]);

  const { data: apiData, error, isLoading: swrLoading, mutate } = useSWR(
    apiUrl,
    fetchCalendarData,
    { fallback: swrFallback, revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  // Offline cache write + read fallback for travel / poor-signal poker rooms
  useEffect(() => {
    if (apiData?.success && Array.isArray(apiData.events) && apiData.events.length > 0) {
      if (offlineFallbackData) {
        setOfflineFallbackData(null);
        setOfflineFallbackMeta(null);
      }
      try {
        localStorage.setItem('pnm_offline_v1:events_calendar', JSON.stringify({
          cachedAt: Date.now(),
          data: { ...apiData, events: apiData.events.slice(0, 120) },
        }));
      } catch { /* ignore quota */ }
    } else if (error && !apiData) {
      try {
        const raw = localStorage.getItem('pnm_offline_v1:events_calendar');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.data?.events) {
            setOfflineFallbackData(parsed.data);
            setOfflineFallbackMeta({ cachedAt: parsed.cachedAt || Date.now() });
          }
        }
      } catch { /* ignore */ }
    }
  }, [apiData, error]);

  const selectedDateUrl = useMemo(() => {
    if (viewMode !== 'calendar' || !selectedCalDate) return null;
    const url = new URL(apiUrl, 'https://smarter.poker');
    url.searchParams.delete('calMonth');
    url.searchParams.set('date', selectedCalDate);
    url.searchParams.set('limit', '10000');
    return `${url.pathname}?${url.searchParams.toString()}`;
  }, [apiUrl, selectedCalDate, viewMode]);

  const {
    data: selectedDateData,
    error: selectedDateError,
    isLoading: selectedDateLoading,
  } = useSWR(selectedDateUrl, fetchCalendarData, {
    revalidateOnFocus: false,
    dedupingInterval: 30000,
  });

  const rtMutateTimerRef = useRef(null);
  useEffect(() => () => { if (rtMutateTimerRef.current) clearTimeout(rtMutateTimerRef.current); }, []);
  useVenueRealtime((payload) => {
    // Drop irrelevant payloads from other tables the master hook listens to
    if (payload && payload.table === 'poker_venues') return;
    if (rtMutateTimerRef.current) clearTimeout(rtMutateTimerRef.current);
    rtMutateTimerRef.current = setTimeout(() => {
      mutate();
    }, 500 + Math.random() * 2000); 
  });

  // During SSR and the first client hydration render, align strictly with
  // getServerSideProps `fallbackData` so warm `sp_swr_cache_v1` entries from
  // a prior visit (full 500-event payload vs SSR's 120-event compact slice)
  // never diverge from server HTML and trigger React #425/#418/#423 errors.
  const loading = !hasHydrated ? !fallbackData : swrLoading;
  const effectiveData = !hasHydrated ? fallbackData : (apiData || offlineFallbackData);
  const events = effectiveData?.events || [];
  const totalCount = effectiveData?.total || 0;
  const dateCounts = effectiveData?.dateCounts || {};
  const stats = effectiveData?.stats || {};
  const useSmartAgg = effectiveData?.useSmartAgg || false;

  // Reset visible count when filters change
  useEffect(() => { setVisibleCount(50); }, [apiUrl]);

  // Count active filters (excluding defaults)
  const activeFilterCount = [
    dateRange !== 'week',
    buyInTier !== 'all',
    !!minGuaranteed,
    gameType !== 'all',
    eventType !== 'all',
    distance !== '50',
    !!dayOfWeek,
    !!userLocation,
  ].filter(Boolean).length;

  // Group events by date for list view
  const dateGroups = useMemo(() => {
    const groups = {};
    const order = [];
    
    // Apply local day of week filter (empty string = show all, 'weekend' = Fri-Sun)
    const matchesDayFilter = (eventDate) => {
      if (!dayOfWeek) return true;
      if (!eventDate) return false;
      const d = new Date(eventDate + 'T12:00:00Z');
      const dayName = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
      if (dayOfWeek === 'weekend') {
        return dayName === 'friday' || dayName === 'saturday' || dayName === 'sunday';
      }
      return dayName === dayOfWeek.toLowerCase();
    };
    const filteredEvents = !dayOfWeek
      ? events
      : events.filter(e => matchesDayFilter(e.event_date));
        
    const visible = filteredEvents.slice(0, visibleCount);
    for (const evt of visible) {
      const dk = evt.event_date || 'undated';
      if (!groups[dk]) {
        groups[dk] = [];
        order.push(dk);
      }
      groups[dk].push(evt);
    }
    return { groups, order, totalFiltered: filteredEvents.length };
  }, [events, dayOfWeek, visibleCount]);

  useEffect(() => {
    setVisibleCount(50);
  }, [dayOfWeek, eventType, gameType, searchQuery]);

  // Calendar grid data (respects active dayOfWeek / weekend filter)
  const calendarCells = useMemo(() => {
    const daysInMonth = getDaysInMonth(calYear, calMonth);
    const firstDay = getFirstDayOfMonth(calYear, calMonth);
    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, key: `empty-${i}` });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      let matchesDay = true;
      if (dayOfWeek) {
        const dt = new Date(dateKey + 'T12:00:00Z');
        const dayName = dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
        matchesDay = dayOfWeek === 'weekend'
          ? (dayName === 'friday' || dayName === 'saturday' || dayName === 'sunday')
          : dayName === dayOfWeek.toLowerCase();
      }
      cells.push({ day: d, dateKey, count: matchesDay ? (dateCounts[dateKey] || 0) : 0, isToday: dateKey === todayKey, key: dateKey });
    }
    return cells;
  }, [calYear, calMonth, dateCounts, todayKey, dayOfWeek]);

  const selectedCalEvents = useMemo(() => {
    if (!selectedCalDate) return [];
    return (selectedDateData?.events || []).filter(e => {
      if (e.event_date !== selectedCalDate) return false;
      if (dayOfWeek) {
        const d = new Date(e.event_date + 'T12:00:00Z');
        const dayName = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
        if (dayOfWeek === 'weekend') {
          if (dayName !== 'friday' && dayName !== 'saturday' && dayName !== 'sunday') return false;
        } else if (dayName !== dayOfWeek.toLowerCase()) {
          return false;
        }
      }
      return true;
    });
  }, [selectedDateData, selectedCalDate, dayOfWeek]);
  const selectedCalTotal = dayOfWeek ? selectedCalEvents.length : (selectedDateData?.total ?? selectedCalEvents.length);

  // Aggregate events by venue for Map View (respecting dayOfWeek filter + direct detailUrl)
  const mapEvents = useMemo(() => {
    return aggregateEventsCalendarVenues(events, dayOfWeek).map((venue) => {
      const detailUrl = venue.detailUrl;
      return {
        ...venue,
        detailUrl,
      };
    });
  }, [events, dayOfWeek]);

  const clearFilters = () => {
    locationRequestRef.current += 1;
    setDateRange('week');
    setBuyInTier('all');
    setMinGuaranteed('');
    setGameType('all');
    setEventType('all');
    setSortBy('date');
    setSearchQuery('');
    setSearchInput('');
    setDistance(String(manualOnly() && savedDiscovery()?.radius || 50));
    setDayOfWeek('');
    setUserLocation(null);
  };

  const origin = useOriginPicker(userLocation, point => {
    setUserLocation(point);
    setDistance(String(point.radius));
  });
  const handleLocationChange = (loc) => {
    locationRequestRef.current += 1;
    setUserLocation(loc);
    if (mapPoint(loc)) setDistance('50');
  };

  // Month navigation
  const goToPrevMonth = () => {
    setSelectedCalDate(null);
    if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); } else setCalMonth(calMonth - 1);
  };
  const goToNextMonth = () => {
    setSelectedCalDate(null);
    if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); } else setCalMonth(calMonth + 1);
  };
  const goToToday = () => {
    const t = new Date();
    setCalYear(t.getFullYear());
    setCalMonth(t.getMonth());
    setSelectedCalDate(todayKey);
  };

  // Search debounce
  const searchTimeoutRef = useRef(null);
  const [searchInput, setSearchInput] = useState('');
  useEffect(() => { return () => { if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current); }; }, []);
  const handleSearchInput = (val) => {
    setSearchInput(val);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => setSearchQuery(val), 400);
  };

  const ssrEventsJsonLd = useMemo(() => {
    const ssrList = Array.isArray(fallbackData?.events) ? fallbackData.events.slice(0, 25) : [];
    if (ssrList.length === 0) return EVENTS_SCHEMA;
    const itemListNode = {
      '@type': 'ItemList',
      name: 'Upcoming Live Poker Events',
      numberOfItems: ssrList.length,
      itemListElement: ssrList
        .filter((ev) => ev?.event_name || ev?.tournament_name || ev?.series_name)
        .map((ev, idx) => {
          const eventUrl = ev.venue_id
            ? `https://smarter.poker/hub/venues/${encodeURIComponent(String(ev.venue_id))}`
            : 'https://smarter.poker/hub/events-calendar';
          return {
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'SportsEvent',
              name: ev.event_name || ev.tournament_name || ev.series_name,
              url: eventUrl,
              eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
              eventStatus: 'https://schema.org/EventScheduled',
              ...(ev.event_date || ev.start_date ? { startDate: ev.event_date || ev.start_date } : {}),
              ...(ev.venue_name ? {
                location: {
                  '@type': 'Place',
                  name: ev.venue_name,
                  ...((ev.city || ev.state) ? { address: { '@type': 'PostalAddress', ...(ev.city ? { addressLocality: ev.city } : {}), ...(ev.state ? { addressRegion: ev.state } : {}), addressCountry: 'US' } } : {}),
                },
                organizer: { '@type': 'Organization', name: ev.venue_name, url: eventUrl },
              } : {}),
              ...(Number(ev.buy_in) >= 0 && ev.buy_in != null ? {
                offers: {
                  '@type': 'Offer',
                  price: Number(ev.buy_in),
                  priceCurrency: 'USD',
                  availability: 'https://schema.org/InStock',
                  url: eventUrl,
                },
              } : {}),
            },
          };
        }),
    };
    const baseGraph = Array.isArray(EVENTS_SCHEMA?.['@graph']) ? EVENTS_SCHEMA['@graph'] : [EVENTS_SCHEMA];
    return { '@context': 'https://schema.org', '@graph': [...baseGraph, itemListNode] };
  }, [fallbackData?.events]);

  return (
    <>
      <SEOHead
        title="Poker Events Calendar - Find Any Tournament"
        description="Search Live Poker Tournaments By Date, Location, Buy-In, And Game Type On Smarter.Poker. Daily Events, Series, Tour Stops, And Home Games In One Calendar."
        canonical="/hub/events-calendar"
        markdownUrl="https://smarter.poker/hub/events-calendar.md"
        ogImage="https://smarter.poker/api/og/tool-card?tool=pnm&title=Live%20Poker%20Events%20Calendar&statLabel=EVENTS&statValue=DAILY%20%2B%20SERIES"
        jsonLd={ssrEventsJsonLd}
      />
      <SkipToMainLink targetId="main-content" />
      <UniversalHeader pageDepth={1} onMenuClick={() => setMenuOpen(true)} onBackClick={() => {
        router.back();
      }} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        direction="right"
        theme="dark"
        menuItems={menuConfig.menuItems}
        bottomLinks={menuConfig.bottomLinks}
      />

      <main id="main-content" className="ec-page" data-pnm-secondary-foundation="interaction-v1">
        <div className="ec-space-bg" />
        <div className="ec-space-overlay" />

        {/* ── Page Header (#SMARTERDESIGN image header, Dan 2026-11-27) ── */}
        <div className="smarterdesign pnm-sd-top">
          <PnmImageHeader route="events-calendar" />
        </div>
        <header className="ec-map-page-header"><div className="ec-map-page-header__body">
          <div className="ec-hero-copy">
          <p className="ec-subtitle">
            {loading ? 'Loading...' : `${totalCount.toLocaleString()} Tournaments Found`}
            {stats.sources && !loading && (
              <span className="ec-source-counts">
                &middot; {[
                  stats.sources.daily > 0 && `${stats.sources.daily.toLocaleString()} Daily`,
                  stats.sources.series > 0 && `${stats.sources.series.toLocaleString()} Series`,
                  stats.sources.tour > 0 && `${stats.sources.tour.toLocaleString()} Tour`,
                  stats.sources.home_game > 0 && `${stats.sources.home_game.toLocaleString()} Home Game`
                ].filter(Boolean).join(' · ')}
              </span>
            )}
            {useSmartAgg && !loading && (
              <span className="ec-smart-agg-note">&middot; Recurring Events Showing Next Occurrence</span>
            )}
          </p>
          </div>
          <div className="ec-hero-search">
            <form className="ec-search-wrap" role="search" onSubmit={(e) => { e.preventDefault(); setSearchQuery(searchInput); }}>
              <PokerNearMeConsoleIcon name="search" className="ec-search-icon" />
              <label htmlFor="ec-search-input" className="ec-sr-only">Search Tournaments</label>
              <input
                type="text"
                placeholder="Search"
                value={searchInput}
                onChange={e => handleSearchInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchInput)) { e.preventDefault(); e.stopPropagation(); handleSearchInput(''); } }}
                className="ec-search-input"
                id="ec-search-input"
              />
              {searchInput && (
                <button type="button" className="ec-search-clear" aria-label="Clear Search" onClick={() => { setSearchInput(''); setSearchQuery(''); }}>
                  <PokerNearMeConsoleIcon name="close" className="ec-control-icon" />
                </button>
              )}
            </form>
          </div>
        </div></header>
        
        <div className="ec-map-view-controls" aria-label="Events Display">
          {['map', 'list', 'calendar'].map((mode) => (
            <button key={mode} type="button" aria-pressed={viewMode === mode} onClick={() => setViewMode(mode)}>{mode === 'map' ? 'Map' : mode === 'list' ? 'List' : 'Calendar'}</button>
          ))}
        </div>
        <span className="sr-only" role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap' }}>
          {loading ? 'Loading Poker Events' : `${(dayOfWeek ? dateGroups.totalFiltered : totalCount).toLocaleString()} Poker Events Found`}
        </span>
        {origin.manual && <button type="button" className="pnm-console-cta" onClick={origin.open}>
          {userLocation ? 'Change Area' : 'Enter ZIP Or Drop A Pin'}
        </button>}
        <details className="ec-map-filter-disclosure">
          <summary>Filters And Location{activeFilterCount > 0 ? ' (' + activeFilterCount + ')' : ''}</summary>
        {/* ── Location Active Strip — always at top, just below Global Header ── */}
        <PokerNearMePanelShell as="section" className="ec-location-strip" bodyClassName="ec-location-strip__body" aria-label="Location Filter">
          {userLocation ? (
            <div className="pnm-location-pill">
              <PokerNearMeConsoleIcon name="location" className="ec-control-icon" />
              {origin.manual ? <button type="button" onClick={origin.open}>Change Area</button> : <span className="pnm-location-label">Location Active</span>}
              {userLocation.label && userLocation.label !== 'My Location' && (
                <span className="pnm-location-city">{userLocation.label}</span>
              )}
              <button
                type="button"
                className="pnm-location-clear"
                onClick={() => { handleLocationChange(null); }}
                aria-label="Clear Location"
              ><PokerNearMeConsoleIcon name="close" className="ec-control-icon" /></button>
            </div>
          ) : (
            <button
              type="button"
              className="ec-gps-btn"
              onClick={() => { locationRequestRef.current += 1; if (manualOnly()) origin.open(); else setShowLocationModal(true); }}
              id="ec-location-btn"
            >
              <PokerNearMeConsoleIcon name="location" className="ec-control-icon" />
              {origin.manual ? 'Enter ZIP Or Drop A Pin' : 'Set Location'}
            </button>
          )}
        </PokerNearMePanelShell>

        {/* Day of Week Tabs — centered */}
        <PokerNearMePanelShell as="section" className="ec-day-selector" bodyClassName="ec-day-selector__body" aria-label="Day Of Week">
          <div className="ec-day-tabs-row">
            <div className="ec-day-tabs">
              {(() => {
                // [B2 FIX] Compute today index once for all 7 tabs instead of 7× per render
                const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
                const todayIdx = todayDayIndex;
                return [
                  <button
                    type="button"
                    key="weekend"
                    data-testid="calendar-weekend-filter-btn"
                    className={`ec-day-tab${dayOfWeek === 'weekend' ? ' active' : ''}`}
                    onClick={() => setDayOfWeek(dayOfWeek === 'weekend' ? '' : 'weekend')}
                    aria-pressed={dayOfWeek === 'weekend'}
                  >
                    Weekend (Fri-Sun)
                  </button>,
                  ...DAYS.map(day => {
                  const dayIdx = DAYS.indexOf(day);
                  let daysAhead = dayIdx - todayIdx;
                  if (daysAhead < 0) daysAhead += 7;
                  const isToday = daysAhead === 0;
                  const isActive = dayOfWeek === day;
                  return (
                    <button
                      type="button"
                      key={day}
                      className={`ec-day-tab${isActive ? ' active' : ''}${isToday ? ' today' : ''}`}
                      onClick={() => setDayOfWeek(isActive ? '' : day)}
                      aria-pressed={isActive}
                    >
                      {isToday && <PokerNearMeConsoleIcon name="live-games" className="ec-day-today-icon" />}
                      <span className="ec-day-short">{day.substring(0, 3)}</span>
                      <span className="ec-day-full">{day}</span>
                    </button>
                  );
                }),
                ];
              })()}
            </div>
          </div>
        </PokerNearMePanelShell>

        {/* ── Always-Visible Filter Bar (centered, Poker Near Me style) ── */}
        <PokerNearMePanelShell as="section" className="ec-filter-bar" bodyClassName="ec-filter-bar__body" aria-label="Tournament Filters">

          {/* Event Type — Show All / Daily / Series / Tour */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-event-type">Event Type</label>
            <select
              className="ec-filter-select"
              value={eventType}
              onChange={e => setEventType(e.target.value)}
              id="ec-event-type"
            >
              {EVENT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>

          {/* Date Range */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-date-range">Date Range</label>
            <select
              className="ec-filter-select"
              value={dateRange}
              onChange={e => setDateRange(e.target.value)}
              disabled={viewMode === 'calendar'}
              id="ec-date-range"
            >
              {DATE_RANGES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </div>

          {/* Buy-In */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-buyin">Buy-In</label>
            <select
              className="ec-filter-select"
              value={buyInTier}
              onChange={e => setBuyInTier(e.target.value)}
              id="ec-buyin"
            >
              {BUY_IN_TIERS.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>

          {/* Guaranteed Prize Pool */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-min-gtd">Guarantee</label>
            <select
              className="ec-filter-select"
              value={minGuaranteed}
              onChange={e => setMinGuaranteed(e.target.value)}
              id="ec-min-gtd"
            >
              <option value="">Any Guarantee</option>
              <option value="1">Guaranteed Only</option>
              <option value="5000">$5K+ GTD</option>
              <option value="25000">$25K+ GTD</option>
              <option value="100000">$100K+ GTD</option>
              <option value="500000">$500K+ GTD</option>
            </select>
          </div>

          {/* Game Type */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-game-type">Game</label>
            <select
              className="ec-filter-select"
              value={gameType}
              onChange={e => setGameType(e.target.value)}
              id="ec-game-type"
            >
              {GAME_TYPES.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
            </select>
          </div>

          {/* Distance (only when geographic coordinates are set) */}
          {mapPoint(userLocation) && (
            <div className="ec-filter-group">
              <label className="ec-filter-label" htmlFor="ec-distance">Distance</label>
              <select
                className="ec-filter-select"
                value={distance}
                onChange={e => { origin.rememberRadius(e.target.value); setDistance(e.target.value); }}
                id="ec-distance"
              >
                {DISTANCE_OPTIONS.filter(d => !origin.manual || Number(d.key) <= 150).map(d => <option key={d.key} value={d.key}>{d.key === 'any' ? d.label : (formatRadiusOption(Number(d.key), distanceUnit) || d.label)}</option>)}
              </select>
            </div>
          )}

          {/* Sort By */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-sort-by">Sort By</label>
            <select
              className="ec-filter-select"
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
              id="ec-sort-by"
            >
              {SORT_OPTIONS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>

          {/* View Mode */}
          <div className="ec-filter-group">
            <label className="ec-filter-label" htmlFor="ec-view-mode">View Mode</label>
            <select
              className="ec-filter-select"
              value={viewMode}
              onChange={e => setViewMode(e.target.value)}
              id="ec-view-mode"
            >
              <option value="list">List View</option>
              <option value="calendar">Calendar View</option>
              <option value="map">Map View</option>
            </select>
          </div>

          <div className="ec-filter-group">
            <label className="ec-filter-label">&nbsp;</label>
            <PrintScheduleButton label="Print Schedule" />
          </div>

          {/* Clear all (only if active filters) */}
          {activeFilterCount > 0 && (
            <div className="ec-filter-group ec-filter-group--clear">
              <label className="ec-filter-label">&nbsp;</label>
              <button type="button" className="ec-clear-btn" onClick={clearFilters}>
                Clear ({activeFilterCount})
              </button>
            </div>
          )}
        </PokerNearMePanelShell>

        </details>

        {/* ── Content ── */}
        <div className="ec-content">
          {!apiData && offlineFallbackData && (
            <VenueOfflineBanner
              cachedAt={offlineFallbackMeta?.cachedAt}
              entityLabel="Events Calendar"
              onRetry={() => mutate()}
            />
          )}

          {loading && !offlineFallbackData && (
            <PokerNearMePanelShell as="section" className="ec-loading" bodyClassName="ec-state__body" role="status" aria-live="polite" aria-busy="true">
              <PokerNearMeConsoleIcon name="calendar" className="ec-state-icon" />
              <p>Finding Tournaments...</p>
            </PokerNearMePanelShell>
          )}

          {error && !loading && !offlineFallbackData && (
            <PokerNearMePanelShell as="section" className="ec-error" bodyClassName="ec-state__body" role="alert">
              <PokerNearMeConsoleIcon name="alert" className="ec-state-icon" />
              <p>Failed To Load Events</p>
              <p className="ec-error-detail">{error?.message || 'Unknown Error'}</p>
              <button type="button" className="ec-empty-btn" onClick={() => mutate()}>Retry</button>
            </PokerNearMePanelShell>
          )}

          {/* ── MAP VIEW ── */}
          {(!loading || Boolean(offlineFallbackData)) && (!error || Boolean(offlineFallbackData)) && viewMode === 'map' && (
            <div className="ec-map-view">
              {mapBounds && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
                  <button
                    type="button"
                    data-testid="ec-clear-map-bounds-btn"
                    onClick={() => setMapBounds(null)}
                    style={{ minHeight: '44px', padding: '0 14px', borderRadius: '8px', border: '1px solid rgba(56, 189, 248, 0.45)', background: 'rgba(15, 23, 42, 0.9)', color: '#e0f2fe', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Clear Map Area Filter
                  </button>
                </div>
              )}
              <VenueMap 
                venues={mapEvents}
                userLocation={userLocation}
                fullHeight={true}
                hideLegend={false}
                uniformColor="#ffffff"
                mapEyebrow="Tournament Calendar Map"
                mapTitle={mapPoint(userLocation) && distance && distance !== 'any'
                  ? `Events Within ${distance} Mi` : 'Tournament Locations'}
                mapDetail={`${mapEvents.length} Scheduled Locations · Select A Marker For Event Details`}
                onSearchBounds={(b) => {
                  if (
                    b &&
                    Number.isFinite(Number(b.north)) &&
                    Number.isFinite(Number(b.south)) &&
                    Number.isFinite(Number(b.east)) &&
                    Number.isFinite(Number(b.west))
                  ) {
                    setMapBounds({
                      north: Number(b.north),
                      south: Number(b.south),
                      east: Number(b.east),
                      west: Number(b.west),
                    });
                  }
                }}
              />
            </div>
          )}

          {/* ── LIST VIEW ── */}
          {(!loading || Boolean(offlineFallbackData)) && (!error || Boolean(offlineFallbackData)) && viewMode === 'list' && (
            <div className="ec-list">
              {dateGroups.order.length === 0 ? (
                <PokerNearMePanelShell as="section" className="ec-empty" bodyClassName="ec-state__body">
                  <PokerNearMeConsoleIcon name="calendar" className="ec-state-icon" />
                  <p className="ec-empty-title">No Tournaments Found</p>
                  <p className="ec-empty-sub">Try Adjusting Your Filters Or Expanding Your Search Area.</p>
                  <button type="button" className="ec-empty-btn" onClick={clearFilters}>Clear All Filters</button>
                </PokerNearMePanelShell>
              ) : (
                <>
                  {dateGroups.order.map(dk => (
                    <div key={dk} className="ec-date-group">
                      <div className={`ec-date-header ${dk === todayKey ? 'today' : ''}`}>
                        <span className="ec-date-label">
                          {dk === todayKey ? 'Today' : dk === 'undated' ? 'Date TBD' : formatDate(dk)}
                        </span>
                        <span className="ec-date-count">{dateGroups.groups[dk].length}</span>
                      </div>
                      {dateGroups.groups[dk].map((evt, idx) => {
                        const uniqueKey = `${dk}-${evt.source}-${evt.venue_id || evt.series_id || evt.tour_event_id || 'base'}-${idx}`;
                        return (
                          <LazyRender key={uniqueKey}>
                            <EventCard event={evt} todayKey={todayKey} />
                          </LazyRender>
                        );
                      })}
                    </div>
                  ))}

                  {visibleCount < dateGroups.totalFiltered && (
                    <button type="button" className="ec-load-more" onClick={() => setVisibleCount(v => v + 100)}>
                      Show More ({dateGroups.totalFiltered - visibleCount} Remaining)
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── CALENDAR VIEW ── */}
          {(!loading || Boolean(offlineFallbackData)) && (!error || Boolean(offlineFallbackData)) && viewMode === 'calendar' && (
            <PokerNearMePanelShell as="section" className="ec-calendar" bodyClassName="ec-calendar__body">
              <div className="ec-month-nav">
                <button type="button" className="ec-nav-btn" onClick={goToPrevMonth} aria-label="Previous Month"><PokerNearMeConsoleIcon name="back" className="ec-control-icon" /><span>Previous</span></button>
                <h2 className="ec-month-label">{MONTH_NAMES[calMonth]} {calYear}</h2>
                <button type="button" className="ec-nav-btn" onClick={goToNextMonth} aria-label="Next Month"><span>Next</span><PokerNearMeConsoleIcon name="directions" className="ec-control-icon" /></button>
                <button type="button" className="ec-today-btn" onClick={goToToday} aria-label="Jump To Today">Today</button>
              </div>

              <div role="grid" aria-label={`${MONTH_NAMES[calMonth]} ${calYear} Calendar`}>
                <div className="ec-grid-header" role="row">
                  {DAYS_SHORT.map(d => <div key={d} className="ec-day-hdr" role="columnheader">{d}</div>)}
                </div>

                <div
                  className="ec-grid"
                  onKeyDown={(e) => {
                    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 7 : e.key === 'ArrowUp' ? -7 : 0;
                    if (!step) return;
                    const buttons = Array.from(e.currentTarget.querySelectorAll('button.ec-cell.has-day'));
                    const idx = buttons.indexOf(document.activeElement);
                    if (idx === -1) return;
                    const target = buttons[idx + step];
                    if (target) {
                      e.preventDefault();
                      target.focus();
                    }
                  }}
                >
                  {Array.from({ length: Math.ceil(calendarCells.length / 7) }).map((_, weekIdx) => (
                    <div key={`week-${weekIdx}`} role="row" style={{ display: 'contents' }}>
                      {calendarCells.slice(weekIdx * 7, weekIdx * 7 + 7).map(cell => (
                        <div key={cell.key} role="gridcell" style={{ display: 'contents' }}>
                          {cell.day ? (
                            <button
                              type="button"
                              className={`ec-cell has-day ${cell.isToday ? 'today' : ''} ${cell.dateKey === selectedCalDate ? 'selected' : ''}`}
                              onClick={() => setSelectedCalDate(cell.dateKey === selectedCalDate ? null : cell.dateKey)}
                              aria-pressed={cell.dateKey === selectedCalDate}
                              aria-label={`${MONTH_NAMES[calMonth]} ${cell.day}, ${calYear}${cell.count > 0 ? ` - ${cell.count} event${cell.count !== 1 ? 's' : ''}` : ''}`}
                            >
                              <span className={`ec-day-num ${cell.isToday ? 'today' : ''}`}>{cell.day}</span>
                              {cell.count > 0 && (
                                <div className="ec-dot-row">
                                  {Array.from({ length: Math.min(cell.count, 3) }).map((_, i) => (
                                    <span key={i} className="ec-dot" aria-hidden />
                                  ))}
                                  {cell.count > 3 && <span className="ec-dot-more">+{cell.count - 3}</span>}
                                </div>
                              )}
                            </button>
                          ) : (
                            <div className="ec-cell empty" aria-hidden="true" />
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              {selectedCalDate && (
                <PokerNearMePanelShell as="section" className="ec-cal-events" bodyClassName="ec-cal-events__body">
                  <h3 className="ec-cal-events-title">
                    {formatDateFull(selectedCalDate)}
                    <span className="ec-cal-events-count">{selectedCalTotal} {selectedCalTotal === 1 ? 'Event' : 'Events'}</span>
                  </h3>
                  {selectedDateLoading ? (
                    <p className="ec-cal-no-events" role="status">Loading Every Event For This Date...</p>
                  ) : selectedDateError ? (
                    <p className="ec-cal-no-events" role="alert">Events For This Date Could Not Be Loaded.</p>
                  ) : selectedCalEvents.length === 0 ? (
                    <p className="ec-cal-no-events">No Events Scheduled For This Date.</p>
                  ) : (
                    selectedCalEvents.map((evt, idx) => (
                      <LazyRender key={`${selectedCalDate}-${evt.source || 'ev'}-${evt.venue_id || evt.series_id || evt.tour_event_id || idx}-${idx}`}>
                        <EventCard event={evt} todayKey={todayKey} />
                      </LazyRender>
                    ))
                  )}
                </PokerNearMePanelShell>
              )}
            </PokerNearMePanelShell>
          )}
        </div>
        <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 16px' }}>
          <SmarterAccountUnlockGate compact
            variant="live-venue-intel"
            context="events-calendar"
            redirectPath="/hub/events-calendar"
          />
        </div>
        <FaqSection faqs={EVENTS_CALENDAR_FAQS} />
      </main>

      {/* Location Modal */}
      {origin.picker}
      <LocationModal
        isOpen={showLocationModal}
        onClose={() => setShowLocationModal(false)}
        onSetLocation={handleLocationChange}
        currentLocation={userLocation}
      />

      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: styles }} />
    </>
  );
}

const styles = `
  :root {
    --ec-black: #020407;
    --ec-raised: #071018;
    --ec-silver: #c6d0db;
    --ec-muted: #8f9aa8;
    --ec-dim: #65717f;
    --ec-blue: #31a8ff;
    --ec-blue-soft: #8fd4ff;
    --ec-gold: #6ab2d6;
    --ec-alert: #ff7078;
  }

  .ec-page {
    min-height: 100vh;
    box-sizing: border-box;
    overflow-x: clip;
    padding: 14px 0 92px;
    background: var(--ec-black);
    color: var(--ec-silver);
    font-family: var(--font-rajdhani), Rajdhani, var(--font-inter), Inter, sans-serif;
  }

  .ec-page *,
  .ec-page *::before,
  .ec-page *::after,
  .loc-overlay *,
  .loc-overlay *::before,
  .loc-overlay *::after {
    box-sizing: border-box;
  }

  body.world-poker-near-me .ec-page {
    background: var(--ec-black) !important;
  }

  .ec-space-bg,
  .ec-space-overlay {
    display: none;
  }

  body.world-poker-near-me .ec-page > .pnc-panel.ec-location-strip,
  body.world-poker-near-me .ec-page > .pnc-panel.ec-hero,
  body.world-poker-near-me .ec-page > .pnc-panel.ec-day-selector,
  body.world-poker-near-me .ec-page > .pnc-panel.ec-filter-bar,
  body.world-poker-near-me .ec-page .pnc-panel.ec-calendar,
  body.world-poker-near-me .ec-page .pnc-panel.ec-loading,
  body.world-poker-near-me .ec-page .pnc-panel.ec-error,
  body.world-poker-near-me .ec-page .pnc-panel.ec-empty,
  body.world-poker-near-me .ec-page .pnc-panel.ev-card,
  body.world-poker-near-me .ec-page .pnc-panel.ec-cal-events,
  body.world-poker-near-me .pnc-panel.loc-modal {
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    box-shadow: none !important;
    transform: none !important;
  }

  body.world-poker-near-me .ec-page > .pnc-panel.ec-hero,
  body.world-poker-near-me .ec-page > .pnc-panel.ec-filter-bar {
    display: block !important;
    grid-template-columns: none !important;
  }

  body.world-poker-near-me :is(
    .ec-page > .pnc-panel.ec-location-strip,
    .ec-page > .pnc-panel.ec-hero,
    .ec-page > .pnc-panel.ec-day-selector,
    .ec-page > .pnc-panel.ec-filter-bar,
    .ec-page .pnc-panel.ec-calendar,
    .ec-page .pnc-panel.ec-loading,
    .ec-page .pnc-panel.ec-error,
    .ec-page .pnc-panel.ec-empty,
    .ec-page .pnc-panel.ev-card,
    .ec-page .pnc-panel.ec-cal-events,
    .pnc-panel.loc-modal
  )::before,
  body.world-poker-near-me :is(
    .ec-page > .pnc-panel.ec-location-strip,
    .ec-page > .pnc-panel.ec-hero,
    .ec-page > .pnc-panel.ec-day-selector,
    .ec-page > .pnc-panel.ec-filter-bar,
    .ec-page .pnc-panel.ec-calendar,
    .ec-page .pnc-panel.ec-loading,
    .ec-page .pnc-panel.ec-error,
    .ec-page .pnc-panel.ec-empty,
    .ec-page .pnc-panel.ev-card,
    .ec-page .pnc-panel.ec-cal-events,
    .pnc-panel.loc-modal
  )::after {
    content: none !important;
  }

  body.world-poker-near-me .ec-page .pnc-panel.ev-card:hover,
  body.world-poker-near-me .ec-page .pnc-panel.ev-card:active {
    border: 0 !important;
    background: none !important;
    box-shadow: none !important;
    transform: none !important;
  }

  .ec-location-strip,
  .ec-hero,
  .ec-day-selector,
  .ec-filter-bar {
    width: min(calc(100% - 24px), 1100px) !important;
    margin: 0 auto 14px !important;
  }

  .ec-location-strip__body {
    display: flex;
    min-height: 58px;
    align-items: center;
    justify-content: center;
    padding: 8px clamp(14px, 3vw, 28px);
  }

  .ec-control-icon,
  .ec-inline-icon {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
  }

  .ec-gps-btn,
  .ec-clear-btn,
  .ec-empty-btn,
  .ec-load-more,
  .ec-nav-btn,
  .ec-today-btn,
  .loc-gps-btn,
  .loc-submit,
  .loc-city-btn,
  .loc-clear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 16px;
    overflow: hidden;
    color: var(--ec-silver);
    cursor: pointer;
    font: 800 12px/1 var(--font-rajdhani), Rajdhani, sans-serif;
    letter-spacing: 0.07em;
    text-align: center;
    white-space: nowrap;
    touch-action: manipulation;
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
    outline: var(--sd-body-outline);
    outline-offset: var(--sd-body-offset);
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
    color: #f2f7ff;
  }

  .ec-empty-btn,
  .ec-today-btn,
  .loc-gps-btn,
  .loc-submit {
    color: #f4f7fb;
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch);
    outline: var(--sd-body-outline);
    outline-offset: var(--sd-body-offset);
    background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
    color: #ffffff;
  }

  body.world-poker-near-me :is(
    .ec-page .ec-gps-btn,
    .ec-page .ec-clear-btn,
    .ec-page .ec-load-more,
    .ec-page .ec-today-btn
  ) {
    border: 0 !important;
    border-radius: 0 !important;
    background-color: transparent !important;
    background-position: center !important;
    background-repeat: no-repeat !important;
    background-size: contain !important;
    box-shadow: none !important;
  }

  .ec-gps-btn {
    width: 170px;
    max-width: 100%;
  }

  .pnm-location-pill {
    display: flex;
    width: min(100%, 390px);
    min-height: 48px;
    align-items: center;
    gap: 8px;
    padding: 0 clamp(28px, 8%, 52px);
    color: var(--ec-silver);
    border: 3px solid transparent;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
    outline: var(--sd-body-outline);
    outline-offset: var(--sd-body-offset);
    background: #06111d padding-box;
    border-radius: var(--sd-body-radius, 0);
    box-shadow: none;
  }

  body.world-poker-near-me .ec-page .pnm-location-pill {
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: #06111d padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
  }

  .pnm-location-label {
    color: var(--ec-blue-soft);
    font: 800 12px/1 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  .pnm-location-city {
    min-width: 0;
    overflow: hidden;
    color: var(--ec-muted);
    font: 700 12px/1.2 var(--font-inter), Inter, sans-serif;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pnm-location-clear,
  .ec-search-clear,
  .loc-close {
    display: inline-grid;
    width: 44px;
    min-width: 44px;
    height: 44px;
    min-height: 44px;
    padding: 0;
    place-items: center;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ec-muted);
    cursor: pointer;
    touch-action: manipulation;
  }

  .ec-hero__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 0.58fr);
    align-items: center;
    gap: 20px clamp(22px, 5vw, 64px);
    padding: 26px clamp(20px, 5vw, 52px) 30px;
  }

  .ec-hero-copy {
    display: grid;
    gap: 10px;
    min-width: 0;
  }

  .ec-eyebrow {
    margin: 0;
    color: var(--ec-blue);
    font: 800 12px/1 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.2em;
  }

  body.world-poker-near-me .ec-page .ec-title {
    margin: 0 !important;
    color: #f4f7fb !important;
    font-size: clamp(34px, 5vw, 58px) !important;
    font-weight: 500 !important;
    line-height: 0.98 !important;
    letter-spacing: -0.025em !important;
    text-shadow: none !important;
  }

  .ec-cyan {
    color: var(--ec-blue-soft);
  }

  body.world-poker-near-me .ec-page .ec-subtitle {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    max-width: 720px;
    margin: 0 !important;
    color: var(--ec-muted) !important;
    font: 700 12px/1.5 var(--font-inter), Inter, sans-serif !important;
    letter-spacing: 0.06em !important;
    text-align: left !important;
  }

  .ec-source-counts,
  .ec-smart-agg-note {
    color: var(--ec-dim);
  }

  .ec-smart-agg-note {
    color: #5cafd9;
  }

  .ec-hero-search {
    min-width: 0;
  }

  body.world-poker-near-me .ec-page .ec-search-wrap.ec-search-wrap {
    width: 100% !important;
    min-height: 48px;
    padding: 0 clamp(24px, 8%, 48px) !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: #06111d padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
  }

  body.world-poker-near-me .ec-page .ec-search-input.ec-search-input {
    min-width: 0;
    min-height: 44px;
    padding: 0 8px !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
    color: #f4f7fb !important;
    font-size: 16px !important;
    outline: 0 !important;
  }

  .ec-search-input::placeholder {
    color: #9aa8b5;
  }

  .ec-day-selector__body {
    padding: 14px clamp(14px, 3vw, 28px);
  }

  .ec-day-tabs-row {
    min-width: 0;
  }

  body.world-poker-near-me .ec-page .ec-day-tabs {
    display: flex !important;
    grid-template-columns: none !important;
    flex-wrap: wrap !important;
    justify-content: center;
    gap: 7px !important;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: none !important;
    box-shadow: none !important;
  }

  body.world-poker-near-me .ec-page .ec-day-tab.ec-day-tab {
    position: relative;
    flex: 0 0 138px;
    min-width: 138px !important;
    min-height: 44px !important;
    padding: 0 12px !important;
    color: var(--ec-silver) !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #f2f7ff !important;
  }

  body.world-poker-near-me .ec-page .ec-day-tab.ec-day-tab.active,
  body.world-poker-near-me .ec-page .ec-day-tab.ec-day-tab[aria-pressed='true'] {
    color: #f4f7fb !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-active-v2.webp') 11 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #ffffff !important;
  }

  body.world-poker-near-me .ec-page .ec-day-tab.ec-day-tab.today:not(.active) {
    color: var(--ec-blue-soft) !important;
  }

  .ec-day-today-icon {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
  }

  .ec-day-short {
    display: inline;
  }

  .ec-day-full {
    display: none;
  }

  .ec-filter-bar__body {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    align-items: end;
    gap: 12px 10px;
    padding: 18px clamp(16px, 4vw, 38px) 22px;
  }

  .ec-filter-group {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .ec-filter-label {
    padding-left: 5%;
    color: #aeb9c8;
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  body.world-poker-near-me .ec-page .ec-filter-select.ec-filter-select {
    width: 100% !important;
    min-width: 0 !important;
    height: auto !important;
    min-height: 44px !important;
    padding: 0 12% !important;
    color: #eef5fb !important;
    font-size: 16px !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #f2f7ff !important;
  }

  .ec-filter-select option,
  .loc-select option {
    background: var(--ec-raised);
    color: #f4f7fb;
  }

  .ec-clear-btn {
    width: 100%;
  }

  .ec-content {
    width: min(calc(100% - 24px), 1100px) !important;
    margin: 0 auto;
    padding: 0 !important;
  }

  .ec-loading,
  .ec-error,
  .ec-empty {
    width: 100%;
    margin: 0;
  }

  .ec-state__body {
    display: grid;
    justify-items: center;
    gap: 10px;
    min-height: 250px;
    align-content: center;
    padding: 28px clamp(18px, 5vw, 48px);
    color: var(--ec-muted);
    text-align: center;
  }

  .ec-state__body p {
    margin: 0;
    color: inherit;
    font: 700 14px/1.5 var(--font-inter), Inter, sans-serif;
  }

  .ec-state-icon {
    width: 48px;
    height: 48px;
    flex: 0 0 48px;
    opacity: 0.85;
  }

  .ec-error .ec-state__body {
    color: var(--ec-alert);
  }

  .ec-error-detail {
    color: #aeb9c8 !important;
    font-size: 12px !important;
  }

  .ec-empty-title {
    color: #f4f7fb !important;
    font-size: 18px !important;
  }

  .ec-empty-btn {
    width: 190px;
    max-width: 100%;
    margin-top: 5px;
  }

  .ec-map-view {
    height: max(600px, calc(100vh - 250px));
    min-height: 600px;
    margin-top: 6px;
    overflow: visible;
    border: 0;
    border-radius: 0;
    box-shadow: none;
  }

  body.world-poker-near-me .ec-page .ec-map-view {
    overflow: visible !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }

  .ec-date-group {
    margin-bottom: 18px;
  }

  .ec-date-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    margin-bottom: 7px;
    padding: 0 8px 7px;
    border-bottom: 1px solid #35414c;
  }

  .ec-date-header.today {
    border-bottom-color: var(--ec-blue);
  }

  .ec-date-label {
    color: var(--ec-silver);
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 0.06em;
  }

  .ec-date-header.today .ec-date-label {
    color: var(--ec-blue-soft);
  }

  .ec-date-count {
    padding-left: 9px;
    border-left: 1px solid #526170;
    color: #aeb9c8;
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
  }

  .ec-load-more {
    width: min(100%, 280px);
    margin: 16px auto 0;
  }

  .ev-card {
    width: 100%;
    margin: 0 0 8px;
  }

  .ev-card__body {
    display: flex;
    align-items: stretch;
    min-width: 0;
    padding: 0;
  }

  .ev-card-logo {
    display: grid;
    width: 92px;
    min-height: 112px;
    flex: 0 0 92px;
    place-items: center;
    border-right: 1px solid #27333e;
  }

  .ev-logo-img {
    width: 64px;
    height: 64px;
    object-fit: contain;
  }

  .ev-card-data {
    display: grid;
    flex: 1 1 auto;
    gap: 8px;
    min-width: 0;
    align-content: center;
    padding: 16px clamp(14px, 3vw, 26px);
  }

  .ev-data-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    min-width: 0;
  }

  .ev-data-heading {
    flex: 1 1 auto;
    min-width: 0;
  }

  .ev-data-numbers {
    display: grid;
    flex: 0 0 auto;
    gap: 3px;
    text-align: right;
  }

  .ev-source,
  .ev-game-type,
  .ev-stale,
  .ev-tour-code,
  .ev-event-count {
    display: inline-flex;
    align-items: center;
    min-height: 20px;
    padding-left: 8px;
    border-left: 1px solid #526170;
    color: var(--ec-blue-soft);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.05em;
  }

  .ev-source[data-source='tour'],
  .ev-source[data-source='home_game'],
  .ev-tour-code,
  .ev-gtd {
    color: var(--ec-gold);
  }

  .ev-source[data-source='series'],
  .ev-event-count {
    color: var(--ec-silver);
  }

  .ev-name {
    margin: 5px 0 0;
    color: #f4f7fb;
    font: 800 16px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .ev-name-link {
    color: inherit;
    text-decoration: none;
  }

  .ev-name-link:focus-visible,
  .ev-venue-link:focus-visible {
    outline: 2px solid var(--ec-blue-soft);
    outline-offset: 3px;
  }

  .ev-meta,
  .ev-badges {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px 12px;
  }

  .ev-meta-item,
  .ev-stop-name {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ec-muted);
    font: 600 12px/1.35 var(--font-inter), Inter, sans-serif;
  }

  .ev-stop-name {
    color: #9aa8b5;
  }

  .ev-start-time,
  .ev-distance,
  .ev-venue-link {
    color: var(--ec-blue-soft);
  }

  .ev-venue-link {
    font-weight: 700;
    text-decoration: none;
  }

  .ev-recurrence {
    color: #5cafd9;
  }

  .ev-stale {
    color: var(--ec-alert);
  }

  .ev-buyin {
    color: #f4f7fb;
    font-size: 18px;
    font-weight: 800;
  }

  .ev-buyin-range {
    color: #9aa8b5;
    font: 700 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .ev-gtd {
    font: 800 12px/1.3 var(--font-inter), Inter, sans-serif;
  }

  .ec-calendar {
    width: 100%;
    margin: 0;
  }

  .ec-calendar__body {
    display: grid;
    gap: 16px;
    padding: 22px clamp(14px, 4vw, 38px) 28px;
  }

  .ec-month-nav {
    display: grid;
    grid-template-columns: 144px minmax(180px, 1fr) 144px 132px;
    align-items: center;
    gap: 8px;
  }

  .ec-nav-btn,
  .ec-today-btn {
    width: 100%;
  }

  .ec-month-label {
    min-width: 0;
    margin: 0;
    color: #f4f7fb;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 0.03em;
    text-align: center;
  }

  .ec-grid-header,
  .ec-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .ec-grid-header {
    border-bottom: 1px solid #35414c;
  }

  .ec-day-hdr {
    min-width: 0;
    padding: 8px 2px;
    color: var(--ec-muted);
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.06em;
    text-align: center;
  }

  .ec-grid {
    overflow: hidden;
    border-bottom: 1px solid #27333e;
  }

  .ec-cell {
    display: flex;
    min-width: 0;
    min-height: 76px;
    align-items: center;
    flex-direction: column;
    padding: 8px 3px;
    border: 0;
    border-right: 1px solid #202a33;
    border-bottom: 1px solid #202a33;
    border-radius: 0;
    background: #050a0f;
    box-shadow: none;
    color: var(--ec-silver);
    cursor: default;
  }

  .ec-cell:nth-child(7n) {
    border-right: 0;
  }

  .ec-cell.has-day {
    cursor: pointer;
  }

  .ec-cell.today {
    color: var(--ec-blue-soft);
  }

  .ec-cell.selected {
    background: #081724;
    color: #f4f7fb;
  }

  .ec-cell.empty {
    background: #03070a;
  }

  .ec-day-num {
    display: grid;
    min-width: 28px;
    min-height: 28px;
    place-items: center;
    color: inherit;
    font: 800 13px/1 var(--font-inter), Inter, sans-serif;
  }

  .ec-day-num.today {
    border-bottom: 2px solid var(--ec-blue);
    color: var(--ec-blue-soft);
  }

  .ec-dot-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    margin-top: 7px;
  }

  .ec-dot {
    width: 12px;
    height: 2px;
    background: var(--ec-blue);
  }

  .ec-dot-more {
    color: #aeb9c8;
    font: 800 12px/1 var(--font-inter), Inter, sans-serif;
  }

  .ec-cal-events {
    width: 100%;
    margin: 2px 0 0;
  }

  .ec-cal-events__body {
    display: grid;
    gap: 10px;
    padding: 18px clamp(14px, 3vw, 28px);
  }

  .ec-cal-events-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 9px;
    margin: 0;
    color: #f4f7fb;
    font-size: 17px;
    font-weight: 800;
  }

  .ec-cal-events-count {
    padding-left: 9px;
    border-left: 1px solid #526170;
    color: var(--ec-muted);
    font-size: 12px;
  }

  .ec-cal-no-events {
    margin: 0;
    padding: 12px 0;
    color: var(--ec-muted);
    font: 700 13px/1.4 var(--font-inter), Inter, sans-serif;
  }

  .loc-overlay {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    overflow-y: auto;
    place-items: center;
    padding: max(env(safe-area-inset-top, 0px), 20px) 18px max(env(safe-area-inset-bottom, 0px), 20px);
    background: rgba(0, 0, 0, 0.84);
  }

  .loc-modal {
    width: min(100%, 540px);
    max-height: 90vh;
    margin: auto;
    overflow-y: auto;
  }

  .loc-modal__body {
    display: grid;
    gap: 16px;
    padding: 22px clamp(18px, 4vw, 34px) 28px;
  }

  .loc-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .loc-modal-header h2 {
    margin: 0;
    color: #f4f7fb;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 0.05em;
  }

  .loc-error {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding-left: 10px;
    border-left: 2px solid var(--ec-alert);
    color: var(--ec-alert);
    font: 700 13px/1.4 var(--font-inter), Inter, sans-serif;
  }

  .loc-gps-btn,
  .loc-submit,
  .loc-clear {
    width: min(100%, 230px);
    justify-self: center;
  }

  .loc-form {
    display: grid;
    gap: 12px;
    margin: 0;
  }

  .loc-inputs {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 140px;
    gap: 10px;
  }

  .loc-field {
    display: grid;
    gap: 5px;
    min-width: 0;
  }

  .loc-input-label,
  .loc-popular-label {
    padding-left: 5%;
    color: #aeb9c8;
    font: 800 12px/1.2 var(--font-inter), Inter, sans-serif;
    letter-spacing: 0.08em;
  }

  body.world-poker-near-me .loc-modal .loc-input,
  body.world-poker-near-me .loc-modal .loc-select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    border: 0 !important;
    border-radius: 0 !important;
    background-color: transparent !important;
    background-position: center !important;
    background-repeat: no-repeat !important;
    background-size: contain !important;
    box-shadow: none !important;
    color: #f4f7fb !important;
    font-size: 16px !important;
    outline: 0 !important;
  }

  body.world-poker-near-me .loc-modal .loc-input {
    padding: 0 10% !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: #06111d padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
  }

  .loc-input::placeholder {
    color: #9aa8b5;
  }

  body.world-poker-near-me .loc-modal .loc-select {
    padding: 0 14% !important;
    border: 3px solid transparent !important;
    border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch) !important;
    outline: var(--sd-body-outline) !important;
    outline-offset: var(--sd-body-offset) !important;
    background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box !important;
    border-radius: var(--sd-body-radius, 0) !important;
    box-shadow: none !important;
    color: #f2f7ff !important;
  }

  .loc-popular {
    display: grid;
    gap: 10px;
  }

  .loc-popular-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }

  .loc-city-btn {
    width: 100%;
    min-width: 0;
    padding: 0 10px;
    font-size: 12px;
  }

  :is(
    .ec-gps-btn,
    .ec-clear-btn,
    .ec-empty-btn,
    .ec-load-more,
    .ec-nav-btn,
    .ec-today-btn,
    .loc-gps-btn,
    .loc-submit,
    .loc-city-btn,
    .loc-clear,
    .pnm-location-clear,
    .ec-search-clear,
    .loc-close,
    .ec-day-tab,
    .ec-cell
  ):focus-visible,
  .ec-filter-select:focus-visible,
  .ec-search-input:focus-visible,
  .loc-input:focus-visible,
  .loc-select:focus-visible {
    outline: 2px solid var(--ec-blue-soft) !important;
    outline-offset: -5px !important;
  }

  :is(
    .ec-gps-btn,
    .ec-clear-btn,
    .ec-empty-btn,
    .ec-load-more,
    .ec-nav-btn,
    .ec-today-btn,
    .loc-gps-btn,
    .loc-submit,
    .loc-city-btn,
    .loc-clear,
    .pnm-location-clear,
    .ec-search-clear,
    .loc-close,
    .ec-day-tab,
    .ec-cell
  ):active {
    filter: brightness(1.15);
  }

  .ec-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (min-width: 768px) {
    .ec-day-short {
      display: none;
    }

    .ec-day-full {
      display: inline;
    }
  }

  @media (max-width: 760px) {
    .ec-location-strip,
    .ec-hero,
    .ec-day-selector,
    .ec-filter-bar,
    .ec-content {
      width: min(calc(100% - 16px), 1100px) !important;
    }

    .ec-hero__body {
      grid-template-columns: 1fr;
      gap: 16px;
      padding: 22px 16px 24px;
    }

    .ec-hero-search {
      width: min(100%, 440px);
    }

    .ec-filter-bar__body {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      padding: 16px 14px 20px;
    }

    .ec-map-view {
      height: max(520px, calc(100vh - 190px));
      min-height: 520px;
    }

    .ev-card__body {
      display: grid;
      grid-template-columns: 72px minmax(0, 1fr);
    }

    .ev-card-logo {
      width: 72px;
      min-height: 100%;
      flex-basis: 72px;
    }

    .ev-logo-img {
      width: 48px;
      height: 48px;
    }

    .ev-data-top {
      display: grid;
    }

    .ev-data-numbers {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 12px;
      text-align: left;
    }

    .ec-month-nav {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .ec-month-label {
      grid-column: 1 / -1;
      grid-row: 1;
    }

    .ec-nav-btn {
      grid-row: 2;
    }

    .ec-today-btn {
      grid-column: 1 / -1;
      width: min(100%, 170px);
      justify-self: center;
    }

    .ec-cell {
      min-height: 58px;
    }
  }

  @media (max-width: 480px) {
    .ec-filter-bar__body {
      grid-template-columns: 1fr;
    }

    .ec-filter-label {
      padding-left: 7%;
    }

    .loc-inputs,
    .loc-popular-grid {
      grid-template-columns: 1fr;
    }

    .loc-city-btn {
      width: min(100%, 240px);
      justify-self: center;
    }

    .ec-grid {
      font-size: 12px;
    }

    .ec-cell {
      min-height: 52px;
      padding-inline: 1px;
    }

    .ec-dot {
      width: 8px;
    }

    .ec-day-hdr {
      letter-spacing: 0;
    }
  }

  @media print {
    .pnm-console-family-nav,
    .pnm-sd-top,
    .ec-hero-search,
    .ec-map-filter-disclosure,
    .ec-map-view,
    .ec-load-more,
    .loc-overlay {
      display: none !important;
    }
    body,
    .ec-page,
    .ev-card {
      background: #ffffff !important;
      color: #0f172a !important;
      box-shadow: none !important;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ec-page *,
    .ec-page *::before,
    .ec-page *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
`;
