import assert from 'node:assert/strict';
import { ACADEMY_PHASES, CAPSTONE_EXAM } from '../../src/content/academy/curriculum.js';
import { auditAcademyCourseLabs } from './academy-mobile-labs.mjs';

const exact = text => new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
const button = (page, name) => page.getByRole('button', { name: exact(name) });

async function answerAndGrade(page, questions, reviewedAnswers, measureSlowPhone = false) {
  // Exercise all four controls across a first attempt. A retake uses only the
  // feedback already visible to this learner after their graded submission.
  await button(page, 'All Questions').tap();
  for (const [index, question] of questions.entries()) {
    const card = page.locator(`[id="exam-q-${question.id}"]`);
    const label = reviewedAnswers?.get(question.prompt) ?? question.options[index % question.options.length].label;
    await button(card, label).tap();
    assert.equal(await button(card, label).getAttribute('aria-pressed'), 'true', question.id);
  }
  // Measure one normal mobile quiz submission under the same constrained
  // connection and CPU profile as the public lesson/table measurements.
  const network = measureSlowPhone ? await page.context().newCDPSession(page) : null;
  if (network) {
    await network.send('Network.enable');
    await network.send('Network.emulateNetworkConditions', {offline: false, latency: 120, downloadThroughput: 200000, uploadThroughput: 90000});
    await network.send('Emulation.setCPUThrottlingRate', {rate: 4});
  }
  try {
    const submittedAt = Date.now();
    const [response] = await Promise.all([
      page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/grade' && res.request().method() === 'POST'),
      button(page, 'Check My Answers').tap(),
    ]);
    assert.equal(response.status(), 200);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.graded.totalCount, questions.length);
    await page.getByRole('heading', { name: /Detailed Answer Review/i }).waitFor();
    assert.ok(result.attemptId, 'missing persisted assessment receipt');
    return { ...result.graded, attemptId: result.attemptId, submitToReviewMs: Date.now() - submittedAt };
  } finally {
    if (network) {
      await network.send('Emulation.setCPUThrottlingRate', {rate: 1});
      await network.send('Network.emulateNetworkConditions', {offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1});
      await network.detach();
    }
  }
}

export async function auditExam(page, baseURL, target, count, needPass, seenIds) {
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/assessment'),
    page.goto(baseURL + '/hub/training/academy/exam/' + target, { waitUntil: 'domcontentloaded' }),
  ]);
  assert.equal(response.status(), 200, 'Assessment ' + target);
  const assessment = await response.json();
  const { questions } = assessment;
  assert.equal(questions.length, count, target);
  assert.equal(new Set(questions.map(q => q.id)).size, count);
  for (const q of questions) {
    assert.ok(q.prompt && q.options.length > 1 && !Object.hasOwn(q, 'correctOptionId') && !Object.hasOwn(q, 'explanation'));
  }
  await button(page, 'Flag For Review').tap();
  await button(page, 'Next Question').tap();
  await button(page, 'Previous').tap();
  assert.equal(await button(page, 'Flagged').getAttribute('aria-pressed'), 'true');
  let graded = await answerAndGrade(page, questions, undefined, target === 'course-1-1');
  if (seenIds) for (const item of graded.results) seenIds.add(item.questionId);
  const submitToReviewMs = [graded.submitToReviewMs];
  const scores = [graded.scorePct];
  const attemptIds = [graded.attemptId];
  if (needPass && !graded.passed) {
    const review = new Map();
    for (const question of graded.results) {
      const row = page.locator(`[data-review-question="${question.questionId}"]`);
      const best = row.locator('[data-best-answer]');
      const answer = await best.count() ? best : row.locator('[data-chosen-answer]');
      review.set(question.prompt, (await answer.innerText()).trim());
    }
    await button(page, 'Retake Assessment').tap();
    graded = await answerAndGrade(page, questions, review);
    scores.push(graded.scorePct);
    submitToReviewMs.push(graded.submitToReviewMs);
    attemptIds.push(graded.attemptId);
    assert.equal(graded.passed, true, target + ' retake');
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), target + ' width');
  return { target, questions: count, attempts: scores.length, attemptIds, scores, submitToReviewMs, passed: graded.passed };
}

