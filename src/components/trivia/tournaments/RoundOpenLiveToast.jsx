import { useEffect, useState } from 'react';
import { TriviaGlassAction } from '../console/TriviaConsole';
import { enablePush, notificationPermission } from '../../../lib/push-client';
import {
    evaluateRoundOpenAlert,
    fireRoundOpenBrowserNotification,
    markRoundOpenAlerted,
    markRoundOpenDismissed,
    shouldOfferRoundNotificationOptIn,
} from '../../../lib/trivia/roundOpenAlertModel.mjs';

/**
 * Live Round-Open Toast & Browser Notification for registered entrants.
 *
 * - Detects when Round R (1..8) transitions to open & unsubmitted, deduped per
 *   `tournamentId:roundNumber` in sessionStorage so it fires once per round.
 * - Renders a prominent clickable in-app live banner ("Round X Is Open: Answer
 *   Your 10 Questions Before Time Runs Out") with a 1-tap "Play Round X" action.
 * - Fires a Web Notification when Notification.permission === 'granted'.
 * - Renders an unobtrusive 1-tap "Notify Me When Rounds Open" permission opt-in
 *   pill while waiting between rounds when Notification.permission === 'default'.
 */
export default function RoundOpenLiveToast({
    signedIn = false,
    tournamentId = '',
    tournamentState = '',
    myRun = null,
    activeQuestion = null,
    session = null,
    nowMs = 0,
    pending = '',
    onPlayRound,
}) {
    const [permission, setPermission] = useState('unsupported');
    const [optInBusy, setOptInBusy] = useState(false);
    const [optInNote, setOptInNote] = useState('');
    const [dismissNonce, setDismissNonce] = useState(0);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
            setPermission('unsupported');
            return;
        }
        setPermission(notificationPermission());
    }, [tournamentId, myRun?.current?.roundNumber, myRun?.current?.phase]);

    const alertModel = evaluateRoundOpenAlert({
        signedIn,
        tournamentId,
        tournamentState,
        myRun,
        activeQuestion,
        session,
        nowMs: nowMs || Date.now(),
    });

    useEffect(() => {
        if (!alertModel?.shouldFireTransition || !alertModel.dedupeKey) return;
        markRoundOpenAlerted(undefined, alertModel.dedupeKey);
        fireRoundOpenBrowserNotification(alertModel, {
            onActivate: () => {
                if (typeof onPlayRound === 'function') onPlayRound();
            },
        });
    }, [alertModel, onPlayRound]);

    const showOptInPill = !alertModel?.bannerVisible && shouldOfferRoundNotificationOptIn({
        signedIn,
        tournamentState,
        myRun,
        permission,
    });

    const handleRequestPermission = async () => {
        if (optInBusy || typeof window === 'undefined' || typeof window.Notification === 'undefined') return;
        setOptInBusy(true);
        setOptInNote('');
        try {
            const granted = await window.Notification.requestPermission();
            setPermission(granted || notificationPermission());
            if (granted === 'granted') {
                setOptInNote('Round Alerts Enabled For This Browser.');
                void enablePush().catch(() => {});
            } else if (granted === 'denied') {
                setOptInNote('Browser Alerts Are Blocked In Your Site Settings.');
            }
        } catch {
            setOptInNote('Could Not Enable Browser Alerts Right Now.');
        } finally {
            setOptInBusy(false);
        }
    };

    const handleDismiss = () => {
        if (!alertModel?.dedupeKey) return;
        markRoundOpenDismissed(undefined, alertModel.dedupeKey);
        setDismissNonce((n) => n + 1);
    };

    void dismissNonce;

    if (alertModel?.bannerVisible) {
        return (
            <section
                data-round-open-live-toast="true"
                data-round-number={alertModel.roundNumber}
                role="alert"
                aria-live="assertive"
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '12px 14px',
                    marginBottom: '12px',
                    borderRadius: '10px',
                    border: '1px solid #4ade80',
                    background: 'rgba(10, 28, 38, 0.96)',
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: '1 1 240px', minWidth: 0 }}>
                    <span className="tc-label tc-ink--green" style={{ fontSize: '11px', fontWeight: 800 }}>
                        Your Next Round Is Open
                    </span>
                    <strong style={{ color: '#f2f7ff', fontSize: '0.95rem', lineHeight: 1.35 }}>
                        {alertModel.headline}
                    </strong>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <TriviaGlassAction
                        label={pending === 'play' ? 'Opening Questions...' : alertModel.actionLabel}
                        ink="green"
                        data-round-open-play-cta="true"
                        disabled={Boolean(pending)}
                        onClick={() => onPlayRound?.()}
                    />
                    <button
                        type="button"
                        aria-label={`Dismiss Round ${alertModel.roundNumber} Alert`}
                        onClick={handleDismiss}
                        style={{
                            minHeight: '44px',
                            minWidth: '44px',
                            padding: '0 12px',
                            borderRadius: '8px',
                            border: '1px solid #445e77',
                            background: '#050607',
                            color: '#bdd0e2',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: 'pointer',
                        }}
                    >
                        Dismiss
                    </button>
                </div>
            </section>
        );
    }

    if (showOptInPill || optInNote) {
        return (
            <div
                data-round-open-notify-optin="true"
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '8px 12px',
                    marginBottom: '12px',
                    borderRadius: '999px',
                    border: '1px solid #445e77',
                    background: '#0a1829',
                }}
            >
                <span className="trivia-console-copy tc-ink--silver" style={{ margin: 0, fontSize: '13px' }}>
                    {optInNote || 'Waiting Between Rounds? Get An Instant Browser Ping The Second Your Next Round Opens.'}
                </span>
                {showOptInPill ? (
                    <button
                        type="button"
                        data-round-notify-optin-btn="true"
                        disabled={optInBusy}
                        onClick={() => void handleRequestPermission()}
                        style={{
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: '999px',
                            border: '1px solid #86daff',
                            background: '#0c4ea9',
                            color: '#f2f7ff',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: optInBusy ? 'default' : 'pointer',
                        }}
                    >
                        {optInBusy ? 'Enabling...' : 'Notify Me When Rounds Open'}
                    </button>
                ) : null}
            </div>
        );
    }

    return null;
}
