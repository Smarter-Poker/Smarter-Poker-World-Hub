/**
 * A PAGE FOR EVERY MAGAZINE STORY (Dan, 2026-12-23).
 *
 * WHAT WAS WRONG
 *   Every page of an issue shared the issue's one canonical address
 *   (/hub/magazine/2026-11), so search engines indexed one 48-page issue and
 *   never an article. Each story in an issue's contents now has its own
 *   address, /hub/magazine/<issue>/<story-slug>.
 *
 * WHAT COULD BREAK IT, AND THE GUARDS
 *   STORY 1  A slug read off a headline moves when a live issue is recompiled,
 *            breaking every link and indexed address. Slugs are frozen into
 *            the issue when it goes public and on every later write; freezing
 *            only adds, and an issue that went public first is frozen from
 *            the manifest that was live.
 *   STORY 2  Story pages falling back to the issue's canonical, or sharing one
 *            description, would undo the point. Each story has its own
 *            canonical, Open Graph tags and Article structured data.
 *   STORY 3  A draft leaking through a new route. Published rows only, in the
 *            page, the sitemap and the publish ping.
 *   STORY 4  The sitemap and the page disagreeing about which stories exist.
 *            Both resolve stories through one function, from the contents and
 *            the frozen slugs, and the sitemap never reads the whole manifest.
 *   STORY 5  The new route swallowing an old address. A Next-style resolver
 *            over the real page files proves every old magazine address still
 *            lands on its own page.
 *   STORY 6  Route creep (Vercel refused 2049 routes on 2026-12-22). The
 *            magazine tree's dynamic page files are pinned.
 *   STORY 7  A write path that publishes without freezing. Both writers of a
 *            published manifest freeze slugs.
 *   STORY 8  The story page itself: one subscribe bar with a source the
 *            subscribe API keeps, links back to the issue and to the
 *            neighbouring stories, the real wordmark, Title Case copy.
 *
 * Pure: imports only the pure modules, reads page sources as text.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    MAGAZINE_STORY_PUBLISHER_LOGO,
    MAGAZINE_STORY_SUBSCRIBE_SOURCE,
    STORY_SLUG_MAX,
    STORY_SLUG_RE,
    buildMagazineStorySitemapEntries,
    buildStoryJsonLd,
    findIssueStory,
    freezeIssueStorySlugs,
    frozenStorySlugs,
    listIssueStories,
    resolveIssueStories,
    slugifyStoryTitle,
    storyDescription,
    storyFlipbookPath,
    storyPages,
    storyPath,
    storyShareCardUrl,
    storyTitleCandidates,
    storyUrl,
    withFrozenStorySlugs,
} from '../src/lib/magazine/magazineStoryPages.mjs';
import { firstThatFits } from '../src/lib/seo/titleFit.js';

/** The contents of Issue #1 (November 2026) as published on 2026-11-26, before slugs were frozen. */
const NOVEMBER_CONTENTS = [
    ['editor_first_hand', 3, 3, 'First Hand: A Letter From The Editors'],
    ['news_rail', 6, 9, 'The Rail: The Month In Poker'],
    ['capture_the_moment_left', 10, 11, 'Capture The Moment'],
    ['cover_feature', 12, 15, 'Cover Story: Cherokee Closes The 2026 Circuit'],
    ['secondary_feature', 16, 17, 'Taipei: Joris Ruijs Wins The APT Championship'],
    ['feature_spotlight', 18, 19, 'Poker Academy'],
    ['poy_standings', 20, 21, 'Cherokee Money List'],
    ['final_table_live', 22, 23, 'Final Table'],
    ['kings_club_champions', 24, 25, "Kings Club 25450: November's Biggest Prize Pools"],
    ['strategy_nlh', 26, 27, 'NLH Solver Lab: The Turn Overbet On A Brick'],
    ['strategy_icm', 28, 29, 'ICM Lab: Pocket Kings On The Satellite Bubble'],
    ['strategy_plo', 30, 31, 'Omaha Lab: A 20-Out Wrap Facing A Pot Bet'],
    ['strategy_ai_coach', 32, 33, 'AI Coach: Three Everyday Leaks And A Plan For Moving Up'],
    ['the_test_quiz', 34, 35, 'The Smarter.Poker Test'],
    ['video_tool_spotlight', 36, 37, 'Video And Tool Spotlight'],
    ['hand_of_the_month', 38, 39, 'Hand Of The Month: Bluff Catching After You Checked The Turn'],
    ['new_on_smarter_poker', 40, 41, 'New On Smarter.Poker'],
    ['live_series_radar', 42, 43, 'Live Series Radar'],
    ['poker_rooms_directory', 44, 45, 'Featured Poker Rooms'],
    ['cardroom_bundle_cta', 46, 47, 'The Weekly Wire And Our Cardroom Program'],
];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const STORY_PAGE = 'pages/hub/magazine/[issue]/[story].js';
const ISSUE_PAGE = 'pages/hub/magazine/[issue].js';

