/**
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * GTO SCORE ENGINE — Session Scoring & Performance Tracking
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 *
 * Real-time scoring during training sessions:
 *   - GTO Score (0-100%) = weighted accuracy across all moves
 *   - Per-move classification: correct, inaccuracy, mistake, blunder
 *   - EV loss tracking (cumulative and per-move)
 *   - Color coding: green (>90%), yellow (70-90%), red (<70%)
 *   - Streak tracking within session
 *   - Session summary with detailed breakdown
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// ●● Classification Thresholds ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export const MOVE_CLASSIFICATIONS = {
    CORRECT: { key: 'correct', label: 'Correct', color: '#27ae60', evThreshold: 0.25 },
    INACCURACY: { key: 'inaccuracy', label: 'Inaccuracy', color: '#86daff', evThreshold: 1.0 },
    MISTAKE: { key: 'mistake', label: 'Mistake', color: '#fca5a5', evThreshold: 3.0 },
    BLUNDER: { key: 'blunder', label: 'Blunder', color: '#e74c3c', evThreshold: Infinity },
};

/**
 * Classify a move by EV loss.
 * @param {number} evLoss - EV loss in BB
 * @returns {{ key: string, label: string, color: string }}
 */
export function classifyMove(evLoss) {
    // Every comparison below is false for undefined and NaN, so an unknown EV
    // loss used to fall through the whole ladder and land on BLUNDER: a move
    // recorded without an evLoss was shown to the player in red as their worst
    // possible mistake. Not knowing the cost is not evidence of a blunder.
    if (!Number.isFinite(evLoss)) return MOVE_CLASSIFICATIONS.CORRECT;
    if (evLoss < MOVE_CLASSIFICATIONS.CORRECT.evThreshold) return MOVE_CLASSIFICATIONS.CORRECT;
    if (evLoss < MOVE_CLASSIFICATIONS.INACCURACY.evThreshold) return MOVE_CLASSIFICATIONS.INACCURACY;
    if (evLoss < MOVE_CLASSIFICATIONS.MISTAKE.evThreshold) return MOVE_CLASSIFICATIONS.MISTAKE;
    return MOVE_CLASSIFICATIONS.BLUNDER;
}

// ●● GTO Score Color ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Get the color for a GTO score percentage.
 */
// roadmap #25 — thresholds rebased onto the signed -100..+100 GTOW scale.
// The old cut-offs assumed 0-100; leaving them would have graded a perfectly
// respectable +70 signed score (equivalent to 85 on the old scale) as red.
export function getScoreColor(score) {
    if (score >= 80) return '#27ae60'; // Green
    if (score >= 40) return '#86daff'; // Ice-Blue (#SMARTERDESIGN)
    return '#e74c3c';                   // Red
}

/**
 * roadmap #25 — the arena's own colour ramp, rebased onto the signed scale.
 *
 * The engine emits -100..+100 but every consumer in the training UI was still
 * comparing against 0-100 cut-offs copied before the rescale, so a +50 signed
 * score (= 75 on the old scale, a good session) rendered red. These are the
 * arena palette values, not getScoreColor()'s, so call sites keep the exact
 * colours they had — only the thresholds move.
 *
 * Old cut-off -> signed equivalent, via the same v*2-100 transform used to
 * backfill stored scores: 80 -> 60, 60 -> 20.
 */
export function getArenaScoreColor(score) {
    const s = Number(score);
    if (!Number.isFinite(s)) return '#ef4444';
    if (s >= 60) return '#22c55e'; // green
    if (s >= 20) return '#86daff'; // ice-blue
    return '#ef4444';              // red
}

/**
 * roadmap #25 — render a signed GTOW score.
 *
 * GTO Wizard shows the sign explicitly, because "-40%" and "40%" are opposite
 * verdicts and the bare number is ambiguous once the scale can go negative.
 * A plain `${score}%` template (which is what the UI had everywhere) reads a
 * negative session as if it were merely a low positive one.
 */
