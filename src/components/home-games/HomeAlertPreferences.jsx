import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from '../../stores/toastStore';
import { supabase } from '../../lib/supabase';
import { enablePush, sendTestPush, thisDeviceServerEnrolled } from '../../lib/push-client';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import { MyAttendance, MatchingPreferences, profileForm, profilePayload, smartCall } from './HomeSmartFill';
import { MatchSubscriptions, Reachability } from './HomeMatchControls';
import { rosterCall } from './rosterImport.mjs';
import { availabilityCalendar, getLocalDateKey } from '../../lib/home-games/playerSchedule.mjs';
import styles from './HomeAlertPreferences.module.css';

export const audiences = {
  members:'Approved Members', followers:'Followers', both:'Members And Followers',
  smart:'Smart Fill My Game', return:'Invite Back · Last Game Matches', regulars:'Regulars', last:'Last Game Attendees', maybe:'Maybe', standby:'Available Standby Players', tag:'Host Tag',
  confirmed:'Coming', unanswered:'No Response', waiting:'Waitlist', seated:'Seated Now', table:'One Table',
};
const labels = {
  announcement:'Host Announcements', new:'New Game', '24h':'24-Hour Reminder', '2h':'2-Hour Reminder',
  rsvp:'RSVP Updates', reserved:'Seat Reserved', available:'Seat Available', promoted:'Waitlist Offer',
  started:'Game Started', table:'Another Table Opened', stream:'Room Streaming', late:'Late Arrival',
  changed:'Schedule Changed', cancelled:'Game Cancelled', ended:'Game Ended',
};

export async function alertControl(groupId, mode, settings = null) {
  const { data, error } = await supabase.rpc('hg_alert_control', {
    p_group_id:groupId, p_mode:mode, p_settings:settings,
  });
  if (error || !data || (['events','report'].includes(mode) ? !Array.isArray(data) : !Array.isArray(data.muted))) {
    throw new Error('Alert Settings Unavailable');
  }
  return data;
}

export function AlertSwitch({ label, enabled, onChange }) {
  return <button type="button" aria-pressed={enabled} onClick={() => onChange(!enabled)}>
    {label}<span>{enabled ? 'On' : 'Off'}</span>
  </button>;
}

function Coverage({ groupId }) {
  const [coverage,setCoverage]=useState(null);
  useEffect(()=>{
    let live=true;
    smartCall(groupId,'health').then(data=>{if (live) setCoverage(data);})
      .catch(()=>{if (live) setCoverage(false);});
    return ()=>{live=false;};
  },[groupId]);
  if (!coverage) return <small>{coverage===null?'Checking Push Coverage...':'Push Coverage Unavailable. Refresh To Retry.'}</small>;
  return <article>
    <strong>Push Coverage</strong>
    <p>{coverage.subscribed} Of {coverage.members} Other Members Have An Active Device</p>
    <p>{coverage.recent} With A Device Receipt In 30 Days · {coverage.standby} On Standby</p>
    <p>{coverage.muted} Limit Or Mute Announcement Push</p>
    <Reachability groupId={groupId}/>
    <strong>Smart Invitations · Last 30 Days</strong>
    <p>{coverage.alerts} Created · {coverage.reads} Read · {coverage.responses} With Later RSVPs</p>
    <p>{coverage.accepted} Provider Accepted · {coverage.failed} Failed · {coverage.pending} Pending · {coverage.skipped} Skipped</p>
    <small>Later RSVPs Do Not Prove A Notification Caused A Response. These Counts Can Overlap. Device Receipts Can Be For Any Notification. Quiet Hours And Account Settings May Further Limit Delivery.</small>
  </article>;
}

