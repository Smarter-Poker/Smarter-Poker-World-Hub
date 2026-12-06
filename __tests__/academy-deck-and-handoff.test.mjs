import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { resolveArenaCardUrl } from '../src/lib/clubArenaCardUrl.js';
import {
  ACADEMY_PREFS_KEY,
  CLUB_ARENA_TABLE_SETTINGS_KEY,
  DEFAULT_ACADEMY_PREFS,
  getSuitPalette,
  loadAcademyPrefs,
  resolveAcademyDeckStyle,
  saveAcademyPrefs,
} from '../src/lib/academy/academyPrefs.js';
import {
  ACADEMY_GRADUATION_HANDOFF_KEY,
  DIAMOND_ARENA_FIRST_TWENTY_PATH,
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
  globalThis.window = {
    localStorage: storage,
    dispatchEvent(evt) {
      events.push(evt);
      return true;
    },
  };
  try {
    return fn({ storage, events });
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

      // 4. Non-deck updates (e.g. fontSize) do not clobber club-arena-table-settings
      saveAcademyPrefs({ fontSize: 'lg' });
      const arenaUntouched = JSON.parse(storage.getItem(CLUB_ARENA_TABLE_SETTINGS_KEY));
      assert.equal(arenaUntouched.colorBlindDeck, true);
    }
  );
});

test('buildDiamondArenaFirstTwentyHref and prepareClubArenaGraduationHandoff preserve active progress idempotently', () => {
  assert.equal(DIAMOND_ARENA_FIRST_TWENTY_PATH, '/hub/club-arena/clubs/diamond-arena');
  assert.equal(
    buildDiamondArenaFirstTwentyHref({ goalTrack: 'mtt', certificateCode: 'SP-GRAD-2026' }),
    '/hub/club-arena/clubs/diamond-arena?academy=first20&track=mtt&cert=SP-GRAD-2026'
  );
  assert.equal(
    buildDiamondArenaFirstTwentyHref({}),
    '/hub/club-arena/clubs/diamond-arena?academy=first20&track=live_cash'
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
