#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 🎯 TRIVIA DETERMINISTIC SEEDER (Track A — strategy categories)
 * ═══════════════════════════════════════════════════════════════════════════
 * Generates trivia questions for the 5 strategy categories using the same
 * deterministic engine that powers training games. NO Grok AI involved.
 *
 * Source data:  solved_spots_gold (5.3M solver outputs) + memory_charts_gold
 * Target table: trivia_questions
 *
 * Usage:
 *   node scripts/trivia-deterministic-seed.js --dry-run --category=gto_theory --target=10
 *   node scripts/trivia-deterministic-seed.js --live --category=gto_theory --target=1500
 *   node scripts/trivia-deterministic-seed.js --live --all
 *   node scripts/trivia-deterministic-seed.js --repair-ev --dry-run --all
 *   node scripts/trivia-deterministic-seed.js --repair-ev --live --all
 *
 * Categories handled:
 *   gto_theory, gto_scenarios, cash_game_situations, mtt_situations, icm_chip_ev
 *
 * Difficulty mix per category (defaults, all emitted spots >= 65% dominant freq):
 *   easy   = 20% (300/1500), uses scenarios with max freq ≥85% (clear best action)
 *   medium = 50% (750/1500), uses scenarios with max freq 72%-84% (mixed strategies)
 *   hard   = 30% (450/1500), uses scenarios with max freq 65%-71% (tighter GTO spots)
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ─── ENVIRONMENT (read from env, never hardcoded) ─────────────────────────
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createSolverOperatorPool } = require('./lib/solver-operator-db');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EARLY_IS_REPAIR_EV = process.argv.includes('--repair-ev');
if (!process.env.SUPABASE_DB_PASSWORD || (!EARLY_IS_REPAIR_EV && (!SUPABASE_URL || !SERVICE_KEY))) {
    console.error(
        'Missing credentials. EV repair requires SUPABASE_DB_PASSWORD. Seeding also requires '
        + 'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
    );
    process.exit(1);
}

const args = process.argv.slice(2);
const IS_DRY_RUN = args.includes('--dry-run');
const IS_LIVE = args.includes('--live');
const IS_ALL = args.includes('--all');
const IS_REPAIR_EV = args.includes('--repair-ev');
const VERBOSE = args.includes('--verbose');
const ARG_CATEGORY = args.find(a => a.startsWith('--category='))?.split('=')[1];
const ARG_TARGET = parseInt(args.find(a => a.startsWith('--target='))?.split('=')[1] || '0', 10);
const ARG_OFFSET = parseInt(args.find(a => a.startsWith('--offset='))?.split('=')[1] || '0', 10);
let selectTrustedSolverMatrix;
let createAuthoritativeTriviaSolverEv;
let sanitizeAuthoritativeTriviaSolverEv;
let operatorPool;

if (!IS_DRY_RUN && !IS_LIVE) {
    console.error('Usage: node scripts/trivia-deterministic-seed.js [--dry-run|--live] [--repair-ev] [--category=X] [--target=N] [--all]');
    process.exit(1);
}
if (IS_DRY_RUN && IS_LIVE) {
    console.error('Choose exactly one write mode: --dry-run or --live.');
    process.exit(1);
}

// ─── HTTP CLIENT ──────────────────────────────────────────────────────────
function createSupabaseRestHeaders(serviceKey) {
    const headers = {
        'apikey': serviceKey,
        'Content-Type': 'application/json',
    };

    // Modern Supabase secret keys are opaque API keys, not JWTs. Sending one
    // as a Bearer token makes PostgREST attempt JWT parsing and reject it.
    // Legacy service_role JWTs still require both headers for compatibility.
    if (!serviceKey.startsWith('sb_secret_')) {
        headers.Authorization = `Bearer ${serviceKey}`;
    }

    return headers;
}

const HEADERS = SERVICE_KEY ? createSupabaseRestHeaders(SERVICE_KEY) : null;

async function fetchWithRetry(url, options) {
    let response;
    let lastError;
    for (let attempt = 0; attempt < 6; attempt++) {
        try {
            response = await fetch(url, options);
            if (response.ok || !(response.status === 429 || (response.status >= 500 && response.status <= 526))) return response;
        } catch (error) {
            lastError = error;
        }
        await new Promise(resolve => setTimeout(resolve, Math.min(10000, 1000 * (2 ** attempt))));
    }
    if (response) return response;
    throw lastError || new Error('Supabase request failed before receiving a response');
}

const SOLVER_TABLE_COLUMNS = {
    solved_spots_gold: new Set([
        'id', 'scenario_hash', 'street', 'stack_depth', 'game_type',
        'strategy_matrix', 'strategy_matrix_v2', 'solver_version',
        'solver_binary_checksum', 'machine_id', 'pipeline_commit',
        'manifest_version', 'manifest_checksum', 'source_artifact_checksum',
        'quality_status', 'audited_at',
    ]),
    memory_charts_gold: new Set([
        'chart_id', 'game_type', 'stack_depth', 'hero_position',
        'villain_action', 'hand_matrix',
    ]),
};

const SOLVER_TABLE_ORDER_BY = {
    solved_spots_gold: 'id',
    memory_charts_gold: 'chart_id',
};

function assertSolverColumn(column, table) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(column) || !SOLVER_TABLE_COLUMNS[table].has(column)) {
        throw new Error(`Unsupported solver warehouse column: ${table}.${column}`);
    }
    return `"${column}"`;
}

