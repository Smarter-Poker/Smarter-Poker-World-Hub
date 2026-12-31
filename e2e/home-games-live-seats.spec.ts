// Home Games with two phones on the same game, and with a phone that loses
// its signal. The components are the real ones; the seat state behind every
// phone is the one shared room in e2e/fixtures/homeGamesRoom.ts.
//
// A page never reloads in these tests: each marks its document when it opens
// and proves at the end that it is still the same document.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { ANA, BEN, GAME_ID, GROUP_ID, HOST, HomeGamesRoom, TABLE_ID, called, type Person } from './fixtures/homeGamesRoom';

test.describe.configure({ timeout: 90_000 });

const contexts: Array<{ close(): Promise<void> }> = [];
test.afterEach(async () => { for (const c of contexts.splice(0)) await c.close(); });

async function phone(browser: Browser, room: HomeGamesRoom, person: Person, baseURL: string) {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Chicago' });
  contexts.push(context);
  return room.attach(context, person, baseURL);
}

const lineup = (page: Page) => page.getByRole('region', { name: 'Game Lineup' });
const seat = (page: Page, n: number) => lineup(page).getByRole('group', { name: /^Table 1 Seats/i }).getByRole('button', { name: new RegExp(`^Seat ${n},`, 'i') });
const connected = (page: Page) => expect(lineup(page).getByText('Live Updates Disconnected', { exact: false })).toHaveCount(0);
const mark = (page: Page) => page.evaluate(() => { (window as any).sameDocument = true; });
const sameDocument = async (page: Page) => expect(await page.evaluate(() => (window as any).sameDocument), 'the page was never reloaded').toBe(true);

async function player(browser: Browser, room: HomeGamesRoom, person: Person, baseURL: string) {
  const page = await phone(browser, room, person, baseURL);
  await page.goto('/hub/my-poker-nights');
  await page.getByRole('button', { name: /^(RSVP And Pick A Seat|Ticket And Check-In)$/i }).click();
  await expect(lineup(page)).toBeVisible();
  await connected(page);
  await mark(page);
  return page;
}

async function hostDesk(browser: Browser, room: HomeGamesRoom, baseURL: string) {
  const page = await phone(browser, room, HOST, baseURL);
  await page.goto(`/hub/commander/home-games/${GROUP_ID}/manage?tab=night&lineupEvent=${GAME_ID}`);
  await expect(lineup(page)).toBeVisible({ timeout: 30_000 });
  await connected(page);
  await page.getByText('Host Seat Controls', { exact: true }).click();
  await mark(page);
  return page;
}

// One player's row in the host's controls, found by what it says.
async function controls(page: Page, n: number, person: Person) {
  const summary = lineup(page).locator('summary').filter({ hasText: `Table 1 · Seat ${n} · ${person.name}` });
  await expect(summary).toBeVisible();
  const row = summary.locator('xpath=..');
  // A saved message above the list moves the rows down, and Safari does not
  // hold the scroll position, so a tap at robot speed can miss. Tap until open.
  const isOpen = () => row.evaluate((el) => (el as HTMLDetailsElement).open);
  await expect(async () => {
    if (!(await isOpen())) await summary.click();
    expect(await isOpen()).toBe(true);
  }).toPass();
  return row;
}

async function moveTo(page: Page, from: number, to: number, person: Person) {
  const row = await controls(page, from, person);
  await row.getByRole('combobox', { name: 'Move To' }).selectOption(`${TABLE_ID}/${to}`);
  await row.getByRole('button', { name: called('Move Player') }).click();
}

async function checkIn(page: Page, n: number, person: Person) {
  await (await controls(page, n, person)).getByRole('button', { name: called('Check In Player') }).click();
}

async function release(page: Page, n: number, person: Person) {
  await (await controls(page, n, person)).getByRole('button', { name: called('Release Seat') }).click();
  await page.getByRole('dialog').getByRole('button', { name: called('Release Seat') }).click();
}

