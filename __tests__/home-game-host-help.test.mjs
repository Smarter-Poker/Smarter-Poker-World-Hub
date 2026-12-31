import test, { describe } from 'node:test';
import {attendanceGuide,hostSuggestion,levelTransfer,receiveLevels,levelAction,planLevels,clockReading,clockSnapshot,restoreClock,publicFloor,tableAdvice} from '../src/lib/home-games/hostPreparation.mjs';
import {createOfflineQueue,applyLocally} from '../src/lib/home-games/offlineQueue.mjs';
import {world,load,mount} from './helpers/home-game-screen.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HELP_TOPICS, diagnose, DISCOVERY_INACTIVE_DAYS } from '../src/lib/home-games/hostHelp.mjs';

const g = 'group-1';
const game = { id: 'e1', title: 'Friday Game', max_players: 9, address_visible_to: 'rsvp' };

test('the seven questions are asked in the brief order', () => {
  assert.deepEqual(HELP_TOPICS.map((t) => t.id), ['alert', 'reserve', 'listing', 'seats', 'address', 'stream', 'handoff']);
  for (const t of HELP_TOPICS) assert.match(t.title, /^(Why|How) /);
});

test('alerts: unread report is unknown, nothing sent, muted host, held pushes, all accepted', () => {
  assert.equal(diagnose('alert', { groupId: g }).status, 'unknown');
  assert.equal(diagnose('alert', { groupId: g, report: [] }).fix.label, 'Message Everyone');
  assert.match(diagnose('alert', { groupId: g, report: [{ created: 3 }], hostMuted: ['rsvp'] }).finding, /Mute 1 Alert Type/);
  const held = diagnose('alert', { groupId: g, report: [{ created: 5, skipped: 2, unconfirmed: 1 }], hostMuted: [] });
  assert.equal(held.status, 'action'); assert.match(held.finding, /2 Held .* 1 Without A Phone Push/);
  assert.equal(diagnose('alert', { groupId: g, report: [{ created: 5 }], hostMuted: [] }).status, 'ok');
});

test('reservations: no game, tables unknown, no open table, full, open', () => {
  assert.equal(diagnose('reserve', { groupId: g }).fix.label, 'Schedule A Game');
  assert.equal(diagnose('reserve', { groupId: g, game }).status, 'unknown');
  assert.equal(diagnose('reserve', { groupId: g, game, openTables: 0 }).fix.label, 'Manage Seating');
  assert.equal(diagnose('reserve', { groupId: g, game, openTables: 1, counts: { yes: 9, max: 9 } }).fix.label, 'Open Second Table');
  const open = diagnose('reserve', { groupId: g, game, openTables: 2, counts: { yes: 4, max: 9 } });
  assert.equal(open.status, 'ok'); assert.match(open.finding, /2 Tables Are Open · 5 Seats Left/);
});

test('listing: co-host cannot read it, private, paused, inactive, listed', () => {
  assert.match(diagnose('listing', { groupId: g, owner: false }).finding, /Only The Owner/);
  assert.equal(diagnose('listing', { groupId: g, owner: true, listing: { private: true } }).status, 'action');
  assert.match(diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: false } }).finding, /Paused/);
  const stale = diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: true, fresh: false } });
  assert.match(stale.finding, new RegExp(DISCOVERY_INACTIVE_DAYS + ' Quiet Days'));
  assert.equal(DISCOVERY_INACTIVE_DAYS, 60, 'matches fn_home_group_stale_sweep: 60 days');
  assert.equal(stale.fix.label, 'List It Again');
  assert.equal(diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: true, fresh: true } }).status, 'ok');
});

test('seats, address, streaming and hand-off', () => {
  assert.equal(diagnose('seats', { groupId: g, game, openTables: 0 }).status, 'action');
  assert.equal(diagnose('seats', { groupId: g, game, openTables: 1 }).status, 'ok');
  for (const rule of ['all','approved','rsvp',null]) {
    const result = diagnose('address', { groupId:g, game:{...game,address_visible_to:rule} });
    assert.equal(result.status,'ok');
    assert.match(result.finding,/Contact You Directly/);
  }
  assert.equal(diagnose('stream', { groupId: g, staff: false }).status, 'action');
  assert.equal(diagnose('stream', { groupId: g, staff: true }).fix.href, '/room-live?group=group-1');
  assert.equal(diagnose('handoff', { groupId: g, owner: false }).status, 'action');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: 0 }).status, 'action');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: null }).status, 'unknown');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: 2 }).status, 'ok');
});

test('every fix is a link inside this group or the room camera, and no answer is blank', () => {
  for (const t of HELP_TOPICS) for (const facts of [{}, { groupId: g, owner: true, staff: true, game, openTables: 1, report: [], listing: { private: false, listed: true, fresh: true }, coHosts: 1 }]) {
    const d = diagnose(t.id, facts);
    assert.ok(['ok', 'action', 'unknown'].includes(d.status));
    assert.ok(d.finding.length > 10);
    if (d.fix) assert.match(d.fix.href, /^\/(hub\/commander\/home-games\/|room-live\?group=)/);
  }
});

