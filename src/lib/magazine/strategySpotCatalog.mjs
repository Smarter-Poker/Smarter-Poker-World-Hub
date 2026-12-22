/**
 * The Strategy Lab spot pool (magazine pp. 26-31), Dan 2026-12-22: more
 * original strategy content, so the magazine stops repeating itself.
 *
 * WHY. The Strategy Lab used to pick from the Weekly Wire's 16 spot catalog
 * (SPOT_OF_THE_WEEK_CATALOG) with a hash of the month, which can land on the
 * same spot in back-to-back months, and the compiler printed whichever
 * matching vault row came first, so a spot the Weekly Wire had mailed could
 * print month after month.
 *
 * WHAT. One pool, three lanes (NLH for pp. 26-27, tournament for pp. 28-29,
 * Omaha for pp. 30-31), each at least 12 spots long. Each month takes the
 * next spot in each lane (strategySpotsForPeriod), so no spot prints twice
 * within 12 months. Lanes are append-only: add new spots at the end.
 *
 * GROUNDED. Every spot is built from our own material and names it in
 * `source`; `sourceFacts` is the source record itself, and the law checks
 * that every figure a spot prints appears in it. Nothing here is typed by
 * hand except titles and option wording, which carry no figure of their own.
 *   - src/lib/newsletter/weeklyWireCatalog.mjs (the Weekly Wire spots, as before)
 *   - src/content/tools/ploMatchupSpots.mjs (/tools/plo-matchups/[slug])
 *   - src/content/tools/pushFoldSpots.mjs (/tools/push-fold/[slug])
 *   - src/content/tools/gtoLeakFinderSpots.js (/tools/gto-leak-finder)
 *   - table training_questions, copied in strategySpotSources.mjs
 *
 * Pure: no network, no database.
 */
import { SPOT_OF_THE_WEEK_CATALOG } from '../newsletter/weeklyWireCatalog.mjs';
import { PLO_MATCHUP_SPOTS } from '../../content/tools/ploMatchupSpots.mjs';
import { PUSH_FOLD_SPOTS, parsePushFoldRangeSet } from '../../content/tools/pushFoldSpots.mjs';
import { GTO_LEAK_FINDER_SPOTS } from '../../content/tools/gtoLeakFinderSpots.js';
import { TRAINING_QUESTION_ROWS } from './strategySpotSources.mjs';

export const STRATEGY_LANES = Object.freeze(['nlh', 'icm', 'plo']);
/** The month whose spots are each lane's first entry (the December 2026 issue). */
export const STRATEGY_ROTATION_ANCHOR = '2026-12';
export const STRATEGY_NO_REPEAT_MONTHS = 12;
const SITE = 'https://smarter.poker';

const SUIT_SYMBOL = Object.freeze({ s: '\u2660', h: '\u2665', d: '\u2666', c: '\u2663' });

/** 'As' or {rank:'A',suit:'s'} into the 'A♠' form the spot cards use. Pure. */
export function toSymbolCard(card) {
    if (!card) return '';
    if (typeof card === 'object') return `${String(card.rank || '').toUpperCase()}${SUIT_SYMBOL[String(card.suit || '').toLowerCase()] || ''}`;
    const raw = String(card).trim();
    if (!raw) return '';
    const suit = SUIT_SYMBOL[raw.slice(-1).toLowerCase()];
    return suit ? `${raw.slice(0, -1).toUpperCase().replace('10', 'T')}${suit}` : raw;
}

/**
 * Two hole cards for a hand written as 'AQo', 'KJs', '77' or 'AhAs'. Written
 * suits are kept. Where the source gives none, suits are picked off the board
 * first, so the picture adds no flush draw the source did not have where the
 * board allows it. Pure.
 */
