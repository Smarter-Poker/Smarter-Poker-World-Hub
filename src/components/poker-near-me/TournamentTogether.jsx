/**
 * "I'm Going" and Share for one dated tournament. One read serves every card on
 * the page; a card says which friends are going, and never how many strangers.
 */
import { useEffect, useState } from 'react';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { friendsGoingLine, tournamentPagePath, tournamentShareText } from '../../lib/poker-near-me/tournamentPage.mjs';

const API = '/api/poker/tournament-going';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const BATCH = 60;

let store = { account: null, going: new Set(), friends: {}, asked: new Set() };
let waiting = new Set();
let timer = null;
const watchers = new Set();
const announce = () => watchers.forEach((update) => update((n) => n + 1));

async function request(url, options = {}) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Please Sign In Again.');
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.success) throw new Error(answer?.error || 'Not Saved. Please Try Again.');
  return answer;
}

function ask(account, id) {
  if (store.account !== account) { store = { account, going: new Set(), friends: {}, asked: new Set() }; waiting = new Set(); }
  if (store.asked.has(id)) return;
  store.asked.add(id);
  waiting.add(id);
  clearTimeout(timer);
  timer = setTimeout(() => {
    const ids = [...waiting];
    const owner = store;
    waiting = new Set();
    for (let i = 0; i < ids.length; i += BATCH) {
      const part = ids.slice(i, i + BATCH);
      request(`${API}?tournaments=${part.join(',')}`).then((answer) => {
        answer.going.forEach((one) => owner.going.add(one));
        Object.assign(owner.friends, answer.friends);
        announce();
      }).catch(() => { part.forEach((one) => owner.asked.delete(one)); });
    }
  }, 60);
}

export function GoingButton({ tournament, className, style }) {
  const [account, setAccount] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [, redraw] = useState(0);
  const id = String(tournament?.id || '').toLowerCase();
  const listed = UUID.test(id);

  useEffect(() => {
    watchers.add(redraw);
    const user = getAuthUserId() || null;
    setAccount(user);
    if (user && listed) ask(user, id);
    return () => { watchers.delete(redraw); };
  }, [id, listed]);

  if (!listed || account === undefined) return null;
  if (!account) {
    return (
      <a className={className} style={style} data-testid="tournament-going"
        href={`/auth/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`}>
        Sign In To Say You Are Going
      </a>
    );
  }
  const mine = store.account === account;
  const on = mine && store.going.has(id);
  const line = friendsGoingLine(mine ? store.friends[id] : []);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const answer = await request(API, { method: 'POST', body: JSON.stringify({ tournament: id, going: !on }) });
      if (answer.going) { store.going.add(id); setNote('Your Friends Can See You Are Going.'); } else store.going.delete(id);
      announce();
    } catch (error) { setNote(error.message); } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" className={className} style={{ cursor: 'pointer', ...style }} data-testid="tournament-going"
        aria-pressed={on} disabled={busy} onClick={toggle}>{on ? 'Going' : 'I\u2019m Going'}</button>
      {(line || note) && <span role="status" style={{ flexBasis: '100%', fontSize: '13px', color: '#cfe6fa' }}>{[line, note].filter(Boolean).join('. ')}</span>}
    </>
  );
}

/** The phone's own share sheet; where there is none, the link is copied. */
export function ShareTournamentButton({ tournament, className, style, testId = 'tournament-share' }) {
  const [said, setSaid] = useState('');
  const path = tournamentPagePath(tournament?.id);
  if (!path) return null;
  const share = async () => {
    const url = window.location.origin + path;
    const text = tournamentShareText(tournament);
    try {
      if (typeof navigator.share === 'function') { await navigator.share({ title: text, text, url }); return; }
      await navigator.clipboard.writeText(url);
      setSaid('Link Copied');
    } catch (error) {
      if (error?.name === 'AbortError') return;
      setSaid('Link Not Copied');
    }
    setTimeout(() => setSaid(''), 2500);
  };
  return <button type="button" className={className} style={{ cursor: 'pointer', ...style }} data-testid={testId} aria-live="polite" onClick={share}>{said || 'Share'}</button>;
}
