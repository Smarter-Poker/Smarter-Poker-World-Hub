import RateAttendees from './RateAttendees';
import AddressViews from './AddressViews';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {getAccessToken} from '../../lib/authUtils';
import HomeTrust from './HomeTrust';
import HomeGameLineup,{listenToLineup} from './HomeGameLineup';
import HomeAnnouncement from './HomeAnnouncement';
import HomePlanner from './HomePlanner';
import {gamePhase,percent,PHASE_LABELS,OUTLOOK_LABELS} from '../../lib/home-games/gamePhase.mjs';
import {gameHealthSections,GAME_HEALTH_ANCHOR} from '../../lib/home-games/gameHealth.mjs';
import HostHelp from './HostHelp';
import {roomEvidence,forecastEvidence,requestMatches,hostReadiness} from '../../lib/home-games/hostForecast.mjs';
import {attendanceGuide} from '../../lib/home-games/hostPreparation.mjs';
import useHomeFeatureSwitches from './useHomeFeatureSwitches';
import {isRefusal} from '../../lib/home-games/offlineQueue.mjs';
import {MAY_HAVE_CHANGED} from '../../lib/home-games/keepLastRead.mjs';
import {collectDiagnostics,createErrorBuffer} from '../../lib/home-games/diagnostics.mjs';
import {loadDeskDisplayPrefs,saveDeskDisplayPrefs} from '../../lib/home-games/powerPack.mjs';
import dynamic from 'next/dynamic';
const GameNightPowerPack = dynamic(() => import('./GameNightPowerPack'), { ssr: false });
const GameNightPhase3Tools = dynamic(() => import('./GameNightPhase3Tools'), { ssr: false });

// The last few page errors travel with a host's support report (cleaned and
// bounded on the device and again on the server).
const deskErrors=createErrorBuffer();
import styles from './HomeCommunity.module.css';

async function continuity(game,action='read',payload={}) {
  const {data,error}=await supabase.rpc('hg_continuity',{p_game:game,p_action:action,p_data:payload});
  if(error||!data)throw new Error('Continuity Unavailable');
  return data;
}

async function desk(group,game,action='read',payload={}) {
  const {data,error,status}=await supabase.rpc('hg_game_desk',{p_group:group,p_game:game||null,p_action:action,p_data:payload});
  if (error || !data?.ok) throw Object.assign(new Error('Not Confirmed'),{lost:!!error&&!isRefusal({message:error.message,code:error.code,status})});
  return data;
}

const minutes=(n)=>Math.max(0,Math.floor(n/60000));
const fields=form=>Object.fromEntries(new FormData(form));
const format=(value,zone,hour12)=>new Date(value).toLocaleString(undefined,{timeZone:zone,dateStyle:'medium',timeStyle:'short',hour12});
function ScreenOptions() {
  const [requested,request]=useState(false);
  const [held,hold]=useState(false);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(!requested) return;
    let active=true, lock, waiting=false;
    async function acquire(){
      if(!active||document.hidden||waiting||lock&&!lock.released)return;
      waiting=true;
      try{
        const ticket=await navigator.wakeLock.request('screen');
        if(!active||document.hidden){await ticket.release();return;}
        lock=ticket;hold(true);fail(false);
        ticket.addEventListener('release',()=>{if(active&&lock===ticket)hold(false);});
      }catch{if(active){hold(false);fail(true);}}
      finally{waiting=false;}
    }
    acquire();document.addEventListener('visibilitychange',acquire);
    return ()=>{active=false;document.removeEventListener('visibilitychange',acquire);lock?.release().catch(()=>{});};
  },[requested]);
  return <><label><input type="checkbox" checked={requested} onChange={e=>{request(e.target.checked);hold(false);fail(false);}}/>Keep Screen Awake</label>
    {requested&&<small role="status">{held?'Screen Lock Active':failed?'Unavailable On This Device':'Screen Lock Paused'}</small>}</>;
}

function Supplies({row,act}) {
  const choices=['Food','Drinks','Lost And Found',...(row.staff?['Supplies','Dealer']:[])];
  const dealers=row.items.filter(i=>i.category==='Dealer'&&i.claimed&&!i.done);
  return <details><summary>Food, Supplies And Dealer Rotation · {row.items.filter(i=>!i.done).length} Open</summary>
    <p>Visible To Approved Members. Leave Addresses And Contact Information Out.</p>
    {dealers.length>0&&<p>Next Dealer · {dealers[0].person} · {dealers[0].item}</p>}
    <form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;act('add',{...fields(f),mine:!!f.elements.mine?.checked},f);}}>
      <label>List<select name="category">{choices.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Item Or Shift<input name="item" required maxLength={80} placeholder="Snacks, Cards Or First Shift"/></label>
      {row.staff&&<label><input name="mine" type="checkbox"/>Assign To Me</label>}
      <button>Add Item</button>
    </form>
    {row.items.map(t=><article key={t.id}>
      <strong>{t.category} · {t.item}</strong>
      <p>{t.done?'Done':t.claimed?'Assigned':'Available'} {t.claimed&&'· '+(t.mine?'You':t.person||'Player')}</p>
      <nav>{!t.claimed&&!t.done&&<button type="button" onClick={()=>act('claim',{id:t.id})}>Sign Me Up</button>}
        {(t.mine||row.staff)&&<>
          <button type="button" onClick={()=>act('done',{id:t.id,done:!t.done})}>{t.done?'Reopen':'Mark Done'}</button>
          {t.claimed&&<button type="button" onClick={()=>act('release',{id:t.id})}>Release Assignment</button>}
        </>}
        {row.staff&&<button type="button" onClick={()=>act('remove',{id:t.id})}>Remove Item</button>}
      </nav>
    </article>)}
  </details>;
}

