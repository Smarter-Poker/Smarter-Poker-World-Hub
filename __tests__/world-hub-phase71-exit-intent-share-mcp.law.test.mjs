import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Phase 71 Law 1: SmarterExitIntentOffer enforces logged-out check, >= 6s engagement gate, 7-day dismiss cooldown, and zero banned tokens', () => {
  const src = read('src/components/seo/SmarterExitIntentOffer.jsx');
  assert.match(src, /getAuthUser\(\)/, 'Must skip authenticated users');
  assert.match(src, /MIN_ENGAGEMENT_MS = 6000/, 'Must enforce >= 6s engagement delay');
  assert.match(src, /7 \* 24 \* 60 \* 60 \* 1000/, 'Must enforce 7-day dismiss cooldown');
  assert.match(src, /sp:open-quick-signup/, 'Primary button must trigger 1-Tap Quick Signup');
  assert.match(src, /\/auth\/signup\?redirect=%2Fhub%2Fclub-arena&src=exit-intent-kings-club/, 'Must provide direct KINGS CLUB signup link');
  assert.equal(src.includes('—'), false, 'Must contain zero em-dashes');
  assert.equal(src.includes('–'), false, 'Must contain zero en-dashes');
  assert.doesNotMatch(src, /<Link[^>]+href="\/hub\/club-arena/, 'Never use Next.js Link to /hub/club-arena rewrite');
});

test('Phase 71 Law 2: SmarterExitIntentOffer is wired into all 5 top organic conversion hubs', () => {
  for (const rel of [
    'pages/daily-tournaments/index.js',
    'pages/poker-rooms/index.js',
    'pages/poker-series/2027/index.js',
    'pages/tools/icm-calculator.js',
    'pages/tools/poker-odds-calculator.js',
  ]) {
    const src = read(rel);
    assert.match(src, /import SmarterExitIntentOffer from/, `${rel} must import SmarterExitIntentOffer`);
    assert.match(src, /<SmarterExitIntentOffer\b/, `${rel} must render SmarterExitIntentOffer`);
  }
});

test('Phase 71 Law 3: SmarterShareableResultCard is wired into /tools/icm-calculator and /tools/poker-odds-calculator', () => {
  for (const [rel, slug] of [
    ['pages/tools/icm-calculator.js', 'icm-calculator'],
    ['pages/tools/poker-odds-calculator.js', 'poker-odds-calculator'],
  ]) {
    const src = read(rel);
    assert.match(src, /import SmarterShareableResultCard from/, `${rel} must import SmarterShareableResultCard`);
    assert.match(src, new RegExp(`campaignSlug="${slug}"`), `${rel} must pass campaignSlug="${slug}"`);
  }
});

test('Phase 71 Law 4: AI & MCP Grounding Discovery Auditor passes 100%', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-mcp-grounding.mjs')], {
    encoding: 'utf8',
  });
  assert.match(out, /AI\/MCP discovery checks passed/);
});
