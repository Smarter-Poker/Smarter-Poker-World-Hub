// Every Home Games page on the narrowest phone, 320 pixels wide: no sideways
// scroll, and every button a person needs is whole, on the screen, reachable
// and at least 44 pixels tall. Pages are filled from the in-memory room
// (e2e/fixtures/homeGamesRoom.ts), so they are measured with a real lineup in
// them, not an empty state.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ANA, BEN, GAME_ID, GROUP_ID, HOST, HomeGamesRoom, PUBLIC_SLUG, called, type Person } from './fixtures/homeGamesRoom';

test.describe.configure({ timeout: 90_000 });
const WIDTH = 320;

let context: BrowserContext | undefined;
let room: HomeGamesRoom;
test.beforeEach(() => { room = new HomeGamesRoom(); room.reserve(ANA, 2); room.reserve(BEN, 4); });
test.afterEach(async () => { await context?.close(); context = undefined; await room.close(); });

async function open(browser: import('@playwright/test').Browser, baseURL: string, person: Person | null, path: string) {
  context = await browser.newContext({ viewport: { width: WIDTH, height: 640 }, serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  const page = await room.attach(context, person, baseURL);
  const response = await page.goto(path);
  expect(response?.status(), `${path} answers`).toBe(200);
  return page;
}

async function noSidewaysScroll(page: Page, where: string) {
  const result = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    // Content wider than the page inside a clipping wrapper does not scroll,
    // it is cut off. Name whatever text or control sticks out either way.
    // Rows that scroll sideways on purpose are left out.
    const scroller = (el: Element | null): boolean => !!el && el !== document.body && el !== document.documentElement
      && (/(auto|scroll)/.test(getComputedStyle(el).overflowX) || scroller(el.parentElement));
    const out = [...document.querySelectorAll('main :is(h1,h2,h3,p,a,button,input,select,textarea,label,summary,li), [role=dialog] :is(h2,p,button)')].filter((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.opacity !== '0' && (box.left < -0.5 || box.right > clientWidth + 0.5) && !scroller(el.parentElement);
    }).map((el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}" ${Math.round(el.getBoundingClientRect().left)}-${Math.round(el.getBoundingClientRect().right)}`);
    return { scrollWidth, clientWidth, out };
  });
  expect(result.clientWidth, `${where} is measured at ${WIDTH} pixels`).toBeLessThanOrEqual(WIDTH);
  expect(result.scrollWidth, `${where} scrolls sideways`).toBeLessThanOrEqual(result.clientWidth);
  expect(result.out, `${where} has content past the edge of the screen`).toEqual([]);
}

/** Whole, inside the screen, on top of everything else, and 44 pixels tall. */
async function usable(target: Locator, where: string) {
  await expect(target, where).toBeVisible();
  // The bottom bar slides off as the page scrolls, so the first reading can
  // catch it passing over the button. A button that stays covered still fails.
  await expect(async () => {
    const result = await target.evaluate((el) => {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const box = el.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const points = [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5]].map(([x, y]) => document.elementFromPoint(box.left + box.width * x, box.top + box.height * y));
      return {
        height: Math.round(box.height * 10) / 10,
        insideTheScreen: box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= window.innerHeight,
        onTop: points.every((hit) => !!hit && (el.contains(hit) || hit.contains(el))),
      };
    });
    expect(result, where).toEqual({ height: expect.any(Number), insideTheScreen: true, onTop: true });
    expect(result.height, `${where} is tall enough to tap`).toBeGreaterThanOrEqual(44);
  }).toPass({ timeout: 5_000 });
}

async function buttons(scope: Page | Locator, names: string[], where: string) {
  for (const name of names) await usable(scope.getByRole('button', { name: called(name) }).first(), `${where}: ${name}`);
}

const lineup = (page: Page) => page.getByRole('region', { name: 'Game Lineup' });

