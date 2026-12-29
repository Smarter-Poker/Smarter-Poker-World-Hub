import { foundationPages } from '../../src/content/academy/cardFoundations.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lessonHasFeltSpot } from '../../src/components/training/academy/labs/feltLabSpotLessons.js';
import { expect } from '@playwright/test';
import { ALL_LESSONS } from '../../src/content/academy/curriculum.js';
import { normalizeAcademyCopy } from '../../src/lib/world-copy-policy.mjs';
import { academyCourseOrder } from '../../src/lib/academy/courseOrder.mjs';
import { getTransferExample } from '../../src/content/academy/transferExamples.js';
import { getLessonContent } from '../../src/content/academy/lessonsIndex.js';
import { bySlotId, topicForLessonId } from '../../src/content/academy/lessonRegistry.mjs';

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
      record.mobileFit && record.completion?.receipt && record.completion?.next, `Incomplete touch evidence for ${record.id} (${record.stage})`);
    assert.ok(record.practice.widget);
    widgets.add(record.practice.widget);
    if (openingPracticeAnswers[record.id]) {
      assert.equal(record.practice.rounds, openingPracticeAnswers[record.id].length, 'Every beginner practice round must finish');
    }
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

// Walk the authored ideas exactly as a learner must, including the last idea's
// transition into Practice. The same sequence gates the optional five-skill path.
export async function learnIdeasAndStartPractice(reader, lesson, lessonId) {
  const pages = reader.getByRole('navigation', { name: 'Lesson pages' });
  const teaching = reader.locator('[data-reader-screen="teaching"]');
  const topic = reader.locator('[data-reader-screen]');
  const next = pages.getByRole('button', { name: /^Next\b/ });
  const headings = [];
  const contents = [];
  await expect(teaching.getByRole('heading', { level: 1, name: insensitive(lesson.headline) })).toBeVisible();
  while (await topic.getAttribute('data-reader-screen') === 'teaching') {
    const heading = await teaching.getByRole('heading', { level: 1 }).textContent();
    headings.push(heading.trim().toLowerCase());
    contents.push(await teaching.innerText());
    const pageNumber = Number(await topic.getAttribute('data-reader-page'));
    await expect(pages.getByRole('button')).toHaveCount(2);
    await next.tap();
    await expect(topic).toHaveAttribute('data-reader-page', String(pageNumber + 1));
  }
  if (topicForLessonId(lessonId) === 'meet-the-cards') {
    assert.deepEqual(headings, foundationPages.map(topic => topic.title.toLowerCase()));
  } else {
    const authoredPages = buildLessonReaderPages(lesson).filter(item => item.kind === 'teaching');
    assert.deepEqual(headings, authoredPages.map(item => (item.topicHeading || item.title).trim().toLowerCase()), lessonId);
    // A multi-page section can show a distinct concept as every heading.
    // Check all visible headings above, then validate the parent sequence.
    const sections = authoredPages.map(item => item.title.toLowerCase());
    let position = 0;
    for (const section of lesson.sections) {
      const found = sections.indexOf(section.heading.toLowerCase(), position);
      assert.ok(found >= 0, `Missing ordered teaching section in ${lessonId}: ${section.heading}`);
      position = found + 1;
    }
    // Card ranks and suits occupy separate lines in the accessible layout.
    const normalize = value => value.toLowerCase().replace(/\s+/g, ' ').replace(/\s*([♠♥♦♣])\s*/gu, '$1').trim();
    const text = normalize(contents.join(' '));
    if (lesson.workedExample) assert.ok(text.includes(normalize(lesson.workedExample)), 'Missing worked example on the teaching path');
  }
  await expect(reader.locator('[data-reader-screen="practice"]')).toBeVisible();
}

// Check the visible controls and poker answers independently of the UI data.
// Keyed by lesson topic and resolved to slot ids (lessonRegistry.mjs).
const openingPracticeAnswers = bySlotId({
  'meet-the-cards': ['Its rank', 'Hearts', 'The two fours'],
  'how-a-hand-is-won': ['You collect it now', 'They compare their best five cards'],
  'count-your-chips': ['75 chips', '20 big blinds'],
  'choose-a-game-format': ['A tournament', 'A cash game'],
  'read-a-stack': ['100 chips', '110 chips'],
});

