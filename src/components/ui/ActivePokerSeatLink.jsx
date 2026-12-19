import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { getAuthUser } from '../../lib/authUtils';
import { activePokerSeats, createRefreshGate } from './activePokerSeats.mjs';
import styles from './ActivePokerSeatLink.module.css';

const SEAT_FIRST_READ_FALLBACK_MS = 3000;

/** The World Hub must restore the way back even after a full browser reload. */
export default function ActivePokerSeatLink() {
  const [state, setState] = useState({ actor: null, seats: [], failed: false, following: null, notice: null });
  const refreshRef = useRef(() => {});
  const followRef = useRef(async () => {});
  useEffect(() => {
    let alive = true;
    let actor = null;
    let revision = 0;
    let channel = null;
    let firstRead = null;
    let returnIntent = 0;
    let returning = false;
    const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const clearFirstRead = () => {
      if (firstRead) {
        if (typeof clearTimeout === 'function') clearTimeout(firstRead);
        firstRead = null;
      }
    };
    const load = async () => {
      const id = actor;
      const request = ++revision;
      if (!id) return;
      try {
        const [seats, sessions] = await Promise.all([
          supabase.from('table_seats').select('id,table_id,left_at,tables(name,is_deleted,status,lifecycle,cluster_id,tournament_id)').eq('user_id', id).is('left_at', null),
          supabase.rpc('fn_lightning_my_sessions'),
        ]);
        if (seats.error) throw seats.error;
        if (sessions.error) throw sessions.error;
        if (alive && actor === id && request === revision) {
          const current = activePokerSeats(seats.data, sessions.data);
          setState(previous => ({ ...previous, actor: id, seats: current, failed: false }));
          return { status: 'ready', seats: current };
        }
      } catch (error) {
        console.error('ActivePokerSeatLink', error);
        if (alive && actor === id && request === revision) {
          setState(previous => ({ ...previous, actor: id, seats: [], failed: true }));
          return { status: 'failed' };
        }
      }
      return { status: 'superseded' };
    };
    const gate = createRefreshGate(() => load(), { isHidden });
    // A sleeping page can miss seat events. The explicit return owns a fresh
    // read before navigation, rather than trusting the previously painted href.
    followRef.current = async selected => {
      if (returning || !actor) return;
      const id = actor;
      const intent = ++returnIntent;
      returning = true;
      setState(previous => ({ ...previous, following: selected.id, notice: null }));
      try {
        const result = await load();
        if (!alive || actor !== id || intent !== returnIntent) return;
        if (result?.status === 'ready') {
          const target = result.seats.find(seat => seat.id === selected.id || (selected.gameId && seat.gameId === selected.gameId));
          if (target) window.location.assign(target.href);
          else setState(previous => ({ ...previous, notice: 'Your Previous Seat Is No Longer Active' }));
        } else if (result?.status === 'superseded') {
          setState(previous => ({ ...previous, notice: 'Your Seats Changed. Select Your Game.' }));
        }
      } finally {
        if (intent === returnIntent) {
          returning = false;
          if (alive) setState(previous => ({ ...previous, following: null }));
        }
      }
    };
    const accept = id => {
      if (!alive || id === actor) return;
      actor = id;
      ++revision;
      ++returnIntent;
      returning = false;
      clearFirstRead();
      if (channel) void supabase.removeChannel(channel);
      channel = null;
      setState({ actor: id, seats: [], failed: false, following: null, notice: null });
      if (!id) return;
      if (typeof setTimeout === 'function') {
        firstRead = setTimeout(() => {
          firstRead = null;
          if (alive && actor === id) gate.request();
        }, SEAT_FIRST_READ_FALLBACK_MS);
      }
      const subscribed = () => {
        clearFirstRead();
        gate.request();
      };
      channel = supabase.channel(`world-return-seat:${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'table_seats', filter: `user_id=eq.${id}` }, () => { gate.request(); })
        .subscribe(status => {
          if (alive && actor === id && (status === 'SUBSCRIBED' || (firstRead && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')))) {
            subscribed();
          }
        });
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') accept(null);
      else if (session?.user?.id) accept(session.user.id);
    });
    const authRevision = revision;
    Promise.resolve(getAuthUser()).then(user => {
      if (alive && revision === authRevision && user?.id) accept(user.id);
    }).catch(error => console.error('ActivePokerSeatLink.auth', error));
    let wasHidden = isHidden();
    let lastWakeAt = 0;
    const wakeIfReturnedFromHidden = () => {
      if (isHidden() || !wasHidden) return;
      wasHidden = false;
      const now = Date.now();
      if (now - lastWakeAt < 1000) return;
      if (gate.wake(true) !== 'idle') lastWakeAt = now;
    };
    const onVisibility = () => {
      if (isHidden()) {
        wasHidden = true;
        return;
      }
      wakeIfReturnedFromHidden();
    };
    const onFocus = () => { wakeIfReturnedFromHidden(); };
    const onOnline = () => { gate.request(true); };
    refreshRef.current = () => {
      setState(previous => ({ ...previous, notice: null }));
      return load();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      ++revision;
      clearFirstRead();
      data?.subscription?.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      refreshRef.current = () => {};
      followRef.current = async () => {};
      ++returnIntent;
    };
  }, []);
  if (!state.actor || (!state.failed && !state.notice && !state.seats.length)) return null;
  const feedback = state.failed ? 'Could Not Check Your Active Seats' : state.notice;
  return (
    <aside className={styles.dock} aria-label="Return To Your Poker Seat">
      {feedback && (
        <div className={styles.feedback}>
          <span role="status">{feedback}</span>
          <button className={styles.retry} type="button" onClick={() => refreshRef.current()}>Retry</button>
        </div>
      )}
      {state.seats.map(seat => {
        const tournament = seat.gameId.startsWith('tournament:');
        const checking = state.following === seat.id;
        return (
          <button
            className={styles.seat}
            key={seat.id}
            data-game={tournament ? 'tournament' : 'cash'}
            type="button"
            aria-label={`${checking ? 'Checking Seat' : 'Sit Down'}: ${seat.name}`}
            aria-busy={checking}
            disabled={Boolean(state.following)}
            onClick={() => followRef.current(seat)}
          >
            <span className={styles.copy}>
              <span className={styles.status}>{tournament ? 'Your Tournament Is Open' : 'Your Cash Game Is Open'}</span>
              <span className={styles.name}>{seat.name}</span>
            </span>
            <span className={styles.action}>
              {checking ? 'Checking Seat…' : 'Sit Down'}
              {!checking && <span aria-hidden="true" className={styles.arrow} />}
            </span>
          </button>
        );
      })}
    </aside>
  );
}
