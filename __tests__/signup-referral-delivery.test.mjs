import test from 'node:test';
// 2026-12-21: paced routes and their pages read one budget file (src/lib/requestPace/pacedRouteBudget.mjs).
import * as pacedRouteBudget from '../src/lib/requestPace/pacedRouteBudget.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { isSafeRelativePath } from '../src/lib/clubInvite.js';
import * as alias from '../src/lib/signupAlias.mjs';
import * as account from '../src/lib/signupReferralAccount.mjs';
import * as profile from '../src/lib/signupProfileDetails.mjs';
import { linkedSignupReferral } from '../src/lib/signupReferralEntry.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const club = { kind:'club', code:'ZG9YGMZ', firstSeen: Date.parse('2026-12-01'), playerNumber:'1', alias:'KingFish', joinPath:'/hub/club-arena/invite/kings?ref=1&i=ZG9YGMZ' };
function load(path, dependencies, globals = {}) {
    const mod = { exports:{} };
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(js, { module:mod, exports:mod.exports, URL, URLSearchParams, ...globals, require: name => {
        const key = Object.keys(dependencies).find(key => name.endsWith(key));
        if (key) return dependencies[key];
        throw new Error(`Unknown Dependency ${name}`);
    } });
    return mod.exports.default;
}
const rateLimit = { applyRateLimit: () => true, verifiedAccountId: () => null, LIMITS:{} };
function response() { return { headers:{}, setHeader(k,v){this.headers[k]=v;}, status(n){this.code=n;return this;}, json(value){this.body=value;} }; }

test('known referrer aliases and checked legacy club returns retain one canonical owner', () => {
    assert.deepEqual(linkedSignupReferral({ref:'KingFish'}), {code:'KINGFISH',kind:'player'});
    assert.deepEqual(linkedSignupReferral({promo:'KiNgFiSh'}), {code:'KINGFISH',kind:'player'});
    assert.deepEqual(linkedSignupReferral({redirect:'/hub/club-arena/invite/k?ref=KingFish'}), {code:'KINGFISH',kind:'player'});
    assert.equal(linkedSignupReferral({redirect:'https://evil.invalid/hub/club-arena/invite/k?ref=1'}),null);
    assert.equal(linkedSignupReferral({ref:'trivia_embed'}),null);
    const player = {kind:'player',code:'1',playerNumber:'1'};
    assert.equal(account.canonicalSignupData({club_join_path:'/hub/club-arena/invite/k?ref=KingFish'},player).club_join_path,'/hub/club-arena/invite/k?ref=KingFish');
    assert.equal(account.canonicalSignupData({club_join_path:'/hub/club-arena/invite/k?ref=99'},player).club_join_path,undefined);
    assert.equal(account.referralDestination('/hub/verify-phone?welcome=1&next=%2Fhub%2Fwrong',club),'/hub/verify-phone?welcome=1&next='+encodeURIComponent(club.joinPath));
});

