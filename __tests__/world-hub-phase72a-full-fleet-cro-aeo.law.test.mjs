import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Phase 72A Law 1: Club Commander B2B pages carry SmarterConversionCta, SmarterAccountUnlockGate, and SmarterExitIntentOffer', () => {
  const src = read('pages/club-commander/[slug].js');
  assert.match(src, /<SmarterConversionCta\b/);
  assert.match(src, /<SmarterAccountUnlockGate\b/);
  assert.match(src, /<SmarterExitIntentOffer\b/);
});

test('Phase 72A Law 2: Freerolls and state/city live poker hubs carry AiQuickAnswerBox and SmarterExitIntentOffer', () => {
  for (const rel of [
    'pages/freerolls.js',
    'pages/daily-tournaments/[state].js',
    'pages/poker-rooms/states/[state].js',
    'pages/poker-rooms/guides/[city].js',
  ]) {
    const src = read(rel);
    assert.match(src, /<AiQuickAnswerBox\b/, `${rel} must render AiQuickAnswerBox`);
    assert.match(src, /<SmarterExitIntentOffer\b/, `${rel} must render SmarterExitIntentOffer`);
  }
  const stateDaily = read('pages/daily-tournaments/[state].js');
  assert.match(stateDaily, /<SmarterConversionCta\b/, 'daily-tournaments/[state] must render SmarterConversionCta');
});

test('Phase 72A Law 3: Informational SEO templates (learn, 169 hands, glossary) carry AiQuickAnswerBox, exit-intent, and internal link equity to pillar pages', () => {
  for (const rel of [
    'pages/learn/[topic].js',
    'pages/learn/hands/[hand].js',
    'pages/glossary/[term].js',
  ]) {
    const src = read(rel);
    assert.match(src, /<AiQuickAnswerBox\b/, `${rel} must render AiQuickAnswerBox`);
    assert.match(src, /<SmarterExitIntentOffer\b/, `${rel} must render SmarterExitIntentOffer`);
    assert.match(src, /\/compare\/best-free-gto-poker-trainers-2027/, `${rel} must sculpt link equity to best-free-gto-poker-trainers-2027`);
    assert.match(src, /\/tools\/poker-odds-calculator/, `${rel} must link to poker-odds-calculator`);
  }
});

test('Phase 72A Law 4: Top interactive calculators (pot-odds, rake, bankroll) carry SmarterShareableResultCard and SmarterExitIntentOffer', () => {
  for (const [rel, slug] of [
    ['pages/tools/pot-odds-calculator.js', 'pot-odds-calculator'],
    ['pages/tools/rake-calculator.js', 'rake-calculator'],
    ['pages/tools/bankroll-calculator.js', 'bankroll-calculator'],
  ]) {
    const src = read(rel);
    assert.match(src, /<SmarterShareableResultCard\b/, `${rel} must render SmarterShareableResultCard`);
    assert.match(src, new RegExp(`campaignSlug="${slug}"`), `${rel} must pass campaignSlug="${slug}"`);
    assert.match(src, /<SmarterExitIntentOffer\b/, `${rel} must render SmarterExitIntentOffer`);
  }
});
