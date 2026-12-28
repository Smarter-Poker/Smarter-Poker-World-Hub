import { expect, test, type Page } from '@playwright/test';
import { EARN_WORDS as WORDS } from './fixtures/earnDiamondsWords.mjs';

// Earn Diamonds on the published site, signed in as the isolated ordinary
// player (playwright.hub-live.config.ts). It reads. It never starts, rates or
// claims an offer: every non-GET API call is aborted. The task in progress and the
// credit toast get their one made-up row inside this browser only.
const errors: string[] = [];
test.afterEach(() => expect(errors, 'the page threw nothing').toEqual([]));
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  await page.addInitScript(() => Object.defineProperty(navigator, 'doNotTrack', { value: '1' }));
  await page.route('**/api/**', route => (route.request().method() === 'GET' ? route.fallback() : route.abort()));
  page.on('pageerror', error => errors.push(error.message));
});

const FEED = '**/api/offerwall/feed**';

async function openEarn(page: Page) {
  const answer = page.waitForResponse(response => new URL(response.url()).pathname === '/api/offerwall/feed', { timeout: 60_000 });
  await page.goto('/hub/smarter-rewards');
  await page.locator('#rewards-tab-earn').click();
  const response = await answer;
  expect(response.status(), 'the player can read the feed').toBe(200);
  await expect(page.locator('#rewards-panel-earn [data-offer-id]').first()).toBeVisible();
  return response.json();
}

test('the feed is stocked, healthy and quick', async ({ page }, info) => {
  const feed = await openEarn(page);
  // Only reviewed tasks this device can finish are listed (#4969), so the bar is per device. A
  // computer lists the phone tasks as previews. On 2026-12-28 a phone had 17 and the survey.
  const partnerTasks = [...feed.offers, ...(feed.phonePreviews || [])].filter((offer: { provider: string }) => offer.provider !== 'smarterpoker');
  expect(partnerTasks.length, 'reviewed partner tasks for this device').toBeGreaterThanOrEqual(10);
  expect(feed.failures, 'no partner failed').toEqual([]);
  expect(feed.streak.nextBonusDiamonds, 'the header names the first streak bonus').toBe(50);
  const times = await page.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token;
    const out: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const response = await fetch('/api/offerwall/feed?sort=for_you', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      await response.arrayBuffer();
      out.push([...(response.headers.get('server-timing') || '').matchAll(/dur=(\d+)/g)].reduce((sum, match) => sum + Number(match[1]), 0));
    }
    return out;
  });
  const middle = [...times].sort((a, b) => a - b)[4];
  console.log(`[earn-diamonds] ${info.project.name} server ms: ${times.join(', ')} (middle ${middle}); offers ${feed.offers.length}; with milestones ${feed.offers.filter((offer: { milestones?: unknown[] }) => (offer.milestones?.length || 0) > 1).length}`);
  expect(middle, 'server time in ms').toBeLessThan(1_000);
  await page.screenshot({ path: info.outputPath('earn.png') });
});

test('the offer sheet keeps the keyboard inside and gives it back', async ({ page }) => {
  await openEarn(page);
  // The card's first button saves the task. Start is the one that opens it.
  const opener = page.locator('#rewards-panel-earn [data-offer-id]')
    .locator(`button[aria-label^="${WORDS.start.says}${WORDS.startName.says}"]`).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const sheet = page.locator('#rewards-panel-earn').getByRole('dialog');
  await expect(sheet).toBeVisible();
  const inside = () => sheet.evaluate(node => node.contains(document.activeElement));
  expect(await inside(), 'focus moves into the sheet').toBe(true);
  for (const key of [...Array(25).fill('Tab'), ...Array(25).fill('Shift+Tab')]) {
    await page.keyboard.press(key);
    expect(await inside(), `${key} stays in the sheet`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(opener, 'focus returns to the card').toBeFocused();
});

test('a task in progress shows its goals and opens again', async ({ page }, info) => {
  let title = '';
  // The app reads the list twice, once ahead of time in its own order. Both answers carry the one
  // task: naming a new one each time left the test waiting for a task the page never drew (2026-12-28).
  let offer: { id: string; provider: string; title: string; category: string } | undefined;
  await page.route(FEED, async route => {
    const response = await route.fetch();
    const feed = await response.json();
    offer ||= [...feed.offers, ...(feed.phonePreviews || [])].find((row: { provider: string }) => row.provider !== 'smarterpoker');
    if (!offer) return route.fulfill({ response, json: feed });
    const milestones = [{ id: 'a', title: 'Level 5', payoutDiamonds: 100, paid: true }, { id: 'b', title: 'Level 9', payoutDiamonds: 400, paid: false }];
    title = offer.title;
    feed.completed = [];
    feed.inProgress = [{ id: offer.id, offerId: offer.id.split(':').slice(1).join(':'), provider: offer.provider, title, category: offer.category, payoutDiamonds: 500, milestones, startedAt: new Date().toISOString(), ageHours: 1 }];
    await route.fulfill({ response, json: feed });
  });
  await openEarn(page);
  const panel = page.locator('#rewards-panel-earn');
  await panel.getByRole('button', { name: WORDS.inProgressKey.says, exact: true }).click();
  const list = panel.getByRole('region', { name: WORDS.inProgressList.says });
  const goals = list.getByRole('list', { name: WORDS.goals.says }).getByRole('listitem');
  await expect(goals).toHaveText([`Level 5 (+100 ${WORDS.goalPay.says}${WORDS.goalPaid.says}`, `Level 9 (+400 ${WORDS.goalPay.says}`]);
  await page.screenshot({ path: info.outputPath('in-progress.png') });
  await list.getByRole('button', { name: `${WORDS.continueTask.says}${title}`, exact: true }).click();
  await expect(panel.getByRole('dialog')).toContainText(title);
  await page.screenshot({ path: info.outputPath('continue.png') });
});

test('a new payment shows the credit toast until the player dismisses it', async ({ page }, info) => {
  const READS = /\/rest\/v1\/diamond_transactions\?.*transaction_type/;
  const first = page.waitForResponse(response => READS.test(response.url()), { timeout: 60_000 });
  await openEarn(page);
  expect((await first).status(), 'the player can read their own payments').toBe(200);
  let paid = false;
  await page.route(READS, route => {
    const rows = paid ? [] : [{ amount: 120, transaction_type: 'offerwall_reward', created_at: new Date().toISOString() }];
    paid = true;
    return route.fulfill({ json: rows });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const toast = page.getByRole('status').filter({ hasText: `+120 ${WORDS.credited.says}` });
  await expect(toast).toBeVisible();
  await page.screenshot({ path: info.outputPath('toast.png') });
  // It holds the rating stars and Next Task, so it waits for the player.
  await toast.getByRole('button', { name: WORDS.dismiss.says, exact: true }).click();
  await expect(toast).toBeHidden();
});

test('an ordinary account cannot use the Micro Task admin tools', async ({ page }) => {
  await openEarn(page);
  const statuses = await page.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token;
    return (await fetch('/api/admin/micro-task-health', { headers: { Authorization: `Bearer ${token}` } })).status;
  });
  expect([401, 403]).toContain(statuses);
});
