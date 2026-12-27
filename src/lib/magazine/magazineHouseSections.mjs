/**
 * House sections that run in every issue of Smarter.Poker Magazine (pass 6).
 *
 *   pp. 18-19  Feature Spotlight: one Smarter.Poker feature per issue, with a
 *              real screenshot, what it does, how to use it in four steps and
 *              a link into the app.
 *   pp. 38-39  Hand Of The Month: one hypothetical situational hand per issue,
 *              the spot and the question on the left page and the answer with
 *              its reasoning on the right.
 *   pp. 40-41  New On Smarter.Poker: what shipped in the issue month, from the
 *              release notes registry (each entry cites its merged PRs).
 *
 * Spotlights and hands rotate: no slug repeats until every slug in its catalog
 * has run, then the cycle starts again. The compiler passes the slugs earlier
 * issues printed (oldest first) and the picker returns the next one.
 *
 * Every fact in FEATURE_SPOTLIGHTS was read from the live feature page on
 * 2026-12-10 and every screenshot was captured from that page the same day.
 * Add a feature only after checking each figure on its live page, and append
 * it at the end: a slug is a stable id, never renamed or reused.
 *
 * Pure module: no database, no network.
 */
import { SITUATIONAL_HANDS } from './situationalHandsCatalog.mjs';
import { RELEASE_NOTES } from './releaseNotesRegistry.mjs';
import { VENUE_COUNT_LABEL } from '../venueCount.mjs';
import { rankFeaturesByReaderInterest } from './readerFavorites.mjs';

export const FEATURE_SPOTLIGHT_KIND = 'feature_spotlight';
export const HAND_OF_THE_MONTH_KIND = 'hand_of_the_month';
export const NEW_ON_SMARTER_POKER_KIND = 'new_on_smarter_poker';

/** Fewest shipped entries a "New On Smarter.Poker" spread may print. */
export const NEW_ON_MIN_ENTRIES = 4;
/** Most entries per "New On Smarter.Poker" page. */
export const NEW_ON_PER_PAGE = 5;
/** Most entries from one area across the spread, so one product never fills it. */
export const NEW_ON_MAX_PER_AREA = 3;

export const HYPOTHETICAL_HAND_LABEL = 'Hypothetical Hand';

