/**
 * Paced batching queue for Offerwall `view` impressions on Earn Diamonds.
 *
 * `POST /api/offerwall/activity` shares `LIMITS.write` (30/min, 80% near-miss
 * at 24/min) with interactive offer starts/clicks. Scrolling 60-100 offer cards
 * previously fired one unpaced POST per card via IntersectionObserver.
 *
 * This batcher coalesces view impressions into chunks of up to 25 offers and
 * enforces a minimum 3,500 ms start-to-start spacing between POSTs:
 *   mostCallsInWindow(3500, 60_000) = 18/min < 24/min near-miss threshold.
 */

export const OFFERWALL_VIEW_BATCH_SIZE = 25;
export const OFFERWALL_VIEW_SERVER_MAX_BATCH = 50;
export const OFFERWALL_VIEW_MIN_GAP_MS = 3500;
export const OFFERWALL_VIEW_COALESCE_MS = 120;

export function createOfferwallViewBatcher({
  batchSize = OFFERWALL_VIEW_BATCH_SIZE,
  minGapMs = OFFERWALL_VIEW_MIN_GAP_MS,
  coalesceMs = OFFERWALL_VIEW_COALESCE_MS,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  sendBatch,
} = {}) {
  const cap = Math.max(1, Math.min(Number(batchSize) || OFFERWALL_VIEW_BATCH_SIZE, OFFERWALL_VIEW_SERVER_MAX_BATCH));
  const gap = Math.max(1, Number(minGapMs) || OFFERWALL_VIEW_MIN_GAP_MS);
  const initialDelay = Math.max(0, Number(coalesceMs) || 0);

  const queue = [];
  const queuedKeys = new Set();
  let timer = null;
  let lastFlushAt = -Infinity;
  let disposed = false;

  function cancelTimer() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }

  function drainChunk({ unloading = false } = {}) {
    if (!queue.length) return null;
    const chunk = queue.splice(0, cap);
    for (const item of chunk) {
      queuedKeys.delete(`${item.provider}:${item.offerId}`);
    }
    lastFlushAt = now();
    if (typeof sendBatch === 'function') {
      Promise.resolve(sendBatch(chunk, { unloading })).catch(() => {});
    }
    return chunk;
  }

  function schedule() {
    if (disposed || timer !== null || queue.length === 0) return;
    const currentNow = now();
    const elapsed = lastFlushAt === -Infinity ? Infinity : currentNow - lastFlushAt;
    const waitMs = elapsed >= gap
      ? initialDelay
      : Math.max(initialDelay, gap - elapsed);

    timer = setTimer(() => {
      timer = null;
      if (disposed || queue.length === 0) return;
      const tickNow = now();
      const tickElapsed = lastFlushAt === -Infinity ? Infinity : tickNow - lastFlushAt;
      if (tickElapsed < gap) {
        schedule();
        return;
      }
      drainChunk({ unloading: false });
      if (queue.length > 0) {
        schedule();
      }
    }, waitMs);
  }

  return {
    enqueue(viewItem) {
      if (disposed || !viewItem) return false;
      const provider = String(viewItem.provider || '').trim().toLowerCase();
      const offerId = String(viewItem.offerId || '').trim();
      if (!provider || !offerId) return false;
      const dedupeKey = `${provider}:${offerId}`;
      if (queuedKeys.has(dedupeKey)) return false;
      queuedKeys.add(dedupeKey);
      queue.push({
        provider: viewItem.provider,
        offerId,
        ...(viewItem.title ? { title: viewItem.title } : {}),
        ...(viewItem.category ? { category: viewItem.category } : {}),
        ...(viewItem.listingProof ? { listingProof: viewItem.listingProof } : {}),
      });
      schedule();
      return true;
    },

    /**
     * Best-effort flush on tab hide or component unmount: only dispatches
     * immediately when at least `minGapMs` has elapsed since `lastFlushAt`,
     * so rapid visibility toggles can never exceed the closed-window budget.
     */
    flushIfDue({ unloading = false } = {}) {
      if (queue.length === 0) return null;
      const currentNow = now();
      const elapsed = lastFlushAt === -Infinity ? Infinity : currentNow - lastFlushAt;
      if (elapsed < gap) {
        if (!unloading) schedule();
        return null;
      }
      cancelTimer();
      const sent = drainChunk({ unloading });
      if (!unloading && queue.length > 0) {
        schedule();
      }
      return sent;
    },

    dispose({ flush = true } = {}) {
      if (flush && queue.length > 0) {
        this.flushIfDue({ unloading: true });
      }
      disposed = true;
      cancelTimer();
      queue.length = 0;
      queuedKeys.clear();
    },

    pendingCount() {
      return queue.length;
    },
  };
}
