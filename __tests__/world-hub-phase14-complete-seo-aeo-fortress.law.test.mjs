import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(process.cwd());
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('Phase 14 Best Poker Players Of All Time guide exists, is in sitemap & llms, and emits ItemList + FAQPage', () => {
  const page = read('pages/learn/best-poker-players-of-all-time.js');
  const sitemap = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');

  assert.ok(page.includes("'@type': 'ItemList'"), 'Best Poker Players page must emit ItemList JSON-LD');
  assert.ok(page.includes("'@type': 'FAQPage'"), 'Best Poker Players page must emit FAQPage JSON-LD');
  assert.ok(read('src/content/learn/playerGuides.mjs').includes("slug: 'phil-ivey'") && page.includes('/hub/video-library/players/${player.slug}'), 'must deep-link to pro player video archives');
  assert.ok(sitemap.includes("path: '/learn/best-poker-players-of-all-time'"), 'sitemap.xml.js must list /learn/best-poker-players-of-all-time');
  assert.ok(llms.includes('https://smarter.poker/learn/best-poker-players-of-all-time'), 'llms.txt must link Best Poker Players guide');
  assert.ok(llmsFull.includes('https://smarter.poker/learn/best-poker-players-of-all-time'), 'llms-full.txt must link Best Poker Players guide');
});

test('Phase 14 Academy public lessons support .md Markdown mirrors and player profiles carry dynamic OG cards', () => {
  const mdApi = read('pages/api/hub-tool-markdown.js');
  const nextCfg = read('next.config.js');
  const playerPage = read('pages/hub/video-library/players/[playerId].js');
  const watchPage = read('pages/hub/video-library/watch/[videoId]/[[...slug]].js');

  assert.ok(mdApi.includes('PUBLIC_LESSONS_PATH') && mdApi.includes('isPublicLessonTopic'), 'hub-tool-markdown.js must render public Academy lessons');
  assert.ok(nextCfg.includes("source: '/hub/poker-academy/lessons.md'"), 'next.config.js must rewrite /hub/poker-academy/lessons.md');
  assert.ok(nextCfg.includes("source: '/hub/poker-academy/lessons/:topic.md'"), 'next.config.js must rewrite /hub/poker-academy/lessons/:topic.md');
  assert.ok(playerPage.includes('/api/og/tool-card'), 'player profile page must emit dynamic OG card');
  assert.ok(watchPage.includes('/learn/best-poker-players-of-all-time'), 'watch page must pass internal link equity to Best Poker Players guide');
});

test('Phase 14 firstTouch attribution classifies Grok, Meta AI, and You.com as ai_referral', async () => {
  const { parseFirstTouch } = await import('../src/lib/acquisition/firstTouch.mjs');
  for (const [ref, expectedSource] of [
    ['https://grok.com/chat/123', 'grok'],
    ['https://x.ai/', 'grok'],
    ['https://meta.ai/', 'meta_ai'],
    ['https://you.com/search?q=poker', 'you'],
  ]) {
    const rec = parseFirstTouch('', '/hub/poker-academy', Date.now(), ref);
    assert.equal(rec?.utm_source, expectedSource, `${ref} must classify as ${expectedSource}`);
    assert.equal(rec?.utm_medium, 'ai_referral', `${ref} must classify as ai_referral`);
  }
});

test('Phase 14 enriches thin meta descriptions on glossary, roadmaps, and final-table-sim and keeps public firstTouch mirror in sync', () => {
  assert.ok(read('pages/glossary/[term].js').includes('base.length >= 110'), 'glossary metaDescription must enrich short definitions');
  assert.ok(read('pages/learn/roadmaps/[track].js').includes('base.length >= 115'), 'roadmap metaDescription must enrich short summaries');
  assert.ok(read('pages/hub/training/final-table-sim.js').includes('Pay-Jump Decisions'), 'final-table-sim must carry CTR-optimized meta description');
  assert.equal(read('public/start/lib/firstTouch.mjs'), read('src/lib/acquisition/firstTouch.mjs'), 'public/start/lib/firstTouch.mjs must match src/lib/acquisition/firstTouch.mjs');
});
