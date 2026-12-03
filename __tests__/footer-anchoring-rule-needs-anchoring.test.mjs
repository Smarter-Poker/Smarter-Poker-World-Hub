/**
 * The footer's "the page moved, not the reader" rule (moved == grew) exists to
 * recognise the browser's scroll anchoring. A browser that does not anchor
 * (WebKit: CSS.supports('overflow-anchor', 'auto') === false) never moves the
 * page for a layout change, so there the equality is a coincidence and must
 * not swallow a reader's downward travel. Caught by the Required browser gates
 * footer-webkit pass on /hub/trivia, 2026-12-03 (PRs #3611, #3630).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const { transformSync } = require('esbuild');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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
globalThis.document = fakeDocument;
globalThis.window = {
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

function run({ browserAnchors }) {
  anchors = browserAnchors;
  contentHeight = 2856;
  scrollY = 0;
  let root;
  act(() => { root = create(React.createElement(Harness)); });
  // The footer contract's sequence as WebKit delivers it: the page is forced to
  // 400vh (2856 -> 3456) and the 200 and 600 steps coalesce into ONE event at 600.
  contentHeight = 3456;
  scrollY = 600;
  act(() => {
    listener({ target: fakeDocument });
    frames.splice(0).forEach((callback) => callback(0));
  });
  const hidden = current.hidden;
  act(() => root.unmount());
  return hidden;
}

test('without scroll anchoring, a jump that matches the growth is still the reader travelling down', () => {
  assert.equal(run({ browserAnchors: false }), true, 'WebKit: the bar must drop on a 600px downward jump');
});

test('with scroll anchoring the page-moved rule still applies (unchanged behaviour)', () => {
  assert.equal(run({ browserAnchors: true }), false, 'an anchoring browser moved the page by exactly the growth');
});

test('the rule is gated on the browser actually anchoring', () => {
  assert.match(SOURCE, /window\.CSS\.supports\('overflow-anchor', 'auto'\)/);
  assert.match(SOURCE, /if \(browserAnchorsScroll && previousHeight > 0 && grew !== 0/);
});
