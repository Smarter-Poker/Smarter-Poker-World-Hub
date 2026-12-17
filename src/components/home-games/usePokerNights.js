import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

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
      set({userId,events:data.events,rooms:data.rooms,invitations:Array.isArray(data.invitations)?data.invitations:[]});
    } catch {
      if (seq===current.current) set({userId,error:true});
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
  return {refresh,...(state && state.userId===userId ? state : {})};
}
