/**
 * Route audit WH-D2 (2026-12-10). POST /api/seo/submit-indexing sends URLs to
 * IndexNow and to the Google Indexing API (URL_UPDATED or URL_DELETED).
 *   - `VERCEL_ENV === 'preview'` skipped the secret check entirely, so anyone
 *     who could reach a preview deployment could spend the indexing quota or
 *     ask Google to drop a page;
 *   - the service-role key was accepted as a bearer password;
 *   - secrets were compared with Array.includes;
 *   - any absolute URL was submitted, not only this site's.
 * These cases run the real handler with the two senders replaced.
 * Run: node --experimental-vm-modules --test __tests__/indexing-webhook-needs-its-secret-on-every-deployment.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const CRON = 'cron-secret-for-unit-tests-0001';
const WEBHOOK = 'indexing-webhook-secret-0002';
const SERVICE = 'service-role-key-for-unit-tests-0003';
const PRODUCTION = { NODE_ENV: 'production', VERCEL_ENV: 'production', VERCEL: '1', CRON_SECRET: CRON, INDEXING_WEBHOOK_SECRET: WEBHOOK, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
const PREVIEW = { ...PRODUCTION, VERCEL_ENV: 'preview' };
const LOCAL = { CRON_SECRET: CRON, SUPABASE_SERVICE_ROLE_KEY: SERVICE };

async function submit({ env, bearer, body }) {
    const sent = { indexNow: [], google: [] };
    const context = createRouteContext({ process: { env }, JSON, Array, Set, Boolean, String });
    const route = await loadModule('pages/api/seo/submit-indexing.js', {
        'node:crypto': { default: nodeCrypto },
        indexingService: {
            SITE_ORIGIN: 'https://smarter.poker',
            submitToIndexNow: async (urls, options) => { sent.indexNow.push({ urls: [...urls], dryRun: options?.dryRun === true }); return { ok: true }; },
            submitToGoogleIndexing: async (url, options) => { sent.google.push({ url, type: options?.type, dryRun: options?.dryRun === true }); return { ok: true }; },
        },
        apiErrorHandler: { reportApiError() {} },
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: bearer ? { authorization: `Bearer ${bearer}` } : {}, body }, res);
    return { res, sent };
}

const liveRequest = { urls: ['/hub/news'], action: 'URL_DELETED' };

test('restricted: a preview deployment does not answer without the secret', async () => {
    const { res, sent } = await submit({ env: PREVIEW, body: liveRequest });
    assert.equal(res.statusCode, 401);
    assert.deepEqual(sent, { indexNow: [], google: [] }, 'nothing is sent to a search engine');
    const dry = await submit({ env: PREVIEW, body: { ...liveRequest, dry_run: true } });
    assert.equal(dry.res.statusCode, 401, 'a dry run is not answered on a deployment either');
});

test('restricted: production does not answer without the secret or with a wrong one', async () => {
    for (const bearer of [undefined, 'wrong', CRON.slice(0, -1), `${CRON}x`, '']) {
        const { res, sent } = await submit({ env: PRODUCTION, bearer, body: liveRequest });
        assert.equal(res.statusCode, 401, `bearer ${JSON.stringify(bearer)}`);
        assert.equal(sent.google.length, 0);
    }
});

test('restricted: the service-role key is not a password for this route', async () => {
    const { res, sent } = await submit({ env: PRODUCTION, bearer: SERVICE, body: liveRequest });
    assert.equal(res.statusCode, 401);
    assert.equal(sent.google.length, 0);
});

test('restricted: with no secret configured, a deployment refuses everyone', async () => {
    const env = { NODE_ENV: 'production', VERCEL_ENV: 'production' };
    for (const bearer of [undefined, 'undefined', 'null', '']) {
        const { res } = await submit({ env, bearer, body: liveRequest });
        assert.equal(res.statusCode, 401);
    }
});

test('restricted: a developer machine without the secret can only dry-run', async () => {
    const live = await submit({ env: LOCAL, body: liveRequest });
    assert.equal(live.res.statusCode, 401, 'a real submission needs the secret everywhere');
    assert.equal(live.sent.google.length, 0);
});

test('restricted: only this site\'s URLs are submitted', async () => {
    const { res, sent } = await submit({
        env: PRODUCTION,
        bearer: CRON,
        body: { urls: ['https://elsewhere.example/page', 'https://smarter.poker.elsewhere.example/x', '/hub/news', 'https://smarter.poker/hub/venues/1'] },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.urls, ['https://smarter.poker/hub/news', 'https://smarter.poker/hub/venues/1']);
    assert.deepEqual(sent.google.map(entry => entry.url), ['https://smarter.poker/hub/news', 'https://smarter.poker/hub/venues/1']);
});

test('legitimate: the cron secret and the webhook secret both submit', async () => {
    for (const bearer of [CRON, WEBHOOK]) {
        const { res, sent } = await submit({ env: PRODUCTION, bearer, body: { series_id: 468, venue_id: 1828 } });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.submitted_count, 2);
        assert.deepEqual(sent.indexNow[0].urls, ['https://smarter.poker/hub/series/468', 'https://smarter.poker/hub/venues/1828']);
        assert.equal(sent.google.length, 2);
        assert.equal(sent.google[0].dryRun, false);
    }
});

test('legitimate: a dry run on a developer machine or in CI still works without a secret', async () => {
    const { res, sent } = await submit({ env: LOCAL, body: { series_id: 468, dry_run: true } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.dry_run, true);
    assert.equal(sent.google.every(entry => entry.dryRun === true), true, 'nothing real is sent');
});