export function holeCardsFor(hand, board = []) {
    const h = String(hand || '').trim();
    if (/^([2-9TJQKA][shdc]){2}$/i.test(h)) return [toSymbolCard(h.slice(0, 2)), toSymbolCard(h.slice(2, 4))];
    const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(h);
    if (!m) return [];
    const used = new Set((board || []).map((c) => String(c).slice(-1).toLowerCase()));
    const taken = new Set((board || []).map((c) => String(c).toUpperCase()));
    const order = ['s', 'h', 'd', 'c'];
    const offBoard = order.filter((s) => !used.has(s));
    const pref = [...offBoard, ...order.filter((s) => used.has(s))];
    const r1 = m[1].toUpperCase();
    const r2 = m[2].toUpperCase();
    const free = (rank, suit) => !taken.has(`${rank}${suit}`.toUpperCase());
    if (m[3].toLowerCase() === 's') {
        const suit = pref.find((s) => free(r1, s) && free(r2, s));
        return [toSymbolCard(`${r1}${suit}`), toSymbolCard(`${r2}${suit}`)];
    }
    const s1 = pref.find((s) => free(r1, s));
    const s2 = pref.find((s) => s !== s1 && free(r2, s));
    return [toSymbolCard(`${r1}${s1}`), toSymbolCard(`${r2}${s2}`)];
}

const KEYS = ['A', 'B', 'C'];
const facts = (obj) => JSON.stringify(obj);

function legacyLane(spot) {
    if (/icm|satellite|pko/i.test(`${spot.category} ${spot.slug}`)) return 'icm';
    if (spot.variant === 'plo4' || spot.variant === 'plo5') return 'plo';
    return 'nlh';
}

/** The Weekly Wire spots, unchanged, each in its own lane. */
function legacySpots() {
    return SPOT_OF_THE_WEEK_CATALOG.map((s) => ({
        slug: s.slug,
        lane: legacyLane(s),
        category: s.category,
        title: s.title,
        situation: s.situation,
        options: s.options.map((o) => ({ key: o.key, label: o.label })),
        correctKey: s.correctKey,
        solverFrequency: s.solverFrequency,
        verdictLabel: 'Solver Verdict',
        evSummary: s.evSummary,
        // The lab's own standing line prints under these (the compiler's lane note).
        setupNote: '',
        // The one takeaway the NLH page printed was written for this spot.
        fallbackTakeaway:
            s.slug === 'btn-vs-bb-turn-overbet-brick-202611'
                ? 'Whenever preflop and flop callers cap their top-of-range nutted density while you retain sets, two-pairs, and overpairs, geometric overbets outperform small sizing.'
                : '',
        variant: s.variant,
        heroCards: s.heroCards,
        boardCards: s.boardCards,
        targetUrl: `${SITE}/hub/training/hand-lab?spot=${encodeURIComponent(s.slug)}`,
        handLabSpot: true,
        source: { kind: 'file', path: 'src/lib/newsletter/weeklyWireCatalog.mjs', ref: s.slug },
        sourceFacts: facts(s),
    }));
}

/** PLO4 and PLO5 matchups: who is ahead, from the verified equities. */
function ploMatchupSpots() {
    return PLO_MATCHUP_SPOTS.filter((s) => s.variant === 'plo4' || s.variant === 'plo5').map((s) => {
        const board = (s.boardCards || []).filter(Boolean);
        const gap = Number(s.heroEquityPct) - Number(s.villainEquityPct);
        const correctKey = Math.abs(gap) < 1 ? 'C' : gap > 0 ? 'A' : 'B';
        const where = board.length ? `all in on the flop ${board.join(' ')}` : 'all in preflop';
        const shape = (label, cards) => {
            const named = /\(([^)]+)\)\s*$/.exec(String(label || ''));
            return `${cards.join(' ')}${named ? ` (${named[1]})` : ''}`;
        };
        return {
            slug: `plo-matchup-${s.slug}`,
            lane: 'plo',
            category: board.length ? 'Omaha Flop Equity' : 'Omaha Preflop Equity',
            title: s.title,
            situation: `${s.variantLabel}, ${where}. Hero holds ${shape(s.heroLabel, s.heroCards)} against ${shape(s.villainLabel, s.villainCards)}. Before you look it up, which hand is ahead?`,
            options: [
                { key: 'A', label: 'Hero Is The Favorite' },
                { key: 'B', label: 'Villain Is The Favorite' },
                { key: 'C', label: 'Within One Point Of A Coin Flip' },
            ],
            correctKey,
            solverFrequency: `${s.heroEquityPct}% Hero Equity`,
            verdictLabel: 'Equity Verdict',
            evSummary: `${s.equitySummary}. ${s.takeaways[0]}`,
            setupNote: s.takeaways[1] || '',
            fallbackTakeaway: s.takeaways[2] || '',
            variant: s.variant,
            heroCards: s.heroCards.map(toSymbolCard),
            villainCards: s.villainCards.map(toSymbolCard),
            boardCards: board.map(toSymbolCard),
            targetUrl: `${SITE}/tools/plo-matchups/${s.slug}`,
            source: { kind: 'file', path: 'src/content/tools/ploMatchupSpots.mjs', ref: s.slug },
            sourceFacts: facts(s),
        };
    });
}

