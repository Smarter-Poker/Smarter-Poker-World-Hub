/**
 * A card for the poker desk (owner order 2027-01-02): a player points a phone at it and is one tap
 * from saying how many tables are going, and the staff can fix their own hours and stakes.
 * ?venue=24 prints one room twice on a page. With no room, every listed room around the launch city.
 */
import { useState } from 'react';
import Head from 'next/head';
import SEOHead from '../../../src/components/seo/SEOHead';
import { renderQrSvgString } from '../../../src/lib/growth/qrSvg.mjs';
import { inLaunch, LAUNCH, REPORT_DIAMONDS } from '../../../src/lib/poker-near-me/tableReportReward.mjs';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import styles from '../../../src/components/poker-near-me/DeskCard.module.css';

const SITE = 'https://smarter.poker';
/** Where the two codes go. `ref` counts the scan for the room; the page already reads both. */
export const deskLinks = (id) => ({ tables: `${SITE}/hub/venues/${id}?ask=tables&ref=qr_${id}`, fix: `${SITE}/hub/venues/${id}?ask=fix&ref=qr_${id}` });

export async function getServerSideProps({ res, query }) {
  const { createClient } = await import('../../../src/lib/supabaseServerClient');
  const { serviceRoleKeyOrNull } = await import('../../../src/lib/server/serviceRoleKey');
  const { isListedRoom } = await import('../../../src/lib/poker-near-me/listedRooms.mjs');
  const { roomsAround } = await import('../../../src/lib/poker-near-me/tonightNearTown.mjs');
  const { ROOM_IS_SHUT } = await import('../../../src/lib/poker-near-me/usualTables.mjs');
  const asked = String(query?.venue || '');
  const key = serviceRoleKeyOrNull();
  if (!key) { res.statusCode = 503; return { props: { rooms: [] } }; }
  if (asked && !/^[1-9]\d{0,8}$/.test(asked)) return { notFound: true };
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, key);
  const ids = asked ? [Number(asked)] : (await roomsAround(db, LAUNCH, LAUNCH.miles)).map((room) => room.id).slice(0, 60);
  const { data, error } = await db.from('poker_venues')
    .select('id, name, city, state, hours, latitude, longitude, venue_type, is_active, is_suppressed, canonical_venue_id, source, data_quality')
    // in-list: bounded to one room, or sixty around the launch city
    .in('id', ids);
  if (error) { res.statusCode = 503; return { props: { rooms: [] } }; }
  const rooms = (data || []).filter((room) => isListedRoom(room) && !ROOM_IS_SHUT.test(room.hours || ''))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((room) => ({ id: room.id, name: room.name, place: [room.city, room.state].filter(Boolean).join(', '), launch: inLaunch(room) }));
  if (asked && !rooms.length) return { notFound: true };
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  return { props: { rooms } };
}

function Card({ room }) {
  const links = deskLinks(room.id);
  return (
    <article className={styles.card}>
      <p className={styles.room}>{room.name}</p>
      <h2>How Many Tables Are Going?</h2>
      <div className={styles.row}>
        <div className={styles.code} role="img" aria-label={`Code That Opens ${room.name} On Smarter.Poker`} dangerouslySetInnerHTML={{ __html: renderQrSvgString(links.tables, { pixelSize: 210 }) }} />
        <ol>
          <li>Point Your Camera Here.</li>
          <li>Tap Your Game And The Number Of Tables.</li>
          <li>{room.launch ? `Earn ${LAUNCH.diamonds} Diamonds When A Second Player Here Agrees Within An Hour.` : `Earn ${REPORT_DIAMONDS} Diamonds When A Second Player Here Agrees Within An Hour.`}</li>
        </ol>
      </div>
      <div className={styles.staff}>
        <div className={styles.small} role="img" aria-label="Code For Room Staff" dangerouslySetInnerHTML={{ __html: renderQrSvgString(links.fix, { pixelSize: 78 }) }} />
        <p><b>Work Here?</b> Scan This One To Correct Your Hours, Stakes Or Tournaments. Free.</p>
      </div>
      <p className={styles.fine}>Smarter.Poker{room.launch ? ' \u00b7 25 Diamonds Through February 14, 2027, Then 10' : ''} {'\u00b7'} Free Account Needed To Earn {'\u00b7'} Location Checked Once, Never Saved</p>
    </article>
  );
}

export default function DeskCardPage({ rooms }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const single = rooms.length === 1;
  const cards = single ? [rooms[0], rooms[0]] : rooms;
  return (
    <div className={styles.page}>
      <SEOHead title={single ? `Desk Card For ${rooms[0].name}` : 'Poker Desk Cards'} description="A Printable Card For The Poker Desk: Players Scan It To Say How Many Tables Are Going, And Staff Scan It To Correct Hours And Stakes." canonical="/hub/poker-near-me/desk-card" noindex />
      <Head>
        <meta name="color-scheme" content="light" />
        {/* Only the cards go on paper, whatever else the site has floating over the page. */}
        <style>{'@media print{html,body{background:#fff!important}body *{visibility:hidden!important}#main-content,#main-content *{visibility:visible!important}}'}</style>
      </Head>
      <UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} />
      <PokerNearMeFamilyNav />
      <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <header className={styles.top}>
        <h1>{single ? `Desk Card For ${rooms[0].name}` : `Desk Cards For ${rooms.length} Rooms Around ${LAUNCH.city}`}</h1>
        <p>Two Cards To A Page. Print On Plain Or Card Stock, Cut Across The Middle, And Stand One At The Poker Desk.</p>
        <button type="button" onClick={() => window.print()}>Print</button>
      </header>
      {rooms.length ? <main id="main-content" className={styles.sheet}>{cards.map((room, index) => <Card key={index} room={room} />)}</main>
        : <main id="main-content"><p role="status">The Cards Could Not Be Loaded. Please Try Again In A Minute.</p></main>}
    </div>
  );
}
