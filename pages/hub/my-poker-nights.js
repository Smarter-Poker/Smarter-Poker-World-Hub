import RateGame from '../../src/components/home-games/RateGame';
import { MyHomeGamesData } from '../../src/components/home-games/HostTools';
import { ratingOpen } from '../../src/lib/home-games/reputation.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import { useRequireAuth } from '../../src/lib/authUtils';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import HamburgerMenu from '../../src/components/ui/HamburgerMenu';
import usePokerNights from '../../src/components/home-games/usePokerNights';
import PlayerSchedule from '../../src/components/home-games/PlayerSchedule';
import HomeAlertPreferences from '../../src/components/home-games/HomeAlertPreferences';
import ImHere from '../../src/components/home-games/ImHere';
import HostYourOwn from '../../src/components/home-games/HostYourOwn';
import OpenSeatsNearby from '../../src/components/home-games/OpenSeatsNearby';
import { getLocalDateKey, playerSchedule, keepRegistrations, reviewRegistration, registrationTerms } from '../../src/lib/home-games/playerSchedule.mjs';
import styles from '../../src/components/home-games/HomeGameLineup.module.css';
import { supabase } from '../../src/lib/supabase';
import { MAY_HAVE_CHANGED, isNoAnswer } from '../../src/lib/home-games/keepLastRead.mjs';
import { openInvitations, invitationTitle, invitationDetail, invitationRequest } from '../../src/lib/home-games/myInvitations.mjs';

// Invitations addressed to this player (hg_my_nights.invitations), answered
// through the same hg_lineup_action paths the lineup uses.
function Invitations({list,refresh,blocked,conflicts,changes}) {
  const pending=useRef(false);
  const [busy,setBusy]=useState('');
  const [notice,tell]=useState('');
  const items=openInvitations(list);
  if (!items.length && !notice) return null;
  async function answer(item,choice) {
    const request=invitationRequest(item,choice);
    if (!request || pending.current || blocked || (choice==='accept' && changes.has(item.game))) return;
    if (choice==='accept' && !window.confirm((conflicts.has(item.game)?'Overlaps Another Game You Accepted. ':'')+'Accept '+invitationTitle(item)+'?')) return;
    if (!openInvitations([item]).length) { tell('This Invitation Expired.'); refresh(); return; }
    pending.current=true;
    setBusy(item.id);tell('');
    try {
      const {data,error,status}=await supabase.rpc('hg_lineup_action',request);
      if (error) throw Object.assign(new Error(error.message),{code:error.code,status});
      if (data?.expired) tell('This Offer Expired. Check Your Waiting List.');
      else if (data?.ok!==true) tell('Your Answer Could Not Be Confirmed. Check Your Seat Before Answering Again.');
      else if (choice==='accept' && data.ready===true) tell('Ready To Play. Wait For The Host To Seat You.');
      else tell(choice==='accept'?'Accepted. Your Seat Is Updated.':'Declined.');
    } catch (failure) {
      tell(isNoAnswer(failure) ? 'Your Answer Could Not Be Confirmed. Check Your Seat Before Answering Again.' :
        'This Invitation Changed Or Expired. Your Answer Was Not Recorded.');
    } finally { await refresh(); pending.current=false; setBusy(''); }
  }
  return <section aria-label="Invitations For You">
    <h2>Invitations For You{items.length?' · '+items.length:''}</h2>
    {items.map(i=><article key={i.kind+i.id}>
      <strong>{invitationTitle(i)}</strong>
      {changes.has(i.game) && <p>Review The Game Changes Above Before Accepting.</p>}
      {conflicts.has(i.game) && <p>Overlaps Another Game You Accepted.</p>}
      <p>{invitationDetail(i)}{i.until?' · Answer By '+new Date(i.until).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):''}</p>
      {i.kind==='one_time' ? <a href="/hub/messenger">Open The Invitation In Messenger</a> :
      <div className={styles.groups}>
        <button type="button" disabled={blocked || !!busy || changes.has(i.game)} onClick={()=>answer(i,'accept')}>Accept</button>
        <button type="button" disabled={blocked || !!busy} onClick={()=>answer(i,'decline')}>Decline</button>
      </div>}
    </article>)}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

const filters={
  'Upcoming':()=>true,
  'Tonight':e=>e.status==='in_progress' || e.scheduled_date===getLocalDateKey(e.zone),
  'My Seats':e=>e.spot || e.my_rsvp==='yes',
  'Waiting Lists':e=>e.queue || e.my_rsvp==='waitlist',
  'Friends Tonight':e=>e.friends>0 && (e.status==='in_progress' || e.scheduled_date===getLocalDateKey(e.zone)),
  'Friends Playing':e=>e.friends>0,
  'Conflicts':e=>e.conflict,
  'Past':e=>e.past,
};

