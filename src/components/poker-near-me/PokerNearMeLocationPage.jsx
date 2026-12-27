import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../seo/SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import HamburgerMenu from '../ui/HamburgerMenu';
import PokerNearMeFamilyNav from './PokerNearMeFamilyNav';
import PnmImageHeader from './PnmImageHeader';
import DeepRouteSignalDeck from './DeepRouteSignalDeck';
import PokerNearMeRecentRail from './PokerNearMeRecentRail';
import SkipToMainLink from './SkipToMainLink';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import { rememberPokerPlace, capturePokerNearMeEvent } from '../../lib/poker-near-me/activity';
import { buildLocationDirectorySchema, serializePokerJsonLd } from '../../lib/poker-near-me/structuredData';
import { buildLocationFaqJsonLd, buildLocationPaaQuestions } from '../../lib/seo/locationAeo.mjs';
import { cityPageHasDetails, roomFactLines } from '../../lib/poker-near-me/roomFacts.mjs';
import { venueMarkUrl } from './venueMarks';
import { venuePlateUrl } from './venuePlates';
import {
  buildLiveCashGameIndex,
  cashGameCountLabel,
  findLiveCashGameEntry,
  isModeledCashGameData,
} from '../../lib/poker-near-me/liveCashGameData';
import { useRoomLabel } from '../../lib/venueStatsContext.mjs';

/**
 * How many rooms get a full card before the rest become an index.
 *
 * Measured at 390px before this: /hub/poker-near-me/in/tx rendered 86 full
 * cards and stood 48,304px tall, which is 57 phone screens of scrolling to
 * reach the footer. A card is about 450px; an index row is about 52px. The
 * first rooms keep their cards, every remaining room keeps a real, visible,
 * server-rendered link, and nothing is hidden behind a toggle.
 */
const DIRECTORY_CARD_LIMIT = 12;

const REGION_VISUALS = Object.freeze({
  pacific: '/images/pnm-phase-12/location-pacific-command-v1.webp',
  southwest: '/images/pnm-phase-12/location-southwest-command-v1.webp',
  heartland: '/images/pnm-phase-12/location-heartland-command-v1.webp',
  atlantic: '/images/pnm-phase-12/location-atlantic-command-v1.webp',
  national: '/images/pnm-phase-4/location-command-grid-v1.webp',
});

const PACIFIC_STATES = new Set(['AK', 'CA', 'HI', 'ID', 'OR', 'WA']);
const SOUTHWEST_STATES = new Set(['AZ', 'CO', 'NM', 'NV', 'TX', 'UT']);
const ATLANTIC_STATES = new Set([
  'CT', 'DC', 'DE', 'FL', 'GA', 'MA', 'MD', 'ME', 'NC', 'NH', 'NJ', 'NY',
  'PA', 'RI', 'SC', 'VA', 'VT', 'WV',
]);

export function pokerLocationVisual(stateCode) {
  const code = String(stateCode || '').toUpperCase();
  if (!code) return { region: 'national', image: REGION_VISUALS.national };
  if (PACIFIC_STATES.has(code)) return { region: 'Pacific', image: REGION_VISUALS.pacific };
  if (SOUTHWEST_STATES.has(code)) return { region: 'Southwest', image: REGION_VISUALS.southwest };
  if (ATLANTIC_STATES.has(code)) return { region: 'Atlantic', image: REGION_VISUALS.atlantic };
  return { region: 'Heartland', image: REGION_VISUALS.heartland };
}

function formatUtcDate(value) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * A LOGO IS NOT A ROOM (2026-09-29).
 *
 * The card's media band is a 16:8.5 photographic well that covers. It used to
 * be filled with `cover_photo_url || profile_photo_url`, and a profile photo
 * is the venue's wordmark, not a picture of the room. Measured against the
 * bundled directory: 398 venues, ZERO with a cover photo and 191 with a
 * profile photo, so every card that showed anything showed a logo blown up to
 * the card's width. On /hub/poker-near-me/in/tx/austin that printed "LODGE
 * CARD CLUB" and "RED STAR CARD ROOM" as billboards, and Shuffle 512's 180px
 * favicon was scaled past four times its own size.
 *
 * Only a real cover photograph goes in the band now. Without one the band is
 * the approved painted plate the stylesheet already carries, which needs no
 * request and never lies about what the room looks like. The wordmark is not
 * redrawn anywhere: a venue's own art belongs at its own size, and the venue
 * profile is where it has room.
 */
