import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import SuggestHomeGame from './SuggestHomeGame';
import VenuePhotos from '../poker-near-me/VenuePhotos';
import { OrganizerMark } from '../poker-near-me/NearestRooms';
import { isAutomatedBrowser } from '../../lib/poker-near-me/attribution';
import { coarsePoint } from '../../lib/home-games/savedSearchMatch.mjs';
import { importFreshness } from '../../lib/home-games/importFreshness.mjs';
import { LobbyPodAction, LobbyPodField, LobbyPodPanel, PNM_US_STATE_CODES } from '../poker-near-me/lobby/LobbyPodConsole';

const ENDPOINT = '/api/public/home-games/imported';
const PAGE_SIZE = 20;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const listingPath = id => '/hub/home-games/imported/' + encodeURIComponent(id);
const validId = id => typeof id === 'string' && UUID.test(id);

// A removed or suppressed advertisement must disappear even from a restored
// browser tab. Never substitute a cached directory row for a public read.
function useListings(query) {
  const [revision, setRevision] = useState(0);
  const [reply, setReply] = useState(null);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    if (!query) return;
    let request;
    let timer;
    function cancel() {
      clearTimeout(timer);
      request?.abort();
      request = null;
    }
    async function load() {
      cancel();
      if (document.hidden) return;
      const current = new AbortController();
      request = current;
      timer = setTimeout(() => current.abort(), 15000);
      try {
        const response = await fetch(ENDPOINT + '?' + query, { cache: 'no-store', signal: current.signal });
        const data = await response.json();
        if (request !== current) return;
        if (!response.ok || data?.success !== true || !Array.isArray(data.listings) ||
          typeof data.hasMore !== 'boolean' || data.listings.length > PAGE_SIZE ||
          (data.hasMore && !data.listings.length) ||
          data.listings.some(row => !validId(row?.id) || typeof row.name !== 'string' ||
            !row.name.trim() || typeof row.city !== 'string' || typeof row.state !== 'string' ||
            ['frequency', 'game_type', 'stakes'].some(k => row[k] != null && typeof row[k] !== 'string')) ||
          new Set(data.listings.map(row => row.id)).size !== data.listings.length) {
          throw new Error('Listing Read Failed');
        }
        setReply({ query, revision, rows: data.listings, more: data.hasMore, total: Number.isInteger(data.total) ? data.total : null });
      } catch {
        if (request === current) setReply({ query, revision, failed: true });
      } finally {
        if (request === current) clearTimeout(timer);
      }
    }
    const restore = event => { if (event.persisted) void load(); };
    void load();
    document.addEventListener('visibilitychange', load);
    window.addEventListener('online', load);
    window.addEventListener('pageshow', restore);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('online', load);
      window.removeEventListener('pageshow', restore);
    };
  }, [query, revision]);
  return { reply: reply && reply.query === query && reply.revision === revision ? reply : null, refresh };
}

function Status({ reply, refresh }) {
  if (!reply) return <p role="status">Checking Listings...</p>;
  if (reply.failed) return <div role="alert">
    <p>Unable To Confirm Current Listings.</p>
    <LobbyPodAction onClick={refresh}>Try Again</LobbyPodAction>
  </div>;
  return null;
}

function localDate(value, includeTime) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : {}),
  });
}

// A lodge or a senior center may keep its table for members. Its page rarely says so.
const ASK_FIRST = { senior: 'Ask About Age Or Membership Before You Go', ...Object.fromEntries(['vfw', 'legion', 'elks', 'moose', 'eagles', 'kofc'].map(kind => [kind, 'Ask If Guests Can Play Before You Go'])) };
const safePage = value => typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/.test(value) ? value : null;
const phoneLabel = value => { const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(value || ''); return m && `(${m[1]}) ${m[2]}-${m[3]}`; };
const ACT = 'inline-flex min-h-[44px] items-center font-semibold text-sky-300 underline';

/** Tells us a listing was useful. Who tapped is never sent, and a lost count never stops a call. */
function tap(id, kind) {
  // Our own checks open these pages all day, and the scorecard counts players.
  if (isAutomatedBrowser()) return;
  fetch(ENDPOINT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'tap', id, kind }) }).catch(() => {});
}

