/**
 * Smarter.Poker Monthly Magazine 48-Page Card-Player-Clone Issue Compiler
 *
 * Compiles banked rows from `public.magazine_vault_items` into an authoritative
 * 48-page (`pageCount % 4 === 0` saddle-stitch signature) `manifest_json`
 * conforming 100% to `normalizeIssueManifest` in `magazineSchema.mjs`.
 *
 * Guarantees:
 *   - Zero third-party external image hotlinks in `manifest_json`: every image
 *     resolves to either Supabase Storage bucket `magazine-assets` or first-party
 *     `/api/news/email-image`.
 *   - Zero `$` currency symbols on Club Arena / Kings Club (`25450`) prizes (`formatChipsOnly`).
 *   - Zero em/en dashes (`stripMagazineDashes`) and Vanguard-only palette metadata.
 *   - Zero duplicate paragraphs across pp. 12-17 and zero duplicate items/venues.
 *   - Monotonic `issue_number` assignment in `public.magazine_issues` with `23505` conflict retry.
 */
import { printableVaultItems } from './ownWords.mjs';
import { buildPromoSignupUrl } from '../promoCampaigns/promoSignupToken.mjs';
import { isCompetitorSponsoredPost, normalizeEditorialTitle } from '../newsletter/editorialCleaners.mjs';
import { appendMagazineQrUtm } from '../newsletter/utmAttribution.mjs';
import {
    buildFeatureSpotlightPages,
    buildHandOfTheMonthPages,
    buildNewOnSmarterPokerPages,
    chooseFeatureSpotlight,
    chooseSituationalHand,
    readHouseSectionSlugs,
} from './magazineHouseSections.mjs';
import { isEchoingOrEmptyBlurb } from '../newsletter/weeklyWireEngine.mjs';
import {
    PLATFORM_UPDATES_CATALOG,
    TOOL_SPOTLIGHT_CATALOG,
    TRIVIA_OF_THE_WEEK_CATALOG,
} from '../newsletter/weeklyWireCatalog.mjs';
import {
    EMAIL_IMAGE_PATH,
    buildSignedEmailImageUrl,
    buildSpotCardImageUrl,
} from '../newsletter/emailImageProxy.mjs';
import {
    magazineIssueLabel,
    MAGAZINE_FREE_TOOL_COUNT,
    MAGAZINE_WELCOME_OFFER,
    welcomeOfferParagraphs,
    MAGAZINE_MASTHEAD,
    MAGAZINE_SITE_URL,
    MAGAZINE_STORAGE_BUCKET,
    MAGAZINE_TAGLINE,
    currentIssuePeriod,
    formatChipsOnly,
    formatPeriodLabel,
    isMagazineFallbackImageUrl,
    isValidIssuePeriod,
    isVanguardPlateImageUrl,
    isOutletShareCardVaultRecord,
    isVanguardPlateVaultRecord,
    magazineImageAssetKey,
    normalizeIssueManifest,
    normalizeManifestReaderHand,
    normalizeSignaturePageCount,
    stripMagazineDashes,
    applyCommissionedCover,
} from './magazineSchema.mjs';
import { IMAGE_VAULT_FALLBACK_URL } from './imageVault.mjs';
import { RELEASE_NOTE_SOURCE_TYPE, mergeReleaseNotes, releaseNotesFromVault } from './featureWire.mjs';
import { attachPlayerStoriesToManifest } from './playerStories.mjs';
import { loadPrintablePlayerStories } from './playerStoryServer.mjs';
import { loadPickedReaderHand } from './readerHandServer.mjs';
import { readStoredReaderStats } from './readerFavorites.mjs';
import { RELEASE_NOTES } from './releaseNotesRegistry.mjs';
import { finalizeMagazineIssueManifest } from './magazineArtDirection.mjs';
import { HAND_OF_MONTH_SOURCE_TYPE, buildHandOfMonthSpot } from './handOfTheMonth.mjs';
import { hasWeakHeadline, runMagazineQualityGate } from './magazineQualityGate.mjs';
import { loadApprovedSponsorPlacements, withSponsorPlacements } from './sponsorPlacements.mjs';
import { strategySpotsForPeriod } from './strategySpotCatalog.mjs';
import { withFrozenStorySlugs } from './magazineStoryPages.mjs';
import { KEY_TAKEAWAY_PREFIX, currentStrategyWriteup } from './strategyDesk.mjs';
import { buildCleanNonEchoingDeck, stripScraperBylinePrefix } from './vaultHarvester.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NARRATIVE_COVER_SECTIONS = new Set([
    'cover_candidate',
    'feature_story',
    'news_brief',
    'photo_essay',
]);

async function getSupabaseClient(sb) {
    if (sb && typeof sb === 'object') return sb;
    const { createClient } = await import('../supabaseServerClient.js');
    return createClient();
}

function readItemMeta(item) {
    if (!item || typeof item !== 'object') return {};
    const m = item.metadata_json || item.metadata || item.payload_json || item.meta;
    return m && typeof m === 'object' ? m : {};
}

function stripDollarForChips(text) {
    return stripMagazineDashes(String(text ?? '').replace(/\$/g, ''));
}

function normalizeDedupeKey(value) {
    return stripMagazineDashes(String(value ?? ''))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function normalizeVenueDedupeKey(venue) {
    const rawName = String(venue?.headline || venue?.name || '')
        .replace(/\b(?:poker\s+room|card\s+room|card\s+club|resort\s*&\s*casino|hotel\s+casino\s*&\s*spa|casino)\b/gi, ' ');
    const core = normalizeDedupeKey(rawName) || normalizeDedupeKey(venue?.headline || venue?.name || '');
    const state = normalizeDedupeKey(venue?.state || '');
    return state ? `${core}::${state}` : core;
}

function dedupeByKey(list, getKey) {
    const seen = new Set();
    const out = [];
    for (const item of list || []) {
        if (!item) continue;
        const key = String(getKey(item) || '').trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
    }
    return out;
}

/** Vault sections whose pictures are cards, thumbnails or brand art, never story photographs. */
const NON_STORY_PHOTO_SECTIONS = new Set([
    'video_highlight',
    'strategy_spot',
    'trivia_quiz',
    'platform_highlight',
    'poy_snapshot',
    'tournament_result',
    'featured_venue',
    'series_calendar',
]);

/**
 * True when a vault row carries a real photograph: a vaulted picture that is
 * neither the generic fallback nor a generated editorial plate (by row flag,
 * plate size or `plate-` file name).
 */
export function hasRealVaultPhoto(item) {
    if (!item || typeof item !== 'object') return false;
    const web = String(item.vaulted_image_url || '').trim();
    if (!web || isMagazineFallbackImageUrl(web)) return false;
    if (isVanguardPlateVaultRecord(item)) return false;
    return !isVanguardPlateImageUrl(web) && !isVanguardPlateImageUrl(item.vaulted_master_url);
}

/** The source picture a row may fall back to when the vault holds none: never another outlet's share card. */
function printableSourceImageUrl(item) {
    return isOutletShareCardVaultRecord(item) ? '' : item?.original_image_url;
}

/** Stable reorder: rows with a real photo first, plates and photo-less rows after, each group in its given order. */
export function rankVaultItemsByRealPhoto(items = [], hasReal = hasRealVaultPhoto) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    return [...list.filter((i) => hasReal(i)), ...list.filter((i) => !hasReal(i))];
}

/** Identities that tie one story to every vault row about it (its own row, a photo set, a re-harvest). */
function storyPhotoKeys(item) {
    if (!item || typeof item !== 'object') return [];
    const keys = [];
    const h = normalizeDedupeKey(item.headline);
    if (h) keys.push(`h:${h}`);
    if (item.source_type && item.source_id != null && String(item.source_id).trim()) {
        keys.push(`s:${item.source_type}:${String(item.source_id).trim()}`);
    }
    const meta = readItemMeta(item);
    for (const k of ['setId', 'set_id', 'photoSetId', 'storySourceId', 'story_source_id']) {
        const v = meta?.[k];
        if (v != null && String(v).trim()) keys.push(`set:${String(v).trim().toLowerCase()}`);
    }
    return keys;
}

/**
 * Builds the photo resolver the compiler uses for every photo slot. For a
 * story it returns that story's real vaulted photograph (its own row first,
 * else a real photo from another row of the same story or set). A plate is
 * returned only when `allowPlate` is set and no real photo exists; capture
 * pages and the front cover never pass it.
 */
export function buildVaultPhotoResolver(vaultItems = []) {
    const rows = (Array.isArray(vaultItems) ? vaultItems : []).filter(
        (r) => r && typeof r === 'object' && r.is_excluded !== true
    );
    const plateKeys = new Set();
    const realByStory = new Map();
    for (const row of rows) {
        const real = hasRealVaultPhoto(row);
        if (!real) {
            for (const u of [row.vaulted_image_url, row.vaulted_master_url]) {
                const key = magazineImageAssetKey(u);
                if (key && (isVanguardPlateVaultRecord(row) || isVanguardPlateImageUrl(u))) plateKeys.add(key);
            }
            continue;
        }
        if (NON_STORY_PHOTO_SECTIONS.has(row.section)) continue;
        const area = Number(row.image_width || 0) * Number(row.image_height || 0);
        for (const key of storyPhotoKeys(row)) {
            const prev = realByStory.get(key);
            if (!prev || area > prev.area) realByStory.set(key, { row, area });
        }
    }
    const toPhoto = (row, plate) => ({
        web: row.vaulted_image_url,
        master: row.vaulted_master_url || row.vaulted_image_url,
        storagePath: row.vaulted_storage_path || null,
        plate,
        row,
    });
    const resolve = (item, { allowPlate = false } = {}) => {
        if (!item || typeof item !== 'object') return null;
        if (hasRealVaultPhoto(item)) return toPhoto(item, false);
        for (const key of storyPhotoKeys(item)) {
            const hit = realByStory.get(key);
            if (hit) return toPhoto(hit.row, false);
        }
        // A share card is not even a plate: it prints nowhere, so the row runs without a picture.
        if (allowPlate && !isOutletShareCardVaultRecord(item) && String(item.vaulted_image_url || '').trim()) return toPhoto(item, true);
        return null;
    };
    const isPlateUrl = (url) => {
        if (!url) return false;
        if (isVanguardPlateImageUrl(url)) return true;
        const key = magazineImageAssetKey(url);
        return Boolean(key && plateKeys.has(key));
    };
    const hasRealPhoto = (item) => Boolean(resolve(item, { allowPlate: false }));
    return { resolve, isPlateUrl, hasRealPhoto };
}

function resolvePokerNewsArticleUrl(item, siteOrigin) {
    const sourceId = String(item?.source_id || '').trim();
    if (item?.source_type === 'poker_news' && UUID_RE.test(sourceId)) {
        return `${siteOrigin}/hub/article?id=${encodeURIComponent(sourceId)}`;
    }
    return `${siteOrigin}/hub/news`;
}

/**
 * Enforces that NO raw third-party `http(s)` image URL ever enters `manifest_json`.
 * Permits only:
 *   1. First-party `/api/news/email-image...` (relative or on `smarter.poker`)
 *   2. Vaulted objects inside `/storage/v1/object/public/magazine-assets/...`
 *   3. Inline `data:image/svg+xml...` vector QR badges
 * Converts any other external URL into a signed `/api/news/email-image` proxy URL
 * or the guaranteed Vanguard fallback plate.
 */
export function ensureFirstPartyMagazineImageUrl(rawUrl, { mode = 'hero' } = {}) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return IMAGE_VAULT_FALLBACK_URL;

    if (clean.startsWith('data:image/svg+xml')) {
        return clean;
    }

    if (clean.startsWith(EMAIL_IMAGE_PATH)) {
        return clean;
    }

    if (clean.startsWith('/')) {
        return IMAGE_VAULT_FALLBACK_URL;
    }

    try {
        const parsed = new URL(clean);
        const host = parsed.hostname.toLowerCase();
        const pathName = parsed.pathname;

        const isSmarterOrigin = host === 'smarter.poker' || host.endsWith('.smarter.poker');
        if (isSmarterOrigin && pathName === EMAIL_IMAGE_PATH) {
            return parsed.toString();
        }

        const isVaultBucketObject =
            (host.endsWith('.supabase.co') || isSmarterOrigin) &&
            pathName.includes(`/storage/v1/object/public/${MAGAZINE_STORAGE_BUCKET}/`);
        if (isVaultBucketObject) {
            return parsed.toString();
        }

        // Convert any third-party external URL into a signed first-party proxy URL
        return buildSignedEmailImageUrl(parsed.toString(), { mode, relative: true });
    } catch {
        return IMAGE_VAULT_FALLBACK_URL;
    }
}

export function splitParagraphs(bodyText, summaryText, fallbackParagraphs = [], minCount = 8, headlineText = '') {
    const out = [];
    const seen = new Set();
    const cleanHead = stripMagazineDashes(headlineText || '');
    const pushUnique = (candidate) => {
        const clean = stripScraperBylinePrefix(candidate || '');
        if (!clean || clean.length < 25) return;
        if (cleanHead && isEchoingOrEmptyBlurb(cleanHead, clean)) return;
        const norm = normalizeDedupeKey(clean);
        if (!norm || seen.has(norm)) return;
        seen.add(norm);
        out.push(clean);
    };

    const rawParts = String(bodyText || '').split(/\n{2,}/);
    for (const part of rawParts) {
        pushUnique(part);
    }

    const cleanSummary = stripScraperBylinePrefix(summaryText || '');
    if (
        cleanSummary &&
        cleanSummary.length >= 25 &&
        (!cleanHead || !isEchoingOrEmptyBlurb(cleanHead, cleanSummary)) &&
        !out.some((p) => p.toLowerCase().includes(cleanSummary.toLowerCase().slice(0, 48)))
    ) {
        const normSum = normalizeDedupeKey(cleanSummary);
        if (normSum && !seen.has(normSum)) {
            seen.add(normSum);
            out.unshift(cleanSummary);
        }
    }

    const targetMin = Math.max(2, Number(minCount) || 8);
    for (const fb of fallbackParagraphs || []) {
        if (out.length >= targetMin) break;
        pushUnique(fb);
    }

    return out;
}

/*
 * FEATURES FILL THEIR PAGES WITH STORIES, NEVER HOUSE COPY (Dan, 2026-12-25).
 *
 * The cover story has four fixed pages and the second feature two. A retold
 * outlet story is often one paragraph, so the December draft printed the
 * Clemen Deng story on page 12 and then three pages of house promotion ("Planning
 * to make the trip? Poker Near Me...") under "Continued", and the Kabrhel story
 * continued with unrelated strategy filler. A long retelling had the opposite
 * fault: the gate cut it at the page budget and the rest was lost.
 *
 * Now the lead story flows across its pages by whole sentences, and when it
 * runs out each remaining page carries another real story from the month,
 * related ones first (they share a name or an event with the lead), with its
 * own headline and a kicker that says what it is. House copy is the last
 * resort, only when the month has no story left to print.
 */

/** Most paragraph characters a feature page is given (under the gate's 960 and 880 budgets). */
export const FEATURE_PAGE_CHARS = Object.freeze({ cover_feature: 900, secondary_feature: 840 });

/** Kicker words on a feature page that carries another story. */
export const FEATURE_RELATED_KICKER = 'Related Story';
export const FEATURE_MORE_KICKER = 'Also This Month';

/** The Rail's twelve briefs (pp. 6-9) come first among stories unrelated to a feature. */
export const FEATURE_RAIL_RESERVE = 12;

/** Shortest copy a story needs before it may fill a feature page. */
export const FEATURE_PAGE_MIN_CHARS = 150;

const TOPIC_STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'after', 'over', 'says', 'said', 'his', 'her', 'their',
    'new', 'event', 'events', 'main', 'day', 'final', 'title', 'wins', 'win', 'won', 'takes', 'take',
    'captures', 'claims', 'still', 'owes', 'him', 'big', 'top', 'more', 'first', 'second', 'third',
    'last', 'year', 'month', 'week', 'poker', 'players', 'player', 'table', 'series', 'how', 'why', 'what',
    'who', 'are', 'was', 'has', 'have', 'its', 'not', 'but', 'all', 'one', 'two', 'out', 'off',
]);

