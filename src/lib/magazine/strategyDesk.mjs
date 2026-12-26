/**
 * The Strategy Desk (Dan, 2026-12-22: more original strategy content).
 *
 * WHY. The Strategy Lab spreads (pp. 26-31) printed each spot's catalog
 * summary and a standing line that was the same every month. The spot pool is
 * now wide (strategySpotCatalog.mjs), and this desk writes each month's
 * explanation in our own words.
 *
 * WHAT. Twice a day the daily refresh asks the writer for a headline, a short
 * lead for the setup page, a one or two paragraph explanation and a takeaway
 * for each of the month's three spots, and banks the result on the spot's
 * vault row (magazine_vault_items, section strategy_spot) as
 * metadata_json.strategyDesk. The compiler prints it only when it still passes
 * validateStrategyWriteup for the spot as it is today, and otherwise prints the
 * catalog's own text.
 *
 * GROUNDED. The writer may use only the figures it was given: any number,
 * percentage or frequency that is not in the spot's own data is a rejection,
 * and so is a quantity spelled out in words that the data does not hold. It
 * may not call a trainer or equity spot a solver result, or an approximate
 * chart a Nash one. Lengths fit the page budgets the quality gate enforces.
 */
import { stripMagazineDashes } from './magazineSchema.mjs';
import { callWriter, FEATURE_WIRE_MODEL, hasWriterKey } from './featureWire.mjs';
import { copiedRunFrom, wordRuns } from './ownWords.mjs';
import { MAGAZINE_HEADLINE_MAX, MAGAZINE_PAGE_BUDGETS } from './magazineQualityGate.mjs';
import { buildStrategySpotVaultRow, numbersIn, strategySpotsForPeriod } from './strategySpotCatalog.mjs';
import { buildSpotCardImageUrl } from '../newsletter/emailImageProxy.mjs';
import { upsertVaultItemsResilient } from './vaultHarvester.mjs';

export const STRATEGY_DESK_MODEL = FEATURE_WIRE_MODEL;
export const STRATEGY_DESK_KEY = 'strategyDesk';
export const KEY_TAKEAWAY_PREFIX = 'Key Takeaway: ';

const LANE_KIND = Object.freeze({ nlh: 'strategy_nlh', icm: 'strategy_icm', plo: 'strategy_plo' });
const PAGE_PARA = Math.min(...Object.values(LANE_KIND).map((k) => MAGAZINE_PAGE_BUDGETS[k].para));
/** The verdict page prints the explanation and "Key Takeaway: ..." within one page budget. */
export const STRATEGY_TAKEAWAY_MAX_CHARS = 150;
export const STRATEGY_ANALYSIS_MAX_CHARS = PAGE_PARA - STRATEGY_TAKEAWAY_MAX_CHARS - KEY_TAKEAWAY_PREFIX.length - 16;
/** What the writer is asked for: the words that fit those characters, at six and a half each. */
export const STRATEGY_ANALYSIS_AIM_WORDS = Math.min(90, Math.floor(STRATEGY_ANALYSIS_MAX_CHARS / 6.5));
export const STRATEGY_LEAD_MAX_CHARS = 240;
export const STRATEGY_HEADLINE_MAX = MAGAZINE_HEADLINE_MAX;

const str = (v) => (v == null ? '' : String(v));
const wordCount = (t) => str(t).trim().split(/\s+/).filter(Boolean).length;
const clean = (t) => stripMagazineDashes(str(t)).replace(/\s+/g, ' ').trim();

/** Quantities written as words; one is left out ("one pair"). */
const NUMBER_WORDS = [
    'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty',
    'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'half', 'third', 'thirds', 'quarter',
    'quarters', 'double', 'triple', 'twice', 'percent', 'dozen',
];
const ACRONYM_WORDS = new Set(['nlh', 'plo', 'plo4', 'plo5', 'icm', 'gto', 'ev', 'mtt', 'sng', 'pko', 'hu', 'utg', 'sb', 'bb', 'btn', 'co', 'mp', 'hj', 'lj', 'spr', 'mdf']);