test('GameDesk shows Help And Troubleshooting to staff with the manage page data', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /\{canManage&&!stale&&!away&&<HostHelp groupId=\{groupId\} userId=\{userId\} row=\{row\} gameId=\{gameId\} events=\{events\} members=\{members\} readEvidence=\{readEvidence\} reviewDraft=\{announce\}\/>\}/);
  const manage = readFileSync(new URL('../pages/hub/commander/home-games/[id]/manage.js', import.meta.url), 'utf8');
  assert.match(manage, /<GameDesk manage key=\{id\+currentUserId\} groupId=\{id\} userId=\{currentUserId\} events=\{events\} members=\{members\}/);
  const help = readFileSync(new URL('../src/components/home-games/HostHelp.jsx', import.meta.url), 'utf8');
  assert.match(help, /<summary>Help And Troubleshooting<\/summary>/);
  assert.match(help, /diagnose\(t\.id,facts\)/);
});

import { hostTopics } from '../src/lib/home-games/hostHelp.mjs';
test('host help uses current controls and distinguishes a closed event from a full table',()=>{
  assert.deepEqual(hostTopics('Why is my listing not visible?').map(t=>t.id),['listing']);
  assert.ok(hostTopics('How do I transfer ownership?').some(t=>t.id==='handoff'));
  assert.equal(hostTopics('unrecognized question').length,0);
  assert.equal(diagnose('handoff',{groupId:g, owner:true, coHosts:2}).fix.href,'/hub/commander/home-games/group-1/manage?tab=settings#transfer-group');
  assert.equal(diagnose('reserve',{groupId:g,game:{...game,rsvp_closed:true},openTables:1}).status,'action');
  assert.match(diagnose('listing',{groupId:g,listing:{listed:true,fresh:false}}).fix.href,/group-1\/manage$/);
});