export async function auditPlacement(page, baseURL, seen) {
  await page.goto(baseURL + '/hub/poker-academy', { waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'My Study', exact: true }).tap();
  await page.getByText(/^Review & Warm Up$/i).tap();
  const [blind] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/assessment'),
    button(page, '60-Sec Placement Check').tap(),
  ]);
  assert.equal(blind.status(), 200);
  const { questions } = await blind.json();
  assert.equal(questions.length, 6);
  const dialog = page.getByRole('dialog');
  for (const [i, q] of questions.entries()) {
    assert.ok(!Object.hasOwn(q, 'correctOptionId'));
    const card = dialog.getByText(exact(`${i + 1}. ${q.prompt}`)).locator('..');
    const choice = button(card, q.options[i % q.options.length].label);
    await choice.tap();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
  }
  const [response] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/grade' && res.request().method() === 'POST'),
    button(dialog, 'Get My Recommended Starting Phase').tap(),
  ]);
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert.equal(payload.success, true);
  assert.equal(payload.graded.totalCount, 6);
  for (const item of payload.graded.results) seen.add(item.questionId);
  await dialog.getByLabel(/6-Axis Diagnostic Breakdown/i).waitFor();
  assert.ok(payload.attemptId);
  return { target: 'placement', questions: 6, score: payload.graded.scorePct, attemptIds: [payload.attemptId] };
}

// A progress GET started by the departing page can finish during navigation.
// Unload it before listening, then read the new document's body as it arrives.
export async function openWarmupProgress(page, baseURL, auditUserId) {
  await page.goto('about:blank');
  const [progress] = await Promise.all([
    page.waitForResponse(res => res.url() === baseURL + '/api/training/academy/progress' &&
      res.request().method() === 'GET').then(response => {
      assert.equal(response.status(), 200);
      return response.json();
    }),
    page.goto(baseURL + '/hub/poker-academy', { waitUntil: 'domcontentloaded' }),
  ]);
  assert.equal(progress.userId, auditUserId);
  return progress;
}

export async function auditWarmup(page, baseURL, auditUserId) {
  const progress = await openWarmupProgress(page, baseURL, auditUserId);
  assert.ok(Number.isInteger(progress.summary.dueWarmupCount));
  await page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'My Study', exact: true }).tap();
  await page.getByText(/^Review & Warm Up$/i).tap();
  const vault = page.locator('#mistake-vault');
  if (!progress.summary.dueWarmupCount) {
    await vault.getByText(/No Mistake Vault cards are due for review/i).waitFor();
    assert.equal(await vault.getByRole('button').count(), 0);
    return { target: 'mistake-vault', due: 0, graded: 0 };
  }
  const [blind] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).searchParams.get('type') === 'warmup'),
    button(vault, 'Run 2-Min Warm-Up').tap(),
  ]);
  assert.equal(blind.status(), 200);
  const bank = await blind.json();
  assert.equal(bank.success, true);
  assert.equal(bank.assessmentType, 'warmup');
  if (!bank.questions.length) {
    await vault.getByText(/All caught up! No overdue review cards/i).waitFor();
    return { target: 'mistake-vault', dueAtStart: progress.summary.dueWarmupCount, due: 0, graded: 0 };
  }
  for (const [i, q] of bank.questions.entries()) {
    assert.ok(!Object.hasOwn(q, 'correctOptionId'));
    const card = vault.locator(`[data-warmup-question="${q.id}"]`);
    const choice = button(card, q.options[i % q.options.length].label);
    await choice.tap();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
  }
  const [receipt] = await Promise.all([
    page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/grade' && res.request().method() === 'POST'),
    button(vault, 'Grade Warm-Up & Advance Leitner Boxes').tap(),
  ]);
  assert.equal(receipt.status(), 200);
  const result = await receipt.json();
  assert.ok(result.success && result.attemptId);
  assert.equal(result.progress.userId, auditUserId);
  assert.equal(result.graded.totalCount, bank.questions.length);
  await vault.getByText(/Warm-Up Complete:/i).waitFor();
  await button(vault, 'Close Warm-Up').tap();
  const saved = await openWarmupProgress(page, baseURL, auditUserId);
  const reviewed = new Set(bank.questions.map(q => q.id));
  assert.ok(saved.dueReviews.every(row => !reviewed.has(row.question_id)), 'Reviewed cards should leave the due queue');
  return { target: 'mistake-vault', due: progress.summary.dueWarmupCount, graded: result.graded.totalCount, attemptIds: [result.attemptId] };
}

