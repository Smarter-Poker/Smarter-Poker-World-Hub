import QuestionShow, { useQuestionRace } from '../QuestionShow';
import { useEffect, useMemo, useRef, useState } from 'react';
import TriviaAnswerOption from '../TriviaAnswerOption';
import TriviaCardText from '../TriviaCardText';
import DeterministicPotOddsBar from '../DeterministicPotOddsBar';
import TriviaQuestionProgress from '../TriviaQuestionProgress';
import { TriviaGlassAction } from '../console/TriviaConsole';
import { toTitleCase } from '../../../lib/trivia/titleCase';
import { playDealerClick } from '../../../lib/trivia/triviaAudio';
import { nightlyDisplayName } from '../../../lib/trivia/nightlyDisplayName.mjs';
import { AnswerFeedbackStamp, RoundRecapPanel, ShotClockRing } from './TournamentLiveDeck';
import {
    eventClockLabel,
    eventReminderClockLabel,
    eventShortClockLabel,
    eventSlotName,
    isNightlySlot,
} from './eventSlots.mjs';
import { TournamentRaceBar } from './TournamentLiveMoments';
import {
    TOURNAMENT_TABS,
    buildBracketPathSummary,
    buildNightlyPayoutLadder,
    buildTournamentHistoryStats,
    currentPathMatchupIds,
    exactDiamonds,
    findMyBracketFocus,
    formatCountdown,
    formatTieBreakReason,
    formatTournamentHorseCount,
    formatTournamentSupportReceipt,
    participantLabel,
    prizePoolRows,
    registrationAction,
    secondsUntil,
    sessionProgress,
    tournamentViewState,
} from './tournamentModel.mjs';

export { exactDiamonds } from './tournamentModel.mjs';

function safeDate(value) {
    const date = new Date(value || '');
    return Number.isNaN(date.getTime()) ? null : date;
}

function formatLocalTime(value) {
    const date = safeDate(value);
    if (!date) return 'Awaiting Schedule';
    return date.toLocaleString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    });
}

