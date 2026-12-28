import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {getSafeUser} from '../../lib/authUtils';
import {nextGame} from '../../lib/home-games/playerSchedule.mjs';
import {transferCandidates} from '../../lib/home-games/hostTools.mjs';
import {hostTopics,diagnose} from '../../lib/home-games/hostHelp.mjs';

import {evidenceAnswer,suggestedDraft} from '../../lib/home-games/hostForecast.mjs';
import useHomeFeatureSwitches from './useHomeFeatureSwitches';
import {hostSuggestion} from '../../lib/home-games/hostPreparation.mjs';
import {HOST_GUIDE_PATH,HOST_GUIDE_SECTIONS} from '../../lib/home-games/hostGuide.mjs';

const lessons=[
  ['start','What Do You Set Before Inviting Players?','House Rules And A Real Schedule','A Public Street Address',0],
  ['seats','What Happens When The Table Is Full?','Promise An Extra Seat','Use The Waiting List And Review Offers',1],
  ['alerts','How Do You Announce A Delay?','Review The Audience And Updated Time Before Sending','Assume Everyone Saw The Edit',0],
  ['rules','Two Players Disagree During A Hand. What Comes First?','Pause Play, Hear Both Sides And Apply The Posted Rules','Let The Biggest Stack Decide',0],
  ['money','Can The Host Take A Seat Fee?','Yes, If Everyone Agrees','No Host Fees Or Rake',1],
  ['law','Who Checks Local Age And Hosting Rules?','The Host Before Play','Players After The Game',0],
  ['safety','Where Should Players Get The Address?','The Group Feed','Directly From The Host',1],
  ['after','What Should A Public Recap Include?','Private Messages','A Summary Without Personal Details',1],
  ['seats','What Belongs In A Tournament Plan?','Level Times, Blind Increases And Scheduled Breaks','An Unannounced Midgame Rule Change',0],
  ['rules','How Can A New Player Learn Table Etiquette?','Assume Everyone Knows The Rules','Explain The Action And Invite Questions',1],
  ['safety','A Player Wants To Stop. What Should You Do?','Support Their Decision And Offer A Break','Encourage One More Buy-In',0],
  ['start','A Player Asks About Accessibility. What Comes Next?','Post Their Needs Publicly','Discuss Accommodations In Private',1],
  ['alerts','What If The Connection Drops During Check-In?','Check Pending Changes Before Repeating A Move','Repeat Every Action Immediately',0],
];

