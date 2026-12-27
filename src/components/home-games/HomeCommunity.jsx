import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { getAccessToken } from '../../lib/authUtils';
import { gameCountdown, playerSchedule } from '../../lib/home-games/playerSchedule.mjs';
import { pinnedHouseRules } from '../../lib/home-games/houseRules.mjs';
import { MAY_HAVE_CHANGED, isNoAnswer, readFailure } from '../../lib/home-games/keepLastRead.mjs';
import HomePlanner from './HomePlanner';
import styles from './HomeCommunity.module.css';

const PrivateAlbum=dynamic(()=>import('./PrivateAlbum'),{ssr:false});
const GameDesk=dynamic(()=>import('./GameDesk'),{ssr:false});
const Leaderboard=dynamic(()=>import('./CommunityBoards').then(m=>m.Leaderboard),{ssr:false});
const SeasonCalendar=dynamic(()=>import('./CommunityBoards').then(m=>m.SeasonCalendar),{ssr:false});
const RecapCards=dynamic(()=>import('./CommunityBoards').then(m=>m.RecapCards),{ssr:false});
const titles = {schedule:'Upcoming Games',season:'Season Calendar',live:'Live Now',planner:'Game Chat',post:'Community',photos:'Photos',people:'Members',leaders:'Leaderboards',poll:'Polls',history:'Results And Recaps',tools:'Game Night Tools',about:'About'};
const confirmations = {
  transfer:'Transfer Ownership? You Will Remain An Admin. This Changes Who Controls This Game.',
  promote_admin:'Make This Player A Co-Host? They Will Have Admin Access To Games, Players And Messages.',
  demote_member:'Remove This Co-Host’s Admin Access?', remove:'Delete This Post?', close:'End Voting?'
};

export default function HomeCommunity({groupId,userId,manage=false}) {
  return groupId && userId ? <Community key={groupId+userId} {...{groupId,userId,manage}} /> : null;
}

