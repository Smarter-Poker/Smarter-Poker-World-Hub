/**
 * POT MATH — what the felt says is in the middle.
 * ---------------------------------------------------------------------------
 * Split out of UniversalDynamicTable so it can be asserted directly by
 * scripts/preflop-pot-check.js without booting React. The chip stacks drawn in
 * front of each seat and the POT pill in the centre of the felt MUST be
 * computed from the same source, or the table contradicts itself: chips saying
 * a villain bet 2.5bb while the pill says the pot is 1.5bb.
 */

/** Pio v31 records the street-opening pot and stacks separately from bets
 * already on the felt. Only its two postflop players have seat-mapped stacks.
 */
export function solverFeltAmounts(scenario) {
    if (scenario?.solverTableExplicit !== true) return null;
    const { pot, heroStack, villainStack, heroCommittedTotal, villainCommittedTotal, toCall } = scenario;
    if (![pot, heroStack, villainStack, heroCommittedTotal, villainCommittedTotal, toCall]
        .every(value => Number.isFinite(value) && value >= 0) || pot <= 0
        || heroCommittedTotal > heroStack || villainCommittedTotal > villainStack) return null;
    const round = value => Math.round(value * 1e6) / 1e6;
    return {
        centerPot: pot,
        livePot: round(pot + heroCommittedTotal + villainCommittedTotal),
        heroBehind: round(heroStack - heroCommittedTotal),
        villainBehind: round(villainStack - villainCommittedTotal),
        toCall,
    };
}

/** The blind a seat posts before anyone acts, in big blinds. */
function postedBlind(name) {
    const n = String(name || '').toUpperCase();
    if (n === 'SB' || n === 'BTN/SB') return 0.5;
    if (n === 'BB') return 1;
    return 0;
}

/** The money a single recorded action puts in front of a seat, in big blinds. */
function amountOf(entry) {
    const act = String((entry && entry.action) || '').toLowerCase();
    // A fold or a check adds nothing of its own. It does NOT retract what the
    // same seat already put in -- that is why this is a per-entry amount and
    // the caller takes a maximum rather than a last-entry-wins.
    if (act.includes('fold') || act.includes('check')) return 0;
    const raw = entry.amount != null ? entry.amount : (entry.size != null ? entry.size : entry.bb);
    if (typeof raw === 'number' && isFinite(raw)) return raw;
    const m = String((entry && entry.action) || '').match(/(\d+(?:\.\d+)?)/);
    if (m) return parseFloat(m[1]);
    return 0;
}

/**
 * Money seat `seat` has pushed in front of it, in big blinds.
 *
 * Order of truth: an explicit numeric amount on the recorded action, then the
 * first number in the action text ("RAISE 3BB" -> 3), then the posted blind.
 *
 * Amounts on an action are TOTALS-TO, the way a poker log writes them ("raise
 * to 8"), so a seat's contribution on the street is the LARGEST amount it has
 * been recorded at -- not the first one. Reading only the first entry (the old
 * `.find`) understated three real shapes and, because computeDisplayPot sums
 * this same function, pushed each error straight into the POT pill:
 *
 *   - open then call a 3-bet: [{UTG,'RAISE',2.5},{UTG,'CALL',8}] read as 2.5
 *   - check then bet on the same street: [{BB,'CHECK'},{BB,'BET',4}] read as 0
 *   - a blind that later acts: the blind was dropped entirely, because the
 *     posted-blind branch only ran for a seat with NO entry at all
 *
 * The posted blind is a FLOOR, not an addend: a small blind called to 3 has 3
 * in front of it, not 3.5, because the 0.5 it posted counts toward the 3. The
 * floor still applies to a blind that folds -- a posted blind is dead money
 * that stays in the middle, so leaving it out understated the pot.
 */
export function committedFor(seat, actionHistory, isPreflop) {
    const name = (seat && seat.name) || '';
    const upper = name.toUpperCase();
    let committed = 0;
    let sawEntry = false;
    for (const a of actionHistory || []) {
        if (!a || String(a.position || '').toUpperCase() !== upper) continue;
        sawEntry = true;
        const v = amountOf(a);
        if (v > committed) committed = v;
    }
    if (isPreflop) {
        const blind = postedBlind(upper);
        if (blind > committed) committed = blind;
    }
    return sawEntry || committed > 0 ? committed : 0;
}

/**
 * Total committed across every seat, in big blinds.
 */
export function totalCommitted(seats, actionHistory, isPreflop) {
    return (seats || []).reduce(
        (sum, seat) => sum + committedFor(seat, actionHistory, isPreflop),
        0
    );
}

/** Standard tournament Big Blind Ante in big blinds (100% of tournament hands). */
export const TOURNAMENT_BB_ANTE = 1;

/**
 * Determine whether a Training spot is a tournament (MTT / SNG / Spins / ICM / PKO)
 * where a 1 BB Big Blind Ante is ALWAYS posted into the starting pot.
 */
