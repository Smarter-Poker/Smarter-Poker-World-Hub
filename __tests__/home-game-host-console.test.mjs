// The host side of Home Games (audit, 2026-12-22): the real screens, rendered
// with their network replaced. HG_PRE=<an older checkout> runs the same cases
// against that tree, which is how each was shown to fail before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = process.env.HG_PRE || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
const h = React.createElement;

const GROUP = '11111111-1111-4111-8111-111111111111';
const DAY = 86400000;
const day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

const libs = { pnmToday: await import(pathToFileURL(path.join(root, 'src/lib/poker-near-me/pnmToday.mjs')).href) };
for (const name of ['hostErrors', 'hostConsole', 'playerSchedule', 'trustMessages', 'hostSchedule']) {
  const file = path.join(root, `src/lib/home-games/${name}.mjs`);
  if (existsSync(file)) libs[name] = await import(pathToFileURL(file).href);
}

const named = (get) => new Proxy({ __esModule: true }, { get: (t, key) => (key in t ? t[key] : get(key)) });
const nothing = () => null;

/** Compile one source file with its imports answered by `modules` (matched by the end of the path). */
function load(file, modules, globals = {}, edit = (source) => source) {
  const code = ts.transpileModule(edit(readFileSync(path.join(root, file), 'utf8')), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const answer = (name) => {
    if (name === 'react') return React;
    if (name === 'lucide-react') return named(() => nothing);
    if (name.endsWith('.css')) return named((key) => String(key));
    const key = Object.keys(modules).find((end) => name.endsWith(end));
    if (key) return modules[key];
    const lib = Object.keys(libs).find((end) => name.endsWith(`${end}.mjs`));
    if (lib) return libs[lib];
    if (name.endsWith('useAccessibleDialog')) return { __esModule: true, default: () => ({ dialogRef: null, initialFocusRef: null }) };
    if (name.endsWith('EventBus')) return { busEmit: { dataMutated: nothing } };
    if (name.endsWith('imageHosts.js')) return { safeImageUrl: (url) => url };
    return named(() => nothing);
  };
  vm.runInNewContext(code, { module, exports: module.exports, require: answer, console: { warn: nothing, log: nothing, error: nothing },
    React, Date, Intl, Math, Promise, URLSearchParams, AbortController, setTimeout, clearTimeout, crypto: globalThis.crypto, process, ...globals });
  return module.exports;
}

const words = (node) => (node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(words).join('') : typeof node === 'object' ? words(node.children) : String(node));
const text = (view) => words(view.toJSON()).replace(/\s+/g, ' ');
const button = (view, label) => view.root.findAllByType('button').find((b) => words(b.props.children && b.children.map((c) => (typeof c === 'string' ? c : ''))).includes(label));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const toasts = () => { const said = []; const push = (kind) => (message) => said.push(`${kind}: ${message}`); const toast = { error: push('error'), success: push('success'), warning: push('warning') }; return { said, module: { __esModule: true, default: toast, toast } }; };
const answer = (status, body) => ({ ok: status < 300, status, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });

/* ------------------------------------------------ the manage page */

function managePage({ replies = {}, rpc = {}, identity = async () => ({id:'host'}) } = {}) {
  let notify;
  const channels = [];
  const tabs = {};
  const { said, module: toastStore } = toasts();
  const group = { id: GROUP, name: 'Friday Game', owner_id: 'host', description: 'Cash' };
  const net = {
    '/members': () => answer(200, { members: [{ user_id: 'host', role: 'owner', status: 'approved' }] }),
    '/events': () => answer(200, { events: [] }),
    '/groups/': () => answer(200, { group: { ...group } }),
    ...replies,
  };
  const calls = { rpc_hg_list_tournaments: () => ({ data: [], error: null }), hg_group_savers: () => ({ data: { total: 0, savers: [] }, error: null }), ...rpc };
  const query = { select: () => query, eq: () => query, in: (column,types) => {
    assert.equal(column,'page_type');
    assert.equal([...types].join(','),'home_game,club');
    return query;
  }, maybeSingle: async () => ({ data: null, error: null }), then: (ok) => Promise.resolve({ data: null, error: { message: 'permission denied' } }).then(ok) };
  const supabase = {
    auth:{onAuthStateChange:fn=>{notify=fn;return {data:{subscription:{unsubscribe:nothing}}};}},
    rpc: async (name, args) => calls[name](args), from: () => query, removeChannel: nothing,
    channel: () => { const c = { on: (_t, _f, fn) => { channels.push(fn); return c; }, subscribe: () => c }; return c; },
  };
  const chunk = (load) => { const name = /\/(\w+)['"]\)/.exec(String(load))?.[1]; const Part = (props) => { tabs[name] = props; return h('div', null, `[${name}]`); }; Part.preload = nothing; return Part; };
  const Page = load('pages/hub/commander/home-games/[id]/manage.js', {
    'next/router': { useRouter: () => router }, 'manage/tabChunk': { tabChunk: chunk, dialogChunk: chunk }, 'stores/toastStore': toastStore,
    'lib/supabase': { supabase }, 'lib/authUtils': { useRequireAuth: () => ({ checking: false }), getAccessToken: () => 'token', getSafeUser: identity },
    'commander/CommanderPageShell': { __esModule: true, default: ({ children }) => children, commanderPageLayout: nothing },
    'poker-near-me/CasinoActionDialog': { __esModule: true, default: nothing }, 'seo/SEOHead': { __esModule: true, default: nothing },
    'hooks/useTrainingBus': { __esModule: true, default: nothing }, 'home-games/urls': { homeGameUrl: () => '/x' },
  }, { fetch: async (url) => net[Object.keys(net).find((part) => url.includes(part))](url) }).default;
  const router = { isReady: true, query: { id: GROUP, tab: 'settings' }, push: nothing, reload: nothing };
  let view;
  return {
    net, calls, tabs, said,
    switchTo: async id=>{await act(async()=>notify(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id}}:null));await settle();},
    text: () => text(view),
    open: async () => { await act(async () => { view = create(h(Page)); }); await settle(); return view; },
    changed: async () => { await act(async () => { channels[0](); }); await settle(); },
    tab: async (label) => { const b = view.root.findAllByType('button').find((x) => x.props['aria-controls'] && words(x.children.map((c) => (typeof c === 'string' ? c : c.children))).includes(label)); await act(async () => { b.props.onClick(); }); },
  };
}

test('a refresh that gets no answer keeps the console; an answer that refuses access closes it', async () => {
  const page = managePage();
  await page.open();
  assert.match(page.text(), /\[SettingsTab\]/);
  for (const failure of [() => { throw new TypeError('Failed to fetch'); }, () => answer(503), () => answer(500, { error: 'x' })]) {
    const good = page.net['/members'];
    page.net['/members'] = failure;
    await page.changed();
    assert.match(page.text(), /\[SettingsTab\]/);
    assert.match(page.text(), /These Details May Have Changed/);
    page.net['/members'] = good;
    await page.changed();
    assert.doesNotMatch(page.text(), /May Have Changed/);
  }
  page.net['/groups/'] = () => answer(403, { error: 'No' });
  page.net['/members'] = () => answer(403, { error: 'No' });
  await page.changed();
  assert.match(page.text(), /Could Not Verify Group Access/);
  assert.doesNotMatch(page.text(), /\[SettingsTab\]/);
});

test('a first read that fails still says so', async () => {
  const page = managePage({ replies: { '/events': () => answer(503) } });
  await page.open();
  assert.match(page.text(), /Could Not Verify Group Access/);
});

test('somebody else taking a seat does not erase what the host is typing', async () => {
  const page = managePage();
  await page.open();
  await act(async () => { const tab = page.tabs.SettingsTab;
    tab.setDraft({ id: GROUP, user: tab.currentUserId, base: tab.group, values: { description: 'Cash And Snacks, Star' } }); });
  page.net['/groups/'] = () => answer(200, { group: { id: GROUP, name: 'Renamed By The Co-Host', owner_id: 'host', description: 'Cash' } });
  await page.changed();
  assert.equal(page.tabs.SettingsTab.draft.values.description, 'Cash And Snacks, Star');
  assert.equal(page.tabs.SettingsTab.group.description, 'Cash', 'other tabs only see saved settings');
  assert.equal(page.tabs.SettingsTab.group.name, 'Renamed By The Co-Host');
});

test('a saved field stops being a draft, so a later change by the co-host is shown', () => {
  const { keepDraft } = libs.hostConsole;
  const shown = { id: 1, name: 'Mine' };
  assert.equal(keepDraft(shown, { id: 1, name: 'Mine' }, { id: 1, name: 'Theirs' }).name, 'Theirs');
  assert.equal(keepDraft({ id: 1, contact_phone: '' }, { id: 1, contact_phone: null }, { id: 1, contact_phone: '555' }).contact_phone, '555');
  assert.equal(keepDraft({ id: 2, name: 'Draft' }, { id: 2, name: 'x' }, { id: 1, name: 'Other Group' }).name, 'Other Group');
});

test('who saved the game comes from the staff function', async () => {
  const savers = [{ user_id: 'a', display_name: 'Ann', avatar_url: null, created_at: '2026-12-01' }];
  let asked;
  const page = managePage({ rpc: { hg_group_savers: (args) => { asked = args; return { data: { total: 4, savers }, error: null }; } } });
  await page.open();
  assert.equal(asked?.p_group, GROUP);
  await page.tab('Audience');
  assert.deepEqual(JSON.parse(JSON.stringify(page.tabs.AudienceTab.audience)), { total: 4, savers });
  page.calls.hg_group_savers = () => ({ data: null, error: { code: '42501', message: 'NOT_GROUP_STAFF' } });
  await page.changed();
  assert.equal(page.tabs.AudienceTab.unread, true);
  assert.equal(page.tabs.AudienceTab.audience.total, 4, 'the last good list is kept');
});

/* ------------------------------------------------ the tabs */

test('Audience counts everybody, names only members and followers, and never calls a failed read empty', () => {
  const Tab = load('src/components/home-games/manage/AudienceTab.jsx', {}).default;
  const show = (props) => { let v; act(() => { v = create(h(Tab, { fetchData: nothing, ...props })); }); return text(v); };
  const ann = { user_id: 'a', display_name: 'Ann', created_at: '2026-12-01T12:00:00Z' };
  const four = show({ audience: { total: 4, savers: [ann] }, unread: false });
  assert.match(four, /\(4\)/);
  assert.match(four, /Ann/);
  assert.match(four, /And 3 Others Who Have Not Joined Or Followed/);
  assert.match(show({ audience: { total: 2, savers: [ann] } }), /And 1 Other Who Has Not Joined/);
  assert.match(show({ audience: { total: 2, savers: [] } }), /2 Players Who Have Not Joined/);
  assert.doesNotMatch(show({ audience: { total: 1, savers: [ann] } }), /Not Joined/);
  assert.match(show({ audience: { total: 0, savers: [] } }), /No Saves Yet/);
  const failed = show({ audience: { total: 0, savers: [] }, unread: true });
  assert.match(failed, /Could Not Load Who Saved This Game/);
  assert.doesNotMatch(failed, /No Saves Yet/);
});

test('Home Games has no money screen, and never asks for escrow', () => {
  // Owner, April 2026: Home Games has nothing to do with real-money
  // transactions. It came back once because nothing said it was gone on purpose.
  for (const file of ['pages/hub/commander/home-games/[id]/manage.js', 'pages/hub/commander/home-games/[id].js', 'pages/hub/home-games/[slug].js',
    'pages/hub/home-games/[slug]/dashboard.js', 'pages/hub/commander/faq.js'])
    assert.doesNotMatch(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), /escrow|FinancesTab/i, file);
  assert.equal(existsSync(new URL('../src/components/home-games/manage/FinancesTab.jsx', import.meta.url)), false);
});

