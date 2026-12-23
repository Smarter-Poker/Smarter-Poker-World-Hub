import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 33: poker room state/city guides and series guides wire above-the-fold SmarterScheduleAlertBar', () => {
  const st = fs.readFileSync(path.join(ROOT, 'pages/poker-rooms/states/[state].js'), 'utf8');
  const city = fs.readFileSync(path.join(ROOT, 'pages/poker-rooms/guides/[city].js'), 'utf8');
  const seriesGuide = fs.readFileSync(path.join(ROOT, 'pages/poker-series/guides/[slug].js'), 'utf8');
  assert.match(st, /<SmarterScheduleAlertBar[\s\S]*variant="map"/);
  assert.match(city, /<SmarterScheduleAlertBar[\s\S]*variant="map"/);
  assert.match(seriesGuide, /<SmarterScheduleAlertBar[\s\S]*variant="series"/);
});

test('Phase 33: game variant guides and /learn/best-poker-players-of-all-time wire above-the-fold SmarterScheduleAlertBar', () => {
  const variant = fs.readFileSync(path.join(ROOT, 'pages/games/[variant].js'), 'utf8');
  const best = fs.readFileSync(path.join(ROOT, 'pages/learn/best-poker-players-of-all-time.js'), 'utf8');
  assert.match(variant, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
  assert.match(best, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
});
