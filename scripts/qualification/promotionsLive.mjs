// Daily live check of the Promotions page and its Micro Tasks on
// https://smarter.poker, as a signed-in player sees them on a phone (393px and
// 375px). Signs in only as the isolated fixture (scripts/ci/vip-menu-qa-identity.mjs),
// never the brand account, the owner or an admin. It holds no password and no
// service credential: the workflow's previous step mints one password-less
// session and passes it here as a file.
//
// It changes nothing and never starts a partner task. On this visit Launch Task is
// never pressed; promotionsLaunchLive.mjs presses it on a visit of its own, with
// every answer given inside the browser. Every /api/offerwall address except the feed is aborted in the
// browser, every host that is not ours is aborted, and the page's own counters
// are answered inside the browser (promotionsLiveExpectations.mjs decides, one
// request at a time). It opens a task's details and closes them again.
//
// Outcomes are named in promotionsLiveExpectations.mjs. "could-not-tell" is
// never a pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { chromium, devices } from 'playwright';
import { assertVipMenuQaUser, VIP_MENU_QA_DEVICE_ID } from '../ci/vip-menu-qa-identity.mjs';
import {
  pastTheTerms,
  readsTheTerms,
  FEED_LIMIT_MS,
  PHONE_WIDTHS,
  diamondsIn,
  isCount,
  isPageOwnError,
  onlyTheSurvey,
  overallOutcome,
  partnerTasksIn,
  publicText,
  requestVerdict,
  textProblems,
} from './promotionsLiveExpectations.mjs';
import { checkLaunches } from './promotionsLaunchLive.mjs';

const base = 'https://smarter.poker';

class Named extends Error {
  constructor(outcome, message) {
    super(message);
    this.outcome = outcome;
  }
}

/** Without a sign-in the feed must refuse, in JSON, and never answer with a page. */
export async function checkAnonymousFeed(fetchImpl = fetch) {
  const surface = 'anonymous-feed';
  let res;
  try {
    res = await fetchImpl(`${base}/api/offerwall/feed`, { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    return { surface, outcome: 'site-down', error: `the feed did not answer a signed-out caller: ${error.message}` };
  }
  if (res.status === 429) return { surface, outcome: 'could-not-tell', error: 'the feed rate-limited the signed-out call' };
  const body = await res.json().catch(() => null);
  const json = /application\/json/i.test(res.headers.get('content-type') || '') && typeof body?.error === 'string';
  if (res.status === 401 && json) return { surface, outcome: 'pass' };
  return { surface, outcome: 'feed-failed', error: `a signed-out caller got ${res.status}${json ? '' : ' without a JSON error'}, not a JSON 401` };
}

/** Nothing that could start, count, claim or pay ever leaves this browser. */
export async function guardRequests(context, blocked, decide = requestVerdict) {
  await context.route('**/*', async (route) => {
    const request = route.request();
    const { verdict, answer } = decide({ method: request.method(), url: request.url(), sent: request.postData?.() });
    if (verdict === 'allow') {
      if (!readsTheTerms(request.url()) || !['GET', 'POST'].includes(request.method())) return route.continue();
      try {
        const response = await route.fetch();
        return await route.fulfill({ response, json: pastTheTerms(await response.json()) });
      } catch {
        return route.abort('failed').catch(() => {});
      }
    }
    blocked.push({ method: request.method(), url: request.url().replace(/[?#].*$/, ''), verdict });
    if (verdict === 'abort') return route.abort('blockedbyclient');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(answer ?? null),
    });
  });
}

/** The first-visit questions, answered as a player does (see vipMenuLive.mjs, 2026-12-18). */
export async function answerFirstVisit(page) {
  const sameDevice = page.getByRole('alertdialog').filter({ hasText: 'Is This The Same Device?' });
  if (await sameDevice.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false)) {
    await sameDevice.getByRole('button', { name: 'This Is A New Device' }).click();
    await sameDevice.waitFor({ state: 'hidden', timeout: 30_000 });
  }
  const welcome = page.locator('[role="dialog"], [role="alertdialog"], [aria-modal="true"]').filter({ hasText: 'Welcome To Poker Arena' }).first();
  if (await welcome.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true, () => false)) {
    await welcome.getByRole('checkbox', { name: 'I Understand And Agree To These Terms' }).click();
    await welcome.getByRole('button', { name: 'Enter Poker Arena' }).click();
    await welcome.waitFor({ state: 'hidden', timeout: 30_000 });
  }
}

/** Taps, and when something covers the control names it instead of timing out bare. */
export async function tap(page, target, what, outcome) {
  try {
    await target.click({ timeout: 20_000 });
  } catch (error) {
    const covering = await page.evaluate(() => [...document.querySelectorAll('[role="alertdialog"], [role="dialog"], [aria-modal="true"]')]
      .filter((el) => el.getClientRects().length)
      .map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160)));
    if (covering.length) throw new Named('could-not-tell', `${what} is covered by ${JSON.stringify(covering)}`);
    throw new Named(outcome, `${what} could not be tapped: ${error.message.split('\n')[0]}`);
  }
}

