/**
 * LAW: AN INVITE SIGNUP REACHES THE CLUB JOIN (2026-12-11).
 *
 * On Dec 3 2026 #3612 made the new signup flow join Kings Club through
 * fn_join_club_atomic without the invite, so the Club Arena database never
 * tied the join to the inviter and no inviter was told for a week. Each
 * repository's own tests passed. This is the World Hub half of a two-sided
 * contract:
 *
 *   __tests__/fixtures/club-arena-join-contract.json is byte-identical to Club
 *   Arena's tests/fixtures/world-hub-club-join-contract.json (both pin the
 *   SHA-256 below). Club Arena's tests/the-world-hub-join-contract-holds.law
 *   .test.ts proves its migrations still define these exact signatures and
 *   that a join without the invite argument reads the recorded claim.
 *
 * What this pins here:
 *   1. Every call this repository makes to a contracted RPC uses exactly the
 *      contracted argument names and supplies every required one (a static
 *      scan of pages/, src/ and lib/, so a new door is covered the day it
 *      is written).
 *   2. The real signup paths, run against recording clients, carry the
 *      invite: the social signup route records the club invite claim with
 *      the invite code (then the referral settlement); the email-code signup
 *      completion and the auth callback claim it; an invite link's join page
 *      carries the code; the pending-invite redirect asks the account's own
 *      recorded claim; and the automatic Kings Club join sends only
 *      contracted arguments, which is safe solely because the database reads
 *      the recorded claim (pinned on the Club Arena side).
 *   3. A route that drops the invite fails this test (proved below by running
 *      the real route with the claim removed, the #3612 shape).
 *
 * Run: node --experimental-vm-modules --test __tests__/invite-signup-reaches-the-club-join.law.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadRoute, routeSource, ROOT } from './helpers/route-harness.mjs';

const CONTRACT_SHA256 = 'aa45f879ce3055eba44ddea5235cce8d41a5357daff856817e59b53e6c269ae2';
const FIXTURE = path.join(ROOT, '__tests__/fixtures/club-arena-join-contract.json');
const raw = readFileSync(FIXTURE);
const contract = JSON.parse(raw.toString('utf8'));
const RPCS = contract.rpcs;
const INVITE = 'AGENTAA';
const ACCOUNT = '00000000-0000-0000-0000-0000000000aa';
const JOIN_PATH = `/hub/club-arena/clubs/kings?ref=1004114&i=${INVITE}`;

/** Assert one call uses exactly the contracted argument names. */
function assertContractCall(name, args, where) {
    const spec = RPCS[name];
    assert.ok(spec, `${where}: ${name} is not in the Club Arena join contract`);
    const allowed = spec.args.map((a) => a.name);
    const required = spec.args.filter((a) => !a.default).map((a) => a.name);
    for (const key of Object.keys(args || {})) {
        assert.ok(allowed.includes(key), `${where}: ${name} has no argument ${key} (contract: ${allowed.join(', ') || 'none'})`);
    }
    for (const key of required) {
        assert.ok(args && args[key] !== undefined && args[key] !== null, `${where}: ${name} needs ${key}`);
    }
}

