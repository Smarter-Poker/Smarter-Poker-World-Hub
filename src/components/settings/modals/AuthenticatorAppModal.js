/* ═══════════════════════════════════════════════════════════════════════════
   AUTHENTICATOR APP MODAL (2026-12-11, security wave 2)
   ═══════════════════════════════════════════════════════════════════════════

   The second choice of second factor in Settings > Account Security, beside
   the texted code (TwoFactorAuthModal). A text code can be taken with a SIM
   swap; a code from an authenticator app on the phone cannot.

   TURN ON    the QR code and the manual key (from Supabase Auth, shown once,
              never stored here), then a 6 digit code from the app. The code
              verifies through supabase-js (src/lib/secondFactor/totp.js, the
              Club Arena / Commander module shape), then
              POST /api/auth/mfa/authenticator { action: 'activate' } turns
              two-factor on with it and returns one-time backup codes when it
              is the account's first factor (shown once, stored hashed).
              An account that already has a verified app (set up in Club Arena
              or Commander) only confirms a code.
   REMOVE     needs a current code from the app, or one backup code when the
              phone is gone: POST { action: 'remove' }.

   Look and feel: the exact overlay, panel, buttons, inputs and feedback
   banners of TwoFactorAuthModal, so the two read as one Settings card.
   ═══════════════════════════════════════════════════════════════════════════ */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../../../lib/authUtils';
import {
    CODE_LENGTH,
    findVerifiedTotpFactor,
    groupSecret,
    normalizeCode,
    qrImageSrc,
    startTotpEnrolment,
    verifyTotpCode,
} from '../../../lib/secondFactor/totp';

const BACKUP_CODE_LEN = 8;
const noop = () => {};

async function readJson(res) {
    try {
        const parsed = await res.json();
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
        return {};
    }
}

async function callAuthenticatorRoute(fetchImpl, token, body) {
    const res = await fetchImpl('/api/auth/mfa/authenticator', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    });
    return { res, json: await readJson(res) };
}

/* Shared styles: copied from TwoFactorAuthModal so both modals match. */
// The page font, set here because the overlay sits outside the Settings
// container that carries it (and buttons/inputs never inherit it on their own).
const PAGE_FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const overlayStyle = {
    fontFamily: PAGE_FONT,
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0, 0, 0, 0.9)', zIndex: 1000,
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
};
const panelStyle = {
    background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
    borderRadius: 16, padding: 32, maxWidth: 500, width: '100%',
    maxHeight: '85vh', overflow: 'auto', border: '1px solid rgba(0, 212, 255, 0.2)',
};
const infoBoxStyle = {
    background: 'rgba(0, 212, 255, 0.1)', border: '1px solid rgba(0, 212, 255, 0.3)',
    borderRadius: 12, padding: 20, marginBottom: 20,
};
const activeBoxStyle = {
    background: 'rgba(119, 221, 255, 0.1)', border: '1px solid rgba(119, 221, 255, 0.3)',
    borderRadius: 12, padding: 20, marginBottom: 20, textAlign: 'center',
};
const dangerBoxStyle = { background: 'rgba(255, 71, 87, 0.1)', border: '1px solid rgba(255, 71, 87, 0.3)', borderRadius: 10, padding: 16, marginBottom: 12 };
const codeInputStyle = {
    fontFamily: 'inherit',
    width: '100%', padding: '12px 16px', background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: 8, color: '#fff', fontSize: 16,
    marginBottom: 12, textAlign: 'center', letterSpacing: 4, boxSizing: 'border-box',
};
const primaryButton = (busy) => ({
    fontFamily: 'inherit',
    flex: 1, padding: '12px 24px', background: busy ? '#666' : '#00D4FF', border: 'none', borderRadius: 20,
    color: busy ? '#999' : '#000', fontSize: 14, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer',
});
const secondaryButton = {
    fontFamily: 'inherit',
    flex: 1, padding: '12px 24px', background: 'rgba(255, 255, 255, 0.1)', border: '1px solid rgba(255, 255, 255, 0.2)',
    borderRadius: 20, color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer',
};
const dangerButton = (busy) => ({
    fontFamily: 'inherit',
    flex: 1, padding: '10px', background: busy ? '#999' : '#ff4757', border: 'none', borderRadius: 20,
    color: '#fff', fontSize: 13, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer',
});
const linkButton = { fontFamily: 'inherit', background: 'transparent', border: 'none', color: '#00D4FF', fontSize: 13, cursor: 'pointer', textDecoration: 'underline', padding: 0 };
const feedbackStyle = (type) => ({
    padding: '8px 12px', marginTop: 12,
    background: type === 'success' ? 'rgba(29, 155, 240, 0.15)' : 'rgba(255, 71, 87, 0.15)',
    border: `1px solid ${type === 'success' ? 'rgba(29, 155, 240, 0.3)' : 'rgba(255, 71, 87, 0.3)'}`,
    borderRadius: 8, color: type === 'success' ? '#1D9BF0' : '#ff4757', fontSize: 13,
});

