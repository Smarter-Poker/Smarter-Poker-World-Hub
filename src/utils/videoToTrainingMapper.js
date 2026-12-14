/**
 * VIDEO → TRAINING MAPPER
 * ═══════════════════════════════════════════════════════════════════════════
 * Converts a video's title, source, and tags into the best matching
 * training game IDs from the reviewed catalog.
 *
 * Called by the "Train This Spot" flow when a user clicks the button
 * on a video in the Video Library or Social Reels.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { reviewedGameId } from '../lib/training/trainingReviewCoverage.mjs';

// Lazy-load to avoid Webpack circular initialization (TDZ crash)
let _lib = null;
function getLib() {
    if (!_lib) _lib = require('../data/TRAINING_LIBRARY').TRAINING_LIBRARY;
    return _lib;
}

// ── Keyword → Game ID weight table ─────────────────────────────────────────
// Each entry: { keywords: string[], gameIds: string[], weight: number }
// weight is additive — a video can match multiple rules.
const KEYWORD_RULES = [
    // Preflop / Range construction
    { keywords: ['preflop', 'open raise', 'rfi'], gameIds: ['cash-001'], weight: 10 },
    { keywords: ['range', 'ranges'], gameIds: ['adv-004', 'adv-008'], weight: 10 },
    { keywords: ['3bet', '3-bet', 'three bet'], gameIds: ['cash-007'], weight: 10 },
    { keywords: ['4bet', '4-bet', 'four bet'], gameIds: ['cash-008'], weight: 10 },
    { keywords: ['omaha', 'plo', 'plo4'], gameIds: ['cash-005'], weight: 10 },
    // Continuation bet
    { keywords: ['cbet', 'c-bet', 'continuation', 'flop bet', 'board texture'], gameIds: ['cash-002', 'cash-022'], weight: 10 },
    // River
    { keywords: ['river', 'river bet'], gameIds: ['cash-012'], weight: 10 },
    { keywords: ['bluff catch', 'bluff catcher', 'bluff catching', 'hero call'], gameIds: ['bluff-catcher', 'cash-012'], weight: 12 },
    { keywords: ['thin value', 'value bet'], gameIds: ['cash-004'], weight: 10 },
    // Turn
    { keywords: ['turn', 'double barrel', 'second barrel', 'barrel'], gameIds: ['cash-013', 'cash-024'], weight: 8 },
    // Bluffing
    { keywords: ['bluff', 'bluffs', 'bluffing', 'semi bluff', 'air'], gameIds: ['bluff-catcher', 'adv-016'], weight: 10 },
    { keywords: ['triple barrel'], gameIds: ['mtt-024'], weight: 12 },
    // Position
    { keywords: ['position', 'in position', 'out of position', 'button', 'btn', 'ip', 'oop'], gameIds: ['cash-006', 'mtt-018'], weight: 8 },
    // Check-raise
    { keywords: ['check raise', 'check-raise', 'trap', 'slow play'], gameIds: ['cash-014', 'mtt-021'], weight: 10 },
    // Overbetting
    { keywords: ['overbet', 'overbetting', 'pot bet', '200%', 'polarized'], gameIds: ['cash-015', 'adv-009'], weight: 10 },
    // Multi-way pots
    { keywords: ['multi-way', 'multiway', '3-way', 'four-way', 'limped'], gameIds: ['cash-016', 'mtt-010'], weight: 9 },
    // ICM / Tournament
    { keywords: ['icm'], gameIds: ['mtt-002', 'mtt-004', 'final-table-sim'], weight: 12 },
    { keywords: ['tournament', 'mtt'], gameIds: ['mtt-002', 'mtt-003', 'mtt-004'], weight: 7 },
    { keywords: ['final table', 'pay jump'], gameIds: ['mtt-004', 'mtt-013', 'final-table-sim'], weight: 12 },
    { keywords: ['bubble', 'itm'], gameIds: ['mtt-003'], weight: 12 },
    // Push/Fold / Short stack
    { keywords: ['push fold', 'push/fold', 'shove', 'all in', 'short stack', '10bb', '15bb', '20bb'], gameIds: ['mtt-001', 'mtt-008', 'cash-010'], weight: 10 },
    // PKO / Bounties
    { keywords: ['pko', 'bounty', 'knockout', 'progressive'], gameIds: ['mtt-005', 'mtt-020'], weight: 10 },
    // Satellite
    { keywords: ['satellite', 'wsop seat', 'ticket'], gameIds: ['mtt-006'], weight: 10 },
    // Deep stack cash
    { keywords: ['deep stack', '300bb', '200bb', 'deep', 'hcl', 'lodge', 'triton', 'live cash'], gameIds: ['cash-009', 'adv-014'], weight: 8 },
    // Blind vs blind
    { keywords: ['blind vs blind', 'sb vs bb', 'small blind', 'big blind defense'], gameIds: ['cash-018', 'mtt-017'], weight: 9 },
    // 3-bet pots
    { keywords: ['3bet pot', '3-bet pot', '4bet pot', 'raised pot'], gameIds: ['cash-007', 'cash-008'], weight: 10 },
    // Heads up
    { keywords: ['heads up', 'hu', 'one on one', '1v1'], gameIds: ['mtt-015', 'spins-004'], weight: 9 },
    // Spins / SNGs
    { keywords: ['spin', 'sng', 'sit and go', 'sit n go', 'hyper turbo', 'turbo'], gameIds: ['spins-001', 'spins-002', 'spins-004', 'spins-005'], weight: 10 },
    // Equity / Math
    { keywords: ['equity', 'pot odds', 'ev', 'expected value'], gameIds: ['adv-006'], weight: 12 },
    { keywords: ['call ev', 'river ev'], gameIds: ['cash-012', 'bluff-catcher'], weight: 11 },
    { keywords: ['outs', 'hand equity'], gameIds: ['hand-lab'], weight: 10 },
    { keywords: ['combo', 'combos', 'combinations'], gameIds: ['adv-013'], weight: 9 },
    // GTO solver
    { keywords: ['gto', 'solver', 'pio', 'gto wizard'], gameIds: ['cash-002', 'cash-021', 'cash-022'], weight: 10 },
    { keywords: ['node lock', 'node locking'], gameIds: ['adv-003'], weight: 12 },
    // Ranges / blockers
    { keywords: ['blocker', 'card removal', 'nut blocker', 'ace blocker'], gameIds: ['adv-002', 'adv-010'], weight: 10 },
    // SPR
    { keywords: ['spr', 'stack to pot', 'pot committed'], gameIds: ['adv-011'], weight: 10 },
    // MDF
    { keywords: ['mdf', 'minimum defense', 'alpha', 'protection'], gameIds: ['adv-012', 'cash-023'], weight: 10 },
    // Bet sizing
    { keywords: ['sizing', 'bet size', 'pot bet', 'quarter pot', 'half pot', 'geometric'], gameIds: ['adv-014', 'cash-002'], weight: 8 },
    // Exploitative plays
    { keywords: ['exploit', 'read', 'population', 'adjust', 'fish', 'reg', 'villain'], gameIds: ['adv-015', 'adv-016'], weight: 7 },
    // Tilt / mental game
    { keywords: ['tilt', 'mental', 'emotion', 'bad beat', 'cooler', 'suck out'], gameIds: ['psy-001', 'psy-003'], weight: 9 },
    { keywords: ['pressure'], gameIds: ['psy-004'], weight: 9 },
    // Bankroll
    { keywords: ['bankroll', 'shot taking', 'stake', 'loss limit', 'move up'], gameIds: ['psy-014', 'psy-016'], weight: 8 },
    // Table selection
    { keywords: ['table selection', 'game selection', 'seat selection', 'soft game'], gameIds: ['cash-020'], weight: 9 },
    // Straddle / Live game quirks
    { keywords: ['straddle', 'bomb pot', 'live poker'], gameIds: ['cash-019'], weight: 8 },
    // Rake
    { keywords: ['rake', 'rakeback', 'rakefree', 'no rake'], gameIds: ['cash-017'], weight: 8 },
    // Probing / Donk betting
    { keywords: ['probe', 'donk bet', 'lead', 'donk'], gameIds: ['cash-013', 'cash-011'], weight: 9 },
    // Check-shove
    { keywords: ['check shove', 'check jam', 'check raise jam'], gameIds: ['mtt-021', 'cash-014'], weight: 9 },
    // Stop & go
    { keywords: ['stop and go', 'stop-and-go'], gameIds: ['mtt-019'], weight: 10 },
    // Resteal
    { keywords: ['resteal', 're-steal', '3bet shove', 'blind steal'], gameIds: ['mtt-009'], weight: 10 },
    // Squeeze
    { keywords: ['squeeze', 'squeeze play'], gameIds: ['mtt-010'], weight: 10 },
    // Mixed strategy
    { keywords: ['mixed strategy', 'mixing', 'randomize', 'frequency'], gameIds: ['cash-021', 'adv-005', 'mixed-strategy-lab'], weight: 9 },
    // Board texture
    { keywords: ['board texture', 'dry board', 'wet board', 'connected board', 'monotone'], gameIds: ['cash-022', 'adv-010'], weight: 8 },
    // HCL / Live high stakes
    { keywords: ['hcl', 'hustler', 'lodge', 'triton', 'commerce', 'high stakes', 'live', 'cash game'], gameIds: ['cash-009', 'cash-004', 'cash-006'], weight: 5 },
    // Online poker
    { keywords: ['ggpoker', 'pokerstars', 'online', 'zoom', 'rush'], gameIds: ['cash-001', 'cash-021', 'adv-001'], weight: 4 },
    // Reg
    { keywords: ['reg', 'regular', 'grind', 'volume'], gameIds: ['cash-017', 'cash-021', 'psy-011'], weight: 4 },
];

// Source → preferred game category mapping
const SOURCE_CATEGORY_MAP = {
    'HCL': 'CASH',
    'THE_LODGE': 'CASH',
    'TRITON': 'CASH',
    'WPT': 'MTT',
    'WSOP': 'MTT',
    'EPT': 'MTT',
    'partypoker': 'MTT',
    'ggpoker': 'CASH',
    'pokerstars': 'CASH',
};

/**
 * findBestGames(videoContext) → string[] (ordered by match score, top 3)
 *
 * @param {object} videoContext
 * @param {string} videoContext.title        - Video title
 * @param {string} videoContext.source       - Video source (e.g. 'HCL', 'TRITON')
 * @param {string[]|string} videoContext.tags - Tags array or comma-separated string
 * @returns {string[]} Ordered array of training game IDs (best first, max 3)
 */