/** A fetch that records PostgREST RPC calls and answers them. */
function recordingFetch(answers = {}) {
    const calls = [];
    const fetch = async (url, init = {}) => {
        const match = /\/rest\/v1\/rpc\/(\w+)/.exec(String(url));
        assert.ok(match, `unexpected network call ${url}`);
        const name = match[1];
        const body = init.body ? JSON.parse(init.body) : {};
        calls.push({ name, args: body });
        const answer = typeof answers[name] === 'function' ? answers[name](body) : (answers[name] ?? null);
        return new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    return { fetch, calls };
}

async function withFetch(fake, run) {
    const previous = globalThis.fetch;
    globalThis.fetch = fake;
    try { return await run(); } finally { globalThis.fetch = previous; }
}

test('the contract fixture is the exact file Club Arena pins', () => {
    assert.equal(createHash('sha256').update(raw).digest('hex'), CONTRACT_SHA256);
    assert.equal(RPCS.fn_join_club_atomic.carries_invite, 'p_referral_code');
    assert.equal(RPCS.fn_join_club_atomic.without_invite_reads_recorded_claim, true);
    assert.equal(RPCS.fn_club_invite_claim.carries_invite, 'p_code');
});

function sourceFiles(dir, out = []) {
    for (const entry of readdirSync(dir)) {
        if (entry === 'node_modules' || entry.startsWith('.')) continue;
        const full = path.join(dir, entry);
        const stat = statSync(full);
        if (stat.isDirectory()) sourceFiles(full, out);
        else if (/\.(m?js|jsx|ts|tsx)$/.test(entry)) out.push(full);
    }
    return out;
}

/** The balanced text from `open` (a brace or paren) to its partner. */
function balanced(text, start) {
    const open = text[start];
    const close = open === '{' ? '}' : ')';
    let depth = 0;
    let quote = null;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue; }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
        if (ch === open) depth++;
        else if (ch === close && --depth === 0) return text.slice(start, i + 1);
    }
    return null;
}

/** Top-level property names of an object literal's source. */
function topLevelKeys(objectSource) {
    const keys = [];
    let depth = 0;
    let quote = null;
    let segment = '';
    const flush = () => {
        const m = /^\s*(?:\.\.\.)?\s*([A-Za-z_$][\w$]*)\s*(?::|$)/.exec(segment);
        if (/^\s*\.\.\./.test(segment)) keys.push('...spread');
        else if (m) keys.push(m[1]);
        segment = '';
    };
    for (let i = 1; i < objectSource.length - 1; i++) {
        const ch = objectSource[i];
        if (quote) { segment += ch; if (ch === '\\') { segment += objectSource[++i]; } else if (ch === quote) quote = null; continue; }
        if (ch === "'" || ch === '"' || ch === '`') { quote = ch; segment += ch; continue; }
        if ('{[('.includes(ch)) depth++;
        if ('}])'.includes(ch)) depth--;
        if (ch === ',' && depth === 0) { flush(); continue; }
        segment += ch;
    }
    if (segment.trim()) flush();
    return keys;
}

test('every contracted RPC call in this repository uses the contracted argument names', () => {
    const names = Object.keys(RPCS).join('|');
    const literal = new RegExp(`\\brpc\\(\\s*['"\`](${names})['"\`]`, 'g');
    const rest = new RegExp(`/rest/v1/rpc/(${names})\\b`, 'g');
    const seen = new Set();
    let calls = 0;
    for (const dir of ['pages', 'src', 'lib']) {
        for (const file of sourceFiles(path.join(ROOT, dir))) {
            const text = readFileSync(file, 'utf8');
            const rel = path.relative(ROOT, file);
            for (const m of text.matchAll(literal)) {
                calls++;
                seen.add(m[1]);
                const where = `${rel}: ${m[1]}`;
                let i = m.index + m[0].length;
                while (/\s/.test(text[i])) i++;
                if (text[i] === ')') { assertContractCall(m[1], {}, where); continue; }
                assert.equal(text[i], ',', `${where}: unexpected call shape`);
                i++;
                while (/\s/.test(text[i])) i++;
                // Only an object literal is checkable. A computed argument
                // object could hide a dropped invite, so it is refused.
                assert.equal(text[i], '{', `${where}: pass ${m[1]} an object literal`);
                const keys = topLevelKeys(balanced(text, i));
                assert.ok(!keys.includes('...spread'), `${where}: no spread arguments`);
                assertContractCall(m[1], Object.fromEntries(keys.map((k) => [k, true])), where);
            }
            for (const m of text.matchAll(rest)) {
                seen.add(m[1]);
                assert.ok(RPCS[m[1]], `${rel}: ${m[1]} is not contracted`);
            }
        }
    }
    assert.ok(calls >= 4, `expected the signup and join doors, found ${calls} calls`);
    for (const name of ['fn_join_club_atomic', 'fn_club_invite_claim', 'fn_club_invite_pending', 'fn_settle_signup_referral', 'fn_club_invite_resolve']) {
        assert.ok(seen.has(name), `no World Hub caller of ${name} was found; update the contract with Club Arena`);
    }
});

