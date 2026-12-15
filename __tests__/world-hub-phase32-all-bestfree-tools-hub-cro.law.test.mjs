import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const COMMERCIAL_HUBS = [
  'pages/compare/best-free-poker-icm-calculators.js',
  'pages/compare/best-free-poker-odds-calculators.js',
  'pages/compare/best-free-pko-bounty-calculators.js',
  'pages/compare/best-free-plo-trainers-and-calculators.js',
  'pages/compare/best-free-poker-preflop-charts-and-range-trainers.js',
  'pages/compare/best-free-online-poker-clubs-with-friends.js',
  'pages/compare/best-live-poker-room-finders.js',
  'pages/compare/free-poker-academy-vs-paid-poker-courses.js',
];

test('Phase 32: all 8 remaining commercial best-free comparison hubs wire above-the-fold SmarterScheduleAlertBar', () => {
  for (const rel of COMMERCIAL_HUBS) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar[\s\S]*variant="compare"/, `${rel} must render SmarterScheduleAlertBar`);
  }
});

test('Phase 32: master /tools directory hub wires above-the-fold SmarterScheduleAlertBar', () => {
  const tools = fs.readFileSync(path.join(ROOT, 'pages/tools/index.js'), 'utf8');
  assert.match(tools, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
});
