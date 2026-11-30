import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pushfoldAnswerKind } from './fixtures/trainingPushfoldLiveGuard.mjs';

function loadSavedSmarterPokerStorage() {
  // Read inside the test body: the file is created by 00-auth.setup.ts, which
  // runs after test files are collected.
  const savedAuthState = JSON.parse(
    readFileSync(resolve(process.cwd(), 'playwright/.auth/user.json'), 'utf8'),
  );
  return (savedAuthState.origins || [])
    .find((origin: { origin: string }) => new URL(origin.origin).hostname === 'smarter.poker')
    ?.localStorage || [];
}

test.describe('37. Push/Fold arena serves a computed chart decision', () => {
  test('mtt-001 deals a jam-or-fold question with the ante in the pot and no sizing controls', async ({ page }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const savedSmarterPokerStorage = loadSavedSmarterPokerStorage();
    await page.addInitScript((entries) => {
      for (const entry of entries) localStorage.setItem(entry.name, entry.value);
    }, savedSmarterPokerStorage);

    await page.goto('/hub/training/arena/mtt-001?level=1', { waitUntil: 'domcontentloaded' });

    // The intro says what kind of answers this game is graded against.
    const answerSource = page.locator('.sp-arena-lobby__heading [data-training-answer-source]');
    await expect(answerSource).toHaveAttribute('data-training-answer-source', 'computed_charts', { timeout: 60_000 });
    await expect(answerSource).toContainText('Computed Push/Fold');
    await expect(page.locator('[data-training-answer-source-note]')).toHaveCount(0);

    const start = page.locator('.sp-arena-lobby__start');
    await expect(start).toBeVisible({ timeout: 60_000 });
    await expect(start).toBeEnabled({ timeout: 60_000 });
    await start.click();

    const table = page.locator('[data-training-ui="club-arena-table"]');
    await expect(table).toBeVisible({ timeout: 60_000 });
    await expect(table).toHaveAttribute('data-training-street', 'preflop');

    // Exactly the two fixed answers a push/fold chart decides.
    const actionButtons = table.locator('.sp-club-gto-actions [data-action]');
    await expect(actionButtons).toHaveCount(2);
    // Facing an all-in the two answers are labelled Yes and No ("Should you
    // call?") and carry a generic data-action, so the label decides which
    // answer a button is (pushfoldAnswerKind); data-action alone read those
    // questions as two bets.
    const buttons = await actionButtons.evaluateAll((nodes) => nodes.map((node) => ({
      action: node.getAttribute('data-action'),
      label: (node.textContent || '').replace(/\s+/g, ' ').trim(),
    })));
    const actions = buttons.map((button) => pushfoldAnswerKind(button.action, button.label));
    expect(actions, JSON.stringify(buttons)).toContain('fold');
    expect(actions.filter((action) => action !== 'fold'), JSON.stringify(buttons)).toHaveLength(1);
    expect(['allin', 'call'], JSON.stringify(buttons)).toContain(actions.find((action) => action !== 'fold'));

    // No bet-sizing preset row, raise panel or range slider anywhere on the page.
    await expect(page.locator('input[type="range"]')).toHaveCount(0);
    await expect(page.locator('[data-club-arena-preset]')).toHaveCount(0);
    await expect(page.locator(
      '[data-club-arena-raise-panel], [data-club-arena-raise-slider], [data-club-arena-raise-confirm]',
    )).toHaveCount(0);

    // Blinds are 1.5 BB; the 1 BB big-blind ante makes the starting pot at least 2.5 BB.
    const pot = table.locator('.sp-club-gto-pot');
    await expect(pot).toBeVisible();
    const potBb = Number(await pot.getAttribute('data-training-pot'));
    expect(potBb).toBeGreaterThanOrEqual(2.5);

    expect(pageErrors).toEqual([]);
  });
});
