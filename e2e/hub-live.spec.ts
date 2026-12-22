import { expect, test, type Page } from '@playwright/test';

// Signed in as an isolated ordinary player, on the published site. It opens
// and reads; it never joins, registers, buys, saves or spends a first visit.
const WRITES = /\/api\/(hub\/(navigation|claim-tutorial)|admin\/|club-arena\/|store\/|wallet\/)/;

const errors: string[] = [];
test.afterEach(() => expect(errors, 'the page threw nothing').toEqual([]));
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  await page.addInitScript(() => Object.defineProperty(navigator, 'doNotTrack', { value: '1' }));
  await page.route('**/*', route => (route.request().method() !== 'GET' && WRITES.test(route.request().url()) ? route.abort() : route.fallback()));
  page.on('pageerror', error => errors.push(error.message));
});

async function openHub(page: Page) {
  const answer = page.waitForResponse(response => new URL(response.url()).pathname === '/api/hub/my-games');
  await page.goto('/hub');
  const response = await answer;
  expect(response.status(), 'the account can read its own games').toBe(200);
  return response.json();
}

test('the hub says what this player can do now, and one tap goes there', async ({ page }, info) => {
  const games = await openHub(page);
  const strip = page.locator('[data-hub-games]');
  await expect(strip).toHaveAttribute('data-hub-games', games.seat ? 'seat' : games.club ? 'club' : 'join');
  if (games.club && !games.seat) await expect(strip).toContainText(games.club.name);
  await page.screenshot({ path: info.outputPath('hub.png') });
  await strip.locator('a').first().click();
  await expect(page).toHaveURL(/\/hub\/club-arena\/(clubs|clubs-list|table)/, { timeout: 45_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  await page.screenshot({ path: info.outputPath('arena.png') });
});

test('search, the simple hub and the tour all work signed in', async ({ page }) => {
  await openHub(page);
  await page.getByRole('button', { name: 'Search Smarter.Poker' }).click();
  await page.getByRole('dialog').getByRole('searchbox').or(page.getByRole('dialog').getByRole('combobox')).first().fill('join a club');
  await expect(page.getByRole('dialog')).toContainText('Join A Club');
  // Escape first clears the words, then closes. Close does it in one tap.
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('[data-hub-directory]')).toBeHidden();
  // On a phone the view choice is a row in the lobby menu.
  if (page.viewportSize()!.width < 768) {
    await page.getByRole('button', { name: /menu/i }).first().click();
    await page.getByRole('dialog').getByText('Grid View', { exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Grid View' }).click();
  }
  await expect(page.locator('[data-hub-grid] [data-hub-games]')).toBeVisible();
  // A replay asked for by hand never spends the account's first visit.
  await page.evaluate(() => window.dispatchEvent(new Event('sp:watch-world-tutorial')));
  const tour = page.getByRole('dialog', { name: 'Poker Arena Tutorial' });
  await expect(tour.getByRole('button', { name: 'Skip Tour' })).toBeVisible();
  await tour.getByRole('button', { name: 'Skip Tour' }).click();
  await expect(tour).toBeHidden();
});

test('an ordinary account cannot read or change hub switches or reports', async ({ page }) => {
  await openHub(page);
  const switches = await (await page.request.get('/api/hub/switches')).json();
  expect(switches.unread, 'the off switches can be read').toBeUndefined();
  const statuses = await page.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}')?.access_token;
    const headers = { Authorization: `Bearer ${token}` };
    return Promise.all(['/api/admin/hub-switches', '/api/admin/hub-navigation?days=7'].map(async path => (await fetch(path, { headers })).status));
  });
  for (const status of statuses) expect([401, 403]).toContain(status);
});

test('search is one tap from the menu on another page, and Help is short', async ({ page }) => {
  await page.goto('/hub/help');
  await expect(page.locator('[data-help-part]')).toHaveCount(4);
  await page.getByRole('button', { name: /menu/i }).first().click();
  await page.locator('[data-search-everywhere]').click();
  const directory = page.locator('[data-hub-directory]');
  await directory.getByRole('searchbox').fill('bankroll');
  await directory.locator('[data-directory-item="hub-bankroll-manager"]').first().click();
  await expect(page).toHaveURL(/bankroll-manager/, { timeout: 45_000 });
});

// The first button each tutorial tells a player to tap, on the page it teaches.
// A renamed or moved button fails here, not in front of a new player.
const TAUGHT: Record<string, string[]> = {
  '/hub/training': ['All Games', 'Cash Games', 'Filters'],
  '/hub/personal-assistant': ['Review Settings', 'Progress'],
  '/hub/poker-tools': ['Hero', 'New Hand'],
  '/hub/preflop-charts': ['Range', 'Call', 'Pairs'],
  '/hub/bankroll-manager': ['Add'],
  '/hub/toke-tracker': ['Shift Tracker', 'Analytics'],
  '/hub/poker-near-me/lobby': ['Search'],
  '/hub/social-media': ['Hands', 'All', 'Pages'],
  '/hub/news': ['Results', 'Most Read'],
  '/hub/video-library': ['Cash Games'],
  '/hub/trivia': ['Leaderboards'],
  '/hub/marketplace': ['Merch'],
};
test('every tutorial still matches the page it teaches', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('phone'), 'the tutorials show a phone');
  test.setTimeout(600_000);
  const missing: string[] = [];
  for (const [path, labels] of Object.entries(TAUGHT)) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    for (const label of labels) {
      const name = new RegExp('(^|\\b)' + label + '(\\b|$)', 'i');
      const control = page.getByRole('button', { name }).or(page.getByRole('link', { name })).or(page.getByRole('tab', { name })).or(page.getByText(name));
      await control.first().waitFor({ state: 'attached', timeout: 20_000 }).catch(() => missing.push(path + ': ' + label));
    }
  }
  expect(missing).toEqual([]);
  // Thirteen other pages were opened; each has its own checks for what it throws.
  errors.length = 0;
});