function tocEntry(kind, pageNumber, endPageNumber, title, subtitle = '') {
    return { kind, pageNumber, endPageNumber, title, headline: title, subtitle, tocGroup: 'features', groupLabel: 'Features & Cover Stories' };
}

function page(pageNumber, kind, extra = {}) {
    return { pageNumber, kind, department: 'Features & Cover Stories', headline: `Page ${pageNumber}`, paragraphs: [], items: [], ...extra };
}

/** A small issue shaped like the November manifest. */
function sampleManifest(overrides = {}) {
    const pages = [
        page(1, 'front_cover'),
        page(2, 'house_promo_spread'),
        page(3, 'editor_first_hand', { headline: 'First Hand: Welcome To Issue One', paragraphs: ['Welcome to the first issue of the magazine.'] }),
        page(4, 'toc_left'),
        page(5, 'toc_right'),
        page(6, 'news_rail'),
        page(7, 'news_rail'),
        page(8, 'cover_feature', {
            headline: 'Cherokee Closes The 2026 Circuit: 18 Rings And A $1.5M Main Event',
            subheadline: 'Eighteen rings and a Main Event in the Smokies.',
            imageUrl: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11/cover.webp',
            byline: 'By The Smarter.Poker Desk',
            paragraphs: ['The final Circuit stop of 2026 runs at Harrah\u2019s Cherokee.'],
        }),
        page(9, 'cover_feature', { headline: 'Cherokee Closes The 2026 Circuit (Continued)' }),
        page(10, 'strategy_nlh'),
        page(11, 'strategy_nlh'),
        page(12, 'back_cover'),
    ];
    return {
        slug: '2026-11',
        issuePeriod: '2026-11',
        periodLabel: 'November 2026',
        issueNumber: 1,
        volumeNumber: 1,
        title: 'Smarter.Poker Magazine - Issue #1 (November 2026)',
        coverImageUrl: '/api/news/email-image?fallback=1&w=960&h=540',
        pageCount: 12,
        toc: [
            tocEntry('editor_first_hand', 3, 3, 'First Hand: A Letter From The Editors', 'Why we started a poker magazine'),
            tocEntry('news_rail', 6, 7, 'The Rail: The Month In Poker'),
            tocEntry('cover_feature', 8, 9, 'Cover Story: Cherokee Closes The 2026 Circuit', 'Eighteen rings, $5 million guaranteed'),
            tocEntry('strategy_nlh', 10, 11, 'NLH Solver Lab: The Turn Overbet On A Brick'),
        ],
        meta: {},
        pages,
        ...overrides,
    };
}

