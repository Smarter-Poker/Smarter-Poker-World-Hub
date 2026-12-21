import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';
import { joinReportCsv, joinReportSearch, delayFromJoin } from '../src/lib/notifications/joinReport.mjs';

const player='90233ae2-50c6-4daa-8d49-1e6a1c2f643e';
const env={NEXT_PUBLIC_SUPABASE_URL:'https://local.invalid',NEXT_PUBLIC_SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'test'};
const apiRateLimit={applyRateLimit:()=>true,LIMITS:{read:{}}};
const apiErrorHandler={reportApiError:()=>{}};

test('operator filters use UTC days, preserve microseconds, and never query on unauthorized or invalid requests',async()=>{
    const calls=[];
    let fail=false;
    const db={rpc:async(name,args)=>{
        calls.push([name,{...args}]);
        return fail?{error:{message:'private'}}:{data:{rows:[]}};
    }};
    const {default:handler}=await loadRoute('pages/api/admin/auth-health-data.js',{
        globals:{process:{env}},
        imports:{apiRateLimit,apiErrorHandler,
            adminSecondFactor:{withAdminSecondFactor:fn=>fn,isPlatformAdminProfile:()=>false},
            operationalAlerts:{authorizedAlert:()=>false},
            supabaseServerClient:{createClient:()=>db},
            growthScorecard:{loadGrowthScorecard:null},venueInquiryReceipts:{loadVenueInquiryReceipts:null},
            ticketQueueReconcile:{evaluateSilentFunnelHealth:null},adCreativeRoi:{buildAdIdRoiLeaderboard:null},
            metaLeadPipelineSummary:{summarizeMetaLeadPipeline:null,summarizeClientAuthErrors:null,summarizeSmsOtpDelivery:null,summarizeFunnelByBrowser:null,filterActiveProbeHeartbeats:null},
            attributionSummary:{loadRecentSignupAttribution:null,loadRealHumanSignupActivity:null},seoFunnelRollup:{loadSeoFunnelRollup:null},
        },
    });
    const filters=new Map(Object.entries({from:'2026-11-01',through:'2026-11-01',club:'Club & Co',player:' 1000 '}));
    const last={confirmed_at:'2026-11-01T07:00:00.000127+00:00',admission_id:player};
    const query=Object.fromEntries(new URLSearchParams(joinReportSearch(filters,last)));
    const send=async(extra,admin=true)=>{
        const res=fakeRes();
        await handler({method:'GET',query:{...query,...extra},headers:{},adminSecondFactor:admin?{userId:player}:null},res);
        assert.match(res.headers['cache-control'],/no-store/);
        if(res.statusCode===200) assert.ok(Number.isFinite(res.body.reportMs));
        return res.statusCode;
    };
    assert.equal(await send({},false),401);
    for(const args of [{through:'2026-11-31'},{cursor:''},{player:['bad']},{from:'2026-01-01'},{before:'tomorrow'}])
        assert.equal(await send(args),400);
    assert.equal(calls.length,0);
    assert.equal(await send({}),200);
    assert.deepEqual(calls,[['club_join_report',{p_from:'2026-11-01',p_until:'2026-11-02',p_club:'Club & Co',
        p_search:'1000',p_before:last.confirmed_at,p_cursor:player}]]);
    fail=true;
    assert.equal(await send({}),503);
});

test('export is a safe projection of the selected page, including admissions without notices',()=>{
    const csv=joinReportCsv({rows:[{player:'  =BAD()',club:'One, "Two"',note:'never-export',deliveries:[
        {recipient:'Alice',devices:[{registration:'A',endpoint:'never-export'},{registration:'B'}]}]},
        {player:'@cmd',reason:'no_attribution'}]});
    assert.equal(csv.split('\r\n').length,4);
    assert.ok(csv.includes("'  =BAD()") && csv.includes("'@cmd") && csv.includes('"One, ""Two"""'));
    assert.doesNotMatch(csv,/never-export/);
    assert.equal(delayFromJoin('2026-11-01T01:59:59-05:00','2026-11-01T01:00:00-06:00'),'1.0 s');
    assert.equal(delayFromJoin('2026-11-02','2026-11-01'),'Timing Unavailable');
    assert.equal(delayFromJoin('2026-11-02',null),'Unconfirmed');
});

test('a pending or refused numeric join cannot dispatch or perform post-admission actions',async()=>{
    const calls=[];
    let result;
    const client={from:name=>({select(){return this;},eq(){return this;},or(){return this;},
        maybeSingle:async()=>({data:name==='clubs'?{id:player}:null})}),
        rpc:async(name,args)=>{calls.push([name,{...args}]);return {data:result};}};
    const {default:handler}=await loadRoute('pages/api/club-arena/join-club.js',{
        globals:{process:{env}},requires:{RateLimiter:{applyRateLimit:()=>true},idempotency:{checkIdempotency:()=>false}},
        imports:{apiErrorHandler,serverAuth:{getServerUserWithFallback:async()=>({user:{id:player}})},
            supabaseServerClient:{createClient:(url,key,options)=>{
                if(key==='public')assert.equal(options.global.headers.Authorization,'Bearer player-session');
                return client;
            }}},
    });
    for (const [status,expected] of [['pending',200],['banned',403],['refused',409],['existing',409]]) {
        result={status,club_id:player};
        const res=fakeRes();
        await handler({method:'POST',headers:{authorization:'Bearer player-session'},body:{clubCode:'25450'}},res);
        assert.equal(res.statusCode,expected);
    }
    assert.deepEqual(calls,Array(4).fill(['hub_join_by_code',{p_code:'25450',p_agent_number:null}]));
});