function VenueCard({ venue }) {
  const cover = String(venue.cover_photo_url || '').trim();
  const [image, setImage] = useState(cover);
  // THE ROOM'S OWN MARK, AT ITS OWN SIZE (2026-09-30).
  //
  // Measured before this: /hub/poker-near-me/in/il printed ten cards and all
  // ten showed the same painted plate, because no venue in the directory
  // carries a cover photograph. public/images/venues/ holds 134 venue marks
  // keyed by the same id the card already links to, every one of them 54px
  // square with a cut-out edge. They are marks, not rooms, so they are not
  // stretched across the photographic band - that is the billboard the note
  // above this function describes. They are printed as a seal on the plate at
  // their own 54px, which is what tells one card from another.
  // Only the marks that exist are asked for: venueMarkUrl returns '' for a
  // venue with no checked-in file, so the <img> is never rendered and the
  // browser never spends a 404 that onError would only hide afterwards.
  //
  // THE PLATE BEFORE THE SEAL (2026-11-29). A venue logo plate
  // (scripts/build_venue_logo_plates.py) is the room's own logo built at
  // 640x400 on a background it reads on, so it is set on the band as a tile
  // at a size a player can read. The 54px mark remains the fallback.
  const [plate, setPlate] = useState(venuePlateUrl(venue.id));
  const [mark, setMark] = useState(venueMarkUrl(venue.id));
  const updatedLabel = formatUtcDate(venue.updated_at);
  const cashGameLabel = cashGameCountLabel(venue.live_data);
  const modeled = isModeledCashGameData(venue.live_data);
  const catalog = venue.live_data?.data_mode === 'catalog';
  const unavailable = venue.live_data?.live_count_known === false && !catalog;
  return (
    <PokerNearMePanelShell
      className={`pnm-location-card${image ? '' : ' pnm-location-card--plate'}`}
      data-venue-type={String(venue.venue_type || 'poker_room')}
    >
      <Link href={`/hub/venues/${venue.id}${venue.commander_enabled ? '?ref=pnm_location' : ''}`} aria-label={`View ${venue.name}`}>
        <div className="pnm-location-card__media">
          {image ? (
            <img
              src={image}
              alt={`${venue.name} Poker Room`}
              loading="lazy"
              decoding="async"
              onError={() => setImage('')}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                const photographic = naturalWidth >= 480
                  && naturalHeight >= 240
                  && naturalWidth / Math.max(1, naturalHeight) >= 1.2;
                if (!photographic) setImage('');
              }}
            />
          ) : null}
          {plate ? (
            <img
              className="pnm-location-card__plate"
              src={plate}
              alt={`${venue.name} Poker Room`}
              loading="lazy"
              decoding="async"
              width="640"
              height="400"
              onError={() => setPlate('')}
            />
          ) : mark ? (
            <img
              className="pnm-location-card__mark"
              src={mark}
              alt={`${venue.name} Emblem`}
              loading="lazy"
              decoding="async"
              width="54"
              height="54"
              onError={() => setMark('')}
            />
          ) : null}
        </div>
        <div className="pnm-location-card__body">
          <span>{String(venue.venue_type || 'Poker room').replace(/_/g, ' ')}</span>
          <h2>{venue.name}</h2>
          <p>{[venue.city, venue.state].filter(Boolean).join(', ')}</p>
          <div className="pnm-location-card__facts">
            {cashGameLabel && (
              <span className="pnm-location-card__cash" data-modeled={modeled ? 'true' : 'false'} data-catalog={catalog ? 'true' : 'false'} data-unavailable={unavailable ? 'true' : 'false'}>
                {cashGameLabel}
              </span>
            )}
            {roomFactLines(venue).map((line) => <span key={line} data-room-fact="true">{line}</span>)}
            {venue.is_featured && <span>Featured Room</span>}
            {(venue.commander_enabled === true || Boolean(venue.commander_venue_id)) && (
              <span data-testid="location-commander-badge">Club Commander Live</span>
            )}
            {venue.trust_score > 0 && <span>Trust {Math.round(venue.trust_score)}</span>}
            {venue.location_quality?.status === 'verified' && <span>State-Coordinate Match</span>}
            {updatedLabel && <span>Updated {updatedLabel}</span>}
            <span>Open Venue Profile</span>
          </div>
        </div>
      </Link>
      {(venue.commander_enabled === true || Boolean(venue.commander_venue_id)) && venue.id != null && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '8px 16px 12px',
            borderTop: '1px solid rgba(56, 189, 248, 0.2)',
          }}
        >
          <Link
            href={`/hub/commander/waitlist/${encodeURIComponent(String(venue.id))}`}
            data-testid="location-commander-waitlist-link"
            style={{
              minHeight: '44px',
              padding: '0 12px',
              display: 'inline-flex',
              alignItems: 'center',
              borderRadius: '8px',
              border: '1px solid rgba(52, 211, 153, 0.45)',
              background: 'rgba(6, 78, 59, 0.45)',
              color: '#a7f3d0',
              fontSize: '12px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Join Waitlist
          </Link>
          <Link
            href={`/hub/commander/check-in/${encodeURIComponent(String(venue.id))}`}
            data-testid="location-commander-checkin-link"
            style={{
              minHeight: '44px',
              padding: '0 12px',
              display: 'inline-flex',
              alignItems: 'center',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: 'rgba(15, 23, 42, 0.85)',
              color: '#bae6fd',
              fontSize: '12px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Check-In
          </Link>
        </div>
      )}
    </PokerNearMePanelShell>
  );
}