async function exerciseOpeningPractice(widget, answers) {
  const before = digest(await widget.innerText());
  const modes = [];
  for (const [index, answer] of answers.entries()) {
    await expect(widget.getByText(`Example ${index + 1} Of ${answers.length}`, { exact: true })).toBeVisible();
    const choices = widget.getByRole('group', { name: 'Choose one answer' }).getByRole('button');
    const labels = await choices.allTextContents();
    const correct = labels.findIndex(label => insensitive(answer).test(label.trim()));
    assert.ok(correct >= 0 && labels.length > 1, 'Expected practice answer and distractors');
    const feedback = widget.getByRole('status');
    const hints = new Set();
    for (const [i, label] of labels.entries()) {
      if (i === correct) continue;
      await choices.nth(i).tap();
      await expect(choices.nth(i)).toHaveAttribute('aria-pressed', 'true');
      await expect(feedback).toBeVisible();
      const hint = (await feedback.innerText()).trim();
      assert.ok(hint, 'A wrong answer must provide a hint');
      hints.add(hint);
      await expect(widget.getByRole('button', { name: 'Next Example' })).toHaveCount(0);
      await expect(feedback).not.toContainText(/Practice Complete/i);
      modes.push({ label, changed: true });
    }
    await choices.nth(correct).tap();
    await expect(choices.nth(correct)).toHaveAttribute('aria-pressed', 'true');
    await expect(feedback).toBeVisible();
    assert.ok(!hints.has((await feedback.innerText()).trim()), 'The explanation must change after a correct answer');
    modes.push({ label: answer, changed: true });
    if (index + 1 < answers.length) {
      await widget.getByRole('button', { name: 'Next Example', exact: true }).tap();
    } else {
      await expect(feedback).toContainText(/Practice Complete/i);
    }
  }
  return { widget: await widget.getAttribute('aria-label'), control: answers[0], rounds: answers.length, modes, before, after: digest(await widget.innerText()) };
}

// Keep all evidence tied to a real, visible lesson reader and the canonical authored lesson.
export async function exerciseLesson(page, meta, record, progress = {}) {
  const lesson = getLessonContent(meta.id);
  const reader = page.locator('article[data-academy-reader]');
  const pages = reader.getByRole('navigation', { name: 'Lesson pages' });
  record.stage = 'learn';
  await expect(reader.locator('[data-reader-screen="teaching"]')).toBeVisible();
  await mobileFits(page);
  record.learn = { headline: lesson.headline, sections: lesson.sections.length };
  record.stage = 'practice';
  await learnIdeasAndStartPractice(reader, lesson, meta.id);
  const transfer = reader.locator('[data-reader-screen="practice"]');
  const example = getTransferExample(meta.id);
  await expect(transfer).toContainText(normalizeAcademyCopy(example.prompt));
  const transferChoices = transfer.locator('button[aria-pressed]');
  await expect(transferChoices).toHaveCount(example.options.length);
  const complete = progress.completedLessonIds?.includes(meta.id);
  const practiced = complete || (progress.readerPages?.[meta.id] || 1) >= buildLessonReaderPages(lesson).length;
  const practiceNext = pages.getByRole('button', { name: /^Next\b/ });
  await expect(practiceNext).toBeEnabled({ enabled: Boolean(practiced) });
  await transfer.locator('button[data-option-id="' + ((example.answerIndex + 1) % example.options.length) + '"]').tap();
  await expect(practiceNext).toBeEnabled({ enabled: Boolean(practiced) });
  await expect(transfer.getByRole('status')).toBeVisible();
  await transfer.locator('button[data-option-id="' + example.answerIndex + '"]').tap();
  await expect(transfer.getByRole('status')).toContainText(normalizeAcademyCopy(example.explanation));
  record.stage = 'check';
  const finish = pages.getByRole('button', { name: /^Next\b/ });
  await finish.tap();
  const check = reader.locator('[data-reader-screen="check"]');
  await expect(check).toBeVisible();
  await expect(finish).toBeEnabled({ enabled: Boolean(complete) });
  const options = check.locator('button[aria-pressed]');
  await expect(options).toHaveCount(lesson.quickCheck.options.length);
  const correct = lesson.quickCheck.answerIndex;
  // Answer order is randomized, but data-option-id is the authored identity.
  const choice = index => check.locator(`button[data-option-id="${index}"]`);
  await choice((correct + 1) % lesson.quickCheck.options.length).tap();
  const feedback = check.getByRole('status');
  // A wrong pick explains why that choice is wrong (2026-12-11, choiceWhy).
  // The earlier wording is still accepted, so the nightly live check holds
  // while the release that changed it is being published.
  await expect(feedback).toContainText(/Not Quite\. Here Is Why:|Let’s Look At The Answer\./);
  await expect(finish).toBeEnabled({ enabled: Boolean(complete) });
  await choice(correct).tap();
  await expect(feedback).toContainText('That’s Right.');
  await expect(choice(correct)).toHaveAttribute('aria-pressed', 'true');
  await expect(finish).toBeEnabled();
  await mobileFits(page);
  record.check = { correct: true, correction: true, transfer: true, choices: lesson.quickCheck.options.length };
  record.mobileFit = true;
}

