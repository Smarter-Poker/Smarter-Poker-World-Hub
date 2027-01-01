import { expect, test, type BrowserContext, type Page, type APIRequestContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import footerRegistry from '../src/config/world-footer-navigation.json';
import { signatureMerch } from '../src/data/signatureMerch.mjs';
import { VIDEO_LIBRARY_PLAYERS } from '../src/lib/videoLibraryPlayers.mjs';
import { tournamentIntentInventory } from '../src/lib/poker-near-me/intentPages.mjs';
import { weekendWindowDates } from '../src/lib/poker-near-me/intentPagesServer.mjs';
import { cityTitleToSlug } from '../src/lib/home-games/locationUtils';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';
import { localHttpsTest } from './fixtures/loopbackHttps';

// This file plants a fabricated session. Keep it off live Supabase Realtime
// and mark its Academy route visits synthetic so they never pollute production analytics.
test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
  await context.setExtraHTTPHeaders({ 'x-academy-synthetic-test': '1' });
});

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 800 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1600, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

const WORLD_ROUTES = [
  {
    id: 'personal-assistant',
    route: '/hub/personal-assistant',
    childRoute: '/hub/personal-assistant/leaks',
  },
  { id: 'training', route: '/hub/training', childRoute: '/hub/training/progress' },
  { id: 'news', route: '/hub/news', childRoute: '/hub/news/sources' },
  { id: 'trivia', route: '/hub/trivia', childRoute: '/hub/trivia/stats' },
  { id: 'social-media', route: '/hub/social-media', childRoute: '/hub/reels' },
  { id: 'my-clubs', route: '/hub/my-venues', childRoute: '/hub/my-venues?view=saved' },
  {
    id: 'video-library',
    route: '/hub/video-library',
    childRoute: '/hub/video-library?filter=history',
  },
  { id: 'odds-calculator', route: '/hub/poker-tools', childRoute: '/hub/poker-tools#results' },
  {
    id: 'bankroll-manager',
    route: '/hub/bankroll-manager',
    childRoute: '/hub/bankroll-manager/export',
  },
  { id: 'toke-tracker', route: '/hub/toke-tracker', childRoute: '/hub/toke-tracker/analytics' },
  { id: 'preflop-charts', route: '/hub/preflop-charts', childRoute: '/hub/preflop-charts/stats' },
  {
    id: 'poker-near-me',
    route: '/hub/poker-near-me/lobby',
    childRoute: '/hub/poker-near-me/events',
  },
  // The Marketplace storefronts own their own footer, so this world's global
  // footer contract lives on its sub-routes. Both of these render server side
  // and client side without a session, so the matrix never races an auth
  // redirect.
  {
    id: 'marketplace',
    route: '/hub/vip-membership/compare',
    childRoute: '/hub/merch-store/fulfillment',
  },
];

// Physical routes that deliberately carry no global World Hub footer. The five
// Marketplace stores render their own in-flow commerce footer (see
// MARKETPLACE_PAGE_OWNED_FOOTER_ROUTES in pages/_app.js), and /hub/marketplace is a
// server-side redirect stub that renders nothing at all. This set must stay
// identical to pageOwnedFooterRoutes in
// scripts/generate-world-footer-route-matrix.mjs, which is what produces the
// documented total this file asserts against;
// __tests__/the-footer-gate-tests-a-world-that-exists.law.test.mjs pins them
// together, in the file `prebuild` runs.
const PAGE_OWNED_FOOTER_ROUTES = new Set([
  '/hub/diamond-store',
  '/hub/marketplace',
  '/hub/vip-membership',
  '/hub/vip-membership/[plan]',
  '/hub/vip-membership/gift/[plan]',
  '/hub/merch-store',
  '/hub/smarter-rewards',
  '/hub/club-shop',
]);

const walkPages = (directory: string): string[] =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? walkPages(absolute) : [absolute];
  });

const dynamicSamples: Record<string, string> = {
  categoryId: 'preflop',
  city: 'oak-lawn',
  clinicId: 'sample',
  code: 'wsop',
  gameId: 'preflop-race',
  id: 'sample',
  itemId: 'sample',
  mode: 'cash',
  orderId: 'sample',
  page: '2',
  pageId: 'sample',
  pnmTab: 'venues',
  productId: signatureMerch[0].key,
  rewardId: 'daily_login',
  slug: 'sample',
  state: 'il',
  intent: 'under-100',
  tableId: 'sample',
  username: 'sample',
};

const reachableRouteOverrides: Record<string, string> = {
  // The course lab uses the Training footer. Its focused lesson reader has its own pager.
  '/hub/training/academy/[phaseId]/[courseId]': '/hub/training/academy/phase-1/course-1-1?tab=lab',
  // The quiz page resolves only authored topic slugs; the generic "sample"
  // placeholder correctly renders its not-found state without a world footer.
  '/hub/trivia/quiz/[topic]': '/hub/trivia/quiz/icm-bubble-basics',
  // Course 2 resolves only its authored unit and assessment ids; "sample" 404s.
  '/hub/training/academy/course-2/[unitId]': '/hub/training/academy/course-2/unit-a',
  '/hub/training/academy/course-2/exam/[examId]': '/hub/training/academy/course-2/exam/c2-unit-a',
  // Public drill briefing landers resolve only canonical TRAINING_LIBRARY game IDs; "preflop-race" 404s.
  '/hub/training/drills/[gameId]': '/hub/training/drills/bluff-catcher',
  '/hub/home-games/[slug]': '/hub/home-games/the-midway-club',
  '/hub/poker-near-me/in/[state]/[city]': '/hub/poker-near-me/in/il/des-plaines',
  // "sample" is not a game, so the page 404s and the footer contract never
  // sees the artwork. Illinois PLO is a live page with the Poker Near Me footer.
  '/hub/poker-near-me/in/[state]/games/[game]': '/hub/poker-near-me/in/il/games/plo',
  // "sample" is not a tournament intent, so the page 404s before the footer
  // is painted. Prefer a qualifying state from the live sample below.
  '/hub/poker-near-me/in/[state]/tournaments/[intent]': '/hub/poker-near-me/in/il/tournaments/under-100',
  // oak-lawn has no weekend tournament page, so the generic city sample 404s.
  // Las Vegas does, and it renders the Poker Near Me footer.
  '/hub/poker-near-me/in/[state]/[city]/[when]': '/hub/poker-near-me/in/nv/las-vegas/this-weekend',
  // A tournament that is not listed still answers with this page, its footer and a 404.
  '/hub/poker-near-me/tournament/[id]': '/hub/poker-near-me/tournament/00000000-0000-4000-8000-000000000000',
  '/hub/venues/[id]': '/hub/venues/1868',
  // Unknown series IDs return 404 before the world footer is painted.
  '/hub/series/[id]': '/hub/series/468',
  '/hub/news/archive/[page]': '/hub/news/archive/2',
  '/hub/video-library/archive/[page]': '/hub/video-library/archive/2',
};