/**
 * Push or fold with one hand at the edge of each chart. The hand is ours to
 * choose; whether it is a push is read from the chart's own range.
 */
const PUSH_FOLD_HANDS = Object.freeze({
    '5bb-btn-push-fold': 'J7o',
    '8bb-btn-push-fold': 'Q7o',
    '10bb-btn-push-fold': 'K5o',
    '12bb-btn-push-fold': 'K7o',
    '15bb-btn-push-fold': 'K9o',
    '20bb-btn-push-fold': 'K9o',
    '10bb-sb-vs-bb-push-fold': 'J4o',
    '15bb-sb-vs-bb-push-fold': 'Q5o',
    '10bb-co-push-fold': 'K4s',
    '12bb-hj-push-fold': 'A5o',
    '8bb-utg-push-fold': 'A2o',
});

const SEAT_LABEL = Object.freeze({ BTN: 'On The Button', SB: 'In The Small Blind', CO: 'In The Cutoff', HJ: 'In The Hijack', MP: 'Under The Gun' });

function pushFoldSpots() {
    return PUSH_FOLD_SPOTS.filter((s) => PUSH_FOLD_HANDS[s.slug]).map((s) => {
        const hand = PUSH_FOLD_HANDS[s.slug];
        const inRange = parsePushFoldRangeSet(s.shoveRange).has(hand);
        const seat = SEAT_LABEL[s.seat] || s.position;
        return {
            slug: `push-fold-${s.slug.replace(/-push-fold$/, '')}-${hand.toLowerCase()}`,
            lane: 'icm',
            category: s.isNash ? 'Heads-Up Push Or Fold' : 'Short-Stack Push Or Fold',
            title: `Push Or Fold With ${hand} ${seat} At ${s.stackBb}BB`,
            situation: `Tournament, ${s.stackBb}BB effective with a ${s.anteModel}. It folds to Hero ${seat.toLowerCase()} holding ${hand}. Hero can push all in or fold.`,
            options: [
                { key: 'A', label: 'Push All In' },
                { key: 'B', label: 'Fold' },
            ],
            correctKey: inRange ? 'A' : 'B',
            solverFrequency: `${s.shovePct} Push Range`,
            verdictLabel: s.isNash ? 'Nash Verdict' : 'Chart Verdict',
            evSummary: `${s.takeaways[1]} ${hand} ${inRange ? 'Is Inside' : 'Falls Outside'} That Push Range.`,
            setupNote: s.icmAdjustment,
            fallbackTakeaway: s.takeaways[3] || '',
            variant: 'nlh',
            heroCards: holeCardsFor(hand),
            boardCards: [],
            targetUrl: `${SITE}/tools/push-fold/${s.slug}`,
            source: { kind: 'file', path: 'src/content/tools/pushFoldSpots.mjs', ref: s.slug },
            sourceFacts: facts({ ...s, magazineHand: hand }),
        };
    });
}

