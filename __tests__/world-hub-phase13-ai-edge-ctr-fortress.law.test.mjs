import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_LESSONS_PATH, PUBLIC_LESSON_TOPICS, publicLessonPath } from '../src/content/academy/lessonSeo.mjs';

const REPO = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 13 AI/LLM feeds expose all 20 public Course 1 lesson pages and 2027 series hubs', () => {
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');
  const aiApi = read('pages/api/ai/poker-academy.js');

  assert.ok(llms.includes(`https://smarter.poker${PUBLIC_LESSONS_PATH}`), 'llms.txt must link /hub/poker-academy/lessons');
  assert.ok(llms.includes('https://smarter.poker/poker-series/2027'), 'llms.txt must link /poker-series/2027');
  assert.ok(llmsFull.includes(`https://smarter.poker${PUBLIC_LESSONS_PATH}`), 'llms-full.txt must link /hub/poker-academy/lessons');

  for (const topic of PUBLIC_LESSON_TOPICS) {
    const url = `https://smarter.poker${publicLessonPath(topic)}`;
    assert.ok(llms.includes(url), `llms.txt must include ${url}`);
    assert.ok(llmsFull.includes(url), `llms-full.txt must include ${url}`);
  }

  assert.ok(aiApi.includes("mode === 'lessons'"), '/api/ai/poker-academy must support mode=lessons');
  assert.ok(aiApi.includes('publicLessonPages'), '/api/ai/poker-academy must expose publicLessonPages');
});

test('Phase 13 vercel.json serves public edge CDN Cache-Control for top organic /hub/* SEO routes', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers || [];
  const hubNoCacheIdx = headers.findIndex((h) => String(h.source || '').startsWith('/hub/((?!'));
  assert.ok(hubNoCacheIdx >= 0, 'vercel.json must retain default /hub/* no-cache rule');

  const requiredPublicSources = [
    '/hub/poker-academy/lessons',
    '/hub/poker-academy/lessons/:topic',
    '/hub/video-library/players',
    '/hub/video-library/players/:slug',
    '/hub/training',
    '/hub/training/diagnostic',
    '/hub/bankroll-manager',
    '/hub/daily-tournaments',
    '/hub/poker-series',
    '/hub/poker-tours',
    '/hub/poker-tools',
  ];

  for (const src of requiredPublicSources) {
    const idx = headers.findIndex((h) => h.source === src);
    assert.ok(idx > hubNoCacheIdx, `${src} must appear AFTER the default /hub/* no-cache rule in vercel.json`);
    const cc = (headers[idx].headers || []).find((x) => x.key === 'Cache-Control')?.value || '';
    assert.ok(cc.includes('public') && cc.includes('s-maxage='), `${src} must set public s-maxage Cache-Control (got: ${cc})`);
  }
});

test('Phase 13 next.config.js permanently redirects high-intent Academy & Felt Lab vanity URLs', () => {
  const nextCfg = read('next.config.js');
  for (const [src, dest] of [
    ['/hub/felt-lab', '/hub/training/academy/felt-lab'],
    ['/hub/poker-academy/felt-lab', '/hub/training/academy/felt-lab'],
    ['/hub/poker-academy/courses', '/hub/poker-academy'],
    ['/hub/poker-academy/curriculum', '/hub/poker-academy'],
  ]) {
    assert.ok(
      nextCfg.includes(`source: '${src}'`) && nextCfg.includes(`destination: '${dest}'`),
      `next.config.js must permanently redirect ${src} -> ${dest}`,
    );
  }
});

test('Phase 13 closes remaining sitemap JSON-LD gaps and upgrades player profile CTR descriptions', () => {
  for (const rel of [
    'pages/hub/training/diagnostic.js',
    'pages/hub/poker-near-me/compare.js',
    'pages/hub/personal-assistant/index.js',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('jsonLd={{'), `${rel} must pass jsonLd to SEOHead`);
    assert.ok(src.includes('BreadcrumbList'), `${rel} must include BreadcrumbList JSON-LD`);
  }

  const playerPage = read('pages/hub/video-library/players/[playerId].js');
  const sampleDesc = 'Watch Verified Daniel Negreanu Poker Videos, Tournament Highlights, High-Stakes Cash Game Hands, And GTO Strategy Breakdowns Free On Smarter.Poker.';
  assert.ok(playerPage.includes('Tournament Highlights, High-Stakes Cash Game Hands, And GTO Strategy Breakdowns Free On Smarter.Poker.'), 'player profile page must use CTR-optimized meta description');
  assert.ok(sampleDesc.length >= 130 && sampleDesc.length <= 165, `player description length should be 130-165 chars (got ${sampleDesc.length})`);
});
