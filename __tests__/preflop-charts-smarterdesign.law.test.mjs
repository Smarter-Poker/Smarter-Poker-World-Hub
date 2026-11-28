/**
 * PREFLOP CHARTS IN #SMARTERDESIGN (Dan, 2026-11-27).
 *
 * "PREFLOP CHARTS NEEDS THE SAME #SMARTERDESIGN UPGRADE TO EVERY SINGLE PAGE,
 * SUBPAGE, BUTTON AND EVERYTHING ELSE, EXACTLY LIKE WE'VE DONE FOR EVERY OTHER
 * WORLD HUB PAGE."
 *
 * Pins the parts of that upgrade a later change could quietly undo:
 *   - one stylesheet (memory-games.css folded in) loads after styles/smarterdesign.css
 *     and needs no doubled body class;
 *   - every Preflop Charts surface, subpage and game screen is free of gold,
 *     amber, yellow, violet, purple, pink and magenta TYPE (docs/SMARTERDESIGN.md,
 *     Color). The six Range Lab action colours are data fills and are allowed;
 *   - the game screens render the shared PreflopGameKit, not five private
 *     copies of the intro and result card;
 *   - subpages put Back To Preflop Charts above the image header and the nav
 *     under it, and no loose readout floats outside the header;
 *   - no emoji in any of these sources.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const APP = read('pages/_app.js');
const LAYER = read('src/styles/worlds/preflop-smarterdesign.css');
const MEMORY_CSS = read('src/styles/worlds/preflop-smarterdesign.css');
const PAGE = read('pages/hub/memory-games.js');
const SHELL = read('src/components/memory-games/PreflopSubpageShell.jsx');
const KIT = read('src/components/memory-games/PreflopGameKit.jsx');

const GAME_FILES = [
  'src/games/SpeedDrillGame.js',
  'src/games/PressureCookerGame.js',
  'src/games/PatternRecognitionGame.js',
  'src/games/TournamentModeGame.jsx',
  'src/games/MixedStrategyGame.js',
];

const SURFACE_FILES = [
  'pages/hub/memory-games.js',
  'pages/hub/memory-games/stats.js',
  'pages/hub/memory-games/leaderboard.js',
  'pages/hub/memory-games/achievements.js',
  'pages/hub/memory-games/tutorial.js',
  'src/components/memory-games/PreflopSubpageShell.jsx',
  'src/components/memory-games/PreflopGameKit.jsx',
  'src/components/memory-games/EnhancedReviewPanel.jsx',
  'src/components/memory-games/JarvisExplanationDialog.jsx',
  'src/components/memory-games/JarvisExplanationDialog.module.css',
  'src/components/training/AnimatedAccuracyBar.jsx',
  'src/components/training/PositionWeaknessHeatmap.jsx',
  'src/components/training/PowerUpBar.jsx',
  'src/utils/powerUps.js',
  'src/styles/worlds/preflop-smarterdesign.css',
  'src/styles/worlds/preflop-smarterdesign.css',
  ...GAME_FILES,
  'src/games/SpotTrainerGame.jsx',
];

// Gold / amber / yellow / violet / purple / pink / magenta families that were
// on these surfaces before the upgrade.
const BANNED_TYPE_HUES =
  /#(?:ffd700|f4c44e|f2b84b|fbbf24|eab308|facc15|ffa500|ffaa00|f59e0b|dec982|c0a45a|a58a44|b897ff|c8a8ff|d5c8ff|9b6cff|a78bfa|8b5cf6|9333ea|d946ef|ec4899|db2777|ff0066|d8b4fe|c4b5fd|fde68a)\b/i;

// The Range Lab's six action colours are data (fills and borders), and so is
// the review panel's raise-big / 3-bet swatch. They are the only purple left.
const DATA_ONLY = /raise_big|'3bet'|ALL IN|all_in|allin|RAISE BIG/;

// Pictographic emoji and emoji presentation (the source rule bans them).
// Plain Unicode symbols stay legal: card suits, check and cross marks, stars
// and arrows are text glyphs (CLAUDE.md: "Use plain text or Unicode symbols").
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{FE0F}]|\\uD83[CDE]|\\uFE0F/u;

test('Preflop Charts has one stylesheet, loaded after the shared #SMARTERDESIGN styles', () => {
  // memory-games.css was folded in on 2026-11-28; a second Preflop file would
  // bring back the override war the doubled body class used to fight.
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/styles/worlds/memory-games.css')), 'memory-games.css stays retired');
  assert.doesNotMatch(APP, /memory-games\.css/);
  const sd = APP.indexOf("import '../styles/smarterdesign.css';");
  const layer = APP.indexOf("import '../src/styles/worlds/preflop-smarterdesign.css';");
  assert.ok(sd > 0 && layer > sd, 'the Preflop stylesheet comes after styles/smarterdesign.css');
  assert.doesNotMatch(LAYER, /world-preflop-charts\.world-preflop-charts/, 'no doubled body class');
  assert.ok(LAYER.indexOf('═══ 1. STRUCTURE') < LAYER.indexOf('═══ 2. #SMARTERDESIGN DRESS'), 'structure, then dress');
  assert.ok(LAYER.indexOf('═══ 2. #SMARTERDESIGN DRESS') < LAYER.indexOf('═══ 3. ACCESSIBILITY'), 'dress, then accessibility');
  for (const asset of ['chrome-readout.webp', 'chrome-row.webp', 'chrome-stat.webp', 'chrome-active-v2.webp']) {
    assert.match(LAYER, new RegExp(asset.replace('.', '\\.')), `${asset} rims the surfaces`);
    assert.ok(fs.existsSync(path.join(ROOT, 'public/images/smarterdesign', asset)), `${asset} exists`);
  }
});

test('no gold, amber, yellow, violet, purple, pink or magenta type on any Preflop Charts surface', () => {
  for (const file of SURFACE_FILES) {
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      if (!BANNED_TYPE_HUES.test(line)) return;
      assert.match(line, DATA_ONLY, `${file}:${index + 1} uses a banned hue outside the action-colour data: ${line.trim()}`);
    });
  }
  assert.doesNotMatch(MEMORY_CSS, /--pc-gold:\s*#f|--ps-gold:\s*#f/i, 'the old gold tokens are retired');
  assert.doesNotMatch(MEMORY_CSS, /orbitron/i, 'the old Orbitron console face is gone');
});

test('the menu wears #SMARTERDESIGN and states honest local practice copy', () => {
  assert.match(PAGE, /className="memory-games-page preflop-command-deck smarterdesign"/);
  assert.match(PAGE, /const SD_ICE = '#86daff';/);
  assert.doesNotMatch(PAGE, /Top Scores Win Prizes/);
  assert.match(PAGE, /These Rankings Carry No Prizes, Rewards Or Account Rank/);
  assert.doesNotMatch(PAGE, /className="preflop-launch-difficulty"\s+style=/, 'the difficulty chip has no inline per-mode colour');
});

test('a mastered level says Mastered once, and the letter grade leads its chip', () => {
  // The state chip already reads Mastered; the bar label states the gate instead.
  assert.doesNotMatch(PAGE, /<ShieldCheck size=\{12\} aria-hidden \/> Mastered/);
  assert.match(PAGE, /<ShieldCheck size=\{12\} aria-hidden \/> 85% Gate Cleared/);
  assert.match(PAGE, /className="preflop-grade-letter"/);
  assert.match(PAGE, /'--grade-tone': gradeTone\(memoryDashboard\.current_grade\)/);
  assert.match(LAYER, /\.preflop-grade-chip \.preflop-grade-letter \{[^}]*font-size: 24px/);
});

test('every game screen renders the shared PreflopGameKit', () => {
  for (const name of ['GameFrame', 'GameTopBar', 'GameIntro', 'GameResult', 'GameActions', 'GameShare', 'GameCoachTip', 'GameSuggestedNext', 'GameNextButton']) {
    assert.match(KIT, new RegExp(`export function ${name}\\b`), `${name} is exported`);
  }
  for (const file of GAME_FILES) {
    const src = read(file);
    assert.match(src, /from '\.\.\/components\/memory-games\/PreflopGameKit'/, `${file} imports the kit`);
    assert.match(src, /<GameFrame\b/, `${file} renders inside GameFrame`);
    assert.doesNotMatch(src, /borderRadius:\s*50\b/, `${file} has no pill buttons`);
    assert.doesNotMatch(src, /START \[SPACE\]/, `${file} uses the kit's Start control`);
  }
  assert.match(KIT, /className=\{`preflop-sd-game smarterdesign/);
  assert.match(LAYER, /\.preflop-sd-game \.preflop-sd-primary/);
});

test('subpages: Back above the image header, nav under it, the readout inside it', () => {
  assert.match(SHELL, /back=\{\{ href: '\/hub\/preflop-charts', label: 'Back To Preflop Charts' \}\}/);
  assert.ok(SHELL.indexOf('<BankrollImageHeader') < SHELL.indexOf('<PreflopSubpageNav current='), 'the nav follows the header');
  assert.match(SHELL, /className="preflop-subpage-metric"/);
  assert.doesNotMatch(SHELL, /\{metric && <strong>\{metric\}<\/strong>\}/, 'no loose readout under the header');
  assert.match(SHELL, /className="preflop-subpage smarterdesign"/);
});

test('no emoji in any Preflop Charts source', () => {
  for (const file of SURFACE_FILES) {
    assert.doesNotMatch(read(file), EMOJI, `${file} carries an emoji`);
  }
});

test('Local VS shows the authentic Club Arena 4-color deck, and the range-key dialog wears the steel rim', () => {
  const vs = read('src/games/TournamentModeGame.jsx');
  assert.match(vs, /import \{ resolveArenaCardUrl \} from '\.\.\/lib\/clubArenaTheme'/);
  assert.match(vs, /resolveArenaCardUrl\(CARD_SUIT\[suit\]/);
  assert.doesNotMatch(vs, /linear-gradient\(135deg, #fff, #f0f0f0\)/, 'no CSS-drawn white card tiles');
  const dialogCss = read('src/components/memory-games/JarvisExplanationDialog.module.css');
  assert.match(dialogCss, /chrome-readout\.webp/);
  assert.match(dialogCss, /chrome-active-v2\.webp/);
  assert.doesNotMatch(dialogCss, /Orbitron/);
});

test('signed-in pass: no leftover gold or violet tokens, chrome SEO block, FAQ in the SmarterDesign faces', () => {
  // The hue scan of the signed-in views (2026-11-27) found these on My Stats,
  // Awards, Daily and the level list; each was replaced with ice, cobalt,
  // orange or the steel control. None may come back.
  assert.doesNotMatch(
    MEMORY_CSS,
    /#(?:f1e4b5|dfb85a|d48a6b|d29658|a97b19|c6b987|b89d57|c9ab5a|f0d98d|f0da99|c4a6ff|ffdc72|d69d21|78500b)\b/i,
    'memory-games.css carries a retired gold or violet token',
  );
  const reference = read('src/components/seo/PreflopReference.js');
  assert.doesNotMatch(reference, /orbitron/i, 'the charts-in-words headings use the condensed SmarterDesign face');
  assert.match(reference, /chrome-row\.webp/, 'each reference block sits in the chrome row rim');
  // The shared FaqSection sets no font family, so on this page it fell back to
  // the browser serif. The fix is scoped to Preflop Charts in the layer.
  assert.match(LAYER, /body\.world-preflop-charts \.faq-section/);
  assert.match(LAYER, /\.preflop-session-time\s*\{[^}]*text-transform:\s*none/);
  const stats = read('pages/hub/memory-games/stats.js');
  assert.doesNotMatch(stats, /LEGACY LOCAL ARCHIVE|LAST 12 LOCAL ARCHIVE RUNS|Recent trend/, 'My Stats copy is Title Case');
  assert.match(stats, /className="preflop-session-time"/);
});

test('visual and UX overhaul: bespoke mode art, centered Jarvis emblem, no rotated daily diamond, balanced featured grid', () => {
  const modeArt = [
    'range.webp',
    'speed.webp',
    'pressure.webp',
    'pattern.webp',
    'mixed.webp',
    'spot.webp',
    'local-vs.webp',
    'daily-emblem.webp',
    'jarvis-emblem.webp',
  ];
  for (const file of modeArt) {
    assert.ok(
      fs.existsSync(path.join(ROOT, 'public/images/smarterdesign/preflop-modes', file)),
      `bespoke artwork ${file} exists on disk`,
    );
    assert.match(
      PAGE,
      new RegExp(`/images/smarterdesign/preflop-modes/${file.replace('.', '\\.')}`),
      `pages/hub/memory-games.js references ${file}`,
    );
  }
  assert.doesNotMatch(PAGE, /<m\.Icon\s+size=\{23\}/, 'mode cards use bespoke artwork instead of wireframe icons');
  assert.doesNotMatch(PAGE, /<launchCard\.Icon\b/, 'no generic launch card wireframe icon');
  assert.doesNotMatch(PAGE, /className="preflop-launch-card"/, 'clicking any of the 7 mode cards launches directly with no secondary preview card');
  assert.match(PAGE, /onClick=\{\(\) => openTrainingMode\(m\.key\)\}/, 'each mode image card invokes direct launch handler');
  assert.match(LAYER, /\.preflop-mode-card\.is-featured\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/, 'featured Range card spans full width to avoid an orphan card');
  assert.match(LAYER, /\.preflop-jarvis-medallion img\s*\{[^}]*object-fit:\s*cover/, 'Jarvis emblem fills its circular chrome frame cleanly');
  assert.doesNotMatch(LAYER, /translate\(-16%,\s*-18%\)/, 'broken Jarvis offset transform stays retired');
  assert.doesNotMatch(LAYER, /\.preflop-daily-card-mark\s*\{[^}]*rotate\(45deg\)/, 'rotated wireframe daily diamond stays retired');
});

