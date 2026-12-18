// Live proof of the Sign Up For VIP row, at phone width, on https://smarter.poker,
// in BOTH hamburger menus (World Hub and Poker Arena / Club Arena). Signs in only
// as the isolated non-member fixture (scripts/ci/vip-menu-qa-identity.mjs),
// never the brand account, the owner or an admin. It holds no password and no
// service credential: the workflow's previous step mints one password-less
// session and passes it here as a file.
//
// It NEVER pays and never changes anything: every checkout and billing-portal
// request, and every other non-GET call to /api/store/, is aborted in the
// browser before it leaves, and recorded. For the $1 offer the recorded
// checkout attempt IS the proof that the tap reached a working checkout start.
//
// Outcomes (scripts/qualification/vipMenuLiveExpectations.mjs): pass, row-missing,
// wrong-copy, wrong-destination, site-down, secret-missing, sign-in-refused,
// could-not-tell. "could-not-tell" is never a pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { assertVipMenuQaUser } from '../ci/vip-menu-qa-identity.mjs';
import {
  copyMismatch,
  expectedVipRowCopy,
  expectedVipRowDestination,
  overallOutcome,
} from './vipMenuLiveExpectations.mjs';

const base = 'https://smarter.poker';
const evidence = process.env.VIP_MENU_EVIDENCE_DIR;
const reportFile = process.env.VIP_MENU_REPORT;
const sessionFile = String(process.env.VIP_MENU_SESSION_FILE || '').trim();
const report = { startedAt: new Date().toISOString(), base, outcome: 'could-not-tell', surfaces: [], storeRequestsBlocked: [] };

class Named extends Error {
  constructor(outcome, message) {
    super(message);
    this.outcome = outcome;
  }
}

async function shot(page, name) {
  if (evidence) await page.screenshot({ path: path.join(evidence, `${name}.png`) }).catch(() => {});
}

async function openPage(context, url) {
  const page = await context.newPage();
  let response;
  try {
    response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } catch (error) {
    throw new Named('site-down', `${url} did not load: ${error.message}`);
  }
  if (!response || response.status() >= 500) throw new Named('site-down', `${url} answered ${response ? response.status() : 'nothing'}`);
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  return page;
}