test('STORY 1a: a slug reads as the headline, ASCII, hyphenated, bounded, never cut mid word', () => {
    assert.equal(slugifyStoryTitle('Cover Story: Cherokee Closes The 2026 Circuit'), 'cover-story-cherokee-closes-the-2026-circuit');
    assert.equal(slugifyStoryTitle("Kings Club 25450: November's Biggest Prize Pools"), 'kings-club-25450-novembers-biggest-prize-pools');
    assert.equal(slugifyStoryTitle('Video & Tool Spotlight'), 'video-and-tool-spotlight');
    assert.equal(slugifyStoryTitle('A $1.5M Main Event'), 'a-15m-main-event');
    assert.equal(slugifyStoryTitle('Caf\u00e9 \u2014 Na\u00efve Play'), 'cafe-naive-play');
    assert.equal(slugifyStoryTitle(''), 'story');
    assert.equal(slugifyStoryTitle('!!!'), 'story');
    const long = slugifyStoryTitle('Hand Of The Month: Bluff Catching After You Checked The Turn With A Medium Pair On A Wet Board');
    assert.ok(long.length <= STORY_SLUG_MAX, long);
    assert.match(long, STORY_SLUG_RE);
    assert.ok('hand-of-the-month-bluff-catching-after-you-checked-the-turn-with-a-medium-pair-on-a-wet-board'.startsWith(long));
    assert.ok(!long.endsWith('-'));
});

test('STORY 1b: stories are the contents entries, in page order, never the cover, contents or back cover', () => {
    const m = sampleManifest();
    m.toc.push(tocEntry('front_cover', 1, 1, 'The Cover'), tocEntry('toc_left', 4, 5, 'Contents'), tocEntry('back_cover', 12, 12, 'Back'));
    m.toc.push(tocEntry('news_rail', 6, 7, 'A Duplicate Of Page Six'));
    const stories = listIssueStories(m);
    assert.deepEqual(stories.map((s) => s.pageNumber), [3, 6, 8, 10]);
    assert.deepEqual(stories.map((s) => s.key), ['editor_first_hand#0', 'news_rail#0', 'cover_feature#0', 'strategy_nlh#0']);
    assert.deepEqual(storyPages(m, stories[2]).map((p) => p.pageNumber), [8, 9]);
});

test('STORY 1c: once frozen, a slug survives a headline rewrite, and a new story never takes a frozen slug', () => {
    const published = withFrozenStorySlugs(sampleManifest());
    const before = resolveIssueStories(published).map((s) => s.slug);
    assert.deepEqual(before, [
        'first-hand-a-letter-from-the-editors',
        'the-rail-the-month-in-poker',
        'cover-story-cherokee-closes-the-2026-circuit',
        'nlh-solver-lab-the-turn-overbet-on-a-brick',
    ]);

    // A recompile rewrites the cover story's headline and adds a story whose headline reads like a frozen slug.
    const rewrite = sampleManifest();
    rewrite.toc[2] = tocEntry('cover_feature', 8, 9, 'Cover Story: A Completely New Headline');
    rewrite.toc.push(tocEntry('secondary_feature', 11, 11, 'The Rail: The Month In Poker'));
    rewrite.pages[10] = page(11, 'secondary_feature');
    const refrozen = withFrozenStorySlugs(rewrite, published);
    const after = resolveIssueStories(refrozen);
    assert.equal(after.find((s) => s.key === 'cover_feature#0').slug, 'cover-story-cherokee-closes-the-2026-circuit', 'the slug never moves');
    assert.equal(after.find((s) => s.key === 'secondary_feature#0').slug, 'the-rail-the-month-in-poker-2', 'a new story never reuses a frozen slug');

    // Freezing only adds: every pair frozen before is still there, unchanged.
    const pairs = frozenStorySlugs(refrozen);
    for (const old of frozenStorySlugs(published)) {
        assert.ok(pairs.some((p) => p.key === old.key && p.slug === old.slug), `${old.key} kept`);
    }
    // Freezing twice changes nothing.
    assert.deepEqual(freezeIssueStorySlugs(refrozen, refrozen), pairs);
});

test('STORY 1d: an issue that went public before slugs were frozen keeps the slugs it was serving', () => {
    const liveUnfrozen = sampleManifest();
    const servingSlug = resolveIssueStories(liveUnfrozen).find((s) => s.key === 'cover_feature#0').slug;
    const rewrite = sampleManifest();
    rewrite.toc[2] = tocEntry('cover_feature', 8, 9, 'Cover Story: Rewritten After Release');
    const frozen = withFrozenStorySlugs(rewrite, liveUnfrozen);
    assert.equal(resolveIssueStories(frozen).find((s) => s.key === 'cover_feature#0').slug, servingSlug);
    assert.equal(findIssueStory(frozen, servingSlug).story.key, 'cover_feature#0');
});

