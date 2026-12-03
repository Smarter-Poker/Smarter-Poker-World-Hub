/**
 * THE /hub/commander PLAYER PAGES ARE #SMARTERDESIGN (Dan, 2026-11-27, BINDING).
 *
 * Dan: "CLUB COMMANDER NEEDS THE SAME #SMARTERDESIGN UPGRADE TO EVERY SINGLE
 * PAGE, SUBPAGE, BUTTON AND EVERYTHING ELSE, EXACTLY LIKE WE'VE DONE FOR EVERY
 * OTHER WORLD HUB PAGE." The staff app shipped in Commander #166. These are the
 * 37 player pages under pages/hub/commander, which were still on the Facebook
 * dark palette and the retired "futuristic" chrome (rivets, corner lights, glow
 * strips) until 2026-11-28.
 *
 * Pinned here:
 *   1. No prohibited hue (yellow, gold, amber, purple, violet, lavender, pink,
 *      magenta) anywhere in the player pages, their components or their
 *      stylesheet - checked by actual hue, not by a list, because the palette
 *      script's fixed map missed #FCD34D, #4C1D95, #CD7F32 and #C5962E.
 *   2. The palette script's --check is clean on the same trees.
 *   3. The stylesheet's #SMARTERDESIGN layer: retired decoration never renders,
 *      and both header forms (.cmd-header-full and a <header> .cmd-header-bar)
 *      are page image headers.
 *   4. CommanderPageShell supplies the scene, the one painted "?" and seats the
 *      hamburger beside it inside the header, never over it.
 *   5. Every page on the shell renders a page header, except the two screens
 *      that are not pages (a transient join status card and a TV clock).
 *   6. No static description sentence under a header title: contextual
 *      descriptions live behind the "?" (docs/SMARTERDESIGN.md).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const PAGES_DIR = 'pages/hub/commander';
const TREES = [PAGES_DIR, 'src/components/commander', 'src/styles/commander-futuristic.css'];
const SHELL = 'src/components/commander/CommanderPageShell.jsx';
const CSS = 'src/styles/commander-futuristic.css';

function walk(rel) {
  const abs = path.join(ROOT, rel);
  if (fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).flatMap((name) => (name.startsWith('.') ? [] : walk(path.join(rel, name))));
}
const sourceFiles = () => TREES.flatMap(walk).filter((f) => /\.(m?jsx?|tsx?|css)$/.test(f));
const maskComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function hsl(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (hue < 0) hue += 360;
  return { h: hue, s, l };
}
export function prohibitedHue(hex) {
  const { h, s, l } = hsl(hex);
  if (s < 0.3 || l < 0.12 || l > 0.95) return null;
  if (h >= 28 && h < 70) return 'yellow/gold/amber';
  if (h >= 255 && h < 345) return 'purple/violet/pink/magenta';
  return null;
}

test('the hue rule itself: gold and purple are caught, the #SMARTERDESIGN palette is not', () => {
  for (const hex of ['#FCD34D', '#F59E0B', '#D4AF37', '#CD7F32', '#C5962E', '#4C1D95', '#8B5CF6', '#EC4899', '#D946EF']) {
    assert.ok(prohibitedHue(hex), `${hex} must be prohibited`);
  }
  for (const hex of ['#040D18', '#0A1829', '#F2F7FF', '#BDD0E2', '#86DAFF', '#22D3EE', '#0C55C0', '#1981EC', '#5AA9FF', '#31A24C', '#EF4444', '#445E77']) {
    assert.equal(prohibitedHue(hex), null, `${hex} is an approved colour`);
  }
});

test('no prohibited hue anywhere in the Commander player pages, components or stylesheet', () => {
  const offenders = [];
  for (const file of sourceFiles()) {
    const src = maskComments(read(file));
    for (const m of src.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])/g)) {
      const why = prohibitedHue(m[0]);
      if (why) offenders.push(`${file}:${src.slice(0, m.index).split('\n').length} ${m[0]} (${why})`);
    }
    for (const m of src.matchAll(/\b(?:text|bg|border|from|via|to|ring|fill|stroke)-(?:yellow|amber|purple|violet|fuchsia|pink)-\d{2,3}\b/g)) {
      offenders.push(`${file}:${src.slice(0, m.index).split('\n').length} ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('the palette migration has nothing left to change on these trees', () => {
  const out = execFileSync(process.execPath, ['scripts/smarterdesign-palette.mjs', '--check', PAGES_DIR, 'src/components/commander', 'vendor/commander-shared/src'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /would change 0 file\(s\)/i);
});

test('the stylesheet carries the #SMARTERDESIGN layer and both header forms are image headers', () => {
  const css = read(CSS);
  const layer = css.slice(css.indexOf('#SMARTERDESIGN LAYER'));
  assert.ok(css.includes('#SMARTERDESIGN LAYER'), 'the layer is missing');
  assert.match(layer, /\.cmd-rivet, \.cmd-rivet-sm, \.cmd-light, \.cmd-glow-strip, \.cmd-pipe, \.cmd-pipe-h \{ display: none !important; \}/);
  for (const selector of ['.cmd-header-full', 'header.cmd-header-bar']) {
    assert.ok(layer.includes(`${selector}::before`), `${selector} has no scene layer`);
    assert.ok(layer.includes(`${selector} h1`), `${selector} title is not styled`);
  }
  assert.match(layer, /var\(--sd-scene, none\)/);
  assert.doesNotMatch(layer, /\.cmd-header-full > \*,|header\.cmd-header-bar > \* \{/, 'the corner reservation must not pad the painted "?" itself');
  assert.match(layer, /> \*:not\(\.sd-header-help\)/);
  assert.match(layer, /\.cmd-page \.uppercase,[\s\S]*?\.cmd-header-bar-text \{\s*text-transform: capitalize;/, 'labels read in Title Case, never forced capitals');
  assert.match(layer, /chrome-readout\.webp/);
  assert.match(layer, /chrome-active-v2\.webp/);
});

test('CommanderPageShell gives every page the global header, its scene and one painted "?"', () => {
  const shell = maskComments(read(SHELL));
  assert.match(shell, /export function sceneFor\(/);
  assert.match(shell, /--sd-scene/);
  assert.match(shell, /querySelector\('header\.cmd-header-full, header\.cmd-header-bar'\)/);
  assert.equal((shell.match(/className="sd-header-help"/g) || []).length, 1, 'exactly one painted "?"');
  assert.match(shell, /SD_HEADER_HELP_ICON/);
  assert.match(shell, /import UniversalHeader from '\.\.\/ui\/UniversalHeader'/);
  assert.match(shell, /<UniversalHeader \/>/, 'every player page shows the approved global header');
  assert.doesNotMatch(shell, /position: 'fixed'|commander-page-shell__menu-trigger/, 'no floating hamburger over the painted "?"');
  for (const match of shell.matchAll(/\['(\/hub\/commander[^']*)', '([\w-]+)'\]/g)) {
    const art = `public/images/smarterdesign/headers/${match[2]}-scene.webp`;
    assert.ok(fs.existsSync(path.join(ROOT, art)), `${match[1]} points at missing art ${art}`);
  }
});

const NOT_PAGES = new Set([
  'pages/hub/commander/home-games/join.js', // a transient join status card
  'pages/hub/commander/tournament/[id]/clock.js', // a TV tournament clock
]);

test('every Commander player page renders a page image header', () => {
  const missing = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    if (NOT_PAGES.has(file)) continue;
    const src = read(file);
    if (!/CommanderPageShell/.test(src)) {
      missing.push(`${file} (not on CommanderPageShell)`);
      continue;
    }
    if (!/<header className="(?:cmd-header-full|cmd-header-bar)\b/.test(src)) missing.push(`${file} (no page header)`);
  }
  assert.deepEqual(missing, []);
});

test('no static description sentence under a header title', () => {
  const offenders = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const src = read(file);
    for (const header of src.matchAll(/<header className="(?:cmd-header-full|cmd-header-bar)[^"]*">([\s\S]*?)<\/header>/g)) {
      for (const p of header[1].matchAll(/<p[^>]*>([^<{]*)<\/p>/g)) {
        const text = p[1].trim();
        if (text.split(/\s+/).length >= 3) offenders.push(`${file}: "${text}"`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('no return link inside an image header; it sits directly above it', () => {
  const inside = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const src = read(file);
    for (const header of src.matchAll(/<header className="(?:cmd-header-full|cmd-header-bar)[^"]*">([\s\S]*?)<\/header>/g)) {
      if (/<(?:ArrowLeft|ChevronLeft)\b|router\.back\(\)/.test(header[1])) inside.push(file);
    }
    for (const row of src.matchAll(/<div className="cmd-back-row">[\s\S]*?<\/div>\s*([\s\S]{0,400})/g)) {
      assert.match(row[1], /^(?:\{\/\*[\s\S]*?\*\/\}\s*)?<header className="(?:cmd-header-full|cmd-header-bar)/, `${file}: the back row must sit directly above the image header`);
    }
  }
  assert.deepEqual(inside, []);
  const css = read(CSS);
  assert.match(css, /\.cmd-back-row \{/);
  assert.match(css, /\.cmd-back-link \{[\s\S]*?min-height: 44px;[\s\S]*?chrome-row\.webp/);
});

test('tabs are the shared chrome tab, cobalt when selected, never a cyan outline', () => {
  const offenders = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const src = read(file);
    if (/\?\s*'bg-\[#132240\] text-\[#22D3EE\][^']*border-\[#22D3EE\]/.test(src)) offenders.push(file);
  }
  assert.deepEqual(offenders, []);
  const css = read(CSS);
  assert.match(css, /\.cmd-tab \{[\s\S]*?min-height: 44px;[\s\S]*?chrome-row\.webp/);
  assert.match(css, /\.cmd-tab--active \{[\s\S]*?chrome-active-v2\.webp/);
});

test('every state of every player page renders inside the shell (page layout), not only the content state', () => {
  // Most pages return their loading, not-found and error screens before
  // reaching their own <CommanderPageShell>, so those screens showed no
  // global header. Each page now declares commanderPageLayout, which
  // pages/_app.js applies around the whole page.
  const app = read('pages/_app.js');
  assert.match(app, /typeof Component\.getLayout === 'function' \? Component\.getLayout : \(page\) => page/);
  assert.match(app, /\{renderWithPageLayout\(<Component \{\.\.\.pageProps\} \/>\)\}/);
  const shell = read(SHELL);
  assert.match(shell, /export function commanderPageLayout\(page\)/);
  assert.match(shell, /if \(insideShell\) return <>\{children\}<\/>;/, 'a nested shell must render its children only');
  const missing = walk(PAGES_DIR)
    .filter((f) => f.endsWith('.js'))
    .filter((f) => !/\n\w+\.getLayout = commanderPageLayout;\n?$/.test(read(f)));
  assert.deepEqual(missing, []);
});

test('every player page resolves to a scene of its own family, and reuse only comes down', () => {
  // 2026-11-28: 37 pages were on 13 scenes, first-hit and any-character
  // matching gave /tournaments and /venues the /tournament and /venue art.
  // sceneFor now takes the longest prefix that ends on a path segment.
  const shell = maskComments(read(SHELL));
  assert.match(shell, /pathname\.startsWith\(prefix \+ '\/'\)/, 'prefixes match on a path segment');
  assert.doesNotMatch(shell, /pathname\.startsWith\(prefix\)\)/, 'no any-character prefix match');
  const scenes = [...shell.matchAll(/\['(\/hub\/commander[^']*)', '([\w-]+)'\]/g)].map((m) => [m[1], m[2]]);
  const sceneFor = (p) => {
    let best = null;
    for (const [prefix, art] of scenes) {
      if ((p === prefix || p.startsWith(`${prefix}/`)) && (!best || prefix.length > best[0].length)) best = [prefix, art];
    }
    return best;
  };
  const routes = walk(PAGES_DIR)
    .filter((f) => f.endsWith('.js'))
    .map((f) => `/${f.replace(/^pages\//, '').replace(/\.js$/, '').replace(/\/index$/, '')}`);
  assert.equal(routes.length, 37);
  const byArt = new Map();
  for (const route of routes) {
    const hit = sceneFor(route);
    assert.ok(hit, `${route} has no scene`);
    if (route !== '/hub/commander') assert.notEqual(hit[0], '/hub/commander', `${route} falls back to the Commander home scene`);
    if (!byArt.has(hit[1])) byArt.set(hit[1], new Set());
    byArt.get(hit[1]).add(hit[0].split('/')[3] || '');
  }
  for (const [art, families] of byArt) {
    const fams = [...families].map((f) => f.replace(/s$/, ''));
    assert.equal(new Set(fams).size, 1, `${art} is shared across page families: ${[...families].join(', ')}`);
  }
  const reuse = routes.length - byArt.size;
  assert.ok(reuse <= 7, `scene reuse ${reuse} (cap 7)`);
  assert.equal(sceneFor('/hub/commander/tournaments')[1] === sceneFor('/hub/commander/tournament/[id]/my-status')[1], false);
});

test('user-facing strings on the player pages are Title Case (toasts, empty states, accessible names)', () => {
  // Every word capitalised, the house style ("Back To Dashboard"). Data sent to
  // the API (reason fields), headers and URLs are not UI and are skipped.
  const NOT_UI = /(?:console\.\w+\(\s*|(?:p_reason|reason|Authorization|import|from|className)\s*[:=(]?\s*)$/;
  const offenders = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const lines = maskComments(read(file)).split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(/(?<![\w.[])(['"])([A-Z][a-z]+(?: [A-Za-z()&,.:-]+){1,9})\1/g)) {
        if (NOT_UI.test(line.slice(0, m.index)) || /Bearer /.test(m[2])) continue;
        const words = m[2].match(/[A-Za-z][A-Za-z']*/g) || [];
        if (words.slice(1).some((w) => /^[a-z]/.test(w) && w !== 'e' && w !== 'g')) offenders.push(`${file}:${i + 1} ${m[2]}`);
      }
      for (const m of line.matchAll(/(?:aria-label|placeholder|title|alt)="([A-Z][^"]{2,140})"/g)) {
        if (m[1].includes('/') && !m[1].includes(' / ')) continue;
        const words = m[1].match(/[A-Za-z][A-Za-z']*/g) || [];
        if (words.slice(1).some((w) => /^[a-z]/.test(w) && w !== 'e' && w !== 'g')) offenders.push(`${file}:${i + 1} ${m[1]}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test('no useEffect in /hub/commander returns null (prevents React destroy crash)', () => {
  const offenders = [];
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const src = maskComments(read(file));
    for (const m of src.matchAll(/\buseEffect\s*\(\s*\(\s*\)\s*=>\s*\{([\s\S]{0,300}?)\}/g)) {
      if (/\breturn\s+null\s*;/.test(m[1])) {
        const line = src.slice(0, m.index).split('\n').length;
        offenders.push(`${file}:${line}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('every useSWR in /hub/commander is hydration-gated and profile pages use distinct cache keys', () => {
  const ungated = [];
  const profileKeys = new Map();
  for (const file of walk(PAGES_DIR).filter((f) => f.endsWith('.js'))) {
    const src = maskComments(read(file));
    for (const m of src.matchAll(/\buseSWR\s*\(\s*([^,\n]+)/g)) {
      const keyExpr = m[1].trim();
      const line = src.slice(0, m.index).split('\n').length;
      const isGated = /\?/.test(keyExpr)
        || (keyExpr === 'swrKey' && /const swrKey = [^\n]*\bmounted\b[^\n]*\?/.test(src));
      if (!isGated) ungated.push(`${file}:${line} (${keyExpr})`);
      if (file.startsWith('pages/hub/commander/profile/')) {
        const keyLit = keyExpr.match(/['"]([^'"]+)['"]/);
        if (keyLit) {
          const prev = profileKeys.get(keyLit[1]);
          if (prev && prev !== file) {
            ungated.push(`${file}:${line} shares SWR key "${keyLit[1]}" with ${prev}`);
          }
          profileKeys.set(keyLit[1], file);
        }
      }
    }
  }
  assert.deepEqual(ungated, []);
});

test('not-seated / not-found / checked-in screens still render their #SmarterDesign image header', () => {
  const cases = [
    ['pages/hub/commander/services/index.js', 'if (!session) {', 'cmd-header-full'],
    ['pages/hub/commander/check-in/[venueId].js', 'if (!venue) {', 'cmd-header-full'],
    ['pages/hub/commander/check-in/[venueId].js', 'if (checkedIn) {', 'cmd-header-full'],
    ['pages/hub/commander/hand-history/[handId].js', 'if (!hand) {', 'cmd-header-bar'],
    ['pages/hub/commander/tournament/[id]/register.js', 'if (!tournament) {', 'cmd-header-full'],
    ['pages/hub/commander/leagues/[id].js', 'if (!league) {', 'cmd-header-bar'],
    ['pages/hub/commander/squads/[id].js', 'if (error && !squad) {', 'cmd-header-bar'],
    ['pages/hub/commander/tournament/[id]/my-status.js', 'if (!tournament) return (', 'cmd-header-bar'],
    ['pages/hub/commander/home-games/[id].js', 'if (!group) {', 'cmd-header-bar'],
    ['pages/hub/commander/home-games/[id]/manage.js', 'if (group && currentUserId && !isGroupStaff) {', 'cmd-header-bar'],
    ['pages/hub/commander/venue/[id].js', 'if (!venue) {', 'cmd-header-full'],
    ['pages/hub/commander/venues/[id].js', 'if (!venue) {', 'cmd-header-full'],
    ['pages/hub/commander/waitlist/[venueId].js', 'if (!venue) {', 'cmd-header-full'],
  ];
  for (const [file, marker, headerClass] of cases) {
    const src = read(file);
    const at = src.indexOf(marker);
    assert.notEqual(at, -1, `${file} contains ${marker}`);
    const block = src.slice(at, at + 900);
    assert.ok(block.includes(`<header className="${headerClass}`), `${file} ${marker} must render <header className="${headerClass}">`);
  }
});

test('CommanderPageShell serves responsive AVIF/WebP header scenes via optimizedSrcSet', () => {
  const shell = maskComments(read(SHELL));
  assert.match(shell, /import\s*\{\s*optimizedSrcSet\s*\}\s*from\s*'\.\.\/\.\.\/lib\/images\/optimizedSrcSet\.mjs'/);
  assert.match(shell, /className="sd-header-scene-img"/);
  assert.match(shell, /srcSet=\{optimizedSrcSet\(sceneSrc\)\}/);
  assert.match(shell, /sizes=\{HEADER_SCENE_SIZES\}/);
  assert.match(shell, /fetchpriority="high"/);

  const css = read(CSS);
  const layer = css.slice(css.indexOf('#SMARTERDESIGN LAYER'));
  assert.match(layer, /\.sd-header-scene-img\s*\{[\s\S]*?width:\s*57%;[\s\S]*?object-fit:\s*cover;/);
  assert.match(layer, /:has\(>\s*\.sd-header-scene-img\)::before\s*\{[\s\S]*?background-image:\s*none;/);
  assert.match(layer, /> \*:not\(\.sd-header-help\):not\(\.sd-header-scene-img\)/);
});

test('no /hub/commander page or Commander component uses UTC .toISOString().split("T")[0] for UI dates', () => {
  const offenders = [];
  for (const dir of [PAGES_DIR, 'src/components/commander']) {
    for (const file of walk(dir).filter((f) => /\.(js|jsx)$/.test(f))) {
      const src = maskComments(read(file));
      for (const m of src.matchAll(/\.toISOString\(\)\.(?:split\(['"]T['"]\)|slice\(\s*0\s*,\s*10\s*\))/g)) {
        const line = src.slice(0, m.index).split('\n').length;
        offenders.push(`${file}:${line}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('usePersistedState is SSR-safe and hydrates from localStorage in useEffect only', () => {
  const hook = maskComments(read('src/hooks/usePersistedState.js'));
  const useStateCall = hook.match(/useState\s*\(([\s\S]*?)\);/);
  assert.ok(useStateCall, 'usePersistedState initializes state with useState');
  assert.doesNotMatch(useStateCall[1], /localStorage/, 'usePersistedState must not read localStorage inside useState');
  assert.match(hook, /useEffect\s*\([\s\S]*?localStorage\.getItem\(key\)/, 'usePersistedState hydrates from localStorage inside useEffect');
});
