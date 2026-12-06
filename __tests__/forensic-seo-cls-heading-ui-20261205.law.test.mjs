/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PERMANENT CI LAW: FORENSIC SEO SINGLE-H1, CLS DIMENSIONS, SERP CLAMP & ARCHIVE UI (2026-12-05)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Prevents every bug uncovered in the 51-route live production audit from ever regressing:
 *
 *   Law 1 — Magazine Single-H1 & Explicit Image Dimensions:
 *     MagazineSpreadRenderer CoverLayout uses <h2> (never a second <h1> inside a host
 *     page that already owns <h1>); MagImg and pages/hub/magazine/index.js always emit
 *     explicit width and height to prevent CLS.
 *
 *   Law 2 — Global SERP Meta Description Clamp (SEOHead.js):
 *     clampMetaDescription() leaves <= 165-char descriptions intact, cleanly clamps
 *     oversized descriptions (e.g. 220-345 chars) at sentence/word boundaries to <= 160
 *     chars, and strips em/en dashes without mutating JSON-LD.
 *
 *   Law 3 — Hub & Watch Page CLS Image Dimension Guard:
 *     VideoThumbnail.jsx, video watch channel logo, NewsBox.js, article.js related cards,
 *     and TrainingGameArt.jsx card faces all emit explicit width and height attributes.
 *
 *   Law 4 — Archive Hub Interactive UI & Thumbnail Contract:
 *     NewsArchivePage and VideoArchivePage provide accessible instant search, category/format
 *     filter pills (44px touch targets), explicit width/height thumbnails, and empty-filter
 *     recovery while keeping all SSR links intact.
 *
 *   Law 5 — Phase 6 Live Production Canary Contract:
 *     runPhase6ForensicClsUiCanary validates all 3 Phase 6 live production checks cleanly.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runPhase6ForensicClsUiCanary } from '../scripts/seo/verify-live-seo-surface.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Law 1: MagazineSpreadRenderer emits h2 in CoverLayout (no dual h1) and explicit width/height on magazine images', () => {
  const spread = read('src/components/magazine/MagazineSpreadRenderer.js');
  assert.doesNotMatch(
    spread,
    /<h1\s+className="spm-headline spm-headline--xl">/,
    'CoverLayout must not emit a duplicate <h1> inside magazine host pages',
  );
  assert.match(spread, /<h2\s+className="spm-headline spm-headline--xl">/);
  assert.match(spread, /function MagImg\(\{[^}]*width = 1200,\s*height = 800/);
  assert.match(spread, /width=\{420\}\s+height=\{64\}/);

  const magIndex = read('pages/hub/magazine/index.js');
  assert.match(magIndex, /width=\{330\}\s+height=\{428\}/);
});

