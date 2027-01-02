/**
 * LAW: a tournament reminder is a promise about a time. The countdown, the
 * button, the API and the database sender read a published clock cut-off the
 * same way, on the room's own clock, and a reminder request can never fall
 * through to the branch that deletes every alert preference.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import renderer from 'react-test-renderer';
import ts from 'typescript';
import * as value from '../src/lib/poker-near-me/tournamentValue.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ID = '11111111-1111-4111-8111-111111111111';
const LA = 'America/Los_Angeles';
const event = (over = {}) => ({ id: ID, event_date: '2027-01-05', start_time: '2:00PM', late_registration: 'Until 4:10 PM', timezone: LA, ...over });
const plan = (over, now = '2027-01-01T00:00:00Z') => value.tournamentReminderPlan(event(over), null, new Date(now));
const iso = (at) => at && new Date(at).toISOString();

function load(file, imports, globals = {}) {
  const js = ts.transpileModule(read(file), { fileName: file, compilerOptions: { jsx: ts.JsxEmit.React, esModuleInterop: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const out = {};
  Function('exports', 'require', ...Object.keys(globals), js)(out, (key) => imports[key.split('/').pop()] || {}, ...Object.values(globals));
  return out;
}

test('the same answers as the database sender (pnm-tournament-reminders-postgres)', () => {
  assert.equal(iso(plan().due), '2027-01-05T23:40:00.000Z');
  assert.equal(iso(plan({ start_time: '9:00 PM', late_registration: 'Until 12:15 AM' }).due), '2027-01-06T07:45:00.000Z');
  assert.equal(iso(plan({ late_registration: 'Until Level 8' }).due), '2027-01-05T21:00:00.000Z');
  assert.equal(iso(plan({ late_registration: null, timezone: 'America/Chicago' }).due), '2027-01-05T19:00:00.000Z');
  assert.equal(iso(plan({ late_registration: 'Until 1:00 PM' }).due), '2027-01-05T21:00:00.000Z');
  for (const bad of [{ event_date: null }, { start_time: 'TBD' }, { timezone: null }]) assert.equal(plan(bad), null);
  assert.equal(plan({}, '2027-01-05T23:41:00Z'), null, 'too late to remind');
});

test('a published clock cut-off counts down', () => {
  const win = value.describeLateRegWindow(event(), null, new Date('2027-01-05T23:00:00Z'));
  assert.equal(win.status, 'late_reg_open');
  assert.equal(win.minutesRemaining, 70);
  assert.equal(win.estimated, false);
  assert.equal(value.describeLateRegWindow(event(), null, new Date('2027-01-06T00:11:00Z')).status, 'started');
});

function api({ row = event({ venue_id: 7 }), held = [], muted = null, rooms = null, error = null } = {}) {
  const writes = [];
  const db = { from(table) {
    let write = null;
    const chain = new Proxy({}, { get(_, name) {
      if (name === 'then') return (done) => {
        if (write) { writes.push([table, write]); return done({ error }); }
        return done({ data: held.map((tournament_id) => ({ tournament_id })), error });
      };
      if (name === 'maybeSingle') return async () => ({ error: null, data: {
        venue_daily_tournaments: row, poker_venues: { id: 7, timezone: LA },
        notification_preferences: muted, user_notification_preferences: rooms, push_subscriptions: null }[table] ?? null });
      return (...args) => { if (['insert', 'delete', 'update'].includes(name)) write = [name, ...args]; return chain; };
    } });
    return chain;
  } };
  const handler = load('pages/api/poker/tournament-alerts.js', {
    serviceRoleKey: { requireServiceRoleKey: () => '', sendServiceKeyMissing: () => false },
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: 'me' } }) },
    supabaseServerClient: { createClient: () => db }, apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
    'pacedRouteBudget.mjs': { TOURNAMENT_ALERTS_SAVE: { limit: 1 } }, cors: { applyCors: () => true },
    apiErrorHandler: { reportApiError(e) { throw e; } }, 'listedRooms.mjs': { applyListedRoomFilter: (q) => q },
    'tournamentValue.mjs': { tournamentReminderPlan: (t, z) => value.tournamentReminderPlan(t, z, new Date('2027-01-01T00:00:00Z')) },
  }, { process: { env: {} } }).default;
  const call = async (method, query = {}, body = undefined, authorization = 'Bearer x') => {
    const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    await handler({ method, query, body, headers: { authorization } }, res);
    return res;
  };
  return { call, writes };
}

test('a reminder request only ever touches reminders', async () => {
  for (const query of [{ reminder: '' }, { reminder: 'x' }, { reminder: [ID, ID] }]) {
    const { call, writes } = api();
    assert.equal((await call('DELETE', query)).code, 400);
    assert.deepEqual(writes, [], 'a malformed cancel deletes nothing, preferences included');
  }
  const cancel = api();
  assert.equal((await cancel.call('DELETE', { reminder: ID })).data.reminding, false);
  assert.deepEqual(cancel.writes, [['pnm_tournament_reminders', ['delete']]]);

  const ask = api();
  const answer = await ask.call('POST', { reminder: '' }, { reminder: ID });
  assert.equal(answer.data.sends_at, '2027-01-05T23:40:00.000Z');
  assert.equal(answer.data.push, false);
  assert.deepEqual(ask.writes, [['pnm_tournament_reminders', ['insert', { user_id: 'me', tournament_id: ID }]]]);
  assert.deepEqual((await api({ held: [ID] }).call('GET', { reminder: '' })).data.reminders, [ID]);
});

test('a reminder that could not be sent is refused at once, and a failed save says so', async () => {
  const cases = [[{ row: null }, 409], [{ row: event({ venue_id: 7, event_date: '2026-12-01' }) }, 409],
    [{ muted: { mute_all: true } }, 409], [{ rooms: { venue_alerts: false } }, 409],
    [{ held: Array(50).fill('x') }, 409], [{ error: { code: 'X' } }, 503]];
  for (const [state, code] of cases) {
    const { call, writes } = api(state);
    assert.equal((await call('POST', {}, { reminder: ID })).code, code);
    assert.deepEqual(writes, []);
  }
  assert.equal((await api().call('POST', {}, { reminder: ID }, '')).code, 401);
});

test('the button sets and cancels a reminder, and never claims one that was not saved', async () => {
  const calls = [];
  const signups = [];
  let refuse = false;
  const fetch = async (url, options = {}) => {
    calls.push([options.method || 'GET', url]);
    const data = refuse ? { success: false, error: 'Reminder Not Saved. Please Try Again.' }
      : options.method === 'POST' ? { success: true, reminding: true, sends_at: '2099-01-01T00:00:00Z', push: true }
        : options.method === 'DELETE' ? { success: true, reminding: false } : { success: true, reminders: [] };
    return { ok: !refuse, json: async () => data };
  };
  const window = { location: { pathname: '/hub/daily-tournaments', search: '' } };
  const mount = async (user, tournament) => {
    const { TournamentReminderButton } = load('src/components/poker-near-me/TournamentValueBadges.jsx', {
      react: React, 'tournamentValue.mjs': value, authUtils: { getAuthUserId: () => user, getFreshAccessToken: async () => 'token' }, quickSignup: { openQuickSignup: (detail) => signups.push(detail) },
    }, { fetch, window });
    let tree;
    await renderer.act(async () => { tree = renderer.create(React.createElement(TournamentReminderButton, { tournament })); });
    return tree;
  };
  const future = event({ event_date: '2099-01-05' });
  const tree = await mount('me', future);
  const button = () => tree.root.findByType('button');
  assert.equal(button().props.children, 'Remind Me');
  await renderer.act(async () => { await button().props.onClick(); });
  assert.equal(button().props.children, 'Reminder On');
  await renderer.act(async () => { await button().props.onClick(); });
  assert.equal(button().props.children, 'Remind Me');
  refuse = true;
  await renderer.act(async () => { await button().props.onClick(); });
  assert.equal(button().props.children, 'Remind Me');
  assert.match(tree.root.findByProps({ role: 'status' }).children.join(''), /Not Saved/);
  assert.deepEqual(calls.map(([method]) => method), ['GET', 'POST', 'DELETE', 'POST']);

  // A guest sees the same button, and is asked to join by tapping it.
  const guest = (await mount(null, future)).root.findByType('button');
  assert.equal(guest.props.children, 'Remind Me');
  guest.props.onClick();
  assert.equal(signups[0].redirectPath, '/hub/daily-tournaments');
  assert.equal(calls.length, 4, 'nothing is sent for a guest');
  for (const gone of [event({ event_date: '2020-01-05' }), event({ id: 'charity_4', event_date: '2099-01-05' }), event({ event_date: null })]) {
    assert.equal((await mount('me', gone)).toJSON(), null);
  }
});

test('players can reach it wherever a dated tournament is listed', () => {
  for (const file of ['pages/hub/daily-tournaments.js', 'src/components/poker-near-me/DailyTournamentsTabPanel.jsx', 'pages/hub/venues/[id].js']) {
    assert.match(read(file), /<TournamentReminderButton key=\{t\.id\} tournament=\{t\}/, file);
  }
});
