/**
 * LAW (2026-12-08, security review F4.3): NO NEW USER-JWT READER OF THE RAW
 * hand_history TABLE.
 *
 * Club Arena migration 20261208201041 adds public.hand_history_for_viewer,
 * the signed-in participant's view of the archive: for a hand from an
 * anonymous table every other seat's id is a per-hand alias and every name
 * is "Player <seat>". A later window migration adds restrictive RLS so a
 * signed-in caller can no longer read an anonymous hand from hand_history
 * directly. Browser code (and any client built from the caller's JWT) reads
 * the view. Service-role routes are not narrowed by RLS, so each one that
 * hands stored hands of OTHER seats to an ordinary player passes them through
 * src/lib/club-arena/handHistoryForViewer.mjs.
 *
 * This law is a ratchet. Every `.from('hand_history')` in src/ and pages/ is
 * listed below with how it runs and why it may keep the raw table. A new one,
 * or one more in a listed file, fails the build until it is classified here:
 * a browser read belongs on the view; a service-role read that returns other
 * seats to a player belongs behind maskHandRowsForViewer.
 *
 * Executed behaviour (aliasing, fail closed, the real routes) is pinned by
 * __tests__/anonymous-hands-reach-players-aliased.test.mjs and LAW 9 of
 * __tests__/pa-forensic-api-hardening.law.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const RAW = /\.from\(\s*['"`]hand_history['"`]/g;
const VIEW = /\.from\(\s*['"`]hand_history_for_viewer['"`]/g;

/**
 * Every raw-table use, classified. `reads` and `writes` are exact counts.
 * `role` is how the client is built: service = service-role key on the
 * server; browser = the signed-in player's session (writes only: a browser
 * READ of the raw table is never allowed).
 */
const RAW_TABLE_USES = {
  'pages/api/poker/engine/hand-history.js': {
    role: 'service', reads: 2, writes: 0,
    why: 'GET returns the caller\'s hands (every column) through maskHandRowsForViewer. The POST that let a player write a hand was retired 2026-12-10 (W2-D).',
    masked: true,
  },
  'pages/api/assistant/data-controls.js': {
    role: 'service', reads: 2, writes: 0,
    why: 'The owner\'s data export; every hand passes through maskHandRowsForViewer before sanitizeExportHandRow.',
    masked: true,
  },
  'src/lib/personal-assistant/savedHandsRouteCore.mjs': {
    role: 'service', reads: 3, writes: 0,
    why: 'Suggested, imported and saved copies of the caller\'s hands pass through maskHandRows(For)Viewer before they are stored or returned.',
    masked: true,
  },
  'pages/api/club-arena/my-hands.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'Selects id, hand_number, table_id, pot_size and created_at only: no seat, id or name of another player.',
  },
  'pages/api/assistant/coaching.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'Selects id and created_at only, to date the caller\'s own audit decisions.',
  },
  'pages/api/assistant/leaks/claim-live-fix.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'Selects id and created_at only.',
  },
  'pages/api/assistant/leaks/detect.js': {
    role: 'service', reads: 2, writes: 0,
    why: 'Computes the caller\'s own aggregate stats and links leak examples that store hero cards, board, pot and street only.',
  },
  'src/lib/personal-assistant/handAuditRouteCore.mjs': {
    role: 'service', reads: 1, writes: 0,
    why: 'The response is hero-relative (positions, isHero); pinned by the hand audit case in anonymous-hands-reach-players-aliased.test.mjs.',
  },
  'src/lib/training/handAuditEngine.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'Leak-audit sync of the caller\'s hands; persists hero decisions keyed by position, never another seat\'s identity.',
  },
  'pages/api/training/audit-hand-history.js': {
    role: 'service', reads: 2, writes: 0,
    why: 'After a participant check, returns hero cards, hero position, board, stakes and pot only.',
  },
  'src/lib/training/syncedHandDrillResolver.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'After a participant check, derives a drill from the hero\'s cards, position, board and stakes only.',
  },
  'src/lib/poker-engine/HandHistory.js': {
    role: 'service', reads: 4, writes: 1,
    why: 'Server engine library. The recorder writes; HandHistoryQuery reads are used only by pages/api/poker/engine/seat.js for the caller\'s own VPIP aggregate.',
  },
  'pages/api/club-arena/anti-cheat.js': {
    role: 'service', reads: 2, writes: 0,
    why: 'Club owner and admin anti-cheat analysis, behind its staff authorization.',
  },
  'pages/api/horses/club-arena-admin.js': {
    role: 'service', reads: 3, writes: 0,
    why: 'Horses admin dashboard: planned row counts only.',
  },
  'src/lib/academy/academyGraduateFunnel.server.mjs': {
    role: 'service', reads: 1, writes: 0,
    why: 'Admin graduate funnel: selects id only, at most 20 rows per graduate, to count hands a Course 1 graduate was dealt into since graduating. Counts leave the server; no row does.',
  },
  'pages/api/cron/render-hand-clips.js': {
    role: 'service', reads: 1, writes: 0,
    why: 'CRON_SECRET hand clip renderer; reads one queued hand by id with the service role.',
  },
  'src/components/poker/TableExperienceComponents.jsx': {
    role: 'browser', reads: 0, writes: 1,
    why: 'ReportHandButton flags a hand as reported (an update, not a read).',
  },
  'src/world/components/Jarvis/HandHistoryLibrary.tsx': {
    role: 'browser', reads: 0, writes: 2,
    why: 'Jarvis library upsert and delete (writes); its read uses hand_history_for_viewer.',
  },
};

