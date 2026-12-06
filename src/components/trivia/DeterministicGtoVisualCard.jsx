/**
 * DeterministicGtoVisualCard — 100% self-contained, zero-cost, instant solver
 * visual analysis card engine. Replaces the paid external AI image endpoint
 * with a crisp client-side #SMARTERDESIGN card + native HTML5 Canvas PNG export.
 */

import { useMemo, useState } from 'react';
import {
    parseStructuredTriviaQuestion,
    tokenizePokerCardText,
} from '../../lib/trivia/pokerCardText.mjs';
import { isFourColorDeckEnabled } from '../../hooks/useTriviaPreferenceRuntime';
import PokerCardSvg from './PokerCardSvg';
import styles from './GTOScenarioDisplay.module.css';

const BAR_COLORS = Object.freeze({
    green: '#4ade80',
    blue: '#86daff',
    cyan: '#86daff',
    silver: '#bdd0e2',
    red: '#ff5b6e',
});

function actionTone(action) {
    const upper = String(action || '').toUpperCase();
    if (upper.includes('FOLD')) return 'red';
    if (upper.includes('CHECK')) return 'silver';
    if (upper.includes('CALL')) return 'blue';
    return 'green';
}

function suitCanvasColor(suit, useFourColor = true) {
    if (suit === 'hearts') return '#dc2626';
    if (suit === 'diamonds') return useFourColor ? '#1d4ed8' : '#dc2626';
    if (suit === 'clubs') return useFourColor ? '#15803d' : '#111827';
    return '#111827';
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function drawCanvasCard(ctx, card, x, y, w, h) {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a1829';
    ctx.stroke();

    const color = suitCanvasColor(card.suit, isFourColorDeckEnabled());
    ctx.fillStyle = color;
    ctx.font = `900 ${Math.round(w * 0.34)}px system-ui, -apple-system, Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(card.rank === 'T' ? '10' : String(card.rank || ''), x + 7, y + 6);

    ctx.font = `700 ${Math.round(w * 0.44)}px system-ui, -apple-system, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.symbol || '♠', x + w / 2, y + h * 0.62);
    ctx.restore();
}

export function extractVisualCardSpot(questionText, explanationText) {
    const source = String(questionText || explanationText || '').trim();
    const parsed = parseStructuredTriviaQuestion(source);
    const boardCards = parsed.boardCards || [];
    const setupSource = parsed.setupLine || source;
    const setupCards = tokenizePokerCardText(setupSource, {
        expandHands: true,
        usedCards: parsed.usedCards,
    }).filter((t) => t.type === 'card');

    // First two non-board cards in setup represent Hero's hole cards.
    const boardKeys = new Set(boardCards.map((c) => `${c.rankCode}${c.suitCode}`));
    const heroCards = [];
    for (const c of setupCards) {
        const key = `${c.rankCode}${c.suitCode}`;
        if (!boardKeys.has(key)) {
            heroCards.push(c);
            if (heroCards.length === 2) break;
        }
    }

    return { heroCards, boardCards };
}

