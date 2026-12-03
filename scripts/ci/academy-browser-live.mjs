import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { readDeploymentIdentity } from '../training-phase6-production-delivery-attestation.mjs';

export async function verifyLiveAcademy({ origin, expectedSha, state, output, auditUserId }) {
  const base = 'https://smarter.poker';
  const verifyIdentity = () => readDeploymentIdentity(base, expectedSha, { expectedDeploymentOrigin: origin });
  const deployment = await verifyIdentity();
  const browser = await chromium.launch();
  const checks = [];
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ storageState: state, viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const [progress] = await Promise.all([
        page.waitForResponse(res => new URL(res.url()).pathname === '/api/training/academy/progress' && res.request().method() === 'GET'),
        page.goto(base + '/hub/poker-academy', { waitUntil: 'domcontentloaded' }),
      ]);
      assert.equal(progress.status(), 200);
      const snapshot = await progress.json();
      assert.equal(snapshot.success, true);
      assert.equal(snapshot.userId, auditUserId);
      assert.equal(snapshot.summary.totalLessonsCount, 100);
      await page.getByRole('button', { name: 'Deal The Flop' }).click();
      await page.getByLabel('3 shared cards', { exact: true }).waitFor();
      await page.getByRole('navigation', { name: 'Poker Academy', exact: true }).getByRole('link', { name: 'Practice Table' }).click();
      await page.getByRole('heading', { name: 'Your Turn' }).waitFor();
      await page.locator('[data-arena-hero-cards]').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      checks.push({ width, accountProgress: true, lessonCount: 100, flopDealt: true, practiceTable: true });
      await context.close();
    }
    assert.deepEqual(await verifyIdentity(), deployment);
    await writeFile(output, JSON.stringify({ expectedSha, deployment, checks }, null, 2));
    console.log('Signed-in Academy home, card deal and practice table passed at both widths.');
  } finally {
    await browser.close();
  }
}
