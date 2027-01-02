/**
 * Shared Pure Schema, Constants, Signature Math & Vector Helpers for Smarter.Poker Magazine
 *
 * IMPORTANT: Keep this module 100% pure ESM (zero Node `fs`/`crypto`/`sharp` imports)
 * so both client-side Flipbook/Print React components and server-side Compilers/Sitemaps
 * can import it cleanly under Webpack and Node 24.
 */
import QRCodeCore from 'qrcode/lib/core/qrcode.js';

export const MAGAZINE_MASTHEAD = 'Smarter.Poker Magazine';

/**
 * How many free tools the Smarter.Poker tools directory lists (/tools, "All 52
 * Tools"). Every page that counts the tools prints this number; the December
 * draft printed 42 on three pages while the site said 52 (2026-12-25).
 * __tests__/magazine-feature-runs.law.test.mjs fails when the directory's count moves.
 */
export const MAGAZINE_FREE_TOOL_COUNT = 52;

/**
 * The reader welcome offer on the inside front cover (p. 2), in one place.
 *
 * Why it lives here (2026-12-25): each issue stored its own copy of the offer
 * in manifest_json. When the offer changed on Dec 17, the published November
 * issue kept advertising the retired welcome package (chips, a month of free
 * VIP and Diamonds) until it was found by hand on Dec 25. The page is a house
 * ad, not editorial, so it must always show the offer that stands today:
 * normalizeIssueManifest prints this copy on every house welcome page of
 * every issue, and the PDF route treats a stored copy that differs as a stale
 * PDF. Change the offer here and every issue, web and PDF, follows.
 */
/** The most paragraph characters the house welcome page holds (its page budget in the quality gate). */
export const MAGAZINE_WELCOME_PARA_CHARS = 400;

export const MAGAZINE_WELCOME_OFFER = Object.freeze({
    headline: '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
    subheadline: `Join Kings Club (Club Code 25450) On Club Arena & Train With ${MAGAZINE_FREE_TOOL_COUNT} Free Pro Poker Tools`,
    byline: 'Exclusive Reader Welcome Offer',
    ctaLabel: 'Claim Your 500 Free Diamonds',
    paragraphs: Object.freeze([
        'Create your free account via the QR code or link on this page and verify your phone for 500 free Diamonds. Or join VIP for $1 for your first month and get 500 Diamonds plus 25 Chips in Kings Club (Club Code 25450), once per account with a verified phone.',
        'Take a seat in 24/7 No-Limit Holdem, PLO4, PLO5, private 1v1 Heads-Up matches, and 3-handed Spin games with sub-second dealing and live Bad Beat Jackpot pools.',
    ]),
    stats: Object.freeze([
        Object.freeze({ label: 'Kings Club Bonus', value: '25 Chips', detail: 'With $1 VIP, Club Code 25450' }),
        Object.freeze({ label: 'Phone Verify', value: '500 Diamonds', detail: 'Free, Once Per Account' }),
        Object.freeze({ label: 'Diamond Vault', value: '500 Diamonds', detail: 'With $1 First Month Of VIP' }),
    ]),
});

/** True for the house welcome page (p. 2 house ad), never a sold sponsor page. */
export function isHouseWelcomePage(page) {
    return Boolean(page) && page.kind === 'house_promo_spread' && !(page.meta && typeof page.meta === 'object' && page.meta.sponsor);
}

/**
 * The offer's paragraphs that fit the page, in order, the first always kept.
 * On 2026-12-26 the offer grew a second paragraph (413 of 400 characters);
 * the compile fitted it, but every stored issue reprinted it whole and the
 * release check found page 2 running past the page. Pure.
 */
export function welcomeOfferParagraphs(limit = MAGAZINE_WELCOME_PARA_CHARS) {
    const out = [];
    let used = 0;
    for (const p of MAGAZINE_WELCOME_OFFER.paragraphs) {
        if (out.length && used + p.length > limit) break;
        out.push(p);
        used += p.length;
    }
    return out;
}

/** The page with today's welcome offer printed on it; any other page unchanged. Pure. */
export function withCurrentWelcomeOffer(page) {
    if (!isHouseWelcomePage(page)) return page;
    const o = MAGAZINE_WELCOME_OFFER;
    return {
        ...page,
        headline: o.headline,
        subheadline: o.subheadline,
        byline: o.byline,
        ctaLabel: o.ctaLabel,
        paragraphs: welcomeOfferParagraphs(),
        stats: o.stats.map((st) => ({ ...st })),
    };
}

/** True when a stored house welcome page no longer shows today's offer. Pure. */
export function welcomeOfferIsStale(rawPages) {
    return (Array.isArray(rawPages) ? rawPages : []).some(
        (p) => isHouseWelcomePage(p) && String(p.headline || '') !== MAGAZINE_WELCOME_OFFER.headline
    );
}
export const MAGAZINE_TAGLINE = 'Strategy, Tournaments, Live Series & The Modern Poker Ecosystem';
export const MAGAZINE_SITE_URL = 'https://smarter.poker';
export const MAGAZINE_STORAGE_BUCKET = 'magazine-assets';
export const MAGAZINE_POSTAL_ADDRESS = 'PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453';

export const MAGAZINE_TRIM = Object.freeze({
    widthIn: 8.375,
    heightIn: 10.875,
    bleedIn: 0.125,
    safeMarginIn: 0.5,
    aspectRatio: '8.375 / 10.875',
    defaultPageCount: 48,
    minPageCount: 36,
    maxPageCount: 48,
});

export const MAGAZINE_SECTIONS = Object.freeze([
    'cover_candidate',
    'news_brief',
    'feature_story',
    'photo_essay',
    'tournament_result',
    'poy_snapshot',
    'strategy_spot',
    'trivia_quiz',
    'video_highlight',
    'platform_highlight',
    'series_calendar',
    'featured_venue',
]);

export const MAGAZINE_TOC_GROUPS = Object.freeze([
    { key: 'features', label: 'Features & Cover Stories' },
    { key: 'departments', label: 'Departments, Standings & Final Table' },
    { key: 'strategy', label: 'The Strategy Lab' },
]);

export const MAGAZINE_PAGE_KINDS = Object.freeze([
    'front_cover',
    'house_promo_spread',
    'editor_first_hand',
    'toc_left',
    'toc_right',
    'news_rail',
    'capture_the_moment_left',
    'capture_the_moment_right',
    'cover_feature',
    'secondary_feature',
    'feature_spotlight',
    'poy_standings',
    'final_table_live',
    'kings_club_champions',
    'strategy_nlh',
    'strategy_icm',
    'strategy_plo',
    'strategy_ai_coach',
    'the_test_quiz',
    'video_tool_spotlight',
    'hand_of_the_month',
    'new_on_smarter_poker',
    'live_series_radar',
    'poker_rooms_directory',
    'cardroom_bundle_cta',
    'back_cover',
]);

/**
 * Kinds an older stored issue may still print. New issues never compile them:
 * the Feature Spotlight replaced the Inside Smarter.Poker list on pp. 18-19 in
 * December 2026.
 */
export const MAGAZINE_RETIRED_PAGE_KINDS = Object.freeze(['platform_feature']);