test('the public page', async ({ browser, baseURL }) => {
  await room.publish();
  for (const person of [null, ANA]) {
    const who = person ? 'signed in' : 'signed out';
    const page = await open(browser, baseURL!, person, `/hub/home-games/${PUBLIC_SLUG}`);
    await expect(page.getByRole('heading', { name: called('Upcoming Games') })).toBeVisible();
    await noSidewaysScroll(page, `the public page, ${who}`);
    await buttons(page.getByRole('main'), ['Join Group', 'Message Host', 'Share', 'Copy Link', 'View Details', 'Pick a seat at Friday Night Holdem'], `the public page, ${who}`);
    if (person) {
      await page.getByRole('button', { name: called('Pick a seat at Friday Night Holdem') }).click();
      const dialog = page.getByRole('dialog');
      await buttons(dialog, ['Request a Seat', 'Close'], 'the seat request');
      await noSidewaysScroll(page, 'the seat request');
      await dialog.getByRole('button', { name: called('Close') }).click();
      await expect(dialog).toHaveCount(0);
    }
    await context!.close();
  }
});

test('my poker nights and the lineup', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, ANA, '/hub/my-poker-nights');
  await expect(page.getByRole('heading', { name: called('Friday Night Holdem') })).toBeVisible();
  await noSidewaysScroll(page, 'My Poker Nights');
  await buttons(page.getByRole('main'), ['View Table', 'Get Directions', 'I’m On My Way', 'Refresh Schedule', 'Ticket And Check-In'], 'My Poker Nights');

  await page.getByRole('button', { name: called('Ticket And Check-In') }).click();
  await expect(lineup(page).getByRole('group', { name: /^Table 1 Seats/i })).toBeVisible();
  await noSidewaysScroll(page, 'the lineup map');
  await buttons(lineup(page), ['Refresh', 'Compact Seat List', 'Check In', 'Running Late', 'Not Coming', 'Manage My Seat'], 'the lineup');
  // Every chair is whole and can be tapped, all the way around the table.
  const chairs = lineup(page).getByRole('group', { name: /^Table 1 Seats/i }).getByRole('button');
  await expect(chairs).toHaveCount(room.capacity);
  for (let n = 0; n < room.capacity; n += 1) await usable(chairs.nth(n), `seat ${n + 1} on the lineup map`);

  await lineup(page).getByRole('button', { name: called('Compact Seat List') }).click();
  await expect(lineup(page).getByRole('listitem').filter({ hasText: 'Seat 9' })).toBeVisible();
  await noSidewaysScroll(page, 'the compact seat list');
});

test('a player picking a seat', async ({ browser, baseURL }) => {
  room = new HomeGamesRoom();
  const page = await open(browser, baseURL!, ANA, '/hub/my-poker-nights');
  await page.getByRole('button', { name: called('RSVP And Pick A Seat') }).click();
  await lineup(page).getByRole('button', { name: /^Seat 5, Open/i }).click();
  await buttons(page.getByRole('dialog'), ['Lock It Up'], 'the seat confirmation');
  await noSidewaysScroll(page, 'the seat confirmation');
});

test('the game desk', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, `/hub/commander/home-games/${GROUP_ID}/manage?tab=night&lineupEvent=${GAME_ID}`);
  const desk = page.getByRole('region', { name: 'Game Night Mode' });
  await expect(lineup(page).getByRole('group', { name: /^Table 1 Seats/i })).toBeVisible();
  await noSidewaysScroll(page, 'the game desk');
  await buttons(desk, ['Refresh Details', 'Low Light', 'Start Game', 'Message Everyone', 'Manage Seating', 'Cancel Game', 'Contact Waitlist', 'Arrival, Feedback And Game Chat'], 'the game desk');

  // The host's seat controls with one player's row open: the buttons used all night.
  await lineup(page).getByText('Host Seat Controls', { exact: true }).click();
  await lineup(page).locator('summary').filter({ hasText: 'Table 1 · Seat 2 · Ana Rivers' }).click();
  await noSidewaysScroll(page, 'the host seat controls');
  await buttons(lineup(page), ['Check In Player', 'Move Player', 'Release Seat', 'Open Table', 'Save Seat Rules', 'Open TV Mode'], 'the host seat controls');

  // Every section of the desk open at once.
  await desk.evaluate((el) => el.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await noSidewaysScroll(page, 'the game desk with every section open');
});

