// LAW (2026-12-10): NO INLINE EVENT HANDLER ATTRIBUTES.
//
// The site's Content-Security-Policy ENFORCES script-src-attr 'none'
// (next.config.js, enforcedCsp). Every onerror="...", onclick="...",
// onload="..." attribute the browser meets is refused, because an injected
// <img src=x onerror=...> is exactly what that directive exists to stop. So
// none of our own markup may carry one: the attribute would silently do
// nothing in production.
//
// The last ones were the Poker Near Me map markers and dossiers
// (src/components/poker-near-me/mapPresentation.js: a broken logo swapped to
// the crest), the offline page's Try Again button, the newsletter label print
// window and the dev-only HMR banner. They now use a data attribute plus
// addEventListener (one capture-phase document listener for the map images).
//
// The scan covers every source file and every public HTML page, in strings and
// templates as well as markup. JSX props (onClick={...}) are not attributes in
// the output HTML and do not match.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROOTS = ['src', 'pages', 'public', 'lib', 'components', 'app'];
const HANDLER = /<[a-zA-Z][^<>]*?\son[a-z]{3,25}\s*=\s*(?:\\?["']|[^\s>{"'\\])/g;

function* sourceFiles(dir) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) { yield* sourceFiles(rel); continue; }
    if (!/\.(jsx?|tsx?|mjs|cjs|html?)$/.test(entry.name)) continue;
    if (/\.test\.|\.spec\./.test(entry.name)) continue;
    // Third-party bundles vendored into public/ are not our markup.
    if (/\.min\.js$/.test(entry.name)) continue;
    yield rel;
  }
}

function stripComments(src, isHtml) {
  if (isHtml) return src.replace(/<!--[\s\S]*?-->/g, '');
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l))
    .join('\n');
}

export function inlineHandlerOffenders() {
  const offenders = [];
  for (const root of ROOTS) {
    for (const rel of sourceFiles(root)) {
      const isHtml = /\.html?$/.test(rel);
      const src = stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'), isHtml);
      // Code that DETECTS or STRIPS handlers (sanitizers) writes them inside
      // regular expressions; a line built as a RegExp is not markup.
      for (const line of src.split('\n')) {
        if (/new RegExp\(|\.replace\(\/|\.test\(|\.match\(\//.test(line)) continue;
        for (const m of line.matchAll(HANDLER)) offenders.push(`${rel}: ${m[0].slice(0, 90)}`);
      }
    }
  }
  return offenders;
}

test('no source file or public page writes an inline on*= handler attribute', () => {
  assert.deepEqual(inlineHandlerOffenders(), []);
});

test('the detector sees the shapes that used to ship', () => {
  for (const sample of [
    `<img class="x" src="\${logo}" alt="" onerror="this.src='/a.webp';" />`,
    '<button onclick="window.location.reload()">Try Again</button>',
    '<img src=x onerror=alert(1)>',
  ]) {
    assert.ok([...sample.matchAll(HANDLER)].length === 1, sample);
  }
  assert.equal([...'<button onClick={() => go()}>'.matchAll(HANDLER)].length, 0, 'JSX props are not attributes');
});

test('the map fallbacks use a data attribute and one document listener', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/poker-near-me/mapPresentation.js'), 'utf8');
  assert.match(src, /data-pnm-fallback="logo"/);
  assert.doesNotMatch(src, /data-pnm-fallback="tour-code"|smarter-poker-crest/);
  assert.match(src, /addEventListener\('error', handlePokerMapImageError, true\)/);
});

test('enforced policy refuses inline handlers', () => {
  const config = fs.readFileSync(path.join(ROOT, 'next.config.js'), 'utf8');
  const enforced = config.match(/const enforcedCsp = \[([\s\S]*?)\]\.join/);
  assert.ok(enforced && enforced[1].includes(`"script-src-attr 'none'"`));
});

test('the fallback listener removes a broken logo once without substituting another identity', async () => {
  const listeners = [];
  globalThis.document = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }) };
  const mod = await import('../src/components/poker-near-me/mapPresentation.js');
  // The shared run imports every file before any test. A sibling that loads
  // mapPresentation first does so with no document, so the module-level install
  // is a no-op. Install on this document; a second call is ignored.
  mod.installPokerMapImageFallbacks(globalThis.document);
  delete globalThis.document;
  assert.ok(listeners.some((l) => l.type === 'error' && l.capture === true && l.fn === mod.handlePokerMapImageError));

  const attrs = new Map([['data-pnm-fallback', 'logo'], ['src', '/bad.webp']]);
  let removed = 0;
  const img = {
    remove() { removed++; },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  };
  assert.equal(mod.handlePokerMapImageError({ target: img }), true);
  assert.equal(removed, 1);
  assert.equal(attrs.get('src'), '/bad.webp');
  assert.equal(mod.handlePokerMapImageError({ target: img }), false, 'a second failure does not loop');

  const code = { style: { display: 'none' } };
  const tour = { style: {}, nextElementSibling: code, getAttribute: () => 'tour-code', removeAttribute() {} };
  assert.equal(mod.handlePokerMapImageError({ target: tour }), true);
  assert.equal(tour.style.display, 'none');
  assert.equal(code.style.display, 'grid');
  assert.equal(mod.handlePokerMapImageError({ target: {} }), false);
});