function Members({row,act}){
  const season=row.season;
  return <>
    <details><summary>Introductions, Birthdays And Standings</summary>
      <p>Optional. Only Approved Members Can See What You Share Here. Clear The Fields And Save To Withdraw.</p>
      <form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;act('profile',{...fields(f),listed:f.elements.listed.checked});}}>
        <label>Introduction<textarea name="intro" maxLength={200} defaultValue={row.profile?.intro}/></label>
        <label>Birthday · Month And Day Only<input name="birthday" placeholder="MM-DD" maxLength={5} pattern="[0-9]{2}-[0-9]{2}" defaultValue={row.profile?.birthday}/></label>
        <label><input name="listed" type="checkbox" defaultChecked={row.profile?.listed}/>Show My Name And Points In Standings</label>
        <button>Save Sharing Preferences</button>
      </form>
      {season&&<article><h3>{season.name}</h3>
        <p>{season.first_day} · {season.last_day} · {season.points} Points Per Completed Check-In Plus Host Awards · Qualify At {season.qualify}</p></article>}
      {row.people.map((person,i)=><article key={i}>
        <strong>{person.person||'Player'} {person.score!=null&&'· '+person.score+' Points'+(person.score>=season.qualify?' · Qualified':'')}</strong>
        {person.introduction&&<p>{person.introduction}</p>}
        {person.birthday&&<p>{person.birthday===new Intl.DateTimeFormat('sv-SE',{month:'2-digit',day:'2-digit',timeZone:row.zone}).format(new Date())?'Happy Birthday Today':'Birthday'} · {person.birthday}</p>}
      </article>)}
      {row.staff&&<form onSubmit={e=>{e.preventDefault();act('season',fields(e.currentTarget));}}>
        <h3>Set Active Season</h3>
        <p>Changing The Dates Recalculates The Standings. Attendance And Awards Stay With Each Event. Points Have No Cash Value.</p>
        <label>Name<input name="item" required maxLength={60} defaultValue={season?.name}/></label>
        <label>Start<input type="date" required name="first" defaultValue={season?.first_day}/></label>
        <label>End<input type="date" required name="last" defaultValue={season?.last_day}/></label>
        <label>Attendance Points<input type="number" name="points" min={1} max={100} defaultValue={season?.points||1} required/></label>
        <label>Championship Threshold<input type="number" name="qualify" min={1} max={10000} defaultValue={season?.qualify||10} required/></label>
        <button>Save Season</button>
      </form>}
    </details>
    <details><summary>Referrals And Support</summary>
      <p>Ask A Pending Applicant For Their Request Code. Only The Host Can Approve Membership.</p>
      <form onSubmit={e=>{e.preventDefault();act('refer',fields(e.currentTarget),e.currentTarget);}}>
        <label>Request Code<input name="id" maxLength={36} required autoComplete="off"/></label>
        <button>Recommend Applicant</button>
      </form>
      {row.pending?.map(m=><p key={m.id}>{m.person} · {m.referrer?'Recommended By '+m.referrer:'No Referral'}</p>)}
      <h3>Report An Issue</h3>
      <p>Records Your Membership, Time, Topic And Basic Device Details (Browser, Alert Permission, Recent Page Errors) For Support. Other Members And Hosts Cannot Read Your Report.</p>
      <form onSubmit={e=>{e.preventDefault();act('help',fields(e.currentTarget));}}>
        <label>Topic<select name="category">{['Joining','Invitations','Seat Reservation','Push Alerts','Streaming','Membership Dispute','Listing Accuracy','Host Conduct'].map(c=><option key={c}>{c}</option>)}</select></label>
        <button>Send To Support</button>
      </form>
      {row.help.map(t=><p key={t}>Reported · {t}</p>)}
    </details>
  </>;
}