function formatOfficialStart(tournament) {
    if (!tournament) return 'Awaiting Schedule';
    const raw = String(tournament.localStartTime || '20:00');
    const [hourText, minuteText] = raw.split(':');
    const hour = Number(hourText);
    const minute = Number(minuteText) || 0;
    if (!Number.isFinite(hour)) return `${tournament.localDate || ''} 8:00 PM CT`.trim();
    const suffix = hour >= 12 ? 'PM' : 'AM';
    const clock = `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
    return `${tournament.localDate || ''} ${clock} CT`.trim();
}

function stateLabel(state) {
    return ({
        'no-event': 'No Event',
        'not-open': 'Registration Not Open',
        open: 'Registration Open',
        full: 'Human Field Full',
        closed: 'Registration Closed',
        entered: 'Entered',
        countdown: 'Round Countdown',
        play: 'Ready To Play',
        playing: 'Playing',
        waiting: 'Waiting',
        advance: 'Advanced',
        eliminated: 'Eliminated',
        champion: 'Champion',
        cancelled: 'Cancelled',
        refund: 'Refund Pending',
        refunded: 'Refunded',
        settling: 'Settling',
        settled: 'Settled',
        paid: 'Paid',
    })[state] || toTitleCase(String(state || 'Scheduled').replace(/_/g, ' '));
}

function valueInk(state) {
    if (['open', 'entered', 'advance', 'champion', 'paid', 'refunded'].includes(state)) return 'green';
    if (['cancelled', 'refund', 'eliminated'].includes(state)) return 'red';
    return 'blue';
}

export function TournamentRows({ rows, label }) {
    const list = (rows || []).filter(row => row && row.value !== undefined && row.value !== null && row.value !== '');
    if (list.length === 0) return null;
    return (
        <ul className="tc-rows" aria-label={label}>
            {list.map((row, index) => (
                <li key={`${row.label}-${index}`} className={row.wrap ? 'tc-row tt-row--wrap' : 'tc-row'}>
                    <span className="tc-row__label">{row.label}</span>
                    <span
                        className={`tc-row__value${row.ink ? ` tc-ink--${row.ink}` : ''}`}
                        data-preserve-case={row.preserveCase ? 'true' : undefined}
                    >
                        {row.value}
                    </span>
                </li>
            ))}
        </ul>
    );
}

export function TournamentStateBanner({ title, message, tone = 'blue', role = 'status', action }) {
    return (
        <div className="tt-state" role={role}>
            <strong className={`tt-state__title tc-ink--${tone}`}>{title}</strong>
            {message ? <p>{message}</p> : null}
            {action ? <TriviaGlassAction {...action} /> : null}
        </div>
    );
}

// Phones show the four views a player needs during an event; the rest open
// from More. TOURNAMENT_TABS stays the single list of views.
const PRIMARY_TAB_IDS = new Set(['run', 'bracket', 'field', 'results']);

export function TournamentTabs({ value, onChange, disabled = [] }) {
    const [moreOpen, setMoreOpen] = useState(false);
    const primary = TOURNAMENT_TABS.filter(tab => PRIMARY_TAB_IDS.has(tab.id));
    const secondary = TOURNAMENT_TABS.filter(tab => !PRIMARY_TAB_IDS.has(tab.id));
    const activeSecondary = secondary.find(tab => tab.id === value) || null;
    const pick = (id) => {
        setMoreOpen(false);
        onChange(id);
    };
    const renderTab = (tab, extra = {}) => (
        <button
            key={tab.id}
            type="button"
            className="tc-word"
            aria-pressed={value === tab.id}
            disabled={disabled.includes(tab.id)}
            onClick={() => pick(tab.id)}
            {...extra}
        >
            {tab.label}
        </button>
    );
    return (
        <nav
            className="tt-tabs"
            aria-label="Nightly Tournament Views"
            data-more-open={moreOpen ? 'true' : 'false'}
            onKeyDown={(event) => { if (event.key === 'Escape' && moreOpen) { setMoreOpen(false); event.stopPropagation(); } }}
        >
            {primary.map(tab => renderTab(tab))}
            <button
                type="button"
                className="tc-word tt-tabs__more-toggle"
                data-tabs-more-toggle="true"
                data-holds-active={activeSecondary ? 'true' : 'false'}
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen(open => !open)}
            >
                {activeSecondary ? `More: ${activeSecondary.label}` : 'More'}
            </button>
            <div id="tt-tabs-more" className="tt-tabs__more" data-tabs-more="true">
                {secondary.map(tab => renderTab(tab, { 'data-tab-secondary': 'true' }))}
            </div>
        </nav>
    );
}

export function TournamentEventLedger({ tournament, summary, nowMs, onReminder, reminderSlot = null }) {
    const [obsAspect, setObsAspect] = useState('16:9');
    const [obsCopied, setObsCopied] = useState(false);

    if (!tournament) {
        return (
            <section className="tt-ledger tt-section" aria-labelledby="tt-ledger-title">
                <h2 id="tt-ledger-title" className="tc-label">Event Ledger</h2>
                <TournamentStateBanner title="No Nightly Event" message="The Server Has Not Published A Nightly Tournament In This Schedule Window." tone="muted" />
            </section>
        );
    }
    const format = tournament.format || {};
    const startsIn = secondsUntil(tournament.startsAt, nowMs);
    const closesIn = secondsUntil(tournament.registrationClosesAt, nowMs);
    const transition = Array.isArray(format.transitionSeconds) ? format.transitionSeconds.filter(Number.isFinite) : [];
    const rulesState = tournamentViewState({ tournament, nowMs });
    const showReminders = !['settled', 'cancelled'].includes(tournament.state);
    const payoutLadder = buildNightlyPayoutLadder(tournament);
    const obsOverlayPath = `/embed/trivia-live/${encodeURIComponent(tournament.tournamentId || 'latest')}?aspect=${encodeURIComponent(obsAspect)}&theme=transparent`;
    const handleCopyObsOverlayUrl = async () => {
        const origin = typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : 'https://smarter.poker';
        const fullUrl = `${origin}${obsOverlayPath}`;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(fullUrl);
            }
            setObsCopied(true);
            if (typeof window !== 'undefined') {
                window.setTimeout(() => setObsCopied(false), 2600);
            }
        } catch {
            setObsCopied(true);
            if (typeof window !== 'undefined') {
                window.setTimeout(() => setObsCopied(false), 2600);
            }
        }
    };
    return (
        <section className="tt-ledger tt-section" aria-labelledby="tt-ledger-title">
            <h2 id="tt-ledger-title" className="tc-label">Event Ledger</h2>
            <p className={`tt-ledger__state tc-ink--${valueInk(rulesState)}`}>{stateLabel(rulesState)}</p>
            <TournamentRows
                label="Nightly Tournament Terms"
                rows={[
                    { label: 'Official Start', value: formatOfficialStart(tournament), wrap: true },
                    { label: 'Your Local Time', value: formatLocalTime(tournament.startsAt), wrap: true },
                    closesIn !== null && rulesState === 'open' ? { label: 'Registration Closes In', value: formatCountdown(closesIn), ink: 'blue' } : null,
                    startsIn !== null && startsIn > 0 ? { label: 'Starts In', value: formatCountdown(startsIn), ink: 'blue' } : null,
                    { label: 'Entry', value: `${exactDiamonds(tournament.entryFee)} Diamonds` },
                    { label: 'Rake', value: `${exactDiamonds(tournament.rakePerEntry)} Diamond${Number(tournament.rakePerEntry) === 1 ? '' : 's'}` },
                    ...prizePoolRows(tournament),
                    { label: 'Human Field', value: exactDiamonds(tournament.humansEntered) },
                    { label: 'House Players', value: formatTournamentHorseCount(tournament), ink: 'blue' },
                    { label: 'Capacity', value: exactDiamonds(tournament.bracketCapacity) },
                    { label: 'Rules', value: tournament.rulesVersionId, wrap: true, preserveCase: true },
                    { label: 'Questions Per Round', value: exactDiamonds(format.questionsPerRound) },
                    { label: 'Server Shot Clock', value: Number.isFinite(format.shotClockSeconds) ? `${format.shotClockSeconds} Seconds` : null },
                    { label: 'Server Round Window', value: Number.isFinite(format.roundWindowSeconds) ? `${Math.trunc(format.roundWindowSeconds / 60)} Minutes` : null },
                    { label: 'Round Transition', value: transition.length > 1 ? `${transition[0]} To ${transition[transition.length - 1]} Seconds` : transition.length ? `${transition[0]} Seconds` : null },
                    summary?.field ? { label: 'Byes', value: exactDiamonds(summary.field.byes) } : null,
                ]}
            />
            {payoutLadder ? (
                <div
                    data-nightly-payout-ladder="true"
                    style={{
                        marginTop: '12px',
                        padding: '10px 12px',
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#0a1829',
                    }}
                >
                    <p className="tc-label" style={{ margin: '0 0 6px' }}>
                        {payoutLadder.basis === 'projected'
                            ? `Projected Top ${exactDiamonds(payoutLadder.paidPlaces)} Payout Ladder`
                            : `Top ${exactDiamonds(payoutLadder.paidPlaces)} Payout Ladder`}
                    </p>
                    <ul className="tc-rows" aria-label="Nightly Tournament Payout Ladder">
                        {payoutLadder.tiers.map((tier) => (
                            <li key={tier.finishTier} className="tc-row">
                                <span className="tc-row__label">{tier.label} ({tier.pctLabel}{tier.places > 1 ? ' Each' : ''})</span>
                                <span className="tc-row__value tc-ink--green">
                                    {exactDiamonds(tier.eachAmount)} Diamonds{tier.places > 1 ? ' Each' : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
            <p className="tt-warmup">
                <a className="tc-word" href="/hub/trivia/daily" data-testid="nightly-warmup-daily">Warm Up With The Daily</a>
            </p>
            {showReminders && (onReminder || reminderSlot) ? (
                <div className="tt-actions">
                    {reminderSlot}
                    {onReminder ? <TriviaGlassAction label="Add Event To Calendar" onClick={onReminder} /> : null}
                    <a
                        href={isNightlySlot(tournament) ? '/api/trivia/nightly-calendar.ics' : '/api/trivia/nightly-calendar.ics?slot=matinee'}
                        data-nightly-calendar-feed="true"
                        className="tc-word tc-ink--blue"
                        style={{
                            minHeight: '44px',
                            padding: '8px 12px',
                            border: '1px solid #445e77',
                            borderRadius: '8px',
                            background: '#050607',
                            display: 'inline-flex',
                            alignItems: 'center',
                            textDecoration: 'none',
                            fontSize: '0.84rem',
                        }}
                    >
                        {isNightlySlot(tournament) ? 'Subscribe 8 PM CT Daily (ICS)' : 'Subscribe 1 PM CT Daily (ICS)'}
                    </a>
                </div>
            ) : null}
            <div
                data-obs-overlay-discovery="true"
                style={{
                    marginTop: '10px',
                    padding: '10px 12px',
                    border: '1px solid #445e77',
                    borderRadius: '8px',
                    background: '#050607',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="tc-label">Stream / OBS Live Overlay</span>
                    <div role="group" aria-label="OBS Overlay Aspect Ratio" style={{ display: 'inline-flex', gap: '6px' }}>
                        {['16:9', '9:16'].map((ratio) => (
                            <button
                                key={ratio}
                                type="button"
                                aria-pressed={obsAspect === ratio}
                                data-obs-aspect={ratio}
                                onClick={() => {
                                    setObsAspect(ratio);
                                    setObsCopied(false);
                                }}
                                style={{
                                    minHeight: '44px',
                                    minWidth: '52px',
                                    padding: '6px 10px',
                                    border: obsAspect === ratio ? '1px solid #86daff' : '1px solid #445e77',
                                    borderRadius: '6px',
                                    background: obsAspect === ratio ? '#0a1829' : '#050607',
                                    color: obsAspect === ratio ? '#86daff' : '#bdd0e2',
                                    fontSize: '0.8rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                }}
                            >
                                {ratio}
                            </button>
                        ))}
                    </div>
                </div>
                <button
                    type="button"
                    className="tc-word tc-ink--blue"
                    data-copy-obs-overlay-url="true"
                    data-obs-overlay-url={obsOverlayPath}
                    onClick={handleCopyObsOverlayUrl}
                    style={{
                        minHeight: '44px',
                        padding: '8px 12px',
                        border: '1px solid #86daff',
                        borderRadius: '8px',
                        background: '#0a1829',
                        color: '#f2f7ff',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'center',
                    }}
                >
                    {obsCopied ? `Copied OBS Overlay URL (${obsAspect})` : `Copy OBS Overlay URL (${obsAspect})`}
                </button>
                {obsCopied ? (
                    <span role="status" aria-live="polite" style={{ color: '#4ade80', fontSize: '0.8rem', fontWeight: 700 }}>
                        Transparent OBS Browser Source URL Copied ({obsAspect}).
                    </span>
                ) : null}
            </div>
            <details className="tt-rules">
                <summary>How The Bracket Decides</summary>
                <p>More Correct Answers, Then Lower Total Answer Time, Then Earlier Completion, Then Better Seed.</p>
                <p>No-Shows Score Zero With Maximum Time. A Double No-Show Advances The Better Seed.</p>
                <p>Byes Go To The Top Seeds. Open Seats Are Filled By Smarter.Poker House Players, Counted In The Event Ledger.</p>
            </details>
        </section>
    );
}

function OpponentProgressPulse({ pulse, compact = false }) {
    if (!pulse) return null;
    const fillHex = pulse.tone === 'green'
        ? '#4ade80'
        : pulse.tone === 'red'
            ? '#f02849'
            : '#45adff';
    return (
        <div
            className="tt-opponent-pulse"
            data-opponent-pulse="true"
            data-opponent-state={pulse.seatState}
            role="status"
            aria-live="polite"
            style={{
                marginTop: compact ? '10px' : '12px',
                padding: compact ? '8px 10px' : '10px 12px',
                border: '1px solid #445e77',
                borderRadius: '8px',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="tc-label" style={{ color: '#bdd0e2' }}>
                    Opponent Pulse: <strong className={pulse.isHorse ? 'tc-ink--blue' : 'tc-ink--silver'} data-preserve-case="true">{pulse.opponentName}</strong>
                </span>
                <span className={`tc-ink--${pulse.tone}`} style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                    {pulse.statusLabel} ({exactDiamonds(pulse.answered)} / {exactDiamonds(pulse.questionCount)} Answered)
                </span>
            </div>
            <div
                role="progressbar"
                aria-label={`${pulse.opponentName} Answered Progress`}
                aria-valuemin={0}
                aria-valuemax={pulse.questionCount}
                aria-valuenow={pulse.answered}
                style={{
                    width: '100%',
                    height: '6px',
                    borderRadius: '999px',
                    background: '#050607',
                    border: '1px solid #445e77',
                    overflow: 'hidden',
                }}
            >
                <div
                    style={{
                        width: `${pulse.progressPct}%`,
                        height: '100%',
                        background: fillHex,
                        borderRadius: '999px',
                    }}
                />
            </div>
        </div>
    );
}

function BracketPathStrip({ pathSummary }) {
    if (!pathSummary || !Array.isArray(pathSummary.rounds) || pathSummary.rounds.length === 0) return null;
    return (
        <div
            data-bracket-path-summary="true"
            style={{
                marginTop: '10px',
                padding: '10px 12px',
                border: '1px solid #445e77',
                borderRadius: '8px',
                background: '#050607',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="tc-label">Path To The Final</span>
                {pathSummary.playersRemaining !== null ? (
                    <span className="tc-ink--blue" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                        {pathSummary.playersRemaining === 1
                            ? 'Champion Crowned'
                            : `${exactDiamonds(pathSummary.playersRemaining)} Players Remaining`}
                    </span>
                ) : null}
            </div>
            <ol
                aria-label="Your Path Across Tournament Rounds"
                style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '6px',
                }}
            >
                {pathSummary.rounds.map((step) => {
                    const borderColor = step.status === 'won' || step.status === 'bye'
                        ? '#4ade80'
                        : step.status === 'live'
                            ? '#86daff'
                            : step.status === 'lost'
                                ? '#f02849'
                                : '#445e77';
                    const textInk = step.status === 'won' || step.status === 'bye'
                        ? 'tc-ink--green'
                        : step.status === 'live'
                            ? 'tc-ink--blue'
                            : step.status === 'lost'
                                ? 'tc-ink--red'
                                : 'tc-ink--muted';
                    const statusMarker = step.status === 'won'
                        ? 'W'
                        : step.status === 'bye'
                            ? 'Bye'
                            : step.status === 'live'
                                ? 'Live'
                                : step.status === 'lost'
                                    ? 'L'
                                    : 'Next';
                    return (
                        <li
                            key={step.roundNumber}
                            data-path-round={step.roundNumber}
                            data-path-status={step.status}
                            data-status-marker={statusMarker}
                            aria-label={`${step.label} ${statusMarker}`}
                            className={textInk}
                            style={{
                                padding: '4px 8px',
                                border: `1px solid ${borderColor}`,
                                borderRadius: '6px',
                                background: '#0a1829',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                            }}
                        >
                            <span>{statusMarker}</span>{' '}<span>{step.label}</span>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

function PostRoundRecapCard({ recap, myRun = null, nowMs, myFocus, onJumpToMyMatch, onReviewSession }) {
    if (!recap) return null;
    return (
        <section
            className="tt-post-round-recap"
            data-post-round-recap="true"
            aria-label={`Round ${exactDiamonds(recap.roundNumber)} Bracket Recap`}
        >
            <span className="tc-label">Round {exactDiamonds(recap.roundNumber)} Recap</span>
            <RoundRecapPanel
                recap={recap}
                myRun={myRun}
                nowMs={nowMs}
                onReviewSession={onReviewSession}
                onViewBracket={onJumpToMyMatch && myFocus ? onJumpToMyMatch : null}
            />
        </section>
    );
}

function RunHistory({ history }) {
    if (!Array.isArray(history) || history.length === 0) return null;
    return (
        <ol className="tt-run-history" aria-label="Your Completed Tournament Rounds">
            {history.map(item => (
                <li key={item.matchupId || item.roundNumber}>
                    <span>Round {item.roundNumber}</span>
                    <strong className={item.result === 'lost' ? 'tc-ink--red' : 'tc-ink--green'}>{toTitleCase(item.result)}</strong>
                    <span>{participantLabel(item.opponent, item.result === 'bye' ? 'Bye' : 'Opponent')}</span>
                </li>
            ))}
        </ol>
    );
}

function WhyYouBustedCard({ eliminationLeak, onReviewSession }) {
    if (!eliminationLeak) return null;
    const weakest = eliminationLeak.weakestCategory || null;
    const tieBreakInfo = formatTieBreakReason(eliminationLeak.decidedReason);
    const drillHref = weakest?.drillHref || '/hub/trivia/study';
    return (
        <section
            data-why-you-busted="true"
            aria-label="Why You Busted Leak Summary"
            style={{
                marginTop: '10px',
                padding: '12px',
                border: '1px solid #f02849',
                borderRadius: '8px',
                background: '#050607',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="tc-label tc-ink--red">Why You Busted</span>
                <span className="tc-ink--muted" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    Round {exactDiamonds(eliminationLeak.roundNumber)} | {exactDiamonds(eliminationLeak.missedCount)} Of {exactDiamonds(eliminationLeak.totalQuestions)} Missed
                </span>
            </div>
            {weakest ? (
                <p style={{ margin: 0, color: '#f2f7ff', fontSize: '0.9rem' }}>
                    Weakest Spot: <strong className="tc-ink--blue">{weakest.label}</strong> ({exactDiamonds(weakest.correct)} / {exactDiamonds(weakest.total)} Correct, {exactDiamonds(weakest.accuracy)}%)
                </p>
            ) : (
                <p style={{ margin: 0, color: '#f2f7ff', fontSize: '0.9rem' }}>
                    {eliminationLeak.missedCount === 0
                        ? 'Zero Missed Answers. Speed Decided This Round.'
                        : `${exactDiamonds(eliminationLeak.missedCount)} Missed Spots Decided This Round.`}
                </p>
            )}
            {tieBreakInfo?.isTieBreak ? (
                <p style={{ margin: 0, color: '#86daff', fontSize: '0.84rem', fontWeight: 600 }}>
                    {tieBreakInfo.label}
                </p>
            ) : null}
            <div className="tt-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <a
                    href={drillHref}
                    className="tc-word tc-ink--blue"
                    style={{
                        minHeight: '44px',
                        padding: '8px 12px',
                        border: '1px solid #86daff',
                        borderRadius: '8px',
                        background: '#0a1829',
                        display: 'inline-flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                    }}
                >
                    Train This Spot
                </a>
                <a
                    href="/hub/trivia/study"
                    className="tc-word tc-ink--silver"
                    style={{
                        minHeight: '44px',
                        padding: '8px 12px',
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#0a1829',
                        display: 'inline-flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                        fontSize: '0.84rem',
                    }}
                >
                    Drill Missed Questions
                </a>
                {onReviewSession && eliminationLeak.sessionId ? (
                    <TriviaGlassAction
                        label={`Review Round ${exactDiamonds(eliminationLeak.roundNumber)}`}
                        ink="blue"
                        onClick={() => onReviewSession(eliminationLeak.sessionId)}
                    />
                ) : null}
            </div>
        </section>
    );
}

export function TournamentMyRun({
    tournament,
    summary = null,
    myRun,
    receipt,
    currentMatch,
    nowMs,
    signedIn,
    pending,
    onEnter,
    onSignIn,
    onPlay,
    opponentPulse = null,
    postRoundRecap = null,
    eliminationLeak = null,
    myBracketFocus = null,
    onJumpToMyMatch = null,
    onReviewSession = null,
    onWatchFinalTable = null,
    roadToFinalSlot = null,
}) {
    const [inviteStatus, setInviteStatus] = useState('');
    const viewState = tournamentViewState({ tournament, myRun, receipt, nowMs });
    const action = registrationAction(tournament, myRun, nowMs);
    const entered = Boolean(myRun?.entered || tournament?.viewer?.entered);
    const current = myRun?.current;
    const deadline = current?.deadlineAt ? secondsUntil(current.deadlineAt, nowMs) : null;
    const opens = current?.opensAt ? secondsUntil(current.opensAt, nowMs) : null;
    const opponent = current?.opponent;
    const canPlay = current?.phase === 'playing';
    const currentMatchup = currentMatch?.matchup;
    const pathSummary = useMemo(
        () => buildBracketPathSummary({ myRun, summary, tournament }),
        [myRun, summary, tournament],
    );

    const handleInviteFriend = async () => {
        if (typeof window === 'undefined') return;
        const eventParam = tournament?.tournamentId ? `event=${encodeURIComponent(tournament.tournamentId)}&` : '';
        const inviteUrl = `https://smarter.poker/hub/trivia/tournaments?${eventParam}ref=trivia_invite`;
        const slotClock = eventShortClockLabel(tournament);
        const slotName = eventSlotName(tournament);
        const entryFeeText = Number(tournament?.entryFee) > 0
            ? `${exactDiamonds(tournament.entryFee)} Diamonds Entry`
            : 'Free Entry';
        const inviteTitle = `${slotClock} ${slotName} Poker Trivia`;
        const inviteText = `Join Me In The ${slotClock} Smarter.Poker ${slotName} Trivia Bracket (${entryFeeText}): ${inviteUrl}`;
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share({ title: inviteTitle, text: inviteText, url: inviteUrl });
                setInviteStatus('Invite Shared');
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(inviteUrl);
                setInviteStatus('Invite Link Copied');
                return;
            }
            setInviteStatus('Invite Link Ready');
        } catch (_err) {
            setInviteStatus('Invite Cancelled');
        }
    };
    return (
        <section className="tt-run tt-section" aria-labelledby="tt-run-title" data-view-state={viewState}>
            <h2 id="tt-run-title" className="tc-label">My Run</h2>
            {!signedIn ? (
                <TournamentStateBanner title="Sign In To Enter" message="Your Entry, Run, Settlement, And Receipt Stay Bound To Your Account." action={{ label: 'Sign In', onClick: onSignIn }} />
            ) : !entered ? (
                <>
                    <TournamentStateBanner
                        title={stateLabel(viewState)}
                        message={viewState === 'open'
                            ? (action?.seatTicket
                                ? 'Your Daily Score Earned You A Free Seat. The Trivia Treasury Pays Your Entry, And Any Prize You Win Is Yours.'
                                : action?.free
                                ? 'Your First Nightly Is Free. The Trivia Treasury Pays Your Entry, And Any Prize You Win Is Yours.'
                                : 'One Server Entry Hold Covers This Event. Repeating The Same Entry Request Never Charges Again.')
                            : 'Your Account Has No Entry In This Event.'}
                        tone={valueInk(viewState)}
                    />
                    {action?.kind === 'enter' ? <TriviaGlassAction label={pending === 'enter' ? 'Entering' : action.label} disabled={Boolean(pending)} onClick={onEnter} /> : action ? <p className="tt-run__action-state tc-ink--muted">{action.label}</p> : null}
                </>
            ) : !myRun?.entered ? (
                <TournamentStateBanner
                    title="Run Refresh Delayed"
                    message="Your Entry Is Confirmed. The Tournament Desk Is Reconnecting To Your Server-Owned Run; No New Entry Can Be Created From This State."
                    tone="blue"
                />
            ) : (
                <>
                    <p className={`tt-run__state tc-ink--${valueInk(viewState)}`}>{stateLabel(viewState)}</p>
                    <TournamentRows
                        label="Your Tournament Run"
                        rows={[
                            { label: 'Player', value: participantLabel(myRun.entrant, 'You'), wrap: true },
                            myRun.entrant?.seed ? { label: 'Seed', value: exactDiamonds(myRun.entrant.seed) } : null,
                            myRun.entrant?.rank ? { label: 'Rank', value: exactDiamonds(myRun.entrant.rank), ink: 'blue' } : null,
                            current?.roundNumber ? { label: 'Round', value: exactDiamonds(current.roundNumber) } : null,
                            opponent ? { label: 'Opponent', value: participantLabel(opponent), wrap: true, ink: opponent.participantKind === 'horse' ? 'blue' : undefined } : null,
                            current?.seat ? { label: 'Answered', value: exactDiamonds(current.seat.answered) } : null,
                            opens !== null && opens > 0 ? { label: 'Round Opens In', value: formatCountdown(opens), ink: 'blue' } : null,
                            deadline !== null ? { label: 'Server Deadline', value: formatCountdown(deadline), ink: deadline <= 30 ? 'red' : 'blue' } : null,
                            currentMatchup?.decidedReason ? { label: 'Decision', value: toTitleCase(currentMatchup.decidedReason.replace(/_/g, ' ')), wrap: true } : null,
                            receipt?.payout ? { label: 'Payout', value: `${exactDiamonds(receipt.payout.amount)} Diamonds`, ink: 'green' } : null,
                            receipt?.refund ? { label: 'Refund', value: `${exactDiamonds(receipt.refund.amount)} Diamonds`, ink: 'green' } : null,
                        ]}
                    />
                    {opponentPulse ? <OpponentProgressPulse pulse={opponentPulse} /> : null}
                    {pathSummary && (myRun?.history?.length > 0 || current?.roundNumber) ? (
                        <BracketPathStrip pathSummary={pathSummary} />
                    ) : null}
                    {canPlay ? (
                        <>
                            <p className="tt-run__notice tc-ink--green" role="status">
                                {`Round ${exactDiamonds(current.roundNumber)} Is Live. Your Questions Open Automatically - Tap Below If They Do Not.`}
                            </p>
                            <div className="tt-actions">
                                <TriviaGlassAction
                                    label={pending === 'play' || pending === 'resume' ? 'Opening Your Questions' : `Play Round ${exactDiamonds(current.roundNumber)} Now`}
                                    ink="green"
                                    disabled={Boolean(pending)}
                                    onClick={onPlay}
                                />
                            </div>
                        </>
                    ) : null}
                    {current?.phase === 'countdown' ? (
                        <p className="tt-run__notice tc-ink--blue" role="status">
                            {`Round ${exactDiamonds(current.roundNumber)} Starts ${opens !== null && opens > 0 ? `In ${formatCountdown(opens)}` : 'Now'}. Stay On This Page And Your Questions Open Automatically.`}
                        </p>
                    ) : null}
                    {viewState === 'entered' ? (
                        <>
                            <p className="tt-run__notice tc-ink--green">{`You Are In. We Send You A Push At ${eventReminderClockLabel(tournament)}, And Round 1 Starts Automatically On This Page At ${eventClockLabel(tournament)}.`}</p>
                            <div className="tt-actions" style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }} data-nightly-invite-friend="true">
                                <TriviaGlassAction
                                    label={inviteStatus || 'Invite A Friend'}
                                    ink="blue"
                                    onClick={handleInviteFriend}
                                />
                            </div>
                        </>
                    ) : null}
                    {viewState === 'advance' ? <p className="tt-run__notice tc-ink--green">You Advanced. Your Next Round Starts Automatically On This Page, And We Push You When It Is Live.</p> : null}
                    {viewState === 'waiting' ? <p className="tt-run__notice tc-ink--blue">Your Seat Is Recorded. The Server Is Waiting For The Opponent Or Round Decision.</p> : null}
                    {viewState === 'settling' ? <p className="tt-run__notice tc-ink--blue">The Result Is Locked While The Settlement Receipt Is Prepared.</p> : null}
                    {viewState === 'refund' ? <p className="tt-run__notice tc-ink--red">This Event Was Cancelled. Every Stored Entry Is Refunded Through The Original Tournament Ledger.</p> : null}
                    {viewState === 'eliminated' && eliminationLeak ? (
                        <WhyYouBustedCard
                            eliminationLeak={eliminationLeak}
                            onReviewSession={onReviewSession}
                        />
                    ) : null}
                    {viewState === 'eliminated' && typeof onWatchFinalTable === 'function' ? (
                        <div className="tt-actions" style={{ marginTop: '10px' }} data-watch-final-table="true">
                            <TriviaGlassAction
                                label="Watch Final Table"
                                ink="blue"
                                onClick={onWatchFinalTable}
                            />
                        </div>
                    ) : null}
                    {postRoundRecap ? (
                        <PostRoundRecapCard
                            recap={postRoundRecap}
                            myRun={myRun}
                            nowMs={nowMs}
                            myFocus={myBracketFocus}
                            onJumpToMyMatch={onJumpToMyMatch}
                            onReviewSession={onReviewSession}
                        />
                    ) : (myBracketFocus && onJumpToMyMatch ? (
                        <div className="tt-actions" style={{ marginTop: '10px' }}>
                            <TriviaGlassAction
                                label="Jump To My Match"
                                ink="blue"
                                onClick={onJumpToMyMatch}
                            />
                        </div>
                    ) : null)}
                    {roadToFinalSlot}
                    <RunHistory history={myRun.history} />
                </>
            )}
        </section>
    );
}