export function findBestGames(videoContext = {}) {
    const { title = '', source = '', tags = [] } = videoContext;

    // Normalize search text
    const searchText = [
        title,
        Array.isArray(tags) ? tags.join(' ') : tags,
    ].join(' ').toLowerCase();
    // Match complete terms so short tags like IP, HU and EV cannot match
    // unrelated words. A channel name can only boost a topic that already matched.
    const normalize = text => text.replace(/[^a-z0-9%]+/g, ' ').trim();
    const terms = ' ' + normalize(searchText) + ' ';

    // Score all games
    const scores = new Map(); // gameId → score

    for (const rule of KEYWORD_RULES) {
        const matched = rule.keywords.some(kw => terms.includes(' ' + normalize(kw) + ' '));
        if (matched) {
            for (const gameId of rule.gameIds) {
                scores.set(gameId, (scores.get(gameId) || 0) + rule.weight);
            }
        }
    }

    // Boost games in the preferred category for this source
    const preferredCat = SOURCE_CATEGORY_MAP[source] || SOURCE_CATEGORY_MAP[source?.toUpperCase()];
    if (preferredCat) {
        for (const game of getLib()) {
            if (game.category === preferredCat && scores.has(game.id)) {
                scores.set(game.id, (scores.get(game.id) || 0) + 3);
            }
        }
    }

    // Sort by score descending
    const sorted = [...scores.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id);

    // Return top 3 unique results, filtered to valid game IDs
    const validIds = new Set(getLib().map(g => g.id));
    return sorted.filter(id => validIds.has(id) && reviewedGameId(id)).slice(0, 3);
}

