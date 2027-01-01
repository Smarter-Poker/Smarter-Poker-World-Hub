/**
 * QUICK-SPOT DRILL · rapid-fire GTO quiz
 * ═══════════════════════════════════════════════════════════════════════════
 * 15-second scenarios drawn from the training_questions pool.
 *
 * Rebuilt for mobile (PA_DESIGN_SPEC v1):
 *   • bottom sheet, single column of 48px answers in the thumb zone
 *   • wall-clock deadline that PAUSES when the tab/app is backgrounded
 *   • unanswerable rows (correct answer missing from the options) are repaired
 *     or dropped instead of guaranteeing a wrong answer in the coach table
 *   • drill rows persist evDelta:null · quiz noise is not real EV loss
 *   • distinct loading / error+retry / empty states, and a miss recap + level
 *     ladder on the finished screen
 *
 * SPACED REPETITION (optional) ─────────────────────────────────────────────
 * When mounted with `reviewLeakId`, the run is a scheduled review of ONE leak:
 * the final score is posted to /api/assistant/leaks/review, and the resulting
 * next-review interval is shown on the finished screen so the loop is visible.
 * Without that prop this component behaves EXACTLY as it always has · no extra
 * request, no extra UI.
 */
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Zap, Check, X, Flame, RotateCcw, AlertTriangle, CalendarDays } from 'lucide-react';
import { authedFetch } from '../../lib/authUtils';
import { lockedDrillResult } from '../../lib/personal-assistant/lockedDrillResult';
import { readPersistenceResponse } from '../../lib/personal-assistant/persistenceContract';
import { gradeReview, migrateRecord, SCHEMA_VERSION as REVIEW_SCHEMA_VERSION } from '../../lib/sandbox/leakReview';
import { quickDrillAnswerLane, quickDrillResultLane, sendDrillWrite } from '../../lib/sandbox/quickDrillTransport.mjs';
import { describeRefusal, refusalMessage } from '../../lib/refusedRequest.mjs';
import { PA_ANALYSIS_DEFAULTS, resolveDrillTiming } from '../../lib/personal-assistant/assistantDefaults.mjs';
import { T, F, S, R, btn, pill, numeric, SUITS, SUIT_COLORS } from './paTokens';
import {
    BottomSheet, PAStyles, Skeleton, EmptyState, ErrorState,
    safeStorage, usePrefersReducedMotion,
} from './paKit';

const DEFAULT_OPTIONS = ['Fold', 'Call', 'Raise', 'Check'];
const DISTRACTORS = ['Fold', 'Check', 'Call', 'Bet', 'Raise', 'All-In'];
const DURATION = 15;
const LEVEL_KEY = 'sandbox-drill-level';

const SUIT_SYMBOL_TO_KEY = Object.freeze({
    c: 'c', d: 'd', h: 'h', s: 's',
    '♣': 'c', '♦': 'd', '♥': 'h', '♠': 's',
});

/**
 * Pure desktop keyboard-shortcut resolver for an active drill spot.
 * Guards strictly against modifier chords, form fields, repeat events,
 * and inactive drill states (loading / finished / confirmQuit / submitting).
 * Returns `{ type: 'pick', index }` for keys 1-4 while !revealed,
 * `{ type: 'next' }` for Enter or Space while revealed, or null.
 */
export function resolveDrillShortcutAction(event, {
    active = false,
    revealed = false,
    isSubmitting = false,
    optionCount = 0,
} = {}) {
    if (!active || !event || event.repeat) return null;
    if (event.metaKey || event.ctrlKey || event.altKey) return null;
    const targetTag = String(event.target?.tagName || '').toUpperCase();
    if (
        targetTag === 'INPUT'
        || targetTag === 'TEXTAREA'
        || targetTag === 'SELECT'
        || event.target?.isContentEditable
    ) {
        return null;
    }
    const key = event.key;
    if (!revealed) {
        if (isSubmitting) return null;
        if (key === '1' || key === '2' || key === '3' || key === '4') {
            const index = Number(key) - 1;
            if (index >= 0 && index < optionCount) {
                return { type: 'pick', index };
            }
        }
        return null;
    }
    if (key === 'Enter' || key === ' ') {
        return { type: 'next' };
    }
    return null;
}

const CARD_SUIT_ASSET_NAME = Object.freeze({
    s: 'spades',
    h: 'hearts',
    d: 'diamonds',
    c: 'clubs',
});

const CARD_RANK_ASSET_NAME = Object.freeze({
    A: 'a', K: 'k', Q: 'q', J: 'j', T: '10',
    '9': '9', '8': '8', '7': '7', '6': '6', '5': '5', '4': '4', '3': '3', '2': '2',
});

const CARD_SUIT_LABEL = Object.freeze({
    s: 'Spades',
    h: 'Hearts',
    d: 'Diamonds',
    c: 'Clubs',
});

const FOUR_COLOR_CARD_INK = Object.freeze({
    s: '#111827',
    h: '#dc2626',
    d: '#2563eb',
    c: '#15803d',
});

function buildCardDescriptor(rawRank, rawSuit) {
    const upRank = String(rawRank || '').toUpperCase();
    const canonicalRank = upRank === '10' ? 'T' : upRank;
    if (!CARD_RANK_ASSET_NAME[canonicalRank]) return null;
    const displayRank = canonicalRank === 'T' ? '10' : canonicalRank;
    const suitKey = SUIT_SYMBOL_TO_KEY[String(rawSuit || '').toLowerCase()] || SUIT_SYMBOL_TO_KEY[rawSuit];
    if (!suitKey) return null;
    return {
        rank: displayRank,
        canonicalRank,
        suitKey,
        suit: SUITS[suitKey] || '?',
        color: SUIT_COLORS[suitKey] || '#F1F5FC',
        code: `${canonicalRank}${suitKey}`,
    };
}

/**
 * Parse a concrete 2-card combo (e.g., "As Kd", "AhKh", "10s 10d", "A♠ K♦")
 * into two 4-color card descriptors. Returns null for range notation ("AKs", "QQ", "T9o")
 * or invalid/duplicate cards so callers that distinguish concrete combos remain intact.
 */
export function parseDrillHeroHandCards(rawHand) {
    if (!rawHand || typeof rawHand !== 'string') return null;
    const trimmed = rawHand.trim();
    const match = trimmed.match(/^(10|[2-9TJQKA])([cdhs♣♦♥♠])\s*[,/\s-]*\s*(10|[2-9TJQKA])([cdhs♣♦♥♠])$/i);
    if (!match) return null;
    const c1 = buildCardDescriptor(match[1], match[2]);
    const c2 = buildCardDescriptor(match[3], match[4]);
    if (!c1 || !c2 || c1.code === c2.code) return null;
    return [c1, c2];
}

/**
 * Resolve any hero hand representation (concrete combo like "AhKd", range notation
 * like "66", "AKs", "AKo", or an embedded hand inside scenario text like "You Hold AhKd")
 * into concrete playing card descriptors so Quick Drill always renders real cards.
 */
export function resolveDrillVisualCards(rawHand, scenarioText = '') {
    const tryParseToken = (token) => {
        if (!token || typeof token !== 'string') return null;
        const trimmed = token.trim();
        const concrete = parseDrillHeroHandCards(trimmed);
        if (concrete) return concrete;
        // Pocket pair (e.g., "66", "AA", "TT")
        const pairMatch = trimmed.match(/^([2-9TJQKA])\1$/i);
        if (pairMatch) {
            const r = pairMatch[1].toUpperCase();
            return [buildCardDescriptor(r, 's'), buildCardDescriptor(r, 'h')].filter(Boolean);
        }
        // Suited or offsuit two-rank notation (e.g., "AKs", "QJo", "T9s", "AK")
        const rangeMatch = trimmed.match(/^([2-9TJQKA])([2-9TJQKA])([so])?$/i);
        if (rangeMatch) {
            const r1 = rangeMatch[1].toUpperCase();
            const r2 = rangeMatch[2].toUpperCase();
            if (r1 === r2) {
                return [buildCardDescriptor(r1, 's'), buildCardDescriptor(r2, 'h')].filter(Boolean);
            }
            const suited = String(rangeMatch[3] || '').toLowerCase() === 's';
            return [
                buildCardDescriptor(r1, 's'),
                buildCardDescriptor(r2, suited ? 's' : 'h'),
            ].filter(Boolean);
        }
        return null;
    };

    const fromProp = tryParseToken(rawHand);
    if (fromProp && fromProp.length === 2) return fromProp;

    if (typeof scenarioText === 'string' && scenarioText.trim()) {
        // Match explicit "You Hold AhKd", "Holding As Kd", "With AhKd", "With 66", "With AKs"
        const explicitCombo = scenarioText.match(/\b(?:you\s+hold|holding|with|hand[:\s]+)\s*((?:10|[2-9TJQKA])[cdhs♣♦♥♠]\s*(?:10|[2-9TJQKA])[cdhs♣♦♥♠])\b/i);
        if (explicitCombo) {
            const parsed = parseDrillHeroHandCards(explicitCombo[1]);
            if (parsed) return parsed;
        }
        const explicitRange = scenarioText.match(/\b(?:you\s+hold|holding|with)\s+([2-9TJQKA]{2}[so]?)\b/i);
        if (explicitRange) {
            const parsed = tryParseToken(explicitRange[1]);
            if (parsed && parsed.length === 2) return parsed;
        }
    }
    return null;
}