test('the host manage page', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, `/hub/commander/home-games/${GROUP_ID}/manage`);
  const main = page.getByRole('main').last();
  await expect(page.getByRole('heading', { name: called('Manage Group') })).toBeVisible();
  await usable(page.getByRole('button', { name: called('Schedule Game') }).first(), 'the manage page: Schedule Game');
  const tabs = ['Game Night Mode', 'Upcoming Games', 'Tournaments', 'Game Planner', `Members (3)`, 'Audience', 'Finances', 'Settings'];
  for (const name of tabs) {
    const tab = page.getByRole('button', { name: called(name) }).or(page.getByRole('tab', { name: called(name) })).first();
    await usable(tab, `the manage page tab ${name}`);
    await tab.click();
    await expect(main).not.toHaveText('');
    await noSidewaysScroll(page, `the manage page, ${name}`);
    if (name === 'Upcoming Games') {
      await buttons(page, ['Manage RSVPs'], 'the manage page');
      // The day and time the host set, not midnight UTC read in America.
      const day = new Date(`${room.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
      await expect(main.getByText(day, { exact: true })).toBeVisible();
      await expect(main.getByText('7:00 PM', { exact: true })).toBeVisible();
    }
    if (name === 'Game Planner') await expect(main.getByText('House Rules And Welcome')).toBeVisible();
    if (name === 'Tournaments') await buttons(page, ['Add Tournament', 'Schedule A Tournament'], 'the manage page');
  }
  await page.getByRole('button', { name: called('Schedule Game') }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Date', { exact: true }).fill(room.date);
  await buttons(dialog, ['Schedule Game', 'Close Schedule Dialog'], 'the schedule dialog');
  await noSidewaysScroll(page, 'the schedule dialog');
});

test('the create page, every step', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games/create');
  // Typed once: what a host types must never need typing again.
  await page.getByPlaceholder('Friday Night Poker Club').fill('Fixture Home Game');
  for (const [i, name] of ['Name', 'Describe', 'Schedule', 'Privacy', 'Invite', 'Ready'].entries()) {
    await expect(page.getByText(`Step ${i + 1} Of 6 · ${name}`, { exact: true })).toBeVisible();
    await noSidewaysScroll(page, `create, step ${name}`);
    if (name !== 'Name') await usable(page.getByRole('main').getByRole('button', { name: called('Back') }), `create, step ${name}: Back`);
    if (name === 'Ready') break;
    const next = page.getByRole('button', { name: called('Continue') });
    await usable(next, `create, step ${name}: Continue`);
    await next.click();
  }
  await usable(page.getByRole('button', { name: /^(Upload Logo First|Launch)$/i }), 'create, step Ready: the last button');
});

// 2026-12-18: the form was rebuilt empty the moment the page learned who the
// host was, so a name typed on a slow phone disappeared.
test('a game name typed before the page finishes loading is kept', async ({ browser, baseURL }) => {
  context = await browser.newContext({ viewport: { width: WIDTH, height: 640 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await room.attach(context, HOST, baseURL!);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/_next\/static\/.*\.js/, async (route) => { await held; await route.continue(); });
  await page.goto('/hub/commander/home-games/create', { waitUntil: 'commit' });
  const name = page.getByPlaceholder('Friday Night Poker Club');
  await name.fill('Typed On A Slow Phone');
  await expect(page.getByText(/^Drafts Save On This Device/)).toHaveCount(0);
  release();
  await expect(page.getByText(/^Drafts Save On This Device/)).toBeVisible();
  await expect(name).toHaveValue('Typed On A Slow Phone');
  await page.getByRole('button', { name: called('Continue') }).click();
  await expect(page.getByText('Step 2 Of 6 · Describe', { exact: true })).toBeVisible();
});

test('signing in keeps what the host typed, and signing out clears it', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games/create');
  const name = page.getByPlaceholder('Friday Night Poker Club');
  const signedIn = page.getByText(/^Drafts Save On This Device/);
  await expect(signedIn).toBeVisible();
  const session = await page.evaluate(() => localStorage.getItem('smarter-poker-auth'));
  const become = (value: string | null) => page.evaluate((next) => {
    if (next) localStorage.setItem('smarter-poker-auth', next); else localStorage.removeItem('smarter-poker-auth');
    window.dispatchEvent(new StorageEvent('storage', { key: 'smarter-poker-auth' }));
  }, value);

  await name.fill('Private To The Host');
  await become(null);
  await expect(signedIn).toHaveCount(0);
  await expect(name).toHaveValue('');

  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('home-game-setup')).forEach((k) => localStorage.removeItem(k)));
  await name.pressSequentially('Friday ');
  await become(session);
  await expect(signedIn).toBeVisible();
  await expect(name).toBeFocused();
  await page.keyboard.type('Night');
  await expect(name).toHaveValue('Friday Night');
  await expect(page.getByRole('button', { name: called('Continue') })).toBeEnabled();
});

test('the host guide', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, null, '/hub/home-games/host-guide');
  await expect(page.getByRole('heading', { name: called('Common Questions') })).toBeVisible();
  await noSidewaysScroll(page, 'the host guide');
  for (const name of ['Host A Game', 'Find Home Games By State']) await usable(page.getByRole('main').getByRole('link', { name: called(name) }), `the host guide: ${name}`);
});

// Exercise all nine host calls through their actual lazy tabs. Keep the writes
// in the private room, including both destructive confirmations and Messenger.
const managePath = `/hub/commander/home-games/${GROUP_ID}/manage`;
const hostApi = '/api/commander/home-games';
const groupApi = `${hostApi}/groups/${GROUP_ID}`;
const memberId = '88888888-8888-4888-8888-888888888888';
const otherGame = '77777777-7777-4777-8777-777777777777';

async function hostPhone(browser: import('@playwright/test').Browser, baseURL: string) {
  context = await browser.newContext({ viewport: { width: WIDTH, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  return room.attach(context, HOST, baseURL);
}

test('host actions: settings save, member approval, removal, message and group deletion', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const writes: unknown[] = [];
  let status = 'pending';
  const member = () => ({ id: memberId, user_id: ANA.id, profiles: { display_name: ANA.name }, role: 'member', status, joined_at: room.date });
  await page.route(`**${groupApi}**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(groupApi.length);
    const method = request.method();
    if (method === 'GET') {
      if (path !== '/members') return route.fallback();
      return route.fulfill({ json: { members: status === 'removed' ? [] : [member()] } });
    }
    writes.push([method, path, request.postDataJSON()]);
    if (method === 'PUT' && path === '/members') {
      status = 'approved';
      return route.fulfill({ json: { member: member() } });
    }
    if (method === 'DELETE' && path === '/members') status = 'removed';
    if (path === '/dm-player') {
      // A rejection must leave the host on the same screen even with a URL.
      return route.fulfill({ status: 403, json: { success: true, dm_url: '/hub/messenger?conversation=blocked', error: 'Message Refused' } });
    }
    if (method === 'PATCH') return route.fulfill({ json: { success: true, group: { id: GROUP_ID, name: 'Friday Club' } } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(managePath + '?tab=members');
  const button = (name: string) => page.getByRole('button', { name: called(name) });
  await usable(button('Approve ' + ANA.name), 'approve the pending player');
  await button('Approve ' + ANA.name).click();
  await expect(button('Remove ' + ANA.name)).toBeVisible();
  await button('Message ' + ANA.name).click();
  await expect(page.getByText('Message Refused').first()).toBeVisible();
  await button('Remove ' + ANA.name).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: called('Remove Member') }).click();
  await expect(button('Message ' + ANA.name)).toHaveCount(0);
  await button('Settings').click();
  const name = page.getByLabel('Group Name', { exact: true });
  await name.fill('Friday Club ');
  await name.blur();
  await expect(name).toHaveValue('Friday Club');
  await noSidewaysScroll(page, 'host settings');
  await button('Delete Group').click();
  expect(writes).toHaveLength(4);
  await dialog.getByRole('button', { name: called('Delete Group') }).click();
  await expect(page).toHaveURL(/\/hub\/commander\/home-games$/);
  expect(writes).toEqual([
    ['PUT', '/members', { member_id: memberId, action: 'approve' }],
    ['POST', '/dm-player', { target_user_id: ANA.id }],
    ['DELETE', '/members', { member_id: memberId }],
    ['PATCH', '', { name: 'Friday Club ' }],
    ['DELETE', '', null],
  ]);
});

test('host actions: schedule a game, retry an unreadable RSVP list, approve and delete', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const game = { id: GAME_ID, group_id: GROUP_ID, title: 'Sunday Cash', scheduled_date: room.date, start_time: '19:00', max_players: 9, format: 'cash' };
  let exists = false;
  let reads = 0;
  let reply = 'pending';
  const writes: unknown[] = [];
  await page.route(`**${hostApi}/**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(hostApi.length);
    const method = request.method();
    if (method !== 'GET') writes.push([method, path, request.postDataJSON()]);
    if (method === 'POST' && path === '/events') {
      exists = true;
      return route.fulfill({ status: 201, json: { event: game } });
    }
    if (method === 'DELETE' && path === '/events/' + GAME_ID) {
      exists = false;
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/events') return route.fulfill({ json: { events: exists ? [game] : [] } });
    if (path === '/rsvps/' + memberId && method === 'PATCH') {
      reply = request.postDataJSON().status;
      return route.fulfill({ json: { success: true } });
    }
    if (path === '/events/' + GAME_ID + '/rsvp') {
      if (++reads === 1) return route.fulfill({ json: { error: 'Unavailable' } });
      return route.fulfill({ json: { rsvps: [{ id: memberId, user_id: ANA.id, player_name: ANA.name, status: reply }] } });
    }
    return route.fallback();
  });
  await page.goto(managePath + '?tab=constructor');
  await expect(page.getByText('No Games Scheduled')).toBeVisible();
  await page.getByRole('button', { name: called('Schedule A Game') }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Game Name').fill(game.title);
  await dialog.getByLabel('Date', { exact: true }).fill(room.date);
  await usable(dialog.getByLabel(/^Time /), 'room time');
  await dialog.getByRole('button', { name: called('Schedule Game') }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: called('Manage RSVPs') }).click();
  await expect(page.getByText('Could Not Load RSVPs')).toBeVisible();
  await page.getByRole('alert').getByText('Try Again').click();
  await usable(page.getByTitle('Approve', { exact: true }), 'host approval');
  await noSidewaysScroll(page, 'populated RSVP manager');
  await page.getByTitle('Approve', { exact: true }).click();
  await expect(page.getByTitle('Remove', { exact: true })).toBeVisible();
  expect(reads).toBe(3);
  await page.getByRole('button', { name: /^Delete Game Scheduled For/i }).click();
  expect(writes).toHaveLength(2);
  await dialog.getByRole('button', { name: called('Delete Game') }).click();
  await expect(page.getByText('No Games Scheduled')).toBeVisible();
  expect(writes).toEqual([
    ['POST', '/events', expect.objectContaining({ group_id: GROUP_ID, title: game.title, scheduled_date: room.date, start_time: '19:00' })],
    ['PATCH', '/rsvps/' + memberId, { status: 'yes' }],
    ['DELETE', '/events/' + GAME_ID, null],
  ]);
});

test('host actions: switching games retires a slow RSVP read', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const events = [GAME_ID, otherGame].map((id, index) => ({
    id, group_id: GROUP_ID, title: 'Game ' + index, scheduled_date: room.date, start_time: index ? '21:00' : '19:00', max_players: 9, format: 'cash',
  }));
  await page.route(`**${hostApi}/events?**`, route => route.fulfill({ json: { events } }));
  let release!: () => void;
  const firstRead = new Promise<void>(resolve => { release = resolve; });
  let answered = false;
  await page.route(`**${hostApi}/events/*/rsvp`, async route => {
    const first = route.request().url().includes(GAME_ID);
    if (first) await firstRead;
    const player = first ? ANA : BEN;
    await route.fulfill({ json: { rsvps: [{ id: player.id, player_name: player.name, status: 'pending' }] } });
    if (first) answered = true;
  });
  await page.goto(managePath);
  const buttons = page.getByRole('button', { name: called('Manage RSVPs') });
  await expect(buttons).toHaveCount(2);
  const started = page.waitForRequest(`**/events/${GAME_ID}/rsvp`);
  try {
    await buttons.first().click();
    await started;
    await buttons.click();
    await expect(page.getByRole('region', { name: 'Event RSVPs' })).toContainText(BEN.name);
  } finally { release(); }
  await expect.poll(() => answered).toBe(true);
  await expect(page.getByRole('region', { name: 'Event RSVPs' })).not.toContainText(ANA.name);
  await expect(page.getByRole('region', { name: 'Event RSVPs' })).toContainText(BEN.name);
});

test('host actions: roster values, message and remove fit without a horizontal scroller', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const display = 'LongestPlayerAliasOnTheSmallestPhone';
  await page.route(`**${groupApi}/roster`, route => route.fulfill({ json: { success: true, roster: [
    { member_id: memberId, display_name: display, role: 'member', user_id: ANA.id, can_remove: true, status: 'approved', notifications_enabled: false },
  ] } }));
  await page.goto(`/hub/commander/home-games/${GROUP_ID}/roster`);
  const table = page.getByRole('table', { name: 'Group Roster' });
  await expect(table).toContainText(display);
  await expect(table).toContainText('OFF');
  await noSidewaysScroll(page, 'the roster');
  await buttons(table, ['Message ' + display, 'Remove ' + display], 'the roster');
  for (const width of [WIDTH, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    const clipped = await table.evaluate(el => [el.parentElement!, el, ...el.querySelectorAll('td, th, button')].some(node =>
      node.scrollWidth > node.clientWidth + 1 || node.getBoundingClientRect().right > innerWidth + 1));
    expect(clipped, 'roster at ' + width).toBe(false);
  }
});

test('host actions: unavailable group data never unlocks management', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  await page.route(`**${groupApi}`, route => route.fulfill({ status: 403, json: { success: false } }));
  await page.goto(managePath + '?tab=events&action=schedule');
  await expect(page.getByText('Could Not Verify Group Access')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Manage Group Sections' })).toHaveCount(0);
  await page.unroute(`**${groupApi}`);
  await page.getByRole('button', { name: called('Try Again') }).click();
  await expect(page.getByRole('dialog').getByLabel('Date', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: called('Tournaments') }).click();
  await page.getByRole('button', { name: called('Add Tournament') }).click();
  const editor = page.getByRole('dialog');
  await usable(editor.getByRole('button', { name: called('Close Tournament Editor') }), 'tournament editor close');
  await noSidewaysScroll(page, 'tournament editor');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
});

test('host actions: an approved message opens the returned conversation without sending', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const target = '/hub/messenger?conversation=' + memberId;
  const calls: unknown[] = [];
  await page.route(`**${groupApi}/dm-player`, route => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true, dm_url: target } });
  });
  await page.goto(managePath + '?tab=members');
  await page.getByRole('button', { name: called('Message ' + ANA.name) }).click();
  await expect(page).toHaveURL(new URL(target, baseURL).href);
  expect(calls).toEqual([{ target_user_id: ANA.id }]);
});

test('home games navigation: find a game, open the code dialog and return from group sharing', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games');
  const tabs = page.locator('.cmd-home-games-tabs');
  for (const name of ['Discover', 'Calendar', 'My Games']) {
    const button = tabs.getByRole('button', { name: called(name) });
    await usable(button, name);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs.locator('[aria-pressed=true]')).toHaveCount(1);
    await noSidewaysScroll(page, name);
  }
  const join = page.getByRole('button', { name: called('Join By Code') }).first();
  await join.click();
  const dialog = page.getByRole('dialog');
  const code = dialog.getByLabel('Invite Or Club Code');
  await code.fill('fixture1');
  await expect(code).toHaveValue('FIXTURE1');
  await noSidewaysScroll(page, 'join by code');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.goto(`/hub/commander/home-games/${GROUP_ID}`);
  const share = page.getByRole('button', { name: 'Share Home Game' });
  await usable(share, 'share this game');
  await share.click();
  await expect(dialog).toContainText('FIXTURE1');
  await buttons(dialog, ['Copy Club Code', 'Close Share Dialog'], 'share');
  await noSidewaysScroll(page, 'group sharing');
  await dialog.getByRole('button', { name: 'Close Share Dialog' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Manage Home Game' }).click();
  await expect(page.getByRole('navigation', { name: 'Manage Group Sections' })).toBeVisible();
});

test('home games navigation: all public host dashboard sections fit at phone width', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, `/hub/home-games/${PUBLIC_SLUG}/dashboard`);
  const tabs = page.getByRole('tablist', { name: 'Host Dashboard Sections' }).getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for (const tab of await tabs.all()) {
    const name = await tab.innerText();
    await usable(tab, 'host dashboard ' + name);
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).not.toBeEmpty();
    if (name === 'Members') await expect(page.getByRole('tabpanel')).toContainText(ANA.name);
    await noSidewaysScroll(page, 'host dashboard ' + name);
  }
});
