#!/usr/bin/env node
/**
 * Production proof for the Player Survey. Signs in with a provided session
 * file, never a password. Does not print tokens.
 */
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = 'https://smarter.poker';
const sessionPath = process.argv[2];
const outDir = process.argv[3] || '/opt/cursor/artifacts';

if (!sessionPath) {
  console.error('usage: node scripts/qualification/playerSurveyLive.mjs <session.json> [outDir]');
  process.exit(2);
}

const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addInitScript((stored) => {
  localStorage.setItem('smarter-poker-auth', JSON.stringify(stored));
}, session);
const page = await context.newPage();

async function shot(name) {
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: false });
}

await page.goto(`${BASE}/hub/smarter-rewards`, { waitUntil: 'domcontentloaded' });
await page.getByRole('tab', { name: 'Earn Diamonds' }).click({ timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2500);
await shot('featured-card');
const featured = page.locator('[data-featured-micro-task="player-survey"]');
const featuredVisible = await featured.count();

await page.goto(`${BASE}/hub/player-survey`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await shot('consent-or-resume');

console.log(JSON.stringify({ featuredVisible, url: page.url() }));
await browser.close();