test('Upcoming Games separates past ones, and a finished game has no Delete', () => {
  const Tab = load('src/components/home-games/manage/EventsTab.jsx', { './tabChunk': { tabChunk: () => nothing } }).default;
  const event = (id, status, n) => ({ id, status, scheduled_date: day(n), start_time: '19:00:00', max_players: 9, stakes: id, format: 'cash' });
  let view;
  act(() => { view = create(h(Tab, { group: { id: GROUP, timezone: 'America/Chicago' }, events: [event('next', 'scheduled', 3), event('done', 'completed', -7), event('missed', 'scheduled', -9)], tournaments: [], requestAction: nothing })); });
  const past = view.root.findAllByType('section').find((s) => s.props['aria-label'] === 'Past Games');
  assert.ok(past, 'past games have their own section');
  const trash = (node) => node.findAllByType('button').filter((b) => /^Delete Game/.test(b.props['aria-label'] || ''));
  assert.equal(trash(past).length, 1, 'only the game that never started');
  assert.equal(trash(view.root).length, 2);
  assert.match(text(view), /next.*Past Games.*done.*Completed.*missed.*Not Started/);
});

/* ------------------------------------------------ the forms */

function tournamentEditor(props, reply = { data: {}, error: null }) {
  const sent = [];
  const Modal = load('src/components/home-games/TournamentEditModal.jsx', { 'lib/supabase': { supabase: { rpc: async (name, args) => { sent.push({ name, args }); return reply; } } } }).default;
  let view;
  act(() => { view = create(h(Modal, { open: true, groupId: GROUP, onClose: nothing, onSaved: nothing, ...props })); });
  const type = (id, value) => act(() => { view.root.find((n) => n.props.id === id && typeof n.type === 'string').props.onChange({ target: { value } }); });
  const save = async () => { const b = view.root.findAllByType('button').at(-1); await act(async () => { await b.props.onClick({ preventDefault: nothing }); }); await settle(); };
  return { sent, type, save, text: () => text(view), view };
}
const tournament = { id: 't1', name: 'Major', buy_in: 100, starting_stack: 20000, structure: 'standard', scheduled_date: day(5), start_time: '19:00:00', description: 'Old Words' };
const descriptionId = (view) => view.root.findAll((n) => n.type === 'textarea')[0].props.id;

