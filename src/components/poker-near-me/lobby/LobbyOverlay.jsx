import React from 'react';
import { localRows, milesFrom } from '../../../lib/poker-near-me/localDiscovery.mjs';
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

// 12 clickable areas laid over the single dynamic image, in a 4x3 grid.
// Each entry defines the pod ID that gets opened when the hotspot is tapped.
//
// `href` mirrors POD_ROUTES in pages/hub/poker-near-me/lobby.js. Rendering the
// hotspots as real anchors (instead of bare <button>s) gives crawlers twelve
// followable internal links out of the lobby and gives keyboard/screen-reader
// users a real link target, without changing the visuals: the click handler
// still preventDefaults and routes through the SPA router.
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



function eventTime(value) {
  const time = /^(\d{1,2}):(\d{2})/.exec(value || '');
  if (!time || /am|pm/i.test(value)) return value || 'Time TBA';
  return (Number(time[1]) % 12 || 12) + ':' + time[2] + (Number(time[1]) >= 12 ? ' PM' : ' AM');
}

export default function LobbyOverlay({
  onPodSelect, gpsLoading, onGpsClick, gpsError, locationCity, locationState,
  onManualLocation, savedLocation, savedLocationCity, onUseSavedLocation,
  onSearchBarClick, searchQuery, radius = 50, onRadiusChange, center, tournaments = [], rooms = [], status,
}) {
  const place = [locationCity, locationState].filter(Boolean).join(', ');
  const events = center ? localRows(tournaments, center, radius) : [];
  const nearby = center ? localRows(rooms, center, radius)
    .sort((a,b) => milesFrom(center,a) - milesFrom(center,b)) : [];
  const distance = row => milesFrom(center,row).toFixed(row.is_home_game || row.venue_type === 'home_game' ? 0 : 1) + ' mi';
  const picks = events.map(event => ({
    id: event.id,
    title: [Number(event.buy_in) > 0 ? '$' + event.buy_in : '', event.tournament_name || event.game_type || 'Tournament'].filter(Boolean).join(' '),
    name: event.venue_name, time: eventTime(event.start_time), distance: distance(event),
    logo: getVenueLogoUrl(event),
    href: event.venue_id && /^\d+$/.test(event.venue_id) && !event.is_home_game
      ? '/hub/venues/' + encodeURIComponent(event.venue_slug || event.venue_id) : '/hub/events-calendar',
  }));
  const [feature, ...next] = picks;
  const shortcuts = [['livegames','Cash',0],['calendar','Tournaments',1],['nearme','Venues',2]];
  return (
    <div className="pnm-nearby">
      <div className="pnm-location-bar">
        <button type="button" onClick={onGpsClick} disabled={gpsLoading} aria-label="Use GPS location"><DiscoveryArt index={15}/></button>
        <button type="button" onClick={onManualLocation}>{gpsLoading ? 'Locating…' : center ? place || 'Current Location' : 'Choose Location'}</button>
        <select aria-label="Search radius" value={radius} onChange={e => onRadiusChange(Number(e.target.value))}>
          {[...new Set([10,25,50,100,150,radius])].sort((a,b) => a-b).map(r => <option key={r} value={r}>{r} mi</option>)}
        </select>
        <button type="button" onClick={onSearchBarClick} aria-label={searchQuery || 'Search Venues, Tours, Series'}><DiscoveryArt index={14}/></button>
      </div>
      {gpsError && <p role="alert">{gpsError}</p>}
      {!center && savedLocation && savedLocationCity && <button onClick={onUseSavedLocation}>Use {savedLocationCity}</button>}
      <nav className="pnm-shortcuts" aria-label="Poker Near Me Destinations" data-tutorial="nav">
        {shortcuts.map(([id,label,index]) => <a key={id} href={GRID_HOTSPOTS.find(item=>item.id===id).href}
          data-tutorial-id={'pod-'+id} data-tutorial={TUTORIAL_TARGETS[id]}
          onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button===0) { e.preventDefault(); onPodSelect(id); } }}>
          <DiscoveryArt index={index}/>{label}
        </a>)}
      </nav>
      {!center ? <button className="pnm-feature" onClick={onGpsClick}><strong>Find Nearby Poker</strong>Use GPS Or Choose A City Above</button> :
        feature ? <a className="pnm-feature" href={feature.href}><strong>{feature.title}</strong>
          <span>{feature.name} · {feature.distance}</span><span>Today · {feature.time}</span></a> :
        <p role="status">{status === 'loading' ? 'Checking Today’s Schedule…' : status === 'error' ? 'Schedule Unavailable' : 'No Tournaments Listed Today Within '+radius+' mi'}</p>}
      {center && <>
        <h2>{next.length ? "Nearby Today" : "Nearby Venues"} <a href="/hub/poker-near-me/map"><DiscoveryArt index={5}/> Map</a></h2>
        {next.slice(0,4).map((item,i) => <a key={item.id || i} className="pnm-pick" href={item.href}>
          <PokerIdentityMark src={item.logo} name={item.name} size={48}/>
          <span><strong>{item.title}</strong>{item.name} · {item.distance}</span><time>{item.time}</time>
        </a>)}
        {nearby.length > 0 && next.length > 0 && <h2>Closest Venues</h2>}
        {!nearby.length && !next.length && <p>No Additional Listings Within {radius} mi</p>}
        {nearby.slice(0,4).map(room => <a key={room.id} className="pnm-pick" href={room.detailUrl?.startsWith('/hub/') ? room.detailUrl : '/hub/venues/'+encodeURIComponent(room.slug || room.id)}>
          <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={48}/>
          <span><strong>{room.name}</strong>{room.city} · {distance(room)}</span>
        </a>)}
      </>}
      <a className="pnm-pick" href="/hub/events-calendar"><DiscoveryArt index={6}/>View Full Schedule</a>
    </div>
  );
}
