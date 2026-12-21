import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

import { listenToLineup } from './listenToLineup';

// A compact request returns only the next commitment. Do not cache player
// details between accounts or display a stale ticket after a failed refresh.
export default function usePokerNights(userId, compact=false) {
  const [state,set]=useState(null);
  const current=useRef(0);
  const refresh=useCallback(async()=>{
    const seq=++current.current;
    if (!userId) return;
    try {
      const {data,error}=await supabase.rpc('hg_my_nights',{p_compact:compact});
      if (seq!==current.current) return;
      if (error || !Array.isArray(data?.events)) throw new Error('Schedule Unavailable');
      set({userId,compact,events:data.events,rooms:data.rooms,invitations:Array.isArray(data.invitations)?data.invitations:[]});
    } catch {
      if (seq===current.current) set({userId,compact,error:true});
    }
  },[userId,compact]);
  useEffect(()=>{
    if (!userId) { set(null); return; }
    const update=()=>{if (!document.hidden) refresh();};
    refresh();
    window.addEventListener('online',update);
    window.addEventListener('home-lineup-updated',update);
    document.addEventListener('visibilitychange',update);
    return ()=>{
      current.current++;
      window.removeEventListener('online',update);
      window.removeEventListener('home-lineup-updated',update);
      document.removeEventListener('visibilitychange',update);
    };
  },[refresh,userId]);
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