test('a seat claimed, moved and released on one phone appears on the other', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  const host = await hostDesk(browser, room, baseURL!);
  const ana = await player(browser, room, ANA, baseURL!);
  await expect(seat(host, 5)).toHaveAccessibleName(/^Seat 5, Open/i);

  await seat(ana, 5).click();
  await ana.getByRole('dialog').getByRole('button', { name: called('Lock It Up') }).click();
  await expect(seat(ana, 5)).toHaveAccessibleName(/^Seat 5, Your Seat, Reserved/i);
  await expect(seat(host, 5)).toHaveAccessibleName(/^Seat 5, Ana Rivers, Reserved/i);

  await moveTo(host, 5, 7, ANA);
  await expect(seat(ana, 7)).toHaveAccessibleName(/^Seat 7, Your Seat, Reserved/i);
  await expect(seat(ana, 5)).toHaveAccessibleName(/^Seat 5, Open/i);

  await release(host, 7, ANA);
  await expect(seat(ana, 7)).toHaveAccessibleName(/^Seat 7, Open/i);
  expect(room.changes.map((c) => [c.user === HOST.id ? 'host' : 'ana', c.action])).toEqual([['ana', 'claim'], ['host', 'move'], ['host', 'release']]);
  await sameDocument(host);
  await sameDocument(ana);
});

test('two players see each other take and give up a seat', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  const ana = await player(browser, room, ANA, baseURL!);
  const ben = await player(browser, room, BEN, baseURL!);

  await seat(ana, 3).click();
  await ana.getByRole('dialog').getByRole('button', { name: called('Lock It Up') }).click();
  await expect(seat(ben, 3)).toHaveAccessibleName(/^Seat 3, Ana Rivers, Reserved, Not Available To Reserve/i);
  await expect(seat(ben, 3)).toHaveAttribute('aria-disabled', 'true');
  await expect(seat(ben, 4)).toHaveAccessibleName(/^Seat 4, Open, Select To Reserve/i);

  await lineup(ana).getByRole('button', { name: called('Not Coming') }).click();
  await ana.getByRole('dialog').getByRole('button', { name: called('Update RSVP') }).click();
  await expect(seat(ben, 3)).toHaveAccessibleName(/^Seat 3, Open, Select To Reserve/i);
  await sameDocument(ana);
  await sameDocument(ben);
});

test('a player offline sees the honest state, queues nothing, and recovers the live lineup', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  const ana = await player(browser, room, ANA, baseURL!);
  await expect(seat(ana, 2)).toHaveAccessibleName(/^Seat 2, Your Seat/i);

  await room.goOffline(ana);
  await expect(lineup(ana).getByRole('alert')).toHaveText('Offline. Reconnect To Verify Your Seat. No Changes Will Be Queued.');
  await expect(lineup(ana).getByText(/^Last Verified At .* Table 1 · Seat 2\. May Have Changed\.$/)).toBeVisible();
  // Nothing that could be tapped into a queue, and nothing in one.
  await expect(lineup(ana).getByRole('group', { name: /^Table 1 Seats/i })).toHaveCount(0);
  for (const name of ['Coming', 'Not Coming', 'I’m Here', 'Running Late']) await expect(lineup(ana).getByRole('button', { name: called(name) })).toHaveCount(0);
  await expect(lineup(ana).getByText('Working From This Phone', { exact: false })).toHaveCount(0);
  expect(await ana.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('hg-offline')))).toEqual([]);

  // The host moved them and somebody else sat down while the phone was out.
  room.elsewhere(HOST, 'move', { reservation: room.seatOf(ANA)!.id, table: TABLE_ID, seat: 8 });
  room.elsewhere(BEN, 'claim', { seat: 2 });
  await room.goOnline(ana);
  await expect(seat(ana, 8)).toHaveAccessibleName(/^Seat 8, Your Seat/i);
  await expect(seat(ana, 2)).toHaveAccessibleName(/^Seat 2, Ben Stone/i);
  await expect(lineup(ana).getByRole('alert')).toHaveCount(0);
  expect(room.changes, 'the phone sent no change of its own').toEqual([]);
  // Live again: the next change arrives by itself.
  await connected(ana);
  room.elsewhere(BEN, 'no', {});
  await expect(seat(ana, 2)).toHaveAccessibleName(/^Seat 2, Open/i);
  await sameDocument(ana);
});