export const FEATURE_SPOTLIGHTS = Object.freeze([
    {
        slug: 'poker-academy',
        name: 'Poker Academy',
        route: '/hub/poker-academy',
        screenshotUrl: '/images/magazine/spotlight/poker-academy.webp',
        screenshotWidth: 500,
        screenshotHeight: 785,
        screenshotCaption: 'The Poker Academy home screen on a phone, with the first lesson ready to start.',
        headline: 'Poker Academy: 100 Short Lessons From The First Hand Up',
        deck: 'Five chapters take you from the rank of the cards to real table decisions, one short lesson at a time.',
        whatItDoes: [
            'The Poker Academy is a course that starts at the very beginning. It runs 100 short lessons in five chapters: Cards And Hands, Table Rules, Starting Hands, After The Flop and Table Decisions.',
            'Each lesson takes a few minutes. The first, Meet The Cards, runs about four, and the Practice tab lets you play through a sample hand to try what you just read.',
        ],
        steps: [
            { title: 'Open The Academy', summary: 'Go to smarter.poker/hub/poker-academy, or scan the code on this spread.' },
            { title: 'Start Lesson One', summary: 'Tap Start My First Lesson to open Meet The Cards, page 1 of 100.' },
            { title: 'Jump To Any Topic', summary: 'Use Jump To Page or the Chapters tab to go straight to a topic, such as After The Flop on pages 61 to 80.' },
            { title: 'Practice What You Read', summary: 'Open the Practice tab and choose Try A Sample Hand to play a hand through yourself.' },
        ],
        facts: [
            { label: 'Lessons', value: '100' },
            { label: 'Chapters', value: '5' },
            { label: 'Courses', value: '20' },
        ],
        ctaLabel: 'Start The Poker Academy',
    },
    {
        slug: 'preflop-range-lab',
        name: 'Preflop Range Lab',
        route: '/hub/preflop-charts',
        screenshotUrl: '/images/magazine/spotlight/preflop-charts.webp',
        screenshotWidth: 500,
        screenshotHeight: 785,
        screenshotCaption: 'The Range Lab on a phone, with its practice modes and the first level.',
        headline: 'Preflop Range Lab: Drill Your Opening Ranges Until They Stick',
        deck: 'Seven practice modes and ten levels turn the 13 by 13 preflop chart into a game you can pass.',
        whatItDoes: [
            'The Range Lab teaches preflop ranges on the familiar 13 by 13 grid: pairs on the diagonal, suited hands above it and offsuit hands below. The reference ranges are built for six-handed cash games at 100 big blinds.',
            'Seven modes keep it fresh, from Speed Drill, where you beat the clock, to Spot Trainer with full hand trees. Ten levels climb from Neural Boot, opening from early position, to River Execute.',
        ],
        steps: [
            { title: 'Open The Range Lab', summary: 'Go to smarter.poker/hub/preflop-charts, or scan the code on this spread.' },
            { title: 'Pick A Mode', summary: 'Choose one of the seven modes, such as Range for authored range practice or Speed Drill to beat the clock.' },
            { title: 'Clear Level One', summary: 'Start at Neural Boot, which drills opening ranges from early and middle position.' },
            { title: 'Score 85% To Move Up', summary: 'Master each level at 85% or better to open the next one, then check your progress in My Stats.' },
        ],
        facts: [
            { label: 'Practice Modes', value: '7' },
            { label: 'Levels', value: '10' },
            { label: 'Pass Mark', value: '85%' },
        ],
        ctaLabel: 'Open The Range Lab',
    },
    {
        slug: 'poker-trivia',
        name: 'Poker Trivia',
        route: '/hub/trivia',
        screenshotUrl: '/images/magazine/spotlight/trivia.webp',
        screenshotWidth: 500,
        screenshotHeight: 620,
        screenshotCaption: 'The Poker Trivia lobby on a phone, with Daily Trivia at the top.',
        headline: 'Poker Trivia: 12 Ways To Test What You Know',
        deck: 'Play the daily quiz, take on another player head to head, or see how far you get in Survival Mode.',
        whatItDoes: [
            'Poker Trivia has 12 games. Daily Trivia serves 10 fresh questions every day for free, and the Daily Tournament runs every night at 8 PM Central.',
            'Topic games cover GTO, tournament scenarios, cash games, ICM and chip EV, poker history and the rules. Survival Mode has 10 levels, Endless Mode ends after three misses and Time Attack gives you thirty seconds.',
        ],
        steps: [
            { title: 'Open Trivia', summary: 'Go to smarter.poker/hub/trivia, or scan the code on this spread.' },
            { title: 'Play Daily Trivia', summary: "Tap Play Daily Trivia for today's 10 questions." },
            { title: 'Pick A Game', summary: 'Try 1v1 Battle against another player, or a free topic such as Poker History, Pro Knowledge or the Rules Quiz.' },
            { title: 'Review Your Misses', summary: 'Open Study My Misses to go back over the questions you got wrong.' },
        ],
        facts: [
            { label: 'Games', value: '12' },
            { label: 'Daily Questions', value: '10' },
            { label: 'Nightly Tournament', value: '8 PM CT' },
        ],
        ctaLabel: 'Play Poker Trivia',
    },
    {
        slug: 'push-fold-calculator',
        name: 'Push/Fold Calculator',
        route: '/tools/push-fold-calculator',
        screenshotUrl: '/images/magazine/spotlight/push-fold-calculator.webp',
        screenshotWidth: 500,
        screenshotHeight: 844,
        screenshotCaption: 'The Push/Fold Calculator on a phone, set to 10 big blinds on the Button.',
        headline: 'Push/Fold Calculator: Know Your Shove Before The Blinds Hit',
        deck: 'Enter a short stack, your seat and the ante to see the shoving range and the range that should call it.',
        whatItDoes: [
            'The calculator covers effective stacks from 2 to 25 big blinds and every seat from Under The Gun to the Small Blind, with the ante set as a share of the big blind.',
            'Take 10 big blinds on the Button with the standard 12.5% ante: it shows a Nash shove with 48.2% of hands, 639 of 1,326 combinations, and a Big Blind call with 23.4%.',
        ],
        steps: [
            { title: 'Open The Calculator', summary: 'Go to smarter.poker/tools/push-fold-calculator, or scan the code on this spread.' },
            { title: 'Set Your Stack', summary: 'Enter your effective stack, anywhere from 2 to 25 big blinds.' },
            { title: 'Choose Your Seat', summary: 'Pick UTG, MP, HJ, CO, BTN or SB and set the ante, or start from one of the four presets.' },
            { title: 'Read Both Ranges', summary: 'Read your shoving range and the range that should call you, then study the hands near the edge.' },
        ],
        facts: [
            { label: 'Stack Range', value: '2 To 25bb' },
            { label: 'Seats Covered', value: '6' },
            { label: 'BTN Shove At 10bb', value: '48.2%' },
        ],
        ctaLabel: 'Open The Push/Fold Calculator',
    },
    {
        slug: 'bankroll-manager',
        name: 'Bankroll Manager',
        route: '/hub/bankroll-manager',
        screenshotUrl: '/images/magazine/spotlight/bankroll-manager.webp',
        screenshotWidth: 500,
        screenshotHeight: 785,
        screenshotCaption: 'The Bankroll Manager dashboard on a phone.',
        headline: 'Bankroll Manager: Every Session, Trip And Receipt In One Place',
        deck: 'Log a session in a few taps, then filter your results by room, time and game to see where you really win.',
        whatItDoes: [
            'The Bankroll Manager tracks your poker money from one dashboard. Tap Add to log a session, then filter your results by location, time and game type.',
            "Seventeen sections cover the rest of a player's life, including a Trip Tracker, Series Tracker, Leak Analysis, Hand Review, Staking Tracker, Toke Tracker and Tax Reports, plus a receipt scanner.",
        ],
        steps: [
            { title: 'Open The Bankroll Manager', summary: 'Go to smarter.poker/hub/bankroll-manager, or scan the code on this spread.' },
            { title: 'Log A Session', summary: 'Tap Add on the dashboard and enter the session.' },
            { title: 'Filter Your Results', summary: 'Filter the dashboard by location, time and game type to compare rooms and formats.' },
            { title: 'Get Ready For Tax Time', summary: 'Open Tax Reports or Reports, or export your records when you need them.' },
        ],
        facts: [
            { label: 'Sections', value: '17' },
            { label: 'Dashboard Filters', value: '3' },
            { label: 'Receipts', value: 'Scan And Save' },
        ],
        ctaLabel: 'Open The Bankroll Manager',
    },
    {
        slug: 'poker-near-me',
        name: 'Poker Near Me',
        route: '/hub/poker-near-me/lobby',
        screenshotUrl: '/images/magazine/spotlight/poker-near-me.webp',
        screenshotWidth: 500,
        screenshotHeight: 785,
        screenshotCaption: 'The Poker Near Me lobby on a phone.',
        headline: 'Poker Near Me: Find A Game In More Than 500 Rooms',
        deck: 'Search venues, live games, tournaments, series and home games by city or on the map, wherever you travel.',
        whatItDoes: [
            `Poker Near Me lists ${VENUE_COUNT_LABEL} poker rooms. Its tabs cover Venues, Live games, a Map, Events, Series, Tours and Home Games, plus a Saved tab for the rooms you play most.`,
            'Turn on location to see what is closest, or search any city before a trip. The Trip Planner and Tournament Alerts help you plan around the events you want to play.',
        ],
        steps: [
            { title: 'Open Poker Near Me', summary: 'Go to smarter.poker/hub/poker-near-me, or scan the code on this spread.' },
            { title: 'Find Your Area', summary: 'Tap Enable Location, or type a city in the search bar.' },
            { title: 'Pick A Tab', summary: 'Browse Venues, Live, Map, Events or Series to see what is running.' },
            { title: 'Keep Your Rooms Close', summary: 'Save the rooms you like so they wait in the Saved tab next time.' },
        ],
        facts: [
            { label: 'Poker Rooms', value: VENUE_COUNT_LABEL },
            { label: 'Tabs', value: '10' },
            { label: 'Trip Planner', value: 'Built In' },
        ],
        ctaLabel: 'Find Poker Near You',
    },
    {
        slug: 'training-games',
        name: 'Training Games',
        route: '/hub/training',
        screenshotUrl: '/images/magazine/spotlight/training.webp',
        screenshotWidth: 500,
        screenshotHeight: 785,
        screenshotCaption: 'The Training Games hub on a phone.',
        headline: 'Training Games: 107 Drills For Cash, Tournaments And Your Mind',
        deck: 'Search every game by format, warm up with ten hands, then work on the leaks the games find.',
        whatItDoes: [
            'The training hub holds 107 games you can search, sorted into categories such as Cash Games, Tournaments, Spins And Sit And Gos, and the Mental Game.',
            'The 10-Hand Warmup gets you ready before a session, the Daily Challenge adds a new test every day, and Fix My Leaks focuses your practice on your weak spots.',
        ],
        steps: [
            { title: 'Open Training', summary: 'Go to smarter.poker/hub/training, or scan the code on this spread.' },
            { title: 'Warm Up', summary: 'Play the 10-Hand Warmup before you sit down to play.' },
            { title: 'Find A Game', summary: 'Search all 107 games or browse a category such as Tournaments.' },
            { title: 'Track Your Progress', summary: 'Check the Progress tab and the Leaderboard, and come back for the Daily Challenge.' },
        ],
        facts: [
            { label: 'Games', value: '107' },
            { label: 'Tournament Games', value: '27' },
            { label: 'Cash Games', value: '25' },
        ],
        ctaLabel: 'Start Training',
    },
]);

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/**
 * Next slug in a never-repeat rotation. `usedOldestFirst` lists the slugs
 * earlier issues printed, oldest first. Slugs no longer in the catalog are
 * ignored. Once every slug has run the cycle starts over in catalog order.
 */