test('emptying the starting stack and the description clears them', async () => {
  const editor = tournamentEditor({ mode: 'edit', tournament });
  editor.type('tournament-editor-stack', '');
  editor.type(descriptionId(editor.view), '');
  await editor.save();
  assert.equal(editor.sent[0].name, 'rpc_hg_update_tournament');
  assert.equal(editor.sent[0].args.p_starting_stack, 0);
  assert.equal(editor.sent[0].args.p_description, '');
});

test('a taken or past date is said in words, never as a code or a constraint', async () => {
  for (const [error, said] of [
    [{ code: '23505', message: 'duplicate key value violates unique constraint "uq_commander_home_games_one_active_per_group_per_date"' }, /Already Has A Game On That Date/],
    [{ code: '22023', message: 'PAST_DATE' }, /That Date Has Passed/],
    [{ code: 'P0001', message: 'PAST_SCHEDULED_DATE: 2020-01-01' }, /That Date Has Passed/],
    [{ code: 'P0001', message: 'SOME_NEW_CODE' }, /Failed To Save Tournament/],
    [{ code: '23514', message: 'new row violates check constraint "x"' }, /Failed To Save Tournament/],
  ]) {
    const editor = tournamentEditor({ mode: 'edit', tournament }, { data: null, error });
    await editor.save();
    assert.match(editor.text(), said);
    assert.doesNotMatch(editor.text(), /uq_|[A-Z]+_[A-Z]+|violates/);
  }
});

