// LAW (Dan): no green, yellow, amber, purple or pink on Home Games, and the
// first letter of every word is a capital.
//
// The color rule was kept by eye, so the manage console kept Tailwind's
// #10B981 green. The repository's title-case check reads text between tags,
// and attributes only on the Marketplace, so toasts, dialog wording, ternaries
// and aria-labels here said "Start table" and "Lock it up".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyProblems } from './helpers/home-game-copy.mjs';

const at = (f) => new URL('../' + f, import.meta.url);
const read = (f) => readFileSync(at(f), 'utf8');
const walk = (p) => (statSync(at(p)).isDirectory() ? readdirSync(at(p)).flatMap((n) => walk(p + '/' + n)) : [p]);
const COMPONENTS = ['src/components/home-games', 'src/components/commander/home-games'].flatMap(walk);
const PAGES = ['pages/hub/home-games', 'pages/hub/commander/home-games', 'pages/home-game', 'pages/hub/home-games.js',
  'pages/hub/my-poker-nights.js', 'pages/room-live.js'].flatMap(walk);
const STYLES = ['src/components/poker-near-me/PokerNearMeHomeGameConsole.module.css', 'src/styles/worlds/poker-near-me-home-games-directory.css'];

// Hue decides, not a list of hex codes: 20-172 is orange, amber, yellow, lime,
// green and emerald; 255-345 is purple and pink. Near-greys have no hue.
export function forbiddenHue(r, g, b) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d < 24) return false;
  const h = ((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  return (h >= 20 && h <= 172) || (h >= 255 && h <= 345);
}
const NAMES = 'green|emerald|lime|yellow|amber|gold|golden|goldenrod|orange|olive|khaki|purple|violet|fuchsia|magenta|pink|seagreen|limegreen|forestgreen|springgreen';
export function forbiddenColors(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[\s;{}])\/\/[^\n]*/g, '$1');
  const found = [];
  const note = (m, bad) => bad && found.push(`${code.slice(0, m.index).split('\n').length}: ${m[0].trim()}`);
  for (const m of code.matchAll(/(?<!&)#([0-9a-f]{3,8})\b/gi)) {
    let h = m[1];
    if (![3, 4, 6, 8].includes(h.length)) continue;
    if (h.length < 6) h = [...h].map((c) => c + c).join('');
    note(m, forbiddenHue(...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))));
  }
  for (const m of code.matchAll(/rgba?\(\s*(\d+)[\s,_]+(\d+)[\s,_]+(\d+)/gi)) note(m, forbiddenHue(+m[1], +m[2], +m[3]));
  for (const m of code.matchAll(/hsla?\(\s*(\d+)/gi)) note(m, (+m[1] >= 20 && +m[1] <= 172) || (+m[1] >= 255 && +m[1] <= 345));
  for (const m of code.matchAll(new RegExp(`-(?:${NAMES})-\\d{2,3}\\b|(?:[:,]\\s*|["'\`])(?:${NAMES})(?=\\s*[;,"'\`)}!])`, 'gi'))) note(m, true);
  return found;
}

test('the color scan sees every way to write a forbidden color, and passes the palette', () => {
  for (const bad of ['color:#10B981', 'color:#fc0', "bg-[#F59E0B]/10", 'rgba(52, 211, 153, .3)', 'rgb(250 204 21)', 'hsl(45 90% 50%)',
    'text-green-500', 'border-amber-400', 'background: gold;', "color: 'yellow'", 'color:#8B5CF6', '#10B98120']) {
    assert.equal(forbiddenColors(bad).length, 1, bad);
  }
  for (const ok of ['#86DAFF', '#0C55C0', '#1981EC', '#BDD0E2', '#22D3EE', '#EF4444', '#060d18', 'rgba(134,218,255,.3)', '&#9855;', '// PR #491 was green', "'greenroom'"]) {
    assert.deepEqual(forbiddenColors(ok), [], ok);
  }
});

test('no Home Games component, page or stylesheet uses a forbidden color', () => {
  const files = [...COMPONENTS, ...PAGES, ...STYLES].filter((f) => /\.(?:jsx?|mjs|tsx?|css)$/.test(f));
  assert.ok(files.length > 60, 'the Home Games files were found: ' + files.length);
  assert.deepEqual(files.flatMap((f) => forbiddenColors(read(f)).map((x) => `${f}:${x}`)), []);
});

test('the copy scan reads toasts, dialogs, attributes, ternaries and templates, and leaves ids alone', () => {
  const bad = "toast.error('Seat taken'); const a = <b aria-label=\"Close it\" title={open ? 'Hide me' : 'Show Me'}>{busy ? 'Starting' : 'Start table'}</b>; ask({ message: `Move ${name} to the table?` }); const count = `${n} registered`; const c = <i>{count}</i>;";
  assert.deepEqual(copyProblems('x', bad).map((p) => p.split(' should be ')[1]).sort(),
    ['" Registered"', '" To The Table?"', '"Close It"', '"Hide Me"', '"Seat Taken"', '"Start Table"'].sort());
  const good = "<a title=\"https://smarter.poker/hub/x\" className=\"flex items-center\" data-state={x ? 'open' : 'shut'}>{n} Game{n === 1 ? '' : 's'}{'Co-Host'}{'iPhone'}{a === 'left out' && 'Yes'}</a>";
  assert.deepEqual(copyProblems('x', good), []);
  assert.equal(copyProblems('x', "const LABELS = { late: 'Running late now' }; function words() { return 'Try again soon'; }").length, 2, 'sentences kept in maps and returned from functions');
  const data = "if (e.message === 'Claim unavailable') go(); db.from('t').select('id, name of it'); const url = 'See https://smarter.poker/tools/side-pot Now'; console.log('not shown here');";
  assert.deepEqual(copyProblems('x', data), [], 'compared, queried and logged strings, and addresses inside a sentence');
});

// Never shown: server-only errors, a draft wired to nothing, place names used
// as keys, and the two column names the roster import looks for.
const NOT_SHOWN = ['geoDirectoryServer.mjs', 'publicScheduleServer.mjs', 'seatNotificationId.mjs', 'stateRules.mjs', 'locationUtils.js',
  'seatAccessibility.mjs'].map((f) => 'src/lib/home-games/' + f);
const IMPORT_COLUMNS = /rosterImport\.mjs:\d+: "(?:full|display|player|first|last) name"/;

test('every word on every Home Games page, component and message starts with a capital', () => {
  const API = ['pages/api/home-games', 'pages/api/commander/home-games', 'pages/api/public/home-games', 'pages/api/live/room-camera.js'].flatMap(walk);
  const files = [...COMPONENTS, ...PAGES, ...API, ...walk('src/lib/home-games')].filter((f) => /\.(?:jsx?|mjs)$/.test(f) && !NOT_SHOWN.includes(f));
  for (const page of ['pages/hub/home-games/[slug].js', 'pages/home-game/[code].js', 'pages/room-live.js', 'pages/hub/home-games/in/[state]/[city].js']) assert.ok(files.includes(page), page);
  assert.ok(files.length > 120, 'the Home Games files were found: ' + files.length);
  assert.deepEqual(files.flatMap((f) => copyProblems(f, read(f))).filter((p) => !IMPORT_COLUMNS.test(p)), []);
});

test('the repository title-case check covers these files', () => {
  const script = fileURLToPath(at('scripts/ci/check-title-case.mjs'));
  for (const f of ['src/components/home-games/HomePokerTable.jsx', 'src/components/home-games/manage/EventsTab.jsx', 'pages/hub/commander/home-games/[id]/manage.js']) {
    // --scan-file also reads the attributes the repository-wide run leaves out here.
    assert.match(execFileSync(process.execPath, [script, '--scan-file', fileURLToPath(at(f))], { encoding: 'utf8' }), /OK/);
  }
  assert.match(read('scripts/ci/check-title-case.mjs'), /\^\(\?:pages\\\/hub\\\/\(\?:commander\\\/\)\?home-games/, 'the repository-wide run reads Home Games attributes');
});
