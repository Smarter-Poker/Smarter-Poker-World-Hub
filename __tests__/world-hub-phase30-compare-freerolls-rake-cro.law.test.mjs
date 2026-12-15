import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 30: SmarterScheduleAlertBar supports compare and freerolls variants with zero em/en dashes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterScheduleAlertBar.jsx'), 'utf8');
  assert.match(src, /compare:\s*\{/);
  assert.match(src, /freerolls:\s*\{/);
  assert.doesNotMatch(src, /[\u2014\u2013]/);
});

test('Phase 30: comparison pages (/compare/[slug], /compare/decision-matrix), /freerolls, and /tools/rake-calculator wire above-the-fold SmarterScheduleAlertBar', () => {
  const cmpSlug = fs.readFileSync(path.join(ROOT, 'pages/compare/[slug].js'), 'utf8');
  const matrix = fs.readFileSync(path.join(ROOT, 'pages/compare/decision-matrix.js'), 'utf8');
  const freerolls = fs.readFileSync(path.join(ROOT, 'pages/freerolls.js'), 'utf8');
  const rake = fs.readFileSync(path.join(ROOT, 'pages/tools/rake-calculator.js'), 'utf8');
  assert.match(cmpSlug, /<SmarterScheduleAlertBar[\s\S]*variant="compare"/);
  assert.match(matrix, /<SmarterScheduleAlertBar[\s\S]*variant="compare"/);
  assert.match(freerolls, /<SmarterScheduleAlertBar[\s\S]*variant="freerolls"/);
  assert.match(rake, /<SmarterScheduleAlertBar[\s\S]*variant="tool"/);
});
