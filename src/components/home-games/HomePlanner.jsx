import {useState,useRef,useEffect,useCallback} from 'react';
import {supabase} from '../../lib/supabase';
import {listenToLineup} from './HomeGameLineup';
import {useHomeAccount} from '../../lib/home-games/useHomeAccount';
import {memberText} from '../../lib/home-games/memberPrivacy.mjs';
import FriendInvitation from './FriendInvitation';
import styles from './HomeCommunity.module.css';
import {locationProblem} from '../../lib/home-games/hostSchedule.mjs';
import {GAME_HEALTH_ANCHOR} from '../../lib/home-games/gameHealth.mjs';

import {MAY_HAVE_CHANGED,isNoAnswer} from '../../lib/home-games/keepLastRead.mjs';
import {supplyPlan,supplyListText,loadSetup,saveSetup} from '../../lib/home-games/hostSupplies.mjs';
import {safeCopyToClipboard} from '../../lib/clipboard';
import {planner} from '../../lib/home-games/plannerRpc';
export {planner};

function Arrival({row,save}) {
  const {setup,venues,helpers}=row;
  const [place,update]=useState({name:setup?.location_name||'',address:setup?.address||'',directions:setup?.directions||''});
  return <details>
    <summary>Location And Backup Host</summary>
    <form onSubmit={e=>{
      e.preventDefault();
      const values=new FormData(e.currentTarget);
      save('plan',{...place,helper:values.get('helper'),allowed:[],audience:'individual',hours:0});
    }}>
      <p>Only You Can See These Details. Players Must Contact You Directly For The Address. Keep It Out Of Public Notes.</p>
      {venues && !!Object.keys(venues).length && <label>Saved Locations<select value="" onChange={e=>update(venues[e.target.value]||place)}>
        <option value="">Choose Location</option>{Object.keys(venues).map(k=><option key={k}>{k}</option>)}
      </select></label>}
      <label>Location Label<input maxLength={60} value={place.name} onChange={e=>update({...place,name:e.target.value})}/></label>
      <label>Street Address<input maxLength={300} autoComplete="off" value={place.address} onChange={e=>update({...place,address:e.target.value})}/></label>
      <label>Parking, Entrance And Accessibility<textarea rows={3} maxLength={1000} value={place.directions} onChange={e=>update({...place,directions:e.target.value})}/></label>
      {venues && <nav>
        <button type="button" disabled={!place.name.trim()} onClick={()=>save('venue',place)}>Save To Private Library</button>
        {Object.hasOwn(venues,place.name) && <button type="button" onClick={()=>save('forget_venue',{name:place.name})}>Forget Saved Location</button>}
      </nav>}
      <label>Event Backup<select name="helper" defaultValue={setup?.helper||''}>
        <option value="">No Backup</option>{helpers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <p>The Backup Can Post Event Updates Until Play Ends. Full Admin Permissions Are Separate.</p>
      <button>Save Arrival Plan</button>
    </form>
  </details>;
}

function GameNotes({row,save,game}) {
  const [channel,select]=useState('game');
  const [filter,search]=useState('');
  const options={game:'Game Chat',updates:'Announcements',...(row.staff?{hosts:'Hosts',audit:'Activity Log'}:{})};
  const visible=row.messages.filter(m=>m.channel===channel && memberText(m.body).toLowerCase().includes(filter.toLowerCase()));
  const writable=(channel==='hosts'&&row.staff)||(game&&row.active&&(channel==='game'||(channel==='updates'&&(row.staff||row.helper))));
  return <>
    <nav>{Object.entries(options).map(([k,label])=><button key={k} type="button" aria-pressed={k===channel} onClick={()=>{select(k);search('');}}>{label}</button>)}</nav>
    {writable && <form key={channel} onSubmit={e=>{
      e.preventDefault();const form=e.currentTarget;
      save('say',{channel,body:form.elements.message.value.trim()},form);
    }}>
      <label>{channel==='hosts'?'Only Hosts Can Read This':'Visible To All Approved Group Members'}<textarea required name="message" maxLength={1000} rows={2}/></label>
      <button>Post To {options[channel]}</button>
    </form>}
    {!game && channel==='game' && <p>Choose A Game For Its Discussion.</p>}
    {game && !row.active && channel==='game' && <p>Archived Discussion</p>}
    <label>Search Recent Messages<input type="search" value={filter} onChange={e=>search(e.target.value)} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (filter)) { e.preventDefault(); e.stopPropagation(); search(''); } }}/></label>
    {!visible.length && <p>No Matching Messages</p>}
    {visible.map(m=><article key={m.id}>
      <b>{m.pinned?'Pinned · ':''}{memberText(m.author)||'Player'} · {new Date(m.created_at).toLocaleString()}</b>
      <p>{memberText(m.body)}</p>
      {channel!=='audit'&& <nav>
        {row.staff && <button type="button" onClick={()=>save('pin',{id:m.id,on:!m.pinned})}>{m.pinned?'Unpin':'Pin'}</button>}
        {(m.mine||row.staff) && <button type="button" onClick={()=>save('delete',{id:m.id})}>Remove Message</button>}
      </nav>}
    </article>)}
  </>;
}