/**
 * getVideoContext(queryParams) → object
 * Safely extracts and validates video context from URL query params.
 */
export function getVideoContext(query = {}) {
    return {
        vid: query.vid || null,
        title: (query.title || '').slice(0, 150),
        source: (query.source || '').slice(0, 50),
        tags: query.tags ? String(query.tags).split(',').map(t => t.trim()).filter(Boolean) : [],
        ref: query.ref || null,
    };
}

/**
 * extractCardsFromContext(videoContext) → { hand, board, position, gameType, street }
 * Attempts to parse actual poker cards, positions, and scenario details
 * from video metadata (titles, tags, captions).
 *
 * Card format: Rank(2-9,T,J,Q,K,A) + Suit(c,d,h,s)  e.g. "AcKd"
 */
export function extractCardsFromContext(videoContext = {}) {
    const text = [
        videoContext.title || '',
        videoContext.vid || '',
        Array.isArray(videoContext.tags) ? videoContext.tags.join(' ') : (videoContext.tags || ''),
    ].join(' ');

    // Card pattern: Rank + Suit — case-insensitive
    const CARD_RE = /(?<![a-zA-Z])([2-9TJQKA][cdhs])(?![a-zA-Z])/gi;
    const rawCards = [...text.matchAll(CARD_RE)].map(m =>
        m[1].charAt(0).toUpperCase() + m[1].charAt(1).toLowerCase()
    );
    // Deduplicate while preserving order
    const cards = [...new Set(rawCards)];

    // Position detection
    const POS_RE = /\b(UTG|UTG\+[12]|MP|MP[12]|HJ|CO|BTN|SB|BB)\b/gi;
    const positions = [...text.matchAll(POS_RE)].map(m => m[1].toUpperCase());

    // Game type detection
    const isMTT = /\b(tournament|mtt|tourney|pko|satellite|bounty)\b/i.test(text);
    const isCash = /\b(cash|ring|nlhe?|live cash)\b/i.test(text);

    // Street detection
    const hasRiver = /\briver\b/i.test(text);
    const hasTurn = /\bturn\b/i.test(text);
    const hasFlop = /\bflop\b/i.test(text);
    const hasPreflop = /\bpreflop|pre-flop\b/i.test(text);

    return {
        hand: cards.length >= 2 ? cards.slice(0, 2).join('') : null,       // e.g. "AcKd"
        board: cards.length >= 5 ? cards.slice(2, 7)                        // up to 5 board cards
             : cards.length >= 4 ? cards.slice(2, 6)
             : cards.length >= 3 ? cards.slice(2, 5) : null,
        position: positions[0] || null,
        gameType: isMTT ? 'mtt' : isCash ? 'cash' : null,
        street: hasRiver ? 'river' : hasTurn ? 'turn' : hasFlop ? 'flop'
              : hasPreflop ? 'preflop' : null,
    };
}

/**
 * buildSandboxUrl(videoContext) → string
 * Converts a video context (with optional extracted cards) into a full
 * Virtual Sandbox URL with pre-loaded state.
 *
 * Sandbox accepts: ?h=AcKd&p=BTN&b=Ah,7s,2c&g=cash&s=100
 */
export function buildSandboxUrl(videoContext = {}) {
    const extracted = extractCardsFromContext(videoContext);
    const params = new URLSearchParams();

    // Hand (hero cards)
    if (extracted.hand) params.set('h', extracted.hand);

    // Position
    if (extracted.position) params.set('p', extracted.position);

    // Board cards (comma-separated for sandbox parser)
    if (extracted.board && extracted.board.length > 0) {
        params.set('b', extracted.board.join(','));
    }

    // Game type
    if (extracted.gameType) params.set('g', extracted.gameType);

    // TTS source marker (so sandbox knows this came from Train This Spot)
    params.set('ref', 'train-this-spot');

    const qs = params.toString();
    return `/hub/personal-assistant/sandbox${qs ? '?' + qs : ''}`;
}