test('the signup SDK broker rejects a missing or conflicting receipt and gives GoTrue the signed owner, original PKCE, and approved callback', async () => {
    let binding=club, consumed=0, status=200, identities=[{provider:'email'}]; const sent=[];
    const handler=load('../pages/api/auth/signup-email.js', {
        '/apiRateLimit':rateLimit,'/signupReferralBinding':{readSignupReferralBinding:()=>binding,clearSignupReferralBinding:()=>consumed++},
        '/signupReferralAccount.mjs':account,'/clubInvite':{isSafeRelativePath},'/supabaseKeys':{SUPABASE_URL_FALLBACK:'https://upstream.invalid',resolveAnonKey:()=>({key:'fixture-public-key'})},
    }, {process:{env:{NODE_ENV:'production',VERCEL_URL:'branch.vercel.app'}},fetch:async(url,opts)=>{
        sent.push({url,opts,body:JSON.parse(opts.body)});
        return {status,ok:status===200,headers:new Map([['x-supabase-api-version','fixture-api']]),json:async()=>status===200?{id:'new-player',identities}:{msg:'Rejected'}};
    }});
    async function submit(expected,origin='https://branch.vercel.app') {
        const res=response();
        await handler({method:'POST',headers:{'x-supabase-api-version':'fixture-api'},query:{redirect_to:origin+'/auth/callback?next=%2Fhub%2Ftraining&unlock=solver'},body:{email:'player@example.invalid',password:'Local-Test-Only',code_challenge:'sdk-challenge',code_challenge_method:'s256',gotrue_meta_security:{captcha_token:'sdk-captcha'},data:{signup_referral_expected:expected,referral_player_number:'999',club_invite_code:'INVALID',arena_invite_code:'badvalue',acquisition_utm_source:'existing',birth_year:1990,birth_month:3,age_18_confirmed:true}}},res);
        return res;
    }
    assert.equal((await submit('DIFFERENT')).code,409);
    const current=binding;binding=null;assert.equal((await submit(club.code)).code,409);binding=current;
    assert.equal((await submit(club.code,'https://attacker.invalid')).code,400);
    assert.equal(sent.length,0);
    const ok=await submit(club.code); assert.equal(ok.code,200);assert.equal(consumed,1);
    assert.equal(ok.headers['X-Supabase-Api-Version'],'fixture-api');
    const {body,opts,url}=sent[0];assert.equal(body.data.referral_player_number,'1');assert.equal(body.data.club_invite_code,'ZG9YGMZ');
    assert.equal(body.data.club_join_path,club.joinPath);assert.equal(body.data.arena_invite_code,undefined);
    assert.equal(body.data.signup_referral_expected,undefined);assert.equal(body.data.acquisition_utm_source,'existing');
    assert.equal(body.code_challenge,'sdk-challenge');assert.equal(body.code_challenge_method,'s256');assert.equal(body.gotrue_meta_security.captcha_token,'sdk-captcha');
    assert.equal(opts.headers['X-Supabase-Api-Version'],'fixture-api');assert.equal(url.searchParams.get('redirect_to'),'https://branch.vercel.app/auth/callback?next=%2Fhub%2Ftraining&unlock=solver');
    binding={kind:'arena',code:'abc23456',playerNumber:'1'};assert.equal((await submit('ABC23456')).code,200);
    assert.equal(sent.at(-1).body.data.arena_invite_code,'abc23456');assert.equal(sent.at(-1).body.data.referral_player_number,undefined);
    status=422;assert.equal((await submit(binding.code)).code,422);assert.equal(consumed,2);
    status=200;identities=[];assert.equal((await submit(binding.code)).code,200);assert.equal(consumed,2,'obfuscated duplicate must retain the receipt');
});

