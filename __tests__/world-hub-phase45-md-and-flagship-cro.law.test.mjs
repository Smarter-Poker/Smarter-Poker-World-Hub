import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 45 AI Markdown Law 1: /daily-spot supports ?format=md, next.config.js rewrites /daily-spot.md, and public/llms.txt links it', () => {
  const spotSrc = fs.readFileSync(path.join(ROOT, 'pages/daily-spot.js'), 'utf8');
  assert.match(spotSrc, /text\/markdown; charset=utf-8/);
  assert.match(spotSrc, /query\?\.format === 'md'/);

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  assert.match(cfgSrc, /source:\s*'\/daily-spot\.md'/);
  assert.match(cfgSrc, /destination:\s*'\/daily-spot\?format=md'/);

  const llmsSrc = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  assert.ok(llmsSrc.includes('https://smarter.poker/daily-spot.md'), 'public/llms.txt must link /daily-spot.md');
  const tourSummarySrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/TourPageSummary.js'), 'utf8');
  assert.match(tourSummarySrc, /<SmarterScheduleAlertBar\b/);
});

test('Phase 45 Flagship CRO Law 2: preflop-ranges, preflop-ranges/[position], hub/tours/[code], research, and press mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/tools/preflop-ranges.js',
    'pages/tools/preflop-ranges/[position].js',
    'pages/hub/tours/[code].js',
    'pages/research/index.js',
    'pages/press.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
  const rangesSrc = fs.readFileSync(path.join(ROOT, 'pages/tools/preflop-ranges.js'), 'utf8');
  assert.match(rangesSrc, /<SmarterScheduleEmbedBox\b/);

  const tourSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/tours/[code].js'), 'utf8');
  const tourAlertMounts = tourSrc.match(/<SmarterScheduleAlertBar\b/g) || [];
  assert.ok(
    tourAlertMounts.length >= 2,
    `Expected >= 2 SmarterScheduleAlertBar mounts in pages/hub/tours/[code].js (SSR + hydrated), found ${tourAlertMounts.length}`,
  );
  const tourSummarySrc = fs.readFileSync(path.join(ROOT, 'src/components/seo/TourPageSummary.js'), 'utf8');
  assert.match(tourSummarySrc, /<SmarterScheduleAlertBar\b/);
});
