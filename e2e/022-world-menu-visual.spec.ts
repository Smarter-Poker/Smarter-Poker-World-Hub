import { expect, test, type Locator, type Page } from '@playwright/test';
import { WORLD_MENU_VISUAL_CASES, expectStillInWorld, type WorldMenuVisualCase } from './fixtures/world-menu-cases';

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'serial', timeout: 90_000 });

async function openMenu(page: Page, world: WorldMenuVisualCase) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (world.id === 'news') {
    await page.addInitScript(() => window.sessionStorage.setItem('news-intro-seen', 'true'));
  }
  await page.goto(world.path, { waitUntil: 'domcontentloaded' });
  await expectStillInWorld(page, world);
  await page.evaluate(() => document.fonts.ready);
  const trigger = page.locator('[data-world-menu-trigger]');
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toHaveAttribute('data-menu-symbol', 'hamburger');
  const drawer = page.locator(`[data-world-command-menu="${world.id}"]:visible`);
  // Click once and give the drawer time to open before clicking again. The
  // drawer loads its code on first open; the old loop clicked on every poll,
  // so on a slow runner the second click landed while the drawer was still
  // opening and closed it, and the case timed out (2026-12-21, Poker News, on
  // three unrelated pull requests). A trigger click toggles, so it is only
  // repeated after a full wait in which the drawer did not appear.
  for (let attempt = 1; attempt <= 3 && !(await drawer.count()); attempt += 1) {
    const currentTrigger = page.locator('[data-world-menu-trigger]:visible').first();
    if (await currentTrigger.count()) await currentTrigger.click();
    await drawer.first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
  }
  await expect(drawer).toHaveCount(1);
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveAttribute('data-world-menu-scheme', world.scheme);
  await expect(drawer).toHaveAttribute('data-world-menu-texture', world.texture);
  await expect(drawer.locator(`[data-world-primary-commands="${world.id}"] .sp-grid-tile`)).toHaveCount(6);
  // The drawer wears its own world scheme, never the host page's skin. On
  // 2026-11-27 the Training page's chrome polish (#3178) reached into the
  // drawer it hosts and painted the current tile cobalt with chrome rims, and
  // the 0.15 pixel tolerance absorbed it for three weeks. The current tile's
  // rim must come from the drawer's own accent rule (Poker Near Me and Social
  // Media carry their own approved tile skins and are compared by pixels).
  if (world.id !== 'poker-near-me' && world.id !== 'social-media') {
    const currentTile = await drawer.evaluate((element) => {
      const tile = element.querySelector('[data-world-primary-commands] .sp-grid-tile[aria-current="page"]');
      if (!tile) return null;
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;border:1px solid color-mix(in srgb, var(--world-accent, #2e9bff) 74%, #dbe9f5);';
      element.appendChild(probe);
      const expected = getComputedStyle(probe).borderTopColor;
      probe.remove();
      const style = getComputedStyle(tile);
      return { expected, actual: style.borderTopColor, width: style.borderTopWidth };
    });
    if (currentTile) {
      expect(currentTile.actual, `${world.label}: the current command tile is painted by the host page, not the drawer`).toBe(currentTile.expected);
      expect(currentTile.width, `${world.label}: the current command tile has a host page rim`).toBe('1px');
    }
  }
  // The open drawer is a modal: it must paint above the portaled global
  // header, the guest bar and the footer. A page wrapper that creates a
  // stacking context (the Training route shell is isolated) caps every
  // descendant at the wrapper's own level, so compare the layers where the
  // two elements' stacking paths diverge (Video Library's header area at z 40
  // trapped it too).
  // A pixel snapshot alone missed this: the header and guest bar covered the
  // Training drawer's title and close controls for days while the ratio
  // stayed under its tolerance at 1440px.
  const layers = await drawer.evaluate((element) => {
    // Stacking contexts from the outermost (under <body>) to the node itself.
    const chain = (node: Element) => {
      const contexts: Array<{ element: Element; z: number }> = [];
      for (let current: Element | null = node; current && current !== document.body && current !== document.documentElement; current = current.parentElement) {
        const style = getComputedStyle(current);
        const creates = (style.position !== 'static' && style.zIndex !== 'auto')
          || style.position === 'fixed' || style.position === 'sticky'
          || style.isolation === 'isolate' || style.transform !== 'none'
          || style.filter !== 'none' || Number(style.opacity) < 1;
        if (creates) contexts.unshift({ element: current, z: style.zIndex === 'auto' ? 0 : Number(style.zIndex) });
      }
      return contexts;
    };
    // Paint order between two nodes is decided by the first stacking contexts
    // on their chains that differ, inside the context they share.
    const compare = (other: Element | null) => {
      if (!other) return null;
      const a = chain(element);
      const b = chain(other);
      let i = 0;
      while (i < a.length && i < b.length && a[i].element === b[i].element) i += 1;
      return { drawer: a[i]?.z ?? 0, other: b[i]?.z ?? 0 };
    };
    return {
      header: compare(document.querySelector('.approved-global-header')),
      guestBar: compare(document.querySelector('[data-testid="guest-conversion-bar"]')),
    };
  });
  if (layers.header) expect(layers.header.drawer, `${world.label} drawer paints under the global header`).toBeGreaterThan(layers.header.other);
  if (layers.guestBar) expect(layers.guestBar.drawer, `${world.label} drawer paints under the guest bar`).toBeGreaterThan(layers.guestBar.other);
  await page.addStyleTag({
    content: '*,*::before,*::after{animation:none!important;caret-color:transparent!important;font-family:Arial,sans-serif!important;}',
  });
  return drawer;
}

async function expectDrawerSnapshot(
  page: Page,
  drawer: Locator,
  name: string,
  size: { width: number; height: number },
) {
  const rect = await drawer.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  });
  expect(Math.abs(rect.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(rect.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(rect.width - size.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(rect.height - size.height)).toBeLessThanOrEqual(1);

  // Capture the already-verified drawer pixels directly. Locator screenshots
  // wait for the host page to become stable before they rasterize, so a heavy
  // route hydrating behind the fixed drawer can time out despite an unchanged
  // command surface.
  // An unrelated background API failure may raise the global app notice while
  // a data-heavy world hydrates. Keep this drawer snapshot deterministic.
  const dismissErrorNotice = page.getByRole('button', { name: 'Dismiss Error Notice' });
  if (await dismissErrorNotice.isVisible().catch(() => false)) {
    await dismissErrorNotice.click();
  }
  // The Sign Up For VIP row is decided per account by the server (visitor,
  // intro, regular, member...) and arrives after the drawer opens, so its
  // pixels cannot be a fixed reference. It is pinned by its own laws
  // (__tests__/sign-up-for-vip-is-the-top-menu-setting.law.test.mjs) and the
  // nightly live check. When it joined every drawer on 2026-12-17 (#4257) the
  // Training reference went red on main for every pull request; this keeps
  // the drawer's theme reference about the theme; where the row sits is
  // pinned by that law.
  const pixels = await page.screenshot({
    animations: 'disabled',
    caret: 'hide',
    style: '[data-menu-top="vip-signup"]{display:none!important}',
    clip: { x: 0, y: 0, width: size.width, height: size.height },
    timeout: 20_000,
  });
  expect(pixels).toMatchSnapshot(name, {
    threshold: 0.3,
    maxDiffPixelRatio: 0.15,
  });
}

for (const world of WORLD_MENU_VISUAL_CASES) {
  test(`${world.label} premium drawer matches desktop and mobile references`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    let drawer = await openMenu(page, world);
    expect(page.viewportSize()).toEqual({ width: 1440, height: 900 });
    expect(await page.evaluate(() => matchMedia('(max-height: 620px)').matches)).toBe(false);
    const desktopContract = await drawer.evaluate((element) => {
      const style = getComputedStyle(element);
      const deck = element.querySelector('[data-world-primary-commands]');
      return {
        accent: style.getPropertyValue('--world-accent').trim().toLowerCase(),
        canvas: style.getPropertyValue('--world-canvas').trim(),
        panel: style.getPropertyValue('--world-panel').trim(),
        tile: style.getPropertyValue('--world-tile').trim(),
        activeTile: style.getPropertyValue('--world-tile-active').trim(),
        border: style.getPropertyValue('--world-border').trim(),
        text: style.getPropertyValue('--world-text').trim(),
        muted: style.getPropertyValue('--world-muted').trim(),
        columns: deck ? getComputedStyle(deck).gridTemplateColumns.split(' ').length : 0,
      };
    });
    expect(desktopContract.accent).toBe(world.accent.toLowerCase());
    expect(desktopContract.columns).toBe(2);
    for (const [name, value] of Object.entries(desktopContract)) {
      if (name !== 'columns') expect(value, `${world.label} has an empty ${name} token`).not.toBe('');
    }
    await expectDrawerSnapshot(page, drawer, `${world.id}-desktop.png`, {
      width: 400,
      height: 900,
    });

    await page.setViewportSize({ width: 320, height: 568 });
    drawer = await openMenu(page, world);
    expect(page.viewportSize()).toEqual({ width: 320, height: 568 });
    await expect(drawer).toHaveAttribute(
      'data-responsive-composition',
      world.id === 'social-media' ? 'preserved' : 'adaptive'
    );
    const mobileContract = await drawer.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const controls = Array.from(element.querySelectorAll(
        '.sp-command-utility-button, [data-world-primary-commands] .sp-grid-tile'
      ));
      const boxes = controls.map((control) => control.getBoundingClientRect());
      return {
        width: rect.width,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        horizontalOverflow: element.scrollWidth - element.clientWidth,
        documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        minControlWidth: Math.min(...boxes.map((box) => box.width)),
        minControlHeight: Math.min(...boxes.map((box) => box.height)),
      };
    });
    expect(mobileContract.width).toBeLessThanOrEqual(mobileContract.viewportWidth + 1);
    expect(Math.abs(mobileContract.height - mobileContract.viewportHeight)).toBeLessThanOrEqual(1);
    expect(mobileContract.horizontalOverflow).toBeLessThanOrEqual(1);
    expect(mobileContract.documentOverflow).toBeLessThanOrEqual(1);
    expect(mobileContract.minControlWidth).toBeGreaterThanOrEqual(44);
    expect(mobileContract.minControlHeight).toBeGreaterThanOrEqual(44);

    if (world.id === 'social-media') {
      await expect(drawer).toHaveAttribute('data-menu-finish', 'navy');
      const socialTiles = await drawer.locator('.sp-grid-tile').evaluateAll((tiles) =>
        tiles.map((tile) => {
          const style = getComputedStyle(tile);
          return {
            gradient: style.backgroundImage.includes('linear-gradient'),
            rim: style.borderTopWidth, depth: style.boxShadow.includes('inset'),
            color: style.color,
          };
        })
      );
      for (const tile of socialTiles) {
        expect(tile).toEqual({ gradient: true, rim: '1px', depth: true, color: 'rgb(244, 248, 255)' });
      }
    }
    await expectDrawerSnapshot(page, drawer, `${world.id}-mobile.png`, {
      width: 320,
      height: 568,
    });

    // Exercise the bottom only after capturing the deterministic entrance.
    // The atomic query tolerates legitimate secondary-action rerenders without
    // holding a stale child element in Chromium or WebKit.
    await expect.poll(() => drawer.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      const actions = element.querySelectorAll('a[href], button:not([disabled])');
      const lastAction = actions.item(actions.length - 1);
      if (!lastAction) return false;
      const box = lastAction.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= window.innerHeight;
    })).toBe(true);
  });
}