function Seat({ seat, winnerEntrantId }) {
    if (!seat) return <span className="tt-bracket-seat tc-ink--muted">Open Seat</span>;
    const winner = winnerEntrantId && winnerEntrantId === seat.entrantId;
    return (
        <span className={`tt-bracket-seat ${winner ? 'tc-ink--green' : seat.participantKind === 'horse' ? 'tc-ink--blue' : 'tc-ink--silver'}`}>
            <strong>{participantLabel(seat)}</strong>
            <small>{seat.state === 'bye' ? 'Bye' : `${exactDiamonds(seat.answered)} Answered`}</small>
            {seat.correct !== null && seat.correct !== undefined ? <small>{exactDiamonds(seat.correct)} Correct</small> : null}
        </span>
    );
}

export function TournamentBracketViewport({
    bracket,
    summary,
    myRun,
    loading,
    error,
    round,
    query,
    onQuery,
    onRound,
    onPage,
    onRetry,
    focusToken = 0,
    onJumpToMyMatch = null,
    tournamentId = null,
}) {
    const [copiedBracketLink, setCopiedBracketLink] = useState(false);
    const scrollerRef = useRef(null);
    const lastFocusedTokenRef = useRef(0);
    const pathIds = useMemo(() => currentPathMatchupIds(myRun), [myRun]);
    const myFocus = useMemo(() => findMyBracketFocus({ myRun }), [myRun]);
    const rounds = Number(bracket?.roundCount || summary?.field?.rounds || 0);
    const normalizedQuery = String(query || '').trim().toLowerCase();
    const items = (bracket?.items || []).filter(matchup => !normalizedQuery || (matchup.seats || []).some(seat => participantLabel(seat).toLowerCase().includes(normalizedQuery)));
    const offset = Number(bracket?.offset || 0);
    const limit = Number(bracket?.limit || 64);
    const total = Number(bracket?.total || 0);

    const handleCopyBracketLink = async () => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams();
        if (tournamentId) params.set('event', String(tournamentId));
        params.set('round', String(round || 1));
        params.set('tab', 'bracket');
        params.set('ref', 'trivia_share');
        const link = `https://smarter.poker/hub/trivia/tournaments?${params.toString()}`;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(link);
                setCopiedBracketLink(true);
                window.setTimeout(() => setCopiedBracketLink(false), 2400);
            }
        } catch (_err) {
            setCopiedBracketLink(false);
        }
    };

    useEffect(() => {
        if (!focusToken || focusToken === lastFocusedTokenRef.current) return;
        if (loading || !scrollerRef.current || items.length === 0) return;
        const container = scrollerRef.current;
        const target = (myFocus?.matchupId
            ? container.querySelector(`li[data-matchup-id="${CSS?.escape ? CSS.escape(myFocus.matchupId) : myFocus.matchupId}"]`)
            : null)
            || container.querySelector('li[data-current-path="true"]');
        if (!target) return;
        lastFocusedTokenRef.current = focusToken;
        target.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        target.focus?.({ preventScroll: true });
    }, [focusToken, items.length, loading, myFocus?.matchupId]);

    function pan(event) {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        const amount = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -240 : 240;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') scrollerRef.current?.scrollBy({ left: amount, behavior: 'auto' });
        else scrollerRef.current?.scrollBy({ top: amount, behavior: 'auto' });
        event.preventDefault();
        event.stopPropagation();
    }
    return (
        <section className="tt-bracket tt-section" aria-labelledby="tt-bracket-title">
            <div className="tt-section-head">
                <h2 id="tt-bracket-title" className="tc-label">Tournament Bracket</h2>
                <span className="tc-ink--muted">Round {round || 1}</span>
            </div>
            {(myFocus && typeof onJumpToMyMatch === 'function') || tournamentId ? (
                <div className="tt-actions" style={{ marginBottom: '8px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {myFocus && typeof onJumpToMyMatch === 'function' ? (
                        <button
                            type="button"
                            className="tc-word tc-ink--blue"
                            data-jump-to-my-match="true"
                            style={{
                                minHeight: '44px',
                                padding: '6px 12px',
                                border: '1px solid #86daff',
                                borderRadius: '8px',
                                background: '#0a1829',
                                color: '#f2f7ff',
                                cursor: 'pointer',
                            }}
                            onClick={onJumpToMyMatch}
                        >
                            {myFocus.label}
                        </button>
                    ) : null}
                    {tournamentId ? (
                        <button
                            type="button"
                            className="tc-word tc-ink--silver"
                            data-copy-bracket-link="true"
                            style={{
                                minHeight: '44px',
                                padding: '6px 12px',
                                border: '1px solid #445e77',
                                borderRadius: '8px',
                                background: '#050607',
                                color: '#f2f7ff',
                                cursor: 'pointer',
                            }}
                            onClick={handleCopyBracketLink}
                        >
                            {copiedBracketLink ? 'Bracket Link Copied' : 'Copy Bracket Link'}
                        </button>
                    ) : null}
                </div>
            ) : null}
            {rounds > 0 ? (
                <nav className="tt-minimap" aria-label="Tournament Bracket Minimap">
                    {Array.from({ length: rounds }, (_, index) => index + 1).map(number => (
                        <button type="button" className="tc-word" key={number} aria-current={number === round ? 'true' : undefined} onClick={() => onRound(number)}>R{number}</button>
                    ))}
                </nav>
            ) : null}
            <label className="tt-search"><span>Search Loaded Round</span><input value={query} onChange={event => onQuery(event.target.value)} placeholder="Player Name" /></label>
            {loading ? <TournamentStateBanner title="Loading Bracket" message="Reading The Server Pairings." tone="muted" /> : null}
            {error ? <TournamentStateBanner title="Bracket Unavailable" message={error} tone="red" role="alert" action={{ label: 'Retry Bracket', onClick: onRetry }} /> : null}
            {!loading && !error && items.length === 0 ? <TournamentStateBanner title={normalizedQuery ? 'No Loaded Matchup Found' : 'Pairings Not Posted'} message={normalizedQuery ? 'Search The Field For The Full Server Roster, Or Load Another Bracket Page.' : 'This Round Will Appear After The Server Creates Its Pairings.'} tone="muted" /> : null}
            {!loading && !error && items.length > 0 ? (
                <div ref={scrollerRef} className="tt-bracket-scroll" tabIndex={0} role="region" aria-label={`Round ${round || 1} Matchups. Use Arrow Keys To Pan.`} onKeyDown={pan}>
                    <ol className="tt-bracket-list">
                        {items.map(matchup => {
                            const isMyPath = pathIds.has(matchup.matchupId);
                            return (
                                <li
                                    key={matchup.matchupId}
                                    className="tt-matchup"
                                    data-matchup-id={matchup.matchupId}
                                    data-current-path={isMyPath ? 'true' : 'false'}
                                    tabIndex={isMyPath ? -1 : undefined}
                                >
                                    <span className="tt-matchup__slot">Match {exactDiamonds(Number.isFinite(Number(matchup.slot)) ? Number(matchup.slot) + 1 : 1)}</span>
                                    <Seat seat={matchup.seats?.[0]} winnerEntrantId={matchup.winnerEntrantId} />
                                    <span className="tt-matchup__versus">{matchup.isBye ? 'Bye' : 'Vs'}</span>
                                    <Seat seat={matchup.seats?.[1]} winnerEntrantId={matchup.winnerEntrantId} />
                                    <span className={`tt-matchup__status tc-ink--${matchup.status === 'resolved' ? 'green' : matchup.status === 'ready' ? 'blue' : 'muted'}`}>{isMyPath ? 'Your Path: ' : ''}{toTitleCase(matchup.status)}</span>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            ) : null}
            {total > limit ? (
                <div className="tt-pager" aria-label="Bracket Pages">
                    <TriviaGlassAction label="Previous Matchups" disabled={offset <= 0 || loading} onClick={() => onPage(Math.max(0, offset - limit))} />
                    <span>{exactDiamonds(offset + 1)} To {exactDiamonds(Math.min(total, offset + limit))} Of {exactDiamonds(total)}</span>
                    <TriviaGlassAction label="Next Matchups" disabled={offset + limit >= total || loading} onClick={() => onPage(offset + limit)} />
                </div>
            ) : null}
        </section>
    );
}

export function TournamentFieldList({ field, loading, error, query, kind, onQuery, onKind, onSearch, onPage, onRetry }) {
    const offset = Number(field?.offset || 0);
    const limit = Number(field?.limit || 50);
    const total = Number(field?.total || 0);
    return (
        <section className="tt-field tt-section" aria-labelledby="tt-field-title">
            <div className="tt-section-head"><h2 id="tt-field-title" className="tc-label">Searchable Field</h2><span className="tc-ink--muted">{exactDiamonds(total)} Players</span></div>
            <form className="tt-field-search" onSubmit={event => { event.preventDefault(); onSearch(); }}>
                <label className="tt-search"><span>Player Name</span><input value={query} onChange={event => onQuery(event.target.value)} placeholder="Search The Field" /></label>
                <label className="tt-search"><span>Player Type</span><select value={kind} onChange={event => onKind(event.target.value)}><option value="">Everyone</option><option value="human">Humans</option><option value="horse">House Players</option></select></label>
                <TriviaGlassAction label="Search Field" disabled={loading} onClick={onSearch} />
            </form>
            {loading ? <TournamentStateBanner title="Loading Field" message="Reading The Server Roster." tone="muted" /> : null}
            {error ? <TournamentStateBanner title="Field Unavailable" message={error} tone="red" role="alert" action={{ label: 'Retry Field', onClick: onRetry }} /> : null}
            {!loading && !error && (field?.items || []).length === 0 ? <TournamentStateBanner title="No Players Found" message="Try A Different Name Or Player Type." tone="muted" /> : null}
            {!loading && !error && (field?.items || []).length > 0 ? (
                <div className="tt-field-scroll" tabIndex={0} role="region" aria-label="Paged Tournament Field">
                    <ol className="tt-field-list" start={offset + 1}>
                        {field.items.map(item => (
                            <li key={item.entrantId}>
                                <span className={item.participantKind === 'horse' ? 'tc-ink--blue' : 'tc-ink--silver'}>{participantLabel(item)}</span>
                                <span>{item.seed ? `Seed ${exactDiamonds(item.seed)}` : 'Awaiting Seed'}</span>
                                <strong className={item.status === 'eliminated' ? 'tc-ink--red' : item.status === 'champion' ? 'tc-ink--blue' : 'tc-ink--green'}>{toTitleCase(item.status)}</strong>
                            </li>
                        ))}
                    </ol>
                </div>
            ) : null}
            {total > limit ? (
                <div className="tt-pager" aria-label="Field Pages"><TriviaGlassAction label="Previous Players" disabled={offset <= 0 || loading} onClick={() => onPage(Math.max(0, offset - limit))} /><span>{exactDiamonds(offset + 1)} To {exactDiamonds(Math.min(total, offset + limit))} Of {exactDiamonds(total)}</span><TriviaGlassAction label="Next Players" disabled={offset + limit >= total || loading} onClick={() => onPage(offset + limit)} /></div>
            ) : null}
        </section>
    );
}

export function TournamentResults({ results, summary, loading, error, onPage, onRetry }) {
    const offset = Number(results?.offset || 0);
    const limit = Number(results?.limit || 50);
    const total = Number(results?.total || 0);
    return (
        <section className="tt-results tt-section" aria-labelledby="tt-results-title">
            <h2 id="tt-results-title" className="tc-label">Official Results</h2>
            {summary?.result?.champion ? <p className="tt-champion tc-ink--blue">Champion: {participantLabel(summary.result.champion)}</p> : null}
            {loading ? <TournamentStateBanner title="Loading Results" tone="muted" /> : null}
            {error ? <TournamentStateBanner title="Results Unavailable" message={error} tone="red" role="alert" action={{ label: 'Retry Results', onClick: onRetry }} /> : null}
            {!loading && !error && (results?.items || []).length === 0 ? (
                <TournamentStateBanner
                    title="Results Not Final"
                    message="Official Standings Post From The Settlement Engine."
                    tone="muted"
                    action={onRetry ? { label: 'Refresh Results', onClick: onRetry } : undefined}
                />
            ) : null}
            {!loading && !error && (results?.items || []).length > 0 ? (
                <ol className="tt-results-list" start={offset + 1}>
                    {results.items.map((item, idx) => <li key={`${item.entrantId || item.rank}-${idx}`}><strong>#{exactDiamonds(item.rank)}</strong><span className={item.participantKind === 'horse' ? 'tc-ink--blue' : 'tc-ink--silver'}>{participantLabel(item)}</span><span>{exactDiamonds(item.score)} Correct</span><span className="tc-ink--green">{exactDiamonds(item.payout)} Diamonds</span></li>)}
                </ol>
            ) : null}
            {total > limit ? <div className="tt-pager" aria-label="Result Pages"><TriviaGlassAction label="Previous Results" disabled={offset <= 0 || loading} onClick={() => onPage(Math.max(0, offset - limit))} /><span>{exactDiamonds(offset + 1)} To {exactDiamonds(Math.min(total, offset + limit))} Of {exactDiamonds(total)}</span><TriviaGlassAction label="Next Results" disabled={offset + limit >= total || loading} onClick={() => onPage(offset + limit)} /></div> : null}
        </section>
    );
}

async function computeTournamentSha256Hex(payloadText) {
    const raw = String(payloadText || '');
    try {
        if (typeof crypto !== 'undefined' && crypto?.subtle?.digest && typeof TextEncoder !== 'undefined') {
            const bytes = new TextEncoder().encode(raw);
            const digest = await crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
        }
    } catch {
        // Fallback deterministic digest when Web Crypto is unavailable.
    }
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < raw.length; i += 1) {
        const ch = raw.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= (ch + i);
        h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return `fallback-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function TournamentReceipt({ receipt, tournament = null, myRun = null, loading, error, signedIn, onSignIn, onRetry, onReturnCurrent = null }) {
    const [copiedNote, setCopiedNote] = useState('');
    const [proofDownloadedNote, setProofDownloadedNote] = useState('');
    const isSettledReceipt = Boolean(
        receipt
        && ['settled', 'refunded', 'voided'].includes(String(receipt?.settlement?.state || '').toLowerCase()),
    );
    const handleCopyReceipt = async () => {
        const text = formatTournamentSupportReceipt({ tournament, receipt, myRun });
        if (!text) return;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setCopiedNote('Receipt Summary Copied For Support.');
                return;
            }
        } catch {
            // Fall through to status notice.
        }
        setCopiedNote('Receipt References Are Displayed Above For Support.');
    };
    const handleDownloadFairPlayProof = async () => {
        if (typeof window === 'undefined' || typeof document === 'undefined' || !receipt) return;
        const core = {
            tournamentId: tournament?.tournamentId || receipt?.tournamentId || null,
            entrantId: myRun?.entrant?.entrantId || myRun?.entrant?.id || receipt?.entrantId || null,
            finalRank: myRun?.entrant?.rank ?? receipt?.finalRank ?? null,
            tiebreakMsTotal: myRun?.entrant?.tiebreakMsTotal ?? receipt?.tiebreakMsTotal ?? null,
            seedCommitment: tournament?.seedCommitment || receipt?.seedCommitment || receipt?.settlement?.idempotencyKey || null,
            payout: Number.isFinite(Number(receipt?.payout?.amount)) ? Number(receipt.payout.amount) : 0,
        };
        const sha256Proof = await computeTournamentSha256Hex(JSON.stringify(core));
        const proofPayload = {
            ...core,
            sha256Proof,
        };
        try {
            const blob = new Blob([`${JSON.stringify(proofPayload, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            const slug = String(core.tournamentId || 'tournament').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'tournament';
            anchor.download = `smarter-poker-tournament-fair-play-proof-${slug}.json`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);
            setProofDownloadedNote('Fair-Play Proof JSON Downloaded.');
        } catch {
            setProofDownloadedNote('Fair-Play Proof Unavailable In This Browser.');
        }
    };
    return (
        <section className="tt-receipt tt-section" aria-labelledby="tt-receipt-title">
            <div className="tt-section-head">
                <h2 id="tt-receipt-title" className="tc-label">Transaction Receipt</h2>
                {onReturnCurrent ? <TriviaGlassAction label="Return To Current Nightly" ink="blue" onClick={onReturnCurrent} /> : null}
            </div>
            {!signedIn ? <TournamentStateBanner title="Sign In For Your Receipt" action={{ label: 'Sign In', onClick: onSignIn }} /> : null}
            {signedIn && loading ? <TournamentStateBanner title="Loading Receipt" tone="muted" /> : null}
            {signedIn && error ? <TournamentStateBanner title="Receipt Unavailable" message={error} tone="red" role="alert" action={{ label: 'Retry Receipt', onClick: onRetry }} /> : null}
            {signedIn && !loading && !error && !receipt ? <TournamentStateBanner title="No Entry Receipt" message="No Entry Was Recorded For This Account In This Event." tone="muted" /> : null}
            {signedIn && receipt ? (
                <>
                    <TournamentRows label="Tournament Transaction References" rows={[
                        { label: 'Entry', value: `${exactDiamonds(receipt.entry?.amount)} Diamonds`, ink: 'blue' },
                        { label: 'Entry Reference', value: receipt.entry?.reference, wrap: true, preserveCase: true },
                        {
                            label: 'Funding Source',
                            value: (receipt.seatTicket || receipt.entry?.seatTicket || receipt.fundingSource === 'seat_ticket' || receipt.entry?.fundingSource === 'seat_ticket')
                                ? 'Daily Seat Ticket, Paid By The Trivia Treasury'
                                : receipt.entry?.fundingSource === 'promo_treasury'
                                    ? 'First Nightly Free, Paid By The Trivia Treasury'
                                    : toTitleCase(String(receipt.entry?.fundingSource || '').replace(/_/g, ' ')),
                            wrap: true,
                        },
                        { label: 'Journal', value: receipt.entry?.journalId, wrap: true, preserveCase: true },
                        receipt.refund ? { label: 'Refund', value: `${exactDiamonds(receipt.refund.amount)} Diamonds`, ink: 'green' } : null,
                        receipt.refund ? { label: 'Refund Reference', value: receipt.refund.reference, wrap: true, preserveCase: true } : null,
                        receipt.payout ? { label: 'Payout', value: `${exactDiamonds(receipt.payout.amount)} Diamonds`, ink: 'green' } : null,
                        receipt.payout ? { label: 'Payout Reference', value: receipt.payout.reference, wrap: true, preserveCase: true } : null,
                        { label: 'Settlement', value: toTitleCase(String(receipt.settlement?.state || 'Pending')), wrap: true },
                        { label: 'Settlement ID', value: receipt.settlement?.settlementId, wrap: true, preserveCase: true },
                        { label: 'Idempotency Key', value: receipt.settlement?.idempotencyKey, wrap: true, preserveCase: true },
                    ]} />
                    <div className="tt-actions" style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                        <button
                            type="button"
                            className="tc-word tc-ink--blue"
                            data-copy-tournament-receipt="true"
                            onClick={() => void handleCopyReceipt()}
                            style={{
                                minHeight: '44px',
                                padding: '6px 12px',
                                border: '1px solid #86daff',
                                borderRadius: '8px',
                                background: '#0a1829',
                                color: '#f2f7ff',
                                cursor: 'pointer',
                            }}
                        >
                            Copy Receipt Summary
                        </button>
                        {isSettledReceipt ? (
                            <button
                                type="button"
                                className="tc-word tc-ink--green"
                                data-tournament-fair-play-proof="true"
                                onClick={() => void handleDownloadFairPlayProof()}
                                style={{
                                    minHeight: '44px',
                                    padding: '6px 12px',
                                    border: '1px solid #4ade80',
                                    borderRadius: '8px',
                                    background: '#050607',
                                    color: '#4ade80',
                                    cursor: 'pointer',
                                }}
                            >
                                Download Fair-Play Proof
                            </button>
                        ) : null}
                        {copiedNote ? (
                            <span className="tc-ink--green" role="status" style={{ fontSize: '0.84rem' }}>
                                {copiedNote}
                            </span>
                        ) : null}
                        {proofDownloadedNote ? (
                            <span className="tc-ink--green" role="status" style={{ fontSize: '0.84rem' }}>
                                {proofDownloadedNote}
                            </span>
                        ) : null}
                    </div>
                </>
            ) : null}
        </section>
    );
}

export function TournamentHistory({ history, loading, error, signedIn, pending, onSignIn, onOpenReceipt, onPage, onRetry }) {
    const total = Number(history?.total || 0);
    const offset = Number(history?.offset || 0);
    const limit = Number(history?.limit || 20);
    const careerStats = useMemo(() => buildTournamentHistoryStats(history), [history]);
    return (
        <section className="tt-history tt-section" aria-labelledby="tt-history-title">
            <h2 id="tt-history-title" className="tc-label">Nightly History</h2>
            {!signedIn ? <TournamentStateBanner title="Sign In For Your History" action={{ label: 'Sign In', onClick: onSignIn }} /> : null}
            {signedIn && loading ? <TournamentStateBanner title="Loading History" tone="muted" /> : null}
            {signedIn && error ? <TournamentStateBanner title="History Unavailable" message={error} tone="red" role="alert" action={{ label: 'Retry History', onClick: onRetry }} /> : null}
            {signedIn && !loading && !error && (history?.items || []).length === 0 ? <TournamentStateBanner title="No Nightly History Yet" tone="muted" /> : null}
            {signedIn && !loading && !error && careerStats ? (
                <div
                    data-tournament-career-stats="true"
                    aria-label="Tournament Career Stats"
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))',
                        gap: '8px',
                        marginBottom: '12px',
                        padding: '10px 12px',
                        border: '1px solid #445e77',
                        borderRadius: '8px',
                        background: '#0a1829',
                    }}
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="tc-ink--muted" style={{ fontSize: '0.76rem' }}>Events Played</span>
                        <strong className="tc-ink--silver" style={{ fontSize: '0.98rem' }}>{exactDiamonds(careerStats.tournamentsPlayed)}</strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="tc-ink--muted" style={{ fontSize: '0.76rem' }}>Best Finish</span>
                        <strong className="tc-ink--blue" style={{ fontSize: '0.98rem' }}>
                            {careerStats.bestFinish ? `#${exactDiamonds(careerStats.bestFinish)}` : 'Unranked'}
                        </strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="tc-ink--muted" style={{ fontSize: '0.76rem' }}>Total Diamonds Won</span>
                        <strong className="tc-ink--green" style={{ fontSize: '0.98rem' }}>{exactDiamonds(careerStats.totalDiamondsWon)}</strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="tc-ink--muted" style={{ fontSize: '0.76rem' }}>ITM %</span>
                        <strong className="tc-ink--blue" style={{ fontSize: '0.98rem' }}>{`${careerStats.itmPct}%`}</strong>
                    </div>
                </div>
            ) : null}
            {signedIn && !loading && !error && (history?.items || []).length > 0 ? (
                <ol className="tt-history-list" start={offset + 1}>{history.items.map(item => (
                    <li key={item.tournamentId}>
                        <strong>{nightlyDisplayName(item.name)}</strong>
                        <span>{item.localDate}</span>
                        <span>{item.rank ? `Rank ${exactDiamonds(item.rank)}` : toTitleCase(item.state)}</span>
                        <span className="tt-actions">
                            <span className={Number(item.payout) > 0 ? 'tc-ink--green' : 'tc-ink--muted'}>{exactDiamonds(item.payout)} Diamonds</span>
                            <TriviaGlassAction label={pending ? 'Opening Receipt' : 'Open Receipt'} disabled={pending} onClick={() => onOpenReceipt(item.tournamentId)} />
                        </span>
                    </li>
                ))}</ol>
            ) : null}
            {total > limit ? <div className="tt-pager" aria-label="History Pages"><TriviaGlassAction label="Previous Events" disabled={offset <= 0 || loading} onClick={() => onPage(Math.max(0, offset - limit))} /><span>{exactDiamonds(offset + 1)} To {exactDiamonds(Math.min(total, offset + limit))} Of {exactDiamonds(total)}</span><TriviaGlassAction label="Next Events" disabled={offset + limit >= total || loading} onClick={() => onPage(offset + limit)} /></div> : null}
        </section>
    );
}

