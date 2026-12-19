/**
 * What the news pages know about a story beyond its headline: how long it
 * really takes to read, its topic, who it is about, where its picture came
 * from, and which other stories report the same event. Pure functions, shared
 * by the server, the feed, the article page and the alert sender.
 */

// Markers the workers put on `tags` beside the names a story is about, plus
// legacy topic/source slugs written before entity tags existed.
// Workers: src/lib/newsSummaries.ts, src/lib/newsRecap.ts, src/routes/poker-news.ts.
const TIMED_TAG = 'timed';
const NON_ENTITY_TAGS = new Set([
    TIMED_TAG,
    'no-summary',
    'recap-skipped',
    'news',
    'results',
    'tournament',
    'players',
    'online',
    'strategy',
    'legal',
    'industry',
    'pokernews',
    'cardplayer',
    'card player',
    'poker.org',
    'pokerorg',
    'pokerfuse',
    'mspt',
    'wsop',
    'upswing poker news',
    'upswing poker',
    'pokerstars blog',
    'pokerstars',
    'smarter.poker',
]);

/**
 * Minutes, or null. `read_time` alone proves nothing: the column's default is
 * 3, so until 2026-12-18 every story said "3 Min Read". Only a value the
 * workers measured (the `timed` tag) or text we hold ourselves counts.
 */
export function measuredReadMinutes(article) {
    // Our own text is what the reader is about to read, so it is counted first.
    const words = typeof article?.content === 'string' ? article.content.trim().split(/\s+/).filter(Boolean).length : 0;
    if (words >= 120) return Math.max(1, Math.round(words / 225));
    const stored = Number(article?.read_time);
    return stored > 0 && Array.isArray(article?.tags) && article.tags.includes(TIMED_TAG) ? Math.round(stored) : null;
}

/** `poker_news.category` values and the word a reader sees. */
export const STORY_TOPICS = Object.freeze([
    ['all', 'All Topics'],
    ['results', 'Results'],
    ['tournament', 'Events'],
    ['players', 'Players'],
    ['online', 'Online'],
    ['strategy', 'Strategy'],
    ['legal', 'Legal'],
    ['industry', 'Industry'],
]);
export const isStoryTopic = (value) => STORY_TOPICS.some(([key]) => key === value);
export const topicLabel = (value) => STORY_TOPICS.find(([key]) => key === value && key !== 'all')?.[1] || 'News';

