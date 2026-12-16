import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { getAccessToken } from '../../lib/authUtils';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import { supabase } from '../../lib/supabase';
import { composeText, personalText, sendAnnouncement } from './sendAnnouncement.mjs';

export default function HomeAnnouncement({ groupId, onClose }) {
  const [texting, setTexting] = useState(false);
  const [audience, setAudience] = useState('members');
  const [message, setMessage] = useState('');
  const [push, setPush] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const attempt = useRef({});

  async function send() {
    if (!message.trim() || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const token = await getAccessToken();
      const receipt = await sendAnnouncement({ groupId, token, audience, push, message }, attempt.current);
      toast.success(`In-App Notifications Created For ${receipt.members_notified} Members And ${receipt.followers_notified} Followers.${push ? ' Push Requested Where Enabled.' : ''}`);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (texting) return <PersonalTextDialog groupId={groupId} initial={message} onClose={onClose} onBack={() => setTexting(false)} />;

  return (
    <CasinoActionDialog
      open
      eyebrow="Group Communications"
      title="Broadcast Announcement"
      message="Only Players Who Allow Announcements Receive Updates. Keep Private Directions And Gate Codes Out Of Broadcasts."
      confirmLabel="Send Announcement"
      busy={busy}
      confirmDisabled={!message.trim()}
      onConfirm={send}
      onClose={() => { if (!sending.current) onClose(); }}
    >
      <fieldset disabled={busy} className="min-w-0 grid gap-3">
        <button type="button" className="min-h-11 rounded-lg border border-slate-500 text-sky-200"
          onClick={() => setTexting(true)}>Text One Player (SMS)</button>
        <label>Audience
          <select className="w-full min-h-11" value={audience} onChange={e => setAudience(e.target.value)}>
            <option value="members">Approved Members</option>
            <option value="followers">Followers</option>
            <option value="both">Members And Followers</option>
          </select>
        </label>
        <label>Announcement
          <textarea className="w-full" value={message} onChange={e => setMessage(e.target.value)}
            maxLength={2000} placeholder="Share A Game Update..." />
        </label>
        <div className="text-right text-xs text-[#9FB3C8]">{message.length} / 2000</div>
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" checked={push} onChange={e => setPush(e.target.checked)} />
          Also Request Push Notifications On Enabled Devices
        </label>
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
