/**
 * Magazine Quality Gate (Smarter.Poker Magazine, 2026-12-03).
 *
 * Every issue the monthly autopilot drafts runs through this gate before an
 * editor sees it, and again before it can be published. It applies the same
 * layout and fact standards the hand-finished November issue was held to:
 *
 *   1. `repairMagazineManifest` fixes what can be fixed without inventing
 *      anything: copy is cut back at a full sentence to fit its page, extra
 *      rows are dropped, a repeated picture or paragraph prints once, stray
 *      symbols become plain words, and live events that already ended leave.
 *   2. `auditMagazineManifest` reports what is still wrong. A blocking issue
 *      stops publishing; a warning is shown to the editor for the final check.
 *
 * Page budgets come from the verified November 2026 issue (its longest page of
 * each kind plus about ten percent), so a draft that passes fits the printed
 * page the way November does.
 *
 * Pure module: no database, no network, safe to import anywhere.
 */
import { copiedRunFrom, isThirdPartyText, wordRuns } from './ownWords.mjs';
import {
    MAGAZINE_PAGE_KINDS,
    MAGAZINE_SITE_URL,
    MAGAZINE_WELCOME_PARA_CHARS,
    isMagazineFallbackImageUrl,
    isVanguardPlateImageUrl,
    isOutletShareCardUrl,
    isOutletShareCardVaultRecord,
    isVanguardPlateVaultRecord,
    magazineImageAssetKey,
    stripMagazineDashes,
} from './magazineSchema.mjs';
import { HAND_OF_MONTH_SOURCE_TYPE } from './handOfTheMonth.mjs';
import { magazinePromisedItemCount } from './magazinePromisedCount.mjs';
import { auditHouseSections } from './magazineHouseSections.mjs';
import { auditSponsorPages } from './sponsorPlacements.mjs';
import { auditCommissionedCover } from './commissionedCovers.mjs';

export const MAGAZINE_GATE_VERSION = 1;
export const MAGAZINE_ISSUE_PAGE_COUNT = 48;
export const MAGAZINE_HEADLINE_MAX = 80;
export const MAGAZINE_SUBHEADLINE_MAX = 140;

/**
 * Per page kind: `para` is the most paragraph characters, `items` the most
 * rows, `itemChars` the most characters across row headlines and summaries,
 * `options` the most answers on a quiz question.
 */
export const MAGAZINE_PAGE_BUDGETS = Object.freeze({
    front_cover: { para: 140, items: 3, itemChars: 220 },
    house_promo_spread: { para: MAGAZINE_WELCOME_PARA_CHARS, items: 4, itemChars: 400 },
    editor_first_hand: { para: 780, items: 4, itemChars: 400 },
    toc_left: { para: 0, items: 9, itemChars: 360 },
    toc_right: { para: 0, items: 10, itemChars: 420 },
    news_rail: { para: 200, items: 3, itemChars: 1400 },
    capture_the_moment_left: { para: 215, items: 0, itemChars: 0 },
    capture_the_moment_right: { para: 215, items: 0, itemChars: 0 },
    cover_feature: { para: 960, items: 0, itemChars: 0 },
    secondary_feature: { para: 880, items: 0, itemChars: 0 },
    platform_feature: { para: 180, items: 3, itemChars: 600 },
    feature_spotlight: { para: 520, items: 4, itemChars: 640 },
    poy_standings: { para: 420, items: 13, itemChars: 1400 },
    final_table_live: { para: 200, items: 3, itemChars: 1170 },
    kings_club_champions: { para: 470, items: 4, itemChars: 340 },
    strategy_nlh: { para: 590, items: 3, itemChars: 400 },
    strategy_icm: { para: 590, items: 3, itemChars: 400 },
    strategy_plo: { para: 590, items: 3, itemChars: 400 },
    strategy_ai_coach: { para: 760, items: 4, itemChars: 400 },
    the_test_quiz: { para: 200, items: 2, itemChars: 760, options: 4 },
    video_tool_spotlight: { para: 200, items: 4, itemChars: 680 },
    hand_of_the_month: { para: 1250, items: 5, itemChars: 900 },
    new_on_smarter_poker: { para: 0, items: 5, itemChars: 1400 },
    live_series_radar: { para: 200, items: 8, itemChars: 830 },
    poker_rooms_directory: { para: 200, items: 12, itemChars: 1000 },
    cardroom_bundle_cta: { para: 350, items: 4, itemChars: 540 },
    back_cover: { para: 140, items: 3, itemChars: 300 },
});

/** The results page that also prints Hand Of The Month keeps room for the hand box. */
const HAND_PAGE_BUDGET = Object.freeze({ para: 0, items: 2, itemChars: 220 });

/** Pages that must print a real picture, never the generic placeholder. */
const ART_REQUIRED_KINDS = new Set(['capture_the_moment_left']);

/**
 * Pages that must print a real photograph and never a generated editorial
 * plate. A plate anywhere else is a warning for the editor.
 */
export const MAGAZINE_PLATE_FORBIDDEN_KINDS = Object.freeze(['front_cover', 'capture_the_moment_left', 'capture_the_moment_right']);
const PLATE_FORBIDDEN_KINDS = new Set(MAGAZINE_PLATE_FORBIDDEN_KINDS);

/**
 * Returns a test for "this picture is a generated editorial plate": by its
 * `plate-` file name or fallback URL, or because a vault row flagged as a plate
 * (`isVanguardPlateVaultRecord`) stores that same picture.
 */
export function buildPlatePictureTest(vaultItems = []) {
    const plateKeys = new Set();
    for (const row of Array.isArray(vaultItems) ? vaultItems : []) {
        if (!row || typeof row !== 'object') continue;
        const rowIsPlate = isVanguardPlateVaultRecord(row);
        for (const u of [row.vaulted_image_url, row.vaulted_master_url]) {
            if (!u || isMagazineFallbackImageUrl(u)) continue;
            if (!rowIsPlate && !isVanguardPlateImageUrl(u)) continue;
            const key = magazineImageAssetKey(u);
            if (key) plateKeys.add(key);
        }
    }
    return (url) => {
        const u = str(url).trim();
        if (!u) return false;
        if (isVanguardPlateImageUrl(u)) return true;
        const key = magazineImageAssetKey(u);
        return Boolean(key && plateKeys.has(key));
    };
}

/**
 * Returns a test for "this picture is another outlet's share card": a poster
 * carrying that outlet's name, logo and headline. It may print on no page.
 */
