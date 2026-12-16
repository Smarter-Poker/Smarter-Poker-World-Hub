import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('Law 22.1: Academy [phaseId]/[courseId].js loads AcademySpotReport dynamically with ssr: false to stay under the 314 KB bundle budget', () => {
  const coursePage = fs.readFileSync(
    path.join(ROOT, 'pages/hub/training/academy/[phaseId]/[courseId].js'),
    'utf8'
  );
  assert.doesNotMatch(
    coursePage,
    /^import\s+AcademySpotReport\s+from/m,
    '[phaseId]/[courseId].js must not statically bundle AcademySpotReport'
  );
  assert.match(
    coursePage,
    /const AcademySpotReport = dynamic\(\s*\(\) => import\('\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/src\/components\/training\/academy\/AcademySpotReport'\),\s*\{ ssr: false \}\s*\);/,
    '[phaseId]/[courseId].js must load AcademySpotReport via next/dynamic with ssr: false'
  );
});

test('Law 22.2: Training Lobby exposes inline Content-Source Filter Pills, First-60-Seconds Starter Track, keyboard / + Escape shortcuts, and aria-live announcer', () => {
  const lobbySrc = fs.readFileSync(path.join(ROOT, 'pages/hub/training.js'), 'utf8');

  assert.match(lobbySrc, /data-lobby-source-filter="true"/, 'Lobby must render inline content-source filter bar');
  for (const code of ['SOLVER_VERIFIED', 'SOLVER_COMPARISON', 'MATHEMATICALLY_EXACT', 'EDUCATIONAL_CONCEPT']) {
    assert.ok(lobbySrc.includes(`'${code}'`), `Lobby source filter must include ${code}`);
  }
  assert.match(lobbySrc, /data-lobby-starter-track="true"/, 'Lobby must render dismissible First-60-Seconds Starter Track');
  assert.match(lobbySrc, /sp_training_starter_track_dismissed_v1/, 'Starter Track dismissal must persist in localStorage');
  assert.match(lobbySrc, /data-lobby-a11y-announcer="true"/, 'Lobby must include aria-live result-count announcer');
  assert.match(lobbySrc, /aria-live="polite"/, 'Lobby announcer must use aria-live="polite"');
  assert.match(lobbySrc, /e\.key === '\/'/, 'Lobby must support "/" shortcut to focus search');
  assert.match(lobbySrc, /e\.key === 'Escape'/, 'Lobby must support Escape shortcut to clear active search/source filter');
});
