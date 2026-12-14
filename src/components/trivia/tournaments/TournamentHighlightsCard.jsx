import { useEffect, useRef, useState } from 'react';
import { isValidTriviaUuid } from '../../../lib/trivia/socialGrowthHelpers.mjs';
import { exactDiamonds } from './tournamentModel.mjs';

function sanitizePlayerName(rawName, fallback = 'Contender') {
    const cleaned = String(rawName || '').trim();
    if (!cleaned || /\bhorse\b/i.test(cleaned)) return fallback;
    return cleaned;
}

function formatCategoryLabel(raw) {
    const text = String(raw || '').trim();
    if (!text) return 'Poker Trivia';
    return text
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(' ');
}

function formatSeconds(ms) {
    const num = Number(ms);
    if (!Number.isFinite(num) || num <= 0) return 'N/A';
    return `${(num / 1000).toFixed(2)}s`;
}

/**
 * Settled Tournament Highlight Reel Card.
 *
 * Fetches `/api/trivia/tournament-highlights?tournamentId=...` when settled
 * (or renders passed `highlights` directly) and displays:
 *   - Toughest Question Of The Night (field accuracy %)
 *   - Fastest Draw (avg ms per correct answer across deep-run wins)
 *   - Biggest Upset (largest underdog seed gap victory)
 *   - Double-Header player count badge (1 PM Matinee + 8 PM Nightly same day)
 */