test('a referred Google/Facebook registration resumes with the original signed owner and settles through existing RPCs only', async () => {
    const actions=[];let receipt=club;let storedProfile=null;
    const user={id:'new-social',created_at:new Date().toISOString(),last_sign_in_at:new Date().toISOString(),app_metadata:{provider:'google'},user_metadata:{}};
    const db={auth:{admin:{getUserById:async()=>({data:{user}}),updateUserById:async(id,patch)=>{assert.equal(id,user.id);Object.assign(user.app_metadata,patch.app_metadata);Object.assign(user.user_metadata,patch.user_metadata);return {};}}},
        from:()=>({update:values=>({eq:()=>({is:()=>({select:()=>({maybeSingle:async()=>{storedProfile=values;return {data:values};}})})})})}),
        rpc:async(name,params)=>{if(name==='is_reserved_username')return {data:false};if(name==='check_username_available')return {data:true};actions.push({name,params});return {data:{ok:true}};}};
    const handler=load('../pages/api/profile/signup-details.js',{
        '/supabaseAdmin':{getSupabaseAdmin:()=>db},'/apiRateLimit':rateLimit,'/serverAuth':{getServerUserWithFallback:async()=>({user})},
        '/signupReferralBinding':{readSignupReferralBinding:()=>receipt,clearSignupReferralBinding:()=>{receipt=null;}},
        '/signupReferralAccount.mjs':account,'/signupProfileDetails.mjs':profile,'/signupAlias.mjs':alias,'/growthServer.mjs':{},
        '/clubInvite':{isSafeRelativePath,claimInvite:async(token,invite)=>{assert.equal(token,'test');actions.push({name:'claim',code:invite.code});return {success:true,status:'signed_up'};}},
    });
    async function submit(fields) {const res=response();await handler({method:'POST',headers:{authorization:'Bearer test'},body:{accountId:user.id,...fields}},res);return res;}
    const start={action:'begin',next:'/hub/verify-phone?welcome=1',referralExpected:club.code};
    const began=await submit(start);assert.equal(began.code,200);assert.equal(receipt,null);assert.equal(began.body.referral.playerNumber,'1');
    assert.equal(user.app_metadata.signup_referral.code,club.code);assert.equal(user.user_metadata.referral_player_number,'1');
    user.created_at='2020-01-01T00:00:00Z';user.last_sign_in_at=new Date().toISOString();
    const resumed=await submit({...start,next:'/hub/other'});assert.equal(resumed.code,200);assert.equal(resumed.body.referral.code,club.code);
    assert.equal((await submit({referralExpected:'OTHER'})).code,409);
    // The referral is on record before Step 2, so a player who abandons it still counts; nobody is claimed or joined yet.
    assert.deepEqual(actions.map(x=>[x.name,x.params?.p_referee]),[['fn_settle_signup_referral','new-social'],['fn_settle_signup_referral','new-social']]);
    actions.length=0;
    const complete={pokerAlias:'RiverTiger18',referralExpected:club.code,birthYear:'1990',birthMonth:'02',city:' Austin ',state:'TX',outsideUs:false,ageConfirmed:true};
    const finished=await submit(complete);assert.equal(finished.code,200);assert.equal(storedProfile.city,'Austin');assert.equal(storedProfile.username,'rivertiger18');assert.equal(user.user_metadata.poker_alias,'RiverTiger18');
    assert.deepEqual(actions.map(x=>x.name),['claim','fn_settle_signup_referral']);assert.equal(actions[0].code,'ZG9YGMZ');
    assert.equal(actions[1].params.p_referee,'new-social');assert.match(finished.body.next,/verify-phone/);
    assert.equal(new URL(finished.body.next,'https://example.invalid').searchParams.get('next'),club.joinPath);
    assert.equal((await submit(complete)).code,200);assert.equal(actions.length,2,'completed replay must not initiate a second claim');
});

