import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';

// THE FIRST SCREENS OF A NEW PLAYER, in a real browser (Dan, 2026-12-25;
// CLAUDE.md 10.73). A frame-by-frame log records what was on screen. Source and
// component tests all passed while the site header sat on top of the opening and
// the offer card painted for 27 ms before it: only a browser can see that.
// Supabase and every API are answered here; no account or production row is used.

const PLAYER = '11111111-2222-4333-8444-555555555555';
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function newSession(userMetadata: Record<string, string> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: PLAYER, aud: 'authenticated', role: 'authenticated', email: 'new-player@example.com',
    created_at: new Date().toISOString(), app_metadata: {}, user_metadata: { poker_alias: 'NewPlayer1', ...userMetadata },
  };
  const claims = { sub: PLAYER, role: 'authenticated', aud: 'authenticated', email: user.email, iat: now, exp: now + 7200 };
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.c2ln`,
    refresh_token: 'fixture', token_type: 'bearer', expires_in: 7200, expires_at: now + 7200, user,
  };
}

type Session = ReturnType<typeof newSession>;

async function stage(context: BrowserContext, session: Session, signedIn = true, account: string[] = []) {
  await installRealtimeSessionGuard(context);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await context.route(/\/(?:auth|rest|storage|functions)\/v1\//, async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (/auth\/v1\/user/.test(url)) return route.fulfill({ headers: cors, json: session.user });
    if (/auth\/v1\/(?:signup|token)/.test(url)) return route.fulfill({ headers: cors, json: session });
    const one = (request.headers().accept || '').includes('pgrst.object');
    if (/rest\/v1\/profiles/.test(url) && !/username=/.test(url)) {
      const profile = { id: PLAYER, username: 'NewPlayer1', phone_verified: false, is_vip: false, vip_tier: null };
      return route.fulfill({ headers: cors, json: one ? profile : [profile] });
    }
    if (one) return route.fulfill({ status: 406, headers: cors, json: { code: 'PGRST116' } });
    return route.fulfill({ headers: cors, json: [] });
  });
  await context.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    const url = route.request().url();
    if (/welcome-progress/.test(url)) {
      const request = route.request();
      if (request.method() === 'POST') account.push(request.postDataJSON().step);
      return route.fulfill({ json: { steps: account } });
    }
    if (/claim-tutorial/.test(url)) return route.fulfill({ json: { admitted: true } });
    if (/alias/.test(url)) return route.fulfill({ json: { success: true, available: true, suggestions: [] } });
    if (/signup-email/.test(url)) return route.fulfill({ json: { success: true, ...session, session } });
    return route.fulfill({ json: { success: true } });
  });
  // Trackers and ads never hear from a test, here or against the live site.
  await context.route((url) => url.protocol.startsWith('http') && !/(^|\.)(?:smarter\.poker|supabase\.co|localhost|127\.0\.0\.1)$/.test(url.hostname), (route) => route.abort());
  await context.addInitScript(({ value, plant }) => {
    try {
      if (plant && !localStorage.getItem('smarter-poker-auth')) localStorage.setItem('smarter-poker-auth', value);
    } catch { /* about:blank */ }
    const shown = () => {
      const tour = document.querySelector<HTMLElement>('[data-first-table]');
      const topAt = (x: number, y: number) => document.elementFromPoint(x, y);
      const boom = document.querySelector('video[src*="/intro/"]');
      const names = [
        boom && 'opening',
        // The header must never be the topmost thing while the opening plays.
        boom && topAt(innerWidth / 2, 24)?.closest('header, [data-header-theme]') && 'HEADER-OVER-OPENING',
        tour?.dataset.tutorialOpen === 'true' && 'tutorial',
        document.querySelector('[data-testid=welcome-aboard-card]') && 'welcome-aboard',
        document.querySelector('[data-testid=choose-first-stop-card]') && 'first-stop',
        document.querySelector('[data-testid=pick-your-welcome-overlay]') && 'offer',
        document.querySelector('#signup-alias') && new URLSearchParams(location.search).get('profile') === 'social' && 'step-2',
        // The Reddit page's own cover sits over these while the opening is due.
        location.pathname.startsWith('/start') && !document.body?.classList.contains('opening') && document.querySelector('#bonus-panel:not([hidden])') && 'reddit-bonus',
        location.pathname.startsWith('/start') && !document.body?.classList.contains('opening') && document.querySelector('#account-panel:not([hidden])') && 'CREATE-ACCOUNT-FORM',
        /Welcome To Smarter\.Poker!/.test(document.querySelector('h1')?.textContent || '') && location.pathname.startsWith('/auth') && 'OLD-SUCCESS-CARD',
      ].filter(Boolean).join('+');
      if (names) {
        const log = JSON.parse(sessionStorage.getItem('__shown') || '[]');
        if (log.at(-1) !== names) sessionStorage.setItem('__shown', JSON.stringify([...log, names]));
      }
      requestAnimationFrame(shown);
    };
    requestAnimationFrame(shown);
  }, { value: JSON.stringify(session), plant: signedIn });
}

const shownSoFar = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('__shown') || '[]') as string[]);
// The log is written once per frame, so a card can be visible a moment before its
// frame is recorded. The log only grows: one wrong or extra entry never matches.
const expectShown = (page: Page, screens: string[]) => expect.poll(() => shownSoFar(page)).toEqual(screens);
const card = (page: Page, id: string) => page.locator(`[data-welcome="${id}"]`);
const skipTour = (page: Page) => page.getByRole('button', { name: 'Skip Tour' }).click();

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
test.setTimeout(120_000);

test('no referral code: opening, tutorial, Welcome Aboard, phone step, Choose Your First Stop', async ({ page, context }) => {
  const account: string[] = [];
  await stage(context, newSession(), true, account);
  await page.goto('/hub/welcome');
  await skipTour(page);
  await expect(page.getByTestId('welcome-aboard-card')).toBeVisible();
  await expectShown(page, ['opening', 'tutorial', 'welcome-aboard']);
  // This account was made today, inside or outside Dec 23 to 31.
  await expect(page.getByText(/When You Verify Your Phone$/)).toBeVisible();

  // Every drawn control is the topmost thing where it is drawn.
  for (const id of ['close', 'claim', 'kings-club', 'training', 'poker-near-me', 'skip']) {
    expect(await card(page, id).evaluate((el) => {
      const box = el.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === el;
    }), id).toBe(true);
  }
  await expect(page.locator('[data-header-theme]')).toHaveCount(0);

  await card(page, 'claim').click();
  await page.waitForURL(/\/hub\/verify-phone\?choice=phone/);
  await page.getByRole('button', { name: /Skip For Now/ }).first().click();
  await expect(page.getByTestId('choose-first-stop-card')).toBeVisible();
  await expectShown(page, ['opening', 'tutorial', 'welcome-aboard', 'first-stop']);
  await card(page, 'poker-near-me').click();
  await page.waitForURL(/\/hub\/poker-near-me\/lobby/);
  // Every step reached the account's record, in order.
  await expect.poll(() => [...new Set(account)]).toEqual(['opening', 'tutorial', 'welcome_card', 'claim', 'first_stop_card', 'poker_near_me']);
});

test('Skip returns the player to the page they were headed for', async ({ page, context }) => {
  await stage(context, newSession());
  await page.goto('/hub/welcome?next=%2Fhub%2Fhelp');
  await skipTour(page);
  await card(page, 'skip').click();
  await page.waitForURL(/\/hub\/help/);
});

test('with a referral code: the opening, then the offer, and nothing before either', async ({ page, context }) => {
  await stage(context, newSession({ referral_player_number: '1001' }));
  await page.goto('/hub/verify-phone?welcome=1&next=%2Fhub%2Fclub-arena%2F');
  await expect(page.getByTestId('pick-your-welcome-overlay')).toBeVisible();
  await expect.poll(() => shownSoFar(page)).toEqual(['opening', 'offer']);
  // The phone's reward is what THIS player is paid, in words, where the art has a space for it.
  const reward = page.locator('[data-phone-reward]');
  await expect(reward).toHaveText(/^(?:25 Free Chips & 500 Diamonds|500 Free Diamonds)$/);
  expect(await reward.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height > 8)).toBe(true);
  expect(await reward.locator('+ p').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the note stays inside its card').toBe(true);
  // The art starts below the site header: its Waiting Next pill was behind it.
  expect(await page.evaluate(() => document.querySelector('[data-testid=pick-your-welcome-overlay]')!.getBoundingClientRect().top
    >= (document.querySelector('[data-header-theme]')?.getBoundingClientRect().bottom ?? 0) - 1)).toBe(true);
});

test('a new player who lands on the World Hub goes to the screens for their lane', async ({ page, context }) => {
  await stage(context, newSession());
  await page.goto('/hub');
  await page.waitForURL(/\/hub\/welcome/);
  await skipTour(page);
  await expect(page.getByTestId('welcome-aboard-card')).toBeVisible();
  expect(await shownSoFar(page)).not.toContain('offer');
});

test('a World Hub that restarts its check while the account is still answering keeps the welcome', async ({ page, context }) => {
  // 2026-12-25, live only: the welcome was marked as shown before the account had
  // answered. The page settled its sign-in meanwhile, started again, read
  // "already shown" and left the player on the Hub. Every answer here is slow.
  await stage(context, newSession());
  await context.route(/\/api\/hub\/welcome-progress/, async (route) => {
    if (route.request().method() === 'GET') await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ json: { steps: [] } });
  });
  let asked = 0;
  page.on('request', (request) => {
    if (request.method() !== 'GET' || !/welcome-progress/.test(request.url())) return;
    asked += 1;
    // The restart, exactly as a settled profile causes it, mid-answer.
    if (asked === 1) void page.evaluate(() => { window.dispatchEvent(new CustomEvent('profile-updated')); }).catch(() => {});
  });
  await page.goto('/hub');
  await page.waitForURL(/\/hub\/welcome/);
});

test('an email signup with no code: the form, the opening, the tutorial, the card, and no old success card', async ({ page, context }) => {
  await stage(context, newSession(), false);
  await page.goto('/auth/signup');
  await page.locator('#signup-first-name').fill('Nora');
  await page.locator('#signup-last-name').fill('Newplayer');
  await page.locator('#signup-email').fill('new-player@example.com');
  await page.locator('#signup-password').fill('Fixture-only-Passphrase-41');
  await page.locator('form.bridge-signup-form button[type=submit]').click();
  await page.locator('#signup-birth-month').selectOption({ index: 3 });
  await page.locator('#signup-birth-year').selectOption({ index: 30 });
  // The live site already knows the visitor's city and shows it filled in.
  if (await page.locator('#signup-city').isVisible()) {
    await page.locator('#signup-city').fill('Chicago');
    await page.locator('#signup-state').selectOption({ index: 14 });
  }
  await page.locator('#signup-alias').fill('NewPlayer1');
  await page.locator('#signup-terms').check();
  await page.locator('form.bridge-signup-form button[type=submit]').click();
  await page.waitForURL(/\/hub\/welcome/, { timeout: 45_000 });
  await skipTour(page);
  await expect(page.getByTestId('welcome-aboard-card')).toBeVisible();
  await expectShown(page, ['opening', 'tutorial', 'welcome-aboard']);
});

test('a player outside the US starts on their own country code, and the menu only offers countries we text', async ({ page, context }) => {
  await stage(context, newSession());
  await context.route(/\/api\/sms\/send-otp/, (route) => route.fulfill({
    json: { success: true, channels: { sms: true, call: true, whatsapp: false }, homeDialCode: '+353' },
  }));
  await page.goto('/hub/verify-phone?choice=phone');
  const menu = page.getByRole('combobox', { name: 'Country Code' });
  await expect(menu).toHaveValue('+353');
  // The whole code fits, and the artwork's printed "US Mobile Number" is covered.
  expect(await menu.evaluate((el) => {
    const pen = document.createElement('canvas').getContext('2d')!;
    const style = getComputedStyle(el);
    pen.letterSpacing = style.letterSpacing;
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    return pen.measureText('+353').width <= el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  })).toBe(true);
  await expect(page.getByText('Mobile Phone Number', { exact: true })).toBeVisible();
  const offered = await menu.locator('option').evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
  expect(offered).toContain('+385');
  expect(offered).not.toContain('+91');
});

test('a second device, or a second visit, never shows the welcome cards or the referral offer again', async ({ page, context }) => {
  await stage(context, newSession(), true, ['opening', 'tutorial', 'welcome_card', 'skip']);
  const answered = page.waitForResponse(/\/api\/hub\/welcome-progress/);
  await page.goto('/hub');
  await answered;
  await page.waitForTimeout(2500);
  expect(new URL(page.url()).pathname).toBe('/hub');
  expect((await shownSoFar(page)).join()).not.toMatch(/offer|welcome-aboard/);
});

test('without its artwork the card still has readable words and working buttons', async ({ page, context }) => {
  await stage(context, newSession());
  await context.route(/\/images\/onboarding\//, (route) => route.abort());
  await page.goto('/hub/welcome');
  await skipTour(page);
  await expect(page.locator('[data-plain]')).toBeVisible();
  for (const id of ['close', 'claim', 'kings-club', 'training', 'poker-near-me', 'skip']) {
    const button = card(page, id);
    await expect(button).toBeVisible();
    expect(await button.evaluate((el) => {
      const [r, g, b, a = 1] = (getComputedStyle(el).color.match(/[\d.]+/g) || []).map(Number);
      return a > 0 && parseFloat(getComputedStyle(el).fontSize) + r + g + b > 0 && el.getBoundingClientRect().height >= 44;
    }), id).toBe(true);
  }
  await card(page, 'claim').click();
  await page.waitForURL(/\/hub\/verify-phone\?choice=phone/);
});

test('a sign-in sheet that plays no opening of its own: Step 2 comes after it', async ({ page, context }) => {
  await stage(context, newSession());
  await context.route(/\/api\/profile\/signup-details/, (route) => {
    // A code from another link is refused; the page then asks without it.
    if (route.request().postDataJSON().referralExpected) return route.fulfill({ status: 409, json: { error: 'Your Referral Could Not Be Confirmed.' } });
    return route.fulfill({ json: { success: true, referral: null, next: '/hub/welcome' } });
  });
  await page.goto('/auth/signup?profile=social&next=%2Fhub%2Fwelcome&signup_referral=OTHERLINK');
  await expect(page.locator('#signup-alias')).toBeVisible();
  await expectShown(page, ['opening', 'step-2']);
});

test('a Facebook account with no email: the invite is held first, and the link comes back to Step 2', async ({ page, context }) => {
  const session = newSession();
  Object.assign(session.user, { email: '', last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'facebook' }, user_metadata: {} });
  await stage(context, session);
  const invite = '/hub/club-arena/invite/shark?ref=1&i=ABC1234';
  const offer = `/hub/verify-phone?welcome=1&next=${encodeURIComponent(invite)}`;
  const order: string[] = [];
  let sent: URL | null = null;
  let answers = [503, 200];
  await context.route(/\/api\/profile\/signup-details/, (route) => {
    const body = route.request().postDataJSON();
    order.push(body.action);
    // Step 2 begins again on its own later; only the holds before the link are checked.
    if (!order.includes('email')) expect(body).toMatchObject({ next: offer, referralExpected: 'ABC1234' });
    return route.fulfill({ status: answers.shift() ?? 200, json: { success: true, referral: null, next: offer } });
  });
  await context.route(/\/auth\/v1\/user/, (route) => {
    const request = route.request();
    if (request.method() !== 'PUT' || !request.postDataJSON().email) return route.fallback();
    order.push('email');
    sent = new URL(request.url());
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: session.user });
  });
  await page.goto(`/auth/callback?signup_profile=1&signup_referral=ABC1234&next=${encodeURIComponent(invite)}`);
  await page.getByLabel('Email Address').fill('new-player@example.com');
  await page.getByRole('button', { name: 'Send Confirmation Link' }).click();
  await expect(page.getByText('We Sent A Link To new-player@example.com')).toBeVisible();
  // The first save was refused, so it was saved again before any link went out.
  expect(order).toEqual(['begin', 'begin', 'email']);
  expect(new URL(sent!.searchParams.get('redirect_to')!).pathname).toBe('/auth/callback');
  await expect(page.getByRole('button', { name: /Send Again In \d+s/ })).toBeDisabled();

  // The link, opened: the account now has its address and what was held on it.
  Object.assign(session.user, { email: 'new-player@example.com', app_metadata: { provider: 'facebook', signup_profile_details_pending: true, signup_profile_next: offer } });
  await page.evaluate((value) => localStorage.setItem('smarter-poker-auth', value), JSON.stringify(session));
  answers = [];
  await page.goto('/auth/callback?signup_profile=1');
  await page.waitForURL((url) => url.pathname === '/auth/signup' && url.searchParams.get('next') === offer);
  await expect(page.locator('#signup-alias')).toBeVisible();
  await expectShown(page, ['opening', 'step-2']);
});

test('a player who left Step 2 and opens the World Hub goes back to it, not to the offer', async ({ page, context }) => {
  const session = newSession({ club_invite_code: 'ABC1234' });
  Object.assign(session.user, { app_metadata: { provider: 'google', signup_profile_details_pending: true } });
  await stage(context, session);
  await context.route(/\/api\/profile\/signup-details/, (route) => route.fulfill({ json: { success: true, referral: null, next: '/hub/verify-phone?welcome=1' } }));
  await page.goto('/hub');
  await page.waitForURL(/\/auth\/signup\?profile=social/);
  await expect(page.locator('#signup-alias')).toBeVisible();
  await expectShown(page, ['opening', 'step-2']);
});

test('a verified player who still owes Step 2 is asked once, under the name and portrait they play with', async ({ page, context }) => {
  const session = newSession({ club_invite_code: 'ABC1234', phone_prompt_dismissed_at: '2026-12-25T00:00:00Z' });
  Object.assign(session.user, { app_metadata: { provider: 'google', signup_profile_details_pending: true } });
  await stage(context, session);
  await context.route(/\/rest\/v1\/profiles/, (route) => {
    if (/username=/.test(route.request().url())) return route.fallback();
    const profile = { id: PLAYER, username: 'froggyxx420', phone_verified: true, is_vip: false, vip_tier: null };
    const one = (route.request().headers().accept || '').includes('pgrst.object');
    return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: one ? profile : [profile] });
  });
  await context.route(/\/api\/profile\/signup-details/, (route) => route.fulfill({ json: { success: true, referral: null, next: '/hub/verify-phone?welcome=1', chosen: { username: 'froggyxx420', keepsAvatar: true } } }));
  await page.goto('/hub');
  await page.waitForURL(/\/auth\/signup\?profile=social/);
  await expect(page.locator('#signup-alias')).toHaveValue('froggyxx420');
  await expect(page.getByText('Keep Your Poker Avatar, Or Pick A New One')).toBeVisible();
  await expect(page.getByTestId('signup-avatar-picker').locator('[aria-checked=true]')).toHaveCount(0);
  await expectShown(page, ['opening', 'step-2']);
  // Leaving it does not bounce them back in the same visit.
  await page.goto('/hub');
  await page.waitForTimeout(3000);
  expect(new URL(page.url()).pathname).toBe('/hub');
});

for (const lane of ['the welcome', 'Step 2'] as const) {
  test(`a World Hub check that runs while the player is leaving for ${lane} starts nothing`, async ({ page, context }) => {
    const session = newSession();
    if (lane === 'Step 2') Object.assign(session.user, { app_metadata: { provider: 'google', signup_profile_details_pending: true } });
    await stage(context, session);
    await context.route(/\/api\/profile\/signup-details/, (route) => route.fulfill({ json: { success: true, referral: null, next: '/hub/welcome' } }));
    // The next page is slow to arrive, as on a weak connection.
    await context.route(/\/_next\/.*(?:hub\/welcome|auth\/signup)[^/]*\.(?:js|json)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue().catch(() => {});
    });
    await context.addInitScript(() => {
      let told = false;
      const timer = setInterval(() => {
        if (told || !location.pathname.startsWith('/hub') || sessionStorage.getItem('phone_prompt_shown') !== '1') return;
        told = true;
        clearInterval(timer);
        window.dispatchEvent(new Event('profile-updated'));
      }, 5);
    });
    await page.goto('/hub');
    await page.waitForURL(lane === 'Step 2' ? /\/auth\/signup\?profile=social/ : /\/hub\/welcome/);
    const screens = lane === 'Step 2' ? ['opening', 'step-2'] : ['opening', 'tutorial'];
    await expect.poll(async () => (await shownSoFar(page)).length).toBeGreaterThanOrEqual(2);
    expect((await shownSoFar(page)).slice(0, 2)).toEqual(screens);
  });
}

test('back on the Reddit page from Google: the opening, then the bonus, never the signup form', async ({ page, context }) => {
  await stage(context, newSession());
  let asked = 0;
  await context.route(/\/api\/reddit\/claim-welcome-bonus/, (route) => {
    asked += 1;
    // The first answer is lost on the way.
    return asked === 1 ? route.abort() : route.fulfill({ json: { ok: true, bonus: { granted: true, diamonds: 500, chips: 25 } } });
  });
  await page.goto('/start/signup?claim=1');
  await expect(page.locator('#bonus-panel')).toBeVisible();
  await expect(page.getByText('Reddit Bonus Unlocked')).toBeVisible();
  await expectShown(page, ['opening', 'reddit-bonus']);
  expect(await page.evaluate((id) => localStorage.getItem(`sp:first-opening:v1:${id}`), PLAYER)).toBe('1');
});

test('on a phone turned sideways the card is words a player can read, and Escape closes it', async ({ page, context }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await stage(context, newSession());
  await page.goto('/hub/welcome?step=first-stop');
  await expect(page.locator('[data-testid=choose-first-stop-card][data-plain]')).toBeVisible();
  await card(page, 'poker-near-me').scrollIntoViewIfNeeded();
  await expect(card(page, 'poker-near-me')).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.waitForURL(/\/hub(?:$|\?)/);
});

test('a refused code says so where the player is looking, and checks the number that was texted', async ({ page, context }) => {
  await stage(context, newSession());
  await context.route(/\/api\/sms\/send-otp/, (route) => route.fulfill({
    json: route.request().method() === 'POST'
      ? { success: true, channel: 'sms', phone: '+33612345678', messageId: null }
      : { success: true, channels: { sms: true, call: true, whatsapp: false }, homeDialCode: '+1' },
  }));
  let checked = '';
  await context.route(/\/api\/sms\/verify-otp/, (route) => {
    checked = route.request().postDataJSON().phone;
    return route.fulfill({ status: 400, json: { success: false, invalid: true, error: 'Invalid verification code. 4 attempts remaining.' } });
  });
  await page.goto('/hub/verify-phone?choice=phone');
  await page.locator('#vp-phone').fill('+33 6 12 34 56 78');
  await page.getByRole('button', { name: 'Send Verification Code' }).click();
  await page.locator('#vp-code').fill('123456');
  await page.getByRole('button', { name: 'Verify And Claim' }).click();
  await expect(page.locator('#verification-error')).toBeInViewport();
  expect(await page.getByRole('button', { name: 'Verify And Claim' }).locator('span').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'no letter is cut off').toBe(true);
  expect(checked).toBe('+33612345678');
});

// 42 of 171 verified players never played, 36 of them holding chips (2026-12-26).
test('a player with chips is offered one game they can afford, and always has a way to the lobby', async ({ page, context }, testInfo) => {
  const arena: string[] = [];
  const offer = { kind: 'table', id: 't1', name: 'NLH 0.10/0.25 Classic', cost: 12.5, chips: 25, clubId: 'c1', club: 'KINGS CLUB' };
  let answer: object = { club: { id: 'c1', name: 'KINGS CLUB' }, firstGame: offer };
  await stage(context, newSession());
  await context.route(/\/api\/hub\/my-games/, (route) => route.fulfill({ json: answer }));
  await context.route(/\/hub\/club-arena\//, (route) => { arena.push(new URL(route.request().url()).pathname + new URL(route.request().url()).search); return route.fulfill({ contentType: 'text/html', body: 'Arena' }); });
  await page.goto('/hub/take-a-seat');
  await expect(page.getByRole('heading', { name: 'NLH 0.10/0.25 Classic' })).toBeVisible();
  await expect(page.getByText('In Your KINGS CLUB Wallet')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('take-a-seat.png') });
  await expect(page.getByText('A Seat Is Open. Sit Down With 12.5 Chips.')).toBeVisible();
  await expect(page.locator('[data-header-theme]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Take A Seat' }).click();
  await expect.poll(() => arena).toEqual(['/hub/club-arena/table/t1?buyin=1']);

  answer = { club: { id: 'c1' }, firstGame: { ...offer, kind: 'waitlist' } };
  await page.goto('/hub/take-a-seat');
  await expect(page.getByRole('button', { name: 'Join The Waiting List' })).toBeVisible();
  answer = { club: { id: 'c1' } };
  await page.goto('/hub/take-a-seat');
  await expect.poll(() => arena.at(-1)).toBe('/hub/club-arena/?welcome=chips&lobby=1');
});

// The whole way: a code, the chips, and the table they open (2027-01-01). Before this the
// chips were on screen for two seconds and the page left by itself.
test('a verified phone shows the chips with a seat behind the button, and waits for the tap', async ({ page, context }, testInfo) => {
  const arena: string[] = [];
  await stage(context, newSession());
  await context.route(/\/api\/sms\/send-otp/, (route) => route.fulfill({
    json: route.request().method() === 'POST'
      ? { success: true, channel: 'sms', phone: '+13125550123', messageId: null }
      : { success: true, channels: { sms: true, call: true, whatsapp: false }, homeDialCode: '+1' },
  }));
  await context.route(/\/api\/sms\/verify-otp/, (route) => route.fulfill({ json: { success: true, packageStatus: 'granted', welcomeDiamonds: 500, promoChipsGranted: 25, promoChipsStatus: 'granted' } }));
  await context.route(/\/api\/hub\/my-games/, (route) => route.fulfill({ json: { club: { id: 'c1', name: 'KINGS CLUB' }, firstGame: { kind: 'table', id: 't1', name: 'NLH 0.10/0.25 Classic', cost: 10, chips: 25, clubId: 'c1', club: 'KINGS CLUB' } } }));
  await context.route(/\/hub\/club-arena\//, (route) => { arena.push(new URL(route.request().url()).pathname + new URL(route.request().url()).search); return route.fulfill({ contentType: 'text/html', body: 'Arena' }); });
  await page.goto('/hub/verify-phone?choice=phone');
  await page.locator('#vp-phone').fill('3125550123');
  await page.getByRole('button', { name: 'Send Verification Code' }).click();
  await page.locator('#vp-code').fill('123456');
  await page.getByRole('button', { name: 'Verify And Claim' }).click();
  const seat = page.getByRole('button', { name: 'Take A Seat' });
  await expect(seat).toBeInViewport();
  await expect(page.getByText('Free Chips', { exact: true })).toBeVisible();
  await expect(page.getByText('+500 Diamonds Added Too')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('chips-landed.png') });
  // Longer than the two seconds after which the old receipt left.
  await page.waitForTimeout(3000);
  expect(arena).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(seat).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('chips-landed-computer.png') });
  await seat.click();
  await expect.poll(() => arena).toEqual(['/hub/club-arena/table/t1?buyin=1']);
});
