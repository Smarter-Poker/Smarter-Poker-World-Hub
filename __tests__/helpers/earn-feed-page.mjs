import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadJsx } from './render-jsx.mjs';

const require = createRequire(import.meta.url);
const PAGE = fileURLToPath(new URL('../../src/components/diamond-store/UnifiedEarnFeed.jsx', import.meta.url));

/** The real Earn Diamonds list, mounted over scripted answers and a browser's storage. */
export async function mountEarnFeed({ feed, storage = {}, payments = [], saved }) {
  const { act, create } = require('react-test-renderer');
  const { createElement } = require('react');
  const names = ['window', 'document', 'localStorage', 'fetch', 'IntersectionObserver'];
  const before = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const store = new Map(Object.entries(storage));
  const localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
  };
  const page = { addEventListener() {}, removeEventListener() {} };
  const answers = new Map(saved ? [['saved', { body: { ok: true, saved } }]] : []);
  const posts = [];
  const state = { feed };
  const replies = {
    window: Object.assign(new EventTarget(), { localStorage, location: { search: '' } }),
    document: { ...page, visibilityState: 'visible' },
    localStorage,
    IntersectionObserver: class { observe() {} disconnect() {} },
    fetch: async (path, init = {}) => {
      const name = path.split('?')[0].split('/').pop();
      if (init.body) posts.push({ name, body: JSON.parse(init.body) });
      const { status = 200, body = { ok: true } } = name === 'feed' ? { body: state.feed } : answers.get(name) || {};
      return { ok: status < 400, status, json: async () => body };
    },
  };
  for (const name of names) Object.defineProperty(globalThis, name, { value: replies[name], configurable: true, writable: true });
  const query = { data: payments, error: null };
  const chain = new Proxy({}, { get: (_, name) => (name === 'then' ? (done) => Promise.resolve(query).then(done) : () => chain) });
  const { default: Feed } = await loadJsx(PAGE, {
    supabase: { default: { from: () => chain } },
    authUtils: { getAuthUser: () => ({ id: 'a' }), getFreshAccessToken: async () => 't' },
  });
  let view;
  const run = (step) => act(async () => { await step(); for (let i = 0; i < 20; i += 1) await new Promise((done) => setImmediate(done)); });
  await run(() => { view = create(createElement(Feed)); });
  return {
    act: run,
    root: view.root,
    store,
    posts,
    text: () => JSON.stringify(view.toJSON()).replace(/","/g, ''),
    answer: (name, status, body) => answers.set(name, { status, body }),
    async press(label) {
      const node = view.root.findAll((item) => item.type === 'button' && [].concat(item.props.children).join('').startsWith(label))[0];
      await run(() => node.props.onClick());
    },
    feed: (next) => { state.feed = next; },
    close() {
      act(() => view.unmount());
      for (const [name, was] of before) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name];
    },
  };
}
