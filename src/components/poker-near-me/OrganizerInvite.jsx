import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getAuthUserId, getFreshAccessToken, useAuthUser } from '../../lib/authUtils';
import {
  lookAtOrganizerInvite, organizerAuthLinks, organizerDetails, organizerId, organizerProof,
  organizerSsoUrl, readOrganizerInvite, registrationPath, rememberInvitedEmail,
} from './organizerInviteClient.mjs';

const linkClass = 'sd-button inline-flex items-center justify-center px-4 py-3';
const buttonClass = 'px-4 py-3 disabled:opacity-60';
const text = value => typeof value === 'string' ? value.trim() : '';

function AccountLinks({ id, expired }) {
  const { login, signup } = organizerAuthLinks(id);
  return <>
    <p>Use The Email Address That Received This Invitation. After Signing In, Return To This Tab To Review Your Listing.</p>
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

function SignedOut({ id }) {
  const [seen, setSeen] = useState(null);
  useEffect(() => {
    const op = new AbortController();
    lookAtOrganizerInvite({ id, proof: organizerProof(id, window), signal: op.signal }).then(answer => {
      if (op.signal.aborted || !answer) return;
      rememberInvitedEmail(answer.email, window);
      setSeen(answer);
    });
    return () => op.abort();
  }, [id]);
  return <section className="grid gap-4">
    {seen ? <>
      <Listing invitation={seen} />
      <h2 className="text-xl font-bold">Is This Your Listing?</h2>
      <p>Sign In Or Create A Free Account With {seen.email}. Then Add Your Name And Phone Number, {seen.kind === 'import' ? 'And We Check Your Claim Before Connecting The Listing.' : 'And The Listing Is Yours.'}</p>
    </> : <h1 className="text-2xl font-bold">Your Organizer Invitation</h1>}
    <AccountLinks id={id} />
  </section>;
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
    <p>Continue To Club Commander To Review Your Details, Accept The Terms And Finish Setup. Ownership May Require Additional Verification.</p>
    {path && <button type="button" className={buttonClass + ' sd-primary'} disabled={busy} onClick={openCommander}>
      {busy ? 'Opening Club Commander...' : 'Continue To Club Commander'}
    </button>}
    {failed && <p role="alert">We Could Not Sign You In Automatically. Try Again or{' '}
      <a className="text-sky-300 underline" href={'https://commander.smarter.poker' + path} rel="noreferrer">Open Setup Directly</a>.
    </p>}
    {!path && <p role="alert">The Setup Link Is Unavailable. Reopen Your Invitation Or Contact Support.</p>}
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
    {expired ? <AccountLinks id={id} expired /> : busy ? <p role="status">Checking Invitation...</p> : <>
      <p>Open The Original Invitation Link With The Account That Received It. If The Invitation Expired, Request A New One.</p>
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
        <p>Check That This Is Your Listing Before Continuing. You Can Review Setup In Club Commander Next.</p>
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
            I Am Authorized To Represent This Listing.
          </label>
          {error}
          {uncertain ? recheck : <button type="submit" className={buttonClass} disabled={!!busy || !confirmed}>
            {busy ? 'Confirming...' : 'Accept Invitation'}
          </button>}
        </form>
        {Number.isFinite(expiry) && <p className="text-sm text-slate-300">Invitation Expires {new Date(expiry).toLocaleString()}.</p>}
      </section>}
  </>;
}

export default function OrganizerInvite({ invitationId }) {
  const { user, loading } = useAuthUser();
  const id = organizerId(invitationId);
  return <div className="mx-auto grid max-w-xl gap-4 text-base text-slate-100 [overflow-wrap:anywhere]">
    {!id ? <p role="alert">This Invitation Link Is Incomplete. Open The Original Link You Received.</p> :
      loading ? <p role="status">Checking Your Account...</p> : user?.id ?
        <InvitationSession key={id + ':' + user.id} id={id} userId={user.id} /> :
        <SignedOut id={id} />}
  </div>;
}
