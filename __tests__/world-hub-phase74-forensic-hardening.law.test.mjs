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

test('Phase 74 Law 1: SmarterPwaInstallPrompt reads the real sp_visit_count_v1 key (never dead sp_seo_visit_count_v1)', () => {
  const src = readRepoFile('src/components/seo/SmarterPwaInstallPrompt.jsx');
  assert.ok(src.includes("VISIT_COUNT_KEY = 'sp_visit_count_v1'"));
  assert.ok(!src.includes('sp_seo_visit_count_v1'));
  assert.ok(src.includes('trackSeoFunnelEvent'));
});

test('Phase 74 Law 2: SmarterQuickSignupSheet and QuickSignupOnDemand preserve detail.context fallback as unlockKey', () => {
  const sheet = readRepoFile('src/components/seo/SmarterQuickSignupSheet.jsx');
  const onDemand = readRepoFile('src/components/seo/QuickSignupOnDemand.jsx');
  assert.ok(sheet.includes("detail.unlockKey || detail.context || 'free-account'"));
  assert.ok(onDemand.includes("detail.unlockKey || detail.context || 'free-account'"));
});

test('Phase 74 Law 3: CRO dispatchers pass cleanTag-safe unlockKey (no colons) and fire funnel telemetry', () => {
  const geo = readRepoFile('src/components/seo/SmarterGeoNearYouStrip.jsx');
  const exit = readRepoFile('src/components/seo/SmarterExitIntentOffer.jsx');
  const card = readRepoFile('src/components/seo/SmarterShareableResultCard.jsx');
  const quiz = readRepoFile('src/components/seo/SmarterPokerLeakQuiz.jsx');

  assert.ok(!geo.includes('${mode}:${stateSlug}'), 'SmarterGeoNearYouStrip must not use a colon in unlockKey/context');
  assert.ok(geo.includes('${mode}-${stateSlug}'));
  assert.ok(geo.includes('unlockKey: tag'));
  assert.ok(geo.includes('trackSeoFunnelEvent'));

  assert.ok(exit.includes('unlockKey: context'));
  assert.ok(exit.includes('sp:quick-signup-state'), 'SmarterExitIntentOffer must suppress itself while QuickSignupSheet is open');
  assert.ok(exit.includes('unlock=kings-club'), 'SmarterExitIntentOffer KINGS CLUB CTA must carry unlock=kings-club');
  assert.ok(exit.includes('trackSeoFunnelEvent'));

  assert.ok(card.includes('unlockKey: campaignSlug'));
  assert.ok(card.includes('sp:seo-tool-engaged'));
  assert.ok(card.includes('trackSeoFunnelEvent'));

  assert.ok(quiz.includes('unlockKey: tag'));
  assert.ok(quiz.includes('sp:seo-tool-engaged'));
  assert.ok(quiz.includes("document.execCommand('copy')"));
  assert.ok(quiz.includes('trackSeoFunnelEvent'));
});

test('Phase 74 Law 4: signup.js and callback.js unwrap string/object getSeoOfferExperiment() and preserve unlock_key/seo_source in telemetry', () => {
  const signup = readRepoFile('pages/auth/signup.js');
  const callback = readRepoFile('pages/auth/callback.js');

  assert.ok(!signup.includes('getSeoOfferExperiment?.()?.variant'), 'signup.js must not access .variant directly on string return');
  assert.ok(!callback.includes('getSeoOfferExperiment?.()?.variant'), 'callback.js must not access .variant directly on string return');
  assert.ok(signup.includes("typeof expVal === 'string' ? expVal : expVal?.variant"));
  assert.ok(callback.includes("typeof expVal === 'string' ? expVal : expVal?.variant"));
  assert.ok(signup.includes('formData.pokerAlias || formData.email'), 'signup.js must use formData.pokerAlias, not nonexistent formData.username');
  assert.ok(!signup.includes('formData.username'));
  assert.ok(signup.includes('...queryAttrProps'));
  assert.ok(callback.includes('...(resolvedUnlockKey ? { unlock_key: resolvedUnlockKey } : {})'));
});

test('Phase 74 Law 5: SmarterAccountUnlockGate binds resolvedContext (never raw context) on DOM attributes and testids', () => {
  const gate = readRepoFile('src/components/seo/SmarterAccountUnlockGate.jsx');
  assert.ok(!gate.includes('data-smarter-unlock-gate={context}'));
  assert.ok(!gate.includes('data-smarter-conversion-cta={context}'));
  assert.ok(!gate.includes('unlock-gate-cta-${context}'));
  assert.ok(gate.includes('data-smarter-unlock-gate={resolvedContext}'));
  assert.ok(gate.includes('data-smarter-conversion-cta={resolvedContext}'));
  assert.ok(gate.includes('unlock-gate-cta-${resolvedContext}'));
});

test('Phase 74 Law 6: referral-stats.js cleanGeoHeader preserves Unicode accented city names', () => {
  const api = readRepoFile('pages/api/seo/referral-stats.js');
  assert.ok(api.includes('\\p{L}\\p{M}'));
  assert.ok(!api.includes("[^a-zA-Z0-9 .,'-]"));
});

test('Phase 74 Law 7: magazineStoryPages.mjs and trainingSeoSchema.mjs emit GSC-compliant ImageObject license metadata', () => {
  for (const rel of [
    'src/lib/magazine/magazineStoryPages.mjs',
    'src/lib/training/trainingSeoSchema.mjs',
  ]) {
    const src = readRepoFile(rel);
    assert.ok(src.includes("license: "), `${rel} must include ImageObject license`);
    assert.ok(src.includes("acquireLicensePage: "), `${rel} must include ImageObject acquireLicensePage`);
  }
});

test('Phase 74 Law 8: organic-conversion-report.mjs queries auth admin users (never nonexistent profiles attribution columns) and dry-runs cleanly', () => {
  const reportSrc = readRepoFile('scripts/seo/organic-conversion-report.mjs');
  assert.ok(reportSrc.includes('/auth/v1/admin/users'));
  assert.ok(!reportSrc.includes('/rest/v1/profiles?select=id,email,created_at,acquisition_landing_path'));
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/organic-conversion-report.mjs'), '--dry-run', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.summary.organicOrDirectSignups, 3);
});

test('Phase 74 Law 9: audit-ai-citations.mjs, audit-striking-distance.mjs, and warm-edge-cache.mjs --dry-run all pass non-stub checks', () => {
  const aiCitations = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-ai-citations.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.ok(aiCitations.includes('Route resolution: 25/25 resolved'));

  const striking = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-striking-distance.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.ok(striking.includes('conversion-ready'));

  const warm = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/warm-edge-cache.mjs'), '--dry-run'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.ok(warm.includes('URLs configured'));
});

test('Phase 74 Law 10: ES/PT hubs and /daily-spot carry full AEO/CRO coverage', () => {
  for (const [rel, tokens] of [
    ['src/components/es/SpanishLanding.jsx', ['AiQuickAnswerBox', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/es/club-commander.js', ['AiQuickAnswerBox', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/pt/club-commander.js', ['AiQuickAnswerBox', 'SmarterConversionCta', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
    ['pages/daily-spot.js', ['AiQuickAnswerBox', 'SmarterPokerLeakQuiz', 'SmarterShareableResultCard', 'SmarterAccountUnlockGate', 'SmarterExitIntentOffer']],
  ]) {
    const src = readRepoFile(rel);
    for (const token of tokens) {
      assert.ok(src.includes(token), `${rel} missing ${token}`);
    }
  }
});