test('STORY 1e: a frozen slug whose story left the issue is retired, never a 404; an unknown slug is not found', () => {
    const published = withFrozenStorySlugs(sampleManifest());
    const shorter = { ...published, toc: published.toc.filter((t) => t.kind !== 'strategy_nlh') };
    assert.deepEqual(findIssueStory(shorter, 'nlh-solver-lab-the-turn-overbet-on-a-brick'), { retired: true });
    assert.equal(findIssueStory(shorter, 'never-existed'), null);
    assert.equal(findIssueStory(shorter, '../etc/passwd'), null);
    assert.equal(findIssueStory(shorter, 'The-Rail-The-Month-In-Poker').story.slug, 'the-rail-the-month-in-poker', 'case is folded');
    const found = findIssueStory(published, 'the-rail-the-month-in-poker');
    assert.equal(found.story.prevSlug, 'first-hand-a-letter-from-the-editors');
    assert.equal(found.story.nextSlug, 'cover-story-cherokee-closes-the-2026-circuit');
});

test('STORY 1f: the November issue serves these twenty addresses, and freezing it keeps every one', () => {
    const toc = NOVEMBER_CONTENTS.map(([kind, start, end, title]) => tocEntry(kind, start, end, title));
    const november = { slug: '2026-11', pageCount: 48, toc, meta: {}, pages: [] };
    const expected = [
        'first-hand-a-letter-from-the-editors',
        'the-rail-the-month-in-poker',
        'capture-the-moment',
        'cover-story-cherokee-closes-the-2026-circuit',
        'taipei-joris-ruijs-wins-the-apt-championship',
        'poker-academy',
        'cherokee-money-list',
        'final-table',
        'kings-club-25450-novembers-biggest-prize-pools',
        'nlh-solver-lab-the-turn-overbet-on-a-brick',
        'icm-lab-pocket-kings-on-the-satellite-bubble',
        'omaha-lab-a-20-out-wrap-facing-a-pot-bet',
        'ai-coach-three-everyday-leaks-and-a-plan-for-moving-up',
        'the-smarter-poker-test',
        'video-and-tool-spotlight',
        'hand-of-the-month-bluff-catching-after-you-checked-the-turn',
        'new-on-smarter-poker',
        'live-series-radar',
        'featured-poker-rooms',
        'the-weekly-wire-and-our-cardroom-program',
    ];
    assert.deepEqual(resolveIssueStories(november).map((s) => s.slug), expected);
    const rewrite = { ...november, toc: toc.map((t) => ({ ...t, title: `${t.title} Revised`, headline: `${t.title} Revised` })) };
    assert.deepEqual(resolveIssueStories(withFrozenStorySlugs(rewrite, november)).map((s) => s.slug), expected);

    // Every story title fits a search result and names the brand exactly once.
    for (const [, , , title] of NOVEMBER_CONTENTS) {
        const fitted = firstThatFits(storyTitleCandidates(november, { headline: title }));
        const shown = fitted.includes('Smarter.Poker') ? fitted : `${fitted} | Smarter.Poker`;
        assert.ok(shown.replace(/&/g, '&amp;').length <= 60, `${shown} fits`);
        assert.equal((shown.match(/Smarter\.Poker/g) || []).length, 1, `${shown} names the brand once`);
    }
});

