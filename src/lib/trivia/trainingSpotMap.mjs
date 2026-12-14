/**
 * Canonical mapping from every Trivia question category to a live World Hub
 * Training destination for one-click "Train This Spot" cross-wiring.
 *
 * Every href below corresponds to a verified, HTTP-200 scenario-specific page
 * under pages/hub/training/ (audited against actual DB questions and live HTML).
 */

export const TRAINING_SPOT_MAP = Object.freeze({
    gto_scenarios: Object.freeze({
        label: 'GTO Spot Trainer',
        href: '/hub/training/spot-trainer',
        specialty: 'Postflop Solver Policies And Frequencies',
        categoryLabel: 'GTO Scenarios',
    }),
    gto_theory: Object.freeze({
        label: 'GTO Solutions Browser',
        href: '/hub/training/solutions',
        specialty: 'PioSOLVER Equilibrium Concepts',
        categoryLabel: 'GTO Theory',
    }),
    icm_chip_ev: Object.freeze({
        label: 'ICM Equity Simulator',
        href: '/hub/training/icm-simulator',
        specialty: 'Bubble Factors And Risk Premiums',
        categoryLabel: 'ICM And Chip EV',
    }),
    mtt_situations: Object.freeze({
        label: 'Tournament Prep Planner',
        href: '/hub/training/tournament-prep',
        specialty: 'Blind Structures And M-Ratio Zones',
        categoryLabel: 'MTT Situations',
    }),
    cash_game_situations: Object.freeze({
        label: 'Cash Game SPR Mastery',
        href: '/hub/training/spr-trainer',
        specialty: 'Postflop Stack Depth, Pot Odds, And MDF',
        categoryLabel: 'Cash Game Situations',
    }),
    rule_knowledge: Object.freeze({
        label: 'Poker Glossary Study Tool',
        href: '/hub/training/glossary',
        specialty: 'Live Room, Club Poker, And Rules Terminology',
        categoryLabel: 'Rules And Etiquette',
    }),
    poker_history: Object.freeze({
        label: 'Famous Finals Archive',
        href: '/hub/training/famous-finals',
        specialty: 'Historic Championship Finals And Drills',
        categoryLabel: 'Poker History',
    }),
    famous_hands: Object.freeze({
        label: 'Poker Hand Lab Analyzer',
        href: '/hub/training/hand-lab',
        specialty: 'Iconic Hand And Board Texture Breakdowns',
        categoryLabel: 'Famous Hands',
    }),
    player_profiles: Object.freeze({
        label: 'Player Profiles And Population Reads',
        href: '/hub/training/player-profiles',
        specialty: 'Villain HUD Archetypes And Exploitative Reads',
        categoryLabel: 'Player Profiles',
    }),
    tournament_facts: Object.freeze({
        label: 'Training Tournaments',
        href: '/hub/training/tournaments',
        specialty: 'Structured Competitive Tournament Drills',
        categoryLabel: 'Tournament Facts',
    }),
});

export const TRIVIA_STUDY_CATEGORIES = Object.freeze(Object.keys(TRAINING_SPOT_MAP));

export const DEFAULT_TRAINING_SPOT = Object.freeze({
    label: 'Weekly Study Plan',
    href: '/hub/training/study-plan',
    specialty: 'Personalized Poker Study',
    categoryLabel: 'Poker Trivia',
});

export function getTrainingSpotForCategory(category) {
    if (typeof category === 'string' && Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, category)) {
        return TRAINING_SPOT_MAP[category];
    }
    return DEFAULT_TRAINING_SPOT;
}

