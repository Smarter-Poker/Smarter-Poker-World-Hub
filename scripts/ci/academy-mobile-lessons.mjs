import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { ALL_COURSES, ALL_LESSONS } from '../../src/content/academy/curriculum.js';
import { getTransferExample } from '../../src/content/academy/transferExamples.js';
import { getLessonContent } from '../../src/content/academy/lessonsIndex.js';

const digest = text => createHash('sha256').update(text).digest('hex');
const insensitive = text => new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');

export function verifyLessonCoverage(records) {
  assert.equal(records.length, 100, '100 lesson records required');
  assert.deepEqual(records.map(record => record.id), ALL_LESSONS.map(lesson => lesson.id));
  const widgets = new Set();
  const exercised = new Set();
  for (const record of records) {
    assert.ok(record.stage === 'passed' && record.learn?.sections > 0 &&
      /^[0-9a-f]{64}$/.test(record.practice?.before) && /^[0-9a-f]{64}$/.test(record.practice?.after) &&
      record.practice.before !== record.practice.after &&
      record.practice?.control && record.check?.correct && record.check?.correction && record.check?.transfer &&
      record.mobileFit, `Incomplete touch evidence for ${record.id} (${record.stage})`);
    assert.ok(record.practice.widget);
    widgets.add(record.practice.widget);
    if (record.practice.modes) {
      assert.ok(record.practice.modes.length > 0 &&
        record.practice.modes.every(action => action.label && action.changed), 'Unresponsive control in ' + record.practice.widget);
      exercised.add(record.practice.widget);
    }
  }
  assert.deepEqual(exercised, widgets, 'Each distinct widget must have mode-level touch evidence');
}

async function mobileFits(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2),
    'Lesson overflows the mobile viewport');
}

async function exerciseWidgetModes(widget) {
  const actions = [];
  async function tapChoices(buttons) {
    const selected = [];
    const available = [];
    for (let i = 0; i < await buttons.count(); i++) {
      const button = buttons.nth(i);
      const active = await button.getAttribute('aria-pressed') === 'true' || await button.getAttribute('aria-selected') === 'true';
      (active ? selected : available).push(i);
    }
    // Revisit defaults after trying the alternatives so their return paths are also exercised.
    for (const i of [...available, ...selected]) {
      const button = buttons.nth(i);
      if (!(await button.count()) || !(await button.isEnabled())) continue;
      const label = (await button.innerText()).trim();
      const pressed = await button.getAttribute('aria-pressed') ?? await button.getAttribute('aria-selected');
      const before = await widget.innerText();
      await button.tap();
      if (pressed === 'false') {
        await expect.poll(async () => (await button.getAttribute('aria-pressed') ?? await button.getAttribute('aria-selected'))).toBe('true');
      }
      const after = await widget.innerText();
      actions.push({ label, changed: before !== after });
    }
  }
  if (/table-talk sentence translator/i.test(await widget.getAttribute('aria-label'))) {
    // Each sentence exposes a different set of highlighted poker terms.
    const sentences = widget.locator('div > button');
    const terms = widget.locator('p button');
    const sentenceCount = await sentences.count();
    for (let i = 0; i < sentenceCount; i++) {
      const sentence = sentences.nth(i);
      const before = await widget.innerText();
      await sentence.tap();
      actions.push({ label: await sentence.innerText(), changed: before !== await widget.innerText() });
      await tapChoices(terms);
    }
  } else {
    await tapChoices(widget.locator('button'));
  }
  for (const slider of await widget.getByRole('slider').all()) {
    const before = await slider.inputValue();
    const box = await slider.boundingBox();
    const min = Number(await slider.getAttribute('min'));
    const max = Number(await slider.getAttribute('max'));
    await slider.tap({ position: { x: Math.round(box.width * (Number(before) < (min + max) / 2 ? 0.85 : 0.15)), y: Math.floor(box.height / 2) } });
    await expect(slider).not.toHaveValue(before);
    actions.push({ label: 'Slider', before, after: await slider.inputValue(), changed: true });
  }
  assert.ok(actions.length && actions.every(action => action.changed), 'Every enabled widget mode must respond to touch');
  return actions;
}