test('STORY 2a: each story has its own canonical, Article structured data with the real wordmark, and isPartOf the issue', () => {
    const m = withFrozenStorySlugs(sampleManifest());
    const [first, , cover] = resolveIssueStories(m);
    const ld = buildStoryJsonLd({ manifest: m, story: cover, publishedAt: '2026-11-26T23:29:41.751Z', description: storyDescription(m, cover) });
    const [article, crumbs] = ld['@graph'];
    assert.equal(article['@type'], 'Article');
    assert.equal(article.url, 'https://smarter.poker/hub/magazine/2026-11/cover-story-cherokee-closes-the-2026-circuit');
    assert.equal(article.mainEntityOfPage['@id'], article.url);
    assert.equal(article.headline, 'Cover Story: Cherokee Closes The 2026 Circuit');
    assert.equal(article.datePublished, '2026-11-26T23:29:41.751Z');
    assert.deepEqual(article.image, ['https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-11/cover.webp']);
    assert.equal(article.publisher.name, 'Smarter.Poker');
    assert.equal(article.publisher.logo.url, 'https://smarter.poker/images/magazine/smarter-poker-wordmark.webp');
    assert.equal(MAGAZINE_STORY_PUBLISHER_LOGO, '/images/magazine/smarter-poker-wordmark.webp');
    assert.ok(fs.existsSync(path.join(ROOT, 'public', MAGAZINE_STORY_PUBLISHER_LOGO)), 'the logo file ships');
    assert.doesNotMatch(JSON.stringify(ld), /brain/i, 'never the brain icon');
    assert.equal(article.isPartOf['@type'], 'PublicationIssue');
    assert.equal(article.isPartOf.url, 'https://smarter.poker/hub/magazine/2026-11');
    assert.equal(article.isPartOf['@id'], 'https://smarter.poker/hub/magazine/2026-11#issue', 'the same @id the issue page declares');
    assert.equal(article.author.name, 'The Smarter.Poker Desk');
    assert.equal(crumbs['@type'], 'BreadcrumbList');
    assert.deepEqual(crumbs.itemListElement.map((c) => c.item), [
        'https://smarter.poker/',
        'https://smarter.poker/hub',
        'https://smarter.poker/hub/magazine',
        'https://smarter.poker/hub/magazine/2026-11',
        article.url,
    ]);
    // A story with no picture of its own falls back to the logo, never the fallback plate.
    const ldFirst = buildStoryJsonLd({ manifest: m, story: first });
    assert.deepEqual(ldFirst['@graph'][0].image, ['https://smarter.poker/images/magazine/smarter-poker-wordmark.webp']);
    assert.equal(ldFirst['@graph'][0].datePublished, undefined, 'no date is invented');
    assert.notEqual(storyUrl('2026-11', first.slug), storyUrl('2026-11', cover.slug));
    assert.notEqual(storyDescription(m, first), storyDescription(m, cover));
    assert.ok(storyDescription(m, cover).length <= 158);
    assert.equal(storyFlipbookPath('2026-11', cover), '/hub/magazine/2026-11?page=8');
    const card = new URL(storyShareCardUrl(m, cover));
    assert.equal(card.origin + card.pathname, 'https://smarter.poker/api/og/magazine-card', 'shares as the 1200x630 magazine card');
    assert.equal(card.searchParams.get('page'), '8');
    assert.equal(card.searchParams.get('headline'), 'Cover Story: Cherokee Closes The 2026 Circuit');
    assert.ok(fs.existsSync(path.join(ROOT, 'pages/api/og/magazine-card.js')));
});