test('the scanner itself refuses a join that renames or drops a contracted argument', () => {
    const keys = topLevelKeys(balanced("{ p_identifier: KINGS, p_request_id: id(`x:${a}`), p_invite: c }", 0));
    assert.deepEqual(keys, ['p_identifier', 'p_request_id', 'p_invite']);
    assert.throws(() => assertContractCall('fn_join_club_atomic', Object.fromEntries(keys.map((k) => [k, true])), 'fixture'), /no argument p_invite/);
    assert.throws(() => assertContractCall('fn_club_invite_claim', { p_device_id: 'd' }, 'fixture'), /needs p_code/);
});

const CLUB_REFERRAL = {
    code: INVITE, kind: 'club', playerNumber: '1004114', joinPath: JOIN_PATH,
    firstSeen: Date.parse('2026-12-11T12:00:00Z'), alias: 'rubdznuts', clubNumber: '25450', clubName: 'KINGS CLUB',
};

async function runSocialSignup({ referral, source } = {}) {
    const clubInvite = await import('../src/lib/clubInvite.js');
    const referralAccount = await import('../src/lib/signupReferralAccount.mjs');
    const profileDetails = await import('../src/lib/signupProfileDetails.mjs');
    const account = {
        id: ACCOUNT, created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(),
        app_metadata: { provider: 'google', signup_profile_details_pending: true }, user_metadata: {},
    };
    const rpcCalls = [];
    const adminUpdates = [];
    const db = {
        auth: { admin: {
            getUserById: async () => ({ data: { user: account }, error: null }),
            updateUserById: async (id, patch) => { adminUpdates.push(patch); return { error: null }; },
        } },
        from: () => ({ update: () => ({ eq: () => ({ is: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: ACCOUNT }, error: null }) }) }) }) }) }),
        rpc: async (name, args) => { rpcCalls.push({ name, args }); return { data: { ok: true, reason: 'recorded' }, error: null }; },
    };
    const route = await loadRoute('pages/api/profile/signup-details.js', {
        source,
        imports: {
            supabaseAdmin: { getSupabaseAdmin: () => db },
            apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
            serverAuth: { getServerUserWithFallback: async () => ({ user: { id: ACCOUNT }, status: 200 }) },
            signupReferralBinding: { readSignupReferralBinding: () => referral || null, clearSignupReferralBinding() {} },
            signupReferralAccount: referralAccount,
            growthServer: { bindArenaInvite: async () => { throw new Error('a club invite is not an arena invite'); } },
            clubInvite: { isSafeRelativePath: clubInvite.isSafeRelativePath, claimInvite: clubInvite.claimInvite },
            signupProfileDetails: profileDetails,
            signupAlias: { signupAliasAvailable: async () => true },
            settleReferralWithFraud: { settleReferralWithFraud: async (client, refereeId) => { const { data } = await client.rpc('fn_settle_signup_referral', { p_referee: refereeId }); return data; } },
        },
    });
    const network = recordingFetch({
        fn_club_invite_claim: () => ({ success: true, status: 'signed_up', join_path: JOIN_PATH }),
    });
    const res = { statusCode: 200, headers: {}, setHeader() {}, getHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await withFetch(network.fetch, () => route.default({
        method: 'POST', headers: { authorization: 'Bearer player-token' },
        body: { accountId: ACCOUNT, pokerAlias: 'RiverNorth', birthMonth: '02', birthYear: '1990', ageConfirmed: true, outsideUs: true, country: 'Canada', state: 'NY', city: 'Toronto' },
    }, res));
    return { res, rpcCalls, network: network.calls, adminUpdates };
}

