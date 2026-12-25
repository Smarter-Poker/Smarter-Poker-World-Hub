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

/**
 * Checks one retold story against its source. Returns the clean ourWords
 * object or null. A body is required for the sections that print a full story.
 */
export function validateOurWords(item, raw) {
    if (!item || !raw || typeof raw !== 'object') return null;
    const headline = stripMagazineDashes(str(raw.headline)).replace(/\s+/g, ' ').trim();
    const deck = stripMagazineDashes(str(raw.deck)).replace(/\s+/g, ' ').trim();
    const body = stripMagazineDashes(str(raw.body))
        .split(/\n{2,}/)
        .map((p) => p.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n\n');
    if (headline.length < 12 || headline.length > 110) return null;
    const dw = wordCount(deck);
    if (dw < 14 || dw > 55) return null;
    const needsBody = BODY_SECTIONS.includes(str(item.section));
    const bw = wordCount(body);
    if (needsBody && (bw < 80 || bw > 480)) return null;
    if (!needsBody && bw > 480) return null;
    if ([headline, deck, body].some(hasForbiddenMarks)) return null;
    const runs = wordRuns(`${str(item.headline)}\n${str(item.deck || item.summary)}\n${str(item.body_text)}`);
    if (copiedRunFrom(runs, `${headline}\n${deck}\n${body}`)) return null;
    return {
        headline,
        deck,
        body: needsBody ? body : '',
        source: sourceFingerprint(item),
        model: OWN_WORDS_MODEL,
    };
}

/** The retold words on a vault row, when they are current for its source. Pure. */
export function currentOurWords(item) {
    const ow = item?.metadata_json?.ourWords;
    if (!ow || typeof ow !== 'object') return null;
    if (str(ow.source) !== sourceFingerprint(item)) return null;
    if (!str(ow.headline) || !str(ow.deck)) return null;
    if (BODY_SECTIONS.includes(str(item.section)) && !str(ow.body)) return null;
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

export function buildOwnWordsPrompt(items = []) {
    const system = [
        'You are the news desk of Smarter.Poker Magazine. Retell each poker news story below in your own words for our readers.',
        'Use only facts stated in the source: names, places, events, results, numbers and dates. Never add a fact, a guess or an opinion.',
        'Never copy the source wording: no phrase longer than six words may match the source. Quote nobody directly; report what they said in your own words.',
        'headline: Title Case, 12 to 100 characters, a fresh headline, not the source headline.',
        'deck: one or two sentences, 20 to 45 words, saying what happened and why it matters to a poker player.',
        'body: only when "needsBody" is true. 140 to 380 words in three to five short paragraphs separated by a blank line, written as a magazine news story. Otherwise an empty string.',
        'No em dashes, no en dashes, no hyphens used as dashes, no emoji, no links. Write amounts as the source does.',
        'Answer with JSON only: {"stories":[{"id":"","headline":"","deck":"","body":""}]}.',
    ].join(' ');
    const lines = items.map((it) =>
        JSON.stringify({
            id: str(it.id),
            needsBody: BODY_SECTIONS.includes(str(it.section)),
            outlet: str(it?.metadata_json?.byline || it.author_byline),
            headline: str(it.headline),
            summary: str(it.deck || it.summary).slice(0, 900),
            body: str(it.body_text).slice(0, 5000),
        })
    );
    return { system, user: `Stories, one per line:\n${lines.join('\n')}` };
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

/** Which rows to retell first: full stories, then briefs; best first. Pure. */
export function ownWordsQueue(rows = [], limit = 36) {
    return (Array.isArray(rows) ? rows : [])
        .filter((r) => r && r.is_excluded !== true && isThirdPartyText(r) && !currentOurWords(r) && str(r.headline))
        .sort((a, b) => {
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
    { period, limit = 36, batch = 6, lanes = 3, startWithinMs = 120_000, clock = Date.now, apiKey = process.env.ANTHROPIC_API_KEY || '', fetchImpl = fetch, writer = callWriter } = {}
) {
    const summary = { period, queued: 0, retold: 0, rejected: 0, errors: [] };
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
            for (const item of group) {
                const clean = validateOurWords(item, byId.get(str(item.id)));
                if (!clean) {
                    summary.rejected += 1;
                    continue;
                }
                const meta = item.metadata_json && typeof item.metadata_json === 'object' ? item.metadata_json : {};
                const { error } = await sb
                    .from('magazine_vault_items')
                    .update({ metadata_json: { ...meta, ourWords: { ...clean, at: new Date().toISOString() } }, updated_at: new Date().toISOString() })
                    .eq('id', item.id);
                if (error) summary.errors.push(`bank ${str(item.id).slice(0, 12)}: ${str(error.message).slice(0, 120)}`);
                else summary.retold += 1;
            }
        }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    summary.waiting = Math.max(0, queue.length - next);
    return summary;
}
