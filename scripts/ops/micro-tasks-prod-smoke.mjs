#!/usr/bin/env node
/**
 * Read-only production smoke for Earn Diamonds / Micro Tasks.
 *
 *   node scripts/ops/micro-tasks-prod-smoke.mjs [--base https://smarter.poker]
 *
 * Checks (GET only, nothing is written, nothing is credited):
 *   1. /hub/smarter-rewards answers 200.
 *   2. /api/offerwall/feed refuses an anonymous caller (401), so the route is alive and gated.
 *   3. With SMOKE_BEARER_TOKEN set (a signed-in player token passed by the caller), the feed
 *      returns offers with a title, a positive payout and no raw affiliate suffix.
 *   4. When Playwright is installed, renders the page at a 390x844 phone viewport and checks
 *      that nothing overflows horizontally. Skipped, not failed, when Playwright is absent.
 * Exit code 0 when every executed check passes, 1 otherwise.
 */

const VIEWPORT = Object.freeze({ width: 390, height: 844 });
const RAW_SUFFIX = /\s-\s(?:ANDROID|IOS)\b|\[(?:IOS|ANDROID)[^\]]*\]|\s-\sCPI\b/i;

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const base = String(argValue('--base', process.env.SMOKE_BASE_URL || 'https://smarter.poker')).replace(/\/+$/, '');
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

async function get(path, headers = {}) {
  const started = Date.now();
  const response = await fetch(`${base}${path}`, { headers: { 'user-agent': 'micro-tasks-prod-smoke/1', ...headers }, redirect: 'manual' });
  return { response, ms: Date.now() - started };
}

async function pageCheck() {
  try {
    const { response, ms } = await get('/hub/smarter-rewards');
    record('rewards page responds', response.status === 200 || response.status === 308, `${response.status} in ${ms}ms`);
  } catch (error) {
    record('rewards page responds', false, error?.message);
  }
}

async function anonymousFeedCheck() {
  try {
    const { response } = await get('/api/offerwall/feed');
    record('feed refuses anonymous callers', response.status === 401, `status ${response.status}`);
  } catch (error) {
    record('feed refuses anonymous callers', false, error?.message);
  }
}

async function signedInFeedCheck() {
  const token = String(process.env.SMOKE_BEARER_TOKEN || '').trim();
  if (!token) {
    console.log('SKIP signed-in feed shape (set SMOKE_BEARER_TOKEN to enable)');
    return;
  }
  try {
    const { response, ms } = await get('/api/offerwall/feed?sort=for_you', { authorization: `Bearer ${token}` });
    const body = await response.json().catch(() => ({}));
    const offers = Array.isArray(body?.offers) ? body.offers : [];
    record('signed-in feed returns offers', response.status === 200 && offers.length > 0, `${offers.length} offers in ${ms}ms`);
    const bad = offers.filter((offer) => !offer?.title || !(Number(offer?.payoutDiamonds) > 0) || RAW_SUFFIX.test(String(offer.title)));
    record('offer copy is clean and paid', bad.length === 0, `${bad.length} offers failed`);
    record('feed stays under 800ms', ms < 800, `${ms}ms`);
  } catch (error) {
    record('signed-in feed returns offers', false, error?.message);
  }
}

async function viewportCheck() {
  let playwright = null;
  try {
    playwright = await import('playwright');
  } catch {
    console.log('SKIP 390x844 viewport render (playwright is not installed)');
    return;
  }
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.goto(`${base}/hub/smarter-rewards`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record('390x844 has no horizontal overflow', overflow <= 1, `overflow ${overflow}px`);
  } catch (error) {
    record('390x844 has no horizontal overflow', false, error?.message);
  } finally {
    await browser.close();
  }
}

await pageCheck();
await anonymousFeedCheck();
await signedInFeedCheck();
await viewportCheck();

const failed = results.filter((row) => !row.ok);
console.log(`${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
