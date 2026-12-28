import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

// This file plants a fabricated session. Keep it off live Supabase Realtime.
test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
});

const AXE_PATH = require.resolve('axe-core/axe.min.js');
const COPY_AUDIT_CLUB_ID = '00000000-0000-4000-8000-000000000093';
const COPY_AUDIT_CLUB_ITEM_ID = '00000000-0000-4000-8000-000000000094';
const COPY_AUDIT_CARD_QUOTE = {
  packageId: 'phase-audit',
  quantity: 1,
  unitPriceCents: 1500,
  baseDiamonds: 1500,
  bonusDiamonds: 0,
  cardCharge: 15,
  cardChargeCents: 1500,
  diamondsPurchased: 1500,
  diamondPurchaseBalance: 3500,
  diamondShortfall: 0,
  cardPurchaseBalance: 5000,
} as const;

const PAGE1_DIAMOND_PACKAGES = [
  { id: 'micro', name: 'Micro', diamonds: 100, bonus: 0, price: 1, priceCents: 100, popular: false, hasDiscount: false },
  { id: 'small', name: 'Small', diamonds: 500, bonus: 0, price: 5, priceCents: 500, popular: false, hasDiscount: false },
  { id: 'medium', name: 'Medium', diamonds: 1000, bonus: 0, price: 10, priceCents: 1000, popular: false, hasDiscount: false },
  { id: 'standard', name: 'Standard', diamonds: 2500, bonus: 0, price: 25, priceCents: 2500, popular: true, hasDiscount: false },
  { id: 'large', name: 'Large', diamonds: 5000, bonus: 0, price: 50, priceCents: 5000, popular: false, hasDiscount: false },
  { id: 'value', name: 'Value', diamonds: 10000, bonus: 500, price: 100, priceCents: 10000, popular: false, hasDiscount: true },
  { id: 'premium', name: 'Premium', diamonds: 25000, bonus: 1250, price: 250, priceCents: 25000, popular: false, hasDiscount: true },
  { id: 'whale', name: 'Whale', diamonds: 50000, bonus: 2500, price: 500, priceCents: 50000, popular: false, hasDiscount: true },
].map((pkg) => ({ ...pkg, cardCheckoutReady: true, diamondCheckoutReady: false }));

const ROUTES = [
  { path: '/hub/diamond-store', title: 'Diamond Store: Smarter.Poker', heading: 'Play At Your Own Altitude.', hero: 'diamond-vault-hero.webp' },
  { path: '/hub/vip-membership', title: 'VIP Membership: Smarter.Poker', heading: 'VIP Membership', hero: 'vip-hero.webp' },
  { path: '/hub/merch-store', title: 'Merch Store: Smarter.Poker', heading: 'Built For The Long Session.', hero: 'merch-hero.webp' },
  { path: '/hub/smarter-rewards', title: 'Smarter Rewards: Smarter.Poker', heading: 'Make Every Hand Count.', hero: 'rewards-hero.webp' },
  { path: '/hub/club-shop', title: 'Club Shop: Smarter.Poker', heading: 'Your Game. Your Rules.', hero: 'club-shop-hero.webp' },
] as const;

const MARKETPLACE_COPY_ROUTES = [
  '/hub/diamond-store',
  '/hub/diamond-store/cart',
  '/hub/diamond-store/orders',
  '/hub/diamond-store/orders/phase-2-proof?source=merchandise',
  '/hub/diamond-store/wishlist',
  '/hub/vip-membership',
  '/hub/vip-membership/compare',
  '/hub/vip-membership/manage',
  '/hub/merch-store',
  '/hub/merch-store/signature-hoodie-black-white',
  '/hub/merch-store/fulfillment',
  '/hub/smarter-rewards',
  '/hub/smarter-rewards/daily_login',
  '/hub/club-shop',
  `/hub/club-shop/${COPY_AUDIT_CLUB_ITEM_ID}?clubId=${COPY_AUDIT_CLUB_ID}`,
] as const;

async function expectMarketplaceCopyStrategy(main: Locator, path: string) {
  await expect.poll(
    () => main.getAttribute('data-title-case-strategy'),
    { message: `${path} should render inside a Marketplace copy boundary` },
  ).toMatch(/^(?:css|normalized)$/);
  if ((await main.getAttribute('data-title-case-strategy')) === 'css') {
    await expect.poll(
      () => main.evaluate((element) => getComputedStyle(element).textTransform),
      { message: `${path} should inherit the CSS Title Case strategy` },
    ).toBe('capitalize');
  }
}

async function installMarketplaceAuditSession(page: Page) {
  // Private cart, order, wishlist, and membership routes need the same
  // deterministic local session so audits reach their rendered Marketplace
  // surfaces instead of stopping at the expected authentication boundary.
  await page.addInitScript(() => {
    const user = {
      id: '00000000-0000-4000-8000-000000000022',
      email: 'phase22-copy@example.test',
      role: 'authenticated',
    };
    window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
      access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMjIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDB9.phase22signature',
      refresh_token: 'phase-22-copy-refresh',
      expires_at: 4102444800,
      expires_in: 2147483647,
      token_type: 'bearer',
      user,
    }));
  });

  // Club Shop detail is owner-scoped. Supply a deterministic item so the
  // audits exercise the complete subpage instead of a not-found boundary.
  const fulfillAuditClub = async (route: Route) => {
    const requestUrl = new URL(route.request().url());
    const requestedClubId = requestUrl.searchParams.get('clubId');
    const requestedItemId = requestUrl.searchParams.get('itemId');
    if ((requestedClubId && requestedClubId !== COPY_AUDIT_CLUB_ID)
      || (requestedItemId && requestedItemId !== COPY_AUDIT_CLUB_ITEM_ID)) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        accountId: '00000000-0000-4000-8000-000000000022',
        clubId: COPY_AUDIT_CLUB_ID,
        balance: 5000,
        role: 'owner',
        purchases: [],
        items: [{
          id: COPY_AUDIT_CLUB_ITEM_ID,
          name: 'Verified Club Detail',
          description: 'Every Dynamic Word Follows The Marketplace Copy Contract',
          price: 1500,
          effective_price: 1500,
          list_price: 1500,
          category: 'Time Banks',
          item_type: 'time_bank',
          grant_spec: { type: 'time_bank', qty: 1 },
          stackable: true,
          available: true,
          availability_reason: null,
          card_checkout_available: true,
          card_checkout_reason: null,
          on_sale: false,
          purchase_count: 0,
          my_purchase_count: 0,
          card_quote: COPY_AUDIT_CARD_QUOTE,
        }],
      }),
    });
  };
  // The root Club Shop resolves a preferred membership without a query;
  // detail pages then request the exact club/item pair with a query.
  await page.route('**/api/club-arena/marketplace-items', fulfillAuditClub);
  await page.route('**/api/club-arena/marketplace-items?*', fulfillAuditClub);
}

