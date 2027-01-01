// Every Home Games page on the narrowest phone, 320 pixels wide: no sideways
// scroll, and every button a person needs is whole, on the screen, reachable
// and at least 44 pixels tall. Pages are filled from the in-memory room
// (e2e/fixtures/homeGamesRoom.ts), so they are measured with a real lineup in
// them, not an empty state.
import { expect as playwrightExpect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ANA, BEN, GAME_ID, GROUP_ID, HOST, HomeGamesRoom, PUBLIC_SLUG, ZONE, called, type Person } from './fixtures/homeGamesRoom';

test.describe.configure({ timeout: 90_000 });
// Two browsers and the server share one machine here. Four of 218 runs failed
// on Playwright's five seconds while the screenshot already showed the right
// page (2026-12-25 to 27), so a state gets fifteen. What is asked is unchanged.
const SETTLE = 15_000;
const expect = playwrightExpect.configure({ timeout: SETTLE });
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
  }).toPass({ timeout: SETTLE });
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
  await buttons(page.getByRole('main'), ['View Table', 'Game Planner', 'I’m On My Way', 'Refresh Schedule', 'Ticket And Check-In'], 'My Poker Nights');

  await expect(page.getByRole('link', { name: called('Contact Host') })).toHaveAttribute('href', /messenger\?recipientId=/);
  await expect(page.getByRole('button', { name: /Directions/i })).toHaveCount(0);
  await page.getByRole('button', { name: called('Ticket And Check-In') }).click();
  await expect(lineup(page).getByRole('group', { name: /^Table 1 Seats/i })).toBeVisible();
  await noSidewaysScroll(page, 'the lineup map');
  await buttons(lineup(page), ['Refresh', 'Compact Seat List', 'Running Late', 'Not Coming', 'Manage My Seat'], 'the lineup');
  // The game is two days away, so I'm Here is not offered yet.
  await expect(lineup(page).getByText('Check In Opens Two Hours Before The Game.')).toBeVisible();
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
  // The page above can still be moving when the tap lands, and a missed tap leaves the
  // row shut for good (2026-12-30). Tap until it is open, as a person does.
  const ana = lineup(page).locator('summary').filter({ hasText: 'Table 1 · Seat 2 · Ana Rivers' });
  const anaIsOpen = () => ana.evaluate((el) => (el.parentElement as HTMLDetailsElement).open);
  await expect(async () => {
    if (!(await anaIsOpen())) await ana.click();
    expect(await anaIsOpen()).toBe(true);
  }).toPass({ timeout: SETTLE });
  await noSidewaysScroll(page, 'the host seat controls');
  await buttons(lineup(page), ['Check In Player', 'Move Player', 'Release Seat', 'Open Table', 'Save Seat Rules', 'Open TV Mode'], 'the host seat controls');

  // Every section of the desk open at once.
  await desk.evaluate((el) => el.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await noSidewaysScroll(page, 'the game desk with every section open');
});

test('the review reminder lands on the form, and the stars given are the stars sent', async ({ browser, baseURL }) => {
  const past = '77777777-7777-4777-8777-777777777777';
  context = await browser.newContext({ viewport: { width: WIDTH, height: 640 }, serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  const page = await room.attach(context, ANA, baseURL!);
  await page.route('**/api/commander/home-games/events?**', route => route.fulfill({ json: { success: true, events: [
    { id: past, group_id: GROUP_ID, host_id: HOST.id, title: 'Friday Night Holdem', scheduled_date: '2026-01-02', start_time: '19:00', status: 'completed', format: 'cash', max_players: 9, my_rsvp: { response: 'yes' } }] } }));
  let sent: unknown;
  await page.route('**/events/*/reviews', route => {
    if (route.request().method() === 'POST') { sent = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { success: true } }); }
    return route.fulfill({ json: { success: true, data: { reviews: [], average_rating: 0, total_reviews: 0 } } });
  });
  await page.goto(`/hub/commander/home-games/${GROUP_ID}?review=${past}`);
  await expect(page.getByRole('heading', { name: called('Leave A Review') })).toBeInViewport();
  for (const name of ['Overall 4 Stars', 'Game Quality 5 Stars', 'Location 1 Star']) {
    await usable(page.getByRole('button', { name: called(name) }), name);
    await page.getByRole('button', { name: called(name) }).click();
  }
  await noSidewaysScroll(page, 'the review form');
  await page.getByRole('button', { name: called('Submit Review') }).click();
  await expect(page.getByRole('heading', { name: called('Leave A Review') })).toHaveCount(0);
  expect(sent).toEqual({ rating: 4, game_quality: 5, location_rating: 1 });
});

test('the host manage page', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, `/hub/commander/home-games/${GROUP_ID}/manage`);
  const main = page.getByRole('main').last();
  await expect(page.getByRole('heading', { name: called('Manage Group') })).toBeVisible();
  await usable(page.getByRole('button', { name: called('Schedule Game') }).first(), 'the manage page: Schedule Game');
  const tabs = ['Game Night Mode', 'Upcoming Games', 'Tournaments', 'Game Planner', `Members (3)`, 'Audience', 'Settings'];
  for (const name of tabs) {
    // Audience carries its count in the name once somebody has saved the game.
    const label = name === 'Audience' ? /^Audience/i : called(name);
    const tab = page.getByRole('button', { name: label }).or(page.getByRole('tab', { name: label })).first();
    await usable(tab, `the manage page tab ${name}`);
    await tab.click();
    await expect(main).not.toHaveText('');
    // Do not measure the loading placeholder in place of a lazy tab.
    await expect(main.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 15000 });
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

test('the host can review one pasted game and apply selected settings without saving the invite', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games/create');
  await expect(page.getByText(/^Drafts Save On This Device/)).toBeVisible();
  await page.getByPlaceholder('Friday Night Poker Club').fill('Fixture Host');
  await page.getByRole('button', { name: called('Paste Your Ad Or Import A File') }).click();
  const input = page.getByLabel('Paste Your Ad');
  const review = page.getByRole('button', { name: called('Review Details') });
  await input.fill('PLO 234 W 2nd Ave');
  await review.click();
  await expect(page.getByText(/Left Out Of Your Listing: Address Wording/)).toBeVisible();
  await input.fill('Every Sunday at 8 PM $2/$4 PLO 8-max. Private marker XYZ314.');
  await review.click();
  const apply = page.getByRole('button', { name: called('Use Selected Settings') });
  // What the ad says starts checked. The host keeps only the player limit.
  for (const name of [/^Game.*PLO/, /^Blinds/, /^Every Sunday/, /^Start Time/, /^Description/]) await page.getByRole('checkbox', { name }).uncheck();
  await expect(page.getByRole('checkbox', { name: /Player Limit.*8/ })).toBeChecked();
  await noSidewaysScroll(page, 'review imported game');
  await usable(apply, 'apply imported game');
  await apply.click();
  await expect(input).toHaveCount(0);
  await expect(page.getByPlaceholder('Friday Night Poker Club')).toHaveValue('Fixture Host');
  await page.getByRole('button', { name: called('Continue') }).click();
  await expect(page.getByLabel('Max Players')).toHaveValue('8');
  const draft = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('home-game-setup:')).map(k => localStorage.getItem(k)));
  expect(draft).toHaveLength(1);
  expect(draft[0]).not.toContain('XYZ314');
  expect(JSON.parse(draft[0]!).fields).toMatchObject({ max_players: 8, game_type: 'nlhe', recurring: false, visibility: 'private' });
});