// The single Game Health panel. Desk figures come with the desk read; the
// planner and trust figures load from their own existing RPCs when opened.
function Insights({row,groupId,gameId,readEvidence}){
  const m=row.metrics, r=row.recent;
  const [extra,setExtra]=useState(null);
  const seq=useRef(0);
  useEffect(()=>()=>{seq.current++;},[]);
  async function load(){
    const n=++seq.current;
    setExtra(null);
    const [plan,trust,board]=await Promise.allSettled([
      supabase.rpc('hg_planner',{p_group:groupId,p_game:gameId||null,p_action:'read',p_data:{}}),
      row.owner?supabase.rpc('hg_trust',{p_group:groupId,p_action:'read',p_data:{}}):Promise.resolve({data:null}),
      readEvidence(),
    ]);
    if(n!==seq.current)return;
    const p=plan.status==='fulfilled'&&plan.value&&!plan.value.error?plan.value.data:null;
    const t=trust.status==='fulfilled'&&trust.value&&!trust.value.error?trust.value.data:null;
    setExtra({summary:p?.summary||null,feedback:p?.feedback||null,indicators:t?.indicators||null,room:board.status==='fulfilled'?board.value:null});
  }
  if(!m||!r)return null;
  const selected=row.game===gameId?row.games.find(g=>g.id===gameId):null;
  const guide=attendanceGuide(selected,m,row.counts);
  const forecast=forecastEvidence(extra?.room?.history,selected,row.counts);
  const demand=requestMatches(extra?.room?.requests,selected,row.games);
  const sections=gameHealthSections({metrics:m,recent:r,...(extra||{})});
  return <details id={GAME_HEALTH_ANCHOR} onToggle={e=>{
    if(e.target!==e.currentTarget)return;
    if(e.currentTarget.open) void load();
    else {seq.current++;setExtra(null);}
  }}><summary>Game Health And Insights</summary>
    {extra&&!demand&&<p role="status">Could Not Read Member Requests.</p>}
    {demand&&<article>
      <h3>Member Requests · {demand.total}</h3>
      {demand.total===0?<p>No Game Requests In The Latest 25 Room Posts.</p>:<>
        {demand.selected!==null&&<p>{demand.selected} Requests Match The Selected Game.</p>}
        <p>{demand.unmatched} Requests Have No Clear Match In The Scheduled Games Shown Here.</p>
        <details><summary>Compare Requests With The Schedule</summary>
          {demand.rows.map(item=><p key={item.label}><strong>{item.label}</strong><br/>
            {item.posts} Requests · {item.likes} Likes · {item.selected?'Selected Game':item.scheduled?'On Schedule':'No Clear Match'}</p>)}
          <p>Latest 25 Room Posts. Matches Use Known Formats, Weekday And Local Start Time. Style And Seat Availability Are Excluded. Likes Do Not Reserve Seats.</p>
          <p>Morning Starts At 5 AM, Afternoon At Noon, Evening At 5 PM And Late Night At 10 PM.</p>
          {demand.unmatched>0&&<a href="?tab=events&action=schedule">Review A New Date In Commander</a>}
        </details>
      </>}
    </article>}
    {forecast&&<article>
      <h3>Check-In Forecast · {forecast.latest}</h3>
      <p>Median Of The Last Three Comparable Games. Based On {forecast.games} Games In The Latest 20 Completed Games · {forecast.basis}.</p>
      <p>Middle Half · {forecast.lower} To {forecast.upper} Check-Ins. Games Reaching The Current Minimum · {forecast.minimumHits} Of {forecast.games}. At Or Above Current Capacity · {forecast.capacityHits}.</p>
      {forecast.error!==null?<p>Average Absolute Miss · {forecast.error} Check-Ins Across {forecast.trials} Historical Forecasts Using Only Earlier Games.</p>:
        <p>Three Historical Forecasts With Earlier Games Are Needed To Check Accuracy.</p>}
      {forecast.minimumModel&&<details>
        <summary>Estimated Chance Of {row.counts.minimum} Or More Check-Ins · {forecast.minimumModel.percent}%</summary>
        <p>Estimate Uses The Comparable Games Above With One Success And One Miss Added For Smoothing. It Does Not Predict Whether A Game Will Run.</p>
        <p>Brier Score · {forecast.minimumModel.brier} Over {forecast.minimumModel.trials} Historical Predictions Using Earlier Dates Only. Closer To Zero Means Smaller Probability Errors.</p>
      </details>}
      <p>Check-Ins Exclude Guest Counts. Keep All Confirmed Seats And Review The Waitlist Before Inviting More Players.</p>
    </article>}
    {extra&&!extra.room?.history&&<p role="status">Could Not Read Recent Game History.</p>}
    {extra?.room?.history&&!forecast&&['scheduled','confirmed'].includes(selected?.status)&&<p>Check-In Forecast Needs Three Completed Games And A Valid Game Minimum And Capacity.</p>}
    {extra&&<button type="button" onClick={()=>void load()}>Refresh Insights</button>}
    {guide&&<article>
      <h3>Attendance Planning · Selected Game</h3>
      <p>Capacity-Limited Historical Average · {guide.baseline} Check-Ins Based On {guide.games} Completed {guide.sameFormat?'Games Of This Type':'Games'} In The Last 90 Days.</p>
      <p>Historical Average · {guide.average} Check-Ins. Confirmed Seats Include Guests. Set Up At Least {guide.setup} Seats Including Every Confirmed Seat.</p>
      {guide.low&&<p>Recent Attendance Falls Below Your Minimum. Ask Players To Reconfirm Before The Decision Deadline.</p>}
      {guide.extra&&<p>Recent Attendance Exceeds Capacity. Review The Waitlist And Table Space Before Opening More Seats.</p>}
    </article>}
    {sections.map(sec=><article key={sec.title}><h3>{sec.title}</h3>{sec.lines.map((line,i)=><p key={i}>{line}</p>)}</article>)}
    {!extra&&<p role="status">Loading Attendance, Feedback And Recruiting</p>}
    {[['Game Formats',m.formats],['Start Times',m.times]].map(([title,rows])=>rows?.length>0&&<article key={title}>
      <h3>{title}</h3>{rows.map((t,i)=><p key={i}>{t.game_type||t.start_time||'Unspecified'} · {t.games} Games · {t.players} Average Check-Ins</p>)}
      {rows.filter(t=>t.games>=3).length>=2&&<p>Best Average Attendance Across At Least Three Games · {rows.filter(t=>t.games>=3).sort((a,b)=>b.players-a.players).filter((t,i,a)=>t.players===a[0].players).map(t=>t.game_type||t.start_time||'Unspecified').join(', ')}</p>}
    </article>)}
  </details>;
}

