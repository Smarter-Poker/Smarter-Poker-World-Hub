import React, { useState } from 'react';
import { importSafariLocation, parseSafariLocation, safariLocationCode } from '../../../lib/poker-near-me/safariLocation.mjs';

export function installedOnIOS() {
  return typeof window !== 'undefined' && (window.navigator?.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)')?.matches === true);
}

export default function SafariLocation({ onImport, disabled }) {
  const [code, setCode] = useState('');
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');
  const installed = installedOnIOS();

  const locate = () => {
    if (reading || !navigator.geolocation) return;
    setReading(true);
    setMessage('');
    setCode('');
    const failed = () => {
      setReading(false);
      setMessage('Check Safari Website Location Access And Try Again.');
    };
    navigator.geolocation.getCurrentPosition(position => {
      const fresh = safariLocationCode(position);
      if (!fresh) { failed(); return; }
      setCode(fresh);
      setReading(false);
    }, failed, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
  };

  const copy = async () => {
    if (!parseSafariLocation(code)) {
      setMessage('Code Expired. Get Safari GPS Again.');
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setMessage('Copied. Return To The App And Paste In The Location Panel.');
    } catch {
      setMessage('Copy The Digits Above Or Type Them In The App.');
    }
  };

  const apply = () => {
    try {
      onImport(importSafariLocation(code));
    } catch (error) {
      setMessage(error.name === 'Error' ? error.message : 'Enable Website Storage Or Choose A City.');
    }
  };

  return (
    <div className="pnm-console-dialog__content">
      {installed ? <>
        <p className="pnm-console-dialog__copy">
          If GPS Is Blocked, Open Poker Near Me In Safari. Tap The Location Name, Then Get Safari GPS.
          Paste Your Private Code Here Within Five Minutes. This Sets A Fixed Search Point For Up To 24 Hours.
        </p>
        <label className="pnm-console-dialog__field">
          <span className="pnm-console-dialog__label">Safari Location Code</span>
          <input type="text" inputMode="numeric" autoComplete="off" maxLength={40} placeholder="Paste Or Type Your Code"
            disabled={disabled} value={code} onChange={e => { setCode(e.target.value); setMessage(''); }} />
        </label>
        <button type="button" className="pnm-console-cta pnm-console-cta--primary"
          disabled={disabled || !code.trim()} onClick={apply}>Use Fixed Location</button>
      </> : <>
        {!code && <p className="pnm-console-dialog__copy">Need GPS In The Home Screen App? Create A Private Location Code. It Contains Your Coordinates. Keep It Private.</p>}
        <button type="button" className="pnm-console-cta" disabled={reading || disabled || !navigator.geolocation}
          onClick={locate}>{reading ? 'Locating…' : code ? 'Refresh Safari GPS' : 'Get Safari GPS'}</button>
        {code && <>
          <label className="pnm-console-dialog__field">
            <span className="pnm-console-dialog__label">Private Code • Valid Five Minutes</span>
            <input readOnly value={code} onFocus={event => event.currentTarget.select()} autoComplete="off" />
          </label>
          <button type="button" className="pnm-console-cta pnm-console-cta--primary" onClick={copy}>Copy Location Code</button>
        </>}
      </>}
      {message && <p className="pnm-console-dialog__copy" role="status">{message}</p>}
    </div>
  );
}
