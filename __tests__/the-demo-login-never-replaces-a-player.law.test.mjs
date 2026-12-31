/**
 * The Club Commander demo signs itself in as one shared account. On
 * smarter.poker that login lands in the same localStorage key as the player's
 * own, so opening the demo signed a paying VIP out and left them on /hub as
 * the demo account, Not VIP (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_LOGIN_EMAIL, putAwayDemoSession } from '../src/lib/supabaseBrowserResilience.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function storage(entries = {}) {
    const store = { ...entries };
    for (const [name, value] of Object.entries({
        getItem: (k) => (Object.hasOwn(store, k) ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; },
    })) Object.defineProperty(store, name, { value, enumerable: false });
    return store;
}
const login = (email) => JSON.stringify({ access_token: 't', refresh_token: 'r', user: { id: 'u', email } });
const backup = (email) => JSON.stringify({ session: login(email), timestamp: 1 });

test('a demo login left on the player site is put away, with its backup and staff session', () => {
    const local = storage({
        'smarter-poker-auth': login(DEMO_LOGIN_EMAIL),
        'smarter-poker-auth-backup': backup(DEMO_LOGIN_EMAIL),
        'sb-project-auth-token': login('Demo@ClubJaqk.com'),
        commander_staff: JSON.stringify({ email: DEMO_LOGIN_EMAIL, venue_id: 1996 }),
        commander_demo_mode: 'jaqk',
        unrelated: 'kept',
    });
    const session = storage({ sp_auth_confirmed: '1' });
    assert.equal(putAwayDemoSession(local, session), true);
    assert.deepEqual(Object.keys(local), ['unrelated']);
    assert.equal(session.getItem('sp_auth_confirmed'), null);
});

test("a player's own backup survives, so their login can be restored", () => {
    const local = storage({
        'smarter-poker-auth': login(DEMO_LOGIN_EMAIL),
        'smarter-poker-auth-backup': backup('player@example.com'),
    });
    assert.equal(putAwayDemoSession(local, storage()), true);
    assert.deepEqual(Object.keys(local), ['smarter-poker-auth-backup']);
});

test("nobody else's login or staff session is touched", () => {
    const entries = {
        'smarter-poker-auth': login('player@example.com'),
        'smarter-poker-auth-backup': backup('player@example.com'),
        commander_staff: JSON.stringify({ email: 'owner@example.com', venue_id: 1996 }),
        commander_demo_mode: 'jaqk',
    };
    const local = storage(entries);
    const session = storage({ sp_auth_confirmed: '1' });
    assert.equal(putAwayDemoSession(local, session), false);
    assert.deepEqual({ ...local }, entries);
    assert.equal(session.getItem('sp_auth_confirmed'), '1');
    for (const raw of ['', 'not json', 'null', '{}', '[]', '7']) {
        const odd = storage({ 'smarter-poker-auth': raw, commander_staff: raw });
        assert.equal(putAwayDemoSession(odd, session), false);
        assert.equal(odd.getItem('smarter-poker-auth'), raw);
    }
});

test('the demo page never runs on the player origin', () => {
    const { redirects } = JSON.parse(read('vercel.json'));
    assert.deepEqual(redirects.find((r) => r.source === '/commander/demo'), {
        source: '/commander/demo',
        destination: 'https://commander.smarter.poker/commander/demo',
        permanent: false,
    });
    assert.doesNotMatch(read('src/components/growth/clients/ClubCommanderLiveDemoClient.jsx'),
        /https:\/\/smarter\.poker\/commander\/login/);
});

test('it runs as the client file loads, before the client can restore a session', () => {
    const source = read('src/lib/supabase.ts');
    const call = source.indexOf('putAwayDemoSession(window.localStorage, window.sessionStorage)');
    assert.ok(call > 0 && call < source.indexOf('function getSupabase()'));
});
