import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { adminFetch, buildAdminMfaHref, copyTextWithFallback } from '../../lib/admin/adminClientFetch';
import { handleSearchInputEscape } from '../../lib/searchInputHardening.mjs';
import OrganizerContacts from './OrganizerContacts';
import styles from './OrganizerInvites.module.css';

const kinds = {
  venue: 'Venues, Casinos And Clubs',
  lead: 'Captured Leads',
  social: 'Social Leads',
  group: 'Existing Home Games',
  import: 'Imported Home Games',
};
const api = '/api/admin/organizer-invites';
const back = '/admin/venue-reports#organizer-invites';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const isTargetId = (kind, q) =>
  typeof q === 'string' && (kind === 'venue' ? /^[1-9][0-9]{0,9}$/.test(q) : uuid.test(q));
const claimLink = (id, code) =>
  'https://smarter.poker/hub/poker-near-me/claim-venue?organizer=' + id + '#proof=' + code;

function createAttempt(signature) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const code = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return { signature, requestId: crypto.randomUUID(), code };
}

function canCopy(row) {
  const invite = row?.invitation;
  return !row?.blocked && invite?.status === 'pending' && uuid.test(invite.id) &&
    Boolean(invite.email) && Date.parse(invite.expiresAt) > Date.now();
}

async function request(params, body, endpoint = api) {
  const { response, redirected } = await adminFetch(body ? endpoint : endpoint + '?' + new URLSearchParams(params), {
    redirectPath: back,
    cache: 'no-store',
    ...(body && {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}),
  });
  if (!response || redirected) throw Error();
  const json = await response.json();
  if (response.status === 403 && (json?.requiresMfa || json?.code === 'mfa_required')) {
    throw Object.assign(Error(), { mfa: buildAdminMfaHref(json.requiresEnrollment, back) });
  }
  if (!response.ok || json?.success !== true) {
    throw Object.assign(Error(), { refusal: response.status < 500 && typeof json?.error === 'string' ? json.error : '' });
  }
  return json;
}

async function lookup(params) {
  const result = await request(params);
  if (!Array.isArray(result.rows) || result.rows.some(row => !row?.id)) throw Error();
  // Numeric venue IDs can also match digits in another venue's name.
  if (isTargetId(params.kind, params.q)) {
    return { ...params, rows: result.rows.filter(row => row.id === params.q.toLowerCase()), hasMore: false };
  }
  return { ...params, rows: result.rows, hasMore: !!result.hasMore };
}