function leakFinderSpots() {
    return GTO_LEAK_FINDER_SPOTS.map((s) => {
        const options = s.options.slice(0, 3);
        const best = options.find((o) => o.isOptimal) || options[0];
        return {
            slug: `leak-finder-${s.id}`,
            lane: /icm/i.test(s.id) ? 'icm' : 'nlh',
            category: s.category,
            title: s.title,
            situation: `${s.formatLabel}. ${s.villainAction}`,
            options: options.map((o, i) => ({ key: KEYS[i], label: o.label })),
            correctKey: KEYS[options.indexOf(best)],
            solverFrequency: `${best.solverFreqPct}% ${best.label}`,
            verdictLabel: 'Solver Verdict',
            evSummary: best.shortWhy,
            setupNote: '',
            fallbackTakeaway: '',
            variant: 'nlh',
            heroCards: (s.heroCards || []).map(toSymbolCard),
            boardCards: (s.boardCards || []).map(toSymbolCard),
            targetUrl: `${SITE}/tools/gto-leak-finder`,
            source: { kind: 'file', path: 'src/content/tools/gtoLeakFinderSpots.js', ref: s.id },
            sourceFacts: facts(s),
        };
    });
}

/** The trainer's own questions. They carry no frequency, so none is printed. */
function trainingQuestionSpots() {
    return TRAINING_QUESTION_ROWS.map((r) => {
        const wrong = r.options.filter((o) => o !== r.correct_answer);
        const keep = new Set([r.correct_answer, ...wrong.slice(0, 2)]);
        const options = r.options.filter((o) => keep.has(o));
        const board = r.board_cards || [];
        const question = String(r.scenario_text).replace(/\s*What is the GTO play\?\s*$/i, '').trim();
        return {
            slug: r.magazineSlug,
            lane: r.game_type === 'mtt' ? 'icm' : 'nlh',
            category: r.game_type === 'mtt' ? 'Tournament Trainer' : 'Cash Game Trainer',
            title: r.magazineTitle,
            situation: `${r.game_type === 'mtt' ? '' : `${r.stack_depth}bb cash game. `}${question} Hero holds ${r.hero_hand}.`,
            options: options.map((o, i) => ({ key: KEYS[i], label: o })),
            correctKey: KEYS[options.indexOf(r.correct_answer)],
            solverFrequency: r.correct_answer,
            verdictLabel: 'Trainer Verdict',
            evSummary: r.gto_explanation,
            setupNote: '',
            fallbackTakeaway: '',
            variant: 'nlh',
            heroCards: holeCardsFor(r.hero_hand, board),
            boardCards: board.map(toSymbolCard),
            targetUrl: `${SITE}/hub/training/hand-lab`,
            source: { kind: 'table', table: 'training_questions', ref: r.id },
            sourceFacts: facts(r),
        };
    });
}

const ALL = [...legacySpots(), ...ploMatchupSpots(), ...pushFoldSpots(), ...leakFinderSpots(), ...trainingQuestionSpots()];
const BY_SLUG = new Map(ALL.map((s) => [s.slug, Object.freeze(s)]));

/**
 * Each lane in print order. Append only: a new spot goes at the end of its
 * lane, so the months already printed keep their spots. The Weekly Wire spots
 * the November 2026 issue printed sit last, more than 12 months on.
 */
