import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_SPOTS_PER_PACK,
  saveOfflineStudyPackIdb,
  loadOfflineStudyPackIdb,
  deleteOfflineStudyPackIdb,
  enqueueOfflineSyncResult,
  flushOfflineSyncQueue,
} from '../src/lib/training/offlineIndexedDbCache.js';

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. HARDENING LAW: 100% rate-limit & Server-Timing coverage across all active pages/api/training/** routes + zero select(*)/.single()', () => {
  const apiDir = path.join(ROOT, 'pages/api/training');
  const walk = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(full));
      else if (ent.name.endsWith('.js') || ent.name.endsWith('.mjs')) out.push(full);
    }
    return out;
  };
  const files = walk(apiDir);
  assert.ok(files.length >= 75, `Expected >= 75 training API routes, found ${files.length}`);

  const isPure410Tombstone = (src) => (
    /status\(\s*410\s*\)/.test(src)
    && !/status\(\s*200\s*\)/.test(src)
    && !/status\(\s*201\s*\)/.test(src)
  );

  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    assert.doesNotMatch(src, /\.select\(\s*['"]\*(?:\s*,|['"])/, `${rel} must not use select('*')`);
    assert.doesNotMatch(src, /\.single\(\)/, `${rel} must use .maybeSingle(), never .single()`);
    if (isPure410Tombstone(src)) continue;
    assert.match(src, /applyRateLimit/, `${rel} must enforce applyRateLimit`);
    assert.match(src, /withTiming|Server-Timing/, `${rel} must emit Server-Timing via withTiming or header`);
  }

  for (const rel of [
    'pages/api/training/node-chain.js',
    'pages/api/training/texture-aggregate.js',
    'pages/api/training/preflop-multistack.js',
    'pages/api/training/spot-of-the-day.js',
  ]) {
    const src = readText(rel);
    assert.match(src, /stale-while-revalidate/, `${rel} must expose CDN stale-while-revalidate caching`);
    assert.match(src, /removeHeader\(\s*['"]Vary['"]\s*\)/, `${rel} must strip Vary header on public responses`);
  }

  const healthSrc = readText('pages/api/training/health.js');
  assert.match(healthSrc, /observability/);
  assert.match(healthSrc, /rateLimitedApiCoverage/);
  assert.match(healthSrc, /gradingParityGuard/);

  const roiSrc = readText('pages/api/training/roi-correlation.js');
  assert.match(roiSrc, /getServerUserWithFallback/);
  assert.match(roiSrc, /bankroll_ledger/);
  assert.match(roiSrc, /training_answers/);
});

test('2. HARDENING LAW: Wave 13 pure engines (Counterfactual Why, Equity CDF, Range I/O, Anki TSV, Population Exploits, Curriculum, Fatigue, Multi-Street Pio)', async () => {
  const mod = await import('../src/lib/training/wave13Engines.mjs');

  // Counterfactual Why Not X
  const why = mod.buildCounterfactualWhyNot({
    heroHand: 'AhKd',
    heroCards: ['Ah', 'Kd'],
    boardCards: ['Qh', '7h', '2c'],
    options: [
      { id: 'b75', text: 'Bet 75% Pot' },
      { id: 'x', text: 'Check' },
    ],
    gtoFrequencies: { b75: 78, x: 22 },
    actionEVs: { b75: 4.2, x: 3.65 },
    chosenActionId: 'x',
    bestActionId: 'b75',
  });
  assert.equal(why.chosenActionId, 'x');
  assert.equal(why.bestActionId, 'b75');
  assert.ok(Array.isArray(why.blockers) && why.blockers.length > 0);
  assert.doesNotMatch(why.whyNotSummary, /[—–]/);

  // Equity Distribution CDF
  const cdf = mod.computeEquityDistributionCDF({
    boardCards: ['As', 'Ks', '7d'],
  });
  assert.equal(cdf.buckets.length, 10);
  assert.ok(Number.isFinite(cdf.oopAvgEquityPct) && Number.isFinite(cdf.ipAvgEquityPct));
  assert.ok(Number.isFinite(cdf.nutAdvantagePct));

  // PioSOLVER / Flopzilla Range String I/O
  const parsed = mod.parseSolverRangeString('AA:1.00,KK:0.75,AKs:0.50,QQ+');
  assert.ok(parsed.weights.AA >= 99);
  assert.ok(parsed.weights.AKs === 50);
  assert.ok(parsed.totalCombos > 0);
  const formatted = mod.formatSolverRangeString(parsed.weights, 'pio');
  assert.match(formatted, /AA:/);

  // Anki TSV formula-injection defense
  const tsv = mod.exportFlashcardsToAnkiTsv([
    { prompt: '=CMD|calc', correctAction: '+SUM(A1)', explanation: 'Normal\nline\tbreak', gameId: 'cash-001' },
  ]);
  assert.match(tsv, /'=CMD/);
  assert.match(tsv, /'\+SUM/);
  assert.equal(tsv.split('\n').length, 2);

  // Population Exploit Nodelock Presets
  assert.equal(mod.POPULATION_NODELOCK_PRESETS.length, 4);
  const exploit = mod.applyPopulationExploitOverlay({ AA: { bet: 70, check: 30 }, '72o': { bet: 20, check: 80 } }, 'live_calling_station');
  assert.ok(exploit.estimatedEvGainBb100 > 0);
  assert.ok(exploit.keyAdjustments.length > 0);

  // Adaptive Study Curriculum
  const plan = mod.buildAdaptiveStudyCurriculum({
    leaks: [{ gameId: 'cash-007', title: 'Turn Barrel Defense', accuracyPct: 58 }],
    sm2Queue: [{ gameId: 'mtt-019', title: 'Stop And Go', due: true }],
    targetMinutes: 15,
  });
  assert.ok(plan.blocks.length >= 2);
  const leakBlock = plan.blocks.find((b) => b.gameId === 'cash-007');
  assert.equal(leakBlock?.recommendedDifficulty, 'simple');

  // Session Fatigue Detector
  const fatiguedHands = [
    ...Array.from({ length: 10 }, () => ({ evLossBb: 0.1, decisionMs: 6000, isCorrect: true })),
    ...Array.from({ length: 8 }, () => ({ evLossBb: 0.65, decisionMs: 2200, isCorrect: false })),
  ];
  const fatigue = mod.detectSessionFatigue(fatiguedHands);
  assert.equal(fatigue.fatigued, true);
  assert.equal(fatigue.speedTiltDetected, true);

  // Multi-Street Play vs PioSOLVER (collision-free runout dealing)
  const step1 = mod.buildMultiStreetBotAction({
    street: 'flop',
    boardCards: ['As', 'Kd', '7c'],
    potBb: 6.5,
    stackBb: 95,
    heroCards: ['Ah', 'Qd'],
    heroAction: 'bet_33',
    seed: 42,
  });
  assert.ok(step1.isHandComplete || ['turn', 'flop', 'river', 'showdown'].includes(step1.nextStreet));
  if (step1.dealtCard) {
    assert.ok(!['As', 'Kd', '7c', 'Ah', 'Qd'].includes(step1.dealtCard), 'Dealt runout card must never collide with board or hero cards');
  }
});

test('3. HARDENING LAW: IndexedDB offline cache isolation & Training SEO JSON-LD schema', async () => {
  assert.equal(MAX_SPOTS_PER_PACK, 2000);
  const saveA = await saveOfflineStudyPackIdb({
    userId: 'user-alpha',
    gameId: 'cash-001',
    spots: [{ id: 'spot-1' }, { id: 'spot-2' }],
  });
  assert.equal(saveA.ok, true);
  const crossUser = await loadOfflineStudyPackIdb({ userId: 'user-beta', gameId: 'cash-001' });
  assert.equal(crossUser, null, 'Offline IndexedDB cache must strictly isolate packs per userId');
  const ownUser = await loadOfflineStudyPackIdb({ userId: 'user-alpha', gameId: 'cash-001' });
  assert.equal(ownUser.spots.length, 2);
  await enqueueOfflineSyncResult({ userId: 'user-alpha', gameId: 'cash-001', result: { accuracyPct: 88, hands: 10 } });
  const flushed = await flushOfflineSyncQueue({ userId: 'user-alpha', submitFn: async () => ({ ok: true }) });
  assert.equal(flushed.ok, true);
  assert.equal(flushed.flushedCount, 1);
  await deleteOfflineStudyPackIdb({ userId: 'user-alpha', gameId: 'cash-001' });

  const seo = await import('../src/lib/training/trainingSeoSchema.mjs');
  for (const key of ['training-hub', 'spot-lab', 'daily-challenge', 'academy/index', 'glossary']) {
    const meta = seo.buildTrainingSeoMeta({ pageKey: key });
    assert.ok(meta.canonicalUrl.startsWith('https://smarter.poker/'));
    assert.ok(meta.jsonLd && meta.jsonLd['@context'] === 'https://schema.org');
    assert.doesNotMatch(JSON.stringify(meta), /[—–]/);
  }
});

test('4. HARDENING LAW: Wave 13 Arena UX, Flagship UI wiring, zero banned colors, zero em dashes, and Wave 13 E2E spec', () => {
  assert.match(readText('src/components/training/games/ArenaCounterfactualWhyPanel.jsx'), /data-counterfactual-why-panel="true"/);
  assert.match(readText('src/components/training/games/ArenaCounterfactualWhyPanel.jsx'), /data-equity-cdf-svg="true"/);
  const reviewedHand = readText('src/components/training/games/ArenaMultiStreetSimModal.jsx');
  assert.match(reviewedHand, /data-reviewed-hand-dialog=\"true\"/);
  assert.match(reviewedHand, /view.options.map\(\(option, index\)/);
  assert.match(reviewedHand, /await onAnswer\(option.id\)/,
    'guided play submits the exact current reviewed decision to the same grader');
  assert.match(reviewedHand, /await onContinue\(\)/);
  assert.doesNotMatch(reviewedHand, /deriveVillainAction|simulateVillainAction/);
  assert.match(readText('src/components/training/games/ArenaErgonomicsBar.jsx'), /data-arena-ergonomics="true"/);
  assert.match(readText('src/components/training/games/ArenaErgonomicsBar.jsx'), /data-commute-audio-toggle="true"/);
  assert.match(readText('src/components/training/FirstRunPlacementModal.jsx'), /data-first-run-placement="true"/);
  assert.match(readText('src/components/training/games/ArenaTrustAndJarvisDrawer.jsx'), /ArenaCounterfactualWhyPanel/);
  assert.match(readText('src/components/training/GodModeArena.jsx'), /ArenaErgonomicsBar/);
  assert.match(readText('src/components/training/GodModeArena.jsx'), /ArenaMultiStreetSimModal/);
  assert.match(readText('src/components/training/GodModeArena.jsx'), /data-play-full-hand-pio="true"/);

  assert.match(readText('pages/hub/training.js'), /data-training-workspace-dock="true"/);
  assert.match(readText('pages/hub/training.js'), /data-autopilot-curriculum="true"/);
  assert.match(readText('pages/hub/training.js'), /jsonLd=|application\/ld\+json/);
  assert.match(readText('pages/hub/training/spot-lab.js'), /data-population-exploit-presets="true"/);
  assert.match(readText('pages/hub/training/spot-lab.js'), /data-spot-lab-equity-cdf="true"/);
  assert.match(readText('pages/hub/training/spot-lab.js'), /data-spot-lab-range-io="true"/);
  assert.match(readText('pages/hub/training/gto-preloader.js'), /offlineIndexedDbCache/);
  assert.match(readText('pages/hub/training/flashcards.js'), /data-export-anki-deck="true"/);
  assert.match(readText('pages/hub/training/diagnostic.js'), /data-training-bankroll-roi="true"/);
  assert.match(readText('pages/hub/training/daily-challenge.js'), /data-spot-of-the-day="true"/);
  assert.match(readText('pages/hub/training/pvp-lobby.js'), /data-pvp-season-divisions="true"/);
  assert.match(readText('pages/hub/training/study-group.js'), /data-coach-weekly-report="true"/);
  assert.match(readText('pages/hub/training/range-builder.js'), /data-range-string-io="true"/);
  assert.match(readText('pages/hub/training/academy/index.js'), /jsonLd=|application\/ld\+json/);
  const glossarySrc = readText('pages/hub/training/glossary.js');
  assert.match(glossarySrc, /jsonLd=\{GLOSSARY_SEO_META\.jsonLd\}/);
  assert.doesNotMatch(glossarySrc, /<Head>/, 'pages/hub/training/glossary.js must pass JSON-LD through SEOHead, not a bare <Head> block');
  if (fs.existsSync(path.join(ROOT, 'e2e/training-wave13-interactive.spec.ts'))) {
    assert.match(readText('e2e/training-wave13-interactive.spec.ts'), /data-training-workspace-dock/);
  }

  const bannedColorRe = /#(?:7c3aed|a855f7|8b5cf6|c084fc|d946ef|ec4899|fbbf24|f59e0b|eab308|d97706)|rgba\(\s*(?:124,\s*58,\s*237|168,\s*85,\s*247|251,\s*191,\s*36|245,\s*158,\s*11)/i;
  for (const rel of [
    'src/components/training/games/ArenaCounterfactualWhyPanel.jsx',
    'src/components/training/games/ArenaMultiStreetSimModal.jsx',
    'src/components/training/games/ArenaErgonomicsBar.jsx',
    'src/components/training/FirstRunPlacementModal.jsx',
    'pages/hub/training/spot-lab.js',
    'pages/hub/training/pvp-lobby.js',
    'pages/hub/training/diagnostic.js',
  ]) {
    assert.doesNotMatch(readText(rel), bannedColorRe, `${rel} must not contain banned purple/gold/amber colors`);
  }
});
