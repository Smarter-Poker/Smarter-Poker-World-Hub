/** The closest public poker nights and home games a player can call or email, on the Poker Near Me lobby. */
import React, { useEffect, useState } from 'react';
import PokerIdentityMark from '../poker-near-me/PokerIdentityMark';
import { coarsePoint } from '../../lib/home-games/savedSearchMatch.mjs';

const SHOWN = 3;

export default function NearbyPokerNights({ center, radius }) {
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
        <PokerIdentityMark src={row.contact?.logo} name={row.contact?.organizer} size={44} />
        <span><strong>{title}</strong>{when}</span>
        <span className="pnm-facts"><b>{row.miles} Mi</b>{row.city}</span>
      </a>;
    })}
    {!current?.rows?.length && <p role="status">{!current ? 'Checking Nearby Home Games…' : current.failed ? 'Home Games Unavailable' : 'No Home Games Within ' + radius + ' Mi'}</p>}
  </>;
}
