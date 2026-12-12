import { useEffect, useMemo, useState } from 'react';
import { TriviaGlassAction } from '../console/TriviaConsole';
import TriviaCardText from '../TriviaCardText';
import DeterministicPotOddsBar from '../DeterministicPotOddsBar';
import useTriviaKeyboardControls from '../../../hooks/useTriviaKeyboardControls';
import { toTitleCase } from '../../../lib/trivia/titleCase';
import { playDealerClick } from '../../../lib/trivia/triviaAudio';
import RoundQuestionRecap from './RoundQuestionRecap';
import {
    buildLiveDeckModel,
    buildRoundRecapModel,
    clockParts,
    exactDiamonds,
    secondsUntil,
    shotClockFraction,
} from './tournamentModel.mjs';

/**
 * #SMARTERDESIGN live surfaces for the Nightly Trivia Tournament: the one-screen
 * command deck with its countdown clock, the shot-clock ring, the answer
 * feedback stamp and the end-of-round recap. Every number shown here comes from
 * the server DTOs the page already holds; nothing is computed about the result.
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

/** Counts from zero up to `value` once, for recap figures. */
function useCountUp(value, { durationMs = 700, enabled = true } = {}) {
    const target = Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : 0;
    const [shown, setShown] = useState(enabled ? 0 : target);
    useEffect(() => {
        if (!enabled || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            setShown(target);
            return undefined;
        }
        let frame = 0;
        const startedAt = window.performance.now();
        const step = (now) => {
            const progress = Math.min(1, (now - startedAt) / durationMs);
            setShown(Math.round(target * (1 - ((1 - progress) ** 3))));
            if (progress < 1) frame = window.requestAnimationFrame(step);
        };
        frame = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(frame);
    }, [durationMs, enabled, target]);
    return shown;
}

/**
 * Measures what sits above and below the one-screen frame so it fits the real
 * viewport: anything above the page (the guest sign-up bar) and the active
 * poker seat dock that floats over the footer. Written as CSS variables on the
 * page root; the stylesheet does the arithmetic.
 */
export function useTournamentFrameInsets(rootRef) {
    useEffect(() => {
        const root = rootRef?.current;
        if (!root || typeof window === 'undefined') return undefined;
        let frame = 0;
        let watchedDock = null;
        // The dock can grow after it mounts (a second seat wraps it to two
        // lines), which changes no parent's children: watch its size too.
        const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => schedule()) : null;
        const measure = () => {
            frame = 0;
            const top = Math.max(0, Math.round(root.getBoundingClientRect().top + window.scrollY));
            const dock = document.querySelector('aside[aria-label="Return To Your Poker Seat"]');
            if (sizes && dock !== watchedDock) {
                if (watchedDock) sizes.unobserve(watchedDock);
                if (dock) sizes.observe(dock);
                watchedDock = dock;
            }
            const dockHeight = dock ? Math.round(dock.getBoundingClientRect().height) + 8 : 0;
            root.style.setProperty('--tt-frame-top', `${top}px`);
            root.style.setProperty('--tt-dock-clearance', `${dockHeight}px`);
        };
        const schedule = () => {
            if (!frame) frame = window.requestAnimationFrame(measure);
        };
        measure();
        window.addEventListener('resize', schedule);
        const observer = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null;
        const host = root.parentElement?.parentElement || document.body;
        observer?.observe(host, { childList: true, subtree: false });
        observer?.observe(document.body, { childList: true, subtree: false });
        const late = window.setTimeout(measure, 1200);
        return () => {
            window.removeEventListener('resize', schedule);
            observer?.disconnect();
            sizes?.disconnect();
            window.clearTimeout(late);
            if (frame) window.cancelAnimationFrame(frame);
        };
    }, [rootRef]);
}