/** Every word starts with a capital (Dan's house rule for headlines). Pure. */
export function isTitleCaseLine(text) {
    const line = str(text);
    const words = [...line.matchAll(/[A-Za-z][A-Za-z0-9'’]*/g)]
        // A suffix on a figure (2.5x, 3rd) is not a word, as in the Title Case gate.
        .filter((m) => !/\d/.test(line.slice(Math.max(0, m.index - 1), m.index)))
        .map((m) => m[0]);
    return words.length > 0 && words.every((w) => /^[A-Z]/.test(w) || ACRONYM_WORDS.has(w.toLowerCase()));
}

function forbiddenMark(t) {
    return (
        /[\u2012-\u2015\u2212]/.test(t) ||
        /\s-\s/.test(t) ||
        /--/.test(t) ||
        /->|=>|<-|~/.test(t) ||
        /\$/.test(t) ||
        /https?:\/\/|www\./i.test(t) ||
        /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t)
    );
}

/** What the writer is given for one spot; also the only figures it may use. Pure. */
export function spotFactsForWriter(spot) {
    const correct = (spot.options || []).find((o) => o.key === spot.correctKey);
    return {
        slug: spot.slug,
        lab: spot.lane,
        title: spot.title,
        category: spot.category,
        situation: spot.situation,
        options: (spot.options || []).map((o) => ({ key: o.key, label: o.label })),
        correctKey: spot.correctKey,
        correctLabel: correct ? correct.label : '',
        verdict: `${spot.verdictLabel}: ${spot.solverFrequency}`,
        explanation: spot.evSummary,
        notes: [spot.setupNote, spot.fallbackTakeaway].filter(Boolean),
        heroCards: (spot.heroCards || []).filter(Boolean),
        villainCards: (spot.villainCards || []).filter(Boolean),
        boardCards: (spot.boardCards || []).filter(Boolean),
    };
}

/** A fingerprint of the spot's printed facts, so an edited spot is written again. Pure. */
export function strategySpotFingerprint(spot) {
    const text = JSON.stringify(spotFactsForWriter(spot));
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

/** The room the setup page leaves for a lead under this spot's situation. Pure. */
export function strategyLeadRoom(spot) {
    return Math.max(0, Math.min(STRATEGY_LEAD_MAX_CHARS, PAGE_PARA - str(spot?.situation).length - 10));
}

/**
 * Checks one write-up against its spot. Returns { writeup, reason }: the clean
 * write-up, or null with the first reason it was refused. Pure.
 */
export function checkStrategyWriteup(spot, raw) {
    const no = (reason) => ({ writeup: null, reason });
    if (!spot || !raw || typeof raw !== 'object') return no('missing');
    if (str(raw.answerKey).trim().toUpperCase() !== str(spot.correctKey)) return no('answer does not match the spot');
    const headline = clean(raw.headline);
    const leadRoom = strategyLeadRoom(spot);
    const lead = leadRoom >= 80 ? clean(raw.lead) : '';
    const analysis = (Array.isArray(raw.analysis) ? raw.analysis : str(raw.analysis).split(/\n{2,}/))
        .map((p) => clean(p))
        .filter(Boolean);
    const takeaway = clean(raw.takeaway).replace(/^key takeaway:\s*/i, '');

    if (headline.length < 16 || headline.length > STRATEGY_HEADLINE_MAX) return no(`headline length: ${headline.length} characters, allowed 16 to ${STRATEGY_HEADLINE_MAX}`);
    if (!isTitleCaseLine(headline)) return no('headline is not Title Case');
    if (lead) {
        const lw = wordCount(lead);
        if (lw < 10 || lw > 45 || lead.length > leadRoom) return no(`lead length: ${lw} words and ${lead.length} characters, allowed 10 to 45 words and at most ${leadRoom} characters`);
    }
    if (analysis.length < 1 || analysis.length > 2) return no('analysis paragraphs');
    const aw = analysis.reduce((n, p) => n + wordCount(p), 0);
    const ac = analysis.reduce((n, p) => n + p.length, 0) + (analysis.length - 1) * 2;
    if (aw < 35 || aw > 95 || ac > STRATEGY_ANALYSIS_MAX_CHARS) return no(`analysis length: ${aw} words and ${ac} characters, allowed 35 to 95 words and at most ${STRATEGY_ANALYSIS_MAX_CHARS} characters`);
    const tw = wordCount(takeaway);
    if (tw < 6 || tw > 28 || takeaway.length > STRATEGY_TAKEAWAY_MAX_CHARS) return no(`takeaway length: ${tw} words and ${takeaway.length} characters, allowed 6 to 28 words and at most ${STRATEGY_TAKEAWAY_MAX_CHARS} characters`);

    const all = [headline, lead, ...analysis, takeaway].join('\n');
    if (forbiddenMark(all)) return no('forbidden mark');

    const factsText = JSON.stringify(spotFactsForWriter(spot));
    const allowed = new Set(numbersIn(factsText));
    const invented = numbersIn(all).find((n) => !allowed.has(n));
    if (invented) return no(`figure ${invented} is not in the spot`);
    const factsWords = new Set(factsText.toLowerCase().match(/[a-z]+/g) || []);
    const wordNumber = (all.toLowerCase().match(/[a-z]+/g) || []).find((w) => NUMBER_WORDS.includes(w) && !factsWords.has(w));
    if (wordNumber) return no(`quantity "${wordNumber}" is not in the spot`);
    if (/\b(?:solver|solved)\b/i.test(all) && spot.verdictLabel !== 'Solver Verdict') return no('claims a solver result the spot does not have');
    if (/\bnash\b/i.test(all) && spot.verdictLabel !== 'Nash Verdict' && !/\bnash\b/i.test(factsText)) return no('claims a Nash result the spot does not have');
    if (/\bnash\b/i.test(all) && spot.verdictLabel === 'Chart Verdict') return no('calls an approximate chart Nash');

    const runs = wordRuns(`${str(spot.situation)}\n${str(spot.evSummary)}\n${str(spot.setupNote)}\n${str(spot.fallbackTakeaway)}`);
    if (copiedRunFrom(runs, all)) return no('repeats the catalog text');

    return {
        writeup: {
            headline,
            lead,
            analysis,
            takeaway,
            answerKey: spot.correctKey,
            source: strategySpotFingerprint(spot),
            model: STRATEGY_DESK_MODEL,
        },
        reason: '',
    };
}

export function validateStrategyWriteup(spot, raw) {
    return checkStrategyWriteup(spot, raw).writeup;
}

function rowMeta(row) {
    const m = row?.metadata_json || row?.metadata;
    return m && typeof m === 'object' ? m : {};
}

/** The banked write-up on a vault row, when it is current for the spot and still valid. Pure. */
export function currentStrategyWriteup(row, spot) {
    const banked = rowMeta(row)[STRATEGY_DESK_KEY];
    if (!spot || !banked || typeof banked !== 'object') return null;
    if (str(banked.source) !== strategySpotFingerprint(spot)) return null;
    return validateStrategyWriteup(spot, banked);
}

export function buildStrategyDeskPrompt(spots = []) {
    const system = [
        'You are the strategy editor of Smarter.Poker Magazine. For each spot below, explain in your own words why the correct option is right, for a club poker player.',
        'Use only the facts given for that spot. Every number you write must appear in that spot\'s data, written the same way; never compute, estimate or add a number, percentage, frequency, equity, combo count or bet size. Never write a quantity as a word (no "two", "half", "double" and the like); leave it out instead.',
        'Say "solver" only when the verdict starts with "Solver Verdict", and "Nash" only when it starts with "Nash Verdict". Do not copy sentences from the explanation.',
        `headline: Title Case (every word capitalised), 16 to ${STRATEGY_HEADLINE_MAX} characters, a fresh headline about the lesson, not the spot title.`,
        'lead: one or two sentences, 12 to 40 words, telling the reader what to weigh before choosing, without giving the answer away. Use an empty string when "leadRoom" is under 80.',
        `analysis: two short paragraphs, four full sentences of 12 to 15 words in all (45 to ${STRATEGY_ANALYSIS_AIM_WORDS} words, never more than ${STRATEGY_ANALYSIS_MAX_CHARS} characters): why the correct option is right, then why the tempting alternative costs more. Fewer than 35 words is refused.`,
        `takeaway: one sentence, 8 to 24 words, at most ${STRATEGY_TAKEAWAY_MAX_CHARS} characters, a rule the reader can take to the table.`,
        'answerKey: the key of the correct option, exactly as given.',
        'No em dashes, no en dashes, no hyphens used as dashes, no arrows, no tildes, no dollar signs, no emoji, no links.',
        'Answer with JSON only: {"spots":[{"slug":"","answerKey":"","headline":"","lead":"","analysis":["",""],"takeaway":""}]}.',
    ].join(' ');
    const lines = spots.map((s) => JSON.stringify({ ...spotFactsForWriter(s), leadRoom: strategyLeadRoom(s) }));
    return { system, user: `Spots, one per line:\n${lines.join('\n')}` };
}

/**
 * A further ask: each refused write-up goes back with what was wrong
 * with it. Same rules, same checks. Pure.
 */
export function buildStrategyCorrectionPrompt(refused = []) {
    const { system, user } = buildStrategyDeskPrompt(refused.map((r) => r.spot));
    const notes = refused.map((r) => JSON.stringify({ slug: r.spot.slug, problem: r.reason, yourVersion: r.raw || null }));
    return { system, user: `${user}\n\nThese versions were refused. Correct the problem named for each, keep every other rule, and answer with all of them:\n${notes.join('\n')}` };
}

function parseSpots(text) {
    const raw = str(text).trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return [];
    try {
        const json = JSON.parse(raw.slice(start, end + 1));
        return Array.isArray(json?.spots) ? json.spots : [];
    } catch {
        return [];
    }
}

/**
 * The twice-daily run for one issue period: writes the month's three spots
 * that have no current write-up and banks each one that passes. A spot whose
 * row the month's harvest has not staged yet gets its row here. Reports
 * failures; never throws for a provider failure.
 */
export async function runStrategyDesk(
    sb,
    { period, apiKey = process.env.ANTHROPIC_API_KEY || '', fetchImpl = fetch, writer = callWriter, upsertRows = null, clock = Date.now, correctWithinMs = 20_000 } = {}
) {
    const summary = { period, queued: 0, written: 0, rejected: 0, rejections: [], errors: [] };
    const picks = Object.values(strategySpotsForPeriod(period));
    let rows = [];
    try {
        const { data, error } = await sb
            .from('magazine_vault_items')
            .select('id, issue_period, section, source_type, source_id, metadata_json')
            .eq('issue_period', period)
            .eq('source_type', 'strategy_spot')
            // in-list: bounded, one spot per strategy lane (three lanes)
            .in('source_id', picks.map((s) => s.slug))
            .limit(50);
        if (error) throw new Error(error.message);
        rows = data || [];
    } catch (err) {
        summary.errors.push(`read spots: ${str(err?.message || err).slice(0, 160)}`);
        return summary;
    }
    const rowFor = (slug) => rows.find((r) => str(r.source_id) === slug) || null;
    const queue = picks.filter((spot) => !currentStrategyWriteup(rowFor(spot.slug), spot));
    summary.queued = queue.length;
    if (!queue.length) return summary;
    if (!hasWriterKey(apiKey)) {
        summary.errors.push('writer key missing');
        return summary;
    }
    // One spot a call, side by side: asked for three at once, the writer cut all
    // three short (2026-12-25).
    const askedAt = clock();
    const bySlug = new Map();
    const ask = async (list, build, slugOf) => {
        let failed = false;
        await Promise.all(list.map(async (entry) => {
            try {
                const { system, user } = build([entry]);
                const mine = parseSpots(await writer({ system, user, apiKey, fetchImpl })).find((w) => str(w?.slug) === slugOf(entry));
                if (mine) bySlug.set(slugOf(entry), mine);
            } catch (err) {
                // The same refusal of every spot is reported once.
                if (!failed) summary.errors.push(`writer: ${str(err?.message || err).slice(0, 240)}`);
                failed = true;
            }
        }));
        return !failed;
    };
    if (!(await ask(queue, buildStrategyDeskPrompt, (spot) => spot.slug)) && !bySlug.size) return summary;
    // On 2026-12-24 all three were refused for length, and the writer was never
    // told. A refused write-up is asked for again with its problem, at most twice, when the
    // first answer came quickly enough to leave the refresh time for a second.
    const stillRefused = () =>
        queue
            .map((spot) => ({ spot, raw: bySlug.get(spot.slug), ...checkStrategyWriteup(spot, bySlug.get(spot.slug)) }))
            .filter((r) => !r.writeup);
    for (let round = 0; round < 2; round += 1) {
        const refused = stillRefused();
        if (!refused.length || clock() - askedAt > correctWithinMs) break;
        summary.corrected = (summary.corrected || 0) + refused.length;
        if (!(await ask(refused, buildStrategyCorrectionPrompt, (r) => r.spot.slug))) break;
    }
    for (const spot of queue) {
        const { writeup, reason } = checkStrategyWriteup(spot, bySlug.get(spot.slug));
        if (!writeup) {
            summary.rejected += 1;
            summary.rejections.push({ slug: spot.slug, reason });
            continue;
        }
        const banked = { ...writeup, at: new Date().toISOString() };
        const row = rowFor(spot.slug);
        try {
            if (row?.id) {
                const { error } = await sb
                    .from('magazine_vault_items')
                    .update({ metadata_json: { ...rowMeta(row), [STRATEGY_DESK_KEY]: banked }, updated_at: new Date().toISOString() })
                    .eq('id', row.id);
                if (error) throw new Error(error.message);
            } else {
                const staged = buildStrategySpotVaultRow(spot, { period, cardImageUrl: buildSpotCardImageUrl(spot.slug, { relative: true }) });
                const meta = { ...staged.metadata, [STRATEGY_DESK_KEY]: banked };
                await (upsertRows || upsertVaultItemsResilient)(sb, [{ ...staged, metadata: meta, metadata_json: meta }]);
            }
            summary.written += 1;
        } catch (err) {
            summary.errors.push(`bank ${spot.slug.slice(0, 40)}: ${str(err?.message || err).slice(0, 120)}`);
        }
    }
    // One refused write-up falls back to the catalog text quietly; every one
    // refused means the desk is not working, and the watchdog should say so.
    if (summary.rejected > 0 && summary.written === 0) {
        summary.errors.push(`all ${summary.rejected} write-ups refused: ${summary.rejections.map((r) => r.reason).slice(0, 2).join('; ')}`);
    }
    return summary;
}