function SetupChecklist({account,game}) {
  const [setup,setSetup]=useState(()=>loadSetup(account,game));
  const [stored,setStored]=useState(true);
  const [copied,setCopied]=useState('');
  const {done}=setup;
  const plan=supplyPlan(setup.players);
  const change=next=>{setSetup(next);setCopied('');setStored(saveSetup(account,game,next));};
  const tasks=[
    'Count Chairs, Check Access Routes And Leave Exits Clear',
    'Check Decks, Chips, Dealer Buttons And A Spare Charger',
    'Ask About Dietary And Accessibility Needs In Private',
    'Review House Rules, Breaks And A Backup Plan With Players',
    'After Play · Collect Equipment And Check For Lost Items',
    'After Play · Close The Game And Review The Recap',
  ];
  return <><details>
    <summary>Setup And Cleanup · {tasks.filter(task=>done.includes(task)).length} Of {tasks.length}</summary>
    <p>{stored?'Private Checklist For This Game, Kept On This Device.':'This Device Cannot Keep The Checklist. It Clears When You Leave.'} Use Food, Supplies And Dealer Rotation In Game Night To Share Tasks.</p>
    {tasks.map(task=><label key={task}>
      <input type="checkbox" checked={done.includes(task)} onChange={e=>{
        const checked=e.target.checked;
        change({...setup,done:checked?[...done,task]:done.filter(item=>item!==task)});
      }}/>{task}
    </label>)}
    {tasks.every(task=>done.includes(task))&&<p role="status">Checklist Complete</p>}
  </details>
  <details>
    <summary>Equipment And Shopping Calculator</summary>
    <label>Players Expected<input type="number" min={2} max={100} step={1} inputMode="numeric" value={setup.players??''}
      onChange={e=>change({...setup,players:e.target.value===''?null:Number(e.target.value)})}/></label>
    {!plan?<p>Enter 2 To 100 Players To See Quantities.</p>:<>
      <p>Planning Estimates. Adjust For Your Room, Game And Guests.</p>
      {[['Equipment',plan.equipment],['Food And Drinks',plan.shopping]].map(([title,rows])=><div key={title}>
        <b>{title}</b>
        <ul>{rows.map(([item,quantity])=><li key={item}>{quantity} · {item}</li>)}</ul>
      </div>)}
      <button type="button" onClick={async()=>setCopied(await safeCopyToClipboard(supplyListText(plan))?'List Copied':'Could Not Copy On This Device')}>Copy Shopping List</button>
      {copied&&<p role="status">{copied}</p>}
    </>}
  </details></>;
}