test('STORY 2b: the story page sets its own title, description, canonical, Open Graph tags and JSON-LD', () => {
    const src = read(STORY_PAGE);
    assert.match(src, /const canonicalUrl = storyUrl\(issue\.slug, story\.slug\);/);
    assert.match(src, /<link key="canonical" rel="canonical" href=\{canonicalUrl\} \/>/);
    assert.doesNotMatch(src, /rel="canonical" href=\{`\$\{MAGAZINE_SITE_URL\}\/hub\/magazine\/\$\{[^}]+\}`\}/, 'never the issue canonical');
    for (const prop of ['og:type', 'og:url', 'og:title', 'og:description', 'og:image', 'article:published_time']) {
        assert.ok(src.includes(`property="${prop}"`), prop);
    }
    assert.match(src, /property="og:type" content="article"/);
    assert.match(src, /property="og:image" content=\{shareCardUrl\}/);
    assert.match(src, /property="og:image:width" content="1200"/);
    assert.match(src, /property="og:image:height" content="630"/);
    assert.match(src, /name="twitter:image" content=\{shareCardUrl\}/);
    assert.match(src, /<meta name="description" content=\{description\} \/>/);
    assert.match(src, /type="application\/ld\+json"/);
    assert.match(src, /JSON\.stringify\(jsonLd\)\.replace\(\/<\/g, '\\\\u003c'\)/, 'JSON-LD is escaped');
    assert.match(src, /firstThatFits\(titleCandidates/);
    assert.match(src, /nav aria-label="Breadcrumb"/);
});

test('STORY 3: drafts never get a story page, a sitemap entry or a ping', async () => {
    const src = read(STORY_PAGE);
    const reads = src.match(/\.from\('magazine_issues'\)[\s\S]*?\.limit\(1\)/g) || [];
    assert.equal(reads.length, 2, 'two reads: by slug, then by period');
    for (const q of reads) assert.match(q, /\.eq\('status', 'published'\)/, 'every read is published-only');
    assert.match(src, /\.find\(\(r\) => r && r\.status === 'published'\)/, 'a draft row is dropped even if a read returned one');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /(?<!max-image-)preview|includeReview|accumulating|'review'/, 'no draft path');

    const rows = [
        { slug: '2026-12', status: 'accumulating', toc: sampleManifest().toc },
        { slug: '2026-10', status: 'review', toc: sampleManifest().toc },
        { slug: '2026-11', status: 'published', published_at: '2026-11-26T23:29:41Z', toc: sampleManifest().toc },
    ];
    const entries = buildMagazineStorySitemapEntries(rows);
    assert.ok(entries.length === 4);
    assert.ok(entries.every((e) => e.path.startsWith('/hub/magazine/2026-11/')));

    const { buildMagazineIssueUrls } = await import('../src/lib/seo/sitemapBuilders.mjs');
    const urls = await buildMagazineIssueUrls(rows);
    assert.ok(!urls.some((u) => /2026-1[02]/.test(u.path)), 'no draft issue or story is listed');
});

test('STORY 4: the sitemap lists every story of a published issue with the same slugs the page serves, reading only the contents and the frozen slugs', async () => {
    const { buildMagazineIssueUrls, MAGAZINE_SITEMAP_ISSUE_COLUMNS } = await import('../src/lib/seo/sitemapBuilders.mjs');
    assert.match(MAGAZINE_SITEMAP_ISSUE_COLUMNS, /toc:manifest_json->toc/);
    assert.match(MAGAZINE_SITEMAP_ISSUE_COLUMNS, /story_slugs:manifest_json->meta->storySlugs/);
    assert.doesNotMatch(MAGAZINE_SITEMAP_ISSUE_COLUMNS.replace(/manifest_json->/g, ''), /manifest_json/, 'never the whole manifest');

    // A frozen issue whose contents were rewritten after release.
    const published = withFrozenStorySlugs(sampleManifest());
    const rewritten = { ...published, toc: published.toc.map((t) => (t.kind === 'cover_feature' ? { ...t, title: 'Cover Story: New Words', headline: 'Cover Story: New Words' } : t)) };
    const row = {
        slug: '2026-11',
        issue_period: '2026-11',
        status: 'published',
        published_at: '2026-11-26T23:29:41Z',
        page_count: 12,
        toc: rewritten.toc,
        story_slugs: rewritten.meta.storySlugs,
    };
    const urls = await buildMagazineIssueUrls([row]);
    const pagePaths = resolveIssueStories(rewritten).map((s) => storyPath('2026-11', s.slug));
    assert.deepEqual(urls.map((u) => u.path), ['/hub/magazine/2026-11', ...pagePaths], 'issue first, then its stories, exactly as the page resolves them');
    assert.ok(pagePaths.includes('/hub/magazine/2026-11/cover-story-cherokee-closes-the-2026-circuit'));
    assert.ok(urls.every((u) => u.lastmod === '2026-11-26'));

    // Both sitemaps that list issues read the narrow columns.
    assert.match(read('pages/sitemap-core.xml.js'), /\.select\(MAGAZINE_SITEMAP_ISSUE_COLUMNS\)/);
    assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /\.select\(MAGAZINE_SITEMAP_ISSUE_COLUMNS\)/);
    assert.match(read('pages/sitemap.xml.js'), /buildMagazineIssueUrls\(supabase\)/);
});

