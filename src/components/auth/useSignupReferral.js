import { useEffect, useRef, useState } from 'react';
import {
  formatClubDisplayName,
  formatHostDisplayName,
  formatReferralInputValue,
  linkedSignupReferral,
  requestSignupReferral,
  REFERRAL_DRAFT_KEY,
} from '../../lib/signupReferralEntry.mjs';

/** Keep link inputs locked while the server verifies the owner. Browser storage is only a typing draft. */
export default function useSignupReferral(router, initialReferral = null) {
  const link = linkedSignupReferral(router.query);
  const sourceCode = link?.code || '';
  const [promoFallback, setPromoFallback] = useState('');
  const linkCode = sourceCode === promoFallback ? '' : sourceCode;
  const maybePromo = Boolean(link?.maybePromo);
  const linkKind = link?.kind;
  const seeded = initialReferral?.code ? initialReferral : null;
  const [value, setValue] = useState(seeded?.code || '');
  const [locked, setLocked] = useState(Boolean(seeded));
  const [checked, setChecked] = useState(seeded);
  const [message, setMessage] = useState('');
  const [initializing, setInitializing] = useState(!seeded);
  const generation = useRef(0);
  const latest = useRef(seeded?.code || '');
  const initialDraft = useRef('');
  const lookupFailed = useRef(false);
  const accountBinding = useRef(null);
  const seededCodeRef = useRef(seeded?.code || '');
  const writeDraft = code => {
    try { if (code) sessionStorage.setItem(REFERRAL_DRAFT_KEY, code); else sessionStorage.removeItem(REFERRAL_DRAFT_KEY); } catch { /* optional draft */ }
  };
  const update = raw => {
    const code = String(raw || '').trim().toUpperCase().slice(0, 33);
    latest.current = code;
    ++generation.current;
    setValue(code); setMessage(''); setChecked(null); writeDraft(code);
  };
  function accept(result) {
    const referral = result.referral;
    lookupFailed.current = false;
    if (referral) {
      latest.current = referral.code;
      setValue(referral.code); setChecked(referral); writeDraft(referral.code);
    }
    setLocked(Boolean(result.locked)); setMessage('');
    return referral || null;
  }
  useEffect(() => {
    if (!router.isReady) return;
    let active = true;
    const matchesSeed = Boolean(seededCodeRef.current) && (!sourceCode || sourceCode === seededCodeRef.current);
    if (!matchesSeed) setInitializing(true);
    let draft = '';
    try { draft = sessionStorage.getItem(REFERRAL_DRAFT_KEY) || ''; } catch { /* optional draft */ }
    initialDraft.current = draft;
    if (sourceCode || draft) { latest.current = sourceCode || draft; setValue(latest.current); }
    if (matchesSeed) return () => { active = false; };
    requestSignupReferral(sourceCode ? 'link' : 'read', sourceCode, linkKind)
      .then(result => { if (active && !accountBinding.current) accept(result); })
      .catch(error => {
        if (!active) return;
        if (maybePromo && error.status === 400) {
          lookupFailed.current = false; setPromoFallback(sourceCode); latest.current = draft; setValue(draft); setLocked(false); setMessage('');
          return;
        }
        lookupFailed.current = true; setMessage(error.message);
      })
      .finally(() => { if (active) setInitializing(false); });
    return () => { active = false; };
  }, [router.isReady, sourceCode, linkKind, maybePromo]);

  async function verify(submit = false) {
    if (accountBinding.current) return accountBinding.current;
    if (initializing) throw new Error('Please Wait While Your Invite Code Is Checked');
    const code = latest.current;
    const sequence = ++generation.current;
    if (!code && !linkCode && !lookupFailed.current) return null;
    // Reuse the server-verified, HttpOnly-cookie-locked referral directly so
    // tapping Continue With Facebook/Google never stalls on a redundant fetch.
    if (locked && checked && !lookupFailed.current && (!code || code === checked.code)) {
      return checked;
    }
    const sourceLink = Boolean(linkCode);
    const candidate = locked ? code : (linkCode || code);
    try {
      const result = await requestSignupReferral(!candidate ? 'read' : submit || sourceLink ? 'link' : 'manual', candidate, sourceLink ? linkKind : undefined);
      if (sequence !== generation.current) throw new Error('Your Referral Code Changed. Please Try Again.');
      if (code && !result.referral) throw new Error('Your Referral Code Could Not Be Verified');
      return accept(result);
    } catch (error) {
      if (sequence === generation.current && maybePromo && sourceLink && !locked && error.status === 400) {
        // A temporary lookup outage may have delayed classification of a legacy promo URL.
        lookupFailed.current = false; setPromoFallback(sourceCode); setLocked(false); setChecked(null);
        latest.current = initialDraft.current; setValue(initialDraft.current); setMessage('');
        throw new Error('Your Promo Code Is Ready. Please Continue Again.');
      }
      if (sequence === generation.current) setMessage(error.message);
      throw error;
    }
  }
  const isClubInvite = checked?.kind === 'club';
  const inputDisplayValue = locked || linkCode
    ? formatReferralInputValue(checked, linkCode)
    : value;
  const statusText = message
    || (initializing && linkCode
      ? 'Checking Your Invite…'
      : checked
        ? isClubInvite
          ? `Applied · ${formatClubDisplayName(checked.clubName)} · Host: ${formatHostDisplayName(checked)}`
          : (locked ? 'Applied' : 'Referral Verified') + (checked.alias ? ` · ${checked.alias}` : '')
        : '');
  const field = <div className="bridge-field bridge-referral">
    <label htmlFor="signup-referral-code">{isClubInvite ? 'Club Invite Code' : (locked || linkCode ? 'Referral Code' : 'Referral Code (Optional)')}</label>
    <input id="signup-referral-code" name="referralCode" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
      maxLength={33} value={inputDisplayValue} readOnly={locked || Boolean(linkCode)} aria-invalid={Boolean(message)}
      aria-describedby="signup-referral-status" onChange={event => { if (!locked && !linkCode) update(event.target.value); }}
      onBlur={() => { if (!initializing && !locked && latest.current) verify().catch(() => {}); }} />
    <small id="signup-referral-status" role="status">{statusText}</small>
  </div>;
  return { field, value, locked, initializing, verify, promoFallback, referral: checked, hasInput: Boolean(value || linkCode || lookupFailed.current), clearDraft: () => writeDraft(''),
    showAccountReferral: referral => { if (referral?.code) { accountBinding.current = referral; accept({ referral, locked: true }); } } };
}
