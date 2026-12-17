import { useState } from 'react';
import Head from 'next/head';
import { useRequireAuth } from '../../src/lib/authUtils';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import usePokerNights from '../../src/components/home-games/usePokerNights';
import PlayerSchedule from '../../src/components/home-games/PlayerSchedule';
import HomeAlertPreferences from '../../src/components/home-games/HomeAlertPreferences';
import OpenSeatsNearby from '../../src/components/home-games/OpenSeatsNearby';
import { getLocalDateKey, playerSchedule } from '../../src/lib/home-games/playerSchedule.mjs';
import styles from '../../src/components/home-games/HomeGameLineup.module.css';

const filters={
  'Upcoming':()=>true,
  'Tonight':e=>e.status==='in_progress' || e.scheduled_date===getLocalDateKey(e.zone),
  'My Seats':e=>e.spot || e.my_rsvp==='yes',
  'Waiting Lists':e=>e.queue || e.my_rsvp==='waitlist',
  'Friends Tonight':e=>e.friends>0 && (e.status==='in_progress' || e.scheduled_date===getLocalDateKey(e.zone)),
  'Friends Playing':e=>e.friends>0,
  'Past':e=>e.past,
};

function Schedule({userId}) {
  const [focus,open]=useState(null);
  const [tab,choose]=useState('Upcoming');
  const [preferences,select]=useState('');
  const {events,rooms,error,refresh}=usePokerNights(userId);
  if (error) return <div role="alert">Schedule Unavailable. <button onClick={refresh}>Try Again</button></div>;
  if (!events) return <p role="status">Loading Your Schedule...</p>;
  const pending=rooms.filter(g=>g.pending);
  const approved=rooms.filter(g=>!g.pending);
  const upcoming=playerSchedule(events);
  const tabs=Object.fromEntries(Object.entries(filters).map(([label,check])=>
    [label,(label==='Past'?events:upcoming).filter(check)]));
  const items=tabs[tab];
  const next=upcoming.find(e=>e.my_rsvp==='yes' || e.spot)||upcoming.find(e=>e.queue==='offered');
  const offers=upcoming.filter(e=>e.queue==='offered');
  const groups=events.map(e=>({id:e.group_id,club_code:e.club_code}));
  return <>
    {next && <article className={styles.featured}>
      <strong>{next.queue==='offered'?'Your Seat Offer':next.status==='in_progress'?'Playing Now':next.scheduled_date===getLocalDateKey(next.zone)?'You’re Playing Tonight':'Your Next Game'}</strong>
      <h2>{next.title}</h2>
      <p>{next.name} · {next.scheduled_date} · {next.start_time?.slice(0,5)} {next.zone}</p>
      <p>{next.game_type?.toUpperCase()} {next.stakes} · {next.coming} Coming · {next.friends} {next.friends===1?'Friend':'Friends'} At The Tables</p>
      {next.spot && <p>Table {next.spot.table} · Seat {next.spot.seat}</p>}
      <div className={styles.groups}>
        <button onClick={()=>{choose('Upcoming');open({id:next.id,action:'table'});}}>View Table</button>
        <button onClick={()=>{choose('Upcoming');open({id:next.id,action:'map'});}}>Get Directions</button>
        {next.spot?.status==='reserved' && !next.arrived && <button onClick={()=>{choose('Upcoming');open({id:next.id,action:'eta'});}}>I’m On My Way</button>}
        {next.host_id && next.host_id!==userId && <a href={'/hub/messenger?recipientId='+encodeURIComponent(next.host_id)+'&recipientName=Host'}>Message Host</a>}
      </div>
    </article>}
    {offers.length>0 && <button onClick={()=>choose('Waiting Lists')}>Review Seat Offers · {offers.length}</button>}
    <nav aria-label="My Games" className={styles.row}>
      {Object.keys(filters).map(label=><button key={label} aria-pressed={tab===label}
        onClick={()=>{open(null);choose(label);}}>{label} · {tabs[label].length}</button>)}
      <button onClick={refresh}>Refresh Schedule</button>
    </nav>
    {pending.length>0 && <section><h2>Pending Join Requests</h2>
      {pending.map(g=><p key={g.id}>{g.name} · Awaiting Host Approval</p>)}</section>}
    {!items.length ? <p role="status">No Games In This View.</p> :
      tab==='Past' ? items.map(e=><article key={e.id}><strong>{e.title} · {e.name}</strong><p>{e.scheduled_date} · {e.arrived?'Checked In':'RSVP Sent'}</p></article>) :
      <PlayerSchedule key={tab} events={items} focus={focus} groups={groups} userId={userId} dashboard />}
    <OpenSeatsNearby exclude={rooms.map(g=>g.id)}/>
    {approved.length>0 && <section>
      <h2>My Home Games</h2>
      <div className={styles.groups}>
        {approved.map(g=><a key={g.id} href={g.code?'/home-game/'+encodeURIComponent(g.code):'/hub/commander/home-games/'+encodeURIComponent(g.id)}>{g.name}</a>)}
      </div>
      <h2>Availability And Game Alerts</h2>
      <select aria-label="Choose A Home Game" className={styles.roomSelect} value={preferences}
        onChange={e=>select(e.target.value)}>
        <option value="">Choose A Home Game</option>
        {approved.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      {approved.some(g=>g.id===preferences) && <HomeAlertPreferences key={preferences} groupId={preferences}/>}
    </section>}
  </>;
}

export default function MyPokerNights() {
  const {user,checking}=useRequireAuth('/hub/my-poker-nights');
  const [menu,toggle]=useState(false);
  return <>
    <Head><title>My Poker Nights | Smarter.Poker</title><meta name="robots" content="noindex,nofollow"/></Head>
    <UniversalHeader pageDepth={1} onBackClick={()=>window.location.assign('/hub')} onMenuClick={()=>toggle(true)}/>
    <HamburgerMenu isOpen={menu} onClose={()=>toggle(false)} user={user}/>
    <main className={styles.nights}>
      <header>
        <h1>My Poker Nights</h1>
        <a href="/hub/home-games">Find Nearby Games</a>
      </header>
      {checking || !user ? <p role="status">Checking Your Account...</p> : <Schedule key={user.id} userId={user.id}/>}
    </main>
  </>;
}