async function querySolverWarehouse(table, params = '') {
    const query = new URLSearchParams(String(params).replace(/^\?/, ''));
    const requestedColumns = (query.get('select') || '*').split(',');
    if (requestedColumns.length === 1 && requestedColumns[0] === '*') {
        throw new Error('Solver warehouse reads must use an explicit column allowlist.');
    }
    const columns = requestedColumns.map(column => assertSolverColumn(column.trim(), table)).join(', ');
    const values = [];
    const predicates = [];
    for (const column of ['game_type', 'street']) {
        const filter = query.get(column);
        if (filter) {
            const match = filter.match(/^eq\.(.+)$/);
            if (!match) throw new Error(`Unsupported solver warehouse filter: ${column}`);
            values.push(match[1]);
            predicates.push(`${assertSolverColumn(column, table)} = $${values.length}`);
        }
    }
    const limit = Number(query.get('limit') || 1000);
    const offset = Number(query.get('offset') || 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000
        || !Number.isInteger(offset) || offset < 0) {
        throw new Error('Solver warehouse pagination is invalid or exceeds the 1,000-row page bound.');
    }
    const where = predicates.length ? ` WHERE ${predicates.join(' AND ')}` : '';
    if (!operatorPool) operatorPool = createSolverOperatorPool({ statementTimeout: 120_000, max: 2 });
    const orderBy = assertSolverColumn(SOLVER_TABLE_ORDER_BY[table], table);
    // `solver_provenance_active` is computed in the same database snapshot as
    // the artifact read. A well-shaped V2 JSON blob alone is not authority:
    // its exact catalog identity and provenance tuple must both still be live.
    const authorityProjection = table === 'solved_spots_gold' ? `,
      EXISTS (
        SELECT 1
        FROM public.training_solver_artifact_catalog AS catalog
        JOIN public.training_solver_provenance_authority AS authority
          ON authority.machine_id = public."solved_spots_gold".machine_id
         AND authority.solver_version = public."solved_spots_gold".solver_version
         AND authority.solver_binary_checksum = public."solved_spots_gold".solver_binary_checksum
         AND authority.pipeline_commit = public."solved_spots_gold".pipeline_commit
         AND authority.manifest_version = public."solved_spots_gold".manifest_version
         AND authority.manifest_checksum = public."solved_spots_gold".manifest_checksum
         AND authority.source_combo_order_sha256 =
             public."solved_spots_gold".strategy_matrix_v2 ->> 'source_combo_order_sha256'
         AND authority.training_game_contracts_sha256 =
             public."solved_spots_gold".strategy_matrix_v2 ->> 'training_game_contracts_sha256'
         AND authority.retired_at IS NULL
        WHERE catalog.artifact_id = public."solved_spots_gold".id
          AND catalog.scenario_hash = public."solved_spots_gold".scenario_hash
          AND catalog.game_type = public."solved_spots_gold".game_type
          AND catalog.stack_depth = public."solved_spots_gold".stack_depth
          AND catalog.street = public."solved_spots_gold".street
          AND catalog.hero_position = public."solved_spots_gold".strategy_matrix_v2 ->> 'position'
          AND public."solved_spots_gold".quality_status = 'validated'
          AND public."solved_spots_gold".audited_at IS NOT NULL
      ) AS solver_provenance_active` : '';
    const result = await operatorPool.query(
        `SELECT ${columns}${authorityProjection} FROM public."${table}"${where} ORDER BY ${orderBy} ASC LIMIT ${limit} OFFSET ${offset}`,
        values,
    );
    return result.rows;
}

async function supabaseQuery(table, params = '', extraHeaders = {}) {
    if (Object.prototype.hasOwnProperty.call(SOLVER_TABLE_COLUMNS, table)) {
        return querySolverWarehouse(table, params);
    }
    const res = await fetchWithRetry(`${SUPABASE_URL}/rest/v1/${table}${params}`, {
        headers: { ...HEADERS, ...extraHeaders },
    });
    if (!res.ok) {
        const t = await res.text();
        throw new Error(`Query ${table} ${res.status}: ${t.slice(0, 200)}`);
    }
    return res.json();
}

/**
 * Paginate through a filter to fetch up to maxRows scenarios.
 * PostgREST has a default max of 1000 per request; we paginate via offset.
 *
 * `startOffset` makes --offset functional. The flag was parsed at the top of
 * this file and then never used, so every re-run re-walked the same first 5,000
 * rows of a 5.3M-row solver table, rebuilt the same scenarios and discarded
 * them all as duplicates. Passing --offset=5000 on the second run scans fresh
 * pages instead.
 */
async function supabaseQueryPaginated(table, baseParams, maxRows = 5000, startOffset = 0) {
    const all = [];
    const PAGE = 1000;
    for (let offset = startOffset; all.length < maxRows; offset += PAGE) {
        const params = `${baseParams}${baseParams.includes('?') ? '&' : '?'}limit=${PAGE}&offset=${offset}`;
        const page = await supabaseQuery(table, params);
        if (!page || page.length === 0) break;
        all.push(...page);
        if (page.length < PAGE) break;
    }
    return all.slice(0, maxRows);
}

async function supabaseInsert(table, rows) {
    const res = await fetchWithRetry(`${SUPABASE_URL}/rest/v1/${table}`, {
        method: 'POST',
        headers: { ...HEADERS, 'Prefer': 'return=minimal' },
        body: JSON.stringify(rows),
    });
    if (!res.ok) {
        const t = await res.text();
        throw new Error(`Insert ${table} ${res.status}: ${t.slice(0, 300)}`);
    }
    return true;
}

