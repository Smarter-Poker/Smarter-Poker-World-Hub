import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { resolveArenaCardUrl } from '../../lib/clubArenaCardUrl';
import { isFourColorDeckEnabled } from '../../hooks/useTriviaPreferenceRuntime';
import { reviewRiverSpot } from '../../lib/trivia/verifiedMathSolver.mjs';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import TriviaCardText from './TriviaCardText';
import TriviaFormulaPill from './TriviaFormulaPill';
import ReportQuestionButton from './ReportQuestionButton';
import {
    getTrainingSpotForCategory,
    resolveSpotLevelTrainingLink,
} from '../../lib/trivia/trainingSpotMap.mjs';
import { buildDistractorCoachingNotes } from '../../lib/trivia/distractorCoaching.mjs';
import { TriviaGlassAction } from './console/TriviaConsole';
import { useAvatar } from '../../contexts/AvatarContext';
import { authedFetch, getAccessToken } from '../../lib/authUtils';
import { isValidTriviaUuid, resolveTrainingSpotForCategory } from '../../lib/trivia/socialGrowthHelpers.mjs';
import {
    buildStudyMissDrillHref,
    loadStudyBookmarks,
    saveStudyBookmarks,
    toggleStudyBookmark,
} from '../../lib/trivia/studySpacedRepetition.mjs';
import { buildSpoilerFreeSpotShareText } from '../../lib/trivia/referralAttribution.mjs';
import { toTitleCase } from '../../lib/trivia/titleCase';
import { buildPvpCategoryBreakdown } from './pvp/pvpModel.mjs';
import { postSettlementReviewErrorMessage } from './postSettlementReviewCopy.mjs';

const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

function ReviewCards({ label, cards }) {
    const deck = isFourColorDeckEnabled() ? '4color' : '2color';
    return (
        <div style={{ minWidth: 0 }}>
            <strong className="tc-ink--silver">{label}</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                {cards.map(([rank, suit]) => {
                    const value = rank === 'T' ? '10' : rank;
                    return (
                        <img key={rank + suit} width={36} height={50}
                            style={{ width: 36, height: 'auto', aspectRatio: '5 / 7', objectFit: 'contain', backgroundColor: '#ffffff', borderRadius: 4 }}
                            src={resolveArenaCardUrl(SUITS[suit], value.toLowerCase(), deck)}
                            alt={`${value} of ${SUITS[suit]}`} />
                    );
                })}
            </div>
        </div>
    );
}

// Run the exhaustive calculation only for the spot the player expands.
// A mismatched key should be investigated, never silently regraded here.
function RiverReview({ question, answer }) {
    const [expanded, setExpanded] = useState(false);
    const spot = useMemo(() => expanded ? reviewRiverSpot(question) : null, [expanded, question]);
    if (!question?.startsWith('The turn board is ')) return null;
    return (
        <details onToggle={event => setExpanded(event.currentTarget.open)}>
            <summary className="tc-ink--blue" style={{ padding: '12px 0', cursor: 'pointer', fontWeight: 700 }}>
                Explore River Outcomes
            </summary>
            {expanded && (!spot || spot.answer !== answer) ? (
                <p role="status">This Hand Could Not Be Verified. Use Report Question To Request A Review.</p>
            ) : spot ? (
                <div style={{ display: 'grid', gap: 10, fontSize: 14 }}>
                    <ReviewCards label="Turn Board" cards={spot.board} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
                        <ReviewCards label="Your Hand" cards={spot.hero} />
                        <ReviewCards label="Opponent" cards={spot.opponent} />
                    </div>
                    <div className="tc-ink--white">
                        44 Possible Rivers
                        <div aria-hidden="true" style={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', margin: '6px 0' }}>
                            <span style={{ flex: spot.wins.length, background: 'var(--tc-ink-green)' }} />
                            <span style={{ flex: spot.splits.length, background: 'var(--tc-ink-blue)' }} />
                            <span style={{ flex: spot.losses.length, background: 'var(--tc-ink-red)' }} />
                        </div>
                        <span className="tc-ink--green">Wins {spot.wins.length}</span>
                        {' · '}<span className="tc-ink--blue">Splits {spot.splits.length}</span>
                        {' · '}<span className="tc-ink--red">Losses {spot.losses.length}</span>
                    </div>
                    {spot.wins.length > 0 && <ReviewCards label="Winning Rivers" cards={spot.wins} />}
                    {spot.splits.length > 0 && <ReviewCards label="Split Pot Rivers" cards={spot.splits} />}
                </div>
            ) : null}
        </details>
    );
}

function wrapCanvasLines(ctx, text, maxWidth, maxLines = 10) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
        const next = `${current} ${words[i]}`;
        if (ctx.measureText(next).width <= maxWidth) {
            current = next;
        } else {
            lines.push(current);
            current = words[i];
            if (lines.length >= maxLines - 1) break;
        }
    }
    if (current && lines.length < maxLines) {
        lines.push(current);
    }
    return lines;
}

