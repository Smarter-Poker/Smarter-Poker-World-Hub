// Poker Near Me #SmarterDesign, measured on RENDERED styles (2026-11-28).
//
// The source scanner (scripts/ci/check-pnm-smarterdesign-css.mjs, CHECK 30)
// reads literals. This reads what the browser actually painted, so an
// inherited colour, a cascade loss, a utility class or a JS-set style cannot
// slip past it. Every Poker Near Me page is loaded offline (fixtures in
// e2e/fixtures/pnmSmarterDesignFixtures.ts; no browser request leaves the
// local server) at a phone, a tablet and a desktop size, signed out, and on
// the phone also signed in, and every visible text element, button and frame
// is checked for:
//
//   - no banned hue (about 20-70 and 260-345 degrees with real saturation:
//     the same thresholds as CHECK 30) in text, borders or button fills,
//     outside the short exemption list below;
//   - no computed `text-transform: uppercase`;
//   - contrast of at least 4.5:1, or 3:1 for large text;
//   - every visible button at least 44px in its smaller dimension, unless it
//     is marked data-allow-small-target;
//   - the bottom nav fixed at bottom: 0 (CLAUDE.md rule 15);
//   - a [data-header-art] image header carrying the painted chrome "?".
//
// It also pins this week's specific fixes, and a floor of measured elements
// per page so a page that renders nothing cannot pass by reading nothing.
import { expect, test, type Page } from '@playwright/test';
import { FIXTURE_SERIES_ID, FIXTURE_TOUR_CODE, FIXTURE_VENUE_ID, TOURNAMENTS, VENUES, installPnmOffline } from './fixtures/pnmSmarterDesignFixtures';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } });
test.describe.configure({ mode: 'parallel' });

const VIEWPORTS = [
  { name: 'phone', width: 393, height: 852 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

type RouteCase = { path: string; key: string };
const ROUTES: RouteCase[] = [
  { key: 'lobby', path: '/hub/poker-near-me/lobby' },
  { key: 'venues', path: '/hub/poker-near-me/venues' },
  { key: 'map', path: '/hub/poker-near-me/map' },
  { key: 'live', path: '/hub/poker-near-me/live-games' },
  { key: 'more', path: '/hub/poker-near-me/more' },
  { key: 'roadtrip', path: '/hub/poker-near-me/roadtrip' },
  { key: 'alerts', path: '/hub/poker-near-me/alerts' },
  { key: 'saved', path: '/hub/poker-near-me/saved' },
  { key: 'series', path: '/hub/poker-near-me/series' },
  { key: 'tours', path: '/hub/poker-near-me/tours' },
  { key: 'daily-tournaments', path: '/hub/poker-near-me/daily-tournaments' },
  { key: 'events-calendar', path: '/hub/poker-near-me/events-calendar' },
  { key: 'state', path: '/hub/poker-near-me/in/nv' },
  { key: 'venue', path: `/hub/venues/${FIXTURE_VENUE_ID}` },
  { key: 'tour', path: `/hub/tours/${FIXTURE_TOUR_CODE}` },
  { key: 'series-detail', path: `/hub/series/${FIXTURE_SERIES_ID}` },
  { key: 'poker-series', path: '/hub/poker-series' },
  { key: 'home-games', path: '/hub/home-games' },
];

// Same numbers as scripts/ci/check-pnm-smarterdesign-css.mjs.
const THRESHOLDS = {
  bands: [[20, 70], [260, 345]] as Array<[number, number]>,
  saturation: 0.25,
  chroma: 0.1,
  alpha: 0.05,
};

// Each exemption covers artwork or third-party cartography, never UI ink.
const EXEMPT = [
  '.leaflet-container', // map tiles, attribution and zoom controls are Leaflet's
  '[class*="marker"]', // map markers use a categorical palette on the tiles
  '[class*="cluster"]', // marker clusters, same palette
  '.pnc-icon', // painted pictograms are artwork
  '[class*="halo"]', // logo halos sit behind third-party logos
  '[class*="avatar"]', // avatar wells frame user photographs
  '[class*="rating"]', // rating chips: the conventional star colour beside a numeric score
  '[class*="photo"]', // venue photographs and their scrims are original records
  'img, picture, video, canvas, svg image',
].join(', ');

// Global chrome with its own contracts (global-footer-visual, the approved
// global header law): measured there, not here.
const OWNED_ELSEWHERE = '[data-global-bottom-nav], .approved-global-header, [data-artwork="approved-global-header"]';

const FLOOR = { text: 12, contrast: 6, buttons: 1 };

// Known debt, tolerated by name and only on its own route. Every entry is in
// pages/hub/venues/[id].js's in-page style block, which the venue page lane
// (work/venuepage) owns this round: slate #64748b labels and #475569 muted
// values on the dark info panel read 2.5-4.0:1, and the address button is
// 22px tall at desktop. Remove an entry the moment its source is fixed;
// nothing new is added here without a named owner. Everything else on every
// page is held to the full rule.
type Debt = { rule: 'contrast' | 'small'; route: RegExp; element: RegExp; owner: string };
const KNOWN_DEBT: Debt[] = [
  // Empty: the venue page contrast and 44px items were fixed at source on 2026-11-28.
];

type Audit = Awaited<ReturnType<typeof audit>>;

async function audit(page: Page) {
  return page.evaluate(({ T, EXEMPT, OWNED_ELSEWHERE }) => {
    const parse = (c: string): [number, number, number, number] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x, i) => (x.endsWith('%') ? (parseFloat(x) / 100) * (i < 3 ? 255 : 1) : parseFloat(x)));
      return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]];
    };
    const hsl = ([r, g, b]: number[]) => {
      const R = r / 255, G = g / 255, B = b / 255;
      const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2;
      let h = 0; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      if (d) h = max === R ? 60 * (((G - B) / d) % 6) : max === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4);
      return { h: h < 0 ? h + 360 : h, s, chroma: d };
    };
    const banned = (c: [number, number, number, number] | null) => {
      if (!c || c[3] < T.alpha) return false;
      const { h, s, chroma } = hsl(c);
      return s >= T.saturation && chroma >= T.chroma && T.bands.some(([a, b]) => h >= a && h <= b);
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: number[], b: number[]) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const over = (top: number[], under: number[]) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
    const gradientStops = (img: string) => (img.match(/rgba?\([^)]+\)/g) || []).map(parse).filter(Boolean) as number[][];

    // The colour behind an element: composite backgrounds up the tree until
    // an opaque layer. A gradient counts as the mean of its stops (the
    // colour under the middle of a label); a url() image means the backdrop
    // is artwork, which this cannot measure, so the element is not scored.
    //
    // background-image can hold several comma-separated layers, painted first
    // on top. A card with a metallic edge stacks its fill over a silver
    // border-box gradient; averaging every stop of both made the navy
    // newsletter card read as slate and failed its teal label at 2.3:1 when
    // the label actually sits on navy (2026-11-29). Layers are read top-down
    // and the walk stops at the first opaque one, exactly as for elements.
    const PAGE = [4, 13, 24, 1];
    const imageLayers = (img: string) => {
      const out: string[] = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < img.length; i += 1) {
        if (img[i] === '(') depth += 1;
        else if (img[i] === ')') depth -= 1;
        else if (img[i] === ',' && depth === 0) { out.push(img.slice(start, i)); start = i + 1; }
      }
      out.push(img.slice(start));
      return out.map((layer) => layer.trim()).filter((layer) => layer && layer !== 'none');
    };
    const backdrop = (el: Element): number[] | null => {
      const layers: number[][] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.backgroundImage && cs.backgroundImage !== 'none') {
          for (const layer of imageLayers(cs.backgroundImage)) {
            if (/url\(/.test(layer)) return null;
            const stops = gradientStops(layer);
            if (!stops.length) continue;
            const mean = [0, 1, 2, 3].map((i) => stops.reduce((s, c) => s + c[i], 0) / stops.length);
            layers.push(mean);
            if (mean[3] >= 0.99) return layers.reverse().reduce((under, top) => over(top, under), PAGE);
          }
        }
        const bg = parse(cs.backgroundColor);
        if (bg && bg[3] > 0) { layers.push(bg); if (bg[3] >= 0.99) break; }
      }
      return layers.reverse().reduce((under, top) => over(top, under), PAGE);
    };

    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      let opacity = 1;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
        opacity *= parseFloat(cs.opacity || '1');
        if (cs.clipPath && /inset\(50%|circle\(0/.test(cs.clipPath)) return false;
        if (cs.clip && cs.clip.startsWith('rect(0') && r.width <= 2) return false;
      }
      return opacity > 0.1;
    };
    const describe = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
      return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + ' "' + (el.textContent || '').trim().slice(0, 40) + '"';
    };

    const problems = { hue: [] as string[], uppercase: [] as string[], contrast: [] as string[], small: [] as string[] };
    let textCount = 0, contrastCount = 0, buttonCount = 0;

    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (el.closest(OWNED_ELSEWHERE) || el.closest('script, style, noscript, template, head')) continue;
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
      const isButton = el.matches('button, [role="button"], input[type="button"], input[type="submit"], .sd-button');
      const cs = getComputedStyle(el);
      const framed = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat((cs as any)['border' + s + 'Width']) > 0 && (cs as any)['border' + s + 'Style'] !== 'none');
      if (!ownText && !isButton && !framed) continue;
      if (!visible(el)) continue;
      const exempt = !!el.closest(EXEMPT);

      if (ownText) {
        textCount++;
        if (cs.textTransform === 'uppercase') problems.uppercase.push(describe(el));
        const ink = parse(cs.color);
        if (!exempt && banned(ink)) problems.hue.push('text ' + cs.color + ' on ' + describe(el));
        const back = backdrop(el);
        if (ink && back && !el.closest(':disabled, [aria-disabled="true"]')) {
          contrastCount++;
          const fg = over(ink, back);
          const size = parseFloat(cs.fontSize);
          const large = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
          const need = large ? 3 : 4.5;
          const got = ratio(fg, back);
          if (got + 0.005 < need) problems.contrast.push(got.toFixed(2) + ':1 (needs ' + need + ') ' + cs.color + ' over rgb(' + back.slice(0, 3).map(Math.round).join(',') + ') ' + describe(el));
        }
      }
      if ((isButton || framed) && !exempt) {
        for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
          if (parseFloat((cs as any)['border' + side + 'Width']) > 0 && banned(parse((cs as any)['border' + side + 'Color']))) {
            problems.hue.push('border ' + (cs as any)['border' + side + 'Color'] + ' on ' + describe(el));
            break;
          }
        }
      }
      if (isButton) {
        buttonCount++;
        if (!exempt) {
          if (banned(parse(cs.backgroundColor))) problems.hue.push('fill ' + cs.backgroundColor + ' on ' + describe(el));
          const stop = gradientStops(cs.backgroundImage || '').find((c) => banned(c as any));
          if (stop) problems.hue.push('gradient stop rgb(' + stop.join(',') + ') on ' + describe(el));
        }
        if (!el.closest('[data-allow-small-target]') && !el.closest('.leaflet-container') && cs.pointerEvents !== 'none') {
          const r = el.getBoundingClientRect();
          if (Math.min(r.width, r.height) < 43.5) problems.small.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + describe(el));
        }
      }
    }
    return { problems, textCount, contrastCount, buttonCount };
  }, { T: THRESHOLDS, EXEMPT, OWNED_ELSEWHERE });
}

