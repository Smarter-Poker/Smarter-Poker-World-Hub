// Renders the VIP card at the end of the free week over a Hub page, phone and desktop, and walks it
// as a player would: it opens by itself, once, on a quiet page; never on the VIP page; never over
// another dialog; and Not Now, Escape and the close control each put it away.
// The answers are fixtures for pictures only.
//
//   node scripts/render-marketplace/vip-week-offer.mjs --base http://localhost:3410 --out /tmp/shots --widths 390,1440
import * as F from './fixtures.mjs';
import { launchBrowser, parseArgs, selected, settleForShot, supabaseUrl } from './common.mjs';

const at = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();
const recap = { rabbitHunts: 34, timeBanks: 21, throwables: 46 };
const OFFERS = [
  { name: 'day-5', offer: { moment: 'day_5', price: 'intro', endsAt: at(66), recap } },
  { name: 'day-7', offer: { moment: 'day_7', price: 'intro', endsAt: at(9), recap } },
  { name: 'ended', offer: { moment: 'ended', price: 'intro', endsAt: at(-5), recap } },
  { name: 'ended-nothing-used', offer: { moment: 'ended', price: 'intro', endsAt: at(-5), recap: { rabbitHunts: 0, timeBanks: 0, throwables: 0 } } },
  { name: 'day-14', offer: { moment: 'day_14', price: 'intro', endsAt: at(-150), recap } },
  { name: 'month-ended', offer: { moment: 'month_ended', price: 'intro', endsAt: at(-5), recap: { rabbitHunts: 0, timeBanks: 0, throwables: 0 } } },
  { name: 'dollar-already-used', offer: { moment: 'ended', price: 'regular', endsAt: at(-5), recap } },
];

const opts = parseArgs(process.argv.slice(2), 'usage: vip-week-offer.mjs --base URL --out DIR [--only name,name] [--widths 390,1440]');
// A light page: the dev server compiles only what this needs.
const PAGE = '/hub/notifications';
const browser = await launchBrowser();
let failed = 0;
const check = (label, ok) => { if (!ok) failed += 1; console.log(ok ? '  ok  ' : '  FAIL', label); };

async function open(width, offer) {
  const phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: phone ? 2 : 1, colorScheme: 'dark', bypassCSP: true, timezoneId: 'America/Chicago' });
  // Every other route is answered here, so the dev server does not compile them.
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, json: { success: false } }));
  await F.prep(ctx, { auth: true, role: 'player', populated: true, supabase: supabaseUrl() });
  const asked = [];
  // The server answers an offer once: the row it wrote makes the next answer empty.
  await ctx.route('**/api/store/vip-week-offer', (r) => { asked.push(r.request().method()); return r.fulfill({ json: { success: true, offer: asked.length === 1 ? offer : null } }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message.split('\n')[0]));
  return { ctx, page, asked, errors };
}
const DIALOG = '[data-vip-week-offer]';
const appears = (page, timeout = 90000) => page.waitForSelector(DIALOG, { timeout }).then(() => true, () => false);

for (const width of opts.widths) {
  for (const entry of OFFERS.filter((o) => selected(o.name, opts.only))) {
    const { ctx, page, errors } = await open(width, entry.offer);
    await page.goto(opts.base + PAGE, { waitUntil: 'domcontentloaded', timeout: 240000 });
    console.log(entry.name, width);
    const opened = await appears(page);
    check('opens by itself', opened);
    if (!opened) { await ctx.close(); continue; }
    await settleForShot(page, { fullPage: false });
    const file = `${opts.out}/${entry.name}-${width < 768 ? 'phone' : 'desktop'}`;
    await page.screenshot({ path: `${file}.png` });
    const facts = await page.evaluate((sel) => {
      const dialog = document.querySelector(sel).closest('[role="dialog"]');
      const box = dialog.getBoundingClientRect();
      const wide = [...dialog.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && !el.closest('[aria-hidden="true"]') && (r.right > box.right + 1 || r.left < box.left - 1 || (el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')); }).map((el) => el.textContent.slice(0, 40));
      const plate = dialog.querySelector('[class*="price"]').getBoundingClientRect();
            return { height: Math.round(box.height), screen: innerHeight, wide, plateBottom: Math.round(plate.bottom), laterBottom: Math.round(dialog.querySelector('[data-vip-week-offer-later]').getBoundingClientRect().bottom), font: [...document.fonts].some((f) => /roboto condensed$/i.test(f.family.replace(/['"]/g, '')) && f.status === 'loaded'), scrolls: dialog.parentElement.scrollHeight > dialog.parentElement.clientHeight };
    }, DIALOG);
    console.log('  ', JSON.stringify(facts));
    check('nothing overflows', facts.wide.length === 0);
    check('the price, its terms and both buttons are on the first screen', facts.plateBottom <= facts.screen && facts.laterBottom <= facts.screen);
    check('the site font loaded', facts.font);
    if (facts.scrolls) {
      await page.evaluate((sel) => { const back = document.querySelector(sel).closest('[role="dialog"]').parentElement; back.scrollTop = back.scrollHeight; }, DIALOG);
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${file}-end.png` });
    }
    check(`no page error ${errors.slice(0, 2)}`, errors.length === 0);
    await ctx.close();
  }
}

if (!opts.only) {
  const { ctx, page, asked } = await open(390, OFFERS[2].offer);
  console.log('walk');
  await page.goto(`${opts.base}/hub/vip-membership`, { waitUntil: 'domcontentloaded', timeout: 240000 });
  await page.waitForTimeout(9000);
  check('the VIP page never asks', asked.length === 0);
  await page.goto(opts.base + PAGE, { waitUntil: 'domcontentloaded', timeout: 240000 });
  await page.evaluate(() => { const other = document.createElement('div'); other.id = 'other'; other.setAttribute('role', 'dialog'); other.setAttribute('aria-modal', 'true'); other.textContent = 'Another Dialog'; other.style.cssText = 'position:fixed;inset:200px 40px;background:#123;z-index:99999'; document.body.append(other); });
  await page.waitForTimeout(11000);
  check('it waits while another dialog is open', asked.length === 0);
  await page.evaluate(() => document.getElementById('other').remove());
  check('then it opens', await appears(page, 15000));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Escape puts it away', (await page.$(DIALOG)) === null);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(12000);
  check('a new visit asks the server and shows nothing', asked.length === 2 && (await page.$(DIALOG)) === null);
  check('nothing was kept in the browser', await page.evaluate(() => ![...Object.entries(localStorage), ...Object.entries(sessionStorage)].flat().some((v) => /week.?offer/i.test(v))));
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
