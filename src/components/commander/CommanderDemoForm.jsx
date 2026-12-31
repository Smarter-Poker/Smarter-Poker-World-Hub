/**
 * Ask For A Demo: the one form a room owner fills in. It checks with the same
 * rules the API uses, and says "saved" only when the API said so. A personal
 * preview passes the room it was made for, so nobody types it again.
 */
import { useEffect, useRef, useState } from 'react';
import {
  DEMO_FORM_ID, DEMO_LIMITS, DEMO_PAGE_PATH, DEMO_SOURCE_STORAGE_KEY, readDemoRequest,
} from '../../lib/growth/commanderDemoRequest.mjs';
import styles from './CommanderDemo.module.css';

const EMPTY = { roomName: '', name: '', email: '', phone: '', tables: '', message: '' };
const WAIT_MS = 25_000;

function pageTheyCameFrom() {
  try {
    const kept = window.sessionStorage.getItem(DEMO_SOURCE_STORAGE_KEY);
    if (kept) return kept;
  } catch { /* fall through to the referrer */ }
  try {
    const from = new URL(document.referrer);
    if (from.origin === window.location.origin) return from.pathname;
  } catch { /* no referrer */ }
  return DEMO_PAGE_PATH;
}

export default function CommanderDemoForm({ preview = null }) {
  const openedAt = useRef(0);
  const form = useRef(null);
  const panel = useRef(null);
  const [draft, setDraft] = useState(() => ({
    ...EMPTY,
    roomName: preview?.name || '',
    tables: preview?.tablesKnown ? String(preview.pokerTables) : '',
  }));
  const [trap, setTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [saved, setSaved] = useState(null);

  useEffect(() => { openedAt.current = Date.now(); }, []);
  // The form is much taller than the answer, so bring the answer into view.
  useEffect(() => { if (saved) panel.current?.scrollIntoView({ block: 'start' }); }, [saved]);

  const set = (key) => (event) => setDraft((d) => ({ ...d, [key]: event.target.value }));
  const refuse = (text, field = null) => {
    setProblem({ text, field });
    if (field) form.current?.elements?.namedItem(field)?.focus();
  };

  async function send(event) {
    event.preventDefault();
    if (busy) return;
    const checked = readDemoRequest(draft);
    if (checked.error) { refuse(checked.error, checked.field); return; }
    setBusy(true);
    setProblem(null);
    let answered = false;
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(WAIT_MS),
        body: JSON.stringify({
          action: 'request_commander_demo',
          ...draft,
          city: preview?.city || undefined,
          state: preview?.state || undefined,
          outreachToken: preview?.outreachToken || new URLSearchParams(window.location.search).get('outreach') || undefined,
          source: pageTheyCameFrom(),
          website_url: trap,
          elapsedMs: Date.now() - openedAt.current,
        }),
      });
      answered = true;
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) { refuse('That Is Several Tries In A Row. Please Wait A Few Minutes, Or Email support@smarter.poker.'); return; }
      if (!res.ok || data.demoRequested !== true) {
        const hint = data.suggestion ? ` Did You Mean ${data.suggestion}?` : '';
        refuse(`${data.error || 'Your Request Was Not Saved. Please Try Again, Or Email support@smarter.poker.'}${hint}`, data.field);
        return;
      }
      setSaved({ again: data.alreadyAsked === true, contact: draft.phone.trim() || draft.email.trim() });
    } catch {
      refuse(answered
        ? 'Your Request Was Not Saved. Please Try Again, Or Email support@smarter.poker.'
        : 'We Could Not Confirm Your Request Was Saved. Check Your Connection And Send It Again. Sending Twice Is Fine.');
    } finally {
      setBusy(false);
    }
  }

  const field = (key, label, { optional, ...input } = {}) => (
    <label className={styles.field}>
      <span>{label}{optional && <em> (Optional)</em>}</span>
      <input name={key} value={draft[key]} onChange={set(key)} aria-invalid={problem?.field === key || undefined} {...input} />
    </label>
  );

  return (
    <section ref={panel} id={DEMO_FORM_ID} className={styles.panel} aria-labelledby="ask-for-a-demo-title" data-testid="commander-demo-form">
      <h2 id="ask-for-a-demo-title">Ask For A Demo</h2>
      {saved ? (
        <div role="status">
          <p className={styles.message}>
            {saved.again ? 'We Already Had Your Request, And It Is Now Updated.' : 'Your Request Is Saved.'}
            {` We Will Contact You At ${saved.contact}.`}
          </p>
          <div className={styles.actions}>
            <a href="https://commander.smarter.poker/commander/demo" className={styles.primary}>Look Around The Sample Room</a>
          </div>
        </div>
      ) : (
        <>
          <p className={styles.lead}>Tell Us How To Reach You And We Will Walk You Through It. No Account Needed.</p>
          <form ref={form} className={styles.form} onSubmit={send} noValidate>
            <input
              type="text" name="website_url" value={trap} onChange={(e) => setTrap(e.target.value)}
              tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap}
            />
            <div className={styles.pair}>
              {field('roomName', 'Room Or Club Name', { type: 'text', autoComplete: 'organization', maxLength: DEMO_LIMITS.roomName })}
              {field('name', 'Your Name', { type: 'text', autoComplete: 'name', maxLength: DEMO_LIMITS.name })}
            </div>
            <div className={styles.pair}>
              {field('email', 'Email', { type: 'email', autoComplete: 'email', inputMode: 'email', maxLength: 254 })}
              {field('phone', 'Or Phone', { type: 'tel', autoComplete: 'tel', inputMode: 'tel', maxLength: 40 })}
            </div>
            {field('tables', 'How Many Tables', { type: 'text', inputMode: 'numeric', maxLength: 4, optional: true })}
            <label className={styles.field}>
              <span>Anything You Want To See<em> (Optional)</em></span>
              <textarea name="message" value={draft.message} onChange={set('message')} maxLength={DEMO_LIMITS.message} />
            </label>
            <div aria-live="assertive">{problem && <p role="alert" className={styles.problem}>{problem.text}</p>}</div>
            <div className={styles.actions}>
              <button type="submit" className={styles.primary} disabled={busy}>{busy ? 'Sending' : 'Ask For A Demo'}</button>
            </div>
            <p className={styles.note}>One Of Email Or Phone Is Enough. We Use These Details To Reach You About Club Commander.</p>
          </form>
        </>
      )}
    </section>
  );
}