async function scrollThrough(page: Page) {
  // Mount every LazyPanel (600px rootMargin) by walking the page down in
  // viewport steps, then return to the top so the footer is shown again.
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(() => {
      const before = window.scrollY;
      window.scrollBy(0, Math.max(300, window.innerHeight * 0.8));
      return window.scrollY === before;
    });
    await page.waitForTimeout(150);
    if (done) break;
  }
  // A long discovery document keeps growing as panels mount, so the walk
  // above can end before the last tool. Bring each subsection into view too.
  const sections = await page.locator('.pnm-subsection[id]').evaluateAll((els) => els.map((el) => el.id));
  for (const id of sections) {
    // Until its panel has mounted, not for a fixed quarter second: panels above it
    // still grow, WebKit does not hold the reader's place while they do, and a busy
    // runner delivers the observer late. It failed five unrelated pull requests in
    // December as "the Tournament Alerts toggle mounts".
    await expect.poll(() => page.evaluate((target) => {
      const section = document.getElementById(target);
      section?.scrollIntoView({ block: 'center' });
      return section?.querySelectorAll('.pnm-lazy[data-mounted="false"]').length ?? 0;
    }, id), { message: `${id} mounts when it is scrolled to`, timeout: 20_000, intervals: [100, 250, 500] }).toBe(0);
  }
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

async function expectChrome(page: Page, path: string, viewportHeight: number) {
  const header = page.locator('[data-header-art]').first();
  // On a phone a room's own name is the title of its page, so the picture strip gives up its place.
  const room = /^\/hub\/venues\//.test(path) && (page.viewportSize()?.width ?? 0) <= 768;
  await expect(room ? page.getByTestId('room-answer') : header, `${path} has its header`).toBeVisible({ timeout: 30_000 });
  const help = header.locator('.sd-header-help');
  await expect(help, `${path} header carries the chrome "?"`).toHaveCount(1);
  await expect(help.locator('img')).toHaveAttribute('src', /\/images\/smarterdesign\/header-help\.webp/);

  const nav = page.locator('[data-global-bottom-nav="true"]');
  await expect(nav, `${path} has the global bottom nav`).toHaveCount(1);
  await expect(nav).toHaveCSS('position', 'fixed');
  const box = await nav.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { bottom: r.bottom, height: r.height, cssBottom: getComputedStyle(el).bottom };
  });
  expect(box.cssBottom, `${path} footer is pinned at bottom: 0`).toBe('0px');
  // A deep link scrolls to its section on load, and useHideOnScroll then
  // slides the bar off the bottom edge. It may sit on the edge or below it,
  // never above it (that is the mid-page footer rule 15 forbids).
  expect(box.bottom, `${path} footer never floats above the bottom edge`).toBeGreaterThan(viewportHeight - 4);
  expect(box.bottom, `${path} footer is on or just below the bottom edge`).toBeLessThan(viewportHeight + box.height + 4);
}

/**
 * Every control can be pressed where it is drawn. Each one is brought to the middle of the
 * screen and asked what a finger there would touch. On 2027-01-01 this found a locked panel's
 * button lying under a second lock; the week before, a label stood on the map's rooms.
 * Fixed bars are left out (a page scrolls under them), and so is anything hidden from readers.
 */
async function coveredControls(page: Page) {
  return page.evaluate(() => {
    const covered: string[] = [];
    let measured = 0;
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${(el.getAttribute('class') || '').split(' ').slice(0, 2).join('.')}`;
    const pinned = (el: Element | null) => {
      for (let node = el; node; node = node.parentElement) if (['fixed', 'sticky'].includes(getComputedStyle(node).position)) return true;
      return false;
    };
    for (const el of Array.from(document.querySelectorAll('a[href], button, input, select, [role="button"]'))) {
      if (el.closest('[aria-hidden="true"], [inert], nextjs-portal, .leaflet-container') || pinned(el)) continue;
      if (!(el as HTMLElement).checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' as ScrollBehavior });
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (box.width < 4 || box.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      measured += 1;
      const top = document.elementFromPoint(x, y);
      if (!top || el.contains(top) || top.contains(el) || top.closest('label')?.contains(el) || pinned(top)) {
        // A disabled control's own box answers as its parent, which is still not a cover.
        continue;
      }
      covered.push(`${name(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}" is under ${name(top)}`);
    }
    window.scrollTo(0, 0);
    return { covered, measured, wider: document.documentElement.scrollWidth - innerWidth };
  });
}

function report(path: string, label: string, result: Audit) {
  const { problems } = result;
  const lines = (name: string, list: string[]) => (list.length ? `\n  ${name} (${list.length}):\n    ` + list.slice(0, 25).join('\n    ') : '');
  return `${path} at ${label}` +
    lines('banned hue', problems.hue) + lines('uppercase', problems.uppercase) +
    lines('contrast', problems.contrast) + lines('touch target under 44px', problems.small);
}

