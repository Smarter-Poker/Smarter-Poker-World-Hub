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
