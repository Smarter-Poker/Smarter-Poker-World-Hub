import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { AUTH_ERROR_MESSAGES, AUTH_RETURN_SEARCH_KEY, isUserCancelledOAuth } from '../src/lib/authErrors.js';
import * as club from '../src/lib/clubInvite.js';
import * as arena from '../src/lib/growth/arenaReferral.mjs';
import * as pending from '../src/lib/pendingSignupCodes.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function read(rel) {
    return readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
}

function loadModule(rel, imports, globals = {}) {
    const js = ts.transpileModule(read(rel), {
        fileName: 'module.tsx',
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const mod = { exports: {} };
    vm.runInNewContext(js, {
        module: mod, exports: mod.exports, Buffer, URL, URLSearchParams, Date, console,
        process: { env: { NODE_ENV: 'production', SIGNUP_REFERRAL_SIGNING_SECRET: 'unit-testing-only' } },
        require: (name) => imports[name] ?? require(name),
        ...globals,
    });
    return mod.exports;
}

test('club invite resolution enriches host name, avatar, and club logo', async () => {
    const invite = {
        found: true,
        code: 'ZG9YGMZ',
        join_path: '/hub/club-arena/invite/kings?ref=1&i=ZG9YGMZ',
        inviter: { alias: 'KingFish', player_number: 1 },
        club: { name: 'KINGS CLUB', club_id: 25450, logo_url: 'https://smarter.poker/kings-logo.png' },
    };
    const db = {
        from: () => ({
            select: () => ({
                eq: () => ({
                    maybeSingle: async () => ({
                        data: {
                            full_name: 'Daniel',
                            avatar_url: 'https://smarter.poker/daniel.jpg',
                            alias: 'KingFish',
                            username: 'kingfish',
                            player_number: 1,
                        },
                    }),
                }),
            }),
        }),
    };
    const server = loadModule('src/lib/signupReferralBinding.js', {
        '../../lib/supabaseAdmin': { getSupabaseAdmin: () => db },
        './clubInvite.js': { ...club, resolveInviteServer: async () => invite },
        './growth/arenaReferral.mjs': arena,
        './pendingSignupCodes.mjs': pending,
    });
    const resolved = await server.resolveSignupReferralCode('ZG9YGMZ', 'club');
    assert.equal(resolved.code, 'ZG9YGMZ');
    assert.equal(resolved.clubName, 'KINGS CLUB');
    assert.equal(resolved.clubLogoUrl, 'https://smarter.poker/kings-logo.png');
    assert.equal(resolved.inviterName, 'Daniel');
    assert.equal(resolved.inviterAvatarUrl, 'https://smarter.poker/daniel.jpg');
});

test('useSignupReferral displays the real invite code (ZG9YGMZ) instead of player number 1', () => {
    const src = read('src/components/auth/useSignupReferral.js');
    assert.match(src, /checked\?\.code \|\| linkCode \|\| checked\?\.playerNumber/);
    assert.doesNotMatch(src, /value=\{locked \|\| linkCode \? checked\?\.playerNumber \|\| '' : value\}/);
    assert.match(src, /referral:\s*checked/);
    assert.match(src, /if \(locked && checked && !lookupFailed\.current\) return checked;/);
});

test('Facebook cancel (access_denied / Permissions error) is classified as user-cancelled and returns immediately', () => {
    assert.equal(AUTH_RETURN_SEARCH_KEY, 'oauth_return_search');
    assert.ok(AUTH_ERROR_MESSAGES.cancelled);
    assert.equal(isUserCancelledOAuth('access_denied', 'Permissions error'), true);
    assert.equal(isUserCancelledOAuth('server_error', 'Permissions error'), true);
    assert.equal(isUserCancelledOAuth('user_cancelled', ''), true);
    assert.equal(isUserCancelledOAuth('server_error', 'Unable to exchange external code'), false);

    const callbackSrc = read('pages/auth/callback.js');
    assert.match(callbackSrc, /isUserCancelledOAuth\(providerError, desc\)/);
    assert.match(callbackSrc, /authError=cancelled/);
});

test('signup page brands club invite, shows host card, keeps Google first, fixes Continue, and shows ticket username screen', () => {
    const src = read('pages/auth/signup.js');
    assert.match(src, /Join \$\{clubDisplayName\} On Smarter\.Poker/);
    assert.match(src, /data-testid="club-invite-brand-card"/);
    assert.match(src, /data-testid="club-invite-host"/);
    assert.match(src, /data-testid="club-invite-step-note"/);
    assert.match(src, /const facebookFirst = clubReferral \? Boolean\(iabInfo\.googleBlocked\) : promoteFacebook;/);
    assert.match(src, /<form className="bridge-signup-form" noValidate/);
    assert.match(src, /data-testid="club-invite-complete"/);
    assert.match(src, /Send This Username To Your Host/);
    assert.match(src, /Could Not Reach \$\{providerLabel\}/);
});
