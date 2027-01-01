import { NightPlanning, MyAttendance } from './HomeSmartFill';
import {homeGameUrl} from '../../lib/home-games/urls.js';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { importNames, readRosterFile, rosterCall } from './rosterImport.mjs';
import styles from './HomeAlertPreferences.module.css';

const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function GuestImport({people, onImport, pasted}) {
  const [text,setText]=useState(pasted?.text || '');
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [picker,setPicker]=useState(false);
  useEffect(()=>setPicker(Boolean(navigator.contacts?.select)),[]);
  async function preview(read) {
    setResult(null); setError(''); setBusy(true);
    try { setResult(importNames(await read(),people)); }
    catch(err) { setError(err.name==='AbortError'?'Selection Cancelled.':err.message); }
    finally { setBusy(false); }
  }
  // Names sent from another roster tool open here, ready to preview.
  useEffect(()=>{ if (pasted) { setResult(null); setText(pasted.text); } },[pasted]);
  return <details open={pasted ? true : undefined}>
    <summary>Add Guests Or Import Players</summary>
    <fieldset disabled={busy} className={styles.panel}>
      <small>Use The Name Column Or Put Names First. We Only Import Names. We Never Match Accounts Or Send Invitations Automatically.</small>
      <label>Paste Names Or Excel Rows
        <textarea rows={3} maxLength={32000} value={text} placeholder="One Name Per Line"
          onChange={e=>{setResult(null);setText(e.target.value);}}/>
      </label>
      <button type="button" disabled={!text.trim()} onClick={()=>preview(()=>text)}>Preview Names</button>
      <label>CSV, Excel Or Text File (500 KB)
        <input type="file" accept=".csv,.xlsx,.tsv,.txt" onChange={e=>{
          const file=e.target.files?.[0]; e.target.value='';
          if (file) preview(()=>readRosterFile(file));
        }}/>
      </label>
      {picker && <button type="button" onClick={()=>preview(async()=>{
        const selected=await navigator.contacts.select(['name'],{multiple:true});
        return selected.map(contact=>[contact.name?.[0]]);
      })}>Choose Contacts</button>}
      {busy && <p role="status">Reading Names...</p>}
      {error && <p role="alert">{error}</p>}
      {result && <>
        <p>{result.names.length} New · {result.duplicates} Duplicate · {result.rejected} Invalid</p>
        {result.overlaps>0 && <small>{result.overlaps} Names Match Existing Members. These Will Create Separate Guest Records.</small>}
        {result.names.length>100 ? <small>Split The List Into Groups Of 100 Or Fewer.</small> : <>
          <div className={styles.preview}>{result.names.map(p=><div key={p.name}>{p.name}</div>)}</div>
          <button type="button" disabled={!result.names.length} onClick={async()=>{
            if (await onImport(result.names)) { setResult(null); setText(''); }
          }}>Add {result.names.length} {result.names.length===1?'Guest':'Guests'}</button>
        </>}
      </>}
    </fieldset>
  </details>;
}

function PlayerDetails({person,people,run,groupId}) {
  const [tags,setTags]=useState(person.tags.join(', '));
  const [note,setNote]=useState(person.note);
  const [regular,setRegular]=useState(Boolean(person.regular));
  const [link,setLink]=useState('');
  const [copied,setCopied]=useState('');
  const [confirmState,setConfirmState]=useState(null);
  const claimant=people.find(p=>p.id===person.claimant && !p.guest);
  const id=person.id;
  async function issue() {
    setLink(''); setCopied('');
    const result=await run('invite',{id});
    if (!result) return;
    if (!result.code || !result.key) return;
    const invitation=new URL(homeGameUrl({club_code:result.code}),'https://smarter.poker');
    invitation.hash=new URLSearchParams({claim:result.key}).toString();
    setLink(invitation.href);
  }
  return <article className={styles.panel}>
    <strong>{person.name} · {person.guest?'Guest':'Member'} · {id.slice(-6)}</strong>
    <small>{person.games} Games Attended{person.latest ? ' · Last Played '+new Date(person.latest).toLocaleDateString() : ''}</small>
    {!person.guest && <small>{person.standby?'Standby On':'Standby Off'} · {person.tonight?'Tonight · ':''}
      {person.days.length ? person.days.map(n=>weekdays[n]).join(', ') : 'No Weekly Availability'}</small>}
    {!person.guest && <MyAttendance groupId={groupId} memberId={person.id}/>}
    <label>Host Tags (Comma Separated)<input value={tags} onChange={e=>setTags(e.target.value)} maxLength={510}/></label>
    <label>Private Staff Notes<textarea rows={2} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <button type="button" aria-pressed={regular} onClick={()=>setRegular(!regular)}>Regular Player<span>{regular?'Yes':'No'}</span></button>
    <button type="button" onClick={()=>run('edit',{id,tags:tags.split(','),note,regular})}>Save Player Details</button>
    {person.guest && <>
      {claimant ? <>
        <small>Verify {claimant.name} ({claimant.id.slice(-6)}) Before Linking. History, Tags And Notes Will Move To Their Account. This Cannot Be Undone Here.</small>
        <button type="button" onClick={()=>setConfirmState({
          message:'Link '+person.name+' To '+claimant.name+' And Merge Their History?',
          action:'approve',
          payload:{id,claimant:claimant.id},
        })}>Link To {claimant.name}</button>
      </> : <>
        <small>Share Privately With One Player. The Link Expires In Seven Days. They Must Join, Request A Match And Receive Your Approval.</small>
        <button type="button" onClick={issue}>{person.invited?'Replace':'Create'} Claim Link</button>
        {link && <>
          <label>Private Claim Link<input value={link} readOnly onFocus={e=>e.target.select()}/></label>
          <button type="button" onClick={async()=>{
            try {await navigator.clipboard.writeText(link);setCopied('Copied');}
            catch {setCopied('Select The Link To Copy Manually.');}
          }}>{copied || 'Copy Link'}</button>
        </>}
      </>}
      {person.invited && <button type="button" onClick={async()=>{
        if (await run('revoke',{id})) setLink('');
      }}>Revoke Link Or Request</button>}
      <button type="button" onClick={()=>setConfirmState({
        message:'Archive This Guest And Revoke Any Link?',
        action:'archive',
        payload:{id},
      })}>Archive Guest</button>
      {confirmState && <div role="dialog" aria-modal="true" aria-label="Confirm Roster Action" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',marginTop:8}}>
        <p>{confirmState.message}</p>
        <div style={{display:'flex',gap:8,marginTop:8}}>
          <button type="button" onClick={()=>setConfirmState(null)}>Cancel</button>
          <button type="button" onClick={()=>{const next=confirmState;setConfirmState(null);run(next.action,next.payload);}}>Confirm</button>
        </div>
      </div>}
    </>}
  </article>;
}