export function formatSignedScore(score) {
    const s = Number(score);
    if (!Number.isFinite(s)) return '-';
    const rounded = Math.round(s);
    return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

/**
 * roadmap #25 — put a persisted score onto the 0-100 scale regardless of which
 * convention the row was written with.
 *
 * training_sessions / training_leaderboard rows written after the signed-score
 * change carry `score_scale = 2` and hold a -100..+100 value; older rows have
 * no score_scale and hold 0..100. Any consumer that averages or thresholds
 * across BOTH generations (the session dashboard does) has to normalise first,
 * otherwise a legacy 70 and a signed +40 — the same performance — are counted
 * as if the newer session were far worse.
 */
export function normalizeScoreToPercent(score, scoreScale) {
    const s = Number(score);
    if (!Number.isFinite(s)) return 0;
    if (Number(scoreScale) === 2) {
        return Math.max(0, Math.min(100, (s + 100) / 2));
    }
    return Math.max(0, Math.min(100, s));
}

/**
 * Get the grade label for a GTO score.
 */
// Signed-scale grade bands. Each is the old 0-100 cut-off mapped through the
// same v*2-100 transform used to backfill stored scores, so a session that
// graded 'A' before still grades 'A' now.
export function getScoreGrade(score) {
    if (score >= 90) return 'S';    // was 95
    if (score >= 80) return 'A+';   // was 90
    if (score >= 70) return 'A';    // was 85
    if (score >= 60) return 'B+';   // was 80
    if (score >= 50) return 'B';    // was 75
    if (score >= 40) return 'C+';   // was 70
    if (score >= 20) return 'C';    // was 60
    if (score >= 0)  return 'D';    // was 50
    return 'F';
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SESSION SCORER — Tracks scoring across a training session
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export class SessionScorer {
    constructor() {
        this.moves = [];
        this.startTime = Date.now();
        this.currentStreak = 0;
        this.bestStreak = 0;
    }

    /**
     * Record a move and update scores.
     *
     * @param {Object} move
     * @param {string} move.handId - Scenario/hand identifier
     * @param {string} move.street - 'preflop', 'flop', 'turn', 'river'
     * @param {string} move.heroCards - Hero's hand notation
     * @param {string[]} [move.board] - Board cards
     * @param {string} move.playerAction - Action taken by player
     * @param {string} move.gtoAction - GTO optimal action
     * @param {number} move.evLoss - EV loss in BB
     * @param {number} [move.score] - Score (0-100) if pre-calculated
     * @param {string} [move.classification] - Precomputed 5-tier classification
     *   ('best'/'correct'/'inaccuracy'/'wrong'/'blunder'); mapped onto the
     *   engine's tiers instead of re-deriving from EV thresholds
     * @returns {{ classification: Object, sessionScore: number, streak: number }}
     */
    recordMove(move) {
        let classification;
        if (move.classification) {
            const tierMap = {
                best: MOVE_CLASSIFICATIONS.CORRECT,
                correct: MOVE_CLASSIFICATIONS.CORRECT,
                inaccuracy: MOVE_CLASSIFICATIONS.INACCURACY,
                wrong: MOVE_CLASSIFICATIONS.MISTAKE,
                blunder: MOVE_CLASSIFICATIONS.BLUNDER,
            };
            classification = tierMap[String(move.classification).toLowerCase()] || classifyMove(move.evLoss);
        } else {
            classification = classifyMove(move.evLoss);
        }
        const score = move.score ?? _evLossToScore(move.evLoss);

        const entry = {
            ...move,
            classification: classification.key,
            score,
            timestamp: Date.now(),
            moveNumber: this.moves.length + 1,
        };

        this.moves.push(entry);

        // Update streak
        if (classification.key === 'correct') {
            this.currentStreak++;
            if (this.currentStreak > this.bestStreak) this.bestStreak = this.currentStreak;
        } else {
            this.currentStreak = 0;
        }

        return {
            classification,
            sessionScore: this.getGTOScore(),
            streak: this.currentStreak,
            bestStreak: this.bestStreak,
            moveNumber: entry.moveNumber,
        };
    }

    /**
     * Get the overall GTO Score for the session (0-100%).
     * Weighted: recent moves count slightly more than older ones.
     */
    getGTOScore() {
        if (this.moves.length === 0) return 100;

        let weightedSum = 0;
        let totalWeight = 0;

        for (let i = 0; i < this.moves.length; i++) {
            // Recency weight: newer moves have slightly higher weight
            const weight = 1 + (i / this.moves.length) * 0.3;
            weightedSum += this.moves[i].score * weight;
            totalWeight += weight;
        }

        return Math.round(weightedSum / totalWeight);
    }

    /**
     * Get total EV loss across the session.
     * @returns {{ total: number, average: number, worst: Object }}
     */
    getEVLoss() {
        if (this.moves.length === 0) return { total: 0, average: 0, worst: null };

        let total = 0;
        let worst = null;

        for (const m of this.moves) {
            total += m.evLoss;
            if (!worst || m.evLoss > worst.evLoss) worst = m;
        }

        return {
            total: Math.round(total * 100) / 100,
            average: Math.round((total / this.moves.length) * 100) / 100,
            worst,
        };
    }

    /**
     * Get classification breakdown.
     * @returns {{ correct: number, inaccuracy: number, mistake: number, blunder: number }}
     */
    getBreakdown() {
        const counts = { correct: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
        for (const m of this.moves) {
            counts[m.classification] = (counts[m.classification] || 0) + 1;
        }
        return counts;
    }

    /**
     * Get breakdown by street.
     * @returns {Object} Score per street
     */
    getStreetBreakdown() {
        const streets = {};
        for (const m of this.moves) {
            if (!streets[m.street]) {
                streets[m.street] = { moves: 0, totalScore: 0, totalEVLoss: 0 };
            }
            streets[m.street].moves++;
            streets[m.street].totalScore += m.score;
            streets[m.street].totalEVLoss += m.evLoss;
        }

        for (const key of Object.keys(streets || {})) {
            streets[key].avgScore = Math.round(streets[key].totalScore / streets[key].moves);
            streets[key].avgEVLoss = Math.round((streets[key].totalEVLoss / streets[key].moves) * 100) / 100;
        }

        return streets;
    }

    /**
     * Get the complete session summary.
     */
    getSummary() {
        const duration = Math.round((Date.now() - this.startTime) / 1000);
        const gtoScore = this.getGTOScore();
        // SessionScorer.getGTOScore() is on the 0..100 scale; convert to the
        // signed -100..+100 scale expected by getScoreGrade / getScoreColor.
        const signedScore = Math.round((gtoScore * 2) - 100);

        return {
            gtoScore,
            signedScore,
            grade: getScoreGrade(signedScore),
            color: getScoreColor(signedScore),
            handsPlayed: this.moves.length,
            duration,
            evLoss: this.getEVLoss(),
            breakdown: this.getBreakdown(),
            streetBreakdown: this.getStreetBreakdown(),
            bestStreak: this.bestStreak,
            currentStreak: this.currentStreak,
            biggestMistakes: this._getBiggestMistakes(3),
            bestPlays: this._getBestPlays(3),
        };
    }

    /** Get the N biggest mistakes in the session */
    _getBiggestMistakes(n) {
        return [...this.moves]
            .sort((a, b) => b.evLoss - a.evLoss)
            .slice(0, n);
    }

    /** Get the N best plays in the session */
    _getBestPlays(n) {
        return [...this.moves]
            .filter(m => m.classification === 'correct')
            .sort((a, b) => b.score - a.score)
            .slice(0, n);
    }

    /** Reset the session */
    reset() {
        this.moves = [];
        this.startTime = Date.now();
        this.currentStreak = 0;
        this.bestStreak = 0;
    }
}

// ●● Helpers ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Convert EV loss to a score (0-100).
 */
function _evLossToScore(evLoss) {
    if (evLoss === null || evLoss === undefined || evLoss === '' || !Number.isFinite(Number(evLoss))) {
        return null;
    }
    const loss = Number(evLoss);
    if (loss <= 0) return 100;
    if (loss < 0.25) return 95;
    if (loss < 0.5) return 85;
    if (loss < 1.0) return 70;
    if (loss < 2.0) return 50;
    if (loss < 3.0) return 30;
    if (loss < 5.0) return 15;
    return 5;
}

// ●● Diamond Rewards ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/**
 * Calculate diamond rewards for a completed session.
 *
 * @param {Object} summary - Output from SessionScorer.getSummary()
 * @param {number} levelMultiplier - Level-based multiplier from LEVEL_CONFIG
 * @returns {{ diamonds: number, breakdown: Object }}
 */
export function calculateSessionDiamonds(summary, levelMultiplier = 1.0) {
    // 2026-07-19 AUDIT FIX (wave-1 E2E): callers pass two different summary
    // shapes ({handsPlayed, gtoScore, breakdown.correct} vs the legacy
    // {totalMoves, score, correctMoves}) — the legacy shape threw
    // "Cannot read properties of undefined (reading 'correct')" on every
    // arena session completion, so the reward was always 0. Accept both.
    // Also clamp the multiplier: a caller once passed the raw LEVEL (1-12)
    // where a 1.0-2.0 registry multiplier belongs.
    const handsPlayed = summary.handsPlayed ?? summary.totalMoves ?? 0;
    const rawScore = summary.gtoScore ?? summary.score ?? 0;
    const gtoScore = summary.scoreScale === 2 || rawScore < 0
        ? normalizeScoreToPercent(rawScore, 2)
        : normalizeScoreToPercent(rawScore, 1);
    const bestStreak = summary.bestStreak ?? 0;
    const correctCount = summary.breakdown?.correct ?? summary.correctMoves ?? 0;
    const safeMultiplier = Math.max(0.5, Math.min(2.0, Number(levelMultiplier) || 1.0));

    const base = 10; // Base diamonds per hand
    const handDiamonds = handsPlayed * base;

    // Score bonus: higher GTO score = more diamonds
    const scoreBonus = gtoScore >= 90 ? 2.0
        : gtoScore >= 80 ? 1.5
        : gtoScore >= 70 ? 1.2
        : 1.0;

    // Streak bonus
    const streakBonus = Math.min(50, bestStreak * 5);

    // Accuracy bonus
    const accuracyBonus = correctCount * 5;

    const total = Math.round((handDiamonds * scoreBonus + streakBonus + accuracyBonus) * safeMultiplier);

    return {
        diamonds: total,
        breakdown: {
            base: handDiamonds,
            scoreBonus: Math.round(handDiamonds * (scoreBonus - 1)),
            streakBonus,
            accuracyBonus,
            levelMultiplier: safeMultiplier,
        },
    };
}

export default {
    classifyMove,
    getScoreColor,
    getScoreGrade,
    SessionScorer,
    calculateSessionDiamonds,
    MOVE_CLASSIFICATIONS,
};