/**
 * The overflow of any directory grid, printed as rows on the console glass
 * with an engraved rule between them. Server rendered, visible without
 * JavaScript, keyboard operable, and every row is a real link: the grid gets
 * shorter, the directory loses nothing.
 */
function DirectoryIndex({ headingId, heading, items }) {
  if (!items.length) return null;
  return (
    <PokerNearMePanelShell
      as="section"
      className="pnm-location-index"
      aria-labelledby={heading ? headingId : undefined}
    >
      {heading ? <h3 id={headingId} className="pnm-location-index__heading">{heading}</h3> : null}
      <ul className="pnm-location-index__list">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="pnm-location-index__link">
              <span className="pnm-location-index__name">{item.name}</span>
              {item.meta ? <span className="pnm-location-index__where">{item.meta}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </PokerNearMePanelShell>
  );
}

export default function PokerNearMeLocationPage({
  title,
  description,
  canonical,
  stateCode,
  stateName,
  city,
  venues = [],
  nearbyVenues = [],
  nearbyRadiusMiles = null,
  nearbyStates = [],
  siblingCities = [],
  locationIntro = null,
  resultCount,
  states = [],
  unplacedVenues = [],
  cities = [],
  degraded = false,
  dataSource = 'unavailable',
  dataRevision,
  snapshot,
  fetchedAt,
  conversionCta = null,
  searchLinks = [],
  metroPage = false,
  extras = null,
  extraFaqs = [],
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [liveCashIndex, setLiveCashIndex] = useState({});
  const trackedRef = useRef(false);
  const currentPath = canonical.replace('https://smarter.poker', '');
  const placeLabel = city ? `${city}, ${stateName || stateCode}` : stateName || stateCode || 'United States';
  const directoryCount = Number.isFinite(Number(resultCount)) ? Number(resultCount) : venues.length;
  const roomLabel = useRoomLabel();
  const isNationalTotal = !stateCode && !city;
  const venueTotalDisplay = isNationalTotal ? roomLabel : directoryCount;
  const stateCanonical = city ? canonical.slice(0, canonical.lastIndexOf('/')) : canonical;
  const hero = pokerLocationVisual(stateCode);
  const sourceTimestamp = degraded ? snapshot?.generated_at : fetchedAt;
  const sourceDateLabel = formatUtcDate(sourceTimestamp);
  const sourceLabel = degraded
    ? `Published directory snapshot${sourceDateLabel ? ` from ${sourceDateLabel}` : ''}`
    : 'Checked during this request';

  useEffect(() => {
    if (!Array.isArray(venues) || venues.length === 0) return undefined;
    let active = true;
    const controller = new AbortController();
    const ltPath = stateCode
      ? `/api/poker/live-tables?state=${encodeURIComponent(stateCode)}`
      : '/api/poker/live-tables';
    const load = () => fetch(ltPath, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`Cash game feed returned ${response.status}`)))
      .then((payload) => { if (active) setLiveCashIndex(buildLiveCashGameIndex(payload)); })
      .catch((error) => {
        if (error?.name !== 'AbortError') console.warn('[PokerNearMeLocationPage] Cash game feed unavailable:', error?.message || error);
      });
    load();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, 15 * 60 * 1000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) load();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [venues, stateCode]);

  const venuesWithCashGames = useMemo(() => venues.map((venue) => ({
    ...venue,
    live_data: findLiveCashGameEntry(venue, liveCashIndex) || venue.live_data || null,
  })), [liveCashIndex, venues]);

  useEffect(() => {
    if (trackedRef.current) return;
    trackedRef.current = true;
    rememberPokerPlace({ href: currentPath, title, subtitle: `${venueTotalDisplay} poker ${directoryCount === 1 ? 'venue' : 'venues'}`, kind: 'location' });
    capturePokerNearMeEvent('location_page_viewed', {
      route_family: city ? 'city' : stateCode ? 'state' : 'country',
      route: currentPath,
      state: stateCode,
      city,
      result_count: directoryCount,
      source: dataSource,
      data_revision: dataRevision,
      complete: !degraded,
    });
  }, [city, currentPath, dataRevision, dataSource, degraded, directoryCount, stateCode, title]);

  const cardVenues = useMemo(
    () => venuesWithCashGames.slice(0, DIRECTORY_CARD_LIMIT),
    [venuesWithCashGames],
  );
  const indexVenues = useMemo(
    () => venuesWithCashGames.slice(DIRECTORY_CARD_LIMIT),
    [venuesWithCashGames],
  );

  const structuredData = useMemo(() => buildLocationDirectorySchema({
    title,
    description,
    canonical,
    stateCode,
    stateName,
    city,
    venues,
    states,
    cities,
    resultCount: isNationalTotal ? roomLabel : directoryCount,
    fetchedAt: sourceTimestamp,
  }), [canonical, cities, city, description, directoryCount, isNationalTotal, roomLabel, sourceTimestamp, stateCode, stateName, states, title, venues]);

  const locationFaqJsonLd = useMemo(() => buildLocationFaqJsonLd({
    stateName,
    stateCode,
    city,
    venueCount: directoryCount,
    topVenues: venues,
    canonicalUrl: canonical,
    metro: metroPage,
    radiusMiles: nearbyRadiusMiles,
    extraFaqs,
  }), [stateName, stateCode, city, directoryCount, venues, canonical, metroPage, nearbyRadiusMiles, extraFaqs]);

  const geoRegion = stateCode ? `US-${String(stateCode).trim().toUpperCase()}` : null;
  const geoPlacename = city && (stateName || stateCode) ? `${city}, ${stateName || stateCode}` : stateName || stateCode || null;
  const commanderLiveCount = useMemo(
    () => (Array.isArray(venues) ? venues.filter((v) => v?.commander_enabled === true || Boolean(v?.commander_venue_id)).length : 0),
    [venues]
  );

  return (
    <div className="pnm-location-listing" data-pnm-realism="machined-v2">
      <SEOHead
        title={title}
        description={description}
        canonical={canonical}
        ogImage={`https://smarter.poker${hero.image}`}
        noindex={directoryCount === 0 || Boolean(city && !cityPageHasDetails(venues))}
        geoRegion={geoRegion}
        geoPlacename={geoPlacename}
        markdownUrl={canonical ? (canonical.startsWith('http') ? `${canonical}.md` : `https://smarter.poker${canonical}.md`) : undefined}
      />
      <Head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd(structuredData) }} />
        {locationFaqJsonLd && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd(locationFaqJsonLd) }} />
        )}
      </Head>
      <SkipToMainLink targetId="main-content" />
      <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="locations" heading="p" />
      </div>

      {/* ONE FRAME, AND IT FITS WHAT IS IN IT (2026-09-30).
          The painted chassis is the hero's frame. A shared command-surface
          rule was drawing a second plain rectangle around it, and the stage
          inside carried a fixed floor height that owed nothing to the copy.
          This wrapper is a styling anchor only - `display: contents`, so it
          adds no box - and it keeps the corrections on the location routes
          instead of every deep route that shares the deck. */}
      <div className="pnm-location-hero">
        <DeepRouteSignalDeck
          kind="location"
          eyebrow="Regional Poker Network"
          title={title}
          headTitle={placeLabel}
          description={description}
          image={hero.image}
          imageAlt={stateCode
            ? `Fictional ${hero.region} poker discovery console artwork for ${placeLabel}`
            : `Fictional national poker discovery console artwork for ${placeLabel}`}
          breadcrumbs={[
            { label: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
            ...(stateCode ? [{ label: 'United States', href: '/hub/poker-near-me/in' }] : []),
            ...(city ? [{ label: stateName || stateCode, href: stateCanonical.replace('https://smarter.poker', '') }] : []),
            { label: city || stateName || stateCode || 'Locations' },
          ]}
          status={degraded ? 'Published snapshot mode' : 'Live directory synchronized'}
          statusTone={degraded ? 'modeled' : 'live'}
          freshness={{ label: sourceLabel, dateTime: sourceTimestamp || undefined }}
          metrics={[
            { label: 'Poker Venues', value: venueTotalDisplay },
            ...(commanderLiveCount > 0 ? [{ label: 'Club Commander Live', value: commanderLiveCount }] : []),
            { label: stateCode ? 'Cities Represented' : 'States Represented', value: stateCode ? new Set(venues.map((venue) => venue.city).filter(Boolean)).size : states.length },
            { label: degraded ? 'Snapshot Date' : 'Directory Check', value: sourceDateLabel || 'Current Request' },
          ]}
          actions={(
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <Link href="/hub/poker-near-me/map">Open Live Map</Link>
              <Link href={stateCode ? `/hub/daily-tournaments?state=${encodeURIComponent(stateCode)}` : '/hub/daily-tournaments'}>
                Daily Tournaments
              </Link>
              <Link href={stateCode ? `/hub/events-calendar?state=${encodeURIComponent(stateCode)}` : '/hub/events-calendar'}>
                Events Calendar
              </Link>
              {(() => {
                const topCompareIds = venues.slice(0, 3).map((v) => v?.id).filter((id) => id != null && String(id).trim() !== '');
                return (
                  <Link
                    href={topCompareIds.length >= 2
                      ? `/hub/poker-near-me/compare?venues=${encodeURIComponent(topCompareIds.join(','))}`
                      : '/hub/poker-near-me/compare'}
                    data-testid="location-compare-top3-link"
                  >
                    Compare Top Rooms
                  </Link>
                );
              })()}
            </div>
          )}
        />
      </div>

      <PokerNearMeRecentRail currentHref={currentPath} />

      <main id="main-content" className="pnm-location-listing__main">
        <p className="pnm-location-listing__summary" role="status">
          {degraded ? `Showing the published directory snapshot${sourceDateLabel ? ` from ${sourceDateLabel}` : ''}. ` : ''}
          {locationIntro?.intro || `${venueTotalDisplay} ${directoryCount === 1 ? 'venue' : 'venues'} Found For ${placeLabel}.`}
        </p>
        <p className="pnm-location-listing__claim">
          <Link href="/hub/poker-near-me/claim-venue" className="pnm-location-listing__claim-link">
            Claim Or Update This Room
          </Link>
          {' · '}
          Every Player Gets 500+ Free Diamonds When They Sign Up.
        </p>

        {states.length > 0 && (
          <section aria-labelledby="pnm-states-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Regional Index</span>
              <h2 id="pnm-states-heading">Browse Poker Venues By State</h2>
              <p>Move From The National Network Into Room Profiles, City Indexes, And Live Discovery Tools.</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-listing__states">
              {states.slice(0, DIRECTORY_CARD_LIMIT).map((state) => (
                <PokerNearMePanelShell as={Link} key={state.code} href={state.href} className="pnm-location-listing__state">
                  <span>{state.name}</span><small>{state.venueCount} {state.venueCount === 1 ? 'Venue' : 'Venues'} · {state.cityCount} {state.cityCount === 1 ? 'City' : 'Cities'}</small>
                </PokerNearMePanelShell>
              ))}
            </div>
            <DirectoryIndex
              headingId="pnm-state-index-heading"
              heading="Every Other State With Poker Rooms"
              items={states.slice(DIRECTORY_CARD_LIMIT).map((state) => ({
                href: state.href,
                name: state.name,
                meta: `${state.venueCount} ${state.venueCount === 1 ? 'Venue' : 'Venues'} · ${state.cityCount} ${state.cityCount === 1 ? 'City' : 'Cities'}`,
              }))}
            />
          </section>
        )}

        {/* A venue that belongs to no state still needs a road in. These two
            carry "MULTI" because they run across several, so no state or city
            index could ever list them, and they were reachable from nowhere
            (AEO phase 3, 2026-09-19). */}
        {unplacedVenues.length > 0 && (
          <section aria-labelledby="pnm-unplaced-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>National Programmes</span>
              <h2 id="pnm-unplaced-heading">Poker Series That Run In More Than One State</h2>
              <p>These Run Across Several States Rather Than From One Room, So They Sit Outside The State Index.</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-listing__states">
              {unplacedVenues.map((venue) => (
                <PokerNearMePanelShell as={Link} key={venue.href} href={venue.href} className="pnm-location-listing__state">
                  <span>{venue.name}</span>{venue.where && <small>{venue.where}</small>}
                </PokerNearMePanelShell>
              ))}
            </div>
          </section>
        )}

        {cities.length > 0 && (
          <section aria-labelledby="pnm-cities-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>City Circuits</span>
              <h2 id="pnm-cities-heading">Browse Poker Venues By City</h2>
              <p>Open A Focused Local Directory Without Losing The Wider {stateName || stateCode} Network.</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-listing__states">
              {cities.slice(0, DIRECTORY_CARD_LIMIT).map((entry) => (
                <PokerNearMePanelShell as={Link} key={entry.href} href={entry.href} className="pnm-location-listing__state">
                  <span>{entry.name}</span><small>{entry.venueCount} {entry.venueCount === 1 ? 'Venue' : 'Venues'}</small>
                </PokerNearMePanelShell>
              ))}
            </div>
            <DirectoryIndex
              headingId="pnm-city-index-heading"
              heading={`Every Other City With Poker Rooms In ${stateName || stateCode}`}
              items={cities.slice(DIRECTORY_CARD_LIMIT).map((entry) => ({
                href: entry.href,
                name: entry.name,
                meta: `${entry.venueCount} ${entry.venueCount === 1 ? 'Venue' : 'Venues'}`,
              }))}
            />
          </section>
        )}

        {venues.length > 0 && (
          <section aria-labelledby="pnm-venues-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Directory Room Signals</span>
              <h2 id="pnm-venues-heading">{metroPage ? `Poker Rooms Near ${placeLabel}` : `Poker Venues In ${placeLabel}`}</h2>
              <p>{metroPage
                ? `The Live Directory Lists No Poker Room In ${city} Itself. These Rooms Are Within ${nearbyRadiusMiles || 60} Miles.`
                : 'Open A Room Profile For Schedules, Games, Venue Details, And Current Discovery Signals.'}</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-listing__grid">
              {cardVenues.map((venue) => <VenueCard key={venue.id} venue={venue} />)}
            </div>

            {/* EVERY ROOM KEEPS A ROAD IN (2026-09-29). The rooms past the
                card limit are printed as rows on the console glass, an
                engraved rule between them, exactly as the standard asks for
                a list of figures. They are server rendered, visible without
                JavaScript, and crawlable: nothing is behind a toggle and
                nothing is dropped. */}
            <DirectoryIndex
              headingId="pnm-venue-index-heading"
              heading={metroPage ? `More Poker Rooms Near ${placeLabel}` : `Every Other Poker Venue In ${placeLabel}`}
              items={indexVenues.map((venue) => ({
                href: `/hub/venues/${venue.id}${(venue.commander_enabled || venue.commander_venue_id) ? '?ref=pnm_location' : ''}`,
                name: venue.name,
                meta: [
                  [venue.city, venue.state].filter(Boolean).join(', '),
                  (venue.commander_enabled || venue.commander_venue_id) ? 'Club Commander Live' : null,
                ].filter(Boolean).join(' · '),
              }))}
            />
          </section>
        )}

        {/* Nearby rooms, measured from this city (src/lib/poker-near-me/nearbyRooms.mjs).
            Only rooms within the radius are listed, nearest first; when none
            is that close the page says so instead of listing far-away rooms. */}
        {nearbyVenues.length > 0 && (
          <section aria-labelledby="pnm-nearby-venues-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Regional Coverage</span>
              <h2 id="pnm-nearby-venues-heading">Nearby Poker Rooms In {stateName || stateCode}</h2>
              <p>Rooms Within {nearbyRadiusMiles || 60} Miles Of {city}, Nearest First.</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-listing__grid">
              {nearbyVenues.map((venue) => <VenueCard key={venue.id} venue={venue} />)}
            </div>
          </section>
        )}
        {siblingCities.length > 0 && (
          <section aria-labelledby="pnm-sibling-cities-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Same State</span>
              <h2 id="pnm-sibling-cities-heading">Other Cities With Poker Rooms In {stateName || stateCode}</h2>
              <p>Each Link Opens A City Page Built From Real Directory Rows.</p>
            </PokerNearMePanelShell>
            <DirectoryIndex
              headingId="pnm-sibling-cities-index-heading"
              items={siblingCities.slice(0, 16).map((entry) => ({
                href: entry.href,
                name: entry.name,
                meta: `${entry.venueCount} ${entry.venueCount === 1 ? 'Venue' : 'Venues'}`,
              }))}
            />
          </section>
        )}
        {nearbyStates.length > 0 && (
          <section aria-labelledby="pnm-nearby-states-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Nearby States</span>
              <h2 id="pnm-nearby-states-heading">Nearby States With Poker Rooms</h2>
              <p>Only Neighboring States That Currently Hold At Least One Listed Room Appear Here.</p>
            </PokerNearMePanelShell>
            <DirectoryIndex
              headingId="pnm-nearby-states-index-heading"
              items={nearbyStates.map((entry) => ({
                href: entry.href,
                name: entry.name,
                meta: `${entry.venueCount} ${entry.venueCount === 1 ? 'Venue' : 'Venues'}`,
              }))}
            />
          </section>
        )}

        {city && !metroPage && nearbyRadiusMiles && nearbyVenues.length === 0 && (
          <section aria-labelledby="pnm-nearby-venues-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Regional Coverage</span>
              <h2 id="pnm-nearby-venues-heading">No Other Poker Rooms Within {nearbyRadiusMiles} Miles</h2>
              <p>
                No Other Listed Room Is Within {nearbyRadiusMiles} Miles Of {city}.{' '}
                <Link href={stateCanonical.replace('https://smarter.poker', '')}>Browse Every Room In {stateName || stateCode}</Link>.
              </p>
            </PokerNearMePanelShell>
          </section>
        )}


        {/* Search-intent pages for this place that exist right now
            (intentPages.mjs): games by state, cheap and weekend tournaments. */}
        <DirectoryIndex
          headingId="pnm-location-searches-heading"
          heading={`Popular Poker Searches In ${placeLabel}`}
          items={searchLinks}
        />

        {city && extras && (
          <section aria-labelledby="pnm-city-extras-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>This Area</span>
              <h2 id="pnm-city-extras-heading">Tournaments, Home Games And Clubs Near {city}</h2>
              <p>These Lists Come From Published Room Schedules, Public Home Games And Opted In Clubs. Nothing Here Is Invented.</p>
            </PokerNearMePanelShell>
            {(extras.weekendTournaments || []).length > 0 ? (
              <DirectoryIndex
                headingId="pnm-city-weekend-heading"
                heading={`Poker Tournaments This Weekend In ${city}`}
                items={(extras.weekendTournaments || []).slice(0, 8).map((row) => ({
                  href: `/hub/venues/${row.venue_id}`,
                  name: row.tournament_name,
                  meta: `${row.venue_name}${row.buy_in ? ` · $${row.buy_in} Buy-In` : ''}`,
                }))}
              />
            ) : (
              <p>No Published Weekend Tournament Is On File For {city} Right Now. <Link href={`${currentPath}/this-weekend`}>See Upcoming Tournaments</Link>.</p>
            )}
            {(extras.homeGames || []).length > 0 ? (
              <DirectoryIndex
                headingId="pnm-city-home-games-heading"
                heading={`Public Home Games In ${city}`}
                items={(extras.homeGames || []).map((game) => ({
                  href: game.href,
                  name: game.name,
                  meta: [game.city, game.state].filter(Boolean).join(', '),
                }))}
              />
            ) : (
              <p>No Public Home Game Lists {city} Today. Public Pages Show City And State Only.</p>
            )}
            {(extras.clubs || []).length > 0 ? (
              <DirectoryIndex
                headingId="pnm-city-clubs-heading"
                heading="Public Online Poker Clubs"
                items={(extras.clubs || []).slice(0, 8).map((club) => ({
                  href: club.href,
                  name: club.name,
                  meta: club.memberCount ? `${club.memberCount} Members` : 'Public Club',
                }))}
              />
            ) : (
              <p>No Public Club Has Opted Into The Directory Yet.</p>
            )}
          </section>
        )}

        {conversionCta && (
          <div style={{ margin: '20px 0' }}>
            {conversionCta}
          </div>
        )}

        {/* Conversational Search & People Also Ask Enrichment */}
        {locationFaqJsonLd?.mainEntity?.length > 0 && (
          <section aria-labelledby="pnm-location-faq-heading">
            <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
              <span>Local Search Intelligence</span>
              <h2 id="pnm-location-faq-heading">Frequently Asked Questions: {placeLabel} Poker</h2>
              <p>Key Facts, Poker Room Details, And Game Regulations For {placeLabel}.</p>
            </PokerNearMePanelShell>
            <div className="pnm-location-faq__list" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
              {locationFaqJsonLd.mainEntity.map((item, idx) => (
                <article key={idx} className="pnm-location-faq__item pnm-question">
                  <h3>{item.name}</h3>
                  <p>{item.acceptedAnswer.text}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Side-By-Side Room Comparisons & Versus Analysis */}
        <section aria-labelledby="pnm-location-compare-heading">
          <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
            <span>High-Intent Comparisons</span>
            <h2 id="pnm-location-compare-heading">Side-By-Side Room Comparisons</h2>
            <p>Compare Major Cardrooms And Regional Hubs Side By Side Across Stakes, Tables, And Amenities.</p>
          </PokerNearMePanelShell>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginTop: '16px' }}>
            <PokerNearMePanelShell style={{ padding: '20px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#ffffff' }}>
                <Link href="/compare/bellagio-vs-aria-poker" style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                  Bellagio Vs Aria Poker Room
                </Link>
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Compare Las Vegas Strip Heavyweights On Tables, {"Bobby's"} Room, High Roller Tournaments And Amenities.
              </p>
            </PokerNearMePanelShell>
            <PokerNearMePanelShell style={{ padding: '20px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#ffffff' }}>
                <Link href="/compare/commerce-casino-vs-the-bicycle-hotel-poker" style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                  Commerce Casino Vs The Bicycle Hotel Poker
                </Link>
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Los Angeles Cardroom Giants Analyzed By Table Count, Collection Structure, And Livestreaming.
              </p>
            </PokerNearMePanelShell>
            <PokerNearMePanelShell style={{ padding: '20px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#ffffff' }}>
                <Link href="/compare/best-poker-rooms-in-las-vegas" style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                  Best Poker Rooms In Las Vegas
                </Link>
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Nevada Cash Game Action, Comps, Daily Tournaments And Room Selections Across The Strip.
              </p>
            </PokerNearMePanelShell>
            <PokerNearMePanelShell style={{ padding: '20px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#ffffff' }}>
                <Link href="/compare/best-poker-rooms-in-texas" style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                  Best Poker Rooms In Texas
                </Link>
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Rake-Free Social Clubs In Austin, Dallas, And Houston: Membership Models And Hourly Seat Rentals.
              </p>
            </PokerNearMePanelShell>
            <PokerNearMePanelShell style={{ padding: '20px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', color: '#ffffff' }}>
                <Link href="/poker-rooms/near-airport" style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                  Poker Rooms Near Major U.S. Airports
                </Link>
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Top Airport Cardrooms Near Las Vegas (LAS) And Baltimore-Washington (BWI) For Traveling Players.
              </p>
            </PokerNearMePanelShell>
          </div>
        </section>

        {directoryCount === 0 && (
          <section className="pnm-empty-state" aria-labelledby="pnm-empty-title" data-testid="pnm-location-zero-room-fallback">
            <h2 id="pnm-empty-title">No Venue Profiles Found Yet</h2>
            <p>Try The Live Map, Browse Local Home Games, Or Play Online In Club Arena While The Directory Expands.</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '12px' }}>
              <Link href="/hub/poker-near-me/map">Explore The Map</Link>
              <Link href="/hub/home-games">Browse Home Games</Link>
              <a href="/hub/club-arena">Play Online In Club Arena</a>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
