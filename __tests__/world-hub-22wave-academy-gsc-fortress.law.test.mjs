/**
 * 22-Item 4-Wave Master Roadmap Anti-Regression Law Suite (2026-12-07)
 *
 * Enforces:
 *   - Wave 1 (Items 1-6): GSC Zero-Warning VideoObject UTC uploadDate/Clip/caption,
 *     Dataset includedInDataCatalog, retired /hub/series/5001340 308 + SSR SeriesStopDossierPanel,
 *     club-arena.smarter.poker 308 + subdomain X-Robots-Tag noindex, .md mirror rel="nofollow",
 *     and Compile-Time Sitemap & Internal-Link Zero-404 Fortress Gate.
 *   - Wave 2 (Items 7-12): 20-Course AEO/FAQ/Speakable bundle (<=44-char titles), 54-film
 *     First-Party Video Sitemap, 5-question Practice Problems Quiz, 143-term Bilingual Lingo Hub
 *     + 54 real .es.vtt Spanish caption tracks, compactTranscript hub payload slimming, and
 *     W3C EducationalOccupationalCredential JSON-LD.
 *   - Wave 3 (Items 13-17): Homepage/LandingProductSummary/404 bridges, Glossary/Rules/Learn/Compare
 *     mesh bridges, 52-calculator SmarterCalculatorSaveBar two-way bridges, /api/ai/poker-academy +
 *     MCP/OpenAPI/llms.txt registration, and /compare/free-poker-academy-vs-paid-poker-courses +
 *     /embed/poker-academy-spot.
 *   - Wave 4 (Items 18-22): LinkedIn Certificate + X/Reddit viral sharing, post-signup welcome
 *     bridges, Poker Near Me live-cardroom bridges, Home-Game Host 10-Minute Crash Course, and
 *     end-of-course ecosystem handoffs + idle next-course/.vtt/.es.vtt prefetching.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ACADEMY_VIDEO_UPLOAD_DATE,
  listAllAcademyClips,
  buildAcademyVideoListSchema,
  buildCourseVideoSchema,
} from '../src/content/academy/videoSchema.js';
import {
  ACADEMY_PHASES,
  ALL_COURSES,
} from '../src/content/academy/curriculum.js';
import { ACADEMY_LINGO } from '../src/content/academy/lingo.js';
import {
  POKER_ACADEMY_LINGO_PATH,
  POKER_ACADEMY_LINGO_SEO_TITLE,
  POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS,
  buildPokerAcademyCredentialEntity,
  buildPokerAcademyPracticeQuizEntity,
  buildPokerAcademyJsonLd,
  buildAcademyCourseSeoTitle,
  buildPokerAcademyCourseSeoBundle,
  buildPokerAcademyLingoJsonLd,
  renderPokerAcademyLingoMarkdown,
} from '../src/lib/seo/pokerAcademySeo.mjs';
import {
  LEARN_PAGES,
  TOOLS_PAGES,
  STATIC_PAGES,
} from '../src/lib/seo/sitemapBuilders.mjs';
import { clipHasSpanishCaptions } from '../src/content/academy/englishOnlyClips.mjs';
import { compareRoutes } from '../src/content/compare/pages.js';
import { resolveConceptToolBridge } from '../src/lib/seo/conceptToolBridge.mjs';
import {
  resolveAcademyCourseBridge,
  resolveLearnClusterConversionBridge,
} from '../src/lib/seo/internalLinkMesh.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO, relPath), 'utf8');
}

function pageRouteExistsOnDisk(urlPath, rewriteSources) {
  const clean = String(urlPath || '').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (rewriteSources.has(clean)) return true;
  if (clean === '/') {
    return (
      fs.existsSync(path.join(REPO, 'pages/index.js')) ||
      fs.existsSync(path.join(REPO, 'pages/index.tsx'))
    );
  }
  const segments = clean.replace(/^\/+/, '').split('/');
  const exts = ['.js', '.jsx', '.ts', '.tsx'];

  function matchSegments(dir, idx) {
    if (!fs.existsSync(dir)) return false;
    const seg = segments[idx];
    const isLast = idx === segments.length - 1;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    assert.ok(entries.length > 0, `Expected non-empty route directory: ${dir}`);

    if (isLast) {
      for (const ext of exts) {
        if (fs.existsSync(path.join(dir, `${seg}${ext}`))) return true;
        if (fs.existsSync(path.join(dir, seg, `index${ext}`))) return true;
      }
      for (const entry of entries) {
        if (entry.isFile() && /^\[.+\]\.(js|jsx|ts|tsx)$/.test(entry.name)) {
          return true;
        }
        if (entry.isDirectory() && /^\[.+\]$/.test(entry.name)) {
          for (const ext of exts) {
            if (fs.existsSync(path.join(dir, entry.name, `index${ext}`))) return true;
          }
        }
      }
      return false;
    }

    if (matchSegments(path.join(dir, seg), idx + 1)) return true;
    for (const entry of entries) {
      if (entry.isDirectory() && /^\[\.\.\..+\]$/.test(entry.name)) return true;
      if (entry.isDirectory() && /^\[.+\]$/.test(entry.name)) {
        if (matchSegments(path.join(dir, entry.name), idx + 1)) return true;
      }
    }
    return false;
  }

  return matchSegments(path.join(REPO, 'pages'), 0);
}

test('Wave 1 (Items 1-5): VideoObject UTC uploadDate/Clip/captions, Dataset DataCatalog, Series 5001340 + SSR Dossier, Subdomain headers, and .md rel=nofollow', () => {
  // Item 1: VideoObject UTC uploadDate + embedUrl + EN/ES caption MediaObject + Clip Key Moments + compactTranscript slimming
  assert.equal(ACADEMY_VIDEO_UPLOAD_DATE, '2026-12-06T00:00:00Z');
  const clips = listAllAcademyClips('https://smarter.poker');
  assert.equal(clips.length, 54);

  const compactHubList = buildAcademyVideoListSchema('https://smarter.poker');
  const fullHubList = buildAcademyVideoListSchema('https://smarter.poker', { compactTranscript: false });
  assert.equal(compactHubList.numberOfItems, 54);
  const compactBytes = Buffer.byteLength(JSON.stringify(compactHubList), 'utf8');
  const fullBytes = Buffer.byteLength(JSON.stringify(fullHubList), 'utf8');
  assert.ok(
    fullBytes - compactBytes > 15000,
    `Expected compactTranscript hub schema to save >15KB vs full transcript (full=${fullBytes}, compact=${compactBytes})`,
  );
  const academyIndexSrc = readRepoFile('pages/hub/training/academy/index.js');
  assert.ok(
    !academyIndexSrc.includes('      videoListSchema,'),
    'getServerSideProps on /hub/poker-academy must not duplicate videoListSchema in __NEXT_DATA__ props alongside academyJsonLd',
  );

  // The sample is the first clip that still carries a Spanish track (meet-the-cards, listed first, is English-only since 2026-12-11).
  const sampleVideo = compactHubList.itemListElement.map((entry) => entry.item).find((item) => item.caption?.length === 2);
  assert.equal(compactHubList.itemListElement.filter((entry) => entry.item.caption?.length === 2).length, 12);
  assert.ok(compactHubList.itemListElement.every((entry) => entry.item.caption?.length >= 1), 'every clip lists its English captions');
  assert.equal(sampleVideo['@type'], 'VideoObject');
  // Every clip was re-recorded by the in-house pipeline: 2026-12-10 (the audit re-makes) or 2026-12-11.
  assert.equal(sampleVideo.uploadDate, '2026-12-11T00:00:00Z');
  assert.ok(sampleVideo.embedUrl.startsWith('https://smarter.poker/'));
  assert.equal(sampleVideo.caption.length, 2);
  assert.equal(sampleVideo.caption[0].inLanguage, 'en-US');
  assert.equal(sampleVideo.caption[1].inLanguage, 'es');
  assert.ok(new URL(sampleVideo.caption[1].contentUrl).pathname.endsWith('.es.vtt'));

  // Course-level VideoObject keeps full transcript + 3 Clip Key Moments by default
  const courseVideos = buildCourseVideoSchema(['lesson-1-1-1', 'lesson-1-1-2'], 'https://smarter.poker');
  assert.ok(courseVideos && courseVideos.itemListElement.length >= 1);
  assert.ok(Array.isArray(courseVideos.itemListElement[0].item.hasPart) && courseVideos.itemListElement[0].item.hasPart.length === 3);
  assert.equal(courseVideos.itemListElement[0].item.hasPart[0]['@type'], 'Clip');
  assert.ok(
    typeof courseVideos.itemListElement[0].item.transcript === 'string' &&
      courseVideos.itemListElement[0].item.transcript.length > 0,
  );

  // Item 2: Dataset includedInDataCatalog on all Dataset JSON-LD emitters
  for (const relPath of [
    'pages/research/annual-state-of-poker-2026.js',
    'pages/learn/matchups/[slug].js',
    'src/components/poker-near-me/lobby/lobbyController.js',
  ]) {
    const src = readRepoFile(relPath);
    assert.ok(
      src.includes('includedInDataCatalog') && src.includes('DataCatalog'),
      `Expected ${relPath} Dataset JSON-LD to include includedInDataCatalog DataCatalog`,
    );
  }

  // Item 3 & 4: next.config.js & middleware.ts retired series 5001340, club-arena host 308, subdomain noindex, and SSR SeriesStopDossierPanel
  const nextConfig = readRepoFile('next.config.js');
  assert.ok(nextConfig.includes("source: '/hub/series/5001340'"));
  assert.ok(nextConfig.includes("destination: '/hub/poker-series'"));
  assert.ok(nextConfig.includes("value: 'club-arena.smarter.poker'"));
  assert.ok(nextConfig.includes("destination: 'https://smarter.poker/hub/club-arena'"));
  assert.ok(nextConfig.includes("source: '/hub/poker-academy/lingo'"));

  const middleware = readRepoFile('middleware.ts');
  assert.ok(middleware.includes("'monitor.smarter.poker'"));
  assert.ok(middleware.includes("'engine-us-east.smarter.poker'"));
  assert.ok(middleware.includes("'engine-eu-west.smarter.poker'"));
  assert.ok(middleware.includes("'noindex, nofollow, noarchive'"));

  const seriesPage = readRepoFile('pages/hub/series/[id].js');
  assert.ok(seriesPage.includes('function SeriesStopDossierPanel'));
  assert.ok(seriesPage.includes('<SeriesStopDossierPanel'));
  assert.ok(seriesPage.includes("res.setHeader('X-Robots-Tag', 'noindex, follow')"));

  // Item 5: rel="nofollow" on raw .md HTML anchor badges
  for (const relPath of [
    'src/components/seo/AiPromptLauncher.js',
    'src/components/seo/GeoFollowUpChain.js',
    'pages/research/index.js',
    'pages/learn/poker-hand-rankings.js',
    'pages/tools/index.js',
    'pages/rules/index.js',
    'pages/rules/[slug].js',
    'pages/games/index.js',
    'pages/games/[variant].js',
  ]) {
    const src = readRepoFile(relPath);
    assert.ok(
      src.includes('nofollow'),
      `Expected ${relPath} .md anchor link to include rel="nofollow"`,
    );
  }
});

test('Wave 1 (Item 6): Compile-Time Sitemap & Internal-Link Zero-404 Fortress Gate', () => {
  const nextConfig = readRepoFile('next.config.js');
  const rewriteSources = new Set(
    [...nextConfig.matchAll(/source:\s*'([^':*(\[]+)'/g)].map((m) => m[1].replace(/\/+$/, '') || '/'),
  );

  const allEntries = [
    ...LEARN_PAGES.map((e) => e.path),
    ...TOOLS_PAGES.map((e) => e.path),
    ...STATIC_PAGES.map((e) => e.path),
    ...compareRoutes().map((e) => (typeof e === 'string' ? e : e.path)),
    '/compare/free-poker-academy-vs-paid-poker-courses',
  ];

  assert.ok(allEntries.length >= 450, `Expected >=450 static sitemap entries, got ${allEntries.length}`);
  assert.ok(allEntries.includes('/hub/poker-academy'));
  assert.ok(allEntries.includes('/hub/poker-academy/lingo'));
  assert.ok(allEntries.includes('/compare/free-poker-academy-vs-paid-poker-courses'));

  const retiredPatterns = [
    '/hub/series/5001340',
    'p1q5f0V5z3w',
    'M1E6j3H9b9o',
    'V9l0M7g5E8c',
  ];

  const missingRoutes = [];
  for (const routePath of allEntries) {
    assert.ok(!routePath.includes('[') && !routePath.includes(']'), `Literal [param] leaked into sitemap: ${routePath}`);
    assert.ok(!routePath.endsWith('.md'), `Raw .md mirror leaked into HTML sitemap: ${routePath}`);
    for (const retired of retiredPatterns) {
      assert.ok(!routePath.includes(retired), `Retired 404 pattern ${retired} leaked into sitemap: ${routePath}`);
    }
    if (!pageRouteExistsOnDisk(routePath, rewriteSources)) {
      missingRoutes.push(routePath);
    }
  }

  assert.deepEqual(
    missingRoutes,
    [],
    `Sitemap contains ${missingRoutes.length} route(s) with no matching pages/ file or next.config.js rewrite: ${missingRoutes.join(', ')}`,
  );
});

test('Wave 2 (Items 7-12): 20-Course AEO/FAQ/Speakable, 54-Film Video Sitemap, Practice Quiz, 143-Term Lingo + 54 .es.vtt Tracks, & Credential Schema', () => {
  // Item 7: All 20 courses build valid CourseSeoGeoAeoSection bundles with <=44 raw char titles
  assert.equal(ALL_COURSES.length, 20);
  for (const phase of ACADEMY_PHASES) {
    for (const course of phase.courses) {
      const title = buildAcademyCourseSeoTitle(course);
      assert.ok(
        title.length > 0 && title.length <= 44,
        `Course ${course.id} SEO title "${title}" exceeds 44 raw chars (${title.length})`,
      );
      const bundle = buildPokerAcademyCourseSeoBundle(phase, course, {});
      assert.equal(bundle.sectionData.faqEntries.length, 4);
      const types = new Set(bundle.jsonLd.map((n) => n['@type']));
      assert.ok(types.has('Course'));
      assert.ok(types.has('LearningResource'));
      assert.ok(types.has('FAQPage'));
      assert.ok(types.has('WebPage'));
      assert.ok(types.has('BreadcrumbList'));
      const webPage = bundle.jsonLd.find((n) => n['@type'] === 'WebPage');
      assert.equal(webPage.speakable?.['@type'], 'SpeakableSpecification');
    }
  }
  const coursePageSrc = readRepoFile('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.ok(coursePageSrc.includes('CourseSeoGeoAeoSection'));
  assert.ok(
    !coursePageSrc.includes("from '../../../../../src/lib/seo/pokerAcademySeo.mjs'"),
    '[phaseId]/[courseId].js must never statically import pokerAcademySeo.mjs into client JS chunks (exceeds 300KB Academy bundle budget)',
  );
  assert.ok(
    coursePageSrc.includes("await import('../../../../../src/lib/seo/pokerAcademySeo.mjs')"),
    '[phaseId]/[courseId].js must dynamically import pokerAcademySeo.mjs inside getServerSideProps',
  );

  // Item 8: 54 first-party Academy films wired in pages/sitemap-videos.xml.js
  const videoSitemapSrc = readRepoFile('pages/sitemap-videos.xml.js');
  assert.ok(videoSitemapSrc.includes('buildAcademyFirstPartyVideoEntries'));
  assert.ok(videoSitemapSrc.includes('listAllAcademyClips'));

  // Item 9 & 12: Practice Problems Quiz (5 questions) + W3C EducationalOccupationalCredential on /hub/poker-academy
  assert.equal(POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS.length, 5);
  const quizEntity = buildPokerAcademyPracticeQuizEntity();
  assert.equal(quizEntity['@type'], 'Quiz');
  assert.equal(quizEntity.hasPart.length, 5);
  for (const q of quizEntity.hasPart) {
    assert.equal(q['@type'], 'Question');
    assert.equal(q.acceptedAnswer['@type'], 'Answer');
    assert.ok(Array.isArray(q.suggestedAnswer) && q.suggestedAnswer.length >= 2);
  }
  const credEntity = buildPokerAcademyCredentialEntity();
  assert.equal(credEntity['@type'], 'EducationalOccupationalCredential');
  const academyGraph = buildPokerAcademyJsonLd({ videoListSchema: buildAcademyVideoListSchema('https://smarter.poker') });
  const academyGraphTypes = new Set(academyGraph.map((n) => n['@type']));
  assert.ok(academyGraphTypes.has('Quiz'));
  assert.ok(academyGraphTypes.has('EducationalOccupationalCredential'));

  // Item 10: 146-term Bilingual Poker Lingo Hub + 54 real .es.vtt Spanish WebVTT tracks
  assert.equal(POKER_ACADEMY_LINGO_PATH, '/hub/poker-academy/lingo');
  assert.ok(POKER_ACADEMY_LINGO_SEO_TITLE.length <= 44);
  assert.ok(ACADEMY_LINGO.length >= 143);
  const lingoJsonLd = buildPokerAcademyLingoJsonLd();
  const definedTermSet = lingoJsonLd.find((n) => n['@type'] === 'DefinedTermSet');
  assert.ok(definedTermSet);
  assert.ok(definedTermSet.hasDefinedTerm.length >= 60);
  const lingoMd = renderPokerAcademyLingoMarkdown();
  assert.ok(lingoMd.includes('-Term Poker Lingo Lexicon'));
  assert.ok(lingoMd.includes('Escalera Real'));

  const clips = listAllAcademyClips('https://smarter.poker');
  // The 42 clips whose words changed when they were re-made (englishOnlyClips.mjs) have no Spanish track; the other 12 do.
  assert.equal(clips.filter((clip) => clipHasSpanishCaptions(clip.slug)).length, 12);
  for (const clip of clips) {
    if (!clipHasSpanishCaptions(clip.slug)) {
      assert.ok(!fs.existsSync(path.join(REPO, 'public', 'academy', 'clips', `${clip.slug}.es.vtt`)), `${clip.slug} serves no out-of-date Spanish track`);
      continue;
    }
    const esVttPath = path.join(REPO, 'public', 'academy', 'clips', `${clip.slug}.es.vtt`);
    assert.ok(fs.existsSync(esVttPath), `Missing Spanish WebVTT track: public/academy/clips/${clip.slug}.es.vtt`);
    const content = fs.readFileSync(esVttPath, 'utf8');
    assert.ok(content.startsWith('WEBVTT'), `Invalid WEBVTT header in ${clip.slug}.es.vtt`);
    assert.ok(content.includes('-->'), `Missing cue timestamp in ${clip.slug}.es.vtt`);
  }
});

test('Waves 3 & 4 (Items 13-22): Link Mesh, Homepage/404, 52 Calculators, AI Endpoint/MCP/OpenAPI, Compare, Embed, Viral Shares & Retention Bridges', () => {
  // Item 13: Homepage footer, LandingProductSummary, and 404 recovery card
  assert.ok(readRepoFile('pages/index.js').includes('href="/hub/poker-academy"'));
  assert.ok(readRepoFile('src/components/landing/LandingProductSummary.js').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('pages/404.js').includes('/hub/poker-academy'));

  // Item 14 & 15: ConceptToolBridge, InternalLinkMesh, and SmarterCalculatorSaveBar two-way Academy bridges
  const potOddsBridge = resolveConceptToolBridge({ slug: 'pot-odds', title: 'Pot Odds' });
  assert.ok(potOddsBridge?.academyHref?.startsWith('/hub/training/academy/phase-'));
  assert.ok(potOddsBridge?.academyLabel?.length > 4);

  const courseBridge = resolveAcademyCourseBridge('icm-calculator');
  assert.equal(courseBridge.href, '/hub/training/academy/phase-5/course-5-2');
  const clusterBridge = resolveLearnClusterConversionBridge('formulas', 'pot-odds', 'Pot Odds');
  assert.equal(clusterBridge.mesh.length, 4);
  assert.ok(clusterBridge.academyCourse?.href?.startsWith('/hub/training/academy/phase-'));

  assert.ok(readRepoFile('pages/glossary/[term].js').includes('bridge.academyHref'));
  assert.ok(readRepoFile('pages/rules/[slug].js').includes('bridge.academyHref'));
  assert.ok(readRepoFile('src/components/seo/SmarterLearnBridgeCard.jsx').includes('bridge.academyCourse'));
  assert.ok(readRepoFile('src/components/seo/AcademyContextualBridge.jsx').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('src/components/seo/SmarterCalculatorSaveBar.jsx').includes('resolveCalcAcademyCourseHref'));
  assert.ok(readRepoFile('pages/compare/[slug].js').includes('/hub/poker-academy'));

  // Item 16: /api/ai/poker-academy + mcp.json (preserving toolsCount === 70) + openapi.json + llms.txt
  assert.ok(fs.existsSync(path.join(REPO, 'pages/api/ai/poker-academy.js')));
  const mcpJson = JSON.parse(readRepoFile('public/.well-known/mcp.json'));
  assert.equal(mcpJson.tools.length, 70);
  assert.equal(mcpJson.endpoints.pokerAcademy, 'https://smarter.poker/api/ai/poker-academy');
  const openApiJson = JSON.parse(readRepoFile('public/api/openapi.json'));
  assert.ok(openApiJson.paths['/api/ai/poker-academy']);
  const llmsTxt = readRepoFile('public/llms.txt');
  assert.ok(llmsTxt.includes('https://smarter.poker/hub/poker-academy/lingo'));
  assert.ok(llmsTxt.includes('https://smarter.poker/api/ai/poker-academy'));

  // Item 17: /compare/free-poker-academy-vs-paid-poker-courses & /embed/poker-academy-spot
  assert.ok(fs.existsSync(path.join(REPO, 'pages/compare/free-poker-academy-vs-paid-poker-courses.js')));
  assert.ok(readRepoFile('pages/compare/index.js').includes('/compare/free-poker-academy-vs-paid-poker-courses'));
  assert.ok(fs.existsSync(path.join(REPO, 'pages/embed/poker-academy-spot.js')));
  assert.ok(readRepoFile('pages/tools/embeds.js').includes('/embed/poker-academy-spot'));

  // Item 18: LinkedIn Add Certificate + X + Reddit share actions on GraduationCertificateCard & Duel
  const certSrc = readRepoFile('src/components/training/academy/GraduationCertificateCard.jsx');
  assert.ok(certSrc.includes('linkedin.com/profile/add?startTask=CERTIFICATION_NAME'));
  assert.ok(certSrc.includes('twitter.com/intent/tweet'));
  assert.ok(certSrc.includes('reddit.com/submit'));
  const duelSrc = readRepoFile('pages/hub/training/academy/duel/[code].js');
  assert.ok(duelSrc.includes('twitter.com/intent/tweet'));
  assert.ok(duelSrc.includes('reddit.com/submit'));

  // Item 19, 20, 21, 22: Welcome flows, Live Cardroom bridges, Home-Game Host kit, and idle prefetching
  assert.ok(readRepoFile('src/components/seo/SmarterUnlockedWelcomeBanner.jsx').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('src/components/auth/SignupWelcome.jsx').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('src/components/gates/NewUserWelcomeModal.jsx').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('pages/poker-rooms/guides/[city].js').includes('/hub/poker-academy'));
  assert.ok(readRepoFile('pages/hub/venues/[id].js').includes('/hub/poker-academy?walkthrough=1'));
  assert.ok(readRepoFile('pages/hub/home-games.js').includes('/hub/poker-academy/lingo'));
  const coursePageSrc = readRepoFile('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.ok(coursePageSrc.includes('.es.vtt') && coursePageSrc.includes('.prefetch('));
});
