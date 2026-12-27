// POKER ACADEMY DEVICE PASS BEFORE RELEASE
// ===========================================================================
// Runs the key Academy flows under Playwright's phone emulation, in two
// projects of playwright.config.ts:
//   academy-device-iphone  iPhone 13 (WebKit engine, touch, 390x664 CSS px, DPR 3)
//   academy-device-pixel   Pixel 7   (Chromium engine, touch, 412x839 CSS px, DPR 2.625)
// Flows: open a lesson and turn a page by tapping, play the recorded page
// voice, change Text Size, save a chapter offline (and the storage it relies
// on: Cache Storage, IndexedDB, the storage quota), and open and close Ask
// About This Page.
//
// This is the strongest honest substitute for real devices, not a real
// device. Emulation cannot catch: iOS Safari's real media stack (Linux WebKit
// decodes AAC through GStreamer, not Apple's decoders), the silent switch and
// audio session interruptions (calls, other apps), real touch latency and
// scroll physics, the on-screen keyboard and the home indicator's real safe
// area, real storage quotas and eviction (iOS evicts script-written storage
// after seven days without a visit; installed web apps differ), low memory
// tab reloads, thermal throttling, real network conditions and fonts or
// rendering that differ between the real browsers and these engines.
// ===========================================================================
import { test, expect, Page, devices } from '@playwright/test';
import { installRealtimeSessionGuard } from './fixtures/realtimeSessionGuard';
import { MOCK_UID, installMockAuthAndAcademyRoutes } from './fixtures/academyMockLearner';
import { VOICE_BASE, VOICE_M4A } from './fixtures/academyVoice';
import { authoredKeyFor } from '../src/content/academy/activities/authoredKey.mjs';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.setTimeout(60000);