const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

const US_STATE_CODES_SET = new Set([
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
    'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
    'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
    'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
    'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
    'DC',
]);

const US_STATE_NAME_TO_CODE = Object.freeze({
    alabama: 'AL',
    alaska: 'AK',
    arizona: 'AZ',
    arkansas: 'AR',
    california: 'CA',
    colorado: 'CO',
    connecticut: 'CT',
    delaware: 'DE',
    florida: 'FL',
    georgia: 'GA',
    hawaii: 'HI',
    idaho: 'ID',
    illinois: 'IL',
    indiana: 'IN',
    iowa: 'IA',
    kansas: 'KS',
    kentucky: 'KY',
    louisiana: 'LA',
    maine: 'ME',
    maryland: 'MD',
    massachusetts: 'MA',
    michigan: 'MI',
    minnesota: 'MN',
    mississippi: 'MS',
    missouri: 'MO',
    montana: 'MT',
    nebraska: 'NE',
    nevada: 'NV',
    'new hampshire': 'NH',
    'new jersey': 'NJ',
    'new mexico': 'NM',
    'new york': 'NY',
    'north carolina': 'NC',
    'north dakota': 'ND',
    ohio: 'OH',
    oklahoma: 'OK',
    oregon: 'OR',
    pennsylvania: 'PA',
    'rhode island': 'RI',
    'south carolina': 'SC',
    'south dakota': 'SD',
    tennessee: 'TN',
    texas: 'TX',
    utah: 'UT',
    vermont: 'VT',
    virginia: 'VA',
    washington: 'WA',
    'west virginia': 'WV',
    wisconsin: 'WI',
    wyoming: 'WY',
    'district of columbia': 'DC',
    'washington dc': 'DC',
    'washington d.c.': 'DC',
});

const BLOCKED_ROOM_EMAIL_DOMAINS = new Set([
    'example.com',
    'example.org',
    'example.net',
    'example',
    'invalid',
    'local',
    'test',
    'localhost',
    'test.com',
    'email.com',
    'horse.ai',
    'hydra.bot',
    'mailinator.com',
    'tempmail.com',
    'smarter.poker',
]);

const BLOCKED_ROOM_EMAIL_SUFFIXES = [
    '.example.com',
    '.example.org',
    '.example.net',
    '.example',
    '.invalid',
    '.local',
    '.test',
    '.localhost',
    '.test.com',
    '.horse.ai',
    '.hydra.bot',
    '.mailinator.com',
    '.tempmail.com',
    '.smarter.poker',
];

