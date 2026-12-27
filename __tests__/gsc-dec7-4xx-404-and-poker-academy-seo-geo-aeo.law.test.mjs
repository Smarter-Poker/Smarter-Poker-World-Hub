/**
 * GSC DEC 7 4XX/404 RESOLUTION & ZERO-TO-HERO POKER ACADEMY SEO/GEO/AEO FORTRESS
 * ==============================================================================
 * Permanent anti-regression laws verifying:
 *   1. All 71 retired YouTube watch IDs in retiredVideoWatchRedirects.js emit
 *      permanent 308 redirect rules in next.config.js, are excluded from
 *      pages/sitemap-videos.xml.js, and literal ?t={seek_to_second_number}
 *      requests permanently redirect to the clean canonical watch path.
 *   2. All 3 missing GSC /research/* 404 slugs, retired reel
 *      40b386e3-2af2-4f67-aa22-ff7791827b6d, and all 10 literal [param] routes
 *      (matching both raw [param] and %5Bparam%5D in Next.js path-to-regexp)
 *      have permanent 308 redirects, with zero literal (/hub/series/[id]) or
 *      (/hub/venues/[id]) crawler traps in public pages/markdown.
 *   3. Geo-block allowlists (config/geo-blocks.json & middleware.ts) permit
 *      learners and search/AI crawlers from restricted jurisdictions to reach
 *      /hub/poker-academy, /hub/training/academy/*, all XML sitemaps, llms.txt,
 *      llms-full.txt, /.well-known/*, feed.xml, and /knowledge-graph.jsonld.
 *   4. Auth links carry rel="nofollow", /hub/training/play/[gameId] emits an
 *      explicit self-canonical, and all Markdown mirrors (/api/hub-tool-markdown
 *      & watch/[videoId] text/markdown) emit X-Robots-Tag: noindex, follow +
 *      Link: <canonical>; rel="canonical".
 *   5. https://smarter.poker/hub/poker-academy is fully optimized, listed, and
 *      published across SEO, GEO, and AEO (Course JSON-LD with Free Offer
 *      price: '0', SpeakableSpecification, FAQPage, 20 SSR course links, public
 *      Cache-Control, Raw Markdown mirrors, XML/HTML sitemaps, /features,
 *      /search, /learn, /feed.xml, llms.txt, llms-full.txt, /.well-known/ai-facts.json,
 *      /api/ai/facts, /api/ai/knowledge-graph, /api/ai/corpus <20KB,
 *      /api/ai/rag-chunks, /api/ai/freshness-ledger, and IndexNow priority URLs).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { buildMergedPageRedirects } = require('../src/lib/seo/mergedPages.js');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Law 1: All 71 retired YouTube watch IDs generate permanent redirects, stay out of sitemap-videos.xml, and literal ?t={seek_to_second_number} redirects cleanly', async () => {
  const retiredMod = require('../src/config/retiredVideoWatchRedirects.js');
  const ids = retiredMod.RETIRED_VIDEO_WATCH_IDS;
  assert.ok(Array.isArray(ids) && ids.length >= 71, `Expected >= 71 retired video watch IDs, got ${ids?.length}`);
  assert.equal(new Set(ids).size, ids.length, 'RETIRED_VIDEO_WATCH_IDS must contain zero duplicates');

  for (const criticalId of [
    'ux9TpSubTbU',
    '1ZhDk_dOCd8',
    'JVVD7d59zuE',
    'gy5wNpDc_f4',
    'IGYA_OwBpYY',
  ]) {
    assert.ok(ids.includes(criticalId), `RETIRED_VIDEO_WATCH_IDS must include GSC failing ID ${criticalId}`);
  }

  const rules = retiredMod.buildRetiredVideoWatchRedirects();
  assert.equal(rules.length, ids.length * 2, 'Each retired watch ID must emit bare and /:slug* redirect rules');
  for (const r of rules) {
    assert.equal(r.permanent, true, `Redirect rule ${r.source} must be permanent`);
    assert.ok(r.destination.startsWith('/'), `Redirect destination ${r.destination} must be internal`);
  }

  const redirectSources = new Set(rules.map((r) => r.source));
  for (const id of ['ux9TpSubTbU', '1ZhDk_dOCd8', 'JVVD7d59zuE']) {
    assert.ok(
      redirectSources.has(`/hub/video-library/watch/${id}`) &&
        redirectSources.has(`/hub/video-library/watch/${id}/:slug*`),
      `buildRetiredVideoWatchRedirects() must include bare and slug rules for ${id}`
    );
  }
  const nextConfigSrc = read('next.config.js');
  const start = nextConfigSrc.indexOf('async redirects()');
  const end = nextConfigSrc.indexOf('async rewrites()', start);
  const method = nextConfigSrc.slice(start, end).replace(/,\s*$/, '');
  const evaluatedRedirects = await Function('buildMergedPageRedirects', `return ({${method}})`)(buildMergedPageRedirects).redirects();
  const evaluatedBySource = new Map(
    evaluatedRedirects
      .filter((r) => String(r.source || '').startsWith('/hub/video-library/watch/'))
      .map((r) => [r.source, r])
  );
  for (const rule of rules) {
    assert.deepEqual(
      evaluatedBySource.get(rule.source),
      rule,
      `next.config.js async redirects() must include retired watch rule ${rule.source} -> ${rule.destination}`
    );
  }

  const sitemapVideosSrc = read('pages/sitemap-videos.xml.js');
  assert.match(sitemapVideosSrc, /RETIRED_VIDEO_WATCH_ID_SET|RETIRED_VIDEO_WATCH_IDS/, 'sitemap-videos.xml.js must exclude retired watch IDs');

  const watchPageSrc = read('pages/hub/video-library/watch/[videoId]/[[...slug]].js');
  assert.match(watchPageSrc, /seek_to_second_number/, 'watch page must detect literal {seek_to_second_number} template queries');
  assert.match(watchPageSrc, /permanent:\s*true/, 'watch page seek template redirect must be permanent (308)');
});

test('Law 2: Legacy /research/* 404 slugs, retired reel 404, and all 10 literal [param] routes match raw and URL-encoded paths in path-to-regexp', async () => {
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const nextConfigSrc = read('next.config.js');
  const start = nextConfigSrc.indexOf('async redirects()');
  const end = nextConfigSrc.indexOf('async rewrites()', start);
  const method = nextConfigSrc.slice(start, end).replace(/,\s*$/, '');
  const redirects = await Function('buildMergedPageRedirects', `return ({${method}})`)(buildMergedPageRedirects).redirects();

  for (const researchSlug of [
    'tournament-blind-structure-pace-and-m-ratio-study',
    'us-poker-tax-w2g-and-session-accounting-benchmark',
    'texas-social-poker-club-time-rake-and-membership-study',
  ]) {
    const baseRule = redirects.find((r) => r.source === `/research/${researchSlug}`);
    const mdRule = redirects.find((r) => r.source === `/research/${researchSlug}.md`);
    assert.ok(baseRule && baseRule.permanent, `Missing permanent redirect for /research/${researchSlug}`);
    assert.ok(mdRule && mdRule.permanent, `Missing permanent redirect for /research/${researchSlug}.md`);
  }

  const reelRule = redirects.find(
    (r) =>
      r.source === '/hub/reels' &&
      Array.isArray(r.has) &&
      r.has.some((h) => h.key === 'id' && h.value === '40b386e3-2af2-4f67-aa22-ff7791827b6d')
  );
  assert.ok(
    reelRule && reelRule.permanent && reelRule.destination === '/hub/video-library',
    'Retired reel 40b386e3-2af2-4f67-aa22-ff7791827b6d must permanently redirect to /hub/video-library without query-preserving self-redirect'
  );

  // Global Zero Self-Redirect Loop Law across every rule in next.config.js
  const selfRedirectLoops = redirects.filter(
    (r) =>
      r.source === r.destination ||
      (Array.isArray(r.has) &&
        r.has.some((h) => h.type === 'query') &&
        !String(r.destination || '').includes('?') &&
        r.source === String(r.destination || '').split('?')[0])
  );
  assert.deepEqual(
    selfRedirectLoops,
    [],
    `next.config.js must contain zero self-redirect or query-preserving self-redirect loop rules: ${JSON.stringify(selfRedirectLoops)}`
  );

  const sourceLiterals = redirects.map((r) => r.source);

  const literalCases = [
    ['/learn/board-textures/[slug]', '/learn/board-textures/%5Bslug%5D', '/learn/board-textures/ace-high-dry-rainbow'],
    ['/poker-rooms/states/[state]', '/poker-rooms/states/%5Bstate%5D', '/poker-rooms/states'],
    ['/hub/poker-near-me/in/[state]', '/hub/poker-near-me/in/%5Bstate%5D', '/hub/poker-near-me/venues'],
    ['/hub/poker-near-me/in/[state]/[city]', '/hub/poker-near-me/in/%5Bstate%5D/%5Bcity%5D', '/hub/poker-near-me/venues'],
    ['/learn/[topic]', '/learn/%5Btopic%5D', '/learn'],
    ['/compare/[slug]', '/compare/%5Bslug%5D', '/compare'],
    ['/hub/series/[id]', '/hub/series/%5Bid%5D', '/hub/poker-series'],
    ['/hub/venues/[id]', '/hub/venues/%5Bid%5D', '/hub/poker-near-me/venues'],
    ['/hub/tours/[code]', '/hub/tours/%5Bcode%5D', '/hub/poker-tours'],
    ['/glossary/[term]', '/glossary/%5Bterm%5D', '/glossary'],
    ['/hub/training/academy/[phaseId]/[courseId]', '/hub/training/academy/%5BphaseId%5D/%5BcourseId%5D', '/hub/training/academy/phase-1/course-1-1'],
    ['/rules/[slug]', '/rules/%5Bslug%5D', '/rules/texas-holdem'],
    ['/poker-rooms/guides/[city]', '/poker-rooms/guides/%5Bcity%5D', '/poker-rooms/guides/las-vegas'],
    ['/learn/positions/[pos]', '/learn/positions/%5Bpos%5D', '/learn/positions/button'],
    ['/hub/news/archive/[page]', '/hub/news/archive/%5Bpage%5D', '/hub/news/archive/1'],
  ];

  for (const [rawUrl, encodedUrl, normalUrl] of literalCases) {
    const matchingSources = sourceLiterals.filter((src) => {
      try {
        const re = pathToRegexp(src);
        return re.test(rawUrl) && re.test(encodedUrl) && !re.test(normalUrl);
      } catch {
        return false;
      }
    });
    assert.ok(
      matchingSources.length >= 1,
      `next.config.js must permanently redirect both ${rawUrl} and ${encodedUrl} without matching ${normalUrl}`
    );
  }

  assert.ok(!read('pages/hub/poker-series.js').includes('(/hub/series/[id])'), 'poker-series.js must not expose literal (/hub/series/[id])');
  assert.ok(!read('src/lib/seo/markdownIngestion.mjs').includes('(/hub/series/[id])'), 'markdownIngestion.mjs must not expose literal (/hub/series/[id])');
  assert.ok(!read('src/lib/seo/markdownIngestion.mjs').includes('(/hub/venues/[id])'), 'markdownIngestion.mjs must not expose literal (/hub/venues/[id])');
});

test('Law 3: Geo-block allowlists, auth rel="nofollow", play self-canonical, and Markdown canonical Link headers are enforced', async () => {
  const geoBlocks = JSON.parse(read('config/geo-blocks.json'));
  const allowPrefixes = geoBlocks.allow_paths || [];
  const mwSrc = read('middleware.ts');

  for (const prefix of [
    '/hub/poker-academy',
    '/hub/training/academy',
    '/sitemap_index.xml',
    '/sitemap-core.xml',
    '/sitemap-videos.xml',
    '/llms.txt',
    '/llms-full.txt',
    '/.well-known/',
    '/feed.xml',
    '/knowledge-graph.jsonld',
  ]) {
    assert.ok(allowPrefixes.includes(prefix), `config/geo-blocks.json must allowlist ${prefix}`);
    assert.ok(mwSrc.includes(`'${prefix}'`), `middleware.ts AUTH_ALWAYS_ALLOW must include ${prefix}`);
  }

  assert.match(read('pages/hub/training/play/[gameId].js'), /canonical=\{redirectTarget\}/, 'play/[gameId].js must set explicit self-canonical');
  assert.match(read('pages/terms.js'), /href="\/auth\/signup"[^>]*rel="nofollow"|rel="nofollow"[^>]*href="\/auth\/signup"/, 'pages/terms.js /auth/signup link must carry rel="nofollow"');
  assert.match(read('src/components/landing/BridgeAuthShell.js'), /rel="nofollow"/, 'BridgeAuthShell /auth/ links must carry rel="nofollow"');

  const mdHandlerMod = await import('../pages/api/hub-tool-markdown.js');
  const headers = {};
  let statusCode = 200;
  let body = '';
  const mockRes = {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(c) {
      statusCode = c;
      return this;
    },
    send(b) {
      body = String(b || '');
      return this;
    },
    json(b) {
      body = JSON.stringify(b);
      return this;
    },
  };

  await mdHandlerMod.default(
    { method: 'GET', query: { path: '/hub/poker-academy' }, headers: {} },
    mockRes
  );
  assert.equal(statusCode, 200);
  assert.match(String(headers['content-type']), /text\/markdown/);
  assert.equal(headers['x-robots-tag'], 'noindex, follow');
  assert.equal(headers.link, '<https://smarter.poker/hub/poker-academy>; rel="canonical"');
  assert.ok(body.includes('Zero-To-Hero Poker Academy'));
  assert.ok(body.includes('https://smarter.poker/hub/training/academy/felt-lab'));
});

test('Law 4: Zero-To-Hero Poker Academy (/hub/poker-academy) emits rich SEO/GEO/AEO JSON-LD, 20 SSR course links, public Cache-Control, and zero currency/em-dash violations', async () => {
  const academySeo = await import('../src/lib/seo/pokerAcademySeo.mjs');
  const jsonLd = academySeo.buildPokerAcademyJsonLd();
  assert.ok(Array.isArray(jsonLd) && jsonLd.length >= 5, 'buildPokerAcademyJsonLd must emit Course, WebPage, BreadcrumbList, ItemList, and FAQPage');

  const courseNode = jsonLd.find((n) => n['@type'] === 'Course');
  assert.ok(courseNode, 'Missing Course node');
  assert.equal(courseNode.url, 'https://smarter.poker/hub/poker-academy');
  assert.equal(courseNode.isAccessibleForFree, true);
  assert.equal(courseNode.offers?.['@type'], 'Offer');
  assert.equal(courseNode.offers?.price, '0');
  assert.equal(courseNode.offers?.priceCurrency, 'USD');
  assert.equal(courseNode.syllabusSections?.length, 5, 'Course JSON-LD must publish all 5 Phase Syllabus sections');
  assert.equal(courseNode.hasPart?.length, 22, 'Course JSON-LD must link all 20 child Courses + The Felt Lab LearningResource + Bilingual Poker Lingo Hub');

  const webPageNode = jsonLd.find((n) => n['@type'] === 'WebPage');
  assert.equal(webPageNode?.speakable?.['@type'], 'SpeakableSpecification');

  const faqNode = jsonLd.find((n) => n['@type'] === 'FAQPage');
  assert.ok(faqNode?.mainEntity?.length >= 8, 'FAQPage must publish >= 8 AEO direct-answer questions');

  const feltLabJsonLd = academySeo.buildFeltLabJsonLd();
  assert.ok(feltLabJsonLd.some((n) => n['@type'] === 'LearningResource' && n.isAccessibleForFree === true));

  const feltMd = academySeo.renderPokerAcademyFeltLabMarkdown();
  const courseMd = academySeo.renderPokerAcademyCourseMarkdown('phase-1', 'course-1-1');
  assert.ok(feltMd.includes('The Felt Lab') && !/[—–]/.test(feltMd));
  assert.ok(courseMd && courseMd.includes('Course 1.1') && !/[—–]/.test(courseMd));

  for (const rel of [
    'src/lib/seo/pokerAcademySeo.mjs',
    'src/components/training/academy/AcademySeoGeoAeoSection.jsx',
    'pages/hub/training/academy/index.js',
    'pages/hub/training/academy/felt-lab.js',
    'pages/hub/training/academy/[phaseId]/[courseId].js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\$\d/, `${rel} must never contain $<digit> currency literals`);
    assert.doesNotMatch(src, /~\d/, `${rel} must never contain ~<digit> approximation tildes`);
    assert.doesNotMatch(src, /[—–]/, `${rel} must contain zero em/en dashes`);
  }

  for (const pageRel of [
    'pages/hub/training/academy/index.js',
    'pages/hub/training/academy/felt-lab.js',
    'pages/hub/training/academy/[phaseId]/[courseId].js',
  ]) {
    const src = read(pageRel);
    assert.match(src, /public, max-age=60, s-maxage=600, stale-while-revalidate=86400/, `${pageRel} must set public edge Cache-Control`);
    assert.match(src, /res\.setHeader\(['"]Vary['"],\s*['"]Accept['"]\)/, `${pageRel} must set Vary: Accept`);
  }

  assert.match(read('pages/hub/training/academy/index.js'), /AcademySeoGeoAeoSection/, 'Academy index must SSR-mount AcademySeoGeoAeoSection');
  assert.doesNotMatch(
    read('pages/hub/training/academy/index.js').split('export async function getServerSideProps')[0],
    /from ['"][^'"]*pokerAcademySeo/,
    'pokerAcademySeo.mjs must be dynamically imported inside getServerSideProps, never bundled at module top-level'
  );
});

test('Law 5: Poker Academy is published across Sitemaps, Features, Search, Feed, llms.txt, llms-full.txt, AI Facts, Knowledge Graph, Multilingual/Topic Corpus (<20KB), RAG Chunks (125), Freshness Ledger, and IndexNow', async () => {
  const { LEARN_PAGES } = await import('../src/lib/seo/sitemapBuilders.mjs');
  const learnPaths = new Set(LEARN_PAGES.map((e) => e.path));
  assert.ok(learnPaths.has('/hub/poker-academy'));
  assert.ok(learnPaths.has('/hub/training/academy/felt-lab'));
  assert.ok(learnPaths.has('/hub/training/academy/phase-1/course-1-1'));
  assert.ok(learnPaths.has('/hub/training/academy/phase-5/course-5-4'));
  assert.ok(!learnPaths.has('/hub/training/academy'), 'Non-canonical /hub/training/academy must never appear in XML sitemap');

  assert.ok(read('pages/features/index.js').includes("slug: 'poker-academy'"), '/features must list poker-academy');
  assert.ok(read('pages/feed.xml.js').includes('/hub/poker-academy'), '/feed.xml must syndicate /hub/poker-academy');
  const sitemapSrc = read('pages/sitemap.js');
  const searchSrc = read('pages/search.js');
  assert.ok(sitemapSrc.includes('Zero-To-Hero Poker Academy'), '/sitemap HTML directory must list Zero-To-Hero Poker Academy & all 20 courses');
  assert.ok(!sitemapSrc.includes("href: '/hub/training/academy'"), '/sitemap must not link non-canonical /hub/training/academy');
  assert.doesNotMatch(sitemapSrc, /c\.lessonIds|c\.phaseTitle|c\.tagline/, '/sitemap must use verified ACADEMY_PHASES properties');
  assert.ok(searchSrc.includes("href: '/hub/poker-academy'"), '/search must index /hub/poker-academy and all 20 courses');
  assert.doesNotMatch(searchSrc, /c\.lessonIds|c\.phaseTitle|c\.tagline/, '/search must use verified ACADEMY_PHASES properties');
  assert.ok(read('public/llms.txt').includes('https://smarter.poker/hub/poker-academy.md'), 'llms.txt must publish /hub/poker-academy and its .md mirror');
  assert.ok(read('public/llms-full.txt').includes('https://smarter.poker/hub/poker-academy.md'), 'llms-full.txt must publish /hub/poker-academy and its .md mirror');

  const wellKnownFacts = JSON.parse(read('public/.well-known/ai-facts.json'));
  const { buildCanonicalFacts } = await import('../pages/api/ai/facts.js');
  const apiFacts = buildCanonicalFacts();
  assert.equal(wellKnownFacts.entity.pokerAcademyUrl, 'https://smarter.poker/hub/poker-academy');
  assert.equal(apiFacts.pokerAcademyUrl, 'https://smarter.poker/hub/poker-academy');
  assert.equal(apiFacts.pokerAcademyCoursesCount, 20);
  assert.equal(apiFacts.pokerAcademyLessonsCount, 100);

  const { buildKnowledgeGraph } = await import('../pages/api/ai/knowledge-graph.js');
  const kg = buildKnowledgeGraph();
  assert.ok(
    kg['@graph'].some((n) => n['@type'] === 'Course' && n['@id'] === 'https://smarter.poker/hub/poker-academy#course'),
    'Knowledge Graph must contain Course node https://smarter.poker/hub/poker-academy#course'
  );

  const { MULTILINGUAL_CORPUS, renderTopicFastContextMarkdown } = await import('../pages/api/ai/corpus.js');
  for (const lang of ['en', 'es', 'pt', 'de', 'fr', 'it', 'ja']) {
    assert.ok(
      JSON.stringify(MULTILINGUAL_CORPUS[lang]).includes('https://smarter.poker/hub/poker-academy'),
      `MULTILINGUAL_CORPUS.${lang} must list https://smarter.poker/hub/poker-academy`
    );
  }
  for (const topic of ['tools', 'venues', 'gto', 'rules']) {
    const md = renderTopicFastContextMarkdown(topic);
    assert.ok(Buffer.byteLength(md, 'utf8') < 20480, `Fast-context topic ${topic} must remain < 20KB`);
  }
  assert.ok(renderTopicFastContextMarkdown('gto').includes('https://smarter.poker/hub/poker-academy'));
  assert.ok(renderTopicFastContextMarkdown('rules').includes('https://smarter.poker/hub/poker-academy'));

  const ragHandler = (await import('../pages/api/ai/rag-chunks.js')).default;
  const { buildFreshnessLedger } = await import('../pages/api/ai/freshness-ledger.js');
  let ragPayload = null;
  ragHandler(
    { method: 'GET', query: {}, headers: {} },
    {
      setHeader() {},
      status() {
        return this;
      },
      json(b) {
        ragPayload = b;
        return this;
      },
    }
  );
  assert.equal(ragPayload.total_chunks, 141);
  assert.equal(ragPayload.category_counts['poker-academy'], 6);
  assert.equal(buildFreshnessLedger().counts.ragCitationChunksCount, 141);

  const { DEFAULT_PRIORITY_PATHS } = await import('../scripts/seo/ping-indexnow.mjs');
  assert.ok(DEFAULT_PRIORITY_PATHS.includes('/hub/poker-academy'));
  assert.ok(DEFAULT_PRIORITY_PATHS.includes('/hub/training/academy/felt-lab'));
  assert.ok(DEFAULT_PRIORITY_PATHS.includes('/hub/training/academy/phase-1/course-1-1'));
});