test.beforeEach(async ({ context }) => {
  await installRealtimeSessionGuard(context);
  // In the credential-free build, WebKit reports CORS failures for the
  // shell's profile and presence lookups. Only the placeholder host is a
  // fixture. Keep the real media origin and all Academy routes untouched.
  await context.route(/^https:\/\/placeholder\.supabase\.co\/rest\/v1\/(?:profiles|user_avatars|notifications|rpc\/fn_update_presence)(?:\?|$)/, route =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
      json: route.request().url().includes('/rpc/') ? null : [],
    }));

  await context.route(/\/api\/training\/academy\/(?:telemetry|tutor)(?:[/?#]|$)/, async (route) => {
    await route.continue({
      headers: {
        ...route.request().headers(),
        'x-academy-synthetic-test': '1',
      },
    });
  });
});

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const COURSE = `${BASE}/hub/training/academy/phase-1/course-1-1?lesson=lesson-1-1-1`;
const reader = (page: Page) => page.locator('article[data-academy-reader]');
const pager = (page: Page) => reader(page).getByRole('navigation', { name: 'Lesson pages' });
const teaching = (page: Page) => reader(page).locator('[data-reader-screen="teaching"]');
const go = (page: Page, url: string) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
const width = (page: Page) => page.viewportSize()?.width || 0;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe('Poker Academy On Phones (iPhone WebKit And Pixel Chromium Emulation)', () => {
  test('the emulated device is a touch phone', async ({ page, browserName }, info) => {
    const expected = info.project.name === 'academy-device-iphone'
      ? { engine: 'webkit', device: devices['iPhone 13'] }
      : { engine: 'chromium', device: devices['Pixel 7'] };
    expect(browserName).toBe(expected.engine);
    await go(page, `${BASE}/hub/training/academy`);
    const env = await page.evaluate(() => ({
      maxTouchPoints: navigator.maxTouchPoints,
      touchEvents: 'ontouchstart' in window,
      coarse: matchMedia('(pointer: coarse)').matches,
      dpr: window.devicePixelRatio,
      width: window.innerWidth,
      ua: navigator.userAgent,
    }));
    // Linux WebKit does not report every touch signal a real iPhone does
    // (measured: it fails at least one of these), so the flags are recorded and
    // at least one must say touch; every other test here drives the page with
    // tap(), which Playwright refuses on a context without touch.
    test.info().annotations.push({ type: 'touch-signals', description: JSON.stringify({ maxTouchPoints: env.maxTouchPoints, touchEvents: env.touchEvents, coarse: env.coarse }) });
    expect(env.maxTouchPoints > 0 || env.touchEvents || env.coarse, 'the page sees a touch device').toBe(true);
    if (expected.engine === 'chromium') expect(env.maxTouchPoints > 0 && env.touchEvents && env.coarse).toBe(true);
    expect(env.dpr).toBe(expected.device.deviceScaleFactor);
    expect(env.width).toBe(expected.device.viewport.width);
    expect(env.ua).toContain(info.project.name === 'academy-device-iphone' ? 'iPhone' : 'Android');
  });

  test('a lesson opens, reads at phone size and turns its page with a tap', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    expect((await go(page, COURSE))?.status()).toBe(200);
    await expect(reader(page).getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 });
    await expect(teaching(page)).toHaveAttribute('data-reader-page', '1');
    const body = await reader(page).locator('h1 + p').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(body, 'lesson text is readable on a phone').toBeGreaterThanOrEqual(16);
    const next = pager(page).getByRole('button', { name: /^Next\b/ });
    const box = await next.boundingBox();
    expect(box?.height, 'a thumb-sized Next').toBeGreaterThanOrEqual(44);
    expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(width(page));
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await next.tap();
    await expect(teaching(page)).toHaveAttribute('data-reader-page', '2');
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Listen plays the recorded page voice through a real audio element after a tap', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const hash = 'c3'.repeat(32);
    const file = VOICE_BASE + '/en/' + hash + '.m4a';
    await page.route('**/academy/voice/phase-1.json', (route) => route.fulfill({ json: {
      group: 'phase-1', base: VOICE_BASE,
      lessons: { [authoredKeyFor('lesson-1-1-1') as string]: { 0: { en: hash }, 1: { en: hash } } },
    } }));
    const audioRequests: string[] = [];
    await page.route(VOICE_BASE + '/**', (route) => {
      audioRequests.push(route.request().url());
      return route.fulfill({ status: 200, body: VOICE_M4A, headers: {
        'content-type': 'audio/mp4', 'access-control-allow-origin': '*', 'accept-ranges': 'bytes',
      } });
    });
    await go(page, COURSE);
    const voice = reader(page).locator('[data-academy-voice]');
    const audio = voice.locator('audio');
    const listen = voice.getByRole('button', { name: 'Listen', exact: true });
    await expect(listen).toBeVisible({ timeout: 30000 });
    // Nothing sounds before the learner's own tap (phones refuse it anyway).
    expect(await audio.getAttribute('src')).toBeNull();
    for (const button of await voice.getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(width(page));
    }
    const support = await audio.evaluate((el: HTMLAudioElement) => el.canPlayType('audio/mp4; codecs="mp4a.40.2"'));
    test.info().annotations.push({ type: 'aac-support', description: support || 'none' });
    await listen.tap();
    await expect(voice).toHaveAttribute('data-voice-status', 'playing');
    expect(await audio.getAttribute('src')).toBe(file);
    expect(audioRequests).toContain(file);
    if (support) {
      // The engine decodes AAC: the recording really advances.
      await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime > 0), { timeout: 15000 }).toBe(true);
    }
    await voice.getByRole('button', { name: 'Pause', exact: true }).tap();
    await expect(voice).toHaveAttribute('data-voice-status', 'paused');
    expect(await audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Text Size enlarges the lesson text and never widens the phone page', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    const copy = () => reader(page).locator('[data-narration="copy"]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    await go(page, COURSE + '&step=2');
    await expect(teaching(page)).toHaveAttribute('data-reader-page', '2', { timeout: 30000 });
    const before = await copy();
    await go(page, COURSE + '&tab=lab');
    await page.getByRole('button', { name: /^Open .*Command Menu$/i }).first().tap();
    const group = page.locator('[data-academy-setting="sp-academy-text-size"]');
    await expect(group).toBeVisible();
    await group.getByRole('button', { name: 'Extra Large', exact: true }).tap();
    await expect(group.getByRole('button', { name: 'Extra Large', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await go(page, COURSE + '&step=2');
    await expect(reader(page)).toHaveAttribute('data-text-size', 'xl');
    await expect.poll(copy).toBeGreaterThan(before);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    // The choice survives a reload on the device.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sp_academy_prefs_v1') || '{}').fontSize)).toBe('xl');
  });

  test('saving a chapter offline is honest, and the storage it needs works on the device', async ({ page, browserName }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    expect((await go(page, `${BASE}/hub/training/academy`))?.status()).toBe(200);
    // The chapter pack is written to Cache Storage, the progress queue to
    // localStorage and IndexedDB is used by the header and offline queues.
    const storage = await page.evaluate(async (voice) => {
      const out: Record<string, unknown> = {};
      const estimate = await navigator.storage?.estimate?.();
      out.quota = estimate?.quota || 0;
      out.usage = estimate?.usage || 0;
      out.persistApi = typeof navigator.storage?.persist === 'function';
      const cache = await caches.open('sp-academy-device-probe');
      const bytes = new Uint8Array(voice);
      await cache.put('/academy/device-probe.m4a', new Response(bytes, { headers: { 'content-type': 'audio/mp4' } }));
      const back = await cache.match('/academy/device-probe.m4a');
      out.cacheRoundTrip = back ? (await back.arrayBuffer()).byteLength : -1;
      out.cacheType = back?.headers.get('content-type') || '';
      await caches.delete('sp-academy-device-probe');
      out.indexedDb = await new Promise((resolve) => {
        const req = indexedDB.open('sp-academy-device-probe', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('s');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('s', 'readwrite');
          tx.objectStore('s').put({ ok: true }, 'k');
          tx.oncomplete = () => { db.close(); indexedDB.deleteDatabase('sp-academy-device-probe'); resolve(true); };
          tx.onerror = () => resolve(false);
        };
        req.onerror = () => resolve(false);
      });
      return out;
    }, [...VOICE_M4A]);
    test.info().annotations.push({ type: 'storage-quota-bytes', description: String(storage.quota) });
    expect(storage.cacheRoundTrip, 'Cache Storage keeps an audio file byte for byte').toBe(VOICE_M4A.length);
    expect(storage.cacheType).toBe('audio/mp4');
    expect(storage.indexedDb).toBe(true);
    // A chapter with its voice and clips is tens of megabytes; the quota must hold it.
    // Linux WebKit has no navigator.storage.estimate() (real Safari does), so
    // the quota is asserted where the engine reports one and recorded otherwise.
    if (browserName === 'chromium' || Number(storage.quota) > 0) {
      expect(Number(storage.quota), 'storage quota').toBeGreaterThan(100 * 1024 * 1024);
    }

    // Service workers are blocked here, so the reader worker cannot be
    // reached: the save must say so and must never claim the chapter is ready.
    const nav = page.getByRole('navigation', { name: 'Poker Academy', exact: true });
    await nav.getByRole('link', { name: 'Chapters', exact: true }).tap();
    const save = page.getByRole('button', { name: /Save Chapter 1 Offline/i });
    await expect(save).toBeVisible({ timeout: 30000 });
    const box = await save.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await save.tap();
    await expect(page.getByText(/Offline Reader Is Not Available On This Device Yet/i)).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: /Offline Ready/i })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('sp_academy_phase_pack_v1:phase-1'))).toBeNull();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });

  test('Ask About This Page opens a sheet that fits the phone and closes back to its button', async ({ page }) => {
    await installMockAuthAndAcademyRoutes(page, MOCK_UID, 'lesson-1-1-2');
    await go(page, COURSE + '&step=1');
    await expect(teaching(page)).toHaveAttribute('data-reader-page', '1', { timeout: 30000 });
    const ask = page.getByRole('button', { name: 'Ask About This Page', exact: true });
    await expect(ask).toBeVisible();
    const tutor = page.waitForRequest((r) => r.url().endsWith('/api/training/academy/tutor') && r.method() === 'POST');
    await ask.tap();
    const sheet = page.getByRole('dialog', { name: /Asking About:/ });
    await expect(sheet).toBeVisible();
    const sheetBox = await sheet.boundingBox();
    expect((sheetBox?.x || 0) >= -1 && (sheetBox?.x || 0) + (sheetBox?.width || 0) <= width(page) + 1, 'the sheet fits the phone width').toBe(true);
    await sheet.getByRole('button', { name: 'Explain this page like I am brand new' }).first().tap();
    expect((await tutor).postDataJSON()).toMatchObject({ lessonId: 'lesson-1-1-1', pageIndex: 0 });
    await expect(sheet.getByText(/This Page In Plain Words/)).toBeVisible({ timeout: 30000 });
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    const close = sheet.getByRole('button', { name: /^Close\b/i }).first();
    if (await close.count()) await close.tap();
    else await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(ask).toBeVisible();
  });
});