async function reviewCompletedLessonTools(page, meta, record, verifiedWidgets) {
  const lesson = getLessonContent(meta.id);
  const menuButton = page.getByRole('button', { name: 'Course Menu', exact: true });
  const menu = page.getByRole('dialog', { name: 'Course Menu', exact: true });
  const closeMenu = menu.getByRole('button', { name: 'Close Course Menu', exact: true });
  await menuButton.tap();
  const disclosure = menu.locator('summary').filter({ hasText: /^Full Lesson Text$/i }).locator('..');
  if (!(await disclosure.evaluate(node => node.open))) await disclosure.locator('summary').tap();
  await expect(disclosure).toHaveJSProperty('open', true);
  const headings = disclosure.getByRole('heading', { level: 3 });
  await expect(headings).toHaveCount(lesson.sections.length);
  await expect(headings.first()).toBeVisible();
  assert.ok((await disclosure.innerText()).length > lesson.headline.length);
  await mobileFits(page);
  record.learn = { headline: lesson.headline, sections: lesson.sections.length };
  await disclosure.locator('summary').tap();
  await closeMenu.tap();
  await menuButton.tap();
  const practiceTools = menu.locator('summary').filter({ hasText: /^Practice Tools$/i }).locator('..');
  if (!(await practiceTools.evaluate(node => node.open))) await practiceTools.locator('summary').tap();
  if (lessonHasFeltSpot(meta.id)) {
    // A lesson with a matching practice-pack hand offers it from its practice step.
    const spot = practiceTools.getByRole('link', { name: 'Practice This Spot At The Table', exact: true });
    await expect(spot).toBeVisible();
    assert.match(await spot.getAttribute('href'), new RegExp('spot=' + meta.id + '$'));
    record.tableSpotLink = true;
  }
  const answers = openingPracticeAnswers[meta.id];
  const activities = practiceTools.locator('[aria-label="Lesson activities" i]');
  const widget = answers ? activities.getByRole('region', { name: /^Practice:/i }).first() : activities.locator('section[aria-label]').filter({ hasNot: page.getByRole('group', { name: 'Betting round', exact: true }) }).first();
  await expect(widget).toBeVisible();
  if (answers) {
    record.practice = await exerciseOpeningPractice(widget, answers);
  } else {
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
  }

  await closeMenu.tap();
}

async function saveAndVerifyContinuation(page, baseURL, meta, auditUserId, progress) {
  const finish = page.getByRole('navigation', { name: 'Lesson pages' }).getByRole('button', { name: /^Next\b/ });
  if (progress.completedLessonIds.includes(meta.id)) {
    assert.equal(progress.userId, auditUserId);
    const next = academyCourseOrder(progress.completedLessonIds, progress.bestScoresByTarget).nextAfter(meta.id).href;
    const writes = [];
    const capture = req => {
      if (req.method() === 'POST' && req.url() === baseURL + '/api/training/academy/lesson-complete') writes.push(req.url());
    };
    page.on('request', capture);
    try {
      await finish.tap();
      await page.waitForURL(baseURL + next);
      assert.deepEqual(writes, [], 'Review must preserve the existing receipt without another save');
    } finally {
      page.off('request', capture);
    }
    return { receipt: true, existing: true, next };
  }
  const [receipt] = await Promise.all([
    page.waitForResponse(res => res.url() === baseURL + '/api/training/academy/lesson-complete' &&
      res.request().method() === 'POST' && res.request().postDataJSON()?.lessonId === meta.id).then(async response => {
        assert.equal(response.status(), 200);
        return response.json();
      }),
    finish.tap(),
  ]);
  assert.ok(receipt.success && receipt.userId === auditUserId && receipt.lessonId === meta.id &&
    receipt.completedLessonIds.includes(meta.id), 'Completion must persist on the designated account');
  const destination = academyCourseOrder(receipt.completedLessonIds, receipt.bestScoresByTarget).nextAfter(meta.id).href;
  await page.waitForURL(baseURL + destination);
  return { receipt: true, next: destination };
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

export async function auditCourseLessons({ page, baseURL, report, auditUserId, saveEvidence, receivedLessonViews }, course, verifiedWidgets) {
  assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches));
  const courseURL = baseURL + '/hub/training/academy/' + course.phaseId + '/' + course.id;
  const courseLessons = ALL_LESSONS.filter(lesson => lesson.courseId === course.id);
  // Finish unloading the previous document before subscribing to its successor's progress.
  // Its pending progress request can otherwise match the next course with an unreadable body.
  await page.goto('about:blank');
  const [progress] = await Promise.all([
    page.waitForResponse(res => res.url().split('?')[0] === baseURL + '/api/training/academy/progress' && res.request().method() === 'GET')
      .then(response => {
        assert.equal(response.status(), 200);
        return response.json();
      }),
    page.goto(courseURL + '?lesson=' + courseLessons[0].id, { waitUntil: 'domcontentloaded' }),
  ]);
  assert.equal(progress.success, true);
  assert.equal(progress.userId, auditUserId);
  for (const meta of courseLessons) {
    const record = { id: meta.id, course: course.id, previewFree: Boolean(meta.previewFree), stage: 'select' };
    report.lessons.push(record);
    if (meta.phaseNumber > progress.enrollment.highestUnlockedPhase) {
      record.stage = 'phase locked';
      continue;
    }
    try {
      const lessonURL = courseURL + '?lesson=' + meta.id;
      if (page.url() !== lessonURL) await page.goto(lessonURL, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(lessonURL);
      await exerciseLesson(page, meta, record, progress);
      record.stage = 'save';
      record.completion = await saveAndVerifyContinuation(page, baseURL, meta, auditUserId, progress);
      record.stage = 'review completed lesson';
      await page.goto(lessonURL, { waitUntil: 'domcontentloaded' });
      await reviewCompletedLessonTools(page, meta, record, verifiedWidgets);
      record.stage = 'passed';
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