function ReviewAttendance({game,refresh}){
  const [rows,setRows]=useState(null);
  const [notice,tell]=useState('');
  const [confirmPerson,setConfirmPerson]=useState(null);
  const pending=useRef(false);
  const [busy,wait]=useState(false);
  const seq=useRef(0);
  useEffect(()=>()=>{seq.current++;},[]);
  async function review(person,confirmed=false){
    if(pending.current||!navigator.onLine||document.hidden)return;
    if(person&&!confirmed){setConfirmPerson(person);return;}
    setConfirmPerson(null);
    const n=++seq.current;
    pending.current=true;wait(true);setRows(null);tell('');
    try{
      const token=getAccessToken();
      if(!token)throw new Error();
      const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
      if(person){
        const result=await fetch('/api/commander/home-games/rsvps/'+encodeURIComponent(person.id),{
          method:'PATCH',headers,body:JSON.stringify({action:'approve'})});
        const body=await result.json();
        const r=body.data?.rsvp;
        if(!result.ok||!body.success||r?.id!==person.id||r.response!=='yes'||!r.is_confirmed)throw new Error();
        refresh();
      }
      const res=await fetch('/api/commander/home-games/events/'+encodeURIComponent(game.id)+'/rsvp',{headers,cache:'no-store'});
      const list=(await res.json()).rsvps;
      if(!res.ok||!Array.isArray(list)||list.some(r=>r.game_id!==game.id)||token!==getAccessToken())throw new Error();
      if(n!==seq.current||document.hidden)return;
      setRows(list.filter(r=>r.status==='pending'&&r.response==='yes'&&!r.is_confirmed));
      if(person)tell('Attendance Confirmed');
    }catch{
      if(n===seq.current)tell('Review Unavailable. Check The Latest Attendance Before Trying Again.');
    }finally{pending.current=false;wait(false);}
  }
  return <details onToggle={e=>{if(e.currentTarget.open)review();else{seq.current++;setRows(null);setConfirmPerson(null);tell('');}}}>
    <summary>Review RSVPs</summary>
    <p>Players Who Said Yes Still Need Host Confirmation To Count Toward The Minimum.</p>
    <button type="button" disabled={busy} onClick={()=>review()}>Refresh Requests</button>
    {notice&&<p role="status">{notice}</p>}
    {confirmPerson&&<div role="dialog" aria-modal="true" aria-label="Confirm Player Attendance" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',margin:'8px 0'}}>
      <p>{'Confirm Attendance For '+(confirmPerson.profiles?.display_name||'This Player')+'? The Player May Be Notified And Must Contact You Directly For The Address.'}</p>
      <div style={{display:'flex',gap:8,marginTop:8}}>
        <button type="button" onClick={()=>setConfirmPerson(null)}>Cancel</button>
        <button type="button" disabled={busy} onClick={()=>review(confirmPerson,true)}>Confirm Attendance</button>
      </div>
    </div>}
    {rows?.length===0&&<p>No Pending Confirmations</p>}
    {rows?.map(r=><article key={r.id}>
      <strong>{r.profiles?.display_name||'Player'} {r.bringing_guests>0&&'· Guests '+r.bringing_guests}</strong>
      <button type="button" disabled={busy} onClick={()=>review(r)}>Confirm Attendance</button>
    </article>)}
  </details>;
}

