import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { readGuestReceipt, saveGuestReceipt } from '../src/lib/academy/guestReaderReceipts.mjs';
import { resolveArenaCardUrl } from '../src/lib/clubArenaCardUrl.js';
import {
  ACADEMY_GUEST_PROGRESS_KEY,
  ACADEMY_PREFS_KEY,
  CLUB_ARENA_TABLE_SETTINGS_KEY,
  DEFAULT_ACADEMY_PREFS,
  buildDeterministicGuestLabRunId,
  getSuitPalette,
  hasGuestCourseToTransfer,
  loadAcademyPrefs,
  loadGuestProgress,
  recordGuestFeltLabHand,
  recordGuestLessonPreview,
  resolveAcademyDeckStyle,
  saveAcademyPrefs,
  subscribeAcademyPrefs,
  syncGuestProgressToAccount,
} from '../src/lib/academy/academyPrefs.js';
import {
  ACADEMY_GRADUATION_HANDOFF_KEY,
  DEFAULT_CLUB_ARENA_HANDOFF_PATH,
  DIAMOND_ARENA_FIRST_TWENTY_PATH,
  buildClubArenaFirstTwentyHref,
  buildDiamondArenaFirstTwentyHref,
  prepareClubArenaGraduationHandoff,
} from '../src/lib/academy/graduationHandoff.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const React = require('react');
const ReactDOMServer = require('react-dom/server');

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(String(key), String(val));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function withMockWindowStorage(initial, fn) {
  const prevWindow = globalThis.window;
  const storage = createMemoryStorage(initial);
  const events = [];
  const listeners = new Map();
  globalThis.window = {
    localStorage: storage,
    addEventListener(type, cb) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(cb);
    },
    removeEventListener(type, cb) {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent(evt) {
      events.push(evt);
      const set = listeners.get(evt?.type);
      if (set) {
        for (const cb of [...set]) cb(evt);
      }
      return true;
    },
  };
  try {
    return fn({ storage, events, listeners });
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
}

function loadTableCardModule() {
  const absPath = path.join(ROOT, 'src/components/sandbox/TableCard.jsx');
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (specifier === 'react') return React;
    if (specifier.endsWith('clubArenaCardUrl.js')) {
      return { resolveArenaCardUrl };
    }
    return require(specifier);
  };
  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled}\n})`,
    { filename: absPath }
  );
  wrapper.runInThisContext()(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

test('resolveArenaCardUrl handles 4color, 2color, colorblind, and missing inputs', () => {
  assert.equal(
    resolveArenaCardUrl('spades', 'a', '4color'),
    '/hub/club-arena/cards/4color/spades_a.webp'
  );
  assert.equal(
    resolveArenaCardUrl('hearts', '10'),
    '/hub/club-arena/cards/4color/hearts_10.webp'
  );
  assert.equal(resolveArenaCardUrl('diamonds', 'k', '2color'), '/cards/diamonds_k.png');
  assert.equal(resolveArenaCardUrl('clubs', 'q', 'colorblind'), null);
  assert.equal(resolveArenaCardUrl('', 'a', '4color'), null);
  assert.equal(resolveArenaCardUrl('spades', '', '4color'), null);
});

test('resolveAcademyDeckStyle and getSuitPalette support 4color, 2color, and colorblind modes', () => {
  assert.equal(DEFAULT_ACADEMY_PREFS.fourColorDeck, true);
  assert.equal(DEFAULT_ACADEMY_PREFS.colorBlindDeck, false);

  assert.equal(resolveAcademyDeckStyle(null), '4color');
  assert.equal(resolveAcademyDeckStyle({}), '4color');
  assert.equal(resolveAcademyDeckStyle({ fourColorDeck: true, colorBlindDeck: false }), '4color');
  assert.equal(resolveAcademyDeckStyle({ fourColorDeck: false, colorBlindDeck: false }), '2color');
  assert.equal(
    resolveAcademyDeckStyle({ fourColorDeck: true, colorBlindDeck: true }),
    'colorblind'
  );
  assert.equal(
    resolveAcademyDeckStyle({ fourColorDeck: false, colorBlindDeck: true }),
    'colorblind'
  );

  const cbClubsLight = getSuitPalette('c', true, true, true);
  assert.equal(cbClubsLight.fg, '#0D9488');
  assert.equal(cbClubsLight.bg, '#CCFBF1');
  assert.equal(cbClubsLight.symbol, '♣');

  const cbDiamondsLight = getSuitPalette('d', true, true, true);
  assert.equal(cbDiamondsLight.fg, '#1D4ED8');
  assert.equal(cbDiamondsLight.bg, '#BFDBFE');

  const cbHeartsLight = getSuitPalette('h', true, true, true);
  assert.equal(cbHeartsLight.fg, '#DC2626');
  assert.equal(cbHeartsLight.bg, '#FECACA');

  const cbSpadesLight = getSuitPalette('s', true, true, true);
  assert.equal(cbSpadesLight.fg, '#0F172A');
  assert.equal(cbSpadesLight.bg, '#E2E8F0');

  // Dark surface foregrounds remain high-contrast
  assert.equal(getSuitPalette('c', true, false, true).fg, '#99F6E4');
  assert.equal(getSuitPalette('d', true, false, true).fg, '#BFDBFE');
  assert.equal(getSuitPalette('h', true, false, true).fg, '#FECACA');
  assert.equal(getSuitPalette('s', true, false, true).fg, '#E2E8F0');

  // Existing 3-arg calls stay unchanged
  assert.equal(getSuitPalette('d', true, false).fg, '#38BDF8');
  assert.equal(getSuitPalette('c', true, false).fg, '#4ADE80');
});

test('bidirectional club-arena-table-settings sync carries into Academy and writes back cleanly', () => {
  // 1. Club Arena -> Academy inheritance when sp_academy_prefs_v1 has not explicitly set deck keys
  withMockWindowStorage(
    {
      [CLUB_ARENA_TABLE_SETTINGS_KEY]: JSON.stringify({
        theme: 'black',
        fourColorDeck: false,
        colorBlindDeck: true,
        autoMuck: true,
        locallyTouched: ['autoMuck'],
      }),
    },
    ({ storage }) => {
      const inherited = loadAcademyPrefs();
      assert.equal(inherited.fourColorDeck, false);
      assert.equal(inherited.colorBlindDeck, true);
      assert.equal(resolveAcademyDeckStyle(inherited), 'colorblind');

      // 2. Academy -> Club Arena sync preserves existing keys and updates locallyTouched
      const updated = saveAcademyPrefs({ fourColorDeck: false, colorBlindDeck: false });
      assert.equal(updated.fourColorDeck, false);
      assert.equal(updated.colorBlindDeck, false);
      assert.equal(resolveAcademyDeckStyle(updated), '2color');

      const arenaAfter = JSON.parse(storage.getItem(CLUB_ARENA_TABLE_SETTINGS_KEY));
      assert.equal(arenaAfter.theme, 'black');
      assert.equal(arenaAfter.autoMuck, true);
      assert.equal(arenaAfter.fourColorDeck, false);
      assert.equal(arenaAfter.colorBlindDeck, false);
      assert.equal(arenaAfter.fourColorDeckExplicit, true);
      assert.deepEqual(arenaAfter.locallyTouched, ['autoMuck', 'fourColorDeck', 'colorBlindDeck']);

      // 3. Explicit Academy preference overrides Club Arena fallback on reload
      storage.setItem(
        CLUB_ARENA_TABLE_SETTINGS_KEY,
        JSON.stringify({ ...arenaAfter, colorBlindDeck: true })
      );
      const reloaded = loadAcademyPrefs();
      assert.equal(reloaded.colorBlindDeck, false);

      // 4. Non-deck updates (e.g. fontSize) do not clobber club-arena-table-settings or bump deckStyleUpdatedAt
      const academyBeforeFont = JSON.parse(storage.getItem(ACADEMY_PREFS_KEY));
      saveAcademyPrefs({ fontSize: 'lg' });
      const arenaUntouched = JSON.parse(storage.getItem(CLUB_ARENA_TABLE_SETTINGS_KEY));
      const academyAfterFont = JSON.parse(storage.getItem(ACADEMY_PREFS_KEY));
      assert.equal(arenaUntouched.colorBlindDeck, true);
      assert.equal(academyAfterFont.deckStyleUpdatedAt, academyBeforeFont.deckStyleUpdatedAt);

      // 5. Newer deckStyleUpdatedAt in club-arena-table-settings overrides stale Academy deck prefs on load
      const newerTs = Number(academyAfterFont.deckStyleUpdatedAt || Date.now()) + 5000;
      storage.setItem(
        CLUB_ARENA_TABLE_SETTINGS_KEY,
        JSON.stringify({
          ...arenaUntouched,
          fourColorDeck: true,
          colorBlindDeck: true,
          deckStyleUpdatedAt: newerTs,
        })
      );
      const adoptedFromNewerArena = loadAcademyPrefs();
      assert.equal(adoptedFromNewerArena.colorBlindDeck, true);
      assert.equal(adoptedFromNewerArena.fourColorDeck, true);

      // 6. Clicking 4-Color Deck (fourColorDeck in patch without colorBlindDeck) exits color-blind mode cleanly
      const exitedColorBlind = saveAcademyPrefs({ fourColorDeck: true });
      assert.equal(exitedColorBlind.fourColorDeck, true);
      assert.equal(exitedColorBlind.colorBlindDeck, false);
      assert.equal(resolveAcademyDeckStyle(exitedColorBlind), '4color');

      // 7. Cross-tab storage event on club-arena-table-settings syncs immediately into sp_academy_prefs_v1
      const observedChanges = [];
      const unsubscribe = subscribeAcademyPrefs((next) => observedChanges.push(next));
      const crossTabPayload = JSON.stringify({
        fourColorDeck: false,
        colorBlindDeck: true,
        deckStyleUpdatedAt: Date.now() + 10_000,
      });
      storage.setItem(CLUB_ARENA_TABLE_SETTINGS_KEY, crossTabPayload);
      globalThis.window.dispatchEvent({
        type: 'storage',
        key: CLUB_ARENA_TABLE_SETTINGS_KEY,
        newValue: crossTabPayload,
      });
      unsubscribe();

      assert.equal(observedChanges.length, 1);
      assert.equal(observedChanges[0].colorBlindDeck, true);
      assert.equal(observedChanges[0].fourColorDeck, false);
      const syncedInAcademyStorage = JSON.parse(storage.getItem(ACADEMY_PREFS_KEY));
      assert.equal(syncedInAcademyStorage.colorBlindDeck, true);
      assert.equal(syncedInAcademyStorage.fourColorDeck, false);
    }
  );
});

test('syncGuestProgressToAccount enforces in-flight mutex, drops 400/403 lessons, claims verified guest receipts in order, and syncs deterministic Felt Lab run', async () => {
  const prevWindow = globalThis.window;
  const storage = createMemoryStorage({
    'smarter-poker-auth': JSON.stringify({ user: { id: 'user-sync-42' } }),
  });
  globalThis.window = { localStorage: storage, dispatchEvent: () => true };

  try {
    recordGuestLessonPreview('lesson-1-1-2', 'second-proof');
    recordGuestLessonPreview('lesson-1-1-1', 'first-proof');
    recordGuestLessonPreview('lesson-bad-400', 'invalid-proof');
    recordGuestLessonPreview('lesson-locked-403', 'invalid-proof');
    recordGuestFeltLabHand({ correct: true });
    recordGuestFeltLabHand({ correct: false });
    recordGuestFeltLabHand({ correct: true });

    const beforeSync = loadGuestProgress();
    assert.equal(beforeSync.feltLabHandsPlayed, 3);
    assert.equal(beforeSync.feltLabHandsCorrect, 2);

    const calls = [];
    let releaseFirstFetch;
    const gate = new Promise((resolve) => {
      releaseFirstFetch = resolve;
    });

    const authedFetchFn = async (url, options = {}) => {
      const parsedBody = JSON.parse(options.body || '{}');
      calls.push({ url, body: parsedBody });
      if (calls.length === 1) {
        await gate;
      }
      if (url === '/api/training/academy/lesson-complete') {
        if (parsedBody.lessonId === 'lesson-bad-400') return { ok: false, status: 400 };
        if (parsedBody.lessonId === 'lesson-locked-403') return { ok: false, status: 403 };
        return { ok: true, status: 200 };
      }
      if (url === '/api/training/academy/lab-run') {
        return { ok: true, status: 200 };
      }
      return { ok: false, status: 404 };
    };

    const p1 = syncGuestProgressToAccount({ authedFetchFn });
    const p2 = syncGuestProgressToAccount({ authedFetchFn });
    releaseFirstFetch();
    const [res1, res2] = await Promise.all([p1, p2]);

    assert.deepEqual(res1, res2, 'concurrent callers must share the in-flight guestSyncPromise mutex');
    assert.equal(res1.syncedLessons, 2);
    assert.equal(res1.discardedLessonsCount, 2);
    assert.equal(res1.failedLessonsCount, 0);
    assert.equal(res1.syncedLabRun, true);
    assert.match(
      res1.clientRunId,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    assert.equal(
      res1.clientRunId,
      buildDeterministicGuestLabRunId('user-sync-42', beforeSync.sessionId)
    );
    assert.equal(storage.getItem(ACADEMY_GUEST_PROGRESS_KEY), null, '400/403 lessons must not keep guest storage alive');

    const lessonCalls = calls.filter((c) => c.url === '/api/training/academy/lesson-complete');
    assert.equal(lessonCalls.length, 4);
    assert.deepEqual(lessonCalls.slice(0, 2).map(call => call.body.guestProof), ['first-proof', 'second-proof']);
    for (const lc of lessonCalls) {
      assert.equal(lc.body.action, 'claim-preview');
      assert.equal(lc.body.labCompleted, undefined);
    }

    const labCalls = calls.filter((c) => c.url === '/api/training/academy/lab-run');
    assert.equal(labCalls.length, 1);
    assert.equal(labCalls[0].body.totalCount, 3);
    assert.equal(labCalls[0].body.correctCount, 2);
    assert.equal(labCalls[0].body.clientRunId, res1.clientRunId);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('buildClubArenaFirstTwentyHref (and alias buildDiamondArenaFirstTwentyHref) targets open kings-club with deck param and preserves active progress idempotently', () => {
  assert.equal(DEFAULT_CLUB_ARENA_HANDOFF_PATH, '/hub/club-arena/clubs/kings-club');
  assert.equal(DIAMOND_ARENA_FIRST_TWENTY_PATH, '/hub/club-arena/clubs/kings-club');
  assert.equal(buildDiamondArenaFirstTwentyHref, buildClubArenaFirstTwentyHref);
  assert.equal(
    buildClubArenaFirstTwentyHref({
      goalTrack: 'mtt',
      certificateCode: 'SP-GRAD-2026',
      deckStyle: 'colorblind',
    }),
    '/hub/club-arena/clubs/kings-club?academy=first20&track=mtt&cert=SP-GRAD-2026&deck=colorblind'
  );
  assert.equal(
    buildDiamondArenaFirstTwentyHref({}),
    '/hub/club-arena/clubs/kings-club?academy=first20&track=live_cash&deck=4color'
  );

  withMockWindowStorage(
    {
      [CLUB_ARENA_TABLE_SETTINGS_KEY]: JSON.stringify({
        isSoundEnabled: true,
        locallyTouched: ['isSoundEnabled'],
      }),
    },
    ({ storage }) => {
      const first = prepareClubArenaGraduationHandoff({
        certificate: { code: 'SP-GRAD-777', goalTrack: 'online_cash' },
        prefs: { fourColorDeck: true, colorBlindDeck: true },
        arenaTheme: { tableId: 'ocean_blue', buttonId: 'blue-crystal' },
      });

      assert.equal(first.version, 1);
      assert.equal(first.active, true);
      assert.equal(first.targetHands, 20);
      assert.equal(first.handsPlayed, 0);
      assert.deepEqual(first.completedHandIds, []);
      assert.equal(first.goalTrack, 'online_cash');
      assert.equal(first.certificateCode, 'SP-GRAD-777');
      assert.equal(first.deckStyle, 'colorblind');
      assert.equal(first.tableId, 'ocean_blue');
      assert.equal(first.buttonId, 'blue-crystal');
      assert.equal(first.dismissedAt, null);

      const arenaSynced = JSON.parse(storage.getItem(CLUB_ARENA_TABLE_SETTINGS_KEY));
      assert.equal(arenaSynced.isSoundEnabled, true);
      assert.equal(arenaSynced.fourColorDeck, true);
      assert.equal(arenaSynced.colorBlindDeck, true);
      assert.equal(arenaSynced.fourColorDeckExplicit, true);
      assert.ok(arenaSynced.locallyTouched.includes('colorBlindDeck'));

      // Simulate 7 hands completed in Club Arena, then graduate clicks CTA again
      const midSession = {
        ...first,
        handsPlayed: 7,
        completedHandIds: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7'],
        startedAt: '2026-12-05T12:00:00.000Z',
      };
      storage.setItem(ACADEMY_GRADUATION_HANDOFF_KEY, JSON.stringify(midSession));

      const resumed = prepareClubArenaGraduationHandoff({
        certificate: { code: 'SP-GRAD-777', goalTrack: 'online_cash' },
        prefs: { fourColorDeck: false, colorBlindDeck: false },
        arenaTheme: { tableId: 'carbon_ion', buttonId: 'carbon-ion' },
      });
      assert.equal(resumed.handsPlayed, 7);
      assert.deepEqual(resumed.completedHandIds, ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']);
      assert.equal(resumed.startedAt, '2026-12-05T12:00:00.000Z');
      assert.equal(resumed.deckStyle, '2color');
      assert.equal(resumed.tableId, 'carbon_ion');

      // Once 20/20 hands are finished, starting again resets cleanly to 0
      storage.setItem(
        ACADEMY_GRADUATION_HANDOFF_KEY,
        JSON.stringify({ ...resumed, handsPlayed: 20 })
      );
      const restarted = prepareClubArenaGraduationHandoff({
        certificate: { code: 'SP-GRAD-777', goalTrack: 'online_cash' },
        prefs: { fourColorDeck: true, colorBlindDeck: false },
      });
      assert.equal(restarted.handsPlayed, 0);
      assert.deepEqual(restarted.completedHandIds, []);
      assert.equal(restarted.tableId, 'classic_green');
      assert.equal(restarted.buttonId, 'classic-white');
    }
  );
});

test('TableCard renders zero-network CVD-safe faces in colorblind mode and preserves data-deck-style on all modes', () => {
  const { TableCard, COLORBLIND_SUIT, WinningCardsContext } = loadTableCardModule();

  assert.equal(COLORBLIND_SUIT.s.color, '#0F172A');
  assert.equal(COLORBLIND_SUIT.s.badge, 'S');
  assert.equal(COLORBLIND_SUIT.h.color, '#DC2626');
  assert.equal(COLORBLIND_SUIT.h.badge, 'H');
  assert.equal(COLORBLIND_SUIT.d.color, '#1D4ED8');
  assert.equal(COLORBLIND_SUIT.d.badge, 'D');
  assert.equal(COLORBLIND_SUIT.c.color, '#0D9488');
  assert.equal(COLORBLIND_SUIT.c.badge, 'C');

  const tenSpadesHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TableCard, { card: 'Ts', deckStyle: 'colorblind' })
  );
  assert.doesNotMatch(tenSpadesHtml, /<img/i, 'colorblind deck must not fetch raster images');
  assert.match(tenSpadesHtml, /data-arena-card="Ts"/);
  assert.match(tenSpadesHtml, /data-deck-style="colorblind"/);
  assert.match(tenSpadesHtml, /data-suit-badge="S"/);
  assert.match(tenSpadesHtml, />10</);
  assert.match(tenSpadesHtml, /♠/);
  assert.match(tenSpadesHtml, /2px solid #0F172A/i);

  for (const [card, hex, pip, badge] of [
    ['Ah', '#DC2626', '♥', 'H'],
    ['Kd', '#1D4ED8', '♦', 'D'],
    ['Qc', '#0D9488', '♣', 'C'],
  ]) {
    const html = ReactDOMServer.renderToStaticMarkup(
      React.createElement(TableCard, { card, deckStyle: 'colorblind' })
    );
    assert.match(html, new RegExp(`data-arena-card="${card}"`));
    assert.match(html, /data-deck-style="colorblind"/);
    assert.match(html, new RegExp(`data-suit-badge="${badge}"`));
    assert.match(html, new RegExp(pip));
    assert.match(html, new RegExp(`2px solid ${hex}`, 'i'));
  }

  // WinningCardsContext highlight preserved in colorblind mode
  const winningHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      WinningCardsContext.Provider,
      { value: ['Ah'] },
      React.createElement(TableCard, { card: 'Ah', deckStyle: 'colorblind' })
    )
  );
  assert.match(winningHtml, /data-winning-card="true"/);

  // Image modes expose data-deck-style and expected image paths
  const fourColorHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TableCard, { card: 'As', deckStyle: '4color' })
  );
  assert.match(fourColorHtml, /data-deck-style="4color"/);
  assert.match(fourColorHtml, /\/hub\/club-arena\/cards\/4color\/spades_a\.webp/);

  const twoColorHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(TableCard, { card: 'As', deckStyle: '2color' })
  );
  assert.match(twoColorHtml, /data-deck-style="2color"/);
  assert.match(twoColorHtml, /\/cards\/spades_a\.png/);
});

test('all wired Academy UI components uphold #SMARTERDESIGN and wiring contracts', () => {
  const themePicker = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/labs/FeltLabThemePicker.jsx'),
    'utf8'
  );
  const studyDrawer = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/AcademyStudyDataDrawer.jsx'),
    'utf8'
  );
  const certCard = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/GraduationCertificateCard.jsx'),
    'utf8'
  );
  const roadmapCard = fs.readFileSync(
    path.join(ROOT, 'src/components/training/academy/PostGraduationRoadmapCard.jsx'),
    'utf8'
  );
  const browserLive = fs.readFileSync(
    path.join(ROOT, 'scripts/ci/academy-browser-live.mjs'),
    'utf8'
  );

  for (const label of ['4-Color Standard', '2-Color Classic', 'Color-Blind Safe']) {
    assert.ok(themePicker.includes(label), `FeltLabThemePicker missing ${label}`);
    assert.ok(studyDrawer.includes(label), `AcademyStudyDataDrawer missing ${label}`);
  }

  assert.match(certCard, /Start First 20 Hands In Club Arena/);
  assert.match(certCard, /prepareClubArenaGraduationHandoff/);
  assert.match(roadmapCard, /Play Guided First 20 Hands In Club Arena/);
  assert.match(roadmapCard, /prepareClubArenaGraduationHandoff/);

  assert.match(browserLive, /pack=live-rules/);
  assert.match(browserLive, /\/api\/training\/academy\/lab-run/);
  assert.match(browserLive, /\/admin\/academy-analytics/);

  for (const [name, src] of [
    ['FeltLabThemePicker.jsx', themePicker],
    ['AcademyStudyDataDrawer.jsx', studyDrawer],
    ['GraduationCertificateCard.jsx', certCard],
    ['PostGraduationRoadmapCard.jsx', roadmapCard],
  ]) {
    assert.doesNotMatch(src, /#F59E0B|#FBBF24|#D97706|#FDE68A|\bamber\b/i, `${name} contains forbidden amber`);
    assert.doesNotMatch(src, /[—–]/, `${name} contains forbidden em/en dash`);
  }
});

test('a legacy guest visit list confers no course credit and can be re-earned on this browser', () => {
  withMockWindowStorage({
    [ACADEMY_GUEST_PROGRESS_KEY]: JSON.stringify({ previewedLessons: ['lesson-1-1-2'], heroHookCompleted: true, feltLabHandsPlayed: 4 }),
  }, () => {
    assert.deepEqual(loadGuestProgress().previewedLessons, []);
    assert.deepEqual(recordGuestLessonPreview('lesson-1-1-1').previewedLessons, []);
    assert.deepEqual(recordGuestLessonPreview('lesson-1-1-1', 'signed-by-preview-service').previewedLessons, ['lesson-1-1-1']);
    assert.equal(loadGuestProgress().feltLabHandsPlayed, 4);
  });
});


test('sign-in picks up an existing unfinished preview receipt, retries once for its owner and clears it after confirmation', async () => {
  const oldWindow = globalThis.window;
  const key = 'sp_academy_guest_topic_receipt_v1:lesson-1-1-1';
  const receipt = { lessonId: 'lesson-1-1-1', lessonNumber: 1, readerPage: 2, guestProof: 'page-two-proof', completed: false };
  const storage = createMemoryStorage({ [key]: JSON.stringify(receipt) });
  globalThis.window = { localStorage: storage };
  const calls = [];
  let status = 503;
  async function authedFetchFn(url, options) {
    assert.equal(url, '/api/training/academy/lesson-complete');
    calls.push(JSON.parse(options.body));
    return { ok: status === 200, status, json: async () => ({ success: true, userId: 'returning-user', readerPage: 3 }) };
  }
  try {
    const sync = userId => syncGuestProgressToAccount({ userId, authedFetchFn });
    assert.equal(hasGuestCourseToTransfer('returning-user'), true);
    assert.equal((await sync('returning-user')).courseTransferPending, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].action, 'claim-preview-page');
    assert.equal(calls[0].guestProof, receipt.guestProof);
    assert.equal(calls[0].expectedUserId, 'returning-user');
    assert.equal(hasGuestCourseToTransfer('second-account'), false);
    await sync('second-account');
    assert.equal(calls.length, 1, 'a transient failure remains with the original account');
    assert.ok(storage.getItem(key));
    status = 200;
    const result = await sync('returning-user');
    assert.equal(result.courseTransferPending, false);
    assert.equal(hasGuestCourseToTransfer('returning-user'), false);
    assert.equal(result.syncedLessons, 0);
    assert.equal(result.syncedReaderPage, 3);
    assert.equal(storage.getItem(key), null);
    await sync('second-account');
    assert.equal(calls.length, 2);
  } finally {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test('a denied storage write preserves active guest preview and account handoff for this tab', async () => {
  const oldWindow = globalThis.window;
  const denied = () => { throw new Error('Storage disabled for this window'); };
  globalThis.window = { localStorage: { getItem: denied, setItem: denied, removeItem: denied } };
  try {
    const id = 'lesson-1-1-1';
    saveGuestReceipt(id, 1, { readerPage: 3, guestProof: 'verified-three', completed: false });
    saveGuestReceipt(id, 1, { readerPage: 2, guestProof: 'verified-two', completed: false });
    assert.equal(readGuestReceipt(id).readerPage, 3);
    assert.equal(loadGuestProgress().partialPreview.guestProof, 'verified-three');
    const result = await syncGuestProgressToAccount({ userId: 'account',
      authedFetchFn: async (url, options) => {
        assert.equal(JSON.parse(options.body).guestProof, 'verified-three');
        return { ok: true, json: async () => ({ success: true, userId: 'account', readerPage: 3 }) };
      } });
    assert.equal(result.syncedReaderPage, 3);
    assert.equal(readGuestReceipt(id), null);
  } finally {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});
