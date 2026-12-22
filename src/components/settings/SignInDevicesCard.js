/* ═══════════════════════════════════════════════════════════════════════════
   WHERE YOU'RE SIGNED IN + SIGN OUT EVERYWHERE (2026-12-11, player protection)
   ═══════════════════════════════════════════════════════════════════════════

   Settings > Account. Lists the browsers this account has signed in from
   (GET /api/auth/sign-in-devices: the server's own record, this browser
   first, "Signed In" read from the account's live sessions) and offers Sign
   Out Everywhere (POST /api/auth/sign-out-everywhere, which ends every
   session of the account and raises the second-factor proof epoch), then
   signs this browser out through the page's own logout.

   Every new-sign-in notice links here with ?protect=sign-out-everywhere,
   which opens the confirmation straight away. It never signs out by itself:
   a link alone must not be able to sign a player out.

   Same thin card, row and button styles as the rest of Settings; no new
   visual language. Title Case copy, Central time.
   ═══════════════════════════════════════════════════════════════════════════ */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import styles from './settingsStyles';
import { describeRefusal } from '../../lib/refusedRequest.mjs';

const DANGER = '#ff4757';

function whenText(iso) {
    if (!iso) return 'Unknown';
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return 'Unknown';
    const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
    if (minutes < 1) return 'Just Now';
    if (minutes < 60) return `${minutes} Minute${minutes === 1 ? '' : 's'} Ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} Hour${hours === 1 ? '' : 's'} Ago`;
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }).format(at);
    const time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at);
    return `${day} At ${time}`;
}

async function readJson(res) {
    try {
        const parsed = await res.json();
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
        return {};
    }
}

function statusText(device) {
    if (device.signedIn === true) return 'Signed In';
    if (device.signedIn === false) return 'Signed Out';
    return null;
}

export default function SignInDevicesCard({ onSignedOutEverywhere, openConfirm = false }) {
    const [devices, setDevices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [confirming, setConfirming] = useState(Boolean(openConfirm));
    const [working, setWorking] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const cardRef = useRef(null);

    const load = useCallback(async () => {
        const token = getAccessToken();
        if (!token) { setLoading(false); return; }
        setLoading(true);
        setLoadError(false);
        try {
            // Name this browser first (never a notice: 'seen' is not a sign-in),
            // so the list can mark "This Device".
            await fetch('/api/auth/sign-in-device', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ reason: 'seen' }),
            }).catch(() => null);
            const res = await fetch('/api/auth/sign-in-devices', {
                credentials: 'same-origin',
                headers: { Authorization: `Bearer ${token}` },
            });
            const json = await readJson(res);
            if (!res.ok || !Array.isArray(json.devices)) { setLoadError(true); return; }
            setDevices(json.devices);
        } catch (_e) {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        if (openConfirm) {
            setConfirming(true);
            try { cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_e) { /* old browsers */ }
        }
    }, [openConfirm]);

    const signOutEverywhere = async () => {
        if (working) return;
        setWorking(true);
        setFeedback(null);
        try {
            const res = await fetch('/api/auth/sign-out-everywhere', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                body: '{}',
            });
            const json = await readJson(res);
            if (!res.ok || json.success !== true) {
                setFeedback({
                    type: 'error',
                    message: res.status === 429
                        ? describeRefusal(res, json, { lead: 'Too Many Attempts.' }).message
                        : (typeof json.error === 'string' && json.error) || 'We Could Not Sign You Out Everywhere. Please Try Again.',
                });
                setWorking(false);
                return;
            }
            setFeedback({ type: 'success', message: 'Signed Out Everywhere. Signing Out This Device...' });
            if (typeof onSignedOutEverywhere === 'function') await onSignedOutEverywhere();
        } catch (_e) {
            setFeedback({ type: 'error', message: 'We Could Not Reach The Server. Please Try Again.' });
            setWorking(false);
        }
    };

    return (
        <div ref={cardRef} style={styles.card} id="where-you-are-signed-in" data-testid="sign-in-devices-card">
            <h3 style={styles.cardTitle}>{"Where You're Signed In"}</h3>

            {loading ? (
                <div style={styles.settingDesc}>Loading Devices...</div>
            ) : loadError ? (
                <div style={styles.settingDesc}>
                    We Could Not Load Your Devices.{' '}
                    <button type="button" onClick={load} style={{ background: 'none', border: 'none', color: '#00D4FF', cursor: 'pointer', padding: 0, fontSize: 13 }}>
                        Try Again
                    </button>
                </div>
            ) : devices.length === 0 ? (
                <div style={styles.settingDesc}>No Devices Recorded Yet. Each Browser Is Listed Here After It Signs In.</div>
            ) : (
                <div style={{ marginBottom: 12 }}>
                    {devices.map((device) => {
                        const status = statusText(device);
                        return (
                            <div key={device.id} style={styles.settingRow}>
                                <div style={styles.settingInfo}>
                                    <span style={styles.settingLabel}>
                                        {device.label || 'Unknown Device'}
                                        {device.thisDevice && (
                                            <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: '#00D4FF' }}>This Device</span>
                                        )}
                                    </span>
                                    <span style={styles.settingDesc}>
                                        Last Active {whenText(device.lastSeenAt)}
                                    </span>
                                </div>
                                {status && (
                                    <span style={{ fontSize: 12, fontWeight: 600, color: device.signedIn ? '#31A24C' : 'rgba(255,255,255,0.45)', whiteSpace: 'nowrap', marginLeft: 12 }}>
                                        {status}
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {!confirming ? (
                <button
                    type="button"
                    onClick={() => { setConfirming(true); setFeedback(null); }}
                    style={{ ...styles.secondaryButton, color: DANGER, borderColor: 'rgba(255, 71, 87, 0.35)', marginTop: 8 }}
                    data-testid="sign-out-everywhere"
                >
                    Sign Out Everywhere
                </button>
            ) : (
                <div style={{ background: 'rgba(255, 71, 87, 0.08)', border: '1px solid rgba(255, 71, 87, 0.3)', borderRadius: 8, padding: 16, marginTop: 8 }} role="alertdialog" aria-label="Sign Out Everywhere">
                    <p style={{ color: '#fff', fontSize: 14, fontWeight: 600, margin: '0 0 6px' }}>Sign Out Of Every Device?</p>
                    <p style={{ ...styles.settingDesc, margin: '0 0 12px', lineHeight: 1.5 }}>
                        Every Phone, Tablet And Computer Signed In To Your Account Is Signed Out, This One Included,
                        And No Device Stays Trusted For Two-Factor. If You Did Not Sign In Somewhere, Change Your
                        Password Next.
                    </p>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button
                            type="button"
                            onClick={signOutEverywhere}
                            disabled={working}
                            data-testid="confirm-sign-out-everywhere"
                            style={{ ...styles.secondaryButton, marginBottom: 0, textAlign: 'center', flex: 1, background: working ? 'rgba(255,255,255,0.1)' : DANGER, borderColor: DANGER, fontWeight: 600, cursor: working ? 'wait' : 'pointer' }}
                        >
                            {working ? 'Signing Out...' : 'Yes, Sign Out Everywhere'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirming(false)}
                            disabled={working}
                            style={{ ...styles.secondaryButton, marginBottom: 0, textAlign: 'center', flex: 1 }}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            {feedback && (
                <div role="status" style={{ marginTop: 10, fontSize: 13, color: feedback.type === 'success' ? '#31A24C' : DANGER }}>
                    {feedback.message}
                </div>
            )}
        </div>
    );
}