/** Every column of public.hand_history_for_viewer (Club Arena 20261208201041). */
const VIEW_COLUMNS = new Set([
  'id', 'winner_name', 'pot_size', 'created_at', 'table_id', 'tournament_id', 'hand_number',
  'game_variant', 'small_blind', 'big_blind', 'rake_amount', 'community_cards', 'winners',
  'players', 'actions', 'summary', 'bbj_amount', 'source', 'hand_name', 'seed', 'version',
  'started_at', 'ended_at', 'hole_cards', 'board', 'reported', 'reported_at', 'button_seat',
  'has_human', 'community_cards2', 'pots', 'showdown', 'rit_boards', 'community_cards3',
  'bomb_pot', 'daily_mission_events', 'winners_by_board', 'kill_pot', 'cash_rake_policy',
  'horse_exploit_recorded', 'horse_exploit_dealt_count', 'public_memory_domain', 'cadence',
  'engine_build',
]);

const BROWSER_VIEW_READERS = [
  'src/components/poker/HandReplayerModal.jsx',
  'src/lib/clubArenaHandImport.mjs',
  'src/world/components/Jarvis/HandHistoryLibrary.tsx',
];

function sourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'tests' || entry.name === '__tests__') continue;
      sourceFiles(rel, out);
    } else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry.name)) {
      out.push(rel);
    }
  }
  return out;
}

function rawUses(source) {
  const uses = { reads: 0, writes: 0 };
  for (const match of source.matchAll(RAW)) {
    const after = source.slice(match.index + match[0].length).replace(/^\s*(as\s+any\s*)?\)/, '');
    const firstCall = after.replace(/^\s*(?:\/\/[^\n]*\n\s*)*/, '');
    if (/^\s*\)?\s*(as\s+any\s*\))?\s*\.(insert|update|upsert|delete)\(/.test(firstCall)) uses.writes += 1;
    else uses.reads += 1;
  }
  return uses;
}

const ALL_FILES = [...sourceFiles('src'), ...sourceFiles('pages')];

test('every raw hand_history use in src/ and pages/ is classified, with no new one', () => {
  const found = {};
  for (const rel of ALL_FILES) {
    const uses = rawUses(read(rel));
    if (uses.reads || uses.writes) found[rel] = uses;
  }
  const unlisted = Object.keys(found).filter((rel) => !RAW_TABLE_USES[rel]);
  assert.deepEqual(unlisted, [],
    'A new reader of the raw hand_history table. A browser or user-JWT read must use hand_history_for_viewer; '
    + 'a service-role read that returns other seats to a player must pass through maskHandRowsForViewer. '
    + 'Then classify it in RAW_TABLE_USES with the reason.');
  for (const [rel, entry] of Object.entries(RAW_TABLE_USES)) {
    const actual = found[rel] || { reads: 0, writes: 0 };
    assert.equal(actual.reads, entry.reads, `${rel}: raw hand_history reads changed (classify the new one)`);
    assert.equal(actual.writes, entry.writes, `${rel}: raw hand_history writes changed`);
  }
});

test('no browser module reads the raw hand_history table', () => {
  for (const [rel, entry] of Object.entries(RAW_TABLE_USES)) {
    if (entry.role === 'browser') assert.equal(entry.reads, 0, `${rel} runs with the player's session; it must read hand_history_for_viewer`);
    const browserPath = /^src\/(components|world|hooks|stores|contexts|pages)\//.test(rel)
      || (rel.startsWith('pages/') && !rel.startsWith('pages/api/'));
    if (browserPath) assert.equal(entry.role, 'browser', `${rel} is browser code and cannot be classified as service role`);
  }
});

test('the browser readers read hand_history_for_viewer, selecting only columns the view has', () => {
  for (const rel of BROWSER_VIEW_READERS) {
    const source = read(rel);
    const views = [...source.matchAll(VIEW)];
    assert.ok(views.length > 0, `${rel} must read hand_history_for_viewer`);
    for (const match of views) {
      const window = source.slice(match.index, match.index + 600);
      const select = window.match(/\.select\(\s*'([^']*)'/);
      assert.ok(select, `${rel}: a hand_history_for_viewer read must name its columns`);
      if (select[1].trim() === '*') continue;
      for (const raw of select[1].split(',')) {
        const column = raw.trim().split(':').at(-1).trim();
        assert.ok(VIEW_COLUMNS.has(column), `${rel}: column ${column} is not in hand_history_for_viewer`);
      }
    }
  }
});

test('every masked service-role reader imports and calls the viewer rule', () => {
  for (const [rel, entry] of Object.entries(RAW_TABLE_USES)) {
    if (!entry.masked) continue;
    const source = read(rel);
    assert.match(source, /from '[./]+(src\/lib\/)?club-arena\/handHistoryForViewer\.mjs'/, `${rel} must import the viewer rule`);
    assert.match(source, /await maskHandRows?(For)?Viewer\(|await maskHandRowsForViewer\(|await maskHandRowForViewer\(/, `${rel} must call it`);
  }
});

test('the viewer rule never reads horse identity', () => {
  const rule = read('src/lib/club-arena/handHistoryForViewer.mjs');
  assert.doesNotMatch(rule.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), /is_horse|isHorse/);
});