function Schedule({userId}) {
  const [focus,open]=useState(null);
  const [tab,choose]=useState('Upcoming');
  const [preferences,select]=useState('');
  const {events,rooms,invitations,error,offline,stale,refresh}=usePokerNights(userId);
  const upcoming=useMemo(()=>playerSchedule(events || []),[events]);
  const [known,review]=useState(()=>new Map());
  useEffect(()=>{
    if (!offline && !stale) review(previous=>keepRegistrations(previous,upcoming));
  },[upcoming,offline,stale]);
  const changes=new Map();
  for (const game of upcoming) {
    const fields=reviewRegistration(known,game);
    if (fields.length) changes.set(game.id,fields);
  }
  if (error) return <div role="alert">Schedule Unavailable. <button onClick={refresh}>Try Again</button></div>;
  if (!events) return <p role="status">Loading Your Schedule...</p>;
  const pending=rooms.filter(g=>g.pending);
  const approved=rooms.filter(g=>!g.pending);
  const tabs=Object.fromEntries(Object.entries(filters).map(([label,check])=>
    [label,(label==='Past'?events:upcoming).filter(check)]));
  const items=tabs[tab];
  const offers=upcoming.filter(e=>!e.spot && e.queue==='offered' && Date.parse(e.deadline)>Date.now());
  const next=upcoming.find(e=>e.spot || (!e.queue && e.my_rsvp==='yes' && e.my_confirmed===true)) ||
    offers[0] || upcoming.find(e=>!e.queue && e.my_rsvp==='yes');
  const checkedInTotal=events.filter(e=>e.past && e.arrived).length;
  const confirmedUpcomingTotal=upcoming.filter(e=>e.spot).length;
  const unassignedTotal=upcoming.filter(e=>!e.spot && !e.queue && e.my_rsvp==='yes' && e.my_confirmed===true).length;
  const showGame=id=>{choose('Upcoming');open({id,action:'table'});};
  const groups=events.map(e=>({id:e.group_id,club_code:e.club_code}));
  return <>
    {offline && <p role="status">Offline. Showing Your Last Schedule, It May Have Changed. Reconnect To Update.</p>}
    {stale && <p role="status">{MAY_HAVE_CHANGED}</p>}
    <section aria-label="My Attendance Summary" className={styles.row}>
      <span>{checkedInTotal} Checked-In {checkedInTotal===1?'Night':'Nights'}</span>
      <span>{approved.length} Active {approved.length===1?'Group':'Groups'}</span>
      <span>{confirmedUpcomingTotal} Assigned {confirmedUpcomingTotal===1?'Seat':'Seats'}</span>
      {unassignedTotal>0 && <span>{unassignedTotal} Confirmed Without A Seat Assignment</span>}
    </section>
    {upcoming.filter(game=>changes.has(game.id)).map(game=><article key={game.id} className={styles.featured}>
      <strong role="alert">Game Details Changed · {game.title}</strong>
      <p>{changes.get(game.id).join(' · ')}</p>
      <p>{game.name} · {game.scheduled_date} · {game.start_time?.slice(0,5)} {game.zone}</p>
      <p>{game.game_type?.toUpperCase()} {game.stakes}{game.end_time?' · Ends '+game.end_time.slice(0,5):''}</p>
      {game.format && <p>{game.format}</p>}
      {(game.buyin_min!=null || game.buyin_max!=null) && <p>Buy-In · Minimum {game.buyin_min ?? 'Unspecified'} · Maximum {game.buyin_max ?? 'Unspecified'}</p>}
      <p>Review Your Calendar. This Does Not Change Your RSVP.</p>
      <div className={styles.groups}>
        <button type="button" className="cmd-btn min-h-[44px]" disabled={Boolean(offline || stale)} onClick={()=>{
          if (!offline && !stale) review(previous=>new Map(previous).set(game.id,{group:game.group_id,terms:registrationTerms(game)}));
        }}>I Reviewed These Changes</button>
        {game.host_id && game.host_id!==userId && <a href={'/hub/messenger?recipientId='+encodeURIComponent(game.host_id)+'&recipientName=Host'}>Message Current Host</a>}
      </div>
    </article>)}
    {next && !changes.has(next.id) && <article className={styles.featured}>
      <strong>{!next.spot && next.queue==='offered'?'Your Seat Offer':!next.spot ?
        (next.my_confirmed===true?'RSVP Confirmed · Check Seat Assignment':'RSVP Sent · Awaiting Confirmation'):
        next.status==='in_progress'?(next.spot.status==='seated'?'Playing Now':'Game In Progress'):
        next.scheduled_date===getLocalDateKey(next.zone)?'You’re Playing Tonight':'Your Next Game'}</strong>
      <h2>{next.title}</h2>
      <p>{next.name} · {next.scheduled_date} · {next.start_time?.slice(0,5)} {next.zone}</p>
      <p>{next.game_type?.toUpperCase()} {next.stakes} · {next.coming} Coming · {next.friends} {next.friends===1?'Friend':'Friends'} At The Tables</p>
      {next.spot && <p>Table {next.spot.table} · Seat {next.spot.seat}</p>}
      {next.host_id!==userId && <p>Contact The Host Directly For The Address.</p>}
      {(next.spot || next.my_rsvp==='yes') && <ImHere key={next.id} gameId={next.id} starts={next.start} arrived={next.arrived} blocked={Boolean(offline || stale)} onDone={refresh}/>}
      <div className={styles.groups}>
        <button onClick={()=>{choose('Upcoming');open({id:next.id,action:'table'});}}>View Table</button>
        {next.spot?.status==='reserved' && !next.arrived && <button onClick={()=>{choose('Upcoming');open({id:next.id,action:'eta'});}}>I’m On My Way</button>}
        {next.host_id && next.host_id!==userId && <a href={'/hub/messenger?recipientId='+encodeURIComponent(next.host_id)+'&recipientName=Host'}>Contact Host</a>}
      </div>
    </article>}
    <Invitations list={invitations} refresh={refresh} blocked={Boolean(offline || stale)} conflicts={new Set(tabs.Conflicts.map(e=>e.id))} changes={changes}/>
    {offers.length>0 && <button onClick={()=>{open(null);choose('Waiting Lists');}}>Review Seat Offers · {offers.length}</button>}
    <nav aria-label="My Games" className={styles.row}>
      {Object.keys(filters).map(label=><button key={label} aria-pressed={tab===label}
        onClick={()=>{open(null);choose(label);}}>{label} · {tabs[label].length}</button>)}
      <button onClick={refresh}>Refresh Schedule</button>
    </nav>
    {pending.length>0 && <section><h2>Pending Join Requests</h2>
      <p>Approval Gives You Group Access. Each Game Has A Separate RSVP And Seat Assignment.</p>
      {pending.map(g=><p key={g.id}>{g.name} · Awaiting Host Approval</p>)}</section>}
    {!items.length ? <div className={styles.groups}>
      <p role="status">{offline || stale ? 'Refresh To Verify This View.' : 'No Games In This View.'}</p>
      {tab!=='Upcoming' && <button type="button" onClick={()=>{open(null);choose('Upcoming');}}>Show Upcoming Games</button>}
      {!upcoming.length && <a href="/hub/home-games">Browse Home Games</a>}
    </div> :
      tab==='Past' ? items.map(e=>{
        const again=upcoming.find(g=>g.group_id===e.group_id && g.status!=='in_progress' && g.start>Date.now());
        return <article key={e.id}><strong>{e.title} · {e.name}</strong><p>{e.scheduled_date} · {e.arrived?'Checked In':'RSVP Sent'}</p>
        {e.arrived && <a href={`/hub/bankroll-manager?source=home_game&location=${encodeURIComponent(e.name || 'Home Game')}&date=${encodeURIComponent(e.scheduled_date || '')}&game=${encodeURIComponent(e.game_type || '')}&stakes=${encodeURIComponent(e.stakes || '')}`}>Log Session In Bankroll Manager</a>}
        {e.arrived && e.host_id && e.host_id!==userId && ratingOpen(e) && <RateGame gameId={e.id} title="Rate This Game" people={[{userId:e.host_id,name:'The Host'}]}/>}
        {again && <div className={styles.groups}><button type="button" onClick={()=>showGame(again.id)}>Next Game · {again.scheduled_date}</button></div>}
      </article>;}) :
      <PlayerSchedule changes={changes} key={tab} events={items} focus={focus} groups={groups} userId={userId} showGame={showGame} dashboard />}
    <HostYourOwn/>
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
      {approved.some(g=>g.id===preferences) && <HomeAlertPreferences key={preferences} groupId={preferences} nights={offline||stale?null:upcoming} showGame={showGame}/>}
    </section>}
    <MyHomeGamesData/>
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
