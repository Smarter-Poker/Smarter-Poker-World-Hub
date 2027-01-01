import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PokerIdentityMark from './PokerIdentityMark';
import { getVenueLogoUrl } from './pnm-utils';
import { coarsePoint } from '../../lib/home-games/savedSearchMatch.mjs';
import { nearbyRoomsFromAnchor } from '../../lib/poker-near-me/nearbyRooms.mjs';

/** How the nightly collector and our own notes say a room is shut. */
export const ROOM_IS_SHUT = /temporarily closed|reported closed|not open yet|permanently closed/i;

/** The three card rooms closest to a player, leaving out one (the closed room they came from) and any that is shut. */
export default function NearestRooms({ origin, without = null, title = 'Closest Poker Rooms' }) {
  const [rooms, setRooms] = useState([]);
  const lat = Number(origin?.lat), lng = Number(origin?.lng);
  const known = origin?.lat != null && origin?.lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  useEffect(() => {
    setRooms([]);
    if (!known) return undefined;
    const controller = new AbortController();
    fetch(`/api/poker/venues?lat=${lat}&lng=${lng}&radius=150&limit=30`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => setRooms(nearbyRoomsFromAnchor({
        anchor: { lat, lng }, maxMiles: 150, limit: 3,
        venues: (body?.data || []).filter((room) => room.venue_type !== 'home_game' && String(room.id) !== String(without) && !ROOM_IS_SHUT.test(room.hours || '')),
      })))
      .catch(() => { /* the rest of the page stands without it */ });
    return () => controller.abort();
  }, [known, lat, lng, without]);
  if (!rooms.length) return null;
  return (
    <section className="pnm-nearest-rooms" aria-label={title}>
      <h3>{title}</h3>
      {rooms.map((room) => (
        <Link key={room.id} href={`/hub/venues/${encodeURIComponent(room.slug || room.id)}`}>
          <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={44} />
          <span><strong>{room.name}</strong>{[room.city, room.state].filter(Boolean).join(', ')}</span>
          <b>{room.distance_mi} Mi</b>
        </Link>
      ))}
    </section>
  );
}

// Five logos to a row and six rows, in the order of ORGANIZER_LOGOS.
const LOGO_SHEET = '/images/home-games/organizer-logos.webp?v=2'; // A browser may hold the old picture: raise the number with every new row.
/** An organizer's logo, cut from the one picture that holds them all. Its name is always printed beside it. */
export function OrganizerMark({ cell, size }) {
  if (!Number.isInteger(cell) || cell < 0 || cell > 29) return null;
  return <span className="pnm-identity-mark" aria-hidden="true" style={{ width: Math.round(size * 1.6), height: size,
    backgroundImage: `url(${LOGO_SHEET})`, backgroundSize: '500% 600%', backgroundPosition: `${(cell % 5) * 25}% ${Math.floor(cell / 5) * 20}%` }} />;
}

const SHOWN = 3;

/** The closest public poker nights and home games a player can call or email, on the Poker Near Me lobby. */
export function NearbyPokerNights({ center, radius }) {
  const from = coarsePoint(center);
  const query = from ? new URLSearchParams({ limit: String(SHOWN), lat: String(from.lat), lng: String(from.lng), radius: String(radius) }).toString() : '';
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    if (!query) return undefined;
    const controller = new AbortController();
    fetch('/api/public/home-games/imported?' + query, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || body?.success !== true || !Array.isArray(body.listings)) throw Error('Unavailable');
        setAnswer({ query, rows: body.listings, total: body.total });
      })
      .catch(() => { if (!controller.signal.aborted) setAnswer({ query, failed: true }); });
    return () => controller.abort();
  }, [query]);
  if (!query) return null;
  const current = answer?.query === query ? answer : null;
  return <>
    <h2>Home Games <a href="/hub/home-games">{current?.total > SHOWN ? 'All ' + current.total + ' Nearby' : 'All Home Games'}</a></h2>
    {current?.rows?.map((row) => {
      // A listing is named "Organizer At Bar, Friday 7:00 PM".
      const cut = row.name.lastIndexOf(', ');
      const [title, when] = cut > 0 ? [row.name.slice(0, cut), row.name.slice(cut + 2)] : [row.name, ''];
      return <a key={row.id} className="pnm-pick pnm-game" href={'/hub/home-games/imported/' + encodeURIComponent(row.id)}>
        <OrganizerMark cell={row.contact?.logo} size={44} />
        <span><strong>{title}</strong>{when}</span>
        <span className="pnm-facts"><b>{row.miles} Mi</b>{row.city}</span>
      </a>;
    })}
    {!current?.rows?.length && <p role="status">{!current ? 'Checking Nearby Home Games…' : current.failed ? 'Home Games Unavailable' : 'No Home Games Within ' + radius + ' Mi'}</p>}
  </>;
}