/** The invariant #3612 broke: the signup hands the invite code to the database. */
function assertSignupCarriesInvite({ res, rpcCalls, network, adminUpdates }) {
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const claims = network.filter((c) => c.name === 'fn_club_invite_claim');
    assert.equal(claims.length, 1, 'the club invite must be claimed exactly once');
    assertContractCall('fn_club_invite_claim', claims[0].args, 'signup-details');
    assert.equal(claims[0].args.p_code, INVITE, 'the invite code is what ties the join to the inviter');
    const settle = rpcCalls.filter((c) => c.name === 'fn_settle_signup_referral');
    assert.equal(settle.length, 1);
    assertContractCall('fn_settle_signup_referral', settle[0].args, 'signup-details');
    assert.equal(settle[0].args.p_referee, ACCOUNT);
    // The copy that crosses devices: the account itself carries the invite.
    assert.ok(adminUpdates.some((u) => u.user_metadata?.club_invite_code === INVITE));
    assert.equal(res.body.next, JOIN_PATH, 'the player is sent to the invite join page carrying the code');
}

test('a social signup from an invite link records the club invite claim with the invite code', async () => {
    assertSignupCarriesInvite(await runSocialSignup({ referral: CLUB_REFERRAL }));
});

test('a social signup with a player-number referral records the referral for the database', async () => {
    const { res, rpcCalls, network } = await runSocialSignup({
        referral: { code: '1025139', kind: 'player', playerNumber: '1025139', firstSeen: Date.now() },
    });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(network.length, 0);
    const settle = rpcCalls.filter((c) => c.name === 'fn_settle_signup_referral');
    assert.equal(settle.length, 1);
    assert.equal(settle[0].args.p_referee, ACCOUNT);
});

test('the #3612 shape (a signup that drops the invite) fails this law', async () => {
    const original = await routeSource('pages/api/profile/signup-details.js');
    const source = original.replace('await claimInvite(token, referral)', '({ success: true })');
    assert.notEqual(source, original, 'mutation must apply');
    const mutated = await runSocialSignup({ referral: CLUB_REFERRAL, source });
    assert.throws(() => assertSignupCarriesInvite(mutated), /claimed exactly once/);
});

test('an email-code signup completion claims the invite stored on the account', async () => {
    const { resolveSignupClubPath } = await import('../src/lib/clubInvite.js');
    const network = recordingFetch({
        fn_club_invite_claim: () => ({ success: true, status: 'signed_up', join_path: JOIN_PATH }),
        fn_club_invite_pending: () => ({ pending: false }),
    });
    const session = { access_token: 'player-token', user: { user_metadata: {
        club_invite_code: INVITE, club_invite_first_seen: '2026-12-11T12:00:00Z', club_join_path: JOIN_PATH,
    } } };
    const next = await withFetch(network.fetch, () => resolveSignupClubPath(session, '/hub'));
    const claims = network.calls.filter((c) => c.name === 'fn_club_invite_claim');
    assert.equal(claims.length, 1);
    assertContractCall('fn_club_invite_claim', claims[0].args, 'resolveSignupClubPath');
    assert.equal(claims[0].args.p_code, INVITE);
    assert.equal(claims[0].args.p_first_clicked_at, '2026-12-11T12:00:00.000Z');
    assert.equal(next, JOIN_PATH);
});

test('the pending-invite redirect reads the account\'s own recorded claim', async () => {
    const { lookupPendingJoinPath } = await import('../src/lib/clubInvite.js');
    const network = recordingFetch({ fn_club_invite_pending: () => ({ pending: true, join_path: JOIN_PATH }) });
    const next = await withFetch(network.fetch, () => lookupPendingJoinPath('player-token'));
    assert.deepEqual(network.calls.map((c) => c.name), ['fn_club_invite_pending']);
    assertContractCall('fn_club_invite_pending', network.calls[0].args, 'lookupPendingJoinPath');
    assert.equal(next, JOIN_PATH);
    assert.equal(new URL(next, 'https://smarter.poker').searchParams.get('i'), INVITE);
});

