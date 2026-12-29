import styles from './ManualSearch.module.css';
import React from 'react';
import { localRows, milesFrom } from '../../../lib/poker-near-me/localDiscovery.mjs';
import { cashPicks, upcomingPicks } from '../../../lib/poker-near-me/lobbyGames.mjs';
import PokerIdentityMark from '../PokerIdentityMark';
import { DiscoveryArt } from '../PokerNearMeFamilyNav';
import { getVenueLogoUrl } from '../pnm-utils';

// Spotlight targets for src/tutorials/poker-near-me.js, keyed by hotspot id.
const TUTORIAL_TARGETS = {
  nearme: 'venues',
  livegames: 'live',
  mapview: 'map',
  daily: 'events',
  favorites: 'saved',
  social: 'social',
};

const GRID_HOTSPOTS = [
  // Row 1
  { id: 'nearme', label: 'Poker Near Me', href: '/hub/poker-near-me/venues' },
  { id: 'homegames', label: 'Home Games', href: '/hub/home-games' },
  { id: 'livegames', label: 'Live Games', href: '/hub/poker-near-me/live-games' },
  { id: 'tours', label: 'Poker Tours', href: '/hub/poker-tours' },
  // Row 2
  { id: 'mapview', label: 'Map View', href: '/hub/poker-near-me/map' },
  { id: 'calendar', label: 'Calendar', href: '/hub/events-calendar' },
  { id: 'series', label: 'Poker Series', href: '/hub/poker-near-me/series' },
  { id: 'roadtrip', label: 'Trip Planner', href: '/hub/poker-near-me/roadtrip' },
  // Row 3
  { id: 'daily', label: 'Daily Grind', href: '/hub/daily-tournaments' },
  { id: 'favorites', label: 'Saved Venues', href: '/hub/poker-near-me/saved' },
  { id: 'social', label: 'Friends', href: '/hub/friends' },
  { id: 'alerts', label: 'Tournament Alerts', href: '/hub/poker-near-me/alerts' },
];



function venueLink(room) {
  if (room.detailUrl?.startsWith('/hub/')) return room.detailUrl;
  if (room.is_home_game || room.venue_type === 'home_game') return '/hub/home-games';
  return '/hub/venues/' + encodeURIComponent(room.slug || room.id);
}