test('Schedule Game says a taken or past date in words', () => {
  const { hostErrorMessage } = libs.hostErrors;
  assert.match(hostErrorMessage({ success: false, error: 'PAST_DATE', message: null }, 'x'), /Date Has Passed/);
  assert.match(hostErrorMessage({ code: 'DATE_CONFLICT', error: 'anything' }, 'x'), /Already Has A Game/);
  assert.equal(hostErrorMessage({ error: 'Stakes Must Be At Most 40 Characters' }, 'x'), 'Stakes Must Be At Most 40 Characters');
  assert.equal(hostErrorMessage({}, 'Fallback'), 'Fallback');
  for (const file of ['manage/ScheduleEventModal.jsx', 'manage/TournamentsTab.jsx', 'TournamentEditModal.jsx', 'HostCreateTableModal.jsx']) {
    assert.match(readFileSync(path.join(root, 'src/components/home-games', file), 'utf8'), /hostErrorMessage\(/, file);
  }
});

test('Add A Table opens on the game being hosted and saves the choice it shows', async () => {
  for (const [stored, shown] of [['plo', 'PLO'], ['nlhe', 'NLH'], ['plo5', 'PLO5'], ['mixed', 'MIXED'], ['tournament', 'NLH'], ['razz', 'OTHER'], [undefined, 'NLH']]) {
    let sent;
    const Modal = load('src/components/home-games/HostCreateTableModal.jsx', { 'stores/toastStore': toasts().module, 'lib/authUtils': { getAccessToken: () => 't' } },
      { fetch: async (_url, init) => { sent = JSON.parse(init.body); return answer(201, { success: true }); } }).default;
    let view;
    act(() => { view = create(h(Modal, { gameId: 'g', defaults: { gameType: stored } })); });
    const select = view.root.findAllByType('select').find((s) => s.props.id === 'hct-gametype');
    const options = select.findAllByType('option').map((o) => o.props.value);
    assert.ok(options.includes(select.props.value), `${stored} shows ${select.props.value}, which is not a choice`);
    assert.equal(select.props.value, shown);
    await act(async () => { await view.root.findByType('form').props.onSubmit({ preventDefault: nothing }); });
    assert.equal(sent.gameType, shown);
  }
});

/* ------------------------------------------------ the dashboard and the operations page */

test('the host dashboard asks for upcoming games, counts who is going, and says when it could not read them', async () => {
  const source = readFileSync(path.join(root, 'pages/hub/home-games/[slug]/dashboard.js'), 'utf8');
  assert.doesNotMatch(source, /rsvp_count/, 'the API has no such field');
  assert.match(source, /events\?group_id=\$\{group\.id\}&upcoming=true&limit=/);
  let reply = () => answer(200, { events: [{ id: 'e', title: 'Friday', scheduled_date: day(2), rsvp_yes: 6 }], total: 12 });
  const file = 'pages/hub/home-games/[slug]/dashboard.js';
  const { OverviewTab } = load(file, { 'next/link': { __esModule: true, default: ({ children }) => h('a', null, children) } },
    { fetch: async () => reply() }, (code) => code.replace('function OverviewTab(', 'export function OverviewTab('));
  const open = async () => { let v; await act(async () => { v = create(h(OverviewTab, { group: { id: GROUP }, token: 't', slug: 's' })); }); await settle(); return v; };
  const good = text(await open());
  assert.match(good, /6 Going/);
  assert.match(good, /12\s*Upcoming/);
  reply = () => answer(503);
  const view = await open();
  assert.match(text(view), /Could Not Load Upcoming Events/);
  assert.doesNotMatch(text(view), /Schedule Your First Game/);
  reply = () => answer(200, { events: [], total: 0 });
  await act(async () => { view.root.findAllByType('button').at(-1).props.onClick(); });
  await settle();
  assert.match(text(view), /Schedule Your First Game/);
});

test('the operations report outlives a token refresh in another tab and a failed refresh, but not a sign-out', async () => {
  const listeners = {};
  let local = 'admin.1';
  let reply = () => answer(200, { home: { today: 5 } });
  const Page = load('pages/hub/admin/home-game-operations.js', {
    'admin/adminClientFetch': { buildAdminMfaHref: nothing, decodeJwtSub: (t) => t.split('.')[0], readLocalAccessToken: () => local, resolveFreshAccessToken: async () => local },
    'featureSwitches.mjs': { FEATURE_SWITCHES: {} }, 'safety.mjs': { SAFETY_KINDS: {} }, 'next/head': { __esModule: true, default: nothing }, 'next/link': { __esModule: true, default: nothing },
    'operationsReport.mjs': { OPERATIONS_SECTIONS: [{ title: 'Section', figures: [['today', 'Games Today']] }], DELIVERY_SECTIONS: [], JOURNEY_FIGURES: [], incompleteReport:()=>true, allAttentionCount: () => 0, diagnosticRows: () => [], figureText: (r, k) => String(r[k]), journeyRate: nothing },
  }, { fetch: async () => reply(), window: { addEventListener: (n, fn) => { listeners[n] = fn; }, removeEventListener: nothing } }).default;
  let view;
  const open = async () => { await act(async () => { view = create(h(Page)); }); await settle(); };
  const store = () => act(async () => { listeners.storage({ key: 'smarter-poker-auth' }); });
  const refresh = async () => { await act(async () => { await button(view, 'Refresh').props.onClick(); }); await settle(); };
  await open();
  assert.match(text(view), /Games Today/);
  local = 'admin.2';
  await store();
  assert.match(text(view), /Games Today/, 'the same admin, a new token');
  for (const failure of [() => answer(503), () => { throw new TypeError('Failed to fetch'); }]) {
    reply = failure;
    await refresh();
    assert.match(text(view), /Games Today/);
    assert.match(text(view), /Could Not Refresh/);
  }
  reply = () => answer(403, {});
  await refresh();
  assert.doesNotMatch(text(view), /Games Today/);
  reply = () => answer(200, { home: { today: 5 } });
  for (const next of ['someone.1', null]) {
    local = 'admin.3';
    await open();
    assert.match(text(view), /Games Today/);
    local = next;
    await store();
    assert.doesNotMatch(text(view), /Games Today/);
  }
});

test('the tournament editor rejects nonexistent local times, fractional stacks and malformed save receipts', async () => {
  const editor = tournamentEditor({ mode: 'edit', tournament, group: { timezone: 'America/Chicago' } });
  const year = new Date().getUTCFullYear() + 2;
  const day = 8 + (7 - new Date(Date.UTC(year, 2, 8)).getUTCDay()) % 7;
  assert.match(editor.text(), /America\/Chicago/);
  editor.type('tournament-editor-date', year + '-03-' + String(day).padStart(2, '0'));
  editor.type('tournament-editor-time', '02:30');
  await editor.save();
  assert.match(editor.text(), /Does Not Exist/);
  editor.type('tournament-editor-time', '16:00');
  editor.type('tournament-editor-stack', '123.4');
  await editor.save();
  assert.match(editor.text(), /Whole Starting Stack/);
  assert.equal(editor.sent.length, 0);
  editor.type('tournament-editor-stack', '123');
  await editor.save();
  assert.equal(editor.sent.length, 1);
  assert.match(editor.text(), /Saving Is Unconfirmed/);
});

async function scheduleDialog(reply, templates = {}) {
  const requests = [];
  const { said, module: toastStore } = toasts();
  const Modal = load('src/components/home-games/manage/ScheduleEventModal.jsx', {
    'stores/toastStore': toastStore, 'lib/authUtils': { getAccessToken: () => 'scoped' },
    'plannerRpc': { planner: async () => ({ templates }) }, requests: { makeIdemKey: () => 'scoped-key' },
  }, { fetch: async (url, init) => { requests.push({ url, init }); return reply; } }).default;
  const group = { id: GROUP, max_players: 9, timezone: 'America/Los_Angeles' };
  let view;
  const saved = [];
  await act(async () => { view = create(h(Modal, { isOpen: true, onSubmit: (game) => saved.push(game), onClose: nothing, group, events: [] })); });
  const change = (id, value) => act(() => view.root.findByProps({ id }).props.onChange({ target: { value } }));
  const submit = () => view.root.findAllByType('button').at(-1).props.onClick();
  return { view, requests, said, saved, change, submit };
}

test('Schedule Game uses room time and guards rapid double taps even before a rerender', async () => {
  const editor = await scheduleDialog(answer(201, { event: { id: GROUP,group_id:GROUP,scheduled_date:day(4),start_time:'19:00:00',max_players:21 }, host_seat_confirmed: false }));
  assert.match(text(editor.view), /America\/Los_Angeles/);
  editor.change('schedule-home-game-date', day(-2));
  await act(async () => { await editor.submit(); });
  assert.match(editor.said[0], /Future Start/);
  assert.equal(editor.requests.length, 0);
  editor.change('schedule-home-game-date', day(4));
  editor.change('schedule-seat-limit', '21');
  await act(async () => { await Promise.all([editor.submit(), editor.submit()]); });
  assert.equal(editor.requests.length, 1);
  assert.equal(JSON.parse(editor.requests[0].init.body).max_players, 21);
  assert.equal(editor.saved.length, 1);
  assert.match(editor.said.at(-1), /Game Saved.*Host Seat/);
  assert.equal(editor.view.root.findByProps({ id: 'schedule-home-game-date' }).props.value, '');
});

test('missing save acknowledgments require schedule review before permitting another submission', async () => {
  for (const reply of [answer(201, { event: { id: 'malformed' } }), answer(201,{event:{id:GROUP,group_id:'other',scheduled_date:day(4),start_time:'19:00',max_players:9}}), answer(429, {}), answer(503)]) {
    const editor = await scheduleDialog(reply);
    editor.change('schedule-home-game-date', day(4));
    await act(async () => { await editor.submit(); });
    assert.match(text(editor.view), /Saving Is Unconfirmed/);
    assert.equal(editor.saved.length, 0);
    await act(async () => { await editor.submit(); });
    assert.equal(editor.requests.length, 1);
  }
});

test('applying a legacy template preserves the selected date without leaking old notes', async () => {
  const editor = await scheduleDialog(answer(201, { event: { id: GROUP } }), {
    Classic: { title: null, game_type: 'plo', notes: null, food_drinks: null, scheduled_time: '18:00', scheduled_date: day(-2) },
  });
  const date = day(5);
  editor.change('schedule-home-game-date', date);
  editor.change('schedule-home-game-notes', 'Old game notes');
  act(() => editor.view.root.findAllByType('select')[0].props.onChange({ target: { value: 'Classic' } }));
  assert.equal(editor.view.root.findByProps({ id: 'schedule-home-game-notes' }).props.value, '');
  await act(async () => { await editor.submit(); });
  assert.equal(editor.requests.length, 1);
  const payload = JSON.parse(editor.requests[0].init.body);
  assert.equal(payload.scheduled_date, date);
  assert.equal(payload.special_rules, undefined);
  assert.equal(payload.start_time, '18:00');
});

test('planner shows the room wall time and stops street addresses before sharing rules or chat', async () => {
  const writes = [];
  const row = { games: [{ id: 'g1', title: 'Open', scheduled_date: '2027-04-01', start_time: '00:15:00', status: 'scheduled' }],
    active: true, staff: true, messages: [], visits: 0 };
  const planner = async (group, game, action, data) => { if (action) writes.push({ action, data }); return row; };
  const observer = { addEventListener: nothing, removeEventListener: nothing };
  const Planner = load('src/components/home-games/HomePlanner.jsx', {
    useHomeAccount: { useHomeAccount: () => 'owner' },
    'memberPrivacy.mjs': await import('../src/lib/home-games/memberPrivacy.mjs'),
    'hostSupplies.mjs': await import('../src/lib/home-games/hostSupplies.mjs'),
    plannerRpc: { planner }, HomeGameLineup: { listenToLineup: () => nothing },
  }, { window: observer, document: observer, navigator: { onLine: true }, setInterval: nothing, clearInterval: nothing,
    FormData: class { constructor(values) { return Object.entries(values); } } }).default;
  let view;
  await act(async () => { view = create(h(Planner, { groupId: GROUP, initialGame: 'g1' })); });
  assert.match(text(view), /2027-04-01 · 00:15 Room Time/);
  const submit = (field, values) => act(async () => {
    view.root.findByProps({ name: field }).parent.parent.props.onSubmit({ preventDefault: nothing, currentTarget: values });
  });
  await submit('rules', { welcome: 'Meet at 123 Main Street' });
  assert.match(text(view), /Contact The Host/);
  await submit('message', { elements: { message: { value: 'google.com/maps/123' } } });
  assert.equal(writes.length, 0);
  await submit('rules', { rules: 'Contact the host for directions' });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].action, 'rules');
  act(() => view.unmount());
});

