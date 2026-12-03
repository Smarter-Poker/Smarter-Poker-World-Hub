/**
 * A search-intent landing page: rooms with one game in one state, or the
 * tournaments one state or city runs in a window (intentPages.mjs). Server
 * rendered from the page's props; nothing on it waits for JavaScript.
 */
import { useState } from 'react';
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
  breadcrumbs = [],
  rooms = null,
  tournaments = null,
  related = [],
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const schema = buildIntentPageSchema({ title, description, canonical, breadcrumbs, rooms, tournaments });
  return (
    <div className="pnm-location-listing" data-pnm-intent-page="true">
      <SEOHead title={title} description={description} canonical={canonical} />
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
        </PokerNearMePanelShell>

        {Array.isArray(rooms) && (
          <section aria-labelledby="pnm-intent-rooms-heading">
            <h2 id="pnm-intent-rooms-heading">Poker Rooms</h2>
            <ul className="pnm-location-index__list">
              {rooms.map((room) => (
                <li key={room.id}>
                  <Link href={`/hub/venues/${room.id}`} className="pnm-location-index__link">
                    <span className="pnm-location-index__name">{room.name}</span>
                    <span className="pnm-location-index__where">
                      {[room.city, room.state].filter(Boolean).join(', ')}
                      {Array.isArray(room.games_offered) && room.games_offered.length
                        ? ` | ${room.games_offered.join(', ')}`
                        : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {Array.isArray(tournaments) && groupByDate(tournaments).map(([date, rows]) => (
          <section key={date} aria-labelledby={`pnm-intent-day-${date}`}>
            <h2 id={`pnm-intent-day-${date}`}>{formatIntentDate(date)}</h2>
            <ul className="pnm-location-index__list">
              {rows.map((row) => (
                <li key={`${row.venue_id}-${row.start_time}-${row.tournament_name}-${date}`}>
                  <div className="pnm-location-index__link" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <Link href={`/hub/venues/${row.venue_id}`} style={{ textDecoration: 'none', color: 'inherit', flex: 1, minWidth: 200 }}>
                      <span className="pnm-location-index__name" style={{ display: 'block' }}>
                        {formatIntentTime(row.start_time)} | {row.tournament_name}
                      </span>
                      <span className="pnm-location-index__where" style={{ display: 'block' }}>
                        {formatBuyIn(row.buy_in)} | {row.venue_name}{row.city ? `, ${row.city}` : ''}
                      </span>
                    </Link>
                    <a
                      href={`/api/social/calendar-ics?title=${encodeURIComponent(row.tournament_name || 'Poker Tournament')}&date=${encodeURIComponent(String(date || '').slice(0, 10))}&time=${encodeURIComponent(String(row.start_time || ''))}&venue=${encodeURIComponent(row.venue_name || '')}&city=${encodeURIComponent(row.city || '')}`}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 8,
                        border: '1px solid #334155',
                        background: '#0F172A',
                        color: '#38BDF8',
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Add To Calendar (.ICS)
                    </a>
                  </div>
                </li>
              ))}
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
