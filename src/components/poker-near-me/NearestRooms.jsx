/** The three card rooms closest to a player who found no home game. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import PokerIdentityMark from './PokerIdentityMark';
import { getVenueLogoUrl } from './pnm-utils';
import { nearbyRoomsFromAnchor } from '../../lib/poker-near-me/nearbyRooms.mjs';

export default function NearestRooms({ origin }) {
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
        venues: (body?.data || []).filter((room) => room.venue_type !== 'home_game'),
      })))
      .catch(() => { /* the rest of the page stands without it */ });
    return () => controller.abort();
  }, [known, lat, lng]);
  if (!rooms.length) return null;
  return (
    <section className="pnm-nearest-rooms" aria-label="Closest Poker Rooms">
      <h3>Closest Poker Rooms</h3>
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