// These legacy pages are still physical Pages Router routes, but their
// runtime owner is the immersive Training Arena. The arena deliberately has
// no World Hub footer, so the route matrix must verify the redirect boundary
// instead of attributing a footer to the pre-redirect page.
const redirectOwnedRoutes: Record<string, { pathname: string; level: string }> = {
  '/hub/training/play-mode': {
    pathname: '/hub/training/arena/cash-001',
    level: '1',
  },
  '/hub/training/quiz-gauntlet': {
    pathname: '/hub/training/arena/quiz-gauntlet',
    level: '1',
  },
};

const VIDEO_WATCH_SOURCE_ROUTE = '/hub/video-library/watch/[videoId]/[[...slug]]';
const VIDEO_CHANNEL_SOURCE_ROUTE = '/hub/video-library/channels/[channelId]';
const VIDEO_PLAYER_SOURCE_ROUTE = '/hub/video-library/players/[playerId]';
const NEWS_ARCHIVE_PAGE_SOURCE_ROUTE = '/hub/news/archive/[page]';
const VIDEO_ARCHIVE_PAGE_SOURCE_ROUTE = '/hub/video-library/archive/[page]';

async function archivePageFooterSample(request: APIRequestContext, basePath: string): Promise<string> {
  const response = await request.get(basePath, { failOnStatusCode: false, timeout: 30_000 });
  const html = await response.text().catch(() => '');
  return html.includes(`${basePath}/2`) ? `${basePath}/2` : `${basePath}/1`;
}

async function channelFooterSample(request: APIRequestContext): Promise<string> {
  const response = await request.get('/api/video-library/channels');
  expect(response.ok(), 'The Footer Channel Sample Needs The Channel Registry').toBe(true);
  const payload = await response.json();
  const channelId = payload?.channels?.[0]?.id;
  expect(channelId, 'The Footer Channel Sample Needs A Canonical Registry ID').toMatch(/^[0-9a-f-]{36}$/i);
  return `/hub/video-library/channels/${channelId}`;
}

async function playerFooterSample(request: APIRequestContext): Promise<string> {
  const player = VIDEO_LIBRARY_PLAYERS[0];
  expect(player?.id, 'The Footer Player Sample Needs A Canonical Registry ID').toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  const response = await request.get(`/api/video-library/catalog?playerId=${encodeURIComponent(player.id)}&limit=1`);
  expect(response.ok(), 'The Footer Player Sample Needs A Working Public Catalog').toBe(true);
  const payload = await response.json();
  expect(payload?.success).toBe(true);
  expect(payload?.player?.id).toBe(player.id);
  expect(payload?.player?.path).toBe(player.path);
  // An empty eligible catalog is still a real player page with its own footer.
  expect(Array.isArray(payload?.data)).toBe(true);
  return payload.player.path;
}

const STATE_TOURNAMENT_SOURCE_ROUTE = '/hub/poker-near-me/in/[state]/tournaments/[intent]';
const CITY_WEEKEND_SOURCE_ROUTE = '/hub/poker-near-me/in/[state]/[city]/[when]';

/** Pick a city route that the same live tournament inventory says currently exists. */
async function cityWeekendFooterSample(request: APIRequestContext): Promise<{
  complete: boolean;
  path: string | null;
  statePath: string | null;
}> {
  const dates = weekendWindowDates();
  const results = await Promise.all(dates.map(async (date) => {
    const response = await request.get(`/api/poker/daily-tournaments?exact_date=${encodeURIComponent(date)}`, {
      failOnStatusCode: false,
      timeout: 30_000,
    });
    const payload = await response.json().catch(() => null);
    return {
      ok: response.ok() && payload?.success !== false && Array.isArray(payload?.tournaments),
      rows: Array.isArray(payload?.tournaments) ? payload.tournaments : [],
    };
  }));
  if (results.length === 0 || results.some((result) => !result.ok)) {
    return { complete: false, path: null, statePath: null };
  }

  const inventory = tournamentIntentInventory(results.flatMap((result) => result.rows), {
    budgetDates: [],
    weekendDates: dates,
  });
  // A state can qualify even when no individual city has enough games.
  // Sample the busiest qualifying state independently of the city picker.
  const page = inventory.find((entry) => entry.city);
  const state = inventory.filter((entry) => !entry.city && entry.intent === 'this-weekend')
    .sort((a, b) => b.count - a.count)[0];
  return { complete: true, path: page?.path || null, statePath: state?.path || null };
}

const HOME_GAME_CITY_SOURCE_ROUTE = '/hub/home-games/in/[state]/[city]';

/**
 * Pick a city the public directory lists a home game in, or null when it lists
 * none. The page exists only while a public game does: on 2027-01-01 the last one
 * was unlisted, and the fixed Oak Lawn sample failed every pull request.
 */
async function homeGameCityFooterSample(request: APIRequestContext): Promise<string | null> {
  const response = await request.get('/api/public/home-games/discover?limit=100');
  expect(response.ok(), 'The Footer Home Game Sample Needs The Public Directory').toBe(true);
  const payload = await response.json();
  expect(payload?.success).toBe(true);
  expect(Array.isArray(payload?.groups)).toBe(true);
  const listed = payload.groups.find((group: { slug?: string; city?: string; state?: string }) => group.slug && group.city && group.state);
  // A league night, a lodge game or a senior table makes a town page too.
  const imported = await request.get('/api/public/home-games/imported?limit=1');
  expect(imported.ok(), 'The Footer Home Game Sample Needs The Public Games').toBe(true);
  const game = listed || (await imported.json()).listings[0];
  return game ? `/hub/home-games/in/${game.state.toLowerCase()}/${cityTitleToSlug(game.city)}` : null;
}

// The watch page requires a verified catalog ID. A generic "sample" renders
// the 404 world, so choose a currently eligible public video rather than a
// hard-coded ID that may later be removed or become stale.
async function watchFooterSample(request: APIRequestContext): Promise<string> {
  const response = await request.get('/api/video-library/catalog?limit=1');
  expect(response.ok(), 'The Footer Watch Sample Needs A Working Public Catalog').toBe(true);
  const payload = await response.json();
  const videoId = payload?.data?.[0]?.videoId;
  expect(videoId, 'The Footer Watch Sample Needs A Verified Public Video').toMatch(/^[A-Za-z0-9_-]{11}$/);
  return `/hub/video-library/watch/${videoId}/footer-proof`;
}

const routeMatrix = walkPages(path.join(process.cwd(), 'pages'))
  .filter(
    (file) => /\.(?:js|jsx|ts|tsx)$/.test(file) && !file.includes(`${path.sep}api${path.sep}`)
  )
  .map((file) => {
    const relative = path.relative(path.join(process.cwd(), 'pages'), file).replace(/\\/g, '/');
    return `/${relative}`.replace(/\.(?:js|jsx|ts|tsx)$/, '').replace(/\/index$/, '') || '/';
  })
  .filter((route) => !/^\/(?:_|404$|500$)/.test(route))
  .flatMap((sourceRoute) => {
    // Live Training gameplay owns the Club Arena action dock at the viewport
    // bottom. Browse, setup, progress, and review remain in this footer matrix;
    // only the dynamic arena table is deliberately immersive.
    if (sourceRoute.startsWith('/hub/training/arena/')) return [];
    if (PAGE_OWNED_FOOTER_ROUTES.has(sourceRoute)) return [];
    const world = footerRegistry.worlds.find((candidate) =>
      candidate.routePrefixes.some(
        (prefix) => sourceRoute === prefix || sourceRoute.startsWith(`${prefix}/`)
      )
    );
    if (!world) return [];
    const reachableRoute =
      reachableRouteOverrides[sourceRoute] ||
      sourceRoute.replace(/\[([^.[\]]+)\]/g, (_, name: string) => dynamicSamples[name] || 'sample');
    return [{ sourceRoute, reachableRoute, world }];
  });