describe('Host preparation and game night guidance', () => {
  const game={id:'g1',game_type:'Omaha',status:'scheduled',title:'Game',start_time:'19:00:00',scheduled_date:'2031-01-01'};
  const counts={yes:8,minimum:6,max:9,waiting:2,unanswered:5};
  const metrics={completed:10,average:8,formats:[{games:4,game_type:'Omaha',players:4.7}],
    times:[{start_time:'19:00:00',games:3,players:7},{start_time:'20:00:00',games:4,players:8},{start_time:'18:00:00',games:1,players:10}]};
  const row={staff:true,game:'g1',games:[game],metrics,counts};

  test('host guidance is specific to the selected game and keeps every confirmed guest seat',()=>{
    const guide=attendanceGuide(game,metrics,counts);
    assert.equal(guide.low,true);
    assert.equal(guide.baseline,5);
    assert.equal(guide.setup,8);
    assert.equal(guide.sameFormat,true);
    assert.equal(attendanceGuide(game,{completed:2,average:11},counts),null);
    assert.equal(attendanceGuide({...game,status:'completed'},metrics,counts),null);
    const high=attendanceGuide(game,{completed:20,average:12},counts);
    assert.equal(high.baseline,9);
    assert.equal(high.extra,true);
    assert.match(hostSuggestion('Who has not replied?',row,game),/5 Approved Members/);
    assert.match(hostSuggestion('Which start time is best?',row,game),/20:00/);
    assert.match(hostSuggestion('How many should I expect?',row,game),/4.7 Check-Ins Across 4/);
    assert.match(hostSuggestion('What about Friday?',row,game),/No Breakdown/);
    assert.equal(hostSuggestion('attendance',{...row,staff:false},game),'');
    assert.equal(hostSuggestion('attendance',row,{...game,id:'wrong'}),'');
  });

  test('clock budget includes both breaks and resumes from elapsed wall time without a network',()=>{
    const plan=planLevels(180,8,10);
    assert.equal(plan.total,180*60000);
    assert.equal(plan.chips.reduce((n,c)=>n+c.value*c.needed,0),40000);
    const since=1700000000000, clock={since,elapsed:0};
    const read=minute=>clockReading(plan,clock,since+minute*60000);
    assert.equal(read(0).breakIn,64);
    assert.equal(read(64).current.label,'Break');
    assert.equal(read(64).seconds,600);
    assert.equal(read(74).current.label,'Level 5');
    assert.equal(read(138).current.label,'Break');
    assert.equal(read(179).seconds,60);
    assert.equal(read(180).current,undefined);
    assert.equal(clockReading(plan,{since:null,elapsed:read(10).elapsed},since+5e6).seconds,360);
    const raw=JSON.stringify(clockSnapshot(plan,{...clock,player:'do not save'},since));
    assert.doesNotMatch(raw,/player|name|seat|address/);
    const restored=restoreClock(raw,since+74*60000);
    assert.equal(clockReading(restored.plan,restored.clock,since+74*60000).current.label,'Level 5');
    for (const input of ['bad','{}','null',raw.replace('"entries":8','"entries":1000')])
      assert.equal(restoreClock(input,since),null);
    assert.equal(restoreClock(raw,since+86400001),null);
    assert.equal(planLevels(60,10,15),null);
    assert.equal(planLevels(120,0,10),null);
    assert.equal(planLevels(121.5,8,5),null);
    assert.equal(planLevels(120,9,0).segments.length,10);
  });

  const privateGame={...game,date:'Private Date',title:'Private Address',host:true,waiting:3,coming:6,
    tables:[{id:'t',number:1,status:'running',capacity:8,offers:[2,'Private Offer'],stakes:'Private Phone',
      layout:{dealer:1,shape:'round',rotation:90,accessible:[1],location:'Private Room'},
      seats:[{seat:1,status:'seated',name:'Private Name',avatar:'Private Photo',manage:'Private ID',away:'2026-12-27T22:00:00Z'}]}]};

  test('TV has an allowlist of seat positions and occupancy, with no names or host text',()=>{
    const floor=publicFloor(privateGame);
    assert.doesNotMatch(JSON.stringify(floor),/Private|avatar|accessible|manage|title|ticket|away/);
    assert.deepEqual(floor.tables[0].seats,[{seat:1,status:'seated',name:'Seat 1'}]);
    assert.deepEqual(floor.tables[0].offers,[2]);
    assert.equal(floor.tables[0].layout.rotation,90);
    assert.deepEqual(publicFloor({waiting:'Private',tables:[{number:'Private',capacity:8}]}),{tables:[],waiting:0});
  });

  function memory() {
    const map=new Map();
    return {getItem:key=>map.get(key)??null, setItem:(key,value)=>map.set(key,value), removeItem:key=>map.delete(key)};
  }

  test('a failed save never promises a queued change or loops after successful delivery',async()=>{
    const storage=memory(), params={storage,userId:'u',groupId:'g',makeKey:()=> 'entry'};
    const q=createOfflineQueue(params);
    const save=storage.setItem;
    storage.setItem=()=>{};
    assert.throws(()=>q.enqueue('game','checkin'),/Cannot Save Offline/);
    assert.equal(q.size(),0);
    storage.setItem=save;
    q.enqueue('game','checkin');
    let calls=0;
    const send=async()=>{calls++;if(calls>1)throw new TypeError('duplicate');};
    storage.setItem=()=>{throw new Error('Quota');};
    assert.equal((await q.replay(send)).storageProblem,true);
    const next=createOfflineQueue(params);
    assert.equal((await next.replay(send)).storageProblem,true);
    storage.setItem=save;
    assert.equal((await next.replay(send)).left,0);
    assert.equal(calls,1);
    storage.getItem=()=>{throw new Error('Blocked');};
    assert.throws(()=>q.enqueue('game','move'),/Cannot Save Offline/);
  });

  test('a stale destination cannot make a cached player disappear',()=>{
    const board={events:[privateGame]};
    for(const [table,seat] of [['t',2],['t',9],['gone',3]]){
      const moved=applyLocally(board,{game:'g1',action:'move',input:{reservation:'Private ID',table,seat}});
      assert.deepEqual(moved,board);
    }
  });

  test('only a Commander host gets the clock, and TV omits actual profile and event details',async()=>{
    for (const [host,gameNight] of [[true,true],[true,false],[false,true]]) {
      const env=world({server:()=>({status:200,body:{canReserve:true,events:[{...privateGame,host}]}})});
      env.window.localStorage=memory();
      env.globals.sessionStorage=memory();
      env.globals.FormData=class {get(name){return {minutes:'180',entries:'8',rest:'10'}[name];}};
      const Lineup=load('src/components/home-games/HomeGameLineup.jsx',env).default;
      const view=await mount(Lineup,{groupId:'group',userId:'ana',eventId:'g1',embedded:true,gameNight},env);
      try {
        const dialog=view.root.findAll(n=>n.type==='dialog')[0];
        assert.equal(!!dialog,host);
        assert.equal(!!view.button('Preview Schedule'),host&&gameNight);
        if (dialog) {
          const words=dialog.findAll(n=>typeof n.type==='string').flatMap(n=>n.children.filter(x=>typeof x==='string')).join(' ');
          assert.doesNotMatch(words,/Private/);
          assert.match(words,/Seat 1/);
        }
        if (host&&gameNight) {
          const requests=env.requests.length;
          await view.do(()=>view.button('Preview Schedule').parent.props.onSubmit({preventDefault(){},currentTarget:{}}));
          await view.do(()=>view.button('Start Clock').props.onClick());
          assert.ok(view.button('Pause Clock'));
          await view.do(()=>view.button('Pause Clock').props.onClick());
          assert.ok(view.button('Start Clock'));
          assert.equal(env.requests.length,requests);
        }
      } finally {await view.close();}
    }
  });

  test('the host can never confirm a cancellation against a newly selected game',async()=>{
    const games=[game,{...game,id:'g2'}];
    const env=world({server:({rpc,args})=>({status:200,body:rpc==='hg_game_desk'?
      {ok:true,...row,game:args.p_game,zone:'America/Chicago',start:'2031-01-02T01:00:00Z',decision:'2031-01-01T22:00:00Z',
        games,people:[],items:[],help:[]}:{} })});
    const Desk=load('src/components/home-games/GameDesk.jsx',env,{
      HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{}},
    }).default;
    const view=await mount(Desk,{groupId:'group',userId:'ana',manage:true,initialGame:'g1'},env);
    try {
      await view.do(()=>view.button('Cancel Game').props.onClick());
      assert.match(view.text(),/Cancel This Game And Notify Players/);
      const selector=view.root.find(n=>n.type==='select'&&n.props.value==='g1');
      await view.do(()=>selector.props.onChange({target:{value:'g2'}}));
      assert.doesNotMatch(view.text(),/Cancel This Game And Notify Players/);
      assert.ok(!env.requests.some(r=>r.rpc==='cancel_home_game'));
      await view.do(()=>view.button('Large Text And Contrast').props.onClick());
      assert.equal(view.button('Large Text And Contrast').props['aria-pressed'],true);
    } finally {await view.close();}
  });

  test('host practice and local questions never publish or grant verification',async()=>{
    const env=world();
    const Help=load('src/components/home-games/HostHelp.jsx',env).default;
    const data=new Map();
    env.window.localStorage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
    const view=await mount(Help,{row,gameId:'g1',groupId:'group',userId:'host'},env);
    try {
      await view.do(()=>view.button('Who Has Not Replied?').props.onClick());
      assert.match(view.text(),/5 Approved Members/);
      await view.do(()=>view.button('A Public Street Address').props.onClick());
      assert.match(view.text(),/Try Again/);
      for (const label of ['House Rules And A Real Schedule','Use The Waiting List','Review The Audience','Pause Play',
        'No Host Fees','The Host Before Play','Directly From The Host','A Summary Without Personal Details',
        'Level Times, Blind Increases','Explain The Action','Support Their Decision','Discuss Accommodations','Check Pending Changes'])
        await view.do(()=>view.button(label).props.onClick());
      assert.match(view.text(),/Practice Complete/);
      assert.match(view.text(),/Progress Saved On This Device/);
      assert.match(view.text(),/Download Completion Record/);
      const restored=await mount(Help,{row,gameId:'g1',groupId:'group',userId:'host'},env);
      assert.match(restored.text(),/Practice Complete/);
      await restored.close();
      const other=await mount(Help,{row,gameId:'g1',groupId:'group',userId:'other'},env);
      assert.doesNotMatch(other.text(),/Practice Complete/);
      await other.close();
      assert.match(view.text(),/Does Not Verify Identity/);
      assert.equal(env.requests.length,0);
    } finally {await view.close();}
  });

  test('table advice never crosses stakes, active offers, standbys or unconfirmed seats',()=>{
    const table=(number,n)=>({number,capacity:8,gameType:'Omaha',stakes:'1/2',status:'running',
      seats:Array.from({length:n},()=>({status:'seated'}))});
    const game={tables:[table(1,6),table(2,3)]};
    assert.deepEqual(tableAdvice(game),{from:1,to:2,gap:3});
    assert.equal(tableAdvice({...game,waiting:1}),null);
    for (const change of [{stakes:'2/5'},{gameType:'Holdem'},{offers:[7]},{capacity:3},{status:'open_for_rsvp'}])
      assert.equal(tableAdvice({tables:[game.tables[0],{...game.tables[1],...change}]}),null);
    game.tables[0].seats[0].pending=true;
    assert.equal(tableAdvice(game),null);
  });

  test('the setup checklist remains private and resets when changing games',async()=>{
    const env=world();
    const games=[game,{...game,id:'g2'}];
    const Planner=load('src/components/home-games/HomePlanner.jsx',env,{
      HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{}},
      plannerRpc:{planner:async()=>({staff:true,games,messages:[],active:true,visits:0})},
    }).default;
    const view=await mount(Planner,{groupId:'group',initialGame:'g1'},env);
    try {
      const first=view.root.findAll(n=>n.type==='input'&&n.props.type==='checkbox')[0];
      await view.do(()=>first.props.onChange({target:{checked:true}}));
      assert.match(view.text(),/Setup And Cleanup · 1 Of 6/);
      const select=view.root.find(n=>n.type==='select'&&n.props.value==='g1');
      await view.do(()=>select.props.onChange({target:{value:'g2'}}));
      assert.match(view.text(),/Setup And Cleanup · 0 Of 6/);
      assert.equal(env.requests.length,0);
    } finally {await view.close();}
  });
});

