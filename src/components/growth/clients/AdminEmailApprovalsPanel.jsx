/**
 * Email Approvals: the exact email, who would get it, and the owner's yes or no.
 * Nothing leaves without the yes. A list that could not be read says so; it is
 * never shown as empty.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildAdminMfaHref } from '../../../lib/admin/adminClientFetch';
import styles from './AdminEmailApprovalsPanel.module.css';

const API = '/api/admin/growth-leads';
const KINDS = [['room', 'Poker Rooms'], ['host', 'Home Games'], ['league', 'Poker Leagues'], [null, 'No Email Written For These']];
const STATES = [['waiting', 'Waiting For You'], ['approved', 'Approved, Not Sent Yet'], ['sent', 'Sent'], ['replied', 'Replied'], ['bounced', 'Bounced'], ['rejected', 'Rejected']];
const PAUSED = { complaint: 'Sending Is Stopped: Somebody Marked An Email As Spam.', bounces: 'Sending Is Stopped: Too Many Emails Bounced.', unreadable: 'Sending Is Stopped: The Record Of Sent Emails Could Not Be Read.' };
const fill = (words, row) => String(words || '').replaceAll('{{room}}', row?.room || 'The Room').replaceAll('{{link}}', '[Private Link To Their Listing]');
const moment = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
const people = (n) => `${n} ${n === 1 ? 'Business' : 'Businesses'}`;

export default function AdminEmailApprovalsPanel({ request }) {
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState(null);
  const [notice, setNotice] = useState(null);
  const [kind, setKind] = useState('room');
  const [state, setState] = useState('waiting');
  const [drafts, setDrafts] = useState({});
  const [picked, setPicked] = useState(() => new Set());
  const [shown, setShown] = useState(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { response, redirected } = await request(`${API}?view=letters`);
      if (redirected || !response) return;
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.letters)) throw new Error(body.error);
      setData(body); setProblem(null);
    } catch { setProblem('The Emails Could Not Be Read. This Does Not Mean There Are None.'); }
  }, [request]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => (data?.letters || []).filter((r) => r.kind === kind && r.state === state), [data, kind, state]);
  const words = drafts[kind] || data?.templates?.[kind] || { subject: '', text: '' };
  const example = rows.find((r) => r.id === shown) || rows.find((r) => picked.has(r.id)) || rows[0];
  const letter = state === 'waiting' || state === 'rejected' ? words : example?.letter;
  const chosen = rows.filter((r) => picked.has(r.id));
  const safe = rows.filter((r) => !r.otherDesk).slice(0, 100); // A doubtful mailbox is chosen one at a time.
  const edit = (patch) => { setDrafts((d) => ({ ...d, [kind]: { ...words, ...patch } })); setAsking(false); };
  const show = (nextKind, nextState) => { setKind(nextKind); setState(nextState); setPicked(new Set()); setShown(null); setAsking(false); };
  const toggle = (id) => { setAsking(false); setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; }); };

  const decide = async (decision) => {
    setBusy(true); setNotice(null);
    try {
      const { response, redirected } = await request(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decide_letters', decision, ids: chosen.map((r) => r.id), ...words }) });
      if (redirected || !response) return;
      const body = await response.json().catch(() => ({}));
      if (response.status === 403 && body.requiresMfa) {
        setNotice({ bad: true, text: body.requiresEnrollment ? 'Turn On Two-Step Sign-In First. It Protects Emails Sent In Your Name.' : 'Confirm Your Two-Step Code First.', href: buildAdminMfaHref(Boolean(body.requiresEnrollment), '/admin/growth-leads?tab=emails') });
        return;
      }
      if (!response.ok) throw new Error(body.error);
      const skipped = body.refused?.length ? ` Not Changed: ${body.refused.join(', ')}.` : '';
      setNotice({ text: `${decision === 'approve' ? 'Approved' : 'Rejected'}: ${people(body.done.length)}.${skipped}` });
      setPicked(new Set());
      await load();
    } catch (error) { setNotice({ bad: true, text: error?.message || 'Your Answer Was Not Saved. Please Try Again.' }); }
    finally { setBusy(false); setAsking(false); }
  };

  if (!data) return <section className={styles.panel} aria-label="Email Approvals"><h2>Email Approvals</h2>{problem ? <p role="alert" className={styles.bad}>{problem} <button type="button" onClick={load}>Try Again</button></p> : <p role="status">Loading Emails</p>}</section>;
  const count = (k, s) => data.letters.filter((r) => r.kind === k && r.state === s).length;
  const { sending } = data;
  return (
    <section className={styles.panel} aria-label="Email Approvals" data-testid="email-approvals">
      <h2>Email Approvals</h2>
      <p>No Email Goes To A Business Until You Approve It Here. Each One Is Sent Once, With No Follow-Up.</p>
      <p className={sending.paused ? styles.bad : styles.good} role="status">
        {PAUSED[sending.paused] || `Sending Is On: ${sending.sent} Sent In The Last 24 Hours, Up To ${sending.cap} A Day, Between 9 AM And 8 PM Their Time.`}
      </p>
      {problem && <p role="alert" className={styles.bad}>{problem}</p>}
      {notice && <p role={notice.bad ? 'alert' : 'status'} className={notice.bad ? styles.bad : styles.good}>{notice.text}{notice.href && <> <a href={notice.href}>Continue</a></>}</p>}

      <div className={styles.tabs} role="group" aria-label="Which Email">
        {KINDS.filter(([k]) => k || data.letters.some((r) => !r.kind)).map(([k, label]) => (
          <button key={label} type="button" aria-pressed={kind === k} onClick={() => show(k, 'waiting')}>{label} <b>{count(k, 'waiting')}</b></button>
        ))}
      </div>
      <div className={styles.tabs} role="group" aria-label="Which State">
        {STATES.filter(([s]) => s === 'waiting' || count(kind, s)).map(([s, label]) => (
          <button key={s} type="button" aria-pressed={state === s} onClick={() => show(kind, s)}>{label} <b>{count(kind, s)}</b></button>
        ))}
      </div>

      {kind && letter && (
        <div className={styles.letter}>
          <article aria-label="The Email">
            <h3>{example ? `The Email ${example.room} Gets` : 'The Email'}</h3>
            <p className={styles.subject}><span>Subject</span> {fill(letter.subject, example)}</p>
            <div className={styles.words}>{fill(letter.text, example)}</div>
            <p className={styles.small}>Below Your Name It Also Carries Our Mailing Address And An Unsubscribe Link.</p>
          </article>
          {(state === 'waiting' || state === 'rejected') && (
            <details>
              <summary>Change The Words</summary>
              <label>Subject<input value={words.subject} maxLength={150} onChange={(e) => edit({ subject: e.target.value })} /></label>
              <label>Email<textarea rows={14} value={words.text} maxLength={4000} onChange={(e) => edit({ text: e.target.value })} /></label>
              <p className={styles.small}>{'{{room}}'} Becomes The Business Name.{kind === 'room' && <> {'{{link}}'} Becomes Its Own Private Link And Must Stay In.</>}</p>
              {drafts[kind] && <button type="button" onClick={() => { setDrafts((d) => ({ ...d, [kind]: undefined })); setAsking(false); }}>Put Back The Original Words</button>}
            </details>
          )}
        </div>
      )}

      {rows.length === 0 ? <p>Nothing Here Right Now.</p> : (
        <>
          {(state === 'waiting' || state === 'rejected') && kind && (
            <div className={styles.actions}>
              <button type="button" onClick={() => { setAsking(false); setPicked(chosen.length ? new Set() : new Set(safe.map((r) => r.id))); }}>{chosen.length ? 'Choose None' : `Choose All ${safe.length}`}</button>
              {asking
                ? <button type="button" className={styles.yes} disabled={busy} onClick={() => decide('approve')}>{busy ? 'Saving' : `Yes, Send This To ${people(chosen.length)}`}</button>
                : <button type="button" className={styles.yes} disabled={busy || !chosen.length} onClick={() => setAsking(true)}>Approve {chosen.length || ''}</button>}
              {state === 'waiting' && <button type="button" disabled={busy || !chosen.length} onClick={() => decide('reject')}>Reject {chosen.length || ''}</button>}
            </div>
          )}
          <ul className={styles.rows}>
            {rows.map((r) => (
              <li key={r.id} data-shown={example?.id === r.id || undefined}>
                {(state === 'waiting' || state === 'rejected') && kind && <label className={styles.pick}><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Choose ${r.room}`} /></label>}
                <div>
                  <p><b>{r.room}</b> {r.place && <span>{r.place}</span>}</p>
                  <p className={styles.address}>{r.email}</p>
                  {r.otherDesk && <p className={styles.warn}>This Mailbox May Belong To Another Department.</p>}
                  {r.checked && <p className={styles.small}>{r.checked.note}</p>}
                  {r.sentAt && <p className={styles.small}>Sent {moment(r.sentAt)} Central</p>}
                  <p className={styles.links}>
                    {/^https?:\/\//.test(r.foundOn || '') && <a href={r.foundOn} target="_blank" rel="noopener noreferrer">Where We Found It</a>}
                    {r.venueId && <a href={`/hub/venues/${r.venueId}`} target="_blank" rel="noopener noreferrer">Our Listing</a>}
                    {kind && <button type="button" onClick={() => setShown(r.id)}>Read This One</button>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