test('an invite link landing builds a join page that carries the invite code and inviter', async () => {
    const crypto = await import('node:crypto');
    const { referralFromResolvedClub } = await loadRoute('src/lib/signupReferralBinding.js', { imports: {
        'node:crypto': { createHmac: crypto.createHmac, timingSafeEqual: crypto.timingSafeEqual },
        supabaseAdmin: { getSupabaseAdmin: () => { throw new Error('the resolved invite needs no database read'); } },
        clubInvite: await import('../src/lib/clubInvite.js'),
        arenaReferral: await import('../src/lib/growth/arenaReferral.mjs'),
        pendingSignupCodes: await import('../src/lib/pendingSignupCodes.mjs'),
    } });
    const { referralDestination } = await import('../src/lib/signupReferralAccount.mjs');
    const referral = referralFromResolvedClub({
        found: true, code: INVITE, inviter: { player_number: 1004114, alias: 'rubdznuts' },
        join_path: '/hub/club-arena/clubs/kings?i=FORGEDX&ref=999', club: { club_id: 25450, name: 'KINGS CLUB' },
    });
    const params = new URL(referral.joinPath, 'https://smarter.poker').searchParams;
    assert.equal(params.get('i'), INVITE, 'the resolved code, never a supplied one');
    assert.equal(params.get('ref'), '1004114');
    const viaPhone = referralDestination('/hub/verify-phone?welcome=1', referral);
    assert.equal(new URLSearchParams(viaPhone.split('?')[1]).get('next'), referral.joinPath);
});

test('the auth callback and signup pages hand the invite to the claim', () => {
    const callback = readFileSync(path.join(ROOT, 'pages/auth/callback.js'), 'utf8');
    assert.match(callback, /claimed = await claimInvite\(session\.access_token, invite\)/);
    assert.match(callback, /normalizeInviteCode\(meta\.club_invite_code\)/);
    const signup = readFileSync(path.join(ROOT, 'pages/auth/signup.js'), 'utf8');
    assert.ok((signup.match(/resolveSignupClubPath\(/g) || []).length >= 3);
});

test('the automatic Kings Club join sends only contracted arguments and relies on the recorded claim', async () => {
    const calls = [];
    const clients = [];
    const { ensurePromotionalClub } = await loadRoute('src/lib/growth/growthServer.mjs', {
        globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.test', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon-key' } } },
        imports: {
            supabaseServerClient: { createClient: (url, key, options) => {
                clients.push(options?.global?.headers?.Authorization);
                return { rpc: async (name, args) => { calls.push({ name, args }); return { data: { success: true }, error: null }; } };
            } },
            welcomeBackOffer: await import('../src/lib/promoCampaigns/welcomeBackOffer.mjs'),
            arenaReferral: await import('../src/lib/growth/arenaReferral.mjs'),
        },
    });
    const out = await ensurePromotionalClub('player-token', ACCOUNT);
    assert.equal(out.joined, true);
    assert.deepEqual(clients, ['Bearer player-token'], 'the join runs as the player, so the database sees whose claim to read');
    const joins = calls.filter((c) => c.name === 'fn_join_club_atomic');
    assert.equal(joins.length, 1);
    assertContractCall('fn_join_club_atomic', joins[0].args, 'ensurePromotionalClub');
    // No invite argument here: correct only because Club Arena's no-code join
    // reads the claim the signup recorded (contract flag, pinned there).
    if (joins[0].args.p_referral_code === undefined) {
        assert.equal(RPCS.fn_join_club_atomic.without_invite_reads_recorded_claim, true);
    }
});
