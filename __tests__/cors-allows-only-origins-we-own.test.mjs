/**
 * Security review F6.9 (2026-12-08): src/lib/cors.js admitted
 * https://<anything>-smarter-poker.vercel.app (registrable by any Vercel
 * customer) and every localhost port in production, with
 * Access-Control-Allow-Credentials. Executes the real applyCors.
 * Run: node --experimental-vm-modules --test __tests__/cors-allows-only-origins-we-own.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.API_ROUTE_VM_ROOT ? resolve(process.env.API_ROUTE_VM_ROOT) + '/' : fileURLToPath(new URL('../', import.meta.url));
const { applyCors, corsHeaders } = createRequire(ROOT)('./src/lib/cors.js');

const PROD = { NODE_ENV: 'production', VERCEL_URL: 'hub-vanguard-abc123-smarter-software.vercel.app', VERCEL_BRANCH_URL: 'hub-vanguard-git-fix-smarter-software.vercel.app' };

function withEnv(env, fn) {
    const saved = {};
    for (const key of ['NODE_ENV', 'VERCEL_URL', 'VERCEL_BRANCH_URL', 'CORS_ALLOWED_ORIGINS']) {
        saved[key] = process.env[key];
        if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key];
    }
    try { return fn(); } finally {
        for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    }
}

function call(origin, env = PROD, method = 'GET') {
    return withEnv(env, () => {
        const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, end() { return this; } };
        const goOn = applyCors({ method, headers: { origin } }, res);
        return { res, goOn, plain: corsHeaders({ headers: { origin } }) };
    });
}

for (const origin of ['https://smarter.poker', 'https://www.smarter.poker', 'capacitor://localhost', 'https://localhost',
    `https://${PROD.VERCEL_URL}`, `https://${PROD.VERCEL_BRANCH_URL}`]) {
    test(`legitimate: ${origin} is allowed in production with credentials`, () => {
        const { res, plain } = call(origin);
        assert.equal(res.headers['Access-Control-Allow-Origin'], origin);
        assert.equal(res.headers['Access-Control-Allow-Credentials'], 'true');
        assert.equal(plain['Access-Control-Allow-Origin'], origin);
    });
}

test('legitimate: a preflight from an allowed origin is answered 204', () => {
    const { res, goOn } = call('https://smarter.poker', PROD, 'OPTIONS');
    assert.equal(goOn, false);
    assert.equal(res.statusCode, 204);
});

test('legitimate: npm run dev keeps localhost and 127.0.0.1 on any port', () => {
    for (const origin of ['http://localhost:3000', 'http://127.0.0.1:5173']) {
        assert.equal(call(origin, { NODE_ENV: 'development' }).res.headers['Access-Control-Allow-Origin'], origin);
    }
});

for (const origin of ['https://attacker-smarter-poker.vercel.app', 'https://evil-smarter-poker.vercel.app',
    'http://localhost:3000', 'http://127.0.0.1:8080', 'https://localhost:4443', 'https://smarter.poker.evil.test', 'null']) {
    test(`restricted: ${origin} gets no CORS grant in production`, () => {
        const { res, plain } = call(origin);
        assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
        assert.equal(res.headers['Access-Control-Allow-Credentials'], undefined);
        assert.equal(plain['Access-Control-Allow-Origin'], undefined);
    });
}
