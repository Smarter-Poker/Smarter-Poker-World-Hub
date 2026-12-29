/**
 * Render the real World Hub, card art, global CSS, approved header presenter and
 * guest conversion banner (including its compiled styled-jsx rules)
 * in a local browser fixture. Only identity, routing and unrelated overlays are
 * isolated; no production request or account is used. Both real WebGL and the
 * unsupported-graphics path run at desktop, phone and landscape sizes.
 *
 * WORLD_HUB_BROWSER_WORK_ROOT=/task/scratch PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium \
 *   node scripts/qualification/worldHubLayoutBrowser.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve, join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import sharp from 'sharp';
import babel from '@babel/core';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const workRoot = process.env.WORLD_HUB_BROWSER_WORK_ROOT || process.env.RUNNER_TEMP || tmpdir();
await mkdir(workRoot, { recursive: true });
const scratch = await mkdtemp(join(resolve(workRoot), 'hub-layout-browser-'));
const evidence = resolve(process.env.WORLD_HUB_BROWSER_EVIDENCE || await mkdtemp(join(resolve(workRoot), 'hub-layout-evidence-')));
await mkdir(evidence, { recursive: true });

const routerSource = `
import { useSyncExternalStore } from 'react';
const renders = new Set();
const callbacks = new Map();
const events = {
  on(name, fn) { if (!callbacks.has(name)) callbacks.set(name, new Set()); callbacks.get(name).add(fn); },
  off(name, fn) { callbacks.get(name)?.delete(fn); },
  emit(name, ...args) { callbacks.get(name)?.forEach(fn => fn(...args)); },
};
const toHref = input => {
  if (typeof input === 'string') return input;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input.query || {})) {
    if (value != null) for (const item of [].concat(value)) params.append(key, item);
  }
  return input.pathname + (params.size ? '?' + params.toString() : '');
};
const router = { events, isReady: true, isFallback: false };
function syncLocation() {
  router.pathname = location.pathname;
  router.asPath = location.pathname + location.search + location.hash;
  const params = new URLSearchParams(location.search);
  router.query = Object.fromEntries([...params.keys()].map(key => {
    const values = params.getAll(key);
    return [key, values.length === 1 ? values[0] : values];
  }));
  renders.forEach(fn => fn());
}
function navigate(method, input, as, options = {}) {
  const url = toHref(as || input);
  events.emit('routeChangeStart', url, options);
  history[method]({}, '', url);
  syncLocation();
  events.emit('routeChangeComplete', url, options);
  return Promise.resolve(true);
}
router.push = (...args) => navigate('pushState', ...args);
// On a real first load the promise from replace can go unanswered. The Hub must
// follow the address itself, so this one never answers (live defect, 2026-12-22).
router.replace = (...args) => { navigate('replaceState', ...args); return new Promise(() => {}); };
router.back = () => history.back();
window.addEventListener('popstate', () => { syncLocation(); events.emit('routeChangeComplete', router.asPath, { shallow: true }); });
syncLocation();
window.__navigateHubFixture = router.push;
export function useRouter() {
  useSyncExternalStore(fn => { renders.add(fn); return () => renders.delete(fn); }, () => router.asPath);
  return router;
}
export default router;
`;

const fixtureModules = {
  router: routerSource,
  avatar: `const guest = { user: localStorage.getItem('fixture:member') ? { id: 'member' } : null, initializing: false, avatar: null, showWelcomeModal: false, dismissWelcomeModal() {} }; export const useAvatar = () => guest;`,
  auth: `const member = localStorage.getItem('fixture:member'); export const getAuthUserId = () => member && 'member'; export const getAuthUser = () => null; export const getAccessToken = () => member; export const authedFetch = () => Promise.reject(new Error('offline fixture'));`,
  supabase: `export const supabase = {};`,
  commander: `export const openClubCommander = () => { window.__commanderLaunched = true; };`,
  cinematic: `export const useCinematicIntro = () => ({ showIntro: false, introComplete: true, CinematicIntroComponent: null });`,
  launch: `export const useLaunchAnimation = () => ({ isLaunching: false, isComplete: true, onBurst() {} });`,
  burst: `export const useReturnBurst = () => ({ showBurst: false, burstComplete: true, ReturnBurstComponent: null, triggerBurst() {} });`,
  help: `const help = { setIsOpen() {} }; export const useLiveHelp = () => help;`,
  welcome: `export default function NewUserWelcomeModal() { return null; }`,
  streak: `export function StreakPopup() { return null; }`,
  pageOverlay: `export const openPageOverlay = (name) => { window.__pageOverlay = name; };`,
  guestPrompt: `export default function OptionalGuestPrompt() { return null; }`,
  quickSignup: `export const openQuickSignup = () => {};`,
  fiber: `
import { Canvas as ActualCanvas } from ${JSON.stringify(join(root, 'node_modules/@react-three/fiber/dist/react-three-fiber.esm.js'))};
export * from ${JSON.stringify(join(root, 'node_modules/@react-three/fiber/dist/react-three-fiber.esm.js'))};
export function Canvas(props) { return <ActualCanvas {...props} onCreated={state => { window.__hubThree = state; props.onCreated?.(state); }} />; }
`,
};

const replacements = [
  [/^next\/router$/, 'router'], [/\/contexts\/AvatarContext$/, 'avatar'],
  [/\/lib\/authUtils$/, 'auth'], [/\/lib\/supabase$/, 'supabase'],
  [/\/commander\/openClubCommander$/, 'commander'],
  [/\/components\/CinematicIntro$/, 'cinematic'], [/\/components\/LaunchPad$/, 'launch'],
  [/\/components\/ReturnBurst$/, 'burst'], [/\/components\/Geeves(?:\/useLiveHelp)?$/, 'help'],
  [/\/gates\/NewUserWelcomeModal$/, 'welcome'], [/\/components\/StreakPopup$/, 'streak'],
  [/\/stores\/pageOverlayStore$/, 'pageOverlay'], [/^@react-three\/fiber$/, 'fiber'],
  [/^\.\/(SmarterGoogleOneTap|ReturningGuestSyncPill)$/, 'guestPrompt'],
  [/^\.\/(SmarterQuickSignupSheet|quickSignup)$/, 'quickSignup'],
];
const appSource = await readFile(join(root, 'pages/_app.js'), 'utf8');
const cssImports = [...appSource.matchAll(/^import ['"]([^'"]+\.css)['"];?$/gm)]
  .map(match => `import ${JSON.stringify(resolve(root, 'pages', match[1]))};`).join('\n');
const entry = `
import React, { useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { useRouter } from 'next/router';
import { getHubSectionBackFallback } from ${JSON.stringify(join(root, 'src/orbs/manifest/hubCardSections.js'))};
import WorldHub from ${JSON.stringify(join(root, 'src/world/WorldHub.tsx'))};
import WorldHubVisitTracker from ${JSON.stringify(join(root, 'src/world/WorldHubVisitTracker.jsx'))};
import { saveHubView } from ${JSON.stringify(join(root, 'src/world/hubViewPreference.mjs'))};
import ApprovedHeaderSurface from ${JSON.stringify(join(root, 'src/components/ui/ApprovedHeaderSurface.jsx'))};
import GuestConversionBar from ${JSON.stringify(join(root, 'src/components/seo/GuestConversionBar.jsx'))};
${cssImports}
function App() {
  const router = useRouter();
  const header = useRef(null);
  useLayoutEffect(() => {
    const publish = () => document.documentElement.style.setProperty('--sp-header-height', header.current.getBoundingClientRect().height + 'px');
    publish(); const observer = new ResizeObserver(publish); observer.observe(header.current);
    return () => observer.disconnect();
  }, []);
  return <><WorldHubVisitTracker /><header ref={header} data-layout-test-header style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000 }}>
    <ApprovedHeaderSurface menuProps={{ 'aria-label': 'Open Hub Menu' }} onBack={getHubSectionBackFallback(router) || (() => router.back())} onHub={() => router.push('/hub')} />
  </header>{!localStorage.getItem('fixture:member') && <GuestConversionBar />}{router.pathname === '/hub' ? <WorldHub /> : <main data-fixture-world={router.pathname} />}</>;
}
// The lobby menu is not mounted here. Its rows call exactly these two.
window.__hubMenu = { view: saveHubView, explain: () => window.dispatchEvent(new Event('sp:hub-explain')) };
window.__hubProjectedCards = () => {
  const state = window.__hubThree?.get() || window.__hubThree;
  if (!state) return [];
  const canvas = state.gl.domElement.getBoundingClientRect();
  state.scene.updateMatrixWorld(true);
  const cards = [];
  state.scene.traverse(mesh => {
    const src = mesh.material?.map?.image?.src;
    if (!mesh.isMesh || mesh.userData.hubPortalFrame || !src?.includes('/cards/')) return;
    const corners = [[-.5,-.75],[-.5,.75],[.5,-.75],[.5,.75]].map(([x,y]) => {
      const point = mesh.localToWorld(new THREE.Vector3(x,y,0)).project(state.camera);
      return { x: canvas.x + (point.x + 1) * canvas.width / 2, y: canvas.y + (1 - point.y) * canvas.height / 2 };
    });
    const left = Math.min(...corners.map(p => p.x)); const right = Math.max(...corners.map(p => p.x));
    const top = Math.min(...corners.map(p => p.y)); const bottom = Math.max(...corners.map(p => p.y));
    cards.push({ src: new URL(src).pathname, left, right, top, bottom, width: right-left, height: bottom-top, cx: (left+right)/2 });
  });
  return cards.sort((a,b) => a.cx-b.cx);
};
window.__hubLandingCards = renderer => {
  if (renderer === 'webgl') return window.__hubProjectedCards();
  return [...document.querySelectorAll('[data-hub-card]:not([hidden])')].map(node => {
    const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
    return { src: new URL(node.querySelector('img').src).pathname, left, right, top, bottom, width, height, cx: (left + right) / 2 };
  }).sort((a, b) => a.cx - b.cx);
};
createRoot(document.getElementById('__next')).render(<App />);
`;

async function checkStationaryLanding(page, renderer) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const samples = await page.evaluate(async activeRenderer => {
    const measure = () => window.__hubLandingCards(activeRenderer);
    const samples = [measure()];
    // Sample separated animation frames; a single screenshot cannot detect a slow bob.
    for (const delay of [350, 750, 1400]) {
      await new Promise(resolve => setTimeout(resolve, delay));
      await new Promise(requestAnimationFrame);
      samples.push(measure());
    }
    return samples;
  }, renderer);
  assert.equal(samples[0].length, 3);
  for (const sample of samples.slice(1)) {
    assert.deepEqual(sample.map(card => card.src), samples[0].map(card => card.src));
    sample.forEach((card, index) => {
      for (const edge of ['left', 'right', 'top', 'bottom']) {
        const drift = Math.abs(card[edge] - samples[0][index][edge]);
        assert.ok(drift <= 0.1, card.src + ' moved ' + drift + ' CSS pixels at ' + edge);
      }
    });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

async function checkLandingFrames(page, renderer) {
  const cards = await page.evaluate(activeRenderer => window.__hubLandingCards(activeRenderer), renderer);
  const screenshot = await page.screenshot();
  // Normalize the three fully visible desktop posters before comparing their rendered edges.
  // The slight blur absorbs subpixel rounding and WebGL antialiasing at fractional card positions.
  const width = 192, height = 288;
  const images = await Promise.all(cards.map(card => {
    const left = Math.round(card.left), top = Math.round(card.top);
    return sharp(screenshot)
      .extract({ left, top, width: Math.round(card.right) - left, height: Math.round(card.bottom) - top })
      .resize(width, height, { fit: 'fill' }).blur(2).removeAlpha().raw().toBuffer();
  }));
  const regions = [
    { name: 'left', x: 0, y: 15, width: 6, height: height - 30 },
    { name: 'right', x: width - 6, y: 15, width: 6, height: height - 30 },
    { name: 'top', x: 15, y: 0, width: width - 30, height: 6 },
    { name: 'bottom', x: 15, y: height - 6, width: width - 30, height: 6 },
    { name: 'interior', x: width / 4, y: height / 4, width: width / 2, height: height / 2 },
  ];
  // Only Media borrows the Arena bevel. Training's approved Geeves poster
  // includes its own blue rim. Compare all four edges to the original artwork.
  const poster = await readFile(join(root, 'public/cards/hub-training-portal.webp'));
  const digest = createHash('sha256').update(poster).digest('hex');
  assert.equal(digest, '4a95a6dd5064711218c4f4c937f552e0cc8d5e60078c26b88727ec99aea0d994');
  const url = cards[2].src + '?v=' + digest.slice(0, 12);
  assert.ok(await page.evaluate(path => performance.getEntriesByName(new URL(path, location.href).href).length, url),
    'Training fetches the approved version, bypassing stale cached posters');
  const training = await sharp(poster).resize(width, height).blur(2).removeAlpha().raw().toBuffer();
  const arena = images[1];
  for (const index of [0, 2]) {
    for (const region of regions) {
      const nativeFrame = index === 2 && region.name !== 'interior';
      const reference = nativeFrame ? training : arena;
      let sum = 0;
      for (let y = region.y; y < region.y + region.height; y++) {
        for (let x = region.x; x < region.x + region.width; x++) {
          const offset = (y * width + x) * 3;
          for (let c = 0; c < 3; c++) sum += Math.abs(images[index][offset + c] - reference[offset + c]);
        }
      }
      const difference = sum / (region.width * region.height * 3);
      const message = cards[index].src + ' ' + region.name + ' difference from ' + (nativeFrame ? 'Training' : 'Arena') + ': ' + difference;
      if (region.name === 'interior') assert.ok(difference > 12, message);
      else assert.ok(difference < 20, message);
    }
  }
}

// What a screen reader needs: names, roles, order and contrast. An automatic
// scan is not a person using one, but it stops the common breakages coming back.
const axeSource = await readFile(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
async function checkAccessible(page, name) {
  await page.evaluate(axeSource);
  const { checked, problems } = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return {
      checked: result.passes.length,
      problems: result.violations.map(item => item.id + ': ' + item.nodes.map(node => node.target.join(' ')).slice(0, 4).join(', ')),
    };
  });
  assert.ok(checked > 10, name + ' was really scanned');
  assert.deepEqual(problems, [], name + ' is accessible');
}

let server;
let browser;
let lastPage;
let activeCase;
let lastMeasurement;
try {
  await build({
    stdin: { contents: entry, sourcefile: 'world-hub-browser-fixture.jsx', resolveDir: root, loader: 'jsx' },
    outfile: join(scratch, 'bundle.js'), bundle: true, jsx: 'automatic',
    loader: { '.js': 'jsx', '.module.css': 'local-css', '.css': 'css' },
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    plugins: [{ name: 'local-hub-fixture', setup(bundler) {
      bundler.onResolve({ filter: /.*/ }, args => {
        if (args.kind === 'url-token') return { path: args.path, external: true };
        for (const [pattern, key] of replacements) if (pattern.test(args.path)) return { path: key, namespace: 'hub-fixture' };
      });
      bundler.onLoad({ filter: /.*/, namespace: 'hub-fixture' }, args => ({ contents: fixtureModules[args.path], loader: 'jsx', resolveDir: root }));
      bundler.onLoad({ filter: /\/GuestConversionBar\.jsx$/ }, async args => {
        // The real Next.js component relies on scoped selectors and :global().
        // Compile those rules instead of treating <style jsx> as plain CSS.
        const { code } = await babel.transformAsync(await readFile(args.path, 'utf8'), {
          filename: args.path, babelrc: false, configFile: false,
          parserOpts: { plugins: ['jsx'] }, plugins: ['styled-jsx/babel'],
        });
        return { contents: code, loader: 'jsx', resolveDir: dirname(args.path) };
      });
    }}],
  });
  const html = '<!doctype html><html lang="en"><head><title>World Hub</title><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/bundle.css"></head><body><div id="__next"></div><script src="/bundle.js"></script></body></html>';
  const mime = { '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      // The image service resizes a picture; here the picture itself is enough.
      if (path === '/_next/image') path = new URL(req.url, 'http://localhost').searchParams.get('url').split('?')[0];
      if (path === '/' || path.startsWith('/hub')) { res.setHeader('content-type', 'text/html'); res.end(html); return; }
      const base = path === '/bundle.js' || path === '/bundle.css' ? scratch : join(root, 'public');
      const file = resolve(base, '.' + path);
      if (!file.startsWith(base + '/')) { res.writeHead(403); res.end(); return; }
      res.setHeader('content-type', mime[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--enable-unsafe-swiftshader'] });
  // A blank page says nothing on its own; print what the page itself threw.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async options => {
    const context = await newContext(options);
    context.on('weberror', error => console.error('page error in ' + activeCase + ': ' + (error.error()?.stack || error.error())));
    return context;
  };
  const results = [];
  // A signed-in player with games running. The strip is one tap to the club and
  // must not cover, clip or move the cards on any screen, with or without data.
  for (const [width, height] of [[390, 844], [390, 740], [390, 664], [360, 640], [844, 390], [1440, 900]]) {
    activeCase = 'your-games-' + width + 'x' + height;
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('fixture:member', 'token'); });
    let off = [];
    let games = { club: { id: 'c1', name: 'KINGS CLUB' }, cashGames: 14, players: 38, seat: null, nextEvent: { id: 'f1', startsAt: new Date(Date.now() + 25 * 60000).toISOString() } };
    await context.route('**/api/hub/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/hub/switches') return route.fulfill({ json: { off } });
      if (path === '/api/hub/my-games') {
        assert.equal(route.request().headers().authorization, 'Bearer token');
        return games ? route.fulfill({ json: games }) : route.fulfill({ status: 503 });
      }
      return route.abort();
    });
    const page = await context.newPage();
    lastPage = page;
    const strip = page.locator('[data-hub-games]');
    const stage = page.locator('[data-hub-section="home"]');
    await page.goto(origin + '/hub');
    await page.locator('[data-hub-games=club]').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    const short = height <= 440;
    assert.equal(await strip.isVisible(), !short);
    if (!short) {
      assert.match(await strip.innerText(), /14 Cash Games · 38 Players/);
      assert.match(await strip.innerText(), /Next Event/);
      const box = await strip.boundingBox();
      const bed = await stage.boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width, 'the strip fits');
      assert.ok(box.y >= bed.y + bed.height, 'the strip stays below the cards');
      const recent = await page.locator('#hub-recent-worlds-heading').boundingBox();
      assert.ok(box.y + box.height <= recent.y, 'the strip stays above the recent cards');
      const explore = await page.locator('[data-hub-explore]').first().boundingBox();
      if (explore && width < 768) {
        const cards = await page.locator('[data-hub-recent-worlds]').boundingBox();
        assert.ok(explore.y >= cards.y + cards.height, 'on a phone Explore All stays under the recent row');
      } else if (explore) {
        assert.ok(explore.y + explore.height <= box.y, 'Explore All stays above the strip');
        await page.waitForFunction(() => window.__hubLandingCards('webgl').length === 3);
        const art = await page.evaluate(() => window.__hubLandingCards('webgl'));
        const bottom = Math.max(...art.map(card => card.bottom));
        assert.ok(art.length && explore.y >= bottom - 1, 'Explore All stays off the cards: ' + explore.y + ' against ' + bottom);
      }
      assert.deepEqual(await strip.locator('a').evaluateAll(links => links.map(link => link.getAttribute('href'))),
        ['/hub/club-arena/clubs/c1', '/hub/club-arena/tournaments/f1']);
      assert.deepEqual(await strip.locator('strong, span').evaluateAll(all => all.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent + ': ' + el.scrollWidth + ' in ' + el.clientWidth)), [], 'nothing on the strip is cut off at ' + width);
      await page.screenshot({ path: join(evidence, activeCase + '.png') });
      if (width === 390 && height === 844 || width === 1440) {
        await checkAccessible(page, 'the carousel');
        await page.getByRole('button', { name: 'Search Smarter.Poker' }).click();
        await page.getByRole('searchbox').fill('underwater basket');
        await page.locator('[data-hub-looking-for]').waitFor();
        await checkAccessible(page, 'a search that found nothing');
        await page.getByRole('searchbox').fill('');
        await checkAccessible(page, 'the directory');
        await page.getByRole('button', { name: 'Close' }).click();
        // On a phone this is a row in the lobby menu, outside this fixture.
        if (width < 768) await page.evaluate(() => window.dispatchEvent(new Event('sp:hub-explain')));
        else await page.getByRole('button', { name: "What's This?" }).click();
        await checkAccessible(page, "What's This?");
      }
      games = null;
      await page.reload();
      await page.locator('[data-hub-games=arena]').waitFor();
      await page.waitForTimeout(300);
      assert.deepEqual(await stage.boundingBox(), bed, 'an unreachable answer never moves the cards');
      games = { seat: { id: 't1', name: 'NLH 1/2' }, club: { id: 'c1', name: 'KINGS CLUB' } };
      await page.evaluate(() => localStorage.setItem('sp:hub-view:v1', 'simple'));
      await page.reload();
      await page.locator('[data-hub-grid=simple] [data-hub-games=seat] a[href="/hub/club-arena/table/t1"]').waitFor();
      await page.screenshot({ path: join(evidence, activeCase + '-simple.png') });
      await checkAccessible(page, 'the simple Hub');
    }
    off = ['live-games', 'search', 'views', 'whats-this'];
    await page.reload();
    await stage.waitFor();
    await strip.waitFor({ state: 'detached' });
    assert.equal(await page.locator('[data-hub-tools] button').count(), 0, 'every switched-off tool is gone');
    assert.equal(await page.locator('[data-hub-explore]').count(), 0);
    results.push({ case: activeCase, scenario: 'club, held seat, unreachable answer and every switch off', status: 'passed' });
    await context.close();
  }
  // Exercise the same host script and event used by Watch Tutorial. No wager,
  // signup or admission RPC. Assert the control stays fixed across scenes.
  for (const width of [390, 1440]) {
    activeCase = 'watch-tutorial-' + width;
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 }, hasTouch: width === 390,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    const page = await context.newPage();
    lastPage = page;
    const attempted = [];
    await context.route('**/*', route => {
      const request = route.request();
      if (request.method() !== 'GET') attempted.push(request.method());
      return new URL(request.url()).origin === origin && request.method() === 'GET'
        ? route.continue() : route.abort();
    });
    await page.goto(origin + '/hub');
    const card = page.locator('[data-hub-section="home"]');
    await card.waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('sp:watch-world-tutorial')));
    const tour = page.getByRole('dialog', { name: 'Poker Arena Tutorial' });
    const skip = tour.getByRole('button', { name: 'Skip Tour' });
    await skip.waitFor({ timeout: 10000 });
    const anchor = await skip.boundingBox();
    assert.ok(anchor.y > page.viewportSize().height - 65);
    async function step(name, label) {
      await page.locator('dialog[data-scene="' + name + '"]').waitFor({ timeout: 5000 });
      assert.deepEqual(await skip.boundingBox(), anchor);
      await tour.locator('section img').first().evaluate(el => el.decode());
      const button = tour.getByRole('button', { name: label, exact: true });
      if (width === 390) await button.tap();
      else await button.click();
    }
    await step('welcome', 'Next Step');
    await step('arenaGuide', 'Tap Poker Arena');
    await step('kings', 'Tap Your Club');
    await step('firstLobby', 'Tap Game Lobby');
    await step('chooseCash', 'Tap Cash Games');
    await step('classic', 'Next Step');
    await step('lightning', 'Next Step');
    await step('pickCash', 'Tap NLH Classic · 1/2');
    if (width === 390) {
      await step('joinCash', 'View Game To Watch');
      await step('openSeat', 'Tap The Plus To Sit');
    } else await step('joinCash', 'Tap Join Game');
    await tour.locator('input[type=range]').fill('250');
    await step('buyDemo', 'Buy Chips');
    assert.equal(await tour.locator('#stack').textContent(), '250');
    await step('cashResult', 'Next Step');
    await step('toMtt', 'Tap Tournaments');
    await step('chooseMtt', 'Open Daily Main Event');
    await step('registerDemo', 'Tap Register');
    await step('verifyDemo', 'Tap Confirm');
    await step('registeredDemo', 'Skip Tour');
    await page.getByRole('button', { name: /Replay/ }).click();
    await step('welcome', 'Skip Tour');
    await page.locator('[data-first-table]').waitFor({ state: 'detached', timeout: 5000 });
    assert.ok(await card.isVisible());
    // A route change while permission is resolving must release the
    // pending owner without allowing a stale response to reopen its dialog.
    const race = await page.evaluate(async () => {
      const controller = new AbortController();
      let signalStart;
      const started = new Promise(resolve => { signalStart = resolve; });
      let allow;
      const first = window.SmarterFirstTable.open({ signal: controller.signal, claim: () => {
        signalStart();
        return new Promise(resolve => { allow = resolve; });
      } });
      await started;
      controller.abort();
      const second = await window.SmarterFirstTable.open({ club: true });
      allow(true);
      return [await first, second];
    });
    assert.deepEqual(race, [false, true]);
    await step('welcome', 'Next Step');
    await step('arrived', 'Skip Tour');
    // Exactly one input per target. Every step must open its successor,
    // including the swipe lesson where a single tap is also supported.
    const guides = JSON.parse(await readFile(join(root, 'src/tutorials/pageGuides.json'), 'utf8'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    for (const [id, lesson] of Object.entries(guides)) {
      activeCase = 'one-tap-' + id + '-' + width;
      assert.equal(await page.evaluate(lesson => window.SmarterFirstTable.open({ lesson }), lesson), true);
      const dialog = page.getByRole('dialog', { name: lesson.title + ' Tutorial', exact: true });
      for (const [i, action] of lesson.steps.entries()) {
        const button = dialog.getByRole('button', { name: action.label, exact: true });
        await button.waitFor({ timeout: 3000 });
        assert.equal(await dialog.getAttribute('data-scene'), '../lessons/' + action.key);
        if (i === 0 && id === 'training') {
          const ring = dialog.locator('#hand span');
          await ring.waitFor({ timeout: 5000 });
          assert.deepEqual(await ring.evaluate(el => el.getAnimations().map(a => a.effect.getTiming().iterations)), [1]);
        }
        if (width === 390) await button.tap();
        else await button.click();
      }
      await page.locator('#again').waitFor({ timeout: 1500 });
    }
    activeCase = 'watch-tutorial-' + width;
    assert.equal(page.url(), origin + '/hub');
    assert.deepEqual(attempted, []);
    results.push({ case: activeCase, status: 'passed' });
    await context.close();
  }

  const defaults = ['personal-assistant', 'news', 'poker-near-me', 'video-library'];
  const initial = ['hub-media-portal', 'poker-arena', 'hub-training-portal'];
  const viewports = [{ width: 375, height: 667 }, { width: 390, height: 844 }, { width: 1440, height: 900 }, { width: 844, height: 390 }];
  const bannerViewports = [{ width: 1440, height: 900 }, { width: 375, height: 667 }, { width: 844, height: 390 }];
  const scenarios = ['fallback', 'webgl'].flatMap(renderer => viewports.map(viewport => ({ renderer, viewport, bannerVisible: false })))
    .concat(['fallback', 'webgl'].flatMap(renderer => bannerViewports.map(viewport => ({ renderer, viewport, bannerVisible: true }))));
  for (const { renderer, viewport, bannerVisible } of scenarios) {
    const casePrefix = `${renderer}-${viewport.width}x${viewport.height}`;
    activeCase = casePrefix + (bannerVisible ? '-guest-banner' : '');
    lastMeasurement = null;
    // Exercise the mounted banner's height observer when the desktop copy wraps.
    const initialViewport = bannerVisible && viewport.height < 600 ? { width: 1440, height: 900 } : viewport;
    const context = await browser.newContext({ viewport: initialViewport, hasTouch: viewport.width < 800, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    if (renderer === 'fallback') await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) { return type.startsWith('webgl') ? null : original.call(this, type, ...args); };
    });
    await context.addInitScript(showBanner => {
      if (!showBanner) sessionStorage.setItem('sp_guest_conversion_bar_dismissed_v1', '1');
      localStorage.setItem('hub-carousel-index', '7');
      localStorage.setItem('hub-vanguard-user-prefs', JSON.stringify({ hiddenCardIds: ['social-media', 'bankroll-manager', 'poker-tools', 'training'], visitCounts: {}, mostVisitedCardIds: [] }));
    }, bannerVisible);
    const page = await context.newPage();
    lastPage = page;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/hub');
    await page.locator('[data-testid="guest-conversion-bar"]').waitFor({ state: bannerVisible ? 'visible' : 'hidden' });
    const recent = page.locator('[data-hub-recent-worlds]');
    await recent.waitFor({ state: 'visible' });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-hub-recent-worlds] img')].every(img => img.complete && img.naturalWidth > 0));
    assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), defaults);
    if (renderer === 'webgl') await page.waitForFunction(() => window.__hubProjectedCards().length === 3);
    else await page.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
    if (initialViewport !== viewport) {
      await page.setViewportSize(viewport);
      if (renderer === 'webgl') await page.waitForFunction(() => {
        const stage = document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect();
        const state = window.__hubThree.get();
        return Math.abs(state.size.width - stage.width) < 1 && Math.abs(state.size.height - stage.height) < 1;
      });
      // Flush the resize observer and the frame using the new layout dimensions.
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    const captureLayout = async (caseName, expectBanner) => {
      activeCase = caseName;
      lastMeasurement = null;
      await page.waitForFunction(showBanner => {
        const banner = document.querySelector('[data-testid="guest-conversion-bar"]');
        const stage = document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect();
        const header = document.querySelector('[data-layout-test-header]').getBoundingClientRect();
        const tools = document.querySelector('[data-hub-tools]').getBoundingClientRect();
        const top = Math.min(stage.top, tools.top);
        if (!showBanner) return !banner && top <= header.bottom + 12;
        if (!banner) return false;
        const bannerRect = banner.getBoundingClientRect();
        return Math.abs(bannerRect.top - header.bottom) <= 2 && top >= bannerRect.bottom;
      }, expectBanner);
      // The canvas learns of a stage resize a moment after the page does.
      // Measure the drawn cards only once it has caught up.
      if (renderer === 'webgl') await page.waitForFunction(() => {
        const stage = document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect();
        const state = window.__hubThree.get();
        return Math.abs(state.size.width - stage.width) < 1 && Math.abs(state.size.height - stage.height) < 1;
      });
      // Either renderer re-places its cards a moment after the stage resizes.
      // Measure once two frames in a row draw the same deck.
      await page.evaluate(() => { window.__deckFrame = null; });
      await page.waitForFunction(activeRenderer => {
        const frame = JSON.stringify(window.__hubLandingCards(activeRenderer));
        const settled = frame === window.__deckFrame;
        window.__deckFrame = frame;
        return settled;
      }, renderer, { polling: 100 });
      const { geometry, mainCards } = await page.evaluate(activeRenderer => {
        const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
        const target = el => {
          const r = box(el);
          return { ...r, receivesPointer: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
        };
        const banner = document.querySelector('[data-testid="guest-conversion-bar"]');
        const geometry = {
          header: box(document.querySelector('[data-layout-test-header]')),
          banner: banner ? { ...box(banner), position: getComputedStyle(banner).position } : null,
          stage: box(document.querySelector('[data-hub-carousel-stage]')),
          tools: [...document.querySelectorAll('[data-hub-tools] button')].filter(el => el.offsetParent).map(target),
          headerButtons: Object.fromEntries(['Go Back', 'Go To The Hub', 'Open Hub Menu'].map(name => {
            const button = document.querySelector('[data-layout-test-header] button[aria-label="' + name + '"]');
            return [name, box(button.querySelector('.sp-header-nav-art'))];
          })),
          headerIcons: [...document.querySelectorAll('[data-layout-test-header] .sp-header-avatar-slot, [data-layout-test-header] .sp-header-icon')].map(box),
          explore: [...document.querySelectorAll('[data-hub-explore]')].filter(el => el.offsetParent).map(target),
          rail: box(document.querySelector('[data-hub-recent-worlds]')),
          railPosition: getComputedStyle(document.querySelector('[data-hub-recent-worlds]')).position,
          headingSize: getComputedStyle(document.querySelector('[data-hub-recent-worlds] h2')).fontSize,
          cards: [...document.querySelectorAll('[data-hub-recent-worlds] img')].map(img => ({ ...box(img), src: img.getAttribute('src'), fit: getComputedStyle(img).objectFit })),
          controls: [...document.querySelectorAll('[data-hub-carousel-stage] button[aria-label="Previous world"], [data-hub-carousel-stage] button[aria-label="Next world"]')].filter(el => el.offsetParent).map(button => {
            const bounds = box(button);
            return { ...bounds, receivesPointer: button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)) };
          }),
          documentWidth: document.documentElement.scrollWidth,
        };
        const mainCards = window.__hubLandingCards(activeRenderer);
        return { geometry, mainCards };
      }, renderer);
      lastMeasurement = { renderer, viewport, geometry, mainCards };
      assert.equal(geometry.railPosition, 'fixed');
      assert.ok(geometry.stage.y >= geometry.header.bottom, 'carousel clears the original header');
      if (expectBanner) {
        assert.ok(geometry.banner, 'the real guest banner is present');
        assert.equal(geometry.banner.position, 'sticky', 'the real styled-jsx banner rules are applied');
        assert.ok(geometry.banner.height >= 50, 'guest banner retains its full action targets');
        assert.ok(geometry.banner.y >= geometry.header.bottom - 1, 'guest banner remains below the original header');
        assert.ok(geometry.stage.y >= geometry.banner.bottom, 'carousel stage clears the existing guest banner');
      } else assert.equal(geometry.banner, null, 'dismissed guest banner leaves the layout');
      assert.ok(geometry.stage.bottom <= geometry.rail.y, 'carousel clears the recent row');
      assert.ok(geometry.rail.bottom <= viewport.height - 10, 'recent row clears bottom edge');
      assert.ok(geometry.rail.x >= 10 && geometry.rail.right <= viewport.width - 10, 'all four recent cards fit horizontally');
      assert.ok(parseFloat(geometry.headingSize) <= 12, 'recent heading stays small under global CSS');
      assert.ok(geometry.documentWidth <= viewport.width + 1, 'no horizontal page overflow');
      for (let i = 0; i < geometry.cards.length; i++) {
        const card = geometry.cards[i];
        assert.ok(Math.abs(card.height / card.width - 1.5) < .01, 'full original 2:3 art');
        assert.equal(card.fit, 'contain');
        assert.match(card.src, /\/cards\/.*\.webp\?v=approved-v5-20261201$/);
        if (i) { assert.ok(card.x > geometry.cards[i-1].right, 'recent cards have a gap'); assert.ok(Math.abs(card.y-geometry.cards[0].y) < 1, 'single horizontal row'); }
      }
      assert.deepEqual(mainCards.map(card => card.src.split('/').pop().replace('.webp','')), initial);
      const arena = mainCards[1];
      const phone = viewport.width < 768;
      for (const card of mainCards) {
        if (!phone) {
          assert.ok(Math.abs(card.width / arena.width - 1) < .05, 'three equal-width entrances');
          assert.ok(Math.abs(card.height / arena.height - 1) < .05, 'three equal-height entrances');
        }
        assert.ok(card.top >= geometry.stage.y - 1 && card.bottom <= geometry.stage.bottom + 1, 'complete entrance height stays inside the stage');
      }
      if (phone) {
        // Owner, 2026-12-22: Arena is the main card; its neighbours are turned
        // toward it and completely visible.
        assert.ok(Math.abs(arena.height / arena.width - 1.5) < .02, 'Arena faces the player at its full 2:3');
        for (const side of [mainCards[0], mainCards[2]]) {
          assert.ok(side.left >= 0 && side.right <= viewport.width, 'a turned neighbour is completely on screen');
          assert.ok(side.right <= arena.left + 1 || side.left >= arena.right - 1, 'a turned neighbour never sits under Arena');
          assert.ok(side.height / side.width > 1.7, 'a neighbour is turned toward Arena, not flat');
          assert.ok(side.height < arena.height && side.height > arena.height * .6, 'a neighbour is smaller than Arena and still readable');
        }
        assert.ok(Math.abs((mainCards[0].left) - (viewport.width - mainCards[2].right)) < 2, 'the neighbours mirror each other');
      }
      assert.ok(Math.abs(arena.cx - viewport.width / 2) < 3, 'Arena is centered');
      assert.ok(arena.top >= Math.max(geometry.header.bottom, geometry.banner?.bottom || 0), 'Arena clears both the original header and guest banner');
      assert.ok(arena.width > geometry.cards[0].width, 'main card remains larger than recents');
      assert.ok(mainCards[0].right > 20 && mainCards[2].left < viewport.width - 20, 'both neighboring cards remain visible');
      // Search, the view switch and Explore occupy their own space.
      const separate = (a, b) => a.right <= b.x + 1 || b.right <= a.x + 1 || a.bottom <= b.y + 1 || b.bottom <= a.y + 1;
      const posters = mainCards.map(card => ({ x: card.left, right: card.right, y: card.top, bottom: card.bottom }));
      assert.equal(geometry.tools.length, phone ? 1 : 4, 'a phone keeps only the search bar under the header; the views are in the menu');
      if (phone) {
        // Owner, 2026-12-22: the search bar sits directly under the global
        // header, and Back and Hub are larger and level with the icons.
        const [search] = geometry.tools;
        assert.ok(search.y - Math.max(geometry.header.bottom, geometry.banner?.bottom || 0) <= 12, 'the search bar sits directly under the header');
        assert.ok(search.width >= viewport.width - 26, 'the search bar takes the whole row');
        // Owner, 2026-12-22: icons only, a shorter header, words centred in
        // the search bar, and one frame on header, search and Explore.
        assert.ok(geometry.header.height <= 57, 'the header gave up the height its words used');
        const look = await page.evaluate(() => {
          const words = document.createRange();
          const bar = document.querySelector('[data-hub-tools] button');
          words.selectNodeContents(bar.querySelector('span'));
          const text = words.getBoundingClientRect();
          const box = bar.getBoundingClientRect();
          return {
            offset: (text.left + text.right) / 2 - (box.left + box.right) / 2,
            headerText: document.querySelector('[data-layout-test-header] .sp-header-frame').innerText.trim(),
            frames: ['[data-layout-test-header] .sp-header-frame', '[data-hub-tools] button', '[data-hub-explore]'].map(key => {
              const style = getComputedStyle(document.querySelector(key));
              return [style.borderImageSource, style.borderImageWidth, style.borderTopWidth].join(' ');
            }),
          };
        });
        assert.ok(Math.abs(look.offset) <= 1, 'Search Smarter.Poker is centred in its bar');
        assert.match(look.headerText, /^[\d+\s]*$/, 'the header shows no words, only unread counts');
        assert.equal(new Set(look.frames).size, 1, 'header, search and Explore wear one frame: ' + look.frames.join(' | '));
        for (const explore of geometry.explore) assert.ok(Math.abs(explore.width - search.width) < 1 && Math.abs(explore.height - search.height) < 1, 'Explore is the size of the search bar');
        assert.equal(await page.locator('[data-layout-test-header] input, [data-layout-test-header] [aria-label*="Search"]').count(), 0, 'the header holds no search control');
        const middle = item => item.y + item.height / 2;
        const iconLine = geometry.headerIcons.reduce((sum, icon) => sum + middle(icon), 0) / geometry.headerIcons.length;
        for (const name of ['Go Back', 'Go To The Hub']) {
          const pill = geometry.headerButtons[name];
          assert.ok(Math.abs(middle(pill) - iconLine) <= 2, name + ' is centred on the row of icons');
          assert.ok(pill.height >= 38 && pill.width >= 68, name + ' is larger than the 35px pill it replaced');
          assert.ok(pill.y >= geometry.header.y + 3 && pill.bottom <= geometry.header.bottom - 3, name + ' stays inside the header frame');
        }
        assert.ok(geometry.headerButtons['Go To The Hub'].x >= geometry.headerButtons['Go Back'].right, 'Back and Hub never overlap');
        assert.ok(geometry.headerButtons['Go Back'].x >= geometry.headerButtons['Open Hub Menu'].right, 'Back clears Menu');
        assert.ok(geometry.headerIcons.every(icon => icon.x >= geometry.headerButtons['Go To The Hub'].right), 'Hub clears the icons');
      }
      assert.equal(geometry.explore.length, viewport.height > 600 ? 1 : 0);
      if (phone) for (const explore of geometry.explore) {
        assert.ok(explore.y >= geometry.rail.bottom, 'on a phone Explore All Features sits under the recent row');
        assert.ok(explore.bottom <= viewport.height - 10, 'Explore All Features clears the bottom edge');
      }
      for (const control of [...geometry.tools, ...geometry.explore]) {
        assert.ok(control.width >= 44 && control.height >= 44, 'hub tools keep full touch targets');
        assert.ok(control.x >= 0 && control.right <= viewport.width, 'hub tools stay on screen');
        assert.equal(control.receivesPointer, true, 'hub tools receive pointer input');
        assert.ok(control.y >= Math.max(geometry.header.bottom, geometry.banner?.bottom || 0), 'hub tools clear the header and guest banner');
        for (const other of [geometry.rail, ...posters, ...geometry.controls]) assert.ok(separate(control, other), 'hub tools never cover a card, an arrow or the recent row');
      }
      {
        assert.equal(geometry.controls.length, phone ? 0 : 2, 'wide screens keep both arrows in either renderer; phones have none');
        for (const control of geometry.controls) {
          assert.ok(control.width >= 44 && control.height >= 44, 'fallback arrows retain their 44px targets');
          assert.equal(control.receivesPointer, true, 'fallback arrows receive pointer input above the cards');
          assert.ok(control.x >= 0 && control.right <= viewport.width && control.y >= geometry.stage.y && control.bottom <= geometry.stage.bottom, 'fallback controls remain inside the available stage');
          assert.ok(mainCards.every(card => control.right <= card.left || control.x >= card.right || control.bottom <= card.top || control.y >= card.bottom), 'fallback arrows clear every card');
        }
      }
      assert.deepEqual(errors, []);
      await page.screenshot({ path: join(evidence, `${caseName}.png`) });
      results.push({ case: caseName, renderer, viewport, geometry, mainCards, status: 'passed' });
      return geometry;
    };
    await captureLayout(activeCase, bannerVisible);
    if (bannerVisible) {
      activeCase = casePrefix + '-guest-banner-reentry';
      await page.evaluate(() => window.__navigateHubFixture('/hub/news'));
      await page.locator('[data-fixture-world="/hub/news"]').waitFor({ state: 'attached' });
      await page.evaluate(() => window.__navigateHubFixture('/hub'));
      await recent.waitFor({ state: 'visible' });
      if (renderer === 'webgl') await page.waitForFunction(() => window.__hubThree?.gl.domElement.isConnected && window.__hubProjectedCards().length === 3);
      else await page.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
      await captureLayout(activeCase, true);
      activeCase = casePrefix + '-banner-dismissed';
      await page.getByRole('button', { name: 'Dismiss Account Banner', exact: true }).click();
      await page.locator('[data-testid="guest-conversion-bar"]').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => Math.min(...['[data-hub-carousel-stage]', '[data-hub-tools]'].map(key => document.querySelector(key).getBoundingClientRect().top)) <= document.querySelector('[data-layout-test-header]').getBoundingClientRect().bottom + 12);
      assert.equal(await page.evaluate(() => sessionStorage.getItem('sp_guest_conversion_bar_dismissed_v1')), '1');
      await captureLayout(activeCase, false);
    }

    if ((viewport.width === 390 || viewport.width === 1440) && !bannerVisible) {
      // Arrows, grid and directory with the player's own input type.
      activeCase = casePrefix + '-find-anything';
      const press = locator => (viewport.width === 390 ? locator.tap() : locator.click());
      const phone = viewport.width < 768;
      if (phone) {
        // No arrows and no counter. A slide snaps the next card to the centre
        // and turns the one that left; a slide back restores Arena.
        const centred = name => page.waitForFunction(({ mode, name }) => {
          const cards = window.__hubLandingCards(mode);
          const card = cards.find(card => card.src === '/cards/' + name + '.webp');
          return cards.length === 3 && card && Math.abs(card.cx - innerWidth / 2) < 3 && Math.abs(card.height / card.width - 1.5) < .02;
        }, { mode: renderer, name });
        const slide = async direction => {
          const box = await page.locator('[data-hub-carousel-stage]').boundingBox();
          const y = box.y + box.height / 2;
          const from = viewport.width / 2 + direction * 70;
          await page.mouse.move(from, y);
          await page.mouse.down();
          for (let step = 1; step <= 7; step++) await page.mouse.move(from - direction * step * 20, y);
          await page.mouse.up();
        };
        assert.equal(await page.locator('[data-hub-carousel-stage] [role="status"]').evaluateAll(nodes => nodes.filter(node => node.offsetParent).length), 0, 'no 1 / 3 counter on a phone');
        await centred('poker-arena');
        await slide(1);
        await centred('hub-training-portal');
        await page.screenshot({ path: join(evidence, casePrefix + '-after-slide.png') });
        const turned = await page.evaluate(mode => window.__hubLandingCards(mode).find(card => card.src === '/cards/poker-arena.webp'), renderer);
        assert.ok(turned.right <= viewport.width / 2 && turned.left >= 0 && turned.height / turned.width > 1.7, 'Arena turns and stays fully visible beside the new centre card');
        assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, '/hub', 'a slide browses and never opens a card');
        await slide(-1);
        await centred('poker-arena');
      } else {
        const position = page.locator('[data-hub-carousel-stage] [role="status"]').first();
        assert.match(await position.textContent(), /Poker Arena,\s*1 \/ 3/);
        await press(page.getByRole('button', { name: 'Next world' }));
        await page.waitForFunction(() => /2 \/ 3/.test(document.querySelector('[data-hub-carousel-stage] [role="status"]').textContent));
        await press(page.getByRole('button', { name: 'Previous world' }));
        await page.waitForFunction(() => /1 \/ 3/.test(document.querySelector('[data-hub-carousel-stage] [role="status"]').textContent));
      }

      const directory = page.getByRole('dialog', { name: 'Explore All Features' });
      await press(page.locator('[data-hub-explore]'));
      await directory.waitFor();
      assert.equal(await directory.getByRole('heading', { level: 3 }).count(), 13, 'favorites, steps, display and all ten categories are listed');
      assert.ok(await directory.locator('[data-directory-item]').count() >= 77, 'every destination is listed');
      await page.screenshot({ path: join(evidence, casePrefix + '-directory.png') });
      if (viewport.width === 1440) {
        for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [844, 390]]) {
          await page.setViewportSize({ width, height });
          // A resize lands a moment later, so wait for the result, not for time.
          await page.waitForFunction(({ width, height }) => {
            const row = document.querySelector('nav[aria-label="Jump To A Category"]');
            const buttons = [...row.querySelectorAll('button')];
            // Wide: every category is reachable by mouse. Sideways phone: one swipeable row.
            return innerWidth === width && buttons.length >= 12 && (height > 600
              ? buttons.every(button => button.getBoundingClientRect().right <= width)
              : row.getBoundingClientRect().height < 70);
          }, { width, height }, { timeout: 5000 }).catch(() => assert.fail(width + 'x' + height + ': the category row is clipped or too tall'));
          await page.screenshot({ path: join(evidence, casePrefix + '-directory-at-' + width + 'x' + height + '.png') });
        }
        await page.setViewportSize(viewport);
      }
      const portrait = await directory.locator('header img').boundingBox();
      assert.ok(Math.abs(portrait.width - portrait.height) < 1, 'the Geeves portrait stays round');
      // Favorites and the checklist use only this device in the guest fixture.
      await directory.getByText('1 Of 8 Done').waitFor();
      await press(directory.locator('[data-hub-checklist] summary'));
      assert.equal(await directory.locator('[data-hub-checklist] li').count(), 8);
      await page.screenshot({ path: join(evidence, casePrefix + '-checklist.png') });
      await press(directory.getByRole('button', { name: 'Hide This List' }));
      await directory.locator('[data-hub-checklist]').waitFor({ state: 'detached' });
      await press(directory.getByRole('button', { name: 'Add Favorites' }));
      await press(directory.getByRole('button', { name: 'Add Trivia To My Favorites' }));
      const favorites = directory.locator('section[aria-labelledby="hub-directory-favorites"]');
      await favorites.locator('[data-directory-item="hub-trivia"]').waitFor();
      await press(favorites.getByRole('button', { name: 'Done' }));
      await page.screenshot({ path: join(evidence, casePrefix + '-favorites.png') });
      await press(directory.getByRole('button', { name: 'My Account', exact: true }));
      await page.waitForFunction(() => {
        const heading = [...document.querySelectorAll('[data-hub-directory-list] h3')].find(node => node.textContent === 'My Account');
        const box = heading.getBoundingClientRect();
        return box.top < innerHeight && box.bottom > 0;
      });
      // The phone Back gesture closes the directory and keeps the Hub.
      await page.goBack();
      await directory.waitFor({ state: 'detached' });
      assert.equal(new URL(page.url()).pathname, '/hub');
      await press(page.getByRole('button', { name: 'Search Smarter.Poker' }));
      const field = directory.getByRole('searchbox', { name: 'Search Smarter.Poker' });
      for (const [words, first] of [['triva', 'Trivia'], ['join a club', 'Join A Club'], ['find a casino', 'Poker Near Me'], ['cashier', 'Cashier'], ['messages', 'Messenger']]) {
        await field.fill(words);
        assert.equal(await directory.locator('[data-directory-item] b').first().textContent(), first, words);
      }
      await field.fill('zzzzqqq');
      await directory.getByText('Nothing Matched That').waitFor();
      await field.press('Escape');
      assert.equal(await field.inputValue(), '');
      assert.ok(await directory.isVisible(), 'the first Escape clears the words');
      await field.press('Escape');
      await directory.waitFor({ state: 'detached' });
      await press(page.getByRole('button', { name: 'Search Smarter.Poker' }));
      await field.fill('news');
      const overflow = await directory.evaluate(el => el.scrollWidth - el.clientWidth);
      assert.ok(overflow <= 1, 'the directory never scrolls sideways');
      await page.evaluate(() => { window.__guide = null; window.addEventListener('sp:watch-page-guide', event => { window.__guide = event.detail; }, { once: true }); });
      await press(directory.getByRole('button', { name: 'Show Me How News Works', exact: true }));
      await page.waitForFunction(() => window.__guide === 'news');
      await directory.waitFor({ state: 'detached' });
      await press(page.getByRole('button', { name: 'Search Smarter.Poker' }));
      await field.fill('news');
      await press(directory.locator('[data-directory-item="hub-news"]'));
      await page.waitForURL(url => url.pathname === '/hub/news');
      await page.goBack();
      await page.locator('[data-hub-section="home"]').waitFor();
      assert.equal(await directory.count(), 0, 'Back returns to the Hub, not to a stale directory');
      await press(page.getByRole('button', { name: 'Search Smarter.Poker' }));
      await directory.locator('section[aria-labelledby="hub-directory-recent"] [data-directory-item="hub-news"]').waitFor();
      assert.equal(await favorites.locator('[data-directory-item="hub-trivia"]').count(), 1, 'favorites survive leaving the Hub');
      assert.equal(await directory.locator('[data-hub-checklist]').count(), 0, 'a hidden checklist stays hidden');
      await press(directory.getByRole('button', { name: 'Close', exact: true }));
      await directory.waitFor({ state: 'detached' });

      // On a phone the views and What's This? are rows in the lobby menu.
      const chooseView = (view, label) => phone ? page.evaluate(view => window.__hubMenu.view(view), view) : press(page.getByRole('button', { name: label }));
      const explain = () => phone ? page.evaluate(() => window.__hubMenu.explain()) : press(page.getByRole('button', { name: "What's This?" }));
      await chooseView('grid', 'Grid View');
      const grid = page.locator('[data-hub-grid]');
      await grid.waitFor();
      const shown = await grid.locator('[data-hub-grid-card]').evaluateAll(nodes => nodes.map(node => node.dataset.hubGridCard));
      assert.equal(shown.length, 15);
      assert.deepEqual(shown.slice(0, 4), ['club-arena', 'poker-academy', 'training', 'personal-assistant']);
      const gridBox = await grid.boundingBox();
      const toolsBox = await page.locator('[data-hub-tools]').boundingBox();
      assert.ok(gridBox.y >= toolsBox.y + toolsBox.height, 'the grid starts below the search row');
      await page.screenshot({ path: join(evidence, casePrefix + '-grid.png') });
      const last = grid.locator('[data-hub-grid-card]').last();
      await last.scrollIntoViewIfNeeded();
      const scrolled = await grid.evaluate(el => el.scrollTop);
      assert.ok(scrolled > 0);
      const target = grid.locator('[data-hub-grid-card="marketplace"]');
      await press(target);
      await page.waitForURL(url => url.pathname === '/hub/marketplace');
      await page.goBack();
      await grid.waitFor();
      assert.ok(Math.abs(await grid.evaluate(el => el.scrollTop) - scrolled) < 4, 'Back keeps the place in the grid');
      await page.reload();
      await grid.waitFor();
      // What's This? explains a card, never opens it, until the player says Open.
      await explain();
      await press(grid.locator('[data-hub-grid-card="bankroll-manager"]'));
      const explained = page.locator('[data-hub-explained]');
      await explained.getByText('Track Your Sessions And Results').waitFor();
      assert.equal(new URL(page.url()).pathname, '/hub');
      const explainedBox = await explained.boundingBox();
      assert.ok(explainedBox.x >= 0 && explainedBox.x + explainedBox.width <= viewport.width && explainedBox.y + explainedBox.height <= viewport.height, 'the explanation fits the screen');
      await page.screenshot({ path: join(evidence, casePrefix + '-whats-this.png') });
      await press(explained.getByRole('button', { name: 'Open', exact: true }));
      await page.waitForURL(url => url.pathname === '/hub/bankroll-manager');
      await page.goBack();
      await grid.waitFor();
      await explain();
      // Escape is pressed from inside the page the instant the mode exists, so
      // no wait is needed. hub-polish.test.mjs pins the listener to first paint.
      await page.evaluate(() => new Promise(done => {
        const press = () => {
          if (!document.querySelector('[data-hub-explaining]')) return false;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          done();
          return true;
        };
        if (!press()) { const watch = new MutationObserver(() => { if (press()) watch.disconnect(); }); watch.observe(document.body, { childList: true, subtree: true }); }
      }));
      await page.locator('[data-hub-explaining]').waitFor({ state: 'detached' });

      // Steps, languages, text size and the simple Hub.
      await press(page.getByRole('button', { name: 'Search Smarter.Poker' }));
      await field.fill('join a club');
      await press(directory.locator('[data-hub-task="join-a-club"] summary'));
      await directory.getByText('Type The Club Code You Were Sent.').waitFor();
      await page.screenshot({ path: join(evidence, casePrefix + '-steps.png') });
      await field.fill('');
      await press(directory.locator('[data-hub-trouble] summary'));
      await press(directory.getByRole('button', { name: 'I Cannot Find A Feature' }));
      await directory.getByText('Type What You Want To Do In The Search Box').waitFor();
      await field.fill('zzqqxx');
      await directory.getByRole('button', { name: 'Get Help' }).waitFor();
      const send = await directory.getByRole('button', { name: 'Send' }).evaluate(node => {
        const box = node.getBoundingClientRect(), field = node.previousElementSibling.getBoundingClientRect();
        return { fill: getComputedStyle(node).backgroundImage, top: Math.abs(box.top - field.top), bottom: Math.abs(box.bottom - field.bottom) };
      });
      assert.match(send.fill, /25, 129, 236/, 'Send keeps its own cobalt, not the plain button beside it');
      assert.ok(send.top < 1 && send.bottom < 1, 'Send lines up with its box');
      await page.screenshot({ path: join(evidence, casePrefix + '-nothing-found.png') });
      await field.fill('');
      const display = directory.locator('[data-hub-display-panel]');
      await display.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(evidence, casePrefix + '-display.png') });
      await press(display.getByRole('switch', { name: 'Stronger Contrast' }));
      await directory.locator('[data-hub-directory-list]').evaluate(el => { el.scrollTop = 0; });
      await page.screenshot({ path: join(evidence, casePrefix + '-contrast.png') });
      await press(display.getByRole('switch', { name: 'Stronger Contrast' }));
      await press(display.getByRole('button', { name: 'Largest' }));
      await press(display.getByRole('button', { name: 'Español' }));
      await directory.getByRole('heading', { name: '¿Qué estás buscando?' }).waitFor();
      assert.equal(await directory.getAttribute('lang'), 'es');
      assert.ok(await directory.locator('[data-hub-directory-list]').evaluate(el => el.scrollWidth - el.clientWidth) <= 1, 'the largest text never scrolls sideways');
      await page.screenshot({ path: join(evidence, casePrefix + '-spanish-largest.png') });
      await press(display.getByRole('switch', { name: /Hub sencillo/ }));
      await press(directory.getByRole('button', { name: 'Cerrar', exact: true }));
      await directory.waitFor({ state: 'detached' });
      await page.locator('[data-hub-grid="simple"]').getByText('Registra tus sesiones y resultados').waitFor();
      await page.screenshot({ path: join(evidence, casePrefix + '-simple.png') });
      await page.goto(new URL('/hub?panel=display', page.url()).href);
      await display.waitFor();
      assert.equal(new URL(page.url()).search, '', 'the address is cleaned so Back cannot reopen it');
      await press(display.getByRole('button', { name: 'English' }));
      await press(display.getByRole('button', { name: 'Normal' }));
      await press(directory.getByRole('button', { name: 'Close', exact: true }));
      await directory.waitFor({ state: 'detached' });
      results.push({ case: activeCase, scenario: 'explanations, steps, languages, largest text and the simple Hub', status: 'passed' });
      await chooseView('carousel', 'Carousel View');
      await page.locator('[data-hub-section="home"]').waitFor();
      await page.evaluate(() => { localStorage.clear(); sessionStorage.setItem('sp_guest_conversion_bar_dismissed_v1', '1'); });
      await page.reload();
      await recent.waitFor();
      if (renderer === 'webgl') await page.waitForFunction(() => window.__hubProjectedCards().length === 3);
      // The header publishes its height after the first paint. Measure motion
      // only once two frames, a quarter second apart, agree on the stage.
      await page.waitForFunction(async () => {
        const read = () => JSON.stringify(document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect());
        const before = read();
        await new Promise(done => setTimeout(done, 250));
        return before === read() && [...document.images].every(image => image.complete);
      });
      assert.deepEqual(errors, []);
      results.push({ case: activeCase, scenario: 'arrows, directory, search, guides, grid, Back and remembered view', status: 'passed' });
      activeCase = casePrefix + '-stationary-landing';
      await checkStationaryLanding(page, renderer);
      if (viewport.width === 1440) await checkLandingFrames(page, renderer);
      results.push({ case: activeCase, scenario: 'stationary cards under ordinary motion preferences', status: 'passed' });
      activeCase = casePrefix + '-world-directories';
      const inventories = {
        media: ['social-media', 'news', 'video-library', 'trivia', 'marketplace'],
        training: ['training', 'personal-assistant', 'poker-tools', 'bankroll-manager', 'poker-academy', 'preflop-charts', 'toke-tracker', 'club-commander', 'poker-near-me'],
      };
      const stage = page.locator('[data-hub-carousel-stage]');
      // Wide screens have an arrow; a phone moves the focused deck with its keys.
      const nextCard = async scope => {
        if (!phone) return scope.getByRole('button', { name: 'Next world', exact: true }).click();
        await scope.locator('[data-hub-card][data-active="true"]').focus();
        await page.keyboard.press('ArrowRight');
      };
      const homeStageTop = (await stage.boundingBox()).y;
      const header = page.locator('[data-layout-test-header]');
      const openCard = async (id, imageName = id) => {
        let point;
        if (renderer === 'webgl') {
          await page.waitForFunction(name => window.__hubProjectedCards().some(card => card.src === '/cards/' + name + '.webp'), imageName);
          const card = await page.evaluate(name => window.__hubProjectedCards().find(card => card.src === '/cards/' + name + '.webp'), imageName);
          point = { x: (Math.max(0, card.left) + Math.min(viewport.width, card.right)) / 2, y: (card.top + card.bottom) / 2 };
        } else {
          const box = await stage.locator('[data-hub-card="' + id + '"]').boundingBox();
          assert.ok(box, id + ' is visible');
          point = { x: (Math.max(0, box.x) + Math.min(viewport.width, box.x + box.width)) / 2, y: box.y + box.height / 2 };
        }
        if (viewport.width === 390) await page.touchscreen.tap(point.x, point.y);
        else await page.mouse.click(point.x, point.y);
      };
      for (const [section, ids] of Object.entries(inventories)) {
        activeCase = casePrefix + '-open-' + section;
        await openCard('hub-' + section + '-portal');
        await page.waitForURL(url => url.pathname === '/hub' && url.searchParams.get('section') === section);
        const group = page.locator('[data-hub-section="' + section + '"]');
        await group.waitFor();
        const sectionTitle = section === 'media' ? 'Social Media, News & Videos' : 'Training Games, Tools & More';
        assert.equal(await group.getAttribute('aria-label'), sectionTitle, 'the carousel keeps its accessible section name');
        assert.equal(await page.getByRole('navigation', { name: 'World Hub section', exact: true }).count(), 0);
        assert.equal(await page.getByRole('link', { name: /World Hub/i }).count(), 0);
        assert.equal(await page.getByRole('heading', { name: sectionTitle, exact: true }).count(), 0);
        assert.ok(Math.abs((await group.boundingBox()).y - homeStageTop) <= 1, 'the removed section header leaves no gap above the carousel');
        if (renderer === 'fallback') {
          assert.deepEqual(await group.locator('[data-hub-card]').evaluateAll(cards => cards.map(card => card.dataset.hubCard)), ids);
        } else {
          const expectedLabels = section === 'media'
            ? ['Social Media', 'News', 'Video Library', 'Trivia', 'Marketplace']
            : ['Training', 'Personal Assistant', 'Odds Calculator', 'Bankroll Manager', 'Poker Academy', 'Preflop Charts', 'Toke Tracker', 'Club Commander', 'Poker Near Me'];
          const options = group.getByRole('navigation', { name: 'World Hub destinations' }).getByRole('button');
          assert.deepEqual(await options.allTextContents(), expectedLabels);
        }
        assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), defaults, 'a group visit does not enter the original recent row');
        activeCase = casePrefix + '-reload-' + section;
        await page.reload();
        await group.waitFor();
        activeCase = casePrefix + '-open-' + ids[0];
        await openCard(ids[0]);
        await page.waitForURL(url => url.pathname === '/hub/' + ids[0]);
        await page.goBack();
        await group.waitFor();
        assert.equal(await recent.locator('[data-world-id]').first().getAttribute('data-world-id'), ids[0]);
        if (section === 'training') {
          activeCase = casePrefix + '-training-neighbors';
          const renderedWindow = async center => {
            const cards = await page.waitForFunction(({ renderer, center }) => {
              const cards = renderer === 'webgl'
                ? window.__hubProjectedCards().map(card => ({ ...card, id: card.src.split('/').pop().replace('.webp', '') }))
                : [...document.querySelectorAll('[data-hub-card]:not([hidden])')].map(node => {
                  const { left, right, top, bottom } = node.getBoundingClientRect();
                  return { id: node.dataset.hubCard, left, right, top, bottom, cx: (left + right) / 2 };
                }).sort((a, b) => a.cx - b.cx);
              return cards.length === 5 && cards[2].id === center && Math.abs(cards[2].cx - innerWidth / 2) < 3 ? cards : false;
            }, { renderer, center });
            return cards.jsonValue();
          };
          const opening = await renderedWindow('training');
          assert.deepEqual(opening.map(card => card.id), ['club-commander', 'poker-near-me', 'training', 'personal-assistant', 'poker-tools']);
          // Click the visible part of the first right neighbor outside the center card.
          const assistant = opening[3];
          const x = (Math.max(opening[2].right, assistant.left) + Math.min(viewport.width, assistant.right)) / 2;
          const y = (assistant.top + assistant.bottom) / 2;
          if (viewport.width === 390) await page.touchscreen.tap(x, y);
          else await page.mouse.click(x, y);
          await page.waitForURL(url => url.pathname === '/hub/personal-assistant');
          await page.goBack();
          await group.waitFor();
          const afterMove = await renderedWindow('personal-assistant');
          assert.deepEqual(afterMove.map(card => card.id), ['poker-near-me', 'training', 'personal-assistant', 'poker-tools', 'bankroll-manager']);
          results.push({ case: activeCase, scenario: 'one tap opens a side card and one Back centres that card', status: 'passed' });
        }
        if (section === 'media') {
          activeCase = casePrefix + '-return-trivia';
          const waitForTrivia = () => page.waitForFunction(mode =>
            window.__hubLandingCards(mode).some(card => card.src === '/cards/trivia.webp' && Math.abs(card.cx - innerWidth / 2) < 3),
          renderer);
          if (renderer === 'webgl') {
            await group.getByRole('navigation', { name: 'World Hub destinations' }).getByRole('button', { name: 'Trivia', exact: true }).focus();
            await page.keyboard.press('Enter');
          } else {
            await group.locator('[data-hub-card="social-media"][data-active="true"]').focus();
            await page.keyboard.press('ArrowLeft');
            await page.keyboard.press('ArrowLeft');
            await waitForTrivia();
            await openCard('trivia');
          }
          await page.waitForURL(url => url.pathname === '/hub/trivia');
          await header.getByRole('button', { name: 'Go Back', exact: true }).click();
          await group.waitFor();
          await waitForTrivia();
          await page.goForward();
          await page.waitForURL(url => url.pathname === '/hub/trivia');
          await page.goBack();
          await group.waitFor();
          await waitForTrivia();
          results.push({ case: activeCase, scenario: 'header Back and browser Forward/Back each restore the Trivia card in one step', status: 'passed' });
          if (renderer === 'fallback') {
            activeCase = casePrefix + '-return-swiped-card';
            const marketplace = group.locator('[data-hub-card="marketplace"][data-active="true"]');
            await nextCard(group);
            await marketplace.waitFor();
            await header.getByRole('button', { name: 'Go To The Hub', exact: true }).click();
            await page.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
            await page.goBack();
            await marketplace.waitFor();
            results.push({ case: activeCase, scenario: 'Hub opens Arena and one Back restores the deck even without opening a destination', status: 'passed' });
          }
        }
        await header.getByRole('button', { name: 'Go Back', exact: true }).click();
        await page.locator('[data-hub-section="home"]').waitFor();
        await page.evaluate(() => localStorage.removeItem('hub-vanguard-recent-worlds:v1:guest'));
        await page.reload();
        await recent.waitFor();
      }
      if (renderer === 'webgl' && viewport.width === 1440) {
        activeCase = casePrefix + '-keyboard-portal';
        const nav = page.getByRole('navigation', { name: 'World Hub destinations' });
        const training = nav.getByRole('button', { name: 'Training Games, Tools & More' });
        await training.focus();
        assert.equal(await training.evaluate(button => document.activeElement === button), true);
        await page.keyboard.press('Enter');
        await page.locator('[data-hub-section="training"]').waitFor();
      }
      for (const section of Object.keys(inventories)) {
        activeCase = casePrefix + '-direct-' + section + '-global-hub';
        await page.goto(origin + '/hub?section=' + section);
        await page.locator('[data-hub-section="' + section + '"]').waitFor();
        await header.getByRole('button', { name: 'Go To The Hub', exact: true }).click();
        await page.waitForURL(url => url.pathname === '/hub' && !url.searchParams.has('section'));
        await page.locator('[data-hub-section="home"]').waitFor();
        activeCase = casePrefix + '-new-tab-' + section + '-global-back';
        const freshPage = await context.newPage();
        await freshPage.goto(origin + '/hub?section=' + section);
        await freshPage.locator('[data-hub-section="' + section + '"]').waitFor();
        await freshPage.getByRole('button', { name: 'Go Back', exact: true }).click();
        await freshPage.waitForURL(url => url.pathname === '/hub' && !url.searchParams.has('section'));
        await freshPage.locator('[data-hub-section="home"]').waitFor();
        await freshPage.close();
      }
      if (renderer === 'fallback') {
        activeCase = casePrefix + '-same-page-hub';
        await nextCard(stage);
        await stage.locator('[data-hub-card="hub-training-portal"][data-active="true"]').waitFor();
        await header.getByRole('button', { name: 'Go To The Hub', exact: true }).click();
        await stage.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
        results.push({ case: activeCase, scenario: 'Hub recentres Arena even on the Hub landing page', status: 'passed' });
      }
      activeCase = casePrefix + '-direct-arena';
      await openCard('club-arena', 'poker-arena');
      await page.waitForURL(url => url.pathname === '/hub/club-arena');
      await page.goBack();
      await page.locator('[data-hub-section="home"]').waitFor();
      assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), defaults);
      assert.deepEqual(errors, []);
      results.push({ case: casePrefix + '-world-directories', scenario: 'single-tap portals, five media and nine training destinations, section layout, global Back and Hub controls, recent visits, reload and direct Arena', status: 'passed' });
    }
    if (renderer === 'fallback' && viewport.width === 390 && !bannerVisible) {
      await recent.locator('[data-world-id="news"]').click();
      await page.locator('[data-fixture-world="/hub/news"]').waitFor({ state: 'attached' });
      await page.evaluate(() => window.__navigateHubFixture('/hub'));
      await recent.waitFor();
      assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), ['news', 'personal-assistant', 'poker-near-me', 'video-library']);
      for (const path of ['/hub/poker-near-me/lobby', '/hub/bankroll-manager', '/hub/training', '/hub/video-library', '/hub/training/games', '/hub/club-arena/table/1', '/hub']) {
        await page.evaluate(url => window.__navigateHubFixture(url), path);
      }
      await recent.waitFor();
      const expected = ['training', 'video-library', 'bankroll-manager', 'poker-near-me'];
      assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), expected);
      await page.reload(); await recent.waitFor();
      assert.deepEqual(await recent.locator('[data-world-id]').evaluateAll(nodes => nodes.map(node => node.dataset.worldId)), expected);
      await page.locator('[data-hub-card="club-arena"]').focus();
      await page.keyboard.press('ArrowRight');
      await page.locator('[data-hub-card="hub-training-portal"][data-active="true"]').waitFor();
      await page.keyboard.press('Home');
      await page.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
      results.push({ scenario: 'actual rail click, completed-route recency, deduplication, Arena exclusion, reload persistence and keyboard order', status: 'passed' });
    }
    await context.close();
  }
  // A narrow, short stage. Phones have no arrows (owner, 2026-12-22), so the
  // three entrances must fit by themselves and still move by key and by tap.
  activeCase = 'fallback-375x470-compact-phone-deck';
  const compactContext = await browser.newContext({ viewport: { width: 375, height: 470 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await compactContext.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await compactContext.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) { return type.startsWith('webgl') ? null : original.call(this, type, ...args); };
  });
  const compactPage = await compactContext.newPage();
  lastPage = compactPage;
  lastMeasurement = null;
  const compactErrors = [];
  compactPage.on('pageerror', error => compactErrors.push(error.message));
  await compactPage.goto(origin + '/hub');
  await compactPage.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
  await compactPage.waitForFunction(() => {
    const stage = document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect();
    const banner = document.querySelector('[data-testid="guest-conversion-bar"]')?.getBoundingClientRect();
    return banner && stage.top >= banner.bottom && stage.height < 240;
  });
  // Under reduced motion the global stylesheet gives every element a 0.01ms
  // transition, and a loaded CI runner can stretch a frame past a measurement.
  // Read the deck only once nothing is transitioning and two frames agree.
  const settledCompactDeck = () => compactPage.evaluate(() => { window.__compactDeckFrame = null; }).then(() => compactPage.waitForFunction(() => {
    const nav = document.querySelector('[data-hub-card-navigation]');
    const stage = document.querySelector('[data-hub-carousel-stage]').getBoundingClientRect();
    const deck = {
      stage: { top: stage.top, bottom: stage.bottom },
      arrows: [...nav.querySelectorAll('button[aria-label="Previous world"], button[aria-label="Next world"]')].filter(button => button.offsetParent).length,
      cards: window.__hubLandingCards('fallback').map(card => {
        const x = card.cx;
        const y = (card.top + card.bottom) / 2;
        const hit = document.elementFromPoint(x, y)?.closest('[data-hub-card]');
        return { ...card, x, y, receivesPointer: Boolean(hit) && new URL(hit.querySelector('img').src).pathname === card.src };
      }),
    };
    const frame = JSON.stringify(deck);
    const settled = frame === window.__compactDeckFrame && nav.getAnimations({ subtree: true }).every(animation => animation.playState === 'finished');
    window.__compactDeckFrame = frame;
    return settled && deck;
  })).then(handle => handle.jsonValue());
  const compactDeck = await settledCompactDeck();
  assert.equal(compactDeck.arrows, 0, 'a phone shows no arrows, even on a short stage');
  assert.deepEqual(compactDeck.cards.map(card => card.src.split('/').pop().replace('.webp', '')), initial);
  for (const card of compactDeck.cards) {
    assert.ok(card.left >= 0 && card.right <= 375, 'every compact entrance is completely on screen');
    assert.ok(card.top >= compactDeck.stage.top - 1 && card.bottom <= compactDeck.stage.bottom + 1, 'every compact entrance stays inside the short stage');
    assert.equal(card.receivesPointer, true, 'every compact entrance receives its own tap');
  }
  await compactPage.locator('[data-hub-card="club-arena"]').focus();
  await compactPage.keyboard.press('ArrowRight');
  await compactPage.locator('[data-hub-card="hub-training-portal"][data-active="true"]').waitFor();
  await compactPage.keyboard.press('ArrowLeft');
  await compactPage.locator('[data-hub-card="club-arena"][data-active="true"]').waitFor();
  const training = (await settledCompactDeck()).cards[2];
  await compactPage.touchscreen.tap(training.x, training.y);
  await compactPage.waitForURL(url => url.pathname === '/hub' && url.searchParams.get('section') === 'training');
  assert.deepEqual(compactErrors, []);
  await compactPage.screenshot({ path: join(evidence, `${activeCase}.png`) });
  results.push({ case: activeCase, deck: compactDeck, scenario: 'a short phone stage has no arrows, shows all three entrances whole, moves by key and opens a turned neighbour with one tap', status: 'passed' });
  await compactContext.close();

  // Regression guard (client_crash_log #3579, alert 455590, 2026-12-11):
  // Aborting /cards/poker-arena.webp?v=approved-v5-20261201 must NEVER trip
  // HubErrorBoundary ("3D Canvas Engine") or tear down the WebGL canvas.
  activeCase = 'webgl-aborted-arena-frame-texture';
  const abortContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const crashReports = [];
  await abortContext.route('**/*', route => {
    const reqUrl = new URL(route.request().url());
    if (reqUrl.pathname === '/api/client-crash-log') {
      crashReports.push(route.request().postData() || 'crash');
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
    if (reqUrl.origin !== origin) return route.abort();
    if (reqUrl.pathname === '/cards/poker-arena.webp') return route.abort('failed');
    return route.continue();
  });
  await abortContext.addInitScript(() => {
    sessionStorage.setItem('sp_guest_conversion_bar_dismissed_v1', '1');
  });
  const abortPage = await abortContext.newPage();
  lastPage = abortPage;
  lastMeasurement = null;
  const abortErrors = [];
  abortPage.on('pageerror', error => abortErrors.push(error.message));
  await abortPage.goto(origin + '/hub');
  await abortPage.waitForFunction(() => window.__hubThree?.gl.domElement.isConnected && window.__hubProjectedCards().length === 2, { timeout: 15000 });
  // Wait past the bounded retry window (400ms + 800ms) so terminal error state is exercised.
  await abortPage.waitForTimeout(1600);
  const abortState = await abortPage.evaluate(() => ({
    canvasConnected: Boolean(window.__hubThree?.gl.domElement.isConnected),
    fallbackShown: Boolean(document.querySelector('[data-hub-card-navigation]')),
    projectedCards: window.__hubProjectedCards().map(c => c.src),
  }));
  assert.equal(abortState.canvasConnected, true, 'WebGL canvas must remain mounted when poker-arena.webp fails');
  assert.equal(abortState.fallbackShown, false, 'HubErrorBoundary fallback must not trip on texture fetch failure');
  assert.equal(abortState.projectedCards.length, 2, 'sibling 3D portal cards continue rendering');
  assert.deepEqual(crashReports, [], 'no crash report may be emitted for a failed texture fetch');
  assert.deepEqual(abortErrors, [], 'no uncaught pageerror on aborted WebGL texture');
  results.push({ case: activeCase, state: abortState, scenario: 'aborted poker-arena.webp never crashes 3D Canvas Engine or trips HubErrorBoundary', status: 'passed' });
  await abortContext.close();

  await writeFile(join(evidence, 'results.json'), JSON.stringify({ status: 'passed', observedAt: new Date().toISOString(), source: 'actual WorldHub, card components, approved header and styled-jsx GuestConversionBar; local guest/router fixture', results }, null, 2));
  console.log(`World Hub browser qualification passed: ${results.length} cases. Evidence: ${evidence}`);
} catch (error) {
  if (lastPage && !lastPage.isClosed()) await lastPage.screenshot({ path: join(evidence, `failed-${activeCase}.png`) }).catch(() => {});
  await writeFile(join(evidence, 'failure.json'), JSON.stringify({ status: 'failed', case: activeCase, error: error.message, measurement: lastMeasurement, observedAt: new Date().toISOString() }, null, 2));
  throw error;
} finally {
  await browser?.close();
  if (server?.listening) await new Promise(done => server.close(done));
  await rm(scratch, { recursive: true, force: true });
}