export function isTournamentPotContext({
    gameType = '',
    format = '',
    gameId = '',
    scenario = null,
    gameTitle = '',
} = {}) {
    const gt = String(gameType || '').trim().toLowerCase();
    const fmt = String(format || '').trim().toLowerCase();
    const gid = String(gameId || '').trim().toLowerCase();
    const scenFmt = String(scenario?.format || scenario?.gameType || scenario?.game_type || '').trim().toLowerCase();
    const title = String(gameTitle || '').trim();

    if (['mtt', 'tournament', 'sng', 'spins', 'spin'].includes(gt)) return true;
    if (['mtt', 'tournament', 'sng', 'spins', 'spin'].includes(fmt)) return true;
    if (['mtt', 'tournament', 'sng', 'spins', 'spin'].includes(scenFmt)) return true;
    if (/^(mtt|sng|spins?)-/.test(gid)) return true;
    if (gid === 'final-table-sim' || gid === 'tournament-prep') return true;
    if (scenario?.isICM || scenario?.isPKO || scenario?.isTournament) return true;
    if (/\b(mtt|tournament|icm|bubble|satellite|final\s*table|pko|bounty|sit\s*&\s*go|sng|spin\s*&\s*go|push\/fold|push-fold|chip\s*&\s*chair)\b/i.test(title)) {
        return true;
    }
    return false;
}

/**
 * Resolve the Big Blind Ante in big blinds for a Training hand.
 * Tournaments ALWAYS carry a 1 BB ante (or larger if explicitly configured).
 */
export function resolveTournamentAnte({ isTournament = false, bbAnte = null, scenario = null } = {}) {
    // A solver question that states its own table states its ante too: a
    // tournament chip-EV solve with no ante is drawn with none.
    if (scenario?.solverTableExplicit === true && scenario?.ante !== undefined && scenario?.ante !== null) {
        const stated = Number(scenario.ante);
        if (Number.isFinite(stated) && stated >= 0) return Math.round(stated * 10) / 10;
    }
    const explicit = bbAnte != null ? Number(bbAnte) : Number(scenario?.ante ?? scenario?.bbAnte);
    const validExplicit = Number.isFinite(explicit) && explicit >= 0 ? explicit : null;
    if (isTournament) {
        return validExplicit && validExplicit > 0 ? Math.round(validExplicit * 10) / 10 : TOURNAMENT_BB_ANTE;
    }
    return validExplicit && validExplicit > 0 ? Math.round(validExplicit * 10) / 10 : 0;
}

/**
 * The number the POT pill shows.
 *
 * An explicit scenario pot always wins postflop -- postflop that is the number
 * PostflopScenarioGenerator.potGeometry() produced, and it already contains
 * every earlier street (when `anteIncluded` is true, or we add the 1 BB
 * tournament ante once if a legacy tournament scenario omitted it).
 * Preflop scenarios carry no pot at all (or a stale 1.5bb default), so we sum
 * every seat's live commitment plus any tournament 1 BB ante (`0.5 + 1.0 + 1.0
 * = 2.5 BB` unopened in tournaments; `1.5 BB` in cash).
 */
export function computeDisplayPot({
    scenarioPot,
    streetLabel,
    seats,
    actionHistory,
    isTournament = false,
    bbAnte = null,
    anteIncluded = false,
}) {
    const explicit = Number(scenarioPot) || 0;
    const isPreflop = streetLabel === 'PREFLOP';
    const ante = resolveTournamentAnte({ isTournament, bbAnte });
    const round1 = (v) => Math.round(v * 10) / 10;
    const round2 = (v) => Math.round(v * 100) / 100;

    if (explicit > 0 && !isPreflop) {
        return ante > 0 && !anteIncluded ? round2(explicit + ante) : explicit;
    }
    const committed = totalCommitted(seats, actionHistory, isPreflop);
    const committedWithAnte = committed > 0 ? round1(committed + ante) : 0;
    if (isPreflop && explicit > 0) {
        const adjustedExplicit = ante > 0 && !anteIncluded ? round1(explicit + ante) : round1(explicit);
        return Math.max(adjustedExplicit, committedWithAnte);
    }
    // One decimal: blinds are halves, bet sizings are quarters at worst, and a
    // float sum of 0.5 + 1 + 2.5 must not render as 3.9999999999999996.
    if (committedWithAnte > 0) return committedWithAnte;
    return isPreflop ? round1(1.5 + ante) : 0;
}

/**
 * Deterministic varied stack sizes per seat ("avatar to avatar") for realistic
 * table presentation while strictly preserving Hero's exact stack and the
 * scenario's effective stack / SPR math:
 *
 *  - Hero always receives exact `heroStack`.
 *  - An explicit distinct `villainStack` (when `villainStack !== heroStack`)
 *    is honored verbatim for the primary villain.
 *  - Active/covering opponents behind Hero (and primary villain when the
 *    scenario only supplied a single effective depth) receive realistic larger
 *    stacks strictly > `heroStack`, so `Math.min(heroStack, activeVillain)`
 *    remains identical to the scenario's effective stack.
 *  - Already-folded seats receive varied realistic table stacks across the
 *    ring, and no two seats at the same table share the same stack size.
 */
