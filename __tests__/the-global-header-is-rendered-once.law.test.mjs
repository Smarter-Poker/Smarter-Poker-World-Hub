/**
 * THE GLOBAL HEADER IS RENDERED ONCE (2026-11-28)
 *
 * UniversalHeader used to escape page-owned stacking contexts with
 * createPortal(header, document.body) once it mounted. The server HTML could
 * not contain the portal, so every page load built the header in place, then
 * destroyed it and built it again in <body> after hydration (1.2 to 2.1 s on
 * a phone). The rebuilt artwork became /hub/training's last LCP element, and
 * the rebuilt <img> fetched the 296 KB desktop PNG fallback on every page,
 * because React sets an element's attributes before it appends the element to
 * its parent: the src was read while the <img> was outside its <picture>.
 *
 * Laws:
 *   1. _app renders GlobalHeaderSlot as the last child of the React root,
 *      outside the font wrapper and every page shell, and UniversalHeader
 *      hands its <header> to it from the first render (no post-mount portal).
 *   2. The slot's store offers during render only until the slot mounts,
 *      drops a header that never committed, and updates in place afterwards.
 *   3. #__next, the header's only ancestor besides <body> and <html>, is not a
 *      stacking context or a containing block for fixed descendants.
 *   4. The November 29 native surface uses hashed AVIF-first CSS atlases
 *      with WebP fallbacks. No consumer references the full desktop PNG;
 *      the live member portrait is the only image element.
 *   5. e2e/mobile-budget.spec.ts measures both in a browser: no header is
 *      removed after it is parsed, and the PNG is never requested.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const header = read('src/components/ui/UniversalHeader.js');
const app = read('pages/_app.js');
const surface = read('src/components/ui/ApprovedHeaderSurface.jsx');
const skin = read('src/components/ui/approvedHeaderSkin.js');

function loadStore() {
  const start = header.indexOf('export function createGlobalHeaderStore() {');
  const end = header.indexOf('\nconst sameHeaders', start);
  assert.ok(start > 0 && end > start, 'createGlobalHeaderStore is defined in UniversalHeader.js');
  const source = header.slice(start, end).replace(/^export /, '');
  // eslint-disable-next-line no-new-func
  return new Function(`${source}\nreturn createGlobalHeaderStore;`)();
}

test('_app renders the slot as the last child of the React root, inside its provider', () => {
  assert.match(app, /const \[globalHeaderStore\] = useState\(createGlobalHeaderStore\);/);
  assert.match(app, /<SWRConfig[^>]*>\s*<GlobalHeaderSlotContext\.Provider value=\{globalHeaderStore\}>\s*<div/);
  assert.match(
    app,
    /<\/div>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?<GlobalHeaderSlot store=\{globalHeaderStore\} \/>\s*<\/GlobalHeaderSlotContext\.Provider>\s*<\/SWRConfig>\s*\);\s*\}/,
  );
  assert.equal(app.match(/<GlobalHeaderSlot /g)?.length, 1, 'exactly one slot');
});

test('UniversalHeader hands its header to the slot from the first render', () => {
  assert.match(header, /const globalHeader = \(\s*<header className="approved-global-header"/);
  assert.match(header, /const headerInPlace = useGlobalHeaderSlot\(globalHeader, isMounted\);/);
  assert.match(header, /\{headerInPlace\}/);
  assert.doesNotMatch(header, /renderHeader/);
  const hook = header.slice(header.indexOf('export function useGlobalHeaderSlot('));
  const body = hook.slice(0, hook.indexOf('\n}\n'));
  assert.match(body, /if \(store\) store\.offer\(id, header\);/);
  assert.match(body, /if \(store\) return null;/);
  // Only an isolated render outside the provider may still portal.
  assert.ok(body.indexOf('if (store) return null;') < body.indexOf('createPortal('));
  assert.equal(header.match(/createPortal\(/g)?.length, 1, 'the fallback is the only portal');
  // Positional keys keep the same header DOM across route changes.
  assert.match(header, /headers\.map\(\(header, index\) => <Fragment key=\{index\}>\{header\}<\/Fragment>\)/);
});

test('the store offers only before the slot mounts and drops what never committed', () => {
  const createGlobalHeaderStore = loadStore();
  const store = createGlobalHeaderStore();
  let emits = 0;
  store.subscribe(() => { emits += 1; });
  store.offer('a', 'A0');
  store.offer('b', 'B0');
  assert.deepEqual(store.snapshot(), ['A0', 'B0'], 'the hydration pass renders what was offered');
  store.publish('a', 'A1');
  assert.equal(emits, 0, 'nothing is emitted before the slot mounts');
  store.mount();
  assert.deepEqual(store.snapshot(), ['A1'], 'a header that never committed is dropped');
  store.offer('c', 'C0');
  assert.deepEqual(store.snapshot(), ['A1'], 'render-phase offers stop once the slot mounted');
  store.release('a');
  store.publish('d', 'D0');
  assert.deepEqual(store.snapshot(), ['D0'], 'the next route takes the same position');
  assert.equal(emits, 2);
});

test('#__next is neither a stacking context nor a containing block for the header', () => {
  const css = read('src/index.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((rule) => rule[1].split(',').some((selector) => /^#__next$/.test(selector.trim())));
  assert.ok(rules.length > 0, 'src/index.css still styles #__next');
  for (const [, , declarations] of rules) {
    assert.doesNotMatch(declarations, /(^|;|\s)(z-index|transform|filter|perspective|isolation|contain|will-change|opacity|backdrop-filter)\s*:/);
  }
});

test('the native header never introduces a full PNG request while the live portrait stays independent', () => {
  assert.match(header, /<ApprovedHeaderSurface\b/);
  assert.match(surface, /import \{ approvedHeaderAssets, approvedHeaderCss \} from '\.\/approvedHeaderSkin'/);
  assert.match(surface, /dangerouslySetInnerHTML=\{\{ __html: approvedHeaderCss \}\}/);
  assert.match(skin, /image-set\(url\("\$\{asset\.avif\}"\) type\("image\/avif"\), url\("\$\{asset\.webp\}"\) type\("image\/webp"\)\)/);
  for (const source of [header, surface, skin]) {
    assert.doesNotMatch(source, /global-header-desktop\.png/);
    const withoutHistoricalComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(withoutHistoricalComments, /<picture\b/);
  }
  assert.equal(surface.match(/<img\b/g)?.length, 1, 'the only image element is the changing member portrait');
  assert.match(surface, /src=\{avatarSrc \|\| '\/default-avatar\.png'\}/);
});

test('the mobile budget measures the rebuild and the PNG in a browser', () => {
  const spec = read('e2e/mobile-budget.spec.ts');
  assert.match(spec, /global-header-desktop\\\.png/);
  assert.match(spec, /expect\(headerPngRequests, `\$\{route\} downloaded the desktop header PNG fallback`\)\.toEqual\(\[\]\);/);
  assert.match(spec, /expect\(metrics\.headerRemovals, `\$\{route\} removed and rebuilt the global header after it was parsed`\)\.toBe\(0\);/);
});

test('no page or component suppresses UniversalHeader SSR with dynamic(..., { ssr: false })', () => {
  // _app.js already imports UniversalHeader statically, so dynamic(..., { ssr: false })
  // saves zero client bytes and strips <header class="approved-global-header"> and its
  // three AVIF preloads from SSR HTML, causing a post-hydration pop-in.
  // Diamond Store keeps an explicit SSR-safe ApprovedHeaderSurface reserve pinned by
  // __tests__/diamond-store-phase-20.test.mjs.
  const ALLOWED_RESERVE_ONLY = new Set(['pages/hub/diamond-store.js']);
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (entry === 'node_modules' || entry === '.next') continue;
        walk(full);
      } else if (/\.(jsx?|tsx?|mjs)$/.test(entry)) {
        const rel = relative(ROOT, full).replaceAll('\\', '/');
        if (ALLOWED_RESERVE_ONLY.has(rel)) continue;
        const src = readFileSync(full, 'utf8');
        if (/dynamic\(\s*\(\)\s*=>\s*import\(['"][^'"]*UniversalHeader['"]\)[\s\S]{0,120}?ssr\s*:\s*false/.test(src)) {
          offenders.push(rel);
        }
      }
    }
  };
  walk(join(ROOT, 'pages'));
  walk(join(ROOT, 'src'));
  assert.deepEqual(offenders, [], `Pages/components must import UniversalHeader statically so GlobalHeaderSlot renders it in SSR HTML: ${offenders.join(', ')}`);
});
