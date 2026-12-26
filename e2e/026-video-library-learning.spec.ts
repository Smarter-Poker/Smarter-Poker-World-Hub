import { test, expect, type Page, type Frame, type Locator } from '@playwright/test';

const VIDEO_ID = 'phase7v0000';
const TITLE = 'Daniel Negreanu Poker Decision';
const VIDEO = { id: VIDEO_ID, videoId: VIDEO_ID, source: 'HCL', sourceName: 'Channel Contract Poker', title: TITLE, tags: ['Daniel Negreanu'], type: 'cash', duration: '1:10', availabilityStatus: 'verified', embeddable: true, availabilityCheckedAt: new Date().toISOString() };

// The iframe retains the provider origin and emits messages from its actual
// contentWindow. This qualifies our protocol wiring, not YouTube playback.
const PROVIDER_DOCUMENT = `<!doctype html><title>Isolated Provider Contract</title><script>
window.contract = {commands: [], emit(event, info) { parent.postMessage(JSON.stringify({event, info}), '*'); }};
addEventListener('message', event => { try { const message = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; if (message.event === 'command') window.contract.commands.push(message); } catch {} });
</script>`;

async function fixtures(page: Page) {
    // The page's own 'load' event for the provider iframe is dispatched in the
    // parent separately from the frame's document load that Playwright waits
    // for (a cross-origin frame is out of process). When it lands after the
    // first provider message, PauseQuiz and WatchPlaybackTools reset their
    // ready state and the quiz button stays disabled. Record each iframe load
    // the page itself has seen, so provider() can wait for the fact.
    await page.addInitScript(() => {
        const seen = new WeakSet<Element>();
        (window as any).__providerFrameLoaded = (element: Element) => seen.has(element);
        document.addEventListener('load', event => {
            if (event.target instanceof HTMLIFrameElement) seen.add(event.target);
        }, true);
    });
    await page.route('https://www.youtube-nocookie.com/embed/**', route => route.fulfill({ contentType: 'text/html', body: PROVIDER_DOCUMENT }));
    await page.route('**/api/video-library/catalog**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data: [VIDEO], pagination: { total: 1, hasMore: false } }) }));
    await page.route('**/api/video-library/live**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data: [], checkedAt: new Date().toISOString(), unavailableChannels: 0 }) }));
}

async function provider(page: Page): Promise<Frame> {
    await expect(page.locator('iframe[src*="youtube-nocookie.com/embed/"]')).toHaveCount(1);
    const handle = await page.locator('iframe[src*="youtube-nocookie.com/embed/"]').elementHandle();
    const frame = await handle?.contentFrame();
    if (!frame) throw new Error('Actual Mounted Provider Frame Missing');
    await frame.waitForLoadState('load');
    await frame.waitForFunction(() => Boolean((window as any).contract));
    await expect.poll(() => page.locator('iframe[src*="youtube-nocookie.com/embed/"]').evaluate(element => Boolean((window as any).__providerFrameLoaded?.(element))), {
        message: 'the page dispatched its own load event for the provider iframe',
    }).toBe(true);
    return frame;
}

async function emit(frame: Frame, event: string, info: unknown) {
    await frame.evaluate(({ event, info }) => (window as any).contract.emit(event, info), { event, info });
}

async function commands(frame: Frame, func: string) {
    return frame.evaluate(func => (window as any).contract.commands.filter((command: any) => command.func === func).length, func);
}

async function geometry(page: Page) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const footer = page.getByRole('navigation', { name: /Video Library Footer/i });
    await expect.poll(() => footer.evaluate(element => Math.abs(element.getBoundingClientRect().bottom - innerHeight))).toBeLessThanOrEqual(1);
    await expect(page.locator('header').first()).toBeVisible();
}

// A real provider streams infoDelivery for as long as it plays, so a message
// that reaches the page before hydration attaches its listeners is simply
// superseded by the next one. The isolated provider emits only when told to,
// so keep reporting the same playing position until the page shows it has
// heard it (the quiz and the seek slider are both enabled) instead of
// emitting once and assuming. Re-sending an identical playing state is
// idempotent for both listeners.
async function ready(page: Page, frame: Frame, position = 10, stateEvent = true) {
    const quizButton = page.getByRole('region', { name: 'What Would You Do?', exact: true }).getByRole('button', { name: 'What Would You Do?', exact: true });
    const slider = page.getByRole('region', { name: 'Playback Tools', exact: true }).getByRole('slider', { name: 'Seek Video' });
    await expect(async () => {
        await emit(frame, 'infoDelivery', { currentTime: position, duration: 70, playerState: 1 });
        if (stateEvent) await emit(frame, 'onStateChange', 1);
        await expect(quizButton).toBeEnabled({ timeout: 1_000 });
        await expect(slider).toBeEnabled({ timeout: 1_000 });
    }, 'the page received the provider playing state').toPass({ timeout: 15_000 });
}
async function nativeClick(button: Locator) {
    await expect(button).toBeVisible();
    // A click on a disabled control waits for the whole test timeout and then
    // reports only "Test timeout of 30000ms exceeded". Name the cause instead.
    await expect(button).toBeEnabled();
    await expect.poll(() => button.evaluate(element => {
        element.scrollIntoView({ block: 'end', inline: 'nearest' });
        const footer = document.querySelector('[aria-label="Video Library Footer" i]');
        const footerHeight = footer?.getBoundingClientRect().height || 0;
        const before = element.getBoundingClientRect();
        const lowerEdge = innerHeight - footerHeight - 12;
        if (before.bottom > lowerEdge) window.scrollBy(0, before.bottom - lowerEdge);
        const bounds = element.getBoundingClientRect();
        const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        return hit === element || element.contains(hit);
    })).toBe(true);
    await button.click();
}

async function chooseAndContinue(page: Page, frame: Frame, stateInfoOnly = false) {
    await expect(page.getByRole('region', { name: 'Playback Tools', exact: true })).toHaveCount(1);
    const quiz = page.getByRole('region', { name: 'What Would You Do?', exact: true });
    await expect(quiz).toHaveCount(1);
    const originalIframe = await page.locator('iframe[src*="youtube-nocookie.com/embed/"]').elementHandle();
    const beforePause = await commands(frame, 'pauseVideo');
    await expect(quiz.getByRole('button', { name: 'What Would You Do?', exact: true })).toBeEnabled();
    await nativeClick(quiz.getByRole('button', { name: 'What Would You Do?', exact: true }));
    await expect.poll(() => commands(frame, 'pauseVideo')).toBe(beforePause + 1);
    await expect(quiz.getByText('Waiting For The Player To Pause.', { exact: true })).toBeVisible();
    if (stateInfoOnly) await emit(frame, 'infoDelivery', { playerState: 2 });
    else await emit(frame, 'onStateChange', 2);
    await nativeClick(quiz.getByRole('button', { name: 'Call', exact: true }));
    const reason = quiz.getByRole('textbox', { name: 'Why This Decision?' });
    await reason.fill('Compare the price with the range.');
    await expect(reason).toHaveValue('Compare the price with the range.');
    // The decision itself states that no solver answer is assigned; the standing intro moved
    // behind the watch page's "?" (Dan, 2026-11-27).
    await expect(quiz.getByText('No Correct Answer Is Assigned To This Hand. Continue Watching To Compare With The Video.', { exact: true })).toBeVisible();
    const buttons = quiz.getByRole('button');
    for (const button of await buttons.all()) {
        if (!(await button.isVisible())) continue;
        const bounds = await button.boundingBox();
        expect(bounds?.height).toBeGreaterThanOrEqual(44);
    }
    const beforePlay = await commands(frame, 'playVideo');
    await nativeClick(quiz.getByRole('button', { name: 'Continue Watching', exact: true }));
    await expect.poll(() => commands(frame, 'playVideo')).toBe(beforePlay + 1);
    await expect(quiz.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Playback Tools', exact: true })).toHaveCount(1);
    await expect(quiz).toHaveCount(1);
    expect(await originalIframe?.evaluate(element => element.isConnected && element === document.querySelector('iframe[src*="youtube-nocookie.com/embed/"]'))).toBe(true);
}

test.describe('Phase 7 Poker Learning', () => {
    test('library quiz pauses the actual frame, records a session decision and explicitly continues', async ({ page }) => {
        await fixtures(page);
        await page.goto('/hub/video-library', { waitUntil: 'commit' });
        await page.getByRole('link', { name: `Play ${TITLE}`, exact: true }).first().click();
        const frame = await provider(page);
        await ready(page, frame, 10, false);
        await chooseAndContinue(page, frame, true);
        await geometry(page);
    });

    test('standalone quiz cancels without resuming and resets when opening another video', async ({ page }) => {
        await fixtures(page);
        await page.goto(`/hub/video-library/watch/${VIDEO_ID}/daniel-negreanu-poker-decision`, { waitUntil: 'commit' });
        // The canonical watch player is already crawlable in server HTML.
        // Only the genuine isolated provider state below marks it PLAYING.
        const iframe = page.locator('iframe[src*="youtube-nocookie.com/embed/"]');
        await expect(iframe).toBeVisible();
        const source = await iframe.getAttribute('src');
        expect(new URL(source!).searchParams.get('autoplay')).toBe('0');
        await expect(page.locator('.vl-play-facade')).toHaveCount(0);
        const frame = await provider(page);
        expect(await commands(frame, 'playVideo')).toBe(0);
        await ready(page, frame);
        const quiz = page.getByRole('region', { name: 'What Would You Do?', exact: true });
        await expect(quiz.getByRole('checkbox', { name: 'Pause At Hand Markers' })).toBeVisible();
        const beforePause = await commands(frame, 'pauseVideo');
        const beforePlay = await commands(frame, 'playVideo');
        await nativeClick(quiz.getByRole('button', { name: 'What Would You Do?', exact: true }));
        await expect.poll(() => commands(frame, 'pauseVideo')).toBe(beforePause + 1);
        await emit(frame, 'onStateChange', 2);
        await nativeClick(quiz.getByRole('button', { name: 'Cancel Quiz', exact: true }));
        expect(await commands(frame, 'playVideo')).toBe(beforePlay);
        await emit(frame, 'onStateChange', 1);
        await chooseAndContinue(page, frame);
        await emit(frame, 'infoDelivery', { currentTime: 10 });
        await nativeClick(page.getByRole('button', { name: 'Mark This Hand', exact: true }));
        await nativeClick(quiz.getByRole('checkbox', { name: 'Pause At Hand Markers' }));
        await expect(quiz.getByRole('checkbox', { name: 'Pause At Hand Markers' })).toBeChecked();
        await emit(frame, 'infoDelivery', { currentTime: 8 });
        await emit(frame, 'onStateChange', 1);
        const beforeMarker = await commands(frame, 'pauseVideo');
        await emit(frame, 'infoDelivery', { currentTime: 11 });
        await expect.poll(() => commands(frame, 'pauseVideo')).toBe(beforeMarker + 1);
        await emit(frame, 'onStateChange', 2);
        await nativeClick(quiz.getByRole('button', { name: 'Cancel Quiz', exact: true }));
        await emit(frame, 'infoDelivery', { currentTime: 8 });
        await emit(frame, 'onStateChange', 1);
        await emit(frame, 'infoDelivery', { currentTime: 12 });
        await expect(page.getByRole('slider', { name: 'Seek Video' })).toHaveValue('12');
        await expect(page.getByRole('region', { name: 'Playback Tools', exact: true })).toHaveCount(1);
        await expect(quiz).toHaveCount(1);
        expect(await commands(frame, 'pauseVideo')).toBe(beforeMarker + 1);
        await expect(quiz.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0);
        await geometry(page);
        await nativeClick(page.getByRole('link', { name: /Daniel Negreanu Tournament Review/ }).first());
        await expect(page).toHaveURL(/\/watch\/phase7v0001\//);
        await expect(page.getByRole('heading', { name: 'Daniel Negreanu Tournament Review', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0);
    });

    test('public player page indexes only exact catalog names and navigates to its real watch route', async ({ page }) => {
        await fixtures(page);
        await page.goto('/hub/video-library', { waitUntil: 'commit' });
        await nativeClick(page.getByRole('link', { name: 'Poker Players', exact: true }));
        await expect(page).toHaveURL(/\/video-library\/players$/);
        await expect(page.getByRole('heading', { name: 'Poker Players', exact: true })).toBeVisible();
        await page.getByRole('link', { name: 'Daniel Negreanu', exact: true }).click();
        await expect(page).toHaveURL(/\/video-library\/players\/daniel-negreanu/);
        await expect(page.getByRole('heading', { name: 'Daniel Negreanu', exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Videos Naming Daniel Negreanu', exact: true })).toBeVisible();
        await expect(page.getByText('Unrelated River Decision', { exact: true })).toHaveCount(0);
        // The page explanation lives behind the mast's chrome "?" (src/lib/videoLibraryHelpSteps.mjs).
        await expect(page.getByText(/Videos Whose Published Titles Or Tags Name This Player/)).toHaveCount(0);
        // The player page may have been reached by a full load started before
        // the previous page hydrated, and a click before React binds the "?"
        // does nothing. Click until the explanation opens, never twice once it has.
        const help = page.getByRole('button', { name: 'Page Help', exact: true });
        const explanation = page.getByText('Videos Whose Published Titles Or Tags Name This Player. A Mention Does Not Establish Participation Or Results.', { exact: true });
        await expect(async () => {
            if (!(await explanation.isVisible())) await help.click({ timeout: 2_000 });
            await expect(explanation).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 15_000 });
        await page.keyboard.press('Escape');
        await expect(page.getByText(/Videos Whose Published Titles Or Tags Name This Player/)).toHaveCount(0);
        const link = page.getByRole('link', { name: `Watch ${TITLE}`, exact: true });
        await expect(link).toHaveAttribute('href', `/hub/video-library/watch/${VIDEO_ID}/daniel-negreanu-poker-decision`);
        expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await geometry(page);
        await link.click();
        await expect(page).toHaveURL(new RegExp(`/watch/${VIDEO_ID}/`));
        await expect(page.getByRole('heading', { name: TITLE, exact: true, level: 1 })).toBeVisible();
    });
});
