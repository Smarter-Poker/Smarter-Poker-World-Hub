import { useCallback, useEffect, useRef, useState } from 'react';
import { TriviaGlassAction } from './console/TriviaConsole';
import { authedFetch } from '../../lib/authUtils';
import {
    enablePush,
    hasLocalSubscription,
    isIos,
    isIosStandalonePwa,
    isWebPushSupported,
    notificationPermission,
} from '../../lib/push-client';

export default function NightlyReminderButton({
    tournamentId = null,
    tournament = null,
    reminderTimeLabel = '',
    signedIn = false,
    entered = false,
    onSignIn,
    // Optional wording for a reminder aimed at a later event (the knocked-out
    // "Remind Me Tomorrow"); the toggle and its contract are unchanged.
    offLabel = '',
    onLabel = '',
}) {
    const isMatinee = tournament?.localStartTime === '13:00'
        || String(tournament?.scheduleKey || '').startsWith('matinee:');
    const slotReminderTime = isMatinee ? '12:57 PM CT' : (reminderTimeLabel || '7:57 PM CT');
    const slotName = isMatinee ? 'Trivia Matinee' : 'Nightly';
    const isDefaultReminderTime = slotReminderTime === '7:57 PM CT';
    const [optedIn, setOptedIn] = useState(false);
    const [loading, setLoading] = useState(false);
    const [pending, setPending] = useState(false);
    const [statusNote, setStatusNote] = useState('');
    const [statusIsError, setStatusIsError] = useState(false);
    const [pushSupported, setPushSupported] = useState(false);
    const [needsIosInstall, setNeedsIosInstall] = useState(false);
    const [pushPermission, setPushPermission] = useState('unsupported');
    const [devicePushSubscribed, setDevicePushSubscribed] = useState(false);
    const [pushPending, setPushPending] = useState(false);
    const [pushErrorNote, setPushErrorNote] = useState('');
    const requestIdRef = useRef(0);
    // Entered Nightly players are automatically enrolled for the 7:57 PM CT
    // 3-minute reminder and every live-round push (trivia_dispatch_nightly_reminders_v1
    // and trg_trivia_tournament_round_live_push). Treat entered as armed so the
    // UI immediately reflects active alerts and surfaces Enable Device Push Alerts.
    const effectiveOptedIn = Boolean(entered || optedIn);

    const loadStatus = useCallback(async (signal) => {
        const requestId = ++requestIdRef.current;
        setStatusNote('');
        setStatusIsError(false);
        setPushErrorNote('');
        if (!signedIn) {
            setOptedIn(false);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const qs = tournamentId ? `?tournamentId=${encodeURIComponent(tournamentId)}` : '';
            const response = await authedFetch(`/api/trivia/nightly-reminder${qs}`, { method: 'GET', signal });
            const payload = await response.json().catch(() => ({}));
            if (signal?.aborted || requestIdRef.current !== requestId) return;
            if (response.ok && payload?.success) {
                setOptedIn(Boolean(payload.optedIn));
            }
        } catch (err) {
            if (err?.name === 'AbortError' || signal?.aborted || requestIdRef.current !== requestId) return;
            // Non-blocking status check
        } finally {
            if (!signal?.aborted && requestIdRef.current === requestId) {
                setLoading(false);
            }
        }
    }, [signedIn, tournamentId]);

    useEffect(() => {
        const controller = new AbortController();
        void loadStatus(controller.signal);
        return () => controller.abort();
    }, [loadStatus]);

    // Passive browser push capability inspection only - NEVER prompts permission on mount.
    useEffect(() => {
        if (!signedIn || !effectiveOptedIn) {
            setDevicePushSubscribed(false);
            setPushErrorNote('');
            return undefined;
        }
        const supported = isWebPushSupported();
        const iosBrowserOnly = !supported && isIos() && !isIosStandalonePwa();
        setPushSupported(supported);
        setNeedsIosInstall(iosBrowserOnly);
        if (!supported) {
            setPushPermission('unsupported');
            setDevicePushSubscribed(false);
            return undefined;
        }
        const perm = notificationPermission();
        setPushPermission(perm);
        if (perm !== 'granted') {
            setDevicePushSubscribed(false);
            return undefined;
        }
        let cancelled = false;
        void hasLocalSubscription()
            .then((subscribed) => {
                if (!cancelled) setDevicePushSubscribed(Boolean(subscribed));
            })
            .catch(() => {
                if (!cancelled) setDevicePushSubscribed(false);
            });
        return () => {
            cancelled = true;
        };
    }, [signedIn, effectiveOptedIn]);

    const handleToggle = async () => {
        if (!signedIn) {
            onSignIn?.();
            return;
        }
        if (entered || pending) return;
        setPending(true);
        setStatusNote('');
        setStatusIsError(false);
        setPushErrorNote('');
        try {
            const response = await authedFetch('/api/trivia/nightly-reminder', {
                method: 'POST',
                body: JSON.stringify({
                    tournamentId: tournamentId || undefined,
                    enabled: !optedIn,
                    channel: 'in_app_push',
                }),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || payload?.success !== true) {
                throw new Error(payload?.error || 'reminder_toggle_failed');
            }
            const nextState = Boolean(payload.optedIn);
            setOptedIn(nextState);
            setStatusIsError(false);
            setStatusNote(nextState
                ? `Push Alert Set For ${slotReminderTime}, 3 Minutes Before The Start.`
                : `${slotName} Alert Turned Off.`);
        } catch {
            setStatusIsError(true);
            setStatusNote(`Could Not Update ${slotName} Alert Right Now.`);
        } finally {
            setPending(false);
        }
    };

    // Explicit user-gesture Web Push subscription opt-in.
    const handleEnableDevicePush = async () => {
        if (!signedIn || !effectiveOptedIn || pushPending) return;
        setPushPending(true);
        setPushErrorNote('');
        try {
            const result = await enablePush();
            if (result?.ok) {
                setPushPermission('granted');
                setDevicePushSubscribed(true);
            } else {
                const nextPerm = result?.permission || notificationPermission();
                setPushPermission(nextPerm);
                setDevicePushSubscribed(false);
                if (nextPerm !== 'denied') {
                    setPushErrorNote(result?.error || 'Could Not Enable Device Push Alerts Right Now.');
                }
            }
        } catch {
            setPushPermission(notificationPermission());
            setDevicePushSubscribed(false);
            setPushErrorNote('Could Not Enable Device Push Alerts Right Now.');
        } finally {
            setPushPending(false);
        }
    };

    const label = !signedIn
        ? `Sign In For The ${slotReminderTime} Alert`
        : loading
            ? 'Checking Alert...'
            : pending
                ? 'Updating Alert'
                : effectiveOptedIn
                    ? (isDefaultReminderTime
                        ? (onLabel || '7:57 PM CT Reminder On')
                        : (onLabel || `${slotReminderTime} Reminder On`))
                    : (isDefaultReminderTime
                        ? (offLabel || 'Remind Me At 7:57 PM CT')
                        : (offLabel || `Remind Me At ${slotReminderTime}`));

    const effectiveStatusNote = statusNote
        || (signedIn && entered
            ? (isDefaultReminderTime
                ? 'Entered Players Automatically Receive The 7:57 PM CT And Live Round Alerts.'
                : `Entered Players Automatically Receive The ${slotReminderTime} And Live Round Alerts.`)
            : '');

    const showDevicePushCta = signedIn
        && effectiveOptedIn
        && pushSupported
        && (pushPermission === 'default' || (pushPermission === 'granted' && !devicePushSubscribed));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <TriviaGlassAction
                label={label}
                ink={effectiveOptedIn ? 'green' : 'blue'}
                disabled={loading || pending || Boolean(signedIn && entered)}
                aria-pressed={signedIn ? effectiveOptedIn : undefined}
                onClick={handleToggle}
            />
            {effectiveStatusNote ? (
                <p
                    className={`trivia-console-copy ${statusIsError ? 'tc-ink--red' : (effectiveOptedIn ? 'tc-ink--green' : 'tc-ink--muted')}`}
                    role={statusIsError ? 'alert' : 'status'}
                    aria-live="polite"
                    style={{ margin: 0 }}
                >
                    {effectiveStatusNote}
                </p>
            ) : null}
            {signedIn && effectiveOptedIn && pushSupported && pushPermission === 'granted' && devicePushSubscribed ? (
                <p
                    className="trivia-console-copy tc-ink--cyan"
                    role="status"
                    aria-live="polite"
                    data-device-push-status="active"
                    style={{
                        margin: 0,
                        padding: '4px 10px',
                        borderRadius: '999px',
                        border: '1px solid #445e77',
                        background: '#040d18',
                        alignSelf: 'flex-start',
                        fontSize: '0.82rem',
                    }}
                >
                    Device Push Alerts Active
                </p>
            ) : null}
            {signedIn && effectiveOptedIn && pushSupported && pushPermission === 'denied' ? (
                <>
                    <p
                        className="trivia-console-copy tc-ink--muted"
                        role="status"
                        data-device-push-status="denied"
                        style={{ margin: 0 }}
                    >
                        Browser Push Blocked - In-App Alert Active
                    </p>
                    <details
                        data-push-recovery-guide="true"
                        style={{
                            border: '1px solid #445e77',
                            borderRadius: '8px',
                            background: '#0a1829',
                            padding: '6px 10px',
                        }}
                    >
                        <summary
                            className="tc-ink--blue"
                            style={{
                                cursor: 'pointer',
                                minHeight: '44px',
                                display: 'flex',
                                alignItems: 'center',
                                fontWeight: 700,
                                fontSize: '0.88rem',
                            }}
                        >
                            {`How To Re-Enable ${slotReminderTime} Device Alerts`}
                        </summary>
                        <ol style={{ margin: '4px 0 8px', paddingLeft: '18px', color: '#bdd0e2', fontSize: '0.84rem', lineHeight: 1.5 }}>
                            <li>On Apple Mobile Devices: Open Settings, Tap Smarter.Poker (Home Screen App), Tap Notifications, And Turn Allow Notifications On.</li>
                            <li>On Desktop Chrome Or Edge: Click The Site Icon Left Of Smarter.Poker In The Address Bar, Set Notifications To Allow, Then Reload This Page.</li>
                        </ol>
                    </details>
                </>
            ) : null}
            {signedIn && effectiveOptedIn && needsIosInstall ? (
                <div
                    data-ios-pwa-push-hint="true"
                    role="status"
                    aria-live="polite"
                    style={{
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#0a1829',
                        padding: '10px 12px',
                        fontSize: '0.84rem',
                        color: '#bdd0e2',
                        lineHeight: 1.45,
                    }}
                >
                    <strong className="tc-ink--blue" style={{ display: 'block', marginBottom: '4px' }}>
                        Apple Mobile Device Alerts:
                    </strong>
                    <ol style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '3px' }}>
                        <li>Tap Share And Choose Add To Home Screen.</li>
                        <li>{`Open Smarter.Poker From Your Home Screen To Turn On ${slotReminderTime} Lock Push Alerts.`}</li>
                    </ol>
                </div>
            ) : null}
            {showDevicePushCta ? (
                <button
                    type="button"
                    className="sd-button"
                    data-enable-device-push="true"
                    disabled={pushPending}
                    onClick={handleEnableDevicePush}
                    style={{ minHeight: '44px', width: '100%' }}
                >
                    {pushPending ? 'Enabling Device Push Alerts...' : 'Enable Device Push Alerts'}
                </button>
            ) : null}
            {pushErrorNote ? (
                <p className="trivia-console-copy tc-ink--muted" role="status" style={{ margin: 0 }}>
                    {pushErrorNote}
                </p>
            ) : null}
        </div>
    );
}