// Mirrors Club Arena's shipped `clamp(44px, 12.326vw, 132px)` navigation token.
const expectedClubFooterHeight = (viewportWidth: number) =>
  Math.min(132, Math.max(44, viewportWidth * 0.12326));

// The Poker Arena uses a taller 1481x230 frame at phone widths.
const expectedArenaDockHeight = (viewportWidth: number) =>
  viewportWidth <= 600
    ? Math.min(132, Math.max(44, viewportWidth * 0.1553))
    : expectedClubFooterHeight(viewportWidth);

const expectedArtworkStage = (viewportWidth: number) => ({
  width: viewportWidth,
  height: Math.min(132, viewportWidth * (viewportWidth <= 600 ? 0.1553 : 0.12326)),
});

const visit = async (page: Page, route: string) => {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      // WebKit can paint and hydrate a production page while a late resource
      // keeps its DOMContentLoaded lifecycle promise unresolved. Navigation
      // only owns the committed document. Client-owned behavior is proven by
      // each feature's own observable readiness signal below.
      await page.goto(route, { waitUntil: 'commit', timeout: 15_000 });
      return;
    } catch (error) {
      lastError = error;
      const isRecoverableNavigation =
        /ERR_ABORTED|Frame load interrupted|is interrupted by another navigation|TimeoutError|Navigation timeout/.test(
          String(error)
        );
      if (attempt === 2 || !isRecoverableNavigation) throw error;
      // The app updater can intentionally replace the first document after a
      // fresh production build. Let that replacement settle, then restore the
      // requested canonical URL. WebKit reports this as an overlapping
      // navigation instead of ERR_ABORTED.
      await page.evaluate(() => window.stop()).catch(() => undefined);
      await page.goto('about:blank', { waitUntil: 'commit', timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(50);
    }
  }
  throw lastError;
};

const visitReady = async (
  page: Page,
  route: string,
  readiness: { selector: string; attribute: string; value: string }
) => {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await visit(page, route);
    try {
      await expect(page.locator(readiness.selector)).toHaveAttribute(
        readiness.attribute,
        readiness.value,
        { timeout: 7_500 }
      );
      return;
    } catch (error) {
      lastError = error;
      if (attempt === 1 || !/Timeout|Timed out|Execution context was destroyed/.test(String(error))) {
        throw error;
      }
      await page.evaluate(() => window.stop()).catch(() => undefined);
      await page.goto('about:blank', { waitUntil: 'commit', timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(50);
    }
  }
  throw lastError;
};

const withIsolatedPage = async <T>(
  context: BrowserContext,
  callback: (page: Page) => Promise<T>
) => {
  const page = await context.newPage();
  try {
    return await callback(page);
  } finally {
    await page.close();
  }
};

// `/hub/my-venues` owns the my-clubs footer, but its client shell is auth-gated
// after SSR. Keep the visual/navigation contract on that canonical route while
// giving each isolated page a deterministic, non-secret session-shaped value;
// otherwise the shell redirects to Secure Sign In before the footer assertions
// can settle. This is deliberately test-local and does not grant access to any
// production data or call a privileged API.
const installFooterAuthBoundary = async (page: Page, worldId: string) => {
  if (worldId !== 'my-clubs') return;
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'smarter-poker-auth',
      JSON.stringify({
        access_token: 'footer-visual-boundary-token',
        refresh_token: 'footer-visual-boundary-refresh',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user: {
          id: '00000000-0000-4000-8000-000000000099',
          email: 'footer-visual-boundary@example.test',
          role: 'authenticated',
        },
      })
    );
  });
};

/**
 * HOW MANY ROUTES THIS SUITE EXPECTS, DERIVED RATHER THAN TYPED (2026-09-07).
 *
 * This was the literal `202`, and on 2026-09-07 PR #1538 added "/home-game" to
 * the poker-near-me world's routePrefixes. That correctly pulled
 * `pages/home-game/[code].js` into the matrix and made it 203. The same PR
 * updated the OTHER two copies of the count — `scripts/generate-world-footer-
 * route-matrix.mjs` and `docs/world-hub-footer-route-matrix.md`, both 203 -> 204
 * — and missed this one. Push Delivery Watchdog went red and stayed red,
 * because the footer probe is bolted into that workflow and neither is a
 * required check. Three copies of one number is three chances to drift.
 *
 * The count now comes from the committed matrix document, which is generated
 * output a human reviews in the diff — so the guard still guards. Adding a
 * route means regenerating that doc deliberately; it cannot happen silently.
 *
 * The document counts every applicable physical route. This suite additionally
 * excludes the live Training arena (see the flatMap above), so the expectation
 * is the document's total minus those.
 */
