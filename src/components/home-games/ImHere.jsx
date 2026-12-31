/**
 * ImHere - one tap by a player with a yes or a seat to say they arrived.
 *
 * Shown only while the game can take it (arrivalWindow.mjs); the server
 * decides. Players never queue a change offline (offlineQueue.mjs), so without
 * a connection it says so and sends nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { arrivalWindow, markHere } from '../../lib/home-games/arrivalWindow.mjs';
import { t } from '../../lib/home-games/i18n.mjs';
import styles from './HomeGameLineup.module.css';

const clock = value => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function ImHere({ gameId, starts, here = null, arrived = false, blocked = false, asked = false, locale = 'en', onDone }) {
  const tr = text => t(text, locale);
  const [now, setNow] = useState(Date.now);
  const [recorded, setRecorded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const pending = useRef(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  // The button appears on time on a screen left open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  // The host may take a check-in back: once the page says so, it is offered again.
  useEffect(() => { setRecorded(null); }, [here, arrived]);

  const at = recorded || here;
  if (at || arrived) return <p role="status" className={styles.here}>{tr('You Are Checked In')}{at ? ' · ' + clock(at) : ''}</p>;
  const when = arrivalWindow(starts, now);
  if (when !== 'open') {
    if (when === 'early') return <p>{tr('Check In Opens Two Hours Before The Game.')}</p>;
    return asked ? <p role="status">{tr('Check In Is Closed For This Game. Ask Your Host.')}</p> : null;
  }

  async function tap() {
    if (pending.current) return;
    if (blocked || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setFailure('You Are Offline. Reconnect And Tap Again.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setFailure('');
    try {
      const time = await markHere(supabase, gameId);
      if (live.current) setRecorded(time);
      window.dispatchEvent(new Event('home-lineup-updated'));
      await onDone?.();
    } catch (error) {
      if (live.current) setFailure(error.status ? error.message : 'Could Not Confirm. Try Again.');
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  }
  return <div className={styles.imHere}>
    <button type="button" className={styles.imHereButton} disabled={busy} aria-busy={busy} onClick={tap}>{tr(busy ? 'Checking You In...' : 'I’m Here')}</button>
    {failure ? <p role="alert">{tr(failure)}</p> : <p>{tr('One Tap Tells Your Host You Arrived.')}</p>}
  </div>;
}