export function DeviceTest({label='Test Push On My Account'}) {
  const [note,setNote]=useState('');
  const [running,setRunning]=useState(false);
  const sending=useRef(false);
  async function test() {
    if (sending.current) return;
    sending.current=true; setRunning(true); setNote('');
    try {
      if (!await thisDeviceServerEnrolled(supabase)) {
        setNote('Check This Browser’s Permission And Enable Device Push First.');
        return;
      }
      const r=await sendTestPush();
      const outcome=r.thisDeviceProviderAcceptedRecently ? 'Recent Provider Acceptance On This Device.'
        : r.providerAccepted ? 'Provider Accepted A Request On Your Account.' : r.queued ? 'Test Queued.'
        : r.reason==='mute_all' ? 'Mute All Is On.' : r.reason==='push_disabled' ? 'Account Push Is Off.'
        : 'Test Unconfirmed. Check Account And Browser Settings.';
      setNote(outcome+' Display And Sound Are Unconfirmed.'+
        (r.lastDeviceReceiptAt?' Last Device Receipt: '+new Date(r.lastDeviceReceiptAt).toLocaleString():''));
    } catch {setNote('Test Unconfirmed. Check Your Connection.');}
    finally {sending.current=false;setRunning(false);}
  }
  return <>
    <button type="button" className="cmd-btn cmd-btn-secondary" disabled={running} onClick={test}>{running?'Sending Test...':label}</button>
    <small>Checks This Device. Other Devices On Your Account May Also Receive The Test.</small>
    {note && <p role="status">{note}</p>}
  </>;
}

const extras={confirmed:'Game Is On',deadline:'Decision Deadline',location:'Location Updated',friend:'Friend Playing',preferred:'Preferred Seat'};
function DeliveryReport({ rows }) {
  if (!rows.length) return <p>No Alerts In The Last 30 Days.</p>;
  return <>
    <small>Last 30 Updates. Push Acceptance Means A Provider Accepted The Request. Read Counts Come From The In-App Inbox. Players Without A Working Device Get Urgent Updates By Email.</small>
    {rows.map(r => <article key={r.at+r.kind+r.audience}>
      <strong>{extras[r.audience] && r.kind!=='announcement' ? extras[r.audience] : (labels[r.kind] || 'Update') + ' · ' + (audiences[r.audience] || (r.audience === 'direct' ? 'Individual' : 'Game Update'))}</strong>
      <p>{new Date(r.at).toLocaleString()}</p>
      <p>In App {r.created} · Read {r.opened} · Push Accepted {r.accepted}</p>
      <p>Pending {r.pending} · Skipped {r.skipped} · Unconfirmed {r.unconfirmed}</p>
      {(r.emailed>0||r.email_failed>0) && <p>Emailed {r.emailed||0} · Email Failed {r.email_failed||0}</p>}
    </article>)}
  </>;
}

