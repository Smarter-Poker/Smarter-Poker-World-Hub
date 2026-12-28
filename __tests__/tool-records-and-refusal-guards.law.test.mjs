// TOOL-RECORDS-AND-REFUSAL-GUARDS-1 (2026-12-28)
//
// Hardening laws for the 2026-12-28 production refusal sweep:
//   1. /api/training/tool-records: saveLastVisitedForReader() fired an unpaced,
//      uncoalesced POST on every Poker Academy page turn (117 refusals in 2 h
//      for a real learner), and hydrateAcademyStudyNotes() amplified it with a
//      second POST when reader-position was still in flight or refused.
//   2. /api/training/academy/telemetry: SEND_INTERVAL_MS (2500 ms -> 25/min)
//      crossed the 80% near-miss threshold (24/30) on its own, and
//      videoProgress.js bypassed the queue with direct POSTs.
//   3. Similar unpaced last-write-wins /api/training/tool-records callers
//      (gto-news.js, glossary.js) must coalesce under TOOL_RECORDS_SAVE.
//   4. /api/auth/ensure-profile: AvatarContext.jsx cached its 10-min TTL only
//      in per-tab sessionStorage and wiped it on redundant same-user SIGNED_IN
//      focus-recovery events (73 near-misses + 12 refusals in 7 days).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PACE_WINDOW_MS,
  TOOL_RECORDS_SAVE,
  resetPaceForTests,
} from '../src/lib/requestPace/pacedRouteBudget.mjs';
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';
import {
  READER_POSITION_MIN_INTERVAL_MS,
  clearUserScopedStudyNotesOnSignOut,
  flushPendingReaderPosition,
  hasPendingReaderPosition,
  hydrateAcademyStudyNotes,
  resetReaderPositionCoalescer,
  saveLastVisitedForReader,
} from '../src/lib/academy/studyNotesSync.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Law 1a: reader-position save cadence stays strictly under TOOL_RECORDS_SAVE cap and 80% near-miss threshold', () => {
  assert.ok(
    READER_POSITION_MIN_INTERVAL_MS >= TOOL_RECORDS_SAVE.minGapMs,
    `READER_POSITION_MIN_INTERVAL_MS (${READER_POSITION_MIN_INTERVAL_MS}) must be >= TOOL_RECORDS_SAVE.minGapMs (${TOOL_RECORDS_SAVE.minGapMs})`
  );
  const ceiling = mostCallsInWindow(READER_POSITION_MIN_INTERVAL_MS, PACE_WINDOW_MS);
  const nearMissThreshold = Math.floor(TOOL_RECORDS_SAVE.limit.max * 0.8);
  assert.ok(
    ceiling < nearMissThreshold,
    `reader-position ceiling (${ceiling}/min) must stay below 80% near-miss threshold (${nearMissThreshold}/${TOOL_RECORDS_SAVE.limit.max})`
  );
});

test('Law 1b: 60 rapid Academy page flips coalesce well under 30 POSTs/min and flush final page on pagehide', async (t) => {
  const prevWindow = globalThis.window;
  const store = new Map();
  const listeners = {};
  const posts = [];
  t.after(() => {
    resetReaderPositionCoalescer();
    resetPaceForTests();
    globalThis.window = prevWindow;
  });

  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    addEventListener: (type, fn) => { listeners[type] = fn; },
  };

  const transport = async (url, options) => {
    posts.push({ url, body: JSON.parse(options.body), keepalive: options.keepalive });
    return { ok: true, status: 200 };
  };

  for (let page = 1; page <= 60; page++) {
    saveLastVisitedForReader(
      { phaseId: 'phase-2', courseId: 'course-2-1', lessonId: 'lesson-2-1-1', tab: 'lesson', readerPage: page },
      'learner-1',
      transport
    );
  }

  // Zero immediate burst on rapid synchronous flips; coalesced for delayed or pagehide flush.
  assert.equal(posts.length, 0);
  assert.equal(hasPendingReaderPosition('learner-1'), true);

  // Hydration while reader-position owns the pending lesson visit must NOT emit a duplicate study_notes_snapshot POST.
  const hydrateCalls = [];
  await hydrateAcademyStudyNotes({
    userId: 'learner-1',
    getAccessTokenFn: () => 'tok',
    authedFetchFn: async (url, opts) => {
      hydrateCalls.push({ url, method: opts?.method || 'GET' });
      return {
        ok: true,
        json: async () => ({
          records: [
            {
              record_key: 'study_notes_snapshot',
              payload: { bookmarks: [], notes: [], lastVisited: { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1', tab: 'lesson', readerPage: 1, visitedAt: 10 } },
            },
          ],
        }),
      };
    },
  });
  assert.deepEqual(
    hydrateCalls.filter((c) => c.method === 'POST'),
    [],
    'hydrateAcademyStudyNotes must not double-POST study_notes_snapshot while reader-position owns the pending visit'
  );

  // Tab hide / pagehide flushes the latest page (page 60) once with keepalive.
  assert.equal(typeof listeners.pagehide, 'function');
  listeners.pagehide();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, '/api/training/tool-records');
  assert.equal(posts[0].keepalive, true);
  assert.equal(posts[0].body.record_key, 'reader-position');
  assert.equal(posts[0].body.payload.lastVisited.readerPage, 60);
});