/** Resolve a path the way Next's pages router does: static segments beat dynamic ones, segment by segment. */
function resolvePage(urlPath) {
    const base = path.join(ROOT, 'pages');
    const segments = urlPath.replace(/^\/+|\/+$/g, '').split('/');
    function walk(dir, rest) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        const [head, ...tail] = rest;
        if (tail.length === 0) {
            const files = entries.filter((e) => e.isFile()).map((e) => e.name);
            const exact = files.find((f) => f.replace(/\.(js|jsx|ts|tsx)$/, '') === head);
            if (exact) return path.join(dir, exact);
            const dirMatch = entries.find((e) => e.isDirectory() && e.name === head);
            if (dirMatch && fs.existsSync(path.join(dir, head, 'index.js'))) return path.join(dir, head, 'index.js');
            const dyn = files.find((f) => /^\[[^.\]]+\]\.(js|jsx|ts|tsx)$/.test(f));
            return dyn ? path.join(dir, dyn) : null;
        }
        const staticDir = entries.find((e) => e.isDirectory() && e.name === head);
        if (staticDir) {
            const hit = walk(path.join(dir, head), tail);
            if (hit) return hit;
        }
        const dynDir = entries.find((e) => e.isDirectory() && /^\[[^.\]]+\]$/.test(e.name));
        return dynDir ? walk(path.join(dir, dynDir.name), tail) : null;
    }
    const hit = walk(base, segments);
    return hit ? path.relative(ROOT, hit).replace(/\\/g, '/') : null;
}

test('STORY 5: every old magazine address still lands on its own page, and only a two-segment issue path is a story', () => {
    const expected = {
        '/hub/magazine': 'pages/hub/magazine/index.js',
        '/hub/magazine/2026-11': ISSUE_PAGE,
        '/hub/magazine/latest': ISSUE_PAGE,
        '/hub/magazine/print/2026-11': 'pages/hub/magazine/print/[issue].js',
        '/hub/magazine/live': 'pages/hub/magazine/live.js',
        '/hub/magazine/poker-rooms': 'pages/hub/magazine/poker-rooms.js',
        '/hub/magazine/table-tent': 'pages/hub/magazine/table-tent.js',
        '/hub/magazine/permission': 'pages/hub/magazine/permission.js',
        '/hub/magazine/rss.xml': 'pages/hub/magazine/rss.xml.js',
        '/hub/magazine/2026-11/cover-story-cherokee-closes-the-2026-circuit': STORY_PAGE,
    };
    for (const [url, file] of Object.entries(expected)) {
        assert.equal(resolvePage(url), file, url);
    }
    assert.equal(resolvePage('/hub/magazine/2026-11/a/b'), null, 'deeper paths are not pages');

    // The issue page itself is unchanged: its canonical, its reader view, its page query.
    const issue = read(ISSUE_PAGE);
    assert.match(issue, /const canonicalUrl = `\$\{MAGAZINE_SITE_URL\}\/hub\/magazine\/\$\{manifest\.slug\}`;/);
    assert.match(issue, /const initialView = query\?\.view === 'reader' \? 'reader' : 'flipbook';/);
    assert.match(issue, /clampPageNumber\(rawQueryPage/);
    // Nothing rewrites or redirects the magazine tree.
    for (const file of ['vercel.json', 'next.config.js']) {
        assert.doesNotMatch(read(file), /hub\/magazine/, `${file} leaves /hub/magazine alone`);
    }
});

test('STORY 6: the magazine tree keeps its three dynamic page files and no more (route budget)', () => {
    const files = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full);
            else if (/\.(js|jsx|ts|tsx)$/.test(e.name)) files.push(path.relative(ROOT, full).replace(/\\/g, '/'));
        }
    };
    walk(path.join(ROOT, 'pages/hub/magazine'));
    const dynamic = files.filter((f) => f.includes('[')).sort();
    assert.deepEqual(dynamic, [
        'pages/hub/magazine/[issue].js',
        'pages/hub/magazine/[issue]/[story].js',
        'pages/hub/magazine/print/[issue].js',
    ], 'each dynamic page costs two Vercel routes; extend one of these instead of adding another');
});

