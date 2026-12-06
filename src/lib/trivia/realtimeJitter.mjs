/**
 * Pure polling-jitter helper for Trivia 8 PM Nightly and 1v1 PvP clients.
 *
 * Without jitter, hundreds of clients connected to the same 8:00 PM CT
 * tournament round fire fallback status polls in lock-step (thundering herd).
 * Spreading delays across [1 - jitterRatio, 1 + jitterRatio] smooths edge/RPC
 * load while keeping worst-case staleness bounded.
 */

export const DEFAULT_POLL_JITTER_RATIO = 0.2;
export const DEFAULT_MIN_POLL_MS = 800;
export const DEFAULT_MAX_POLL_MS = 60_000;

/**
 * Compute a jittered poll interval in milliseconds.
 *
 * @param {number} baseMs
 * @param {{ jitterRatio?: number, minMs?: number, maxMs?: number, randomFn?: () => number }} [options]
 * @returns {number}
 */
export function computeJitteredPollDelay(
    baseMs,
    {
        jitterRatio = DEFAULT_POLL_JITTER_RATIO,
        minMs = DEFAULT_MIN_POLL_MS,
        maxMs = DEFAULT_MAX_POLL_MS,
        randomFn = Math.random,
    } = {},
) {
    const base = Number(baseMs);
    if (!Number.isFinite(base) || base <= 0) return Math.max(0, Math.round(minMs));

    const ratio = Number.isFinite(jitterRatio)
        ? Math.min(0.5, Math.max(0, jitterRatio))
        : DEFAULT_POLL_JITTER_RATIO;
    const rawRand = typeof randomFn === 'function' ? Number(randomFn()) : Math.random();
    const clampedRand = Number.isFinite(rawRand) ? Math.min(1, Math.max(0, rawRand)) : 0.5;
    const offset = (clampedRand * 2 - 1) * ratio;
    const jittered = Math.round(base * (1 + offset));

    const floor = Number.isFinite(minMs) ? Math.max(0, Math.min(minMs, base)) : 0;
    const ceil = Number.isFinite(maxMs) ? Math.max(floor, maxMs) : jittered;
    return Math.min(ceil, Math.max(floor, jittered));
}