function VerifyOrganizer({row, kind, busy, onSubmit, cancel}) {
  const [email, setEmail] = useState(row.email || '');
  const [evidence, setEvidence] = useState('');
  const [verified, setVerified] = useState(false);
  const attempt = useRef(null);
  function submit(event) {
    event.preventDefault();
    if (busy || !verified || evidence.trim().length < 10 || !email.trim()) return;
    const payload = {action:'issue', kind, id:row.id, email:email.trim().toLowerCase(), evidence:evidence.trim(), verified};
    // A lost response does not mean the invitation was not issued.
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = createAttempt(signature);
    onSubmit({...payload, requestId:attempt.current.requestId, code:attempt.current.code});
  }
  return <form onSubmit={submit} className={styles.verify}>
    <label>Organizer Email
      <input type="email" required maxLength={254} autoComplete="off" spellCheck={false}
        value={email} readOnly={Boolean(row.email) && (kind === 'lead' || kind === 'group')} disabled={busy} onChange={e => { setEmail(e.target.value); setVerified(false); }} />
    </label>
    <label>How Did You Verify This Organizer And Email?
      <textarea rows={3} autoComplete="off" placeholder="Record The Independent Check And Date. Leave Out Private Documents And Passwords."
        required minLength={10} maxLength={500} value={evidence} disabled={busy}
        onChange={e => { setEvidence(e.target.value); setVerified(false); }} />
    </label>
    {kind === 'venue' && <p>Acceptance Grants Management Of This Venue In Club Commander.</p>}
    <label className={styles.check}>
      <input type="checkbox" required checked={verified} disabled={busy} onChange={e => setVerified(e.target.checked)} />
      I Independently Verified This Organizer And Email, And Approve Them As Owner. I Am Not The Recipient.
    </label>
    <div className={styles.actions}>
      <button type="submit" className={styles.primary} disabled={busy || !verified || !email.trim() || evidence.trim().length < 10}>Create Invitation</button>
      <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

export default function OrganizerInvites({initialKind, initialId}) {
  const [kind, setKind] = useState(typeof initialKind === 'string' && Object.hasOwn(kinds, initialKind) ? initialKind : 'venue');
  const [query, setQuery] = useState(isTargetId(kind, initialId) ? initialId : '');
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState(null);
  const [feedbackId, setFeedbackId] = useState(null);
  const lock = useRef(false);
  const details = useRef(null);
  // Keep proof out of the staff page, its navigation history and browser storage.
  const issued = useRef(null);
  const [copyId, setCopyId] = useState(null);
  function forget() {
    issued.current = null;
    setCopyId(null);
  }
  useEffect(() => {
    function hide() { forget(); setExpanded(false); if (details.current) details.current.open = false; }
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);

  useEffect(() => {
    if (details.current && (initialKind || window.location.hash === '#organizer-invites')) {
      details.current.open = true;
    }
  }, [initialKind]);

  async function run(work, fallback, target = null) {
    if (lock.current) return;
    lock.current = true;
    setFeedbackId(target);
    setBusy(true);
    setProblem(null);
    setNote('');
    try {
      await work();
    } catch (error) {
      setProblem(error.mfa ? { message: 'Verify Your Staff Account To Continue.', mfa:error.mfa }
        : { message: error.refusal || fallback });
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  function search(page = 0) {
    return run(async () => {
      forget();
      setEditing(null);
      setData(null);
      setData(await lookup({ kind, q: query.trim(), page }));
    }, 'Could Not Load Records. Search Again.');
  }

  function update(row, invitation) {
    setData(old => old && ({ ...old, rows:old.rows.map(item => item.id === row.id ? {...item, invitation} : item) }));
    setEditing(null);
  }

  function issue(row, body) {
    return run(async () => {
      const result = await request(data, body);
      if (!uuid.test(result.id) || result.link !== claimLink(result.id, body.code) || !(Date.parse(result.expiresAt) > Date.now())) throw Error();
      if (details.current?.open) {
        issued.current = { id:result.id, link:result.link };
        setCopyId(result.id);
      }
      update(row, {id:result.id, status:'pending', email:body.email, expiresAt:result.expiresAt});
      setNote('Invitation Created. Nothing Was Sent.');
    }, 'Creation Unconfirmed. Retry The Same Details Or Search Again To Check Status.', row.id);
  }

  function copy(row, withText) {
    return run(async () => {
      // Never use a recipient or invitation cached before a staff change or claim.
      const fresh = await lookup({kind, q:row.id, page:0});
      const match = fresh.rows.find(item => item.id === row.id);
      if (!canCopy(match) || issued.current?.id !== row.invitation.id || match.invitation.id !== row.invitation.id || match.invitation.email !== row.invitation.email) {
        forget();
        setData(null);
        throw Error();
      }
      const link = issued.current.link;
      const message = 'Your personal Poker Near Me invitation is ready. Keep this link private. Sign in or create a Smarter.Poker account using the email that received this invitation. Review the prefilled details before continuing.\n\n' + link;
      if (!await copyTextWithFallback(withText ? message : link)) {
        setProblem({message:'Clipboard Unavailable. Allow Clipboard Access And Try Again.'});
        return;
      }
      setNote((withText ? 'Invitation' : 'Link') + ' Copied. Nothing Was Sent.');
    }, 'Could Not Verify The Current Invitation. Search Again Before Copying.', row.id);
  }

  function revoke(row) {
    return run(async () => {
      const result = await request(data, {action:'revoke', id:row.invitation.id});
      if (result.id !== row.invitation.id) throw Error();
      if (issued.current?.id === row.invitation.id) forget();
      update(row, {...row.invitation, status:'revoked'});
      setNote('Invitation Revoked.');
    }, 'Revocation Unconfirmed. Search Again To Check Status.', row.id);
  }

  function reset() {
    forget();
    setData(null);
    setEditing(null);
    setNote('');
    setProblem(null);
  }

  // Keep results beside the affected row, even at the bottom of a long page.
  const feedback = <>
    <div role="status">{busy ? 'Checking…' : note}</div>
    {problem && <p role="alert">{problem.message} {problem.mfa && <Link href={problem.mfa}>Complete Verification</Link>}</p>}
  </>;

  return <details id="organizer-invites" ref={details} className={styles.panel}
    onToggle={event => {
      setExpanded(event.currentTarget.open);
      if (!event.currentTarget.open) { forget(); setEditing(null); setNote(''); }
      else if (!data && !busy) search();
    }}>
    <summary>Organizer Invitations</summary>
    <p>Prepare A Private Claim Link. Deliver It Only To The Independently Verified Email. Never Share It With Anyone Else. No Messages Are Sent Here.</p>
    <form className={styles.filters} onSubmit={e => { e.preventDefault(); search(); }}>
      <label>Record Type
        <select value={kind} disabled={busy} onChange={e => {reset(); setKind(e.target.value); setQuery('');}}>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Name Or Record ID
        <input type="search" autoComplete="off" spellCheck={false} maxLength={100} placeholder="All Records"
          value={query} disabled={busy} onChange={e => {reset(); setQuery(e.target.value);}}
          onKeyDown={e => handleSearchInputEscape(e, query, () => {reset(); setQuery('');})} />
      </label>
      <button type="submit" disabled={busy} className={styles.primary}>Find Records</button>
    </form>
    {kind === 'group' && <p>Only The Current Owner Can Continue. An Invitation Cannot Transfer A Group.</p>}
    {(!data || !feedbackId) && feedback}
    {data && !data.rows.length && <p>No Matching Records.</p>}
    {data?.rows.map(row => {
      const invite = row.invitation;
      const pending = invite?.status === 'pending';
      const active = editing === row.id;
      return <article key={row.id}>
        <div className={styles.line}>
          <strong>{row.name || 'Unnamed Record'}</strong>
          <span>{[row.city,row.state].filter(Boolean).join(', ')}</span>
        </div>
        <small>{row.id}</small>
        {expanded && !row.blocked && invite?.status !== 'accepted' && ['venue','lead','social'].includes(kind) &&
          <OrganizerContacts key={kind + row.id} kind={kind} id={row.id} request={request} />}
        {row.id === feedbackId && feedback}
        {row.blocked && <p>{row.blocked}</p>}
        {invite && <p><span className={styles.status}>{invite.status}</span> · {invite.email}{pending && ' · Expires ' + new Date(invite.expiresAt).toLocaleString()}</p>}
        {pending ? <div className={styles.actions}>
          {canCopy(row) && copyId === invite.id ? <>
            <p>Copy Now. Searching, Closing This Panel Or Creating Another Invitation Clears The Link.</p>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => copy(row,true)}>Copy Invitation</button>
            <button type="button" disabled={busy} onClick={() => copy(row,false)}>Copy Link</button>
          </> : !row.blocked && <p>Private Link Unavailable. Revoke And Reissue If Needed.</p>}
          {active ? <>
            <button type="button" disabled={busy} onClick={() => revoke(row)}>Confirm Revocation</button>
            <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
          </> : <button type="button" disabled={busy} onClick={() => setEditing(row.id)}>Revoke</button>}
        </div> : !row.blocked && (!invite || ['revoked','expired'].includes(invite.status)) && (
          active ? <VerifyOrganizer row={row} kind={kind} busy={busy} onSubmit={body => issue(row, body)} cancel={() => setEditing(null)} />
            : <button type="button" disabled={busy} onClick={() => {setEditing(row.id); setNote(''); setProblem(null);}}>Prepare Invitation</button>
        )}
      </article>;
    })}
    {data && (data.page > 0 || data.hasMore) && <div className={styles.actions}>
      <button type="button" disabled={busy || !data.page} onClick={() => search(data.page - 1)}>Previous Page</button>
      <span>Page {data.page + 1}</span>
      <button type="button" disabled={busy || !data.hasMore} onClick={() => search(data.page + 1)}>Next Page</button>
    </div>}
  </details>;
}