function HostPlanning({row,save,invite,groupId}) {
  const stats=row.summary;
  return <>
    <details>
      <summary>House Rules And Welcome</summary>
      <form onSubmit={e=>{e.preventDefault();save('rules',Object.fromEntries(new FormData(e.currentTarget)));}}>
        <label>Welcome Message<textarea name="welcome" maxLength={500} defaultValue={row.welcome||''}/></label>
        <label>House Rules<textarea name="rules" maxLength={2500} rows={5} placeholder="Straddles, Dealer Rotation, Breaks, Cancellations And Guest Policy" defaultValue={row.rules||''}/></label>
        <button>Save House Rules</button>
      </form>
    </details>
    {row.owner && <details>
      <summary>One-Time Invitations</summary>
      <p>Choose A Friend Before Sharing. Only Their Account Can Use The Link Once. Membership Approval Still Applies. Revoking A Link Does Not Remove A Member Or Disable Your Permanent Share Code.</p>
      <form onSubmit={e=>{e.preventDefault();save('invite',{hours:Number(e.currentTarget.elements.hours.value)});}}>
        <label>Expires After<select name="hours"><option value="24">One Day</option><option value="1">One Hour</option><option value="168">One Week</option></select></label>
        <button>Create One-Time Link</button>
      </form>
      {invite&&<FriendInvitation key={invite} invite={invite} groupId={groupId}/>}
      {row.links.map(l=><article key={l.id}>
        <p>Created {new Date(l.created_at).toLocaleString()} · {l.redeemed?'Used':l.revoked?'Revoked':new Date(l.expires_at)<=new Date()?'Expired':'Expires '+new Date(l.expires_at).toLocaleString()}</p>
        {!l.redeemed&&!l.revoked&&new Date(l.expires_at)>new Date()&&<button type="button" onClick={()=>save('revoke',{id:l.id})}>Revoke Link</button>}
      </article>)}
    </details>}
    {stats && <details>
      <summary>Jarvis · Game Checklist</summary>
      <p>Based On Your Saved Settings. Nothing Is Sent Automatically.</p>
      <ul>
        {!row.games.some(g=>['scheduled','confirmed','in_progress'].includes(g.status)) && <li>Schedule Your Next Game In Events Before Inviting Players.</li>}
        {!row.rules && <li>Add House Rules So New Players Know What To Expect.</li>}
        {row.owner && row.active && !row.setup?.address && <li>Keep Arrival Details Private. Players Contact You For The Address.</li>}
        {row.active && !row.setup?.helper && <li>Choose A Backup Host To Post Updates During Play.</li>}
        {stats.cancelled>0 && <li>Review Confirmations Before Opening A Second Table.</li>}
        <li>Check The Guest List And Waitlist Before Sending A Seat Alert.</li>
      </ul>
    </details>}
    {stats && <p><a href={'/hub/commander/home-games/'+encodeURIComponent(groupId)+'/manage?tab=night#'+GAME_HEALTH_ANCHOR}>Attendance And Feedback Figures Are In Game Health And Insights</a></p>}
  </>;
}

export default function HomePlanner({groupId,initialGame}) {
  const account=useHomeAccount();
  if (account===false) return <p role="status">Account Changed. Reopen The Game Planner.</p>;
  if (!account) return null;
  return <RoomPlanner key={JSON.stringify([account,groupId,initialGame])} groupId={groupId} initialGame={initialGame} account={account}/>;
}