async function pageSpecificFixes(page: Page, key: string) {
  if (key === 'more') {
    // Each tool is a card until it is chosen, and then it opens in place.
    for (const name of ['Best Time To Go', 'Road Trip Planner', 'Social Feed', 'Game Alerts', 'Near Me Now', 'Trip Cost Calculator']) {
      await page.locator('.more-tool-card', { hasText: name }).click();
    }
  }
  if (key === 'roadtrip' || key === 'more') {
    const planner = page.locator('.road-trip-planner').first();
    await expect(planner, 'the Road Trip Planner mounts').toBeVisible({ timeout: 30_000 });
    const roles = await planner.locator('.rtp-role').evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
    expect(roles.length, 'From, Via and To role labels render').toBeGreaterThanOrEqual(2);
    expect(new Set(roles).size, `every .rtp-role shares one ink: ${roles.join(', ')}`).toBe(1);
    const [r, g, b] = (roles[0].match(/\d+(\.\d+)?/g) || []).map(Number);
    expect(r > g + 40 && r > b + 40, `.rtp-role is not red (${roles[0]})`).toBe(false);
    expect(b, `.rtp-role is the ice ink (${roles[0]})`).toBeGreaterThan(200);
    const placeholders = await planner.locator('input').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).placeholder || ''));
    expect(placeholders.some((p) => /origin/i.test(p)), 'an Origin field renders').toBe(true);
    expect(placeholders.some((p) => /destination/i.test(p)), 'a Destination field renders').toBe(true);
    for (const p of placeholders) expect(p, `placeholder "${p}" carries no E.G.`).not.toMatch(/e\.\s*g\./i);
  }
  if (key === 'alerts' || key === 'more') {
    const toggle = page.locator('.tournament-alerts .ta-toggle').first();
    await expect(toggle, 'the Tournament Alerts toggle mounts').toBeVisible({ timeout: 30_000 });
    const text = (await toggle.innerText()).trim();
    expect(['On', 'Off'], `.ta-toggle reads On or Off, read "${text}"`).toContain(text);
    await expect(toggle).toHaveAttribute('aria-pressed', text === 'On' ? 'true' : 'false');
  }
  if (key === 'more') {
    for (const tool of ['.road-trip-planner', '.trip-calc', '.near-me-feed', '.tournament-alerts', '.social-layer', '.peak-activity-heatmap']) {
      await expect(page.locator(tool).first(), `More Tools mounts ${tool}`).toBeAttached({ timeout: 30_000 });
    }
  }
  if (key === 'venue') {
    // Owner, 2027-01-01: a room shows about how many tables are going, and through the day.
    const games = page.locator('[data-venue-live-games] [data-live-block="estimated"]');
    await expect(games.getByText('About 5 Tables'), 'the room page shows its estimated tables').toBeVisible({ timeout: 30_000 });
    await expect(games.getByText('About 3 Tables')).toBeVisible();
    await expect(games.locator('.pnm-usual-day__bars i'), 'and the whole day').toHaveCount(24);
    await expect(games.getByText('Not A Live Count')).toBeVisible();
    await expect(page.locator('[data-live-block="spread"]').getByText('5/10 Pot Limit Omaha')).toBeVisible();
    const answer = page.getByTestId('room-answer');
    await expect(answer, 'the room answers first').toBeVisible({ timeout: 30_000 });
    expect((await answer.locator('h1').innerText()).trim().length, 'and is named').toBeGreaterThan(2);
    const map = page.locator('.map-section').first();
    if (await map.count()) {
      const order = await page.evaluate(() => {
        const d = document.querySelector('[data-testid="room-answer"]')!;
        const m = document.querySelector('.map-section')!;
        return {
          domFirst: !!(d.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING),
          deckTop: d.getBoundingClientRect().top,
          mapTop: m.getBoundingClientRect().top,
        };
      });
      expect(order.domFirst, 'the answer comes before the map section in the document').toBe(true);
      expect(order.deckTop, 'the answer is drawn above the map section').toBeLessThan(order.mapTop);
    }
  }
}

const SIGNED = [
  { signedIn: false, label: 'signed out', viewports: VIEWPORTS },
  { signedIn: true, label: 'signed in', viewports: VIEWPORTS.filter((v) => v.name === 'phone') },
];

for (const route of ROUTES) {
  for (const mode of SIGNED) {
    for (const vp of mode.viewports) {
      test(`${route.path} ${vp.width}x${vp.height} ${mode.label} renders #SmarterDesign`, async ({ page, context, baseURL, browserName }) => {
        // WebKit runs the phone and desktop sizes signed out; Chromium runs
        // the whole matrix. Both engines paint the same cascade, so this keeps
        // the cross-engine check without doubling the job.
        test.skip(browserName === 'webkit' && (vp.name === 'tablet' || mode.signedIn), 'measured in Chromium');
        test.setTimeout(120_000);
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await installPnmOffline(context, page, new URL(baseURL!).origin, mode.signedIn);

        const response = await page.goto(route.path, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        // 503 is allowed: a detail page whose server-side lookup cannot run
        // (series/[id] offline) answers 503 so crawlers retry, and the
        // browser still renders the page from its own fetch.
        const status = response?.status() ?? 0;
        expect(status < 500 || status === 503, `${route.path} answered ${status}`).toBe(true);
        await page.waitForLoadState('load');
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});

        await expectChrome(page, route.path, vp.height);
        // The tabs on the screen: two are buttons, and a site-wide phone rule once made those two larger.
        const tabSizes = await page.locator('nav.pnm-explore > a, nav.pnm-explore > button').evaluateAll((tabs) => tabs.filter((tab) => (tab as HTMLElement).offsetParent).map((tab) => getComputedStyle(tab).font));
        expect(new Set(tabSizes).size, `${route.path} top tabs share one type: ${tabSizes.join(' | ')}`).toBeLessThanOrEqual(1);
        await scrollThrough(page);
        await pageSpecificFixes(page, route.key);

        const reach = await coveredControls(page);
        expect(reach.measured, `${route.path} has controls to press`).toBeGreaterThan(4);
        expect(reach.covered, `${route.path} at ${vp.width}px: nothing lies on top of a control`).toEqual([]);
        expect(reach.wider, `${route.path} is no wider than the screen at ${vp.width}px`).toBeLessThanOrEqual(1);

        const result = await audit(page);
        const label = `${vp.width}x${vp.height} ${mode.label} (${browserName})`;
        test.info().annotations.push({ type: 'measured', description: `${result.textCount} text, ${result.contrastCount} contrast-scored, ${result.buttonCount} buttons` });
        console.log(`[pnm-smarterdesign] ${route.path} ${label}: ${result.textCount} text, ${result.contrastCount} contrast-scored, ${result.buttonCount} buttons`);
        expect(result.textCount, `${route.path} measured ${result.textCount} text elements; a page that reads nothing cannot pass`).toBeGreaterThanOrEqual(FLOOR.text);
        expect(result.contrastCount, `${route.path} scored contrast on ${result.contrastCount} elements`).toBeGreaterThanOrEqual(FLOOR.contrast);
        expect(result.buttonCount, `${route.path} measured ${result.buttonCount} buttons`).toBeGreaterThanOrEqual(FLOOR.buttons);
        const tolerated: string[] = [];
        for (const rule of ['contrast', 'small'] as const) {
          result.problems[rule] = result.problems[rule].filter((line) => {
            const element = rule === 'contrast' ? line.replace(/^.*? over rgb\([^)]*\) /, '') : line.replace(/^\d+x\d+ /, '');
            const known = KNOWN_DEBT.some((debt) => debt.rule === rule && debt.route.test(route.path) && debt.element.test(element));
            if (known) tolerated.push(line);
            return !known;
          });
        }
        if (tolerated.length) test.info().annotations.push({ type: 'known debt', description: tolerated.join(' | ') });
        const count = Object.values(result.problems).reduce((n, list) => n + list.length, 0);
        expect(count, report(route.path, label, result)).toBe(0);
      });
    }
  }
}

