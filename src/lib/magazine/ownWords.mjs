/**
 * The Own Words desk (Dan, 2026-12-22: "many come from outlets like
 * PokerNews, so print needs permission or our own art and writing").
 *
 * WHY. The vault banks other outlets' stories with their own summaries and
 * scraped article text. The compiler printed those summaries on the news rail
 * and the scraped paragraphs nearly word for word on the cover story and the
 * secondary feature (whose byline even read "Smarter.Poker Tour Desk"). That
 * is someone else's writing in a magazine we print and give away.
 *
 * WHAT. Twice a day the daily refresh asks the writer to retell each outlet
 * story in our own words, from the facts in the source only, and banks the
 * result on the vault row as metadata_json.ourWords. The compiler reads only
 * printable text (printableVaultItems): our own words where they exist, and
 * where they do not yet, the story's facts without the outlet's sentences.
 * The quality gate refuses any page that carries a run of twelve or more words
 * copied from an outlet story (copiedRunFrom), whichever path built it.
 */
import { stripMagazineDashes } from './magazineSchema.mjs';
import { callWriter, FEATURE_WIRE_MODEL, hasWriterKey } from './featureWire.mjs';

export const OWN_WORDS_MODEL = FEATURE_WIRE_MODEL;
/** Vault sources whose words belong to another outlet. */
export const THIRD_PARTY_TEXT_SOURCE_TYPES = Object.freeze(new Set(['poker_news']));
/** Sections that print a full story (and so need a body), most important first. */
const BODY_SECTIONS = ['cover_candidate', 'feature_story', 'photo_essay'];
const SECTION_ORDER = [...BODY_SECTIONS, 'news_brief'];
export const COPIED_RUN_WORDS = 12;

