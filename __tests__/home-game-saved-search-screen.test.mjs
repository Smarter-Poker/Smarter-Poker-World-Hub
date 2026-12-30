// Saved searches on the account (2026-12-22): the client store, the one-time
// move from device storage, and the real SavedHomeSearch screen rendered with
// a database double: the opt-in switch, the location notice at the moment of
// opt-in, the paused state, and a search opened from an alert link.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { asJsonb } from './helpers/jsonb.mjs';
import * as matcher from '../src/lib/home-games/savedSearchMatch.mjs';
import * as store from '../src/lib/home-games/savedSearchStore.mjs';
import * as switches from '../src/lib/home-games/featureSwitches.mjs';
import * as amenityFilters from '../src/lib/home-games/amenityFilters.mjs';
import * as listingOptions from '../src/lib/home-games/listingOptions.mjs';

const nodeRequire = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const value = (over = {}) => ({ search: '', sortBy: 'default', prefs: {},
  filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL' }, ...over });
const radiusValue = value({ filters: { radius: 25, gameType: 'all', format: 'all', selectedState: 'all' } });
const row = (over = {}) => ({ id: 's1', name: 'Illinois Games', value: value(), seen: [], alerts: false, hasLocation: false, alertedAt: null, ...over });

// A database double that answers each function the way the installed ones do.
function account(initial = [], { paused = false } = {}) {
  const state = { searches: initial.map((s) => ({ ...s })), paused, calls: [], fail: null };
  const list = (extra = {}) => ({ data: { limit: 8, alertsPaused: state.paused, searches: state.searches.map((s) => ({ ...s, value: asJsonb(s.value) })), ...extra }, error: null });
  const refuse = (message, code = 'P0001') => ({ data: null, error: { code, message } });
  return { state, db: { rpc: async (name, args) => {
    state.calls.push([name, args]);
    if (state.fail === name) return refuse('connection failure', '08006');
    const find = (id) => state.searches.find((s) => s.id === id);
    switch (name) {
      case 'hg_my_saved_searches': return list();
      case 'hg_save_search': {
        const old = state.searches.find((s) => s.name === args.p_name);
        if (!old && state.searches.length >= 8) return refuse('SAVED_SEARCH_LIMIT');
        if (old) Object.assign(old, { value: args.p_value, seen: args.p_seen });
        else state.searches.unshift(row({ id: 's' + (state.searches.length + 1), name: args.p_name, value: args.p_value, seen: args.p_seen }));
        return list();
      }
      case 'hg_import_saved_searches': {
        let imported = 0;
        for (const item of args.p_items) {
          if (state.searches.length >= 8 || state.searches.some((s) => s.name === item.name)) continue;
          state.searches.push(row({ id: 'i' + imported, name: item.name, value: item.value, seen: item.events })); imported += 1;
        }
        const answer = list({ imported });
        await state.hold;
        return answer;
      }
      case 'hg_remove_saved_search': state.searches = state.searches.filter((s) => s.id !== args.p_id); return list();
      case 'hg_mark_saved_search_seen': { const s = find(args.p_id); if (!s) return refuse('SAVED_SEARCH_NOT_FOUND', 'P0002');
        s.seen = [...new Set([...args.p_seen, ...s.seen])]; return list(); }
      case 'hg_set_saved_search_alerts': { const s = find(args.p_id); if (!s) return refuse('SAVED_SEARCH_NOT_FOUND', 'P0002');
        if (args.p_on && matcher.searchUsesLocation(s.value) && (args.p_lat == null || args.p_lng == null)) return refuse('LOCATION_REQUIRED');
        s.alerts = args.p_on; s.hasLocation = args.p_on && matcher.searchUsesLocation(s.value); return list(); }
      default: throw new Error('Unexpected RPC ' + name);
    }
  } } };
}
function deviceStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test('every request goes through the session with the contract parameters, and never names a user', async () => {
  const { db, state } = account([row()]);
  await store.listSavedSearches(db);
  await store.saveSearch(db, '  Near Me ', radiusValue, ['a:1', 7, 'x'.repeat(201)]);
  await store.markSavedSearchSeen(db, 's1', ['b:2']);
  await store.removeSavedSearch(db, 's1');
  assert.deepEqual(state.calls, [
    ['hg_my_saved_searches', undefined],
    ['hg_save_search', { p_name: 'Near Me', p_value: radiusValue, p_seen: ['a:1'] }],
    ['hg_mark_saved_search_seen', { p_id: 's1', p_seen: ['b:2'] }],
    ['hg_remove_saved_search', { p_id: 's1' }],
  ]);
  assert.ok(state.calls.every(([, args]) => !args || !Object.keys(args).some((k) => /user/.test(k))));
});

test('a location is sent only when alerts are turned on for a radius search, and only as a coarse point', async () => {
  const { db, state } = account([row(), row({ id: 's2', name: 'Near Me', value: radiusValue })]);
  const here = { lat: 41.878113, lng: -87.629799 };
  const [state1, near] = (await store.listSavedSearches(db)).searches;
  await store.setSavedSearchAlerts(db, state1, true, here);
  await store.setSavedSearchAlerts(db, near, true, here);
  await store.setSavedSearchAlerts(db, near, false, here);
  await assert.rejects(store.setSavedSearchAlerts(db, near, true, null), (error) => error.message === 'LOCATION_REQUIRED');
  assert.deepEqual(state.calls.slice(1).map(([, a]) => a), [
    { p_id: 's1', p_on: true, p_lat: null, p_lng: null },
    { p_id: 's2', p_on: true, p_lat: 41.88, p_lng: -87.63 },
    { p_id: 's2', p_on: false, p_lat: null, p_lng: null },
    { p_id: 's2', p_on: true, p_lat: null, p_lng: null },
  ]);
});

test('a refusal has words, an unreadable answer is an error, and nothing is shown as an empty list by mistake', async () => {
  for (const [code, words] of [['SAVED_SEARCH_LIMIT', /Remove A Search Before Saving Another/], ['LOCATION_REQUIRED', /A State Or City Search Can Be Alerted Without Location/],
    ['SAVED_SEARCH_ALERT_UNAVAILABLE', /Friends Attending And Playing Now/], ['SAVED_SEARCH_NOT_FOUND', /No Longer Saved/], ['AUTH_REQUIRED', /Sign In/]])
    assert.match(store.savedSearchError({ code: 'P0001', message: code }), words);
  assert.equal(store.savedSearchError({ code: '08006', message: 'connection to 10.0.0.3 failed' }), 'Saved Searches Are Unavailable Right Now. Try Again.', 'a raw database message is never shown');
  assert.throws(() => store.readSavedSearches(null), /Unreadable/);
  assert.throws(() => store.readSavedSearches({ searches: 'x' }), /Unreadable/);
  const read1 = store.readSavedSearches({ searches: [row(), { id: 's9', name: 'Bad', value: { search: 1 } }, row({ id: 's2', seen: ['a', 3], alerts: 'yes' })], alertsPaused: true });
  assert.deepEqual(read1.searches.map((s) => [s.id, s.seen, s.alerts]), [['s1', [], false], ['s2', ['a'], false]]);
  assert.equal(read1.alertsPaused, true);
  await assert.rejects(store.listSavedSearches({ rpc: async () => ({ data: null, error: { message: 'down' } }) }));
});

test('searches a device kept are moved to the account once, and the device copy goes only after the account confirmed', async () => {
  const key = store.deviceSearchKey('ann');
  assert.equal(key, 'pnm.home.saved.v1.ann');
  const kept = [{ name: 'From Device', value: value(), events: ['d:1'] }, { name: 'Illinois Games', value: value({ search: 'Other' }), events: [] },
    { name: 'Broken', value: { search: 1 }, events: [] }, { name: 'No Events', value: value() }];
  assert.deepEqual(store.deviceSearches(JSON.stringify(kept)).map((s) => s.name), ['From Device', 'Illinois Games']);
  assert.deepEqual(store.deviceSearches('not json'), []);
  assert.deepEqual(store.deviceSearches('{"a":1}'), []);
  // Nothing on the device: no request at all.
  const empty = account([row()]);
  assert.equal(await store.importDeviceSearches(empty.db, deviceStorage(), 'ann'), null);
  assert.equal(empty.state.calls.length, 0);
  // A failed import keeps the device copy for the next visit.
  const failing = account([row()]); failing.state.fail = 'hg_import_saved_searches';
  const storage = deviceStorage({ [key]: JSON.stringify(kept) });
  await assert.rejects(store.importDeviceSearches(failing.db, storage, 'ann'));
  assert.equal(storage.map.has(key), true, 'nothing is lost');
  // The import: a name already on the account wins, and the device copy is removed.
  const { db, state } = account([row()]);
  const moved = await store.importDeviceSearches(db, storage, 'ann');
  assert.equal(moved.imported, 1);
  assert.deepEqual(state.searches.map((s) => [s.name, s.value.search]), [['Illinois Games', ''], ['From Device', '']]);
  assert.equal(storage.map.has(key), false);
  assert.equal(await store.importDeviceSearches(db, storage, 'ann'), null, 'imported once');
  // Unreadable device data is cleared without a request, and a blocked storage is not an error.
  const junk = deviceStorage({ [key]: 'not json' }); const quiet = account();
  assert.equal(await store.importDeviceSearches(quiet.db, junk, 'ann'), null);
  assert.equal(quiet.state.calls.length, 0); assert.equal(junk.map.has(key), false);
  assert.equal(await store.importDeviceSearches(quiet.db, { getItem() { throw new Error('blocked'); } }, 'ann'), null);
});

// ---- the real screen -------------------------------------------------------
function screen({ searches = [], paused = false, device = {}, props = {} } = {}) {
  const React = nodeRequire('react');
  const renderer = nodeRequire('react-test-renderer');
  const compiled = nodeRequire('typescript').transpileModule(read('src/components/home-games/NightDirectory.jsx'), {
    compilerOptions: { jsx: 2, module: 1, target: 7, esModuleInterop: true }, fileName: 'NightDirectory.jsx',
  }).outputText;
  const { db, state } = account(searches, { paused });
  const storage = deviceStorage(device);
  const restored = [];
  const module = { exports: {} };
  const pass = (tag) => ({ children, as, variant, icon, label, ...rest }) => React.createElement(as || tag, rest, label ? React.createElement('span', null, label) : null, children);
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, Promise, JSON, Set, localStorage: storage,
    require(specifier) {
      if (specifier === 'react') return React;
      if (specifier.endsWith('/savedSearchMatch.mjs')) return matcher;
      if (specifier.endsWith('/savedSearchStore.mjs')) return store;
      if (specifier.endsWith('/featureSwitches.mjs')) return switches;
      if (specifier.endsWith('/amenityFilters.mjs')) return amenityFilters;
      if (specifier.endsWith('/listingOptions.mjs')) return listingOptions;
      if (specifier.endsWith('/viewerHeaders.mjs')) return { viewerHeaders: (base) => base };
      if (specifier.endsWith('/inBatches.mjs')) return { idBatches: (ids) => [ids] };
      if (specifier.endsWith('/VerifiedHostBadge')) return { __esModule: true, default: () => null };
      if (specifier.endsWith('/LobbyPodConsole')) return { LobbyPodAction: pass('button'), LobbyPodPanel: pass('section'), LobbyPodField: pass('label') };
      if (specifier.endsWith('/lib/supabase')) return { supabase: db };
      if (specifier.endsWith('/lib/authUtils')) return { getAuthUserId: () => 'ann' };
      throw new Error('Unexpected import in NightDirectory: ' + specifier);
    },
  }, { filename: 'NightDirectory.jsx' });
  const { SavedHomeSearch } = module.exports;
  let tree;
  const settle = async () => { for (let i = 0; i < 6; i += 1) await renderer.act(async () => { await new Promise((done) => setImmediate(done)); }); };
  const base = { userId: 'ann', value: value(), rows: [], loading: false, restore: (v) => restored.push(v), location: null, openId: null, ...props };
  const text = (node) => typeof node === 'string' ? node : (node.children || []).map(text).join('');
  return {
    state, storage, restored,
    async mount() { await renderer.act(async () => { tree = renderer.create(React.createElement(SavedHomeSearch, base)); }); await settle(); },
    /** The first panel is replaced after the account took its searches and before it could report. */
    async rebuiltWhileMoving() {
      let answer;
      state.hold = new Promise((done) => { answer = done; });
      await this.mount();
      assert.equal(this.calls('hg_import_saved_searches').length, 1, 'the move has begun');
      await renderer.act(async () => { tree.unmount(); });
      await this.mount();
      answer();
      await settle();
    },
    async update(next) { await renderer.act(async () => { tree.update(React.createElement(SavedHomeSearch, { ...base, ...next })); }); await settle(); },
    text() { return text(tree.toJSON()); },
    button(label) { return tree.root.findAll((n) => n.type === 'button' && (text({ children: n.children.map((c) => typeof c === 'string' ? c : c.props?.children ?? '') }) === label || n.props['aria-label'] === label))[0]; },
    async press(label) { const b = this.button(label); assert.ok(b, 'button ' + label); assert.notEqual(b.props.disabled, true, label + ' is enabled'); await renderer.act(async () => { b.props.onClick(); }); await settle(); },
    switchFor(name) { return tree.root.findAll((n) => n.type === 'input' && n.props.role === 'switch' && n.props['aria-label'] === 'Alert Me About New Matches For ' + name)[0]; },
    async toggle(name, on) { await renderer.act(async () => { this.switchFor(name).props.onChange({ target: { checked: on } }); }); await settle(); },
    async type(text1) { const input = tree.root.findAll((n) => n.type === 'input' && n.props.maxLength === 40)[0]; await renderer.act(async () => { input.props.onChange({ target: { value: text1 } }); }); },
    calls(name) { return state.calls.filter(([n]) => n === name).map(([, a]) => a); },
    unmount() { renderer.act(() => tree.unmount()); },
  };
}

