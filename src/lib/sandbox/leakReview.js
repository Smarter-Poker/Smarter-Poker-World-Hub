/**
 * LEAK REVIEW · spaced-repetition scheduling brain for leak drilling
 * ═══════════════════════════════════════════════════════════════════════════
 * PURE. DEPENDENCY-FREE. DETERMINISTIC.
 *
 *   • no React, no fetch, no storage, no `Date.now()` inside the maths ·
 *     every function that needs "now" takes it as an explicit argument so the
 *     tests (and the server) can pin the clock.
 *   • no imports at all, so this file can be unit-tested by `node --test`
 *     without a bundler and reused from an API route later.
 *
 * WHY AN ADAPTED SM-2 AND NOT SM-2 ────────────────────────────────────────
 * A leak is not a flashcard:
 *
 *  1. A flashcard is "known" when you recall it. A leak is *re-detected from
 *     real play* · the Leak Finder re-runs over new hands and can tell you the
 *     leak is still bleeding even after a perfect drill. So drilling right once
 *     must NOT push the card weeks away: `MAX_INTERVAL_DAYS` caps every
 *     interval at ~3 weeks, because beyond that reality has moved on and
 *     detection has already re-scored the leak anyway.
 *  2. A leak has a *measurable price* (evLossBB × occurrenceCount). Two cards
 *     due on the same day are not equal: the expensive one goes first.
 *     Ordering therefore is overdue-first, then EV impact (see `dueQueue`).
 *  3. Drill sessions vary in length. A 2-spot session is weak evidence, so
 *     interval growth is weighted by session size (`sessionWeight`) · you
 *     cannot buy a 3-week interval with two lucky clicks.
 *  4. Failure is cheap to fix and expensive to ignore, so failure resets HARD
 *     (back to 1 day, reps zeroed) rather than SM-2's gentler decay.
 *
 * EVERY function here is hostile-input tolerant: a NaN interval, a null date,
 * a string where a number belongs, a record for a leak that has since vanished
 * · none of it throws, and nothing ever returns Infinity or NaN. Everything is
 * clamped. That is deliberate: this data round-trips through localStorage and
 * a Supabase JSON column, both of which can hand back garbage.
 */

// ═══════════════════════════════════════════════════════════════════════════
// SCHEMA
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Bump this whenever the persisted record shape changes, and teach
 * `migrateRecord()` how to climb from the previous version.
 *
 *   v1 · the unversioned prototype shape (no `v` key) that used SM-2 field
 *        names: { interval, easiness, due | nextReview, repetitions }.
 *   v2 · explicit *Days / *At suffixes, strongStreak, retired, bounded history.
 *   v3 · reviewId on history entries, making completion retries idempotent.
 */
export const SCHEMA_VERSION = 3;

// ── tuning constants (exported so the UI can explain itself honestly) ──────
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const DEFAULT_EASE = 2.3;

export const MIN_INTERVAL_DAYS = 1;
/** Hard ceiling: a leak is never scheduled beyond ~3 weeks out. See header. */
export const MAX_INTERVAL_DAYS = 21;
export const FIRST_INTERVAL_DAYS = 1;
export const SECOND_INTERVAL_DAYS = 3;

/** Consecutive *strong* sessions at the cap before a leak is provisionally retired. */
export const RETIRE_AFTER_STRONG = 4;

/** Never hand the UI a wall of work. Ten is a session, not a chore. */
export const MAX_QUEUE = 10;

/** Kept per record so a card carries its own evidence without unbounded growth. */
export const HISTORY_LIMIT = 12;

/** Score bands. Poker-tuned: 60% on a leak drill is "not fixed yet". */
export const BAND_STRONG = 0.85;
export const BAND_PASS = 0.6;
export const BAND_SHAKY = 0.4;

const DAY_MS = 86400000;
/** Beyond this the Date constructor produces Invalid Date. */
const MAX_TIME_MS = 8.64e15;

// ═══════════════════════════════════════════════════════════════════════════
// SMALL SAFE HELPERS · every one of these exists because a real record broke
// something. None of them throw.
// ═══════════════════════════════════════════════════════════════════════════

function num(value, fallback) {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function clamp(value, lo, hi) {
    const n = num(value, lo);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
}

function int(value, fallback, lo, hi) {
    const n = Math.trunc(num(value, fallback));
    return clamp(Number.isFinite(n) ? n : fallback, lo, hi);
}

/** Round to one decimal · keeps intervals stable across re-serialisation. */
function round1(value) {
    const n = num(value, 0);
    return Math.round(n * 10) / 10;
}

/** Accepts Date | epoch-ms | ISO string. Returns finite ms, or null. */
function toMs(value) {
    try {
        if (value === null || value === undefined) return null;
        if (value instanceof Date) {
            const t = value.getTime();
            return Number.isFinite(t) ? t : null;
        }
        if (typeof value === 'number') {
            return Number.isFinite(value) && Math.abs(value) <= MAX_TIME_MS ? value : null;
        }
        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed) return null;
            const t = Date.parse(trimmed);
            return Number.isFinite(t) ? t : null;
        }
        return null;
    } catch (e) {
        return null;
    }
}

/** ms -> ISO string, or null. Never throws on an out-of-range number. */
function toIso(ms) {
    try {
        if (!Number.isFinite(ms) || Math.abs(ms) > MAX_TIME_MS) return null;
        return new Date(ms).toISOString();
    } catch (e) {
        return null;
    }
}

/** UTC 'YYYY-MM-DD'. UTC keeps day arithmetic exact (no DST-sized days). */
function dayKey(ms) {
    const iso = toIso(ms);
    return iso ? iso.slice(0, 10) : null;
}

function str(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
}

/** Stable string id for a leak, or '' when it has none we can key on. */
function leakKey(leak) {
    try {
        const raw = leak && (leak.id !== undefined && leak.id !== null) ? leak.id : null;
        if (raw === null) return '';
        if (typeof raw === 'string') return raw.trim();
        if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : '';
        return '';
    } catch (e) {
        return '';
    }
}

