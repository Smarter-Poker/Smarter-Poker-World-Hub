import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { onboardingSummary } from '../src/lib/admin/arenaOnboarding.mjs';

const read = path => readFileSync(new URL('../' + path,import.meta.url),'utf8');
const delivered = { kind:'arena_support_welcome', status:'sent', inbox:true, sent:'2026-11-02', variant:'A', opened:true, clicks:{spin:'2026-11-02'} };
const player = { name:'PrivatePlayer', registered:'2026-11-01', verified:true, messages:[delivered], played:true,
  paidAt:'2026-11-01', freeSpinAt:'2026-11-03',lastFreeSpinAt:'2026-11-03',chips:6,diamonds:500,lastSeen:'2026-11-10' };
const snapshot = players => ({now:'2026-11-15',since:'2026-10-16',preferences:true,players});
test('Arena milestone denominators separate new registrations, legacy recipients and mature exposures', () => {
  const r = onboardingSummary(snapshot([player,
    { registered:'2026-11-14', messages:[{...delivered, variant:'B', sent:'2026-11-14',opened:false,clicks:null}] },
    { registered:'2026-06-18', messages:[{...delivered,variant:'Original'}], disabled:true },
  ]));
  assert.deepEqual([r.registered,r.welcomed,r.opened,r.clicked,r.paid,r.spun,r.played,r.mature,r.returned],[2,2,1,1,1,1,1,1,1]);
  assert.deepEqual([r.diamonds,r.chips,r.optedOut,r.actions.spin],[500,6,0,2]);
  assert.equal(r.groups[0].paid,0);
  assert.equal(r.groups[0].spun,1);
  assert.equal(r.groups[1].mature,0);
  assert.equal(r.groups[2].optedOut,1);
  assert.doesNotMatch(JSON.stringify(r), /PrivatePlayer/);
});
test('Arena missing inbox, failed deliveries, overdue queue and unconfirmed rewards stay visible', () => {
  const r = onboardingSummary({...snapshot([{ ...player, paidAt:null, messages:[
    {...delivered,inbox:false}, {...delivered,kind:'kings_phone_offer',phoneLink:false},
    { status:'failed',decision:'2026-11-03' }, { status:'pending',due:'2026-11-03' },
    { status:'pending',due:'2026-11-20' }, { status:'failed',decision:'2025-11-03' },
  ]}]),preferences:false});
  assert.deepEqual(r.issues,{missing:1,failed:1,overdue:1,links:1,rewards:1});
  assert.equal(r.welcomed,0);
  assert.equal(r.optedOut,null);
  assert.equal(r.groups[0].optedOut,null);
});

const response = () => ({
  setHeader(){}, status(code){ this.code=code; return this; }, json(data){ this.data=data; }, end(){},
});
test('Arena click binds the signed-in recipient and rejects extra fields, missing access and unowned messages', async () => {
  const code=read('pages/api/onboarding/events.js');
  let session={}, args, accepted=false;
  const handler=vm.runInNewContext(code.slice(code.indexOf('const idPattern')).replace('export default ','')+'\nhandler',{
    applyRateLimit:()=>true,getServiceSupabase:()=>({rpc:async (name,body)=>{args=body;return {data:accepted};}}),
    getServerUserWithFallback:()=>session,
  });
  const click=async body=>{const res=response();await handler({method:'POST',body},res);return res.code;};
  const request={messageId:'ffffffff-ffff-4fff-8fff-ffffffffffff',action:'spin'};
  assert.equal(await click(request),401);
  session={user:{id:'signed-in'}};
  assert.equal(await click({...request,userId:'other'}),400);
  assert.equal(await click({...request,action:'pay'}),400);
  assert.equal(await click(request),404);
  accepted=true;
  assert.equal(await click(request),204);
  assert.equal(args.p_player,'signed-in');
  assert.equal(args.p_message,request.messageId);
});
test('Arena player history needs MFA and a successful audit. Summaries omit private records', async () => {
  const code=read('pages/api/admin/arena-onboarding.js');
  let audit=false;
  const handler=vm.runInNewContext(code.slice(code.indexOf('async function handler'),code.indexOf('export default'))+'\nhandler',{
    applyRateLimit:()=>true,getServiceSupabase:()=>({rpc:async()=>({data:snapshot([player])})}),
    auditOperatorAction:async()=>({ok:audit}),onboardingSummary,
  });
  const run=async(query,kind='mfa')=>{
    const res=response();
    await handler({method:'POST',body:{query,days:30},adminSecondFactor:{kind,userId:'admin'}},res);
    return res;
  };
  assert.equal((await run('PrivatePlayer','machine')).code,403);
  assert.equal((await run('PrivatePlayer')).code,503);
  assert.doesNotMatch(JSON.stringify((await run('')).data),/PrivatePlayer/);
  audit=true;
  assert.equal((await run('PrivatePlayer')).data.player.name,'PrivatePlayer');
  assert.match(read('src/components/admin/OperatorConsoleShell.jsx'),/\/admin\/arena-onboarding/);
});