// 2026-12-26: the browser gate lost this sentence on two unrelated pull requests.
// The panel had been rebuilt while the first load was still moving the searches.
test('a panel rebuilt while searches are moving still tells the player', async () => {
  const key = store.deviceSearchKey('ann');
  const ui = screen({ device: { [key]: JSON.stringify([{ name: 'From Device', value: value({ search: 'Joliet' }), events: [] }]) } });
  await ui.rebuiltWhileMoving();
  assert.match(ui.text(), /Saved Searches \(1\)/);
  assert.match(ui.text(), /Searches From This Device Were Moved To Your Account\./);
  assert.equal(ui.storage.map.has(key), false);
  ui.unmount();
  await ui.mount();
  assert.doesNotMatch(ui.text(), /Were Moved To Your Account/, 'told once');
  ui.unmount();
});

test('the screen reads the account, moves device searches once and says they follow the player', async () => {
  const key = store.deviceSearchKey('ann');
  const ui = screen({ searches: [row()], device: { [key]: JSON.stringify([{ name: 'From Device', value: value({ search: 'Joliet' }), events: [] }]) } });
  await ui.mount();
  assert.match(ui.text(), /Saved Searches \(2\)/);
  assert.match(ui.text(), /Searches Are Saved To Your Account And Follow You To Every Device\./);
  assert.match(ui.text(), /Searches From This Device Were Moved To Your Account\./);
  assert.doesNotMatch(ui.text(), /Stay On This Device/);
  assert.equal(ui.storage.map.has(key), false);
  assert.ok(ui.switchFor('Illinois Games') && ui.switchFor('From Device'), 'every search has its own alert switch');
  assert.equal(ui.switchFor('From Device').props.checked, false, 'off by default');
  ui.unmount();
});

