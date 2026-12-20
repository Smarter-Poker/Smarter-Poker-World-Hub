/**
 * Route audit WH-D2 (2026-12-10). GET /api/proxy?url=... answers from
 * smarter.poker. An HTML page was already served under a sandbox with no
 * allow-same-origin, but every other content type was passed through with the
 * publisher's own Content-Type and no sandbox. A publisher (or anyone who can
 * make a page link to their host) answering image/svg+xml or
 * application/xhtml+xml had their script run in the smarter.poker origin,
 * where the player's session is readable. A missing Referer counts as an
 * internal request, so one link was enough.
 *
 * Every type not known to be passive now carries the sandbox too. These cases
 * run the real handler with the outbound fetch replaced.
 * Run: node --experimental-vm-modules --test __tests__/proxy-sandboxes-active-content.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as readerPage from '../src/lib/news/readerHtml.mjs';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

async function proxied(contentType, body = '<svg xmlns="http://www.w3.org/2000/svg"><script>parent.document</script></svg>') {
    const bytes = Buffer.from(body);
    const context = createRouteContext({ setInterval: () => 0, AbortController, Map, Promise, Math, Date, Error });
    const route = await loadModule('pages/api/proxy.js', {
        readerHtml: readerPage,
        fetchableUrl: {
            isAllowedProxyHost: () => true,
            assertFetchableUrl: async () => true,
            fetchGuarded: async () => ({
                ok: true,
                status: 200,
                headers: { get: name => (name.toLowerCase() === 'content-type' ? contentType : null) },
                arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
                text: async () => body,
            }),
        },
        apiErrorHandler: { reportApiError() {} },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
    }, context);
    const res = response();
    await route.namespace.default({
        method: 'GET',
        query: { url: encodeURIComponent('https://publisher.example/asset') },
        headers: {},
        socket: { remoteAddress: '203.0.113.9' },
    }, res);
    return res;
}

function sandboxOf(res) {
    const csp = String(res.headers['Content-Security-Policy'] || '');
    return { csp, sandboxed: /(?:^|;)\s*sandbox\b/.test(csp), sameOrigin: /allow-same-origin/.test(csp) };
}

for (const type of [
    'image/svg+xml',
    'image/svg+xml; charset=utf-8',
    'application/xhtml+xml',
    'text/xml',
    'application/xml',
    'application/octet-stream',
    'text/javascript',
    'application/x-unknown',
]) {
    test(`restricted: ${type} is served in a sandbox with no access to this origin`, async () => {
        const res = await proxied(type);
        assert.equal(res.statusCode, 200);
        const { sandboxed, sameOrigin, csp } = sandboxOf(res);
        assert.equal(sandboxed, true, `expected a sandbox, got "${csp}"`);
        assert.equal(sameOrigin, false, 'the sandbox must not grant this origin back');
        assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
    });
}

for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'application/pdf', 'video/mp4', 'font/woff2', 'text/plain; charset=utf-8']) {
    test(`legitimate: ${type} is passed through unchanged and cannot be sniffed into a page`, async () => {
        const body = 'binary-or-text-bytes';
        const res = await proxied(type, body);
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers['Content-Type'], type);
        assert.equal(Buffer.from(res.body).toString(), body);
        assert.equal(sandboxOf(res).sandboxed, false, 'a passive type is not sandboxed, so pictures and PDFs open as before');
        assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
    });
}

test('legitimate: an article page is still rewritten and served in its sandbox', async () => {
    const res = await proxied('text/html; charset=utf-8', '<html><head></head><body><a href="/next">next</a></body></html>');
    assert.equal(res.statusCode, 200);
    assert.match(String(res.body), /\/api\/proxy\?url=/, 'links are still routed through the reader');
    const { sandboxed, sameOrigin } = sandboxOf(res);
    assert.equal(sandboxed, true);
    assert.equal(sameOrigin, false);
});
