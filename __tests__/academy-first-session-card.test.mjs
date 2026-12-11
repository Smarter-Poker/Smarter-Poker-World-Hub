/**
 * THE PRINTABLE FIRST SESSION CARD (2026-12-09)
 *
 * /hub/training/academy/first-session-card prints the session plan, the lesson
 * 5-4-1 hand checklist and the pot-odds quick numbers on one page. The numbers
 * must come from pokerMath (and match an independent recomputation), the
 * checklist must be the lesson's own, and the graduation lesson must link it.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PHASE_5_LESSONS } from '../src/content/academy/phases/phase5.js';
import { lessonIdForTopic } from '../src/content/academy/lessonRegistry.mjs';
import { practiceToolsForLesson } from '../src/components/training/academy/lessonPracticeTools.mjs';
import { pct, requiredEquity } from '../src/lib/learn/pokerMath.js';
import {
  FIRST_SESSION_CARD_PATH,
  POT_ODDS_BET_SIZES,
  buildFirstSessionCard,
} from '../src/lib/academy/firstSessionCard.mjs';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const PAGE = 'pages/hub/training/academy/first-session-card.js';

test('the pot-odds quick numbers are computed by pokerMath and are exactly right', () => {
  const card = buildFirstSessionCard();
  const byLabel = Object.fromEntries(card.potOdds.map((row) => [row.label, row.need]));
  // Independent: a bet of b into a pot of p asks you to put in b to win p + 2b.
  const independent = (b, p) => `${Math.round((b / (p + 2 * b)) * 1000) / 10}%`;
  assert.equal(byLabel['Half Pot'], '25%');
  assert.equal(byLabel['Two-Thirds Pot'], '28.6%');
  assert.equal(byLabel.Pot, '33.3%');
  assert.equal(byLabel['One-Third Pot'], '20%');
  for (const { label, bet, pot } of POT_ODDS_BET_SIZES) {
    assert.equal(byLabel[label], pct(requiredEquity(bet, pot)), `${label} comes from pokerMath`);
    assert.equal(byLabel[label], independent(bet, pot), `${label} matches the arithmetic`);
  }
  const src = read('src/lib/academy/firstSessionCard.mjs');
  assert.match(src, /import \{ pct, requiredEquity \} from '\.\.\/learn\/pokerMath\.js'/);
  assert.doesNotMatch(src, /\d+(?:\.\d+)?%/, 'no percentage is typed into the card builder');
  assert.doesNotMatch(read(PAGE).replace(/width: '100%'/g, ''), /\d+(?:\.\d+)?%/, 'no percentage is typed into the page');
});

test('the checklist is lesson 5-4-1, section by section, and the plan covers the five decisions', () => {
  const card = buildFirstSessionCard();
  const lesson = PHASE_5_LESSONS[lessonIdForTopic('hand-checklist')];
  const expected = lesson.sections.filter((s) => s.bullets?.length).map((s) => ({ heading: s.heading, items: s.bullets }));
  assert.deepEqual(card.checklist, expected);
  assert.ok(card.checklist.flatMap((g) => g.items).length >= 8);
  assert.deepEqual(card.plan.map((f) => f.id), ['budget', 'stakes', 'stop-time', 'stop-loss', 'focus']);
  assert.match(card.plan[0].label, /Afford To Lose/);
});

test('the page builds its content on the server, prints black on white and has a Print button', () => {
  const page = read(PAGE);
  assert.equal(FIRST_SESSION_CARD_PATH, '/hub/training/academy/first-session-card');
  assert.match(page, /export async function getStaticProps\(\)[\s\S]*buildFirstSessionCard\(\)/);
  assert.match(page, /canonical="\/hub\/training\/academy\/first-session-card"/);
  assert.match(page, /<SEOHead\b/);
  assert.match(page, /<HubPageShell\b/);
  assert.match(page, /window\.print\(\)/);
  assert.match(page, /Print This Card/);
  assert.match(page, /@page \{ size: auto; margin: 12mm; \}/);
  assert.match(page, /@media print \{/);
  assert.match(page, /background: #ffffff !important; color: #000000 !important/);
  assert.match(page, /\[data-first-session-screen-only\][^']*display: none !important/);
});

test('the graduation lesson and the course 5.4 resources link the card', () => {
  const canvas = (read('src/components/training/academy/LessonCanvas.jsx') + '\n' + read('src/components/training/academy/LessonReaderTools.jsx'));
  assert.match(canvas, /practiceTools\.has\('first-session-card'\) && \(\s*<Link[^>]*href="\/hub\/training\/academy\/first-session-card"/);
  // The link follows the graduation lesson's topic (lessonPracticeTools.mjs).
  assert.equal(practiceToolsForLesson(lessonIdForTopic('first-real-session')).has('first-session-card'), true);
  const coursePage = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.match(coursePage, /courseId === 'course-5-4' && <Link href="\/hub\/training\/academy\/first-session-card">Print Your First Session Card<\/Link>/);
});