const SPOT_LEVEL_RULES = Object.freeze([
    Object.freeze({
        spotKind: 'plo',
        subcategoryMatch: (sub) => sub === 'pot_limit_omaha',
        pattern: /\b(?:pot[- ]?limit\s+omaha|plo4?|plo5?|double[- ]?suited|wrap\s+(?:straight\s+)?draw|nut[- ]?peddl|two\s+from\s+(?:your\s+)?hand|2\s+hole\s+cards\s+and\s+3\s+board)\b/i,
        href: '/hub/poker-academy',
        label: 'Pot-Limit Omaha Academy',
        badge: 'PLO Spot',
    }),
    Object.freeze({
        spotKind: 'mixed_games',
        subcategoryMatch: (sub) => sub === 'mixed_games_plo8' || sub === 'mixed_games_stud' || sub === 'mixed_games_27_td',
        pattern: /\b(?:omaha\s+hi[- ]?lo|plo8|8[- ]?or[- ]?better|7[- ]?card\s+stud|seven[- ]?card\s+stud|rolled[- ]?up\s+trips|bring[- ]?in|2-7\s+triple\s+draw|deuce[- ]?to[- ]?seven|triple\s+draw|razz)\b/i,
        href: '/hub/poker-academy',
        label: 'Mixed Games Academy',
        badge: 'Mixed Games',
    }),
    Object.freeze({
        spotKind: 'tda_rules',
        subcategoryMatch: (sub) => sub === 'tda_2024_rulings',
        pattern: /\b(?:tda\b|string\s+bet|oversize[d]?\s+chip|overchip|out\s+of\s+turn|dead\s+button|chip\s+race|under[- ]?raise|50%\s+(?:rule|standard)|show\s+one\s+show\s+all|exposed\s+card|verbal\s+declaration|cards\s+speak)\b/i,
        href: '/rules',
        label: 'Official Poker Rules Guide',
        badge: 'TDA Rules',
    }),
    Object.freeze({
        spotKind: 'short_deck',
        subcategoryMatch: () => false,
        pattern: /\b(?:short\s+deck|6\+\s+hold'?em|six[- ]?plus\s+hold'?em)\b/i,
        href: '/hub/training/short-deck-trainer',
        label: 'Short Deck Trainer',
        badge: 'Short Deck',
    }),
    Object.freeze({
        spotKind: 'bounty',
        subcategoryMatch: () => false,
        pattern: /\b(?:pko\b|progressive\s+knockout|bounty\s+tournament|knockout\s+bounty|mystery\s+bounty)\b/i,
        href: '/hub/training/bounty-trainer',
        label: 'Bounty And PKO Trainer',
        badge: 'PKO Drill',
    }),
    Object.freeze({
        spotKind: 'push_fold',
        subcategoryMatch: () => false,
        pattern: /\b(?:push\/?fold|push-?fold|short\s+stack|open[- ]?shove|open[- ]?jam|\b(?:[5-9]|1[0-5])\s*bb\b)\b/i,
        href: '/hub/training/preflop-charts',
        label: 'Push-Fold Preflop Charts',
        badge: 'Push-Fold',
    }),
    Object.freeze({
        spotKind: 'icm_final_table',
        subcategoryMatch: () => false,
        pattern: /\b(?:final\s+table)\b.*\b(?:icm|pay\s+jump|ladder|bubble\s+factor|risk\s+premium)\b|\b(?:icm|pay\s+jump|ladder)\b.*\b(?:final\s+table)\b/i,
        href: '/hub/training/icm-final-table',
        label: 'ICM Final Table Drill',
        badge: 'Final Table ICM',
    }),
    Object.freeze({
        spotKind: 'icm_pressure',
        subcategoryMatch: () => false,
        pattern: /\b(?:icm\b|money\s+bubble|stone\s+bubble|bubble\s+factor|pay\s+jump|risk\s+premium|satellite\s+bubble)\b/i,
        href: '/hub/training/icm-simulator',
        label: 'ICM Pressure Simulator',
        badge: 'ICM Drill',
    }),
    Object.freeze({
        spotKind: 'three_bet_pot',
        subcategoryMatch: () => false,
        pattern: /\b(?:3-?bet|three-?bet|4-?bet|four-?bet|5-?bet|squeeze\s+spot|cold\s+4-?bet)\b/i,
        href: '/hub/training/preflop-advisor',
        label: '3-Bet And 4-Bet Preflop Advisor',
        badge: '3-Bet Spot',
    }),
    Object.freeze({
        spotKind: 'blind_defense',
        subcategoryMatch: () => false,
        pattern: /\b(?:bb\s+defense|blind\s+defense|defend(?:ing)?\s+(?:the\s+)?(?:bb|big\s+blind)|sb\s+vs\.?\s+bb)\b/i,
        href: '/hub/training/blind-defense',
        label: 'Blind Defense Trainer',
        badge: 'Blind Defense',
    }),
    Object.freeze({
        spotKind: 'river_defense',
        subcategoryMatch: () => false,
        pattern: /\b(?:bluff[- ]?catch(?:er|ing)?|mdf\b|minimum\s+defen[cs]e\s+frequency|river\s+(?:call|fold|bluff|overbet|shove|jam|defense|decision))\b/i,
        href: '/hub/training/bluff-catcher',
        label: 'River Bluff-Catcher Drill',
        badge: 'River Defense',
    }),
    Object.freeze({
        spotKind: 'cbet_spot',
        subcategoryMatch: () => false,
        pattern: /\b(?:c-?bet(?:ting|s)?|continuation\s+bet|range\s+bet|flop\s+check-?raise|delayed\s+c-?bet)\b/i,
        href: '/hub/training/spot-trainer',
        label: 'Flop C-Bet Spot Trainer',
        badge: 'Flop C-Bet',
    }),
    Object.freeze({
        spotKind: 'spr_geometry',
        subcategoryMatch: () => false,
        pattern: /\b(?:spr\b|stack[- ]?to[- ]?pot|pot\s+geometry|geometric\s+sizing|pot\s+odds|implied\s+odds)\b/i,
        href: '/hub/training/spr-trainer',
        label: 'SPR And Pot Geometry Trainer',
        badge: 'SPR Mastery',
    }),
    Object.freeze({
        spotKind: 'multiway',
        subcategoryMatch: () => false,
        pattern: /\b(?:multiway\s+pot|3[- ]?way\s+(?:pot|flop)|three[- ]?way\s+pot|4[- ]?way\s+pot)\b/i,
        href: '/hub/training/multiway-postflop',
        label: 'Multiway Postflop Trainer',
        badge: 'Multiway Spot',
    }),
]);

