import { expect, test, type Page } from '@playwright/test';
import { pastTheTerms, readsTheTerms } from '../scripts/qualification/promotionsLiveExpectations.mjs';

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
  // A tournament inside the hour leads, so the club may have moved to the second box.
  await expect(strip).toHaveAttribute('data-hub-games', games.seat ? 'seat' : games.entered ? /tournament|club|join/ : games.club ? 'club' : 'join');
  if (games.club && !games.seat) await expect(strip).toContainText(games.club.name);
  // The club is one of the player's own, and the first of them.
  expect(games.clubs[0]?.id ?? null).toBe(games.club?.id ?? null);
  await page.screenshot({ path: info.outputPath('hub.png') });
  await strip.locator('a').first().click();
  await expect(page).toHaveURL(/\/hub\/club-arena\/(clubs|clubs-list|table|tournaments)/, { timeout: 45_000 });
  await expect(page.locator('#root')).not.toBeEmpty();
  await page.screenshot({ path: info.outputPath('arena.png') });
});

test('a pinned page and chosen boxes show in every view, and a page that is gone never becomes a dead link', async ({ page }) => {
  // Kept on this device only: the account is never written.
  await page.route('**/rest/v1/rpc/update_hub_preferences', route => route.abort());
  const listed = await (await page.request.get('/api/social/pages?limit=1&include_live=false')).json();
  const real = listed.data[0];
  const gone = 'page:00000000-0000-4000-8000-000000000001';
  await page.addInitScript(([id, name, missing]) => {
    const user = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').user?.id;
    localStorage.setItem('sp:hub-shortcuts:v1:user:' + user, JSON.stringify({
      left: 'page:' + id, right: 'none', pins: ['page:' + id, missing],
      places: { ['page:' + id]: { name }, [missing]: { name: 'Retired Page' } },
    }));
  }, [real.id, real.name, gone]);
  const answer = page.waitForResponse(response => new URL(response.url()).pathname === '/api/hub/places');
  await page.goto('/hub');
  const places = await answer;
  expect(places.status(), 'pins can be looked up').toBe(200);
  expect((await places.json()).gone).toEqual([gone]);
  await expect(page.locator(`a[data-hub-place="page:${real.id}"]`)).toHaveAttribute('href', '/hub/social-pages/' + real.id);
  await expect(page.locator(`button[data-hub-place="${gone}"]`)).toContainText('No Longer Here');
  await expect(page.locator('[data-hub-games]')).toContainText(real.name);
  await page.locator(`button[data-hub-place="${gone}"]`).click();
  const editor = page.locator('[data-hub-shortcuts]');
  await expect(editor.getByRole('button', { name: 'Remove Retired Page' })).toBeVisible();
  await editor.getByRole('button', { name: 'Done' }).click();
  await expect(editor).toBeHidden();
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

// Manual release proof only. Read the actual intro and the fixture's untouched
// account, then exercise the published UI without ever submitting a survey.
if (process.env.HUB_LIVE_SESSION_FILE && process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  test('player survey warns before starting and celebrates a confirmed receipt', async ({ page }, info) => {
    const status = page.waitForResponse('**/api/player-survey/status');
    const session = page.waitForResponse('**/api/player-survey/session');
    await page.route('**/api/player-survey/**', route =>
      route.request().method() === 'GET' ? route.fallback() : route.abort());
    await page.goto('/hub/player-survey');
    expect((await status).status()).toBe(200);
    expect((await session).status()).toBe(200);
    const intro = page.locator('[data-survey-screen="consent"]');
    await expect(intro).toContainText(/Rush Through.*Won’t Receive The Diamond Reward/);
    await page.screenshot({ path: info.outputPath('survey-intro.png') });
    const question = { id: 'postal_code', type: 'text', section: 'basics', prompt: 'ZIP Code', maxLength: 12 };
    await page.route('**/api/player-survey/**', route => {
      const request = route.request();
      if (request.method() !== 'POST') return route.fallback();
      const replies: Record<string, unknown> = {
        session: { started: true, questions: [question], answers: {}, attemptNumber: 1 },
        answer: { saved: true },
        complete: { passed: true, paid: true, diamondsAwarded: 1000, totalSeconds: 421, phoneVerified: true },
      };
      const json = replies[new URL(request.url()).pathname.split('/').pop() || ''];
      return json ? route.fulfill({ json }) : route.abort();
    });
    await intro.getByRole('button', { name: 'Agree And Start' }).click();
    const field = page.locator('input[autocomplete="postal-code"]');
    await expect(field).toHaveAttribute('inputmode', 'numeric');
    await field.fill('02108');
    await expect(field).toHaveValue('02108');
    await expect(field).toHaveCSS('background-color', 'rgb(4, 13, 24)');
    await expect(field).toHaveCSS('-webkit-text-fill-color', 'rgb(244, 248, 255)');
    const finish = page.getByRole('button', { name: 'Finish Survey' });
    await finish.click();
    const modal = page.locator('dialog[open]');
    const reminder = page.getByText('Take A Moment To Read This One');
    await expect(reminder.or(modal)).toBeVisible();
    if (await reminder.isVisible()) await finish.click();
    await expect(modal).toContainText('7 min 1 sec');
    await expect(modal).toContainText('+1,000');
    await expect(page.locator('.approved-global-header .sp-header-icon--wallet').first()).toBeVisible();
    await expect.poll(() => modal.evaluate(el => el.getAnimations({ subtree: true })
      .filter(a => a.effect instanceof KeyframeEffect && a.effect.target instanceof Element &&
        a.effect.target.matches('[data-survey-flight] > *') && a.effect.getTiming().duration === 1350).length)).toBe(9);
    await page.screenshot({ path: info.outputPath('survey-simulated-receipt.png') });
    await modal.getByRole('button', { name: 'Continue' }).click();
    await expect(modal).toHaveCount(0);
  });
}

// Manual wallet proof uses the same isolated account and write guard as the Hub.
if (process.env.HUB_LIVE_SESSION_FILE && process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  test('Diamond Wallet fits the screen and opens help, filters, Send and the store', async ({ page }, info) => {
    await page.goto('/hub/vip-membership');
    const open = page.getByRole('button', { name: 'Diamond Wallet', exact: true });
    const wallet = page.getByRole('dialog', { name: 'Diamond Wallet', exact: true });
    const action = (name: string) => wallet.getByRole('button', { name, exact: true });
    const readLedger = (filter: string) => page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === '/api/store/diamond-transactions' && url.searchParams.get('filter') === filter;
    });
    const first = readLedger('all');
    await open.click();
    const response = await first;
    expect(response.status()).toBe(200);
    const ledger = await response.json();
    expect(typeof ledger.balance).toBe('number');
    const hero = wallet.getByRole('region', { name: 'Wallet Overview' });
    await expect(hero.getByText(ledger.balance.toLocaleString('en-US'), { exact: true })).toBeVisible();
    await expect.poll(() => hero.locator('img').evaluateAll(images =>
      images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
    const geometry = await hero.evaluate(section => {
      const scroller = section.parentElement!;
      return {
        gap: section.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
        overflow: scroller.scrollWidth - scroller.clientWidth,
        buttonsFit: Array.from(section.querySelectorAll('button')).every(button =>
          button.offsetHeight >= 44 && button.offsetWidth >= 44 && button.offsetLeft + button.offsetWidth <= section.clientWidth),
      };
    });
    expect(geometry).toEqual({ gap: 0, overflow: 0, buttonsFit: true });
    await page.screenshot({ path: info.outputPath('diamond-wallet.png') });
    await action('Diamond Wallet Help').click();
    await expect(wallet.getByText('Using Your Wallet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(wallet.getByText('Using Your Wallet')).toBeHidden();
    await expect(wallet.getByRole('link', { name: 'World Hub Passport' })).toHaveAttribute('href', '/hub/daily-rewards?from=wallet');
    await action('Send Diamonds To A Friend').click();
    await expect(wallet.getByText('Recipient', { exact: true })).toBeVisible();
    await action('Send Diamonds To A Friend').click();
    await action('Stats').click();
    await expect(wallet.getByText('Total Earned', { exact: true }).first()).toBeVisible();
    await action('Stats').click();
    const search = wallet.getByLabel('Search Transactions');
    await search.fill('wallet-search-check');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    const date = wallet.getByLabel('Filter By Date Range');
    await date.selectOption({ index: 1 });
    await date.selectOption({ index: 0 });
    for (const [filter, label] of Object.entries({ purchase: 'Purchases', earned: 'Earned', spent: 'Spent', gifts: 'Gifts', refund: 'Refunds', all: 'All' })) {
      const result = readLedger(filter);
      const tab = wallet.getByRole('button', { name: new RegExp('^' + label + '( |$)') });
      await tab.click();
      expect((await result).status()).toBe(200);
      await expect(tab).toHaveAttribute('aria-pressed', 'true');
    }
    if (ledger.transactions.length) {
      await wallet.getByRole('listitem').first().getByRole('button').first().press('Enter');
      await expect(action('Copy Receipt')).toBeVisible();
    }
    await action('Close').click();
    await expect(wallet).toBeHidden();
    await open.click();
    await action('Buy Diamonds').click();
    await expect(wallet).toBeHidden();
    await expect(page.locator('iframe[title="Diamond Store"]')).toBeVisible();
  });
}

// December 30, 2026: a club member's visit was stamped, paid nothing, and the page never said a
// reward was waiting. The reward is answered here in the browser, so no account is paid or stamped.
test('a waiting daily reward is offered on the hub, and one tap claims it', async ({ page }, info) => {
  const asked: { action?: string }[] = [];
  const terms = { version: 4, streakDay: 3, ladder: [5, 5, 10, 10, 15, 15, 40], offer: 10, checkIn: null as unknown };
  const club = { date: '2026-12-31', day: 4, claimed: false, item: 'arena-royal', diamonds: 10 };
  const hub = { program: 'daily_v1', success: true, ok: true, lane: 'hub', date: club.date, day: 2, slot: 2, chapter: 1, claimed: true, receipt: { diamonds: 0 }, history: [], owned: [], equipped: [], terms, clubCheckIn: club };
  await page.route('**/api/rewards/daily-login**', route => {
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : { action: 'status' };
    asked.push(body);
    if (body.action !== 'claim') return route.fulfill({ json: hub });
    return route.fulfill({ json: { program: 'daily_v1', success: true, ok: true, clubCheckIn: { ...club, claimed: true }, terms: { ...terms, offer: 0, checkIn: { lane: 'arena', diamonds: 10, fundingReason: 'funded' } } } });
  });
  await openHub(page);
  const card = page.getByLabel("Today's Club Check-In");
  await expect(card).toContainText('Your Daily Reward Is Ready', { timeout: 30_000 });
  await expect(card).toContainText(/10 Diamonds\s*And Royal Dealer Button/);
  const claim = card.getByRole('button', { name: "Claim Today's Reward" });
  // The notice sits outside every page's own styles: on its first day it was drawn in a serif fallback.
  for (const words of [card, claim]) await expect(words).toHaveCSS('font-family', /^"?_*Inter/i);
  const box = (await claim.boundingBox())!;
  expect(box.x >= 0 && box.x + box.width <= page.viewportSize()!.width && box.height >= 44, 'the button is whole and big enough to tap').toBe(true);
  await page.screenshot({ path: info.outputPath('daily-reward.png') });
  await claim.click();
  await expect(card).toContainText('Claimed For Today');
  expect(asked.filter(body => body.action === 'claim')).toEqual([{ action: 'claim', lane: 'arena', date: club.date, item: club.item }]);
});

// The Arena's own claim, on the published page with this player's real status. The claim is
// answered here in the browser, so nothing is claimed, paid or worn for the account.
test('a waiting daily reward is claimed on the Poker Arena page', async ({ page }, info) => {
  const asked: { p_action: string; p_lane: string; p_item?: string }[] = [];
  let now: Record<string, unknown> & { date: string; day: number; choices: string[]; owned: string[] };
  await page.route('**/rest/v1/rpc/sp_daily_rewards_v1**', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const body = route.request().postDataJSON();
    if (body.p_lane !== 'arena') return body.p_action === 'status' ? route.fallback() : route.abort();
    asked.push(body);
    if (body.p_action === 'claim') {
      now = { ...now, claimed: true, choices: [], owned: [...now.owned, body.p_item], receipt: { date: now.date, day: now.day, items: [body.p_item], diamonds: 0 } };
      return route.fulfill({ json: now });
    }
    if (body.p_action !== 'status') return route.abort();
    if (now) return route.fulfill({ json: now });
    const answer = await route.fetch();
    const real = await answer.json();
    expect(real.program, 'the published page is on the daily program').toBe('daily_v1');
    // Every four hours, so the first run after midnight also proves a new month and a new year.
    expect(real.date, 'the reward date is today in Chicago').toBe(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }));
    expect(Date.parse(real.resetAt), 'the next claim is ahead').toBeGreaterThan(Date.now());
    now = { ...real, eligible: true, claimed: false, receipt: null, choices: real.choices?.length ? real.choices : [real.calendar.items[real.calendar.slot - 1]] };
    return route.fulfill({ json: now });
  });
  // The terms are answered here, as in the Promotions check: the test player never signs them.
  await page.route(url => readsTheTerms(url.href), async route => {
    const answer = await route.fetch();
    return route.fulfill({ response: answer, json: pastTheTerms(await answer.json()) });
  });
  await page.goto('/hub/club-arena/bonuses');
  const claim = page.getByRole('button', { name: 'Claim Today\u2019s Reward' }).first();
  // The welcome screen is on each new browser. It is answered as in the Promotions and VIP menu checks.
  await page.addLocatorHandler(page.getByRole('button', { name: 'Enter Poker Arena' }), async enter => {
    await page.getByRole('checkbox', { name: 'I Understand And Agree To These Terms' }).click();
    await enter.click();
  });
  await expect(claim).toBeEnabled({ timeout: 45_000 });
  // Read from the real server for this player: club goals, streak marks and reminders.
  await expect(page.getByRole('region', { name: 'Club Goals And Streak Marks' })).toBeVisible();
  await expect(page.getByText('Club Goals Are Unavailable')).toHaveCount(0);
  await claim.click({ trial: true });
  await page.screenshot({ path: info.outputPath('arena-reward.png') });
  await claim.click();
  await expect(page.getByRole('button', { name: /^Claimed/ }).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('arena-claimed.png') });
  expect(asked.filter(body => body.p_action === 'claim').map(({ p_lane, p_item }) => ({ p_lane, p_item }))).toEqual([{ p_lane: 'arena', p_item: now!.owned.at(-1) }]);
});