export function pickRotationSlug(catalogSlugs, usedOldestFirst = []) {
    const catalog = (Array.isArray(catalogSlugs) ? catalogSlugs : []).filter(Boolean);
    if (!catalog.length) return '';
    const known = new Set(catalog);
    let cycle = new Set();
    for (const slug of Array.isArray(usedOldestFirst) ? usedOldestFirst : []) {
        if (!known.has(slug)) continue;
        if (cycle.size >= catalog.length) cycle = new Set();
        cycle.add(slug);
    }
    if (cycle.size >= catalog.length) cycle = new Set();
    return catalog.find((s) => !cycle.has(s)) || catalog[0];
}

export function findFeatureSpotlight(slug) {
    return FEATURE_SPOTLIGHTS.find((f) => f.slug === slug) || null;
}

export function findSituationalHand(slug) {
    return SITUATIONAL_HANDS.find((h) => h.slug === slug) || null;
}

/** The spotlight to print: a valid requested slug, otherwise the next in the rotation. */
export function chooseFeatureSpotlight({ slug = '', previousSlugs = [] } = {}) {
    return findFeatureSpotlight(slug) || findFeatureSpotlight(pickRotationSlug(FEATURE_SPOTLIGHTS.map((f) => f.slug), previousSlugs));
}

/** The situational hand to print: a valid requested slug, otherwise the next in the rotation. */
export function chooseSituationalHand({ slug = '', previousSlugs = [] } = {}) {
    return findSituationalHand(slug) || findSituationalHand(pickRotationSlug(SITUATIONAL_HANDS.map((h) => h.slug), previousSlugs));
}

