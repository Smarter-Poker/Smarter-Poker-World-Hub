import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 79 Law 1: ping-indexnow.mjs covers all 15+ Club Commander B2B tools, hubs & top geo markets', () => {
  const src = readRepoFile('scripts/seo/ping-indexnow.mjs');
  for (const route of [
    '/club-commander',
    '/club-commander/demo',
    '/club-commander/compare',
    '/club-commander/2027-cardroom-benchmark',
    '/club-commander/room-audit',
    '/club-commander/startup-cost-calculator',
    '/club-commander/blind-structures',
    '/club-commander/payout-structures',
    '/club-commander/hardware-guide',
    '/club-commander/templates',
    '/club-commander/qr-posters',
    '/club-commander/badges',
    '/club-commander/api-docs',
    '/club-commander/international',
    '/club-commander/cities/las-vegas',
    '/club-commander/states/texas',
    '/club-commander/global/london',
  ]) {
    assert.ok(src.includes(`'${route}'`), `ping-indexnow.mjs missing ${route}`);
  }
});

test('Phase 79 Law 2: Club Commander city, state & global templates emit FAQPage JSON-LD and accurate $199 SoftwareApplication offers', () => {
  for (const rel of [
    'pages/club-commander/cities/[city].js',
    'pages/club-commander/states/[state].js',
    'pages/club-commander/global/[city].js',
  ]) {
    const src = readRepoFile(rel);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${rel} must emit FAQPage JSON-LD`);
    assert.ok(src.includes("price: '199'"), `${rel} must quote accurate $199 SoftwareApplication offer`);
  }
});

test('Phase 79 Law 3: ClubCommanderSeoFooterKit renders full 15-link internal B2B cross-link mesh', () => {
  const src = readRepoFile('src/components/commander/ClubCommanderSeoFooterKit.jsx');
  assert.ok(src.includes('club-commander-internal-mesh'));
  assert.ok(src.includes('/club-commander/2027-cardroom-benchmark'));
  assert.ok(src.includes('/club-commander/startup-cost-calculator'));
  assert.ok(src.includes('/club-commander/room-audit'));
  assert.ok(src.includes('/club-commander/hardware-guide'));
  assert.ok(src.includes('/club-commander/international'));
});

test('Phase 79 Law 4: Live schema canary covers >= 20 priority URLs including Club Commander geo & benchmark pages', () => {
  const out = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/seo/audit-live-schema-and-ttfb.mjs'), '--dry-run'],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const m = out.match(/(\d+) priority URLs configured/);
  assert.ok(m && Number(m[1]) >= 20, `Expected >= 20 URLs configured, got: ${out}`);
});
