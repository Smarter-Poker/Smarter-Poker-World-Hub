import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkTrainingSource(dir) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return [];
  let out = [];
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(dir, ent.name);
    if (ent.isDirectory()) out = out.concat(walkTrainingSource(rel));
    else if (/\.(js|jsx|ts|tsx)$/.test(rel)) out.push(rel);
  }
  return out;
}

test('the catalog gives every game a distinct name and preserves existing game links', async () => {
  const { TRAINING_LIBRARY, getGameBySlug } = await import('../src/data/TRAINING_LIBRARY.js');
  const names = TRAINING_LIBRARY.map(({ name }) => name.trim().toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.equal(getGameBySlug('cash-005').name, 'PLO Cash Decisions');
  assert.equal(getGameBySlug('bluff-catcher').name, 'Bluff Catcher');
});

test('click-anywhere-on-image and card surface opens the game across all Training card/entry/modal surfaces', () => {
  // 1. Lobby game card (main lobby + all category pages + grid & list views)
  const gameCard = read('src/components/training/lobby/TrainingGameCard.jsx');
  assert.match(gameCard, /handleCardClick/, 'TrainingGameCard must wire whole-card click handler');
  assert.match(gameCard, /onClick=\{handleCardClick\}/, 'TrainingGameCard article must launch on click outside nested buttons');
  assert.match(gameCard, /className=\{styles\.cardArtButton\}[\s\S]*?onStart\(game\)/, 'TrainingGameCard image button must launch game');

  // 2. Preview / Configure sheet artwork click
  const previewSheet = read('src/components/training/lobby/TrainingGamePreviewSheet.jsx');
  assert.match(previewSheet, /className=\{styles\.previewArtButton\}/, 'TrainingGamePreviewSheet must wrap preview artwork in clickable button');
  assert.match(previewSheet, /data-preview-art-launch=\{game\.id\}/, 'TrainingGamePreviewSheet image button must expose launch attribute');
  assert.match(previewSheet, /onClick=\{handleStart\}[\s\S]*?<TrainingGameArt/, 'TrainingGamePreviewSheet artwork click must call handleStart');

  // 3. Dedicated Training game entry sub-pages (shared by 18 routes)
  const gameEntry = read('src/components/training/TrainingGameEntry.jsx');
  assert.match(gameEntry, /<Link[\s\S]*?href=\{gameHref\}[\s\S]*?data-entry-art-launch=\{gameId\}[\s\S]*?<TrainingGameArt/, 'TrainingGameEntry artwork must be wrapped in Link to gameHref');
  assert.match(gameEntry, /className="entry-card" onClick=\{handleCardClick\}/, 'TrainingGameEntry card surface must navigate on click');

  // 4. Category hero artwork banner click
  const categoryPage = read('pages/hub/training/category/[categoryId].js');
  assert.match(categoryPage, /data-category-hero-launch=/, 'Category hero banner must be clickable to launch featured drill');
  assert.match(categoryPage, /sp-category-hero[\s\S]*?playGame\(featuredGame\)/, 'Category hero click must launch featuredGame');

  // 5. SessionSetupModal artwork click
  const setupModal = read('src/components/training/SessionSetupModal.jsx');
  assert.match(setupModal, /<button[\s\S]*?data-setup-art-launch=\{gameId\}[\s\S]*?onClick=\{handleStart\}[\s\S]*?<TrainingGameArt/, 'SessionSetupModal artwork must be clickable to start session');

  // 6. LevelSelector (/hub/training/play/[gameId]) campaign hero art + unlocked level cards
  const levelSelector = read('src/components/training/LevelSelector.tsx');
  assert.match(levelSelector, /<button[\s\S]*?data-level-art-launch=\{gameId\}[\s\S]*?handlePlayLevel/, 'LevelSelector hero artwork must be clickable to launch active level');
  assert.match(levelSelector, /handleCardClick[\s\S]*?onPlay\(level\)/, 'LevelSelector unlocked level cards must launch on card click');

  // 7. Coach mode hero artwork banner click
  const coachMode = read('pages/hub/training/coach-mode.js');
  assert.match(coachMode, /data-coach-hero-launch=/, 'Coach Mode hero banner must be clickable to start recommended lesson');
});

test('global #SMARTERDESIGN brushed-chrome hardware enhancement applies across Training pages, buttons, cards, and popups', () => {
  const worldCss = read('src/styles/worlds/training.css');
  assert.match(worldCss, /--sd-training-chrome:/, 'training.css must define global #SMARTERDESIGN brushed-chrome rim token');
  assert.match(worldCss, /--sd-training-face:/, 'training.css must define global #SMARTERDESIGN dark metallic face token');
  assert.match(worldCss, /--sd-training-blue:/, 'training.css must define global #SMARTERDESIGN cobalt active/primary token');
  assert.match(worldCss, /--sd-training-panel:/, 'training.css must define global #SMARTERDESIGN ink-navy panel token');
  assert.match(worldCss, /body\.world-training :where\(dialog, \.sp-training-modal-surface/, 'training.css must apply global #SMARTERDESIGN styling to all Training dialogs and popups');
  assert.match(worldCss, /body\.world-training \.sp-training-drawer-surface/, 'training.css must style left-anchored Training drawers without rounding the viewport-pinned edge');
  assert.match(worldCss, /body\.world-training dialog::backdrop/, 'training.css must style Training dialog backdrops');

  // Category page adopts TrainingLobby brushed-chrome controls
  const categoryPage = read('pages/hub/training/category/[categoryId].js');
  assert.match(categoryPage, /lobbyStyles\.chromeButton/, 'Category page controls must adopt #SMARTERDESIGN brushed-chrome buttons');
  assert.match(categoryPage, /lobbyStyles\.searchWell/, 'Category page search must adopt #SMARTERDESIGN search well');

  // All Training popups/modals/drawers/toasts adopt #SMARTERDESIGN and contain zero legacy flat/gold/purple chrome
  const upgradedPopups = [
    'src/components/training/CardSelectorModal.jsx',
    'src/components/training/LevelCompleteModal.jsx',
    'src/components/training/TrainingSettingsMenu.jsx',
    'src/components/training/TrainingSignInPrompt.jsx',
    'src/components/training/TrainingQuestionReport.jsx',
    'src/components/training/AchievementToast.jsx',
    'src/components/training/LeakFixerIntercept.jsx',
    'src/components/training/TrainerConfigModal.jsx',
    'src/components/training/GhostReplayEngine.jsx',
    'src/components/training/SessionShareCard.jsx',
  ];
  for (const rel of upgradedPopups) {
    const src = read(rel);
    assert.doesNotMatch(
      src,
      /#1a1a2e|#18191A|#1e1b4b|#7c3aed|#8b5cf6|#a855f7|#fbbf24|#f59e0b|#FFD700|#d4a020|#8b6914/i,
      `${rel} must not contain legacy flat, gold, amber, or purple styling`,
    );
  }
  for (const dialogRel of [
    'src/components/training/CardSelectorModal.jsx',
    'src/components/training/LevelCompleteModal.jsx',
    'src/components/training/TrainingSettingsMenu.jsx',
    'src/components/training/LeakFixerIntercept.jsx',
    'src/components/training/GhostReplayEngine.jsx',
    'src/components/training/SessionShareCard.jsx',
  ]) {
    const src = read(dialogRel);
    assert.match(src, /role="dialog"[\s\S]*?aria-modal="true"/, `${dialogRel} must expose role="dialog" and aria-modal="true"`);
  }
});

test('anti-regression: Training chrome CSS never clobbers active states, Phase 8 analysis buttons, header "?", raw card pickers, or mid-word button text', () => {
  const worldCss = read('src/styles/worlds/training.css');

  // 1. Mid-word wrapping guard (fixes "Upcomi ng", "Preflo p", "Monot one", "Beg inn er", "Confide nt", "20B b")
  const btnLayoutMatch = worldCss.match(
    /body\.world-training \.sp-training-page-stage :where\(button, \[role='button'\], \[role='tab'\], \.sd-button\):not\([^{]+\)\s*\{[^}]*\}/,
  );
  assert.ok(btnLayoutMatch, 'training.css button layout rule must exist');
  assert.doesNotMatch(
    btnLayoutMatch[0],
    /overflow-wrap:\s*(?:anywhere|break-word)/,
    'Training button rule must use overflow-wrap: normal (never anywhere or break-word, which chop English words mid-syllable inside flex rows)',
  );
  assert.match(btnLayoutMatch[0], /overflow-wrap:\s*normal/);
  assert.match(btnLayoutMatch[0], /word-break:\s*normal/);

  // 2. Unselected dark chrome Rule 1 must exclude active states, header "?", and raw controls
  const rule1Match = worldCss.match(/\/\* 1\. Every Training button[\s\S]*?\/\* 2\. Primary/);
  assert.ok(rule1Match, 'Global chrome Rule 1 block must exist');
  for (const excluded of [
    '.sd-header-help',
    "[data-training-raw-control='true']",
    "[aria-pressed='true']",
    "[aria-selected='true']",
    "[aria-checked='true']",
    "[aria-current='page']",
    "[data-active='true']",
    "[data-selected='true']",
  ]) {
    assert.ok(
      rule1Match[0].includes(excluded),
      `Global chrome Rule 1 must exclude ${excluded} so selected/active/Phase-8/raw controls are never overwritten to unselected dark chrome`,
    );
  }

  // 3. Cobalt active Rule 2 must have higher specificity than Rule 1 and exclude .sd-header-help + raw controls
  const rule2Match = worldCss.match(/\/\* 2\. Primary[\s\S]*?\/\* 3\. Every Training sub-page/);
  assert.ok(rule2Match, 'Global chrome Rule 2 block must exist');
  assert.match(rule2Match[0], /\.sp-training-page-stage\.sp-training-page-stage/, 'Rule 2 must out-specify Rule 1');
  assert.ok(rule2Match[0].includes('.sd-header-help'), 'Rule 2 must exclude .sd-header-help');
  assert.ok(rule2Match[0].includes("[data-training-raw-control='true']"), 'Rule 2 must exclude [data-training-raw-control]');

  // 3b. Every global .sp-training-page-stage button rule in training.css must respect [data-training-raw-control='true']
  const legacyCornerRule = worldCss.match(
    /body\.world-training \.sp-training-page-stage :where\(button, \[role='button'\], \.sp-card, \.sp-card-sm, \.sp-card-lg\):not\([^)]+\)/,
  );
  assert.ok(legacyCornerRule, 'Legacy corner reset rule must exist');
  assert.ok(
    legacyCornerRule[0].includes("[data-training-raw-control='true']"),
    'Legacy corner reset rule must exclude [data-training-raw-control]',
  );
  const legacyBevelRule = worldCss.match(
    /body\.world-training \.sp-training-page-stage :where\(button, \[role='button'\]\):not\([^)]+\)/,
  );
  assert.ok(legacyBevelRule, 'Legacy bevel/min-height rule must exist');
  assert.ok(
    legacyBevelRule[0].includes("[data-training-raw-control='true']"),
    'Legacy bevel/min-height rule must exclude [data-training-raw-control]',
  );

  // 4. Backdrop, 52-card picker, and replay modal protections
  const settingsMenu = read('src/components/training/TrainingSettingsMenu.jsx');
  assert.match(
    settingsMenu,
    /<button[\s\S]*?data-training-raw-control="true"[\s\S]*?styles\.backdrop/,
    'TrainingSettingsMenu backdrop button must carry data-training-raw-control="true" so global button chrome never paints it opaque',
  );
  assert.match(settingsMenu, /aria-pressed=\{viewMode === 'standard'\}/, 'TrainingSettingsMenu Beginner toggle must expose aria-pressed');
  assert.match(settingsMenu, /aria-pressed=\{viewMode === 'pro'\}/, 'TrainingSettingsMenu Pro toggle must expose aria-pressed');
  assert.match(settingsMenu, /className="sp-training-drawer-surface"/, 'TrainingSettingsMenu drawer must use sp-training-drawer-surface');

  const cardSelector = read('src/components/training/CardSelectorModal.jsx');
  assert.match(cardSelector, /data-allow-small="true"/, 'CardSelectorModal 52-card grid must opt out of 44px chrome button inflation');
  assert.match(cardSelector, /data-training-raw-control="true"/, 'CardSelectorModal playing cards must opt out of chrome button background clobbering');
  assert.match(cardSelector, /Escape/, 'CardSelectorModal must dismiss on Escape');

  for (const pickerRel of [
    'pages/hub/training/hand-lab.js',
    'pages/hub/training/equity-calculator.js',
    'pages/hub/training/custom-solve.js',
  ]) {
    const pickerSrc = read(pickerRel);
    assert.match(
      pickerSrc,
      /data-training-raw-control="true"/,
      `${pickerRel} 52-card picker buttons must carry data-training-raw-control="true" so global button chrome does not double-frame playing cards`,
    );
  }

  const ghostReplay = read('src/components/training/GhostReplayEngine.jsx');
  assert.match(ghostReplay, /Escape/, 'GhostReplayEngine must dismiss on Escape');
  assert.doesNotMatch(ghostReplay, /\bautoPlay\b/, 'GhostReplayEngine must not contain dead autoPlay state');

  const shareCard = read('src/components/training/SessionShareCard.jsx');
  assert.match(shareCard, /Escape/, 'SessionShareCard must dismiss on Escape');

  const leakFixer = read('src/components/training/LeakFixerIntercept.jsx');
  assert.match(leakFixer, /Escape/, 'LeakFixerIntercept must dismiss on Escape');

  const setupModal = read('src/components/training/SessionSetupModal.jsx');
  assert.match(setupModal, /className="sp-card-lg sp-setup-console"/, 'SessionSetupModal dialog card must retain sp-setup-console (styled by training.css modal rule)');
  assert.match(worldCss, /body\.world-training :where\(dialog, \.sp-training-modal-surface, \.sp-setup-console, \.sp-trainer-config-modal\)/, 'training.css must apply brushed-chrome modal frame to sp-setup-console and sp-trainer-config-modal');

  const trainerConfig = read('src/components/training/TrainerConfigModal.jsx');
  assert.match(trainerConfig, /sp-trainer-config-modal/, 'TrainerConfigModal dialog card must retain sp-trainer-config-modal');

  // 5. Sub-page active-state ARIA + wrap + zero forbidden purple/amber colors
  const preflop = read('pages/hub/training/preflop-charts.js');
  assert.match(preflop, /aria-pressed=\{scenario === s\.value\}/, 'preflop-charts scenario buttons must expose aria-pressed');
  assert.match(preflop, /aria-pressed=\{position === pos\}/, 'preflop-charts position buttons must expose aria-pressed');
  assert.match(preflop, /aria-pressed=\{compareMode\}/, 'preflop-charts compare toggle must expose aria-pressed');
  assert.doesNotMatch(preflop, /#7c3aed|#a855f7|rgba\(124,58,237|rgba\(168,85,247|rgba\(251,191,36/i, 'preflop-charts must not contain banned purple/amber styling');

  const flashcards = read('pages/hub/training/flashcards.js');
  assert.match(flashcards, /aria-pressed=\{catFilter === c\}/, 'flashcards category filters must expose aria-pressed');
  // #SMARTERDESIGN study-tools module (2026-11-27): the category chips wrap from .chips.
  const studyToolsCss = read('src/styles/training/study-tools.module.css');
  assert.ok(
    /flexWrap:\s*'wrap'/.test(flashcards) || (flashcards.includes('className={st.chips}') && /\.chips\s*\{[^}]*flex-wrap:\s*wrap/.test(studyToolsCss)),
    'flashcards category row must wrap cleanly on narrow phones',
  );

  const quizBuilder = read('pages/hub/training/quiz-builder.js');
  assert.match(quizBuilder, /aria-selected=\{tab === t\.id\}/, 'quiz-builder tabs must expose aria-selected');

  const jarvis = read('pages/hub/training/jarvis.js');
  assert.doesNotMatch(jarvis, /#fbbf24|rgba\(251,\s*191,\s*36|rgba\(139,\s*92,\s*246/i, 'jarvis.js must not use banned amber/gold/purple styling');

  const tournaments = read('pages/hub/training/tournaments.js');
  const playCss = read('src/styles/training/training-play.module.css');
  assert.ok(
    /whiteSpace:\s*'nowrap'/.test(tournaments) || (tournaments.includes('className={s.segmented}') && /\.segmented > \.button \{ white-space: nowrap; \}/.test(playCss)),
    'tournaments tabs must not split "Upcoming" mid-word',
  );
  assert.doesNotMatch(tournaments, /rgba\(251,\s*191,\s*36/i, 'tournaments.js offline banner must not use banned amber border');

  // 6. Deep Pass-2 hardened pages: active ARIA states, wrapping rows, centered icons, and zero banned purple across ALL 95 Training pages
  const solutions = read('pages/hub/training/solutions.js');
  assert.match(solutions, /aria-pressed=\{stackDepth === sd\}/, 'solutions.js stack buttons must expose aria-pressed');
  assert.match(solutions, /aria-pressed=\{boardTexture === tex\}/, 'solutions.js texture buttons must expose aria-pressed');
  assert.match(solutions, /whiteSpace:\s*'nowrap'/, 'solutions.js filter pills must not split mid-word');

  const studyGroupFinder = read('pages/hub/training/study-group-finder.js');
  assert.match(studyGroupFinder, /aria-pressed=\{filterFmt === f\}/, 'study-group-finder format buttons must expose aria-pressed');
  assert.match(studyGroupFinder, /aria-pressed=\{filterLevel === l\}/, 'study-group-finder level buttons must expose aria-pressed');
  assert.match(studyGroupFinder, /aria-pressed=\{sortBy === s\.k\}/, 'study-group-finder sort buttons must expose aria-pressed');
  // #SMARTERDESIGN study-tools module (2026-11-27): chip rows set nowrap in CSS.
  const studyCss = read('src/styles/training/study-tools.module.css');
  const studyChipsNoWrap = /\.page \.chips > :is\(a, button\) \{[^}]*white-space:\s*nowrap/.test(studyCss);
  assert.ok(/whiteSpace:\s*'nowrap'/.test(studyGroupFinder) || (studyGroupFinder.includes('className={st.chips}') && studyChipsNoWrap), 'study-group-finder level buttons must not split "Beginner"/"Intermediate"');

  const sessionNotes = read('pages/hub/training/session-notes.js');
  assert.match(sessionNotes, /aria-pressed=\{mood === m\.id\}/, 'session-notes mood buttons must expose aria-pressed');
  assert.match(sessionNotes, /aria-pressed=\{isActive\}/, 'session-notes tag buttons must expose aria-pressed');
  assert.match(sessionNotes, /aria-pressed=\{searchTerm === tag\}/, 'session-notes search tag buttons must expose aria-pressed');
  assert.ok(/flex:\s*'1 1 92px'/.test(sessionNotes) || (sessionNotes.includes('className={st.chips}') && studyChipsNoWrap), 'session-notes mood buttons must wrap cleanly instead of slicing "Confident"/"Frustrated"');

  const customSolve = read('pages/hub/training/custom-solve.js');
  assert.match(customSolve, /aria-pressed=\{heroPos === p\}/, 'custom-solve hero position buttons must expose aria-pressed');
  assert.match(customSolve, /aria-pressed=\{villainPos === p\}/, 'custom-solve villain position buttons must expose aria-pressed');
  assert.match(customSolve, /aria-pressed=\{stackDepth === sd\}/, 'custom-solve stack depth buttons must expose aria-pressed');

  const gtoNews = read('pages/hub/training/gto-news.js');
  const coachingCss = read('src/styles/training/sessions-coaching.module.css');
  assert.ok(
    /alignItems:\s*'center',\s*justifyContent:\s*'center',\s*width:\s*44,\s*height:\s*44/.test(gtoNews)
      || (gtoNews.includes('s.iconButton') && /\.iconButton \{[^}]*place-items:\s*center;[^}]*inline-size:\s*44px;[^}]*block-size:\s*44px/.test(coachingCss)),
    'gto-news bookmark star button must center its icon inside the 44px chrome target',
  );

  assert.match(read('pages/hub/training/drill-builder.js'), /aria-pressed=\{Boolean\(selected\)\}/, 'drill-builder Chip button must expose aria-pressed');
  assert.match(read('pages/hub/training/custom-rake.js'), /aria-pressed=\{preset\.id === r\.id\}/, 'custom-rake preset buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/focus-timer.js'), /aria-pressed=\{phase\.id === p\.id\}/, 'focus-timer phase buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/qre-explorer.js'), /aria-pressed=\{activePreset === p\.id\}/, 'qre-explorer preset buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/qre-explorer.js'), /aria-pressed=\{selectedSpot === key\}/, 'qre-explorer spot buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/rake-solutions.js'), /aria-pressed=\{activeRake\.id === rk\.id\}/, 'rake-solutions preset buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/rake-solutions.js'), /aria-pressed=\{selectedPosition === p\}/, 'rake-solutions position buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/short-deck-trainer.js'), /aria-pressed=\{mode === m\}/, 'short-deck-trainer mode buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/multiway-preflop.js'), /aria-pressed=\{selectedScenario === key\}/, 'multiway-preflop scenario buttons must expose aria-pressed');
  assert.match(read('pages/hub/training/multi-table.js'), /aria-pressed=\{isSelected\}/, 'multi-table drill buttons must expose aria-pressed');
  assert.match(read('src/components/training/GodModeArena.jsx'), /aria-selected=\{reviewTab === tab\.id\}/, 'GodModeArena review tabs must expose aria-selected');
  assert.doesNotMatch(read('src/components/training/PreflopChartStats.jsx'), /#7c3aed|#a855f7|#fbbf24|rgba\(251,191,36/i, 'PreflopChartStats must not use banned purple/amber colors');

  // Codebase-wide zero-purple, zero-pink AND zero-gold/amber guard across ALL 95 Training route files + ALL mounted Training components
  const allTrainingPages = ['pages/hub/training.js', ...walkTrainingSource('pages/hub/training')];
  const BANNED_UI_COLOR_RE = /#(?:7c3aed|8b5cf6|a855f7|a78bfa|c084fc|6d28d9|5b21b6|9333ea|1e1b4b|ec4899|f472b6|fbbf24|f59e0b|eab308|d97706|ca8a04|facc15|fde68a|ffd700|f2b84b|d4a020|8b6914)\b|rgba\(\s*(?:124\s*,\s*58\s*,\s*237|139\s*,\s*92\s*,\s*246|168\s*,\s*85\s*,\s*247|192\s*,\s*132\s*,\s*252|236\s*,\s*72\s*,\s*153|244\s*,\s*114\s*,\s*182|251\s*,\s*191\s*,\s*36|245\s*,\s*158\s*,\s*11|234\s*,\s*179\s*,\s*8|250\s*,\s*204\s*,\s*21|202\s*,\s*138\s*,\s*4|255\s*,\s*215\s*,\s*0)\b/i;
  const bannedColorHits = [];
  for (const rel of allTrainingPages) {
    const lines = read(rel).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      if (BANNED_UI_COLOR_RE.test(lines[i])) bannedColorHits.push(`${rel}:${i + 1}`);
    }
  }
  const mountedTrainingUiComponents = [
    'src/components/training/BlockerScorePanel.jsx',
    'src/components/training/GTOQuestionCard.jsx',
    'src/components/training/LeaderboardPanel.jsx',
    'src/components/training/PerformanceTrends.jsx',
    'src/components/training/GameBadge.jsx',
    'src/components/training/RangeGrid.jsx',
    'src/components/training/Card.tsx',
    'src/components/training/PreflopChartStats.jsx',
    'src/components/training/GodModeArena.jsx',
    'src/components/training/games/UniversalDynamicTable.jsx',
    'src/components/training/TrainingGameEntry.jsx',
    'src/components/training/TrainingImageHeader.jsx',
    'src/components/training/TrainingPageHead.jsx',
    'src/components/training/lobby/TrainingGameCard.jsx',
    'src/components/training/lobby/TrainingFiltersSheet.jsx',
    'src/components/training/lobby/TrainingGamePreviewSheet.jsx',
  ];
  for (const rel of mountedTrainingUiComponents) {
    const lines = read(rel).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
      // Physical casino chip denominations on the poker felt are authentic chip colors, not UI chrome
      if (rel.endsWith('UniversalDynamicTable.jsx') && /--chip-(?:face|rim|edge-1)/.test(lines[i])) continue;
      if (BANNED_UI_COLOR_RE.test(lines[i])) bannedColorHits.push(`${rel}:${i + 1}`);
    }
  }
  assert.deepEqual(
    bannedColorHits,
    [],
    `Banned purple/violet/pink/gold/amber UI accents found in Training pages or mounted components:\n${bannedColorHits.join('\n')}`,
  );

  // 7. Gameplay table wiring, instant 52-card picker prefetch, editorial gto-news headlines, and Playwright layout spec
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.doesNotMatch(udt, /PokerSoundManagerModule\.soundManager/, 'UniversalDynamicTable must import PokerSoundManager cleanly without nonexistent soundManager named export');
  assert.match(udt, /aria-selected=\{activeMode === mode\.id\}/, 'UniversalDynamicTable mode bar tabs must expose aria-selected');
  assert.match(udt, /aria-pressed=\{showRangeGrid\}/, 'UniversalDynamicTable Range toggle must expose aria-pressed');
  assert.match(udt, /aria-pressed=\{isCurrentBookmarked\}/, 'UniversalDynamicTable Save bookmark button must expose aria-pressed');

  const arena = read('src/components/training/GodModeArena.jsx') + '\n' + read('src/components/training/arena/PostSessionReviewScreen.jsx');
  assert.match(arena, /aria-pressed=\{difficulty === d\}/, 'GodModeArena difficulty buttons must expose aria-pressed');
  assert.match(arena, /aria-pressed=\{timerMode === t\.id\}/, 'GodModeArena timer buttons must expose aria-pressed');

  const playingCard = read('src/components/poker/PlayingCard.jsx');
  assert.match(playingCard, /export function preloadArenaDeckCards\(/, 'PlayingCard must export preloadArenaDeckCards for instant 52-card picker loading');
  assert.match(read('pages/hub/training/hand-lab.js'), /preloadArenaDeckCards\(\)/, 'hand-lab must preload 52-card arena deck assets');
  assert.match(read('pages/hub/training/hand-lab.js'), /<PlayingCard arena priority card=\{card\}/, 'hand-lab picker cards must render with priority eager loading');
  assert.match(read('pages/hub/training/equity-calculator.js'), /preloadArenaDeckCards\(\)/, 'equity-calculator must preload 52-card arena deck assets');
  assert.match(read('pages/hub/training/equity-calculator.js'), /<PlayingCard arena priority card=\{card\}/, 'equity-calculator picker cards must render with priority eager loading');

  assert.match(gtoNews, /data-training-raw-control="true"[\s\S]{0,120}aria-expanded=\{expanded === a\.id\}/, 'gto-news article headline must use data-training-raw-control="true" so it renders as clean editorial copy');

  const layoutSpec = read('e2e/030-training-smarterdesign-layout.spec.ts');
  assert.match(layoutSpec, /getClientRects\(\)/, 'Playwright layout spec must enforce per-word Range.getClientRects() anti-slicing check');
  assert.match(layoutSpec, /Select Hole Card 1/, 'Playwright layout spec must verify Hand Lab 52-card picker and Escape dismiss');

  // 8. Phase 3 hardening: Escape-key dialog dismissal, Hand Comparison 52-card Club Arena deck,
  //    PostgreSQL 22P02 -> 404 API resilience, study-groups try/catch, and lazy sheet code-splitting
  assert.match(read('pages/hub/training/equity-calculator.js'), /event\.key === 'Escape'[\s\S]{0,60}onClose\(\)/, 'equity-calculator CardGrid must dismiss on Escape');
  const handComp = read('pages/hub/training/hand-comparison.js');
  assert.match(handComp, /preloadArenaDeckCards\(\)/, 'hand-comparison must preload 52-card arena deck assets');
  assert.match(handComp, /<PlayingCard arena priority card=\{card\}/, 'hand-comparison picker cards must render authentic Club Arena cards with priority');
  assert.match(handComp, /data-training-raw-control="true"/, 'hand-comparison 52-card picker buttons must stay unframed');
  assert.match(handComp, /event\.key === 'Escape'[\s\S]{0,60}onClose\(\)/, 'hand-comparison CardPicker must dismiss on Escape');
  const tiltGuard = read('pages/hub/training/tilt-guard.js');
  assert.match(tiltGuard, /event\.key === 'Escape'[\s\S]{0,60}onClose\(\)/, 'tilt-guard BreathingExercise must dismiss on Escape');
  assert.match(tiltGuard, /role="dialog"[\s\S]{0,60}aria-labelledby="breathing-title"/, 'tilt-guard BreathingExercise must expose dialog semantics');

  assert.match(read('pages/api/training/tournaments.js'), /code === '22P02'[\s\S]{0,160}status\(404\)/, 'tournaments API must convert PostgreSQL 22P02 invalid UUID syntax to 404 instead of 503');
  assert.match(read('pages/api/training/get-sessions.js'), /detailErr\?\.code === '22P02'[\s\S]{0,100}status\(404\)/, 'get-sessions API must convert PostgreSQL 22P02 invalid UUID syntax to 404 instead of 503');
  const tournamentDetail = read('pages/hub/training/tournament/[id].js');
  assert.match(tournamentDetail, /isValidTournamentId = typeof id === 'string' && UUID_RE\.test\(id\)/, 'tournament detail page must validate UUID before fetching /api/training/tournaments');
  assert.match(tournamentDetail, /latestData\?\.success === false \? 0 : 15000/, 'tournament detail page must stop SWR polling when tournament lookup fails');
  for (const apiPath of [
    'pages/api/training/study-groups.js',
    'pages/api/training/study-groups/[groupId].js',
    'pages/api/training/study-groups/[groupId]/messages.js',
  ]) {
    const apiSrc = read(apiPath);
    assert.match(apiSrc, /export default async function handler\(req, res\) \{\s*try \{/, `${apiPath} must wrap handler in top-level try/catch`);
    assert.match(apiSrc, /catch \(err\)[\s\S]{0,160}status\(500\)/, `${apiPath} must return structured JSON 500 on unexpected errors`);
  }

  assert.match(read('pages/hub/training.js'), /dynamic\(\s*\(\) => import\('\.\.\/\.\.\/src\/components\/training\/lobby\/TrainingFiltersSheet'\)/, 'training lobby must dynamically import TrainingFiltersSheet');
  assert.match(read('pages/hub/training.js'), /dynamic\(\s*\(\) => import\('\.\.\/\.\.\/src\/components\/training\/lobby\/TrainingGamePreviewSheet'\)/, 'training lobby must dynamically import TrainingGamePreviewSheet');
  assert.match(read('pages/hub/training/category/[categoryId].js'), /dynamic\(\s*\(\) => import\('\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/lobby\/TrainingFiltersSheet'\)/, 'category page must dynamically import TrainingFiltersSheet');
  assert.match(read('pages/hub/training/multiway-preflop.js'), /dynamic\(\(\) => import\('\.\.\/\.\.\/\.\.\/src\/components\/ui\/BottomSheet'\)/, 'multiway-preflop must dynamically import BottomSheet');
  assert.match(read('pages/hub/training/short-deck-trainer.js'), /dynamic\(\(\) => import\('\.\.\/\.\.\/\.\.\/src\/components\/ui\/BottomSheet'\)/, 'short-deck-trainer must dynamically import BottomSheet');
});

test('anti-regression: all Training GET /api/training/tool-records callers guard signed-out visitors against spurious 401 errors', () => {
  const routeFiles = ['pages/hub/training.js', ...walkTrainingSource('pages/hub/training')];
  const unguarded = [];

  for (const rel of routeFiles) {
    const src = read(rel);
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (/authedFetch\(['"`]\/api\/training\/tool-records\?/.test(lines[i])) {
        // Check preceding 35 lines for an auth/token guard
        const windowText = lines.slice(Math.max(0, i - 35), i + 1).join('\n');
        const hasGuard = /if\s*\(\s*!(?:getAccessToken|getSessionToken|getAuthUser|token)\b/.test(windowText)
          || /getAccessToken\(\)\s*\)/.test(windowText);
        if (!hasGuard) {
          unguarded.push(`${rel}:${i + 1}`);
        }
      }
    }
  }
  assert.deepEqual(
    unguarded,
    [],
    `Found unguarded GET /api/training/tool-records calls that cause 401 errors for guests:\n${unguarded.join('\n')}`,
  );

  // drill-builder must check getSession() before EVERY getUser() call and guard missing env vars in getSupabase()
  const drillBuilder = read('pages/hub/training/drill-builder.js');
  assert.match(drillBuilder, /if\s*\(!url\s*\|\|\s*!key\)\s*return\s*null;/, 'drill-builder.js getSupabase() must return null cleanly when Supabase env vars are absent');
  const getUserCount = (drillBuilder.match(/\.auth\.getUser\(\)/g) || []).length;
  const getSessionCount = (drillBuilder.match(/\.auth\.getSession\(\)/g) || []).length;
  assert.ok(getUserCount >= 1 && getSessionCount >= getUserCount, 'drill-builder.js must guard every auth.getUser() call with auth.getSession()');
  assert.match(
    drillBuilder,
    /auth\.getSession\(\)[\s\S]*?if\s*\(!sessionData\?\.session\?\.user\)\s*\{?\s*return;/,
    'drill-builder.js must guard signed-out visitors with getSession() before calling getUser()',
  );
});

test('anti-regression AST: zero nested interactive elements and zero unclickable <TrainingGameArt> across the entire Training codebase', () => {
  const parser = require('@babel/parser');
  const traverse = require('@babel/traverse').default;
  const files = [
    'pages/hub/training.js',
    ...walkTrainingSource('pages/hub/training'),
    ...walkTrainingSource('src/components/training'),
  ];

  const nestedInteractive = [];
  const unclickableArt = [];

  for (const rel of files) {
    const code = read(rel);
    const ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
    traverse(ast, {
      JSXElement(p) {
        const nameNode = p.node.openingElement.name;
        const tag = nameNode.type === 'JSXIdentifier'
          ? nameNode.name
          : nameNode.type === 'JSXMemberExpression'
            ? `${nameNode.object.name}.${nameNode.property.name}`
            : '';
        const isInteractive = tag === 'button' || tag === 'a' || tag === 'Link' || tag === 'motion.button' || tag === 'motion.a';
        if (isInteractive) {
          let cur = p.parentPath;
          while (cur) {
            if (cur.isJSXElement()) {
              const pName = cur.node.openingElement.name;
              const pTag = pName.type === 'JSXIdentifier'
                ? pName.name
                : pName.type === 'JSXMemberExpression'
                  ? `${pName.object.name}.${pName.property.name}`
                  : '';
              if (pTag === 'button' || pTag === 'a' || pTag === 'Link' || pTag === 'motion.button' || pTag === 'motion.a') {
                nestedInteractive.push(`${rel}:${p.node.loc?.start?.line} <${tag}> inside <${pTag}>`);
                break;
              }
            }
            cur = cur.parentPath;
          }
        }
        if (tag === 'TrainingGameArt') {
          let cur = p.parentPath;
          let clickable = false;
          while (cur) {
            if (cur.isJSXElement()) {
              const pName = cur.node.openingElement.name;
              const pTag = pName.type === 'JSXIdentifier'
                ? pName.name
                : pName.type === 'JSXMemberExpression'
                  ? `${pName.object.name}.${pName.property.name}`
                  : '';
              const hasOnClick = cur.node.openingElement.attributes.some(
                (a) => a.type === 'JSXAttribute' && a.name?.name === 'onClick',
              );
              if (pTag === 'button' || pTag === 'a' || pTag === 'Link' || pTag === 'motion.button' || hasOnClick) {
                clickable = true;
                break;
              }
            }
            cur = cur.parentPath;
          }
          if (!clickable) {
            unclickableArt.push(`${rel}:${p.node.loc?.start?.line} <TrainingGameArt> is not inside a clickable element`);
          }
        }
      },
    });
  }

  assert.deepEqual(nestedInteractive, [], `Nested interactive elements detected:\n${nestedInteractive.join('\n')}`);
  assert.deepEqual(unclickableArt, [], `Unclickable <TrainingGameArt> detected:\n${unclickableArt.join('\n')}`);
});

test('anti-regression 107-game 1:1 Poker Arena parity, #SMARTERDESIGN coverage, strict 2-font discipline, and uncluttered HUD', async () => {
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const { GAME_CONFIGS } = await import('../src/config/gameConfigs.js');
  const routerSrc = read('src/components/training/GameUIRouter.jsx');

  assert.equal(TRAINING_LIBRARY.length, 107, 'Canonical TRAINING_LIBRARY must contain all 107 games');

  // 1. Every single one of the 107 games must be explicitly mapped in GAME_TYPE_MAP and match GAME_CONFIGS seat format
  const routingMismatches = [];
  for (const game of TRAINING_LIBRARY) {
    const cfg = GAME_CONFIGS[game.id];
    if (!cfg) {
      routingMismatches.push(`${game.id}: missing GAME_CONFIGS entry`);
      continue;
    }
    const m = routerSrc.match(new RegExp(`'${game.id}'\\s*:\\s*'(6max|mtt|spins|heads-up)'`));
    if (!m) {
      routingMismatches.push(`${game.id}: missing explicit GAME_TYPE_MAP entry in GameUIRouter.jsx`);
      continue;
    }
    const mappedType = m[1];
    const fmt = String(cfg.format || '').toLowerCase();
    if (fmt.includes('heads-up') && mappedType !== 'heads-up') routingMismatches.push(`${game.id}: expected heads-up, got ${mappedType}`);
    if (fmt.includes('3-max') && mappedType !== 'spins') routingMismatches.push(`${game.id}: expected spins (3-Max), got ${mappedType}`);
    if (fmt.includes('9-max') && mappedType !== 'mtt') routingMismatches.push(`${game.id}: expected mtt (9-Max), got ${mappedType}`);
    // A six-handed TOURNAMENT (mtt-009 Resteal Wars) keeps the tournament
    // table (ante, tournament chrome); its seat count comes from the question.
    const sixHandedTournament = cfg.gameType === 'tournament' && mappedType === 'mtt';
    if (fmt.includes('6-max') && mappedType !== '6max' && !sixHandedTournament) routingMismatches.push(`${game.id}: expected 6max, got ${mappedType}`);
  }
  assert.deepEqual(
    routingMismatches,
    [],
    `Found 107-game routing or seat-count mismatches:\n${routingMismatches.join('\n')}`,
  );

  // 2. Psychology concepts use #SMARTERDESIGN; recorded hands retain Arena art.
  const psyUi = read('src/components/training/games/PsychologyTiltControlUI.jsx');
  assert.match(psyUi, /className="smarterdesign"/, 'PsychologyTiltControlUI must opt into .smarterdesign');
  assert.match(psyUi, /hasRecordedHand && \([\s\S]{0,150}data-club-arena-table-stage="true"/, 'PsychologyTiltControlUI must render a table only when the question records a hand');
  assert.match(psyUi, /<PlayingCard arena /, 'PsychologyTiltControlUI must render authentic Club Arena cards');
  assert.match(psyUi, /className="sd-panel"/, 'PsychologyTiltControlUI must use the shared #SMARTERDESIGN chrome panel');
  assert.match(psyUi, /scenarioDescription=\{scenarioDescription\}/, 'The authored concept context must reach the question card without changing the signed question');

  // 3. Every file in the 107-game launch & gameplay pipeline must have #SMARTERDESIGN and ZERO Orbitron / Courier New / monospace fonts
  const gameplayPipeline = [
    'pages/hub/training/play/[gameId].js',
    'pages/hub/training/arena/[gameId].js',
    'src/components/training/LevelSelector.tsx',
    'src/components/training/GodModeArena.jsx',
    'src/components/training/games/UniversalDynamicTable.jsx',
    'src/components/training/games/PsychologyTiltControlUI.jsx',
    'src/components/training/GTOQuestionCard.jsx',
    'src/components/training/TrainingGameEntry.jsx',
  ];
  for (const rel of gameplayPipeline) {
    const src = read(rel);
    assert.match(
      src,
      /smarterdesign|sd-panel|sd-button/,
      `${rel} must include #SMARTERDESIGN framing`,
    );
    assert.doesNotMatch(
      src,
      /Orbitron|Courier New|fontFamily[^;\n]*monospace/i,
      `${rel} must not use legacy Orbitron, Courier New, or monospace font stacks`,
    );
  }

  // 4. Settings reveals the advanced disclosure; the duplicate units/stakes
  // controls remain reachable there without filling the default toolbar.
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(udt, /const showTableCustomControls = customizeOpen;/);
  assert.match(udt, /data-customize-table-toggle="true"[\s\S]{0,220}aria-expanded=\{customizeOpen\}[\s\S]{0,180}onClick=\{\(\) => setCustomizeOpen\(\(prev\) => !prev\)\}/,
    'The Settings button must expose and toggle the same state that reveals advanced controls');
  const disclosureIdx = udt.indexOf('{showTableCustomControls && <details');
  const disclosureEnd = udt.indexOf('</details>}', disclosureIdx);
  const settingsToggleIdx = udt.indexOf('data-unit-toggle-entry="settings"');
  const stakesBadgeIdx = udt.indexOf('data-training-stakes-badge="true"');
  assert.ok(disclosureIdx > 0 && disclosureEnd > disclosureIdx, 'Advanced study tools must remain inside the Settings disclosure');
  assert.match(udt.slice(disclosureIdx, disclosureEnd), /open=\{studyToolboxOpen\}[\s\S]{0,150}onToggle=\{\(e\) => setStudyToolboxOpen\(Boolean\(e\.currentTarget\.open\)\)\}/,
    'The study-tools summary must open and close its contents through the normal disclosure event');
  assert.ok(settingsToggleIdx > disclosureIdx && settingsToggleIdx < disclosureEnd, 'The extra units toggle must remain inside advanced Settings');
  assert.ok(stakesBadgeIdx > disclosureIdx && stakesBadgeIdx < disclosureEnd, 'The stakes readout must remain inside advanced Settings');

  // 5. Hardening guards for every visual/layout/data defect found during the 107-game Chromium click-through:
  // (a) Never treat Number(null) === 0 as finite HUD stats (prevents literal "null/null/--" on Villain seats)
  assert.doesNotMatch(
    udt,
    /hasHudStats\s*=\s*Number\.isFinite\(Number\(vpipVal\)\)/,
    'UniversalDynamicTable must guard vpipVal/pfrVal against null/empty before Number() so "null/null/--" can never render',
  );
  assert.match(udt, /isFiniteMetric\(vpipVal\)\s*&&\s*isFiniteMetric\(pfrVal\)/);
  assert.match(udt, /isFiniteSeatMetric\(vpipVal\)\s*&&\s*isFiniteSeatMetric\(pfrVal\)/);

  // (b) Toolbar seat-count badge must read authoritative playerCount (not activeGameFormat === "9max" which mislabeled MTT as 6-Max)
  assert.match(
    udt,
    /playerCount === 2 \? 'Heads-Up' : `\$\{playerCount\}-Handed`[\s\S]{0,90}isTournamentHand \? 'Tournament' : 'Cash'/,
    'The compact toolbar summary must derive its ring size and game type from the current question',
  );

  // (c) Desktop & Mobile Club Arena poker tables must never be crushed into a narrow sliver by fixed 100dvh overflow:hidden
  assert.match(udt, /flex:\s*1 0 384px !important;/, 'Desktop .sp-club-gto-table-area must enforce spacious above-the-fold Club Arena height');
  assert.match(udt, /flex:\s*1 0 380px !important;/, 'Mobile .sp-club-gto-table-area must enforce full-width readable Club Arena height instead of crushing to 220px');
  assert.match(udt, /potOverlayRow:\s*\{[\s\S]{0,160}flexWrap:\s*'wrap'/, 'Pot/SPR overlay row must wrap cleanly inside 9-Max felt without touching UTG+1/HJ seats');
  assert.doesNotMatch(udt, /styles\.questionOfPill/, 'Duplicate floating Question X Of Y pill must not overlap hero hole cards');

  // (c2) mtt-018 Button Warfare must resolve as a 9-Max MTT preset (preserving PLO4 variant) so seat count matches GAME_CONFIGS
  const presetsSrc = read('src/lib/training/trainingPresets.mjs');
  assert.match(
    presetsSrc,
    /gameId === 'mtt-018'[\s\S]{0,160}format:\s*'mtt'/,
    'mtt-018 Button Warfare must resolve format: "mtt" (9-Max) rather than inheriting 6-Max cash format',
  );
  const arena = read('src/components/training/GodModeArena.jsx');
  assert.doesNotMatch(
    arena,
    /fullScreenContainer:\s*\{[\s\S]{0,180}height:\s*'100dvh'/,
    'GodModeArena fullScreenContainer must allow full-height desktop poker table without vertical clipping',
  );
  assert.match(arena, /className="sd-panel"/, 'GodModeArena error/auth fallback card must use #SMARTERDESIGN .sd-panel');

  // (d) LevelSelector must not crush the 2-column .sp-level-header grid to 600px, and training.css must unify fonts to #SMARTERDESIGN
  const levelSel = read('src/components/training/LevelSelector.tsx');
  assert.doesNotMatch(
    levelSel,
    /header:\s*\{[\s\S]{0,160}maxWidth:\s*600/,
    'LevelSelector header must not constrain maxWidth to 600px against the 2-column .sp-level-header grid',
  );
  const trainingCss = read('src/styles/worlds/training.css');
  assert.match(
    trainingCss,
    /body\.world-training\s*\{[\s\S]{0,200}font-family:\s*var\(--font-inter,\s*Inter\)/,
    'body.world-training must set #SMARTERDESIGN Inter font so browser never falls back to Times',
  );
  assert.doesNotMatch(
    trainingCss,
    /Orbitron|jetbrains-mono|Share Tech Mono|Courier New|monospace/i,
    'src/styles/worlds/training.css must contain zero legacy Orbitron/monospace font declarations',
  );

  // (e) GTOQuestionCard feedback overlay must have enough height so Next Question / Practice Again / Report buttons never clip
  const qCard = read('src/components/training/GTOQuestionCard.jsx');
  assert.match(qCard, /minHeight:\s*'540px'/, 'GTOQuestionCard container must reserve >= 540px so feedback action buttons never clip');
});

test('anti-regression Phase 5: entire Training world (all 94 routes + all components + all modals) enforces strict 2-font #SMARTERDESIGN discipline, Solutions empty state, and null-metric guards', () => {
  const walkFiles = (dir) => {
    const out = [];
    const abs = path.join(ROOT, dir);
    if (!fs.existsSync(abs)) return out;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkFiles(rel));
      else if (/\.(js|jsx|ts|tsx|css)$/.test(ent.name) && !ent.name.includes('.test.')) out.push(rel);
    }
    return out;
  };

  // 1. ZERO legacy Orbitron / Courier New / JetBrains Mono / Share Tech Mono / ui-monospace / monospace font declarations across the entire Training world
  const allTrainingFiles = [
    'pages/hub/training.js',
    ...walkFiles('pages/hub/training'),
    ...walkFiles('src/components/training'),
    ...walkFiles('src/styles/training'),
    'src/components/poker/QuizAnswer.jsx',
    'src/styles/worlds/training.css',
  ];
  const offenders = [];
  const legacyFontRe = /(?:fontFamily|font-family|font)\s*[:=]\s*[^\n;{}]*(?:Orbitron|--font-orbitron|Courier New|JetBrains|Share Tech|ui-monospace|\bmonospace\b)/i;
  for (const rel of allTrainingFiles) {
    const src = read(rel);
    if (legacyFontRe.test(src)) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `Training world files must not declare legacy Orbitron/monospace fonts: ${offenders.join(', ')}`,
  );

  // 2. All 4 shared Training modals wear #SMARTERDESIGN framing
  for (const modalRel of [
    'src/components/training/CardSelectorModal.jsx',
    'src/components/training/LevelCompleteModal.jsx',
    'src/components/training/SessionSetupModal.jsx',
    'src/components/training/TrainerConfigModal.jsx',
  ]) {
    assert.match(read(modalRel), /smarterdesign/, `${modalRel} must opt into .smarterdesign framing`);
  }

  // 3. /hub/training/solutions renders a #SMARTERDESIGN empty-state card instead of a blank right pane
  const solutionsSrc = read('pages/hub/training/solutions.js');
  assert.match(solutionsSrc, /data-solutions-empty-detail="true"/, 'solutions.js must render a guided empty-state panel when no spot is selected');

  // 4. tournament-prep.js and daily-goals.js guard against Number(null) === 0 coercion
  const tourneyPrep = read('pages/hub/training/tournament-prep.js');
  assert.match(tourneyPrep, /isPositiveMetric\(saved\.buyIn\)/, 'tournament-prep.js must reject null/empty saved numeric fields before Number()');
  const dailyGoals = read('pages/hub/training/daily-goals.js');
  assert.match(dailyGoals, /hasValidStreakDays/, 'daily-goals.js must reject null/empty streakDays before Number()');
});

test('anti-regression Phase 6: 1:1 Club Arena semantic action button colors, Hero nameplate overflow guard, concise Villain action chips, unclipped top avatars, and Psychology Club Arena racetrack table', () => {
  const worldCss = read('src/styles/worlds/training.css');

  // 1. Global #SMARTERDESIGN Rule 1 & Rule 2 must NEVER clobber Club Arena [data-action] semantic colors (Red Fold / Blue Call / Green Raise / Cyan All-In)
  const rule1Match = worldCss.match(/\/\* 1\. Every Training button[\s\S]*?\/\* 2\. Primary/);
  assert.ok(rule1Match && rule1Match[0].includes('[data-action]'), 'training.css Rule 1 must exclude [data-action] so Fold/Call/Raise/All-In are never painted dark navy');
  const rule2Match = worldCss.match(/\/\* 2\. Primary[\s\S]*?\/\* 2b\. Club Arena/);
  assert.ok(rule2Match && rule2Match[0].includes('[data-action]'), 'training.css Rule 2 must exclude [data-action]');
  assert.match(worldCss, /\[data-action='fold'\][\s\S]{0,400}#ff4b52[\s\S]{0,120}#f00819/, 'Fold button must render Club Arena Red gradient inside #SMARTERDESIGN chrome');
  assert.match(worldCss, /\[data-action='call'\][\s\S]{0,400}#1aa2ff[\s\S]{0,120}#0879ef/, 'Check/Call button must render Club Arena Blue gradient inside #SMARTERDESIGN chrome');
  assert.match(worldCss, /\[data-action='raise'\][\s\S]{0,400}#14df75[\s\S]{0,120}#00ad4e/, 'Bet/Raise button must render Club Arena Green gradient inside #SMARTERDESIGN chrome');
  assert.match(worldCss, /\[data-action='allin'\][\s\S]{0,400}#51c9ff[\s\S]{0,120}#0873ff/, 'All-In button must render Club Arena Electric-Cyan gradient inside #SMARTERDESIGN chrome');

  // 2. Daily Challenge poker action buttons must carry semantic data-action attributes before reveal
  const dailyChallenge = read('pages/hub/training/daily-challenge.js');
  assert.match(dailyChallenge, /data-action=\{semanticAction\}/, 'daily-challenge.js must pass semantic data-action to QuizAnswer for Club Arena color coding');

  // 3. UniversalDynamicTable Hero nameplate overflow, concise Villain action chip, top avatar head clearance, and in-felt raw-control guard
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(udt, /function formatShortClubAction\(/, 'UniversalDynamicTable must define formatShortClubAction so Villain pills show "RAISE 2.5 BB" instead of truncated prose');
  assert.match(udt, /formatShortClubAction\(villainSeatAction\.action/, 'Villain action bubble must render formatted short Club Arena action tokens');
  const tableArea = udt.slice(udt.indexOf('className="sp-club-gto-table-area"'));
  const headClearance = tableArea.match(/paddingTop:\s*isMobile \? (\d+) : (\d+)/);
  const bubbleHeight = udt.match(/const bubbleH = ui\((\d+)\)/);
  const actionGap = udt.slice(udt.indexOf('data-training-seat-action="true"')).match(/top:\s*-bubbleH - ui\((\d+)\)/);
  assert.ok(headClearance && bubbleHeight && actionGap, 'The recorded action must sit one full bubble height plus a gap above its avatar');
  const requiredClearance = Number(bubbleHeight[1]) + Number(actionGap[1]);
  assert.ok(Number(headClearance[1]) >= requiredClearance && Number(headClearance[2]) >= requiredClearance,
    'Both phone and desktop table gutters must contain the above-avatar action, not clip its top edge');
  assert.match(udt, /title=\{seatLabel\}[\s\S]{0,600}overflow:\s*'hidden'[\s\S]{0,120}textOverflow:\s*'ellipsis'/, 'Seat nameplate label must truncate long usernames with ellipsis so Hero name never collides with Hero hole cards');
  assert.match(udt, /data-seat-stack-display="true"[\s\S]{0,120}data-training-raw-control="true"/, 'Seat stack display role="button" must opt out of 44px chrome slab inflation');
  assert.match(udt, /data-club-arena-pot-pill="true"[\s\S]{0,120}data-training-raw-control="true"/, 'Center pot pill role="button" must opt out of chrome slab inflation so it never covers flop board cards');
  assert.match(udt, /if\s*\(visibleBoard\.length > 0(?: \|\| chartTable)?\)\s*\{[\s\S]{0,160}belowBoard:\s*true/, 'Postflop pot pill must anchor below community board cards so flop/turn/river cards are never covered');
  assert.match(udt, /maxWidth:\s*Math\.max\(108,\s*plateW/, 'Villain action bubble must allow at least 108px width so "RAISE 2.5 BB" / "ALL-IN 15 BB" never truncate');
  assert.ok(rule1Match[0].includes('.sp-club-gto-table *'), 'training.css Rule 1 must exclude .sp-club-gto-table * so in-felt elements never get bloated into chrome boxes');

  // 4. Recorded psychology hands retain Arena art; standalone concepts invent no table.
  const psyUi = read('src/components/training/games/PsychologyTiltControlUI.jsx');
  assert.match(psyUi, /hasRecordedHand && \([\s\S]{0,220}data-club-arena-racetrack="true"/, 'Only recorded psychology hands may render the Club Arena racetrack table band');
  assert.match(psyUi, /skin_carbon_ion-CEYiGucA-v6\.png/, 'PsychologyTiltControlUI must use the authentic Club Arena carbon-ion racetrack felt asset');
  assert.match(psyUi, /\/avatars\/table\/free_business\.webp/, 'PsychologyTiltControlUI must render a verified Club Arena Villain seat portrait');
  assert.match(psyUi, /\/avatars\/table\/free_cowboy\.webp/, 'PsychologyTiltControlUI must render a verified Club Arena Hero seat portrait');
  assert.match(psyUi, /<GTOQuestionCard[\s\S]{0,220}gameId=\{gameId\}/, 'PsychologyTiltControlUI must preserve the GTOQuestionCard gameId wiring contract');
});

test('anti-regression Phase 7: smarterdesign.css preserves [data-action] colors on daily-challenge, zero null-coercion data bugs, zero division-by-zero NaN%, and universal Escape dialog dismissal', () => {
  // 1. styles/smarterdesign.css must never clobber [data-action] or [data-training-raw-control="true"] on .sp-training-head pages (fixes flat dark daily-challenge buttons)
  const sdCss = read('styles/smarterdesign.css');
  const sdButtonRules = sdCss.match(/\.sp-training-page-stage:has\(\.sp-training-head\) button\[style\][^\n]+/g) || [];
  assert.ok(sdButtonRules.length >= 3, 'styles/smarterdesign.css must retain its 3 Training head button rules');
  for (const rule of sdButtonRules) {
    assert.ok(rule.includes('[data-action]'), `smarterdesign.css rule must exclude [data-action] so Club Arena Red/Blue/Green/Cyan action colors are never overwritten:\n${rule}`);
    assert.ok(rule.includes('[data-training-raw-control="true"]'), `smarterdesign.css rule must exclude [data-training-raw-control="true"]:\n${rule}`);
  }

  // 2. Null-coercion guards: Number(null) === 0 must never produce literal "null BB" or corrupt accuracy/EV-loss tallies
  const spotTrainer = read('pages/hub/training/spot-trainer.js');
  assert.match(spotTrainer, /potBb !== null && spot\.decisionNode\?\.potBb !== undefined[\s\S]{0,120}Number\.isFinite\(Number\(spot\.decisionNode\.potBb\)\)/, 'spot-trainer.js must guard potBb against null/empty so literal "null BB" can never render');
  assert.match(spotTrainer, /handEvBb !== null && spot\.handEvBb !== undefined[\s\S]{0,120}Number\.isFinite\(Number\(spot\.handEvBb\)\)/, 'spot-trainer.js must guard handEvBb against null/empty so literal "null BB" can never render');

  const dailyChallenge = read('pages/hub/training/daily-challenge.js');
  assert.match(dailyChallenge, /completed\.accuracy !== null && completed\.accuracy !== undefined[\s\S]{0,120}Number\.isFinite\(Number\(completed\.accuracy\)\)/, 'daily-challenge.js must not coerce null accuracy to 0');
  assert.match(dailyChallenge, /recorded\.evidence\.evLoss !== null[\s\S]{0,220}Number\.isFinite\(Number\(recorded\.evidence\.evLoss\)\)/, 'daily-challenge.js must not coerce null evidence.evLoss to 0');
  assert.match(dailyChallenge, /feedback\?\.evLoss !== null[\s\S]{0,220}Number\.isFinite\(Number\(feedback\?\.evLoss\)\)/, 'daily-challenge.js must not coerce null feedback.evLoss to 0');

  const arenaPage = read('pages/hub/training/arena/[gameId].js');
  assert.match(arenaPage, /hasExplicitAccuracy = results\.accuracy !== null[\s\S]{0,360}questionsAnswered > 0/, 'arena/[gameId].js must guard results.accuracy against null coercion and questionsAnswered against 0 division');

  const multiTable = read('pages/hub/training/multi-table.js');
  assert.match(multiTable, /nextState\?\.lastEVLoss !== null && nextState\?\.lastEVLoss !== undefined[\s\S]{0,120}Number\.isFinite\(Number\(nextState\.lastEVLoss\)\)/, 'multi-table.js must not count null lastEVLoss as a measured EV decision');

  const pvpLobby = read('pages/hub/training/pvp-lobby.js');
  assert.match(pvpLobby, /hasChalEv = chalGrade\?\.evLoss !== null/, 'pvp-lobby.js must not coerce null challenger evLoss to 0');
  assert.match(pvpLobby, /hasOppEv = oppGrade\?\.evLoss !== null/, 'pvp-lobby.js must not coerce null opponent evLoss to 0');

  // 3. Division-by-zero NaN% guards & WCAG Escape dismissal on every Training dialog
  const levelComplete = read('src/components/training/LevelCompleteModal.jsx');
  assert.match(levelComplete, /safeTotal > 0 \? Math\.round\(/, 'LevelCompleteModal must guard accuracy calculation against totalQuestions === 0');
  assert.match(levelComplete, /event\.key === 'Escape'[\s\S]{0,40}onExit\(\)/, 'LevelCompleteModal role="dialog" must dismiss on Escape');
  assert.doesNotMatch(levelComplete, /<button\s+className=/, 'LevelCompleteModal buttons must declare explicit type="button"');

  const qCard = read('src/components/training/GTOQuestionCard.jsx');
  assert.match(qCard, /roundCompletion\(questionNumber, totalQuestions, showFeedback, question\)/, 'GTOQuestionCard must share the completed-question progress calculation');
  assert.match(read('src/lib/training/questionPresentation.mjs'), /Math\.max\(1,\s*Number\(totalQuestions\) \|\| 1\)/, 'The shared progress calculation must guard against totalQuestions <= 0');

  const actionAcc = read('src/components/training/ActionAccuracyPanel.jsx');
  assert.match(actionAcc, /totalHands > 0 \? Math\.round\(\(a\.total \/ totalHands\) \* 100\) : 0/, 'ActionAccuracyPanel must guard usage percent against totalHands === 0');

  const posGraph = read('src/components/training/PositionProfitGraph.jsx');
  assert.match(posGraph, /totalHands > 0 \? \(\(totalProfit \/ totalHands\) \* 100\)\.toFixed\(1\) : '0\.0'/, 'PositionProfitGraph must guard overall BB/100 against totalHands === 0');

  const mtTracker = read('src/components/training/MultiTableTracker.jsx');
  assert.match(mtTracker, /totalHands > 0 \? TABLES\.reduce/, 'MultiTableTracker must guard avgWinRate against totalHands === 0');

  const utt = read('src/components/training/UniversalTrainingTable.tsx');
  assert.match(utt, /totalQuestions > 0 \? Math\.round\(\(score \/ totalQuestions\) \* 100\) : 0/, 'UniversalTrainingTable must guard victory accuracy against totalQuestions === 0');
  assert.match(utt, /event\.key === 'Escape'[\s\S]{0,40}handleDismissFeedback\(\)/, 'UniversalTrainingTable feedback dialog must dismiss on Escape');
});

test('anti-regression Phase 8: crisp brushed-steel frames & 16:9 cards, Game Wizard next to Recommended, value-ranked ordering, Club Arena saved table & avatar sync, clean arena header/prompts/blinds/slider, and centered #SMARTERDESIGN Result Popup Modal', async () => {
  // 1. ZERO jagged 10-stop zebra chrome borders (#fbffff 0%, #647988 7%) anywhere in Training CSS or components + exact 16/9 card aspect ratio
  const lobbyCss = read('src/components/training/lobby/TrainingLobby.module.css');
  const worldCss = read('src/styles/worlds/training.css');
  const gameCard = read('src/components/training/GameCard.jsx');
  assert.doesNotMatch(lobbyCss, /#fbffff 0%,\s*#647988 7%/i, 'TrainingLobby.module.css must use crisp vertical brushed-steel rims, never jagged 10-stop diagonal zebra gradients');
  assert.doesNotMatch(worldCss, /#fbffff 0%,\s*#647988 7%/i, 'training.css must use crisp vertical brushed-steel rims, never jagged 10-stop diagonal zebra gradients');
  assert.doesNotMatch(gameCard, /#fbffff 0%,\s*#647988 7%/i, 'GameCard.jsx must use crisp vertical brushed-steel rims');
  assert.match(lobbyCss, /\.cardArtButton\s*\{[\s\S]{0,240}aspect-ratio:\s*16\s*\/\s*9/, 'Lobby cards must use exact 16 / 9 aspect ratio matching 1440x810 artwork');
  assert.match(gameCard, /aspect-ratio:\s*16\s*\/\s*9/, 'GameCard must use exact 16 / 9 aspect ratio matching 1440x810 artwork');

  // 2. Game Wizard trigger right next to Recommended + deterministic 4-step scoring across Cash/MTT/Spins/Mental
  const sortBar = read('src/components/training/lobby/TrainingSortBar.jsx');
  const trainingPage = read('pages/hub/training.js');
  assert.match(sortBar, /data-training-game-wizard-trigger="true"/, 'TrainingSortBar must render the Game Wizard button beside Recommended');
  assert.match(sortBar, /Game Wizard/, 'Game Wizard button label must be present');
  assert.match(trainingPage, /<TrainingGameWizardModal/, 'pages/hub/training.js must mount TrainingGameWizardModal');
  const wizardModalSrc = read('src/components/training/lobby/TrainingGameWizardModal.jsx');
  assert.match(wizardModalSrc, /<TrainingLobbyDialog[\s\S]{0,120}open=\{isOpen\}/, 'TrainingGameWizardModal must pass open={isOpen} to TrainingLobbyDialog so showModal() triggers cleanly');

  const { rankGamesWithWizard } = await import('../src/lib/training/trainingGameWizard.mjs');
  const { TRAINING_LIBRARY } = await import('../src/data/TRAINING_LIBRARY.js');
  const mttShoveMatches = rankGamesWithWizard(TRAINING_LIBRARY, { format: 'mtt', goal: 'short_stack_icm', stack: 'short', level: 'foundation' }, { limit: 4 });
  assert.equal(mttShoveMatches.length, 4, 'Game Wizard must return top 4 matches');
  assert.equal(mttShoveMatches[0].game.id, 'mtt-001', 'Short-stack MTT Push/Fold wizard path must recommend Push/Fold Mastery (#1)');
  assert.ok(mttShoveMatches[0].matchPct >= mttShoveMatches[1].matchPct, 'Game Wizard matchPct must be monotonically non-increasing across ranked matches');
  const cashMatches = rankGamesWithWizard(TRAINING_LIBRARY, { format: 'cash', goal: 'preflop', stack: 'deep', level: 'foundation' }, { limit: 4 });
  assert.equal(cashMatches[0].meta.category, 'CASH', 'Cash Games wizard path must prioritize CASH games');
  const spinsMatches = rankGamesWithWizard(TRAINING_LIBRARY, { format: 'spins', goal: 'cbet_postflop', stack: 'short', level: 'intermediate' }, { limit: 4 });
  assert.equal(spinsMatches[0].meta.category, 'SPINS', 'Spins wizard path must prioritize SPINS games even for postflop goals');
  const mentalMatches = rankGamesWithWizard(TRAINING_LIBRARY, { format: 'mental', goal: 'mental_tilt', stack: 'any', level: 'intermediate' }, { limit: 4 });
  assert.equal(mentalMatches[0].meta.category, 'PSYCHOLOGY', 'Mental Game wizard path must prioritize PSYCHOLOGY games');

  // 3. Curated EV-impact ordering (never raw catalog creation order) + multi-game Recommended shelf
  const filterSrc = read('src/lib/training/trainingLobbyFilter.mjs');
  const resultsSrc = read('src/components/training/lobby/TrainingLobbyResults.jsx');
  assert.match(filterSrc, /CURATED_VALUE_ORDER/, 'trainingLobbyFilter.mjs must define curated EV-impact value ordering');
  assert.match(filterSrc, /getCuratedGameValueRank/, 'trainingLobbyFilter.mjs must sort recommended games by curated value rank');
  assert.match(resultsSrc, /TARGET_RECOMMENDED_COUNT\s*=\s*6/, 'Recommended shelf must top up to a full curated lineup instead of showing a single lonely card');

  // 4. Club Arena saved default table + Poker Arena avatar sync (NEVER social profile pic)
  const themeSrc = read('src/lib/clubArenaTheme.js');
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(themeSrc, /export async function fetchClubArenaThemeFromSupabase/, 'clubArenaTheme.js must hydrate saved Club Arena table from user_theme_settings');
  assert.match(themeSrc, /from\('user_theme_settings'\)/, 'clubArenaTheme.js must query user_theme_settings');
  assert.match(themeSrc, /export async function fetchClubArenaAvatarFromSupabase/, 'clubArenaTheme.js must hydrate Poker Arena avatar from profiles.arena_avatar_url');
  assert.match(themeSrc, /select\('arena_avatar_url'\)/, 'clubArenaTheme.js must query profiles.arena_avatar_url');
  assert.match(udt, /fetchClubArenaThemeFromSupabase\(/, 'UniversalDynamicTable must hydrate saved Club Arena default table');
  assert.match(udt, /fetchClubArenaAvatarFromSupabase\(/, 'UniversalDynamicTable must hydrate Poker Arena avatar');
  assert.doesNotMatch(udt, /if\s*\(data\?\.avatar\)\s*setUserAvatarUrl/, 'UniversalDynamicTable must NEVER load social profile photo (data.avatar) as Poker Arena avatar');

  // 5. Title Case + spelled-out top question prompt contract (including multi-card combos & decimal sizes)
  const { formatTrainingQuestionPrompt } = await import('../src/lib/training/formatQuestionPrompt.mjs');
  assert.equal(
    formatTrainingQuestionPrompt('Action folds to you in MP at 5 BB effective. You hold 33. Push or Fold?'),
    'Action Folds To You In Middle Position With 5 BB Effective. You Have 33. Push Or Fold?',
    'formatTrainingQuestionPrompt must produce exact Title Case, spelled-out positions, With X BB Effective, and You Have',
  );
  assert.equal(
    formatTrainingQuestionPrompt('BTN opens 2.5x in UTG at 25 BB. You hold AsKd.'),
    'Button Opens 2.5X In Under The Gun With 25 BB. You Have AsKd.',
    'formatTrainingQuestionPrompt must preserve joined card combos (AsKd), decimal sizes (2.5X), and optional effective phrasing',
  );
  assert.match(udt, /formatTrainingQuestionPrompt\(/, 'UniversalDynamicTable must apply formatTrainingQuestionPrompt to question prompts');
  const dailyChallenge = read('pages/hub/training/daily-challenge.js');
  assert.match(dailyChallenge, /formatTrainingQuestionPrompt\(/, 'daily-challenge.js must apply formatTrainingQuestionPrompt to scenario prompts');

  // 6. No redundant secondary topBar header, both SB & BB (and HU BTN/SB) preflop blind chips visible, no bet-sizing slider or preset row at all
  assert.doesNotMatch(udt, /style=\{styles\.topBar\}/, 'UniversalDynamicTable must not render redundant secondary topBar header beneath Global Header');
  assert.match(udt, /isPreflopBlindSeat\s*=\s*isPreflopStreet\s*&&\s*\(seat\.name === 'SB' \|\| seat\.name === 'BB' \|\| seat\.name === 'BTN\/SB'\)/, 'Preflop tables must always show BOTH Small Blind and Big Blind chips');
  assert.doesNotMatch(udt, /type=["']range["']|data-club-arena-raise-slider|data-club-arena-preset=/, 'Bet-sizing preset bar and slider are removed from every training game (owner instruction 2026-11-29)');

  // 7. Centered #SMARTERDESIGN Result Popup Modal over full-size table with Result | Range | Strategy tabs and ZERO Settings tab
  assert.match(udt, /function TrainingResultPopupModal\(/, 'UniversalDynamicTable must render post-answer results inside TrainingResultPopupModal');
  assert.match(udt, /data-training-result-popup="true"/, 'Result popup modal must expose data-training-result-popup="true"');
  assert.match(udt, /data-result-peek-table="true"/, 'Result popup modal must expose Peek Table button');
  assert.doesNotMatch(udt, /\{\s*id:\s*'settings',\s*label:\s*'Settings'/, 'Settings tab must NEVER appear in post-answer result tabs');
});
