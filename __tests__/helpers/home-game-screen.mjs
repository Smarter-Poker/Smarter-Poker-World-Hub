/**
 * Renders a real Home Games screen with its network and children replaced.
 *
 * The file is transpiled whole and run in a vm with a clock, connection,
 * visibility and server the test controls. The modules it uses from
 * src/lib/home-games run for real; any other import is a component that
 * renders its children and keeps its props for `find()`.
 *
 * HG_SOURCE_REF=<git ref> renders the screen as it is at that ref. It exists
 * to show that a regression test FAILS on the code before a fix
 * (HG_SOURCE_REF=origin/main). CI never sets it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function sourceOf(file) {
  const ref = process.env.HG_SOURCE_REF;
  if (ref) return execFileSync('git', ['show', `${ref}:${file}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return readFileSync(path.join(ROOT, file), 'utf8');
}

const REAL = /^src\/lib\/commanderPlans\.mjs$|^src\/lib\/home-games\/[\w-]+\.(mjs|js)$|^src\/components\/home-games\/(listenToLineup|usePokerNights)\.js$|^src\/lib\/security\/[\w-]+\.mjs$/;

/** The world around a screen. `server(request)` answers every read and write. */
export function world({ server = () => ({ status: 200, body: {} }), user = 'ana', search = '' } = {}) {
  const env = {
    user, server, requests: [], channels: [], timers: new Map(), toasts: [], pushed: [],
    window: new EventTarget(), document: new EventTarget(), navigator: { onLine: true }, last: 0,
  };
  // One failure mode for the whole connection: null, 'dead' or an HTTP status.
  env.failing = null;
  const answer = request => {
    env.requests.push(request);
    if (env.failing === 'dead' || !env.navigator.onLine) return { dead: true };
    if (env.failing) return { status: env.failing, body: { success: false, error: 'Refused For This Test' } };
    return env.server(request) || { status: 200, body: {} };
  };
  const rpc = async (name, args) => {
    const got = await answer({ rpc: name, args });
    if (got.dead) return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 };
    if (got.status >= 400) return { data: null, error: { message: String(got.body?.error || 'REFUSED'), code: got.status >= 500 ? '' : 'P0001' }, status: got.status };
    return { data: structuredClone(got.body), error: null, status: 200 };
  };
  env.fetch = async (url, init = {}) => {
    const got = await answer({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (got.dead) throw new TypeError('Failed to fetch');
    return { ok: got.status < 400, status: got.status, json: async () => structuredClone(got.body) };
  };
  const table = name => {
    const query = { then: (done, failed) => rpc('from:' + name, {}).then(done, failed) };
    return new Proxy(query, { get: (target, key) => (key === 'then' ? target.then : () => table(name)) });
  };
  env.supabase = {
    rpc, from: table,
    auth: {
      getSession: async () => ({ data: { session: env.user ? { user: { id: env.user } } : null } }),
      onAuthStateChange(listener) {
        env.signedIn = id => { env.user = id; listener('SIGNED_IN', id ? { user: { id } } : null); };
        if (env.user) listener('INITIAL_SESSION', { user: { id: env.user } });
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    channel(topic) {
      const channel = { topic, bindings: [], on(type, filter, run) { this.bindings.push({ type, filter, run }); return this; },
        subscribe(status) { this.status = status; return this; } };
      env.channels.push(channel);
      return channel;
    },
    removeChannel(channel) { env.channels = env.channels.filter(item => item !== channel); },
  };
  Object.assign(env.window, { location: { search, pathname: '/', origin: 'https://smarter.poker', href: '' }, confirm: () => true, scrollTo() {} });
  env.document.hidden = false;
  env.document.getElementById = () => null;
  const later = repeat => (run, ms = 0) => { env.timers.set(++env.last, { run, ms, repeat }); return env.last; };
  env.globals = {
    window: env.window, document: env.document, navigator: env.navigator, fetch: env.fetch, location: env.window.location,
    setTimeout: later(false), setInterval: later(true), clearTimeout: id => env.timers.delete(id), clearInterval: id => env.timers.delete(id),
    console: { warn() {}, error() {}, log() {}, debug() {}, info() {} }, crypto: globalThis.crypto, URLSearchParams, URL, TextEncoder,
    AbortController, Event, FormData: globalThis.FormData, structuredClone, process: { env: {} },
  };
  const settle = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); await new Promise(done => setImmediate(done)); };
  env.settle = () => act(settle);
  /** Runs every timer due within `ms`, once. */
  env.wait = ms => act(async () => {
    for (const [id, timer] of [...env.timers]) {
      if (timer.ms > ms) continue;
      if (!timer.repeat) env.timers.delete(id);
      timer.run();
    }
    await settle();
  });
  env.hide = hidden => act(async () => { env.document.hidden = hidden; env.document.dispatchEvent(new Event('visibilitychange')); await settle(); });
  env.connect = online => act(async () => { env.navigator.onLine = online; env.window.dispatchEvent(new Event(online ? 'online' : 'offline')); await settle(); });
  /** Someone changed something: every live update this screen listens to fires. */
  env.change = async () => {
    await act(async () => { env.channels.forEach(channel => channel.bindings.forEach(binding => binding.run({}))); await settle(); });
    await env.wait(250);
  };
  /** Everything that makes a screen read again in the background. */
  env.refresh = async () => {
    await act(async () => { env.window.dispatchEvent(new Event('focus')); await settle(); });
    await env.change();
    await env.wait(30000);
  };
  return env;
}

const named = (file, key) => {
  const Stand = ({ children }) => (typeof children === 'function' ? null : children ?? null);
  Stand.displayName = path.basename(file).replace(/\.\w+$/, '') + (key === 'default' ? '' : ':' + key);
  return Stand;
};

/** Loads `file` (repo path) and returns its exports. `modules` overrides imports by base name. */
export function load(file, env, modules = {}) {
  const cache = new Map();
  const router = { query: {}, isReady: true, asPath: '/', push: to => { env.pushed.push(to); return Promise.resolve(true); }, replace() {}, events: { on() {}, off() {} } };
  env.router = router;
  const words = new Proxy({}, { get: (_target, key) => (key === '__esModule' ? false : String(key)) });
  const given = {
    react: React, router: { __esModule: true, default: router, useRouter: () => router },
    dynamic: { __esModule: true, default: () => named('dynamic', 'default') },
    supabase: { supabase: env.supabase },
    attribution: { isAutomatedBrowser: () => false },
    authUtils: { getAccessToken: () => (env.user ? 'token' : null), getFreshAccessToken: async () => (env.user ? 'token' : null),
      ensureAuthReady: async () => (env.user ? { id: env.user } : null), getSafeUser: async () => (env.user ? { id: env.user } : null),
      getAuthUser: () => (env.user ? { id: env.user } : null), useRequireAuth: () => ({ user: { id: env.user }, checking: false }) },
    toastStore: (() => { const toast = Object.fromEntries(['success', 'error', 'info', 'warning'].map(kind => [kind, text => env.toasts.push([kind, text])])); return { __esModule: true, default: toast, toast }; })(),
    useHomeLocale: { __esModule: true, default: () => ({ locale: 'en', tr: text => text, choose() {} }), LanguageSwitch: () => null },
    useAccessibleDialog: { __esModule: true, default: () => ({ dialogRef: { current: null }, initialFocusRef: { current: null } }) },
    useHomeFeatureSwitches: { __esModule: true, default: () => ({}) },
    usePersistedFilters: { usePersistedFilters: () => ({ filters: { filter: 'all', activeTab: 'my-games' }, setFilter() {} }) },
    commanderBreadcrumbs: { commanderBreadcrumbs: () => [] },
    terms: { ensurePlayerAge: async () => true },
    ...modules,
  };
  const run = target => {
    if (cache.has(target)) return cache.get(target);
    const exports = {};
    cache.set(target, exports);
    const { outputText } = ts.transpileModule(sourceOf(target), { fileName: target.replace(/\.mjs$/, '.js'), compilerOptions: {
      jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, allowJs: true } });
    vm.runInNewContext(outputText, { ...env.globals, React, exports, module: { exports }, require: request => resolve(request, target) }, { filename: target });
    return exports;
  };
  const resolve = (request, from) => {
    const base = path.basename(request).replace(/\.(mjs|jsx?|cjs)$/, '');
    if (base in given) return given[base];
    if (request.endsWith('.css')) return words;
    if (request.startsWith('.')) {
      const plain = path.posix.join(path.posix.dirname(from), request);
      const target = [plain, plain + '.js', plain + '.mjs', plain + '.jsx'].find(item => REAL.test(item) && existsSync(path.join(ROOT, item)));
      if (target) return run(target);
    }
    const stands = new Map();
    return new Proxy({}, { get: (_target, key) => {
      if (key === '__esModule') return true;
      if (typeof key === 'symbol') return undefined;
      if (!stands.has(key)) stands.set(key, named(request, key));
      return stands.get(key);
    } });
  };
  return run(file);
}

/** Mounts an exported component and gives the test simple ways to look at it. */
export async function mount(Component, props, env) {
  let tree;
  await act(async () => { tree = create(React.createElement(Component, props), { createNodeMock: () => ({ querySelectorAll: () => [], focus() {}, scrollIntoView() {} }) }); });
  await env.settle();
  const text = node => (node == null || typeof node === 'boolean' ? '' : typeof node === 'string' ? node :
    Array.isArray(node) ? node.map(text).join('') : node.props?.hidden ? '' : text(node.children));
  return {
    root: tree.root,
    /** What a person can read: `hidden` content is left out. */
    text: () => text(tree.toJSON()),
    find: name => tree.root.findAll(node => node.type?.displayName === name),
    button: label => tree.root.findAll(node => node.type === 'button' && text(node.children.map(child => (typeof child === 'string' ? child : ''))).includes(label))[0],
    async do(work) {
      await act(async () => { await work(); });
      await env.settle();
    },
    close: () => act(async () => { tree.unmount(); }),
  };
}