test('STORY 7: every write that makes or keeps an issue public freezes its story slugs', () => {
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /import \{ withFrozenStorySlugs \} from '\.\/magazineStoryPages\.mjs';/);
    assert.match(
        compiler,
        /const manifest =\s*nextStatus === 'published'\s*\?\s*withFrozenStorySlugs\(gatedManifest, existingIssue\?\.status === 'published' \? existingIssue\.manifest_json : null\)\s*:\s*gatedManifest;/,
    );
    const persistAt = compiler.indexOf('manifest_json: manifest,', compiler.indexOf('withFrozenStorySlugs(gatedManifest'));
    assert.ok(persistAt > 0, 'the frozen manifest is the one persisted');

    const api = read('pages/api/news/magazine.js');
    assert.match(api, /manifest = withFrozenStorySlugs\(manifest, wasAlreadyPublished \? issue\?\.manifest_json \|\| null : null\);/);
    const publishUpdate = api.slice(api.indexOf("manifest = withFrozenStorySlugs("), api.indexOf(".select('*')", api.indexOf("manifest = withFrozenStorySlugs(")));
    assert.match(publishUpdate, /status: 'published',[\s\S]*manifest_json: manifest,/, 'going public writes the frozen manifest in the same update');
    assert.match(api, /submitToIndexNow\(\[newsstandUrl\.href, publishedIssueUrl\.href, \.\.\.storyUrls\]\)/, 'the publish ping names every story');
});

test('STORY 8: the story page carries one subscribe bar, links back to the issue and its neighbours, and the real wordmark', () => {
    const src = read(STORY_PAGE);
    const mounts = [...src.matchAll(/<NewsletterCaptureBar\b([^>]*)\/>/g)].map((m) => m[1]);
    assert.equal(mounts.length, 1, 'exactly one subscribe bar');
    assert.match(mounts[0], /variant="inline"/);
    assert.match(mounts[0], /alwaysVisible/);
    assert.match(mounts[0], /source="capture:magazine_story"/);
    assert.equal(MAGAZINE_STORY_SUBSCRIBE_SOURCE, 'capture:magazine_story');
    const api = read('pages/api/news/subscribe.js');
    const m = api.match(/typeof source === 'string' && \/(\^\[a-z0-9:_-\]\{1,64\}\$)\/i\.test\(source\)/);
    assert.ok(m && new RegExp(m[1], 'i').test('capture:magazine_story'), 'the subscribe API keeps the source as given');

    assert.match(src, /const flipHref = storyFlipbookPath\(issue\.slug, story\);/);
    assert.match(src, /Read The Full Issue/);
    assert.match(src, /Open In Flip View/);
    assert.match(src, /label="Previous Story"/);
    assert.match(src, /label="Next Story"/);
    assert.match(src, /rel=\{align === 'left' \? 'prev' : 'next'\}/);
    assert.match(src, /src=\{MAGAZINE_STORY_PUBLISHER_LOGO\}/);

    const article = read('src/components/magazine/MagazineStoryArticle.js');
    for (const body of [src, article]) {
        assert.doesNotMatch(body, /brain-mark|brain\.webp/i, 'never the brain icon');
        assert.doesNotMatch(body, /\b(yellow|gold|amber|purple|pink)\b/i, 'no banned colour words');
        assert.doesNotMatch(body, /\b(?:#ffd|#fc0|#fbbf24|#f59e0b|#eab308)/i, 'no banned colours');
    }
    // Button and link labels are Title Case.
    const labels = [...`${src}\n${article}`.matchAll(/>\s*([A-Z][A-Za-z' ]{3,60}?)\s*(?:&rarr;)?\s*</g)].map((x) => x[1].trim());
    const small = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'to', 'for', 'at', 'by', 'or']);
    for (const label of labels) {
        for (const word of label.split(/\s+/)) {
            if (!small.has(word)) assert.match(word, /^[A-Z0-9]/, `"${label}" is Title Case`);
        }
    }
});