test('TV transfer contains timing only and cannot import an expired clock',()=>{
  const phone={plan:planLevels(180,8,10),name:'Private',clock:{elapsed:6000,since:1000}};
  const code=levelTransfer(phone,5000);
  assert.equal(code,'180-10-10');
  const tv=receiveLevels(code,false,9000);
  assert.equal(levelTransfer(tv,12000),code);
  const started=levelAction(tv,'Start',12000);
  assert.equal(levelTransfer(levelAction(started,'Pause',14000),24000),'180-10-12');
  assert.equal(levelTransfer(levelAction(started,'Reset',14000),24000),'180-10-0');
  assert.equal(levelTransfer(receiveLevels(code,true,9000),11000),'180-10-12');
  for(const bad of ['180-10-10800','180-11-10','180-10-10-name',{},null]) assert.equal(receiveLevels(bad,false),null);
});

test('private invitations require a valid ticket and a fresh owner read and disappear offline',async()=>{
  const env=world();
  const row={staff:true,owner:true,games:[game],messages:[],links:[],active:false,visits:0};
  let ticket='invalid';
  const Planner=load('src/components/home-games/HomePlanner.jsx',env,{
    HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{}},
    plannerRpc:{planner:async(_group,_game,action)=>action==='invite'?{ticket}:row},
    FriendInvitation:{__esModule:true,default:function RecipientPicker(){return null;}},
  }).default;
  const view=await mount(Planner,{groupId:'group',initialGame:'e1'},env);
  const links=()=>view.root.findAll(n=>n.type?.name==='RecipientPicker');
  const submit=()=>view.do(()=>view.root.find(n=>n.type==='select'&&n.props.name==='hours').parent.parent.props.onSubmit({
    preventDefault(){},currentTarget:{elements:{hours:{value:'1'}}}
  }));
  try {
    await submit();
    assert.equal(links().length,0);
    ticket='11111111-1111-4111-8111-111111111111';
    await submit();
    assert.ok(links()[0].props.invite.endsWith('#pass='+ticket));
    await env.connect(false);
    assert.equal(links().length,0);
    await env.connect(true);
    row.owner=false;
    await submit();
    assert.equal(links().length,0);
  } finally {await view.close();}
});