async function supabaseCount(table, filter = '') {
    const res = await fetchWithRetry(`${SUPABASE_URL}/rest/v1/${table}?select=id${filter}&limit=1`, {
        headers: { ...HEADERS, 'Prefer': 'count=exact' },
    });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Count ${table} ${res.status}: ${body.slice(0, 200)}`);
    }
    const cr = res.headers.get('content-range') || '';
    return cr ? parseInt(cr.split('/')[1] || '0', 10) : 0;
}

// ─── DETERMINISTIC LOGIC (ported from DeterministicGTOEngine + reseed script) ──

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const RANK_VAL = Object.fromEntries(RANKS.map((r, i) => [r, i]));

const ACTION_LABELS = {
    'c': 'Check', 'x': 'Check', 'f': 'Fold', 'fold': 'Fold', 'push': 'Push All-In',
    'b16': 'Bet 16% pot', 'b20': 'Bet 20% pot', 'b25': 'Bet 25% pot',
    'b33': 'Bet 33% pot', 'b40': 'Bet 40% pot', 'b45': 'Bet 45% pot',
    'b50': 'Bet 50% pot', 'b55': 'Bet 55% pot', 'b60': 'Bet 60% pot',
    'b66': 'Bet 67% pot', 'b75': 'Bet 75% pot', 'b80': 'Bet 80% pot',
    'b100': 'Bet pot', 'b125': 'Bet 125% pot', 'b150': 'Overbet 150%',
    'b200': 'Overbet 200%', 'b300': 'Overbet 300%', 'allin': 'All-In', 'r': 'Raise',
};

const POT_BY_STREET = { 'preflop': 2.5, 'flop': 6, 'turn': 14, 'river': 30 };
const VILLAIN_MAP = { 'BTN': 'BB', 'SB': 'BB', 'BB': 'BTN', 'UTG': 'BB', 'MP': 'BB', 'CO': 'BTN', 'HJ': 'CO', 'UTG+1': 'BB', 'MP+1': 'BB' };
const MIN_DOMINANT_FREQ = 0.65;
const MAX_POT_TO_STACK_RATIO = 1.5;

function formatHeroPositionPhrase(heroPos) {
    const pos = String(heroPos || '').trim().toUpperCase();
    switch (pos) {
        case 'BTN': return 'on the Button';
        case 'BB': return 'in the Big Blind';
        case 'SB': return 'in the Small Blind';
        case 'CO': return 'in the Cutoff';
        case 'HJ': return 'in the Hijack';
        case 'UTG': return 'Under The Gun';
        case 'MP': return 'in Middle Position';
        case 'UTG+1': return 'Under The Gun +1';
        case 'UTG+2': return 'Under The Gun +2';
        case 'MP+1': return 'in Middle Position +1';
        case 'LJ': return 'in the Lojack';
        default: return pos ? `in ${pos}` : 'in position';
    }
}

function extractExplicitActionHistory(scenario, sm) {
    const raw = scenario?.action_history
        || scenario?.actionHistory
        || sm?.action_history
        || sm?.actionHistory
        || sm?.street_narrative
        || sm?.streetNarrative
        || scenario?.strategy_matrix_v2?.action_history
        || scenario?.strategy_matrix_v2?.actionHistory
        || '';
    const cleaned = String(raw || '').trim();
    return cleaned.length >= 12 ? cleaned : null;
}

function getActionLabel(code) {
    if (ACTION_LABELS[code]) return ACTION_LABELS[code];
    const bm = code.match(/^b(\d+)$/);
    if (bm) return `Bet ${bm[1]}% pot`;
    const rm = code.match(/^r(\d+)$/);
    if (rm) return `Raise ${rm[1]}%`;
    return code.toUpperCase();
}

function parseBoardFromHash(hash) {
    if (!hash) return [];
    const parts = hash.split('_');
    const boardStr = parts[parts.length - 1];
    if (!boardStr || boardStr.length < 4) return [];
    const cards = [];
    for (let i = 0; i < boardStr.length; i += 2) {
        if (i + 1 < boardStr.length) {
            const card = boardStr.substring(i, i + 2);
            if (/^[2-9TJQKA][shdc]$/i.test(card)) cards.push(card);
        }
    }
    return cards;
}

function extractPositionFromHash(hash) {
    if (!hash) return 'BTN';
    const POSITIONS = ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO', 'HJ'];
    for (const part of hash.split('_')) {
        if (POSITIONS.includes(part.toUpperCase())) return part.toUpperCase();
    }
    return 'BTN';
}

function hashSeed(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0; }
    return Math.abs(h);
}

/** Mulberry32: deterministic without the low-bit modulo bias of the old LCG. */
function deterministicRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Build a deterministic question from a solved_spots_gold row.
 * Mirrors DeterministicGTOEngine.buildQuestionFromScenario.
 *
 * Returns null if scenario has no usable strategy data.
 */
function buildQuestionFromScenario(scenario, questionIndex) {
    // Use the same source-aware trust boundary as Training. This bridges and
    // validates V2, rejects corrupt V2 without a V1 fallback, and prevents the
    // legacy V1 EV/regret channel `f` from ever becoming a Fold answer.
    const sm = selectTrustedSolverMatrix(scenario) || {};
    const actions = sm.actions || [];
    const frequencies = sm.frequencies || {};
    const handEVs = sm.hand_evs || {};
    if (actions.length === 0) return null;

    // Pick a sample action with frequencies, then find hands with non-zero freq somewhere
    const sampleAction = actions.find(a => frequencies[a]) || actions[0];
    const handFreqs = frequencies[sampleAction] || {};
    const allHands = Object.keys(handFreqs).filter(h => {
        if (!h || h.length < 2) return false;
        return actions.some(a => {
            const f = frequencies[a]?.[h];
            return typeof f === 'number' && f > 0;
        });
    });
    if (allHands.length === 0) return null;

    const seed = hashSeed(`${scenario.scenario_hash || scenario.id}_${questionIndex}`);
    const heroHand = allHands[seed % allHands.length];
    const solverEvData = createAuthoritativeTriviaSolverEv({
        row: scenario,
        matrix: sm,
        heroHand,
    });

    // Per-action frequencies for this hand
    const handActions = {};
    const validActions = [];
    let optimalAction = null;
    let maxFreq = -1;
    actions.forEach(a => {
        const f = frequencies[a]?.[heroHand];
        if (typeof f === 'number' && f >= 0 && f <= 1) {
            handActions[a] = f;
            validActions.push(a);
            if (f > maxFreq) { maxFreq = f; optimalAction = a; }
        }
    });
    if (!optimalAction || validActions.length === 0) return null;

    // Solver exports are not guaranteed to arrive pre-normalized (some v2
    // rows store independently rounded action weights). Normalize the hand's
    // action vector before difficulty, explanations or metadata use it. The
    // old path could literally teach "Check 84%, Bet 48%" and classify a
    // 132%-total vector as a pure/easy spot.
    const rawActionTotal = validActions.reduce((sum, action) => sum + (handActions[action] || 0), 0);
    if (!(rawActionTotal > 0)) return null;
    optimalAction = null;
    maxFreq = -1;
    validActions.forEach(action => {
        handActions[action] = handActions[action] / rawActionTotal;
        if (handActions[action] > maxFreq) {
            maxFreq = handActions[action];
            optimalAction = action;
        }
    });

    // Skip coin-flip / low-conviction mixes (<65% dominant frequency) so trivia
    // never grades a near-50/50 solver mix as a single right/wrong answer.
    if (maxFreq < MIN_DOMINANT_FREQ) return null;

    // GTO frequencies normalized to 100
    const gtoFrequencies = {};
    validActions.forEach(a => { gtoFrequencies[a] = Math.round((handActions[a] || 0) * 100); });
    const total = Object.values(gtoFrequencies).reduce((s, v) => s + v, 0);
    if (total > 0 && total !== 100) {
        Object.keys(gtoFrequencies).forEach(k => {
            gtoFrequencies[k] = Math.round(gtoFrequencies[k] * 100 / total);
        });
        const newTotal = Object.values(gtoFrequencies).reduce((s, v) => s + v, 0);
        if (newTotal !== 100) gtoFrequencies[optimalAction] += (100 - newTotal);
    }

    // Build options (up to 4), HIGHEST FREQUENCY FIRST.
    //
    // This used to be `validActions.slice(0, 4)` on the UNSORTED action list
    // while optimalAction was the max-frequency action across ALL of them. On
    // any node with more than four valid actions — routine on turn and river
    // nodes with several bet sizes — the optimal action could sit at index 4 or
    // beyond, get sliced away, and leave correctIndex = -1. The row was then
    // rejected downstream as "correct_index out of range", silently discarding
    // every multi-sizing scenario the solver table is richest in.
    const topActions = [...validActions].sort((a, b) => (handActions[b] || 0) - (handActions[a] || 0));
    const options = topActions.slice(0, 4).map(a => ({
        id: a,
        text: getActionLabel(a),
        frequency: gtoFrequencies[a],
    }));
    // ── Distractor quality (2026-08-16) ───────────────────────────────────
    // Three defects were measured in the 11,197-question pool this produced:
    //
    //  1. POSITION LEAKED THE ANSWER. Options were emitted highest-frequency
    //     first and correctIndex was then looked up inside that sorted list, so
    //     position was a deterministic function of solver output. Result:
    //     correct_index was 1 for 57.2% of the entire pool against a 25% random
    //     baseline. Answering B every time scored 57% with no poker knowledge.
    //
    //  2. THE SAME FOUR OPTIONS, THOUSANDS OF TIMES. Padding drew from a fixed
    //     array in fixed order, so every thin node produced the identical set
    //     ["Bet 16% pot","Check","Fold","Bet 33% pot"] — 6,285 questions shared
    //     exactly that. Dan's report was "the answer options are all very
    //     similar"; this is why.
    //
    //  3. THE ANSWER WAS ALMOST ALWAYS THE ONE REAL OPTION. Fillers carry
    //     frequency 0, so on a thin node the only action the solver actually
    //     plays is the answer. "Check" was correct on 78.5% of these. Even with
    //     positions shuffled, picking the non-filler option still wins.
    //
    // (3) is not fixable by shuffling — it is a question-selection problem. A
    // spot the solver plays one way ~100% of the time is not a quiz question,
    // it is a lookup with three arbitrary decoys. So such spots are now
    // SKIPPED, and distractors are drawn from actions the solver genuinely
    // mixes at this node.
    const MIN_MIXED_ACTIONS = 2;      // need a real decision, not a pure action
    const MIN_DISTRACTOR_FREQ = 5;    // percent — a decoy must be a live option

    const liveOptions = options.filter(o => (o.frequency || 0) >= MIN_DISTRACTOR_FREQ);
    if (liveOptions.length < MIN_MIXED_ACTIONS) {
        // Degenerate node: one dominant action and nothing the solver mixes.
        // Previously this became a question padded with fixed decoys.
        return null;
    }

    // Top up to 4 from OTHER SIZINGS OF THE SAME FAMILY so the decoys are
    // plausible rather than obviously synthetic, chosen per-question instead of
    // from one fixed ordered list.
    const SIZING_POOL = ['b16', 'b20', 'b25', 'b33', 'b40', 'b45', 'b50', 'b75', 'b100'];
    const answerIsBet = String(optimalAction).startsWith('b');
    const candidatePool = (answerIsBet
        ? SIZING_POOL
        : [...SIZING_POOL, 'c', 'f', 'r', 'allin']
    ).filter(x => !options.some(o => o.id === x));

    // Deterministic-but-varied pick: seeded off the scenario hash so re-seeding
    // the same node is reproducible, while different nodes differ.
    let optSeed = 0;
    const hashStr = String(scenario.scenario_hash || heroHand || '');
    for (let i = 0; i < hashStr.length; i++) optSeed = (optSeed * 31 + hashStr.charCodeAt(i)) & 0x7fffffff;
    const optionRandom = deterministicRandom(optSeed);
    const pickNext = () => {
        if (!candidatePool.length) return null;
        return candidatePool.splice(Math.floor(optionRandom() * candidatePool.length), 1)[0];
    };
    while (options.length < 4) {
        const fa = pickNext();
        if (!fa) break;
        options.push({ id: fa, text: getActionLabel(fa), frequency: 0 });
    }
    if (options.length < 4) return null; // can't build 4-option

    // Finally: shuffle, so position carries no information. correctIndex is
    // computed AFTER this (see below), against the shuffled array.
    for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(optionRandom() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
    }

    // Board / position / explanation
    const board = parseBoardFromHash(scenario.scenario_hash);
    const heroPos = extractPositionFromHash(scenario.scenario_hash);
    const heroPosPhrase = formatHeroPositionPhrase(heroPos);
    const villainPos = VILLAIN_MAP[heroPos] || 'BB';
    const street = scenario.street || 'flop';
    const stackDepth = Number(scenario.stack_depth || 100);
    if (!Number.isFinite(stackDepth) || stackDepth <= 0) return null;

    let questionText;
    let potSize = null;
    if (street === 'preflop') {
        questionText = `You hold ${heroHand} ${heroPosPhrase} preflop vs ${villainPos} (${stackDepth}BB effective). What is the GTO play?`;
    } else {
        const rawPot = Number(sm.pot_bb ?? sm.pot_size_bb ?? sm.pot_size ?? scenario.pot_size ?? POT_BY_STREET[street] ?? POT_BY_STREET.flop);
        potSize = Number.isFinite(rawPot) && rawPot > 0 ? rawPot : (POT_BY_STREET[street] || POT_BY_STREET.flop);
        // Never emit impossible pot math (potSize > stackDepth * 1.5).
        if (potSize > stackDepth * MAX_POT_TO_STACK_RATIO) return null;
        // Require explicit actionHistory / street narrative on postflop spots so
        // contextless river/turn/flop stubs can never be generated again.
        const actionHistory = extractExplicitActionHistory(scenario, sm);
        if (!actionHistory) return null;

        const boardText = board.length > 0 ? ` Board: ${board.join(' ')}.` : '';
        const historyText = /[.!?]$/.test(actionHistory) ? actionHistory : `${actionHistory}.`;
        questionText = `You hold ${heroHand} ${heroPosPhrase} vs ${villainPos} on the ${street} `
            + `(${stackDepth}BB effective, pot ${potSize}BB). ${historyText}${boardText} What is the GTO play?`;
    }

    const freqPct = (maxFreq * 100).toFixed(0);
    let explanation;
    if (maxFreq >= 0.95) {
        explanation = `GTO solver: pure ${getActionLabel(optimalAction)} (${freqPct}%). ${heroHand} has a clear optimal line on the ${street}.`;
    } else {
        const mixedParts = validActions
            .filter(a => handActions[a] > 0.01)
            .sort((a, b) => handActions[b] - handActions[a])
            .map(a => `${getActionLabel(a)} ${(handActions[a] * 100).toFixed(0)}%`)
            .join(', ');
        explanation = `GTO solver mixes: ${mixedParts}. The primary line is ${getActionLabel(optimalAction)} at ${freqPct}%.${maxFreq < 0.72 ? ' This is a close mixed spot where the primary line still leads.' : ''}`;
    }
    // Restate the scenario in the explanation. Besides being more educational,
    // this guarantees the >=80 character depth the shared validator requires
    // (QUAL-04) on the short pure-action explanations.
    explanation = `${heroHand} ${heroPosPhrase} vs ${villainPos} on the ${street} at `
        + `${stackDepth}BB effective`
        + (board.length > 0 ? `, board ${board.join(' ')}` : '')
        + `. ${explanation}`;

    return {
        questionText,
        options, // [{id,text,frequency}]
        correctAction: optimalAction,
        correctIndex: options.findIndex(o => o.id === optimalAction),
        explanation,
        gtoFrequencies,
        maxFreq,
        scenarioHash: scenario.scenario_hash,
        scenarioId: scenario.id,
        heroHand,
        board,
        heroPos,
        villainPos,
        street,
        stackDepth: scenario.stack_depth,
        gameType: scenario.game_type,
        isMixedStrategy: maxFreq < 0.95 && validActions.filter(a => handActions[a] > 0.05).length > 1,
        solverEvData,
    };
}

/**
 * Build a deterministic question from a memory_charts_gold row (push/fold).
 * Used for icm_chip_ev and mtt_situations short-stack categories.
 */
function buildQuestionFromChart(chart, questionIndex) {
    const handMatrix = chart.hand_matrix || {};
    const hands = Object.keys(handMatrix);
    if (hands.length === 0) return null;

    const seed = hashSeed(`${chart.chart_id}_${questionIndex}`);
    const heroHand = hands[seed % hands.length];
    const hd = handMatrix[heroHand];
    if (!hd || typeof hd.push !== 'number') return null;

    const pushFreq = hd.push;
    const maxFreq = Math.max(pushFreq, 1 - pushFreq);
    if (maxFreq < MIN_DOMINANT_FREQ) return null;
    const correctAction = pushFreq > 0.5 ? 'push' : 'fold';
    const stackDepth = chart.stack_depth || 10;
    const heroPos = chart.hero_position || 'BTN';
    const heroPosPhrase = formatHeroPositionPhrase(heroPos);
    const villainAction = chart.villain_action || 'Folded to you';

    const gtoFrequencies = {
        push: Math.round(pushFreq * 100),
        fold: Math.round((1 - pushFreq) * 100),
    };
    const fsum = gtoFrequencies.push + gtoFrequencies.fold;
    if (fsum !== 100) gtoFrequencies[correctAction] += (100 - fsum);

    // Binary push/fold solver contract: emit the exact two legal actions from
    // memory_charts_gold ('Jam all-in' vs 'Fold') rather than inventing unmodeled
    // min-raise or limp decoys with frequency 0.
    const options = [
        { id: 'push', text: 'Jam all-in', frequency: gtoFrequencies.push },
        { id: 'fold', text: 'Fold', frequency: gtoFrequencies.fold },
    ];

    // Stable option permutation so Jam all-in / Fold split evenly across A and B.
    const optionRandom = deterministicRandom(hashSeed(`${chart.chart_id}:${heroHand}:${questionIndex}:options`));
    for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(optionRandom() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
    }

    const explanation = correctAction === 'push'
        ? `ICM push/fold chart: ${heroHand} pushes ${gtoFrequencies.push}% of the time ${heroPosPhrase} at ${stackDepth}BB effective. At this depth the hand carries enough raw equity and enough fold equity that shoving beats every alternative line.`
        : `ICM push/fold chart: ${heroHand} pushes only ${gtoFrequencies.push}% of the time ${heroPosPhrase} at ${stackDepth}BB effective. The hand lacks either the fold equity or the equity-when-called to jam profitably here, so folding is correct.`;

    const questionText = `You are ${heroPosPhrase} with ${heroHand} at ${stackDepth}BB effective. ${villainAction}. What is the optimal action?`;

    return {
        questionText,
        options,
        correctAction,
        correctIndex: options.findIndex(o => o.id === correctAction),
        explanation,
        gtoFrequencies,
        maxFreq,
        chartId: chart.chart_id,
        heroHand,
        heroPos,
        stackDepth,
        gameType: chart.game_type || 'Tournament',
        isMixedStrategy: pushFreq > 0.05 && pushFreq < 0.95,
    };
}

// ─── CATEGORY ROUTING ─────────────────────────────────────────────────────

// Each category has a list of (table, filter) sources scanned in order.
// Mix street types to get a healthy spread of easy (clear-action), medium, hard (mixed-strategy) scenarios.
// River and turn data tend to have more close-spot (hard) scenarios; flop has more pure-action (easy).
const CATEGORY_CONFIG = {
    gto_theory: {
        sources: [
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.flop' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.flop' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.river' },
        ],
    },
    gto_scenarios: {
        sources: [
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.flop' },
        ],
    },
    cash_game_situations: {
        sources: [
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.flop' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.cash&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.flop' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.9max_cash&street=eq.river' },
        ],
    },
    mtt_situations: {
        sources: [
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_chipev&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_chipev&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_chipev&street=eq.flop' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_9max_chipev&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_9max_chipev&street=eq.flop' },
            { table: 'memory_charts_gold', filter: '' },
        ],
    },
    icm_chip_ev: {
        sources: [
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_icm&street=eq.river' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_icm&street=eq.turn' },
            { table: 'solved_spots_gold', filter: '&game_type=eq.mtt_icm&street=eq.flop' },
            { table: 'memory_charts_gold', filter: '' },
        ],
    },
};

const DIFFICULTY_MIX = { easy: 0.20, medium: 0.50, hard: 0.30 };

/**
 * Map (maxFreq) → difficulty bucket (all emitted spots have maxFreq >= MIN_DOMINANT_FREQ = 0.65).
 * easy   = max freq ≥ 0.85 (very clear best action)
 * medium = max freq ≥ 0.72 (clear primary action with secondary mix)
 * hard   = max freq < 0.72 (tighter decisive mixed strategy, 65%-71%)
 */
function classifyDifficulty(question) {
    const f = question.maxFreq;
    if (f >= 0.85) return 'easy';
    if (f < 0.72) return 'hard';
    return 'medium';
}

// ─── VALIDATOR ────────────────────────────────────────────────────────────

// This script deliberately used only its own weak shape check, so thousands of
// solver-derived rows entered the pool without ever meeting the standard every
// other seeding path enforces. Rows now clear the shape check AND the shared
// 5-check validator (STRUCT / SYNC / MATH / LOGIC / QUAL).
const { validateQuestion } = require('./trivia-qa-validator');

function validateTriviaRow(row, errors) {
    if (!row.question || row.question.length < 10) errors.push('Short question');
    const isBinaryChartRow = Boolean(row.engine_metadata?.chart_id);
    const expectedOptionCount = isBinaryChartRow ? 2 : 4;
    if (!Array.isArray(row.options) || row.options.length !== expectedOptionCount) {
        errors.push(`Need ${expectedOptionCount} options`);
    }
    if (!Number.isInteger(row.correct_index) || row.correct_index < 0 || row.correct_index >= (row.options?.length || 0)) {
        errors.push('correct_index out of range');
    }
    const optTexts = row.options || [];
    const distinct = new Set(optTexts).size;
    if (distinct !== optTexts.length) errors.push('Duplicate option texts');
    if (!row.explanation || row.explanation.length < 20) errors.push('Short explanation');
    const frequencyTotal = Object.values(row.engine_metadata?.gto_frequencies || {})
        .reduce((sum, value) => sum + (Number(value) || 0), 0);
    if (frequencyTotal !== 100) errors.push(`GTO frequencies total ${frequencyTotal}, expected 100`);
    if (errors.length > 0) return false;

    const qa = validateQuestion(row);
    if (!qa.valid) {
        errors.push(...qa.errors);
        return false;
    }
    return true;
}

// ─── ROW BUILDER (engine output → trivia_questions row) ───────────────────

function buildTriviaRow(question, category, difficulty) {
    const optionTexts = question.options.map(o => o.text);
    return {
        category,
        difficulty,
        question: question.questionText,
        options: optionTexts,
        correct_index: question.correctIndex,
        explanation: question.explanation,
        subcategory: `det3:${question.scenarioHash || question.chartId || 'unknown'}:${question.heroHand}`,
        quality_score: question.maxFreq >= 0.95 ? 10 : question.maxFreq >= 0.70 ? 8 : 6,
        source: 'deterministic',
        engine_metadata: {
            engine: 'trivia-deterministic-seed',
            engine_version: 3,
            scenario_hash: question.scenarioHash || null,
            scenario_id: question.scenarioId || null,
            chart_id: question.chartId || null,
            hero_hand: question.heroHand || null,
            hero_position: question.heroPos || null,
            villain_position: question.villainPos || null,
            street: question.street || null,
            stack_depth: question.stackDepth || null,
            game_type: question.gameType || null,
            gto_frequencies: question.gtoFrequencies || null,
            ...(question.solverEvData ? { ev_data: question.solverEvData } : {}),
            correct_action: question.correctAction || null,
            mixed_strategy: question.isMixedStrategy === true,
        },
    };
}

// ─── DEDUP CACHE ──────────────────────────────────────────────────────────

async function loadExistingSubcategorySet(category) {
    // Pull existing subcategory tags to avoid duplicates
    const existing = new Set();
    let lastId = null;
    while (true) {
        const cursor = lastId ? `&id=gt.${lastId}` : '';
        const rows = await supabaseQuery('trivia_questions',
            `?category=eq.${category}&select=id,subcategory&order=id.asc${cursor}&limit=1000`);
        if (!rows || rows.length === 0) break;
        for (const r of rows) {
            if (r.subcategory) existing.add(r.subcategory);
        }
        if (rows.length < 1000) break;
        lastId = rows[rows.length - 1]?.id;
        if (!lastId) throw new Error('Trivia subcategory pagination returned no cursor.');
    }
    return existing;
}

function normalizeQuestion(text) {
    return String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

let servableQuestionsCache = null;
async function loadServableQuestionSet() {
    if (servableQuestionsCache) return servableQuestionsCache;
    const existing = new Set();
    let lastId = null;
    while (true) {
        const cursor = lastId ? `&id=gt.${lastId}` : '';
        const rows = await supabaseQuery(
            'trivia_questions',
            `?quality_score=gte.6&select=id,question&order=id.asc${cursor}&limit=1000`
        );
        if (!rows || rows.length === 0) break;
        for (const row of rows) {
            const norm = normalizeQuestion(row.question);
            if (norm) existing.add(norm);
        }
        if (rows.length < 1000) break;
        lastId = rows[rows.length - 1]?.id;
        if (!lastId) throw new Error('Servable-question pagination returned no cursor.');
    }
    servableQuestionsCache = existing;
    return servableQuestionsCache;
}

async function loadDeterministicEvRepairRows(category = null) {
    const rows = [];
    let lastId = null;
    while (true) {
        if (!operatorPool) operatorPool = createSolverOperatorPool({ statementTimeout: 120_000, max: 2 });
        const page = (await operatorPool.query(`
          SELECT id, category, engine_metadata
          FROM public.trivia_questions
          WHERE source = 'deterministic'
            AND ($1::text IS NULL OR category = $1::text)
            AND ($2::uuid IS NULL OR id > $2::uuid)
          ORDER BY id ASC
          LIMIT 1000
        `, [category, lastId])).rows;
        if (!page || page.length === 0) break;
        rows.push(...page);
        if (page.length < 1000) break;
        lastId = page[page.length - 1]?.id;
        if (!lastId) throw new Error('EV repair pagination returned no cursor.');
    }
    return rows;
}

async function loadAuthoritativeSolverArtifactsById(artifactIds) {
    const ids = [...new Set(artifactIds)].filter(id => (
        typeof id === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ));
    if (ids.length === 0) return [];
    if (!operatorPool) operatorPool = createSolverOperatorPool({ statementTimeout: 120_000, max: 2 });
    const result = await operatorPool.query(`
      SELECT
        artifact.id, artifact.scenario_hash, artifact.street, artifact.stack_depth,
        artifact.game_type, artifact.strategy_matrix_v2, artifact.solver_version,
        artifact.solver_binary_checksum, artifact.machine_id, artifact.pipeline_commit,
        artifact.manifest_version, artifact.manifest_checksum,
        artifact.source_artifact_checksum, artifact.quality_status,
        artifact.audited_at, true AS solver_provenance_active
      FROM public.training_solver_artifact_catalog AS catalog
      JOIN public.solved_spots_gold AS artifact
        ON artifact.id = catalog.artifact_id
       AND artifact.scenario_hash = catalog.scenario_hash
       AND artifact.game_type = catalog.game_type
       AND artifact.stack_depth = catalog.stack_depth
       AND artifact.street = catalog.street
       AND artifact.strategy_matrix_v2 ->> 'position' = catalog.hero_position
      JOIN public.training_solver_provenance_authority AS authority
        ON authority.machine_id = artifact.machine_id
       AND authority.solver_version = artifact.solver_version
       AND authority.solver_binary_checksum = artifact.solver_binary_checksum
       AND authority.pipeline_commit = artifact.pipeline_commit
       AND authority.manifest_version = artifact.manifest_version
       AND authority.manifest_checksum = artifact.manifest_checksum
       AND authority.source_combo_order_sha256 =
           artifact.strategy_matrix_v2 ->> 'source_combo_order_sha256'
       AND authority.training_game_contracts_sha256 =
           artifact.strategy_matrix_v2 ->> 'training_game_contracts_sha256'
       AND authority.retired_at IS NULL
      WHERE artifact.id = ANY($1::uuid[])
        AND artifact.quality_status = 'validated'
        AND artifact.audited_at IS NOT NULL
      ORDER BY artifact.id ASC
    `, [ids]);
    return result.rows;
}

function stableJsonValue(value) {
    if (Array.isArray(value)) return value.map(stableJsonValue);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.keys(value).sort().map(key => [key, stableJsonValue(value[key])]),
    );
}

function sameJson(left, right) {
    return JSON.stringify(stableJsonValue(left)) === JSON.stringify(stableJsonValue(right));
}

async function readTriviaEngineMetadata(questionId) {
    if (!operatorPool) operatorPool = createSolverOperatorPool({ statementTimeout: 120_000, max: 2 });
    const result = await operatorPool.query(
        'SELECT engine_metadata FROM public.trivia_questions WHERE id = $1::uuid LIMIT 1',
        [questionId],
    );
    return result.rows?.[0]?.engine_metadata || null;
}

async function patchTriviaEngineMetadata(target, metadata, nextMetadata) {
    if (!operatorPool) operatorPool = createSolverOperatorPool({ statementTimeout: 120_000, max: 2 });
    try {
        const result = await operatorPool.query(`
          UPDATE public.trivia_questions
          SET engine_metadata = $3::jsonb,
              updated_at = now()
          WHERE id = $1::uuid
            AND source = 'deterministic'
            AND engine_metadata = $2::jsonb
          RETURNING id, engine_metadata
        `, [target.id, JSON.stringify(metadata), JSON.stringify(nextMetadata)]);
        if (result.rows.length === 1) return result.rows;

        const durable = await readTriviaEngineMetadata(target.id);
        if (sameJson(durable, nextMetadata)) return [{ id: target.id, engine_metadata: durable }];
        return [];
    } catch (error) {
        // A transport failure can make the commit outcome unknown. Read the
        // durable row before allowing an operator to retry a possible effect.
        const durable = await readTriviaEngineMetadata(target.id);
        if (sameJson(durable, nextMetadata)) return [{ id: target.id, engine_metadata: durable }];
        throw new Error(`EV metadata patch outcome unknown: ${error?.message || error}`);
    }
}

async function repairOneSolverEv(target, artifact) {
    const metadata = target?.engine_metadata && typeof target.engine_metadata === 'object'
        && !Array.isArray(target.engine_metadata)
        ? target.engine_metadata
        : null;
    if (!metadata || !artifact || metadata.scenario_hash !== artifact.scenario_hash) {
        return { status: 'unverified' };
    }
    const matrix = selectTrustedSolverMatrix(artifact);
    const evData = createAuthoritativeTriviaSolverEv({
        row: artifact,
        matrix,
        heroHand: metadata.hero_hand,
    });
    if (!evData) return { status: 'unverified' };
    const existing = sanitizeAuthoritativeTriviaSolverEv(metadata.ev_data);
    if (existing && sameJson(existing, evData)) return { status: 'current' };
    if (IS_DRY_RUN) return { status: 'repairable' };

    const nextMetadata = { ...metadata, ev_data: evData };
    // Match the exact metadata snapshot we read. If another writer changes the
    // row first, PostgREST updates zero rows and this operation fails instead
    // of erasing their concurrent keys with a stale JSON document.
    const updated = await patchTriviaEngineMetadata(target, metadata, nextMetadata);
    if (!Array.isArray(updated) || updated.length !== 1) return { status: 'conflict' };
    const readback = sanitizeAuthoritativeTriviaSolverEv(updated[0]?.engine_metadata?.ev_data);
    return readback && sameJson(readback, evData)
        ? { status: 'updated' }
        : { status: 'invalid_readback' };
}

/**
 * Maintained backfill for deterministic rows created before EV provenance
 * existed. It resolves each question by its immutable solver artifact id,
 * reads only artifacts admitted by the live catalog/authority join, then uses
 * an optimistic metadata compare-and-swap plus readback. It never derives EV
 * from legacy V1 rows or from a scenario-hash guess.
 */
async function repairSolverEvMetadata(category = null) {
    const targets = await loadDeterministicEvRepairRows(category);
    const eligible = targets.filter(target => {
        const metadata = target?.engine_metadata;
        return metadata && typeof metadata === 'object'
            && typeof metadata.scenario_id === 'string'
            && typeof metadata.scenario_hash === 'string'
            && typeof metadata.hero_hand === 'string';
    });
    const counts = {
        scanned: targets.length,
        eligible: eligible.length,
        current: 0,
        repairable: 0,
        updated: 0,
        unverified: targets.length - eligible.length,
        conflict: 0,
        invalid_readback: 0,
    };

    for (let index = 0; index < eligible.length; index += 75) {
        const batch = eligible.slice(index, index + 75);
        const artifacts = await loadAuthoritativeSolverArtifactsById(
            batch.map(target => target.engine_metadata.scenario_id),
        );
        const byId = new Map(artifacts.map(artifact => [String(artifact.id), artifact]));
        for (let inner = 0; inner < batch.length; inner += 4) {
            const outcomes = await Promise.all(batch.slice(inner, inner + 4).map(target => (
                repairOneSolverEv(target, byId.get(String(target.engine_metadata.scenario_id)))
            )));
            outcomes.forEach(({ status }) => { counts[status] = (counts[status] || 0) + 1; });
        }
    }

    const mode = IS_DRY_RUN ? 'would repair' : 'updated';
    console.log(`   EV provenance repair: scanned=${counts.scanned} eligible=${counts.eligible} current=${counts.current}`);
    console.log(`   ${mode}=${IS_DRY_RUN ? counts.repairable : counts.updated} unverified=${counts.unverified}`);
    if (counts.conflict || counts.invalid_readback) {
        throw new Error(`EV repair failed closed: conflicts=${counts.conflict}, invalid_readback=${counts.invalid_readback}`);
    }
    return {
        category: category || 'all deterministic strategy rows',
        generated: IS_DRY_RUN ? counts.repairable : counts.updated,
        repair: counts,
    };
}

// ─── MAIN PER-CATEGORY DRIVER ─────────────────────────────────────────────

async function seedCategory(category, target) {
    const cfg = CATEGORY_CONFIG[category];
    if (!cfg) {
        console.error(`Unknown category: ${category}`);
        return { category, generated: 0, error: 'unknown category' };
    }
    console.log(`\n🎯 ${category} — target ${target}`);

    // Current counts per difficulty
    const before = {};
    for (const d of ['easy', 'medium', 'hard']) {
        // Retired/failed-audit rows do not count toward live inventory. The
        // old total-row count made the seeder declare victory immediately
        // after thousands of legacy deterministic rows were quarantined.
        before[d] = await supabaseCount(
            'trivia_questions',
            `&category=eq.${category}&difficulty=eq.${d}&quality_score=gte.6`
        );
    }
    console.log(`   current: easy=${before.easy} medium=${before.medium} hard=${before.hard}`);

    const targetMix = {
        easy: Math.floor(target * DIFFICULTY_MIX.easy),
        medium: Math.floor(target * DIFFICULTY_MIX.medium),
        hard: Math.floor(target * DIFFICULTY_MIX.hard),
    };
    const need = {
        easy: Math.max(0, targetMix.easy - before.easy),
        medium: Math.max(0, targetMix.medium - before.medium),
        hard: Math.max(0, targetMix.hard - before.hard),
    };
    console.log(`   target:  easy=${targetMix.easy} medium=${targetMix.medium} hard=${targetMix.hard}`);
    console.log(`   needed:  easy=${need.easy} medium=${need.medium} hard=${need.hard}`);

    if (need.easy + need.medium + need.hard === 0) {
        console.log('   ✅ already at target');
        return { category, generated: 0, skipped: true };
    }

    // Load dedupe cache
    const existingSubcats = await loadExistingSubcategorySet(category);
    // Fingerprints are globally unique across the servable pool, not merely
    // inside a category. Share one global cache across this whole run so two
    // category aliases cannot build the same scenario and make an entire
    // PostgREST insert batch roll back.
    const existingQuestions = await loadServableQuestionSet();
    console.log(`   existing subcat tags: ${existingSubcats.size}`);

    const generated = { easy: [], medium: [], hard: [] };
    const validatorRejections = [];

    // Iterate sources, fetch large pools, generate questions
    for (const source of cfg.sources) {
        if (generated.easy.length >= need.easy &&
            generated.medium.length >= need.medium &&
            generated.hard.length >= need.hard) break;

        const POOL_SIZE = 5000;
        let pool;
        try {
            const select = source.table === 'memory_charts_gold'
                ? 'chart_id,game_type,stack_depth,hero_position,villain_action,hand_matrix'
                : 'id,scenario_hash,street,stack_depth,game_type,strategy_matrix,strategy_matrix_v2,'
                  + 'solver_version,solver_binary_checksum,machine_id,pipeline_commit,manifest_version,'
                  + 'manifest_checksum,source_artifact_checksum,quality_status,audited_at';
            pool = await supabaseQueryPaginated(source.table,
                `?select=${select}${source.filter}`, POOL_SIZE, ARG_OFFSET);
            console.log(`   pool from ${source.table}${source.filter}: ${pool.length} rows`
                + (ARG_OFFSET > 0 ? ` (starting at offset ${ARG_OFFSET})` : ''));
        } catch (e) {
            console.warn(`   pool fetch failed: ${e.message}`);
            continue;
        }
        if (!pool || pool.length === 0) continue;

        // Generate questions from pool, classify into difficulty buckets
        for (let i = 0; i < pool.length * 4; i++) {
            const scenario = pool[i % pool.length];
            const variant = Math.floor(i / pool.length);
            const q = source.table === 'memory_charts_gold'
                ? buildQuestionFromChart(scenario, variant)
                : buildQuestionFromScenario(scenario, variant);
            if (!q) continue;

            const subcatTag = `det3:${q.scenarioHash || q.chartId || 'unknown'}:${q.heroHand}`;
            if (existingSubcats.has(subcatTag)) continue;
            existingSubcats.add(subcatTag);

            const diff = classifyDifficulty(q);
            if (generated[diff].length >= need[diff]) continue;

            const row = buildTriviaRow(q, category, diff);
            const questionNorm = normalizeQuestion(row.question);
            if (!questionNorm || existingQuestions.has(questionNorm)) continue;
            const errs = [];
            if (!validateTriviaRow(row, errs)) {
                validatorRejections.push({ id: subcatTag, errs });
                continue;
            }
            existingQuestions.add(questionNorm);
            generated[diff].push(row);

            if (generated.easy.length >= need.easy &&
                generated.medium.length >= need.medium &&
                generated.hard.length >= need.hard) break;
        }
    }

    const total = generated.easy.length + generated.medium.length + generated.hard.length;
    console.log(`   built: easy=${generated.easy.length} medium=${generated.medium.length} hard=${generated.hard.length} (total ${total})`);
    const rows = [...generated.easy, ...generated.medium, ...generated.hard];
    const answerPositions = rows.reduce((counts, row) => {
        counts[row.correct_index] = (counts[row.correct_index] || 0) + 1;
        return counts;
    }, [0, 0, 0, 0]);
    console.log(`   answer positions: A=${answerPositions[0]} B=${answerPositions[1]} C=${answerPositions[2]} D=${answerPositions[3]}`);
    const fourOptionRows = rows.filter(row => row.options.length === 4);
    const twoOptionRows = rows.filter(row => row.options.length === 2);
    const fourOptionPositions = fourOptionRows.reduce((counts, row) => {
        counts[row.correct_index] = (counts[row.correct_index] || 0) + 1;
        return counts;
    }, [0, 0, 0, 0]);
    const twoOptionPositions = twoOptionRows.reduce((counts, row) => {
        counts[row.correct_index] = (counts[row.correct_index] || 0) + 1;
        return counts;
    }, [0, 0]);
    if (
        (fourOptionRows.length >= 40 && Math.max(...fourOptionPositions) / fourOptionRows.length > 0.45)
        || (twoOptionRows.length >= 40 && Math.max(...twoOptionPositions) / twoOptionRows.length > 0.65)
    ) {
        const error = `answer-position bias gate failed: ${answerPositions.join('/')}`;
        console.error(`   ❌ ${error}`);
        return { category, generated: 0, error, before, need };
    }
    if (validatorRejections.length > 0) {
        console.log(`   validator rejected: ${validatorRejections.length}`);
        if (VERBOSE) console.log(`   sample rejection: ${JSON.stringify(validatorRejections[0])}`);
    }

    const shortfalls = Object.fromEntries(
        ['easy', 'medium', 'hard'].map(difficulty => [
            difficulty,
            Math.max(0, need[difficulty] - generated[difficulty].length),
        ]),
    );
    if (Object.values(shortfalls).some(value => value > 0)) {
        const error = `source pool could not satisfy requested difficulty mix: ${JSON.stringify(shortfalls)}`;
        console.error(`   ❌ ${error}`);
        return { category, generated: 0, error, before, need, shortfalls };
    }

    if (IS_LIVE && total > 0) {
        const BATCH = 250;
        for (let i = 0; i < rows.length; i += BATCH) {
            const slice = rows.slice(i, i + BATCH);
            try {
                await supabaseInsert('trivia_questions', slice);
                process.stdout.write(`   inserted ${Math.min(i + BATCH, rows.length)}/${rows.length}\r`);
            } catch (e) {
                console.error(`\n   insert failed at row ${i}: ${e.message}`);
                return { category, generated: i, error: e.message };
            }
        }
        console.log(`\n   ✅ inserted ${rows.length}`);
    } else if (IS_DRY_RUN) {
        console.log(`   🔍 DRY RUN — would insert ${total} rows`);
        if (VERBOSE && total > 0) {
            console.log(`   sample easy:   ${JSON.stringify(generated.easy[0] || null).slice(0, 400)}`);
            console.log(`   sample medium: ${JSON.stringify(generated.medium[0] || null).slice(0, 400)}`);
            console.log(`   sample hard:   ${JSON.stringify(generated.hard[0] || null).slice(0, 400)}`);
        }
    }

    return { category, generated: total, rejections: validatorRejections.length, before, need };
}

// ─── ENTRY POINT ──────────────────────────────────────────────────────────

async function main() {
    ({ selectTrustedSolverMatrix } = await import(pathToFileURL(
        path.join(__dirname, '../src/lib/training/solverMatrixTrust.js'),
    ).href));
    ({
        createAuthoritativeTriviaSolverEv,
        sanitizeAuthoritativeTriviaSolverEv,
    } = await import(pathToFileURL(
        path.join(__dirname, '../src/lib/trivia/solverEvPolicy.mjs'),
    ).href));
    const t0 = Date.now();
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`🎯 TRIVIA DETERMINISTIC SEEDER`);
    console.log(`   Mode:     ${IS_LIVE ? '🚀 LIVE (writes to DB)' : '🔍 DRY RUN'}`);
    if (IS_REPAIR_EV) console.log('   Operation: repair authoritative V2 EV provenance');
    if (ARG_CATEGORY) console.log(`   Category: ${ARG_CATEGORY}`);
    if (IS_ALL) console.log(`   Scope:    all 5 strategy categories`);
    console.log('═══════════════════════════════════════════════════════════════');

    if (IS_REPAIR_EV) {
        if (ARG_CATEGORY && !CATEGORY_CONFIG[ARG_CATEGORY]) {
            throw new Error(`Unknown category: ${ARG_CATEGORY}`);
        }
        const result = await repairSolverEvMetadata(ARG_CATEGORY || null);
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log('\n═══ EV REPAIR SUMMARY ═══');
        console.log(`  ${result.category}: ${result.generated}`);
        console.log(`  elapsed: ${elapsed}s`);
        return;
    }

    let categories;
    if (IS_ALL) {
        categories = Object.keys(CATEGORY_CONFIG);
    } else if (ARG_CATEGORY) {
        categories = [ARG_CATEGORY];
    } else {
        console.error('Specify --category=X or --all');
        process.exit(1);
    }

    const target = ARG_TARGET || 1500;
    const results = [];
    for (const cat of categories) {
        try {
            results.push(await seedCategory(cat, target));
        } catch (e) {
            console.error(`Error seeding ${cat}: ${e.message}`);
            results.push({ category: cat, error: e.message, generated: 0 });
        }
    }

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log('\n═══ SUMMARY ═══');
    let total = 0;
    for (const r of results) {
        const status = r.error ? `❌ ${r.error}` : r.skipped ? `⏭️  skipped` : `✅ ${r.generated}`;
        console.log(`  ${r.category.padEnd(25)} ${status}`);
        total += r.generated || 0;
    }
    console.log(`\n  total generated: ${total}`);
    console.log(`  elapsed: ${elapsed}s`);
    const failures = results.filter(result => result.error);
    if (failures.length > 0) {
        throw new Error(`${failures.length} category seed operation(s) failed.`);
    }
}

main()
    .then(async () => {
        if (operatorPool) await operatorPool.end();
    })
    .catch(async e => {
        if (operatorPool) await operatorPool.end().catch(() => {});
        console.error(e);
        process.exit(1);
    });