// Keep all evidence tied to a real, visible lesson reader and the canonical authored lesson.
export async function exerciseLesson(page, meta, record, verifiedWidgets = new Set()) {
  const lesson = getLessonContent(meta.id);
  const reader = page.locator('article').filter({ has: page.getByRole('heading', { name: insensitive(lesson.headline), level: 2 }) });
  const steps = reader.getByRole('group', { name: 'Lesson steps' });
  record.stage = 'learn';
  record.learnAction = 'select reader';
  await steps.getByRole('button', { name: 'Learn', exact: true }).tap();
  const disclosure = reader.locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Read The Full Lesson$/i }) });
  record.learnAction = 'open full lesson';
  if (!(await disclosure.evaluate(node => node.open))) await disclosure.locator('summary').tap();
  await expect(disclosure).toHaveJSProperty('open', true);
  record.learnAction = 'read section headings';
  const headings = disclosure.getByRole('heading', { level: 3 });
  await expect(headings).toHaveCount(lesson.sections.length);
  await expect(headings.first()).toBeVisible();
  record.learnAction = 'read expanded text';
  assert.ok((await disclosure.innerText()).length > lesson.headline.length);
  record.learnAction = 'check reader width';
  await mobileFits(page);
  record.learn = { headline: lesson.headline, sections: lesson.sections.length };
  delete record.learnAction;

  record.stage = 'practice';
  await reader.getByRole('button', { name: 'Try the Practice' }).tap();
  await expect(steps.getByRole('button', { name: 'Practice', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const widget = reader.locator('[aria-label="Lesson activities" i] section[aria-label]').first();
  await expect(widget).toBeVisible();
  const inactive = widget.locator('button[aria-pressed="false"],button[aria-selected="false"]');
  const control = (await inactive.count() ? inactive : widget.getByRole('button')).first();
  const controlName = await control.innerText();
  const before = await widget.innerText();
  await control.tap();
  await expect.poll(() => widget.innerText()).not.toBe(before);
  await mobileFits(page);
  record.practice = { widget: await widget.getAttribute('aria-label'), control: controlName, before: digest(before), after: digest(await widget.innerText()) };

  if (!verifiedWidgets.has(record.practice.widget)) {
    record.practice.modes = await exerciseWidgetModes(widget);
    verifiedWidgets.add(record.practice.widget);
  }

  record.stage = 'check';
  await reader.getByRole('button', { name: 'Check My Understanding' }).tap();
  await expect(steps.getByRole('button', { name: 'Check', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const check = reader.getByText('Try It Yourself', { exact: true }).locator('..');
  const options = check.getByRole('button');
  await expect(options).toHaveCount(lesson.quickCheck.options.length);
  const correct = lesson.quickCheck.answerIndex;
  await options.nth((correct + 1) % lesson.quickCheck.options.length).tap();
  const feedback = check.getByRole('status');
  await expect(feedback).toContainText('Let’s look at the answer.');
  const transfer = reader.locator('details').filter({ has: page.locator('summary').filter({ hasText: /^Try Another Example$/i }) });
  await transfer.locator('summary').tap();
  const example = getTransferExample(meta.id);
  await transfer.getByRole('button').nth(example.answerIndex).tap();
  await expect(transfer.getByRole('status')).toContainText('That’s right.');
  await options.nth(correct).tap();
  await expect(feedback).toContainText('That’s right.');
  await expect(options.nth(correct)).toHaveAttribute('aria-pressed', 'true');
  await mobileFits(page);
  record.check = { correct: true, correction: true, transfer: true, choices: lesson.quickCheck.options.length };
  record.mobileFit = true;
  record.stage = 'passed';
}

// Chromium can deliver keepalive POSTs after a hard navigation without reporting
// their responses to Playwright. Keep the course document alive for its own receipts.
export async function collectCourseViewReceipts(lessons, receivedViews, timeoutMs = 120000) {
  const expected = lessons.filter(lesson => lesson.stage === 'passed').map(lesson => lesson.id);
  const missing = () => expected.filter(id => !receivedViews.has(id));
  const deadline = Date.now() + timeoutMs;
  while (missing().length && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, Math.min(250, Math.max(0, deadline - Date.now()))));
  }
  return { expected: expected.length, missing: missing() };
}

export async function auditAcademyLessons({ page, baseURL, report, auditUserId, saveEvidence, receivedLessonViews }) {
  assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches));
  report.lessons = [];
  const verifiedWidgets = new Set();
  for (const course of ALL_COURSES) {
    const courseURL = baseURL + '/hub/training/academy/' + course.phaseId + '/' + course.id;
    // Finish unloading the previous document before subscribing to its successor's progress.
    // Its pending progress request can otherwise match the next course with an unreadable body.
    await page.goto('about:blank');
    const [progress] = await Promise.all([
      page.waitForResponse(res => res.url().split('?')[0] === baseURL + '/api/training/academy/progress' && res.request().method() === 'GET')
        .then(response => {
          assert.equal(response.status(), 200);
          return response.json();
        }),
      page.goto(courseURL, { waitUntil: 'domcontentloaded' }),
    ]);
    assert.equal(progress.success, true);
    assert.equal(progress.userId, auditUserId);
    const syllabus = page.getByRole('complementary', { name: 'Course lessons' });
    for (const meta of ALL_LESSONS.filter(lesson => lesson.courseId === course.id)) {
      const record = { id: meta.id, course: course.id, previewFree: Boolean(meta.previewFree), stage: 'select' };
      report.lessons.push(record);
      if (meta.phaseNumber > progress.enrollment.highestUnlockedPhase) {
        record.stage = 'phase locked';
        continue;
      }
      try {
        const button = syllabus.getByRole('button').filter({ has: page.getByText(insensitive(meta.title)) });
        await button.tap();
        await page.waitForURL(url => url.pathname === new URL(courseURL).pathname && url.searchParams.get('lesson') === meta.id);
        await expect(button).toHaveAttribute('aria-current', 'step');
        await exerciseLesson(page, meta, record, verifiedWidgets);
      } catch (error) {
        // Public artifacts contain only the lesson/stage and failure class, never browser/session diagnostics.
        record.failure = error.name;
        console.error('Mobile Academy lesson failed', meta.id, record.stage, record.failure);
      }
    }
    if (receivedLessonViews) {
      const lessons = report.lessons.filter(lesson => lesson.course === course.id);
      report.courseViewReceipts ??= {};
      report.courseViewReceipts[course.id] = await collectCourseViewReceipts(lessons, receivedLessonViews);
    }
    await saveEvidence();
  }
  verifyLessonCoverage(report.lessons);
}
