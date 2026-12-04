import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { FIRST_TABLE_HOME, FIRST_TABLE_SKILLS, firstTableFreePlayHref, firstTableLessonHref, firstTableProgress } from '../../src/lib/academy/firstTablePath.mjs';
import { getLessonContent } from '../../src/content/academy/lessonsIndex.js';

import { learnIdeasAndStartPractice } from './academy-mobile-lessons.mjs';

export async function auditFirstTablePath({ page, baseURL, report, auditUserId, saveEvidence }) {
  report.firstTable = { steps: [] };
  for (const skill of FIRST_TABLE_SKILLS) {
    await page.goto('about:blank');
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url() === baseURL + '/api/training/academy/progress'),
      page.goto(baseURL + FIRST_TABLE_HOME, { waitUntil: 'domcontentloaded' }),
    ]);
    assert.equal(response.status(), 200);
    const previous = await response.json();
    assert.equal(previous.userId, auditUserId);
    const path = page.getByRole('region', { name: /Five skills for your first table/i });
    await path.locator('summary').filter({ hasText: /^Explore The Optional Five-Skill Path$/i }).tap();
    const completed = firstTableProgress(previous.completedLessonIds).saved.length;
    await expect(path).toContainText(new RegExp(completed + ' of 5 lessons saved', 'i'));
    await path.locator('a[href="' + firstTableLessonHref(skill.id) + '"]').first().tap();
    const lesson = getLessonContent(skill.id);
    const quiz = lesson.quickCheck;
    const reader = page.locator('article').filter({ has: page.getByRole('group', { name: 'Lesson steps' }) });
    await learnIdeasAndStartPractice(reader, lesson);
    await reader.getByRole('button', { name: 'Check My Understanding' }).tap();
    const save = page.getByRole('button', { name: /Save & (continue the five skills|start free play)/i });
    await expect(save).toBeDisabled();
    const answers = page.getByText('Try It Yourself', { exact: true }).locator('..').getByRole('button');
    await answers.nth((quiz.answerIndex + 1) % quiz.options.length).tap();
    await expect(save).toBeDisabled();
    await answers.nth(quiz.answerIndex).tap();
    const [receipt] = await Promise.all([
      page.waitForResponse(res => res.url() === baseURL + '/api/training/academy/lesson-complete' && res.request().postDataJSON()?.lessonId === skill.id),
      save.tap(),
    ]);
    assert.equal(receipt.status(), 200);
    const persisted = await receipt.json();
    assert.ok(persisted.success && persisted.userId === auditUserId && persisted.lessonId === skill.id && persisted.completedLessonIds.includes(skill.id));
    const { next } = firstTableProgress(persisted.completedLessonIds);
    await page.waitForURL(baseURL + (next ? firstTableLessonHref(next.id) : firstTableFreePlayHref(skill.id)));
    report.firstTable.steps.push({ id: skill.id, alreadySaved: previous.completedLessonIds.includes(skill.id), completionReceipt: true, next: next?.id ?? 'free play' });
    await saveEvidence();
  }
  await expect(page.getByText('Free Practice', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Back to My Lesson/i }).tap();
  await page.waitForURL(baseURL + firstTableLessonHref(FIRST_TABLE_SKILLS.at(-1).id));
  await page.getByRole('navigation', { name: /First table path/i }).getByRole('link').tap();
  const path = page.getByRole('region', { name: /Five skills for your first table/i });
  await path.locator('summary').filter({ hasText: /^Explore The Optional Five-Skill Path$/i }).tap();
  await expect(path.getByText(/5 of 5 lessons saved/i)).toBeVisible();
  report.firstTable.returnedToLessonAndMilestone = true;
}
