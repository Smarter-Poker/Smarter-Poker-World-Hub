import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getAuthUserId, getFreshAccessToken, useAuthUser } from '../../lib/authUtils';
import {
  organizerAuthLinks, organizerDetails, organizerId, organizerProof,
  organizerSsoUrl, readOrganizerInvite, registrationPath,
} from './organizerInviteClient.mjs';

const linkClass = 'sd-button inline-flex items-center justify-center px-4 py-3';
const buttonClass = 'px-4 py-3 disabled:opacity-60';
const text = value => typeof value === 'string' ? value.trim() : '';

function AccountLinks({ id, expired }) {
  const { login, signup } = organizerAuthLinks(id);
  return <>
    <p>Use the email address that received this invitation. After signing in, return to this tab to review your listing.</p>
    <div className="flex flex-wrap gap-3">
      <Link className={linkClass + ' sd-primary'} href={expired ? login + '&authError=session_expired' : login}>Sign In</Link>
      <Link className={linkClass} href={signup}>Create A Smarter.Poker Account</Link>
    </div>
  </>;
}

function Listing({ invitation }) {
  const { listing, kind } = invitation;
  const facts = [
    ['Area', [listing.city, listing.state, listing.country].map(text).filter(Boolean).join(', ')],
    ['Type', text(listing.type)], ['Game', text(listing.game)], ['Stakes', text(listing.stakes)],
    ['Schedule', text(listing.frequency)],
    ['Tables', Number.isInteger(listing.tableCount) && listing.tableCount > 0 ? String(listing.tableCount) : ''],
    ['Website', text(listing.website)],
  ];
  return <header>
    <p className="text-sm font-bold text-sky-300">Poker Near Me</p>
    <h1 className="mt-1 text-2xl font-bold leading-tight text-white">
      {text(listing.name) || (['import', 'group'].includes(kind) ? 'Home Game' : 'Organizer Setup')}
    </h1>
    <dl className="mt-3 grid gap-1 text-sm">
      {facts.filter(([, value]) => value).map(([label, value]) =>
        <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
          <dt className="text-slate-300">{label}</dt><dd className="text-white">{value}</dd>
        </div>)}
    </dl>
  </header>;
}

function ContinueSetup({ id, invite, userId }) {
  const opening = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const group = invite.kind === 'group' && organizerId(invite.listing.groupId);
  const path = registrationPath(id, invite.nextUrl);
  async function openCommander() {
    if (!path || opening.current) return;
    opening.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { getCommanderSsoUrl, isInstalledStandalonePwa } = await import('../../lib/commander/openClubCommander');
      const destination = isInstalledStandalonePwa() ? path :
        organizerSsoUrl(id, invite.nextUrl, userId, await getCommanderSsoUrl());
      if (!destination || getAuthUserId() !== userId) throw new Error('Sign-in unavailable');
      window.location.assign(destination);
    } catch {
      setFailed(true);
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }
  return <section className="grid gap-3" aria-label="Organizer Setup">
    <h2 role="status">Invitation Accepted</h2>
    <p>Continue to Club Commander to review your details, accept the terms and finish setup. Ownership may require additional verification.</p>
    {path && <button type="button" className={buttonClass + ' sd-primary'} disabled={busy} onClick={openCommander}>
      {busy ? 'Opening Club Commander...' : 'Continue To Club Commander'}
    </button>}
    {failed && <p role="alert">We could not sign you in automatically. Try again or{' '}
      <a className="text-sky-300 underline" href={'https://commander.smarter.poker' + path} rel="noreferrer">open setup directly</a>.
    </p>}
    {!path && <p role="alert">The setup link is unavailable. Reopen your invitation or contact support.</p>}
    {group && <Link className={linkClass} href={'/hub/commander/home-games/' + group + '/manage'}>Manage Home Game</Link>}
  </section>;
}

