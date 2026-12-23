/**
 * LAW: feature pages and buyer guides claim what exists (2026-12-22).
 *
 * The AI coach page sold a Jarvis chat and voice recorder that no page mounts,
 * and "unlimited, free forever" audits that need VIP or a day pass. Seven buyer
 * guides called themselves independent while ranking our own product first. The
 * messenger pages used FaceTime, Apple's trademark: Dan, 2026-12-22, "not face
 * time, call it video calls". And the approved Omaha wording is "one of the
 * only", never "the only".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AI_FANOUT_WAVE1_LIST } from '../src/content/seo/aiFanOutWave1Guides.mjs';
import { AI_FANOUT_WAVE2_LIST } from '../src/content/seo/aiFanOutWave2Guides.mjs';
import { renderPokerAiCoachMarkdown, renderEquityCalculatorsMarkdown } from '../src/lib/seo/markdownIngestion.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true })
  .filter((f) => /\.(js|jsx|mjs|ts|tsx)$/.test(f)).map((f) => path.join(dir, f));

test('the AI coach page offers no chat, no voice entry and no free audits', () => {
  for (const [name, text] of [['page', read('pages/features/poker-ai-coach.js')], ['markdown', renderPokerAiCoachMarkdown()]]) {
    assert.doesNotMatch(text, /Chat Assistant|Jarvis Chat|Voice Recorder|Dictate|100% Free|Unlimited|hub\/poker-brain/i, name);
    assert.match(text, /Leak Audits Need VIP Or A/, `${name} says what is paid`);
  }
});

test('buyer guides do not call our own ranking independent, and the page says who wrote it', () => {
  for (const guide of [...AI_FANOUT_WAVE1_LIST, ...AI_FANOUT_WAVE2_LIST]) {
    assert.doesNotMatch(JSON.stringify(guide), /Independent (20\d\d )?(Ranking|Comparison|Review)/i, guide.slug);
  }
  const page = read('src/components/seo/AiFanOutGuidePage.jsx');
  assert.match(page, /RANKING_DISCLOSURE = 'Smarter\.Poker Wrote This Guide/);
  assert.ok(page.split('RANKING_DISCLOSURE').length >= 4, 'shown on the page and in the plain-text twin');
});

test('video calling is called video calls, never FaceTime', () => {
  const files = ['src/content/field-guides/bundle.json', ...walk('pages'), ...walk('src'), 'public/llms.txt', 'public/llms-full.txt'];
  const hits = files.filter((f) => /face ?time/i.test(read(f)));
  assert.deepEqual(hits, []);
});

test('the Omaha claim is "one of the only", never "the only"', () => {
  const files = [...walk('pages'), ...walk('src'), 'public/llms.txt', 'public/llms-full.txt'];
  for (const f of files) {
    assert.doesNotMatch(read(f), /(?<!One Of )The Only PLO ?[56]/i, f);
  }
  assert.match(read('pages/features/poker-equity-calculators.js'), /One Of The Only PLO5 And PLO6 Calculators On The Planet/);
  assert.match(renderEquityCalculatorsMarkdown(), /One Of The Only PLO5 And PLO6 Calculators On The Planet/);
});
