import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 29: SmarterScheduleAlertBar supports tool and learn variants with zero em/en dashes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterScheduleAlertBar.jsx'), 'utf8');
  assert.match(src, /tool:\s*\{/);
  assert.match(src, /learn:\s*\{/);
  assert.doesNotMatch(src, /[\u2014\u2013]/);
});

test('Phase 29: top Bing calculators (/tools/outs-calculator, /tools/variance-calculator, /tools/pot-odds-calculator) wire above-the-fold SmarterScheduleAlertBar and 1-click embed boxes', () => {
  const outs = fs.readFileSync(path.join(ROOT, 'pages/tools/outs-calculator.js'), 'utf8');
  const variance = fs.readFileSync(path.join(ROOT, 'pages/tools/variance-calculator.js'), 'utf8');
  const potOdds = fs.readFileSync(path.join(ROOT, 'pages/tools/pot-odds-calculator.js'), 'utf8');
  assert.match(outs, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
  assert.match(outs, /<SmarterScheduleEmbedBox[\s\S]*outs-calculator\?embed=1/);
  assert.match(variance, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
  assert.match(variance, /<SmarterScheduleEmbedBox[\s\S]*variance-calculator\?embed=1/);
  assert.match(potOdds, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
});

test('Phase 29: ChatGPT #1 converting hub (/learn) wires above-the-fold SmarterScheduleAlertBar and 1-click Poker Academy Quiz embed box', () => {
  const learn = fs.readFileSync(path.join(ROOT, 'pages/learn/index.js'), 'utf8');
  assert.match(learn, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
  assert.match(learn, /<SmarterScheduleEmbedBox[\s\S]*\/embed\/poker-academy-spot/);
});
