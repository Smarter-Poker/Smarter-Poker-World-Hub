import { useEffect, useRef, useState } from 'react';
import { roomClock, holidayRange, saveTemplate, readTemplates, gameDefaults, previousCashGame, defaultSnapshot, undoSnapshot, readSnapshot, recoverableChoices, interruptedChoices, changesFor, roomHealth, impactSummary, historyLines, canShareGame, listingPreview, publicSeatSummary, restorableSettings, settingEffects, fields } from '../../../lib/home-games/hostSettings.mjs';
import { gamesAhead, nextGame, gameStart } from '../../../lib/home-games/playerSchedule.mjs';
import { scheduleTimeZoneForVenue, venueTimeZone } from '../../../lib/poker-near-me/pnmToday.mjs';
import styles from './SettingsOverview.module.css';
function dateLabel(game, zone) {
  const at = gameStart(game, zone);
  if (at == null) return 'Check Start Time';
  return new Date(at).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',
    hour:'numeric',minute:'2-digit',timeZone:game.timezone || zone,timeZoneName:'short'});
}

// Only mount for an unchanged, verified public link. Request the same anonymous
// projection a visitor gets, without attaching the host's signed-in session.
function PublicPreview({id, slug, zone, blockSharing}) {
  const sequence = useRef(0);
  const [result,show] = useState(null);
  const [now,tick] = useState(Date.now);
  useEffect(()=>{
    blockSharing?.(true);
    const invalidate=()=>{
      sequence.current++;
      blockSharing?.(true);
      show(null);
    };
    if (typeof window==='undefined') return ()=>{sequence.current++;};
    window.addEventListener('offline',invalidate);
    window.addEventListener('pagehide',invalidate);
    return ()=>{
      sequence.current++;
      window.removeEventListener('offline',invalidate);
      window.removeEventListener('pagehide',invalidate);
    };
  },[blockSharing]);
  useEffect(()=>{
    if (!result?.games || typeof window === 'undefined') return;
    const update=()=>{
      const time=Date.now();
      if (time<result.checked || time-result.checked>=60000) blockSharing?.(true);
      tick(time);
    };
    const timer = window.setInterval(update,5000);
    const expiry = window.setTimeout(update,Math.max(0,result.checked+60000-Date.now()));
    document.addEventListener('visibilitychange',update);
    return ()=>{window.clearTimeout(expiry);window.clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[result,blockSharing]);
  async function check() {
    const request = ++sequence.current;
    blockSharing?.(true);
    show({loading:true});
    try {
      const response = await fetch('/api/public/home-games/'+encodeURIComponent(slug)+'?preview=1',
        {cache:'no-store',credentials:'omit'});
      const safe = response.ok && listingPreview(await response.json(),id,slug);
      if (request !== sequence.current) return;
      blockSharing?.(!safe);
      const checked=Date.now();
      tick(checked);
      show(safe ? {...safe,checked} : {failed:true});
      return safe;
    } catch {
      if (request === sequence.current) { blockSharing?.(true); show({failed:true}); }
    }
  }
  const expired = result?.games && (now<result.checked || now-result.checked >= 60000);
  const upcoming = gamesAhead(result?.games || [],zone,now);
  const game = nextGame(upcoming,zone,now);
  const path = '/hub/home-games/'+encodeURIComponent(slug);
  const seats = publicSeatSummary(game,now);
  const [copied,setCopied] = useState('');
  const eventLink = canShareGame(game,now) && gameStart(game,zone)>now
    ? path+'?seatEvent='+encodeURIComponent(game.id) : null;
  return <div className={styles.public}>
    <button type="button" disabled={result?.loading} onClick={()=>{setCopied('');void check();}}>
      {result?.loading ? 'Checking Public Listing…' : result?.games ? 'Refresh Public Preview' : 'Preview Public Listing'}
    </button>
    {!result && <p>Check The Public Page Before Sharing A Link Or Creating Artwork.</p>}
    {result?.failed && <p role="alert">Public Listing Unavailable. Refresh The Listing Settings.</p>}
    {expired && <p role="status">Refresh To Check Availability</p>}
    {result?.games && !expired && <div role="status">
      <strong>{result.name} · {result.area || 'General Area Only'}</strong>
      <p>{game ? [dateLabel(game,zone),game.format,game.stakes,seats].filter(Boolean).join(' · ') : 'No Published Upcoming Games'}</p>
      <div className={styles.top}>
        <a href={path} target="_blank" rel="noopener noreferrer">View Public Page</a>
        {eventLink && <button type="button" onClick={async()=>{
          setCopied('');
          const fresh=await check();
          if (!fresh) return;
          const at=Date.now();
          const current=nextGame(gamesAhead(fresh.games,zone,at),zone,at);
          if (current?.id!==game.id || !canShareGame(current,at) || !(gameStart(current,zone)>at)) {
            setCopied('changed');
            return;
          }
          const request = sequence.current;
          try {
            await navigator.clipboard.writeText('https://smarter.poker'+eventLink);
            if (request===sequence.current) setCopied(eventLink);
          } catch { if (request===sequence.current) setCopied('failed'); }
        }}>Copy Next Game Link</button>}
      </div>
      {copied==='changed' && <p>Availability Changed. Review The Public Preview Before Copying.</p>}
      {eventLink && copied===eventLink && <p>Game Link Copied</p>}
      {eventLink && copied==='failed' && <a href={eventLink} target="_blank" rel="noopener noreferrer">Open Game To Copy Link</a>}
    </div>}
  </div>;
}
const views = ['Visitor','Poker Near Me','Social Page','Signed In','Pending Member','Invited Player','Member','Registered Player','Waitlisted Player','Removed Member'];
function goToControl(id) {
  const element = document.getElementById(id);
  element?.scrollIntoView({block:'center'});
  element?.focus({preventScroll:true});
}
const walkthrough = [
  ['Identify The Group','Add A Description And Your Usual Game Format. Keep Residential Details Out Of Public Fields.','hg-setting-description'],
  ['Set The Local Clock','Use The Room Time Zone. Review Existing Dates Separately When It Changes.','hg-setting-zone'],
  ['Decide Who Can Join','Membership And Seat Approval Are Separate. An Invitation Never Guarantees A Seat.','hg-setting-approval'],
  ['Set Visibility','A Public Group Can Still Be Paused Or Inactive. Check The Anonymous Preview Before Sharing.','hg-setting-visibility'],
  ['Plan A Game','Check The Date, Capacity And Request Cutoff. Include Guests When Counting Occupied Seats.','events'],
  ['Prepare Players','Set House Rules, Review Backup Coverage And Issue Private Invitations.','planner'],
  ['Review Interest','Check Followers And Saved Games Before Sending An Announcement.','saves'],
  ['Run Game Night','Use Check-In, The Waiting List, Table Controls And Host Academy.','night'],
];
function SetupGuide({visit}) {
  const [index,go]=useState(0);
  const [title,copy,target]=walkthrough[index];
  return <details className={styles.preview}>
    <summary>First Game Walkthrough</summary>
    <div aria-live="polite">
      <strong>Step {index+1} Of {walkthrough.length} · {title}</strong><p>{copy}</p>
    </div>
    <button type="button" className={styles.check} onClick={()=>visit(target)}>Open {title}</button>
    <div className={styles.top}>
      <button type="button" className={styles.check} disabled={!index} onClick={()=>go(index-1)}>Previous Step</button>
      <button type="button" className={styles.check} onClick={()=>go((index+1)%walkthrough.length)}>
        {index===walkthrough.length-1?'Start Again':'Next Step'}</button>
    </div>
  </details>;
}

export default function SettingsOverview({group, events, members, ownerActions, currentUserId, setActiveTab, status, socialPageId, draft,
  history, isGroupOwner, pageSlug, stale, editable, restore, schedule, listingBusy, blockSharing, previewBlocked}) {
  const [view, setView] = useState('Visitor');
  const zone = scheduleTimeZoneForVenue(group);
  const [now,tick]=useState(Date.now);
  useEffect(()=>{
    if (typeof window==='undefined') return;
    function update(){ if (!document.hidden) tick(Date.now()); }
    const timer=window.setInterval(update,30000);
    document.addEventListener('visibilitychange',update);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[]);
  const upcoming = gamesAhead(events.filter(e => ['scheduled','confirmed'].includes(e.status)), zone, now);
  const next = nextGame(upcoming, zone, now);
  const pending = members.filter(m => m.status === 'pending').length;
  const privateGroup = group.visibility !== 'public';
  const available = !stale && status === 'Listed' && !privateGroup && !listingBusy && group.is_active!==false;
  const listed = available && !previewBlocked;
  const isPublicView = ['Visitor','Poker Near Me','Social Page','Signed In','Pending Member','Removed Member'].includes(view);
  const showGroup = !isPublicView || listed;
  const checks = [
    [!!group.name && !!group.description,'Profile','hg-setting-description'],
    [!!group.default_game_type && !!group.max_players,'Game Defaults','hg-setting-capacity'],
    [roomClock(group,venueTimeZone).ready,'Time Zone','hg-setting-zone'],
    [!!socialPageId,'Social Page','saves'],
    [!!upcoming.length,'Schedule','events'],
  ];
  if (!privateGroup && isGroupOwner) checks.push([listed,'Public Discovery','hg-listing']);
  const effectiveStatus = stale || previewBlocked || listingBusy ? 'Unconfirmed' : status;
  const health = roomHealth(draft?.base || group,upcoming,members,effectiveStatus,stale,now,venueTimeZone);
  function visit(target) {
    if (target==='listing') target=isGroupOwner?'hg-listing':'saves';
    if (target==='profile') target='hg-setting-description';
    if (target.startsWith('hg-')) goToControl(target);
    else setActiveTab(target);
  }
  const tiles = [
    ['calendar','Upcoming Games',String(upcoming.length),'events'],
    ['social','Member Requests',String(pending),'members'],
    ['favorites','Audience',socialPageId ? 'Connected' : 'Check Link','saves'],
  ];
  const note = {
    Visitor: privateGroup ? 'Invitation Required' : !listed ? 'Public Access Is Not Confirmed.' : group.requires_approval !== false ? 'Membership Requires Approval' : 'Open Membership',
    'Poker Near Me': listed ? 'General Area Only. Players Request Seats On Your Public Page.' : 'Discovery Is Not Confirmed.',
    'Social Page': listed && socialPageId ? 'Players Can Follow Your Page And Review Upcoming Games.' : 'Public Page Access Is Not Confirmed.',
    'Signed In': 'Signing In Does Not Approve Membership Or Reserve A Seat.',
    'Pending Member': 'Wait For Host Approval Before Opening Member Tools.',
    'Removed Member': 'Member Tools Are Unavailable. Public Information May Still Be Visible.',
    'Waitlisted Player': 'A Waiting List Spot Is Not A Reservation. Check Your Offer Before Travelling.',
    'Invited Player': 'An Invitation Does Not Reserve A Seat. Membership Rules Still Apply.',
    Member: 'Members Can Check The Schedule And Request A Seat.',
    'Registered Player': 'A Confirmed Seat Keeps Arrival Details Private.',
  }[view];
  return <section className={styles.overview} aria-label="Group Overview">
    <div className={styles.top}><h2>Home Game Settings</h2><a href="/hub/home-games/host-guide" target="_blank" rel="noopener noreferrer">Host Guide</a></div>
    <div className={styles.tiles}>
      {tiles.map(([asset,label,count,tab])=><button type="button" key={tab} onClick={()=>setActiveTab(tab)}>
        <img src={'/images/smarterdesign/pnm/tile-'+asset+'.webp'} alt="" width="80" height="60"/>
        <strong>{stale ? 'Refresh' : count}</strong><span>{label}</span>
      </button>)}
    </div>
    <div className={styles.feature}>
      <img src="/images/smarterdesign/pnm/tile-livegames.webp" alt="" width="88" height="76"/>
      <div><h3>{stale ? 'Schedule Needs Refresh' : next ? dateLabel(next,zone) : 'No Upcoming Game'}</h3>
        {!stale && <p>{next ? [next.game_type,next.stakes,Number.isInteger(next.waitlist_count) ? next.waitlist_count+' Waitlisted' : ''].filter(Boolean).join(' · ') : 'Only Confirmed Dates Belong On The Calendar.'}</p>}
        <button type="button" disabled={stale} onClick={()=>next ? setActiveTab('events') : schedule()}>
          {next ? 'Manage Games' : 'Schedule A Game'}</button></div>
    </div>
    <details className={styles.preview}>
      <summary>Room Health · {health.lifecycle}</summary>
      {!stale && <>
        <p>Saved Profile · {health.profile}% Complete</p>
        <p>{upcoming.length} Upcoming · {health.closed} Closed To Requests · {health.waiting===null?'Check Waitlists In Games':health.waiting+' Waitlisted'}</p>
        {health.issues.map(([label,target])=><button type="button" className={styles.check} key={target+label} onClick={()=>visit(target)}>{label}</button>)}
        <button type="button" className={styles.check} onClick={()=>visit('night')}>Review Check-Ins And Repeat Attendance</button>
      </>}
    </details>
    {!stale && <SetupGuide visit={visit}/>}
    {ownerActions && group.updated_at && <GameTemplates key={JSON.stringify([group.id,currentUserId])} user={currentUserId} {...{group,events,zone,now,restore}}/>}
    <details className={styles.preview}>
      <summary>{stale ? 'Refresh To Check Readiness' : 'Setup Checklist · '+checks.filter(([ok])=>ok).length+' Of '+checks.length}</summary>
      {!stale && checks.map(([ok,label,target])=><button className={styles.check} key={label} type="button"
        onClick={()=>target.startsWith('hg-') ? goToControl(target) : setActiveTab(target)}>
        <span>{label}</span><strong>{ok ? 'Ready' : 'Review'}</strong></button>)}
      <button className={styles.check} type="button" onClick={()=>setActiveTab('night')}>Game Night And Attendance Insights</button>
      <button className={styles.check} type="button" onClick={()=>setActiveTab('tournaments')}>Tournament Plans</button>
    </details>
    <div className={styles.preview}>
      <div className={styles.top}><h3>Preview As Player</h3><span>{draft ? 'Draft' : 'Saved Settings'}</span></div>
      <p>Role Guide Only. Use The Public Preview To Check The Live Listing.</p>
      <div className={styles.switches}>
        {views.map(label=><button type="button" aria-pressed={view===label} key={label} onClick={()=>setView(label)}>{label}</button>)}
      </div>
      <div className={styles.row} aria-live="polite">
        <img src="/images/smarterdesign/pnm/tile-homegames.webp" alt="" width="82" height="72"/>
        <div><strong>{showGroup ? group.name : 'No Confirmed Public Listing'}</strong>
        {showGroup && <p>{[group.city,group.state,group.default_game_type,group.stakes].filter(Boolean).join(' · ')}</p>}
        <p>{note}</p></div>
      </div>
      <p>Poker Near Me · {privateGroup ? 'Private' : stale || previewBlocked ? 'Unconfirmed' : status} · Social Page · {socialPageId ? 'Linked' : 'Unconfirmed'}</p>
      <p>Only The General Area Appears On The Map. Contact The Host Directly For The Address.</p>
      <details>
        <summary>{draft ? 'Impact Of Proposed Changes' : 'Current Access Rules'}</summary>
        {impactSummary(group,effectiveStatus,!!draft).map(([where,what])=><p key={where}><strong>{where}</strong> · {what}</p>)}
        <p><strong>Next Game Seats</strong> · {next ? publicSeatSummary({max_players:next.max_players,rsvp_seats:next.rsvp_seats ?? next.rsvp_yes,closed:!!(next.rsvps_closed || next.rsvp_closed),deadline:next.rsvp_closes_at || null},now) : 'No Scheduled Upcoming Game'}</p>
        <p>Social Page · {socialPageId ? 'Connected' : 'Link Unconfirmed'}. Page Permissions Also Apply.</p>
      </details>
      {draft && <p>Public Links Reflect Saved Settings. Review Visibility Again After Saving.</p>}
      {available && pageSlug && !draft && <PublicPreview blockSharing={blockSharing} key={JSON.stringify([group.id,pageSlug,group.updated_at])} id={group.id} slug={pageSlug} zone={zone}/>}
    </div>
    {isGroupOwner && <details className={styles.preview}>
      <summary>Recent Settings Changes</summary>
      <p>Up To Ten Changes, Newest First. Review Earlier Values Only Where The Change History Matches Current Settings. Text And Contact Details Are Excluded.</p>
      {!Array.isArray(history) ? <p>History Unavailable. Refresh Settings To Check Again.</p> :
        !history.length ? <p>No Recorded Changes Yet.</p> : history.slice(0,10).map((entry,index) => {
          const at = Date.parse(entry?.created_at);
          const values = draft || stale ? {} : restorableSettings(history,index,group);
          return <article key={index}>
            <strong>{entry?.actor === 'Owner' ? 'Owner' : entry?.actor === 'Co-Host' ? 'Co-Host' : 'Unattributed Update'}</strong>
            {Number.isFinite(at) && <time> · {new Date(at).toLocaleString(undefined,{timeZone:zone})} {zone}</time>}
            <p>{historyLines(entry).join(' · ') || 'Settings Changed'}</p>
            <p>{settingEffects(entry?.fields).join(' · ')}</p>
            {Object.entries(values).map(([key,value])=><button key={key} type="button" disabled={!editable}
              onClick={()=>restore({[key]:value})}>Review Previous {fields[key]} · {typeof value==='boolean' ? value?'On':'Off' : value}</button>)}
          </article>;
        })}
    </details>}
    <details className={styles.preview}>
      <summary>Host Resources</summary>
      <div className={styles.top}>
        <a href="/tools/home-game-kit" target="_blank" rel="noopener noreferrer">Chip Distribution</a>
        <a href="/tools/home-game-director" target="_blank" rel="noopener noreferrer">Tournament Tools</a>
        <a href="/club-commander/home-game-templates" target="_blank" rel="noopener noreferrer">Rules And League Templates</a>
      </div>
    </details>
  </section>;
}

// Tab recovery retains safe choices only. A separate owner snapshot is saved
// across browser restarts only when requested, never as a result of typing.
export function useRoomRecovery({current,currentUserId:user,canEdit,isGroupOwner,draft,base,setNotice}) {
  const id=current.id;
  const key=JSON.stringify(['hg-room-defaults-v1',user,id]);
  const backup='owner:'+key, undo='undo:'+key;
  const owner=canEdit && isGroupOwner && user && current.owner_id===user;
  const [recovery,offer]=useState(null);
  const [previous,setPrevious]=useState(null);
  const [device,setDevice]=useState(null);
  const [now,tick]=useState(Date.now);
  function read(store,name) {
    try { return JSON.parse(window[store].getItem(name)); } catch { return null; }
  }
  function storeValue(store,name,value) {
    try {
      if (!value) window[store].removeItem(name);
      else window[store].setItem(name,JSON.stringify(value));
      return window[store].getItem(name)===(value?JSON.stringify(value):null);
    } catch { return false; }
  }
  function forget() {
    offer(null);
    storeValue('sessionStorage',key,null);
    if (device && owner && JSON.stringify(read('localStorage',backup))===JSON.stringify(device)) {
      if (!storeValue('localStorage',backup,null)) setNotice('Could Not Clear This Device Copy.');
    }
    setDevice(null);
  }
  useEffect(()=>{
    if (!canEdit || !user || !id || typeof window==='undefined') return;
    if (!draft) offer(read('sessionStorage',key));
    else {
      const values=recoverableChoices(draft.values);
      const saved=Object.keys(values).length && !draft.conflicts?.length &&
        {user,id,values,revision:base.updated_at,at:Date.now()};
      storeValue('sessionStorage',key,saved);
    }
  },[draft,canEdit,key,user,id,current.updated_at,base.updated_at]);
  useEffect(()=>{
    if (!owner || typeof window==='undefined') return;
    function load() {
      const at=Date.now();
      tick(at);
      const copy=read('localStorage',backup);
      const expired=copy && (!Number.isFinite(copy.at) || at-copy.at>=3600000 || copy.at>at);
      if (expired) storeValue('localStorage',backup,null);
      setDevice(expired ? null : copy);
      setPrevious(read('sessionStorage',undo));
    }
    load();
    const timer=window.setInterval(load,60000);
    window.addEventListener('storage',load);
    return ()=>{window.clearInterval(timer);window.removeEventListener('storage',load);};
  },[owner,backup,undo,current.updated_at]);
  const snapshot=()=>owner && defaultSnapshot(user,current,changesFor(base,draft?.values||{}));
  function saveCopy() {
    const copy=snapshot();
    if (!copy || !storeValue('localStorage',backup,copy)) {
      setNotice('Could Not Save Defaults On This Device. Keep This Tab Open.');
      return;
    }
    setDevice(copy); tick(copy.at);
    setNotice('Device Copy Saved For One Hour. Later Edits Require A New Copy.');
  }
  function rememberUndo(confirmed,changes) {
    if (!owner) return;
    const record=undoSnapshot(user,base,confirmed,changes);
    setPrevious(storeValue('sessionStorage',undo,record)?record:null);
    tick(Date.now());
  }
  function recover() {
    // A different tab can replace the device copy between the offer and click.
    // Never substitute that tab's unseen values, even at the same revision.
    // Compare the replacement against the clock of this read. The last
    // minute tick can predate a legitimate write in a second tab.
    const at=Date.now();
    tick(at);
    const tab=interruptedChoices(recovery,user,current,at);
    if (tab) return tab;
    const latest=owner && read('localStorage',backup);
    if (JSON.stringify(latest)===JSON.stringify(device)) return readSnapshot(latest,user,current,at);
    setDevice(latest);
    return null;
  }
  const reviewUndo=()=>owner && readSnapshot(read('sessionStorage',undo),user,current);
  return {recover,reviewUndo,forget,saveCopy,rememberUndo,
    copiedFields:Object.keys(snapshot()?.values||{}),
    recovered:interruptedChoices(recovery,user,current,now) || (owner && readSnapshot(device,user,current,now)),
    prior:owner && readSnapshot(previous,user,current,now)};
}
export function ConflictReview({conflicts,current,changes,decide}) {
  return conflicts.map(k=><article className={styles.conflict} key={k}>
    <strong>{fields[k]} Changed Elsewhere</strong>
    <p>Latest · {String(current[k] ?? 'Unset')}</p>
    <p>My Edit · {String(changes[k] ?? 'Clear')}</p>
    <button type="button" onClick={()=>decide(k,false)}>Use Latest</button>
    <button type="button" onClick={()=>decide(k,true)}>Keep My Edit</button>
  </article>);
}
export function AutomaticScheduling({group,edit}) {
  const [skipDate,chooseSkip]=useState(''), [through,chooseEnd]=useState('');
  const range=holidayRange(group.calendar_skip,skipDate,through);
  return <details className="rounded-xl border border-[#39638D] bg-[#07182D] p-3 space-y-3">
          <summary className="cursor-pointer py-2">Automatic Scheduling · {group.auto_generate_games?'On':'Off'}</summary>
          <p>Each Night, Create Cash Games From Tomorrow Using The Room Clock, Days And Buy-Ins Above. Confirm The Time Zone Before Enabling.</p>
          <label className="flex items-center gap-2 py-2"><input type="checkbox" id="hg-setting-automatic" checked={group.auto_generate_games===true}
            onChange={e=>edit('auto_generate_games',e.target.checked)}/>Schedule Future Games Automatically</label>
          <label className="block">Weeks Ahead
            <input type="number" className="cmd-input w-full" min="1" max="12" id="hg-setting-weeks" value={group.auto_generate_weeks_ahead??4}
              onChange={e=>edit('auto_generate_weeks_ahead',e.target.value)}/></label>
          <label className="block">First Eligible Date
            <input type="date" className="cmd-input w-full" id="hg-setting-anchor" value={group.calendar_anchor||''}
              onChange={e=>edit('calendar_anchor',e.target.value)}/></label>
          <p>Every Two Weeks Uses The Selected Monday-Based Week. Monthly Uses The Same Weekday Occurrence, Such As The Second Friday.</p>
          <label className="block">Vacation Or Holiday
            <input type="date" className="cmd-input w-full" id="hg-setting-skip" value={skipDate} onChange={e=>chooseSkip(e.target.value)}/></label>
          <label className="block">Through Date · Optional
            <input type="date" className="cmd-input w-full" id="hg-setting-through" min={skipDate} value={through} onChange={e=>chooseEnd(e.target.value)}/></label>
          {skipDate && !range && <p role="status">Choose New Dates In Order. You Can Skip Up To 84 Days.</p>}
          <button type="button" className="cmd-btn" disabled={!range}
            onClick={()=>{edit('calendar_skip',range);chooseSkip('');chooseEnd('');}}>{through?'Skip Date Range':'Skip Date'}</button>
          {group.calendar_skip?.split(',').map(date=><button type="button" className="cmd-btn" key={date}
            onClick={()=>edit('calendar_skip',group.calendar_skip.split(',').filter(d=>d!==date).join(','))}>Remove Skip · {date}</button>)}
          <p>Skipping A Date Or Turning Scheduling Off Leaves Existing Games In Place. Change Them In Upcoming Games. Cancelled Dates Stay Skipped.</p>
        </details>;
}
function GameTemplates({user,group,events,restore,now,zone}) {
  const [slots,show]=useState([]);
  const [notice,say]=useState('');
  useEffect(()=>{if(typeof window!=='undefined') show(readTemplates(window,user));},[user,now]);
  const prior=previousCashGame(group,events,zone,now);
  const defaults=gameDefaults(group);
  function save(index,remove=false){
    const ok=saveTemplate(window,user,group,index,remove);
    show(readTemplates(window,user));
    say(!ok?'Template Change Unconfirmed. Check Browser Storage.':remove?'Template Removed.':'Template Saved For One Hour.');
  }
  function card(values,index){
    const changes=changesFor(group,values);
    const changed=Object.keys(changes);
    function review(){
      if(index!=null){
        const latest=readTemplates(window,user);
        if(JSON.stringify(latest[index])!==JSON.stringify(slots[index])){
          show(latest); say('Template Changed Or Expired. Review Again.'); return;
        }
      }
      restore(changes);
    }
    return <>
      <p>{Object.entries(values).map(([key,value])=>fields[key]+' · '+value).join(' · ')}</p>
      {changed.map(key=><p key={key}>{fields[key]} · {defaults[key]??'Check Current Setting'} → {changes[key]}</p>)}
      {changed.length?<button type="button" onClick={review}>{index==null?'Review Previous Game':'Review Template '+(index+1)}</button>:<p>No Comparable Changes</p>}
    </>;
  }
  return <details className={styles.preview}>
    <summary>Game Templates</summary>
    <p>Save The Defaults Below For One Hour In This Tab. Review Them In Any Room You Own. Dates, Time Zones, Access And Existing Games Stay Unchanged.</p>
    <p>Current Defaults · {Object.entries(defaults).map(([key,value])=>fields[key]+' · '+value).join(' · ')||'No Supported Defaults'}</p>
    {notice && <p role="status">{notice}</p>}
    {prior && <article><strong>Last Completed Cash Game · {prior.date}</strong>{card(prior.values)}</article>}
    {[0,1,2].map(i=><article key={i}>
      {slots[i] && <><strong>Template {i+1}</strong>{card(slots[i].values,i)}
        <button type="button" onClick={()=>save(i,true)}>Remove Template {i+1}</button></>}
      <button type="button" disabled={!Object.keys(defaults).length} onClick={()=>save(i)}>{(slots[i]?'Replace':'Save')+' Template '+(i+1)}</button>
    </article>)}
  </details>;
}
