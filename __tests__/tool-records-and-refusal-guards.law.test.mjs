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
  notePacedSend,
  paceDelay,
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
import { saveToolRecordPaced } from '../src/lib/training/toolRecordsClient.mjs';
import { alertOnPlayerRefusals, playerAlertText, resetAlertCooldownForTest } from '../src/lib/rateLimitRefusalAlert.mjs';
import { limiterRefusalRows } from '../src/lib/dailyDigest/render.mjs';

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

test('Law 3: gto-news, glossary, session-notes, and gto-preloader use unified toolRecordsClient', () => {
  for (const rel of ['pages/hub/training/gto-news.js', 'pages/hub/training/glossary.js', 'pages/hub/training/session-notes.js']) {
    const src = read(rel);
    assert.match(src, /createToolRecordSnapshotSaver/, `${rel} must use createToolRecordSnapshotSaver`);
    assert.match(src, /pagehide/, `${rel} must flush unsent snapshots on pagehide`);
  }
  const preloader = read('pages/hub/training/gto-preloader.js');
  assert.match(preloader, /saveToolRecordPaced/, 'gto-preloader offline sync must use saveToolRecordPaced');
});

test('Law 4: AvatarContext shares ensure-profile 10-min TTL across tabs via localStorage, BroadcastChannel lock, and ignores redundant same-user SIGNED_IN', () => {
  const src = read('src/contexts/AvatarContext.jsx');
  assert.match(
    src,
    /localStorage\.setItem\(ensureKey/,
    'AvatarContext must stamp localStorage so multi-tab sessions share the ensure-profile 10-min TTL'
  );
  assert.match(
    src,
    /BroadcastChannel\('sp_ensure_profile_sync'\)/,
    'AvatarContext must coordinate simultaneous multi-tab boots via BroadcastChannel'
  );
  assert.match(
    src,
    /if\s*\(\s*prevUserId\s*!==\s*session\.user\.id\s*\)/,
    'AvatarContext must only clear the ensure-profile TTL on SIGNED_IN when the account actually changed'
  );
});

test('Law 5: pacedRouteBudget shares lastSentAt across tabs via localStorage', (t) => {
  const prevLS = globalThis.localStorage;
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  t.after(() => {
    resetPaceForTests();
    globalThis.localStorage = prevLS;
  });
  notePacedSend(TOOL_RECORDS_SAVE, 10_000);
  // Simulate a second tab with empty in-memory map by reading via localStorage key.
  assert.equal(map.get(`sp_paced_route_last_v1:${TOOL_RECORDS_SAVE.name}`), '10000');
  assert.equal(paceDelay(TOOL_RECORDS_SAVE, 0, 11_000), 1_500);
});

test('Law 6: saveToolRecordPaced honors 429 Retry-After before retrying once', async (t) => {
  resetPaceForTests();
  t.after(() => resetPaceForTests());
  const waits = [];
  let calls = 0;
  const result = await saveToolRecordPaced(
    { tool_id: 'offline-study-sync', record_key: 'k1', payload: {} },
    {
      getTokenFn: () => 'tok',
      sleep: async (ms) => { waits.push(ms); },
      fetchFn: async () => {
        calls += 1;
        if (calls === 1) {
          return { ok: false, status: 429, headers: { get: () => '4' }, clone: () => ({ json: async () => ({}) }) };
        }
        return { ok: true, status: 200 };
      },
    }
  );
  assert.equal(result.ok, true);
  assert.equal(calls, 2);
  assert.ok(waits.some((ms) => ms >= 4000), `expected >=4000ms Retry-After wait, got ${JSON.stringify(waits)}`);
});

test('Law 7: server tool-records scopes writes per toolId and uses atomic 1-query reader-position RPC', () => {
  const src = read('pages/api/training/tool-records.js');
  assert.match(src, /scope:\s*`tool-records:\$\{writeToolScope\.toLowerCase\(\)\}`/, 'writes must be scoped per toolId');
  assert.match(src, /fn_upsert_academy_reader_position/, 'reader-position must invoke atomic 1-query RPC');
});

test('Law 8: poker notifications and trivia achievements Claim All batch writes to eliminate dataBound 429 cliffs', () => {
  assert.match(read('pages/api/poker/notifications.js'), /Array\.isArray\(notification_ids\)/);
  assert.match(read('src/lib/notificationReads.mjs'), /notification_ids:/);
  assert.match(read('pages/api/trivia/achievements.js'), /Array\.isArray\(req\.body\?\.achievementIds\)/);
  assert.match(read('pages/hub/trivia/achievements.js'), /achievementIds:\s*chunk/);
  assert.match(read('pages/hub/trivia/achievements.js'), /start\s*\+=\s*50/, 'Claim All must chunk >50 achievements cleanly');
});

test('Law 10: studyNotesSync attaches visibilitychange to document (not window), rateLimitRefusals preserves top_page on retry, AvatarContext clears remote lock on SIGNED_OUT, offline flush halts on 429, and telemetry allows 64-char video_watched slugs', () => {
  const studySrc = read('src/lib/academy/studyNotesSync.js');
  assert.match(studySrc, /document\.addEventListener\('visibilitychange'/, 'visibilitychange must be attached to document');
  assert.doesNotMatch(studySrc, /window\.addEventListener\('visibilitychange'/, 'visibilitychange does not fire on window across browsers');

  const refusalsSrc = read('src/lib/rateLimitRefusals.mjs');
  const postIdx = refusalsSrc.indexOf("fn_record_rate_limit_account_refusals");
  const deleteIdx = refusalsSrc.indexOf("accountPages.delete(account)");
  assert.ok(postIdx > 0 && deleteIdx > postIdx, 'accountPages must only be cleared after fn_record_rate_limit_account_refusals succeeds');

  const avatarSrc = read('src/contexts/AvatarContext.jsx');
  assert.match(avatarSrc, /remoteEnsureInFlight\.delete\(prevUserId\)/, 'SIGNED_OUT must clear any stale cross-tab in-flight lock');

  const offlineSrc = read('src/lib/training/offlineIndexedDbCache.js');
  assert.match(offlineSrc, /resp\.status === 429/, 'flushOfflineSyncQueue must stop flushing remaining items on 429');

  const telemetrySrc = read('pages/api/training/academy/telemetry.js');
  assert.match(telemetrySrc, /eventType === 'video_watched' \? 64 : 32/, 'video_watched slugs up to 64 chars must not be truncated to 32');
});

test('Law 11: offline lesson-complete flush is capped <=25/pass, hand-history drops pace >20 files + honor 429, and player refusal alerts suppress UTC-hour-boundary duplicates within 60 minutes', async (t) => {
  t.after(() => resetAlertCooldownForTest());
  assert.match(read('src/lib/academy/offlineCache.js'), /MAX_OFFLINE_FLUSH_PER_PASS\s*=\s*25/);
  const hhSrc = read('pages/hub/training/hand-history-upload.js');
  assert.match(hhSrc, /fileList\.length > 20/);
  assert.match(hhSrc, /response\.status === 429/);

  resetAlertCooldownForTest();
  let mails = 0;
  let clock = Date.UTC(2026, 11, 28, 5, 57, 0);
  const send = async (url) => {
    if (url.includes('check_rate_limit_strict')) return { ok: true, json: async () => true };
    if (url.includes('resend.com')) { mails += 1; return { ok: true }; }
    return { ok: false };
  };
  const env = { DAILY_DIGEST_TO: 'ops@smarter.poker', RESEND_API_KEY: 're_test' };
  const row = [{ account: '89e1281a-fc02-44a7-842b-4dbfe8ef92dd', hour_refusals: 22, top_route: '/api/training/tool-records' }];
  assert.equal(await alertOnPlayerRefusals(row, { env, fetch: send, url: 'https://x.test', key: 'k', now: () => clock }), 1);
  // 4 minutes later across the UTC hour boundary (05:57 -> 06:01): rolling cooldown suppresses duplicate.
  clock += 4 * 60 * 1000;
  assert.equal(await alertOnPlayerRefusals(row, { env, fetch: send, url: 'https://x.test', key: 'k', now: () => clock }), 0);
  assert.equal(mails, 1);
  // After 61 minutes: allowed again.
  clock += 61 * 60 * 1000;
  assert.equal(await alertOnPlayerRefusals(row, { env, fetch: send, url: 'https://x.test', key: 'k', now: () => clock }), 1);
  assert.equal(mails, 2);
});

test('Law 12: no new unapproved file introduces a raw POST /api/training/tool-records caller', () => {
  const approvedPostCallers = new Set([
    'pages/hub/training/flashcards.js',
    'pages/hub/training/focus-timer.js',
    'pages/hub/training/glossary.js',
    'pages/hub/training/gto-news.js',
    'pages/hub/training/hand-lab.js',
    'pages/hub/training/icm-simulator.js',
    'pages/hub/training/mental-journal.js',
    'pages/hub/training/multi-table.js',
    'pages/hub/training/my-playbook.js',
    'pages/hub/training/quiz-builder.js',
    'pages/hub/training/session-dashboard.js',
    'pages/hub/training/session-notes.js',
    'pages/hub/training/session-warmup.js',
    'pages/hub/training/study-group.js',
    'pages/hub/training/tournament-prep.js',
    'src/components/seo/SmarterUnlockedWelcomeBanner.jsx',
    'src/components/training/academy/labs/FeltLabPracticeTable.jsx',
    'src/components/training/games/UniversalDynamicTable.jsx',
    'src/lib/academy/studyNotesSync.js',
    'src/lib/training/practiceSession.js',
    'src/lib/training/toolRecordsClient.mjs',
  ]);
  const unexpected = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'api') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
        const rel = path.relative(ROOT, full);
        const text = fs.readFileSync(full, 'utf8');
        if (/['"`]\/api\/training\/tool-records['"`]/.test(text) && /method:\s*['"]POST['"]/.test(text) && !approvedPostCallers.has(rel)) {
          unexpected.push(rel);
        }
      }
    }
  };
  walk(path.join(ROOT, 'pages'));
  walk(path.join(ROOT, 'src'));
  assert.deepEqual(
    unexpected,
    [],
    `New POST /api/training/tool-records callers must use src/lib/training/toolRecordsClient.mjs instead of raw fetch: ${unexpected.join(', ')}`
  );
});

test('Law 9: refusal alerts include top_page, Daily Digest surfaces near-misses, and CLI health check exists', () => {
  const alert = playerAlertText({
    account: '89e1281a-fc02-44a7-842b-4dbfe8ef92dd',
    hour_refusals: 22,
    top_route: '/api/training/tool-records',
    top_page: '/hub/training/academy/phase-1/course-1-4',
  });
  assert.match(alert.text, /Top page: \/hub\/training\/academy\/phase-1\/course-1-4/);
  const rows = limiterRefusalRows({
    limiter_refusals: {
      total: 0,
      route_count: 0,
      routes: [],
      near_misses: [{ route: '/api/auth/ensure-profile', near_misses: 25, caps: ['30/60000'] }],
    },
  });
  assert.ok(rows.some((r) => r[0] === 'Approaching Cap (80%+ Near-Misses)'), 'Digest must render near-misses even when total refusals is 0');
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts/ops/rate-limit-check.mjs')), 'CLI health check script must exist');
});
