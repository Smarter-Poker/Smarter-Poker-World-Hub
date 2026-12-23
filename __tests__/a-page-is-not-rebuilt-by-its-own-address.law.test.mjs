/**
 * LAW: A PAGE IS NOT REBUILT BY A CHANGE TO ITS OWN ADDRESS (2026-12-22)
 *
 * _app.js keyed every page by the full URL. Opening the composer from the footer
 * removes ?compose=1 a moment later; that destroyed and rebuilt the whole social
 * page, and the text typed in between was lost. WebKit's share test found it.
 * The same key had already cost Reels, Horses, Bankroll, Video Library, Leaks,
 * Review, the sign-in pages and the Academy their state, one report at a time.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { transform } from 'sucrase';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const APP = read('pages/_app.js');

function load() {
  const listeners = new Set();
  const Router = { events: { on: (name, fn) => name === 'routeChangeStart' && listeners.add(fn), off: (_, fn) => listeners.delete(fn) } };
  const real = createRequire(import.meta.url);
  const { code } = transform(read('src/components/ui/PageErrorBoundary.jsx'), { transforms: ['jsx', 'imports'], production: true });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'React', code)(name => {
    if (name === 'next/router') return { __esModule: true, default: Router };
    if (name === 'react') return real('react');
    return { reportClientCrash() {}, isChunkError: () => false, canAutoReload: () => false };
  }, module, module.exports, React);
  return { ...module.exports, start: (url, shallow) => listeners.forEach(fn => fn(url, { shallow })), listeners };
}

/** The real hook and boundary around a page that counts its own mounts. */
function browser(first, keyFor = asPath => asPath) {
  const lib = load();
  const page = { mounts: 0, crash: false };
  let type;
  function Page() {
    const [text, setText] = React.useState('');
    React.useEffect(() => { page.mounts += 1; }, []);
    type = setText;
    if (page.crash) throw new Error('fixture crash');
    return React.createElement('p', null, 'text:' + text);
  }
  function App({ asPath }) {
    const key = lib.usePageInstanceKey(keyFor(asPath), asPath);
    return React.createElement(lib.default, { key, resetOn: asPath }, React.createElement(Page));
  }
  let view;
  act(() => { view = TestRenderer.create(React.createElement(App, { asPath: first })); });
  return {
    page, lib,
    type: text => act(() => type(text)),
    go: (asPath, { shallow = false, hash = false } = {}) => act(() => { if (!hash) lib.start(asPath, shallow); view.update(React.createElement(App, { asPath })); }),
    shows: () => JSON.stringify(view.toJSON()),
    close: () => act(() => view.unmount()),
  };
}

test('typing survives the address clean-up that follows opening the composer', () => {
  const b = browser('/hub/social-media?compose=1&shareVideo=abc');
  b.type('what I just typed');
  b.go('/hub/social-media?shareVideo=abc', { shallow: true });
  b.go('/hub/social-media', { shallow: true });
  assert.match(b.shows(), /what I just typed/);
  assert.equal(b.page.mounts, 1);
  b.close();
  assert.equal(b.lib.listeners.size, 0, 'the listener leaves with the app');
});

test('a real navigation still builds a new page, even back to an address it had before', () => {
  const b = browser('/hub/news?q=a');
  b.go('/hub/news', { shallow: true });
  assert.equal(b.page.mounts, 1);
  b.go('/hub/news?q=a');
  assert.equal(b.page.mounts, 2, 'the first address again, by a link');
  b.go('/hub/news?q=b');
  assert.equal(b.page.mounts, 3);
  b.go('/hub/reels', { shallow: true });
  assert.equal(b.page.mounts, 4, 'another path is another page, whatever it calls itself');
  b.close();
});

test('jumping to a #section keeps the page, whatever the last navigation was', () => {
  const b = browser('/hub/help');
  b.go('/hub/help?topic=chips');
  b.type('kept');
  b.go('/hub/help?topic=chips#cash-out', { hash: true });
  assert.match(b.shows(), /kept/);
  assert.equal(b.page.mounts, 2);
  b.close();
});

test('a render between a navigation starting and finishing changes nothing', () => {
  const b = browser('/hub/news');
  b.go('/hub/news?topic=wsop', { shallow: true });
  b.type('kept');
  act(() => b.lib.start('/hub/reels', false));
  b.type('kept too');
  assert.match(b.shows(), /kept too/);
  assert.equal(b.page.mounts, 1);
  b.close();
});

test('a crashed page recovers when its address changes, even by a shallow change', () => {
  const quiet = console.error; console.error = () => {};
  try {
    const b = browser('/hub/news?q=a');
    b.page.crash = true;
    b.type('x');
    assert.match(b.shows(), /Hit A Snag/);
    b.page.crash = false;
    b.go('/hub/news', { shallow: true });
    assert.doesNotMatch(b.shows(), /Hit A Snag/);
    b.close();
  } finally { console.error = quiet; }
});

test('the app takes the page key from the rule, and never from the URL directly', () => {
  assert.match(APP, /const pageInstanceKey = usePageInstanceKey\(pageErrorBoundaryKey, router\.asPath\);/);
  assert.match(APP, /<PageErrorBoundary key=\{pageInstanceKey\} resetOn=\{router\.asPath\}>/);
  assert.doesNotMatch(APP, /key=\{(?:router\.asPath|pageErrorBoundaryKey)\}/);
});

test('restoring a draft never replaces words already in the composer', () => {
  const composer = read('src/components/social/SharedPostCreator.jsx');
  assert.match(composer, /if \(draft\) setContent\(\(current\) => current \|\| draft\);/);
  assert.doesNotMatch(composer, /setContent\(draft\)/);
});

test('no component anywhere is keyed by the whole address', () => {
  // pages/room-live.js keyed a live broadcast this way (found 2026-12-22): one
  // later query or #hash change would have restarted the camera mid-stream.
  const files = execFileSync('git', ['ls-files', 'pages', 'src'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
    .split('\n').filter(file => /\.(jsx?|tsx?)$/.test(file));
  assert.ok(files.length > 500);
  const keyed = files.filter(file => /\bkey=\{[^}]*\b(?:asPath|location\.(?:href|search|hash))\b/.test(read(file).replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '')));
  assert.deepEqual(keyed, []);
});