const LANE_ORDER = Object.freeze({
    nlh: [
        'leak-finder-flop-cbet-discipline',
        'trainer-bb-combo-draw-raise-low-board',
        'trainer-hj-aces-vs-3bettor-flop-call',
        'leak-finder-turn-barrel-selection',
        'trainer-sb-range-cbet-ace-king-board',
        'trainer-co-aces-river-bluff-catch-3bet-pot',
        'leak-finder-preflop-3bet-defense',
        'trainer-bb-king-queen-fold-ace-high-board',
        'trainer-btn-3bettor-overcards-gutshot-large-cbet',
        'leak-finder-river-bluff-catching',
        'trainer-bb-second-pair-flush-draw-turn-call',
        'trainer-sb-overpair-vs-turn-probe',
        'trainer-bb-3bet-pot-nut-flush-draw-cbet',
        'trainer-btn-open-ender-vs-sb-3bet-cbet',
        'trainer-bb-middle-pair-gutshot-multiway-defense',
        'trainer-btn-overcards-king-high-small-cbet',
        'trainer-bb-top-pair-dry-turn-call',
        'trainer-bb-combo-draw-call-vs-cutoff',
        'trainer-bb-suited-connector-flush-draw-vs-utg',
        'co-vs-btn-3bet-pot-low-connected-202611',
        'bb-river-bluffcatch-missed-flush-202611',
        'bvb-limp-stab-checkraise-paired-board-202611',
        'multiway-3way-top-pair-tightening-202611',
        'mtt-13bb-btn-shove-vs-minraise-202611',
        '4bet-pot-ak-missed-low-spr-202611',
        'bb-checkraise-backdoor-equity-monotone-202611',
        'deepstack-150bb-river-2x-overbet-nuts-202611',
        'spin-3max-hu-9bb-limp-trap-nash-202611',
        'turn-probe-bet-after-flop-checkthrough-202611',
        'btn-vs-bb-turn-overbet-brick-202611',
    ],
    icm: [
        'push-fold-10bb-btn-k5o',
        'trainer-sng-bubble-button-sevens-shove',
        'push-fold-12bb-hj-a5o',
        'leak-finder-mtt-icm-shove-fold',
        'push-fold-15bb-sb-vs-bb-q5o',
        'trainer-bb-ace-ten-call-vs-utg-shove',
        'push-fold-20bb-btn-k9o',
        'push-fold-8bb-utg-a2o',
        'trainer-final-table-cutoff-suited-wheel-ace-open',
        'push-fold-5bb-btn-j7o',
        'push-fold-10bb-co-k4s',
        'trainer-bb-king-jack-suited-call-vs-cutoff-shove',
        'push-fold-12bb-btn-k7o',
        'push-fold-10bb-sb-vs-bb-j4o',
        'trainer-heads-up-king-deuce-button-raise',
        'push-fold-8bb-btn-q7o',
        'push-fold-15bb-btn-k9o',
        'pko-covered-vs-covering-bounty-call-202611',
        'icm-final-table-payjump-aqo-202611',
        'satellite-stone-bubble-kk-fold-math-202611',
    ],
    plo: [
        'plo-matchup-aakk-ds-vs-jt98-ds',
        'plo-matchup-plo4-nut-wrap-outs-guide',
        'plo-matchup-plo5-double-suited-aces',
        'plo-matchup-aajj-ds-vs-kkqq-ds',
        'plo-matchup-plo4-double-suited-rundowns',
        'plo-matchup-plo5-five-card-rundowns',
        'plo-matchup-aa98-ds-vs-kqj10-ds',
        'plo-matchup-kkqq-ds-vs-jt98-ds',
        'plo-matchup-plo4-vs-plo5-equity-run-closer',
        'plo-matchup-top-plo4-starting-hands',
        'plo4-bare-nut-flush-blocker-river-202611',
        'plo5-wrap-plus-flushdraw-spr3-202611',
    ],
});

export const STRATEGY_LANE_SPOTS = Object.freeze(
    Object.fromEntries(
        STRATEGY_LANES.map((lane) => [
            lane,
            Object.freeze(
                LANE_ORDER[lane].map((slug) => {
                    const spot = BY_SLUG.get(slug);
                    if (!spot || spot.lane !== lane) throw new Error(`strategy lane ${lane}: unknown spot ${slug}`);
                    return spot;
                })
            ),
        ])
    )
);

/** Every spot in the pool, in lane order. */
export const MAGAZINE_STRATEGY_SPOTS = Object.freeze(STRATEGY_LANES.flatMap((lane) => STRATEGY_LANE_SPOTS[lane]));

export function strategySpotBySlug(slug) {
    return BY_SLUG.get(String(slug || '')) || null;
}

