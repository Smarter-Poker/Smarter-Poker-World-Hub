import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import * as keepLastRead from '../src/lib/home-games/keepLastRead.mjs';
import * as schedule from '../src/lib/home-games/playerSchedule.mjs';

const require=createRequire(import.meta.url);
const React=require('react');
const {act,create}=require('react-test-renderer');
const ts=require('typescript');

function component(name,modules,context={}) {
  const source=readFileSync(new URL('../src/components/home-games/'+name, import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{
    jsx:ts.JsxEmit.React, module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,
  }});
  const exports={};
  vm.runInNewContext(outputText,{exports,React,require:path=>path==='react'?React:modules[path],...context});
  return exports;
}

test('both room routes keep the specific event when a player opens the second game',()=>{
  const PlayerSchedule=component('PlayerSchedule.jsx',{'../../lib/home-games/playerSchedule.mjs':schedule}).default;
  const events=['first','second'].map(id=>({id,group_id:'room',title:id}));
  for(const [club_code,base] of [['Friday','/home-game/Friday'],[null,'/hub/commander/home-games/room']]){
    const tree=create(React.createElement(PlayerSchedule,{dashboard:true,events,groups:[{id:'room',club_code}]}));
    const links=tree.root.findAllByType('a').map(a=>a.props.href);
    assert.deepEqual(links,events.map(e=>base+'?lineupEvent='+e.id+'#lineup'));
    tree.unmount();
  }
});

test('the player dashboard follows remote seat changes, expiration and recovery without resurrecting a previous account',async()=>{
  const channels=new Map(),timers=new Map(),window=new EventTarget(),document=new EventTarget();
  const now=Date.now();
  let reads=0,resolve,slow=false,latest,tree;
  const event={group_id:'room',id:'night',spot:{seat:5}};
  let data={rooms:[{id:'room'}],events:[event],invitations:[]};
  const supabase={
    rpc(name){
      assert.equal(name,'hg_my_nights');
      reads++;
      return slow?new Promise(done=>{resolve=done;}):Promise.resolve({data});
    },
    channel(topic){
      assert.ok(!channels.has(topic));
      const channel={
        on(type,{event},fn){assert.equal(type,'broadcast');assert.equal(event,'changed');this.change=fn;return this;},
        subscribe(fn){this.status=fn;return this;},
      };
      channels.set(topic,channel);
      return channel;
    },
    removeChannel(channel){
      for(const [topic,value] of channels) if(value===channel) channels.delete(topic);
    },
  };
  const modules={'../../lib/supabase':{supabase},'../../lib/home-games/keepLastRead.mjs':keepLastRead};
  modules['./listenToLineup']=component('listenToLineup.js',modules);
  const usePokerNights=component('usePokerNights.js',modules,{
    window,document,navigator:{onLine:true},Date:{now:()=>now,parse:Date.parse},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);},
  }).default;
  function Viewer({id}){ latest=usePokerNights(id); return null; }
  const view=id=>React.createElement(Viewer,{id});
  const fire=async ms=>{
    const matches=[...timers].filter(([,delay])=>delay===ms);
    assert.equal(matches.length,1);
    const [[fn]]=matches;
    timers.delete(fn);
    await act(async()=>{fn();});
  };
  await act(async()=>{tree=create(view('player'));});
  assert.equal(latest.events[0].spot.seat,5);
  const room=channels.get('hg-board-room');
  const detach=modules['./listenToLineup'].listenToLineup('room',()=>{});
  room.status('SUBSCRIBED');
  room.change(); room.change(); detach();
  assert.equal(channels.size,1);
  data={...data,events:[{...event,spot:null,queue:'offered',deadline:new Date(now+1000).toISOString()}]};
  await fire(250);
  assert.equal(reads,2);
  assert.equal(latest.events[0].queue,'offered');
  data={...data,events:[],invitations:[{until:new Date(now+2000).toISOString()}]};
  await fire(1100);
  assert.equal(latest.events.length,0);
  data={...data,invitations:[]};
  await fire(2100);
  assert.equal(latest.invitations.length,0);
  room.status('CHANNEL_ERROR');
  data={...data,events:[event]};
  await fire(30000);
  assert.equal(latest.events[0].spot.seat,5);
  document.hidden=true;
  room.change();
  assert.ok(![...timers.values()].includes(250));
  document.hidden=false;
  slow=true;
  room.change();
  await fire(250);
  slow=false;
  data={events:[],rooms:[],invitations:[]};
  await act(async()=>{tree.update(view('other'));});
  await act(async()=>{resolve({data:{events:[event],rooms:[{id:'room'}]}});});
  assert.equal(latest.events.length,0);
  assert.equal(channels.size,0);
  await act(async()=>{tree.unmount();});
  assert.equal(timers.size,0);
});

