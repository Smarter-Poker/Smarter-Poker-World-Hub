/**
 * MOBILE PERFORMANCE BUDGET for the ten rollout pages.
 *
 * Dan, 2026-09-03 (mobile programme, item 10): "add a Lighthouse mobile
 * budget to CI so it cannot regress." Lighthouse itself needs a full Chrome
 * plus its own harness on the estate's self-hosted runners; Playwright is
 * already there (Global Footer E2E builds and serves production), so the
 * budget is measured with it: at 375px, unauthenticated, against the
 * production build. Numbers come from the browser's own Performance API.
 *
 * What is measured per route:
 *   - jsBytes: transferred bytes of every first-party script the page loads
 *     before `load` (the thing that actually hurts on a phone radio). Meta
 *     pixel scripts on connect.facebook.net and facebook.com are not in this
 *     total. They have their own ceiling in mobile-budget.json thirdParty.
 *   - lcpMs: Largest Contentful Paint;
 *   - overflow: document.scrollWidth must equal innerWidth (no sideways
 *     page scroll, the always-displayed law);
 *   - smallText: no rendered text under 12px;
 *   - tinyTargets: no <button>/<a role=button> under 44px on either axis
 *     (excluding hidden ones).
 *
 * Budgets live in scripts/ci/mobile-budget.json. A converted phase gets its
 * own tighter row there; unconverted pages keep the generous default so this
 * spec does not block PRs for pages nobody has touched yet. Tighten, never
 * loosen: a row may only go down.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as approvedHeaderSkin from '../src/components/ui/approvedHeaderSkin';
import { assertPnmMobileBudget } from '../scripts/ci/lib/pnmMobileBudget.mjs';
import { assertMetaPixelWithinAllowance, metaPixelHostRules, partitionTransferScripts } from '../scripts/ci/lib/metaPixelTransfer.mjs';

// Playwright rewrites directly imported JSX into its component-test objects,
// which React's server renderer cannot render. Compile the actual presenter
// with the React runtime, as the Messenger geometry spec does; no UI is mocked.
const headerRequire = createRequire(path.join(process.cwd(), 'package.json'));
const ts = headerRequire('typescript');
const compiledHeader = ts.transpileModule(
  fs.readFileSync(path.join(process.cwd(), 'src/components/ui/ApprovedHeaderSurface.jsx'), 'utf8'),
  {
    fileName: 'ApprovedHeaderSurface.jsx',
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022, esModuleInterop: true,
    },
  },
).outputText;
const headerModule: { exports: { default?: ComponentType<Record<string, unknown>> } } = { exports: {} };
new Function('require', 'module', 'exports', compiledHeader)((name: string) => {
  if (name === './approvedHeaderSkin') return approvedHeaderSkin;
  if (name === 'react' || name === 'react/jsx-runtime') return headerRequire(name);
  throw new Error(`Unexpected presenter dependency: ${name}`);
}, headerModule, headerModule.exports);
const ApprovedHeaderSurface = headerModule.exports.default!;

type Budget = { jsKb: number; lcpMs: number; converted: boolean };
type LcpTimingDetails = { url: string; loadTime: number | null; renderTime: number | null };
type BudgetFile = {
  routes: Record<string, Budget>;
  thirdParty: { metaPixel: { hosts: string[]; jsKb: number } };
};
const budgetFile: BudgetFile = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'scripts/ci/mobile-budget.json'), 'utf8'),
);
const budgets = budgetFile.routes;
const metaPixelRules = metaPixelHostRules(budgetFile.thirdParty.metaPixel.hosts);
const metaPixelAllowanceKb = budgetFile.thirdParty.metaPixel.jsKb;

const ROUTES = Object.keys(budgets);

// Only the PNM budget needs this actual Chromium LCP measurement. Other worlds
// retain their existing project/browser settings. No unsupported zero is a pass.
const pnmMeasuredTest = test.extend({
  page: async ({ playwright }, providePage) => {
    const browser = await playwright.chromium.launch();
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      const network = await context.newCDPSession(page);
      await network.send('Network.enable');
      await network.send('Network.setCacheDisabled', { cacheDisabled: true });
      await providePage(page);
    }
    finally { await context.close(); await browser.close(); }
  },
});

for (const route of ROUTES) {
  const budget = budgets[route];
  const routeTest = route === '/hub/poker-near-me' ? pnmMeasuredTest : test;
  routeTest(`mobile budget: ${route}`, async ({ page }) => {
    // The 90 s navigation allowance below was cut to the runner's 30 s default,
    // so one slow third-party image on /hub/social-pages (where /hub/my-clubs
    // lands) failed three pull requests on 2026-12-18. The budgets that judge
    // the page (script bytes, first paint) are measured separately and unchanged.
    routeTest.setTimeout(120_000);
    const requiredLcpImage = route === '/hub/preflop-charts'
      ? '/images/smarterdesign/preflop-modes/range.webp' : null;
    // These route budgets and header edge assertions are defined at 375px.
    // The project's iPhone 13 device otherwise supplies a 390px viewport.
    await page.setViewportSize({ width: 375, height: 812 });
    const scripts: { url: string; bytes: number }[] = [];
    const scriptMeasurements: Promise<void>[] = [];
    let unmeasuredScripts = 0;
    page.on('response', (res) => {
      const req = res.request();
      if (req.resourceType() !== 'script') return;
      scriptMeasurements.push((async () => {
      try {
        await res.finished();
        const sizes = await req.sizes();
        if (!Number.isFinite(sizes.responseBodySize) || sizes.responseBodySize <= 0) unmeasuredScripts += 1;
        scripts.push({ url: res.url(), bytes: sizes.responseBodySize });
      } catch (_) {
        unmeasuredScripts += 1;
      }
      })());
    });
    // THE HEADER ART IS FETCHED ONCE, AS ITS <picture> CHOSE IT (2026-11-28).
    // The full 296 KB desktop PNG is only the fallback for a browser that
    // decodes neither AVIF nor WebP. It used to be downloaded on every page
    // with the header because React set the <img> src before the element was
    // inside its <picture>; nothing on a phone may ask for it.
    const headerPngRequests: string[] = [];
    page.on('request', (req) => {
      if (/\/images\/global-header\/global-header-desktop\.png(\?|$)/.test(req.url())) headerPngRequests.push(req.url());
    });

    // A PAGE THAT HAS NOT PAINTED HAS NOT PASSED (2026-10-16). The observer
    // used to be created 1.5s after `load` and read for 300ms. A route whose
    // first paint came later than that reported LCP 0, and `lcp > 0` below
    // then skipped the budget entirely: the slowest loads were the ones that
    // passed. Locally, against the production build of main 3155bce, ten of
    // the twelve roots measured 0 that way. Observe from navigation start and,
    // when nothing has painted yet, wait for the first paint (bounded) instead
    // of reading zero. Same browser, viewport and settle window otherwise.
    await page.addInitScript(() => {
      const w = window as unknown as { __mobileBudgetLcp: number[]; __mobileBudgetLcpSupported: boolean; __mobileBudgetLcpDetails?: LcpTimingDetails };
      w.__mobileBudgetLcp = [];
      w.__mobileBudgetLcpSupported = false;
      try {
        if (!PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) return;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            w.__mobileBudgetLcp.push(e.startTime);
            // Named in the failure message, so an LCP miss says WHAT painted last.
            const entry = e as PerformanceEntry & { element?: Element | null; url?: string; loadTime?: number; renderTime?: number };
            const el = entry.element;
            const url = entry.url || '';
            // Retain only the latest entry. Keep its complete URL in the browser
            // solely to match Resource Timing; never log query values or userinfo.
            w.__mobileBudgetLcpDetails = {
              url,
              loadTime: typeof entry.loadTime === 'number' && entry.loadTime > 0 ? entry.loadTime : null,
              renderTime: typeof entry.renderTime === 'number' && entry.renderTime > 0 ? entry.renderTime : null,
            };
            let displayUrl = '';
            if (url) {
              try {
                const parsed = new URL(url, location.href);
                displayUrl = /^https?:$/.test(parsed.protocol)
                  ? `${parsed.origin}${parsed.pathname}`.slice(-160)
                  : `[${parsed.protocol} resource]`;
              } catch { displayUrl = '[unavailable URL]'; }
            }
            (w as unknown as { __mobileBudgetLcpWho?: string }).__mobileBudgetLcpWho =
              `${el ? `<${el.tagName.toLowerCase()} class="${String(el.getAttribute('class') || '').slice(0, 80)}">` : '(detached)'}${displayUrl ? ` ${displayUrl}` : ''}`;
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        w.__mobileBudgetLcpSupported = true;
      } catch (_) {
        // Unsupported is recorded, never read as an instant paint.
      }
      // THE HEADER IS BUILT ONCE (2026-11-28). The server-rendered global
      // header must be the one the visitor keeps: a header removed after
      // hydration (the old post-mount portal into <body>) rebuilt the
      // artwork and made it the page's last LCP element.
      const counts = { removed: 0 };
      (w as unknown as { __mobileBudgetHeaderRemovals: typeof counts }).__mobileBudgetHeaderRemovals = counts;
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of Array.from(record.removedNodes)) {
            if (node instanceof Element && (node.matches('header.approved-global-header') || node.querySelector('header.approved-global-header'))) counts.removed += 1;
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });

    await page.goto(route, { waitUntil: 'load', timeout: 90_000 });
    await page.waitForTimeout(1500);
    // A delayed Preflop menu once passed on the footer's earlier paint. The
    // same bounded observer must see the actual Range artwork before scoring.
    await page.waitForFunction((requiredImage) => {
      const w = window as unknown as { __mobileBudgetLcp?: number[]; __mobileBudgetLcpSupported?: boolean; __mobileBudgetLcpDetails?: LcpTimingDetails };
      if (!w.__mobileBudgetLcpSupported) return true;
      if (!(w.__mobileBudgetLcp?.length ?? 0)) return false;
      return !requiredImage || (!!w.__mobileBudgetLcpDetails?.url
        && new URL(w.__mobileBudgetLcpDetails.url, location.href).pathname === requiredImage);
    }, requiredLcpImage, { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(300);

    const metrics = await page.evaluate(async () => {
      const w = window as unknown as { __mobileBudgetLcp?: number[]; __mobileBudgetLcpSupported?: boolean; __mobileBudgetLcpDetails?: LcpTimingDetails };
      const lcpSupported = Boolean(w.__mobileBudgetLcpSupported);
      const lcp: number = w.__mobileBudgetLcp?.length ? w.__mobileBudgetLcp[w.__mobileBudgetLcp.length - 1] : 0;
      // One navigation and one matching resource explain which phase was slow.
      // These reads add no requests or waits and cannot change the budget result.
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const details = w.__mobileBudgetLcpDetails;
      const resource = details?.url
        ? performance.getEntriesByName(details.url, 'resource').slice(-1)[0] as PerformanceResourceTiming | undefined
        : undefined;
      const resourceDetailsAvailable = !!resource && resource.requestStart > 0;
      const crossOrigin = !!details?.url && new URL(details.url, location.href).origin !== location.origin;
      const numberOrNull = (value: number | undefined | null) =>
        typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
      const timings = {
        navigation: navigation ? {
          responseStartMs: numberOrNull(navigation.responseStart),
          responseEndMs: numberOrNull(navigation.responseEnd),
          domContentLoadedMs: numberOrNull(navigation.domContentLoadedEventEnd),
          loadEventEndMs: numberOrNull(navigation.loadEventEnd),
        } : null,
        lcpLoadTimeMs: numberOrNull(details?.loadTime),
        lcpRenderTimeMs: numberOrNull(details?.renderTime),
        renderTiming: details?.renderTime ? 'available'
          : (crossOrigin ? 'unavailable_or_cross_origin_restricted' : 'unavailable'),
        resource: resource ? {
          timingAccess: resourceDetailsAvailable ? 'available'
            : (crossOrigin ? 'cross_origin_details_unavailable' : 'details_unavailable'),
          startTimeMs: numberOrNull(resource.startTime),
          responseEndMs: numberOrNull(resource.responseEnd),
          durationMs: numberOrNull(resource.duration),
          requestStartMs: resourceDetailsAvailable ? numberOrNull(resource.requestStart) : null,
          responseStartMs: resourceDetailsAvailable ? numberOrNull(resource.responseStart) : null,
          transferBytes: resourceDetailsAvailable ? numberOrNull(resource.transferSize) : null,
          encodedBodyBytes: resourceDetailsAvailable ? numberOrNull(resource.encodedBodySize) : null,
          decodedBodyBytes: resourceDetailsAvailable ? numberOrNull(resource.decodedBodySize) : null,
        } : null,
        resourceStatus: resource ? 'recorded' : (details?.url ? 'not_recorded' : 'not_an_image'),
      };
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      let smallText = 0;
      const smallTextNodes: string[] = [];
      let tinyTargets = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set<Element>();
      while (walker.nextNode()) {
        const el = walker.currentNode.parentElement;
        if (!el || seen.has(el) || !walker.currentNode.textContent?.trim()) continue;
        seen.add(el);
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        // The approved header is artwork scaled to the viewport; its badge
        // digits are pinned by global-header-approved.test.mjs, not here.
        if (el.closest('.approved-global-header, [data-artwork]')) continue;
        if (parseFloat(cs.fontSize) < 12 && !el.closest('[data-allow-small]')) {
          smallText += 1;
          if (smallTextNodes.length < 8) smallTextNodes.push(`${cs.fontSize} <${el.tagName.toLowerCase()} class="${String(el.getAttribute('class') || '').slice(0, 60)}"> "${(walker.currentNode.textContent || '').trim().slice(0, 40)}"`);
        }
      }
      for (const el of Array.from(document.querySelectorAll('button, a[role="button"], [role="button"]'))) {
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (el.closest('.approved-global-header, [data-artwork]')) continue; // artwork hit regions are measured by their own test
        // A paint grid (Preflop Charts' 13x13 range matrix, mobile phase 2) is
        // ONE control with 169 states, the way a colour picker or a slider is
        // one control: the player drags across it, and a 44px cell would make
        // it 628px wide at 375px. Its cells are role="gridcell", not buttons,
        // so they never reach this loop; the attribute is here so a future
        // control inside such a grid is judged the same way. The grid itself
        // is measured for overflow above like everything else.
        if (el.closest('[data-allow-small-target]')) continue;
        if (r.width < 44 || r.height < 44) tinyTargets += 1;
      }
      const lcpElement = (w as unknown as { __mobileBudgetLcpWho?: string }).__mobileBudgetLcpWho || '';
      const headerRemovals = (w as unknown as { __mobileBudgetHeaderRemovals?: { removed: number } }).__mobileBudgetHeaderRemovals?.removed ?? -1;
      const headers = document.querySelectorAll('header.approved-global-header').length;
      const headerTargets = Array.from(document.querySelectorAll('header.approved-global-header .sp-header-button')).map((el) => {
        const rect = el.getBoundingClientRect();
        const frame = el.closest('.sp-header-frame')!;
        const frameRect = frame.getBoundingClientRect();
        return {
          name: el.getAttribute('aria-label'), width: rect.width, height: rect.height,
          left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
          centerY: rect.top + rect.height / 2,
          frameCenterY: frameRect.top + frameRect.height / 2,
          frameTop: frameRect.top, frameBottom: frameRect.bottom,
        };
      });
      const lcpImagePath = details?.url ? new URL(details.url, location.href).pathname : null;
      return { lcp, lcpSupported, lcpImagePath, timings, overflow, smallText, tinyTargets, smallTextNodes, lcpElement, headerRemovals, headers, headerTargets };
    });

    await Promise.all(scriptMeasurements);
    const transfer = partitionTransferScripts(scripts, metaPixelRules);
    const jsBytes = transfer.firstPartyBytes;
    const jsKb = Math.round(jsBytes / 1024);
    const metaPixelKb = transfer.metaPixelBytes / 1024;

    if (route === '/hub/poker-near-me') {
      assertPnmMobileBudget({ jsBytes, lcpMs: metrics.lcp, scriptCount: scripts.length, unmeasuredScripts, overflow: metrics.overflow }, budget);
    }

    test.info().annotations.push({ type: 'budget', description: JSON.stringify({ route, jsKb, metaPixelKb: Math.round(metaPixelKb), ...metrics, headerPngRequests: headerPngRequests.length }) });
    // One line per route on every run, pass or fail, so the job log shows how
    // much headroom each root has left before a change pushes it over.
    console.log(`[mobile-budget] ${route} js ${jsKb}/${budget.jsKb}KB (${Math.round((jsKb / budget.jsKb) * 100)}%) meta-pixel ${metaPixelKb.toFixed(1)}/${metaPixelAllowanceKb}KB lcp ${Math.round(metrics.lcp)}/${budget.lcpMs}ms (${Math.round((metrics.lcp / budget.lcpMs) * 100)}%)`);
    console.log(`[mobile-budget-timing] ${route} ${metrics.lcpElement} ${JSON.stringify(metrics.timings)}`);
    if (jsKb >= budget.jsKb * 0.9) {
      // Within a tenth of the budget: name the five heaviest first-party scripts now, before it fails.
      for (const s of [...transfer.firstParty].sort((x, y) => (y.bytes || 0) - (x.bytes || 0)).slice(0, 5)) {
        console.log(`[mobile-budget]   ${route} ${((s.bytes || 0) / 1024).toFixed(1)}KB ${s.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '')}`);
      }
    }

    expect(headerPngRequests, `${route} downloaded the desktop header PNG fallback`).toEqual([]);
    expect(metrics.headerRemovals, `${route} removed and rebuilt the global header after it was parsed`).toBe(0);
    for (const [index, target] of metrics.headerTargets.entries()) {
      // November 30: the owner requires every header action on the same row
      // as the wordmark. Compact phone widths retain 44px vertical targets;
      // unrelated page controls keep the unchanged 44px by 44px budget.
      expect(target.width, `${route} header ${target.name} width`).toBeGreaterThanOrEqual(24);
      expect(target.height, `${route} header ${target.name} height`).toBeGreaterThanOrEqual(44);
      expect(target.left, `${route} header ${target.name} left edge`).toBeGreaterThanOrEqual(0);
      expect(target.right, `${route} header ${target.name} right edge`).toBeLessThanOrEqual(375);
      expect(target.top, `${route} header ${target.name} top edge`).toBeGreaterThanOrEqual(target.frameTop);
      expect(target.bottom, `${route} header ${target.name} bottom edge`).toBeLessThanOrEqual(target.frameBottom);
      expect(Math.abs(target.centerY - target.frameCenterY), `${route} header ${target.name} moved to a second row`).toBeLessThan(1);
      if (index > 0) {
        expect(metrics.headerTargets[index - 1].right, `${route} adjacent header targets overlap`).toBeLessThanOrEqual(target.left + 0.5);
      }
    }

    expect(metrics.overflow, `${route} scrolls sideways by ${metrics.overflow}px`).toBeLessThanOrEqual(0);
    assertMetaPixelWithinAllowance(transfer.metaPixelBytes, metaPixelAllowanceKb, `${route} Meta pixel`);
    // A miss names the heaviest first-party scripts, so the log says what to cut.
    const heaviest = [...transfer.firstParty].sort((x, y) => (y.bytes || 0) - (x.bytes || 0)).slice(0, 15)
      .map((s) => `${((s.bytes || 0) / 1024).toFixed(1)}KB ${s.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '')}`).join('\n  ');
    expect(jsKb, `${route} ships ${jsKb}KB of first-party JS (budget ${budget.jsKb}KB); heaviest:\n  ${heaviest}`).toBeLessThanOrEqual(budget.jsKb);
    expect(metrics.lcpSupported, `${route} ran in a browser without Largest Contentful Paint`).toBe(true);
    expect(metrics.lcp, `${route} never reported a Largest Contentful Paint`).toBeGreaterThan(0);
    if (requiredLcpImage) {
      expect(metrics.lcpImagePath, `${route} must measure the Range artwork, not an earlier footer paint`).toBe(requiredLcpImage);
    }
    expect(metrics.lcp, `${route} LCP ${Math.round(metrics.lcp)}ms (budget ${budget.lcpMs}ms); last LCP element ${metrics.lcpElement}; timings ${JSON.stringify(metrics.timings)}`).toBeLessThanOrEqual(budget.lcpMs);
    if (budget.converted) {
      expect(metrics.smallText, `${route} renders ${metrics.smallText} text nodes under 12px: ${metrics.smallTextNodes.join('; ')}`).toBe(0);
      expect(metrics.tinyTargets, `${route} has ${metrics.tinyTargets} tap targets under 44px`).toBe(0);
    }
  });
}

// The approved presentation is shared by two live header owners. Exercise its
// actual React markup in both membership states without a synthetic login.
test('approved header keeps labels, badges and artwork inside one row at phone and desktop widths', async ({ page, baseURL }) => {
  // Two membership states at every phone size and on both sides of the
  // compact-target and former stacking breakpoints, with a capture for each.
  test.setTimeout(90_000);
  const noop = () => undefined;
  // Start at the server origin. Some WebKit builds reject the image
  // requests from about:blank despite a base tag in the document.
  const fixture = new URL('/__header_geometry__', baseURL || process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3000').href;
  await page.route(fixture, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(fixture);
  for (const width of [320, 360, 375, 390, 430, 498, 599, 600, 768, 810, 840, 841, 896, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 500 });
    for (const isVip of [false, true]) {
      const markup = renderToStaticMarkup(React.createElement(ApprovedHeaderSurface, {
        menuProps: { 'aria-label': 'Open Menu' },
        onBack: noop, onHub: noop, onProfile: noop, onWallet: noop,
        onVip: noop, onMessages: noop, onNotifications: noop,
        avatarSrc: '/images/global-header/header-default-avatar-192.62d36efb33.png',
        isVip, unreadCount: 100, notificationCount: 100,
      }));
      await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${baseURL || process.env.NEXT_PUBLIC_BASE_URL || 'http://127.0.0.1:3000'}"><style>body{margin:0;background:#000}</style></head><body>${markup}</body></html>`, { waitUntil: 'networkidle' });
      await page.locator('.sp-header-avatar').evaluate((image: HTMLImageElement) => image.decode());
      const actions = page.locator('.sp-header-actions');
      await expect(actions.locator('button')).toHaveCount(isVip ? 5 : 4);
      const names = isVip ? [width < 600 ? 'Me' : 'Profile', 'Wallet', 'VIP'] : ['Profile', 'Wallet'];
      await expect(page.locator('.sp-header-caption:visible, .sp-header-short-name:visible'))
        .toHaveText(['Menu', ...names, 'Inbox', 'Alerts']);
      await expect(actions.locator('.sp-header-badge')).toHaveText(['99+', '99+']);
      const geometry = await page.locator('.sp-header-frame').evaluate((frame) => {
        const bounds = (element: Element) => {
          const rect = element.getBoundingClientRect();
          return {
            width: rect.width, height: rect.height, left: rect.left, right: rect.right,
            top: rect.top, bottom: rect.bottom, centerY: rect.top + rect.height / 2,
          };
        };
        const rect = bounds(frame);
        const brand = bounds(frame.querySelector('.sp-header-brand')!);
        const avatar = frame.querySelector('.sp-header-avatar-slot')!;
        const photo = avatar.getBoundingClientRect();
        const buttons = Array.from(frame.querySelectorAll('button')).map((button) => {
          const art = button.querySelector('.sp-header-nav-art, .sp-header-avatar-slot, .sp-header-icon')!;
          const text = Array.from(button.querySelectorAll('.sp-header-caption, .sp-header-short-name, .sp-header-badge'))
            .map(node => ({ ...bounds(node), badge: node.classList.contains('sp-header-badge'), text: node.textContent }))
            .filter(box => box.width > 0);
          return { ...bounds(button), name: button.getAttribute('aria-label'), art: bounds(art), text };
        });
        return {
          ...rect, brand, wordmark: bounds(frame.querySelector('.sp-header-brand-art')!), avatarBorder: getComputedStyle(avatar).borderTopWidth,
          photoWidth: photo.width, photoHeight: photo.height, buttons,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const state = `${width}px ${isVip ? 'VIP' : 'standard'}`;
      expect(geometry.width).toBe(width);
      expect(Math.abs(geometry.height - Math.min(112, Math.max(68, width * 0.084)))).toBeLessThan(1);
      if (width < 600) {
        // Owner (2026-12-21): hide the middle Smarter.Poker wordmark on mobile.
        expect(geometry.brand.width, `${state} wordmark must be hidden on mobile`).toBe(0);
        expect(geometry.brand.height, `${state} wordmark must be hidden on mobile`).toBe(0);
      } else {
        expect(Math.abs((geometry.brand.left + geometry.brand.right) / 2 - width / 2)).toBeLessThan(1);
        expect(geometry.wordmark.top, state).toBeGreaterThanOrEqual(geometry.brand.top - 0.5);
        expect(geometry.wordmark.bottom, state).toBeLessThanOrEqual(geometry.brand.bottom + 0.5);
        expect(Math.abs(geometry.brand.centerY - geometry.centerY), `${state} wordmark is vertically off-center`).toBeLessThan(1);
      }
      expect(geometry.overflow, `${state} header causes sideways scrolling`).toBe(0);
      expect(geometry.avatarBorder).toBe('1px');
      expect(Math.abs(geometry.photoWidth - geometry.photoHeight)).toBeLessThan(0.5);
      expect(geometry.buttons).toHaveLength(isVip ? 8 : 7);
      for (const button of geometry.buttons) {
        expect(button.width, `${state} ${button.name} target width`).toBeGreaterThanOrEqual(width < 600 ? 24 : 44);
        expect(button.height, `${state} ${button.name} target height`).toBeGreaterThanOrEqual(44);
        expect(button.left, `${state} ${button.name} left edge`).toBeGreaterThanOrEqual(geometry.left);
        expect(button.right, `${state} ${button.name} right edge`).toBeLessThanOrEqual(geometry.right);
        expect(button.top, `${state} ${button.name} top edge`).toBeGreaterThanOrEqual(geometry.top);
        expect(button.bottom, `${state} ${button.name} bottom edge`).toBeLessThanOrEqual(geometry.bottom);
        expect(Math.abs(button.centerY - geometry.centerY), `${state} ${button.name} moved to a second row`).toBeLessThan(1);
        for (const text of button.text) {
          const key = state + ' ' + button.name + ' ' + text.text;
          expect(text.left, key + ' left edge').toBeGreaterThanOrEqual(button.left - 0.5);
          expect(text.right, key + ' right edge').toBeLessThanOrEqual(button.right + 0.5);
          expect(text.top, key + ' top edge').toBeGreaterThanOrEqual(button.top - 0.5);
          expect(text.bottom, key + ' bottom edge').toBeLessThanOrEqual(button.bottom + 0.5);
          if (!text.badge) {
            expect(button.name).toContain(text.text);
            expect(text.top, key + ' overlaps artwork').toBeGreaterThanOrEqual(button.art.bottom - 0.5);
          }
        }
        expect(button.art.width, `${state} ${button.name} artwork disappeared`).toBeGreaterThan(0);
        expect(button.art.height, `${state} ${button.name} artwork disappeared`).toBeGreaterThan(0);
        expect(button.art.left, `${state} ${button.name} artwork escapes its target`).toBeGreaterThanOrEqual(button.left - 0.5);
        expect(button.art.right, `${state} ${button.name} artwork escapes its target`).toBeLessThanOrEqual(button.right + 0.5);
        expect(button.art.top, `${state} ${button.name} artwork escapes its target`).toBeGreaterThanOrEqual(button.top - 0.5);
        expect(button.art.bottom, `${state} ${button.name} artwork escapes its target`).toBeLessThanOrEqual(button.bottom + 0.5);
      }
      if (width < 600) {
        // Owner (2026-12-21): Back and Hub must sit vertically even with the right-side icons on mobile.
        const rightIconCenterY = geometry.buttons[3].art.centerY;
        expect(Math.abs(geometry.buttons[1].art.centerY - rightIconCenterY), `${state} Back button vertically misaligned with right icons`).toBeLessThan(1.5);
        expect(Math.abs(geometry.buttons[2].art.centerY - rightIconCenterY), `${state} Hub button vertically misaligned with right icons`).toBeLessThan(1.5);
      }
      // Keep the wordmark between the left controls and the profile on desktop;
      // on mobile the wordmark is hidden so check button ordering directly.
      const orderedRegions = width < 600
        ? geometry.buttons
        : [...geometry.buttons.slice(0, 3), geometry.brand, ...geometry.buttons.slice(3)];
      for (let index = 1; index < orderedRegions.length; index += 1) {
        expect(orderedRegions[index - 1].right, `${state} adjacent header controls or wordmark overlap`).toBeLessThanOrEqual(orderedRegions[index].left + 0.5);
      }
      await test.info().attach(`approved-header-${width}-${isVip ? 'vip' : 'standard'}`, {
        body: await page.locator('.sp-header-frame').screenshot(), contentType: 'image/png',
      });
    }
  }
});
