import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import TriviaCardText from './TriviaCardText';
import TriviaFormulaPill from './TriviaFormulaPill';
import ReportQuestionButton from './ReportQuestionButton';
import { getTrainingSpotForCategory } from '../../lib/trivia/trainingSpotMap.mjs';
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
    const [filterMode, setFilterMode] = useState('all');
    const requestIdRef = useRef(0);
    const activeControllerRef = useRef(null);
    const copiedSpotTimerRef = useRef(null);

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
        setBookmarks((prev) => {
            const { items: next } = toggleStudyBookmark(prev, {
                questionId: item.questionId,
                question: item.question,
                options: item.options,
                correctIndex: item.correctIndex,
                category: item.category,
                explanation: item.explanation,
            });
            saveStudyBookmarks(user.id, next);
            return next;
        });
    }, [user?.id]);

    useEffect(() => {
        activeControllerRef.current?.abort();
        activeControllerRef.current = null;
        requestIdRef.current += 1;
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
            eyebrow="Verified Answer Key"
            title={title}
            subtitle={review ? `${review.correctCount ?? 0} Of ${review.totalQuestions ?? items.length} Correct` : 'Available After Settlement'}
            pill={loading ? 'Loading' : lockedMessage ? 'Locked' : items.length > 0 ? `${items.length} Questions` : 'Review'}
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
                            {visibleItems.map((item) => {
                                const spot = item.trainingSpot || resolveTrainingSpotForCategory(item.category);
                                const gtoSpot = getTrainingSpotForCategory(item.category) || spot;
                                const gtoHref = gtoSpot?.href
                                    ? `${gtoSpot.href}${gtoSpot.href.includes('?') ? '&' : '?'}source=trivia_review&leak=${encodeURIComponent(item.category || 'gto_scenarios')}`
                                    : spot.href;
                                const statusInk = item.wasSkipped ? 'muted' : item.wasCorrect ? 'green' : 'red';
                                const statusLabel = item.wasSkipped ? 'Skipped' : item.wasCorrect ? 'Correct' : 'Missed';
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
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                            <span className="tc-label">
                                                Question {item.position} {item.category ? `| ${toTitleCase(String(item.category).replace(/_/g, ' '))}` : ''}
                                            </span>
                                            <strong className={`tc-ink--${statusInk}`}>{statusLabel}</strong>
                                        </div>
                                        <p style={{ margin: 0, color: '#f4f7fb', fontWeight: 600 }}>
                                            <TriviaCardText text={item.question || ''} cardStyle="mini" />
                                        </p>
                                        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                            {(item.options || []).map((optionText, optionIndex) => {
                                                const isCorrectOpt = optionIndex === item.correctIndex;
                                                const isPickedOpt = optionIndex === item.selectedIndex;
                                                const optInk = isCorrectOpt
                                                    ? '#35d95a'
                                                    : isPickedOpt
                                                        ? '#ff5b6e'
                                                        : '#9aa5b3';
                                                return (
                                                    <li
                                                        key={optionIndex}
                                                        style={{
                                                            color: optInk,
                                                            padding: '6px 8px',
                                                            borderRadius: '6px',
                                                            background: '#040d18',
                                                            border: isCorrectOpt ? '1px solid #35d95a' : isPickedOpt ? '1px solid #f02849' : '1px solid #243951',
                                                        }}
                                                    >
                                                        <span>
                                                            {String.fromCharCode(65 + optionIndex)}. <TriviaCardText text={optionText || ''} cardStyle="mini" />
                                                        </span>
                                                        {isCorrectOpt ? <strong> (Correct)</strong> : null}
                                                        {isPickedOpt && !isCorrectOpt ? <strong> (Your Pick)</strong> : null}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                        {item.explanation ? (
                                            <>
                                                <p style={{ margin: 0, color: '#e4e7ec', fontSize: '13px', lineHeight: 1.5 }}>
                                                    <TriviaCardText text={item.explanation} cardStyle="mini" />
                                                </p>
                                                <TriviaFormulaPill
                                                    question={item.question || ''}
                                                    explanation={item.explanation}
                                                    category={item.category || ''}
                                                />
                                            </>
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