// 2026-12-22: a phone that lost signal kept "Schedule Unavailable" and lost
// the lineup inside the schedule, seat and all (e2e/home-games-live-seats.spec.ts,
// "a player offline sees the honest state"). An offline read keeps the same
// account's last schedule, marked offline; an online failure still clears it,
// and nothing carries across accounts.
// Online with bars but no answer is the same loss of signal: it keeps the
// schedule too, marked stale. Only a refusal clears it.
test('an unanswered read keeps the last schedule and says so; a refusal still clears it',async()=>{
  const window=new EventTarget(),document=new EventTarget(),navigator={onLine:true};
  const event={group_id:'room',id:'night',spot:{seat:2}};
  let fail=false,resolve,slow=false,latest,tree;
  const refusal={data:null,error:{message:'AUTH_REQUIRED',code:'P0001'},status:400};
  const supabase={
    rpc(){
      if(slow) return new Promise(done=>{resolve=done;});
      return fail==='silent'?Promise.reject(new TypeError('Failed to fetch')):fail===503?Promise.resolve({data:null,error:{message:'upstream'},status:503}):fail?Promise.resolve(refusal):Promise.resolve({data:{rooms:[{id:'room'}],events:[event],invitations:[]}});
    },
    channel(){ return {on(){return this;},subscribe(){return this;}}; },
    removeChannel(){},
  };
  const modules={'../../lib/supabase':{supabase},'../../lib/home-games/keepLastRead.mjs':keepLastRead};
  modules['./listenToLineup']=component('listenToLineup.js',modules);
  const usePokerNights=component('usePokerNights.js',modules,{
    window,document,navigator,setTimeout:()=>0,clearTimeout(){},
  }).default;
  function Viewer({id}){ latest=usePokerNights(id); return null; }
  await act(async()=>{tree=create(React.createElement(Viewer,{id:'ana'}));});
  assert.equal(latest.events[0].spot.seat,2);

  // A read in flight when the signal drops fails, and the schedule stays.
  slow=true;
  await act(async()=>{latest.refresh();});
  navigator.onLine=false;
  await act(async()=>{resolve(Promise.reject(new Error('offline')));});
  assert.equal(latest.error,undefined,'an offline failure is not Schedule Unavailable');
  assert.equal(latest.offline,true);
  assert.equal(latest.events[0].spot.seat,2);
  slow=false;

  // The offline event alone marks it, and a read while offline sends nothing.
  await act(async()=>{window.dispatchEvent(new Event('offline'));});
  assert.equal(latest.offline,true);
  await act(async()=>{await latest.refresh();});
  assert.equal(latest.offline,true);

  // Back online: the next read replaces it and clears the mark.
  navigator.onLine=true;
  await act(async()=>{window.dispatchEvent(new Event('online'));});
  assert.equal(latest.offline,undefined);
  assert.equal(latest.events[0].spot.seat,2);

  // Online, but nothing answered: kept, and marked until the next good read.
  for(const how of ['silent',503]){
    fail=how;
    await act(async()=>{await latest.refresh();});
    assert.equal(latest.error,undefined,String(how));
    assert.equal(latest.stale,true);
    assert.equal(latest.events[0].spot.seat,2);
    fail=false;
    await act(async()=>{await latest.refresh();});
    assert.equal(latest.stale,undefined);
  }

  // Online and refused: the stale ticket is still never shown.
  fail=true;
  await act(async()=>{await latest.refresh();});
  assert.equal(latest.error,true);
  assert.equal(latest.events,undefined);

  // Offline before anything was read for another account: nothing to keep.
  fail=false; navigator.onLine=false;
  await act(async()=>{tree.update(React.createElement(Viewer,{id:'ben'}));});
  assert.equal(latest.events,undefined,'one account never sees another account\'s schedule');
  assert.equal(latest.error,true);
  await act(async()=>{tree.unmount();});
});