/** How far the page, or a scroller around `selector`, can be dragged sideways. */
function sidewaysPixels(page, selector, width) {
  return page.evaluate(({ from, wide }) => {
    const root = document.documentElement;
    const held = (el) => ['hidden', 'clip'].includes(getComputedStyle(el).overflowX);
    // A phone widens its own window to fit content that is too wide, and can
    // then be dragged, even where the page hides or clips the overflow.
    let most = window.innerWidth - wide;
    if (!held(root) && !held(document.body)) most = Math.max(most, root.scrollWidth - wide);
    for (let el = document.querySelector(from); el && el !== document.body && el !== root; el = el.parentElement) {
      if (['auto', 'scroll'].includes(getComputedStyle(el).overflowX)) most = Math.max(most, el.scrollWidth - el.clientWidth);
    }
    return most;
  }, { from: selector, wide: width });
}

/** The whole visit at one width. Never throws: the result names what is wrong. */
export async function checkPromotionsPage(context, { url, width, evidence, blocked }) {
  const result = { surface: `${width}px`, problems: [] };
  const problem = (outcome, error) => result.problems.push({ outcome, error });
  const raised = [];
  const page = await context.newPage();
  const shot = async (name) => {
    if (evidence) await page.screenshot({ path: path.join(evidence, `${width}-${name}.png`) }).catch(() => {});
  };
  const look = async (where, selector) => {
    for (const found of textProblems(await page.evaluate(() => document.body.innerText))) problem('bad-text', `${where}: ${found}`);
    const over = await sidewaysPixels(page, selector, width);
    if (over > 1) problem('sideways-scroll', `${where}: the page scrolls ${over}px sideways`);
    await shot(where.toLowerCase().replace(/ /g, '-'));
  };
  page.on('pageerror', (error) => raised.push({ text: `uncaught: ${error.message}`, location: '' }));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const { url: location } = message.location();
    // The browser says "Failed to load resource" without saying which.
    const text = /^Failed to load resource/.test(message.text()) ? `${message.text()} ${location}` : message.text();
    raised.push({ text, location });
  });

  const asked = new Map();
  let answered;
  const feedAnswer = new Promise((resolve) => { answered = resolve; });
  const isFeed = (request) => new URL(request.url()).pathname === '/api/offerwall/feed' && request.method() === 'GET';
  page.on('request', (request) => { if (isFeed(request)) asked.set(request, Date.now()); });
  page.on('requestfailed', (request) => { if (isFeed(request)) answered({ error: request.failure()?.errorText || 'no answer' }); });
  page.on('requestfinished', async (request) => {
    if (!isFeed(request)) return;
    const ms = Date.now() - asked.get(request);
    const response = await request.response();
    answered({ status: response?.status(), ms, body: await response?.json().catch(() => null) });
  });

  try {
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    } catch (error) {
      throw new Named('site-down', `the Promotions page did not load: ${error.message.split('\n')[0]}`);
    }
    if (!response || response.status() >= 500) throw new Named('site-down', `the Promotions page answered ${response ? response.status() : 'nothing'}`);
    await answerFirstVisit(page);

    const pills = page.getByRole('group', { name: 'Offer View' });
    try {
      await pills.waitFor({ state: 'visible', timeout: 45_000 });
    } catch {
      await shot('no-page');
      const now = new URL(page.url()).pathname;
      if (/\/invite\//.test(now)) throw new Named('could-not-tell', `the fixture is not a member of this club: the page sent it to ${now}`);
      if (/\/auth\/|\/login/.test(now)) throw new Named('sign-in-refused', `the page sent the signed-in fixture to ${now}`);
      const words = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim().slice(0, 200);
      throw new Named('could-not-tell', `the Promotions page never drew its pills on ${now}; it says "${words}"`);
    }

    // The feed: asked once by the page itself, exactly as for a player.
    const patience = FEED_LIMIT_MS + 5_000;
    const feed = await Promise.race([feedAnswer, page.waitForTimeout(patience).then(() => null)]);
    if (!feed) {
      throw new Named('feed-failed', asked.size ? `the task feed gave no answer in ${patience / 1000} s` : 'the page never asked for its tasks');
    }
    if (feed.status !== 200) throw new Named('feed-failed', `the task feed ${feed.status ? `answered ${feed.status}` : `failed: ${feed.error}`}`);
    result.feed = { ms: feed.ms, offers: Array.isArray(feed.body?.offers) ? feed.body.offers.length : null, partnerTasks: partnerTasksIn(feed.body?.offers) };
    if (feed.ms > FEED_LIMIT_MS) problem('feed-failed', `the task feed took ${(feed.ms / 1000).toFixed(1)} s; a player should wait at most ${FEED_LIMIT_MS / 1000}`);
    if (!result.feed.offers) throw new Named('tasks-missing', 'the task feed holds no tasks');

    // Counts, not the dashes they hold while loading.
    let counts = [];
    const deadline = Date.now() + 30_000;
    do {
      counts = await pills.getByRole('button').evaluateAll((buttons) => buttons.map((b) => ({
        name: b.querySelector('span')?.textContent?.trim() || '', count: b.querySelector('b')?.textContent?.trim() || '',
      })));
      if (counts.length && counts.every((c) => isCount(c.count))) break;
      await page.waitForTimeout(500);
    } while (Date.now() < deadline);
    result.counts = counts;
    if (!counts.length || !counts.every((c) => isCount(c.count))) {
      problem('counts-missing', `the pills still read ${counts.map((c) => `${c.name} "${c.count}"`).join(', ') || 'nothing'} after 30 s`);
    }
    await look('Promotions', '.promo-view-pills');

    // Micro Tasks: the list, then one task's details.
    await tap(page, pills.getByRole('button', { name: 'Micro Tasks' }), 'the Micro Tasks pill', 'tasks-missing');
    const list = page.getByRole('region', { name: 'Micro Tasks', exact: true });
    // The survey is ours and opens its own page, so a partner task is opened.
    const cards = list.locator('.micro-task-card[role="button"], .micro-task-compact-row[role="button"]').filter({ visible: true });
    try {
      await cards.first().waitFor({ state: 'visible', timeout: 20_000 });
    } catch {
      await shot('no-tasks');
      const words = (await list.innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 200);
      throw new Named('tasks-missing', `the feed holds ${result.feed.offers} tasks and the page lists none; it says "${words}"`);
    }
    await look('Micro Tasks', '.micro-tasks-menu');
    const task = list.locator('.micro-task-card[role="button"]:not([data-featured="true"]), .micro-task-compact-row[role="button"]:not([data-featured="true"])')
      .filter({ visible: true }).first();
    if (!(await task.count())) {
      const key = await list.getByRole('group', { name: 'Choose Tasks' }).locator('button[aria-pressed="true"]').first()
        .innerText({ timeout: 2_000 }).catch(() => '');
      throw new Named('tasks-missing', onlyTheSurvey({ partnerTasks: result.feed.partnerTasks, key }));
    }

    // Built after this check: tested when the page has it, silent when it does not.
    const start = list.getByText('Start Here', { exact: true }).filter({ visible: true }).first();
    if (await start.count()) {
      result.startHere = true;
      const usable = await start.evaluate((el) => {
        for (let up = el; up && up.tagName !== 'SECTION'; up = up.parentElement) {
          if ([...up.querySelectorAll('button, a, [role="button"]')].some((b) => b.getClientRects().length)) return true;
        }
        return false;
      });
      if (!usable) problem('tasks-missing', 'Start Here is shown with nothing to tap');
    }
    const filters = list.locator('button[aria-expanded]').filter({ hasText: /^\s*Filters?\b/i }).filter({ visible: true }).first();
    if (await filters.count()) {
      result.filters = true;
      const was = await filters.getAttribute('aria-expanded');
      await tap(page, filters, 'the Filters button', 'tasks-missing');
      await page.waitForTimeout(500);
      const now = (await filters.count()) ? await filters.getAttribute('aria-expanded') : null;
      if (now === was) problem('tasks-missing', 'the Filters button does not open its filters');
      else if (now !== null) {
        await look('Filters', '.micro-tasks-menu');
        await tap(page, filters, 'the open Filters button', 'tasks-missing');
      }
    }

    await tap(page, task, 'a task', 'task-broken');
    const sheet = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Launch Task' }) }).first();
    try {
      await sheet.waitFor({ state: 'visible', timeout: 15_000 });
    } catch {
      await shot('task-not-open');
      throw new Named('task-broken', `a tapped task did not open its details with a Launch Task button; the page is ${new URL(page.url()).pathname}`);
    }
    const opened = await sheet.evaluate((el) => ({
      title: (el.querySelector('h1, h2, h3')?.innerText || '').trim(),
      details: [...el.querySelectorAll('p, li')].map((p) => p.innerText.trim()).filter(Boolean),
      text: el.innerText,
    }));
    result.task = { title: opened.title, diamonds: diamondsIn(opened.text) };
    if (!opened.title) problem('task-broken', 'the open task has no title');
    // The reward line and the page's own instruction are not the task's words.
    const own = opened.details.filter((line) => !/^[\d,]+ Diamonds\b/i.test(line) && !/^Review The Reward/i.test(line));
    if (!own.length) problem('task-broken', `"${opened.title}" opens without its details`);
    if (!(result.task.diamonds > 0)) problem('task-broken', `"${opened.title}" shows no reward above 0`);
    await look('Open Task', '.micro-task-modal');
    await tap(page, sheet.getByRole('button', { name: /close/i }).first(), 'the Close button', 'task-broken');
    await sheet.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => problem('task-broken', 'the open task does not close'));
  } catch (error) {
    problem(error.outcome || 'could-not-tell', error.message);
  } finally {
    const stopped = blocked.filter((b) => b.verdict === 'abort').map((b) => b.url);
    for (const text of new Set(raised.filter((r) => isPageOwnError(r, stopped)).map((r) => publicText(r.text).slice(0, 300)))) problem('page-error', text);
    await page.close().catch(() => {});
  }
  result.outcome = result.problems[0]?.outcome || 'pass';
  if (result.problems.length) result.error = `${result.surface}: ${result.problems.map((p) => `[${p.outcome}] ${p.error}`).join('; ')}`;
  return result;
}

