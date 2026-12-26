import assert from 'node:assert/strict';
import test from 'node:test';
import { readHubPreferences, saveHubPreferences } from '../src/lib/hub/preferencesSync.mjs';
import { EMPTY_SHORTCUTS, readAccountChoices, readShortcuts, togglePin, withPlace, writeShortcuts } from '../src/lib/hub/shortcuts.mjs';
import { changeShortcuts, syncFromAccount } from '../src/lib/hub/shortcutsAccount.mjs';

/** One account on the server. `offline` fails every call; `during` runs inside a save. */
function server(preferences = {}) {
  const account = { preferences, saves: 0, offline: false, during: null };
  account.db = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (account.offline
      ? { data: null, error: new Error('offline') } : { data: { hub_preferences: structuredClone(account.preferences) }, error: null }) }) }) }),
    rpc: async (_name, { p_preferences }) => {
      const during = account.during;
      account.during = null;
      await during?.();
      if (account.offline) return { error: new Error('offline') };
      account.preferences = structuredClone(p_preferences);
      account.saves += 1;
      return { error: null };
    },
  };
  account.pins = () => account.preferences.shortcuts?.pins;
  return account;
}
/** One device's storage. `room` is how many characters a value may hold. */
function device() {
  const data = new Map();
  return { data, room: Infinity, getItem: key => data.get(key) ?? null, setItem(key, value) {
    if (value.length > this.room) throw new Error('QuotaExceededError');
    data.set(key, value);
  } };
}
const pin = id => all => togglePin(all, id);
let count = 0;
const player = () => 'player-' + ++count;

test('storage that takes a small record and refuses a large one never loses the account its pins', async () => {
  const me = player();
  const site = server();
  const phone = device();
  for (const id of ['news', 'trivia']) await changeShortcuts(site.db, me, pin(id), phone);
  // Room for a list of pins, not for the pins with their names.
  const page = n => ({ id: `page:00000000-0000-4000-8000-00000000000${n}`, name: 'A Page With A Long Name' });
  phone.room = Math.max(...[...phone.data.values()].map(text => text.length)) + 20;
  const { ok, kept } = await changeShortcuts(site.db, me, all => togglePin(withPlace(all, page(1)), page(1).id), phone);
  assert.deepEqual([ok, kept.pins.length, site.pins().length], [true, 3, 3]);
  // The page opens again: whatever is stored must still agree with itself.
  const stored = JSON.parse([...phone.data.values()][0]);
  assert.deepEqual([phone.data.size, stored.pins], [1, stored.account.pins], 'one record, whole or not at all');
  const later = player();
  const again = device();
  again.data.set([...phone.data.keys()][0].replace(me, later), JSON.stringify(stored));
  await syncFromAccount(site.db, later, undefined, again);
  assert.equal(readShortcuts(later, again).pins.length, 3);
  assert.equal(site.pins().length, 3, 'nothing was taken off the account');
});

test('two devices share one account, each adding and removing', async () => {
  const me = player();
  const site = server({ language: 'es' });
  const [phone, tablet] = [device(), device()];
  await changeShortcuts(site.db, me, pin('news'), phone);
  await syncFromAccount(site.db, me, undefined, tablet);
  await changeShortcuts(site.db, me, pin('trivia'), tablet);
  await changeShortcuts(site.db, me, pin('training'), phone);
  assert.deepEqual(site.pins(), ['news', 'trivia', 'training']);
  await changeShortcuts(site.db, me, pin('news'), tablet);
  await syncFromAccount(site.db, me, undefined, phone);
  assert.deepEqual([site.pins(), readShortcuts(me, phone).pins], [['trivia', 'training'], ['trivia', 'training']]);
  assert.equal(site.preferences.language, 'es', 'other choices are untouched');
});

test('a read that failed changes nothing, and what was never sent goes on the next visit', async () => {
  const me = player();
  const site = server();
  const phone = device();
  await changeShortcuts(site.db, me, pin('news'), phone);
  site.offline = true;
  const { ok, kept } = await changeShortcuts(site.db, me, pin('trivia'), phone);
  assert.deepEqual([ok, kept.pins], [false, ['news', 'trivia']]);
  await syncFromAccount(site.db, me, undefined, phone);
  assert.deepEqual([readShortcuts(me, phone).pins, site.pins()], [['news', 'trivia'], ['news']]);
  site.offline = false;
  await syncFromAccount(site.db, me, undefined, phone);
  assert.deepEqual(site.pins(), ['news', 'trivia']);
});

test('a choice made while another is saving is kept', async () => {
  const me = player();
  const site = server();
  const phone = device();
  site.during = () => { writeShortcuts(me, pin('trivia')(readShortcuts(me, phone)), phone); };
  await changeShortcuts(site.db, me, pin('news'), phone);
  assert.deepEqual(readShortcuts(me, phone).pins, ['news', 'trivia']);
  await syncFromAccount(site.db, me, undefined, phone);
  assert.deepEqual(site.pins(), ['news', 'trivia']);
});

test('a row another device filled says what stayed, and an account left behind learns nothing', async () => {
  const me = player();
  const site = server({ shortcuts: { ...EMPTY_SHORTCUTS, pins: ['news', 'trivia', 'training', 'messenger'] } });
  const phone = device();
  writeShortcuts(me, EMPTY_SHORTCUTS, phone, EMPTY_SHORTCUTS);
  const { ok, kept } = await changeShortcuts(site.db, me, pin('tournaments'), phone);
  assert.deepEqual([ok, kept.pins], [true, ['news', 'trivia', 'training', 'messenger']]);
  const next = player();
  await syncFromAccount(site.db, next, () => false, phone);
  assert.deepEqual([readShortcuts(next, phone), readAccountChoices(next, phone)], [EMPTY_SHORTCUTS, null]);
});

test('two tabs take turns, and a tab put to sleep never blocks the others for good', async t => {
  const order = [];
  let held = Promise.resolve();
  const locks = { request: (_name, _options, run) => { const task = held.then(run); held = task.catch(() => {}); return task; } };
  const nav = value => Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => (before ? Object.defineProperty(globalThis, 'navigator', before) : delete globalThis.navigator));
  nav({ locks });
  const site = server();
  const otherTab = locks.request('', {}, async () => { await new Promise(done => setTimeout(done, 20)); order.push('other tab'); });
  await saveHubPreferences(site.db, 'x', { a: 1 }, () => order.push('this tab'));
  await otherTab;
  assert.deepEqual(order, ['other tab', 'this tab']);
  // Never granted: the wait ends and the save still happens, once.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  nav({ locks: { request: (_name, { signal }) => new Promise((_done, fail) => signal.addEventListener('abort', () => fail(signal.reason))) } });
  const saving = saveHubPreferences(site.db, 'x', { b: 2 });
  await new Promise(done => setImmediate(done));
  t.mock.timers.tick(5000);
  assert.equal((await saving).ok, true);
  assert.deepEqual([site.preferences, site.saves], [{ a: 1, b: 2 }, 2]);
  nav({ locks: { request: async (_name, _options, run) => run() } });
  assert.equal((await readHubPreferences(site.db, 'x')).b, 2);
});
