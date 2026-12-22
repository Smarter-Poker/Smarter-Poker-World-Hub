// LAW (2026-12-18): a host downloads only the manage tab they open.
//
// The manage page was one 1,911-line file. Its heavy children were already
// separate downloads, but all eight tabs, the member row, the schedule form
// and every request handler still arrived on first load, and the tournament
// form's download started on every visit whether or not it was opened. A
// download that failed with no signal also reloaded the whole site, because
// next/dynamic leaves the failure as an unhandled rejection.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { MANAGE_PAGE, MANAGE_DIR, manageParts } from './helpers/home-game-manage-source.mjs';

const require = createRequire(import.meta.url);
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const page = read(MANAGE_PAGE);

const TABS = { night: 'GameDesk', events: 'EventsTab', tournaments: 'TournamentsTab', planner: 'HomePlanner',
  members: 'MembersTab', saves: 'AudienceTab', finances: 'FinancesTab', settings: 'SettingsTab' };
const DIALOGS = ['ScheduleEventModal', 'HostRosterPickerModal', 'HostCreateTableModal', 'TournamentEditModal', 'HomeAnnouncement'];

test('every tab in the bar is its own download, and so is every dialog', () => {
  const bar = [...page.matchAll(/\{ ?id: ?'(\w+)', ?label:/g)].map((m) => m[1]);
  assert.deepEqual(bar.sort(), Object.keys(TABS).sort(), 'a new tab is added to this law and to TAB_PARTS');
  const parts = page.slice(page.indexOf('const TAB_PARTS'), page.indexOf('};', page.indexOf('const TAB_PARTS')));
  for (const [id, name] of Object.entries(TABS)) {
    assert.match(page, new RegExp(`const ${name} = tabChunk\\(\\(\\) => import\\('[^']+/${name}'\\)\\);`), name);
    assert.match(parts, new RegExp(`\\b${id}: ${name}\\b`), `${id} is fetched early when a link opens it`);
    assert.match(page, new RegExp(`activeTab ?=== ?'${id}' && (?:isGroupStaff && )?\\(?\\s*<${name}\\b`), `${name} renders only on its tab`);
  }
  for (const name of DIALOGS) assert.match(page, new RegExp(`const ${name} = dialogChunk\\(\\(\\) => import\\('[^']+/${name}'\\)\\);`), name);
  assert.match(page, /\{scheduleOpened\.current && <ScheduleEventModal/, 'downloaded when first opened, then kept so typed text survives');
  assert.match(page, /\{tournamentModal\.open && <TournamentEditModal/);
  assert.match(read(MANAGE_DIR + 'EventsTab.jsx'), /const HomeGameLineup = tabChunk\(\(\) => import\('\.\.\/HomeGameLineup'\)\);/);
});

test('the first load stays inside its budget', () => {
  // Static imports are the first load. Each new one is a decision, not a habit.
  const statics = [...page.matchAll(/^import .* from '([^']+)';/gm)].map((m) => m[1].replace(/^(\.\.\/)+/, ''));
  assert.deepEqual(statics.sort(), [
    'lucide-react', 'next/router', 'react',
    'src/components/commander/CommanderPageShell', 'src/components/home-games/HomeGameManagement.module.css',
    'src/components/home-games/manage/tabChunk',
    'src/components/poker-near-me/CasinoActionDialog', 'src/components/seo/SEOHead',
    'src/hooks/useTrainingBus', 'src/lib/authUtils', 'src/lib/home-games/hostConsole.mjs', 'src/lib/home-games/urls', 'src/lib/supabase', 'src/stores/toastStore',
  ]);
  // The site mounts ToastContainer, which listens only to the Hub store.
  for (const file of [MANAGE_PAGE, ...manageParts()]) assert.doesNotMatch(read(file), /from 'react-hot-toast'/);
  const lines = page.split('\n').length;
  assert.ok(lines <= 560, `the page is ${lines} lines; move tab code into ${MANAGE_DIR}`);
  for (const file of manageParts()) {
    const n = read(file).split('\n').length;
    assert.ok(n <= 450, `${file} is ${n} lines`);
  }
  // The loader is on the first load, so it may not import a tab or its data layer.
  const loader = [...read(MANAGE_DIR + 'tabChunk.jsx').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(loader.sort(), ['lucide-react', 'next/dynamic', 'react']);
});

test('state that must survive a tab switch is held by the page', () => {
  for (const name of ['group', 'stale', 'expandedEventId', 'eventRsvps', 'processingEscrow', 'deleteError', 'activeTab']) {
    assert.match(page, new RegExp(`const \\[${name}, set`), name);
  }
  assert.match(read(MANAGE_DIR + 'SettingsTab.jsx'), /onChange=\{\(e\) => setGroup\(prev => \(\{ \.\.\.prev, description: e\.target\.value \}\)\)\}/);
  assert.doesNotMatch(read(MANAGE_DIR + 'FinancesTab.jsx'), /useState/, 'an escrow refund in flight outlives the tab');
});

function loadChunk() {
  const React = require('react');
  const dynamicCalls = [];
  const code = require('typescript').transpileModule(read(MANAGE_DIR + 'tabChunk.jsx'), { compilerOptions: { jsx: 2, module: 1, target: 9, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  const listeners = new Map();
  const window = { addEventListener: (n, f) => listeners.set(n, f), removeEventListener: (n, f) => { if (listeners.get(n) === f) listeners.delete(n); }, location: { reload() { window.reloads += 1; } }, reloads: 0 };
  const navigator = { onLine: false };
  vm.runInNewContext(code, { module, exports: module.exports, window, navigator, React, require(name) {
    if (name === 'next/dynamic') return { default: (load, options) => { dynamicCalls.push({ load, options }); return () => null; }, __esModule: true };
    if (name === 'lucide-react') return { Loader2: () => null, RefreshCw: () => null };
    return require(name);
  } });
  return { ...module.exports, React, dynamicCalls, listeners, window, navigator };
}
const text = (node) => (typeof node === 'string' ? node : (node?.children || []).map(text).join(' '));

test('a failed download never rejects, so the site-wide reload does not fire', async () => {
  const kit = loadChunk();
  kit.tabChunk(() => Promise.reject(new Error('Loading chunk 7 failed')));
  const [{ load, options }] = kit.dynamicCalls;
  assert.equal(options.ssr, false);
  assert.equal(options.loading, kit.PartLoading);
  assert.equal(typeof (await load()).default, 'function');
  kit.tabChunk(() => Promise.reject(new Error('offline'))).preload();
  await new Promise((r) => setImmediate(r)); // an unhandled rejection would fail this test
});

test('with no signal a tab offers Try Again, retries on reconnect, and keeps its props', async () => {
  const kit = loadChunk();
  const { act, create } = require('react-test-renderer');
  const h = kit.React.createElement;
  let online = false, calls = 0;
  const Part = kit.retryable(async () => { calls += 1; if (!online) throw new Error('Loading chunk 7 failed'); return { default: ({ who }) => h('p', null, 'Opened For ' + who) }; });
  let view;
  await act(async () => { view = create(h(Part, { who: 'Dan' })); });
  assert.match(text(view.toJSON()), /This Part Did Not Load/);
  assert.equal(view.root.findByProps({ role: 'alert' }).type, 'p');
  await act(async () => { await view.root.findByType('button').props.onClick(); });
  assert.equal(calls, 1);
  assert.doesNotMatch(text(view.toJSON()), /Reload Page/, 'a reload with no signal would lose the console');
  online = true;
  await act(async () => { await kit.listeners.get('online')(); });
  assert.match(text(view.toJSON()), /Opened For Dan/);
  assert.equal(kit.listeners.has('online'), false);
  // Leaving and returning does not ask again.
  await act(async () => { view.unmount(); });
  await act(async () => { view = create(h(Part, { who: 'Ann' })); });
  assert.match(text(view.toJSON()), /Opened For Ann/);
  assert.equal(kit.window.reloads, 0);
});

test('a part that still fails with a signal offers a page reload, pressed by the host', async () => {
  const kit = loadChunk();
  kit.navigator.onLine = true;
  const { act, create } = require('react-test-renderer');
  const Part = kit.retryable(async () => { throw new Error('404'); });
  let view;
  await act(async () => { view = create(kit.React.createElement(Part)); });
  await act(async () => { await view.root.findByType('button').props.onClick(); });
  const buttons = view.root.findAllByType('button');
  assert.equal(buttons[1].props.children, 'Reload Page');
  assert.equal(kit.window.reloads, 0);
  buttons[1].props.onClick();
  assert.equal(kit.window.reloads, 1);
});

test('HomePlanner still exports planner for its existing importers', () => {
  assert.match(read('src/components/home-games/HomePlanner.jsx'), /import \{planner\} from '\.\.\/\.\.\/lib\/home-games\/plannerRpc';\nexport \{planner\};/);
  assert.match(read(MANAGE_DIR + 'ScheduleEventModal.jsx'), /import \{ planner \} from '\.\.\/\.\.\/\.\.\/lib\/home-games\/plannerRpc';/);
});