import {hostReadiness,roomEvidence,requestMatches,forecastEvidence,compareAttendance,alertEngagement,evidenceAnswer,suggestedDraft} from '../src/lib/home-games/hostForecast.mjs';
describe('selected-room history and demand',()=>{
  const upcoming={id:'g1',status:'scheduled',scheduled_date:'2027-01-03',game_type:'Omaha',stakes:'$1/$2'};
  const counts={minimum:6,max:9,yes:8,waiting:0};
  const history=[7,0,8,6,5,9].map((checked_in,i)=>({
    scheduled_date:['2026-12-27','2026-12-20','2026-12-13','2026-12-06','2026-11-29','2026-11-22'][i],
    stakes:'$1/$2',game_type:'Omaha',checked_in,title:'Secret',
  }));
  const posts=[
    {id:'a',author:'Secret',content:'Game Request · Omaha Cash · Saturday · Evening · Social',likes_count:4},
    {id:'b',author:'Secret',content:'Game Request · Omaha Cash · Saturday · Evening · Social',likes_count:2},
    {id:'c',content:'Game Request · Secret · Saturday · Evening · Social',likes_count:99},
  ];
  const board={staff:true,history,posts};
  const room=roomEvidence(board);
  test('the median includes zero visits, compares the same weekday, format and stakes and backtests without future data',()=>{
    const f=forecastEvidence(room.history,upcoming,counts);
    assert.equal(f.latest,7);
    assert.equal(f.basis,'Format, Day And Stakes');
    assert.equal(f.minimumHits,4);
    assert.equal(f.capacityHits,1);
    assert.equal(f.trials,3);
    assert.equal(f.error,3);
    const sameDay=roomEvidence({...board,history:history.map(r=>({...r,scheduled_date:'2026-12-27'}))});
    assert.equal(forecastEvidence(sameDay.history,upcoming,counts).trials,0);
    assert.equal(forecastEvidence(room.history,{...upcoming,scheduled_date:'2026-11-29'},counts),null);
    assert.deepEqual(forecastEvidence([...room.history].reverse(),upcoming,counts),f);
    assert.equal(forecastEvidence(room.history.slice(0,5),upcoming,counts).error,null);
    assert.equal(forecastEvidence(room.history.slice(0,2),upcoming,counts),null);
    assert.equal(forecastEvidence(room.history,upcoming,{minimum:10,max:9}),null);
    assert.equal(forecastEvidence(room.history,{...upcoming,status:'completed'},counts),null);
    assert.equal(forecastEvidence(room.history,{...upcoming,stakes:'$2/$5'},counts).basis,'Format And Day');
    assert.equal(forecastEvidence(room.history,{...upcoming,game_type:'Other'},counts).basis,'All Formats');
    assert.deepEqual(compareAttendance(room.history,'day'),[{name:'Sunday',average:5.8,games:6}]);
    assert.match(evidenceAnswer('Compare Stakes',room,upcoming,counts),/5.8 Average Check-Ins/);
    assert.match(evidenceAnswer('Forecast',room,upcoming,counts),/4 Of 6/);
  });
  test('invalid histories, unstructured posts and individual identifying text never enter results',()=>{
    assert.equal(roomEvidence({...board,staff:false}),null);
    assert.equal(roomEvidence({staff:true}).history,null);
    assert.deepEqual(roomEvidence({staff:true,history:[null,{...history[0],checked_in:-1},
      {...history[0],scheduled_date:'2027-02-30'},{...history[0],status:'cancelled'}]}).history,[]);
    assert.equal(roomEvidence({...board,history:Array(60).fill(history[0])}).history.length,20);
    assert.equal(room.requests.length,1);
    assert.doesNotMatch(JSON.stringify(room),/Secret/);
    assert.match(evidenceAnswer('Demand',room,upcoming,counts),/2 Requests · 6 Likes/);
    assert.equal(alertEngagement([{kind:'new',created:2,opened:3}]),null);
    const alerts=[{kind:'new',created:3,opened:2},{kind:'new',created:2,opened:0},{kind:'Secret',created:1,opened:0}];
    assert.deepEqual(alertEngagement(alerts),[{label:'New Games',created:5,opened:2},{label:'Other Alerts',created:1,opened:0}]);
    assert.doesNotMatch(evidenceAnswer('Alerts',room,upcoming,counts,alerts),/Secret/);
  });
  test('smoothed minimum estimates require five earlier-date trials and include zero check-ins',()=>{
    const good=Array.from({length:8},(_,i)=>({...history[0],checked_in:6,
      scheduled_date:new Date(Date.UTC(2026,11,27-7*i)).toISOString().slice(0,10)}));
    const model=rows=>forecastEvidence(roomEvidence({...board,history:rows}).history,upcoming,counts).minimumModel;
    assert.equal(model(good.slice(1)),null);
    assert.equal(model(good.map(g=>({...g,scheduled_date:'2026-12-27'}))),null);
    assert.deepEqual(model(good),{percent:90,trials:5,brier:0.023});
    assert.deepEqual(model(good.map(g=>({...g,checked_in:0}))),{percent:10,trials:5,brier:0.023});
    assert.deepEqual(model([{...good[0],scheduled_date:upcoming.scheduled_date,checked_in:0},...good]),model(good));
    assert.match(evidenceAnswer('Chance',roomEvidence({...board,history:good}),upcoming,counts),/90%/);
  });
  test('requests compare published formats and local times without counting duplicates or interpreting unknown titles',()=>{
    const game={...upcoming,game_type:'plo5',scheduled_date:'2027-01-02',start_time:'17:00:00'};
    const room=roomEvidence({...board,posts:[...posts,posts[0],
      {id:'d',content:'Game Request · Omaha Cash · Any Day · Any Time · Any Style'},
      {id:'e',content:'Game Request · Hold’em Cash · Any Day · Late Night · Social'}]});
    const other={...game,id:'g2',game_type:'nlhe',start_time:'00:30'};
    const inspect=(patch={})=>requestMatches(room.requests,{...game,...patch},[game,other]);
    const result=inspect();
    assert.equal(result.total,4);
    assert.equal(result.unmatched,0);
    assert.equal(result.selected,3);
    assert.equal(result.rows[0].likes,6);
    assert.equal(inspect({start_time:'21:59:59'}).selected,3);
    for(const start_time of ['16:59','22:00','25:00',null]) assert.equal(inspect({start_time}).selected,1);
    assert.equal(inspect({scheduled_date:'2027-01-03'}).selected,1);
    assert.equal(inspect({game_type:'pot-limit omaha'}).selected,result.selected);
    assert.equal(inspect({game_type:'plo',format:'tournament'}).selected,0);
    assert.equal(inspect({game_type:'Custom',title:'Omaha Cash'}).selected,null);
    assert.equal(inspect({status:'completed'}).selected,null);
    assert.equal(requestMatches(room.requests,null,[{...game,status:'cancelled'},other]).unmatched,3);
    assert.equal(requestMatches(null,game,[]),null);
    assert.equal(requestMatches([{label:'Secret',posts:2,likes:1}],game,[]).total,0);
    assert.match(evidenceAnswer('Demand',room,game,counts),/3 Of 4 Requests Match/);
    assert.doesNotMatch(JSON.stringify(result),/Secret|author|g2/);
  });
  test('drafts use fixed messages and respect group, game, waiting list and capacity',()=>{
    const row={staff:true,game:'g1',counts:{...counts,unanswered:3}};
    const prompt=(q,r=row)=>suggestedDraft(q,r,upcoming);
    assert.equal(prompt('reconfirm').audience,'confirmed');
    assert.equal(prompt('Who has not replied?').audience,'unanswered');
    assert.equal(prompt('fill game').audience,'smart');
    assert.doesNotMatch(prompt('invite players Secret').message,/Secret/);
    assert.equal(prompt('invite players to my address'),null);
    assert.equal(prompt('fill',{...row,game:'g2'}),null);
    assert.equal(prompt('fill',{...row,staff:false}),null);
    assert.equal(prompt('fill',{...row,counts:{...counts,waiting:1}}),null);
    assert.equal(prompt('fill',{...row,counts:{...counts,yes:9}}),null);
    assert.equal(suggestedDraft('fill',row,{...upcoming,status:'completed'}),null);
  });
  test('Game Desk reads group evidence only on demand and drops it after a refusal',async()=>{
    const row={ok:true,staff:true,owner:true,game:'g1',games:[upcoming],items:[],people:[],help:[],
      metrics:{completed:6,average:5.8,formats:[],times:[]},recent:{members:4},counts,
      zone:'America/Chicago',start:'2027-01-03T22:00:00Z',decision:'2027-01-03T20:00:00Z'};
    let allowed=true;
    const env=world({server:({rpc,args})=>{
      if(rpc==='hg_game_desk')return {status:200,body:row};
      if(rpc==='hg_night')return {status:200,body:allowed?board:null};
      if(rpc==='hg_alert_control'&&args.p_mode==='report')return {status:200,body:[{kind:'new',created:3,opened:1}]};
      return {status:200,body:{}};
    }});
    const Desk=load('src/components/home-games/GameDesk.jsx',env,{
      HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{}},
      HostHelp:{__esModule:true,default:load('src/components/home-games/HostHelp.jsx',env).default},
    }).default;
    const view=await mount(Desk,{manage:true,userId:'host',groupId:'room1',initialGame:'g1'},env);
    const toggle=title=>view.do(()=>{
      const target={open:true};
      view.root.find(n=>n.type==='summary'&&n.children[0]===title).parent.props.onToggle({target,currentTarget:target});
    });
    try{
      assert.equal(env.requests.some(r=>r.rpc==='hg_night'),false);
      await toggle('Game Health And Insights');
      assert.match(view.text(),/Check-In Forecast · 7/);
      assert.match(view.text(),/2 Requests Have No Clear Match/);
      assert.equal(view.root.find(n=>n.type==='a'&&n.children[0]==='Review A New Date In Commander').props.href,'?tab=events&action=schedule');
      await toggle('Help And Troubleshooting');
      await view.do(()=>view.button('Compare Weekdays').props.onClick());
      assert.match(view.text(),/Sunday · 5.8 Average Check-Ins/);
      await view.do(()=>view.button('Which Alerts Were Read?').props.onClick());
      assert.match(view.text(),/New Games · 1 Of 3 Marked Read/);
      await view.do(()=>view.button('What Are Players Requesting?').props.onClick());
      assert.match(view.text(),/2 Requests · 6 Likes/);
      assert.ok(env.requests.filter(r=>r.rpc==='hg_night').every(r=>r.args.p_group==='room1'));
      const reads=env.requests.length;
      await view.do(()=>view.button('Draft A Reconfirmation').props.onClick());
      await view.do(()=>view.button('Review Reconfirmation Draft').props.onClick());
      const composer=view.find('HomeAnnouncement')[0];
      assert.equal(composer.props.initialAudience,'confirmed');
      assert.equal(composer.props.initialGameId,'g1');
      assert.equal(env.requests.length,reads);
      await view.do(()=>composer.props.onClose());
      allowed=false;
      await view.do(()=>view.button('Refresh Insights').props.onClick());
      await view.do(()=>view.button('Check Again').props.onClick());
      assert.doesNotMatch(view.text(),/Check-In Forecast|2 Requests · 6 Likes|Compare Requests With The Schedule|Secret/);
      await env.connect(false);
      assert.doesNotMatch(view.text(),/Game Health And Insights|Help And Troubleshooting/);
    }finally{await view.close();}
  });
});


