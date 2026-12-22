// MCP-LOOPBACK-IS-OURSELVES-1 (2026-12-22)
//
// The MCP server answers AI tools by reading our own public APIs. It read them
// with no sign-in and no page, from the server's own address, so every MCP
// client on one server shared one signed-out allowance of 120 a minute on
// /api/poker/series and /api/poker/venues, and was refused as a stranger would
// be. It now identifies itself with the internal token server-rendered pages
// already use, and only to our own origins. Outside callers stay capped at
// /api/mcp, one loopback read per call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rateLimit, resetRateLimitCountsForTest } from '../src/lib/apiRateLimit.js';

test('an MCP read of the series list is our own loopback, not a signed-out stranger', async () => {
    const savedFetch = globalThis.fetch;
    const savedSecret = process.env.CRON_SECRET;
    const savedToken = process.env.INTERNAL_SSR_TOKEN;
    process.env.CRON_SECRET = 'law-fixture-cron-secret-0123456789';
    delete process.env.INTERNAL_SSR_TOKEN;
    const seen = [];
    globalThis.fetch = async (url, options = {}) => { seen.push({ url, headers: options.headers || {} }); return { ok: true, status: 200, json: async () => ({ success: true, data: { id: 1, name: 'Law Series' }, total: 1 }) }; };
    resetRateLimitCountsForTest();
    try {
        const { executeMcpTool } = await import('../src/lib/mcp/mcpServer.mjs');
        await executeMcpTool('get_series_details', { id: '1' }, { origin: 'https://smarter.poker' });
        await executeMcpTool('get_series_details', { id: '1' }, { origin: 'https://evil.example' });
        assert.equal(seen[0].url, 'https://smarter.poker/api/poker/series?id=1');
        assert.equal(seen[0].headers['User-Agent'], 'sp-ssr');
        // The header it sent is the one the limiter accepts: two calls over a cap of one both pass.
        const loop = { url: '/api/poker/series', headers: { 'user-agent': 'sp-ssr', 'x-sp-internal-ssr': seen[0].headers['x-sp-internal-ssr'], 'x-real-ip': '198.51.100.99' } };
        assert.equal(rateLimit(loop, { max: 1 }).ok, true); assert.equal(rateLimit(loop, { max: 1 }).ok, true);
        assert.equal(seen[1].headers['x-sp-internal-ssr'], undefined, 'the token never goes to another origin');
    } finally {
        globalThis.fetch = savedFetch;
        if (savedSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = savedSecret;
        if (savedToken !== undefined) process.env.INTERNAL_SSR_TOKEN = savedToken;
        resetRateLimitCountsForTest();
    }
});

test('every read the MCP server makes of our own API goes through the one identified helper, and /api/mcp keeps its own cap', () => {
    const server = fs.readFileSync(new URL('../src/lib/mcp/mcpServer.mjs', import.meta.url), 'utf8');
    const direct = server.split('\n').filter(line => /\bfetch\(/.test(line) && !/ownApiFetch/.test(line) && !/^\s*(\/\/|\*)/.test(line));
    assert.ok(direct.length <= 1, `only ownApiFetch itself may call fetch: ${direct.join(' | ')}`);
    assert.match(fs.readFileSync(new URL('../pages/api/mcp/index.js', import.meta.url), 'utf8'), /applyRateLimit\(/);
});
