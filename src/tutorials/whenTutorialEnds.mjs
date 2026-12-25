// The First Table host marks its element data-tutorial-open while the tutorial
// is on screen and clears it when the player finishes or skips.
/** Resolves when the open First Table tutorial is finished or skipped. */
export function whenTutorialEnds(doc, signal) {
    return new Promise((resolve) => {
        const host = doc?.querySelector?.('[data-first-table]');
        if (!host || host.dataset.tutorialOpen !== 'true' || typeof MutationObserver !== 'function') {
            resolve();
            return;
        }
        const done = () => {
            watcher.disconnect();
            resolve();
        };
        const watcher = new MutationObserver(() => {
            if (!host.isConnected || host.dataset.tutorialOpen !== 'true') done();
        });
        watcher.observe(host, { attributes: true, attributeFilter: ['data-tutorial-open'] });
        watcher.observe(doc.body, { childList: true });
        signal?.addEventListener('abort', done, { once: true });
    });
}

// The tutorial may take this long to appear before the welcome card goes ahead
// without it. Once it is on screen there is no limit: the player ends it.
export const TUTORIAL_LOAD_LIMIT_MS = 12000;

/**
 * Plays the first-visit tutorial and resolves when the player is done with it.
 * Always resolves: already seen, switched off, failed or too slow to load all
 * mean the next screen shows. A tab opened in the background waits until it is
 * looked at, because the player refuses to start hidden and would be skipped.
 */
export async function playTutorialOnce({ start, doc, signal, onShown, limitMs = TUTORIAL_LOAD_LIMIT_MS }) {
    if (doc?.hidden) {
        await new Promise((resolve) => {
            const look = () => { if (!doc.hidden) resolve(); };
            doc.addEventListener('visibilitychange', look, { signal });
            signal?.addEventListener('abort', resolve, { once: true });
        });
    }
    if (signal?.aborted) return;
    let timer;
    const limit = new Promise((resolve) => { timer = setTimeout(() => resolve(false), limitMs); });
    const shown = await Promise.race([Promise.resolve().then(start).catch(() => false), limit]);
    clearTimeout(timer);
    if (!shown) return;
    onShown?.();
    await whenTutorialEnds(doc, signal);
}
