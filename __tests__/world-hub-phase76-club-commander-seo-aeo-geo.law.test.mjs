import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function walkJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJsFiles(full));
    else if (/\.(js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out.sort();
}

test('Phase 76 Law 1: ClubCommanderSeoFooterKit mounts all 6 SEO/AEO/GEO/CRO surfaces with valid variants and zero em-dashes', () => {
  const src = readRepoFile('src/components/commander/ClubCommanderSeoFooterKit.jsx');
  for (const token of [
    'AiQuickAnswerBox',
    'SmarterConversionCta',
    'SmarterAccountUnlockGate',
    'variant="live-venue-intel"',
    'AiPromptLauncher',
    'CitationBacklinkBox',
    'SmarterExitIntentOffer',
    '/hub/poker-near-me/claim-venue',
    '/club-commander/demo',
    '$29 A Month After 3 Months At $1 A Month',
  ]) {
    assert.ok(src.includes(token), `ClubCommanderSeoFooterKit missing "${token}"`);
  }
  assert.ok(!src.includes('\u2014') && !src.includes('\u2013'), 'Zero em-dashes or en-dashes allowed');
});

test('Phase 76 Law 2: 100% of pages/club-commander/* files have full AEO/GEO/CRO coverage (either via ClubCommanderSeoFooterKit, AiFanOutGuidePage, or direct wiring)', () => {
  const allCommanderPages = walkJsFiles(path.join(ROOT, 'pages/club-commander'));
  assert.ok(allCommanderPages.length >= 21, `Expected >= 21 Club Commander pages, found ${allCommanderPages.length}`);

  for (const abs of allCommanderPages) {
    const rel = path.relative(ROOT, abs);
    const src = fs.readFileSync(abs, 'utf8');
    const usesFooterKit = src.includes('ClubCommanderSeoFooterKit') || src.includes('HomeGameSeoFooterKit');
    const usesFanOut = src.includes('AiFanOutGuidePage');
    const hasDirectFullStack =
      src.includes('AiQuickAnswerBox') &&
      src.includes('SmarterAccountUnlockGate') &&
      src.includes('SmarterExitIntentOffer') &&
      src.includes('AiPromptLauncher') &&
      src.includes('CitationBacklinkBox');

    assert.ok(
      usesFooterKit || usesFanOut || hasDirectFullStack,
      `${rel} must mount ClubCommanderSeoFooterKit, AiFanOutGuidePage, or the full AEO/GEO/CRO stack`
    );
  }
});