test('a tournament correction preserves the original clock and unconfirmed writes require review', async () => {
  const reviewed = [], saved = [];
  const props = { mode: 'edit', tournament: { ...tournament, scheduled_date: day(-1), start_time: '23:59:45' },
    onReview: () => reviewed.push(true), onSaved: () => saved.push(true) };
  const editor = tournamentEditor(props, { error: { code: '', message: 'Failed to fetch' } });
  editor.type('tournament-editor-name', 'Corrected name');
  await editor.save();
  assert.equal(editor.sent[0].args.p_scheduled_date, null);
  assert.equal(editor.sent[0].args.p_scheduled_time, null);
  assert.match(editor.text(), /Review Schedule/);
  await editor.save();
  assert.equal(editor.sent.length, 1);
  assert.equal(saved.length, 0);
  assert.equal(reviewed.length, 1);
  const accepted = tournamentEditor(props, { data: { success: true, tournament_id: tournament.id } });
  await accepted.save();
  assert.equal(saved.length, 1);
});

test('weekly date choices use the host clock, skip occupied days and never roll a missing hour', () => {
  const {suggestedNights,savedScheduleMatches}=libs.hostSchedule;
  const room={frequency:'weekly',typical_day:'monday,wednesday,friday,saturday',typical_time:'19:00:00',timezone:'America/Chicago'};
  const now=Date.parse('2026-12-29T00:30:00Z');
  assert.deepEqual(suggestedNights(room,[{scheduled_date:'2026-12-30'}],now).map(x=>x.date),
    ['2026-12-28','2027-01-01','2027-01-02','2027-01-04']);
  assert.equal(suggestedNights(room,[],now+3600000)[0].date,'2026-12-30');
  assert.deepEqual(suggestedNights({...room,typical_day:null},[],now),[]);
  assert.equal(suggestedNights({...room,typical_day:'Sunday',typical_time:'02:30'},[],Date.parse('2027-03-13T13:00Z'))[0].date,'2027-03-21');
  const draft={scheduled_date:day(4),scheduled_time:'19:00',max_players:9};
  const saved={group_id:GROUP,scheduled_date:day(4),start_time:'19:00:00',max_players:9,timezone:room.timezone};
  assert.ok(savedScheduleMatches(saved,GROUP,draft,room.timezone));
  for(const altered of [{status:'cancelled'},{group_id:'other'},{scheduled_date:day(6)},{start_time:'20:00'},{max_players:10},{timezone:'America/New_York'}]){
    assert.equal(savedScheduleMatches({...saved,...altered},GROUP,draft,room.timezone),false);
  }
});