/** People, series and places the story is about. */
export function storyNames(article) {
    const sourceKey = String(article?.source_name || '').trim().toLowerCase();
    const seen = new Set();
    const out = [];
    for (const raw of Array.isArray(article?.tags) ? article.tags : []) {
        if (typeof raw !== 'string') continue;
        const trimmed = raw.trim();
        const key = trimmed.toLowerCase();
        if (trimmed.length < 3 || NON_ENTITY_TAGS.has(key) || (sourceKey && key === sourceKey) || seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
    }
    return out;
}

// Codes from data/tour-source-registry.json; each has a page at /hub/tours/<code>.
const TOURS = [
    ['WSOPC', 'WSOP Circuit', /\b(wsop circuit|wsopc)\b/i],
    ['WSOP', 'World Series Of Poker', /\b(wsop|world series of poker)\b(?! online)/i],
    ['WPTPRIME', 'WPT Prime', /\bwpt prime\b/i],
    ['WPT', 'World Poker Tour', /\b(wpt|world poker tour)\b(?! (prime|global))/i],
    ['MSPT', 'Mid-States Poker Tour', /\b(mspt|mid-states poker tour)\b/i],
    ['RGPS', 'RunGood Poker Series', /\b(rgps|rungood)\b/i],
    ['EPT', 'European Poker Tour', /\b(ept|european poker tour)\b/i],
    ['NAPT', 'North American Poker Tour', /\bnapt\b/i],
    ['APT', 'Asian Poker Tour', /\b(apt|asian poker tour)\b/i],
    ['TRITON', 'Triton Poker', /\btriton\b/i],
    ['PGT', 'PokerGO Tour', /\b(pgt|pokergo tour)\b/i],
    ['BAY_101', 'Bay 101 Shooting Star', /\bbay 101\b/i],
];

/** Tours the headline names, each with the page on our site about it. */
export function storyTours(article) {
    const title = String(article?.title || '');
    return TOURS.filter(([, , rule]) => rule.test(title)).map(([code, name]) => ({ code, name, href: `/hub/tours/${code}` }));
}

/**
 * Who to credit for the picture, or null when it is our own artwork. The
 * address says where a copy came from: news-mirror/<publisher host>/...
 */
export function pictureCredit(article) {
    const url = String(article?.image_url || '');
    if (!/^https?:\/\//i.test(url)) return null;
    if (/[?&]removed=1\b/.test(url)) return null;
    let host = '';
    try {
        const parsed = new URL(url);
        host = parsed.pathname.match(/\/news-mirror\/([a-z0-9.-]+)\//)?.[1] || parsed.hostname;
    } catch {
        return null;
    }
    if (/(^|\.)pexels\.com$/.test(host)) return 'Pexels';
    if (/(^|\.)smarter\.poker$/.test(host)) return null;
    return String(article?.source_name || '').trim() || host;
}

// Words that say nothing about WHICH event a headline reports.
const COMMON = new Set('a an and are as at be but by for from has have he her his in into is it its just no not of off on or out over than that the their this to up was who will with after before first last new more most how why what when pro poker player players news podcast watch latest day event events main final table series world tour championship tournament wsop wpt ept mspt paradise bracelet bracelets title million win super high roller online poy gtd interview interviews'.split(' '));
const NUMBER_WORDS = { second: '2', two: '2', third: '3', three: '3', fourth: '4', four: '4', fifth: '5', five: '5', sixth: '6', six: '6', seventh: '7', seven: '7', eighth: '8', eight: '8', ninth: '9', nine: '9' };
const IN_PROGRESS = /\b(closes in|leads?|day \d|final (\d+|seven|eight|nine)|\d+ remain|hits|chases|hopes|on the line|meet the|advance|registration)\b/i;

function headlineWords(title) {
    const words = String(title || '').toLowerCase().replace(/[’']s\b/g, '').replace(/(\d),(\d)/g, '$1$2').match(/[\p{L}\p{N}]+/gu) || [];
    return new Set(words.map((w) => NUMBER_WORDS[w] || w.replace(/^(win|winner|won|victory)(s|ning)?$/, 'win').replace(/^(\d+)(m|st|nd|rd|th)$/, '$1')).filter((w) => w.length > 1 || /\d/.test(w)));
}

const SAME_STORY_HOURS = 48;

/** How alike two reports of one event are, or 0 when they are not one event. */
function sameStory(a, b) {
    if (Math.abs(a.at - b.at) > SAME_STORY_HOURS * 3_600_000) return 0;
    let shared = 0;
    let telling = 0;
    for (const word of a.words) {
        if (!b.words.has(word)) continue;
        shared += 1;
        if (!COMMON.has(word) && !/^\d+$/.test(word)) telling += 1;
    }
    const overlap = shared / Math.min(a.words.size, b.words.size);
    // One outlet covering a person twice is two stories, unless it simply ran
    // the same headline twice (a video and its podcast page).
    if (a.source === b.source) return overlap >= 0.8 ? overlap : 0;
    // "Leads the final seven" and "wins" are different days of one event.
    if (a.inProgress !== b.inProgress) return 0;
    const same = overlap >= 0.4 && ((telling >= 1 && shared >= 4) || (telling >= 2 && shared >= 3));
    return same ? overlap : 0;
}

/**
 * Folds reports of one event into the first of them: [{ lead, others }], in
 * the order given. Each story is compared with the lead only, so a chain of
 * loosely related headlines cannot grow.
 */
export function groupSameStory(stories) {
    const groups = [];
    for (const story of stories) {
        const facts = {
            words: headlineWords(story.title),
            at: new Date(story.published_at || 0).getTime() || 0,
            source: story.source_name,
            inProgress: IN_PROGRESS.test(String(story.title || '')),
        };
        let home = null;
        let best = 0;
        for (const group of facts.words.size >= 3 ? groups : []) {
            const likeness = sameStory(group.facts, facts);
            if (likeness > best) [home, best] = [group, likeness];
        }
        if (home) home.others.push(story);
        else groups.push({ lead: story, others: [], facts });
    }
    return groups.map(({ lead, others }) => ({ lead, others }));
}

// ── Following ────────────────────────────────────────────────────────────────

export const MAX_FOLLOWS = 30;

/** A name safe to store and to put in a PostgREST filter, or ''. */
export const cleanFollow = (value) =>
    String(value ?? '').replace(/[^\p{L}\p{N} .&'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export function cleanFollows(value) {
    const seen = new Map();
    for (const item of Array.isArray(value) ? value : []) {
        const name = cleanFollow(item);
        if (name.length >= 2 && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
    }
    return [...seen.values()].slice(0, MAX_FOLLOWS);
}

/** True when the story is from, names, or is tagged with something followed. */
export function matchesFollows(article, follows) {
    const title = ` ${String(article?.title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
    const source = String(article?.source_name || '').toLowerCase().replace(/\s/g, '');
    const names = storyNames(article).map((n) => n.toLowerCase());
    return cleanFollows(follows).some((follow) => {
        const f = follow.toLowerCase();
        return names.includes(f) || source === f.replace(/\s/g, '') || title.includes(` ${f.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `);
    });
}

/** The same test as a PostgREST or() filter, for one page of the feed. */
export function followsFilter(follows) {
    return cleanFollows(follows).flatMap((name) => {
        const quoted = `"${name.replace(/"/g, '')}"`;
        const source = name.replace(/\s/g, '').toLowerCase() === 'cardplayer' ? 'CardPlayer' : name;
        return [`title.ilike."%${name}%"`, `tags.cs.{${quoted}}`, `source_name.eq."${source}"`];
    }).join(',');
}
