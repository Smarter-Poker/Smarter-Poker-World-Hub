// LAW: Training Games and Training components adhere to the #SMARTERDESIGN
// palette (no gold, yellow, amber, orange, purple, or pink literals) and
// square metallic geometry (no large/pill inline borderRadius >= 12px or 999).
//
// Files concurrently owned by the Phase 8 lobby/table overhaul are scoped out
// until that lane lands so this guard enforces the swept 318+ files cleanly
// without cross-lane churn.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const SCAN_DIRS = ['pages/hub/training', 'src/components/training'];

const PHASE8_DEFERRED_FILES = new Set([
  'pages/hub/training.js',
  'pages/hub/training/daily-challenge.js',
  'src/components/training/AchievementToast.jsx',
  'src/components/training/CardSelectorModal.jsx',
  'src/components/training/GTOQuestionCard.jsx',
  'src/components/training/GameCard.jsx',
  'src/components/training/GhostReplayEngine.jsx',
  'src/components/training/LeakFixerIntercept.jsx',
  'src/components/training/LevelCompleteModal.jsx',
  'src/components/training/SessionSetupModal.jsx',
  'src/components/training/SessionShareCard.jsx',
  'src/components/training/TrainerConfigModal.jsx',
  'src/components/training/TrainingQuestionReport.jsx',
  'src/components/training/TrainingSettingsMenu.jsx',
  'src/components/training/TrainingSignInPrompt.jsx',
  'src/components/training/games/PsychologyTiltControlUI.jsx',
  'src/components/training/games/UniversalDynamicTable.jsx',
]);

const FORBIDDEN_COLOR_RE =
  /#(?:ffd700|ffbe0b|f59e0b|fbbf24|eab308|facc15|fde047|d97706|b45309|fb923c|f97316|a855f7|9333ea|8b5cf6|7c3aed|c084fc|d8b4fe|ec4899|f472b6|db2777|e879f9|d946ef|ff00ff|ff69b4|ffa500|ffcc00|1c1c2e|2f2f44|131321|44446a|2a2a40|9c69d2|4a2476)\b|rgba\(\s*(?:255,\s*(?:215|204|190|165|158)|245,\s*158|251,\s*191|234,\s*179|168,\s*85|147,\s*51|139,\s*92|236,\s*72|244,\s*114|249,\s*115)/gi;

const LARGE_RADIUS_RE =
  /borderRadius:\s*(?:['"]?(?:1[2-9]|2\d|3\d|999)(?:px)?['"]?|['"](?:1[2-9]|2\d|3\d)px\s+(?:1[2-9]|2\d|3\d)px)/g;

const ACADEMY_CSS_DIRS = ['pages/hub/training/academy', 'src/components/training/academy'];
const ACADEMY_CSS_LARGE_RADIUS_RE = /border-radius:\s*(?:1[0-9]|[2-9]\d|\d{3,})px/gi;

function collectAcademyCssAndSourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      out.push(...collectAcademyCssAndSourceFiles(rel));
    } else if (/\.(js|jsx|ts|tsx|css)$/.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

function collectTrainingFiles(dir) {
  const out = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (rel === 'src/components/training/lobby') continue;
      out.push(...collectTrainingFiles(rel));
    } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      if (!PHASE8_DEFERRED_FILES.has(rel)) out.push(rel);
    }
  }
  return out;
}

test('Training pages and components contain zero forbidden gold/yellow/amber/orange/purple/pink literals', () => {
  const offenders = [];
  for (const dir of SCAN_DIRS) {
    for (const rel of collectTrainingFiles(dir)) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      const matches = text.match(FORBIDDEN_COLOR_RE);
      if (matches && matches.length > 0) {
        offenders.push(`${rel}: ${[...new Set(matches.map((m) => m.toLowerCase()))].join(', ')}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `Forbidden palette literals found:\n${offenders.join('\n')}`);
});

test('Training pages and components contain zero large or pill inline borderRadius styles', () => {
  const offenders = [];
  for (const dir of SCAN_DIRS) {
    for (const rel of collectTrainingFiles(dir)) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      const matches = text.match(LARGE_RADIUS_RE);
      if (matches && matches.length > 0) {
        offenders.push(`${rel}: ${matches.join(', ')}`);
      }
    }
  }
  const levelSelector = readFileSync(join(ROOT, 'src/components/training/LevelSelector.tsx'), 'utf8');
  assert.doesNotMatch(levelSelector, /borderRadius:\s*7\b/, 'LevelSelector cards/buttons must stay square (borderRadius: 0)');
  assert.deepEqual(offenders, [], `Large/pill borderRadius styles found:\n${offenders.join('\n')}`);
});

test('Academy pages, components, and CSS modules contain zero CSS border-radius >= 10px or legacy purple hexes', () => {
  const radiusOffenders = [];
  const colorOffenders = [];
  for (const dir of ACADEMY_CSS_DIRS) {
    for (const rel of collectAcademyCssAndSourceFiles(dir)) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      const radMatches = text.match(ACADEMY_CSS_LARGE_RADIUS_RE);
      if (radMatches && radMatches.length > 0) {
        radiusOffenders.push(`${rel}: ${[...new Set(radMatches)].join(', ')}`);
      }
      const colMatches = text.match(FORBIDDEN_COLOR_RE);
      if (colMatches && colMatches.length > 0) {
        colorOffenders.push(`${rel}: ${[...new Set(colMatches.map((m) => m.toLowerCase()))].join(', ')}`);
      }
    }
  }
  assert.deepEqual(
    radiusOffenders,
    [],
    `Academy CSS border-radius >= 10px found:\n${radiusOffenders.join('\n')}`
  );
  assert.deepEqual(
    colorOffenders,
    [],
    `Academy forbidden palette / legacy purple hexes found:\n${colorOffenders.join('\n')}`
  );
});