function isPlainRecordish(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

// ═══════════════════════════════════════════════════════════════════════════
// LEAK -> DRILL
// The contract is set by QuickSpotDrill.jsx, which does
// `new URLSearchParams(customParams)` and hits
// GET /api/sandbox/custom-drill?street=&position=&limit=
//
//   street   · 'Any' | 'Preflop' | 'Flop' | 'Turn' | 'River'
//              (the route does `ilike 'value%'` on metadata->>street and skips
//              the filter entirely for 'Any', so case does not matter · but we
//              emit the same Title-case vocabulary CustomDrillBuilder uses.)
//   position · 'Any' | 'UTG' | 'MP' | 'CO' | 'BTN' | 'SB' | 'BB'
//              (matches sandbox.js POSITIONS / stored metadata->>hero_position;
//              'EP' and 'HJ' match nothing in the pool, so we never emit them.)
//   limit    · 1..20 (the route clamps to 20; QuickSpotDrill clamps again).
//   game     · optional canonical Training Arena game id for solver leaks.
//
// Only these keys are emitted. URLSearchParams stringifies undefined as
// the literal "undefined", which would filter the pool down to nothing · so no
// key is ever emitted with a non-string-safe value.
// ═══════════════════════════════════════════════════════════════════════════

export const DRILL_STREETS = ['Preflop', 'Flop', 'Turn', 'River'];
export const DRILL_POSITIONS = ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB'];

// Historical coach laws and the original statistical detector predate the
// canonical Training Library handoff. Give those known leak types a bounded,
// indexed game target instead of scanning the entire JSON question archive.
// These mappings only choose relevant practice content; they never make a
// solver-verification or reward claim.
const LEGACY_LEAK_DRILLS = Object.freeze({
    law_01: { game: 'cash-006', street: 'Flop' },
    position_is_power: { game: 'cash-006', street: 'Flop' },
    law_03: { game: 'cash-001', street: 'Preflop' },
    defend_your_blind: { game: 'cash-001', street: 'Preflop' },
    law_06: { game: 'cash-004', street: 'Flop' },
    bet_for_value: { game: 'cash-004', street: 'Flop' },
    three_bet_too_loose: { game: 'cash-001', street: 'Preflop' },
    three_bet_too_tight: { game: 'cash-001', street: 'Preflop' },
});

function legacyTrainingDrill(leak) {
    const hints = [leak?.leakType, leak?.leak_type, leak?.leakCategory, leak?.leak_category,
        leak?.situationClass, leak?.leakName, leak?.leak_name, leak?.name];
    for (const hint of hints) {
        const key = str(hint).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        if (LEGACY_LEAK_DRILLS[key]) return LEGACY_LEAK_DRILLS[key];
    }
    return null;
}

// Explicit street names MUST be evaluated before action-type keywords so a
// postflop spot inside a 3-bet pot (e.g. "BB vs River Bet in 3-Bet Pots" or
// "solver_club_arena_cash_007_river_bb_3bet_pot") resolves to River/Turn/Flop
// rather than matching "3-bet" as Preflop.
const EXPLICIT_STREET_HINTS = [
    ['River', /(?:\b|[_-])river(?:\b|[_-])/i],
    ['Turn', /(?:\b|[_-])turn(?:\b|[_-])/i],
    ['Preflop', /pre[\s_-]?flop|preflop/i],
    ['Flop', /(?:\b|[_-])flop(?:\b|[_-])/i],
];

const ACTION_STREET_HINTS = [
    ['River', /bluff[\s_-]?catch|thin[\s_-]?value|hero[\s_-]?call|triple[\s_-]?barrel/i],
    ['Turn', /double[\s_-]?barrel|second[\s_-]?barrel|probe|delayed[\s_-]?c[\s_-]?bet|barrel/i],
    ['Flop', /c[\s_-]?bet|cbet|continuation|check[\s_-]?rais|donk|post[\s_-]?flop/i],
    ['Preflop', /3[\s_-]?bet|three[\s_-]?bet|4[\s_-]?bet|four[\s_-]?bet|open[\s_-]?rais|limp|vpip|pfr|cold[\s_-]?call|steal|squeeze|blind[\s_-]?defen|rfi|push[\s_-]?fold/i],
];

const PREFLOP_ONLY_GAMES = new Set([
    'cash-001', 'cash-006', 'cash-007', 'cash-008', 'cash-010', 'cash-018',
    'mtt-001', 'mtt-002', 'mtt-003', 'mtt-004', 'mtt-005', 'mtt-006',
    'mtt-007', 'mtt-008', 'mtt-009', 'mtt-010', 'mtt-011', 'mtt-012',
    'mtt-013', 'mtt-014', 'mtt-015', 'mtt-016', 'mtt-017', 'mtt-018',
    'mtt-019', 'mtt-020', 'mtt-022', 'mtt-023',
]);

const FLOP_ONLY_GAMES = new Set(['cash-002', 'cash-011', 'cash-014']);

const NON_LIBRARY_AUDIT_SLUGS = new Set([
    'cash-hand-audit', 'mtt-hand-audit', 'cash_hand_audit', 'mtt_hand_audit',
    'hand-audit', 'hand_audit', 'training', 'cash', 'mtt', 'tournament',
]);

const POSITION_ALIASES = [
    ['UTG', /\bunder[\s_-]?the[\s_-]?gun\b/i],
    ['MP', /\bmiddle[\s_-]?position\b/i],
    ['CO', /\bcut[\s_-]?off\b|\bcutoff\b/i],
    ['BTN', /\bbutton\b|\bdealer\b/i],
    ['SB', /\bsmall[\s_-]?blind\b/i],
    ['BB', /\bbig[\s_-]?blind\b/i],
];

/**
 * Canonical street for a free-text hint ('flop', 'turn_barrel_too_rare',
 * 'MP vs C-Bet - Single Raised Pots'). Returns null when nothing matches ·
 * callers must not invent a street.
 */
export function streetFromHint(hint) {
    const text = str(hint).trim();
    if (!text) return null;
    const lower = text.toLowerCase();
    for (const canonical of DRILL_STREETS) {
        if (lower === canonical.toLowerCase()) return canonical;
    }
    for (const [canonical, re] of EXPLICIT_STREET_HINTS) {
        try {
            if (re.test(text)) return canonical;
        } catch (e) {
            /* a regex cannot throw here, but never let one kill a drill */
        }
    }
    for (const [canonical, re] of ACTION_STREET_HINTS) {
        try {
            if (re.test(text)) return canonical;
        } catch (e) {
            /* a regex cannot throw here, but never let one kill a drill */
        }
    }
    return null;
}

function isTournamentLeakContext(leak) {
    const format = str(leak?.formatScope ?? leak?.format_scope ?? leak?.format ?? '').trim().toLowerCase();
    if (format === 'tournament' || format === 'mtt' || format.includes('tournament')) return true;
    const rawType = str(leak?.leakType ?? leak?.leak_type ?? '').trim().toLowerCase();
    if (/^(?:mtt|tournament)_/.test(rawType) || /^solver_[^_]+_mtt_/.test(rawType)) return true;
    const rec = str(leak?.recommendedDrill ?? leak?.recommended_drill ?? '').trim().toLowerCase();
    return rec.startsWith('mtt-') || rec.startsWith('mtt_');
}

function hasSemanticLeakDescriptor(leak) {
    if (!isPlainRecordish(leak)) return false;
    const fields = [
        leak.leakType, leak.leak_type,
        leak.spotType, leak.spot_type,
        leak.situationClass, leak.situation_class,
        leak.leakName, leak.leak_name,
        leak.name, leak.title,
    ];
    return fields.some(val => str(val).trim().length > 0);
}

/**
 * Resolve the canonical skill-matched Training Library game ID for a leak based
 * on its street, format (Cash vs Tournament), and strategic spot type.
 *
 * Guarantees that a postflop leak (e.g. a river call facing a large bet, turn
 * barrel, or flop check-raise) NEVER resolves to a generic preflop drill.
 */
export function resolveSkillMatchedDrillGame(leak, resolvedStreet = null) {
    if (!isPlainRecordish(leak)) return null;
    const legacy = legacyTrainingDrill(leak);
    const street = resolvedStreet
        || streetFromHint(leak.street)
        || streetFromHint(leak.leakType ?? leak.leak_type)
        || streetFromHint(leak.spotType ?? leak.spot_type)
        || streetFromHint(leak.situationClass ?? leak.situation_class)
        || streetFromHint(leak.leakCategory ?? leak.leak_category)
        || legacy?.street
        || null;
    if (!street) return null;

    const isMtt = isTournamentLeakContext(leak);
    const rawType = str(leak.leakType ?? leak.leak_type).trim().toLowerCase();
    const rawSpot = str(leak.spotType ?? leak.spot_type).trim().toLowerCase();
    const rawSit = str(leak.situationClass ?? leak.situation_class ?? leak.title ?? leak.leakName ?? leak.leak_name).trim().toLowerCase();
    const playerAction = str(leak.playerAction ?? leak.player_action).trim().toLowerCase();
    const combined = `${rawType} ${rawSpot} ${rawSit} ${playerAction}`.trim();

    if (street === 'River') {
        if (isMtt) {
            if (/check[\s_-]?(?:raise|shove)|(?:\b|[_-])xr(?:\b|[_-])/i.test(combined)) return 'mtt-021';
            return 'mtt-024';
        }
        if (/overbet/i.test(combined) && !/facing|faces|defen|call|fold|bluff[\s_-]?catch/i.test(combined)) {
            return 'cash-015';
        }
        if (
            /river[\s_-]?overfold|bluff[\s_-]?catch|hero[\s_-]?call|faces[\s_-]?bet|facing[\s_-]?(?:large[\s_-]?|big[\s_-]?|river[\s_-]?|over)?bet|river[\s_-]?call|over[\s_-]?call|river[\s_-]?defen/i.test(combined)
            || playerAction === 'call'
            || playerAction === 'fold'
        ) {
            return 'bluff-catcher';
        }
        if (/thin[\s_-]?value|missed[\s_-]?value|missing[\s_-]?thin[\s_-]?value|river[\s_-]?value/i.test(combined)) {
            return 'cash-004';
        }
        if (/lack[\s_-]?of[\s_-]?river[\s_-]?bluffs|river[\s_-]?barrel|river[\s_-]?bluff/i.test(combined)) {
            return 'cash-012';
        }
        return 'cash-012';
    }

    if (street === 'Turn') {
        if (isMtt) {
            if (/turn[\s_-]?overfold|faces[\s_-]?bet|facing|turn[\s_-]?defen|check[\s_-]?(?:raise|shove)/i.test(combined)) {
                return 'mtt-021';
            }
            return 'mtt-024';
        }
        if (/turn[\s_-]?overfold|faces[\s_-]?bet|facing[\s_-]?(?:large[\s_-]?|turn[\s_-]?)?bet|turn[\s_-]?defen|over[\s_-]?call/i.test(combined)) {
            return 'cash-003';
        }
        if (/probe/i.test(combined)) {
            return 'cash-013';
        }
        return 'cash-004';
    }

    if (street === 'Flop') {
        // Preserve explicit historical LAW_01 ("Position Is Power" -> cash-006)
        if (legacy && (rawType === 'law_01' || rawType === 'position_is_power' || /position[\s_-]?is[\s_-]?power|\blaw[\s_-]?01\b/i.test(combined))) {
            return legacy.game;
        }
        if (isMtt) {
            if (/c[\s_-]?bet|cbet|continuation|barrel/i.test(combined) && !/overfold|faces[\s_-]?bet|facing|defen|check[\s_-]?rais/i.test(combined)) {
                return 'mtt-024';
            }
            return 'mtt-021';
        }
        if (/check[\s_-]?rais|(?:\b|[_-])xr(?:\b|[_-])/i.test(combined)) {
            return 'cash-014';
        }
        if (/donk/i.test(combined)) {
            return 'cash-011';
        }
        if (/overfolding[\s_-]?to[\s_-]?cbets|flop[\s_-]?overfold|cbet[\s_-]?defen|faces[\s_-]?bet|facing[\s_-]?(?:c[\s_-]?bet|bet)|flop[\s_-]?defen|over[\s_-]?call/i.test(combined)) {
            return 'cash-003';
        }
        if (/over[\s_-]?aggressive[\s_-]?postflop|pot[\s_-]?control/i.test(combined)) {
            return 'cash-024';
        }
        if (/passive[\s_-]?postflop|aggression[\s_-]?low|bet[\s_-]?for[\s_-]?value|\blaw[\s_-]?06\b/i.test(combined)) {
            return 'cash-004';
        }
        return 'cash-002';
    }

    if (street === 'Preflop') {
        if (!hasSemanticLeakDescriptor(leak)) return null;
        if (isMtt) {
            if (/squeeze/i.test(combined)) return 'mtt-010';
            if (/3[\s_-]?bet|three[\s_-]?bet|vs3bet|resteal/i.test(combined)) return 'mtt-009';
            if (/blind[\s_-]?defen|bb[\s_-]?overfold|bb[\s_-]?defen/i.test(combined)) return 'mtt-017';
            if (/btn[\s_-]?too[\s_-]?tight|\bbutton\b/i.test(combined)) return 'mtt-018';
            if (/utg[\s_-]?too[\s_-]?loose/i.test(combined)) {
                return /mtt[\s_-]?short/i.test(rawType) ? 'mtt-001' : 'mtt-007';
            }
            if (/steal[\s_-]?too[\s_-]?rare/i.test(combined)) {
                return /mtt[\s_-]?short/i.test(rawType) ? 'mtt-001' : 'mtt-011';
            }
            return 'mtt-001';
        }
        if (/4[\s_-]?bet|four[\s_-]?bet/i.test(combined)) return 'cash-008';
        if (/fold[\s_-]?to[\s_-]?3[\s_-]?bet|overfolding[\s_-]?to[\s_-]?3[\s_-]?bet|vs3bet|facing[\s_-]?3[\s_-]?bet/i.test(combined)) {
            return 'cash-007';
        }
        if (/three[\s_-]?bet[\s_-]?too[\s_-]?(?:tight|loose)/i.test(combined)) return 'cash-001';
        if (/squeeze/i.test(combined)) return 'cash-016';
        if (/cold[\s_-]?call|blind[\s_-]?defen|bb[\s_-]?overfold|bb[\s_-]?defen/i.test(combined)) return 'cash-003';
        if (/btn[\s_-]?too[\s_-]?tight/i.test(combined)) return 'cash-006';
        return 'cash-001';
    }

    return legacy?.game || null;
}

export function isGameMismatchedForStreet(gameId, street, leak) {
    const clean = str(gameId).trim().toLowerCase().replace(/_/g, '-');
    if (!clean) return true;
    if (NON_LIBRARY_AUDIT_SLUGS.has(clean)) return true;
    // Allow explicit LAW_01 -> cash-006 mapping on Flop
    const rawType = str(leak?.leakType ?? leak?.leak_type ?? leak?.leakCategory ?? leak?.leak_category).trim().toLowerCase();
    if (clean === 'cash-006' && (rawType === 'law_01' || rawType === 'position_is_power')) return false;
    if ((street === 'River' || street === 'Turn' || street === 'Flop') && PREFLOP_ONLY_GAMES.has(clean)) {
        return true;
    }
    if ((street === 'River' || street === 'Turn') && FLOP_ONLY_GAMES.has(clean)) {
        return true;
    }
    return false;
}

/**
 * Hero position from a situation class like 'MP vs C-Bet - Single Raised Pots'
 * or 'Cutoff vs Button - 3-Bet Pots'. The convention on this surface is
 * "HERO vs VILLAIN", so the EARLIEST match in the string wins.
 * Returns null (never a guess) when no known position is named. Positions that
 * exist in poker but not in the question pool's vocabulary (HJ, LJ, EP) are
 * deliberately unmapped · emitting them would filter the pool to zero rows.
 */
export function positionFromHint(hint) {
    const raw = str(hint);
    if (!raw.trim()) return null;

    // 'Losing 3.2 BB/100' names a UNIT, not the big blind seat. Strip rate
    // units before scanning or every EV sentence resolves to position BB.
    const text = raw.replace(/\bbb\s*\/\s*(?:100|hr|hour|h)\b/gi, ' ');

    let best = null;
    let bestIdx = Infinity;

    // Abbreviations, word-bounded so 'CO' does not match inside 'cold call'
    // and 'BB' does not match inside 'BB/100'.
    for (const pos of DRILL_POSITIONS) {
        const re = new RegExp(`(^|[^A-Za-z])${pos}([^A-Za-z]|$)`);
        const m = re.exec(text);
        if (m && m.index < bestIdx) {
            bestIdx = m.index;
            best = pos;
        }
    }

    for (const [pos, re] of POSITION_ALIASES) {
        const m = re.exec(text);
        if (m && m.index < bestIdx) {
            bestIdx = m.index;
            best = pos;
        }
    }

    return best;
}

/** evLossBB × occurrenceCount · the honest price of a leak, in big blinds. */
export function evImpact(leak) {
    if (!isPlainRecordish(leak)) return 0;
    const ev = Math.abs(clamp(num(leak.evLossBB ?? leak.avg_ev_loss_bb ?? leak.ev_loss_bb, 0), -1000, 1000));
    const occ = clamp(num(leak.occurrenceCount ?? leak.occurrence_count, 0), 0, 1e6);
    const impact = ev * occ;
    return Number.isFinite(impact) ? round1(impact) : 0;
}

/**
 * How many spots to serve. A leak that has cost real money earns a longer set;
 * a marginal one gets a short check-up so the queue stays finishable.
 * Always inside the 1..20 the API and QuickSpotDrill both clamp to.
 */
export function drillLength(leak) {
    const impact = evImpact(leak);
    if (impact >= 20) return 20;
    if (impact >= 5) return 10;
    if (impact > 0) return 5;
    return 10; // unknown price -> the neutral default the rest of the app uses
}

/**
 * Build the `customParams` QuickSpotDrill expects from a leak.
 * Accepts both camelCase UI leak objects and snake_case normalized DB rows.
 * Preference order for the street:
 *   1. leak.recommendedDrill / recommended_drill  (explicit coach instruction beats inference)
 *   2. leak.leakCategory / leak_category          ('preflop' | 'flop' | 'turn' | 'river')
 *   3. leak.leakType / leak_type                  ('turn_barrel_too_rare', 'lack_of_river_bluffs')
 *   4. leak.situationClass / situation_class      ('BB vs River Bet in Single Raised Pots')
 */
export function leakToDrill(leak) {
    if (!isPlainRecordish(leak)) return null;

    const recommendedDrill = leak.recommendedDrill ?? leak.recommended_drill;
    const leakCategory = leak.leakCategory ?? leak.leak_category;
    const leakType = leak.leakType ?? leak.leak_type;
    const spotType = leak.spotType ?? leak.spot_type;
    const situationClass = leak.situationClass ?? leak.situation_class;

    const legacyDrill = legacyTrainingDrill(leak);
    let street = null;
    // If leakCategory is generic 'postflop', check leakType / spotType / situationClass
    // first so a river or turn leak with category:'postflop' is not flattened to 'Flop'.
    const catIsGenericPostflop = str(leakCategory).trim().toLowerCase() === 'postflop';
    const sources = catIsGenericPostflop
        ? [recommendedDrill, leak.street, leakType, spotType, situationClass, leakCategory]
        : [recommendedDrill, leak.street, leakCategory, leakType, spotType, situationClass];
    for (const source of sources) {
        street = streetFromHint(source);
        if (street) break;
    }
    if (!street) street = legacyDrill?.street || null;
    if (!street) return null;

    const explicitPos = positionFromHint(leak.heroPosition ?? leak.hero_position ?? leak.position);
    const position = explicitPos
        || positionFromHint(situationClass)
        || positionFromHint(recommendedDrill)
        || positionFromHint(leakType)
        || 'Any';

    const drill = {
        street,
        position,
        limit: clamp(drillLength(leak), 1, 20),
    };
    // Solver-derived, Club Arena hand-fact, and skill-matched statistical leaks
    // resolve to the Training Library game that matches their format, street, and spot.
    const source = str(leak.sourceSystem || leak.source_system).trim().toLowerCase();
    const game = str(recommendedDrill).trim().toLowerCase();
    const validGameToken = /^[a-z0-9][a-z0-9_-]{1,64}$/.test(game);
    if (['solver_engine', 'training_solver', 'ca_hand_facts'].includes(source)) {
        if (validGameToken && !isGameMismatchedForStreet(game, street, leak)) {
            drill.game = game;
        } else {
            const skillMatched = resolveSkillMatchedDrillGame(leak, street);
            if (skillMatched) drill.game = skillMatched;
            else if (validGameToken) drill.game = game;
        }
    } else if (legacyDrill?.game) {
        drill.game = legacyDrill.game;
    }
    return drill;
}

const DEFAULT_CANONICAL_TRAINING_GAME_IDS = Object.freeze([
    ...Array.from({ length: 25 }, (_, i) => `cash-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 25 }, (_, i) => `mtt-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 10 }, (_, i) => `spins-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 5 }, (_, i) => `psy-${String(i + 1).padStart(3, '0')}`),
    ...Array.from({ length: 5 }, (_, i) => `adv-${String(i + 1).padStart(3, '0')}`),
    'bluff-catcher',
]);

/**
 * Resolve The Exact Training Library Game Carried By A Leak.
 *
 * The Detector Stores Game Identifiers In Both Hyphenated And Underscored
 * Forms. The Training Library Uses One Canonical Identifier. A Caller Must
 * Supply The Library Identifiers It Can Actually Launch, So A Historical Or
 * Malformed Recommendation Can Never Become A Dead Arena Route. When
 * `availableGameIds` is omitted or null, validates against the canonical
 * 70-game Training Library catalog.
 */
export function leakToTrainingGame(leak, availableGameIds = null) {
    const drill = leakToDrill(leak);
    const catalog = availableGameIds === null || availableGameIds === undefined
        ? DEFAULT_CANONICAL_TRAINING_GAME_IDS
        : availableGameIds;
    if (!drill || !Array.isArray(catalog)) return null;

    const source = str(leak?.sourceSystem || leak?.source_system).trim().toLowerCase();
    const hasExplicitRec = str(leak?.recommendedDrill ?? leak?.recommended_drill).trim().length > 0;
    let candidateGame = drill.game || null;
    if (!candidateGame && hasSemanticLeakDescriptor(leak)) {
        // When sourceSystem is live_play with an explicit non-solver recommendedDrill
        // and no semantic leakType/spotType/situationClass, do not invent a solver game.
        if (!(source === 'live_play' && hasExplicitRec && !leak?.leakType && !leak?.leak_type && !leak?.spotType && !leak?.spot_type)) {
            candidateGame = resolveSkillMatchedDrillGame(leak, drill.street);
        }
    }
    if (!candidateGame) return null;

    const requested = str(candidateGame).trim().toLowerCase();
    if (!requested) return null;
    const aliases = new Set([requested, requested.replace(/_/g, '-'), requested.replace(/-/g, '_')]);
    for (const candidate of catalog) {
        const gameId = str(candidate).trim().toLowerCase();
        if (!gameId) continue;
        if (aliases.has(gameId) || aliases.has(gameId.replace(/_/g, '-')) || aliases.has(gameId.replace(/-/g, '_'))) {
            return gameId;
        }
    }
    return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// RECORDS
// ═══════════════════════════════════════════════════════════════════════════

function blankRecord(leakId, nowMs, leakType) {
    const at = toIso(nowMs);
    return {
        v: SCHEMA_VERSION,
        leakId: leakId || null,
        leakType: leakType || null,
        reps: 0,
        lapses: 0,
        ease: DEFAULT_EASE,
        intervalDays: 0,
        // A freshly detected leak is due NOW · the whole point of the feature
        // is that detection creates work today, not next week.
        dueAt: at,
        createdAt: at,
        lastReviewedAt: null,
        lastScore: null,
        strongStreak: 0,
        retired: false,
        history: [],
    };
}

function normaliseHistoryEntry(entry) {
    if (!isPlainRecordish(entry)) return null;
    const total = int(entry.total, 0, 0, 1000);
    const reviewId = str(entry.reviewId || entry.review_id).trim().slice(0, 96);
    return {
        at: toIso(toMs(entry.at)),
        correct: int(entry.correct, 0, 0, total),
        total,
        score: clamp(num(entry.score, 0), 0, 1),
        band: str(entry.band) || null,
        intervalDays: clamp(num(entry.intervalDays, 0), 0, MAX_INTERVAL_DAYS),
        evDelta: Number.isFinite(num(entry.evDelta, NaN)) ? round1(num(entry.evDelta, 0)) : null,
        ...(reviewId ? { reviewId } : {}),
    };
}

/**
 * Coerce ANY persisted blob into a valid current-version record.
 * Returns null only for things that are not records at all (null, arrays,
 * strings, numbers) · everything else is repaired rather than rejected, so a
 * single corrupt field can never make a user's whole queue disappear.
 */
export function migrateRecord(raw) {
    try {
        if (!isPlainRecordish(raw)) return null;

        // v1 (unversioned prototype) used SM-2 field names. Read both spellings.
        const leakIdRaw = raw.leakId !== undefined ? raw.leakId
            : (raw.leak_id !== undefined ? raw.leak_id : raw.id);
        const leakId = str(leakIdRaw).trim() || null;

        const intervalRaw = raw.intervalDays !== undefined ? raw.intervalDays : raw.interval;
        const easeRaw = raw.ease !== undefined ? raw.ease
            : (raw.easiness !== undefined ? raw.easiness : raw.easeFactor);
        const dueRaw = raw.dueAt !== undefined ? raw.dueAt
            : (raw.due !== undefined ? raw.due
                : (raw.nextReview !== undefined ? raw.nextReview : raw.next_review_at));
        const repsRaw = raw.reps !== undefined ? raw.reps
            : (raw.repetitions !== undefined ? raw.repetitions : raw.successes);
        const lastRaw = raw.lastReviewedAt !== undefined ? raw.lastReviewedAt
            : (raw.lastReview !== undefined ? raw.lastReview : raw.reviewedAt);
        const retiredRaw = raw.retired !== undefined ? raw.retired : raw.mastered;

        const history = Array.isArray(raw.history)
            ? raw.history.map(normaliseHistoryEntry).filter(Boolean).slice(-HISTORY_LIMIT)
            : [];

        const lastScore = Number.isFinite(num(raw.lastScore, NaN))
            ? clamp(num(raw.lastScore, 0), 0, 1)
            : null;

        const remediationBaselineAt = toIso(toMs(raw.remediationBaselineAt ?? raw.remediation_baseline_at));
        return {
            v: SCHEMA_VERSION,
            leakId,
            leakType: str(raw.leakType).trim() || null,
            reps: int(repsRaw, 0, 0, 10000),
            lapses: int(raw.lapses !== undefined ? raw.lapses : raw.failures, 0, 0, 10000),
            ease: clamp(num(easeRaw, DEFAULT_EASE), MIN_EASE, MAX_EASE),
            intervalDays: round1(clamp(num(intervalRaw, 0), 0, MAX_INTERVAL_DAYS)),
            dueAt: toIso(toMs(dueRaw)),
            createdAt: toIso(toMs(raw.createdAt)),
            lastReviewedAt: toIso(toMs(lastRaw)),
            lastScore,
            strongStreak: int(raw.strongStreak, 0, 0, 10000),
            retired: retiredRaw === true,
            ...(remediationBaselineAt ? { remediationBaselineAt } : {}),
            history,
        };
    } catch (e) {
        // Hostile object (throwing getter, exotic proxy) · drop it rather than
        // taking the caller down with it.
        return null;
    }
}

/** Always returns a usable record; used internally where null is not an option. */
function ensureRecord(raw, nowMs) {
    const migrated = migrateRecord(raw);
    if (migrated) return migrated;
    return blankRecord(null, nowMs, null);
}

/**
 * A fresh review record for a newly detected leak.
 * `now` may be a Date, epoch-ms or ISO string. An unusable `now` degrades to
 * "due immediately" (dueAt null) rather than throwing.
 * Returns null when the leak has no id to key the record by.
 */
export function initialReview(leak, now) {
    if (!isPlainRecordish(leak)) return null;
    const id = leakKey(leak);
    if (!id) return null;
    const nowMs = toMs(now);
    const record = blankRecord(id, nowMs === null ? NaN : nowMs, str(leak.leakType).trim() || null);
    return record;
}

// ═══════════════════════════════════════════════════════════════════════════
// GRADING
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Session size weighting. A 2-spot session is weak evidence about a leak that
 * showed up in 47 real hands, so it moves the interval less than a 10-spot one.
 * Range 0.4 .. 1.0.
 */
function sessionWeight(total) {
    return clamp(total / 10, 0.4, 1);
}

function bandFor(score) {
    if (score >= BAND_STRONG) return 'strong';
    if (score >= BAND_PASS) return 'pass';
    if (score >= BAND_SHAKY) return 'shaky';
    return 'fail';
}

const EASE_DELTA = {
    strong: 0.1,
    pass: 0,
    shaky: -0.15,
    fail: -0.25,
};

/**
 * @param {number} prevInterval  days, already clamped
 * @param {number} reps          successful reps BEFORE this session
 * @param {number} ease
 * @param {string} band
 * @param {number} weight        sessionWeight()
 */
function nextInterval(prevInterval, reps, ease, band, weight) {
    if (band === 'fail') {
        // HARD reset. Not SM-2's soft decay: a leak you just failed is bleeding
        // EV in real games tomorrow, so it comes back tomorrow.
        return FIRST_INTERVAL_DAYS;
    }
    if (band === 'shaky') {
        // Half the interval, floor at one day · partial credit is not progress.
        return Math.max(MIN_INTERVAL_DAYS, prevInterval / 2);
    }
    if (reps <= 0) return FIRST_INTERVAL_DAYS;
    if (reps === 1) return SECOND_INTERVAL_DAYS;

    // 'pass' grows on a damped ease · 60-84% means "not fixed, just not awful".
    const effectiveEase = band === 'strong' ? ease : 1 + (ease - 1) * 0.6;
    const growth = 1 + (effectiveEase - 1) * weight;
    return Math.max(prevInterval, MIN_INTERVAL_DAYS) * growth;
}

/**
 * Grade a drill session against a review record and return the NEXT record.
 * The input record is never mutated.
 *
 * @param {object} record  previous record (any schema version, or junk)
 * @param {object} outcome { correct, total, evDelta? }
 *        evDelta is the change in this leak's measured EV cost (bb) since the
 *        last review: NEGATIVE means the leak is costing less, i.e. real play
 *        agrees the drilling worked. It nudges ease within a tight bound · it
 *        is corroborating evidence, never the primary signal (a single session
 *        of hands is far too noisy to drive the schedule on its own).
 * @param {Date|number|string} now
 */
export function gradeReview(record, outcome, now) {
    const nowMs = toMs(now);
    const prev = ensureRecord(record, nowMs === null ? NaN : nowMs);

    const total = int(outcome && outcome.total, 0, 0, 1000);
    const correct = int(outcome && outcome.correct, 0, 0, total);
    const reviewId = str(outcome && (outcome.reviewId || outcome.review_id)).trim().slice(0, 96);

    // An abandoned or empty session is not evidence. Return the normalised
    // record untouched so a stray call can never wipe someone's schedule.
    if (total <= 0) return prev;

    // A completion POST can be retried after the write succeeds but its
    // response is lost. Never advance the same review operation twice.
    if (reviewId && prev.history.some(entry => entry?.reviewId === reviewId)) return prev;

    const score = clamp(correct / total, 0, 1);
    const band = bandFor(score);
    const weight = sessionWeight(total);

    // ── ease ──────────────────────────────────────────────────────────────
    const evDeltaRaw = outcome ? num(outcome.evDelta, NaN) : NaN;
    const hasEvDelta = Number.isFinite(evDeltaRaw);
    const evNudge = hasEvDelta ? clamp(-clamp(evDeltaRaw, -100, 100) * 0.1, -0.15, 0.15) : 0;
    const ease = clamp(prev.ease + (EASE_DELTA[band] || 0) + evNudge, MIN_EASE, MAX_EASE);

    // ── reps / lapses / streak ────────────────────────────────────────────
    let reps = prev.reps;
    let lapses = prev.lapses;
    let strongStreak = prev.strongStreak;

    if (band === 'fail') {
        reps = 0;
        lapses = clamp(prev.lapses + 1, 0, 10000);
        strongStreak = 0;
    } else if (band === 'shaky') {
        // Hold position: no progress, no extra lapse.
        strongStreak = 0;
    } else {
        reps = clamp(prev.reps + 1, 0, 10000);
        strongStreak = band === 'strong' ? clamp(prev.strongStreak + 1, 0, 10000) : 0;
    }

    // ── interval ──────────────────────────────────────────────────────────
    const raw = nextInterval(prev.intervalDays, prev.reps, ease, band, weight);
    const intervalDays = round1(clamp(raw, MIN_INTERVAL_DAYS, MAX_INTERVAL_DAYS));

    const dueMs = nowMs === null ? null : nowMs + intervalDays * DAY_MS;

    // ── retirement ────────────────────────────────────────────────────────
    // Provisional only: RETIRE_AFTER_STRONG strong sessions in a row AND the
    // interval already at the cap. `dueQueue` un-retires a leak the moment
    // detection sees it again in real hands · reality outranks the scheduler.
    const retired = strongStreak >= RETIRE_AFTER_STRONG && intervalDays >= MAX_INTERVAL_DAYS;

    const entry = normaliseHistoryEntry({
        at: toIso(nowMs === null ? NaN : nowMs),
        correct,
        total,
        score,
        band,
        intervalDays,
        evDelta: hasEvDelta ? evDeltaRaw : null,
        reviewId: reviewId || null,
    });

    return {
        v: SCHEMA_VERSION,
        leakId: prev.leakId,
        leakType: prev.leakType,
        reps,
        lapses,
        // 3dp keeps ease stable across JSON round-trips without drifting.
        ease: Math.round(ease * 1000) / 1000,
        intervalDays,
        dueAt: toIso(dueMs === null ? NaN : dueMs),
        createdAt: prev.createdAt,
        lastReviewedAt: toIso(nowMs === null ? NaN : nowMs),
        lastScore: score,
        strongStreak,
        retired,
        history: entry ? [...prev.history, entry].slice(-HISTORY_LIMIT) : prev.history,
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// DUE / QUEUE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * A retired card is not due. A card with an UNREADABLE due date IS due ·
 * surfacing it lets the next grade repair it, whereas hiding it strands the
 * leak forever. An unreadable `now` returns false (we cannot honestly claim
 * anything is due without a clock).
 */
export function isDue(record, now) {
    const rec = migrateRecord(record);
    if (!rec || rec.retired) return false;
    const nowMs = toMs(now);
    if (nowMs === null) return false;
    const dueMs = toMs(rec.dueAt);
    if (dueMs === null) return true;
    return dueMs <= nowMs;
}

function toRecordArray(records) {
    if (Array.isArray(records)) return records;
    // Tolerate the { [leakId]: record } map shape a localStorage blob may hold.
    if (isPlainRecordish(records)) {
        try {
            return Object.keys(records).map(k => {
                const value = records[k];
                if (isPlainRecordish(value) && !value.leakId && !value.leak_id) {
                    return { ...value, leakId: k };
                }
                return value;
            });
        } catch (e) {
            return [];
        }
    }
    return [];
}

/** Leaks the user has already closed out are not review material. */
function isReviewableLeak(leak) {
    if (!isPlainRecordish(leak)) return false;
    if (!leakKey(leak)) return false;
    const status = str(leak.status).trim().toLowerCase();
    return status !== 'resolved';
}

/**
 * The ordered work queue.
 *
 * ORDERING (documented because it is a product decision, not a detail):
 *   1. OVERDUE FIRST, bucketed to whole days. Something you were meant to drill
 *      five days ago outranks today's work. Bucketing to whole days · rather
 *      than raw milliseconds · is what makes rule 2 matter: without it, an
 *      arbitrary one-second difference in due timestamps would decide every
 *      comparison and EV would never break a tie.
 *   2. Then EV IMPACT (evLossBB × occurrenceCount) descending, so the leak that
 *      is costing the user the most money is the one they see first.
 *   3. Then leak id ascending · purely so the output is deterministic.
 *
 * Also, deliberately:
 *   • a leak with NO record yet is included and treated as due today, so the
 *     day the Leak Finder detects something the user has work waiting;
 *   • a record whose leak has vanished (deleted, filtered out, never loaded) is
 *     silently dropped · we iterate leaks, not records;
 *   • a RETIRED card whose leak has been re-detected since the last review is
 *     revived (`revived: true`), because detection re-running over real hands
 *     is stronger evidence than the scheduler's optimism.
 *
 * @returns {Array<{leakId, leak, record, drill, isNew, revived, overdueDays, evImpact, dueAt}>}
 */
export function dueQueueAll(records, leaks, now) {
    const nowMs = toMs(now);
    if (nowMs === null) return [];
    if (!Array.isArray(leaks)) return [];

    const byId = new Map();
    for (const raw of toRecordArray(records)) {
        const rec = migrateRecord(raw);
        if (rec && rec.leakId) byId.set(rec.leakId, rec);
    }

    const rows = [];
    for (const leak of leaks) {
        if (!isReviewableLeak(leak)) continue;
        const id = leakKey(leak);
        const existing = byId.get(id) || null;

        const lastDetectedMs = toMs(leak.lastDetected);
        const lastReviewedMs = existing ? toMs(existing.lastReviewedAt) : null;
        const reDetected = lastDetectedMs !== null
            && (lastReviewedMs === null || lastDetectedMs > lastReviewedMs);

        let revived = false;
        if (existing && existing.retired) {
            if (!reDetected) continue;      // stays retired
            revived = true;                 // reality says otherwise
        }

        const record = existing || initialReview(leak, nowMs);
        if (!record) continue;

        if (existing && !revived && !isDue(existing, nowMs)) continue;

        const dueMs = toMs(record.dueAt);
        const overdueDays = dueMs === null ? 0 : Math.max(0, (nowMs - dueMs) / DAY_MS);

        rows.push({
            leakId: id,
            leak,
            record,
            drill: leakToDrill(leak),
            isNew: !existing,
            revived,
            overdueDays: round1(overdueDays),
            overdueBucket: Math.floor(overdueDays),
            evImpact: evImpact(leak),
            dueAt: record.dueAt,
        });
    }

    rows.sort((a, b) => {
        if (b.overdueBucket !== a.overdueBucket) return b.overdueBucket - a.overdueBucket;
        if (b.evImpact !== a.evImpact) return b.evImpact - a.evImpact;
        return a.leakId < b.leakId ? -1 : (a.leakId > b.leakId ? 1 : 0);
    });

    return rows;
}

/**
 * The same queue, capped at MAX_QUEUE · the shape every UI renders.
 *
 * Callers that need to say how much work exists in total (rather than how much
 * fits in one session) should read `dueQueueAll(...).length` instead of
 * inferring "10+" from a list that was sliced to exactly 10.
 */
export function dueQueue(records, leaks, now) {
    return dueQueueAll(records, leaks, now).slice(0, MAX_QUEUE);
}

// ═══════════════════════════════════════════════════════════════════════════
// STATS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Header numbers for the review UI.
 *
 *   dueCount    · non-retired records due at `now` (records only; brand-new
 *                 leaks with no record are counted by `dueQueue`, which is the
 *                 surface that knows about leaks).
 *   nextDueAt   · earliest strictly-FUTURE due date, so an empty queue can say
 *                 "next review Thursday". null when nothing is scheduled ahead.
 *   streak      · consecutive UTC days with at least one graded review, counted
 *                 back from today. Reviewing yesterday but not yet today keeps
 *                 the streak alive (it only breaks once a whole day is missed),
 *                 which is the behaviour every streak product uses.
 *   retiredCount · leaks that have gone quiet.
 */
export function reviewStats(records, now) {
    const nowMs = toMs(now);
    const list = toRecordArray(records).map(migrateRecord).filter(Boolean);

    let dueCount = 0;
    let retiredCount = 0;
    let activeCount = 0;
    let nextDueMs = null;
    const reviewDays = new Set();

    for (const rec of list) {
        if (rec.retired) {
            retiredCount++;
        } else {
            activeCount++;
            if (nowMs !== null) {
                if (isDue(rec, nowMs)) {
                    dueCount++;
                } else {
                    const dueMs = toMs(rec.dueAt);
                    if (dueMs !== null && dueMs > nowMs && (nextDueMs === null || dueMs < nextDueMs)) {
                        nextDueMs = dueMs;
                    }
                }
            }
        }
        const key = dayKey(toMs(rec.lastReviewedAt));
        if (key) reviewDays.add(key);
        if (Array.isArray(rec.history)) {
            for (const entry of rec.history) {
                const entryKey = dayKey(toMs(entry?.at));
                if (entryKey) reviewDays.add(entryKey);
            }
        }
    }

    let streak = 0;
    if (nowMs !== null && reviewDays.size > 0) {
        let cursor = nowMs;
        if (!reviewDays.has(dayKey(cursor))) cursor -= DAY_MS; // yesterday grace
        // Bounded loop: a decade of streak is already absurd, and this can
        // never spin on a corrupt date because the Set is finite.
        while (streak < 3650 && reviewDays.has(dayKey(cursor))) {
            streak++;
            cursor -= DAY_MS;
        }
    }

    return {
        dueCount,
        nextDueAt: toIso(nextDueMs === null ? NaN : nextDueMs),
        streak,
        retiredCount,
        activeCount,
        totalCount: list.length,
    };
}

// ═══════════════════════════════════════════════════════════════════════════
// PROGRESS TO RESOLUTION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * How far a leak is from provisional mastery, derived ONLY from graded drill
 * outcomes already in the record · never estimated, never fabricated.
 *
 * The scheduler's actual retirement condition is: interval at MAX_INTERVAL_DAYS
 * AND strongStreak >= RETIRE_AFTER_STRONG. Progress mirrors that condition
 * directly: 75% of the bar is interval growth (the long haul · weeks of spaced
 * repetition), 25% is the strong-session streak at the cap (the finishing
 * move). 100% is therefore reachable only via `retired`, exactly like the
 * schedule itself.
 *
 * `trend` compares the latest session's score with the mean of up to three
 * sessions before it: 'improving' | 'steady' | 'slipping', or null when there
 * are fewer than two graded sessions (one data point has no direction). A
 * latest-session fail is always 'slipping' · the interval just hard-reset,
 * and a bar that says otherwise would be lying.
 *
 * Pure and deterministic: same record in, same answer out. No clock.
 *
 * @param {object|null} record  review record in any schema version, or junk
 * @returns {{ started: boolean, retired: boolean, percent: number,
 *            stage: 'not-started'|'early'|'on-track'|'nearly-there'|'mastered',
 *            trend: 'improving'|'steady'|'slipping'|null, sessions: number }}
 */
export function resolutionProgress(record) {
    const rec = migrateRecord(record);
    const none = { started: false, retired: false, percent: 0, stage: 'not-started', trend: null, sessions: 0 };
    if (!rec) return none;

    const sessions = rec.history.length;
    const started = sessions > 0 || rec.reps > 0 || rec.lastReviewedAt !== null;
    if (!started && !rec.retired) return none;

    // ── trend ─────────────────────────────────────────────────────────────
    let trend = null;
    if (sessions >= 2) {
        const scores = rec.history
            .map(h => num(h && h.score, NaN))
            .filter(Number.isFinite);
        if (scores.length >= 2) {
            const latest = scores[scores.length - 1];
            const prior = scores.slice(-4, -1);
            const priorMean = prior.reduce((a, b) => a + b, 0) / prior.length;
            const latestBand = str(rec.history[rec.history.length - 1] && rec.history[rec.history.length - 1].band);
            if (latestBand === 'fail') trend = 'slipping';
            else if (latest - priorMean >= 0.1) trend = 'improving';
            else if (latest - priorMean <= -0.1) trend = 'slipping';
            else trend = 'steady';
        }
    }

    if (rec.retired) {
        return { started: true, retired: true, percent: 100, stage: 'mastered', trend, sessions };
    }

    const intervalProgress = clamp(rec.intervalDays / MAX_INTERVAL_DAYS, 0, 1);
    const streakProgress = clamp(rec.strongStreak / RETIRE_AFTER_STRONG, 0, 1);
    const percent = Math.round(75 * intervalProgress + 25 * streakProgress);

    const stage = percent >= 75 ? 'nearly-there' : (percent >= 35 ? 'on-track' : 'early');
    return { started: true, retired: false, percent, stage, trend, sessions };
}
