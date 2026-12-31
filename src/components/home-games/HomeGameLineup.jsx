import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {levelTransfer,clockReading,clockSnapshot,planLevels,publicFloor,restoreClock,tableAdvice} from '../../lib/home-games/hostPreparation.mjs';
import { QUEUEABLE, applyLocally, createOfflineQueue, isRefusal, lineupSender } from '../../lib/home-games/offlineQueue.mjs';
import { MAY_HAVE_CHANGED, isNoAnswer } from '../../lib/home-games/keepLastRead.mjs';
import { t } from '../../lib/home-games/i18n.mjs';
import { supabase } from '../../lib/supabase';
import Router from 'next/router';
import { readAlertRsvpIntent } from '../../lib/home-games/alertRsvpIntent.mjs';
import {calendarFile} from '../../lib/home-games/playerSchedule.mjs';
import { PlayerTicket, HostCommand, policies } from './GameNightControls';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import HomeAlertPreferences from './HomeAlertPreferences';
import ImHere from './ImHere';
import GameNightSafety from './GameNightSafety';
import useHomeLocale, { LanguageSwitch } from './useHomeLocale';
import HomeGamesSeatReservation, { claimLineupSeat } from './HomeGamesSeatReservation';
import { personalText } from './sendAnnouncement.mjs';
import { preferredSeatChoices } from '../../lib/home-games/preferredSeat.mjs';
import styles from './HomeGameLineup.module.css';
import HomePokerTable from './HomePokerTable';
import dynamic from 'next/dynamic';
const SeatSwapAndRollCall = dynamic(() => import('./SeatSwapAndRollCall'), { ssr: false });
import { playClockChime } from '../../lib/home-games/powerPack.mjs';

import { listenToLineup, lineupConnected } from './listenToLineup';
export { listenToLineup };

export default function HomeGameLineup({ groupId, userId, eventId, arrival=false, embedded = false, gameNight = false, readOnly = false, pickerOptions, area = '' }) {
  return groupId && userId ? <Lineup key={groupId + userId + (eventId || "")} area={area} pickerOptions={pickerOptions} eventId={eventId} arrival={arrival} embedded={embedded} gameNight={gameNight} readOnly={readOnly} groupId={groupId} userId={userId} /> : null;
}

