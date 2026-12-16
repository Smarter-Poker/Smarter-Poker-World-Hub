import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 44 Retention Law 1: SmarterStarterChecklistBanner guides signed-in users through 3 core routes with localStorage persistence and is dynamically loaded in _app.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/seo/SmarterStarterChecklistBanner.jsx'), 'utf8');
  assert.match(src, /sp_starter_checklist_v1/);
  assert.match(src, /href:\s*'\/daily-spot'/);
  assert.match(src, /href:\s*'\/daily-tournaments'/);
  assert.match(src, /href:\s*'\/hub\/poker-academy'/);
  assert.match(src, /data-testid="smarter-starter-checklist"/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'pages/_app.js'), 'utf8');
  assert.match(appSrc, /dynamic\(\(\) => import\('\.\.\/src\/components\/seo\/SmarterStarterChecklistBanner'\), \{ ssr: false \}\)/);
  assert.match(appSrc, /<SmarterStarterChecklistBanner\s*\/>/);
});

test('Phase 44 Viral Proof Law 2: pages/tools/poker-iq-test.js links to dynamic /api/og/poker-iq verified score card', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/tools/poker-iq-test.js'), 'utf8');
  assert.match(src, /data-testid="poker-iq-verified-card-link"/);
  assert.match(src, /\/api\/og\/poker-iq\?score=/);
});

test('Phase 44 International CRO Law 3: all 4 remaining ES/PT Academy & Trivia hubs mount SmarterScheduleAlertBar', () => {
  for (const rel of [
    'pages/es/poker-academy.js',
    'pages/pt/poker-academy.js',
    'pages/es/poker-trivia.js',
    'pages/pt/poker-trivia.js',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /<SmarterScheduleAlertBar\b/, `${rel} must mount SmarterScheduleAlertBar`);
  }
});