test('a host can set buy-ins and an inverted range never reaches Commander',async()=>{
  const editor=await scheduleDialog(answer(201,{event:{id:GROUP,group_id:GROUP,scheduled_date:day(4),start_time:'19:00',max_players:9}}));
  editor.change('schedule-home-game-date',day(4));
  editor.change('schedule-buyin_min','100');
  editor.change('schedule-buyin_max','50');
  await act(async()=>{await editor.submit();});
  assert.equal(editor.requests.length,0);
  editor.change('schedule-buyin_max','500');
  await act(async()=>{await editor.submit();});
  const body=JSON.parse(editor.requests[0].init.body);
  assert.equal(body.buyin_min,100);
  assert.equal(body.buyin_max,500);
  assert.equal(editor.saved.length,1);
});

test('host account changes retire all previously authorized tabs and late identity answers',async()=>{
  let finish;
  const page=managePage({identity:()=>new Promise(resolve=>{finish=resolve})});
  await page.open();
  await page.switchTo('other');
  await act(async()=>finish({id:'host'}));
  assert.doesNotMatch(page.text(),/SettingsTab|Friday Game/);
  await page.switchTo('host');
  assert.match(page.text(),/SettingsTab/);
  await page.switchTo(null);
  assert.doesNotMatch(page.text(),/SettingsTab|Friday Game/);
});