function Lineup({ groupId, userId, eventId, arrival, embedded, gameNight, readOnly, pickerOptions, area }) {
  // An offline ticket contains no player names, addresses or action tokens.
  // It is in memory only and is discarded on sign-out, hide or a new room.
  const [cached,setCached] = useState(null);
  const [board, setBoard] = useState(null);
  const [selected, setSelected] = useState('');
  const [intent, setIntent] = useState('');
  const [failure, setFailure] = useState('');

  const [connected, setConnected] = useState(false);
  const request = useRef(0);
  // Host offline mode (src/lib/home-games/offlineQueue.mjs): only a host desk
  // keeps its last verified board and queues check-ins, late marks, moves and
  // releases while offline. Players never queue.
  const offlineQueue = useMemo(() => createOfflineQueue({ groupId, userId }), [groupId, userId]);
  const hosting = useRef(false);
  const verified = useRef(null);
  const [offlineHost, setOfflineHost] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [replayNote, setReplayNote] = useState('');
  // Online, but a read got no answer: the board last shown stays, says it may
  // have changed, and is read again. Every change is still decided by the
  // server. (Offline, a player is told to reconnect: workOffline below.)
  const shown = useRef(null);
  const [stale, setStale] = useState(false);
  const { locale, tr, choose } = useHomeLocale();
  // A host desk keeps working from the last verified board with its waiting
  // changes applied, also after the phone was locked or the desk was reopened
  // without a signal. Everybody else is told the lineup cannot be verified.
  const workOffline = useCallback(() => {
    request.current++;
    const kept = embedded && !readOnly ? verified.current || offlineQueue.loadBoard()?.board : null;
    hosting.current = Boolean(kept?.events?.some(g => g.host));
    if (hosting.current) {
      // The host keeps working from the last verified board.
      setBoard(offlineQueue.pending().reduce((b, entry) => applyLocally(b, entry), kept));
      setFailure('');
      setOfflineHost(true);
      setWaiting(offlineQueue.size());
      return;
    }
    shown.current = null;
    setStale(false);
    setBoard(null);
    setFailure('Offline. Reconnect To Verify Your Seat. No Changes Will Be Queued.');
  }, [embedded, readOnly, offlineQueue]);
  // Waiting changes are always sent before the board is read, from whatever
  // notices the connection first: the online event, the live channel, a
  // reopened desk, the Refresh button or the retry below.
  const refresh = useCallback(async () => {
    if (!navigator.onLine) { workOffline(); return; }
    if (offlineQueue.size()) {
      const result = await offlineQueue.replay(lineupSender(supabase));
      setWaiting(offlineQueue.size());
      setReplayNote(result.storageProblem ? 'Sync Paused. Check Device Storage And Refresh To Review Your Changes.' : result.stopped ? 'Still Reconnecting · ' + result.left + (result.left === 1 ? ' Change' : ' Changes') + ' Waiting.'
        : result.sent.length + ' Offline ' + (result.sent.length === 1 ? 'Change' : 'Changes') + ' Sent' + (result.refused.length ? ' · ' + result.refused.length
          + (result.refused.length === 1 ? ' Needs' : ' Need') + ' Review, The Lineup Changed While You Were Offline.' : '.'));
      if (result.stopped) { workOffline(); return; }
    }
    const seq = ++request.current;
    try {
      const { data, error, status } = await supabase.rpc('hg_board', { p_group_id: groupId });
      if (seq !== request.current) return;
      if (error) throw Object.assign(new Error(error.message), { code: error.code, status });
      setBoard(data);
      shown.current = data;
      setStale(false);
      setOfflineHost(false);
      hosting.current = embedded && !readOnly && Boolean(data?.events?.some(g => g.host));
      verified.current = hosting.current ? data : null;
      if (hosting.current) offlineQueue.saveBoard(data);
      else if (embedded && !readOnly) offlineQueue.forgetBoard();
      setCached(null);
      setFailure('');
    } catch (error) {
      if (seq === request.current) {
        // Bars on the screen but nothing gets through is offline for a host too.
        if (verified.current && !isRefusal(error)) { workOffline(); return; }
        const unanswered = isNoAnswer(error);
        setStale(unanswered);
        if (unanswered && shown.current) return;
        shown.current = null;
        verified.current = null;
        if (embedded && !readOnly) offlineQueue.forgetBoard();
        setBoard(null);
        setFailure('Seat Information Is Unavailable. Refresh To Try Again.');
      }
    }
  }, [groupId, embedded, readOnly, offlineQueue, workOffline]);
  // Back online but the first send or read did not get through: keep trying.
  useEffect(() => {
    if (!offlineHost && !stale) return;
    const id = setInterval(() => { if (navigator.onLine && !document.hidden) refresh(); }, 10000);
    return () => clearInterval(id);
  }, [offlineHost, stale, refresh]);
  // A cached host board holds player names: it leaves with the session.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange?.((event) => {
      if (event === 'SIGNED_OUT') offlineQueue.clear();
      if (event === 'SIGNED_OUT') {
        request.current++;
        verified.current = shown.current = null;
        hosting.current = false;
        setBoard(null);
        setCached(null);
        setOfflineHost(false);
      }
    }) || {};
    return () => data?.subscription?.unsubscribe?.();
  }, [offlineQueue]);

  useEffect(() => {
    let timer;
    let active = true;
    function invalidate() {
      if (!active || timer || document.hidden) return;
      timer = setTimeout(() => { timer = null; refresh(); }, 200);
    }
    function offline() {
      clearTimeout(timer);
      timer=null;
      setConnected(false);
      setReplayNote('');
      workOffline();
    }
    function reconnect() {
      if (!active) return;
      setConnected(lineupConnected(groupId));
      refresh();
    }
    function visibility() {
      if (document.hidden) {
        request.current++;
        clearTimeout(timer);
        timer = null;
        shown.current = null;
        setBoard(null);
        setCached(null);
      } else refresh();
    }
    function selectLink() {
      if (embedded || eventId) return;
      const link = readAlertRsvpIntent(window.location.search);
      setSelected(link?.eventId || '');
      setIntent(link?.action || '');
    }
    selectLink();
    Router.events.on('routeChangeComplete', selectLink);
    refresh();
    const detach = listenToLineup(groupId,invalidate,setConnected);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline',offline);
    return () => {
      active = false;
      Router.events.off('routeChangeComplete', selectLink);
      request.current++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline',offline);
      detach();
    };
  }, [groupId, refresh, workOffline, embedded, eventId]);

  const events = board?.events || [];
  const wanted = eventId || selected;
  const game = wanted ? events.find(g => g.id === wanted) : events[0];
  useEffect(() => {
    if ((game || (board && wanted)) && !embedded && window.location.hash === '#lineup') document.getElementById('lineup')?.scrollIntoView();
  }, [game?.id, Boolean(board), wanted, embedded, intent]);
  useEffect(() => {
    if (!board || readOnly) return;
    const table=game?.tables.find(t=>t.seats.some(s=>s.mine));
    setCached(table ? {game:game.id,date:game.date,number:table.number,seat:table.seats.find(s=>s.mine).seat,at:new Date().toLocaleTimeString()} : null);
  }, [game,board,readOnly]);
  if (pickerOptions && board && !game && !readOnly) {
    return <HomeGamesSeatReservation {...pickerOptions} currentUserId={userId} gameId={eventId} />;
  }
  const texts = board?.canReserve && !embedded && !readOnly ? <>
    <HomeAlertPreferences groupId={groupId} />
    <HostTextSettings groupId={groupId} />
  </> : null;
  if (!failure && !board) return null;
  if (!failure && !wanted && !events.length) return texts;
  return <section className={styles.board} id={embedded ? undefined : 'lineup'} aria-label="Game Lineup">
    <header lang={locale}><h2>{tr('Who’s Playing')}</h2><button type="button" onClick={refresh}>{tr('Refresh')}</button><LanguageSwitch locale={locale} choose={choose}/></header>
    {failure ? <>
      <p role="alert">{tr(failure)}</p>
      {cached && (!wanted || wanted===cached.game) && <p>Last Verified At {cached.at} · {cached.date} · Table {cached.number} · Seat {cached.seat}. May Have Changed.</p>}
    </> : <>
      {offlineHost && <p role="status" className={styles.offline}>Offline · Working From This Phone · {waiting} {waiting === 1 ? 'Change' : 'Changes'} Waiting To Send</p>}
      {replayNote && <p role="status">{replayNote}</p>}
      {stale && <p role="status">{MAY_HAVE_CHANGED}</p>}
      {!connected && !offlineHost && !stale && <p role="status">{tr('Live Updates Disconnected. Refresh For Current Seats.')}</p>}
      {!eventId && events.length > 0 && <select aria-label="Game Date" value={game?.id || ''} onChange={e => {
        setIntent('');
        setSelected(e.target.value);
      }}>
        {!game && <option disabled value="">Choose A Game</option>}
        {events.map(g => <option key={g.id} value={g.id}>{g.date} {g.time?.slice(0,5)} · {g.title || 'Home Game'}</option>)}
      </select>}
      {game ? <EventBoard key={game.id + intent} area={area} groupId={groupId} game={game} userId={userId} refresh={refresh}
        pickerOptions={pickerOptions} intent={arrival?'eta':intent} enabled={board.canReserve && !readOnly} preferred={board.preferred} placement={board.placement}
        locale={locale} gameNight={gameNight} offline={offlineHost} queueChange={(action,input) => {
          const entry = offlineQueue.enqueue(game.id, action, input);
          setBoard(old => applyLocally(old, entry));
          setWaiting(offlineQueue.size());
        }} /> :
        intent==='ack' && wanted && board?.canReserve && !readOnly ?
          <CancellationReceipt key={wanted} groupId={groupId} eventId={wanted}/> :
          <p role="status">{tr('This Game Is No Longer On The Lineup.')}</p>}
      {texts}
    </>}
  </section>;
}

async function matchReply(groupId,game,action) {
  const {data,error}=await supabase.rpc('hg_match_control',{p_group:groupId,p_action:action,p_data:{game}});
  if (error || data?.ok!==true) throw new Error('Action Unavailable');
}

