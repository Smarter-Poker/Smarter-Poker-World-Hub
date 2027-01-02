/**
 * Opens Poker Near Me the way a phone does and uses it: map, full screen, a room,
 * search, tonight's tournaments and a room page. Writes { steps, failure } for the alert.
 *
 *   node scripts/qualification/pokerNearMeLive.mjs [report.json] [https://smarter.poker]
 */
import fs from 'node:fs';
import { chromium, webkit, devices } from 'playwright';

const [report, base = 'https://smarter.poker'] = process.argv.slice(2);
const engine = process.env.PNM_LIVE_ENGINE === 'chromium' ? chromium : webkit;
const AREA = { lat: 36.11, lng: -115.17, label: '89109', state: 'NV', source: 'zip', radius: 50, account: null };
const steps = [];

const browser = await engine.launch();
const context = await browser.newContext({ ...devices['iPhone 14 Pro'] });
await context.addInitScript((area) => {
  try { localStorage.setItem('pnm_manual_area_v1', JSON.stringify({ ...area, time: Date.now() - 1000 })); } catch { /* private mode */ }
}, AREA);
// A robot's searches and page views are not players'.
await context.route(/\/api\/poker\/(search-telemetry|search-gaps)/, (route) => route.fulfill({ status: 204, body: '' }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const crashes = [];
// Safari's engine reports our own request, cut off because the check opened the next page, as an error
// "due to access control checks". Our own address has no such check to fail, so that is not a crash.
// Nor is an advertising pixel's own request: its server answering badly stops nothing a player sees.
const cutOff = /^\S*\/(smarter\.poker|pixel-config\.reddit\.com)\/\S* due to access control checks\.?$/;
// A browser's own note that a resize was measured one frame late. Nothing stopped.
const lateResize = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)\.?$/;
page.on('pageerror', (error) => { if (![cutOff, lateResize].some((note) => note.test(String(error.message).trim()))) crashes.push(String(error.message).slice(0, 160)); });

async function step(name, run) {
  const started = Date.now();
  try {
    const detail = await run();
    if (crashes.length) throw new Error(`the page crashed: ${crashes.splice(0).join(' | ')}`);
    steps.push({ name, ok: true, ms: Date.now() - started, detail });
    console.log(`PASS ${name}: ${detail}`);
  } catch (error) {
    crashes.length = 0;
    steps.push({ name, ok: false, ms: Date.now() - started, error: String(error.message).split('\n')[0].slice(0, 300) });
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
const need = (ok, message) => { if (!ok) throw new Error(message); };
const open = async (path) => {
  const response = await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 60000 });
  need(response?.ok(), `${path} answered ${response?.status()}`);
};

// Every other step has an area. A first visit has none, and that map was empty for weeks.
await step('A first visit sees the whole country on the map', async () => {
  const visitor = await browser.newContext({ ...devices['iPhone 14 Pro'] });
  try {
    await visitor.route(/\/api\/poker\/(search-telemetry|search-gaps)/, (route) => route.fulfill({ status: 204, body: '' }));
    const first = await visitor.newPage();
    await first.goto(`${base}/hub/poker-near-me/map`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await first.waitForFunction(() => Number(document.querySelector('[data-map-total-count]')?.getAttribute('data-map-total-count')) >= 300
      && document.querySelectorAll('.pnm-painted-marker, .pnm-painted-cluster').length >= 3, null, { timeout: 45000 });
    return `${await first.locator('[data-map-total-count]').first().getAttribute('data-map-total-count')} rooms`;
  } finally { await visitor.close(); }
});
await step('Rooms appear on the map', async () => {
  await open('/hub/poker-near-me/map');
  await page.waitForFunction(() => document.querySelectorAll('.pnm-painted-marker, .pnm-painted-cluster').length >= 3, null, { timeout: 45000 });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  need(wide <= 1, `the page is ${wide}px wider than the phone`);
  return `${await page.locator('.pnm-painted-marker, .pnm-painted-cluster').count()} pins`;
});
await step('A tapped map fills the screen', async () => {
  const map = page.locator('.pnm-map-surface .leaflet-container').first();
  await map.scrollIntoViewIfNeeded();
  const box = await map.boundingBox();
  // A corner, so the tap does not land on a pin.
  await page.touchscreen.tap(box.x + box.width - 24, box.y + 90);
  await page.waitForSelector('.pnm-map-surface--fullscreen', { timeout: 10000 });
  const width = await page.locator('.pnm-map-surface--fullscreen').first().evaluate((el) => el.getBoundingClientRect().width);
  need(width >= 390, `full screen is only ${width}px wide`);
  return `${width}px wide`;
});
// Measured and touched, not only present: on 2027-01-01 both of these were on the page and
// neither could be used.
await step('The full screen controls are whole and can be tapped', async () => {
  const where = page.getByRole('button', { name: 'Show Where I Am' });
  await where.waitFor({ timeout: 10000 });
  const found = await page.locator('.pnm-map-overlay-stack').first().evaluate((stack) => [...stack.querySelectorAll('button, [role="button"]')].map((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { name: (el.getAttribute('aria-label') || el.textContent || '').trim(), width: Math.round(box.width), height: Math.round(box.height), inside: box.left >= 0 && box.right <= innerWidth, hit: Boolean(hit && (el === hit || el.contains(hit))) };
  }));
  const bad = found.filter((one) => one.width < 60 || one.height > 64 || one.height < 44 || !one.inside || !one.hit);
  need(found.length >= 2 && !bad.length, `cannot be used: ${JSON.stringify(bad.length ? bad : found)}`);
  await page.getByRole('button', { name: 'Map Key' }).tap();
  const key = page.locator('.venue-map-legend').first();
  const words = await key.innerText();
  for (const label of ['You Are Here', 'A Poker Room', 'A Room You Saved', 'Rooms Close Together']) need(words.includes(label), `the map key does not say ${label}`);
  need(await key.evaluate((el) => el.scrollWidth - el.clientWidth <= 1), 'a label in the map key is cut off');
  await page.getByRole('button', { name: 'Map Key' }).tap();
  return found.map((one) => `${one.name} ${one.width}x${one.height}`).join(', ');
});
await step('The map says where the player is, and a room opens from it', async () => {
  need(await page.locator('.pnm-you-are-here').count() === 1, 'no You Are Here pin');
  await open('/hub/poker-near-me/venues');
  await page.locator('.pnm-leaflet-map').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('.pnm-leaflet-map [title] .pnm-painted-marker, .pnm-leaflet-map .pnm-painted-cluster'), null, { timeout: 20000 });
  const pins = page.locator('.pnm-leaflet-map .leaflet-marker-icon[title]:not(.user-location-pin)').filter({ has: page.locator('.pnm-painted-marker') });
  let room = null;
  // Some pins are tournament series, which open their own page.
  for (let index = 0; index < Math.min(8, await pins.count()) && !room; index += 1) {
    await pins.nth(index).tap({ timeout: 4000 }).catch(() => {});
    const details = page.locator('.venue-popup .fsp-trigger').last();
    if (/\/hub\/venues\/\d+/.test(await details.getAttribute('data-url', { timeout: 4000 }).catch(() => '') || '')) { room = await details.getAttribute('data-title'); await details.tap(); }
  }
  if (!room) return 'only groups and series are drawn here';
  await page.getByRole('dialog', { name: room }).waitFor({ timeout: 15000 });
  return `${room} opened over the map`;
});
await step('Search finds rooms in a named city', async () => {
  await open('/hub/poker-near-me/more');
  await page.waitForTimeout(3000);
  await page.locator('button[aria-label="Search Poker Near Me"]').first().click();
  const input = page.locator('.gso-console-input').first();
  await input.fill('poker in tampa');
  await input.press('Enter');
  await page.waitForFunction(() => /Tampa/.test(document.querySelector('.gso-console-overlay')?.innerText || ''), null, { timeout: 30000 });
  const text = await page.locator('.gso-console-overlay').innerText();
  need(!/No Results Found/.test(text), 'search answered No Results Found');
  return 'Tampa rooms listed';
});
await step('Today has tournaments', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  const response = await context.request.get(`${base}/api/poker/daily-tournaments?exact_date=${today}&limit=999&compact=1`);
  need(response.ok(), `schedule answered ${response.status()}`);
  const rooms = (await response.json()).totalVenues;
  need(rooms >= 40, `only ${rooms} rooms have a tournament today`);
  return `${rooms} rooms`;
});
// Answers first is the whole redesign of 2027-01-02. It is measured, not only present: games, hours,
// rake and distance were all on the page before, two screens down under a sign-up box.
await step('A room page answers on its first screen', async () => {
  await open('/hub/venues/3096');
  const answers = page.locator('[data-testid="room-answer"] dl > div');
  await answers.first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(3000);
  const found = await answers.evaluateAll((all) => all.map((one) => ({ text: one.innerText.replace(/\s+/g, ' ').trim(), bottom: one.getBoundingClientRect().bottom })));
  need(found.length === 4 && found.every((one) => one.text), `it gives ${found.length} answers of 4`);
  const low = found.find((one) => one.bottom > 760);
  need(!low, `"${low?.text}" is below the first screen`);
  need(await page.locator('[data-testid="guest-conversion-bar"]').count() === 0, 'a sign-up bar covers it');
  return found.map((one) => one.text).join(' | ').slice(0, 160);
});
await step('The front page names a place to play', async () => {
  await open('/hub/poker-near-me/lobby');
  const pick = page.locator('[data-testid="tonight-pick"]');
  await pick.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="tonight-first"]'), null, { timeout: 30000 });
  const words = (await pick.innerText()).replace(/\s+/g, ' ');
  need(/Away/.test(words), `it does not say how far: ${words.slice(0, 120)}`);
  return words.slice(0, 140);
});
await step('The Live Games map has pins on a first visit', async () => {
  const visitor = await browser.newContext({ ...devices['iPhone 14 Pro'] });
  try {
    const first = await visitor.newPage();
    await first.goto(`${base}/hub/poker-near-me/live-games`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const toggle = first.locator('.pnm-live-map-toggle');
    await toggle.waitFor({ timeout: 30000 });
    await first.waitForTimeout(3000);
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    const pins = first.locator('#pnm-live-games-map :is(.pnm-painted-marker, .pnm-painted-cluster)');
    await pins.first().waitFor({ state: 'attached', timeout: 30000 });
    return `${await pins.count()} pins`;
  } finally { await visitor.close(); }
});
await step('A table estimate says what it rests on', async () => {
  const feed = await (await context.request.get(`${base}/api/poker/live-tables`)).json();
  const room = feed.venues?.find((one) => one.tables_running_simulated > 0 && one.venue_id);
  if (!room) return 'no room has an estimate right now';
  await open(`/hub/venues/${room.venue_id}`);
  const line = page.locator('[data-testid="estimate-basis"]').first();
  for (let down = 0; down < 8 && !(await line.count()); down += 1) { await page.mouse.wheel(0, 700).catch(() => {}); await page.evaluate(() => window.scrollBy(0, 700)); await page.waitForTimeout(700); }
  need(await line.count(), `room ${room.venue_id} shows a count and not what it rests on`);
  return line.innerText();
});

await step('A city page starts with its next tournaments, and one opens', async () => {
  await open('/hub/poker-near-me/in/nv/las-vegas');
  const list = page.locator('[data-testid="city-next-up"] a');
  need(await list.count(), 'Las Vegas lists no coming tournament');
  const name = (await list.first().locator('strong').innerText()).trim();
  const opened = await context.request.get(base + await list.first().getAttribute('href'));
  need(opened.ok(), `${name} answered ${opened.status()}`);
  return `${await list.count()} listed, first ${await list.first().locator('b').innerText()} ${name}`;
});
await step('A shared room has its own picture', async () => {
  const html = await (await context.request.get(`${base}/hub/venues/3096`)).text();
  const image = /property="og:image" content="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, '&');
  need(image?.includes('/api/og/venue-card'), `the picture is ${image}`);
  const picture = await context.request.get(image.replace('https://smarter.poker', base));
  need(picture.ok() && /image\/png/.test(picture.headers()['content-type'] || ''), `the picture answered ${picture.status()}`);
  return `${(await picture.body()).length} bytes`;
});

// On January 1, 2027 the bar poker list on Home Games Near Me was 24px wide on a phone. The page
// was no wider than the screen and every word was there, so nothing that looks for those saw it.
await step('The bar poker list fills the phone on every page that holds it', async () => {
  const seen = [];
  for (const path of ['/hub/home-games', '/hub/home-games/near-me', '/hub/home-games/in/fl']) {
    await open(path);
    const head = page.locator('button', { hasText: 'Public Poker Nights' }).first();
    await head.waitFor({ state: 'attached' });
    await page.waitForTimeout(3000);
    const width = await head.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    need(width >= 280, `${path} shows it ${width}px wide`);
    seen.push(width);
  }
  return `${seen.join(', ')}px wide`;
});

// On 2027-01-02 a redesign passed every step above and its pages jumped while they loaded. Chrome's engine
// says how far; the limits are about twice what a slow phone gets on a normal day.
if (!process.env.PNM_LIVE_ENGINE) {
  const chrome = await chromium.launch();
  for (const [name, path, area, slowest] of [
    ['The front page', '/hub/poker-near-me/lobby', false, 12000], ['The front page, for a player who came back', '/hub/poker-near-me/lobby', true, 14000],
    ['A room page', '/hub/venues/3096', false, 12000], ['Daily Tournaments', '/hub/daily-tournaments', true, 12000],
    ['Live Games', '/hub/poker-near-me/live-games', false, 14000], ['The map', '/hub/poker-near-me/map', false, 16000],
  ]) {
    await step(`${name} loads in time and does not jump`, async () => {
      const phone = await chrome.newContext({ ...devices['Pixel 7'] });
      try {
        const tab = await phone.newPage();
        const wire = await phone.newCDPSession(tab);
        await wire.send('Network.enable');
        await wire.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 204800, uploadThroughput: 84375 });
        await wire.send('Emulation.setCPUThrottlingRate', { rate: 3 });
        await tab.addInitScript((saved) => {
          if (saved) localStorage.setItem('pnm_manual_area_v1', saved);
          Object.assign(window, { pnmMoved: 0, pnmMain: 0, pnmWhat: [] });
          new PerformanceObserver((list) => { for (const entry of list.getEntries()) { if (!entry.hadRecentInput) { window.pnmMoved += entry.value; window.pnmWhat.push(`${entry.value.toFixed(2)} ${entry.sources[0]?.node?.className || ''}`.slice(0, 50)); } } }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => { window.pnmMain = list.getEntries().at(-1).startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
        }, area ? JSON.stringify({ ...AREA, time: Date.now() - 1000 }) : '');
        const opened = await tab.goto(base + path, { waitUntil: 'load', timeout: 90000 });
        need(opened?.ok(), `answered ${opened?.status()}`);
        await tab.waitForTimeout(8000);
        const { moved, main, what } = await tab.evaluate(() => ({ moved: window.pnmMoved, main: Math.round(window.pnmMain), what: window.pnmWhat }));
        need(moved < 0.1, `it moved ${moved.toFixed(2)}, and 0.1 is the limit: ${what.join(', ')}`);
        need(main > 0 && main < slowest, `its main part took ${(main / 1000).toFixed(1)} seconds, and ${slowest / 1000} is the limit`);
        return `moved ${moved.toFixed(3)}, main part in ${(main / 1000).toFixed(1)}s`;
      } finally { await phone.close(); }
    });
  }
  await chrome.close();
}

await browser.close();
const failed = steps.find((s) => !s.ok);
if (report) fs.writeFileSync(report, JSON.stringify({ steps, failure: failed ? `${failed.name}: ${failed.error}` : null }, null, 2));
process.exit(failed ? 1 : 0);