const matrixDoc = fs.readFileSync(
  path.join(process.cwd(), 'docs/world-hub-footer-route-matrix.md'),
  'utf8'
);
const documentedTotal = Number(
  /Total applicable physical routes:\s*(\d+)/.exec(matrixDoc)?.[1] ?? NaN
);
const arenaRoutesExcluded = (matrixDoc.match(/^\|\s*`?\/hub\/training\/arena\//gm) || []).length;
const EXPECTED_ROUTES = documentedTotal - arenaRoutesExcluded;

test('Training header stays above scrolling content and keeps the mobile portrait square', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, '/hub/training');
  const header = page.locator('#__next > .approved-global-header');
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS('position', 'fixed');
  await expect(header).toHaveCSS('background-color', 'rgb(0, 0, 0)');

  // Since the approved header (#3443, restated by #3466 on 2026-11-30) the
  // profile control is a header button like the wallet and messages: it
  // keeps the 44px vertical touch target every header button has, and the
  // portrait is the circle inside it, not the button. The old 0px pinned the
  // pre-#3443 header, whose profile element was the portrait itself.
  const profile = header.locator('.approved-global-header__profile');
  await expect(profile).toHaveCSS('min-height', '44px');
  const circle = profile.locator('.approved-global-header__avatar-slot');
  await expect(circle).toHaveCSS('border-radius', '50%');
  const portrait = circle.locator('img');
  await expect(portrait).toHaveCSS('object-fit', 'cover');
  await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  // The default avatar is 360x378, so this also proves the photo takes the
  // circle's square and not its own natural ratio.
  const portraitBox = await portrait.boundingBox();
  expect(portraitBox).not.toBeNull();
  expect(Math.abs(portraitBox!.width - portraitBox!.height)).toBeLessThan(1);
  const circleBox = await circle.boundingBox();
  expect(circleBox).not.toBeNull();
  expect(Math.abs(circleBox!.width - circleBox!.height)).toBeLessThan(1);
  // Inside its 1px rim, the photo fills the circle exactly.
  expect(Math.abs(portraitBox!.width - (circleBox!.width - 2))).toBeLessThan(1);
  expect(Math.abs(portraitBox!.y - (circleBox!.y + 1))).toBeLessThan(1);
  // The touch target holds the whole circle; enlarging it never distorts it.
  const profileBox = await profile.boundingBox();
  expect(profileBox).not.toBeNull();
  expect(profileBox!.height).toBeGreaterThanOrEqual(44);
  expect(circleBox!.x).toBeGreaterThanOrEqual(profileBox!.x - 0.5);
  expect(circleBox!.y).toBeGreaterThanOrEqual(profileBox!.y - 0.5);
  expect(circleBox!.x + circleBox!.width).toBeLessThanOrEqual(profileBox!.x + profileBox!.width + 0.5);
  expect(circleBox!.y + circleBox!.height).toBeLessThanOrEqual(profileBox!.y + profileBox!.height + 0.5);

  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const headerBox = await header.boundingBox();
  expect(headerBox?.y).toBe(0);
  await expect.poll(() => header.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(bounds.width / 2, bounds.height / 2));
  })).toBe(true);
});

/**
 * Gives a page room to scroll with real content, never with a minimum height
 * alone (2026-12-26). A page's header can collapse while the reader scrolls;
 * the browser then shifts the scroll to keep its place, and the footer ignores
 * that shift because the document changed height by the same amount. A minimum
 * height taller than the content holds the document height still, which hides
 * that evidence: the shift reads as the reader travelling up and the footer
 * returns. With CI's short catalog that failed this file three times in a row.
 */
async function makePageTall(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.minHeight = '400vh';
    document.body.style.minHeight = '400vh';
    const spacer = document.createElement('div');
    spacer.dataset.footerTestSpacer = 'true';
    spacer.style.cssText = 'height:400vh;flex:none;pointer-events:none';
    document.body.appendChild(spacer);
  });
}

test.describe('dynamic World Hub footer route and visual contract', () => {
  test('a verified video watch sample server-renders the Video Library footer', async ({ request }) => {
    const route = await watchFooterSample(request);
    const response = await request.get(route);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html.match(/<nav[^>]+data-footer-world="video-library"/g) || []).toHaveLength(1);
    expect(html).toContain('footer-video-library-v2.png');
  });

  test('Diamond Marketplace owns one in-flow footer without losing its copy policy', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visitReady(page, '/hub/diamond-store', {
      selector: 'body',
      attribute: 'data-world-copy-policy',
      value: 'marketplace',
    });

    // This attribute is installed by the marketplace's client effect. It is
    // the behavior this test actually needs and remains observable in WebKit
    // even when an unrelated late resource delays the page lifecycle.
    await expect(page.locator('body')).toHaveAttribute('data-world-copy-policy', 'marketplace');

    await expect(page.locator('[data-global-bottom-nav="true"]')).toHaveCount(0);
    const pageFooter = page.locator('[data-marketplace-page-footer="true"]');
    await expect(pageFooter).toHaveCount(1);
    await expect(pageFooter).toBeVisible();
    await expect(pageFooter).toHaveAttribute('data-footer-layout', 'in-flow');
    await expect(pageFooter).toHaveCSS('position', 'static');
    const footerBox = await pageFooter.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(Math.abs(footerBox!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(footerBox!.width - 390)).toBeLessThanOrEqual(1);
    expect(Math.abs(footerBox!.height - expectedArenaDockHeight(390))).toBeLessThanOrEqual(1);
    await expect(page.locator('.world-copy-scope')).toHaveCount(1);
  });

  test('every applicable route server-renders exactly one correct artwork footer', async ({
    request,
  }) => {
    test.setTimeout(300_000);
    expect(
      Number.isFinite(documentedTotal),
      'docs/world-hub-footer-route-matrix.md no longer states its total; regenerate it with scripts/generate-world-footer-route-matrix.mjs'
    ).toBe(true);
    expect(
      routeMatrix,
      `the walked route matrix disagrees with docs/world-hub-footer-route-matrix.md ` +
        `(${documentedTotal} documented, ${arenaRoutesExcluded} arena route(s) excluded here). ` +
        `If you added or removed a route, regenerate that document in the same commit.`
    ).toHaveLength(EXPECTED_ROUTES);

    const watchRoute = await watchFooterSample(request);
    const channelRoute = await channelFooterSample(request);
    const playerRoute = await playerFooterSample(request);
    const cityWeekendSample = await cityWeekendFooterSample(request);
    const homeGameCityRoute = await homeGameCityFooterSample(request);
    const newsArchivePageRoute = await archivePageFooterSample(request, '/hub/news/archive');
    const videoArchivePageRoute = await archivePageFooterSample(request, '/hub/video-library/archive');
    for (let offset = 0; offset < routeMatrix.length; offset += 8) {
      const batch = routeMatrix.slice(offset, offset + 8);
      await Promise.all(
        batch.map(async ({ sourceRoute, reachableRoute, world }) => {
          const sampledRoute = sourceRoute === CITY_WEEKEND_SOURCE_ROUTE && cityWeekendSample.path
            ? cityWeekendSample.path
            : sourceRoute === STATE_TOURNAMENT_SOURCE_ROUTE && cityWeekendSample.statePath
              ? cityWeekendSample.statePath
            : sourceRoute === NEWS_ARCHIVE_PAGE_SOURCE_ROUTE
              ? newsArchivePageRoute
              : sourceRoute === VIDEO_ARCHIVE_PAGE_SOURCE_ROUTE
                ? videoArchivePageRoute
                : sourceRoute === HOME_GAME_CITY_SOURCE_ROUTE && homeGameCityRoute
                  ? homeGameCityRoute
                : sourceRoute === VIDEO_WATCH_SOURCE_ROUTE ? watchRoute : reachableRoute;
          const channelSampledRoute = sourceRoute === VIDEO_CHANNEL_SOURCE_ROUTE ? channelRoute : sampledRoute;
          const response = await request.get(sourceRoute === VIDEO_PLAYER_SOURCE_ROUTE ? playerRoute : channelSampledRoute, {
            failOnStatusCode: false,
            timeout: 30_000,
          });
          expect(response.status(), `${sourceRoute} returned a server error`).toBeLessThan(500);
          if (sourceRoute === STATE_TOURNAMENT_SOURCE_ROUTE) {
            expect(response.status(), 'The selected state tournament route must exist').toBe(200);
          }
          if (sourceRoute === '/hub/merch-store/[productId]') {
            expect(response.status(), `${sampledRoute} must be an approved detail page`).toBe(200);
          }
          const html = await response.text();
          if (sourceRoute === CITY_WEEKEND_SOURCE_ROUTE && !cityWeekendSample.path) {
            if (cityWeekendSample.complete) {
              expect(response.status(), `${sampledRoute} should be absent without qualifying tournaments`).toBe(404);
              expect(html).not.toContain('data-global-bottom-nav="true"');
            } else {
              expect(response.status(), `${sampledRoute} should expose unavailable schedule data as 503`).toBe(503);
              expect(html).toContain(`<nav`);
              expect(html).toContain(`data-footer-world="poker-near-me"`);
            }
            return;
          }
          if (sourceRoute === HOME_GAME_CITY_SOURCE_ROUTE) {
            expect(response.status(), `${sampledRoute} exists only while it has a public game`).toBe(homeGameCityRoute ? 200 : 404);
            if (!homeGameCityRoute) {
              expect(html).not.toContain('data-global-bottom-nav="true"');
              return;
            }
          }
          const redirectOwner = redirectOwnedRoutes[sourceRoute];
          if (redirectOwner) {
            const destination = new URL(response.url());
            expect(destination.pathname, `${sourceRoute} redirect owner drifted`).toBe(
              redirectOwner.pathname
            );
            expect(destination.searchParams.get('level'), `${sourceRoute} level drifted`).toBe(
              redirectOwner.level
            );
            expect(
              html,
              `${sourceRoute} must not render a World Hub footer before arena ownership`
            ).not.toContain('data-global-bottom-nav="true"');
            return;
          }
          if (sourceRoute === '/hub/training/academy/[phaseId]/[courseId]') {
            const reader = await request.get(reachableRoute.split('?')[0], { timeout: 30_000 });
            expect(reader.status()).toBe(200);
            const lesson = await reader.text();
            expect(lesson).toContain('data-academy-reader');
            expect(lesson).toContain('aria-label="Lesson pages"');
            expect(lesson).not.toContain('data-global-bottom-nav="true"');
          }
          const matches = html.match(new RegExp(`<nav[^>]+data-footer-world="${world.id}"`, 'g'));
          expect(
            matches || [],
            `${sourceRoute} did not render the ${world.id} footer`
          ).toHaveLength(1);
          expect(html, `${sourceRoute} used the wrong exact asset`).toContain(
            `data-footer-artwork="${world.artwork.src}"`
          );
        })
      );
    }
  });

  test('all 14 worlds render their own complete, wired footer at 320px', async ({ context }) => {
    // The first request to each production page can perform SSR/data work on a
    // cold CI runner. This matrix deliberately visits 28 distinct URLs, so its
    // budget must cover cold starts without weakening any assertion.
    test.setTimeout(120_000);
    for (const entry of WORLD_ROUTES) {
      await withIsolatedPage(context, async (page) => {
        const definition = footerRegistry.worlds.find((world) => world.id === entry.id);
        expect(definition, `missing registry definition for ${entry.id}`).toBeTruthy();

        await page.setViewportSize({ width: 320, height: 568 });
        // Load the exact asset in the same browser page before the product
        // route. APIRequestContext has a separate HTTP cache and cannot warm
        // WebKit's image loader. This direct bounded navigation both proves
        // the asset is served and puts its decoded bytes in the browser cache;
        // the rendered product image must still pass the checks below.
        const artworkResponse = await page.goto(definition!.artwork.src, {
          waitUntil: 'load',
          timeout: 15_000,
        });
        expect(artworkResponse?.status(), `${entry.id} approved artwork was not served`).toBe(200);
        await installFooterAuthBoundary(page, entry.id);
        await visit(page, entry.route);
        const nav = page.locator('[data-global-bottom-nav="true"]');
        await expect(nav).toHaveCount(1);
        await expect(nav).toBeVisible();
        await expect(nav).toHaveAttribute('data-footer-world', entry.id);
        await expect(nav).toHaveAttribute('data-footer-artwork', definition!.artwork.src);
        await expect(nav).toHaveAttribute('data-footer-cropped', 'true');
        await expect(nav).toHaveCSS('position', 'fixed');
        await expect(nav).toHaveCSS('pointer-events', 'none');
        await expect(nav).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(nav).toHaveCSS('padding-top', '0px');
        await expect(nav).toHaveCSS('padding-right', '0px');
        await expect(nav).toHaveCSS('padding-bottom', '0px');
        await expect(nav).toHaveCSS('padding-left', '0px');

        const links = nav.getByRole('link');
        await expect(links).toHaveCount(6);
        expect(
          await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
        ).toEqual(definition!.items.map((item) => item.href));

        const navBox = await nav.boundingBox();
        expect(navBox).not.toBeNull();
        expect(navBox!.x).toBeGreaterThanOrEqual(-1);
        expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(321);
        expect(Math.abs(navBox!.y + navBox!.height - 568)).toBeLessThan(4);

        const stage = nav.locator('.bn-artwork-stage');
        const artwork = nav.locator('[data-exact-approved-artwork="true"]');
        await expect(stage).toHaveCount(1);
        await expect(stage).toHaveCSS('pointer-events', 'none');
        await expect(stage).toHaveCSS('overflow', 'hidden');
        await expect(artwork).toHaveCount(1);
        await expect(artwork).toBeVisible();
        await expect(artwork).toHaveCSS('object-fit', 'fill');
        await expect(artwork).toHaveCSS('filter', 'none');
        await expect
          .poll(
            () =>
              artwork.evaluate(
                (image: HTMLImageElement) =>
                  image.complete && image.naturalWidth > 0 && image.naturalHeight > 0
              ),
            { timeout: 15_000, message: `${entry.id} approved artwork must finish loading` }
          )
          .toBe(true);

        const stageBox = await stage.boundingBox();
        expect(stageBox).not.toBeNull();
        const expectedStage = expectedArtworkStage(320);
        expect(Math.abs(stageBox!.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(stageBox!.width - expectedStage.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(stageBox!.height - expectedStage.height)).toBeLessThanOrEqual(1);
        expect(Math.abs(stageBox!.y + stageBox!.height - 568)).toBeLessThan(4);
        expect(Math.abs(navBox!.height - expectedArenaDockHeight(320))).toBeLessThanOrEqual(3);
        const decodedArtwork = await artwork.evaluate((image: HTMLImageElement) => ({
          width: image.naturalWidth,
          height: image.naturalHeight,
          path: new URL(image.currentSrc).pathname,
        }));
        expect(decodedArtwork.width).toBeGreaterThan(0);
        expect(decodedArtwork.height).toBeGreaterThan(0);
        // With a width-descriptor srcset, browsers expose density-corrected
        // natural dimensions. The height is therefore rounded to an integer
        // CSS pixel (for example 294 x 127 for a raw 640 x 274 source). Prove
        // the approved aspect survives that mandated one-pixel normalization
        // instead of comparing two rounded ratios.
        const expectedIntrinsicHeight =
          decodedArtwork.width * definition!.artwork.height / definition!.artwork.width;
        expect(
          Math.abs(decodedArtwork.height - expectedIntrinsicHeight),
          `${entry.id} responsive artwork changed aspect beyond one density-corrected pixel`
        ).toBeLessThanOrEqual(1);
        const approvedArtworkPaths = [
          definition!.artwork.src,
          ...('sources' in definition!.artwork && definition!.artwork.sources
            ? definition!.artwork.sources.flatMap((source) =>
                source.srcSet.split(',').map((candidate) => candidate.trim().split(/\s+/)[0])
              )
            : []),
        ];
        expect(approvedArtworkPaths).toContain(decodedArtwork.path);

        for (let index = 0; index < 6; index += 1) {
          const link = links.nth(index);
          const linkBox = await link.boundingBox();
          expect(linkBox).not.toBeNull();
          expect(linkBox!.width).toBeGreaterThanOrEqual(44);
          expect(linkBox!.height).toBeGreaterThanOrEqual(44);
          expect(linkBox!.x).toBeGreaterThanOrEqual(stageBox!.x - 1);
          expect(linkBox!.x + linkBox!.width).toBeLessThanOrEqual(
            stageBox!.x + stageBox!.width + 1
          );
          await expect(link.locator('svg')).toHaveCount(0);
          await expect(link).toHaveCSS('pointer-events', 'auto');
          expect((await link.textContent()) || '').toBe('');
        }

        await visit(page, entry.childRoute);
        await expect(page.locator('[data-global-bottom-nav="true"]')).toHaveAttribute(
          'data-footer-world',
          entry.id
        );
      });
    }
  });

  for (const viewport of VIEWPORTS) {
    test(`footer remains fixed, complete, and non-scrolling at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      // Keep each viewport in a fresh browser page. Reusing one WebKit page
      // across sixteen viewport mutations can deadlock the document after its
      // layout process has accumulated prior sizes, masking otherwise healthy
      // geometry with a whole-test timeout.
      await page.setViewportSize(viewport);
      await visitReady(page, '/hub/training', {
        selector: '[data-global-bottom-nav="true"]',
        attribute: 'data-footer-scroll-armed',
        value: 'true',
      });

      const nav = page.locator('[data-global-bottom-nav="true"]');
      await expect(nav).toHaveCount(1);
      await expect(nav).toHaveAttribute('data-footer-scroll-armed', 'true');
      await expect(nav).toHaveAttribute('data-footer-world', 'training');
      await expect(nav).toHaveAttribute(
        'data-footer-artwork',
        '/images/footers/world-hub/footer-training-games-v2.png'
      );
      await expect(nav).toHaveCSS('position', 'fixed');
      await expect(nav).toHaveCSS('transform', 'none');
      await expect(nav).toHaveCSS('transition-duration', '0s');

      // Travel to the end of the page and back. Since 2026-09-04 the footer
      // hides while the reader is moving down (Dan's Facebook behaviour), so
      // the weld is asserted where it is shown — after coming back up.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      // ServiceWorkerUpdater can replace the document once after a fresh
      // production build. WebKit may observe the locator during that narrow
      // replacement window even though the fixed footer is present before and
      // after it, so wait for the stable visible node before sampling geometry.
      await expect(nav).toBeVisible();
      // WebKit can return null from the remote bounding-box command for a
      // visible fixed element at 1920x1080. Read the same layout rectangle in
      // the document so the assertion measures geometry, not protocol state.
      const navBox = await nav.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      });
      expect(Math.abs(navBox.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(navBox.y + navBox.height - viewport.height)).toBeLessThan(4);
      expect(Math.abs(navBox.width - viewport.width)).toBeLessThanOrEqual(1);
      const stage = await nav.locator('.bn-artwork-stage').evaluate((element) => {
        const { x, width, height } = element.getBoundingClientRect();
        return { x, width, height };
      });
      const expectedStage = expectedArtworkStage(viewport.width);
      expect(Math.abs(stage.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(stage.width - expectedStage.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(stage.height - expectedStage.height)).toBeLessThanOrEqual(1);
      // The Club Arena height token, at every supported width. This is the one
      // assertion that keeps the estate looking like a single product.
      expect(
        Math.abs(navBox.height - expectedArenaDockHeight(viewport.width))
      ).toBeLessThanOrEqual(3);
      expect(await nav.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true
      );

      const links = nav.getByRole('link');
      await expect(links).toHaveCount(6);
      for (let index = 0; index < 6; index += 1) {
        const box = await links.nth(index).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(-1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }

      const clearance = page.locator('[data-bottom-nav-clearance="true"]');
      await expect(clearance).toHaveCount(1);
      const clearanceBox = await clearance.boundingBox();
      expect(clearanceBox).not.toBeNull();
      expect(Math.abs(clearanceBox!.height - navBox.height)).toBeLessThan(2);
    });
  }

  /**
   * Dan, 2026-09-04: "any other pages that you can 'scroll up to see more'
   * need this same disappearing footer functionality... implement this
   * everywhere its needed."
   *
   * Every world, plus the legacy fallback. The page is forced tall so the
   * assertion measures the behaviour rather than whether that particular route
   * happened to have enough content to scroll on the day CI ran.
   */
  test('every footer drops while the reader travels down and returns on the way back up', async ({
    context,
  }) => {
    test.setTimeout(180_000);

    for (const entry of [...WORLD_ROUTES, { id: 'global', route: '/hub/install' }]) {
      await withIsolatedPage(context, async (page) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.addInitScript(() => {
          window.localStorage.setItem('pnm_lobby_tutorial_seen', '1');
          window.localStorage.setItem('pnm_tutorial_seen', '1');
        });
        await installFooterAuthBoundary(page, entry.id);
        await visitReady(page, entry.route, {
          selector: '[data-global-bottom-nav="true"]',
          attribute: 'data-footer-scroll-armed',
          value: 'true',
        });
        const nav = page.locator('[data-global-bottom-nav="true"]');
        await expect(nav).toHaveCount(1);
        await expect(nav).toHaveAttribute('data-footer-hide-on-scroll', 'true');
        await expect(nav).toHaveAttribute('data-footer-hidden', 'false');
        // The listener is installed by an effect after hydration. On a loaded
        // Linux WebKit (CI, 2026-09-04) the first scrolls below landed BEFORE
        // it existed, nothing saw them, and "should hide" failed on whichever
        // world happened to hydrate slowest. Wait for the fact, not the clock.
        await expect(nav).toHaveAttribute('data-footer-scroll-armed', 'true');

        await makePageTall(page);
        await page.evaluate(() => {
          // overflow-x: clip computes overflow-y to auto. WebKit then scrolls
          // that shell and window.scrollTo never moves, so the footer stays
          // shown. This contract forces the page tall in order to measure
          // document travel, so those shells must not keep the scroll.
          for (const el of document.querySelectorAll<HTMLElement>('body *')) {
            if (!(el instanceof HTMLElement)) continue;
            const style = getComputedStyle(el);
            if (style.overflowX === 'clip' || style.overflowX === 'hidden' || style.overflowY === 'auto' || style.overflowY === 'scroll') {
              el.style.overflowX = 'visible';
              el.style.overflowY = 'visible';
            }
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(60);

        // Down, in steps, the way a thumb moves - AND A FRAME BETWEEN THEM, the
        // way a thumb moves. Two scrollTo calls with no yield between them let
        // the browser deliver ONE scroll event for the pair, at whichever
        // position it sampled: traced on 2026-09-04 as `200` delivered, `600`
        // never delivered, then the up-scroll reported as `400` - which the bar
        // correctly read as 200 -> 400, still downward, and stayed hidden. The
        // hook was right about the events it was given; the test had not given
        // it the ones it assumed. One frame per step is what a finger does.
        await page.evaluate(() => window.scrollTo(0, 200));
        await page.waitForTimeout(50);
        await page.evaluate(() => window.scrollTo(0, 600));
        await page.waitForTimeout(50);
        await expect(nav, `${entry.id} should hide while reading downward`).toHaveAttribute(
          'data-footer-hidden',
          'true'
        );
        await expect
          .poll(
            async () => {
              const hiddenBox = await nav.boundingBox();
              return hiddenBox ? hiddenBox.y : -Infinity;
            },
            { message: `${entry.id} must park below the viewport, not shrink or fade` }
          )
          .toBeGreaterThanOrEqual(844 - 1);

        // Back up, and it is there again.
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.waitForTimeout(60);
        // A second short upward sample makes the return observable even when a
        // page-owned horizontal rail emits a scroll in the same animation frame
        // (notably Video Library). The footer still sees ordinary document
        // travel; this only prevents unrelated horizontal work from coalescing
        // with the one reverse sample under WebKit.
        await page.evaluate(() => window.scrollTo(0, 300));
        await page.waitForTimeout(60);
        await expect(nav, `${entry.id} should return on the way back up`).toHaveAttribute(
          'data-footer-hidden',
          'false'
        );
        // data-footer-hidden flips when the return transition begins. WebKit
        // occasionally reports the element one frame before its transform has
        // reached zero, so assert the settled geometry rather than sampling the
        // transition's first frame.
        await expect
          .poll(async () => {
            return nav.evaluate((element) => {
              const shownBox = element.getBoundingClientRect();
              return Math.abs(shownBox.y + shownBox.height - 844);
            });
          })
          .toBeLessThan(4);
      });
    }
  });

  test('a small inner scroller cannot countermand document travel', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visitReady(page, '/hub/video-library', {
      selector: '[data-global-bottom-nav="true"]',
      attribute: 'data-footer-scroll-armed',
      value: 'true',
    });

    const nav = page.locator('[data-global-bottom-nav="true"]');
    await expect(nav).toHaveAttribute('data-footer-scroll-armed', 'true');
    await makePageTall(page);
    await page.evaluate(() => window.scrollTo(0, 200));
    await page.waitForTimeout(50);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(nav).toHaveAttribute('data-footer-hidden', 'true');

    // A late-loading rail can transiently gain a few pixels of vertical
    // overflow. It never met MIN_SCROLLER_RANGE, so its own scroll event must
    // not reveal a footer that document travel parked below the viewport.
    await page.evaluate(() => {
      const rail = document.createElement('div');
      rail.dataset.footerSmallScrollerProbe = 'true';
      rail.style.cssText =
        'position:fixed;top:0;left:0;width:20px;height:44px;overflow-y:auto;pointer-events:none';
      const content = document.createElement('div');
      content.style.height = '64px';
      rail.appendChild(content);
      document.body.appendChild(rail);
      rail.scrollTop = 1;
    });

    await page.waitForTimeout(50);
    await expect(nav).toHaveAttribute('data-footer-hidden', 'true');
    await expect
      .poll(async () => (await nav.boundingBox())?.y ?? -Infinity)
      .toBeGreaterThanOrEqual(844 - 1);
  });

  test('the fallback remains available on legacy World Hub pages', async ({ page }) => {
    await visit(page, '/hub/install');
    const nav = page.locator('[data-global-bottom-nav="true"]');
    await expect(nav).toHaveCount(1);
    await expect(nav).toHaveAttribute('data-footer-world', 'global');
    await expect(nav.getByRole('link')).toHaveCount(6);
  });

  test('the World Hub landing page stays footerless', async ({ page }) => {
    await visit(page, '/hub');
    await expect(page.locator('[data-global-bottom-nav="true"]')).toHaveCount(0);
    await expect(page.locator('[data-bottom-nav-clearance="true"]')).toHaveCount(0);
  });

  test('all 84 transparent controls dispatch their exact existing destinations', async ({
    context,
  }) => {
    test.setTimeout(180_000);

    for (const entry of WORLD_ROUTES) {
      await withIsolatedPage(context, async (page) => {
        // Install the audit listener before any document is created. The app
        // updater can replace the first production document in WebKit; an init
        // script is reapplied to that replacement, while an evaluate-installed
        // listener would be lost midway through this matrix.
        await page.addInitScript(() => {
          (window as Window & { __footerClickAudit?: string[] }).__footerClickAudit = [];
          document.addEventListener(
            'click',
            (event) => {
              const target = event.target as Element | null;
              const link = target?.closest?.(
                '[data-footer-destination]'
              ) as HTMLAnchorElement | null;
              if (!link) return;
              event.preventDefault();
              (window as Window & { __footerClickAudit?: string[] }).__footerClickAudit?.push(
                link.getAttribute('href') || ''
              );
            },
            { capture: true, once: false }
          );
        });

        await page.setViewportSize({ width: 390, height: 844 });
        await installFooterAuthBoundary(page, entry.id);
        const definition = footerRegistry.worlds.find((world) => world.id === entry.id)!;
        await visit(page, entry.route);
        // Page-owned onboarding must remain above the footer. Dismiss it before
        // auditing footer destinations instead of depending on navigation to
        // incorrectly cover an active dialog/popover.
        const dismissOnboarding = page.getByRole('button', { name: "Don't Show Again" });
        if (entry.id === 'poker-near-me') {
          await dismissOnboarding
            .waitFor({ state: 'visible', timeout: 5_000 })
            .catch(() => undefined);
        }
        if (await dismissOnboarding.isVisible().catch(() => false)) {
          await dismissOnboarding.click();
        }
        const nav = page.locator(`[data-footer-world="${entry.id}"]`);
        await expect(nav).toHaveCount(1);

        // Poker Near Me can legitimately open its first-run tutorial above the
        // global footer. Close that modal before auditing the footer itself; a
        // modal intercepting navigation while open is the correct stack order.
        const dismissTutorial = page.getByRole('button', { name: "Don't Show Again" });
        if (entry.id === 'poker-near-me') {
          await dismissTutorial
            .waitFor({ state: 'visible', timeout: 5_000 })
            .catch(() => undefined);
        }
        if (await dismissTutorial.isVisible().catch(() => false)) {
          await dismissTutorial.click();
        }
        const dismissInstall = page.getByRole('button', { name: 'Later' });
        if (await dismissInstall.isVisible().catch(() => false)) await dismissInstall.click();

        const links = nav.getByRole('link');
        const capturedWorldHrefs: string[] = [];
        for (let index = 0; index < definition.items.length; index += 1) {
          const expectedHref = definition.items[index].href;
          let capturedHref: string | undefined;

          // WebKit can replace the first production document while the app
          // updater settles. A locator click that began against that retired
          // document may complete without reaching its capture listener. Keep
          // each click's browser audit isolated so a replacement cannot erase a
          // prior click and shift every later array index. Retry only when no
          // click was observed; a captured wrong destination still fails
          // immediately below, and the Node-owned aggregate remains an exact
          // one-for-one check of all 84 destinations.
          for (let attempt = 0; attempt < 3 && capturedHref === undefined; attempt += 1) {
            await page.evaluate(() => {
              (window as Window & { __footerClickAudit?: string[] }).__footerClickAudit = [];
            });
            // This contract verifies the anchor's actual click dispatch and
            // destination, not Playwright's viewport-actionability algorithm.
            // WebKit correctly reports the fixed footer link as outside the
            // viewport while the footer is parked, so dispatch the DOM click
            // that the capture listener audits one-for-one.
            await links.nth(index).evaluate((element: HTMLAnchorElement) => element.click());
            capturedHref = await page.evaluate(
              () => (window as Window & { __footerClickAudit?: string[] }).__footerClickAudit?.[0]
            );
            if (capturedHref === undefined) await page.waitForTimeout(100);
          }

          if (capturedHref === undefined) {
            throw new Error(`Footer click ${index + 1} for ${definition.id} was not captured.`);
          }
          expect(capturedHref).toBe(expectedHref);
          capturedWorldHrefs.push(capturedHref);
        }

        expect(capturedWorldHrefs).toEqual(definition.items.map((item) => item.href));
      });
    }
  });

  localHttpsTest('Poker Arena lobby stays footerless and its probe route stays complete', async ({ page }) => {
    await visit(page, '/hub/club-arena');
    await expect(page.locator('[data-global-bottom-nav="true"]')).toHaveCount(0);
    // `name` matches a substring unless it is told not to, so the unqualified
    // form also caught the lobby's in-content "Poker Arena Resources" links
    // list and reported a footer that was never rendered. What this route must
    // not have is the arena's own dock, so both the exact name and the dock's
    // own controls are asserted absent.
    await expect(
      page.getByRole('navigation', { name: 'Poker Arena', exact: true })
    ).toHaveCount(0);
    await expect(page.locator('[data-footer-control]')).toHaveCount(0);

    const probePage = await page.context().newPage();
    const probeResponse = await probePage.goto('/hub/club-arena/dev/footer', { waitUntil: 'domcontentloaded' });
    expect(probeResponse?.status()).toBe(200);
    expect(probeResponse?.headers()['content-security-policy']).toContain('upgrade-insecure-requests');
    const clubNav = probePage.getByRole('navigation', { name: 'Poker Arena', exact: true });
    await expect(clubNav).toHaveCount(1);
    await expect(clubNav).toHaveCSS('position', 'fixed');
    await expect(clubNav.locator('[data-footer-control]')).toHaveCount(6);

    const viewport = probePage.viewportSize();
    const box = await clubNav.boundingBox();
    expect(viewport).not.toBeNull();
    expect(box).not.toBeNull();
    expect(Math.abs(box!.y + box!.height - viewport!.height)).toBeLessThan(4);
    expect(Math.abs(box!.height - expectedArenaDockHeight(viewport!.width))).toBeLessThanOrEqual(
      1
    );
    await probePage.close();
  });
});