/** A phone: the real phone user agent, touch, and nothing remembered but the fixture's one device. */
export function phoneContext(browser, { width, session }) {
  return browser.newContext({
    ...devices['Pixel 5'],
    viewport: { width, height: 812 },
    serviceWorkers: 'block',
    locale: 'en-US',
    timezoneId: 'America/Chicago',
  }).then(async (context) => {
    // Only on our own pages: a partner frame must never be handed the session.
    await context.addInitScript(({ authSession, deviceId, origin }) => {
      if (location.origin !== origin || window.top !== window) return;
      localStorage.setItem('smarter-poker-auth', JSON.stringify(authSession));
      localStorage.setItem('ca_device_id', deviceId);
      Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
    }, { authSession: session, deviceId: VIP_MENU_QA_DEVICE_ID, origin: base });
    return context;
  });
}

async function main() {
  const evidence = process.env.PROMOTIONS_EVIDENCE_DIR;
  const reportFile = process.env.VIP_MENU_REPORT;
  const sessionFile = String(process.env.PROMOTIONS_SESSION_FILE || '').trim();
  const report = { startedAt: new Date().toISOString(), base, outcome: 'could-not-tell', surfaces: [], requestsStopped: [] };
  let browser;
  let client;
  try {
    assert(evidence && path.isAbsolute(evidence), 'An explicit evidence directory is required');
    fs.mkdirSync(evidence, { recursive: true });
    if (!path.isAbsolute(sessionFile) || !fs.existsSync(sessionFile)) throw new Named('secret-missing', 'the minted fixture session file is missing');
    const minted = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    fs.rmSync(sessionFile, { force: true });
    for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) {
      if (!process.env[key]?.trim()) throw new Named('secret-missing', `${key} is required`);
    }

    try {
      const health = await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(20_000) })).json();
      report.health = { commitSha: health?.commitSha, deploymentId: health?.deploymentId };
    } catch (error) {
      throw new Named('site-down', `/api/health did not answer: ${error.message}`);
    }
    report.surfaces.push(await checkAnonymousFeed());

    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await client.auth.setSession({ access_token: minted.access_token, refresh_token: minted.refresh_token });
    const session = signedIn.data?.session;
    if (signedIn.error || !session) throw new Named('sign-in-refused', 'the minted fixture session was refused');
    const who = await client.auth.getUser(session.access_token);
    if (who.error || !who.data?.user) throw new Named('sign-in-refused', 'the fixture session could not be read back');
    // Refuse before any page opens unless the server says this is the marked fixture.
    report.fixtureUserId = assertVipMenuQaUser(who.data.user);

    // The club comes from the server's own answer for this player, never a guess.
    let games;
    try {
      const res = await fetch(`${base}/api/hub/my-games`, { headers: { Authorization: `Bearer ${session.access_token}` }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`it answered ${res.status}`);
      games = await res.json();
    } catch (error) {
      throw new Named('could-not-tell', `the fixture's club could not be read from /api/hub/my-games: ${error.message}`);
    }
    // Micro Tasks belong to the account, so the page works with no club too.
    report.club = games?.club?.id ? games.club : null;
    const url = report.club
      ? `${base}/hub/club-arena/clubs/${encodeURIComponent(report.club.id)}/promotions`
      : `${base}/hub/club-arena/promotions`;

    browser = await chromium.launch();
    for (const width of PHONE_WIDTHS) {
      const context = await phoneContext(browser, { width, session });
      const blocked = [];
      await guardRequests(context, blocked);
      const result = await checkPromotionsPage(context, { url, width, evidence, blocked });
      report.surfaces.push(result);
      report.requestsStopped.push(...blocked.map((b) => ({ width, ...b })));
      await context.close();
      console.log(`${result.outcome === 'pass' ? 'PASS' : 'FAIL'} ${publicText(result.error || result.surface)}`);
    }
    report.surfaces.push(...await checkLaunches(browser, { url, session, evidence }));
    report.outcome = overallOutcome(report.surfaces);
  } catch (error) {
    report.outcome = error.outcome || 'could-not-tell';
    report.stopped = error.message;
  } finally {
    if (browser) await browser.close();
    // This session only: a wider sign-out would end the fixture's other checks.
    if (client) await client.auth.signOut({ scope: 'local' }).catch(() => {});
    report.completedAt = new Date().toISOString();
    report.error = publicText([report.stopped, ...report.surfaces.map((s) => s.error)].filter(Boolean).join(' | ')) || undefined;
    if (report.outcome !== 'pass') process.exitCode = 1;
    const out = reportFile && path.isAbsolute(reportFile) ? reportFile : evidence && path.join(evidence, 'promotions-live.json');
    if (out) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(report, null, 2));
    }
    console.log(JSON.stringify({ outcome: report.outcome, surfaces: report.surfaces.length, error: report.error }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