export default function AuthenticatorAppModal({
    onClose, enabled, onChanged, mfa: mfaProp, fetchImpl: fetchProp, tokenProvider = getAccessToken,
}) {
    const close = typeof onClose === 'function' ? onClose : noop;
    const changed = typeof onChanged === 'function' ? onChanged : noop;
    const fetchImpl = fetchProp || ((...args) => fetch(...args));
    const mfaRef = useRef(mfaProp || null);
    const inputRef = useRef(null);
    const initiallyEnabled = useRef(enabled === true);

    /* 'loading' | 'intro' | 'enrol' | 'confirm' | 'done' | 'manage' | 'remove' | 'failed' */
    const [stage, setStage] = useState('loading');
    const [enrolment, setEnrolment] = useState(null);
    const [factorId, setFactorId] = useState(null);
    const [code, setCode] = useState('');
    const [useBackup, setUseBackup] = useState(false);
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const [codes, setCodes] = useState([]);
    const [copied, setCopied] = useState(false);

    const getMfa = useCallback(async () => {
        if (mfaRef.current) return mfaRef.current;
        const { supabase } = await import('../../../lib/supabase');
        mfaRef.current = supabase.auth.mfa;
        return mfaRef.current;
    }, []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (initiallyEnabled.current) { setStage('manage'); return; }
            try {
                const existing = await findVerifiedTotpFactor(await getMfa());
                if (cancelled) return;
                if (existing) { setFactorId(existing.id); setStage('confirm'); } else { setStage('intro'); }
            } catch (_e) {
                if (!cancelled) { setStage('failed'); setFeedback({ type: 'error', message: 'Could Not Read Your Two-Factor Status. Try Again.' }); }
            }
        })();
        return () => { cancelled = true; };
        // Decided once, when the modal opens: turning the app on inside it
        // must not jump from the backup codes to the manage view.
    }, [getMfa]);

    const focusCode = () => setTimeout(() => inputRef.current?.focus(), 50);

    const beginEnrolment = async () => {
        if (busy) return;
        setBusy(true);
        setFeedback(null);
        setCode('');
        try {
            const started = await startTotpEnrolment(await getMfa());
            setEnrolment(started);
            setFactorId(started.factorId);
            setStage('enrol');
            focusCode();
        } catch (_e) {
            setFeedback({ type: 'error', message: 'Authenticator Setup Could Not Start. Try Again.' });
        } finally {
            setBusy(false);
        }
    };

    /* Verify a code with the app, then turn two-factor on with it. */
    const confirmAndActivate = async () => {
        if (busy || !factorId) return;
        setBusy(true);
        setFeedback(null);
        try {
            const verified = await verifyTotpCode(await getMfa(), factorId, code);
            if (!verified.ok) { setFeedback({ type: 'error', message: verified.message }); setCode(''); focusCode(); return; }
            const { res, json } = await callAuthenticatorRoute(fetchImpl, verified.accessToken, { action: 'activate', rememberDevice: true });
            if (!res.ok || json.success === false) {
                setFeedback({ type: 'error', message: typeof json.error === 'string' && json.error ? json.error : 'Two-Factor Could Not Be Turned On. Try Again.' });
                return;
            }
            setCodes(Array.isArray(json.backupCodes) ? json.backupCodes : []);
            setEnrolment(null);
            setCode('');
            setStage('done');
            changed(true);
        } catch (_e) {
            setFeedback({ type: 'error', message: 'We Could Not Reach The Server. Please Try Again.' });
        } finally {
            setBusy(false);
        }
    };

    const removeApp = async () => {
        if (busy) return;
        setBusy(true);
        setFeedback(null);
        try {
            let token;
            const body = { action: 'remove' };
            if (useBackup) {
                const cleaned = String(code).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
                if (cleaned.length !== BACKUP_CODE_LEN) { setFeedback({ type: 'error', message: 'Backup Codes Are 8 Characters.' }); return; }
                body.backupCode = cleaned;
                token = tokenProvider();
            } else {
                const mfa = await getMfa();
                const factor = await findVerifiedTotpFactor(mfa);
                if (!factor) { setFeedback({ type: 'error', message: 'No Authenticator App Is Set Up. Use A Backup Code.' }); return; }
                const verified = await verifyTotpCode(mfa, factor.id, code);
                if (!verified.ok) { setFeedback({ type: 'error', message: verified.message }); setCode(''); focusCode(); return; }
                token = verified.accessToken;
            }
            const { res, json } = await callAuthenticatorRoute(fetchImpl, token, body);
            if (!res.ok || json.success === false) {
                setFeedback({ type: 'error', message: typeof json.error === 'string' && json.error ? json.error : 'The Authenticator App Could Not Be Removed. Try Again.' });
                return;
            }
            setCode('');
            changed(false, { twoFactorOff: json.twoFactorOff === true });
            setFeedback({ type: 'success', message: json.twoFactorOff ? 'Authenticator App Removed. Two-Factor Is Off.' : 'Authenticator App Removed. Text-Message Codes Stay On.' });
            setStage('intro');
        } catch (_e) {
            setFeedback({ type: 'error', message: 'We Could Not Reach The Server. Please Try Again.' });
        } finally {
            setBusy(false);
        }
    };

    const copyCodes = () => {
        try { navigator.clipboard.writeText(codes.join('\n')); } catch (_e) { /* clipboard unavailable */ }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const codeReady = useBackup
        ? String(code).replace(/[^A-Za-z0-9]/g, '').length === BACKUP_CODE_LEN
        : normalizeCode(code).length === CODE_LENGTH;

    const codeField = (onEnter, label) => (
        <input
            ref={inputRef}
            type="text"
            inputMode={useBackup ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            aria-label={label}
            placeholder={useBackup ? 'A1B2C3D4' : '123456'}
            maxLength={useBackup ? 12 : CODE_LENGTH}
            value={code}
            onChange={(e) => setCode(useBackup ? e.target.value : normalizeCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter' && codeReady) onEnter(); }}
            disabled={busy}
            style={codeInputStyle}
        />
    );

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="authenticator-app-title"
            onClick={(e) => { if (e.target === e.currentTarget) close(); }}
            onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
            tabIndex={-1}
            style={overlayStyle}
        >
            <div style={panelStyle} data-testid="authenticator-app-modal">
                <h2 id="authenticator-app-title" style={{ color: '#fff', marginBottom: 16, fontSize: 24 }}>
                    {stage === 'manage' || stage === 'remove' ? 'Authenticator App' : 'Turn On Authenticator App'}
                </h2>
                <p style={{ color: 'rgba(255,255,255,0.7)', marginBottom: 24, fontSize: 14 }}>
                    A 6 Digit Code From An Authenticator App On Your Phone (Google Authenticator, Microsoft
                    Authenticator, 1Password And Others). It Cannot Be Taken By Moving Your Number To Another SIM.
                </p>

                {stage === 'loading' && <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14 }} role="status">Checking Two-Factor...</p>}

                {stage === 'intro' && (
                    <>
                        <div style={infoBoxStyle}>
                            <h3 style={{ color: '#00D4FF', fontSize: 16, marginBottom: 12 }}>How It Works</h3>
                            <ol style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, paddingLeft: 20, margin: 0 }}>
                                <li style={{ marginBottom: 8 }}>Scan The QR Code With Your Authenticator App, Or Type The Key.</li>
                                <li style={{ marginBottom: 8 }}>Enter The 6 Digit Code The App Shows.</li>
                                <li>Save Your Backup Codes. Each Works Once If You Lose Your Phone.</li>
                            </ol>
                        </div>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button type="button" onClick={beginEnrolment} disabled={busy} style={primaryButton(busy)}>
                                {busy ? 'Starting...' : 'Set Up Authenticator App'}
                            </button>
                            <button type="button" onClick={close} style={secondaryButton}>Cancel</button>
                        </div>
                    </>
                )}

                {stage === 'enrol' && enrolment && (
                    <>
                        <div style={{ ...infoBoxStyle, textAlign: 'center' }}>
                            <h3 style={{ color: '#00D4FF', fontSize: 16, marginBottom: 12 }}>Scan With Your Authenticator App</h3>
                            {enrolment.qrCode ? (
                                <img
                                    src={qrImageSrc(enrolment.qrCode)}
                                    alt="Authenticator QR Code"
                                    width={180}
                                    height={180}
                                    style={{ background: '#fff', borderRadius: 8, padding: 8, display: 'block', margin: '0 auto 12px' }}
                                />
                            ) : null}
                            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: '0 0 6px' }}>Or Type This Key</p>
                            <code style={{ display: 'block', color: '#fff', fontSize: 15, letterSpacing: 1, wordBreak: 'break-all', fontFamily: 'monospace' }} data-testid="authenticator-manual-key">
                                {groupSecret(enrolment.secret)}
                            </code>
                        </div>
                        {codeField(confirmAndActivate, 'Code From Your Authenticator App')}
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button type="button" onClick={confirmAndActivate} disabled={busy || !codeReady} style={primaryButton(busy || !codeReady)}>
                                {busy ? 'Verifying...' : 'Verify And Turn On'}
                            </button>
                            <button type="button" onClick={close} style={secondaryButton}>Cancel</button>
                        </div>
                    </>
                )}

                {stage === 'confirm' && (
                    <>
                        <div style={infoBoxStyle}>
                            <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14, margin: 0 }}>
                                Your Account Already Has An Authenticator App (Set Up In Club Arena Or Club Commander).
                                Enter Its Current Code To Use It Here Too.
                            </p>
                        </div>
                        {codeField(confirmAndActivate, 'Code From Your Authenticator App')}
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button type="button" onClick={confirmAndActivate} disabled={busy || !codeReady} style={primaryButton(busy || !codeReady)}>
                                {busy ? 'Verifying...' : 'Verify And Turn On'}
                            </button>
                            <button type="button" onClick={close} style={secondaryButton}>Cancel</button>
                        </div>
                    </>
                )}

                {stage === 'done' && (
                    <div style={activeBoxStyle}>
                        <h3 style={{ color: '#7df', fontSize: 18, marginBottom: 8 }}>Authenticator App Is On</h3>
                        <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, margin: 0 }}>
                            Sign-Ins And Sensitive Actions Now Ask For A Code From Your App. This Device Is Remembered For 30 Days.
                        </p>
                    </div>
                )}

                {stage === 'manage' && (
                    <>
                        <div style={activeBoxStyle}>
                            <h3 style={{ color: '#7df', fontSize: 18, marginBottom: 8 }}>Authenticator App Is On</h3>
                            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, margin: 0 }}>
                                It Is Asked For First When Something Sensitive Needs Confirming.
                            </p>
                        </div>
                        <button type="button" onClick={() => { setStage('remove'); setFeedback(null); setCode(''); focusCode(); }} style={{ ...dangerButton(false), width: '100%', padding: '12px 24px', fontSize: 14, marginBottom: 12 }}>
                            Remove Authenticator App
                        </button>
                    </>
                )}

                {stage === 'remove' && (
                    <div style={dangerBoxStyle}>
                        <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13, marginBottom: 12 }}>
                            {useBackup
                                ? 'Enter One Of Your Backup Codes To Remove The Authenticator App.'
                                : 'Enter A Current Code From Your Authenticator App To Remove It.'}
                        </p>
                        {codeField(removeApp, useBackup ? 'Backup Code' : 'Code From Your Authenticator App')}
                        <div style={{ textAlign: 'center', marginBottom: 12 }}>
                            <button type="button" onClick={() => { setUseBackup((v) => !v); setCode(''); setFeedback(null); focusCode(); }} style={linkButton}>
                                {useBackup ? 'Use A Code From The App' : 'Lost Your Phone? Use A Backup Code'}
                            </button>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button type="button" onClick={removeApp} disabled={busy || !codeReady} style={dangerButton(busy || !codeReady)}>
                                {busy ? 'Removing...' : 'Remove'}
                            </button>
                            <button type="button" onClick={() => { setStage('manage'); setCode(''); setUseBackup(false); setFeedback(null); }} style={{ ...secondaryButton, padding: '10px', fontSize: 13 }}>
                                Keep It
                            </button>
                        </div>
                    </div>
                )}

                {(stage === 'done' || stage === 'manage' || stage === 'failed') && (
                    <button type="button" onClick={close} style={{ ...secondaryButton, width: '100%', borderRadius: 8 }}>Close</button>
                )}

                {feedback && feedback.message && (
                    <div style={feedbackStyle(feedback.type)} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</div>
                )}

                {codes.length > 0 && (
                    <div style={{ background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.25)', borderRadius: 12, padding: 20, marginTop: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <h4 style={{ color: '#00D4FF', fontSize: 14, fontWeight: 700, margin: 0 }}>Backup Codes</h4>
                            <button
                                type="button"
                                onClick={copyCodes}
                                style={{ padding: '4px 12px', background: copied ? 'rgba(29, 155, 240, 0.2)' : 'rgba(0, 212, 255, 0.15)', border: `1px solid ${copied ? 'rgba(29, 155, 240, 0.4)' : 'rgba(0, 212, 255, 0.3)'}`, borderRadius: 20, color: copied ? '#1D9BF0' : '#00D4FF', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                            >
                                {copied ? 'Copied!' : 'Copy All'}
                            </button>
                        </div>
                        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, marginBottom: 12 }}>
                            Shown Once. Save These Somewhere Safe. Each Works Once, Is {BACKUP_CODE_LEN} Characters Long,
                            And Gets You In If You Lose Your Phone.
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                            {codes.map((c, i) => (
                                <div key={i} style={{ padding: '6px 10px', background: 'rgba(0,0,0,0.3)', borderRadius: 6, color: '#fff', fontSize: 13, fontFamily: 'monospace', textAlign: 'center' }}>{c}</div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