test('cross-room conflicts include held seats, object replies, and only overlapping intervals',()=>{
  const base={group_id:'r',status:'scheduled',timezone:'America/Chicago',scheduled_date:'2027-01-03',start_time:'23:00',end_time:'01:00'};
  const held={...base,id:'held',spot:{seat:3,status:'reserved'}};
  const visiting={...base,id:'away',group_id:'s',timezone:'America/New_York',scheduled_date:'2027-01-04',
    start_time:'01:15',end_time:'01:55',my_rsvp:{response:'yes',is_confirmed:true}};
  const after={...visiting,id:'after',start_time:'02:00',end_time:null};
  const slots=schedule.playerSchedule([held,visiting,{...base,id:'gone',status:'cancelled'},after,held]);
  assert.deepEqual(slots.map(e=>[e.id,e.conflictWith]),[['held','away'],['away','held'],['after',null]]);
  assert.equal(slots[1].my_confirmed,true);
  assert.equal(slots[1].my_rsvp,'yes');
});

test('the availability preview follows room dates, opt-in votes, vacations, travel limits and overnight preferences',()=>{
  const now=Date.parse('2027-01-04T01:00:00Z');
  const group='room';
  const zone='America/Chicago';
  const value={zone,today:false,days:[0],dates:['2027-01-03','2027-01-04'],preferences:{
    games:'NLHE, PLO',stakes:'$1 / $2',format:'cash',earliest:'22:00',latest:'02:00',
    max_miles:25,miles:12,invites:true,vote:'2027-01-04'
  }};
  const game={id:'first',group_id:group,status:'scheduled',timezone:zone,format:'cash',game_type:'nlhe',
    scheduled_date:'2027-01-03',start_time:'22:00',stakes:'$1/$2',open:2};
  const nights=schedule.playerSchedule([game,{...game,id:'other',group_id:'no'},
    {...game,id:'late',start_time:'02:00',scheduled_date:'2027-01-04'}]);
  const review=(prefs={},extra={})=>schedule.availabilityCalendar(group,{...value,preferences:{...value.preferences,...prefs}},nights.map(n=>({...n,...extra})),now);
  assert.deepEqual(review().map(d=>d.choices.map(c=>c.id)),[['first'],['late']]);
  assert.ok(review().every(d=>d.available && d.choices[0].reason==='Matches Your Preferences'));
  assert.equal(review({invites:false})[1].available,false);
  assert.equal(review({vacation:'2027-01-03'})[0].available,false);
  assert.equal(review({miles:26})[0].choices[0].reason,'Outside Travel Limit');
  assert.equal(review({},{conflict:true})[0].choices[0].reason,'Schedule Conflict');
  assert.equal(review({},{format:undefined})[0].choices[0].reason,'Check Format');
  assert.equal(review({},{open:0})[0].choices[0].reason,'Check Seat Availability');
  assert.equal(review({latest:'01:00'})[1].choices[0].reason,'Outside Start Window');
  assert.deepEqual(schedule.availabilityCalendar(group,value,nights,now+86400000),[]);
});