function RoomPlanner({groupId,initialGame,account}) {
  const [game,choose]=useState(initialGame||'');
  const [row,set]=useState(null);
  const [busy,setBusy]=useState(false);
  const [invite,show]=useState('');
  const [notice,tell]=useState('');
  const [confirmState,setConfirmState]=useState(null);
  const generation=useRef(0);
  const locked=useRef(false);
  // The last verified read of this game stays mounted: the message or arrival
  // plan being written lives inside it. `away` hides it while the page is
  // hidden, until the room answers again.
  const verified=useRef(null);
  const [stale,mark]=useState('');
  const [away,hide]=useState(false);
  const read=useCallback(async(ticket)=>{
    show('');
    const id=++generation.current;
    if (document.hidden) {show('');hide(true);return;}
    if (!navigator.onLine) {
      show('');hide(false);
      if (verified.current===game) mark('Offline. Showing What Was Last Verified, It May Have Changed.');
      else tell('Reconnect To See The Latest Details.');
      return;
    }
    try {
      const result=await planner(groupId,game);
      if (generation.current!==id) return;
      if (!game && result.games.length) { choose(result.games[0].id);return; }
      verified.current=game;
      if (typeof ticket==='string' && result.owner && !document.hidden && navigator.onLine)
        show(location.origin+'/hub/commander/home-games/join?pass=1#pass='+ticket);
      set(result);mark('');hide(false);
    } catch (failure) {
      if (generation.current!==id) return;
      hide(false);
      if (verified.current===game && isNoAnswer(failure)) {mark(MAY_HAVE_CHANGED);return;}
      verified.current=null;
      set(null);setConfirmState(null);mark('');show('');tell('Could Not Verify Membership Or Game. Refresh To Retry.');
    }
  },[groupId,game]);
  useEffect(()=>{
    verified.current=null;
    set(null);mark('');show('');tell('');setConfirmState(null);
    const update=()=>{tell('');read();};
    update();
    document.addEventListener('visibilitychange',update);window.addEventListener('online',update);window.addEventListener('offline',update);
    let pending;
    const detach=listenToLineup(groupId,()=>{
      if(document.hidden||locked.current||pending)return;
      pending=setTimeout(()=>{pending=null;if(!locked.current)read();},200);
    });
    const timer=setInterval(()=>{if(!document.hidden && navigator.onLine && !locked.current) read();},30000);
    return ()=>{generation.current++;if(typeof detach==='function')detach();clearTimeout(pending);clearInterval(timer);document.removeEventListener('visibilitychange',update);window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[read,groupId]);
  async function save(action,data,form,confirmed=false) {
    if (locked.current || !row || document.hidden || away) return;
    if (action==='rules' || action==='say') {
      const privacy=locationProblem(data.welcome,data.rules,data.body);
      if (privacy) {tell(privacy);return;}
    }
    if (!navigator.onLine) {tell('You Are Offline. Nothing Was Saved. Your Text Is Still Here.');return;}
    if (['delete','revoke','forget_venue'].includes(action) && !confirmed) {
      setConfirmState({ message: 'Confirm This Removal?', action, data, form });
      return;
    }
    setConfirmState(null);
    locked.current=true;setBusy(true);tell('');show('');
    const revision=++generation.current;
    let ticket;
    try {
      const result=await planner(groupId,game,action,data);
      if (generation.current!==revision) return;
      if (action==='invite') {
        if (typeof result.ticket!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(result.ticket)) throw Error();
        ticket=result.ticket;
      }
      form?.reset();
      tell('Saved');
    } catch {if (generation.current===revision) tell('Change Unconfirmed. Review The Latest Details Before Retrying.');}
    finally {locked.current=false;setBusy(false);if (generation.current===revision) await read(ticket);}
  }
  return <section className={styles.night} aria-label="Game Planner">
    <header><h2>Game Planner</h2><button type="button" disabled={busy} onClick={()=>{tell('');read();}}>Refresh Planner</button></header>
    {notice&&<p role="status">{notice}</p>}
    {row&&!away&&confirmState&&<div role="dialog" aria-modal="true" aria-label="Confirm Planner Removal" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',margin:'8px 0'}}>
      <p>{confirmState.message}</p>
      <div style={{display:'flex',gap:8,marginTop:8}}>
        <button type="button" onClick={()=>setConfirmState(null)}>Cancel</button>
        <button type="button" disabled={busy} onClick={()=>save(confirmState.action,confirmState.data,confirmState.form,true)}>Confirm Removal</button>
      </div>
    </div>}
    {stale&&<p role="status">{stale}</p>}
    {row && <fieldset disabled={busy} hidden={away}>
      {row.welcome && <p>{memberText(row.welcome)}</p>}
      {row.rules && <details><summary>House Rules</summary><p>{memberText(row.rules)}</p></details>}
      <p>Your Check-Ins · {row.visits}{row.visits>=100?' · Century Club':row.visits>=50?' · 50 Games':row.visits>=10?' · Regular':row.visits?' · First Game':''}</p>
      {row.games.length>0 && <label>Choose Game<select value={game} onChange={e=>{setConfirmState(null);set(null);choose(e.target.value);}}>
        {row.games.map(g=><option key={g.id} value={g.id}>{g.scheduled_date}{g.start_time ? ' · '+g.start_time.slice(0,5)+' Room Time' : ''} · {g.title} · {g.status}</option>)}
      </select></label>}
      {row.helper && <p>You Are The Backup For This Game. Use Announcements To Update Players.</p>}
      {!row.owner && row.active && <p>General Location Only. Contact The Host Directly For The Address.</p>}
      {row.owner && row.active && <Arrival key={'arrival:'+game} row={row} save={save}/>}
      {row.staff && game && <SetupChecklist key={'setup:'+game} account={account} game={game}/>}
      {row.staff && <HostPlanning row={row} save={save} invite={invite} groupId={groupId}/>}
      {row.attended && (row.answered?<p>Feedback Received</p>:<form onSubmit={e=>{
        e.preventDefault();save('feedback',Object.fromEntries(new FormData(e.currentTarget)));
      }}>
        <h3>Private Game Feedback</h3><p>Hosts See Totals Only After Five Responses.</p>
        {[['organized','Was The Game Organized?'],['accurate','Was The Listing Accurate?'],['again','Would You Play Again?']].map(([k,label])=><label key={k}>{label}<select required name={k} defaultValue=""><option value="" disabled>Choose</option><option value="true">Yes</option><option value="false">No</option></select></label>)}
        <button>Send Feedback</button>
      </form>)}
      <GameNotes key={'discussion:'+game} row={row} game={game} save={save}/>
    </fieldset>}
  </section>;
}
