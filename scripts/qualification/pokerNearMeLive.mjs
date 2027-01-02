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
page.on('pageerror', (error) => crashes.push(String(error.message).slice(0, 160)));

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
await step('A room page opens', async () => {
  await open('/hub/venues/3096');
  await page.waitForSelector('h1', { timeout: 20000 });
  return (await page.locator('h1').first().innerText()).slice(0, 60);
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

await browser.close();
const failed = steps.find((s) => !s.ok);
if (report) fs.writeFileSync(report, JSON.stringify({ steps, failure: failed ? `${failed.name}: ${failed.error}` : null }, null, 2));
process.exit(failed ? 1 : 0);
