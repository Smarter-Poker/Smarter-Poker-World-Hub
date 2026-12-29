import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

import { listenToLineup } from './listenToLineup';
import { isNoAnswer, readFailure } from '../../lib/home-games/keepLastRead.mjs';

// A compact request returns only the next commitment. Do not cache player
// details between accounts or display a stale ticket after a refused refresh.
//
// A read that gets no answer (offline, a dead link with bars, a 5xx) keeps the
// same account's last schedule, marked offline or stale. Replacing it with
// "Schedule Unavailable" unmounted the lineup inside it, so a player who lost
// signal lost their seat and the lineup's own honest offline state ("Reconnect
// To Verify Your Seat", "Last Verified ... May Have Changed") with it
// (2026-12-22, e2e/home-games-live-seats.spec.ts). The page says the schedule
// may have changed; the next answered read replaces it (keepLastRead.mjs).
const offlineNow=()=>typeof navigator!=='undefined' && navigator.onLine===false;
export default function usePokerNights(userId, compact=false) {
  const [state,set]=useState(null);
  const current=useRef(0);
  const keepOffline=useCallback(seq=>set(prev=>{
    if (seq!==current.current) return prev;
    if (prev?.userId===userId && prev?.compact===compact && Array.isArray(prev.events)) return prev.offline?prev:{...prev,offline:true,stale:undefined};
    return {userId,compact,error:true};
  }),[userId,compact]);
  // Always a new object: the recheck timer below is armed by a state change.
  const keepStale=useCallback(seq=>set(prev=>{
    if (seq!==current.current) return prev;
    if (prev?.userId===userId && prev?.compact===compact && Array.isArray(prev.events)) return {...prev,offline:undefined,stale:true};
    return {userId,compact,error:true};
  }),[userId,compact]);
  const refresh=useCallback(async()=>{
    const seq=++current.current;
    if (!userId) return;
    if (offlineNow()) { keepOffline(seq); return; }
    try {
      const {data,error,status}=await supabase.rpc('hg_my_nights',{p_compact:compact});
      if (seq!==current.current) return;
      if (error || !Array.isArray(data?.events) || (!compact && !Array.isArray(data.rooms))) throw readFailure({error,status},'Schedule Unavailable');
      set({userId,compact,events:data.events,rooms:data.rooms,invitations:Array.isArray(data.invitations)?data.invitations:[]});
    } catch (failure) {
      if (seq!==current.current) return;
      if (offlineNow()) keepOffline(seq);
      else if (isNoAnswer(failure)) keepStale(seq);
      else set({userId,compact,error:true});
    }
  },[userId,compact,keepOffline,keepStale]);
  useEffect(()=>{
    if (!userId) { set(null); return; }
    const update=()=>{if (!document.hidden) refresh();};
    refresh();
    const offline=()=>keepOffline(++current.current);
    window.addEventListener('online',update);
    window.addEventListener('offline',offline);
    window.addEventListener('home-lineup-updated',update);
    document.addEventListener('visibilitychange',update);
    return ()=>{
      current.current++;
      window.removeEventListener('online',update);
      window.removeEventListener('offline',offline);
      window.removeEventListener('home-lineup-updated',update);
      document.removeEventListener('visibilitychange',update);
    };
  },[refresh,keepOffline,userId]);
  const snapshot=state?.userId===userId && state?.compact===compact ? state : null;
  // Keep listeners stable across reads. A compact card watches just its
  // featured room, while the full schedule also needs newly scheduled games.
  const groups=JSON.stringify([...new Set([
    ...(snapshot?.events || []).filter(e=>!e.past).map(e=>e.group_id),
    ...(snapshot?.rooms || []).map(r=>r.id)
  ].filter(Boolean))].sort());
  useEffect(()=>{
    let timer;
    const invalidate=()=>{
      if (timer || document.hidden || !navigator.onLine) return;
      timer=setTimeout(()=>{
        timer=null;
        if (!document.hidden && navigator.onLine) refresh();
      },250);
    };
    const stop=JSON.parse(groups).map(id=>listenToLineup(id,invalidate));
    return ()=>{ stop.forEach(detach=>detach()); clearTimeout(timer); };
  },[groups,refresh]);

  // Expirations have no broadcast. Recheck open schedules even if the
  // realtime connection drops or a new room sends the first invitation.
  useEffect(()=>{
    if (!userId || (compact && !snapshot?.events?.length && !snapshot?.error)) return;
    const now=Date.now();
    const deadlines=[
      ...(snapshot?.events || []).filter(e=>e.queue==='offered').map(e=>e.deadline),
      ...(snapshot?.invitations || []).map(i=>i.until)
    ].map(value=>Date.parse(value)-now).filter(ms=>ms>0);
    const timer=setTimeout(()=>{
      if (!document.hidden && navigator.onLine) refresh();
    },Math.min(30000,...deadlines.map(ms=>ms+100)));
    return ()=>clearTimeout(timer);
  },[snapshot,userId,compact,refresh]);
  return {refresh,...snapshot};
}
