import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 31: rules, glossary, and strategy lesson templates wire above-the-fold SmarterScheduleAlertBar', () => {
  const rules = fs.readFileSync(path.join(ROOT, 'pages/rules/[slug].js'), 'utf8');
  const glossary = fs.readFileSync(path.join(ROOT, 'pages/glossary/[term].js'), 'utf8');
  const learnTopic = fs.readFileSync(path.join(ROOT, 'pages/learn/[topic].js'), 'utf8');
  assert.match(rules, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
  assert.match(glossary, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
  assert.match(learnTopic, /<SmarterScheduleAlertBar[\s\S]*variant="learn"/);
});

test('Phase 31: flagship commercial best-free hubs wire above-the-fold SmarterScheduleAlertBar', () => {
  const courses = fs.readFileSync(path.join(ROOT, 'pages/compare/best-free-poker-courses.js'), 'utf8');
  const gto = fs.readFileSync(path.join(ROOT, 'pages/compare/best-free-gto-wizard-alternatives.js'), 'utf8');
  assert.match(courses, /<SmarterScheduleAlertBar[\s\S]*variant="compare"/);
  assert.match(gto, /<SmarterScheduleAlertBar[\s\S]*variant="compare"/);
});