test('saved venue schedules keep hours, notes and tournament actions inside phone rows', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  await page.route('**/api/poker/venue-schedules?*', route => route.fulfill({ json: {
    success: true, total_entries: 1,
    schedule: { friday: [{ id: 1, game_name: '1/2 PLO', start_time: '6:00 PM', end_time: '6:00 AM', notes: 'Runs If 6+ Interested' }] },
  } }));
  await page.route('**/api/poker/venues?id=' + FIXTURE_VENUE_ID, route => route.fulfill({ json: {
    success: true,
    data: { ...VENUES[0], daily_tournaments: [{ schedules: [{ ...TOURNAMENTS[0], structure_sheet_url: 'https://example.test/structure.pdf' }] }] },
  } }));
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID + '?tab=tournaments', { waitUntil: 'domcontentloaded' });
  const cash = page.locator('.game-schedule-entry').filter({ hasText: 'Runs If 6+ Interested' }).first();
  const matrix = page.locator('.schedule-table-matrix-wrap').first();
  await expect(cash).toBeVisible({ timeout: 30_000 });
  await expect(matrix.getByText('Structure PDF')).toBeVisible();
  await expect(matrix.getByRole('button', { name: 'Report', exact: true })).toBeVisible();
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => cash.evaluate(entry => {
      const main = entry.querySelector('.game-schedule-entry-main')!;
      const time = entry.querySelector('.game-schedule-time')!.getBoundingClientRect();
      const note = entry.querySelector('.game-schedule-notes')!.getBoundingClientRect();
      return main.scrollWidth <= main.clientWidth + 1 && (time.bottom <= note.top || time.right <= note.left);
    }), { message: 'Cash hours and conditions fit at ' + width }).toBe(true);
    await expect.poll(() => matrix.evaluate(wrapper => {
      const box = wrapper.getBoundingClientRect();
      return wrapper.scrollWidth <= wrapper.clientWidth + 1 &&
        Array.from(wrapper.querySelectorAll('button, a')).every(action => {
          const rect = action.getBoundingClientRect();
          return rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.height >= 44;
        });
    }), { message: 'All tournament actions fit without sideways scrolling at ' + width }).toBe(true);
  }
});

test('a room page loads its lower half when the player gets near it, and loses none of it', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  const lower = ['/api/poker/checkins/leaderboard', '/api/poker/activity', '/api/poker/venue-photos', '/api/poker/venue-notes'];
  const count = () => lower.filter((path) => asked.includes(path)).length;
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await expect(page.locator('[data-venue-live-games]')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  expect(count(), `asked before any scroll: ${lower.filter((path) => asked.includes(path)).join(', ')}`).toBe(0);
  const map = page.locator('.map-section [data-map-ready]');
  await expect(map, 'nor the map library').toHaveAttribute('data-map-ready', 'false');
  await map.scrollIntoViewIfNeeded();
  await expect(map, 'the map draws when it is reached').toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
  await scrollThrough(page);
  await expect.poll(count, { message: 'every lower section arrives' }).toBe(lower.length);
  // A link straight to the reviews does not wait to be scrolled to.
  asked.length = 0;
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID + '?action=review', { waitUntil: 'load' });
  await expect.poll(() => asked.includes('/api/poker/venue-notes'), { timeout: 30_000 }).toBe(true);
});

test('a guest on a room page sees one bar above the menu, and no report goes out without an account', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  const bar = page.getByTestId('venue-mobile-action-bar');
  await expect(bar.getByText('Report Issue')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expect(bar.getByTestId('venue-bar-join'), 'the offer takes its turn in the same bar').toBeVisible();
  await expect(page.locator('[data-sp-signup-dock]'), 'and the top one gives way').toBeHidden();
  await page.waitForTimeout(1000);
  const bars = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).filter((el) => {
    const box = el.getBoundingClientRect();
    return ['fixed', 'sticky'].includes(getComputedStyle(el).position) && !el.closest('[data-global-bottom-nav]') && !el.closest('nextjs-portal')
      && box.width > innerWidth * 0.8 && box.height > 30 && box.height < 200 && box.top > innerHeight / 2 && box.top < innerHeight;
  }).map((el) => el.getAttribute('data-testid') || el.className));
  expect(bars, 'one bar, not one on top of another').toEqual(['venue-mobile-action-bar']);
  // A guest is asked to sign in; nothing is sent.
  const sent: string[] = [];
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().includes('/api/poker/live-games')) sent.push(request.postData() || ''); });
  await page.getByTestId('report-tables').click();
  await page.waitForTimeout(500);
  expect(sent).toEqual([]);
});

test('a signed-in player reports the tables in two taps, and a closed room offers open ones', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  let sent: Record<string, unknown> | null = null;
  await page.route('**/api/poker/live-games**', (route) => {
    if (route.request().method() === 'POST') { sent = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { success: true, game: { id: 1 } } }); }
    return route.fulfill({ json: { success: true, games: sent ? [{ id: 1, stakes: '1/3', game_type: 'No Limit Holdem', table_count: 2, created_at: new Date().toISOString() }] : [] } });
  });
  await page.route('**/api/poker/venues?id=' + FIXTURE_VENUE_ID, (route) => route.fulfill({ json: { success: true, data: { ...VENUES[0], hours: 'Listed as temporarily closed (call before you go)' } } }));
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await page.getByTestId('report-tables').click({ timeout: 30_000 });
  await page.getByRole('button', { name: '1/3 No Limit Holdem', exact: true }).click();
  await page.getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => sent).toMatchObject({ stakes: '1/3', game_type: 'No Limit Holdem', table_count: 2 });
  await expect(page.locator('[data-player-reports]')).toContainText('2 Tables');
  await expect(page.getByTestId('closed-room')).toContainText('This Poker Room Is Closed Right Now');
  const offered = await page.getByTestId('closed-room').locator('a').allTextContents();
  expect(offered.join(' '), 'never the closed room itself').not.toContain(VENUES[0].name);
});

test('the lobby puts a player\u2019s saved room first, with its tables and next tournament', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((id) => {
    localStorage.setItem('sp-favorites', JSON.stringify({ ['venue-' + id]: Date.now() }));
  }, VENUES[2].id);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 36.11, longitude: -115.17 });
  await page.goto('/hub/poker-near-me/lobby', { waitUntil: 'load' });
  const mine = page.getByTestId('my-rooms');
  await expect(async () => {
    const find = page.locator('button.pnm-feature');
    if (await find.isVisible()) await find.click({ timeout: 2000 });
    await expect(mine).toBeVisible({ timeout: 4000 });
  }, 'a guest\u2019s saved room shows once they share where they are').toPass({ timeout: 40_000 });
  await expect(mine.locator('a.pnm-pick')).toHaveCount(1);
  await expect(mine).toContainText(VENUES[2].name);
});

test('with text enlarged to 150% on a phone no word is broken or cut off', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 262, height: 568 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/daily-tournaments', { waitUntil: 'load' });
  await expect(page.locator('.day-tab').first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  const found = await page.evaluate(() => {
    const title = document.querySelector('h1')!;
    const text = document.createTreeWalker(title, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const broken = [...text.data.matchAll(/\S+/g)].filter((word) => {
      const range = document.createRange();
      range.setStart(text, word.index!);
      range.setEnd(text, word.index! + word[0].length);
      return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1;
    }).map((word) => word[0]);
    const cut = [...document.querySelectorAll<HTMLElement>('.day-tab')].filter((tab) => tab.scrollWidth > tab.clientWidth + 1).map((tab) => tab.innerText);
    return { broken, cut, wide: document.documentElement.scrollWidth > innerWidth };
  });
  expect(found).toEqual({ broken: [], cut: [], wide: false });
});

test('an outside link opens its own page, never the viewer with a refusal in it', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.route('https://room.example/**', (route) => route.fulfill({ contentType: 'text/html', body: 'The Room' }));
  const proxied: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/api/proxy')) proxied.push(request.url()); });
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await expect(page.locator('[data-venue-live-games]')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('a'), { href: 'https://room.example/poker', textContent: 'Venue Website', id: 'outside-link' });
    link.style.cssText = 'position:fixed;top:300px;left:20px;z-index:2147483647;background:#fff';
    document.body.append(link);
  });
  const opened = context.waitForEvent('page');
  await page.locator('#outside-link').click();
  expect((await opened).url()).toBe('https://room.example/poker');
  expect(page.url()).toContain('/hub/venues/');
  expect(proxied).toEqual([]);
});

