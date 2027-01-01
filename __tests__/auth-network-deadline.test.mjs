import { describe, test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AuthClient } from '@supabase/auth-js';
import { describeAuthPage, fetchNamingAuthPages } from '../src/lib/authPageEvidence.mjs';
import { fetchAuthWithDeadline, AUTH_FETCH_DEADLINE_MS } from '../src/lib/authFetchDeadline.js';
const originalFetch = globalThis.fetch;
// Scoped to this file's tests: a top-level afterEach runs after every test in
// the process (the _test-guards-exist bundle), resetting other files' fetch
// and mocked timers.
describe('auth network deadline', () => {
  afterEach(() => { globalThis.fetch = originalFetch; mock.timers.reset(); });
  test('an auth fetch that never returns is aborted', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    let signal;
    globalThis.fetch = (_input, init) => { signal = init.signal; return new Promise(() => {}); };
    const result = fetchAuthWithDeadline('https://auth.test/auth/v1/token').catch(e => e);
    mock.timers.tick(AUTH_FETCH_DEADLINE_MS);
    assert.equal((await result).name, 'AbortError');
    assert.equal(signal.aborted, true);
  });
  test('the auth deadline includes a stalled response body', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    globalThis.fetch = async () => ({ arrayBuffer: () => new Promise(() => {}) });
    const result = fetchAuthWithDeadline('https://auth.test/auth/v1/token').catch(e => e);
    await Promise.resolve();
    mock.timers.tick(AUTH_FETCH_DEADLINE_MS);
    assert.equal((await result).name, 'AbortError');
  });
  test('auth status, headers and JSON survive buffering', async () => {
    globalThis.fetch = async () => new Response('{"ok":true}', { headers: { 'x-request-id': 'test' } });
    const result = await fetchAuthWithDeadline('https://auth.test/auth/v1/user');
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('x-request-id'), 'test');
    assert.deepEqual(await result.json(), { ok: true });
  });
  test('cancelled auth work never starts a request', async () => {
    const c = new AbortController(); c.abort();
    let sent = false;
    globalThis.fetch = () => { sent = true; throw Error('unexpected request'); };
    await assert.rejects(fetchAuthWithDeadline('https://auth.test/auth/v1/token', { signal: c.signal }), { name: 'AbortError' });
    assert.equal(sent, false);
  });
});

// 2026-12-31: the network in front of the login service answered some requests
// with a web page. auth-js took a 403 or 429 page for a refused refresh token,
// deleted the saved session and signed the player out.
describe('a web page is not an answer from the login service', () => {
  const PAGE = '<!doctype html><html><title>Blocked</title></html>';
  const html = (status, headers = {}) => new Response(PAGE, { status, headers: { 'content-type': 'text/html', ...headers } });
  afterEach(() => { globalThis.fetch = originalFetch; mock.timers.reset(); });

  // A player coming back with an expired access token: opening the page refreshes it.
  async function returnAgainst(answer) {
    const key = 'web-page-test';
    const expired = Math.floor(Date.now() / 1000) - 60;
    const claims = btoa(JSON.stringify({ sub: 'u', session_id: 's', exp: expired }));
    const store = new Map([[key, JSON.stringify({
      access_token: `e30.${claims}.sig`, refresh_token: 'original-refresh', expires_at: expired,
      expires_in: 3600, token_type: 'bearer', user: { id: 'u' },
    })]]);
    const events = [];
    let asked = 0;
    globalThis.fetch = async () => { asked += 1; return answer(); };
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    const client = new AuthClient({
      url: 'https://auth.test/auth/v1', storageKey: key, autoRefreshToken: false,
      persistSession: true, detectSessionInUrl: false, fetch: fetchAuthWithDeadline,
      storage: {
        isServer: true,
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => void store.set(k, v),
        removeItem: (k) => void store.delete(k),
      },
    });
    client.onAuthStateChange((event) => void events.push(event));
    let done = false;
    void client.getSession().then(() => { done = true; });
    for (let i = 0; i < 400 && !done; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(500);
    }
    assert.ok(done, 'the refresh finished');
    assert.ok(asked > 0, 'the login service was asked');
    return { saved: store.has(key), signedOut: events.includes('SIGNED_OUT') };
  }

  for (const status of [403, 429, 520]) {
    test(`a ${status} page keeps the player signed in`, async () => {
      assert.deepEqual(await returnAgainst(() => html(status)), { saved: true, signedOut: false });
    });
  }

  test('a session the login service itself refuses still ends', async () => {
    const refusal = JSON.stringify({ code: 'refresh_token_not_found', message: 'Not Found' });
    assert.deepEqual(
      await returnAgainst(() => new Response(refusal, { status: 400 })),
      { saved: false, signedOut: true },
    );
  });

  test('a sign-in check says who sent the page, and still fails', async () => {
    globalThis.fetch = async () => html(403, { server: 'cloudflare', 'cf-ray': 'abc-FRA' });
    const probe = new AuthClient({ url: 'https://auth.test/auth/v1', persistSession: false, fetch: fetchNamingAuthPages });
    const { data, error } = await probe.signInWithPassword({ email: 'p@probe.test', password: 'x' });
    assert.equal(data.session, null);
    assert.match(error.message, /HTTP 403\), titled "Blocked", server=cloudflare, cf-ray=abc-FRA/);
  });

  test('the evidence reads without a title or headers', () => {
    assert.equal(
      describeAuthPage(new Response('', { status: 502 }), ''),
      'the login service did not answer; a web page came back (HTTP 502)',
    );
  });

  test('a plain-text or upstream gateway 502 error on /auth/v1/ names HTTP status, content-type, snippet, and sender headers', async () => {
    globalThis.fetch = async () =>
      new Response('upstream connect error or disconnect/reset before headers', {
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8', server: 'cloudflare', 'cf-ray': 'def-ORD' },
      });
    const probe = new AuthClient({ url: 'https://auth.test/auth/v1', persistSession: false, fetch: fetchNamingAuthPages });
    const { data, error } = await probe.signInWithPassword({ email: 'p@probe.test', password: 'x' });
    assert.equal(data.session, null);
    assert.match(
      error.message,
      /did not answer with JSON \(HTTP 502, content-type=text\/plain\), body="upstream connect error.*server=cloudflare, cf-ray=def-ORD/
    );
  });

  test('every synthetic auth probe wires fetchNamingAuthPages into every Supabase client it constructs', () => {
    for (const name of ['table-socket-probe', 'login-probe', 'recovery-probe', 'signup-probe']) {
      const source = readFileSync(new URL(`../pages/api/cron/${name}.js`, import.meta.url), 'utf8');
      const clientCalls = source.match(/createClient\([\s\S]*?\}\);/g) || [];
      assert.ok(clientCalls.length >= 1, `${name} must construct at least one Supabase client`);
      for (const call of clientCalls) {
        assert.match(call, /fetch:\s*fetchNamingAuthPages/, `${name} createClient missing fetchNamingAuthPages: ${call}`);
      }
    }
  });
});
