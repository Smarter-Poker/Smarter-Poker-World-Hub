/**
 * Player Notes on a venue page (2026-12-01).
 *
 * Short recent-visit notes from signed-in players, newest first, from
 * /api/poker/venue-notes. The API never returns a user id and names only the
 * viewer and the viewer's accepted friends; everyone else reads "Player".
 * Signed-out visitors can read notes; adding one asks them to sign in.
 */
import { useCallback, useEffect, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import { describeRefusal } from '../../lib/refusedRequest.mjs';
import { NOTE_MAX } from '../../lib/poker-near-me/venuePlayerNotes.mjs';
import { lastCheckedCopy, formatLastChecked } from '../../lib/poker-near-me/venueLastChecked.mjs';
import styles from './VenueCommunity.module.css';

function authHeaders(extra) {
  const headers = Object.assign({}, extra || {});
  const token = getAccessToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  return headers;
}

export default function VenuePlayerNotes({ venueId, timeZone, onSignIn }) {
  const [notes, setNotes] = useState([]);
  const [signedIn, setSignedIn] = useState(false);
  const [loadState, setLoadState] = useState('loading');
  const [checkedAt, setCheckedAt] = useState(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async function () {
    try {
      const res = await fetch('/api/poker/venue-notes?venue_id=' + encodeURIComponent(String(venueId)), { headers: authHeaders(), cache: 'no-store' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error('unavailable');
      setNotes(Array.isArray(json.notes) ? json.notes : []);
      setSignedIn(Boolean(json.signed_in));
      setCheckedAt(new Date().toISOString());
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, [venueId]);

  useEffect(function () { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/poker/venue-notes', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ venue_id: String(venueId), body: draft }),
      });
      const json = await res.json().catch(function () { return {}; });
      if (res.ok && json.success) { setDraft(''); await load(); }
      // The draft is kept; the wait is the one the server named (hourly cap or burst).
      else if (res.status === 429) setError(describeRefusal(res, json, { lead: 'You Have Added Several Notes.' }).message);
      else setError(json.error || 'Note Could Not Be Saved.');
    } catch {
      setError('Note Could Not Be Saved. Check Your Connection.');
    }
    setSending(false);
  }

  async function remove(id) {
    try {
      const res = await fetch('/api/poker/venue-notes?id=' + encodeURIComponent(id), { method: 'DELETE', headers: authHeaders() });
      if (res.ok) await load();
    } catch { /* the note stays listed; the next load shows the truth */ }
  }

  return (
    <section id="player-notes-section" className={styles.notesSection} aria-labelledby="player-notes-title" data-venue-player-notes="true">
      <div className={styles.notesHead}>
        <h2 id="player-notes-title" className="section-title">Player Notes</h2>
        {checkedAt && <p className={styles.lastChecked}><time dateTime={checkedAt}>{lastCheckedCopy(checkedAt, { timeZone })}</time></p>}
      </div>
      <p className={styles.notesLead}>Recent Visits From Signed-In Players. Notes Older Than 30 Days Drop Off.</p>
      {loadState === 'error' && <p className={styles.muted}>Notes Are Unavailable Right Now.</p>}
      {loadState === 'ready' && notes.length === 0 && <p className={styles.muted}>No Recent Notes Yet.</p>}
      {notes.length > 0 && (
        <ul className={styles.notesList}>
          {notes.map(function (note) {
            return (
              <li key={note.id} className={styles.note}>
                <p className={styles.noteBody}>{note.body}</p>
                <p className={styles.noteMeta}>
                  <span>{note.author}</span>
                  <time dateTime={note.created_at}>{formatLastChecked(note.created_at, { timeZone })}</time>
                  {note.is_yours && <button type="button" className={styles.linkBtn} onClick={function () { remove(note.id); }}>Remove</button>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {signedIn ? (
        <form className={styles.noteForm} onSubmit={submit}>
          <label className="sr-only" htmlFor="venue-note-input">Add A Note</label>
          <textarea
            id="venue-note-input"
            className={styles.textarea}
            rows={2}
            maxLength={NOTE_MAX}
            value={draft}
            placeholder="Example: 1/3 Running 4 Tables Friday Night"
            onChange={function (e) { setDraft(e.target.value); }}
          />
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button type="submit" className={styles.primaryBtn} disabled={sending || draft.trim().length < 3}>
            {sending ? 'Saving...' : 'Add Note'}
          </button>
        </form>
      ) : (
        loadState === 'ready' && (
          <button type="button" className={styles.secondaryBtn} onClick={onSignIn}>Sign In To Add A Note</button>
        )
      )}
    </section>
  );
}
