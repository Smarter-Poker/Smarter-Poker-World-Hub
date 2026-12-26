import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRoute, fakeRes, routeSource } from './helpers/route-harness.mjs';
import { dispatchRecentJoins } from '../src/lib/push/fastClubJoin.mjs';

const member = '03b75d62-d818-4742-8ee2-105233801df3';
const club = '59044e71-a3a6-4b82-8bbf-15f1221888bc';
const limits = { applyRateLimit: () => true, LIMITS: { write: {} } };

test('dispatch takes only the authenticated identity, never a recipient, player or title', async () => {
    const calls = [];
    let user = null;
    const { default: handler } = await loadRoute('pages/api/notifications/dispatch-join.js', { imports: {
        supabaseAdmin: { getSupabaseAdmin: () => 'service' }, apiRateLimit: limits,
        serverAuth: { getServerUserWithFallback: async () => ({user}) },
        fastClubJoin: { afterJoin: (...args) => calls.push(args) },
    }});
    const invoke = async (method, body) => {
        const res = fakeRes();
        await handler({method,body,query:{userId:club}},res);
        assert.match(res.headers['cache-control'],/no-store/);
        return res.statusCode;
    };
    assert.equal(await invoke('GET'),405);
    assert.equal(await invoke('POST'),401);
    user = {id:member};
    assert.equal(await invoke('POST',{member:club}),400);
    assert.equal(await invoke('POST'),202);
    assert.deepEqual(calls,[['service',member]]);
});

test('a missing sender or ambiguous RPC response must not manufacture a second delivery', async () => {
    let claimed = 0, sends = 0;
    const db = { rpc: async (name, args) => {
        assert.equal(name,'claim_recent_club_join_pushes');
        assert.deepEqual(args,{p_member:member,p_club:club});
        if (++claimed===1) throw new Error('transport interrupted');
        return {data: claimed===2 ? [] : [{id:member}]};
    }};
    const sender = async () => ({ configured:true, send: async (conn,rows) => {
        assert.equal(conn,db);
        assert.deepEqual(rows,[{id:member}]);
        sends++;
    }});
    await assert.rejects(dispatchRecentJoins(db,member,club,async()=>({configured:false})),/unavailable/);
    assert.equal(claimed,0);
    await assert.rejects(dispatchRecentJoins(db,member,club,sender),/interrupted/);
    await dispatchRecentJoins(db,member,club,sender);
    assert.equal(sends,0);
    await dispatchRecentJoins(db,member,club,sender);
    assert.equal(sends,1);
});

test('invite callback requests delivery only after success, including when navigation follows', async () => {
    let result;
    const requests = [];
    const { autoJoinInvitedClub } = await loadRoute('src/lib/clubInvite.js', { imports: {
        supabaseKeys: {resolveAnonKey:()=>({key:'public'}), SUPABASE_URL_FALLBACK:'https://local.invalid'},
        safeRedirect: {isSafeRedirectPath:()=>false,safeRedirectPath:()=>''},
    },globals: { window:{location:{}}, fetch: async (url,options) => {
        if (url.endsWith('/rpc/fn_join_club_atomic')) return { ok:true,json:async()=>result };
        requests.push({url,options});
        throw new Error('offline');
    }}});
    for (result of [{success:false},{success:true,status:'pending'},{success:true,status:'active'}]) {
        assert.deepEqual(await autoJoinInvitedClub('session',{clubId:club,userId:member}),result);
    }
    assert.equal(requests.length,1);
    assert.equal(requests[0].url,'/api/notifications/dispatch-join');
    assert.equal(requests[0].options.keepalive,true);
    assert.equal(requests[0].options.headers.Authorization,'Bearer session');
    assert.equal(requests[0].options.body,undefined);
});

test('only an authorized operator can retry the exact failed attempt and no ticket action runs', async () => {
    let outcome='queued';
    const calls=[], logs=[];
    const unrelated=()=>calls.push(['unexpected verification or payout action']);
    const db = {
        rpc:async(name,args)=>{calls.push([name,{...args}]);return {data:outcome};},
        from:name=>{assert.equal(name,'admin_audit_log');return {insert:async log=>logs.push(log)};},
    };
    const { default: handler }=await loadRoute('pages/api/admin/host-ticket-action.js',{globals:{
        process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://local.invalid',NEXT_PUBLIC_SUPABASE_ANON_KEY:'public'}},
    },imports:{
        adminSecondFactor:{withAdminSecondFactor:fn=>fn,isPlatformAdminProfile:()=>false},
        apiRateLimit:limits,supabaseServerClient:{createClient:()=>db},apiErrorHandler:{reportApiError:()=>{}},
        operationalAlerts:{authorizedAlert:()=>false},transactionalEmail:{sendTransactionalEmail:null},
        sendEmailVerification:{sendEmailVerification:unrelated},
        emailVerifyCode:{EMAIL_CODE_TTL_MS:600000,generateSixDigitEmailCode:unrelated,hashEmailVerifyCode:unrelated},
        delivery:{sendSms:null},promoLimit:{createPromoLimit:unrelated},signupPrefillToken:{sealPrefillToken:null},
        ticketQueueReconcile:{reconcileTicketQueueStatuses:null,flushPendingMetaCapiReceipts:null,evaluateSilentFunnelHealth:null},
        kingsClubAdOffers:{normalizeKingsClubAdOffer:null},kingsClubAdOfferPayout:{attemptKingsClubAdOfferAutoPayout:unrelated},
    }});
    const act=async (admin,attempt)=>{
        const res=fakeRes();
        await handler({headers:{},method:'POST',adminSecondFactor:admin?{userId:club}:null,
            body:{action:'retry_join_notice',id:member,attempt}},res);
        return res.statusCode;
    };
    assert.equal(await act(false,1),401);
    assert.equal(await act(true,0),400);
    assert.equal(await act(true,1),200);
    outcome='stale';
    assert.equal(await act(true,1),409);
    assert.deepEqual(calls,Array(2).fill(['retry_failed_club_join',{p_notice:member,p_attempt:1}]));
    assert.equal(logs[0].target_type,'club_join_deliveries');
    assert.equal(logs[1].details.outcome,'stale');
});

test('server-side admissions and admin metrics are connected to the same delivery contract',async()=>{
    for(const file of ['club-arena/join-request-decision','club-arena/join-club','profile/signup-details',
        'promo/accept-welcome-back','reddit/claim-welcome-bonus','reddit/start-signup']) {
        assert.match(await routeSource('pages/api/'+file+'.js'),/afterJoin\(/,file);
    }
    assert.match(await routeSource('pages/api/admin/auth-health-data.js'),/adm.rpc\('club_join_operations'\)/);
    assert.match(await routeSource('pages/admin/signup-health.js'),/<JoinOperations report=\{state.joinDelivery.operations\}/);
});