test('social enrollment distinguishes an acknowledged referral, an ineligible invite, and a retryable failure', async () => {
    async function completeCase({ kind, outcome, existingCode }) {
        const code = kind === 'arena' ? 'abc23456' : '1';
        const user = {
            id: 'new-social', user_metadata: {},
            app_metadata: { provider: 'facebook', signup_profile_details_pending: true, signup_referral: { kind, code, playerNumber: '1' } },
        };
        const updates = [];
        const db = {
            auth: { admin: {
                getUserById: async () => ({ data: { user } }),
                updateUserById: async (_id, patch) => { updates.push(patch); Object.assign(user.app_metadata, patch.app_metadata); return {}; },
            } },
            from(table) {
                if (table === 'arena_invites') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { code: existingCode } }) }) }) };
                assert.equal(table, 'profiles');
                return { update: profile => ({ eq: () => ({ is: () => ({ select: () => ({ maybeSingle: async () => ({ data: profile }) }) }) }) }) };
            },
            rpc: async name => ({ data: name === 'is_reserved_username' ? false : name === 'check_username_available' ? true : outcome }),
        };
        const handler = load('../pages/api/profile/signup-details.js', {
            '/supabaseAdmin': { getSupabaseAdmin: () => db }, '/apiRateLimit': rateLimit,
            '/serverAuth': { getServerUserWithFallback: async () => ({ user }) },
            '/signupReferralBinding': { readSignupReferralBinding: () => null },
            '/signupReferralAccount.mjs': account, '/signupProfileDetails.mjs': profile, '/signupAlias.mjs': alias,
            '/growthServer.mjs': { bindArenaInvite: async () => ({ ok: true, result: outcome }) },
            '/clubInvite': { isSafeRelativePath, claimInvite: async () => outcome },
        });
        const req = { method: 'POST', headers: { authorization: 'Bearer local' }, body: {
            accountId: user.id, pokerAlias: 'RiverTiger18', city: 'Austin', state: 'TX', outsideUs: false, birthYear: '1990', birthMonth: '03', ageConfirmed: true,
        } };
        const res = response();
        await handler(req, res);
        if (res.code === 200) {
            assert.equal(user.app_metadata.signup_profile_details_pending, false);
            const repeat = response();
            await handler(req, repeat);
            assert.equal(repeat.body.referralNotice, res.body.referralNotice);
            assert.equal(repeat.body.completed, true);
        } else {
            assert.equal(user.app_metadata.signup_profile_details_pending, true);
            assert.equal(user.app_metadata.signup_profile_details_completed, undefined);
        }
        return res;
    }
    assert.equal((await completeCase({ kind: 'player', outcome: { ok: true, reason: 'no_referral' } })).code, 503);
    assert.equal((await completeCase({ kind: 'player', outcome: { ok: false, reason: 'no_profile' } })).code, 503);
    assert.match((await completeCase({ kind: 'player', outcome: { ok: false, reason: 'award_refused', referrer_id: 'owner' } })).body.referralNotice, /Was Recorded/);
    assert.match((await completeCase({ kind: 'club', outcome: { success: false, code: 'expired' } })).body.referralNotice, /Could Not Be Applied/);
    const acceptedArena = await completeCase({ kind: 'arena', outcome: { ok: true, reason: 'accepted' } });
    assert.equal(acceptedArena.code, 200);
    assert.equal(acceptedArena.body.referralNotice, null);
    assert.equal((await completeCase({ kind: 'arena', outcome: { ok: false, reason: 'temporary_failure' } })).code, 503);
    assert.match((await completeCase({ kind: 'arena', outcome: { ok: false, reason: 'already_referred' }, existingCode: 'xy123456' })).body.referralNotice, /Earlier/);
    assert.equal((await completeCase({ kind: 'arena', outcome: { ok: false, reason: 'already_referred' }, existingCode: 'abc23456' })).body.referralNotice, null);
});

test('availability distinguishes a free handle, own handle, reserved handle, invalid input and lookup failure', async () => {
    let reserved = false, free = true, invalidSession = false, failure = null, lookups = 0;
    const db = {
        rpc: async name => {
            lookups++;
            return { data: name === 'is_reserved_username' ? reserved : free, error: failure };
        },
        from: () => ({ select: () => ({ eq: (_key, id) => ({ maybeSingle: async () => ({
            data: { username: id === 'owner' ? 'rivertiger' : 'another' },
        }) }) }) }),
    };
    const handler = load('../pages/api/profile/signup-alias.js', {
        '/signupAlias.mjs': alias, '/apiRateLimit': rateLimit, '/supabaseAdmin': { getSupabaseAdmin: () => db },
        '/pacedRouteBudget.mjs': pacedRouteBudget,
        '/serverAuth': { getServerUserWithFallback: async () => invalidSession ? { error: 'Expired' } : { user: { id: 'owner' } } },
    });
    async function check(pokerAlias, accountId, token) {
        const res = response();
        await handler({ method: 'POST', body: { pokerAlias, accountId }, headers: token ? { authorization: 'Bearer local' } : {} }, res);
        return res;
    }
    assert.equal((await check('a')).code, 400);
    assert.equal(lookups, 0);
    assert.equal((await check('RiverTiger')).body.available, true);
    free = false;
    assert.equal((await check('RiverTiger', 'owner')).body.available, false, 'an arbitrary caller cannot impersonate the owner');
    assert.equal((await check('RiverTiger', null, true)).body.available, true);
    reserved = true;
    assert.equal((await check('RiverTiger', null, true)).body.available, false, 'reserved handle is unavailable, even to an owner');
    invalidSession = true;
    assert.equal((await check('RiverTiger', null, true)).code, 401);
    failure = 'temporary';
    assert.equal((await check('RiverTiger')).code, 503);
    failure = null;
    free = null;
    assert.equal((await check('RiverTiger')).code, 503);
});

