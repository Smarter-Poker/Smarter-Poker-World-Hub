// Where a new player is in the first screens, kept on the ACCOUNT (2026-12-25).
// One row per player per step (public.welcome_flow_steps), written and read only
// through /api/hub/welcome-progress. It answers two questions: has this account
// already been shown the cards (a second device must not show them again), and
// where do new players stop (/admin/signup-health, New Player Screens).
// Never blocks a screen: a lost record is a lost count, nothing more.
export const WELCOME_STEPS = Object.freeze([
    'opening', 'tutorial', 'offer', 'welcome_card', 'claim', 'first_stop_card',
    'kings_club', 'training', 'poker_near_me', 'skip',
]);
export const WELCOME_PROGRESS_PATH = '/api/hub/welcome-progress';
/** How long the World Hub waits for the account's answer before using the device's. */
export const WELCOME_READ_LIMIT_MS = 2500;

const headers = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

/**
 * Fire and forget; `keepalive` lets it finish while the page is leaving. One more
 * try when the network or the server failed; the first time reached is what is kept.
 */
export function recordWelcomeStep(step, { token, fetchImpl = globalThis.fetch, retryMs = 2000 } = {}) {
    if (!WELCOME_STEPS.includes(step) || !token || typeof fetchImpl !== 'function') return;
    const send = async () => {
        const response = await fetchImpl(WELCOME_PROGRESS_PATH, {
            method: 'POST', keepalive: true, headers: headers(token), body: JSON.stringify({ step }),
        });
        return !(response?.status >= 500);
    };
    // A count is never worth a broken screen.
    send().catch(() => false).then((sent) => {
        if (!sent) setTimeout(() => { send().catch(() => {}); }, retryMs);
    });
}

/** The steps this account has reached, or null when that could not be read in time. */
export async function readWelcomeSteps({ token, fetchImpl = globalThis.fetch, limitMs = WELCOME_READ_LIMIT_MS } = {}) {
    if (!token || typeof fetchImpl !== 'function') return null;
    const stop = new AbortController();
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => { stop.abort(); resolve(null); }, limitMs); });
    const read = (async () => {
        const response = await fetchImpl(WELCOME_PROGRESS_PATH, { headers: headers(token), cache: 'no-store', signal: stop.signal });
        const body = response.ok ? await response.json() : null;
        return Array.isArray(body?.steps) ? body.steps : null;
    })().catch(() => null);
    const steps = await Promise.race([read, late]);
    clearTimeout(timer);
    return steps;
}
