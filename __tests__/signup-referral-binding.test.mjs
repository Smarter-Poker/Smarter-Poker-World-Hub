import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as club from '../src/lib/clubInvite.js';
import * as arena from '../src/lib/growth/arenaReferral.mjs';
import * as pending from '../src/lib/pendingSignupCodes.mjs';
import * as prefill from '../src/lib/signupPrefill.mjs';
import * as firstTouch from '../src/lib/acquisition/firstTouch.mjs';
import { runKingsClubInviteOffers } from '../src/lib/acquisition/kingsClubInviteOffers.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const invite = { found: true, code: 'ZG9YGMZ', join_path: '/hub/club-arena/invite/kings?ref=1&i=ZG9YGMZ',
    inviter: { alias: 'KingFish', player_number: 1 }, club: { name: 'KINGS CLUB', club_id: 25450 } };

function load(relative, imports, globals = {}) {
    const source = readFileSync(new URL(relative, import.meta.url), 'utf8');
    const js = ts.transpileModule(source, { fileName: 'module.tsx',
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(js, { module, exports: module.exports, Buffer, URL, URLSearchParams, Date, console,
        process: { env: { NODE_ENV: 'production', SIGNUP_REFERRAL_SIGNING_SECRET: 'unit-testing-only' } },
        require: name => imports[name] ?? require(name), ...globals });
    return module.exports;
}
function response() {
    const headers = new Map();
    return { setHeader: (k,v) => headers.set(k,v), getHeader: k => headers.get(k),
        status(n) { this.code = n; return this; }, json(body) { this.body = body; } };
}
function harness() {
    const queries = [];
    const lookup = async (code, options) => {
        queries.push([code,options.countClick]);
        return code === invite.code ? invite : { found: false };
    };
    const db = { from: table => ({ select: () => ({ eq: (key, value) => ({ maybeSingle: async () => ({
        data: table === 'arena_invite_codes' && value === '23456789' ? { user_id:'arena-owner' } :
            table === 'profiles' && key === 'id' && value === 'arena-owner' ? { alias:' KingFish ', username:'kingfish', player_number:1 } :
            table === 'profiles' && ((key === 'player_number' && ['1','23456789'].includes(value)) || value === 'KP-TEST') ?
                { alias:' KingFish ', username:'kingfish', player_number:key === 'player_number' ? value : '1' } : null,
    }) }) }) }) };
    const server = load('../src/lib/signupReferralBinding.js', {
        '../../lib/supabaseAdmin': { getSupabaseAdmin: () => db }, './clubInvite.js': { ...club, resolveInviteServer: lookup },
        './growth/arenaReferral.mjs': arena, './pendingSignupCodes.mjs': pending,
    });
    const handler = load('../pages/api/auth/signup-referral.js', {
        '../../../src/lib/signupReferralBinding': server,
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    }).default;
    return { queries, lookup, server, handler };
}

test('manual lookup stays editable; a real link freezes the verified code and rejects an unsigned substitution', async () => {
    const { handler } = harness();
    const post = async (body,cookie='') => {
        const res=response();
        await handler({ method:'POST', headers:{ cookie }, body }, res);
        return res;
    };
    const manual = await post({ mode:'manual', code:'KP-TEST' });
    assert.equal(manual.body.referral.playerNumber, '1');
    assert.equal(manual.body.locked, false);
    assert.equal(manual.getHeader('Set-Cookie'), undefined);
    const linked = await post({ mode:'link', code:'ZG9YGMZ', kind:'club', playerNumber:'999', clubNumber:'123' });
    assert.equal(linked.body.referral.code, 'ZG9YGMZ');
    assert.equal(linked.body.referral.playerNumber, '1');
    assert.equal(linked.body.referral.clubNumber, '25450');
    assert.equal(linked.body.locked, true);
    const fullCookie = linked.getHeader('Set-Cookie')[0];
    assert.match(fullCookie, /HttpOnly/);
    assert.match(fullCookie, /Secure/);
    const cookie = fullCookie.split(';')[0];
    for (const mode of ['read','link','manual']) {
        const next=await post({ mode,code:'23456789' },cookie);
        assert.equal(next.body.referral.code, 'ZG9YGMZ');
        assert.equal(next.getHeader('Set-Cookie'), undefined);
    }
    const [name,pair] = cookie.split('=');
    const [original,signature] = pair.split('.');
    const forged=Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(original,'base64url')),playerNumber:'999'})).toString('base64url');
    const corrupt = name+'='+forged+'.'+signature;
    assert.equal((await post({mode:'read'},corrupt)).body.referral,null);
    const recovered = await post({mode:'link',code:invite.code,kind:'club'},corrupt);
    assert.equal(recovered.body.referral.playerNumber,'1');
    assert.ok(recovered.getHeader('Set-Cookie'));
    assert.equal((await post({mode:'link',code:'BAD-UNKNOWN'})).code,400);
});