test('calendar summaries never carry a hidden address, map or event link into a calendar provider',()=>{
  for(const title of ['123 Lake Ave','https://maps.app.goo.gl/test','41.12345,-87.12345','Hi\r\nLOCATION:private']){
    const game={id:'night',start:Date.now(),title};
    const links=schedule.calendarLinks(game);
    assert.equal(new URL(links.google).searchParams.get('text'),'Home Game');
    assert.equal(new URL(links.outlook).searchParams.get('subject'),'Home Game');
    assert.match(schedule.calendarFile(game),/SUMMARY:Home Game\r\n/);
  }
});

test('seat guidance distinguishes approval, confirmation, offers, waits and actual reservations',()=>{
  assert.match(schedule.seatGuidance({my_rsvp:'pending'}),/Pending Approval/);
  assert.match(schedule.seatGuidance({my_rsvp:'yes',my_confirmed:true}),/RSVP Confirmed · Check The Lineup/);
  assert.match(schedule.seatGuidance({my_rsvp:'yes',queue:'waiting',pos:42}),/Waitlisted/);
  assert.doesNotMatch(schedule.seatGuidance({queue:'waiting',pos:42}),/42/);
  assert.match(schedule.seatGuidance({queue:'offered',deadline:'invalid'}),/Refresh/);
  assert.equal(schedule.seatGuidance({spot:{status:'reserved'},queue:'offered'}),'Seat Reserved');
});

test('review history drops removed registrations and ignores counts, titles, addresses and clock precision',()=>{
  const game={id:'a',group_id:'b',my_rsvp:'yes',start_time:'19:00',address:'private',title:'private'};
  const saved=schedule.keepRegistrations(new Map(),[game]);
  assert.doesNotMatch(JSON.stringify([...saved]),/private/);
  assert.deepEqual(schedule.reviewRegistration(saved,{...game,start_time:'19:00:00',coming:9}),[]);
  const changed={...game,start_time:'21:00',buyin_max:200};
  assert.deepEqual(schedule.reviewRegistration(saved,changed),['Start','Maximum Buy-In']);
  assert.deepEqual(schedule.reviewRegistration(saved,{...changed,group_id:'different'}),[]);
  for(const games of [[],[{...game,my_rsvp:'no'}],[{...game,status:'cancelled'}]]) {
    assert.equal(schedule.keepRegistrations(saved,games).size,0);
  }
});

test('calendar exports tell players to contact the host without passing an address',()=>{
  const game={id:'a',title:'Evening',start:Date.now(),address:'123 Private Street'};
  const links=schedule.calendarLinks(game);
  for (const value of [schedule.calendarFile(game),new URL(links.google).searchParams.get('details'),new URL(links.outlook).searchParams.get('body')]) {
    assert.match(value,/Contact The Host Directly For The Address/);
    assert.doesNotMatch(value,/123 Private/);
  }
});

test('directory recovery widens only within the active origin limit and clears restrictive filters without moving the pin',()=>{
  const source=readFileSync(new URL('../pages/hub/home-games.js',import.meta.url),'utf8');
  const code=source.slice(source.indexOf('    const radiusOptions ='),source.indexOf('    // Get unique states'));
  for (const [manual,radius,expected] of [[true,75,100],[true,150,undefined],[false,150,200]]) {
    let current={radius,format:'cash',selectedState:'IL',gameType:'plo'},prefs={day:2},query='Friday',stored;
    const context={origin:{manual,rememberRadius:value=>{stored=value;}},filters:current,userLocation:{lat:40,lng:-88},
      searchQuery:query,night:{prefs,setPrefs:value=>{prefs=value;}},PAGE_SIZE:10,setDisplayCount(){},
      setSearchQuery:value=>{query=value;},setFilters:change=>{current=change(current);}};
    const actions=vm.runInNewContext(code+';({widerRadius,changeRadius,clearMatches})',context);
    assert.equal(actions.widerRadius,expected);
    if(expected) actions.changeRadius(expected);
    actions.clearMatches();
    assert.equal(current.radius,expected??radius);
    assert.equal(stored,expected?String(expected):undefined);
    assert.equal(current.selectedState,'all');
    assert.equal(query,'');
    assert.equal(Object.keys(prefs).length,0);
  }
});