/**
 * Extract concrete board cards from structured board prop or embedded text
 * (e.g., "Board: Kh 7c 2d", "Flop Is Qs 8h 3d").
 */
export function resolveDrillBoardCards(rawBoard, scenarioText = '', excludeCodes = []) {
    const excluded = new Set(excludeCodes);
    const out = [];
    const pushToken = (tok) => {
        if (!tok || typeof tok !== 'string') return;
        const m = tok.trim().match(/^(10|[2-9TJQKA])([cdhs♣♦♥♠])$/i);
        if (!m) return;
        const card = buildCardDescriptor(m[1], m[2]);
        if (card && !excluded.has(card.code) && !out.some((c) => c.code === card.code)) {
            out.push(card);
        }
    };

    if (Array.isArray(rawBoard)) {
        rawBoard.forEach(pushToken);
    } else if (typeof rawBoard === 'string') {
        const matches = rawBoard.match(/(?:10|[2-9TJQKA])[cdhs♣♦♥♠]/gi) || [];
        matches.forEach(pushToken);
    }

    if (out.length === 0 && typeof scenarioText === 'string') {
        const boardSection = scenarioText.match(/\b(?:board|flop|turn|river)(?:\s+is|\s+comes|\s+runs\s+out|\s*:)?\s+((?:(?:10|[2-9TJQKA])[cdhs♣♦♥♠][\s,/-]*){3,5})/i);
        if (boardSection) {
            const matches = boardSection[1].match(/(?:10|[2-9TJQKA])[cdhs♣♦♥♠]/gi) || [];
            matches.forEach(pushToken);
        }
    }
    return out.slice(0, 5);
}

/**
 * Clean raw shorthand like "You Hold AhKd." from drill prose when crisp visual cards
 * are already rendered right above the prompt.
 */
export function formatDrillScenarioText(scenarioText, hasVisualHeroCards) {
    if (typeof scenarioText !== 'string') return '';
    if (!hasVisualHeroCards) return scenarioText;
    let cleaned = scenarioText
        .replace(/\bYou\s+hold\s+(?:10|[2-9TJQKA])[cdhs♣♦♥♠]\s*(?:10|[2-9TJQKA])[cdhs♣♦♥♠]\s*[.,]?\s*/gi, '')
        .replace(/\bwith\s+(?:10|[2-9TJQKA])[cdhs♣♦♥♠]\s*(?:10|[2-9TJQKA])[cdhs♣♦♥♠]\b/gi, 'With Your Hand')
        .replace(/\s{2,}/g, ' ')
        .trim();
    return cleaned || scenarioText;
}

function DrillPlayingCard({ card, size = 'md' }) {
    const [fallbackTier, setFallbackTier] = useState(0);
    useEffect(() => { setFallbackTier(0); }, [card?.code]);
    if (!card) return null;

    const dims = size === 'sm' ? { w: 35, h: 49, r: 4 } : { w: 45, h: 63, r: 6 };
    const suitName = CARD_SUIT_ASSET_NAME[card.suitKey];
    const rankName = CARD_RANK_ASSET_NAME[card.canonicalRank];
    const showText = fallbackTier >= 2 || !suitName || !rankName;
    const src = fallbackTier === 0
        ? `/hub/club-arena/cards/4color/${suitName}_${rankName}.webp`
        : `/cards/${suitName}_${rankName}.png`;

    return (
        <span
            data-card={card.code}
            data-drill-playing-card={card.code}
            data-pa-verbatim="true"
            aria-label={`${card.rank} Of ${CARD_SUIT_LABEL[card.suitKey] || 'Cards'}`}
            style={{
                position: 'relative',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: dims.w,
                height: dims.h,
                borderRadius: dims.r,
                background: '#ffffff',
                border: '1px solid rgba(15, 23, 42, 0.24)',
                boxShadow: '0 4px 10px rgba(0, 0, 0, 0.54), 0 1px 2px rgba(0, 0, 0, 0.42)',
                overflow: 'hidden',
                flexShrink: 0,
                boxSizing: 'border-box',
            }}
        >
            {showText ? (
                <span style={{
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: FOUR_COLOR_CARD_INK[card.suitKey] || '#111827',
                    fontWeight: 900,
                    lineHeight: 1,
                    fontFamily: "'Inter', Arial, sans-serif",
                }}>
                    <span style={{ fontSize: size === 'sm' ? 13 : 16 }}>{card.rank}</span>
                    <span style={{ fontSize: size === 'sm' ? 12 : 14 }} aria-hidden="true">{card.suit}</span>
                </span>
            ) : (
                <>
                    <img
                        src={src}
                        alt={`${card.rank} Of ${CARD_SUIT_LABEL[card.suitKey] || 'Cards'}`}
                        decoding="async"
                        onError={() => setFallbackTier((prev) => prev + 1)}
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'contain',
                            background: '#ffffff',
                            display: 'block',
                            imageRendering: 'auto',
                            WebkitBackfaceVisibility: 'hidden',
                            transform: 'translateZ(0)',
                        }}
                    />
                    <span className="pa-vh">{card.rank}{card.suit}</span>
                </>
            )}
        </span>
    );
}

function HeroHandBadge({ hand, scenarioText = '', board = null, size = 'md', testId = null }) {
    const heroCards = resolveDrillVisualCards(hand, scenarioText);
    const boardCards = resolveDrillBoardCards(board, scenarioText, heroCards ? heroCards.map((c) => c.code) : []);

    if (heroCards && heroCards.length > 0) {
        return (
            <div
                data-testid={testId || undefined}
                data-hand-notation={parseDrillHeroHandCards(hand) ? 'combo' : 'visual'}
                aria-label={hand ? `Your Hand ${hand}` : 'Your Hand'}
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: size === 'sm' ? 8 : 14,
                    padding: size === 'sm' ? '6px 8px' : '10px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(114, 161, 190, 0.34)',
                    background: 'radial-gradient(ellipse at 50% 25%, rgba(33, 78, 115, 0.65) 0%, rgba(20, 38, 58, 0.85) 62%, rgba(10, 19, 30, 0.96) 100%)',
                    boxShadow: 'inset 0 2px 10px rgba(0, 0, 0, 0.55)',
                }}
            >
                <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#b6dbee', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.1 }}>
                        Your Hand
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {heroCards.map((card, idx) => (
                            <DrillPlayingCard key={`${card.code}-${idx}`} card={card} size={size} />
                        ))}
                    </div>
                </div>
                {boardCards.length > 0 && (
                    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#b6dbee', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.1 }}>
                            Board
                        </span>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {boardCards.map((card, idx) => (
                                <DrillPlayingCard key={`b-${card.code}-${idx}`} card={card} size={size} />
                            ))}
                        </div>
                    </div>
                )}
            </div>
        );
    }

    if (!hand) return null;
    return (
        <span
            data-testid={testId || undefined}
            data-hand-notation="range"
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 32,
                padding: '4px 10px',
                borderRadius: 6,
                background: 'linear-gradient(165deg, #0D1E32 0%, #07111C 72%, #040B13 100%)',
                border: '1px solid rgba(86, 216, 255, 0.45)',
                borderTopColor: '#86daff',
                fontSize: F.h3,
                fontWeight: 800,
                color: T.warn,
                ...numeric,
            }}
        >
            {hand}
        </span>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// LOCAL REVIEW SCHEDULE (fallback store)
// ═══════════════════════════════════════════════════════════════════════════
// The `leak_review_state` table may not be migrated yet, and the user may be
// offline or signed out. In every one of those cases the API answers
// persisted:false (or does not answer at all) and the schedule is kept here so
// the feature still works. leaks.js reads this same key and merges it with the
// server records, SERVER WINNING on conflict.
//
// The key is versioned with the record schema. Older keys are migrated through
// migrateRecord so a schema bump never resets a player's review history.
const REVIEW_STORE_KEY = `pa-leak-review-v${REVIEW_SCHEMA_VERSION}`;
const LEGACY_REVIEW_STORE_KEYS = ['pa-leak-review-v2', 'pa-leak-review-v1']
    .filter(key => key !== REVIEW_STORE_KEY);
const REVIEW_STORE_LIMIT = 200;

function parseTime(value) {
    if (typeof value !== 'string' || !value.trim()) return 0;
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : 0;
}