test.describe('5. Storefront Routes And Design Contract', () => {
  test('raw HTML owns route metadata and primary content before hydration', async ({ request }) => {
    for (const route of ROUTES) {
      const response = await request.get(route.path);
      expect(response.status()).toBeLessThan(400);
      const html = await response.text();
      // Next.js annotates page-owned head tags with data-next-head in exported
      // HTML, so assert the title content without requiring a tag with no
      // framework attributes.
      expect(html).toContain(`${route.title}</title>`);
      expect(html).toContain(`rel="canonical" href="https://smarter.poker${route.path}"`);
      expect(html).toContain(route.heading);
      expect(html).toContain(route.hero);
      expect(html).toContain('data-marketplace-header-reserve="true"');
    }
  });

  for (const route of ROUTES) {
    test(`${route.path} owns its route, metadata, hero, and responsive canvas`, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on('console', (message) => {
        const text = message.text();
        // Chromium reports expected anonymous 400/401 resource responses as
        // console errors without a URL. Keep this assertion focused on
        // actionable JavaScript errors; HTTP behavior has separate checks.
        // Local optimized builds also run without production Supabase secrets;
        // Vercel supplies them for preview and production deployments.
        const isLocalMissingEnv = text.startsWith('[ANTIGRAVITY] Required env vars are NOT set:');
        if (
          message.type() === 'error' &&
          !text.startsWith('Failed to load resource:') &&
          !isLocalMissingEnv
        ) {
          consoleErrors.push(text);
        }
      });

      const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBeLessThan(400);
      await expect(page).toHaveTitle(route.title);
      await expect(page.getByRole('heading', { level: 1, name: route.heading })).toHaveCount(1);
      const canonicals = page.locator('link[rel="canonical"]');
      // _app and the page both emit this tag; every emitted value must agree.
      await expect(canonicals.first()).toHaveAttribute('href', `https://smarter.poker${route.path}`);
      for (const canonical of await canonicals.all()) {
        await expect(canonical).toHaveAttribute('href', `https://smarter.poker${route.path}`);
      }
      // _document carries a site-wide fallback OG title for pages that do not
      // provide one. Verify this route's exact tag instead of relying on DOM
      // order between the page head and that shared fallback.
      await expect(
        page.locator(`meta[property="og:title"][content="${route.title}"]`),
      ).toHaveCount(1);
      await expect(page.locator(`link[rel="preload"][as="image"][href$="${route.hero}"]`)).toHaveCount(1);

      const widths = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        main: document.querySelector('main')?.scrollWidth || 0,
      }));
      expect(widths.document).toBeLessThanOrEqual(widths.viewport);
      expect(widths.body).toBeLessThanOrEqual(widths.viewport);
      expect(widths.main).toBeLessThanOrEqual(widths.viewport);

      const storeNav = page.getByRole('navigation', { name: 'Store Sections' });
      if (route.path === '/hub/vip-membership') {
        await expect(storeNav).toHaveCount(0);
        await expect(page.getByRole('navigation', { name: 'Marketplace Commerce' })).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'View In Marketplace' })).toHaveCount(0);
      } else {
        await expect(storeNav.getByRole('link')).toHaveCount(5);
        await expect(storeNav.getByRole('link', { name: /Current Page/ })).toHaveAttribute('aria-current', 'page');
        for (const link of await storeNav.getByRole('link').all()) {
          await expect(link).not.toHaveAttribute('target');
        }
      }
      expect(consoleErrors).toEqual([]);
    });
  }

  test('marketplace copy is title-cased and contains no banned long bars', async ({ page }) => {
    await installMarketplaceAuditSession(page);

    for (const path of MARKETPLACE_COPY_ROUTES) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const main = page.locator('main');
      await expect(main).toBeVisible();
      // Authenticated commerce pages briefly own a deliberately minimal
      // loading main while their local cart or ledger hydrates. Wait for the
      // real Marketplace shell before asserting either its CSS or normalized
      // copy contract. Identity-bearing subpages deliberately avoid blanket
      // CSS recasing so order ids, URLs, and user content stay exact.
      await expectMarketplaceCopyStrategy(main, path);
      expect(await main.innerText()).not.toMatch(/[\u2013\u2014]/u);
      expect(await page.title()).not.toMatch(/[\u2013\u2014]/u);
      await expect(main.locator('a[target="_blank"]')).toHaveCount(0);
    }
  });

  test('global header structure is identical across all five storefront routes', async ({ page }) => {
    const headerStructures: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      const header = page.locator('header').first();
      await expect(header).toBeVisible();
      headerStructures.push(await header.evaluate((element) => {
        // Profile, wallet and notification text hydrate asynchronously and are
        // supposed to change. Compare the actual navigation/control contract,
        // not volatile account copy captured at different network moments.
        const controls = Array.from(element.querySelectorAll('a, button, img')).map((node) => ({
          tag: node.tagName,
          href: node.getAttribute('href'),
          target: node.getAttribute('target'),
          type: node.getAttribute('type'),
          ariaLabel: node.getAttribute('aria-label'),
          title: node.getAttribute('title'),
          src: node.getAttribute('src'),
          alt: node.getAttribute('alt'),
        }));
        return JSON.stringify({
          tag: element.tagName,
          className: element.className,
          artwork: element.getAttribute('data-artwork'),
          controls,
        });
      }));
    }
    expect(new Set(headerStructures).size).toBe(1);
  });

  test('marketplace canvases have no serious automated WCAG A or AA violations', async ({ page }) => {
    test.setTimeout(180_000);
    await installMarketplaceAuditSession(page);
    for (const path of MARKETPLACE_COPY_ROUTES) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      const main = page.locator('main');
      await expect(main).toBeVisible();
      await expectMarketplaceCopyStrategy(main, path);
      await page.addScriptTag({ path: AXE_PATH });
      const violations = await page.evaluate(async () => {
        const axe = (window as typeof window & {
          axe?: {
            run: (...args: unknown[]) => Promise<{
              violations: Array<{
                id: string;
                impact: string | null;
                nodes: Array<{ target?: string[] }>;
              }>;
            }>;
          };
        }).axe;
        if (!axe) throw new Error('axe-core did not load');
        const result = await axe.run('main', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        });
        return result.violations
          .filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
          .map((violation) => ({
            id: violation.id,
            impact: violation.impact,
            nodes: violation.nodes.map((node) => node.target || []),
          }));
      });
      expect(violations, `${path} accessibility violations`).toEqual([]);
    }
  });

  test('merchandise renders immediately and refreshes without blanking the catalog', async ({ page }) => {
    await page.goto('/hub/merch-store', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Design Previews' })).toBeVisible();
    await expect(page.getByText('Loading Merch Store...', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Preview / }).first()).toBeVisible();
    await expect(page.getByText(/Diamond Altitude Hoodie|Royal Circuit Tee/)).toHaveCount(0);
  });

  test('live merchandise variants stay available and update both displayed prices', async ({ page }) => {
    await page.route('**/api/store/merch-catalog*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          items: [{
            id: 'signature-hoodie-black-white',
            name: 'Signature Hoodie · Black / White',
            description: 'Black Hoodie With A White Embroidered Wordmark',
            category: 'apparel',
            price_usd: 60,
            price_diamonds: 6000,
            has_variants: true,
            in_stock: true,
            stock: 60,
            fulfillment_ready: true,
            fulfillment_provider: 'printful',
            variants: [
              { id: 'small', size: 'S', color: 'Black', price_usd: 60, price_diamonds: 6000, stock: 40, in_stock: true, fulfillment_ready: true },
              { id: '2xl', size: '2XL', color: 'Black', price_usd: 62, price_diamonds: 6200, stock: 20, in_stock: true, fulfillment_ready: true },
            ],
          }],
        },
      }),
    }));

    await page.goto('/hub/merch-store', { waitUntil: 'domcontentloaded' });
    const card = page.getByRole('article', { name: 'Signature Hoodie · Black / White' });
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card.getByText('Sold Out', { exact: true })).toHaveCount(0);
    await card.getByRole('link', { name: 'View Signature Hoodie · Black / White Details' }).click();
    await expect(page).toHaveURL('/hub/merch-store/signature-hoodie-black-white');
    await expect(page.getByRole('heading', { level: 1, name: 'Signature Hoodie · Black / White' })).toBeVisible();
    await card.getByRole('button', { name: 'Black / 2XL' }).click();
    await expect(card.getByText('$62', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: /With Card For \$62/ })).toBeEnabled();
    const diamondButton = card.getByRole('button', { name: /With 6,200 Diamonds/ });
    await expect(diamondButton).toHaveCount(0);
    await card.getByRole('button', { name: 'Add Signature Hoodie · Black / White To Cart' }).click();
    await expect(page.getByRole('navigation', { name: 'Marketplace Commerce' }).getByRole('link', { name: /Cart/ })).toContainText('1');
  });

  test('product detail owns one focused purchase console and shared cart flow', async ({ page }) => {
    // Exercise the account-owned persistence path explicitly. The shared
    // suite is authenticated in CI, while focused local runs may not have the
    // saved account origin; a deterministic owner keeps this regression test
    // from silently falling back to the simpler guest-cart path.
    await page.addInitScript(() => {
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'marketplace-cart-owner-test-token',
        user: {
          id: '00000000-0000-4000-8000-000000000021',
          email: 'marketplace-cart-owner@example.test',
          role: 'authenticated',
        },
      }));
    });
    let catalogRequestUrl = '';
    await page.route('**/api/store/merch-catalog*', async (route) => {
      catalogRequestUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: [{
              id: 'signature-hoodie-black-white',
              name: 'Signature Hoodie · Black / White',
              description: 'Black Hoodie With A White Embroidered Wordmark',
              category: 'apparel',
              price_usd: 60,
              price_diamonds: 6000,
              has_variants: true,
              in_stock: true,
              stock: 20,
              fulfillment_ready: true,
              fulfillment_provider: 'printful',
              variants: [
                { id: 'small', size: 'S', color: 'Black', price_usd: 60, price_diamonds: 6000, stock: 20, in_stock: true, fulfillment_ready: true },
              ],
            }],
          },
        }),
      });
    });

    await page.goto('/hub/merch-store/signature-hoodie-black-white', { waitUntil: 'domcontentloaded' });
    const purchaseConsole = page.locator('#purchase-console');
    await expect(purchaseConsole).toBeVisible();
    await expect(purchaseConsole.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('searchbox', { name: 'Search Marketplace Gear' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Choose Purchase Options' })).toHaveAttribute('href', /#purchase-console$/);
    await expect(page.getByRole('link', { name: 'Choose Purchase Options' })).not.toHaveAttribute('target');
    await expect(page.locator('meta[property="og:type"][content="product"]')).toHaveCount(1);
    await expect.poll(() => catalogRequestUrl).toContain('category=apparel');
    await purchaseConsole.getByRole('button', { name: 'Add Signature Hoodie · Black / White To Cart' }).click();
    const cartLink = page.getByRole('navigation', { name: 'Marketplace Commerce' }).getByRole('link', { name: /Cart/ });
    await expect(cartLink).toContainText('1');
    const persistedCart = await page.evaluate(() => JSON.parse(localStorage.getItem('smarter-poker-cart') || '{}'));
    expect(persistedCart.state.items).toHaveLength(1);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('navigation', { name: 'Marketplace Commerce' }).getByRole('link', { name: /Cart/ })).toContainText('1');
  });

  test('populated cart fits 320px and exposes accessible payment choices', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.addInitScript(() => {
      const user = {
        id: '00000000-0000-4000-8000-000000000022',
        email: 'phase22-cart@example.test',
        role: 'authenticated',
      };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMjIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDB9.phase22signature',
        refresh_token: 'phase-22-cart-refresh',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
      const explicitAuth = JSON.parse(window.localStorage.getItem('smarter-poker-auth') || '{}');
      const cachedUser = JSON.parse(window.localStorage.getItem('sp-cached-header-user') || '{}');
      const ownerId = explicitAuth?.user?.id || cachedUser?.id || 'guest';
      window.localStorage.setItem('smarter-poker-cart', JSON.stringify({
        state: {
          items: [{
            id: 'signature-hoodie-black-white',
            name: 'Signature Hoodie · Black / White With A Deliberately Long Product Name',
            price: 60,
            priceDiamonds: 6000,
            quantity: 1,
            type: 'merchandise',
            image: '/images/merch/neural-steel/mockups/signature-hoodie-black-white.webp',
          }],
          ownerId,
        },
        version: 2,
      }));
    });

    // The cart is owner-scoped and fails closed: it verifies the wallet before
    // it will show any payment control, and a synthetic session cannot pass
    // that check against a real server. Refusing to price a cart whose owner
    // cannot be verified is the behaviour we want, and the test below asserts
    // it directly. To reach the payment controls the verification is answered
    // by a deterministic read-only fixture; nothing about the guard itself is
    // relaxed.
    await page.route('**/api/store/diamond-transactions*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, balance: 25000, transactions: [] }),
    }));
    // The owner-scoped read of the saved cart. Same reasoning: answered, not
    // bypassed. The page still refuses to price a cart it cannot verify.
    await page.route('**/rest/v1/user_preferences*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ preferences: {} }]),
    }));

    await page.goto('/hub/diamond-store/cart', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Your Cart' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Could Not Verify Your Cart' })).toHaveCount(0);
    const paymentChoices = page.getByRole('radiogroup', { name: 'Payment Method' });
    await expect(paymentChoices.getByRole('radio')).toHaveCount(2);
    await expect(paymentChoices.getByRole('radio', { name: /Pay With Card/ })).toHaveAttribute('aria-checked', 'true');

    const widths = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      main: document.querySelector('main')?.scrollWidth || 0,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport);
    expect(widths.body).toBeLessThanOrEqual(widths.viewport);
    expect(widths.main).toBeLessThanOrEqual(widths.viewport);

    for (const control of await page.getByRole('button', { name: /Decrease|Increase|Remove/ }).all()) {
      const box = await control.boundingBox();
      expect(box?.height || 0).toBeGreaterThanOrEqual(44);
      expect(box?.width || 0).toBeGreaterThanOrEqual(44);
    }
  });

  test('private order receipt route owns noindex metadata before authentication', async ({ request }) => {
    const response = await request.get('/hub/diamond-store/orders/phase-11-proof?source=merchandise');
    expect(response.status()).toBeLessThan(400);
    const html = await response.text();
    expect(html).toContain('Private Marketplace Receipt');
    expect(html).toContain('name="robots" content="noindex,nofollow"');
    expect(html).toContain('/hub/diamond-store/orders');
  });

  test('merch discovery filters and sorts without leaving the marketplace', async ({ page }) => {
    await page.goto('/hub/merch-store', { waitUntil: 'domcontentloaded' });
    const search = page.getByRole('searchbox', { name: 'Search Marketplace Gear' });
    await search.fill('tumbler');
    const tile = page.getByRole('button', { name: 'Preview Sapphire Black Tumbler · 20 oz' });
    await expect(tile).toBeVisible();
    await expect(page.locator('article[id^="merch-product-"]')).toHaveCount(0);
    await tile.click();
    const preview = page.getByRole('dialog', { name: 'Sapphire Black Tumbler · 20 oz' });
    await expect(preview).toContainText('Not For Sale');
    await expect(preview.getByText(/Buy With Card|Add To Cart/)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(tile).toBeFocused();
    await search.fill('');
    await page.getByRole('button', { name: 'Drinkware', exact: true }).click();
    await expect(tile).toBeVisible();
    await expect(page.getByRole('button', { name: /Preview Smarter.Poker Premium Polo/ })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Sort Products' }).selectOption('price-high');
  });

  test('approved Printful sleeve views work in the tile, dialog and direct detail', async ({ page }) => {
    await page.route('**/api/store/merch-catalog*', route => route.fulfill({
      json: { success: true, data: { items: [], catalog_available: true } },
    }));
    await page.goto('/hub/merch-store', { waitUntil: 'domcontentloaded' });
    const title = 'Smarter.Poker Premium Polo · Sapphire Black';
    const tile = page.getByRole('button', { name: 'Preview ' + title });
    await expect(tile.locator('img')).toHaveAttribute('src', /polo-sapphire-black-front.webp$/);
    await page.getByRole('group', { name: title + ' views' }).getByRole('button', { name: 'Right Sleeve' }).click();
    await expect(tile.locator('img')).toHaveAttribute('src', /polo-sapphire-black-right.webp$/);
    await tile.click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog.locator('img')).toHaveAttribute('src', /polo-sapphire-black-right.webp$/);
    await dialog.getByRole('button', { name: 'Front' }).click();
    await expect(dialog.locator('img')).toHaveAttribute('src', /polo-sapphire-black-front.webp$/);
    await page.keyboard.press('Escape');
    await page.goto('/hub/merch-store/signature-tee-black-white');
    await page.getByRole('button', { name: /Show .* Right Sleeve/ }).click();
    await page.getByRole('button', { name: /Inspect .* Image Full Screen/ }).click();
    await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /signature-tee-black-white-right.webp$/);
  });

  test('quarter-zip front and back stay paired across the tile, dialog and detail', async ({ page }) => {
    await page.route('**/api/store/merch-catalog*', route => route.fulfill({
      json: { success: true, data: { items: [], catalog_available: true } },
    }));
    await page.goto('/hub/merch-store', { waitUntil: 'domcontentloaded' });
    const title = 'Smarter.Poker Quarter-Zip · Iron Grey Silver King';
    const tile = page.getByRole('button', { name: 'Preview ' + title });
    const picker = page.getByRole('group', { name: title + ' views' });
    await expect(tile.locator('img')).toHaveAttribute('src', /quarter-zip-01-front\.webp$/);
    await expect(picker.getByRole('button', { name: 'Right Sleeve' })).toHaveCount(0);
    await picker.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(tile.locator('img')).toHaveAttribute('src', /quarter-zip-01-back\.webp$/);
    await tile.click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog.locator('img')).toHaveAttribute('src', /quarter-zip-01-back\.webp$/);
    await dialog.getByRole('button', { name: 'Front' }).click();
    await expect(dialog.locator('img')).toHaveAttribute('src', /quarter-zip-01-front\.webp$/);
    await page.keyboard.press('Escape');
    await page.goto('/hub/merch-store/quarter-zip-01');
    await page.getByRole('button', { name: /Show .* Back$/ }).click();
    await page.getByRole('button', { name: /Inspect .* Image Full Screen/ }).click();
    await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /quarter-zip-01-back\.webp$/);
  });

  test('marketplace product inspection stays in-page and supports keyboard dismissal', async ({ page }) => {
    await page.goto('/hub/merch-store/signature-hoodie-black-white', { waitUntil: 'domcontentloaded' });
    const inspect = page.getByRole('button', { name: /Inspect Signature Hoodie · Black \/ White image full screen/i });
    await expect(inspect).toBeVisible();
    await inspect.click();
    const dialog = page.getByRole('dialog', { name: /Signature Hoodie · Black \/ White image inspection/i });
    await expect(dialog).toBeVisible();
    await expect(inspect).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
    await expect(dialog.getByRole('button', { name: 'Close image inspection' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
    await expect(inspect).toBeFocused();
    await expect(page).toHaveURL('/hub/merch-store/signature-hoodie-black-white');
  });

  test('VIP selected terms expose the card option and no Diamond payment', async ({ page }) => {
    // VIP is bought with money only (Dan, 2026-12-22).
    await page.goto('/hub/vip-membership', { waitUntil: 'domcontentloaded' });
    for (const [name, card] of [
      ['Monthly', 'Subscribe With Card: $20/Month'],
      ['Yearly', 'Subscribe With Card: $200/Year'],
      ['Lifetime', 'Buy VIP Lifetime With Card: $500 Once'],
    ]) {
      await page.getByRole('button', { name: new RegExp(`Select VIP ${name}`) }).click();
      await expect(page.getByRole('button', { name: card, exact: true })).toBeEnabled();
      await expect(page.getByRole('button', { name: /Pay With Diamonds/ })).toHaveCount(0);
    }
    await expect(page.getByRole('link', { name: 'Compare Every VIP Plan' })).toHaveAttribute('href', '/hub/vip-membership/compare');
  });

  test('VIP guest checkout retains the selected yearly plan through sign-in', async ({ page }) => {
    await page.goto('/hub/vip-membership?plan=vip-yearly', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: /Select VIP Yearly/ })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Subscribe With Card: $200/Year', exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/login\?redirect=%2Fhub%2Fvip-membership%3Fplan%3Dvip-yearly$/);
  });

  test('VIP mobile plans fit without a sideways rail', async ({ page }, testInfo) => {
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/hub/vip-membership', { waitUntil: 'domcontentloaded' });
      const plans = page.getByRole('region', { name: 'VIP Membership Plans' }).getByRole('button');
      await expect(plans).toHaveCount(3);
      const geometry = await plans.evaluateAll((elements) => elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, height: rect.height };
      }));
      for (const rect of geometry) {
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(width);
        expect(rect.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 375) await page.screenshot({ path: testInfo.outputPath('vip-mobile.png'), fullPage: true });
    }
  });

  test('reward details own a signed-in telemetry console without leaving the page', async ({ page }) => {
    await page.context().clearCookies();
    await page.addInitScript(() => window.localStorage.clear());
    await page.goto('/hub/smarter-rewards/daily_login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Daily Login' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Verified Reward Telemetry' })).toBeVisible();
    const telemetry = page.locator('#reward-telemetry');
    await expect(telemetry.getByText('Connect Your Diamond Ledger')).toBeVisible({ timeout: 15000 });
    await expect(telemetry.getByRole('link', { name: 'Sign In To View My Telemetry' })).toHaveAttribute(
      'href',
      /\/auth\/login\?redirect=%2Fhub%2Fsmarter-rewards%2Fdaily_login$/
    );
    await expect(page).toHaveURL('/hub/smarter-rewards/daily_login');
  });

  test('reward telemetry renders verified caps, streak, and multiplier', async ({ page }) => {
    await page.addInitScript(() => {
      const user = { id: '00000000-0000-4000-8000-000000000012', email: 'phase12@example.test', role: 'authenticated' };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMTIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDB9.phase12signature',
        refresh_token: 'phase-12-refresh',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
    });
    await page.route('**/api/rewards/progress', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        earnedToday: 55,
        dailyCap: 110,
        dailyRemaining: 55,
        earnedThisMonth: 1650,
        monthlyCap: 3300,
        monthlyRemaining: 1650,
        loginStreak: 7,
        multiplier: 1.5,
        isVip: false,
        partial: false,
        timezone: 'America/Chicago',
      }),
    }));

    await page.goto('/hub/smarter-rewards/daily_login', { waitUntil: 'domcontentloaded' });
    const telemetry = page.locator('#reward-telemetry');
    await expect(telemetry.getByRole('progressbar', { name: /Daily Earning Circuit/ })).toHaveAttribute('aria-valuenow', '55');
    await expect(telemetry.getByRole('progressbar', { name: /Monthly Earning Circuit/ })).toHaveAttribute('aria-valuenow', '1650');
    await expect(telemetry.getByText('7 Days', { exact: true })).toBeVisible();
    await expect(telemetry.getByText('1.50×', { exact: true })).toBeVisible();
  });

  test('VIP command center is private and preserves a same-surface sign-in flow', async ({ page, request }) => {
    const apiResponse = await request.get('/api/store/vip-membership-status');
    expect(apiResponse.status()).toBe(401);

    await page.context().clearCookies();
    await page.addInitScript(() => window.localStorage.clear());
    await page.goto('/hub/vip-membership/manage', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
    await expect(page.getByRole('heading', { level: 1, name: 'VIP Command Center' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Connect Your Private Membership Record' })).toBeVisible({ timeout: 15000 });
    const signIn = page.getByRole('link', { name: 'Sign In To Manage VIP' });
    await expect(signIn).toHaveAttribute('href', /\/auth\/login\?redirect=%2Fhub%2Fvip-membership%2Fmanage$/);
    await expect(signIn).not.toHaveAttribute('target');
  });

  test('VIP command center submits verified plan and cancellation actions in place', async ({ page }) => {
    await page.addInitScript(() => {
      const user = { id: '00000000-0000-4000-8000-000000000012', email: 'phase12@example.test', role: 'authenticated' };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMTIiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDB9.phase12signature',
        refresh_token: 'phase-12-refresh',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
    });
    await page.route('**/api/store/vip-membership-status', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        membership: {
          isVip: true,
          tier: 'monthly',
          source: 'card',
          recurring: true,
          canSwitch: true,
          canCancel: true,
          cancelAtPeriodEnd: false,
          currentPeriodEnd: '2030-01-01T00:00:00.000Z',
        },
      }),
    }));

    let requestedPlan = '';
    let cancellationReason = '';
    let planIdempotencyKey = '';
    let cancellationIdempotencyKey = '';
    await page.route('**/api/store/switch-vip-plan', async (route) => {
      requestedPlan = (await route.request().postDataJSON()).plan;
      planIdempotencyKey = route.request().headers()['x-idempotency-key'] || '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, message: 'Yearly plan verified.' }),
      });
    });
    await page.route('**/api/store/cancel-vip', async (route) => {
      cancellationReason = (await route.request().postDataJSON()).reason;
      cancellationIdempotencyKey = route.request().headers()['x-idempotency-key'] || '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, message: 'Cancellation scheduled at renewal.' }),
      });
    });

    await page.goto('/hub/vip-membership/manage', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Switch To Yearly' }).click();
    const planDialog = page.getByRole('dialog', { name: 'Confirm Plan Switch' });
    await expect(planDialog).toBeVisible();
    await planDialog.getByRole('button', { name: /Confirm Yearly Plan/i }).click();
    await expect(page.getByText('Yearly plan verified.')).toBeVisible();
    expect(requestedPlan).toBe('yearly');
    expect(planIdempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);

    await page.getByRole('button', { name: 'Cancel VIP' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Cancel VIP' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Why are you leaving?').selectOption('missing_features');
    await dialog.getByRole('button', { name: 'Cancel VIP' }).click();
    await expect(page.getByText('Cancellation scheduled at renewal.')).toBeVisible();
    expect(cancellationReason).toBe('missing_features');
    expect(cancellationIdempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(cancellationIdempotencyKey).not.toBe(planIdempotencyKey);
    await expect(page).toHaveURL('/hub/vip-membership/manage');
  });

  test('club item detail reviews one diamond settlement before submitting it', async ({ page }) => {
    const clubId = '00000000-0000-4000-8000-000000000013';
    const itemId = '00000000-0000-4000-8000-000000000014';
    const userId = '00000000-0000-4000-8000-000000000015';
    await page.addInitScript(() => {
      const user = { id: '00000000-0000-4000-8000-000000000015', email: 'phase13@example.test', role: 'authenticated' };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTQwMDAtODAwMC0wMDAwMDAwMDAwMTUiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImF1ZCI6ImF1dGhlbnRpY2F0ZWQiLCJleHAiOjQxMDI0NDQ4MDB9.phase13signature',
        refresh_token: 'phase-13-refresh',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
    });
    await page.route('**/api/club-arena/marketplace-items?*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        accountId: userId,
        clubId,
        role: 'player',
        balance: 5000,
        items: [{
          id: itemId,
          name: 'Phase 13 Time Bank',
          description: 'Verified test item',
          price: 1500,
          effective_price: 1500,
          list_price: 1500,
          category: 'Time Banks',
          item_type: 'time_bank',
          grant_spec: { type: 'time_bank', qty: 1 },
          stackable: true,
          available: true,
          availability_reason: null,
          card_checkout_available: true,
          card_checkout_reason: null,
          on_sale: false,
          purchase_count: 0,
          my_purchase_count: 0,
          card_quote: COPY_AUDIT_CARD_QUOTE,
        }],
      }),
    }));
    let purchaseRequests = 0;
    await page.route('**/api/club-arena/marketplace-purchase', async (route) => {
      purchaseRequests += 1;
      const requestId = route.request().headers()['x-idempotency-key'];
      await new Promise((resolve) => setTimeout(resolve, 75));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          accountId: userId,
          requestId,
          clubId,
          itemId,
          purchaseId: '00000000-0000-4000-8000-000000000016',
          newBalance: 3500,
          pricePaid: 1500,
          currency: 'diamonds',
          duplicate: false,
          item: { name: 'Phase 13 Time Bank', type: 'time_bank' },
        }),
      });
    });

    await page.goto(`/hub/club-shop/${itemId}?clubId=${clubId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1, name: 'Phase 13 Time Bank' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buy With Card: $15' })).toBeEnabled();
    await page.getByRole('button', { name: 'Review Diamond Purchase' }).click();
    const reviewTitle = page.getByRole('heading', { name: 'Confirm Diamond Purchase' });
    await expect(reviewTitle).toBeFocused();
    const confirm = page.getByRole('button', { name: 'Confirm 1,500 Diamonds' });
    await confirm.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(
      page.getByRole('status').getByText('Phase 13 Time Bank is now in your club inventory.'),
    ).toBeVisible();
    expect(purchaseRequests).toBe(1);
  });

  test('club item detail opens one authoritative card checkout in the same browser surface', async ({ page }) => {
    await installMarketplaceAuditSession(page);
    let checkoutRequests = 0;
    let checkoutBody: Record<string, unknown> | null = null;
    let checkoutRequestId = '';
    const checkoutSessionId = 'cs_test_clubdetailbinding123';
    const checkoutUrl = `https://checkout.stripe.com/c/pay/${checkoutSessionId}`;
    await page.route('https://checkout.stripe.com/**', (route) => route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>Verified Stripe Checkout</title>',
    }));
    await page.route('**/api/store/create-checkout-session', async (route) => {
      checkoutRequests += 1;
      checkoutBody = await route.request().postDataJSON();
      checkoutRequestId = route.request().headers()['x-checkout-request-id'] || '';
      await new Promise((resolve) => setTimeout(resolve, 75));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            session_id: checkoutSessionId,
            request_id: checkoutRequestId,
            url: checkoutUrl,
            offer: (checkoutBody as { offerConfirmation?: unknown })?.offerConfirmation,
          },
        }),
      });
    });

    await page.goto(
      `/hub/club-shop/${COPY_AUDIT_CLUB_ITEM_ID}?clubId=${COPY_AUDIT_CLUB_ID}`,
      { waitUntil: 'domcontentloaded' },
    );
    const cardButton = page.getByRole('button', { name: 'Buy With Card: $15' });
    await expect(cardButton).toBeEnabled();
    await cardButton.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(page).toHaveURL(checkoutUrl);

    expect(checkoutRequests).toBe(1);
    expect(checkoutRequestId).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(checkoutBody).toMatchObject({
      type: 'diamonds',
      items: [{ packageId: COPY_AUDIT_CARD_QUOTE.packageId, quantity: 1 }],
      redemptionIntent: {
        kind: 'club_shop',
        clubId: COPY_AUDIT_CLUB_ID,
        itemId: COPY_AUDIT_CLUB_ITEM_ID,
        expectedPrice: 1500,
        expectedCardChargeCents: 1500,
      },
    });
    expect(page.context().pages()).toHaveLength(1);
  });

  test('marketplace readiness is public, boolean-only, and capability-aware', async ({ request }) => {
    test.setTimeout(60_000);
    const response = await request.get('/api/store/readiness', { timeout: 45_000 });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      checks: { stripe: expect.any(Boolean), supabase: expect.any(Boolean), printful: expect.any(Boolean) },
      capabilities: {
        cardCheckout: expect.any(Boolean),
        diamondCheckout: expect.any(Boolean),
        automaticMerchFulfillment: expect.any(Boolean),
      },
    });
    expect(JSON.stringify(body)).not.toContain('sk_');
    expect(JSON.stringify(body)).not.toContain('service_role');
  });

  test('diamond starter and cinematic packs expose complete readable offer details', async ({ page }) => {
    await installMarketplaceAuditSession(page);
    await page.setViewportSize({ width: 667, height: 900 });
    let catalogRequests = 0;
    await page.route('**/api/club-arena/store-catalog?*', async (route) => {
      catalogRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          diamondPackages: PAGE1_DIAMOND_PACKAGES,
          diamondCatalogSource: 'database',
          warnings: [],
        }),
      });
    });

    let checkoutRequests = 0;
    let checkoutBody: Record<string, unknown> | null = null;
    let checkoutRequestId = '';
    const checkoutSessionId = 'cs_test_page1marketplace123';
    const checkoutUrl = `https://checkout.stripe.com/c/pay/${checkoutSessionId}`;
    await page.route('https://checkout.stripe.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>Verified Stripe Checkout</title>',
      })
    );
    await page.route('**/api/store/create-checkout-session', async (route) => {
      checkoutRequests += 1;
      checkoutBody = await route.request().postDataJSON();
      checkoutRequestId = route.request().headers()['x-checkout-request-id'] || '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            session_id: checkoutSessionId,
            request_id: checkoutRequestId,
            url: checkoutUrl,
            offer: (checkoutBody as { offerConfirmation?: unknown })?.offerConfirmation,
          },
        }),
      });
    });

    await page.goto('/hub/diamond-store', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('status').filter({ hasText: /^Current Pricing Verified$/ })
    ).toHaveText('Current Pricing Verified');
    await expect(page.getByLabel('Starter Diamond Packs').locator('article')).toHaveCount(2);
    const offers = page.locator('[data-diamond-package]');
    await expect(offers).toHaveCount(8);
    expect(await offers.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-diamond-package'))))
      .toEqual(PAGE1_DIAMOND_PACKAGES.map((pkg) => pkg.id));
    for (const pkg of PAGE1_DIAMOND_PACKAGES) {
      const offer = page.locator(`[data-diamond-package="${pkg.id}"]`);
      await expect(offer.locator('[data-package-media]')).toBeVisible();
      if (pkg.id === 'micro' || pkg.id === 'small') {
        const art = offer.locator('[data-package-media] img');
        await expect(art).toBeVisible();
        await expect(art).toHaveAttribute('src', pkg.id === 'micro'
          ? '/images/wallet-diamond.png' : '/rewards/daily-v2/diamonds.webp');
        await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      } else {
        await expect(offer.locator('[data-package-media]')).not.toHaveCSS('background-image', 'none');
      }
      await expect(offer).toHaveCSS('outline-color', 'rgb(163, 178, 190)');
      await expect(offer).toHaveCSS('outline-width', '2px');
      await expect(offer).toHaveCSS('border-radius', '10px');
      await expect(offer.locator('[data-package-quantity]')).toContainText(
        (pkg.diamonds + pkg.bonus).toLocaleString('en-US')
      );
      await expect(offer.locator('[data-package-bonus]')).toContainText(
        pkg.bonus > 0 ? `+${pkg.bonus.toLocaleString('en-US')}` : 'No Bonus'
      );
      await expect(offer.locator('[data-package-price]')).toContainText(`$${pkg.price.toLocaleString('en-US')}`);
      const action = offer.locator('[data-package-primary-action]');
      await expect(action).toBeEnabled();
      await expect(action).toHaveText('Buy Package');
    }
    for (const starter of await page.getByLabel('Starter Diamond Packs').locator('article').all()) {
      const detailsBox = await starter.locator('[data-package-details]').boundingBox();
      const purchaseBox = await starter.locator('[data-package-purchase]').boundingBox();
      expect(detailsBox).not.toBeNull();
      expect(purchaseBox).not.toBeNull();
      expect(detailsBox!.x + detailsBox!.width).toBeLessThanOrEqual(purchaseBox!.x + 1);
    }

    const firstPackage = PAGE1_DIAMOND_PACKAGES[0];
    const firstAction = page.locator(`[data-diamond-package="${firstPackage.id}"] [data-package-primary-action]`);
    await firstAction.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(page).toHaveURL(checkoutUrl);
    expect(catalogRequests).toBeGreaterThanOrEqual(2);
    expect(checkoutRequests).toBe(1);
    expect(checkoutRequestId).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(checkoutBody).toMatchObject({
      type: 'diamonds',
      items: [{ packageId: firstPackage.id, quantity: 1 }],
    });
    expect(page.context().pages()).toHaveLength(1);
  });

  test('diamond variable catalog partition stays complete without duplication', async ({ page }) => {
    const unknownPackage = {
      id: 'titan',
      name: 'Titan',
      diamonds: 75000,
      bonus: 5000,
      price: 750,
      priceCents: 75000,
      popular: false,
      hasDiscount: true,
      cardCheckoutReady: true,
      diamondCheckoutReady: false,
    };
    let catalog = [
      PAGE1_DIAMOND_PACKAGES[1],
      PAGE1_DIAMOND_PACKAGES[0],
      PAGE1_DIAMOND_PACKAGES[7],
      PAGE1_DIAMOND_PACKAGES[2],
      unknownPackage,
      ...PAGE1_DIAMOND_PACKAGES.slice(3, 7),
    ];
    await page.route('**/api/club-arena/store-catalog?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          diamondPackages: catalog,
          diamondCatalogSource: 'database',
          warnings: [],
        }),
      })
    );

    await page.goto('/hub/diamond-store', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('status').filter({ hasText: /^Current Pricing Verified$/ })
    ).toHaveText('Current Pricing Verified');
    let offers = page.locator('[data-diamond-package]');
    await expect(offers).toHaveCount(9);
    expect(
      await offers.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-diamond-package'))
      )
    ).toEqual(catalog.map((pkg) => pkg.id));
    await expect(page.locator('[data-diamond-package="micro"] [data-package-media] img')).toHaveAttribute('src', '/images/wallet-diamond.png');
    await expect(page.locator('[data-diamond-package="small"] [data-package-media] img')).toHaveAttribute('src', '/rewards/daily-v2/diamonds.webp');
    await expect(page.locator('[data-diamond-package="whale"] [data-package-media]')).toHaveCSS(
      'background-position',
      '100% 100%'
    );
    await expect(page.locator('[data-diamond-package="medium"] [data-package-media]')).toHaveCSS(
      'background-position',
      /^(?:0px|0%) (?:0px|0%)$/
    );
    await expect(page.locator('[data-diamond-package="titan"] [data-package-media]')).toHaveCSS(
      'background-position',
      '50% 50%'
    );
    // A package with no sheet position falls back to the Diamonds header scene,
    // the #SMARTERDESIGN store art (#3201), never a blank frame.
    await expect(page.locator('[data-diamond-package="titan"] [data-package-media]')).toHaveCSS(
      'background-image',
      /smarterdesign\/headers\/store-diamonds-scene\.webp/
    );

    catalog = [PAGE1_DIAMOND_PACKAGES[0], PAGE1_DIAMOND_PACKAGES[1], unknownPackage];
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('status').filter({ hasText: /^Current Pricing Verified$/ })
    ).toHaveText('Current Pricing Verified');
    offers = page.locator('[data-diamond-package]');
    await expect(offers).toHaveCount(3);
    expect(
      await offers.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-diamond-package'))
      )
    ).toEqual(catalog.map((pkg) => pkg.id));
    await expect(page.getByLabel('Starter Diamond Packs').locator('article')).toHaveCount(2);
    await expect(page.getByLabel('Diamond Packages').locator('article')).toHaveCount(1);
  });

  test('canceled checkout return is explained and the transport query is removed', async ({ page }) => {
    await page.goto('/hub/diamond-store?canceled=true', { waitUntil: 'domcontentloaded' });
    const status = page.locator('[data-checkout-status="canceled"]');
    await expect(status).toBeVisible();
    await expect(status).toBeFocused();
    await expect(status).toContainText('No Payment Was Made');
    await expect(page).toHaveURL(/\/hub\/diamond-store$/);
    const mainSections = await page.locator('main > section').evaluateAll((sections) =>
      sections.map((section) => section.getAttribute('data-checkout-status') || section.className)
    );
    expect(mainSections[0]).toBe('canceled');
  });

  test('verified card return retries and removes only owner-matched paid cart lines', async ({ page }) => {
    const userId = '00000000-0000-4000-8000-000000000023';
    const orderId = '00000000-0000-4000-8000-000000000024';
    const sessionId = 'cs_test_phase23purchaseassurance';
    await page.addInitScript(({ ownerId }) => {
      const user = { id: ownerId, email: 'phase23@example.test', role: 'authenticated' };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDI0NDQ4MDB9.phase23',
        refresh_token: 'phase-23-refresh-token',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
      window.localStorage.setItem('smarter-poker-cart', JSON.stringify({
        state: {
          ownerId,
          syncPending: false,
          items: [
            {
              id: 'signature-hoodie-black-white::small',
              catalogId: 'signature-hoodie-black-white',
              variantId: 'small',
              name: 'Signature Hoodie · Black / White',
              type: 'Merchandise: Small',
              price: 60,
              quantity: 2,
            },
            {
              id: 'desk-mat-sapphire-black::standard',
              catalogId: 'desk-mat-sapphire-black',
              name: 'Sapphire Black Desk Mat',
              type: 'Merchandise',
              price: 40,
              quantity: 1,
            },
          ],
        },
        version: 3,
      }));
    }, { ownerId: userId });

    let statusRequests = 0;
    await page.route('**/api/store/checkout-status?*', (route) => {
      statusRequests += 1;
      if (statusRequests === 1) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, error: 'Verification Temporarily Unavailable' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            status: 'complete',
            sessionId,
            accountId: userId,
            type: 'merchandise',
            paymentStatus: 'paid',
            sessionStatus: 'complete',
            amountTotal: 6000,
            currency: 'usd',
            label: null,
            purchaseKind: null,
            itemId: null,
            diamonds: null,
            walletBalance: null,
            redemptionStatus: null,
            redemptionError: null,
            requestId: 'phase23-card-request-0001',
            orderId,
            orderSource: 'merchandise',
            cartItems: [{
              kind: 'merchandise',
              id: 'signature-hoodie-black-white',
              variantId: 'small',
              quantity: 1,
            }],
          },
        }),
      });
    });

    await page.goto(`/hub/merch-store?success=true&session_id=${sessionId}`, {
      waitUntil: 'domcontentloaded',
    });
    const failed = page.locator('[data-checkout-status="failed"]');
    await expect(failed).toBeVisible();
    await failed.getByRole('button', { name: 'Verify Again' }).click();

    const complete = page.locator('[data-checkout-status="complete"]');
    await expect(complete).toBeVisible();
    await expect(complete.getByRole('link', { name: 'View Verified Receipt' })).toHaveAttribute(
      'href',
      `/hub/diamond-store/orders/${orderId}?source=merchandise`
    );
    await expect(page).toHaveURL(/\/hub\/merch-store$/);
    await expect.poll(() => page.evaluate(() => {
      const persisted = JSON.parse(window.localStorage.getItem('smarter-poker-cart') || '{}');
      return persisted?.state;
    })).toMatchObject({
      ownerId: userId,
      syncPending: true,
      items: [
        expect.objectContaining({ id: 'signature-hoodie-black-white::small', quantity: 1 }),
        expect.objectContaining({ id: 'desk-mat-sapphire-black::standard', quantity: 1 }),
      ],
    });
    expect(statusRequests).toBe(2);
  });

  test('mobile purchase rails expose labels, focus, and keyboard scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/hub/diamond-store', { waitUntil: 'domcontentloaded' });

    const packageRail = page.getByRole('region', { name: 'Diamond Packages' });
    await expect(packageRail).toHaveAttribute('tabindex', '0');
    await expect(packageRail).toHaveAttribute('aria-describedby', 'diamond-package-scroll-hint');
    await packageRail.focus();
    await packageRail.press('ArrowRight');
    await expect.poll(() => packageRail.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);

    await page.goto('/hub/vip-membership', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('region', { name: 'VIP Membership Plans' }).getByRole('button')).toHaveCount(3);
    await expect(page.getByRole('heading', { level: 2, name: 'Everything Included With VIP' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Frequently Asked Questions' })).toBeVisible();
  });

  test('store controls meet the 44-pixel target and legal text remains readable', async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      // VIP cards derive their height from lazy images. Measure controls only
      // after those images settle, otherwise the absolute overlay is briefly
      // the only visible part of the button and produces a false 6px result.
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll<HTMLImageElement>('main img')).every((image) =>
          image.loading === 'lazy' || image.complete
        )
      );
      // Let the metal-card entrance animation settle before measuring the
      // rendered hit box. Measuring mid-transform can report 43.x for a
      // correctly declared 44px control and produce a false regression.
      await page.waitForTimeout(900);
      const undersized = await page.locator('main button, main nav a').evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return { text: (element.textContent || '').trim(), width: rect.width, height: rect.height };
        }).filter((item) => item.width > 0 && item.height > 0 && (item.width < 44 || item.height < 44))
      );
      expect(undersized).toEqual([]);
    }

    await page.goto('/hub/diamond-store', { waitUntil: 'domcontentloaded' });
    const legal = page.locator('main').getByText(/Diamonds Are Virtual Currency/).last();
    const legalStyle = await legal.evaluate((element) => {
      const style = getComputedStyle(element);
      return { size: Number.parseFloat(style.fontSize), color: style.color };
    });
    expect(legalStyle.size).toBeGreaterThanOrEqual(12);
    expect(legalStyle.color).not.toBe('rgba(255, 255, 255, 0.4)');
  });

  test('wide merchandise purchase controls retain the 44-pixel target', async ({ page }) => {
    await page.route('**/api/store/merch-catalog*', route => route.fulfill({
      json: { success: true, data: { items: [{
        id: 'signature-hoodie-black-white', name: 'Signature Hoodie · Black / White',
        category: 'apparel', price_usd: 79, in_stock: true, fulfillment_ready: true,
        variants: [{ id: 'small', size: 'S', color: 'Black', price_usd: 79, stock: 20, in_stock: true, fulfillment_ready: true }],
      }] } },
    }));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/hub/merch-store/signature-hoodie-black-white', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll<HTMLImageElement>('main img')).every((image) =>
        image.loading === 'lazy' || image.complete
      )
    );
    await page.waitForTimeout(900);

    const purchaseControls = page.locator('main button').filter({
      hasText: /Buy With Card|Pay With Diamonds/,
    });
    await expect(purchaseControls.first()).toBeVisible();
    const undersized = await purchaseControls.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { text: (element.textContent || '').trim(), width: rect.width, height: rect.height };
      }).filter((item) => item.width > 0 && item.height > 0 && (item.width < 44 || item.height < 44))
    );
    expect(undersized).toEqual([]);
  });

  test('wide authenticated Club Shop controls retain the 44-pixel target', async ({ page }) => {
    await installMarketplaceAuditSession(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/hub/club-shop', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);

    const clubShopViews = page.getByRole('group', { name: 'Club Shop Views' });
    await expect(clubShopViews).toBeVisible();
    const clubShop = clubShopViews.locator('..');
    const undersized = await clubShop.locator('button, [role="button"]').evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { text: (element.textContent || '').trim(), width: rect.width, height: rect.height };
      }).filter((item) => item.width > 0 && item.height > 0 && (item.width < 44 || item.height < 44))
    );
    expect(undersized).toEqual([]);
  });

  test('Club Shop operators delete through one guarded in-page dialog', async ({ page }) => {
    const userId = '00000000-0000-4000-8000-000000000020';
    const clubId = '00000000-0000-4000-8000-000000000021';
    const itemId = '00000000-0000-4000-8000-000000000022';
    await page.addInitScript(({ id }) => {
      const user = { id, email: 'phase20@example.test', role: 'authenticated' };
      window.localStorage.setItem('smarter-poker-auth', JSON.stringify({
        access_token: 'eyJhbGciOiJub25lIn0.eyJleHAiOjQxMDI0NDQ4MDB9.signature',
        refresh_token: 'phase-20-refresh-token',
        expires_at: 4102444800,
        expires_in: 2147483647,
        token_type: 'bearer',
        user,
      }));
    }, { id: userId });

    await page.route('**/rest/v1/profiles?*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        is_vip: false,
        vip_tier: null,
        vip_expires_at: null,
        diamonds: 5000,
        diamond_multiplier: 1,
      }),
    }));
    await page.route('**/api/club-arena/marketplace-items*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        accountId: userId,
        clubId,
        role: 'owner',
        balance: 5000,
        items: [{
          id: itemId,
          name: 'Phase 20 Time Bank',
          description: 'Operator dialog test item',
          price: 500,
          effective_price: 500,
          list_price: 500,
          category: 'Time Banks',
          item_type: 'time_bank',
          grant_spec: { type: 'time_bank', qty: 1 },
          stackable: true,
          available: true,
          availability_reason: null,
          card_checkout_available: false,
          card_checkout_reason: 'unsupported_item_price',
          card_quote: null,
          on_sale: false,
          purchase_count: 0,
          my_purchase_count: 0,
        }],
        purchases: [],
      }),
    }));
    let reportRequests = 0;
    await page.route('**/api/club-arena/manage-shop?*', (route) => {
      reportRequests += 1;
      if (reportRequests === 1) {
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, error: 'Verified ledger temporarily unavailable' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
        success: true,
        items: [{
          id: itemId,
          club_id: clubId,
          name: 'Phase 20 Time Bank',
          description: 'Operator dialog test item',
          price: 500,
          image_url: null,
          category: 'Time Banks',
          is_active: true,
          purchase_count: 0,
          refunded_purchase_count: 0,
          net_purchase_count: 0,
          gross_revenue: 0,
          refunded_revenue: 0,
          revenue: 0,
          revenue_by_currency: {},
        }],
        report: {
          primaryCurrency: 'diamonds',
          complete: true,
          processedRows: 0,
          totalRows: 0,
          totalRowsExact: true,
          byCurrency: {},
          diamondTotals: {
            sales: 0,
            refundedSales: 0,
            netSales: 0,
            gross: 0,
            refunded: 0,
            net: 0,
          },
          legacyChipTotals: {
            sales: 0,
            refundedSales: 0,
            netSales: 0,
            gross: 0,
            refunded: 0,
            net: 0,
          },
        },
        }),
      });
    });

    let deleteRequests = 0;
    await page.route('**/api/club-arena/shop-items', async (route) => {
      const payload = route.request().postDataJSON();
      if (payload.action === 'delete') deleteRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 75));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });

    await page.goto('/hub/club-shop', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Manage' }).click();
    const reportAlert = page.getByRole('alert').filter({
      hasText: 'Verified Ledger Temporarily Unavailable',
    });
    await expect(reportAlert).toContainText('Verified Ledger Temporarily Unavailable');
    await expect(page.getByText('Net Diamond Sales')).toHaveCount(0);
    await expect(page.getByText('No shop items yet. Create one above.')).toHaveCount(0);
    await reportAlert.getByRole('button', { name: 'Retry Report' }).click();
    await expect(page.getByText('Net Diamond Sales')).toBeVisible();
    expect(reportRequests).toBe(2);
    const deleteButton = page.getByRole('button', { name: 'Delete' });
    await expect(deleteButton).toBeVisible();
    await deleteButton.click();

    let dialog = page.getByRole('dialog', { name: 'Remove Club Shop Item?' });
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(deleteButton).toBeFocused();

    await deleteButton.click();
    dialog = page.getByRole('dialog', { name: 'Remove Club Shop Item?' });
    const removeButton = dialog.getByRole('button', { name: 'Remove Item' });
    await removeButton.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(dialog).toBeHidden();
    expect(deleteRequests).toBe(1);
  });
});