export function AlertDialog({ groupId, mode, onClose }) {
  const [value,setValue] = useState(null);
  const [enrolled,setEnrolled] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [load,setLoad] = useState(0);
  const active = useRef(false);
  const player = mode==='player';
  const report = mode==='report';
  useEffect(() => {
    let current = true;
    setValue(null);
    setError('');
    alertControl(groupId,mode).then(data => {
      if (!current) return;
      if (player && !data.zone) data.zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      setValue(data);
    }).catch(() => {if (current) setError('Unable To Load Alerts. Check Your Group Access And Try Again.');});
    if (player) thisDeviceServerEnrolled(supabase).then(status => {
      if (current && !active.current) setEnrolled(status);
    });
    return () => {current = false;};
  },[groupId,mode,load,player]);

  async function act(enroll) {
    if (active.current || !value) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      if (enroll) {
        const result = await enablePush();
        if (!result.ok) {
          setError(result.error || 'This Device Could Not Be Enrolled.');
          return;
        }
        setEnrolled(true);
      } else {
        await alertControl(groupId,mode,value);
        toast.success('Alert Settings Saved');
        onClose();
      }
    } catch {
      setError(enroll ? 'Device Enrollment Unconfirmed.' : 'Save Unconfirmed. Check Your Times And Try Again.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  const quiet = Boolean(value?.start || value?.end);
  const invalid = quiet && (!value.start || !value.end || value.start === value.end);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return <CasinoActionDialog open title={report ? 'Delivery Report' : player ? 'My Game Alerts' : 'Automatic Alerts'}
    eyebrow="Home Game" busy={busy} confirmDisabled={!report && (!value || invalid)}
    confirmLabel={report ? 'Refresh' : 'Save Settings'} cancelLabel="Back"
    onClose={onClose} onConfirm={() => report ? setLoad(x => x+1) : act(false)}>
    <fieldset className={styles.panel} disabled={busy}>
      {!value && !error && <p role="status">Loading Alerts...</p>}
      {!value && error && <button type="button" onClick={() => setLoad(x => x+1)}>Try Again</button>}
      {value && report && <><Coverage groupId={groupId}/><DeliveryReport rows={value} /></>}
      {value && !report && <>
        {player ? <>
          {enrolled ? <p>Push Enabled On This Device</p> :
            <button type="button" onClick={() => act(true)}>Enable Device Push</button>}
          {enrolled && <DeviceTest/>}
          <small>Device Enrollment Applies To Your Account. Group And Account Preferences Both Apply.</small>
          <label>Push Frequency
            <select value={value.frequency} onChange={e => setValue(old => ({...old,frequency:e.target.value}))}>
              <option value="all">All Selected Alerts</option>
              <option value="essential">Essential Only</option>
              <option value="off">In App Only</option>
            </select>
          </label>
          {value.frequency==='essential' && <small>Includes Cancellations, Schedule Changes, Reservations, Offers, Late Arrivals And Two-Hour Reminders.</small>}
          <AlertSwitch label="Quiet Hours" enabled={quiet}
            onChange={enabled => setValue(old => ({...old,start:enabled?'22:00':null,end:enabled?'07:00':null}))} />
          {quiet && <>
            <small>In App Only During Quiet Hours · {value.zone}</small>
            {value.zone!==localZone && <button type="button" onClick={() => setValue(old => ({...old,zone:localZone}))}>Use {localZone}</button>}
            <label>Start<input type="time" value={value.start || ''} onChange={e => setValue(old => ({...old,start:e.target.value}))} /></label>
            <label>End<input type="time" value={value.end || ''} onChange={e => setValue(old => ({...old,end:e.target.value}))} /></label>
            {invalid && <p role="alert">Choose Different Start And End Times.</p>}
          </>}
          <small>Turn Off An Alert To Stop It In This Group, Including In Your Inbox.</small>
        </> : <small>Choose Automatic Updates For This Group. Players Can Mute Any Update. Room Streams Require Player Opt-In.</small>}
        {Object.entries(labels).filter(([k]) => player || k!=='announcement').map(([k,label]) =>
          <AlertSwitch key={k} label={label} enabled={!value.muted.includes(k)} onChange={enabled =>
            setValue(old => ({...old,muted:enabled ? old.muted.filter(v => v!==k) : [...old.muted,k]}))} />)}
      </>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </CasinoActionDialog>;
}

export default function HomeAlertPreferences({ groupId, nights, showGame }) {
  const [open,setOpen] = useState(false);
  return <>
    <MyAvailability key={groupId} groupId={groupId} nights={nights} showGame={showGame}/>
    <MatchSubscriptions key={'extras-'+groupId} groupId={groupId}/>
    <MyAttendance key={"attendance-"+groupId} groupId={groupId}/>
    <button type="button" className={styles.action} onClick={() => setOpen(true)}>My Game Alerts</button>
    {open && createPortal(<AlertDialog key={groupId} groupId={groupId} mode="player" onClose={() => setOpen(false)} />,document.body)}
  </>;
}

function MatchCalendar({groupId,value,nights,showGame}) {
  const days=availabilityCalendar(groupId,value,nights);
  if (!days.length) return null;
  return <details>
    <summary>Next Two Weeks · {days.filter(d=>d.available).length} Available Days</summary>
    <small>Preview With Your Current Choices In {value.zone}. Save Availability To Share With Hosts. Check The Lineup Before Making Plans.</small>
    <div className={styles.pair}>
      {days.map(day=><article key={day.date}>
        <strong>{new Date(day.date+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'})}</strong>
        <p>{day.paused?'Paused':day.available?'Available':'Not Selected'}</p>
        {day.choices.map(game=><button type="button" key={game.id} onClick={()=>showGame(game.id)}
          aria-label={day.date+' · '+game.time+' · '+game.reason+' · Review Game'}>{game.time} · {game.reason} · Review Game</button>)}
      </article>)}
    </div>
  </details>;
}

function MyAvailability({groupId,nights,showGame}) {
  const [value,setValue]=useState(null);
  const [input,setInput]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const sending=useRef(false);
  const panel=useRef(null);
  const cache='hg-claim:'+groupId;
  useEffect(()=>{
    let key=new URLSearchParams(window.location.hash.slice(1)).get('claim');
    try { key=key || sessionStorage.getItem(cache); } catch { /* Manual entry remains available. */ }
    if (key && /^[a-f0-9-]{36}$/i.test(key)) {
      setInput(key);
      panel.current.open=true;
    }
  },[cache]);
  async function update(action) {
    if (sending.current) return;
    sending.current=true; setBusy(true); setError(''); setNotice('');
    try {
      const key=input.trim().split('#claim=').pop();
      if (action==='claim' && !/^[a-f0-9-]{36}$/i.test(key)) throw new Error('Paste The Claim Link From Your Host.');
      if (action==='claim') {
        const result=await rosterCall(supabase,groupId,'claim',{key});
        setValue(current=>({...current,pending:result.pending}));
      } else {
        if (action==='availability' && value.dates?.[0]!==getLocalDateKey(value.zone)) {
          throw new Error('The Room Date Changed. Refresh Availability Before Saving.');
        }
        const result=action==='availability'
          ? await smartCall(groupId,'save',profilePayload(value)) : await smartCall(groupId,'profile');
        if (!Array.isArray(result?.days) || !Array.isArray(result.dates) || result.dates.length!==14 ||
            !result.zone || typeof result.today!=='boolean' || typeof result.standby!=='boolean') {
          throw new Error('Availability Unconfirmed. Refresh Before Trying Again.');
        }
        setValue(profileForm(result));
      }
      if (action==='claim') {
        try { sessionStorage.removeItem(cache); } catch { /* Single use is enforced on the server. */ }
        setInput('');
        setNotice('Request Sent For Host Review.');
      }
      if (action==='availability') setNotice('Availability Saved.');
    } catch(err) {setError(err.message);}
    finally {sending.current=false; setBusy(false);}
  }
  return <details ref={panel} className={styles.roster} onToggle={e=>{
    if (e.currentTarget.open && !value) update('mine');
  }}>
    <summary>{input?'Claim Your Player Record':'Availability And Standby'}</summary>
    <fieldset disabled={busy} className={styles.panel}>
      {value && <>
        {value.pending && <p>Waiting For Host Approval.</p>}
        {value.linked>0 && <p>Guest Records Linked · {value.linked}</p>}
        <label>Claim Link From Host<input value={input} onChange={e=>setInput(e.target.value)}
          autoComplete="off" placeholder="Paste Your Private Link"/></label>
        {input && <button type="button" onClick={()=>update('claim')}>Request History Link</button>}
        <small>Share Your Availability With The Hosts · {value.zone}. Changes Here Do Not Reserve A Seat.</small>
        <AlertSwitch label="Available Tonight" enabled={value.today} onChange={today=>setValue(old => ({...old,today}))}/>
        <strong>Weekly Availability</strong>
        <div className={styles.week}>
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=>
            <button type="button" key={day} aria-pressed={value.days.includes(i)} onClick={()=>{
              setValue(old => ({...old,days:old.days.includes(i) ? old.days.filter(n=>n!==i) : [...old.days,i]}));
            }}>{day}</button>)}
        </div>
        <MatchingPreferences value={value} setValue={setValue}/>
        {nights && showGame && <MatchCalendar groupId={groupId} value={value} nights={nights} showGame={showGame}/>}
        <AlertSwitch label="Standby Alerts" enabled={value.standby} onChange={standby=>setValue(old => ({...old,standby}))}/>
        <small>Get Open Seat Alerts For Selected Dates When The Waitlist Clears. Your Game Alert Preferences Apply.</small>
        {value.standby && !(value.today || value.days.length || (value.preferences.invites && value.preferences.vote)) && <small>Choose Tonight Or A Weekday To Receive Alerts.</small>}
        <button type="button" onClick={()=>update('availability')}>Save Availability</button>
      </>}
      {error && <><p role="alert">{error}</p><button type="button" onClick={()=>update('mine')}>Refresh Availability</button></>}
      {(busy || notice) && <p role="status">{busy?'Checking Availability...':notice}</p>}
    </fieldset>
  </details>;
}