function CancellationReceipt({groupId,eventId}) {
  const [state,set]=useState('');
  return <div className={styles.controls}>
    {state==='done' ? <p role="status">Cancellation Acknowledged</p> : <>
      <p>Confirm That You Received The Cancellation Notice.</p>
      <button type="button" disabled={state==='pending'} onClick={async()=>{
        set('pending');
        try {await matchReply(groupId,eventId,'ack');set('done');} catch {set('failed');}
      }}>Acknowledge Cancellation</button>
      {state==='failed' && <p role="alert">Could Not Verify The Cancellation. Refresh To Review.</p>}
    </>}
  </div>;
}
const labels = {yes:'Coming', maybe:'Maybe', no:'Not Coming', waitlist:'Waitlisted'};
const time = value => new Date(value).toLocaleString(undefined, {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const slots = table => Array.from({length:table.capacity}, (_,i) => i+1);
const empty = (t,n) => !t.offers?.includes(n) && !t.seats.some(s => s.seat === n);
// A host starts the clock explicitly. It only remembers numeric settings and
// timestamps for this account and event. Nothing here changes a seat or RSVP.
function useLevelClock(host, userId, gameId) {
  const key = host && userId && gameId ? 'hg.levels.v1:'+userId+':'+gameId : '';
  const [session,setSession] = useState(null);
  const [notice,tell] = useState('');
  useEffect(()=>{
    setSession(null);
    tell('');
    if (!key) return;
    function sync(event) {
      if (event.key!==key || event.storageArea!==window.localStorage) return;
      setSession(restoreClock(event.newValue,Date.now()));
      tell('Clock Updated In Another Tab.');
    }
    function restore() {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const recovered = restoreClock(raw,Date.now());
      if (!recovered) { window.localStorage.removeItem(key); return; }
      setSession(recovered);
      tell('Restored This Device’s Clock. Check The Level Before Play.');
    }
    try { restore(); } catch { tell('Device Storage Unavailable. Keep This Tab Open.'); }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function change(action, plan=session?.plan) {
    if (!key) return;
    if (!plan) { tell('Allow At Least Five Minutes Per Level After Both Breaks.'); return; }
    const at = Date.now();
    const elapsed = session ? clockReading(session.plan,session.clock,at).elapsed : 0;
    const clock = {elapsed, since:action==='run' ? at : null};
    const next = action==='clear' ? null : {plan,clock};
    setSession(next);
    tell('');
    try {
      if (!next) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key,JSON.stringify(clockSnapshot(plan,clock,at)));
    } catch { tell('Device Storage Unavailable. Keep This Tab Open.'); }
  }
  return {session,change,notice};
}

function LevelReadout({timer}) {
  const [now,setNow] = useState(Date.now);
  const {session} = timer;
  const reading = session && clockReading(session.plan,session.clock,now);
  const running = !!reading?.current && session.clock.since != null;
  const lastLevel = useRef(reading?.current?.label || '');
  useEffect(()=>{
    const label = reading?.current?.label || '';
    if (running && lastLevel.current && label && label !== lastLevel.current) playClockChime('level_up');
    if (running && reading?.seconds === 60) playClockChime('one_minute');
    lastLevel.current = label;
  },[running,reading?.current?.label,reading?.seconds]);
  useEffect(()=>{
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(id);
  },[running,session]);
  if (!reading) return null;
  const {current,next,seconds,breakIn} = reading;
  const describe = s => s.label + (s.small ? ' · '+s.small+' / '+s.big : '');
  return <div className={styles.levelReadout}>
    <strong>{current ? describe(current) : 'Schedule Finished'}</strong>
    {current && <><div role="timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</div>
      <span>{running?'Running':'Paused'} · {next?'Next '+describe(next):'Final Level'}</span>
      {breakIn!==null && <div>Break In {breakIn} Min</div>}
      <button type="button" onClick={()=>timer.change(running?'pause':'run')}>{running?'Pause Clock':'Start Clock'}</button>
    </>}
  </div>;
}

function LevelTools({timer, entries, showTV, groupId}) {
  const {session,notice,change} = timer;
  const [clear,confirmClear] = useState(false);
  return <details className={styles.host}>
    <summary>Tournament Clock And Chip Setup</summary>
    <p>Local Practice Or Live Play · 10 Levels · 5,000 Chips Per Entry. Play May Run Longer. This Clock Never Changes Registrations, Seats Or Results.</p>
    {!session ? <form onSubmit={event=>{
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      change('plan',planLevels(Number(data.get('minutes')),Number(data.get('entries')),Number(data.get('rest'))));
    }}>
      <label>Entries For Chip Count<input type="number" min={2} max={100} required name="entries" defaultValue={Math.min(100,Math.max(2,entries||2))}/></label>
      <label>Total Minutes Including Breaks<input type="number" min={60} max={480} required name="minutes" defaultValue={180}/></label>
      <label>Breaks After Levels 4 And 8<select name="rest" defaultValue="10">{[0,5,10,15].map(n=><option key={n} value={n}>{n ? n+' Minutes Each':'No Breaks'}</option>)}</select></label>
      <button type="submit">Preview Schedule</button>
    </form> : <>
      <LevelReadout timer={timer}/>
      <p>{session.plan.minutes} Minutes · {session.plan.entries} Entries · {session.plan.entries*5000} Total Chips</p>
      <details><summary>Levels And Chip Inventory</summary>
        <h3>Chips Per Entry · Total Needed</h3>
        {session.plan.chips.map(c=><p key={c.value}>{c.value} Chips · {c.each} Each · {c.needed} Total</p>)}
        <ol>{session.plan.segments.map(s=><li key={s.start}>{s.label}{s.small?' · '+s.small+' / '+s.big:''} · {(s.end-s.start)/60000} Min</li>)}</ol>
      </details>
      <button type="button" onClick={showTV}>Show Clock On TV</button>
      <details><summary>Use A Paired TV</summary>
        <p>Pause Here Before Moving The Clock. Open TV Companion On The Display And Pair Your Phone. Enter The Timing Code Under TV Controls And Press Start There.</p>
        {session.clock.since!==null ? <button type="button" onClick={()=>change('pause')}>Pause For Transfer</button> :
          <p role="status">Timing Code · {levelTransfer(session) || 'Schedule Finished'}</p>}
        <a target="_blank" rel="noopener noreferrer" href={'/room-live?group='+encodeURIComponent(groupId)+'&mode=tv'}>Open TV Companion</a>
      </details>
      {clear ? <div><p>Discard This Clock And Schedule?</p>
        <button type="button" onClick={()=>confirmClear(false)}>Keep Clock</button>
        <button type="button" onClick={()=>{change('clear');confirmClear(false);}}>Discard Clock</button>
      </div> : <button type="button" onClick={()=>confirmClear(true)}>Reset Schedule</button>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}

function TableDisplay({floor,offline,timer}) {
  return <>
    {offline && <p role="status">Offline · Table Counts May Have Changed</p>}
    <LevelReadout timer={timer}/>
    <p>{floor.tables.filter(t=>t.status==='running').length} Running Tables · {floor.tables.reduce((n,t)=>n+t.seats.filter(s=>s.status==='seated').length,0)} Seated · {floor.tables.reduce((n,t)=>n+Math.max(0,t.capacity-t.seats.length-t.offers.length),0)} Empty · {floor.waiting} Waiting</p>
    <div className={styles.tables}>{floor.tables.map(table=>
      <VisualTable key={table.number} table={table} personal={false} compact={false}/>)}</div>
  </>;
}

function EventBoard({game,groupId,userId,refresh,intent,enabled,preferred,placement,pickerOptions,area,gameNight,offline=false,queueChange,locale='en'}) {
  const tr = text => t(text,locale);
  const [compact,setCompact]=useState(false);
  const [changing,setChanging] = useState(intent === 'seat');
  const [message,setMessage] = useState('');
  const [prompt,setPrompt] = useState(null);
  const [busy,setBusy] = useState(false);
  const [now,setNow] = useState(Date.now);
  const pending = useRef(false);
  const tv = useRef(null);
  const seats = game.tables.flatMap(t => t.seats);
  const own = seats.find(s => s.mine);
  const playing = seats.filter(s => s.status === 'seated').length;
  const away = seats.filter(s=>s.away).length;
  const running = game.tables.filter(t => t.status === 'running').length;
  const targets = game.tables.filter(t => t.status === 'open_for_rsvp')
    .flatMap(t => slots(t).filter(n => empty(t,n)).map(n => ({table:t.id,number:t.number,seat:n})));
  const free = game.tables.reduce((n,t) => n+t.capacity-t.seats.length-(t.offers?.length||0),0);
  const queue = game.myQueue;
  const offered = queue?.state === 'offered';
  const waiting = queue?.state === 'waiting';
  const expired = offered && new Date(queue.until).getTime() <= now;
  const host = enabled && game.host;
  const timer = useLevelClock(host && gameNight,userId,game.id);
  const ticking = offered || seats.some(s=>s.late || s.away || s.expires || s.ticket?.deadline);
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(()=>setNow(Date.now()),15000);
    return ()=>clearInterval(id);
  },[ticking]);
  const managed = game.allocation && game.allocation!=='fifo';
  const full = managed || !targets.length || (game.response !== 'yes' && game.capacity && game.coming >= game.capacity);
  const manager = enabled && (host || pickerOptions?.isHost);
  const picker = enabled && (manager || (game.tables.some(t => t.status === 'open_for_rsvp') &&
    (own || (!game.closed && !waiting && !offered && !full))));
  useEffect(() => {
    setNow(Date.now());
    if (!offered) return;
    const delay = new Date(queue.until).getTime()-Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => {setNow(Date.now());refresh();}, delay+10);
    return () => clearTimeout(timer);
  }, [offered,queue?.until,refresh]);

  async function act(action,input = {}) {
    if (pending.current || !enabled) return;
    if (offline) {
      setPrompt(null);
      if (host && QUEUEABLE.includes(action) && queueChange) {
        // The queue banner owns pending counts and the replay result. A second
        // local success message would survive a refusal or successful reconnect.
        try { queueChange(action,input); setMessage(''); }
        catch (error) { setMessage(error.message); }
      } else setMessage('This Change Needs A Connection.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (action==='pass' || action==='confirm') {
        await matchReply(groupId,game.id,action);
        setMessage(action==='pass'?'Seat Alerts Paused For This Game.':'Attendance Confirmed.');
      } else if (action === 'claim') {
        await claimLineupSeat(input.table,input.seat);
      } else {
        const {data,error} = action === 'share'
          ? await supabase.rpc('hg_set_seat_visibility', {p_seat:input.reservation,p_shared:input.shared})
          : action === 'not_here'
          ? await supabase.rpc('hg_undo_arrival',{p_game:game.id,p_reservation:input.reservation || null,p_member:input.member || null})
          : await supabase.rpc('hg_lineup_action',{p_game:game.id,p_action:action,p_input:input});
        if (error) throw error;
        if (action==='not_here') setMessage('Check-In Removed.');
        if (action==='cmd_challenge') setMessage('Reconfirmation Requested For '+data.changed+' Seats.');
        else if (action==='cmd_policy') setMessage('Seat Policy Updated.');
        else if (action==='layout') setMessage('Table Layout Saved.');
        else if (action==='placement') setMessage('Seating Preferences Saved.');
        else if (action==='draw_seats') setMessage('Seat Draw Saved · '+data.assigned+' Assigned.');
        else if (action==='seat_player') setMessage('Player Assigned.');
        else if (action==='cmd_walkin') setMessage('Guest Seat Confirmed.');
        else if (data?.expired) setMessage('This Offer Has Expired.');
        else if (data?.response === 'waitlist') setMessage('You Are On The Waiting List.');
        else if (action === 'rules') setMessage('Seat Rules Saved.');
      }
    } catch (error) {
      const errors = {SWAP_CHANGED:'This Swap Is No Longer Available. Check Both Seats And Try Later.',
        CONFIRMATION_CLOSED:'Reconfirmation Has Closed. Verify Your Seat With The Host.',
        INVALID_WINDOW:'Use A Valid Time Before The RSVP Deadline.',
        GUESTS_DISABLED:'Guest Seating Is Disabled.', PLAYER_UNAVAILABLE:'This Guest Is No Longer Available.',
        WAITING_FIRST:'Serve The Waiting List First.', SEAT_CHANGED:'Seat Status Has Changed.',
        '23505':'Seat Or Guest Limit Reached. Check The Updated Lineup.',
        RSVPS_CLOSED:'Replies Have Closed.',OFFER_UNAVAILABLE:'This Offer Has Changed.',
        TABLE_CHANGED:'The Table List Changed.',SEAT_TAKEN:'That Seat Was Taken.',SEAT_LIMIT:'This Game Allows Up To 100 Seats.',
        RESERVATION_INACTIVE:'This Seat Or Arrival Has Changed.',SEAT_OFFER_REQUIRED:'That Seat Is Held For A Waiting Player.'};
      setMessage(errors[error.code] || errors[error.message] || (error.status ? error.message : 'Could Not Confirm This Change. Check The Updated Lineup.'));
    } finally {
      setPrompt(null);
      await refresh();
      window.dispatchEvent(new Event('home-lineup-updated'));
      pending.current = false;
      setBusy(false);
    }
  }
  function confirm(title, message, action, input, label) {
    setPrompt({title,message,action,input,label});
  }
  function reply(action) {
    if (action !== 'yes' && (own || waiting || offered)) {
      confirm('Update Your RSVP?', 'This Releases Your Seat Or Waiting List Position.', action, {}, 'Update RSVP');
    } else act(action);
  }
  function showTV() {
    const modal = tv.current;
    if (!modal.open) modal.showModal();
    // Native dialog fills the viewport on platforms without fullscreen.
    if (document.fullscreenEnabled && modal.requestFullscreen) modal.requestFullscreen().catch(() => modal.focus());
  }
  const summary = <p aria-live="polite">{running} {running === 1 ? 'Table' : 'Tables'} Running · {playing-away} Playing {away>0 ? '· '+away+' On Break' : ''} · {seats.length - playing} Reserved · {free} Empty · {game.waiting || 0} Waiting · {game.coming || 0} Coming</p>;
  const canClaim = enabled && !own && !offered && !waiting && !game.closed && !full;
  const tables = <div className={styles.tables}>{game.tables.map(t =>
    <VisualTable compact={compact} key={t.number} table={t} now={now} personal={enabled} placement={placement} preferred={preferred}
      claim={canClaim && !busy && t.status === 'open_for_rsvp' ? seat =>
        confirm('Lock Up Seat ' + seat + '?', 'Table ' + t.number + ' · ' + game.date + '. This Confirms You Are Coming.', 'claim', {table:t.id,seat}, 'Lock It Up') : null} />
  )}</div>;
  return <>
    {summary}
    <div className={styles.controls}>
      <button type="button" aria-pressed={compact} onClick={()=>setCompact(!compact)}>{tr(compact?'Show Table Map':'Compact Seat List')}</button>
    </div>
    {enabled && <fieldset disabled={busy} className={styles.controls}>
      {message && <p role="alert">{message}</p>}
      {intent==='calendar' && game.starts && <a className={styles.calendar} download="poker-night.ics"
        href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(calendarFile({id:game.id,title:game.title,start:Date.parse(game.starts)}))}>Add To Calendar</a>}
      {intent==='pass' && <button type="button" onClick={()=>confirm('Pass On This Game?', 'Stop Further Vacancy Alerts For This Game. Your RSVP Will Not Change.', 'pass',{},'Pass')}>Pass On Seat Alerts</button>}
      {intent==='confirm' && game.response==='yes' && !own?.ticket?.deadline && <button type="button" onClick={()=>confirm('Confirm Attendance?',game.title+' · '+game.date,'confirm',{},'Confirm')}>Confirm Attendance</button>}
      {intent==='late' && <p role="status">{own?.status==='reserved' && !own.late && !own.arrival ? 'Review Your Ticket And Choose Running Late Below.' : 'A Late Extension Is Not Available For This Seat.'}</p>}
      {['accept','decline'].includes(intent) && <p role="status">{!offered || expired ? 'This Offer Is No Longer Available.' : 'Review The Current Seat Offer Below Before You '+(intent==='accept'?'Accept.':'Decline.')}</p>}
      {host && <HostTools game={game} groupId={groupId} targets={targets} act={act} confirm={confirm} showTV={showTV} gameNight={gameNight}/>}
      {host && gameNight && <LevelTools groupId={groupId} timer={timer} entries={game.coming} showTV={showTV}/>}
      {(own || game.response==='yes') && <ImHere gameId={game.id} starts={game.starts} here={own?.arrival || game.here} blocked={offline} asked={intent==='here'} locale={locale} onDone={refresh}/>}
      <PlayerTicket arrival={intent==='eta'} game={game} own={own} act={act} confirm={confirm}/>
      <SeatSwapAndRollCall game={game} own={own} groupId={groupId} refresh={refresh} offline={offline}/>
      {!host && (own || game.response==='yes') && <GameNightSafety game={game} area={area} locale={locale}/>}
      {managed && !own && <p>Standby · {policies[game.allocation]}{game.paused?' · Offers Paused':''}</p>}
      {game.closed ? <p>{tr('RSVPs Closed')}</p> : <>
        {['yes','no','maybe'].includes(intent) && game.response !== intent && <p>Confirm Your Reply Below · {labels[intent]}</p>}
        {!waiting && !offered && <div className={styles.row}>
          {['yes','maybe','no'].map(a => <button type="button" key={a} aria-pressed={game.response === a}
            onClick={() => reply(a)} disabled={game.response === a || own?.status === 'seated'}>{tr(a==='yes' && managed && game.response!=='yes' ? 'Request Seat' : labels[a])}</button>)}
        </div>}
        {waiting && <p role="status">{managed ? 'Standby Join Order' : 'Your Waiting List Position'} · #{queue.position}</p>}
        {waiting && <button type="button" onClick={() => act('leave')}>{tr('Leave Waiting List')}</button>}
        {(expired || queue?.state === 'expired') && <p>{tr('Your Seat Offer Expired.')}</p>}
        {offered && !expired && <div role="status">
          <p>Table {queue.table} · Seat {queue.seat} Held Until {time(queue.until)} · {remaining(queue.until,now)}</p>
          <div className={styles.row}>
            {queue.ready ? <p>Accepted. See The Host Before Your Hold Ends To Start Playing.</p> :
              <button type="button" onClick={() => intent==='accept' ? confirm('Accept Seat Offer?', 'Table '+queue.table+' · Seat '+queue.seat,'accept',{offer:queue.offer},'Accept') : act('accept',{offer:queue.offer})}>Accept Seat</button>}
            <button type="button" onClick={() => intent==='decline' ? confirm('Decline Seat Offer?', 'This Hold Will Be Released.','decline',{offer:queue.offer},'Decline') : act('decline',{offer:queue.offer})}>Decline Offer</button>
          </div>
        </div>}
        {!own && !waiting && !offered && !!full && !!game.tables.length && (!managed || game.response==='yes') &&
          <button type="button" onClick={() => act('wait')}>{running ? 'Join Standby' : 'Join Waiting List'}</button>}
      </>}
      {own && !own.arrival && <>
        {own.expires && <p>Check In By {time(own.expires)} To Keep Your Seat.</p>}
        {own.late && <p>Running Late · Until {time(own.late)}</p>}
        {!own.late && own.status === 'reserved' && <div className={styles.row}>
          <button type="button" onClick={() =>
            confirm('Running Late?', 'Notify Your Host And Request A 15-Minute Extension. Available Once Per Reservation.', 'late', {reservation:own.mine}, 'Notify Host')}>Running Late</button>
        </div>}
      </>}
      {picker && <button className={styles.action} type="button" aria-expanded={changing}
        onClick={() => { setChanging(!changing); refresh(); }}>
        {changing ? 'Close Seat Picker' : pickerOptions?.isHost ? 'Manage Seats And Start Tables' : own ? 'Manage My Seat' : 'Lock Up A Seat'}
      </button>}
    </fieldset>}
    {changing && picker ? <HomeGamesSeatReservation gameId={game.id} lineupTables={game.tables}
      {...pickerOptions} currentUserId={userId} isHost={!!manager} onSeatsChanged={refresh} /> : tables}
    {enabled && <fieldset disabled={busy} className={styles.controls}>
      {own && <label><input type="checkbox" checked={!!own.shared}
        onChange={() => act('share',{reservation:own.mine,shared:!own.shared})} /> Show My Name And Seat To Approved Followers. Members Already See My Name.</label>}
      <label>Preferred Seat For This Home Game
        <select value={preferred || ''} onChange={e => act('preferred',{seat:Number(e.target.value)||null})}>
          <option value="">Any Seat</option>
          {preferredSeatChoices({tables:game.tables,maxPlayers:game.capacity,preferred}).map(({seat,beyond}) =>
            <option value={seat} key={seat}>Seat {seat}{beyond ? ' · Above Current Table Size' : ''}</option>)}
        </select>
      </label>
      <details>
        <summary>Seat Preferences And Accessibility</summary>
        <p>When A Seat Opens, We Look For An Accessible Seat First, Then A Seat Next To A Friend, Then Your Preferred Number. These Are Preferences Only.</p>
        <label><input type="checkbox" checked={!!placement?.accessible}
          onChange={e=>act('placement',{friends:!!placement?.friends,accessible:e.target.checked})}/> Prefer A Marked Accessible Seat</label>
        <label><input type="checkbox" checked={!!placement?.friends}
          onChange={e=>act('placement',{friends:e.target.checked,accessible:!!placement?.accessible})}/> Sit Next To A Friend When Possible</label>
      </details>
      {game.tables.length < 2 && <label><input type="checkbox" checked={!!game.interest}
        onChange={e => act('interest',{enabled:e.target.checked})} /> Interested In A Second Table · {game.interested || 0} Interested</label>}

    </fieldset>}
    {host && <dialog ref={tv} className={styles.tv} aria-label="Table Display" onClose={() => {
      if (document.fullscreenElement === tv.current) document.exitFullscreen().catch(() => tv.current?.focus());
    }}>
      <header><h2>Home Game · Table Display</h2>
        <button type="button" onClick={() => tv.current.close()}>Close TV Mode</button></header>
      <TableDisplay floor={publicFloor(game)} offline={offline} timer={timer}/>
    </dialog>}
    <CasinoActionDialog open={!!prompt} eyebrow="Home Game" title={prompt?.title || ''} message={prompt?.message || ''}
      confirmLabel={prompt?.label || 'Confirm'} busy={busy}
      onConfirm={() => prompt && act(prompt.action,prompt.input)} onClose={() => setPrompt(null)}/>
  </>;
}

function HostTools({game, groupId, targets, act, confirm, showTV, gameNight}) {
  const running=game.tables.filter(t=>t.status==='running')
    .flatMap(t=>slots(t).filter(n=>empty(t,n)).map(seat=>({table:t.id,number:t.number,seat})));
  const pending=game.unassigned || [];
  const advice=gameNight && tableAdvice(game);
  const canAssign=!game.closed && game.allocation==='fifo' && !game.queue?.length;
  const options=running.concat(targets);
  return <details className={styles.host}>
    <summary>Host Seat Controls</summary>
    {advice&&<p>Table {advice.from} Has {advice.gap} More Players Than Table {advice.to}. Review One Move Below After This Hand. Check Accessibility Needs First.</p>}
    <HostCommand game={game} groupId={groupId} act={act} confirm={confirm} showTV={showTV}/>
    {pending.length>0 && <details>
      <summary>Expected Players Without Seats · {pending.length}</summary>
      {pending.map(p=><div className={styles.row} key={p.member}><span>{p.name}{p.here?' · Checked In':''}</span>
        {p.here && <button type="button" onClick={()=>confirm('Not Here Yet?',p.name+' Goes Back To Expected.','not_here',{member:p.member},'Remove Check-In')}>Not Here Yet</button>}</div>)}
      {!canAssign ? <p>Direct Assignment Requires Open First-Come Reservations And A Clear Waiting List.</p> : <>
        {options.length>0 && <form onSubmit={e=>{
          e.preventDefault();
          const fields=new FormData(e.currentTarget);
          const choice=options.find(o=>o.table+'/'+o.seat===fields.get('slot'));
          const person=pending.find(p=>p.member===fields.get('member'));
          if (person && choice) confirm('Assign Player?',person.name+' · Table '+choice.number+' · Seat '+choice.seat+
            (running.includes(choice)?'. Confirm This Player Is Present At The Running Table.':'. This Will Reserve Their Seat.'),
            'seat_player',{member:person.member,table:choice.table,seat:choice.seat},'Assign');
        }}>
          <select name="member" aria-label="Expected Player" required defaultValue="">
            <option disabled value="">Choose Player</option>
            {pending.map(p=><option value={p.member} key={p.member}>{p.name}</option>)}
          </select>
          <select name="slot" aria-label="Assign Open Seat" required defaultValue="">
            <option disabled value="">Choose Seat</option>
            {options.map(o=><option key={o.table+'/'+o.seat} value={o.table+'/'+o.seat}>Table {o.number} · Seat {o.seat}{running.includes(o)?' · Running':''}</option>)}
          </select>
          <button type="submit">Seat Player</button>
        </form>}
        {targets.length>=pending.length && <button type="button" onClick={()=>confirm('Random Seat Draw?',
          'Assign All '+pending.length+' Listed Players To Random Open Seats Before Play. Existing Reservations Stay In Place.',
          'draw_seats',{members:pending.map(p=>p.member)},'Draw Seats')}>Random Seat Draw</button>}
      </>}
    </details>}
    {game.tables.map(t=><details key={t.id}>
      <summary>Table {t.number} · Layout And Dealer</summary>
      <form key={JSON.stringify(t.layout)} onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        act('layout',{table:t.id,shape:form.get('shape'),rotation:Number(form.get('rotation')),dealer:Number(form.get('dealer')),accessible:form.getAll('accessible').map(Number)});
      }}>
        <label>Table Shape<select name="shape" defaultValue={t.layout?.shape || 'oval'}>
          <option value="oval">Oval</option><option value="round">Round</option><option value="rectangle">Rectangular</option>
        </select></label>
        <label>Seat One Orientation<select name="rotation" defaultValue={t.layout?.rotation || 0}>
          <option value="0">Top</option><option value="90">Right</option><option value="180">Bottom</option><option value="270">Left</option>
        </select></label>
        <label>Dealer Button<select name="dealer" defaultValue={t.layout?.dealer || 0}>
          <option value="0">Hidden</option>
          {slots(t).map(n=><option key={n} value={n}>Seat {n}</option>)}
        </select></label>
        {gameNight && t.seats.filter(s=>s.status==='seated' && !s.away).length>=2 &&
          <button type="button" onClick={e=>{
            const candidates=t.seats.filter(s=>s.status==='seated' && !s.away);
            const select=e.currentTarget.form.elements.dealer;
            select.value=String(candidates[Math.floor(Math.random()*candidates.length)].seat);
            select.focus();
          }}>Draw Dealer From Seated Players · Review Before Saving</button>}
        <p>Mark Accessible Seats</p>
        <div className={styles.row}>{slots(t).map(n=><label key={n}>
          <input type="checkbox" name="accessible" value={n} defaultChecked={t.layout?.accessible?.includes(n)}/> Seat {n}
        </label>)}</div>
        <button type="submit">Save Layout</button>
      </form>
    </details>)}
    <h3>Waiting List · {game.waiting}</h3>
    {game.queue?.map(entry => <div className={styles.row} key={entry.id}>
      <span>{entry.name} · {entry.until ? 'Offered Seat ' + entry.seat + ' Until ' + time(entry.until) : 'Waiting'}</span>
      {entry.ready && <button type="button" onClick={()=>confirm('Seat This Player?', 'Confirm The Player Is Present At Table '+entry.table+', Seat '+entry.seat+'.', 'cmd_admit',{offer:entry.offer},'Seat Now')}>Seat Now</button>}
      {game.allocation==='approval' && entry.state==='waiting' && !entry.approved && <button type="button" onClick={()=>act('cmd_approve',{queue:entry.id,joined:entry.joined})}>Approve Offer</button>}
      {entry.approved && entry.state==='waiting' && <span>Approved</span>}
      <button type="button" onClick={() => confirm('Remove Player?', entry.name + ' Will Lose This Waiting List Position.', 'remove', {queue:entry.id}, 'Remove')}>Remove</button>
    </div>)}
    {game.paused && <button type="button" onClick={() => act('promote')}>Resume Offers And Promote Next</button>}
    <form key={[game.offerMinutes,game.arrivalMinutes,game.paused].join('-')} onSubmit={e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const rules = {minutes:Number(data.get('minutes')),arrival:Number(data.get('arrival'))||null,paused:data.has('paused')};
      if (rules.arrival && rules.arrival !== game.arrivalMinutes) {
        confirm('Apply Check-In Deadline?', 'Overdue Reservations May Be Released Immediately. Checked-In Players Keep Their Seats.', 'rules', rules, 'Apply Deadline');
      } else act('rules',rules);
    }}>
      <label>Seat Offer Window In Minutes
        <input type="number" name="minutes" min="1" max="60" required defaultValue={game.offerMinutes} />
      </label>
      <label>Minutes To Check In After Start Or Reservation
        <input type="number" name="arrival" min="5" max="180" defaultValue={game.arrivalMinutes || ''} placeholder="No Auto-Release" />
      </label>
      <label><input type="checkbox" name="paused" defaultChecked={game.paused} /> Pause New Offers</label>
      <button type="submit">Save Seat Rules</button>
    </form>
    <h3>Table {game.nextNumber}</h3>
    <form className={styles.row} onSubmit={e => {
      e.preventDefault();
      const capacity = Number(new FormData(e.currentTarget).get('capacity'));
      confirm('Open Table ' + game.nextNumber + '?', 'Add ' + capacity + ' Seats And Offer Available Spots To Waiting Players Unless Paused.', 'open', {capacity,number:game.nextNumber}, 'Open Table');
    }}>
      <select name="capacity" aria-label="New Table Size" defaultValue="9">
        {slots({capacity:10}).slice(1).map(n => <option value={n} key={n}>{n} Seats</option>)}
      </select>
      <button type="submit">Open Table</button>
    </form>
    {game.tables.map(t => t.seats.map(seat => {
      const name = seat.ticket?.guestName || seat.name || 'Player';
      const reservation = seat.manage;
      if (!reservation) return null;
      const destinations=seat.status==='seated'?running:targets;
      return <details key={reservation}>
        <summary>Table {t.number} · Seat {seat.seat} · {name}</summary>
        {!!destinations.length && <form className={styles.row} onSubmit={e => {
          e.preventDefault();
          const [table,target] = String(new FormData(e.currentTarget).get('target')).split('/');
          // from: the seat this screen shows, so a second host device cannot overwrite a newer move.
          if (target) act('move',{reservation,table,seat:Number(target),from:{table:t.id,seat:seat.seat}});
        }}>
          <select aria-label="Move To" name="target" defaultValue="" required>
            <option value="" disabled>Choose A Seat</option>
            {destinations.map(d => <option key={d.table + d.seat} value={d.table + '/' + d.seat}>Table {d.number} · Seat {d.seat}</option>)}
          </select>
          <button type="submit">Move Player</button>
        </form>}
        <div className={styles.row}>
          {seat.status==='seated' && <button type="button" onClick={()=>act(seat.away?'cmd_return':'cmd_break',{reservation})}>{seat.away?'End Break':'Start Break'}</button>}
          {!seat.arrival && !seat.guest && <button type="button" onClick={() => act('checkin',{reservation})}>Check In Player</button>}
          {seat.arrival && !seat.guest && seat.status==='reserved' && <button type="button" onClick={() =>
            confirm('Not Here Yet?', name + ' Goes Back To Expected. Their Check-In Deadline Applies Again.', 'not_here', {reservation}, 'Remove Check-In')}>Not Here Yet</button>}
          <button type="button" onClick={() => confirm('Release Seat?', 'Remove ' + name + ' From Table ' + t.number + ', Seat ' + seat.seat + ' And Cancel Their RSVP.', 'release', {reservation}, 'Release Seat')}>Release Seat</button>
        </div>
      </details>;
    }))}
  </details>;
}