export function TournamentQuestionStage({ session, question, secondsLeft, selected, pending, syncing = false, error, onAnswer, onSkip, onFinish, onRetry, opponentPulse = null, feedback = null, shotClockSeconds = 20 }) {
    const [confirmFinish, setConfirmFinish] = useState(false);
    const progress = sessionProgress(session);
    const activeIndex = Math.max(0, (Number(question?.position) || 1) - 1);
    const race = useQuestionRace({
        mode: 'tournaments', question, active: secondsLeft > 0, external: true,
        locked: selected !== null || pending || syncing,
    });
    const unansweredCount = Math.max(0, progress.total - progress.complete);

    useEffect(() => {
        setConfirmFinish(false);
    }, [question?.id, question?.position, unansweredCount]);

    const handleFinishClick = () => {
        if (unansweredCount > 0 && !confirmFinish) {
            setConfirmFinish(true);
            return;
        }
        setConfirmFinish(false);
        if (typeof onFinish === 'function') onFinish();
    };
    return (
        <section
            className="tt-play"
            aria-labelledby="tt-question-title"
            data-final-seconds={!race.reading && Number.isFinite(secondsLeft) && secondsLeft <= 5 && selected === null ? 'true' : undefined}
        >
            <div className="trivia-play-topbar">
                <div className="trivia-play-topbar__row">
                    <span className="trivia-play-topbar__count">
                        Question {exactDiamonds(question?.position)} Of {exactDiamonds(progress.total)}
                    </span>
                    <div className="trivia-play-topbar__badges">
                        {!race.reading && <ShotClockRing secondsLeft={secondsLeft} totalSeconds={shotClockSeconds} />}
                    </div>
                </div>
                {progress.total > 0 ? (
                    <TriviaQuestionProgress
                        total={progress.total}
                        currentIndex={activeIndex}
                        label={`Question ${exactDiamonds(question?.position)} Of ${exactDiamonds(progress.total)}`}
                    />
                ) : null}
                {opponentPulse ? <TournamentRaceBar session={session} pulse={opponentPulse} /> : null}
            </div>
            {syncing ? (
                <div data-answer-syncing="true" role="status" aria-live="polite">
                    <TournamentStateBanner
                        title="Syncing Answer With Server"
                        message="Holding Your Idempotent Answer Record Through A Brief Network Blip. Do Not Refresh."
                        tone="blue"
                    />
                </div>
            ) : null}
            {error ? <TournamentStateBanner title="Answer Not Recorded" message={error} tone="red" role="alert" action={{ label: 'Retry From Server', onClick: onRetry }} /> : null}
            <QuestionShow race={{ ...race, seconds: shotClockSeconds }} remaining={secondsLeft} index={activeIndex} total={progress.total} />
            <h2
                id="tt-question-title"
                className="tt-question"
                data-copy-protected="true"
                style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
            >
                <TriviaCardText text={question?.question || 'Opening Question'} formatText={toTitleCase} structured />
            </h2>
            <DeterministicPotOddsBar
                questionText={question?.question || ''}
                explanation={question?.explanation || ''}
            />
            <div
                className="tt-options"
                data-thumb-zone="true"
                data-feedback={feedback?.state || undefined}
                data-feedback-index={feedback && feedback.index >= 0 ? feedback.index : undefined}
                style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
            >
                <AnswerFeedbackStamp feedback={feedback} />
                {/* TRAIN-WIRE-TRIVIA-ANSWER-OPTION-3: shared accessible option primitive, driven only by the authoritative tournament answer state. */}
                {(question?.options || []).map((option, index) => (
                    <TriviaAnswerOption
                        key={`${question.id}-${index}`}
                        className={feedback && feedback.index === index ? `tt-option--${feedback.state}` : ''}
                        index={index}
                        option={toTitleCase(String(option))}
                        rawOption={String(option)}
                        formatText={toTitleCase}
                        selectedAnswer={selected}
                        showResult={false}
                        disabled={pending || selected !== null}
                        onSelect={(idx) => {
                            try { playDealerClick(); } catch { /* audio optional */ }
                            onAnswer?.(idx);
                        }}
                    />
                ))}
            </div>
            <p className="tt-play__privacy tc-ink--muted">The Server Records The First Answer. Verdicts Stay Hidden Until The Round Closes.</p>
            <div className="tt-actions" data-finish-guard={confirmFinish ? 'confirm' : 'idle'}>
                <TriviaGlassAction label={pending ? 'Recording' : 'Skip Question'} disabled={pending || selected !== null} onClick={onSkip} />
                {confirmFinish && unansweredCount > 0 ? (
                    <>
                        <TriviaGlassAction
                            label={`Confirm Finish (${exactDiamonds(unansweredCount)} Unanswered)`}
                            ink="red"
                            disabled={pending}
                            data-confirm-finish="true"
                            onClick={handleFinishClick}
                        />
                        <TriviaGlassAction
                            label="Keep Playing"
                            ink="blue"
                            disabled={pending}
                            data-cancel-finish="true"
                            onClick={() => setConfirmFinish(false)}
                        />
                    </>
                ) : (
                    <TriviaGlassAction label="Finish Round" disabled={pending} onClick={handleFinishClick} />
                )}
            </div>
        </section>
    );
}