/**
 * Deterministically resolve a spot-level World Hub Training destination from
 * the question text, category, and optional subcategory. Falls back cleanly
 * to the canonical category mapping in TRAINING_SPOT_MAP.
 *
 * @param {string} questionText
 * @param {string} category
 * @param {string|null} [subcategory=null]
 * @returns {{ href: string, label: string, badge: string, spotKind: string, isSpotSpecific: boolean }}
 */
export function resolveSpotLevelTrainingLink(questionText, category, subcategory = null) {
    const normalizedText = typeof questionText === 'string' ? questionText.trim() : '';
    const normalizedSub = typeof subcategory === 'string' ? subcategory.trim().toLowerCase() : '';

    for (const rule of SPOT_LEVEL_RULES) {
        if (normalizedSub && rule.subcategoryMatch(normalizedSub)) {
            return {
                href: rule.href,
                label: rule.label,
                badge: rule.badge,
                spotKind: rule.spotKind,
                isSpotSpecific: true,
            };
        }
    }

    if (normalizedText.length > 0) {
        for (const rule of SPOT_LEVEL_RULES) {
            if (rule.pattern.test(normalizedText)) {
                return {
                    href: rule.href,
                    label: rule.label,
                    badge: rule.badge,
                    spotKind: rule.spotKind,
                    isSpotSpecific: true,
                };
            }
        }
    }

    const fallback = getTrainingSpotForCategory(category);
    const spotKind = typeof category === 'string' && Object.prototype.hasOwnProperty.call(TRAINING_SPOT_MAP, category)
        ? category
        : 'general';

    return {
        href: fallback.href,
        label: fallback.label,
        badge: fallback.categoryLabel,
        spotKind,
        isSpotSpecific: false,
    };
}