export function buildOutletShareCardTest(vaultItems = []) {
    const cardKeys = new Set();
    for (const row of Array.isArray(vaultItems) ? vaultItems : []) {
        if (!isOutletShareCardVaultRecord(row)) continue;
        // A refused card leaves a plate behind; the plate is ours and has its own rule.
        if (Number(row.image_width) === 1600 && Number(row.image_height) === 2000) continue;
        for (const u of [row.vaulted_image_url, row.vaulted_master_url, row.original_image_url]) {
            if (!u || isMagazineFallbackImageUrl(u) || isVanguardPlateImageUrl(u)) continue;
            const key = magazineImageAssetKey(u);
            if (key) cardKeys.add(key);
        }
    }
    return (url) => {
        const u = str(url).trim();
        if (!u) return false;
        if (isOutletShareCardUrl(u)) return true;
        const key = magazineImageAssetKey(u);
        return Boolean(key && cardKeys.has(key));
    };
}

/** Pages whose rows are story decks, so each deck must end on a full sentence. */
const DECK_KINDS = new Set(['news_rail', 'final_table_live']);

/** Pages whose rows are never dropped to fit (the contents spread). */
const NEVER_DROP_ROW_KINDS = new Set(['toc_left', 'toc_right']);

/** Pages whose numbers must trace back to the source stories. */
/** Story pages that must print the story itself, not only a headline and a photo. */
const FEATURE_STORY_KINDS = new Set(['cover_feature', 'secondary_feature']);

const SOURCED_KINDS = new Set(['news_rail', 'final_table_live', 'cover_feature', 'secondary_feature', 'capture_the_moment_left', 'capture_the_moment_right']);