test('the events page on a phone has one filter box, and no button against the edge', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/events-calendar', { waitUntil: 'load' });
  const summary = page.locator('.ec-map-filter-disclosure > summary');
  await expect(summary).toBeVisible({ timeout: 30_000 });
  await summary.click();
  const found = await page.evaluate(() => {
    const box = document.querySelector('.ec-map-filter-disclosure')!;
    const painted = (el: Element) => { const s = getComputedStyle(el); return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) > 0; };
    return {
      boxes: [...box.children].filter(painted).map((el) => el.className || el.tagName),
      edge: [...document.querySelectorAll('.ec-map-view-controls ~ button')].filter((el) => el.getBoundingClientRect().left < 8).map((el) => el.textContent),
    };
  });
  expect(found).toEqual({ boxes: [], edge: [] });
});

test('the daily list shows a lone tournament once, and no day of the week alone', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const only = { ...TOURNAMENTS[0], start_time: '23:59' };
  await page.route('**/api/poker/daily-tournaments?*', (route) => route.fulfill({ json: { success: true, meta: { degraded: false }, day: only.day_of_week, tournaments: [only], data: [only] } }));
  await page.goto('/hub/poker-near-me/daily-tournaments', { waitUntil: 'load' });
  const days = page.locator('.day-selector .day-btn');
  await expect(days.first()).toBeVisible({ timeout: 30_000 });
  expect(await days.evaluateAll((all) => {
    const boxes = all.map((day) => day.getBoundingClientRect());
    return {
      firstRow: boxes.filter((box) => Math.round(box.top) === Math.round(boxes[0].top)).length,
      full: Math.abs(boxes[3].right - boxes[6].right) < 2,
      small: boxes.filter((box) => box.width < 44 || box.height < 44).length,
    };
  })).toEqual({ firstRow: 4, full: true, small: 0 });
  await page.goto('/hub/daily-tournaments', { waitUntil: 'load' });
  await expect(page.locator('.tournament-card').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.tournament-card')).toHaveCount(1);
  await expect(page.getByTestId('pnm-next-starting-banner')).toHaveCount(0);
});

test('reporting a live game is a named button in the page, not an icon over other buttons', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  await page.goto('/hub/poker-near-me/live-games', { waitUntil: 'load' });
  const report = page.getByRole('button', { name: 'Report A Live Game', exact: true });
  await expect(report).toHaveCount(1, { timeout: 30_000 });
  expect(await report.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
  await report.click();
  await expect(page.locator('.rgm-scrim')).toBeVisible();
});

test('long posted hours wrap inside the room card', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => {
    const card = Object.assign(document.createElement('div'), { className: 'pnm-console-card' });
    card.style.width = '320px';
    card.innerHTML = '<div class="pnm-console-card__status-line"><span class="vc3-hours-compact">First Tournaments Fri/Sat 2pm, Sun Noon (Confirm Host And Date) And Most Evenings</span></div>';
    document.querySelector('main')!.append(card);
    const hours = card.querySelector('.vc3-hours-compact')!.getBoundingClientRect();
    return { inside: hours.right <= card.getBoundingClientRect().right, lines: hours.height > 20 };
  })).toEqual({ inside: true, lines: true });
});

test('a tournament on a later day sits under Coming Up, never under tonight', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: VENUES[2].latitude, longitude: VENUES[2].longitude });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const zone = 'America/Los_Angeles';
  const on = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(Date.now() + days * 86_400_000);
  const here = { ...TOURNAMENTS[2], venue_id: VENUES[2].id, latitude: VENUES[2].latitude, longitude: VENUES[2].longitude, timezone: zone, venue_timezone: zone, start_time: '11:59 PM' };
  const list = [
    { ...here, id: 9101, tournament_name: 'Fixture Tonight', event_date: on(0) },
    { ...here, id: 9102, tournament_name: 'Fixture Another Day', event_date: on(2) },
  ];
  await page.route('**/api/poker/daily-tournaments?*', (route) => route.fulfill({ json: { success: true, meta: { degraded: false }, tournaments: list, data: list } }));
  await page.goto('/hub/poker-near-me/lobby', { waitUntil: 'load' });
  const later = page.locator('a.pnm-pick', { hasText: 'Fixture Another Day' });
  await expect(async () => {
    const find = page.locator('button.pnm-feature');
    if (await find.isVisible()) await find.click({ timeout: 2000 });
    await expect(later).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  const order = await page.locator('.pnm-nearby').evaluate((el) => [...el.querySelectorAll('h2, a.pnm-pick strong')].map((item) => item.textContent!.trim()));
  const from = order.findIndex((text) => /^Playing (Tonight|Today)/.test(text));
  expect(order.slice(from + 1, from + 4)).toEqual([expect.stringContaining('Fixture Tonight'), 'Coming Up', expect.stringContaining('Fixture Another Day')]);
});

test('a room page shows its games before its map, and other rooms last', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/venues/' + VENUES[1].id, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  const order = ['[data-venue-live-games]', '.map-section', '.pnm-recent-rail'];
  for (const part of order) await expect(page.locator(part).first()).toBeAttached({ timeout: 30_000 });
  const tops = await page.evaluate((parts) => parts.map((part) => document.querySelector(part)!.getBoundingClientRect().top), order);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

test('a room\u2019s card stays open when new table counts redraw the map', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((room) => {
    localStorage.setItem('pnm_location_mode', 'manual');
    localStorage.setItem('pnm_location_enabled', '1');
    localStorage.setItem('pnm_last_location', JSON.stringify(room));
  }, { lat: VENUES[2].latitude, lng: VENUES[2].longitude, source: 'manual' });
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  const map = page.locator('.pnm-leaflet-map').first();
  await map.scrollIntoViewIfNeeded();
  await expect(map).toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
  const pin = map.locator('.leaflet-marker-icon[title^="Fixture"]').first();
  await expect(pin).toBeVisible({ timeout: 30_000 });
  const name = (await pin.getAttribute('title'))!;
  await pin.click();
  const card = page.locator('.venue-popup');
  await expect(card).toContainText(name);
  await page.waitForTimeout(1200);
  await pin.evaluate((el) => { (window as any).__oldPin = el; });
  await page.route('**/api/poker/live-tables*', (route) => route.fulfill({ json: { success: true, metadata: { stale_threshold_hours: 3, data_mode: 'estimated' }, venues: VENUES.map((room) => ({
    venue_id: room.id, name: room.name, data_mode: 'estimated', live_count_known: true, is_simulated: true, tables_running: 7, tables_running_total: 7, tables_running_simulated: 7,
    last_updated: new Date().toISOString(), last_activity_updated: new Date().toISOString(), games: [{ game: '1/3 No Limit Holdem', tables_running: 7, is_simulated: true }],
  })) } }));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => page.evaluate(() => (window as any).__oldPin.isConnected), { message: 'the pins were redrawn', timeout: 15_000 }).toBe(false);
  await page.waitForTimeout(600); // the old card fades out
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(name);
});

test('the map says You Are Here, over the rooms, and a tap still reaches the room underneath', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((here) => {
    localStorage.setItem('pnm_location_mode', 'manual');
    localStorage.setItem('pnm_location_enabled', '1');
    localStorage.setItem('pnm_last_location', JSON.stringify(here));
  }, { lat: VENUES[1].latitude, lng: VENUES[1].longitude, source: 'manual' });
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  const map = page.locator('.pnm-leaflet-map').first();
  await map.scrollIntoViewIfNeeded();
  const label = map.locator('.pnm-you-are-here');
  await expect(label).toHaveText('You Are Here', { timeout: 30_000 });
  await expect(label).toHaveCount(1);
  const pin = map.locator(`.leaflet-marker-icon[title="${VENUES[1].name}"]`);
  await expect(pin).toBeVisible({ timeout: 30_000 });
  const drawn = await map.evaluate((el) => {
    const z = (node: Element) => Number(getComputedStyle(node).zIndex);
    const mine = el.querySelector('.user-location-pin')!;
    const frame = el.getBoundingClientRect();
    const words = el.querySelector('.pnm-you-are-here')!.getBoundingClientRect();
    return {
      onTop: [...el.querySelectorAll('.leaflet-marker-icon')].every((other) => other === mine || z(other) < z(mine)),
      whole: words.left >= frame.left && words.right <= frame.right && words.top >= frame.top,
    };
  });
  expect(drawn).toEqual({ onTop: true, whole: true });
  const box = (await pin.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 8);
  await expect(page.locator('.venue-popup')).toContainText(VENUES[1].name);
});