export default function LobbyOverlay({
  areaReady = true, previewAt, manual, onPin, onPodSelect, liveGps, gpsLoading, onGpsClick, gpsError, locationCity, locationState,
  onManualLocation, savedLocation, savedLocationCity, onUseSavedLocation,
  onSearchBarClick, searchQuery, radius = 50, onRadiusChange, center, tournaments = [], rooms = [], status, roomsLoading, roomsError, onRetry, onClearSearch,
}) {
  const place = [locationCity, locationState].filter(Boolean).join(', ');
  const events = React.useMemo(() => center ? localRows(tournaments, center, radius) : [], [tournaments, center, radius]);
  const nearby = center ? localRows(rooms, center, radius)
    .sort((a,b) => milesFrom(center,a) - milesFrom(center,b)) : [];
  const distance = row => milesFrom(center,row).toFixed(row.is_home_game || row.venue_type === 'home_game' ? 0 : 1) + ' Mi';
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    if (!center || typeof document === 'undefined') return;
    const tick = () => { if (!document.hidden) setNow(Date.now()); };
    tick();
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange',tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',tick); };
  }, [center]);
  const cash = cashPicks(nearby, searchQuery, now);
  const picks = React.useMemo(() => upcomingPicks(events, searchQuery, now), [events, searchQuery, now]);
  const expandTo = [10,25,50,100,150].find(value => value > Number(radius));
  const venues = nearby.filter(room => !searchQuery || [room.name, room.city, room.state].join(' ').toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const shortcuts = [['livegames','Cash',0],['calendar','Tournaments',1],['nearme','Venues',2]];
  if (!areaReady) return <div className={styles.loading} role="status">Loading Nearby Poker…</div>;
  return (
    <div className="pnm-nearby">
      <div className="pnm-location-bar">
        <button type="button" onClick={manual ? onPin : onGpsClick} disabled={gpsLoading} aria-label={manual ? "Drop a pin" : "Use GPS location"}><DiscoveryArt index={15}/></button>
        <button type="button" onClick={onManualLocation}>{gpsLoading ? 'Locating…' : center ? place || 'Current Location' : manual ? 'Enter ZIP Code' : 'Choose Location'}</button>
        <select aria-label="Search radius" value={radius} onChange={e => onRadiusChange(Number(e.target.value))}>
          {[...new Set([10,25,50,100,150,radius])].sort((a,b) => a-b).map(r => <option key={r} value={r}>{r} Mi</option>)}
        </select>
        <button type="button" onClick={onSearchBarClick} aria-label={searchQuery || 'Search Venues, Tours, Series'}><DiscoveryArt index={14}/></button>
      </div>
      {gpsError && <p className="pnm-gps-status" role={gpsLoading ? "status" : "alert"}>{gpsError}</p>}
      {center && !gpsLoading && <p className="pnm-gps-status" role="status">
        {liveGps ? 'Live GPS · Updates While Open' : 'Fixed Location'}{' '}
        <button type="button" onClick={() => onGpsClick({disable:liveGps})}>
          {manual ? 'Change Area' : liveGps ? 'Stop GPS' : 'Use Live GPS'}
        </button>
      </p>}
      {!center && savedLocation && savedLocationCity && <button onClick={onUseSavedLocation}>Use {savedLocationCity}</button>}
      {searchQuery && <button type="button" className="pnm-query" onClick={onClearSearch}>Clear Search · {searchQuery}</button>}
      {!center && manual ? <div className={`pnm-feature ${styles.search}`}>
        <strong>Find Nearby Poker</strong>
        <button type="button" onClick={onManualLocation}>Enter ZIP Code</button>
        <button type="button" onClick={onPin}>Drop A Pin</button>
      </div> : !center ? <button className="pnm-feature" disabled={gpsLoading} onClick={onGpsClick}>
        <strong>{gpsLoading ? 'Finding Games…' : 'Find Nearby Poker'}</strong>
        Use GPS Or Choose A City Above
      </button> : <>
        {previewAt && <p role="status" className={styles.preview}>Saved Listings · {new Date(previewAt).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})} · {roomsError || status === 'error' ? 'Offline Copy' : 'Refreshing'}</p>}
        <h2>Cash Games <a href="/hub/poker-near-me/live-games">All Cash</a></h2>
        {cash.slice(0,2).map(({room, labels, status: report}) =>
          <a className="pnm-pick pnm-game" key={room.id} href={venueLink(room)}>
            <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={44}/>
            <span><strong>{labels.slice(0,2).join(' · ')}</strong>{room.name}</span>
            <span className="pnm-facts"><b>{distance(room)}</b>{report}
              {report !== 'Listed' && <small style={{display:"block"}}>{Math.max(0,Math.floor((now-Date.parse(room.live_data.last_activity_updated || room.live_data.last_updated))/60000))} Min Ago</small>}</span>
          </a>)}
        {(!cash.length || roomsError) && <p role="status">{roomsLoading ? 'Checking Nearby Rooms…' : roomsError ? 'Cash Listings Unavailable' : 'No Matching Cash Listings Within '+radius+' Mi'}</p>}
        <h2>Next Tournaments <a href="/hub/events-calendar">Calendar</a></h2>
        {picks.slice(0,3).map(({row, date, time, at}) =>
          <a key={row.id || [row.venue_id,date,time,row.tournament_name].join('-')} className="pnm-pick pnm-game"
            href={row.venue_id && !row.is_home_game ? '/hub/venues/'+encodeURIComponent(row.venue_slug || row.venue_id) : '/hub/events-calendar'}>
            <PokerIdentityMark src={getVenueLogoUrl(row)} name={row.venue_name} size={44}/>
            <span><strong>{Number(row.buy_in) > 0 && !String(row.tournament_name || '').includes('$'+row.buy_in) ? '$'+row.buy_in+' ' : ''}{row.tournament_name || row.game_type || 'Tournament'}</strong>
              {row.venue_name} · {distance(row)}</span>
            <span className="pnm-facts"><b>{time}</b>{at-now <= 7200000 ? 'In ' + Math.ceil((at-now)/60000) + ' Min' : date}</span>
          </a>)}
        {(!picks.length || status === 'error') && <p role="status">{status === 'loading' ? 'Checking Today’s Schedule…' : status === 'error' ? 'Schedule Unavailable' : 'No Upcoming Tournaments Within '+radius+' Mi'}</p>}
        {expandTo && !roomsError && !roomsLoading && status === 'ready' && (!cash.length || !picks.length) &&
          <button className={styles.expand} type="button" onClick={() => onRadiusChange(expandTo)}>
            Expand Search To {expandTo} Mi
          </button>}
        {(roomsError || status === 'error') && <button type="button" onClick={onRetry}>Retry Listings</button>}
        <h2>Closest Venues <a href="/hub/poker-near-me/map" data-tutorial="map"><DiscoveryArt index={5}/> Map</a></h2>
        {venues.slice(0,4).map(room => <a key={room.id} className="pnm-pick" href={venueLink(room)}>
          <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={48}/>
          <span><strong>{room.name}</strong>{room.city} · {distance(room)}</span>
        </a>)}
        {!venues.length && !roomsLoading && !roomsError && <p>No Matching Rooms Within {radius} Mi</p>}
      </>}
      <nav className="pnm-shortcuts" aria-label="Poker Near Me Destinations" data-tutorial="nav">
        {shortcuts.map(([id,label,index]) => <a key={id} href={GRID_HOTSPOTS.find(item=>item.id===id).href}
          data-tutorial-id={'pod-'+id} data-tutorial={TUTORIAL_TARGETS[id]}
          onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button===0) { e.preventDefault(); onPodSelect(id); } }}>
          <DiscoveryArt index={index}/>{label}
        </a>)}
      </nav>
      <a className="pnm-pick" href="/hub/daily-tournaments"><DiscoveryArt index={6}/>View Full Schedule</a>
    </div>
  );
}