/** Sentences of a paragraph, split the way pull quotes are. Pure. */
function featureSentences(paragraph) {
    return String(paragraph || '')
        .split(/(?<=[.!?])\s+(?=[A-Z0-9"\u201c])/)
        .map((s) => s.trim())
        .filter(Boolean);
}

/**
 * Pours paragraphs into page-sized portions by whole sentences, keeping the
 * paragraph breaks, so a long story flows on to its next page instead of
 * being cut. A single sentence longer than a page gets a page of its own (the
 * gate clips it). Returns an array of portions, each an array of paragraphs. Pure.
 */
export function flowStoryText(paragraphs, pageChars = 900) {
    const limit = Math.max(200, Number(pageChars) || 900);
    const portions = [];
    let page = [];
    let used = 0;
    let para = '';
    const closePara = () => {
        if (para) {
            page.push(para);
            used += para.length;
        }
        para = '';
    };
    const closePage = () => {
        closePara();
        if (page.length) portions.push(page);
        page = [];
        used = 0;
    };
    for (const raw of Array.isArray(paragraphs) ? paragraphs : []) {
        for (const sentence of featureSentences(raw)) {
            const add = para ? sentence.length + 1 : sentence.length;
            if (used + para.length + add > limit && (para || page.length)) closePage();
            para = para ? `${para} ${sentence}` : sentence;
        }
        closePara();
    }
    closePage();
    return portions;
}

/** Names and events a headline mentions: capitalised words, lower-cased, stopwords out. Pure. */
export function featureTopicTokens(headline) {
    const out = new Set();
    const words = stripMagazineDashes(String(headline || '')).match(/[A-Za-z][A-Za-z0-9.'\u2019]*/g) || [];
    for (const word of words) {
        if (!/^[A-Z]/.test(word)) continue;
        const token = word.toLowerCase().replace(/['\u2019]s$/, '').replace(/[.'\u2019]+$/g, '');
        if (token.length < 3 || TOPIC_STOPWORDS.has(token)) continue;
        out.add(token);
    }
    return out;
}

/** How many names or events two headlines share. Pure. */
export function featureRelatedness(leadHeadline, otherHeadline) {
    const lead = featureTopicTokens(leadHeadline);
    let shared = 0;
    for (const t of featureTopicTokens(otherHeadline)) if (lead.has(t)) shared += 1;
    return shared;
}

/*
 * DECKS, THE COVER AND THE FEATURE SLOTS (Dan, 2026-12-25).
 *
 * The automatic drafts printed stock decks that described nothing on the page
 * (a "news digest" line under every Rail page, a line about river sizing under
 * a photo). A deck now names what the page's own stories are about, taken from
 * their headlines, or there is none.
 *
 * The cover went to the first story by editorial score, so December's draft led
 * with a $1.75 million bracelet while Alex Foxen's $8 million Super Main and
 * Player Of The Year title sat in the photo spread. Among the month's top-rated
 * stories with a photo and our own words, the cover now goes to the biggest.
 *
 * The second feature was a payment dispute between two named players. A story
 * about a personal dispute or an accusation never fills a feature slot; it
 * still prints as a news brief. An editor's pin overrides both rules.
 */

/** Words a headline or deck uses for a personal dispute or an accusation. */
export const PERSONAL_DISPUTE_RE =
    /\b(?:owes?|owed|owing|accus\w*|alleg\w*|lawsuits?|sues|sued|suing|feuds?|feuding|disputes?|disputed|slams?|blasts?|banned|ban|bans|cheat\w*|scandals?|harass\w*|intimidat\w*|threat\w*|defam\w*|insults?|smears?|erupt\w*|confront\w*|blam\w*|revok\w*|penalt\w*|outbursts?|tirades?|altercations?|spats?)\b/i;

/** True when a story is about a personal dispute or an accusation (headline or deck). Pure. */
export function isPersonalDisputeStory(item) {
    const text = `${String(item?.headline || '')} ${String(item?.summary || item?.deck || '')}`;
    return PERSONAL_DISPUTE_RE.test(stripMagazineDashes(text));
}

/** Stories within this many editorial points of the best one compete for the cover on size. */
export const COVER_TIER_POINTS = 5;

// A story's size is the prize a player won in it (Dec 25 refresh: "WSOP
// Paradise Generated $9.3 Million Net Profit" led the draft over Alex Foxen's
// $8 million win). Operator money, guarantees, pools, overlays and buy-ins are
// news, not a prize. Dec 30 refresh: "Triton Awards Over $473 Million Across 97
// Events" led on a whole year's payouts, and with those refused the next lead
// was a career total ("collected over $64 million throughout nearly fifteen
// years"), a hoped-for prize ("A win would bring $8 million") and a past
// winner named deep in the body. So only the story's own news counts: its
// headline, deck and the first two sentences of its body, and never a total,
// a career figure or a prize still to be won ("will receive an $8 million
// top prize", "an $8 million first prize still on the table").
const PRIZE_WORDS_RE = /\b(?:win|wins|won|winning|bank|banks|banked|banking|earn|earns|earned|earning|collect|collects|collected|take|takes|took|taking|claim|claims|claimed|capture|captures|captured|scoop|scoops|scooped|payday|first prize|top prize|first place|cash(?:es|ed)? for|score|victory|delivered|delivers)\b/i;
const NOT_PRIZE_RE = /\b(?:guarantee|guarantees|guaranteed|gtd|pool|prizepool|profit|profits|revenue|revenues|overlay|overlays|shortfall|misses|missed|buy-?in|buy-?ins|entry|tax|taxes|valuation|deal|sponsorship|deficit|across|total|totals|combined|career|lifetime|all[- ]time|throughout|would|could|might|hunt|chas\w*|pursu\w*|potential\w*|eyes|eyeing|will|still|awaits|awaiting|grabs)\b/i;

/** The story's own news: headline, deck and the first two sentences of its body. Pure. */
function storyNewsText(item) {
    const body = String(item?.body_text || '').replace(/\s+/g, ' ').trim();
    const lead = body.split(/(?<=[.!?])\s+(?=[A-Z"'])/).slice(0, 2).join(' ');
    return [item?.headline, item?.summary || item?.deck, lead].map((t) => String(t || '')).join(' . ');
}

/** The largest prize a player won in the story's own news, in dollars ($8M, $1,751,050, $7.1 million). Pure. */
export function storyPrizeSize(item) {
    const text = storyNewsText(item);
    const re = /\$\s?(\d[\d,]*(?:\.\d+)?)\s*(million|billion|thousand|mm|bn|m|k)?\b/gi;
    const scale = { million: 1e6, mm: 1e6, m: 1e6, billion: 1e9, bn: 1e9, thousand: 1e3, k: 1e3 };
    let best = 0;
    let m;
    while ((m = re.exec(text))) {
        const n = Number(m[1].replace(/,/g, ''));
        if (!Number.isFinite(n)) continue;
        const before = text.slice(Math.max(0, m.index - 48), m.index);
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 28);
        const near = text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20);
        if (!PRIZE_WORDS_RE.test(before) && !/^\s*(?:prize|payday|first prize|top prize)\b/i.test(after)) continue;
        if (NOT_PRIZE_RE.test(near)) continue;
        const value = n * (scale[String(m[2] || '').toLowerCase()] || 1);
        if (value > best) best = value;
    }
    return best;
}

/**
 * Orders the stories that may lead the two features. Pinned stories keep
 * their place at the front. A dispute never leads unless pinned. Among the
 * rest, stories within COVER_TIER_POINTS of the best score that have our own
 * words (`hasCopy`) and a real photo (`hasPhoto`) come first, biggest money
 * figure first; every other story follows in its given order. Pure.
 */
export function rankFeatureLeads(items = [], { isPinned = () => false, hasPhoto = () => true, hasCopy = (it) => featureBodyParagraphs(it).join(' ').length >= FEATURE_PAGE_MIN_CHARS } = {}) {
    const list = Array.isArray(items) ? items.filter(Boolean) : [];
    const pinned = list.filter((it) => isPinned(it));
    const open = list.filter((it) => !isPinned(it) && !isPersonalDisputeStory(it));
    const top = open.reduce((best, it) => Math.max(best, Number(it.editorial_score || 0)), 0);
    const tier = open
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => Number(item.editorial_score || 0) >= top - COVER_TIER_POINTS && hasCopy(item) && hasPhoto(item))
        .sort(
            (a, b) =>
                storyPrizeSize(b.item) - storyPrizeSize(a.item) ||
                Number(b.item.editorial_score || 0) - Number(a.item.editorial_score || 0) ||
                a.idx - b.idx
        )
        .map(({ item }) => item);
    const inTier = new Set(tier);
    return [...pinned, ...tier, ...open.filter((it) => !inTier.has(it))];
}

const DECK_VERBS = new Set([
    'wins', 'win', 'won', 'captures', 'takes', 'took', 'claims', 'leads', 'says', 'said', 'returns', 'opens',
    'debuts', 'brings', 'joins', 'signs', 'adds', 'hits', 'tops', 'beats', 'denies', 'makes', 'ships', 'books',
    'bags', 'closes', 'crowns', 'reaches', 'announces', 'launches', 'unveils', 'gets', 'puts', 'is', 'are', 'has',
    'have', 'will', 'goes', 'heads', 'seeks', 'urges', 'accuses', 'responds', 'wraps', 'sets', 'breaks', 'draws',
    'drew', 'pays', 'awards', 'advance', 'advances', 'advanced', 'names', 'confirms', 'adds', 'cuts', 'keeps', 'stays', 'remains', 'finishes', 'ends',
    'starts', 'begins', 'enters', 'earns', 'secures', 'outlasts', 'defeats', 'tops', 'shows', 'expands', 'moves',
    'plans', 'reveals', 'partner', 'partners', 'up', 'needs', 'nears', 'eyes', 'aims', 'can', 'could', 'set',
    // Base forms (a plural subject) and adverbs that sit before a verb.
    'take', 'lead', 'return', 'open', 'bring', 'join', 'sign', 'add', 'hit', 'top', 'beat', 'deny', 'make', 'get',
    'go', 'head', 'seek', 'urge', 'accuse', 'respond', 'wrap', 'break', 'draw', 'pay', 'name', 'confirm', 'cut',
    'keep', 'stay', 'remain', 'finish', 'end', 'start', 'begin', 'enter', 'earn', 'secure', 'show', 'expand', 'move',
    'reveal', 'need', 'near', 'aim', 'claim', 'capture', 'crown', 'reach', 'announce', 'launch', 'unveil', 'put',
    'still', 'now', 'again', 'also', 'just', 'finally', 'officially', 'set', 'was', 'were', 'had', 'would', 'may',
    'named', 'signed', 'crowned', 'booked', 'ranked', 'inducted', 'honored', 'hired', 'appointed', 'confirmed',
    'added', 'selected', 'chosen', 'picked', 'awarded', 'eliminated', 'knocked', 'sent', 'elected', 'voted',
    'posts', 'post', 'sees', 'see', 'hosts', 'host', 'offers', 'offer', 'features', 'feature', 'gives', 'give',
]);
const DECK_STOP_BEFORE = new Set(['on', 'in', 'at', 'for', 'with', 'from', 'as', 'after', 'to', 'of', 'vs', 'versus', 'and', 'into', 'by']);
const DECK_WEAK_SUBJECTS = new Set(['top stories', 'top story', 'the', 'day', 'final table', 'report', 'news', 'poker news', 'players', 'player']);
// A count is not a subject ("Six Advance In Wynn Las Vegas" names nobody).
const DECK_COUNT_WORDS = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'dozens', 'hundreds', 'thousands', 'many', 'several', 'few']);

/**
 * Who or what a headline is about: the words before its first verb or
 * preposition ("Alex Foxen" in "Alex Foxen Captures $8M Super Main Event").
 * Quoted lead-ins and "Top Stories Of 2026; #8:" style prefixes are skipped.
 * '' when the headline does not start with a short name. Pure.
 */
export function headlineSubject(headline) {
    let h = stripMagazineDashes(String(headline || '')).trim();
    h = h.replace(/^["'\u2018\u201c][^"'\u2019\u201d]{2,90}["'\u2019\u201d]\s*[-:;,]?\s*/, '');
    const cut = Math.max(h.lastIndexOf(':'), h.lastIndexOf(';'));
    if (cut > 0 && h.slice(0, cut).split(/\s+/).length <= 6) h = h.slice(cut + 1).trim();
    const words = h.split(/\s+/).filter(Boolean);
    const out = [];
    for (const raw of words) {
        const w = raw.replace(/[,.!?]+$/, '');
        const lower = w.toLowerCase();
        if (DECK_VERBS.has(lower) || DECK_STOP_BEFORE.has(lower) || /^\$/.test(w)) break;
        // A number belongs to a name it follows ("Series 5", "WSOP 2026"), never starts one.
        if (/^\d/.test(w) ? !out.length : !/^[A-Z]/.test(w)) break;
        out.push(w);
        if (raw !== w) break;
        if (out.length > 5) return '';
    }
    if (out[0] && out[0].toLowerCase() === 'the') out.shift();
    if (out[0] && DECK_COUNT_WORDS.has(out[0].toLowerCase())) return '';
    const subject = out.join(' ').trim();
    if (!subject || subject.length < 3 || out.length === words.length || DECK_WEAK_SUBJECTS.has(subject.toLowerCase())) return '';
    return subject;
}

/**
 * A deck naming what a page's stories are about, from their own headlines
 * ("Alex Foxen, Chenxiang Miao And WSOP Super Circuit Punta Cana"), or '' when
 * fewer than two headlines name a subject. States nothing the stories do not. Pure.
 */
export function storiesDeck(items = [], max = 3) {
    const subjects = [];
    const seen = new Set();
    for (const it of Array.isArray(items) ? items : []) {
        const s = headlineSubject(it?.headline || it?.title || '');
        const key = s.toLowerCase();
        if (!s || seen.has(key)) continue;
        seen.add(key);
        subjects.push(s);
        if (subjects.length >= max) break;
    }
    if (subjects.length < 2) return '';
    const deck = subjects.length === 2 ? `${subjects[0]} And ${subjects[1]}` : `${subjects.slice(0, -1).join(', ')} And ${subjects[subjects.length - 1]}`;
    return deck.length <= 120 ? deck : '';
}

/** A story's printable copy as paragraphs: its body, else its deck. Pure. */
/**
 * A story's own body paragraphs, never its deck. A feature lead needs these:
 * on Dec 26 a news brief with a deck and no body led the cover story; the front
 * cover printed the same deck, the quality gate removed the repeat, and page 12
 * printed a headline and a photo with no story. Pure.
 */
export function featureBodyParagraphs(item) {
    const head = stripMagazineDashes(item?.headline || '');
    return String(item?.body_text || '')
        .split(/\n{2,}/)
        .map((p) => stripMagazineDashes(stripScraperBylinePrefix(p)).trim())
        .filter((p) => p.length >= 25 && !isEchoingOrEmptyBlurb(head, p));
}

export function featureStoryParagraphs(item) {
    const head = stripMagazineDashes(item?.headline || '');
    const body = String(item?.body_text || '')
        .split(/\n{2,}/)
        .map((p) => stripMagazineDashes(stripScraperBylinePrefix(p)).trim())
        .filter((p) => p.length >= 25 && !isEchoingOrEmptyBlurb(head, p));
    if (body.length) return body;
    const deck = stripMagazineDashes(stripScraperBylinePrefix(item?.summary || item?.deck || '')).trim();
    return deck && !isEchoingOrEmptyBlurb(head, deck) ? [deck] : [];
}

/**
 * Plans the pages of one feature run. Returns `pageCount` entries of
 * { paragraphs, item, kicker }: the lead's own portions first, then one story
 * per remaining page from `pool` (related to the lead first, then the pool's
 * own order), then `fallbackParagraphs` two at a time only when the pool is
 * spent. `taken` is a Set of normalized headlines already printed; stories this
 * run prints are added to it. Pure apart from adding to `taken`.
 */
export function planFeatureRun({
    leadParagraphs = [],
    leadHeadline = '',
    pageCount = 4,
    pageChars = 900,
    pool = [],
    taken = new Set(),
    fallbackParagraphs = [],
    keyOf = (item) => String(item?.headline || '').toLowerCase(),
    reserveUnrelated = 0,
} = {}) {
    const portions = flowStoryText(leadParagraphs, pageChars).slice(0, pageCount);
    const pages = portions.map((paragraphs) => ({ paragraphs, item: null, kicker: '' }));
    // The opener is always the lead's page, even when the lead has no copy.
    if (!pages.length && pageCount > 0) pages.push({ paragraphs: [], item: null, kicker: '' });
    const ranked = (Array.isArray(pool) ? pool : [])
        .map((item, idx) => ({ item, idx, score: featureRelatedness(leadHeadline, item?.headline) }))
        .sort((a, b) => b.score - a.score || a.idx - b.idx);
    // The best unrelated stories stay for the news rail (`reserveUnrelated`), so a
    // thin month never empties The Rail to fill a feature; related ones belong here.
    let reserved = 0;
    for (const { item, score } of ranked) {
        if (pages.length >= pageCount) break;
        const key = keyOf(item);
        if (!key || taken.has(key)) continue;
        const paras = featureStoryParagraphs(item);
        if (paras.join(' ').length < FEATURE_PAGE_MIN_CHARS) continue;
        const first = flowStoryText(paras, pageChars)[0] || [];
        if (!first.length) continue;
        if (score <= 0 && reserved < reserveUnrelated) {
            reserved += 1;
            continue;
        }
        taken.add(key);
        pages.push({ paragraphs: first, item, kicker: score > 0 ? FEATURE_RELATED_KICKER : FEATURE_MORE_KICKER });
    }
    let fb = 0;
    while (pages.length < pageCount) {
        pages.push({ paragraphs: (fallbackParagraphs || []).slice(fb, fb + 2), item: null, kicker: '' });
        fb += 2;
    }
    return pages;
}

export function isEditoriallyLockedIssue(issue) {
    const meta = issue?.manifest_json?.meta;
    return Boolean(meta && meta.editorialLock === true);
}

const TITLE_WIN_HEADLINE_RE =
    /\b(wins?|won|winning|seizes|hauls|captures|claims|takes down|snags|steamrolls|triumphs?|victory|denied by|ends\b.*\bdrought|crowned|champion|title)\b/i;

/**
 * Headlines that use a winning word but name no poker champion: previews and
 * predictions ("Who Is Going To Win..."), podcast episodes, and stories where
 * "won" is about someone else ("...Tells 357,000 Players They Won...").
 */
const NOT_A_TITLE_WIN_RE =
    /^(?:who|what|how|why|will|can|could|should|is|are|does|do)\b|\brace\b|\bchasing\b|\bpredict|\bpreview|\bfavou?rite\b|\bodds\b|\?|\bpodcast\b|\bepisode\b|\||\bmistakenly\b|\b(?:they|you|we)\s+(?:won|win)\b/i;

export function isTitleWinHeadline(headline) {
    const h = String(headline || '');
    return TITLE_WIN_HEADLINE_RE.test(h) && !NOT_A_TITLE_WIN_RE.test(h);
}

/**
 * Real fallback for the standings pages: one row per title-winning headline in
 * this month's vault, with its outlet. No invented names, points or prizes.
 */
export function buildChampionsBoardFromVault(vaultItems = []) {
    const rows = [];
    const seen = new Set();
    for (const item of Array.isArray(vaultItems) ? vaultItems : []) {
        if (item?.is_excluded) continue;
        if (item?.source_type !== 'poker_news') continue;
        const headline = stripMagazineDashes(item?.headline || '');
        if (!headline || !isTitleWinHeadline(headline)) continue;
        const key = normalizeDedupeKey(headline);
        if (seen.has(key)) continue;
        seen.add(key);
        const meta = readItemMeta(item);
        rows.push({
            rank: rows.length + 1,
            playerName: headline,
            points: stripMagazineDashes(meta.byline || item?.author_byline || item?.source_name || 'Tour Desk'),
            detail: '',
            source: 'vault_headline',
        });
        if (rows.length >= 25) break;
    }
    return rows;
}

function buildKingsClubRow({ rank, name, gameType, buyInChips, prizePoolChips, players }) {
    const safePrize = Number.isFinite(Number(prizePoolChips)) && Number(prizePoolChips) > 0 ? Math.round(Number(prizePoolChips)) : 0;
    const safeBuyIn = Number.isFinite(Number(buyInChips)) && Number(buyInChips) > 0 ? Math.round(Number(buyInChips)) : 0;
    const safePlayers = Math.max(0, Math.round(Number(players || 0)));
    const cleanName = stripDollarForChips(name || 'Kings Club Championship').split(' - ')[0];
    const cleanGame = stripDollarForChips(gameType || 'NLH');
    const buyInLabel = safeBuyIn > 0 ? formatChipsOnly(safeBuyIn) : 'Freeroll (0 Chips)';
    const prizePoolLabel = formatChipsOnly(safePrize);
    const eventDetail = `${cleanGame} • Buy-In: ${buyInLabel}${safePlayers > 0 ? ` • ${safePlayers} Entries` : ''}`;

    return {
        rank,
        name: cleanName,
        gameType: cleanGame,
        buyInChips: safeBuyIn,
        prizePoolChips: safePrize,
        prizeChips: safePrize,
        buyInLabel,
        prizePoolLabel,
        prizeLabel: prizePoolLabel,
        players: safePlayers,
        eventDetail,
        eventName: eventDetail,
    };
}

/**
 * One Strategy Lab spot as the spread prints it. The month's catalog spot is
 * the text; its vault row adds the reader votes, the card picture and the
 * Strategy Desk's write-up, which prints only while it is still valid for the
 * spot (currentStrategyWriteup). A spot with no frequency prints none: the
 * verdict number is never made up.
 */
function buildSpotModel(catalogSpot, vaultSpotItem) {
    const meta = readItemMeta(vaultSpotItem);
    const base = catalogSpot;
    const slug = String(base.slug);
    const cardImageUrl = ensureFirstPartyMagazineImageUrl(
        meta.cardImageUrl || vaultSpotItem?.vaulted_image_url || buildSpotCardImageUrl(slug, { relative: true })
    );
    const solverFrequency = stripDollarForChips(base.solverFrequency || '');
    const pctMatch = /^(\d+(?:\.\d+)?)%/.exec(solverFrequency.trim());
    const solverPct = pctMatch ? Math.min(100, Math.max(0, Math.round(Number(pctMatch[1])))) : null;

    const votes = meta.communityVotes || { A: 0, B: 0, C: 0, total: 0, solverAgreementPct: null };
    const totalVotes = Number(votes.total || 0);
    const communityVotes = {
        A: Number(votes.A || 0),
        B: Number(votes.B || 0),
        C: Number(votes.C || 0),
        total: totalVotes,
        solverAgreementPct: votes.solverAgreementPct ?? null,
    };
    const communityPct =
        communityVotes.total > 0 && communityVotes.solverAgreementPct != null
            ? Math.min(100, Math.max(0, Math.round(Number(communityVotes.solverAgreementPct))))
            : null;
    const handLabUrl = base.handLabSpot
        ? `${MAGAZINE_SITE_URL}/hub/training/hand-lab?spot=${encodeURIComponent(slug)}`
        : String(base.targetUrl || `${MAGAZINE_SITE_URL}/hub/training/hand-lab`);
    const writeup = currentStrategyWriteup(vaultSpotItem, base);

    return {
        slug,
        lane: base.lane,
        category: stripDollarForChips(base.category || 'Solver Lab'),
        title: stripDollarForChips(base.title),
        variant: String(base.variant || 'nlh'),
        situation: stripDollarForChips(base.situation),
        heroCards: Array.isArray(base.heroCards) ? base.heroCards : [],
        boardCards: Array.isArray(base.boardCards) ? base.boardCards : [],
        options: (base.options || []).map((o) => ({
            key: String(o.key || 'A'),
            label: stripDollarForChips(o.label || ''),
        })),
        correctKey: String(base.correctKey || 'A'),
        solverFrequency,
        solverPct,
        verdictLabel: stripDollarForChips(base.verdictLabel || 'Solver Verdict'),
        communityPct,
        evSummary: stripDollarForChips(base.evSummary || ''),
        setupNote: stripDollarForChips(base.setupNote || ''),
        fallbackTakeaway: stripDollarForChips(base.fallbackTakeaway || ''),
        source: base.source || null,
        cardImageUrl,
        imageUrl: cardImageUrl,
        communityVotes,
        handLabUrl,
        ctaPath: handLabUrl.startsWith(MAGAZINE_SITE_URL) ? handLabUrl.slice(MAGAZINE_SITE_URL.length) || '/' : handLabUrl,
        writeup: writeup
            ? {
                  headline: stripDollarForChips(writeup.headline),
                  lead: stripDollarForChips(writeup.lead),
                  analysis: writeup.analysis.map((p) => stripDollarForChips(p)),
                  takeaway: stripDollarForChips(writeup.takeaway),
              }
            : null,
    };
}

/** The setup page's copy: the situation, then the desk's lead or the lab's standing line. */
function spotSetupParagraphs(spot, laneNote) {
    return [spot.situation, spot.writeup?.lead || spot.setupNote || laneNote].filter(Boolean);
}

/** The verdict page's copy: the desk's explanation, or the catalog's own. */
function spotVerdictParagraphs(spot, laneLine = '') {
    if (spot.writeup) return [...spot.writeup.analysis, `${KEY_TAKEAWAY_PREFIX}${spot.writeup.takeaway}`];
    return [spot.evSummary, spot.fallbackTakeaway ? `${KEY_TAKEAWAY_PREFIX}${spot.fallbackTakeaway}` : laneLine].filter(Boolean);
}

/**
 * The verdict page's headline: the desk's, or the verdict and its figure. A
 * spot's own verdict label carries its lab's name, so two labs never print
 * the same headline.
 */
const LAB_VERDICT = Object.freeze({
    nlh: { solver: 'Solver Verdict', other: 'NLH' },
    icm: { solver: 'ICM Verdict', other: 'Tournament' },
    plo: { solver: 'PLO Solver Verdict', other: 'PLO' },
});
function spotVerdictHeadline(spot, lab) {
    if (spot.writeup?.headline) return spot.writeup.headline;
    const names = LAB_VERDICT[lab] || LAB_VERDICT.nlh;
    const label = spot.verdictLabel === 'Solver Verdict' ? names.solver : `${names.other} ${spot.verdictLabel}`;
    return `${label}: ${spot.solverFrequency}`;
}

function makeTocEntry({ pageNumber, endPageNumber, title, subtitle, group, groupLabel, kind }) {
    const cleanTitle = stripMagazineDashes(title);
    const cleanSubtitle = stripMagazineDashes(subtitle);
    return {
        pageNumber,
        endPageNumber,
        title: cleanTitle,
        headline: cleanTitle,
        subtitle: cleanSubtitle,
        subheadline: cleanSubtitle,
        group,
        tocGroup: group,
        groupLabel: stripMagazineDashes(groupLabel),
        kind,
    };
}

/**
 * Pure, deterministic 48-page magazine manifest builder.
 */
export function buildMagazineManifestFromVault({
    issueNumber = 1,
    volumeNumber = 1,
    issuePeriod = currentIssuePeriod(),
    vaultItems = [],
    overrides = {},
} = {}) {
    const period = isValidIssuePeriod(issuePeriod) ? String(issuePeriod).trim() : currentIssuePeriod();
    const periodLabel = formatPeriodLabel(period);
    const yearNum = Number(period.slice(0, 4)) || new Date().getUTCFullYear();
    const issueNum = Math.max(1, Math.round(Number(issueNumber) || 1));
    const issueLabel = magazineIssueLabel(period);
    const issueLabelPlain = magazineIssueLabel(period, 'Issue ');
    const volNum = Math.max(1, Math.round(Number(volumeNumber) || 1));
    const siteOrigin = String(overrides?.siteUrl || MAGAZINE_SITE_URL).replace(/\/+$/, '');
    const slug = (String(overrides?.slug || period).trim() || period).slice(0, 128);

    const pinnedTargetId = overrides?.pinnedVaultItemId ? String(overrides.pinnedVaultItemId).trim() : '';
    const isItemPinned = (item) =>
        Boolean(item?.is_pinned) || Boolean(pinnedTargetId && String(item?.id) === pinnedTargetId);

    const isNarrativeCompetitorLeak = (item) => {
        if (!item || !NARRATIVE_COVER_SECTIONS.has(item.section)) return false;
        const meta = readItemMeta(item);
        return isCompetitorSponsoredPost({
            title: item.headline || '',
            summary: item.deck || item.summary || item.subheadline || '',
            excerpt: String(item.body_text || '').slice(0, 400),
            source_url: item.canonical_url || item.source_url || '',
            source_name: meta.byline || item.author_byline || '',
            byline: meta.byline || item.author_byline || '',
        });
    };

    const isPodcastOrVideoStub = (item) => {
        const h = String(item?.headline || '');
        return /\bpodcast\b|\bepisode\s*#?\d+\b/i.test(h) || h.includes('|');
    };

    const activeItems = (Array.isArray(vaultItems) ? vaultItems : [])
        .filter((item) => item && item.is_excluded !== true && !isNarrativeCompetitorLeak(item))
        .map((item) => {
            const rawHeadline = item.headline || '';
            const normHeadline =
                item.source_type === 'poker_news' || NARRATIVE_COVER_SECTIONS.has(item.section)
                    ? stripMagazineDashes(normalizeEditorialTitle(rawHeadline))
                    : stripMagazineDashes(rawHeadline);
            return {
                ...item,
                weakHeadline: hasWeakHeadline(item),
                headline: normHeadline || stripMagazineDashes(rawHeadline),
                summary: stripScraperBylinePrefix(item.deck || item.summary || item.subheadline || ''),
                source_url: item.canonical_url || item.source_url || '',
            };
        })
        // A story whose headline was rebuilt from its web address, or cut off,
        // never prints unless an editor pinned it; the quality gate would hold
        // the whole draft back for it (MAG LAW 36).
        .filter((item) => !item.weakHeadline || isItemPinned(item))
        .sort((a, b) => {
            const aPinned = isItemPinned(a);
            const bPinned = isItemPinned(b);
            return (
                Number(bPinned) - Number(aPinned) ||
                Number(b.editorial_score || 0) - Number(a.editorial_score || 0)
            );
        });

    const bySection = (sec) => activeItems.filter((item) => item.section === sec);
    // Every photo slot reads its picture through this resolver: a story's real
    // vaulted photo first, a generated plate only where a slot allows one.
    const photos = buildVaultPhotoResolver(activeItems);

    const pinnedNarrative = activeItems.filter(
        (i) => isItemPinned(i) && (!i.section || NARRATIVE_COVER_SECTIONS.has(i.section))
    );
    const pinnedNonNarrative = activeItems.filter(
        (i) => isItemPinned(i) && i.section && !NARRATIVE_COVER_SECTIONS.has(i.section)
    );
    const primaryNarrative = [
        ...pinnedNarrative,
        ...bySection('cover_candidate').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('feature_story').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('news_brief').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('cover_candidate'),
        ...bySection('feature_story'),
        ...bySection('news_brief'),
    ];
    const coverPool = dedupeByKey(
        primaryNarrative.length > 0 ? primaryNarrative : [...pinnedNonNarrative],
        (item) => normalizeDedupeKey(item.headline) || String(item.id || `${item.source_type}:${item.source_id}`)
    );

    // The two features: the month's biggest well-rated story leads, a personal
    // dispute never does, and an editor's pin always wins (rankFeatureLeads).
    // A photo-spread story may lead too; the spread then picks another.
    const featureLeads = rankFeatureLeads(
        dedupeByKey(
            [...coverPool, ...bySection('photo_essay').filter((i) => !isPodcastOrVideoStub(i))],
            (item) => normalizeDedupeKey(item.headline) || String(item.id || `${item.source_type}:${item.source_id}`)
        ),
        { isPinned: isItemPinned, hasPhoto: (it) => photos.hasRealPhoto(it) }
    );
    const leadCoverItem = featureLeads[0] || coverPool[0] || null;
    const notLead = (item) => item !== leadCoverItem && normalizeDedupeKey(item?.headline) !== normalizeDedupeKey(leadCoverItem?.headline);
    const secondaryFeatureItem =
        featureLeads.find(notLead) ||
        coverPool.find((item) => notLead(item) && !isPersonalDisputeStory(item)) ||
        coverPool.find(notLead) ||
        null;
    const finalTableItems = dedupeByKey(
        coverPool.filter(
            (item) =>
                // Final Table is results; a personal dispute prints as a news brief instead.
                !isPersonalDisputeStory(item) &&
                item !== leadCoverItem &&
                item !== secondaryFeatureItem &&
                normalizeDedupeKey(item?.headline) !== normalizeDedupeKey(leadCoverItem?.headline) &&
                normalizeDedupeKey(item?.headline) !== normalizeDedupeKey(secondaryFeatureItem?.headline)
        ),
        (item) => normalizeDedupeKey(item.headline)
    )
        // Final Table is results: stories that name a winner go first, previews last.
        .map((item, idx) => ({ item, idx, win: isTitleWinHeadline(item.headline) }))
        .sort((a, b) => Number(b.win) - Number(a.win) || a.idx - b.idx)
        .map((x) => x.item)
        .slice(0, 4);
    const finalTableHeadlines = new Set(finalTableItems.map((it) => normalizeDedupeKey(it.headline)));

    // Capture The Moment (pp. 10-11) prints real photographs. Stories with a
    // real vaulted photo (their own, or one from the same story or photo set)
    // rank ahead of stories whose only picture is a generated plate; any other
    // story row with a real photo (a brief, a photo set) comes before a plate.
    const sectionPhotoCandidates = [
        ...bySection('photo_essay').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('cover_candidate').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('feature_story').filter((i) => !isPodcastOrVideoStub(i)),
        ...bySection('photo_essay'),
        ...bySection('cover_candidate'),
        ...bySection('feature_story'),
    ];
    const otherRealPhotoStories = activeItems.filter(
        (i) => !NON_STORY_PHOTO_SECTIONS.has(i.section) && !isPodcastOrVideoStub(i) && photos.hasRealPhoto(i)
    );
    const rawPhotoCandidates = dedupeByKey(
        [
            ...sectionPhotoCandidates.filter((i) => photos.hasRealPhoto(i)),
            ...otherRealPhotoStories,
            ...sectionPhotoCandidates,
        ],
        (item) => normalizeDedupeKey(item.headline) || String(item.id || item.source_id)
    )
        // The photo spread is a feature page too: a personal dispute prints as a brief.
        .filter((item) => isItemPinned(item) || !isPersonalDisputeStory(item));
    const distinctPhotoCandidates = rawPhotoCandidates.filter(
        (item) =>
            normalizeDedupeKey(item.headline) !== normalizeDedupeKey(leadCoverItem?.headline) &&
            normalizeDedupeKey(item.headline) !== normalizeDedupeKey(secondaryFeatureItem?.headline) &&
            !finalTableHeadlines.has(normalizeDedupeKey(item.headline))
    );
    // A story that is also a Final Table row may lead a Capture page with its
    // real photo before a plated story does; the cover and secondary stories
    // never do, since their headlines already lead their own pages.
    const coverOrSecondaryKeys = new Set(
        [leadCoverItem?.headline, secondaryFeatureItem?.headline].map((h) => normalizeDedupeKey(h)).filter(Boolean)
    );
    const sharedRealPhotoCandidates = rawPhotoCandidates.filter(
        (item) => photos.hasRealPhoto(item) && !coverOrSecondaryKeys.has(normalizeDedupeKey(item.headline))
    );
    const photoEssayItems = dedupeByKey(
        [
            // Real photos first (distinct stories, then shared ones), plated stories after.
            ...rankVaultItemsByRealPhoto([...distinctPhotoCandidates, ...sharedRealPhotoCandidates], photos.hasRealPhoto),
            ...rawPhotoCandidates,
        ],
        (item) => normalizeDedupeKey(item.headline)
    ).slice(0, 2);
    const photoEssayHeadlines = new Set(photoEssayItems.map((it) => normalizeDedupeKey(it.headline)));

    // Cover imagery & headlines (clamped <= 240 chars, guaranteed non-echoing subheadline)
    // The front cover never prints a plate: the lead story's real photo (its own
    // or one from the same story or set); with none, the fallback lets art
    // direction place another real photo, and the quality gate blocks a cover
    // left without one.
    const leadCoverPhoto = photos.resolve(leadCoverItem, { allowPlate: false });
    const overrideCoverUrl =
        overrides?.coverImageUrl && !photos.isPlateUrl(overrides.coverImageUrl) ? overrides.coverImageUrl : '';
    const coverWebImage = ensureFirstPartyMagazineImageUrl(
        overrideCoverUrl || leadCoverPhoto?.web || IMAGE_VAULT_FALLBACK_URL
    );
    const coverMasterImage = ensureFirstPartyMagazineImageUrl(leadCoverPhoto?.master || coverWebImage);
    const overrideCoverRejected = Boolean(overrides?.coverImageUrl) && !overrideCoverUrl;
    const coverImageStoragePath =
        (!overrideCoverRejected && overrides?.coverImageStoragePath) || leadCoverPhoto?.storagePath || null;

    const rawCoverHeadline = stripMagazineDashes(
        overrides?.coverHeadline ||
            leadCoverItem?.headline ||
            `${periodLabel} Championship Report: Inside High-Stakes Strategy & The Global POY Race`
    );
    const coverHeadline = (rawCoverHeadline || 'Inside The Month In Poker').slice(0, 240);
    const leadCoverParas = String(leadCoverItem?.body_text || '')
        .split(/\n{2,}/)
        .map((p) => stripScraperBylinePrefix(p))
        .filter((p) => p.length >= 32 && !isEchoingOrEmptyBlurb(coverHeadline, p));
    const explicitCoverSub = stripMagazineDashes(overrides?.coverSubheadline || '');
    const coverSubheadline =
        explicitCoverSub && !isEchoingOrEmptyBlurb(coverHeadline, explicitCoverSub)
            ? explicitCoverSub
            : leadCoverItem
              ? buildCleanNonEchoingDeck({
                    title: coverHeadline,
                    rawSummary: leadCoverItem.summary || '',
                    paragraphs: leadCoverParas,
                    sourceName: readItemMeta(leadCoverItem).byline || leadCoverItem.author_byline || 'Smarter.Poker Feature Desk',
                    category: readItemMeta(leadCoverItem).category || 'Championship Feature',
                })
              : 'Exclusive Solver Breakdowns, Top 25 Player Of The Year Standings, Kings Club 25450 Champions & 60-Day Live Tour Radar';

    // Last resort for a feature page when the month has no story left to print.
    const featureHouseParagraphs = [
        'Planning to make the trip? Poker Near Me on Smarter.Poker lists US cardrooms, daily tournament structures, and the full schedule for every major series stop on the calendar.',
        'The Live Series Radar beginning on Page 42 tracks the next 60 days of festivals coast to coast, with dates, venues, and direct links to each schedule.',
        'Before your next deep run, drill the exact No-Limit Hold\'em, ICM and Pot-Limit Omaha spots in The Strategy Lab beginning on Page 26.',
        'Every spot in the Strategy Lab opens in the free Smarter.Poker Hand Lab, where you can replay the decision and compare your line against the solver.',
        'Kings Club (Club Code 25450) on Club Arena runs nightly online tournaments in Chips, so you can keep your game sharp between live stops.',
        'Flip forward to The Smarter.Poker Test on Page 34 to check your tournament IQ against this month\u2019s solver questions.',
        'Bankroll planning for a festival run starts on Page 33, with the shot-taking budget and downswing rules our coaching desk recommends.',
        'Every calculator in the Smarter.Poker tools directory is free and runs on your phone, from ICM and push or fold charts to pot odds and side pots.',
    ];
    const secondaryHeadline = stripMagazineDashes(
        secondaryFeatureItem?.headline || 'Major Circuit Deep Dive: How Mid-Stakes Grinders Are Conquering Record Fields'
    );
    // The lead story's own words only: no house copy is mixed in (planFeatureRun).
    const coverStoryParagraphs = splitParagraphs(leadCoverItem?.body_text, leadCoverItem?.summary, [], 1, coverHeadline);
    const secondaryParagraphs = splitParagraphs(secondaryFeatureItem?.body_text, secondaryFeatureItem?.summary, [], 1, secondaryHeadline);
    // Stories a feature page may carry: this month's real stories that print nowhere else.
    const featureRunTaken = new Set(
        [leadCoverItem?.headline, secondaryFeatureItem?.headline, ...finalTableHeadlines, ...photoEssayHeadlines]
            .map((h) => normalizeDedupeKey(h))
            .filter(Boolean)
    );
    const featureRunPool = dedupeByKey(
        [
            ...bySection('cover_candidate'),
            ...bySection('feature_story'),
            ...bySection('news_brief'),
            ...bySection('photo_essay'),
        ].filter((item) => !isPodcastOrVideoStub(item) && !item.weakHeadline && !isPersonalDisputeStory(item)),
        (item) => normalizeDedupeKey(item.headline)
    );
    const featureRunKey = (item) => normalizeDedupeKey(item?.headline);
    // pp. 12-15 and 16-17 (MAG LAW 38).
    // A story at least as close to the second feature as to the cover waits for the second feature.
    const coverRunPool = featureRunPool.filter((item) => {
        const toSecondary = featureRelatedness(secondaryHeadline, item.headline);
        return toSecondary === 0 || toSecondary < featureRelatedness(coverHeadline, item.headline);
    });
    const coverRun = planFeatureRun({
        leadParagraphs: coverStoryParagraphs,
        leadHeadline: coverHeadline,
        pageCount: 4,
        pageChars: FEATURE_PAGE_CHARS.cover_feature,
        pool: coverRunPool,
        taken: featureRunTaken,
        fallbackParagraphs: featureHouseParagraphs,
        keyOf: featureRunKey,
        reserveUnrelated: FEATURE_RAIL_RESERVE,
    });
    const secondaryRun = planFeatureRun({
        leadParagraphs: secondaryParagraphs,
        leadHeadline: secondaryHeadline,
        pageCount: 2,
        pageChars: FEATURE_PAGE_CHARS.secondary_feature,
        pool: featureRunPool,
        taken: featureRunTaken,
        // Never the same house line twice in one issue.
        fallbackParagraphs: featureHouseParagraphs.filter((line) => !coverRun.some((pg) => pg.paragraphs.includes(line))),
        keyOf: featureRunKey,
        reserveUnrelated: FEATURE_RAIL_RESERVE,
    });
    const featureRunHeadlines = new Set(
        [...coverRun, ...secondaryRun].filter((pg) => pg.item).map((pg) => featureRunKey(pg.item))
    );

    const secondaryDeck = secondaryFeatureItem
        ? buildCleanNonEchoingDeck({
              title: secondaryHeadline,
              rawSummary: secondaryFeatureItem.summary || '',
              paragraphs: secondaryParagraphs,
              sourceName: readItemMeta(secondaryFeatureItem).byline || secondaryFeatureItem.author_byline || 'Smarter.Poker Tour Desk',
              category: readItemMeta(secondaryFeatureItem).category || 'Circuit Feature',
          })
        : '';

    // News briefs (12 unique stories across pp. 6-9, disjoint from Cover, Secondary, Photo Spread & Final Table)
    const vaultNewsBriefs = [...bySection('news_brief'), ...bySection('feature_story'), ...bySection('cover_candidate')]
        .filter((item) => {
            const normH = normalizeDedupeKey(item?.headline);
            return (
                item !== leadCoverItem &&
                item !== secondaryFeatureItem &&
                normH !== normalizeDedupeKey(leadCoverItem?.headline) &&
                normH !== normalizeDedupeKey(secondaryFeatureItem?.headline) &&
                !finalTableHeadlines.has(normH) &&
                !photoEssayHeadlines.has(normH) &&
                !featureRunHeadlines.has(normH)
            );
        })
        .map((item) => {
            const meta = readItemMeta(item);
            const briefPhoto = photos.resolve(item, { allowPlate: true });
            const webImg = ensureFirstPartyMagazineImageUrl(briefPhoto?.web || printableSourceImageUrl(item));
            const masterImg = ensureFirstPartyMagazineImageUrl(
                briefPhoto?.master || briefPhoto?.web || printableSourceImageUrl(item)
            );
            const byline = stripMagazineDashes(meta.byline || item.author_byline || 'Smarter.Poker News Desk');
            const headline = stripMagazineDashes(item.headline || 'World Poker Report');
            const itemParas = String(item.body_text || '')
                .split(/\n{2,}/)
                .map((p) => stripScraperBylinePrefix(p))
                .filter(Boolean);
            const summary = buildCleanNonEchoingDeck({
                title: headline,
                rawSummary: item.summary || '',
                paragraphs: itemParas,
                sourceName: byline,
                category: meta.category || 'Poker News',
            });
            return {
                headline,
                summary,
                byline,
                sourceName: byline,
                category: stripMagazineDashes(meta.category || 'Poker News'),
                imageUrl: webImg,
                masterImageUrl: masterImg,
                url: resolvePokerNewsArticleUrl(item, siteOrigin),
            };
        });
    // Briefs with real copy lead; a brief with no deck only fills a slot when
    // nothing better exists (MAG LAW 26).
    const vaultBriefsByCopy = [
        ...vaultNewsBriefs.filter((b) => String(b.summary || '').trim()),
        ...vaultNewsBriefs.filter((b) => !String(b.summary || '').trim()),
    ];
    // Only real stories from this month's vault: an invented brief is never
    // printed as news (the quality gate flags a rail page left empty).
    const combinedBriefs = dedupeByKey(
        vaultBriefsByCopy,
        (item) => normalizeDedupeKey(item.headline)
    ).slice(0, 12);

    // Platform Highlights (pp. 18-19) - deduplicated by normalized headline
    // Release notes banked by the feature wire print on the New On pages, not here.
    const vaultPlatform = bySection('platform_highlight').filter((item) => item.source_type !== RELEASE_NOTE_SOURCE_TYPE).map((item) => {
        const meta = readItemMeta(item);
        const headline = stripMagazineDashes(item.headline);
        return {
            badge: stripMagazineDashes(meta.badge || meta.category || 'Platform Upgrade'),
            title: headline,
            headline,
            summary: stripDollarForChips(item.summary || item.body_text || ''),
            ctaLabel: stripMagazineDashes(meta.ctaLabel || 'Open On Smarter.Poker'),
            url: String(item.source_url || meta.ctaUrl || `${siteOrigin}/hub`),
        };
    });
    const fallbackPlatform = PLATFORM_UPDATES_CATALOG.map((u) => {
        const headline = stripMagazineDashes(u.title);
        return {
            badge: stripMagazineDashes(u.badge),
            title: headline,
            headline,
            summary: stripDollarForChips(u.summary),
            ctaLabel: stripMagazineDashes(u.ctaLabel),
            url: u.ctaUrl,
        };
    });
    const platformItems = dedupeByKey(
        [...vaultPlatform, ...fallbackPlatform],
        (p) => normalizeDedupeKey(p.headline)
    ).slice(0, 6);

    // POY Standings (pp. 20-21)
    const poyVault = bySection('poy_snapshot')[0];
    const poyMeta = readItemMeta(poyVault);
    // Real standings only (MAG LAW 26). Without a real feed these pages become a
    // Champions Board built from this month's real title-winning headlines,
    // never a made-up points table.
    const hasRealPoy = Array.isArray(poyMeta.standings) && poyMeta.standings.length >= 5;
    const poyStandings = hasRealPoy
        ? poyMeta.standings.slice(0, 25).map((s, idx) => ({
              rank: Number(s.rank || idx + 1),
              playerName: stripMagazineDashes(s.playerName || s.player_name || `Player #${idx + 1}`),
              points: Math.round(Number(s.points || 0) * 100) / 100,
              year: Number(s.year || yearNum),
              tour: stripMagazineDashes(s.tour || `${yearNum} Player Of The Year`),
          }))
        : buildChampionsBoardFromVault(activeItems.filter((item) => !item.weakHeadline));

    // Kings Club 25450 Champions (pp. 24-25) - strictly Chips, ZERO `$`
    // Hand Of The Month shares the tournament_result section but is printed in
    // its own box, never as a Kings Club event row.
    // Each harvest re-picks the hand; the newest pick is the current one.
    const handOfMonthItem =
        bySection('tournament_result')
            .filter((item) => item.source_type === HAND_OF_MONTH_SOURCE_TYPE)
            .sort((a, b) => String(readItemMeta(b).pickedAt || '').localeCompare(String(readItemMeta(a).pickedAt || '')))[0] || null;
    const handOfMonthSpot = handOfMonthItem ? buildHandOfMonthSpot(handOfMonthItem, { siteOrigin }) : null;
    const kcVaultItems = bySection('tournament_result').filter((item) => item.source_type !== HAND_OF_MONTH_SOURCE_TYPE).map((item, idx) => {
        const meta = readItemMeta(item);
        const rawPrize = Number(meta.prizePoolChips ?? meta.prizeChips ?? meta.prize_pool ?? 0);
        const prizeChips = Number.isFinite(rawPrize) && rawPrize > 0 ? Math.round(rawPrize) : 0;
        const rawBuyIn = Number(meta.buyInChips ?? meta.buy_in_amount ?? 0);
        const buyInChips = Number.isFinite(rawBuyIn) && rawBuyIn > 0 ? Math.round(rawBuyIn) : 0;
        const players = Math.max(0, Math.round(Number(meta.players ?? meta.current_players ?? 0)));
        return buildKingsClubRow({
            rank: idx + 1,
            name: meta.name || item.headline || 'Kings Club Championship',
            gameType: meta.gameType || meta.game_type || 'NLH',
            buyInChips,
            prizePoolChips: prizeChips,
            players,
        });
    });
    // Real completed events only (MAG LAW 26): no invented tournaments.
    const kingsClubList = dedupeByKey(
        kcVaultItems.filter((r) => Number(r.prizePoolChips) > 0),
        (r) => normalizeDedupeKey(r.name)
    )
        // The pages are headed "Biggest Prize Pools", so the rows rank by prize pool.
        .sort((a, b) => Number(b.prizePoolChips) - Number(a.prizePoolChips))
        .slice(0, 6)
        .map((r, i) => ({
            ...r,
            rank: i + 1,
        }));

    // Strategy Spots (pp. 26-31): the month's spot in each lane of the pool
    // (strategySpotCatalog), so none repeats within 12 months; its vault row,
    // matched by slug, adds votes and the Strategy Desk's write-up.
    const vaultSpots = bySection('strategy_spot');
    const monthSpots = strategySpotsForPeriod(period);
    const spotRow = (spot) => vaultSpots.find((v) => String(v.source_id || '') === spot.slug) || null;
    const nlhSpot = buildSpotModel(monthSpots.nlh, spotRow(monthSpots.nlh));
    const icmSpot = buildSpotModel(monthSpots.icm, spotRow(monthSpots.icm));
    const ploSpot = buildSpotModel(monthSpots.plo, spotRow(monthSpots.plo));

    // Trivia Quiz (pp. 34-35) - 4 Questions
    const vaultTrivia = bySection('trivia_quiz').map((item) => {
        const meta = readItemMeta(item);
        const catMatch = TRIVIA_OF_THE_WEEK_CATALOG.find((q) => q.slug === item.source_id);
        const src = catMatch || meta;
        return {
            slug: String(item.source_id || src.slug || 'quiz-1'),
            badge: stripDollarForChips(meta.badge || src.badge || 'Poker IQ'),
            categoryLabel: stripDollarForChips(meta.categoryLabel || src.categoryLabel || 'GTO Theory'),
            question: stripDollarForChips(meta.question || item.headline || src.question || ''),
            options: (Array.isArray(meta.options) && meta.options.length ? meta.options : src.options || []).map((o) => ({
                key: String(o.key || 'A'),
                label: stripDollarForChips(o.label || ''),
            })),
            answerKey: String(meta.answerKey || src.answerKey || 'B'),
            explanation: stripDollarForChips(meta.explanation || item.summary || src.explanation || ''),
            ctaUrl: `${siteOrigin}/hub/trivia`,
        };
    });
    const fallbackTrivia = TRIVIA_OF_THE_WEEK_CATALOG.slice(0, 4).map((q) => ({
        slug: q.slug,
        badge: stripDollarForChips(q.badge),
        categoryLabel: stripDollarForChips(q.categoryLabel),
        question: stripDollarForChips(q.question),
        options: (q.options || []).map((o) => ({ key: o.key, label: stripDollarForChips(o.label) })),
        answerKey: q.answerKey,
        explanation: stripDollarForChips(q.explanation),
        ctaUrl: `${siteOrigin}/hub/trivia`,
    }));
    const quizQuestions = [...vaultTrivia, ...fallbackTrivia]
        .filter((q, idx, arr) => q.question && arr.findIndex((x) => x.slug === q.slug) === idx)
        .slice(0, 4)
        .map((q, idx) => ({ ...q, number: idx + 1, correctKey: q.answerKey }));

    // Video & Tool Spotlights (pp. 36-37)
    const videoItems = dedupeByKey(
        bySection('video_highlight').map((v) => {
            const meta = readItemMeta(v);
            const vidId = String(meta.videoId || v.source_id || 'featured');
            const wPath = meta.watchPath || `/hub/video-library/watch/${encodeURIComponent(vidId)}`;
            const fullUrl = wPath.startsWith('http') ? wPath : `${siteOrigin}${wPath}`;
            const webImg = ensureFirstPartyMagazineImageUrl(v.vaulted_image_url);
            const masterImg = ensureFirstPartyMagazineImageUrl(v.vaulted_master_url || v.vaulted_image_url);
            return {
                videoId: vidId,
                headline: stripMagazineDashes(v.headline || 'High-Stakes Hand Breakdown'),
                summary: stripMagazineDashes(v.summary || 'Curated Smarter.Poker Video Library session'),
                sourceName: stripMagazineDashes(meta.sourceName || 'Verified Creator'),
                duration: String(meta.duration || ''),
                imageUrl: webImg,
                masterImageUrl: masterImg,
                url: fullUrl,
                qrUrl: fullUrl,
            };
        }),
        (v) => normalizeDedupeKey(v.headline) || v.videoId
    ).slice(0, 3);

    while (videoItems.length < 3) {
        const idx = videoItems.length + 1;
        const fallbackWatchUrl = `${siteOrigin}/hub/video-library`;
        videoItems.push({
            videoId: `curated-${idx}`,
            headline:
                idx === 1
                    ? 'Deep-Stack 3-Bet Pot Navigation & Turn Sizing Mastery'
                    : idx === 2
                      ? 'Final Table ICM Pressure & Short-Stack Reshove Clinic'
                      : 'Multi-Way Pot-Limit Omaha Equity Realization Lab',
            summary: 'Smarter.Poker Curated Video Library',
            sourceName: 'Smarter.Poker Studio',
            duration: '18:40',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            url: fallbackWatchUrl,
            qrUrl: fallbackWatchUrl,
        });
    }

    const toolItems = TOOL_SPOTLIGHT_CATALOG.slice(0, 4).map((t) => ({
        slug: t.slug,
        category: stripDollarForChips(t.category),
        headline: stripDollarForChips(t.title),
        summary: stripDollarForChips(t.tip),
        url: t.url,
        qrUrl: t.url,
    }));

    // Live Series Radar (pp. 42-43) - deduplicated by normalized headline, excluding >90-day year-long recurring placeholders
    // The issue prints after the month closes, so an event that has already
    // ended (by the draft date) is left out of the radar.
    const radarAsOfDate = new Date(Number(overrides?.nowMs) || Date.now()).toISOString().slice(0, 10);
    const seriesItems = bySection('series_calendar')
        .filter((s) => {
            const meta = readItemMeta(s);
            const lastDay = String(meta.endDate || meta.startDate || '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(lastDay) && lastDay < radarAsOfDate) return false;
            if (meta.startDate && meta.endDate) {
                const spanDays = (Date.parse(meta.endDate) - Date.parse(meta.startDate)) / 86_400_000;
                if (Number.isFinite(spanDays) && spanDays > 90) return false;
            }
            return true;
        })
        .map((s) => {
            const meta = readItemMeta(s);
            const headline = stripMagazineDashes(normalizeEditorialTitle(s.headline || ''));
            const venueName = stripMagazineDashes(meta.venueName || '');
            const city = stripMagazineDashes(meta.city || '');
            const state = stripMagazineDashes(meta.state || '');
            const dates = stripMagazineDashes(
                [meta.startDate, meta.endDate].filter(Boolean).join(' to ') || meta.schedule || 'Upcoming'
            );
            const locLabel = [venueName, city, state].filter(Boolean).join(', ');
            const rawSum = stripMagazineDashes(s.summary || '');
            const cleanSum =
                rawSum && !/^\([^)]+\)$/.test(rawSum)
                    ? rawSum
                    : locLabel
                      ? `${locLabel} • ${dates}`
                      : `Verified Championship Schedule • ${dates}`;
            return {
                headline,
                summary: cleanSum,
                venueName,
                city,
                state,
                dates,
                url: `${siteOrigin}/hub/poker-near-me`,
            };
        });
    // Real verified events only, never placeholder series (MAG LAW 36).
    const combinedSeries = dedupeByKey(
        seriesItems,
        (s) => normalizeDedupeKey(s.headline)
    ).slice(0, 10);

    // Featured Poker Rooms Directory (pp. 44-45) - deduplicated by normalized room core name + state
    const venueItems = bySection('featured_venue').map((v) => {
        const meta = readItemMeta(v);
        const vUrl = String(meta.venueUrl || v.source_url || `${siteOrigin}/hub/poker-near-me`);
        return {
            headline: stripMagazineDashes(v.headline),
            city: stripMagazineDashes(meta.city || ''),
            state: stripMagazineDashes(meta.state || ''),
            tables: Number(meta.tables || 0),
            summary: stripMagazineDashes(v.summary || 'Live NLH, PLO & Daily Tournaments'),
            url: vUrl,
            qrUrl: vUrl,
        };
    });
    // Rooms from the verified venue directory only; a remembered table count
    // is never printed as fact (MAG LAW 36).
    const combinedVenues = dedupeByKey(
        venueItems,
        (v) => normalizeVenueDedupeKey(v)
    ).slice(0, 10);

    // Promo Signup URL for p. 2 House Spread
    const promoSignupUrl = buildPromoSignupUrl(`${siteOrigin}/auth/signup`, { siteUrl: siteOrigin });

    // Editor's "First Hand" Note (p. 3)
    const editorNote = stripMagazineDashes(
        overrides?.editorNote ||
            `Welcome to Volume ${volNum}, ${issueLabel} (${periodLabel}) of ${MAGAZINE_MASTHEAD}. Built in the classic tradition of print poker journalism and powered by real-time solver math, live tour telemetry, and our 42-tool pro suite, every spread is engineered to sharpen your decisions whether you are flipping through on desktop, reading on mobile between hands, or picking up a print copy in your local cardroom.`
    );

    const issueStats = [
        { label: 'Print & Digital Pages', value: '48', detail: '12 Four-Page Signatures' },
        { label: 'Pro Poker Calculators', value: '42', detail: '100% Free Browser Suite' },
        hasRealPoy
            ? { label: 'POY Contenders Tracked', value: 'Top 25', detail: `${yearNum} Standings` }
            : { label: 'Title Winners Tracked', value: String(poyStandings.length || 0), detail: `${periodLabel} Champions Board` },
        { label: 'Specialty GTO Labs', value: '16+', detail: 'NLH, ICM, PLO4 & PLO5' },
        { label: 'Kings Club Welcome', value: '25 Chips', detail: 'With $1 VIP & 500 Diamonds' },
        { label: 'Live Series Horizon', value: '60 Days', detail: 'Coast-To-Coast Radar' },
    ];

    const monthName = periodLabel.split(' ')[0] || periodLabel;
    // House sections rotate: an issue keeps the slug it already printed, and a
    // new issue takes the next one no earlier issue has run this cycle.
    const featureSpotlight = chooseFeatureSpotlight({
        slug: overrides?.spotlightSlug,
        previousSlugs: overrides?.previousSpotlightSlugs,
    });
    const situationalHand = chooseSituationalHand({
        slug: overrides?.handSlug,
        previousSlugs: overrides?.previousHandSlugs,
    });
    const coverLines = [
        hasRealPoy
            ? `Player Of The Year: ${poyStandings[0]?.playerName || 'The Leader'} Sets The Pace (p. 20)`
            : `Champions Board: ${monthName}'s Title Winners (p. 20)`,
        kingsClubList.length
            ? `Kings Club 25450: ${monthName}'s Biggest Prize Pools (p. 24)`
            : `Kings Club 25450: Join The Midway Union Schedule (p. 24)`,
        `The Strategy Lab: NLH Overbets, ICM Pressure & PLO Wraps (p. 26)`,
    ];

    // Contents entries are short labels in the house style the editors set in
    // the November issue; the detail lives in each subtitle. Long story
    // headlines on the contents pages pushed entries off the page.
    const tocEntries = [
        makeTocEntry({ pageNumber: 3, endPageNumber: 3, title: 'First Hand: A Letter From The Editors', subtitle: 'Monthly telemetry, masthead & state of the game', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'editor_first_hand' }),
        makeTocEntry({ pageNumber: 6, endPageNumber: 9, title: 'The Rail: The Month In Poker', subtitle: 'Four pages of industry, tour & high-stakes headlines', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'news_rail' }),
        makeTocEntry({ pageNumber: 10, endPageNumber: 11, title: 'Capture The Moment', subtitle: 'Two-page championship photography showcase', group: 'features', groupLabel: 'Features & Cover Stories', kind: 'capture_the_moment_left' }),
        makeTocEntry({ pageNumber: 12, endPageNumber: 15, title: coverHeadline, subtitle: 'Four-page Cover Story investigation & key numbers', group: 'features', groupLabel: 'Features & Cover Stories', kind: 'cover_feature' }),
        makeTocEntry({ pageNumber: 16, endPageNumber: 17, title: secondaryHeadline, subtitle: 'Live circuit deep dive & field dynamics', group: 'features', groupLabel: 'Features & Cover Stories', kind: 'secondary_feature' }),
        makeTocEntry({ pageNumber: 18, endPageNumber: 19, title: featureSpotlight.name, subtitle: 'Feature Spotlight: what it does and how to use it in four steps', group: 'features', groupLabel: 'Features & Cover Stories', kind: 'feature_spotlight' }),
        makeTocEntry({ pageNumber: 20, endPageNumber: 21, title: hasRealPoy ? `${yearNum} Player Of The Year Top 25` : `Champions Board: ${monthName}'s Winners`, subtitle: hasRealPoy ? 'Official standings & monthly mover spotlights' : "The month's tournament champions at a glance", group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'poy_standings' }),
        makeTocEntry({ pageNumber: 22, endPageNumber: 23, title: 'Final Table', subtitle: 'Championship storylines & trophy winners', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'final_table_live' }),
        makeTocEntry({ pageNumber: 24, endPageNumber: 25, title: handOfMonthSpot ? 'Kings Club 25450 And The Biggest Pot Shared' : `Kings Club 25450: ${monthName}'s Biggest Prize Pools`, subtitle: 'Completed Club Arena events & Chips prize pools', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'kings_club_champions' }),
        makeTocEntry({ pageNumber: 26, endPageNumber: 27, title: 'NLH Solver Lab', subtitle: nlhSpot.title || 'Deep-stack geometry, EVs & community vote split', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'strategy_nlh' }),
        makeTocEntry({ pageNumber: 28, endPageNumber: 29, title: 'ICM Lab', subtitle: icmSpot.title || 'Pay-jump bubble factors & deal calculator math', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'strategy_icm' }),
        makeTocEntry({ pageNumber: 30, endPageNumber: 31, title: 'Omaha Lab', subtitle: ploSpot.title || 'PLO4/PLO5 nut blockers, wraps & equity realization', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'strategy_plo' }),
        makeTocEntry({ pageNumber: 32, endPageNumber: 33, title: 'AI Coach', subtitle: 'Positional leaks & shot-taking discipline', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'strategy_ai_coach' }),
        makeTocEntry({ pageNumber: 34, endPageNumber: 35, title: 'The Smarter.Poker Test', subtitle: 'Four questions with the full answer key', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'the_test_quiz' }),
        makeTocEntry({ pageNumber: 36, endPageNumber: 37, title: 'Video And Tool Spotlight', subtitle: 'Scan-to-watch hand breakdowns & pro utilities', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'video_tool_spotlight' }),
        makeTocEntry({ pageNumber: 38, endPageNumber: 39, title: `Hand Of The Month: ${situationalHand.title}`, subtitle: 'A hypothetical spot to solve, with the answer and the math on the next page', group: 'strategy', groupLabel: 'The Strategy Lab', kind: 'hand_of_the_month' }),
        makeTocEntry({ pageNumber: 40, endPageNumber: 41, title: 'New On Smarter.Poker', subtitle: `Features and upgrades shipped in ${monthName} and where to find each one`, group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'new_on_smarter_poker' }),
        makeTocEntry({ pageNumber: 42, endPageNumber: 45, title: 'Live Series Radar And Featured Poker Rooms', subtitle: 'Tournament stops over the next 60 days and cardrooms across America', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'live_series_radar' }),
        makeTocEntry({ pageNumber: 46, endPageNumber: 47, title: 'The Weekly Wire And Our Cardroom Program', subtitle: 'Free Tuesday email & print copies for your room', group: 'departments', groupLabel: 'Departments, Standings & Final Table', kind: 'cardroom_bundle_cta' }),
    ];

    // Capture The Moment pages print real photographs only, never a plate. A
    // story without one leaves the slot to art direction, which places a real
    // relevant photo or prints the page without a picture (the quality gate
    // then blocks the draft).
    const photoLeft = photos.resolve(photoEssayItems[0], { allowPlate: false });
    // The secondary feature's photo stands in only when there is no second
    // Capture story at all, so a photo never prints under another story's headline.
    const photoRight = photoEssayItems[1]
        ? photos.resolve(photoEssayItems[1], { allowPlate: false })
        : photos.resolve(secondaryFeatureItem, { allowPlate: false });
    const photoLeftImg = ensureFirstPartyMagazineImageUrl(photoLeft?.web || coverWebImage);
    const photoLeftMaster = ensureFirstPartyMagazineImageUrl(photoLeft?.master || coverMasterImage);
    const photoRightImg = ensureFirstPartyMagazineImageUrl(photoRight?.web || IMAGE_VAULT_FALLBACK_URL);
    const photoRightMaster = ensureFirstPartyMagazineImageUrl(photoRight?.master || photoRightImg);
    const secondaryPhoto = photos.resolve(secondaryFeatureItem, { allowPlate: true });
    const secondaryImg = ensureFirstPartyMagazineImageUrl(secondaryPhoto?.web || IMAGE_VAULT_FALLBACK_URL);
    const secondaryMaster = ensureFirstPartyMagazineImageUrl(secondaryPhoto?.master || secondaryImg);

    const rawPages = [
        // p. 1: front_cover
        {
            pageNumber: 1,
            kind: 'front_cover',
            department: 'Cover',
            tocGroup: 'features',
            runningHeader: MAGAZINE_MASTHEAD,
            headline: coverHeadline,
            subheadline: coverSubheadline,
            byline: MAGAZINE_TAGLINE,
            imageUrl: coverWebImage,
            masterImageUrl: coverMasterImage,
            ctaLabel: 'Read Issue Online',
            ctaUrl: `/hub/magazine/${slug}`,
            qrUrl: `${siteOrigin}/hub/magazine/${slug}`,
            items: coverLines.map((line, i) => ({ number: i + 1, headline: line, title: line })),
            paragraphs: [coverSubheadline],
            meta: {
                volumeIssueLine: `Vol. ${volNum} • ${issueLabelPlain} • ${periodLabel}`,
                coverLines,
                coverImageStoragePath,
            },
        },
        // p. 2: house_promo_spread (chip amounts strictly in Chips; the only `$` is the $1 VIP price)
        {
            pageNumber: 2,
            kind: 'house_promo_spread',
            department: 'Inside Front Cover',
            tocGroup: 'departments',
            runningHeader: 'Smarter.Poker & Kings Club 25450',
            headline: MAGAZINE_WELCOME_OFFER.headline,
            subheadline: MAGAZINE_WELCOME_OFFER.subheadline,
            byline: MAGAZINE_WELCOME_OFFER.byline,
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: MAGAZINE_WELCOME_OFFER.ctaLabel,
            ctaUrl: promoSignupUrl,
            qrUrl: promoSignupUrl,
            // The offer copy lives in one place (magazineSchema.mjs), so a new offer reaches every issue.
            paragraphs: welcomeOfferParagraphs(),
            stats: MAGAZINE_WELCOME_OFFER.stats.map((st) => ({ ...st })),
        },
        // p. 3: editor_first_hand
        {
            pageNumber: 3,
            kind: 'editor_first_hand',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: `First Hand • ${periodLabel}`,
            headline: 'First Hand: Precision At Every Decision Point',
            subheadline: `From The Smarter.Poker Editorial Desk • Vol. ${volNum}, ${issueLabel}`,
            byline: 'Smarter.Poker Editorial Board',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Explore Smarter.Poker Hub',
            ctaUrl: '/hub',
            qrUrl: `${siteOrigin}/hub`,
            paragraphs: [
                editorNote,
                'Every Tuesday our Weekly Wire intelligence brief captures breaking storylines, fresh solver spots, and live tournament action; each month those verified highlights crystallize into this 48-page edition.',
            ],
            pullQuote: 'Great poker is built one disciplined range decision at a time, at the felt and in the lab.',
            stats: issueStats,
            items: [
                { role: 'Publication', name: MAGAZINE_MASTHEAD },
                { role: 'Editorial & Solver Lab', name: 'Smarter.Poker Strategy & News Desk' },
                { role: 'Live Tour & Venue Data', name: 'Poker Near Me Verification Team' },
                { role: 'Cardroom Print Distribution', name: 'Oak Lawn, IL Print Operations' },
            ],
        },
        // p. 4: toc_left
        {
            pageNumber: 4,
            kind: 'toc_left',
            department: 'Table Of Contents',
            tocGroup: 'features',
            runningHeader: `Contents • ${periodLabel}`,
            headline: 'In This Issue: Features & Departments',
            subheadline: `Vol. ${volNum} • ${issueLabelPlain} • ${periodLabel}`,
            imageUrl: coverWebImage,
            masterImageUrl: coverMasterImage,
            ctaLabel: 'Jump To Cover Story',
            ctaUrl: `/hub/magazine/${slug}`,
            qrUrl: `${siteOrigin}/hub/magazine/${slug}`,
            items: tocEntries.filter((t) => t.group === 'features' || (t.group === 'departments' && t.pageNumber <= 25)),
        },
        // p. 5: toc_right
        {
            pageNumber: 5,
            kind: 'toc_right',
            department: 'Table Of Contents',
            tocGroup: 'strategy',
            runningHeader: `Contents • The Strategy Lab & Directories`,
            headline: 'The Strategy Lab, Tour Radar & Room Guide',
            subheadline: 'Click Any Entry Online Or Scan Any Page In Print',
            imageUrl: nlhSpot.cardImageUrl,
            masterImageUrl: nlhSpot.cardImageUrl,
            ctaLabel: 'Open Hand Lab',
            ctaUrl: '/hub/training/hand-lab',
            qrUrl: `${siteOrigin}/hub/training/hand-lab`,
            items: tocEntries.filter((t) => t.group === 'strategy' || t.pageNumber > 25),
        },
        // pp. 6-9: news_rail (4 pages)
        ...[0, 1, 2, 3].map((railIdx) => {
            const slice = combinedBriefs.slice(railIdx * 3, railIdx * 3 + 3);
            const railTitles = [
                'The Rail: Global Tour & High-Stakes Briefs',
                'The Rail: Cardroom Growth & Industry Pulse',
                'The Rail: Tournament Formats & Rules Watch',
                'The Rail: Online & Ecosystem Intelligence',
            ];
            // The page's lead picture is the first brief with a real photo; a plate leads only when no brief has one.
            const leadBrief = slice.find((b) => b?.imageUrl && !isMagazineFallbackImageUrl(b.imageUrl) && !photos.isPlateUrl(b.imageUrl)) || slice[0];
            const leadImg = leadBrief?.imageUrl || IMAGE_VAULT_FALLBACK_URL;
            const leadMasterImg = leadBrief?.masterImageUrl || leadImg;
            return {
                pageNumber: 6 + railIdx,
                kind: 'news_rail',
                department: 'Departments, Standings & Final Table',
                tocGroup: 'departments',
                runningHeader: `The Rail • Page ${railIdx + 1} Of 4`,
                headline: railTitles[railIdx],
                // The deck names what this page's own briefs are about, or there is none.
                subheadline: storiesDeck(slice),
                byline: 'Smarter.Poker News Desk',
                imageUrl: leadImg,
                masterImageUrl: leadMasterImg,
                ctaLabel: 'More On News Hub',
                ctaUrl: '/hub/news',
                qrUrl: `${siteOrigin}/hub/news`,
                items: slice,
                paragraphs: [],
            };
        }),
        // p. 10: capture_the_moment_left
        {
            pageNumber: 10,
            kind: 'capture_the_moment_left',
            department: 'Features & Cover Stories',
            tocGroup: 'features',
            runningHeader: 'Capture The Moment • Spread I',
            headline: stripMagazineDashes(photoEssayItems[0]?.headline || 'Under The Championship Lights'),
            // No stock deck: the photo's own story speaks below it.
            subheadline: '',
            byline: 'Smarter.Poker Visual Vault',
            imageUrl: photoLeftImg,
            masterImageUrl: photoLeftMaster,
            ctaLabel: 'View Issue Gallery',
            ctaUrl: `/hub/magazine/${slug}`,
            qrUrl: `${siteOrigin}/hub/magazine/${slug}`,
            paragraphs: [
                photoEssayItems[0]
                    ? buildCleanNonEchoingDeck({
                          title: photoEssayItems[0].headline || '',
                          rawSummary: photoEssayItems[0].summary || '',
                          paragraphs: String(photoEssayItems[0].body_text || '').split(/\n{2,}/),
                          sourceName: readItemMeta(photoEssayItems[0]).byline || 'Smarter.Poker Visual Vault',
                          category: 'Championship Spotlight',
                      })
                    : 'Deep into the final two tables, chip stacks compress, cameras close in, and hours of disciplined preparation converge on a single river decision.',
            ],
            pullQuote: '',
        },
        // p. 11: capture_the_moment_right
        {
            pageNumber: 11,
            kind: 'capture_the_moment_right',
            department: 'Features & Cover Stories',
            tocGroup: 'features',
            runningHeader: 'Capture The Moment • Spread II',
            headline: stripMagazineDashes(photoEssayItems[1]?.headline || 'The Championship Rail & Trophy Moment'),
            subheadline: '',
            byline: 'Smarter.Poker Visual Vault',
            imageUrl: photoRightImg,
            masterImageUrl: photoRightMaster,
            ctaLabel: 'Explore Live Series',
            ctaUrl: '/hub/poker-near-me/lobby',
            qrUrl: `${siteOrigin}/hub/poker-near-me`,
            paragraphs: [
                photoEssayItems[1]
                    ? buildCleanNonEchoingDeck({
                          title: photoEssayItems[1].headline || '',
                          rawSummary: photoEssayItems[1].summary || '',
                          paragraphs: String(photoEssayItems[1].body_text || '').split(/\n{2,}/),
                          sourceName: readItemMeta(photoEssayItems[1]).byline || 'Smarter.Poker Visual Vault',
                          category: 'Championship Spotlight',
                      })
                    : 'From packed Day 1 cardroom floors to the final river showdown, live poker continues drawing surging fields across every major stop.',
            ],
        },
        // pp. 12-15: cover_feature. The lead story flows across its pages; a page it
        // does not fill carries another real story of the month (planFeatureRun).
        ...coverRun.map((planned, partIdx) => {
            const other = planned.item;
            const otherMeta = readItemMeta(other);
            return {
                pageNumber: 12 + partIdx,
                kind: 'cover_feature',
                department: 'Features & Cover Stories',
                tocGroup: 'features',
                runningHeader: `Cover Story • Part ${partIdx + 1} Of 4`,
                headline: other
                    ? stripMagazineDashes(other.headline)
                    : partIdx === 0
                      ? coverHeadline
                      : `${coverHeadline} (Continued)`,
                // Only the opener carries a deck. Continuation pages are marked "Continued" by the
                // renderer; invented strategy subtitles on a news story read as filler.
                subheadline: partIdx === 0 && !other ? coverSubheadline : '',
                kicker: planned.kicker,
                byline: stripMagazineDashes(
                    other
                        ? otherMeta.reportedBy || otherMeta.byline || other.author_byline || 'Smarter.Poker News Desk'
                        : readItemMeta(leadCoverItem).byline || 'Smarter.Poker Feature Desk'
                ),
                imageUrl: coverWebImage,
                masterImageUrl: coverMasterImage,
                ctaLabel: 'Train Championship Spots',
                ctaUrl: '/hub/training/hand-lab',
                qrUrl: `${siteOrigin}/hub/training/hand-lab`,
                paragraphs: planned.paragraphs,
                // Pull quotes are lifted from the story itself by finalizeMagazineIssueManifest,
                // and the issue stats already print on the editor page.
                pullQuote: '',
                stats: [],
            };
        }),
        // pp. 16-17: secondary_feature, planned the same way.
        ...secondaryRun.map((planned, idx) => {
            const other = planned.item;
            const otherMeta = readItemMeta(other);
            return {
                pageNumber: 16 + idx,
                kind: 'secondary_feature',
                department: 'Features & Cover Stories',
                tocGroup: 'features',
                runningHeader: `Circuit Feature • Page ${idx + 1} Of 2`,
                headline: other
                    ? stripMagazineDashes(other.headline)
                    : idx === 0
                      ? secondaryHeadline
                      : `${secondaryHeadline} (Continued)`,
                subheadline: idx === 0 && !other ? secondaryDeck : '',
                kicker: planned.kicker,
                byline: stripMagazineDashes(
                    other
                        ? otherMeta.reportedBy || otherMeta.byline || other.author_byline || 'Smarter.Poker News Desk'
                        : 'Smarter.Poker Tour Desk'
                ),
                imageUrl: secondaryImg,
                masterImageUrl: secondaryMaster,
                ctaLabel: 'Open Push/Fold Tool',
                ctaUrl: '/tools/push-fold-calculator',
                qrUrl: `${siteOrigin}/tools/push-fold-calculator`,
                paragraphs: planned.paragraphs,
                pullQuote: '',
                stats: [],
            };
        }),
        // pp. 18-19: Feature Spotlight, one Smarter.Poker feature per issue in a
        // never-repeat rotation (it replaced the Inside Smarter.Poker list).
        ...buildFeatureSpotlightPages({ spotlight: featureSpotlight, siteOrigin, startPage: 18 }),
        // pp. 20-21: poy_standings (2 pages). Real standings when a feed exists,
        // otherwise the Champions Board of real title-winning headlines.
        ...[0, 1].map((idx) => {
            // A real POY table runs 12 then 13. A Champions Board shares its rows
            // across both pages so neither page prints empty.
            const firstPageRows = hasRealPoy ? 12 : Math.min(12, Math.ceil(poyStandings.length / 2));
            const rows = idx === 0 ? poyStandings.slice(0, firstPageRows) : poyStandings.slice(firstPageRows, firstPageRows + 13);
            const common = {
                pageNumber: 20 + idx,
                kind: 'poy_standings',
                department: 'Departments, Standings & Final Table',
                tocGroup: 'departments',
                imageUrl: IMAGE_VAULT_FALLBACK_URL,
                masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
                standings: rows,
                items: rows,
            };
            if (hasRealPoy) {
                return {
                    ...common,
                    kicker: 'Player Of The Year',
                    standingsLabels: { rank: 'Rank', player: 'Player', value: 'Points' },
                    runningHeader: `${yearNum} POY • Ranks ${idx === 0 ? '1-12' : '13-25'}`,
                    headline: `${yearNum} Player Of The Year Standings (Ranks ${idx === 0 ? '1-12' : '13-25'})`,
                    subheadline: idx === 0 ? `${poyStandings[0]?.playerName || 'The Leader'} Holds #1 Entering ${periodLabel}` : '',
                    byline: 'Standings Desk',
                    ctaLabel: 'View The Leaderboard',
                    ctaUrl: '/hub/leaderboards',
                    qrUrl: `${siteOrigin}/hub/leaderboards`,
                };
            }
            return {
                ...common,
                kicker: 'Champions Board',
                standingsLabels: { rank: '#', player: 'Title Winner', value: 'Source' },
                runningHeader: `Champions Board • Page ${idx + 1} Of 2`,
                headline: idx === 0 ? `Champions Board: ${monthName}'s Title Winners` : 'Champions Board: More Title Winners',
                subheadline: idx === 0 ? 'The Latest Major Titles On The Tournament Circuit' : '',
                byline: 'Tour Results Desk',
                ctaLabel: 'Read The News Hub',
                ctaUrl: '/hub/news',
                qrUrl: `${siteOrigin}/hub/news`,
            };
        }),
        // pp. 22-23: final_table_live (2 pages)
        ...[0, 1].map((idx) => {
            const ftSlice = finalTableItems.slice(idx * 2, idx * 2 + 2);
            const mappedFt =
                ftSlice.length > 0
                      ? ftSlice.map((f) => {
                            const meta = readItemMeta(f);
                            const byline = stripMagazineDashes(meta.byline || f.author_byline || 'Tournament Results Desk');
                            const ftPhoto = photos.resolve(f, { allowPlate: true });
                            const webImg = ensureFirstPartyMagazineImageUrl(ftPhoto?.web || printableSourceImageUrl(f));
                            const masterImg = ensureFirstPartyMagazineImageUrl(
                                ftPhoto?.master || ftPhoto?.web || printableSourceImageUrl(f)
                            );
                            const headline = stripMagazineDashes(f.headline);
                            const fParas = String(f.body_text || '')
                                .split(/\n{2,}/)
                                .map((p) => stripScraperBylinePrefix(p))
                                .filter(Boolean);
                            const summary = buildCleanNonEchoingDeck({
                                title: headline,
                                rawSummary: f.summary || '',
                                paragraphs: fParas,
                                sourceName: byline,
                                category: meta.category || 'Tournament Results',
                            });
                            return {
                                headline,
                                summary,
                                byline,
                                sourceName: byline,
                                imageUrl: webImg,
                                masterImageUrl: masterImg,
                                url: resolvePokerNewsArticleUrl(f, siteOrigin),
                            };
                        })
                      : combinedBriefs.slice(idx * 2, idx * 2 + 2);
            const leadFt = mappedFt.find((f) => f?.imageUrl && !isMagazineFallbackImageUrl(f.imageUrl) && !photos.isPlateUrl(f.imageUrl)) || mappedFt[0];
            const leadFtWeb = leadFt?.imageUrl || IMAGE_VAULT_FALLBACK_URL;
            const leadFtMaster = leadFt?.masterImageUrl || leadFtWeb;
            return {
                pageNumber: 22 + idx,
                kind: 'final_table_live',
                department: 'Departments, Standings & Final Table',
                tocGroup: 'departments',
                runningHeader: `Final Table Results • Page ${idx + 1} Of 2`,
                headline:
                    idx === 0
                        ? 'Final Table: Major Circuit Results & Trophy Winners'
                        : 'Final Table: Breakthrough Runs & Championship Storylines',
                subheadline: storiesDeck(mappedFt),
                byline: 'Tournament Results Desk',
                imageUrl: leadFtWeb,
                masterImageUrl: leadFtMaster,
                ctaLabel: 'Browse Tour Radar',
                ctaUrl: '/hub/poker-near-me/lobby',
                qrUrl: `${siteOrigin}/hub/poker-near-me`,
                items: mappedFt,
                paragraphs: [],
            };
        }),
        // pp. 24-25: kings_club_champions (2 pages, strictly Chips, ZERO `$`)
        ...[0, 1].map((idx) => {
            // With Hand Of The Month on page 25, that page keeps two results and
            // gives the rest of its space to the hand.
            const withHand = idx === 1 && Boolean(handOfMonthSpot);
            const kcSlice = withHand ? kingsClubList.slice(3, 5) : kingsClubList.slice(idx * 3, idx * 3 + 3);
            return {
                pageNumber: 24 + idx,
                kind: 'kings_club_champions',
                department: 'Departments, Standings & Final Table',
                tocGroup: 'departments',
                runningHeader: `Kings Club 25450 • Page ${idx + 1} Of 2`,
                headline:
                    idx === 0
                        ? `Kings Club 25450: ${monthName}'s Biggest Prize Pools`
                        : withHand
                          ? kcSlice.length
                              ? 'More Kings Club Results And The Hand Of The Month'
                              : `The Club Arena Hand Of The Month For ${monthName}`
                          : 'More Completed Majors On The Midway Union Schedule',
                subheadline:
                    idx === 0
                        ? `Completed Club Arena Events Open To Kings Club Players In ${periodLabel}`
                        : '',
                kicker: 'Kings Club 25450',
                byline: 'Club Arena Competition Desk',
                imageUrl: IMAGE_VAULT_FALLBACK_URL,
                masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
                ctaLabel: withHand ? 'Watch The Full Replay' : 'Enter Kings Club 25450',
                ctaUrl: withHand ? handOfMonthSpot.replayPath : '/hub/club-arena/?join=25450',
                // Page 24 prints the join QR; page 25 prints the replay link instead.
                qrUrl: withHand ? '' : `${siteOrigin}/hub/club-arena/?join=25450`,
                ...(withHand ? { spot: handOfMonthSpot } : {}),
                // Without the hand, page 25 runs short: a pull quote on the
                // month's biggest event fills it instead of a blank bottom.
                ...(idx === 1 && !withHand && kingsClubList[0] && Number(kingsClubList[0].players) > 0
                    ? {
                          pullQuote: `${kingsClubList[0].name} led ${monthName} with a ${kingsClubList[0].prizePoolLabel} prize pool from ${Number(kingsClubList[0].players).toLocaleString('en-US')} players.`,
                      }
                    : {}),
                standings: kcSlice,
                items: kcSlice.map((k) => ({
                    rank: k.rank,
                    name: k.name,
                    gameType: k.gameType,
                    headline: `${k.name} (${k.gameType})`,
                    summary: `Prize Pool: ${k.prizePoolLabel} • Buy-In: ${k.buyInLabel}`,
                    eventDetail: k.eventDetail,
                    eventName: k.eventDetail,
                    prizePoolChips: k.prizePoolChips,
                    prizeChips: k.prizeChips,
                    buyInChips: k.buyInChips,
                    prizePoolLabel: k.prizePoolLabel,
                    prizeLabel: k.prizePoolLabel,
                    buyInLabel: k.buyInLabel,
                    players: k.players,
                })),
                paragraphs:
                    idx === 0
                        ? [
                              'Every tournament inside Kings Club (Club Code 25450) settles automatically in Chips on the Smarter.Poker Club Arena engine, featuring NLH, PLO4, PLO5, PKO, and Spin formats.',
                          ]
                        : [],
            };
        }),
        // pp. 26-27: strategy_nlh (2 pages: setup vs verdict)
        {
            pageNumber: 26,
            kind: 'strategy_nlh',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'NLH Solver Lab • Setup & Action Tree',
            headline: `NLH Deep-Stack Lab: ${nlhSpot.title}`,
            subheadline: `${nlhSpot.category} • 6-Max Cash & Deep-Stack Decision Point`,
            byline: 'Smarter.Poker GTO Lab',
            imageUrl: nlhSpot.cardImageUrl,
            masterImageUrl: nlhSpot.cardImageUrl,
            ctaLabel: 'Play Spot In Hand Lab',
            ctaUrl: nlhSpot.ctaPath,
            qrUrl: nlhSpot.handLabUrl,
            spot: nlhSpot,
            items: nlhSpot.options,
            paragraphs: spotSetupParagraphs(
                nlhSpot,
                'Before turning your eyes to Page 27, lock in your exact action and sizing choice from Options A, B, and C, then compare your intuition against the solver equilibrium and Weekly Wire reader vote.'
            ),
            meta: { spreadHalf: 'setup' },
        },
        {
            pageNumber: 27,
            kind: 'strategy_nlh',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'NLH Solver Lab • Equilibrium Verdict',
            headline: spotVerdictHeadline(nlhSpot, 'nlh'),
            subheadline: `Recommended Line: Option ${nlhSpot.correctKey} • ${nlhSpot.writeup ? `${nlhSpot.verdictLabel}: ${nlhSpot.solverFrequency}` : 'Community Vote Vs. GTO'}`,
            byline: 'Smarter.Poker GTO Lab',
            imageUrl: nlhSpot.cardImageUrl,
            masterImageUrl: nlhSpot.cardImageUrl,
            ctaLabel: 'Drill More NLH Spots',
            ctaUrl: nlhSpot.ctaPath,
            qrUrl: nlhSpot.handLabUrl,
            spot: nlhSpot,
            paragraphs: spotVerdictParagraphs(nlhSpot),
            meta: { spreadHalf: 'verdict' },
        },
        // pp. 28-29: strategy_icm (2 pages: setup vs verdict)
        {
            pageNumber: 28,
            kind: 'strategy_icm',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'Tournament ICM Lab • Final Table Pressure',
            headline: `Tournament ICM Lab: ${icmSpot.title}`,
            subheadline: `${icmSpot.category} • Navigating Asymmetric Pay-Jump Risk`,
            byline: 'Smarter.Poker Tournament Lab',
            imageUrl: icmSpot.cardImageUrl,
            masterImageUrl: icmSpot.cardImageUrl,
            ctaLabel: 'Open ICM Calculator',
            ctaUrl: '/tools/icm-calculator',
            qrUrl: `${siteOrigin}/tools/icm-calculator`,
            spot: icmSpot,
            items: icmSpot.options,
            paragraphs: spotSetupParagraphs(
                icmSpot,
                'Chip EV and tournament equity diverge sharply whenever micro-stacks sit on the brink of elimination while a covering big stack opens ahead of you.'
            ),
            meta: { spreadHalf: 'setup' },
        },
        {
            pageNumber: 29,
            kind: 'strategy_icm',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'Tournament ICM Lab • Bubble Factor Math',
            headline: spotVerdictHeadline(icmSpot, 'icm'),
            subheadline: `Recommended Action: Option ${icmSpot.correctKey} • ${icmSpot.writeup ? `${icmSpot.verdictLabel}: ${icmSpot.solverFrequency}` : 'Scan Below To Run Custom Stacks'}`,
            byline: 'Smarter.Poker Tournament Lab',
            imageUrl: icmSpot.cardImageUrl,
            masterImageUrl: icmSpot.cardImageUrl,
            ctaLabel: 'Run ICM Deal Math',
            ctaUrl: '/tools/icm-calculator',
            qrUrl: `${siteOrigin}/tools/icm-calculator`,
            spot: icmSpot,
            paragraphs: spotVerdictParagraphs(
                icmSpot,
                'Scan the QR badge on this page at any live final table to compare Chip-Chop, Even-Split, and exact ICM numbers on your phone in seconds.'
            ),
            meta: { spreadHalf: 'verdict' },
        },
        // pp. 30-31: strategy_plo (2 pages: setup vs verdict)
        {
            pageNumber: 30,
            kind: 'strategy_plo',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'Pot-Limit Omaha Lab • PLO4 & PLO5',
            headline: `Omaha Multi-Way Lab: ${ploSpot.title}`,
            subheadline: `${ploSpot.category} • Nut Blockers, Redraws & SPR Discipline`,
            byline: 'Smarter.Poker Omaha Desk',
            imageUrl: ploSpot.cardImageUrl,
            masterImageUrl: ploSpot.cardImageUrl,
            ctaLabel: ploSpot.handLabUrl.includes('/hand-lab') ? 'Train PLO In Hand Lab' : 'Open The PLO Matchup',
            ctaUrl: ploSpot.ctaPath,
            qrUrl: ploSpot.handLabUrl,
            spot: ploSpot,
            items: ploSpot.options,
            paragraphs: spotSetupParagraphs(
                ploSpot,
                'In four-card and five-card Pot-Limit Omaha, bare non-nut draws and unbacked wraps routinely get quartered or freerolled when stacks go in without redraw protection.'
            ),
            meta: { spreadHalf: 'setup' },
        },
        {
            pageNumber: 31,
            kind: 'strategy_plo',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'Pot-Limit Omaha Lab • Solver Breakdown',
            headline: spotVerdictHeadline(ploSpot, 'plo'),
            subheadline: `Recommended Line: Option ${ploSpot.correctKey} • ${ploSpot.writeup ? `${ploSpot.verdictLabel}: ${ploSpot.solverFrequency}` : 'Counting Clean Nut Outs'}`,
            byline: 'Smarter.Poker Omaha Desk',
            imageUrl: ploSpot.cardImageUrl,
            masterImageUrl: ploSpot.cardImageUrl,
            ctaLabel: 'Open PLO Outs Tool',
            ctaUrl: '/tools/plo-outs-calculator',
            qrUrl: `${siteOrigin}/tools/plo-outs-calculator`,
            spot: ploSpot,
            paragraphs: spotVerdictParagraphs(
                ploSpot,
                'Use the free Smarter.Poker PLO Wrap & Redraw Outs Counter between sessions to separate 13-to-20 card nut wraps from dominated sucker-end straight draws.'
            ),
            meta: { spreadHalf: 'verdict' },
        },
        // pp. 32-33: strategy_ai_coach (2 pages)
        {
            pageNumber: 32,
            kind: 'strategy_ai_coach',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'AI Personal Assistant • Leak-Busting Column',
            headline: 'Three Silent Positional Leaks Draining Winrates (And How To Fix Them)',
            // The deck names the three leaks the column covers, nothing more.
            subheadline: 'Small Blind Flats, Multiway C-Bets And Blockers On Paired Rivers',
            byline: 'Smarter.Poker AI Coaching Column',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Open EV Heatmap',
            ctaUrl: '/hub/training/ev-heatmap',
            qrUrl: `${siteOrigin}/hub/training/ev-heatmap`,
            paragraphs: [
                '1. Over-Flatting Out Of The Small Blind: Calling raises cold from the Small Blind invites Big Blind squeezes and forces out-of-position play with uncapped opponents behind. Shift toward a disciplined 3-bet-or-fold construction outside high-implied-odds multiway spots.',
                '2. Autopilot 65% C-Betting Multiway: What prints heads-up bleeds chips 3-way and 4-way. Tighten flop continuation frequencies and use compact 25%-33% stabs when checking is close.',
                '3. Skipping Blocker Checks On Paired Rivers: Before hero-calling or firing a third barrel, verify whether your suits block Villain value combos or Villain missed front-door draws.',
            ],
            pullQuote: 'Fixing your worst two positional leaks raises net winrate faster than memorizing obscure edge cases.',
        },
        {
            pageNumber: 33,
            kind: 'strategy_ai_coach',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'AI Personal Assistant • Bankroll Discipline',
            headline: 'Structured Shot-Taking & Downswing Shield Architecture',
            subheadline: 'A Three-Buy-In Shot Budget, A Stop-Loss Rule And A Five-Minute Warmup',
            byline: 'Smarter.Poker Bankroll Lab',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Check Bankroll Coach',
            ctaUrl: '/hub/training/bankroll-coach',
            qrUrl: `${siteOrigin}/hub/training/bankroll-coach`,
            paragraphs: [
                'Every winning player experiences 15-to-30 buy-in MTT swings and multi-session cash variance. Pre-committing a hard three-buy-in shot budget before testing the next stake removes tilt-driven chase decisions.',
                'Pair a 5-minute pre-session warmup with an explicit stop-loss rule whenever table quality degrades or fatigue creeps past your A-game window.',
            ],
            stats: [
                { label: 'Live Cash Cushion', value: '30-40 BI', detail: 'Low Risk-Of-Ruin Baseline' },
                { label: 'MTT Roll Standard', value: '100-150 BI', detail: 'Large-Field Variance Buffer' },
                { label: 'Shot-Take Trigger', value: '3-5 BI', detail: 'Pre-Set Step-Down Rule' },
            ],
        },
        // pp. 34-35: the_test_quiz (2 pages)
        {
            pageNumber: 34,
            kind: 'the_test_quiz',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'The Smarter.Poker Test • Questions 1-2',
            headline: 'The Smarter.Poker Test: Monthly Poker IQ Challenge',
            subheadline: 'Select Your Answers Interactive Online Or Check The Print Key On Page 35',
            byline: 'Smarter.Poker Trivia V3 Arena',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Play Live Trivia Arena',
            ctaUrl: '/hub/trivia',
            qrUrl: `${siteOrigin}/hub/trivia`,
            items: quizQuestions.slice(0, 2),
            meta: {
                allQuestions: quizQuestions,
            },
        },
        {
            pageNumber: 35,
            kind: 'the_test_quiz',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'The Smarter.Poker Test • Questions 3-4 & Answer Key',
            headline: 'The Smarter.Poker Test: Questions 3-4 & Official Answer Key',
            subheadline: 'Scan Below For Head-To-Head ELO Trivia Duels & Daily Diamond Streaks',
            byline: 'Smarter.Poker Trivia V3 Arena',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Challenge A Player In Trivia',
            ctaUrl: '/hub/trivia',
            qrUrl: `${siteOrigin}/hub/trivia`,
            items: quizQuestions.slice(2, 4),
            meta: {
                allQuestions: quizQuestions,
                answerKey: quizQuestions.map((q) => ({
                    number: q.number,
                    answerKey: q.answerKey,
                    explanation: q.explanation,
                })),
            },
        },
        // pp. 36-37: video_tool_spotlight (2 pages)
        {
            pageNumber: 36,
            kind: 'video_tool_spotlight',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: 'Video Library Spotlight • Scan To Watch',
            headline: 'Top Curated Strategy Videos Of The Month',
            subheadline: 'Scan Any QR Code Or Click To Watch Instant Hand-By-Hand Breakdowns',
            byline: 'Smarter.Poker Video Library',
            imageUrl: videoItems[0]?.imageUrl || IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: videoItems[0]?.masterImageUrl || videoItems[0]?.imageUrl || IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Open Video Library',
            ctaUrl: '/hub/video-library',
            qrUrl: videoItems[0]?.qrUrl || `${siteOrigin}/hub/video-library`,
            items: videoItems,
        },
        {
            pageNumber: 37,
            kind: 'video_tool_spotlight',
            department: 'The Strategy Lab',
            tocGroup: 'strategy',
            runningHeader: `Pro Tool Spotlight • ${MAGAZINE_FREE_TOOL_COUNT} Free Utilities`,
            headline: 'Essential Pro Poker Calculators Of The Month',
            subheadline: 'Bookmark On Your Phone For Instant Table-Side & Post-Session Math',
            byline: 'Smarter.Poker Tools Suite',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: `Explore All ${MAGAZINE_FREE_TOOL_COUNT} Tools`,
            ctaUrl: '/tools',
            qrUrl: `${siteOrigin}/tools`,
            items: toolItems,
        },
        // pp. 38-39: Hand Of The Month, a hypothetical situational hand: the
        // spot and the question on the left, the answer on the right.
        ...buildHandOfTheMonthPages({ hand: situationalHand, siteOrigin, startPage: 38 }),
        // pp. 40-41: New On Smarter.Poker, what shipped this month (release notes registry).
        // The registry plus the notes the daily feature wire banked in the vault.
        ...buildNewOnSmarterPokerPages({
            period,
            monthName,
            siteOrigin,
            startPage: 40,
            notes: mergeReleaseNotes(RELEASE_NOTES, releaseNotesFromVault(activeItems)),
            // Reader favorites lead (Dan, 2026-12-23); none or too few keeps newest first.
            readerStats: overrides?.readerStats || null,
            now: new Date(Number(overrides?.nowMs) || Date.now()),
        }),
        // pp. 42-43: live_series_radar (2 pages)
        {
            pageNumber: 42,
            kind: 'live_series_radar',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: '60-Day Live Series Radar • National Stops',
            headline: 'Coast-To-Coast Upcoming 60-Day Live Series Schedule',
            subheadline: 'Major Championship Stops, Regional Festivals & Multi-Flight Open Events',
            byline: 'Poker Near Me Tour Desk',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Search Live Series Near You',
            ctaUrl: '/hub/poker-near-me/lobby',
            qrUrl: `${siteOrigin}/hub/poker-near-me`,
            items: combinedSeries.slice(0, 5),
        },
        {
            pageNumber: 43,
            kind: 'live_series_radar',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: '60-Day Live Series Radar • Regional & Daily',
            headline: 'Regional Stops & Recurring Cardroom Tournament Highlights',
            subheadline: 'Verify Real-Time Schedules & Guarantees Before You Travel',
            byline: 'Poker Near Me Tour Desk',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Open Live Poker Map',
            ctaUrl: '/hub/poker-near-me/lobby',
            qrUrl: `${siteOrigin}/hub/poker-near-me`,
            items: combinedSeries.slice(5, 10),
        },
        // pp. 44-45: poker_rooms_directory (2 pages)
        {
            pageNumber: 44,
            kind: 'poker_rooms_directory',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: 'Featured Poker Rooms • West & Las Vegas',
            headline: 'Featured Poker Rooms Across America: West & Las Vegas',
            subheadline: 'Verified Table Counts, Cash Spreads & Daily Tournament Action',
            byline: 'Poker Near Me Directory',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Find Rooms Near You',
            ctaUrl: '/hub/poker-near-me/lobby',
            qrUrl: `${siteOrigin}/hub/poker-near-me`,
            items: combinedVenues.slice(0, 5),
        },
        {
            pageNumber: 45,
            kind: 'poker_rooms_directory',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: 'Featured Poker Rooms • Texas, Midwest & East',
            headline: 'Featured Poker Rooms Across America: Texas, South & East Coast',
            subheadline: 'Scan To Check Live Waitlists, Hours & Upcoming Series',
            byline: 'Poker Near Me Directory',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Browse Full Directory',
            ctaUrl: '/hub/poker-near-me/lobby',
            qrUrl: `${siteOrigin}/hub/poker-near-me`,
            items: combinedVenues.slice(5, 10),
        },
        // pp. 46-47: cardroom_bundle_cta (Page 46 Weekly Wire vs Page 47 Cardrooms)
        {
            pageNumber: 46,
            kind: 'cardroom_bundle_cta',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: 'Smarter.Poker Weekly Wire • Free Tuesday Brief',
            headline: 'Never Miss A Tuesday: Subscribe Free To The Smarter.Poker Weekly Wire',
            subheadline: 'Fresh Solver Spots, Tour Results, Kings Club Schedules & Curated Tour Coverage',
            byline: 'Subscriber Services',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Subscribe To Weekly Wire',
            ctaUrl: '/hub/wire',
            qrUrl: `${siteOrigin}/hub/wire`,
            items: [
                {
                    title: 'Tuesday 14:00 UTC Intelligence Brief',
                    headline: 'Tuesday 14:00 UTC Intelligence Brief',
                    summary: 'Curated tournament headlines, live tour storylines and platform upgrades, free every Tuesday.',
                },
                {
                    title: 'Interactive Spot Of The Week Voting',
                    headline: 'Interactive Spot Of The Week Voting',
                    summary: 'Vote Option A, B, or C right from your inbox and compare reader splits against GTO solver frequencies.',
                },
                {
                    title: 'Weekly Poker IQ Challenge & Calculator Tips',
                    headline: 'Weekly Poker IQ Challenge & Calculator Tips',
                    summary: 'Sharpen pot odds, ICM and PLO wrap math with one-click drills and pro tool walkthroughs.',
                },
                {
                    title: 'Kings Club 25450 Schedule & Geo Tour Radar',
                    headline: 'Kings Club 25450 Schedule & Geo Tour Radar',
                    summary: 'See completed Club Arena events in Chips plus upcoming live series near your state.',
                },
            ],
            paragraphs: [
                'Every Tuesday at 14:00 UTC, the Smarter.Poker Weekly Wire brings curated tournament news, interactive Spot Of The Week voting and free pro calculator tips.',
                'Scan the QR badge or visit smarter.poker/hub/wire to subscribe in one click.',
            ],
            meta: {
                ctaVariant: 'weekly_wire',
            },
        },
        {
            pageNumber: 47,
            kind: 'cardroom_bundle_cta',
            department: 'Departments, Standings & Final Table',
            tocGroup: 'departments',
            runningHeader: 'Cardroom Print Program • Request Copies',
            headline: 'Poker Room Managers: Stock Smarter.Poker Magazine In Your Cardroom',
            subheadline: 'Request Monthly Bulk Print Bundles (5 To 1,000 Copies) + Free QR Table Tents',
            byline: 'Cardroom Distribution Desk',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Request Cardroom Print Bundle',
            ctaUrl: '/hub/magazine/poker-rooms',
            qrUrl: `${siteOrigin}/hub/magazine/poker-rooms`,
            items: [
                {
                    title: '48-Page Monthly Print Bundles',
                    headline: '48-Page Monthly Print Bundles',
                    summary: 'Shipped directly to verified poker room podiums, waiting lists, and brush desks.',
                },
                {
                    title: 'Complimentary Table-Tent QR Kit',
                    headline: 'Complimentary Table-Tent QR Kit',
                    summary: 'Players scan between hands to study GTO spots and view live tournament schedules.',
                },
                {
                    title: 'Featured Poker Near Me Placement',
                    headline: 'Featured Poker Near Me Placement',
                    summary: 'Partner cardrooms appear inside our print directory and geo-targeted Weekly Wire.',
                },
                {
                    title: 'Flexible 5 To 1,000 Copy Shipments',
                    headline: 'Flexible 5 To 1,000 Copy Shipments',
                    summary: 'Adjust monthly bundle counts or update shipping contacts anytime through our distribution desk.',
                },
            ],
            paragraphs: [
                'Give waiting-list players a true 48-page poker strategy and live-series magazine at your brush stand and lounge tables - complete with featured directory placement for verified partner rooms.',
                'Enroll your poker room in 60 seconds at smarter.poker/hub/magazine/poker-rooms.',
            ],
            stats: [
                { label: 'Bundle Range', value: '5-1,000', detail: 'Copies Per Month' },
                { label: 'Trim Format', value: '8.375x10.875', detail: 'Saddle-Stitch Glossy' },
            ],
            meta: {
                ctaVariant: 'cardrooms',
            },
        },
        // p. 48: back_cover
        {
            pageNumber: 48,
            kind: 'back_cover',
            department: 'Back Cover',
            tocGroup: 'departments',
            runningHeader: MAGAZINE_MASTHEAD,
            headline: 'Train Smarter. Find Live Action. Conquer Every Street.',
            subheadline: `GTO Hand Lab • ${MAGAZINE_FREE_TOOL_COUNT} Pro Calculators • Poker Near Me • Kings Club 25450`,
            byline: 'smarter.poker',
            imageUrl: IMAGE_VAULT_FALLBACK_URL,
            masterImageUrl: IMAGE_VAULT_FALLBACK_URL,
            ctaLabel: 'Visit Smarter.Poker',
            ctaUrl: '/',
            qrUrl: siteOrigin,
            paragraphs: [
                'One unified poker ecosystem built for serious tournament and cash-game players everywhere.',
            ],
            stats: [
                { label: 'Web Hub', value: 'smarter.poker', detail: 'Instant Browser Access' },
                { label: 'Kings Club', value: 'Code 25450', detail: 'Club Arena Lobby' },
            ],
        },
    ];

    // Pages whose rows link out: each row link carries its own print attribution.
    const ITEM_LINK_KINDS = new Set(['video_tool_spotlight', 'live_series_radar', 'poker_rooms_directory', 'new_on_smarter_poker']);
    const taggedPages = rawPages.map((p, idx) => {
        const pageNum = Number(p.pageNumber) || idx + 1;
        const pageKind = String(p.kind || '');
        const taggedQrUrl = p.qrUrl
            ? appendMagazineQrUtm(p.qrUrl, {
                  issuePeriod: period,
                  pageNumber: pageNum,
                  kind: pageKind,
              })
            : p.qrUrl;

        const taggedItems = Array.isArray(p.items)
            ? p.items.map((it) => {
                  if (!it || typeof it !== 'object') return it;
                  if (typeof it.qrUrl === 'string' && it.qrUrl) {
                      return {
                          ...it,
                          qrUrl: appendMagazineQrUtm(it.qrUrl, {
                              issuePeriod: period,
                              pageNumber: pageNum,
                              kind: pageKind,
                          }),
                      };
                  }
                  if (ITEM_LINK_KINDS.has(pageKind) && typeof it.url === 'string' && it.url) {
                      return {
                          ...it,
                          qrUrl: appendMagazineQrUtm(it.url, {
                              issuePeriod: period,
                              pageNumber: pageNum,
                              kind: pageKind,
                          }),
                      };
                  }
                  return it;
              })
            : p.items;

        return {
            ...p,
            ...(taggedQrUrl !== undefined ? { qrUrl: taggedQrUrl } : {}),
            ...(taggedItems !== undefined ? { items: taggedItems } : {}),
        };
    });

    const signaturePageCount = normalizeSignaturePageCount(taggedPages.length);
    const title = stripMagazineDashes(`${MAGAZINE_MASTHEAD} - ${issueLabel} (${periodLabel})`).slice(0, 240);

    const assembledManifest = normalizeIssueManifest({
        masthead: MAGAZINE_MASTHEAD,
        issueNumber: issueNum,
        volumeNumber: volNum,
        issuePeriod: period,
        periodLabel,
        slug,
        title,
        coverHeadline,
        coverSubheadline,
        coverLines,
        coverImageUrl: coverWebImage,
        editorNote,
        pageCount: signaturePageCount,
        toc: tocEntries,
        stats: issueStats,
        meta: {
            customCoverHeadline: Boolean(overrides?.customCoverHeadline ?? overrides?.coverHeadline),
            customCoverSubheadline: Boolean(overrides?.customCoverSubheadline ?? overrides?.coverSubheadline),
            coverImageStoragePath,
        },
        pages: taggedPages,
        // Only a hand an admin picked with the player's permission survives the normalizer.
        readerHand: normalizeManifestReaderHand(overrides?.readerHand),
    });

    // Art direction: one real picture per placement, no placeholders, brand art on
    // platform and ad pages, and QR codes only where a scan goes somewhere specific.
    // Last, the cover Dan picked for this issue, so no rebuild ever replaces it.
    return normalizeIssueManifest(applyCommissionedCover(finalizeMagazineIssueManifest(assembledManifest, { vaultItems })));
}

function isUniqueViolationError(err) {
    if (!err) return false;
    const code = String(err.code || '');
    const msg = String(err.message || err.details || '');
    return code === '23505' || /duplicate key|unique constraint|23505/i.test(msg);
}

async function readExistingIssueByPeriod(client, period) {
    if (!client || typeof client.from !== 'function') return null;
    try {
        let q = client.from('magazine_issues').select('*').eq('issue_period', period);
        if (typeof q.order === 'function') {
            q = q.order('created_at', { ascending: true });
        }
        if (typeof q.limit === 'function') {
            q = q.limit(3);
        }
        const { data } = await q;
        return Array.isArray(data) && data.length > 0 ? data[0] : null;
    } catch {
        return null;
    }
}

/**
 * The Feature Spotlight and Hand Of The Month slugs earlier issues printed,
 * oldest first, so the rotation never repeats one until all have run.
 */
async function readPreviousHouseSectionSlugs(client, period) {
    const out = { spotlightSlugs: [], handSlugs: [] };
    if (!client || typeof client.from !== 'function') return out;
    try {
        let q = client.from('magazine_issues').select('issue_period, manifest_json');
        if (typeof q.lt === 'function') q = q.lt('issue_period', period);
        if (typeof q.order === 'function') q = q.order('issue_period', { ascending: true });
        if (typeof q.limit === 'function') q = q.limit(120);
        const { data } = await q;
        const rows = (Array.isArray(data) ? data : [])
            .filter((r) => r && typeof r.issue_period === 'string' && r.issue_period < period)
            .sort((a, b) => (a.issue_period < b.issue_period ? -1 : a.issue_period > b.issue_period ? 1 : 0));
        for (const row of rows) {
            const { spotlightSlug, handSlug } = readHouseSectionSlugs(row.manifest_json);
            if (spotlightSlug) out.spotlightSlugs.push(spotlightSlug);
            if (handSlug) out.handSlugs.push(handSlug);
        }
    } catch {
        // No history reads as a fresh rotation.
    }
    return out;
}

async function computeNextIssueNumber(client) {
    if (!client || typeof client.from !== 'function') return 1;
    try {
        const { data: topRows } = await client
            .from('magazine_issues')
            .select('issue_number')
            .order('issue_number', { ascending: false })
            .limit(10);
        const maxNum = (topRows || []).reduce((acc, r) => Math.max(acc, Number(r?.issue_number || 0)), 0);
        return maxNum + 1;
    } catch {
        return 1;
    }
}

async function persistIssueAttempt(client, payload, existingId = null) {
    if (!client || typeof client.from !== 'function') {
        return payload;
    }
    let candidate = { ...payload };
    for (let colAttempt = 0; colAttempt < 8; colAttempt += 1) {
        let query;
        if (existingId) {
            query = client.from('magazine_issues').update(candidate).eq('id', existingId);
        } else {
            query = client.from('magazine_issues').insert(candidate);
        }
        const res = typeof query.select === 'function' ? await query.select('*').limit(2) : await query;
        if (!res?.error) {
            const row = Array.isArray(res?.data) ? res.data[0] : res?.data || candidate;
            return row || candidate;
        }

        const msg = String(res.error.message || res.error.details || '');
        const missingColMatch =
            msg.match(/Could not find the '([^']+)' column/i) ||
            msg.match(/column "([^"]+)" of relation "magazine_issues" does not exist/i) ||
            msg.match(/column "([^"]+)" does not exist/i);

        if (missingColMatch?.[1] && missingColMatch[1] in candidate) {
            delete candidate[missingColMatch[1]];
            continue;
        }
        throw res.error;
    }
    return candidate;
}