test('OAuth submit translates a concurrent handle claim into a recoverable field conflict', async () => {
    const user = { id: 'new-social', app_metadata: { provider: 'google', signup_profile_details_pending: true } };
    const db = {
        auth: { admin: { getUserById: async () => ({ data: { user } }) } },
        rpc: async name => ({ data: name === 'check_username_available' }),
        from: () => ({ update: () => ({ eq: () => ({ is: () => ({ select: () => ({ maybeSingle: async () => ({
            error: { code: '23505', message: 'duplicate key value violates unique constraint "idx_profiles_username_lower"' },
        }) }) }) }) }) }),
    };
    const handler = load('../pages/api/profile/signup-details.js', {
        '/supabaseAdmin': { getSupabaseAdmin: () => db }, '/apiRateLimit': rateLimit, '/serverAuth': { getServerUserWithFallback: async () => ({ user }) },
        '/signupReferralBinding': { readSignupReferralBinding: () => null }, '/signupReferralAccount.mjs': account, '/signupProfileDetails.mjs': profile,
        '/signupAlias.mjs': alias, '/growthServer.mjs': {}, '/clubInvite': { isSafeRelativePath },
    });
    const body = { accountId: user.id, pokerAlias: 'RiverTiger', city: 'Austin', state: 'TX', outsideUs: false, birthYear: '1990', birthMonth: '03', ageConfirmed: true };
    const res = response();
    await handler({ method: 'POST', headers: {}, body }, res);
    assert.equal(res.code, 409);
    assert.equal(res.body.code, 'alias_taken');
    assert.equal(user.app_metadata.signup_profile_details_pending, true);
});

