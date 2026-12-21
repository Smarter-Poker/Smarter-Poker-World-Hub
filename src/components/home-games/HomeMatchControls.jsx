import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import styles from './HomeAlertPreferences.module.css';

async function control(group,action,input={}) {
  const {data,error}=await supabase.rpc('hg_match_control',{p_group:group,p_action:action,p_data:input});
  if (!data || error) throw new Error('Could Not Verify This Group. Refresh And Try Again.');
  return data;
}

const topics={
  confirmed:'Game Is On',preferred:'Preferred Seat Opens',location:'Game Location Changes',
  friend:'When A Friend Joins The Lineup',reconfirm:'Reconfirm With The Two-Hour Reminder',
  deadline:'My Decision Deadline As Game Host',
};

export function MatchSubscriptions({groupId}) {
  const [settings,setSettings]=useState(null);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const active=useRef(false);
  async function load(save) {
    if (active.current) return;
    active.current=true;
    setBusy(true);setNote('');
    try {
      const data=await control(groupId,save?'settings':'read',save?{topics:settings.topics}:{});
      setSettings(data);
      if (save) setNote('Optional Alerts Saved.');
    } catch (err) {setNote(err.message);}
    finally {active.current=false;setBusy(false);}
  }
  return <details className={styles.roster} onToggle={e=>{if(e.currentTarget.open && !settings) load(false);}}>
    <summary>Optional Game Alerts</summary>
    <fieldset className={styles.panel} disabled={busy}>
      <small>Choose Extra Updates In This Group. Device Push, Quiet Hours And Muted Alert Categories Still Apply.</small>
      {settings && <>
        {Object.entries(topics).filter(([id])=>settings.staff || id!=='deadline').map(([id,label])=>{
          const enabled=settings.topics.includes(id);
          return <button key={id} type="button" aria-pressed={enabled}
            onClick={()=>{setNote('');setSettings({...settings,topics:enabled?settings.topics.filter(t=>t!==id):[...settings.topics,id]});}}>
            {label}<span>{enabled?'On':'Off'}</span></button>;
        })}
        <small>Choose Your Preferred Number At The Table. The Waitlist Keeps Priority. Friend Alerts Require Both Players To Opt In.</small>
        <small>Location And Game Confirmation Use Schedule Changes. Friend Alerts Use RSVP Updates.</small>
        {settings.staff && <small>Decision Alerts Use Schedule Changes And The Decision Time You Set In Game Night Mode.</small>}
      </>}
      <button type="button" onClick={()=>load(Boolean(settings))}>{settings?'Save Optional Alerts':'Refresh'}</button>
      {(busy || note) && <p role="status">{busy?'Checking Alerts...':note}</p>}
    </fieldset>
  </details>;
}

export function Reachability({groupId}) {
  const [result,setResult]=useState();
  const [word,setWord]=useState('');
  const [selection,setSelection]=useState('');
  async function check() {
    setResult(null);
    try {setResult((await control(groupId,'members')).members);}
    catch {setResult(false);}
  }
  return <details onToggle={e=>{if (e.currentTarget.open && !result) check();}}>
    <summary>Member Push Readiness</summary>
    <div className={styles.panel}>
      <small>Last 30 Days In This Group · Messages With At Least One Provider Acceptance, Failure, Device Receipt Or Display Confirmation. Counts Can Overlap. A Display Does Not Prove A Player Read It. Older And Unsupported Devices May Have No Receipt.</small>
      {result && <>
        <label>Find A Player<input value={word} maxLength={100} onChange={e=>setWord(e.target.value)}/></label>
        <label>Push Status<select value={selection} onChange={e=>setSelection(e.target.value)}>
          <option value="">All Members</option><option value="yes">Enabled</option><option value="no">Unavailable</option>
        </select></label>
        <div className={styles.preview}>
          {result.filter(p=>(!selection || (selection==='yes')===p.enabled) &&
            p.name.toLowerCase().includes(word.trim().toLowerCase())).map(p=>
              <p key={p.member}>{p.name} · {p.member.slice(-6)} · {p.enabled?'Enabled':'Unavailable'}<br/>{p.accepted} Accepted · {p.failed} Failed · {p.received} Received · {p.displayed} Displayed</p>)}
        </div>
      </>}
      {result===false && <button type="button" onClick={check}>Retry Readiness</button>}
      {result===null && <p role="status">Checking Devices...</p>}
    </div>
  </details>;
}

export function Invitations({groupId,game,review}) {
  const [insights,setInsights]=useState();
  useEffect(()=>{
    let active=true;
    control(groupId,'insights',{game}).then(data=>{if(active)setInsights(data);})
      .catch(()=>{if(active)setInsights(null);});
    return ()=>{active=false;};
  },[groupId,game,review]);
  if (!insights?.people) return insights===null?<small>Insights Unavailable. Check Your Access.</small>:null;
  const people=insights.people;
  const needed=Math.max(0,(insights.minimum||0)-insights.coming);
  const next=people.filter(p=>p.second);
  const silence=people.filter(p=>!p.response);
  const regulars=silence.filter(p=>p.regular || p.visits>=2);
  const history=review?.players.map(p=>{
    const hits=people.filter(x=>x.member.endsWith(p.suffix)&&x.name===p.name);
    return hits.length===1 && hits[0].visits?hits[0]:null;
  }).filter(Boolean);
  return <article className={styles.panel}>
    <strong>Jarvis · Fill My Game</strong>
    <p>{insights.coming} Coming · {silence.length} Unanswered · {next.length} Interested In Another Table</p>
    <p>{next.length>=2?'Review Second Table Interest Before Inviting More Players.':
      needed?('You Need '+needed+' More To Reach The Minimum.'):regulars.length?'Start With Regulars Who Have Not Replied.':'Check The Preview For Eligible Standby Players.'}</p>
    {!!history?.length && <p>Past Check-Ins On This Weekday · {history.map(p=>p.name+' ('+p.visits+')').join(', ')}</p>}
    <details>
      <summary>Responses And Second Table Interest</summary>
      <small>Current Status Only. The Invitation Preview Determines Who Receives A Message.</small>
      <div className={styles.preview}>{people.map(p=><p key={p.member}>{p.name} · {p.member.slice(-6)} · {
        p.acknowledged?'Acknowledged':p.reconfirmed?'Reconfirmed':p.response==='yes'?'Coming':p.response==='maybe'?'Maybe':
          p.response==='waitlist'?'Waiting':p.response==='no'?'Declined':'Unanswered'}
        {p.second?' · Second Table':''}{p.regular?' · Regular':''}{p.visits?' · '+p.visits+' Weekday Check-Ins':''}</p>)}</div>
    </details>
  </article>;
}