function remaining(value,now) {
  const minutes=Math.ceil((Date.parse(value)-now)/60000);
  return minutes>0 ? minutes+' Min Left' : 'Time Up';
}

function VisualTable({table,claim,preferred,placement,now,personal,compact}) {
  const {dealer,accessible=[]}=table.layout || {};
  const adjacent=n=>personal && table.seats.some(s=>s.friend && [1,table.capacity-1].includes(Math.abs(s.seat-n)));
  const running = table.status === 'running';
  const places = slots(table).map(n => {
    const seat = table.seats.find(s => s.seat === n);
    const held = table.offers?.includes(n);
    const state = !seat ? held ? 'Held' : running ? 'Empty' : 'Open'
      : seat.away ? 'Break' : seat.status === 'seated' ? 'Playing' : seat.arrival ? 'Here' : seat.late ? 'Late' : seat.onWay ? 'En Route' : 'Reserved';
    return {n,seat,state,name:seat ? seat.name || 'Player' : ''};
  });
  return <div className={styles.card}>
    <h3>Table {table.number} · {running ? 'Running' : 'Reservations Open'}</h3>
    {dealer && <p>Dealer · Seat {dealer}</p>}
    {accessible.length>0 && <p>Accessible · {accessible.join(', ')}</p>}
    {personal && placement?.friends && places.some(p=>p.state==='Open' && adjacent(p.n)) &&
      <p>Next To A Friend · {places.filter(p=>p.state==='Open' && adjacent(p.n)).map(p=>p.n).join(', ')}</p>}
    {compact ? <ol className={styles.list}>
      {places.map(({n,seat,name,state})=><li key={n} data-own={!!seat?.mine}>
        <span>Seat {n}</span><strong>{name || state}{seat?' · '+state:''}
          {dealer===n?' · Dealer':''}{accessible.includes(n)?' · Accessible':''}
          {personal && seat?.friend?' · Friend':''}
          {personal && (seat?.ticket?.deadline || seat?.expires) && <small className={styles.timer}>{remaining(seat.ticket?.deadline || seat.expires,now)}</small>}
        </strong>
        {claim && state==='Open' && <button type="button" aria-label={'Lock Seat '+n} onClick={()=>claim(n)}>Lock</button>}
      </li>)}
    </ol> : <>
    <HomePokerTable number={table.number} gameType={table.gameType} stakes={table.stakes} layout={table.layout}
      onSelect={claim} places={places.map(({n,seat,state,name}) => ({n,state,name,avatar:seat?.avatar,mine:!!seat?.mine,
        friend:personal && !!seat?.friend, actionable:Boolean(claim) && state === 'Open',
        favorite:n === preferred || (personal && state==='Open' && ((placement?.accessible && accessible.includes(n)) || (placement?.friends && adjacent(n))))}))} />
    <ol>{places.filter(p => p.seat).map(({n,seat,state,name}) =>
      <li key={n} data-own={!!seat.mine}><span>Seat {n}</span><strong>{name}{personal && seat.friend ? ' · Friend' : ''}</strong>
        <span>{state}
          {personal && seat.away && <small className={styles.timer}>{Math.max(0,Math.floor((now-Date.parse(seat.away))/60000))} Min</small>}
          {personal && !seat.away && (seat.ticket?.deadline || seat.late || seat.expires) &&
            <small className={styles.timer}>{remaining(seat.ticket?.deadline || seat.late || seat.expires,now)}</small>}
        </span></li>
    )}</ol></>}
  </div>;
}

