/**
 * "I'm Going" and Share for one dated tournament. One read serves every card on
 * the page; a card says which friends are going, and never how many strangers.
 */
import { trackPnmAttribution } from '../../lib/poker-near-me/attribution';
import { useEffect, useState } from 'react';
import { getAuthUserId, getFreshAccessToken } from '../../lib/authUtils';
import { buildBankrollSessionHandoffUrl } from '../../lib/poker-near-me/tournamentIntelligence.mjs';
import { rememberAlerts, suggestAlerts } from '../../lib/poker-near-me/alertPrompt.mjs';
import { openQuickSignup } from '../seo/quickSignup';
import { remindMeToo } from './TournamentValueBadges';
import { askAFriendHref, friendsGoingLine, tournamentPagePath, tournamentShareText } from '../../lib/poker-near-me/tournamentPage.mjs';

const API = '/api/poker/tournament-going';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const BATCH = 60;

const empty = (account) => ({ account, going: new Set(), onlyMe: new Set(), friends: {}, asked: new Set() });
let store = empty(null);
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
  if (store.account !== account) { store = empty(account); waiting = new Set(); }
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
        answer.only_me?.forEach((one) => owner.onlyMe.add(one));
        Object.assign(owner.friends, answer.friends);
        announce();
      }).catch(() => { part.forEach((one) => owner.asked.delete(one)); });
    }
  }, 60);
}

export function GoingButton({ tournament, timeZone, className, style }) {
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
      <button type="button" className={className} style={style} data-testid="tournament-going"
        onClick={() => openQuickSignup({ source: 'tournament_going', title: 'Say You Are Going, Free', redirectPath: window.location.pathname + window.location.search })}>
        {'I\u2019m Going'}
      </button>
    );
  }
  const mine = store.account === account;
  const on = mine && store.going.has(id);
  const onlyMe = on && store.onlyMe.has(id);
  const line = friendsGoingLine(mine ? store.friends[id] : []);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const answer = await request(API, { method: 'POST', body: JSON.stringify({ tournament: id, going: !on }) });
      if (answer.going) {
        trackPnmAttribution('going_set', { surface: 'tournament' });
        store.going.add(id);
        announce();
        const when = await remindMeToo(account, tournament, timeZone);
        setNote(when ? `We Will Remind You ${when}` : null);
      } else { store.going.delete(id); store.onlyMe.delete(id); }
      announce();
    } catch (error) { setNote(error.message); } finally { setBusy(false); }
  };

  const hide = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await request(API, { method: 'POST', body: JSON.stringify({ tournament: id, only_me: !onlyMe }) });
      if (answer.only_me) store.onlyMe.add(id); else store.onlyMe.delete(id);
      announce();
    } catch (error) { setNote(error.message); } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" className={className} style={{ cursor: 'pointer', ...style }} data-testid="tournament-going"
        aria-pressed={on} disabled={busy} onClick={toggle}>{on ? 'Going' : 'I\u2019m Going'}</button>
      {on && <button type="button" className={className} style={{ cursor: 'pointer', ...style }} data-testid="tournament-going-only-me"
        aria-pressed={onlyMe} disabled={busy} onClick={hide}>{onlyMe ? 'Just Me Can See It' : 'Friends Can See It'}</button>}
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

let recentRead = null;

/** "How Did It Go?" for the last tournament the player said they were going to. */
export function HowDidItGo() {
  const [event, setEvent] = useState(null);
  useEffect(() => {
    const account = getAuthUserId();
    if (!account) return undefined;
    let here = true;
    if (recentRead?.account !== account) recentRead = { account, answer: request(`${API}?recent=1`).then((body) => body.recent || []).catch(() => []) };
    recentRead.answer.then((rows) => { if (here) setEvent(rows[0] || null); });
    return () => { here = false; };
  }, []);
  if (!event) return null;
  const done = () => {
    recentRead = { ...recentRead, answer: recentRead.answer.then((rows) => rows.filter((row) => row.id !== event.id)) };
    request(API, { method: 'POST', keepalive: true, body: JSON.stringify({ tournament: event.id, answered: true }) }).catch(() => {});
    setEvent(null);
  };
  return (
    <section className="pnm-ask" aria-label="How Did It Go?" data-testid="how-did-it-go">
      <strong>How Did It Go?</strong>
      <span>{tournamentShareText(event)}</span>
      <div>
        <a href={buildBankrollSessionHandoffUrl(event)} onClick={done}>Log My Result</a>
        <a href={`/hub/venues/${encodeURIComponent(event.venue_slug || event.venue_id)}?action=review`} onClick={done}>Rate The Room</a>
        <button type="button" onClick={done}>I Did Not Play</button>
      </div>
    </section>
  );
}

/** One line under the next tournaments, for a player with no alerts. No Thanks lasts a month. */
export function AlertPrompt() {
  const [account, setAccount] = useState(null);
  useEffect(() => { const id = getAuthUserId(); if (suggestAlerts(id)) setAccount(id); }, []);
  if (!account) return null;
  return (
    <div className="pnm-ask" role="group" aria-label="Tournament Alerts" data-testid="alert-prompt">
      <strong>Hear About New Tournaments Near You</strong>
      <div>
        <a href="/hub/poker-near-me/alerts">Set An Alert</a>
        <button type="button" onClick={() => { rememberAlerts(account, 'no'); setAccount(null); }}>No Thanks</button>
      </div>
    </div>
  );
}

/** Ask A Friend: opens their chat with the invitation written. The player sends it, or does not. */
export function AskAFriend({ tournament }) {
  const [friends, setFriends] = useState(null);
  const [note, setNote] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { setSignedIn(Boolean(getAuthUserId())); }, []);
  if (!signedIn || !tournamentPagePath(tournament?.id)) return null;
  const open = async () => {
    setNote('Finding Your Friends');
    try {
      const answer = await request(`${API}?friends=1`);
      setFriends(answer.friends || []);
      setNote('');
    } catch (error) { setNote(error.message); }
  };
  if (!friends) return <><button type="button" data-testid="ask-a-friend" onClick={open}>Ask A Friend</button>{note && <span role="status" className="pnm-tournament-note">{note}</span>}</>;
  return (
    <div className="pnm-ask" role="group" aria-label="Ask A Friend To Come">
      <strong>{friends.length ? 'Who Do You Want To Ask?' : 'No Friends Added Yet'}</strong>
      <div>{friends.length ? friends.map((friend) => <a key={friend.id} href={askAFriendHref(friend.id, tournament)}>{friend.name}</a>) : <a href="/hub/friends">Find Friends</a>}</div>
    </div>
  );
}
