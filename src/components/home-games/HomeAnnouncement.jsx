import { useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { getAccessToken } from '../../lib/authUtils';
import CasinoActionDialog from '../poker-near-me/CasinoActionDialog';
import { sendAnnouncement } from './sendAnnouncement.mjs';

export default function HomeAnnouncement({ groupId, onClose }) {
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
      toast.success(`In-app notifications created for ${receipt.members_notified} members and ${receipt.followers_notified} followers.${push ? ' Push requested where enabled.' : ''}`);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <CasinoActionDialog
      open
      eyebrow="Group Communications"
      title="Broadcast Announcement"
      message="Only players who allow announcements receive updates. Keep private directions and gate codes out of broadcasts."
      confirmLabel="Send Announcement"
      busy={busy}
      confirmDisabled={!message.trim()}
      onConfirm={send}
      onClose={() => { if (!sending.current) onClose(); }}
    >
      <fieldset disabled={busy} className="min-w-0 grid gap-3">
        <label>Audience
          <select className="w-full min-h-11" value={audience} onChange={e => setAudience(e.target.value)}>
            <option value="members">Approved Members</option>
            <option value="followers">Followers</option>
            <option value="both">Members And Followers</option>
          </select>
        </label>
        <label>Announcement
          <textarea className="w-full" value={message} onChange={e => setMessage(e.target.value)}
            maxLength={2000} placeholder="Share a game update..." />
        </label>
        <div className="text-right text-xs text-[#9FB3C8]">{message.length} / 2000</div>
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" checked={push} onChange={e => setPush(e.target.checked)} />
          Also request push notifications on enabled devices
        </label>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </CasinoActionDialog>
  );
}