// What a player does on a phone, start to finish. Every step here has broken for a real
// player before; each had its own test and nothing walked from one to the next.
test('the phone walk-through: open the map, tap a room, wait, leave, come back, get directions, say how busy it is', async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((here) => {
    localStorage.setItem('pnm_location_mode', 'manual');
    localStorage.setItem('pnm_location_enabled', '1');
    localStorage.setItem('pnm_last_location', JSON.stringify(here));
    (window as any).__opened = [];
    window.open = ((url: string) => { (window as any).__opened.push(String(url)); return null; }) as any;
  }, { lat: VENUES[2].latitude, lng: VENUES[2].longitude, source: 'manual' });
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  const map = page.locator('.pnm-leaflet-map').first();
  await map.scrollIntoViewIfNeeded();
  await expect(map).toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
  await expect(map.locator('.pnm-you-are-here')).toHaveText('You Are Here');
  // A room by name: which pin comes first differs by browser, and one of them is a series.
  const pin = map.locator('.leaflet-marker-icon[title="Fixture Desert Card Club"]');
  const name = (await pin.getAttribute('title'))!;
  await pin.click();
  const card = page.locator('.venue-popup');
  await expect(card).toContainText(name);

  // The phone is put away for a minute and picked up again: the card is still there.
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
  await page.waitForTimeout(3000);
  await expect(card).toContainText(name);

  // The room opens over the map, and closing it puts the player back where they were.
  const details = card.locator('.fsp-trigger');
  const room = (await details.getAttribute('data-url'))!.match(/venues\/(\d+)/)![1];
  await details.click();
  const sheet = page.getByRole('dialog', { name });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(sheet.frameLocator('iframe').locator('h1').first()).toContainText(name, { timeout: 60_000 });
  await sheet.getByRole('button', { name: /close/i }).first().click();
  await expect(sheet).toHaveCount(0);
  await expect(map).toHaveAttribute('data-map-ready', 'true');

  // Gone to the room's own page, and back, and there again.
  await page.goto(`/hub/venues/${room}`, { waitUntil: 'load' });
  await expect(page.locator('h1').first()).toContainText(name, { timeout: 30_000 });
  await page.goBack();
  await expect(page.locator('.pnm-leaflet-map').first()).toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
  await page.goForward();
  await expect(page.locator('h1').first()).toContainText(name, { timeout: 30_000 });

  const directions = page.getByRole('button', { name: /directions/i }).or(page.getByRole('link', { name: /directions/i })).first();
  await expect(directions).toBeVisible({ timeout: 30_000 });
  await page.route(/maps\.(apple|google)\.com|google\.com\/maps/, (route) => route.fulfill({ status: 204, body: '' }));
  await directions.click({ noWaitAfter: true });
  const heading = () => page.evaluate(() => localStorage.getItem('pnm_heading_to'));
  await expect.poll(heading, { timeout: 10_000 }).toContain(room);

  // Half an hour later, at the table, the lobby asks one question about that room.
  await page.evaluate(() => {
    const going = JSON.parse(localStorage.getItem('pnm_heading_to')!);
    for (const key of Object.keys(going)) if (typeof going[key] === 'number' && going[key] > 1e12) going[key] -= 30 * 60 * 1000;
    localStorage.setItem('pnm_heading_to', JSON.stringify(going));
  });
  await page.goto('/hub/poker-near-me/lobby', { waitUntil: 'load' });
  const ask = page.locator('[data-testid="arrival-ask"]');
  await expect(ask).toContainText(name, { timeout: 30_000 });
  for (const tap of await ask.locator('a, button').all()) expect((await tap.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await ask.getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/hub/venues/${room}\\?ask=tables`), { timeout: 30_000 });
});

test('a phone may show where it is when asked, and only on this map', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: Number(VENUES[1].latitude), longitude: Number(VENUES[1].longitude) });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const sent: string[] = [];
  page.on('request', (request) => { sent.push(request.url() + (request.postData() || '')); });
  await page.goto('/hub/poker-near-me/map', { waitUntil: 'load' });
  const button = page.getByRole('button', { name: 'Show Where I Am' });
  if (!(await button.isVisible().catch(() => false))) await page.getByRole('button', { name: /full screen|expand/i }).first().click();
  await expect(button).toBeVisible({ timeout: 30_000 });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  sent.length = 0;
  await button.click();
  await expect(page.locator('.pnm-you-are-here').first()).toHaveText('You Are Here', { timeout: 30_000 });
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
  const here = String(VENUES[1].latitude);
  expect(sent.filter((line) => line.includes(here) && !/tile/.test(line))).toEqual([]);
});

// Seen once on an iPhone on a day of many releases: Details closed the full screen map and no
// room opened. The sheet was its own download. Nothing may need downloading at that tap.
test('from the full screen map Details opens the room even when no more code can be downloaded', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((here) => {
    localStorage.setItem('pnm_location_mode', 'manual');
    localStorage.setItem('pnm_location_enabled', '1');
    localStorage.setItem('pnm_last_location', JSON.stringify(here));
  }, { lat: VENUES[2].latitude, lng: VENUES[2].longitude, source: 'manual' });
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  const map = page.locator('.pnm-leaflet-map').first();
  await map.scrollIntoViewIfNeeded();
  await expect(map).toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
  await page.getByRole('button', { name: /full screen/i }).first().click();
  const pin = map.locator('.leaflet-marker-icon[title="Fixture Desert Card Club"]');
  await expect(pin).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { (window as any).__samePage = true; });
  const refused: string[] = [];
  await page.route(/\/_next\/static\/.*\.js/, (route) => {
    if (route.request().frame() !== page.mainFrame()) return route.fallback();
    refused.push(route.request().url());
    return route.abort();
  });
  await pin.click();
  await page.locator('.venue-popup .fsp-trigger').click();
  await expect(page.getByRole('dialog', { name: 'Fixture Desert Card Club' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(2000); // a failed download reloads the page after 1.2 seconds
  expect(await page.evaluate(() => (window as any).__samePage), `page reloaded after ${refused.join(', ')}`).toBe(true);
  await expect(page.getByRole('dialog', { name: 'Fixture Desert Card Club' })).toBeVisible();
});

// Live on 2027-01-01 "Show Where I Am" was a strip one letter wide and the map key could not
// be tapped: the test before this measured the button's height and nothing else.
test('every control on the full screen map is its full size, on top, and can be tapped', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: Number(VENUES[1].latitude) + 0.3, longitude: Number(VENUES[1].longitude) + 0.3 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.addInitScript((here) => {
    localStorage.setItem('pnm_location_mode', 'manual');
    localStorage.setItem('pnm_location_enabled', '1');
    localStorage.setItem('pnm_last_location', JSON.stringify(here));
  }, { lat: VENUES[2].latitude, lng: VENUES[2].longitude, source: 'manual' });
  for (const width of [360, 393, 430]) {
    await page.setViewportSize({ width, height: 852 });
    await page.goto('/hub/poker-near-me/map', { waitUntil: 'load' });
    await expect(page.locator('.pnm-leaflet-map').first()).toHaveAttribute('data-map-ready', 'true', { timeout: 30_000 });
    await page.locator('[data-map-fullscreen-control]').first().click();
    const where = page.getByRole('button', { name: 'Show Where I Am' });
    // The map settles for a moment after it opens; a control still covered after that is a fault.
    const reachable = (label: string) => expect(async () => {
      const found = await page.locator('.pnm-map-overlay-stack').first().evaluate((stack) => [...stack.querySelectorAll('button, [role="button"]')].map((el) => {
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return { name: (el.getAttribute('aria-label') || el.textContent || '').trim(), wide: box.width >= 60, short: box.height <= 64 && box.height >= 44, inside: box.left >= 0 && box.right <= innerWidth, hit: Boolean(hit && (el === hit || el.contains(hit))) };
      }));
      expect(found.length, label).toBeGreaterThanOrEqual(2);
      for (const one of found) expect(one, `${label} at ${width}`).toEqual({ name: one.name, wide: true, short: true, inside: true, hit: true });
    }).toPass({ timeout: 10_000 });
    await expect(where).toBeVisible({ timeout: 30_000 });
    await reachable('opened');
    await where.click();
    await expect(page.getByRole('button', { name: 'Recenter On Search Area' })).toBeVisible({ timeout: 15_000 });
    await reachable('with Recenter beside them');
    await page.getByRole('button', { name: 'Map Key' }).click();
    for (const item of ['You Are Here', 'A Poker Room', 'A Room You Saved', 'Rooms Close Together']) await expect(page.locator('.venue-map-legend')).toContainText(item);
    expect(await page.locator('.venue-map-legend').evaluate((key) => key.scrollWidth - key.clientWidth), 'no label in the key is cut off').toBeLessThanOrEqual(1);
  }
});

// Both are only for the people who run a claimed room, so nobody on this team sees them by
// opening the page: three of 520 rooms were claimed when this was written (2027-01-02).
test('the people who run a room see its week and confirm its details in one tap', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  let confirmed: Record<string, unknown> | null = null;
  await page.route('**/api/poker/venue-contributions**', (route) => {
    const request = route.request();
    if (request.method() === 'POST') { confirmed = request.postDataJSON(); return route.fulfill({ json: { success: true } }); }
    if (request.url().includes('report=week')) return route.fulfill({ json: { success: true, week: { from: '2027-01-04', to: '2027-01-10', views: [1240, 980], saves: [12, 7], checkins: [3, 0], reports: [2, 1], reviews: [1, 0] } } });
    return route.fulfill({ json: { success: true, access: { venue_id: Number(FIXTURE_VENUE_ID), is_claimed: true, permissions: { can_edit_games: true, can_view_analytics: true }, claim: null } } });
  });
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  for (let down = 0; down < 30 && !(await page.getByTestId('confirm-room').count()); down += 1) { await page.evaluate(() => window.scrollBy(0, 600)); await page.waitForTimeout(250); }
  const week = page.getByTestId('room-week');
  await expect(week).toContainText('Your Room This Week');
  await expect(week).toContainText('1,240');
  await expect(week).toContainText('980 The Week Before');
  const ask = page.getByTestId('confirm-room');
  await expect(ask).toContainText('Are These Details Still Right?');
  const yes = ask.getByRole('button', { name: 'Yes, All Right' });
  expect((await yes.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await yes.click();
  await expect(ask).toContainText('Your Room Was Checked Today');
  expect(confirmed).toEqual({ kind: 'confirm', venue_id: Number(FIXTURE_VENUE_ID) });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('the day after a trip the lobby asks how it went, once, and opens the session form for that room', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  await page.addInitScript(() => { if (!sessionStorage.getItem('went')) { sessionStorage.setItem('went', '1'); localStorage.setItem('pnm_heading_to', JSON.stringify({ id: '1823', name: 'Test Room & Casino', at: Date.now() - 20 * 3600000 })); } });
  await page.goto('/hub/poker-near-me/lobby', { waitUntil: 'load' });
  const ask = page.getByTestId('session-ask');
  await expect(ask).toContainText('How Did It Go At Test Room & Casino?', { timeout: 30_000 });
  await expect(ask.getByRole('link', { name: 'Log My Session' })).toHaveAttribute('href', '/hub/bankroll-manager?view=log-session&category=cash&venue_id=1823&venue_name=Test%20Room%20%26%20Casino');
  await ask.getByRole('button', { name: 'I Did Not Play' }).click();
  await expect(ask).toBeHidden();
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await expect(ask, 'answered once is answered').toHaveCount(0);
});

test('a room page asks once whether the player found what they needed, and a room has one alert button', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, true);
  await page.route('**/api/poker/venues?id=' + FIXTURE_VENUE_ID, (route) => route.fulfill({ json: { success: true, data: { ...VENUES[0], hours: '24/7', last_verified_at: '2027-01-01T18:00:00Z' } } }));
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  for (let down = 0; down < 30 && !(await page.getByTestId('found-it').count()); down += 1) { await page.evaluate(() => window.scrollBy(0, 600)); await page.waitForTimeout(250); }
  const ask = page.getByTestId('found-it');
  await ask.getByRole('button', { name: 'No', exact: true }).click();
  await expect(ask).toContainText('What Was Missing?');
  await ask.getByRole('button', { name: 'The Stakes' }).click();
  await expect(ask).toContainText('Thanks. That Helps Us Fix It.');
  await expect(page.getByRole('button', { name: /^(Follow|Tell Me When A Game Is On|Game Alerts On)/ })).toHaveCount(1);
  await expect(page.getByTestId('facts-checked')).toContainText('Hours, Phone And Stakes');
});

test('a first visit with no area chosen sees rooms on the map, never an empty one', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.addInitScript(() => { for (const key of ['pnm_manual_area_v1']) localStorage.removeItem(key); });
  await page.goto('/hub/poker-near-me/map', { waitUntil: 'load' });
  await expect.poll(() => page.locator('.pnm-map-surface :is(.pnm-painted-marker, .pnm-painted-cluster)').count(), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(page.locator('.pnm-map-surface').first()).toContainText('Every Poker Room');
  expect(Number(await page.locator('[data-map-total-count]').first().getAttribute('data-map-total-count'))).toBeGreaterThan(0);
});

// The empty map of 2027-01-02 was one of nine: every screen that lists an area's rooms, games or
// events is empty until an area is chosen, and each has to say that instead of "none found".
test('with no area chosen no screen says nothing was found', async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const nothing = /No (Games Match|Matching|Tours Found|Series Found|Venues Found|Activity Nearby|Upcoming (Series|Tours|Events))|Check Back Soon|\b0 (Venues On Map|Events|Series|Tours|Poker Venues|Matching Listings)\b/i;
  const screens = ['venues', 'live-games', 'daily', 'tours', 'series', 'events-calendar', 'lobby?pod=livegames', 'lobby?pod=mapview', 'lobby?pod=tours', 'lobby?pod=series', 'lobby?pod=calendar'];
  for (const screen of screens) {
    await page.goto('/hub/poker-near-me/' + screen, { waitUntil: 'load' });
    const answered = page.locator('[data-testid="pnm-choose-area"]:visible, .pnm-painted-marker:visible, .pnm-painted-cluster:visible');
    await expect.poll(() => answered.count(), { timeout: 30_000, message: screen + ' neither asks for an area nor shows the country' }).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    const main = await page.locator('body').innerText();
    expect(nothing.exec(main)?.[0] ?? null, screen).toBeNull();
    await expect(page.locator('#pnm-scroll-top:visible'), screen + ' covers its own words').toHaveCount(0);
  }
});

test('losing the signal keeps the rooms already on the page', async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
  await context.setGeolocation({ latitude: VENUES[0].latitude, longitude: VENUES[0].longitude });
  await page.goto('/hub/poker-near-me/venues', { waitUntil: 'load' });
  const room = page.getByText(VENUES[0].name).first();
  await expect(async () => {
    const find = page.getByRole('button', { name: /^Use My Location/ }).first();
    if (await find.isVisible()) await find.click({ timeout: 2000 });
    await expect(room).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  const listed = async () => Number((await page.locator('body').innerText()).match(/(\d+) Area Venues?/)?.[1] || 0);
  const before = await listed();
  expect(before).toBeGreaterThan(1);
  let refused = 0;
  await page.route('**/api/poker/venues?**', (route) => { refused += 1; return route.fulfill({ status: 503, json: { success: false } }); });
  // The same filter a player changes on the road: it asks again, and the answer does not come.
  await page.evaluate(() => {
    const radius = [...document.querySelectorAll('select')].find((box) => [...box.options].some((option) => option.value === '100'));
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(radius, '100');
    radius!.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect.poll(() => refused, { timeout: 15_000 }).toBeGreaterThan(0);
  // The page tries again for several seconds before it gives up; the list used to go then.
  await page.waitForTimeout(12_000);
  expect(await listed(), 'a wider radius never lists fewer rooms').toBeGreaterThanOrEqual(before);
  await expect(room).toBeVisible();
  await expect(page.locator('body')).not.toContainText('No Venues Found');
});

test('a guest who checks in is asked to sign in, and is never told it worked', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  const sent: string[] = [];
  page.on('request', (request) => { if (request.method() === 'POST' && /checkin/.test(request.url())) sent.push(request.url()); });
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const open = page.getByRole('button', { name: /^Check In/i }).first();
  for (let down = 0; down < 30 && !(await open.count()); down += 1) { await page.evaluate(() => window.scrollBy(0, 600)); await page.waitForTimeout(200); }
  if (await open.count()) {
    await open.click();
    await page.getByRole('button', { name: /^(Check In|Submit|Confirm)/i }).last().click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(800);
  }
  expect(sent).toEqual([]);
  await expect(page.locator('body')).not.toContainText('Checked In!');
});

// Owner order 2027-01-02: answer first. These hold the answer on the first screen of a phone.
test('a room page answers on its first screen: tables, stakes, hours, next tournament, and what to do', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/venues/' + FIXTURE_VENUE_ID, { waitUntil: 'load' });
  const answer = page.getByTestId('room-answer');
  await expect(answer.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveCount(1);
  for (const label of ['Tables Now', 'Stakes', 'Hours', 'Next Tournament']) {
    const tile = answer.locator('dt', { hasText: label });
    await expect(tile).toBeVisible({ timeout: 30_000 });
    const bottom = await tile.evaluate((el) => el.parentElement!.getBoundingClientRect().bottom);
    expect(bottom, `${label} is on the first screen`).toBeLessThan(700);
  }
  await expect(answer.getByRole('button', { name: 'Save Room' })).toBeInViewport();
  // Nothing floats over it asking for an account or an email.
  await expect(page.getByTestId('guest-conversion-bar')).toHaveCount(0);
  await expect(page.locator('[data-smarter-conversion-cta]')).toHaveCount(1);
});

test('the lobby says where to play, from the game the player saved, and remembers it for Daily Tournaments', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: VENUES[2].latitude, longitude: VENUES[2].longitude });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.goto('/hub/poker-near-me/lobby', { waitUntil: 'load' });
  const pick = page.getByTestId('tonight-pick');
  await expect(async () => {
    const find = page.locator('button.pnm-feature');
    if (await find.isVisible()) await find.click({ timeout: 2000 });
    await expect(pick).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  await expect(pick.locator('h2')).toBeInViewport();
  await expect(pick.getByTestId('tonight-first').or(pick.getByTestId('tonight-online'))).toBeVisible({ timeout: 30_000 });
  await pick.getByRole('button', { name: /Change/ }).click();
  const mine = page.locator('#nearby-game-filters');
  await mine.getByLabel('I Play').selectOption('TOURNAMENT');
  await mine.getByLabel('Tournament Buy-In').selectOption('250');
  await expect(pick).toContainText('Tournaments · Up To $250');
  await page.goto('/hub/daily-tournaments', { waitUntil: 'load' });
  await expect(page.locator('#dt-buyin-filter')).toHaveValue('Up To $250', { timeout: 30_000 });
});

test('the Live Games map shows rooms before an area is chosen', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await installPnmOffline(context, page, new URL(baseURL!).origin, false);
  await page.addInitScript(() => localStorage.removeItem('pnm_manual_area_v1'));
  await page.goto('/hub/poker-near-me/live-games', { waitUntil: 'load' });
  const toggle = page.locator('.pnm-live-map-toggle');
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await expect.poll(() => page.locator('#pnm-live-games-map :is(.pnm-painted-marker, .pnm-painted-cluster)').count(), { timeout: 30_000 }).toBeGreaterThan(0);
});

// The first redesign put the answer first and made the page jump: the sign-up box was drawn at the top
// and pushed down 350px, and a room's tournaments were pushed off the screen by its games. Every test
// passed, because each looked only once the page had settled. This one measures the way there.
for (const [name, path, area, ready] of [
  ['a first visit to the lobby', '/hub/poker-near-me/lobby', false, '.pnm-feature'],
  ['a player coming back to the lobby', '/hub/poker-near-me/lobby', true, '[data-testid="tonight-first"], [data-testid="tonight-online"]'],
  ['a room page', `/hub/venues/${FIXTURE_VENUE_ID}`, false, '[data-testid="room-answer"]'],
  ['Daily Tournaments', '/hub/daily-tournaments', true, '#dt-buyin-filter'],
] as const) {
  test(`nothing jumps while it loads: ${name}`, async ({ browser, baseURL }) => {
    // A real phone: the lobby keeps a chosen area only on one.
    const context = await browser.newContext({ baseURL, viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, bypassCSP: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' });
    const page = await context.newPage();
    await installPnmOffline(context, page, new URL(baseURL!).origin, false);
    await page.addInitScript((saved) => {
      if (saved) localStorage.setItem('pnm_manual_area_v1', saved); else localStorage.removeItem('pnm_manual_area_v1');
      const moved: unknown[] = [];
      Object.assign(window, { pnmMoved: moved });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { value: number; startTime: number; hadRecentInput: boolean; sources: { node?: Element; previousRect: DOMRect; currentRect: DOMRect }[] }[]) {
          if (!entry.hadRecentInput) moved.push({ value: entry.value, at: Math.round(entry.startTime), what: entry.sources.map(({ node, previousRect: a, currentRect: b }) => `${node?.id || String(node?.className || node?.nodeName || 'gone').slice(0, 50)} ${Math.round(a.top)}+${Math.round(a.height)} to ${Math.round(b.top)}+${Math.round(b.height)}`) });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    }, area ? JSON.stringify({ lat: VENUES[2].latitude, lng: VENUES[2].longitude, label: '89109', state: 'NV', source: 'zip', radius: 50, account: null, time: Date.now() }) : '');
    // Rooms and tournaments arrive apart and late, as they do on a phone.
    await page.route(/\/api\/poker\//, async (route) => { await new Promise((done) => { setTimeout(done, /tournament/.test(route.request().url()) ? 1600 : 900); }); await route.fallback(); });
    if (path.startsWith('/hub/venues/')) {
      // The server may know this room under its real name. Then the page keeps that name throughout.
      const known = (await (await context.request.get(path)).text()).includes('data-testid="room-answer"');
      const at = new Date().toISOString();
      if (known) await page.route(/\/api\/poker\/venues\?/, (route) => route.abort());
      await page.route(/\/api\/poker\/live-tables/, async (route) => {
        await new Promise((done) => { setTimeout(done, 900); });
        await route.fulfill({ json: { truncated: false, metadata: {}, venues: [{ venue_id: FIXTURE_VENUE_ID, bravo_slug: 'pa-fixture', last_updated: at, data_mode: 'estimated', live_count_known: true, is_simulated: true, tables_running_total: 5, tables_running_simulated: 5,
          usual_tables_by_hour: Array(24).fill(3),
          games: ['1/3 No Limit Holdem', '2/5 No Limit Holdem'].map((game) => ({ game, tables_running: 2, is_simulated: true, observation_kind: 'estimated', live_count_known: true, source: 'pokeratlas', scraped_at: at })) }] } });
      });
    }
    const opened = await page.goto(path, { waitUntil: 'load' });
    await page.waitForTimeout(7000);
    // An error page is very still.
    expect(opened?.ok(), `${path} answered ${opened?.status()}`).toBe(true);
    await expect(page.locator(ready)).toBeVisible();
    const moved = await page.evaluate(() => (window as unknown as { pnmMoved: { value: number; what: string[] }[] }).pnmMoved);
    const total = moved.reduce((sum, one) => sum + one.value, 0);
    expect(total, JSON.stringify(moved)).toBeLessThan(0.1);
    if (path.startsWith('/hub/venues/')) await expect(page.locator('[data-venue-live-games]')).toBeVisible();
    await context.close();
  });
}