test('archiving requires the same room and the requested state in the response',async()=>{
  let data={id:'different',is_active:false};
  const page=managePage({rpc:{hg_set_group_active:()=>({data})}});
  await page.open();
  await act(async()=>page.tabs.SettingsTab.onSetActive(false));
  assert.match(page.said.at(-1),/Could Not Archive/);
  data={id:GROUP,is_active:false};
  await act(async()=>page.tabs.SettingsTab.onSetActive(false));
  assert.match(page.said.at(-1),/Group Archived/);
});

test('approval checks the actual player, game, confirmation and action and detects inconsistent rosters',()=>{
  const {rosterProblem,confirmedAction,readiness}=load('src/components/home-games/manage/EventsTab.jsx',{'./tabChunk':{tabChunk:()=>nothing}});
  const row={id:'reply',user_id:'ana',game_id:'game',response:'yes',is_confirmed:true};
  const receipt=patch=>({success:true,data:{action:'approve',rsvp:{...row,...patch}}});
  assert.equal(confirmedAction(receipt({}),row,'game','yes'),true);
  for(const patch of [{id:'other'},{game_id:'other'},{user_id:'ben'},{response:'waitlist'},{is_confirmed:false}])
    assert.equal(confirmedAction(receipt(patch),row,'game','yes'),false);
  assert.equal(confirmedAction({success:true},row,'game','yes'),false);
  assert.equal(confirmedAction({success:true,data:{action:'remove',removed:true,rsvp_id:'reply'}},row,'game','removed'),true);
  assert.equal(rosterProblem([row],'game'),false);
  assert.equal(rosterProblem([row],'other'),true);
  assert.equal(rosterProblem([row,{...row,id:'duplicate'}],'game'),true);
  assert.match(readiness({rsvp_seats:11,max_players:10}),/Review Capacity/);
  assert.match(readiness({rsvp_yes:4,min_players:6}),/Below Minimum/);
  assert.match(readiness({rsvp_closes_at:'invalid'}),/Deadline/);
});

