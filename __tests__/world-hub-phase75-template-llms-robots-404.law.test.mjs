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

test('Phase 75 Law 1: All 10 ES/PT international pages carry full AEO + CRO coverage', () => {
  for (const [rel, tokens] of [
    ['pages/es/poker-trivia.js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer', 'variant="study-deck"']],
    ['pages/pt/poker-trivia.js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer', 'variant="study-deck"']],
    ['pages/es/poker-academy.js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/pt/poker-academy.js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/es/herramientas-poker.js', ['AiQuickAnswerBox', 'SmarterShareableResultCard', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/pt/ferramentas-poker.js', ['AiQuickAnswerBox', 'SmarterShareableResultCard', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/es/club-commander.js', ['AiQuickAnswerBox', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/pt/club-commander.js', ['AiQuickAnswerBox', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['src/components/es/SpanishLanding.jsx', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
  ]) {
    const src = readRepoFile(rel);
    for (const token of tokens) {
      assert.ok(src.includes(token), `${rel} missing ${token}`);
    }
  }
});

test('Phase 75 Law 2: Core pillar templates (guides, compare/[slug], club-commander, poker-rooms, AiFanOutGuidePage) carry full AEO + CRO coverage', () => {
  for (const [rel, tokens] of [
    ['pages/guides/[[...slug]].js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/compare/[slug].js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/club-commander/index.js', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer', 'variant="live-venue-intel"']],
    ['pages/poker-rooms/index.js', ['AiQuickAnswerBox', 'SmarterGeoNearYouStrip', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['src/components/seo/AiFanOutGuidePage.jsx', ['SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
  ]) {
    const src = readRepoFile(rel);
    for (const token of tokens) {
      assert.ok(src.includes(token), `${rel} missing ${token}`);
    }
  }
});

test('Phase 75 Law 3: pages/404.js renders smart organic rescue CTA with 1-tap quick signup and key hub links', () => {
  const src = readRepoFile('pages/404.js');
  assert.ok(src.includes('404-free-account-rescue-cta'));
  assert.ok(src.includes('sp:open-quick-signup'));
  assert.ok(src.includes('unlockKey: \'404-organic-rescue\''));
  assert.ok(src.includes('/daily-tournaments'));
  assert.ok(src.includes('/club-commander'));
});

test('Phase 75 Law 4: audit-ai-citations.mjs hard-gates 25/25 llms.txt coverage and passes', () => {
  const src = readRepoFile('scripts/seo/audit-ai-citations.mjs');
  assert.ok(src.includes('missingFromLlms.length > 0'));
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-ai-citations.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.ok(out.includes('Route resolution: 25/25 resolved'));
  assert.ok(out.includes('llms.txt coverage: 25/25 referenced'));
});

test('Phase 75 Law 5: audit-internal-link-graph.mjs and weekly-seo-health-digest.mjs --dry-run pass 100%', () => {
  const graph = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-internal-link-graph.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.ok(graph.includes('10/10 authority hubs pass'));

  const digest = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/weekly-seo-health-digest.mjs'), '--dry-run'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const digestMatch = digest.match(/Digest Result: (\d+)\/(\d+) checks passed\./);
  assert.ok(digestMatch && Number(digestMatch[1]) === Number(digestMatch[2]) && Number(digestMatch[1]) >= 5);
});
