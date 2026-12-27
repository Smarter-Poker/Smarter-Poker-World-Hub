/**
 * Alert 463220 (2026-12-23). The news check reported "Poker.org: 502" and the
 * story opened minutes later. The proxy had tried twice and dropped both
 * reasons, so a publisher fault, a refused connection and a dead address all
 * looked the same. The last attempt's reason is now in the answer and the log.
 * Runs the real handler with the outbound fetch replaced.
 * Run: node --experimental-vm-modules --test __tests__/a-news-story-that-will-not-open-says-why.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as readerPage from '../src/lib/news/readerHtml.mjs';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const refused = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }); };
const answers = (status) => () => ({ ok: status === 200, status, headers: { get: () => 'text/html' }, text: async () => '<html><body>Story</body></html>' });

async function open(attempts) {
    const logged = [];
    let calls = 0;
    const context = createRouteContext({
        setInterval: () => 0, setTimeout: (fn, ms) => (ms < 7000 ? setTimeout(fn, 0) : 0), clearTimeout() {},
        AbortController, Map, Promise, Math, Date, Error,
        console: { ...console, warn: (...a) => logged.push(a.join(' ')) },
    });
    const route = await loadModule('pages/api/proxy.js', {
        readerHtml: readerPage,
        fetchableUrl: {
            isAllowedProxyHost: () => true,
            assertFetchableUrl: async () => true,
            fetchGuarded: async () => attempts[calls++](),
        },
        apiErrorHandler: { reportApiError() {} },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    }, context);
    const res = response();
    await route.namespace.default({
        method: 'GET',
        query: { url: encodeURIComponent('https://www.poker.org/latest-news/a-story/') },
        headers: {},
        socket: { remoteAddress: '203.0.113.9' },
    }, res);
    return { res, logged, calls };
}

for (const [name, attempts, reason] of [
    ['a publisher fault', [answers(503), answers(503)], 'HTTP 503'],
    ['a dropped connection', [refused, refused], 'ECONNRESET'],
    ['the last attempt, not the first', [answers(503), refused], 'ECONNRESET'],
    ['the last attempt, not the first, the other way', [refused, answers(500)], 'HTTP 500'],
]) {
    test(`a 502 names ${name}`, async () => {
        const { res, logged, calls } = await open(attempts);
        assert.equal(calls, 2);
        assert.equal(res.statusCode, 502);
        assert.equal(res.body.error, 'FETCH_FAILED');
        assert.equal(res.body.reason, reason);
        const line = logged.find((l) => l.startsWith('[Proxy]'));
        assert.match(line, new RegExp(`www\\.poker\\.org .*${reason}$`));
        assert.doesNotMatch(line, /latest-news/, 'the log holds the host, not the story address');
    });
}

test('a story that opens on the second try is served, with nothing logged', async () => {
    const { res, logged } = await open([answers(503), answers(200)]);
    assert.equal(res.statusCode, 200);
    assert.equal(logged.length, 0);
});
