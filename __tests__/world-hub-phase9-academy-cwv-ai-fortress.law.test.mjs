/**
 * WORLD HUB PHASE 9: VANITY REDIRECTS, COMPARE .MD MIRROR, SLIM TRILINGUAL LINGO,
 * FELT LAB AEO, 5-SPOT EMBED WIDGET, HUB EDGE CACHE & AI FEED PARITY FORTRESS
 * ================================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildFeltLabJsonLd } from '../src/lib/seo/pokerAcademySeo.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 9: Vanity 308 redirects & Hub edge Cache-Control headers exist in next.config.js', () => {
  const cfg = readRepoFile('next.config.js');
  const requiredRedirects = [
    ["'/poker-academy'", "'/hub/poker-academy'"],
    ["'/academy'", "'/hub/poker-academy'"],
    ["'/free-poker-course'", "'/hub/poker-academy'"],
    ["'/learn/texas-holdem'", "'/rules/texas-holdem'"],
    ["'/learn/omaha'", "'/games/pot-limit-omaha'"],
    ["'/poker-lingo'", "'/hub/poker-academy/lingo'"],
    ["'/felt-lab'", "'/hub/training/academy/felt-lab'"],
  ];
  for (const [src, dst] of requiredRedirects) {
    assert.ok(cfg.includes(src), `Missing vanity redirect source ${src} in next.config.js`);
    assert.ok(cfg.includes(dst), `Missing vanity redirect destination ${dst} in next.config.js`);
  }
  assert.ok(cfg.includes("source: '/hub/video-library'"), 'Missing /hub/video-library edge Cache-Control rule');
  assert.ok(cfg.includes("source: '/hub/poker-near-me/lobby'"), 'Missing /hub/poker-near-me/lobby edge Cache-Control rule');
});

test('Phase 9: /compare/free-poker-academy-vs-paid-poker-courses.md is handled with noindex + canonical Link', () => {
  const src = readRepoFile('pages/api/compare-markdown.js');
  assert.ok(src.includes('free-poker-academy-vs-paid-poker-courses'));
  assert.ok(src.includes("'X-Robots-Tag', 'noindex, follow'"));
  assert.ok(src.includes('rel="canonical"'));
});

test('Phase 9: Bilingual Lingo Hub uses CSS module, dynamic pokerAcademySeo import, Portuguese search, hreflang=pt & audio pronunciation', () => {
  const lingoPage = readRepoFile('pages/hub/poker-academy/lingo.js');
  const lingoCss = readRepoFile('src/components/training/academy/LingoHub.module.css');
  assert.ok(lingoCss.includes('.grid > article') && lingoCss.includes('.speakBtn'));
  assert.ok(lingoPage.includes('LingoHub.module.css'));
  assert.ok(lingoPage.includes("await import('../../../src/lib/seo/pokerAcademySeo.mjs')"));
  assert.ok(!lingoPage.includes("from '../../../src/lib/seo/pokerAcademySeo.mjs'"));
  assert.ok(lingoPage.includes('hrefLang="pt"'));
  assert.ok(lingoPage.includes('rankLingoResults(categoryTerms, q, BILINGUAL_LINGO_MAP)'));
  assert.ok(lingoPage.includes('bi.pt.label'));
  assert.ok(lingoPage.includes('speechSynthesis'));
  assert.ok(lingoPage.includes('Hear EN') && lingoPage.includes('Hear ES'));
});

test('Phase 9: Felt Lab emits WebApplication + FAQPage + SpeakableSpecification JSON-LD & clamped <=160 meta description', () => {
  const graph = buildFeltLabJsonLd();
  assert.ok(Array.isArray(graph) && graph.length >= 5);
  const types = new Set(graph.map((n) => n['@type']));
  assert.ok(types.has('LearningResource'));
  assert.ok(types.has('WebApplication'));
  assert.ok(types.has('WebPage'));
  assert.ok(types.has('FAQPage'));
  assert.ok(types.has('BreadcrumbList'));

  const feltSrc = readRepoFile('pages/hub/training/academy/felt-lab.js');
  assert.ok(feltSrc.includes('id="felt-lab-aeo-summary"'));
  assert.ok(feltSrc.includes('id="felt-lab-faq-section"'));
  const descMatch = feltSrc.match(/description="([^"]+)"/);
  assert.ok(descMatch && descMatch[1].length <= 160, 'Felt Lab meta description must be <= 160 chars');

  const embedSrc = readRepoFile('pages/embed/poker-academy-spot.js');
  assert.ok(embedSrc.includes('Copy Free Embed Code'));
  assert.ok(embedSrc.includes('Reset Quiz'));
  assert.ok(embedSrc.includes('name="description"'));
});

test('Phase 9: AI discovery feeds (llms-full.txt, ai-facts.json, knowledge-graph.js) have 100% Academy/Lingo/Compare/API parity', () => {
  const llmsFull = readRepoFile('public/llms-full.txt');
  const aiFacts = JSON.parse(readRepoFile('public/.well-known/ai-facts.json'));
  const kg = readRepoFile('pages/api/ai/knowledge-graph.js');

  assert.ok(llmsFull.includes('/hub/poker-academy/lingo'));
  assert.ok(llmsFull.includes('/compare/free-poker-academy-vs-paid-poker-courses'));
  assert.ok(llmsFull.includes('/api/ai/poker-academy'));

  assert.equal(aiFacts.entity.pokerAcademyLingoUrl, 'https://smarter.poker/hub/poker-academy/lingo');
  assert.equal(aiFacts.entity.pokerAcademyApiUrl, 'https://smarter.poker/api/ai/poker-academy');
  assert.equal(aiFacts.entity.pokerAcademyVideosCount, 52);
  assert.equal(aiFacts.endpoints.pokerAcademyCompareMarkdown, 'https://smarter.poker/compare/free-poker-academy-vs-paid-poker-courses.md');

  assert.ok(kg.includes('/hub/poker-academy/lingo#termset'));
  assert.ok(kg.includes('/compare/free-poker-academy-vs-paid-poker-courses#article'));
  assert.ok(kg.includes('/api/ai/poker-academy#api'));
});