export function TournamentClock({ seconds, label, tone = 'blue', size = 'hero' }) {
    const parts = clockParts(seconds);
    return (
        <div
            className="tt-clock"
            data-clock-size={size}
            data-clock-tone={tone}
            data-clock-urgent={parts.urgent ? 'true' : undefined}
            role="timer"
            aria-label={`${label}: ${parts.spoken}`}
        >
            <span className="tt-clock__label">{label}</span>
            <span className="tt-clock__face" aria-hidden="true">
                {parts.units.map((unit, index) => (
                    <span key={unit.key} className="tt-clock__unit">
                        {index > 0 ? <span className="tt-clock__colon">:</span> : null}
                        <span className="tt-clock__tile">
                            <span key={unit.text} className="tt-clock__digits">{unit.text}</span>
                            <span className="tt-clock__caption">{unit.caption}</span>
                        </span>
                    </span>
                ))}
            </span>
        </div>
    );
}

export function TournamentCommandDeck({
    tournament,
    summary = null,
    myRun = null,
    receipt = null,
    viewState,
    nowMs,
    signedIn,
    pending,
    onEnter,
    onSignIn,
    onPlay,
    detailsOpen = false,
    onToggleDetails = null,
}) {
    const deck = useMemo(
        () => buildLiveDeckModel({ tournament, summary, myRun, receipt, viewState, nowMs, signedIn }),
        [myRun, nowMs, receipt, signedIn, summary, tournament, viewState],
    );
    if (!deck) return null;
    const busy = Boolean(pending);
    const cta = deck.cta;
    const handleCta = () => {
        if (!cta || busy) return;
        if (cta.kind === 'sign-in') onSignIn?.();
        if (cta.kind === 'enter') onEnter?.();
        if (cta.kind === 'play') onPlay?.();
    };
    return (
        <section
            className="tt-deck"
            data-nightly-command-deck="true"
            data-deck-tone={deck.tone}
            aria-label="Nightly Tournament Live Status"
        >
            <div className="tt-deck__status">
                <span className={`tt-deck__chip tc-ink--${deck.tone}`} data-live={deck.live ? 'true' : undefined}>
                    {deck.live ? <span className="tt-deck__dot" aria-hidden="true" /> : null}
                    {deck.statusLabel}
                </span>
                <span className="tt-deck__when">{deck.whenLabel}</span>
            </div>
            {deck.clock ? (
                <TournamentClock seconds={deck.clock.seconds} label={deck.clock.label} tone={deck.clock.tone} />
            ) : (
                <p className={`tt-deck__headline tc-ink--${deck.tone}`}>{deck.headline}</p>
            )}
            {deck.note ? <p className="tt-deck__note">{deck.note}</p> : null}
            <dl className="tt-deck__stats">
                {deck.stats.map((stat) => (
                    <div key={stat.label} className="tt-deck__stat">
                        <dt>{stat.label}</dt>
                        <dd className={stat.ink ? `tc-ink--${stat.ink}` : undefined}>{stat.value}</dd>
                    </div>
                ))}
            </dl>
            <div className="tt-deck__actions">
                {cta ? (
                    <button
                        type="button"
                        className="sd-button sd-primary tt-deck__cta"
                        data-deck-cta={cta.kind}
                        disabled={busy}
                        onClick={handleCta}
                    >
                        {busy && cta.busyLabel ? cta.busyLabel : cta.label}
                    </button>
                ) : null}
                {typeof onToggleDetails === 'function' ? (
                    <TriviaGlassAction
                        label={detailsOpen ? 'Hide Event Details' : 'Event Details'}
                        ink="blue"
                        className="tt-deck__details-toggle"
                        aria-expanded={detailsOpen}
                        onClick={onToggleDetails}
                    />
                ) : null}
            </div>
        </section>
    );
}

/** Circular server shot clock. The ring drains with the server deadline. */
export function ShotClockRing({ secondsLeft, totalSeconds = 20 }) {
    const known = Number.isFinite(secondsLeft);
    const fraction = shotClockFraction(secondsLeft, totalSeconds);
    const radius = 26;
    const circumference = 2 * Math.PI * radius;
    const urgent = known && secondsLeft <= 5;
    return (
        <div
            className="tt-shot"
            data-shot-urgent={urgent ? 'true' : undefined}
            role="timer"
            aria-label={known ? `${secondsLeft} Seconds Left` : 'Syncing Server Time'}
        >
            <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false">
                <circle className="tt-shot__track" cx="32" cy="32" r={radius} />
                <circle
                    className="tt-shot__arc"
                    cx="32"
                    cy="32"
                    r={radius}
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - fraction)}
                />
            </svg>
            <span key={known ? secondsLeft : 'sync'} className="tt-shot__value" aria-hidden="true">
                {known ? secondsLeft : '--'}
            </span>
        </div>
    );
}

