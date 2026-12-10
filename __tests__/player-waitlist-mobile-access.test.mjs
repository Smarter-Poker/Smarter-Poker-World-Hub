import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as domain from '../src/lib/commander/playerWaitlist.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');
const source = readFileSync(new URL('../pages/hub/commander/waitlist/[venueId].js', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
const room = { venue: { id: 42, name: 'Test Room' }, room_open: true, live_games: [{ game_type: 'NLH', stakes: '$1/$2', status: 'running' }] };
const games = ['A', 'B', 'C'].map(game_type => ({ game_type, stakes: '1/2', kind: 'running' }));
const feed = { venue_id: 42, mobile_waitlist_mode: 'join', room_open: true, mobile_waitlist_reason: 'open', mobile_games: games, waitlists: [] };

test('eligibility uses canonical identity, explicit room decision and eligible game identity', () => {
  const ineligible = { game_type: 'PLO', stakes: '5/10', count: 1, players: [{ alias: 'M.' }] };
  const modern = domain.playerBoard(room, { ...feed, waitlists: [ineligible] }, 42);
  assert.deepEqual(modern.columns.map(x => x.canJoin), [false, true, true, true]);
  assert.equal(modern.columns[0].players[0].alias, 'M.');
  for (const reason of ['closed', 'full', 'unavailable', 'no_games']) {
    const board = domain.playerBoard(room, { ...feed, mobile_waitlist_mode: 'view', mobile_waitlist_reason: reason }, 42);
    assert.equal(board.reason, reason);
    assert.ok(board.columns.every(x => !x.canJoin));
  }
  assert.equal(domain.playerBoard(room, { ...feed, venue_id: 24 }, 42).columns.length, 0);
  assert.equal(domain.playerBoard(room, null, 42).columns.length, 0);
  const legacy = { waitlists: [{ game_type: 'nlh', stakes: '1/2', count: 2 }] };
  assert.equal(domain.playerBoard(room, legacy, '42').columns.length, 1);
  assert.equal(domain.playerBoard(room, legacy, '42').columns[0].canJoin, true);
  assert.equal(domain.playerBoard({ ...room, room_open: false }, legacy, 42).columns[0].canJoin, false);
});

test('phone page joins once, reports each actual result, retries only failed games, then honors a closed or private room', async t => {
  let mode = 'join';
  let closed = false;
  let privateRoom = false;
  const submits = [];
  const calls = [];
  const module = { exports: {} };
  const channel = { on: () => channel, subscribe: () => channel };
  let sync;
  const mockFetch = async (url, options) => {
    calls.push(url);
    if (url.includes('public-join')) {
      const game = JSON.parse(options.body).game_type;
      submits.push(game);
      if (game === 'B') return Response.json({ success: false, error: { code: 'ALREADY_ON_WAITLIST', message: 'Duplicate' } }, { status: 409 });
      if (game === 'C' && submits.filter(x => x === 'C').length === 1) return Response.json({ success: false, error: { message: 'Room Busy' } }, { status: 503 });
      return Response.json({ success: true, data: { entry: { id: 'own-' + game, status: 'waiting', hold_expires_at: '2026-12-11T02:04:00Z' },
        position: 3, venue_time_zone: 'America/Los_Angeles', status_token: 'private-' + game } }, { status: 201 });
    }
    if (url.includes('/waitlist/venue/')) return privateRoom ? Response.json({}, { status: 404 }) : Response.json({ success: true, data: { ...feed, mobile_waitlist_mode: mode, mobile_waitlist_reason: closed ? 'closed' : 'open' } });
    if (url.includes('/public/venue/')) return Response.json({ success: true, data: room });
    if (url.endsWith('/my')) return Response.json({ success: true, data: { entries: [] } });
    throw Error('Unexpected request');
  };
  const load = name => {
    if (name.endsWith('playerWaitlist.mjs')) return domain;
    if (name === 'next/router') return { useRouter: () => ({ query: { venueId: '42' }, isReady: true }) };
    if (name.endsWith('useCommanderSync')) return { useCommanderSync: (_, cb) => { sync = cb; } };
    if (name.endsWith('/supabase')) return { supabase: { channel: () => channel, removeChannel: () => {} } };
    if (name.endsWith('/authUtils')) return { getAccessToken: () => 'fixture' };
    if (name.endsWith('/SEOHead')) return () => null;
    if (name.endsWith('/CommanderPageShell')) return ({children}) => children;
    return require(name);
  };
  vm.runInNewContext(outputText, { require: load, module, exports: module.exports, fetch: mockFetch, localStorage: { getItem: () => null },
    AbortController, AbortSignal, console, setInterval, clearInterval, setTimeout, clearTimeout });
  let tree;
  await renderer.act(async () => { tree = renderer.create(React.createElement(module.exports.default)); });
  t.after(() => renderer.act(() => tree.unmount()));
  const button = label => tree.root.findAllByType('button').find(b => b.children.join('') === label);
  const text = () => JSON.stringify(tree.toJSON());
  assert.ok(calls.includes('/api/commander/waitlist/venue/42?mobile_access=1'));
  await renderer.act(async () => { await button('Join All Games').props.onClick(); });
  assert.deepEqual(submits, ['A', 'B', 'C']);
  assert.match(text(), /Joined/);
  assert.match(text(), /Already On List/);
  const ownLink = tree.root.findAllByType('a').find(a => a.children.includes('Open My Status'));
  assert.equal(ownLink.props.href, '/commander/waitlist/status/own-A?k=private-A');
  assert.match(text(), /6:04 PM PST/);
  assert.match(text(), /Check In At The Desk By/);
  assert.ok(!text().includes('private-B'));
  assert.match(text(), /Room Busy/);
  await renderer.act(async () => { await button('Retry Failed Games').props.onClick(); });
  assert.deepEqual(submits, ['A', 'B', 'C', 'C']);
  assert.equal(button('Retry Failed Games'), undefined);
  closed = true; mode = 'view';
  await renderer.act(async () => { await sync(); });
  assert.match(text(), /Room Closed/);
  assert.equal(button('Join List'), undefined);
  privateRoom = true;
  await renderer.act(async () => { await sync(); });
  assert.match(text(), /Venue Not Found/);
  assert.doesNotMatch(text(), /Test Room|private-A/);
});