export default function DeterministicGtoVisualCard({
    action,
    preferredFrequency,
    evDisplay,
    frequencyRows = [],
    questionText = '',
    explanation = '',
    category = '',
}) {
    const [exported, setExported] = useState(false);

    const { heroCards, boardCards } = useMemo(
        () => extractVisualCardSpot(questionText, explanation),
        [questionText, explanation],
    );

    const sortedRows = useMemo(() => {
        return (Array.isArray(frequencyRows) ? frequencyRows : [])
            .map((row) => ({
                action: String(row?.action || 'Solver Line'),
                frequency: Math.max(0, Math.min(100, Math.round(Number(row?.frequency) || 0))),
                tone: actionTone(row?.action),
            }))
            .sort((a, b) => b.frequency - a.frequency);
    }, [frequencyRows]);

    const bestFreq = Number.isFinite(Number(preferredFrequency))
        ? Math.round(Number(preferredFrequency))
        : sortedRows[0]?.frequency ?? null;

    const handleDownloadPng = () => {
        if (typeof document === 'undefined') return;
        try {
            const width = 960;
            const barSectionHeight = Math.max(1, sortedRows.length) * 54 + 44;
            const cardsSectionHeight = heroCards.length > 0 || boardCards.length > 0 ? 150 : 20;
            const height = 185 + cardsSectionHeight + barSectionHeight;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            // #SMARTERDESIGN ink-navy frame
            ctx.fillStyle = '#040d18';
            ctx.fillRect(0, 0, width, height);
            drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 18);
            ctx.fillStyle = '#0a1829';
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#445e77';
            ctx.stroke();

            // Header
            ctx.fillStyle = '#86daff';
            ctx.font = '700 20px system-ui, -apple-system, Arial, sans-serif';
            ctx.fillText('Smarter.Poker · Deterministic Jarvis Solver Card', 48, 66);

            ctx.fillStyle = '#f2f7ff';
            ctx.font = '800 36px system-ui, -apple-system, Arial, sans-serif';
            const headline = bestFreq != null ? `${action || 'Solver Line'} · ${bestFreq}%` : String(action || 'Solver Line');
            ctx.fillText(headline, 48, 118);

            if (evDisplay) {
                ctx.fillStyle = '#4ade80';
                ctx.font = '700 22px system-ui, -apple-system, Arial, sans-serif';
                ctx.fillText(`Verified EV: ${evDisplay}`, 48, 152);
            }

            // Hero & Board Cards
            let cursorY = 185;
            if (heroCards.length > 0 || boardCards.length > 0) {
                let cursorX = 48;
                if (heroCards.length > 0) {
                    ctx.fillStyle = '#bdd0e2';
                    ctx.font = '700 16px system-ui, -apple-system, Arial, sans-serif';
                    ctx.fillText('Hero Hand', cursorX, cursorY + 14);
                    heroCards.forEach((c, idx) => {
                        drawCanvasCard(ctx, c, cursorX + idx * 72, cursorY + 28, 64, 90);
                    });
                    cursorX += heroCards.length * 72 + 44;
                }
                if (boardCards.length > 0) {
                    ctx.fillStyle = '#bdd0e2';
                    ctx.font = '700 16px system-ui, -apple-system, Arial, sans-serif';
                    ctx.fillText('Board', cursorX, cursorY + 14);
                    boardCards.forEach((c, idx) => {
                        const streetGap = idx >= 4 ? 16 : idx >= 3 ? 8 : 0;
                        drawCanvasCard(ctx, c, cursorX + idx * 72 + streetGap, cursorY + 28, 64, 90);
                    });
                }
                cursorY += 146;
            }

            // Solver Mix Bars
            ctx.fillStyle = '#86daff';
            ctx.font = '700 18px system-ui, -apple-system, Arial, sans-serif';
            ctx.fillText('Solver Action Mix', 48, cursorY + 16);
            cursorY += 34;

            const barMaxW = width - 96;
            sortedRows.forEach((row) => {
                ctx.fillStyle = '#f2f7ff';
                ctx.font = '700 18px system-ui, -apple-system, Arial, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(row.action, 48, cursorY + 16);
                ctx.textAlign = 'right';
                ctx.fillText(`${row.frequency}%`, width - 48, cursorY + 16);
                ctx.textAlign = 'left';

                drawRoundedRect(ctx, 48, cursorY + 26, barMaxW, 14, 7);
                ctx.fillStyle = '#0e2236';
                ctx.fill();

                const fillW = Math.max(row.frequency > 0 ? 12 : 0, Math.round((row.frequency / 100) * barMaxW));
                if (fillW > 0) {
                    drawRoundedRect(ctx, 48, cursorY + 26, fillW, 14, 7);
                    ctx.fillStyle = BAR_COLORS[row.tone] || '#4ade80';
                    ctx.fill();
                }
                cursorY += 54;
            });

            const link = document.createElement('a');
            link.download = `smarter-poker-gto-${String(category || 'spot').replace(/[^a-z0-9_-]/gi, '')}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
            setExported(true);
            window.setTimeout(() => setExported(false), 2400);
        } catch (_err) {
            // Best-effort client PNG export.
        }
    };

    if (sortedRows.length === 0 && !evDisplay) return null;

    const mainTone = actionTone(action);

    return (
        <div
            className={styles.deterministicCard}
            data-deterministic-visual-card="true"
            role="region"
            aria-label="Deterministic Jarvis Visual Analysis Card"
        >
            <div className={styles.deterministicCardHead}>
                <div className={styles.deterministicCardTitleGroup}>
                    <span className={styles.deterministicCardEyebrow}>Jarvis Visual Analysis Card</span>
                    <strong className={`${styles.deterministicCardHeadline} tc-ink--${mainTone}`}>
                        {action || 'Solver Line'}{bestFreq != null ? ` · ${bestFreq}%` : ''}
                    </strong>
                </div>
                {evDisplay ? (
                    <span className={styles.deterministicCardEv}>{evDisplay}</span>
                ) : null}
            </div>

            {(heroCards.length > 0 || boardCards.length > 0) && (
                <div className={styles.deterministicCardTable}>
                    {heroCards.length > 0 && (
                        <div className={styles.deterministicCardCluster}>
                            <span className={styles.deterministicCardLabel}>Hero Hand</span>
                            <div className="trivia-card-group trivia-card-group--hole trivia-card-group--hole-compact">
                                {heroCards.map((c, idx) => (
                                    <PokerCardSvg
                                        key={`vc-hero-${idx}`}
                                        rank={c.rankCode || c.rank}
                                        suit={c.suit}
                                        size="hero"
                                        title={`${c.rank} Of ${c.label || c.suit}`}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                    {boardCards.length > 0 && (
                        <div className={styles.deterministicCardCluster}>
                            <span className={styles.deterministicCardLabel}>Board</span>
                            <div className={styles.deterministicBoardRow}>
                                {boardCards.map((c, idx) => {
                                    const prevStreet = idx > 0 ? boardCards[idx - 1].street : null;
                                    const gap = prevStreet && c.street && c.street !== prevStreet
                                        ? 'trivia-card-img--street-gap'
                                        : '';
                                    return (
                                        <PokerCardSvg
                                            key={`vc-board-${idx}`}
                                            rank={c.rankCode || c.rank}
                                            suit={c.suit}
                                            size="hero"
                                            className={gap}
                                            title={`${c.rank} Of ${c.label || c.suit}`}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {sortedRows.length > 0 && (
                <div className={styles.deterministicBars} aria-label="Solver Frequency Distribution">
                    {sortedRows.map((row, idx) => (
                        <div key={`${row.action}-${idx}`} className={styles.deterministicBarRow}>
                            <div className={styles.deterministicBarMeta}>
                                <span className={`tc-ink--${row.tone}`}>{row.action}</span>
                                <span>{row.frequency}%</span>
                            </div>
                            <div className={styles.deterministicBarTrack} aria-hidden="true">
                                <div
                                    className={`${styles.deterministicBarFill} ${styles[`deterministicBarFill_${row.tone}`]}`}
                                    style={{ width: `${row.frequency}%` }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <div className={styles.deterministicCardFooter}>
                <button
                    type="button"
                    className={`tc-word ${styles.deterministicExportBtn}`}
                    onClick={handleDownloadPng}
                >
                    {exported ? 'Visual Card Saved' : 'Save Analysis Card'}
                </button>
            </div>
        </div>
    );
}
