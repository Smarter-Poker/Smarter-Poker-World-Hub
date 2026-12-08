import { useEffect, useState } from 'react';
import { TriviaGlassAction } from '../console/TriviaConsole';
import {
    buildCelebrationModel,
    buildRaceBarModel,
    exactDiamonds,
    roundStartSplash,
} from './tournamentModel.mjs';

/**
 * Live moments of the Nightly Trivia Tournament: the answered-count race bar,
 * the round-start countdown splash, the champion or payout celebration and the
 * loading skeleton. Everything shown is server data; none of it grades.
 */

function usePrefersReducedMotion() {
    const [reduced, setReduced] = useState(false);
    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
        const query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = () => setReduced(Boolean(query.matches));
        update();
        query.addEventListener?.('change', update);
        return () => query.removeEventListener?.('change', update);
    }, []);
    return reduced;
}

/** You against your opponent, by questions answered. Never by correct count. */
export function TournamentRaceBar({ session, pulse }) {
    const race = buildRaceBarModel({ session, pulse });
    if (!race) return null;
    return (
        <div
            className="tt-race"
            data-race-bar="true"
            data-opponent-pulse="true"
            data-opponent-state={race.opponentState}
            data-race-lead={race.lead}
            role="group"
            aria-label="Round Race By Questions Answered"
        >
            {race.lanes.map((lane) => (
                <div key={lane.key} className="tt-race__lane" data-race-lane={lane.key}>
                    <span className="tt-race__name" data-preserve-case={lane.key === 'opponent' ? 'true' : undefined}>{lane.name}</span>
                    <span
                        className="tt-race__track"
                        role="progressbar"
                        aria-label={`${lane.name} Answered`}
                        aria-valuemin={0}
                        aria-valuemax={race.total}
                        aria-valuenow={lane.answered}
                    >
                        <span className={`tt-race__fill tt-race__fill--${lane.key}`} style={{ '--tt-race': `${lane.pct}%` }} />
                    </span>
                    <strong className="tt-race__count">{exactDiamonds(lane.answered)} / {exactDiamonds(race.total)}</strong>
                </div>
            ))}
            <span className="tt-race__status" role="status" aria-live="polite">{race.statusLabel}</span>
        </div>
    );
}

/**
 * 3-2-1 and "Round N" over the page during the server's own countdown. It is
 * drawn from `opensAt` and never holds a request back: the question clock only
 * starts when the server opens the question.
 */
export function RoundStartSplash({ current, nowMs, hasQuestion }) {
    const splash = roundStartSplash({ current, nowMs, hasQuestion });
    if (!splash) return null;
    return (
        <div className="tt-splash" data-round-start-splash={splash.kind} role="status" aria-live="assertive">
            <span className="tt-splash__label">{splash.label}</span>
            <strong key={splash.big} className="tt-splash__big">{splash.big}</strong>
        </div>
    );
}

function CountUpDiamonds({ amount, animate }) {
    const target = Math.max(0, Math.trunc(Number(amount) || 0));
    const [shown, setShown] = useState(animate ? 0 : target);
    useEffect(() => {
        if (!animate || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            setShown(target);
            return undefined;
        }
        let frame = 0;
        const startedAt = window.performance.now();
        const step = (now) => {
            const progress = Math.min(1, (now - startedAt) / 1400);
            setShown(Math.round(target * (1 - ((1 - progress) ** 3))));
            if (progress < 1) frame = window.requestAnimationFrame(step);
        };
        frame = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(frame);
    }, [animate, target]);
    return <>{exactDiamonds(shown)}</>;
}

/** Full-screen finish for a champion or a paid place. Receipt amounts only. */
export function TournamentCelebration({ tournament, myRun, receipt, viewState, onClose, onShare = null }) {
    const reducedMotion = usePrefersReducedMotion();
    const model = buildCelebrationModel({ tournament, myRun, receipt, viewState });
    useEffect(() => {
        if (!model || typeof window === 'undefined') return undefined;
        const onKey = (event) => { if (event.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [model, onClose]);
    if (!model) return null;
    return (
        <div className="trivia-tournaments-page tt-celebrate" data-tournament-celebration={model.kind} role="dialog" aria-modal="true" aria-labelledby="tt-celebrate-title">
            {!reducedMotion ? (
                <div className="tt-celebrate__rain" aria-hidden="true">
                    {Array.from({ length: 18 }, (_, index) => (
                        <span key={index} style={{ '--tt-rain-x': `${(index * 53) % 100}%`, '--tt-rain-delay': `${(index % 6) * 0.22}s`, '--tt-rain-time': `${2.4 + ((index * 7) % 5) * 0.3}s` }} />
                    ))}
                </div>
            ) : null}
            <div className="tt-celebrate__card">
                <span className="tt-celebrate__eyebrow">{model.eyebrow}</span>
                <h2 id="tt-celebrate-title" className="tt-celebrate__title tc-ink--green">{model.title}</h2>
                {model.amount > 0 ? (
                    <p className="tt-celebrate__amount">
                        <strong className="tc-ink--green"><CountUpDiamonds amount={model.amount} animate={!reducedMotion} /></strong>
                        <span>Diamonds Won</span>
                    </p>
                ) : null}
                <dl className="tt-recap__stats">
                    {model.stats.map((stat) => (
                        <div key={stat.label} className="tt-recap__stat">
                            <dt>{stat.label}</dt>
                            <dd className={stat.ink ? `tc-ink--${stat.ink}` : undefined}>{stat.value}</dd>
                        </div>
                    ))}
                </dl>
                <div className="tt-actions">
                    {typeof onShare === 'function' ? <TriviaGlassAction label="Share Result Card" ink="blue" onClick={onShare} /> : null}
                    <button type="button" className="sd-button sd-primary tt-deck__cta tt-celebrate__continue" autoFocus onClick={onClose}>Continue</button>
                </div>
            </div>
        </div>
    );
}

/** Loading state in the shape of the deck and tab strip, so nothing jumps. */
export function TournamentDeskSkeleton() {
    return (
        <div className="tt-skeleton" data-tournament-skeleton="true" role="status" aria-live="polite">
            <span className="tt-skeleton__sr">Opening Tournament Desk. Reading The Official Schedule And Your Active Run.</span>
            <div className="tt-deck tt-skeleton__deck" aria-hidden="true">
                <div className="tt-deck__status"><span className="tt-skeleton__bar tt-skeleton__bar--chip" /><span className="tt-skeleton__bar tt-skeleton__bar--when" /></div>
                <div className="tt-skeleton__clock"><span /><span /><span /></div>
                <div className="tt-deck__stats"><span className="tt-skeleton__stat" /><span className="tt-skeleton__stat" /><span className="tt-skeleton__stat" /></div>
                <span className="tt-skeleton__bar tt-skeleton__bar--cta" />
            </div>
            <div className="tt-tabs tt-skeleton__tabs" aria-hidden="true"><span /><span /><span /><span /><span /></div>
            <div className="tt-section tt-skeleton__pane" aria-hidden="true"><span className="tt-skeleton__bar" /><span className="tt-skeleton__bar" /><span className="tt-skeleton__bar tt-skeleton__bar--short" /></div>
        </div>
    );
}