test('a listing pause must return a changed revision and the exact submitted preferences',()=>{
  const {verifiedListing}=load('src/components/home-games/HomeListing.jsx',{});
  const changes={revision:'r1',listed:false,accepting:false,amenities:['food','parking']};
  const ok={...changes,private:false,revision:'r2',amenities:['parking','food']};
  assert.equal(verifiedListing(ok,changes),true);
  for(const change of [{listed:true},{accepting:true},{revision:'r1'},{amenities:['parking','parking']},{private:null}])
    assert.equal(verifiedListing({...ok,...change},changes),false);
});

test('repeated approvals submit once and a lost receipt rechecks the roster without replay',async()=>{
  let writes=0,reads=0,release,manager;
  const game={id:'game',group_id:GROUP,status:'scheduled',scheduled_date:day(3),start_time:'20:00',max_players:9};
  const row={id:'reply',game_id:game.id,user_id:'ana'};
  const Tab=load('src/components/home-games/manage/EventsTab.jsx',{
    './tabChunk':{tabChunk:fn=>String(fn).includes('RSVPManager')?props=>{manager=props;return null;}:nothing},
    'lib/authUtils':{getAccessToken:()=> 'fixture'},
    'usePlayerLocale':{usePlayerLocale:()=>({locale:'en'})},
  },{fetch:async(url,req)=>{
    if(req.method!=='PATCH'){reads++;return answer(200,{rsvps:[row]});}
    writes++;
    return new Promise(resolve=>{release=()=>resolve(answer(200,{success:true}));});
  }}).default;
  function Room(){
    const [eventRsvps,setEventRsvps]=React.useState([]);
    const [rsvpLoading,setRsvpLoading]=React.useState(false);
    return h(Tab,{group:{id:GROUP,timezone:'America/Chicago'},currentUserId:'host',events:[game],isGroupStaff:true,
      expandedEventId:game.id,tournaments:[],setEventRsvps,eventRsvps,rsvpLoading,setRsvpLoading,fetchData:nothing});
  }
  let view;
  await act(async()=>{view=create(h(Room));});
  await settle();
  await act(async()=>{
    const a=manager.onApprove(row.id), b=manager.onApprove(row.id);
    assert.equal(writes,1);
    release();await Promise.all([a,b]);
  });
  await settle();
  assert.equal(reads,2);
  assert.match(text(view),/Change Not Confirmed/);
  await act(async()=>view.unmount());
});

test('host deadlines follow room time, including changes of offset and day', () => {
  const {registrationDeadline, eventProblem} = libs.hostSchedule;
  const draft = { scheduled_date:'2030-03-10', scheduled_time:'03:30', cutoff_hours:2,
    game_type:'nlhe', max_players:9, min_players:2 };
  const zone = 'America/Chicago';
  assert.equal(registrationDeadline(draft,zone),'2030-03-10T06:30:00.000Z');
  assert.equal(registrationDeadline({...draft,scheduled_time:'02:30'},zone),null);
  assert.equal(registrationDeadline({...draft,scheduled_date:'2030-11-03',scheduled_time:'02:30'},zone),'2030-11-03T06:30:00.000Z');
  assert.match(eventProblem(draft,zone,Date.parse('2030-03-10T06:30Z')), /Deadline Has Passed/);
  for (const cutoff_hours of ['1.2',-1,169,'abc'])
    assert.match(eventProblem({...draft,cutoff_hours},zone,0),/Cutoff Hours/);
  for (const cutoff_hours of [0,'',undefined]) assert.equal(registrationDeadline({...draft,cutoff_hours},zone),null);
});

test('host sees the local cutoff, sends the exact instant and verifies the saved deadline', async () => {
  for (const matches of [true,false]) {
    const deadline = '2036-07-16T00:00:00Z';
    const editor = await scheduleDialog(answer(201,{event:{id:GROUP,group_id:GROUP,
      scheduled_date:'2036-07-15',start_time:'19:00',max_players:9,rsvp_closes_at:matches ? deadline : null}}));
    editor.change('schedule-home-game-date','2036-07-15');
    editor.change('schedule-cutoff-hours','2');
    assert.match(text(editor.view),/RSVPs Close.*5:00 PM/);
    await act(async () => { await editor.submit(); });
    assert.equal(Date.parse(JSON.parse(editor.requests[0].init.body).rsvp_closes_at),Date.parse(deadline));
    assert.equal(editor.saved.length,Number(matches));
    if (!matches) assert.match(text(editor.view),/Saving Is Unconfirmed/);
  }
});