export default function HomeRoster({groupId,pasted=null}) {
  return <Roster key={groupId} groupId={groupId} pasted={pasted}/>;
}

function Roster({groupId,pasted}) {
  const [list,setList]=useState(null);
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState('');
  const [claims,setClaims]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef(false);
  const panel=useRef(null);
  // Opening the panel loads the roster through onToggle below.
  useEffect(()=>{
    if (!pasted || !panel.current) return;
    panel.current.open=true;
    panel.current.scrollIntoView?.({block:'start'});
  },[pasted]);
  async function run(action,data) {
    if (active.current) return;
    active.current=true; setBusy(true); setNotice(''); setError('');
    try {
      const call=(a)=>rosterCall(supabase,groupId,a,data);
      const result=await call(action);
      setList(action==='list' ? result : await rosterCall(supabase,groupId,'list'));
      if (action==='import') setNotice(result.added+' Added · '+result.skipped+' Already On File');
      else if (action!=='list') setNotice(action==='approve'?'History Linked.':action==='invite'?'Private Link Ready.':'Changes Saved.');
      return result;
    } catch(err) { setList(null); setError(err.message); }
    finally { active.current=false; setBusy(false); }
  }
  const people=list?.people || [];
  const filtered=people.filter(p=>(!claims || p.claimant) && [p.name,...p.tags].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const person=people.find(p=>p.id===selected);
  return <details ref={panel} className={styles.roster} onToggle={e=>{
    if(e.target===e.currentTarget && e.currentTarget.open && !busy) run('list');
  }}>
    <summary>Player Roster And Imports</summary>
    <fieldset className={styles.panel} disabled={busy}>
      {list && <>
        <NightPlanning groupId={groupId}/>
        <GuestImport people={people} pasted={pasted} onImport={names=>run('import',{people:names})}/>
        <small>{people.length} Players · {people.filter(p=>p.claimant).length} Claim Requests · {list.zone}</small>
        <button type="button" aria-pressed={claims} onClick={()=>{setClaims(!claims);setSelected('');}}>Claim Requests Only<span>{claims?'On':'Off'}</span></button>
        <label>Find By Name Or Tag<input type="search" value={search} onChange={e=>{setSelected('');setSearch(e.target.value);}} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (search)) { e.preventDefault(); e.stopPropagation(); setSelected('');setSearch(''); } }}/></label>
        <label>Player
          <select value={person?.id || ''} onChange={e=>{setSelected(e.target.value);setNotice('');}}>
            <option value="">{filtered.length?'Choose A Player':'No Matching Players'}</option>
            {filtered.map(p=><option key={p.id} value={p.id}>{p.claimant?'Claim · ':''}{p.name} · {p.guest?'Guest':p.regular?'Regular':'Member'} · {p.id.slice(-6)}</option>)}
          </select>
        </label>
        {person && <PlayerDetails groupId={groupId} key={person.id} person={person} people={people} run={run}/>}
      </>}
      <button type="button" onClick={()=>{setSelected('');run('list');}}>Refresh Roster</button>
      {(busy || notice) && <p role="status">{busy?'Updating Roster...':notice}</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </details>;
}
