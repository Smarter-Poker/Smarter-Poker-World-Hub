/**
 * The news pages state only what is known, and what they offer works.
 * (Owner, 2026-12-18.) Each test names what was broken.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { summarizeSignupAttribution, sanitizeAttributionLandingPath } from '../src/lib/acquisition/attributionSummary.mjs';
import { PUBLIC_LANDING_HUB_PREFIXES } from '../src/lib/acquisition/firstTouch.mjs';
import {
  cleanFollows, followsFilter, groupSameStory, matchesFollows, measuredReadMinutes, pictureCredit, storyNames, storyTours,
} from '../src/lib/news/storyDesk.mjs';
import { newsPicturePath, removeNewsPicture, storyIdFrom } from '../src/lib/news/removePicture.mjs';
import { newsPictures, oneStoryEach, storyProblem, verdict } from '../scripts/ci/check-live-news.mjs';

import { isClientApp, readerHtml } from '../src/lib/news/readerHtml.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const PAGE = read('pages/hub/news.js');
const ARTICLE = read('pages/hub/article.js');

test('a read time is measured or absent: the column default of 3 is never shown', () => {
  assert.equal(measuredReadMinutes({ read_time: 3 }), null);
  assert.equal(measuredReadMinutes({ read_time: 3, tags: ['Alex Foxen'] }), null);
  assert.equal(measuredReadMinutes({ read_time: 3, tags: ['timed'] }), 3);
  assert.equal(measuredReadMinutes({ content: 'word '.repeat(450) }), 2);
  for (const file of ['pages/hub/article.js', 'src/components/seo/NewsArchivePage.jsx', 'src/components/news/NewsBox.js', 'src/lib/seo/newsArchiveServer.mjs', 'pages/hub/training/gto-news.js']) {
    assert.doesNotMatch(read(file), /read_time\s*(\|\||\?\?)\s*\d|read_time\) > 0 \? Number\(\w+\.read_time\) : 3/, file);
  }
});

test('a view is counted however the story reached the article page', () => {
  const effect = ARTICLE.slice(ARTICLE.indexOf('const countedViewRef'), ARTICLE.indexOf('}, [article?.id]);'));
  assert.match(effect, /countedViewRef\.current === article\.id/);
  assert.match(effect, /fetch\('\/api\/news\/articles', \{\s*method: 'POST'/);
  assert.equal(ARTICLE.split("fetch('/api/news/articles'").length - 1, 1, 'counted in one place only');
});

test('opening a story has its own allowance, apart from hover loading', () => {
  const proxy = read('pages/api/proxy.js');
  assert.match(proxy, /checkProxyRate\(`prewarm:\$\{clientIp\}`, PREWARM_RATE_LIMIT\)/);
  assert.ok(Number(proxy.match(/const PROXY_RATE_LIMIT = (\d+)/)[1]) >= 60);
  const card = read('src/components/social/ArticleCard.jsx');
  assert.match(card, /'X-Reader-Prewarm': '1'/);
  const skipped = card.slice(card.indexOf('const PROXY_SKIP_DOMAINS'), card.indexOf('];', card.indexOf('const PROXY_SKIP_DOMAINS')));
  assert.doesNotMatch(skipped, /pokernews\.com|cardplayer\.com/, 'both open in the reader');
});

const prepare = (html) => readerHtml(html, { pageUrl: 'https://www.poker.org/latest-news/a/', site: 'https://smarter.poker', canRead: (h) => h.endsWith('poker.org') });
const STORY = `<p>${'The whole story is already here. '.repeat(60)}</p>`;

test('a page whose own app would replace the story with an error is shown without that app', () => {
  // Poker.org (Next.js) and WSOP (Nuxt) both answered 200 with full text and
  // then crashed in front of the reader.
  for (const app of ['<script src="/_next/static/chunks/main.js"></script>', '<div id="__nuxt"></div><script>window.__NUXT__={}</script>']) {
    const page = `<html><head><link rel="modulepreload" href="/x.js"></head><body>${STORY}<noscript><img src="/a.jpg"></noscript>${app}</body></html>`;
    assert.ok(isClientApp(page));
    const out = prepare(page);
    assert.doesNotMatch(out, /_next\/static|__NUXT__|modulepreload|<noscript/);
    assert.match(out, /The whole story is already here/);
    assert.match(out, /<img src="\/a\.jpg">/);
  }
  // Nothing to read without its scripts: leave them. Not an app: leave them.
  assert.match(prepare('<body><div id="__nuxt"></div><script src="/app.js"></script></body>'), /app\.js/);
  assert.match(prepare(`<body>${STORY}<script src="/ads.js"></script></body>`), /ads\.js/);
});

test('links in the reader lead to our reader, or to a new tab, never to a page that does not exist', () => {
  const out = prepare('<html><head><base href="/old/"></head><body><a class="x" href="/b?x=1&amp;y=2">b</a><a href="https://x.com/z" target="_top">z</a><a href="mailto:a@b.c">m</a></body></html>');
  assert.equal(out.match(/<base\b/g).length, 1);
  assert.match(out, /<a class="x" href="https:\/\/smarter\.poker\/api\/proxy\?url=https%3A%2F%2Fwww\.poker\.org%2Fb%3Fx%3D1%26y%3D2">/);
  assert.match(out, /<a href="https:\/\/x\.com\/z" target="_blank" rel="noopener noreferrer">/);
  assert.match(out, /href="mailto:a@b\.c"/);
  assert.doesNotMatch(out, /href="\/api\/proxy/, 'a relative address resolves against the publisher');
});

const at = (h) => new Date(Date.UTC(2026, 11, 18) - h * 3_600_000).toISOString();
const story = (source_name, title, h) => ({ id: title, source_name, title, published_at: at(h) });

test('reports of one event fold together and different events do not', () => {
  const groups = groupSameStory([
    story('WSOP', 'ALEX FOXEN WINS 2026 WSOP POY, FIRST NAME ON THE BINION CUP', 4),
    story('Poker.org', 'Leaving no doubt - Foxen wins WSOP Paradise Super Main Event and POY', 6),
    story('PokerNews', 'Newly Crowned POY Alex Foxen Wins WSOP Paradise Super Main Event for $8M', 6),
    story('CardPlayer', 'Alex Foxen Wins WSOP Paradise Super Main Event For $8 Million', 8),
    story('PokerNews', 'Thomas Eychenne Leads Final Seven in WSOP Paradise Super Main Event', 20),
    story('CardPlayer', 'Gabriel Andrade Wins WSOP Paradise PLOSSUS Bracelet', 25),
    story('CardPlayer', 'Kiat Lee Wins First Bracelet At WSOP Paradise', 25),
    story('CardPlayer', 'Alex Foxen Wins WSOP Paradise Super Main Event For $8 Million', 200),
  ]);
  assert.deepEqual(groups.map((g) => g.others.length), [0, 2, 0, 0, 0, 0]);
  assert.equal(groups.reduce((n, g) => n + 1 + g.others.length, 0), 8, 'no story is lost');
});

test('following matches whole names, and a follow list cannot change the query', () => {
  const foxen = { title: 'Foxen wins again', source_name: 'CardPlayer', tags: ['Alex Foxen', 'timed', 'recap-skipped', 'tournament', 'news', 'pokernews', 'cardplayer'] };
  assert.ok(matchesFollows(foxen, ['alex foxen']));
  assert.ok(matchesFollows(foxen, ['Card Player']));
  assert.ok(!matchesFollows(foxen, ['Fox']));
  assert.ok(!matchesFollows(foxen, ['timed']));
  assert.ok(!matchesFollows(foxen, ['recap-skipped']));
  assert.ok(!matchesFollows(foxen, ['tournament']));
  assert.ok(!matchesFollows(foxen, []));
  assert.deepEqual(storyNames(foxen), ['Alex Foxen']);
  assert.deepEqual(cleanFollows(['WSOP', 'wsop', '', 'x']), ['WSOP']);
  assert.doesNotMatch(followsFilter(['a),id.eq.1,(b"{}']), /\)|\(|,id\.eq/);
  assert.equal(followsFilter(['-']), '');
  assert.match(read('pages/api/news/articles.js'), /if \(following\) out = followFilter \? out\.or\(followFilter\) : out\.is\('id', null\)/);
});

test('alerts go to people who follow the story, and never in a burst', () => {
  const sender = read('pages/api/news/notify-new.js');
  assert.match(sender, /\? matchesFollows\(article, p\.follows\)\s*: article === candidates\[0\]/);
  assert.match(sender, /const MAX_PER_PERSON = 3;/);
  assert.match(sender, /for \(const person of audience\) person\.left -= 1;/);
});

// 2026-12-18: the workers sent their own CRON_SECRET, which is not this site's and must not be,
// so every story alert and search-engine notice was refused with a 401 nobody saw.
test('story alerts accept our own backend and nobody else', async () => {
  const run = (path, modules) => {
    const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    new Function('require', 'exports', 'process', 'console', code)((id) => {
      assert.ok(id in modules, `Unexpected dependency ${id}`);
      return modules[id];
    }, exports, { env: { CRON_SECRET: 'site-secret-0123456789' } }, { log() {}, warn() {}, error() {} });
    return exports;
  };
  const authority = run('src/lib/server/databaseServiceAuthority.js', {
    '../supabaseServerClient': { createClient: (_url, key) => ({ rpc: () => ({ abortSignal: async () => {
      if (key === 'service') return { data: [], error: null, status: 200 };
      if (key === 'outage') return { data: null, error: { code: 'x' }, status: 500 };
      return { data: null, error: { code: '42501' }, status: 403 };
    } }) }) },
  });
  const { default: handler } = run('pages/api/news/notify-new.js', {
    '../../../src/lib/server/serviceRoleKey': { requireServiceRoleKey: () => 'k', sendServiceKeyMissing: () => false },
    '../../../src/lib/supabaseServerClient': { createClient: () => ({}) },
    '../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../src/lib/commander/pushNotifications': { getOneSignalStatus: () => ({ configured: false }) },
    '../../../src/lib/seo/indexNowPing.mjs': {},
    '../../../src/lib/operationalAlerts.mjs': await import('../src/lib/operationalAlerts.mjs'),
    '../../../src/lib/news/storyDesk.mjs': {},
    '../../../src/lib/security/decoyCredentials.mjs': { refuseIfDecoy: async () => false },
    '../../../src/lib/server/databaseServiceAuthority': authority,
  });
  const ask = async (authorization) => {
    let answered;
    const res = { setHeader() {}, status(code) { answered = code; return this; }, json() { return this; } };
    await handler({ method: 'POST', headers: authorization ? { authorization } : {}, query: { dryRun: '1' } }, res);
    return answered;
  };
  // Past the door it stops at "push is not configured" (503) in this test.
  assert.equal(await ask('Bearer service'), 503);
  assert.equal(await ask('Bearer site-secret-0123456789'), 503);
  assert.equal(await ask('Bearer the-workers-own-cron-secret'), 401);
  assert.equal(await ask('Bearer a-signed-in-player'), 401);
  assert.equal(await ask(null), 401);
  assert.equal(await ask('Bearer outage'), 503);
  assert.doesNotMatch(read('pages/api/internal/tournament-reminders.js'), /get_tournament_reminder_delivery/, 'one shared check, not two copies');
});

test('the signup report names the news page and calls a plain Facebook click a referral', () => {
  const summary = summarizeSignupAttribution([
    { raw_user_meta_data: { acquisition_utm_source: 'facebook', acquisition_utm_medium: 'social', acquisition_landing_path: '/hub/article', seo_source: 'news-reader' } },
    { raw_user_meta_data: { acquisition_utm_source: 'share', acquisition_utm_medium: 'social', acquisition_utm_campaign: 'news_share', acquisition_landing_path: '/hub/article' } },
  ]);
  assert.equal(summary.channels.referral, 1);
  assert.equal(summary.channels.paid_or_utm, 1);
  assert.deepEqual(summary.landingPages, [{ path: '/hub/article', count: 2 }]);
  assert.deepEqual(summary.sources.map((s) => s.source).sort(), ['button: news-reader', 'facebook', 'share']);
  // Everything recorded as a landing page must be reported as that page.
  for (const page of PUBLIC_LANDING_HUB_PREFIXES) assert.equal(sanitizeAttributionLandingPath(`/hub/${page}`), `/hub/${page}`);
  assert.equal(sanitizeAttributionLandingPath('/hub/club-arena/invite/ABC123'), '/hub', 'invite codes never reach the report');
});

test('a story links to the tours it names', () => {
  assert.deepEqual(storyTours({ title: 'Chahn Jung Wins WPT Bay 101 Shooting Star' }).map((t) => t.href), ['/hub/tours/WPT', '/hub/tours/BAY_101']);
  assert.deepEqual(storyTours({ title: 'WPT Global Celebrates AoF Launch' }), []);
  const codes = Object.keys(JSON.parse(read('data/tour-source-registry.json')).tours);
  for (const code of read('src/lib/news/storyDesk.mjs').matchAll(/^\s+\['([A-Z_0-9]+)', '[^']+', \//gm)) assert.ok(codes.includes(code[1]), code[1]);
});

test('a publisher picture is credited and can be taken down for good', async () => {
  const stored = 'https://k.supabase.co/storage/v1/object/public/images/news-mirror/pnimg.net/' + 'a'.repeat(32);
  assert.equal(pictureCredit({ image_url: stored, source_name: 'PokerNews' }), 'PokerNews');
  assert.equal(pictureCredit({ image_url: stored.replace('pnimg.net', 'images.pexels.com'), source_name: 'PokerNews' }), 'Pexels');
  assert.equal(pictureCredit({ image_url: `${stored}?removed=1`, source_name: 'PokerNews' }), null);
  assert.match(ARTICLE, /Photo: \{photoCredit\}/);
  assert.match(ARTICLE, /mailto:support@smarter\.poker/);

  const raw = 'https://pnimg.net/w/a.jpg?x=1';
  assert.equal(newsPicturePath(raw), `news-mirror/pnimg.net/${createHash('sha256').update(raw).digest('hex').slice(0, 32)}`, 'the workers\' own path');
  assert.equal(newsPicturePath(`${stored}?removed=1`), `news-mirror/pnimg.net/${'a'.repeat(32)}`);
  assert.equal(newsPicturePath('/images/x.png'), null);
  assert.equal(storyIdFrom('https://smarter.poker/hub/article?id=0B7A1C2D-1111-4222-8333-444455556666&x=1'), '0b7a1c2d-1111-4222-8333-444455556666');

  const calls = [];
  const chain = (table) => {
    let lastInCol = '';
    const q = { select: () => q, eq: () => q, in: (c, v) => { lastInCol = c; calls.push([table, 'in', c, v]); return q; }, update: (v) => { calls.push([table, 'update', v]); return q; },
      maybeSingle: async () => ({ data: { id: '1', title: 'T', image_url: stored } }),
      then: (ok) => ok({ data: table === 'poker_news'
        ? [{ id: '1', source_url: 'https://p/1', social_post_id: 'sys-post' }, { id: '2', source_url: 'https://p/2', social_post_id: null }]
        : lastInCol === 'id' ? [{ id: 'sys-post' }] : [{ id: 'f' }] }) };
    return q;
  };
  const supabase = { from: chain, storage: { from: () => ({
    getPublicUrl: (p) => ({ data: { publicUrl: `https://k.supabase.co/storage/v1/object/public/images/${p}` } }),
    upload: async (p, b, o) => { calls.push(['upload', p, o]); return {}; } }) } };
  const result = await removeNewsPicture({ supabase, storyId: '1', reason: 'asked', adminId: 'me', artwork: { buffer: Buffer.from('x'), contentType: 'image/webp' } });
  assert.deepEqual(result, { status: 200, title: 'T', stories: 2, feedPosts: 2 });
  assert.ok(calls.some((c) => c[0] === 'social_posts' && c[1] === 'in' && c[2] === 'id' && c[3].includes('sys-post')), 'updates SYSTEM_UUID posts linked by social_post_id');
  const upload = calls.find((c) => c[0] === 'upload');
  assert.equal(upload[1], `news-mirror/pnimg.net/${'a'.repeat(32)}`, 'written over the copy, which is what stops it being copied again');
  assert.equal(upload[2].upsert, true);
  assert.deepEqual(calls.find((c) => c[0] === 'poker_news' && c[1] === 'update')[2], { image_url: `${stored}?removed=1` });
  const route = read('pages/api/news/remove-picture.js');
  assert.ok(route.indexOf('requireNewsletterAdmin(req') < route.indexOf('removeNewsPicture({'), 'administrators only');
});

test('no empty boxes, holes or covered menus', () => {
  assert.match(PAGE, /\{msptNews\.length > 0 && <div className="widget mspt">/);
  const css = read('src/components/news/LiveWireStyles.js');
  const gap = css.indexOf(':last-child:nth-child(even)');
  assert.ok(gap > 0 && gap < css.indexOf('@media'), 'the lone last card spans its row at every width');
  const bar = read('src/components/news/NewsletterCaptureBar.module.css');
  assert.equal(bar.match(/(?<!-)\bbottom:/g).length, 1);
  assert.match(bar, /bottom: calc\(max\(var\(--sp-footer-height, 0px\), var\(--sp-footer-dock-height, 0px\)/);
});

test('back to top never covers the newsletter close button on a phone', () => {
  const label = 'Smarter.Poker Weekly Wire Subscription';
  assert.ok(read('src/components/news/NewsletterCaptureBar.js').includes(`aria-label="${label}"`));
  assert.ok(PAGE.includes(`body:has(aside[aria-label="${label}"]) .scroll-to-top-fab { display: none; }`));
});

test('a new topic, search or source never keeps the last one\'s stories', () => {
  // src/lib/swrCacheProvider.js turns keepPreviousData on for the whole site.
  assert.match(PAGE, /useSWR\(\s*`\/api\/news\/articles\?\$\{newsParams\}`,\s*fetchNewsJson,[\s\S]{0,260}\{ keepPreviousData: false \}/);
  assert.match(verdict({ pictures: [], stories: [], emptyPages: [], strays: ['Other'] }).join(), /outside the topic, such as "Other"/);
});

test('the MSPT fallback and its original publisher have separate card identities', () => {
  // Both slots can carry the same report. React must unmount both when filtering.
  const grid = PAGE.slice(PAGE.indexOf('topArticles.map((article, index)'), PAGE.indexOf('/* Infinite Scroll More Stories'));
  const expression = grid.match(/key=\{([^}]+)\}/)?.[1];
  assert.ok(expression);
  const key = new Function('article', 'return ' + expression);
  const report = { id: 'shared-story' };
  const mspt = key({ ...report, _boxNumber: 2 });
  const publisher = key({ ...report, _boxNumber: 3 });
  assert.notEqual(mspt, publisher);
  assert.notEqual(mspt, key(report));
  assert.notEqual(key(report), key({ id: 'another-story' }));
});

test('a topic filter always shows its own button', () => {
  assert.match(PAGE, /const \[activeTab, setActiveTabState\] = useState\('all'\)/);
  assert.match(PAGE, /<StoryFilterRow topic=\{activeTab\}/);
});

test('every release is followed by a real read of the live news pages', () => {
  const wf = read('.github/workflows/news-live-check.yml');
  assert.match(wf, /deployment_status:/);
  assert.doesNotMatch(wf, /schedule:/);
  const jobEnv = wf.slice(wf.indexOf('    env:'), wf.indexOf('    steps:'));
  assert.doesNotMatch(jobEnv, /runner\./, 'GitHub rejects a file that uses runner in a job env');
  assert.match(wf, /playwright/, 'a real browser: a crashed page still answers 200 with full text');
  assert.equal(storyProblem('Error : 500 Back to the Lobby'), 'shows an error');
  assert.equal(storyProblem('Menu Log In'), 'shows no story');
  assert.doesNotMatch(read('src/lib/news/readerHtml.mjs'), /via smarter\.poker/, "the publisher's page is credited to the publisher, not stamped as ours");
  // GitHub refuses a workflow that reads `runner` in a job's env, and shows no failing check for it.
  assert.doesNotMatch(wf.slice(wf.indexOf('jobs:'), wf.indexOf('    steps:')), /runner\.temp/);
  assert.equal(storyProblem('word '.repeat(200)), null);
  assert.equal(newsPictures('<img src="/api/news/image?u=a&amp;w=1"><img src="/logo.png">').length, 1);
  assert.equal(oneStoryEach([{ source_name: 'A', source_url: 'https://a/1' }, { source_name: 'A', source_url: 'https://a/2' }, { source_name: 'B', source_url: 'https://b/video/1' }]).length, 1);
  const good = Array.from({ length: 12 }, () => ({ ok: true, status: 200 }));
  const opened = [{ ok: true, status: 200, source: 'A' }, { ok: true, status: 200, source: 'B' }, { ok: false, status: 502, source: 'C' }];
  assert.deepEqual(verdict({ pictures: good, stories: opened, emptyPages: [] }), []);
  assert.match(verdict({ pictures: [...good, { ok: false, status: 429 }], stories: opened, emptyPages: [] })[0], /our own site refused 1/);
  assert.match(verdict({ pictures: good, stories: [{ ok: false, status: 403, source: 'A' }, ...opened], emptyPages: [] })[0], /our own reader refused: A/);
  assert.match(verdict({ pictures: good, stories: [{ ok: false, status: 200, problem: 'shows an error', source: 'WSOP' }, ...opened], emptyPages: [] })[0], /WSOP shows an error/);
  assert.match(verdict({ pictures: [], stories: [], emptyPages: ['/hub/news'] }).join(), /no headlines.*only 0.*no story/);
});
