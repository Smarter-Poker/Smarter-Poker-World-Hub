/**
 * THE COURSE QUIZ SHOWS ITS DIAMOND REWARD BEFORE THE LEARNER STARTS (2026-12-09)
 *
 * Beside every course quiz link on the course page (Course Outline and Course
 * Resources) the learner sees "+N Diamonds" until the quiz is passed, "Earned"
 * once the academy_course_complete:<courseId> milestone exists, and the amount
 * with "Sign In To Earn" while signed out. N always comes from
 * ACADEMY_BONUS_REWARDS, the same definition the server pays from.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ACADEMY_BONUS_REWARDS, ALL_COURSES } from '../src/content/academy/curriculum.js';
import { bonusRewardsForAssessment } from '../src/lib/academy/academyEngine.server.js';
import {
  courseQuizMilestoneKey,
  courseQuizRewardState,
} from '../src/components/training/academy/courseQuizReward.mjs';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const amount = `+${ACADEMY_BONUS_REWARDS.courseComplete.diamonds} Diamonds`;

test('the displayed milestone key is the key the server writes for a course quiz pass', () => {
  for (const course of ALL_COURSES) {
    const [reward] = bonusRewardsForAssessment('course_quiz', course.id, { passed: true, correctCount: 8, totalCount: 10 });
    assert.equal(courseQuizMilestoneKey(course.id), reward.milestoneKey, course.id);
    assert.equal(reward.diamonds, ACADEMY_BONUS_REWARDS.courseComplete.diamonds);
  }
});

test('signed out, not yet passed and passed each show the right reward', () => {
  assert.deepEqual(courseQuizRewardState({ courseId: 'course-3-1', signedIn: false }),
    { state: 'guest', diamonds: ACADEMY_BONUS_REWARDS.courseComplete.diamonds, label: amount, note: 'Sign In To Earn' });
  assert.equal(courseQuizRewardState({ courseId: 'course-3-1', signedIn: true, milestones: [] }).label, amount);
  assert.equal(courseQuizRewardState({ courseId: 'course-3-1', signedIn: true }).state, 'available');
  const milestones = [
    { milestone_key: 'academy_course_complete:course-3-2' },
    { milestone_key: 'phase-3-complete' },
  ];
  assert.equal(courseQuizRewardState({ courseId: 'course-3-1', signedIn: true, milestones }).state, 'available',
    'another course being passed does not mark this one earned');
  const earned = courseQuizRewardState({ courseId: 'course-3-2', signedIn: true, milestones });
  assert.equal(earned.state, 'earned');
  assert.equal(earned.label, 'Earned');
  assert.doesNotMatch(earned.label, /\+\d/);
});

test('the reward amount is never typed into the display code', () => {
  for (const rel of [
    'src/components/training/academy/courseQuizReward.mjs',
    'src/components/training/academy/AcademyCourseQuizReward.jsx',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\+\s*5\b|diamonds:\s*\d/, `${rel} must read the amount from ACADEMY_BONUS_REWARDS`);
  }
  assert.match(read('src/components/training/academy/courseQuizReward.mjs'), /ACADEMY_BONUS_REWARDS\.courseComplete\.diamonds/);
});

test('every course quiz link on the course page carries the reward', () => {
  const page = read('pages/hub/training/academy/[phaseId]/[courseId].js');
  const links = page.match(/<Link href=\{`\/hub\/training\/academy\/exam\/\$\{courseQuizId\}`\}[^>]*>[^<]*<\/Link>/g) || [];
  assert.equal(links.length, 2, 'Course Outline and Course Resources both link the course quiz');
  for (const link of links) {
    const after = page.slice(page.indexOf(link) + link.length, page.indexOf(link) + link.length + 300);
    assert.match(after, /<AcademyCourseQuizReward courseId=\{course\.id\} signedIn=\{Boolean\(authUser\?\.id\)\} milestones=\{progress\?\.milestones\} \/>/);
  }
  assert.match(page, /<aside aria-label=\{courseLang === 'es' \? 'Lecciones Del Curso' : 'Course lessons'\}[\s\S]*?data-course-outline-quiz[\s\S]*?<\/aside>/);
});
