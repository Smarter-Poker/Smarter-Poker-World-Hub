import { useEffect, useRef, useState } from 'react';
import { toast } from '../../stores/toastStore';
import { getAccessToken } from '../../lib/authUtils';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import { supabase } from '../../lib/supabase';
import { AlertDialog, AlertSwitch, alertControl, audiences } from './HomeAlertPreferences';
import styles from './HomeAlertPreferences.module.css';
import { Invitations } from './HomeMatchControls';
import { smartCall } from './HomeSmartFill';
import { composeText, personalText, sendAnnouncement } from './sendAnnouncement.mjs';

export default function HomeAnnouncement({ groupId, onClose, initialMessage='', initialGameId='', initialAudience='members' }) {
  const [texting, setTexting] = useState(false);
  const [audience, setAudience] = useState(initialAudience);
  const [limit,setLimit]=useState('8');
  const [preview,setPreview]=useState(null);
  const smart=audience==='smart'||audience==='return';
  const [tag,setTag]=useState('');
  const [message, setMessage] = useState(initialMessage);
  const [push, setPush] = useState(true);
  const [mode,setMode] = useState('');
  const [events,setEvents] = useState(null);
  const [gameId,setGameId] = useState(initialGameId);
  const [tableId,setTableId] = useState('');
  const [load,setLoad] = useState(0);
  const targeted = !['members','followers','both'].includes(audience);
  const game = events?.find(event => event.id===gameId);
  const tableRequired = audience==='table';
  const draft={audience,game:gameId,push,message:message.trim(),limit:Number(limit)};
  const draftId=JSON.stringify([groupId,draft]);
  const review=smart && preview?.draftId===draftId ? preview : null;
  const ready = (!smart || (Number.isInteger(draft.limit) && draft.limit>=1 && draft.limit<=50)) &&
    (!targeted || (game && (audience!=='tag' || tag.trim()) && (!tableRequired || game.openTables.some(t => t.id===tableId))));
  useEffect(() => {
    if (!targeted) return;
    let current = true;
    setEvents(null);
    alertControl(groupId,'events').then(rows => {
      if (current) setEvents(rows);
    }).catch(() => {
      if (current) {setEvents([]); setError('Could Not Load Games. Check Your Access.');}
    });
    return () => {current=false;};
  },[targeted,groupId,load]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const attempt = useRef({});

  async function send() {
    if (!ready || !message.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      if (smart && !review?.players.length) {
        const list=await smartCall(groupId,'preview',draft);
        if (!Array.isArray(list.players) || !list.revision) throw new Error('Could Not Verify The Audience.');
        setPreview({...list,draftId});
        return;
      }
      const token = await getAccessToken();
      const receipt = await sendAnnouncement({ groupId, token, audience, push, message, gameId, tableId, tag, limit:draft.limit, revision:review?.revision, client:supabase }, attempt.current);
      if (!receipt.total) {
        attempt.current={}; // Confirmed empty. A later send should resolve the audience again.
        setError(audience==='standby' ? 'No Eligible Standby Players Or Open Seats. Check The Waitlist And Player Availability.' : 'No Eligible Recipients. Check The Audience And Player Preferences.');
        return;
      }
      toast.success(`In-App Notifications Created For ${receipt.members_notified} Members And ${receipt.followers_notified} Followers.${push ? ' Push Requested Where Enabled.' : ''}`);
      onClose();
    } catch (err) {
      if (err.code==='STALE_PREVIEW') setPreview(null);
      setError(err.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (mode) return <AlertDialog key={mode} mode={mode} groupId={groupId} onClose={() => setMode('')} />;
  if (texting) return <PersonalTextDialog groupId={groupId} initial={message} onClose={onClose} onBack={() => setTexting(false)} />;

  return (
    <CasinoActionDialog
      open
      eyebrow="Group Communications"
      title="Broadcast Announcement"
      message="Only Players Who Allow Announcements Receive Updates. Keep Private Directions And Gate Codes Out Of Broadcasts."
      confirmLabel={smart ? review?.players.length ? 'Confirm And Send' : 'Preview Players' : 'Send Announcement'}
      busy={busy}
      confirmDisabled={!message.trim() || !ready}
      onConfirm={send}
      onClose={() => { if (!sending.current) onClose(); }}
    >
      <fieldset disabled={busy} className={styles.panel}>
        <label>Audience
          <select value={audience} onChange={e => {setAudience(e.target.value);setPreview(null);setError('');setTableId('');}}>
            {Object.entries(audiences).map(([id,label]) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
        <button type="button" onClick={()=>{
          setAudience('smart'); setPreview(null);setError('');
          setMessage(current=>current || 'Seats Are Available. Open The Lineup To RSVP And Choose A Seat.');
        }}>Fill The Table</button>
        {smart && <>
          {audience==='return' && <small>Only Matched Players Who Checked In At The Last Completed Game.</small>}
          <small>Standby Players First, Then Opted-In Regulars. We Check Open Seats, The Waitlist, Availability And Game Preferences. Recent Seat Invitations Are Excluded For 12 Hours.</small>
          <label>Maximum Invitations
            <input type="number" min="1" max="50" value={limit} onChange={e=>setLimit(e.target.value)}/>
          </label>
        </>}
        {audience==='standby' && <small>Only Players On Standby For This Date With No Seat And A Maybe Or No Response. Waiting Players Get Priority.</small>}
        {audience==='tag' && <label>Host Tag<input value={tag} maxLength={40} onChange={e=>setTag(e.target.value)}/></label>}
        {targeted && (!events ? <p role="status">Loading Games...</p> : !events.length ?
          <button type="button" onClick={() => {setError('');setLoad(n => n+1);}}>No Games Found. Refresh</button> : <>
          <label>Game
            <select value={gameId} onChange={e => {setGameId(e.target.value);setTableId('');}}>
              <option value="">Choose A Game</option>
              {events.map(g => <option key={g.id} value={g.id}>{g.title || 'Game'} · {g.date} {g.time?.slice(0,5)}</option>)}
            </select>
          </label>
          {tableRequired && game && <label>Table
            <select value={tableId} onChange={e => setTableId(e.target.value)}>
              <option value="">{game.openTables.length ? 'Choose A Table' : 'No Open Tables'}</option>
              {game.openTables.map(t => <option key={t.id} value={t.id}>Table {t.number}</option>)}
            </select>
          </label>}
        </>)}
        {smart && game && <Invitations key={gameId} groupId={groupId} game={gameId} review={review}/>}
        <label>Announcement
          <textarea className="w-full" value={message} onChange={e => setMessage(e.target.value)}
            maxLength={2000} placeholder="Share A Game Update..." />
        </label>
        <div className="text-right text-xs text-[#9FB3C8]">{message.length} / 2000</div>
        <AlertSwitch label="Push On Enabled Devices" enabled={push} onChange={setPush} />
        {review && <article className={styles.panel} aria-live="polite">
          <strong>{review.players.length} Selected Of {review.eligible} Matches</strong>
          <p>{review.game} · {review.format || 'Cash'} · {review.stakes || 'No Stakes Listed'}</p>
          {review.players.length ? <>
            <div className={styles.preview}>
              {review.players.map((p,i)=><p key={i}>{p.name} · {p.suffix} · {p.standby?'Standby':'Regular'}{p.visits?' · '+p.visits+' Prior Check-Ins On This Weekday':''}</p>)}
            </div>
            <small>{review.devices} With Push Enabled And An Active Device. Account Limits Still Apply. Everyone Listed Gets An In-App Invitation.</small>
            <button type="button" onClick={()=>setPreview(null)}>Edit Or Refresh Preview</button>
          </> : <small>No Matches. Check Open Seats, The Waitlist And Planning Opt-Ins.</small>}
        </article>}
        <button type="button" onClick={() => setMode('host')}>Automatic Alerts</button>
        <button type="button" onClick={() => setMode('report')}>Delivery Report</button>
        <button type="button" onClick={() => setMode('player')}>My Game Alerts</button>
        <button type="button" onClick={() => setTexting(true)}>Text One Player (SMS)</button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </CasinoActionDialog>
  );
}

function PersonalTextDialog({ groupId, initial, onBack, onClose }) {
  const [members, setMembers] = useState(null);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState(initial);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const active = useRef(false);
  const opening = useRef(false);

  useEffect(() => {
    let current = true;
    active.current = true;
    personalText(supabase, groupId, 'roster').then(rows => {
      if (!Array.isArray(rows)) throw new Error();
      if (current) setMembers(rows);
    }).catch(() => {
      if (current) {
        setMembers([]);
        setNotice('Only The Game Owner Can Text Players. If You Are The Owner, Try Again.');
      }
    });
    return () => { current = false; active.current = false; };
  }, [groupId, attempt]);

  async function openMessages() {
    if (opening.current || !selected || !draft.trim()) return;
    opening.current = true;
    setBusy(true);
    try {
      const uri = await composeText(supabase, groupId, selected, draft, /Android/i.test(navigator.userAgent));
      if (!active.current) return;
      window.location.assign(uri);
      setNotice('Review And Send In Messages. If Nothing Opens, Try On A Phone With A Messaging App.');
    } catch {
      setSelected('');
      setMembers([]);
      setNotice('Could Not Open Messages. Refresh Players To Check Permission Again.');
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }

  return (
    <CasinoActionDialog open eyebrow="Personal Text" title="Text One Player"
      message="Use Your Own Messaging App And Number. Copy The Draft First On iPhone. Review And Send It Yourself."
      onClose={onClose} busy={busy} confirmLabel="Open Messages" onConfirm={openMessages}
      confirmDisabled={!selected || !draft.trim()}>
      <fieldset disabled={busy} className="min-w-0 grid gap-3">
        {!members ? <p role="status">Checking Permissions...</p> : members.length ? <>
          <label>Player
            <select className="w-full min-h-11" value={selected} onChange={e => {setSelected(e.target.value); setNotice('');}}>
              <option value="">Choose A Player</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(-6)}</option>)}
            </select>
          </label>
          <label>Message
            <textarea className="w-full" value={draft} maxLength={2000}
              onChange={e => {setDraft(e.target.value); setNotice('');}} />
          </label>
          <button type="button" className="min-h-11 text-sky-200" disabled={!draft.trim()} onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft.trim());
              setNotice('Message Copied. Paste In Messages If Needed.');
            } catch { setNotice('Select And Copy The Message Manually.'); }
          }}>Copy Message</button>
        </> : <>
          {!notice && <p>No Eligible Players. Approved Players Can Allow Texts In Host Text Settings On The Game Page.</p>}
          <button type="button" className="min-h-11 text-sky-200" onClick={() => {
            setMembers(null); setNotice(''); setAttempt(n => n + 1);
          }}>Refresh Players</button>
        </>}
        {notice && <p role="status">{notice}</p>}
        <button type="button" className="min-h-11 text-sky-200" onClick={onBack}>Back To Broadcast</button>
      </fieldset>
    </CasinoActionDialog>
  );
}