function HostAcademy({userId}) {
  const key=userId ? 'hg.host-course.v2:'+userId : null;
  const [saved,setSaved]=useState(false);
  const [completed,finish]=useState(null);
  const [step,advance]=useState(0);
  const [retry,mark]=useState(false);
  useEffect(()=>{
    if (!key) return;
    let active=true;
    let localLoaded=false;
    try {
      const state=JSON.parse(window.localStorage.getItem(key));
      if (state && Number.isInteger(state.step) && state.step>=1 && state.step<=lessons.length &&
          Number.isSafeInteger(state.at) && state.at>0 && state.at<=Date.now()) {
        advance(state.step);setSaved(true);localLoaded=true;
        if (state.step===lessons.length) finish(state.at);
      }
    } catch { setSaved(false); }
    if (!localLoaded && typeof getSafeUser === 'function') {
      Promise.resolve(getSafeUser(supabase)).then((user) => {
        if (!active) return;
        const remote = user?.user_metadata?.hg_host_academy_v2;
        if (!remote || !Number.isInteger(remote.step) || remote.step<1 || remote.step>lessons.length ||
            !Number.isSafeInteger(remote.at) || remote.at<=0 || remote.at>Date.now()) return;
        advance(remote.step); setSaved(true);
        if (remote.step===lessons.length) finish(remote.at);
      }).catch(() => {});
    }
    return () => { active=false; };
  },[key]);
  function record(next) {
    const at=Date.now();
    advance(next);mark(false);finish(next===lessons.length?at:null);
    if (!key) return;
    try {
      if (next) window.localStorage.setItem(key,JSON.stringify({step:next,at}));
      else window.localStorage.removeItem(key);
      setSaved(!!next);
    } catch { setSaved(false); }
    if (typeof supabase?.auth?.updateUser === 'function') {
      supabase.auth.updateUser({ data: { hg_host_academy_v2: next ? { step: next, at } : null } }).catch(() => {});
    }
  }
  function download() {
    const date=new Date(completed).toISOString().slice(0,10);
    const text=['Smarter.Poker · Home Games Host Academy','Personal Course Completion Record',date,
      lessons.length+' Lessons Completed',...lessons.map(([id,title],i)=>(i+1)+'. '+title),
      'Self-Study Only. This Record Does Not Certify Identity, Safety Or Legal Compliance.'].join('\n');
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');
    try {link.href=url;link.download='host-academy-'+date+'.txt';document.body.appendChild(link);link.click();}
    finally {link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
  }
  const lesson=lessons[step];
  const topic=HOST_GUIDE_SECTIONS.find(s=>s.id===lesson?.[0]);
  return <details>
    <summary>Host Academy · {step} Of {lessons.length}</summary>
    <progress aria-label="Host Course Progress" value={step} max={lessons.length}/>
    {step>0 && <p>{saved?'Progress Saved On This Device':'Progress Available In This Session Only'}</p>}
    {lesson ? <>
      <h3>{topic?.heading}</h3>
      <p aria-live="polite">{lesson[1]}</p>
      <nav>{lesson.slice(2,4).map((answer,i)=><button type="button" key={answer} onClick={()=>{
        if(i!==lesson[4]) {mark(true);return;}
        record(step+1);
      }}>{answer}</button>)}</nav>
      {retry&&<p role="status">Review This Lesson And Try Again.</p>}
      {topic?.points.map(point=><p key={point}>{point}</p>)}
    </> : <>
      <strong role="status">Host Practice Complete</strong>
      <p>This Exercise Does Not Verify Identity Or Guarantee Safety.</p>
      <p>Self-Study · {new Date(completed).toLocaleDateString()}</p>
      <button type="button" onClick={download}>Download Completion Record</button>
      <button type="button" onClick={()=>record(0)}>Practice Again</button>
    </>}
    <a href={HOST_GUIDE_PATH}>Read The Host Guide</a>
  </details>;
}

// Help And Troubleshooting: each question is answered by checking this
// group's own data (see diagnose in hostHelp.mjs), read when the section opens.
export default function HostHelp(props){
  return <><HelpForGame key={JSON.stringify([props.groupId,props.userId,props.gameId,props.row.owner])} {...props}/><HostAcademy key={props.userId} userId={props.userId}/></>;
}
function FillDraft({children}){
  const switches=useHomeFeatureSwitches();
  return switches.fill_my_game?children:<p>Smart Fill Is Paused.</p>;
}
function HelpForGame({groupId,row,gameId,events=[],members=[],readEvidence,reviewDraft}){
  const [snapshot,setFacts]=useState(null);
  let facts=snapshot;
  const seq=useRef(0);
  const [question,ask]=useState('');
  const topics=hostTopics(question);
  const selected=row.games.find(e=>e.id===gameId);
  const current=row.staff && (row.game||'')===(gameId||'');
  const draft=current&&reviewDraft?suggestedDraft(question,row,selected):null;
  const review=draft&&<button type="button" onClick={()=>reviewDraft(draft.audience,draft.message)}>{draft.label}</button>;
  const local=current?hostSuggestion(question,row,selected):'';
  const answer=current&&facts&&!/emergency|cancel|delay|reschedule/i.test(question)?
    evidenceAnswer(question,facts.room,selected,row.counts,facts.report)||local:local;
  useEffect(()=>()=>{seq.current++;},[]);
  async function load(){
    const n=++seq.current;
    const call=(fn,args)=>supabase.rpc(fn,args).then(r=>r.error?null:r.data,()=>null);
    setFacts(null);
    const [listing,report,host,open,room]=await Promise.all([
      row.owner?call('hg_listing',{p_group_id:groupId,p_changes:null}):Promise.resolve(null),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'report',p_settings:null}),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'host',p_settings:null}),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'events',p_settings:null}),
      readEvidence?.()||null,
    ]);
    if(n!==seq.current)return;
    const upcoming=events.filter(e=>['scheduled','confirmed'].includes(e.status));
    const game=selected ? {...events.find(e=>e.id===gameId),...selected} : events.find(e=>e.id===gameId && e.status==='in_progress') ||
      nextGame(upcoming.filter(e=>e.id===gameId),row.zone) || nextGame(upcoming,row.zone);
    const tables=Array.isArray(open)&&game?(open.find(g=>g.id===game.id)?.openTables||[]).length:null;
    setFacts({groupId,room,owner:!!row.owner,staff:!!row.staff,listing,report:Array.isArray(report)?report:null,
      hostMuted:host?.muted||null,game,openTables:Array.isArray(open)?(game?tables:0):null,
      counts:game&&game.id===row.game?row.counts:null,
      coHosts:Array.isArray(members)?transferCandidates(members,row.owner_id).length:null});
  }
  // Counts and event status also refresh while help is open.
  if(facts&&selected&&facts.game?.id===row.game) {
    facts={...facts,counts:row.counts,game:{...facts.game,...selected}};
  }
  return <details onToggle={e=>{if(e.target!==e.currentTarget)return;if(e.currentTarget.open)void load();else{seq.current++;setFacts(null);}}}>
    <summary>Help And Troubleshooting</summary>
    {!facts&&<p role="status">Checking Your Group</p>}
    <p>Jarvis Checks This Game On Your Device. Questions Stay Here And Nothing Is Sent To Players.</p>
    <nav>{['Which Start Time Is Best?','How Many Players Do We Expect?','Who Has Not Replied?','Plan A Blind Structure',
      'Forecast Check-Ins','Compare Weekdays','Compare Stakes','What Are Players Requesting?','Which Alerts Were Read?','Draft A Reconfirmation'].map(q=>
      <button key={q} type="button" aria-pressed={question===q} onClick={()=>ask(q)}>{q}</button>)}</nav>
    <label>Find Help For This Game
      <input type="search" autoComplete="off" spellCheck={false} style={{fontSize:16}}
        onKeyDown={e => {
          if (e.key !== 'Escape' || !question) return;
          e.preventDefault();
          e.stopPropagation();
          ask('');
        }}
        value={question} maxLength={140} onChange={e=>ask(e.target.value)}
        placeholder="Why Can’t Players Find My Game?" className="cmd-input w-full"/>
    </label>
    {answer&&<p role="status">{answer}</p>}
    {draft?.audience==='smart'?<FillDraft>{review}</FillDraft>:review}
    {facts&&!topics.length&&!answer&&!draft&&<p>No Matching Guidance. Try A Different Question.</p>}
    {question&&<button type="button" onClick={()=>ask('')}>Show All Help Topics</button>}
    {facts&&topics.map(t=>{const d=diagnose(t.id,facts);return <article key={t.id}>
      <h3>{t.title}</h3>
      <p><strong>{d.status==='ok'?'Looks Right':d.status==='action'?'Needs Attention':'Could Not Check'}</strong> · {d.finding}</p>
      {d.fix&&<a href={d.fix.href}>{d.fix.label}</a>}
    </article>;})}
    {facts&&<button type="button" onClick={()=>void load()}>Check Again</button>}
  </details>;
}