/** The spotlight and hand slugs a stored issue manifest printed. */
export function readHouseSectionSlugs(manifest) {
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    const spot = pages.find((p) => p?.kind === FEATURE_SPOTLIGHT_KIND && p?.meta?.spotlightSlug);
    const hand = pages.find((p) => p?.kind === HAND_OF_THE_MONTH_KIND && p?.meta?.handSlug);
    return { spotlightSlug: str(spot?.meta?.spotlightSlug), handSlug: str(hand?.meta?.handSlug) };
}

/**
 * The release notes that shipped in an issue month (YYYY-MM), at most
 * `limit`, newest first, no more than NEW_ON_MAX_PER_AREA from one area.
 */
export function selectReleaseNotesForPeriod(period, { notes = RELEASE_NOTES, limit = NEW_ON_PER_PAGE * 2, readerStats = null, now = new Date() } = {}) {
    const month = str(period).slice(0, 7);
    const newestFirst = (Array.isArray(notes) ? notes : [])
        .filter((n) => n && str(n.shippedOn).slice(0, 7) === month && str(n.title).trim() && Array.isArray(n.prs) && n.prs.length > 0)
        .slice()
        .sort((a, b) => (str(a.shippedOn) < str(b.shippedOn) ? 1 : str(a.shippedOn) > str(b.shippedOn) ? -1 : 0));
    // Reader favorites (Dan, 2026-12-23): the month's features readers tried
    // most lead. Reorders only the shipped notes above; with too little data
    // the newest-first order stands.
    const inMonth = rankFeaturesByReaderInterest(newestFirst, readerStats, { now });
    const perArea = new Map();
    const out = [];
    for (const n of inMonth) {
        const area = str(n.area) || 'Smarter.Poker';
        const count = perArea.get(area) || 0;
        if (count >= NEW_ON_MAX_PER_AREA) continue;
        perArea.set(area, count + 1);
        out.push(n);
        if (out.length >= limit) break;
    }
    return out;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function shortDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(iso));
    if (!m) return '';
    return `${MONTHS_SHORT[Number(m[2]) - 1] || ''} ${Number(m[3])}`.trim();
}

