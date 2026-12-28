import {useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {nextGame} from '../../lib/home-games/playerSchedule.mjs';
import {transferCandidates} from '../../lib/home-games/hostTools.mjs';
import {hostTopics,diagnose} from '../../lib/home-games/hostHelp.mjs';

// Help And Troubleshooting: each question is answered by checking this
// group's own data (see diagnose in hostHelp.mjs), read when the section opens.
export default function HostHelp({groupId,row,gameId,events=[],members=[]}){
  const [facts,setFacts]=useState(null);
  const seq=useRef(0);
  const [question,ask]=useState('');
  const topics=hostTopics(question);
  async function load(){
    const n=++seq.current;
    const call=(fn,args)=>supabase.rpc(fn,args).then(r=>r.error?null:r.data,()=>null);
    const [listing,report,host,open]=await Promise.all([
      row.owner?call('hg_listing',{p_group_id:groupId,p_changes:null}):Promise.resolve(null),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'report',p_settings:null}),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'host',p_settings:null}),
      call('hg_alert_control',{p_group_id:groupId,p_mode:'events',p_settings:null}),
    ]);
    if(n!==seq.current)return;
    const upcoming=events.filter(e=>['scheduled','confirmed'].includes(e.status));
    const game=events.find(e=>e.id===gameId && e.status==='in_progress') ||
      nextGame(upcoming.filter(e=>e.id===gameId),row.zone) || nextGame(upcoming,row.zone);
    const tables=Array.isArray(open)&&game?(open.find(g=>g.id===game.id)?.openTables||[]).length:null;
    setFacts({groupId,owner:!!row.owner,staff:!!row.staff,listing,report:Array.isArray(report)?report:null,
      hostMuted:host?.muted||null,game,openTables:Array.isArray(open)?(game?tables:0):null,
      counts:game&&game.id===row.game?row.counts:null,
      coHosts:Array.isArray(members)?transferCandidates(members,row.owner_id).length:null});
  }
  return <details onToggle={e=>{if(e.target!==e.currentTarget)return;if(e.currentTarget.open)void load();else{seq.current++;setFacts(null);}}}>
    <summary>Help And Troubleshooting</summary>
    {!facts&&<p role="status">Checking Your Group</p>}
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
    {!topics.length&&<button type="button" onClick={()=>ask('')}>Show All Help Topics</button>}
    {facts&&topics.map(t=>{const d=diagnose(t.id,facts);return <article key={t.id}>
      <h3>{t.title}</h3>
      <p><strong>{d.status==='ok'?'Looks Right':d.status==='action'?'Needs Attention':'Could Not Check'}</strong> · {d.finding}</p>
      {d.fix&&<a href={d.fix.href}>{d.fix.label}</a>}
    </article>;})}
    {facts&&<button type="button" onClick={()=>void load()}>Check Again</button>}
  </details>;
}