test('numeric player IDs, club invitation tokens and Arena referrals are resolved in their own namespace', async () => {
    const { server } = harness();
    assert.equal((await server.resolveSignupReferralCode('23456789')).kind, 'player');
    const friend = await server.resolveSignupReferralCode('23456789','arena');
    assert.equal(friend.kind, 'arena');
    assert.equal(friend.playerNumber, '1');
    assert.equal(friend.alias, 'KingFish');
    assert.equal((await server.resolveSignupReferralCode('KP-TEST')).kind, 'crew');
    const kingFish = await server.resolveSignupReferralCode('kIngFiSh');
    assert.equal(kingFish.code, '1');
    assert.equal(kingFish.playerNumber, '1');
    assert.equal(kingFish.kind, 'player');
    assert.equal(kingFish.alias, 'KingFish');
    const c=await server.resolveSignupReferralCode('ZG9YGMZ','club');
    const href=new URL(server.signupHrefForBinding(c),'https://smarter.poker');
    assert.equal(href.pathname,'/auth/signup');
    assert.equal(href.searchParams.get('invite'),invite.code);
    assert.equal(href.searchParams.get('ref'),'1');
    assert.equal(href.searchParams.get('redirect'),invite.join_path);
    assert.equal(await server.resolveSignupReferralCode('ABCDEFGH','arena'), null);
    assert.equal(server.referralFromResolvedClub({...invite,join_path:'https://example.invalid/'}),null);
    const conflicting=server.referralFromResolvedClub({...invite,join_path:'/hub/club-arena/invite/kings?ref=999&ref=8&i=ABC2345&agent=other'});
    assert.equal(conflicting.joinPath,invite.join_path);
    assert.equal(conflicting.playerNumber,'1');
});

test('share short link routes guests and members differently, keeps the first invite, and leaves previews uncounted', async () => {
    const { lookup, server, queries } = harness();
    const navigations=[], remembered=[];
    let hasSession=false;
    const page=load('../pages/i/[code].js',{
        'react':{ useEffect:fn=>fn(),useState:()=>[null,()=>{}] }, 'next/head':{default:()=>null},
        '../../src/lib/clubInvite':{...club,resolveInviteServer:lookup,rememberInvite:code=>remembered.push(code)},
        '../../src/lib/signupReferralBinding':server,
        '../../src/lib/authUtils':{getSessionToken:()=>hasSession?'session':null},
        '../../styles/ClubInvite.module.css':{default:{}},
        '../../src/components/landing/BridgeAuthShell':{BridgeInviteHandoff:()=>null},
        '../../src/lib/signupPrefill.mjs':prefill,
        '../../src/lib/acquisition/firstTouch.mjs':firstTouch,
    },{window:{location:{replace:path=>navigations.push(path)}}});
    const run=(agent,cookie='') => {
        const res=response();
        return page.getServerSideProps({params:{code:invite.code},req:{headers:{'user-agent':agent,cookie}},res})
            .then(({props})=>({props,res}));
    };
    const first=await run('Safari');
    assert.equal(first.res.getHeader('Set-Cookie').length,2);
    page.default(first.props);
    assert.equal(navigations[0],first.props.signupHref);
    hasSession=true;
    page.default(first.props);
    assert.equal(navigations[1],invite.join_path);
    assert.equal(remembered.join(','),'ZG9YGMZ,ZG9YGMZ');
    const preview=await run('WhatsApp/2.24');
    page.default(preview.props);
    assert.equal(preview.res.getHeader('Set-Cookie'),undefined);
    assert.equal(navigations.length,2);
    const legacy=club.CLUB_INVITE_COOKIE+'='+club.inviteCookieValue(invite.code,Date.now()-100);
    const reopened=await run('Safari',legacy);
    assert.equal(reopened.res.getHeader('Set-Cookie').length,1);
    assert.deepEqual(queries.map(x=>x[1]),[true,false,false]);
});


