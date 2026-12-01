/**
 * FollowAlertsPanel: turn alerts on for saved rooms and series (discovery item 2).
 *
 * Saving a room or series (the heart) keeps it on this device and account;
 * alerts are a separate, explicit consent. With alerts on, the database tells
 * the player when that room posts a new schedule week or adds a big
 * tournament, or when the series posts events (pnm_follow_alerts triggers on
 * the collectors' own inserts, delivered through Notifications and push under
 * the Venue Alerts switch). Nothing here polls.
 */
import React from 'react';
import { PokerNearMePanelShell } from './PokerNearMeConsole';
import styles from './PlayerPlanningPanel.module.css';

const MAX_IDS = 60;

async function accessToken() {
  try {
    const { getFreshAccessToken } = await import('../../lib/authUtils');
    return (await getFreshAccessToken()) || null;
  } catch {
    return null;
  }
}

export default function FollowAlertsPanel({ venueIds = [], seriesIds = [] }) {
  const venueKey = venueIds.slice(0, MAX_IDS).join(',');
  const seriesKey = seriesIds.slice(0, MAX_IDS).join(',');
  const [state, setState] = React.useState({ status: 'loading', targets: [], error: '' });
  const [busyKey, setBusyKey] = React.useState('');

  React.useEffect(() => {
    if (!venueKey && !seriesKey) { setState({ status: 'empty', targets: [], error: '' }); return undefined; }
    let cancelled = false;
    (async () => {
      const token = await accessToken();
      if (cancelled) return;
      if (!token) { setState({ status: 'signed-out', targets: [], error: '' }); return; }
      try {
        const params = new URLSearchParams();
        if (venueKey) params.set('venues', venueKey);
        if (seriesKey) params.set('series', seriesKey);
        const res = await fetch(`/api/poker/follow-alerts?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.status === 401) { setState({ status: 'signed-out', targets: [], error: '' }); return; }
        if (!res.ok || !json.success) throw new Error(json.error || 'Alerts Unavailable');
        setState({ status: 'ready', targets: (json.targets || []).filter((t) => t.available !== false), error: '' });
      } catch (error) {
        if (!cancelled) setState({ status: 'error', targets: [], error: error?.message || 'Alerts Unavailable' });
      }
    })();
    return () => { cancelled = true; };
  }, [venueKey, seriesKey]);

  const toggle = async (target) => {
    const key = `${target.kind}:${target.id}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const token = await accessToken();
      if (!token) { setState((prev) => ({ ...prev, status: 'signed-out' })); return; }
      const res = await fetch('/api/poker/follow-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind: target.kind, id: target.id, follow: !target.following }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || 'Alert Change Failed');
      setState((prev) => ({
        ...prev,
        error: '',
        targets: prev.targets.map((t) => (t.kind === target.kind && t.id === target.id ? { ...t, following: json.following } : t)),
      }));
    } catch (error) {
      setState((prev) => ({ ...prev, error: error?.message || 'Alert Change Failed' }));
    } finally {
      setBusyKey('');
    }
  };

  if (state.status === 'empty') return null;

  return (
    <PokerNearMePanelShell className="pnm-follow-alerts" bodyClassName={styles.body} data-pnm-follow-alerts={state.status}>
      <h3 className={styles.title}>Alerts For Saved Rooms And Series</h3>
      <p className={styles.copy}>Turn On Alerts To Hear When A Room Posts A New Schedule Or Adds A Big Tournament, Or When A Series Posts Events. Alerts Follow Your Venue Alerts Setting.</p>
      {state.status === 'loading' && <p className={styles.copy} role="status">Loading Your Alerts...</p>}
      {state.status === 'signed-out' && <p className={styles.copy} role="status">Sign In To Turn On Alerts For The Rooms And Series You Saved.</p>}
      {state.status === 'error' && <p className={`${styles.copy} ${styles.error}`} role="alert">{state.error}</p>}
      {state.status === 'ready' && state.targets.length === 0 && <p className={styles.copy} role="status">None Of Your Saved Rooms Or Series Can Send Alerts Right Now.</p>}
      {state.status === 'ready' && state.targets.length > 0 && (
        <ul className={styles.list}>
          {state.targets.map((target) => {
            const key = `${target.kind}:${target.id}`;
            return (
              <li key={key} className={styles.item}>
                <p className={styles.copy}><strong>{target.name}</strong>{target.place ? ` (${target.place})` : ''}{target.kind === 'series' ? ' Series' : ''}</p>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.button}
                    aria-pressed={target.following}
                    disabled={busyKey === key}
                    onClick={() => toggle(target)}
                  >
                    {busyKey === key ? 'Saving...' : target.following ? 'Alerts On' : 'Turn On Alerts'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {state.status === 'ready' && state.error && <p className={`${styles.copy} ${styles.error}`} role="alert">{state.error}</p>}
    </PokerNearMePanelShell>
  );
}
