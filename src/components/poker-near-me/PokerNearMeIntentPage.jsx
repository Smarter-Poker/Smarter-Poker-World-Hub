/**
 * A search-intent landing page: rooms with one game in one state, or the
 * tournaments one state or city runs in a window (intentPages.mjs). Server
 * rendered from the page's props; nothing on it waits for JavaScript.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../seo/SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import HamburgerMenu from '../ui/HamburgerMenu';
import PokerNearMeFamilyNav from './PokerNearMeFamilyNav';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import { buildIntentPageSchema } from '../../lib/poker-near-me/intentPageSchema.mjs';
import { serializePokerJsonLd } from '../../lib/poker-near-me/structuredData';
import { parseTournamentClock } from '../../lib/poker-near-me/eventSchema.mjs';
import { getClockedOpenStatus } from '../../lib/poker-near-me/openNow.mjs';
import { buildWebcalFeedUrl } from '../../lib/poker-near-me/tournamentValue.mjs';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatIntentDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function formatIntentTime(value) {
  const clock = parseTournamentClock(value);
  if (!clock) return 'Time Not Posted';
  const hour12 = clock.hour % 12 === 0 ? 12 : clock.hour % 12;
  return `${hour12}:${String(clock.minute).padStart(2, '0')} ${clock.hour < 12 ? 'AM' : 'PM'}`;
}

function formatBuyIn(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? `$${amount.toLocaleString('en-US')} Buy-In` : 'Buy-In Not Posted';
}

function groupByDate(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = String(row.event_date || '').slice(0, 10);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()];
}

export default function PokerNearMeIntentPage({
  title,
  description,
  canonical,
  summary,
  geoRegion = null,
  geoPlacename = null,
  breadcrumbs = [],
  rooms = null,
  tournaments = null,
  related = [],
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Null on the server and the first browser render (getClockedOpenStatus).
  const [openClock, setOpenClock] = useState(null);
  useEffect(() => { setOpenClock(new Date()); }, []);
  const [filterText, setFilterText] = useState('');
  const [gtdOnly, setGtdOnly] = useState(false);

  const schema = buildIntentPageSchema({ title, description, canonical, breadcrumbs, rooms, tournaments });

  const normalizedFilter = filterText.trim().toLowerCase();
  const filteredRooms = useMemo(() => {
    if (!Array.isArray(rooms)) return null;
    if (!normalizedFilter) return rooms;
    return rooms.filter((r) => (
      String(r.name || '').toLowerCase().includes(normalizedFilter)
      || String(r.city || '').toLowerCase().includes(normalizedFilter)
    ));
  }, [rooms, normalizedFilter]);

  const filteredTournaments = useMemo(() => {
    if (!Array.isArray(tournaments)) return null;
    return tournaments.filter((row) => {
      if (gtdOnly && !(Number(row.guaranteed) > 0)) return false;
      if (normalizedFilter) {
        const hay = `${row.tournament_name || ''} ${row.venue_name || ''} ${row.city || ''}`.toLowerCase();
        if (!hay.includes(normalizedFilter)) return false;
      }
      return true;
    });
  }, [tournaments, normalizedFilter, gtdOnly]);

  const compareIds = useMemo(() => {
    if (Array.isArray(rooms) && rooms.length >= 2) {
      return rooms.map((r) => String(r.id)).filter((id) => /^\d+$/.test(id)).slice(0, 4);
    }
    if (Array.isArray(tournaments) && tournaments.length > 0) {
      const unique = [...new Set(tournaments.map((t) => String(t.venue_id)).filter((id) => /^\d+$/.test(id)))];
      return unique.length >= 2 ? unique.slice(0, 4) : [];
    }
    return [];
  }, [rooms, tournaments]);

  const calendarFeedPath = useMemo(() => {
    if (!Array.isArray(tournaments) || tournaments.length === 0) return null;
    // A feed has to hold what the page lists and keep going after this week: the page's own rooms
    // when there are twelve or fewer, else its whole state. Under $100 has no such feed.
    if (/under-100/.test(canonical || '')) return null;
    const uniqueIds = [...new Set(tournaments.map((t) => String(t.venue_id)).filter((id) => /^\d+$/.test(id)))];
    const states = new Set(tournaments.map((t) => t.state).filter(Boolean));
    if (!uniqueIds.length || (uniqueIds.length > 12 && states.size !== 1)) return null;
    const qs = new URLSearchParams(uniqueIds.length <= 12 ? { venue_ids: uniqueIds.join(',') } : { state: [...states][0] });
    return `/api/poker/calendar-feed?${qs.toString()}`;
  }, [tournaments, canonical]);

  const ogImage = `https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(title || 'Live Poker Near Me')}&subtitle=${encodeURIComponent(summary || description || '')}&statLabel=${encodeURIComponent(Array.isArray(rooms) ? 'LISTED POKER ROOMS' : 'LIVE TOURNAMENTS')}&statValue=${encodeURIComponent(Array.isArray(rooms) ? `${rooms.length} ROOMS` : `${(tournaments || []).length} EVENTS`)}`;
  const markdownUrl = canonical ? `${canonical}?format=md` : undefined;

  return (
    <div className="pnm-location-listing" data-pnm-intent-page="true">
      <SEOHead
        title={title}
        description={description}
        canonical={canonical}
        ogImage={ogImage}
        geoRegion={geoRegion}
        geoPlacename={geoPlacename}
        markdownUrl={markdownUrl}
      />
      <Head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializePokerJsonLd(schema) }} />
      </Head>
      <UniversalHeader pageDepth={3} onMenuClick={() => setMenuOpen(true)} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />

      <main className="pnm-location-listing__main">
        <nav aria-label="Breadcrumb" className="pnm-intent-breadcrumbs">
          <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 8, listStyle: 'none', padding: 0, margin: '16px 0' }}>
            {breadcrumbs.map((crumb, index) => (
              <li key={crumb.href}>
                {index < breadcrumbs.length - 1
                  ? <Link href={crumb.href}>{crumb.name}</Link>
                  : <span aria-current="page">{crumb.name}</span>}
              </li>
            ))}
          </ol>
        </nav>

        <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
          <span>Poker Near Me</span>
          <h1>{title}</h1>
          <p>{summary}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {compareIds.length >= 2 && (
              <Link
                href={`/hub/poker-near-me/compare?venues=${encodeURIComponent(compareIds.join(','))}`}
                className="pnm-console-cta pnm-console-cta--primary"
                style={{ textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 14px', fontSize: 13 }}
              >
                Compare Top Rooms
              </Link>
            )}
            {calendarFeedPath && (
              <>
                <a
                  href={buildWebcalFeedUrl(calendarFeedPath)}
                  className="pnm-console-cta"
                  style={{ textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 14px', fontSize: 13 }}
                >
                  Subscribe Live Feed
                </a>
                <a
                  href={calendarFeedPath}
                  className="pnm-console-cta"
                  style={{ textDecoration: 'none', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 14px', fontSize: 13 }}
                >
                  Download ICS
                </a>
              </>
            )}
          </div>
        </PokerNearMePanelShell>

        {((Array.isArray(rooms) && rooms.length > 3) || (Array.isArray(tournaments) && tournaments.length > 3)) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: '14px 0' }}>
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (filterText)) { e.preventDefault(); e.stopPropagation(); setFilterText(''); } }}
              placeholder={Array.isArray(rooms) ? 'Filter By Room Or City...' : 'Filter By Room, City, Or Event...'}
              aria-label="Quick Filter"
              style={{
                flex: '1 1 220px',
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid rgba(56, 189, 248, 0.35)',
                background: '#0b1120',
                color: '#f8fafc',
                fontSize: 16,
              }}
            />
            {Array.isArray(tournaments) && (
              <button
                type="button"
                aria-pressed={gtdOnly}
                onClick={() => setGtdOnly((prev) => !prev)}
                className={`pnm-console-cta${gtdOnly ? ' pnm-console-cta--primary' : ''}`}
                style={{ minHeight: 44, padding: '0 14px', fontSize: 13 }}
              >
                {gtdOnly ? 'Guaranteed Only: On' : 'Guaranteed Only'}
              </button>
            )}
          </div>
        )}

        {Array.isArray(filteredRooms) && (
          <section aria-labelledby="pnm-intent-rooms-heading">
            <h2 id="pnm-intent-rooms-heading">Poker Rooms ({filteredRooms.length})</h2>
            <ul className="pnm-location-index__list">
              {filteredRooms.map((room) => {
                const openInfo = getClockedOpenStatus(room, openClock);
                const metaParts = [
                  [room.city, room.state].filter(Boolean).join(', '),
                  (room.commander_enabled || room.commander_venue_id) ? 'Club Commander Live' : null,
                  openInfo && openInfo.state !== 'unknown' ? openInfo.label : null,
                  Number(room.poker_tables) > 0 ? `${room.poker_tables} Tables` : null,
                  Array.isArray(room.games_offered) && room.games_offered.length ? room.games_offered.join(', ') : null,
                ].filter(Boolean);
                return (
                  <li key={room.id}>
                    <Link href={`/hub/venues/${encodeURIComponent(room.slug || room.id)}`} className="pnm-location-index__link">
                      <span className="pnm-location-index__name">{room.name}</span>
                      <span className="pnm-location-index__where">{metaParts.join(' | ')}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {Array.isArray(filteredTournaments) && groupByDate(filteredTournaments).map(([date, rows]) => (
          <section key={date} aria-labelledby={`pnm-intent-day-${date}`}>
            <h2 id={`pnm-intent-day-${date}`}>{formatIntentDate(date)}</h2>
            <ul className="pnm-location-index__list">
              {rows.map((row) => {
                const metaParts = [
                  formatBuyIn(row.buy_in),
                  Number(row.guaranteed) > 0 ? `$${Number(row.guaranteed).toLocaleString('en-US')} GTD` : null,
                  row.structure_speed || null,
                  Number(row.starting_stack) > 0 ? `${Number(row.starting_stack).toLocaleString('en-US')} Chips` : null,
                  Number(row.level_duration_minutes) > 0 ? `${row.level_duration_minutes}m Levels` : null,
                  row.late_registration ? `Late Reg: ${row.late_registration}` : null,
                  `${row.venue_name}${row.city ? `, ${row.city}` : ''}`,
                ].filter(Boolean);
                return (
                  <li key={`${row.venue_id}-${row.start_time}-${row.tournament_name}-${date}`}>
                    <div className="pnm-location-index__link">
                      <Link href={`/hub/venues/${row.venue_id}`} className="pnm-location-index__event">
                        <span className="pnm-location-index__name">
                          {formatIntentTime(row.start_time)} | {row.tournament_name}
                        </span>
                        <span className="pnm-location-index__where">{metaParts.join(' | ')}</span>
                      </Link>
                      <a
                        href={`/api/social/calendar-ics?title=${encodeURIComponent(row.tournament_name || 'Poker Tournament')}&date=${encodeURIComponent(String(date || '').slice(0, 10))}&time=${encodeURIComponent(String(row.start_time || ''))}&venue=${encodeURIComponent(row.venue_name || '')}&city=${encodeURIComponent(row.city || '')}`}
                        className="pnm-console-cta pnm-console-cta--primary"
                      >
                        Add To Calendar (.ICS)
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {related.length > 0 && (
          <section aria-labelledby="pnm-intent-related-heading">
            <h2 id="pnm-intent-related-heading">More Poker Nearby</h2>
            <ul className="pnm-location-index__list">
              {related.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="pnm-location-index__link">
                    <span className="pnm-location-index__name">{link.name}</span>
                    {link.meta ? <span className="pnm-location-index__where">{link.meta}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

export function SparseIntentPage({ state }) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Null on the server and the first browser render (getClockedOpenStatus).
  const [openClock, setOpenClock] = useState(null);
  useEffect(() => { setOpenClock(new Date()); }, []);
  return (
    <div className="pnm-location-listing" data-pnm-intent-page="true">
      <SEOHead title="Poker Schedule Unavailable" noindex />
      <UniversalHeader pageDepth={3} onMenuClick={() => setMenuOpen(true)} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <main className="pnm-location-listing__main">
        <PokerNearMePanelShell as="header" className="pnm-location-listing__section-head">
          <span>Poker Near Me</span>
          <h1>Not Enough Verified Listings</h1>
          <p>We Do Not Have Enough Confirmed Matches For This Page. Check The Room Directory Or Return To Your Nearby Games.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
            <Link className="pnm-console-cta pnm-console-cta--primary" href={`/hub/poker-near-me/in/${state.slug}`}>{state.name} Poker Rooms</Link>
            <Link className="pnm-console-cta" href="/hub/poker-near-me/lobby">My Nearby Games</Link>
          </div>
        </PokerNearMePanelShell>
      </main>
    </div>
  );
}
