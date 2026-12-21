import {useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {leaderboard,seasonCalendar,recapCardLines,recapFileName} from '../../lib/home-games/communityBoards.mjs';

async function desk(groupId,gameId=null){
  const {data,error}=await supabase.rpc('hg_game_desk',{p_group:groupId,p_game:gameId,p_action:'read',p_data:{}});
  if(error||!data?.ok)throw new Error('Unavailable');
  return data;
}

function useDesk(groupId){
  const [row,set]=useState(null);
  const [failed,fail]=useState(false);
  useEffect(()=>{let live=true;desk(groupId).then(d=>{if(live)set(d);},()=>{if(live)fail(true);});return()=>{live=false;};},[groupId]);
  return {row,failed};
}

export function Leaderboard({groupId}){
  const {row,failed}=useDesk(groupId);
  if(failed)return <p role="status">Standings Are Available To Approved Members.</p>;
  if(!row)return <p role="status">Loading Standings</p>;
  const rows=leaderboard(row.people,row.season);
  return <>
    {row.season?<p>{row.season.name} · {row.season.first_day} To {row.season.last_day} · Qualify At {row.season.qualify} Points</p>:<p>No Active Season. The Host Sets One In Game Night Tools.</p>}
    <p>Only Players Who Chose To Show Their Name And Points Appear Here.</p>
    {!rows.length&&<p>No Listed Players Yet</p>}
    {!!rows.length&&<ol aria-label="Season Standings">{rows.map((r,i)=><li key={i}>
      <strong>{r.rank}. {r.name}</strong> · {r.score} Points{r.qualified?' · Qualified':''}
    </li>)}</ol>}
  </>;
}

export function SeasonCalendar({groupId,upcoming}){
  const {row,failed}=useDesk(groupId);
  if(failed)return <p role="status">The Season Calendar Is Available To Approved Members.</p>;
  if(!row)return <p role="status">Loading Season</p>;
  if(!row.season)return <p>No Active Season. Upcoming Games Are Under Upcoming Games.</p>;
  const months=seasonCalendar(upcoming,row.season);
  return <>
    <p>{row.season.name} · {row.season.first_day} To {row.season.last_day}</p>
    {!months.length&&<p>No Upcoming Games In This Season</p>}
    {months.map(m=><article key={m.label}><h3>{m.label}</h3>
      <ul>{m.games.map(g=><li key={g.id}><a href={'?lineupEvent='+encodeURIComponent(g.id)+'#lineup'}>{g.date} · {g.time} {g.zone} · {g.title}</a></li>)}</ul>
    </article>)}
  </>;
}

// Draw the recap card on a canvas in the browser and download it as a PNG.
// The text is exactly recapCardLines(card): figures, the group, the date and
// an opted-in champion. No address and no other player is ever drawn.
function drawCard(lines){
  const canvas=document.createElement('canvas');
  canvas.width=1080;canvas.height=1080;
  const c=canvas.getContext('2d');
  const g=c.createLinearGradient(0,0,0,1080);g.addColorStop(0,'#142f50');g.addColorStop(1,'#091a31');
  c.fillStyle=g;c.fillRect(0,0,1080,1080);
  c.strokeStyle='#c5e3fa';c.lineWidth=6;c.strokeRect(40,40,1000,1000);
  c.textAlign='center';c.fillStyle='#ffffff';
  const sizes=[72,44,48,48,32];
  let y=300;
  lines.forEach((text,i)=>{
    const size=i===lines.length-1?32:sizes[Math.min(i,3)];
    c.font=(i===0?'700 ':'500 ')+size+'px Inter, Arial, sans-serif';
    c.fillStyle=i===lines.length-1?'#9fd4ff':'#ffffff';
    let t=text;while(c.measureText(t).width>920&&t.length>4)t=t.slice(0,-2);
    if(t!==text)t=t.slice(0,-1)+'\u2026';
    c.fillText(t,540,y);y+=size+(i===0?70:50);
  });
  return canvas;
}

export function RecapCards({groupId}){
  const {row,failed}=useDesk(groupId);
  const [notice,tell]=useState('');
  const busy=useRef(false);
  if(failed||!row)return null;
  const done=(row.games||[]).filter(g=>g.status==='completed').slice(0,10);
  if(!done.length)return null;
  async function share(game){
    if(busy.current)return;busy.current=true;tell('');
    try{
      const d=await desk(groupId,game.id);
      const lines=recapCardLines(d.card);
      if(!lines){tell('The Host Has Not Published This Recap Yet.');return;}
      const canvas=drawCard(lines);
      const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
      if(!blob)throw new Error();
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download=recapFileName(d.card);
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      tell('Recap Card Downloaded');
    }catch{tell('Recap Card Unavailable. Try Again.');}
    finally{busy.current=false;}
  }
  return <article aria-label="Recap Cards"><h3>Share A Recap Card</h3>
    <p>Cards Show The Group, Date, Players, Tables And Hours. The Champion Appears Only If They Chose To Be Listed.</p>
    <nav>{done.map(g=><button key={g.id} type="button" onClick={()=>share(g)}>Download Card · {g.scheduled_date}</button>)}</nav>
    {notice&&<p role="status">{notice}</p>}
  </article>;
}
