/**
 * LookingForGame - the one "Looking For A Game" card.
 *
 * A player says which game, stakes and day they want near a city. The request
 * goes to hg_local_game_requests; what other players want comes back only as
 * the public three-or-more groups of /api/public/home-games/interest. Shown
 * where a Home Games search found nothing, and on a home game's own page.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useHomeAccount } from '../../lib/home-games/useHomeAccount';
import { homeGameErrorMessage } from '../../lib/home-games/dbRefusal.mjs';
import { US_STATES_BY_CODE } from '../../lib/home-games/locationUtils';
import {
  REQUEST_DAYS, REQUEST_DEFAULTS, REQUEST_GAMES, REQUEST_STAKES, cleanCity, fetchInterest, hostInterestHref,
  interestPhrase, normalizeRequest, readArea, readReturnedRequest, requestReturnPath, sameRequest,
} from '../../lib/home-games/localInterest.mjs';
import painted from '../poker-near-me/PokerNearMeHomeGameConsole.module.css';
import styles from './LookingForGame.module.css';

const button = `${painted.paintedAction} ${painted.paintedActionPrimary}`;
const failure = (error, status, fallback) => (status === 429 ? 'Too Many Requests. Wait A Moment And Try Again.'
  : status === 401 ? 'Your Sign In Expired. Sign In Again To Continue.' : homeGameErrorMessage(error) || fallback);

async function listMine(area) {
  const { data, error, status } = await supabase.rpc('hg_local_game_requests', { p_action: 'list', p_data: area });
  if (error || !data?.ok || !Array.isArray(data.requests)) throw Object.assign(new Error('List Failed'), { refusal: error, status });
  return data.requests.filter(row => row.mine && (!row.status || row.status === 'open')).map(row => ({ ...area, ...row }));
}

function Field({ label, children }) {
  return <label className={painted.fieldGroup}>
    <span className={painted.fieldLabel}>{label}</span>
    <span className={painted.fieldWell}>{children}</span>
  </label>;
}

/** `area` is a known "City, ST"; `city` and `state` may be given on their own. */
export default function LookingForGame({ area = '', city = '', state = '' }) {
  const account = useHomeAccount();
  const known = readArea(area);
  const knownState = US_STATES_BY_CODE[state] ? state : known.state;
  const knownCity = cleanCity(city) || (known.state === knownState ? known.city : '');
  const [form, setForm] = useState({ ...REQUEST_DEFAULTS, city: knownCity, state: knownState });
  // The area the lists below belong to. Typing changes the form at once, and
  // this only when the player leaves the field, so no letter sends a request.
  const [place, setPlace] = useState({ city: knownCity, state: knownState });
  const [mine, setMine] = useState([]);
  const [mineFailed, setMineFailed] = useState(false);
  const [interest, setInterest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [returnTo, setReturnTo] = useState('/hub/home-games');
  const working = useRef(false);
  const listing = useRef(0);
  const edited = useRef(false);

  // Coming back from sign in restores the choices. Until the player edits the
  // place, a newly searched area moves the card with it.
  useEffect(() => {
    const returned = readReturnedRequest(window.location.search);
    if (!returned) return;
    edited.current = true;
    setForm(returned);
    setPlace({ city: returned.city, state: returned.state });
  }, []);
  useEffect(() => {
    if (edited.current) return;
    setForm(old => ({ ...old, city: knownCity, state: knownState }));
    setPlace({ city: knownCity, state: knownState });
  }, [knownCity, knownState]);
  useEffect(() => { setReturnTo(requestReturnPath(window.location, form)); }, [form]);

  // The database lists only the newest 40 requests in the country unless it is
  // asked for one city and state, so the player's own request in a searched
  // area is always read by area. Without an area the newest are the best known.
  const refresh = useCallback(async () => {
    const seq = ++listing.current;
    try {
      const rows = await listMine(place.city && place.state ? place : {});
      if (seq !== listing.current) return;
      setMine(rows);
      setMineFailed(false);
    } catch {
      if (seq === listing.current) setMineFailed(true);
    }
  }, [place.city, place.state]);
  useEffect(() => {
    setMine([]);
    setMineFailed(false);
    if (account) void refresh();
    return () => { listing.current += 1; };
  }, [account, refresh]);

  useEffect(() => {
    setInterest(null);
    if (!place.state) return undefined;
    const control = new AbortController();
    fetchInterest(place, { signal: control.signal }).then(
      groups => { if (!control.signal.aborted) setInterest({ groups }); },
      () => { if (!control.signal.aborted) setInterest({ failed: true }); });
    return () => control.abort();
  }, [place.city, place.state]);

  const change = (field, value) => { setNote(null); setForm(old => ({ ...old, [field]: value })); };
  const move = (field, value) => { edited.current = true; change(field, value); };
  const settle = next => setPlace(old => {
    const wanted = { city: cleanCity(next.city), state: next.state };
    return wanted.city === old.city && wanted.state === old.state ? old : wanted;
  });

  async function act(work) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setNote(null);
    try { setNote(await work()); }
    finally { working.current = false; setBusy(false); }
  }

  const post = event => {
    event.preventDefault();
    void act(async () => {
      const wanted = normalizeRequest(form);
      if (!wanted) return { bad: true, text: 'Enter A City And Choose A State.' };
      settle(wanted);
      const here = { city: wanted.city, state: wanted.state };
      try {
        const open = await listMine(here);
        if (open.some(row => sameRequest(row, wanted))) {
          setMine(open);
          return { bad: true, text: 'You Already Have This Request Open.' };
        }
      } catch (error) {
        return { bad: true, text: failure(error.refusal, error.status, 'Could Not Check Your Open Requests. Nothing Was Posted. Try Again.') };
      }
      let reply;
      try {
        reply = await supabase.rpc('hg_local_game_requests', { p_action: 'create', p_data: { ...wanted, notes: '' } });
      } catch { reply = {}; }
      const posted = !reply.error && reply.data?.ok;
      // Read back what is really open, whichever way the post was answered.
      listing.current += 1;
      let open = null;
      try { open = await listMine(here); setMine(open); setMineFailed(false); } catch { setMineFailed(true); }
      if (posted || open?.some(row => sameRequest(row, wanted))) {
        return { text: `Request Posted For ${wanted.city}, ${wanted.state}. Local Hosts Can See It.` };
      }
      return { bad: true, text: failure(reply.error, reply.status, open ? 'Your Request Was Not Posted. Try Again.'
        : 'Could Not Confirm Your Request. Reload Before Posting Again.') };
    });
  };

  const close = row => act(async () => {
    let reply;
    try {
      reply = await supabase.rpc('hg_local_game_requests', { p_action: 'close', p_data: { request_id: row.id } });
    } catch { reply = {}; }
    if (reply.error || !reply.data?.ok) return { bad: true, text: failure(reply.error, reply.status, 'Could Not Close Your Request. Try Again.') };
    setMine(old => old.filter(item => item.id !== row.id));
    return { text: 'Request Closed.' };
  });

  const choose = (label, field, options) => <Field label={label}>
    <select aria-label={label} className={painted.fieldControl} value={form[field]} onChange={e => change(field, e.target.value)}>
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  </Field>;
  const same = list => list.map(value => [value, value]);

  return <section className={styles.card} aria-label="Looking For A Game" data-testid="looking-for-game">
    <h3>Looking For A Game?</h3>
    <p>Tell Local Hosts What You Want To Play. Use A City Only, Never An Address.</p>
    {interest?.groups?.slice(0, 3).map(group => <div className={styles.row} key={interestPhrase(group)}>
      <p><strong>{interestPhrase(group)}</strong></p>
      <a className={button} href={hostInterestHref(group)}>Host This Game</a>
    </div>)}
    {interest?.groups && !interest.groups.length && <p>Not Enough Local Interest To Show Yet.</p>}
    {interest?.failed && <p role="status">Local Interest Is Unavailable Right Now.</p>}
    <form className={styles.card} onSubmit={post}>
      <div className={styles.fields}>
        <Field label="City">
          <input aria-label="City" className={painted.fieldControl} value={form.city} maxLength={60} required autoComplete="address-level2"
            onChange={e => move('city', e.target.value)} onBlur={() => settle(form)} />
        </Field>
        <Field label="State">
          <select aria-label="State" className={painted.fieldControl} value={form.state} required
            onChange={e => { move('state', e.target.value); settle({ ...form, state: e.target.value }); }}>
            <option value="">Choose A State</option>
            {Object.keys(US_STATES_BY_CODE).sort().map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        </Field>
        {choose('Game', 'game_type', REQUEST_GAMES.map(game => [game.value, game.label]))}
        {choose('Stakes', 'stakes', same(REQUEST_STAKES))}
        {choose('Day', 'preferred_day', same(REQUEST_DAYS))}
      </div>
      {account === false
        ? <a className={button} href={'/auth/login?redirect=' + encodeURIComponent(returnTo)}>Sign In To Post</a>
        : <button type="submit" className={button} disabled={busy || !account}>{busy ? 'Saving' : 'Post My Request'}</button>}
    </form>
    {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? styles.error : styles.done}>{note.text}</p>}
    {account && mineFailed && <p role="alert">Your Open Requests Could Not Be Loaded. <button type="button" className={painted.paintedAction} onClick={refresh}>Try Again</button></p>}
    {mine.length > 0 && <div>
      <h3>Your Open Requests</h3>
      {mine.map(row => <div className={styles.row} key={row.id}>
        <p>{[row.game_type, row.stakes, row.preferred_day].filter(Boolean).join(' · ')}{row.city && row.state ? ` · ${row.city}, ${row.state}` : ''}</p>
        <button type="button" className={painted.paintedAction} disabled={busy} onClick={() => close(row)}
          aria-label={`Close Request For ${row.game_type} ${row.stakes} ${row.preferred_day}`}>Close</button>
      </div>)}
    </div>}
  </section>;
}