test('Law 1c: signing out or switching accounts disposes pending reader-position saves', async (t) => {
  const prevWindow = globalThis.window;
  const store = new Map();
  const posts = [];
  t.after(() => {
    resetReaderPositionCoalescer();
    globalThis.window = prevWindow;
  });

  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    addEventListener: () => {},
  };

  saveLastVisitedForReader(
    { phaseId: 'phase-1', courseId: 'course-1-1', lessonId: 'lesson-1-1-1', tab: 'lesson', readerPage: 4 },
    'user-a',
    async (url, opts) => { posts.push(JSON.parse(opts.body)); return { ok: true, status: 200 }; }
  );
  assert.equal(hasPendingReaderPosition('user-a'), true);

  clearUserScopedStudyNotesOnSignOut();
  assert.equal(hasPendingReaderPosition('user-a'), false);
  await flushPendingReaderPosition({ keepalive: true });
  assert.equal(posts.length, 0, 'signed-out user pending reader-position must never transmit');
});

test('Law 2: Academy telemetry queue stays under 80% near-miss threshold and videoProgress routes through it', () => {
  const telemetrySrc = read('src/lib/academy/academyTelemetry.js');
  const videoSrc = read('src/lib/academy/videoProgress.js');

  const match = telemetrySrc.match(/const\s+SEND_INTERVAL_MS\s*=\s*(\d+)/);
  assert.ok(match, 'SEND_INTERVAL_MS must be defined in academyTelemetry.js');
  const intervalMs = Number(match[1]);
  const ceiling = mostCallsInWindow(intervalMs, 60_000);
  assert.ok(
    ceiling < 24,
    `academyTelemetry SEND_INTERVAL_MS (${intervalMs} ms -> ${ceiling}/min) must stay below the 80% near-miss threshold (24/30)`
  );
  assert.match(telemetrySrc, /'video_watched'/, 'academyTelemetry.js must allow video_watched events');
  assert.match(videoSrc, /recordAcademyFunnelEvent/, 'videoProgress.js must route video_watched through recordAcademyFunnelEvent');
  assert.doesNotMatch(
    videoSrc,
    /fetch\s*\(\s*['"]\/api\/training\/academy\/telemetry['"]/,
    'videoProgress.js must never bypass the paced academyTelemetry queue with a direct fetch'
  );
});

test('Law 3: gto-news and glossary coalesce /api/training/tool-records saves under TOOL_RECORDS_SAVE', () => {
  for (const rel of ['pages/hub/training/gto-news.js', 'pages/hub/training/glossary.js']) {
    const src = read(rel);
    assert.match(src, /createSnapshotSaveCoalescer/, `${rel} must coalesce snapshot saves`);
    assert.match(src, /notePacedSend\s*\(\s*TOOL_RECORDS_SAVE\s*\)/, `${rel} must record sends against TOOL_RECORDS_SAVE`);
    assert.match(src, /pagehide/, `${rel} must flush unsent snapshots on pagehide`);
  }
});

test('Law 4: AvatarContext shares ensure-profile 10-min TTL across tabs via localStorage and ignores redundant same-user SIGNED_IN', () => {
  const src = read('src/contexts/AvatarContext.jsx');
  assert.match(
    src,
    /localStorage\.setItem\(ensureKey/,
    'AvatarContext must stamp localStorage so multi-tab sessions share the ensure-profile 10-min TTL'
  );
  assert.match(
    src,
    /if\s*\(\s*prevUserId\s*!==\s*session\.user\.id\s*\)/,
    'AvatarContext must only clear the ensure-profile TTL on SIGNED_IN when the account actually changed'
  );
});
