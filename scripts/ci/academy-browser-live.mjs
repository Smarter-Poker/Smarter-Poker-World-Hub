import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { readDeploymentIdentity } from '../training-phase6-production-delivery-attestation.mjs';
import { ACADEMY_QA_PURPOSE, assertIsolatedAcademyLearnerId } from './academy-qa-learner.mjs';

// Every lesson, attempt, lab run and reward written here belongs to the
// isolated qualification learner (academy-qa-learner.mjs), never a person.
export async function verifyLiveAcademy({ origin, expectedSha, state, output, auditUserId, learner = null, full = false }) {
  assertIsolatedAcademyLearnerId(auditUserId);
  if (!learner || learner.fixture !== 'academy-qualification' || learner.userId !== auditUserId) {
    throw new Error('Academy verification requires the isolated qualification learner');
  }
  const base = 'https://smarter.poker';
  const verifyIdentity = () => readDeploymentIdentity(base, expectedSha, { expectedDeploymentOrigin: origin });
  const deployment = await verifyIdentity();
  const browser = await chromium.launch();
  // The learner's evidence is kept apart from any person's: its id, purpose and
  // its own reward ledger (read back at the end) are named in the receipt.
  const report = { expectedSha, deployment, learner: { purpose: ACADEMY_QA_PURPOSE, userId: auditUserId },
    checks: [], browserFailures: [], status: 'incomplete' };
  const saveEvidence = () => writeFile(output, JSON.stringify(report, null, 2));
  try {
    for (const width of [390, 1280]) {
      const mobile = width === 390;
      const context = await browser.newContext({
        ...(mobile ? devices['Pixel 7'] : {}),
        storageState: state, viewport: { width, height: 900 }, reducedMotion: 'reduce',
        extraHTTPHeaders: { 'x-academy-synthetic-test': '1' },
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
        // The operator explicitly verifies the denial and the reachable recovery link.
        if (full && mobile && response.status() === 409 && pathname === '/api/training/academy/assessment' &&
            new URL(response.url()).searchParams.get('type') === 'course_testout') return;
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
      if (full && !mobile) {
        // This is a new browser context, after the mobile account completed its lessons.
        const saved = new Set(snapshot.completedLessonIds);
        const ids = (report.lessons || []).filter(lesson => lesson.completion?.receipt).map(lesson => lesson.id);
        assert.equal(ids.length, 100, 'Every lesson needs a confirmed mobile completion');
        assert.ok(ids.every(id => saved.has(id)), 'All completed lessons must survive reopening the course');
        report.persistedLessonCompletions = ids.length;
      }
      const activate = locator => mobile ? locator.tap() : locator.click();
      const academyNav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
      await activate(page.getByRole('link', { name: 'Try A Sample Hand', exact: true }));
      const deal = page.getByRole('region', { name: 'An Illustrated Hold’em Hand' });
      for (const [action, cards] of [['Deal The Flop', 3], ['Deal The Turn', 4], ['Deal The River', 5]]) {
        await activate(deal.getByRole('button', { name: action, exact: true }));
        await deal.getByRole('group', { name: new RegExp(`^${cards} shared cards$`, 'i') }).waitFor();
      }
      await activate(deal.getByRole('button', { name: 'Show Both Hands' }));
      await deal.getByRole('heading', { name: 'Showdown', exact: true }).waitFor();
      await deal.getByText(/your pair of queens beats king-high/i).waitFor();
      await activate(deal.getByRole('button', { name: 'Deal Again' }));
      await deal.getByRole('group', { name: /^0 shared cards$/i }).waitFor();
      await activate(academyNav.getByRole('link', { name: 'Videos', exact: true }));
      const videoLibrary = page.locator('section#video-library');
      await videoLibrary.waitFor();
      assert.ok(await videoLibrary.isVisible(), 'section#video-library must be visible on /hub/poker-academy');
      // The page names its own total. A fixed 52 here failed the night two guides
      // were added; fewer than that means guides went missing.
      const total = Number((await videoLibrary.getByRole('button', { name: /^All \(\d+\)$/ }).innerText()).match(/\d+/)?.[0]);
      assert.ok(total >= 52, `the video library offers ${total} guides`);
      assert.equal(await videoLibrary.getByRole('button', { name: /Watch Club Arena Guide/i }).count(), total,
        'every guide the page counts must be listed');
      await activate(academyNav.getByRole('link', { name: 'Practice', exact: true }));
      await activate(page.locator('main a[href="/hub/training/academy/felt-lab"]').first());
      await page.getByRole('heading', { name: 'Your Turn' }).waitFor();
      await page.locator('[data-arena-hero-cards]').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      // The study tools read the signed-in account, and a practice pack opens on the shared table.
      await page.goto(base + '/hub/training/academy', { waitUntil: 'domcontentloaded' });
      await activate(academyNav.getByRole('link', { name: 'My Study', exact: true }));
      await activate(page.locator('summary').filter({ hasText: 'Review & Warm Up' }).first());
      await page.getByText('Mastery Freshness', { exact: false }).first().waitFor();
      await page.goto(base + '/hub/training/academy/felt-lab?pack=bubble', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /^Push All-In/ }).waitFor();
      await page.locator('[data-arena-hero-cards]').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));

      await page.goto(base + '/hub/training/academy/felt-lab?pack=live-rules', { waitUntil: 'domcontentloaded' });
      await page.locator('[data-arena-hero-cards]').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));

      const packLabRun = await page.evaluate(async () => {
        const token =
          JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || '';
        const res = await fetch('/api/training/academy/lab-run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            labId: 'felt-lab',
            mode: 'pack:live-rules',
            score: 85,
            handsPlayed: 6,
            bestStreak: 4,
          }),
        });
        const body = await res.json().catch(() => ({}));
        return {
          status: res.status,
          ok: Boolean(res.ok && (body?.ok === true || body?.success === true)),
        };
      });
      assert.equal(packLabRun.status, 200);
      assert.equal(packLabRun.ok, true);

      const failuresBeforeAdmin = report.browserFailures.length;
      const adminDoc = await page.goto(base + '/admin/academy-analytics', { waitUntil: 'domcontentloaded' });
      assert.ok(adminDoc && adminDoc.status() < 400, 'Admin Academy Analytics document must render');
      await page.getByRole('heading', { name: 'Poker Academy Analytics' }).waitFor();
      const adminAnalyticsStatus = await page.evaluate(async () => {
        const token =
          JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || '';
        const res = await fetch('/api/admin/academy-analytics?days=30', {
          headers: { Authorization: `Bearer ${token}` },
        });
        return res.status;
      });
      assert.ok(
        adminAnalyticsStatus === 200 || adminAnalyticsStatus === 403,
        `Expected 200 or 403 from /api/admin/academy-analytics?days=30, got ${adminAnalyticsStatus}`
      );
      assert.equal(report.browserFailures.length, failuresBeforeAdmin);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));

      report.checks.push({
        width,
        accountProgress: true,
        lessonCount: 100,
        flopDealt: true,
        showdownAndReplay: true,
        videoLibrarySection: true,
        practiceTable: true,
        masteryRadar: true,
        practicePack: true,
        liveRulesPack: true,
        packLabRunPersisted: true,
        adminAnalyticsStatus,
      });
      if (full && mobile) {
        const { auditAcademyAssessments } = await import('../qa/academy-mobile-assessments.mjs');
        const { verifyAcademyFeltMobile } = await import('../verify-academy-felt-mobile.mjs');
        const { verifyLessonCoverage } = await import('./academy-mobile-lessons.mjs');
        const { auditFirstTablePath } = await import('./academy-first-table-live.mjs');
        const options = { page, baseURL: base, report, auditUserId, saveEvidence, receivedLessonViews };
        // Read each course in order, qualify its quiz, then qualify the chapter exam.
        report.tasks = {};
        for (const [name, run] of Object.entries({
          assessments: auditAcademyAssessments, lessons: () => verifyLessonCoverage(report.lessons),
          felt: verifyAcademyFeltMobile, firstTable: auditFirstTablePath,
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
        const lessons = report.lessons ?? [];
        const missing = lessons.filter(lesson => !receivedLessonViews.has(lesson.id)).map(lesson => lesson.id);
        report.telemetry = { acceptedLessonViews: lessons.length - missing.length, missing };
        assert.equal(report.telemetry.acceptedLessonViews, 100, 'Server must accept a view for each lesson');
      }
      if (mobile) {
        // Read-only: the learner's own reward ledger, recorded as its evidence.
        const rewards = await page.evaluate(async () => {
          const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || 'null')?.access_token || '';
          const res = await fetch('/api/training/academy/rewards', { headers: { Authorization: `Bearer ${token}` } });
          return { status: res.status, body: await res.json().catch(() => null) };
        });
        assert.equal(rewards.status, 200);
        assert.equal(rewards.body?.userId, auditUserId, 'reward evidence must belong to the isolated learner');
        report.learner.rewards = { earnedCount: rewards.body.earnedCount, paidDiamonds: rewards.body.paidDiamonds,
          owedDiamonds: rewards.body.owedDiamonds, ledgerComplete: rewards.body.ledgerComplete };
      }
      await context.close();
    }
    assert.deepEqual(await verifyIdentity(), deployment);
    if (full) assert.deepEqual(report.tasks, { assessments: 'passed', lessons: 'passed', felt: 'passed', firstTable: 'passed' });
    assert.deepEqual(report.browserFailures, [], 'Browser errors or missing resources during the Academy audit');
    report.status = 'passed';
    console.log('Signed-in Academy home, card deal and practice table passed at both widths.');
    // The nightly check reads its verdict from here. Without it every pass read as a defect.
    return report;
  } finally {
    await browser.close().catch(() => {});
    // Never let a failed receipt replace the reason the walk stopped.
    await saveEvidence().catch((error) => console.error('Academy evidence was not saved:', error?.code || error?.name));
  }
}