test('saving, updating at the limit, removing and Mark Seen all go to the account', async () => {
  const ui = screen({ searches: [row({ seen: ['g1:2027-01-08:19:00:00:true'] })],
    props: { rows: [{ id: 'g1', next_game_date: '2027-01-08', next_game_time: '19:00:00', next_game_seats_left: 2 },
      { id: 'g2', next_game_date: '2027-01-09', next_game_time: '18:00:00', next_game_seats_left: 0 }] } });
  await ui.mount();
  assert.match(ui.text(), /1 New Or Updated Matches/, 'the saved search that equals the current filters is compared with what was seen');
  await ui.press('Mark Seen');
  assert.deepEqual(ui.calls('hg_mark_saved_search_seen'), [{ p_id: 's1', p_seen: ['g1:2027-01-08:19:00:00:true', 'g2:2027-01-09:18:00:00:false'] }]);
  assert.doesNotMatch(ui.text(), /New Or Updated Matches/);
  await ui.type('Weekend');
  await ui.press('Save Search');
  assert.equal(ui.calls('hg_save_search')[0].p_name, 'Weekend');
  assert.match(ui.text(), /Saved Searches \(2\)/);
  assert.match(ui.text(), /Saved Searches Updated On Your Account\./);
  await ui.press('Remove Weekend');
  assert.match(ui.text(), /Saved Searches \(1\)/);
  // A refusal is shown in words and the list is left as the account has it.
  ui.state.fail = 'hg_save_search';
  await ui.type('Another'); await ui.press('Save Search');
  assert.match(ui.text(), /Saved Searches Are Unavailable Right Now\. Try Again\./);
  assert.match(ui.text(), /Saved Searches \(1\)/);
  ui.unmount();
});

