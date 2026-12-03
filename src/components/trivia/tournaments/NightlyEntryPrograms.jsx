import { useCallback, useEffect, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { TriviaGlassAction } from '../console/TriviaConsole';
import {
    buildStandingConsentPreview,
    describeStandingRun,
    describeStreakReward,
} from '../../../lib/trivia/nightlyEntryPrograms.mjs';
import { NIGHTLY_STANDING_CONSENT_VERSION } from '../../../lib/trivia/nightlyTournamentPolicy.mjs';

/**
 * Nightly streak reward and standing entry. Both are server switches that
 * default off: while they are off the server says so and nothing renders. All
 * state (nights, free entry, agreement, each night's outcome) comes from
 * /api/trivia/nightly/programs; the page decides nothing about money.
 */
export default function NightlyEntryPrograms({ signedIn, tournamentId, entered = false, onChanged = null }) {
    const [state, setState] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async (signal) => {
        try {
            const response = await authedFetch('/api/trivia/nightly/programs', { method: 'GET', cache: 'no-store', signal });
            const payload = await response.json().catch(() => null);
            if (signal?.aborted) return;
            setState(response.ok && payload?.success === true ? payload : null);
        } catch {
            // Optional programs: the page works without them.
        }
    }, []);

    useEffect(() => {
        if (!signedIn) {
            setState(null);
            return undefined;
        }
        const controller = new AbortController();
        void load(controller.signal);
        return () => controller.abort();
    }, [entered, load, signedIn, tournamentId]);

    const send = useCallback(async (body) => {
        setBusy(true);
        setError('');
        try {
            const response = await authedFetch('/api/trivia/nightly/programs', {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok || payload?.success !== true) {
                setError(payload?.error === 'price_changed'
                    ? 'The Entry Price Changed. Review The New Price And Try Again.'
                    : 'That Did Not Go Through. Try Again.');
                await load();
                return;
            }
            setState(payload);
            setConfirming(false);
            onChanged?.();
        } catch {
            setError('That Did Not Go Through. Try Again.');
        } finally {
            setBusy(false);
        }
    }, [load, onChanged]);

    if (!signedIn || !state) return null;
    const reward = describeStreakReward(state.streak);
    const standing = state.standing || {};
    if (!reward && !standing.enabled && !standing.active) return null;
    const preview = buildStandingConsentPreview(standing.offerCost, state.nextLocalDate);

    return (
        <section className="tt-programs" data-nightly-programs="true" aria-label="Nightly Rewards And Auto-Entry">
            {reward ? (
                <p className="tt-programs__reward" data-streak-reward={reward.state} role="status">
                    <strong className={`tc-ink--${reward.ink}`}>{reward.title}</strong>
                    <span className="tc-ink--silver">{reward.detail}</span>
                </p>
            ) : null}
            {standing.active ? (
                <div className="tt-programs__standing" data-standing-entry="active">
                    <strong className="tc-ink--green">Auto-Entry On</strong>
                    <span className="tc-ink--silver">{standing.consentText}</span>
                    {Array.isArray(standing.runs) && standing.runs.length > 0 ? (
                        <ul className="tt-programs__runs">
                            {standing.runs.map((run) => {
                                const line = describeStandingRun(run);
                                return (
                                    <li key={`${run.tournamentId}`} data-standing-run={run.outcome}>
                                        <span>{line.date}</span>
                                        <span className={`tc-ink--${line.ink}`}>{line.label}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : null}
                    <TriviaGlassAction
                        label={busy ? 'Cancelling' : 'Cancel Auto-Entry'}
                        ink="red"
                        disabled={busy}
                        onClick={() => { void send({ op: 'standing_cancel' }); }}
                    />
                </div>
            ) : standing.enabled && preview ? (
                <div className="tt-programs__standing" data-standing-entry={confirming ? 'confirm' : 'offer'}>
                    {confirming ? (
                        <>
                            <strong className="tc-ink--blue">Confirm Auto-Entry</strong>
                            <span className="tc-ink--silver" data-standing-consent="true">{preview}</span>
                            <div className="tt-actions">
                                <TriviaGlassAction
                                    label={busy ? 'Turning On' : `Agree, ${standing.offerCost} Diamonds A Night`}
                                    ink="green"
                                    disabled={busy}
                                    onClick={() => {
                                        void send({
                                            op: 'standing_opt_in',
                                            expectedCost: standing.offerCost,
                                            consentVersion: NIGHTLY_STANDING_CONSENT_VERSION,
                                        });
                                    }}
                                />
                                <TriviaGlassAction label="Not Now" ink="blue" disabled={busy} onClick={() => setConfirming(false)} />
                            </div>
                        </>
                    ) : (
                        <TriviaGlassAction
                            label="Auto-Enter The Next 7 Nights"
                            ink="blue"
                            onClick={() => setConfirming(true)}
                        />
                    )}
                </div>
            ) : null}
            {error ? <p className="tt-programs__error tc-ink--red" role="alert">{error}</p> : null}
        </section>
    );
}
