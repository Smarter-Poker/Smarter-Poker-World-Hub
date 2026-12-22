import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as searchInputHardening from '../src/lib/searchInputHardening.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToString } = require('react-dom/server');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

const HOOK_SOURCE = readFileSync(
  new URL('../src/hooks/usePersistedState.js', import.meta.url),
  'utf8',
);

function loadUsePersistedState() {
  const transpiled = ts.transpileModule(HOOK_SOURCE, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      allowJs: true,
    },
  }).outputText;

  const mod = { exports: {} };
  new Function('require', 'module', 'exports', transpiled)(
    (name) => {
      if (name === 'react') return React;
      if (name === '../lib/searchInputHardening.mjs') return searchInputHardening;
      throw new Error(`Unexpected import in usePersistedState: ${name}`);
    },
    mod,
    mod.exports,
  );
  return mod.exports.usePersistedState;
}

function makeMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
  };
}

function withBrowserGlobals(storage, fn) {
  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  try {
    if (storage === null) {
      delete globalThis.window;
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = storage;
      globalThis.window = { localStorage: storage };
    }
    return fn();
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
}

test('usePersistedState returns defaultValue during SSR and on first client render even when localStorage has a non-default value, then hydrates on mount', () => {
  const usePersistedState = loadUsePersistedState();
  const key = 'sp-filters-commander-leagues';
  const storage = makeMemoryStorage({ [key]: JSON.stringify('active') });

  // 1. Server render (no window) must render defaultValue
  const ssrHtml = withBrowserGlobals(null, () => {
    function ServerProbe() {
      const [val] = usePersistedState(key, 'all');
      return React.createElement('span', null, val);
    }
    return renderToString(React.createElement(ServerProbe));
  });
  assert.equal(ssrHtml, '<span>all</span>');

  // 2. Client render with populated localStorage: first render pass MUST match SSR
  //    (defaultValue = 'all'), then post-mount effect hydrates to 'active'.
  withBrowserGlobals(storage, () => {
    const observedRenders = [];
    let latestSetter = null;

    function ClientProbe() {
      const [val, setVal] = usePersistedState(key, 'all');
      observedRenders.push(val);
      latestSetter = setVal;
      return React.createElement('span', null, val);
    }

    let root;
    act(() => {
      root = create(React.createElement(ClientProbe));
    });

    try {
      assert.equal(
        observedRenders[0],
        'all',
        'first client render must match SSR defaultValue to prevent React #418 hydration mismatch',
      );
      assert.equal(
        observedRenders[observedRenders.length - 1],
        'active',
        'post-mount useEffect must hydrate the stored value from localStorage',
      );
      assert.equal(root.toJSON().children.join(''), 'active');

      // Writing updates both state and localStorage
      act(() => {
        latestSetter('completed');
      });
      assert.equal(root.toJSON().children.join(''), 'completed');
      assert.equal(storage.getItem(key), JSON.stringify('completed'));
    } finally {
      act(() => root.unmount());
    }
  });
});

test('usePersistedState honors ttl, cleans up expired keys, and updates cleanly when key changes', () => {
  const usePersistedState = loadUsePersistedState();
  const ttl = 60_000;
  const storage = makeMemoryStorage({
    'k-valid': JSON.stringify({ __v: 'week', __exp: Date.now() + ttl }),
    'k-expired': JSON.stringify({ __v: 'stale', __exp: Date.now() - 1000 }),
  });

  withBrowserGlobals(storage, () => {
    const renders = [];

    function KeyProbe({ storageKey }) {
      const [val] = usePersistedState(storageKey, 'all', { ttl });
      renders.push({ storageKey, val });
      return React.createElement('span', null, val);
    }

    let root;
    act(() => {
      root = create(React.createElement(KeyProbe, { storageKey: 'k-valid' }));
    });

    try {
      assert.equal(renders[0].val, 'all', 'first client render uses defaultValue');
      assert.equal(root.toJSON().children.join(''), 'week', 'valid TTL entry hydrates');

      // Switch to an expired key: expired entry is removed and state resets to default
      act(() => {
        root.update(React.createElement(KeyProbe, { storageKey: 'k-expired' }));
      });
      assert.equal(storage.getItem('k-expired'), null, 'expired key is removed from localStorage');
      assert.equal(root.toJSON().children.join(''), 'all', 'expired key falls back to defaultValue');

      // Switch back to valid key then to an unset key
      act(() => {
        root.update(React.createElement(KeyProbe, { storageKey: 'k-valid' }));
      });
      assert.equal(root.toJSON().children.join(''), 'week');

      act(() => {
        root.update(React.createElement(KeyProbe, { storageKey: 'k-unset' }));
      });
      assert.equal(root.toJSON().children.join(''), 'all', 'unset key resets to defaultValue');
    } finally {
      act(() => root.unmount());
    }
  });
});

test('usePersistedState source does not read localStorage synchronously inside useState', () => {
  const useStateCall = HOOK_SOURCE.match(/useState\s*\(([\s\S]*?)\);/);
  assert.ok(useStateCall, 'usePersistedState calls useState');
  assert.doesNotMatch(
    useStateCall[1],
    /localStorage/,
    'useState initializer must never touch localStorage synchronously',
  );
});