test('no competing staff join producers in application routes or newer migrations',()=>{
    const registry=['pages/api/profile/signup-details.js'];
    const jsPaths=['pages','src','lib'].flatMap(dir=>readdirSync(dir,{recursive:true}).filter(file=>/\.[cm]?[jt]sx?$/.test(file)).map(file=>dir+'/'+file));
    const producers=jsPaths.filter(path=>/\btype\s*:\s*['"](?:club_invite_joined|member_joined)['"]/.test(readFileSync(path,'utf8')));
    assert.deepEqual(producers,registry);
    const source=readFileSync(registry[0],'utf8');
    assert.match(source,/if \(admission\.confirmed\)[\s\S]{0,600}userId: caller\.id,\s+type: 'club_invite_joined'[\s\S]{0,540}source: 'club_host_auto_welcome'/);
    for(const file of readdirSync('supabase/migrations').filter(file=>file>'20261221015103_zz' && file.endsWith('.sql'))){
        const sql=readFileSync('supabase/migrations/'+file,'utf8').replace(/--[^\n]*/g,'');
        for(const statement of sql.split(';')) if(/insert\s+into\s+(?:public\.)?(?:notifications|push_outbox)\b/i.test(statement))
          assert.doesNotMatch(statement,/'(?:member_joined|club_invite_joined)'/i,file);
    }
});

test('stage percentiles use independent samples, expose unknown rows and reject reversed clocks',async()=>{
    const {joinTiming}=await import('../src/lib/notifications/joinReport.mjs');
    const at=ms=>new Date(1700000000000+ms).toISOString();
    const delivery={queued_at:at(1),sent_at:at(501),opened_at:at(900),devices:[
        {started_at:at(10),finished_at:at(500),outcome:'accepted',received_at:at(600),displayed_at:at(620),opened_at:at(800)},
        {started_at:at(12),finished_at:at(500),outcome:'rejected'},
    ]};
    const rows=Array.from({length:20},(_,i)=>({confirmed_at:at(-i),deliveries:[delivery]}));
    rows.push({confirmed_at:at(1000),deliveries:[{queued_at:at(2)}]}, {confirmed_at:at(1),deliveries:[{}]});
    const {stages}=joinTiming({rows});
    assert.deepEqual(stages.queue,{count:20,unknown:2,p50:10,p95:19,p99:20,max:20});
    assert.equal(stages.provider.p95,490);
    assert.equal(stages.receive.p95,100);
    assert.equal(stages.display.p95,638);
    assert.equal(stages.deviceOpen.p50,180);
    assert.equal(stages.read.p50,null);
    assert.equal(stages.read.unknown,22);
    assert.equal(stages.post.p95,500);
    assert.equal(stages.receiptToDisplay.p95,20);
    delivery.devices[0].received_at=at(620);
    assert.equal(joinTiming({rows}).stages.receiptToDisplay.p95,null,'one callback cannot establish a duration');
    assert.equal(joinTiming({rows:[]}).stages.display.max,null);
});

test('receipt gaps, repeats and late acknowledgements are separate evidence, never proof of duplicate displays',async()=>{
    const {joinTiming,registrationEvidence}=await import('../src/lib/notifications/joinReport.mjs');
    const at=ms=>new Date(1700000000000+ms).toISOString();
    const accepted={registration:'one',transport:'webpush',outcome:'accepted',receipt_expected:true,finished_at:at(15)};
    const displayed={...accepted,received_at:at(7000),displayed_at:at(7000),ack_count:2};
    const delivery={notification_id:'n',read_at:at(6000),devices:[displayed,
        {...displayed,registration:'two',ack_count:1,displayed_at:at(1000),received_at:at(1000)},
        {...accepted,registration:'three'},{...accepted,registration:'four',transport:'fcm'},
        {...accepted,registration:'five',receipt_expected:false},{...accepted,registration:'six',suppressed_reason:'read'}]};
    const report={rows:[{confirmed_at:at(0),deliveries:[delivery]}],observedAt:at(300016)};
    const {counts}=joinTiming(report);
    assert.equal(counts.multiDisplay,1);
    assert.equal(counts.afterRead,1);
    assert.equal(counts.repeatedAck,1);
    assert.equal(counts.missing,1);
    assert.equal(counts.noProof,2);
    assert.equal(counts.suppressed,1);
    assert.equal(counts.slow,1);
    assert.equal(counts.stale,0);
    assert.equal(registrationEvidence(displayed,delivery,report.observedAt,at(-53000)).stale,false);
    assert.equal(registrationEvidence(displayed,delivery,report.observedAt,at(-53001)).stale,true);
    assert.equal(registrationEvidence(accepted,delivery,at(300015)).missing,false);
    assert.equal(registrationEvidence(accepted,delivery,null).missing,false);
    assert.equal(registrationEvidence({...accepted,finished_at:null},delivery,at(500000)).missing,false);
    assert.equal(registrationEvidence({...accepted,received_at:at(2000)},delivery,at(500000)).missing,false);
    const csv=joinReportCsv(report);
    assert.ok(csv.includes('Acknowledgements') && csv.includes('Read') && csv.includes(at(6000)));
});
