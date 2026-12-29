import test from 'node:test';
import assert from 'node:assert/strict';
import {savedAreas,editSavedArea,saveManualPoint,manualArea} from '../src/lib/poker-near-me/manualOrigin.mjs';
import {previewTime,loadPreview,storePreview,cashPicks,upcomingPicks} from '../src/lib/poker-near-me/lobbyGames.mjs';
function storage() {
  const map = new Map();
  return {getItem:key=>map.get(key),setItem:(key,v)=>map.set(key,v),removeItem:key=>map.delete(key),map};
}
const point={lat:41.7,lng:-87.7,radius:25,source:'zip',label:'60453',time:123,account:'amy'};
const row={venue_id:1,venue_name:'Room',event_date:'2027-03-14',start_time:'3:30AM',timezone:'America/Chicago',tournament_name:'Sunday'};
test('named areas isolate accounts, never expose hidden fields and restore both radius and point',()=>{
  const store=storage();
  editSavedArea(store,'amy','Home',{...point,privateNote:'secret'});
  assert.equal(savedAreas(store,'bob').length,0);
  assert.throws(()=>editSavedArea(store,'bob','Home',point));
  assert.throws(()=>editSavedArea(store,'amy','home',point));
  const areas=editSavedArea(store,'amy','Trip',{...point,radius:10,source:'pin'});
  assert.equal(areas[0].label,'Dropped Pin');
  assert.equal(areas[1].privateNote,undefined);
  assert.equal(manualArea(store),null);
  const events=[];
  saveManualPoint(areas[0],{localStorage:store,dispatchEvent:e=>events.push(e.type)},'amy',areas[0].radius);
  assert.equal(manualArea(store).radius,10);
  assert.ok(events.includes('pnm:search-area-changed'));
  assert.deepEqual(editSavedArea(store,'amy','Trip').map(a=>a.name),['Home']);
});
test('preview never preserves private rooms, attendance, live counts or unrelated area results',()=>{
  const old=global.window;
  const store=storage();
  global.window={sessionStorage:store};
  try {
    storePreview(point,[{id:1,live_data:{tables_running:9},members:['secret']},{id:2,venue_type:'home_game'}],[row],1000);
    assert.deepEqual(loadPreview(point,1100).rooms,[{id:1}]);
    assert.equal(loadPreview(point,1100).events.length,1);
    assert.equal(loadPreview({...point,radius:10},1100),null);
    assert.equal(loadPreview({...point,time:124},1100),null);
    assert.equal(loadPreview(point,301000),null);
    assert.equal(loadPreview(point,900),null);
  } finally {global.window=old;}
});
test('one venue-local upcoming start per flight, excluding cancellations and impossible clocks',()=>{
  const rows=[row,{...row,id:42},{...row,flight:'B'},{...row,timezone:undefined,flight:'C'},
    {...row,status:'Cancelled',flight:'D'},{...row,start_time:'2:30AM'}];
  assert.equal(upcomingPicks(rows,'',Date.parse('2027-03-13')).length,2);
  assert.equal(upcomingPicks(rows,'',Date.parse('2027-03-14T08:30Z')).length,0);
});
test('a game never inherits another variant’s table count or stale evidence',()=>{
  const now=Date.now();
  const feed={live_count_known:true,data_mode:'live',tables_running:8,last_updated:new Date(now).toISOString(),
    games:[{game:'NLH',source:'bravo',tables_running:3},{game:'PLO',source:'bravo',tables_running:5}]};
  const pick=(data,q='PLO')=>cashPicks([{live_data:data,stakes_cash:['Mixed']}],q,now)[0].status;
  assert.equal(pick(feed),'5 Live');
  const mixed = {...feed,games:[...feed.games,{game:'Mixed',observation_kind:'catalog'}]};
  assert.deepEqual(cashPicks([{live_data:mixed}],'',now)[0].labels,['NLH','PLO']);
  assert.equal(pick(feed,'Mixed'),'Listed');
  assert.equal(pick({...feed,last_updated:null}),'Listed');
  assert.equal(pick({...feed,last_updated:new Date(now-4*3600000).toISOString()}),'Listed');
});

test('preview freshness is bound to the older result and both search origins',()=>{
  const area={lat:41,lng:-87,radius:10};
  const venues={...area,at:1000},events={...area,at:3000};
  assert.equal(previewTime(area,venues,events),1000);
  assert.equal(previewTime(area,{...venues,radius:50},events),null);
  assert.equal(previewTime(area,venues,{...events,lat:40}),null);
  assert.equal(previewTime(area,venues,null),null);
});
