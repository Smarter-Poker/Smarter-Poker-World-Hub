import { useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import styles from './HomeAlertPreferences.module.css';

export async function smartCall(groupId, action, input={}) {
  const {data,error}=await supabase.rpc('hg_smart_fill',{p_group:groupId,p_action:action,p_input:input});
  if (error || !data) {
    if (error?.message==='Invalid preferences') throw new Error('Check Your Time Window, Preferred Date, Vacation And Distance.');
    if (error?.message==='Review unavailable') throw new Error('Attendance Changed. Refresh Before Reviewing.');
    if (error?.code==='42501') throw new Error('Check Your Group Access.');
    throw new Error('Could Not Confirm. Check Your Connection And Try Again.');
  }
  return data;
}

function localDate(d) {
  return new Date(d+'T12:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
}

export function profileForm(data) {
  const p=data.preferences || {};
  return {...data,preferences:{
    invites:Boolean(p.invites),short_notice:p.short_notice!==false,
    games:(p.games || []).join(', '),stakes:(p.stakes || []).join(', '),
    format:p.formats?.length===1?p.formats[0]:'',
    earliest:p.earliest?.slice(0,5)||'',latest:p.latest?.slice(0,5)||'',
    vacation:p.vacation || '',vote:p.vote || '',miles:p.miles??'',max_miles:p.max_miles??'',
  }};
}

export function profilePayload(value) {
  const {days,today,standby,preferences:p}=value;
  const split=text=>text.split(',').map(v=>v.trim()).filter(Boolean);
  const number=text=>text==='' ? null : Number(text);
  if (p.max_miles!=='' && p.miles==='') throw new Error('Add Your Estimated Distance To Use A Travel Limit.');
  if (p.earliest && p.earliest===p.latest) throw new Error('Choose Different Start Times Or Leave Both Blank.');
  if (p.invites && p.vote && p.vacation && p.vote<=p.vacation) throw new Error('Choose A Preferred Date After Your Vacation.');
  for (const miles of [p.miles,p.max_miles]) {
    if (miles!=='' && (!Number.isInteger(Number(miles)) || miles<0 || miles>5000))
      throw new Error('Choose A Whole Number From 0 To 5,000 Miles.');
  }
  return {days,today,standby,preferences:{
    invites:p.invites,short_notice:p.short_notice,games:split(p.games),stakes:split(p.stakes),
    formats:p.format?[p.format]:[],earliest:p.earliest||null,latest:p.latest||null,
    vacation:p.vacation||null,vote:p.invites ? p.vote || null : null,miles:number(p.miles),max_miles:number(p.max_miles),
  }};
}

function Format({value,onChange}) {
  return <label>Format
    <select value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">Any Format</option><option value="cash">Cash</option><option value="tournament">Tournament</option>
    </select>
  </label>;
}

export function MatchingPreferences({value,setValue}) {
  const p=value.preferences;
  const set=(key,next)=>setValue({...value,preferences:{...p,[key]:next}});
  function toggle(field,title) {
    return <button type="button" aria-pressed={p[field]} onClick={()=>set(field,!p[field])}>
      {title}<span>{p[field]?'On':'Off'}</span>
    </button>;
  }
  function input(field,title,type='text',placeholder='') {
    return <label>{title}<input type={type} value={p[field]} placeholder={placeholder}
      onChange={e=>set(field,e.target.value)} maxLength={160}/></label>;
  }
  return <>
    {toggle('invites','Count Me For Game Planning')}
    <small>Opt In To Anonymous Date Totals And Matched Invitations For Regulars. Standby Players Can Receive Matched Invitations Separately.</small>
    {p.invites && <label>My Vote For The Next Game
      <select value={p.vote} onChange={e=>set('vote',e.target.value)}>
        <option value="">No Preference</option>
        {(value.dates || []).map(d=><option key={d} value={d}>{localDate(d)}</option>)}
      </select>
      <small>Your Vote Also Makes You Available On This Date.</small>
    </label>}
    <details>
      <summary>Game, Time And Travel Preferences</summary>
      <div className={styles.panel}>
        <small>Leave Fields Blank To Match Any Game. Lists Use Exact Entries Separated By Commas.</small>
        <Format value={p.format} onChange={next=>set('format',next)}/>
        {input('games','Game Types','text','NLHE, PLO, Mixed')}
        {input('stakes','Stakes','text','$1/$2, $2/$5')}
        <div className={styles.pair}>
          {input('earliest','Earliest Start','time')}
          {input('latest','Latest Start','time')}
        </div>
        <small>A Later Start Window Can Continue Past Midnight. Times Use {value.zone}.</small>
        {input('vacation','Pause Matches Through','date')}
        {toggle('short_notice','Last-Minute Invitations')}
        <small>Turn Off To Skip Invitations Within Two Hours Of Game Time. This Does Not Mute Alerts For Existing Plans.</small>
        {input('miles','My Distance To This Game (Miles)','number')}
        {input('max_miles','Travel Limit (Miles)','number')}
        <small>Use Your Own Estimate. We Do Not Need Your Exact Location.</small>
      </div>
    </details>
  </>;
}

export function NightPlanning({groupId}) {
  const [criteria,setCriteria]=useState({time:'19:00',game:'',stakes:'',format:''});
  const [otherTime,setOtherTime]=useState('');
  const [selected,setSelected]=useState([]);
  const [dates,setDates]=useState([]);
  const [result,setResult]=useState(null);
  const compare=result?.dates.filter(d=>!selected.length||selected.includes(d.date)) || [];
  const [minutes,setMinutes]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const lock=useRef(false);
  function change(key,val) {
    setCriteria(old=>({...old,[key]:val}));setResult(null);setNotice('');setError('');
  }
  async function act(save) {
    if (lock.current) return;
    lock.current=true;setBusy(true);setNotice('');setError('');
    try {
      if (save) {
        const out=await smartCall(groupId,'deadline',{minutes:minutes===''?null:Number(minutes)});
        setMinutes(out.minutes??'');setNotice('Cancellation Notice Saved.');
      } else {
        const times=Array.from(new Set([criteria.time,otherTime].filter(Boolean)));
        const forecasts=await Promise.all(times.map(time=>smartCall(groupId,'best',{...criteria,time})));
        const rows=forecasts.flatMap((data,i)=>data.dates.map(row=>({...row,time:times[i]})))
          .sort((a,b)=>b.available-a.available || b.votes-a.votes || (a.date+a.time).localeCompare(b.date+b.time));
        const all=Array.from(new Set(rows.map(d=>d.date))).sort();
        setDates(all);setSelected(prior=>prior.filter(d=>all.includes(d)));
        setResult({...forecasts[0],dates:rows});setMinutes(forecasts[0].minutes??'');
      }
    } catch(err) {setError(err.message);}
    finally {lock.current=false;setBusy(false);}
  }
  return <details onToggle={e=>{if (e.currentTarget.open && !result) act(false);}}>
    <summary>Best Night And Cancellation Notice</summary>
    <fieldset className={styles.panel} disabled={busy}>
      <label>Start Time<input type="time" value={criteria.time} onChange={e=>change('time',e.target.value)}/></label>
      <label>Another Start Time (Optional)<input type="time" value={otherTime} onChange={e=>{setOtherTime(e.target.value);setResult(null);}}/></label>
      <Format value={criteria.format} onChange={val=>change('format',val)}/>
      <label>Game Type<input value={criteria.game} placeholder="Any" maxLength={40} onChange={e=>change('game',e.target.value)}/></label>
      <label>Stakes<input value={criteria.stakes} placeholder="Any" maxLength={40} onChange={e=>change('stakes',e.target.value)}/></label>
      <button type="button" onClick={()=>act(false)} disabled={!criteria.time}>Compare Nights</button>
      {result && <>
        <small>Next Two Weeks · {result.zone} · Planning Opt-Ins Only. Votes Are Included In Availability.</small>
        <details>
          <summary>{selected.length?selected.length+' Dates Selected':'Compare Specific Dates'}</summary>
          <div className={styles.panel}>
            {dates.map(d=><button key={d} type="button" aria-pressed={selected.includes(d)}
              onClick={()=>setSelected(old=>old.includes(d)?old.filter(t=>t!==d):[...old,d])}>
              {localDate(d)}{selected.includes(d)?' ✓':''}</button>)}
            <button type="button" onClick={()=>setSelected([])}>Show All Dates</button>
          </div>
        </details>
        {compare[0]?.available ? <>
          <strong>Best Match · {localDate(compare[0].date)} At {compare[0].time}</strong>
          <div className={styles.preview}>
            {compare.map(row=><p key={row.date+row.time}>{localDate(row.date)} · {row.time} · {row.available} Available · {row.votes} {row.votes===1?'Vote':'Votes'}</p>)}
          </div>
        </> : <p>No Matching Availability Yet.</p>}
        <label>Requested Cancellation Notice
          <select value={minutes} onChange={e=>setMinutes(e.target.value)}>
            <option value="">No Deadline</option>
            {[0,30,60,120,240,720,1440,2880].map(n=>
              <option key={n} value={n}>{n===0?'By Game Time':n===30?'30 Minutes':n===60?'1 Hour':(n/60)+' Hours'}</option>)}
          </select>
        </label>
        <small>Applies To This Group. Late Cancellations Stay Private And Do Not Create Automatic Penalties. RSVP Closing Rules Still Apply.</small>
        <button type="button" onClick={()=>act(true)}>Save Notice</button>
      </>}
      {busy && <p role="status">Checking Availability...</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </details>;
}

const attendanceLabels={excused:'Excused',absent:'No Show',present:'Attended (Corrected)',attended:'Attended',
  cancelled:'Game Cancelled',coming:'Coming',late:'Late Cancellation',withdrawn:'Cancelled RSVP',unverified:'Attendance Unverified'};

export function MyAttendance({groupId,memberId}) {
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function load(event,state) {
    if (lock.current) return;
    lock.current=true;setBusy(true);setError('');
    try {
      setResult(await smartCall(groupId,event?'review':memberId?'attendance':'mine',{event,state,member:memberId}));
    } catch(err) {setError(err.message);setResult(null);}
    finally {lock.current=false;setBusy(false);}
  }
  const count=(...states)=>result?.history.filter(r=>states.includes(r.state)).length || 0;
  return <details className={memberId?undefined:styles.roster} onToggle={e=>{if(e.currentTarget.open) load();}}>
    <summary>{memberId?'Review Private Attendance':'My Attendance And Cancellation Notice'}</summary>
    <fieldset disabled={busy} className={styles.panel}>
      {result && <>
        <small>{result.minutes==null?'No Cancellation Notice Requested.':'Cancel At Least '+result.minutes+' Minutes Before Game Time.'} Only You And Group Staff Can Review This Record.</small>
        {memberId && <small>Correct Attendance Or Excuse An Absence. Reviews Prevent Future Automatic No-Shows For That Game. Prior Moderation And Strikes Stay Separate.</small>}
        {!!result.history.length && <>
          <strong>Last {result.history.length} Records</strong>
          <p>{result.history.filter(row=>row.reserved).length} Reserved · {count('coming')} Coming · {count('attended','present')} Attended · {count('withdrawn','late')} Cancelled · {count('absent')} No Show · {count('excused')} Excused</p>
        </>}
        {!result.history.length && <p>No Attendance Records Yet.</p>}
        {result.history.map(row=><article key={row.event} className={styles.panel}>
          <strong>{row.title || 'Home Game'} · {row.date}</strong>
          <p>{attendanceLabels[row.state]}</p>
          {row.deadline && row.state==='coming' && <small>Cancel By {new Date(row.deadline).toLocaleString()} (Local Time)</small>}
          {memberId && !['attended','cancelled'].includes(row.state) && <>
            {row.state!=='excused' && <button type="button" onClick={()=>load(row.event,'excused')}>Excuse Absence</button>}
            {row.finished && row.state!=='present' && <button type="button" onClick={()=>load(row.event,'present')}>Correct To Attended</button>}
          </>}
        </article>)}
      </>}
      {busy && <p role="status">Checking Attendance...</p>}
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={()=>load()}>Refresh Attendance</button>
    </fieldset>
  </details>;
}
