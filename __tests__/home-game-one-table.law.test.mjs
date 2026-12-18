// LAW (2026-12-18): Home Games has one poker table drawing.
//
// The lineup and the seat picker each drew their own oval. The lineup's copy
// gained spoken seat names, keyboard order, text marks, the host's layout and
// the 320px rules; the picker's copy kept disabled seats, colour-only states
// and a fixed layout, so the same table looked and read differently one tap
// apart. Both now render HomePokerTable.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as seatAccessibility from '../src/lib/home-games/seatAccessibility.mjs';

const require = createRequire(import.meta.url);
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url)).flatMap((n) => {
  const p = dir + '/' + n;
  return statSync(new URL('../' + p, import.meta.url)).isDirectory() ? walk(p) : [p];
});
const DIR = 'src/components/home-games/';

test('only HomePokerTable places seats around a table', () => {
  const files = ['src/components/home-games', 'src/components/commander/home-games', 'pages/hub/home-games', 'pages/hub/commander/home-games', 'pages/home-game'].flatMap(walk);
  assert.ok(files.length > 40, 'the Home Games files were found');
  const drawing = (re, ext) => files.filter((f) => ext.test(f) && re.test(read(f)));
  assert.deepEqual(drawing(/Math\.(?:cos|sin)\(/, /\.(?:jsx?|mjs|tsx?)$/), [DIR + 'HomePokerTable.jsx']);
  assert.deepEqual(drawing(/feltUrl/, /\.(?:jsx?|mjs|tsx?)$/), [DIR + 'HomePokerTable.jsx']);
  assert.deepEqual(drawing(/\.(?:chair|felt)\b/, /\.css$/), [DIR + 'HomePokerTable.module.css']);
});

test('the lineup and the seat picker both render it, with the same saved layout', () => {
  for (const f of ['HomeGameLineup.jsx', 'SeatGridTable.jsx']) {
    const src = read(DIR + f);
    assert.match(src, /import HomePokerTable from '\.\/HomePokerTable';/, f);
    assert.equal(src.split('<HomePokerTable ').length - 1, 1, f);
  }
  assert.match(read(DIR + 'HomeGamesSeatReservation.jsx'), /layout=\{lineupTables\.find\(item => item\.id === table\.id\)\?\.layout\}/);
});

// Renders the real seat picker over the real shared table.
function picker(props) {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const ts = require('typescript');
  const load = (file) => {
    const code = ts.transpileModule(read(DIR + file), { compilerOptions: { jsx: 2, module: 1, target: 9, esModuleInterop: true } }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, { module, exports: module.exports, React, require(name) {
      if (name === './HomePokerTable') return load('HomePokerTable.jsx');
      if (name.endsWith('.module.css')) return new Proxy({}, { get: (_, k) => (k === '__esModule' ? false : String(k)) });
      if (name.endsWith('/clubArenaTheme')) return { getClubArenaTheme: () => props.theme || { fromCache: false, feltUrl: '/tables/skin_classic_green.png' }, resolveArenaSkinUrl: (id) => '/tables/skin_' + id + '.png' };
      if (name.endsWith('/seatAccessibility.mjs')) return seatAccessibility;
      if (name === 'lucide-react') return new Proxy({}, { get: () => () => null });
      return require(name);
    } });
    return module.exports;
  };
  const Picker = load('SeatGridTable.jsx').default;
  const el = (extra) => React.createElement(Picker, { ...props, ...extra });
  let view;
  act(() => { view = create(el()); });
  return { view, act, seats: () => view.root.findAllByProps({ className: 'chair' }) };
}
const reservations = [
  { id: 'r1', seat_number: 1, status: 'reserved', user_id: 'me', display_name: 'Dan Host' },
  { id: 'r2', seat_number: 2, status: 'seated', user_id: 'a', display_name: 'Ann Lee' },
];
const table = { id: 't1', table_number: 1, max_seats: 6, stakes: '1/2', game_type: 'nlhe', status: 'open_for_rsvp', reservations };

test('every picker seat stays focusable and says its number, player, state and action', () => {
  const { seats } = picker({ table, currentUserId: 'me', offers: [3], layout: { shape: 'round', dealer: 2, accessible: [4] } });
  assert.deepEqual(seats().map((s) => s.props['aria-label']), [
    'Seat 1, Your Seat, Reserved, Not Available To Reserve',
    'Seat 2, Ann Lee, Playing, Dealer, Not Available To Reserve',
    'Seat 3, Held, Not Available To Reserve',
    'Seat 4, Open, Accessible, Select To Reserve',
    'Seat 5, Open, Select To Reserve',
    'Seat 6, Open, Select To Reserve',
  ]);
  assert.ok(seats().every((s) => s.type === 'button' && !('disabled' in s.props)), 'a disabled seat leaves the tab order');
  assert.deepEqual(seats().map((s) => s.props['aria-disabled']), [true, true, true, false, false, false]);
});

test('the table is blue unless the player chose their own, and downloads the small picture', () => {
  const felt = (p) => p.view.root.findByProps({ className: 'surface' }).props.style.backgroundImage;
  assert.equal(felt(picker({ table, currentUserId: 'me' })), 'url(/tables/skin_ocean_blue.webp)');
  assert.equal(felt(picker({ table, currentUserId: 'me', theme: { fromCache: true, feltUrl: '/tables/skin_crimson.png' } })), 'url(/tables/skin_crimson.webp)');
  const skins = readdirSync(new URL('../public/hub/table-theme/tables', import.meta.url));
  assert.ok(skins.length > 0, 'the table skins were found');
  for (const png of skins.filter((f) => f.endsWith('.png'))) assert.ok(skins.includes(png.replace('.png', '.webp')), png);
});

test('an unavailable seat does nothing, a move names itself, and a busy or closed table takes no taps', () => {
  const moves = [];
  const p = picker({ table, currentUserId: 'me', offers: [], onChange: (...a) => moves.push(a) });
  p.act(() => { p.seats()[1].props.onClick(); });
  assert.equal(p.view.root.findAll((n) => n.type === 'button' && n.props.children === 'Cancel').length, 0);
  p.act(() => { p.view.root.findByProps({ title: 'Change Seat' }).props.onClick(); });
  assert.equal(p.seats()[4].props['aria-label'], 'Seat 5, Open, Select To Move Here');
  p.act(() => { p.seats()[4].props.onClick(); });
  assert.deepEqual(moves, [['r1', 5]]);
  for (const extra of [{ busy: 'seat:5' }, { table: { ...table, status: 'running' } }]) {
    const q = picker({ table, currentUserId: 'x', offers: [], ...extra });
    assert.ok(q.seats().every((s) => s.props['aria-disabled'] === true));
  }
  assert.equal(picker({ table: { ...table, status: 'running' }, currentUserId: 'x' }).seats()[4].props['data-state'], 'Empty');
});
