// Runs inside one certificate tab. Store clock readings across document reloads
// only in that tab. The report receives anonymous duration counts, never raw times.
export function installCatalogTiming({ origin, gameId, decisionSelector }) {
  if (location.origin !== origin || window.top !== window) return;
  const key = 'training-certificate-timing-v1';
  const selector = '[data-training-game-id="' + CSS.escape(gameId) + '"]';
  let clock = JSON.parse(sessionStorage.getItem(key) || 'null');
  const now = () => performance.timeOrigin + performance.now();
  const save = () => sessionStorage.setItem(key, JSON.stringify(clock));
  const visible = element => {
    if (!element?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
      && rect.top < innerHeight && rect.left < innerWidth;
  };

  // Frame sampling bounds the endpoint to the first visible frame seen by the
  // runner. During the middle hands a mutation schedules a new frame only if
  // the completion heading exists, so this adds no per-frame cost to gameplay.
  let frame = 0;
  const queueFrame = () => { if (!frame) frame = requestAnimationFrame(sample); };
  function sample() {
    frame = 0;
    if (!clock || clock.resultsAt) return;
    if (!clock.decisionAt) {
      const controls = document.querySelector(selector)?.querySelectorAll(decisionSelector) || [];
      if (!Array.from(controls).some(node => !node.disabled && visible(node))) return queueFrame();
      clock.decisionAt = now();
      save();
    }
    if (!clock.answerAt) return;
    const heading = document.querySelector('[data-training-visual-state="completion"] h1');
    if (heading?.textContent.trim() !== 'Session Results') return;
    if (!visible(heading)) return queueFrame();
    clock.resultsAt = now();
    save();
  }
  document.addEventListener('click', event => {
    const button = event.target?.closest?.('button');
    if (!event.isTrusted || !button) return;
    const play = button.matches('[data-training-play-game]') ? button : button.closest('[data-training-play-game]');
    if (play?.dataset.trainingPlayGame === gameId && (button === play || button.dataset.playGame === gameId)) {
      clock = { playAt: performance.timeOrigin + event.timeStamp };
      save();
      queueFrame();
    } else if (clock && !clock.resultsAt && button.closest(selector) && button.matches(decisionSelector)) {
      clock.answerAt = performance.timeOrigin + event.timeStamp;
      save();
      queueFrame();
    }
  }, true);
  new MutationObserver(() => {
    if (clock && !clock.resultsAt && (!clock.decisionAt || document.querySelector('[data-training-visual-state="completion"] h1'))) queueFrame();
  }).observe(document, { childList: true, subtree: true, attributes: true });
  if (clock) queueFrame();
}

export async function readCatalogTiming(page, timeout) {
  const handle = await page.waitForFunction(() => {
    const value = JSON.parse(sessionStorage.getItem('training-certificate-timing-v1') || 'null');
    if (!value?.resultsAt || !value?.decisionAt || !value?.answerAt) return null;
    const play = Math.round(value.decisionAt - value.playAt);
    const finish = Math.round(value.resultsAt - value.answerAt);
    if (![play, finish].every(ms => Number.isSafeInteger(ms) && ms >= 0)) return null;
    return { playToFirstVisibleDecisionMs: play, finalActivationToVisibleResultsMs: finish };
  }, undefined, { timeout });
  try { return await handle.jsonValue(); } finally { await handle.dispose(); }
}

export function summarizeCatalogTiming(samples) {
  const distribution = field => {
    const sorted = samples.map(sample => sample[field]).sort((a, b) => a - b);
    const counts = {};
    for (const ms of sorted) counts[ms] = (counts[ms] || 0) + 1;
    // Unlinked millisecond counts support exact percentiles across shards.
    return counts;
  };
  return {
    sampleCount: samples.length,
    playToFirstVisibleDecisionMs: distribution('playToFirstVisibleDecisionMs'),
    finalActivationToVisibleResultsMs: distribution('finalActivationToVisibleResultsMs'),
  };
}