test('direct signup promotes a fresh legacy club cookie only after resolving its owner, keeping the original expiry', async () => {
  const { handler, queries, server } = harness();
  const firstSeen = Date.now() - 10000;
  const cookie = club.CLUB_INVITE_COOKIE + '=' + club.inviteCookieValue('ZG9YGMZ', firstSeen);
  const res = response();
  await handler({ method:'POST', headers:{ cookie }, body:{mode:'link',code:'23456789',kind:'player'} }, res);
  assert.equal(res.body.referral.code,'ZG9YGMZ');
  assert.equal(res.body.referral.playerNumber,'1');
  assert.equal(res.body.referral.firstSeen,firstSeen);
  assert.equal(res.body.locked,true);
  assert.deepEqual(queries.map(item => item[1]), [false]);
  const signed = res.getHeader('Set-Cookie')[0].split(';')[0];
  assert.equal(server.readSignupReferralBinding({headers:{cookie:signed}}).firstSeen, firstSeen);
  const expired = response();
  await handler({ method:'POST', headers:{cookie:club.CLUB_INVITE_COOKIE+'='+club.inviteCookieValue('ZG9YGMZ',Date.now()-club.CLUB_INVITE_TTL_MS-1)},body:{mode:'read'} },expired);
  assert.equal(expired.body.referral,null);
});

// 2026-12-23: 29 chip offers went to people who already had an account, and the
// link sent a signed-out reader to Create Account.
test('the chip offer a member receives opens Sign In with the club kept, not Create Account', async () => {
    const offer={id:'o1',user_id:'u1',invite_code:invite.code,amount:25,note:'',email_sent_at:null,email_error:null,sms_sent_at:null,sms_error:null};
    const answers={club_invite_chip_offers:[offer],profiles:[{id:'u1',username:'member',email:'member@gmail.com',phone:'+15125550100'}]};
    const sb={ rpc:async()=>({data:{claimed_count:0},error:null}), from:table=>{
        const q=new Proxy({},{get:(_,key)=>key==='then'?(ok,no)=>Promise.resolve({data:answers[table]||[],error:null}).then(ok,no):()=>q});
        return q;
    } };
    const sent=[];
    await runKingsClubInviteOffers(sb,{ autoSeedIndependent:false, sendEmail:async m=>{sent.push(m.text);return {ok:true};},
        sendSms:async(...a)=>{sent.push(JSON.stringify(a));return {ok:true};} });
    assert.equal(sent.length,2);
    const links=sent.map(text=>new URL(text.match(/https:\/\/smarter\.poker\/i\/[^\s"\\]+/)[0]));
    const { lookup, server } = harness();
    const navigations=[], labels=[];
    const page=load('../pages/i/[code].js',{
        'react':{ useEffect:fn=>fn(),useState:()=>[null,()=>{}] }, 'next/head':{default:()=>null},
        '../../src/lib/clubInvite':{...club,resolveInviteServer:lookup,rememberInvite:()=>{}},
        '../../src/lib/signupReferralBinding':server,
        '../../src/lib/authUtils':{getSessionToken:()=>null},
        '../../styles/ClubInvite.module.css':{default:{}},
        '../../src/components/landing/BridgeAuthShell':{BridgeInviteHandoff:()=>null},
        '../../src/lib/signupPrefill.mjs':prefill,
        '../../src/lib/acquisition/firstTouch.mjs':firstTouch,
    },{window:{location:{replace:path=>navigations.push(path)}}});
    const open=async query=>{
        const {props}=await page.getServerSideProps({params:{code:invite.code},query,req:{headers:{'user-agent':'Safari',cookie:''}},res:response()});
        labels.push(JSON.stringify(page.default(props)).includes('Continue To Sign In'));
        return new URL(navigations.at(-1),'https://smarter.poker');
    };
    for (const link of links) {
        const to=await open(Object.fromEntries(link.searchParams));
        assert.equal(to.pathname,'/auth/login');
        assert.equal(to.searchParams.get('invite'),invite.code);
        assert.equal(to.searchParams.get('redirect'),invite.join_path);
    }
    // An ordinary share still offers a new account.
    assert.equal((await open({})).pathname,'/auth/signup');
    assert.deepEqual(labels,[true,true,false]);
});
