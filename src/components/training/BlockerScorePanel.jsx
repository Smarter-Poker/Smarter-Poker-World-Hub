/**
 * BLOCKER SCORE PANEL — Card Removal Effect Analysis
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Calculates how holding specific cards changes villain's range composition.
 * Shows blocker impact score for value combos vs bluff combos.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import React, { useMemo } from 'react';
import { motion } from 'framer-motion';

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// BLOCKER MATH ENGINE
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS = ['s', 'h', 'd', 'c'];

function normalizeCardCode(card) {
    if (!card) return '';
    const raw = String(card).trim();
    if (raw.length < 2) return '';
    const rankRaw = raw.startsWith('10') ? 'T' : raw[0].toUpperCase();
    const suitRaw = raw[raw.length - 1].toLowerCase();
    if (!RANKS.includes(rankRaw) || !SUITS.includes(suitRaw)) return '';
    return `${rankRaw}${suitRaw}`;
}

/**
 * Count how many exact 2-card combos of a hand class are blocked by held cards.
 * Enumerates all exact 2-card combos (6 pair / 4 suited / 12 offsuit) and checks
 * each combo against the normalized heldCards Set so shared blockers are never double-counted.
 */
export function countBlockedCombos(handClass, heldCards) {
    if (!handClass || !Array.isArray(heldCards) || heldCards.length === 0) {
        return { total: 0, blocked: 0 };
    }

    const cleanClass = String(handClass).trim();
    if (cleanClass.length < 2) return { total: 0, blocked: 0 };

    const r1 = cleanClass[0].toUpperCase();
    const r2 = cleanClass[1].toUpperCase();
    if (!RANKS.includes(r1) || !RANKS.includes(r2)) return { total: 0, blocked: 0 };

    const isPair = r1 === r2;
    const isSuited = !isPair && cleanClass.length >= 3 && cleanClass[2].toLowerCase() === 's';

    const heldSet = new Set();
    for (const card of heldCards) {
        const norm = normalizeCardCode(card);
        if (norm) heldSet.add(norm);
    }

    const combos = [];
    if (isPair) {
        for (let i = 0; i < SUITS.length; i++) {
            for (let j = i + 1; j < SUITS.length; j++) {
                combos.push([`${r1}${SUITS[i]}`, `${r2}${SUITS[j]}`]);
            }
        }
    } else if (isSuited) {
        for (const s of SUITS) {
            combos.push([`${r1}${s}`, `${r2}${s}`]);
        }
    } else {
        for (const s1 of SUITS) {
            for (const s2 of SUITS) {
                if (s1 !== s2) {
                    combos.push([`${r1}${s1}`, `${r2}${s2}`]);
                }
            }
        }
    }

    let blocked = 0;
    for (const [c1, c2] of combos) {
        if (heldSet.has(c1) || heldSet.has(c2)) {
            blocked++;
        }
    }
    return { total: combos.length, blocked };
}

/**
 * Categorize hands into value/bluff/marginal based on action frequencies.
 * Value: high raise/bet frequency (>50%)
 * Bluff: high fold frequency (>50%)
 * Marginal: everything else (call/check heavy)
 */
function categorizeHands(gridData, actions) {
    if (!gridData || !actions) return { value: [], bluff: [], marginal: [] };

    const value = [];
    const bluff = [];
    const marginal = [];

    // gridData is 13x13 with action frequencies per cell
    RANKS.forEach((r1, i) => {
        RANKS.forEach((r2, j) => {
            const handKey = i <= j
                ? (i === j ? `${r1}${r2}` : `${r1}${r2}s`)
                : `${r2}${r1}o`;

            const cell = gridData?.[i]?.[j];
            if (!cell || !cell.actions) return;

            const raiseFreq = (cell.actions.r || 0) + (cell.actions.R || 0) + (cell.actions.b || 0) + (cell.actions.B || 0);
            const foldFreq = cell.actions.f || cell.actions.F || 0;
            const total = Object.values(cell.actions || {}).reduce((s, v) => s + v, 0);

            if (total === 0) return;

            const raisePct = (raiseFreq / total) * 100;
            const foldPct = (foldFreq / total) * 100;

            if (raisePct > 50) value.push(handKey);
            else if (foldPct > 50) bluff.push(handKey);
            else marginal.push(handKey);
        });
    });

    return { value, bluff, marginal };
}

/**
 * Calculate overall blocker score for held cards against a range category.
 */