test('Club Shop shows the entire catalog and checks out Lifetime artwork at zero', async ({ page }) => {
  const account = '00000000-0000-4000-8000-000000000022';
  const prices = { 'ace-of-ice': 0, 'royal-crest': 0, 'high-roller': 0 };
  const previews = Object.fromEntries(Object.keys(prices).map(key => [key, '/images/shop/tomato.webp']));
  const orders: unknown[] = [];
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/*.supabase.co/**', route => route.fulfill({ json: [] }));
  await installMarketplaceAuditSession(page);
  await page.route('**/api/store/diamond-shop', route => route.fulfill({ json: {
    account, balance: 5000, features: ['emoji_pack', 'studio:table_id:jade_city'].map(feature =>
      ({ feature, price: 200, usage_type: 'permanent', owned: false })),
    passes: [{ feature_key: 'lives', label: 'Lives', diamond_cost: 25, duration_hours: 24, owned: false }],
  }}));
  await page.route('**/api/store/signature-shop*', async route => {
    const body = route.request().postDataJSON();
    if (body) orders.push(body);
    await route.fulfill({ json: {
      account, balance: 5000, lifetime: true, prices, previews, requestId: body?.requestId || null,
      owned: body ? { 'ace-of-ice': { requestId: body.requestId, paid: 0, engraving: 'QA' } } : {},
    }});
  });
  await page.goto('/hub/club-shop', { waitUntil: 'domcontentloaded' });
  const button = (name: RegExp) => page.getByRole('button', { name });
  const ace = button(/Ace Of Ice, Add To Cart, \$0\.00/);
  await expect(ace).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Verified Club Detail', { exact: true }).first()).toBeVisible();
  await expect(button(/Premium Emoji/)).toBeVisible();
  await expect(button(/Lives.*24 Hours/)).toBeVisible();
  await expect(button(/Jade City/)).toBeVisible();
  const icon = page.locator('nav[aria-label="Store Sections"] img').first();
  expect((await icon.boundingBox())?.width).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('searchbox', { name: 'Search All Items' }).fill('jade');
  await expect(ace).toBeHidden();
  await expect(button(/Premium Emoji/)).toBeHidden();
  await button(/Jade City/).click();
  await expect(page.getByRole('dialog')).toContainText('Equip In Table Studio');
  await page.keyboard.press('Escape');
  await button(/^Passes$/).click();
  await expect(button(/Jade City/)).toBeHidden();
  await expect(button(/Lives.*24 Hours/)).toBeVisible();
  await button(/^Store$/).click();
  await ace.click();
  await page.getByLabel('Initials For These Avatars').fill('QA');
  await expect(button(/Check Out.*\$0\.00/)).toBeDisabled();
  await button(/^Preview Initials$/).click();
  expect(orders).toHaveLength(0);
  await button(/Check Out.*\$0\.00/).click();
  await expect(button(/Ace Of Ice, Download PNG/)).toBeVisible();
  expect(orders).toEqual([{ account, requestId: expect.any(String), engraving: 'QA', cart: { 'ace-of-ice': 0 } }]);
});
