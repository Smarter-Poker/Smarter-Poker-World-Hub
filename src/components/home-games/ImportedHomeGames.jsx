import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import SuggestHomeGame from './SuggestHomeGame';
import PokerIdentityMark from '../poker-near-me/PokerIdentityMark';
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
function Organizer({ contact }) {
  const page = safePage(contact?.url);
  const phone = phoneLabel(contact?.phone);
  const email = /^[^@\s?&]+@[^@\s?&]+$/.test(contact?.email || '') ? contact.email : null;
  if (!page && !phone && !email) return null;
  const link = 'inline-flex min-h-[44px] items-center font-semibold text-sky-300 underline';
  return <p className="flex flex-wrap items-center gap-x-4">
    <span>{contact.organizer}</span>
    {phone && <a className={link} href={'tel:' + contact.phone}>Call {phone}</a>}
    {email && <a className={link} href={'mailto:' + email}>{email}</a>}
    {page && <a className={link} href={page} target="_blank" rel="noopener noreferrer nofollow">Organizer Page<span className="sr-only"> For {contact.organizer}, Opens In A New Tab</span></a>}
  </p>;
}

function ListingCard({ row, detail = false }) {
  const starts = localDate(row.starts_at, true);
  const seen = localDate(row.last_seen_at, false);
  const freshness = importFreshness(row.last_seen_at);
  return <article className="grid min-w-0 gap-1 border-b border-slate-600 py-3 text-sm text-slate-200 [overflow-wrap:anywhere]">
    <div className="flex min-w-0 items-center gap-3">
      <PokerIdentityMark src={row.contact?.logo} name={row.contact?.organizer} size={detail ? 80 : 56} />
      <div className="min-w-0">
        <p className="font-bold text-sky-300">Unclaimed · {[row.city, row.state, row.country].filter(v => typeof v === 'string' && v).join(', ')}{Number.isInteger(row.miles) && ' · ' + row.miles + ' Mi'}</p>
        <h2 className="text-lg font-bold text-white">{row.name}</h2>
      </div>
    </div>
    <p>{[row.game_type, row.stakes, row.frequency?.replace(/^./, letter => letter.toUpperCase())].filter(Boolean).join(' · ')}</p>
    {starts && <p>Advertised Start · {starts}</p>}
    <Organizer contact={row.contact} />
    {ASK_FIRST[row.contact?.kind] && <p>{ASK_FIRST[row.contact.kind]}</p>}
    {freshness && <p className="text-slate-300" title={'Ad Last Seen ' + seen}>
      {freshness.aging && <strong className="text-white">Needs Confirmation · </strong>}Ad {freshness.label}
    </p>}
    {!detail && <Link href={listingPath(row.id)} prefetch={false}
      className="inline-flex min-h-[44px] items-center font-semibold text-sky-300 underline">
      View, Claim Or Report<span className="sr-only"> {row.name}</span>
    </Link>}
  </article>;
}

function ListingRequest({ id, userId, onUnavailable }) {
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
    {sent.claim && <p role="status">Claim Submitted For Review. Ownership Is Pending.</p>}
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
  const { reply, refresh } = useListings(validId(id) ? new URLSearchParams({ id }).toString() : '');
  if (!validId(id) || (reply?.rows && (reply.rows.length !== 1 || reply.rows[0].id !== id))) {
    return <p role="status">This Listing Is No Longer Available.</p>;
  }
  return <LobbyPodPanel>
    <Status reply={reply} refresh={refresh} />
    {reply?.rows && <>
      <ListingCard row={reply.rows[0]} detail />
      <p className="py-3 text-sm">The Host Has Not Confirmed The Schedule Or Seat Availability.</p>
      <ListingRequest key={id + ':' + userId} id={id} userId={userId} onUnavailable={refresh} />
    </>}
  </LobbyPodPanel>;
}

function Directory({ defaultState, near }) {
  const [invalid, setInvalid] = useState(false);
  const [city, setCity] = useState('');
  const [state, setState] = useState(defaultState);
  const [day, setDay] = useState('');
  const [all, setAll] = useState(false);
  const [filters, setFilters] = useState({ state: defaultState, city: '', day: '', all: false, offset: 0 });
  const from = coarsePoint(near);
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(filters.offset) });
  if (filters.state) params.set('state', filters.state);
  if (filters.city) params.set('city', filters.city);
  if (filters.day) params.set('day', filters.day);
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
    setFilters({ state, city: city.trim(), day, all, offset: 0 });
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
      </div>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" className="h-5 w-5" checked={all} onChange={e => setAll(e.target.checked)} />
        Include Games With No Phone Or Email
      </label>
      {invalid && <p role="alert">Enter Just The City Name. Leave Out ZIP Codes And Addresses.</p>}
      <div className="pnm-lobby-pod__actions"><LobbyPodAction type="submit">Find Games</LobbyPodAction></div>
    </form>
    <SuggestHomeGame defaultState={defaultState} />
    <Status reply={reply} refresh={refresh} />
    {reply?.rows && <>
      <p role="status">{reply.rows.length ? (reply.total == null ? '' : reply.total.toLocaleString('en-US') + (reply.total === 1 ? ' Game' : ' Games') + (filters.all ? '' : ' With A Phone Or Email') + ' · ')
        + 'Page ' + (1 + filters.offset / PAGE_SIZE) + (reply.total == null ? '' : ' Of ' + Math.ceil(reply.total / PAGE_SIZE)) : 'No Games Found Here Yet'}
        {' · '}{[filters.city, filters.state].filter(Boolean).join(', ') || (from ? 'Nearest First' : 'All Locations')}{filters.day && ' · ' + filters.day}</p>
      {reply.rows.map(row => <ListingCard key={row.id} row={row} />)}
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
