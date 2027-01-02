/**
 * The first screen of a room's page: what a player came to find out. Its tables now, its stakes,
 * its hours and its next tournament, before anything else (owner order 2027-01-02). These used to
 * start on the third screen, under two banners, two sets of menus and a paragraph of our own words.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { findNextStartingTournament } from '../../lib/poker-near-me/tournamentValue.mjs';
import { stakesLine, venueLiveGameSections } from '../../lib/poker-near-me/venueLiveGameSections.mjs';
import { ROOM_IS_SHUT } from '../../lib/poker-near-me/usualTables.mjs';
import { holidayAt } from '../../lib/poker-near-me/holidayHours.mjs';
import { formatLastChecked } from '../../lib/poker-near-me/venueLastChecked.mjs';
import styles from './RoomAnswer.module.css';

const many = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** { value, note } for the tables tile. An estimate always says "About". */
export function tablesNow(entry, { loading = false, shut = false } = {}) {
  if (shut) return { value: 'None', note: 'Call Before You Go' };
  if (!entry) return loading ? { value: '\u2026', note: 'Checking' } : { value: 'Ask The Room', note: 'No Games Listed Here' };
  const live = venueLiveGameSections(entry);
  if (live.tablesRunning > 0) return { value: many(live.tablesRunning, 'Table'), note: 'Reported By The Room' };
  if (live.tablesEstimated > 0) return { value: `About ${many(live.tablesEstimated, 'Table')}`, note: 'From Its Usual Games' };
  if (live.hasEstimate) return { value: 'Usually None', note: 'At This Hour' };
  return { value: 'Ask The Room', note: 'Games Listed Below' };
}

const dayOf = (minutes, timeZone, now) => {
  const at = new Date(now.getTime() + minutes * 60000);
  const day = (date) => new Intl.DateTimeFormat('en-US', { timeZone: timeZone || undefined, weekday: 'short', month: 'short', day: 'numeric' }).format(date);
  if (day(at) === day(now)) return 'Today';
  if (day(at) === day(new Date(now.getTime() + 86_400_000))) return 'Tomorrow';
  return day(at);
};

/** The next start, in the room's own day. */
export function nextTournament(tournaments, timeZone, now) {
  if (!now) return { value: '\u2026', note: 'Checking' };
  const next = findNextStartingTournament(tournaments, timeZone, now);
  if (!next?.tournament) return { value: 'None Listed', note: 'Ask The Room' };
  const row = next.tournament;
  const money = (amount) => `$${Number(amount).toLocaleString('en-US')}`;
  const detail = [Number(row.buy_in) > 0 && money(row.buy_in), Number(row.guaranteed) > 0 && `${money(row.guaranteed)} Guaranteed`].filter(Boolean).join(' \u00b7 ');
  return { value: next.status === 'late_reg_open' ? 'Still Open' : `${dayOf(next.minutesRemaining, timeZone, now)} ${row.start_time}`, note: detail || row.tournament_name || 'Tournament' };
}

/** Under the hours: the hours themselves, or why not to trust them, and when somebody last checked. */
export function hoursTile(venue, { openStatus, hours, shut, timeZone, now }) {
  if (shut) return { value: 'Check First', note: venue.hours };
  const holiday = now && holidayAt({ ...venue, timezone: timeZone || venue.timezone }, now);
  if (holiday) return { value: 'Call First', note: `${holiday}. Hours May Differ.` };
  const checked = formatLastChecked(venue.last_verified_at, { timeZone, withTime: false });
  const listed = openStatus?.label && hours && !/24/.test(hours) && hours !== openStatus.label ? hours : '';
  const value = openStatus?.label || hours || 'Ask The Room';
  return { value, note: [listed, value === 'Ask The Room' ? 'Not Listed' : checked ? `Checked ${checked.replace(/, \d{4}$/, '')}` : 'Not Checked Yet'].filter(Boolean).join(' \u00b7 ') };
}

function Tile({ label, value, note, href }) {
  const body = <><dt>{label}</dt><dd><strong>{value}</strong><span>{note}</span></dd></>;
  return <div className={styles.tile}>{href ? <a href={href}>{body}</a> : body}</div>;
}

export default function RoomAnswer({ venue, logo, type, entry, loading, openStatus, hours, tournaments, timeZone, crumbs = [], actions }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(new Date());
    const tick = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(tick);
  }, []);
  const shut = ROOM_IS_SHUT.test(venue.hours || '');
  return (
    <section className={styles.room} aria-labelledby="room-name" data-testid="room-answer">
      <div className={styles.who}>
        {logo}
        <div>
          <h1 id="room-name">{venue.name}</h1>
          <p>{[[venue.city, venue.state].filter(Boolean).join(', '), type].filter(Boolean).join(' \u00b7 ')}</p>
        </div>
      </div>
      <dl className={styles.tiles}>
        <Tile label="Tables Now" {...tablesNow(entry, { loading, shut })} href="#room-games" />
        <Tile label="Stakes" {...stakesLine(venue.stakes_cash, entry)} href="#room-games" />
        <Tile label="Hours" {...hoursTile(venue, { openStatus, hours, shut, timeZone, now })} />
        <Tile label="Next Tournament" {...nextTournament(tournaments, timeZone, now)} href="#room-tournaments" />
      </dl>
      <div className={styles.actions}>{actions}</div>
      <nav className={styles.crumbs} aria-label="Breadcrumb">
        <ol>{crumbs.map((crumb) => <li key={crumb.label}>{crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <span aria-current="page">{crumb.label}</span>}</li>)}</ol>
      </nav>
    </section>
  );
}
