import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calculateActionEVs } from '../src/engines/EVCalculator.js';

const ROOT = process.cwd();

test('Wave AF Law 21.1 (Math): EVCalculator never double-counts hero investment on call, raise, or bet', () => {
  // Verify exact identity: EV(call) === equity * (pot + call) - call (never equity * (pot + call) - (1 - equity) * call)
  const callRes = calculateActionEVs({
    holeCards: ['As', 'Ks'],
    board: ['Qh', '7d', '2c', '9s', '3h'],
    potSize: 100,
    currentBet: 100,
    effectiveStack: 500,
    street: 'river',
  });
  const eq = Number(callRes.equity);
  const expectedCallEv = eq * (100 + 100) - 100;
  assert.ok(
    Math.abs(callRes.actions.call.ev - expectedCallEv) < 1e-6,
    `Expected EV(call) = ${expectedCallEv} for equity=${eq}, got ${callRes.actions.call.ev}`,
  );

  // Stronger made hand (higher equity where double-counting error is huge): top pair AK on A7293
  const strongRes = calculateActionEVs({
    holeCards: ['As', 'Ks'],
    board: ['Ah', '7d', '2c', '9s', '3h'],
    potSize: 100,
    currentBet: 100,
    effectiveStack: 500,
    street: 'river',
  });
  const eq2 = Number(strongRes.equity);
  const expectedStrongEv = eq2 * (100 + 100) - 100;
  assert.ok(
    Math.abs(strongRes.actions.call.ev - expectedStrongEv) < 1e-6,
    `Expected EV(call) = ${expectedStrongEv} for equity=${eq2}, got ${strongRes.actions.call.ev}`,
  );

  // Source guard: never reintroduce `- (1 - equity) * callAmount` / `raiseAmount` / `betAmount` with potAfterCall/potIfCalled
  const src = fs.readFileSync(path.join(ROOT, 'src/engines/EVCalculator.js'), 'utf8');
  assert.doesNotMatch(src, /potAfterCall\s*-\s*\(1\s*-\s*equity\)\s*\*\s*callAmount/);
  assert.doesNotMatch(src, /potIfCalled\s*-\s*\(1\s*-\s*equity\)\s*\*\s*raiseAmount/);
  assert.doesNotMatch(src, /potIfCalled\s*-\s*\(1\s*-\s*equity\)\s*\*\s*betAmount/);
});

test('Wave AF Law 21.2 (Privacy & API Resilience): study-groups strips user_id/profile.id, tool-records wraps auth in try/catch, authenticated routes enforce private no-store, streak uses America/Chicago, challenges uses isoWeekYear, weekly-stats/tournaments use timeout', () => {
  const sgSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/study-groups/[groupId].js'), 'utf8');
  assert.match(sgSrc, /user_id:\s*memberUserId/);
  assert.match(sgSrc, /mine:\s*memberUserId === user\.id/);
  assert.match(sgSrc, /id:\s*_profileId/);

  const trSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/tool-records.js'), 'utf8');
  const tryIdx = trSrc.indexOf('try {');
  const authIdx = trSrc.indexOf('getServerUserWithFallback(req, getSupabase())');
  assert.ok(tryIdx > 0 && authIdx > tryIdx, 'tool-records.js must call getServerUserWithFallback inside try/catch');

  for (const rel of [
    'pages/api/training/achievements.js',
    'pages/api/training/recommendations.js',
    'pages/api/training/streak.js',
    'pages/api/training/weekly-stats.js',
  ]) {
    const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(s, /Cache-Control',\s*'private,\s*max-age=/, `${rel} must enforce private, no-store`);
  }

  const streakSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/streak.js'), 'utf8');
  assert.match(streakSrc, /timeZone:\s*'America\/Chicago'/);

  const challSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/challenges.js'), 'utf8');
  assert.match(challSrc, /isoWeekYear = tempDate\.getFullYear\(\)/);
  assert.match(challSrc, /weekly:\s*`\$\{isoWeekYear\}-W/);

  const weeklySrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/weekly-stats.js'), 'utf8');
  assert.match(weeklySrc, /withTrainingQueryTimeout\(/);

  const tournSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/tournaments.js'), 'utf8');
  assert.match(tournSrc, /TRAINING_TOURNAMENTS_USER_ENTRIES_TIMEOUT/);
});

test('Wave AF Law 21.3 (Arena UX, Hydration, Keyboard, Retry, Rollback & A11y): Autopilot/QuickWarmup provide dedicated exit buttons without overwriting completion, tournament/[id] avoids SSR hydration mismatch + adds Retry, GodModeArena guards modifiers/dialogs, training.js rolls back prefs, touch targets >= 44px, and speed-bonus toast cleans up timer', () => {
  const autoSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/autopilot.js'), 'utf8');
  assert.match(autoSrc, /data-testid="autopilot-exit-btn"/);
  assert.doesNotMatch(autoSrc, /onExit=/);

  const warmupSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/quick-warmup.js'), 'utf8');
  assert.match(warmupSrc, /data-testid="quick-warmup-exit-btn"/);
  assert.match(warmupSrc, /setPhase\('ready'\)/);
  assert.doesNotMatch(warmupSrc, /onExit=/);

  const tidSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/tournament/[id].js'), 'utf8');
  assert.match(tidSrc, /if \(!response\.ok \|\| payload\?\.success === false\)/);
  assert.match(tidSrc, /setUserId\(getAuthUserId\(\)\)/);
  assert.match(tidSrc, /data-testid="tournament-detail-retry-btn"/);

  const gmaSrc = fs.readFileSync(path.join(ROOT, 'src/components/training/GodModeArena.jsx'), 'utf8');
  assert.match(gmaSrc, /if \(e\.metaKey \|\| e\.ctrlKey \|\| e\.altKey\) return;/);
  assert.match(gmaSrc, /document\.querySelector\('\[role="dialog"\]'\)/);

  const aggSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/aggregate.js'), 'utf8');
  assert.match(aggSrc, /setRetryNonce\(\(n\) => n \+ 1\)/);

  const trainSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training.js'), 'utf8');
  assert.match(trainSrc, /const prevPrefs = userPrefs;/);
  assert.match(trainSrc, /setUserPrefs\(prevPrefs\);/);

  const achSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/achievements.js'), 'utf8');
  assert.match(achSrc, /!swrError && filteredAchievements\.length === 0/);
  assert.match(achSrc, /cta=\{user \? undefined : \{ label: 'Sign In', onClick: \(\) => router\.push\('\/auth\/login\?redirect=\/hub\/training\/achievements'\) \}\}/);

  const tournPageSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training/tournaments.js'), 'utf8');
  assert.doesNotMatch(tournPageSrc, /aria-label=\{`Filter by \$\{tab\}`\}/);

  const toolbarSrc = fs.readFileSync(path.join(ROOT, 'src/components/training/games/ArenaUtilityToolbar.jsx'), 'utf8');
  assert.match(toolbarSrc, /minHeight:\s*44/);

  const drawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/training/games/ArenaTrustAndJarvisDrawer.jsx'), 'utf8');
  assert.match(drawerSrc, /minHeight:\s*44/);

  const udtSrc = fs.readFileSync(path.join(ROOT, 'src/components/training/games/UniversalDynamicTable.jsx'), 'utf8');
  assert.match(udtSrc, /if \(toastTimer\) clearTimeout\(toastTimer\)/);
});