describe('game readiness and late seat recovery',()=>{
  const game={id:'g1',scheduled_date:'2031-01-01',start_time:'23:00',status:'scheduled',title:'123 Private Street'};
  const counts={minimum:6,max:9,yes:8,waiting:0};
  const now=Date.parse('2031-01-02T01:00Z');
  const row={staff:true,owner:true,game:'g1',start:'2031-01-02T05:00Z',games:[game],zone:'America/Chicago',counts};
  const inspect=(patch={},events=[],members)=>hostReadiness({...row,...patch},game,events,members,'host',now);
  test('only eligible staff see openings and the queue always takes precedence',()=>{
    assert.equal(inspect().lastMinute,true);
    assert.equal(inspect().open,1);
    assert.equal(inspect({staff:false}),null);
    assert.equal(inspect({game:'g2'}),null);
    assert.equal(inspect({start:'2031-01-02T05:01Z'}).lastMinute,false);
    assert.equal(inspect({start:'2031-01-02T01:00Z'}).fill,false);
    for(const detail of [{rsvps_closed:true},{rsvp_closes_at:'bad'},{rsvp_closes_at:'2031-01-02T00:01Z'},{status:'cancelled'},{start_time:'23:30'}])
      assert.equal(inspect({},[{id:game.id,...detail}]).fill,false);
    const waiting=inspect({counts:{...counts,waiting:1}});
    assert.equal(waiting.reviewWait,true);
    assert.equal(waiting.fill,false);
    assert.equal(inspect({counts:{...counts,yes:11}}).over,true);
    for(const c of [{...counts,yes:9},{...counts,waiting:null},{...counts,minimum:10},{...counts,max:0},null])
      assert.equal(inspect({counts:c}).lastMinute,false);
  });
  test('overnight collisions use explicit ends and backup counts omit the caller, bans and duplicates',()=>{
    const other={...game,id:'g2',scheduled_date:'2031-01-02',start_time:'00:30'};
    const team={role:'admin',user_id:'backup',status:'approved'};
    const active={games:[game,other]};
    const plan=inspect(active,[{...game,end_time:'01:00'}],[team,team,{...team,user_id:'host'},
      {...team,user_id:'banned',banned_at:'yesterday'},{...team,user_id:'pending',status:'pending'}]);
    assert.equal(plan.backup,1);
    assert.equal(plan.collision,true);
    assert.equal(inspect(active,[{...game,end_time:'00:30'}]).collision,false);
    assert.equal(inspect(active).collision,false);
    assert.equal(inspect({games:[game,{...game,id:'g2'}]}).collision,true);
  });
  test('the last-minute card uses desk capacity with no duplicated event cap and never copies free text',async()=>{
    const env=world();
    const drafts=[];
    const Pack=load('src/components/home-games/GameNightPowerPack.jsx',env,{
      useHomeFeatureSwitches:{__esModule:true,default:()=>({fill_my_game:true})},
    }).default;
    const props={groupId:'room',gameId:'g1',game,userId:'host',canManage:true,onDraftAnnouncement:(...args)=>drafts.push(args)};
    for(const waiting of [1,0]){
      const view=await mount(Pack,{...props,row:{...row,start:new Date(Date.now()+3600000).toISOString(),counts:{...counts,waiting}}},env);
      try{
        const button=view.button('Draft Last-Minute Fill Blast');
        assert.equal(!!button,!waiting);
        if(button)await view.do(()=>button.props.onClick());
      }finally{await view.close();}
    }
    assert.equal(drafts.length,1);
    assert.equal(drafts[0][0],'smart');
    assert.doesNotMatch(drafts[0][1],/123|Private|Street/);
    assert.equal(env.requests.length,0);
  });
  test('a game confirmation expires after a changed attendance count',async()=>{
    let yes=8;
    const env=world({server:({rpc})=>({status:200,body:rpc==='hg_game_desk'?
      {...row,ok:true,counts:{...counts,yes},decision:'2031-01-02T02:00Z',people:[],items:[],help:[]}:{} })});
    const Desk=load('src/components/home-games/GameDesk.jsx',env,{
      HomeGameLineup:{__esModule:true,default:()=>null,listenToLineup:()=>()=>{}}
    }).default;
    const view=await mount(Desk,{groupId:'group',userId:'host',manage:true,initialGame:'g1'},env);
    try{
      await view.do(()=>view.button('Confirm Game And Notify').props.onClick());
      yes=2;
      await view.do(()=>view.button('Refresh Details').props.onClick());
      const confirm=view.root.find(n=>n.type==='button'&&n.children[0]==='Confirm');
      await view.do(()=>confirm.props.onClick());
      assert.match(view.text(),/Game Details Changed/);
      assert.ok(!env.requests.some(r=>r.args?.p_action==='commit'));
    }finally{await view.close();}
  });
});