function absoluteUrl(siteOrigin, path) {
    const p = str(path).trim() || '/';
    if (/^https?:\/\//i.test(p)) return p;
    return `${str(siteOrigin).replace(/\/+$/, '')}${p.startsWith('/') ? p : `/${p}`}`;
}

/** Pages 18-19. */
export function buildFeatureSpotlightPages({ spotlight, siteOrigin, startPage = 18 }) {
    const f = spotlight || FEATURE_SPOTLIGHTS[0];
    const meta = {
        spotlightSlug: f.slug,
        featureName: f.name,
        route: f.route,
        screenshotWidth: f.screenshotWidth,
        screenshotHeight: f.screenshotHeight,
    };
    const common = {
        kind: FEATURE_SPOTLIGHT_KIND,
        department: 'Features & Cover Stories',
        tocGroup: 'features',
        byline: 'Smarter.Poker Product Desk',
        kicker: 'Feature Spotlight',
        ctaLabel: f.ctaLabel,
        ctaUrl: f.route,
        qrUrl: absoluteUrl(siteOrigin, f.route),
    };
    return [
        {
            ...common,
            pageNumber: startPage,
            runningHeader: `Feature Spotlight • ${f.name}`,
            headline: f.headline,
            subheadline: f.deck,
            imageUrl: f.screenshotUrl,
            masterImageUrl: f.screenshotUrl,
            imageRole: 'art',
            imageCaption: f.screenshotCaption,
            paragraphs: f.whatItDoes.slice(),
            stats: f.facts.map((x) => ({ label: x.label, value: x.value })),
            items: [],
            meta: { ...meta, spreadHalf: 'intro' },
        },
        {
            ...common,
            pageNumber: startPage + 1,
            runningHeader: `Feature Spotlight • How To Use ${f.name}`,
            headline: `How To Use ${f.name} In Four Steps`,
            subheadline: `Everything here is live on smarter.poker today, on your phone or your computer.`,
            imageUrl: '',
            masterImageUrl: '',
            imageRole: 'none',
            paragraphs: [],
            items: f.steps.map((s, i) => ({
                title: s.title,
                headline: s.title,
                summary: s.summary,
                category: `Step ${i + 1}`,
                stepNumber: i + 1,
            })),
            meta: { ...meta, spreadHalf: 'howto' },
        },
    ];
}

function handMeta(h) {
    return {
        handSlug: h.slug,
        hypothetical: true,
        label: HYPOTHETICAL_HAND_LABEL,
        hand: JSON.parse(JSON.stringify(h)),
    };
}

/** Pages 38-39: the spot on the left, the answer on the right. */
export function buildHandOfTheMonthPages({ hand, siteOrigin, startPage = 38 }) {
    const h = hand || SITUATIONAL_HANDS[0];
    const answerOption = h.options.find((o) => o.key === h.answer) || h.options[0];
    const common = {
        kind: HAND_OF_THE_MONTH_KIND,
        department: 'The Strategy Lab',
        tocGroup: 'strategy',
        byline: 'Smarter.Poker Strategy Desk',
        kicker: HYPOTHETICAL_HAND_LABEL,
        imageUrl: '',
        masterImageUrl: '',
        imageRole: 'none',
        ctaLabel: 'Drill Spots Like This',
        ctaUrl: '/hub/training',
        qrUrl: absoluteUrl(siteOrigin, '/hub/training'),
    };
    return [
        {
            ...common,
            pageNumber: startPage,
            runningHeader: `Hand Of The Month • ${HYPOTHETICAL_HAND_LABEL}`,
            headline: `Hand Of The Month: ${h.title}`,
            subheadline: `${h.format} • ${h.game} • ${h.stakes}`,
            paragraphs: [h.setup],
            items: h.streets.map((s) => ({
                title: s.street,
                headline: s.board.length ? `${s.street}: ${s.board.join(' ')}` : s.street,
                summary: s.action,
                category: s.street,
            })),
            meta: { ...handMeta(h), spreadHalf: 'spot' },
        },
        {
            ...common,
            pageNumber: startPage + 1,
            runningHeader: `Hand Of The Month • The Answer`,
            headline: `The Answer: ${answerOption.label}`,
            subheadline: h.takeaway,
            paragraphs: h.reasoning.slice(),
            stats: h.keyNumbers.map((k) => ({ label: k.label, value: k.value })),
            items: [],
            meta: { ...handMeta(h), spreadHalf: 'answer' },
        },
    ];
}

/** Pages 40-41: what shipped on Smarter.Poker in the issue month. */
export function buildNewOnSmarterPokerPages({ period, monthName = '', siteOrigin, notes, startPage = 40, readerStats = null, now = new Date() }) {
    const picked = selectReleaseNotesForPeriod(period, notes ? { notes, readerStats, now } : { readerStats, now });
    const rows = picked.map((n) => ({
        title: n.title,
        headline: n.title,
        summary: n.summary,
        category: n.area,
        dates: shortDate(n.shippedOn),
        shippedOn: n.shippedOn,
        url: absoluteUrl(siteOrigin, n.path),
        path: n.path,
        releaseId: n.id,
        prs: n.prs.map((p) => ({ repo: str(p.repo), number: Number(p.number) || 0 })),
    }));
    const firstCount = Math.ceil(rows.length / 2);
    const label = monthName ? `In ${monthName}` : 'This Month';
    const common = {
        kind: NEW_ON_SMARTER_POKER_KIND,
        department: 'Departments, Standings & Final Table',
        tocGroup: 'departments',
        byline: 'Smarter.Poker Product Desk',
        kicker: 'New On Smarter.Poker',
        imageUrl: '',
        masterImageUrl: '',
        imageRole: 'none',
        paragraphs: [],
        meta: { releaseNoteIds: rows.map((r) => r.releaseId), entryCount: rows.length },
    };
    return [
        {
            ...common,
            pageNumber: startPage,
            runningHeader: `New On Smarter.Poker • ${label}`,
            headline: `New On Smarter.Poker ${label}`,
            subheadline: 'The features and upgrades we shipped this month, and where to find each one.',
            ctaLabel: 'Explore Smarter.Poker',
            ctaUrl: '/hub',
            qrUrl: absoluteUrl(siteOrigin, '/hub'),
            items: rows.slice(0, firstCount),
            meta: { ...common.meta, spreadHalf: 'first' },
        },
        {
            ...common,
            pageNumber: startPage + 1,
            runningHeader: `New On Smarter.Poker • ${label}`,
            headline: `More New On Smarter.Poker ${label}`,
            subheadline: 'Every entry here shipped this month and is live today.',
            ctaLabel: 'Explore Smarter.Poker',
            ctaUrl: '/hub',
            qrUrl: absoluteUrl(siteOrigin, '/hub'),
            items: rows.slice(firstCount),
            meta: { ...common.meta, spreadHalf: 'second' },
        },
    ];
}

/**
 * Editorial-gate checks for the three house sections. Returns a list of
 * { pageNumber, code, message } problems that block the draft.
 */
export function auditHouseSections(pages) {
    const out = [];
    const list = Array.isArray(pages) ? pages : [];
    const spot = list.filter((p) => p?.kind === FEATURE_SPOTLIGHT_KIND);
    const hand = list.filter((p) => p?.kind === HAND_OF_THE_MONTH_KIND);
    const news = list.filter((p) => p?.kind === NEW_ON_SMARTER_POKER_KIND);

    if (spot.length !== 2) {
        out.push({ pageNumber: 18, code: 'spotlight_missing', message: 'The Feature Spotlight spread is missing or not two pages.' });
    } else {
        const intro = spot.find((p) => p?.meta?.spreadHalf === 'intro') || spot[0];
        const howto = spot.find((p) => p?.meta?.spreadHalf === 'howto') || spot[1];
        const feature = findFeatureSpotlight(str(intro?.meta?.spotlightSlug));
        if (!feature) out.push({ pageNumber: intro.pageNumber, code: 'spotlight_unknown', message: 'The Feature Spotlight names no feature from the checked catalog.' });
        if (!str(intro?.imageUrl).startsWith('/images/magazine/spotlight/') || intro?.imageRole === 'none') {
            out.push({ pageNumber: intro.pageNumber, code: 'spotlight_screenshot', message: 'The Feature Spotlight prints no app screenshot.' });
        }
        const steps = Array.isArray(howto?.items) ? howto.items.filter((s) => str(s?.summary).trim()) : [];
        if (steps.length < 3) out.push({ pageNumber: howto.pageNumber, code: 'spotlight_steps', message: 'The Feature Spotlight has fewer than three how-to steps.' });
        if (!str(intro?.ctaUrl).startsWith('/')) out.push({ pageNumber: intro.pageNumber, code: 'spotlight_link', message: 'The Feature Spotlight has no link into the app.' });
    }

    if (hand.length !== 2) {
        out.push({ pageNumber: 38, code: 'hand_missing', message: 'The Hand Of The Month spread is missing or not two pages.' });
    } else {
        const left = hand.find((p) => p?.meta?.spreadHalf === 'spot') || hand[0];
        const right = hand.find((p) => p?.meta?.spreadHalf === 'answer') || hand[1];
        const h = left?.meta?.hand;
        if (left?.meta?.hypothetical !== true || str(left?.kicker) !== HYPOTHETICAL_HAND_LABEL) {
            out.push({ pageNumber: left.pageNumber, code: 'hand_label', message: `Hand Of The Month is not labeled "${HYPOTHETICAL_HAND_LABEL}".` });
        }
        const keys = Array.isArray(h?.options) ? h.options.map((o) => o?.key) : [];
        if (!h || !str(h.question).trim() || keys.length < 2 || !keys.includes(h.answer)) {
            out.push({ pageNumber: left.pageNumber, code: 'hand_answer_key', message: 'Hand Of The Month has no question or no valid answer key.' });
        }
        if (Number(right?.pageNumber) !== Number(left?.pageNumber) + 1) {
            out.push({ pageNumber: right.pageNumber, code: 'hand_answer_page', message: 'The Hand Of The Month answer is not on the page after the spot.' });
        }
        if (!Array.isArray(right?.paragraphs) || right.paragraphs.filter((p) => str(p).trim()).length === 0) {
            out.push({ pageNumber: right.pageNumber, code: 'hand_reasoning', message: 'The Hand Of The Month answer prints no reasoning.' });
        }
    }

    if (news.length !== 2) {
        out.push({ pageNumber: 40, code: 'new_on_missing', message: 'The New On Smarter.Poker spread is missing or not two pages.' });
    } else {
        const rows = news.flatMap((p) => (Array.isArray(p?.items) ? p.items : []));
        const sourced = rows.filter((r) => Array.isArray(r?.prs) && r.prs.some((pr) => Number(pr?.number) > 0));
        if (sourced.length < NEW_ON_MIN_ENTRIES) {
            out.push({
                pageNumber: news[0].pageNumber,
                code: 'new_on_entries',
                message: `New On Smarter.Poker lists ${sourced.length} shipped features with merged PRs (needs ${NEW_ON_MIN_ENTRIES}). Add the month's entries to the release notes registry.`,
            });
        }
        if (news.some((p) => !Array.isArray(p?.items) || p.items.length === 0)) {
            out.push({ pageNumber: news[0].pageNumber, code: 'new_on_empty_page', message: 'A New On Smarter.Poker page has no entries.' });
        }
    }
    return out;
}
