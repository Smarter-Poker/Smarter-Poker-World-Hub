/**
 * Preflop Charts Forensic Hardening Law Tests (2026-12-02)
 *
 * Permanent regression locks for every root-cause bug, stale closure,
 * wiring gap, dead rule, and display defect uncovered in the full
 * Preflop Charts audit. Each assertion pins the root-cause fix directly.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeSpeedDrillAccuracy,
  gradeSpeedDrill,
  classifyRangePattern,
  normalizeRangeAction,
} from '../src/lib/preflopRangeLab.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PAGE = read('pages/hub/memory-games.js');
const STATS_PAGE = read('pages/hub/memory-games/stats.js');
const ACHIEVEMENTS_PAGE = read('pages/hub/memory-games/achievements.js');
const SPEED_GAME = read('src/games/SpeedDrillGame.js');
const PRESSURE_GAME = read('src/games/PressureCookerGame.js');
const PATTERN_GAME = read('src/games/PatternRecognitionGame.js');
const REVIEW_PANEL = read('src/components/memory-games/EnhancedReviewPanel.jsx');
const VIP_UPSELL = read('src/components/memory-games/PreflopVipUpsell.jsx');
const SHARE_CARD = read('src/utils/shareCard.js');
const STYLES = read('src/styles/worlds/preflop-smarterdesign.css');

test('Speed Drill accuracy and grading share one bounded 0..100 scale', () => {
  assert.equal(computeSpeedDrillAccuracy(0, 0), 0);
  assert.equal(computeSpeedDrillAccuracy(10, 10), 100);
  assert.equal(computeSpeedDrillAccuracy(15, 10), 100, 'never exceeds 100%');
  assert.equal(computeSpeedDrillAccuracy(-2, 10), 0, 'never drops below 0%');
  assert.equal(computeSpeedDrillAccuracy(7, 10), 70);

  assert.equal(gradeSpeedDrill(100), 'S');
  assert.equal(gradeSpeedDrill(90), 'S');
  assert.equal(gradeSpeedDrill(89), 'A');
  assert.equal(gradeSpeedDrill(80), 'A');
  assert.equal(gradeSpeedDrill(70), 'B');
  assert.equal(gradeSpeedDrill(50), 'C');
  assert.equal(gradeSpeedDrill(49), 'D');

  assert.match(SPEED_GAME, /computeSpeedDrillAccuracy\(correctCount,\s*handsPlayed\)/);
  assert.match(SPEED_GAME, /gradeSpeedDrill\(/);
  assert.doesNotMatch(
    SPEED_GAME,
    /handsPlayed \* 110/,
    'old score/(handsPlayed*110) overflow accuracy formula must never return'
  );
  assert.doesNotMatch(
    SPEED_GAME,
    /score >= 1500 \? 'S'/,
    'divergent hardcoded score threshold grade scale must never return'
  );
});

test('Pattern Recognition classifies normalized actions and genuine mixed ranges', () => {
  const pureAggressive = classifyRangePattern({
    AA: 'raise_big',
    KK: '3bet',
    AKs: 'all_in',
    QQ: 'raise_small',
  });
  assert.equal(pureAggressive.dominantAction, 'raise');
  assert.equal(pureAggressive.actionCounts.raise, 4);

  const pureCall = classifyRangePattern({
    '77': 'call',
    '66': 'call',
    AJo: 'complete',
  });
  assert.equal(pureCall.dominantAction, 'call');
  assert.equal(pureCall.actionCounts.call, 3);

  const mixed = classifyRangePattern({
    AA: 'raise',
    KK: 'raise_big',
    AKs: 'all_in',
    QQ: 'call',
    JJ: 'call',
    '99': 'call',
  });
  assert.equal(mixed.dominantAction, 'mixed', '50/50 raise+call range must classify as mixed');

  const empty = classifyRangePattern({});
  assert.equal(empty.dominantAction, 'fold');

  assert.match(PATTERN_GAME, /classifyRangePattern\(solution\)/);
  assert.match(PATTERN_GAME, /normalizeRangeAction\(solution\[hand\]\)/);
  assert.match(PATTERN_GAME, /round >= maxRounds \? 'View Results →' : 'Next Question →'/);
});

test('Pressure Cooker and Pattern Recognition fix stale power-up closures and activePowerUp cleanup', () => {
  assert.match(
    PRESSURE_GAME,
    /\[gameState,\s*currentHand,\s*streak,\s*handsCompleted,\s*streakFreezeAvailable\]/,
    'PressureCookerGame handleAnswer must include streakFreezeAvailable in dependency array'
  );
  assert.match(
    PATTERN_GAME,
    /\[gameState,\s*currentPattern,\s*streak,\s*doublePointsActive\]/,
    'PatternRecognitionGame handleAnswer must include doublePointsActive in dependency array'
  );

  // All three games clear activePowerUp once consumed and guard hint against mixed actions
  assert.match(SPEED_GAME, /setActivePowerUp\(/);
  assert.match(PRESSURE_GAME, /setActivePowerUp\(/);
  assert.match(PATTERN_GAME, /setActivePowerUp\(/);
  assert.match(SPEED_GAME, /\(currentHand\.frequencies\[a\] \|\| 0\) >= 0\.25/);
  assert.match(PRESSURE_GAME, /\(currentHand\.frequencies\[a\] \|\| 0\) >= 0\.25/);
});

test('Pressure Cooker separates timeout side effects, clamps timer bar, and uses actual correctness for reveal image', () => {
  assert.match(
    PRESSURE_GAME,
    /if \(gameState === 'playing' && timeRemaining <= 0\)/,
    'PressureCookerGame must trigger failure side effects in a dedicated useEffect, not inside setTimeRemaining'
  );
  assert.match(
    PRESSURE_GAME,
    /percent=\{Math\.min\(100,\s*\(timeRemaining \/ 30000\) \* 100\)\}/,
    'PressureCookerGame CircularTimer ring percent must be clamped to 100%'
  );
  assert.match(
    PRESSURE_GAME,
    /\{!lastAnswerCorrect && \(\s*<img/,
    'PressureCookerGame reveal analysis image must reflect !lastAnswerCorrect (including mixed-frequency validity)'
  );
});

test('Keyboard shortcuts across Speed Drill, Pressure Cooker, and Pattern Recognition support Space/Enter advance and ignore focused controls', () => {
  for (const [name, src] of [
    ['SpeedDrillGame', SPEED_GAME],
    ['PressureCookerGame', PRESSURE_GAME],
    ['PatternRecognitionGame', PATTERN_GAME],
  ]) {
    assert.match(
      src,
      /closest\('button, a, input, select, textarea'\)/,
      `${name} must ignore global shortcuts when focus is on an interactive control`
    );
    assert.match(
      src,
      /gameState === 'revealed' && \(e\.key === ' ' \|\| e\.key === 'Enter'\)/,
      `${name} must allow Space/Enter to advance from revealed feedback state`
    );
  }
});

test('GameSuggestedNext is wired to openTrainingMode across all three games without breaking onExit', () => {
  assert.match(PAGE, /<SpeedDrillGame[\s\S]{0,600}onSelectMode=\{openTrainingMode\}/);
  assert.match(PAGE, /<PressureCookerGame[\s\S]{0,600}onSelectMode=\{openTrainingMode\}/);
  assert.match(PAGE, /<PatternRecognitionGame[\s\S]{0,600}onSelectMode=\{openTrainingMode\}/);
  assert.match(SPEED_GAME, /onSelectMode\(suggestion\.mode\)/);
  assert.match(PRESSURE_GAME, /onSelectMode\(suggestion\.mode\)/);
  assert.match(PATTERN_GAME, /onSelectMode\(suggestion\.mode\)/);
  assert.match(
    PAGE,
    /Object\.values\(MODE_CARDS\)\.find\(\(entry\) => entry\.mode === modeKey\)/,
    'openTrainingMode must resolve both MODE_CARDS keys and .mode identifiers'
  );
});

test('URL ?mode= deep links sync bidirectionally without stranding Range Progression or blocking re-entry', () => {
  assert.match(
    PAGE,
    /if \(!requested && LAZY_GAME_MODES\.includes\(modeRef\.current\)\)/,
    'clearing ?mode= (e.g. clicking Charts nav) must exit an active lazy game back to menu'
  );
  assert.match(
    PAGE,
    /previousMode !== 'menu' && mode === 'menu'[\s\S]{0,220}setGameType\('range'\)[\s\S]{0,160}router\.replace\('\/hub\/preflop-charts'/,
    'exiting a deep-linked game back to menu must restore gameType=range and clear stale ?mode= via shallow replace without cancelling initial mount'
  );
});

test('Daily Practice launches today’s actual scenario and normalizes underscore mode names', () => {
  assert.match(
    PAGE,
    /dailyChallenge\.scenario && isGradableRangeScenario\(dailyChallenge\.scenario\)/,
    'startDailyPractice must launch the parsed daily scenario directly when gradable'
  );
  assert.match(
    PAGE,
    /bypassLevelLock:\s*true/,
    'startDailyPractice must allow starting today’s posted daily scenario regardless of current level lock'
  );
  assert.match(
    PAGE,
    /replace\(\/_\/g,\s*'-'\)/,
    'startDailyPractice must normalize snake_case DB game_mode values (e.g. speed_drill -> speed-drill)'
  );
});

test('Smart Practice surfaces failures honestly and lobby suggestions never mutate adaptiveLoading', () => {
  const lobbyIdx = PAGE.indexOf('const fetchLobbySuggestions');
  const lobbyEnd = PAGE.indexOf('useEffect(', lobbyIdx);
  assert.ok(lobbyIdx > 0 && lobbyEnd > lobbyIdx, 'expected fetchLobbySuggestions block');
  const lobbySection = PAGE.slice(lobbyIdx, lobbyEnd);
  assert.doesNotMatch(
    lobbySection,
    /setAdaptiveLoading\(/,
    'fetchLobbySuggestions catch block must never toggle Smart Practice adaptiveLoading state'
  );
  assert.match(
    PAGE,
    /Smart Practice Could Not Build A Scenario Right Now\./,
    'startAdaptiveTraining must surface a visible notice when adaptive generation fails'
  );
});

test('Inline Rankings panel reflects paused server-verified standings instead of misleading empty prompt', () => {
  assert.match(PAGE, /setLeaderboardPaused\(result\.reason === 'server_authoritative_ranked_match_required'\)/);
  assert.match(PAGE, /Ranked Standings Are Paused While Server-Verified Matchmaking Is Prepared\./);
  assert.doesNotMatch(PAGE, /No Rankings Yet\. Be The First!/);
});

test('EnhancedReviewPanel uses shared normalizeRangeAction for both userGrid and solution', () => {
  assert.equal(normalizeRangeAction('3bet'), 'raise');
  assert.equal(normalizeRangeAction('raise_big'), 'raise_big');
  assert.equal(normalizeRangeAction('allin'), 'all_in');
  assert.match(REVIEW_PANEL, /import \{ normalizeRangeAction \} from '\.\.\/\.\.\/lib\/preflopRangeLab';/);
  assert.match(REVIEW_PANEL, /normalizeReviewAction\(userGrid\[hand\]\)/);
  assert.match(REVIEW_PANEL, /normalizeReviewAction\(solution\[hand\]\)/);
});

test('Achievements catalog populates every category tab and renders an empty-state fallback', () => {
  const catMatches = [...ACHIEVEMENTS_PAGE.matchAll(/\{\s*key:\s*'([^']+)',\s*label:/g)].map((m) => m[1]);
  assert.ok(catMatches.length >= 4, 'expected CATEGORIES list in achievements.js');
  for (const catKey of catMatches) {
    if (catKey === 'all') continue;
    assert.match(
      ACHIEVEMENTS_PAGE,
      new RegExp(`category:\\s*'${catKey}'`),
      `Achievements tab '${catKey}' must have at least one catalog item so the tab never renders blank`
    );
  }
  assert.match(
    ACHIEVEMENTS_PAGE,
    /filtered\.length === 0/,
    'Achievements page must render an explicit empty state if a filter yields zero items'
  );
});

test('Stats page uses Score units (not %), Title Case copy, and canonical /auth/login redirects everywhere', () => {
  assert.doesNotMatch(STATS_PAGE, /Best \{mode\.best\}%/, 'Stats best score must never append % to raw point scores');
  assert.match(STATS_PAGE, /Best Score \{mode\.best\.toLocaleString\(\)\}/);
  for (const [name, src] of [
    ['memory-games.js', PAGE],
    ['stats.js', STATS_PAGE],
    ['PreflopVipUpsell.jsx', VIP_UPSELL],
  ]) {
    assert.doesNotMatch(
      src,
      /['"]\/login\?/,
      `${name} must link directly to canonical /auth/login rather than 308-redirecting /login`
    );
  }
});

test('shareCard.js has zero em dashes, zero retired gold tokens, and persists bounded accuracy', () => {
  assert.doesNotMatch(SHARE_CARD, /\u2014/, 'shareCard.js must contain zero Unicode em dashes');
  assert.doesNotMatch(SHARE_CARD, /#FFD700|#F59E0B/i, 'shareCard.js must use #SmarterDesign ice/silver grade tokens instead of gold/amber');
  assert.match(SHARE_CARD, /export function savePersonalBest\(gameMode,\s*score,\s*grade,\s*accuracy = null\)/);
});

test('preflop-smarterdesign.css contains zero orphaned .preflop-launch-* dead rules', () => {
  assert.doesNotMatch(
    STYLES,
    /\.preflop-launch-/,
    'orphaned .preflop-launch-* selectors must stay removed after direct one-click mode cards'
  );
});
