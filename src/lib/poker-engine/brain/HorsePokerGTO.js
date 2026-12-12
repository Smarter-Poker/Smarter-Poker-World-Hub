/**
 * 🐴 HORSE POKER GTO - PioSolver-Integrated AI
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Uses the active solver artifact catalog and memory_charts_gold to make
 * GTO-informed decisions. Each horse has personality traits that affect
 * how they interpret and deviate from solver output.
 * 
 * Tables Used:
 * - active solver catalog: admitted postflop V2 policies only
 * - memory_charts_gold: Preflop/PushFold/Nash charts
 * - horse_personality: GTO traits per horse
 * 
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../../server/serviceRoleKey.js';
import { SolverPolicyService } from '../../../services/SolverPolicyService.js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;

// The browser reads the public charts with the publishable key, by design. The
// server uses its own key or nothing: it never falls back to the anon key
// (2026-12-11, security wave 2), so a missing server key is logged, not hidden.
function brainKey() {
    return typeof window !== 'undefined'
        ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        : serviceRoleKeyOrNull('brain/HorsePokerGTO');
}

let supabase = null;
let solverPolicyService = null;
function getSupabase() {
    const key = supabase ? null : brainKey();
    if (!supabase && SUPABASE_URL && key) {
        supabase = createClient(SUPABASE_URL, key);
    }
    return supabase;
}

function getSolverPolicyService(injected = null) {
    if (injected) return injected;
    const db = getSupabase();
    if (!db) return null;
    if (!solverPolicyService) solverPolicyService = new SolverPolicyService({ db });
    return solverPolicyService;
}

// ═══════════════════════════════════════════════════════════════════════════
// LRU CACHE (Phase 3A #9) — Prevents redundant Supabase queries
// Preflop charts have ~30 unique keys; postflop is more varied but still cacheable
// ═══════════════════════════════════════════════════════════════════════════

const GTO_CACHE_MAX = 200;
const gtoCache = new Map(); // key → { value, accessTime }
let _gtoCacheHits = 0;
let _gtoCacheMisses = 0;

function cacheGet(key) {
    const entry = gtoCache.get(key);
    if (entry) {
        entry.accessTime = Date.now();
        _gtoCacheHits++;
        return entry.value;
    }
    _gtoCacheMisses++;
    return undefined;
}

function cacheSet(key, value) {
    if (gtoCache.size >= GTO_CACHE_MAX) {
        // Evict least recently accessed entry
        let oldestKey = null;
        let oldestTime = Infinity;
        for (const [k, v] of gtoCache) {
            if (v.accessTime < oldestTime) {
                oldestTime = v.accessTime;
                oldestKey = k;
            }
        }
        if (oldestKey) gtoCache.delete(oldestKey);
    }
    gtoCache.set(key, { value, accessTime: Date.now() });
}

/** Get cache statistics for monitoring */
export function getCacheStats() {
    return { size: gtoCache.size, max: GTO_CACHE_MAX, hits: _gtoCacheHits, misses: _gtoCacheMisses };
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

function getHorseHash(profileId) {
    if (!profileId) return 0;
    profileId = String(profileId);
    let hash = 0;
    for (let i = 0; i < profileId.length; i++) {
        hash = ((hash << 5) - hash) + profileId.charCodeAt(i);
        hash = hash & hash;
    }
    return Math.abs(hash);
}

// Card utilities
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS = ['s', 'h', 'd', 'c'];

function parseCard(card) {
    if (!card || typeof card !== 'string' || card.length < 2) {
        return { rank: '2', suit: 'c', value: 0 }; // Safe fallback
    }
    const rank = card[0];
    const suit = card[1].toLowerCase();
    return { rank, suit, value: RANKS.indexOf(rank) };
}

function formatHand(card1, card2) {
    const c1 = parseCard(card1);
    const c2 = parseCard(card2);

    // Always put higher card first
    const [high, low] = c1.value >= c2.value ? [c1, c2] : [c2, c1];

    if (high.rank === low.rank) {
        return `${high.rank}${low.rank}`; // Pair: "AA"
    } else if (high.suit === low.suit) {
        return `${high.rank}${low.rank}s`; // Suited: "AKs"
    } else {
        return `${high.rank}${low.rank}o`; // Offsuit: "AKo"
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// RANGE CONSTRUCTION FROM SOLVER
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get preflop range from memory_charts_gold.
 *
 * Phase 36 (2026-05-06): the original signature took a single chartName
 * string and queried chart_name + chart_grid columns that DON'T EXIST
 * in the actual memory_charts_gold schema (real cols: chart_id,
 * game_type, stack_depth, hero_position, villain_action, hand_matrix).
 * Every call silently returned null. Rewritten to take the schema's
 * real key fields and return the hand_matrix in canonical
 * {push: x, fold: y} object form (Phase 34 normalized format).
 *
 * @param {string|Object} keyOrParams - either legacy chartName string
 *        (parsed as "{position}_Open_{stack}bb_{topology}") or an
 *        object {gameType, heroPosition, stackDepth, villainAction?}.
 * @returns {Object|null} canonical range distribution keyed by hand notation,
 *        or null if no matching policy exists.
 */
export async function getPreflopPolicy(keyOrParams, injectedPolicyService = null) {
    // Accept legacy string form by best-effort parsing for backwards compat
    let gameType, heroPosition, stackDepth, villainAction;
    if (typeof keyOrParams === 'string') {
        // e.g., "BTN_Open_100bb_6Max" → BTN, 100, 6Max-ish (treated as Cash)
        const m = keyOrParams.match(/^([A-Z]+)_[A-Za-z]+_(\d+)bb/i);
        if (!m) return null;
        heroPosition = m[1];
        stackDepth = parseInt(m[2], 10);
        gameType = keyOrParams.includes('Tournament') ? 'Tournament' : 'Cash';
    } else {
        ({ gameType, heroPosition, stackDepth, villainAction } = keyOrParams || {});
    }

    gameType = /tournament|mtt|sng|spin/i.test(String(gameType || '')) ? 'Tournament' : 'Cash';
    heroPosition = String(heroPosition || '').toUpperCase();
    stackDepth = Number(stackDepth);
    villainAction = villainAction || (heroPosition === 'BB' ? 'sb_push' : 'fold_to_hero');
    if (!Number.isFinite(stackDepth) || stackDepth <= 0) return null;
    if (villainAction === 'sb_push' && heroPosition !== 'BB') return null;
    if (villainAction === 'fold_to_hero' && !['UTG', 'MP', 'CO', 'BTN', 'SB'].includes(heroPosition)) {
        return null;
    }

    const cacheKey = `preflop-policy:${gameType}:${heroPosition}:${stackDepth}:${villainAction}`;
    if (!injectedPolicyService) {
        const cached = cacheGet(cacheKey);
        if (cached !== undefined) return cached;
    }

    const policyService = getSolverPolicyService(injectedPolicyService);
    if (!policyService) return null;
    try {
        const rows = await policyService.readChartRows({
            gameType,
            heroPosition,
            villainAction,
            minStackDepth: Math.max(2, stackDepth - 5),
            maxStackDepth: stackDepth + 5,
            limit: 50,
        });
        const chart = [...rows].sort((left, right) =>
            Math.abs(Number(left.stack_depth) - stackDepth) - Math.abs(Number(right.stack_depth) - stackDepth)
            || String(left.chart_id || '').localeCompare(String(right.chart_id || ''))
        )[0];
        if (!chart) return null;
        const answer = policyService.answerFromChart(chart, {}, {
            mode: 'aggregate',
            approximatedDimensions: Number(chart.stack_depth) === stackDepth ? [] : ['stackDepth'],
            fallbackReason: Number(chart.stack_depth) === stackDepth ? null : 'nearest_chart_stack_depth',
        });
        const envelope = policyService.consumerEnvelope(answer, 'horse-poker-gto');
        if (!injectedPolicyService) cacheSet(cacheKey, envelope);
        return envelope;
    } catch {
        return null;
    }
}

export async function getPreflopRange(keyOrParams, injectedPolicyService = null) {
    const policy = await getPreflopPolicy(keyOrParams, injectedPolicyService);
    return policy?.rangeDistribution || null;
}

/**
 * Resolve a postflop state through the canonical solver-policy gateway.
 * @param {Object} params - Query parameters
 * @returns {Object|null} canonical consumer policy envelope, or null when
 *        the warehouse cannot support the supplied decision state
 */
export async function getPostflopStrategy(params, injectedPolicyService = null) {
    const { board, street, stackDepth, gameType, topology, mode } = params;

    // Check cache first (Phase 3A #9)
    const cacheKey = `postflop:${street}:${stackDepth}:${gameType}:${topology}:${mode}:${JSON.stringify({
        board: board || [],
        holding: params.holeCards || [],
        position: params.position || null,
        players: params.players || [],
        legalActions: params.legalActions || [],
    })}`;
    if (!injectedPolicyService) {
        const cached = cacheGet(cacheKey);
        if (cached !== undefined) return cached;
    }
    const policyService = getSolverPolicyService(injectedPolicyService);
    if (!policyService) return null;

    const tournament = /tournament|mtt|sng|spin/i.test(String(gameType || ''));
    const topologyKey = String(topology || '').toLowerCase().replace(/[^0-9a-z]/g, '');
    const gameTypes = tournament
        ? [
            `mtt_${topologyKey || '6max'}_${String(mode).toLowerCase() === 'icm' ? 'icm' : 'chipev'}`,
            'mtt_6max_icm', 'mtt_9max_icm', 'mtt_6max_chipev', 'mtt_9max_chipev',
          ]
        : ['hu_cash', 'postflop_complete'];
    const legalActions = (params.legalActions || []).map((entry) => ({
        action: entry.type || entry.action,
        minChips: entry.minAmount ?? null,
        maxChips: entry.maxAmount ?? null,
        exactChips: entry.amount ?? entry.callAmount ?? null,
        allIn: (entry.type || entry.action) === 'all_in',
    }));
    const key = policyService.createKey({
        variant: 'nlh',
        bettingStructure: 'no_limit',
        tableSize: Number.isInteger(params.numPlayers) ? params.numPlayers : null,
        positions: {
            hero: params.position,
            villains: (params.players || [])
                .filter((player) => !player.folded && player.position !== params.position)
                .map((player) => player.position),
        },
        stackVector: (params.players || []).map((player, seat) => ({
            seat,
            position: player.position,
            stackChips: player.stack,
            stackBb: Number.isFinite(player.stack) && Number(params.bb) > 0 ? player.stack / params.bb : null,
            committedChips: player.invested || 0,
            active: !player.folded,
            allIn: player.allIn === true,
        })),
        blinds: { bigBlind: params.bb, complete: false },
        rake: { complete: false },
        tournamentUtility: { mode: tournament ? (String(mode).toLowerCase() || 'unknown') : 'cash', complete: false },
        payouts: [],
        bounties: [],
        street: String(street || '').toLowerCase(),
        board: board || [],
        holding: params.holeCards || [],
        publicActionHistory: { complete: false, actions: [] },
        legalActions,
        sidePotEligibility: { complete: false, pots: [] },
    });
    try {
        const { answer } = await policyService.resolve({
            key,
            gameTypes: [...new Set(gameTypes)],
            mode: 'holding',
            allowBoardApproximation: false,
            allowStackApproximation: false,
            allowStateApproximation: false,
        });
        const envelope = policyService.consumerEnvelope(answer, 'horse-poker-gto');
        if (!injectedPolicyService) cacheSet(cacheKey, envelope);
        return envelope;
    } catch {
        return null;
    }
}

/**
 * Build opponent range based on their actions
 * @param {Array} actions - List of opponent actions
 * @param {string} position - Opponent position
 * @returns {Object} Estimated range
 */
export function constructOpponentRange(actions, position) {
    if (!Array.isArray(actions)) actions = [];
    let rangeWidth = 100; // Start with 100% of hands
    let rangeStrength = 'balanced';

    for (const action of actions) {
        switch (action.type) {
            case 'raise':
                rangeWidth *= 0.6; // Raising narrows range
                rangeStrength = 'strong';
                break;
            case 'call':
                rangeWidth *= 0.8; // Calling is wider
                rangeStrength = 'capped'; // No premium hands
                break;
            case 'check':
                rangeStrength = 'weak_or_trapping';
                break;
            case 'bet':
                rangeWidth *= 0.7;
                rangeStrength = action.size > 0.75 ? 'polarized' : 'merged';
                break;
        }
    }

    return {
        estimatedWidth: Math.max(5, rangeWidth),
        strength: rangeStrength,
        position,
        actionsObserved: actions.length
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// BLOCKER AWARENESS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Calculate blocker effects
 * @param {Array} holeCards - Hero's hole cards
 * @param {Array} board - Board cards
 * @returns {Object} Blocker analysis
 */
export function analyzeBlockers(holeCards, board) {
    if (!Array.isArray(holeCards)) holeCards = [];
    if (!Array.isArray(board)) board = [];
    if (holeCards.length === 0 && board.length === 0) {
        return {
            blocksNutFlush: false,
            blocksNutStraight: false,
            blocksTopSet: false,
            blocksSets: false,
            blocksOverpairs: [],
            bluffValue: 0,
            blockerScore: 0,
        };
    }
    const allCards = [...holeCards, ...board].map(parseCard);
    const heroCards = holeCards.map(parseCard);
    const boardCards = board.map(parseCard);

    // Check for key blockers
    const blockers = {
        blocksNutFlush: false,
        blocksNutStraight: false,
        blocksTopSet: false,
        blocksSets: false,
        blocksOverpairs: [],
        bluffValue: 0,
        blockerScore: 0,
    };

    if (boardCards.length === 0) {
        return blockers;
    }

    // Check flush blockers (3+ cards of a suit across board/hand or 2+ on board with Hero Ace of that suit)
    const boardSuitCounts = {};
    for (const card of boardCards) {
        boardSuitCounts[card.suit] = (boardSuitCounts[card.suit] || 0) + 1;
    }
    const suitCounts = {};
    for (const card of allCards) {
        suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
    }

    for (const suit of SUITS) {
        if (suitCounts[suit] >= 3 || (boardSuitCounts[suit] >= 2 && heroCards.some(c => c.rank === 'A' && c.suit === suit))) {
            const heroHasAce = heroCards.some(c => c.rank === 'A' && c.suit === suit);
            if (heroHasAce) {
                blockers.blocksNutFlush = true;
                blockers.bluffValue += 15;
            }
        }
    }

    // Check if we block overpairs and top set
    const boardHighCard = Math.max(...boardCards.map(c => c.value));
    for (const card of heroCards) {
        if (card.value > boardHighCard) {
            blockers.blocksOverpairs.push(card.rank);
            blockers.bluffValue += 5;
        }
    }

    // Check set blockers (top board rank or any board rank)
    const boardRanks = boardCards.map(c => c.rank);
    const topBoardRank = RANKS[boardHighCard];
    for (const card of heroCards) {
        if (boardRanks.includes(card.rank)) {
            blockers.blocksSets = true;
            if (card.rank === topBoardRank) {
                blockers.blocksTopSet = true;
                blockers.bluffValue += 10;
            } else {
                blockers.bluffValue += 5;
            }
        }
    }

    // Check nut straight blockers when board has 3+ connected/semi-connected ranks in a 5-card window
    if (boardCards.length >= 3) {
        const uniqueBoardVals = [...new Set(boardCards.map(c => c.value))];
        if (uniqueBoardVals.includes(12)) uniqueBoardVals.push(-1); // wheel Ace
        const heroVals = new Set(heroCards.map(c => c.value));
        for (let high = 12; high >= 3; high--) {
            const windowVals = [high - 4, high - 3, high - 2, high - 1, high];
            const boardInWindow = windowVals.filter(v => uniqueBoardVals.includes(v));
            if (boardInWindow.length >= 3) {
                const missingVals = windowVals.filter(v => !uniqueBoardVals.includes(v));
                const blocksWindowTop = missingVals.length > 0
                    ? missingVals.some(v => heroVals.has(v === -1 ? 12 : v))
                    : heroVals.has(high);
                if (blocksWindowTop) {
                    blockers.blocksNutStraight = true;
                    blockers.bluffValue += 10;
                }
                break;
            }
        }
    }

    blockers.blockerScore = blockers.bluffValue;
    return blockers;
}

// ═══════════════════════════════════════════════════════════════════════════
// BOARD TEXTURE READING
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Analyze board texture
 * @param {Array} board - Board cards
 * @returns {Object} Texture analysis
 */
export function analyzeBoardTexture(board) {
    if (!Array.isArray(board) || board.length === 0) return { texture: 'unknown', flush: false, straight: false, paired: false, highCard: 0, connectivity: 0 };
    const cards = board.map(parseCard);

    // Suit analysis
    const suitCounts = {};
    for (const card of cards) {
        suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
    }
    const maxSuitCount = Math.max(...Object.values(suitCounts || {}));

    // Rank analysis
    const ranks = cards.map(c => c.value).sort((a, b) => b - a);
    const gaps = [];
    for (let i = 0; i < ranks.length - 1; i++) {
        gaps.push(ranks[i] - ranks[i + 1]);
    }
    const avgGap = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;

    // High card info
    const highCard = ranks[0];
    const hasAce = highCard === 12;
    const hasFaceCards = ranks.some(r => r >= 9);

    // Determine texture type
    let texture, connectedness, flushPossibility;

    // Flush analysis
    if (maxSuitCount >= 4) flushPossibility = 'complete';
    else if (maxSuitCount === 3) flushPossibility = 'draw';
    else if (maxSuitCount === 2) flushPossibility = 'backdoor';
    else flushPossibility = 'rainbow';

    // Connectedness
    if (avgGap <= 1.5) connectedness = 'connected';
    else if (avgGap <= 3) connectedness = 'semi-connected';
    else connectedness = 'disconnected';

    // Overall texture
    if (flushPossibility === 'complete' || (flushPossibility === 'draw' && connectedness === 'connected')) {
        texture = 'wet';
    } else if (flushPossibility === 'rainbow' && connectedness === 'disconnected') {
        texture = 'dry';
    } else {
        texture = 'medium';
    }

    return {
        texture,
        connectedness,
        flushPossibility,
        highCard: RANKS[highCard],
        hasAce,
        hasFaceCards,
        pairOnBoard: new Set(ranks).size !== ranks.length,
        // Strategy implications
        cbetFrequency: texture === 'dry' ? 0.75 : texture === 'wet' ? 0.45 : 0.60,
        checkRaiseFrequency: texture === 'wet' ? 0.15 : 0.08
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// POSITION-BASED RANGES
// ═══════════════════════════════════════════════════════════════════════════

const POSITION_RANGES = {
    'UTG': { openingWidth: 12, defendWidth: 0 },
    'UTG+1': { openingWidth: 14, defendWidth: 0 },
    'MP': { openingWidth: 18, defendWidth: 0 },
    'LJ': { openingWidth: 22, defendWidth: 0 },
    'HJ': { openingWidth: 26, defendWidth: 0 },
    'CO': { openingWidth: 32, defendWidth: 8 },
    'BTN': { openingWidth: 45, defendWidth: 18 },
    'SB': { openingWidth: 40, defendWidth: 25 },
    'BB': { openingWidth: 0, defendWidth: 40 }
};

/**
 * Get position-adjusted range width
 * @param {string} position - Player position
 * @param {string} scenario - 'opening' or 'defending'
 * @param {string} profileId - Horse ID for personality adjustment
 * @returns {number} Range width percentage
 */
export function getPositionRange(position, scenario, profileId = null) {
    const baseRange = POSITION_RANGES[position] || { openingWidth: 20, defendWidth: 15 };
    let width = scenario === 'opening' ? baseRange.openingWidth : baseRange.defendWidth;

    // Apply personality adjustment if provided
    if (profileId) {
        const hash = getHorseHash(profileId);
        const adjustment = (hash % 10) - 5; // -5 to +4 adjustment
        width = Math.max(5, Math.min(60, width + adjustment));
    }

    return width;
}

// ═══════════════════════════════════════════════════════════════════════════
// BET SIZING FROM SOLVER
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get solver-recommended bet size
 * @param {Object} strategyData - From the admitted solver policy service
 * @param {string} hand - Hand string (e.g., "AKs")
 * @returns {Object} Sizing recommendation
 */
export function getSolverSizing(strategyData, hand) {
    if (!strategyData?.strategy_matrix?.[hand]) {
        return { size: 0.66, confidence: 'default' };
    }

    const handData = strategyData.strategy_matrix[hand];
    const raiseAction = handData.actions?.Raise || handData.actions?.Bet;

    if (!raiseAction) {
        return { size: 0.66, confidence: 'no_raise_action' };
    }

    // Parse size string (e.g., "66%", "75%", "150%")
    const sizeStr = raiseAction.size || '66%';
    const size = parseFloat(sizeStr) / 100;

    return {
        size,
        frequency: raiseAction.freq,
        ev: raiseAction.ev,
        confidence: 'solver'
    };
}

/**
 * Get sizing tell pattern for a horse
 * @param {string} profileId - Horse ID
 * @returns {Object} Sizing tell behavior
 */
export function getSizingTell(profileId) {
    const hash = getHorseHash(profileId);
    const patterns = [
        { type: 'balanced', valueSize: 0.66, bluffSize: 0.66, hasTell: false },
        { type: 'big_value', valueSize: 0.85, bluffSize: 0.50, hasTell: true },
        { type: 'small_value', valueSize: 0.50, bluffSize: 0.75, hasTell: true },
        { type: 'polarized', valueSize: 1.0, bluffSize: 1.0, hasTell: false },
        { type: 'merged', valueSize: 0.33, bluffSize: 0.33, hasTell: false }
    ];

    return patterns[hash % patterns.length];
}

/**
 * Calculate pot geometry for river jam
 * @param {number} potSize - Current pot
 * @param {number} effectiveStack - Effective stack
 * @param {string} street - Current street
 * @returns {Object} Sizing strategy for geometric sizing
 */
export function calculatePotGeometry(potSize, effectiveStack, street) {
    if (typeof potSize !== 'number' || !isFinite(potSize) || potSize <= 0) potSize = 1;
    if (typeof effectiveStack !== 'number' || !isFinite(effectiveStack) || effectiveStack <= 0) effectiveStack = 1;
    const spr = effectiveStack / potSize;

    // Streets remaining (case-insensitive for 'flop'/'Flop', 'turn'/'Turn', 'river'/'River')
    const normalizedStreet = String(street || '').trim().toLowerCase();
    const streetsLeft = normalizedStreet === 'flop' ? 3 : normalizedStreet === 'turn' ? 2 : 1;

    // Calculate geometric sizing to get stacks in by river
    // Formula: (1 + size)^streets = (stack + pot) / pot
    const targetRatio = (effectiveStack + potSize) / potSize;
    const geometricMultiplier = Math.pow(targetRatio, 1 / streetsLeft);
    const geometricSize = geometricMultiplier - 1;

    return {
        spr,
        streetsLeft,
        geometricSize: Math.min(2.0, Math.max(0.25, geometricSize)),
        canJamRiver: spr <= 3,
        strategy: spr > 6 ? 'slow_build' : spr > 3 ? 'geometric' : 'commit_now'
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// ICM & TOURNAMENT AWARENESS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get ICM adjustment factor
 * @param {Object} tourneyState - Tournament state
 * @param {string} profileId - Horse ID
 * @returns {Object} ICM adjustments
 */
export function getICMAdjustment(tourneyState, profileId) {
    const { playersRemaining, payJump, avgStack, heroStack, bubbleDistance } = tourneyState;

    // Calculate ICM pressure
    let icmPressure = 0;

    // Bubble pressure
    if (bubbleDistance !== undefined && bubbleDistance <= 5) {
        icmPressure += (6 - bubbleDistance) * 0.1;
    }

    // Pay jump pressure
    if (payJump && payJump > heroStack * 0.1) {
        icmPressure += 0.2;
    }

    // Stack size relative pressure
    const stackRelative = heroStack / avgStack;
    if (stackRelative > 1.5) {
        icmPressure += 0.15; // Big stack should avoid marginal spots
    } else if (stackRelative < 0.5) {
        icmPressure -= 0.1; // Short stack should take chances
    }

    // Apply personality (some horses ignore ICM)
    const hash = getHorseHash(profileId);
    const icmIgnoreChance = (hash % 20) / 100; // 0-19% chance to ignore

    if (Math.random() < icmIgnoreChance) {
        icmPressure = 0;
    }

    return {
        icmPressure: Math.min(0.5, Math.max(-0.2, icmPressure)),
        rangeAdjustment: 1 - (icmPressure * 0.3),
        bluffAdjustment: 1 - (icmPressure * 0.5),
        callAdjustment: 1 - (icmPressure * 0.4),
        strategy: icmPressure > 0.3 ? 'survival' : icmPressure > 0.1 ? 'cautious' : 'standard'
    };
}

/**
 * Get stack-depth strategy adjustment
 * @param {number} stackBB - Stack in big blinds
 * @returns {Object} Strategy mode
 */
export function getStackDepthStrategy(stackBB) {
    if (stackBB <= 10) {
        return {
            mode: 'push_fold',
            openStrategy: 'jam_only',
            defendStrategy: 'call_or_fold',
            playPostflop: false
        };
    }

    if (stackBB <= 20) {
        return {
            mode: 'short_stack',
            openStrategy: 'raise_or_jam',
            defendStrategy: 'tight_3bet_or_fold',
            playPostflop: true,
            floatFrequency: 0.05
        };
    }

    if (stackBB <= 40) {
        return {
            mode: 'medium_stack',
            openStrategy: 'standard_raise',
            defendStrategy: 'balanced_3bet',
            playPostflop: true,
            floatFrequency: 0.12
        };
    }

    return {
        mode: 'deep_stack',
        openStrategy: 'full_range',
        defendStrategy: 'wide_3bet_4bet',
        playPostflop: true,
        floatFrequency: 0.20
    };
}

/**
 * Get blind stealing frequency adjustment
 * @param {number} blindLevel - Current blind level
 * @param {number} avgStack - Average stack
 * @returns {Object} Stealing adjustments
 */
export function getBlindPressure(blindLevel, avgStack) {
    if (typeof blindLevel !== 'number' || !isFinite(blindLevel) || blindLevel <= 0) blindLevel = 1;
    if (typeof avgStack !== 'number' || !isFinite(avgStack) || avgStack <= 0) avgStack = 1;
    const avgBB = avgStack / blindLevel;

    if (avgBB > 50) {
        return {
            stealFrequency: 1.0,
            reStealFrequency: 1.0,
            mode: 'early_stage'
        };
    }

    if (avgBB > 25) {
        return {
            stealFrequency: 1.2,
            reStealFrequency: 1.3,
            mode: 'middle_stage'
        };
    }

    return {
        stealFrequency: 1.5,
        reStealFrequency: 1.6,
        mode: 'late_stage'
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// SESSION & META-GAME DYNAMICS
// ═══════════════════════════════════════════════════════════════════════════

// Session tracking
const sessionHistory = new Map();

/**
 * Record session action
 * @param {string} profileId - Horse ID
 * @param {string} action - Action taken
 * @param {number} result - BB won/lost
 */
export function recordSessionAction(profileId, action, result) {
    const session = sessionHistory.get(profileId) || {
        startTime: Date.now(),
        actions: [],
        handsPlayed: 0,
        totalResult: 0,
        recentPots: []
    };

    session.actions.push({ action, result, time: Date.now() });
    session.handsPlayed++;
    session.totalResult += result;
    session.recentPots.push(result);
    if (session.recentPots.length > 20) session.recentPots.shift();

    sessionHistory.set(profileId, session);
}

/**
 * Get session-based strategy adjustment
 * @param {string} profileId - Horse ID
 * @returns {Object} Session adjustments
 */
export function getSessionAdjustment(profileId) {
    const session = sessionHistory.get(profileId);
    if (!session) {
        return { adjustment: 'standard', modifier: 1.0 };
    }

    const sessionMinutes = (Date.now() - session.startTime) / (1000 * 60);

    // First 30 minutes: tighter/observing
    if (sessionMinutes < 30) {
        return {
            adjustment: 'early_session',
            rangeModifier: 0.9,
            bluffModifier: 0.8,
            reason: 'Still observing table dynamics'
        };
    }

    // After 2 hours: potentially fatigued
    if (sessionMinutes > 120) {
        return {
            adjustment: 'late_session',
            rangeModifier: 0.95,
            bluffModifier: 0.9,
            reason: 'Session fatigue, playing tighter'
        };
    }

    // Running hot
    if (session.totalResult > 10) {
        return {
            adjustment: 'running_hot',
            rangeModifier: 1.0,
            bluffModifier: 0.85,
            reason: 'Protecting winnings'
        };
    }

    // Running cold
    if (session.totalResult < -10) {
        return {
            adjustment: 'running_cold',
            rangeModifier: 1.05,
            bluffModifier: 1.1,
            reason: 'Trying to get unstuck'
        };
    }

    return { adjustment: 'mid_session', rangeModifier: 1.0, bluffModifier: 1.0 };
}

/**
 * Analyze table dynamics
 * @param {Array} tableStats - Stats for each player at table
 * @returns {Object} Table dynamics assessment
 */
export function analyzeTableDynamics(tableStats) {
    if (!tableStats || tableStats.length === 0) {
        return { tableType: 'unknown', adjustment: 1.0 };
    }

    const avgVPIP = tableStats.reduce((sum, p) => sum + (p.vpip || 25), 0) / tableStats.length;
    const avgPFR = tableStats.reduce((sum, p) => sum + (p.pfr || 15), 0) / tableStats.length;

    if (avgVPIP > 35) {
        return {
            tableType: 'loose',
            adjustment: 0.85, // Tighten up, value hands more
            bluffAdjustment: 0.7, // Bluff less
            isoRaiseMore: true
        };
    }

    if (avgVPIP < 20) {
        return {
            tableType: 'tight',
            adjustment: 1.15, // Widen up
            bluffAdjustment: 1.3, // Bluff more
            stealMore: true
        };
    }

    if (avgPFR > 20) {
        return {
            tableType: 'aggressive',
            adjustment: 0.9,
            threeBetLight: true,
            trapMore: true
        };
    }

    return {
        tableType: 'balanced',
        adjustment: 1.0,
        bluffAdjustment: 1.0
    };
}

/**
 * Get heat check (cooldown after winning streak)
 * @param {string} profileId - Horse ID
 * @returns {Object} Heat check status
 */
export function getHeatCheck(profileId) {
    const session = sessionHistory.get(profileId);
    if (!session || session.recentPots.length < 3) {
        return { isHot: false, cooldownActive: false };
    }

    // Check last 5 pots
    const last5 = session.recentPots.slice(-5);
    const wins = last5.filter(r => r > 0).length;

    if (wins >= 4) {
        // Won 4+ of last 5 - apply cooldown
        return {
            isHot: true,
            cooldownActive: true,
            rangeAdjustment: 0.85,
            reason: 'Hot streak - tightening to protect'
        };
    }

    const losses = last5.filter(r => r < 0).length;
    if (losses >= 4) {
        return {
            isHot: false,
            coldStreak: true,
            rangeAdjustment: 0.9,
            reason: 'Cold streak - playing careful'
        };
    }

    return { isHot: false, cooldownActive: false };
}

// ═══════════════════════════════════════════════════════════════════════════
// MASTER DECISION FUNCTION (GTO-INTEGRATED)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Make GTO-informed decision using PioSolver data
 * @param {string} profileId - Horse ID
 * @param {Object} gameState - Current game state
 * @returns {Object} Decision with action, sizing, and reasoning
 */
export async function makeGTODecision(profileId, gameState, injectedPolicyService = null) {
    const {
        holeCards = [],
        board = [],
        street = 'Preflop',
        position,
        stackBB,
        potSize,
        gameType = 'Cash',
        topology = '6-Max',
        mode = 'ChipEV',
        tourneyState = null,
        players = [],
        legalActions = [],
        currentBet = 0,
        bb = 2,
    } = gameState || {};

    if (holeCards.length < 2) {
        return { action: null, sizing: 0, hand: null, reasoning: { solverBased: false, noData: true } };
    }
    const hand = formatHand(holeCards[0], holeCards[1]);
    const normalizedStreet = String(street).toLowerCase();
    const normalizedPosition = String(position || '').toUpperCase();
    const normalizedPlayers = players.map((player) => ({
        ...player,
        position: String(player.position || '').toUpperCase(),
    }));
    const activeOpponents = normalizedPlayers.filter(
        (player) => String(player.id) !== String(profileId) && !player.folded
    );
    const hasLiveSeatProof = normalizedPlayers.some(
        (player) => String(player.id) === String(profileId) && !player.folded
    ) && activeOpponents.length > 0;

    let solverPolicy = null;
    if (board.length === 0 && normalizedStreet === 'preflop') {
        const openChartEligible =
            hasLiveSeatProof &&
            Number(stackBB) > 0 &&
            Number(stackBB) <= 15 &&
            ['UTG', 'MP', 'CO', 'BTN', 'SB'].includes(normalizedPosition) &&
            Number(currentBet) <= Number(bb) &&
            !activeOpponents.some(
                (player) => !['SB', 'BB'].includes(player.position) && Number(player.invested) > 0
            );
        const sbOpponent = activeOpponents.length === 1 ? activeOpponents[0] : null;
        const bbVsSbJamEligible =
            hasLiveSeatProof &&
            normalizedPosition === 'BB' &&
            sbOpponent?.position === 'SB' &&
            sbOpponent?.allIn === true &&
            Number(currentBet) > Number(bb) &&
            Number(bb) > 0 &&
            Number(currentBet) / Number(bb) <= 25 &&
            legalActions.some((entry) => ['call', 'all_in'].includes(entry.type || entry.action));

        if (openChartEligible || bbVsSbJamEligible) {
            solverPolicy = await getPreflopPolicy({
                gameType,
                heroPosition: normalizedPosition,
                stackDepth: bbVsSbJamEligible ? Number(currentBet) / Number(bb) : Number(stackBB),
                villainAction: bbVsSbJamEligible ? 'sb_push' : 'fold_to_hero',
            }, injectedPolicyService);
        }
    } else if (board.length >= 3) {
        solverPolicy = await getPostflopStrategy({
            board,
            holeCards,
            street: normalizedStreet,
            stackDepth: Number(stackBB),
            gameType,
            topology,
            mode,
            position: normalizedPosition,
            players: normalizedPlayers,
            legalActions,
            numPlayers: normalizedPlayers.filter((player) => !player.folded).length || null,
            bb,
        }, injectedPolicyService);
        // Current warehouse rows do not contain a verified full decision key.
        // A derived/approximated policy is evidence, not action-clock authority.
        if (solverPolicy?.kind !== 'exact' || solverPolicy?.qualitySeal !== 'SOLVER_EXACT') {
            solverPolicy = null;
        }
    }

    const texture = board.length >= 3 ? analyzeBoardTexture(board) : null;
    const blockers = board.length >= 3 ? analyzeBlockers(holeCards, board) : null;
    const stackStrategy = getStackDepthStrategy(Number(stackBB));
    const sessionAdjust = getSessionAdjustment(profileId);
    const heatCheck = getHeatCheck(profileId);
    const icmAdjust = tourneyState ? getICMAdjustment(tourneyState, profileId) : null;

    let selectedAction = null;
    let solverFreq = null;
    if (solverPolicy) {
        const frequencies = solverPolicy.rangeDistribution?.[hand] || solverPolicy.distribution || {};
        const candidates = solverPolicy.actions
            .filter((action) => action.legal && Number(frequencies[action.id]) > 0)
            .map((action) => ({ action, frequency: Number(frequencies[action.id]) }));
        const total = candidates.reduce((sum, candidate) => sum + candidate.frequency, 0);
        if (total > 0) {
            let roll = Math.random() * total;
            selectedAction = candidates[candidates.length - 1].action;
            solverFreq = candidates[candidates.length - 1].frequency / total;
            for (const candidate of candidates) {
                roll -= candidate.frequency;
                if (roll <= 0) {
                    selectedAction = candidate.action;
                    solverFreq = candidate.frequency / total;
                    break;
                }
            }
        }
    }

    const actionNames = {
        fold: 'Fold',
        check: 'Check',
        call: 'Call',
        bet: 'Bet',
        raise: 'Raise',
        all_in: 'All-In',
    };
    let finalAction = selectedAction ? actionNames[selectedAction.family] : null;
    if (!finalAction) {
        return {
            action: null,
            sizing: 0,
            hand,
            reasoning: { solverBased: false, noData: true },
        };
    }

    if (icmAdjust && icmAdjust.icmPressure > 0.2 && finalAction === 'Raise') {
        if (Math.random() < icmAdjust.icmPressure) finalAction = 'Call';
    }
    if (heatCheck.cooldownActive && finalAction === 'Raise') {
        if (Math.random() < 0.3) finalAction = 'Call';
    }

    let sizing = 0;
    if (finalAction === 'Raise' || finalAction === 'Bet') {
        sizing = Number.isFinite(selectedAction?.size?.potFraction)
            ? selectedAction.size.potFraction
            : calculatePotGeometry(Number(potSize), Number(stackBB), street).geometricSize;
        const sizingTell = getSizingTell(profileId);
        if (sizingTell.hasTell && Math.random() < 0.3) {
            sizing = blockers?.bluffValue > 10 ? sizingTell.bluffSize : sizingTell.valueSize;
        }
    }

    return {
        action: finalAction,
        sizing: Math.round(sizing * 100) / 100,
        hand,
        reasoning: {
            solverBased: true,
            policyKind: solverPolicy.kind,
            qualitySeal: solverPolicy.qualitySeal,
            sourceArtifact: solverPolicy.sourceArtifact?.scenarioHash || null,
            solverFrequency: solverFreq,
            texture: texture?.texture,
            blockerValue: blockers?.bluffValue || 0,
            icmPressure: icmAdjust?.icmPressure || 0,
            stackMode: stackStrategy.mode,
            sessionAdjustment: sessionAdjust.adjustment,
        },
    };
}

export default {
    // Range Construction
    getPreflopPolicy,
    getPreflopRange,
    getPostflopStrategy,
    constructOpponentRange,

    // Blockers
    analyzeBlockers,

    // Board Texture
    analyzeBoardTexture,

    // Position
    getPositionRange,
    POSITION_RANGES,

    // Bet Sizing
    getSolverSizing,
    getSizingTell,
    calculatePotGeometry,

    // Tournament/ICM
    getICMAdjustment,
    getStackDepthStrategy,
    getBlindPressure,

    // Session/Meta
    recordSessionAction,
    getSessionAdjustment,
    analyzeTableDynamics,
    getHeatCheck,

    // Master Decision
    makeGTODecision,

    // Utilities
    formatHand,
    parseCard
};