function Community({groupId,userId,manage}) {
  const [data,setData]=useState(null);
  const [focusGame,focus]=useState(null);
  const [tab,setTab]=useState(manage?'people':'schedule');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [offline,setOffline]=useState(false);
  // The last verified read stays mounted, so a half-written post, poll or
  // photo survives a dead connection and a visit to another app. `away` hides
  // it from the moment the page is hidden until the room answers again.
  const [stale,setStale]=useState(false);
  const [away,setAway]=useState(false);
  const verified=useRef(null);
  const [filter,setFilter]=useState('');
  useEffect(() => { setFilter(''); }, [tab]);
  const [time,setTime]=useState(Date.now);
  const [rulesOpen,setRulesOpen]=useState(false);
  const [confirmState,setConfirmState]=useState(null);
  const mounted=useRef(false);
  const generation=useRef(0);
  const locked=useRef(false);
  const read=useCallback(async()=>{
    const seq=++generation.current;
    try {
      const reply=await supabase.rpc('hg_night',{p_group:groupId});
      if (seq!==generation.current || !mounted.current) return;
      if (reply.error) throw readFailure(reply);
      verified.current=reply.data;
      setData(reply.data);
      setStale(false);setAway(false);
      setError('');
      setTime(Date.now());
    } catch (failure) {
      if (mounted.current && seq===generation.current) {
        setAway(false);
        if (verified.current && isNoAnswer(failure)) { setStale(true); return; }
        verified.current=null;
        setStale(false);
        setData(null);
        setError('Community Unavailable. Check Your Connection And Try Again.');
      }
    }
  },[groupId]);

  useEffect(()=>{
    mounted.current=true;
    function resume(){
      generation.current++;
      setOffline(!navigator.onLine);
      if (document.hidden) setAway(true);
      else if (!navigator.onLine) setAway(false);
      else if (!locked.current) read();
    }
    resume();
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    window.addEventListener('offline',resume);
    return ()=>{
      mounted.current=false;
      generation.current++;
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',resume);
      window.removeEventListener('offline',resume);
    };
  },[read]);

  useEffect(()=>{
    if (!stale) return;
    const id=setInterval(()=>{if (!document.hidden && navigator.onLine && !locked.current) read();},10000);
    return ()=>clearInterval(id);
  },[stale,read]);

  useEffect(()=>{
    if (tab!=='schedule' || !data?.upcoming?.length) return;
    const id=setInterval(()=>setTime(Date.now()),60000);
    return ()=>clearInterval(id);
  },[tab,data]);

  async function act(action,payload={},form,confirmed=false){
    if (locked.current || !data) return;
    if (!navigator.onLine) { setError('You Are Offline. Nothing Was Sent. Your Text Is Still Here.'); return; }
    if (confirmations[action] && !confirmed) {
      setConfirmState({ message: confirmations[action], action, payload, form });
      return;
    }
    setConfirmState(null);
    locked.current=true;
    generation.current++;
    setBusy(true);setError('');
    try {
      if (action==='post' && form?.elements.photo?.files[0]){
        const image=form.elements.photo.files[0];
        if (image.size>4*1024*1024) throw new Error('Image Size');
        const body=new FormData();body.append('image',image);
        const response=await fetch('/api/social/upload-comment-image',{
          method:'POST',body,headers:{Authorization:'Bearer '+getAccessToken()}
        });
        const result=await response.json();
        if (!response.ok || !result.url) throw new Error('Upload');
        payload.photo=result.url;
      }
      const result=await supabase.rpc('hg_night',{p_group:groupId,p_action:action,p_data:payload});
      if (result.error || !result.data?.success) throw result.error || new Error();
      form?.reset();
      if (action==='transfer') { window.location.reload(); return; }
      await read();
    } catch (e) {
      await read();
      setError(e?.message==='Image Size'?'Choose A Photo Smaller Than 4 MB.':
        e?.message==='CONFIRM_AFTER_GAME'?'End The Active Game Before Transferring Ownership.':
        'Change Unconfirmed. Check The Latest Results Before Trying Again.');
    } finally {locked.current=false;setBusy(false);}
  }
  function submit(e,action,id){
    e.preventDefault();
    const form=e.currentTarget;
    const body=form.elements.body.value.trim();
    if (!body || locked.current) return;
    const payload={id,body};
    if (action==='poll') payload.options=form.elements.choices.value.split('\n').map(x=>x.trim()).filter(Boolean);
    act(action,payload,form);
  }
  if (!data&&!error&&!offline) return null;
  const people=(data?.people||[]).filter(p=>p.name?.toLowerCase().includes(filter.toLowerCase()));
  const games=playerSchedule(data?.upcoming||[]).filter(g=>g.status==='in_progress'||g.start==null||g.start>=time);
  // Rules arrive with the schedule already loaded here; nothing extra is fetched.
  const rules=pinnedHouseRules(games);
  return <section aria-label="Home Game Community" className={styles.night}>
    <header><h2>{manage?'Co-Hosts And Attendance':'Game Night'}</h2><button type="button" disabled={busy||offline} onClick={read}>Refresh</button></header>
    {offline ? <p role="status">{data?'Offline. Showing What Was Last Verified, It May Have Changed.':'Offline. Reconnect To See Your Game.'}</p> :
      stale && <p role="status">{MAY_HAVE_CHANGED}</p>}
    {error && <p role="alert">{error}</p>}
    {confirmState && <div role="dialog" aria-modal="true" aria-label="Confirm Community Action" style={{padding:12,borderRadius:10,border:'1px solid #445E77',background:'#0A1829',margin:'8px 0'}}>
      <p>{confirmState.message}</p>
      <div style={{display:'flex',gap:8,marginTop:8}}>
        <button type="button" onClick={()=>setConfirmState(null)}>Cancel</button>
        <button type="button" disabled={busy} onClick={()=>act(confirmState.action,confirmState.payload,confirmState.form,true)}>Confirm</button>
      </div>
    </div>}
    {data && <fieldset disabled={busy} aria-busy={busy} hidden={away}>
      {!manage && <nav aria-label="Group Activity">{Object.entries(titles).map(([id,label])=>
        <button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>}
      {tab==='tools' && <GameDesk groupId={groupId} userId={userId}/>}
      {tab==='live' && <>
        <a href={'/room-live?group='+encodeURIComponent(groupId)}>Watch The Room</a>
        {!games.some(g=>g.status==='in_progress') && <p>No Games In Progress</p>}
        {games.filter(g=>g.status==='in_progress').map(g=><article key={g.id}><h3>{g.title}</h3>
          <a href={'?lineupEvent='+encodeURIComponent(g.id)+'#lineup'}>Live Seating And Standby</a>
        </article>)}
      </>}
      {tab==='about' && <>
        <p>{data.private?'Private Home Game':'Listed Home Game'} · Community Access Is For Approved Members.</p>
        <button type="button" onClick={()=>{focus(null);setTab('planner');}}>House Rules And Arrival Details</button>
        <button type="button" onClick={()=>setTab('tools')}>Introductions And Standings</button>
        <a href="/hub/my-poker-nights">My Poker Nights</a>
      </>}
      {tab==='photos' && <>
        <PrivateAlbum groupId={groupId}/>
        {!data.private && <>
        {data.posts.some(p=>p.photo)&&<h3>Public Photos From Posts</h3>}
        {data.posts.filter(p=>p.photo).map(p=><article key={p.id}><img loading="lazy" src={p.photo} alt={'Game Night · '+p.author}/><p>{p.author} · {p.content}</p></article>)}
        </>}
      </>}
      {tab==='planner' && <HomePlanner groupId={groupId} initialGame={focusGame}/>}
      {tab==='schedule' && <>
        {rules && <article aria-label="House Rules" data-pinned-rules>
          <h3>House Rules</h3>
          <p id="home-game-house-rules">{rulesOpen?rules.text:rules.preview}</p>
          <p>Pinned From {rules.title}</p>
          {rules.long && <button type="button" aria-expanded={rulesOpen} aria-controls="home-game-house-rules"
            onClick={()=>setRulesOpen(!rulesOpen)}>{rulesOpen?'Show Fewer Rules':'Show All House Rules'}</button>}
        </article>}
        <button type="button" onClick={()=>{focus(null);setTab('planner');}}>House Rules And Arrival Details</button>
        {!games.length && <p>No Upcoming Games. Vote On The Next Date In Polls.</p>}
        {games.map(g=><article key={g.id}>
          <h3>{g.title || 'Poker Night'}</h3>
          <p>{g.scheduled_date} · {g.start_time?.slice(0,5)} {g.timezone}</p>
          {g.status==='in_progress'?<b>Playing Now</b>:g.start!=null && <b>Starts In {gameCountdown(g.start-time)}</b>}
          {g.special_rules && g.id!==rules?.gameId && <p><b>House Rules</b><br/>{g.special_rules}</p>}
          {g.food_drinks && <p><b>Food And Drinks</b><br/>{g.food_drinks}</p>}
          {g.allow_guests && <p>Guests By Request · Up To {g.guest_limit ?? 1}</p>}
          <nav><a href={'?lineupEvent='+encodeURIComponent(g.id)+'#lineup'}>View Seats</a>
            <button type="button" onClick={()=>{focus(g.id);setTab('planner');}}>Arrival And Game Chat</button></nav>
        </article>)}
      </>}
      {tab==='people' && <>
        {!manage && <PrivateAlbum groupId={groupId} people/>}
        <label>Find A Member<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} autoComplete="off" spellCheck={false} onKeyDown={(e) => { if (e.key === 'Escape' && (filter)) { e.preventDefault(); e.stopPropagation(); setFilter(''); } }}/></label>
        {!people.length && <p>No Matching Members</p>}
        {people.map((p,i)=><article key={p.id || i}>
          <h3>{p.name || 'Player'}{p.mine?' (You)':''}{p.friend?' · Friend':''}</h3>
          <p>{p.role==='owner'?'Owner':p.role==='admin'?'Co-Host':'Player'}{data.staff?' · '+p.attendance+' Check-Ins':''}</p>
          {data.owner && !p.mine && p.id && <nav>
            <button type="button" onClick={()=>act(p.role==='admin'?'demote_member':'promote_admin',{id:p.id})}>
              {p.role==='admin'?'Remove Co-Host Access':'Make Co-Host'}</button>
            {p.role==='admin' && <button type="button" onClick={()=>act('transfer',{id:p.id,confirm:p.id})}>Transfer Ownership</button>}
          </nav>}
        </article>)}
        {data.owner && <a href="/auth/forgot-password">Recover Account Access</a>}
      </>}
      {tab==='leaders' && <Leaderboard groupId={groupId}/>}
      {tab==='season' && <SeasonCalendar groupId={groupId} upcoming={data.upcoming}/>}
      {tab==='history' && <>
        <RecapCards groupId={groupId}/>
        {!data.history.length && <p>Recaps Appear After A Game Ends.</p>}
        {data.history.map((g,i)=><article key={i}><h3>{g.title || 'Poker Night'} · {g.scheduled_date}</h3>
          <p>{g.game_type?.toUpperCase()} {g.stakes} · {g.checked_in} Checked In · {g.tables} Tables Started</p></article>)}
      </>}
      {tab==='poll' && <>
        {data.staff && <form onSubmit={e=>submit(e,'poll')}>
          <label>Ask About Dates, Start Times Or Games<input required name="body" maxLength={300}/></label>
          <label>Choices · One Per Line<textarea name="choices" required maxLength={660} rows={3}/></label>
          <p>Enter 2 To 10 Unique Choices. Voting Closes In Seven Days.</p><button>Create Poll</button>
        </form>}
        {!data.polls.length && <p>No Polls Yet</p>}
        {data.polls.map(p=>{
          const closed=p.is_closed||!!p.closes_at&&Date.parse(p.closes_at)<=Date.now();
          return <article key={p.id}><h3>{p.question}</h3><nav>
            {p.options?.map(o=><button type="button" key={o.id} aria-pressed={o.mine} disabled={closed}
              onClick={()=>act('vote',{id:p.id,choice:o.id})}>{o.label} · {o.votes}</button>)}
            {closed?<b>Closed</b>:data.staff && <button type="button" onClick={()=>act('close',{id:p.id})}>Close Poll</button>}
          </nav></article>;
        })}
      </>}
      {tab==='post' && <>
        <form onSubmit={e=>submit(e,'post')}>
          <label>Message Members<textarea required name="body" rows={3} maxLength={1500} placeholder="Share An Update Or Say What You’ll Bring"/></label>
          {!data.private && <label>Optional Public Photo · Anyone With The Image Link Can View It
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"/></label>}
          <button>Post Update</button>
        </form>
        {data.posts.map(p=><article key={p.id}>
          <h3>{p.is_pinned?'Pinned · ':''}{p.author}</h3>
          <p>{p.content}</p>{!data.private && p.photo && <img loading="lazy" src={p.photo} alt="Game Night"/>}
          <nav>
            <button type="button" aria-pressed={p.liked} onClick={()=>act('like',{id:p.id,on:!p.liked})}>{p.liked?'Liked':'Like'} · {p.likes_count}</button>
            {data.staff && <button type="button" onClick={()=>act('pin',{id:p.id,on:!p.is_pinned})}>{p.is_pinned?'Unpin':'Pin'}</button>}
            {(p.mine||data.staff)&& <button type="button" onClick={()=>act('remove',{id:p.id})}>Delete Post</button>}
          </nav>
          {p.replies.map(r=><p key={r.id}><b>{r.author}</b> · {r.content}</p>)}
          <form onSubmit={e=>submit(e,'comment',p.id)}><label>Reply<input name="body" required maxLength={500}/></label><button>Comment</button></form>
        </article>)}
      </>}
    </fieldset>}
  </section>;
}