test('Reddit instant signup distinguishes a lost alias race from a duplicate email or a lost connection', async () => {
    const dependencies = {
        '/supabase-js': {},
        '/apiRateLimit': rateLimit,
        '/apiErrorHandler': {},
        '/antiAbuse.js': { default: {} },
        '/supabaseKeys.js': {},
        '/passwordStrength.js': await import('../src/lib/passwordStrength.js'),
        '/signupAlias.mjs': alias,
        '/signupOutcome.mjs': await import('../src/lib/signupOutcome.mjs'),
        '/redditStart/account.mjs': await import('../src/lib/redditStart/account.mjs'),
        '/growth/redditWelcome.mjs': await import('../src/lib/growth/redditWelcome.mjs'),
        '/redditStart/welcomeBonus.mjs': await import('../src/lib/redditStart/welcomeBonus.mjs'),
    };
    const selectedAlias = 'RiverAliasRace';
    const firstTouch = { acquisition_utm_source: 'reddit', acquisition_landing_path: '/start', acquisition_rdt_cid: 'Click123' };
    async function run(error) {
        let checks = 0;
        const db = {
            rpc: async name => ({ data: name === 'check_username_available' ? ++checks === 1 : false }),
            auth: { admin: { createUser: async payload => {
                assert.equal(payload.user_metadata.poker_alias, selectedAlias);
                assert.equal(payload.user_metadata.signup_exact_alias, true);
                assert.equal(payload.user_metadata.acquisition_rdt_cid, firstTouch.acquisition_rdt_cid);
                return { error, data: {} };
            } } },
        };
        const handler = load('../pages/api/reddit/start-signup.js', { ...dependencies, '/supabaseServerClient': { createClient: () => db } },
            {process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test' } }});
        const res = response();
        await handler({ method:'POST', headers:{}, body:{ alias:selectedAlias, email:'local@example.invalid', password:'MyRiver234Sigma!7', firstTouch } }, res);
        return [res.code, res.body.code, checks];
    }
    assert.deepEqual(await run({ code:'unexpected_failure', status:500, message:'Database Error Saving New User' }), [409, 'alias_taken', 2]);
    assert.deepEqual(await run({ code:'email_exists', status:422, message:'Email Already Registered' }), [409, 'email_exists', 1]);
    assert.deepEqual(await run({ name:'AuthRetryableFetchError', status:503, message:'Failed To Fetch' }), [400, 'create_failed', 1]);
});

test('a social signup records its referral at the begin step, and a database refusal never blocks the signup', async () => {
    async function begin(referral, rpcError = null) {
        const calls = []; const order = [];
        const user = { id: 'new-social', created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), app_metadata: { provider: 'facebook' }, user_metadata: {} };
        const db = { auth: { admin: { getUserById: async () => ({ data: { user } }), updateUserById: async () => { order.push('saved'); return {}; } } },
            rpc: async (name, params) => { order.push('recorded'); calls.push([name, params.p_referee]); return { data: null, error: rpcError }; } };
        const handler = load('../pages/api/profile/signup-details.js', {
            '/supabaseAdmin': { getSupabaseAdmin: () => db }, '/apiRateLimit': rateLimit, '/serverAuth': { getServerUserWithFallback: async () => ({ user }) },
            '/signupReferralBinding': { readSignupReferralBinding: () => referral, clearSignupReferralBinding: () => {} },
            '/signupReferralAccount.mjs': account, '/signupProfileDetails.mjs': profile, '/signupAlias.mjs': alias, '/growthServer.mjs': {},
            '/clubInvite': { isSafeRelativePath, claimInvite: async () => assert.fail('begin must not claim') },
        }, { console: { warn() {} } });
        const res = response();
        await handler({ method: 'POST', headers: { authorization: 'Bearer test' }, body: { accountId: user.id, action: 'begin', next: '/hub' } }, res);
        return { code: res.code, calls, order };
    }
    const recorded = [['fn_settle_signup_referral', 'new-social']];
    for (const referral of [club, { kind: 'player', code: '1022644', playerNumber: '1022644' }]) {
        const got = await begin(referral);
        assert.equal(got.code, 200); assert.deepEqual(got.calls, recorded);
        assert.deepEqual(got.order, ['saved', 'recorded'], 'the settlement reads the account, so the account is saved first');
    }
    assert.equal((await begin(club, { message: 'down' })).code, 200);
    assert.deepEqual((await begin(null)).calls, []);
    assert.deepEqual((await begin({ kind: 'arena', code: 'abc23456', playerNumber: '1' })).calls, []);
});

test('a retained club referral preserves the game and onboarding step without widening redirect scope', () => {
    for (const game of ['/hub/commander/home-games?host=1', '/hub/commander/home-games?join=1', '/hub/home-games/oak-lawn', '/hub/commander/home-games/a1']) {
        assert.equal(account.referralDestination(game, club), game);
        const phone = '/hub/verify-phone?welcome=1&next=' + encodeURIComponent(game);
        assert.equal(account.referralDestination(phone, club), phone);
        assert.equal(account.referralDestination('/hub/welcome?next=' + encodeURIComponent(game), club), phone);
        assert.equal(linkedSignupReferral({ redirect: game, invite: club.code }).code, club.code);
    }
    for (const path of ['//hub/home-games', '/hub/home-games/..', '/hub/home-games?next=//bad', '/hub/commander/home-games?host=1&redirect=//bad']) {
        assert.equal(account.referralDestination(path, club), club.joinPath);
    }
});
