import { useEffect, useState } from 'react';
import { TriviaGlassAction } from '../console/TriviaConsole';
import { eventClockLabel, eventReminderClockLabel } from './eventSlots.mjs';
import {
    enablePush,
    hasLocalSubscription,
    isIos,
    isIosStandalonePwa,
    isWebPushSupported,
    notificationPermission,
} from '../../../lib/push-client';

// Shown to an entered Nightly player before the event starts when THIS device
// cannot receive the 7:57 PM CT reminder push.
//
// Why it exists (2026-12-04 Nightly): a player entered at 6:07 PM CT, the
// reminder fired on time at 7:57 PM CT, but the account had no push
// subscription on any device, so the push was skipped
// (`skipped_no_subscription`), the player never came back and was recorded as
// a Round 1 no-show. Three of the six reminders sent from Dec 2 to Dec 5 were
// skipped the same way. The only way to enable alerts was a small secondary
// button under the reminder toggle, easy to pass by right after entering.
//
// The enable button is a direct tap, never automatic: iOS only shows the
// permission dialog inside a user gesture, and push-client asks for
// permission before any network call for that reason.

export const NIGHTLY_ALERT_PROMPT_DISMISS_PREFIX = 'trivia:nightly-alert-prompt-dismissed:';

export function nightlyAlertPromptMode({ supported, iosNeedsInstall, permission, subscribed }) {
    if (iosNeedsInstall) return 'ios_install';
    if (!supported) return 'none';
    if (permission === 'denied') return 'blocked';
    if (permission === 'granted' && subscribed) return 'none';
    return 'enable';
}

function readDismissed(tournamentId) {
    if (!tournamentId || typeof window === 'undefined') return false;
    try {
        return window.sessionStorage.getItem(NIGHTLY_ALERT_PROMPT_DISMISS_PREFIX + tournamentId) === '1';
    } catch {
        return false;
    }
}

export default function NightlyEnteredAlertPrompt({ tournamentId, tournament = null }) {
    const startClock = eventClockLabel(tournament);
    const reminderClock = eventReminderClockLabel(tournament);
    const [mode, setMode] = useState('checking');
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState('');
    const [dismissed, setDismissed] = useState(() => readDismissed(tournamentId));

    useEffect(() => {
        setDismissed(readDismissed(tournamentId));
        let cancelled = false;
        const supported = isWebPushSupported();
        const iosNeedsInstall = !supported && isIos() && !isIosStandalonePwa();
        const permission = supported ? notificationPermission() : 'unsupported';
        if (!supported || permission !== 'granted') {
            setMode(nightlyAlertPromptMode({ supported, iosNeedsInstall, permission, subscribed: false }));
            return undefined;
        }
        void hasLocalSubscription()
            .then((subscribed) => {
                if (!cancelled) setMode(nightlyAlertPromptMode({ supported, iosNeedsInstall, permission, subscribed: Boolean(subscribed) }));
            })
            .catch(() => {
                if (!cancelled) setMode('enable');
            });
        return () => { cancelled = true; };
    }, [tournamentId]);

    if (mode !== 'done' && (dismissed || mode === 'checking' || mode === 'none')) return null;

    const dismiss = () => {
        setDismissed(true);
        try {
            window.sessionStorage.setItem(NIGHTLY_ALERT_PROMPT_DISMISS_PREFIX + tournamentId, '1');
        } catch {
            // Storage unavailable; hidden for this page view only.
        }
    };

    const handleEnable = async () => {
        if (busy) return;
        setBusy(true);
        setNote('');
        try {
            const result = await enablePush();
            if (result?.ok) {
                setMode('done');
            } else if ((result?.permission || notificationPermission()) === 'denied') {
                setMode('blocked');
            } else {
                setNote(result?.error || 'Could Not Turn On Alerts Right Now. Try Again.');
            }
        } catch {
            setNote('Could Not Turn On Alerts Right Now. Try Again.');
        } finally {
            setBusy(false);
        }
    };

    if (mode === 'done') {
        return (
            <section className="tt-entered-alert" data-nightly-entered-alert="done" role="status" style={cardStyle('#1f6f4a')}>
                <p className="trivia-console-copy tc-ink--green" style={{ margin: 0, fontWeight: 700 }}>
                    {`Alerts On. We Will Buzz This Device At ${reminderClock} And When Each Round Opens.`}
                </p>
            </section>
        );
    }

    return (
        <section className="tt-entered-alert" data-nightly-entered-alert={mode} aria-labelledby="tt-entered-alert-title" style={cardStyle('#2b6cb0')}>
            <h3 id="tt-entered-alert-title" className="tc-ink--blue" style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>
                You Are In. Turn On Alerts So You Do Not Miss Round 1.
            </h3>
            <p className="trivia-console-copy tc-ink--muted" style={{ margin: 0 }}>
                {`Rounds Start At ${startClock}. A Player Who Does Not Open Round 1 In Time Is Out, And This Device Cannot Receive The ${reminderClock} Reminder Yet.`}
            </p>
            {mode === 'enable' ? (
                <TriviaGlassAction
                    label={busy ? 'Turning On Alerts' : 'Turn On Alerts For This Device'}
                    ink="blue"
                    disabled={busy}
                    onClick={handleEnable}
                />
            ) : null}
            {mode === 'ios_install' ? (
                <p className="trivia-console-copy" data-nightly-entered-alert-ios="true" style={{ margin: 0, color: '#bdd0e2' }}>
                    On Apple Mobile Devices: Tap Share, Choose Add To Home Screen, Then Open Smarter.Poker From Your Home Screen And Return Here To Turn On Alerts.
                </p>
            ) : null}
            {mode === 'blocked' ? (
                <ol data-nightly-entered-alert-blocked="true" style={{ margin: 0, paddingLeft: '18px', color: '#bdd0e2', fontSize: '0.84rem', lineHeight: 1.5 }}>
                    <li>Alerts Are Blocked For Smarter.Poker On This Device.</li>
                    <li>On Apple Mobile Devices: Open Settings, Tap Smarter.Poker, Tap Notifications, And Turn Allow Notifications On.</li>
                    <li>On Desktop Chrome Or Edge: Click The Site Icon Left Of Smarter.Poker In The Address Bar, Set Notifications To Allow, Then Reload This Page.</li>
                </ol>
            ) : null}
            {note ? (
                <p className="trivia-console-copy tc-ink--red" role="alert" style={{ margin: 0 }}>{note}</p>
            ) : null}
            <button
                type="button"
                className="sd-button"
                data-nightly-entered-alert-dismiss="true"
                onClick={dismiss}
                style={{ minHeight: '44px', alignSelf: 'flex-start', background: 'transparent', border: 'none', color: '#bdd0e2', padding: '0 4px' }}
            >
                {`I Will Be Here At ${startClock}`}
            </button>
        </section>
    );
}

function cardStyle(border) {
    return {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        border: `1px solid ${border}`,
        borderRadius: '10px',
        background: '#0a1829',
        padding: '12px 14px',
        margin: '0 0 12px',
    };
}