/**
 * Render and download a crisp 1080x1920 spoiler-free 9:16 Poker Spot PNG card.
 * Never reveals correctIndex, user's selectedIndex, or explanation.
 */
async function downloadSpoilerFreeSpotCardPng(item, categoryLabel = 'Poker Trivia') {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    const width = 1080;
    const height = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // #SMARTERDESIGN deep ink-navy background
    ctx.fillStyle = '#040d18';
    ctx.fillRect(0, 0, width, height);

    // Outer steel-blue frame
    ctx.strokeStyle = '#86daff';
    ctx.lineWidth = 6;
    ctx.strokeRect(48, 48, width - 96, height - 96);

    // Inner panel card
    ctx.fillStyle = '#0a1829';
    ctx.fillRect(80, 120, width - 160, height - 240);
    ctx.strokeStyle = '#445e77';
    ctx.lineWidth = 3;
    ctx.strokeRect(80, 120, width - 160, height - 240);

    // Brand header
    ctx.fillStyle = '#86daff';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText('SMARTER.POKER  |  POKER TRIVIA SPOT', 130, 210);

    // Category pill
    ctx.fillStyle = '#0c4ea9';
    ctx.fillRect(130, 250, 440, 62);
    ctx.strokeStyle = '#86daff';
    ctx.lineWidth = 2;
    ctx.strokeRect(130, 250, 440, 62);
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(categoryLabel || 'Poker Trivia').slice(0, 26), 156, 291);

    // Question copy (spoiler-free)
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 44px system-ui, -apple-system, sans-serif';
    const qLines = wrapCanvasLines(ctx, item?.question || '', width - 260, 10);
    let cursorY = 400;
    for (const line of qLines) {
        ctx.fillText(line, 130, cursorY);
        cursorY += 58;
    }

    // Divider
    cursorY = Math.max(cursorY + 30, 860);
    ctx.strokeStyle = '#243951';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(130, cursorY);
    ctx.lineTo(width - 130, cursorY);
    ctx.stroke();

    // Options A-D (strictly spoiler-free)
    cursorY += 56;
    const options = Array.isArray(item?.options) ? item.options.slice(0, 4) : [];
    options.forEach((optText, idx) => {
        const boxTop = cursorY;
        const optLines = wrapCanvasLines(ctx, `${String.fromCharCode(65 + idx)}.  ${optText}`, width - 300, 3);
        const boxHeight = Math.max(106, optLines.length * 46 + 44);
        ctx.fillStyle = '#040d18';
        ctx.fillRect(130, boxTop, width - 260, boxHeight);
        ctx.strokeStyle = '#445e77';
        ctx.lineWidth = 2;
        ctx.strokeRect(130, boxTop, width - 260, boxHeight);

        ctx.fillStyle = '#bdd0e2';
        ctx.font = '600 32px system-ui, -apple-system, sans-serif';
        let lineY = boxTop + 56;
        for (const line of optLines) {
            ctx.fillText(line, 162, lineY);
            lineY += 44;
        }
        cursorY += boxHeight + 24;
    });

    // Footer CTA
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText("What's Your Play?  smarter.poker/hub/trivia", 130, height - 175);

    const blob = await new Promise((resolve) => {
        if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((out) => resolve(out || null), 'image/png');
        } else {
            resolve(null);
        }
    });
    if (!blob) return false;
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `smarter-poker-spot-card-q${item?.position || 1}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);
    return true;
}

export default function PostSettlementReviewDrawer({
    open,
    onClose,
    sessionId,
    title = 'Post-Settlement Question Review',
}) {
    const { user } = useAvatar();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [lockedMessage, setLockedMessage] = useState('');
    const [review, setReview] = useState(null);
    const [bookmarks, setBookmarks] = useState([]);
    const [copiedSpotId, setCopiedSpotId] = useState('');
    const [savedSpotCardId, setSavedSpotCardId] = useState('');
    const [filterMode, setFilterMode] = useState('all');
    const requestIdRef = useRef(0);
    const activeControllerRef = useRef(null);
    const copiedSpotTimerRef = useRef(null);
    const savedSpotCardTimerRef = useRef(null);

    useEffect(() => {
        if (!user?.id || !open) {
            if (!user?.id) setBookmarks([]);
            return;
        }
        setBookmarks(loadStudyBookmarks(user.id));
    }, [open, user?.id]);

    const bookmarkedIdSet = useMemo(
        () => new Set(bookmarks.map((entry) => entry.questionId)),
        [bookmarks],
    );

    const handleToggleBookmark = useCallback((item) => {
        if (!user?.id || !item?.questionId) return;
        let isNowBookmarked = null;
        setBookmarks((prev) => {
            const { items: next } = toggleStudyBookmark(prev, {
                questionId: item.questionId,
                question: item.question,
                options: item.options,
                correctIndex: item.correctIndex,
                category: item.category,
                explanation: item.explanation,
            });
            isNowBookmarked = next.some((entry) => entry.questionId === item.questionId);
            saveStudyBookmarks(user.id, next);
            return next;
        });
        if (isValidTriviaUuid(item.questionId) && typeof isNowBookmarked === 'boolean') {
            const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
            const headers = { 'Content-Type': 'application/json' };
            if (typeof token === 'string' && token.trim()) {
                headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token.trim()}`;
            }
            fetch('/api/trivia/study-srs', {
                method: 'POST',
                headers,
                credentials: 'same-origin',
                body: JSON.stringify({
                    action: 'bookmark',
                    questionId: item.questionId,
                    bookmarked: isNowBookmarked,
                }),
            }).catch(() => {});
        }
    }, [user?.id]);

    useEffect(() => {
        activeControllerRef.current?.abort();
        activeControllerRef.current = null;
        requestIdRef.current += 1;
        setSavedSpotCardId('');
        setReview(null);
        setError('');
        setLockedMessage('');
        setLoading(false);
        setFilterMode('all');
    }, [sessionId]);

    useEffect(() => () => {
        activeControllerRef.current?.abort();
        activeControllerRef.current = null;
        if (copiedSpotTimerRef.current) {
            window.clearTimeout(copiedSpotTimerRef.current);
            copiedSpotTimerRef.current = null;
        }
        if (savedSpotCardTimerRef.current) {
            window.clearTimeout(savedSpotCardTimerRef.current);
            savedSpotCardTimerRef.current = null;
        }
    }, []);

    const loadReview = useCallback(async (signal) => {
        if (!sessionId) return;
        const requestId = ++requestIdRef.current;
        setLoading(true);
        setError('');
        setLockedMessage('');
        try {
            const response = await authedFetch(
                `/api/trivia/session-review?sessionId=${encodeURIComponent(sessionId)}`,
                { method: 'GET', signal },
            );
            const payload = await response.json().catch(() => ({}));
            if (signal?.aborted || requestIdRef.current !== requestId) return;
            if (response.status === 409 && payload?.error === 'review_not_available_until_round_closes') {
                setReview(null);
                setLockedMessage('Question Review Unlocks When This Round Closes For Every Match.');
                return;
            }
            if (response.status === 409 && payload?.error === 'review_not_available_before_settlement') {
                setReview(null);
                setLockedMessage('Question Review Unlocks Automatically After Your Match Or Round Settles.');
                return;
            }
            if (!response.ok || payload?.success !== true) {
                throw new Error(payload?.error || 'session_review_failed');
            }
            setReview(payload);
        } catch (err) {
            if (err?.name === 'AbortError' || signal?.aborted || requestIdRef.current !== requestId) return;
            // The server code (or a network error) is never shown raw.
            setError(postSettlementReviewErrorMessage(err?.message));
        } finally {
            if (!signal?.aborted && requestIdRef.current === requestId) {
                setLoading(false);
            }
        }
    }, [sessionId]);

    const triggerLoadReview = useCallback(() => {
        if (!sessionId) return null;
        activeControllerRef.current?.abort();
        const controller = new AbortController();
        activeControllerRef.current = controller;
        void loadReview(controller.signal);
        return controller;
    }, [loadReview, sessionId]);

    useEffect(() => {
        if (!open || !sessionId) return undefined;
        const controller = triggerLoadReview();
        return () => {
            controller?.abort();
            if (activeControllerRef.current === controller) {
                activeControllerRef.current = null;
            }
        };
    }, [open, sessionId, triggerLoadReview]);

    const items = Array.isArray(review?.items) ? review.items : [];
    const categoryBreakdown = useMemo(() => buildPvpCategoryBreakdown(items), [items]);
    const weakestCategory = categoryBreakdown[0] || null;
    const missedCount = useMemo(
        () => items.filter((item) => !item?.wasCorrect).length,
        [items],
    );
    const studyDrillHref = weakestCategory
        ? buildStudyMissDrillHref(weakestCategory.category, { autoDrill: true })
        : '/hub/trivia/study?drill=1';

    return (
        <TriviaConsoleDialog
            open={open}
            onClose={onClose}
            eyebrow="Answer Key"
            title={title}
            subtitle={review ? `${review.correctCount ?? 0} Of ${review.totalQuestions ?? items.length} Correct` : 'Available After Settlement'}
            pill={loading ? 'Loading' : lockedMessage ? 'Locked' : items.length > 0 ? `${items.length} ${items.length === 1 ? 'Question' : 'Questions'}` : 'Review'}
            pillInk={lockedMessage ? 'blue' : error ? 'red' : 'blue'}
            secondaryAction={{ label: 'Close Review', onClick: onClose }}
            primaryAction={error ? { label: 'Retry', onClick: () => triggerLoadReview() } : undefined}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '62vh', overflowY: 'auto' }}>
                {loading ? (
                    <p className="trivia-console-copy tc-ink--muted">Loading Settled Question Ledger...</p>
                ) : null}

                {lockedMessage ? (
                    <div role="status" style={{ padding: '12px', border: '1px solid #86daff', background: '#050607' }}>
                        <strong className="tc-ink--cyan">Review Locked Until Settlement</strong>
                        <p className="trivia-console-copy tc-ink--silver">{lockedMessage}</p>
                    </div>
                ) : null}

                {error ? (
                    <div role="alert" style={{ padding: '12px', border: '1px solid #f02849', background: '#050607' }}>
                        <p className="trivia-console-copy tc-ink--red">{error}</p>
                        <TriviaGlassAction label="Retry Review" ink="red" onClick={() => triggerLoadReview()} />
                    </div>
                ) : null}

                {!loading && !lockedMessage && !error && items.length === 0 ? (
                    <p className="trivia-console-copy tc-ink--muted">No Settled Questions Found For This Session.</p>
                ) : null}

                {!loading && !lockedMessage && !error && weakestCategory ? (
                    <section
                        data-review-weakest-spot="true"
                        aria-label="Train Your Weakest Spot"
                        style={{
                            border: '1px solid #86daff',
                            borderRadius: '8px',
                            background: '#0a1829',
                            padding: '12px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span className="tc-label">Train Your Weakest Spot</span>
                            <strong className={weakestCategory.accuracyPct >= 75 ? 'tc-ink--green' : weakestCategory.accuracyPct >= 50 ? 'tc-ink--blue' : 'tc-ink--red'}>
                                {weakestCategory.label}: {weakestCategory.correct} Of {weakestCategory.total} ({weakestCategory.accuracyPct}%)
                            </strong>
                        </div>
                        <p style={{ margin: 0, color: '#bdd0e2', fontSize: '13px' }}>
                            {missedCount > 0
                                ? `Launch A Zero-Cost Study Miss Drill For ${weakestCategory.label} Or Open ${weakestCategory.trainingLabel}.`
                                : `Sharpen ${weakestCategory.label} With Your Study Deck Or Open ${weakestCategory.trainingLabel}.`}
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            <Link
                                href={studyDrillHref}
                                className="tc-word tc-ink--blue"
                                data-review-drill-misses="true"
                                style={{
                                    minHeight: '44px',
                                    padding: '6px 12px',
                                    border: '1px solid #86daff',
                                    borderRadius: '8px',
                                    background: '#050607',
                                    color: '#f2f7ff',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Drill Missed Questions
                            </Link>
                            <Link
                                href={weakestCategory.trainingHref}
                                className="tc-word tc-ink--blue"
                                data-review-train-spot="true"
                                style={{
                                    minHeight: '44px',
                                    padding: '6px 12px',
                                    border: '1px solid #445e77',
                                    borderRadius: '8px',
                                    background: '#050607',
                                    color: '#86daff',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                }}
                            >
                                Train This Spot: {weakestCategory.trainingLabel}
                            </Link>
                        </div>
                    </section>
                ) : null}

                {(() => {
                    const missedCount = items.filter((it) => !it.wasCorrect).length;
                    const visibleItems = filterMode === 'missed'
                        ? items.filter((it) => !it.wasCorrect)
                        : items;
                    if (loading || lockedMessage || error) return null;
                    return (
                        <>
                            {missedCount > 0 && missedCount < items.length ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }} role="group" aria-label="Filter Reviewed Questions">
                                    <button
                                        type="button"
                                        className={`tc-word ${filterMode === 'all' ? 'tc-ink--cyan' : 'tc-ink--silver'}`}
                                        aria-pressed={filterMode === 'all'}
                                        onClick={() => setFilterMode('all')}
                                        style={{
                                            minHeight: '44px',
                                            padding: '0 12px',
                                            borderRadius: '8px',
                                            border: filterMode === 'all' ? '1px solid #86daff' : '1px solid #445e77',
                                            background: '#0a1829',
                                            cursor: 'pointer',
                                            fontWeight: 700,
                                        }}
                                    >
                                        {`All Questions (${items.length})`}
                                    </button>
                                    <button
                                        type="button"
                                        className={`tc-word ${filterMode === 'missed' ? 'tc-ink--red' : 'tc-ink--silver'}`}
                                        aria-pressed={filterMode === 'missed'}
                                        onClick={() => setFilterMode('missed')}
                                        style={{
                                            minHeight: '44px',
                                            padding: '0 12px',
                                            borderRadius: '8px',
                                            border: filterMode === 'missed' ? '1px solid #ff5b6e' : '1px solid #445e77',
                                            background: '#0a1829',
                                            cursor: 'pointer',
                                            fontWeight: 700,
                                        }}
                                    >
                                        {`Missed Only (${missedCount})`}
                                    </button>
                                </div>
                            ) : null}
                            {copiedSpotId ? (
                                <p role="status" aria-live="polite" className="tc-ink--green" style={{ margin: 0, fontSize: '12px', fontWeight: 700 }}>
                                    Spoiler-Free Poker Spot Copied To Clipboard.
                                </p>
                            ) : null}
                            {savedSpotCardId ? (
                                <p role="status" aria-live="polite" className="tc-ink--cyan" style={{ margin: 0, fontSize: '12px', fontWeight: 700 }}>
                                    Spoiler-Free 9:16 Spot Card Saved As PNG.
                                </p>
                            ) : null}
                            {visibleItems.map((item) => {
                                const spot = item.trainingSpot || resolveTrainingSpotForCategory(item.category);
                                const gtoSpot = getTrainingSpotForCategory(item.category) || spot;
                                const gtoHref = gtoSpot?.href
                                    ? `${gtoSpot.href}${gtoSpot.href.includes('?') ? '&' : '?'}source=trivia_review&leak=${encodeURIComponent(item.category || 'gto_scenarios')}`
                                    : spot.href;
                                const spotLevelLink = resolveSpotLevelTrainingLink(
                                    item.question || '',
                                    item.category || '',
                                    item.subcategory || null,
                                );
                                const spotLevelHref = spotLevelLink?.href
                                    ? `${spotLevelLink.href}${spotLevelLink.href.includes('?') ? '&' : '?'}source=trivia_review_spot`
                                    : gtoHref;
                                const distractorNotes = !item.wasCorrect
                                    ? buildDistractorCoachingNotes({
                                        question: item.question || '',
                                        options: item.options || [],
                                        correctIndex: item.correctIndex,
                                        explanation: item.explanation || '',
                                        category: item.category || '',
                                    })
                                    : [];
                                const statusInk = item.wasSkipped ? 'muted' : item.wasCorrect ? 'green' : 'red';
                                const statusLabel = item.wasSkipped ? 'Skipped' : item.wasCorrect ? 'Correct' : 'Missed';
                                const communitySplit = item?.communitySplit && typeof item.communitySplit === 'object'
                                    ? item.communitySplit
                                    : null;
                                const totalResponses = Math.max(
                                    0,
                                    Math.trunc(Number(communitySplit?.totalResponses ?? communitySplit?.totalAnswers) || 0),
                                );
                                const showCommunitySplit = Boolean(communitySplit && totalResponses >= 5);
                                const canonicalOptionPcts = showCommunitySplit && Array.isArray(communitySplit.optionPcts)
                                    ? communitySplit.optionPcts
                                    : null;
                                return (
                                    <article
                                        key={item.questionId || item.position}
                                        style={{
                                            border: '1px solid #445e77',
                                            borderRadius: '10px',
                                            background: '#0a1829',
                                            padding: '12px',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '8px',
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                            <span className="tc-label">
                                                Question {item.position} {item.category ? `| ${toTitleCase(String(item.category).replace(/_/g, ' '))}` : ''}
                                            </span>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                                {showCommunitySplit ? (
                                                    <span
                                                        data-community-split-pill="true"
                                                        className="tc-ink--cyan"
                                                        style={{
                                                            fontSize: '12px',
                                                            fontWeight: 700,
                                                            padding: '2px 8px',
                                                            borderRadius: '999px',
                                                            border: '1px solid #445e77',
                                                            background: '#040d18',
                                                        }}
                                                    >
                                                        {`Field: ${Math.round(Number(communitySplit.correctPct) || 0)}% Correct (${totalResponses} Answers)`}
                                                    </span>
                                                ) : (
                                                    <span
                                                        data-community-split-fallback="true"
                                                        className="tc-ink--muted"
                                                        style={{ fontSize: '11px', fontWeight: 600 }}
                                                    >
                                                        Community Split Unlocks At 5 Responses
                                                    </span>
                                                )}
                                                <strong className={`tc-ink--${statusInk}`}>{statusLabel}</strong>
                                            </div>
                                        </div>
                                        <p data-question-content="true" style={{ margin: 0, color: '#f4f7fb', fontWeight: 600 }}>
                                            <TriviaCardText text={item.question || ''} cardStyle="mini" />
                                        </p>
                                        <ul data-question-content="true" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {(item.options || []).map((optionText, optionIndex) => {
                                                const isCorrectOpt = optionIndex === item.correctIndex;
                                                const isPickedOpt = optionIndex === item.selectedIndex;
                                                const optInk = isCorrectOpt
                                                    ? '#35d95a'
                                                    : isPickedOpt
                                                        ? '#ff5b6e'
                                                        : '#9aa5b3';
                                                const rawOptPct = canonicalOptionPcts && optionIndex < canonicalOptionPcts.length
                                                    ? Number(canonicalOptionPcts[optionIndex])
                                                    : NaN;
                                                const hasOptPct = Number.isFinite(rawOptPct);
                                                const clampedOptPct = hasOptPct
                                                    ? Math.max(0, Math.min(100, Math.round(rawOptPct)))
                                                    : 0;
                                                return (
                                                    <li
                                                        key={optionIndex}
                                                        style={{
                                                            color: optInk,
                                                            padding: '6px 8px',
                                                            borderRadius: '6px',
                                                            background: '#040d18',
                                                            border: isCorrectOpt ? '1px solid #35d95a' : isPickedOpt ? '1px solid #f02849' : '1px solid #243951',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            gap: '4px',
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                                            <span>
                                                                {String.fromCharCode(65 + optionIndex)}. <TriviaCardText text={optionText || ''} cardStyle="mini" />
                                                                {isCorrectOpt ? <strong> (Correct)</strong> : null}
                                                                {isPickedOpt && !isCorrectOpt ? <strong> (Your Pick)</strong> : null}
                                                            </span>
                                                            {hasOptPct ? (
                                                                <span
                                                                    data-community-option-pct="true"
                                                                    className={isCorrectOpt ? 'tc-ink--green' : 'tc-ink--cyan'}
                                                                    style={{ fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}
                                                                >
                                                                    {`${clampedOptPct}%`}
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        {hasOptPct ? (
                                                            <div
                                                                data-community-option-bar="true"
                                                                aria-hidden="true"
                                                                style={{
                                                                    height: '5px',
                                                                    width: '100%',
                                                                    borderRadius: '999px',
                                                                    background: '#0e2236',
                                                                    overflow: 'hidden',
                                                                }}
                                                            >
                                                                <div
                                                                    style={{
                                                                        width: `${Math.max(2, clampedOptPct)}%`,
                                                                        height: '100%',
                                                                        borderRadius: '999px',
                                                                        background: isCorrectOpt ? '#35d95a' : isPickedOpt ? '#ff5b6e' : '#1981ec',
                                                                    }}
                                                                />
                                                            </div>
                                                        ) : null}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                        <RiverReview question={item.question} answer={item.options?.[item.correctIndex]} />
                                        {item.explanation?.trim() ? (
                                            <>
                                                <strong className="tc-ink--blue">Answer Explained</strong>
                                                <p data-question-content="true" style={{ margin: 0, color: '#e4e7ec', fontSize: '14px', lineHeight: 1.5 }}>
                                                    <TriviaCardText text={item.explanation} formatText={String} cardStyle="mini" />
                                                </p>
                                                <TriviaFormulaPill
                                                    question={item.question || ''}
                                                    explanation={item.explanation}
                                                    category={item.category || ''}
                                                />
                                            </>
                                        ) : <p className="tc-ink--muted">No Explanation Is Available For This Question.</p>}
                                        {!item.wasCorrect && distractorNotes.length > 0 ? (
                                            <section
                                                data-distractor-coaching="true"
                                                data-question-content="true"
                                                aria-label="Why Other Options Miss"
                                                style={{
                                                    padding: '10px 12px',
                                                    borderRadius: '8px',
                                                    border: '1px solid #445e77',
                                                    background: '#040d18',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '6px',
                                                }}
                                            >
                                                <span className="tc-label" style={{ color: '#86daff' }}>Why Other Options Miss</span>
                                                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                    {distractorNotes.map((note) => (
                                                        <li key={`note-${item.questionId || item.position}-${note.index}`} style={{ fontSize: '12px', lineHeight: 1.45, color: '#bdd0e2' }}>
                                                            <strong style={{ color: '#ff5b6e' }}>{`${note.label}: `}</strong>
                                                            <span>{note.reason}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </section>
                                        ) : null}
                                        {!item.wasCorrect && spotLevelLink?.href ? (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                                                <Link
                                                    href={spotLevelHref}
                                                    data-spot-training-link="true"
                                                    className="tc-word tc-ink--green"
                                                    style={{
                                                        minHeight: '44px',
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        padding: '0 12px',
                                                        borderRadius: '6px',
                                                        border: '1px solid #4ade80',
                                                        background: '#040d18',
                                                        color: '#4ade80',
                                                        fontWeight: 700,
                                                        fontSize: '12px',
                                                    }}
                                                >
                                                    {`${spotLevelLink.badge ? `${spotLevelLink.badge}: ` : ''}${spotLevelLink.label}`}
                                                </Link>
                                            </div>
                                        ) : null}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                                                {user?.id && item.questionId && Number.isInteger(item.correctIndex) && item.correctIndex >= 0 ? (
                                                    <button
                                                        type="button"
                                                        className={`tc-word ${bookmarkedIdSet.has(item.questionId) ? 'tc-ink--green' : 'tc-ink--silver'}`}
                                                        data-bookmark-question="true"
                                                        aria-pressed={bookmarkedIdSet.has(item.questionId)}
                                                        onClick={() => handleToggleBookmark(item)}
                                                        style={{
                                                            minHeight: '44px',
                                                            padding: '0 10px',
                                                            border: bookmarkedIdSet.has(item.questionId) ? '1px solid #4ade80' : '1px solid #445e77',
                                                            borderRadius: '6px',
                                                            background: '#040d18',
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        {bookmarkedIdSet.has(item.questionId) ? 'Saved In Study Deck' : 'Save To Study Deck'}
                                                    </button>
                                                ) : null}
                                                {Array.isArray(item.options) && item.options.length >= 2 ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            className="tc-word tc-ink--blue"
                                                            data-share-poker-spot="true"
                                                            onClick={async () => {
                                                                const text = buildSpoilerFreeSpotShareText({
                                                                    question: item.question,
                                                                    options: item.options,
                                                                    categoryLabel: spot.categoryLabel || 'Poker Trivia',
                                                                });
                                                                if (!text) return;
                                                                try {
                                                                    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                                                        await navigator.clipboard.writeText(text);
                                                                        setCopiedSpotId(item.questionId || String(item.position ?? ''));
                                                                        if (copiedSpotTimerRef.current) window.clearTimeout(copiedSpotTimerRef.current);
                                                                        copiedSpotTimerRef.current = window.setTimeout(() => {
                                                                            copiedSpotTimerRef.current = null;
                                                                            setCopiedSpotId('');
                                                                        }, 2200);
                                                                    }
                                                                } catch (_err) {
                                                                    setCopiedSpotId('');
                                                                }
                                                            }}
                                                            style={{
                                                                minHeight: '44px',
                                                                padding: '0 10px',
                                                                border: '1px solid #445e77',
                                                                borderRadius: '6px',
                                                                background: '#040d18',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            {copiedSpotId === (item.questionId || String(item.position ?? '')) ? 'Spot Copied' : 'Share This Poker Spot'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="tc-word tc-ink--cyan"
                                                            data-save-spot-card="true"
                                                            onClick={async () => {
                                                                const saved = await downloadSpoilerFreeSpotCardPng(item, spot.categoryLabel || 'Poker Trivia');
                                                                if (saved) {
                                                                    const keyId = item.questionId || String(item.position ?? '');
                                                                    setSavedSpotCardId(keyId);
                                                                    if (savedSpotCardTimerRef.current) window.clearTimeout(savedSpotCardTimerRef.current);
                                                                    savedSpotCardTimerRef.current = window.setTimeout(() => {
                                                                        savedSpotCardTimerRef.current = null;
                                                                        setSavedSpotCardId('');
                                                                    }, 2400);
                                                                }
                                                            }}
                                                            style={{
                                                                minHeight: '44px',
                                                                padding: '0 10px',
                                                                border: '1px solid #445e77',
                                                                borderRadius: '6px',
                                                                background: '#040d18',
                                                                cursor: 'pointer',
                                                            }}
                                                        >
                                                            {savedSpotCardId === (item.questionId || String(item.position ?? '')) ? 'Spot Card Saved' : 'Save 9:16 Spot Card'}
                                                        </button>
                                                    </>
                                                ) : null}
                                                {user?.id && isValidTriviaUuid(item.questionId) ? (
                                                    <ReportQuestionButton
                                                        questionId={item.questionId}
                                                        sessionId={isValidTriviaUuid(sessionId) ? sessionId : undefined}
                                                        accountId={user.id}
                                                        userToken={getAccessToken()}
                                                    />
                                                ) : null}
                                            </div>
                                            <Link
                                                href={gtoHref}
                                                data-review-gto-deep-link="true"
                                                className="tc-word tc-ink--cyan"
                                                style={{
                                                    minHeight: '44px',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    padding: '0 12px',
                                                    borderRadius: '6px',
                                                    border: '1px solid #445e77',
                                                    background: '#040d18',
                                                    fontWeight: 700,
                                                }}
                                            >
                                                {gtoSpot?.label ? `Practice In GTO Training (${gtoSpot.label})` : 'Train This Spot'}
                                            </Link>
                                        </div>
                                    </article>
                                );
                            })}
                        </>
                    );
                })()}
            </div>
        </TriviaConsoleDialog>
    );
}
