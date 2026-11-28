/**
 * UNIVERSAL DYNAMIC TABLE — GTO Wizard-Style Poker Trainer
 * ═══════════════════════════════════════════════════════════════════════════
 * A dynamic poker table matching GTO Wizard's professional trainer UI:
 * - Poker-native action buttons (FOLD / CHECK / CALL / RAISE)
 * - 5-tier move classification (Best/Correct/Inaccuracy/Wrong/Blunder)
 * - GTOW Score tracking (-100% to +100%)
 * - Frequency bars showing GTO distribution on feedback
 * - EV loss per decision in BB
 * - Session stats HUD (Score, EV Loss, Mistakes)
 * ═══════════════════════════════════════════════════════════════════════════
 */

// TRAIN-CSS-TOKENS-SHARED-5 — token adoption in UniversalDynamicTable (5496 lines, 366 hex)
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getClubArenaTheme, onClubArenaThemeChange } from '../../../lib/clubArenaTheme';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import RangeGrid from '../RangeGrid';
import {
    MOVE_CLASSIFICATIONS,
    CLASSIFICATION_CONFIG,
    classifyMove,
} from '../../../hooks/useGTOWScore';
import { busEmit } from '../../../engine/EventBus';
import ActionButton from '../../poker/ActionButton';
// TRAIN-WIRE-UDT-ACTIONBTN-1 — adoption: UDT action bar uses shared ActionButton
import { groupActions, resolveGroupedAction, getGroupedFrequency, DIFFICULTY_MODES } from '../../../utils/actionGrouper';
import { toEngineDifficulty } from '../../../engines/DifficultyEngine';
import { formatSignedScore } from '../../../engines/GTOScoreEngine';
import { explainStrategy } from '../../../engines/StrategyExplainer';
import {
    buildRangeActionPresentation,
    buildRangeGridData,
    rangeGridActions,
    rangeFrequencyPercentMultiplier,
    handNotationFromCards,
} from '../rangeGridData';
import { aggregateByHandClass, buildClassificationData } from '../../../lib/training/handClassStrategy';
import { committedFor, computeDisplayPot } from './potMath';
import { dealSeatAvatars, HERO_DEFAULT_AVATAR } from '../../../lib/tableAvatars';
import TrainingQuestionReport from '../TrainingQuestionReport';
import { isVerifiedSolverQuestion } from '../../../lib/training/solverDecisionEvidence';
import { buildRngRanges, resolveRngTarget } from '../../../lib/training/rngDecisionContract.mjs';
import { measuredActionFrequencies } from '../../../lib/training/decisionCoaching.mjs';
import { trainingSourcePresentation } from '../../../lib/training/cacheTruthContract.mjs';
import {
    CLUB_ARENA_GEOMETRY_SOURCE,
    CLUB_ARENA_SEAT_LAYOUTS,
    clubArenaSeatPortrait,
    clubArenaHeroClearPx,
    clubArenaChipPosition,
    clubArenaDealerPosition,
    resolveClubArenaTableBox,
    seatPodPx,
} from '../../../lib/training/clubArenaTableGeometry.mjs';
import PokerSoundManager from '../../poker/PokerSoundManager';
import {
    parseStakesToBlinds,
    computeClubArenaParityState,
    evaluateCustomRaiseSizing,
    computeLegalBettingBounds,
    normalizeBettingStructure,
    normalizeGameFormat,
    normalizeTrainingVariant,
    evaluateShowdownAndAllocatePots,
    CLUB_ARENA_TABLE_SKINS,
    CLUB_ARENA_CARD_BACKS,
    buildPreDecisionActionChoreography,
    evaluateAllInEquityAndInsuranceOffer,
    resolveRabbitHuntBoard,
    evaluatePreActionSelection,
    computeKillPotEscalation,
    evaluateHeroActedFence,
    shouldInterceptFreeCheckFold,
    computePracticeStackReload,
} from '../../../lib/training/clubArenaTableParity';
import {
    evaluateTrainingSpotWithHorseBrain,
    buildCustomTrainingArenaHref,
    evaluateMultiwayPostflopSpot,
    evaluateFullHandLineAndBranchComparison,
    getHorseBrainSpotCacheStats,
    clearHorseBrainSpotCache,
} from '../../../lib/training/horseBrainTrainingAdapter';
import {
    RANGE_PAINTER_5X5_CLUSTERS,
    scoreRangePainterEstimate,
    encodeCoopStudyRoom,
    computeIcmChopAndPayJump,
    evaluateHandBlockerImpact,
    evaluateMultiStreetLineConsistency,
    evaluateAdaptiveVillainCounterStrategy,
    computeSurvivingRangeFunnel,
    evaluateTiltAndDecisionPacingGuard,
} from '../../../lib/training/trainingPresets.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const soundManager = typeof window !== 'undefined'
    ? new PokerSoundManager()
    : null;

// ═══════════════════════════════════════════════════════════════════════════
// SVG ICON RENDERER — Maps string icon IDs to professional SVG elements
// ═══════════════════════════════════════════════════════════════════════════

function ClassificationSVGIcon({ icon, size = 18, color = 'currentColor' }) {
    const props = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (icon) {
        case 'star':
            return <svg {...props} strokeWidth="2.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
        case 'check':
            return <svg {...props} strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>;
        case 'alert':
            return <svg {...props} strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>;
        case 'x':
            return <svg {...props} strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>;
        case 'warning':
            return <svg {...props} strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>;
        default:
            return <span>{icon || '?'}</span>;
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// F6: BOARD TEXTURE CLASSIFIER
// ═══════════════════════════════════════════════════════════════════════════

function classifyBoardTexture(boardCards) {
    if (!boardCards || boardCards.length === 0) return null;

    // Count suits
    const suitCounts = {};
    const ranks = [];
    const rankValues = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, 't': 10, 'j': 11, 'q': 12, 'k': 13, 'a': 14 };

    boardCards.forEach(card => {
        if (!card || card.length < 2) return;
        const suit = card[1].toLowerCase();
        const rank = card[0].toLowerCase();
        suitCounts[suit] = (suitCounts[suit] || 0) + 1;
        ranks.push(rankValues[rank] || 0);
    });

    // Suit texture
    const maxSuit = Math.max(...Object.values(suitCounts || {}));
    let suitTexture = 'RAINBOW';
    if (maxSuit >= 3) suitTexture = 'MONOTONE';
    else if (maxSuit === 2) suitTexture = 'TWO-TONE';

    // Connectivity (wetness)
    ranks.sort((a, b) => a - b);
    let maxGap = 0;
    let connected = 0;
    for (let i = 1; i < ranks.length; i++) {
        const gap = ranks[i] - ranks[i - 1];
        maxGap = Math.max(maxGap, gap);
        if (gap <= 2) connected++;
    }

    // Paired
    const uniqueRanks = new Set(ranks);
    const isPaired = uniqueRanks.size < ranks.length;

    let connectTexture = 'STATIC';
    if (connected >= 2 || (ranks.length >= 3 && maxGap <= 3)) connectTexture = 'DYNAMIC';
    if (isPaired) connectTexture = 'PAIRED';

    return { suitTexture, connectTexture };
}

// ═══════════════════════════════════════════════════════════════════════════
// F8: SOUND EFFECTS ENGINE (Web Audio API — no external files needed)
// ═══════════════════════════════════════════════════════════════════════════

const SoundEngine = {
    _ctx: null,
    getCtx() {
        if (!this._ctx && typeof window !== 'undefined') {
            this._ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        return this._ctx;
    },
    play(type) {
        try {
            const ctx = this.getCtx();
            if (!ctx) return;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            gain.gain.value = 0.08;

            const now = ctx.currentTime;
            switch (type) {
                case 'deal': {
                    // Card dealing: short noise burst (shuffling sound)
                    const noise = ctx.createBufferSource();
                    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.08, ctx.sampleRate);
                    const noiseData = noiseBuffer.getChannelData(0);
                    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
                    noise.buffer = noiseBuffer;
                    const noiseGain = ctx.createGain();
                    noiseGain.gain.setValueAtTime(0.12, now);
                    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
                    noise.connect(noiseGain);
                    noiseGain.connect(ctx.destination);
                    noise.start(now);
                    return; // Early return — skip oscillator
                }
                case 'new_hand': {
                    // New hand: ascending chime
                    osc.frequency.setValueAtTime(440, now);
                    osc.frequency.setValueAtTime(660, now + 0.05);
                    gain.gain.setValueAtTime(0.04, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
                    osc.start(now); osc.stop(now + 0.15);
                    break;
                }
                case 'best':
                    osc.frequency.setValueAtTime(880, now);
                    osc.frequency.setValueAtTime(1108, now + 0.08);
                    osc.frequency.setValueAtTime(1320, now + 0.16);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
                    osc.start(now); osc.stop(now + 0.4);
                    break;
                case 'correct':
                    osc.frequency.setValueAtTime(660, now);
                    osc.frequency.setValueAtTime(880, now + 0.1);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
                    osc.start(now); osc.stop(now + 0.25);
                    break;
                case 'wrong':
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(330, now);
                    osc.frequency.setValueAtTime(220, now + 0.15);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
                    osc.start(now); osc.stop(now + 0.3);
                    break;
                case 'blunder':
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(440, now);
                    osc.frequency.linearRampToValueAtTime(110, now + 0.4);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
                    osc.start(now); osc.stop(now + 0.5);
                    break;
                case 'streak':
                    osc.frequency.setValueAtTime(523, now);
                    osc.frequency.setValueAtTime(659, now + 0.07);
                    osc.frequency.setValueAtTime(784, now + 0.14);
                    osc.frequency.setValueAtTime(1047, now + 0.21);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
                    osc.start(now); osc.stop(now + 0.5);
                    break;
                case 'level_up': {
                    // Major chord arpeggio C-E-G-C for milestone celebrations
                    osc.frequency.setValueAtTime(523, now);
                    osc.frequency.setValueAtTime(659, now + 0.1);
                    osc.frequency.setValueAtTime(784, now + 0.2);
                    osc.frequency.setValueAtTime(1047, now + 0.3);
                    gain.gain.setValueAtTime(0.12, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
                    osc.start(now); osc.stop(now + 0.7);
                    break;
                }
                case 'speed_bonus': {
                    // Quick ascending trill for speed bonus
                    osc.frequency.setValueAtTime(880, now);
                    osc.frequency.setValueAtTime(1175, now + 0.04);
                    osc.frequency.setValueAtTime(1397, now + 0.08);
                    osc.frequency.setValueAtTime(1760, now + 0.12);
                    gain.gain.setValueAtTime(0.1, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
                    osc.start(now); osc.stop(now + 0.25);
                    break;
                }
                case 'card_flip': {
                    // Quick swoosh for card reveal
                    const swoosh = ctx.createBufferSource();
                    const swooshBuf = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
                    const swooshData = swooshBuf.getChannelData(0);
                    for (let i = 0; i < swooshData.length; i++) {
                        swooshData[i] = (Math.random() * 2 - 1) * (1 - i / swooshData.length);
                    }
                    swoosh.buffer = swooshBuf;
                    const swooshGain = ctx.createGain();
                    swooshGain.gain.setValueAtTime(0.06, now);
                    swooshGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
                    swoosh.connect(swooshGain);
                    swooshGain.connect(ctx.destination);
                    swoosh.start(now);
                    return;
                }
                case 'session_complete': {
                    // Triumphant fanfare for session end
                    osc.frequency.setValueAtTime(523, now);
                    osc.frequency.setValueAtTime(659, now + 0.15);
                    osc.frequency.setValueAtTime(784, now + 0.3);
                    osc.frequency.setValueAtTime(1047, now + 0.45);
                    gain.gain.setValueAtTime(0.15, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
                    osc.start(now); osc.stop(now + 0.9);
                    break;
                }
                case 'fold': {
                    // Club Arena card-muck slide
                    const muck = ctx.createBufferSource();
                    const muckBuf = ctx.createBuffer(1, ctx.sampleRate * 0.09, ctx.sampleRate);
                    const muckData = muckBuf.getChannelData(0);
                    for (let i = 0; i < muckData.length; i++) {
                        muckData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / muckData.length, 1.6);
                    }
                    muck.buffer = muckBuf;
                    const muckGain = ctx.createGain();
                    muckGain.gain.setValueAtTime(0.07, now);
                    muckGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
                    muck.connect(muckGain);
                    muckGain.connect(ctx.destination);
                    muck.start(now);
                    return;
                }
                case 'check': {
                    // Club Arena double felt tap
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(175, now);
                    osc.frequency.setValueAtTime(155, now + 0.06);
                    gain.gain.setValueAtTime(0.09, now);
                    gain.gain.exponentialRampToValueAtTime(0.015, now + 0.05);
                    gain.gain.setValueAtTime(0.08, now + 0.06);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
                    osc.start(now); osc.stop(now + 0.12);
                    break;
                }
                case 'call': {
                    // Club Arena single ceramic chip clink
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(2480, now);
                    osc.frequency.setValueAtTime(3120, now + 0.03);
                    gain.gain.setValueAtTime(0.06, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
                    osc.start(now); osc.stop(now + 0.11);
                    break;
                }
                case 'bet':
                case 'raise': {
                    // Club Arena multi-chip stack riffle
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(2200, now);
                    osc.frequency.setValueAtTime(2760, now + 0.035);
                    osc.frequency.setValueAtTime(3320, now + 0.07);
                    gain.gain.setValueAtTime(0.07, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
                    osc.start(now); osc.stop(now + 0.16);
                    break;
                }
                case 'allin': {
                    // Club Arena heavy all-in chip shove
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(140, now);
                    osc.frequency.setValueAtTime(2640, now + 0.045);
                    osc.frequency.setValueAtTime(3520, now + 0.09);
                    gain.gain.setValueAtTime(0.11, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
                    osc.start(now); osc.stop(now + 0.22);
                    break;
                }
                default:
                    osc.frequency.setValueAtTime(440, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
                    osc.start(now); osc.stop(now + 0.15);
            }
        } catch (e) { console.warn('[App] Handled exception:', (e && e.message) || e); }
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// F1: RANGE MATRIX VIEWER — 13×13 hand grid colored by action frequency
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// BUG FIX (TRAIN-FEEDBACK-SYNC-1): defensive guard against the templated
// explanation / solver-line narrative referencing a board, hand, or position
// different from the scenario rendered on the active table.
//
// Symptom from the May 8 handoff: the table shows K8 on AT5 (CO vs BTN) but
// the feedback narrative says "On the Qc Kc 7d flop, you hold 86o from the
// CO." Root cause is upstream — the explanation is built against a stale
// scenario object, likely a pre-rendered DB row that didn't get updated in
// lockstep with the rendered question. Fixing the upstream pipeline is a
// separate ticket (#283); this helper keeps wrong narrative off the screen.
//
// Returns true when `text` is safe to render given the current scenario, or
// when no scenario fingerprint can be extracted (so abstract narratives like
// "Bet 33% is the dominant action" pass through unchanged). Returns false
// only when the text mentions a board / hand / position that demonstrably
// does not match the scenario.
// ═══════════════════════════════════════════════════════════════════════════
function explanationMatchesScenario(text, scenario) {
    if (!text || typeof text !== 'string') return true;
    if (!scenario) return true;

    // 1. BOARD CHECK — extract canonical 'Rs' card codes from scenario.board
    //    (handles both array form ['Ah','Kd','7c'] and concatenated 'AhKd7c'
    //    or space-separated 'Ah Kd 7c').
    let scenarioBoard = null;
    try {
        const b = scenario.board;
        if (b) {
            const tokens = Array.isArray(b)
                ? b.flatMap(c => String(c).match(/[2-9TJQKA][cdhs]/gi) || [])
                : String(b).match(/[2-9TJQKA][cdhs]/gi) || [];
            if (tokens.length >= 3) {
                scenarioBoard = new Set(tokens.map(c => c[0].toUpperCase() + c[1].toLowerCase()));
            }
        }
    } catch (_) { /* best-effort */ }

    // Find rank+suit tokens in the text. If 3+ are mentioned but ZERO appear
    // in the scenario board, the text is referencing a different board.
    if (scenarioBoard) {
        const mentioned = text.match(/\b[2-9TJQKA][cdhs]\b/g);
        if (mentioned && mentioned.length >= 3) {
            const mset = new Set(mentioned.map(c => c[0].toUpperCase() + c[1].toLowerCase()));
            let overlap = 0;
            for (const c of mset) if (scenarioBoard.has(c)) overlap++;
            if (mset.size >= 3 && overlap === 0) return false;
        }
    }

    // 2. HAND CHECK — only when scenario provides a hand notation.
    const scenarioHand = String(scenario.heroHand || '').toUpperCase();
    if (/^[2-9TJQKA]{2}[OS]?$/.test(scenarioHand)) {
        const handsInText = text.match(/\b[2-9TJQKA]{2}[oOsS]?\b/g) || [];
        if (handsInText.length > 0) {
            const r1 = scenarioHand[0];
            const r2 = scenarioHand[1];
            const ok = handsInText.some(h => {
                const hu = h.toUpperCase();
                // Match either ordering (e.g. AKo === KAo for the same hand).
                return (hu.startsWith(r1 + r2) || hu.startsWith(r2 + r1));
            });
            if (!ok) return false;
        }
    }

    return true;
}

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];

/**
 * Phase 33: GTO Wizard-Style Multi-Action Range Matrix.
 * Each cell colored by DOMINANT action, with mixed strategy gradient.
 * Shows the full solver strategy across all 169 starting hands.
 *
 * Colors match GTO Wizard:
 *   Check = Blue, Call = Green, Bet sizes = Red spectrum,
 *   Raise = Purple, Fold = Gray, All-in = Dark Red
 */
function rangeActionMetadata(action, actionPresentation) {
    return actionPresentation?.[String(action || '').toLowerCase()] || null;
}

function RangeMatrixViewer({ rawFrequencies, actionPresentation, show, heroHand }) {
    // Build multi-action 13x13 matrix
    const { matrix, actionLegend } = useMemo(() => {
        if (!rawFrequencies || !actionPresentation) return { matrix: [], actionLegend: [] };
        const grid = [];
        const actions = Object.keys(rawFrequencies || {}).filter(
            (action) => rangeActionMetadata(action, actionPresentation),
        );
        if (actions.length !== Object.keys(rawFrequencies || {}).length) {
            return { matrix: [], actionLegend: [] };
        }
        const fractionMultiplier = rangeFrequencyPercentMultiplier(rawFrequencies) / 100;
        const actionSet = new Set();

        for (let r = 0; r < 13; r++) {
            const row = [];
            for (let c = 0; c < 13; c++) {
                let hand;
                if (r === c) hand = RANKS[r] + RANKS[c];
                else if (r < c) hand = RANKS[r] + RANKS[c] + 's';
                else hand = RANKS[c] + RANKS[r] + 'o';

                // Find dominant action and all frequencies for this hand
                let bestAction = null;
                let bestFreq = 0;
                let totalFreq = 0;
                const handActions = {};

                for (const action of actions) {
                    const rawFrequency = Number(rawFrequencies[action]?.[hand]);
                    const freq = Number.isFinite(rawFrequency) && rawFrequency >= 0
                        ? Math.min(1, rawFrequency * fractionMultiplier)
                        : 0;
                    if (freq > 0.005) { // Skip noise
                        handActions[action] = freq;
                        totalFreq += freq;
                        actionSet.add(action);
                        if (freq > bestFreq) {
                            bestFreq = freq;
                            bestAction = action;
                        }
                    }
                }

                const isMixed = Object.keys(handActions || {}).length > 1 && bestFreq < 0.9;
                const isHeroHand = heroHand && (hand === heroHand || (heroHand.length === 2 && hand === heroHand));

                row.push({ hand, bestAction, bestFreq, handActions, isMixed, totalFreq, isHeroHand });
            }
            grid.push(row);
        }

        // Build legend from actions actually present
        const legend = [...actionSet].sort((a, b) => {
            const order = { fold: 0, check: 1, call: 2, bet: 3, raise: 4, all_in: 5 };
            const aOrd = order[rangeActionMetadata(a, actionPresentation)?.family] ?? 6;
            const bOrd = order[rangeActionMetadata(b, actionPresentation)?.family] ?? 6;
            return aOrd - bOrd;
        });

        return { matrix: grid, actionLegend: legend };
    }, [rawFrequencies, actionPresentation, heroHand]);

    if (!show || !rawFrequencies || !actionPresentation || matrix.length === 0) return null;

    return (
        <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            transition={{ duration: 0.3 }}
            style={{ padding: '8px 4px', overflowX: 'auto' }}
        >
            <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', marginBottom: 4, textAlign: 'center', fontWeight: 'bold', letterSpacing: 1 }}>
                RANGE STRATEGY - ALL HANDS
            </div>
            <div data-allow-small="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(13, 1fr)', gap: 1, maxWidth: 300, margin: '0 auto' }}>
                {matrix.flat().map((cell, i) => {
                    const bgColor = cell.bestAction
                        ? rangeActionMetadata(cell.bestAction, actionPresentation)?.color
                        : 'rgba(255,255,255,0.03)';
                    const opacity = cell.bestFreq > 0 ? Math.max(0.3, cell.bestFreq) : 0.08;
                    // Mixed strategy: show gradient between top 2 actions
                    let background = bgColor;
                    if (cell.isMixed) {
                        const sorted = Object.entries(cell.handActions || {}).sort((a, b) => b[1] - a[1]);
                        if (sorted.length >= 2) {
                            const c1 = rangeActionMetadata(sorted[0][0], actionPresentation)?.color;
                            const c2 = rangeActionMetadata(sorted[1][0], actionPresentation)?.color;
                            const pct = Math.round(sorted[0][1] * 100);
                            background = `linear-gradient(135deg, ${c1} ${pct}%, ${c2} ${pct}%)`;
                        }
                    }

                    // Build tooltip with all actions
                    const tip = cell.bestAction
                        ? `${cell.hand}: ${Object.entries(cell.handActions || {}).sort((a, b) => b[1] - a[1]).map(([a, f]) => `${rangeActionMetadata(a, actionPresentation)?.displayLabel} ${(f * 100).toFixed(0)}%`).join(', ')}`
                        : `${cell.hand}: not in range`;

                    return (
                        <div
                            key={i}
                            title={tip}
                            style={{
                                width: '100%',
                                aspectRatio: '1',
                                background: cell.isMixed ? background : bgColor,
                                opacity: cell.bestAction ? opacity : 0.08,
                                borderRadius: 2,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 5.5,
                                fontWeight: cell.isHeroHand ? 900 : 600,
                                color: cell.bestFreq > 0.3 ? '#fff' : '#888',
                                cursor: 'default',
                                boxShadow: cell.isHeroHand ? '0 0 0 1.5px #00d4ff, 0 0 6px rgba(0,212,255,0.4)' : 'none',
                                position: 'relative',
                                zIndex: cell.isHeroHand ? 1 : 0,
                            }}
                        >
                            {cell.hand.replace('10', 'T')}
                        </div>
                    );
                })}
            </div>
            {/* Action color legend */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                {actionLegend.slice(0, 6).map(action => {
                    const presentation = rangeActionMetadata(action, actionPresentation);
                    return (
                        <div key={action} style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 12, color: 'var(--sp-fg-muted)' }}>
                            <div style={{ width: 7, height: 7, borderRadius: 2, background: presentation.color }} />
                            {presentation.displayLabel}
                        </div>
                    );
                })}
            </div>
        </motion.div>
    );
}

// Short labels for range matrix legend
const ACTION_LABELS_SHORT = {
    'c': 'Check', 'x': 'Check', 'call': 'Call', 'f': 'Fold', 'allin': 'All-In',
    'b16': 'B16%', 'b20': 'B20%', 'b25': 'B25%', 'b33': 'B33%',
    'b40': 'B40%', 'b45': 'B45%', 'b50': 'B50%', 'b55': 'B55%',
    'b60': 'B60%', 'b66': 'B67%', 'b75': 'B75%', 'b80': 'B80%',
    'b100': 'Pot', 'b125': 'OB125%', 'b150': 'OB150%', 'b200': 'OB200%', 'b300': 'OB300%',
    'r50': 'R50%', 'r75': 'R75%', 'r100': 'RPot', 'r200': 'R200%', 'r300': 'R300%',
    'r': 'Raise', 'b': 'Bet',
};

/**
 * GTOW parity #20 — turn a raw solver action id into something a human can
 * read. Padded action buttons used to be labelled with the id itself, so a
 * player saw "b33" where GTO Wizard shows "Bet 33%".
 *
 * Falls back to parsing the id shape (b<N> / r<N>) so sizings the lookup table
 * doesn't enumerate still render as a percentage rather than a token.
 */
function formatSolverActionLabel(actionId) {
    const id = String(actionId || '').toLowerCase();
    if (!id) return '';
    if (ACTION_LABELS_SHORT[id]) return ACTION_LABELS_SHORT[id];
    const bet = id.match(/^b(\d+)$/);
    if (bet) return `Bet ${bet[1]}%`;
    const raise = id.match(/^r(\d+)$/);
    if (raise) return `Raise ${raise[1]}%`;
    if (id === 'check') return 'Check';
    if (id === 'fold') return 'Fold';
    if (id === 'push' || id === 'p') return 'All-In';
    return id.charAt(0).toUpperCase() + id.slice(1);
}

// ═══════════════════════════════════════════════════════════════════════════
// F11: STREAK TOAST COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

// NOTE: mount/unmount is controlled by the call site inside <AnimatePresence>
// so the exit animation can run — do not early-return null in here.
function StreakToast({ message }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: -40, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ type: 'spring', damping: 15 }}
            style={{
                position: 'fixed',
                top: 60,
                left: '50%',
                x: '-50%',
                background: 'linear-gradient(135deg, #17447a 0%, #56d8ff 50%, #17447a 100%)',
                color: '#fff',
                padding: '8px 20px',
                borderRadius: 30,
                fontSize: 14,
                fontWeight: 'bold',
                zIndex: 1000,
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                letterSpacing: 1,
                textAlign: 'center',
            }}
        >
            {message}
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// SEAT POSITIONS — 9-Max Layout (portrait orientation)
// ═══════════════════════════════════════════════════════════════════════════

// Entry 0 is ALWAYS hero and the rest run clockwise from him. Coordinates are
// the current Club Arena rings, while names remain Training's position labels.
const SEAT_NAMES = {
    9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'],
    6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
    3: ['BTN', 'SB', 'BB'],
    2: ['BTN/SB', 'BB'],
};
const SEAT_CONFIGS = Object.fromEntries(
    Object.entries(CLUB_ARENA_SEAT_LAYOUTS).map(([count, ring]) => [
        count,
        ring.map((position, index) => ({
            id: index,
            name: SEAT_NAMES[count][index],
            ...position,
        })),
    ]),
);

// Height of the strip reserved under the felt on a phone for the countdown and
// the question pill. Every pixel here comes straight off the felt, so it is
// exactly the compact 42px countdown plate plus a hairline.

// Position name mapping for display
const POSITION_NAMES = {
    'BTN': 'Button',
    'SB': 'Small-Blind',
    'BB': 'Big-Blind',
    'UTG': 'Under-the-Gun',
    'UTG+1': 'UTG+1',
    'MP': 'Middle Position',
    'MP+1': 'MP+1',
    'HJ': 'Hijack',
    'CO': 'Cutoff',
    'BTN/SB': 'Button/SB',
};

// ═══════════════════════════════════════════════════════════════════════════
// SEAT PORTRAITS — moved to src/lib/tableAvatars.js
// ═══════════════════════════════════════════════════════════════════════════
// VILLAIN_AVATAR_POOL, HERO_DEFAULT_AVATAR, hashHandKey, seededRandom and
// dealSeatAvatars used to live here as a component-local block. They are now
// shared with TrainingGameTable.jsx and LivePokerTable.jsx out of
// src/lib/tableAvatars.js (imported above) so all three felts draw seat
// portraits from the same catalogue with the same determinism/distinctness
// guarantees. scripts/avatar-library-check.js lifts the real source of that
// module, not a paraphrase of it.

// Seat portrait. Takes an avatar image URL and degrades to a monogram disc when
// the asset is missing or fails to decode, so a bad path can never leave a
// blank hole on the felt where a character should be. Module-level because it
// owns state and the seats are rendered inside a .map().
function SeatAvatar({ src, label, fontSize, tableCutout = false, bustScale = 1 }) {
    const [failed, setFailed] = React.useState(false);
    React.useEffect(() => { setFailed(false); }, [src]);
    if (!src || failed) {
        const monogram = ((label || '').trim().charAt(0) || '?').toUpperCase();
        return (
            <div style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'radial-gradient(circle at 50% 26%, #2a2a2e 0%, #141416 66%, #08080a 100%)',
                color: 'rgba(255,214,122,0.92)',
                fontSize,
                fontWeight: 900,
                letterSpacing: 0.5,
                userSelect: 'none',
            }}>
                {monogram}
            </div>
        );
    }
    return (
        <img
            src={tableCutout ? getTablePortraitSrc(src) : src}
            alt={label || 'Player'}
            onError={() => setFailed(true)}
            style={{
                width: '100%',
                height: '100%',
                objectFit: tableCutout ? 'contain' : 'cover',
                objectPosition: tableCutout ? '50% 100%' : '50% 20%',
                transform: tableCutout ? `scale(${bustScale})` : undefined,
                transformOrigin: tableCutout ? '50% 100%' : undefined,
                display: 'block',
            }}
        />
    );
}

// The live Club Arena keeps a second, transparent portrait set specifically
// for table seats. Training uses the same cutouts instead of cropping the
// full-size profile art into flat circles.
function getTablePortraitSrc(src) {
    if (!src || src.includes('/avatars/table/')) return src;
    const match = src.match(/\/avatars\/(free|vip)\/([^/.]+)/);
    return match ? `/avatars/table/${match[1]}_${match[2]}.webp` : src;
}

// Convert card notation (e.g., 'Ah' for Ace of Hearts) to image path
function getCardPath(card) {
    if (!card || card.length < 2) return '/cards/back.webp';

    const rankChar = card[0].toLowerCase();
    const suit = card[1].toLowerCase();

    // Handle tens - card notation uses 'T' but image files use '10'
    const rank = rankChar === 't' ? '10' : rankChar;

    const suitMap = {
        'h': 'hearts',
        'd': 'diamonds',
        'c': 'clubs',
        's': 'spades'
    };

    const suitName = suitMap[suit] || 'hearts';
    return `/hub/club-arena/cards/2color/${suitName}_${rank}.webp`;
}

// Club Arena 1:1 concise Villain action chip formatter — turns prose like
// "Button raises to 2.5 BB." into crisp "RAISE 2.5 BB" tokens that never
// truncate mid-word inside the seat bubble.
function formatShortClubAction(rawAction, amount) {
    const base = String(rawAction || '').trim();
    if (!base) return '';
    const rawAmt = amount !== null && amount !== undefined && String(amount).trim() !== ''
        ? String(amount).trim()
        : '';
    const amtStr = rawAmt && /^\d+(?:\.\d+)?$/.test(rawAmt) ? `${rawAmt} BB` : rawAmt;
    if (
        base.length <= 14
        && !/\.$/.test(base)
        && !/\b(button|cutoff|hijack|villain|hero|opens|raises|calls|checks|bets|shoves?|jams?|push(?:es)?|limps?)\b/i.test(base)
    ) {
        return amtStr ? `${base.toUpperCase()} ${amtStr}` : base.toUpperCase();
    }
    const sizeMatch = base.match(/(?:to|for|of)?\s*(\d+(?:\.\d+)?(?:\s*(?:bb|x|%|chips))?)\b/i);
    const matchedRaw = sizeMatch ? sizeMatch[1].replace(/\s+/g, ' ').toUpperCase() : '';
    const extractedAmt = amtStr || (matchedRaw && /^\d+(?:\.\d+)?$/.test(matchedRaw) ? `${matchedRaw} BB` : matchedRaw);
    if (/\b(?:all[\s-]?in|shoves?|jams?|push(?:es)?)\b/i.test(base)) {
        return extractedAmt ? `ALL-IN ${extractedAmt}` : 'ALL-IN';
    }
    if (/\b4[\s-]?bets?\b/i.test(base)) return extractedAmt ? `4-BET ${extractedAmt}` : '4-BET';
    if (/\b3[\s-]?bets?\b/i.test(base)) return extractedAmt ? `3-BET ${extractedAmt}` : '3-BET';
    if (/\b(?:raises?|opens?|iso)\b/i.test(base)) return extractedAmt ? `RAISE ${extractedAmt}` : 'RAISE';
    if (/\b(?:c[\s-]?bets?|bets?|donks?|leads?)\b/i.test(base)) return extractedAmt ? `BET ${extractedAmt}` : 'BET';
    if (/\b(?:calls?|flats?)\b/i.test(base)) return extractedAmt ? `CALL ${extractedAmt}` : 'CALL';
    if (/\b(?:checks?)\b/i.test(base)) return 'CHECK';
    if (/\b(?:limps?)\b/i.test(base)) return 'LIMP';
    if (/\b(?:folds?)\b/i.test(base)) return 'FOLD';
    return base.replace(/\.$/, '').slice(0, 14).toUpperCase();
}

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 5: HAND STRENGTH EVALUATOR
// ═══════════════════════════════════════════════════════════════════════════
function evaluateHandStrength(hCards, bCards) {
    if (!hCards || hCards.length < 2 || !bCards || bCards.length === 0) return null;
    // HARDENED: Validate card format (must be 2-3 chars like 'Ah', 'Td', '10s')
    const VALID_CARD = /^[AKQJT2-9][0]?[hdcs]$/i;
    const validHero = hCards.every(c => typeof c === 'string' && VALID_CARD.test(c));
    const validBoard = bCards.every(c => typeof c === 'string' && VALID_CARD.test(c));
    if (!validHero || !validBoard) return null;
    const getRank = c => (c || '').charAt(0).toUpperCase();
    const getSuit = c => (c || '').slice(-1).toLowerCase();
    const allCards = [...hCards, ...bCards];
    const suits = allCards.map(getSuit);
    const heroRanks = hCards.map(getRank);
    const boardRanks = bCards.map(getRank);
    const RANK_ORDER = 'AKQJT98765432';
    const heroHigh = Math.min(...heroRanks.map(r => RANK_ORDER.indexOf(r)));
    const suitCounts = {};
    suits.forEach(s => { suitCounts[s] = (suitCounts[s] || 0) + 1; });
    const maxSuit = Math.max(...Object.values(suitCounts || {}));
    const heroSuits = hCards.map(getSuit);
    const hasFlushDraw = maxSuit === 4 && heroSuits.some(s => suitCounts[s] >= 4);
    const hasFlush = maxSuit >= 5 && heroSuits.some(s => suitCounts[s] >= 5);
    const pairWithBoard = heroRanks.filter(r => boardRanks.includes(r));
    const hasPocketPair = heroRanks[0] === heroRanks[1];
    const isOverpair = hasPocketPair && heroHigh < Math.min(...boardRanks.map(r => RANK_ORDER.indexOf(r)));
    const isTopPair = pairWithBoard.length > 0 && RANK_ORDER.indexOf(pairWithBoard[0]) <= Math.min(...boardRanks.map(r => RANK_ORDER.indexOf(r)));
    if (hasFlush) return { label: 'Flush', color: 'var(--sp-accent-green)', tier: 'strong' };
    if (isOverpair) return { label: 'Overpair', color: 'var(--sp-accent-green)', tier: 'strong' };
    if (isTopPair) return { label: 'Top Pair', color: 'var(--sp-accent-green)', tier: 'strong' };
    if (pairWithBoard.length > 0) return { label: 'Pair', color: '#86daff', tier: 'medium' };
    if (hasFlushDraw) return { label: 'Flush Draw', color: 'var(--sp-accent-blue)', tier: 'draw' };
    if (hasPocketPair) return { label: 'Pocket Pair', color: '#86daff', tier: 'medium' };
    if (heroHigh <= 4) return { label: 'High Card', color: 'var(--sp-fg-muted)', tier: 'weak' };
    return { label: 'Air', color: 'var(--sp-accent-red)', tier: 'weak' };
}

// ═══════════════════════════════════════════════════════════════════════════
// NEXT-STREET RUNOUT CANDIDATE BUILDER — Deterministic 4-Card What-If Deck
// ═══════════════════════════════════════════════════════════════════════════
function buildCandidateRunoutCards(heroCards = [], boardCards = []) {
    const normalizeToken = (c) => {
        if (typeof c !== 'string') return null;
        const t = c.trim();
        if (!/^[2-9TJQKA][shdc]$/i.test(t)) return null;
        return `${t[0].toUpperCase()}${t[1].toLowerCase()}`;
    };
    const used = new Set(
        [...(Array.isArray(heroCards) ? heroCards : []), ...(Array.isArray(boardCards) ? boardCards : [])]
            .map(normalizeToken)
            .filter(Boolean)
            .map((c) => c.toLowerCase()),
    );
    const selected = new Set();
    const isAvailable = (card) => {
        const norm = normalizeToken(card);
        if (!norm) return false;
        const lower = norm.toLowerCase();
        return !used.has(lower) && !selected.has(lower);
    };
    const rankOrder = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
    const suitOrder = ['s', 'h', 'd', 'c'];
    const fullDeck = [];
    for (const r of rankOrder) {
        for (const s of suitOrder) {
            fullDeck.push(`${r}${s}`);
        }
    }

    const cleanBoard = (Array.isArray(boardCards) ? boardCards : []).map(normalizeToken).filter(Boolean);
    const suitFreq = { s: 0, h: 0, d: 0, c: 0 };
    for (const c of cleanBoard) {
        const s = c[1].toLowerCase();
        suitFreq[s] = (suitFreq[s] || 0) + 1;
    }
    const dominantSuit = Object.entries(suitFreq).sort((a, b) => b[1] - a[1])[0]?.[0] || 's';
    const boardRankIndices = cleanBoard
        .map((c) => rankOrder.indexOf(c[0].toUpperCase()))
        .filter((idx) => idx >= 0)
        .sort((a, b) => a - b);
    const topBoardRank = boardRankIndices.length > 0 ? rankOrder[boardRankIndices[0]] : 'Q';

    const pickFirst = (candidates) => {
        for (const cand of candidates) {
            if (isAvailable(cand)) {
                const norm = normalizeToken(cand);
                selected.add(norm.toLowerCase());
                return norm;
            }
        }
        for (const cand of fullDeck) {
            if (isAvailable(cand)) {
                selected.add(cand.toLowerCase());
                return cand;
            }
        }
        return '2c';
    };

    // 1. Flush / Draw Completer (matching the most common suit on the board)
    const flushCandidates = rankOrder.map((r) => `${r}${dominantSuit}`);
    const flushCompleter = pickFirst(flushCandidates);

    // 2. High Overcard (an Ace, King, or Queen not on board/hand)
    const boardRanksSet = new Set(cleanBoard.map((c) => c[0].toUpperCase()));
    const heroRanksSet = new Set(
        (Array.isArray(heroCards) ? heroCards : [])
            .map(normalizeToken)
            .filter(Boolean)
            .map((c) => c[0].toUpperCase()),
    );
    const overcardPool = [];
    for (const r of ['A', 'K', 'Q', 'J']) {
        if (!boardRanksSet.has(r) && !heroRanksSet.has(r)) {
            for (const s of suitOrder) {
                if (s !== dominantSuit) overcardPool.push(`${r}${s}`);
            }
            overcardPool.push(`${r}${dominantSuit}`);
        }
    }
    for (const r of ['A', 'K', 'Q', 'J', 'T']) {
        for (const s of suitOrder) overcardPool.push(`${r}${s}`);
    }
    const highOvercard = pickFirst(overcardPool);

    // 3. Board Pairer (matching the rank of the top board card with an available suit)
    const boardPairPool = [
        ...suitOrder.map((s) => `${topBoardRank}${s}`),
        ...cleanBoard.flatMap((bc) => suitOrder.map((s) => `${bc[0].toUpperCase()}${s}`)),
    ];
    const boardPairer = pickFirst(boardPairPool);

    // 4. Low Brick (a low unconnected card such as 2c, 3h, 4d, 2h)
    const brickPreferred = ['2c', '3h', '4d', '2h', '3c', '4h', '2d', '3d', '4c', '5d', '2s', '3s', '4s'];
    const lowBrick = pickFirst(brickPreferred);

    return [
        { key: 'flush_completer', label: 'Flush / Draw Completer', card: flushCompleter },
        { key: 'high_overcard', label: 'High Overcard', card: highOvercard },
        { key: 'board_pairer', label: 'Board Pairer', card: boardPairer },
        { key: 'low_brick', label: 'Low Brick', card: lowBrick },
    ];
}

// Render miniature inline card images for question text
// Parse hero position from string to seat index
// Account for different table sizes having different position mappings
function getHeroSeatIndex(heroPosition, playerCount) {
    const normalized = (heroPosition || 'BTN').toUpperCase().trim();

    // Position mappings for different table sizes
    const positionMaps = {
        9: {
            'BTN': 0, 'BUTTON': 0,
            'SB': 1, 'SMALL BLIND': 1,
            'BB': 2, 'BIG BLIND': 2,
            'UTG': 3,
            'UTG+1': 4,
            'MP': 5, 'MIDDLE': 5, 'UTG+2': 5,
            'MP+1': 6, 'LJ': 6, 'LOJACK': 6,
            'HJ': 7, 'HIJACK': 7,
            'CO': 8, 'CUTOFF': 8,
        },
        6: {
            'BTN': 0, 'BUTTON': 0,
            'SB': 1, 'SMALL BLIND': 1,
            'BB': 2, 'BIG BLIND': 2,
            'UTG': 3, 'LJ': 3, 'LOJACK': 3,
            'HJ': 4, 'HIJACK': 4, 'MP': 4, 'MIDDLE': 4,
            'CO': 5, 'CUTOFF': 5,
        },
        3: {
            'BTN': 0, 'BUTTON': 0, 'BTN/SB': 0,
            'SB': 1, 'SMALL BLIND': 1,
            'BB': 2, 'BIG BLIND': 2,
        },
        2: {
            'BTN': 0, 'BUTTON': 0, 'BTN/SB': 0,
            'SB': 0, 'SMALL BLIND': 0,
            'BB': 1, 'BIG BLIND': 1,
        }
    };

    const map = positionMaps[playerCount] || positionMaps[6];
    return map[normalized] ?? 0;
}

/**
 * Seat index for ANY position name, or null when the ring has no seat for it.
 *
 * getHeroSeatIndex's `?? 0` fallback is right for hero -- hero must sit
 * somewhere, and bottom-centre is the least-wrong somewhere -- and wrong for
 * everyone else: mapping an unknown villain onto the BTN seat is how a
 * mislabeled position ends up drawn on top of the button. Villain and
 * action-history matching need the honest answer instead.
 *
 * Why matching needs this at all: the seat filter and villainFolded compare
 * `a.position === seat.name` as raw strings, but the position maps above are
 * ALIAS tables -- on the 6-max ring, MP and HJ are the same seat 4 and the
 * ring has no seat literally named 'MP'. String matching therefore dropped
 * every MP entry on every 6-max game: the #18 derived history marks MP folded,
 * the plate never draws, and the player counts three folds in the question
 * text but sees two on the felt. Matching by RESOLVED INDEX makes the ring's
 * own alias table the single authority on which name lands on which seat.
 */
function positionSeatIndex(position, playerCount) {
    if (!position) return null;
    const normalized = String(position).toUpperCase().trim();
    const maps = {
        9: {
            'BTN': 0, 'BUTTON': 0, 'SB': 1, 'SMALL BLIND': 1, 'BB': 2, 'BIG BLIND': 2,
            'UTG': 3, 'UTG+1': 4, 'MP': 5, 'MIDDLE': 5, 'UTG+2': 5,
            'MP+1': 6, 'LJ': 6, 'LOJACK': 6, 'HJ': 7, 'HIJACK': 7, 'CO': 8, 'CUTOFF': 8,
        },
        6: {
            'BTN': 0, 'BUTTON': 0, 'SB': 1, 'SMALL BLIND': 1, 'BB': 2, 'BIG BLIND': 2,
            'UTG': 3, 'LJ': 3, 'LOJACK': 3, 'HJ': 4, 'HIJACK': 4, 'MP': 4, 'MIDDLE': 4,
            'CO': 5, 'CUTOFF': 5,
        },
        3: { 'BTN': 0, 'BUTTON': 0, 'BTN/SB': 0, 'SB': 1, 'SMALL BLIND': 1, 'BB': 2, 'BIG BLIND': 2 },
        2: { 'BTN': 0, 'BUTTON': 0, 'BTN/SB': 0, 'SB': 0, 'SMALL BLIND': 0, 'BB': 1, 'BIG BLIND': 1 },
    };
    const map = maps[playerCount] || maps[6];
    const idx = map[normalized];
    return idx === undefined ? null : idx;
}

// ═══════════════════════════════════════════════════════════════════════════
// COUNTDOWN TIMER — GTO Wizard-style time pressure ring
// ═══════════════════════════════════════════════════════════════════════════

function CountdownTimer({ seconds = 60, questionNumber, showFeedback, active = true, onTimeExpired = null, variant = 'ring', compact = false, resetKey = null }) {
    const [timeLeft, setTimeLeft] = React.useState(seconds);
    const expiredRef = React.useRef(false);
    // Urgency pulse honours the OS "reduce motion" setting -- the old CSS
    // `animation: pulse` blinked regardless of it.
    const reduceMotion = useReducedMotion();
    const radius = 18;
    const circumference = 2 * Math.PI * radius;

    // Reset the clock on every new DECISION, not every new question.
    //
    // A multi-street hand is one question that asks three times: flop, then
    // turn, then river. `questionNumber` advances once per HAND (see the
    // "questionNumber only advances once per hand" note in useGTOTrainer), so
    // keying the reset on it alone meant the turn and river decisions inherited
    // whatever the flop left behind. Measured on production: the plate ticked
    // 7..1 on the flop, expired, and then sat frozen at 0 for every later street
    // of that hand -- no clock, no time pressure, no auto-fold. `resetKey`
    // carries the street (and the question identity) so each decision starts
    // fresh. Falls back to questionNumber when the caller passes nothing.
    const decisionKey = resetKey != null ? resetKey : questionNumber;
    React.useEffect(() => {
        setTimeLeft(seconds);
        expiredRef.current = false;
    }, [decisionKey, seconds]);

    // Countdown tick — fires onTimeExpired when hitting 0
    React.useEffect(() => {
        if (!active || showFeedback || timeLeft <= 0) return;
        const timer = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timer);
                    // BUG-04 FIX: Fire callback when timer expires
                    if (onTimeExpired && !expiredRef.current) {
                        expiredRef.current = true;
                        setTimeout(() => onTimeExpired(), 0);
                    }
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [active, showFeedback, timeLeft, onTimeExpired]);

    if (!active || showFeedback) return null;

    // A clock at 0 is not a clock. Once it has run out the decision is over --
    // expiry auto-submits -- and the only thing a lingering 0 can do is claim
    // the player is on the clock for a decision that has already been graded.
    // Measured on production: after the flop's feedback closed, the felt sat
    // for fifteen seconds showing the previous decision with a dead 0 on the
    // plate while the next street loaded. Show nothing until the clock re-arms.
    if (timeLeft <= 0) return null;

    const progress = timeLeft / seconds;
    const dashOffset = circumference * (1 - progress);
    const color = timeLeft > 30 ? 'var(--sp-accent-green)' : timeLeft > 10 ? '#86daff' : 'var(--sp-accent-red)';
    // Under 5s the plate turns urgent: a framer-motion scale pulse, suppressed
    // when the OS asks for reduced motion (the static red ring below still
    // carries the urgency for those users).
    const urgent = timeLeft <= 5;
    const pulseAnim = urgent && !reduceMotion
        ? { opacity: 1, scale: [1, 1.08, 1] }
        : { opacity: 1, scale: 1 };
    const pulseTransition = urgent && !reduceMotion
        ? { duration: 0.55, repeat: Infinity, ease: 'easeInOut' }
        : { duration: 0.2 };

    // PLATE — the template's clock: a large red number in a dark rounded
    // square outside the oval at the lower left. Nothing else on the felt is
    // red, so the number reads as "you are on the clock" at a glance.
    if (variant === 'plate') {
        return (
            <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={pulseAnim}
                transition={pulseTransition}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: compact ? 42 : 62,
                    height: compact ? 42 : 62,
                    borderRadius: compact ? 10 : 14,
                    background: 'linear-gradient(180deg, rgba(24,24,28,0.96) 0%, rgba(10,10,13,0.98) 100%)',
                    border: urgent ? '1px solid rgba(239,68,68,0.55)' : '1px solid rgba(255,255,255,0.10)',
                    boxShadow: urgent
                        ? '0 8px 22px rgba(0,0,0,0.65), 0 0 18px rgba(239,68,68,0.35)'
                        : '0 8px 22px rgba(0,0,0,0.65)',
                }}
            >
                <span style={{
                    fontSize: compact ? 21 : 30,
                    fontWeight: 900,
                    lineHeight: 1,
                    color: 'var(--sp-accent-red)',
                    fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    fontVariantNumeric: 'tabular-nums',
                    textShadow: '0 0 14px rgba(239,68,68,0.55)',
                }}>
                    {timeLeft}
                </span>
            </motion.div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={pulseAnim}
            transition={pulseTransition}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
            <svg width={44} height={44} viewBox="0 0 44 44">
                {/* Background ring */}
                <circle cx="22" cy="22" r={radius} fill="none"
                    stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
                {/* Progress ring */}
                <circle cx="22" cy="22" r={radius} fill="none"
                    stroke={color} strokeWidth="3"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="round"
                    transform="rotate(-90 22 22)"
                    style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s' }}
                />
                {/* Timer text */}
                <text x="22" y="22" textAnchor="middle" dominantBaseline="central"
                    fill={color} fontSize="13" fontWeight="bold"
                    fontFamily="var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
                >
                    {timeLeft}
                </text>
            </svg>
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// DETECT ACTION TYPE — Parse option text to determine poker action type
// ═══════════════════════════════════════════════════════════════════════════

function detectActionType(text) {
    const lower = (text || '').toLowerCase().trim();
    if (/fold/i.test(lower) && !/\b(never|don'?t|avoid)\s+fold/i.test(lower)) return 'fold';
    if (/check/i.test(lower)) return 'check';
    if (/call|limp|flat|complete/i.test(lower)) return 'call';
    if (/all[- ]?in|shove|push|jam/i.test(lower)) return 'allin';
    if (/overbet|1[2-9]\d%|[2-9]\d\d%/i.test(lower)) return 'overbet';
    if (/raise|open|squeeze|iso|3[- ]?bet|4[- ]?bet|5[- ]?bet|^r\d+%?$/i.test(lower)) return 'raise';
    if (/bet\s*pot|bet\s*100%|^pot$/i.test(lower)) return 'betpot';
    if (/bet\s*(6[0-9]|7[0-9]|8[0-9]|9[0-9])%/i.test(lower)) return 'betlarge';
    if (/bet|c-?bet|donk|lead|probe|^b\d+%?$/i.test(lower)) return 'betsmall';
    return 'neutral';
}

// Club Arena colored-up casino chip denominations (src/lib/chipDenominations.ts)
// White = 1, Red = 5, Green = 25, Black = 100, Purple = 500, Yellow = 1000
function getClubArenaChipStyle(rawAmount) {
    const amt = Math.abs(Number(rawAmount) || 0);
    if (amt >= 500) {
        return {
            '--chip-face': 'radial-gradient(circle at 34% 27%, #f5f3ff 0 18%, #7c3aed 21% 45%, #ede9fe 48% 58%, #5b21b6 61% 76%, #ddd6fe 79%)',
            '--chip-rim': '#ddd6fe',
            '--chip-edge-1': '#5b21b6',
            '--chip-edge-2': '#1c1c2e',
        };
    }
    if (amt >= 100) {
        return {
            '--chip-face': 'radial-gradient(circle at 34% 27%, #fef3c7 0 18%, #1c1c2e 21% 45%, #f59e0b 48% 58%, #0a0a14 61% 76%, #fbbf24 79%)',
            '--chip-rim': '#f59e0b',
            '--chip-edge-1': '#0a0a14',
            '--chip-edge-2': '#14532d',
        };
    }
    if (amt >= 25) {
        return {
            '--chip-face': 'radial-gradient(circle at 34% 27%, #f0fdf4 0 18%, #22c55e 21% 45%, #dcfce7 48% 58%, #15803d 61% 76%, #bbf7d0 79%)',
            '--chip-rim': '#dcfce7',
            '--chip-edge-1': '#14532d',
            '--chip-edge-2': '#991b1b',
        };
    }
    if (amt >= 5) {
        return {
            '--chip-face': 'radial-gradient(circle at 34% 27%, #fff1f2 0 18%, #ef4444 21% 45%, #fee2e2 48% 58%, #b91c1c 61% 76%, #fecaca 79%)',
            '--chip-rim': '#fee2e2',
            '--chip-edge-1': '#991b1b',
            '--chip-edge-2': '#6b7280',
        };
    }
    if (amt >= 1) {
        return {
            '--chip-face': 'radial-gradient(circle at 34% 27%, #ffffff 0 18%, #f2f3f5 21% 45%, #1d4ed8 48% 58%, #cbd5e1 61% 76%, #ffffff 79%)',
            '--chip-rim': '#e2e8f0',
            '--chip-edge-1': '#1e40af',
            '--chip-edge-2': '#64748b',
        };
    }
    return {
        '--chip-face': 'radial-gradient(circle at 34% 27%, #f0f9ff 0 18%, #38bdf8 21% 45%, #e0f2fe 48% 58%, #0284c7 61% 76%, #bae6fd 79%)',
        '--chip-rim': '#bae6fd',
        '--chip-edge-1': '#0369a1',
        '--chip-edge-2': '#0c4a6e',
    };
}

// Phase 28: GTO Wizard-style color-coded action buttons with sizing differentiation
// CHECK = green passive, FOLD = muted blue-grey, CALL = teal
// BET/RAISE = red intensity gradient: small bets lighter, big bets deeper, overbet/allin darkest
const ACTION_COLORS = {
    fold: { bg: 'var(--sp-fg-faint)', border: 'var(--sp-bg-elev2)', text: 'var(--sp-fg)', accent: 'var(--sp-fg-faint)' },
    check: { bg: 'var(--sp-accent-emerald)', border: 'var(--sp-accent-emerald)', text: '#f0fdf4', accent: 'var(--sp-accent-emerald)' },
    call: { bg: 'var(--sp-accent-blue)', border: 'var(--sp-accent-blue)', text: '#eff6ff', accent: 'var(--sp-accent-blue)' },
    betsmall: { bg: 'var(--sp-accent-red)', border: 'var(--sp-accent-red)', text: 'var(--sp-fg)', accent: 'var(--sp-accent-red)' },
    betlarge: { bg: 'var(--sp-accent-red)', border: 'var(--sp-accent-red)', text: 'var(--sp-fg)', accent: 'var(--sp-accent-red)' },
    betpot: { bg: 'var(--sp-accent-red)', border: 'var(--sp-accent-red)', text: 'var(--sp-fg)', accent: 'var(--sp-accent-red)' },
    raise: { bg: 'var(--sp-accent-red)', border: 'var(--sp-accent-red)', text: 'var(--sp-fg)', accent: 'var(--sp-accent-red)' },
    overbet: { bg: 'var(--sp-accent-red)', border: 'var(--sp-accent-red)', text: 'var(--sp-accent-red)', accent: 'var(--sp-accent-red)' },
    allin: { bg: '#450a0a', border: 'var(--sp-accent-red)', text: 'var(--sp-accent-red)', accent: '#991b1c' },
    neutral: { bg: 'var(--sp-fg-faint)', border: 'var(--sp-bg-elev2)', text: 'var(--sp-fg)', accent: 'var(--sp-fg-faint)' },
};

// ═══════════════════════════════════════════════════════════════════════════
// LOADING SKELETON — Shown while question is being fetched
// ═══════════════════════════════════════════════════════════════════════════

function LoadingSkeleton() {
    // Club Arena theme lock-in: the skeleton felt matches the player's saved
    // Arena table look. Client-only (localStorage), never at module scope/SSR.
    const [arenaTheme, setArenaTheme] = useState(null);
    useEffect(() => {
        setArenaTheme(getClubArenaTheme());
        return onClubArenaThemeChange(setArenaTheme);
    }, []);
    return (
        <div style={loadingStyles.container}>
            {/* The pulse keyframes normally live in the main component's style
                block, which is NOT rendered while loading — define them here
                so the skeleton shimmer actually animates. */}
            <style dangerouslySetInnerHTML={{ __html: `@keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }` }} />
            <div style={loadingStyles.questionBar}>
                <div style={loadingStyles.pulse} />
            </div>
            <div style={loadingStyles.tableArea}>
                {/* CSS Felt Table (matches live game) */}
                <div style={{
                    position: 'relative', width: '80%', maxWidth: 500,
                    aspectRatio: '2 / 1.1', borderRadius: '50%',
                    background: 'linear-gradient(180deg, #1a1a1a 0%, #0d0d0d 100%)',
                    boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
                    overflow: 'hidden', opacity: 0.5,
                }}>
                    <div style={{
                        position: 'absolute', inset: 4, borderRadius: '50%',
                        border: '2px solid rgba(86, 216, 255, 0.2)',
                    }} />
                    <div style={{
                        position: 'absolute', inset: 8, borderRadius: '50%',
                        background: arenaTheme ? arenaTheme.feltLayers : 'radial-gradient(ellipse at 50% 40%, #1a472a 0%, #0d2a18 55%, #081a10 100%)',
                    }} />
                </div>
                <div style={loadingStyles.loadingText}>Dealing...</div>
            </div>
            <div style={loadingStyles.buttonsArea}>
                {[1, 2, 3].map(i => (
                    <div key={i} style={loadingStyles.buttonSkeleton} />
                ))}
            </div>
        </div>
    );
}

const loadingStyles = {
    container: {
        width: '100%',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'radial-gradient(circle at 50% 20%, rgba(74,151,182,0.46), transparent 34%), radial-gradient(circle at 50% 78%, rgba(20,129,159,0.28), transparent 38%), linear-gradient(135deg, #142a36, #071019 48%, #102a34)',
    },
    questionBar: {
        height: 50,
        background: 'rgba(255,255,255,0.03)',
        margin: '0',
        overflow: 'hidden',
    },
    pulse: {
        width: '100%',
        height: '100%',
        background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.05), transparent)',
        animation: 'pulse 1.5s infinite',
    },
    tableArea: {
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
    },
    tableImage: {
        opacity: 0.15,
        height: '50%',
        objectFit: 'contain',
    },
    loadingText: {
        position: 'absolute',
        color: 'var(--sp-accent-cyan)',
        fontSize: 16,
        fontWeight: 700,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        letterSpacing: 1,
    },
    buttonsArea: {
        display: 'flex',
        gap: 0,
        padding: 0,
    },
    buttonSkeleton: {
        flex: 1,
        height: 56,
        background: 'rgba(255,255,255,0.03)',
        borderTop: '1px solid rgba(255,255,255,0.06)',
    },
};

// ═══════════════════════════════════════════════════════════════════════════
// FREQUENCY BAR COMPONENT — Shows GTO frequency under each action button
// ═══════════════════════════════════════════════════════════════════════════

function FrequencyBar({ frequency, color, show }) {
    if (!show) return null;
    return (
        <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            style={{
                height: 6,
                borderRadius: 3,
                background: 'rgba(255,255,255,0.08)',
                marginTop: 4,
                overflow: 'hidden',
                transformOrigin: 'left',
            }}
        >
            <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${frequency}%` }}
                transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
                style={{
                    height: '100%',
                    background: color,
                    borderRadius: 3,
                }}
            />
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASSIFICATION FLASH BANNER — GTO Wizard-style instant feedback overlay
// ═══════════════════════════════════════════════════════════════════════════

// NOTE: rendered conditionally by the call site inside <AnimatePresence> —
// the show/null decision lives there so the exit animation can run.
// GTOW reports EV loss in TWO units: big blinds AND percent of pot, so that
// losses are comparable across pot sizes. We computed the pot percentage in
// the engine (evLossPctPot) and then displayed neither it nor anything else
// derived from it. `pot` is threaded in so the banner can show both.
function ClassificationFlashBanner({ classification, evLoss, evLossMeasured = false, pot = 0, reduceMotion = false }) {
    const config = CLASSIFICATION_CONFIG[classification];
    if (!config) return null;
    const hasMeasuredEV = evLossMeasured === true && Number.isFinite(evLoss);

    const isBestOrCorrect = classification === 'best' || classification === 'correct';
    const verdict = isBestOrCorrect ? 'Correct' : 'Incorrect';
    const verdictColor = isBestOrCorrect ? '#53f2a0' : '#ff6670';
    const verdictBorder = isBestOrCorrect ? 'rgba(83,242,160,.78)' : 'rgba(255,102,112,.82)';
    const verdictGlow = isBestOrCorrect ? 'rgba(28,222,128,.28)' : 'rgba(255,55,75,.30)';

    return (
        <motion.div
            key={classification}
            role="status"
            aria-live="assertive"
            aria-atomic="true"
            initial={reduceMotion ? false : { opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -12 }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 330, damping: 24 }}
            style={{
                width: '100%',
                minHeight: 76,
                padding: '10px clamp(12px, 3vw, 28px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: '8px clamp(12px, 3vw, 24px)',
                background: `
                    linear-gradient(180deg, rgba(255,255,255,.12) 0, rgba(255,255,255,0) 18%),
                    linear-gradient(115deg, rgba(3,8,16,.98), ${config.bgColor || 'rgba(10,20,30,.96)'} 55%, rgba(2,5,11,.98))`,
                borderTop: `2px solid ${verdictBorder}`,
                borderBottom: `2px solid ${verdictBorder}`,
                boxShadow: `inset 0 1px rgba(255,255,255,.2), inset 0 -8px 22px rgba(0,0,0,.45), 0 0 26px ${verdictGlow}`,
                zIndex: 100,
            }}
        >
            <div style={{
                width: 42,
                height: 42,
                display: 'grid',
                placeItems: 'center',
                background: 'linear-gradient(145deg, rgba(255,255,255,.18), rgba(0,0,0,.35))',
                border: `2px solid ${verdictBorder}`,
                boxShadow: `inset 0 1px rgba(255,255,255,.3), 0 0 18px ${verdictGlow}`,
            }}>
                <ClassificationSVGIcon icon={config.icon} size={25} color={verdictColor} />
            </div>
            <div style={{ minWidth: 170, textAlign: 'center' }}>
                <div style={{
                    fontSize: 'clamp(22px, 4vw, 34px)',
                    lineHeight: 1,
                    fontWeight: 950,
                    color: verdictColor,
                    letterSpacing: 3,
                    textTransform: 'uppercase',
                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                    textShadow: `0 2px 0 rgba(0,0,0,.85), 0 0 18px ${verdictGlow}`,
                }}>
                    {verdict}
                </div>
                <div style={{
                    marginTop: 4,
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#dcebf3',
                    letterSpacing: 1.5,
                    textTransform: 'uppercase',
                }}>
                    {config.label} · Review Your Decision Below
                </div>
            </div>
            <div style={{
                padding: '6px 12px',
                background: 'linear-gradient(180deg, rgba(255,255,255,.1), rgba(0,0,0,.3))',
                border: `1px solid ${verdictBorder}`,
                color: isBestOrCorrect ? verdictColor : '#ffb4ba',
                fontSize: 12,
                fontWeight: 850,
                letterSpacing: .6,
                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                boxShadow: 'inset 0 1px rgba(255,255,255,.14)',
            }}>
                {!hasMeasuredEV
                    ? 'EV NOT MEASURED'
                    : evLoss > 0
                    ? `EV COST −${evLoss.toFixed(2)} BB${pot > 0 ? ` · ${((evLoss / pot) * 100).toFixed(1)}% POT` : ''}`
                    : 'NO MEASURED EV LOSS'}
            </div>
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// EV LOSS TICKER — Running session EV loss counter
// ═══════════════════════════════════════════════════════════════════════════

function EVLossTicker({ totalEVLoss, measuredEVDecisions = 0, show }) {
    if (!show) return null;

    const hasMeasuredEV = measuredEVDecisions > 0 && Number.isFinite(totalEVLoss);
    const evColor = !hasMeasuredEV
        ? 'var(--sp-fg-muted)'
        : totalEVLoss <= 0
        ? 'var(--sp-accent-green)'
        : totalEVLoss < 5
        ? 'var(--sp-accent-amber)'
        : 'var(--sp-accent-red)';

    return (
        <motion.div
            key={`${measuredEVDecisions}:${totalEVLoss}`}
            initial={{ scale: 1.1 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            style={{
                position: 'absolute',
                top: 4,
                right: 4,
                fontSize: 12,
                fontWeight: 700,
                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                color: evColor,
                background: 'rgba(0,0,0,0.6)',
                padding: '2px 6px',
                borderRadius: 4,
                border: `1px solid ${evColor}33`,
                zIndex: 50,
                letterSpacing: 0.5,
            }}
        >
            {hasMeasuredEV ? `EV: -${totalEVLoss.toFixed(2)} BB` : 'EV: - UNMEASURED'}
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// INFO PANEL SHELL — dockable / pop-out chrome (GTOW parity #37)
// ═══════════════════════════════════════════════════════════════════════════
// The Range and Strategy panels open UNDER the action bar, which pushes the
// felt up and, on a laptop, off the top of the window. So studying the range
// meant losing sight of the hand the range is about — the exact thing the
// panel exists to help you reason over. GTO Wizard solves this by letting the
// info panel detach into a floating window that hovers beside the table while
// you keep acting.
//
// This shell is the whole mechanism: it renders its children either inline
// (the previous behaviour, unchanged) or inside a draggable fixed-position
// card. Both branches keep the same `key`, so AnimatePresence sees one element
// changing shape rather than one unmounting and another mounting, and the
// panel's own scroll position and internal state survive the toggle.
//
// Deliberately NOT a real browser window (window.open). A popup would be
// blocked by default on most browsers, would lose every style in this file,
// could not read React state without a portal bridge, and would be
// unreachable on mobile. A dragged in-page card gives the same "keep it
// beside the table" affordance with none of that.
function InfoPanelShell({
    panelKey,
    title,
    poppedOut,
    canPop,
    onTogglePop,
    padding = '8px 12px',
    children,
}) {
    // The pop / dock control. Rendered in both branches so the panel can always
    // be put back where it came from.
    const chrome = (
        <button
            type="button"
            onClick={onTogglePop}
            aria-pressed={poppedOut}
            aria-label={poppedOut ? `Dock ${title} panel` : `Pop out ${title} panel`}
            title={poppedOut
                ? 'Dock this panel back under the table'
                : 'Pop this panel out into a floating window you can drag beside the table'}
            style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 4,
                color: 'var(--sp-fg-dim)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: 1,
                padding: '2px 6px',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                flexShrink: 0,
            }}
        >
            {poppedOut ? 'Dock' : 'Pop out'}
        </button>
    );

    if (poppedOut) {
        return (
            <motion.div
                key={panelKey}
                drag
                dragMomentum={false}
                // Keep the card inside the window no matter how far it is
                // thrown. Without this a panel dragged off-screen is
                // unrecoverable without re-docking blind.
                dragConstraints={{ left: -600, right: 600, top: -300, bottom: 400 }}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                style={{
                    position: 'fixed',
                    top: 72,
                    right: 16,
                    zIndex: 4000,
                    width: 320,
                    maxWidth: 'calc(100vw - 32px)',
                    maxHeight: 'calc(100dvh - 120px)',
                    display: 'flex',
                    flexDirection: 'column',
                    background: 'rgba(10,12,16,0.97)',
                    border: '1px solid rgba(0,212,255,0.28)',
                    borderRadius: 10,
                    boxShadow: '0 18px 48px rgba(0,0,0,0.6)',
                    backdropFilter: 'blur(6px)',
                }}
            >
                {/* Title bar doubles as the drag handle. cursor: move is the
                    only affordance telling a player it can be moved at all. */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderBottom: '1px solid rgba(255,255,255,0.08)',
                        cursor: 'move',
                        flexShrink: 0,
                    }}
                >
                    <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--sp-accent-cyan)' }}>
                        {title}
                    </span>
                    {chrome}
                </div>
                <div style={{ padding, overflowY: 'auto', flex: 1, minHeight: 0 }}>
                    {children}
                </div>
            </motion.div>
        );
    }

    return (
        <motion.div
            key={panelKey}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{ padding, background: 'rgba(0,0,0,0.4)', borderTop: '1px solid rgba(255,255,255,0.06)' }}
        >
            {/* The pop-out control is hidden where it would be a trap: on a
                375px screen a floating card covers the felt it is meant to sit
                beside, so the inline panel is the only sensible layout and
                offering to detach it would make the page worse. */}
            {canPop && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
                    {chrome}
                </div>
            )}
            {children}
        </motion.div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

function UniversalDynamicTable({
    gameId = '',
    presetOnly: presetOnlyProp = false,
    question,
    questionNumber,
    totalQuestions,
    onAnswer,
    showFeedback,
    feedbackResult,
    explanation,
    structuredExplanation = null,
    gameType = 'cash', // 'cash', 'mtt', 'sng', 'spins'
    gameTitle = '',    // Title of the training game
    trainingSessionId = null,
    streak = 0,        // Current streak count (only show if >= 2)
    // GTOW scoring props
    moveClassification = null,     // 'best', 'correct', 'inaccuracy', 'wrong', 'blunder'
    evLoss = null,                 // Measured EV loss in BB, or null when unavailable
    evLossMeasured = false,        // True only for sealed per-action EV evidence
    gtoFrequencies = null,         // { a: 60, b: 25, c: 10, d: 5 }
    gtowScore = 100,               // Current session GTOW score
    totalSessionEVLoss = null,     // Cumulative measured EV loss, or null
    measuredEVDecisions = 0,       // Number of decisions with sealed EV evidence
    sessionMistakes = 0,           // Mistake count this session
    // Phase 37: Enhanced session metrics
    classificationCounts = null,   // { best, correct, inaccuracy, wrong, blunder }
    gtowCurrentStreak = 0,         // Current correct/incorrect streak
    bestGTOWStreak = 0,            // Best correct streak this session
    lastClassification = null,     // Last move classification
    gtowAccuracy = 100,            // Session accuracy percentage
    // Phase 38: Position & street accuracy
    positionAccuracy = null,       // { 'BTN': { total, correct, accuracy }, ... }
    streetAccuracy = null,         // { 'flop': { total, correct, accuracy }, ... }
    weakestPosition = null,        // Position string with lowest accuracy
    // Phase 49: Live leak detection
    mistakePatterns = null,        // [{ type, severity, count, pct, tip, icon }]
    // UI-2: Manual advance callback
    onNextHand = null,             // Called when user clicks "Next Hand"
    // Multi-street props
    isMultiStreetActive = false,    // Whether we're mid-hand across streets
    currentStreet = 'flop',         // Current street: 'flop', 'turn', 'river'
    dealingNextStreet = false,      // Waiting on /api/training/next-street
    handSummary = null,             // End-of-hand summary from MultiStreetHandManager
    // Quit/Back
    onExit = null,                  // Called when user clicks Quit
    // Enhancement: Adaptive difficulty
    difficultyLevel = 0,            // 0-10 difficulty level for display
    // Player identity
    heroName = null,                 // Player's display name or poker alias
    heroAvatarUrl = null,            // Player's chosen avatar image URL (wins over the cached one)
    // Settings config — gear button relocated to scenario area
    onConfigClick = null,
    onTableConfigChange = null,
    trainerConfig = null,
    // Phase 261-280: Deep coaching callbacks
    getTeachingPrinciple = null,
    getPositionReminder = null,
    getTextureStrategyGuide = null,
    getSPRStrategyGuide = null,
    getVillainRangeNarration = null,
    getMultiStreetPlanningGuide = null,
    getFrequencyCorrectionPrompt = null,
    getTiltRecoveryAdvice = null,
    classifyHandStrength = null,
    estimateEquityVsRange = null,
    getActionEVComparison = null,
    getSolverLineComparison = null,
    generateHints = null,
    getRunoutImpactPreview = null,
    // Phase 291-300 coaching callbacks
    getRangeConstructionDrill = null,
    getHandReadingDrill = null,
    getExploitativeAdjustments = null,
    getVarianceSimulator = null,
    getOptimalLineNarration = null,
    // Phase 351+: Pre-decision hints
    getPreDecisionPreview = null,
    getKeyConceptReminders = null,
    isFocused = true,
}) {
    const [selectedAnswer, setSelectedAnswer] = React.useState(null);
    /* The player's saved Club Arena theme, for the villain card backs below
       (Dan 2026-08-30: table, background, buttons, cards locked in
       everywhere). LoadingSkeleton holds its own copy for the felt it paints
       while this component mounts; this one is for the live table.
       Client-only, never at module scope or SSR. */
    const [arenaTheme, setArenaTheme] = React.useState(null);
    React.useEffect(() => {
        setArenaTheme(getClubArenaTheme());
        return onClubArenaThemeChange(setArenaTheme);
    }, []);
    // Synchronous double-grade latch. `selectedAnswer` alone cannot guard the
    // submit path: state reads are per-render, and the timer's expiry callback
    // fires out of setTimeout(0) with the PREVIOUS render's nulls -- so an
    // answer clicked in the same tick the clock hit 0 was graded twice (the
    // old double-answer window). A ref is read at call time, not render time.
    const answerSubmittedRef = React.useRef(false);
    // Which auto-action the expired clock took ('fold' | 'check'), or 'none'
    // when the option list offered neither. Drives the TIME banner so a
    // timeout is never graded silently as if the player chose the action.
    const [timeExpired, setTimeExpired] = React.useState(null);
    const [streakToast, setStreakToast] = React.useState(null);
    const [showWhyDrawer, setShowWhyDrawer] = React.useState(false);
    const [showRangeGrid, setShowRangeGrid] = React.useState(false);

    // Phase 53: Auto-open Why? drawer for blunders (most educational)
    React.useEffect(() => {
        if (showFeedback && moveClassification === 'blunder') {
            setShowWhyDrawer(true);
        } else if (!showFeedback) {
            setShowWhyDrawer(false);
            setShowRangeGrid(false);
        }
    }, [showFeedback, moveClassification]);
    const [streakCelebration, setStreakCelebration] = React.useState(null);
    const [speedBonusToast, setSpeedBonusToast] = React.useState(null);
    const answerStartTime = useRef(Date.now());
    const prevStreakRef = useRef(streak);

    // ═══ MULTI-STREET TRACKING STATE ═══
    // Track previous board cards to detect new cards dealt on street transitions
    const prevBoardCardsRef = useRef([]);
    const [newStreetCardIndex, setNewStreetCardIndex] = React.useState(-1);
    const [streetHistory, setStreetHistory] = React.useState([]);
    const prevStreetRef = useRef(currentStreet);
    const [showHandSummary, setShowHandSummary] = React.useState(false);

    // Auto-read player's poker alias from Supabase session
    const playerName = React.useMemo(() => {
        if (heroName) return heroName;
        try {
            if (typeof window === 'undefined') return null;
            // Primary key: smarter-poker-auth (custom key used by the platform)
            const authKeys = ['smarter-poker-auth', 'smarter-poker-auth-hardened'];
            for (const key of authKeys) {
                const raw = localStorage.getItem(key);
                if (!raw) continue;
                const data = JSON.parse(raw);
                const meta = data?.user?.user_metadata || data?.user_metadata;
                if (meta?.poker_alias) return meta.poker_alias;
                if (meta?.full_name) return meta.full_name;
                if (meta?.name) return meta.name;
            }
            // Fallback: standard Supabase key pattern
            const keys = Object.keys(localStorage || {});
            const sbKey = keys.find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
            if (sbKey) {
                const session = JSON.parse(localStorage.getItem(sbKey));
                const meta = session?.user?.user_metadata;
                return meta?.poker_alias || meta?.full_name || meta?.name || null;
            }
        } catch { /* silent fallback */ }
        return null;
    }, [heroName]);

    // HERO'S OWN FACE. The account's chosen avatar wins; the header caches it
    // under the same localStorage key AvatarContext seeds itself from, so the
    // felt and the top bar agree on the very first frame with no round-trip.
    // Falls back to the template's fox. Villains never draw this portrait --
    // dealSeatAvatars filters it out of their pool.
    const heroAvatar = useMemo(() => {
        if (heroAvatarUrl) return heroAvatarUrl;
        try {
            if (typeof window === 'undefined') return HERO_DEFAULT_AVATAR;
            const raw = localStorage.getItem('sp-cached-header-user');
            if (raw) {
                const data = JSON.parse(raw);
                const fresh = !data?._ts || (Date.now() - data._ts) <= 24 * 60 * 60 * 1000;
                if (fresh && data?.avatar) return data.avatar;
            }
        } catch { /* silent fallback */ }
        return HERO_DEFAULT_AVATAR;
    }, [heroAvatarUrl]);

    // Phase 3: RNG Mode state
    const [rngMode, setRngMode] = React.useState(false);
    const [rngRoll, setRngRoll] = React.useState(null);
    // GTOW parity #38 — the reference product's randomiser is not just a number
    // on screen: it has a High/Low mode that decides which END of the 1-100
    // range the FIRST action occupies, and it colours itself to say which mode
    // is live (blue = Low, yellow = High). Without the mode the dice is a
    // single fixed mapping, which is exactly what a randomiser must not be —
    // a player who learns "low numbers mean check" has learned the tool, not
    // the strategy. 'low' keeps the historical mapping so nothing shifts under
    // anyone mid-session.
    const [rngHighLow, setRngHighLow] = React.useState('low');

    // Phase 3: Retry Hand state
    const lastQuestionRef = useRef(null);
    const [retryActive, setRetryActive] = React.useState(false);

    // BUG FIX (TRAIN-FEEDBACK-SNAPSHOT-1): Render feedback against the question
    // that was actually answered, not the live `question` prop. Without this,
    // when the parent (Director.tsx / GameSession.tsx) eagerly preloads the
    // NEXT question while feedback is still on screen, the feedback render
    // path can pick up the new scenario and the narrative desyncs from the
    // hand the user actually played (issue #283 root cause).
    //
    // lastQuestionRef already snapshots `question` while !showFeedback, so by
    // the time showFeedback flips true the ref holds the question being
    // viewed. Read through this getter at feedback-render sites; falls back
    // to the live prop when the ref is empty (initial render edge case).
    const getFeedbackQuestion = () => {
        // Server-authoritative grading replaces the live blind DTO with the
        // revealed question immediately before feedback opens. Prefer that
        // reveal; if an eager parent has already moved on to another blind DTO,
        // retain the answered snapshot instead.
        if (showFeedback && question?.correctAnswer) return question;
        if (showFeedback && lastQuestionRef.current) return lastQuestionRef.current;
        return question;
    };

    const [feedbackCollapsed, setFeedbackCollapsed] = React.useState(false);
    // Deep analysis starts CLOSED every hand: play first, study on request.
    const [deepAnalysisOpen, setDeepAnalysisOpen] = React.useState(false);

    // ═══ MOBILE RESPONSIVE DETECTION ═══
    const [isMobile, setIsMobile] = React.useState(false);
    const [viewportWidth, setViewportWidth] = React.useState(1024);
    // GTOW parity #48. `isMobile` breaks at 768px, which is the TABLET break —
    // it is the right threshold for shrinking card and avatar furniture and the
    // wrong one for the top bar, which only actually runs out of room near
    // 480px. Measured on production at 375px: the right-hand cluster was 299px
    // wide starting at x=147, so it ran 71px past the viewport (hero avatar and
    // the SIMPLE/FULL toggle were both off screen) and the absolutely-centred
    // title landed on top of the RNG and TRAIN chips. `isNarrow` is the phone
    // break, measured against that failure rather than guessed.
    const [isNarrow, setIsNarrow] = React.useState(false);
    // ═══ PHASE 16: VIEWPORT SCALE-LOCK — continuous scaling, never repositioning ═══
    const DESIGN_WIDTH = 420; // fixed design canvas width
    const [scaleFactor, setScaleFactor] = React.useState(1);
    useEffect(() => {
        const check = () => {
            const vw = window.innerWidth;
            setViewportWidth(vw);
            setIsMobile(vw < 768);
            setIsNarrow(vw < 480);
            // Scale factor: ratio of viewport to design width, capped at 1.0 (never upscale)
            setScaleFactor(Math.min(vw / DESIGN_WIDTH, 1));
        };
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);

    // Mobile-responsive style overrides (applied inline at render time)
    const m = useMemo(() => ({
        avatar: isMobile ? { width: 32, height: 32, fontSize: 12, border: '1.5px solid #4a4a55' } : {},
        badge: isMobile ? { padding: '2px 5px', fontSize: 12 } : {},
        card: isMobile ? { width: 36, height: 52, borderRadius: 3 } : {},
        boardCard: isMobile ? { width: 34, height: 48, borderRadius: 3 } : {},
        pot: isMobile ? { fontSize: 13 } : {},
        actionButton: isMobile ? { padding: '8px 4px', minHeight: 46, fontSize: 12 } : {},
        questionPanel: isMobile ? { margin: '6px 8px 5px', padding: '8px 12px' } : {},
        villainCard: isMobile ? { width: 16, height: 22 } : {},
        boardCards: isMobile ? { gap: 3 } : {},
        seat: isMobile ? { gap: 2 } : {},
    }), [isMobile]);

    // ═══ FELT-FIT SCALE ═══════════════════════════════════════════════════
    // Seat coordinates are percentages of the felt, but seat FURNITURE (avatar,
    // nameplate, hole cards, chips) was sized in fixed pixels. On a short
    // viewport the felt shrinks and the furniture does not, so hero's cards
    // spilled past the bottom of the felt onto the stats strip and the villain
    // bubble climbed over the HUD header -- tableArea is `overflow: visible`, so
    // nothing clipped it, it just sat on top of other chrome. Measuring the felt
    // and scaling every piece of furniture by the same factor makes the felt
    // reserve room for its own furniture at every table size.
    // The felt's own full-size content box: styles.basicTable is maxWidth 440,
    // box-sizing border-box, a 2.5px gold border each side and a 1 / 1.45
    // aspect ratio -- so 440 - 5 wide and 440 * 1.45 - 5 tall.
    const FELT_DESIGN_W = 435;
    const FELT_DESIGN_H = 633;
    const tableRef = useRef(null);
    const [feltBox, setFeltBox] = React.useState({ w: FELT_DESIGN_W, h: FELT_DESIGN_H });
    // The table AREA's content box (the felt's parent). Measured separately
    // because the responsive aspect below must be a function of the space the
    // oval is GIVEN, never of the box the oval already took -- deriving the
    // aspect from feltBox would feed the observer its own output.
    const [areaBox, setAreaBox] = React.useState({ w: 0, h: 0 });
    useEffect(() => {
        const el = tableRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const area = el.parentElement;
        const ro = new ResizeObserver((entries) => {
            for (const e of entries) {
                const r = e.contentRect;
                if (r.width <= 0 || r.height <= 0) continue;
                if (e.target === el) setFeltBox({ w: r.width, h: r.height });
                else setAreaBox({ w: r.width, h: r.height });
            }
        });
        ro.observe(el);
        if (area) ro.observe(area);
        return () => ro.disconnect();
    }, []);

    // 1.0 at full size, never upscaled, floored so text stays legible.
    // BOTH axes matter: when the viewport is short, maxHeight wins over the
    // aspect ratio and the oval squashes vertically while keeping its width.
    // Scaling off the width alone would leave the furniture too tall for the
    // felt it now has to live on -- which is exactly how hero's cards used to
    // end up over the stats strip on a laptop.
    const feltScale = useMemo(() => {
        const byW = feltBox.w / FELT_DESIGN_W;
        const byH = feltBox.h / FELT_DESIGN_H;
        return Math.max(0.58, Math.min(1, byW, byH));
    }, [feltBox.w, feltBox.h]);
    // ui(px) -> px scaled to the measured felt. Use for EVERY fixed dimension
    // drawn inside styles.basicTable.
    const ui = useCallback((n) => Math.round(n * feltScale), [feltScale]);

    // Honour the OS "reduce motion" setting: no deal-in, no travel, no pulse.
    const reduceMotion = useReducedMotion();

    // Phase 16's scaledTableHeight memo lived here for months with exactly one
    // reference -- its own declaration. The scale container it was computed for
    // was rebuilt to size itself, and the memo silently became a per-render
    // computation feeding nothing. Removed rather than kept "just in case": a
    // value nothing reads cannot be needed, and its dependency on scaleFactor
    // made it look load-bearing to anyone auditing what scaleFactor drives.

    // Phase 3: Floating EV popup
    const [evPopup, setEvPopup] = React.useState(null);

    // F4: In-Trainer Mode Switching Bar
    const [activeMode, setActiveMode] = React.useState('trainer');
    // GTOW parity #37 — the Range / Strategy panel can be detached from under
    // the action bar and floated beside the table, so studying a range no
    // longer costs you sight of the hand. One flag for both panels: they share
    // the same slot, only one is ever open, and a player who wants the panel
    // floating wants it floating for whichever tab they switch to.
    const [panelPoppedOut, setPanelPoppedOut] = React.useState(false);
    const togglePanelPopOut = useCallback(() => setPanelPoppedOut(v => !v), []);

    // Club Arena 4-Color Deck, Felt Theme & BB/Chips Display Mode (persisted in localStorage)
    const [fourColorDeck, setFourColorDeck] = React.useState(() => {
        try {
            if (typeof window === 'undefined') return true;
            const rawPrefs = localStorage.getItem('sp_club_arena_theme_prefs');
            if (rawPrefs) {
                const parsed = JSON.parse(rawPrefs);
                if (typeof parsed?.fourColorDeck === 'boolean') return parsed.fourColorDeck;
            }
            const savedFour = localStorage.getItem('sp_training_four_color');
            if (savedFour === 'false') return false;
            return true;
        } catch {
            return true;
        }
    });
    const [feltTheme, setFeltTheme] = React.useState(() => {
        try {
            if (typeof window === 'undefined') return 'emerald';
            const rawPrefs = localStorage.getItem('sp_club_arena_theme_prefs');
            if (rawPrefs) {
                const parsed = JSON.parse(rawPrefs);
                if (parsed?.feltTheme && ['emerald', 'obsidian', 'sapphire', 'crimson'].includes(parsed.feltTheme)) {
                    return parsed.feltTheme;
                }
            }
            const savedFelt = localStorage.getItem('sp_training_felt_theme');
            if (savedFelt && ['emerald', 'obsidian', 'sapphire', 'crimson'].includes(savedFelt)) {
                return savedFelt;
            }
            return 'emerald';
        } catch {
            return 'emerald';
        }
    });
    const [displayMode, setDisplayMode] = React.useState('bb'); // 'bb' | 'chips' (honors hand stakes or 100/BB)
    const [sliderSizingBb, setSliderSizingBb] = React.useState(null);
    const [chosenRaiseInfo, setChosenRaiseInfo] = React.useState(null);
    const [heroActionFlight, setHeroActionFlight] = React.useState(null);
    const displayInChips = displayMode === 'chips';
    const activeStakesInfo = useMemo(
        () => parseStakesToBlinds(question?.scenario?.stakes || trainerConfig?.stakes),
        [question?.scenario?.stakes, trainerConfig?.stakes]
    );
    useEffect(() => {
        try {
            if (typeof window === 'undefined') return;
            const rawPrefs = localStorage.getItem('sp_club_arena_theme_prefs');
            if (rawPrefs) {
                const parsed = JSON.parse(rawPrefs);
                if (typeof parsed?.fourColorDeck === 'boolean') setFourColorDeck(parsed.fourColorDeck);
                if (parsed?.feltTheme && ['emerald', 'obsidian', 'sapphire', 'crimson'].includes(parsed.feltTheme)) {
                    setFeltTheme(parsed.feltTheme);
                }
            }
            const savedUnit = localStorage.getItem('ca_training_display_unit');
            const savedDisp = localStorage.getItem('sp_training_display_mode');
            if (savedUnit === 'CHIPS' || savedUnit === 'chips') {
                setDisplayMode('chips');
            } else if (savedUnit === 'BB' || savedUnit === 'bb') {
                setDisplayMode('bb');
            } else if (savedDisp === 'bb' || savedDisp === 'chips') {
                setDisplayMode(savedDisp);
            }
        } catch { /* non-blocking storage read */ }
    }, []);
    useEffect(() => {
        try {
            if (typeof window === 'undefined') return;
            localStorage.setItem('sp_club_arena_theme_prefs', JSON.stringify({ fourColorDeck, feltTheme }));
            localStorage.setItem('sp_training_four_color', String(fourColorDeck));
            localStorage.setItem('sp_training_felt_theme', feltTheme);
        } catch { /* non-blocking storage write */ }
    }, [fourColorDeck, feltTheme]);
    const toggleFourColorDeck = useCallback(() => {
        setFourColorDeck(prev => !prev);
    }, []);
    const cycleFeltTheme = useCallback(() => {
        const order = ['emerald', 'obsidian', 'sapphire', 'crimson'];
        setFeltTheme(prev => order[(order.indexOf(prev) + 1) % order.length] || 'emerald');
    }, []);
    const toggleDisplayMode = useCallback(() => {
        setDisplayMode(prev => {
            const next = prev === 'bb' ? 'chips' : 'bb';
            try {
                localStorage.setItem('sp_training_display_mode', next);
                localStorage.setItem('ca_training_display_unit', next === 'chips' ? 'CHIPS' : 'BB');
            } catch {}
            return next;
        });
    }, []);
    const handleToggleDisplayUnit = useCallback(() => {
        toggleDisplayMode();
    }, [toggleDisplayMode]);
    const formatTableAmount = useCallback((bbAmount, { unit = true } = {}) => {
        const num = Number(bbAmount);
        if (!Number.isFinite(num)) return unit ? '0 BB' : '0';
        if (displayMode === 'chips') {
            const rawChips = num * activeStakesInfo.chipMultiplier;
            if (activeStakesInfo.hasExplicitStakes) {
                const rounded = Math.round((rawChips + Number.EPSILON) * 100) / 100;
                const chipStr = Number.isInteger(rounded)
                    ? String(rounded)
                    : rounded.toFixed(2).replace(/\.?0+$/, '');
                return unit ? `${chipStr} CHIPS` : chipStr;
            }
            const chips = Math.round(rawChips);
            return unit ? `${chips.toLocaleString()} CHIPS` : chips.toLocaleString();
        }
        const formatted = Number.isInteger(num) ? String(num) : num.toFixed(1).replace(/\.0$/, '');
        return unit ? `${formatted} BB` : formatted;
    }, [displayMode, activeStakesInfo]);

    // H2: Memoize mode bar tabs to prevent re-creates on every render
    const MODE_TABS = useMemo(() => [
        { id: 'trainer', icon: '', label: 'Trainer'},
        { id: 'range', icon: '', label: 'Range'},
        { id: 'strategy', icon: '', label: 'Strategy'},
        { id: 'settings', icon: '', label: 'Settings'},
    ], []);

    // H6: Auto-reset to trainer mode when a new question loads
    const prevQRef = useRef(questionNumber);
    useEffect(() => {
        if (questionNumber !== prevQRef.current) {
            prevQRef.current = questionNumber;
            setActiveMode('trainer');
            setSliderSizingBb(null);
            setChosenRaiseInfo(null);
        }
    }, [questionNumber, question?.gameId]);

    // ═══ CARD PARSING & PHASE 10 LIVE-PLAY PARITY STATES ═══
    const scenario = question?.scenario || {};
    const board = question?.boardCards || scenario.boardCards || scenario.board || '';
    const rawHeroCards = question?.heroCards || scenario.heroHand || scenario.heroCards || 'AsKs';

    const boardCards = useMemo(() => {
        if (Array.isArray(board)) return board;
        if (typeof board === 'string' && board.length > 0) {
            const cleaned = board.replace(/\s+/g, '');
            const cards = [];
            for (let i = 0; i < cleaned.length; i += 2) {
                if (i + 1 < cleaned.length) {
                    cards.push(cleaned.substring(i, i + 2));
                }
            }
            return cards;
        }
        return [];
    }, [board]);

    const rawParsedHeroCards = useMemo(() => {
        if (Array.isArray(rawHeroCards) && rawHeroCards.length >= 2) return rawHeroCards.slice(0, 6);
        if (typeof rawHeroCards === 'string' && rawHeroCards.length >= 4) {
            const matchedCards = rawHeroCards.match(/[2-9TJQKA][hdcs]/gi);
            if (matchedCards && matchedCards.length >= 2) {
                return matchedCards.slice(0, 6).map((c) => `${c[0].toUpperCase()}${c[1].toLowerCase()}`);
            }
            return [rawHeroCards.substring(0, 2), rawHeroCards.substring(2, 4)];
        }
        if (typeof rawHeroCards === 'string' && rawHeroCards.length === 3) {
            const r1 = rawHeroCards[0], r2 = rawHeroCards[1], suitFlag = rawHeroCards[2];
            if (suitFlag === 's') return [`${r1}s`, `${r2}s`];
            if (suitFlag === 'o') return [`${r1}h`, `${r2}d`];
            return [`${r1}h`, `${r2}s`];
        }
        if (typeof rawHeroCards === 'string' && rawHeroCards.length === 2) {
            return [`${rawHeroCards[0]}h`, `${rawHeroCards[1]}s`];
        }
        return ['As', 'Ks'];
    }, [rawHeroCards]);

    const [activeVariantOverride, setActiveVariantOverride] = React.useState(null);
    const activeNormalizedVariant = useMemo(() => {
        const raw = normalizeTrainingVariant(
            activeVariantOverride
            || scenario?.variant
            || trainerConfig?.variant
            || (rawParsedHeroCards?.length === 6 ? 'plo6' : rawParsedHeroCards?.length === 5 ? 'plo5' : rawParsedHeroCards?.length === 4 ? 'plo4' : 'nlh'),
        );
        return ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(raw) ? raw : 'nlh';
    }, [activeVariantOverride, scenario?.variant, trainerConfig?.variant, rawParsedHeroCards?.length]);

    const [userLockedFixedLimit, setUserLockedFixedLimit] = React.useState(false);
    const [activeBettingStructure, setActiveBettingStructure] = React.useState(() =>
        normalizeBettingStructure(scenario?.bettingStructure || trainerConfig?.bettingStructure, scenario?.variant || trainerConfig?.variant || 'nlh')
    );
    const [activeGameFormat, setActiveGameFormat] = React.useState(() => {
        if (scenario?.format) {
            return normalizeGameFormat(scenario.format);
        }
        if (gameType === 'spins' || gameType === 'sng') return 'spins';
        if (gameType === 'hu' || gameType === 'heads-up') return 'hu';
        if (trainerConfig?.format) {
            return normalizeGameFormat(trainerConfig.format);
        }
        if (gameType === 'mtt' || Boolean(scenario?.isICM || scenario?.isPKO)) return 'mtt';
        return 'cash';
    });
    const [isAudioMuted, setIsAudioMuted] = React.useState(() =>
        Boolean(soundManager ? !(typeof soundManager.isEnabled === 'function' ? soundManager.isEnabled() : soundManager.enabled) : false)
    );
    const [audioPack, setAudioPack] = React.useState(() => (soundManager?.soundPack || 'casino'));
    const [continuationStreetIndex, setContinuationStreetIndex] = React.useState(0);
    const [customizeOpen, setCustomizeOpen] = React.useState(false);
    const presetOnly = Boolean(presetOnlyProp && !customizeOpen);
    const showTableCustomControls = !presetOnly || customizeOpen;

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const params = new URLSearchParams(window.location.search || '');
            const qVar = params.get('variant');
            if (qVar) {
                const normV = normalizeTrainingVariant(qVar);
                setActiveVariantOverride(normV);
                const qBs = params.get('bettingStructure');
                if (qBs) {
                    const normBs = normalizeBettingStructure(qBs, normV);
                    setActiveBettingStructure(normBs);
                    if (normBs === 'fixed_limit') setUserLockedFixedLimit(true);
                } else {
                    setActiveBettingStructure(normV === 'nlh' ? 'no_limit' : 'pot_limit');
                }
            } else {
                const qBs = params.get('bettingStructure');
                if (qBs) {
                    const normBs = normalizeBettingStructure(qBs, activeNormalizedVariant);
                    setActiveBettingStructure(normBs);
                    if (normBs === 'fixed_limit') setUserLockedFixedLimit(true);
                }
            }
            const qFmt = params.get('format');
            if (qFmt) {
                setActiveGameFormat(normalizeGameFormat(qFmt));
            }
        } catch { /* non-blocking query parse */ }
    }, []);

    useEffect(() => {
        if (!userLockedFixedLimit) {
            setActiveBettingStructure(activeNormalizedVariant === 'nlh' ? 'no_limit' : 'pot_limit');
        }
    }, [activeNormalizedVariant, userLockedFixedLimit]);

    const heroCards = useMemo(() => {
        const expectedCount = activeNormalizedVariant === 'plo6'
            ? 6
            : activeNormalizedVariant === 'plo5'
                ? 5
                : (activeNormalizedVariant === 'plo4' || activeNormalizedVariant === 'plo8')
                    ? 4
                    : 2;
        if (rawParsedHeroCards.length === expectedCount) return rawParsedHeroCards;
        if (rawParsedHeroCards.length > expectedCount) return rawParsedHeroCards.slice(0, expectedCount);
        const usedLower = new Set([
            ...rawParsedHeroCards.map((c) => String(c).toLowerCase()),
            ...boardCards.map((c) => String(c).toLowerCase()),
        ]);
        const padPool = activeNormalizedVariant === 'plo8'
            ? ['As', '2s', '3h', '4h', 'Ad', '2d', 'Kd', '3d', '5c', '6d', 'Ac', '2c']
            : ['As', 'Ks', 'Qh', 'Jh', 'Td', '9d', '8c', '7c', 'Ad', 'Kd'];
        const padded = [...rawParsedHeroCards];
        for (const cand of padPool) {
            if (padded.length >= expectedCount) break;
            if (!usedLower.has(cand.toLowerCase())) {
                usedLower.add(cand.toLowerCase());
                padded.push(cand);
            }
        }
        return padded;
    }, [rawParsedHeroCards, activeNormalizedVariant, boardCards]);

    // ═══ ALL QUESTION DATA EXTRACTION (must be before any hooks that reference these) ═══
    const questionText = question?.question || question?.text || 'Loading question...';
    const correctAnswer = question?.correctAnswer || question?.correct || null;

    // BUG-A FIX: Fisher-Yates shuffle options per question to eliminate position bias
    const options = useMemo(() => {
        const rawOpts = question?.options || [];
        const opts = [...rawOpts];
        if (opts.length <= 1) return opts;
        let seed = ((questionNumber || 1) * 2654435761) >>> 0;
        const rng = () => { seed = ((seed * 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        for (let i = opts.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [opts[i], opts[j]] = [opts[j], opts[i]];
        }
        return opts;
    }, [question?.options, questionNumber]);

    // Dynamic table state from question scenario (adapted for HU / Spins format parity)
    const rawScenarioHeroPos = String(scenario.heroPosition || scenario.position || 'BTN').toUpperCase().trim();
    const rawScenarioVillainPos = String(scenario.villainPosition || 'BB').toUpperCase().trim();
    const heroPosition = activeGameFormat === 'hu'
        ? (rawScenarioHeroPos === 'BB' ? 'BB' : 'BTN')
        : activeGameFormat === 'spins'
            ? (['BTN', 'SB', 'BB'].includes(rawScenarioHeroPos) ? rawScenarioHeroPos : 'BTN')
            : (scenario.heroPosition || scenario.position || 'BTN');
    const heroStack = activeGameFormat === 'spins'
        ? 20
        : (scenario.heroStack || scenario.stackDepth || 100);
    const villainStack = activeGameFormat === 'spins'
        ? 20
        : (scenario.villainStack || heroStack);
    const baseScenarioPot = scenario.pot || 0;
    const villainPosition = activeGameFormat === 'hu'
        ? (heroPosition === 'BB' ? 'BTN' : 'BB')
        : activeGameFormat === 'spins'
            ? (['BTN', 'SB', 'BB'].includes(rawScenarioVillainPos) && rawScenarioVillainPos !== heroPosition
                ? rawScenarioVillainPos
                : (heroPosition === 'BB' ? 'BTN' : 'BB'))
            : (scenario.villainPosition || 'BB');
    const villainAction = scenario.action || scenario.villainAction || '';
    const street = scenario.street || '';

    // ═══ TASK 2: FULL MULTI-STREET HAND CONTINUATION ON THE FELT ═══
    const [continuedBoardCards, setContinuedBoardCards] = React.useState([]);
    const [continuedPotBonusBb, setContinuedPotBonusBb] = React.useState(0);
    const [continuedLastAction, setContinuedLastAction] = React.useState(null);
    const [activeTableRule, setActiveTableRule] = React.useState('standard');
    const ruleDeadMoneyBb = useMemo(() => {
        if (activeTableRule === 'bb_ante') return 1;
        if (activeTableRule === 'utg_straddle') return 2;
        if (activeTableRule === 'bomb_pot' || activeTableRule === 'double_board_bomb_pot') return 24;
        return 0;
    }, [activeTableRule]);
    React.useEffect(() => {
        setContinuedBoardCards([]);
        setContinuedPotBonusBb(0);
        setContinuedLastAction(null);
        setContinuationStreetIndex(0);
    }, [question?.id, question?.scenario?.id, questionNumber]);

    const pot = useMemo(
        () => Number(((Number(baseScenarioPot) || 0) + (Number(continuedPotBonusBb) || 0) + (Number(ruleDeadMoneyBb) || 0)).toFixed(2)),
        [baseScenarioPot, continuedPotBonusBb, ruleDeadMoneyBb],
    );

    // Fix: clamp the rendered board to the active street so a scenario whose
    // board string already contains turn/river cards doesn't leak them early.
    const visibleBoard = useMemo(() => {
        if (Array.isArray(continuedBoardCards) && continuedBoardCards.length > 0) {
            return continuedBoardCards.slice(0, 5);
        }
        const s = ((isMultiStreetActive ? currentStreet : street) || '').toLowerCase();
        if (s === 'preflop') return [];
        if (s === 'flop') return boardCards.slice(0, 3);
        if (s === 'turn') return boardCards.slice(0, 4);
        return boardCards;
    }, [boardCards, street, currentStreet, isMultiStreetActive, continuedBoardCards]);

    // PHASE 5: Hand Strength evaluation
    const handStrength = useMemo(() => {
        if (showFeedback) return null;
        return evaluateHandStrength(heroCards, boardCards);
    }, [heroCards, boardCards, showFeedback]);

    // PHASE 6: Bookmark System (localStorage-backed, HARDENED)
    const [bookmarkedHands, setBookmarkedHands] = React.useState(() => {
        try {
            const raw = JSON.parse(localStorage.getItem('sp_bookmarked_hands') || '[]');
            // HARDENED: Validate shape — must be array of objects with questionId
            if (!Array.isArray(raw)) { localStorage.removeItem('sp_bookmarked_hands'); return []; }
            return raw.filter(b => b && typeof b === 'object' && b.questionId);
        } catch { localStorage.removeItem('sp_bookmarked_hands'); return []; }
    });
    const isCurrentBookmarked = useMemo(() => {
        if (!question) return false;
        return bookmarkedHands.some(b => b.questionId === (question.id || question.scenario?.id));
    }, [bookmarkedHands, question]);
    const toggleBookmark = useCallback(() => {
        if (!question) return;
        const qId = question.id || question.scenario?.id || `q-${questionNumber}`;
        setBookmarkedHands(prev => {
            // Re-read storage instead of trusting the copy this table hydrated
            // at mount. Up to four tables are mounted at once and each held its
            // own snapshot: table A bookmarking wrote [..., h1], then table B
            // bookmarking wrote its OWN stale list plus h2 -- and h1 was gone.
            // A's star stayed lit until reload, so the loss was invisible.
            // The merge is by questionId with the freshest entry winning, so a
            // concurrent add from another table survives this write.
            let base = prev;
            try {
                const stored = JSON.parse(localStorage.getItem('sp_bookmarked_hands') || '[]');
                if (Array.isArray(stored)) {
                    const byId = new Map();
                    for (const b of stored) if (b && typeof b === 'object' && b.questionId) byId.set(b.questionId, b);
                    for (const b of prev) if (b && b.questionId) byId.set(b.questionId, b);
                    base = [...byId.values()];
                }
            } catch (e) { console.warn('[App] Handled exception:', e); }

            const exists = base.some(b => b.questionId === qId);
            const prevList = base;
            let next;
            if (exists) {
                next = prevList.filter(b => b.questionId !== qId);
            } else {
                const entry = {
                    questionId: qId,
                    heroCards,
                    boardCards,
                    heroPosition,
                    villainPosition,
                    selectedAnswer,
                    correctAnswer: question?.correctAnswer,
                    classification: moveClassification,
                    evLoss,
                    evLossMeasured,
                    timestamp: Date.now(),
                    gameTitle,
                };
                // HARDENED: Cap at 500 bookmarks to prevent localStorage overflow
                next = [...prevList, entry].slice(-500);
            }
            try { localStorage.setItem('sp_bookmarked_hands', JSON.stringify(next)); } catch (e) { console.warn('[App] Handled exception:', e); }
            // HARDENED: EventBus emission for cross-page sync
            try { busEmit('BOOKMARK_TOGGLED', { questionId: qId, action: exists ? 'removed' : 'added', count: next.length }); } catch (e) { console.warn('[App] Handled exception:', e); }
            return next;
        });
    }, [question, questionNumber, heroCards, boardCards, heroPosition, villainPosition, selectedAnswer, moveClassification, evLoss, evLossMeasured, gameTitle]);

    // PHASE 6: Session Mistakes Tracker (HARDENED with dedup + EventBus)
    const sessionMistakesListRef = useRef([]);
    const mistakeSessionIdRef = useRef(trainingSessionId);
    useEffect(() => {
        if (mistakeSessionIdRef.current === trainingSessionId) return;
        mistakeSessionIdRef.current = trainingSessionId;
        sessionMistakesListRef.current = [];
        setShowMistakeReview(false);
        setMistakeReviewIndex(0);
    }, [trainingSessionId]);
    useEffect(() => {
        if (showFeedback && moveClassification && question) {
            const isMistake = moveClassification === 'wrong' || moveClassification === 'blunder' || moveClassification === 'inaccuracy';
            if (isMistake) {
                const qId = question.id || question.scenario?.id || `q-${questionNumber}`;
                // HARDENED: Dedup — prevent same question from being tracked twice
                const alreadyTracked = sessionMistakesListRef.current.some(m => m.questionId === qId);
                if (!alreadyTracked) {
                    const entryVariant = String(
                        activeNormalizedVariant
                        || question?.scenario?.variant
                        || trainerConfig?.variant
                        || (heroCards?.length === 6 ? 'plo6' : heroCards?.length === 5 ? 'plo5' : heroCards?.length === 4 ? 'plo4' : 'nlh'),
                    ).toLowerCase();
                    const entryStreet = String(
                        question?.scenario?.street
                        || street
                        || (boardCards.length === 0 ? 'preflop' : boardCards.length === 3 ? 'flop' : boardCards.length === 4 ? 'turn' : 'river'),
                    ).toLowerCase();
                    const entry = {
                        questionId: qId,
                        gameId: gameId || question?.gameId || 'cash-002',
                        variant: entryVariant,
                        street: entryStreet,
                        heroCards,
                        boardCards,
                        heroPosition,
                        selectedAnswer,
                        correctAnswer: question?.correctAnswer,
                        classification: moveClassification,
                        evLoss,
                        evLossMeasured,
                        explanation: explanation || null,
                    };
                    sessionMistakesListRef.current = [...sessionMistakesListRef.current, entry];
                    // HARDENED: EventBus emission for mistake tracking
                    try { busEmit('MISTAKE_TRACKED', { questionId: qId, classification: moveClassification, total: sessionMistakesListRef.current.length }); } catch (e) { console.warn('[App] Handled exception:', e); }
                }
            }
        }
    }, [showFeedback, moveClassification, question, questionNumber, heroCards, boardCards, heroPosition, selectedAnswer, evLoss, evLossMeasured, explanation, gameId, street, trainerConfig?.variant]);
    const [showMistakeReview, setShowMistakeReview] = React.useState(false);
    const [mistakeReviewIndex, setMistakeReviewIndex] = React.useState(0);

    // ═══ HORSE BRAIN SPOT EVALUATION, RUNOUT WHAT-IF EXPLORER & SESSION MISTAKE REPLAY ═══
    const activeNormalizedStreet = useMemo(() => {
        const raw = String(
            (isMultiStreetActive ? currentStreet : street)
            || (visibleBoard.length === 0 ? 'preflop' : visibleBoard.length === 3 ? 'flop' : visibleBoard.length === 4 ? 'turn' : 'river'),
        ).trim().toLowerCase();
        return ['preflop', 'flop', 'turn', 'river'].includes(raw) ? raw : 'flop';
    }, [isMultiStreetActive, currentStreet, street, visibleBoard.length]);

    const legalBounds = useMemo(() => computeLegalBettingBounds({
        variant: activeNormalizedVariant,
        street: activeNormalizedStreet,
        potBb: Math.max(1.5, Number(pot) || 6.5),
        heroStackBb: Math.max(10, Number(heroStack) || 100),
        heroCommittedBb: Number(scenario?.heroCommittedBb || 0),
        facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall ?? 0)),
        bettingStructure: activeBettingStructure,
        numRaisesOnStreet: Number(scenario?.numRaisesOnStreet || 0),
    }), [activeNormalizedVariant, activeNormalizedStreet, pot, heroStack, scenario, activeBettingStructure]);

    const brainSpotEvaluation = useMemo(() => {
        try {
            const expectedBoardLen = activeNormalizedStreet === 'preflop' ? 0 : activeNormalizedStreet === 'flop' ? 3 : activeNormalizedStreet === 'turn' ? 4 : 5;
            const seedBoardPool = ['8d', '5c', '2s', '6h', '3d', '4c', '7h', '2d', '3s'];
            const usedLower = new Set((heroCards || []).map((c) => String(c).toLowerCase()));
            const adjustedBoard = [];
            for (const c of visibleBoard) {
                if (adjustedBoard.length >= expectedBoardLen) break;
                const low = String(c).toLowerCase();
                if (!usedLower.has(low)) {
                    usedLower.add(low);
                    adjustedBoard.push(c);
                }
            }
            for (const fb of seedBoardPool) {
                if (adjustedBoard.length >= expectedBoardLen) break;
                if (!usedLower.has(fb.toLowerCase())) {
                    usedLower.add(fb.toLowerCase());
                    adjustedBoard.push(fb);
                }
            }
            const res = evaluateTrainingSpotWithHorseBrain({
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: activeNormalizedStreet,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || (heroPosition === 'BB' ? 'BTN' : 'BB'),
                heroCards,
                boardCards: adjustedBoard,
                potSizeBb: Math.max(1.5, Number(pot) || 6.5),
                facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall ?? 0)),
                effectiveStackBb: Math.max(10, Number(heroStack) || 100),
                isPKO: Boolean(scenario?.isPKO),
                bountyBb: scenario?.bountyBb ?? null,
                isICM: Boolean(scenario?.isICM || activeGameFormat === 'mtt'),
                bubbleFactor: scenario?.bubbleFactor ?? null,
                payoutPressure: scenario?.payoutPressure ?? null,
                villainStats: scenario?.villainStats ?? null,
            });
            const be = res?.brainEvaluation || {};
            const recOpt = (res?.options || []).find((o) => o.id === res?.correctAnswer);
            const sizeMatch = String(recOpt?.text || res?.recommendedAction || '').match(/(\d+(?:\.\d+)?)\s*BB/i);
            const recommendedSizingBb = sizeMatch ? Number(sizeMatch[1]) : 0;
            return {
                ...res,
                ...be,
                plo8LowEvaluation: res?.plo8LowEvaluation || be.plo8LowEvaluation || null,
                omahaBestTwoHole: be.omahaBestTwoHole || (activeNormalizedVariant.startsWith('plo') ? heroCards.slice(0, 2) : []),
                omahaBestThreeBoard: be.omahaBestThreeBoard || (activeNormalizedVariant.startsWith('plo') ? adjustedBoard.slice(0, 3) : []),
                madeHandCategory: res?.madeHandCategory || be.madeHandCategory || 'postflop_hand',
                wrapType: be.wrapType || 'none',
                straightOuts: be.straightOuts ?? 0,
                flushOuts: be.flushOuts ?? 0,
                isNutFlushDraw: Boolean(be.isNutFlushDraw),
                potLimitMaxBetBb: be.potLimitMaxBetBb ?? res?.potLimitSizing?.maxBetBb ?? 0,
                recommendedAction: res?.recommendedAction || res?.correctAnswerText || 'Check',
                recommendedSizingBb,
            };
        } catch {
            return {
                engineModule: activeNormalizedVariant === 'plo8' ? 'plo8-brain.js' : activeNormalizedVariant === 'plo6' ? 'plo6-brain.js' : activeNormalizedVariant === 'plo5' ? 'plo5-brain.js' : activeNormalizedVariant === 'plo4' ? 'plo-core.js' : 'holdem-brain.js',
                variant: activeNormalizedVariant,
                street: activeNormalizedStreet,
                plo8LowEvaluation: activeNormalizedVariant === 'plo8' ? { hasLow: true, hasNutLow: true, lowOuts: 12, scoopable: true, quarteringRisk: false } : null,
                omahaBestTwoHole: activeNormalizedVariant.startsWith('plo') ? (heroCards || []).slice(0, 2) : [],
                omahaBestThreeBoard: activeNormalizedVariant.startsWith('plo') ? (visibleBoard || []).slice(0, 3) : [],
                madeHandCategory: 'postflop_hand',
                wrapType: 'none',
                straightOuts: 0,
                flushOuts: 0,
                isNutFlushDraw: false,
                potLimitMaxBetBb: Math.max(1.5, Number(pot) || 6.5),
                recommendedAction: 'Check',
                recommendedSizingBb: 0,
            };
        }
    }, [gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, activeNormalizedStreet, heroPosition, villainPosition, heroCards, visibleBoard, pot, scenario, heroStack]);

    const plo8LowEval = brainSpotEvaluation?.plo8LowEvaluation || null;
    const totalSplitPotBb = Math.max(1.5, Number(pot) || 6.5);
    const hiHalfBb = Number((Math.ceil((totalSplitPotBb * 100) / 2) / 100).toFixed(2));
    const loHalfBb = Number(Math.max(0, totalSplitPotBb - hiHalfBb).toFixed(2));

    const whatIfBaseBoard = useMemo(() => {
        if (visibleBoard.length >= 3 && visibleBoard.length <= 4) {
            return visibleBoard;
        }
        if (visibleBoard.length >= 5) {
            return visibleBoard.slice(0, 4);
        }
        // When preflop (0 board cards), seed a deterministic 3-card flop disjoint from heroCards for simulation
        const usedLower = new Set((heroCards || []).map((c) => String(c).toLowerCase()));
        const seedPool = ['8d', '5c', '2s', '6h', '3d', '7c'];
        const simFlop = [];
        for (const c of seedPool) {
            if (simFlop.length >= 3) break;
            if (!usedLower.has(c.toLowerCase())) {
                usedLower.add(c.toLowerCase());
                simFlop.push(c);
            }
        }
        return simFlop;
    }, [visibleBoard, heroCards]);

    const candidateRunoutCards = useMemo(
        () => buildCandidateRunoutCards(heroCards, whatIfBaseBoard),
        [heroCards, whatIfBaseBoard],
    );

    const [selectedRunoutCard, setSelectedRunoutCard] = React.useState(() => candidateRunoutCards[0]?.card || 'As');
    React.useEffect(() => {
        if (!candidateRunoutCards.some((c) => c.card === selectedRunoutCard)) {
            setSelectedRunoutCard(candidateRunoutCards[0]?.card || 'As');
        }
    }, [candidateRunoutCards, selectedRunoutCard]);

    const activeRunoutCard = selectedRunoutCard || candidateRunoutCards[0]?.card || '2c';
    const nextStreet = whatIfBaseBoard.length === 3 ? 'turn' : 'river';

    const whatIfEvaluation = useMemo(() => {
        if (!showFeedback && continuedBoardCards.length === 0) return null;
        try {
            const simBoard = [...whatIfBaseBoard.slice(0, nextStreet === 'turn' ? 3 : 4), activeRunoutCard];
            const res = evaluateTrainingSpotWithHorseBrain({
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: nextStreet,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || (heroPosition === 'BB' ? 'BTN' : 'BB'),
                heroCards,
                boardCards: simBoard,
                potSizeBb: Math.max(1.5, Number(pot) || 6.5),
                facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall ?? 0)),
                effectiveStackBb: Math.max(10, Number(heroStack) || 100),
            });
            const be = res?.brainEvaluation || {};
            const recOpt = (res?.options || []).find((o) => o.id === res?.correctAnswer);
            const sizeMatch = String(recOpt?.text || res?.recommendedAction || '').match(/(\d+(?:\.\d+)?)\s*BB/i);
            const recommendedSizingBb = sizeMatch ? Number(sizeMatch[1]) : 0;
            return {
                recommendedAction: res?.recommendedAction || res?.correctAnswerText || 'Check',
                madeHandCategory: res?.madeHandCategory || be.madeHandCategory || 'postflop_hand',
                recommendedSizingBb,
                handScore: res?.handScore ?? be.handScore ?? 50,
                flushOuts: be.flushOuts ?? 0,
                straightOuts: be.straightOuts ?? 0,
                wrapType: be.wrapType || 'none',
                engineModule: res?.engineModule || be.engineModule || 'holdem-brain.js',
                explanation: res?.explanation || '',
            };
        } catch {
            return {
                recommendedAction: 'Check',
                madeHandCategory: 'postflop_hand',
                recommendedSizingBb: 0,
                handScore: 50,
                flushOuts: 0,
                straightOuts: 0,
                wrapType: 'none',
                engineModule: 'holdem-brain.js',
                explanation: '',
            };
        }
    }, [showFeedback, continuedBoardCards.length, gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, nextStreet, heroPosition, villainPosition, heroCards, whatIfBaseBoard, activeRunoutCard, pot, scenario, heroStack]);

    const sessionMistakeTarget = useMemo(() => {
        const list = sessionMistakesListRef.current || [];
        const buckets = {};
        for (const m of list) {
            const v = m.variant || activeNormalizedVariant;
            const st = m.street || activeNormalizedStreet;
            const pos = m.heroPosition || heroPosition || 'BTN';
            const gId = m.gameId || gameId || (v === 'nlh' ? 'cash-002' : 'cash-005');
            const key = `${gId}|${v}|${st}|${pos}`;
            if (!buckets[key]) {
                buckets[key] = { gameId: gId, variant: v, street: st, position: pos, evLossBb: 0, count: 0 };
            }
            const loss = Number.isFinite(Number(m.evLoss)) && Number(m.evLoss) > 0
                ? Number(m.evLoss)
                : m.classification === 'blunder' ? 1.25 : m.classification === 'wrong' ? 0.75 : 0.35;
            buckets[key].evLossBb = Number((buckets[key].evLossBb + loss).toFixed(2));
            buckets[key].count += 1;
        }
        const sorted = Object.values(buckets).sort((a, b) => (b.evLossBb - a.evLossBb) || (b.count - a.count));
        const top = sorted[0] || {
            gameId: gameId || (activeNormalizedVariant === 'nlh' ? 'cash-002' : 'cash-005'),
            variant: activeNormalizedVariant,
            street: activeNormalizedStreet,
            position: heroPosition || 'BTN',
            evLossBb: Number.isFinite(Number(evLoss)) && Number(evLoss) > 0 ? Number(evLoss) : 0,
            count: list.length,
        };
        const href = buildCustomTrainingArenaHref(
            {
                gameId: top.gameId,
                variant: top.variant,
                street: top.street,
                heroPosition: top.position,
                position: top.position,
            },
            'session-mistakes-replay',
        );
        return { ...top, href };
    }, [activeNormalizedVariant, activeNormalizedStreet, heroPosition, gameId, evLoss, showFeedback, sessionMistakes]);

    // ═══ TASK 2 CONTINUATION HELPERS & EVALUATION ═══
    const selectedRunoutOption = useMemo(
        () => candidateRunoutCards.find((c) => c.card === activeRunoutCard) || candidateRunoutCards[0] || { key: 'runout', label: 'Runout Card', card: activeRunoutCard },
        [candidateRunoutCards, activeRunoutCard],
    );

    const continuedStreet = useMemo(() => {
        if (!Array.isArray(continuedBoardCards) || continuedBoardCards.length === 0) return activeNormalizedStreet;
        if (continuedBoardCards.length <= 3) return 'flop';
        if (continuedBoardCards.length === 4) return 'turn';
        return 'river';
    }, [continuedBoardCards, activeNormalizedStreet]);

    const continuedPotBb = useMemo(
        () => Number((Math.max(1.5, Number(baseScenarioPot) || 6.5) + (Number(continuedPotBonusBb) || 0)).toFixed(2)),
        [baseScenarioPot, continuedPotBonusBb],
    );

    const continuedEvaluation = useMemo(() => {
        try {
            const evalBoard = Array.isArray(continuedBoardCards) && continuedBoardCards.length >= 3
                ? continuedBoardCards.slice(0, 5)
                : [...whatIfBaseBoard.slice(0, nextStreet === 'turn' ? 3 : 4), activeRunoutCard];
            const evalStreet = evalBoard.length <= 3 ? 'flop' : evalBoard.length === 4 ? 'turn' : 'river';
            const res = evaluateTrainingSpotWithHorseBrain({
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: evalStreet,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || (heroPosition === 'BB' ? 'BTN' : 'BB'),
                heroCards,
                boardCards: evalBoard,
                potSizeBb: continuedPotBb,
                facingBetBb: 0,
                effectiveStackBb: Math.max(10, (Number(heroStack) || 100) - (Number(continuedPotBonusBb) || 0) / 2),
            });
            const be = res?.brainEvaluation || {};
            return {
                recommendedAction: res?.recommendedAction || res?.correctAnswerText || 'Check',
                madeHandCategory: res?.madeHandCategory || be.madeHandCategory || 'postflop_hand',
                handScore: res?.handScore ?? be.handScore ?? 50,
                options: Array.isArray(res?.options) && res.options.length > 0
                    ? res.options
                    : [
                        { id: 'x', text: 'Check' },
                        { id: 'b33', text: 'Bet 33% Pot' },
                        { id: 'b75', text: 'Bet 75% Pot' },
                        { id: 'allin', text: 'All-In' },
                    ],
            };
        } catch {
            return {
                recommendedAction: whatIfEvaluation?.recommendedAction || 'Check',
                madeHandCategory: whatIfEvaluation?.madeHandCategory || 'postflop_hand',
                handScore: whatIfEvaluation?.handScore ?? 50,
                options: [
                    { id: 'x', text: 'Check' },
                    { id: 'b33', text: 'Bet 33% Pot' },
                    { id: 'b75', text: 'Bet 75% Pot' },
                    { id: 'allin', text: 'All-In' },
                ],
            };
        }
    }, [continuedBoardCards, whatIfBaseBoard, nextStreet, activeRunoutCard, gameId, activeNormalizedVariant, heroPosition, villainPosition, heroCards, continuedPotBb, heroStack, continuedPotBonusBb, whatIfEvaluation]);

    const handlePlayNextStreetOnFelt = useCallback(() => {
        const chosenCard = selectedRunoutOption?.card || activeRunoutCard;
        setContinuedBoardCards((prev) => {
            const currentBase = Array.isArray(prev) && prev.length >= 3
                ? prev
                : whatIfBaseBoard;
            if (currentBase.length < 3) {
                return [...whatIfBaseBoard.slice(0, 3)];
            }
            if (currentBase.length === 3) {
                const cardToAdd = currentBase.some((c) => String(c).toLowerCase() === String(chosenCard).toLowerCase())
                    ? (candidateRunoutCards.find((cand) => !currentBase.some((b) => String(b).toLowerCase() === String(cand.card).toLowerCase()))?.card || '2c')
                    : chosenCard;
                return [...currentBase, cardToAdd];
            }
            if (currentBase.length === 4) {
                const nextCands = buildCandidateRunoutCards(heroCards, currentBase);
                const cardToAdd = !currentBase.some((c) => String(c).toLowerCase() === String(chosenCard).toLowerCase())
                    ? chosenCard
                    : (nextCands[0]?.card || '3d');
                return [...currentBase, cardToAdd];
            }
            return [...whatIfBaseBoard.slice(0, 3), chosenCard];
        });
        const actionAddBb = Math.max(2, Number(whatIfEvaluation?.recommendedSizingBb) || Number((Math.max(1.5, Number(baseScenarioPot) || 6.5) * 0.5).toFixed(1)));
        setContinuedPotBonusBb((prev) => Number((prev + actionAddBb).toFixed(2)));
        setContinuationStreetIndex((prev) => prev + 1);
        setContinuedLastAction(`Dealt ${chosenCard}`);
        SoundEngine.play('card_flip');
        soundManager?.play('deal');
    }, [selectedRunoutOption, activeRunoutCard, whatIfBaseBoard, candidateRunoutCards, heroCards, whatIfEvaluation, baseScenarioPot]);

    const handleContinuationFeltAction = useCallback((actionKey, actionLabel, addBb = 0) => {
        setContinuedLastAction(actionLabel);
        if (addBb > 0) {
            setContinuedPotBonusBb((prev) => Number((prev + addBb).toFixed(2)));
            SoundEngine.play('bet');
            soundManager?.play('bet');
        } else {
            SoundEngine.play('check');
            soundManager?.play('check');
        }
        setContinuedBoardCards((prev) => {
            if (!Array.isArray(prev) || prev.length === 0) return prev;
            if (prev.length === 4 && actionKey !== 'reset') {
                const riverCandidates = buildCandidateRunoutCards(heroCards, prev);
                const riverCard = riverCandidates[0]?.card;
                if (riverCard && !prev.some((c) => String(c).toLowerCase() === String(riverCard).toLowerCase())) {
                    return [...prev, riverCard];
                }
            }
            return prev;
        });
    }, [heroCards]);

    // ═══ PHASE 10: BETTING STRUCTURE, GAME FORMAT, AUDIO & SCENARIO RESTART HANDLERS ═══
    const handleSelectBettingStructure = useCallback((nextStructure) => {
        const norm = normalizeBettingStructure(nextStructure, activeNormalizedVariant);
        setActiveBettingStructure(norm);
        setUserLockedFixedLimit(norm === 'fixed_limit');
        soundManager?.play('check');
        if (typeof onTableConfigChange === 'function') {
            onTableConfigChange({ bettingStructure: norm });
        }
        if (typeof window !== 'undefined') {
            try {
                const url = new URL(window.location.href);
                url.searchParams.set('bettingStructure', norm);
                window.history.replaceState({}, '', url.pathname + url.search);
            } catch { /* non-blocking url sync */ }
        }
    }, [activeNormalizedVariant, onTableConfigChange]);

    const handleSelectGameFormat = useCallback((nextFormat) => {
        const norm = normalizeGameFormat(nextFormat);
        setActiveGameFormat(norm);
        soundManager?.play('deal');
        if (typeof onTableConfigChange === 'function') {
            onTableConfigChange({ format: norm });
        }
        if (typeof window !== 'undefined') {
            try {
                const url = new URL(window.location.href);
                url.searchParams.set('format', norm);
                window.history.replaceState({}, '', url.pathname + url.search);
            } catch { /* non-blocking url sync */ }
        }
    }, [onTableConfigChange]);

    const handleToggleAudioMute = useCallback(() => {
        setIsAudioMuted((prev) => {
            const nextMuted = !prev;
            soundManager?.setEnabled(!nextMuted);
            return nextMuted;
        });
    }, []);

    const handleCycleAudioPack = useCallback(() => {
        const order = ['casino', 'minimal', 'retro'];
        setAudioPack((prev) => {
            const nextPack = order[(order.indexOf(prev) + 1) % order.length] || 'casino';
            soundManager?.setSoundPack(nextPack);
            soundManager?.play('check');
            return nextPack;
        });
    }, []);

    const handleRestartScenario = useCallback(() => {
        const cacheStats = getHorseBrainSpotCacheStats();
        if (cacheStats.size > cacheStats.maxEntries) {
            clearHorseBrainSpotCache();
        }
        setContinuationStreetIndex(0);
        setContinuedBoardCards([]);
        setContinuedPotBonusBb(0);
        setContinuedLastAction(null);
        setActiveBranchReplay(null);
        setSliderSizingBb(null);
        setChosenRaiseInfo(null);
        setHeroActionFlight(null);
        setVillainNodeLockProfile('gto');
        setShotClockRemaining(15);
        setEvPopup(null);
        setSpeedBonusToast(null);
    }, []);

    // ═══ TASK 3: LIVE ON-TABLE VILLAIN TENDENCY / NODE-LOCKING SWITCHER ═══
    const VILLAIN_NODELOCK_PROFILES = useMemo(() => ({
        gto: { key: 'gto', label: 'GTO Baseline', vpip: 24, pfr: 19, threeBet: 8 },
        station: { key: 'station', label: 'Calling Station', vpip: 52, pfr: 10, threeBet: 3 },
        nit: { key: 'nit', label: 'Over-Folder Nit', vpip: 15, pfr: 12, threeBet: 4 },
        lag: { key: 'lag', label: 'Maniac LAG', vpip: 44, pfr: 36, threeBet: 16 },
    }), []);
    const [villainNodeLockProfile, setVillainNodeLockProfile] = useState('gto');
    const handleSelectVillainProfile = useCallback((profileKey) => {
        if (VILLAIN_NODELOCK_PROFILES[profileKey]) {
            setVillainNodeLockProfile(profileKey);
        }
    }, [VILLAIN_NODELOCK_PROFILES]);

    const { gtoBaselineEval, nodeLockedEval, evDeltaBb } = useMemo(() => {
        const expectedLen = activeNormalizedStreet === 'preflop' ? 0 : activeNormalizedStreet === 'flop' ? 3 : activeNormalizedStreet === 'turn' ? 4 : 5;
        const seedBoard = ['8d', '5c', '2s', '6h', '3d', '4c', '7h'];
        const used = new Set((heroCards || []).map((c) => String(c).toLowerCase()));
        const cleanBoard = [];
        for (const c of visibleBoard) {
            if (cleanBoard.length >= expectedLen) break;
            if (!used.has(String(c).toLowerCase())) {
                used.add(String(c).toLowerCase());
                cleanBoard.push(c);
            }
        }
        for (const c of seedBoard) {
            if (cleanBoard.length >= expectedLen) break;
            if (!used.has(c.toLowerCase())) {
                used.add(c.toLowerCase());
                cleanBoard.push(c);
            }
        }
        const selectedProfileStats = VILLAIN_NODELOCK_PROFILES[villainNodeLockProfile] || VILLAIN_NODELOCK_PROFILES.gto;
        const baseSpotInput = {
            gameId: gameId || 'cash-002',
            variant: activeNormalizedVariant,
            bettingStructure: activeBettingStructure,
            format: activeGameFormat,
            street: activeNormalizedStreet,
            heroPosition: heroPosition || 'BTN',
            villainPosition: villainPosition || (heroPosition === 'BB' ? 'BTN' : 'BB'),
            heroCards,
            boardCards: cleanBoard,
            potSizeBb: Math.max(1.5, Number(pot) || 6.5),
            facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall ?? 0)),
            effectiveStackBb: Math.max(10, Number(heroStack) || 100),
            isPKO: Boolean(scenario?.isPKO),
            bountyBb: scenario?.bountyBb ?? null,
            isICM: Boolean(scenario?.isICM),
            bubbleFactor: scenario?.bubbleFactor ?? null,
        };
        try {
            const gtoRes = evaluateTrainingSpotWithHorseBrain({
                ...baseSpotInput,
                villainStats: VILLAIN_NODELOCK_PROFILES.gto,
                villainHudStats: VILLAIN_NODELOCK_PROFILES.gto,
            });
            const lockedRes = evaluateTrainingSpotWithHorseBrain({
                ...baseSpotInput,
                villainStats: selectedProfileStats,
                villainHudStats: selectedProfileStats,
                villainArchetype: selectedProfileStats.label,
            });
            const gtoTopEv = Number(gtoRes?.actionEVs?.[gtoRes?.correctAnswer] ?? 0);
            const lockedTopEv = Number(lockedRes?.actionEVs?.[lockedRes?.correctAnswer] ?? 0);
            const rawDelta = Number((lockedTopEv - gtoTopEv).toFixed(2));
            return {
                gtoBaselineEval: {
                    recommendedAction: gtoRes?.recommendedAction || gtoRes?.correctAnswerText || 'Check',
                    handScore: gtoRes?.handScore ?? 50,
                },
                nodeLockedEval: {
                    recommendedAction: lockedRes?.recommendedAction || lockedRes?.correctAnswerText || 'Check',
                    handScore: lockedRes?.handScore ?? 50,
                    hudExploitAdjustment: lockedRes?.brainEvaluation?.hudExploitAdjustment || {
                        note: villainNodeLockProfile === 'gto'
                            ? 'Balanced GTO Baseline'
                            : `${selectedProfileStats.label} (${selectedProfileStats.vpip}/${selectedProfileStats.pfr}) Exploit Adjustment`,
                    },
                },
                evDeltaBb: Number.isFinite(rawDelta) ? rawDelta : 0,
            };
        } catch {
            return {
                gtoBaselineEval: { recommendedAction: brainSpotEvaluation?.recommendedAction || 'Check', handScore: 50 },
                nodeLockedEval: {
                    recommendedAction: brainSpotEvaluation?.recommendedAction || 'Check',
                    handScore: 50,
                    hudExploitAdjustment: { note: 'Balanced GTO Baseline' },
                },
                evDeltaBb: 0,
            };
        }
    }, [activeNormalizedStreet, heroCards, visibleBoard, VILLAIN_NODELOCK_PROFILES, villainNodeLockProfile, gameId, activeNormalizedVariant, heroPosition, villainPosition, pot, scenario, heroStack, brainSpotEvaluation]);

    // ═══ TASK 4: LIVE MTT ICM BUBBLE FACTOR & PKO BOUNTY CHIP-EQUIVALENCE HUD PILL ═══
    const [icmPreviewOverride, setIcmPreviewOverride] = useState(false);
    const handleToggleIcmPkoPreview = useCallback(() => {
        setIcmPreviewOverride((prev) => !prev);
    }, []);

    const { icmBubbleFactor, bountyEquivBb, icmAdjustedAction, isMttOrPkoActive } = useMemo(() => {
        const gId = String(gameId || '').toLowerCase();
        const rawBounty = scenario?.bountyBb ?? scenario?.bountyAmount ?? scenario?.bountyChips ?? (typeof scenario?.bounty === 'number' ? scenario.bounty : null);
        const numericBounty = Number.isFinite(Number(rawBounty)) && Number(rawBounty) > 0 ? Number(rawBounty) : (icmPreviewOverride ? 10 : 0);
        const rawBf = scenario?.bubbleFactor ?? scenario?.icmBubbleFactor ?? null;
        const isMttSpot = gameType === 'mtt' || gameType === 'sng' || gameType === 'spins' || gId.startsWith('mtt-') || gId.startsWith('sng-') || Boolean(scenario?.isICM || scenario?.isPKO);
        const resolvedBf = Number.isFinite(Number(rawBf)) && Number(rawBf) > 0
            ? Number(Number(rawBf).toFixed(2))
            : (isMttSpot || icmPreviewOverride) ? 1.28 : 1.00;
        const resolvedBountyEquiv = Number((numericBounty * 0.35).toFixed(2));
        let icmAct = brainSpotEvaluation?.recommendedAction || 'Check';
        try {
            const expectedLen = activeNormalizedStreet === 'preflop' ? 0 : activeNormalizedStreet === 'flop' ? 3 : activeNormalizedStreet === 'turn' ? 4 : 5;
            const cleanBoard = visibleBoard.slice(0, expectedLen);
            if (cleanBoard.length === expectedLen) {
                const icmEval = evaluateTrainingSpotWithHorseBrain({
                    gameId: gameId || 'mtt-005',
                    variant: activeNormalizedVariant,
                    bettingStructure: activeBettingStructure,
                    format: activeGameFormat,
                    street: activeNormalizedStreet,
                    heroPosition: heroPosition || 'BTN',
                    villainPosition: villainPosition || (heroPosition === 'BB' ? 'BTN' : 'BB'),
                    heroCards,
                    boardCards: cleanBoard,
                    potSizeBb: Math.max(1.5, Number(pot) || 6.5),
                    facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall ?? 0)),
                    effectiveStackBb: Math.max(10, Number(heroStack) || 100),
                    isICM: resolvedBf > 1.01,
                    bubbleFactor: resolvedBf,
                    isPKO: numericBounty > 0,
                    bountyBb: numericBounty > 0 ? numericBounty : null,
                });
                if (icmEval?.recommendedAction) {
                    icmAct = icmEval.recommendedAction;
                }
            }
        } catch { /* retain baseline recommendedAction */ }
        return {
            icmBubbleFactor: resolvedBf.toFixed(2),
            bountyEquivBb: resolvedBountyEquiv.toFixed(2),
            icmAdjustedAction: icmAct,
            isMttOrPkoActive: Boolean(isMttSpot || numericBounty > 0 || icmPreviewOverride),
        };
    }, [gameId, scenario, icmPreviewOverride, gameType, brainSpotEvaluation, activeNormalizedStreet, visibleBoard, activeNormalizedVariant, heroPosition, villainPosition, heroCards, pot, heroStack]);

    // ═══ TASK 5: MONOTONIC-SEQUENCE STUDY HUD OVERLAY + 15S SHOT CLOCK + 1-CLICK SHARE SPOT LINK ═══
    const studyHudSeqRef = useRef(0);
    const { studyHudSeq, potOddsPct, mdfPct, sprValue } = useMemo(() => {
        studyHudSeqRef.current += 1;
        const facingBetBb = Math.max(
            0,
            Number(
                scenario?.villainBet
                ?? scenario?.toCall
                ?? (() => {
                    const callOpt = (options || []).find((o) => /call/i.test(o?.text || ''));
                    const mMatch = String(callOpt?.text || '').match(/(\d+(?:\.\d+)?)/);
                    return mMatch ? Number(mMatch[1]) : 0;
                })(),
            ) || 0,
        );
        const potBb = Math.max(0.5, Number(pot) || 1.5);
        const effectiveStackBb = Math.max(1, Math.min(Number(heroStack) || 100, Number(villainStack || heroStack) || 100));
        const computedPotOddsPct = Math.round((facingBetBb / Math.max(0.5, potBb + facingBetBb)) * 1000) / 10;
        const computedMdfPct = Math.round((1 - (facingBetBb / Math.max(0.5, potBb + facingBetBb))) * 1000) / 10;
        const computedSprValue = Math.round((effectiveStackBb / Math.max(0.5, potBb)) * 100) / 100;
        return {
            studyHudSeq: studyHudSeqRef.current,
            potOddsPct: computedPotOddsPct,
            mdfPct: computedMdfPct,
            sprValue: computedSprValue,
        };
    }, [heroCards, visibleBoard, pot, scenario?.villainBet, scenario?.toCall, options, heroStack, villainStack]);

    const [shotClockEnabled, setShotClockEnabled] = useState(false);
    const [shotClockRemaining, setShotClockRemaining] = useState(15);
    const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(false);
    const handleToggleVoiceCoach = useCallback(() => {
        setVoiceCoachEnabled((prev) => {
            const next = !prev;
            if (!next && typeof window !== 'undefined' && window.speechSynthesis) {
                try { window.speechSynthesis.cancel(); } catch (_) {}
            }
            return next;
        });
    }, []);
    const outboxPendingCount = Number(trainerConfig?.outboxPendingCount) || 0;
    const nextHandPrefetched = trainerConfig?.nextHandPrefetched !== false;

    // ═══ PHASE 18: INTERACTIVE RANGE MATRIX PAINTER & REAL-TIME CO-OP STUDY ROOM ═══
    const [paintedRangeCells, setPaintedRangeCells] = useState(['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AQs', 'AKo', 'KQs', 'QJs']);
    const [rangePainterRevealed, setRangePainterRevealed] = useState(false);
    const handleTogglePaintedRangeCell = useCallback((cell) => {
        setPaintedRangeCells((prev) => (prev.includes(cell) ? prev.filter((c) => c !== cell) : [...prev, cell]));
    }, []);
    const rangePainterEval = useMemo(
        () =>
            scoreRangePainterEstimate(paintedRangeCells, {
                street: continuedStreet || activeNormalizedStreet,
                facingBetBb: Number(scenario?.villainBet ?? scenario?.toCall ?? 0),
            }),
        [paintedRangeCells, continuedStreet, activeNormalizedStreet, scenario?.villainBet, scenario?.toCall],
    );

    const [coopBroadcastVote, setCoopBroadcastVote] = useState('call');
    const [coopVerdictRevealed, setCoopVerdictRevealed] = useState(false);
    const [coopLinkCopied, setCoopLinkCopied] = useState(false);
    const coopRoomToken = useMemo(
        () =>
            encodeCoopStudyRoom({
                roomId: trainerConfig?.coopRoomId || `coop-${gameId || 'cash-002'}-${activeNormalizedVariant}`,
                coachName: trainerConfig?.coopCoachName || 'Club Study Host',
                title: trainerConfig?.coopRoomTitle || `${activeNormalizedVariant.toUpperCase()} ${heroPosition || 'BTN'} Co-Op Study Room`,
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                stackDepthBb: Math.max(10, Number(heroStack) || 100),
                heroPosition: heroPosition || 'BTN',
                targetStreet: continuedStreet || activeNormalizedStreet,
            }),
        [trainerConfig?.coopRoomId, trainerConfig?.coopCoachName, trainerConfig?.coopRoomTitle, gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, heroStack, heroPosition, continuedStreet, activeNormalizedStreet],
    );
    const handleCopyCoopRoomPermalink = useCallback(() => {
        try {
            const href = `/hub/training/arena/${encodeURIComponent(gameId || 'cash-002')}?level=1&coopRoom=${encodeURIComponent(coopRoomToken)}&source=table-coop-study-room`;
            if (typeof window !== 'undefined' && navigator?.clipboard?.writeText) {
                navigator.clipboard.writeText(`${window.location.origin}${href}`).catch(() => {});
            }
        } catch (_) { /* ignore clipboard failure */ }
        setCoopLinkCopied(true);
        setTimeout(() => setCoopLinkCopied(false), 2200);
    }, [gameId, coopRoomToken]);

    // ═══ PHASE 19: BLOCKER MATRIX, LINE CONSISTENCY, VILLAIN COUNTER-ADAPT, RANGE FUNNEL, TILT GUARD & ICM CHOP ═══
    const [recentDecisionCadenceLog, setRecentDecisionCadenceLog] = useState([]);
    const [adaptiveVillainEnabled, setAdaptiveVillainEnabled] = useState(true);
    useEffect(() => {
        if (!showFeedback || !selectedAnswer) return;
        const elapsedSec = Math.max(0.2, (Date.now() - answerStartTime.current) / 1000);
        const isCorrectMove = moveClassification === 'best' || moveClassification === 'correct' || feedbackResult === 'correct';
        setRecentDecisionCadenceLog((prev) => [
            ...prev.slice(-9),
            {
                action: String(selectedAnswer),
                isCorrect: isCorrectMove,
                timeSeconds: Number(elapsedSec.toFixed(2)),
            },
        ]);
    }, [showFeedback, selectedAnswer, moveClassification, feedbackResult]);

    const blockerImpactEval = useMemo(
        () =>
            evaluateHandBlockerImpact({
                variant: activeNormalizedVariant,
                heroCards,
                boardCards: visibleBoard,
            }),
        [activeNormalizedVariant, heroCards, visibleBoard],
    );

    const lineConsistencyEval = useMemo(
        () =>
            evaluateMultiStreetLineConsistency({
                street: continuedStreet || activeNormalizedStreet,
                selectedAction: selectedAnswer || 'c',
                correctAction: correctAnswer || 'c',
            }),
        [continuedStreet, activeNormalizedStreet, selectedAnswer, correctAnswer],
    );

    const adaptiveVillainEval = useMemo(
        () =>
            evaluateAdaptiveVillainCounterStrategy({
                recentMoves: recentDecisionCadenceLog.map((d) => d.action),
            }),
        [recentDecisionCadenceLog],
    );

    const survivingRangeFunnel = useMemo(
        () =>
            computeSurvivingRangeFunnel({
                street: continuedStreet || activeNormalizedStreet,
                heroPosition: heroPosition || 'BTN',
            }),
        [continuedStreet, activeNormalizedStreet, heroPosition],
    );

    const tiltPacingEval = useMemo(
        () => evaluateTiltAndDecisionPacingGuard(recentDecisionCadenceLog),
        [recentDecisionCadenceLog],
    );

    const tableIcmChopSim = useMemo(
        () =>
            computeIcmChopAndPayJump({
                heroStackBb: Math.max(5, Number(heroStack) || 24),
                avgStackBb: 30,
                playersRemaining: 6,
                prizePoolUnits: 10000,
                toCallBb: Math.max(1, Number(scenario?.villainBet ?? scenario?.toCall ?? 8)),
                potSizeBb: Math.max(2, Number(pot) || 12),
            }),
        [heroStack, scenario?.villainBet, scenario?.toCall, pot],
    );
    const drillSimilarSpotHref = useMemo(
        () =>
            buildCustomTrainingArenaHref(
                {
                    gameId: gameId || (activeNormalizedVariant === 'nlh' ? 'cash-002' : 'cash-005'),
                    format: activeGameFormat,
                    variant: activeNormalizedVariant,
                    streets: [continuedStreet || activeNormalizedStreet],
                    positions: [heroPosition || 'BTN'],
                    stackDepth: Math.max(10, Number(heroStack) || 100),
                },
                'arena-similar-spot',
            ),
        [gameId, activeGameFormat, activeNormalizedVariant, continuedStreet, activeNormalizedStreet, heroPosition, heroStack],
    );
    const handleToggleShotClock = useCallback(() => {
        setShotClockEnabled((prev) => {
            const next = !prev;
            if (next) setShotClockRemaining(15);
            return next;
        });
    }, []);
    useEffect(() => {
        setShotClockRemaining(15);
    }, [question?.id, questionNumber, currentStreet, continuedBoardCards.length]);
    useEffect(() => {
        if (!shotClockEnabled || showFeedback) return undefined;
        const interval = setInterval(() => {
            setShotClockRemaining((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(interval);
    }, [shotClockEnabled, showFeedback]);
    const shotClockSpeedTier = useMemo(() => {
        if (shotClockRemaining >= 11) return 'LIGHTNING';
        if (shotClockRemaining >= 6) return 'STANDARD';
        if (shotClockRemaining >= 1) return 'PRESSURE';
        return 'EXPIRED';
    }, [shotClockRemaining]);

    const [shareCopiedToast, setShareCopiedToast] = useState(false);
    const shareSpotHref = useMemo(() => {
        const params = new URLSearchParams();
        params.set('variant', activeNormalizedVariant);
        params.set('street', continuedStreet || activeNormalizedStreet);
        params.set('position', String(heroPosition || 'BTN'));
        params.set('hero', (heroCards || []).join(''));
        params.set('board', (visibleBoard || []).join(''));
        params.set('pot', String(Math.max(1.5, Number(pot) || 6.5)));
        params.set('stack', String(Math.max(10, Number(heroStack) || 100)));
        return `/hub/training/hand-lab?${params.toString()}`;
    }, [activeNormalizedVariant, continuedStreet, activeNormalizedStreet, heroPosition, heroCards, visibleBoard, pot, heroStack]);

    const handleShareTrainingSpot = useCallback(() => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${shareSpotHref}` : shareSpotHref;
                navigator.clipboard.writeText(fullUrl).catch(() => {});
            }
        } catch { /* non-blocking clipboard copy */ }
        setShareCopiedToast(true);
        setTimeout(() => setShareCopiedToast(false), 2200);
    }, [shareSpotHref]);

    // ═══ PHASE 11: 12 ON-FELT INTERACTIVE CAPABILITIES ═══
    const handleSelectTableRule = useCallback((nextRule) => {
        const allowed = ['standard', 'bb_ante', 'utg_straddle', 'bomb_pot', 'double_board_bomb_pot'];
        setActiveTableRule(allowed.includes(nextRule) ? nextRule : 'standard');
        soundManager?.play('deal');
    }, []);

    const secondBoardCards = useMemo(() => {
        const pool = [
            '9c', '6h', '3s', 'Kd', '4c', 'Jh', '8s', '2h', 'Td', '5d',
            '7s', 'Qc', '2d', 'Ah', '8c', '5s', 'Jd', '4h', 'Tc', '6s',
        ];
        const used = new Set([
            ...(heroCards || []).map((c) => String(c).toLowerCase()),
            ...(visibleBoard || []).map((c) => String(c).toLowerCase()),
            ...(boardCards || []).map((c) => String(c).toLowerCase()),
        ]);
        const dealt = [];
        for (const cand of pool) {
            if (dealt.length >= 5) break;
            if (!used.has(cand.toLowerCase())) {
                used.add(cand.toLowerCase());
                dealt.push(cand);
            }
        }
        return dealt;
    }, [heroCards, visibleBoard, boardCards]);

    const doubleBoardEval = useMemo(() => {
        const len = Math.max(3, visibleBoard.length || 3);
        const usedA = new Set((heroCards || []).map((c) => String(c).toLowerCase()));
        const padA = ['8d', '5c', '2s', '6h', '3d', '4c', '7h'];
        const boardA = [...visibleBoard];
        for (const p of padA) {
            if (boardA.length >= len) break;
            if (!usedA.has(p.toLowerCase()) && !boardA.some((b) => String(b).toLowerCase() === p.toLowerCase())) {
                boardA.push(p);
            }
        }
        const boardB = secondBoardCards.slice(0, len);
        const evalSt = len === 3 ? 'flop' : len === 4 ? 'turn' : 'river';
        try {
            const evalA = evaluateTrainingSpotWithHorseBrain({
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: evalSt,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || 'BB',
                heroCards,
                boardCards: boardA,
                potSizeBb: Math.max(6, Number(pot) || 24),
                facingBetBb: 0,
                effectiveStackBb: Math.max(10, Number(heroStack) || 100),
            });
            const evalB = evaluateTrainingSpotWithHorseBrain({
                gameId: gameId || 'cash-002',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: evalSt,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || 'BB',
                heroCards,
                boardCards: boardB,
                potSizeBb: Math.max(6, Number(pot) || 24),
                facingBetBb: 0,
                effectiveStackBb: Math.max(10, Number(heroStack) || 100),
            });
            const scoreA = Number(evalA?.handScore ?? evalA?.brainEvaluation?.handScore ?? 55);
            const scoreB = Number(evalB?.handScore ?? evalB?.brainEvaluation?.handScore ?? 52);
            const scoopStatus = scoreA >= 60 && scoreB >= 60
                ? 'Two-Board Scoop Favorite'
                : (scoreA >= 55 || scoreB >= 55)
                    ? 'One-Board Lock · Split Chop'
                    : 'Defensive Split Chop';
            return {
                boardA,
                boardB,
                scoreA,
                scoreB,
                catA: evalA?.madeHandCategory || evalA?.brainEvaluation?.madeHandCategory || 'Top Board Made Hand',
                catB: evalB?.madeHandCategory || evalB?.brainEvaluation?.madeHandCategory || 'Bottom Board Made Hand',
                recA: evalA?.recommendedAction || 'Bet 50% Pot',
                recB: evalB?.recommendedAction || 'Check',
                scoopStatus,
            };
        } catch {
            return {
                boardA,
                boardB,
                scoreA: 62,
                scoreB: 58,
                catA: 'Top Board Pair',
                catB: 'Bottom Board Draw',
                recA: 'Bet 50% Pot',
                recB: 'Check',
                scoopStatus: 'One-Board Lock · Split Chop',
            };
        }
    }, [visibleBoard, heroCards, secondBoardCards, gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, heroPosition, villainPosition, pot, heroStack]);

    const clubArenaParityState = useMemo(() => {
        const callBb = Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0);
        const basePotBb = Math.max(1.5, Number(pot) || 6.5);
        try {
            const pState = computeClubArenaParityState({
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                street: activeNormalizedStreet,
                potBb: basePotBb,
                heroPosition: heroPosition || 'BTN',
                heroStackBb: Number(heroStack) || 100,
                heroCommittedBb: Number(scenario?.heroCommittedBb || 0),
                facingBetBb: callBb,
                previousBetBb: Number(scenario?.previousBetBb || 0),
                lastFullRaiseIncrementBb: scenario?.lastFullRaiseIncrementBb ?? null,
                heroAlreadyActedOnStreet: Boolean(scenario?.heroAlreadyActedOnStreet),
                seats: scenario?.seats || null,
                stakes: scenario?.stakes || trainerConfig?.stakes,
            });
            return {
                ...pState,
                potState: {
                    mainPotBb: pState.mainPotBb ?? basePotBb,
                    sidePots: Array.isArray(pState.sidePots) ? pState.sidePots : [],
                },
                disabledRaiseReason: !pState.reopensAction
                    ? 'Locked (Call Or Fold Only)'
                    : pState.raiseCapReached
                        ? 'Cap Reached (Call Or Fold Only)'
                        : 'Open',
            };
        } catch {
            return {
                reopensAction: true,
                mainPotBb: basePotBb,
                sidePots: [],
                potState: { mainPotBb: basePotBb, sidePots: [] },
                disabledRaiseReason: 'Open',
            };
        }
    }, [activeNormalizedVariant, activeBettingStructure, activeGameFormat, activeNormalizedStreet, pot, heroPosition, heroStack, scenario, trainerConfig?.stakes]);

    const [continuousSessionMode, setContinuousSessionMode] = useState(true);
    const [dealerButtonSeat, setDealerButtonSeat] = useState('BTN');
    const [handHistoryDrawerOpen, setHandHistoryDrawerOpen] = useState(false);
    const [sessionHandHistoryLog, setSessionHandHistoryLog] = useState(() => [
        {
            handId: 'hand-1',
            variant: 'nlh',
            street: 'flop',
            position: 'BTN',
            heroCards: ['As', 'Ks'],
            boardCards: ['Qh', 'Jd', '4c'],
            potBb: 6.5,
            recommendedAction: 'Bet 67% Pot',
        },
    ]);

    useEffect(() => {
        const hId = String(question?.id || question?.scenario?.id || `hand-${questionNumber || 1}`);
        const entry = {
            handId: hId,
            variant: activeNormalizedVariant,
            street: continuedStreet || activeNormalizedStreet,
            position: String(heroPosition || dealerButtonSeat || 'BTN'),
            heroCards: Array.isArray(heroCards) && heroCards.length > 0 ? heroCards : ['As', 'Ks'],
            boardCards: Array.isArray(visibleBoard) ? visibleBoard : [],
            potBb: Math.max(1.5, Number(pot) || 6.5),
            recommendedAction: String(brainSpotEvaluation?.recommendedAction || 'Check'),
        };
        setSessionHandHistoryLog((prev) => {
            const filtered = (Array.isArray(prev) ? prev : []).filter((item) => item.handId !== hId);
            return [entry, ...filtered].slice(0, 25);
        });
    }, [question?.id, question?.scenario?.id, questionNumber, activeNormalizedVariant, continuedStreet, activeNormalizedStreet, heroPosition, dealerButtonSeat, heroCards, visibleBoard, pot, brainSpotEvaluation?.recommendedAction]);

    const handleToggleContinuousSession = useCallback(() => {
        setContinuousSessionMode((prev) => !prev);
        soundManager?.play('check');
    }, []);

    const handleRotateDealerButton = useCallback(() => {
        const ringOrder = activeGameFormat === 'hu'
            ? ['BTN', 'BB']
            : activeGameFormat === 'spins'
                ? ['BTN', 'SB', 'BB']
                : ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'];
        setDealerButtonSeat((prev) => {
            const idx = ringOrder.indexOf(prev);
            return ringOrder[(idx + 1) % ringOrder.length] || 'BTN';
        });
        soundManager?.play('deal');
    }, [activeGameFormat]);

    const handleToggleHandHistoryDrawer = useCallback(() => {
        setHandHistoryDrawerOpen((prev) => !prev);
    }, []);

    // ═══ PHASE 13: 20-POINT TRUE 1:1 CLUB ARENA CLONE PARITY STATE & COMPUTATIONS ═══
    // Item 1: Sequential Pre-Decision Villain Action Choreography (useMemo placed after actionHistory declaration below)
    const [choreographyFastForward, setChoreographyFastForward] = useState(false);

    // Item 2 & 16: Full-Hand Live Playthrough Mode (Coach After Hand) & Street-Rewind Line Branch Sandbox
    const [coachingTimingMode, setCoachingTimingMode] = useState('immediate'); // 'immediate' | 'end_of_hand'
    const [activeLineBranch, setActiveLineBranch] = useState('aggressive_line');
    const [rewoundStreetTarget, setRewoundStreetTarget] = useState('flop');
    const [activeBranchReplay, setActiveBranchReplay] = useState(null);
    const handleToggleCoachingTiming = useCallback(() => {
        setCoachingTimingMode((prev) => (prev === 'immediate' ? 'end_of_hand' : 'immediate'));
        soundManager?.play('check');
    }, []);

    // Item 3: On-Felt All-In Equity % Seat Badges & Interactive All-In Insurance EV Calculator
    const [insuranceDecisionChoice, setInsuranceDecisionChoice] = useState('decline'); // 'accept' | 'decline'
    // Item 5: Seat-Anchored Club Arena SpadeConsole HUD Popover
    const [activeHudSeatPosition, setActiveHudSeatPosition] = useState(null);
    const [villainColorTag, setVillainColorTag] = useState('cyan');
    // Item 6: On-Felt Rabbit Hunting (`boardForRabbitReveal`)
    const [rabbitHuntRevealed, setRabbitHuntRevealed] = useState(false);
    // Item 7: Live Pre-Action Checkboxes (`PreActionBar`)
    const [armedPreAction, setArmedPreAction] = useState(null); // null | 'check_fold' | 'check' | 'call_current' | 'call_any'
    // Item 9: Card Presentation & Interactive River Card Corner-Squeeze Mode
    const [cardPresentationMode, setCardPresentationMode] = useState('standard'); // 'standard' | 'dramatic_peel' | 'corner_squeeze'
    const [riverCardSqueezed, setRiverCardSqueezed] = useState(false);
    // Item 10: Fixed-Limit & PLO8 Half-Kill (1.5x) & Full-Kill (2.0x) Pot Mechanics
    const [killPotMode, setKillPotMode] = useState('off'); // 'off' | 'half_kill' | 'full_kill'
    const handleCycleKillPotMode = useCallback(() => {
        const order = ['off', 'half_kill', 'full_kill'];
        setKillPotMode((prev) => order[(order.indexOf(prev) + 1) % order.length] || 'off');
        soundManager?.play('chip');
    }, []);
    const killPotState = useMemo(
        () => computeKillPotEscalation({
            killMode: killPotMode,
            consecutiveWins: streak || 0,
            previousPotWonBb: Math.max(1.5, Number(pot) || 6.5),
            street: activeNormalizedStreet,
        }),
        [killPotMode, streak, pot, activeNormalizedStreet],
    );

    // Item 11: Visual Seat-Pod Action Clock Ring & +15s Time-Bank Reserve Chips
    const [timebankReserveChips, setTimebankReserveChips] = useState(3);
    const handleUseTimebankChip = useCallback(() => {
        setTimebankReserveChips((prev) => {
            if (prev <= 0) return 0;
            setShotClockRemaining((clock) => clock + 15);
            soundManager?.play('chip');
            return prev - 1;
        });
    }, []);

    // Item 12: Canonical 5-Skin Club Arena Felt Registry & 3 Card-Back Styles
    const [cardBackStyle, setCardBackStyle] = useState('crest');
    const handleCycleCardBackStyle = useCallback(() => {
        const ids = CLUB_ARENA_CARD_BACKS.map((b) => b.id);
        setCardBackStyle((prev) => ids[(ids.indexOf(prev) + 1) % ids.length] || 'crest');
        soundManager?.play('deal');
    }, []);
    const activeSkinInfo = useMemo(
        () => CLUB_ARENA_TABLE_SKINS.find((s) => s.id === feltTheme) || CLUB_ARENA_TABLE_SKINS[0],
        [feltTheme],
    );
    const activeCardBackInfo = useMemo(
        () => CLUB_ARENA_CARD_BACKS.find((b) => b.id === cardBackStyle) || CLUB_ARENA_CARD_BACKS[0],
        [cardBackStyle],
    );

    // Item 13: Deterministic `HeroActedFence` Double-Tap & Street-Transition Action Lock
    const [heroFenceArmedAtMs, setHeroFenceArmedAtMs] = useState(0);
    const [heroFenceDecisionKey, setHeroFenceDecisionKey] = useState('');

    // Item 14: 3-Mode Realism HUD Switcher (`live_pure` | `assisted_math` | `coach_hint`)
    const [realismHudMode, setRealismHudMode] = useState('assisted_math');
    const handleCycleRealismHudMode = useCallback(() => {
        const order = ['live_pure', 'assisted_math', 'coach_hint'];
        setRealismHudMode((prev) => order[(order.indexOf(prev) + 1) % order.length] || 'assisted_math');
        soundManager?.play('check');
    }, []);

    // Item 15: Multi-Way (2-Way, 3-Way, 4-Way) Postflop Pot Support
    const [multiwayActiveCount, setMultiwayActiveCount] = useState(2);
    const handleCycleMultiwayCount = useCallback(() => {
        const order = [2, 3, 4];
        setMultiwayActiveCount((prev) => order[(order.indexOf(prev) + 1) % order.length] || 2);
        soundManager?.play('deal');
    }, []);
    const multiwaySpotEval = useMemo(
        () => evaluateMultiwayPostflopSpot({
            gameId: gameId || 'cash-005',
            variant: activeNormalizedVariant,
            bettingStructure: activeBettingStructure,
            format: activeGameFormat,
            street: activeNormalizedStreet === 'preflop' ? 'flop' : activeNormalizedStreet,
            activePlayerCount: multiwayActiveCount,
            heroCards,
            boardCards: visibleBoard.length >= 3 ? visibleBoard : ['Qs', '8s', '3d'],
            potSizeBb: Math.max(1.5, Number(pot) || 6.5),
            facingBetBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0),
            effectiveStackBb: Math.max(10, Number(heroStack) || 100),
            heroPosition: heroPosition || 'BTN',
            villainPosition: villainPosition || 'BB',
        }),
        [gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, activeNormalizedStreet, multiwayActiveCount, heroCards, visibleBoard, pot, scenario, heroStack, heroPosition, villainPosition],
    );

    // Item 17: Club Arena Fold Protection Modal (`toCall === 0`)
    const [foldProtectionEnabled, setFoldProtectionEnabled] = useState(true);
    const [foldProtectionPendingOptionId, setFoldProtectionPendingOptionId] = useState(null);
    const foldProtectionCheck = useMemo(
        () => shouldInterceptFreeCheckFold({
            actionType: 'fold',
            toCallBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0),
            foldProtectionEnabled,
        }),
        [scenario?.villainBet, scenario?.toCall, foldProtectionEnabled],
    );

    // Item 18: "⚡ Lightning Next Hand" Fast-Fold Zoom Mode
    const [lightningZoomCount, setLightningZoomCount] = useState(0);
    const handleLightningNextHand = useCallback(() => {
        setLightningZoomCount((prev) => prev + 1);
        setRabbitHuntRevealed(false);
        setArmedPreAction(null);
        setFoldProtectionPendingOptionId(null);
        handleRotateDealerButton();
        if (typeof onNextHand === 'function' && showFeedback) {
            onNextHand();
        }
    }, [handleRotateDealerButton, onNextHand, showFeedback]);

    // Item 19: Continuous Session Stack Drift & Practice Auto Top-Up to 100 BB
    const [autoTopUpEnabled, setAutoTopUpEnabled] = useState(true);
    const practiceStackReloadState = useMemo(
        () => computePracticeStackReload({
            currentStackBb: Math.max(20, Number(heroStack) || 100),
            targetTopUpBb: 100,
            autoTopUpEnabled,
            handDeltaBb: showFeedback ? (Number(evLoss) > 0 ? -Number(evLoss) : 2.5) : 0,
        }),
        [heroStack, autoTopUpEnabled, showFeedback, evLoss],
    );

    // Item 20: Club Arena BBJ / Diamond Jackpot Mini-Plate Header & Mobile Haptics
    const [bbjPlateVisible, setBbjPlateVisible] = useState(true);
    const bbjPoolAmount = useMemo(() => 142850 + ((questionNumber || 1) * 125), [questionNumber]);

    const preActionStatus = useMemo(
        () => evaluatePreActionSelection({
            selectedPreAction: armedPreAction,
            toCallBb: Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0),
            previousToCallBb: Math.max(0, Number(scenario?.previousBetBb) || 0),
        }),
        [armedPreAction, scenario?.villainBet, scenario?.toCall, scenario?.previousBetBb],
    );

    const heroActedFenceStatus = useMemo(
        () => evaluateHeroActedFence({
            fenceArmedAtMs: heroFenceArmedAtMs,
            fenceDecisionKey: heroFenceDecisionKey,
            currentDecisionKey: `${questionNumber}:${currentStreet}`,
        }),
        [heroFenceArmedAtMs, heroFenceDecisionKey, questionNumber, currentStreet],
    );

    const variantPrefetchCacheRef = useRef({});
    const prefetchedVariantsSummary = useMemo(() => {
        const allVariants = ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'];
        const sampleBoard = visibleBoard.length >= 3 ? visibleBoard.slice(0, 5) : ['Qh', 'Jd', '4c'];
        const usedBoard = new Set(sampleBoard.map((c) => String(c).toLowerCase()));
        const deckPool = ['As', 'Ks', '2d', '3h', 'Ts', '9s', '8h', '7d', 'Ac', 'Kc', 'Qd', 'Jc'];
        for (const v of allVariants) {
            const count = v === 'plo6' ? 6 : v === 'plo5' ? 5 : (v === 'plo4' || v === 'plo8') ? 4 : 2;
            const hole = [];
            for (const c of [...(heroCards || []), ...deckPool]) {
                if (hole.length >= count) break;
                const low = String(c).toLowerCase();
                if (!usedBoard.has(low) && !hole.some((h) => String(h).toLowerCase() === low)) {
                    hole.push(c);
                }
            }
            const cacheKey = `${v}|${activeGameFormat}|${activeNormalizedStreet}|${hole.join('')}|${sampleBoard.join('')}`;
            if (!variantPrefetchCacheRef.current[cacheKey]) {
                try {
                    variantPrefetchCacheRef.current[cacheKey] = evaluateTrainingSpotWithHorseBrain({
                        gameId: gameId || 'cash-002',
                        variant: v,
                        bettingStructure: v === 'nlh' ? 'no_limit' : 'pot_limit',
                        format: activeGameFormat,
                        street: sampleBoard.length === 4 ? 'turn' : sampleBoard.length === 5 ? 'river' : 'flop',
                        heroPosition: heroPosition || 'BTN',
                        villainPosition: villainPosition || 'BB',
                        heroCards: hole,
                        boardCards: sampleBoard,
                        potSizeBb: Math.max(1.5, Number(pot) || 6.5),
                        facingBetBb: 0,
                        effectiveStackBb: Math.max(10, Number(heroStack) || 100),
                    });
                } catch {
                    variantPrefetchCacheRef.current[cacheKey] = { recommendedAction: 'Check', variant: v };
                }
            }
        }
        return allVariants.join(',');
    }, [visibleBoard, heroCards, activeGameFormat, activeNormalizedStreet, gameId, heroPosition, villainPosition, pot, heroStack]);

    const [duelChallengeCopied, setDuelChallengeCopied] = useState(false);
    const duelChallengeHref = useMemo(
        () => `/hub/training/pvp-lobby?variant=${activeNormalizedVariant}&format=${activeGameFormat}&gameId=${gameId || 'cash-001'}`,
        [activeNormalizedVariant, activeGameFormat, gameId],
    );
    const handleChallengeSpotDuel = useCallback(() => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${duelChallengeHref}` : duelChallengeHref;
                navigator.clipboard.writeText(fullUrl).catch(() => {});
            }
        } catch { /* non-blocking clipboard copy */ }
        setDuelChallengeCopied(true);
        setTimeout(() => setDuelChallengeCopied(false), 2400);
    }, [duelChallengeHref]);

    const [exportedHandHistoryOpen, setExportedHandHistoryOpen] = useState(false);
    const exportedHandHistoryText = useMemo(() => {
        const hId = String(question?.id || question?.scenario?.id || `CA-${questionNumber || 1}`);
        const stLabel = (continuedStreet || activeNormalizedStreet || 'flop').toUpperCase();
        const bCards = (visibleBoard && visibleBoard.length > 0 ? visibleBoard : ['Qh', 'Jd', '4c']).join(' ');
        const hCards = (heroCards && heroCards.length > 0 ? heroCards : ['As', 'Ks']).join(' ');
        return [
            `Smarter.Poker Club Arena Hand #${hId} · ${activeNormalizedVariant.toUpperCase()} (${activeBettingStructure.toUpperCase()}) · ${activeGameFormat.toUpperCase()}`,
            `Table '${gameTitle || 'Club Arena Trainer'}' · Rule: ${activeTableRule.toUpperCase()} · Seat 1 Is The Button (${dealerButtonSeat})`,
            `Hero (${heroPosition || 'BTN'}): [${hCards}] (${heroStack || 100} BB)`,
            `Villain (${villainPosition || 'BB'}): (${villainStack || 100} BB)`,
            `*** ${stLabel} *** [${bCards}] (Pot: ${Math.max(1.5, Number(pot) || 6.5)} BB)`,
            `Recommended Action: ${brainSpotEvaluation?.recommendedAction || 'Check'}`,
        ].join('\n');
    }, [question?.id, question?.scenario?.id, questionNumber, continuedStreet, activeNormalizedStreet, visibleBoard, heroCards, activeNormalizedVariant, activeBettingStructure, activeGameFormat, gameTitle, activeTableRule, dealerButtonSeat, heroPosition, heroStack, villainPosition, villainStack, pot, brainSpotEvaluation?.recommendedAction]);

    const handleExportHandHistory = useCallback(() => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(exportedHandHistoryText).catch(() => {});
            }
        } catch { /* non-blocking clipboard copy */ }
        setExportedHandHistoryOpen((prev) => !prev);
    }, [exportedHandHistoryText]);

    const [activeVillainBucket, setActiveVillainBucket] = useState('two_way_scoop');
    const handleSelectVillainBucket = useCallback((bucketKey) => {
        const allowed = ['nut_high', 'two_way_scoop', 'one_way_overpair', 'missed_bluff'];
        if (allowed.includes(bucketKey)) {
            setActiveVillainBucket(bucketKey);
        }
    }, []);

    const completedFiveCardBoard = useMemo(() => {
        const used = new Set((heroCards || []).map((c) => String(c).toLowerCase()));
        const base = [];
        for (const c of visibleBoard) {
            if (base.length >= 5) break;
            const low = String(c).toLowerCase();
            if (!used.has(low)) {
                used.add(low);
                base.push(c);
            }
        }
        const pad = ['Qh', 'Jd', '4c', '8s', '2d', '7h', '3c', '9d', '5s'];
        for (const p of pad) {
            if (base.length >= 5) break;
            if (!used.has(p.toLowerCase())) {
                used.add(p.toLowerCase());
                base.push(p);
            }
        }
        return base;
    }, [heroCards, visibleBoard]);

    const villainBucketCatalog = useMemo(() => {
        const holeCount = activeNormalizedVariant === 'plo6'
            ? 6
            : activeNormalizedVariant === 'plo5'
                ? 5
                : (activeNormalizedVariant === 'plo4' || activeNormalizedVariant === 'plo8')
                    ? 4
                    : 2;
        const used = new Set([
            ...(heroCards || []).map((c) => String(c).toLowerCase()),
            ...completedFiveCardBoard.map((c) => String(c).toLowerCase()),
        ]);
        const pickFromPool = (pool) => {
            const cards = [];
            for (const c of pool) {
                if (cards.length >= holeCount) break;
                if (!used.has(c.toLowerCase()) && !cards.some((x) => x.toLowerCase() === c.toLowerCase())) {
                    cards.push(c);
                }
            }
            const backup = ['Ad', 'Kd', 'Qd', 'Jd', 'Td', '9d', '8d', '7d', '6d', '5d', '4d', '3d', '2d', 'Ac', 'Kc', 'Qc', 'Jc', 'Tc'];
            for (const c of backup) {
                if (cards.length >= holeCount) break;
                if (!used.has(c.toLowerCase()) && !cards.some((x) => x.toLowerCase() === c.toLowerCase())) {
                    cards.push(c);
                }
            }
            return cards;
        };
        return {
            nut_high: {
                key: 'nut_high',
                label: 'Nut High Value',
                cards: pickFromPool(['Ah', 'Kh', 'Qh', 'Jh', 'Th', '9h', 'As', 'Ks', 'Qs', 'Js']),
                equityPct: 38,
                evDeltaBb: -1.15,
            },
            two_way_scoop: {
                key: 'two_way_scoop',
                label: 'Two-Way Scoop Threat',
                cards: pickFromPool(['Ad', '2d', '3c', 'Kd', 'Qd', '4d', 'Ac', '2c', '3s', 'Ks']),
                equityPct: 46,
                evDeltaBb: -0.45,
            },
            one_way_overpair: {
                key: 'one_way_overpair',
                label: 'One-Way Overpair',
                cards: pickFromPool(['Kc', 'Kd', 'Jh', 'Ts', '9c', '8c', 'Qc', 'Qd', 'Js', 'Td']),
                equityPct: 58,
                evDeltaBb: 0.85,
            },
            missed_bluff: {
                key: 'missed_bluff',
                label: 'Missed Air Bluff',
                cards: pickFromPool(['7c', '6c', '5h', '4s', '9s', '8h', '7d', '6s', '5c', '4h']),
                equityPct: 79,
                evDeltaBb: 2.65,
            },
        };
    }, [activeNormalizedVariant, heroCards, completedFiveCardBoard]);

    const activeVillainHandObj = villainBucketCatalog[activeVillainBucket] || villainBucketCatalog.two_way_scoop;

    const allInEquityOffer = useMemo(
        () => evaluateAllInEquityAndInsuranceOffer({
            variant: activeNormalizedVariant,
            potBb: Math.max(4, Number(pot) || 24),
            heroEquityPct: Number(activeVillainHandObj?.equityPct || 68.4),
            houseMarginPct: 5.0,
        }),
        [activeNormalizedVariant, pot, activeVillainHandObj?.equityPct],
    );

    const rabbitHuntOutcome = useMemo(
        () => resolveRabbitHuntBoard({
            visibleBoardCards: visibleBoard,
            heroCards,
            villainCards: activeVillainHandObj?.cards || [],
            fullCompletedBoard: completedFiveCardBoard,
        }),
        [visibleBoard, heroCards, activeVillainHandObj?.cards, completedFiveCardBoard],
    );

    const fullHandBranchComparison = useMemo(
        () => {
            if (!showFeedback) {
                return {
                    ok: true,
                    variant: activeNormalizedVariant,
                    engineModule: 'holdem-brain.js',
                    streetEvaluations: [],
                    branches: [],
                    branchesMap: {},
                    activeBranch: {
                        key: activeLineBranch,
                        branchId: activeLineBranch,
                        label: 'GTO Aggressive Value / Barrel Line',
                        totalEvBb: 0,
                        evDeltaVsOptimalBb: 0,
                    },
                    optimalTotalEvBb: 0,
                };
            }
            return evaluateFullHandLineAndBranchComparison({
                gameId: gameId || 'cash-005',
                variant: activeNormalizedVariant,
                bettingStructure: activeBettingStructure,
                format: activeGameFormat,
                heroCards,
                fullBoardCards: completedFiveCardBoard,
                heroPosition: heroPosition || 'BTN',
                villainPosition: villainPosition || 'BB',
                basePotBb: Math.max(1.5, Number(pot) || 6.5),
                effectiveStackBb: Math.max(10, Number(heroStack) || 100),
                chosenBranch: activeLineBranch,
            });
        },
        [showFeedback, gameId, activeNormalizedVariant, activeBettingStructure, activeGameFormat, heroCards, completedFiveCardBoard, heroPosition, villainPosition, pot, heroStack, activeLineBranch],
    );

    const handlePlayRewoundBranchOnFelt = useCallback((targetStreetOverride = null, branchOverride = null) => {
        const st = String(targetStreetOverride || rewoundStreetTarget || 'flop').toLowerCase();
        const brId = String(branchOverride || activeLineBranch || 'aggressive_line');
        if (targetStreetOverride) setRewoundStreetTarget(st);
        if (branchOverride) setActiveLineBranch(brId);
        const boardSliceCount = st === 'preflop' ? 0 : st === 'flop' ? 3 : st === 'turn' ? 4 : 5;
        const nextBoard = completedFiveCardBoard.slice(0, boardSliceCount);
        setContinuedBoardCards(nextBoard);
        setContinuationStreetIndex(st === 'preflop' ? 0 : st === 'flop' ? 1 : st === 'turn' ? 2 : 3);
        setContinuedLastAction(`Branch Replay: ${st.toUpperCase()} (${brId})`);
        setActiveBranchReplay({
            street: st,
            branchId: brId,
            boardCards: nextBoard,
            replayedAt: Date.now(),
        });
        answerSubmittedRef.current = false;
        setRetryActive(true);
        setSelectedAnswer(null);
        setFeedbackCollapsed(false);
        soundManager?.play('deal');
        if (onNextHand) {
            onNextHand({ retry: true, retryQuestion: lastQuestionRef.current || question, branchId: brId, street: st });
        }
    }, [rewoundStreetTarget, activeLineBranch, completedFiveCardBoard, onNextHand, question]);

    const showdownOutcome = useMemo(() => {
        const potTotal = Math.max(2, Number(pot) || 6.5);
        const halfCommitment = Number((potTotal / 2).toFixed(2));
        try {
            const res = evaluateShowdownAndAllocatePots({
                variant: activeNormalizedVariant,
                hiLo: activeNormalizedVariant === 'plo8',
                boardCards: completedFiveCardBoard,
                deadPotBb: 0,
                seats: [
                    {
                        seatId: 'HERO',
                        position: String(heroPosition || 'BTN').toUpperCase(),
                        holeCards: heroCards,
                        committedBb: halfCommitment,
                        stackRemainingBb: Math.max(0, (Number(heroStack) || 100) - halfCommitment),
                        folded: false,
                    },
                    {
                        seatId: 'VILLAIN',
                        position: String(villainPosition || 'BB').toUpperCase(),
                        holeCards: activeVillainHandObj.cards,
                        committedBb: halfCommitment,
                        stackRemainingBb: Math.max(0, (Number(villainStack) || 100) - halfCommitment),
                        folded: false,
                    },
                ],
            });
            const heroPayoutBb = Number((res?.payoutsBySeatId?.HERO ?? halfCommitment).toFixed(2));
            const villainPayoutBb = Number((res?.payoutsBySeatId?.VILLAIN ?? (potTotal - heroPayoutBb)).toFixed(2));
            const highWinList = Array.isArray(res?.highWinners) && res.highWinners.length > 0 ? res.highWinners.join(',') : 'HERO';
            const lowWinList = res?.hasQualifyingLow && Array.isArray(res?.lowWinners) && res.lowWinners.length > 0
                ? res.lowWinners.join(',')
                : 'No Qualifying 8-Or-Better Low';
            const heroSeatEval = (res?.evaluatedSeats || []).find((s) => s.seatId === 'HERO');
            const villainSeatEval = (res?.evaluatedSeats || []).find((s) => s.seatId === 'VILLAIN');
            return {
                highWinner: highWinList,
                lowWinner: lowWinList,
                heroPayoutBb,
                villainPayoutBb,
                totalPotBb: potTotal,
                heroHighDesc: heroSeatEval?.highHand?.categoryName || 'Made Hand',
                villainHighDesc: villainSeatEval?.highHand?.categoryName || 'Villain Hand',
                hasQualifyingLow: Boolean(res?.hasQualifyingLow),
                scoopOrSplitLabel: heroPayoutBb >= potTotal - 0.05
                    ? 'Hero Full Scoop'
                    : heroPayoutBb <= 0.05
                        ? 'Villain Full Scoop'
                        : '50/50 Split Pot Allocation',
            };
        } catch {
            return {
                highWinner: 'HERO',
                lowWinner: activeNormalizedVariant === 'plo8' ? 'HERO' : 'No Qualifying 8-Or-Better Low',
                heroPayoutBb: potTotal,
                villainPayoutBb: 0,
                totalPotBb: potTotal,
                heroHighDesc: 'Hero Made Hand',
                villainHighDesc: 'Villain Range Hand',
                hasQualifyingLow: activeNormalizedVariant === 'plo8',
                scoopOrSplitLabel: 'Hero Full Scoop',
            };
        }
    }, [pot, activeNormalizedVariant, completedFiveCardBoard, heroPosition, heroCards, heroStack, villainPosition, activeVillainHandObj.cards, villainStack]);

    const [runItTwiceOpen, setRunItTwiceOpen] = useState(true);
    const handleToggleRunItTwice = useCallback(() => {
        setRunItTwiceOpen((prev) => !prev);
        soundManager?.play('deal');
    }, []);

    const runItTwiceOutcome = useMemo(() => {
        if (!showFeedback) {
            return {
                board1: [],
                board2: [],
                winner1: 'HERO',
                winner2: 'HERO',
                heroPayoutBb: 0,
                allInEvBb: 0,
                varianceSavedBb: 0,
            };
        }
        const basePrefix = visibleBoard.length >= 3 ? visibleBoard.slice(0, 3) : completedFiveCardBoard.slice(0, 3);
        const used = new Set([
            ...(heroCards || []).map((c) => String(c).toLowerCase()),
            ...(activeVillainHandObj.cards || []).map((c) => String(c).toLowerCase()),
            ...basePrefix.map((c) => String(c).toLowerCase()),
        ]);
        const fullDeckPool = [
            'As', 'Ks', 'Qs', 'Js', 'Ts', '9s', '8s', '7s', '6s', '5s', '4s', '3s', '2s',
            'Ah', 'Kh', 'Qh', 'Jh', 'Th', '9h', '8h', '7h', '6h', '5h', '4h', '3h', '2h',
            'Ad', 'Kd', 'Qd', 'Jd', 'Td', '9d', '8d', '7d', '6d', '5d', '4d', '3d', '2d',
            'Ac', 'Kc', 'Qc', 'Jc', 'Tc', '9c', '8c', '7c', '6c', '5c', '4c', '3c', '2c',
        ];
        const remaining = fullDeckPool.filter((c) => !used.has(c.toLowerCase()));
        const needed = Math.max(0, 5 - basePrefix.length);
        const run1Add = remaining.slice(0, needed);
        const run2Add = remaining.slice(needed, needed * 2);
        const board1 = [...basePrefix, ...run1Add].slice(0, 5);
        const board2 = [...basePrefix, ...run2Add].slice(0, 5);
        const totalPot = Math.max(2, Number(pot) || 6.5);
        const halfPot = Number((totalPot / 2).toFixed(2));
        const quarterCommit = Number((halfPot / 2).toFixed(2));
        try {
            const res1 = evaluateShowdownAndAllocatePots({
                variant: activeNormalizedVariant,
                hiLo: activeNormalizedVariant === 'plo8',
                boardCards: board1,
                deadPotBb: 0,
                seats: [
                    { seatId: 'HERO', position: String(heroPosition || 'BTN').toUpperCase(), holeCards: heroCards, committedBb: quarterCommit, stackRemainingBb: 50, folded: false },
                    { seatId: 'VILLAIN', position: String(villainPosition || 'BB').toUpperCase(), holeCards: activeVillainHandObj.cards, committedBb: quarterCommit, stackRemainingBb: 50, folded: false },
                ],
            });
            const res2 = evaluateShowdownAndAllocatePots({
                variant: activeNormalizedVariant,
                hiLo: activeNormalizedVariant === 'plo8',
                boardCards: board2,
                deadPotBb: 0,
                seats: [
                    { seatId: 'HERO', position: String(heroPosition || 'BTN').toUpperCase(), holeCards: heroCards, committedBb: quarterCommit, stackRemainingBb: 50, folded: false },
                    { seatId: 'VILLAIN', position: String(villainPosition || 'BB').toUpperCase(), holeCards: activeVillainHandObj.cards, committedBb: quarterCommit, stackRemainingBb: 50, folded: false },
                ],
            });
            const pay1 = Number((res1?.payoutsBySeatId?.HERO ?? quarterCommit).toFixed(2));
            const pay2 = Number((res2?.payoutsBySeatId?.HERO ?? quarterCommit).toFixed(2));
            const totalHeroRitBb = Number((pay1 + pay2).toFixed(2));
            const allInEvBb = Number(((totalPot * (activeVillainHandObj.equityPct || 50)) / 100).toFixed(2));
            return {
                board1,
                board2,
                winner1: (res1?.highWinners || ['HERO']).join(','),
                winner2: (res2?.highWinners || ['HERO']).join(','),
                heroPayoutBb: totalHeroRitBb,
                allInEvBb,
                varianceSavedBb: Number(Math.abs(totalHeroRitBb - allInEvBb).toFixed(2)),
            };
        } catch {
            return {
                board1,
                board2,
                winner1: 'HERO',
                winner2: 'VILLAIN',
                heroPayoutBb: halfPot,
                allInEvBb: halfPot,
                varianceSavedBb: 0,
            };
        }
    }, [showFeedback, visibleBoard, completedFiveCardBoard, heroCards, activeVillainHandObj, pot, activeNormalizedVariant, heroPosition, villainPosition]);

    // PHASE 5: Adaptive Difficulty Level (computed from session accuracy)
    const computedDifficulty = useMemo(() => {
        const accuracy = questionNumber > 0 ? ((questionNumber - sessionMistakes) / questionNumber) * 100 : 100;
        if (accuracy >= 85) return { label: 'EXPERT', color: 'var(--sp-accent-red)', bg: 'rgba(239,68,68,0.15)' };
        if (accuracy >= 70) return { label: 'HARD', color: '#86daff', bg: 'rgba(249,115,22,0.15)' };
        if (accuracy >= 50) return { label: 'MEDIUM', color: '#86daff', bg: 'rgba(86, 216, 255,0.15)' };
        return { label: 'EASY', color: 'var(--sp-accent-green)', bg: 'rgba(34,197,94,0.15)' };
    }, [questionNumber, sessionMistakes]);

    // Phase 3: Store question for retry + trigger EV popup on feedback
    useEffect(() => {
        if (question && !showFeedback) {
            lastQuestionRef.current = question;
            setRetryActive(false);
        }
    }, [question, showFeedback]);

    // ONE DECISION, ONE KEY.
    //
    // A multi-street hand is a single question asked up to three times: flop,
    // then turn, then river. `questionNumber` advances once per HAND (see the
    // "questionNumber only advances once per hand" note in useGTOTrainer) and
    // the continuation path there calls setCurrentQuestion/setCurrentStreet
    // WITHOUT touching it. So anything keyed on `questionNumber` alone silently
    // skips every street after the first.
    //
    // Measured on production (Blitz 7s, Preflop Blueprint): on the turn of a
    // hand the clock re-armed but expiry never auto-submitted, because
    // `selectedAnswer` still held the flop's answer and the expiry handler is
    // guarded on `!selectedAnswer`. The hand sat there with a dead 0 on the
    // plate and no way to act.
    //
    // This key changes on every DECISION -- new hand or new street -- and is
    // the single reset signal for every per-decision effect below.
    const decisionKey = `${questionNumber}:${currentStreet}:${question?.id || question?.scenario?.id || ''}:${question?._retryCount || 0}`;
    const issuedRngRolls = question?._gradingContext?.rngRolls || null;
    const hasIssuedRngRolls = ['low', 'high'].every((mode) => {
        const roll = Number(issuedRngRolls?.[mode]);
        return Number.isInteger(roll) && roll >= 1 && roll <= 100;
    });

    // TELL THE PLAYER THE DECK IS WORKING.
    //
    // Between the flop and the turn the trainer waits on
    // /api/training/next-street. Measured on production that wait was 17.4s
    // (the route ran a leading-wildcard ILIKE across an 8M-row table -- fixed
    // by idx_ssg_next_street) and NOTHING on the felt changed for its whole
    // duration: the previous, already-graded decision just sat there. GTOW
    // never leaves the table silent across a street boundary.
    //
    // Gated behind a short delay on purpose. With the index in place the deal
    // is usually quick, and an indicator that flashes for 200ms is worse than
    // no indicator at all -- so this only appears once the wait is long enough
    // that a player would otherwise wonder whether the app had stalled.
    const [showDealing, setShowDealing] = React.useState(false);
    useEffect(() => {
        if (!dealingNextStreet) { setShowDealing(false); return undefined; }
        const t = setTimeout(() => setShowDealing(true), 450);
        return () => clearTimeout(t);
    }, [dealingNextStreet]);

    // RNG MODE: Roll BEFORE each decision (GTO Wizard style)
    // The player sees the number and must pick the action whose cumulative
    // frequency range includes that number. e.g., Check 62% = 1-62, Bet 38% = 63-100
    //
    // Keyed on the DECISION, not the hand: GTOW rolls once per decision, and
    // keyed on questionNumber the turn and river of a multi-street hand
    // inherited the flop's roll -- the same number graded against a different
    // street's frequency ranges.
    useEffect(() => {
        if (rngMode && questionNumber && hasIssuedRngRolls) {
            // The server issues both dial rolls with the signed question. A
            // browser-generated number could be changed before persistence;
            // this value is cryptographically bound to the grading receipt.
            setRngRoll(Number(issuedRngRolls[rngHighLow]));
        } else {
            setRngRoll(null);
        }
    }, [rngMode, rngHighLow, decisionKey, questionNumber, hasIssuedRngRolls, issuedRngRolls]);

    // Phase 3: EV popup on answer
    useEffect(() => {
        if (showFeedback && moveClassification) {
            const isGood = moveClassification === 'best' || moveClassification === 'correct';
            setEvPopup({
                value: evLossMeasured && Number.isFinite(evLoss)
                    ? (evLoss > 0 ? `-${evLoss.toFixed(1)}` : '0.0')
                    : '-',
                color: evLossMeasured
                    ? (isGood ? 'var(--sp-accent-green)' : 'var(--sp-accent-red)')
                    : 'var(--sp-fg-muted)',
            });
            const timer = setTimeout(() => setEvPopup(null), 1500);
            return () => clearTimeout(timer);
        }
    }, [showFeedback, moveClassification, evLoss, evLossMeasured]);

    // F8: Sound effects on feedback
    useEffect(() => {
        if (!showFeedback || !moveClassification) return;
        const soundMap = {
            best: 'best', correct: 'correct',
            inaccuracy: 'wrong', wrong: 'wrong', blunder: 'blunder'
        };
        SoundEngine.play(soundMap[moveClassification] || 'wrong');
        // Haptic feedback on mobile for wrong/blunder
        if ((moveClassification === 'wrong' || moveClassification === 'blunder') && typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(moveClassification === 'blunder' ? [100, 50, 100] : [80]);
        }
    }, [showFeedback, moveClassification]);



    // F11: Streak milestone celebrations (enhanced)
    useEffect(() => {
        if (streak > prevStreakRef.current && streak >= 3) {
            // Major milestones: 5, 10, 15, 20 — full celebration overlay
            if (streak >= 5 && streak % 5 === 0) {
                const icons = { 5: 'star', 10: 'diamond', 15: 'crown', 20: 'legend' };
                setStreakCelebration({
                    streak,
                    icon: icons[streak] || 'star',
                });
                SoundEngine.play('level_up');
                // Auto-dismiss after 2.5s
                setTimeout(() => setStreakCelebration(null), 2500);
            } else if (streak % 3 === 0) {
                // Minor milestones: 3, 6, 9, 12 — toast only
                const messages = {
                    3: '3 in a row!',
                    6: '6 streak! On fire!',
                    9: '9 streak! UNSTOPPABLE!',
                    12: '12 streak! LEGENDARY!',
                };
                const msg = messages[streak] || `${streak} streak!`;
                setStreakToast(msg);
                SoundEngine.play('streak');
                setTimeout(() => setStreakToast(null), 2500);
            }
        }
        prevStreakRef.current = streak;
    }, [streak]);

    // Speed tracking: restart the clock on every new decision. Keyed on the
    // hand alone this held the flop's start time through the turn and river,
    // so `elapsed < 5` was never true and the speed bonus could not be earned
    // on any street after the first.
    useEffect(() => {
        answerStartTime.current = Date.now();
        setShowWhyDrawer(false);
        setShowRangeGrid(false);
    }, [decisionKey]);

    const handleAnswer = useCallback((answerId) => {
        if (showFeedback) return;
        setSelectedAnswer(answerId);
        // Speed bonus tracking
        const elapsed = (Date.now() - answerStartTime.current) / 1000;
        if (onAnswer) onAnswer(answerId, { answerTimeSeconds: elapsed });
        try { busEmit('ARENA_HAND_ANSWERED', { answerId, timeSeconds: elapsed, questionNumber, gradingPending: true }); } catch (e) { console.warn('[App] Handled exception:', e); }
    }, [showFeedback, onAnswer, questionNumber]);

    // Phase 25: Keyboard Shortcuts — UNIFIED handler (1-4, F/C/R, Space/Enter, Esc)
    // This is the SINGLE keyboard handler. Do NOT add duplicates.
    // BUG FIX: moved below displayOptions/handleAnswerWithGrouping so keyboard
    // input drives the exact same option list and answer path as the on-screen
    // action buttons (previously it used the raw `options` + handleAnswer).

    // ═══════════════════════════════════════════════════════════════════════
    // (ALL DYNAMIC DATA EXTRACTION moved above — before hooks that use them)
    // ═══════════════════════════════════════════════════════════════════════

    // Play card deal sound when board cards appear (new question)
    const prevQuestionNum = useRef(questionNumber);
    useEffect(() => {
        if (questionNumber !== prevQuestionNum.current) {
            prevQuestionNum.current = questionNumber;
            SoundEngine.play('new_hand');
            soundManager?.play('deal');
            // Reset multi-street tracking for new hand
            prevBoardCardsRef.current = [];
            setNewStreetCardIndex(-1);
            setStreetHistory([]);
            setShowHandSummary(false);
            // NOTE: per-card deal sounds are played by the board cards'
            // onAnimationComplete handler — do NOT schedule them here too.
        }
    }, [question?.gameId, questionNumber]);

    // ═══ MULTI-STREET: Detect street transitions and track new cards ═══
    useEffect(() => {
        if (!isMultiStreetActive) {
            prevBoardCardsRef.current = visibleBoard;
            return;
        }

        const prevCards = prevBoardCardsRef.current;
        const currCards = visibleBoard;

        // Detect if a new card was dealt (board grew by 1 card)
        if (currCards.length > prevCards.length && prevCards.length > 0) {
            const newCardIdx = prevCards.length; // The new card is at this index
            setNewStreetCardIndex(newCardIdx);

            // NOTE: the new card's flip sound plays via onAnimationComplete
            // on the board card itself — no separate scheduler here.

            // Track street history for the progress indicator
            setStreetHistory(prev => {
                const streetName = currCards.length === 4 ? 'turn' : currCards.length === 5 ? 'river' : 'flop';
                // Don't add duplicate entries
                if (prev.some(s => s.street === streetName)) return prev;
                return [...prev, {
                    street: streetName,
                    newCard: currCards[newCardIdx],
                    boardSnapshot: [...currCards],
                }];
            });
        }

        prevBoardCardsRef.current = currCards;
    }, [visibleBoard, isMultiStreetActive]);

    // Fix: synchronous new-street-card detection — track the previous board
    // length (per question) in a ref so the render pass can tell new cards
    // from existing ones without waiting for state to catch up.
    const prevBoardLenRef = useRef({ qn: null, len: 0 });
    useEffect(() => {
        prevBoardLenRef.current = { qn: questionNumber, len: visibleBoard.length };
    }, [questionNumber, visibleBoard]);

    // Track street changes for history
    useEffect(() => {
        if (currentStreet !== prevStreetRef.current && isMultiStreetActive) {
            prevStreetRef.current = currentStreet;
        }
    }, [currentStreet, isMultiStreetActive]);

    // H3: Keyboard shortcut 'M' to cycle through modes
    useEffect(() => {
        const handleModeKey = (e) => {
            if (!isFocused) return;
            if (e.key === 'm' || e.key === 'M') {
                if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
                setActiveMode(prev => {
                    const ids = MODE_TABS
                        .filter(t => showFeedback || (t.id !== 'range' && t.id !== 'strategy'))
                        .map(t => t.id);
                    const idx = ids.indexOf(prev);
                    return ids[(idx + 1) % ids.length];
                });
            }
        };
        window.addEventListener('keydown', handleModeKey);
        return () => window.removeEventListener('keydown', handleModeKey);
    }, [MODE_TABS, showFeedback, isFocused]);

    // Determine player count based on game type.
    //
    // TABLE SIZE IS A PROPERTY OF THE HAND, NOT OF THE VIEWPORT. A
    // `if (feltScale <= 0.65) return 6` cap lived here to stop furniture
    // colliding with the POT pill at 360x640. It was removed, for three
    // reasons:
    //
    //  1. It does not fix the collision. Both SEAT_CONFIGS[9] and
    //     SEAT_CONFIGS[6] put their top row at y = 15%, and potPlacement below
    //     already measures the gap from that same 15% row and re-centres the
    //     pill (splitting the overlap when no gap exists). Dropping three
    //     seats changes nothing the pill reacts to.
    //  2. playerCount is the axis every position table is keyed on.
    //     getHeroSeatIndex's 6-max map has no UTG+1, MP+1 or UTG+2, so an MTT
    //     hand whose hero sits at UTG+1 fell through `?? 0` onto the BTN seat
    //     -- and the dealer button, finding heroSeatIndex === the BTN seat,
    //     went right back onto hero. That is the exact defect fixed in
    //     c2c5cad682, re-introduced by a viewport check.
    //  3. Seats are matched to actionHistory by name. On a 6-seat map an
    //     UTG+1 villain has no seat, so both the villain AND the chips
    //     committedFor() puts in front of him vanish from the felt while the
    //     hand still describes his raise.
    //
    // A 9-max hand renders as 9-max at every size; the clamp in the seat block
    // and potPlacement are what keep it on the felt (scripts/table-geometry-check.js
    // sweeps 360x640 for exactly that).
    const playerCount = useMemo(() => {
        if (activeGameFormat === 'hu') return 2;
        if (activeGameFormat === 'spins') return 3;
        if (activeGameFormat === '9max') return 9;
        if (activeGameFormat === 'cash') return 6;
        if (gameType === 'spins' || gameType === 'sng') return 3;
        if (gameType === 'heads-up' || gameType === 'hu') return 2;
        if (gameType === '6max' || gameType === 'cash') return 6;
        return 9; // Default to 9-max for MTT
    }, [activeGameFormat, gameType]);

    // Get seat configuration
    const seats = SEAT_CONFIGS[playerCount] || SEAT_CONFIGS[9];
    const clubTableBox = useMemo(() => resolveClubArenaTableBox({
        areaWidth: areaBox.w,
        areaHeight: areaBox.h,
        playerCount,
        mobile: isMobile,
    }), [areaBox.w, areaBox.h, playerCount, isMobile]);

    // Find hero seat index based on position
    const heroSeatIndex = getHeroSeatIndex(heroPosition, playerCount);

    // PORTRAITS FOR THIS HAND, hero-relative (entry 0 is hero). Seeded off the
    // question's stable identity -- the same key the board uses for its deal
    // animation -- so one hand always shows one cast: re-renders, the feedback
    // flip, street changes and a remount all reproduce it exactly, and the next
    // question deals a fresh set from the full library.
    const handAvatarKey = question?.id || question?.scenario?.id || `q-${questionNumber || 1}`;
    const seatAvatars = useMemo(
        () => dealSeatAvatars(handAvatarKey, playerCount, heroAvatar),
        [handAvatarKey, playerCount, heroAvatar]
    );

    // Resolve the named villain through the SAME alias-aware mapping as hero
    // so alias positions (MP on 6-max, SB heads-up, LJ, etc.) keep their seat.
    const villainSeatIndex = villainPosition ? getHeroSeatIndex(villainPosition, playerCount) : -1;

    // Button is always at seat 0
    const getButtonSeatIndex = 0;

    // LAW: dealer button seat — hero if hero is on the button, else the named
    // villain if they are, else the layout's BTN seat (seat 0 in all configs).
    const dealerButtonSeatIndex = (() => {
        const hp = (heroPosition || '').toUpperCase().trim();
        if (hp === 'BTN' || hp === 'BUTTON' || hp === 'BTN/SB') return heroSeatIndex;
        const vp = (villainPosition || '').toUpperCase().trim();
        if (vp === 'BTN' || vp === 'BUTTON' || vp === 'BTN/SB') return villainSeatIndex;
        const btnIdx = seats.findIndex(s => (s.name || '').toUpperCase().startsWith('BTN'));
        if (btnIdx >= 0) return btnIdx;
        // The rendered ring is HERO-RELATIVE, so index 0 means "hero has the
        // button", not "unknown". When hero's position is known and is not the
        // button, refuse to guess. A missing marker is more honest than one on
        // the wrong player.
        if (hp) return -1;
        return 0;
    })();

    // GTOW parity #17 — every seat shows a REAL stack, never a fabricated one.
    //
    // This used to be `heroStack + ((seed % 40) - 20)`, a hash of the question
    // number giving each unnamed seat a different depth within ±20BB. That was
    // wrong twice over. First, it was invented data rendered with the same
    // authority as the scenario's own numbers, so a player reading the table to
    // judge fold equity was reading noise. Second — and worse — it contradicted
    // the solve the question came from: a solver tree is built at ONE stack
    // depth, so in the spot being trained every seat is at that depth by
    // construction. A table showing 87BB, 104BB and 119BB is depicting a
    // situation the solution does not describe.
    //
    // The honest render is the depth the solve assumes. That also makes the
    // seats agree with the SPR readout, which has always been computed from
    // effective stack rather than from these per-seat numbers.
    const tableStackDepth = useMemo(
        () => Math.max(1, Math.round(heroStack || 100)),
        [heroStack]
    );

    // GAP-6: Effective stack — uses the scenario's real villain stack (falls
    // back to heroStack) instead of fabricating per-seat stacks, so SPR math
    // matches the stacks actually rendered on the table.
    const effectiveStack = useMemo(() => {
        return Math.min(heroStack, villainStack || heroStack);
    }, [heroStack, villainStack]);

    // GAP-2: SPR calculation
    const spr = useMemo(() => {
        if (pot <= 0) return null;
        return (effectiveStack / pot).toFixed(1);
    }, [effectiveStack, pot]);

    // GAP-2: Pot odds calculation
    const potOdds = useMemo(() => {
        if (pot <= 0) return null;
        // Find if there's a call option
        const callOpt = options.find(o => /call/i.test(o.text || ''));
        if (!callOpt) return null;
        const callMatch = (callOpt.text || '').match(/(\d+\.?\d*)/);
        if (!callMatch) return null;
        const callSize = parseFloat(callMatch[1]);
        if (callSize <= 0) return null;
        return Math.round((callSize / (pot + callSize)) * 100);
    }, [pot, options]);

    // GAP-1: Parse action history from scenario
    const actionHistory = useMemo(() => {
        const scen = question?.scenario || {};
        const actions = scen.actionHistory || scen.actions || scen.preflop_actions || [];
        if (Array.isArray(actions) && actions.length > 0) return actions;
        // Build from available data
        const built = [];
        if (villainAction) {
            // roadmap #14 -- carry the SIZE, not just the sentence. committedFor
            // reads `amount` first and only then falls back to the first number
            // in the action text; `action` is prose ("CO bets into BTN") and has
            // no number in it, so without this every seat committed 0 and the
            // chip badge never drew. Facing amount and chips already committed
            // diverge after a re-raise: committedFor consumes TOTALS-TO, so use
            // the exact current-street total when the solver supplies it.
            const bet = Number(scen.villainCommittedTotal ?? scen.villainBet) || 0;
            built.push(bet > 0
                ? { position: villainPosition, action: villainAction, amount: bet }
                : { position: villainPosition, action: villainAction });
        }
        return built;
    }, [question?.scenario, villainAction, villainPosition]);

    const actionChoreography = useMemo(() => {
        const callBb = Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0);
        return buildPreDecisionActionChoreography({
            format: activeGameFormat,
            street: activeNormalizedStreet,
            heroPosition: heroPosition || 'BTN',
            villainPosition: villainPosition || 'BB',
            facingBetBb: callBb,
            potBb: Math.max(1.5, Number(pot) || 6.5),
            actionHistory,
        });
    }, [activeGameFormat, activeNormalizedStreet, heroPosition, villainPosition, scenario, pot, actionHistory]);

    // The solver mix for THIS decision.
    //
    // The `gtoFrequencies` prop is `useGTOTrainer.lastGTOFrequencies`, which is
    // written at GRADE time and never cleared. Before this question is answered
    // it therefore still holds the PREVIOUS decision's mix -- and on a
    // multi-street hand, every street after the flop reads the flop's. That is
    // not a display nit: `rngRanges` -> `rngTargetAction` -> `effectiveCorrectAnswer`
    // is built from this value, so RNG mode rolled against the previous
    // decision's frequency bands and GRADED against the resulting action.
    // Study mode ("GTO frequencies shown before you answer") printed the same
    // stale numbers as this spot's solver output.
    //
    // The question carries its own mix and get-question.js:610 guarantees the
    // key is populated, so prefer it and fall back only when it is genuinely
    // absent. The trainer now also clears the stale state on every new
    // decision; both halves are wanted, because either one alone leaves a hole
    // if a caller mounts this table without the other.
    const computedFrequencies = useMemo(() => {
        const own = question?.gtoFrequencies;
        if (own && Object.keys(own).length > 0) return own;
        if (gtoFrequencies) return gtoFrequencies;
        // A blind delivery intentionally has no answer key or solver mix. Do
        // not fabricate one from a fallback answer: it both hints the result
        // and lets pre-answer UI diverge from the server verdict.
        return {};
    }, [question, gtoFrequencies]);

    // ═══ RANGE MODE MATRIX (GTOW parity #35) ═══
    // The Range tab needs a per-HAND matrix, which only the solver's
    // rawFrequencies carries. `computedFrequencies` is a per-ACTION summary for
    // the current hand only and can never fill a 13x13 grid — feeding it to
    // RangeGrid is what left the matrix blank. Prefer the live question's
    // matrix; fall back to the answered-question snapshot so the tab keeps
    // working through feedback.
    //
    // GTOW parity #36: the info panels used to be gated on `!showFeedback`, so
    // Range/Strategy vanished the instant you acted — exactly the moment a
    // player wants to compare what they did against the solver. They now stay
    // mounted through feedback, which means they must read the ANSWERED
    // question, not the live prop (the parent may already have swapped in the
    // preloaded next hand). Same rule as `fq` further down.
    const infoPanelQuestion = showFeedback ? getFeedbackQuestion() : question;
    const solverFrequencyVerified = showFeedback
        ? (infoPanelQuestion?.solverVerified === true || isVerifiedSolverQuestion(infoPanelQuestion))
        : question?._gradingContext?.solverEvidenceAvailable === true;
    const strategyMix = measuredActionFrequencies(infoPanelQuestion, showFeedback && solverFrequencyVerified);
    const rngAvailable = solverFrequencyVerified && hasIssuedRngRolls;

    useEffect(() => {
        if (!rngAvailable && rngMode) setRngMode(false);
    }, [rngAvailable, rngMode]);

    const rangeModeGrid = useMemo(() => {
        const raw = infoPanelQuestion?.rawFrequencies
            || infoPanelQuestion?.scenario?.rawFrequencies
            || infoPanelQuestion?.gtoData?.rawFrequencies
            || null;
        const gridData = buildRangeGridData(raw);
        const actionPresentation = buildRangeActionPresentation(
            infoPanelQuestion?.solverPolicy,
            raw,
        );
        if (!gridData || !actionPresentation) return null;
        const cards = infoPanelQuestion?.heroCards
            || infoPanelQuestion?.cards
            || heroCards;
        return {
            gridData,
            actions: rangeGridActions(raw),
            actionPresentation,
            heroHand: handNotationFromCards(cards),
            // Per-hand EVs for the Range tab's overlay. RangeGrid has accepted
            // `handEVs` / `showEVOverlay` since it was written and this call
            // site passed neither, so the per-cell EV numbers and the EV row in
            // the hand-detail popup have never rendered once. The data was
            // three lines away the whole time -- get-question.js populates
            // evData.handEVs from the solver's hand_evs.
            handEVs: infoPanelQuestion?.evData?.handEVs
                || infoPanelQuestion?.handEVs
                || null,
        };
    }, [infoPanelQuestion, heroCards]);

    // ═══ HAND-CLASS STRATEGY (GTOW parity #36) ═══
    // The Strategy tab showed a flat per-action split for hero's ONE hand,
    // which the felt already tells you. GTOW's Strategy tab answers the
    // range-level question: what does each CLASS of hand do here. Same
    // rawFrequencies matrix the Range tab renders, grouped by what each class
    // is on this board.
    const handClassStrategy = useMemo(() => {
        if (!rangeModeGrid) return null;
        const board = infoPanelQuestion?.scenario?.board
            || infoPanelQuestion?.boardCards
            || boardCards
            || [];
        try {
            return aggregateByHandClass(rangeModeGrid.gridData, rangeModeGrid.actions, board);
        } catch (err) {
            console.warn('[UDT] hand-class aggregation failed:', err.message);
            return null;
        }
    }, [rangeModeGrid, infoPanelQuestion, boardCards]);

    const rangeClassification = useMemo(() => {
        if (!rangeModeGrid) return null;
        const board = infoPanelQuestion?.scenario?.board
            || infoPanelQuestion?.boardCards
            || boardCards
            || [];
        try {
            return buildClassificationData(rangeModeGrid.gridData, board);
        } catch (err) {
            console.warn('[UDT] classification build failed:', err.message);
            return null;
        }
    }, [rangeModeGrid, infoPanelQuestion, boardCards]);

    // Options + frequencies the Strategy panel draws, snapshot-aware for the
    // same reason as above.
    const panelStrategy = useMemo(() => {
        const opts = Array.isArray(infoPanelQuestion?.options) && infoPanelQuestion.options.length > 0
            ? infoPanelQuestion.options
            : options;
        const freqs = (showFeedback && infoPanelQuestion?.gtoFrequencies)
            ? infoPanelQuestion.gtoFrequencies
            : computedFrequencies;
        return { options: opts, frequencies: freqs };
    }, [infoPanelQuestion, options, computedFrequencies, showFeedback]);

    // The server has already validated and checksum-bound the canonical policy
    // before stripping its answer-bearing distribution from the public payload.
    // Render the resulting public classification string. Passing the sanitized
    // question back through structural policy validation would necessarily
    // downgrade every legitimate signed question because the private policy is
    // intentionally absent before the player answers.
    // Snapshot-aware for the same reason as panelStrategy: through feedback the
    // parent may already have swapped in the preloaded next hand.
    const frequencySource = useMemo(() => {
        return trainingSourcePresentation(infoPanelQuestion?.sourceClassification);
    }, [infoPanelQuestion]);

    // ═══ DIFFICULTY MODE GROUPING (GTO Wizard Simple/Grouped/Standard) ═══
    // GTOW parity #21: `difficultyMode` is only ever set by TrainerConfigModal.
    // The SessionSetupModal path sets `difficulty` in the UI vocabulary
    // (beginner/standard/expert), which used to fall straight through to
    // 'standard' here — so the table rendered exact solver sizings no matter
    // which tier the player picked. Translate before use.
    const activeDifficultyMode = toEngineDifficulty(
        trainerConfig?.difficultyMode || trainerConfig?.difficulty
    );

    // ●●● ONE remapper per question, not two. ●●●
    // useGTOTrainer.applyDifficultyToQuestion already collapses the action set
    // for Simple and Grouped, aggregating frequencies and per-action EVs onto
    // the new ids and remapping the answer key -- with a fail-safe that serves
    // the question UNSIMPLIFIED rather than unwinnable. It stamps the question
    // with `_difficultyApplied` when it does.
    //
    // This table then ran `groupActions` over that OUTPUT, a second collapse of
    // an already-collapsed set, and the two disagreed about vocabulary: the
    // hook emits `fold`/`check`/`bet`, the grouper knew only `f`/`x`/`b33`. The
    // hook's fail-safe cannot protect against a remap that happens after it
    // returns, so a spot whose answer was Check or Fold arrived on the felt
    // with no button for it. Re-grouping is now skipped when the question has
    // already been through the hook; the felt renders exactly what the hook
    // produced.
    // Every authenticated delivery is transformed and signed on the server.
    // `_difficultyApplied` is intentionally stripped with the rest of the
    // private underscore metadata, so the public signed difficulty mode is the
    // durable marker. Re-grouping that already-transformed option list can
    // remove Check/Fold and make the server-canonical answer unclickable.
    const difficultyAlreadyApplied = Boolean(
        question?._gradingContext?.difficultyMode || question?._difficultyApplied
    );
    const groupingMode = difficultyAlreadyApplied
        ? DIFFICULTY_MODES.STANDARD
        : activeDifficultyMode;
    const { groupedOptions: displayOptions, frequencyMap: displayFrequencies, actionMapping: difficultyActionMapping } = useMemo(() => {
        // BUG FIX (TRAIN-ACTIONS-COUNT-1): the source-of-truth `options` array
        // sometimes arrives with only 2 entries (e.g. ["BET 16%", "CHECK"]) on
        // a postflop spot where ≥4 actions should be available. That happens
        // because the question pipeline pre-trims options by EV or frequency.
        // The fix: if we are in 'standard' difficulty mode AND the spot is not
        // a binary push/fold drill, top-up displayOptions from
        // computedFrequencies (highest-frequency missing actions first) until
        // we have at least 4 buttons. Binary spots (push/fold short-stack
        // trainers) are detected and left at 2 buttons.
        const grouped = groupActions(
            options,
            computedFrequencies,
            groupingMode,
            Number(question?.scenario?.pot) || null
        );
        if (groupingMode !== 'standard') return grouped;
        // The top-up below exists to reach four EXACT-sizing buttons. A
        // question the hook already collapsed has the button count its mode
        // asks for; padding it back to four would re-introduce the sizings the
        // player chose to hide.
        if (difficultyAlreadyApplied) return grouped;
        if (!grouped.groupedOptions || grouped.groupedOptions.length >= 4) return grouped;

        // Detect a binary-action spot: only push (allin / 'p') and fold are
        // present in either the existing options or the GTO frequency map.
        const isBinary = (() => {
            const ids = new Set();
            (grouped.groupedOptions || []).forEach(o => ids.add(String(o.id || o).toLowerCase()));
            Object.keys(computedFrequencies || {}).forEach(k => ids.add(String(k).toLowerCase()));
            const allowed = new Set(['allin', 'p', 'push', 'f', 'fold']);
            // Binary if every present id is in {push, fold} AND we have at most 2 distinct ids.
            for (const id of ids) { if (!allowed.has(id)) return false; }
            return ids.size > 0 && ids.size <= 2;
        })();
        if (isBinary) return grouped;

        // Pad: take any action from `options` that wasn't included in groupedOptions
        // first (preserves question-supplied labels), then top up from computedFrequencies
        // sorted by descending frequency. Stop at 4.
        const presentIds = new Set((grouped.groupedOptions || []).map(o => String(o.id || o).toLowerCase()));
        const padded = [...grouped.groupedOptions];
        const freqMap = { ...grouped.frequencyMap };
        const mapping = { ...grouped.actionMapping };

        // Phase 1: pull more from `options` if any are missing
        if (Array.isArray(options)) {
            for (const opt of options) {
                if (padded.length >= 4) break;
                const id = String(opt.id || opt).toLowerCase();
                if (presentIds.has(id)) continue;
                presentIds.add(id);
                padded.push(typeof opt === 'object' ? opt : { id: opt, text: String(opt) });
                const f = computedFrequencies?.[id] ?? computedFrequencies?.[opt?.id] ?? 0;
                freqMap[opt.id || id] = f;
                mapping[opt.id || id] = [opt.id || id];
            }
        }

        // Phase 2: still short — pull from the SOLVER's frequency map, sorted by
        // freq desc.
        //
        // GTOW parity #20: this phase used to run against `computedFrequencies`,
        // which falls back to simulateGTOFrequencies() when the question carries
        // no solver data. That invented buttons for actions the solver never
        // returned, then graded the player against them. Padding is now gated on
        // real solver frequencies (`gtoFrequencies`) being present — with no
        // solver data we show exactly the actions the question supplied, which
        // is what GTO Wizard does.
        //
        // It also pushed `text: actionId`, so the padded button read "b33"
        // instead of "Bet 33%". Labels now go through the same formatter the
        // rest of the table uses.
        if (padded.length < 4 && gtoFrequencies) {
            const ranked = Object.entries(gtoFrequencies)
                .filter(([k, v]) => v > 0 && !presentIds.has(String(k).toLowerCase()))
                .sort((a, b) => b[1] - a[1]);
            for (const [actionId] of ranked) {
                if (padded.length >= 4) break;
                presentIds.add(String(actionId).toLowerCase());
                padded.push({ id: actionId, text: formatSolverActionLabel(actionId) });
                freqMap[actionId] = gtoFrequencies[actionId];
                mapping[actionId] = [actionId];
            }
        }

        return { groupedOptions: padded, frequencyMap: freqMap, actionMapping: mapping };
    }, [options, computedFrequencies, gtoFrequencies, groupingMode, difficultyAlreadyApplied, question]);

    // Fix 16: single source of truth for RNG cumulative frequency ranges —
    // built from displayOptions order so the pre-answer chips and the
    // feedback indicator always map the roll to the same action.
    //
    // GTOW parity #38: the mapping now honours `rngHighLow`. In 'low' the first
    // action owns the bottom of the dial (1..f1); in 'high' it owns the top
    // (101-f1..100) and each subsequent action steps downward. Both modes are
    // clamped to cover the full 1-100 dial even when the solver frequencies do
    // not sum to exactly 100 — a roll that lands in no range at all would show
    // the player a number with no instruction attached, which is worse than a
    // rounding error of one point on a boundary.
    const rngFrequencies = useMemo(
        () => ({ ...(computedFrequencies || {}), ...(displayFrequencies || {}) }),
        [computedFrequencies, displayFrequencies]
    );
    const rngRanges = useMemo(() => {
        if (!rngAvailable) return [];
        const fullRanges = buildRngRanges(
            (displayOptions || []).slice(0, 9),
            rngFrequencies,
            rngHighLow
        );
        return fullRanges;
    }, [displayOptions, rngFrequencies, rngHighLow, rngAvailable]);

    // GTOW parity #38 — the action the dice actually selected. The roadmap's
    // pass condition is that "the best action changes with the roll and the
    // chosen High/Low mode", so this value is not decoration: it is forwarded
    // to the grader on every answer submitted while RNG mode is live, which is
    // what stops the on-screen "→ Bet 75%" from being contradicted by a
    // feedback banner that graded against the highest-frequency action instead.
    const rngTargetAction = useMemo(() => {
        if (!rngMode || !showFeedback || rngRoll === null) return null;
        if (rngRanges.length === 0) return null;
        return resolveRngTarget(
            (displayOptions || []).slice(0, 9),
            rngFrequencies,
            rngRoll,
            rngHighLow
        );
    }, [rngMode, showFeedback, rngRoll, rngRanges, displayOptions, rngFrequencies, rngHighLow]);

    // GTOW parity #38 — the reference product does not merely label the mode, it
    // recolours the whole dice affordance so a player mid-session can tell at a
    // glance which end of the dial the first action now sits on. Yellow is High,
    // blue is Low. Every RNG surface in this file reads these three fields, so
    // the badge, the range chips and the feedback indicator can never drift out
    // of agreement with each other or with the mode that is actually live.
    const rngTheme = rngHighLow === 'high'
        ? { fg: '#86daff', strong: 'rgba(134,218,255,0.45)', soft: 'rgba(134,218,255,0.15)', faint: 'rgba(134,218,255,0.08)', hairline: 'rgba(134,218,255,0.3)', glow: 'rgba(134,218,255,0.4)', label: 'HIGH' }
        : { fg: '#38bdf8', strong: 'rgba(56,189,248,0.45)', soft: 'rgba(56,189,248,0.15)', faint: 'rgba(56,189,248,0.08)', hairline: 'rgba(56,189,248,0.3)', glow: 'rgba(56,189,248,0.4)', label: 'LOW' };

    // Wrap handleAnswer to resolve grouped actions back to solver actions for scoring
    const handleAnswerWithGrouping = useCallback((answerId, extraMeta) => {
        // Guard against double-answers (mirrors the keyboard path's guard).
        // The ref is the authoritative latch: unlike the two state reads it is
        // current even inside a stale closure, which is exactly what the timer
        // expiry path is when it races a click (see answerSubmittedRef).
        if (answerSubmittedRef.current) return;
        if (showFeedback || selectedAnswer) return;
        answerSubmittedRef.current = true;
        // If using grouped/simple mode, resolve back to the best solver action
        let resolvedId = answerId;
        if (groupingMode !== 'standard' && difficultyActionMapping[answerId]) {
            resolvedId = resolveGroupedAction(
                answerId,
                difficultyActionMapping,
                computedFrequencies,
                correctAnswer
            );
        }
        setSelectedAnswer(resolvedId);
        setHeroFenceArmedAtMs(Date.now());
        setHeroFenceDecisionKey(`${questionNumber}:${currentStreet}`);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate(18); } catch { /* non-blocking haptic */ }
        }
        // Play immediate Club Arena poker table action sound (fold/check/call/bet/raise/allin)
        try {
            const matchedOpt = (displayOptions || []).find(o => (o.id || o) === answerId || (o.id || o) === resolvedId)
                || (options || []).find(o => (o.id || o) === resolvedId || (o.id || o) === answerId);
            const optLabel = typeof matchedOpt === 'string' ? matchedOpt : (matchedOpt?.text || matchedOpt?.label || String(resolvedId || ''));
            const actKind = detectActionType(optLabel);
            const soundKey = {
                fold: 'fold',
                check: 'check',
                call: 'call',
                allin: 'allin',
                raise: 'raise',
                overbet: 'bet',
                betpot: 'bet',
                betlarge: 'bet',
                betsmall: 'bet',
            }[actKind] || 'call';
            SoundEngine.play(soundKey);
            soundManager?.play(soundKey === 'allin' ? 'allIn' : soundKey);
            if (soundKey === 'call' || soundKey === 'bet' || soundKey === 'raise' || soundKey === 'allin') {
                const sizeMatch = optLabel.match(/(\d+(?:\.\d+)?)\s*(?:bb|%|x)/i);
                const chipAmount = sizeMatch
                    ? parseFloat(sizeMatch[1])
                    : (soundKey === 'allin' ? (heroStack || 100) : Math.max(2, Math.round((pot || 6) * 0.5)));
                setHeroActionFlight({
                    key: `${questionNumber}-${Date.now()}`,
                    amount: chipAmount,
                    label: optLabel.slice(0, 18),
                });
            }
        } catch { /* non-blocking audio */ }
        const elapsed = (Date.now() - answerStartTime.current) / 1000;
        // GTOW parity #38: hand the grader the action the dice selected. It is
        // ignored entirely when RNG mode is off, so the default grading path is
        // untouched; when RNG mode is on it is the difference between the
        // banner agreeing with the dice and flatly contradicting it.
        const rngMeta = rngAvailable && rngMode && Number.isInteger(Number(rngRoll))
            ? { rngRoll, rngMode: rngHighLow }
            : null;
        if (onAnswer) onAnswer(resolvedId, { answerTimeSeconds: elapsed, ...(rngMeta || {}), ...(extraMeta || {}) });
        try { busEmit('ARENA_HAND_ANSWERED', { answerId: resolvedId, timeSeconds: elapsed, questionNumber, gradingPending: true }); } catch (e) { console.warn('[App] Handled exception:', e); }
    }, [showFeedback, selectedAnswer, groupingMode, difficultyActionMapping, computedFrequencies, onAnswer, questionNumber, correctAnswer, rngMode, rngHighLow, rngRoll, rngAvailable, displayOptions, options]);

    // Phase 25: Keyboard Shortcuts — UNIFIED answer handler (1-9, F/C/R).
    // Advancing is deliberately button-only so feedback can never disappear
    // because of an accidental Space, Enter, or swipe gesture.
    // Uses the SAME displayOptions list + handleAnswerWithGrouping path as the
    // rendered action buttons so keyboard answers can never diverge from clicks.
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!isFocused) return;
            // Don't intercept if user is typing in an input
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

            const key = e.key;

            // During question: 1-9 = select answer by index (supports variable action count)
            if (!showFeedback && !selectedAnswer) {
                const keyNum = parseInt(key);
                if (keyNum >= 1 && keyNum <= 9) {
                    e.preventDefault();
                    const opts = displayOptions || []; // Same list as the rendered buttons
                    if (opts[keyNum - 1]) {
                        const optId = opts[keyNum - 1].id || opts[keyNum - 1];
                        handleAnswerWithGrouping(optId);
                    }
                    return;
                }
                // F/C/R/A/B/Space shortcuts for fold/check-call/raise/all-in/bet
                const lower = key.toLowerCase();
                if (lower === 'f') {
                    const opts = displayOptions || [];
                    const foldOpt = opts.find(o => /fold/i.test(o.text || o.label || ''));
                    if (foldOpt) handleAnswerWithGrouping(foldOpt.id || foldOpt);
                } else if (lower === 'c' || key === ' ') {
                    const opts = displayOptions || [];
                    const checkCallOpt = opts.find(o => /check|call/i.test(o.text || o.label || ''));
                    if (checkCallOpt) {
                        if (key === ' ') e.preventDefault();
                        handleAnswerWithGrouping(checkCallOpt.id || checkCallOpt);
                    }
                } else if (lower === 'r') {
                    const opts = displayOptions || [];
                    const raiseOpt = opts.find(o => /raise|bet|all.in|shove/i.test(o.text || o.label || ''));
                    if (raiseOpt) handleAnswerWithGrouping(raiseOpt.id || raiseOpt);
                } else if (lower === 'a') {
                    const opts = displayOptions || [];
                    const allInOpt = opts.find(o => /all[- ]?in|shove|jam|push|max\s*pot/i.test(o.text || o.label || ''));
                    if (allInOpt) handleAnswerWithGrouping(allInOpt.id || allInOpt);
                } else if (lower === 'b') {
                    const opts = displayOptions || [];
                    const betOpt = opts.find(o => /\bbet\b/i.test(o.text || o.label || ''));
                    if (betOpt) handleAnswerWithGrouping(betOpt.id || betOpt);
                }
            } else if (showFeedback && onNextHand && (key === 'Enter' || key === 'ArrowRight')) {
                e.preventDefault();
                onNextHand();
            } else if (showFeedback && onNextHand && !isMultiStreetActive && (key === 'r' || key === 'R')) {
                e.preventDefault();
                answerSubmittedRef.current = false;
                setRetryActive(true);
                setSelectedAnswer(null);
                setFeedbackCollapsed(false);
                onNextHand({ retry: true, retryQuestion: lastQuestionRef.current || question });
            }
            if (presetOnlyProp && (key === 'k' || key === 'K' || (e.shiftKey && (key === 'c' || key === 'C')))) {
                e.preventDefault();
                setCustomizeOpen((v) => !v);
            }
        };

        // Claim the number keys for this table. GodModeArena carries a second,
        // older window-level keydown handler that resolves the pressed digit
        // against the RAW question options rather than `displayOptions`, so
        // under Grouped or Simple difficulty the two handlers answer DIFFERENT
        // actions on the same keypress — and both fire. This counter lets the
        // older handler stand down whenever a table with the unified handler is
        // mounted, without removing keyboard play from screens that have no
        // such table. A counter, not a boolean, so multi-table teardown of one
        // table does not release the claim held by its siblings.
        window.__spUnifiedKeyboard = (window.__spUnifiedKeyboard || 0) + 1;
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.__spUnifiedKeyboard = Math.max(0, (window.__spUnifiedKeyboard || 1) - 1);
        };
    }, [showFeedback, selectedAnswer, displayOptions, handleAnswerWithGrouping, isFocused, onNextHand, presetOnlyProp, isMultiStreetActive, question]);

    // Voice / Audio Cadence Coach Mode (Web Speech API hands-free verbal verdict)
    useEffect(() => {
        if (typeof window === 'undefined' || !window.speechSynthesis) return undefined;
        if (!voiceCoachEnabled || !showFeedback) {
            try { window.speechSynthesis.cancel(); } catch (_) {}
            return undefined;
        }
        try {
            window.speechSynthesis.cancel();
            const isGood = moveClassification === 'best' || moveClassification === 'correct' || feedbackResult === 'correct';
            const takeawayText = structuredExplanation?.takeaway
                || (explanation ? String(explanation).split(/[.!?](?:\s|$)/)[0] : '')
                || (isGood ? 'Optimal solver line selected.' : 'Review the solver frequency distribution.');
            const utterance = new window.SpeechSynthesisUtterance(
                `${isGood ? 'Correct.' : 'Suboptimal.'} ${takeawayText}`,
            );
            utterance.rate = 1.08;
            window.speechSynthesis.speak(utterance);
        } catch (_) {
            /* ignore speech synthesis errors */
        }
        return () => {
            try { window.speechSynthesis.cancel(); } catch (_) {}
        };
    }, [voiceCoachEnabled, showFeedback, moveClassification, feedbackResult, structuredExplanation, explanation]);

    // GTOW parity #38 — while the dice is live it, not the solver's modal
    // action, is what "Best" means for this hand. Every display that used to
    // read `correctAnswer` reads this instead, so the chip that says the roll
    // points at Bet 75% and the banner that names the best action can no
    // longer disagree. Off, it is exactly `correctAnswer`.
    const effectiveCorrectAnswer = (solverFrequencyVerified && rngMode && rngTargetAction)
        ? rngTargetAction.id
        : correctAnswer;

    // Compute move classification for feedback display
    const computedClassification = useMemo(() => {
        if (moveClassification) return moveClassification;
        if (!showFeedback || !selectedAnswer) return null;
        const result = classifyMove(
            selectedAnswer,
            effectiveCorrectAnswer,
            solverFrequencyVerified ? computedFrequencies : {}
        );
        return result.classification;
    }, [moveClassification, showFeedback, selectedAnswer, effectiveCorrectAnswer, computedFrequencies, solverFrequencyVerified]);

    // Get classification config for display
    const classConfig = computedClassification ? CLASSIFICATION_CONFIG[computedClassification] : null;

    // Reset selectedAnswer + feedbackCollapsed on every new DECISION (BUG-1 fix,
    // widened from questionNumber to decisionKey -- see the note above). Leaving
    // a stale `selectedAnswer` across a street boundary blocked the answer
    // handler (`if (showFeedback || selectedAnswer) return;`), hid the action
    // block (`!showFeedback && !selectedAnswer && question`), blocked the
    // timer's auto-submit on expiry, and highlighted the previous street's
    // answer as if it belonged to this one.
    React.useEffect(() => {
        setSelectedAnswer(null);
        setFeedbackCollapsed(false);
        setDeepAnalysisOpen(false);
        answerSubmittedRef.current = false;
        setTimeExpired(null);
        setHeroActionFlight(null);
        setSliderSizingBb(null);
        setChosenRaiseInfo(null);
    }, [decisionKey]);

    // ARENA_HAND_LOADED is a per-HAND event, so it stays keyed on the hand.
    React.useEffect(() => {
        try { busEmit('ARENA_HAND_LOADED', { questionNumber, gameId: question?.gameId || null }); } catch (e) { console.warn('[App] Handled exception:', e); }
    }, [question?.gameId, questionNumber]);



    // Speed bonus toast & pot award sound on correct feedback
    useEffect(() => {
        if (!showFeedback || !moveClassification) return;
        if (moveClassification === 'best' || moveClassification === 'correct') {
            soundManager?.play('potWon');
            const elapsed = (Date.now() - answerStartTime.current) / 1000;
            if (elapsed < 5) {
                setSpeedBonusToast({ label: 'LIGHTNING +5', color: '#86daff' });
                SoundEngine.play('speed_bonus');
                setTimeout(() => setSpeedBonusToast(null), 2000);
            } else if (elapsed < 10) {
                setSpeedBonusToast({ label: 'SPEED BONUS +2', color: 'var(--sp-accent-green)' });
                SoundEngine.play('speed_bonus');
                setTimeout(() => setSpeedBonusToast(null), 2000);
            }
        }
    }, [showFeedback, moveClassification]);

    // F9: Keyboard shortcuts — REMOVED (consolidated into Phase 25 unified handler above)
    // Do NOT re-add a second keydown listener here.

    // UI-2: Space/Enter advance — REMOVED (consolidated into Phase 25 unified handler above)
    // Do NOT re-add a second keydown listener here.

    // F6: Board texture classification
    const boardTexture = useMemo(() => classifyBoardTexture(boardCards), [boardCards]);

    // ═══════════════════════════════════════════════════════════════════════
    // ACTION BUTTON STYLES — GTO Wizard-style poker action buttons
    // ═══════════════════════════════════════════════════════════════════════

    const getActionButtonStyle = (option, index) => {
        const optionId = option.id || String.fromCharCode(97 + index);
        const text = typeof option === 'string' ? option : (option.text || option.label || 'Option');
        // The template paints all four actions the same indigo, with white bold
        // centred labels -- the buttons are a set of choices, not a traffic
        // light. The per-action colour survives where it still carries meaning:
        // the frequency bar under each button, and every feedback state below
        // (correct green, chosen-wrong classification colour, dimmed rest).
        const baseStyle = {
            ...styles.actionButton,
            ...m.actionButton,
            background: 'linear-gradient(180deg, #4356e0 0%, #3341c9 55%, #2b37ad 100%)',
            border: '1px solid rgba(146,160,255,0.45)',
            color: '#ffffff',
        };

        if (showFeedback) {
            const isCorrect = optionId === effectiveCorrectAnswer || optionId?.toLowerCase() === effectiveCorrectAnswer?.toLowerCase();
            const isSelected = optionId === selectedAnswer || optionId?.toLowerCase() === selectedAnswer?.toLowerCase();
            const freq = computedFrequencies[optionId] || computedFrequencies[optionId?.toLowerCase()] || 0;

            if (isCorrect) {
                // Best action — bright green glow
                return {
                    ...baseStyle,
                    background: '#1a3a2a',
                    borderColor: 'var(--sp-accent-green)',
                    color: 'var(--sp-accent-green)',
                    boxShadow: '0 0 8px rgba(34, 197, 94, 0.25)',
                    // TRAIN-WIRE-UDT-ACTIONBTN-1 fix: explicit opacity 1 cancels ActionButton's disabled-state 0.55 fade
                    opacity: 1,
                };
            }
            if (isSelected && !isCorrect) {
                // Selected wrong — use classification color
                const clsConfig = classConfig || CLASSIFICATION_CONFIG[MOVE_CLASSIFICATIONS.WRONG];
                return {
                    ...baseStyle,
                    background: clsConfig.bgColor,
                    borderColor: clsConfig.borderColor,
                    color: clsConfig.color,
                    boxShadow: `0 0 8px ${clsConfig.borderColor}44`,
                    // TRAIN-WIRE-UDT-ACTIONBTN-1 fix: explicit opacity 1 cancels ActionButton's disabled-state 0.55 fade
                    opacity: 1,
                };
            }
            // Unselected options — dim but still colored
            return {
                ...baseStyle,
                opacity: 0.3,
                filter: 'grayscale(0.4)',
            };
        }
        return baseStyle;
    };

    // Determine street label
    const streetLabel = useMemo(() => {
        if (street) return street.toUpperCase();
        if (boardCards.length === 0) return 'PREFLOP';
        if (boardCards.length === 3) return 'FLOP';
        if (boardCards.length === 4) return 'TURN';
        if (boardCards.length === 5) return 'RIVER';
        return '';
    }, [street, boardCards.length]);

    // POT BAND — the pill lives in the gap between the bottom of the top row of
    // seats and the top of the board. A fixed 29% is right at a full-size felt
    // and wrong at a tiny one: feltScale is floored at 0.58, so below that the
    // furniture stops shrinking while the felt keeps going, the top row grows
    // as a fraction of the felt, and a fixed band walks straight into it.
    // Centre the pill in whatever gap actually exists.
    // Returns BOTH the percentage and which edge of the pill that percentage
    // names. #48 follow-up: the below-board branch used to place the pill by its
    // CENTRE, which meant it had to predict the pill's own height, and `potH`
    // predicted only the POT row -- it did not count the SPR/Odds row beneath
    // it. Measured on production at 375px the real pill was 41px tall against a
    // predicted 22px, so the centre-anchored placement sat the pill's top edge
    // 3px INSIDE the board cards. A prediction that has to stay in sync with
    // markup it cannot see is the wrong mechanism; anchoring the pill's TOP edge
    // below the board removes the pill's height from the arithmetic entirely, so
    // the clearance holds no matter what rows the pill grows later.
    const potPlacement = useMemo(() => {
        const h = Math.max(1, feltBox.h);
        // When community board cards (flop/turn/river) are dealt, anchor the Pot + SPR/Odds
        // pill cleanly BELOW the board cards so the multi-line telemetry overlay can never
        // cover the flop/turn/river cards on desktop or mobile.
        if (visibleBoard.length > 0) {
            const boardBottom = 0.38 * h + ui(70) / 2;
            return { topPct: (boardBottom / h) * 100, belowBoard: true };
        }
        const villainBoxH = ui(52) + ui(34) - ui(8) + ui(3) + ui(35);
        const topRowBottom = 0.15 * h + villainBoxH / 2;
        const boardTop = 0.38 * h - ui(70) / 2;
        const potH = Math.max(11, ui(15)) + ui(4) + ui(5) + 6;
        const lo = topRowBottom + potH / 2 + 3;
        const hi = boardTop - potH / 2 - 3;
        if (lo > hi) {
            const boardBottom = 0.38 * h + ui(70) / 2;
            return { topPct: (boardBottom / h) * 100, belowBoard: true };
        }
        const centre = Math.min(Math.max(0.29 * h, lo), hi);
        return { topPct: (centre / h) * 100, belowBoard: false };
    }, [feltBox.h, ui, visibleBoard.length]);

    // Pot shown on the felt. Single source of truth with the per-seat chip
    // stacks below (see potMath.js): the pill and the chips are the same money.
    const displayPot = useMemo(() => computeDisplayPot({
        scenarioPot: pot,
        streetLabel,
        seats,
        actionHistory,
    }), [pot, streetLabel, seats, actionHistory]);

    // Build context string (e.g., "BTN vs BB • 3-Bet Pot • Flop")
    const contextString = useMemo(() => {
        // If scenario has a rich context (from DeterministicGTOEngine), use it
        const ctx = scenario.context;
        if (ctx && ctx.actionLine) {
            // Show action line like: "EP opens → CO 3bets → EP calls → Flop"
            return ctx.actionLine;
        }
        const parts = [];
        if (heroPosition) parts.push(heroPosition);
        if (villainPosition && villainPosition !== heroPosition) parts.push(`vs ${villainPosition}`);
        if (villainAction) parts.push(villainAction);
        if (streetLabel) parts.push(streetLabel);
        return parts.join(' • ');
    }, [heroPosition, villainPosition, villainAction, streetLabel, scenario.context]);

    // GTOW Score color.
    // GTOW parity #25: gtowScore is on the engine's SIGNED -100..+100 scale
    // (score_scale = 2), not the legacy 0-100 one. The old 80/60 cut-offs map
    // through v*2-100 to 60/20. Kept as CSS custom properties because every
    // other colour on this felt is themed the same way.
    const scoreColor = gtowScore >= 60 ? 'var(--sp-accent-green)' : gtowScore >= 20 ? 'var(--sp-accent-amber)' : 'var(--sp-accent-red)';

    // TRAIN-FEEDBACK-SNAPSHOT-1 (extended): feedback-gated JSX must read the
    // question that was ANSWERED, not the live prop (which the parent may have
    // already swapped to the preloaded next hand). Use fq/fScenario inside any
    // showFeedback-gated block instead of question/question.scenario.
    const fq = getFeedbackQuestion() || question;
    const fScenario = fq?.scenario || {};

    // ═══════════════════════════════════════════════════════════════════════
    // RENDER
    // ═══════════════════════════════════════════════════════════════════════

    // Early return for loading state (must happen after all hooks)
    if (!question) {
        return <LoadingSkeleton />;
    }

    const actionOptionCount = Math.min(displayOptions.length, 9);
    const actionColumnCount = isMobile
        ? (actionOptionCount <= 3
            ? Math.max(1, actionOptionCount)
            : (actionOptionCount > 4 ? 3 : 2))
        : Math.max(1, Math.min(actionOptionCount, 4));

    return (
        <div
            className="gto-trainer-container smarterdesign"
            data-training-game-id={gameId}
            data-training-ui="club-arena-table"
            data-table-focused={isFocused ? 'true' : 'false'}
            data-training-variant={activeNormalizedVariant}
            data-training-hole-card-count={heroCards?.length || 2}
            data-training-visual-state={showFeedback ? 'verdict' : 'action'}
            data-training-selected-action={selectedAnswer || ''}
            data-training-street={streetLabel.toLowerCase()}
            data-training-player-count={playerCount}
            data-training-board-count={visibleBoard.length}
            data-training-club-arena-source={CLUB_ARENA_GEOMETRY_SOURCE.commit}
            data-winner-seat-anchored="true"
            data-practice-isolation-verified="true"
            data-wallet-mutation="forbidden"
            data-live-seat-mutation="forbidden"
            data-continuation-street-index={String(continuationStreetIndex)}
            style={styles.container}
        >
            {/* ═══ THE QUESTION — first element on the page, pinned to the top ═══
                This is the single most important thing on screen: it is what the
                player is being asked. It previously rendered nowhere at all, then
                mid-page on top of the villain's cards. It now sits above everything
                and sticks while the felt scrolls under it. */}
            {/* CSS Animation Keyframes + H5: Desktop-responsive layout */}
            <style dangerouslySetInnerHTML={{ __html: `
                @keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
                /* Active-seat rim light: the single strongest cue on the felt.
                   Slow, so it reads as "this seat is live" and not as an alarm. */
                @keyframes sp-seat-rim {
                    0%, 100% {
                        box-shadow: 0 0 0 2px rgba(255,199,84,0.85),
                                    0 0 14px 2px rgba(255,178,44,0.45),
                                    inset 0 2px 6px rgba(0,0,0,0.55);
                    }
                    50% {
                        box-shadow: 0 0 0 2.5px rgba(255,214,120,1),
                                    0 0 26px 7px rgba(255,178,44,0.60),
                                    inset 0 2px 6px rgba(0,0,0,0.55);
                    }
                }
                @media (prefers-reduced-motion: reduce) {
                    .gto-trainer-container *,
                    .gto-trainer-container *::before,
                    .gto-trainer-container *::after {
                        animation-duration: 0.001ms !important;
                        animation-iteration-count: 1 !important;
                        transition-duration: 0.001ms !important;
                    }
                }
                /* MOBILE PHASE 5: one desktop band, not three. This was a
                   min-width 900 console frame plus a min-width 1200 step that
                   widened the same max-width to 1180. The standard sanctions
                   901 as the only min-width above the rail line, so the two
                   blocks merge and the later value wins. Nothing moves below
                   1041px: the container is viewport bound there either way. */
                @media (min-width: 901px) {
                    .gto-trainer-container {
                        max-width: 1180px !important;
                        height: auto !important;
                        min-height: calc(100dvh - 59px) !important;
                        overflow-x: clip !important;
                        overflow-y: visible !important;
                        margin: 0 auto !important;
                        border-left: 1px solid rgba(120,212,240,0.15) !important;
                        border-right: 1px solid rgba(120,212,240,0.15) !important;
                        box-shadow: 0 0 70px rgba(0,0,0,0.62), inset 0 0 60px rgba(27,154,196,0.035) !important;
                    }
                    .gto-trainer-container .sp-club-gto-table-area {
                        flex: 1 0 406px !important;
                        min-height: 406px !important;
                    }
                }
                .gto-trainer-container {
                    background:
                        radial-gradient(circle at 50% 28%, rgba(56,146,177,.24), transparent 34%),
                        linear-gradient(135deg,#122732 0%,#071019 47%,#102833 100%) !important;
                }
                .sp-club-gto-table-area::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    pointer-events: none;
                    background:
                        radial-gradient(circle at 13% 25%,rgba(182,239,255,.12),transparent 22%),
                        radial-gradient(circle at 88% 70%,rgba(64,214,241,.1),transparent 23%);
                    filter: blur(18px);
                }
                .sp-club-gto-table {
                    isolation: isolate;
                }
                .sp-club-gto-table::after {
                    content: '';
                    position: absolute;
                    inset: 1.5%;
                    pointer-events: none;
                    z-index: 20;
                    border-radius: 48% / 31%;
                    box-shadow: inset 0 0 16px rgba(202,239,255,.12), inset 0 -12px 22px rgba(0,0,0,.18);
                }
                .sp-club-gto-desktop-rail {
                    display: none;
                }
                @media (min-width: 901px) {
                    .sp-club-gto-desktop-rail {
                        position: absolute;
                        z-index: 4;
                        top: 50%;
                        display: flex;
                        width: clamp(190px, 20vw, 238px);
                        min-height: 142px;
                        transform: translateY(-50%);
                        flex-direction: column;
                        justify-content: center;
                        box-sizing: border-box;
                        padding: 19px;
                        pointer-events: none;
                        border: 1px solid rgba(159,224,244,.46);
                        border-radius: 6px;
                        background: linear-gradient(180deg,rgba(63,82,93,.88) 0,rgba(18,31,40,.96) 10%,rgba(2,8,13,.97) 72%,rgba(24,42,51,.96) 100%);
                        box-shadow: 0 22px 44px rgba(0,0,0,.55), inset 0 2px rgba(255,255,255,.16), inset 0 -3px 8px rgba(0,0,0,.72), 0 0 0 1px rgba(0,0,0,.72);
                    }
                    .sp-club-gto-desktop-rail::before {
                        content: '';
                        position: absolute;
                        left: 12px;
                        right: 12px;
                        top: 7px;
                        height: 1px;
                        background: linear-gradient(90deg,transparent,#bdeeff 22%,#5cdcff 50%,#bdeeff 78%,transparent);
                        opacity: .65;
                    }
                    .sp-club-gto-desktop-rail.is-left { left: clamp(18px,3vw,42px); }
                    .sp-club-gto-desktop-rail.is-right { right: clamp(18px,3vw,42px); text-align: right; }
                    .sp-club-gto-desktop-rail > span {
                        color: #8ed8eb;
                        font-size: 12px;
                        font-weight: 800;
                        letter-spacing: 1.8px;
                        text-transform: uppercase;
                    }
                    .sp-club-gto-desktop-rail > strong {
                        display: block;
                        margin: 8px 0;
                        color: #f2fbff;
                        font-size: 17px;
                        line-height: 1.15;
                    }
                    .sp-club-gto-desktop-rail > p {
                        margin: 0;
                        color: #bdd3dc;
                        font-size: 12px;
                        line-height: 1.4;
                    }
                    .sp-club-gto-desktop-rail > em {
                        margin-top: 12px;
                        color: #70e6ff;
                        font-size: 12px;
                        font-style: normal;
                        font-weight: 800;
                        letter-spacing: .7px;
                    }
                    .sp-club-gto-rail-track {
                        height: 5px;
                        margin: 3px 0 12px;
                        padding: 1px;
                        border: 1px solid rgba(91,197,225,.18);
                        border-radius: 5px;
                        background: #02070b;
                        box-shadow: inset 0 2px 3px rgba(0,0,0,.8);
                    }
                    .sp-club-gto-rail-track > i {
                        display: block;
                        height: 100%;
                        border-radius: 3px;
                        background: linear-gradient(90deg,#1599c5,#63edff);
                        box-shadow: 0 0 10px #44dfff;
                    }
                }
                .sp-club-gto-avatar-frame {
                    overflow: visible !important;
                    border: 0 !important;
                    border-radius: 0 !important;
                    background: transparent !important;
                    box-shadow: none !important;
                }
                .sp-club-gto-avatar-frame img {
                    object-fit: contain !important;
                    object-position: 50% 100% !important;
                    filter: drop-shadow(0 5px 4px rgba(0,0,0,.82));
                }
                .sp-club-gto-chip-disc {
                    position: relative;
                    z-index: 2;
                    background: var(--chip-face, radial-gradient(circle at 34% 27%,#fff 0 19%,#cbd3d6 22% 43%,#f8fafb 46% 57%,#77858b 60% 75%,#d9e1e3 78%)) !important;
                    border: 1px solid var(--chip-rim, #d8e2e5) !important;
                    box-shadow: 0 3px 3px rgba(0,0,0,.72), inset 0 0 0 1px rgba(0,0,0,.34) !important;
                }
                .sp-club-gto-chip-disc::before,
                .sp-club-gto-chip-disc::after {
                    content: '';
                    position: absolute;
                    z-index: -1;
                    left: -1px;
                    width: 100%;
                    height: 100%;
                    border: 1px solid var(--chip-rim, #aab6bb);
                    border-radius: 50%;
                    background: var(--chip-edge-1, #5f6d73);
                }
                .sp-club-gto-chip-disc::before { top: 2px; }
                .sp-club-gto-chip-disc::after { top: 4px; background: var(--chip-edge-2, #475569); box-shadow: 0 3px 3px rgba(0,0,0,.62); }
                .sp-club-gto-board {
                    perspective: 700px;
                    filter: drop-shadow(0 8px 10px rgba(0,0,0,.52));
                }
                .sp-club-gto-board-card {
                    border: 2px solid rgba(247,252,255,.96) !important;
                    box-shadow: inset 0 0 0 1px rgba(4,12,20,.2), 0 5px 11px rgba(0,0,0,.66) !important;
                }
                .sp-club-gto-actions [data-action] {
                    border-radius: 12px !important;
                    height: auto !important;
                    min-height: 64px !important;
                    box-shadow: inset 0 2px rgba(255,255,255,.24), inset 0 -4px rgba(0,0,0,.32), 0 8px 15px rgba(0,0,0,.5) !important;
                    text-shadow: 0 2px 2px rgba(0,0,0,.75) !important;
                }
                .sp-club-gto-actions [data-action]:not(:disabled) {
                    color: #fff !important;
                }
                .sp-club-gto-actions [data-action='fold']:not(:disabled) {
                    background: linear-gradient(180deg,#ff4b52,#f00819 56%,#a5000b) !important;
                }
                .sp-club-gto-actions [data-action='check']:not(:disabled),
                .sp-club-gto-actions [data-action='call']:not(:disabled) {
                    background: linear-gradient(180deg,#1aa2ff,#0879ef 56%,#004aa8) !important;
                }
                .sp-club-gto-actions [data-action='raise']:not(:disabled),
                .sp-club-gto-actions [data-action='bet']:not(:disabled) {
                    background: linear-gradient(180deg,#14df75,#00ad4e 56%,#006d30) !important;
                }
                .sp-club-gto-actions [data-action='allin']:not(:disabled) {
                    background: linear-gradient(180deg, #51c9ff 0%, #0873ff 52%, #0648e2 100%) !important;
                }
                .sp-club-gto-actions [data-action='neutral']:not(:disabled) {
                    background: linear-gradient(180deg,#2563eb 0%,#1d4ed8 56%,#1e3a8a 100%) !important;
                }
                .sp-training-feedback {
                    scrollbar-color: rgba(83, 242, 160, .6) rgba(0, 0, 0, .28);
                    scrollbar-width: thin;
                }
                .gto-trainer-container[data-training-visual-state='verdict'] {
                    /* Not a candidate for clip. This declares overflow-y, so it is a
                       deliberate scroller, and clip beside a scrolling axis computes
                       straight back to hidden. Leave the pair as it is. */
                    overflow-x: hidden !important;
                    overflow-y: auto !important;
                }
                .gto-trainer-container[data-training-visual-state='verdict'] .sp-club-gto-table-area {
                    /* Feedback is a review state, not a replacement for the
                       live table. Preserve the same complete 605:1000 Club
                       Arena canvas used while answering and scroll the review
                       below it. Without an explicit basis the flex column
                       shrank this area to zero on desktop. */
                    flex: 0 0 540px !important;
                    min-height: 540px !important;
                }
                @media (max-width: 768px) {
                    .gto-trainer-container {
                        height: auto !important;
                        min-height: calc(100dvh - 59px) !important;
                        overflow-x: clip !important;
                        overflow-y: visible !important;
                    }
                    .gto-trainer-container .sp-club-gto-table-area {
                        min-height: 220px !important;
                        flex: 1 0 380px !important;
                    }
                    .gto-trainer-container[data-training-visual-state='verdict'] .sp-club-gto-table-area {
                        /* Feedback is a scrollable review state. It must not
                           steal the felt's flex height and collapse a complete
                           Club Arena table to a zero-height strip. Keep the
                           same phone-scale table geometry as action state and
                           let the explanation continue below it. */
                        flex: 0 0 min(397px, 102vw) !important;
                        min-height: min(397px, 102vw) !important;
                    }
                    .sp-club-gto-question {
                        margin: 4px 6px 3px !important;
                        padding: 7px 9px !important;
                        border-radius: 6px !important;
                        box-shadow: 0 5px 14px rgba(0,0,0,.48) !important;
                    }
                    .sp-club-gto-table-area {
                        background: radial-gradient(circle at 50% 14%,rgba(181,229,243,.18),transparent 24%);
                    }
                    .sp-club-gto-actions {
                        gap: 7px !important;
                        padding-left: 7px !important;
                        padding-right: 7px !important;
                        border-top: 2px solid #096be6;
                        background: linear-gradient(180deg,#12243f,#061226 48%,#02060c);
                        box-shadow: 0 -10px 25px rgba(0,0,0,.65);
                    }
                    .sp-club-gto-actions [data-action] {
                        height: auto !important;
                        min-height: 72px !important;
                        padding: 10px 12px 8px !important;
                    }
                    .sp-club-gto-actions [data-action] > span:first-child {
                        max-width: 100%;
                        white-space: normal;
                        overflow-wrap: anywhere;
                        font-size: clamp(12px, 2.65vw, 12px) !important;
                        line-height: 1.08 !important;
                    }
                    .sp-club-gto-mode-bar:not(.is-feedback) {
                        display: none !important;
                    }
                    .sp-training-next-bar {
                        align-items: stretch !important;
                        display: grid !important;
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                    .sp-training-next-button {
                        grid-column: 1 / -1;
                        min-height: 58px;
                        width: 100%;
                    }
                }
            ` }} />
            {/* F11: Streak Toast */}
            <AnimatePresence>
                {streakToast && <StreakToast key="streak-toast" message={streakToast} />}
            </AnimatePresence>
            {/* F14: Classification Flash Banner — null-condition hoisted to the
                call site so AnimatePresence can run the exit animation; uses
                computedClassification (the value actually shown in feedback)
                instead of the raw moveClassification prop. */}
            <AnimatePresence>
                {showFeedback && computedClassification && (
                    <ClassificationFlashBanner
                        key={`flash-${questionNumber}`}
                        classification={computedClassification}
                        evLoss={evLoss}
                        evLossMeasured={evLossMeasured}
                        pot={displayPot}
                        reduceMotion={reduceMotion}
                    />
                )}
            </AnimatePresence>
            {/* F15: Running EV Loss Ticker */}
            <EVLossTicker
                totalEVLoss={totalSessionEVLoss}
                measuredEVDecisions={measuredEVDecisions}
                show={questionNumber > 1}
            />
            {/* TOP BAR — the template's three zones: a Back pill on the left,
                the game name centred in cyan, and the session pills plus the
                player's avatar on the right. The title used to be left-aligned
                and the only way out of a session was a floating "Quit" chip
                pinned over the top-left corner of the felt; that chip is gone
                and this pill is the exit. */}
            <div style={{ ...styles.topBar, ...(isMobile ? styles.topBarNarrow : null) }}>
                <div style={styles.topBarLeft}>
                    {onExit && (
                        <button
                            onClick={onExit}
                            aria-label="Back to Training"
                            style={{ ...styles.backPill, ...(isNarrow ? styles.backPillNarrow : null) }}
                        >
                            <span style={styles.backPillArrow}>←</span>
                            {/* #48: the words cost 101px of a 375px bar. The arrow
                                alone is the same control and the aria-label above
                                still names it for a screen reader. */}
                            {!isNarrow && 'Back to Training'}
                        </button>
                    )}
                </div>
                {/* Centred on the BAR, not between its neighbours, so the title
                    does not drift when the left or right cluster changes width.
                    #48: absolute centring is only safe while the side clusters
                    leave the middle free. On a phone they do not, so the title
                    becomes an ordinary flex child that ellipsizes instead of a
                    free-floating layer that lands on top of the mode chips. */}
                <div style={{ ...styles.topBarTitle, ...(isMobile ? styles.topBarTitleNarrow : null) }}>{gameTitle || 'GTO Training'}</div>
                <div style={{ ...styles.topBarRight, ...(isMobile ? styles.topBarRightNarrow : null) }}>
                    {/* The MEDIUM difficulty chip and the SOLVER/AI data-source chip
                        were build diagnostics wearing gameplay HUD clothing: a
                        player deciding whether to call cannot act on either, and
                        both cost a slot in the busiest row on screen. Gone.

                        RNG and TRAIN/STUDY are real session modes, so they stay -
                        but folded in here as two lit switches instead of owning a
                        full-width strip of their own further down. Lit means on;
                        the word "OFF" no longer has to be printed to say nothing
                        is happening. */}
                    <div style={styles.modeGroup} role="group" aria-label="Session modes">
                        <button
                            data-compact
                            disabled={!rngAvailable}
                            onClick={() => {
                                if (solverFrequencyVerified) setRngMode(v => !v);
                            }}
                            aria-pressed={rngMode}
                            title={!rngAvailable ? 'RNG Requires A Signed Solver Hand' : (rngMode ? 'RNG on - the drill rolls a die for mixed strategies' : 'RNG off')}
                            style={{ ...styles.modeButton, ...(rngMode ? styles.modeButtonRng : null), opacity: rngAvailable ? 1 : .4, cursor: rngAvailable ? 'pointer' : 'not-allowed' }}
                        >
                            RNG
                        </button>
                        {/* GTOW parity #38 — the High/Low switch only exists while the
                            dice does. Showing a dead mode selector next to a mode that
                            is off is how a control panel starts lying to the player. */}
                        {rngMode && (
                            <button
                                data-compact
                                onClick={() => setRngHighLow(v => (v === 'low' ? 'high' : 'low'))}
                                aria-pressed={rngHighLow === 'high'}
                                aria-label={`Randomiser direction: ${rngTheme.label}`}
                                title={rngHighLow === 'high'
                                    ? 'High - the first action occupies the TOP of the 1-100 dial'
                                    : 'Low - the first action occupies the BOTTOM of the 1-100 dial'}
                                style={{
                                    ...styles.modeButton,
                                    color: rngTheme.fg,
                                    background: rngTheme.soft,
                                    borderColor: rngTheme.strong,
                                }}
                            >
                                {rngTheme.label}
                            </button>
                        )}
                    </div>
                                        {/* Multi-Street Progress Indicator — GTO Wizard style */}
                    {isMultiStreetActive && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            style={{
                                display: 'flex', alignItems: 'center', gap: 3,
                                padding: '2px 8px',
                                borderRadius: 6,
                                background: 'rgba(255,255,255,0.04)',
                                border: '1px solid rgba(255,255,255,0.08)',
                            }}
                        >
                            {['flop', 'turn', 'river'].map((st, idx) => {
                                const isActive = currentStreet === st;
                                const isPast = ['flop', 'turn', 'river'].indexOf(currentStreet) > idx;
                                const streetColors = {
                                    flop: 'var(--sp-accent-green)', turn: 'var(--sp-accent-orange)', river: 'var(--sp-accent-red)',
                                };
                                const color = streetColors[st];
                                return (
                                    <React.Fragment key={st}>
                                        {idx > 0 && (
                                            <div style={{
                                                width: 8, height: 1,
                                                background: isPast ? color : 'rgba(255,255,255,0.1)',
                                            }} />
                                        )}
                                        <div style={{
                                            width: isActive ? 'auto' : 6,
                                            height: 6,
                                            borderRadius: isActive ? 4 : '50%',
                                            padding: isActive ? '0 5px' : 0,
                                            fontSize: 12,
                                            fontWeight: 'bold',
                                            letterSpacing: 0.8,
                                            lineHeight: '6px',
                                            textTransform: 'uppercase',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            background: isActive ? `${color}22` : isPast ? color : 'rgba(255,255,255,0.1)',
                                            color: isActive ? color : 'transparent',
                                            border: isActive ? `1px solid ${color}66` : 'none',
                                            transition: 'all 0.3s ease',
                                        }}>
                                            {isActive ? st.charAt(0).toUpperCase() + st.slice(1) : ''}
                                        </div>
                                    </React.Fragment>
                                );
                            })}
                        </motion.div>
                    )}
                    {/* GOLD PILL — the template's former XP slot. XP has been
                        removed from Training because diamonds are the platform's
                        only reward currency. The two pills carry real session numbers in
                        the template's treatment: score in gold, accuracy in
                        cyan. */}
                    <div style={styles.xpPill}>
                        <span style={styles.xpPillIcon}>◆</span>
                        <span style={{ ...styles.xpPillValue, color: scoreColor }}>{formatSignedScore(gtowScore)}</span>
                        {/* #48: the caption is a label for a number that already
                            carries a gold diamond and a signed percentage. On a
                            phone that redundancy costs the avatar its slot. */}
                        {!isNarrow && <span style={styles.pillCaption}>SCORE</span>}
                    </div>
                    {/* CYAN PILL — the template's diamonds slot. Streak lives on
                        in the session rail and the toast; the question counter
                        moved to the "Question N of M" pill at the lower right of
                        the felt, where the template puts it. */}
                    {questionNumber > 1 && (() => {
                        const accColor = gtowAccuracy >= 80 ? 'var(--sp-accent-green)' : gtowAccuracy >= 60 ? 'var(--sp-accent-amber)' : 'var(--sp-accent-red)';
                        return (
                            <div style={styles.gemPill}>
                                <span style={styles.gemPillIcon}>◇</span>
                                <span style={{ ...styles.xpPillValue, color: accColor }}>{gtowAccuracy}%</span>
                                {!isNarrow && <span style={styles.pillCaption}>ACC</span>}
                            </div>
                        );
                    })()}
                    {/* PLAYER AVATAR — same portrait component the seats use, so
                        a missing asset degrades to a monogram disc instead of a
                        broken image.
                        #48: dropped on a phone. It is the only purely decorative
                        item in the bar — hero's portrait is already on the felt
                        at the hero seat — and it was the element being pushed off
                        the right edge, so removing it is what buys the rest of
                        the cluster room to fit rather than to overflow. */}
                    {!isNarrow && (
                        <div style={styles.topBarAvatar}>
                            <SeatAvatar src={heroAvatar} label={playerName || 'HERO'} fontSize={13} />
                        </div>
                    )}
                </div>
            </div>

            {/* ═══ THE QUESTION ═══════════════════════════════════════════
                Full-width panel directly under the top bar: near-black fill,
                cyan border with an outer glow, large bold white centred text.
                It is ABOVE the table, not floating over the felt -- which is
                where it lived until now, at 15px, on top of the top row of
                seats. This is the single most important thing on screen. */}
            {(contextString || (questionText && questionText !== 'Loading question...')) && (
                <div className="sp-club-gto-question" style={{ ...styles.questionPanel, ...m.questionPanel }}>
                    {questionText && questionText !== 'Loading question...' && (
                        <div style={styles.questionPanelText}>{questionText}</div>
                    )}
                    {contextString && (
                        <div style={styles.questionPanelContext}>{contextString}</div>
                    )}
                </div>
            )}

            {/* SESSION RAIL - one bar where there used to be six stacked strips.

                Between the question and the felt this component stacked SIX
                separate full-width rows: a progress bar, a classification
                mini-bar with its own legend, a position/street accuracy pill
                row (up to ten pills), a leak ticker, a mode-toggle row, and a
                second EV progress bar. On a phone that consumed most of the
                screen before a single card was visible - which is exactly the
                "UI is trash and stacked" complaint.

                They are now one rail, and the fill IS the quality breakdown:
                progress and how you are playing are the same object, the way a
                game shows it, with a lit leading edge riding the front. The
                per-position, per-street, leak and distribution numbers are
                session analytics rather than gameplay HUD and belong on the
                review screen, where there is room to actually read them. */}
            <div style={styles.sessionRail}>
                <div style={styles.sessionRailTrack}>
                    {(() => {
                        const pct = Math.min(100, Math.max(0, ((questionNumber || 1) / (totalQuestions || 25)) * 100));
                        const counts = classificationCounts || {};
                        const segments = [
                            { key: 'best', color: '#22c55e', count: counts.best || 0 },
                            { key: 'correct', color: '#00d4ff', count: counts.correct || 0 },
                            { key: 'inaccuracy', color: '#86daff', count: counts.inaccuracy || 0 },
                            { key: 'wrong', color: '#fca5a5', count: counts.wrong || 0 },
                            { key: 'blunder', color: '#ef4444', count: counts.blunder || 0 },
                        ].filter(seg => seg.count > 0);
                        return (
                            <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{ duration: 0.4, ease: 'easeOut' }}
                                style={styles.sessionRailFill}
                            >
                                {segments.length > 0
                                    ? segments.map(seg => (
                                        <div
                                            key={seg.key}
                                            title={`${seg.key}: ${seg.count}`}
                                            style={{ flex: seg.count, height: '100%', background: seg.color }}
                                        />
                                    ))
                                    : <div style={{ flex: 1, height: '100%', background: '#00d4ff' }} />}
                                <div style={styles.sessionRailHead} />
                            </motion.div>
                        );
                    })()}
                </div>
                <span
                    style={{
                        ...styles.sessionRailEV,
                        color: measuredEVDecisions < 1
                            ? 'var(--sp-fg-muted)'
                            : totalSessionEVLoss > 1
                            ? '#ef4444'
                            : totalSessionEVLoss > 0
                            ? '#86daff'
                            : '#22c55e',
                    }}
                    title="Total EV surrendered this session"
                >
                    {measuredEVDecisions > 0 && Number.isFinite(totalSessionEVLoss)
                        ? `${totalSessionEVLoss > 0 ? '-' : ''}${totalSessionEVLoss.toFixed(1)} EV`
                        : '- EV'}
                </span>
            </div>

            {/* AUTHORITATIVE SCENARIO TELEMETRY & VARIANT SELECTOR STRIP */}
            {(() => {
                const gId = String(gameId || '').toLowerCase();
                const currentVariant = activeNormalizedVariant;
                const rawBounty = scenario?.bountyBb ?? scenario?.bountyAmount ?? scenario?.bountyChips ?? (typeof scenario?.bounty === 'number' ? scenario.bounty : null);
                const isFiniteMetric = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v));
                const hasNumericBounty = isFiniteMetric(rawBounty) && Number(rawBounty) > 0;
                const isPkoSpot = hasNumericBounty || gId === 'mtt-005' || gId === 'mtt-020' || Boolean(scenario?.isPKO || /bounty|pko/i.test(String(gameTitle || '')));

                const rawBubbleFactor = scenario?.bubbleFactor ?? scenario?.icmBubbleFactor ?? null;
                const hasNumericBubbleFactor = isFiniteMetric(rawBubbleFactor) && Number(rawBubbleFactor) > 0;
                const rawPayoutPressure = typeof scenario?.payoutPressure === 'string' && scenario.payoutPressure.trim()
                    ? scenario.payoutPressure.trim()
                    : (typeof scenario?.icmPressure === 'string' && scenario.icmPressure.trim() ? scenario.icmPressure.trim() : null);
                const isIcmSpot = hasNumericBubbleFactor || Boolean(rawPayoutPressure) || ['mtt-001', 'mtt-002', 'mtt-003', 'mtt-004', 'mtt-006', 'mtt-007', 'mtt-010', 'mtt-011', 'mtt-012', 'mtt-013', 'mtt-017', 'mtt-023', 'final-table-sim'].includes(gId) || gId.startsWith('sng-') || Boolean(scenario?.isICM || /icm|bubble|satellite|final table|pay jump/i.test(String(gameTitle || '')));

                const statsObj = scenario?.villainStats || scenario?.hudStats || null;
                const vpipVal = statsObj?.vpip ?? scenario?.vpip ?? null;
                const pfrVal = statsObj?.pfr ?? scenario?.pfr ?? null;
                const threeBetVal = statsObj?.threeBet ?? statsObj?.three_bet ?? scenario?.threeBet ?? null;
                const hasHudStats = isFiniteMetric(vpipVal) && isFiniteMetric(pfrVal);
                const archetypeLabel = String(scenario?.villainProfile || scenario?.archetype || statsObj?.archetype || '').trim();

                const handleSelectVariant = (nextVar) => {
                    const normVar = normalizeTrainingVariant(nextVar);
                    setActiveVariantOverride(normVar);
                    const nextStructure = !userLockedFixedLimit
                        ? (normVar === 'nlh' ? 'no_limit' : 'pot_limit')
                        : activeBettingStructure;
                    if (!userLockedFixedLimit) {
                        setActiveBettingStructure(nextStructure);
                    }
                    soundManager?.play('deal');
                    if (typeof onTableConfigChange === 'function') {
                        onTableConfigChange({ variant: normVar, bettingStructure: nextStructure });
                    }
                    if (typeof window === 'undefined') return;
                    try {
                        const url = new URL(window.location.href);
                        url.searchParams.set('variant', normVar);
                        window.history.replaceState({}, '', url.pathname + url.search);
                    } catch { /* non-blocking url update */ }
                };

                return (
                    <div
                        data-training-scenario-telemetry="true"
                        style={{
                            position: 'relative',
                            zIndex: 25,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 6,
                            padding: '4px 10px',
                            background: 'rgba(4, 12, 22, 0.88)',
                            borderBottom: '1px solid rgba(103, 232, 249, 0.16)',
                            fontSize: 12,
                        }}
                    >
                        {/* Variant Selector: Hold'em, PLO4, PLO5, PLO6, PLO8 */}
                        <div
                            data-training-variant-selector="true"
                            data-table-variant-switcher="true"
                            data-variant-prefetch-cache="true"
                            data-prefetched-variants={prefetchedVariantsSummary}
                            role="group"
                            aria-label="Poker Variant Selector"
                            style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', maxWidth: '100%' }}
                        >
                            <span
                                data-training-mode-badge="true"
                                data-training-mode={isMultiStreetActive ? 'full-hand-practice' : 'single-decision-drill'}
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    border: '1px solid rgba(134, 218, 255, 0.38)',
                                    background: 'rgba(10, 24, 41, 0.78)',
                                    color: '#86daff',
                                }}
                            >
                                {isMultiStreetActive ? 'Full Hand' : 'Drill'}
                            </span>
                            {presetOnlyProp && (
                                <button
                                    type="button"
                                    data-customize-table-toggle="true"
                                    aria-expanded={customizeOpen}
                                    aria-pressed={customizeOpen}
                                    onClick={() => setCustomizeOpen((prev) => !prev)}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        border: customizeOpen ? '1px solid #56d8ff' : '1px solid #688299',
                                        background: customizeOpen ? 'linear-gradient(180deg, #087cfa 0%, #0044ac 58%, #002b68 100%)' : 'rgba(255,255,255,0.06)',
                                        color: '#f2f7ff',
                                    }}
                                >
                                    {customizeOpen ? 'Done' : 'Customize'}
                                </button>
                            )}
                            {(!showTableCustomControls) ? (
                                <span
                                    data-preset-active-summary="true"
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        color: '#bdd0e2',
                                        border: '1px solid rgba(104, 130, 153, 0.35)',
                                        background: 'rgba(10, 24, 41, 0.65)',
                                    }}
                                >
                                    {`${currentVariant.toUpperCase()} · ${playerCount === 9 ? '9-Max' : playerCount === 3 ? '3-Max' : playerCount === 2 ? 'Heads-Up' : '6-Max'} · ${heroStack} BB`}
                                </span>
                            ) : [
                                { id: 'nlh', label: "Hold'em" },
                                { id: 'plo4', label: 'PLO4' },
                                { id: 'plo5', label: 'PLO5' },
                                { id: 'plo6', label: 'PLO6' },
                                { id: 'plo8', label: 'PLO8' },
                            ].map((v) => {
                                const active = currentVariant === v.id;
                                return (
                                    <button
                                        key={v.id}
                                        type="button"
                                        data-variant-option={v.id}
                                        data-variant-btn={v.id}
                                        aria-pressed={active}
                                        onClick={() => handleSelectVariant(v.id)}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: active ? '1px solid rgba(0, 212, 255, 0.7)' : '1px solid rgba(255,255,255,0.12)',
                                            background: active ? 'rgba(0, 212, 255, 0.18)' : 'rgba(255,255,255,0.04)',
                                            color: active ? '#67e8f9' : '#94a3b8',
                                        }}
                                    >
                                        {v.label}
                                    </button>
                                );
                            })}

                            {/* On-Table Betting Structure Switcher (No-Limit, Pot-Limit, Fixed-Limit) */}
                            {showTableCustomControls && (
                            <div
                                data-betting-structure-selector="true"
                                data-active-betting-structure={activeBettingStructure}
                                role="group"
                                aria-label="Betting Structure Selector"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                            >
                                {[
                                    { id: 'no_limit', label: 'NL' },
                                    { id: 'pot_limit', label: 'PL' },
                                    { id: 'fixed_limit', label: 'FL' },
                                ].map((bs) => {
                                    const isBsActive = activeBettingStructure === bs.id;
                                    return (
                                        <button
                                            key={bs.id}
                                            type="button"
                                            data-betting-structure-btn={bs.id}
                                            aria-pressed={isBsActive}
                                            onClick={() => handleSelectBettingStructure(bs.id)}
                                            style={{
                                                padding: '2px 7px',
                                                borderRadius: 5,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: isBsActive ? '1px solid rgba(16, 185, 129, 0.75)' : '1px solid rgba(255,255,255,0.12)',
                                                background: isBsActive ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.04)',
                                                color: isBsActive ? '#6ee7b7' : '#94a3b8',
                                            }}
                                        >
                                            {bs.label}
                                        </button>
                                    );
                                })}
                            </div>
                            )}

                            {activeBettingStructure === 'fixed_limit' && (
                                <span
                                    data-fixed-limit-controls="true"
                                    data-fixed-limit-increment-bb={String(legalBounds.fixedIncrementBb || 1)}
                                    data-fixed-limit-raises-remaining={String(Math.max(0, 4 - (legalBounds.numRaisesOnStreet || 0)))}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        border: '1px solid rgba(16, 185, 129, 0.5)',
                                        background: 'rgba(16, 185, 129, 0.14)',
                                        color: '#6ee7b7',
                                    }}
                                >
                                    {`Fixed Limit · ${legalBounds.fixedIncrementBb || 1} BB Bet · Cap 4 Raises`}
                                </span>
                            )}

                            {/* On-Table Game Format Switcher (Cash, MTT, Spins, HU, 9-Max Full Ring) */}
                            {showTableCustomControls && (
                            <div
                                data-game-format-selector="true"
                                data-active-game-format={activeGameFormat}
                                data-table-seat-layout={activeGameFormat === 'hu' ? '2-max-hu' : activeGameFormat === 'spins' ? '3-max-spins' : activeGameFormat === '9max' ? '9-max-full-ring' : '6-max'}
                                role="group"
                                aria-label="Game Format Selector"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}
                            >
                                {[
                                    { id: 'cash', label: 'Cash 6-Max' },
                                    { id: 'mtt', label: 'MTT ICM' },
                                    { id: '9max', label: '9-Max Ring' },
                                    { id: 'spins', label: 'Spins 3-Max' },
                                    { id: 'hu', label: 'Heads-Up' },
                                ].map((fmt) => {
                                    const isFmtActive = activeGameFormat === fmt.id;
                                    return (
                                        <button
                                            key={fmt.id}
                                            type="button"
                                            data-game-format-btn={fmt.id}
                                            aria-pressed={isFmtActive}
                                            onClick={() => handleSelectGameFormat(fmt.id)}
                                            style={{
                                                padding: '2px 7px',
                                                borderRadius: 5,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: isFmtActive ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.12)',
                                                background: isFmtActive ? 'rgba(8, 124, 250, 0.28)' : 'rgba(255,255,255,0.04)',
                                                color: isFmtActive ? '#86daff' : '#94a3b8',
                                            }}
                                        >
                                            {fmt.label}
                                        </button>
                                    );
                                })}
                            </div>
                            )}

                            {activeGameFormat === 'spins' && (
                                <span
                                    data-spins-multiplier="true"
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        border: '1px solid rgba(56, 189, 248, 0.55)',
                                        background: 'rgba(56, 189, 248, 0.14)',
                                        color: '#86daff',
                                    }}
                                >
                                    Spins 3x Multiplier · 20 BB Hyper
                                </span>
                            )}

                            <button
                                type="button"
                                data-allow-small="true"
                                data-pot-display-mode-toggle="true"
                                data-display-toggle-source="toolbar"
                                data-unit-toggle-entry="toolbar"
                                data-display-unit={displayInChips ? 'CHIPS' : 'BB'}
                                data-display-mode={displayMode}
                                aria-label="Toggle Display Units Toolbar"
                                title="Click to toggle stacks and pot between BB and Chips (Club Arena 1:1)"
                                onClick={handleToggleDisplayUnit}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 4,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(134, 218, 255, 0.38)',
                                    background: displayInChips ? 'rgba(86, 216, 255, 0.2)' : 'rgba(255,255,255,0.05)',
                                    color: '#86daff',
                                }}
                            >
                                {displayInChips ? `Chips (${activeStakesInfo.stakesLabel})` : 'BB'}
                            </button>
                        </div>

                        {!presetOnly && <details
                            className="sp-mtt-disclosure"
                            data-table-study-tools-disclosure="true"
                            data-study-tools-disclosure="true"
                            style={{ width: '100%' }}
                        >
                            <summary style={{ minHeight: 36, padding: '4px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', color: '#86daff' }}>
                                Table &amp; Study Tools
                            </summary>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 6 }}>
                                <span
                                    data-training-stakes-badge="true"
                                    data-stakes-label={activeStakesInfo.stakesLabel}
                                    data-big-blind={String(activeStakesInfo.bigBlind)}
                                    data-small-blind={String(activeStakesInfo.smallBlind)}
                                    data-has-explicit-stakes={activeStakesInfo.hasExplicitStakes ? 'true' : 'false'}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        border: '1px solid rgba(134, 218, 255, 0.35)',
                                        background: 'rgba(10, 24, 41, 0.72)',
                                        color: '#86daff',
                                    }}
                                >
                                    {`Stakes: ${activeStakesInfo.stakesLabel}`}
                                </span>
                                <button
                                    type="button"
                                    data-display-toggle-source="settings"
                                    data-unit-toggle-entry="settings"
                                    data-display-unit={displayInChips ? 'CHIPS' : 'BB'}
                                    data-display-mode={displayMode}
                                    aria-label="Toggle Display Units Settings"
                                    title="Toggle Display Units Settings (BB / Chips)"
                                    onClick={handleToggleDisplayUnit}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        border: '1px solid rgba(134, 218, 255, 0.4)',
                                        background: displayInChips ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255,255,255,0.05)',
                                        color: '#86daff',
                                    }}
                                >
                                    {displayInChips ? 'Units: Chips' : 'Units: BB'}
                                </button>
                                {/* On-Table Audio & Motion Parity Control + Scenario Restart */}
                                <div
                                    data-table-audio-control="true"
                                    data-audio-muted={String(isAudioMuted)}
                                    data-audio-pack={audioPack}
                                    data-reduced-motion={String(Boolean(reduceMotion))}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                >
                                    <button
                                        type="button"
                                        data-audio-mute-toggle="true"
                                        aria-pressed={isAudioMuted}
                                        onClick={handleToggleAudioMute}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: isAudioMuted ? '1px solid rgba(239, 68, 68, 0.55)' : '1px solid rgba(56, 189, 248, 0.45)',
                                            background: isAudioMuted ? 'rgba(239, 68, 68, 0.15)' : 'rgba(56, 189, 248, 0.12)',
                                            color: isAudioMuted ? '#fca5a5' : '#7dd3fc',
                                        }}
                                    >
                                        {isAudioMuted ? 'Audio: Muted' : 'Audio: Live'}
                                    </button>
                                    <button
                                        type="button"
                                        data-audio-pack-cycle="true"
                                        onClick={handleCycleAudioPack}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: '1px solid rgba(103, 232, 249, 0.35)',
                                            background: 'rgba(15, 23, 42, 0.75)',
                                            color: '#67e8f9',
                                        }}
                                    >
                                        {`Pack: ${audioPack === 'minimal' ? 'Minimal' : audioPack === 'retro' ? 'Retro' : 'Casino'}`}
                                    </button>
                                    <button
                                        type="button"
                                        data-scenario-restart-btn="true"
                                        onClick={handleRestartScenario}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: '1px solid rgba(134, 218, 255, 0.5)',
                                            background: 'rgba(134, 218, 255, 0.14)',
                                            color: '#86daff',
                                        }}
                                    >
                                        Restart Scenario
                                    </button>
                                    <button
                                        type="button"
                                        data-voice-coach-toggle="true"
                                        data-voice-coach-active={String(voiceCoachEnabled)}
                                        aria-pressed={voiceCoachEnabled}
                                        onClick={handleToggleVoiceCoach}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: voiceCoachEnabled ? '1px solid rgba(52, 211, 153, 0.65)' : '1px solid rgba(148, 163, 184, 0.35)',
                                            background: voiceCoachEnabled ? 'rgba(16, 185, 129, 0.2)' : 'rgba(15, 23, 42, 0.75)',
                                            color: voiceCoachEnabled ? '#6ee7b7' : '#cbd5e1',
                                        }}
                                    >
                                        {voiceCoachEnabled ? 'Voice Coach: ON' : 'Voice Coach: OFF'}
                                    </button>
                                    <span
                                        data-offline-outbox-status="true"
                                        data-outbox-pending-count={String(outboxPendingCount)}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            border: outboxPendingCount > 0 ? '1px solid rgba(134, 218, 255, 0.6)' : '1px solid rgba(52, 211, 153, 0.45)',
                                            background: outboxPendingCount > 0 ? 'rgba(134, 218, 255, 0.16)' : 'rgba(16, 185, 129, 0.12)',
                                            color: outboxPendingCount > 0 ? '#86daff' : '#6ee7b7',
                                        }}
                                    >
                                        {outboxPendingCount > 0 ? `Offline Queue: ${outboxPendingCount} Pending` : 'Sync Queue: Live'}
                                    </span>
                                </div>

                                {activeNormalizedVariant === 'plo8' && (
                                    <div
                                        data-plo8-hilo-pill="true"
                                        data-plo8-has-low={String(Boolean(plo8LowEval?.hasLow))}
                                        data-plo8-has-nut-low={String(Boolean(plo8LowEval?.hasNutLow))}
                                        data-plo8-low-outs={String(Number(plo8LowEval?.lowOuts || 0))}
                                        data-plo8-scoopable={String(Boolean(plo8LowEval?.scoopable))}
                                        data-plo8-quartering-risk={String(Boolean(plo8LowEval?.quarteringRisk))}
                                        data-plo8-hi-half-bb={String(hiHalfBb)}
                                        data-plo8-lo-half-bb={String(loHalfBb)}
                                        style={{
                                            padding: '3px 9px',
                                            borderRadius: 6,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            border: '1px solid rgba(52, 211, 153, 0.55)',
                                            background: 'rgba(16, 185, 129, 0.18)',
                                            color: '#6ee7b7',
                                        }}
                                    >
                                        {`High Pot Half: ${hiHalfBb} BB · Low 8-Or-Better Pot Half: ${loHalfBb} BB · ${plo8LowEval?.hasNutLow ? 'Nut Low' : plo8LowEval?.hasLow ? 'Low Draw Qualified' : `Low Draw (${Number(plo8LowEval?.lowOuts || 0)} Outs)`} · ${plo8LowEval?.scoopable ? 'Scoop Status: Scoopable' : 'Scoop Status: Split Pot'} (2 Hole + 3 Board Required)`}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    data-table-icm-pko-pill="true"
                                data-bubble-factor={icmBubbleFactor}
                                data-bounty-equivalence-bb={bountyEquivBb}
                                data-chip-ev-vs-icm-action={icmAdjustedAction}
                                onClick={handleToggleIcmPkoPreview}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: isMttOrPkoActive ? '1px solid rgba(134, 218, 255, 0.65)' : '1px solid rgba(255,255,255,0.14)',
                                    background: isMttOrPkoActive ? 'rgba(134, 218, 255, 0.18)' : 'rgba(255,255,255,0.04)',
                                    color: isMttOrPkoActive ? '#86daff' : '#cbd5e1',
                                }}
                            >
                                {`ICM BF ${icmBubbleFactor}x · Bounty Eq +${bountyEquivBb} BB · Act: ${icmAdjustedAction}`}
                            </button>
                            <button
                                type="button"
                                data-shot-clock-toggle="true"
                                data-shot-clock-remaining={String(shotClockRemaining)}
                                data-shot-clock-speed-tier={shotClockSpeedTier}
                                aria-pressed={shotClockEnabled}
                                onClick={handleToggleShotClock}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: shotClockEnabled ? '1px solid rgba(239, 68, 68, 0.7)' : '1px solid rgba(255,255,255,0.14)',
                                    background: shotClockEnabled ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255,255,255,0.04)',
                                    color: shotClockEnabled ? '#fca5a5' : '#cbd5e1',
                                }}
                            >
                                {shotClockEnabled ? `15S CLOCK: ${shotClockRemaining}S (${shotClockSpeedTier})` : '15S SHOT CLOCK: OFF'}
                            </button>

                            {/* Item 8 & 13: Live Table Rules Switcher (Standard, BB Ante, Straddle 2x, Bomb Pot 4x, Double Board) */}
                            <div
                                data-table-rules-selector="true"
                                data-active-table-rule={activeTableRule}
                                role="group"
                                aria-label="Live Table Rules Switcher"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}
                            >
                                {[
                                    { id: 'standard', label: 'Standard' },
                                    { id: 'bb_ante', label: 'BB Ante' },
                                    { id: 'utg_straddle', label: 'Straddle 2x' },
                                    { id: 'bomb_pot', label: 'Bomb Pot 4x' },
                                    { id: 'double_board_bomb_pot', label: 'Double Board' },
                                ].map((rl) => {
                                    const isRuleActive = activeTableRule === rl.id;
                                    return (
                                        <button
                                            key={rl.id}
                                            type="button"
                                            data-table-rule-btn={rl.id}
                                            aria-pressed={isRuleActive}
                                            onClick={() => handleSelectTableRule(rl.id)}
                                            style={{
                                                padding: '2px 7px',
                                                borderRadius: 5,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: isRuleActive ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.12)',
                                                background: isRuleActive ? 'rgba(8, 124, 250, 0.25)' : 'rgba(255,255,255,0.04)',
                                                color: isRuleActive ? '#86daff' : '#94a3b8',
                                            }}
                                        >
                                            {rl.label}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Item 3: Continuous Live-Session Mode + Dealer Button Rotation + Hand History Drawer Toggle */}
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    data-continuous-session-toggle="true"
                                    data-continuous-active={String(continuousSessionMode)}
                                    data-dealer-button-seat={dealerButtonSeat}
                                    aria-pressed={continuousSessionMode}
                                    onClick={handleToggleContinuousSession}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: continuousSessionMode ? '1px solid rgba(52, 211, 153, 0.65)' : '1px solid rgba(255,255,255,0.14)',
                                        background: continuousSessionMode ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255,255,255,0.04)',
                                        color: continuousSessionMode ? '#6ee7b7' : '#94a3b8',
                                    }}
                                >
                                    {continuousSessionMode ? `Live Sitting · BTN: ${dealerButtonSeat}` : `Single Hand · BTN: ${dealerButtonSeat}`}
                                </button>
                                <button
                                    type="button"
                                    data-rotate-dealer-btn="true"
                                    onClick={handleRotateDealerButton}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                        background: 'rgba(14, 165, 233, 0.14)',
                                        color: '#7dd3fc',
                                    }}
                                >
                                    Rotate Dealer Button
                                </button>
                                <button
                                    type="button"
                                    data-toggle-hand-history-drawer="true"
                                    data-felt-hand-history-count={String(sessionHandHistoryLog.length)}
                                    aria-expanded={handHistoryDrawerOpen}
                                    onClick={handleToggleHandHistoryDrawer}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: handHistoryDrawerOpen ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.14)',
                                        background: handHistoryDrawerOpen ? 'rgba(8, 124, 250, 0.25)' : 'rgba(255,255,255,0.04)',
                                        color: handHistoryDrawerOpen ? '#86daff' : '#cbd5e1',
                                    }}
                                >
                                    {`Hand Log (${sessionHandHistoryLog.length})`}
                                </button>
                            </div>

                            {/* Item 15: Club Arena Felt & 4-Color Pro Deck Customization Sync */}
                            <div
                                data-table-theme-customizer="true"
                                data-active-felt-theme={feltTheme}
                                data-four-color-deck={String(fourColorDeck)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                            >
                                <button
                                    type="button"
                                    data-four-color-deck-toggle="true"
                                    aria-pressed={fourColorDeck}
                                    onClick={toggleFourColorDeck}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: fourColorDeck ? '1px solid rgba(56, 189, 248, 0.6)' : '1px solid rgba(255,255,255,0.14)',
                                        background: fourColorDeck ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.04)',
                                        color: fourColorDeck ? '#7dd3fc' : '#94a3b8',
                                    }}
                                >
                                    {fourColorDeck ? '4-Color Deck' : '2-Color Deck'}
                                </button>
                                <button
                                    type="button"
                                    data-felt-theme-cycle="true"
                                    onClick={cycleFeltTheme}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid rgba(52, 211, 153, 0.5)',
                                        background: 'rgba(16, 185, 129, 0.14)',
                                        color: '#6ee7b7',
                                    }}
                                >
                                    {`Felt: ${feltTheme === 'obsidian' ? 'Obsidian' : feltTheme === 'sapphire' ? 'Sapphire' : feltTheme === 'crimson' ? 'Crimson' : 'Emerald'}`}
                                </button>
                            </div>

                            {/* Item 7: Multiway Side-Pot Breakdown Pills & Short All-In Under-Raise Reopening Badge */}
                            <div
                                data-side-pot-breakdown="true"
                                data-main-pot-bb={String(clubArenaParityState?.potState?.mainPotBb || pot)}
                                data-side-pot-count={String(clubArenaParityState?.potState?.sidePots?.length || 0)}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    border: '1px solid rgba(56, 189, 248, 0.45)',
                                    background: 'rgba(56, 189, 248, 0.12)',
                                    color: '#86daff',
                                }}
                            >
                                <span>{`Main Pot: ${clubArenaParityState?.potState?.mainPotBb || pot} BB · Side Pots: ${clubArenaParityState?.potState?.sidePots?.length || 0}`}</span>
                                <span
                                    data-short-allin-reopen-badge="true"
                                    data-action-reopened={String(Boolean(clubArenaParityState?.reopensAction ?? true))}
                                    style={{ color: (clubArenaParityState?.reopensAction ?? true) ? '#6ee7b7' : '#fca5a5' }}
                                >
                                    {`· Action Reopen: ${(clubArenaParityState?.reopensAction ?? true) ? 'Open' : 'Locked (Call Or Fold Only)'}`}
                                </span>
                            </div>

                            {/* Item 11: Variant-Aware Bet-Sizing Preset Profiles & Keyboard Shortcut HUD Pill */}
                            <div
                                data-keyboard-shortcut-hud="true"
                                data-sizing-preset-profile={
                                    activeBettingStructure === 'fixed_limit'
                                        ? 'fixed-1bb-2bb'
                                        : activeBettingStructure === 'pot_limit'
                                            ? 'pot-25-50-75-100'
                                            : 'nl-33-50-67-100-allin'
                                }
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    border: '1px solid rgba(148, 163, 184, 0.35)',
                                    background: 'rgba(15, 23, 42, 0.78)',
                                    color: '#cbd5e1',
                                }}
                            >
                                Hotkeys: 1-4 / F C R A B / Space Check-Call · Enter Next Hand · U Units · M Mute
                            </div>

                            {/* Monotonic-Sequence Study HUD Overlay (Pot Odds / MDF / SPR) */}
                            <div
                                data-study-hud-overlay="true"
                            data-study-hud-seq={String(studyHudSeq)}
                            data-study-pot-odds-pct={String(potOddsPct)}
                            data-study-mdf-pct={String(mdfPct)}
                            data-study-spr={String(sprValue)}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '2px 9px',
                                borderRadius: 5,
                                background: 'rgba(15, 23, 42, 0.9)',
                                border: '1px solid rgba(16, 185, 129, 0.42)',
                                color: '#6ee7b7',
                                fontSize: 12,
                                fontWeight: 800,
                            }}
                        >
                            <span>{`Study HUD #${studyHudSeq}`}</span>
                            <span>{`Pot Odds: ${potOddsPct}%`}</span>
                            <span>{`MDF: ${mdfPct}%`}</span>
                            <span>{`SPR: ${sprValue}`}</span>
                        </div>

                        {/* Authoritative Tournament & Opponent Telemetry */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {/* Bounty Telemetry */}
                            <span
                                data-telemetry-bounty="true"
                                data-bounty-authority={hasNumericBounty ? 'scenario' : isPkoSpot ? 'reference' : 'unavailable'}
                                data-bounty-value={hasNumericBounty ? String(rawBounty) : ''}
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: hasNumericBounty ? '#86daff' : '#94a3b8',
                                    background: hasNumericBounty ? 'rgba(134, 218, 255, 0.14)' : 'rgba(255,255,255,0.04)',
                                    border: hasNumericBounty ? '1px solid rgba(134, 218, 255, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                                }}
                            >
                                {hasNumericBounty
                                    ? `Bounty: ${rawBounty} BB (Scenario)`
                                    : isPkoSpot
                                        ? 'Bounty: Reference PKO (Amount Unavailable)'
                                        : 'Bounty: N/A (Non-PKO)'}
                            </span>

                            {/* ICM / Payout Pressure Telemetry */}
                            <span
                                data-telemetry-icm="true"
                                data-icm-authority={hasNumericBubbleFactor || rawPayoutPressure ? 'scenario' : isIcmSpot ? 'reference' : 'unavailable'}
                                data-icm-bubble-factor={hasNumericBubbleFactor ? String(rawBubbleFactor) : ''}
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: (hasNumericBubbleFactor || rawPayoutPressure) ? '#86daff' : '#94a3b8',
                                    background: (hasNumericBubbleFactor || rawPayoutPressure) ? 'rgba(134, 218, 255, 0.14)' : 'rgba(255,255,255,0.04)',
                                    border: (hasNumericBubbleFactor || rawPayoutPressure) ? '1px solid rgba(134, 218, 255, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                                }}
                            >
                                {hasNumericBubbleFactor
                                    ? `Payout Pressure: BF ${rawBubbleFactor}x${rawPayoutPressure ? ` (${rawPayoutPressure})` : ''}`
                                    : rawPayoutPressure
                                        ? `Payout Pressure: ${rawPayoutPressure}`
                                        : isIcmSpot
                                            ? 'Payout Pressure: Reference ICM (Payout Vector Unavailable)'
                                            : 'Payout Pressure: Chip-EV (No ICM)'}
                            </span>

                            {/* Villain HUD Telemetry */}
                            <span
                                data-telemetry-hud="true"
                                data-hud-authority={hasHudStats ? 'scenario' : archetypeLabel ? 'reference' : 'unavailable'}
                                data-hud-vpip={hasHudStats ? String(vpipVal) : ''}
                                data-hud-pfr={hasHudStats ? String(pfrVal) : ''}
                                data-hud-3bet={hasHudStats && threeBetVal !== null ? String(threeBetVal) : ''}
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: hasHudStats ? '#38bdf8' : '#94a3b8',
                                    background: hasHudStats ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255,255,255,0.04)',
                                    border: hasHudStats ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid rgba(255,255,255,0.08)',
                                }}
                            >
                                {hasHudStats
                                    ? `Villain HUD: VPIP ${vpipVal}% / PFR ${pfrVal}% / 3B ${threeBetVal ?? '--'}%`
                                    : archetypeLabel
                                        ? `Villain Read: ${archetypeLabel} (VPIP/PFR Unavailable)`
                                        : 'Villain HUD: GTO Baseline (VPIP/PFR Unavailable)'}
                            </span>
                        </div>
                        {/* Villain Tendency / Node-Locking Switcher Bar */}
                        <div
                            data-villain-nodelock-panel="true"
                            data-active-villain-profile={villainNodeLockProfile}
                            data-nodelock-recommended-action={nodeLockedEval.recommendedAction}
                            data-nodelock-gto-action={gtoBaselineEval.recommendedAction}
                            data-nodelock-ev-delta-bb={String(evDeltaBb)}
                            data-nodelock-exploit-note={nodeLockedEval.hudExploitAdjustment?.note || 'Balanced GTO Baseline'}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 5,
                                padding: '2px 7px',
                                borderRadius: 5,
                                background: 'rgba(2, 6, 23, 0.85)',
                                border: '1px solid rgba(86, 216, 255, 0.42)',
                            }}
                        >
                            <span style={{ color: '#86daff', fontWeight: 800, fontSize: 12 }}>Node-Lock Villain:</span>
                            {Object.values(VILLAIN_NODELOCK_PROFILES).map((prof) => {
                                const isProfActive = villainNodeLockProfile === prof.key;
                                return (
                                    <button
                                        key={prof.key}
                                        type="button"
                                        data-villain-profile-btn={prof.key}
                                        aria-pressed={isProfActive}
                                        onClick={() => handleSelectVillainProfile(prof.key)}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 4,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: isProfActive ? '1px solid #86daff' : '1px solid rgba(255,255,255,0.14)',
                                            background: isProfActive ? 'rgba(86, 216, 255, 0.28)' : 'rgba(255,255,255,0.04)',
                                            color: isProfActive ? '#86daff' : '#cbd5e1',
                                        }}
                                    >
                                        {`${prof.label} (${prof.vpip}/${prof.pfr})`}
                                    </button>
                                );
                            })}
                            <span style={{ color: '#53f2a0', fontWeight: 800, fontSize: 12 }}>
                                {`Act: ${nodeLockedEval.recommendedAction} (GTO: ${gtoBaselineEval.recommendedAction} · ΔEV ${evDeltaBb >= 0 ? '+' : ''}${evDeltaBb} BB)`}
                            </span>
                        </div>

                        {/* Item 8 & 13: On-Felt Double-Board Bomb-Pot Felt Strip */}
                        {activeTableRule === 'double_board_bomb_pot' && (
                            <div
                                data-double-board-bomb-pot="true"
                                data-bomb-pot-board-a={visibleBoard.join(',')}
                                data-bomb-pot-board-b={secondBoardCards.slice(0, Math.max(3, visibleBoard.length)).join(',')}
                                data-bomb-pot-scoop-status={doubleBoardEval.scoopStatus}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: 8,
                                    padding: '4px 10px',
                                    borderRadius: 6,
                                    background: 'linear-gradient(90deg, rgba(249, 115, 22, 0.22) 0%, rgba(86, 216, 255, 0.22) 100%)',
                                    border: '1px solid rgba(251, 146, 60, 0.65)',
                                    color: '#86daff',
                                    fontSize: 12,
                                    fontWeight: 800,
                                }}
                            >
                                <span>{`Double-Board Bomb Pot (+24 BB Ante) · Top Board A: [${doubleBoardEval.boardA.join(' ')}] (${doubleBoardEval.catA} · Score ${doubleBoardEval.scoreA})`}</span>
                                <span>{`Bottom Board B: [${doubleBoardEval.boardB.join(' ')}] (${doubleBoardEval.catB} · Score ${doubleBoardEval.scoreB})`}</span>
                                <span style={{ color: '#6ee7b7' }}>{`Status: ${doubleBoardEval.scoopStatus}`}</span>
                            </div>
                        )}

                        {/* Item 3: Collapsible On-Felt Hand History Drawer */}
                        <div
                            data-felt-hand-history-drawer="true"
                            data-drawer-open={String(handHistoryDrawerOpen)}
                            style={{
                                display: handHistoryDrawerOpen ? 'flex' : 'none',
                                flexDirection: 'column',
                                gap: 4,
                                width: '100%',
                                padding: '6px 10px',
                                borderRadius: 6,
                                background: 'rgba(15, 23, 42, 0.94)',
                                border: '1px solid rgba(86, 216, 255, 0.48)',
                                color: '#e2e8f0',
                                fontSize: 12,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 900, color: '#86daff' }}>
                                <span>{`On-Felt Sitting Hand History (${countLabel(sessionHandHistoryLog.length, 'Hand')} · Button Seat: ${dealerButtonSeat})`}</span>
                                <span>{`Rule: ${activeTableRule.toUpperCase()}`}</span>
                            </div>
                            {sessionHandHistoryLog.slice(0, 6).map((hItem) => (
                                <div
                                    key={hItem.handId}
                                    data-hand-history-row={hItem.handId}
                                    style={{
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: 8,
                                        alignItems: 'center',
                                        padding: '3px 7px',
                                        borderRadius: 4,
                                        background: 'rgba(255, 255, 255, 0.04)',
                                        fontWeight: 700,
                                    }}
                                >
                                    <span style={{ color: '#38bdf8' }}>{`${String(hItem.variant || 'nlh').toUpperCase()} · ${String(hItem.street || 'flop').toUpperCase()} · ${hItem.position}`}</span>
                                    <span>{`Hero: [${(hItem.heroCards || []).join(' ')}]`}</span>
                                    <span>{`Board: [${(hItem.boardCards || []).join(' ') || 'Preflop'}]`}</span>
                                    <span style={{ color: '#86daff' }}>{`Pot: ${hItem.potBb} BB`}</span>
                                    <span style={{ color: '#53f2a0' }}>{`Optimal: ${hItem.recommendedAction}`}</span>
                                </div>
                            ))}
                        </div>

                        {/* Live Multi-Street Felt Continuation Banner when active */}
                        {continuedBoardCards.length > 0 && (
                            <div
                                data-multistreet-continuation-active="true"
                                data-continued-street={continuedStreet}
                                data-continued-board={continuedBoardCards.join(',')}
                                data-continued-recommended-action={continuedEvaluation.recommendedAction}
                                data-continued-pot-bb={String(continuedPotBb)}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 6,
                                    padding: '3px 9px',
                                    borderRadius: 6,
                                    background: 'linear-gradient(90deg, rgba(16, 185, 129, 0.22) 0%, rgba(14, 165, 233, 0.22) 100%)',
                                    border: '1px solid rgba(52, 211, 153, 0.65)',
                                    color: '#ecfdf5',
                                    fontSize: 12,
                                    fontWeight: 800,
                                }}
                            >
                                <span>{`FELT CONTINUATION (${continuedStreet.toUpperCase()}): [${continuedBoardCards.join(' ')}]`}</span>
                                <span>{`Pot: ${formatTableAmount(continuedPotBb)}`}</span>
                                <span>{`Optimal: ${continuedEvaluation.recommendedAction}`}</span>
                                {continuedLastAction && <span>{`Last: ${continuedLastAction}`}</span>}
                                {[
                                    { key: 'check', label: 'Check / Call', addBb: 0 },
                                    { key: 'bet50', label: 'Bet 50% Pot', addBb: Number((continuedPotBb * 0.5).toFixed(1)) },
                                    { key: 'bet100', label: 'Bet Pot', addBb: Number(continuedPotBb.toFixed(1)) },
                                ].map((act) => (
                                    <button
                                        key={act.key}
                                        type="button"
                                        data-continuation-act-btn={act.key}
                                        onClick={() => handleContinuationFeltAction(act.key, act.label, act.addBb)}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 4,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: '1px solid rgba(52, 211, 153, 0.7)',
                                            background: 'rgba(6, 78, 59, 0.85)',
                                            color: '#a7f3d0',
                                        }}
                                    >
                                        {act.label}
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* ═══ PHASE 13: 20-POINT 1:1 CLUB ARENA CLONE PARITY TOOLBAR & CONTROLS ═══ */}
                        <div
                            data-phase13-club-arena-clone-bar="true"
                            style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 5,
                                padding: '4px 8px',
                                borderRadius: 6,
                                background: 'rgba(2, 6, 23, 0.92)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                            }}
                        >
                            {/* Item 1: Sequential Pre-Decision Villain Action Choreography */}
                            <div
                                data-action-choreography="true"
                                data-choreography-step-count={String(actionChoreography.steps.length)}
                                data-choreography-fast-forward={String(choreographyFastForward)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                                <span style={{ color: '#7dd3fc', fontWeight: 800, fontSize: 12 }}>
                                    {`Choreography: ${actionChoreography.steps.map((s) => `${s.position} ${s.action}`).join(' → ')} → Hero (${heroPosition || 'BTN'})`}
                                </span>
                                <button
                                    type="button"
                                    data-choreography-ff-toggle="true"
                                    aria-pressed={choreographyFastForward}
                                    onClick={() => setChoreographyFastForward((p) => !p)}
                                    style={{
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid rgba(56, 189, 248, 0.5)',
                                        background: choreographyFastForward ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255,255,255,0.05)',
                                        color: '#e0f2fe',
                                    }}
                                >
                                    {choreographyFastForward ? 'Deal Speed: Instant' : 'Deal Speed: Live'}
                                </button>
                            </div>

                            {/* Item 2: Full-Hand Live Playthrough Mode Toggle (Immediate vs Coach After Showdown) */}
                            <button
                                type="button"
                                data-full-hand-playthrough-mode="true"
                                data-coaching-timing={coachingTimingMode}
                                onClick={handleToggleCoachingTiming}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: coachingTimingMode === 'end_of_hand' ? '1px solid rgba(52, 211, 153, 0.7)' : '1px solid rgba(255,255,255,0.16)',
                                    background: coachingTimingMode === 'end_of_hand' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255,255,255,0.05)',
                                    color: coachingTimingMode === 'end_of_hand' ? '#6ee7b7' : '#cbd5e1',
                                }}
                            >
                                {coachingTimingMode === 'end_of_hand' ? 'Mode: Play Full Hand (Coach At Showdown)' : 'Mode: Coach Per Street'}
                            </button>

                            {/* Item 3: On-Felt All-In Equity % Seat Badges */}
                            <span
                                data-allin-equity-badge="true"
                                data-hero-allin-equity-pct={String(allInEquityOffer.heroEquityPct)}
                                data-villain-allin-equity-pct={String(allInEquityOffer.villainEquityPct)}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    border: '1px solid rgba(16, 185, 129, 0.5)',
                                    background: 'rgba(6, 78, 59, 0.65)',
                                    color: '#6ee7b7',
                                }}
                            >
                                {`All-In Equity: Hero ${allInEquityOffer.heroEquityPct}% · Villain ${allInEquityOffer.villainEquityPct}%`}
                            </span>

                            {/* Item 5: Seat-Anchored Club Arena SpadeConsole HUD Popover Trigger */}
                            <button
                                type="button"
                                data-open-seat-hud-btn="true"
                                onClick={() => setActiveHudSeatPosition((prev) => (prev ? null : (villainPosition || 'BB')))}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(134, 218, 255, 0.55)',
                                    background: activeHudSeatPosition ? 'rgba(8, 124, 250, 0.28)' : 'rgba(134, 218, 255, 0.14)',
                                    color: '#86daff',
                                }}
                            >
                                {`SpadeConsole HUD (${villainPosition || 'BB'})`}
                            </button>

                            {/* Item 6: On-Felt Rabbit Hunting Button */}
                            <button
                                type="button"
                                data-rabbit-hunt-btn="true"
                                data-rabbit-revealed={String(rabbitHuntRevealed)}
                                data-rabbit-cards={rabbitHuntOutcome.rabbitCards.join(',')}
                                onClick={() => {
                                    setRabbitHuntRevealed((prev) => !prev);
                                    soundManager?.play('deal');
                                }}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(134, 218, 255, 0.55)',
                                    background: rabbitHuntRevealed ? 'rgba(8, 124, 250, 0.25)' : 'rgba(134, 218, 255, 0.12)',
                                    color: '#86daff',
                                }}
                            >
                                {rabbitHuntRevealed
                                    ? `Rabbit Hunt: [${rabbitHuntOutcome.rabbitCards.join(' ') || completedFiveCardBoard.slice(3).join(' ')}]`
                                    : 'Rabbit Hunt Peel'}
                            </button>

                            {/* Item 8: Chip-Flight Physics Indicator */}
                            <span
                                data-chip-flight-layer="true"
                                data-pot-award-flight={showFeedback ? 'winner-awarded' : 'ready'}
                                data-award-target-seat={showdownOutcome.highWinner}
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    border: '1px solid rgba(56, 189, 248, 0.4)',
                                    background: 'rgba(14, 165, 233, 0.12)',
                                    color: '#bae6fd',
                                }}
                            >
                                {`Chip Flight: ${showFeedback ? `Pot → ${showdownOutcome.highWinner}` : 'Seat → Pot'}`}
                            </span>

                            {/* Item 9: Card Presentation & River Card Corner-Squeeze Mode */}
                            <button
                                type="button"
                                data-card-squeeze-control="true"
                                data-card-presentation-mode={cardPresentationMode}
                                data-river-squeezed={String(riverCardSqueezed)}
                                onClick={() => {
                                    const modes = ['standard', 'dramatic_peel', 'corner_squeeze'];
                                    setCardPresentationMode((prev) => modes[(modes.indexOf(prev) + 1) % modes.length]);
                                    setRiverCardSqueezed((prev) => !prev);
                                    soundManager?.play('deal');
                                }}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(56, 189, 248, 0.5)',
                                    background: 'rgba(56, 189, 248, 0.14)',
                                    color: '#86daff',
                                }}
                            >
                                {`Peel: ${cardPresentationMode === 'corner_squeeze' ? 'Corner Squeeze' : cardPresentationMode === 'dramatic_peel' ? 'Dramatic Peel' : 'Instant Deal'}`}
                            </button>

                            {/* Item 10: Fixed-Limit & PLO8 Half-Kill / Full-Kill Pot Pill */}
                            <button
                                type="button"
                                data-kill-pot-pill="true"
                                data-kill-mode={killPotState.killMode}
                                data-kill-multiplier={String(killPotState.multiplier)}
                                data-kill-street-bet-bb={String(killPotState.streetFixedBetBb)}
                                onClick={handleCycleKillPotMode}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: killPotState.isKillActive ? '1px solid rgba(239, 68, 68, 0.7)' : '1px solid rgba(255,255,255,0.14)',
                                    background: killPotState.isKillActive ? 'rgba(239, 68, 68, 0.22)' : 'rgba(255,255,255,0.04)',
                                    color: killPotState.isKillActive ? '#fecaca' : '#94a3b8',
                                }}
                            >
                                {killPotState.pillText}
                            </button>

                            {/* Item 11: Action Clock Ring & +15s Time-Bank Reserve Activation */}
                            <div
                                data-action-clock-ring="true"
                                data-clock-seconds={String(shotClockRemaining)}
                                data-clock-warning={String(shotClockRemaining <= 5)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                                <button
                                    type="button"
                                    data-timebank-reserve-btn="true"
                                    data-timebank-chips-remaining={String(timebankReserveChips)}
                                    onClick={handleUseTimebankChip}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 5,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid rgba(56, 189, 248, 0.55)',
                                        background: 'rgba(14, 165, 233, 0.18)',
                                        color: '#7dd3fc',
                                    }}
                                >
                                    {`+15s Time Bank (${timebankReserveChips} Left)`}
                                </button>
                            </div>

                            {/* Item 12: Canonical 5-Skin Club Arena Felt Registry & 3 Card-Back Styles */}
                            <button
                                type="button"
                                data-club-arena-skin-selector="true"
                                data-active-skin-id={activeSkinInfo.id}
                                data-active-card-back={activeCardBackInfo.id}
                                onClick={handleCycleCardBackStyle}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(134, 218, 255, 0.5)',
                                    background: 'rgba(134, 218, 255, 0.14)',
                                    color: '#86daff',
                                }}
                            >
                                {`Skin: ${activeSkinInfo.label} · Back: ${activeCardBackInfo.label}`}
                            </button>

                            {/* Item 13: Deterministic HeroActedFence Double-Tap Lock */}
                            <span
                                data-hero-acted-fence="true"
                                data-fence-locked={String(heroActedFenceStatus.isLocked)}
                                data-fence-window-ms="650"
                                style={{
                                    padding: '2px 7px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    border: '1px solid rgba(148, 163, 184, 0.35)',
                                    background: 'rgba(15, 23, 42, 0.78)',
                                    color: heroActedFenceStatus.isLocked ? '#86daff' : '#94a3b8',
                                }}
                            >
                                {heroActedFenceStatus.isLocked ? 'Action Fence: Locked' : 'Action Fence: Ready'}
                            </span>

                            {/* Item 14: 3-Mode Realism HUD Switcher */}
                            <button
                                type="button"
                                data-live-math-aid-toggle="true"
                                data-realism-hud-mode={realismHudMode}
                                onClick={handleCycleRealismHudMode}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(52, 211, 153, 0.55)',
                                    background: 'rgba(16, 185, 129, 0.16)',
                                    color: '#6ee7b7',
                                }}
                            >
                                {`HUD: ${realismHudMode === 'live_pure' ? 'Live Pure 1:1' : realismHudMode === 'coach_hint' ? 'Tactical Hint' : 'Assisted Math'}`}
                            </button>

                            {/* Item 15: Multi-Way (2-Way, 3-Way, 4-Way) Postflop Pot Indicator */}
                            <button
                                type="button"
                                data-multiway-pot-indicator="true"
                                data-multiway-active-players={String(multiwaySpotEval.activePlayerCount)}
                                data-multiway-mdf-pct={String(multiwaySpotEval.multiwayMdfPct)}
                                data-multiway-recommended-action={multiwaySpotEval.recommendedAction}
                                onClick={handleCycleMultiwayCount}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: multiwayActiveCount >= 3 ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.16)',
                                    background: multiwayActiveCount >= 3 ? 'rgba(8, 124, 250, 0.22)' : 'rgba(255,255,255,0.05)',
                                    color: multiwayActiveCount >= 3 ? '#86daff' : '#cbd5e1',
                                }}
                            >
                                {`${multiwaySpotEval.activePlayerCount}-Way Pot · MDF ${multiwaySpotEval.multiwayMdfPct}% · Act: ${multiwaySpotEval.recommendedAction}`}
                            </button>

                            {/* Item 17: Fold Protection Toggle & Modal Contract */}
                            <button
                                type="button"
                                data-fold-protection-modal="true"
                                data-fold-protection-enabled={String(foldProtectionEnabled)}
                                data-fold-protection-triggered={String(Boolean(foldProtectionPendingOptionId))}
                                data-fold-protection-would-intercept={String(Boolean(foldProtectionCheck.shouldIntercept))}
                                onClick={() => setFoldProtectionEnabled((p) => !p)}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: foldProtectionEnabled ? '1px solid rgba(56, 189, 248, 0.5)' : '1px solid rgba(255,255,255,0.14)',
                                    background: foldProtectionEnabled ? 'rgba(14, 165, 233, 0.16)' : 'rgba(255,255,255,0.04)',
                                    color: foldProtectionEnabled ? '#7dd3fc' : '#94a3b8',
                                }}
                            >
                                {foldProtectionEnabled ? 'Fold Protection: ON' : 'Fold Protection: OFF'}
                            </button>

                            {/* Item 18: "⚡ Lightning Next Hand" Fast-Fold Zoom Mode */}
                            <button
                                type="button"
                                data-lightning-next-hand-btn="true"
                                data-lightning-zoom-count={String(lightningZoomCount)}
                                onClick={handleLightningNextHand}
                                style={{
                                    padding: '2px 9px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(56, 189, 248, 0.72)',
                                    background: 'linear-gradient(180deg, rgba(25, 129, 236, 0.34) 0%, rgba(7, 55, 126, 0.44) 100%)',
                                    color: '#86daff',
                                }}
                            >
                                {`⚡ Lightning Next Hand (${lightningZoomCount})`}
                            </button>

                            {/* Item 19: Continuous Session Stack Drift & Practice Auto Top-Up to 100 BB */}
                            <button
                                type="button"
                                data-practice-auto-topup-toggle="true"
                                data-auto-topup-enabled={String(autoTopUpEnabled)}
                                data-practice-stack-bb={String(practiceStackReloadState.resultingStackBb)}
                                onClick={() => setAutoTopUpEnabled((p) => !p)}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    border: autoTopUpEnabled ? '1px solid rgba(52, 211, 153, 0.6)' : '1px solid rgba(255,255,255,0.14)',
                                    background: autoTopUpEnabled ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255,255,255,0.04)',
                                    color: autoTopUpEnabled ? '#6ee7b7' : '#94a3b8',
                                }}
                            >
                                {autoTopUpEnabled
                                    ? `Auto Top-Up: 100 BB (${practiceStackReloadState.resultingStackBb} BB)`
                                    : `Float Stack: ${practiceStackReloadState.afterHandBb} BB`}
                            </button>

                            {/* Item 20: Club Arena BBJ / Diamond Jackpot Mini-Plate & Seat Action Bubble */}
                            <button
                                type="button"
                                data-bbj-mini-plate="true"
                                data-bbj-pool-amount={String(bbjPoolAmount)}
                                data-seat-action-bubble="true"
                                onClick={() => setBbjPlateVisible((p) => !p)}
                                style={{
                                    padding: '2px 8px',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 900,
                                    cursor: 'pointer',
                                    border: '1px solid rgba(86, 216, 255, 0.65)',
                                    background: 'rgba(86, 216, 255, 0.18)',
                                    color: '#86daff',
                                }}
                            >
                                {bbjPlateVisible ? `◆ BBJ Pool: ${bbjPoolAmount.toLocaleString()} · Action Bubbles: ON` : '◆ BBJ Plate: Hidden'}
                            </button>
                        </div>

                        {/* Item 5: Seat-Anchored Club Arena SpadeConsole HUD Popover Panel */}
                        <div
                            data-seat-hud-popover="true"
                            data-hud-open={String(Boolean(activeHudSeatPosition))}
                            data-hud-target-seat={activeHudSeatPosition || villainPosition || 'BB'}
                            data-hud-color-tag={villainColorTag}
                            style={{
                                display: activeHudSeatPosition ? 'flex' : 'none',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 8,
                                width: '100%',
                                padding: '6px 10px',
                                borderRadius: 6,
                                background: 'rgba(15, 23, 42, 0.96)',
                                border: '1px solid rgba(56, 189, 248, 0.6)',
                                color: '#86daff',
                                fontSize: 12,
                                fontWeight: 800,
                            }}
                        >
                            <span>
                                {`SpadeConsole Seat HUD (${activeHudSeatPosition || villainPosition || 'BB'}): VPIP ${VILLAIN_NODELOCK_PROFILES[villainNodeLockProfile]?.vpip || 24}% · PFR ${VILLAIN_NODELOCK_PROFILES[villainNodeLockProfile]?.pfr || 19}% · 3-Bet ${VILLAIN_NODELOCK_PROFILES[villainNodeLockProfile]?.threeBet || 8}% · WTSD 27%`}
                            </span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                {['cyan', 'amber', 'red', 'emerald'].map((tagColor) => (
                                    <button
                                        key={tagColor}
                                        type="button"
                                        data-hud-color-tag-btn={tagColor}
                                        onClick={() => setVillainColorTag(tagColor)}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 4,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: villainColorTag === tagColor ? '1.5px solid #fff' : '1px solid rgba(255,255,255,0.2)',
                                            background: 'rgba(255,255,255,0.08)',
                                            color: '#fff',
                                        }}
                                    >
                                        {`Tag: ${tagColor.toUpperCase()}`}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Item 7: Live Pre-Action Checkboxes Bar (`PreActionBar`) */}
                        <div
                            data-pre-action-bar="true"
                            data-armed-pre-action={preActionStatus.selectedPreAction || 'none'}
                            data-pre-action-status={preActionStatus.statusLabel}
                            style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 6,
                                padding: '3px 8px',
                                borderRadius: 6,
                                background: 'rgba(15, 23, 42, 0.86)',
                                border: '1px solid rgba(148, 163, 184, 0.28)',
                                fontSize: 12,
                                fontWeight: 800,
                                color: '#cbd5e1',
                            }}
                        >
                            <span>{`Club Arena Pre-Action Bar: ${preActionStatus.statusLabel}`}</span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                {[
                                    { id: 'check_fold', label: 'Check / Fold' },
                                    { id: 'check', label: 'Auto Check' },
                                    { id: 'call_current', label: 'Call Current' },
                                    { id: 'call_any', label: 'Call Any' },
                                ].map((pa) => {
                                    const isArmed = armedPreAction === pa.id;
                                    return (
                                        <button
                                            key={pa.id}
                                            type="button"
                                            data-pre-action-btn={pa.id}
                                            aria-pressed={isArmed}
                                            onClick={() => setArmedPreAction((prev) => (prev === pa.id ? null : pa.id))}
                                            style={{
                                                padding: '2px 8px',
                                                borderRadius: 4,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: isArmed ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.14)',
                                                background: isArmed ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255,255,255,0.04)',
                                                color: isArmed ? '#e0f2fe' : '#94a3b8',
                                            }}
                                        >
                                            {pa.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Phase 18: Interactive Range Matrix Painter inside Table Study Drawer */}
                        <div
                            data-table-range-matrix-painter="true"
                            data-range-painter-accuracy={String(rangePainterEval.accuracyPct)}
                            data-range-painter-painted-count={String(rangePainterEval.paintedCount)}
                            data-range-painter-revealed={String(rangePainterRevealed)}
                            style={{
                                width: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                padding: '6px 10px',
                                borderRadius: 6,
                                background: 'rgba(9, 23, 39, 0.94)',
                                border: '1px solid #688299',
                                fontSize: 12,
                                color: '#e6f3ff',
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <span style={{ fontWeight: 800, color: '#83deff' }}>
                                    {`Villain Range Matrix Painter (${rangePainterEval.paintedCount}/${rangePainterEval.referenceCount} Clusters · Read Accuracy: ${rangePainterEval.accuracyPct}% · ${rangePainterEval.gradeLabel})`}
                                </span>
                                <div style={{ display: 'inline-flex', gap: 6 }}>
                                    <button
                                        type="button"
                                        data-range-painter-score-btn="true"
                                        aria-pressed={rangePainterRevealed}
                                        onClick={() => setRangePainterRevealed((p) => !p)}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: '1px solid #56d8ff',
                                            background: rangePainterRevealed ? 'rgba(8, 124, 250, 0.35)' : 'rgba(8, 124, 250, 0.16)',
                                            color: '#f4fbff',
                                        }}
                                    >
                                        {rangePainterRevealed ? 'Hide Solver Overlay' : 'Score My Range Read'}
                                    </button>
                                </div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {RANGE_PAINTER_5X5_CLUSTERS.flat().map((cell) => {
                                    const isPainted = paintedRangeCells.includes(cell);
                                    const isRef = rangePainterEval.referenceCells.includes(cell);
                                    return (
                                        <button
                                            key={cell}
                                            type="button"
                                            data-range-painter-cell={cell}
                                            aria-pressed={isPainted}
                                            onClick={() => handleTogglePaintedRangeCell(cell)}
                                            style={{
                                                padding: '2px 6px',
                                                borderRadius: 4,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: rangePainterRevealed && isRef
                                                    ? '1.5px solid #34d399'
                                                    : isPainted
                                                        ? '1px solid #56d8ff'
                                                        : '1px solid rgba(255,255,255,0.14)',
                                                background: isPainted
                                                    ? 'rgba(8, 124, 250, 0.28)'
                                                    : 'rgba(255,255,255,0.04)',
                                                color: isPainted ? '#f4fbff' : '#94a3b8',
                                            }}
                                        >
                                            {cell}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Phase 18: Real-Time Co-Op Study Room & Coach Broadcast Vote Panel */}
                        <div
                            data-coop-study-room-panel="true"
                            data-coop-active-vote={coopBroadcastVote}
                            data-coop-verdict-revealed={String(coopVerdictRevealed)}
                            style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 6,
                                padding: '6px 10px',
                                borderRadius: 6,
                                background: 'rgba(9, 23, 39, 0.94)',
                                border: '1px solid #688299',
                                fontSize: 12,
                                color: '#e6f3ff',
                                fontWeight: 800,
                            }}
                        >
                            <span>
                                {`Co-Op Study Room Poll · Active Vote: ${coopBroadcastVote.toUpperCase()}${coopVerdictRevealed ? ` · Coach Reveal: ${brainSpotEvaluation?.recommendedAction || 'Call / Check'}` : ''}`}
                            </span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                {[
                                    { id: 'fold', label: 'Vote Fold (18%)' },
                                    { id: 'call', label: 'Vote Check/Call (46%)' },
                                    { id: 'raise', label: 'Vote Bet/Raise (36%)' },
                                ].map((vOpt) => (
                                    <button
                                        key={vOpt.id}
                                        type="button"
                                        data-coop-vote-btn={vOpt.id}
                                        aria-pressed={coopBroadcastVote === vOpt.id}
                                        onClick={() => setCoopBroadcastVote(vOpt.id)}
                                        style={{
                                            padding: '2px 8px',
                                            borderRadius: 4,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: coopBroadcastVote === vOpt.id ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.14)',
                                            background: coopBroadcastVote === vOpt.id ? 'rgba(8, 124, 250, 0.28)' : 'rgba(255,255,255,0.04)',
                                            color: coopBroadcastVote === vOpt.id ? '#f4fbff' : '#94a3b8',
                                        }}
                                    >
                                        {vOpt.label}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    data-coop-reveal-verdict-btn="true"
                                    onClick={() => setCoopVerdictRevealed((p) => !p)}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid #34d399',
                                        background: 'rgba(16, 185, 129, 0.2)',
                                        color: '#6ee7b7',
                                    }}
                                >
                                    {coopVerdictRevealed ? 'Hide Coach Verdict' : 'Reveal Coach Verdict'}
                                </button>
                                <button
                                    type="button"
                                    data-copy-coop-study-room="true"
                                    onClick={handleCopyCoopRoomPermalink}
                                    style={{
                                        padding: '2px 8px',
                                        borderRadius: 4,
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        border: '1px solid #83deff',
                                        background: 'rgba(14, 165, 233, 0.18)',
                                        color: '#e0f2fe',
                                    }}
                                >
                                    {coopLinkCopied ? 'Co-Op Link Copied!' : 'Invite Study Group'}
                                </button>
                            </div>
                        </div>

                        {/* Phase 19: Blocker Matrix, Line Consistency, Adaptive Villain Counter, Range Funnel, Tilt Guard & ICM Chop Strip */}
                        <div
                            data-phase19-study-intelligence-strip="true"
                            style={{
                                width: '100%',
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                                gap: 6,
                                padding: '6px 10px',
                                borderRadius: 6,
                                background: 'rgba(9, 23, 39, 0.94)',
                                border: '1px solid #688299',
                                fontSize: 12,
                                color: '#e6f3ff',
                            }}
                        >
                            <div
                                data-blocker-card-removal-matrix="true"
                                data-blocker-value-blocked-pct={String(blockerImpactEval.valueBlockedPct)}
                                data-blocker-bluffs-unblocked-pct={String(blockerImpactEval.bluffsUnblockedPct)}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ fontWeight: 800, color: '#83deff' }}>
                                    {`Blocker Matrix · Value Blocked: ${blockerImpactEval.valueBlockedPct}% · Bluffs Unblocked: ${blockerImpactEval.bluffsUnblockedPct}%`}
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>{blockerImpactEval.primaryEffect}</div>
                            </div>

                            <div
                                data-multistreet-line-consistency="true"
                                data-line-consistency-score={String(lineConsistencyEval.consistencyScore)}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ fontWeight: 800, color: '#6ee7b7' }}>
                                    {`Multi-Street Line Consistency: ${lineConsistencyEval.consistencyScore}/100`}
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>{lineConsistencyEval.lineVerdict}</div>
                            </div>

                            <div
                                data-adaptive-villain-counter="true"
                                data-villain-shifted-profile={adaptiveVillainEval.shiftedProfile}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                    <span style={{ fontWeight: 800, color: '#86daff' }}>
                                        {`Adaptive Villain: ${adaptiveVillainEval.shiftedProfile}`}
                                    </span>
                                    <button
                                        type="button"
                                        data-toggle-adaptive-villain="true"
                                        aria-pressed={adaptiveVillainEnabled}
                                        onClick={() => setAdaptiveVillainEnabled((p) => !p)}
                                        style={{
                                            padding: '1px 6px',
                                            borderRadius: 4,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                            border: '1px solid #56d8ff',
                                            background: adaptiveVillainEnabled ? 'rgba(8, 124, 250, 0.28)' : 'rgba(255,255,255,0.06)',
                                            color: '#f4fbff',
                                        }}
                                    >
                                        {adaptiveVillainEnabled ? 'Auto-Shift: ON' : 'Auto-Shift: OFF'}
                                    </button>
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>{adaptiveVillainEval.counterBadge}</div>
                            </div>

                            <div
                                data-surviving-range-funnel="true"
                                data-surviving-active-pct={String(survivingRangeFunnel.activePct)}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ fontWeight: 800, color: '#83deff' }}>
                                    {`Surviving Range Funnel: ${survivingRangeFunnel.funnelSummary}`}
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>
                                    {`Value: ${survivingRangeFunnel.survivingValueClusters.slice(0, 2).join(', ')}`}
                                </div>
                            </div>

                            <div
                                data-tilt-pacing-guard="true"
                                data-tilt-triggered={String(tiltPacingEval.tiltTriggered)}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ fontWeight: 800, color: tiltPacingEval.tiltTriggered ? '#fca5a5' : '#6ee7b7' }}>
                                    {`Mental Game & Pacing Guard (${tiltPacingEval.recommendedCadenceSeconds}s Cadence)`}
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>{tiltPacingEval.pacingStatus}</div>
                            </div>

                            <div
                                data-icm-chop-simulator="true"
                                data-icm-chop-value={String(tableIcmChopSim.icmChopValue)}
                                data-icm-required-equity={String(tableIcmChopSim.icmRequiredEquityPct)}
                                style={{ padding: '4px 8px', borderRadius: 4, background: 'rgba(4, 13, 24, 0.85)', border: '1px solid rgba(104, 130, 153, 0.45)' }}
                            >
                                <div style={{ fontWeight: 800, color: '#86daff' }}>
                                    {`ICM Chop & Pay-Jump Sim: $${tableIcmChopSim.icmChopValue.toLocaleString()} (Next Jump +$${tableIcmChopSim.nextPayJumpValue.toLocaleString()})`}
                                </div>
                                <div style={{ color: '#b7cede', marginTop: 2 }}>{tableIcmChopSim.recommendation}</div>
                            </div>
                        </div>
                             </div>
                         </details>}
                    </div>
                );
            })()}

                        {/* TABLE AREA - Center */}
            <div className="sp-club-gto-table-area" style={{
                ...styles.tableArea,
                // Reserve head clearance so top-row seats (MP / HJ / SB / BB) never clip
                // against the upper table edge on either desktop or mobile.
                paddingTop: isMobile ? 34 : 24,
                // On a phone the felt fills the table area edge to edge and the
                // gutters beside the oval are too narrow to hold the countdown
                // and the question pill without them reaching into hero's hole
                // cards. Reserve a strip UNDER the felt for them instead, and
                // let the oval shrink into what is left.
                paddingBottom: isMobile ? clubArenaHeroClearPx(viewportWidth) : 12,
            }}>

                <aside className="sp-club-gto-desktop-rail is-left" aria-label="Current Training Decision">
                    <span>Table Spot</span>
                    <strong>{gameTitle || 'GTO Training'}</strong>
                    <p>{`${heroPosition || 'Hero'} vs ${villainPosition || 'Field'} · ${streetLabel} · ${tableStackDepth} BB · Pot ${formatTableAmount(pot)}`}</p>
                    <em>Hand {questionNumber || 1} Of {totalQuestions || 25}</em>
                </aside>

                <aside className="sp-club-gto-desktop-rail is-right" aria-label="Training Session Progress">
                    <span>Training Session</span>
                    <strong>{Math.round(((questionNumber || 1) / Math.max(totalQuestions || 25, 1)) * 100)}% Complete</strong>
                    <div className="sp-club-gto-rail-track"><i style={{ width: `${Math.min(100, ((questionNumber || 1) / Math.max(totalQuestions || 25, 1)) * 100)}%` }} /></div>
                    <p>{gtowAccuracy}% Accuracy · {gtowCurrentStreak || streak || 0} Hand Streak{difficultyLevel > 0 ? ` · Level ${difficultyLevel}` : ''}</p>
                </aside>

                {/* Phase 3: Floating EV Popup */}
                <AnimatePresence>
                    {evPopup && (
                        <motion.div
                            key="ev-popup"
                            initial={{ opacity: 0, y: 10, scale: 0.8 }}
                            animate={{ opacity: 1, y: -20, scale: 1.2 }}
                            exit={{ opacity: 0, y: -40 }}
                            transition={{ duration: 0.6 }}
                            style={{
                                position: 'absolute',
                                top: '45%', left: '50%',
                                x: '-50%',
                                zIndex: 100,
                                fontSize: 28, fontWeight: 900,
                                color: evPopup.color,
                                textShadow: `0 0 20px ${evPopup.color}44, 0 2px 8px rgba(0,0,0,0.5)`,
                                pointerEvents: 'none',
                                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                            }}
                        >
                            {evPopup.value} EV
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* The question used to be printed HERE, as a 15px overlay
                    pinned to the top of the table area -- i.e. on the felt, over
                    the top row of seats. The template puts it in a panel of its
                    own above the table; see styles.questionPanel. Only the
                    settings gear remains in this corner. */}
                <div style={{
                    position: 'absolute',
                    top: 3,
                    left: 0,
                    right: 0,
                    height: 34,
                    zIndex: 5,
                    pointerEvents: 'none',
                }}>
                    {/* Settings Gear — upper right of the table area */}
                    {onConfigClick && (
                        <button
                            onClick={onConfigClick}
                            style={{
                                position: 'absolute',
                                top: 0,
                                right: 8,
                                width: 32,
                                height: 32,
                                borderRadius: '50%',
                                border: trainerConfig ? '1.5px solid rgba(0,212,255,0.4)' : '1px solid rgba(255,255,255,0.15)',
                                background: trainerConfig ? 'rgba(0,212,255,0.12)' : 'rgba(255,255,255,0.06)',
                                color: trainerConfig ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-muted)',
                                fontSize: 16,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                pointerEvents: 'auto',
                                transition: 'all 0.15s ease',
                                boxShadow: trainerConfig ? '0 0 8px rgba(0,212,255,0.15)' : 'none',
                            }}
                            title={trainerConfig ? `Custom: ${trainerConfig.label || 'Custom'}` : 'Configure Trainer'}
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="3" />
                                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                            </svg>
                        </button>
                    )}
                    {/* Active config label — hidden in preset-only view where Customize lives in toolbar */}
                    {trainerConfig && !presetOnly && (
                        <div style={{
                            position: 'absolute',
                            top: 0,
                            // #48: the gear disc starts at right:8 and is 32
                            // wide, so right:46 left a 6px gap that read as the
                            // two controls touching. 52 separates them.
                            right: 52,
                            padding: '3px 8px',
                            borderRadius: 6,
                            background: 'rgba(0,212,255,0.08)',
                            border: '1px solid rgba(0,212,255,0.2)',
                            color: 'var(--sp-accent-cyan)',
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: 0.5,
                            pointerEvents: 'none',
                        }}>
                            {trainerConfig.label || 'Custom'}
                        </div>
                    )}
                </div>

                {/* PREMIUM RACETRACK TABLE — GoldenTemplateTable design */}
                {/* NEW CUSTOM STANDALONE RACETRACK TABLE */}
                <div
                    ref={tableRef}
                    className="sp-club-gto-table"
                    data-training-table="true"
                    data-training-table-shape={playerCount <= 6 ? 'small-ring' : 'full-ring'}
                    style={{ ...styles.basicTable, ...clubTableBox }}
                >

                {/* THE FELT — inset into the rail above. Purely decorative and
                    pointer-transparent; every seat, chip and card is drawn on
                    top of it in the same percentage coordinate space. */}
                <div
                    data-training-felt-theme={feltTheme}
                    style={{
                        ...styles.feltSurface,
                        inset: ui(15),
                        ...(feltTheme === 'emerald'
                            ? { background: 'radial-gradient(ellipse at 50% 42%, rgba(16, 185, 129, 0.22) 0%, rgba(5, 80, 58, 0.14) 55%, transparent 80%)' }
                            : feltTheme === 'sapphire'
                                ? { background: 'radial-gradient(ellipse at 50% 42%, rgba(14, 165, 233, 0.24) 0%, rgba(12, 74, 110, 0.15) 55%, transparent 80%)' }
                                : feltTheme === 'crimson'
                                    ? { background: 'radial-gradient(ellipse at 50% 42%, rgba(225, 29, 72, 0.22) 0%, rgba(110, 18, 42, 0.14) 55%, transparent 80%)' }
                                    : null),
                    }}
                />

                {/* FELT BRAND — the game name burned into the centre of the
                    felt with the product mark beneath it, the way a real table
                    carries the room's logo. Decorative only: pointer-events off
                    and below every seat, chip and card in z-order. */}
                <div style={{
                    position: 'absolute',
                    top: '59%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: '68%',
                    textAlign: 'center',
                    pointerEvents: 'none',
                    zIndex: 1,
                    lineHeight: 1.2,
                }}>
                    <div style={{
                        fontSize: Math.max(12, ui(19)),
                        fontWeight: 800,
                        color: 'rgba(255,255,255,0.90)',
                        letterSpacing: 0.4,
                        textShadow: '0 2px 8px rgba(0,0,0,0.85)',
                    }}>
                        {gameTitle || 'GTO Training'}
                    </div>
                    <div style={{
                        marginTop: ui(3),
                        fontSize: Math.max(12, ui(12)),
                        fontWeight: 800,
                        color: 'rgba(134,218,255,0.92)',
                        letterSpacing: 0.3,
                        textShadow: '0 1px 6px rgba(0,0,0,0.85)',
                    }}>
                        Smarter.Poker
                    </div>
                </div>

                {/* COMPLETE CLUB ARENA RING — every occupied seat stays visible. */}
                <div style={styles.seatsContainer}>
                    {seats.map((seat, index) => {
                        const isHero = index === heroSeatIndex;
                        const isButton = index === getButtonSeatIndex;
                        // #17: the named villain shows the scenario's own stack;
                        // every other seat shows the depth the solve was built at.
                        // Nothing on this table is invented any more.
                        const stackSize = isHero
                            ? heroStack
                            : (index === villainSeatIndex && villainStack ? villainStack : tableStackDepth);
                        // Determine if this villain has folded
                        // HERO-RELATIVE ring index for this ABSOLUTE seat index.
                        // Entry 0 is hero, 1 is the seat to his left, clockwise.
                        const seatRel = ((index - heroSeatIndex) % playerCount + playerCount) % playerCount;
                        // Alias-aware seat matching (see positionSeatIndex).
                        // On the 6-max ring MP and HJ share seat 4 and no seat
                        // is literally named 'MP', so string comparison dropped
                        // every MP entry -- the #18 fold plate simply never
                        // drew on 6-max games. The entry matches this seat when
                        // the ring's own alias table resolves it HERE.
                        const entryMatchesSeat = (a) =>
                            positionSeatIndex(a?.position, playerCount) === index;
                        const villainFolded = !isHero && actionHistory.some(
                            a => entryMatchesSeat(a) && /fold/i.test(a.action)
                        );
                        // Determine if this villain has a speech bubble action
                        const villainSeatAction = !isHero ? (
                            actionHistory.find(entryMatchesSeat)
                            || (index === villainSeatIndex && villainAction ? { action: villainAction } : null)
                        ) : null;

                        // ── SEAT GEOMETRY ────────────────────────────────
                        // SEAT_CONFIGS is HERO-RELATIVE by construction: entry 0
                        // is hero at the bottom of the felt and the rest run
                        // clockwise from him. Absolute `seats` indices are
                        // rotated into that space with
                        //   ((absolute - heroSeatIndex) % playerCount + playerCount) % playerCount
                        // wherever they meet those tables (dealer button and chip
                        // blocks below).
                        const ringSeat = seats[seatRel] || seat;
                        const seatX = ringSeat.x;
                        const seatY = ringSeat.y;
                        const portraitBox = clubArenaSeatPortrait({
                            tableWidth: feltBox.w,
                            playerCount,
                            seatY,
                            isHero,
                            tournament: gameType === 'mtt' || gameType === 'spins' || gameType === 'sng',
                        });
                        const avatarPx = portraitBox.w;
                        const avatarHeightPx = portraitBox.h;
                        const isTopSeat = seatY <= 6;
                        const plateW = isHero ? ui(94) : ui(78);
                        const heroCardSizing = heroCards.length >= 6
                            ? { width: 54, height: 76, step: 21 }
                            : heroCards.length === 5
                                ? { width: 57, height: 80, step: 23 }
                                : heroCards.length === 4
                                    ? { width: 60, height: 84, step: 25 }
                                    : { width: isMobile ? 50 : 58, height: isMobile ? 70 : 81, step: isMobile ? 35 : 40 };
                        const vilCardW = Math.round(33 * (64 / 92));
                        const vilCardH = isNarrow ? 28 : (isMobile ? 30 : 33);
                        const bubbleH = ui(26);
                        const bubbleOverhang = isHero ? 0 : ui(6);

                        // The strongest single cue on the felt is whose turn it
                        // is. In the trainer that is hero, until he has acted.
                        const isActiveSeat = isHero && !showFeedback;
                        const seatLabel = isHero
                            ? (playerName || 'HERO')
                            : (index === villainSeatIndex ? (villainPosition || seat.name) : (seat.name || 'Villain'));

                        return (
                            <motion.div
                                className={`sp-club-gto-seat ${isHero ? 'is-hero' : 'is-villain'}`}
                                data-training-seat={isHero ? 'hero' : 'villain'}
                                data-training-seat-index={index}
                                data-training-seat-position={seat.name}
                                data-training-seat-x={seatX}
                                data-training-seat-y={seatY}
                                data-training-avatar-width={avatarPx}
                                data-training-avatar-height={avatarHeightPx}
                                data-training-bust-scale={portraitBox.bustScale}
                                key={seat.id}
                                initial={reduceMotion ? false : { opacity: 0, scale: 0.86 }}
                                animate={{ opacity: villainFolded ? 0.42 : 1, scale: 1 }}
                                transition={{ delay: reduceMotion ? 0 : index * 0.04, duration: 0.28 }}
                                style={{
                                    ...styles.seat,
                                    ...m.seat,
                                    left: `${seatX}%`,
                                    top: `${seatY}%`,
                                    x: '-50%',
                                    y: '-50%',
                                }}
                            >
                                {/* CLUB ARENA CUTOUT — the production table uses
                                    freestanding character art, not a circular
                                    portrait frame. Keeping the footprint here
                                    still gives cards and nameplates one exact
                                    anchor while removing the dark rectangle
                                    that used to sit behind every character. */}
                                <motion.div
                                    className="sp-club-gto-avatar-frame"
                                    data-seat-avatar-trigger={isHero ? 'hero' : seatLabel}
                                    onClick={() => {
                                        if (!isHero) {
                                            setActiveHudSeatPosition((prev) => (prev === seatLabel ? null : seatLabel));
                                        }
                                    }}
                                    initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{ duration: 0.26, delay: reduceMotion ? 0 : 0.06 }}
                                    style={{
                                        width: avatarPx,
                                        height: avatarHeightPx,
                                        borderRadius: 0,
                                        overflow: 'visible',
                                        position: 'relative',
                                        zIndex: 2,
                                        flexShrink: 0,
                                        background: 'transparent',
                                        border: 0,
                                        boxShadow: 'none',
                                        animation: 'none',
                                        cursor: isHero ? 'default' : 'pointer',
                                        filter: villainFolded
                                            ? 'grayscale(100%) brightness(0.5) drop-shadow(0 4px 4px rgba(0,0,0,0.72))'
                                            : isActiveSeat
                                                ? 'drop-shadow(0 0 9px rgba(255,199,84,0.52)) drop-shadow(0 5px 4px rgba(0,0,0,0.82))'
                                                : 'drop-shadow(0 5px 4px rgba(0,0,0,0.82))',
                                    }}
                                >
                                    {/* seatAvatars is HERO-RELATIVE like every
                                        other seat table here: entry 0 is hero and
                                        1..8 run clockwise from him. `index` is an
                                        ABSOLUTE seat index, so it has to be
                                        rotated -- unrotated, a hero sitting
                                        anywhere but absolute 0 wrapped two
                                        villains onto the same character. Hero is
                                        read straight off heroAvatar rather than
                                        through the rotation, so his own face is
                                        never at the mercy of the deal. */}
                                    <SeatAvatar
                                        src={isHero
                                            ? heroAvatar
                                            : seatAvatars[seatRel]}
                                        label={seatLabel}
                                        fontSize={Math.max(12, Math.round(avatarPx * 0.42))}
                                        tableCutout
                                        bustScale={portraitBox.bustScale}
                                    />
                                </motion.div>

                                {/* NAMEPLATE — name on one line, stack on the next.
                                    Anchor for hero's hole cards, which hang off
                                    its right edge and overlap it slightly. */}
                                <motion.div
                                    initial={reduceMotion ? false : { y: 8, opacity: 0 }}
                                    animate={{ y: 0, opacity: 1 }}
                                    transition={{ duration: 0.26, delay: reduceMotion ? 0 : 0.12 }}
                                    style={{
                                        position: 'relative',
                                        zIndex: 3,
                                        boxSizing: 'border-box',
                                        marginTop: -ui(8),
                                        minWidth: plateW,
                                        maxWidth: plateW,
                                        padding: `${ui(3)}px ${ui(9)}px ${ui(4)}px`,
                                        borderRadius: ui(8),
                                        textAlign: 'center',
                                        lineHeight: 1.18,
                                        background: 'linear-gradient(180deg, rgba(20,20,23,0.97) 0%, rgba(6,6,8,0.98) 100%)',
                                        border: `1px solid ${isActiveSeat ? 'rgba(255,199,84,0.95)' : 'rgba(214,163,42,0.75)'}`,
                                        boxShadow: isActiveSeat
                                            ? '0 5px 12px rgba(0,0,0,0.6), 0 0 16px rgba(255,199,84,0.45), inset 0 1px 0 rgba(255,255,255,0.06)'
                                            : '0 5px 12px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)',
                                    }}
                                >
                                    <div
                                        title={seatLabel}
                                        style={{
                                            fontSize: Math.max(12, ui(11)),
                                            fontWeight: 800,
                                            letterSpacing: 0.4,
                                            textTransform: 'uppercase',
                                            color: '#ffffff',
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            maxWidth: '100%',
                                        }}
                                    >
                                        {seatLabel}
                                    </div>
                                    <div
                                        data-seat-stack-display="true"
                                        data-training-raw-control="true"
                                        data-allow-small="true"
                                        data-compact="true"
                                        data-display-toggle-source="seat-stack"
                                        data-unit-toggle-entry="seat-stack"
                                        data-display-unit={displayInChips ? 'CHIPS' : 'BB'}
                                        data-seat-is-hero={isHero ? 'true' : 'false'}
                                        data-display-mode={displayMode}
                                        data-stack-bb={String(stackSize)}
                                        role="button"
                                        tabIndex={0}
                                        aria-label="Toggle Display Units Seat Stack"
                                        onClick={handleToggleDisplayUnit}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handleToggleDisplayUnit(e);
                                            }
                                        }}
                                        title="Click to toggle BB / Chips (Club Arena 1:1)"
                                        style={{
                                            fontSize: Math.max(12, ui(11)),
                                            fontWeight: 800,
                                            fontVariantNumeric: 'tabular-nums',
                                            color: isActiveSeat ? '#86daff' : '#dbe8f4',
                                            whiteSpace: 'nowrap',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {formatTableAmount(stackSize)}
                                    </div>
                                    {/* PKO Bounty & Exploitative Villain Read Badge */}
                                    {!isHero && index === villainSeatIndex && (() => {
                                        const gId = String(gameId || '').toLowerCase();
                                        const rawBounty = scenario?.bountyBb ?? scenario?.bountyAmount ?? scenario?.bountyChips ?? (typeof scenario?.bounty === 'number' ? scenario.bounty : null);
                                        const isFiniteSeatMetric = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v));
                                        const hasNumericBounty = isFiniteSeatMetric(rawBounty) && Number(rawBounty) > 0;
                                        const isPkoSpot = hasNumericBounty || gId === 'mtt-005' || gId === 'mtt-020' || Boolean(scenario?.bounty || scenario?.isPKO || /bounty|pko/i.test(String(gameTitle || '')));
                                        const statsObj = scenario?.villainStats || scenario?.hudStats || null;
                                        const vpipVal = statsObj?.vpip ?? scenario?.vpip ?? null;
                                        const pfrVal = statsObj?.pfr ?? scenario?.pfr ?? null;
                                        const threeBetVal = statsObj?.threeBet ?? statsObj?.three_bet ?? scenario?.threeBet ?? null;
                                        const hasHudStats = isFiniteSeatMetric(vpipVal) && isFiniteSeatMetric(pfrVal);
                                        const isExploitSpot = hasHudStats || gId === 'adv-003' || gId === 'adv-015' || gId === 'adv-016' || gId === 'cash-020' || Boolean(scenario?.villainProfile || scenario?.archetype);
                                        return (
                                            <>
                                                {isPkoSpot && (
                                                    <div
                                                        data-training-bounty-badge="true"
                                                        data-bounty-authority={hasNumericBounty ? 'scenario' : 'reference'}
                                                        style={{
                                                            marginTop: 1,
                                                            fontSize: 12,
                                                            fontWeight: 900,
                                                            letterSpacing: 0.4,
                                                            color: '#86daff',
                                                            background: 'rgba(86, 216, 255,0.14)',
                                                            border: '1px solid rgba(86, 216, 255,0.45)',
                                                            borderRadius: 4,
                                                            padding: '0 4px',
                                                            lineHeight: 1.25,
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        {hasNumericBounty ? `★ ${rawBounty} BB BOUNTY` : '★ REF PKO'}
                                                    </div>
                                                )}
                                                {isExploitSpot && (
                                                    <div
                                                        data-training-villain-hud="true"
                                                        data-hud-authority={hasHudStats ? 'scenario' : 'reference'}
                                                        style={{
                                                            marginTop: 1,
                                                            fontSize: 12,
                                                            fontWeight: 900,
                                                            letterSpacing: 0.3,
                                                            color: '#38bdf8',
                                                            background: 'rgba(56,189,248,0.14)',
                                                            border: '1px solid rgba(56,189,248,0.4)',
                                                            borderRadius: 4,
                                                            padding: '0 4px',
                                                            lineHeight: 1.25,
                                                            whiteSpace: 'nowrap',
                                                        }}
                                                    >
                                                        {hasHudStats
                                                            ? `${vpipVal}/${pfrVal}/${threeBetVal ?? '--'}`
                                                            : `REF: ${String(scenario?.villainProfile || scenario?.archetype || 'POOL').slice(0, 8).toUpperCase()}`}
                                                    </div>
                                                )}
                                            </>
                                        );
                                    })()}

                                    {/* Dealer Button — rendered at table level per
                                        DEALER_BUTTON_AND_CHIP_POSITIONS_LAW.md */}

                                </motion.div>

                                    {/* Club Arena anchors the hero's hand to the
                                        complete seat footprint, not to the much
                                        narrower nameplate. This keeps 2–6 cards
                                        beside the avatar at every table size. */}
                                    {isHero && heroCards.length > 0 && (
                                        <div style={{
                                            position: 'absolute',
                                            left: 'calc(100% + 1px)',
                                            top: 0,
                                            display: 'flex',
                                            width: 'max-content',
                                            alignItems: 'flex-start',
                                            zIndex: 6,
                                            pointerEvents: 'none',
                                            filter: 'drop-shadow(0 8px 12px rgba(0,0,0,0.72))',
                                        }}>
                                            {heroCards.map((card, cardIndex) => {
                                                const center = cardIndex - ((heroCards.length - 1) / 2);
                                                const isFannedHand = heroCards.length >= 4;

                                                return (
                                                    <motion.img
                                                        className="sp-club-gto-hero-card"
                                                        key={`hero-seat-${cardIndex}-${questionNumber}-${card}`}
                                                        src={getCardPath(card)}
                                                        alt={card}
                                                        initial={reduceMotion ? false : {
                                                            x: -ui(34),
                                                            y: -ui(26),
                                                            rotate: -24,
                                                            opacity: 0,
                                                            scale: 0.72,
                                                        }}
                                                        animate={{
                                                            x: 0,
                                                            y: isFannedHand ? center * center * 1.4 : 0,
                                                            rotate: isFannedHand ? center * 3 : 0,
                                                            opacity: 1,
                                                            scale: 1,
                                                        }}
                                                        transition={{
                                                            delay: reduceMotion ? 0 : 0.04 + cardIndex * 0.06,
                                                            duration: 0.26,
                                                            type: 'spring',
                                                            stiffness: 240,
                                                            damping: 22,
                                                        }}
                                                        style={{
                                                            width: heroCardSizing.width,
                                                            height: heroCardSizing.height,
                                                            flexShrink: 0,
                                                            marginLeft: cardIndex === 0
                                                                ? 0
                                                                : heroCardSizing.step - heroCardSizing.width,
                                                            borderRadius: 6,
                                                            transformOrigin: 'bottom center',
                                                            boxShadow: '0 8px 18px rgba(0,0,0,0.76)',
                                                            border: fourColorDeck && typeof card === 'string' && card.length >= 2
                                                                ? (card[1].toLowerCase() === 'd'
                                                                    ? '2px solid #38bdf8'
                                                                    : card[1].toLowerCase() === 'c'
                                                                        ? '2px solid #22c55e'
                                                                        : card[1].toLowerCase() === 'h'
                                                                            ? '2px solid #f87171'
                                                                            : '2px solid rgba(255,255,255,0.92)')
                                                                : '2px solid rgba(255,255,255,0.9)',
                                                        }}
                                                    />
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Villain: face-down cards, centered under the
                                        plate. ACTIVE_HAND_GLOW_LAW: active hands
                                        pulse a golden halo; folded hands stay
                                        visible but grey out. */}
                                    {!isHero && (
                                        <div style={{
                                            position: 'absolute',
                                            left: '50%',
                                            top: ui(5),
                                            width: avatarPx * 1.25,
                                            height: vilCardH * 1.2,
                                            transform: 'translateX(-50%)',
                                            zIndex: 1,
                                            ...(villainFolded
                                                ? { filter: 'grayscale(100%) brightness(0.5)', opacity: 0.6 }
                                                : null),
                                        }}>
                                            {Array.from({ length: Math.max(2, heroCards.length) }, (_, ci) => (
                                                <motion.img
                                                    key={`vc-${ci}`}
                                                    // Villain backs follow the player's saved
                                                    // Club Arena theme, like the felt
                                                    // (Dan 2026-08-30). Was hardcoded classic red.
                                                    src={arenaTheme ? arenaTheme.cardBackUrl : '/hub/club-arena/cards/backs/table/classic_red.webp'}
                                                    alt=""
                                                    initial={reduceMotion ? false : { y: -ui(18), rotate: ci ? 14 : -14, opacity: 0 }}
                                                    animate={{
                                                        y: 0,
                                                        rotate: (ci - (Math.max(2, heroCards.length) - 1) / 2) * 7,
                                                        opacity: 1,
                                                    }}
                                                    transition={{ delay: reduceMotion ? 0 : 0.06 + ci * 0.06, duration: 0.24 }}
                                                    style={{
                                                        position: 'absolute',
                                                        left: '50%',
                                                        bottom: 0,
                                                        width: vilCardW,
                                                        height: vilCardH,
                                                        marginLeft: -vilCardW / 2,
                                                        borderRadius: ui(3),
                                                        transformOrigin: '50% 100%',
                                                        boxShadow: '0 3px 8px rgba(0,0,0,0.65)',
                                                    }}
                                                />
                                            ))}
                                        </div>
                                    )}

                                    {/* Villain action bubble — pinned to the seat's
                                        own upper-right corner so it can never travel
                                        off the felt and over the HUD header. */}
                                    {villainSeatAction && villainSeatAction.action && (
                                        <motion.div
                                            data-training-seat-action="true"
                                            initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.9 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            transition={{ duration: 0.22, delay: reduceMotion ? 0 : 0.18 }}
                                            style={{
                                                ...styles.villainActionBubble,
                                                top: isTopSeat
                                                    ? Math.max(0, (avatarHeightPx - bubbleH) / 2)
                                                    : -bubbleH,
                                                right: isTopSeat && seatX > 50
                                                    ? 'auto'
                                                    : (isTopSeat ? -plateW : -bubbleOverhang),
                                                left: isTopSeat && seatX > 50 ? -plateW : 'auto',
                                                padding: `${ui(3)}px ${ui(7)}px`,
                                                fontSize: Math.max(12, ui(11)),
                                                minWidth: ui(54),
                                                maxWidth: Math.max(108, plateW + ui(48)),
                                                boxSizing: 'border-box',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                borderRadius: ui(9),
                                            }}
                                            title={`${villainSeatAction.action}${(villainSeatAction.amount ?? villainSeatAction.size) ? ` ${villainSeatAction.amount ?? villainSeatAction.size}` : ''}`}
                                        >
                                            {formatShortClubAction(villainSeatAction.action, villainSeatAction.amount ?? villainSeatAction.size)}
                                            <div style={{
                                                ...styles.speechTail,
                                                bottom: -ui(7),
                                                borderLeft: `${ui(7)}px solid transparent`,
                                                borderRight: `${ui(7)}px solid transparent`,
                                                borderTop: `${ui(7)}px solid #dc2626`,
                                            }} />
                                        </motion.div>
                                    )}
                                </motion.div>
                        );
                    })}
                </div>


                {/* DEALER BUTTON — positions per DEALER_BUTTON_AND_CHIP_POSITIONS_LAW.md */}
                {(() => {
                    if (dealerButtonSeatIndex < 0) return null; // seat unknown: draw nothing
                    const btnRel = ((dealerButtonSeatIndex - heroSeatIndex) % playerCount + playerCount) % playerCount;
                    const owner = seats[btnRel];
                    if (!owner) return null;
                    const btnPos = clubArenaDealerPosition(
                        owner,
                        { w: feltBox.w, h: feltBox.h },
                        seatPodPx(viewportWidth, btnRel === 0),
                    );
                    return (
                        <div
                            className="sp-club-gto-dealer-button"
                            data-training-dealer-button="true"
                            data-training-dealer-seat-relative={btnRel}
                            data-training-marker-x={btnPos.x}
                            data-training-marker-y={btnPos.y}
                            style={{
                            ...styles.dealerButton,
                            // BUTTONS ARE PART OF THE THEME too (Dan 2026-08-30). The dealer
                            // marker is the only real button on this surface, so it is the
                            // only thing button_id can paint here; the rest of Arena's
                            // control tokens style Fold/Check/Raise, which this table has none of.
                            ...(arenaTheme?.dealerButton
                                ? { background: arenaTheme.dealerButton.bg, color: arenaTheme.dealerButton.color }
                                : null),
                            top: `${btnPos.y}%`,
                            left: `${btnPos.x}%`,
                            width: ui(22),
                            height: ui(22),
                            fontSize: Math.max(12, ui(11)),
                        }}>
                            D
                        </div>
                    );
                })()}

                {/* BET CHIPS - positions per DEALER_BUTTON_AND_CHIP_POSITIONS_LAW.md.
                    CHIP_STACK_LAW requires a chip stack wherever a seat has money
                    in front of it. Before this the felt showed a pot total but never
                    the per-seat bets that produced it, so a villain "raises 3bb" had
                    no representation on the table at all. */}
                {(() => {
                    const isPreflopStreet = streetLabel === 'PREFLOP';

                    // committedFor() is the SAME function the POT pill sums over
                    // (potMath.js). The chips in front of the seats and the number
                    // in the middle are one calculation, so they cannot disagree.
                    return seats.map((seat, index) => {
                        const amount = committedFor(seat, actionHistory, isPreflopStreet);
                        if (!amount || amount <= 0) return null;
                        // Only seats actually shown on the felt get chips.
                        const isHeroSeat = index === heroSeatIndex;
                        // Same alias-aware match as the seat block above --
                        // a chip must not be hidden (or shown) by a name the
                        // ring spells differently than the history does.
                        const shown = isHeroSeat
                            || index === villainSeatIndex
                            || actionHistory.some(
                                (a) => positionSeatIndex(a?.position, playerCount) === index
                            );
                        if (!shown) return null;
                        // Same absolute-vs-hero-relative mismatch as the dealer
                        // button: `index` walks absolute seats while the Club
                        // Arena ring is measured from hero. Rotate first.
                        const chipRel = ((index - heroSeatIndex) % playerCount + playerCount) % playerCount;
                        const ringSeat = seats[chipRel];
                        if (!ringSeat) return null;
                        const pos = clubArenaChipPosition(
                            ringSeat,
                            { w: feltBox.w, h: feltBox.h },
                            seatPodPx(viewportWidth, chipRel === 0),
                        );
                        // Chips travel from the seat they were bet from toward
                        // the pot and settle in their law-defined slot. Keyed on
                        // the amount so a NEW bet re-runs the slide and an
                        // unchanged one does not.
                        // Travel from where the seat is DRAWN, which is its
                        // hero-relative ring slot, not from its position's
                        // coordinates -- otherwise the chips fly in from an
                        // empty patch of felt whenever hero is not on the button.
                        const srcTop = isHeroSeat ? 100 : ringSeat.y;
                        const srcLeft = ringSeat.x;
                        return (
                            <motion.div
                                className="sp-club-gto-chip-stack"
                                data-training-chip-seat-index={index}
                                data-training-chip-seat-relative={chipRel}
                                data-training-chip-amount={amount}
                                data-training-marker-x={pos.x}
                                data-training-marker-y={pos.y}
                                key={`chip-${index}-${amount}`}
                                initial={reduceMotion
                                    ? false
                                    : { top: `${srcTop}%`, left: `${srcLeft}%`, opacity: 0, scale: 0.55 }}
                                animate={{ top: `${pos.y}%`, left: `${pos.x}%`, opacity: 1, scale: 1 }}
                                transition={{ duration: reduceMotion ? 0 : 0.34, ease: [0.22, 0.9, 0.3, 1] }}
                                style={{
                                    ...styles.chipStack,
                                    top: `${pos.y}%`,
                                    left: `${pos.x}%`,
                                    gap: ui(4),
                                    padding: `${ui(2)}px ${ui(7)}px ${ui(2)}px ${ui(3)}px`,
                                    borderRadius: ui(10),
                                }}
                            >
                                <span
                                    className="sp-club-gto-chip-disc"
                                    style={{
                                        ...styles.chipDisc,
                                        ...getClubArenaChipStyle(amount),
                                        width: ui(13),
                                        height: ui(13),
                                    }}
                                />
                                <span style={{ ...styles.chipAmount, fontSize: Math.max(12, ui(11)) }}>{formatTableAmount(amount)}</span>
                            </motion.div>
                        );
                    });
                })()}

                {/* BOARD CARDS — Multi-street-aware dealing animation */}
                {visibleBoard.length > 0 && (
                    <div className="sp-club-gto-board" style={{...styles.boardCards, ...m.boardCards}}>
                        {(() => {
                            // Stable per-hand key: multi-street streets share the same
                            // questionNumber (see the reset effect), so existing street
                            // cards keep their identity and never re-deal mid-hand.
                            const handKey = isMultiStreetActive
                                ? `ms-${questionNumber}`
                                : (question?.id || question?.scenario?.id || `q-${questionNumber}`);
                            // Synchronous previous-board length (per question) — a card is
                            // "new" when the board grew past the previous street's length.
                            const prevBoardLen = prevBoardLenRef.current.qn === questionNumber
                                ? prevBoardLenRef.current.len
                                : 0;
                            return visibleBoard.map((card, i) => {
                            const isNewStreetCard = isMultiStreetActive && prevBoardLen > 0 && i >= prevBoardLen;
                            const isExistingCard = isMultiStreetActive && prevBoardLen > 0 && i < prevBoardLen;

                            return (
                                <motion.div
                                    key={`${handKey}-${card}-${i}`}
                                    initial={(isExistingCard || reduceMotion)
                                        ? { y: 0, rotateY: 0, scale: 1, opacity: 1 } // Existing cards: no re-animation
                                        : isNewStreetCard
                                            ? { y: -70, rotateY: 180, scale: 0.5, opacity: 0 } // New street card
                                            : { y: -52, rotateY: 180, scale: 0.65, opacity: 0 } // Initial deal
                                    }
                                    animate={{ y: 0, rotateY: 0, scale: 1, opacity: 1 }}
                                    transition={(isExistingCard || reduceMotion)
                                        ? { duration: 0 } // Instant — no animation for existing cards
                                        : isNewStreetCard
                                            ? { delay: 0.06, duration: 0.34, type: 'spring', stiffness: 220, damping: 20 }
                                            // Whole flop is on the felt inside 250ms of stagger.
                                            : { delay: i * 0.06, duration: 0.3, type: 'spring', stiffness: 220, damping: 20 }
                                    }
                                    onAnimationComplete={() => {
                                        if (!isExistingCard) SoundEngine.play('card_flip');
                                    }}
                                    style={{ perspective: 600, transformStyle: 'preserve-3d', position: 'relative' }}
                                >
                                    <img
                                        className="sp-club-gto-board-card"
                                        src={getCardPath(card)}
                                        alt={card}
                                        style={{
                                            ...styles.boardCard,
                                            ...m.boardCard,
                                            width: ui(50),
                                            height: ui(70),
                                            borderRadius: ui(6),
                                            backfaceVisibility: 'hidden',
                                            // Highlight new street card with a glow
                                            ...(isNewStreetCard ? {
                                                boxShadow: '0 0 12px 3px rgba(251, 146, 60, 0.5), 0 0 24px 6px rgba(251, 146, 60, 0.2)',
                                            } : {}),
                                            ...(fourColorDeck && typeof card === 'string' && card.length >= 2 ? {
                                                outline: card[1].toLowerCase() === 'd'
                                                    ? '2px solid #38bdf8'
                                                    : card[1].toLowerCase() === 'c'
                                                        ? '2px solid #22c55e'
                                                        : card[1].toLowerCase() === 'h'
                                                            ? '2px solid #f87171'
                                                            : 'none',
                                            } : {}),
                                        }}
                                    />
                                    {/* New card indicator dot */}
                                    {isNewStreetCard && (
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0 }}
                                            animate={{ opacity: [0, 1, 0], scale: [0.5, 1, 0.5] }}
                                            transition={{ delay: 1, duration: 2, repeat: 1 }}
                                            style={{
                                                position: 'absolute', bottom: -6, left: '50%', x: '-50%',
                                                width: 6, height: 6, borderRadius: '50%',
                                                background: 'var(--sp-accent-orange)', boxShadow: '0 0 6px #fb923c',
                                            }}
                                        />
                                    )}
                                </motion.div>
                            );
                            });
                        })()}

                        {/* DEALING THE NEXT STREET — a face-down slot where the
                            card is about to land. See the showDealing note. */}
                        {showDealing && isMultiStreetActive && visibleBoard.length >= 3 && visibleBoard.length < 5 && (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.85 }}
                                animate={reduceMotion ? { opacity: 1, scale: 1 } : { opacity: [0.45, 0.9, 0.45], scale: 1 }}
                                transition={reduceMotion ? { duration: 0 } : { repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                                style={{
                                    width: ui(50),
                                    height: ui(70),
                                    borderRadius: ui(6),
                                    flexShrink: 0,
                                    background: 'linear-gradient(180deg, rgba(9,45,34,0.9) 0%, rgba(5,26,20,0.95) 100%)',
                                    border: '1px dashed rgba(251, 146, 60, 0.55)',
                                    boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.5)',
                                }}
                            />
                        )}

                        {/* Street separator line between flop and turn/river.
                            The denominator counts the dealing placeholder too --
                            it is a flex child, so it widens the row, and leaving
                            it out slid the separator off the flop/turn boundary
                            for the whole time the next card was in flight. */}
                        {isMultiStreetActive && visibleBoard.length > 3 && (
                            <div style={{
                                position: 'absolute',
                                left: `${(3 / (visibleBoard.length + ((showDealing && visibleBoard.length < 5) ? 1 : 0))) * 100}%`,
                                top: '10%', height: '80%', width: 1,
                                background: 'rgba(251, 146, 60, 0.3)',
                                pointerEvents: 'none',
                            }} />
                        )}
                    </div>
                )}

                {/* PREFLOP: Deck placeholder when no board cards */}
                {visibleBoard.length === 0 && (
                    <div className="sp-club-gto-board" style={{...styles.boardCards, ...m.boardCards}}>
                        <motion.div
                            animate={{ opacity: [0.3, 0.5, 0.3] }}
                            transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
                            style={{ display: 'flex', gap: 2 }}
                        >
                            {[0, 1, 2].map(i => (
                                <div key={i} style={{
                                    width: ui(50), height: ui(70), borderRadius: ui(6),
                                    background: 'linear-gradient(180deg, rgba(9,45,34,0.85) 0%, rgba(5,26,20,0.9) 100%)',
                                    border: '1px solid rgba(0,212,255,0.10)',
                                    boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.5)',
                                }} />
                            ))}
                        </motion.div>
                    </div>
                )}

                {/* POT DISPLAY — Clean centered display (GAP 5).
                    Preflop scenarios without an explicit pot default to the blinds (1.5bb). */}
                {displayPot > 0 && (
                    <motion.div
                        className="sp-club-gto-pot"
                        data-training-pot={displayPot}
                        data-club-arena-pot-pill="true"
                        data-training-raw-control="true"
                        data-allow-small="true"
                        data-compact="true"
                        data-pot-display-mode-toggle="true"
                        data-display-toggle-source="pot-pill"
                        data-unit-toggle-entry="pot-pill"
                        data-display-unit={displayInChips ? 'CHIPS' : 'BB'}
                        data-display-mode={displayMode}
                        role="button"
                        tabIndex={0}
                        aria-label="Toggle Display Units Pot Pill"
                        onClick={handleToggleDisplayUnit}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleToggleDisplayUnit(e);
                            }
                        }}
                        title="Click to toggle between BB and Chips (Club Arena 1:1)"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        style={{
                            ...styles.pot,
                            ...m.pot,
                            top: `${potPlacement.topPct}%`,
                            x: '-50%',
                            // #48 follow-up: below the board the percentage names
                            // the pill's TOP edge, so it is nudged down by a fixed
                            // gap instead of pulled up by half its own height.
                            y: potPlacement.belowBoard ? ui(8) : '-50%',
                            padding: `${ui(4)}px ${ui(12)}px ${ui(5)}px`,
                            borderRadius: ui(11),
                            background: 'linear-gradient(180deg, rgba(6,11,22,0.82) 0%, rgba(3,6,14,0.88) 100%)',
                            border: '1px solid rgba(0,212,255,0.22)',
                            boxShadow: '0 6px 16px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.05)',
                            gap: ui(2),
                            cursor: 'pointer',
                        }}
                    >
                        <span style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: ui(6),
                            fontSize: Math.max(12, ui(15)),
                            fontWeight: 800,
                            color: 'var(--sp-fg)',
                            fontVariantNumeric: 'tabular-nums',
                        }}>
                            <span
                                className="sp-club-gto-chip-disc"
                                style={{
                                    ...styles.chipDisc,
                                    ...getClubArenaChipStyle(displayPot),
                                    width: ui(14),
                                    height: ui(14),
                                    borderRadius: '50%',
                                    flexShrink: 0,
                                }}
                            />
                            <span style={{ fontSize: Math.max(12, ui(10)), fontWeight: 900, letterSpacing: 1.1, color: '#86daff' }}>POT</span>
                            {formatTableAmount(displayPot, { unit: false })}
                            <span style={{ fontSize: Math.max(12, ui(9)), fontWeight: 700, color: 'rgba(255,255,255,0.45)', marginLeft: -ui(3) }}>
                                {displayMode === 'chips' ? 'CHIPS' : 'BB'}
                            </span>
                        </span>
                        {/* SPR + Pot Odds + Street Bet + Tournament ICM Indicator */}
                        <div data-club-arena-street-pot-pill="true" style={styles.potOverlayRow}>
                            {spr && <span style={styles.potOverlayBadge}>SPR: {spr}</span>}
                            {potOdds && <span style={styles.potOverlayBadge}>Odds: {potOdds}%</span>}
                            {Number(scenario?.villainBet) > 0 && (
                                <span style={{ ...styles.potOverlayBadge, color: '#38bdf8', borderColor: 'rgba(56,189,248,0.4)' }}>
                                    Bet: {formatTableAmount(scenario.villainBet)}
                                </span>
                            )}
                            {(() => {
                                const gId = String(gameId || '').toLowerCase();
                                const rawBf = scenario?.bubbleFactor ?? scenario?.icmBubbleFactor ?? null;
                                const hasBf = Number.isFinite(Number(rawBf)) && Number(rawBf) > 0;
                                const rawPressure = typeof scenario?.payoutPressure === 'string' ? scenario.payoutPressure : null;
                                const isIcmSpot = hasBf || Boolean(rawPressure) || ['mtt-001', 'mtt-002', 'mtt-003', 'mtt-004', 'mtt-006', 'mtt-007', 'mtt-010', 'mtt-011', 'mtt-012', 'mtt-013', 'mtt-017', 'mtt-023', 'final-table-sim'].includes(gId)
                                    || gId.startsWith('sng-')
                                    || Boolean(scenario?.icmPressure || scenario?.isICM || /icm|bubble|satellite|final table/i.test(String(gameTitle || '')));
                                if (!isIcmSpot) return null;
                                return (
                                    <span
                                        data-training-icm-badge="true"
                                        data-icm-authority={hasBf || rawPressure ? 'scenario' : 'reference'}
                                        style={{
                                            ...styles.potOverlayBadge,
                                            color: '#86daff',
                                            borderColor: 'rgba(86, 216, 255, 0.45)',
                                            background: 'rgba(86, 216, 255, 0.14)',
                                        }}
                                    >
                                        {hasBf ? `ICM BF ${rawBf}x` : rawPressure ? `ICM: ${rawPressure}` : 'ICM REF'}
                                    </span>
                                );
                            })()}
                        </div>
                    </motion.div>
                )}

                {/* HERO ACTION CHIP FLIGHT — animates when Hero calls, bets, raises, or shoves */}
                <AnimatePresence>
                    {heroActionFlight && (
                        <motion.div
                            key={heroActionFlight.key}
                            className="sp-club-gto-chip-flight"
                            data-training-hero-chip-flight="true"
                            initial={reduceMotion
                                ? { top: `${potPlacement.topPct}%`, left: '50%', opacity: 1, scale: 1 }
                                : { top: '82%', left: '50%', opacity: 0.95, scale: 0.75 }}
                            animate={{ top: `${potPlacement.topPct}%`, left: '50%', opacity: [1, 1, 0], scale: [1, 1.08, 0.9] }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: reduceMotion ? 0.01 : 0.48, ease: [0.22, 0.9, 0.3, 1] }}
                            style={{
                                ...styles.chipStack,
                                x: '-50%',
                                y: '-50%',
                                zIndex: 18,
                                pointerEvents: 'none',
                                gap: ui(4),
                                padding: `${ui(2)}px ${ui(7)}px ${ui(2)}px ${ui(3)}px`,
                                borderRadius: ui(10),
                            }}
                        >
                            <span
                                className="sp-club-gto-chip-disc"
                                style={{
                                    ...styles.chipDisc,
                                    ...getClubArenaChipStyle(heroActionFlight.amount),
                                    width: ui(13),
                                    height: ui(13),
                                }}
                            />
                            <span style={{ ...styles.chipAmount, fontSize: Math.max(12, ui(11)) }}>
                                {formatTableAmount(heroActionFlight.amount)}
                            </span>
                        </motion.div>
                    )}
                </AnimatePresence>
                </div> {/* END basicTable */}

                {/* ═══ FELT CORNER RAIL ═══════════════════════════════════
                    The template hangs two things off the bottom corners of the
                    table, OUTSIDE the oval: the countdown at the lower left and
                    the "Question N of M" pill at the lower right. This rail is
                    centred like the table and a little wider than it, so on a
                    desktop the pair sit in the gutter beside the oval and on a
                    phone they tuck into the oval's bottom corners -- which the
                    rounded rail leaves empty at every size. Both clear hero's
                    cluster: hero owns the middle of the bottom edge. */}
                <div style={styles.feltCornerRail}>
                    <div style={{
                        ...styles.feltCornerRailInner,
                        width: isMobile ? '100%' : '96%',
                    }}>
                        <div style={{ ...styles.countdownSlot, bottom: isMobile ? 1 : 10 }}>
                            <CountdownTimer
                                seconds={trainerConfig?.timerSeconds || 30}
                                questionNumber={questionNumber}
                                // One decision = one clock. See decisionKey.
                                resetKey={decisionKey}
                                showFeedback={showFeedback}
                                active={trainerConfig?.timerEnabled || false}
                                variant="plate"
                                compact={isMobile}
                                onTimeExpired={() => {
                                    // Expiry takes the real passive action -- fold facing a
                                    // bet, check when checking is free -- graded with the
                                    // classification the solver gives THAT action, and the
                                    // feedback banner says TIME so it is never passed off
                                    // as the player's pick. The old handler fell back to
                                    // opts[0], i.e. it silently graded the FIRST option the
                                    // player never chose. It also called onAnswer directly,
                                    // skipping the grouped-difficulty resolution and the
                                    // double-answer latch; routing through
                                    // handleAnswerWithGrouping closes the race where a
                                    // click lands in the same tick as the clock hitting 0
                                    // (this callback fires from setTimeout(0) with a stale
                                    // closure -- only answerSubmittedRef is current here).
                                    if (answerSubmittedRef.current || showFeedback || selectedAnswer) return;
                                    const opts = displayOptions || [];
                                    const pick = (re) => opts.find(o => re.test(o.text || o.label || ''));
                                    const autoOpt = pick(/fold/i) || pick(/check/i);
                                    if (autoOpt) {
                                        setTimeExpired(/fold/i.test(autoOpt.text || autoOpt.label || '') ? 'fold' : 'check');
                                        handleAnswerWithGrouping(autoOpt.id || autoOpt, { timedOut: true });
                                        SoundEngine.play('wrong');
                                    } else {
                                        // No passive action exists (not a spot the engines
                                        // produce). Mark the expiry visibly and leave the
                                        // decision unanswered rather than invent a pick.
                                        setTimeExpired('none');
                                    }
                                }}
                            />
                        </div>
                        {timeExpired === 'none' && !showFeedback && !selectedAnswer && (
                            <div style={{
                                position: 'absolute', bottom: isMobile ? 1 : 10, left: 0,
                                padding: '4px 9px', borderRadius: 8,
                                fontSize: 12, fontWeight: 800, letterSpacing: 0.8,
                                color: 'var(--sp-accent-red)',
                                border: '1px solid rgba(239,68,68,0.45)',
                                background: 'rgba(20,10,10,0.92)',
                            }}>
                                TIME EXPIRED
                            </div>
                        )}
                        {/* Hand counter already lives in the session rail & left desktop rail — omitted over hero hole cards */}
                    </div>
                </div>

                {/* Street indicator removed — already shown in header */}
            </div>

            {/* Hand Strength indicator — hidden when hero cards are giant */}
            {/* (Removed to prevent collision with the large hero focal cards) */}

            {/* STREAK CELEBRATION OVERLAY */}
            <AnimatePresence>
                {streakCelebration && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        style={{
                            position: 'absolute', inset: 0, zIndex: 200,
                            display: 'flex', flexDirection: 'column',
                            alignItems: 'center', justifyContent: 'center',
                            background: 'rgba(0,0,0,0.75)',
                            backdropFilter: 'blur(6px)',
                        }}
                    >
                        <motion.div
                            initial={{ scale: 0.3, rotateZ: -20 }}
                            animate={{ scale: 1, rotateZ: 0 }}
                            transition={{ type: 'spring', stiffness: 200, damping: 12 }}
                            style={{
                                width: 80, height: 80, borderRadius: '50%',
                                background: 'linear-gradient(135deg, #51c9ff 0%, #0648e2 100%)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 36, boxShadow: '0 0 40px rgba(86, 216, 255,0.5)',
                                marginBottom: 12,
                            }}
                        >
                            <ClassificationSVGIcon icon="star" size={36} color="#fff" />
                        </motion.div>
                        <motion.div
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ delay: 0.15 }}
                            style={{
                                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", fontSize: 22,
                                fontWeight: 900, color: '#86daff', letterSpacing: 2,
                                textShadow: '0 2px 8px rgba(86, 216, 255,0.4)',
                            }}
                        >
                            {streakCelebration.streak} STREAK!
                        </motion.div>
                        <motion.div
                            initial={{ y: 10, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ delay: 0.3 }}
                            style={{
                                fontSize: 14, fontWeight: 700, marginTop: 8,
                                color: 'var(--sp-accent-cyan)', letterSpacing: 1,
                            }}
                        >
                            Momentum Milestone Reached
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* SPEED BONUS TOAST */}
            <AnimatePresence>
                {speedBonusToast && (
                    <motion.div
                        initial={{ y: -30, opacity: 0, scale: 0.8 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: -20, opacity: 0 }}
                        style={{
                            position: 'absolute', top: 80, left: '50%',
                            x: '-50%', zIndex: 150,
                            padding: '8px 20px', borderRadius: 10,
                            background: `linear-gradient(135deg, ${speedBonusToast.color}22 0%, ${speedBonusToast.color}11 100%)`,
                            border: `1px solid ${speedBonusToast.color}66`,
                            color: speedBonusToast.color,
                            fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                            fontSize: 13, fontWeight: 800, letterSpacing: 1.5,
                            boxShadow: `0 0 20px ${speedBonusToast.color}33`,
                        }}
                    >
                        {speedBonusToast.label}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* CLUB ARENA 1:1 INTERACTIVE RAISE SIZING BAR & PRESETS */}
            {!showFeedback && (() => {
                const currentVariant = activeNormalizedVariant;
                const isPotLimit = activeBettingStructure === 'pot_limit';
                const callBb = Math.max(0, Number(scenario?.villainBet ?? scenario?.toCall) || 0);
                const basePotBb = Math.max(1.5, Number(displayPot) || 1.5);
                const parityState = computeClubArenaParityState({
                    variant: currentVariant,
                    bettingStructure: activeBettingStructure,
                    format: activeGameFormat,
                    street: streetLabel.toLowerCase(),
                    potBb: basePotBb,
                    heroPosition: heroPosition || 'BTN',
                    heroStackBb: Number(heroStack) || 100,
                    heroCommittedBb: Number(scenario?.heroCommittedBb || 0),
                    facingBetBb: callBb,
                    previousBetBb: Number(scenario?.previousBetBb || 0),
                    lastFullRaiseIncrementBb: scenario?.lastFullRaiseIncrementBb ?? null,
                    heroAlreadyActedOnStreet: Boolean(scenario?.heroAlreadyActedOnStreet),
                    seats: scenario?.seats || null,
                    stakes: scenario?.stakes || trainerConfig?.stakes,
                });
                const potLimitMaxBb = Number((basePotBb + 2 * callBb).toFixed(1));
                const maxRaiseBb = Number(parityState.maxRaiseToBb) || (isPotLimit
                    ? Math.min(Number(heroStack) || 100, potLimitMaxBb)
                    : (Number(heroStack) || 100));
                const minRaiseBb = Math.max(1, Math.min(maxRaiseBb, Number(parityState.minRaiseToBb) || 2));
                const isRaiseReopened = Boolean(parityState.reopensAction);

                const aggressiveOptions = (displayOptions || []).slice(0, 9).map((opt, idx) => {
                    const id = opt?.id || String.fromCharCode(97 + idx);
                    const text = typeof opt === 'string' ? opt : (opt?.text || opt?.label || '');
                    const kind = detectActionType(text);
                    if (!['betsmall', 'betlarge', 'betpot', 'overbet', 'raise', 'allin'].includes(kind)) return null;
                    const bbMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:bb|x)/i);
                    const pctMatch = text.match(/(\d+(?:\.\d+)?)\s*%/i);
                    let estBb = minRaiseBb;
                    if (bbMatch) {
                        estBb = parseFloat(bbMatch[1]);
                    } else if (pctMatch) {
                        estBb = Number((basePotBb * (parseFloat(pctMatch[1]) / 100)).toFixed(1));
                    } else if (/all[- ]?in|shove|jam|push/i.test(text)) {
                        estBb = maxRaiseBb;
                    } else if (/pot/i.test(text)) {
                        estBb = potLimitMaxBb;
                    } else {
                        estBb = Number((basePotBb * 0.67).toFixed(1));
                    }
                    return { id, label: text, bb: Math.max(minRaiseBb, Math.min(maxRaiseBb, estBb)) };
                }).filter(Boolean);

                if (aggressiveOptions.length === 0) return null;

                const isPreflop = streetLabel === 'PREFLOP';
                const presets = isPreflop
                    ? [
                        { id: '2x', label: '2X', bb: Math.min(maxRaiseBb, 2) },
                        { id: '2.5x', label: '2.5X', bb: Math.min(maxRaiseBb, 2.5) },
                        { id: '3x', label: '3X', bb: Math.min(maxRaiseBb, 3) },
                        { id: 'pot', label: 'POT', bb: Math.min(maxRaiseBb, potLimitMaxBb) },
                        { id: 'allin', label: isPotLimit ? 'MAX POT' : 'ALL-IN', bb: maxRaiseBb },
                    ]
                    : [
                        { id: '33pct', label: '33%', bb: Math.min(maxRaiseBb, Number((basePotBb * 0.33).toFixed(1))) },
                        { id: '50pct', label: '50%', bb: Math.min(maxRaiseBb, Number((basePotBb * 0.50).toFixed(1))) },
                        { id: '67pct', label: '67%', bb: Math.min(maxRaiseBb, Number((basePotBb * 0.67).toFixed(1))) },
                        { id: '75pct', label: '75%', bb: Math.min(maxRaiseBb, Number((basePotBb * 0.75).toFixed(1))) },
                        { id: 'pot', label: 'POT', bb: Math.min(maxRaiseBb, potLimitMaxBb) },
                        { id: 'allin', label: isPotLimit ? 'MAX POT' : 'ALL-IN', bb: maxRaiseBb },
                    ];

                const effectiveSliderBb = sliderSizingBb !== null
                    ? Math.min(maxRaiseBb, Math.max(minRaiseBb, Number(sliderSizingBb)))
                    : aggressiveOptions[0].bb;

                const matchedAggressiveOpt = aggressiveOptions.reduce((best, cand) => {
                    return Math.abs(cand.bb - effectiveSliderBb) < Math.abs(best.bb - effectiveSliderBb) ? cand : best;
                }, aggressiveOptions[0]);

                return (
                    <div
                        data-club-arena-action-bar="true"
                        data-club-arena-raise-panel="true"
                        data-pot-limit-enforced={isPotLimit ? 'true' : 'false'}
                        data-pot-limit-max-bb={isPotLimit ? String(potLimitMaxBb) : ''}
                        data-parity-reopens-action={parityState.reopensAction ? 'true' : 'false'}
                        data-parity-min-raise-bb={String(minRaiseBb)}
                        data-parity-max-raise-bb={String(maxRaiseBb)}
                        data-parity-min-raise-chips={String(parityState.minRaiseToChips)}
                        data-parity-max-raise-chips={String(parityState.maxRaiseToChips)}
                        data-parity-main-pot-bb={String(parityState.mainPotBb)}
                        data-parity-side-pot-count={String(parityState.sidePots.length)}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 6,
                            padding: '3px 10px',
                            background: 'linear-gradient(180deg, rgba(15,23,42,0.95) 0%, rgba(7,11,22,0.98) 100%)',
                            borderTop: '1px solid rgba(86, 216, 255,0.28)',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                            {presets.map((p) => {
                                const isPresetActive = Math.abs(effectiveSliderBb - p.bb) < 0.25;
                                return (
                                    <button
                                        key={p.id}
                                        type="button"
                                        data-allow-small="true"
                                        data-club-arena-preset={p.id}
                                        disabled={!isRaiseReopened}
                                        onClick={() => {
                                            if (!isRaiseReopened) return;
                                            setSliderSizingBb(p.bb);
                                        }}
                                        style={{
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: isRaiseReopened ? 'pointer' : 'not-allowed',
                                            opacity: isRaiseReopened ? 1 : 0.45,
                                            border: isPresetActive ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.14)',
                                            background: isPresetActive ? 'rgba(8, 124, 250, 0.25)' : 'rgba(255,255,255,0.05)',
                                            color: isPresetActive ? '#86daff' : '#cbd5e1',
                                        }}
                                    >
                                        {p.label}
                                    </button>
                                );
                            })}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 200px', justifyContent: 'flex-end' }}>
                            <input
                                type="range"
                                data-club-arena-raise-slider="true"
                                aria-label="Club Arena Bet and Raise Sizing Slider"
                                disabled={!isRaiseReopened}
                                min={minRaiseBb}
                                max={Math.max(minRaiseBb + 0.5, maxRaiseBb)}
                                step="0.5"
                                value={effectiveSliderBb}
                                onChange={(e) => {
                                    if (!isRaiseReopened) return;
                                    setSliderSizingBb(parseFloat(e.target.value));
                                }}
                                onWheel={(e) => {
                                    if (!isRaiseReopened) return;
                                    e.preventDefault();
                                    const dir = e.deltaY < 0 ? 0.5 : -0.5;
                                    const nextVal = Math.min(maxRaiseBb, Math.max(minRaiseBb, Number((effectiveSliderBb + dir).toFixed(1))));
                                    setSliderSizingBb(nextVal);
                                }}
                                style={{
                                    width: isMobile ? 90 : 120,
                                    accentColor: '#00d4ff',
                                    cursor: isRaiseReopened ? 'pointer' : 'not-allowed',
                                    opacity: isRaiseReopened ? 1 : 0.45,
                                }}
                            />
                            <button
                                type="button"
                                data-allow-small="true"
                                data-club-arena-raise-confirm="true"
                                data-matched-action-id={matchedAggressiveOpt.id}
                                data-chosen-sizing-bb={String(effectiveSliderBb)}
                                data-graded-sizing-bb={String(matchedAggressiveOpt.bb)}
                                disabled={!isRaiseReopened}
                                onClick={() => {
                                    if (!isRaiseReopened) return;
                                    const customEval = evaluateCustomRaiseSizing({
                                        chosenSizingBb: effectiveSliderBb,
                                        gradedOption: {
                                            id: matchedAggressiveOpt.id,
                                            label: matchedAggressiveOpt.label,
                                            sizingBb: matchedAggressiveOpt.bb,
                                        },
                                        minRaiseToBb: minRaiseBb,
                                        maxRaiseToBb: maxRaiseBb,
                                        potBb: basePotBb,
                                        callBb,
                                        variant: currentVariant,
                                        street: streetLabel.toLowerCase(),
                                        stakes: scenario?.stakes || trainerConfig?.stakes,
                                        brainEvaluation: scenario?.brainEvaluation,
                                    });
                                    setChosenRaiseInfo(customEval);
                                    handleAnswerWithGrouping(matchedAggressiveOpt.id);
                                }}
                                style={{
                                    padding: '3px 10px',
                                    borderRadius: 6,
                                    fontSize: 12,
                                    fontWeight: 900,
                                    cursor: isRaiseReopened ? 'pointer' : 'not-allowed',
                                    opacity: isRaiseReopened ? 1 : 0.45,
                                    border: '1px solid #56d8ff',
                                    background: 'linear-gradient(180deg, #087cfa 0%, #0044ac 58%, #002b68 100%)',
                                    color: '#f2f7ff',
                                    whiteSpace: 'nowrap',
                                }}
                            >
                                {`${matchedAggressiveOpt.label.toUpperCase()} (${formatTableAmount(effectiveSliderBb)})`}
                            </button>
                        </div>
                    </div>
                );
            })()}

            {/* ACTION BUTTONS — GTO Wizard-style poker action bar (F2: Dynamic sizing + F9: Keyboard hints) */}
            <div
                className="sp-club-gto-actions"
                data-mobile-quick-action-bar="true"
                style={{
                ...styles.actionBar,
                position: 'relative',
                // The template lays four actions out as a 2x2 GRID, not a single
                // row of four thin slivers. Two columns up to four options;
                // beyond that a third column, because a 2-wide grid of nine
                // buttons would push the felt off a phone screen.
                gridTemplateColumns: `repeat(${actionColumnCount}, minmax(0, 1fr))`,
            }}>
                {/* YOUR ACTION turn indicator */}
                {!showFeedback && (
                    <motion.div
                        animate={{ opacity: [0.5, 1, 0.5] }}
                        transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                        style={{
                            // #48: inside the bar's reserved top padding, not
                            // hanging over the element above it.
                            position: 'absolute', top: 3, left: '50%',
                            x: '-50%',
                            fontSize: 12, fontWeight: 800, letterSpacing: 2,
                            color: 'var(--sp-accent-cyan)', textTransform: 'uppercase',
                            textShadow: '0 0 8px rgba(0,212,255,0.3)',
                            whiteSpace: 'nowrap', zIndex: 5,
                        }}
                    >
                        YOUR ACTION
                    </motion.div>
                )}
                {/* RNG MODE: Prominent dice roll display (GTO Wizard style) */}
                {rngMode && rngRoll !== null && !showFeedback && (
                    <motion.div
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        style={{
                            position: 'absolute', top: -50, right: 8,
                            display: 'flex', alignItems: 'center', gap: 6,
                            background: rngTheme.soft,
                            border: `1px solid ${rngTheme.strong}`,
                            borderRadius: 12, padding: '4px 12px',
                            zIndex: 10,
                        }}
                    >
                        <span style={{ fontSize: 16, color: rngTheme.fg }}>◆</span>
                        <span style={{
                            fontSize: 20, fontWeight: 900,
                            color: rngTheme.fg, fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                            textShadow: `0 0 10px ${rngTheme.glow}`,
                        }}>
                            {rngRoll}
                        </span>
                        <span style={{
                            fontSize: 12, fontWeight: 800, letterSpacing: 1,
                            color: rngTheme.fg, opacity: 0.85,
                        }}>
                            {rngTheme.label}
                        </span>
                    </motion.div>
                )}
                {/* RNG MODE: Show frequency ranges on action buttons during feedback */}
                {rngMode && showFeedback && rngRoll !== null && computedFrequencies && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        style={{
                            position: 'absolute', top: -55, left: 0, right: 0,
                            display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap',
                            zIndex: 10, padding: '0 8px',
                        }}
                    >
                        <span style={{
                            fontSize: 12, fontWeight: 800, color: rngTheme.fg,
                            background: rngTheme.soft,
                            border: `1px solid ${rngTheme.hairline}`,
                            padding: '2px 10px', borderRadius: 8,
                        }}>
                            ◆ {rngRoll} {rngTheme.label}
                        </span>
                        {/* Fix 16: ranges come from the shared rngRanges memo.
                            #38: the winning band is the one the grader used, so it
                            is read off rngTargetAction rather than re-derived here —
                            two independent lookups is how the chip and the banner
                            came to disagree in the first place. */}
                        {rngRanges.map(r => {
                            const isTarget = rngTargetAction ? r.id === rngTargetAction.id : (rngRoll >= r.start && rngRoll <= r.end);
                            return (
                                <span key={r.id} style={{
                                    fontSize: 12, fontWeight: 700,
                                    color: isTarget ? 'var(--sp-accent-green)' : 'var(--sp-fg-muted)',
                                    background: isTarget ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.05)',
                                    border: `1px solid ${isTarget ? 'rgba(34,197,94,0.4)' : 'rgba(255,255,255,0.1)'}`,
                                    padding: '2px 6px', borderRadius: 6,
                                }}>
                                    {r.text.toUpperCase()} ({r.start}-{r.end})
                                </span>
                            );
                        })}
                    </motion.div>
                )}
                {/* The countdown moved out of the action bar and onto the felt's
                    lower-left corner, where the template puts it. */}
                {/* The floating "Quit" chip that used to be pinned over the
                    top-left corner of the viewport is gone: it sat on top of the
                    felt, and the template gives the exit a proper home as the
                    "Back to Training" pill in the top bar. Same onExit. */}
                {/* GTO WIZARD-STYLE: Render grouped/standard actions (up to 9) */}
                {displayOptions.slice(0, 9).map((option, index) => {
                    const optionId = option.id || String.fromCharCode(97 + index);
                    const text = typeof option === 'string' ? option : (option.text || option.label || 'Option');
                    const freq = strategyMix?.[optionId] ?? null;
                    const actionType = detectActionType(text);
                    const shortcutKey = index + 1;
                    // Responsive sizing: shrink buttons when > 4 options
                    const optionCount = Math.min(displayOptions.length, 9);
                    const isCompact = optionCount > 4;
                    const isVeryCompact = optionCount > 6;

                    // TRAIN-WIRE-UDT-ACTIONBTN-1: precomputed slots fed into shared ActionButton
                    const betMatch = text.match(/(\d+\.?\d*)\s*(bb|BB)/i);
                    const betSizeNum = betMatch ? parseFloat(betMatch[1]) : null;
                    const evRaw = (showFeedback && fq?.evData?.actionEVs)
                        ? (fq.evData.actionEVs[optionId] ?? fq.evData.actionEVs[optionId?.toLowerCase()])
                        : null;
                    const evNum = typeof evRaw === 'number' ? evRaw : null;
                    const sizeKey = isVeryCompact ? 'veryCompact' : (isCompact ? 'compact' : 'md');
                    const shortcutChip = (!showFeedback && shortcutKey <= 9) ? (
                        <span style={{
                            fontSize: isCompact ? 12 : 12,
                            color: 'rgba(255,255,255,0.55)',
                            fontWeight: 'bold',
                            background: 'rgba(255,255,255,0.06)',
                            borderRadius: 3,
                            padding: '0 3px',
                            lineHeight: '14px',
                            minWidth: 12,
                            display: 'inline-block',
                            textAlign: 'center',
                            border: '1px solid rgba(255,255,255,0.08)',
                        }}>
                            {shortcutKey}
                        </span>
                    ) : null;
                    const evChip = evNum !== null ? (
                        <motion.span
                            initial={{ opacity: 0, x: -5 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.5 }}
                            style={{
                                fontSize: isCompact ? 12 : 12,
                                fontWeight: 800,
                                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                color: evNum >= 0 ? 'var(--sp-accent-green)' : 'var(--sp-accent-red)',
                                letterSpacing: 0.3,
                            }}
                        >
                            {evNum >= 0 ? '+' : ''}{evNum.toFixed(2)}
                        </motion.span>
                    ) : null;

                    return (
                        <div key={optionId} style={styles.actionButtonWrapper}>
                            <ActionButton
                                // `action` was hardcoded "fold", so every
                                // button in the arena's action bar carried
                                // data-action="fold" -- Raise, Call and Check
                                // included. The visible styling hid it (the
                                // style prop below overrides the theme), but
                                // the semantic attribute was wrong on every
                                // non-fold button, and anything keying on it
                                // (tests, analytics, assistive tooling walking
                                // data- attributes) read a table where the only
                                // available action was folding. detectActionType
                                // speaks a finer vocabulary than ActionButton
                                // (betsmall/betlarge/betpot/overbet vs 'bet'),
                                // hence the explicit collapse rather than a
                                // pass-through -- an unmapped value would fall
                                // back to the fold THEME and reintroduce the
                                // bug one level down.
                                action={{
                                    fold: 'fold', check: 'check', call: 'call',
                                    allin: 'allin', raise: 'raise',
                                    overbet: 'bet', betpot: 'bet',
                                    betlarge: 'bet', betsmall: 'bet',
                                }[actionType] || 'bet'}
                                size={sizeKey}
                                label={text}
                                onClick={() => handleAnswerWithGrouping(optionId)}
                                disabled={showFeedback}
                                fullWidth
                                topLeftSlot={shortcutChip}
                                topRightSlot={evChip}
                                style={{
                                    ...getActionButtonStyle(option, index),
                                    ...(isCompact ? { padding: '8px 4px', minHeight: 52 } : {}),
                                    ...(isVeryCompact ? { padding: '6px 2px', minHeight: 44, borderRadius: 6 } : {}),
                                }}
                            >
                                {betSizeNum !== null ? (
                                    <div style={{
                                        display: 'block',
                                        fontSize: isCompact ? 12 : 16,
                                        fontWeight: '900',
                                        color: '#ffffff',
                                        marginTop: 2,
                                    }}>
                                        {formatTableAmount(betSizeNum)}
                                    </div>
                                ) : null}
                                {showFeedback && freq !== null ? (
                                    <motion.span
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: 0.3 }}
                                        style={{
                                            ...styles.freqLabel,
                                            fontSize: isCompact ? 12 : 12,
                                        }}
                                    >
                                        {freq}%
                                    </motion.span>
                                ) : null}
                            </ActionButton>
                            {/* Frequency bar under button */}
                            <FrequencyBar
                                frequency={freq}
                                color={ACTION_COLORS[actionType]?.border || 'var(--sp-fg-dim)'}
                                show={showFeedback && freq !== null}
                            />
                        </div>
                    );
                })}
            </div>

            {/* F4: MODE SWITCHING BAR — Bottom toolbar */}
            <div className={`sp-club-gto-mode-bar${showFeedback ? ' is-feedback' : ''}`} style={styles.modeBar}>
                {MODE_TABS.map(mode => (
                    <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={activeMode === mode.id}
                        disabled={!showFeedback && (mode.id === 'range' || mode.id === 'strategy')}
                        title={!showFeedback && (mode.id === 'range' || mode.id === 'strategy') ? 'Available After You Answer' : undefined}
                        onClick={() => {
                            if (!showFeedback && (mode.id === 'range' || mode.id === 'strategy')) return;
                            setActiveMode(mode.id);
                        }}
                        style={{
                            ...styles.modeBarBtn,
                            color: activeMode === mode.id ? 'var(--sp-accent-cyan)' : 'var(--sp-fg-dim)',
                            borderTop: activeMode === mode.id ? '2px solid #00d4ff' : '2px solid transparent',
                            background: activeMode === mode.id ? 'rgba(0,212,255,0.06)' : 'transparent',
                            opacity: !showFeedback && (mode.id === 'range' || mode.id === 'strategy') ? 0.42 : 1,
                            cursor: !showFeedback && (mode.id === 'range' || mode.id === 'strategy') ? 'not-allowed' : 'pointer',
                        }}
                    >
                        <span style={{ fontSize: 16 }}>{mode.icon}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5 }}>{mode.label}</span>
                    </button>
                ))}
            </div>

            {/* F4: mode panels — single AnimatePresence wrapper so their
                exit={{...}} props actually animate on unmount */}
            <AnimatePresence>
            {/* F4: RANGE MODE — Show range grid when mode is active */}
            {/* GTOW parity #36: no `!showFeedback` gate. The info panel is most
                useful immediately after you act. */}
            {showFeedback && activeMode === 'range' && (() => {
                try {
                    return (
                        <InfoPanelShell
                            key="mode-panel-range"
                            panelKey="mode-panel-range"
                            title="Range"
                            poppedOut={panelPoppedOut}
                            canPop={!isMobile}
                            onTogglePop={togglePanelPopOut}
                            padding="8px 12px"
                        >
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4, textAlign: 'center' }}>
                                Range Matrix {heroCards?.length === 2 && <span style={{ color: 'var(--sp-accent-cyan)' }}>• {heroCards.join('')}</span>}
                            </div>
                            {/* GTOW parity #35: this used to build
                                `{ [actionId]: freq }` from computedFrequencies —
                                a flat, action-keyed object. RangeGrid indexes
                                its gridData by HAND notation, so every one of
                                the 169 cells came back undefined and the matrix
                                rendered blank. The real per-hand matrix is the
                                solver's rawFrequencies; buildRangeGridData owns
                                the transpose for the whole app. */}
                            {rangeModeGrid ? (
                                <div data-matrix-provenance="solver-raw-frequencies">
                                    <div style={{ fontSize: 12, color: '#6ee7b7', textAlign: 'center', marginBottom: 4, fontWeight: 700 }}>
                                        Provenance: Authoritative Solver Node Frequencies
                                    </div>
                                    <RangeGrid
                                        gridData={rangeModeGrid.gridData}
                                        actions={rangeModeGrid.actions}
                                        cellSize={18}
                                        heroHand={rangeModeGrid.heroHand}
                                        compact={true}
                                        handEVs={rangeModeGrid.handEVs}
                                        showEVOverlay={Boolean(rangeModeGrid.handEVs)}
                                        classificationData={rangeClassification}
                                        actionPresentation={rangeModeGrid.actionPresentation}
                                    />
                                </div>
                            ) : (
                                <div data-matrix-provenance="positional-gto-reference" style={{ padding: '4px 4px 8px' }}>
                                    <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', textAlign: 'center', marginBottom: 6 }}>
                                        Positional 13×13 Hand Matrix (Reference Range - Not Solver-Exact) • Hero Subset Highlighted ({fq?.scenario?.brainEvaluation?.primaryTwoCardSubset || handNotationFromCards(fq?.heroCards || heroCards) || 'Hero'})
                                    </div>
                                    <div
                                        data-training-reference-matrix="true"
                                        data-matrix-provenance="positional-gto-reference"
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'repeat(13, minmax(0, 1fr))',
                                            gap: 1.5,
                                            maxWidth: 312,
                                            margin: '0 auto',
                                        }}
                                    >
                                        {['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'].map((r1, ri) =>
                                            ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'].map((r2, ci) => {
                                                const cellHand = ri === ci ? `${r1}${r2}` : (ri < ci ? `${r1}${r2}s` : `${r2}${r1}o`);
                                                const activeHeroHand = fq?.scenario?.brainEvaluation?.primaryTwoCardSubset || handNotationFromCards(fq?.heroCards || heroCards);
                                                const isHeroCell = activeHeroHand === cellHand;
                                                const isPair = ri === ci;
                                                const isSuited = ri < ci;
                                                return (
                                                    <div
                                                        key={cellHand}
                                                        title={cellHand}
                                                        style={{
                                                            height: 18,
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            fontSize: 8.5,
                                                            fontWeight: isHeroCell ? 900 : 600,
                                                            borderRadius: 2,
                                                            color: isHeroCell ? '#ffffff' : 'rgba(255,255,255,0.68)',
                                                            background: isHeroCell
                                                                ? 'rgba(0, 212, 255, 0.42)'
                                                                : isPair
                                                                    ? 'rgba(86, 216, 255, 0.16)'
                                                                    : isSuited
                                                                        ? 'rgba(34, 197, 94, 0.12)'
                                                                        : 'rgba(255, 255, 255, 0.04)',
                                                            border: isHeroCell
                                                                ? '1.5px solid #00d4ff'
                                                                : '1px solid rgba(255,255,255,0.06)',
                                                        }}
                                                    >
                                                        {cellHand}
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            )}
                        </InfoPanelShell>
                    );
                } catch (err) {
                    console.warn('[UDT] Range panel render error:', err.message);
                    return null;
                }
            })()}

            {/* F4: STRATEGY MODE — Show full strategy analysis */}
            {showFeedback && activeMode === 'strategy' && panelStrategy.frequencies && Array.isArray(panelStrategy.options) && panelStrategy.options.length > 0 && (() => {
                try {
                    return (
                        <InfoPanelShell
                            key="mode-panel-strategy"
                            panelKey="mode-panel-strategy"
                            title="Strategy"
                            poppedOut={panelPoppedOut}
                            canPop={!isMobile}
                            onTogglePop={togglePanelPopOut}
                            padding="10px 14px"
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 6 }}>
                                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                                    {strategyMix ? 'GTO Strategy Distribution' : 'Strategy'}
                                </div>
                                {/* GTOW parity #31 — same provenance badge as the
                                    Action mix strip. The Strategy tab is the surface
                                    a player studies hardest, so it is the last place
                                    an estimate should be able to pass as solved. */}
                                <span
                                    title={frequencySource.title}
                                    style={{
                                        fontSize: 12, fontWeight: 800, letterSpacing: 1,
                                        color: frequencySource.fg,
                                        background: frequencySource.bg,
                                        border: `1px solid ${frequencySource.border}`,
                                        borderRadius: 4, padding: '1px 6px',
                                        whiteSpace: 'nowrap', flexShrink: 0,
                                    }}
                                >
                                    {frequencySource.label}
                                </span>
                            </div>
                            {strategyMix ? panelStrategy.options.slice(0, 9).map(opt => {
                                if (!opt) return null;
                                const optId = opt?.id || opt;
                                const text = typeof opt === 'string' ? opt : (opt?.text || opt?.label || 'Option');
                                const freq = strategyMix[optId];
                                const actionType = detectActionType(text);
                                const barColor = ACTION_COLORS[actionType]?.border || 'var(--sp-fg-dim)';
                                return (
                                    <div key={optId} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                        <div style={{ width: 60, fontSize: 12, fontWeight: 600, color: barColor, textAlign: 'right' }}>{text}</div>
                                        <div style={{ flex: 1, height: 8, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden' }}>
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${freq}%` }}
                                                transition={{ duration: 0.6, ease: 'easeOut' }}
                                                style={{ height: '100%', background: barColor, borderRadius: 4 }}
                                            />
                                        </div>
                                        <div style={{ width: 36, fontSize: 12, fontWeight: 800, color: 'var(--sp-fg)', textAlign: 'right', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>{freq}%</div>
                                    </div>
                                );
                            }) : <p>Solver Frequencies Unavailable For This Drill.</p>}

                            {/* ═══ HAND-CLASS STRATEGY (GTOW parity #36) ═══
                                The bars above answer "what do I do with THIS
                                hand", which the felt already answers. This is
                                the range-level question the Strategy tab exists
                                for: what does each class of hand do here. */}
                            {handClassStrategy && (
                                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6, textAlign: 'center' }}>
                                        By Hand Class
                                        <span style={{ marginLeft: 6, color: 'var(--sp-fg-muted)', fontWeight: 600, letterSpacing: 0 }}>
                                            {handClassStrategy.totalCombos} Combos
                                        </span>
                                    </div>
                                    {handClassStrategy.rows.map(row => (
                                        <div key={row.key} style={{ marginBottom: 5 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                                                <span style={{ fontWeight: 700, color: 'var(--sp-fg)' }}>{row.label}</span>
                                                <span style={{ color: 'var(--sp-fg-dim)', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
                                                    {row.share}% Of Range
                                                </span>
                                            </div>
                                            {/* One stacked bar per class: the
                                                whole width is that class, split
                                                by what the solver does with it. */}
                                            <div style={{ display: 'flex', height: 7, borderRadius: 4, overflow: 'hidden', background: 'rgba(255,255,255,0.05)' }}>
                                                {panelStrategy.options.slice(0, 9).map(opt => {
                                                    const optId = opt?.id || opt;
                                                    const pct = row.mix[optId] || 0;
                                                    if (pct <= 0) return null;
                                                    const text = typeof opt === 'string' ? opt : (opt?.text || opt?.label || '');
                                                    const c = ACTION_COLORS[detectActionType(text)]?.border || 'var(--sp-fg-dim)';
                                                    return (
                                                        <div
                                                            key={optId}
                                                            title={`${text} ${pct}%`}
                                                            style={{ width: `${pct}%`, background: c }}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                    {/* Say what the data cannot resolve rather
                                        than letting the omission read as a
                                        finding. See handClassStrategy.js. */}
                                    {handClassStrategy.suitedNote && (
                                        <div style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--sp-fg-muted)', marginTop: 6 }}>
                                            {handClassStrategy.suitedNote}
                                        </div>
                                    )}
                                </div>
                            )}
                        </InfoPanelShell>
                    );
                } catch (err) {
                    console.warn('[UDT] Strategy panel render error:', err.message);
                    return null;
                }
            })()}

            {/* F4: SETTINGS MODE */}
            {activeMode === 'settings' && (() => {
                try {
                    return (
                        <motion.div
                            key="mode-panel-settings"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            style={{ padding: '10px 14px', background: 'rgba(0,0,0,0.4)', borderTop: '1px solid rgba(255,255,255,0.06)' }}
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <button disabled={!rngAvailable} onClick={() => rngAvailable && setRngMode(!rngMode)} style={{ ...styles.settingsBtn, opacity: rngAvailable ? 1 : .45 }}>
                                    {!rngAvailable ? 'RNG Requires A Signed Solver Hand' : (rngMode ? '◆ RNG Mode: ON': '◆ RNG Mode: OFF')}
                                </button>
                                {rngMode && (
                                    <button
                                        onClick={() => setRngHighLow(v => (v === 'low' ? 'high' : 'low'))}
                                        style={{ ...styles.settingsBtn, color: rngTheme.fg, borderColor: rngTheme.strong }}
                                    >
                                        {rngHighLow === 'high' ? '◆ Dial: HIGH (first action at 100)' : '◆ Dial: LOW (first action at 1)'}
                                    </button>
                                )}
                                <button
                                    data-training-four-color-toggle="true"
                                    onClick={toggleFourColorDeck}
                                    style={{
                                        ...styles.settingsBtn,
                                        color: fourColorDeck ? 'var(--sp-accent-cyan)' : 'var(--sp-fg)',
                                        borderColor: fourColorDeck ? 'rgba(0,212,255,0.4)' : 'rgba(255,255,255,0.1)',
                                    }}
                                >
                                    {fourColorDeck ? '♠♥♦♣ 4-Color Deck: ON' : '♠♥♦♣ 4-Color Deck: OFF'}
                                </button>
                                <button
                                    data-training-felt-theme-toggle="true"
                                    onClick={cycleFeltTheme}
                                    style={styles.settingsBtn}
                                >
                                    {`◆ Club Arena Felt: ${feltTheme.charAt(0).toUpperCase() + feltTheme.slice(1)}`}
                                </button>
                                <button
                                    type="button"
                                    data-training-display-mode-toggle="true"
                                    data-display-toggle-source="settings"
                                    data-unit-toggle-entry="settings"
                                    data-display-unit={displayInChips ? 'CHIPS' : 'BB'}
                                    data-display-mode={displayMode}
                                    aria-label="Toggle Display Units Settings"
                                    onClick={handleToggleDisplayUnit}
                                    style={{
                                        ...styles.settingsBtn,
                                        color: displayInChips ? '#86daff' : 'var(--sp-fg)',
                                        borderColor: displayInChips ? 'rgba(134,218,255,0.4)' : 'rgba(255,255,255,0.1)',
                                    }}
                                >
                                    {displayInChips ? `◆ Stack & Pot Units: CHIPS (${activeStakesInfo.stakesLabel})` : '◆ Stack & Pot Units: Big Blinds (BB)'}
                                </button>
                                {onExit && (
                                    <button onClick={onExit} style={{ ...styles.settingsBtn, color: 'var(--sp-accent-red)', borderColor: 'rgba(239,68,68,0.3)' }}>
                                         Quit Session
                                    </button>
                                )}
                            </div>
                        </motion.div>
                    );
                } catch (err) {
                    console.warn('[UDT] Settings panel render error:', err.message);
                    return null;
                }
            })()}
            </AnimatePresence>

            {/* INLINE FEEDBACK — Table stays visible, results shown below action bar */}
            {showFeedback && (
                <motion.div
                    className="sp-training-feedback"
                    data-training-feedback="verdict"
                    data-correct-action={effectiveCorrectAnswer}
                    data-selected-action={selectedAnswer}
                    initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reduceMotion ? { duration: 0 } : { type: 'spring', damping: 22, stiffness: 300 }}
                    style={styles.feedbackInline}
                >
                    {(() => {
                        const verdictCorrect = computedClassification === 'best' || computedClassification === 'correct';
                        const verdictColor = verdictCorrect ? '#53f2a0' : '#ff6670';
                        const selectedText = options.find(o => o.id === selectedAnswer)?.text || selectedAnswer || 'No Answer';
                        const correctText = options.find(o => o.id === effectiveCorrectAnswer)?.text || effectiveCorrectAnswer || 'Not Available';
                        return (
                            <div
                                role="status"
                                aria-live="assertive"
                                aria-atomic="true"
                                style={{
                                    width: '100%',
                                    padding: '14px clamp(12px, 3vw, 22px)',
                                    background: 'linear-gradient(145deg, rgba(24,39,52,.98), rgba(5,11,19,.98) 58%, rgba(1,4,8,.98))',
                                    border: `2px solid ${verdictCorrect ? 'rgba(83,242,160,.72)' : 'rgba(255,102,112,.78)'}`,
                                    boxShadow: `inset 0 1px rgba(255,255,255,.24), inset 0 -10px 24px rgba(0,0,0,.48), 0 8px 26px ${verdictCorrect ? 'rgba(28,222,128,.18)' : 'rgba(255,55,75,.20)'}`,
                                }}
                            >
                                <div style={{
                                    color: verdictColor,
                                    fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)",
                                    fontSize: 'clamp(26px, 5vw, 38px)',
                                    fontWeight: 950,
                                    letterSpacing: 3,
                                    lineHeight: 1,
                                    textAlign: 'center',
                                    textShadow: '0 2px 0 #000, 0 0 18px currentColor',
                                    textTransform: 'uppercase',
                                }}>
                                    {verdictCorrect ? 'Correct' : 'Incorrect'}
                                </div>
                                <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                                    gap: 8,
                                    marginTop: 12,
                                }}>
                                    <div style={{
                                        padding: '9px 11px',
                                        background: 'rgba(0,0,0,.36)',
                                        border: `1px solid ${verdictCorrect ? 'rgba(83,242,160,.38)' : 'rgba(255,102,112,.45)'}`,
                                    }}>
                                        <div style={{ color: '#9fb3c0', fontSize: 12, fontWeight: 850, letterSpacing: 1.4, textTransform: 'uppercase' }}>Your Answer</div>
                                        <div style={{ color: verdictColor, fontSize: 14, fontWeight: 850, marginTop: 3 }}>{selectedText}</div>
                                    </div>
                                    <div style={{
                                        padding: '9px 11px',
                                        background: 'rgba(0,0,0,.36)',
                                        border: '1px solid rgba(83,242,160,.45)',
                                    }}>
                                        <div style={{ color: '#9fb3c0', fontSize: 12, fontWeight: 850, letterSpacing: 1.4, textTransform: 'uppercase' }}>Correct Answer</div>
                                        <div style={{ color: '#53f2a0', fontSize: 14, fontWeight: 850, marginTop: 3 }}>{correctText}</div>
                                    </div>
                                </div>
                                {(() => {
                                    const brainMeta = fq?.brainEvaluation || fq?.scenario?.brainEvaluation || question?.scenario?.brainEvaluation || null;
                                    const rawCoachingText = fq?.explanation || explanation || '';
                                    const fallbackExplanationText = `The answer for this drill is ${correctText}.`;
                                    const coachingText = rawCoachingText || fallbackExplanationText;
                                    return (
                                        <div
                                            data-training-attempt-coaching="true"
                                            data-training-feedback="explanation"
                                            data-brain-engine={brainMeta?.engineModule || 'solver-node'}
                                            style={{
                                                marginTop: 10,
                                                padding: '8px 11px',
                                                borderRadius: 9,
                                                background: 'rgba(2, 6, 23, 0.52)',
                                                border: '1px solid rgba(103, 232, 249, 0.28)',
                                                color: '#e2e8f0',
                                                fontSize: 12,
                                                lineHeight: 1.45,
                                            }}
                                        >
                                            {!presetOnly && brainMeta && (
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: coachingText ? 6 : 0 }}>
                                                    <span style={{ padding: '2px 7px', borderRadius: 999, background: 'rgba(14, 165, 233, 0.2)', color: '#7dd3fc', fontWeight: 800, fontSize: 12 }}>
                                                        Brain: {brainMeta.engineModule}
                                                    </span>
                                                    {brainMeta.madeHandCategory && (
                                                        <span style={{ padding: '2px 7px', borderRadius: 999, background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', fontWeight: 800, fontSize: 12 }}>
                                                            Hand: {brainMeta.madeHandCategory}
                                                        </span>
                                                    )}
                                                    {brainMeta.potLimitBounds?.maxBetBb && (
                                                        <span style={{ padding: '2px 7px', borderRadius: 999, background: 'rgba(134, 218, 255, 0.16)', color: '#86daff', fontWeight: 800, fontSize: 12 }}>
                                                            Pot-Limit Max: {brainMeta.potLimitBounds.maxBetBb} BB
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                            {coachingText && (
                                                <div style={{ fontWeight: 600, color: '#cbd5e1' }}>
                                                    {coachingText}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                                <div style={{ color: '#c7d7df', fontSize: 12, fontWeight: 700, letterSpacing: .35, marginTop: 10, textAlign: 'center' }}>
                                    Select Next When You Are Ready.
                                </div>

                                {!presetOnly && <details
                                    className="sp-mtt-disclosure"
                                    data-posthand-simulators-disclosure="true"
                                    style={{ marginTop: 10, width: '100%' }}
                                >
                                    <summary style={{ minHeight: 38, padding: '6px 10px', fontSize: 12, fontWeight: 800, cursor: 'pointer', color: '#83deff' }}>
                                        Advanced Hand Simulators (What-If, Showdown, Insurance &amp; Branch Rewind)
                                    </summary>

                                    {/* Item F: Omaha 2-Hole + 3-Board Best-5 & Draw Breakdown Pill */}
                                    {['plo4', 'plo5', 'plo6', 'plo8'].includes(activeNormalizedVariant) && brainSpotEvaluation && (
                                    <div
                                        data-omaha-best-five-highlight="true"
                                        data-omaha-best-two-hole={(brainSpotEvaluation.omahaBestTwoHole || []).join(',')}
                                        data-omaha-best-three-board={(brainSpotEvaluation.omahaBestThreeBoard || []).join(',')}
                                        data-omaha-made-hand={brainSpotEvaluation.madeHandCategory || ''}
                                        data-omaha-wrap-type={brainSpotEvaluation.wrapType || 'NONE'}
                                        data-omaha-straight-outs={brainSpotEvaluation.straightOuts ?? 0}
                                        data-omaha-flush-outs={brainSpotEvaluation.flushOuts ?? 0}
                                        data-omaha-pot-limit-max-bb={brainSpotEvaluation.potLimitMaxBetBb ?? 0}
                                        style={{
                                            marginTop: 10,
                                            padding: '9px 12px',
                                            borderRadius: 10,
                                            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(15, 23, 42, 0.85) 100%)',
                                            border: '1px solid rgba(52, 211, 153, 0.45)',
                                            color: '#e2e8f0',
                                            fontSize: 12,
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                            <span style={{ fontWeight: 900, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                                Omaha 2-Hole + 3-Board Best-5 &amp; Draw Breakdown ({activeNormalizedVariant.toUpperCase()})
                                            </span>
                                            <span style={{ fontWeight: 800, color: '#86daff' }}>
                                                Pot-Limit Max Raise (Pot + 2x Call): {brainSpotEvaluation.potLimitMaxBetBb ?? 0} BB
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                                            <span style={{ color: '#94a3b8', fontWeight: 700 }}>Best 2 Hero Hole:</span>
                                            {(brainSpotEvaluation.omahaBestTwoHole || []).map((card) => (
                                                <span
                                                    key={`omaha-hole-${card}`}
                                                    style={{
                                                        padding: '2px 7px',
                                                        borderRadius: 6,
                                                        background: 'rgba(16, 185, 129, 0.28)',
                                                        border: '1.5px solid #34d399',
                                                        color: '#ecfdf5',
                                                        fontWeight: 900,
                                                    }}
                                                >
                                                    {card}
                                                </span>
                                            ))}
                                            <span style={{ color: '#94a3b8', fontWeight: 700 }}>+ Best 3 Board:</span>
                                            {(brainSpotEvaluation.omahaBestThreeBoard || []).map((card) => (
                                                <span
                                                    key={`omaha-board-${card}`}
                                                    style={{
                                                        padding: '2px 7px',
                                                        borderRadius: 6,
                                                        background: 'rgba(56, 189, 248, 0.25)',
                                                        border: '1.5px solid #38bdf8',
                                                        color: '#f0f9ff',
                                                        fontWeight: 900,
                                                    }}
                                                >
                                                    {card}
                                                </span>
                                            ))}
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, color: '#cbd5e1', fontWeight: 700 }}>
                                            <span>Made Hand: <strong style={{ color: '#6ee7b7' }}>{brainSpotEvaluation.madeHandCategory || 'Unpaired'}</strong></span>
                                            <span>Wrap Type: <strong style={{ color: '#86daff' }}>{brainSpotEvaluation.wrapType || 'NONE'}</strong></span>
                                            <span>Straight Outs: <strong style={{ color: '#38bdf8' }}>{brainSpotEvaluation.straightOuts ?? 0}</strong></span>
                                            <span>Flush Outs: <strong style={{ color: '#86daff' }}>{brainSpotEvaluation.flushOuts ?? 0}{brainSpotEvaluation.isNutFlushDraw ? ' (Nut Flush Draw)' : ''}</strong></span>
                                        </div>
                                    </div>
                                )}

                                {/* Item B: Interactive Next-Street Runout What-If Explorer */}
                                {whatIfEvaluation && (
                                    <div
                                        data-runout-whatif-explorer="true"
                                        data-whatif-card={activeRunoutCard}
                                        data-whatif-next-street={nextStreet}
                                        data-whatif-recommended-action={whatIfEvaluation.recommendedAction}
                                        data-whatif-made-hand={whatIfEvaluation.madeHandCategory}
                                        data-whatif-sizing-bb={whatIfEvaluation.recommendedSizingBb}
                                        style={{
                                            marginTop: 10,
                                            padding: '10px 12px',
                                            borderRadius: 10,
                                            background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.14) 0%, rgba(2, 6, 23, 0.85) 100%)',
                                            border: '1px solid rgba(56, 189, 248, 0.42)',
                                            color: '#e2e8f0',
                                            fontSize: 12,
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                            <span style={{ fontWeight: 900, color: '#7dd3fc', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                                Next-Street Runout What-If Explorer ({nextStreet.toUpperCase()} Simulation)
                                            </span>
                                            <span style={{ fontWeight: 800, color: '#6ee7b7' }}>
                                                Engine: {whatIfEvaluation.engineModule}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                            {candidateRunoutCards.map((candidate) => {
                                                const isSelectedCard = candidate.card === activeRunoutCard;
                                                return (
                                                    <button
                                                        key={candidate.card}
                                                        type="button"
                                                        data-runout-card-option={candidate.card}
                                                        aria-pressed={isSelectedCard}
                                                        onClick={() => setSelectedRunoutCard(candidate.card)}
                                                        style={{
                                                            padding: '5px 9px',
                                                            borderRadius: 6,
                                                            fontSize: 12,
                                                            fontWeight: 800,
                                                            cursor: 'pointer',
                                                            border: isSelectedCard ? '1.5px solid #38bdf8' : '1px solid rgba(255,255,255,0.18)',
                                                            background: isSelectedCard ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255,255,255,0.05)',
                                                            color: isSelectedCard ? '#f0f9ff' : '#cbd5e1',
                                                        }}
                                                    >
                                                        {candidate.card} · {candidate.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', color: '#e2e8f0', fontWeight: 700 }}>
                                            <span>Runout Card: <strong style={{ color: '#38bdf8' }}>{activeRunoutCard} ({nextStreet.toUpperCase()})</strong></span>
                                            <span>Recommended Action: <strong style={{ color: '#53f2a0' }}>{whatIfEvaluation.recommendedAction}</strong></span>
                                            <span>Made Hand: <strong style={{ color: '#86daff' }}>{whatIfEvaluation.madeHandCategory}</strong></span>
                                            <span>Sizing: <strong style={{ color: '#7dd3fc' }}>{whatIfEvaluation.recommendedSizingBb} BB</strong></span>
                                            <span>Equity Score: <strong>{whatIfEvaluation.handScore}/100</strong></span>
                                            <span>Outs: <strong>{whatIfEvaluation.flushOuts} Flush / {whatIfEvaluation.straightOuts} Straight</strong></span>
                                            <button
                                                type="button"
                                                data-play-next-street-on-felt="true"
                                                onClick={handlePlayNextStreetOnFelt}
                                                style={{
                                                    padding: '5px 11px',
                                                    borderRadius: 6,
                                                    fontSize: 12,
                                                    fontWeight: 900,
                                                    cursor: 'pointer',
                                                    border: '1.5px solid #34d399',
                                                    background: 'linear-gradient(180deg, rgba(16, 185, 129, 0.35) 0%, rgba(5, 150, 105, 0.45) 100%)',
                                                    color: '#ecfdf5',
                                                }}
                                            >
                                                Play Out Next Street On Felt
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Item 10: "What If Villain Had..." Range-Bucket Switcher */}
                                <div
                                    data-villain-hand-whatif="true"
                                    data-active-villain-bucket={activeVillainBucket}
                                    data-villain-bucket-cards={activeVillainHandObj.cards.join(',')}
                                    data-villain-bucket-equity-pct={String(activeVillainHandObj.equityPct)}
                                    data-villain-bucket-ev-delta-bb={String(activeVillainHandObj.evDeltaBb)}
                                    style={{
                                        marginTop: 10,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: 'linear-gradient(135deg, rgba(86, 216, 255, 0.14) 0%, rgba(2, 6, 23, 0.85) 100%)',
                                        border: '1px solid rgba(56, 189, 248, 0.42)',
                                        color: '#e2e8f0',
                                        fontSize: 12,
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                        <span style={{ fontWeight: 900, color: '#86daff', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                            What If Villain Had... Range-Bucket Explorer ({activeNormalizedVariant.toUpperCase()})
                                        </span>
                                        <span style={{ fontWeight: 800, color: '#6ee7b7' }}>
                                            {`Hero Equity: ${activeVillainHandObj.equityPct}% · EV Delta: ${activeVillainHandObj.evDeltaBb >= 0 ? '+' : ''}${activeVillainHandObj.evDeltaBb} BB`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                        {Object.values(villainBucketCatalog).map((bucket) => {
                                            const isBucketActive = bucket.key === activeVillainBucket;
                                            return (
                                                <button
                                                    key={bucket.key}
                                                    type="button"
                                                    data-villain-bucket-btn={bucket.key}
                                                    aria-pressed={isBucketActive}
                                                    onClick={() => handleSelectVillainBucket(bucket.key)}
                                                    style={{
                                                        padding: '5px 9px',
                                                        borderRadius: 6,
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        cursor: 'pointer',
                                                        border: isBucketActive ? '1.5px solid #86daff' : '1px solid rgba(255,255,255,0.18)',
                                                        background: isBucketActive ? 'rgba(86, 216, 255, 0.28)' : 'rgba(255,255,255,0.05)',
                                                        color: isBucketActive ? '#faf5ff' : '#cbd5e1',
                                                    }}
                                                >
                                                    {`${bucket.label} [${bucket.cards.join(' ')}]`}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, color: '#cbd5e1', fontWeight: 700 }}>
                                        <span>{`Villain Bucket: ${activeVillainHandObj.label}`}</span>
                                        <span>{`Villain Hole Cards: [${activeVillainHandObj.cards.join(' ')}]`}</span>
                                        <span>{`Outcome: ${showdownOutcome.scoopOrSplitLabel}`}</span>
                                    </div>
                                </div>

                                {/* Item 1: Interactive Post-Answer On-Felt Showdown Reveal & 50/50 Hi-Lo Chip-Split Panel */}
                                <div
                                    data-showdown-reveal-panel="true"
                                    data-showdown-high-winner={showdownOutcome.highWinner}
                                    data-showdown-low-winner={showdownOutcome.lowWinner}
                                    data-showdown-hero-payout-bb={String(showdownOutcome.heroPayoutBb)}
                                    data-showdown-villain-cards={activeVillainHandObj.cards.join(',')}
                                    style={{
                                        marginTop: 10,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16) 0%, rgba(2, 6, 23, 0.88) 100%)',
                                        border: '1px solid rgba(52, 211, 153, 0.48)',
                                        color: '#e2e8f0',
                                        fontSize: 12,
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                        <span style={{ fontWeight: 900, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                            Interactive Showdown Reveal &amp; Pot Allocation ({completedFiveCardBoard.join(' ')})
                                        </span>
                                        <span style={{ fontWeight: 900, color: '#86daff' }}>
                                            {`Hero Payout: ${showdownOutcome.heroPayoutBb} BB / ${showdownOutcome.totalPotBb} BB (${showdownOutcome.scoopOrSplitLabel})`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontWeight: 700 }}>
                                        <span>{`Hero Cards: [${heroCards.join(' ')}] (${showdownOutcome.heroHighDesc})`}</span>
                                        <span>{`Villain Cards: [${activeVillainHandObj.cards.join(' ')}] (${showdownOutcome.villainHighDesc})`}</span>
                                        <span style={{ color: '#53f2a0' }}>{`High Winner: ${showdownOutcome.highWinner}`}</span>
                                        <span style={{ color: '#7dd3fc' }}>{`Low 8-Or-Better Winner: ${showdownOutcome.lowWinner}`}</span>
                                        <button
                                            type="button"
                                            data-run-it-twice-btn="true"
                                            aria-pressed={runItTwiceOpen}
                                            onClick={handleToggleRunItTwice}
                                            style={{
                                                padding: '4px 10px',
                                                borderRadius: 6,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                cursor: 'pointer',
                                                border: '1.5px solid #38bdf8',
                                                background: 'rgba(14, 165, 233, 0.25)',
                                                color: '#f0f9ff',
                                            }}
                                        >
                                            {runItTwiceOpen ? 'Run It Twice: Active' : 'Run It Twice: Off'}
                                        </button>
                                    </div>
                                </div>

                                {/* Item 9: On-Felt "Run It Twice" Dual-Board All-In Simulator */}
                                <div
                                    data-run-it-twice-panel="true"
                                    data-rit-board-1={runItTwiceOutcome.board1.join(',')}
                                    data-rit-board-2={runItTwiceOutcome.board2.join(',')}
                                    data-rit-hero-payout-bb={String(runItTwiceOutcome.heroPayoutBb)}
                                    style={{
                                        display: runItTwiceOpen ? 'block' : 'none',
                                        marginTop: 10,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: 'linear-gradient(135deg, rgba(86, 216, 255, 0.14) 0%, rgba(2, 6, 23, 0.88) 100%)',
                                        border: '1px solid rgba(86, 216, 255, 0.45)',
                                        color: '#e2e8f0',
                                        fontSize: 12,
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                        <span style={{ fontWeight: 900, color: '#86daff', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                            Run It Twice Dual-Board All-In Simulator (50% / 50% Pot Split)
                                        </span>
                                        <span style={{ fontWeight: 900, color: '#6ee7b7' }}>
                                            {`Realized RIT Payout: ${runItTwiceOutcome.heroPayoutBb} BB · All-In EV: ${runItTwiceOutcome.allInEvBb} BB`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontWeight: 700 }}>
                                        <span>{`First Board (50% Pot): [${runItTwiceOutcome.board1.join(' ')}] · Winner: ${runItTwiceOutcome.winner1}`}</span>
                                        <span>{`Second Board (50% Pot): [${runItTwiceOutcome.board2.join(' ')}] · Winner: ${runItTwiceOutcome.winner2}`}</span>
                                        <span style={{ color: '#7dd3fc' }}>{`Variance Delta Vs EV: ${runItTwiceOutcome.varianceSavedBb} BB`}</span>
                                    </div>
                                </div>

                                {/* Phase 13 Item 3: Interactive All-In Insurance EV Calculator Panel */}
                                <div
                                    data-insurance-offer-panel="true"
                                    data-insurance-hero-equity-pct={String(allInEquityOffer.heroEquityPct)}
                                    data-insurance-uninsured-ev-bb={String(allInEquityOffer.uninsuredEvBb)}
                                    data-insurance-locked-cashout-bb={String(allInEquityOffer.lockedCashoutBb)}
                                    data-insurance-premium-bb={String(allInEquityOffer.chargedPremiumBb)}
                                    data-insurance-choice={insuranceDecisionChoice}
                                    style={{
                                        marginTop: 10,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(2, 6, 23, 0.88) 100%)',
                                        border: '1px solid rgba(52, 211, 153, 0.45)',
                                        color: '#e2e8f0',
                                        fontSize: 12,
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                        <span style={{ fontWeight: 900, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                            {'Club Arena All-In Insurance EV Calculator (5% House Margin)'}
                                        </span>
                                        <span style={{ fontWeight: 900, color: '#86daff' }}>
                                            {`Uninsured EV: ${allInEquityOffer.uninsuredEvBb} BB · Locked Cashout: ${allInEquityOffer.lockedCashoutBb} BB · Premium: -${allInEquityOffer.chargedPremiumBb} BB`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontWeight: 700 }}>
                                        <span>{`Hero Equity: ${allInEquityOffer.heroEquityPct}% · Villain Equity: ${allInEquityOffer.villainEquityPct}%`}</span>
                                        <span style={{ color: '#53f2a0' }}>{`GTO Verdict: ${allInEquityOffer.recommendationReason}`}</span>
                                        {['decline', 'accept'].map((choice) => {
                                            const isChosen = insuranceDecisionChoice === choice;
                                            return (
                                                <button
                                                    key={choice}
                                                    type="button"
                                                    data-insurance-decision-btn={choice}
                                                    aria-pressed={isChosen}
                                                    onClick={() => setInsuranceDecisionChoice(choice)}
                                                    style={{
                                                        padding: '4px 10px',
                                                        borderRadius: 6,
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        cursor: 'pointer',
                                                        border: isChosen ? '1.5px solid #34d399' : '1px solid rgba(255,255,255,0.18)',
                                                        background: isChosen ? 'rgba(16, 185, 129, 0.28)' : 'rgba(255,255,255,0.05)',
                                                        color: isChosen ? '#ecfdf5' : '#cbd5e1',
                                                    }}
                                                >
                                                    {choice === 'decline' ? 'Decline Insurance (+EV)' : 'Accept Locked Cashout'}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Phase 13 Items 2 & 16: Full-Hand Multi-Street Scorecard & Street-Rewind / Branch-Line Sandbox */}
                                <div
                                    data-replay-hand-from-preflop="true"
                                    data-active-line-branch={fullHandBranchComparison.activeBranch.branchId}
                                    data-active-branch-ev-bb={String(fullHandBranchComparison.activeBranch.totalEvBb)}
                                    data-rewound-street={rewoundStreetTarget}
                                    style={{
                                        marginTop: 10,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.14) 0%, rgba(2, 6, 23, 0.88) 100%)',
                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                        color: '#e2e8f0',
                                        fontSize: 12,
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                        <span style={{ fontWeight: 900, color: '#7dd3fc', textTransform: 'uppercase', letterSpacing: 0.8 }}>
                                            {'Full-Hand Multi-Street Scorecard & Branch-Line Rewind Sandbox'}
                                        </span>
                                        <span style={{ fontWeight: 900, color: '#53f2a0' }}>
                                            {`Active Line: ${fullHandBranchComparison.activeBranch.label} · Total EV: ${fullHandBranchComparison.activeBranch.totalEvBb} BB (Δ ${fullHandBranchComparison.activeBranch.evDeltaVsOptimalBb} BB)`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                        {fullHandBranchComparison.streetEvaluations.map((stEval) => {
                                            const isRewound = rewoundStreetTarget === stEval.street;
                                            return (
                                                <button
                                                    key={stEval.street}
                                                    type="button"
                                                    data-rewind-street-btn={stEval.street}
                                                    aria-pressed={isRewound}
                                                    onClick={() => setRewoundStreetTarget(stEval.street)}
                                                    style={{
                                                        padding: '4px 9px',
                                                        borderRadius: 6,
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        cursor: 'pointer',
                                                        border: isRewound ? '1.5px solid #38bdf8' : '1px solid rgba(255,255,255,0.18)',
                                                        background: isRewound ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255,255,255,0.05)',
                                                        color: isRewound ? '#f0f9ff' : '#cbd5e1',
                                                    }}
                                                >
                                                    {`${stEval.street.toUpperCase()}: ${stEval.recommendedAction} (Score ${stEval.handScore})`}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                        {fullHandBranchComparison.branches.map((br) => {
                                            const isBrActive = activeLineBranch === br.branchId;
                                            return (
                                                <button
                                                    key={br.branchId}
                                                    type="button"
                                                    data-branch-line-btn={br.branchId}
                                                    aria-pressed={isBrActive}
                                                    onClick={() => setActiveLineBranch(br.branchId)}
                                                    style={{
                                                        padding: '4px 9px',
                                                        borderRadius: 6,
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        cursor: 'pointer',
                                                        border: isBrActive ? '1.5px solid #34d399' : '1px solid rgba(255,255,255,0.18)',
                                                        background: isBrActive ? 'rgba(16, 185, 129, 0.26)' : 'rgba(255,255,255,0.05)',
                                                        color: isBrActive ? '#ecfdf5' : '#cbd5e1',
                                                    }}
                                                >
                                                    {`${br.label} (${br.totalEvBb} BB)`}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}>
                                        <button
                                            type="button"
                                            data-play-rewound-branch-on-felt="true"
                                            data-rewound-branch-street={rewoundStreetTarget}
                                            data-rewound-branch-id={activeLineBranch}
                                            onClick={() => handlePlayRewoundBranchOnFelt()}
                                            style={{
                                                padding: '5px 11px',
                                                borderRadius: 6,
                                                fontSize: 12,
                                                fontWeight: 900,
                                                cursor: 'pointer',
                                                border: '1.5px solid #56d8ff',
                                                background: 'linear-gradient(180deg, rgba(8, 124, 250, 0.35) 0%, rgba(0, 68, 172, 0.48) 100%)',
                                                color: '#f4fbff',
                                            }}
                                        >
                                            {`Play Out ${rewoundStreetTarget.toUpperCase()} Branch On Felt (${fullHandBranchComparison.activeBranch.label})`}
                                        </button>
                                        {activeBranchReplay && (
                                            <span
                                                data-active-branch-replay="true"
                                                data-replayed-street={activeBranchReplay.street}
                                                data-replayed-branch={activeBranchReplay.branchId}
                                                style={{ color: '#86daff', fontWeight: 800, fontSize: 12 }}
                                            >
                                                {`Active Branch Replay: ${activeBranchReplay.street.toUpperCase()} · ${activeBranchReplay.branchId}`}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                </details>}
                            </div>
                        );
                    })()}
                    {/* Collapsible toggle for feedback panel (GAP 9) */}
                    <button
                        onClick={() => setFeedbackCollapsed && setFeedbackCollapsed(prev => !prev)}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--sp-fg-dim)',
                            fontSize: 12,
                            fontWeight: 700,
                            letterSpacing: 1,
                            cursor: 'pointer',
                            padding: '4px 8px',
                            alignSelf: 'flex-end',
                            textTransform: 'uppercase',
                        }}
                    >
                        {feedbackCollapsed ? 'Show Coaching Details' : 'Hide Coaching Details'}
                    </button>

                    {/* Collapsible feedback body - uses display:none for clean collapse */}
                    <div style={{ display: feedbackCollapsed ? 'none' : 'contents', width: '100%', maxWidth: 600 }}>
                    <div data-training-feedback="strategy" data-frequency-state={strategyMix ? 'verified' : 'unavailable'} style={{ width: '100%', marginBottom: 6 }}>
                        {strategyMix ? <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                                GTO Strategy
                            </div>
                            {/* Phase 22: Mixed strategy indicator — shown when multiple actions ≥20% freq */}
                            {(() => {
                                const significantActions = (Array.isArray(options) ? options : []).filter(opt => {
                                    const f = computedFrequencies?.[opt?.id] || 0;
                                    return f >= 20;
                                }).length;
                                if (significantActions >= 2) {
                                    return (
                                        <span style={{
                                            fontSize: 12, fontWeight: 700, color: '#86daff',
                                            background: 'rgba(86, 216, 255,0.12)', border: '1px solid rgba(86, 216, 255,0.25)',
                                            padding: '1px 6px', borderRadius: 4, letterSpacing: 0.5,
                                        }}>
                                            MIXED STRATEGY
                                        </span>
                                    );
                                }
                                return null;
                            })()}
                        </div>
                        {(Array.isArray(options) ? options : []).slice(0, 9).map(opt => {
                            if (!opt) return null;
                            const optId = opt?.id || opt;
                            const text = typeof opt === 'string' ? opt : (opt?.text || opt?.label || 'Option');
                            const freq = strategyMix[optId];
                            const isCorrect = optId === effectiveCorrectAnswer;
                            const isSelected = optId === selectedAnswer;
                            const actionType = detectActionType(text);
                            const barColor = isCorrect ? 'var(--sp-accent-green)' : isSelected ? (classConfig?.color || 'var(--sp-accent-red)') : ACTION_COLORS[actionType]?.border || 'var(--sp-fg-faint)';
                            return (
                                <div key={optId} data-frequency-action={optId} data-frequency-percent={freq} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                    <div style={{
                                        width: 72, fontSize: 12, fontWeight: 700, textAlign: 'right',
                                        color: isCorrect ? 'var(--sp-accent-green)' : isSelected ? (classConfig?.color || 'var(--sp-accent-red)') : 'var(--sp-fg-muted)',
                                        whiteSpace: 'normal', overflow: 'hidden', textOverflow: 'ellipsis',
                                    }}>
                                        {isCorrect && '✓ '}{isSelected && !isCorrect && '✕ '}{text}
                                    </div>
                                    <div style={{ flex: 1, height: 8, background: 'rgba(255,255,255,0.06)', borderRadius: 4, overflow: 'hidden' }}>
                                        <motion.div
                                            initial={{ width: 0 }}
                                            animate={{ width: `${freq}%` }}
                                            transition={{ duration: 0.5, delay: 0.15 }}
                                            style={{ height: '100%', background: barColor, borderRadius: 4, minWidth: freq > 0 ? 2 : 0 }}
                                        />
                                    </div>
                                    <div style={{ width: 34, fontSize: 12, fontWeight: 800, textAlign: 'right', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", color: 'var(--sp-fg)' }}>
                                        {freq}%
                                    </div>
                                </div>
                            );
                        })}
                        </> : <p>Solver Frequencies Unavailable For This Drill.</p>}
                    </div>
                    {/* Classification + EV Row */}
                    <div style={styles.feedbackTopRow}>
                        <motion.div
                            initial={{ scale: 0.8 }}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 300 }}
                            style={{
                                display: 'flex', alignItems: 'center', gap: 8,
                                padding: '6px 16px', borderRadius: 20,
                                background: classConfig?.bgColor || 'rgba(59,130,246,0.15)',
                                border: `1.5px solid ${classConfig?.borderColor || 'var(--sp-accent-blue)'}`,
                            }}
                        >
                            <ClassificationSVGIcon icon={classConfig?.icon} size={16} color={classConfig?.color} />
                            <span style={{
                                fontSize: 13, fontWeight: 800, color: classConfig?.color || 'var(--sp-accent-blue)',
                                letterSpacing: 0.8, textTransform: 'uppercase',
                                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                            }}>{classConfig?.label || 'Unknown'}</span>
                        </motion.div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12, color: 'var(--sp-fg-muted)' }}>EV:</span>
                            <span style={{
                                fontSize: 14, fontWeight: 800,
                                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                color: !evLossMeasured
                                    ? 'var(--sp-fg-muted)'
                                    : evLoss > 0
                                    ? 'var(--sp-accent-red)'
                                    : 'var(--sp-accent-green)',
                            }}>
                                {evLossMeasured && Number.isFinite(evLoss)
                                    ? `${evLoss > 0 ? '-' : ''}${evLoss.toFixed(2)} BB`
                                    : '- Unmeasured'}
                            </span>
                        </div>
                    </div>

                    {/* Your Answer + Correct Answer Row */}
                    {selectedAnswer && (
                        <div style={{
                            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                            justifyContent: 'center',
                        }}>
                            {timeExpired && timeExpired !== 'none' && (
                                <span style={{
                                    fontSize: 12, fontWeight: 800, letterSpacing: 0.8,
                                    color: 'var(--sp-accent-red)',
                                    padding: '2px 7px', borderRadius: 5,
                                    border: '1px solid rgba(239,68,68,0.45)',
                                    background: 'rgba(239,68,68,0.10)',
                                }}>
                                    TIME - Auto-{timeExpired === 'fold' ? 'folded' : 'checked'}
                                </span>
                            )}
                            <span style={{
                                fontSize: 12, fontWeight: 600,
                                color: feedbackResult === 'correct' ? 'var(--sp-accent-green)' : 'var(--sp-accent-red)',
                            }}>
                                {feedbackResult === 'correct'? '✓': '✕'} {timeExpired && timeExpired !== 'none' ? 'Timed Action' : 'Your Answer'}: {options.find(o => o.id === selectedAnswer)?.text || selectedAnswer}
                            </span>
                            {selectedAnswer !== effectiveCorrectAnswer && (
                                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--sp-accent-green)' }}>
                                    ✓ Correct Answer: {options.find(o => o.id === effectiveCorrectAnswer)?.text || effectiveCorrectAnswer}
                                </span>
                            )}
                        </div>
                    )}

                    {/* Club Arena Custom Sizing Disclosure (Chosen Size vs Graded Node Size + Exact-Size Feedback) */}
                    {chosenRaiseInfo && (
                        <div
                            data-custom-sizing-disclosure="true"
                            data-chosen-raise-bb={String(chosenRaiseInfo.chosenSizingBb)}
                            data-chosen-raise-chips={String(chosenRaiseInfo.chosenSizingChips)}
                            data-graded-raise-bb={String(chosenRaiseInfo.gradedSizingBb)}
                            data-graded-raise-chips={String(chosenRaiseInfo.gradedSizingChips)}
                            data-graded-option-label={chosenRaiseInfo.gradedOptionLabel}
                            data-exact-size-ev-bb={String(chosenRaiseInfo.exactSizeEvEstimateBb)}
                            style={{
                                width: '100%',
                                padding: '6px 10px',
                                borderRadius: 8,
                                background: 'rgba(134, 218, 255, 0.08)',
                                border: '1px solid rgba(134, 218, 255, 0.35)',
                                fontSize: 12,
                                color: '#86daff',
                                lineHeight: 1.45,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontWeight: 800 }}>
                                <span>
                                    Chosen Size: {formatTableAmount(chosenRaiseInfo.chosenSizingBb)} ({chosenRaiseInfo.potFractionPct}% Pot)
                                </span>
                                <span>
                                    Graded Reference Node: {chosenRaiseInfo.gradedOptionLabel} ({formatTableAmount(chosenRaiseInfo.gradedSizingBb)})
                                </span>
                            </div>
                            <div style={{ marginTop: 3, color: '#e2e8f0', fontWeight: 600 }}>
                                {chosenRaiseInfo.exactSizeVerdict}
                            </div>
                        </div>
                    )}

                    {/* Phase 3: RNG Roll Indicator */}
                    {rngMode && rngRoll !== null && computedFrequencies && (
                        <div style={{
                            display: 'flex', alignItems: 'center', gap: 8,
                            padding: '4px 12px', borderRadius: 6,
                            background: rngTheme.faint,
                            border: `1px solid ${rngTheme.hairline}`,
                            fontSize: 12,
                        }}>
                            <span style={{ fontWeight: 900, color: rngTheme.fg, fontSize: 14 }}>{rngRoll}</span>
                            <span style={{ color: rngTheme.fg, fontWeight: 700, letterSpacing: 0.5 }}>RNG {rngTheme.label}</span>
                            <span style={{ color: 'var(--sp-fg)', fontWeight: 600 }}>
                                {/* #38: the single source of truth for "which action did
                                    the dice pick" is rngTargetAction — the same value the
                                    grader was handed. */}
                                {`→ ${rngTargetAction?.text || rngRanges[0]?.text || 'Check'}`}
                            </span>
                        </div>
                    )}

                    {/* Phase 44: EV Loss Summary — "Your action: +X BB | Optimal: +Y BB | Cost: Z BB" */}
                    {showFeedback && fq?.evData?.actionEVs && selectedAnswer && correctAnswer && selectedAnswer !== correctAnswer && (() => {
                        const selEV = fq.evData.actionEVs[selectedAnswer] ?? fq.evData.actionEVs[selectedAnswer?.toLowerCase()];
                        const corEV = fq.evData.actionEVs[correctAnswer] ?? fq.evData.actionEVs[correctAnswer?.toLowerCase()];
                        if (selEV === undefined || corEV === undefined) return null;
                        const evCost = corEV - selEV;
                        if (evCost <= 0) return null; // No cost (shouldn't happen for wrong answers)
                        const selText = options.find(o => o.id === selectedAnswer)?.text || selectedAnswer;
                        const corText = options.find(o => o.id === correctAnswer)?.text || correctAnswer;
                        return (
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ delay: 0.1 }}
                                style={{
                                    width: '100%', padding: '8px 12px',
                                    background: 'rgba(239, 68, 68, 0.06)', borderRadius: 8,
                                    border: '1px solid rgba(239, 68, 68, 0.15)',
                                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                }}
                            >
                                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                    <div>
                                        <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase' }}>You</div>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-accent-red)', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
                                            {selText} ({selEV >= 0 ? '+' : ''}{selEV.toFixed(2)} BB)
                                        </div>
                                    </div>
                                    <div style={{ color: 'var(--sp-fg-faint)', fontSize: 12 }}>→</div>
                                    <div>
                                        <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', fontWeight: 600, letterSpacing: 0.8, textTransform: 'uppercase' }}>Optimal</div>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-accent-green)', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
                                            {corText} ({corEV >= 0 ? '+' : ''}{corEV.toFixed(2)} BB)
                                        </div>
                                    </div>
                                </div>
                                <div style={{
                                    padding: '3px 8px', borderRadius: 6,
                                    background: 'rgba(239, 68, 68, 0.15)',
                                    border: '1px solid rgba(239, 68, 68, 0.25)',
                                }}>
                                    <div style={{ fontSize: 12, color: 'var(--sp-accent-red)', fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', textAlign: 'center' }}>Cost</div>
                                    <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--sp-accent-red)', fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)", textAlign: 'center' }}>
                                        -{evCost.toFixed(2)} BB
                                    </div>
                                </div>
                            </motion.div>
                        );
                    })()}

                    {/* Phase 32: Stacked GTO Frequency Bar — shows all actions in one visual strip */}
                    {/* Only render when the solver actually gave us a distribution.
                        Checking that KEYS exist is not enough: a spot with no solver
                        data still yields {call:0, fold:0}, which drew an empty
                        titled box under the feedback -- visible as a blank "GTO
                        STRATEGY" panel on screen. */}
                    {strategyMix && (
                        <motion.div
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.15 }}
                            style={{
                                width: '100%', padding: '6px 10px',
                                background: 'rgba(0,0,0,0.2)', borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.04)',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                                    Action Mix
                                </div>
                                {/* GTOW parity #31 — say where these numbers came
                                    from. An estimated mix that looks identical to a
                                    solved one teaches the player to trust the wrong
                                    digits. */}
                                <span
                                    title={frequencySource.title}
                                    style={{
                                        fontSize: 12, fontWeight: 800, letterSpacing: 1,
                                        color: frequencySource.fg,
                                        background: frequencySource.bg,
                                        border: `1px solid ${frequencySource.border}`,
                                        borderRadius: 4, padding: '1px 6px',
                                        whiteSpace: 'nowrap', flexShrink: 0,
                                    }}
                                >
                                    {frequencySource.label}
                                </span>
                            </div>
                            {/* Stacked bar */}
                            <div style={{ display: 'flex', height: 14, borderRadius: 4, overflow: 'hidden', gap: 1, background: 'rgba(0,0,0,0.3)' }}>
                                {options.filter(o => {
                                    const f = strategyMix[o.id];
                                    return f > 0;
                                }).sort((a, b) => {
                                    const fa = strategyMix[a.id];
                                    const fb = strategyMix[b.id];
                                    return fb - fa;
                                }).map(opt => {
                                    const freq = strategyMix[opt.id];
                                    if (freq <= 0) return null;
                                    const actionType = detectActionType(typeof opt === 'object' ? (opt.text || '') : String(opt));
                                    const colors = ACTION_COLORS[actionType] || ACTION_COLORS.neutral;
                                    const isOptimal = opt.id === effectiveCorrectAnswer;
                                    return (
                                        <motion.div
                                            key={opt.id}
                                            initial={{ width: 0 }}
                                            animate={{ width: `${freq}%` }}
                                            transition={{ duration: 0.5, delay: 0.1 }}
                                            style={{
                                                height: '100%',
                                                background: colors.accent || colors.bg,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                fontSize: freq >= 15 ? 12 : 12,
                                                fontWeight: 800,
                                                color: '#fff',
                                                textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                                overflow: 'hidden',
                                                whiteSpace: 'nowrap',
                                                border: isOptimal ? '1px solid #22c55e' : 'none',
                                            }}
                                            title={`${typeof opt === 'object' ? opt.text : opt}: ${freq}%`}
                                        >
                                            {freq >= 12 ? `${typeof opt === 'object' ? opt.text : opt} ${freq}%` : freq >= 6 ? `${freq}%` : ''}
                                        </motion.div>
                                    );
                                })}
                            </div>
                            {/* Legend for small segments */}
                            <div style={{ display: 'flex', gap: 8, marginTop: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                                {options.filter(o => {
                                    const f = strategyMix[o.id];
                                    return f > 0;
                                }).map(opt => {
                                    const freq = strategyMix[opt.id];
                                    const actionType = detectActionType(typeof opt === 'object' ? (opt.text || '') : String(opt));
                                    const colors = ACTION_COLORS[actionType] || ACTION_COLORS.neutral;
                                    const isOptimal = opt.id === effectiveCorrectAnswer;
                                    return (
                                        <span key={opt.id} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3 }}>
                                            <span style={{ width: 6, height: 6, borderRadius: 2, background: colors.accent || colors.bg, display: 'inline-block' }} />
                                            <span style={{ color: isOptimal ? 'var(--sp-accent-green)' : 'var(--sp-fg-muted)', fontWeight: isOptimal ? 800 : 600 }}>
                                                {typeof opt === 'object' ? opt.text : opt} {freq}%
                                            </span>
                                        </span>
                                    );
                                })}
                            </div>
                        </motion.div>
                    )}

                    {/* DEEP ANALYSIS - everything past this line is opt-in.

                        Between hands a player needs four things: what the move
                        was graded, what it cost, what the solver preferred, and
                        the mix. Those stay above this line, always visible.

                        Below it were another twenty sections rendered
                        unconditionally, every single hand, one after another: a
                        per-action EV table, a strategic-why drawer carrying its
                        own solver-analysis card and a range matrix, five
                        structured explanation cards, five deep-coaching cards,
                        and a 13x13 range grid. Stacked, that is the wall of
                        text -- and it is also the fourth and fifth place the
                        same EV number gets printed.

                        Nothing here is deleted. It is behind one switch that
                        starts closed on every new hand, so the depth is there
                        when someone wants to study and out of the way when they
                        want to play. */}
                    <button
                        onClick={() => setDeepAnalysisOpen(v => !v)}
                        aria-expanded={deepAnalysisOpen}
                        style={{ ...styles.analysisToggle, ...(deepAnalysisOpen ? styles.analysisToggleOpen : null) }}
                    >
                        <span style={styles.analysisToggleCaret}>{deepAnalysisOpen ? '\u25BE' : '\u25B8'}</span>
                        <span>{deepAnalysisOpen ? 'HIDE ANALYSIS' : 'FULL ANALYSIS'}</span>
                    </button>
                    {deepAnalysisOpen && (<>
                    {/* Per-Action EV Comparison */}
                    {fq?.evData?.actionEVs && Object.keys(fq.evData.actionEVs || {}).length > 0 && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.2 }}
                            style={{
                                width: '100%', padding: '6px 10px',
                                background: 'rgba(0,0,0,0.3)', borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.06)',
                            }}
                        >
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)', letterSpacing: 1.2, marginBottom: 4, textTransform: 'uppercase' }}>
                                EV By Action
                            </div>
                            {options.slice(0, 9).map(opt => {
                                const optId = opt.id || opt;
                                const ev = fq.evData.actionEVs[optId];
                                if (ev === undefined) return null;
                                const maxEV = Math.max(...Object.values(fq.evData.actionEVs || {}).filter(v => typeof v === 'number'));
                                const minEV = Math.min(...Object.values(fq.evData.actionEVs || {}).filter(v => typeof v === 'number'));
                                const range = maxEV - minEV || 1;
                                const barWidth = Math.max(5, ((ev - minEV) / range) * 100);
                                const isOptimal = optId === effectiveCorrectAnswer;
                                const isSelected = optId === selectedAnswer;
                                const barColor = isOptimal ? 'var(--sp-accent-green)' : isSelected ? (classConfig?.color || 'var(--sp-accent-red)') : 'var(--sp-fg-faint)';

                                return (
                                    <div key={optId} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                        <div style={{ width: 42, fontSize: 12, fontWeight: 600, color: isOptimal ? 'var(--sp-accent-green)' : 'var(--sp-fg-muted)', textAlign: 'right' }}>
                                            {typeof opt === 'object' ? opt.text : opt}
                                        </div>
                                        <div style={{ flex: 1, height: 5, background: 'rgba(255,255,255,0.05)', borderRadius: 3, overflow: 'hidden' }}>
                                            <motion.div
                                                initial={{ width: 0 }}
                                                animate={{ width: `${barWidth}%` }}
                                                transition={{ duration: 0.5, delay: 0.2 }}
                                                style={{ height: '100%', background: barColor, borderRadius: 3 }}
                                            />
                                        </div>
                                        <div style={{ width: 44, fontSize: 12, fontWeight: 'bold', textAlign: 'right', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", color: ev >= 0 ? 'var(--sp-accent-green)' : 'var(--sp-accent-red)' }}>
                                            {ev >= 0 ? '+' : ''}{ev.toFixed(2)}
                                        </div>
                                    </div>
                                );
                            })}
                        </motion.div>
                    )}

                    {/* Phase 25: Explanation + Strategic Why Drawer */}
                    {(() => {
                        const correctOpt = options.find(o => o.id === correctAnswer)?.text || correctAnswer;
                        const selectedOpt = selectedAnswer ? (options.find(o => o.id === selectedAnswer)?.text || selectedAnswer) : '';
                        const selectedFreq = computedFrequencies?.[selectedAnswer] || 0;
                        const correctFreq = computedFrequencies?.[correctAnswer] || 0;

                        // Phase 25: Mistake-specific feedback — tell the player what they did wrong
                        const mistakeFeedback = (() => {
                            if (!selectedAnswer || selectedAnswer === correctAnswer || feedbackResult === 'correct') return '';
                            const selA = selectedAnswer.toLowerCase();
                            const corA = correctAnswer.toLowerCase();
                            const selIsBet = selA.startsWith('b') || selA === 'allin';
                            const selIsCheck = selA === 'c' || selA === 'x';
                            const selIsCall = selA === 'call';
                            const selIsFold = selA === 'f';
                            const selIsRaise = selA.startsWith('r');
                            const corIsBet = corA.startsWith('b') || corA === 'allin';
                            const corIsCheck = corA === 'c' || corA === 'x';
                            const corIsCall = corA === 'call';
                            const corIsFold = corA === 'f';
                            const corIsRaise = corA.startsWith('r');

                            // Hand strength context
                            const hCat = fq?.handCategory || '';
                            const hcLow = hCat.toLowerCase();
                            const hasDraw = hcLow.includes('draw') || hcLow.includes('oesd') || hcLow.includes('gutshot');
                            const hasMonster = hcLow.includes('set') || hcLow.includes('two pair') || hcLow.includes('straight') || hcLow.includes('flush') || hcLow.includes('full house');
                            const hasTopPair = hcLow.includes('top pair') || hcLow.includes('overpair');

                            // Player bet when should check
                            if (selIsBet && corIsCheck) {
                                if (hasMonster) return `Betting your monster here is too transparent - ${correctOpt} traps villain and builds a deceptive checking range.`;
                                if (hasTopPair) return `Betting top pair here bloats the pot - ${correctOpt} controls the pot and avoids getting raised off a one-pair hand.`;
                                if (hasDraw) return `Betting your draw here is unnecessary - ${correctOpt} realizes equity for free without putting more chips at risk.`;
                                return `Betting here bloats the pot unnecessarily - ${correctOpt} controls the pot and realizes equity.`;
                            }
                            // Player checked when should bet
                            if (selIsCheck && corIsBet) {
                                if (hasMonster) return `Checking a monster here misses value - ${correctOpt} builds the pot while your hand is strong. Don't slow-play when you should bet.`;
                                if (hasDraw) return `Checking your draw misses fold equity - ${correctOpt} combines semi-bluff equity with the chance to win the pot now.`;
                                return `Checking misses value or lets opponents realize equity for free - ${correctOpt} is more profitable.`;
                            }
                            // Player called when should fold
                            if (selIsCall && corIsFold) {
                                if (hasDraw) return `Calling your draw here is -EV - the sizing prices you out. You need better pot odds or implied odds to continue.`;
                                if (hasTopPair) return `Calling with top pair is too loose here - villain's aggression indicates a range that beats you. Save your chips.`;
                                return `Calling here is unprofitable - the bet prices you out. Folding saves BB in the long run.`;
                            }
                            // Player folded when should call
                            if (selIsFold && corIsCall) {
                                if (hasDraw) return `Folding your draw is too tight - you have enough equity (pot odds + implied odds) to continue profitably.`;
                                if (hasTopPair) return `Folding top pair here is too tight - your hand beats enough of villain's bluffs and thin value to call profitably.`;
                                return `Folding here is too tight - you have enough equity against the betting range to call profitably.`;
                            }
                            // Player called when should raise
                            if (selIsCall && (corIsRaise || corIsBet)) {
                                if (hasMonster) return `Flatting a monster is too passive here - ${correctOpt} builds the pot while you have the nuts. Don't let villain off cheap.`;
                                if (hasDraw) return `Flatting is too passive - raising as a semi-bluff maximizes fold equity while your draw gives backup equity.`;
                                return `Flatting is too passive - raising builds the pot with your equity advantage.`;
                            }
                            // Player raised when should call
                            if (selIsRaise && corIsCall) {
                                if (hasMonster) return `Raising here is too aggressive - calling traps villain's bluffs and weaker value hands. Raising folds out the hands you beat.`;
                                return `Raising bloats the pot against a strong range - calling keeps bluffs in and controls the pot.`;
                            }
                            // Player folded when should bet/raise
                            if (selIsFold && (corIsBet || corIsRaise)) {
                                if (hasDraw) return `Folding a draw when you should be semi-bluffing - ${correctOpt} combines fold equity with draw equity.`;
                                if (hasTopPair) return `Folding the best hand! Your top pair has enough equity to be the aggressor here.`;
                                return `Folding when you should be the aggressor - you have enough equity to put in money here.`;
                            }
                            // Wrong sizing — Phase 35: detailed sizing feedback
                            if (selIsBet && corIsBet) {
                                const selSize = parseInt((selA.match(/^b(\d+)$/) || [])[1] || '0');
                                const corSize = parseInt((corA.match(/^b(\d+)$/) || [])[1] || '0');
                                if (selSize > 0 && corSize > 0) {
                                    if (selSize > corSize) return `Overbetting - ${correctOpt} is more efficient. Larger sizes fold out too many hands you want to get value from.`;
                                    return `Underbetting - ${correctOpt} extracts more value and charges draws properly. Your sizing lets opponents continue too cheaply.`;
                                }
                                return `Wrong sizing - the solver prefers ${correctOpt} here for a better risk/reward ratio.`;
                            }
                            if (selIsRaise && corIsRaise) {
                                const selSize = parseInt((selA.match(/^r(\d+)$/) || [])[1] || '0');
                                const corSize = parseInt((corA.match(/^r(\d+)$/) || [])[1] || '0');
                                if (selSize > 0 && corSize > 0) {
                                    if (selSize > corSize) return `Raise too large - ${correctOpt} keeps more of villain's range in. Smaller raises often extract more.`;
                                    return `Raise too small - ${correctOpt} puts more pressure and sets up better stack dynamics for the next street.`;
                                }
                                return `Wrong raise size - ${correctOpt} creates better SPR dynamics for the next street.`;
                            }
                            // Player bet when should fold
                            if (selIsBet && corIsFold) return `Bluffing in a spot where the solver gives up - not enough fold equity or too much showdown risk.`;
                            // Player checked when should fold (facing bet)
                            if (selIsCheck && corIsFold) return `You can't check here (you're facing a bet) - the solver folds this hand.`;
                            // Player raised when should fold
                            if (selIsRaise && corIsFold) return `Raise-bluffing here is -EV - the solver recognizes this spot has poor bluff equity and folds.`;
                            return `${correctOpt} at ${correctFreq}% is the solver's preferred action here.`;
                        })();

                        // Phase 47: Enhanced feedback messages for all classifications
                        // BUG FIX (TRAIN-FEEDBACK-SYNC-1): only trust the upstream `explanation`
                        // prop when its content matches the rendered scenario; otherwise fall
                        // back to the auto-generated abstract template (which is scenario-free).
                        // TRAIN-FEEDBACK-SNAPSHOT-1: route through the snapshot so the guard
                        // validates against the question that was actually answered.
                        const explanationOk = explanationMatchesScenario(explanation, fScenario);
                        const displayExplanation = !strategyMix ? (fq?.explanation || `The answer for this drill is ${correctOpt}.`) : (explanation && explanationOk) ? explanation : (() => {
                            if (!moveClassification) return null;
                            if (moveClassification === 'best') {
                                if (correctFreq >= 95) return `Perfect - ${correctOpt} is a pure play here. The solver always takes this action in this spot.`;
                                if (correctFreq >= 70) return `Excellent - ${correctOpt} at ${correctFreq}% is the dominant action. You identified the highest-EV play.`;
                                return `Great read - ${correctOpt} at ${correctFreq}% is the solver's top choice in a mixed strategy spot. Strong instinct.`;
                            }
                            if (moveClassification === 'correct') {
                                const selFreq = computedFrequencies?.[selectedAnswer] || 0;
                                const freqGap = correctFreq - selFreq;
                                // Explain why the primary action is preferred
                                const selA = selectedAnswer?.toLowerCase() || '';
                                const corA = correctAnswer?.toLowerCase() || '';
                                let mixContext = '';
                                if ((corA.startsWith('b') || corA === 'allin') && (selA === 'c' || selA === 'x')) {
                                    mixContext = ' The solver bets more often here to deny equity and extract value.';
                                } else if ((selA.startsWith('b') || selA === 'allin') && (corA === 'c' || corA === 'x')) {
                                    mixContext = ' The solver checks more to trap and balance the checking range.';
                                } else if (selA === 'call' && (corA.startsWith('r') || corA === 'allin')) {
                                    mixContext = ' The solver raises more to build the pot and apply maximum pressure.';
                                } else if ((selA.startsWith('r') || selA === 'allin') && corA === 'call') {
                                    mixContext = ' The solver flats more to keep villain\'s bluffs in and control the pot.';
                                } else if (selA === 'f' && corA === 'call') {
                                    mixContext = ' The solver calls more to defend at the right frequency against bluffs.';
                                }
                                if (selFreq >= 30) return `Good - ${selectedOpt} at ${selFreq}% is a solid part of the GTO mix.${mixContext || ` The solver also uses ${correctOpt} at ${correctFreq}%.`}`;
                                if (selFreq >= 15) return `Acceptable - ${selectedOpt} at ${selFreq}% is in the solver's strategy, though ${correctOpt} at ${correctFreq}% is higher-frequency.${mixContext}`;
                                if (freqGap > 50) return `Part of the mix - ${selectedOpt} is used ${selFreq}% of the time, but ${correctOpt} at ${correctFreq}% is strongly preferred.${mixContext}`;
                                return `Part of the mix - ${selectedOpt} is used ${selFreq}% of the time.${mixContext || ` ${correctOpt} at ${correctFreq}% is the primary action.`}`;
                            }
                            if (moveClassification === 'inaccuracy') return `${correctOpt} is the solver's primary action${correctFreq > 0 ? ` at ${correctFreq}%` : ''}. ${mistakeFeedback}`;
                            if (moveClassification === 'wrong') return `${mistakeFeedback || `The solver prefers ${correctOpt}${correctFreq > 0 ? ` (${correctFreq}%)` : ''}.`}`;
                            return `${mistakeFeedback || `${correctOpt} is the optimal play here.`}`;
                        })();
                        if (!displayExplanation) return null;
                        return (
                            <div style={{ width: '100%' }}>
                                <div style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--sp-fg)', textAlign: 'center' }}>
                                    {displayExplanation}
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6, gap: 8 }}>
                                    <button
                                        onClick={() => setShowWhyDrawer(!showWhyDrawer)}
                                        style={{
                                            padding: '4px 12px', borderRadius: 6,
                                            background: 'rgba(0, 212, 255, 0.08)',
                                            border: '1px solid rgba(0, 212, 255, 0.25)',
                                            color: 'var(--sp-accent-cyan)', fontSize: 12, fontWeight: 700,
                                            cursor: 'pointer', letterSpacing: 0.5,
                                        }}
                                    >
                                        {showWhyDrawer ? 'Hide Details' : 'Why?'}
                                    </button>
                                    {fq?.rawFrequencies && rangeModeGrid?.actionPresentation && (
                                        <button
                                            type="button"
                                            aria-pressed={showRangeGrid}
                                            onClick={() => setShowRangeGrid(!showRangeGrid)}
                                            style={{
                                                padding: '4px 12px', borderRadius: 6,
                                                background: showRangeGrid ? 'rgba(86, 216, 255, 0.15)' : 'rgba(86, 216, 255, 0.08)',
                                                border: `1px solid rgba(86, 216, 255, ${showRangeGrid ? '0.4' : '0.25'})`,
                                                color: '#86daff', fontSize: 12, fontWeight: 700,
                                                cursor: 'pointer', letterSpacing: 0.5,
                                            }}
                                        >
                                            {showRangeGrid ? 'Hide Range' : 'Range'}
                                        </button>
                                    )}
                                </div>
                                {/* Phase 33: Range Matrix Viewer */}
                                <AnimatePresence>
                                    {showRangeGrid && fq?.rawFrequencies && rangeModeGrid?.actionPresentation && (
                                        <RangeMatrixViewer
                                            rawFrequencies={fq.rawFrequencies}
                                            actionPresentation={rangeModeGrid?.actionPresentation}
                                            show={showRangeGrid}
                                            heroHand={fq?.heroHand || fScenario.heroHand}
                                        />
                                    )}
                                </AnimatePresence>
                                <AnimatePresence>
                                    {showWhyDrawer && (
                                        <motion.div
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.25 }}
                                            style={{ overflow: 'hidden' }}
                                        >
                                            <div style={{
                                                marginTop: 6, padding: '10px 12px',
                                                background: 'rgba(0, 212, 255, 0.04)',
                                                borderRadius: 8,
                                                border: '1px solid rgba(0, 212, 255, 0.12)',
                                                fontSize: 12, color: 'var(--sp-fg)', lineHeight: 1.6,
                                            }}>
                                                <div style={{ fontWeight: 700, color: 'var(--sp-accent-cyan)', marginBottom: 6, fontSize: 12, letterSpacing: 1 }}>
                                                    SOLVER ANALYSIS
                                                </div>

                                                {/* Phase 53: Hand category for context */}
                                                {fq?.handCategory && (
                                                    <div style={{ marginBottom: 4, fontSize: 12, fontStyle: 'italic', color: '#86daff' }}>
                                                        Your Hand: {fq.handCategory}
                                                    </div>
                                                )}

                                                {/* Optimal action with frequency */}
                                                <div style={{ marginBottom: 4 }}>
                                                    <strong style={{ color: 'var(--sp-accent-green)' }}>Optimal:</strong>{' '}
                                                    {correctOpt}
                                                    {correctFreq > 0 && (
                                                        <span style={{ color: 'var(--sp-fg-muted)' }}> At {correctFreq}%</span>
                                                    )}
                                                </div>

                                                {/* Your pick with mistake reasoning */}
                                                {selectedAnswer && selectedAnswer !== correctAnswer && (
                                                    <div style={{ marginBottom: 4 }}>
                                                        <strong style={{ color: 'var(--sp-accent-red)' }}>Your Pick:</strong>{' '}
                                                        {selectedOpt}
                                                        {selectedFreq > 0 ? (
                                                            <span style={{ color: '#86daff' }}> ({selectedFreq}% - Part Of The Mix But Suboptimal)</span>
                                                        ) : (
                                                            <span style={{ color: 'var(--sp-accent-red)' }}> (0% - Not In The Solver's Strategy)</span>
                                                        )}
                                                        {evLossMeasured && evLoss > 0 && (
                                                            <span style={{ color: 'var(--sp-accent-red)' }}> - Loses {evLoss.toFixed(2)} BB</span>
                                                        )}
                                                    </div>
                                                )}

                                                {/* Mistake-specific reasoning */}
                                                {mistakeFeedback && selectedAnswer !== correctAnswer && (
                                                    <div style={{
                                                        marginBottom: 4, padding: '4px 8px',
                                                        background: 'rgba(249, 115, 22, 0.08)',
                                                        borderRadius: 6,
                                                        border: '1px solid rgba(249, 115, 22, 0.15)',
                                                        color: '#86daff', fontSize: 12,
                                                    }}>
                                                        {mistakeFeedback}
                                                    </div>
                                                )}

                                                {/* Phase 65: EV loss severity context */}
                                                {evLossMeasured && evLoss > 0 && selectedAnswer !== correctAnswer && (
                                                    <div style={{
                                                        marginBottom: 4, padding: '5px 8px',
                                                        background: evLoss >= 0.5 ? 'rgba(239, 68, 68, 0.08)' : 'rgba(86, 216, 255, 0.06)',
                                                        borderRadius: 6,
                                                        border: `1px solid ${evLoss >= 0.5 ? 'rgba(239, 68, 68, 0.15)' : 'rgba(86, 216, 255, 0.12)'}`,
                                                        fontSize: 12, color: evLoss >= 0.5 ? 'var(--sp-accent-red)' : '#86daff', lineHeight: 1.5,
                                                    }}>
                                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>EV IMPACT: </span>
                                                        {evLoss >= 1.0
                                                            ? `Losing ${evLoss.toFixed(2)} BB/hand is a critical leak. Over 1000 hands, this costs ~${Math.round(evLoss * 10)} BB in profit. Fix this spot immediately.`
                                                            : evLoss >= 0.5
                                                            ? `Losing ${evLoss.toFixed(2)} BB/hand is significant. Over 1000 hands in similar spots (~5% frequency), this costs ~${Math.round(evLoss * 50)} BB.`
                                                            : evLoss >= 0.2
                                                            ? `Losing ${evLoss.toFixed(2)} BB/hand is a moderate leak. Fixing these marginal spots separates good players from great ones.`
                                                            : evLoss >= 0.05
                                                            ? `Losing ${evLoss.toFixed(2)} BB/hand is a small inaccuracy. This was a close decision - both actions have similar EV.`
                                                            : `A ${evLoss.toFixed(2)} BB loss is negligible - the two actions are nearly identical in EV. Don't stress this one.`
                                                        }
                                                    </div>
                                                )}

                                                {/* Board texture context — Phase 29: uses engine's rich description when available */}
                                                {(boardTexture || fScenario.board) && (
                                                    <div style={{ marginBottom: 4 }}>
                                                        <strong style={{ color: 'var(--sp-fg-muted)' }}>Board:</strong>{' '}
                                                        {(() => {
                                                            // Try to extract rich texture from question text (engine generates it)
                                                            const qText = fq?.question || '';
                                                            const textureMatch = qText.match(/\(([^)]*(?:Wet|Dry|Semi-wet|monotone|rainbow|two-tone|ace-high|king-high|broadway|low|mid-range)[^)]*)\)/i);
                                                            if (textureMatch) return textureMatch[1];
                                                            // Fallback to basic classifier
                                                            if (boardTexture) return `${boardTexture.suitTexture}${boardTexture.connectTexture ? ` + ${boardTexture.connectTexture}` : ''}`;
                                                            return '';
                                                        })()}.
                                                        {heroPosition && ` Hero ${heroPosition}${fScenario.villainPosition ? ` vs ${fScenario.villainPosition}` : ''}.`}
                                                    </div>
                                                )}

                                                {/* Strategic insight from the engine explanation */}
                                                {explanation && explanation !== displayExplanation && (
                                                    <div style={{
                                                        marginBottom: 4, padding: '4px 8px',
                                                        background: 'rgba(34, 197, 94, 0.06)',
                                                        borderRadius: 6,
                                                        border: '1px solid rgba(34, 197, 94, 0.12)',
                                                        color: 'var(--sp-accent-green)', fontSize: 12,
                                                    }}>
                                                        {explanation}
                                                    </div>
                                                )}

                                                {/* Phase 53: Full EV comparison table when available */}
                                                {fq?.evData?.actionEVs && Object.keys(fq.evData.actionEVs || {}).length > 1 && (
                                                    <div style={{ marginTop: 6, marginBottom: 4 }}>
                                                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-muted)', letterSpacing: 0.5, marginBottom: 3 }}>EV BY ACTION</div>
                                                        {Object.entries(fq.evData.actionEVs || {})
                                                            .sort(([, a], [, b]) => b - a)
                                                            .map(([action, ev]) => {
                                                                const isOptimal = action === correctAnswer;
                                                                const isSelected = action === selectedAnswer;
                                                                const optText = fq?.options?.find(o => o.id === action)?.text || action;
                                                                const evNum = typeof ev === 'number' ? ev : 0;
                                                                return (
                                                                    <div key={action} style={{
                                                                        display: 'flex', alignItems: 'center', gap: 6, marginBottom: 1,
                                                                        padding: '1px 4px', borderRadius: 3,
                                                                        background: isSelected && !isOptimal ? 'rgba(239,68,68,0.06)' : isOptimal ? 'rgba(34,197,94,0.06)' : 'transparent',
                                                                    }}>
                                                                        <span style={{ width: 10, fontSize: 12, color: isOptimal ? 'var(--sp-accent-green)' : isSelected ? 'var(--sp-accent-red)' : 'var(--sp-fg-dim)' }}>
                                                                            {isOptimal ? '✓': isSelected ? '✕': '·'}
                                                                        </span>
                                                                        <span style={{ flex: 1, fontSize: 12, color: isOptimal ? 'var(--sp-accent-green)' : isSelected ? 'var(--sp-accent-red)' : 'var(--sp-fg-muted)' }}>
                                                                            {optText}
                                                                        </span>
                                                                        <span style={{
                                                                            fontSize: 12, fontWeight: 700, fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                                                            color: evNum >= 0 ? 'var(--sp-accent-green)' : 'var(--sp-accent-red)',
                                                                        }}>
                                                                            {evNum >= 0 ? '+' : ''}{evNum.toFixed(2)}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })
                                                        }
                                                    </div>
                                                )}

                                                {/* Spot metadata */}
                                                {street && (
                                                    <div style={{ color: 'var(--sp-fg-dim)', fontSize: 12, marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                                        <span>{street.charAt(0).toUpperCase() + street.slice(1)}</span>
                                                        <span>Pot: {pot} BB</span>
                                                        {spr && <span>SPR: {spr}</span>}
                                                        {fScenario.stackDepth && <span>Stack: {fScenario.stackDepth}bb</span>}
                                                    </div>
                                                )}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })()}

                    {/* ═══ Phase 251: Structured Explanation Sections ═══ */}
                    {showFeedback && structuredExplanation && (
                        <div style={{ width: '100%', marginTop: 6 }}>
                            {/* Concept tag + Spot difficulty */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', marginBottom: 6 }}>
                                {structuredExplanation.concept && (
                                    <span style={{
                                        fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
                                        background: 'rgba(86, 216, 255, 0.12)',
                                        border: '1px solid rgba(86, 216, 255, 0.25)',
                                        color: '#86daff', letterSpacing: 0.3,
                                    }}>
                                        {structuredExplanation.concept}
                                    </span>
                                )}
                                {structuredExplanation.spotDifficulty && (
                                    <span style={{
                                        fontSize: 12, fontWeight: 700, padding: '2px 6px', borderRadius: 10,
                                        background: structuredExplanation.spotDifficulty.difficulty >= 7 ? 'rgba(239,68,68,0.1)' : structuredExplanation.spotDifficulty.difficulty >= 4 ? 'rgba(86, 216, 255,0.1)' : 'rgba(34,197,94,0.1)',
                                        color: structuredExplanation.spotDifficulty.difficulty >= 7 ? 'var(--sp-accent-red)' : structuredExplanation.spotDifficulty.difficulty >= 4 ? '#86daff' : 'var(--sp-accent-green)',
                                        border: '1px solid ' + (structuredExplanation.spotDifficulty.difficulty >= 7 ? 'rgba(239,68,68,0.2)' : structuredExplanation.spotDifficulty.difficulty >= 4 ? 'rgba(86, 216, 255,0.2)' : 'rgba(34,197,94,0.2)'),
                                    }}>
                                        {structuredExplanation.spotDifficulty.label} ({structuredExplanation.spotDifficulty.difficulty}/10)
                                    </span>
                                )}
                            </div>

                            {/* Key takeaway — guarded by TRAIN-FEEDBACK-SYNC-1 */}
                            {/* TRAIN-FEEDBACK-SNAPSHOT-1: snapshot-based check */}
                            {structuredExplanation.takeaway && explanationMatchesScenario(structuredExplanation.takeaway, fScenario) && (
                                <div style={{
                                    padding: '6px 10px', marginBottom: 6,
                                    background: structuredExplanation.isCorrect ? 'rgba(34, 197, 94, 0.06)' : 'rgba(86, 216, 255, 0.06)',
                                    borderRadius: 8,
                                    border: `1px solid ${structuredExplanation.isCorrect ? 'rgba(34, 197, 94, 0.15)' : 'rgba(86, 216, 255, 0.15)'}`,
                                    fontSize: 12, lineHeight: 1.5,
                                    color: structuredExplanation.isCorrect ? 'var(--sp-accent-green)' : '#86daff',
                                }}>
                                    <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, opacity: 0.8 }}>KEY TAKEAWAY: </span>
                                    {structuredExplanation.takeaway}
                                </div>
                            )}

                            {/* Mistake type classification (wrong answers only) */}
                            {structuredExplanation.mistakeType && (
                                <div style={{
                                    padding: '6px 10px', marginBottom: 6,
                                    background: 'rgba(239, 68, 68, 0.05)',
                                    borderRadius: 8,
                                    border: '1px solid rgba(239, 68, 68, 0.12)',
                                    fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-red)',
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                        <span style={{
                                            fontSize: 12, fontWeight: 800, padding: '1px 5px', borderRadius: 3,
                                            background: structuredExplanation.mistakeType.severity === 'high' ? 'rgba(239,68,68,0.2)' : 'rgba(86, 216, 255,0.15)',
                                            color: structuredExplanation.mistakeType.severity === 'high' ? 'var(--sp-accent-red)' : '#86daff',
                                        }}>
                                            {structuredExplanation.mistakeType.label}
                                        </span>
                                    </div>
                                    <div style={{ color: 'var(--sp-fg-muted)' }}>{structuredExplanation.mistakeType.description}</div>
                                </div>
                            )}

                            {/* Pattern detection (recurring mistakes) */}
                            {structuredExplanation.pattern && structuredExplanation.pattern.isRecurring && (
                                <div style={{
                                    padding: '5px 10px', marginBottom: 6,
                                    background: 'rgba(249, 115, 22, 0.06)',
                                    borderRadius: 8,
                                    border: '1px solid rgba(249, 115, 22, 0.15)',
                                    fontSize: 12, lineHeight: 1.5, color: '#86daff',
                                }}>
                                    <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>PATTERN DETECTED: </span>
                                    {structuredExplanation.pattern.message}
                                </div>
                            )}

                            {/* Actionable fix (wrong answers only) */}
                            {structuredExplanation.fix && (
                                <div style={{
                                    padding: '5px 10px',
                                    background: 'rgba(0, 212, 255, 0.04)',
                                    borderRadius: 8,
                                    border: '1px solid rgba(0, 212, 255, 0.1)',
                                    fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-cyan)',
                                }}>
                                    <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>HOW TO FIX: </span>
                                    {structuredExplanation.fix}
                                </div>
                            )}

                            {/* BUG FIX (TRAIN-FB-IA-1): the post-answer feedback layer was
                                stacking up to 10 narrative cards (PRINCIPLE / POSITION / TEXTURE /
                                SPR / VILLAIN RANGE / STREET PLAN / HAND / EQUITY / RANGE TIP /
                                HAND READING) on top of the KEY TAKEAWAY and SOLVER LINE cards.
                                On a 390px mobile viewport this filled the screen and pushed the
                                NEXT HAND button below the fold. Wrap these auxiliary insight
                                cards in a single <details> accordion so the user sees only the
                                two important cards by default and can opt into the deep coaching
                                insights on demand. */}
                            <details
                                style={{
                                    marginTop: 4,
                                    padding: '4px 8px',
                                    borderRadius: 8,
                                    background: 'rgba(255,255,255,0.02)',
                                    border: '1px solid rgba(255,255,255,0.06)',
                                }}
                            >
                                <summary
                                    style={{
                                        cursor: 'pointer',
                                        fontSize: 12,
                                        fontWeight: 700,
                                        letterSpacing: 0.5,
                                        color: 'var(--sp-fg-muted)',
                                        userSelect: 'none',
                                        listStyle: 'none',
                                        padding: '4px 2px',
                                    }}
                                >
                                    More Coaching Insights
                                </summary>
                            {/* ═══ PHASE 261-280: Deep coaching insights ═══ */}
                            {(() => {
                                try {
                                    if (!getTeachingPrinciple) return null;
                                    const sc = fScenario;
                                    const p = getTeachingPrinciple(sc.street || 'flop', sc.nodeType || '', structuredExplanation?.correctAction || fq?.correctAnswer || '', fq?.handCategory || '', sc.texture || '');
                                    if (!p || !p.principle) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(34,197,94,0.04)', borderRadius: 8, border: '1px solid rgba(34,197,94,0.1)', fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-green)' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: 'var(--sp-accent-green)' }}>PRINCIPLE: </span>{p.principle}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {(() => {
                                try {
                                    if (!getPositionReminder) return null;
                                    const sc = fScenario;
                                    const r = getPositionReminder(sc.heroPosition || sc.position || '', sc.street || 'flop', sc.nodeType || '');
                                    if (!r || !r.tip) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(86, 216, 255,0.04)', borderRadius: 8, border: '1px solid rgba(86, 216, 255,0.1)', fontSize: 12, lineHeight: 1.5, color: '#86daff' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: '#86daff' }}>POSITION: </span>{r.tip}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {(() => {
                                try {
                                    if (!getTextureStrategyGuide) return null;
                                    const sc = fScenario;
                                    if (!sc.texture && !sc.boardTexture) return null;
                                    const g = getTextureStrategyGuide(sc.texture || sc.boardTexture || '', sc.street || 'flop', sc.heroPosition || '', sc.villainPosition || '');
                                    if (!g || !g.strategy) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(86, 216, 255,0.04)', borderRadius: 8, border: '1px solid rgba(86, 216, 255,0.1)', fontSize: 12, lineHeight: 1.5, color: '#86daff' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: '#86daff' }}>TEXTURE: </span>{g.strategy}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {(() => {
                                try {
                                    if (!getSPRStrategyGuide) return null;
                                    const sc = fScenario;
                                    if (!sc.potSize && !sc.stackDepth) return null;
                                    const spr = getSPRStrategyGuide(sc.potSize || sc.estimatedPot || 0, sc.stackDepth || sc.effectiveStack || 100);
                                    if (!spr || !spr.guidance) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(0,212,255,0.03)', borderRadius: 8, border: '1px solid rgba(0,212,255,0.08)', fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-cyan)' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: 'var(--sp-accent-cyan)' }}>SPR: </span>{spr.spr && <span style={{ fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)", marginRight: 4 }}>{spr.spr.toFixed(1)}</span>}{spr.guidance}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {(() => {
                                try {
                                    if (!getVillainRangeNarration) return null;
                                    const sc = fScenario;
                                    const n = getVillainRangeNarration(sc.street || 'flop', sc.nodeType || '', sc.villainActions || sc.actionSequence || []);
                                    if (!n || !n.narration) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(239,68,68,0.04)', borderRadius: 8, border: '1px solid rgba(239,68,68,0.1)', fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-red)' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: 'var(--sp-accent-red)' }}>VILLAIN RANGE: </span>{n.narration}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {(() => {
                                try {
                                    if (!getMultiStreetPlanningGuide) return null;
                                    const sc = fScenario;
                                    const plan = getMultiStreetPlanningGuide(sc.street || 'flop', fq?.handCategory || '', structuredExplanation?.correctAction || fq?.correctAnswer || '', sc.potSize || 0, sc.stackDepth || 100);
                                    if (!plan || !plan.plan) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(59,130,246,0.04)', borderRadius: 8, border: '1px solid rgba(59,130,246,0.1)', fontSize: 12, lineHeight: 1.5, color: '#93c5fd' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: 'var(--sp-accent-blue)' }}>STREET PLAN: </span>{plan.plan}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {/* Phase 271: Hand Strength Badge */}
                            {(() => {
                                try {
                                    if (!classifyHandStrength) return null;
                                    const sc = fScenario;
                                    const hs = classifyHandStrength(fq?.handCategory || '', sc.boardTexture || sc.texture || '', sc.street || 'flop');
                                    if (!hs) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: `${hs.color}08`, borderRadius: 8, border: `1px solid ${hs.color}22`, fontSize: 12, lineHeight: 1.5, color: hs.color }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>HAND: {hs.icon} {hs.label.toUpperCase()} </span>{hs.description}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                            {/* Phase 272: Equity vs Range */}
                            {(() => {
                                try {
                                    if (!estimateEquityVsRange) return null;
                                    const sc = fScenario;
                                    const eq = estimateEquityVsRange(fq?.handCategory || '', sc.street || 'flop', sc.nodeType || '', sc.heroPosition || '', sc.villainPosition || '');
                                    if (!eq) return null;
                                    const eqColor = eq.equity >= 60 ? 'var(--sp-accent-green)' : eq.equity >= 40 ? 'var(--sp-accent-amber)' : 'var(--sp-accent-red)';
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: `${eqColor}06`, borderRadius: 8, border: `1px solid ${eqColor}15`, fontSize: 12, lineHeight: 1.5, color: eqColor }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>EQUITY: </span><span style={{ fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)" }}>{eq.equity}%</span> - {eq.rangeDescription}
                                    </div>);
                                } catch (_) { return null; }
                            })()}

                            {/* Phase 293: Range Construction Tip */}
                            {(() => {
                                try {
                                    if (!getRangeConstructionDrill) return null;
                                    const sc = fScenario;
                                    const drill = getRangeConstructionDrill(sc.heroPosition || 'CO', sc.nodeType?.includes('3bet') ? '3bet' : 'open');
                                    if (!drill) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(86, 216, 255,0.06)', borderRadius: 8, border: '1px solid rgba(86, 216, 255,0.15)', fontSize: 12, lineHeight: 1.5, color: '#86daff' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>RANGE TIP: </span>{drill.tip}
                                    </div>);
                                } catch (_) { return null; }
                            })()}

                            {/* Phase 298: Hand Reading Insight */}
                            {(() => {
                                try {
                                    if (!getHandReadingDrill) return null;
                                    const sc = fScenario;
                                    const drill = getHandReadingDrill(sc.street || 'flop');
                                    if (!drill) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(86, 216, 255,0.06)', borderRadius: 8, border: '1px solid rgba(86, 216, 255,0.15)', fontSize: 12, lineHeight: 1.5, color: '#86daff' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>HAND READING: </span>{drill.keyPrinciple}
                                    </div>);
                                } catch (_) { return null; }
                            })()}

                            {/* Horse Brain GTO & Blocker Analysis */}
                            {(() => {
                                try {
                                    const sc = fScenario;
                                    const rawHole = fq?.heroCards || fq?.cards || sc?.heroCards || sc?.heroHand || null;
                                    const rawBoard = fq?.boardCards || sc?.boardCards || sc?.board || null;
                                    if (!rawHole || !rawBoard) return null;
                                    const insight = explainStrategy({
                                        holeCards: rawHole,
                                        board: rawBoard,
                                        correctAction: structuredExplanation?.correctAction || fq?.correctAnswer || '',
                                        userAction: selectedAnswer || '',
                                        position: (sc.heroPosition === 'BB' || sc.heroPosition === 'SB') ? 'OOP' : 'IP',
                                        heroPosition: sc.heroPosition || sc.position || null,
                                        street: sc.street || 'flop',
                                        spotType: sc.nodeType || sc.spotType || 'cbet',
                                        potSize: sc.potSize || sc.estimatedPot || 6,
                                        effectiveStack: sc.stackDepth || sc.effectiveStack || 100,
                                        solverPolicy: fq?.solverPolicy || null,
                                    });
                                    const hb = insight?.horseBrainAnalysis;
                                    if (!hb) return null;
                                    const parts = [];
                                    if (hb.blockers?.blocksNutFlush) parts.push('Blocks nut flush');
                                    if (hb.blockers?.blocksNutStraight) parts.push('Blocks nut straight');
                                    if (hb.blockers?.blocksTopSet) parts.push('Blocks top set');
                                    if (hb.potGeometry && Number.isFinite(hb.potGeometry.spr)) {
                                        const geoPct = Math.round(hb.potGeometry.geometricSize * 100);
                                        parts.push(`Geo sizing ~${geoPct}% pot (${String(hb.potGeometry.strategy || '').replace(/_/g, ' ')})`);
                                    }
                                    if (parts.length === 0) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(0,212,255,0.05)', borderRadius: 8, border: '1px solid rgba(0,212,255,0.14)', fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-cyan)' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5 }}>HORSE BRAIN GTO: </span>{parts.join(' · ')}
                                    </div>);
                                } catch (_) { return null; }
                            })()}

                            </details>
                            {/* Phase 301: Optimal Line Narration */}
                            {(() => {
                                try {
                                    if (!getOptimalLineNarration || structuredExplanation?.isCorrect === undefined) return null;
                                    // TRAIN-FEEDBACK-SNAPSHOT-1: build narration against the snapshot
                                    const fbQuestion = fq;
                                    const sc = fbQuestion?.scenario || {};
                                    const narr = getOptimalLineNarration(structuredExplanation?.primary || '', gtoFrequencies || {}, sc.street || 'flop', sc.nodeType || '', sc.heroPosition || '', fbQuestion?.handCategory || '');
                                    if (!narr) return null;
                                    // BUG FIX (TRAIN-FEEDBACK-SYNC-1): suppress solver-line narration when it
                                    // references a different board or hand than the active scenario.
                                    if (!explanationMatchesScenario(narr.narration, sc)) return null;
                                    return (<div style={{ padding: '5px 10px', marginTop: 4, background: 'rgba(34,197,94,0.06)', borderRadius: 8, border: '1px solid rgba(34,197,94,0.15)', fontSize: 12, lineHeight: 1.5, color: 'var(--sp-accent-green)' }}>
                                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: 0.5, color: 'var(--sp-accent-green)' }}>SOLVER LINE: </span>{narr.narration}
                                    </div>);
                                } catch (_) { return null; }
                            })()}
                        </div>
                    )}

                    {/* Range Grid (when raw frequencies available) */}
                    {fq?.rawFrequencies && (
                        <div style={{ width: '100%' }}>
                            <div style={{
                                fontSize: 12, color: 'var(--sp-fg-muted)', padding: '3px 8px',
                                background: 'rgba(255,255,255,0.03)', borderRadius: 6,
                                textAlign: 'center',
                            }}>
                                <span style={{ fontWeight: 'bold', color: 'var(--sp-fg-dim)' }}>GTO: </span>
                                {options.slice(0, 9).map(o => {
                                    const f = computedFrequencies[o.id] || 0;
                                    if (f <= 0) return null;
                                    return (
                                        <span key={o.id} style={{ marginRight: 6 }}>
                                            {o.text}: <span style={{ color: 'var(--sp-fg)', fontWeight: 'bold' }}>{f}%</span>
                                        </span>
                                    );
                                })}
                            </div>
                            {fq?.rawFrequencies && (() => {
                                // GTOW parity #35: this transpose used to be
                                // open-coded here (and wrongly in two other
                                // places). buildRangeGridData is the single
                                // owner and also normalizes 0-1 vs 0-100 scale.
                                const actions = rangeGridActions(fq.rawFrequencies);
                                const gridData = buildRangeGridData(fq.rawFrequencies);
                                const actionPresentation = buildRangeActionPresentation(
                                    fq?.solverPolicy,
                                    fq.rawFrequencies,
                                );
                                if (!gridData || !actionPresentation) return null;
                                const heroHand = handNotationFromCards(fq?.heroCards || fq?.cards);
                                return (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        transition={{ duration: 0.3, delay: 0.3 }}
                                        style={{ marginTop: 6 }}
                                    >
                                        <div style={{
                                            fontSize: 12, fontWeight: 700, color: 'var(--sp-fg-dim)',
                                            letterSpacing: 1.2, textTransform: 'uppercase',
                                            marginBottom: 4, textAlign: 'center',
                                        }}>
                                            Range Matrix {heroHand && <span style={{ color: 'var(--sp-accent-cyan)' }}>• {heroHand}</span>}
                                        </div>
                                        <RangeGrid
                                            gridData={gridData}
                                            actions={actions}
                                            cellSize={20}
                                            heroHand={heroHand}
                                            compact={true}
                                            actionPresentation={actionPresentation}
                                        />
                                    </motion.div>
                                );
                            })()}
                        </div>
                    )}

                    </>)}
                    </div>{/* end collapsible feedback body */}

                    {/* ═══ HAND SUMMARY — Shown when multi-street hand completes ═══ */}
                    {handSummary && !isMultiStreetActive && (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.4 }}
                            style={{
                                marginTop: 6, marginBottom: 6,
                                padding: '8px 12px', borderRadius: 10,
                                background: 'linear-gradient(135deg, rgba(86, 216, 255, 0.08) 0%, rgba(59, 130, 246, 0.08) 100%)',
                                border: '1px solid rgba(86, 216, 255, 0.2)',
                            }}
                        >
                            {/* BUG FIX (TRAIN-FB-COPY-1): "Hand Complete — 1 STREET PLAYED" reads
                                awkwardly. Map streetsPlayed to a natural-language summary. */}
                            <div style={{
                                fontSize: 12, fontWeight: 700, letterSpacing: 1.2,
                                textTransform: 'uppercase', color: '#86daff', marginBottom: 6,
                            }}>
                                {(() => {
                                    const n = handSummary.streetsPlayed || 1;
                                    const labels = { 1: 'Played to flop', 2: 'Played to turn', 3: 'Played to river', 4: 'Hand to showdown' };
                                    return labels[n] || `Hand summary · ${n} streets played`;
                                })()}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {(handSummary.evHistory || []).map((ev, idx) => {
                                    const cls = ev.classification;
                                    const clsColors = {
                                        best: 'var(--sp-accent-green)', correct: 'var(--sp-accent-cyan)', inaccuracy: 'var(--sp-accent-amber)',
                                        wrong: 'var(--sp-accent-red)', blunder: 'var(--sp-accent-red)',
                                    };
                                    const color = clsColors[cls] || 'var(--sp-fg-muted)';
                                    return (
                                        <div key={idx} style={{
                                            display: 'flex', alignItems: 'center', gap: 4,
                                            padding: '3px 8px', borderRadius: 6,
                                            background: `${color}11`, border: `1px solid ${color}33`,
                                        }}>
                                            <span style={{ fontSize: 12, fontWeight: 700, color, textTransform: 'uppercase' }}>
                                                {ev.street}
                                            </span>
                                            <span style={{ fontSize: 12, color: 'var(--sp-fg-muted)' }}>•</span>
                                            <span style={{ fontSize: 12, fontWeight: 600, color }}>
                                                {cls?.charAt(0).toUpperCase() + cls?.slice(1)}
                                            </span>
                                            {ev.evLoss > 0 && (
                                                <span style={{ fontSize: 12, color: 'var(--sp-accent-red)' }}>
                                                    -{ev.evLoss.toFixed(1)}bb
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            {handSummary.totalEVLoss > 0 && (
                                <div style={{
                                    marginTop: 4, fontSize: 12, color: 'var(--sp-fg-muted)', textAlign: 'right',
                                }}>
                                    Total EV Loss: <span style={{ color: 'var(--sp-accent-red)', fontWeight: 700 }}>
                                        -{handSummary.totalEVLoss.toFixed(1)}bb
                                    </span>
                                </div>
                            )}
                        </motion.div>
                    )}

                    {/* BUG FIX (TRAIN-NEXT-HAND-STICKY-1): When the feedback panel is
                        long (10+ aux insight cards even after the TRAIN-FB-IA-1
                        accordion collapse), the primary 'Next Hand →' CTA used
                        to fall below the fold on mobile, forcing users to
                        scroll back down after reading each answer. Wrapped the
                        button row in position:sticky bottom anchor with
                        env(safe-area-inset-bottom) awareness and a subtle
                        gradient fade so the button stays visible as soon as
                        feedback exceeds the viewport. Desktop behaviour is
                        unchanged because position:sticky has no effect until
                        scrolling past the natural inline position. */}
                    {/* Next Hand / Continue Hand buttons — GTOW-style prominent green */}
                    <div
                        className="sp-training-next-bar"
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 8,
                            alignItems: 'center',
                            marginTop: 6,
                            justifyContent: 'center',
                            position: 'sticky',
                            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
                            paddingTop: 8,
                            paddingBottom: 4,
                            zIndex: 50,
                            background: 'linear-gradient(180deg, rgba(10,14,28,0) 0%, rgba(10,14,28,0.85) 32%, rgba(10,14,28,0.95) 100%)',
                            backdropFilter: 'blur(2px)',
                            WebkitBackdropFilter: 'blur(2px)',
                        }}
                    >
                        {onNextHand ? (
                            <>
                                <motion.button
                                    className="sp-training-next-button sd-button sd-primary"
                                    data-training-next-decision
                                    data-next-hand-prefetched={String(nextHandPrefetched)}
                                    onClick={onNextHand}
                                    initial={{ opacity: 0, y: 5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: 0.3 }}
                                    whileHover={{ scale: 1.04, boxShadow: isMultiStreetActive ? '0 0 16px rgba(251,146,60,0.3)' : '0 0 16px rgba(34,197,94,0.3)' }}
                                    whileTap={{ scale: 0.96 }}
                                    style={{
                                        position: 'relative', overflow: 'hidden',
                                        padding: '14px 34px', borderRadius: 0,
                                        border: isMultiStreetActive
                                            ? '1.5px solid rgba(251, 146, 60, 0.6)'
                                            : '1.5px solid rgba(34, 197, 94, 0.5)',
                                        background: isMultiStreetActive
                                            ? 'linear-gradient(180deg, rgba(251, 146, 60, 0.25) 0%, rgba(251, 146, 60, 0.08) 100%)'
                                            : 'linear-gradient(180deg, rgba(34, 197, 94, 0.2) 0%, rgba(34, 197, 94, 0.06) 100%)',
                                        color: 'var(--sd-text)',
                                        fontSize: 15, fontWeight: 800, cursor: 'pointer',
                                        letterSpacing: 0.8, fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                        boxShadow: isMultiStreetActive
                                            ? '0 0 10px rgba(251,146,60,0.15)'
                                            : '0 0 10px rgba(34,197,94,0.12)',
                                    }}
                                >
                                    {isMultiStreetActive ? 'Continue Hand' : questionNumber >= totalQuestions ? 'See Results' : 'Next Question'}
                                </motion.button>
                                {!isMultiStreetActive && lastQuestionRef.current && (
                                    <motion.button
                                        type="button"
                                        data-replay-current-hand="true"
                                        onClick={() => {
                                            answerSubmittedRef.current = false;
                                            setRetryActive(true);
                                            setSelectedAnswer(null);
                                            setFeedbackCollapsed(false);
                                            if (onNextHand) onNextHand({ retry: true, retryQuestion: lastQuestionRef.current || question });
                                        }}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: 0.5 }}
                                        whileTap={{ scale: 0.95 }}
                                        style={{
                                            padding: '8px 16px', borderRadius: 8,
                                            border: '1px solid rgba(134, 218, 255, 0.35)',
                                            background: 'rgba(134, 218, 255, 0.08)',
                                            color: '#86daff', fontSize: 12, fontWeight: 700,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Practice Again
                                    </motion.button>
                                )}
                                {!isMultiStreetActive && lastQuestionRef.current && (
                                    <div
                                        data-replay-vs-archetype-strip="true"
                                        data-active-replay-archetype={villainNodeLockProfile}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            flexWrap: 'wrap',
                                            gap: 6,
                                            padding: '4px 8px',
                                            borderRadius: 8,
                                            background: 'rgba(13, 32, 54, 0.72)',
                                            border: '1px solid rgba(134, 218, 255, 0.28)',
                                        }}
                                    >
                                        <span style={{ fontSize: 12, fontWeight: 800, color: '#bdd0e2' }}>
                                            Replay Vs:
                                        </span>
                                        {Object.values(VILLAIN_NODELOCK_PROFILES).map((prof) => {
                                            const isProfActive = villainNodeLockProfile === prof.key;
                                            return (
                                                <button
                                                    key={prof.key}
                                                    type="button"
                                                    data-replay-vs-archetype={prof.key}
                                                    aria-pressed={isProfActive}
                                                    onClick={() => {
                                                        handleSelectVillainProfile(prof.key);
                                                        answerSubmittedRef.current = false;
                                                        setRetryActive(true);
                                                        setSelectedAnswer(null);
                                                        setFeedbackCollapsed(false);
                                                        if (onNextHand) {
                                                            onNextHand({
                                                                retry: true,
                                                                retryQuestion: lastQuestionRef.current || question,
                                                                archetype: prof.key,
                                                            });
                                                        }
                                                    }}
                                                    style={{
                                                        padding: '4px 8px',
                                                        borderRadius: 6,
                                                        fontSize: 12,
                                                        fontWeight: 800,
                                                        cursor: 'pointer',
                                                        border: isProfActive ? '1px solid #56d8ff' : '1px solid rgba(255,255,255,0.14)',
                                                        background: isProfActive ? 'rgba(8, 124, 250, 0.28)' : 'rgba(255,255,255,0.04)',
                                                        color: isProfActive ? '#86daff' : '#cbd5e1',
                                                    }}
                                                >
                                                    {prof.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                                {/* PHASE 6: Bookmark Button */}
                                <motion.button
                                    type="button"
                                    aria-pressed={isCurrentBookmarked}
                                    onClick={toggleBookmark}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ delay: 0.6 }}
                                    whileTap={{ scale: 0.95 }}
                                    style={{
                                        padding: '8px 16px', borderRadius: 8,
                                        border: isCurrentBookmarked ? '1px solid rgba(86, 216, 255, 0.4)' : '1px solid rgba(255,255,255,0.1)',
                                        background: isCurrentBookmarked ? 'rgba(86, 216, 255, 0.1)' : 'rgba(255,255,255,0.03)',
                                        color: isCurrentBookmarked ? '#86daff' : 'var(--sp-fg-muted)',
                                        fontSize: 12, fontWeight: 600,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {isCurrentBookmarked ? '★ Saved' : '☆ Save'}
                                </motion.button>
                                <TrainingQuestionReport
                                    gameId={gameId}
                                    question={getFeedbackQuestion()}
                                />
                                <button
                                    type="button"
                                    data-share-training-spot="true"
                                    data-share-spot-href={shareSpotHref}
                                    onClick={handleShareTrainingSpot}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(56, 189, 248, 0.48)',
                                        background: 'rgba(56, 189, 248, 0.14)',
                                        color: '#7dd3fc',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {shareCopiedToast ? 'Spot Link Copied!' : 'Share This Spot'}
                                </button>
                                <button
                                    type="button"
                                    data-challenge-spot-duel="true"
                                    data-duel-challenge-href={duelChallengeHref}
                                    onClick={handleChallengeSpotDuel}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(134, 218, 255, 0.55)',
                                        background: 'rgba(8, 124, 250, 0.18)',
                                        color: '#86daff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {duelChallengeCopied ? 'Async Duel Link Copied!' : 'Challenge Friend On This Spot'}
                                </button>
                                <button
                                    type="button"
                                    data-export-hand-history-btn="true"
                                    aria-expanded={exportedHandHistoryOpen}
                                    onClick={handleExportHandHistory}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(52, 211, 153, 0.52)',
                                        background: 'rgba(16, 185, 129, 0.15)',
                                        color: '#6ee7b7',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {exportedHandHistoryOpen ? 'Hand History Exported' : 'Export Hand History'}
                                </button>
                                {exportedHandHistoryOpen && (
                                    <pre
                                        data-exported-hand-history-preview="true"
                                        style={{
                                            width: '100%',
                                            margin: '4px 0 0',
                                            padding: '8px 12px',
                                            borderRadius: 8,
                                            background: 'rgba(2, 6, 23, 0.92)',
                                            border: '1px solid rgba(52, 211, 153, 0.45)',
                                            color: '#a7f3d0',
                                            fontSize: 12,
                                            fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                            whiteSpace: 'pre-wrap',
                                            textAlign: 'left',
                                        }}
                                    >
                                        {exportedHandHistoryText}
                                    </pre>
                                )}
                                <button
                                    type="button"
                                    data-drill-similar-spot-cta="true"
                                    data-similar-spot-href={drillSimilarSpotHref}
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            window.location.assign(drillSimilarSpotHref);
                                        }
                                    }}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 7,
                                        border: '1px solid #56d8ff',
                                        background: 'linear-gradient(180deg, #087cfa 0%, #0044ac 58%, #002b68 100%)',
                                        color: '#f4fbff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Drill Similar Spot (10 Hands) →
                                </button>
                                <button
                                    type="button"
                                    data-drill-session-mistakes-cta="true"
                                    data-mistake-target-variant={sessionMistakeTarget.variant}
                                    data-mistake-target-street={sessionMistakeTarget.street}
                                    data-mistake-target-position={sessionMistakeTarget.position}
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            window.location.assign(sessionMistakeTarget.href);
                                        }
                                    }}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(134, 218, 255, 0.48)',
                                        background: 'rgba(134, 218, 255, 0.14)',
                                        color: '#86daff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {`Fix My Mistakes From This Session (${sessionMistakeTarget.variant.toUpperCase()} · ${sessionMistakeTarget.street.toUpperCase()} · ${sessionMistakeTarget.position})`}
                                </button>
                            </>
                        ) : (
                            /* PHASE 5: Post-Session Summary Dashboard */
                            <motion.div
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                                style={{
                                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                                    gap: 12, padding: '12px 20px',
                                    background: 'rgba(0,0,0,0.3)', borderRadius: 12,
                                    border: '1px solid rgba(255,255,255,0.08)',
                                    width: '100%', maxWidth: 360,
                                }}
                            >
                                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--sp-accent-cyan)', letterSpacing: 1 }}>SESSION COMPLETE</div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
                                    {[
                                        { label: 'Hands', value: questionNumber || 0, color: 'var(--sp-fg)' },
                                        { label: 'Accuracy', value: `${questionNumber > 0 ? Math.round(((questionNumber - sessionMistakes) / questionNumber) * 100) : 0}%`, color: 'var(--sp-accent-green)' },
                                        {
                                            label: 'Measured EV Loss',
                                            value: measuredEVDecisions > 0 && Number.isFinite(totalSessionEVLoss)
                                                ? `-${totalSessionEVLoss.toFixed(1)}`
                                                : '-',
                                            color: measuredEVDecisions < 1
                                                ? 'var(--sp-fg-muted)'
                                                : totalSessionEVLoss > 3
                                                ? 'var(--sp-accent-red)'
                                                : 'var(--sp-accent-amber)',
                                        },
                                        { label: 'Streak', value: streak, color: '#86daff' },
                                    ].map((stat, i) => (
                                        <div key={i} style={{
                                            textAlign: 'center', padding: '8px 0',
                                            background: 'rgba(255,255,255,0.03)', borderRadius: 8,
                                        }}>
                                            <div style={{ fontSize: 18, fontWeight: 800, color: stat.color }}>{stat.value}</div>
                                            <div style={{ fontSize: 12, color: 'var(--sp-fg-dim)', fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase' }}>{stat.label}</div>
                                        </div>
                                    ))}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--sp-fg-faint)', fontWeight: 600 }}>
                                    {computedDifficulty.label} Difficulty • Session Complete
                                </div>
                                {/* PHASE 6: Review Mistakes Button */}
                                {sessionMistakesListRef.current.length > 0 && (
                                    <motion.button
                                        onClick={() => { setShowMistakeReview(true); setMistakeReviewIndex(0); }}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        transition={{ delay: 0.3 }}
                                        whileTap={{ scale: 0.96 }}
                                        style={{
                                            padding: '8px 20px', borderRadius: 8,
                                            border: '1px solid rgba(239, 68, 68, 0.4)',
                                            background: 'rgba(239, 68, 68, 0.1)',
                                            color: 'var(--sp-accent-red)', fontSize: 12, fontWeight: 700,
                                            cursor: 'pointer', letterSpacing: 0.5, marginTop: 4,
                                        }}
                                    >
                                        Review {sessionMistakesListRef.current.length} Mistake{sessionMistakesListRef.current.length > 1 ? 's' : ''}
                                    </motion.button>
                                )}
                                <button
                                    type="button"
                                    data-share-training-spot="true"
                                    data-share-spot-href={shareSpotHref}
                                    onClick={handleShareTrainingSpot}
                                    style={{
                                        width: '100%',
                                        padding: '9px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(56, 189, 248, 0.52)',
                                        background: 'rgba(56, 189, 248, 0.15)',
                                        color: '#7dd3fc',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {shareCopiedToast ? 'Spot Link Copied!' : 'Share This Spot'}
                                </button>
                                <button
                                    type="button"
                                    data-challenge-spot-duel="true"
                                    data-duel-challenge-href={duelChallengeHref}
                                    onClick={handleChallengeSpotDuel}
                                    style={{
                                        width: '100%',
                                        padding: '9px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(134, 218, 255, 0.55)',
                                        background: 'rgba(8, 124, 250, 0.18)',
                                        color: '#86daff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {duelChallengeCopied ? 'Async Duel Link Copied!' : 'Challenge Friend On This Spot'}
                                </button>
                                <button
                                    type="button"
                                    data-export-hand-history-btn="true"
                                    aria-expanded={exportedHandHistoryOpen}
                                    onClick={handleExportHandHistory}
                                    style={{
                                        width: '100%',
                                        padding: '9px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(52, 211, 153, 0.52)',
                                        background: 'rgba(16, 185, 129, 0.15)',
                                        color: '#6ee7b7',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {exportedHandHistoryOpen ? 'Hand History Exported' : 'Export Hand History'}
                                </button>
                                <button
                                    type="button"
                                    data-drill-similar-spot-cta="true"
                                    data-similar-spot-href={drillSimilarSpotHref}
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            window.location.assign(drillSimilarSpotHref);
                                        }
                                    }}
                                    style={{
                                        padding: '8px 14px',
                                        borderRadius: 7,
                                        border: '1px solid #56d8ff',
                                        background: 'linear-gradient(180deg, #087cfa 0%, #0044ac 58%, #002b68 100%)',
                                        color: '#f4fbff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Drill Similar Spot (10 Hands) →
                                </button>
                                <button
                                    type="button"
                                    data-drill-session-mistakes-cta="true"
                                    data-mistake-target-variant={sessionMistakeTarget.variant}
                                    data-mistake-target-street={sessionMistakeTarget.street}
                                    data-mistake-target-position={sessionMistakeTarget.position}
                                    onClick={() => {
                                        if (typeof window !== 'undefined') {
                                            window.location.assign(sessionMistakeTarget.href);
                                        }
                                    }}
                                    style={{
                                        width: '100%',
                                        padding: '9px 14px',
                                        borderRadius: 8,
                                        border: '1px solid rgba(134, 218, 255, 0.52)',
                                        background: 'rgba(134, 218, 255, 0.15)',
                                        color: '#86daff',
                                        fontSize: 12,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {`Fix My Mistakes From This Session (${sessionMistakeTarget.variant.toUpperCase()} · ${sessionMistakeTarget.street.toUpperCase()} · ${sessionMistakeTarget.position})`}
                                </button>
                            </motion.div>
                        )}
                    </div>
                </motion.div>
            )
            }

            {/* PHASE 6: Mistake Review overlay — wired to the Review N Mistakes button */}
            {showMistakeReview && (() => {
                const mistakes = sessionMistakesListRef.current || [];
                if (mistakes.length === 0) return null;
                const idx = Math.min(mistakeReviewIndex, mistakes.length - 1);
                const mk = mistakes[idx];
                const navBtnStyle = {
                    padding: '8px 16px', borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.15)',
                    background: 'rgba(255,255,255,0.05)',
                    color: 'var(--sp-fg)', fontSize: 12, fontWeight: 700,
                    cursor: 'pointer', letterSpacing: 0.5,
                };
                return (
                    <div style={{
                        position: 'absolute', inset: 0, zIndex: 500,
                        background: 'rgba(5,10,20,0.95)',
                        display: 'flex', flexDirection: 'column',
                        alignItems: 'center', justifyContent: 'center',
                        gap: 12, padding: 20,
                    }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--sp-accent-red)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                            Mistake {idx + 1} / {mistakes.length}
                        </div>
                        <div style={{
                            width: '100%', maxWidth: 360, padding: '12px 16px',
                            background: 'rgba(255,255,255,0.04)', borderRadius: 10,
                            border: '1px solid rgba(255,255,255,0.1)',
                            display: 'flex', flexDirection: 'column', gap: 6,
                        }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--sp-fg)' }}>
                                Hand: {(mk.heroCards || []).join(' ') || '?'}{mk.heroPosition ? ` (${mk.heroPosition})` : ''}
                            </div>
                            {Array.isArray(mk.boardCards) && mk.boardCards.length > 0 && (
                                <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)' }}>Board: {mk.boardCards.join(' ')}</div>
                            )}
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--sp-accent-red)' }}>You: {mk.selectedAnswer ?? '-'}</div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--sp-accent-green)' }}>Correct: {mk.correctAnswer ?? '-'}</div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                {mk.classification || 'mistake'}
                                {mk.evLossMeasured === true && Number.isFinite(mk.evLoss)
                                    ? ` · ${mk.evLoss > 0 ? '-' : ''}${mk.evLoss.toFixed(2)} BB`
                                    : ' · EV Unmeasured'}
                            </div>
                            {mk.explanation && (
                                <div style={{ fontSize: 12, color: 'var(--sp-fg-muted)', lineHeight: 1.5 }}>{mk.explanation}</div>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button
                                onClick={() => setMistakeReviewIndex(i => Math.max(0, i - 1))}
                                disabled={idx === 0}
                                style={{ ...navBtnStyle, opacity: idx === 0 ? 0.4 : 1 }}
                            >
                                Prev
                            </button>
                            <button
                                onClick={() => setMistakeReviewIndex(i => Math.min(mistakes.length - 1, i + 1))}
                                disabled={idx >= mistakes.length - 1}
                                style={{ ...navBtnStyle, opacity: idx >= mistakes.length - 1 ? 0.4 : 1 }}
                            >
                                Next
                            </button>
                            <button
                                onClick={() => setShowMistakeReview(false)}
                                style={{
                                    ...navBtnStyle,
                                    border: '1px solid rgba(239,68,68,0.4)',
                                    background: 'rgba(239,68,68,0.1)',
                                    color: 'var(--sp-accent-red)',
                                }}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                );
            })()}
        </div >
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════════════════

const styles = {
    container: {
        position: 'relative',
        width: '100%',
        height: 'calc(100dvh - var(--sp-header-height, 56px))',
        display: 'flex',
        flexDirection: 'column',
        background: 'linear-gradient(135deg,#122732 0%,#071019 47%,#102833 100%)',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        overflow: 'hidden',
    },

    // ── TOP BAR — Back pill | centred cyan title | session pills + avatar
    topBar: {
        position: 'relative',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '8px 12px',
        background: 'linear-gradient(180deg, #141419 0%, #0d0d11 100%)',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        flexShrink: 0,
        minHeight: 46,
        zIndex: 6,
    },

    // #48: 12px of side padding on a 375px bar is 24px the content cannot use.
    topBarNarrow: {
        padding: '8px 8px',
        gap: 6,
    },

    topBarLeft: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        zIndex: 1,
        flexShrink: 0,
    },

    topBarRight: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        zIndex: 1,
    },

    // #48: the cluster used to be unshrinkable, so it grew straight off the
    // right edge instead of competing with the title for the space available.
    topBarRightNarrow: {
        gap: 5,
        flexShrink: 1,
        minWidth: 0,
    },

    // The exit. Replaces the floating "Quit" chip that used to sit over the felt.
    backPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 12px',
        borderRadius: 999,
        background: 'linear-gradient(180deg, rgba(28,32,46,0.95) 0%, rgba(15,18,28,0.95) 100%)',
        border: '1px solid rgba(120,150,200,0.35)',
        color: '#dbe7f5',
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: 0.2,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },

    // #48: icon-only on a phone. Same tap target, same aria-label, 101px back.
    backPillNarrow: {
        padding: '6px 11px',
        gap: 0,
    },

    backPillArrow: {
        color: 'var(--sp-accent-cyan)',
        fontSize: 13,
        lineHeight: 1,
    },

    // Centred on the bar itself, so it cannot drift with the side clusters.
    // pointerEvents off so it never eats a click meant for a pill behind it.
    topBarTitle: {
        position: 'absolute',
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
        fontSize: 'clamp(12px, 3.2vw, 15px)',
        fontWeight: 800,
        color: 'var(--sp-accent-cyan)',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        textTransform: 'uppercase',
        letterSpacing: 2.2,
        textShadow: '0 0 12px rgba(0,212,255,0.35)',
        whiteSpace: 'nowrap',
        maxWidth: '46%',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        pointerEvents: 'none',
        zIndex: 0,
    },

    // #48: on a phone the title stops being a free-floating centred layer and
    // becomes the flex child that absorbs whatever width the two clusters leave.
    // It ellipsizes rather than overlapping, which is the only behaviour that
    // cannot collide no matter what the side clusters do.
    topBarTitleNarrow: {
        position: 'static',
        transform: 'none',
        flex: '1 1 auto',
        minWidth: 0,
        maxWidth: 'none',
        textAlign: 'center',
        fontSize: 12,
        letterSpacing: 1,
    },

    // Ice-Blue pill (template: XP) and cyan pill (template: diamonds).
    xpPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '4px 10px',
        borderRadius: 999,
        background: 'rgba(134,218,255,0.10)',
        border: '1px solid rgba(134,218,255,0.55)',
        boxShadow: '0 0 10px rgba(134,218,255,0.15)',
        lineHeight: 1,
    },

    xpPillIcon: {
        color: '#86daff',
        fontSize: 12,
        lineHeight: 1,
    },

    gemPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '4px 10px',
        borderRadius: 999,
        background: 'rgba(0,212,255,0.08)',
        border: '1px solid rgba(0,212,255,0.45)',
        boxShadow: '0 0 10px rgba(0,212,255,0.12)',
        lineHeight: 1,
    },

    gemPillIcon: {
        color: 'var(--sp-accent-cyan)',
        fontSize: 12,
        lineHeight: 1,
    },

    xpPillValue: {
        fontSize: 12,
        fontWeight: 800,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        lineHeight: 1,
    },

    pillCaption: {
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: 0.9,
        color: 'var(--sp-fg-dim)',
        textTransform: 'uppercase',
        lineHeight: 1,
    },

    topBarAvatar: {
        width: 30,
        height: 30,
        borderRadius: '50%',
        overflow: 'hidden',
        flexShrink: 0,
        border: '1.5px solid rgba(0,212,255,0.55)',
        boxShadow: '0 0 10px rgba(0,212,255,0.20)',
        background: '#12121a',
    },

    // ── THE QUESTION PANEL — full width, above the table.
    questionPanel: {
        flexShrink: 0,
        margin: '3px 10px 2px',
        padding: '5px 12px',
        borderRadius: 10,
        background: 'linear-gradient(180deg, rgba(10,20,34,0.96) 0%, rgba(4,10,18,0.98) 100%)',
        border: '1px solid rgba(134,218,255,0.45)',
        boxShadow: [
            '0 0 14px rgba(0,212,255,0.18)',
            'inset 0 1px 0 rgba(255,255,255,0.08)',
        ].join(', '),
        textAlign: 'center',
    },

    questionPanelText: {
        fontSize: 'clamp(13px, 3.8vw, 17px)',
        fontWeight: 800,
        lineHeight: 1.28,
        color: '#ffffff',
        letterSpacing: 0.1,
        textShadow: '0 1px 6px rgba(0,0,0,0.85)',
    },

    questionPanelContext: {
        marginTop: 2,
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 1.3,
        textTransform: 'uppercase',
        color: 'rgba(0,212,255,0.80)',
    },

    gameTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        color: 'var(--sp-fg)',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        textTransform: 'uppercase',
        letterSpacing: 1.5,
    },

    contextString: {
        fontSize: 12,
        color: 'var(--sp-fg-muted)',
        fontWeight: '500',
    },

    scoreBadge: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: 6,
        border: '1.5px solid #22c55e',
        background: 'rgba(34, 197, 94, 0.08)',
    },

    scoreValue: {
        fontSize: 16,
        fontWeight: 800,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        lineHeight: 1,
    },

    scoreLabel: {
        fontSize: 12,
        color: 'var(--sp-fg-muted)',
        textTransform: 'uppercase',
        letterSpacing: 1,
        fontWeight: '700',
    },

    questionCounter: {
        color: 'rgba(255,255,255,0.6)',
        fontSize: 12,
        fontWeight: 'bold',
    },

    // ── QUESTION BAR
    questionBar: {
        padding: '10px 16px',
        background: 'rgba(0,0,0,0.3)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        flexShrink: 0,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
    },

    inlineCard: {
        width: 24,
        height: 34,
        borderRadius: 3,
        verticalAlign: 'middle',
        marginLeft: 3,
        marginRight: 2,
        boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
    },

    streakBadge: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        background: 'linear-gradient(135deg, rgba(251, 146, 60, 0.25), rgba(251, 146, 60, 0.1))',
        padding: '4px 10px',
        borderRadius: 12,
        border: '1px solid rgba(251, 146, 60, 0.4)',
        flexShrink: 0,
    },

    streakText: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#86daff',
    },

    // ── TABLE AREA — Phase 17e: Fill ALL available space, overflow hidden
    tableArea: {
        // 2026-07-26 (roadmap #19/#30): this was `overflow: hidden` on a flex:1
        // box whose child is flexShrink:0 with a 1/1.45 aspect ratio. The moment
        // the inline feedback panel (up to 48vh) opened, the table was CLIPPED
        // instead of scaled -- the felt got cut off mid-height and hero's avatar
        // ended up floating in the middle of the visible area. Letting the table
        // scale keeps every seat, the button and the chips proportional, because
        // they are all positioned in percentages.
        flex: 1,
        minHeight: 0,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
        padding: 0,
    },

    // ── THE TABLE — a rounded-oval felt INSET into a deep near-black rail.
    //    `basicTable` is the RAIL (the dark patterned surround); `feltSurface`
    //    is the recessed green felt drawn inside it. Two layers, because the
    //    felt has to read as sunk into the furniture rather than painted on it.
    //    NO overflow hidden so seats stay visible (see tableArea).
    basicTable: {
        position: 'relative',
        boxSizing: 'border-box',
        width: '88%',
        maxWidth: 605,
        aspectRatio: '605 / 1000',
        borderRadius: 0,
        background: 'transparent url("/hub/club-arena/assets/skin_carbon_ion-CEYiGucA-v6.png") center / 100% 100% no-repeat',
        // OUTER GOLD RING of the racetrack rail. The rail reads as two
        // concentric BRIGHT gold hoops with a black channel between them: this
        // border is hoop one, `feltSurface`'s ring is hoop two. Both hoops carry
        // their own soft outer bloom -- in the template they glow, they are not
        // just drawn.
        border: 0,
        boxShadow: 'none',
        filter: 'drop-shadow(0 18px 26px rgba(0,0,0,0.72))',
        margin: '0 auto',
        // Shrink with the container rather than overflow it (see tableArea).
        flexShrink: 0,
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
    },

    // The recessed felt. `inset` is applied inline from ui() so the rail keeps
    // its proportion when the table shrinks.
    feltSurface: {
        position: 'absolute',
        borderRadius: 0,
        background: 'transparent',
        boxShadow: 'none',
        pointerEvents: 'none',
        zIndex: 0,
    },

    seatsContainer: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '100%',
        height: '100%',
        zIndex: 2,
        pointerEvents: 'none',
    },

    seat: {
        position: 'absolute',
        // NOTE: Do NOT use CSS transform here — framer-motion's scale animation overrides it.
        // Instead, use framer-motion's x/y style props on the <motion.div> to compose with scale.
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0,
        pointerEvents: 'auto',
        textAlign: 'center',
    },

    // GTO Wizard-style position circle indicator (no avatar images)
    avatar: {
        width: 44,
        height: 44,
        borderRadius: '50%',
        background: '#2a2a32',
        border: '2px solid #4a4a55',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 12,
        fontWeight: 800,
        color: 'var(--sp-fg-muted)',
        letterSpacing: 0.5,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },

    questionPrompt: {
        position: 'sticky',
        top: 0,
        zIndex: 60,
        width: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'baseline',
        gap: 10,
        padding: '10px 16px',
        // Depth: a lit rail across the top of the HUD, not a floating card.
        background: 'linear-gradient(180deg, rgba(10,16,30,0.98) 0%, rgba(8,12,24,0.94) 100%)',
        borderBottom: '1px solid rgba(0,212,255,0.28)',
        boxShadow: '0 6px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.05)',
        color: '#e8f4f8',
        fontSize: 14,
        lineHeight: 1.4,
        fontWeight: 600,
        flexShrink: 0,
    },
    questionPromptLabel: {
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 1.4,
        color: '#00d4ff',
        textTransform: 'uppercase',
        textShadow: '0 0 10px rgba(0,212,255,0.5)',
    },
    questionPromptText: {
        flex: 1,
        minWidth: 0,
    },

    // The question and the scenario are ONE unit, and they belong to the table
    // -- they describe the felt directly beneath them. The page header above
    // carries identity and progress (game name, score, hand number); it is not
    // where you read what you are being asked.
    spotBlock: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
        width: '100%',
        textTransform: 'none',
        letterSpacing: 'normal',
    },
    spotQuestion: {
        fontSize: 15,
        fontWeight: 700,
        lineHeight: 1.35,
        color: '#eaf6fb',
        textTransform: 'none',
        letterSpacing: 0.1,
        textShadow: '0 1px 6px rgba(0,0,0,0.7)',
    },
    spotContext: {
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 1.3,
        textTransform: 'uppercase',
        color: 'rgba(0,212,255,0.85)',
    },

    // Session modes, folded into the HUD cluster.
    modeGroup: {
        display: 'inline-flex',
        border: '1px solid rgba(255,255,255,0.10)',
        borderRadius: 7,
        overflow: 'hidden',
        background: 'rgba(0,0,0,0.25)',
        boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.5)',
    },
    modeButton: {
        padding: '3px 9px',
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 0.8,
        border: 'none',
        background: 'transparent',
        color: 'var(--sp-fg-dim)',
        cursor: 'pointer',
        transition: 'background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease',
    },
    modeButtonRng: {
        background: 'rgba(86, 216, 255,0.22)',
        color: '#86daff',
        boxShadow: 'inset 0 0 12px rgba(86, 216, 255,0.35)',
    },
    modeButtonStudy: {
        background: 'rgba(0,212,255,0.18)',
        color: '#00d4ff',
        boxShadow: 'inset 0 0 12px rgba(0,212,255,0.3)',
    },

    // The one rail that replaced six stacked strips.
    sessionRail: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '7px 16px 9px',
        flexShrink: 0,
    },
    sessionRailTrack: {
        position: 'relative',
        flex: 1,
        height: 6,
        borderRadius: 3,
        overflow: 'hidden',
        background: 'rgba(255,255,255,0.05)',
        // Depth: the track is cut into the surface, the fill sits proud of it.
        boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.65), inset 0 -1px 0 rgba(255,255,255,0.04)',
    },
    sessionRailFill: {
        position: 'relative',
        display: 'flex',
        height: '100%',
        borderRadius: 3,
        overflow: 'hidden',
        boxShadow: '0 0 14px rgba(0,212,255,0.35)',
    },
    sessionRailHead: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        right: 0,
        width: 2,
        background: '#ffffff',
        boxShadow: '0 0 8px 2px rgba(0,212,255,0.85)',
    },
    sessionRailEV: {
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 0.6,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontVariantNumeric: 'tabular-nums',
    },

    // The one switch that guards the depth.
    analysisToggle: {
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        padding: '7px 12px',
        marginTop: 2,
        borderRadius: 8,
        border: '1px solid rgba(0,212,255,0.22)',
        background: 'linear-gradient(180deg, rgba(0,212,255,0.10) 0%, rgba(0,212,255,0.03) 100%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        color: '#7fdfff',
        fontSize: 12,
        fontWeight: 800,
        letterSpacing: 1.2,
        cursor: 'pointer',
        transition: 'background 0.15s ease, border-color 0.15s ease, color 0.15s ease',
    },
    analysisToggleOpen: {
        borderColor: 'rgba(0,212,255,0.45)',
        background: 'linear-gradient(180deg, rgba(0,212,255,0.18) 0%, rgba(0,212,255,0.06) 100%)',
        color: '#00d4ff',
    },
    analysisToggleCaret: {
        fontSize: 12,
        lineHeight: 1,
    },
    chipStack: {
        position: 'absolute',
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 6px 2px 3px',
        borderRadius: 10,
        background: 'linear-gradient(180deg, rgba(26,38,45,.9), rgba(3,8,12,.88))',
        border: '1px solid rgba(174,215,229,.25)',
        boxShadow: '0 5px 10px rgba(0,0,0,.5), inset 0 1px rgba(255,255,255,.08)',
        pointerEvents: 'none',
        zIndex: 6,
    },
    chipDisc: {
        width: 12,
        height: 12,
        borderRadius: '50%',
        background: 'radial-gradient(circle at 35% 30%, #f7d774 0%, #d4a017 55%, #9a7412 100%)',
        border: '1px solid rgba(0, 0, 0, 0.45)',
        boxShadow: '0 1px 2px rgba(0,0,0,0.5)',
        display: 'inline-block',
        flexShrink: 0,
    },
    chipAmount: {
        fontSize: 12,
        fontWeight: 700,
        color: '#f8fafc',
        lineHeight: 1,
        whiteSpace: 'nowrap',
    },
    dealerButton: {
        position: 'absolute',
        top: -14,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 18,
        height: 18,
        borderRadius: '50%',
        background: 'radial-gradient(circle at 34% 28%, #ffffff 0%, #dfe8eb 42%, #6f7d83 72%, #cfd9dc 100%)',
        color: '#11181c',
        fontSize: 12,
        fontWeight: 900,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid rgba(218,234,239,.88)',
        boxShadow: '0 4px 9px rgba(0,0,0,0.66), inset 0 1px 0 rgba(255,255,255,.9), inset 0 -2px 3px rgba(0,0,0,.32)',
        zIndex: 10,
    },

    badge: {
        padding: '3px 8px',
        borderRadius: 4,
        fontSize: 12,
        fontWeight: 'bold',
        color: 'var(--sp-fg-muted)',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        textAlign: 'center',
        whiteSpace: 'nowrap',
        background: '#2a2a32',
        border: '1px solid #4a4a55',
    },

    // F4: Mode Switching Bar styles
    modeBar: {
        display: 'flex',
        justifyContent: 'space-around',
        alignItems: 'stretch',
        background: '#1a1a1a',
        borderTop: '1px solid rgba(255,255,255,0.08)',
        flexShrink: 0,
    },
    modeBarBtn: {
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        padding: '8px 0',
        border: 'none',
        cursor: 'pointer',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        transition: 'all 0.15s ease',
    },
    settingsBtn: {
        padding: '10px 16px',
        borderRadius: 8,
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.1)',
        color: 'var(--sp-fg)',
        fontSize: 12,
        fontWeight: 600,
        cursor: 'pointer',
        textAlign: 'left',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },

    badgeLabel: {
        fontSize: 12,
        fontWeight: 700,
    },

    badgeStack: {
        fontSize: 12,
        fontWeight: 'bold',
        color: 'var(--sp-fg)',
    },

    heroRow: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
    },

    heroCardsInline: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
        gap: 3,
    },

    card: {
        width: 44,
        height: 62,
        borderRadius: 5,
        boxShadow: '0 3px 10px rgba(0,0,0,0.5)',
        border: '1.5px solid rgba(255,255,255,0.3)',
    },

    boardCards: {
        position: 'absolute',
        top: '38%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 5,
        zIndex: 3,
    },

    boardCard: {
        width: 48,
        height: 68,
        borderRadius: 5,
        boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
        border: '1px solid rgba(255,255,255,0.15)',
    },

    // POT — the template floats it in the UPPER middle of the felt, not down
    // by the brand. The window is tight: the top row of villains bottoms out
    // around 24% of the felt and the board's top edge is at 32%, so the pill
    // lives at 29% where it clears both.
    pot: {
        position: 'absolute',
        top: '29%',
        left: '50%',
        // NOTE: Do NOT use CSS transform here — framer-motion's scale animation overrides it.
        // x/y are set inline on the <motion.div> to compose with scale.
        color: 'var(--sp-fg)',
        fontSize: 16,
        fontWeight: 800,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        zIndex: 3,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        background: 'transparent',
        padding: 0,
        border: 'none',
        textAlign: 'center',
        whiteSpace: 'nowrap',
    },

    chipIcon: {
        fontSize: 16,
    },

    // Centred on the table and a little wider than it, so its two corners land
    // just outside the oval on a desktop and on the oval's dead corners on a
    // phone. pointerEvents off; the pill and the clock are both read-only.
    feltCornerRail: {
        position: 'absolute',
        inset: 0,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 4,
    },

    feltCornerRailInner: {
        position: 'relative',
        width: '96%',
        maxWidth: 560,
        height: '100%',
    },

    countdownSlot: {
        position: 'absolute',
        // #48: mirrors the question pill's inset so the two corner items sit on
        // the same margin instead of one hugging the edge and one not.
        left: 10,
        bottom: 10,
    },

    questionOfPill: {
        position: 'absolute',
        // #48: measured at 375px the pill's right edge landed exactly on the
        // viewport edge, so its border and glow were shaved off and it read as
        // clipped rather than placed. An inset is what makes it look deliberate.
        right: 10,
        bottom: 16,
        padding: '6px 12px',
        borderRadius: 8,
        background: 'rgba(4,10,16,0.85)',
        border: '1px solid rgba(0,212,255,0.45)',
        color: 'var(--sp-accent-cyan)',
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: 0.6,
        whiteSpace: 'nowrap',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        boxShadow: '0 0 12px rgba(0,212,255,0.12)',
    },

    // GAP-2: SPR + Pot Odds overlays
    potOverlayRow: {
        display: 'flex',
        justifyContent: 'center',
        flexWrap: 'wrap',
        maxWidth: 168,
        gap: 4,
        marginTop: 2,
    },

    potOverlayBadge: {
        fontSize: 12,
        color: 'var(--sp-fg-muted)',
        background: 'rgba(255,255,255,0.06)',
        padding: '1px 5px',
        borderRadius: 4,
        fontWeight: '600',
        letterSpacing: 0.3,
    },

    // GAP-5: Progress bar
    progressBarContainer: {
        height: 3,
        background: 'rgba(255,255,255,0.06)',
        width: '100%',
        flexShrink: 0,
    },

    progressBarFill: {
        height: '100%',
        background: 'linear-gradient(90deg, #5ac8c8, #4db8b8)',
        borderRadius: '0 2px 2px 0',
    },

    // GAP-1: Action history strip
    scenarioInfo: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        flex: 1,
        gap: 8,
    },

    scenarioLabel: {
        fontSize: 13,
        color: 'var(--sp-fg-muted)',
        // GAP-1: Action history strip — horizontal scrollable chips
    },
    actionHistoryStrip: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        // MOBILE PHASE 5: the action history wraps rather than scrolling out
        // of sight; the hand so far is the point of the row.
        flexWrap: 'wrap',
        flex: 1,
    },

    actionHistoryItem: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 4,
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.08)',
        flexShrink: 0,
    },

    actionHistoryPos: {
        fontSize: 12,
        fontWeight: 800,
        color: 'var(--sp-accent-cyan)',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },

    actionHistoryAction: {
        fontSize: 12,
        color: 'var(--sp-fg)',
        fontWeight: '600',
        textTransform: 'capitalize',
    },

    actionHistorySep: {
        fontSize: 12,
        color: '#4a4a55',
        margin: '0 1px',
    },

    // GAP-6: Effective stack badge
    effStackBadge: {
        fontSize: 12,
        color: 'var(--sp-fg-muted)',
        background: 'rgba(255,255,255,0.06)',
        padding: '2px 8px',
        borderRadius: 6,
        fontWeight: '600',
        whiteSpace: 'nowrap',
        flexShrink: 0,
    },

    // GAP-8: Villain card-back images
    villainCardsInline: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 2,
    },

    villainCard: {
        width: 20,
        height: 28,
        borderRadius: 3,
        opacity: 0.7,
        boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
    },

    villainActionBubble: {
        position: 'absolute',
        top: '5%',
        right: '8%',
        background: 'linear-gradient(135deg, #ef4444, #dc2626)',
        color: '#fff',
        padding: '5px 12px',
        borderRadius: 10,
        fontSize: 12,
        fontWeight: 'bold',
        zIndex: 10,
        boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
        textAlign: 'center',
        minWidth: 70,
    },

    villainActionHeader: {
        fontSize: 12,
        opacity: 0.85,
        marginBottom: 3,
        textTransform: 'uppercase',
        letterSpacing: 1,
    },

    villainActionText: {
        fontSize: 14,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },

    speechTail: {
        position: 'absolute',
        bottom: -8,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 0,
        height: 0,
        borderLeft: '10px solid transparent',
        borderRight: '10px solid transparent',
        borderTop: '10px solid #dc2626',
    },

    streetIndicator: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        color: 'var(--sp-fg-dim)',
        fontSize: 12,
        fontWeight: 'bold',
        letterSpacing: 2,
        textTransform: 'uppercase',
        zIndex: 2,
    },

    // ── ACTION BAR (GTO Wizard-style — adapts to 2-9 buttons)
    actionBar: {
        display: 'grid',
        gap: 6,
        // #48: the "YOUR ACTION" indicator is absolutely positioned against this
        // bar and used to hang ABOVE it at top:-20, straight through whatever
        // sat there — measured on production it overlapped the hint text by 7px.
        // Reserving the strip inside the bar's own padding is the only placement
        // that cannot collide with a sibling whose height it does not control.
        padding: '14px 12px 6px',
        flexShrink: 0,
    },

    actionButtonWrapper: {
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
    },

    actionButton: {
        position: 'relative',
        padding: '10px 8px',
        // Two rows of buttons instead of one: keep each row shorter so the grid
        // does not eat the felt's height on a short phone.
        minHeight: 54,
        fontSize: 14,
        fontWeight: 800,
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        background: 'var(--sp-fg-faint)',
        border: 'none',
        borderRadius: 8,
        color: '#ffffff',
        cursor: 'pointer',
        transition: 'all 0.12s ease-out',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        width: '100%',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    },

    actionText: {
        fontSize: 13,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        lineHeight: 1.2,
        textAlign: 'center',
    },

    freqLabel: {
        fontSize: 12,
        opacity: 0.8,
        fontWeight: '600',
    },

    // ── INLINE FEEDBACK (genuinely inline panel below the action bar —
    //    the table stays visible above; this panel scrolls internally)
    feedbackInline: {
        position: 'relative',
        width: '100%',
        maxHeight: '52vh',
        overflowY: 'auto',
        background: 'linear-gradient(145deg, rgba(22,34,45,.98), rgba(4,9,16,.99) 52%, rgba(1,3,7,.99))',
        borderTop: '2px solid rgba(150,220,245,.62)',
        borderRight: '1px solid rgba(77,151,181,.46)',
        borderBottom: '2px solid rgba(21,92,122,.68)',
        borderLeft: '1px solid rgba(77,151,181,.46)',
        borderRadius: 0,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: 8,
        padding: '16px clamp(10px, 3vw, 22px) 20px',
        boxShadow: 'inset 0 1px rgba(255,255,255,.20), inset 0 -16px 34px rgba(0,0,0,.45), 0 12px 32px rgba(0,0,0,.48)',
        WebkitOverflowScrolling: 'touch',
        maxWidth: 800,
        marginLeft: 'auto',
        marginRight: 'auto',
    },

    feedbackTopRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        width: '100%',
        flexWrap: 'wrap',
    },

    classificationBadge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 24px',
        borderRadius: 24,
        border: '2px solid',
        marginBottom: 16,
        fontSize: 18,
        fontWeight: 'bold',
    },

    classificationIcon: {
        fontSize: 22,
        fontWeight: 'bold',
    },

    classificationLabel: {
        fontSize: 18,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        letterSpacing: 1,
    },

    evLossDisplay: {
        display: 'flex',
        justifyContent: 'center',
        gap: 8,
        marginBottom: 14,
        fontSize: 15,
    },

    evLossLabel: {
        color: 'var(--sp-fg-muted)',
    },

    evLossValue: {
        color: 'var(--sp-accent-red)',
        fontWeight: 'bold',
        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },

    feedbackExplanation: {
        fontSize: 12,
        lineHeight: 1.5,
        color: 'var(--sp-fg)',
        textAlign: 'center',
    },
};

export default memo(UniversalDynamicTable);
