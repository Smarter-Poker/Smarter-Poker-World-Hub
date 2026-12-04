/**
 * A late height change can match the reader's first swipe on the Trivia lobby.
 * At scrollTop zero, natural growth preserves that zero position. Away from
 * the top, a browser with scroll anchoring can move by exactly the growth.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const { transformSync } = require('esbuild');

const SOURCE = readFileSync(new URL('../src/components/ui/BottomNavBar.jsx', import.meta.url), 'utf8');
const lucideNames = SOURCE.match(/import \{([^}]+)\} from 'lucide-react'/)[1].split(',').map((n) => n.trim()).filter(Boolean);
const Stub = () => null;
const stubs = {
  react: React,
  'next/head': Stub,
  'next/link': Stub,
  'next/router': { useRouter: () => ({ asPath: '/', pathname: '/', events: { on() {}, off() {} } }) },
  'lucide-react': Object.fromEntries(lucideNames.map((name) => [name, Stub])),
  '../../hooks/useUnreadCount': { useUnreadCount: () => 0 },
  '../../stores/pageOverlayStore': { openPageOverlay() {} },
  '../../config/worldFooterNavigation': { getFallbackFooter: () => null, resolveWorldFooter: () => null },
};

const frames = [];
let listener = null;
let contentHeight = 2856;
let scrollY = 0;
let anchors = false;

const fakeDocument = {
  documentElement: { get scrollTop() { return scrollY; }, get scrollHeight() { return contentHeight; } },
  body: { scrollTop: 0 },
  addEventListener(type, fn) { if (type === 'scroll') listener = fn; },
  removeEventListener(type, fn) { if (type === 'scroll' && listener === fn) listener = null; },
};
const fakeWindow = {
  get scrollY() { return scrollY; },
  innerHeight: 844,
  CSS: { supports: (property, value) => property === 'overflow-anchor' && value === 'auto' && anchors },
  requestAnimationFrame(callback) { frames.push(callback); return frames.length; },
  cancelAnimationFrame() {},
};

const loaded = { exports: {} };
const code = transformSync(SOURCE, { loader: 'jsx', format: 'cjs' }).code;
new Function('require', 'module', 'exports', code)(
  (name) => { if (!(name in stubs)) throw new Error(`unstubbed import ${name}`); return stubs[name]; },
  loaded,
  loaded.exports,
);
const { useHideOnScroll } = loaded.exports;

let current;
function Harness() { current = useHideOnScroll(true, '/hub/trivia'); return null; }

function run(t, { browserAnchors, startingOffset }) {
  // The aggregate guard imports every test in one process. Install this
  // browser only while this case runs, so later imports keep Node's globals.
  for (const [key, value] of Object.entries({
    window: fakeWindow, document: fakeDocument, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  frames.length = 0;
  listener = null;
  anchors = browserAnchors;
  contentHeight = 2856;
  scrollY = startingOffset;
  let root;
  try {
    act(() => { root = create(React.createElement(Harness)); });
    // Deliver the growth and the movement as one scroll observation.
    contentHeight = 3456;
    scrollY += 600;
    act(() => {
      listener({ target: fakeDocument });
      frames.splice(0).forEach((callback) => callback(0));
    });
    return current.hidden;
  } finally {
    if (root) act(() => root.unmount());
  }
}

test('the first swipe from the top hides the footer even when growth matches travel', (t) => {
  assert.equal(run(t, { browserAnchors: true, startingOffset: 0 }), true);
});

test('a scroller without anchoring counts matching growth and travel as reader movement', (t) => {
  assert.equal(run(t, { browserAnchors: false, startingOffset: 300 }), true);
});

test('a scroller that can anchor keeps the footer in place when content grows above the reader', (t) => {
  assert.equal(run(t, { browserAnchors: true, startingOffset: 300 }), false);
});