export async function auditStudyTools(page, baseURL) {
  await page.goto(baseURL + '/hub/poker-academy', { waitUntil: 'domcontentloaded' });
  await page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'My Study', exact: true }).tap();
  await page.getByText(/^Glossary & Study Tools$/i).tap();
  await button(page, 'Poker Glossary').tap();
  const glossary = page.getByRole('dialog');
  await button(glossary, 'Flashcard Drill').tap();
  await button(glossary, 'Shuffle Deck').tap();
  await button(glossary, 'Flip Card (Space)').tap();
  await glossary.getByText(/^Plain-English Definition$/i).waitFor();
  await glossary.getByRole('button', { name: /Review Again/i }).tap();
  await glossary.getByText(/re-queued 3 cards later/i).waitFor();
  await button(glossary, 'Flip Card (Space)').tap();
  await button(glossary, 'Got It!').tap();
  await button(glossary, 'Close Poker Glossary').tap();
  await button(page, 'Pocket Cheat Sheet').tap();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('tab', { name: /^Rankings$/i }).tap();
  await sheet.getByRole('button', { name: /Quiz Yourself/i }).tap();
  const reveal = sheet.getByRole('button', { name: /Reveal explanation for/i });
  const hidden = await reveal.count();
  assert.ok(hidden > 0);
  await reveal.first().tap();
  assert.equal(await reveal.count(), hidden - 1);
  const tabs = sheet.getByRole('tab');
  const names = await tabs.allTextContents();
  for (const item of await tabs.all()) {
    await item.tap();
    assert.equal(await item.getAttribute('aria-selected'), 'true');
    await sheet.getByRole('tabpanel').waitFor();
  }
  await button(sheet, 'Close Pocket Reference').tap();
  return { target: 'study-tools', flashcardReviewed: true, flashcardMastered: true, referenceTabs: names.length, rankingRevealed: true };
}

export async function auditAcademyAssessments({ page, baseURL, report, auditUserId, saveEvidence }) {
  assert.equal(baseURL, 'https://smarter.poker');
  page.setDefaultTimeout(15000);
  assert.equal(auditUserId, '2d1cd6c3-5700-4af9-a271-d4863fdab20d');
  assert.ok(page.viewportSize()?.width <= 430, 'mobile viewport required');
  report.assessments = [];
  report.courseLabs = [];
  const seen = new Set();
  async function collect(target, run) {
    try {
      report.assessments.push({ ...await run(), status: 'passed' });
    } catch (error) {
      report.assessments.push({ target, status: 'failed', reason: error.message.split('\n').slice(0, 3).join(' ').slice(0, 350) });
    }
    await saveEvidence();
  }
  // The other graded attempts can reschedule due cards. Review them first.
  await collect('mistake-vault', () => auditWarmup(page, baseURL, auditUserId));
  await collect('placement', () => auditPlacement(page, baseURL, seen));
  for (const phase of ACADEMY_PHASES) {
    for (const course of phase.courses) {
      await collect(course.id, () => auditExam(page, baseURL, course.id, 10, false, seen));
      const testout = 'testout-' + course.id;
      await collect(testout, () => auditExam(page, baseURL, testout, 5, false));
    }
    await collect(phase.id, () => auditExam(page, baseURL, phase.id, phase.examQuestionCount, true, seen));
    await auditAcademyCourseLabs({ page, baseURL, phase, report, saveEvidence, auditUserId });
  }
  await collect('capstone', () => auditExam(page, baseURL, 'capstone', CAPSTONE_EXAM.questionCount, true, seen));
  await collect('study-tools', () => auditStudyTools(page, baseURL));
  report.distinctGradedQuestions = seen.size;
  assert.equal(seen.size, 316, 'all distinct graded placement, quiz, boss and capstone questions');
  assert.ok([...report.assessments, ...report.courseLabs].every(row => row.status === 'passed'));
}