const SENTENCE_END_RE = /[.!?…]["'”)\]]?$/;
const BANNED_TEXT = [
    { re: /[\u2014\u2013]/, label: 'a long dash' },
    { re: /~/, label: 'a tilde' },
    { re: /->|=>|<-/, label: 'an arrow' },
    { re: /\blorem ipsum\b/i, label: 'placeholder text' },
    { re: /\b(?:TODO|TBD|FIXME)\b/, label: 'an editor note' },
    { re: /\bundefined\b|\bNaN\b|\[object |\{\{|\}\}/, label: 'a template error' },
    { re: /\|\s*Published:|\bE-?mail Author\b|\bLink copied\b|\bPosted on:/i, label: 'web page boilerplate (a byline or share bar)' },
    { re: /\|\s*[A-Za-z.]+\s+Podcast\s+#\d+/i, label: 'a podcast episode label' },
];

const ROW_TITLE_KEYS = ['headline', 'title', 'question', 'name', 'playerName'];
const ROW_BODY_KEYS = ['summary', 'description', 'explanation'];
const TEXT_KEYS = [
    'title', 'headline', 'subheadline', 'subtitle', 'summary', 'description', 'excerpt', 'question',
    'explanation', 'label', 'badge', 'category', 'caption', 'tip', 'eventDetail', 'prizePoolLabel',
    'buyInLabel', 'prizeLabel', 'name', 'playerName', 'venueName', 'city', 'dates', 'factsLine',
    'potLabel', 'senderName', 'tableName', 'stakes', 'variant', 'replayLabel', 'value', 'detail',
];

function str(v) {
    return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
}

/** Cuts text back to the last full sentence that fits; '' when no sentence fits. */
// The same tool or video, ignoring tracking tags: ?v= picks the video, utm_ only counts the click.
export function featuredItemKey(rawUrl) {
    try {
        const u = new URL(str(rawUrl));
        for (const k of [...u.searchParams.keys()]) if (k.startsWith('utm_')) u.searchParams.delete(k);
        u.hash = '';
        return `${u.host.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`;
    } catch {
        return '';
    }
}

export function clipToSentence(text, max) {
    const clean = str(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    const window = clean.slice(0, max + 1);
    const enders = /[.!?]["'”)\]]?(?=\s|$)/g;
    let end = -1;
    let m;
    while ((m = enders.exec(window)) !== null) {
        const stop = m.index + m[0].length;
        if (stop <= max) end = stop;
    }
    return end > 0 ? clean.slice(0, end) : '';
}

/** Cuts a deck back to a full sentence or clause, or to a whole word with an ellipsis when neither fits. */
function clipDeck(text, max) {
    const sentence = clipToSentence(text, max);
    if (sentence && sentence.length >= Math.min(60, Math.floor(max / 3))) return sentence;
    const clause = clipToClause(text, max);
    if (clause && clause.length >= Math.min(40, Math.floor(max / 3))) return clause;
    const clean = str(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    const head = clean.slice(0, Math.max(0, max - 1));
    const lastSpace = head.lastIndexOf(' ');
    const words = (lastSpace > 0 ? head.slice(0, lastSpace) : head).replace(/[\s,;:]+$/, '');
    return words ? `${words}…` : '';
}

/**
 * Shortens a deck: the last full sentence that fits, else the last whole clause
 * (before a trailing aside or at a semicolon) closed with a full stop, so a
 * cut never changes what the sentence says; '' when neither fits.
 */
export function clipToClause(text, max) {
    const sentence = clipToSentence(text, max);
    if (sentence && sentence.length >= Math.floor(max / 2)) return sentence;
    const clean = str(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    const window = clean.slice(0, max);
    // Only a semicolon, or a comma that opens a trailing aside ("..., which
    // kicked off Wednesday"), ends a clause that still says the same thing.
    const breaks = /;(?=\s)|,(?=\s+(?:which|who|whose|where|while|with|after|before|including|featuring|according|marking|following|bringing|making|giving|as|but)\b)/gi;
    let cut = -1;
    let m;
    while ((m = breaks.exec(window)) !== null) cut = m.index;
    if (cut < Math.floor(max / 2)) return sentence;
    let head = clean.slice(0, cut).trim();
    return head ? `${head}.` : sentence;
}

/** Shortens a headline at a natural break (colon first, then a whole word), never mid-word. */
export function fitHeadline(text, max = MAGAZINE_HEADLINE_MAX) {
    const clean = str(text).replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    const colon = clean.indexOf(':');
    if (colon > 12 && colon <= max) return clean.slice(0, colon).trim();
    const head = clean.slice(0, max + 1);
    const lastSpace = head.lastIndexOf(' ');
    let words = (lastSpace > 0 ? head.slice(0, lastSpace) : head.slice(0, max)).trim();
    // Never end on a joining word or a dangling mark.
    for (let i = 0; i < 4; i += 1) {
        const next = words
            .replace(/[\s,;:&+]+$/, '')
            .replace(/\s+(?:and|or|of|the|a|an|to|in|on|at|for|with|from|by|as|vs\.?)$/i, '')
            .trim();
        if (next === words) break;
        words = next;
    }
    return words;
}

/**
 * True when a headline was rebuilt from the story's web address instead of
 * read from the story: every word capitalised, the punctuation gone ("Its
 * Unfair Shaun Deeb Names..."), and the words exactly match the link's last
 * path part. One news source stores its headlines this way.
 */
export function isLinkDerivedHeadline(headline, url) {
    const h = str(headline).trim();
    if (!h || /['\u2019:,!?$"()]/.test(h)) return false;
    if (!h.split(/\s+/).every((w) => /^[A-Z0-9]/.test(w))) return false;
    let seg = '';
    try {
        const parts = new URL(str(url)).pathname.split('/').filter(Boolean);
        seg = parts[parts.length - 1] || '';
    } catch {
        return false;
    }
    seg = seg.replace(/\.(?:html?|php|aspx?)$/i, '').replace(/-(?=[A-Za-z0-9]*[0-9A-Z])[A-Za-z0-9]{10,14}$/, '');
    const slugKey = seg.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return Boolean(slugKey) && textKey(h) === slugKey;
}

/** True when a headline was cut off mid-way ("... (Hard..."). */
export function isCutHeadline(headline) {
    return /(?:\.\.\.|\u2026)\s*$/.test(str(headline).trim());
}

/** A vault story whose headline should not lead a page while a clean one exists. */
export function hasWeakHeadline(item) {
    if (item?.source_type !== 'poker_news') return false;
    return isCutHeadline(item?.headline) || isLinkDerivedHeadline(item?.headline, item?.canonical_url || item?.source_url);
}

/** Plain-word replacements for symbols the magazine never prints. */
function cleanSymbols(text) {
    return stripMagazineDashes(
        str(text)
            .replace(/\s*(?:->|=>)\s*/g, ' to ')
            .replace(/\s*<-\s*/g, ' from ')
            .replace(/~\s*/g, 'about ')
            // "( WSOP )" from scraped copy prints as "(WSOP)".
            .replace(/\(\s+/g, '(')
            .replace(/\s+\)/g, ')')
    );
}

export function pageBudget(page) {
    if (page?.kind === 'kings_club_champions' && page?.spot?.kind === 'hand_of_month') return HAND_PAGE_BUDGET;
    return MAGAZINE_PAGE_BUDGETS[page?.kind] || { para: 960, items: 13, itemChars: 1400 };
}

function rowBodyKey(row) {
    return ROW_BODY_KEYS.find((k) => typeof row?.[k] === 'string' && row[k].trim()) || '';
}

function rowChars(row) {
    if (!row || typeof row !== 'object') return str(row).length;
    const title = ROW_TITLE_KEYS.map((k) => row[k]).find((v) => typeof v === 'string' && v.trim()) || '';
    const bodyKey = rowBodyKey(row);
    return title.length + (bodyKey ? row[bodyKey].length : 0);
}

export function pageItemChars(page) {
    return (Array.isArray(page?.items) ? page.items : []).reduce((sum, r) => sum + rowChars(r), 0);
}

export function pageParagraphChars(page) {
    return (Array.isArray(page?.paragraphs) ? page.paragraphs : []).reduce((sum, p) => sum + str(p).length, 0);
}

/** Last ISO date printed in a radar row ("2026-12-09 to 2026-12-21" -> "2026-12-21"). */
export function radarRowEndDate(row) {
    const found = str(row?.dates).match(/\d{4}-\d{2}-\d{2}/g);
    return found && found.length ? found[found.length - 1] : '';
}

function asOfDate(now) {
    const d = now instanceof Date ? now : new Date(now || Date.now());
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function walkStrings(value, visit, path = '') {
    if (typeof value === 'string') {
        visit(value, path);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((v, i) => walkStrings(v, visit, `${path}[${i}]`));
        return;
    }
    if (value && typeof value === 'object') {
        for (const k of TEXT_KEYS) {
            if (k in value) walkStrings(value[k], visit, path ? `${path}.${k}` : k);
        }
        if (Array.isArray(value.options)) {
            value.options.forEach((o, i) => walkStrings(o?.label ?? o, visit, `${path}.options[${i}]`));
        }
    }
}

/**
 * Cleans symbols in every printed string the audit reads (walkStrings), so a
 * quiz option or a stat line is repaired exactly where the check looks.
 */
function cleanSymbolsDeep(value) {
    if (typeof value === 'string') return cleanSymbols(value);
    if (Array.isArray(value)) return value.map((v) => cleanSymbolsDeep(v));
    if (!value || typeof value !== 'object') return value;
    const copy = { ...value };
    for (const k of TEXT_KEYS) if (k in copy) copy[k] = cleanSymbolsDeep(copy[k]);
    if (Array.isArray(copy.options)) {
        copy.options = copy.options.map((o) =>
            o && typeof o === 'object' ? { ...o, label: cleanSymbolsDeep(o.label) } : cleanSymbolsDeep(o)
        );
    }
    return copy;
}

/** Every printed string on a page with where it sits, URLs and ids left out. */
export function collectPrintedText(page) {
    const out = [];
    const push = (text, where) => {
        if (typeof text === 'string' && text.trim()) out.push({ text, where });
    };
    for (const k of ['headline', 'subheadline', 'kicker', 'pullQuote', 'imageCaption', 'ctaLabel', 'qrLabel']) push(page?.[k], k);
    (page?.paragraphs || []).forEach((p, i) => push(p, `paragraph ${i + 1}`));
    (page?.items || []).forEach((r, i) => walkStrings(r, (t, w) => push(t, `row ${i + 1}${w ? ` ${w}` : ''}`)));
    (page?.stats || []).forEach((s, i) => walkStrings(s, (t, w) => push(t, `stat ${i + 1}${w ? ` ${w}` : ''}`)));
    (page?.standings || []).forEach((s, i) => walkStrings(s, (t, w) => push(t, `standing ${i + 1}${w ? ` ${w}` : ''}`)));
    if (page?.spot && typeof page.spot === 'object') walkStrings(page.spot, (t, w) => push(t, `spot ${w}`));
    return out;
}

function fitParagraphs(paragraphs, budget) {
    let list = (Array.isArray(paragraphs) ? paragraphs : [])
        .map((p) => cleanSymbols(p))
        .map((p) => (SENTENCE_END_RE.test(p) ? p : clipToSentence(p, Math.max(0, p.length - 1))))
        .filter(Boolean);
    if (budget <= 0) return [];
    const total = () => list.reduce((s, p) => s + p.length, 0);
    while (list.length > 1 && total() > budget) list = list.slice(0, -1);
    if (list.length === 1 && list[0].length > budget) {
        const clipped = clipToSentence(list[0], budget);
        list = clipped ? [clipped] : [];
    }
    return list;
}

function fitRows(items, budget, kind) {
    let rows = (Array.isArray(items) ? items : []).map((r) => {
        if (!r || typeof r !== 'object') return r;
        const copy = cleanSymbolsDeep(r);
        if (DECK_KINDS.has(kind)) {
            const bodyKey = rowBodyKey(copy);
            if (bodyKey && !SENTENCE_END_RE.test(copy[bodyKey])) {
                copy[bodyKey] = clipDeck(copy[bodyKey], Math.max(0, copy[bodyKey].length - 1)) || copy[bodyKey];
            }
        }
        if (budget.options && Array.isArray(copy.options) && copy.options.length > budget.options) {
            copy.options = copy.options.slice(0, budget.options);
        }
        return copy;
    });
    if (rows.length > budget.items) rows = rows.slice(0, budget.items);
    const total = () => rows.reduce((s, r) => s + rowChars(r), 0);
    let guard = 0;
    while (total() > budget.itemChars && guard < 40) {
        guard += 1;
        let longest = -1;
        let longestLen = 0;
        rows.forEach((r, i) => {
            const k = rowBodyKey(r);
            if (k && r[k].length > longestLen) {
                longest = i;
                longestLen = r[k].length;
            }
        });
        const over = total() - budget.itemChars;
        if (longest >= 0 && longestLen > 40) {
            const k = rowBodyKey(rows[longest]);
            const target = Math.max(40, longestLen - over);
            const next = clipDeck(rows[longest][k], target);
            if (next && next.length < longestLen) {
                rows[longest] = { ...rows[longest], [k]: next };
                continue;
            }
        }
        // A contents page never loses an entry to make room: the gate blocks
        // it instead, so the editor shortens the labels.
        if (rows.length > 1 && !NEVER_DROP_ROW_KINDS.has(kind)) rows = rows.slice(0, -1);
        else break;
    }
    return rows;
}

function textKey(value) {
    return str(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Fixes what can be fixed without inventing anything. Returns a new manifest
 * and the list of repairs made (shown to the editor).
 */
export function repairMagazineManifest(manifest, { now = new Date() } = {}) {
    const out = clone(manifest || {});
    const repairs = [];
    const today = asOfDate(now);
    const note = (pageNumber, what) => repairs.push({ pageNumber, what });
    const pages = Array.isArray(out.pages) ? out.pages : [];
    const seenPictures = new Map();
    const seenParagraphs = new Set();

    for (const page of pages) {
        const pn = Number(page.pageNumber) || 0;
        const budget = pageBudget(page);

        const headline = cleanSymbols(page.headline);
        const fitted = fitHeadline(headline, MAGAZINE_HEADLINE_MAX);
        if (fitted !== str(page.headline)) {
            if (fitted.length < headline.length) note(pn, 'headline shortened to fit');
            page.headline = fitted;
        }
        const sub = cleanSymbols(page.subheadline);
        if (sub.length > MAGAZINE_SUBHEADLINE_MAX) {
            // A deck is cut at a full sentence or clause, or left out: a deck
            // cut at a random word can say something the story does not.
            page.subheadline = clipToClause(sub, MAGAZINE_SUBHEADLINE_MAX);
            note(pn, page.subheadline ? 'deck shortened to fit' : 'deck left out (it would not shorten cleanly)');
        } else {
            page.subheadline = sub;
        }
        for (const k of ['kicker', 'pullQuote', 'imageCaption', 'ctaLabel', 'qrLabel']) {
            if (typeof page[k] === 'string') page[k] = cleanSymbols(page[k]);
        }
        for (const k of ['stats', 'standings']) {
            if (Array.isArray(page[k])) page[k] = cleanSymbolsDeep(page[k]);
        }
        if (page.spot && typeof page.spot === 'object') page.spot = cleanSymbolsDeep(page.spot);

        if (page.kind === 'live_series_radar' && Array.isArray(page.items)) {
            const before = page.items.length;
            page.items = page.items.filter((r) => {
                const end = radarRowEndDate(r);
                return !end || end >= today;
            });
            if (page.items.length < before) note(pn, `${before - page.items.length} live event(s) that already ended removed`);
        }

        const paraBefore = pageParagraphChars(page);
        const unique = [];
        for (const p of Array.isArray(page.paragraphs) ? page.paragraphs : []) {
            const key = textKey(p);
            if (key.length > 40 && seenParagraphs.has(key)) {
                note(pn, 'paragraph repeated from an earlier page removed');
                continue;
            }
            if (key.length > 40) seenParagraphs.add(key);
            unique.push(p);
        }
        page.paragraphs = fitParagraphs(unique, budget.para);
        if (pageParagraphChars(page) < paraBefore && pageParagraphChars(page) > 0 && budget.para > 0) {
            if (paraBefore > budget.para) note(pn, 'copy cut back at a full sentence to fit the page');
        }

        const rowsBefore = Array.isArray(page.items) ? page.items.length : 0;
        const charsBefore = pageItemChars(page);
        page.items = fitRows(page.items, budget, page.kind);
        if (page.items.length < rowsBefore) note(pn, `${rowsBefore - page.items.length} row(s) left out to fit the page`);
        else if (pageItemChars(page) < charsBefore && charsBefore > budget.itemChars) note(pn, 'row copy cut back at a full sentence');
        if (Array.isArray(page.standings) && page.kind === 'kings_club_champions' && page.standings.length > page.items.length) {
            page.standings = page.standings.slice(0, page.items.length);
        }

        if (page.imageRole !== 'none' && page.imageUrl && !isMagazineFallbackImageUrl(page.imageUrl)) {
            const key = magazineImageAssetKey(page.imageUrl);
            if (key && seenPictures.has(key)) {
                page.imageRole = 'none';
                note(pn, `picture already printed on page ${seenPictures.get(key)}, left out here`);
            } else if (key) {
                seenPictures.set(key, pn);
            }
        }
        for (const row of Array.isArray(page.items) ? page.items : []) {
            if (!row || typeof row !== 'object' || !row.imageUrl || isMagazineFallbackImageUrl(row.imageUrl)) continue;
            const key = magazineImageAssetKey(row.imageUrl);
            if (key && seenPictures.has(key)) {
                row.imageUrl = '';
                row.masterImageUrl = '';
                note(pn, `row picture already printed on page ${seenPictures.get(key)}, left out here`);
            } else if (key) {
                seenPictures.set(key, pn);
            }
        }
    }

    // A pull quote is a sentence lifted from its own spread. One that stops
    // mid-sentence, or cites a figure the spread never prints, is left out:
    // the reader would quote it, and it would be wrong.
    const byNumber = new Map(pages.map((p) => [Number(p?.pageNumber) || 0, p]));
    for (const page of pages) {
        const pn = Number(page.pageNumber) || 0;
        const quote = str(page.pullQuote).trim();
        if (!quote) continue;
        const spreadText = `${pageNumberCorpus(page)} ${pageNumberCorpus(byNumber.get(facingPageNumber(pn)))}`;
        if (!SENTENCE_END_RE.test(quote)) {
            page.pullQuote = '';
            note(pn, 'pull quote left out (not a complete sentence)');
        } else if (significantNumbers(quote).some((n) => !spreadText.includes(n))) {
            page.pullQuote = '';
            note(pn, 'pull quote left out (it cites a figure the spread does not print)');
        }
    }
    return { manifest: out, repairs };
}

function pagePicFor(page) {
    return page?.imageRole !== 'none' && page?.imageUrl && !isMagazineFallbackImageUrl(page.imageUrl) ? page.imageUrl : '';
}

function isFirstPartyImage(rawUrl) {
    const u = str(rawUrl).trim();
    if (!u) return true;
    if (u.startsWith('/') || u.startsWith('data:image/svg+xml')) return true;
    try {
        const parsed = new URL(u);
        const host = parsed.hostname.toLowerCase();
        if (host === 'smarter.poker' || host.endsWith('.smarter.poker')) return true;
        return host.endsWith('.supabase.co') && parsed.pathname.includes('/storage/v1/object/public/magazine-assets/');
    } catch {
        return false;
    }
}

function isFirstPartyLink(rawUrl) {
    const u = str(rawUrl).trim();
    if (!u) return false;
    if (u.startsWith('/')) return true;
    try {
        const host = new URL(u).hostname.toLowerCase();
        return host === 'smarter.poker' || host.endsWith('.smarter.poker');
    } catch {
        return false;
    }
}

function qrTarget(rawUrl) {
    try {
        const parsed = new URL(str(rawUrl), MAGAZINE_SITE_URL);
        for (const key of [...parsed.searchParams.keys()]) if (/^utm_/i.test(key)) parsed.searchParams.delete(key);
        return `${parsed.hostname}${parsed.pathname.replace(/\/+$/, '') || '/'}${parsed.search}`.toLowerCase();
    } catch {
        return str(rawUrl).toLowerCase();
    }
}

function readMeta(item) {
    const m = item?.metadata_json || item?.metadata || item?.payload_json || item?.meta;
    return m && typeof m === 'object' ? m : {};
}

/** Numbers worth checking: three or more digits, or with a thousands comma or a decimal. */
function significantNumbers(text) {
    const found = str(text).match(/\d[\d,]*(?:\.\d+)?/g) || [];
    return found
        .map((n) => n.replace(/,/g, '').replace(/\.0+$/, ''))
        .filter((n) => n.replace(/\D/g, '').length >= 3 && !/^(19|20)\d\d$/.test(n));
}

/** Editorial benchmark limits (2026-12 magazine benchmark, rules 1, 5 and 15). */
export const MAGAZINE_COVER_LEAD_MAX_WORDS = 10;
export const MAGAZINE_COVER_LINES_MIN = 3;
export const MAGAZINE_COVER_LINES_MAX = 5;
export const MAGAZINE_TOC_DEK_MIN_WORDS = 8;
export const MAGAZINE_TOC_DEK_MAX_WORDS = 20;
export const MAGAZINE_PULL_QUOTE_MAX = 110;

function wordCount(text) {
    return str(text).trim().split(/\s+/).filter(Boolean).length;
}

/** The cover lead is the part of the cover headline before its colon; the rest prints as the strap. */
export function coverLeadWords(coverHeadline) {
    return wordCount(str(coverHeadline).split(':')[0]);
}

/** A caption set in Title Case reads as a headline; captions are sentences. */
export function isTitleCaseCaption(text) {
    const words = str(text).trim().split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
    if (words.length < 6) return false;
    const small = words.slice(1).filter((w) => /^(?:a|an|and|as|at|by|for|from|in|into|of|on|or|the|to|with|after|before|over)$/i.test(w));
    if (small.length === 0) return false;
    return small.every((w) => /^[A-Z]/.test(w));
}

/** Story paragraphs should name their subject, not open on a pronoun left over from a cut. */
const PRONOUN_OPEN_RE = /^(?:He|She|They|It|His|Her|Their|Its|This|That|These|Those)\b/;
export function opensOnPronoun(paragraph) {
    return PRONOUN_OPEN_RE.test(str(paragraph).trim());
}

/** Text printed on a page, flattened for number checks. */
function pageNumberCorpus(page) {
    return collectPrintedText(page || {})
        .filter((t) => t.where !== 'pullQuote')
        .map((t) => t.text)
        .join(' ')
        .replace(/,/g, '');
}

/** The page printed opposite this one (even pages left, odd right; the cover stands alone). */
export function facingPageNumber(pageNumber) {
    const n = Number(pageNumber) || 0;
    if (n <= 1) return 0;
    return n % 2 === 0 ? n + 1 : n - 1;
}


/** Every line of text a page prints, for the copied-words check. Pure. */
export function pagePrintedText(page) {
    if (!page || typeof page !== 'object') return '';
    const parts = [page.headline, page.subheadline, page.deck, page.kicker, page.pullQuote, page.imageCaption];
    for (const para of Array.isArray(page.paragraphs) ? page.paragraphs : []) parts.push(para);
    for (const it of Array.isArray(page.items) ? page.items : []) {
        if (!it || typeof it !== 'object') continue;
        parts.push(it.headline, it.title, it.summary, it.deck, it.subheadline, it.body, it.caption);
        for (const para of Array.isArray(it.paragraphs) ? it.paragraphs : []) parts.push(para);
    }
    return parts.filter((x) => typeof x === 'string' && x.trim()).join('\n');
}
/**
 * Reports what is still wrong with an issue. `blocking` stops publishing;
 * `warnings` go to the editor for the final check.
 */
export function auditMagazineManifest(manifest, { vaultItems = [], now = new Date() } = {}) {
    const blocking = [];
    const warnings = [];
    const block = (pageNumber, code, message) => blocking.push({ pageNumber, code, message });
    const warn = (pageNumber, code, message) => warnings.push({ pageNumber, code, message });
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    const today = asOfDate(now);
    const vault = (Array.isArray(vaultItems) ? vaultItems : []).filter((v) => v && v.is_excluded !== true);

    // Signature: 48 pages, a multiple of four, numbered in order.
    if (pages.length !== MAGAZINE_ISSUE_PAGE_COUNT) block(0, 'page_count', `The issue has ${pages.length} pages, not ${MAGAZINE_ISSUE_PAGE_COUNT}.`);
    if (pages.length % 4 !== 0) block(0, 'signature', 'The page count is not a multiple of four, so it cannot be stapled.');
    pages.forEach((p, i) => {
        if (Number(p?.pageNumber) !== i + 1) block(i + 1, 'page_order', `Page ${i + 1} is numbered ${p?.pageNumber}.`);
    });
    const kinds = new Set(pages.map((p) => p?.kind));
    for (const k of MAGAZINE_PAGE_KINDS) if (!kinds.has(k)) block(0, 'missing_section', `The ${k.replace(/_/g, ' ')} section is missing.`);
    // House sections (pass 6): the Feature Spotlight with a screenshot and steps,
    // the Hand Of The Month labeled hypothetical with a valid answer key, and
    // New On Smarter.Poker with enough shipped features traced to merged PRs.
    for (const problem of auditHouseSections(pages)) block(problem.pageNumber, problem.code, problem.message);
    // Sponsor pages (2026-12-22): only the three pages for sale, labelled as an
    // advertisement, naming the sponsor, linked through our tracked https
    // redirect; a failed sponsor read blocks the issue.
    for (const problem of auditSponsorPages(manifest)) block(problem.pageNumber, problem.code, problem.message);

    // Someone else's writing (2026-12-22): no page carries a run of
    // COPIED_RUN_WORDS or more words copied from an outlet's story, its
    // headline, summary or article text. The compiler prints our own retelling
    // (ownWords); this catches any path that printed theirs.
    const outletRuns = new Set();
    for (const v of vault) {
        if (!isThirdPartyText(v)) continue;
        for (const run of wordRuns(`${str(v.headline)}\n${str(v.deck || v.summary)}\n${str(v.body_text)}`)) outletRuns.add(run);
    }
    if (outletRuns.size) {
        pages.forEach((p, i) => {
            const copied = copiedRunFrom(outletRuns, pagePrintedText(p));
            if (copied) block(i + 1, 'copied_text', `Page ${i + 1} prints an outlet's own words ("${copied}"). Print our retelling instead.`);
        });
    }

    // Cover.
    for (const problem of auditCommissionedCover(manifest)) block(1, problem.code, problem.message);
    if (isMagazineFallbackImageUrl(manifest?.coverImageUrl)) block(1, 'cover_art', 'The cover has no real picture.');
    if (!isFirstPartyImage(manifest?.coverImageUrl)) block(1, 'cover_hotlink', 'The cover picture is loaded from another site.');

    // Generated editorial plates: never on the cover or Capture The Moment, a warning anywhere else.
    const isPlatePicture = buildPlatePictureTest(vaultItems);
    // Another outlet's advertisement (its share card) never prints, on the cover or inside.
    const isOutletCard = buildOutletShareCardTest(vaultItems);
    if (isOutletCard(manifest?.coverImageUrl)) block(1, 'outlet_card', "The cover picture is another outlet's share card, with that outlet's name and logo on it.");
    const frontPage = pages.find((p) => p?.kind === 'front_cover');
    const coverPrintedOnPage =
        frontPage?.imageRole !== 'none' &&
        Boolean(frontPage?.imageUrl) &&
        magazineImageAssetKey(frontPage.imageUrl) === magazineImageAssetKey(manifest?.coverImageUrl);
    if (!coverPrintedOnPage && !isMagazineFallbackImageUrl(manifest?.coverImageUrl) && isPlatePicture(manifest?.coverImageUrl)) {
        block(1, 'plate_art', 'The cover picture is a generated placeholder plate, not a real photo.');
    }

    // Cover lines (benchmark rule 1): a short lead and three to five secondary lines.
    if (manifest?.coverHeadline && coverLeadWords(manifest.coverHeadline) > MAGAZINE_COVER_LEAD_MAX_WORDS) {
        warn(1, 'cover_lead_long', `The cover lead runs ${coverLeadWords(manifest.coverHeadline)} words (most ${MAGAZINE_COVER_LEAD_MAX_WORDS}); put the rest after a colon as the strap.`);
    }
    if (Array.isArray(manifest?.coverLines)) {
        const n = manifest.coverLines.filter((l) => str(l).trim()).length;
        if (n < MAGAZINE_COVER_LINES_MIN || n > MAGAZINE_COVER_LINES_MAX) {
            warn(1, 'cover_lines_count', `The cover sells ${n} stories (aim for ${MAGAZINE_COVER_LINES_MIN} to ${MAGAZINE_COVER_LINES_MAX}).`);
        }
    }

    // Contents (benchmark rule 5): every entry has a page and a dek of 8 to 20 words.
    (Array.isArray(manifest?.toc) ? manifest.toc : []).forEach((entry, i) => {
        const title = str(entry?.headline || entry?.title).trim() || `entry ${i + 1}`;
        const pageNo = Number(entry?.pageNumber);
        if (!Number.isInteger(pageNo) || pageNo < 1 || (pages.length && pageNo > pages.length)) {
            block(4, 'toc_page_missing', `Contents entry "${title}" has no page number on the issue.`);
        }
        const dek = str(entry?.subtitle || entry?.subheadline).trim();
        const words = wordCount(dek);
        if (!dek) warn(4, 'toc_dek_missing', `Contents entry "${title}" has no dek.`);
        else if (words < MAGAZINE_TOC_DEK_MIN_WORDS || words > MAGAZINE_TOC_DEK_MAX_WORDS) {
            warn(4, 'toc_dek_length', `Contents entry "${title}" dek is ${words} words (aim for ${MAGAZINE_TOC_DEK_MIN_WORDS} to ${MAGAZINE_TOC_DEK_MAX_WORDS}).`);
        }
    });
    const pageByNumber = new Map(pages.map((p) => [Number(p?.pageNumber) || 0, p]));

    const seenHeadlines = new Map();
    const seenPictures = new Map();
    const seenQr = new Map();
    const vaultCorpus = vault
        .map((v) => `${str(v.headline)} ${str(v.deck || v.summary)} ${str(v.body_text)} ${JSON.stringify(readMeta(v))}`)
        .join(' ')
        .replace(/,/g, '');

    const realKingsPrizes = new Set(
        vault
            .filter((v) => v.section === 'tournament_result' && v.source_type !== HAND_OF_MONTH_SOURCE_TYPE)
            .map((v) => {
                const m = readMeta(v);
                return Math.round(Number(m.prizePoolChips ?? m.prizeChips ?? m.prize_pool ?? 0));
            })
            .filter((n) => n > 0)
    );

    // Headlines rebuilt from a web address (apostrophes and colons lost).
    const linkDerivedKeys = new Set(
        vault
            .filter((v) => v.source_type === 'poker_news' && isLinkDerivedHeadline(v.headline, v.canonical_url || v.source_url))
            .map((v) => textKey(v.headline))
            .filter((k) => k.length > 12)
    );

    for (const page of pages) {
        const pn = Number(page?.pageNumber) || 0;
        const budget = pageBudget(page);
        const headline = str(page?.headline).trim();

        const printedTitles = [
            { text: headline.replace(/\s*\(Continued\)\s*$/i, ''), where: 'headline' },
            ...(Array.isArray(page?.items) ? page.items : []).map((r, i) => ({
                text: str(ROW_TITLE_KEYS.map((k) => r?.[k]).find((v) => typeof v === 'string' && v.trim())),
                where: `row ${i + 1}`,
            })),
        ];
        for (const { text, where } of printedTitles) {
            if (!text) continue;
            if (isCutHeadline(text)) block(pn, 'cut_headline', `Page ${pn} ${where} headline is cut off: "${text}".`);
            if (linkDerivedKeys.has(textKey(text))) {
                block(pn, 'headline_from_link', `Page ${pn} ${where} headline was rebuilt from a web address and lost its punctuation: "${text}".`);
            }
        }

        if (!headline) block(pn, 'headline_missing', `Page ${pn} has no headline.`);
        if (headline.length > MAGAZINE_HEADLINE_MAX) block(pn, 'headline_long', `Page ${pn} headline is ${headline.length} characters (most ${MAGAZINE_HEADLINE_MAX}).`);
        if (str(page?.subheadline).length > MAGAZINE_SUBHEADLINE_MAX) block(pn, 'deck_long', `Page ${pn} deck is too long to fit.`);
        if (headline) {
            // A headline may run on across consecutive pages of one story (the
            // continued pages of a feature), and the cover line may name the
            // cover story it sells. Any other repeat is a layout fault.
            const key = textKey(headline);
            const prev = seenHeadlines.get(key);
            if (prev) {
                const continues = prev.lastPage === pn - 1 && prev.kind === page?.kind;
                const coverLine = prev.kind === 'front_cover' && page?.kind === 'cover_feature';
                if (!continues && !coverLine) {
                    block(pn, 'headline_repeat', `Page ${pn} repeats the headline from page ${prev.firstPage}.`);
                }
                seenHeadlines.set(key, { ...prev, lastPage: pn, kind: page?.kind });
            } else {
                seenHeadlines.set(key, { firstPage: pn, lastPage: pn, kind: page?.kind });
            }
        }

        // Text rules.
        for (const { text, where } of collectPrintedText(page)) {
            for (const rule of BANNED_TEXT) {
                if (rule.re.test(text)) block(pn, 'banned_text', `Page ${pn} ${where} prints ${rule.label}.`);
            }
            if (page.kind === 'kings_club_champions' && /\$/.test(text)) {
                block(pn, 'kings_dollar', `Page ${pn} ${where} shows a dollar sign; Kings Club prizes are Chips only.`);
            }
        }
        (page?.paragraphs || []).forEach((p, i) => {
            if (!SENTENCE_END_RE.test(str(p).trim())) block(pn, 'cut_sentence', `Page ${pn} paragraph ${i + 1} stops mid-sentence.`);
        });
        if (DECK_KINDS.has(page?.kind)) {
            (page?.items || []).forEach((r, i) => {
                const k = rowBodyKey(r);
                if (k && !SENTENCE_END_RE.test(r[k].trim())) block(pn, 'cut_sentence', `Page ${pn} row ${i + 1} stops mid-sentence.`);
            });
        }

        // Editorial voice (benchmark rule 15 and the copy desk).
        const pullQuote = str(page?.pullQuote).trim();
        if (pullQuote) {
            if (!SENTENCE_END_RE.test(pullQuote)) block(pn, 'pull_quote_cut', `Page ${pn} pull quote is not a complete sentence.`);
            if (pullQuote.length > MAGAZINE_PULL_QUOTE_MAX) warn(pn, 'pull_quote_long', `Page ${pn} pull quote is ${pullQuote.length} characters (most ${MAGAZINE_PULL_QUOTE_MAX}).`);
            const spreadText = `${pageNumberCorpus(page)} ${pageNumberCorpus(pageByNumber.get(facingPageNumber(pn)))}`;
            const strays = significantNumbers(pullQuote).filter((n) => !spreadText.includes(n));
            if (strays.length) {
                block(pn, 'pull_quote_unsourced', `Page ${pn} pull quote cites ${strays.slice(0, 3).join(', ')}, which the spread never prints.`);
            }
        }
        const caption = str(page?.imageCaption).trim();
        if (caption && pagePicFor(page) && isTitleCaseCaption(caption)) {
            warn(pn, 'caption_title_case', `Page ${pn} caption is set like a headline; write it as a sentence.`);
        }
        if (SOURCED_KINDS.has(page?.kind) && opensOnPronoun(page?.paragraphs?.[0])) {
            warn(pn, 'pronoun_open', `Page ${pn} opens on a pronoun; name who the story is about.`);
        }

        // A story page with no story (Dec 26: page 12 printed a headline and a photo only).
        if (FEATURE_STORY_KINDS.has(page?.kind) && pageParagraphChars(page) === 0 && !(Array.isArray(page?.items) && page.items.length)) {
            block(pn, 'empty_story_page', `Page ${pn} is a story page with no story text.`);
        }

        // Fit.
        if (pageParagraphChars(page) > budget.para) block(pn, 'over_budget', `Page ${pn} copy runs past the page (${pageParagraphChars(page)} of ${budget.para} characters).`);
        const rows = Array.isArray(page?.items) ? page.items : [];
        if (rows.length > budget.items) block(pn, 'too_many_rows', `Page ${pn} has ${rows.length} rows (most ${budget.items}).`);
        if (pageItemChars(page) > budget.itemChars) block(pn, 'over_budget', `Page ${pn} rows run past the page (${pageItemChars(page)} of ${budget.itemChars} characters).`);
        if (budget.options) {
            rows.forEach((r, i) => {
                if (Array.isArray(r?.options) && r.options.length > budget.options) block(pn, 'too_many_options', `Page ${pn} question ${i + 1} has ${r.options.length} answers.`);
            });
        }

        // Pictures.
        const pagePic = page?.imageRole !== 'none' && page?.imageUrl && !isMagazineFallbackImageUrl(page.imageUrl) ? page.imageUrl : '';
        if (ART_REQUIRED_KINDS.has(page?.kind) && !pagePic) block(pn, 'art_missing', `Page ${pn} needs a real picture.`);
        const rowPics = rows.map((r) => (r && r.imageUrl && !isMagazineFallbackImageUrl(r.imageUrl) ? r.imageUrl : ''));
        const pagePicIsPlate =
            Boolean(pagePic) &&
            (isPlatePicture(pagePic) ||
                (page?.masterImageUrl && !isMagazineFallbackImageUrl(page.masterImageUrl) && isPlatePicture(page.masterImageUrl)));
        if (pagePicIsPlate && PLATE_FORBIDDEN_KINDS.has(page?.kind)) {
            block(pn, 'plate_art', `Page ${pn} prints a generated placeholder plate instead of a real photo.`);
        } else if (pagePicIsPlate) {
            warn(pn, 'plate_art', `Page ${pn} picture is a generated placeholder plate; use a real photo if one exists.`);
        }
        rowPics.forEach((url, i) => {
            if (url && isPlatePicture(url)) {
                if (PLATE_FORBIDDEN_KINDS.has(page?.kind)) block(pn, 'plate_art', `Page ${pn} row ${i + 1} prints a generated placeholder plate.`);
                else warn(pn, 'plate_art', `Page ${pn} row ${i + 1} picture is a generated placeholder plate.`);
            }
        });
        const pics = [pagePic, ...rowPics].filter(Boolean);
        for (const url of pics) {
            if (isOutletCard(url)) block(pn, 'outlet_card', `Page ${pn} prints another outlet's share card, with that outlet's name and logo on it.`);
            if (!isFirstPartyImage(url)) block(pn, 'hotlink', `Page ${pn} loads a picture from another site.`);
            const key = magazineImageAssetKey(url);
            if (key && seenPictures.has(key) && seenPictures.get(key) !== pn) {
                block(pn, 'picture_repeat', `Page ${pn} repeats the picture from page ${seenPictures.get(key)}.`);
            }
            if (key && !seenPictures.has(key)) seenPictures.set(key, pn);
        }

        // QR codes go somewhere real on Smarter.Poker, once each.
        if (page?.showQr) {
            if (!isFirstPartyLink(page.qrUrl)) block(pn, 'qr_offsite', `Page ${pn} QR code goes off Smarter.Poker.`);
            const t = qrTarget(page.qrUrl);
            if (seenQr.has(t)) block(pn, 'qr_repeat', `Page ${pn} QR code repeats page ${seenQr.get(t)}.`);
            else seenQr.set(t, pn);
        }

        // Sections that must have real rows.
        if ((page?.kind === 'news_rail' || page?.kind === 'final_table_live') && rows.length === 0) {
            block(pn, 'empty_page', `Page ${pn} has no stories.`);
        }
        if (page?.kind === 'poy_standings' && rows.length === 0 && (!Array.isArray(page?.standings) || page.standings.length === 0)) {
            block(pn, 'empty_page', `Page ${pn} standings page has no rows.`);
        }
        if (page?.kind === 'live_series_radar') {
            rows.forEach((r, i) => {
                const end = radarRowEndDate(r);
                if (end && end < today) block(pn, 'event_past', `Page ${pn} row ${i + 1} (${str(r?.headline)}) ended ${end}.`);
            });
        }

        // Kings Club numbers come straight from completed events.
        if (page?.kind === 'kings_club_champions') {
            rows.forEach((r, i) => {
                const chips = Math.round(Number(r?.prizePoolChips ?? r?.prizeChips ?? 0));
                if (vault.length && chips > 0 && !realKingsPrizes.has(chips)) {
                    block(pn, 'kings_unsourced', `Page ${pn} row ${i + 1} prize pool does not match a completed Kings Club event.`);
                }
            });
            const spot = page?.spot;
            if (spot?.kind === 'hand_of_month') {
                const source = vault.find((v) => v.source_type === HAND_OF_MONTH_SOURCE_TYPE && String(v.source_id) === String(spot.token));
                const m = source ? readMeta(source) : null;
                if (!source) block(pn, 'hand_unsourced', `Page ${pn} Hand Of The Month is not in this month's shared hands.`);
                else {
                    if (Math.round(Number(m.potChips) * 10) !== Math.round(Number(spot.potChips) * 10)) block(pn, 'hand_mismatch', `Page ${pn} Hand Of The Month pot does not match the shared hand.`);
                    if (JSON.stringify(m.board || []) !== JSON.stringify(spot.board || [])) block(pn, 'hand_mismatch', `Page ${pn} Hand Of The Month board does not match the shared hand.`);
                }
                if (!/^\/h\/[A-Za-z0-9]{8}$/.test(str(spot.replayPath))) block(pn, 'hand_link', `Page ${pn} Hand Of The Month has no replay link.`);
            }
        }

        // Numbers in stories trace to the source (a warning: the editor checks it).
        if (SOURCED_KINDS.has(page?.kind) && vaultCorpus) {
            const texts = [...(page?.paragraphs || []), ...rows.map((r) => `${str(r?.headline)} ${str(r?.summary)}`)];
            const missing = new Set();
            for (const t of texts) for (const n of significantNumbers(t)) if (!vaultCorpus.includes(n)) missing.add(n);
            if (missing.size) warn(pn, 'number_unsourced', `Page ${pn}: check ${[...missing].slice(0, 4).join(', ')} against the source story.`);
        }
        if (page?.kind === 'kings_club_champions' && page.pageNumber === 24 && rows.length === 0 && !page?.spot) {
            block(pn, 'kings_empty', 'Kings Club has no completed events this month.');
        }
    }

    // A page that promises a count in its headline ("Three Ways To Train")
    // carries at least that many items, or the reader is short-changed.
    pages.forEach((p, i) => {
        const promised = magazinePromisedItemCount(p);
        const listed = (Array.isArray(p?.items) ? p.items : []).filter((it) => it && (it.headline || it.title)).length;
        if (promised && listed < promised) {
            block(i + 1, 'promise_short', `Page ${i + 1} promises ${promised} in its headline but lists ${listed}.`);
        }
    });

    // A tool or video is featured once per issue; the same card on two pages
    // reads as filler (2026-11 listed the Mystery Bounty Tracker on 19 and 37).
    const featuredAt = new Map();
    pages.forEach((p, i) => {
        if (p?.kind !== 'platform_feature' && p?.kind !== 'video_tool_spotlight') return;
        for (const it of Array.isArray(p?.items) ? p.items : []) {
            const key = featuredItemKey(it?.url);
            if (!key) continue;
            const first = featuredAt.get(key);
            if (first && first !== i + 1) block(i + 1, 'duplicate_item', `Page ${i + 1} repeats ${str(it?.headline || it?.title)} from page ${first}.`);
            else if (!first) featuredAt.set(key, i + 1);
        }
    });

    const radarRows = pages.filter((p) => p?.kind === 'live_series_radar').reduce((s, p) => s + (p.items || []).length, 0);
    if (pages.length && radarRows === 0) block(Number(pages.find((p) => p?.kind === 'live_series_radar')?.pageNumber) || 0, 'radar_empty', 'The Live Series Radar has no upcoming events.');
    else if (pages.length && radarRows < 6) warn(38, 'radar_thin', `The Live Series Radar lists only ${radarRows} upcoming events.`);

    return {
        version: MAGAZINE_GATE_VERSION,
        passed: blocking.length === 0,
        blocking,
        warnings,
        checkedAt: new Date(now instanceof Date ? now.getTime() : Date.now()).toISOString(),
    };
}

/**
 * Repairs then audits an issue. Returns the repaired manifest with the report
 * stored at `meta.qualityGate`, so the studio and the publish step read the
 * same verdict.
 */
export function runMagazineQualityGate(manifest, { vaultItems = [], now = new Date() } = {}) {
    const { manifest: repaired, repairs } = repairMagazineManifest(manifest, { now });
    const report = { ...auditMagazineManifest(repaired, { vaultItems, now }), repairs };
    repaired.meta = { ...(repaired.meta && typeof repaired.meta === 'object' ? repaired.meta : {}), qualityGate: report };
    return { manifest: repaired, report };
}

/** True when a stored issue carries a passing gate report. */
export function hasPassingQualityGate(issueOrManifest) {
    const manifest = issueOrManifest?.manifest_json || issueOrManifest;
    return Boolean(manifest?.meta?.qualityGate?.passed === true);
}