/** One menu: open it, read the row, tap it, check where it lands. */
async function checkSurface(context, surface, menuOffer, userId) {
  const result = { surface: surface.entry, state: menuOffer.state };
  const expected = expectedVipRowCopy(menuOffer, { userId });
  const page = await openPage(context, surface.url);
  try {
    const trigger = page.locator(surface.trigger).filter({ visible: true }).first();
    try {
      await trigger.waitFor({ state: 'visible', timeout: 45_000 });
    } catch {
      await shot(page, `${surface.entry}-no-menu-trigger`);
      throw new Named('could-not-tell', `${surface.entry}: the menu trigger ${surface.trigger} never appeared on ${page.url()}`);
    }
    const fromUrl = new URL(page.url());
    const fromPath = `${fromUrl.pathname}${fromUrl.search}`;
    await trigger.click();
    const row = page.locator('[data-menu-top="vip-signup"]').filter({ visible: true }).first();
    try {
      await row.waitFor({ state: 'visible', timeout: 20_000 });
    } catch {
      await shot(page, `${surface.entry}-row-missing`);
      throw new Named('row-missing', `${surface.entry}: no Sign Up For VIP row within 20 s of opening the menu (server state ${menuOffer.state})`);
    }
    await shot(page, `${surface.entry}-menu`);
    // The row is the top setting: nothing it must sit above may come first.
    const above = await page.evaluate(({ rowSel, belowSel }) => {
      const r = [...document.querySelectorAll(rowSel)].find((el) => el.offsetParent !== null);
      const b = [...document.querySelectorAll(belowSel)].find((el) => el.offsetParent !== null);
      if (!r || !b) return null;
      return Boolean(r.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, { rowSel: '[data-menu-top="vip-signup"]', belowSel: surface.below });
    if (above !== true) {
      throw new Named('row-missing', `${surface.entry}: the row is not above ${surface.below} (${above === null ? 'reference row not found' : 'it renders below it'})`);
    }
    const text = await row.innerText();
    result.text = text.replace(/\s+/g, ' ').trim();
    const mismatch = copyMismatch(text, expected);
    if (mismatch) throw new Named('wrong-copy', `${surface.entry}: ${mismatch}`);

    const destination = expectedVipRowDestination(menuOffer.state, { entry: surface.entry, fromPath });
    const attemptsBefore = report.storeRequestsBlocked.length;
    const clickable = row.locator('a, button').filter({ visible: true }).first();
    await ((await clickable.count()) ? clickable : row).click();
    try {
      await page.waitForURL((url) => destination.matches(url.toString()), { timeout: 30_000 });
    } catch {
      await shot(page, `${surface.entry}-wrong-destination`);
      throw new Named('wrong-destination', `${surface.entry}: expected ${destination.describe}, landed on ${page.url()}`);
    }
    result.landedOn = page.url();
    if (destination.checkoutExpected) {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && !report.storeRequestsBlocked.slice(attemptsBefore).some((r) => r.url.includes('/api/store/create-checkout-session'))) {
        await page.waitForTimeout(500);
      }
      const started = report.storeRequestsBlocked.slice(attemptsBefore).some((r) => r.url.includes('/api/store/create-checkout-session'));
      if (!started) throw new Named('wrong-destination', `${surface.entry}: landed on the $1 page but it never started checkout within 30 s`);
      result.checkoutStartedAndBlocked = true;
    }
    await shot(page, `${surface.entry}-landed`);
    result.outcome = 'pass';
    console.log(`PASS ${surface.entry} (${menuOffer.state})`);
    return result;
  } finally {
    await page.close().catch(() => {});
  }
}

let browser;
let client;
try {
  assert(evidence && path.isAbsolute(evidence), 'An explicit evidence directory is required');
  fs.mkdirSync(evidence, { recursive: true });
  if (!sessionFile || !path.isAbsolute(sessionFile) || !fs.existsSync(sessionFile)) {
    throw new Named('secret-missing', 'the minted fixture session file is missing');
  }
  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) {
    if (!process.env[key]?.trim()) throw new Named('secret-missing', `${key} is required`);
  }
  client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } });

  let health;
  try {
    health = await (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(20_000) })).json();
  } catch (error) {
    throw new Named('site-down', `/api/health did not answer: ${error.message}`);
  }
  report.health = { commitSha: health?.commitSha, deploymentId: health?.deploymentId };

  const minted = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
  fs.rmSync(sessionFile, { force: true });
  const signedIn = await client.auth.setSession({ access_token: minted.access_token, refresh_token: minted.refresh_token });
  if (signedIn.error || !signedIn.data?.session) throw new Named('sign-in-refused', 'the minted fixture session was refused');
  const who = await client.auth.getUser(signedIn.data.session.access_token);
  if (who.error || !who.data?.user) throw new Named('sign-in-refused', 'the fixture session could not be read back');
  // Refuse before any page opens unless the server says this is the marked fixture.
  report.fixtureUserId = assertVipMenuQaUser(who.data.user);
  const session = signedIn.data.session;

  // What the server says this account should be offered: the row must match it.
  let status;
  try {
    const res = await fetch(`${base}/api/store/vip-membership-status`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal: AbortSignal.timeout(20_000),
    });
    status = res.ok ? await res.json() : null;
    if (res.status >= 500) throw new Named('site-down', `vip-membership-status answered ${res.status}`);
  } catch (error) {
    if (error instanceof Named) throw error;
    throw new Named('could-not-tell', `vip-membership-status did not answer: ${error.message}`);
  }
  const menuOffer = status?.menuOffer;
  if (!status?.success || !menuOffer || menuOffer.version !== 1) {
    throw new Named('could-not-tell', 'vip-membership-status carries no menuOffer (version 1); the row cannot be judged');
  }
  report.menuOffer = menuOffer;
  if (menuOffer.state === 'member') {
    throw new Named('could-not-tell', 'the server answers member for the non-member fixture, so the row is correctly hidden and cannot be judged');
  }

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block', isMobile: true, hasTouch: true });
  await context.addInitScript(({ authSession }) => {
    localStorage.setItem('smarter-poker-auth', JSON.stringify(authSession));
  }, { authSession: session });
  // Nothing that could charge, subscribe or change the fixture ever leaves the browser.
  await context.route('**/api/store/**', async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() !== 'GET' || /\/api\/store\/(create-checkout-session|billing-portal)/.test(url)) {
      report.storeRequestsBlocked.push({ method: request.method(), url: url.replace(/\?.*$/, '') });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });

  const surfaces = [
    { entry: 'wh_menu', url: `${base}/hub`, trigger: '[data-world-menu-trigger]', below: '[data-menu-top="notifications"]' },
    // The Help Center always carries the global header and its menu, for a
    // brand-new account too; the lobby route can open on first-run onboarding
    // with no header (first live run, 2026-12-18: "Open Menu never appeared").
    { entry: 'ca_menu', url: `${base}/hub/club-arena/help`, trigger: 'button[aria-label="Open Menu"]', below: '[aria-label="Open Table Studio"]' },
  ];
  for (const surface of surfaces) {
    try {
      report.surfaces.push(await checkSurface(context, surface, menuOffer, report.fixtureUserId));
    } catch (error) {
      report.surfaces.push({ surface: surface.entry, state: menuOffer.state, outcome: error.outcome || 'could-not-tell', error: error.message });
      console.log(`FAIL ${surface.entry}: ${error.message}`);
    }
  }
  report.outcome = overallOutcome(report.surfaces);
  report.error = report.surfaces.filter((s) => s.outcome !== 'pass').map((s) => s.error).join(' | ') || undefined;
} catch (error) {
  report.outcome = error.outcome || 'could-not-tell';
  report.error = error.message;
} finally {
  if (browser) await browser.close();
  if (client) await client.auth.signOut({ scope: 'local' }).catch(() => {});
  report.completedAt = new Date().toISOString();
  if (report.outcome !== 'pass') process.exitCode = 1;
  const out = reportFile && path.isAbsolute(reportFile) ? reportFile : evidence && path.join(evidence, 'vip-menu-live.json');
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify({ outcome: report.outcome, surfaces: report.surfaces.length, error: report.error }));
}
