// One short-lived request per account on this installation. A timestamp
// alone cannot attribute a receipt, and generic endpoint history never counts.
const key = account => 'sp:lock-test:' + account;
const tagPattern = /^lock-test-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const valid = test => typeof test?.testTag === 'string' && tagPattern.test(test.testTag)
    && test.testId === String(parseInt(test.testTag.slice(-8), 16) % 1000000).padStart(6, '0') && test.delaySeconds === 40;

export function rememberLockTest(account, response) {
    if (!account || !valid(response)) return null;
    const { testTag, testId, delaySeconds } = response;
    const test = { testTag, testId, delaySeconds, started: Date.now() };
    let saved = false;
    try {
        localStorage.setItem(key(account), JSON.stringify(test));
        saved = true;
    } catch { /* a private window may not persist the request */ }
    return { ...test, saved, stage: 'pending' };
}

export async function checkLockTest(account) {
    if (!account) return null;
    let test;
    try { test = JSON.parse(localStorage.getItem(key(account))); }
    catch { return null; }
    if (!valid(test) || !Number.isSafeInteger(test.started)) return null;
    const age = Date.now() - test.started;
    if (age < 0 || age > 86400000) return null;
    let stage = age < test.delaySeconds * 1000 ? 'pending' : 'unknown';
    try {
        const cache = await window.caches.open('sp-lock-test-v1');
        const response = await cache.match('/push/last-lock-test');
        const receipt = response && await response.json();
        if (receipt?.tag === test.testTag && ['accepted', 'received'].includes(receipt.stage)) {
            stage = receipt.stage;
        }
    } catch { /* missing or evicted receipt is unknown */ }
    return { ...test, saved: true, stage };
}