function calculateBlockerScore(hands, heldCards) {
    if (!hands || hands.length === 0 || !heldCards || heldCards.length === 0) return 0;

    let totalCombos = 0;
    let blockedCombos = 0;

    hands.forEach(hand => {
        const { total, blocked } = countBlockedCombos(hand, heldCards);
        totalCombos += total;
        blockedCombos += blocked;
    });

    if (totalCombos === 0) return 0;
    return Math.round((blockedCombos / totalCombos) * 100);
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CARD DISPLAY
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function MiniCard({ card, size = 20 }) {
    if (!card) return null;
    const rank = card[0] === 'T' ? '10' : card[0].toUpperCase();
    const suit = card[card.length - 1].toLowerCase();
    const suitSymbol = { s: '♠', h: '♥', d: '♦', c: '♣' }[suit] || '?';
    const suitColor = { s: '#0f172a', h: '#ef4444', d: '#3b82f6', c: '#22c55e' }[suit] || '#0f172a';

    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            minWidth: size, height: Math.max(24, size * 1.35), padding: '0 3px',
            background: '#fff', borderRadius: 3,
            fontSize: Math.max(12, size * 0.38), fontWeight: 800, color: suitColor,
            boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
        }}>
            {rank}{suitSymbol}
        </span>
    );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SCORE BAR COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function ScoreBar({ label, score, color, detail }) {
    return (
        <div style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>{label}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color, fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)" }}>
                    {score}%
                </span>
            </div>
            <div style={{
                height: 8, borderRadius: 4, background: 'rgba(255,255,255,0.06)', overflow: 'hidden',
            }}>
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(score, 100)}%` }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    style={{ height: '100%', borderRadius: 4, background: color }}
                />
            </div>
            {detail && (
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, fontWeight: 600 }}>
                    {detail}
                </div>
            )}
        </div>
    );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// MAIN PANEL COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function BlockerScorePanel({ board, gridData, actions, heldCards }) {
    const analysis = useMemo(() => {
        if (!board || board.length < 3 || !gridData) return null;

        // Parse held cards from board context or explicit prop
        const cards = heldCards || [];
        if (cards.length === 0) return null;

        const categories = categorizeHands(gridData, actions);
        const valueBlocker = calculateBlockerScore(categories.value, cards);
        const bluffBlocker = calculateBlockerScore(categories.bluff, cards);
        const marginalBlocker = calculateBlockerScore(categories.marginal, cards);

        // Composite score: blocking value is bad (villain folds), blocking bluffs is good
        const compositeScore = Math.round(
            (bluffBlocker * 0.5 + marginalBlocker * 0.3 - valueBlocker * 0.2 + 50)
        );

        return {
            valueBlocker,
            bluffBlocker,
            marginalBlocker,
            compositeScore: Math.max(0, Math.min(100, compositeScore)),
            valueCombos: categories.value.length,
            bluffCombos: categories.bluff.length,
            marginalCombos: categories.marginal.length,
        };
    }, [board, gridData, actions, heldCards]);

    if (!analysis) {
        return (
            <div style={{
                padding: 20, textAlign: 'center', color: '#475569', fontSize: 12,
            }}>
                Select A Hand Combo From The Grid To See Blocker Analysis
            </div>
        );
    }

    const compositeColor = analysis.compositeScore >= 70 ? '#22c55e'
        : analysis.compositeScore >= 40 ? '#38bdf8' : '#ef4444';

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
                background: 'linear-gradient(145deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 0, padding: 16,
            }}
        >
            {/* Header */}
            <div style={{
                fontSize: 12, fontWeight: 700, color: '#64748b',
                textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12,
                fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                display: 'flex', alignItems: 'center', gap: 8,
            }}>
                <span>Blocker Analysis</span>
                {heldCards && heldCards.length > 0 && (
                    <div style={{ display: 'flex', gap: 2 }}>
                        {heldCards.map((c, i) => <MiniCard key={i} card={c} size={18} />)}
                    </div>
                )}
            </div>

            {/* Composite Score */}
            <div style={{
                textAlign: 'center', padding: '12px 0', marginBottom: 12,
                background: 'rgba(0,0,0,0.2)', borderRadius: 10,
            }}>
                <div style={{
                    fontSize: 32, fontWeight: 900, color: compositeColor,
                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                }}>
                    {analysis.compositeScore}
                </div>
                <div style={{
                    fontSize: 12, fontWeight: 700, color: '#64748b',
                    textTransform: 'uppercase', letterSpacing: 1.5,
                }}>
                    Blocker Score
                </div>
            </div>

            {/* Breakdown Bars */}
            <ScoreBar
                label="Blocks Value Hands"
                score={analysis.valueBlocker}
                color="#ef4444"
                detail={`${analysis.valueCombos} value combos in range`}
            />
            <ScoreBar
                label="Blocks Bluff Hands"
                score={analysis.bluffBlocker}
                color="#22c55e"
                detail={`${analysis.bluffCombos} bluff combos in range`}
            />
            <ScoreBar
                label="Blocks Marginal Hands"
                score={analysis.marginalBlocker}
                color="#86daff"
                detail={`${analysis.marginalCombos} marginal combos in range`}
            />

            {/* Legend */}
            <div style={{
                marginTop: 10, padding: '8px 10px', borderRadius: 8,
                background: 'rgba(255,255,255,0.02)',
                fontSize: 12, color: '#64748b', lineHeight: 1.5,
            }}>
                <strong style={{ color: '#94a3b8' }}>How To Read:</strong> Blocking villain's{' '}
                <span style={{ color: '#22c55e' }}>Bluffs</span> Is Good (They Can't Bluff As Often).
                Blocking Their <span style={{ color: '#ef4444' }}>Value</span> Means They Fold Those Combos
                (Bad For Your Bluff Catch Equity). High Composite = Strong Blocker Hand.
            </div>
        </motion.div>
    );
}
