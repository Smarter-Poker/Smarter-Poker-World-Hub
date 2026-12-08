/**
 * WORLD HUB PHASE 10: VERCEL HUB EDGE CACHE, SLIM LINGO SSR, EXAM NOINDEX,
 * LITERAL EMBED SPOT LABELS & HTTP LINK MARKDOWN DISCOVERY FORTRESS
 * =========================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 10: vercel.json overrides blanket /hub no-cache for /hub/video-library and /hub/poker-near-me/lobby', () => {
  const cfg = JSON.parse(readRepoFile('vercel.json'));
  const headers = cfg.headers || [];
  const blanketIdx = headers.findIndex((h) => h.source === '/hub');
  const vidIdx = headers.findIndex((h) => h.source === '/hub/video-library');
  const lobbyIdx = headers.findIndex((h) => h.source === '/hub/poker-near-me/lobby');
  assert.ok(blanketIdx >= 0, 'Expected /hub blanket header entry');
  assert.ok(vidIdx > blanketIdx, '/hub/video-library edge cache override must appear after /hub no-cache');
  assert.ok(lobbyIdx > blanketIdx, '/hub/poker-near-me/lobby edge cache override must appear after /hub no-cache');
  assert.ok(
    headers[vidIdx].headers.some((h) => h.key === 'Cache-Control' && h.value.includes('public')),
    '/hub/video-library must emit public Cache-Control'
  );
  assert.ok(
    headers[lobbyIdx].headers.some((h) => h.key === 'Cache-Control' && h.value.includes('public')),
    '/hub/poker-near-me/lobby must emit public Cache-Control'
  );
});

test('Phase 10: Lingo Hub mount-gates speech buttons for slim SSR HTML and emits Link markdown alternate header', () => {
  const src = readRepoFile('pages/hub/poker-academy/lingo.js');
  assert.ok(src.includes('data-speech-audio="enabled"'));
  assert.ok(src.includes('setMounted(true)'));
  assert.ok(src.includes('/hub/poker-academy/lingo.md>; rel="alternate"; type="text/markdown"'));
});

test('Phase 10: Academy Exam is noindex, Embed uses single-node Spot label, and Course/Felt Lab emit Link markdown headers', () => {
  const examSrc = readRepoFile('pages/hub/training/academy/exam/[examId].js');
  assert.ok(examSrc.includes('noindex'), 'Auth-gated exam runner must set noindex');

  const embedSrc = readRepoFile('pages/embed/poker-academy-spot.js');
  assert.ok(embedSrc.includes('{`Spot ${pIdx + 1} · ${prob.phaseLabel}`}'));

  const courseSrc = readRepoFile('pages/hub/training/academy/[phaseId]/[courseId].js');
  assert.ok(courseSrc.includes('.md>; rel="alternate"; type="text/markdown"'));

  const feltSrc = readRepoFile('pages/hub/training/academy/felt-lab.js');
  assert.ok(feltSrc.includes('/hub/training/academy/felt-lab.md>; rel="alternate"; type="text/markdown"'));
});