/** How a player reaches a game: call the bar or the league, write, get directions, or open the page. */
export function ReachGame({ id, contact }) {
  const page = safePage(contact?.url);
  const phone = phoneLabel(contact?.phone);
  const email = /^[^@\s?&]+@[^@\s?&]+$/.test(contact?.email || '') ? contact.email : null;
  const address = contact?.kind !== 'home_group' && typeof contact?.address === 'string' ? contact.address : null;
  if (!page && !phone && !email) return null;
  return <>
    {address && <p>{address}</p>}
    <p className="flex flex-wrap items-center gap-x-4">
      {phone && <a className={ACT} href={'tel:' + contact.phone} onClick={() => tap(id, 'call')}>Call The {contact.whose || 'Organizer'} {phone}</a>}
      {email && <a className={ACT} href={'mailto:' + email} onClick={() => tap(id, 'email')}><span>Email The {contact.kind === 'bar_league' ? 'League' : 'Organizer'} <span className="inline-block" data-preserve-case="true">{email}</span></span></a>}
      {address && <a className={ACT} target="_blank" rel="noopener noreferrer nofollow" onClick={() => tap(id, 'directions')}
        href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address)}>Directions<span className="sr-only"> To {address}, Opens In A New Tab</span></a>}
      {page && <a className={ACT} href={page} target="_blank" rel="noopener noreferrer nofollow" onClick={() => tap(id, 'page')}>{contact.kind === 'home_group' ? 'Contact On Their Page' : 'Organizer Page'}<span className="sr-only"> For {contact.organizer}, Opens In A New Tab</span></a>}
    </p>
    {contact.unsure && <p>Another Public Page Prints A Different Number. Check The Organizer Page Before You Go.</p>}
  </>;
}

/** Send a game to a friend, or put its next nights in the phone's own calendar. */
function KeepGame({ row }) {
  const [note, setNote] = useState('');
  const title = row.title || row.name;
  async function share() {
    tap(row.id, 'share');
    const url = window.location.origin + listingPath(row.id);
    const text = [title, row.when, row.city + ', ' + row.state].filter(Boolean).join(' · ');
    try {
      if (navigator.share) return await navigator.share({ title, text, url });
      await navigator.clipboard.writeText(text + ' ' + url);
      setNote('Link Copied.');
    } catch (error) {
      if (error?.name !== 'AbortError') setNote('This Browser Could Not Share. Copy The Address Of This Page.');
    }
  }
  return <>
    <p className="flex flex-wrap items-center gap-x-4">
      <button type="button" className={ACT} onClick={share}>Share This Game</button>
      {row.starts && <a className={ACT} href={ENDPOINT + '?calendar=' + encodeURIComponent(row.id)} onClick={() => tap(row.id, 'calendar')}>Add To Calendar</a>}
    </p>
    {note && <p role="status">{note}</p>}
  </>;
}

