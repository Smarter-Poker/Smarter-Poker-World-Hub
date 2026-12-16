import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import HomeGamesSeatReservation from './HomeGamesSeatReservation';
import styles from './HomeGameLineup.module.css';

export default function HomeGameLineup({ groupId, userId }) {
  return groupId && userId ? <Lineup key={groupId + userId} groupId={groupId} userId={userId} /> : null;
}

function Lineup({ groupId, userId }) {
  const [board, setBoard] = useState(null);
  const [selected, setSelected] = useState('');
  const [changing, setChanging] = useState(false);
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const [connected, setConnected] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++request.current;
    try {
      const { data, error } = await supabase.rpc('hg_board', { p_group_id: groupId });
      if (seq !== request.current) return;
      if (error) throw error;
      setBoard(data);
      setFailure('');
    } catch {
      if (seq === request.current) {
        setBoard(null);
        setFailure('Seat Information Is Unavailable. Refresh To Try Again.');
      }
    }
  }, [groupId]);

  useEffect(() => {
    let timer;
    let active = true;
    function invalidate() {
      if (!active || timer || document.hidden) return;
      timer = setTimeout(() => { timer = null; refresh(); }, 200);
    }
    function visibility() {
      if (document.hidden) {
        request.current++;
        clearTimeout(timer);
        timer = null;
        setBoard(null);
      } else refresh();
    }
    setSelected(new URLSearchParams(window.location.search).get('lineupEvent') || '');
    refresh();
    const channel = supabase.channel('hg-board-' + groupId)
      .on('broadcast', { event: 'changed' }, invalidate)
      .subscribe(status => {
        if (!active) return;
        setConnected(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') invalidate();
      });
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', invalidate);
    return () => {
      active = false;
      request.current++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', invalidate);
      supabase.removeChannel(channel);
    };
  }, [groupId, refresh]);

  async function share(seat) {
    setSaving(true);
    try {
      const { error } = await supabase.rpc('hg_set_seat_visibility', {
        p_seat: seat.mine, p_shared: !seat.shared,
      });
      if (error) throw error;
      await refresh();
    } catch {
      setFailure('Sharing Could Not Be Confirmed. Refresh Before Trying Again.');
    } finally { setSaving(false); }
  }

  const events = board?.events?.filter(g => g.tables.length) || [];
  const game = events.find(g => g.id === selected) || events[0];
  useEffect(() => { setChanging(false); }, [game?.id]);
  const scrolled = useRef(false);
  useEffect(() => {
    if (game && !scrolled.current && window.location.hash === '#lineup') {
      document.getElementById('lineup')?.scrollIntoView();
      scrolled.current = true;
    }
  }, [game]);
  if (!game && !failure) return null;
  const running = game?.tables.filter(t => t.status === 'running').length;
  const seats = game?.tables.flatMap(t => t.seats) || [];
  const playing = seats.filter(s => s.status === 'seated').length;
  const free = game?.tables.reduce((n, t) => n + t.capacity - t.seats.length, 0);
  const own = seats.find(s => s.mine);
  return (
    <section className={styles.board} id="lineup" aria-label="Game Lineup">
      <header><h2>Who’s Playing</h2><button type="button" onClick={refresh}>Refresh</button></header>
      {failure && <p role="alert">{failure}</p>}
      {game && <>
        {!connected && <p role="status">Live Updates Disconnected. Refresh For Current Seats.</p>}
        <select aria-label="Game Date" value={game.id} onChange={e => {
          setChanging(false);
          setSelected(e.target.value);
        }}>
          {events.map(g => <option key={g.id} value={g.id}>{g.date} {g.time?.slice(0,5)} · {g.title || 'Home Game'}</option>)}
        </select>
        <p aria-live="polite">{running} {running === 1 ? 'Table' : 'Tables'} Running · {playing} Playing · {seats.length - playing} Reserved · {free} Empty</p>
        {game.tables.map(table => <div key={table.number}>
          <h3>Table {table.number} · {table.status === 'running' ? 'Running' : 'Reservations Open'}</h3>
          <ol>{Array.from({length: table.capacity}, (_, index) => {
            const seat = table.seats.find(s => s.seat === index + 1);
            const state = seat ? (seat.status === 'seated' ? 'Playing' : 'Reserved') : (table.status === 'running' ? 'Empty' : 'Open');
            return <li key={index} data-own={!!seat?.mine}>
              <span>Seat {index + 1}</span><strong>{seat?.name || (seat ? 'Player' : '')}</strong>
              <span>{state}</span>
            </li>;
          })}</ol>
        </div>)}
        {own && <label><input type="checkbox" disabled={saving} checked={!!own.shared}
          onChange={() => share(own)} /> Show My Name And Seat To Approved Followers. Members Already See My Name.</label>}
        {board.canReserve && game.tables.some(t => t.status === 'open_for_rsvp') && <>
          <button className={styles.action} type="button" aria-expanded={changing}
            onClick={() => { setChanging(!changing); refresh(); }}>
            {changing ? 'Close Seat Picker' : own ? 'Manage My Seat' : 'Lock Up A Seat'}
          </button>
          {changing && <HomeGamesSeatReservation key={game.id} gameId={game.id}
            currentUserId={userId} isHost={false} onSeatsChanged={refresh} />}
        </>}
      </>}
    </section>
  );
}