test('a player with bars but no service keeps the lineup, is told it may have changed, and it corrects itself', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  const ana = await player(browser, room, ANA, baseURL!);
  await expect(seat(ana, 2)).toHaveAccessibleName(/^Seat 2, Your Seat/i);

  // The browser still says it is online; the next read gets no answer.
  room.loseService(ana);
  room.signal();
  await expect(lineup(ana).getByText('Showing What Was Last Verified, It May Have Changed.', { exact: false })).toBeVisible();
  await expect(seat(ana, 2)).toHaveAccessibleName(/^Seat 2, Your Seat/i);
  await expect(ana.getByText('Schedule Unavailable', { exact: false })).toHaveCount(0);

  room.elsewhere(HOST, 'move', { reservation: room.seatOf(ANA)!.id, table: TABLE_ID, seat: 8 });
  room.serviceReturns(ana);
  await expect(seat(ana, 8)).toHaveAccessibleName(/^Seat 8, Your Seat/i, { timeout: 25_000 });
  await expect(lineup(ana).getByText('It May Have Changed', { exact: false })).toHaveCount(0);
  await sameDocument(ana);
});

// Locking the phone: the browser reports the page hidden. Playwright has no
// API for it, so the two properties the components read are replaced.
const hide = (page: Page, hidden: boolean) => page.evaluate((value) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
}, hidden);
const banner = (page: Page, text: string) => expect(lineup(page).getByRole('status').filter({ hasText: 'Working From This Phone' })).toHaveText(`Offline · Working From This Phone · ${text} Waiting To Send`);

test('a host works offline and the changes are sent in order, exactly once', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  room.reserve(BEN, 4);
  const host = await hostDesk(browser, room, baseURL!);
  const ben = await player(browser, room, BEN, baseURL!);

  await room.goOffline(host);
  await banner(host, '0 Changes');
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Reserved/i);

  // Each change shows on this phone at once, and a second move starts from
  // the seat the first one chose.
  await checkIn(host, 2, ANA);
  await banner(host, '1 Change');
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);
  await expect((await controls(host, 2, ANA)).getByRole('button', { name: called('Check In Player') })).toHaveCount(0);
  await moveTo(host, 4, 6, BEN);
  await banner(host, '2 Changes');
  await expect(seat(host, 6)).toHaveAccessibleName(/^Seat 6, Ben Stone/i);
  await expect(seat(host, 4)).toHaveAccessibleName(/^Seat 4, Open/i);
  await moveTo(host, 6, 9, BEN);
  await release(host, 2, ANA);
  await banner(host, '4 Changes');
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Open/i);
  expect(room.changes, 'nothing is sent while offline').toEqual([]);

  // The phone finds a network before anything gets through: nothing is lost.
  await room.goOnlineWithoutService(host);
  await expect(lineup(host).getByText('Still Reconnecting · 4 Changes Waiting.')).toBeVisible();
  await banner(host, '4 Changes');
  await expect(seat(host, 9)).toHaveAccessibleName(/^Seat 9, Ben Stone/i);
  room.serviceReturns(host);
  await expect(lineup(host).getByText('4 Offline Changes Sent.')).toBeVisible({ timeout: 25_000 });
  expect(room.changes.map((c) => [c.action, c.refused])).toEqual([['checkin', null], ['move', null], ['move', null], ['release', null]]);
  await expect(lineup(host).getByText('Working From This Phone', { exact: false })).toHaveCount(0);
  expect(new Set(room.changes.map((c) => c.input.idem)).size, 'one key per change').toBe(4);
  expect(room.changes.every((c) => typeof c.input.idem === 'string')).toBe(true);
  expect(room.seats.map((s) => s.seat)).toEqual([9]);
  await expect(seat(host, 9)).toHaveAccessibleName(/^Seat 9, Ben Stone/i);
  await expect(seat(ben, 9)).toHaveAccessibleName(/^Seat 9, Your Seat/i);

  // Another drop and return finds nothing left to send.
  await room.goOffline(host);
  await banner(host, '0 Changes');
  const before = room.reads(host);
  await room.goOnline(host);
  await expect.poll(() => room.reads(host)).toBeGreaterThan(before);
  expect(room.changes).toHaveLength(4);
  await sameDocument(host);
});