test('the banner follows the search on the screen, whatever order the account returns its keys in', async () => {
  // The object the page builds, key for key (pages/hub/home-games.js).
  const onScreen = { filters: { radius: '25', gameType: 'all', format: 'all', selectedState: 'all' }, search: '', sortBy: 'default', prefs: { open: false } };
  const rows = [{ id: 'g1', next_game_date: '2027-01-08', next_game_time: '19:00:00', next_game_seats_left: 2 }];
  const ui = screen({ searches: [row({ id: 's2', name: 'Near Me', value: radiusValue })], props: { value: onScreen, rows } });
  await ui.mount();
  assert.match(ui.text(), /1 New Or Updated Matches/);
  await ui.update({ value: { ...onScreen, search: 'Joliet' }, rows });
  assert.doesNotMatch(ui.text(), /New Or Updated Matches/, 'another search is not this one');
  ui.unmount();
});

test('a first load that failed offers a Try Again that works', async () => {
  const ui = screen({ searches: [row()] });
  ui.state.fail = 'hg_my_saved_searches';
  await ui.mount();
  assert.match(ui.text(), /Saved Searches Are Unavailable Right Now\. Try Again\./);
  assert.ok(ui.button('Try Again'), 'the words come with a button');
  await ui.press('Try Again');
  assert.ok(ui.button('Try Again'), 'still down: still offered');
  ui.state.fail = null;
  await ui.press('Try Again');
  assert.match(ui.text(), /Saved Searches \(1\)/);
  assert.equal(ui.button('Try Again'), undefined);
  assert.doesNotMatch(ui.text(), /Unavailable/);
  await ui.type('Weekend');
  await ui.press('Save Search');
  assert.match(ui.text(), /Saved Searches \(2\)/, 'the controls work again');
  ui.unmount();
});

