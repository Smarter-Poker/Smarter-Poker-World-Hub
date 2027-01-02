import { tournamentPagePath } from '../../../lib/poker-near-me/tournamentPage.mjs';
import styles from './ManualSearch.module.css';
import React from 'react';
import { localRows, milesFrom } from '../../../lib/poker-near-me/localDiscovery.mjs';
import { lobbyCaps, travelMinutes, lobbyProfileKey, lobbyPreferences, prioritizeCash, cashPicks, playingToday, upcomingPicks, eligibleRoom, eligibleTournament, defaultLobbyChoices, rememberMyGame, askedMyGame, nowAskedMyGame, getVenueOpenStatus } from '../../../lib/poker-near-me/lobbyGames.mjs';
import { bestEntry } from '../../../lib/poker-near-me/worthTheDrive.mjs';
import { atMyStakes, tonightPicks } from '../../../lib/poker-near-me/tonightPick.mjs';
import TonightPick from '../TonightPick';
import PokerIdentityMark from '../PokerIdentityMark';
import { NearbyPokerNights } from '../NearestRooms';
import { AlertPrompt, HowDidItGo } from '../TournamentTogether';
import ArrivalAsk from '../ArrivalAsk';
import { cashGameCountLabel } from '../../../lib/poker-near-me/liveCashGameData';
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
  favorites, signedIn, account, areaReady = true, previewAt, manual, onPin, onPodSelect, liveGps, gpsLoading, onGpsClick, gpsError, locationCity, locationState,
  onManualLocation, savedLocation, savedLocationCity, onUseSavedLocation,
  onSearchBarClick, searchQuery, radius = 50, onRadiusChange, center, tournaments = [], rooms = [], status, roomsLoading, roomsError, onRetry, onClearSearch,
}) {
  const place = [locationCity, locationState].filter(Boolean).join(', ');
  const events = React.useMemo(() => center ? localRows(tournaments, center, radius) : [], [tournaments, center, radius]);
  const nearby = React.useMemo(() => center ? localRows(rooms, center, radius)
    .map(room => ({room, miles:milesFrom(center,room)}))
    .sort((a,b) => a.miles - b.miles).map(item=>item.room) : [], [rooms,center,radius]);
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
  const profileKey = lobbyProfileKey(account);
  const [profile, setProfile] = React.useState(null);
  const choices = profile?.key === profileKey ? profile.choices : defaultLobbyChoices;
  const [storageError, setStorageError] = React.useState(false);
  React.useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(profileKey) || 'null');
      const own = lobbyPreferences(saved,account);
      setProfile({key:profileKey,choices:own});
      rememberMyGame(own);
      setStorageError(false);
    } catch { setStorageError(true); }
  }, [profileKey,account]);
  function setChoices(next) {
    const clean = lobbyPreferences(next,account);
    setProfile({key:profileKey,choices:clean});
    rememberMyGame(clean);
    setMoreCash(false);
    setMoreStarts(false);
    try {
      if (next === defaultLobbyChoices) window.localStorage.removeItem(profileKey);
      else window.localStorage.setItem(profileKey,JSON.stringify(clean));
      setStorageError(false);
    } catch { setStorageError(true); }
  }
  // Asked once, only of somebody who has never said. Changing the filters answers it too.
  const [asking, setAsking] = React.useState(false);
  React.useEffect(() => { setAsking(!askedMyGame()); }, []);
  const active = Object.keys(defaultLobbyChoices).filter(key=>choices[key] !== defaultLobbyChoices[key]).length;
  React.useEffect(() => { if (asking && active) { nowAskedMyGame(); setAsking(false); } }, [asking, active]);
  const [expanded, setExpanded] = React.useState(false);
  const [moreCash, setMoreCash] = React.useState(false);
  const [moreStarts, setMoreStarts] = React.useState(false);
  function changeChoice(key, value) {
    setChoices({...choices,[key]:value});
  }
  const eligible = nearby.filter(room=>eligibleRoom(room,choices,favorites,now));
  const cash = prioritizeCash(cashPicks(eligible, searchQuery, now, choices.game).filter(({labels}) => labels.some(label => atMyStakes(label, choices.stakes))), choices.live);
  const matchingRooms = new Set(cash.map(item=>item.room));
  const tonight = React.useMemo(() => playingToday(events, searchQuery, now), [events, searchQuery, now]);
  const isToday = (listing) => tonight.some(({row}) => row === listing);
  // Today's, soonest to close first, and then the days after it.
  const starts = React.useMemo(() => {
    const today = new Set(tonight.map(({row}) => row));
    return [...tonight, ...upcomingPicks(events, searchQuery, now).filter(({row}) => !today.has(row))];
  }, [events, searchQuery, now, tonight]);
  // The rooms a player saved come first, with tonight's next start at each.
  const mine = nearby.filter(room => favorites?.['venue-'+room.id]).slice(0,2);
  const evening = new Date(now).getHours() >= 15;
  const soonest = starts.filter(entry=>eligibleTournament(entry,choices,favorites,now));
  // A player sent here from a club lobby sees the best nearby tournament of the day first.
  const best = center ? bestEntry(soonest.filter(({row}) => tonight.some(item => item.row === row)), center, new Date(now)) : null;
  const picks = best ? [best.entry, ...soonest.filter(entry => entry !== best.entry)] : soonest;
  // One answer, once. Rooms and tournaments arrive separately, and the pick used to change, and the
  // page to jump, as each did. It waits for both, for six seconds at most, and never waits again.
  const [settled, setSettled] = React.useState(false);
  const waiting = !settled && !previewAt && (roomsLoading || status === 'loading');
  React.useEffect(() => {
    if (!center || settled) return undefined;
    const timer = setTimeout(() => setSettled(true), waiting ? 6000 : 0);
    return () => clearTimeout(timer);
  }, [center, settled, waiting]);
  const answers = waiting ? [] : tonightPicks({rooms:nearby, tonight, choices, favorites, center, now});
  const expandTo = [10,25,50,100,150].find(value => value > Number(radius));
  const venues = eligible.filter(room=>(!choices.live && choices.game==='ALL' && choices.stakes==='ANY') || matchingRooms.has(room)).filter(room => !searchQuery || [room.name, room.city, room.state].join(' ').toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const shortcuts = [['livegames','Cash',0],['calendar','Tournaments',1],['nearme','Venues',2]];
  if (!areaReady) return <div className={`pnm-nearby ${styles.waiting}`} data-area-loading="true">
    {/* What a first visit gets, in the same place and with the same picture, so the page's largest part is in its first paint. */}
    <div className={`pnm-feature ${styles.search}`} role="status"><strong>Find Nearby Poker</strong>Checking Your Area…</div>
  </div>;
  return (
    <div className="pnm-nearby" data-area-loading={center && waiting ? 'true' : undefined}>
      <div className="pnm-location-bar">
        <button type="button" onClick={manual ? onPin : onGpsClick} disabled={gpsLoading} aria-label={manual ? "Drop a pin" : "Use GPS location"}><DiscoveryArt index={15}/></button>
        <button type="button" onClick={onManualLocation}>{gpsLoading ? 'Locating…' : center ? place || 'Current Location' : manual ? 'Enter ZIP Code' : 'Choose Location'}</button>
        <select aria-label="Search radius" value={radius} onChange={e => onRadiusChange(Number(e.target.value))}>
          {[...new Set([10,25,50,100,150,radius])].sort((a,b) => a-b).map(r => <option key={r} value={r}>{r} Mi</option>)}
        </select>
        <button type="button" onClick={onSearchBarClick} aria-label={searchQuery || 'Search Venues, Tours, Series'}><DiscoveryArt index={14}/></button>
      </div>
      {gpsError && <p className="pnm-gps-status" role={gpsLoading ? "status" : "alert"}>{gpsError}</p>}
      {center && !gpsLoading && !manual && <p className={styles.areaActions} role="group" aria-label="Your Area">
        {liveGps && <span>Live GPS · Updates While Open</span>}
        <button type="button" onClick={() => onGpsClick({disable:liveGps})}>
          {liveGps ? 'Stop GPS' : 'Use Live GPS'}
        </button>
      </p>}
      {/* About a trip the player already made, so they need no chosen area: coming from a room's own page picks none. */}
      <ArrivalAsk/>
      <HowDidItGo/>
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
        <TonightPick picks={answers} choices={choices} evening={evening} radius={radius} changing={expanded}
          checking={waiting || roomsLoading || status === 'loading'} onChangeGame={()=>setExpanded(v=>!v)}
          onSayGame={asking ? (game) => { nowAskedMyGame(); setAsking(false); setChoices({...defaultLobbyChoices, ...game}); } : undefined}/>
      <section className={styles.filters} id="nearby-game-filters" hidden={!expanded} aria-label="My Game">
        <label>I Play
          <select value={choices.kind} onChange={e=>changeChoice('kind',e.target.value)}>
            <option value="ANY">Cash And Tournaments</option><option value="CASH">Cash Games</option><option value="TOURNAMENT">Tournaments</option>
          </select>
        </label>
        <label>Game
          <select value={choices.game} onChange={e=>changeChoice('game',e.target.value)}>
            <option value="ALL">All Games</option><option value="NLH">NLH</option>
            <option value="PLO">PLO</option><option value="MIXED">Mixed And Stud</option>
          </select>
        </label>
        <label>Cash Stakes
          <select value={choices.stakes} onChange={e=>changeChoice('stakes',e.target.value)}>
            <option value="ANY">Any Stakes</option><option value="LOW">$1/$3 And Under</option>
            <option value="MID">$2/$5</option><option value="HIGH">$5/$10 And Up</option>
          </select>
        </label>
        <label>Tournament Buy-In
          <select value={choices.cap} onChange={e=>changeChoice('cap',Number(e.target.value))}>
            <option value={0}>Any Buy-In</option>
            {lobbyCaps.map(value=><option key={value} value={value}>Up To ${value}</option>)}
          </select>
        </label>
        <label>Time To Get There
          <select value={choices.lead} onChange={e=>changeChoice('lead',Number(e.target.value))}>
            <option value={0}>All Starts</option>
            {travelMinutes.map(value=><option key={value} value={value}>{value} Min</option>)}
          </select>
        </label>
        <button type="button" aria-pressed={choices.live} onClick={()=>changeChoice('live',!choices.live)}>Confirmed Live Cash Only</button>
        <button type="button" aria-pressed={choices.open} onClick={()=>changeChoice('open',!choices.open)}>Cash Rooms Open Now</button>
        {signedIn && <button type="button" aria-pressed={choices.saved} onClick={()=>changeChoice('saved',!choices.saved)}>Saved Venues Only</button>}
        <button type="button" onClick={()=>setChoices(defaultLobbyChoices)}>Clear My Game</button>
        <small>{storageError ? 'Your Game Could Not Be Saved On This Device.' : 'Your Game Is Remembered On This Device.'} Travel Time Is Your Estimate. Starts Use Each Room’s Local Time.</small>
      </section>
        {!waiting && <>
        {mine.length>0 && <div data-testid="my-rooms"><h2>Your Rooms <a href="/hub/poker-near-me/saved">All Saved</a></h2>
          {mine.map(room => {
            const next = tonight.find(({row}) => String(row.venue_id) === String(room.id));
            return <a className="pnm-pick pnm-game" key={room.id} href={venueLink(room)}>
              <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={44}/>
              <span><strong>{room.name}</strong>{next ? `${next.row.start_time}${next.row.buy_in ? ' \u00b7 $'+next.row.buy_in : ''} Tournament Today` : 'No More Tournaments Today'}</span>
              <span className="pnm-facts"><b>{distance(room)}</b>{cashGameCountLabel(room.live_data)}</span>
            </a>;
          })}</div>}
        <h2>Cash Games <a href="/hub/poker-near-me/live-games">All Cash</a></h2>
        {cash.slice(0,moreCash ? 20 : 2).map(({room, labels, status: report}) =>
          <a className="pnm-pick pnm-game" key={room.id} href={venueLink(room)}>
            <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={44}/>
            <span><strong>{labels.slice(0,2).join(' · ')}</strong>{room.name}</span>
            <span className="pnm-facts"><b>{distance(room)}</b>{report}
              {report !== 'Listed' && !room.live_data.is_simulated && <small style={{display:"block"}}>{Math.max(0,Math.floor((now-Date.parse(room.live_data.last_activity_updated || room.live_data.last_updated))/60000))} Min Ago</small>}</span>
          </a>)}
        {cash.length>2 && <button className={styles.more} type="button" aria-expanded={moreCash} onClick={()=>setMoreCash(!moreCash)}>{moreCash ? 'Show Fewer Cash Games' : 'See More Cash Games'}</button>}
        {(!cash.length || roomsError) && <p role="status">{roomsLoading ? 'Checking Nearby Rooms…' : roomsError ? 'Cash Listings Unavailable' : choices.live ? 'No Confirmed Live Cash Games Within '+radius+' Mi. Turn Off Live Only To Include Listed Games.' : 'No Matching Cash Listings Within '+radius+' Mi'}</p>}
        <h2>{!isToday(picks[0]?.row) ? 'Next Tournaments' : evening ? 'Playing Tonight' : 'Playing Today'} <a href="/hub/events-calendar">Calendar</a></h2>
        {picks.slice(0,moreStarts ? 20 : 3).map(({row, date, time, at, actBy = at, closes}, i) =>
          <React.Fragment key={row.id || [row.venue_id,date,time,row.tournament_name].join('-')}>
          {/* A later day never sits under today's heading. */}
          {i>0 && !isToday(row) && isToday(picks[i-1].row) && <h2>Coming Up</h2>}
          <a className="pnm-pick pnm-game"
            href={tournamentPagePath(row.id) && !row.is_home_game ? tournamentPagePath(row.id) : row.venue_id && !row.is_home_game ? '/hub/venues/'+encodeURIComponent(row.venue_slug || row.venue_id) : '/hub/events-calendar'}>
            <PokerIdentityMark src={getVenueLogoUrl(row)} name={row.venue_name} size={44}/>
            <span><strong>{Number(row.buy_in) > 0 && !String(row.tournament_name || '').includes('$'+row.buy_in) ? '$'+row.buy_in+' ' : ''}{row.tournament_name || row.game_type || 'Tournament'}</strong>
              {row.venue_name} · {distance(row)}
              {row === best?.entry.row && <small className={styles.best} data-testid="best-nearby">Best {evening ? 'Tonight' : 'Today'} · ${Number(row.guaranteed).toLocaleString('en-US')} Guaranteed</small>}
              {choices.lead>0 && <small className={styles.deadline}>Leave In {Math.floor((actBy-now)/60000)-choices.lead} Min</small>}</span>
            <span className="pnm-facts"><b>{time}</b>{closes ? 'Late Reg To ' + closes : at-now <= 7200000 ? 'In ' + Math.ceil((at-now)/60000) + ' Min' : date}</span>
          </a></React.Fragment>)}
        {picks.length>3 && <button className={styles.more} type="button" aria-expanded={moreStarts} onClick={()=>setMoreStarts(!moreStarts)}>{moreStarts ? 'Show Fewer Starts' : 'See More Starts'}</button>}
        {tonight.length>0 && <a className={styles.more} href={'/hub/daily-tournaments?tonight=1&distance='+radius}>All {tonight.length} You Can Still Enter {evening ? 'Tonight' : 'Today'}</a>}
        {status === 'ready' && <AlertPrompt/>}
        {(!picks.length || status === 'error') && <p role="status">{status === 'loading' ? 'Checking Today’s Schedule…' : status === 'error' ? 'Schedule Unavailable' : 'No Upcoming Tournaments Within '+radius+' Mi'}</p>}
        {active>0 && (!picks.length || !cash.length) && !expanded && <button className={styles.more} type="button" onClick={()=>setChoices(defaultLobbyChoices)}>Clear My Game</button>}
        {expandTo && !roomsError && !roomsLoading && status === 'ready' && (!cash.length || !picks.length) &&
          <button className={styles.expand} type="button" onClick={() => onRadiusChange(expandTo)}>
            Expand Search To {expandTo} Mi
          </button>}
        {(roomsError || status === 'error') && <button type="button" onClick={onRetry}>Retry Listings</button>}
        <NearbyPokerNights center={center} radius={radius}/>
        <h2>Closest Venues <a href="/hub/poker-near-me/map" data-tutorial="map"><DiscoveryArt index={5}/> Map</a></h2>
        {venues.slice(0,4).map(room => <a key={room.id} className="pnm-pick" href={venueLink(room)}>
          <PokerIdentityMark src={getVenueLogoUrl(room)} name={room.name} size={48}/>
          <span><strong>{room.name}</strong>{room.city} · {distance(room)}
            <small className={styles.deadline}>{getVenueOpenStatus(room,new Date(now)).label}</small></span>
        </a>)}
        {!venues.length && !roomsLoading && !roomsError && <p>No Matching Rooms Within {radius} Mi</p>}
        </>}
      </>}
      {!(center && waiting) && <>
      <nav className="pnm-shortcuts" aria-label="Poker Near Me Destinations" data-tutorial="nav">
        {shortcuts.map(([id,label,index]) => <a key={id} href={GRID_HOTSPOTS.find(item=>item.id===id).href}
          data-tutorial-id={'pod-'+id} data-tutorial={TUTORIAL_TARGETS[id]}
          onClick={e => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button===0) { e.preventDefault(); onPodSelect(id); } }}>
          <DiscoveryArt index={index}/>{label}
        </a>)}
      </nav>
      <a className="pnm-pick" href="/hub/daily-tournaments"><DiscoveryArt index={6}/>View Full Schedule</a>
      </>}
    </div>
  );
}