test('a host change the room refuses is reported and dropped, and the rest still go', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  room.reserve(BEN, 4);
  const host = await hostDesk(browser, room, baseURL!);

  await room.goOffline(host);
  await banner(host, '0 Changes');
  await moveTo(host, 4, 6, BEN);
  await checkIn(host, 2, ANA);
  await banner(host, '2 Changes');
  // A co-host moved Ben first. The stale move must not overwrite it.
  room.elsewhere(HOST, 'move', { reservation: room.seatOf(BEN)!.id, table: TABLE_ID, seat: 8 });

  await room.goOnline(host);
  await expect(lineup(host).getByText('1 Offline Change Sent · 1 Needs Review, The Lineup Changed While You Were Offline.')).toBeVisible();
  expect(room.changes.map((c) => [c.action, c.refused])).toEqual([['move', 'SEAT_CHANGED'], ['checkin', null]]);
  await expect(lineup(host).getByText(/Saved On This Phone/)).toHaveCount(0);
  const table = lineup(host).getByRole('group', { name: /^Table 1 Seats/i });
  await table.scrollIntoViewIfNeeded();
  await expect(table.getByRole('button', { name: /^Seat \d+,/i })).toHaveCount(9);
  await expect(lineup(host).getByRole('listitem').filter({ hasText: 'Ben Stone' }).filter({ hasText: 'Seat 8' })).toHaveCount(1);
  await expect(seat(host, 8)).toHaveAccessibleName(/^Seat 8, Ben Stone/i);
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);
  await expect(lineup(host).getByText('Working From This Phone', { exact: false })).toHaveCount(0);
  expect(await host.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith('hg-offline-queue')).map(([, v]) => v))).toEqual(['[]']);
  await sameDocument(host);
});

test('a host desk opened again without a signal keeps its waiting changes, and a lost answer is not applied twice', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  const host = await hostDesk(browser, room, baseURL!);

  await room.goOffline(host);
  await checkIn(host, 2, ANA);
  await banner(host, '1 Change');
  // The host pockets the phone and takes it out again, still without a signal.
  await hide(host, true);
  await expect(lineup(host)).toHaveCount(0);
  await hide(host, false);
  await banner(host, '1 Change');
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);

  // The room checks Ana in, but the answer never reaches the phone.
  room.loseNextAnswer = true;
  await room.goOnline(host);
  await expect(lineup(host).getByText('1 Offline Change Sent.')).toBeVisible({ timeout: 25_000 });
  expect(room.changes.map((c) => [c.action, c.refused])).toEqual([['checkin', null], ['checkin', null]]);
  expect(new Set(room.changes.map((c) => c.input.idem)).size, 'the same change, sent again').toBe(1);
  expect(room.arrivals, 'Ana arrived once').toBe(1);
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);
  await sameDocument(host);
});

test('a host with bars but no service keeps working, and the phone recovers by itself', async ({ browser, baseURL }) => {
  const room = new HomeGamesRoom();
  room.reserve(ANA, 2);
  const host = await hostDesk(browser, room, baseURL!);

  // The browser never reports offline here: the desk learns it from a read
  // that gets no answer, and no event announces that service is back.
  room.loseService(host);
  room.signal();
  await banner(host, '0 Changes');
  await checkIn(host, 2, ANA);
  await banner(host, '1 Change');
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);
  expect(room.changes).toEqual([]);

  room.serviceReturns(host);
  await expect(lineup(host).getByText('1 Offline Change Sent.')).toBeVisible({ timeout: 25_000 });
  await expect(lineup(host).getByText('Working From This Phone', { exact: false })).toHaveCount(0);
  expect(room.changes.map((c) => [c.action, c.refused])).toEqual([['checkin', null]]);
  await expect(seat(host, 2)).toHaveAccessibleName(/^Seat 2, Ana Rivers, Here/i);
  await sameDocument(host);
});