const HELP = [
  ['What Does It Cost?', 'Most Bar And League Nights Are Free To Enter. The Bar Hopes You Buy Food Or A Drink. A Listing Says So When It Is Not Free.'],
  ['What Should I Bring?', 'Your ID And Nothing Else. The League Brings Cards And Chips.'],
  ['When Should I Show Up?', 'About 20 Minutes Early, To Sign Up And Get A Seat. Call First, Because Nights Change.'],
  ['Can I Play If I Am New?', 'Yes. Tell The Host It Is Your First Night And Ask To Be Walked Through A Hand.'],
  ['Can Guests Play At A Lodge Or Senior Center?', 'Some Tables Are For Members Only. Ask On The Phone Before You Drive.'],
];
/** The frame both league pages share: where the reader is, and one main landmark. */
export function LeagueShell({ here, children }) {
  return <main className="pnm-home-geo-page min-h-screen bg-gradient-to-b from-[#0A0F1C] to-[#0D192E] text-white" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-[#AFC6DF]">
        <Link href="/hub/home-games" className="hover:text-white">Home Games</Link><span>/</span>
        {here && <><Link href="/hub/home-games/in/league" className="hover:text-white">Poker Leagues</Link><span>/</span></>}
        <span className="text-white">{here || 'Poker Leagues'}</span>
      </nav>
      {children}
    </div>
  </main>;
}

/** What a player who has only played online wants to know before a first night out. */
export function BarPokerHelp() {
  return <details className="text-sm text-slate-200">
    <summary className="min-h-[44px] cursor-pointer py-3 font-semibold text-sky-300">New To Bar Poker?</summary>
    <dl className="grid gap-2">{HELP.map(([ask, answer]) => <div key={ask}><dt className="font-bold text-white">{ask}</dt><dd>{answer}</dd></div>)}</dl>
  </details>;
}

const WIDE = '!m-0 !w-full !min-w-0 !max-w-none';
/** One signed-in request. Signed out, the player is sent to sign in and comes back to this page. */
async function ask(body, back) {
  const token = getAccessToken();
  if (!token) { window.location.assign('/auth/login?redirect=' + encodeURIComponent(back)); return { note: '' }; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(ENDPOINT, { method: 'POST', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await response.json();
    if (response.status === 401) return { note: 'Your Session Ended. Sign In Again.' };
    if (response.status === 404) return { note: 'This Game Is No Longer Listed.' };
    if (!response.ok || answer?.success !== true) return { note: response.status === 400 && answer?.error ? answer.error : 'Not Saved. Try Again.' };
    return { answer };
  } catch {
    return { note: 'Not Saved. Try Again.' };
  } finally {
    clearTimeout(timer);
  }
}
const PRIZE_NAMES = { points: 'Points', gift: 'Gift Cards', food: 'Food Or Drinks', seat: 'A Bigger Tournament Seat', cash: 'Cash', none: 'No Prize' };
/** What players who went say, in one line. */
function WentLine({ went }) {
  if (!went) return null;
  return <p>{[went.players === 1 ? '1 Player Says They Went' : went.players + ' Players Say They Went', went.tables && (went.tables === 1 ? '1 Table' : 'About ' + went.tables + ' Tables'),
    PRIZE_NAMES[went.prize] && 'Prize: ' + PRIZE_NAMES[went.prize], went.asked > 1 && went.again + ' Of ' + went.asked + ' Would Go Again'].filter(Boolean).join(' · ')}</p>;
}
/** Who is going to the next night, as a number. Nobody's name is shown. */
function GoingTonight({ row, mine }) {
  // The server's own answer, which counts this player once.
  const [pressed, setPressed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const on = pressed?.going ?? mine;
  const total = pressed?.players ?? row.going ?? 0;
  if (!row.starts) return null;
  async function press() {
    if (busy) return;
    setBusy(true);
    setNote('');
    const { answer, note: problem } = await ask({ action: on ? 'notgoing' : 'going', id: row.id }, listingPath(row.id));
    setBusy(false);
    if (answer) setPressed(answer);
    setNote(answer ? (answer.going ? 'You Are Counted. Call Before You Go.' : 'You Were Taken Off.') : problem);
  }
  return <section className="grid gap-2 border-t border-slate-600 py-3" aria-label="Who Is Going">
    <p className="text-base font-bold text-white">{row.when} · {total === 1 ? '1 Player Is Going' : total ? total + ' Players Are Going' : 'Be The First To Say You Are Going'}</p>
    <LobbyPodAction variant="secondary" className={WIDE} disabled={busy} aria-pressed={on} onClick={press}>{on ? 'Going' : 'I Am Going'}</LobbyPodAction>
    <p role="status">{note}</p>
  </section>;
}
const SELECT = 'mt-1 block min-h-[44px] w-full border border-slate-500 bg-slate-950 px-3 text-base text-white';
/** A player who went says how it was: every answer is a choice, so nothing typed is ever shown. */
function WentForm({ row }) {
  const nights = row.nights?.length ? row.nights : [{ id: row.id, name: row.name }];
  const [form, setForm] = useState({ id: row.id, tables: '', prize: '', again: '' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [done, setDone] = useState('');
  const change = key => event => setForm(previous => ({ ...previous, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNote('');
    const { answer, note: problem } = await ask({ action: 'visit', id: form.id, tables: form.tables, prize: form.prize, again: form.again === '' ? null : form.again === 'yes' }, listingPath(row.id) + '#went');
    setBusy(false);
    if (!answer) return setNote(problem);
    setDone(form.id);
    setNote('Thank You. Other Players Can Now See This Game Ran.');
  }
  return <section id="went" className="grid min-w-0 gap-3 border-t border-slate-600 py-3" aria-label="I Went">
    <h2 className="text-lg font-bold text-white">Did You Play Here?</h2>
    <form className="grid min-w-0 gap-3" onSubmit={submit}>
      {nights.length > 1 && <label>Which Night<select className={SELECT} value={form.id} onChange={change('id')}>{nights.map(night => <option key={night.id} value={night.id}>{night.name}</option>)}</select></label>}
      <label>How Many Tables<select className={SELECT} value={form.tables} onChange={change('tables')}><option value="">Not Sure</option>{Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
      <label>What Did The Winner Get<select className={SELECT} value={form.prize} onChange={change('prize')}><option value="">Not Sure</option>{Object.entries(PRIZE_NAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Would You Go Again<select className={SELECT} value={form.again} onChange={change('again')}><option value="">Skip</option><option value="yes">Yes</option><option value="no">No</option></select></label>
      <LobbyPodAction type="submit" disabled={busy}>{busy ? 'Saving...' : 'I Went'}</LobbyPodAction>
    </form>
    <p role="status">{note}</p>
    <VenuePhotos key={done || row.id} listingId={done || row.id} venueName={row.title || row.name} />
  </section>;
}
const Switch = ({ label, checked, onChange, disabled = false }) => <label className="flex min-h-[44px] items-center gap-3">
  <input type="checkbox" className="h-5 w-5 shrink-0" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />{label}
</label>;
/** An off switch for each message about a player's saved games. */
function SavedGameMessages({ current }) {
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const value = settings || current;
  async function change(key, checked) {
    if (busy) return;
    setBusy(true);
    setNote('');
    const { answer, note: problem } = await ask({ action: 'settings', ...value, [key]: checked }, '/hub/home-games');
    setBusy(false);
    if (answer) setSettings(answer.settings);
    setNote(answer ? 'Saved.' : problem);
  }
  return <>
    <Switch label="Remind Me The Morning A Saved Game Meets" checked={value.remind} disabled={busy} onChange={checked => void change('remind', checked)} />
    <Switch label="Ask Me How It Went The Next Day" checked={value.ask_after} disabled={busy} onChange={checked => void change('ask_after', checked)} />
    <p role="status">{note}</p>
  </>;
}
/** The one town a player wants to hear about when a new game opens near it. */
function TownAlert({ current, city, state }) {
  const [alert, setAlert] = useState(undefined);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const mine = alert === undefined ? current : alert;
  const value = form || { city: mine?.city || city || '', state: mine?.state || state || '', new_games: mine?.new_games ?? true, weekly: mine?.weekly ?? false };
  async function send(body, said) {
    if (busy) return;
    setBusy(true);
    setNote('');
    const { answer, note: problem } = await ask(body, '/hub/home-games');
    setBusy(false);
    if (!answer) return setNote(problem);
    setAlert(answer.alert);
    setForm(null);
    setNote(said(answer.alert));
  }
  return <details><summary className="min-h-[44px] cursor-pointer py-3 font-semibold text-sky-300">{mine ? 'New Game Alerts: ' + mine.city + ', ' + mine.state : 'Tell Me About New Games Near Me'}</summary>
    <form className="grid min-w-0 gap-3" onSubmit={event => { event.preventDefault(); void send({ action: 'alert', ...value }, saved => (saved ? 'Saved For Games Within 25 Miles Of ' + saved.city + '.' : 'Alerts Are Off.')); }}>
      <div className="pnm-lobby-pod__field-row">
        <LobbyPodField label="Your Town"><input required maxLength={60} autoComplete="address-level2" className="text-base" value={value.city} onChange={event => setForm({ ...value, city: event.target.value })} /></LobbyPodField>
        <LobbyPodField label="Your State"><select required value={value.state} onChange={event => setForm({ ...value, state: event.target.value })}><option value="">Choose</option>{PNM_US_STATE_CODES.map(code => <option key={code} value={code}>{code}</option>)}</select></LobbyPodField>
      </div>
      <Switch label="Tell Me When A New Game Opens" checked={value.new_games} onChange={checked => setForm({ ...value, new_games: checked })} />
      <Switch label="Send Me Poker Near You This Week, Every Thursday Afternoon" checked={value.weekly} onChange={checked => setForm({ ...value, weekly: checked })} />
      <div className="pnm-lobby-pod__actions">
        <LobbyPodAction type="submit" disabled={busy}>{mine ? 'Save Alerts' : 'Turn On Alerts'}</LobbyPodAction>
        {mine && <LobbyPodAction variant="secondary" disabled={busy} onClick={() => void send({ action: 'unalert' }, () => 'Alerts Are Off.')}>Turn Off</LobbyPodAction>}
      </div>
    </form>
    <p role="status">{note}</p>
  </details>;
}
/** Keep a bar for later, and tell us in one tap whether its next night still runs. */
function PlayerActions({ row, saved, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [mine, setMine] = useState('');
  const nights = row.nights || [{ id: row.id }];
  async function send(body, done) {
    if (busy) return;
    setBusy(true);
    setNote('');
    const { answer, note: problem } = await ask(body, listingPath(row.id));
    setBusy(false);
    if (answer) done(answer); else setNote(problem);
  }
  // Pressing the same answer again takes it back.
  const vote = (value, thanks) => send({ action: 'vote', id: row.id, vote: mine === value ? 'none' : value }, () => { setMine(mine === value ? '' : value); setNote(mine === value ? 'Your Answer Was Removed.' : thanks); });
  const night = row.nights?.length > 1 ? row.nights.find(one => one.id === row.id)?.name : '';
  return <div className="grid gap-1">
    <p>{night ? 'Is The ' + night + ' Game Still Running?' : 'Is This Game Still Running?'}</p>
    <div className="grid w-full min-w-0 grid-cols-2 gap-2">
      <LobbyPodAction variant="secondary" className={WIDE} disabled={busy} aria-pressed={mine === 'running'} onClick={() => vote('running', 'Thanks. We Will Keep It Listed.')}>Still Running</LobbyPodAction>
      <LobbyPodAction variant="secondary" className={WIDE} disabled={busy} aria-pressed={mine === 'closed'} onClick={() => vote('closed', 'Thanks. Other Players Will See A Warning.')}>Closed</LobbyPodAction>
      <LobbyPodAction variant="secondary" className={'col-span-2 justify-self-center ' + WIDE} disabled={busy} aria-pressed={saved}
        onClick={() => send({ action: saved ? 'unsave' : 'save', ids: nights.map(one => one.id) }, () => { onSaved(nights.map(one => one.id), !saved); setNote(saved ? 'Removed From Your Saved Games.' : 'Saved. We Will Remind You The Morning It Meets.'); })}>
        {saved ? 'Saved' : 'Save And Remind Me'}</LobbyPodAction>
    </div>
    <p role="status">{note}</p>
  </div>;
}

function ListingCard({ row, detail = false, saved = false, onSaved = () => {} }) {
  const starts = localDate(row.starts_at, true);
  const seen = localDate(row.last_seen_at, false);
  const freshness = importFreshness(row.last_seen_at);
  const others = (row.nights || []).filter(night => night.id !== row.id);
  return <article className="grid min-w-0 gap-1 border-b border-slate-600 py-3 text-sm text-slate-200 [overflow-wrap:anywhere]">
    <div className="flex min-w-0 items-center gap-3">
      <OrganizerMark cell={row.contact?.logo} size={detail ? 80 : 56} />
      <div className="min-w-0">
        <p className="font-bold text-sky-300">Unclaimed · {[row.city, row.state, row.country].filter(v => typeof v === 'string' && v).join(', ')}{Number.isInteger(row.miles) && ' · ' + row.miles + ' Mi'}</p>
        <h2 className="text-lg font-bold text-white">{row.title || row.name}</h2>
      </div>
    </div>
    {row.off && <p className="text-base font-bold text-white">{row.off}. The League Called It Off.</p>}
    {row.when && <p className="text-base font-bold text-white">{row.off ? 'Next: ' : ''}{row.when}</p>}
    {others.length > 0 && <p>Also {others.map(night => night.name).join(' · ')}</p>}
    <p>{[row.game_type, row.stakes, row.frequency?.replace(/^./, letter => letter.toUpperCase())].filter(Boolean).join(' · ')}</p>
    {starts && <p>Advertised Start · {starts}</p>}
    <ReachGame id={row.id} contact={row.contact} />
    <KeepGame row={row} />
    {ASK_FIRST[row.contact?.kind] && <p>{ASK_FIRST[row.contact.kind]}</p>}
    {row.going > 0 && !detail && <p>{row.going === 1 ? '1 Player Is' : row.going + ' Players Are'} Going</p>}
    <WentLine went={row.went} />
    {row.votes?.closed > 0 && <p><strong className="text-white">{row.votes.closed === 1 ? 'A Player Says' : row.votes.closed + ' Players Say'} This Game Has Stopped.</strong> Call Before You Go.</p>}
    {row.votes?.running > 0 && !row.votes.closed && <p>{row.votes.running === 1 ? 'A Player' : row.votes.running + ' Players'} Confirmed This Game In The Last 30 Days</p>}
    {freshness && <p className="text-slate-300" title={'Ad Last Seen ' + seen}>
      {freshness.aging && <strong className="text-white">Needs Confirmation · </strong>}Ad {freshness.label}
    </p>}
    {row.contact && <PlayerActions row={row} saved={saved} onSaved={onSaved} />}
    {!detail && <Link href={listingPath(row.id)} prefetch={false}
      className={ACT}>
      View, Claim Or Report<span className="sr-only"> {row.title || row.name}</span>
    </Link>}
  </article>;
}

/** The nights a signed-in player saved: { rows, ids, mark }. Signed out, it is empty and asks nothing. */
function useSaved(wanted) {
  const [rows, setRows] = useState([]);
  const [ids, setIds] = useState(() => new Set());
  const [alert, setAlert] = useState(null);
  const [settings, setSettings] = useState(null);
  const [going, setGoing] = useState(() => new Map());
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const token = wanted && getAccessToken();
    if (!token) return undefined;
    const controller = new AbortController();
    fetch(ENDPOINT + '?saved=1', { cache: 'no-store', signal: controller.signal, headers: { Authorization: 'Bearer ' + token } })
      .then(response => response.ok ? response.json() : null)
      .then(body => {
        if (!Array.isArray(body?.listings)) return;
        setRows(body.listings);
        setAlert(body.alert || null);
        setSettings(body.settings || null);
        setGoing(new Map(body.going || []));
        setIds(new Set(body.listings.flatMap(row => (row.nights || [row]).map(night => night.id))));
      }).catch(() => { /* The directory stands without it. */ });
    return () => controller.abort();
  }, [wanted, revision]);
  function mark(changed, on) {
    setIds(previous => { const next = new Set(previous); for (const id of changed) { if (on) next.add(id); else next.delete(id); } return next; });
    setRevision(n => n + 1);
  }
  return { rows, ids, mark, alert, settings, going };
}

const DAY_CODES = Object.fromEntries(DAYS.map(name => [name, name.toLowerCase()]));
/** The Club Commander setup form with this game's name, town, nights and start time filled in. */
export function setupHref(row) {
  const nights = (row.nights || [{ name: row.name }]).map(night => night.name);
  const days = [...new Set(nights.map(name => DAYS.find(day => name.includes(day))).filter(Boolean))].map(day => DAY_CODES[day]);
  const time = / (\d{1,2}):(\d\d) (AM|PM)$/.exec(nights[0] || '');
  const params = new URLSearchParams({ from: 'listing', name: (row.title || row.name).slice(0, 80), city: row.city, state: row.state });
  if (days.length) params.set('days', days.join('.'));
  if (time) params.set('time', String(Number(time[1]) % 12 + (time[3] === 'PM' ? 12 : 0)).padStart(2, '0') + '.' + time[2]);
  return '/hub/commander/home-games/create?' + params;
}

function ListingRequest({ id, userId, onUnavailable, row }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [group, setGroup] = useState('');
  const [sent, setSent] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  if (!userId) return <Link className="inline-flex min-h-[44px] items-center text-sky-300 underline"
    href={'/auth/login?redirect=' + encodeURIComponent(listingPath(id))}>Sign In To Claim Or Report</Link>;
  const claim = action === 'claim';
  const validGroup = !group.trim() || validId(group.trim());
  const valid = reason.trim().length >= 10 && reason.length <= 500 && (!claim || validGroup);
  function choose(value) {
    if (pending.current) return;
    setAction(value);
    setReason('');
    setGroup('');
    setError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (!valid || !action || sent[action] || pending.current) return;
    const token = getAccessToken();
    if (!token || getAuthUserId() !== userId) {
      setError('Your Session Changed. Sign In Again.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action, reason: reason.trim(), ...(claim && group.trim() ? { group_id: group.trim() } : {}) }),
      });
      if (response.status === 401 || getAuthUserId() !== userId) return setError('Your Session Changed. Sign In Again.');
      if (response.status === 409) return setError('Request Already Pending. Your Original Note Was Kept.');
      if (response.status === 429) return setError('Please Wait Before Sending Another Request.');
      if (response.status === 404) return onUnavailable();
      if (!response.ok || (await response.json())?.success !== true) throw new Error('Request Unconfirmed');
      setSent(previous => ({ ...previous, [action]: true }));
      setAction('');
      setReason('');
      setGroup('');
    } catch {
      setError('We Could Not Confirm Your Request. Your Note Is Still Here.');
    } finally {
      clearTimeout(timer);
      pending.current = false;
      setBusy(false);
    }
  }
  return <div className="grid min-w-0 gap-3">
    <div className="pnm-lobby-pod__actions">
      {!sent.claim && <LobbyPodAction disabled={busy} aria-expanded={claim} onClick={() => choose(claim ? '' : 'claim')}>Claim This Game</LobbyPodAction>}
      {!sent.report && <LobbyPodAction variant="secondary" disabled={busy} aria-expanded={action === 'report'}
        onClick={() => choose(action === 'report' ? '' : 'report')}>Report Listing</LobbyPodAction>}
    </div>
    {sent.claim && <>
      <p role="status">Claim Submitted For Review. Ownership Is Pending.</p>
      {row && <p>While You Wait, Set Up Your Game In Club Commander. It Is Free, And Your Nights Are Filled In. <a className={ACT} href={setupHref(row)}>Set Up My Game</a></p>}
      <p>Your Players Can Also Meet Online Between Nights. <a className={ACT} href="/hub/club-arena/" onClick={() => tap(id, 'arena')}>Start A Club In Club Arena</a></p>
    </>}
    {sent.report && <p role="status">Report Submitted For Review.</p>}
    {action && <form onSubmit={submit} className="grid min-w-0 gap-3">
      <label>
        {claim ? 'How Can We Verify You Host This Game?' : 'What Should We Review Or Remove?'}
        <textarea rows={4} className="mt-2 block w-full border border-slate-500 bg-slate-950 p-3 text-base text-white"
          value={reason} required minLength={10} maxLength={500} disabled={busy} onChange={e => setReason(e.target.value)} />
      </label>
      <p className="text-sm">Use 10 To 500 Characters. Leave Out Addresses, Contact Details And Private Invite Codes.</p>
      {claim && <LobbyPodField label="Existing Public Group ID (Optional)">
        <input value={group} maxLength={36} autoComplete="off" disabled={busy} onChange={e => setGroup(e.target.value.trim())} />
      </LobbyPodField>}
      {claim && !validGroup && <p role="alert">Enter A Valid Group ID Or Leave It Blank.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="pnm-lobby-pod__actions">
        <LobbyPodAction type="submit" disabled={busy || !valid}>{busy ? 'Sending...' : claim ? 'Submit Claim' : 'Send Report'}</LobbyPodAction>
        <LobbyPodAction variant="secondary" disabled={busy} onClick={() => choose('')}>Cancel</LobbyPodAction>
      </div>
    </form>}
  </div>;
}

export function ImportedListing({ id, userId }) {
  const { reply, refresh } = useListings(validId(id) ? new URLSearchParams({ id, bars: '1' }).toString() : '');
  const saved = useSaved(Boolean(userId));
  const shown = reply?.rows?.[0]?.id;
  useEffect(() => { if (shown) tap(shown, 'view'); }, [shown]);
  if (!validId(id) || (reply?.rows && (reply.rows.length !== 1 || reply.rows[0].id !== id))) {
    return <p role="status">This Listing Is No Longer Available.</p>;
  }
  return <LobbyPodPanel>
    <Status reply={reply} refresh={refresh} />
    {reply?.rows && <>
      <ListingCard row={reply.rows[0]} detail saved={saved.ids.has(id)} onSaved={saved.mark} />
      <GoingTonight row={reply.rows[0]} mine={Boolean(reply.rows[0].starts) && saved.going.get(id) === reply.rows[0].starts.slice(0, 10)} />
      <WentForm row={reply.rows[0]} />
      <p className="border-t border-slate-600 py-3 text-sm text-slate-200">No Game Tonight? Play Online With Your Friends In Club Arena. <a className={ACT} href="/hub/club-arena/" onClick={() => tap(id, 'arena')}>Open Club Arena</a></p>
      <BarPokerHelp />
      <p className="py-3 text-sm">The Host Has Not Confirmed The Schedule Or Seat Availability.</p>
      <ListingRequest key={id + ':' + userId} id={id} userId={userId} row={reply.rows[0]} onUnavailable={refresh} />
    </>}
  </LobbyPodPanel>;
}

function Directory({ defaultState, near }) {
  const [invalid, setInvalid] = useState(false);
  const [city, setCity] = useState('');
  const [state, setState] = useState(defaultState);
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [prize, setPrize] = useState('');
  const [all, setAll] = useState(false);
  const [filters, setFilters] = useState({ state: defaultState, city: '', day: '', all: false, offset: 0 });
  const from = coarsePoint(near);
  const saved = useSaved(true);
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(filters.offset), bars: '1' });
  if (filters.state) params.set('state', filters.state);
  if (filters.city) params.set('city', filters.city);
  if (filters.day) params.set('day', filters.day);
  if (filters.start) params.set('start', filters.start);
  if (filters.prize) params.set('prize', filters.prize);
  if (filters.all) params.set('all', '1');
  if (from) { params.set('lat', String(from.lat)); params.set('lng', String(from.lng)); }
  const { reply, refresh } = useListings(params.toString());
  function search(event) {
    event.preventDefault();
    if (city.trim() && !/^[\p{L}][\p{L} .’'-]{0,59}$/u.test(city.trim())) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setFilters({ state, city: city.trim(), day, start, prize, all, offset: 0 });
    refresh();
  }
  return <div className="grid min-w-0 gap-3 text-slate-200">
    <p className="text-sm">Public Ads Only, Including Bar, League And Charity Nights Named As Such. Hosts Have Not Confirmed Schedules Or Seats. Search Separately By City And State.</p>
    <form className="grid min-w-0 gap-3" onSubmit={search}>
      <div className="pnm-lobby-pod__field-row">
        <LobbyPodField label="City" icon="search">
          <input type="search" autoComplete="off" spellCheck={false} className="text-base"
            onKeyDown={event => handleSearchInputEscape(event, city, setCity)} value={city} maxLength={60} placeholder="Any City" onChange={e => setCity(e.target.value)} />
        </LobbyPodField>
        <LobbyPodField label="State" icon="filter">
          <select value={state} onChange={e => setState(e.target.value)}>
            <option value="">All States</option>
            {PNM_US_STATE_CODES.map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        </LobbyPodField>
        <LobbyPodField label="Night" icon="filter">
          <select value={day} onChange={e => setDay(e.target.value)}>
            <option value="">Any Day</option>
            {DAYS.map(name => <option key={name}>{name}</option>)}
          </select>
        </LobbyPodField>
        <LobbyPodField label="Start" icon="filter">
          <select value={start} onChange={e => setStart(e.target.value)}>
            <option value="">Any Time</option>
            <option value="day">Before 5 PM</option>
            <option value="evening">5 PM To 6:59 PM</option>
            <option value="late">7 PM Or Later</option>
          </select>
        </LobbyPodField>
        <LobbyPodField label="Prize Players Report" icon="filter">
          <select value={prize} onChange={e => setPrize(e.target.value)}>
            <option value="">Any Prize</option>
            {Object.entries(PRIZE_NAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </LobbyPodField>
      </div>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={all} onChange={e => setAll(e.target.checked)} />
        Include Games With No Contact
      </label>
      {invalid && <p role="alert">Enter Just The City Name. Leave Out ZIP Codes And Addresses.</p>}
      <div className="pnm-lobby-pod__actions"><LobbyPodAction type="submit">Find Games</LobbyPodAction></div>
    </form>
    <p className="flex flex-wrap gap-x-4"><Link href="/hub/home-games/in/league" prefetch={false} className={ACT}>Browse Poker Leagues</Link></p>
    <BarPokerHelp />
    <SuggestHomeGame defaultState={defaultState} />
    <TownAlert current={saved.alert} city={filters.city} state={filters.state} />
    {saved.rows.length > 0 && <details><summary className="min-h-[44px] cursor-pointer py-3 font-semibold text-sky-300">My Saved Games ({saved.rows.length})</summary>
      {saved.settings && <SavedGameMessages current={saved.settings} />}
      {saved.rows.map(row => <ListingCard key={row.id} row={row} saved={saved.ids.has(row.id)} onSaved={saved.mark} />)}
    </details>}
    <Status reply={reply} refresh={refresh} />
    {reply?.rows && <>
      <p role="status">{reply.rows.length ? (reply.total == null ? '' : reply.total.toLocaleString('en-US') + (reply.total === 1 ? ' Place To Play' : ' Places To Play') + ' · ')
        + 'Page ' + (1 + filters.offset / PAGE_SIZE) + (reply.total == null ? '' : ' Of ' + Math.ceil(reply.total / PAGE_SIZE)) : 'No Games Found Here Yet'}
        {' · '}{[filters.city, filters.state].filter(Boolean).join(', ') || (from ? 'Tonight First, Then Nearest' : 'Tonight First')}{filters.day && ' · ' + filters.day}</p>
      {reply.rows.map(row => <ListingCard key={row.id} row={row} saved={saved.ids.has(row.id)} onSaved={saved.mark} />)}
    </>}
    <div className="pnm-lobby-pod__actions">
      {filters.offset > 0 && <LobbyPodAction variant="secondary" onClick={() => setFilters(previous => ({ ...previous, offset: Math.max(0, previous.offset - PAGE_SIZE) }))}>Previous Page</LobbyPodAction>}
      {reply?.more && filters.offset >= 5000 && <p>Choose A City Or State To Narrow Your Search.</p>}
      {reply?.more && filters.offset < 5000 && <LobbyPodAction onClick={() => setFilters(previous => ({ ...previous, offset: Math.min(5000, previous.offset + PAGE_SIZE) }))}>Next Page</LobbyPodAction>}
    </div>
  </div>;
}

export default function ImportedHomeGames({ defaultState, near, startOpen = false }) {
  const [open, setOpen] = useState(startOpen);
  const initial = PNM_US_STATE_CODES.includes(defaultState) ? defaultState : '';
  return <LobbyPodPanel>
    <button type="button" className="min-h-[44px] w-full text-left font-bold text-sky-300"
      aria-expanded={open} onClick={() => setOpen(previous => !previous)}>
      {open ? 'Hide Public Poker Nights' : 'Browse Public Poker Nights And Home Games'}
    </button>
    {open && <Directory key={initial} defaultState={initial} near={near} />}
  </LobbyPodPanel>;
}
