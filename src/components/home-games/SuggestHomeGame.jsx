import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import { LobbyPodAction, LobbyPodField, PNM_US_STATE_CODES } from '../poker-near-me/lobby/LobbyPodConsole';

const EMPTY = { url: '', kind: 'home', city: '' };

export default function SuggestHomeGame({ defaultState = '' }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState({ ...EMPTY, state: defaultState });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const signedIn = open && Boolean(getAuthUserId());
  const change = key => event => {
    setFields(old => ({ ...old, [key]: event.target.value }));
    setSent(false);
    setError('');
  };
  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const token = getAccessToken();
    if (!token) { setError('Your Session Ended. Sign In Again.'); return; }
    pending.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/public/home-games/suggest', {
        method: 'POST', signal: controller.signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, url: fields.url.trim(), city: fields.city.trim() }),
      });
      const data = await response.json();
      if (response.ok && data?.success === true) {
        setSent(true);
        setFields(old => ({ ...EMPTY, state: old.state }));
      } else {
        setError(typeof data?.error === 'string' ? data.error : 'We Could Not Confirm Your Suggestion. Try Again.');
      }
    } catch {
      setError('We Could Not Confirm Your Suggestion. Your Entries Are Still Here.');
    } finally {
      clearTimeout(timer);
      pending.current = false;
      setBusy(false);
    }
  }
  return <div className="grid min-w-0 gap-3">
    <LobbyPodAction variant="secondary" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      Suggest A Public Game Or League
    </LobbyPodAction>
    {open && !signedIn && <Link className="inline-flex min-h-[44px] items-center text-sky-300 underline"
      href={'/auth/login?redirect=' + encodeURIComponent('/hub/home-games')}>Sign In To Suggest A Game</Link>}
    {signedIn && <form onSubmit={submit} className="grid min-w-0 gap-3">
      <LobbyPodField label="Public Web Page">
        <input type="url" className="text-base" value={fields.url} required maxLength={500} disabled={busy} autoComplete="off"
          placeholder="https://" onChange={change('url')} />
      </LobbyPodField>
      <LobbyPodField label="Type">
        <select value={fields.kind} disabled={busy} onChange={change('kind')}>
          <option value="home">Home Game</option>
          <option value="league">Poker League</option>
        </select>
      </LobbyPodField>
      <div className="pnm-lobby-pod__field-row">
        <LobbyPodField label="City">
          <input className="text-base" value={fields.city} required maxLength={60} disabled={busy} autoComplete="off" onChange={change('city')} />
        </LobbyPodField>
        <LobbyPodField label="State">
          <select value={fields.state} required disabled={busy} onChange={change('state')}>
            <option value="">Choose A State</option>
            {PNM_US_STATE_CODES.map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        </LobbyPodField>
      </div>
      <p className="text-sm">Share Only A Page Anyone Can Open. Leave Out Addresses, Contact Details And Invite Links. Staff Review Every Suggestion Before Anything Is Listed.</p>
      <div className="pnm-lobby-pod__actions">
        <LobbyPodAction type="submit" disabled={busy}>{busy ? 'Sending...' : 'Send Suggestion'}</LobbyPodAction>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
    {sent && <p role="status">Suggestion Sent For Review. It Is Not Listed Yet.</p>}
  </div>;
}