test('host calendar import clears prior selections and proposes only the chosen event', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games/create');
  await expect(page.getByText(/^Drafts Save On This Device/)).toBeVisible();
  await page.getByRole('button', { name: called('Paste Your Ad Or Import A File') }).click();
  const picker = page.getByLabel('Flyer, Calendar Or List File');
  await picker.setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') });
  await expect(page.getByText(/^Choose A JPG/)).toBeVisible();
  const source = ['BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'SUMMARY:NLH $1/$2', 'LOCATION:XYZ314', 'DTSTART:20990101T213000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:PLO $2/$4', 'DTSTART;TZID=America/Chicago:20990105T191500', 'DESCRIPTION:Contact XYZ314', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  await picker.setInputFiles({ name: 'events.ics', mimeType: 'text/calendar', buffer: Buffer.from(source) });
  const select = page.getByLabel('Choose One Calendar Event');
  await select.selectOption('0');
  await page.getByRole('checkbox', { name: /Game.*NLH/ }).check();
  await select.selectOption('1');
  const apply = page.getByRole('button', { name: called('Use Selected Settings') });
  await expect(apply).toBeDisabled();
  await page.getByRole('checkbox', { name: /Game.*PLO/ }).check();
  await page.getByRole('checkbox', { name: /First Game And Room Zone/ }).check();
  await noSidewaysScroll(page, 'review calendar');
  await usable(apply, 'apply calendar');
  await apply.click();
  await expect(page.getByText(/^Applied To Setup/)).toBeVisible();
  const draft = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('home-game-setup:')).map(k => localStorage.getItem(k)));
  expect(draft).toHaveLength(1);
  expect(draft[0]).not.toContain('XYZ314');
  expect(JSON.parse(draft[0]!).fields).toMatchObject({ game_type: 'plo', first_date: '2099-01-05', start_time: '19:15', timezone: 'America/Chicago', visibility: 'private' });
});

test('host list import proposes one game and Undo puts the earlier setup back', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, HOST, '/hub/commander/home-games/create');
  await expect(page.getByText(/^Drafts Save On This Device/)).toBeVisible();
  await page.getByRole('button', { name: called('Paste Your Ad Or Import A File') }).click();
  await page.getByLabel('Flyer, Calendar Or List File').setInputFiles({ name: 'games.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Game,Stakes,Max Players\nPLO,$2/$4,8\n') });
  await page.getByLabel('Choose One Game From The List').selectOption('0');
  await page.getByRole('checkbox', { name: /Game.*PLO/ }).check();
  await noSidewaysScroll(page, 'review list');
  await page.getByRole('button', { name: called('Use Selected Settings') }).click();
  const saved = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('home-game-setup:')).map(k => JSON.parse(localStorage.getItem(k)!).fields.game_type));
  await expect.poll(saved).toEqual(['plo']);
  const undo = page.getByRole('button', { name: called('Undo Import') });
  await usable(undo, 'undo import');
  await undo.click();
  await expect(page.getByText(/^Import Undone/)).toBeVisible();
  await expect.poll(saved).toEqual(['nlhe']);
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