export default function TournamentHighlightsCard({
    tournamentId = null,
    settled = false,
    highlights: initialHighlights = null,
}) {
    const [highlights, setHighlights] = useState(initialHighlights);
    const [loading, setLoading] = useState(false);
    const requestIdRef = useRef(0);

    useEffect(() => {
        if (initialHighlights) {
            setHighlights(initialHighlights);
            setLoading(false);
            return undefined;
        }
        if (!settled || !isValidTriviaUuid(tournamentId)) {
            setHighlights(null);
            setLoading(false);
            return undefined;
        }
        const requestId = requestIdRef.current + 1;
        requestIdRef.current = requestId;
        const controller = new AbortController();
        const { signal } = controller;

        setHighlights(null);
        setLoading(true);
        (async () => {
            try {
                const res = await fetch(
                    `/api/trivia/tournament-highlights?tournamentId=${encodeURIComponent(tournamentId)}`,
                    { signal },
                );
                if (signal.aborted || requestIdRef.current !== requestId) return;
                if (!res.ok) {
                    setHighlights(null);
                    return;
                }
                const payload = await res.json().catch(() => null);
                if (signal.aborted || requestIdRef.current !== requestId) return;
                if (payload?.success === true) {
                    setHighlights(payload);
                } else {
                    setHighlights(null);
                }
            } catch {
                if (!signal.aborted && requestIdRef.current === requestId) {
                    setHighlights(null);
                }
            } finally {
                if (!signal.aborted && requestIdRef.current === requestId) {
                    setLoading(false);
                }
            }
        })();

        return () => controller.abort();
    }, [initialHighlights, settled, tournamentId]);

    if (!settled && !initialHighlights) return null;
    if (loading && !highlights) {
        return (
            <section
                className="tt-section"
                data-tournament-highlights="loading"
                role="status"
                aria-live="polite"
                style={{
                    marginBottom: '14px',
                    padding: '14px',
                    borderRadius: '10px',
                    border: '1px solid #445e77',
                    background: '#0a1829',
                    color: '#bdd0e2',
                    fontSize: '0.86rem',
                }}
            >
                Loading Tournament Highlight Reel...
            </section>
        );
    }

    if (!highlights) return null;

    const { toughestQuestion, fastestDraw, biggestUpset } = highlights;
    const doubleHeaderCount = Math.max(0, Number(highlights.doubleHeaderCount) || 0);
    const hasAnyHighlight = Boolean(toughestQuestion || fastestDraw || biggestUpset || doubleHeaderCount > 0);
    if (!hasAnyHighlight) return null;

    const slotHeading = highlights.slotKey === 'matinee'
        ? 'Matinee Highlight Reel'
        : 'Nightly Highlight Reel';
    const toughestHeading = highlights.slotKey === 'matinee'
        ? 'Toughest Question Of The Matinee'
        : highlights.slotKey === 'nightly'
            ? 'Toughest Question Of The Night'
            : 'Toughest Question Of The Event';

    return (
        <section
            className="tt-section"
            data-tournament-highlights="true"
            aria-label={slotHeading}
            style={{
                marginBottom: '14px',
                padding: '16px',
                borderRadius: '10px',
                border: '1px solid #445e77',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                    <div className="tc-label" style={{ marginBottom: '2px', color: '#86daff' }}>Post-Event Recap</div>
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#f2f7ff' }}>
                        {slotHeading}
                    </h3>
                </div>
                {doubleHeaderCount > 0 ? (
                    <span
                        data-double-header-count={doubleHeaderCount}
                        style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            border: '1px solid #4ade80',
                            background: 'rgba(74, 222, 128, 0.14)',
                            color: '#4ade80',
                            fontSize: '12px',
                            fontWeight: 700,
                        }}
                    >
                        {`${exactDiamonds(doubleHeaderCount)} Double-Header Player${doubleHeaderCount === 1 ? '' : 's'}`}
                    </span>
                ) : null}
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '10px',
                }}
            >
                {toughestQuestion ? (
                    <article
                        data-highlight-card="toughest-question"
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(255, 91, 110, 0.5)',
                            background: '#040d18',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#ff5b6e' }}>
                                {toughestHeading}
                            </span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: '#ff5b6e', fontVariantNumeric: 'tabular-nums' }}>
                                {`${toughestQuestion.accuracyPct ?? 0}% Solved`}
                            </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.84rem', color: '#f2f7ff', lineHeight: 1.4 }}>
                            {toughestQuestion.question}
                        </p>
                        <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                            {`${formatCategoryLabel(toughestQuestion.category)} | ${exactDiamonds(toughestQuestion.correctCount)}/${exactDiamonds(toughestQuestion.answeredCount)} Correct`}
                        </div>
                    </article>
                ) : null}

                {fastestDraw ? (
                    <article
                        data-highlight-card="fastest-draw"
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(134, 218, 255, 0.5)',
                            background: '#040d18',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>Fastest Draw</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: '#4ade80', fontVariantNumeric: 'tabular-nums' }}>
                                {`${formatSeconds(fastestDraw.avgMsPerCorrect)} Avg`}
                            </span>
                        </div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#f2f7ff' }}>
                            {sanitizePlayerName(fastestDraw.displayName)}
                        </div>
                        <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                            {`Rank #${exactDiamonds(fastestDraw.finalRank || 1)} | ${exactDiamonds(fastestDraw.matchesWon)} Wins | ${exactDiamonds(fastestDraw.correctTotal)} Correct`}
                        </div>
                    </article>
                ) : null}

                {biggestUpset ? (
                    <article
                        data-highlight-card="biggest-upset"
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(74, 222, 128, 0.5)',
                            background: '#040d18',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#4ade80' }}>Biggest Upset</span>
                            <span style={{ fontSize: '12px', fontWeight: 800, color: '#86daff' }}>
                                {`Round ${exactDiamonds(biggestUpset.roundNumber)}`}
                            </span>
                        </div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#f2f7ff' }}>
                            {`#${exactDiamonds(biggestUpset.winnerSeed)} ${sanitizePlayerName(biggestUpset.winnerName)} Def. #${exactDiamonds(biggestUpset.loserSeed)} ${sanitizePlayerName(biggestUpset.loserName)}`}
                        </div>
                        <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                            {`${exactDiamonds(biggestUpset.seedGap)}-Seed Upset Margin`}
                        </div>
                    </article>
                ) : null}
            </div>
        </section>
    );
}