/** Always returns a plain object map { [leakId]: record }; never throws. */
function readReviewStore() {
    const merged = {};
    // Oldest first, current last. One malformed legacy key must not hide a
    // valid current schedule, so every blob has its own error boundary.
    for (const key of [...LEGACY_REVIEW_STORE_KEYS].reverse().concat(REVIEW_STORE_KEY)) {
        try {
            const raw = safeStorage.get(key, null);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
            const records = (parsed.records && typeof parsed.records === 'object' && !Array.isArray(parsed.records))
                ? parsed.records
                : parsed;
            if (records && typeof records === 'object' && !Array.isArray(records)) Object.assign(merged, records);
        } catch (e) {
            console.warn(`[QuickSpotDrill] review store ${key} unreadable:`, e?.message || e);
        }
    }
    return merged;
}

function createReviewId() {
    try {
        if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    } catch (e) { /* fall through */ }
    return `review-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Copy of `obj` with undefined/null values removed, so spreading it over a
 * local record cannot blank a field the source simply did not mention.
 * (`{ ...a, ...{ x: undefined } }` sets x to undefined · silently losing a.x.)
 */
function definedOnly(obj) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    try {
        for (const key of Object.keys(obj)) {
            const value = obj[key];
            if (value !== undefined && value !== null) out[key] = value;
        }
    } catch (e) {
        return out;
    }
    return out;
}

function readReviewRecord(leakId) {
    if (!leakId) return null;
    const store = readReviewStore();
    const raw = store[String(leakId)];
    return raw ? migrateRecord(raw) : null;
}

/** Best effort · a blocked/full localStorage must never break a finished drill. */
function writeReviewRecord(leakId, record) {
    if (!leakId || !record || typeof record !== 'object') return false;
    try {
        const store = readReviewStore();
        store[String(leakId)] = record;
        const keys = Object.keys(store);
        if (keys.length > REVIEW_STORE_LIMIT) {
            // Evict the least recently reviewed rows first.
            keys.sort((a, b) => parseTime(store[a]?.lastReviewedAt) - parseTime(store[b]?.lastReviewedAt));
            for (const k of keys.slice(0, keys.length - REVIEW_STORE_LIMIT)) delete store[k];
        }
        const written = safeStorage.set(REVIEW_STORE_KEY, JSON.stringify({ v: REVIEW_SCHEMA_VERSION, records: store }));
        // Retire old keys only after the merged v3 write succeeds. Otherwise
        // capped/evicted legacy rows are resurrected on every subsequent read.
        if (written) LEGACY_REVIEW_STORE_KEYS.forEach(key => safeStorage.remove(key));
        return written;
    } catch (e) {
        console.warn('[QuickSpotDrill] review store write failed:', e?.message || e);
        return false;
    }
}

/** "Next review in 3 days" · the whole point of the loop, in one line. */
function intervalLabel(days) {
    const n = Number(days);
    if (!Number.isFinite(n) || n <= 0) return 'Next review: today';
    const rounded = Math.max(1, Math.round(n));
    return `Next review in ${rounded} day${rounded === 1 ? '' : 's'}`;
}

/** Promotion / demotion thresholds, surfaced to the user as a ladder. */
function promotionTarget(level) {
    if (level === 1) return 60;
    if (level === 2) return 65;
    return 70;
}

function pctTone(pct) {
    if (pct >= 70) return T.success;
    if (pct >= 50) return T.warn;
    return T.danger;
}

function shuffle(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * Normalises a row from either shape the drill APIs can return:
 *  - the mapped pool shape { scenario_text, hero_hand, hero_position, options, ... }
 *  - a raw training_questions row { context, question_type, metadata, correct_answer }
 */
function mapDrillRow(row) {
    if (!row) return null;
    const meta = (row.metadata && typeof row.metadata === 'object') ? row.metadata : {};
    const scenario = (row.scenario && typeof row.scenario === 'object')
        ? row.scenario
        : ((meta.scenario && typeof meta.scenario === 'object') ? meta.scenario : {});
    const rawOptions = Array.isArray(row.options) && row.options.length
        ? row.options
        : (Array.isArray(meta.options) && meta.options.length ? meta.options : DEFAULT_OPTIONS);

    return {
        id: row.id ?? null,
        scenario_text: row.scenario_text || row.context || row.question || meta.scenario_text || 'What is the GTO play here?',
        hero_hand: row.hero_hand || meta.hero_hand || scenario.heroHand || null,
        board: row.board || row.board_cards || meta.board || meta.board_cards || scenario.board || null,
        hero_position: row.hero_position || meta.hero_position || scenario.heroPosition || null,
        street: (row.street || meta.street || scenario.street || 'preflop'),
        pot: row.pot ?? row.pot_size ?? meta.pot ?? meta.pot_size ?? scenario.potSize ?? null,
        options: rawOptions
            .map(o => (typeof o === 'object' && o !== null ? (o.text ?? o.label ?? o.id ?? '') : o))
            .map(o => String(o).trim())
            .filter(Boolean),
        correct_answer: row.correct_answer ?? meta.correct_answer ?? null,
        gto_explanation: row.gto_explanation || meta.gto_explanation || meta.explanation || row.explanation || null,
        answer_locked: row.answer_locked === true,
    };
}

/**
 * A question whose correct answer is not among its options is unanswerable ·
 * the user is guaranteed to be marked wrong and that row poisons accuracy
 * stats, the leaderboard and the leak detector. Repair it by splicing the
 * answer in (padding to four plausible choices) rather than shipping it broken.
 */
function ensureAnswerable(q) {
    if (q?.answer_locked === true) {
        const options = (q.options || []).map(o => String(o).trim()).filter(Boolean);
        return options.length >= 2 ? { ...q, options, correct_answer: null, gto_explanation: null } : null;
    }
    if (!q || q.correct_answer == null || String(q.correct_answer).trim() === '') return null;
    const correct = String(q.correct_answer).trim();
    const options = (q.options || []).map(o => String(o).trim()).filter(Boolean);
    const match = options.find(o => o.toLowerCase() === correct.toLowerCase());

    if (match) return { ...q, options, correct_answer: match };

    const repaired = [correct, ...options.filter(o => o.toLowerCase() !== correct.toLowerCase())];
    for (const d of DISTRACTORS) {
        if (repaired.length >= 4) break;
        if (!repaired.some(o => o.toLowerCase() === d.toLowerCase())) repaired.push(d);
    }
    return { ...q, options: shuffle(repaired.slice(0, 4)), correct_answer: correct };
}

export default function QuickSpotDrill({
    onClose,
    onReviewComplete,
    customParams,
    reviewLeakId = null,
    practiceDifficulty = PA_ANALYSIS_DEFAULTS.practiceDifficulty,
}) {
    const reduce = usePrefersReducedMotion();
    const drillTiming = useMemo(() => resolveDrillTiming(practiceDifficulty), [practiceDifficulty]);
    const spotDuration = drillTiming.durationSeconds || DURATION;

    const [questions, setQuestions] = useState([]);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [answer, setAnswer] = useState(null);
    const [revealed, setRevealed] = useState(false);
    const [score, setScore] = useState({ correct: 0, total: 0 });
    const [misses, setMisses] = useState([]);
    const [streak, setStreak] = useState(0);
    const [timer, setTimer] = useState(spotDuration);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [loadErrorPermanent, setLoadErrorPermanent] = useState(false);
    const [finished, setFinished] = useState(false);
    const [confirmQuit, setConfirmQuit] = useState(false);
    const [announcement, setAnnouncement] = useState('');
    const [level, setLevel] = useState(1);
    const [levelChange, setLevelChange] = useState(null); // 'up' | 'down' | null
    const [ignoreFilters, setIgnoreFilters] = useState(false);
    // null when this is not a review run. Otherwise:
    // { status: 'saving' | 'done' | 'skipped' | 'error', intervalDays, persisted }
    const [review, setReview] = useState(null);
    const [drillToken, setDrillToken] = useState(null);
    const [practiceDisclosure, setPracticeDisclosure] = useState(null);
    const [answerError, setAnswerError] = useState(null);
    const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);
    // Shown while a refused answer waits to be sent again; never an error.
    const [answerWaitNotice, setAnswerWaitNotice] = useState(null);
    const [timerRestartNonce, setTimerRestartNonce] = useState(0);

    const deadlineRef = useRef(spotDuration * 1000);
    const remainingRef = useRef(spotDuration);
    const pausedRef = useRef(false);
    const confirmQuitRef = useRef(false);
    const timerQuestionKeyRef = useRef(null);
    const currentIdxRef = useRef(0);
    const questionsRef = useRef([]);
    const abortRef = useRef(null);
    const answerAbortRef = useRef(null);
    const reviewAbortRef = useRef(null);
    const runIdRef = useRef(0);
    const lastOutcomeRef = useRef(null);
    const answerLockedRef = useRef(false);
    const nextButtonRef = useRef(null);

    useEffect(() => {
        if (!loading && !confirmQuit && !finished && revealed && questions.length > 0) {
            try {
                nextButtonRef.current?.focus?.();
            } catch (_) {}
        }
    }, [loading, confirmQuit, finished, revealed, questions.length]);

    useEffect(() => { currentIdxRef.current = currentIdx; }, [currentIdx]);
    useEffect(() => { questionsRef.current = questions; }, [questions]);
    useEffect(() => { confirmQuitRef.current = confirmQuit; }, [confirmQuit]);
    useEffect(() => () => {
        runIdRef.current += 1;
        try { abortRef.current?.abort(); } catch (e) { /* noop */ }
        try { answerAbortRef.current?.abort(); } catch (e) { /* noop */ }
        try { reviewAbortRef.current?.abort(); } catch (e) { /* noop */ }
    }, []);

    const activeParams = ignoreFilters ? null : customParams;

    // ── load ──────────────────────────────────────────────────────────────
    const load = useCallback(async () => {
        const myRunId = ++runIdRef.current;
        try { answerAbortRef.current?.abort(); } catch (e) { /* noop */ }
        setIsSubmittingAnswer(false);
        setAnswerWaitNotice(null);
        setLevelChange(null);
        setLoading(true);
        setLoadError(null);
        setLoadErrorPermanent(false);
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        try {
            const savedLevel = parseInt(safeStorage.get(LEVEL_KEY, '1'), 10);
            const startLevel = Number.isFinite(savedLevel) && savedLevel > 0 ? savedLevel : 1;
            setLevel(startLevel);

            const cleanedParams = {};
            if (activeParams && typeof activeParams === 'object') {
                for (const [k, v] of Object.entries(activeParams)) {
                    if (v !== undefined && v !== null && String(v).trim() !== '') {
                        cleanedParams[k] = String(v);
                    }
                }
            }
            if (!cleanedParams.limit) cleanedParams.limit = '10';
            if (!ignoreFilters && reviewLeakId && String(reviewLeakId).trim() !== '') {
                cleanedParams.leak = String(reviewLeakId).trim();
            }
            const query = new URLSearchParams(cleanedParams).toString();
            const fetchUrl = `/api/sandbox/custom-drill?${query}`;

            try { abortRef.current?.abort(); } catch (e) { /* noop */ }
            abortRef.current = ctrl;

            const requestOptions = ctrl ? { signal: ctrl.signal } : {};
            const res = await authedFetch(fetchUrl, requestOptions);
            const json = await res.json().catch(() => null);
            if (myRunId !== runIdRef.current) return;
            if (!res.ok || json?.success === false) {
                const error = new Error(json?.error || `Drill request failed (${res.status})`);
                error.reason = json?.reason;
                error.status = res.status;
                error.blocked = json?.blocked === true;
                throw error;
            }

            // custom-drill responds under `pool`; the raw training route uses
            // `questions`. Accept either, plus the single-question shape.
            const rawPool = (Array.isArray(json?.pool) && json.pool.length)
                ? json.pool
                : (Array.isArray(json?.questions) && json.questions.length
                    ? json.questions
                    : (json?.question ? [json.question] : []));

            const mapped = rawPool.map(mapDrillRow).map(ensureAnswerable).filter(Boolean);
            const cap = typeof json?.drillToken === 'string'
                ? mapped.length
                : Math.max(1, Math.min(Number(activeParams?.limit) || 10, 20));
            timerQuestionKeyRef.current = null;
            setQuestions(shuffle(mapped).slice(0, cap));
            setDrillToken(typeof json?.drillToken === 'string' ? json.drillToken : null);
            setPracticeDisclosure(
                json?.practiceOnly === true && typeof json?.evidenceDisclosure === 'string'
                    ? json.evidenceDisclosure
                    : (!json?.drillToken
                        ? 'Practice Mode Does Not Change Leak Mastery Or Unlock Rewards. A Verified Corrective Drill Requires A Signed Solver Batch.'
                        : null),
            );
            setCurrentIdx(0);
            setAnswer(null);
            setRevealed(false);
            setFinished(false);
            setScore({ correct: 0, total: 0 });
            setMisses([]);
            setStreak(0);
            setReview(null);
            setAnswerError(null);
            lastOutcomeRef.current = null;
            answerLockedRef.current = false;
        } catch (e) {
            if (e?.name === 'AbortError' || myRunId !== runIdRef.current) return;
            console.warn('[QuickSpotDrill] Load error:', e?.message || e);
            const isPermanentOrBlocked =
                e?.blocked === true
                || [401, 403, 422].includes(e?.status)
                || ['insufficient_verified_questions', 'no_practice_questions'].includes(e?.reason);
            setLoadError(isPermanentOrBlocked && e?.message
                ? e.message
                : 'Could not load drills. Check your connection and try again.');
            setLoadErrorPermanent(isPermanentOrBlocked);
            setQuestions([]);
            setDrillToken(null);
            setPracticeDisclosure(null);
        } finally {
            if (myRunId === runIdRef.current && (!ctrl || abortRef.current === ctrl)) {
                setLoading(false);
            }
        }
    }, [activeParams, ignoreFilters, reviewLeakId]);

    useEffect(() => { load(); }, [load]);

    // ── persistence ───────────────────────────────────────────────────────
    const persistResult = useCallback(async (q, pick, isCorrect) => {
        const sessionId = q?.session_id ?? q?.sessionId ?? null;
        // /api/sandbox/coach-result requires a verified server sessionId (422 otherwise).
        // Verified leak drills already persist their locked answers via /api/assistant/leaks/drill-answer,
        // and practice-only drills must not spam guaranteed 422 requests.
        if (!sessionId) return;
        const payload = {
            sessionId,
            hand: q?.hero_hand || 'drill',
            position: q?.hero_position || null,
            street: (q?.street || 'preflop'),
            userPick: pick || 'timeout',
            gtoAction: q?.correct_answer || null,
            isCorrect: !!isCorrect,
            // Quiz answers carry no solver EV. Sending a fabricated -0.1 made
            // "Lost EV" in the analytics surfaces a lie.
            evDelta: null,
            source: 'quick-drill',
        };
        let persisted = false;
        try {
            // Paced to the route's cap; a refused result waits for the time the
            // server names and is sent once more (quickDrillTransport.mjs).
            const response = await sendDrillWrite(() => authedFetch('/api/sandbox/coach-result', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                refusalRetry: false, // the drill transport owns the wait
            }), { lane: quickDrillResultLane });
            const result = await readPersistenceResponse(response);
            persisted = result.success && result.persisted;
            if (!persisted && result.reason !== 'guest') {
                console.warn('[QuickSpotDrill] Result not persisted:', result.error || result.reason);
            }
        } catch (e) {
            console.warn('[QuickSpotDrill] Save error:', e?.message || e);
        } finally {
            if (persisted && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sandbox-coach-result-saved', {
                    detail: { isCorrect: !!isCorrect, evDelta: null, source: 'quick-drill' },
                }));
            }
        }
    }, []);

    // ── spaced-repetition outcome (review runs only) ──────────────────────
    /**
     * Posts { leakId, outcome, drillToken } when a server-verified drill token
     * is present and shows the resulting interval. For practice-only drills
     * (no drillToken), skips the guaranteed-400 server post and grades locally
     * so the drill ends cleanly with an honest device-local next-review date.
     */
    const submitReview = useCallback(async (correct, total) => {
        if (!reviewLeakId || !(total > 0)) return;
        const submitRunId = runIdRef.current;
        const priorAttempt = lastOutcomeRef.current;
        const reviewId = priorAttempt?.correct === correct && priorAttempt?.total === total && priorAttempt?.reviewId
            ? priorAttempt.reviewId
            : createReviewId();
        lastOutcomeRef.current = { correct, total, reviewId };
        setReview({ status: 'saving', intervalDays: null, persisted: false });

        let serverState = null;
        let persisted = false;
        let reached = false;
        const hasVerifiedDrillToken = typeof drillToken === 'string' && drillToken.length > 0;
        try { reviewAbortRef.current?.abort(); } catch (e) { /* noop */ }
        const reviewController = hasVerifiedDrillToken && typeof AbortController !== 'undefined'
            ? new AbortController()
            : null;
        reviewAbortRef.current = reviewController;
        const reviewDeadline = reviewController
            ? setTimeout(() => reviewController.abort(), 15000)
            : null;

        if (hasVerifiedDrillToken) {
            try {
                const outcome = { correct, total, reviewId };
                const requestBody = { leakId: reviewLeakId, outcome, drillToken };
                const res = await authedFetch('/api/assistant/leaks/review', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(requestBody),
                    ...(reviewController ? { signal: reviewController.signal } : {}),
                });
                const ct = res.headers.get('content-type') || '';
                if (ct.includes('application/json')) {
                    const json = await res.json().catch(() => null);
                    if (res.ok && json && json.success) {
                        reached = true;
                        serverState = json.state || json.record || null;
                        persisted = json.persisted === true;
                    }
                }
            } catch (e) {
                console.warn('[QuickSpotDrill] review post failed:', e?.message || e);
            } finally {
                if (reviewDeadline) clearTimeout(reviewDeadline);
                if (reviewAbortRef.current === reviewController) reviewAbortRef.current = null;
            }
        }

        if (submitRunId !== runIdRef.current) return;

        if (hasVerifiedDrillToken && !reached) {
            setReview({ status: 'error', intervalDays: null, persisted: false, verificationPending: true });
            return;
        }

        // Build the record to keep locally.
        //
        // MERGE, never replace. Grade locally first · that advances reps,
        // strongStreak and history off the record this device already holds ·
        // then let the server override every field it actually states. The
        // server omits the mastery columns when they are not migrated yet, and
        // a blind overwrite would zero strongStreak / retired / history on every
        // round-trip: RETIRE_AFTER_STRONG would be unreachable and a mastered
        // leak would be re-queued every cycle, forever.
        let record = null;
        try {
            record = gradeReview(readReviewRecord(reviewLeakId), { correct, total, reviewId }, new Date());
            if (serverState) {
                const merged = migrateRecord({
                    ...(record || {}),
                    ...definedOnly(serverState),
                    leakId: reviewLeakId,
                    lastReviewedAt: serverState.updatedAt || new Date().toISOString(),
                });
                if (merged) record = merged;
            }
            if (record) record = { ...record, leakId: String(reviewLeakId) };
        } catch (e) {
            console.warn('[QuickSpotDrill] review grading failed:', e?.message || e);
            record = null;
        }

        if (!record) {
            setReview({ status: 'error', intervalDays: null, persisted: false });
            return;
        }

        // Always mirrored locally: leaks.js reads server-first, so a stale copy
        // is harmless, and it is the ONLY copy when persisted:false. The write
        // can still be refused (private mode, quota) · we say so rather than
        // claiming a save that did not happen.
        const stored = writeReviewRecord(reviewLeakId, record);

        const completion = {
            status: 'done',
            leakId: String(reviewLeakId),
            correct,
            total,
            intervalDays: record.intervalDays,
            persisted: persisted && reached,
            stored,
            verified: serverState?.lastOutcome?.serverVerified === true,
            remediationMastered: serverState?.lastOutcome?.remediationMastered === true,
        };
        setReview(completion);
        onReviewComplete?.(completion);

        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('pa-leak-review-updated', {
                detail: { leakId: String(reviewLeakId), intervalDays: record.intervalDays, persisted },
            }));
            if (serverState?.lastOutcome?.remediationMastered === true) {
                window.dispatchEvent(new CustomEvent('pa-data-updated', {
                    detail: { leakId: String(reviewLeakId), remediationMastered: true, source: 'verified-drill' },
                }));
            }
        }
    }, [reviewLeakId, drillToken, onReviewComplete]);

    const retryReview = useCallback(() => {
        const last = lastOutcomeRef.current;
        if (!last) return;
        submitReview(last.correct, last.total);
    }, [submitReview]);

    const recordMiss = useCallback((q, pick) => {
        setMisses(prev => [...prev, {
            hand: q?.hero_hand || null,
            position: q?.hero_position || null,
            scenario: q?.scenario_text || '',
            pick: pick || 'No answer',
            correct: q?.correct_answer || 'Not Available',
            explanation: q?.gto_explanation || null,
        }]);
    }, []);

    const lockVerifiedAnswer = useCallback(async (question, pick, timedOut) => {
        if (!drillToken || !reviewLeakId || question?.answer_locked !== true) {
            const isCorrect = !timedOut && String(pick).toLowerCase() === String(question?.correct_answer || '').toLowerCase();
            return { ...question, isCorrect, selectedAnswer: timedOut ? null : pick, timedOut: timedOut === true };
        }
        const myRunId = runIdRef.current;
        const targetIdx = currentIdxRef.current;
        try { answerAbortRef.current?.abort(); } catch (e) { /* noop */ }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        answerAbortRef.current = ctrl;
        setIsSubmittingAnswer(true);
        const body = JSON.stringify({
            leakId: reviewLeakId,
            drillToken,
            questionId: String(question.id),
            selectedAnswer: timedOut ? null : String(pick),
            timedOut: timedOut === true,
        });
        try {
            // Paced to the route's cap. A refused answer is not lost: it waits
            // for the time the server names, says so, and is sent once more
            // with the same body (the ledger makes a repeat harmless). The
            // 15 second limit is on each request, not on that wait.
            const response = await sendDrillWrite(async () => {
                const deadline = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
                try {
                    return await authedFetch('/api/assistant/leaks/drill-answer', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body,
                        refusalRetry: false, // the drill transport owns the wait
                        ...(ctrl ? { signal: ctrl.signal } : {}),
                    });
                } finally {
                    if (deadline) clearTimeout(deadline);
                }
            }, {
                lane: quickDrillAnswerLane,
                shouldContinue: () => myRunId === runIdRef.current,
                onWait: (waitMs) => {
                    if (myRunId !== runIdRef.current) return;
                    const notice = refusalMessage(waitMs, { retrying: true });
                    setAnswerWaitNotice(notice);
                    setAnnouncement(notice);
                },
            });
            const json = await response.json().catch(() => null);
            if (myRunId !== runIdRef.current) return null;
            // Still refused after the wait: say when to try again, never the server's raw text.
            if (response.status === 429) throw new Error(describeRefusal(response, json).message);
            if (!response.ok || !json?.success || !json?.result) throw new Error(json?.error || 'Answer could not be verified');
            const result = json.result;
            const updated = {
                ...question,
                correct_answer: result.correctAnswer,
                gto_explanation: result.explanation,
                answer_locked: false,
                isCorrect: result.correct === true,
                selectedAnswer: result.selectedAnswer,
                timedOut: result.timedOut === true,
            };
            setQuestions(prev => prev.map((item, index) => index === targetIdx ? updated : item));
            questionsRef.current = questionsRef.current.map((item, index) => index === targetIdx ? updated : item);
            return updated;
        } finally {
            if (myRunId === runIdRef.current) {
                setIsSubmittingAnswer(false);
                setAnswerWaitNotice(null);
            }
        }
    }, [drillToken, reviewLeakId]);

    // A retry may arrive through a different interaction than the answer that
    // the server already locked (choice -> timeout or timeout -> choice). The
    // immutable ledger result, never the retry trigger, owns every UI effect.
    const applyLockedResult = useCallback((graded, fallbackPick) => {
        const locked = lockedDrillResult(graded, fallbackPick);
        setAnswer(locked.timedOut ? null : locked.pick);
        setRevealed(true);
        setScore(prev => ({
            correct: prev.correct + (locked.correct ? 1 : 0),
            total: prev.total + 1,
        }));
        setStreak(prev => (locked.correct ? prev + 1 : 0));
        if (!locked.correct) recordMiss(graded, locked.pick);
        setAnnouncement(locked.timedOut
            ? `Time Expired · The Solver Prefers ${graded?.correct_answer || 'Another Line'}.`
            : locked.correct
                ? 'Correct · This Action Is Inside The Solver Range.'
                : `Incorrect · You Picked ${locked.pick}; The Solver Prefers ${graded?.correct_answer}.`);
        try { navigator.vibrate?.(locked.correct ? 10 : 30); } catch (_) { /* vibrate unsupported or blocked */ }
        persistResult(graded, locked.timedOut ? 'timeout' : locked.pick, locked.correct);
    }, [persistResult, recordMiss]);

    const handleTimeout = useCallback(async () => {
        if (answerLockedRef.current) return;
        answerLockedRef.current = true;
        const q = questionsRef.current[currentIdxRef.current];
        pausedRef.current = true;
        let graded;
        try {
            graded = await lockVerifiedAnswer(q, null, true);
            if (!graded) return;
            setAnswerError(null);
        } catch (error) {
            answerLockedRef.current = false;
            pausedRef.current = false;
            setAnswerError(error?.message || 'Could not verify the timeout. Retrying the timer.');
            setTimerRestartNonce((n) => n + 1);
            setAnnouncement('Timeout was not recorded. The timer has restarted.');
            return;
        }
        applyLockedResult(graded, null);
    }, [applyLockedResult, lockVerifiedAnswer]);

    // ── countdown (wall-clock, pauses while hidden or confirmQuit) ───────
    useEffect(() => {
        if (loading || revealed || finished || confirmQuit || questions.length === 0) return undefined;
        const qKey = `${runIdRef.current}:${currentIdx}:${questions.length}:${spotDuration}`;
        if (timerQuestionKeyRef.current !== qKey || remainingRef.current <= 0) {
            timerQuestionKeyRef.current = qKey;
            remainingRef.current = spotDuration;
            setTimer(spotDuration);
        }
        deadlineRef.current = Date.now() + remainingRef.current * 1000;
        pausedRef.current = false;

        const id = setInterval(() => {
            if (pausedRef.current) return;
            const left = Math.ceil((deadlineRef.current - Date.now()) / 1000);
            remainingRef.current = Math.max(0, left);
            setTimer(Math.max(0, left));
            if (left <= 0) {
                clearInterval(id);
                handleTimeout();
            }
        }, 250);

        return () => clearInterval(id);
    }, [currentIdx, loading, revealed, finished, confirmQuit, questions.length, handleTimeout, answerError, spotDuration, timerRestartNonce]);

    // Backgrounding a phone for ten seconds must not auto-fail the question.
    useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') {
                pausedRef.current = true;
            } else if (!answerLockedRef.current && !confirmQuitRef.current) {
                pausedRef.current = false;
                deadlineRef.current = Date.now() + remainingRef.current * 1000;
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    // ── interaction ───────────────────────────────────────────────────────
    const q = questions[currentIdx];
    const accuracy = score.total > 0 ? Math.round(100 * score.correct / score.total) : 0;
    const answeredSoFar = score.total;

    const handlePick = useCallback(async (option) => {
        if (revealed || answerLockedRef.current) return;
        answerLockedRef.current = true;
        const question = questions[currentIdx];
        pausedRef.current = true;
        let graded;
        try {
            graded = await lockVerifiedAnswer(question, option, false);
            if (!graded) return;
            setAnswerError(null);
        } catch (error) {
            answerLockedRef.current = false;
            pausedRef.current = false;
            setAnswerError(error?.message || 'Could not verify that answer. Tap again to retry.');
            setAnnouncement('Answer not recorded. Tap your choice again to retry.');
            return;
        }
        applyLockedResult(graded, option);
    }, [questions, currentIdx, revealed, applyLockedResult, lockVerifiedAnswer]);

    const celebrate = useCallback(async () => {
        if (reduce) return;
        try {
            const mod = await import('canvas-confetti');
            const confetti = mod?.default || mod;
            confetti?.({ particleCount: 80, spread: 70, origin: { y: 0.6 }, disableForReducedMotion: true });
        } catch (e) {
            console.warn('[QuickSpotDrill] confetti unavailable:', e?.message || e);
        }
    }, [reduce]);

    const handleNext = useCallback(() => {
        if (currentIdx + 1 < questions.length) {
            answerLockedRef.current = false;
            setCurrentIdx(prev => prev + 1);
            setAnswer(null);
            setRevealed(false);
            setAnnouncement('');
            return;
        }

        setFinished(true);
        const finalTotal = score.total;
        const finalCorrect = score.correct;
        const finalAccuracy = finalTotal > 0 ? (finalCorrect / finalTotal) * 100 : 0;

        let newLevel = level;
        if (level === 1 && finalAccuracy >= 60) newLevel = 2;
        else if (level === 2 && finalAccuracy >= 65) newLevel = 3;
        else if (level > 1 && finalAccuracy < 40) newLevel = Math.max(1, level - 1);

        if (newLevel !== level) {
            setLevel(newLevel);
            setLevelChange(newLevel > level ? 'up' : 'down');
            // Safari private mode throws on setItem · never inside a click path.
            safeStorage.set(LEVEL_KEY, newLevel);
            if (newLevel > level) {
                try { navigator.vibrate?.([20, 20, 20]); } catch (_) { /* vibrate unsupported or blocked */ }
                celebrate();
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('sandbox-drill-level-up', { detail: { level: newLevel } }));
                }
            }
        }

        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('sandbox-drill-complete', {
                detail: { correct: finalCorrect, total: finalTotal, newLevel, oldLevel: level, misses: misses.length },
            }));
        }

        // Review runs only. If the user dropped the leak filters mid-run the
        // spots no longer belong to that leak, so the result is NOT allowed to
        // move its schedule · we say so instead of quietly recording it.
        if (reviewLeakId) {
            if (ignoreFilters) {
                setReview({ status: 'skipped', intervalDays: null, persisted: false });
            } else if (finalTotal > 0) {
                submitReview(finalCorrect, finalTotal);
            }
        }
    }, [currentIdx, questions.length, score, level, misses.length, celebrate, reviewLeakId, ignoreFilters, submitReview]);

    // Backdrop / Esc / ✕ must not silently bin a drill in progress.
    const inProgress = !loading && !finished && questions.length > 0 && !loadError;
    const reviewSaving = Boolean(reviewLeakId && finished && review?.status === 'saving');
    const requestClose = useCallback(() => {
        if (reviewSaving) return;
        if (inProgress && answeredSoFar > 0) {
            pausedRef.current = true;
            setConfirmQuit(true);
            return;
        }
        onClose?.();
    }, [reviewSaving, inProgress, answeredSoFar, onClose]);

    const target = promotionTarget(level);
    const ladderPct = Math.min(100, Math.round((accuracy / Math.max(1, target)) * 100));

    const optionRows = useMemo(() => (q?.options?.length ? q.options : DEFAULT_OPTIONS), [q]);

    // Desktop keyboard shortcuts: 1-4 pick an action while !revealed; Enter / Space advances while revealed.
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const spotActive = !loading && !finished && !confirmQuit && !loadError && questions.length > 0;
        if (!spotActive) return undefined;
        const onKeyDown = (e) => {
            const action = resolveDrillShortcutAction(e, {
                active: spotActive,
                revealed,
                isSubmitting: isSubmittingAnswer,
                optionCount: optionRows.length,
            });
            if (!action) return;
            if (action.type === 'pick') {
                const chosen = optionRows[action.index];
                if (chosen) {
                    e.preventDefault();
                    handlePick(chosen);
                }
            } else if (action.type === 'next') {
                e.preventDefault();
                handleNext();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [loading, finished, confirmQuit, loadError, questions.length, revealed, isSubmittingAnswer, optionRows, handlePick, handleNext]);

    // ── render helpers ────────────────────────────────────────────────────
    const headerRight = (streak > 0 && !finished && !loading) ? (
        <span style={{ ...pill('warn'), ...numeric }} aria-label={`${streak} In A Row`}>
            <Flame size={12} strokeWidth={2.5} aria-hidden="true" /> {streak}
        </span>
    ) : null;

    let subtitle = 'Loading Spots…';
    if (loadError) subtitle = 'Could Not Load';
    else if (finished) subtitle = `Level ${level}`;
    else if (questions.length > 0) subtitle = `Spot ${currentIdx + 1} Of ${questions.length} · Level ${level}`;
    else if (!loading) subtitle = 'No Spots Available';

    const potDisplay = q?.pot != null && String(q.pot).trim() !== ''
        ? (typeof q.pot === 'number' ? `${q.pot} BB` : String(q.pot))
        : null;
    const isAnsweredCorrect = revealed && answer && String(answer).toLowerCase() === String(q?.correct_answer || '').toLowerCase();

    return (
        <BottomSheet
            open
            centered
            onClose={requestClose}
            title="Quick Drill"
            titleIcon={<Zap size={18} strokeWidth={2} color={T.accent} aria-hidden="true" />}
            subtitle={subtitle}
            headerRight={headerRight}
            ariaLabel="Quick Spot Drill"
            dismissOnBackdrop={!reviewSaving && (!inProgress || answeredSoFar === 0)}
            hideClose={reviewSaving}
            closeLabel="Close Drill"
        >
            <PAStyles />
            <style>{`
                .pa-drill-keycap {
                    display: none;
                    align-items: center;
                    justify-content: center;
                    min-width: 22px;
                    height: 22px;
                    padding: 0 5px;
                    border-radius: 4px;
                    border: 1px solid rgba(140, 161, 180, 0.34);
                    background: rgba(5, 8, 12, 0.72);
                    color: #9eb4c8;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                    font-size: 12px;
                    font-weight: 700;
                    line-height: 1;
                    flex-shrink: 0;
                }
                @media (pointer: fine) {
                    .pa-drill-keycap {
                        display: inline-flex;
                    }
                }
            `}</style>
            <span className="pa-vh" role="status" aria-live="polite" data-testid="drill-outcome-announcement">{announcement}</span>

            {practiceDisclosure && !loading && !loadError && (
                <div
                    role="note"
                    style={{
                        display: 'flex', alignItems: 'flex-start', gap: S.sm,
                        marginBottom: S.md, padding: S.sm,
                        background: T.warnSoft, border: `1px solid ${T.warn}`,
                        borderRadius: R.sm, color: T.textMuted,
                        fontSize: F.caption, lineHeight: 1.45,
                    }}
                >
                    <AlertTriangle size={16} strokeWidth={2} color={T.warn} aria-hidden="true" />
                    <span>{practiceDisclosure}</span>
                </div>
            )}

            {/* ── quit confirmation ─────────────────────────────────────── */}
            {confirmQuit ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: S.md }}>
                    <h4 style={{ fontSize: F.h3, fontWeight: 800, color: T.text, margin: 0 }}>Quit This Drill?</h4>
                    <p style={{ fontSize: F.bodySm, color: T.textMuted, margin: 0, lineHeight: 1.45 }}>
                        {drillToken
                            ? `You Have Answered ${answeredSoFar} Of ${questions.length} Spots. Verified Answers Are Already Locked, But The Rest Of This Run Will Be Discarded.`
                            : `You Have Answered ${answeredSoFar} Of ${questions.length} Practice Spots. Practice Mode Progress Is Local To This Run And Will Be Discarded.`}
                    </p>
                    <div style={{ display: 'flex', gap: S.sm, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="pa-btn"
                            onClick={() => {
                                setConfirmQuit(false);
                                pausedRef.current = false;
                                deadlineRef.current = Date.now() + remainingRef.current * 1000;
                            }}
                            style={{ ...btn('primary'), flex: '1 1 140px' }}
                        >
                            Keep Drilling
                        </button>
                        <button type="button" className="pa-btn" onClick={onClose} style={{ ...btn('danger'), flex: '1 1 120px' }}>
                            Quit Drill
                        </button>
                    </div>
                </div>
            ) : loading ? (
                /* ── loading skeleton mirrors the real layout ─────────── */
                <div style={{ display: 'flex', flexDirection: 'column', gap: S.md }} aria-hidden="true">
                    <Skeleton h={6} w="100%" />
                    <Skeleton h={44} w="90%" />
                    <Skeleton h={48} />
                    <Skeleton h={48} />
                    <Skeleton h={48} />
                    <Skeleton h={48} />
                </div>
            ) : loadError ? (
                <ErrorState
                    title={loadErrorPermanent ? 'Corrective Drill Not Available Yet' : 'Could Not Load Drills'}
                    body={loadError}
                    onRetry={loadErrorPermanent ? undefined : load}
                />
            ) : questions.length === 0 ? (
                <EmptyState
                    icon={<AlertTriangle size={22} strokeWidth={2} aria-hidden="true" />}
                    title="No Spots Match Yet"
                    body={activeParams
                        ? 'Nothing in the question pool fits these filters. Try the unfiltered pool instead.'
                        : 'The drill pool is empty right now. Check back after the next content drop.'}
                    action={(
                        <div style={{ display: 'flex', gap: S.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
                            {activeParams && (
                                <button
                                    type="button"
                                    className="pa-btn"
                                    onClick={() => setIgnoreFilters(true)}
                                    style={btn('primary')}
                                >
                                    Try Without Filters
                                </button>
                            )}
                            <button type="button" className="pa-btn" onClick={load} style={btn('secondary')}>
                                <RotateCcw size={18} strokeWidth={2} aria-hidden="true" /> Retry
                            </button>
                        </div>
                    )}
                />
            ) : finished ? (
                /* ── finished screen ──────────────────────────────────── */
                <div style={{ display: 'flex', flexDirection: 'column', gap: S.lg }}>
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 34, fontWeight: 800, color: pctTone(accuracy), ...numeric }}>{accuracy}%</div>
                        <div style={{ fontSize: F.bodySm, color: T.textMuted, marginTop: S.xs }}>
                            {score.correct} Of {score.total} Correct
                        </div>
                    </div>

                    {/* ── review schedule (review runs only) ───────────── */}
                    {reviewLeakId && review && (
                        <div
                            role="status"
                            aria-live="polite"
                            style={{
                                display: 'flex', flexDirection: 'column', gap: S.xs,
                                background: review.status === 'done' ? T.accentSoft : T.surface2,
                                border: `1px solid ${review.status === 'done' ? 'rgba(99,231,255,0.45)' : T.border}`,
                                borderRadius: R.sm, padding: S.md,
                            }}
                        >
                            {review.status === 'saving' && (
                                <>
                                    <span style={{ fontSize: F.bodySm, fontWeight: 700, color: T.textMuted }}>
                                        Scheduling Your Next Review…
                                    </span>
                                    <Skeleton h={14} w="60%" />
                                </>
                            )}

                            {review.status === 'done' && (
                                <>
                                    <span style={{
                                        display: 'inline-flex', alignItems: 'center', gap: S.sm,
                                        fontSize: F.bodySm, fontWeight: 800, color: T.accent,
                                    }}>
                                        <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
                                        {intervalLabel(review.intervalDays)}
                                    </span>
                                    <span style={{ fontSize: F.caption, color: T.textMuted, lineHeight: 1.45 }}>
                                        {review.persisted
                                            ? 'Saved to your review schedule.'
                                            : review.stored
                                                ? 'Saved on this device for now · it will move to your account once your review schedule is available.'
                                                : 'This browser is blocking storage, so the date above could not be saved. The leak stays in your queue.'}
                                    </span>
                                    {review.verified === true && (
                                        <>
                                            <span style={{ fontSize: F.caption, color: T.success }}>
                                                Result Verified Against The Server-Owned Solver Batch.
                                            </span>
                                            {review.remediationMastered === true && (
                                                <span style={{ fontSize: F.caption, color: T.textMuted, lineHeight: 1.45 }}>
                                                    Corrective Mastery Is Recorded. The Leak Signal Stays Open Until Fresh Club Arena Hands Confirm The Fix.
                                                </span>
                                            )}
                                        </>
                                    )}
                                    {review.verified === false && (
                                        <span style={{ fontSize: F.caption, color: T.warn }}>
                                            The Review Was Scheduled, But This Run Was Not Eligible For A Verified Achievement.
                                        </span>
                                    )}
                                </>
                            )}

                            {review.status === 'skipped' && (
                                <span style={{ fontSize: F.caption, color: T.textMuted, lineHeight: 1.45 }}>
                                    Filters Were Off For This Run, So It Has Not Changed The Review Schedule For This Leak.
                                </span>
                            )}

                            {review.status === 'error' && (
                                <>
                                    <span style={{ fontSize: F.bodySm, fontWeight: 700, color: T.warn }}>
                                        Could Not Update Your Review Schedule
                                    </span>
                                    <span style={{ fontSize: F.caption, color: T.textMuted, lineHeight: 1.45 }}>
                                        {drillToken
                                            ? 'Your Verified Answers Were Still Saved On The Server. Try Again, Or Carry On · The Leak Stays In Your Queue.'
                                            : 'This Practice Run Was Not Saved. Try Again, Or Carry On · The Leak Stays In Your Queue.'}
                                    </span>
                                    <button
                                        type="button"
                                        className="pa-btn"
                                        onClick={retryReview}
                                        style={{ ...btn('secondary'), marginTop: S.xs, alignSelf: 'flex-start' }}
                                    >
                                        <RotateCcw size={18} strokeWidth={2} aria-hidden="true" /> Retry
                                    </button>
                                </>
                            )}
                        </div>
                    )}

                    {levelChange === 'up' && (
                        <div style={{
                            background: T.successSoft, border: '1px solid rgba(110,207,254,0.4)', borderRadius: R.sm,
                            padding: S.md, fontSize: F.bodySm, fontWeight: 700, color: T.success, textAlign: 'center',
                        }}>
                            Level {level} Unlocked
                        </div>
                    )}
                    {levelChange === 'down' && (
                        <div style={{
                            background: T.warnSoft, border: '1px solid rgba(134,218,255,0.4)', borderRadius: R.sm,
                            padding: S.md, fontSize: F.bodySm, fontWeight: 700, color: T.warn, textAlign: 'center',
                        }}>
                            Dropped To Level {level} · Easier Spots Next Run.
                        </div>
                    )}

                    {/* Level ladder */}
                    <div>
                        <div style={{
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            fontSize: F.label, fontWeight: 700, color: T.textMuted, marginBottom: S.xs,
                        }}>
                            <span>Level {level}</span>
                            <span style={numeric}>{target}% To Promote</span>
                        </div>
                        <div style={{ height: 8, borderRadius: R.pill, background: T.surface2, overflow: 'hidden' }}>
                            <div
                                className="pa-progress-fill"
                                data-testid="drill-level-ladder-fill"
                                style={{
                                    height: '100%',
                                    width: '100%',
                                    borderRadius: R.pill,
                                    background: pctTone(accuracy),
                                    transform: `scaleX(${Math.max(0, Math.min(1, ladderPct / 100))})`,
                                    transformOrigin: 'left center',
                                    transition: reduce ? 'none' : 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease',
                                }}
                            />
                        </div>
                    </div>

                    {misses.length > 0 && (
                        <div>
                            <h4 style={{ fontSize: F.label, fontWeight: 700, color: T.textDim, textTransform: 'uppercase', letterSpacing: 0.6, margin: `0 0 ${S.sm}px` }}>
                                Review Your {misses.length} Miss{misses.length === 1 ? '' : 'es'}
                            </h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: S.sm }}>
                                {misses.map((m, i) => (
                                    <div
                                        key={`miss-${i}`}
                                        style={{
                                            background: T.surface2, border: `1px solid ${T.border}`,
                                            borderRadius: R.sm, padding: S.md,
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: S.sm, flexWrap: 'wrap', marginBottom: S.xs }}>
                                            {m.hand && <HeroHandBadge hand={m.hand} size="sm" />}
                                            {m.position && <span style={pill('accent')}>{m.position}</span>}
                                        </div>
                                        <div style={{ fontSize: F.caption, color: T.textMuted, lineHeight: 1.45 }}>
                                            You Picked <strong style={{ color: T.danger }}>{m.pick}</strong> · Solver Plays{' '}
                                            <strong style={{ color: T.success }}>{m.correct}</strong>
                                        </div>
                                        {m.explanation && (
                                            <p style={{ fontSize: F.caption, color: T.textDim, margin: `${S.xs}px 0 0`, lineHeight: 1.45 }}>
                                                {m.explanation}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: S.sm, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="pa-btn"
                            onClick={load}
                            disabled={reviewLeakId && review?.status === 'saving'}
                            style={{ ...btn('secondary', { disabled: reviewLeakId && review?.status === 'saving' }), flex: '1 1 140px' }}
                        >
                            <RotateCcw size={18} strokeWidth={2} aria-hidden="true" /> Drill Again
                        </button>
                        <button
                            type="button"
                            className="pa-btn"
                            onClick={onClose}
                            disabled={reviewLeakId && review?.status === 'saving'}
                            style={{ ...btn('primary', { disabled: reviewLeakId && review?.status === 'saving' }), flex: '1 1 120px' }}
                        >
                            {reviewLeakId && review?.status === 'saving' ? 'Saving Review…' : 'Done'}
                        </button>
                    </div>
                </div>
            ) : (
                /* ── question ─────────────────────────────────────────── */
                <div style={{ display: 'flex', flexDirection: 'column', gap: S.md }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: S.sm, marginBottom: S.xs }}>
                            <span style={{ fontSize: F.caption, fontWeight: 700, color: T.textMuted, ...numeric }}>
                                Spot {Math.min(currentIdx + 1, Math.max(1, questions.length))} Of {Math.max(1, questions.length)}
                            </span>
                            <span style={pill('neutral')}>{drillTiming.label}</span>
                        </div>
                        <div style={{ height: 6, borderRadius: R.pill, background: T.surface2, overflow: 'hidden' }}>
                            <div
                                className="pa-progress-fill"
                                data-testid="drill-timer-fill"
                                style={{
                                    height: '100%',
                                    width: '100%',
                                    borderRadius: R.pill,
                                    background: timer <= 5 ? T.danger : T.accent,
                                    transform: `scaleX(${Math.min(1, Math.max(0, timer / spotDuration))})`,
                                    transformOrigin: 'left center',
                                    transition: reduce ? 'none' : 'transform 0.25s linear, background 0.3s ease',
                                }}
                            />
                        </div>
                        <div
                            role="timer"
                            aria-label={`${timer} Seconds Remaining`}
                            style={{
                                textAlign: 'right', fontSize: F.caption, marginTop: S.xs, ...numeric,
                                color: timer <= 5 ? T.danger : T.textDim,
                            }}
                        >
                            {timer}s
                        </div>
                    </div>

                    {/* Spot Context: Cards, Pot, Question Prompt, and Selected Answer stay clearly visible above the thumb-zone bar */}
                    <div
                        data-testid="drill-spot-context"
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: S.sm,
                            padding: S.md,
                            background: '#081018',
                            border: '1px solid rgba(140, 161, 180, 0.24)',
                            borderRadius: R.sm,
                        }}
                    >
                        {(q?.hero_hand || resolveDrillVisualCards(q?.hero_hand, q?.scenario_text)) && (
                            <HeroHandBadge
                                hand={q?.hero_hand}
                                scenarioText={q?.scenario_text}
                                board={q?.board}
                                testId="drill-hero-cards"
                            />
                        )}

                        {(q?.hero_position || q?.street || potDisplay || revealed || answer) && (
                            <div style={{ display: 'flex', gap: S.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                                {q?.hero_position && <span style={pill('accent')}>{q.hero_position}</span>}
                                {q?.street && <span style={pill('neutral')}>{String(q.street).replace(/_/g, ' ')}</span>}
                                {potDisplay && (
                                    <span data-testid="drill-pot-badge" style={{ ...pill('neutral'), ...numeric }}>
                                        Pot: {potDisplay}
                                    </span>
                                )}
                                {(revealed || answer) && (
                                    <span
                                        data-testid="drill-selected-answer"
                                        style={pill(revealed ? (isAnsweredCorrect ? 'success' : 'danger') : 'accent')}
                                    >
                                        Selected: {answer || 'Time Expired'}
                                    </span>
                                )}
                            </div>
                        )}

                        <p data-testid="drill-question-prompt" style={{ fontSize: F.bodySm, color: T.text, lineHeight: 1.45, margin: 0 }}>
                            {formatDrillScenarioText(q?.scenario_text, Boolean(resolveDrillVisualCards(q?.hero_hand, q?.scenario_text)))}
                        </p>
                    </div>

                    {answerWaitNotice && !answerError && (
                        <div role="status" data-testid="drill-answer-wait-notice" style={{
                            fontSize: F.caption, color: T.textMuted, lineHeight: 1.45,
                            border: `1px solid ${T.border}`,
                            borderRadius: R.sm, padding: S.sm,
                        }}>
                            {answerWaitNotice}
                        </div>
                    )}

                    {answerError && (
                        <div role="alert" style={{
                            fontSize: F.caption, color: T.danger, lineHeight: 1.45,
                            background: T.dangerSoft, border: '1px solid rgba(255,107,122,0.5)',
                            borderRadius: R.sm, padding: S.sm,
                        }}>
                            {answerError}
                        </div>
                    )}

                    {revealed && q?.gto_explanation && (
                        <p
                            className="pa-feedback-reveal"
                            data-testid="drill-gto-explanation"
                            style={{
                                fontSize: F.caption, color: T.textMuted, lineHeight: 1.45, margin: 0,
                                background: T.surface2, border: `1px solid ${T.border}`,
                                borderTopColor: T.borderHi,
                                borderRadius: R.sm, padding: S.md,
                                animation: reduce ? 'none' : undefined,
                                transition: reduce ? 'none' : 'opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1), transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                        >
                            {q.gto_explanation}
                        </p>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'center', gap: S.lg, fontSize: F.caption, color: T.textMuted, ...numeric }}>
                        <span style={{ color: T.success }}>{score.correct} Correct</span>
                        <span style={{ color: T.danger }}>{score.total - score.correct} Missed</span>
                        <span style={{ color: pctTone(accuracy) }}>{accuracy}%</span>
                    </div>

                    {/* Thumb-zone sticky bottom bar: 2-column responsive answer grid + docked Next Spot / See Results CTA */}
                    <div
                        data-testid="drill-thumb-zone"
                        style={{
                            position: 'sticky',
                            bottom: 0,
                            zIndex: 5,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: S.sm,
                            paddingTop: S.sm,
                            paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
                            background: 'linear-gradient(180deg, rgba(5, 8, 12, 0.92) 0%, #05080c 22%, #081018 100%)',
                            borderTop: '1px solid rgba(140, 161, 180, 0.24)',
                        }}
                    >
                        <div
                            data-testid="drill-answer-grid"
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                gap: S.sm,
                            }}
                        >
                            {optionRows.map((opt, idx) => {
                                const isCorrectOpt = String(opt).toLowerCase() === String(q?.correct_answer || '').toLowerCase();
                                const isUserPick = opt === answer;
                                let background = '#0d141c';
                                let borderColor = 'rgba(140, 161, 180, 0.24)';
                                let colour = T.text;

                                if (revealed) {
                                    if (isCorrectOpt) { background = T.successSoft; borderColor = 'rgba(110,207,254,0.5)'; colour = T.success; }
                                    else if (isUserPick) { background = T.dangerSoft; borderColor = 'rgba(255,107,122,0.5)'; colour = T.danger; }
                                    else { colour = T.textDim; }
                                }

                                return (
                                    <button
                                        key={`${opt}-${idx}`}
                                        type="button"
                                        className="pa-btn"
                                        onClick={() => handlePick(opt)}
                                        disabled={revealed || isSubmittingAnswer}
                                        aria-busy={isSubmittingAnswer || undefined}
                                        style={{
                                            ...btn('secondary', { block: true }),
                                            minHeight: 48,
                                            padding: '6px 12px',
                                            fontSize: F.bodySm,
                                            justifyContent: 'space-between',
                                            background,
                                            borderColor,
                                            color: colour,
                                            ...(revealed ? { cursor: 'default', opacity: 1, pointerEvents: 'none' } : null),
                                        }}
                                    >
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                            {idx < 4 && (
                                                <kbd
                                                    className="pa-drill-keycap"
                                                    aria-hidden="true"
                                                    data-testid={`drill-keycap-${idx + 1}`}
                                                >
                                                    {idx + 1}
                                                </kbd>
                                            )}
                                            <span>{opt}</span>
                                        </span>
                                        {revealed && isCorrectOpt && <Check size={18} strokeWidth={2.5} aria-hidden="true" />}
                                        {revealed && isUserPick && !isCorrectOpt && <X size={18} strokeWidth={2.5} aria-hidden="true" />}
                                    </button>
                                );
                            })}
                        </div>

                        {revealed && (
                            <button
                                ref={nextButtonRef}
                                type="button"
                                className="pa-btn"
                                onClick={handleNext}
                                style={{ ...btn('primary', { block: true }), minHeight: 48 }}
                            >
                                {currentIdx + 1 >= questions.length ? 'See Results' : 'Next Spot'}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </BottomSheet>
    );
}
