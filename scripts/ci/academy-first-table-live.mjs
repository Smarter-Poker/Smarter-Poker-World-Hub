import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { FIRST_TABLE_HOME, FIRST_TABLE_SKILLS, firstTableFreePlayHref, firstTableLessonHref } from '../../src/lib/academy/firstTablePath.mjs';
import { academyCourseOrder } from '../../src/lib/academy/courseOrder.mjs';

export async function auditFirstTablePath({ page, baseURL, report, auditUserId, saveEvidence }) {
  report.firstTable = { steps: [] };
  const path = page.getByRole('region', { name: 'Five Skills For Your First Table' });
  const writeRequests = [];
  const onRequest = request => {
    if (request.method() === 'POST' && request.url() === baseURL + '/api/training/academy/lesson-complete') {
      writeRequests.push(request.postDataJSON().lessonId);
    }
  };
  page.on('request', onRequest);
  async function openMilestone() {
    await page.goto('about:blank');
    const [progress] = await Promise.all([
      page.waitForResponse(response => response.url() === baseURL + '/api/training/academy/progress'),
      page.goto(baseURL + FIRST_TABLE_HOME, { waitUntil: 'domcontentloaded' }),
    ]);
    assert.equal(progress.status(), 200);
    const snapshot = await progress.json();
    assert.equal(snapshot.userId, auditUserId);
    await expect(path.locator('details')).toHaveAttribute('open', '');
    return snapshot;
  }

  try {
    const before = await openMilestone();
    const official = academyCourseOrder(before.completedLessonIds, before.bestScoresByTarget);
    for (const skill of FIRST_TABLE_SKILLS) {
      assert.ok(before.completedLessonIds.includes(skill.id), 'Run the ordered course first to review ' + skill.id);
      await path.getByRole('link', { name: new RegExp(skill.label, 'i') }).tap();
      const reader = page.locator('article[data-academy-reader]');
      await expect(reader.locator('[data-reader-screen="teaching"]')).toBeVisible();
      const turns = reader.getByRole('navigation', { name: 'Lesson pages' });
      await expect(turns.getByRole('button')).toHaveText(['Previous', 'Next']);
      // Returning directly to an earned check also exercises the review path
      // without adding another lesson receipt or changing the account frontier.
      await page.goto(baseURL + firstTableLessonHref(skill.id) + '&step=last');
      await expect(reader.locator('[data-reader-screen="check"]')).toBeVisible();
      await turns.getByRole('button', { name: 'Next' }).tap();
      await expect(page).toHaveURL(baseURL + official.nextAfter(skill.id).href);
      assert.deepEqual(writeRequests, []);
      report.firstTable.steps.push({ id: skill.id, alreadySaved: true, verifiedReview: true, next: official.nextAfter(skill.id).id });
      await saveEvidence();
      await openMilestone();
    }
    const freePlay = path.getByRole('link', { name: 'Play A Free Practice Hand' });
    await expect(freePlay).toHaveAttribute('href', firstTableFreePlayHref());
    await freePlay.tap();
    await expect(page.getByText('Free Practice', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: /Back to My Lesson/i }).tap();
    await expect(page).toHaveURL(baseURL + firstTableLessonHref(FIRST_TABLE_SKILLS.at(-1).id));
    await expect(page.locator('article[data-academy-reader] h1')).toBeVisible();
    const after = await openMilestone();
    assert.deepEqual([...after.completedLessonIds].sort(), [...before.completedLessonIds].sort());
    assert.deepEqual(after.bestScoresByTarget, before.bestScoresByTarget);
    assert.deepEqual(writeRequests, []);
    await expect(path.getByText(/5 of 5 lessons saved/i)).toBeVisible();
    report.firstTable.returnedToLessonAndMilestone = true;
  } finally {
    page.off('request', onRequest);
  }
}
