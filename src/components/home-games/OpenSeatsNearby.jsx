import useOriginPicker from '../../components/poker-near-me/useOriginPicker';
import { manualOnly } from '../../lib/poker-near-me/manualOrigin.mjs';
import { savedDiscovery } from '../../lib/poker-near-me/localDiscovery.mjs';
import { discoverPages, coarsePoint } from '../../lib/home-games/savedSearchMatch.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LOCATION_KEY, nearbyDiscoverUrl, nearbyOpenSeats, savedLocation } from '../../lib/home-games/openSeatsNearby.mjs';
import { viewerHeaders } from '../../lib/home-games/viewerHeaders.mjs';
import styles from './HomeGameLineup.module.css';
import useHomeFeatureSwitches from './useHomeFeatureSwitches';

// Nearby games with an open seat, from the public discovery API. Location
// follows the Home Games directory exactly: a fix that directory saved on this
// device is reused silently, and the browser is asked only when the player
// taps Use My Location. Without a location, or when the request fails, this is
// just a Find More Games link.
// Paused by staff (hg_feature_switches open_seats_nearby): nothing is fetched or shown.
export default function OpenSeatsNearby(props) {
  const switches = useHomeFeatureSwitches();
  return switches.open_seats_nearby ? <OpenSeatsNearbyList {...props} /> : null;
}

function OpenSeatsNearbyList({ exclude = [] }) {
  const [groups, setGroups] = useState(null);
  const [status, setStatus] = useState('idle');
  const excluded = useRef(exclude);
  excluded.current = exclude;
  const request = useRef(0);
  const abort = useRef(null);

  const load = useCallback(async fix => {
    const seq = ++request.current;
    abort.current?.abort();
    const control = new AbortController();
    abort.current = control;
    setStatus('loading');
    try {
      const found = await discoverPages(async offset => {
      const reply = await fetch(nearbyDiscoverUrl(fix) + '&offset=' + offset, { signal: control.signal, headers: viewerHeaders() });
      if (!(reply.headers.get('content-type') || '').includes('application/json')) throw new Error('Unavailable');
      const body = await reply.json();
      if (!reply.ok || !body.success || !Array.isArray(body.groups)) throw new Error('Unavailable');
      return body;
      }, rows => nearbyOpenSeats(rows, { exclude: excluded.current }).length >= 5);
      if (seq !== request.current) return;
      setGroups(found);
      setStatus('ready');
    } catch (e) {
      if (e?.name === 'AbortError' || seq !== request.current) return;
      setGroups(null);
      setStatus('unavailable');
    }
  }, []);

  useEffect(() => {
    let fix = null;
    try { fix = manualOnly() ? savedDiscovery() : savedLocation(localStorage.getItem(LOCATION_KEY)); } catch { /* Storage Blocked. */ }
    if (fix) load(fix);
    else if (!manualOnly() && (typeof navigator === 'undefined' || !('geolocation' in navigator))) setStatus('unavailable');
    return () => { request.current++; abort.current?.abort(); };
  }, [load]);

  const origin = useOriginPicker(null, load);
  function locate() {
    if (manualOnly()) return origin.open();
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) { setStatus('unavailable'); return; }
    const seq = ++request.current;
    setStatus('loading');
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (seq !== request.current) return;
        // Round before storage and discovery, as /hub/home-games does.
        const fix = coarsePoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (!fix) { setStatus('unavailable'); return; }
        try { localStorage.setItem(LOCATION_KEY, JSON.stringify({ ...fix, time: Date.now() })); } catch { /* Storage Blocked. */ }
        load(fix);
      },
      () => { if (seq === request.current) setStatus('unavailable'); },
      { timeout: 10000, enableHighAccuracy: false, maximumAge: 5 * 60 * 1000 }
    );
  }

  const games = status === 'ready' ? nearbyOpenSeats(groups, { exclude }) : [];
  return <section aria-label="Open Seats Near You" data-open-seats-nearby>
    <h2>Open Seats Near You</h2>
    {status === 'loading' && <p role="status">Checking Nearby Games...</p>}
    {status === 'ready' && !games.length && <p role="status">No Open Seats Nearby Right Now.</p>}
    {games.map(g => <article key={g.id}>
      <h3>{g.name}</h3>
      <p>{g.seats} Open {g.seats === 1 ? 'Seat' : 'Seats'}
        {g.distance != null && ' · ' + (g.distance < 1 ? 'Less Than 1 Mile Away' : g.distance + (g.distance === 1 ? ' Mile Away' : ' Miles Away'))}
        {g.place && ' · ' + g.place}</p>
      <p>{[g.title, g.date, [g.time, g.zone].filter(Boolean).join(' '), g.game].filter(Boolean).join(' · ')}</p>
      <div className={styles.groups}><a href={g.href} aria-label={'View ' + g.name}>View Game</a></div>
    </article>)}
    <div className={styles.groups}>
      {origin.picker}
      {status === 'idle' && (origin.manual
        ? <button type="button" onClick={origin.open}>ZIP Or Pin</button>
        : <button type="button" onClick={locate}>Use My Location</button>)}
      <a href="/hub/home-games/near-me">Find More Games</a>
    </div>
  </section>;
}