test('a state search is alerted at once; a radius search states what is stored before anything is sent', async () => {
  const here = { lat: 41.878113, lng: -87.629799 };
  const ui = screen({ searches: [row(), row({ id: 's2', name: 'Near Me', value: radiusValue })], props: { location: here } });
  await ui.mount();
  await ui.toggle('Illinois Games', true);
  assert.deepEqual(ui.calls('hg_set_saved_search_alerts'), [{ p_id: 's1', p_on: true, p_lat: null, p_lng: null }]);
  assert.equal(ui.switchFor('Illinois Games').props.checked, true);
  assert.match(ui.text(), /You Will Be Alerted About New Matches With An Open Seat\./);
  // The radius search: the notice first, nothing sent.
  await ui.toggle('Near Me', true);
  assert.equal(ui.calls('hg_set_saved_search_alerts').length, 1, 'nothing is stored before the player confirms');
  assert.match(ui.text(), /An Approximate Location, Rounded To About One Mile, Will Be Stored With This Search\. It Is Deleted When You Turn Alerts Off Or Remove The Search\./);
  await ui.press('Cancel');
  assert.equal(ui.calls('hg_set_saved_search_alerts').length, 1);
  assert.equal(ui.switchFor('Near Me').props.checked, false);
  await ui.toggle('Near Me', true);
  await ui.press('Store Approximate Location And Alert Me');
  assert.deepEqual(ui.calls('hg_set_saved_search_alerts')[1], { p_id: 's2', p_on: true, p_lat: 41.88, p_lng: -87.63 }, 'two decimals only');
  assert.match(ui.text(), /Alerts For This Search Use An Approximate Location Stored With It\. Turning Alerts Off Deletes It\./);
  await ui.toggle('Near Me', false);
  assert.deepEqual(ui.calls('hg_set_saved_search_alerts')[2], { p_id: 's2', p_on: false, p_lat: null, p_lng: null });
  assert.match(ui.text(), /Alerts Are Off For This Search And Its Approximate Location Was Deleted\./);
  ui.unmount();
});