const ROOM_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isBlockedMagazineRoomEmail(email) {
    const clean = String(email || '')
        .trim()
        .toLowerCase()
        .replace(/^[<("']+|[>)"',;]+$/g, '');
    const at = clean.lastIndexOf('@');
    if (at <= 0 || at === clean.length - 1) return true;
    const domain = clean.slice(at + 1).trim();
    if (!domain) return true;
    if (BLOCKED_ROOM_EMAIL_DOMAINS.has(domain)) return true;
    return BLOCKED_ROOM_EMAIL_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}

export function normalizeMagazineRoomEmail(email) {
    const clean = String(email || '')
        .trim()
        .toLowerCase()
        .replace(/^[<("']+|[>)"',;]+$/g, '');
    if (!clean || clean.length < 3 || clean.length > 254) return null;
    if (!ROOM_EMAIL_RE.test(clean)) return null;
    if (isBlockedMagazineRoomEmail(clean)) return null;
    return clean;
}

export function normalizeMagazineUsState(code) {
    const raw = String(code ?? '').trim();
    if (!raw) return null;
    const upper = raw.toUpperCase();
    if (US_STATE_CODES_SET.has(upper)) return upper;
    const mapped = US_STATE_NAME_TO_CODE[raw.toLowerCase().replace(/\s+/g, ' ')];
    return mapped || null;
}

const NAMED_HTML_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    rsquo: "'",
    lsquo: "'",
    rdquo: '"',
    ldquo: '"',
    nbsp: ' ',
    bull: '•',
    middot: '·',
    hellip: '...',
};

export function decodeMagazineEntities(value) {
    return String(value ?? '')
        .replace(/&mdash;|&ndash;|&#8212;|&#8211;|&#x2014;|&#x2013;/gi, ' - ')
        .replace(/&#x([0-9a-f]{1,6});/gi, (m, hex) => {
            const cp = parseInt(hex, 16);
            if (!Number.isFinite(cp) || cp < 32 || cp > 0x10ffff) return m;
            if (cp === 0x2014 || cp === 0x2013) return ' - ';
            return String.fromCodePoint(cp);
        })
        .replace(/&#(\d{1,7});/g, (m, dec) => {
            const cp = parseInt(dec, 10);
            if (!Number.isFinite(cp) || cp < 32 || cp > 0x10ffff) return m;
            if (cp === 0x2014 || cp === 0x2013) return ' - ';
            return String.fromCodePoint(cp);
        })
        .replace(/&([a-z]+);/gi, (m, name) => {
            const mapped = NAMED_HTML_ENTITIES[String(name).toLowerCase()];
            return mapped !== undefined ? mapped : m;
        });
}

export function stripMagazineDashes(value) {
    return decodeMagazineEntities(value)
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/\s*[\u2014\u2013]\s*/g, ' - ')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

export function isValidIssuePeriod(period) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(period || '').trim());
}

export function currentIssuePeriod(date = new Date()) {
    const candidate = date instanceof Date ? date : new Date(date);
    const d = Number.isNaN(candidate.getTime()) ? new Date() : candidate;
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

export function previousIssuePeriod(date = new Date()) {
    const candidate = date instanceof Date ? new Date(date.getTime()) : new Date(date);
    const d = Number.isNaN(candidate.getTime()) ? new Date() : new Date(candidate.getTime());
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return currentIssuePeriod(d);
}

export function formatPeriodLabel(period) {
    const clean = String(period || '').trim();
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(clean);
    if (!match) return 'Current Edition';
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    return `${MONTH_NAMES[monthIndex] || 'Monthly'} ${year}`;
}

/**
 * Enforces commercial saddle-stitch 4-page signature divisibility (36, 40, 44, 48...).
 */
export function normalizeSignaturePageCount(rawCount, min = 36, max = 48) {
    if (
        rawCount == null ||
        rawCount === '' ||
        typeof rawCount === 'boolean' ||
        !Number.isFinite(Number(rawCount)) ||
        Number(rawCount) <= 0
    ) {
        const def = Math.min(Math.max(MAGAZINE_TRIM.defaultPageCount, min), max);
        const remDef = def % 4;
        return remDef === 0 ? def : def + (4 - remDef);
    }
    const n = Math.max(16, Math.ceil(Number(rawCount)));
    const bounded = Math.min(Math.max(n, min), max);
    const rem = bounded % 4;
    return rem === 0 ? bounded : bounded + (4 - rem);
}

/**
 * Formats Club Arena / Kings Club chip amounts strictly in Chips (NEVER with a `$` sign).
 */
export function formatChipsOnly(amount) {
    const num = Number(amount || 0);
    if (!Number.isFinite(num) || num <= 0) return '0 Chips';
    // Club Arena buy-ins and pools can carry cents (31.50, 15,507.50), so a
    // fractional amount keeps two decimals instead of rounding to a false total.
    const text = Number.isInteger(num)
        ? num.toLocaleString('en-US')
        : num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${text} Chips`;
}

/**
 * Label for a continuation page of a multi-page department (The Rail, Final Table).
 * A page headline like "The Rail: Global Tour Briefs" must not print as
 * "The Rail • The Rail", so a prefix that repeats the section name is replaced
 * by the words after the colon.
 */
export function magazineContinuedLabel(section, headline) {
    const sec = String(section || '').trim();
    const head = String(headline || '')
        .replace(/\s*\(continued\)\s*$/i, '')
        .trim();
    const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const [pre, ...rest] = head.split(':');
    const after = rest.join(':').trim();
    let label = pre.trim();
    if (key(label) === key(sec)) label = after;
    if (!label || key(label) === key(sec)) return `${sec} • Continued`;
    return `${sec} • ${label}`;
}

/** Generic image the email-image route draws when a page has no real artwork. */
export const MAGAZINE_FALLBACK_IMAGE_URL = '/api/news/email-image?fallback=1&w=960&h=540';

/**
 * True when a URL is the generic "no artwork" placeholder rather than a real
 * photograph, spot diagram or Smarter.Poker brand plate.
 */
/**
 * Width the reader asks Next's image optimizer for. Pages are at most 760 CSS px
 * wide on screen, so 1200 covers a 1.6x screen at full page width; it is also
 * the width the vault stores as the -web copy, so the optimizer never enlarges.
 * Must stay in next.config.js images.deviceSizes or the optimizer answers 400.
 */
export const MAGAZINE_SCREEN_IMAGE_WIDTH = 1200;

/**
 * The URL a magazine picture is shown from on screen. Vaulted Supabase JPEGs
 * (100 to 300 KB each) go through /_next/image, which answers AVIF or WebP at
 * a fraction of the size. Print keeps the raw master file and never calls this.
 * The magazine's own raster artwork under /images/magazine/ goes the same way:
 * the masthead wordmark is a 144 KB lossless WebP that PageSpeed measured as
 * the heaviest download on a phone (Dec 10 2026), and as AVIF it is about a
 * fifth of that. Anything else (data: QR codes, other local files, the
 * fallback plate, SVG) is returned unchanged.
 */
export function magazineScreenImageUrl(rawUrl, width = MAGAZINE_SCREEN_IMAGE_WIDTH) {
    const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!url) return '';
    // Site art, and the commissioned covers, which issues name by their full address.
    const own = url.startsWith(`${MAGAZINE_SITE_URL}/images/magazine/covers/`) ? url.slice(MAGAZINE_SITE_URL.length) : url;
    if (/^\/images\/magazine\/(?:covers\/)?[a-z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(own)) {
        return `/_next/image?url=${encodeURIComponent(own)}&w=${width}&q=75`;
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\//i.test(url)) return url;
    if (/\.svg(?:[?#]|$)/i.test(url)) return url;
    return `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

/**
 * Widths a screen page may fetch a picture at, and how wide a page is drawn:
 * one page fills a phone, and the reader caps a page at 760 CSS px. A phone
 * picks the 640 or 828 copy instead of the 1200 one (PageSpeed, Dec 10 2026:
 * mobile Largest Contentful Paint 5.7 s with every picture sent at 1200).
 * Every width must stay in next.config.js images.deviceSizes.
 */
export const MAGAZINE_SCREEN_IMAGE_WIDTHS = [640, 828, MAGAZINE_SCREEN_IMAGE_WIDTH];
export const MAGAZINE_SCREEN_IMAGE_SIZES = '(max-width: 800px) 100vw, 760px';

/** srcSet for a picture magazineScreenImageUrl optimizes; undefined for anything it leaves alone. */
export function magazineScreenImageSrcSet(rawUrl) {
    const base = magazineScreenImageUrl(rawUrl);
    if (!base || !base.startsWith('/_next/image?')) return undefined;
    return MAGAZINE_SCREEN_IMAGE_WIDTHS.map((w) => `${magazineScreenImageUrl(rawUrl, w)} ${w}w`).join(', ');
}

export function isMagazineFallbackImageUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return true;
    return /[?&]fallback=1\b/.test(u);
}

/**
 * Stable identity for one piece of artwork, so the same picture is never
 * printed twice in one issue even when it is referenced through different
 * renditions (`-web.jpg` vs `-master.jpg`), signed query strings or the
 * `/_next/image` optimizer.
 */
export function magazineImageAssetKey(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u || isMagazineFallbackImageUrl(u)) return '';
    const vault = u.match(/magazine-assets\/[^?#]*?([a-f0-9]{24})-(?:web|master)\.(?:jpe?g|png|webp)/i);
    if (vault) return `vault:${vault[1].toLowerCase()}`;
    const spot = u.match(/[?&]spot=([^&#]+)/);
    if (spot) return `spot:${decodeURIComponent(spot[1]).toLowerCase()}`;
    const optimized = u.match(/^\/_next\/image\?(?:.*&)?url=([^&#]+)/);
    if (optimized) return magazineImageAssetKey(decodeURIComponent(optimized[1])) || `url:${decodeURIComponent(optimized[1])}`;
    const yt = u.match(/(?:img\.youtube\.com|i\.ytimg\.com)\/vi\/([A-Za-z0-9_-]{6,})\//);
    if (yt) return `youtube:${yt[1]}`;
    return `url:${u.split('#')[0].split('?')[0]}`;
}

/**
 * Page kinds that may print a QR code. A QR earns its place only when it sends
 * the reader somewhere specific they cannot reach from the printed page: join
 * or sign up, play the spot just analysed, open the calculator, take the full
 * test, watch the video, find a game, subscribe or request copies.
 */
export const MAGAZINE_QR_PAGE_KINDS = Object.freeze([
    'house_promo_spread',
    'platform_feature',
    'feature_spotlight',
    'kings_club_champions',
    'strategy_nlh',
    'strategy_icm',
    'strategy_plo',
    'strategy_ai_coach',
    'the_test_quiz',
    'video_tool_spotlight',
    'hand_of_the_month',
    'new_on_smarter_poker',
    'live_series_radar',
    'poker_rooms_directory',
    'cardroom_bundle_cta',
    'back_cover',
]);

/** Full-page advertisements keep their own QR even when two sit side by side. */
const MAGAZINE_QR_STANDALONE_KINDS = new Set(['house_promo_spread', 'cardroom_bundle_cta', 'back_cover']);

function normalizeQrTarget(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    try {
        const parsed = new URL(u, MAGAZINE_SITE_URL);
        // Print attribution tags (utm_*) differ per page; they never make two QR codes go somewhere different.
        for (const key of [...parsed.searchParams.keys()]) {
            if (/^utm_/i.test(key)) parsed.searchParams.delete(key);
        }
        const path = parsed.pathname.replace(/\/+$/, '') || '/';
        return `${parsed.hostname}${path}${parsed.search}`.toLowerCase();
    } catch {
        return u.toLowerCase();
    }
}

/** A QR that only reopens the magazine the reader is already holding is never printed. */
export function isSelfReferentialMagazineQr(rawUrl) {
    const target = normalizeQrTarget(rawUrl);
    if (!target) return true;
    return /\/hub\/magazine(\/(?!poker-rooms)[^/?]*)?(\?|$)/.test(target.replace(/^[^/]*/, ''));
}

/** Plain-language call to action printed under a QR code, chosen from where it goes. */
export function resolveMagazineQrLabel(rawUrl) {
    const target = normalizeQrTarget(rawUrl);
    if (/\/auth\/signup/.test(target)) return 'Scan To Join Smarter.Poker';
    if (/[?&]join=|club-arena/.test(target)) return 'Scan To Join Kings Club';
    if (/hand-lab/.test(target)) return 'Scan To Play This Spot';
    if (/video-library/.test(target)) return 'Scan To Watch';
    if (/\/hub\/trivia/.test(target)) return 'Scan To Take The Full Test';
    if (/\/hub\/wire/.test(target)) return 'Scan To Subscribe Free';
    if (/poker-rooms/.test(target)) return 'Scan To Request Copies';
    if (/poker-near-me/.test(target)) return 'Scan To Find A Game Near You';
    if (/calculator|\/tools/.test(target)) return 'Scan To Open The Calculator';
    if (/ev-heatmap|bankroll-coach|\/hub\/training/.test(target)) return 'Scan To Open The Trainer';
    if (/leaderboards/.test(target)) return 'Scan For Live Standings';
    if (/^[^/]*\/?$/.test(target)) return 'Scan To Join Smarter.Poker';
    return 'Scan To Open On Smarter.Poker';
}

function qrSpecificity(rawUrl) {
    const target = normalizeQrTarget(rawUrl);
    return target.split('/').length + (target.includes('?') ? 2 : 0);
}

/**
 * Decides which pages of an issue print a QR code. Rules, in order:
 * 1. Only `MAGAZINE_QR_PAGE_KINDS` qualify, and never a QR back to the magazine itself.
 * 2. One QR per spread of the same kind (the most specific destination wins,
 *    the right-hand page on a tie), except full-page ads.
 * 3. Each destination is printed once per issue.
 * Returns a Map of pageNumber -> { showQr, qrLabel }.
 */
export function planMagazineQrCodes(pages = []) {
    const list = Array.isArray(pages) ? pages : [];
    const allowedKinds = new Set(MAGAZINE_QR_PAGE_KINDS);
    const plan = new Map();
    const candidates = [];
    for (const page of list) {
        const pageNumber = Number(page?.pageNumber) || 0;
        plan.set(pageNumber, { showQr: false, qrLabel: '' });
        const url = String(page?.qrUrl || '').trim();
        if (!url || !allowedKinds.has(page?.kind) || isSelfReferentialMagazineQr(url)) continue;
        candidates.push({ pageNumber, kind: page.kind, url });
    }

    const runWinners = [];
    for (let i = 0; i < candidates.length; i += 1) {
        const current = candidates[i];
        if (MAGAZINE_QR_STANDALONE_KINDS.has(current.kind)) {
            runWinners.push(current);
            continue;
        }
        const run = [current];
        while (
            i + 1 < candidates.length &&
            candidates[i + 1].kind === current.kind &&
            candidates[i + 1].pageNumber === run[run.length - 1].pageNumber + 1
        ) {
            run.push(candidates[i + 1]);
            i += 1;
        }
        let best = run[run.length - 1];
        for (const c of run) {
            if (qrSpecificity(c.url) > qrSpecificity(best.url)) best = c;
        }
        runWinners.push(best);
    }

    const seenTargets = new Set();
    for (const winner of runWinners) {
        const target = normalizeQrTarget(winner.url);
        if (seenTargets.has(target)) continue;
        seenTargets.add(target);
        plan.set(winner.pageNumber, { showQr: true, qrLabel: resolveMagazineQrLabel(winner.url) });
    }
    return plan;
}

/**
 * Outlets whose feed picture is their own advertising, never a photograph:
 * Pokerfuse sends its share card, and Upswing, a rival training site, sends
 * promotional art (a "25% Off" course banner reached page 5 of December 2026).
 */
export const OUTLET_SHARE_CARD_HOSTS = Object.freeze(['pokerfuse.com', 'upswingpoker.com']);

const SHARE_CARD_PATH_RE = /\/(?:share|og|opengraph|og[-_]image|opengraph[-_]image|social[-_]?cards?|share[-_]?cards?|twitter[-_]image)(?:[/._-]|$)/i;

/**
 * True when a picture address is an outlet's share card: a poster with the
 * outlet's name, logo and headline set on it, made for link previews. Our news
 * mirror keeps the outlet's host in the path (news-mirror/<host>/<hash>), so a
 * mirrored copy is recognized too. Our own cards are ours to print.
 */
export function isOutletShareCardUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return false;
    let parsed;
    try {
        parsed = new URL(u.startsWith('//') ? `https:${u}` : u);
    } catch {
        return false; // a path on our own site
    }
    const mirrored = parsed.pathname.match(/\/news-mirror\/([a-z0-9.-]+)\//i)?.[1];
    const host = String(mirrored || parsed.hostname).toLowerCase().replace(/^www\./, '');
    if (host === 'smarter.poker' || host.endsWith('.smarter.poker')) return false;
    if (OUTLET_SHARE_CARD_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
    return !mirrored && SHARE_CARD_PATH_RE.test(parsed.pathname);
}

/**
 * The link-preview size (1200 x 630, or a whole multiple). Publishers draw their
 * share cards at exactly this size. Measured on both issues to date: all 22
 * pictures at this size were share cards, and none of the 320 pictures
 * from the other outlets had it.
 */
export function isShareCardSize(width, height) {
    const w = Number(width);
    const h = Number(height);
    if (!(w >= 1200) || !(h > 0) || w % 1200 !== 0) return false;
    const k = w / 1200;
    return h >= 627 * k && h <= 630 * k;
}

/**
 * True when a vault row's picture is another outlet's share card. The first one
 * reached the December 2026 cover: every Pokerfuse story arrives with its card
 * as the picture, and nothing told a poster from a photograph.
 */
export function isOutletShareCardVaultRecord(row) {
    if (!row || typeof row !== 'object' || String(row.source_type || '') !== 'poker_news') return false;
    const meta = row.metadata_json && typeof row.metadata_json === 'object' ? row.metadata_json : row.metadata || {};
    if (meta?.outletShareCard === true || meta?.outletShareCard === 'true') return true;
    if (isOutletShareCardUrl(row.original_image_url)) return true;
    return isShareCardSize(row.image_width, row.image_height);
}

/**
 * True when a vault row's stored image is the generated "editorial plate"
 * placeholder the image vault writes after a source photo fails to download
 * (always stored at the 1600x2000 print-master size), or another outlet's
 * share card: either way, not a photograph the magazine may print.
 */
export function isVanguardPlateVaultRecord(row) {
    if (!row || typeof row !== 'object') return false;
    const meta = row.metadata_json && typeof row.metadata_json === 'object' ? row.metadata_json : row.metadata || {};
    if (meta?.usedFallbackImage === true || meta?.usedFallbackImage === 'true') return true;
    if (isOutletShareCardVaultRecord(row)) return true;
    if (isMagazineFallbackImageUrl(row.vaulted_image_url)) return true;
    if (isVanguardPlateImageUrl(row.vaulted_image_url) || isVanguardPlateImageUrl(row.vaulted_master_url)) return true;
    return Number(row.image_width) === 1600 && Number(row.image_height) === 2000;
}

/**
 * File-name prefix the image vault gives every generated editorial plate
 * (`<period>/plate-<hash>-web.jpg` and `-master.jpg`), so a plate stays
 * recognizable after its URL is copied into an issue manifest. Real photos
 * never carry it.
 */
export const MAGAZINE_PLATE_FILE_PREFIX = 'plate-';

const PLATE_OBJECT_RE = /(?:^|\/)plate-[a-f0-9]{24}-(?:web|master)\.(?:jpe?g|png|webp)$/i;

/**
 * True when an image URL is a generated placeholder rather than a real
 * photograph: a vaulted editorial plate (`plate-<hash>-web.jpg` /
 * `-master.jpg`) or the generic email-image fallback. Works on full bucket
 * URLs, bare storage paths and `/_next/image?url=...` optimizer URLs.
 * Plates vaulted before the `plate-` naming carry an ordinary content-hash
 * name; those are recognized at vault-row level by `isVanguardPlateVaultRecord`.
 */
export function isVanguardPlateImageUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return false;
    if (/[?&]fallback=1\b/.test(u)) return true;
    const optimized = u.match(/^\/_next\/image\?(?:.*&)?url=([^&#]+)/);
    if (optimized) {
        let inner = '';
        try {
            inner = decodeURIComponent(optimized[1]);
        } catch {
            inner = '';
        }
        return inner ? isVanguardPlateImageUrl(inner) : false;
    }
    const path = u.split('#')[0].split('?')[0];
    return PLATE_OBJECT_RE.test(path);
}

/** Storage object paths for one vaulted picture; plates get the `plate-` prefix. */
export function magazineVaultObjectPaths(period, hashPrefix, { plate = false } = {}) {
    const name = `${plate ? MAGAZINE_PLATE_FILE_PREFIX : ''}${String(hashPrefix || '')}`;
    return {
        masterPath: `${period}/${name}-master.jpg`,
        webPath: `${period}/${name}-web.jpg`,
    };
}

const MAGAZINE_IMAGE_ROLES = new Set(['photo', 'art', 'spot', 'video', 'none']);

const createIsoQrCode =
    typeof QRCodeCore?.create === 'function'
        ? (text, opts) => QRCodeCore.create(text, opts)
        : (text, opts) => QRCodeCore.default.create(text, opts);

/**
 * Deterministic, pure-vector camera-scannable ISO/IEC 18004 Reed-Solomon QR SVG
 * (zero `<text>`/`<tspan>` tags inside SVG so sharp/librsvg and print engines render 100% identically).
 */
export function buildMagazineQrMatrixSvg(url, size = 84) {
    const cleanUrl = String(url || MAGAZINE_SITE_URL).trim() || MAGAZINE_SITE_URL;
    const pxSize = Math.max(32, Math.min(512, Math.round(Number(size) || 84)));
    const qr = createIsoQrCode(cleanUrl, { errorCorrectionLevel: 'M' });
    const modCount = qr.modules.size;
    const quiet = 4;
    const cell = 4;
    const vb = (modCount + quiet * 2) * cell;
    const rects = [];

    for (let r = 0; r < modCount; r += 1) {
        for (let c = 0; c < modCount; c += 1) {
            if (qr.modules.get(r, c)) {
                rects.push(
                    `<rect x="${(c + quiet) * cell}" y="${(r + quiet) * cell}" width="${cell}" height="${cell}" fill="#05070a"/>`
                );
            }
        }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxSize}" height="${pxSize}" viewBox="0 0 ${vb} ${vb}" data-qr-modules="${modCount}" shape-rendering="crispEdges"><rect width="${vb}" height="${vb}" rx="6" fill="#ffffff"/>${rects.join('')}</svg>`;
}

export function buildMagazineQrDataUri(url, size = 84) {
    const svg = buildMagazineQrMatrixSvg(url, size);
    if (typeof Buffer !== 'undefined') {
        return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
    }
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const ITEM_TEXT_KEYS = [
    'title',
    'headline',
    'subheadline',
    'subtitle',
    'summary',
    'description',
    'excerpt',
    'body_text',
    'question',
    'explanation',
    'label',
    'badge',
    'category',
    'categoryLabel',
    'sourceName',
    'byline',
    'outlet',
    'venueName',
    'city',
    'state',
    'dates',
    'prizePoolLabel',
    'buyInLabel',
    'eventDetail',
    'tour',
    'role',
    'name',
    'playerName',
    'tip',
    'caption',
];

function sanitizeManifestEntryObject(entry) {
    if (typeof entry === 'string') return stripMagazineDashes(entry);
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    const copy = { ...entry };
    for (const k of ITEM_TEXT_KEYS) {
        if (typeof copy[k] === 'string') {
            copy[k] = stripMagazineDashes(copy[k]);
        }
    }
    if (Array.isArray(copy.options)) {
        copy.options = copy.options.map((opt) =>
            opt && typeof opt === 'object'
                ? {
                      ...opt,
                      ...(typeof opt.label === 'string' ? { label: stripMagazineDashes(opt.label) } : {}),
                  }
                : opt
        );
    }
    return copy;
}

function sanitizeManifestStat(stat) {
    if (!stat || typeof stat !== 'object' || Array.isArray(stat)) return stat;
    return {
        ...stat,
        ...(typeof stat.label === 'string' ? { label: stripMagazineDashes(stat.label) } : {}),
        ...(typeof stat.value === 'string' ? { value: stripMagazineDashes(stat.value) } : {}),
        ...(typeof stat.detail === 'string' ? { detail: stripMagazineDashes(stat.detail) } : {}),
    };
}

function sanitizeTocEntry(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    const cleanTitle =
        typeof entry.title === 'string'
            ? stripMagazineDashes(entry.title)
            : typeof entry.headline === 'string'
              ? stripMagazineDashes(entry.headline)
              : undefined;
    const cleanSubtitle =
        typeof entry.subtitle === 'string'
            ? stripMagazineDashes(entry.subtitle)
            : typeof entry.subheadline === 'string'
              ? stripMagazineDashes(entry.subheadline)
              : undefined;
    const groupKey = entry.tocGroup || entry.group || 'departments';
    return {
        ...entry,
        ...(cleanTitle !== undefined ? { title: cleanTitle, headline: cleanTitle } : {}),
        ...(cleanSubtitle !== undefined ? { subtitle: cleanSubtitle, subheadline: cleanSubtitle } : {}),
        group: groupKey,
        tocGroup: groupKey,
        ...(typeof entry.groupLabel === 'string' ? { groupLabel: stripMagazineDashes(entry.groupLabel) } : {}),
        ...(typeof entry.department === 'string' ? { department: stripMagazineDashes(entry.department) } : {}),
    };
}

/**
 * A page's meta travels as it is, except a sponsor mark (sponsorPlacements.mjs),
 * which is kept as exactly { id, name, slot } so the renderer, the PDF and the
 * quality gate all read the same sponsor. A malformed mark is kept (not
 * dropped) so the gate can refuse it.
 */
function sanitizePageMeta(meta) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
    if (!('sponsor' in meta)) return meta;
    const raw = meta.sponsor;
    if (raw === null || raw === undefined || raw === false) {
        const { sponsor: _drop, ...rest } = meta;
        return rest;
    }
    const s = raw && typeof raw === 'object' ? raw : {};
    return {
        ...meta,
        sponsor: {
            id: String(s.id || '').trim().toLowerCase().slice(0, 36),
            name: stripMagazineDashes(String(s.name || '')).replace(/\s+/g, ' ').trim().slice(0, 80),
            slot: String(s.slot || '').trim().slice(0, 20),
        },
    };
}

/**
 * Player stories (Dan, 2026-12-22): a story names a real player and prints only
 * with that player's permission. Only a story built from a GRANTED consent row
 * (playerStories.mjs selectPrintablePlayerStories, attached by the compiler)
 * survives this normalizer; anything else is dropped, so it can never reach a
 * page, the print proof or the PDF. One story per kind.
 */
export const MAGAZINE_PLAYER_STORY_KINDS = Object.freeze(['club_champion', 'hand_of_month']);
const PLAYER_STORY_REPLAY_RE = /^\/h\/[A-Za-z0-9]{6,16}$/;
const PLAYER_STORY_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

function cleanStoryText(value, max) {
    const text = stripMagazineDashes(String(value ?? ''))
        .replace(/[<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return text.length > max ? '' : text;
}

export function normalizeManifestPlayerStories(raw) {
    const out = [];
    const kinds = new Set();
    for (const s of Array.isArray(raw) ? raw : []) {
        if (!s || typeof s !== 'object') continue;
        const kind = String(s.kind || '');
        if (!MAGAZINE_PLAYER_STORY_KINDS.includes(kind) || kinds.has(kind)) continue;
        if (s.consentStatus !== 'granted') continue;
        const consentId = String(s.consentId || '').trim();
        if (!PLAYER_STORY_ID_RE.test(consentId)) continue;
        const screenName = cleanStoryText(s.screenName, 40);
        const headline = cleanStoryText(s.headline, 160);
        const label = cleanStoryText(s.label, 60);
        const rawBody = Array.isArray(s.body) ? s.body : [];
        const body = rawBody.map((b) => cleanStoryText(b, 400)).filter(Boolean);
        // A cut or emptied sentence means the story is not what the player saw: none prints.
        if (!screenName || !headline || !body.length || body.length !== rawBody.length || body.length > 3) continue;
        const replayPath = kind === 'hand_of_month' ? String(s.replayPath || '') : '';
        if (kind === 'hand_of_month' && !PLAYER_STORY_REPLAY_RE.test(replayPath)) continue;
        kinds.add(kind);
        out.push({
            kind,
            label,
            headline,
            body,
            screenName,
            ...(replayPath ? { replayPath } : {}),
            consentId,
            consentStatus: 'granted',
        });
    }
    return out.sort((a, b) => MAGAZINE_PLAYER_STORY_KINDS.indexOf(a.kind) - MAGAZINE_PLAYER_STORY_KINDS.indexOf(b.kind));
}

/**
 * The player stories one page prints, taken only from the manifest's own
 * playerStories:
 *   club_champion  the opening Kings Club results page (kings_club_champions, first of the run).
 *   hand_of_month  the Kings Club page that prints the real shared Hand Of The
 *                  Month (spot.kind hand_of_month), and only when the story is
 *                  about that same hand. Pages 38-39 (hand_of_the_month) are a
 *                  hypothetical spot that names no real player, so no player
 *                  story ever prints there.
 */
export function magazinePlayerStoriesForPage(page, playerStories) {
    if (!page || page.kind !== 'kings_club_champions') return [];
    const stories = normalizeManifestPlayerStories(playerStories);
    if (!stories.length) return [];
    const out = [];
    const spot = page.spot && typeof page.spot === 'object' ? page.spot : null;
    if (!Number(page.runIndex || 0) && spot?.kind !== 'hand_of_month') {
        const champion = stories.find((s) => s.kind === 'club_champion');
        if (champion) out.push(champion);
    }
    if (spot?.kind === 'hand_of_month' && spot.token) {
        const hand = stories.find((s) => s.kind === 'hand_of_month' && s.replayPath === `/h/${String(spot.token)}`);
        if (hand) out.push(hand);
    }
    return out;
}

/**
 * Reader Hand Of The Month (Dan, 2026-12-23): a hand a player sent in, with
 * their permission to print it, that an admin approved and then picked for
 * this issue (readerHands.mjs buildReaderHandStory, attached by the compiler).
 * Only a hand carrying status 'picked', the player's permission and its row id
 * survives this normalizer; anything else is dropped, so it can never reach a
 * page, the print proof or the PDF. Returns the hand or null.
 */
const READER_HAND_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeManifestReaderHand(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (raw.kind !== 'reader_hand' || raw.status !== 'picked' || raw.permissionToPrint !== true) return null;
    const handId = String(raw.handId || '').trim();
    if (!READER_HAND_ID_RE.test(handId)) return null;
    const screenName = cleanStoryText(raw.screenName, 40);
    const headline = cleanStoryText(raw.headline, 160);
    const label = cleanStoryText(raw.label, 60);
    const rawBody = Array.isArray(raw.body) ? raw.body : [];
    const body = rawBody.map((b) => cleanStoryText(b, 640)).filter(Boolean);
    // A cut or emptied sentence means it is not what the admin approved: nothing prints.
    if (!screenName || !headline || !label || !body.length || body.length !== rawBody.length || body.length > 3) return null;
    const replayPath = raw.replayPath ? String(raw.replayPath) : '';
    if (replayPath && !PLAYER_STORY_REPLAY_RE.test(replayPath)) return null;
    return {
        kind: 'reader_hand',
        label,
        headline,
        body,
        screenName,
        ...(replayPath ? { replayPath } : {}),
        handId: handId.toLowerCase(),
        status: 'picked',
        permissionToPrint: true,
    };
}

/**
 * The reader hand one page prints: the second AI Coach page (p. 33, the
 * Strategy Lab), and nowhere else. Pages 38-39 are a hypothetical spot that
 * names no real player, so a real reader's hand never prints there.
 */
export function magazineReaderHandForPage(page, readerHand) {
    if (!page || page.kind !== 'strategy_ai_coach' || Number(page.runIndex || 0) !== 1) return null;
    return normalizeManifestReaderHand(readerHand);
}

/** The month printed as Issue #1. The month before it went out as a preview (Dan, 2027-01-01). */
export const MAGAZINE_FIRST_ISSUE_PERIOD = '2026-12';

/**
 * The number an issue prints, from its month: December 2026 is 1, January 2027
 * is 2. Zero or less is a preview; null means the month is unknown. Takes a
 * 'YYYY-MM' period, a manifest or a magazine_issues row.
 *
 * magazine_issues.issue_number is NOT this number. It started at 1 with the
 * preview, orders the issues and answers old by-number links; never print it.
 */
export function magazineIssueNumberFor(source) {
    const period = String(
        (source && typeof source === 'object' ? source.issuePeriod || source.issue_period : source) || ''
    ).trim();
    if (!isValidIssuePeriod(period)) return null;
    const months = (p) => Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7));
    return months(period) - months(MAGAZINE_FIRST_ISSUE_PERIOD) + 1;
}

/** 'Issue #1', or 'No. 1' with prefix 'No. '; 'Preview Issue' before the first issue. */
export function magazineIssueLabel(source, prefix = 'Issue #') {
    const n = magazineIssueNumberFor(source);
    if (n === null) return 'Monthly Issue';
    return n < 1 ? 'Preview Issue' : `${prefix}${n}`;
}

/** schema.org issueNumber: '1', or 'Preview' before the first issue. */
export function magazineIssueNumberText(source) {
    const n = magazineIssueNumberFor(source);
    return n === null ? '' : n < 1 ? 'Preview' : String(n);
}

/**
 * Defensive normalizer ensuring reader, flipbook, and print pages always receive
 * a valid, complete manifest structure.
 */
export function normalizeIssueManifest(raw = {}, fallbackIssue = {}) {
    const m = raw && typeof raw === 'object' ? raw : {};
    const period = isValidIssuePeriod(m.issuePeriod || fallbackIssue.issue_period)
        ? String(m.issuePeriod || fallbackIssue.issue_period).trim()
        : currentIssuePeriod();
    const issueNumber = Math.max(1, Number(m.issueNumber || fallbackIssue.issue_number || 1));
    const volumeNumber = Math.max(1, Number(m.volumeNumber || fallbackIssue.volume_number || 1));
    const pages = Array.isArray(m.pages)
        ? m.pages.map((p, idx) => ({
              pageNumber: Number(p?.pageNumber) || idx + 1,
              kind: String(p?.kind || 'news_rail'),
              department: stripMagazineDashes(p?.department || 'Departments, Standings & Final Table'),
              tocGroup: p?.tocGroup || 'departments',
              runningHeader: stripMagazineDashes(p?.runningHeader || MAGAZINE_MASTHEAD),
              headline: stripMagazineDashes(p?.headline || ''),
              subheadline: stripMagazineDashes(p?.subheadline || ''),
              byline: stripMagazineDashes(p?.byline || ''),
              imageUrl: String(p?.imageUrl || '/api/news/email-image?fallback=1&w=960&h=540'),
              masterImageUrl: String(p?.masterImageUrl || p?.imageUrl || '/api/news/email-image?fallback=1&w=960&h=540'),
              ctaLabel: stripMagazineDashes(p?.ctaLabel || ''),
              ctaUrl: String(p?.ctaUrl || '/hub/magazine'),
              qrUrl: String(p?.qrUrl || p?.ctaUrl || `${MAGAZINE_SITE_URL}/hub/magazine`),
              items: Array.isArray(p?.items) ? p.items.map(sanitizeManifestEntryObject) : [],
              paragraphs: Array.isArray(p?.paragraphs) ? p.paragraphs.map(stripMagazineDashes).filter(Boolean) : [],
              pullQuote: stripMagazineDashes(p?.pullQuote || ''),
              stats: Array.isArray(p?.stats) ? p.stats.map(sanitizeManifestStat) : [],
              spot: p?.spot && typeof p.spot === 'object' ? sanitizeManifestEntryObject(p.spot) : null,
              standings: Array.isArray(p?.standings) ? p.standings.map(sanitizeManifestEntryObject) : [],
              meta: sanitizePageMeta(p?.meta),
              showQr: typeof p?.showQr === 'boolean' ? p.showQr : null,
              qrLabel: stripMagazineDashes(p?.qrLabel || ''),
              imageRole: MAGAZINE_IMAGE_ROLES.has(p?.imageRole)
                  ? p.imageRole
                  : isMagazineFallbackImageUrl(p?.imageUrl)
                    ? 'none'
                    : 'photo',
              imageCaption: stripMagazineDashes(p?.imageCaption || ''),
              imageCredit: stripMagazineDashes(p?.imageCredit || ''),
              // Pixel width of the page photo, so the renderer can keep a small photo sharp (benchmark rule 17).
              imageWidth: Number.isFinite(Number(p?.imageWidth)) && Number(p.imageWidth) > 0 ? Math.round(Number(p.imageWidth)) : 0,
              // Print rights of the page photo ('owned', 'licensed' or 'third_party'); kept so the press edition can honour them.
              imageRights: ['owned', 'licensed', 'third_party'].includes(p?.imageRights) ? p.imageRights : '',
              kicker: stripMagazineDashes(p?.kicker || ''),
              standingsLabels:
                  p?.standingsLabels && typeof p.standingsLabels === 'object'
                      ? {
                            rank: stripMagazineDashes(p.standingsLabels.rank || ''),
                            player: stripMagazineDashes(p.standingsLabels.player || ''),
                            value: stripMagazineDashes(p.standingsLabels.value || ''),
                        }
                      : null,
              leadItemIndex: Number.isInteger(p?.leadItemIndex) ? p.leadItemIndex : 0,
          }))
        : [];
    // The inside front cover always carries today's offer (MAGAZINE_WELCOME_OFFER).
    for (let i = 0; i < pages.length; i += 1) pages[i] = withCurrentWelcomeOffer(pages[i]);
    if (pages.some((p) => p.showQr === null)) {
        const qrPlan = planMagazineQrCodes(pages);
        for (const page of pages) {
            if (page.showQr !== null) continue;
            const planned = qrPlan.get(page.pageNumber) || { showQr: false, qrLabel: '' };
            page.showQr = planned.showQr;
            page.qrLabel = page.qrLabel || planned.qrLabel;
        }
    }
    for (const page of pages) {
        if (page.showQr && !page.qrLabel) page.qrLabel = resolveMagazineQrLabel(page.qrUrl);
    }
    // Position of every page inside its run of consecutive same-kind pages, so a renderer can
    // print an opener once and mark the rest as continuations (derived, never trusted from input).
    pages.forEach((page, idx) => {
        const prev = pages[idx - 1];
        const inRun = prev && prev.kind === page.kind && prev.pageNumber + 1 === page.pageNumber;
        page.runIndex = inRun ? prev.runIndex + 1 : 0;
    });
    for (let idx = pages.length - 1; idx >= 0; idx -= 1) {
        const next = pages[idx + 1];
        const page = pages[idx];
        page.runLength = next && next.runIndex === page.runIndex + 1 ? next.runLength : page.runIndex + 1;
    }
    const pageCount = normalizeSignaturePageCount(pages.length || m.pageCount || fallbackIssue.page_count || 48);
    const toc = Array.isArray(m.toc) ? m.toc.map(sanitizeTocEntry) : [];
    const slug = (String(m.slug || fallbackIssue.slug || period).trim() || period).slice(0, 128);
    const defaultTitle = `${MAGAZINE_MASTHEAD} - ${formatPeriodLabel(period)}`;
    const title = (stripMagazineDashes(m.title || fallbackIssue.title || defaultTitle) || defaultTitle).slice(0, 240);
    const coverHeadline = (
        stripMagazineDashes(m.coverHeadline || fallbackIssue.cover_headline || 'Inside The Month In Poker') ||
        'Inside The Month In Poker'
    ).slice(0, 240);

    return {
        masthead: MAGAZINE_MASTHEAD,
        issueNumber,
        volumeNumber,
        issuePeriod: period,
        periodLabel: stripMagazineDashes(m.periodLabel || formatPeriodLabel(period)) || formatPeriodLabel(period),
        slug,
        title,
        coverHeadline,
        coverSubheadline: stripMagazineDashes(
            m.coverSubheadline || fallbackIssue.cover_subheadline || 'Major Champions, Solver Strategy, POY Standings & Live Tour Radar'
        ),
        coverLines: Array.isArray(m.coverLines) ? m.coverLines.map(stripMagazineDashes).filter(Boolean) : [],
        coverImageUrl: String(
            m.coverImageUrl || fallbackIssue.cover_image_url || '/api/news/email-image?fallback=1&w=960&h=540'
        ),
        editorNote: stripMagazineDashes(m.editorNote || fallbackIssue.editor_note || ''),
        pageCount,
        toc,
        stats: Array.isArray(m.stats) ? m.stats.map(sanitizeManifestStat) : [],
        meta: m.meta && typeof m.meta === 'object' ? m.meta : {},
        playerStories: normalizeManifestPlayerStories(m.playerStories),
        readerHand: normalizeManifestReaderHand(m.readerHand),
        pages,
    };
}

/**
 * Commissioned covers: a finished, designed front page Dan picked for one issue
 * (2026-12-30: "This is our first one, so it should feel special").
 *
 * The daily refresh and the release both rebuild the whole issue, so a cover
 * saved only on the issue's row would be replaced by that night's news photo.
 * A cover listed here is put on after every rebuild instead, so the issue that
 * goes out always carries the one that was picked.
 *
 * The art is the whole page: logo, headline and cover lines are already in it.
 * Every place that shows a cover asks isCommissionedCoverUrl and draws nothing
 * over it. Two files sit in public/images/magazine/covers:
 *   <art>-web.jpg    1200 px wide, for screens, email and share links
 *   <art>-print.jpg  2588 x 3338 px, the page with its bleed at 300 dpi
 *
 * `lines` repeats the cover lines in the art, with the page each one names and
 * the kind of page it must be. The quality gate stops an issue whose cover
 * points at the wrong page.
 */

const COVER_DIR = '/images/magazine/covers';
const COVER_PATH_RE = /^\/images\/magazine\/covers\/[a-z0-9-]+-(?:web|print)\.jpg$/;

/** Issue period to its picked cover. A period with no entry keeps the photo cover. */
export const COMMISSIONED_COVERS = Object.freeze({
    // The January 1, 2027 release. Dan left the choice to Claude that day; to swap it, change this entry and its two files.
    '2026-12': {
        art: "2026-12-step-inside",
        alt: "December 2026 cover: Step Inside, The Future Of The Game. A steel spade doorway opens onto a poker room lit in blue.",
        headline: "Step Inside: The Future Of The Game",
        subheadline: "Train, Compete And Find Your Next Game, All In One Place",
        lines: [
            { label: "New On Smarter.Poker", line: "What We Added In December", pageNumber: 40, kind: "new_on_smarter_poker" },
            { label: "The Strategy Lab", line: "No Limit, ICM And Omaha", pageNumber: 26, kind: "strategy_nlh" },
            { label: "Champions Board", line: "December's Title Winners", pageNumber: 20, kind: "poy_standings" },
        ],
    },
});

/** The site path of a commissioned cover file, or '' for any other picture. */
export function commissionedCoverPath(rawUrl) {
    const u = String(rawUrl || '').trim();
    const path = u.startsWith(`${MAGAZINE_SITE_URL}/`) ? u.slice(MAGAZINE_SITE_URL.length) : u;
    return COVER_PATH_RE.test(path) ? path : '';
}

export function isCommissionedCoverUrl(rawUrl) {
    return Boolean(commissionedCoverPath(rawUrl));
}

export function commissionedCoverFor(period, covers = COMMISSIONED_COVERS) {
    const key = String(period || '');
    return Object.hasOwn(covers, key) ? covers[key] : null;
}

export function commissionedCoverUrls(cover) {
    return {
        web: `${MAGAZINE_SITE_URL}${COVER_DIR}/${cover.art}-web.jpg`,
        print: `${MAGAZINE_SITE_URL}${COVER_DIR}/${cover.art}-print.jpg`,
    };
}

/** Puts the picked cover on a built issue. An issue with no picked cover comes back unchanged. Pure. */
export function applyCommissionedCover(manifest, covers = COMMISSIONED_COVERS) {
    const cover = commissionedCoverFor(manifest?.issuePeriod, covers);
    if (!cover || !Array.isArray(manifest?.pages)) return manifest;
    const { web, print } = commissionedCoverUrls(cover);
    const coverLines = cover.lines.map((l) => `${l.label}: ${l.line} (p. ${l.pageNumber})`);
    const pages = manifest.pages.map((p) =>
        p?.kind !== 'front_cover'
            ? p
            : {
                  ...p,
                  headline: cover.headline,
                  subheadline: cover.subheadline,
                  paragraphs: [cover.subheadline],
                  items: coverLines.map((line, i) => ({ number: i + 1, headline: line, title: line })),
                  imageUrl: web,
                  masterImageUrl: print,
                  imageRole: 'art',
                  imageRights: 'owned',
                  imageCaption: '',
                  imageCredit: '',
                  imageWidth: 0,
                  leadItemIndex: -1,
                  meta: {
                      ...(p.meta || {}),
                      coverLines,
                      coverImageStoragePath: '',
                      commissionedCover: { art: cover.art, alt: cover.alt, lines: cover.lines.map((l) => ({ ...l })) },
                  },
              }
    );
    return {
        ...manifest,
        coverHeadline: cover.headline,
        coverSubheadline: cover.subheadline,
        coverLines,
        coverImageUrl: web,
        meta: { ...(manifest.meta || {}), coverImageStoragePath: '' },
        pages,
    };
}

/** What is wrong with an issue's picked cover: not on the issue, or a cover line that names the wrong page. Pure. */
export function auditCommissionedCover(manifest, covers = COMMISSIONED_COVERS) {
    const cover = commissionedCoverFor(manifest?.issuePeriod, covers);
    if (!cover) return [];
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    const { web, print } = commissionedCoverUrls(cover);
    const front = pages.find((p) => p?.kind === 'front_cover');
    const problems = [];
    if (front?.imageUrl !== web || front?.masterImageUrl !== print || manifest?.coverImageUrl !== web) {
        problems.push({ code: 'picked_cover_missing', message: 'The cover picked for this issue is not on it.' });
    }
    for (const l of cover.lines) {
        const page = pages.find((p) => Number(p?.pageNumber) === l.pageNumber);
        if (page?.kind !== l.kind) {
            problems.push({ code: 'cover_line_page', message: `The cover sends readers to page ${l.pageNumber} for "${l.label}", and that page is something else.` });
        }
    }
    return problems;
}
