import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { readDeploymentIdentity } from '../training-phase6-production-delivery-attestation.mjs';

export async function verifyLiveAcademy({ origin, expectedSha, state, output, auditUserId, full = false }) {
  const base = 'https://smarter.poker';
  const verifyIdentity = () => readDeploymentIdentity(base, expectedSha, { expectedDeploymentOrigin: origin });
  const deployment = await verifyIdentity();
  const browser = await chromium.launch();
  const report = { expectedSha, deployment, checks: [], browserFailures: [], status: 'incomplete' };
  const saveEvidence = () => writeFile(output, JSON.stringify(report, null, 2));
  try {
    for (const width of [390, 1280]) {
      const mobile = width === 390;
      const context = await browser.newContext({
        ...(mobile ? devices['Pixel 7'] : {}),
        storageState: state, viewport: { width, height: 900 }, reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const receivedLessonViews = new Set();
      // Preserve only public route paths and error types in the downloadable receipt.
      page.on('pageerror', error => report.browserFailures.push({ width, page: new URL(page.url()).pathname, type: error.name }));
      page.on('response', response => {
        const { origin: responseOrigin, pathname } = new URL(response.url());
        if (responseOrigin !== base) return;
        if (full && mobile && pathname === '/api/training/academy/telemetry' && response.ok()) {
          const event = response.request().postDataJSON();
          if (event?.eventType === 'lesson_view') receivedLessonViews.add(event.lessonId);
        }
        if (response.status() < 400) return;
        const type = response.request().resourceType();
        if (pathname.startsWith('/api/training/academy/') || ['script', 'stylesheet', 'image', 'document'].includes(type)) {
          report.browserFailures.push({ width, page: new URL(page.url()).pathname, path: pathname, status: response.status() });
        }
      });
      const [progress] = await Promise.all([
        page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/progress' && res.request().method() === 'GET'),
        page.goto(base + '/hub/poker-academy', { waitUntil: 'domcontentloaded' }),
      ]);
      assert.equal(progress.status(), 200);
      const snapshot = await progress.json();
      assert.equal(snapshot.success, true);
      assert.equal(snapshot.userId, auditUserId);
      assert.equal(snapshot.summary.totalLessonsCount, 100);
      const activate = locator => mobile ? locator.tap() : locator.click();
      await activate(page.getByRole('button', { name: 'Deal The Flop' }));
      await page.getByLabel('3 shared cards', { exact: true }).waitFor();
      await activate(page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'Practice Table' }));
      await page.getByRole('heading', { name: 'Your Turn' }).waitFor();
      await page.locator('[data-arena-hero-cards]').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      report.checks.push({ width, accountProgress: true, lessonCount: 100, flopDealt: true, practiceTable: true });
      if (full && mobile) {
        const { auditAcademyAssessments } = await import('../qa/academy-mobile-assessments.mjs');
        const { verifyAcademyFeltMobile } = await import('../verify-academy-felt-mobile.mjs');
        const { auditAcademyLessons } = await import('./academy-mobile-lessons.mjs');
        const options = { page, baseURL: base, report, auditUserId, saveEvidence };
        // Completing phase exams through the learner UI unlocks the gated lesson readers.
        report.tasks = {};
        for (const [name, run] of Object.entries({
          assessments: auditAcademyAssessments, lessons: auditAcademyLessons, felt: verifyAcademyFeltMobile,
        })) {
          report.tasks[name] = 'running';
          await saveEvidence();
          try {
            await run(options);
            report.tasks[name] = 'passed';
          } catch (error) {
            report.tasks[name] = 'failed';
            console.error('Academy verification failed:', name, error.name);
          }
          await saveEvidence();
        }
        // A rapid reader can finish before the rate-limited telemetry queue drains.
        // Verify actual server responses for every lesson, even across full navigations.
        const expectedViews = report.lessons?.filter(lesson => lesson.stage === 'passed') ?? [];
        const deadline = Date.now() + 6 * 60_000;
        while (expectedViews.some(lesson => !receivedLessonViews.has(lesson.id)) && Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        report.telemetry = { acceptedLessonViews: expectedViews.filter(lesson => receivedLessonViews.has(lesson.id)).length };
        assert.equal(report.telemetry.acceptedLessonViews, 100, 'Server must accept a view for each lesson');
      }
      await context.close();
    }
    assert.deepEqual(await verifyIdentity(), deployment);
    if (full) assert.deepEqual(report.tasks, { assessments: 'passed', lessons: 'passed', felt: 'passed' });
    assert.deepEqual(report.browserFailures, [], 'Browser errors or missing resources during the Academy audit');
    report.status = 'passed';
    console.log('Signed-in Academy home, card deal and practice table passed at both widths.');
  } finally {
    await browser.close();
    await saveEvidence();
  }
}