test("tonight's sheet separates confirmed seats, guests, waiting players and the approved host pool",async()=>{
  const game={id:'night',title:'Friday',scheduled_date:'2031-01-02',status:'scheduled'};
  const counts={yes:2,waiting:1,max:2,checked:0};
  const data={ok:true,can_manage:true,waitlist:[{user_id:'b',name:'Blair'}],confirmed:[{is_confirmed:true,id:'r',user_id:'a',name:'Avery',bringing_guests:1,guest_names:['Sam']}],
    offers:[{id:'q',user_id:'b',name:'Blair',status:'waiting'}]};
  let fail=false;
  const env=world({server:({rpc})=>rpc==='hg_waitlist_offer'
    ? fail?{status:403,body:{message:'Denied'}}:{status:200,body:data}
    :{status:200,body:{ok:true,items:[]}}});
  let copied='';
  const Tools=load('src/components/home-games/GameNightPhase3Tools.jsx',env,{
    clipboard:{safeCopyToClipboard:async value=>{copied=value;return false;}},
  }).default;
  const props={gameId:game.id,groupId:'room',game,canManage:true,board:'/hub/home-games/friday',
    row:{game:game.id,staff:true,counts,zone:'America/Chicago'},
    members:[{user_id:'c',status:'approved',display_name:'CoHost'},{user_id:'d',status:'pending',display_name:'Pending'}]};
  const view=await mount(Tools,props,env);
  const click=label=>view.do(()=>view.button(label).props.onClick());
  try{
    await click('Draw Random Seats');
    await click('Copy Tonight');
    assert.match(copied,/CONFIRMED SEATS:[\s\S]*Avery/);
    assert.match(copied,/Seat \d+: Sam/);
    assert.match(copied,/WAITLIST:\s+#1: Blair/);
    assert.doesNotMatch(copied,/CoHost|Pending/);
    assert.equal(view.root.findByType('textarea').props.value,copied);
    assert.match(view.text(),/CoHost/);
    assert.doesNotMatch(view.text(),/Pending|Fill Rescue Draft/);
    await click('Copy SMS');
    assert.match(copied,/\/hub\/home-games\/friday\?seatEvent=night/);
    await click('Try Dry-Run');
    await click('Draw Random Seats');
    await click('Copy Tonight');
    assert.match(copied,/Demo/);
    assert.doesNotMatch(copied,/Avery|Blair|Sam/);
    fail=true;
    await click('Exit Dry-Run');
    assert.equal(view.button('Copy Tonight').props.disabled,true);
    assert.doesNotMatch(view.text(),/Demo|Avery|Blair/);
    fail=false;
    await click('Refresh Roster');
    assert.equal(view.button('Copy Tonight').props.disabled,false);
    await click('Copy Tonight');
    assert.doesNotMatch(copied,/Demo/);
    fail=true;
    await click('Refresh Seat Offers');
    assert.match(view.text(),/unavailable/i);
    assert.equal(view.button('Copy Tonight').props.disabled,true);
  }finally{await view.close();}
});