/**
 * Reusable live tournament question deck surface with crisp vector playing
 * cards (<TriviaCardText cardStyle="mini" />), automatic <DeterministicPotOddsBar />
 * when pot-odds/equity spots appear, and unified 1-4 + M mute keyboard shortcuts.
 */
export function TournamentQuestionStage({
    question = null,
    selectedIndex = null,
    disabled = false,
    feedback = null,
    onSelect = null,
    keyboardEnabled = true,
}) {
    const options = Array.isArray(question?.options) ? question.options : [];
    const questionText = typeof question?.question === 'string'
        ? question.question
        : typeof question?.questionText === 'string'
            ? question.questionText
            : '';

    useTriviaKeyboardControls({
        enabled: Boolean(keyboardEnabled && question && options.length > 0),
        optionCount: options.length,
        canSelect: Boolean(keyboardEnabled && !disabled && selectedIndex === null && typeof onSelect === 'function'),
        canAdvance: false,
        onSelectOption: onSelect,
    });

    if (!question) return null;

    return (
        <div className="tt-live-question-deck" data-tournament-live-question="true">
            <h2 className="tt-question" data-copy-protected="true" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                <TriviaCardText text={questionText} formatText={toTitleCase} cardStyle="mini" />
            </h2>
            <DeterministicPotOddsBar questionText={questionText} explanation={question?.explanation || ''} />
            <div className="tt-options" role="group" aria-label="Tournament Answer Options">
                {options.map((optionText, index) => (
                    <button
                        key={`${question.id || 'q'}-${index}`}
                        type="button"
                        className={`tt-option${feedback && feedback.index === index ? ` tt-option--${feedback.state}` : ''}`}
                        data-selected={selectedIndex === index ? 'true' : 'false'}
                        disabled={disabled || selectedIndex !== null}
                        onFocus={() => {
                            if (!disabled && selectedIndex === null) {
                                try { playDealerClick(); } catch { /* audio optional */ }
                            }
                        }}
                        onClick={() => {
                            if (!disabled && selectedIndex === null) {
                                try { playDealerClick(); } catch { /* audio optional */ }
                            }
                            onSelect?.(index);
                        }}
                    >
                        <span>{String.fromCharCode(65 + index)}.</span>{' '}
                        <span><TriviaCardText text={String(optionText || '')} formatText={toTitleCase} cardStyle="mini" /></span>
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Stamp shown over the answers the moment the server records a choice. */
export function AnswerFeedbackStamp({ feedback }) {
    if (!feedback) return null;
    const copy = feedback.state === 'correct'
        ? { title: 'Correct', ink: 'green', mark: '✓' }
        : feedback.state === 'wrong'
            ? { title: 'Wrong', ink: 'red', mark: '✕' }
            : feedback.state === 'skipped'
                ? { title: 'Skipped', ink: 'silver', mark: '→' }
                : { title: 'Locked In', ink: 'blue', mark: '✓' };
    return (
        <div className="tt-stamp" data-answer-feedback={feedback.state} role="status" aria-live="assertive">
            <span className={`tt-stamp__mark tc-ink--${copy.ink}`} aria-hidden="true">{copy.mark}</span>
            <strong className={`tt-stamp__title tc-ink--${copy.ink}`}>{copy.title}</strong>
        </div>
    );
}

function RecapMeter({ label, value, total, ink, animate, preserveCase = false }) {
    const shown = useCountUp(value, { enabled: animate });
    const pct = total > 0 ? Math.min(100, Math.round((Math.max(0, value) / total) * 100)) : 0;
    return (
        <div className="tt-recap__meter">
            <span className="tt-recap__meter-name" data-preserve-case={preserveCase ? 'true' : undefined}>{label}</span>
            <span className="tt-recap__meter-track" aria-hidden="true">
                <span className={`tt-recap__meter-fill tt-recap__meter-fill--${ink}`} style={{ '--tt-fill': `${pct}%` }} />
            </span>
            <strong className={`tt-recap__meter-value tc-ink--${ink}`}>{exactDiamonds(shown)}</strong>
        </div>
    );
}

/**
 * End-of-round recap, in the shape of a finished-session summary: result,
 * score against the opponent, question-by-question tally, and what is next.
 */
export function RoundRecapPanel({ recap, myRun = null, nowMs, onReviewSession = null, onViewBracket = null }) {
    const reducedMotion = usePrefersReducedMotion();
    const model = useMemo(() => buildRoundRecapModel({ recap, myRun }), [myRun, recap]);
    if (!model) return null;
    const animate = !reducedMotion;
    const nextIn = model.nextOpensAt ? secondsUntil(model.nextOpensAt, nowMs) : null;
    return (
        <div className="tt-recap" data-round-recap="true" data-recap-result={model.result}>
            <div className="tt-recap__result">
                <span className={`tt-recap__badge tt-recap__badge--${model.resultInk}`} aria-hidden="true">{model.badge}</span>
                <strong className={`tt-recap__verdict tc-ink--${model.resultInk}`}>{model.resultLabel}</strong>
                <span className="tt-recap__versus">
                    Vs <span data-preserve-case="true">{model.opponentName}</span>
                </span>
            </div>
            {model.hasScores ? (
                <div className="tt-recap__meters" aria-label="Round Score">
                    <RecapMeter label="You" value={model.myCorrect} total={model.questionCount} ink="green" animate={animate} />
                    <RecapMeter label={model.opponentName} value={model.opponentCorrect} total={model.questionCount} ink="blue" animate={animate} preserveCase />
                </div>
            ) : null}
            {model.pips.length > 0 ? (
                <ol className="tt-recap__pips" aria-label={`${model.myCorrect} Correct, ${model.myMissed} Missed`}>
                    {model.pips.map((pip, index) => (
                        <li
                            key={index}
                            className={`tt-recap__pip tt-recap__pip--${pip}`}
                            style={{ '--tt-pip-delay': `${animate ? 120 + (index * 70) : 0}ms` }}
                        >
                            <span aria-hidden="true">{pip === 'correct' ? '✓' : '✕'}</span>
                        </li>
                    ))}
                </ol>
            ) : null}
            <dl className="tt-recap__stats">
                {model.stats.map((stat) => (
                    <div key={stat.label} className="tt-recap__stat">
                        <dt>{stat.label}</dt>
                        <dd className={stat.ink ? `tc-ink--${stat.ink}` : undefined}>{stat.value}</dd>
                    </div>
                ))}
            </dl>
            <RoundQuestionRecap sessionId={model.sessionId} />
            {model.tieBreakLabel ? <p className="tt-recap__callout tc-ink--blue" data-tie-break-callout="true">{model.tieBreakLabel}</p> : null}
            {nextIn !== null && nextIn > 0 && model.nextRoundNumber ? (
                <TournamentClock
                    seconds={nextIn}
                    label={`Round ${exactDiamonds(model.nextRoundNumber)} Starts In`}
                    size="compact"
                />
            ) : (
                <p className="tt-recap__next">{model.nextLabel}</p>
            )}
            {(onReviewSession && model.sessionId) || onViewBracket ? (
                <div className="tt-actions tt-recap__actions">
                    {onViewBracket ? <TriviaGlassAction label="View Bracket" ink="blue" onClick={onViewBracket} /> : null}
                    {onReviewSession && model.sessionId ? (
                        <TriviaGlassAction
                            label={`Review Round ${exactDiamonds(model.roundNumber)} Questions`}
                            ink="blue"
                            onClick={() => onReviewSession(model.sessionId)}
                        />
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
