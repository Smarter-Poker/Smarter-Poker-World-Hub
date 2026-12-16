import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-hot-toast';
import { supabase } from '../../lib/supabase';
import { enablePush, thisDeviceServerEnrolled } from '../../lib/push-client';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import styles from './HomeAlertPreferences.module.css';

export const audiences = {
  members:'Approved Members', followers:'Followers', both:'Members And Followers',
  confirmed:'Coming', unanswered:'No Response', waiting:'Waitlist', seated:'Seated Now', table:'One Table',
};
const labels = {
  announcement:'Host Announcements', new:'New Game', '24h':'24-Hour Reminder', '2h':'2-Hour Reminder',
  rsvp:'RSVP Updates', reserved:'Seat Reserved', available:'Seat Available', promoted:'Waitlist Offer',
  started:'Game Started', table:'Another Table Opened', stream:'Room Streaming', late:'Late Arrival',
  changed:'Schedule Changed', cancelled:'Game Cancelled', ended:'Game Ended',
};

export async function alertControl(groupId, mode, settings = null) {
  const { data, error } = await supabase.rpc('hg_alert_control', {
    p_group_id:groupId, p_mode:mode, p_settings:settings,
  });
  if (error || !data || (['events','report'].includes(mode) ? !Array.isArray(data) : !Array.isArray(data.muted))) {
    throw new Error('Alert Settings Unavailable');
  }
  return data;
}

export function AlertSwitch({ label, enabled, onChange }) {
  return <button type="button" aria-pressed={enabled} onClick={() => onChange(!enabled)}>
    {label}<span>{enabled ? 'On' : 'Off'}</span>
  </button>;
}

function DeliveryReport({ rows }) {
  if (!rows.length) return <p>No Alerts In The Last 30 Days.</p>;
  return <>
    <small>Last 30 Updates. Push Acceptance Means A Provider Accepted The Request. Read Counts Come From The In-App Inbox.</small>
    {rows.map(r => <article key={r.at+r.kind+r.audience}>
      <strong>{labels[r.kind] || 'Update'} · {audiences[r.audience] || (r.audience === 'direct' ? 'Individual' : 'Game Update')}</strong>
      <p>{new Date(r.at).toLocaleString()}</p>
      <p>In App {r.created} · Read {r.opened} · Push Accepted {r.accepted}</p>
      <p>Pending {r.pending} · Skipped {r.skipped} · Unconfirmed {r.unconfirmed}</p>
    </article>)}
  </>;
}

export function AlertDialog({ groupId, mode, onClose }) {
  const [value,setValue] = useState(null);
  const [enrolled,setEnrolled] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [load,setLoad] = useState(0);
  const active = useRef(false);
  const player = mode==='player';
  const report = mode==='report';
  useEffect(() => {
    let current = true;
    setValue(null);
    setError('');
    alertControl(groupId,mode).then(data => {
      if (!current) return;
      if (player && !data.zone) data.zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      setValue(data);
    }).catch(() => {if (current) setError('Unable To Load Alerts. Check Your Group Access And Try Again.');});
    if (player) thisDeviceServerEnrolled(supabase).then(status => {
      if (current && !active.current) setEnrolled(status);
    });
    return () => {current = false;};
  },[groupId,mode,load,player]);

  async function act(enroll) {
    if (active.current || !value) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      if (enroll) {
        const result = await enablePush();
        if (!result.ok) {
          setError(result.error || 'This Device Could Not Be Enrolled.');
          return;
        }
        setEnrolled(true);
      } else {
        await alertControl(groupId,mode,value);
        toast.success('Alert Settings Saved');
        onClose();
      }
    } catch {
      setError(enroll ? 'Device Enrollment Unconfirmed.' : 'Save Unconfirmed. Check Your Times And Try Again.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  const quiet = Boolean(value?.start || value?.end);
  const invalid = quiet && (!value.start || !value.end || value.start === value.end);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return <CasinoActionDialog open title={report ? 'Delivery Report' : player ? 'My Game Alerts' : 'Automatic Alerts'}
    eyebrow="Home Game" busy={busy} confirmDisabled={!report && (!value || invalid)}
    confirmLabel={report ? 'Refresh' : 'Save Settings'} cancelLabel="Back"
    onClose={onClose} onConfirm={() => report ? setLoad(x => x+1) : act(false)}>
    <fieldset className={styles.panel} disabled={busy}>
      {!value && !error && <p role="status">Loading Alerts...</p>}
      {!value && error && <button type="button" onClick={() => setLoad(x => x+1)}>Try Again</button>}
      {value && report && <DeliveryReport rows={value} />}
      {value && !report && <>
        {player ? <>
          {enrolled ? <p>Push Enabled On This Device</p> :
            <button type="button" onClick={() => act(true)}>Enable Device Push</button>}
          <small>Device Enrollment Applies To Your Account. Group And Account Preferences Both Apply.</small>
          <label>Push Frequency
            <select value={value.frequency} onChange={e => setValue({...value,frequency:e.target.value})}>
              <option value="all">All Selected Alerts</option>
              <option value="essential">Essential Only</option>
              <option value="off">In App Only</option>
            </select>
          </label>
          {value.frequency==='essential' && <small>Includes Cancellations, Schedule Changes, Reservations, Offers, Late Arrivals And Two-Hour Reminders.</small>}
          <AlertSwitch label="Quiet Hours" enabled={quiet}
            onChange={enabled => setValue({...value,start:enabled?'22:00':null,end:enabled?'07:00':null})} />
          {quiet && <>
            <small>In App Only During Quiet Hours · {value.zone}</small>
            {value.zone!==localZone && <button type="button" onClick={() => setValue({...value,zone:localZone})}>Use {localZone}</button>}
            <label>Start<input type="time" value={value.start || ''} onChange={e => setValue({...value,start:e.target.value})} /></label>
            <label>End<input type="time" value={value.end || ''} onChange={e => setValue({...value,end:e.target.value})} /></label>
            {invalid && <p role="alert">Choose Different Start And End Times.</p>}
          </>}
          <small>Turn Off An Alert To Stop It In This Group, Including In Your Inbox.</small>
        </> : <small>Choose Automatic Updates For This Group. Players Can Mute Any Update. Room Streams Require Player Opt-In.</small>}
        {Object.entries(labels).filter(([k]) => player || k!=='announcement').map(([k,label]) =>
          <AlertSwitch key={k} label={label} enabled={!value.muted.includes(k)} onChange={enabled =>
            setValue({...value,muted:enabled ? value.muted.filter(v => v!==k) : [...value.muted,k]})} />)}
      </>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </CasinoActionDialog>;
}

export default function HomeAlertPreferences({ groupId }) {
  const [open,setOpen] = useState(false);
  return <>
    <button type="button" className={styles.action} onClick={() => setOpen(true)}>My Game Alerts</button>
    {open && createPortal(<AlertDialog key={groupId} groupId={groupId} mode="player" onClose={() => setOpen(false)} />,document.body)}
  </>;
}