const str = (v) => (v == null ? '' : String(v));
const words = (t) => str(t).toLowerCase().replace(/[^a-z0-9$%.' ]+/g, ' ').split(/\s+/).filter(Boolean);
const wordCount = (t) => str(t).trim().split(/\s+/).filter(Boolean).length;

export function isThirdPartyText(item) {
    return THIRD_PARTY_TEXT_SOURCE_TYPES.has(str(item?.source_type));
}

/** A short fingerprint of the source text, so an edited source is retold again. Pure. */
export function sourceFingerprint(item) {
    const text = `${str(item?.headline)}|${str(item?.deck || item?.summary)}|${str(item?.body_text)}`;
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

/** Every run of `n` words in a text, as a Set of joined strings. Pure. */
export function wordRuns(text, n = COPIED_RUN_WORDS) {
    const w = words(text);
    const out = new Set();
    for (let i = 0; i + n <= w.length; i += 1) out.add(w.slice(i, i + n).join(' '));
    return out;
}

/** The first run of `n` words that `text` shares with `runs`, or ''. Pure. */
export function copiedRunFrom(runs, text, n = COPIED_RUN_WORDS) {
    if (!runs || !runs.size) return '';
    const w = words(text);
    for (let i = 0; i + n <= w.length; i += 1) {
        const run = w.slice(i, i + n).join(' ');
        if (runs.has(run)) return run;
    }
    return '';
}

function hasForbiddenMarks(t) {
    return /[\u2012-\u2015\u2212]/.test(t) || /\s-\s/.test(t) || /--/.test(t) || /https?:\/\//i.test(t) || /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t);
}

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
/** A figure written out: "one hundred five", "two point four million", "twenty eight". */
const SPELLED_FIGURE = new RegExp(`\\b(?:(?:${SMALL.join('|')}|${TENS})[\\s-]+(?:hundred|thousand|million|billion|point)|(?:${TENS})[\\s-]+(?:${SMALL.slice(1, 10).join('|')}|${ORDINAL.slice(1, 10).join('|')}))\\b`, 'i');
const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

const UNIT_VALUE = new Map([...SMALL.map((w, n) => [w, n]), ...TENS.split('|').map((w, i) => [w, (i + 2) * 10])]);
const COMPOUND_ORDINAL = new RegExp(`^(${TENS})[\\s-]+(${ORDINAL.slice(1, 10).join('|')})$`, 'i');
const FIGURE_WORDS = [...UNIT_VALUE.keys(), 'hundred', 'thousand', 'million', 'billion', 'point'].join('|');
const FIGURE_RUN = new RegExp(`\\b(?:${TENS})[\\s-]+(?:${ORDINAL.slice(1, 10).join('|')})\\b|\\b(?:${[...UNIT_VALUE.keys()].join('|')})(?:[\\s-]+(?:and[\\s-]+)?(?:${FIGURE_WORDS}))+\\b`, 'gi');
const suffix = (n) => (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** "two point four two zero million" as "2.42 million", "one hundred five" as "105"; null when it is not one figure. */
function readFigure(run) {
    const ordinal = run.match(COMPOUND_ORDINAL);
    if (ordinal) {
        const n = UNIT_VALUE.get(ordinal[1].toLowerCase()) + ORDINAL.indexOf(ordinal[2].toLowerCase());
        return `${n}${suffix(n)}`;
    }
    const list = run.toLowerCase().split(/[\s-]+/).filter((w) => w !== 'and');
    let scale = '';
    if (['million', 'billion'].includes(list.at(-1))) scale = ` ${list.pop()}`;
    // "fifty million eight hundred thousand" is printed whole.
    const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9 };
    if (scale && list.some((w) => w === 'million' || w === 'billion')) return null;
    const dot = list.indexOf('point');
    if (dot >= 0) {
        const whole = UNIT_VALUE.get(list[0]);
        const digits = list.slice(dot + 1).map((w) => UNIT_VALUE.get(w));
        if (dot !== 1 || whole === undefined || !digits.length || digits.some((d) => d === undefined || d > 9)) return null;
        return `${Number(`${whole}.${digits.join('')}`)}${scale}`;
    }
    let total = 0;
    let part = 0;
    let last = Infinity;
    for (const w of list) {
        if (w === 'hundred') { part = (part || 1) * 100; last = 100; }
        else if (SCALES[w]) { total += (part || 1) * SCALES[w]; part = 0; last = Infinity; }
        else {
            const n = UNIT_VALUE.get(w);
            // "six seven" and "twenty eleven" are two figures, not one.
            if (n >= last || (last < 100 && (last < 20 || last % 10 !== 0 || n > 9))) return null;
            part += n;
            last = n;
        }
    }
    // Commas come with the other long figures, which know a year from a count.
    return `${total + part}${scale}`;
}

/**
 * Figures set the way the magazine prints them: "one thousand seven hundred
 * ten" is 1,710, "17758000 dollar" is $17,758,000. Told to do this, the backup
 * writer still missed it in one story in three, so it is done here. A figure
 * that cannot be read stays as written, for figureProblem to refuse. Pure.
 */
export function setFigures(text) {
    return str(text)
        .replace(FIGURE_RUN, (run) => readFigure(run) ?? run)
        .replace(/(?<![\d.,])\d{4,}(?![\d,]|\.\d)/g, (n, at, all) => {
            const year = n.length === 4 && n >= '1900' && n <= '2099';
            return year && !/^\s+(?:dollars?|entrants|entries|players|chips)\b/i.test(all.slice(at + 4)) ? n : Number(n).toLocaleString('en-US');
        })
        .replace(/(?<![$\u20AC\u00A3\d.,])(\d+(?:[.,]\d+)*(?:\s(?:million|billion))?)[\s-]dollars?\b/gi, '$$$1')
        .replace(/([$]\d+(?:[.,]\d+)*(?:\s?(?:million|billion|k|m))?)\s+dollars?\b/gi, '$1');
}

/** Every figure in a text: what is printed, the bare number and its full value. Pure. */
function figuresIn(text) {
    return [...str(text).matchAll(/(\d+(?:[.,]\d+)*)(?:\s?(k|m|bn|b|thousand|million|billion)\b)?/gi)].map((m) => {
        const bare = Number(m[1].replace(/,(?=\d{3})/g, '')) || 0;
        return { shown: m[0], bare, value: bare * (SCALE[str(m[2]).toLowerCase()] || 1) };
    });
}

/**
 * What is wrong with the figures of a retelling, or ''. On 2026-12-25 the
 * backup writer spelled them out in 84 of 257 stories ("two point four two zero
 * million dollars") and no check saw it; nor did one compare them with the
 * source. A figure is printed in digits, and only one the source gives. Pure.
 */
export function figureProblem(item, text) {
    const spelled = str(text).match(SPELLED_FIGURE);
    if (spelled) return `spells out a figure: "${spelled[0]}", print it in digits as the source does`;
    const sourceText = `${str(item?.headline)}\n${str(item?.deck || item?.summary)}\n${str(item?.body_text)}`;
    const source = figuresIn(sourceText);
    const said = new Set(words(sourceText.replace(/-/g, ' ')));
    SMALL.forEach((w, n) => (said.has(w) || said.has(ORDINAL[n])) && source.push({ bare: n, value: n }));
    // "Thirty-six hands" in the source is 36.
    for (const m of sourceText.matchAll(new RegExp(`\\b(${TENS})(?:[\\s-]+(${SMALL.slice(1, 10).join('|')}|${ORDINAL.slice(1, 10).join('|')}))?\\b`, 'gi'))) {
        const tens = (TENS.split('|').indexOf(m[1].toLowerCase()) + 2) * 10;
        const w = str(m[2]).toLowerCase();
        const n = tens + Math.max(0, SMALL.indexOf(w), ORDINAL.indexOf(w || '-'));
        source.push({ bare: n, value: n });
    }
    if (/\ba million\b/i.test(sourceText)) source.push({ bare: 1, value: 1e6 });
    const year = Number(str(item?.issue_period).slice(0, 4));
    if (year) source.push(...[year - 1, year, year + 1].map((n) => ({ bare: n, value: n })));
    // "$3.2 million" may stand for 3,195,000; 1,711 may not stand for 1,710.
    const scaled = (f) => f.value !== f.bare;
    const same = (f, s) => f.value === s.value || (scaled(f) && Math.abs(f.value - s.value) <= s.value * 0.01) || (scaled(f) === scaled(s) && f.bare === s.bare);
    const invented = figuresIn(text).find((f) => !source.some((s) => same(f, s)));
    return invented ? `figure ${invented.shown} is not in the source` : '';
}

const plainName = (t) => str(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['\u2019]s\b/g, '').replace(/['\u2019]/g, '');
/** The long form of what every poker source shortens (WSOP, WPT, EPT, PLO, US, UK). */
const HOUSE_NAMES = new Set(['poker', 'world', 'series', 'tour', 'championship', 'european', 'omaha', 'united', 'states', 'kingdom', 'las', 'vegas', 'main', 'event', 'club']);
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/**
 * A name in a retelling that its source never mentions, or ''. The backup
 * writer added two players and several nationalities to stories that name none
 * (2026-12-25). Read inside a sentence only, where a capital means a name. Pure.
 */
export function nameProblem(item, text) {
    const source = plainName(`${str(item?.headline)}\n${str(item?.deck || item?.summary)}\n${str(item?.body_text)}\n${str(item?.metadata_json?.byline || item?.author_byline)}`);
    for (const m of str(text).matchAll(/(?<=[a-z,;0-9)] )([A-Z][A-Za-z\u00C0-\u017F'\u2019-]{2,})/g)) {
        const name = plainName(m[1]);
        const known = name.split('-').every((part) => HOUSE_NAMES.has(part) || source.includes(part.replace(/s$/, ''))
            || (MONTHS.includes(part) && new RegExp(`\\b${part.slice(0, 3)}\\b`).test(source)));
        if (!known) return `"${m[1]}" is not named in the source`;
    }
    return '';
}

/**
 * How long a retold body may be, from how much the source says, or null when
 * the story prints without one. The desk used to ask every full story for 140
 * words, also when the source had one sentence: that can only be padded or
 * refused, and 51 stories were refused run after run (2026-12-24). Pure.
 */
export function ownWordsBodyRange(item) {
    if (!BODY_SECTIONS.includes(str(item?.section))) return null;
    const source = wordCount(item?.body_text);
    if (source < 40) return null;
    const min = Math.min(140, Math.max(45, Math.round(source * 0.7)));
    const max = Math.min(380, Math.max(min + 40, Math.round(source * 1.2)));
    // The least that is accepted sits under the least that is asked for.
    return { min, max, floor: Math.min(80, Math.round(min * 0.75)) };
}

/**
 * What may not print in a retelling, read as it prints (figures already set),
 * or ''. The writer's answer and a banked retelling go through this same check,
 * so a rule added to one reaches the other: on 2026-12-25 a story banked before
 * figures were set in code said "eight million dollars", printed as "$8 million"
 * it matched the outlet's own sentence, and the January issue was held (page 12). Pure.
 */
export function printedTextProblem(item, { headline, deck, body } = {}) {
    const wrong = figureProblem(item, `${str(headline)}\n${str(deck)}\n${str(body)}`) || nameProblem(item, `${str(deck)}\n${str(body)}`);
    if (wrong) return wrong;
    const runs = wordRuns(`${str(item?.headline)}\n${str(item?.deck || item?.summary)}\n${str(item?.body_text)}`);
    const copied = copiedRunFrom(runs, `${str(headline)}\n${str(deck)}\n${str(body)}`);
    return copied ? `copies the source: "${copied}"` : '';
}

/**
 * Checks one retold story against its source. Returns { words, reason }: the
 * clean ourWords object, or null with the first reason it was refused. Pure.
 */
export function checkOurWords(item, raw) {
    const no = (reason) => ({ words: null, reason });
    if (!item || !raw || typeof raw !== 'object') return no('no answer for this story');
    const headline = stripMagazineDashes(setFigures(raw.headline)).replace(/\s+/g, ' ').trim();
    const deck = stripMagazineDashes(setFigures(raw.deck)).replace(/\s+/g, ' ').trim();
    const body = stripMagazineDashes(setFigures(raw.body))
        .split(/\n{2,}/)
        .map((p) => p.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n\n');
    if (headline.length < 12 || headline.length > 110) return no(`headline is ${headline.length} characters, allowed 12 to 100`);
    const dw = wordCount(deck);
    if (dw < 14 || dw > 55) return no(`deck is ${dw} words, allowed 20 to 45`);
    const range = ownWordsBodyRange(item);
    const bw = wordCount(body);
    if (range && (bw < range.floor || bw > 480)) return no(`body is ${bw} words, write ${range.min} to ${range.max} (${bodySentences(range)} sentences)`);
    if (!range && bw > 480) return no(`body is ${bw} words, leave it empty`);
    if ([headline, deck, body].some(hasForbiddenMarks)) return no('a dash used as punctuation, a link or an emoji');
    const wrong = printedTextProblem(item, { headline, deck, body });
    if (wrong) return no(wrong);
    return {
        words: {
            headline,
            deck,
            body: range ? body : '',
            source: sourceFingerprint(item),
            model: OWN_WORDS_MODEL,
        },
        reason: '',
    };
}

export function validateOurWords(item, raw) {
    return checkOurWords(item, raw).words;
}

/** The retold words on a vault row, when they are current for its source. Pure. */
export function currentOurWords(item) {
    const banked = item?.metadata_json?.ourWords;
    if (!banked || typeof banked !== 'object') return null;
    const ow = { ...banked, headline: setFigures(banked.headline), deck: setFigures(banked.deck), body: setFigures(banked.body) };
    if (str(ow.source) !== sourceFingerprint(item)) return null;
    if (!str(ow.headline) || !str(ow.deck)) return null;
    if (ownWordsBodyRange(item) && !str(ow.body)) return null;
    // Banked before a check existed: not printed, and written again.
    if (printedTextProblem(item, ow)) return null;
    return ow;
}

/**
 * The vault rows as the magazine may print them. An outlet story carries our
 * own retelling, credited to the outlet as its source; until it has one it
 * carries only its headline and facts, never the outlet's sentences. Every
 * production compile reads its rows through here. Pure.
 */
export function printableVaultItems(rows = []) {
    return (Array.isArray(rows) ? rows : []).map((item) => {
        if (!isThirdPartyText(item)) return item;
        const ow = currentOurWords(item);
        const meta = item?.metadata_json && typeof item.metadata_json === 'object' ? item.metadata_json : {};
        const outlet = str(meta.byline || item.author_byline).trim();
        if (ow) {
            return {
                ...item,
                headline: ow.headline,
                deck: ow.deck,
                summary: ow.deck,
                subheadline: '',
                body_text: ow.body || '',
                metadata_json: { ...meta, reportedBy: outlet },
                ourWords: true,
            };
        }
        return { ...item, deck: '', summary: '', subheadline: '', body_text: '', ourWords: false };
    });
}

/** The same length as a count of sentences, which a writer keeps to better than a count of words. Pure. */
function bodySentences({ min, max }) {
    const least = Math.ceil((min + 10) / 16);
    return `${least} to ${Math.max(least + 1, Math.floor(max / 18))}`;
}

export function buildOwnWordsPrompt(items = []) {
    const system = [
        'You are the news desk of Smarter.Poker Magazine. Retell each poker news story below in your own words for our readers.',
        'Use only facts stated in the source: names, places, events, results, numbers and dates. Never add a fact, a guess or an opinion.',
        'Never copy the source wording: no phrase longer than six words may match the source. Quote nobody directly; report what they said in your own words.',
        'headline: Title Case, 12 to 100 characters, a fresh headline, not the source headline.',
        'deck: one or two sentences, 20 to 45 words, saying what happened and why it matters to a poker player.',
        'body: only when "bodyWords" is given: write "bodySentences" full sentences of 15 to 20 words each, so the body reaches "bodyWords" words. A shorter body is refused. Short paragraphs separated by a blank line, written as a magazine news story that covers every fact in the source. Otherwise an empty string.',
        'No em dashes, no en dashes, no hyphens used as dashes, no emoji, no links.',
        'Figures: print every number in digits exactly as the source does (1,710 entrants, $2.42 million, $100K, 27th place, Day 5). Never spell a figure out in words, never convert or round one, and never add one the source does not give.',
        'Names: never add a person, place, nationality, date or event the source does not name.',
        'Answer with JSON only: {"stories":[{"id":"","headline":"","deck":"","body":""}]}.',
    ].join(' ');
    const lines = items.map((it) =>
        JSON.stringify({
            id: str(it.id),
            ...(ownWordsBodyRange(it) ? { bodyWords: `${ownWordsBodyRange(it).min} to ${ownWordsBodyRange(it).max}`, bodySentences: bodySentences(ownWordsBodyRange(it)) } : {}),
            outlet: str(it?.metadata_json?.byline || it.author_byline),
            headline: str(it.headline),
            summary: str(it.deck || it.summary).slice(0, 900),
            body: str(it.body_text).slice(0, 5000),
        })
    );
    return { system, user: `Stories, one per line:\n${lines.join('\n')}` };
}

/** The second and last ask: each refused story goes back with what was wrong. Pure. */
export function buildOwnWordsCorrectionPrompt(refused = []) {
    const { system, user } = buildOwnWordsPrompt(refused.map((r) => r.item));
    const notes = refused.map((r) => JSON.stringify({ id: str(r.item.id), problem: r.reason, yourVersion: r.raw || null }));
    return { system, user: `${user}\n\nThese versions were refused. Correct the problem named for each, keep every other rule, and answer with all of them:\n${notes.join('\n')}` };
}

/** How often this source was refused already. Pure. */
function refusedBefore(item) {
    const r = item?.metadata_json?.ourWordsRefused;
    return r && str(r.source) === sourceFingerprint(item) ? Number(r.times) || 0 : 0;
}

function parseStories(text) {
    const raw = str(text).trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return [];
    try {
        const json = JSON.parse(raw.slice(start, end + 1));
        return Array.isArray(json?.stories) ? json.stories : [];
    } catch {
        return [];
    }
}

/**
 * Which rows to retell first: full stories, then briefs; best first. A story
 * refused before goes behind the ones not tried yet, so it cannot hold the
 * front of every run. Pure.
 */
export function ownWordsQueue(rows = [], limit = 36) {
    return (Array.isArray(rows) ? rows : [])
        .filter((r) => r && r.is_excluded !== true && isThirdPartyText(r) && !currentOurWords(r) && str(r.headline))
        .sort((a, b) => {
            const tried = refusedBefore(a) - refusedBefore(b);
            if (tried) return tried;
            const sa = SECTION_ORDER.indexOf(str(a.section));
            const sb = SECTION_ORDER.indexOf(str(b.section));
            return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb) || Number(b.editorial_score || 0) - Number(a.editorial_score || 0);
        })
        .slice(0, limit);
}

/**
 * The twice-daily run for one issue period. Retells up to `limit` stories,
 * `batch` per writer call, and banks each passing retelling on its row.
 * Reports failures; never throws for a provider failure.
 */
export async function runOwnWordsDesk(
    sb,
    { period, limit = 36, batch = 2, lanes = 8, startWithinMs = 120_000, clock = Date.now, apiKey = process.env.ANTHROPIC_API_KEY || '', fetchImpl = fetch, writer = callWriter } = {}
) {
    const summary = { period, queued: 0, retold: 0, rejected: 0, rejections: [], errors: [] };
    let rows = [];
    try {
        const { data, error } = await sb
            .from('magazine_vault_items')
            .select('id, issue_period, section, source_type, headline, deck, body_text, author_byline, editorial_score, is_excluded, metadata_json')
            .eq('issue_period', period)
            .eq('source_type', 'poker_news')
            .limit(1000);
        if (error) throw new Error(error.message);
        rows = data || [];
    } catch (err) {
        summary.errors.push(`read stories: ${str(err?.message || err).slice(0, 160)}`);
        return summary;
    }
    const queue = ownWordsQueue(rows, limit);
    summary.queued = queue.length;
    if (!queue.length) return summary;
    if (!hasWriterKey(apiKey)) {
        summary.errors.push('writer key missing');
        return summary;
    }
    // Batches run side by side, and none starts late: a batch takes up to a
    // minute, and the whole refresh has five. What is left waits for the next run.
    const startedAt = clock();
    let next = 0;
    let stopped = false;
    const lane = async () => {
        while (!stopped && next < queue.length && clock() - startedAt <= startWithinMs) {
            const group = queue.slice(next, next + batch);
            next += batch;
            let stories = [];
            try {
                const { system, user } = buildOwnWordsPrompt(group);
                stories = parseStories(await writer({ system, user, apiKey, fetchImpl }));
            } catch (err) {
                // One refusal is reported once, and stops every lane.
                if (!stopped) summary.errors.push(`writer: ${str(err?.message || err).slice(0, 240)}`);
                stopped = true;
                return;
            }
            const byId = new Map(stories.map((s) => [str(s?.id), s]));
            const check = (item) => ({ item, raw: byId.get(str(item.id)), ...checkOurWords(item, byId.get(str(item.id))) });
            // A refused story is asked for once more, with its problem.
            const refused = group.map(check).filter((r) => !r.words);
            if (refused.length && !stopped && clock() - startedAt <= startWithinMs) {
                summary.corrected = (summary.corrected || 0) + refused.length;
                try {
                    const { system, user } = buildOwnWordsCorrectionPrompt(refused);
                    for (const w of parseStories(await writer({ system, user, apiKey, fetchImpl }))) {
                        if (refused.some((r) => str(r.item.id) === str(w?.id))) byId.set(str(w.id), w);
                    }
                } catch (err) {
                    if (!stopped) summary.errors.push(`writer: ${str(err?.message || err).slice(0, 240)}`);
                    stopped = true;
                }
            }
            for (const { item, words: clean, reason } of group.map(check)) {
                const { ourWordsRefused: _old, ...meta } = item.metadata_json && typeof item.metadata_json === 'object' ? item.metadata_json : {};
                const at = new Date().toISOString();
                const kept = clean
                    ? { ourWords: { ...clean, at } }
                    : { ourWordsRefused: { source: sourceFingerprint(item), times: refusedBefore(item) + 1, reason: reason.slice(0, 160), at } };
                const { error } = await sb
                    .from('magazine_vault_items')
                    .update({ metadata_json: { ...meta, ...kept }, updated_at: at })
                    .eq('id', item.id);
                if (error) summary.errors.push(`bank ${str(item.id).slice(0, 12)}: ${str(error.message).slice(0, 120)}`);
                else if (clean) summary.retold += 1;
                if (!clean) {
                    summary.rejected += 1;
                    summary.rejections.push(`${str(item.id).slice(0, 8)}: ${reason.slice(0, 80)}`);
                }
            }
        }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    summary.waiting = Math.max(0, queue.length - next);
    return summary;
}
