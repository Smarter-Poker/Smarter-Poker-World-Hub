/**
 * Personal Trivia "Leak Profile" Scorecard Model.
 *
 * Transforms verified category accuracy + optional response-speed metrics into
 * an actionable poker training profile: Strongest Category, Biggest Leak,
 * Slowest Category, Readiness Score, and verified World Hub Training + Study
 * deep-links.
 */

import { getTrainingSpotForCategory } from './trainingSpotMap.mjs';

const CATEGORY_LABELS = Object.freeze({
    gto_scenarios: 'GTO Scenarios',
    gto_theory: 'GTO Theory',
    icm_chip_ev: 'ICM & Chip EV',
    mtt_situations: 'MTT Situations',
    cash_game_situations: 'Cash Game Situations',
    rule_knowledge: 'Poker Rules',
    poker_history: 'Poker History',
    famous_hands: 'Famous Hands',
    player_profiles: 'Player Profiles',
    tournament_facts: 'Tournament Facts',
});

export function formatLeakCategoryLabel(category) {
    const key = String(category || '').trim().toLowerCase();
    if (CATEGORY_LABELS[key]) return CATEGORY_LABELS[key];
    return key
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ') || 'Poker Fundamentals';
}

/**
 * Build a personal Trivia Leak Profile from per-category mastery/accuracy rows.
 *
 * @param {{
 *   categoryStats?: Array<{ category: string, answered?: number, total?: number, correct?: number, accuracy?: number, avgResponseMs?: number | null }>,
 *   minSample?: number,
 * }} input
 */
export function buildTriviaLeakProfile({ categoryStats = [], minSample = 3 } = {}) {
    const normalized = (Array.isArray(categoryStats) ? categoryStats : [])
        .map((row) => {
            const category = String(row?.category || row?.id || '').trim().toLowerCase();
            if (!category) return null;
            const answered = Math.max(
                0,
                Number(row?.total_answered ?? row?.questions_answered ?? row?.answered ?? row?.total ?? 0) || 0,
            );
            const correct = Math.max(
                0,
                Math.min(answered, Number(row?.correct_count ?? row?.questions_correct ?? row?.correct ?? 0) || 0),
            );
            const accuracy = Number.isFinite(Number(row?.accuracy))
                ? Math.max(0, Math.min(100, Math.round(Number(row.accuracy))))
                : answered > 0
                    ? Math.round((correct / answered) * 100)
                    : null;
            const avgResponseMs = Number.isFinite(Number(row?.avgResponseMs)) && Number(row.avgResponseMs) > 0
                ? Math.round(Number(row.avgResponseMs))
                : null;
            return {
                category,
                label: formatLeakCategoryLabel(category),
                answered,
                correct,
                accuracy,
                avgResponseMs,
            };
        })
        .filter((row) => row && row.answered >= minSample && row.accuracy !== null);

    if (normalized.length === 0) {
        const defaultSpot = getTrainingSpotForCategory('gto_scenarios');
        return {
            hasData: false,
            categoriesAnalyzed: 0,
            totalAnswered: 0,
            readinessScore: null,
            strongest: null,
            biggestLeak: null,
            slowest: null,
            studyHref: '/hub/trivia/study?tab=weakest_category',
            trainingHref: defaultSpot.href,
            trainingLabel: defaultSpot.label,
        };
    }

    const byAccuracyDesc = [...normalized].sort((a, b) => (b.accuracy - a.accuracy) || (b.answered - a.answered));
    const byAccuracyAsc = [...normalized].sort((a, b) => (a.accuracy - b.accuracy) || (b.answered - a.answered));
    const strongest = byAccuracyDesc[0];
    const biggestLeak = normalized.length >= 2 ? byAccuracyAsc[0] : (byAccuracyAsc[0].accuracy < 80 ? byAccuracyAsc[0] : null);

    const timed = normalized.filter((r) => r.avgResponseMs !== null);
    const slowest = timed.length > 0
        ? [...timed].sort((a, b) => b.avgResponseMs - a.avgResponseMs)[0]
        : null;

    const totalAnswered = normalized.reduce((sum, r) => sum + r.answered, 0);
    const totalCorrect = normalized.reduce((sum, r) => sum + r.correct, 0);
    const overallAccuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;
    const coverageBonus = Math.min(10, normalized.length * 2);
    const readinessScore = Math.max(0, Math.min(100, Math.round(overallAccuracy * 0.9 + coverageBonus)));

    const targetCategory = biggestLeak?.category || strongest.category;
    const trainingSpot = getTrainingSpotForCategory(targetCategory);
    const studyHref = `/hub/trivia/study?tab=weakest_category&category=${encodeURIComponent(targetCategory)}&drill=1`;
    const trainingSeparator = trainingSpot.href.includes('?') ? '&' : '?';

    return {
        hasData: true,
        categoriesAnalyzed: normalized.length,
        totalAnswered,
        readinessScore,
        strongest,
        biggestLeak,
        slowest,
        studyHref,
        trainingHref: `${trainingSpot.href}${trainingSeparator}source=trivia_leak_profile&leak=${encodeURIComponent(targetCategory)}`,
        trainingLabel: `Practice ${formatLeakCategoryLabel(targetCategory)} In GTO Training`,
    };
}

export default buildTriviaLeakProfile;