function monthIndex(period) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(period || '').trim());
    if (!m) return null;
    return Number(m[1]) * 12 + Number(m[2]) - 1;
}

/**
 * The month's spot in each lane: the next one along, so a lane of N spots
 * repeats a spot only after N months. Pure.
 */
export function strategySpotsForPeriod(period) {
    const idx = monthIndex(period) ?? monthIndex(STRATEGY_ROTATION_ANCHOR);
    const step = idx - monthIndex(STRATEGY_ROTATION_ANCHOR);
    const out = {};
    for (const lane of STRATEGY_LANES) {
        const list = STRATEGY_LANE_SPOTS[lane];
        out[lane] = list[((step % list.length) + list.length) % list.length];
    }
    return out;
}

/** Every figure in a text, as plain digit strings ("1,326" reads 1326). Pure. */
export function numbersIn(text) {
    const out = [];
    const re = /\d+(?:[.,]\d+)*/g;
    let m;
    while ((m = re.exec(String(text || '')))) out.push(normaliseNumber(m[0]));
    return out;
}

function normaliseNumber(raw) {
    const clean = String(raw).replace(/,(?=\d{3}\b)/g, '');
    const n = Number(clean);
    return Number.isFinite(n) ? String(n) : clean;
}

/** The words a spot prints, for the figure checks (cards are checked against the source hand). Pure. */
export function printedSpotText(spot) {
    return [
        spot.title,
        spot.category,
        spot.situation,
        ...(spot.options || []).map((o) => o.label),
        spot.solverFrequency,
        spot.evSummary,
        spot.setupNote,
        spot.fallbackTakeaway,
    ]
        .filter(Boolean)
        .join('\n');
}

/** Figures a spot prints that its source record does not hold ([] when grounded). Pure. */
export function unsourcedSpotNumbers(spot) {
    const allowed = new Set(numbersIn(spot?.sourceFacts));
    return [...new Set(numbersIn(printedSpotText(spot)).filter((n) => !allowed.has(n)))];
}

/**
 * The vault row the harvester (and the strategy desk, when the month has not
 * been harvested yet) stages for one spot. Pure.
 */
export function buildStrategySpotVaultRow(spot, { period, votes = null, cardImageUrl = '', siteUrl = SITE } = {}) {
    const v = votes || { A: 0, B: 0, C: 0 };
    const total = Number(v.A || 0) + Number(v.B || 0) + Number(v.C || 0);
    const agree = total > 0 ? Math.round((Number(v[spot.correctKey] || 0) / total) * 100) : null;
    return {
        issue_period: period,
        section: 'strategy_spot',
        source_type: 'strategy_spot',
        source_id: spot.slug,
        headline: spot.title,
        summary: spot.situation,
        body_text: `${spot.situation}\n\n${spot.verdictLabel} (${spot.solverFrequency}): ${spot.evSummary}`,
        source_url: spot.handLabSpot ? `${siteUrl}/hub/training/hand-lab?spot=${encodeURIComponent(spot.slug)}` : spot.targetUrl,
        original_image_url: cardImageUrl,
        vaulted_image_url: cardImageUrl,
        vaulted_master_url: cardImageUrl,
        vaulted_storage_path: null,
        image_width: 600,
        image_height: 240,
        editorial_score: 90,
        is_pinned: false,
        is_excluded: false,
        metadata: {
            slug: spot.slug,
            lane: spot.lane,
            category: spot.category,
            variant: spot.variant || 'nlh',
            heroCards: spot.heroCards || [],
            boardCards: spot.boardCards || [],
            options: (spot.options || []).map((o) => ({ key: o.key, label: o.label })),
            correctKey: spot.correctKey,
            solverFrequency: spot.solverFrequency,
            verdictLabel: spot.verdictLabel,
            evSummary: spot.evSummary,
            targetUrl: spot.targetUrl,
            source: spot.source,
            cardImageUrl,
            communityVotes: { A: Number(v.A || 0), B: Number(v.B || 0), C: Number(v.C || 0), total, solverAgreementPct: agree },
        },
    };
}
