import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { observePublicTrainingDeals, recordedTableProblems, trainingChoiceProblems } from './fixtures/trainingPushfoldLiveGuard.mjs';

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
  test('mtt-001 deals four genuine server choices with recorded stacks, an ante and no sizing controls', async ({ page }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    const deals = observePublicTrainingDeals(page);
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

    // The four choices and every balance must match this real signed delivery.
    const actionButtons = table.locator('.sp-club-gto-actions [data-action]');
    await expect(actionButtons).toHaveCount(4);
    const questionId = await table.getAttribute('data-training-question-id');
    await expect.poll(() => deals.has(questionId), { message: 'waiting for the signed server question displayed on the table' }).toBe(true);
    const facts = await table.evaluate(root => {
      const visible = (el: Element | null) => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
      };
      const clean = (value: string | null | undefined) => String(value || '').replace(/\s+/g, ' ').trim();
      return {
        questionId: root.getAttribute('data-training-question-id'),
        gameId: root.getAttribute('data-training-game-id'),
        street: root.getAttribute('data-training-street'),
        playerCount: Number(root.getAttribute('data-training-player-count')),
        pot: root.querySelector('.sp-club-gto-pot')?.getAttribute('data-training-pot'),
        actions: Array.from(root.querySelectorAll('.sp-club-gto-actions [data-action]')).map(el => ({
          optionId: el.getAttribute('data-training-option-id'),
          choiceLabel: clean(el.querySelector(':scope > span:first-child')?.textContent),
          ariaLabel: clean(el.getAttribute('aria-label')),
          visible: visible(el), disabled: (el as HTMLButtonElement).disabled,
        })),
        seats: Array.from(root.querySelectorAll('[data-training-seat]')).map(el => {
          const plate = el.querySelector('[data-seat-stack-display="true"]');
          const action = el.querySelector('[data-training-seat-action="true"]');
          return {
            position: el.getAttribute('data-training-seat-position'),
            hero: el.getAttribute('data-training-seat') === 'hero',
            folded: el.getAttribute('data-training-seat-folded') === 'true',
            stackBb: plate ? Number(plate.getAttribute('data-stack-bb')) : null,
            stackVisible: visible(plate), actionText: visible(action) ? clean(action?.textContent) : '',
          };
        }),
      };
    });
    expect(trainingChoiceProblems(facts, deals.get(questionId))).toEqual([]);
    expect(recordedTableProblems(facts, deals.get(questionId))).toEqual([]);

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