function InvitationSession({ id, userId }) {
  const active = useRef(null);
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState('preview');
  const [notice, setNotice] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [expired, setExpired] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const request = useCallback(async contact => {
    if (active.current) return;
    const op = new AbortController();
    active.current = op;
    setBusy(contact ? 'accept' : 'preview');
    setNotice('');
    try {
      const token = await getFreshAccessToken();
      if (op.signal.aborted) return;
      if (getAuthUserId() !== userId) throw Object.assign(new Error('Account changed'), { status: 401 });
      const answer = await readOrganizerInvite({
        id, token, contact, signal: op.signal, proof: organizerProof(id, window),
      });
      if (op.signal.aborted) return;
      if (getAuthUserId() !== userId) throw Object.assign(new Error('Account changed'), { status: 401 });
      if (answer.status === 'accepted') {
        organizerProof(id, window, true);
        setName('');
        setPhone('');
        setConfirmed(false);
      }
      setInvite(answer);
      setUncertain(false);
    } catch (error) {
      if (op.signal.aborted) return;
      if (error.status === 401) {
        setInvite(null);
        setExpired(true);
        setNotice('Sign in again to review this invitation.');
      } else if (error.confirmedRefusal) {
        if ([403, 404, 409, 410].includes(error.status)) setInvite(null);
        setNotice(error.message || 'Check your invitation and try again.');
      } else if (contact) {
        setUncertain(true);
        setNotice('We could not confirm acceptance. Check the invitation status before submitting again.');
      } else {
        setNotice('We could not check this invitation. Try again when connected.');
      }
    } finally {
      if (active.current === op) {
        active.current = null;
        setBusy('');
      }
    }
  }, [id, userId]);
  useEffect(() => {
    request();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [request]);

  const error = notice && <p role="alert" className="text-red-200">{notice}</p>;
  const recheck = <button type="button" className={buttonClass} disabled={!!busy} onClick={() => request()}>
    {busy ? 'Checking Invitation...' : 'Check Invitation Status'}
  </button>;
  if (!invite) return <section className="grid gap-3">
    <h1 className="text-xl font-bold">Organizer Invitation</h1>
    {error}
    {expired ? <AccountLinks id={id} expired /> : busy ? <p role="status">Checking invitation...</p> : <>
      <p>Open the original invitation link with the account that received it. If the invitation expired, request a new one.</p>
      {recheck}
      <a className={linkClass} href="/auth/login" target="_blank" rel="noopener noreferrer">Switch Account In A New Tab</a>
    </>}
  </section>;

  function submit(event) {
    event.preventDefault();
    if (busy || uncertain) return;
    const details = organizerDetails({ name, phone, confirmed });
    if (!details) return setNotice('Enter your full name, a phone number with 7 to 15 digits and confirm your authority.');
    request(details);
  }
  const expiry = Date.parse(invite.expiresAt);
  return <>
    <Listing invitation={invite} />
    {invite.status === 'accepted' ? <ContinueSetup id={id} invite={invite} userId={userId} /> :
      <section className="grid gap-3" aria-label="Review Your Invitation">
        <h2>Confirm Your Details</h2>
        <p>Check that this is your listing before continuing. You can review setup in Club Commander next.</p>
        <form className="grid min-w-0 gap-4" onSubmit={submit}>
          <label className="grid min-w-0 gap-1">Account Email
            <input className="px-3" type="email" readOnly value={invite.email} autoComplete="off" />
          </label>
          <label className="grid min-w-0 gap-1">Full Name
            <input className="px-3" type="text" autoComplete="name" required minLength={2} maxLength={120}
              value={name} disabled={!!busy || uncertain} onChange={event => setName(event.target.value)} />
          </label>
          <label className="grid min-w-0 gap-1">Phone Number
            <input className="px-3" type="tel" autoComplete="tel" required maxLength={40}
              value={phone} disabled={!!busy || uncertain} onChange={event => setPhone(event.target.value)} />
          </label>
          <label className="flex min-h-[44px] items-center gap-3">
            <input className="h-5 w-5 shrink-0" type="checkbox" required checked={confirmed}
              disabled={!!busy || uncertain} onChange={event => setConfirmed(event.target.checked)} />
            I am authorized to represent this listing.
          </label>
          {error}
          {uncertain ? recheck : <button type="submit" className={buttonClass} disabled={!!busy || !confirmed}>
            {busy ? 'Confirming...' : 'Accept Invitation'}
          </button>}
        </form>
        {Number.isFinite(expiry) && <p className="text-sm text-slate-300">Invitation expires {new Date(expiry).toLocaleString()}.</p>}
      </section>}
  </>;
}

export default function OrganizerInvite({ invitationId }) {
  const { user, loading } = useAuthUser();
  const id = organizerId(invitationId);
  return <div className="mx-auto grid max-w-xl gap-4 text-base text-slate-100 [overflow-wrap:anywhere]">
    {!id ? <p role="alert">This invitation link is incomplete. Open the original link you received.</p> :
      loading ? <p role="status">Checking your account...</p> : user?.id ?
        <InvitationSession key={id + ':' + user.id} id={id} userId={user.id} /> :
        <section className="grid gap-4">
          <h1 className="text-2xl font-bold">Your Organizer Invitation</h1>
          <AccountLinks id={id} />
        </section>}
  </div>;
}