export function computeTableSeatStacks({
    seats = [],
    heroSeatIndex = 0,
    villainSeatIndex = -1,
    heroStack = 100,
    villainStack = null,
    explicitVillainStack = false,
    foldedSeatIndices = null,
    seed = 1,
    isTournament = false,
    equalStackBb = null,
} = {}) {
    // A push/fold chart is solved with every stack equal. Its table shows
    // that one depth on every plate, hero's included; no seat is varied.
    const equal = Number(equalStackBb);
    if (equalStackBb !== null && equalStackBb !== undefined && Number.isFinite(equal) && equal > 0) {
        return new Array(seats.length).fill(equal);
    }
    const baseHero = Math.max(1, Math.round(Number(heroStack) || 100));
    const rawVillain = Number(villainStack);
    const hasDistinctVillain = Boolean(
        explicitVillainStack
        && Number.isFinite(rawVillain)
        && rawVillain > 0
        && Math.round(rawVillain) !== baseHero,
    );
    const foldedSet = foldedSeatIndices instanceof Set
        ? foldedSeatIndices
        : new Set(Array.isArray(foldedSeatIndices) ? foldedSeatIndices : []);

    // Deterministic FNV-1a-style 32-bit hash for stable per-hand, per-seat variance
    const hashSeed = (str) => {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h;
    };

    const seedKey = String(seed ?? '1');
    const used = new Set([baseHero]);
    const out = new Array(seats.length).fill(baseHero);

    if (villainSeatIndex >= 0 && villainSeatIndex < seats.length && hasDistinctVillain) {
        const vs = Math.max(1, Math.round(rawVillain));
        out[villainSeatIndex] = vs;
        used.add(vs);
    }

    // Spread profiles tuned for authentic poker table realism:
    //  - Short-stack MTT (<= 20 BB): mix of mid/big stacks (e.g. 9..48 BB)
    //    so a 6 BB hero sits at a real tournament table, never 9x 6 BB clones.
    //  - Mid-stack MTT (21..60 BB): realistic 0.55x..2.35x distribution.
    //  - Deep / Cash (> 60 BB): realistic 0.65x..2.15x distribution.
    const coverMultipliers = baseHero <= 12
        ? [1.8, 2.4, 3.1, 3.8, 4.7, 5.6, 6.5, 2.1, 4.2]
        : baseHero <= 25
            ? [1.35, 1.65, 2.05, 2.45, 2.9, 1.5, 2.25, 3.2, 1.85]
            : [1.14, 1.28, 1.46, 1.68, 1.92, 1.22, 1.58, 2.12, 1.38];

    const foldedMultipliers = baseHero <= 12
        ? [1.5, 2.3, 3.4, 4.9, 6.2, 2.8, 4.1, 1.9, 5.5]
        : baseHero <= 25
            ? [0.68, 0.84, 1.4, 1.85, 2.55, 1.18, 2.15, 0.74, 3.05]
            : isTournament
                ? [0.58, 0.78, 1.22, 1.54, 1.96, 0.88, 1.36, 2.24, 0.66]
                : [0.72, 0.86, 1.18, 1.42, 1.78, 0.92, 1.31, 2.04, 0.79];

    for (let index = 0; index < seats.length; index++) {
        if (index === heroSeatIndex) {
            out[index] = baseHero;
            continue;
        }
        if (index === villainSeatIndex && hasDistinctVillain) {
            continue;
        }

        const seatName = String(seats[index]?.name || `S${index}`);
        const h = hashSeed(`${seedKey}:${index}:${seatName}`);
        const isFolded = foldedSet.has(index) && index !== villainSeatIndex;
        const pool = isFolded ? foldedMultipliers : coverMultipliers;
        const mult = pool[(h + index) % pool.length];
        const jitterRange = baseHero <= 15 ? 5 : baseHero <= 40 ? 9 : 14;
        const jitter = ((h >>> 8) % jitterRange) - Math.floor(jitterRange / 3);

        const minAllowed = isFolded
            ? Math.max(4, Math.round(baseHero * 0.5))
            : baseHero + Math.max(2, Math.round(baseHero * 0.12));

        let candidate = Math.max(minAllowed, Math.round(baseHero * mult) + jitter);
        // Guarantee strict avatar-to-avatar uniqueness across the table
        let guard = 0;
        while (used.has(candidate) && guard < 40) {
            candidate += ((h + guard) % 3) + 2;
            guard += 1;
        }
        used.add(candidate);
        out[index] = candidate;
    }

    return out;
}