function HostTextSettings({groupId}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  async function check(action = 'status') {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      if (action !== 'status') {
        await personalText(supabase, groupId, action, action === 'grant' ? {p_binding: status.binding} : {});
      }
      // Read back the authoritative decision, including changes to notification settings.
      setStatus(await personalText(supabase, groupId, 'status'));
    } catch {
      setStatus(null);
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div>
    <button type="button" className={styles.action} disabled={busy} aria-expanded={open}
      onClick={() => { if (!open) check(); setOpen(!open); }}>Host Text Settings</button>
    {open && <div role="status" aria-busy={busy}>
      {busy ? <p>Checking Text Permission...</p> : error ? <>
        <p>Could Not Confirm Your Text Permission.</p>
        <button type="button" className={styles.action} onClick={() => check()}>Check Again</button>
      </> : status?.owner ? <p>Use Text One Player In Broadcast Announcement To Contact Players Who Opt In.</p> : status && <>
        {status.reason === 'verify' && <a className="underline" href="/hub/verify-phone">Verify Your Phone To Allow Texts</a>}
        {status.reason === 'muted' && <p>Texts Are Paused By Your Message Or Notification Preferences.</p>}
        {status.reason === 'eligible' && <p>
          {status.enabled ? 'Texts Allowed.' : 'Texts Off.'} If You Allow Texts, The Current Game Owner Can See Your Number Ending In {status.suffix} And Text You From Their Own Phone.
          Turning This Off Blocks Future Access But Cannot Erase A Saved Number.
        </p>}
        {(status.enabled || status.reason === 'eligible') &&
          <button type="button" className={styles.action} onClick={() => check(status.enabled ? 'revoke' : 'grant')}>
            {status.enabled ? 'Stop Sharing My Number' : 'Share My Number And Allow Texts'}
          </button>}
      </>}
    </div>}
  </div>;
}