function Clock({row,game,act}){
  const [hour12,setHour12]=useState(undefined);
  const [now,tick]=useState(Date.now);
  const until=row.floor?.until?Date.parse(row.floor.until):null;
  useEffect(()=>{const t=setInterval(()=>tick(Date.now()),1000);return ()=>clearInterval(t);},[]);
  const running=game.status==='in_progress';
  const start=Date.parse(row.start);
  const first=Date.parse(row.counts.started);
  const remaining=Math.ceil((until-now)/1000);
  return <>
    <strong>{new Date(now).toLocaleTimeString(undefined,{timeZone:row.zone,hour:'numeric',minute:'2-digit',hour12})} · {row.zone}</strong>
    <label>Room Clock Format<select value={hour12===undefined?'auto':hour12?'12':'24'} onChange={e=>setHour12(e.target.value==='auto'?undefined:e.target.value==='12')}>
      <option value="auto">Device Default</option><option value="12">12 Hours</option><option value="24">24 Hours</option>
    </select></label>
    {running?<p>{Number.isFinite(first)?minutes(now-first)+' Minutes Since First Table Opened':'Game In Progress'}</p>:
      <p>{start>now?Math.ceil((start-now)/60000)+' Minutes Until Start':'Scheduled Start Reached'} · {format(row.start,row.zone,hour12)}</p>}
    {!running&&!row.confirmed&&<p>{Date.parse(row.decision)<=now?'Decision Due':'Decide By'} · {format(row.decision,row.zone,hour12)}</p>}
    {running&&<nav>{until&&<b>{remaining<=0?'Break Over':Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0')}</b>}
      {[5,10,15].map(n=><button type="button" key={n} onClick={()=>act('break',{minutes:n})}>{n} Min Break</button>)}
      {until&&<button type="button" onClick={()=>act('break',{minutes:0})}>Clear Break</button>}</nav>}
  </>;
}

function Command({row,game,act,draft,groupId,seating,events,members,userId,stale}){
  const switches=useHomeFeatureSwitches();
  const [now,tick]=useState(Date.now);
  useEffect(()=>{const t=setInterval(()=>tick(Date.now()),15000);return ()=>clearInterval(t);},[]);
  const c=row.counts;
  const running=game.status==='in_progress';
  // Phase, outlook and seat math come from one pure module so the label, the
  // scoreboard and the action order can never disagree.
  const view=gamePhase({game,counts:c,start:row.start,decision:row.decision,zone:row.zone,now});
  const plan=stale?null:hostReadiness(row,game,events,members,userId,now);
  const need=view.need;
  // Open Seats is never negative. While the game runs it counts physically
  // seated players (counts.playing) when that exceeds confirmed RSVPs.
  const open=view.open;
  const floorTime=running||view.phase==='doors_open';
  const secondTable=view.outlook==='second_table'||(running&&c.waiting>0);
  const lead={background:'#1554bd'};
  const confirm=!running&&(row.confirmed?
    <button key="confirm" type="button" onClick={()=>draft('confirmed','Game Is On. Please Check The Latest Details Before Traveling.')}>Review Follow-Up Message</button>:
    <button key="confirm" type="button" disabled={need>0||!plan?.valid||plan.over} onClick={()=>act('commit')}>Confirm Game And Notify Opted-In Members</button>);
  const invite=plan?.fill&&<a key="invite" href="?tab=planner">Invite Players</a>;
  const fill=plan?.fill&&switches.fill_my_game&&<button key="fill" type="button" style={view.atRisk||!floorTime?lead:undefined} onClick={()=>draft('smart','Please Check The Latest Seat Availability And Request A Seat If You Can Attend.')}>{open===1?'Fill Last Seat':'Fill My Game'}</button>;
  const message=<button key="message" type="button" onClick={()=>draft('members','')}>Message Everyone</button>;
  const waitlist=<button disabled={!plan?.wait} key="waitlist" type="button" onClick={()=>draft('waiting','Please Check Your Waitlist Status And Respond To Any Active Seat Offer.')}>Contact Waitlist</button>;
  // Co-hosts stream too: the same staff flag hg_game_desk returns, the same
  // definition /api/live/room-camera checks (groupCameraHost in roomLive.mjs).
  const stream=row.staff&&switches.stream_the_room&&<a key="stream" href={'/room-live?group='+encodeURIComponent(groupId)}>Stream The Room</a>;
  const toggle=<button key="toggle" type="button" style={floorTime&&!view.atRisk?lead:undefined} onClick={()=>act(running?'complete':'start')}>{running?'End Game':'Start Game'}</button>;
  const seats=<button key="seats" type="button" onClick={()=>seating(false)}>Manage Seating</button>;
  const table=plan?.valid&&secondTable&&<button key="table" type="button" onClick={()=>seating(true)}>Open Second Table</button>;
  const cancel=!running&&<button key="cancel" type="button" onClick={()=>act('cancel')}>Cancel Game</button>;
  const reschedule=!running&&row.floor?.canMove&&<details><summary>Delay Or Reschedule This Game</summary>
    <form key={row.floor.prior} onSubmit={e=>{e.preventDefault();act('reschedule',{...fields(e.currentTarget),prior:row.floor.prior});}}>
      <label>Date<input type="date" required name="date" defaultValue={game.scheduled_date}/></label>
      <label>Start Time · {row.zone}<input type="time" required name="time" defaultValue={game.start_time?.slice(0,5)}/></label>
      <p>Reservations Stay In Place. Review Attendance And Confirm Again After Changing The Time.</p>
      <button>Change This Occurrence Only</button>
    </form>
  </details>;
  return <>
    <strong>{PHASE_LABELS[view.phase]}{view.outlook&&' · '+(view.outlook==='needs_players'?need+' More Needed':OUTLOOK_LABELS[view.outlook])}</strong>
    <Clock row={row} game={game} act={act}/>
    <p>{game.game_type?.toUpperCase()} · {game.stakes}</p>
    <div className={styles.scoreboard}>
      {[[c.yes,'Confirmed'],[c.minimum,'Minimum'],[open,'Open Seats'],[c.waiting,'Waiting'],[c.checked,'Checked In'],[c.late,'Running Late'],[c.unanswered,'No Reply'],[c.tables,'Live Tables'],[c.playing,'Playing'],[row.floor?.away,'On Break'],[Math.max(0,c.yes-c.checked),'Expected Arrivals']].map(([n,text])=><div key={text}><b>{n??'N/A'}</b>{text}</div>)}
    </div>
    {plan&&<details>
      <summary>Game Readiness · {plan.valid?plan.over?'Over Capacity':plan.needed?plan.needed+' More Needed':'Minimum Reached':'Check Counts'}</summary>
      {!plan.valid?<p>Refresh The Game Before Recruiting Or Confirming Players.</p>:<>
        {plan.over&&<p>Attendance Exceeds Capacity. Check Guest Counts And Table Space Before Seating Anyone Else.</p>}
        {plan.blocked&&<p>Seat Requests Are Closed Or The Schedule Changed. Check The Latest Event Before Inviting Players.</p>}
        {plan.reviewWait&&<p>{Math.min(plan.wait,plan.open)} Potential Openings For Waitlisted Players. Check Active Seat Offers Before Inviting Anyone Else.</p>}
        {plan.wait>0&&<button type="button" onClick={()=>seating(false)}>Review Waitlist And Seat Offers</button>}
        {plan.fill&&plan.needed>0&&c.unanswered>0&&<button type="button" onClick={()=>draft('unanswered','Please Review The Game Details And Reply If You Can Attend.')}>Review Attendance Reminder</button>}
        {secondTable&&<p>Review Space For Another Table. A New Table Does Not Guarantee More Confirmed Seats.</p>}
      </>}
      <a href="?tab=events">Check Schedule And Capacity</a>
      {row.owner&&<>
        <p>{plan.backup===null?'Check Backup Host Access':plan.backup?plan.backup+' Other Approved Hosts · Confirm Availability Privately':'No Approved Backup Host In This Roster'}</p>
        <a href="?tab=members">Review Backup Host Access</a>
      </>}
    </details>}
    {plan?.collision&&<p role="alert">Another Game In This Room Overlaps This Time. Review The Schedule And Host Coverage.</p>}
    {row.confirmed&&!running&&<strong>Game Is On</strong>}
    {view.atRisk&&<>
      <h3>Minimum Not Met</h3>
      <p>The Decision Deadline Has Passed And {need} More {need===1?'Player Is':'Players Are'} Needed. Nothing Is Cancelled Unless You Cancel It.</p>
      <nav>{fill}{message}</nav>
      {reschedule}
      <nav>{cancel}</nav>
    </>}
    {/* Before the game the host is filling seats; once doors open the host is running the floor. */}
    <nav>{floorTime?
      [toggle,seats,table,waitlist,stream,!view.atRisk&&message,!view.atRisk&&fill,invite,confirm,!view.atRisk&&cancel]:
      [invite,!view.atRisk&&fill,!view.atRisk&&message,confirm,waitlist,seats,table,stream,toggle,!view.atRisk&&cancel]}
    </nav>
    {!running&&<>
      {!view.atRisk&&reschedule}
      {row.floor?.matchingLayouts>0&&<button type="button" onClick={()=>act('layout',{source:row.floor.source})}>Reuse Last Game Layout · {row.floor.matchingLayouts} Matching Tables</button>}
      <details><summary>Decision Deadline</summary>
        <form onSubmit={e=>{e.preventDefault();act('deadline',fields(e.currentTarget));}}>
          <label>Minutes Before Start<input name="minutes" required type="number" min={0} max={10080} defaultValue={row.minutes}/></label>
          <p>The Host Decides Whether To Play. This Reminder Does Not Cancel Your Game.</p>
          <button>Save Deadline</button>
        </form>
      </details>
    </>}
    <details><summary>Urgent Updates And Attendance</summary>
      <p>In An Emergency, Contact Local Emergency Services First. Update The Game Before Messaging. Review The Audience And Message Before Sending.</p>
      <nav>
        <button type="button" onClick={()=>draft('confirmed','Please Check The Latest Game Details Before Traveling. Contact The Host Privately For Directions.')}>Review Urgent Update</button>
        {!running&&<button type="button" onClick={()=>draft('confirmed','Please Reconfirm Your Attendance Or Release Your Seat If You Cannot Attend.')}>Review Reconfirmation Request</button>}
        {plan?.fill&&c.unanswered>0&&<button type="button" onClick={()=>draft('unanswered','Please Review The Game Details And Reply If You Can Attend.')}>Review Reminder For Nonresponders</button>}
      </nav>
    </details>
    <ScreenOptions/>
  </>;
}

export default function GameDesk({groupId,userId,initialGame,manage=false,board,events,members,onScheduleDraft}){
  const [gameId,pick]=useState(typeof initialGame==='string'?initialGame:'');
  const [row,setRow]=useState(null);
  const [notice,tell]=useState('');
  const [busy,setBusy]=useState(false);
  const [dark,dim]=useState(()=>loadDeskDisplayPrefs().dark);
  const [large,enlarge]=useState(()=>loadDeskDisplayPrefs().large);
  const [draft,setDraft]=useState(null);
  const [planning,plan]=useState(false);
  const [confirmAction,setConfirmAction]=useState(null);
  useEffect(()=>{saveDeskDisplayPrefs({dark,large});},[dark,large]);
  useEffect(()=>{
    const onKey=(e)=>{if(e.key==='Escape'&&confirmAction)setConfirmAction(null);};
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[confirmAction]);
  const locked=useRef(false);
  const seq=useRef(0);
  const kept=useRef(null);
  const [stale,mark]=useState(false);
  // The desk is private, so nothing on it shows while the phone is locked or
  // before the room answers again. It is hidden, not removed: removing it threw
  // away every form the host had half filled in.
  const [away,hide]=useState(false);
  useEffect(()=>{
    const keep=e=>deskErrors.push(e?.error||e?.reason||e?.message);
    window.addEventListener('error',keep);window.addEventListener('unhandledrejection',keep);
    return()=>{window.removeEventListener('error',keep);window.removeEventListener('unhandledrejection',keep);};
  },[]);
  const read=useCallback(async()=>{
    const token=++seq.current;
    if(document.hidden){hide(true);return;}
    // A desk without a signal stays open on its last verified details, for a
    // host (the lineup inside it takes check-ins and moves until the phone is
    // back) and for a member, whose sign-up list went blank instead.
    if(!navigator.onLine){mark(kept.current?.game===gameId);setConfirmAction(null);setDraft(null);}
    if(!navigator.onLine){hide(false);setRow(kept.current?.game===gameId?kept.current.row:null);return;}
    try{
      const next=await desk(groupId,gameId);
      if(token!==seq.current) return;
      if(!gameId&&next.games.length){pick(next.games[0].id);return;}
      if(manage&&next.staff&&next.games.some(g=>g.id===gameId&&g.status!=='completed')){
        try{next.floor=await continuity(gameId);}
        catch{if(token===seq.current)tell('Timing Controls Unavailable. Refresh To Retry.');}
      }
      if(token===seq.current&&!document.hidden&&navigator.onLine){
        if(!next.staff||next.owner!==kept.current?.row?.owner){setDraft(null);setConfirmAction(null);}
        kept.current={game:gameId,row:next};setRow(next);mark(false);hide(false);}
    } catch(e) {
      // No answer is not a refusal: the desk stays, and the lineup keeps its waiting changes.
      if(token===seq.current&&e.lost&&kept.current?.game===gameId){setConfirmAction(null);setDraft(null);setRow(kept.current.row);mark(true);hide(false);return;}
      if(token===seq.current){kept.current=null;setRow(null);mark(false);hide(false);setDraft(null);setConfirmAction(null);tell('Game Details Unavailable. Verify Access And Refresh.');}
    }
  },[groupId,gameId,manage]);
  useEffect(()=>{
    setRow(null);plan(false);setDraft(null);setConfirmAction(null);tell('');
    const update=()=>{if(!locked.current||document.hidden||!navigator.onLine)read();};
    update();
    let pending;
    const stop=listenToLineup(groupId,()=>{
      if(document.hidden||locked.current||pending)return;
      pending=setTimeout(()=>{pending=null;update();},180);
    });
    const timer=setInterval(()=>{if(!document.hidden&&navigator.onLine&&!locked.current)read();},30000);
    document.addEventListener('visibilitychange',update);
    window.addEventListener('offline',update);window.addEventListener('online',update);
    return ()=>{seq.current++;stop();clearTimeout(pending);clearInterval(timer);document.removeEventListener('visibilitychange',update);window.removeEventListener('offline',update);window.removeEventListener('online',update);};
  },[read,groupId]);
  const game=row?.games.find(e=>e.id===gameId);
  const canManage=manage&&row?.staff;
  // Share only an in-flight request between open panels on this desk.
  // A fresh open always rechecks membership. No cross-account caches.
  const historyRead=useRef(null);
  useEffect(()=>{historyRead.current=null;},[canManage,stale,away,groupId,userId,gameId,row?.owner]);
  const readEvidence=useCallback(()=>{
    if (!canManage||stale||away||document.hidden||!navigator.onLine) return Promise.resolve(null);
    const scope=JSON.stringify([groupId,userId,gameId]);
    if(historyRead.current?.scope===scope)return historyRead.current.promise;
    const request={scope};
    request.promise=Promise.resolve().then(()=>supabase.rpc('hg_night',{p_group:groupId}))
      .then(result=>result.error?null:roomEvidence(result.data)).catch(()=>null)
      .finally(()=>{if(historyRead.current===request)historyRead.current=null;});
    historyRead.current=request;
    return request.promise;
  },[groupId,userId,gameId,canManage,stale,away]);
  const announce=(audience,message)=>{
    if(!canManage||stale||away||document.hidden||!navigator.onLine)return;
    if(['smart','unanswered'].includes(audience)&&!hostReadiness(row,game,events,members,userId)?.fill){
      tell('Check The Game Time, Capacity And Waitlist Before Inviting More Players.');
      return;
    }
    setDraft({audience,message,gameId:audience==='return'?'':gameId});
  };
  const lineup=useRef(null);
  // The real seating and Open Table controls live in the embedded lineup's
  // Host Seat Controls. Take the host there instead of duplicating them.
  function seating(newTable){
    const area=lineup.current;
    if(!area)return;
    const summary=Array.from(area.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Host Seat Controls');
    if(summary?.parentElement)summary.parentElement.open=true;
    const size=newTable?area.querySelector('select[name="capacity"]'):null;
    const target=size||summary||area;
    target.scrollIntoView({block:size?'center':'start'});
    target.focus({preventScroll:true});
  }
  async function act(action,payload={},form=null,confirmed=false){
    if(!row||locked.current||document.hidden||away)return;
    if(stale){
      setConfirmAction(null);tell('Refresh Game Details Before Making A Change.');return;
    }
    if(confirmed&&(!confirmAction||confirmAction.game!==gameId||confirmAction.action!==action||
      confirmAction.staff!==row.staff||confirmAction.status!==game?.status||confirmAction.start!==row.start||
      confirmAction.attendance!==JSON.stringify([row.counts?.yes,row.counts?.minimum,row.counts?.max,row.counts?.waiting,row.confirmed]))){
      setConfirmAction(null);tell('Game Details Changed. Review The Current Game Before Confirming.');return;
    }
    if(!navigator.onLine){tell('This Change Needs A Connection.');return;}
    if(['layout','reschedule','remove','commit','publish','start','complete','cancel','help','season','award'].includes(action)&&!confirmed){
      const promptMsg=({layout:'Replace Physical Layout Settings On Matching Tables? Seats Will Stay In Place.',reschedule:'Change This Game Time And Notify Eligible Players?',commit:'Confirm Game And Notify Opted-In Members?',publish:'Publish This Recap To Members?',complete:'End This Game And Prepare A Recap?',start:'Start This Game?',cancel:'Cancel This Game And Notify Players?',help:'Submit This Issue To Support?',award:'Save These Noncash Points?',season:'Update The Season For This Group?'})[action]||'Remove This Item?';
      setConfirmAction({message:promptMsg,action,payload,form,game:gameId,status:game?.status,staff:row.staff,start:row.start,attendance:JSON.stringify([row.counts?.yes,row.counts?.minimum,row.counts?.max,row.counts?.waiting,row.confirmed])});
      return;
    }
    setConfirmAction(null);
    locked.current=true;seq.current++;setBusy(true);tell('');
    try{
      if(['layout','reschedule','break'].includes(action)){
        await continuity(gameId,action,payload);
      }else if(action==='start'||action==='complete'){
        const token=await getAccessToken();
        if(!token)throw new Error();
        const response=await fetch('/api/commander/home-games/events/'+encodeURIComponent(gameId),{
          method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action})});
        if(!response.ok||(await response.json()).event?.status!==(action==='start'?'in_progress':'completed'))throw new Error();
      }else if(action==='cancel'){
        const {data,error}=await supabase.rpc('cancel_home_game',{p_game_id:gameId,p_caller_user_id:userId,p_reason:'Cancelled By Host'});
        if(error||!data?.success)throw new Error();
        setRow(null);pick('');return;
      }else{
        await desk(groupId,gameId,action,payload);
        if(action==='commit')setDraft(null);
        // Device details are added after the report is safely recorded, so a
        // diagnostics failure never loses the report itself.
        if(action==='help')collectDiagnostics(window,{errors:deskErrors.list()})
          .then(d=>supabase.rpc('hg_help_diagnostics',{p_group:groupId,p_topic:payload?.category,p_diag:d})).catch(()=>{});
      }
      form?.reset();
      tell(action==='publish'?'Published To Members':action==='help'?'Report Recorded':'Saved');
    }catch{tell('Change Unconfirmed. Check The Latest Details, Required Fields And Your Permissions Before Retrying.');}
    finally{locked.current=false;setBusy(false);if(action!=='cancel'||gameId)await read();}
  }
  return <section aria-label="Game Night Mode" className={styles.night+' '+(dark?styles.dim:'')+' '+(large?styles.large:'')}>
    <header><h2>{manage?'Game Night Mode':'Game Night Tools'}</h2>
      <button type="button" disabled={busy} onClick={read}>Refresh Details</button>
      <button type="button" aria-pressed={large} onClick={()=>enlarge(!large)}>Large Text And Contrast</button>
      {manage&&<button type="button" aria-pressed={dark} onClick={()=>dim(!dark)}>Low Light</button>}</header>
    {notice&&<p role="status">{notice}</p>}
    {row&&!away&&confirmAction&&<div role="dialog" aria-modal="true" aria-label="Confirm Game Night Action" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',margin:'8px 0'}}>
      <p>{confirmAction.message}</p>
      <div style={{display:'flex',gap:8,marginTop:8}}>
        <button type="button" onClick={()=>setConfirmAction(null)}>Cancel</button>
        <button type="button" disabled={busy} onClick={()=>act(confirmAction.action,confirmAction.payload,confirmAction.form,true)}>Confirm</button>
      </div>
    </div>}
    {stale&&row&&!away&&<p role="status">{MAY_HAVE_CHANGED}</p>}
    {(!row||away)&&<p>Waiting For Verified Game Details</p>}
    {row&&<fieldset disabled={busy} hidden={away}>
      {row.games.length?<label>Game<select value={gameId} onChange={e=>{setConfirmAction(null);setRow(null);pick(e.target.value);}}>
        {row.games.map(g=><option key={g.id} value={g.id}>{g.scheduled_date} · {g.title} · {g.status}</option>)}
      </select></label>:<p>{PHASE_LABELS[gamePhase({}).phase]} · No Games Scheduled</p>}
      {canManage&&<nav>
        <a href="?tab=events&action=schedule">Schedule A Game</a>
        <a href="?tab=members">Review Members</a>
        <a href="?tab=planner">Invite Players</a>
        {board&&<a href={board}>View As Player</a>}
      </nav>}
      {game&&game.status!=='completed'&&<>
        {canManage&&<Command key={'command:'+gameId} row={row} game={game} act={act} draft={announce} groupId={groupId} seating={seating} events={events} members={members} userId={userId} stale={stale}/>}
        {row.confirmed&&!canManage&&<b>Game Is On</b>}
        {canManage&&<ReviewAttendance key={gameId} game={game} refresh={read}/>}
        {canManage&&<AddressViews gameId={gameId} groupId={groupId}/>}
        {canManage&&<div id="game-desk-seating" ref={lineup} tabIndex={-1} style={{minWidth:0}}><HomeGameLineup key={'lineup:'+gameId} embedded gameNight groupId={groupId} userId={userId} eventId={gameId}/></div>}
        <Supplies row={row} act={act}/>
      </>}
      {game?.status==='completed'&&<article>
        <strong>{PHASE_LABELS[gamePhase({game}).phase]}</strong>
        <h3>Game Recap</h3>
        {row.games.filter(g=>['scheduled','confirmed'].includes(g.status)&&g.scheduled_date>=game.scheduled_date).slice(0,1).map(g=><button key={g.id} type="button" onClick={()=>{setRow(null);pick(g.id);}}>Next Game · {g.title} · {g.scheduled_date}</button>)}<p>{row.recap||'Awaiting The Host Recap'}</p>
        {canManage&&<RateAttendees game={game} userId={userId}/>}
        {canManage&&<>
          {row.published?<p>Published To Members</p>:<button type="button" onClick={()=>act('publish')}>Publish Recap To Members</button>}
          <button type="button" onClick={()=>announce('members','Thanks For Playing. Review The Recap And Leave Feedback In Plan And Chat.')}>Review Feedback Request</button>
          <a href="?tab=events&action=schedule">Schedule Next Game</a>
          <button type="button" onClick={()=>setDraft({audience:'return',gameId:'',message:'Thanks For Playing. Join Us Again At Our Next Game.'})}>Review Return Invitation</button>
          {!!row.awards?.length&&<details><summary>Season Awards</summary>
            {row.awards.map(a=><form key={a.id} onSubmit={e=>{e.preventDefault();act('award',{id:a.id,...fields(e.currentTarget)});}}>
              <label>{a.name} · Bonus Points<input name="bonus" type="number" min={0} max={1000} defaultValue={a.bonus} required/></label>
              <button>Save Points</button>
            </form>)}
          </details>}
        </>}
      </article>}
      {game&&<button type="button" aria-expanded={planning} onClick={()=>plan(!planning)}>{planning?'Hide Planner':'Arrival, Feedback And Game Chat'}</button>}
      {planning&&<HomePlanner key={'planner:'+gameId} groupId={groupId} initialGame={gameId}/>}
      <HomeTrust key={groupId+userId} groupId={groupId} owner={row.owner} onChange={read}/>
      <Members row={row} act={act}/>
      {canManage&&!stale&&!away&&<Insights key={JSON.stringify([groupId,userId,gameId,row.owner])} row={row} groupId={groupId} gameId={gameId} readEvidence={readEvidence}/>}
      {!stale&&!away&&<GameNightPowerPack key={JSON.stringify([groupId,gameId,userId,canManage])} userId={userId} events={events} groupId={groupId} gameId={gameId} game={game} row={row} members={members} canManage={Boolean(canManage)} onDraftAnnouncement={announce}/>}
      {canManage&&!stale&&!away&&<GameNightPhase3Tools key={JSON.stringify([groupId,userId,gameId])} row={row} board={board} events={events} userId={userId} groupId={groupId} gameId={gameId} game={game} members={members} canManage={Boolean(canManage)} onDraftAnnouncement={announce} onScheduleDraft={onScheduleDraft}/>}
      {canManage&&!stale&&!away&&<HostHelp groupId={groupId} userId={userId} row={row} gameId={gameId} events={events} members={members} readEvidence={readEvidence} reviewDraft={announce}/>}
    </fieldset>}
    {draft&&canManage&&!stale&&<div hidden={away}><HomeAnnouncement groupId={groupId} initialGameId={draft.gameId??gameId} initialMessage={draft.message} initialAudience={draft.audience} onClose={()=>setDraft(null)}/></div>}
  </section>;
}