/**
 * Compiles and persists a monthly magazine issue row in `public.magazine_issues`.
 */
export async function compileMonthlyMagazineIssue(
    sb,
    {
        issuePeriod = '',
        status = '',
        coverHeadline = '',
        coverSubheadline = '',
        editorNote = '',
        pinnedVaultItemId = '',
        siteUrl = MAGAZINE_SITE_URL,
        force = false,
        nowMs = Date.now(),
        readerStats,
    } = {}
) {
    const client = await getSupabaseClient(sb);
    const period = isValidIssuePeriod(issuePeriod) ? String(issuePeriod).trim() : currentIssuePeriod();

    let vaultItems = [];
    try {
        let vq = client.from('magazine_vault_items').select('*').eq('issue_period', period);
        if (typeof vq.order === 'function') {
            vq = vq.order('is_pinned', { ascending: false }).order('editorial_score', { ascending: false });
        }
        const { data } = await vq.limit(1000);
        vaultItems = Array.isArray(data) ? data : [];
    } catch {
        vaultItems = [];
    }

    let existingIssue = await readExistingIssueByPeriod(client, period);
    // An issue an editor finished by hand is never regenerated from the vault
    // (the 1st-of-month run recompiles the month just ended), unless the
    // caller explicitly forces it (MAG LAW 26).
    if (!force && isEditoriallyLockedIssue(existingIssue)) {
        return {
            issue: existingIssue,
            manifest: existingIssue.manifest_json,
            vaultItemCount: vaultItems.length,
            editorialLocked: true,
        };
    }
    const previousHouseSlugs = await readPreviousHouseSectionSlugs(client, period);
    // Sold sponsor pages (p. 2, 47, 48) print only from APPROVED rows; a failed
    // read is recorded so the quality gate holds the issue instead of printing
    // a house ad over a paid page.
    let sponsorPlacements = [];
    let sponsorReadFailed = false;
    try {
        sponsorPlacements = await loadApprovedSponsorPlacements(client, period);
    } catch {
        sponsorReadFailed = true;
    }
    const hasExplicitHeadline = Boolean(String(coverHeadline || '').trim());
    const hasExplicitSubheadline = Boolean(String(coverSubheadline || '').trim());
    const hasNewPin = Boolean(String(pinnedVaultItemId || '').trim());

    // Player stories print only with the player's permission: granted consent
    // rows for this month, built from the facts the player agreed to. A read
    // failure returns none, so a failure can only ever leave a story out.
    const printableStories = await loadPrintablePlayerStories(client, period);
    // The Reader Hand Of The Month prints only when an admin approved and picked
    // it for this month, with the player's permission (readerHands.mjs). A read
    // failure returns none.
    const pickedReaderHand = await loadPickedReaderHand(client, period);
    // Reader favorites for New On Smarter.Poker: the cached numbers the daily
    // refresh keeps (readerFavorites.mjs); null or stale keeps newest first.
    const storedReaderStats = readerStats === undefined ? await readStoredReaderStats(client) : readerStats;

    let lastConflictError = null;
    for (let conflictAttempt = 0; conflictAttempt < 3; conflictAttempt += 1) {
        let issueNumber = Number(existingIssue?.issue_number || 0);
        if (!Number.isFinite(issueNumber) || issueNumber < 1) {
            issueNumber = await computeNextIssueNumber(client);
        }

        const year = Number(period.slice(0, 4)) || new Date().getUTCFullYear();
        const volumeNumber = Math.max(1, Number(existingIssue?.volume_number || year - 2025));

        const prevMeta = existingIssue?.manifest_json?.meta || {};
        const keepPrevCustomHeadline =
            !hasExplicitHeadline && !hasNewPin && prevMeta.customCoverHeadline === true;
        const keepPrevCustomSubheadline =
            !hasExplicitSubheadline && !hasNewPin && prevMeta.customCoverSubheadline === true;

        const resolvedHeadlineOverride = hasExplicitHeadline
            ? coverHeadline
            : keepPrevCustomHeadline
              ? existingIssue?.cover_headline || ''
              : '';
        const resolvedSubheadlineOverride = hasExplicitSubheadline
            ? coverSubheadline
            : keepPrevCustomSubheadline
              ? existingIssue?.cover_subheadline || ''
              : '';

        const ownHouseSlugs = readHouseSectionSlugs(existingIssue?.manifest_json);
        const effectiveOverrides = {
            slug: existingIssue?.slug || period,
            // A recompile keeps the spotlight and hand the issue already printed.
            spotlightSlug: ownHouseSlugs.spotlightSlug,
            handSlug: ownHouseSlugs.handSlug,
            previousSpotlightSlugs: previousHouseSlugs.spotlightSlugs,
            previousHandSlugs: previousHouseSlugs.handSlugs,
            coverHeadline: resolvedHeadlineOverride,
            coverSubheadline: resolvedSubheadlineOverride,
            customCoverHeadline: hasExplicitHeadline || keepPrevCustomHeadline,
            customCoverSubheadline: hasExplicitSubheadline || keepPrevCustomSubheadline,
            editorNote: editorNote || existingIssue?.editor_note || '',
            coverImageStoragePath: existingIssue?.cover_image_storage_path || null,
            pinnedVaultItemId,
            siteUrl,
            nowMs,
            // The picked Reader Hand Of The Month rides on the manifest the gate audits (readerHands.mjs).
            readerHand: pickedReaderHand,
            // The cached reader numbers (the daily refresh's run row); never PostHog here.
            readerStats: storedReaderStats,
        };

        // The compiler reads printable text only: an outlet's story carries our
        // own retelling, or its facts without the outlet's sentences (ownWords).
        // The gate below audits against the raw rows, so a copied run is caught.
        // Granted player stories ride on the manifest from here on (playerStories.mjs).
        const unsponsoredManifest = attachPlayerStoriesToManifest(buildMagazineManifestFromVault({
            issueNumber,
            volumeNumber,
            issuePeriod: period,
            vaultItems: printableVaultItems(vaultItems),
            overrides: effectiveOverrides,
        }), printableStories);
        // Sold pages print before the gate, so the gate audits what will print.
        const builtManifest = withSponsorPlacements(unsponsoredManifest, sponsorPlacements, {
            siteOrigin: String(siteUrl || MAGAZINE_SITE_URL).replace(/\/+$/, ''),
            period,
            readFailed: sponsorReadFailed,
        });
        // Every compile runs the quality gate (MAG LAW 36): copy is fitted to the
        // page, and the verdict travels with the issue at meta.qualityGate.
        const { manifest: gatedManifest, report: qualityGate } = runMagazineQualityGate(builtManifest, {
            vaultItems,
            now: new Date(nowMs),
        });
        // A live issue is never replaced by a recompile that fails the gate.
        if (existingIssue?.status === 'published' && !status && !qualityGate.passed) {
            return {
                issue: existingIssue,
                manifest: existingIssue.manifest_json,
                vaultItemCount: vaultItems.length,
                qualityGate,
                blockedByQualityGate: true,
            };
        }

        const nextStatus = status
            ? status
            : existingIssue?.status === 'published'
              ? 'published'
              : 'review';

        // A public issue's story addresses never move (magazineStoryPages.mjs): every write of a
        // published issue freezes its story slugs, seeded from the manifest that was live.
        const manifest =
            nextStatus === 'published'
                ? withFrozenStorySlugs(gatedManifest, existingIssue?.status === 'published' ? existingIssue.manifest_json : null)
                : gatedManifest;

        const nowIso = new Date().toISOString();
        const clampedTitle = (manifest.title || `${MAGAZINE_MASTHEAD} - ${period}`).slice(0, 240);
        const clampedCoverHeadline = (manifest.coverHeadline || 'Inside The Month In Poker').slice(0, 240);
        const clampedSlug = (manifest.slug || period).slice(0, 128);
        const storagePath =
            manifest.meta?.coverImageStoragePath || existingIssue?.cover_image_storage_path || null;

        const issuePayload = {
            issue_number: manifest.issueNumber,
            volume_number: manifest.volumeNumber,
            issue_period: period,
            slug: clampedSlug,
            title: clampedTitle,
            cover_headline: clampedCoverHeadline,
            cover_subheadline: manifest.coverSubheadline,
            editor_note: manifest.editorNote,
            cover_image_url: manifest.coverImageUrl,
            cover_image_storage_path: storagePath,
            status: nextStatus,
            page_count: manifest.pageCount,
            manifest_json: manifest,
            pdf_url: null,
            pdf_storage_path: null,
            ...(nextStatus === 'published' && !existingIssue?.published_at ? { published_at: nowIso } : {}),
            updated_at: nowIso,
        };

        try {
            const savedIssue = await persistIssueAttempt(client, issuePayload, existingIssue?.id || null);
            return {
                issue: {
                    ...(existingIssue?.id ? { id: existingIssue.id } : {}),
                    ...issuePayload,
                    ...(savedIssue || {}),
                    manifest_json: manifest,
                },
                manifest,
                vaultItemCount: vaultItems.length,
                qualityGate,
            };
        } catch (err) {
            if (isUniqueViolationError(err) && conflictAttempt < 2) {
                lastConflictError = err;
                existingIssue = await readExistingIssueByPeriod(client, period);
                continue;
            }
            throw err;
        }
    }

    throw lastConflictError || new Error('Unable to persist magazine issue after conflict retries');
}