test('with no location a radius search explains itself; personal filters cannot be alerted', async () => {
  const ui = screen({ searches: [row({ id: 's2', name: 'Near Me', value: radiusValue }), row({ id: 's3', name: 'With Friends', value: value({ prefs: { friends: true } }) })] });
  await ui.mount();
  await ui.toggle('Near Me', true);
  assert.match(ui.text(), /Enable Location To Alert On A Radius Search\. A State Or City Search Can Be Alerted Without Location\./);
  await ui.toggle('With Friends', true);
  assert.match(ui.text(), /Friends Attending And Playing Now Filters Cannot Be Alerted\./);
  assert.equal(ui.calls('hg_set_saved_search_alerts').length, 0);
  ui.unmount();
});

test('paused: the screen says so, alerts cannot be turned on, and saving still works', async () => {
  const ui = screen({ searches: [row(), row({ id: 's2', name: 'Already On', alerts: true })], paused: true });
  await ui.mount();
  assert.match(ui.text(), /Saved Search Alerts Is Paused Right Now\. Try Again Later\./);
  assert.equal(ui.switchFor('Illinois Games').props.disabled, true);
  assert.equal(ui.switchFor('Already On').props.disabled, false, 'a player can still turn alerts off');
  await ui.type('Saved While Paused'); await ui.press('Save Search');
  assert.match(ui.text(), /Saved Searches \(3\)/);
  ui.unmount();
});

test('an alert link opens its search once; a search that is gone says so', async () => {
  const ui = screen({ searches: [row(), row({ id: 's2', name: 'Near Me', value: radiusValue })], props: { openId: 's2' } });
  await ui.mount();
  assert.deepEqual(ui.restored, [radiusValue]);
  await ui.update({ openId: 's2', rows: [] });
  assert.equal(ui.restored.length, 1, 'restored once');
  ui.unmount();
  const gone = screen({ searches: [row()], props: { openId: 'missing' } });
  await gone.mount();
  assert.deepEqual(gone.restored, []);
  assert.match(gone.text(), /That Search Is No Longer Saved\./);
  gone.unmount();
});

test('the directory page hands the screen its location and the search an alert link names', () => {
  const page = read('pages/hub/home-games.js');
  assert.match(page, /<SavedHomeSearch key=\{userId\} userId=\{userId\}[\s\S]{0,400}location=\{userLocation\}\s*openId=\{typeof router\?\.query\?\.saved === 'string' \? router\.query\.saved : null\}/);
});