test('a visitor with no account is asked for a free one before the form, and comes back to it', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, null, '/hub/commander/home-games/create?city=Austin');
  const back = encodeURIComponent('/hub/commander/home-games/create?city=Austin');
  for (const [name, path] of [['Create Free Account', 'signup'], ['Sign In', 'login']]) {
    const link = page.locator('main').getByRole('link', { name, exact: true });
    await usable(link, name);
    await expect(link).toHaveAttribute('href', `/auth/${path}?redirect=${back}`);
  }
  await expect(page.getByPlaceholder('Friday Night Poker Club')).toHaveCount(0);
  await noSidewaysScroll(page, 'the free account step');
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
  const revision = '2026-12-20T10:00:00Z';
  let group = { ...room.group(), updated_at: revision };
  const member = () => ({ id: memberId, user_id: ANA.id, profiles: { display_name: ANA.name }, role: 'member', status, joined_at: room.date });
  await page.route(`**${groupApi}**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(groupApi.length);
    const method = request.method();
    if (method === 'GET') {
      if (path === '') return route.fulfill({ json: { success: true, group } });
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
    if (method === 'PATCH' && path === '') {
      const update = request.postDataJSON();
      if (update.expected_updated_at !== group.updated_at) return route.fulfill({ status: 409, json: { success: false } });
      group = { ...group, name: update.name, updated_at: '2026-12-20T10:01:00Z' };
      return route.fulfill({ json: { success: true, group } });
    }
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
  await expect(page.getByText('Unsaved Changes', { exact: true }).first()).toBeVisible();
  expect(writes).toHaveLength(3);
  await button('Save Settings').click();
  await expect(page.getByText('Settings Saved.', { exact: true })).toBeVisible();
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
    ['PATCH', '', { name: 'Friday Club', expected_updated_at: revision }],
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
      return route.fulfill({ json: { success: true, data: { action:'approve', rsvp:{
        id:memberId,game_id:GAME_ID,user_id:ANA.id,response:reply,is_confirmed:true
      } } } });
    }
    if (path === '/events/' + GAME_ID + '/rsvp') {
      if (++reads === 1) return route.fulfill({ json: { error: 'Unavailable' } });
      return route.fulfill({ json: { rsvps: [{ id: memberId, user_id: ANA.id, player_name: ANA.name, status: reply }] } });
    }
    return route.fallback();
  });
  await page.route('**'+groupApi,route=>route.fulfill({json:{success:true,
    group:{...room.group(),state:'NY',typical_buyin_min:100,typical_buyin_max:500,frequency:'weekly',
      typical_time:'19:00:00',typical_day:'monday,wednesday,friday,saturday'},
    my_membership:{status:'approved',role:'owner',user_id:HOST.id}}}));
  await page.goto(managePath + '?tab=constructor');
  await expect(page.getByText('No Games Scheduled')).toBeVisible();
  await page.getByRole('button', { name: called('Schedule A Game') }).click();
  const dialog = page.getByRole('dialog');
  const dates = dialog.getByRole('region',{name:'Dates From Room Settings'}).getByRole('button');
  await expect(dates).toHaveCount(4);
  await dates.first().click();
  await expect(dialog.getByLabel('Date',{exact:true})).toHaveValue(/^[0-9]{4}-/);
  await expect(dialog.getByLabel('Minimum Buy-In')).toHaveValue('100');
  await expect(dialog.getByLabel('Maximum Buy-In')).toHaveValue('500');
  await dialog.getByLabel('Game Name').fill(game.title);
  await dialog.getByLabel('Date', { exact: true }).fill(room.date);
  await expect(dialog.getByText(`Room Time Zone · ${ZONE}`, { exact: false })).toBeVisible();
  const time = dialog.getByLabel('Time', { exact: true });
  await usable(time, 'room time');
  await expect(time).toHaveValue(game.start_time);
  await dialog.getByRole('button', { name: called('Schedule Game') }).click();
  await expect(dialog).toBeVisible();
  expect(writes).toEqual([]);
  await dialog.getByRole('checkbox',{name:/Use America/}).check();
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
    ['POST', '/events', expect.objectContaining({ group_id: GROUP_ID, title: game.title, scheduled_date: room.date, start_time: '19:00', buyin_min:100, buyin_max:500 })],
    ['PATCH', '/rsvps/' + memberId, { status: 'yes' }],
    ['DELETE', '/events/' + GAME_ID, null],
  ]);
});

test('host actions: a lost refresh keeps the console, and failed sections say so', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const past = { id: otherGame, group_id: GROUP_ID, title: 'Last Month', scheduled_date: '2026-01-02', start_time: '19:00', status: 'completed', max_players: 9, format: 'cash' };
  const next = { ...past, id: GAME_ID, title: 'Friday', scheduled_date: room.date, status: 'scheduled' };
  let down = false;
  let saversDown = true;
  await page.route('**/rpc/hg_group_savers', route => (saversDown ? route.fulfill({ status: 503, json: { message: 'Unavailable' } }) : route.fallback()));
  await page.route(`**${hostApi}/events?**`, route => (down ? route.abort('internetdisconnected') : route.fulfill({ json: { events: [next, past], total: 2 } })));
  await page.goto(managePath);
  await expect(page.getByRole('region', { name: 'Past Games' })).toContainText('Completed');
  await expect(page.getByRole('button', { name: /^Delete Game Scheduled For/i })).toHaveCount(1);
  await page.getByRole('button', { name: /^Audience/i }).click(); // its count is part of the name
  await expect(page.getByText(/Could Not Load Who Saved This Game/)).toBeVisible();
  await expect(page.getByText('No Saves Yet')).toHaveCount(0);
  down = true;
  await page.getByRole('alert').getByRole('button', { name: called('Try Again') }).click();
  await expect(page.getByText(/These Details May Have Changed/)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Manage Group Sections' })).toBeVisible();
  await noSidewaysScroll(page, 'the host console after a lost refresh');
  down = false;
  saversDown = false;
  await page.getByRole('status').getByRole('button', { name: called('Try Again') }).click();
  await expect(page.getByText('And 2 Others Who Have Not Joined Or Followed')).toBeVisible();
  await expect(page.getByText(/These Details May Have Changed/)).toHaveCount(0);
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
    await route.fulfill({ json: { rsvps: [{ id: player.id, user_id: player.id, game_id: first ? GAME_ID : otherGame, player_name: player.name, status: 'pending' }] } });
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
  await page.waitForURL(`**/hub/commander/home-games/${GROUP_ID}/manage`);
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
test('host actions: retry the roster, refuse bad messages and confirm membership removal from a fresh read', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  let reads = 0, messages = 0, deletes = 0;
  await page.route(`**${groupApi}/roster`, route => route.fulfill({ json: ++reads === 1 ? { success: false } : { success: true, roster: [
    { user_id: HOST.id, display_name: HOST.name, role: 'owner' },
    ...(deletes < 2 ? [{ member_id: memberId, display_name: ANA.name, role: 'member', user_id: ANA.id, can_remove: true }] : []),
  ] } }));
  await page.route(`**${groupApi}/dm-player`, route => {
    expect(route.request().postDataJSON().target_user_id).toBe(ANA.id);
    messages++;
    return route.fulfill({ json: { success: true, dm_url: '/wrong-destination' } });
  });
  await page.route(`**${groupApi}/members`, route => {
    expect(route.request().method()).toBe('DELETE');
    expect(route.request().postDataJSON().member_id).toBe(memberId);
    return route.fulfill({ json: { success: ++deletes === 2 } });
  });
  await page.goto(`/hub/commander/home-games/${GROUP_ID}/roster`);
  await expect(page.getByRole('alert').filter({ hasText: 'Could Not Load Roster' })).toBeVisible();
  const button = (name: string) => page.getByRole('button', { name: called(name) });
  await button('Try Again').click();
  const message = button('Message ' + ANA.name);
  await expect(message).toBeVisible();
  await expect(button('Message ' + HOST.name)).toHaveCount(0);
  await message.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect.poll(() => messages).toBe(1);
  await expect(message).toBeEnabled();
  await expect(page).toHaveURL(/\/roster$/);
  for (let i = 0; i < 2; i++) {
    await button('Remove ' + ANA.name).click();
    await page.getByRole('dialog').getByRole('button', { name: called('Remove Player') }).click();
    await expect.poll(() => reads).toBe(i + 3);
    await expect(page.getByRole('table')).toBeVisible();
  }
  await expect(message).toHaveCount(0);
  expect(messages).toBe(1);
  expect(deletes).toBe(2);
});

test('player controls: redeem only the selected venue and exact amount, even on double tap', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const posts: any[] = [];
  let reads = 0;
  await page.route('**/api/commander/comps/balances', route => route.fulfill({ json: ++reads === 1 ? { success: false } : { success: true, data: {
    balance: 50, balances: [{ venue_id: 123, current_balance: 30, poker_venues: { name: 'North' } }, { venue_id: 124, current_balance: 20, poker_venues: { name: 'South' } }],
  } } }));
  await page.route('**/api/commander/comps/rates', route => route.abort());
  await page.route('**/api/commander/comps/redeem', route => {
    posts.push(route.request().postDataJSON());
    if (posts.length === 1) return route.fulfill({ status: 403, json: { success: false, error: 'Balance Frozen' } });
    if (posts.length === 2) return route.fulfill({ json: { success: true } });
    return route.abort();
  });
  await page.goto('/hub/commander/rewards');
  await page.getByRole('button', { name: called('Try Again') }).click();
  const food = page.getByRole('button', { name: /food/i });
  await food.click();
  const amount = page.getByLabel('Redemption Amount');
  const redeem = page.getByRole('button', { name: /^redeem$/i });
  await page.getByLabel('Reward Venue').selectOption('124');
  for (const invalid of ['25', '1.009', '0']) {
    await amount.fill(invalid);
    await expect(redeem).toBeDisabled();
  }
  await amount.fill('19.99');
  await noSidewaysScroll(page, 'redemption');
  await usable(page.getByRole('button', { name: called('Cancel') }), 'cancel redemption');
  await redeem.click();
  await expect(page.getByText('Balance Frozen')).toBeVisible();
  await redeem.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect(page.getByText(/Redeemed \$19.99/)).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(posts[1]).toMatchObject({ venue_id: 124, player_id: HOST.id, amount: 19.99, redemption_type: 'food' });
  await food.click();
  await page.getByLabel('Reward Venue').selectOption('123');
  await amount.fill('10');
  await redeem.click();
  await expect(page.getByText(/Redemption Unconfirmed/)).toBeVisible();
  await expect(redeem).toHaveCount(0);
  expect(posts).toHaveLength(3);
});

test('player controls: switch real leaderboard results at phone width and use named settings switches', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  await page.route('**/api/commander/leaderboards/active*', route => route.fulfill({ json: { success: true, data: { leaderboards: [
    { id: 1, name: 'Weekly Hours', period_type: 'weekly', leaderboard_type: 'hours_played', status: 'active', entries: [{ id: 1, rank: 1, score: 32, hours_played: 32, profiles: { display_name: 'NorthPlayer' } }] },
    { id: 2, name: 'Monthly Points', period_type: 'monthly', leaderboard_type: 'tournament_points', status: 'active', entries: [{ id: 2, rank: 1, score: 96, points_earned: 96, profiles: { display_name: 'SouthPlayer' } }] },
  ] } } }));
  await page.goto('/hub/commander/leaderboard/3706');
  await expect(page.getByText('NorthPlayer').first()).toBeVisible();
  await page.getByRole('button', { name: /Monthly Points/i }).click();
  await expect(page.getByText('SouthPlayer').first()).toBeVisible();
  await expect(page.getByText('NorthPlayer')).toHaveCount(0);
  await noSidewaysScroll(page, 'board controls');
  await page.getByRole('combobox', { name: called('Period') }).selectOption('weekly');
  await expect(page.getByText('NorthPlayer').first()).toBeVisible();
  let saves = 0;
  await page.route('**/api/commander/profile', route => {
    if (route.request().method() === 'PATCH') {
      expect(route.request().postDataJSON().settings).toMatchObject({ notifications_waitlist: false, existing: 'kept' });
      return route.fulfill({ json: { success: ++saves === 2, data: { updated: saves === 2 } } });
    }
    return route.fulfill({ json: { success: true, data: { profile: { id: HOST.id, settings: { existing: 'kept', notifications_waitlist: true } } } } });
  });
  await page.goto('/hub/commander/profile/settings');
  const toggle = page.getByRole('switch', { name: called('Waitlist Updates') });
  await usable(toggle, 'Waitlist Updates');
  const checked = await toggle.getAttribute('aria-checked');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', String(checked !== 'true'));
  const save = page.getByRole('button', { name: called('Save Settings') });
  await save.click();
  await expect(page.getByText(/Save Unconfirmed/)).toBeVisible();
  await save.click();
  await expect(page.getByText('Settings Saved')).toBeVisible();
});

test('player controls: hand share fallback and analysis respond without demo navigation', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { (window as any).copied = text; } } });
  });
  await page.route('**/api/commander/hands/42', route => route.fulfill({ json: { success: true, data: { hand: { hand_number: 42, profit: -12, pot_size: 55, board: ['Ah', 'Ks', 'Qd', '2c', '4s'], created_at: room.date } } } }));
  let count = 0;
  await page.route('**/api/commander/hands/42/analyze', route => ++count === 1
    ? route.fulfill({ status: 503, json: { success: false } })
    : route.fulfill({ json: { success: true, data: { analysis: 'Check the river' } } }));
  const path = '/hub/commander/hand-history/42';
  await page.goto(path + '?private=1');
  await page.getByRole('button', { name: called('Share Hand') }).click();
  await expect.poll(() => page.evaluate(() => (window as any).copied)).toBe(new URL(path, baseURL).href);
  const analysis = page.getByRole('button', { name: /Analyze With GodMode/i });
  await expect(page.getByText('-$12', { exact: true })).toBeVisible();
  await analysis.click();
  await expect(page.getByText(/Analysis Unavailable/)).toBeVisible();
  await analysis.click();
  await expect(page.getByText('Check the river')).toBeVisible();
  await noSidewaysScroll(page, 'hand actions');
});

test('player controls: upcoming and live tabs match real tournament states', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const tournaments = ['scheduled', 'registration', 'paused', 'running', 'final_table'].map((status, i) => ({
    id: 'event-' + i, name: 'Game ' + i, status, scheduled_start: room.date, guaranteed_pool: 100, poker_venues: { name: 'North' },
  }));
  let registered = false;
  await page.route('**/api/commander/tournaments?*', route => route.fulfill({ json: { success: true, data: { tournaments } } }));
  await page.route('**/api/commander/tournaments/my', route => route.fulfill({ json: { success: true, data: {
    registrations: registered ? [{ tournament_id: 'event-1', status: 'registered' }] : [],
  } } }));
  await page.route('**/api/commander/tournaments/event-1/entries', route => {
    registered = true;
    return route.fulfill({ json: { success: true, data: { entry: { status: 'registered' } } } });
  });
  await page.goto('/hub/commander/tournaments');
  const button = (name: string) => page.getByRole('button', { name: called(name) });
  await button('Live Now').click();
  await expect(button('View Live')).toHaveCount(3);
  await noSidewaysScroll(page, 'live events');
  await button('Upcoming').click();
  await expect(page.getByText('Game 0')).toBeVisible();
  await expect(button('View Live')).toHaveCount(0);
  await button('Register Now').click();
  await expect(page.getByText(/Successfully Registered For Game 1/i)).toBeVisible();
  await button('My Tournaments').click();
  await expect(page.getByRole('heading', { name: called('Game 1') })).toBeVisible();
  await expect(page.getByText('Game 0')).toHaveCount(0);
});

test('host actions: a seat request reflects the server waitlist and can be withdrawn', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const replies: string[] = [];
  await page.route(`**/events/${GAME_ID}/rsvp`, async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const { response } = route.request().postDataJSON();
    replies.push(response);
    return route.fulfill({ json: { rsvp: { response: response === 'yes' ? 'waitlist' : 'no' } } });
  });
  await page.goto(`/hub/commander/home-games/${GROUP_ID}`);
  const join = page.getByRole('button', { name: called("I'm In") }).first();
  await join.click();
  await expect(page.getByText('Waitlisted', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: called('Cancel') }).first().click();
  await expect(join).toBeVisible();
  expect(replies).toEqual(['yes', 'no']);
});

// 2026-12-22: the page forgot the player's own reply after a reload, and
// saving again wiped the guests and the note.
test('the room page shows the saved reply and opens it with its guests and note', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, ANA, '/hub/my-poker-nights');
  await page.route('**/api/commander/home-games/events?group_id=*', route => route.fulfill({ json: { events: [
    { id: 'finished', group_id: GROUP_ID, title: 'Finished Night', scheduled_date: '2026-01-02', start_time: '19:00:00', status: 'completed', format: 'cash', max_players: 9, my_rsvp: null },
    { id: GAME_ID, group_id: GROUP_ID, title: 'Friday Night Holdem', scheduled_date: room.date, start_time: '19:00:00', status: 'scheduled', format: 'cash', max_players: 9, allow_guests: true, guest_limit: 2,
      my_rsvp: { response: 'yes', is_confirmed: false, seat_number: null, bringing_guests: 1, guest_names: ['Jamie'], message: 'Running Late' } },
  ] } }));
  await page.goto(`/hub/commander/home-games/${GROUP_ID}`);
  await expect(page.getByText('Going', { exact: true })).toBeVisible();
  const details = page.getByRole('button', { name: called('Guests / Note') });
  await expect(details, 'the finished game is not upcoming').toHaveCount(1);
  await details.click();
  const dialog = page.getByRole('dialog', { name: called('RSVP To Game') });
  await expect(dialog.getByPlaceholder('Any Notes For The Host...')).toHaveValue('Running Late');
  await expect(dialog.getByPlaceholder('Guest Names (comma Separated)')).toHaveValue('Jamie');
  await noSidewaysScroll(page, 'saved reply');
});

test('a room that gets no answer offers a retry instead of Group Not Found', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, ANA, '/hub/my-poker-nights');
  let down = true;
  await page.route(`**/api/commander/home-games/groups/${GROUP_ID}`, route => (down ? route.fulfill({ status: 503, json: { error: 'Unavailable' } }) : route.fallback()));
  await page.goto(`/hub/commander/home-games/${GROUP_ID}`);
  await expect(page.getByRole('heading', { name: 'Could Not Load This Home Game' })).toBeVisible();
  await expect(page.getByText('Group Not Found')).toHaveCount(0);
  const retry = page.getByRole('button', { name: called('Try Again') });
  await usable(retry, 'try again');
  down = false;
  await retry.click();
  await expect(page.getByRole('button', { name: 'Share Home Game' })).toBeVisible();
});

for (const tool of ['home-game-director', 'home-game-kit']) {
  test(`home game tools: ${tool} reports clipboard and storage results accurately`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL!, null, '/tools/' + tool);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async () => { throw new Error('Access denied'); },
      } });
      document.execCommand = () => false;
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'sp_saved_spots_v1') throw new Error('Storage full');
        return save.call(this, key, value);
      };
    });
    const link = page.getByRole('button', { name: called('Copy Shareable Scenario Link') });
    const manual = page.locator('label[role=status] textarea[readonly]');
    await link.first().click();
    await expect(manual.first()).toHaveValue(new RegExp('/tools/' + tool));
    await page.getByRole('button', { name: /Copy Reddit . Discord Markdown/i }).click();
    await expect(manual.first()).toHaveValue(/Interactive Solver Link:/);
    if (tool === 'home-game-kit') {
      await link.last().click();
      await expect(manual.last()).toHaveValue(/home-game-kit[?].*preset=/);
    }
    await page.getByTestId('calculator-share-cta-' + tool).click();
    await expect(page.locator('label[role=status] input[readonly]')).toHaveValue(/utm_campaign=calc_spot/);
    await page.getByRole('button', { name: called('Pin Spot To Favorites') }).click();
    await expect(page.getByText(/Could not update saved spots/i)).toBeVisible();
    await expect(page.getByText(/Pinned To Favorites!/i)).toHaveCount(0);
    await page.evaluate(() => {
      (navigator.clipboard as any).writeText = async (text: string) => { (window as any).copied = text; };
    });
    await link.first().click();
    await expect(page.getByRole('button', { name: /Copied Scenario Link!/i })).toBeVisible();
    expect(await page.evaluate(() => (window as any).copied)).toContain('/tools/' + tool);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(WIDTH);
  });
}

// 2026-12-22: saved searches live on the account and can alert. At 320 pixels
// a player saves a search, turns its alert on, reads what a radius search
// stores before anything is stored, and finds the same search after a reload.
test('saved searches: save to the account, opt in to alerts and read the location notice', async ({ browser, baseURL }) => {
  // The search is put on the phone from a page that does not read it. Putting it
  // there from the Home Games page raced that page's own first read: when it won,
  // the search moved before the reload and the notice was never shown again.
  const page = await open(browser, baseURL!, ANA, '/hub/my-poker-nights');
  await page.evaluate((user) => localStorage.setItem('pnm.home.saved.v1.' + user, JSON.stringify([{ name: 'From This Phone',
    value: { search: '', sortBy: 'default', prefs: {}, filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'TX' } }, events: [] }])), ANA.id);
  await page.goto('/hub/home-games');
  const panel = page.locator('details').filter({ has: page.getByText(/^Saved Searches \(/) });
  const summary = panel.locator('summary');
  await expect(summary).toHaveText('Saved Searches (1)');
  await summary.click();
  await expect(panel).toContainText('Searches Are Saved To Your Account And Follow You To Every Device.');
  await expect(panel).toContainText('Searches From This Device Were Moved To Your Account.');
  expect(await page.evaluate((user) => localStorage.getItem('pnm.home.saved.v1.' + user), ANA.id), 'the device copy is gone').toBeNull();
  // Save the search on the screen.
  await panel.getByLabel('Search Name').fill('Anywhere Tonight');
  await usable(panel.getByRole('button', { name: called('Save Search') }), 'save search');
  await panel.getByRole('button', { name: called('Save Search') }).click();
  await expect(summary).toHaveText('Saved Searches (2)');
  await expect(panel).toContainText('Saved Searches Updated On Your Account.');
  await buttons(panel, ['Anywhere Tonight', 'Remove Anywhere Tonight', 'From This Phone'], 'saved searches');
  // A state search is alerted at once.
  const stateSwitch = panel.getByRole('switch', { name: 'Alert Me About New Matches For From This Phone' });
  await expect(stateSwitch).not.toBeChecked();
  await usable(panel.locator('label').filter({ hasText: 'Alert Me About New Matches' }).last(), 'alert switch');
  // The switch shows what the account stored, so it turns once the account answers.
  await stateSwitch.click();
  await expect(stateSwitch).toBeChecked();
  await expect(panel).toContainText('You Will Be Alerted About New Matches With An Open Seat.');
  await noSidewaysScroll(page, 'saved searches');
  // The staff pause is said on the screen; saving still works.
  room.savedSearchAlertsPaused = true;
  await page.reload();
  await summary.click();
  await expect(panel).toContainText('Saved Search Alerts Is Paused Right Now. Try Again Later.');
  await expect(panel.getByRole('switch', { name: 'Alert Me About New Matches For Anywhere Tonight' })).toBeDisabled();
  await expect(panel.getByRole('switch', { name: 'Alert Me About New Matches For From This Phone' }), 'the account kept the opt-in').toBeChecked();
  await noSidewaysScroll(page, 'saved searches while paused');
  expect(room.savedSearches.get(ANA.id)!.map((s) => [s.name, s.alerts])).toEqual([['Anywhere Tonight', false], ['From This Phone', true]]);
});

test('saved searches: a radius search says what is stored before it is stored', async ({ browser, baseURL }) => {
  room.savedSearches.set(ANA.id, [{ id: '66666666-6666-4666-8666-666666666666', name: 'Near Me', seen: [], alerts: false, hasLocation: false, alertedAt: null,
    value: { search: '', sortBy: 'default', prefs: {}, filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } } }]);
  const page = await open(browser, baseURL!, ANA, '/hub/home-games');
  const panel = page.locator('details').filter({ has: page.getByText(/^Saved Searches \(/) });
  await panel.locator('summary').click();
  const nearSwitch = panel.getByRole('switch', { name: 'Alert Me About New Matches For Near Me' });
  // No location on this phone: the switch explains itself and stores nothing.
  await nearSwitch.click();
  await expect(panel).toContainText('Enable Location To Alert On A Radius Search. A State Or City Search Can Be Alerted Without Location.');
  await expect(nearSwitch).not.toBeChecked();
  // With a location the notice comes first.
  await page.evaluate(() => { localStorage.setItem('sp-user-gps', JSON.stringify({ lat: 30.267153, lng: -97.743057, time: Date.now(), label: 'Austin, TX' }));
    window.dispatchEvent(new Event('sp_user_gps_updated')); });
  await nearSwitch.click();
  const notice = panel.getByRole('group', { name: 'Approximate Location For Alerts' });
  await expect(notice).toContainText('An Approximate Location, Rounded To About One Mile, Will Be Stored With This Search. It Is Deleted When You Turn Alerts Off Or Remove The Search.');
  expect(room.savedSearches.get(ANA.id)![0].alerts, 'nothing is stored before the player confirms').toBe(false);
  await buttons(notice, ['Store Approximate Location And Alert Me', 'Cancel'], 'location notice');
  await noSidewaysScroll(page, 'location notice');
  await notice.getByRole('button', { name: called('Store Approximate Location And Alert Me') }).click();
  await expect(nearSwitch).toBeChecked();
  await expect(panel).toContainText('Alerts For This Search Use An Approximate Location Stored With It. Turning Alerts Off Deletes It.');
  expect(room.savedSearches.get(ANA.id)![0]).toMatchObject({ alerts: true, hasLocation: true });
  await nearSwitch.click();
  await expect(nearSwitch).not.toBeChecked();
  await expect(panel).toContainText('Alerts Are Off For This Search And Its Approximate Location Was Deleted.');
  expect(room.savedSearches.get(ANA.id)![0]).toMatchObject({ alerts: false, hasLocation: false });
  await noSidewaysScroll(page, 'saved searches after the opt-out');
});

// 2026-12-22: the account returns a saved value with its keys in another order,
// and the banner compared the text of the two, so it never appeared.
test('saved searches: a new match is announced on the screen and Mark Seen reaches the account', async ({ browser, baseURL }) => {
  room.savedSearches.set(ANA.id, [{ id: '66666666-6666-4666-8666-666666666667', name: 'Everywhere', seen: [], alerts: false, hasLocation: false, alertedAt: null,
    value: { filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'all' }, search: '', sortBy: 'default', prefs: {} } }]);
  const page = await open(browser, baseURL!, ANA, '/hub/home-games');
  await page.route('**/api/public/home-games/discover?**', (route) => route.fulfill({ json: { success: true, count: 1, pagination: { has_more: false, next_offset: null },
    groups: [{ id: GROUP_ID, slug: PUBLIC_SLUG, name: 'Fixture Home Game', city: 'Austin', state: 'TX', next_game_date: '2030-01-04', next_game_time: '19:00:00',
      next_game_zone: 'America/Chicago', next_game_seats_left: 2, amenities: [] }] } }));
  await page.reload();
  const banner = page.getByRole('status').filter({ hasText: '1 New Or Updated Matches' });
  await expect(banner).toBeVisible();
  await noSidewaysScroll(page, 'saved search banner');
  await banner.getByRole('button', { name: called('Mark Seen') }).click();
  await expect(banner).toHaveCount(0);
  expect(room.savedSearches.get(ANA.id)![0].seen).toEqual([GROUP_ID + ':2030-01-04:19:00:00:true']);
});

test('the directory is about the games: promotion is folded, every fold opens, and nothing sticks out', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, null, '/hub/home-games');
  await page.route('**/api/public/home-games/discover?**', (route) => route.fulfill({ json: { success: true, count: 1, pagination: { has_more: false, next_offset: null },
    groups: [{ id: GROUP_ID, slug: PUBLIC_SLUG, name: 'Fixture Home Game', city: 'Austin', state: 'TX', default_game_type: 'nlhe', default_stakes: '$1/$2',
      typical_buyin_min: 100, typical_buyin_max: 400, frequency: 'weekly', typical_day: 'friday', typical_time: '19:00:00', member_count: 14, games_hosted: 0, amenities: [] }] } }));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.getByRole('heading', { name: called('Fixture Home Game') })).toBeVisible();
  await expect(page.getByText(/Hosted$/)).toHaveCount(0);
  // It was about fourteen phone screens; the games now end the page.
  const screens = await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
  expect(screens, 'phone screens with one game listed').toBeLessThanOrEqual(6.5);
  await page.setViewportSize({ width: WIDTH, height: 640 });
  const folds = page.locator('.hgd-below > .sd-more > summary, .hgd-below [data-testid=home-games-seo-footer-kit] > .sd-more > summary');
  await expect(folds).toHaveCount(4);
  for (let n = 0; n < 4; n += 1) await usable(folds.nth(n), `folded panel ${n + 1}`);
  await noSidewaysScroll(page, 'the directory');
  for (let n = 0; n < 4; n += 1) await folds.nth(n).click();
  await expect(page.getByRole('heading', { name: called('How Do I Host A Home Poker Game?') })).toBeVisible();
  await noSidewaysScroll(page, 'the directory with every panel open');
});

test('nearby home games: navigation and location labels stay inside the chrome', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL!, null, '/hub/home-games/near-me');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    for (const control of [
      page.locator('a[href="/hub/home-games/in"]').filter({ hasText: /^Home Games$/i }).first(),
      page.getByRole('link', { name: called('Host A Game') }).first(),
      page.getByRole('button', { name: called('Use My Location') }),
    ]) {
      await expect(control).toBeVisible();
      const fits = await control.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth &&
          el.scrollWidth <= el.clientWidth + 1 && [...el.children].every(child => {
            const box = child.getBoundingClientRect();
            return box.left >= rect.left && box.right <= rect.right;
          });
      });
      expect(fits, await control.innerText() + ' at ' + width).toBe(true);
    }
  }
});

test('host actions: review previous capacity, recover unsaved defaults and inspect every audience', async ({ browser, baseURL }) => {
  const page = await hostPhone(browser, baseURL!);
  const writes: string[] = [];
  await page.route('**' + groupApi, route => {
    if (route.request().method() !== 'GET') writes.push(route.request().method());
    return route.fulfill({ json: { success: true, group: { ...room.group(), visibility: 'private', updated_at: 'v1' },
      settings_history: [{ fields: ['max_players'], before: { max_players: 7 }, after: { max_players: 9 }, created_at: '2026-12-22T02:00:00Z' }] } });
  });
  await page.goto(managePath + '?tab=settings');
  const overview = page.locator('[aria-label="Group Overview"]');
  await overview.getByText('Room Health · Private').click();
  await overview.getByText('First Game Walkthrough').click();
  await overview.getByRole('button',{name:'Next Step'}).click();
  await expect(overview.getByText(/Step 2 Of/)).toBeVisible();
  await noSidewaysScroll(page,'room health and walkthrough');
  for (const name of ['Visitor','Poker Near Me','Social Page','Invited Player','Member','Registered Player']) {
    const button = overview.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  await overview.getByText('Recent Settings Changes').click();
  await overview.getByRole('button', { name: 'Review Previous Capacity' }).click();
  const capacity = page.locator('#hg-setting-capacity');
  await expect(capacity).toHaveValue('7');
  await noSidewaysScroll(page, 'reviewing a settings change');
  await page.reload();
  await page.getByRole('button', { name: 'Review Unsaved Defaults' }).click();
  await expect(capacity).toHaveValue('7');
  await page.getByRole('button', { name: 'Discard Edits' }).click();
  await expect(capacity).toHaveValue('9');
  expect(writes).toEqual([]);
});

test('host actions: only open an active RSVP link in this room and allow closing it', async ({browser, baseURL}) => {
  const page = await hostPhone(browser,baseURL!);
  const reads: string[] = [];
  await page.route('**/events/*/rsvp', route => {
    reads.push(route.request().method()+' '+new URL(route.request().url()).pathname);
    return route.fulfill({json:{success:true,rsvps:[]}});
  });
  await page.goto(managePath+'?tab=events&eventId='+otherGame);
  await expect(page.getByText(/No Active Cash Game Matches/)).toBeVisible();
  expect(reads).toEqual([]);
  await page.goto(managePath+'?tab=events&eventId='+GAME_ID);
  await expect.poll(()=>reads).toEqual(['GET '+hostApi+'/events/'+GAME_ID+'/rsvp']);
  await page.getByRole('button',{name:'Hide RSVPs'}).click();
  await expect(page.getByRole('button',{name:'Manage RSVPs'})).toBeVisible();
});

test('host actions: public preview uses anonymous seat counts and retires a paused link', async ({browser, baseURL}) => {
  const page = await hostPhone(browser,baseURL!);
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
  await page.route('**'+groupApi, route=>route.fulfill({json:{success:true,
    group:{...room.group(),is_private:false,visibility:'public',updated_at:'v1'}}}));
  await page.route('**/rest/v1/social_pages?**', route=>route.request().method()==='GET' ?
    route.fulfill({headers:cors,json:[{id:'page-1',slug:PUBLIC_SLUG,is_public:true}]}) : route.fallback());
  await page.route('**/rest/v1/rpc/hg_listing', route=>route.request().method()==='POST' ?
    route.fulfill({headers:cors,json:{revision:'v1',private:false,fresh:true,listed:true,accepting:true,amenities:[]}}) : route.fallback());
  let paused = false;
  await page.route('**/api/public/home-games/'+PUBLIC_SLUG+'?preview=1', route=>{
    expect('authorization' in route.request().headers()).toBe(false);
    return route.fulfill({json:{success:true,data:{page:{slug:PUBLIC_SLUG,city:'Austin',state:'TX'},
      group:{id:GROUP_ID,name:'Fixture Home Game',is_private:paused},
      upcoming_games:[{id:GAME_ID,status:'scheduled',scheduled_date:room.date,start_time:'19:00',rsvp_closed:false,rsvp_yes:2,rsvp_seats:5,max_players:9}]}}});
  });
  await page.goto(managePath+'?tab=settings');
  await page.getByRole('button',{name:'Preview Public Listing'}).click();
  await expect(page.getByText(/4 Open Seats/)).toBeVisible();
  const copy = page.getByRole('button',{name:'Copy Next Game Link'});
  await usable(copy,'copy the event link');
  await noSidewaysScroll(page,'public preview in host settings');
  await page.getByText('Group Artwork And Sharing',{exact:true}).click();
  for (const type of ['Story','Badge']) {
    if (type === 'Badge') await page.getByRole('button',{name:/^Badge/}).click();
    await page.getByRole('button',{name:'Create Preview'}).click();
    await expect(page.getByAltText(type+' · Fixture Home Game')).toBeVisible();
  }
  await expect(page.getByRole('link',{name:'Browse Smarter.Poker Merchandise'})).toHaveAttribute('href','/hub/merch-store');
  await noSidewaysScroll(page,'campaign preview');
  paused=true;
  await page.getByRole('button',{name:'Refresh Public Preview'}).click();
  await expect(page.getByText(/Public Listing Unavailable/)).toBeVisible();
  await expect(copy).toHaveCount(0);
  await expect(page.getByText("Your Public Page", {exact:true})).toHaveCount(0);
});

test('host actions: a fresh roster check cannot retain a previous match on refusal', async ({browser,baseURL})=>{
  const page = await hostPhone(browser,baseURL!);
  await page.route('**'+groupApi+'/members',route=>route.fulfill({json:{members:[
    {id:memberId,user_id:ANA.id,status:'approved',role:'member',profiles:{display_name:ANA.name}}
  ]}}));
  let allowed=true;
  await page.route('**/api/home-games/membership-proof',route=>{
    expect(route.request().postDataJSON()).toEqual({action:'verify',groupId:GROUP_ID,membershipId:memberId,code:'A'.repeat(32)});
    return allowed ? route.fulfill({json:{success:true,membershipId:memberId,validMs:20000}}) :
      route.fulfill({status:403,json:{success:false}});
  });
  await page.goto(managePath+'?tab=members');
  await page.getByText('Check A Membership Card',{exact:true}).click();
  await page.getByRole('combobox',{name:'Approved Member',exact:true}).selectOption(memberId);
  const check=async()=>{
    await page.getByLabel('Member Code',{exact:true}).fill('A'.repeat(32));
    await page.getByRole('button',{name:'Verify Membership'}).click();
  };
  await check();
  await expect(page.getByText(/Roster Match ·/)).toBeVisible();
  await noSidewaysScroll(page,'roster match');
  allowed=false;
  await check();
  await expect(page.getByText(/Membership Not Confirmed/)).toBeVisible();
  await expect(page.getByText(/Roster Match ·/)).toHaveCount(0);
});

test('a player picking a seat can show a private membership QR and hide it by closing the card',async({browser,baseURL})=>{
  context=await browser.newContext({viewport:{width:WIDTH,height:720},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'America/Chicago'});
  const page=await room.attach(context,ANA,baseURL!);
  const member={id:memberId,user_id:ANA.id,role:'member',status:'approved',profiles:{display_name:ANA.name}};
  await page.route('**'+groupApi,route=>route.fulfill({json:{success:true,group:room.group(),my_membership:member}}));
  await page.route('**'+groupApi+'/members',route=>route.fulfill({json:{success:true,members:[member]}}));
  await page.route('**/api/home-games/membership-proof',route=>{
    expect(route.request().postDataJSON()).toEqual({action:'issue',groupId:GROUP_ID,membershipId:memberId});
    return route.fulfill({json:{success:true,code:'B'.repeat(32),validMs:90000}});
  });
  await page.goto('/hub/commander/home-games/'+GROUP_ID);
  const card=page.getByText('My Membership Card',{exact:true});
  await expect(card).toBeVisible();
  await card.click();
  await page.getByRole('button',{name:'Show Membership Code'}).click();
  const qr=page.getByAltText('Temporary Membership QR Code');
  await expect(qr).toBeVisible();
  await noSidewaysScroll(page,'member QR');
  await card.click();
  await expect(qr).toHaveCount(0);
  await card.click();
  await expect(page.getByRole('button',{name:'Show Membership Code'})).toBeVisible();
  await expect(qr).toHaveCount(0);
});

test('host actions: recover a device copy, save once and review the previous zone without silently changing it',async({browser,baseURL})=>{
  const page=await hostPhone(browser,baseURL!);
  const updates: unknown[]=[];
  const original='2026-12-20T10:00:00Z';
  let group={...room.group(),visibility:'private',updated_at:original};
  await page.route('**'+groupApi,route=>{
    const req=route.request();
    if(req.method()==='PATCH'){
      const update=req.postDataJSON();
      updates.push(update);
      group={...group,timezone:update.timezone,updated_at:'2026-12-20T10:02:00Z'};
    }
    return route.fulfill({json:{success:true,group}});
  });
  await page.goto(managePath+'?tab=settings');
  const zone=page.locator('#hg-setting-zone');
  await zone.fill('America/New_York');
  await page.getByRole('button',{name:'Save Defaults On This Device For One Hour'}).click();
  await page.evaluate(()=>sessionStorage.clear());
  await page.reload();
  await page.getByRole('button',{name:'Review Unsaved Defaults'}).click();
  await expect(zone).toHaveValue('America/New_York');
  await page.getByRole('button',{name:'Save Settings',exact:true}).click();
  const undo=page.getByRole('button',{name:'Review My Previous Defaults'});
  await expect(undo).toBeVisible();
  await page.reload();
  await undo.click();
  await expect(zone).toHaveValue('America/Chicago');
  await noSidewaysScroll(page,'reviewing previous timezone');
  await page.getByRole('button',{name:'Discard Edits'}).click();
  await expect(zone).toHaveValue('America/New_York');
  expect(updates).toEqual([{timezone:'America/New_York',expected_updated_at:original}]);
});

test('host actions: owner schedules future games with a skipped date in Commander settings',async({browser,baseURL})=>{
  const page=await hostPhone(browser,baseURL!);
  const updates: unknown[]=[];
  const original='2026-12-20T10:00:00Z';
  let group={...room.group(),visibility:'private',updated_at:original,frequency:'weekly',
    typical_day:'Friday',typical_time:'19:00:00',settings:{other:true},auto_generate_games:false};
  await page.route('**'+groupApi,route=>{
    const req=route.request();
    if(req.method()==='PATCH'){
      const update=req.postDataJSON();
      updates.push(update);
      group={...group,...update,updated_at:'2026-12-20T10:02:00Z'};
    }
    return route.fulfill({json:{success:true,group}});
  });
  await page.goto(managePath+'?tab=settings');
  await page.getByText('Automatic Scheduling · Off',{exact:true}).click();
  await page.locator('#hg-setting-automatic').check();
  await page.locator('#hg-setting-skip').fill('2027-01-01');
  await page.getByRole('button',{name:'Skip Date',exact:true}).click();
  await page.getByRole('button',{name:'Save Settings',exact:true}).click();
  await expect(page.getByText(/Settings Saved/).first()).toBeVisible();
  expect(updates).toEqual([{expected_updated_at:original,auto_generate_games:true,
    settings:{other:true,home_calendar_v1:{skip:['2027-01-01']}}}]);
  await page.reload();
  await page.getByText('Automatic Scheduling · On',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Remove Skip · 2027-01-01'})).toBeVisible();
});

test('host actions: pause discovery without publishing or archiving, cancel or confirm once',async({browser,baseURL})=>{
  const page=await hostPhone(browser,baseURL!);
  await page.route('**'+groupApi, route=>route.fulfill({json:{success:true,
    group:{...room.group(),is_private:false,visibility:'public',updated_at:'v1'}}}));
  const writes:unknown[]=[];
  let listing={revision:'v1',private:false,fresh:true,listed:true,accepting:true,amenities:['parking']};
  await page.route('**/rest/v1/rpc/hg_listing',route=>{
    if (route.request().method()!=='POST') return route.fallback();
    const body=route.request().postDataJSON();
    if(body.p_changes){
      writes.push(body);
      listing={...listing,...body.p_changes,revision:'v2'};
    }
    return route.fulfill({headers:{'access-control-allow-origin':'*','access-control-expose-headers':'*'},json:listing});
  });
  await page.goto(managePath+'?tab=settings');
  const pause=page.getByRole('button',{name:'Pause Public Discovery',exact:true});
  await pause.click();
  const dialog=page.getByRole('dialog',{name:'Confirm Listing Change'});
  await dialog.getByRole('button',{name:'Cancel'}).click();
  expect(writes).toEqual([]);
  await pause.click();
  await dialog.getByRole('button',{name:'Confirm Listing Change'}).click();
  await expect(page.getByText('Listing Preferences Saved.',{exact:true})).toBeVisible();
  expect(writes).toEqual([{p_group_id:GROUP_ID,p_changes:{listed:false,accepting:false,amenities:['parking'],revision:'v1'}}]);
  await expect(pause).toHaveCount(0);
  const emergency:unknown[]=[];
  await page.route('**/rest/v1/rpc/hg_pause_home_discovery',route=>{
    if(route.request().method()!=='POST')return route.fallback();
    emergency.push(route.request().postDataJSON());
    listing={...listing,revision:'v3'};
    return route.fulfill({headers:{'access-control-allow-origin':'*','access-control-expose-headers':'*'},
      json:{...listing,pausedGroup:GROUP_ID,closed:2,revoked:3}});
  });
  await page.getByRole('button',{name:'Emergency Privacy Pause'}).click();
  await dialog.getByRole('button',{name:'Confirm Listing Change'}).click();
  await expect(page.getByText(/Registration Closed For 2 Games · 3 Invitations Revoked/)).toBeVisible();
  expect(emergency).toEqual([{p_group:GROUP_ID,p_revision:'v2'}]);
});

test('host actions: a template restores only selected defaults through a reviewed draft',async({browser,baseURL})=>{
  const page=await hostPhone(browser,baseURL!);
  const writes:unknown[]=[];
  let group={...room.group(),visibility:'private',updated_at:'v1',max_players:9};
  await page.route('**'+groupApi,route=>{
    if(route.request().method()==='PATCH'){
      const body=route.request().postDataJSON();
      writes.push(body);
      group={...group,...body,updated_at:'v3'};
    }
    return route.fulfill({json:{success:true,group}});
  });
  await page.goto(managePath+'?tab=settings');
  const templates=page.getByText('Game Templates',{exact:true});
  await templates.click();
  await page.getByRole('button',{name:'Save Template 1',exact:true}).click();
  group={...group,updated_at:'v2',max_players:7};
  await page.reload();
  await templates.click();
  await page.getByRole('button',{name:'Review Template 1',exact:true}).click();
  await expect(page.locator('#hg-setting-capacity')).toHaveValue('9');
  expect(writes).toEqual([]);
  await page.getByRole('button',{name:'Save Settings',exact:true}).click();
  await expect(page.getByText(/Settings Saved/).first()).toBeVisible();
  expect(writes).toEqual([{max_players:9,expected_updated_at:'v2'}]);
});