test('footer target security headers match its serving scheme', async ({ request, baseURL }) => {
  const response = await request.get('/hub/training');
  expect(response.status()).toBe(200);
  const policy = response.headers()['content-security-policy'] || '';
  for (const directive of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"]) {
    expect(policy).toContain(directive);
  }
  if (new URL(baseURL!).protocol === 'http:') {
    expect(policy).not.toContain('upgrade-insecure-requests');
  } else {
    expect(policy).toContain('upgrade-insecure-requests');
  }
});

// The mounted footer slides off screen as you read. Its spacer must stay in
// flow exactly once. Short pages must not scroll through unused viewport space.
test('world page scroll ends at one footer after direction changes', async ({ page }) => {
  const css = [
    'src/styles/global-tokens.css',
    'src/index.css',
    'src/styles/training/training-play.module.css',
    'src/styles/worlds/trivia-console-strategy.css',
  ].map(file => fs.readFileSync(path.resolve(file), 'utf8')).join('\n').replace(/<\/style>/gi, '');

  for (const [width, height, inset] of [[320, 640, 0], [390, 844, 34], [844, 390, 20], [1280, 900, 0]]) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <style>${css.replace(/env\(safe-area-inset-bottom[^)]*\)/g, inset + 'px')}
        * { box-sizing: border-box }
        #__next > div { min-height: inherit }
        [data-sp-scroll-shell="docked"] { min-height: 100dvh !important }
        .sd-guest-bar { margin-top: 56px; height: 57px }
        [data-bottom-nav-clearance], nav { height: var(--sp-footer-dock-height) }
        nav { position: fixed; bottom: 0; width: 100% }
      </style>
      <div id="__next"><div data-sp-scroll-shell="docked">
        <aside class="sd-guest-bar sd-guest-bar--below-header"></aside>
        <div data-sp-page-transition style="min-height:100dvh">
          <main class="notifications-page" style="min-height:100vh; padding-bottom:70px"></main>
        </div>
        <div aria-hidden="true" data-bottom-nav-clearance="true"></div>
        <nav data-global-bottom-nav="true"></nav>
      </div></div>`);
    const results = await page.evaluate(() => {
      const route = document.querySelector<HTMLElement>('[data-sp-page-transition]')!;
      const nav = document.querySelector('nav')!;
      return [
        '<main class="notifications-page" style="min-height:100vh;padding-bottom:70px"><div id="rows"></div></main>',
        '<div class="shell"><main class="page"><div id="rows"></div></main></div>',
        '<div class="strategy-trivia-page"><div class="strategy-trivia"><div class="content"><div id="rows"></div></div></div></div>',
      ].map(html => {
        route.innerHTML = html;
        const rows = document.getElementById('rows')!;
        rows.style.height = '44px';
        const short = document.documentElement.scrollHeight - innerHeight;
        rows.style.height = '2400px';
        const full = document.documentElement.scrollHeight;
        for (const top of [800, 360, full]) {
          nav.style.transform = top === 800 ? 'translateY(100%)' : 'none';
          window.scrollTo({ top, behavior: 'instant' });
          if (full !== document.documentElement.scrollHeight) throw Error('Footer moved the document');
        }
        return { short, gap: nav.getBoundingClientRect().top - rows.getBoundingClientRect().bottom };
      });
    });
    const guest = await page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('[data-sp-scroll-shell]')!;
      shell.removeAttribute('data-sp-scroll-shell');
      shell.replaceChildren(shell.firstElementChild!);
      const overflow = () => document.documentElement.scrollHeight - innerHeight;
      const landing = overflow();
      shell.insertAdjacentHTML('beforeend', '<main style="min-height:100vh">Short page</main>');
      const short = overflow();
      shell.innerHTML = '<div data-sp-signup-dock></div><div><main style="height:1800px;padding-bottom:96px"></main></div>';
      document.body.style.paddingBottom = '72px';
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      return { landing, short, reserve: innerHeight - shell.querySelector('main')!.getBoundingClientRect().bottom };
    });
    expect(guest).toEqual({ landing: 0, short: 0, reserve: 72 });
    expect(await page.locator('main').evaluate(el => getComputedStyle(el).paddingBottom)).toBe('16px');
    for (const [index, { short, gap }] of results.entries()) {
      const label = width + ' ' + ['notifications', 'training', 'trivia'][index];
      expect.soft(short, label).toBeLessThanOrEqual(1);
      expect.soft(gap, label).toBeGreaterThanOrEqual(-1);
      expect.soft(gap, label).toBeLessThanOrEqual(20);
    }
  }
});