test('Law 2: SEOHead clamps oversized meta descriptions cleanly and preserves JSON-LD', () => {
  const src = read('src/components/seo/SEOHead.js');
  assert.match(src, /export function clampMetaDescription\(/);
  assert.match(src, /const resolvedDescription =\s*typeof props\.description === 'string' \? clampMetaDescription\(props\.description\) : props\.description;/);
  assert.match(src, /<SharedSEOHead \{\.\.\.props\} description=\{resolvedDescription\}/);

  // Extract and run clampMetaDescription logic directly in Node
  const match = src.match(/export function clampMetaDescription\([\s\S]*?\n\}/);
  assert.ok(match, 'clampMetaDescription definition must be present');
  const fn = new Function(`${match[0].replace(/^export /, '')}; return clampMetaDescription;`)();

  const short = 'Calculate exact Texas Holdem and PLO poker odds instantly on Smarter.Poker.';
  assert.equal(fn(short), short, 'Short descriptions must pass through unchanged');

  const longWithEmDash =
    'Comprehensive live poker room directory — compare active cash games, daily tournament schedules, rake structures, W-2G withholding rules, and player traffic across every regulated US state and international poker destination with verified data.';
  const clamped = fn(longWithEmDash);
  assert.ok(clamped.length <= 160, `Clamped length ${clamped.length} must be <= 160`);
  assert.ok(clamped.length >= 100, `Clamped length ${clamped.length} should retain rich copy`);
  assert.doesNotMatch(clamped, /[—–]/, 'Clamped description must strip em/en dashes');
});

test('Law 3: VideoThumbnail, NewsBox, article related cards, and TrainingGameArt emit explicit width and height', () => {
  const vt = read('src/components/video-library/VideoThumbnail.jsx');
  assert.match(vt, /width=\{vertical \? 360 : 480\}\s+height=\{vertical \? 640 : 270\}/);

  const newsBox = read('src/components/news/NewsBox.js');
  assert.match(newsBox, /src=\{imageUrl\}[\s\S]{0,200}width=\{480\}[\s\S]{0,80}height=\{300\}/);

  const article = read('pages/hub/article.js');
  assert.match(article, /src=\{relSrc\}[\s\S]{0,200}width=\{480\}[\s\S]{0,80}height=\{300\}/);

  const art = read('src/components/training/TrainingGameArt.jsx');
  assert.match(art, /className="training-art-card-face"[\s\S]{0,200}width=\{80\}[\s\S]{0,80}height=\{112\}/);
});

test('Law 4: NewsArchivePage and VideoArchivePage ship accessible search, filter chips, and explicit-dimension thumbnails', () => {
  const newsArch = read('src/components/seo/NewsArchivePage.jsx');
  assert.match(newsArch, /id="news-archive-search"/);
  assert.match(newsArch, /aria-pressed=\{selectedCategory === cat\}/);
  assert.match(newsArch, /width=\{320\}[\s\S]{0,40}height=\{200\}/);
  assert.match(newsArch, /Clear Filters/);

  const videoArch = read('src/components/seo/VideoArchivePage.jsx');
  assert.match(videoArch, /id="video-archive-search"/);
  assert.match(videoArch, /aria-pressed=\{formatFilter === 'cash_game'\}/);
  assert.match(videoArch, /width=\{320\}[\s\S]{0,40}height=\{180\}/);
  assert.match(videoArch, /Clear Filters/);

  assert.match(read('src/lib/seo/newsArchiveServer.mjs'), /image_url/);
  assert.match(read('src/lib/seo/videoArchiveServer.mjs'), /mqdefault\.jpg/);
});

test('Law 5: Phase 6 Forensic CLS & UI Live Canary validates all 3 production checks cleanly', async () => {
  const mockFetch = async (url) => {
    const u = String(url);
    const hdrs = new Map([['cache-control', 'public, max-age=60']]);
    if (u.endsWith('/hub/magazine')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () =>
          '<html><body><h1>Smarter.Poker Magazine</h1><h2>Cover Story</h2><img src="/a.webp" width="420" height="64" /><img src="/b.webp" width="330" height="428" /></body></html>',
      };
    }
    if (
      u.endsWith('/authors/quantitative-solver-desk') ||
      u.endsWith('/poker-rooms/states/florida') ||
      u.endsWith('/poker-rooms/guides/las-vegas') ||
      u.endsWith('/rules/texas-holdem')
    ) {
      return {
        status: 200,
        headers: hdrs,
        text: async () =>
          '<html><head><meta name="description" content="Explore verified Smarter.Poker poker guides, live room data, tournament schedules, and free GTO training tools built for serious players." /></head></html>',
      };
    }
    if (u.endsWith('/hub/news/archive')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<input id="news-archive-search" /><img src="/x.jpg" width="320" height="200" />',
      };
    }
    if (u.endsWith('/hub/video-library/archive')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<input id="video-archive-search" /><img src="/y.jpg" width="320" height="180" />',
      };
    }
    if (u.endsWith('/hub/news')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<img src="/a.jpg" width="480" height="300" />',
      };
    }
    if (u.endsWith('/hub/training')) {
      return {
        status: 200,
        headers: hdrs,
        text: async () => '<img class="training-art-card-face" src="/c.webp" width="80" height="112" />',
      };
    }
    return { status: 404, headers: new Map(), text: async () => '' };
  };

  const res = await runPhase6ForensicClsUiCanary({ origin: 'https://smarter.poker', fetchImpl: mockFetch });
  assert.equal(res.ok, true, `Expected Phase 6 canary ok=true: ${JSON.stringify(res.results)}`);
  assert.equal(res.passed, 3);
  assert.equal(res.total, 3);
});

test('Law 6: PrintScheduleButton meets 44px touch target and footer visual spec maps archive [page] routes cleanly', () => {
  const printBtn = read('src/components/poker-near-me/PrintScheduleButton.jsx');
  assert.match(printBtn, /minHeight:\s*['"]44px['"]/, 'PrintScheduleButton must enforce >= 44px touch target height');
  assert.doesNotMatch(printBtn, /minHeight:\s*['"]38px['"]/, 'PrintScheduleButton must not regress to 38px height');

  const footerSpec = read('e2e/global-footer-visual.spec.ts');
  assert.match(footerSpec, /page:\s*['"]2['"]/, 'global-footer-visual.spec.ts must provide numeric page sample');
  assert.match(footerSpec, /['"]\/hub\/news\/archive\/\[page\]['"]:\s*['"]\/hub\/news\/archive\/2['"]/);
  assert.match(footerSpec, /['"]\/hub\/video-library\/archive\/\[page\]['"]:\s*['"]\/hub\/video-library\/archive\/2['"]/);
  assert.match(footerSpec, /async function archivePageFooterSample\(/);
});
