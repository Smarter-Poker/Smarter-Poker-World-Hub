import test from 'node:test';
import assert from 'node:assert/strict';
import {localRows, locationQuery, milesFrom} from '../src/lib/poker-near-me/localDiscovery.mjs';

test('Oak Lawn radius excludes unknown, far and marginally outside points before rounding', () => {
  const center = locationQuery({lat:'41.71',lng:'-87.75',radius:'25'});
  const inside = {latitude:41.72, longitude:-87.75};
  const boundary = {lat:41.71 + 25.01 / 3958.7613 * 180 / Math.PI, lng:-87.75};
  const rows = [inside, boundary, {lat:33,lng:-112}, {lat:null,lng:null}, {lat:0,lng:0}];
  assert.equal(milesFrom(center, boundary).toFixed(1),'25.0');
  assert.deepEqual(localRows(rows, center, 25), [inside]);
  assert.deepEqual(localRows(rows, center, milesFrom(center, boundary)), [inside,boundary]);
  assert.deepEqual(localRows(rows, center, 'broken'), []);
  assert.deepEqual(localRows(rows,null,25), []);
  assert.equal(localRows(rows,null,undefined), rows);
  assert.equal(localRows(rows,null,'any'), rows);
  assert.deepEqual(localTours([{stops:rows}],null,25,[]), []);
});
test('incomplete or malformed GPS requests do not silently become national', () => {
  for (const query of [{lat:41}, {lat:0,lng:0}, {lat:1,lng:2,radius:0}, {lat:[1],lng:2}, {lat:1,lng:2,radius:'25x'}]) {
    assert.equal(locationQuery(query),false);
  }
  assert.equal(locationQuery({}), null);
});

import { hostPoint, localTours, savedDiscovery } from '../src/lib/poker-near-me/localDiscovery.mjs';
test('only a resolved stop can qualify a tour, without copying unrelated stops or art', () => {
  const rooms = [{id:1,name:'Central',city:'Oak Lawn',state:'IL',latitude:41.71,longitude:-87.75,logo_url:'local.png'},
    {id:2,name:'Central',city:'Other',state:'NV',latitude:36,longitude:-115,logo_url:'other.png'}];
  const nearby = {venue:'Central',location:'Oak Lawn, IL',start_date:'2026-12-28',end_date:'2026-12-30'};
  const far = {venue_id:2,start_date:'2026-12-28',end_date:'2026-12-30'};
  assert.equal(hostPoint({venue:'Central'},rooms), null);
  assert.equal(hostPoint({city:'Oak Lawn'},rooms), null);
  assert.equal(hostPoint(nearby, rooms).logo_url,'local.png');
  const tours = [{stops_2026:[nearby,far],series_2026:[far]}, {stops:[far]}];
  assert.deepEqual(localTours(tours,{lat:41.71,lng:-87.75},25,rooms,'2026-12-29'), [{stops_2026:[nearby],series_2026:[]}]);
  assert.equal(tours[0].stops_2026.length,2);
});
test('saved location and radius travel together and expire', () => {
  let time = Date.now();
  globalThis.localStorage = {getItem: key => JSON.stringify(key === 'sp-user-gps' ? {time,lat:41.71,lng:-87.75} : {radius:25})};
  try {
    assert.deepEqual(savedDiscovery(),{lat:41.71,lng:-87.75,radius:25});
    time -= 86400001;
    assert.equal(savedDiscovery(),null);
  } finally {delete globalThis.localStorage}
});

import { matchesBlinds } from '../src/lib/poker-near-me/localDiscovery.mjs';
test('exact blinds are distinct from a minimum stake and a buy-in', () => {
  assert.equal(matchesBlinds('NLH $1/$2','$1/2'),true);
  assert.equal(matchesBlinds('NLH $1/$3','$1/2'),false);
  assert.equal(matchesBlinds('PLO $10/$20','$5/10+'),true);
  assert.equal(matchesBlinds('11/20','$1/2'),false);
  assert.equal(matchesBlinds('$100-$200','$1/2'),false);
});

import {createPokerVenueIcon, createPokerTourIcon, handlePokerMapImageError} from '../src/components/poker-near-me/mapPresentation.js';

test('map pins use the actual room art, never photos, initials or platform badges', () => {
  const leaflet = {divIcon: options => options};
  const room = {name:'River & Valley', profile_photo_url:'/photo.png', avatar_url:'/profile.png'};
  const absent = createPokerVenueIcon(leaflet, room);
  assert.doesNotMatch(absent.html, /<img|crest|profile.png|photo.png/);
  assert.match(absent.html,/River &amp; Valley/);
  assert.deepEqual(absent.iconSize,[44,44]);
  const pin = createPokerVenueIcon(leaflet, {...room,logo_url:'/images/venues/2803.png'});
  assert.match(pin.html, /src="\/images\/venues\/2803.png"/);
  const tour = createPokerTourIcon(leaflet, {...room, tour_code:'TEST', logo_url:'/tour.png',host_venue_logo_url:'/host.png'});
  assert.match(tour.html, /src="\/host.png"/);
  assert.doesNotMatch(tour.html, /tour.png/);
  let removed = false, mode = 'logo';
  const target = {getAttribute:()=>mode,removeAttribute:()=>{mode=null},remove:()=>{removed=true}};
  assert.equal(handlePokerMapImageError({target}), true);
  assert.equal(removed,true);
  assert.equal(handlePokerMapImageError({target}),false);
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import useTourMapStops from '../src/hooks/useTourMapStops.js';

test('map keeps the precise radius and stake during a text search', () => {
  const center = {lat:41.71,lng:-87.75};
  const room = {id:1,name:'Room',latitude:41.72,longitude:-87.75,stakes_cash:['$1/$2'],games_offered:['NLH']};
  const rooms = [room, {...room,id:2,latitude:41.71 + 25.01/3958.7613*180/Math.PI},
    {...room,id:3,stakes_cash:['$1/$3']}, {...room,id:4,latitude:null},
    {...room,id:5,games_offered:[]}];
  function MapResults() {
    const rows = useTourMapStops({allVenuesForMap:rooms, tours:[], userLocation:center,
      filters:{radius:25,stakes:'$1/2',gameType:'nlh'},globalSearchModeRef:{current:true},hasSearched:true});
    return rows.map(row => row.id).join(',');
  }
  assert.equal(renderToStaticMarkup(createElement(MapResults)), '1');
});

test('a tour badge cannot stand in for a missing host venue logo', () => {
  const leaflet = {divIcon: options => options};
  const badgeOnly = createPokerTourIcon(leaflet, {tour_code:'TOUR',logo_url:'/tour.png'});
  assert.doesNotMatch(badgeOnly.html, /<img|tour.png/);
});

import { attachPokerPopupViewportGuard } from '../src/components/poker-near-me/mapPresentation.js';
test('phone venue sheet stays centered within the bottom of the map', () => {
  const savedWindow = globalThis.window;
  const events = {}, classes = new Set();
  const map = {
    on(name, handler) { events[name] = handler; }, off(name) { delete events[name]; },
    getContainer: () => ({getBoundingClientRect: () => ({top:100,bottom:700,left:0,right:390,width:390,height:600})}),
  };
  const el = {dataset:{},style:{}, classList:{remove: key => classes.delete(key),toggle: (key,active) => active ? classes.add(key) : classes.delete(key)},
    getBoundingClientRect: () => ({top:40,left:-30,width:300,height:200})};
  globalThis.window = {matchMedia: () => ({matches:true}),requestAnimationFrame(fn){fn();return 1}, cancelAnimationFrame(){}};
  try {
    const detach = attachPokerPopupViewportGuard(map);
    events.popupopen({popup:{getElement:()=>el,isOpen:()=>true}});
    assert.ok(classes.has('pnm-docked'));
    assert.equal(40-parseFloat(el.style.marginBottom)+200,694);
    assert.equal(-30+parseFloat(el.style.marginLeft),45);
    detach();
    assert.deepEqual(events,{});
  } finally { if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow; }
});

test('tour details are limited to filtered venues and states regardless of headquarters', async () => {
  const { tourStopsInArea } = await import('../src/lib/poker-near-me/scheduleDiscovery.mjs');
  const local = { venue: 'Victoria', location: 'Elgin, IL', start_date:'2027-01-10',end_date:'2027-01-11',latitude: 42.03, longitude: -88.28 };
  const other = { venue: 'Hammond', state: 'IN', start_date:'2027-01-10',end_date:'2027-01-11',latitude: 41.69, longitude: -87.5 };
  const far = { location: 'Las Vegas, NV', start_date:'2027-01-10',end_date:'2027-01-11',latitude: 36, longitude: -115 };
  const [tour] = localTours([{ headquarters: far.location, regions:['NV'], stops_2026:[local, far], series_2027:[other], upcoming_series:[local] }], {lat:41.71,lng:-87.75}, 50, [],'2026-12-29');
  assert.deepEqual(tourStopsInArea(tour), [local, other]);
  assert.deepEqual(tourStopsInArea(tour, 'IL'), [local]);
  assert.deepEqual(tourStopsInArea(tour, 'NV'), []);
});

test('cash room search filters the local map and list without selecting a suggestion', async () => {
  const { cashRoomSearch } = await import('../src/lib/poker-near-me/localDiscovery.mjs');
  const rooms = [{id:1,name:'Rivers Casino Des Plaines'}, {id:2,name:'Windy City'}, {id:3,name:'Rivers East'}];
  assert.deepEqual(cashRoomSearch(rooms,' rivers ',null), [rooms[0],rooms[2]]);
  assert.deepEqual(cashRoomSearch(rooms,'Rivers',rooms[0]), [rooms[0]]);
  assert.deepEqual(cashRoomSearch(rooms.slice(1),'Rivers',rooms[0]), []);
  assert.deepEqual(cashRoomSearch(rooms,'Reno',null), []);
  assert.deepEqual(cashRoomSearch(rooms,'W',null), [rooms[1]]);
  assert.equal(cashRoomSearch(rooms,'',null), rooms);
});

test('default comparisons select nearby rooms in distance order without national filler', async () => {
  const { comparisonRooms } = await import('../src/lib/poker-near-me/localDiscovery.mjs');
  const center = {lat:41.71,lng:-87.75,radius:50};
  const close = {latitude:41.72,longitude:-87.75};
  const next = {latitude:41.99,longitude:-87.75};
  const rooms = [{latitude:36,longitude:-115},next,{},close];
  assert.deepEqual(comparisonRooms(rooms, center), [close,next]);
  assert.deepEqual(comparisonRooms(rooms, {...center,radius:10}), [close]);
  assert.deepEqual(comparisonRooms(rooms, null), []);
});

test('Explore Tours intersects location, search and dates on one stop and omits distant headquarters', async () => {
  const {scopeTourDirectory} = await import('../src/lib/poker-near-me/scheduleDiscovery.mjs');
  const local = {location:'Elgin, IL',venue:'Grand Victoria',start:'2026-05-01',end:'2026-05-10'};
  const source = [{headquarters:'Las Vegas',tour_code:'WSOPC',stops_2026:[local,{...local,state:'IN',venue:'Hammond'}]}];
  const pick = (q,range) => scopeTourDirectory(source,'IL',q,range,row => row);
  assert.deepEqual(pick('WSOPC')[0].areaStops, [local]);
  assert.equal(pick('Grand')[0].headquarters, null);
  assert.deepEqual(pick('Vegas'), []);
  assert.deepEqual(pick('Hammond'), []);
  assert.deepEqual(pick('',{start:'2026-06-01',end:'2026-07-01'}), []);
  assert.equal(source[0].stops_2026.length, 2);
});

import { cashPicks, upcomingPicks, scheduleRows } from '../src/lib/poker-near-me/lobbyGames.mjs';

test('lobby lists published stakes without guessing live tables or pairing unrelated variants', () => {
  const room = {name:'Central', games_offered:['PLO'], stakes_cash:['$1/$3','$2/$5']};
  assert.deepEqual(cashPicks([room], '')[0], {room, labels:room.stakes_cash, status:'Listed'});
  assert.equal(cashPicks([room], 'PLO').length, 0);
  assert.equal(cashPicks([room], 'Rivers').length, 0);
  const live_data = {last_updated:new Date().toISOString(),games:[{source:'bravo',tables_running:2,canonical:{canonicalLabel:'$2/$5 NLH'}}],data_mode:'estimated',live_count_known:true,tables_running:2};
  assert.equal(cashPicks([{...room,live_data}], 'NLH')[0].status, 'Approx. 2');
  assert.equal(cashPicks([{...room,live_data:{...live_data,is_stale:true}}], '')[0].status,'Listed');
  assert.equal(cashPicks([{...room,live_data:{...live_data,data_mode:'live'}}], '')[0].status,'2 Live');
});

test('lobby prioritizes next starts in venue time across midnight and excludes past, unknown and unrelated games', () => {
  const event = {event_date:'2026-12-27',timezone:'America/Chicago',venue_name:'Central',game_type:'NLH',start_time:'8:00PM'};
  const rows = [{...event,event_date:'2026-12-28',start_time:'1 PM'},event,{...event,start_time:null},
    {...event,timezone:'America/Los_Angeles'},{...event,venue_name:'South',start_time:'11:00 PM'}];
  assert.deepEqual(upcomingPicks(rows,'Central',Date.parse('2026-12-28T03:00:00Z')).map(x=>[x.date,x.time]),
    [['Dec 27','8:00 PM'],['Dec 28','1:00 PM']]);
});

test('compact weekly schedule keeps the exact venue coordinates, logo, and radius boundary', () => {
  const center = {lat:41.71,lng:-87.75};
  const data = {tournaments:[{venue_id:1},{venue_id:2},{venue_id:3}], venueMeta:{
    1:{lat:41.72,lng:-87.75,slug:'central',logo:'central.png'},2:{lat:42.2,lng:-87.75},
  }};
  const local = localRows(scheduleRows(data),center,10);
  assert.deepEqual(local,[{venue_id:1,latitude:41.72,longitude:-87.75,venue_slug:'central',logo_url:'central.png'}]);
  assert.throws(() => scheduleRows({error:'offline'}),/Missing schedule/);
});

test('GPS denial clears both restored points but keeps a manual city and the chosen radius', async () => {
  const {discardDeniedGps} = await import('../src/lib/poker-near-me/localDiscovery.mjs');
  const data = new Map([['sp-user-gps','point'],['pnm_last_location','point'],['pnm_location_mode','manual'],['poker-near-me-search-filters','{"radius":10}']]);
  const events = [];
  const target = {localStorage:{getItem:k=>data.get(k), removeItem:k=>data.delete(k)}, dispatchEvent:e=>events.push(e.type)};
  assert.equal(discardDeniedGps(target), false);
  assert.equal(data.size,4);
  data.set('pnm_location_mode','gps');
  assert.equal(discardDeniedGps(target), true);
  assert.equal(data.has('sp-user-gps'),false);
  assert.equal(data.has('pnm_last_location'),false);
  assert.equal(data.get('poker-near-me-search-filters'),'{"radius":10}');
  assert.deepEqual(events,['sp_user_gps_updated']);
  assert.equal(discardDeniedGps({get localStorage(){throw Error('private');}}), true);
});

import { importSafariLocation, parseSafariLocation, safariLocationCode } from '../src/lib/poker-near-me/safariLocation.mjs';

test('Safari fixed-point transfer rejects old, future, invalid and mistyped positions', () => {
  const now = 1770000000000;
  const position = {timestamp:now, coords:{latitude:41.71305, longitude:-87.7511}};
  const code = safariLocationCode(position, now);
  assert.match(code, /^\d{26}$/);
  assert.equal(parseSafariLocation(code, now + 300000), null);
  assert.equal(parseSafariLocation(code, now - 1), null);
  assert.equal(parseSafariLocation(code.slice(0,-1) + ((Number(code.at(-1))+1)%10), now), null);
  assert.equal(parseSafariLocation('x' + code, now), null);
  assert.equal(safariLocationCode(position, now + 300000), null);
  for (const [latitude,longitude] of [[0,0],[91,1],[10,-181],[NaN,1],[null,1],['123',1]]) {
    assert.equal(safariLocationCode({timestamp:now, coords:{latitude,longitude}}, now), null);
  }
  for (const [latitude,longitude] of [[0,-78],[90,180],[-90,-180],[23.5,0]]) {
    const exact = safariLocationCode({timestamp:now, coords:{latitude,longitude}}, now);
    assert.deepEqual(parseSafariLocation(exact, now), {lat:latitude,lng:longitude,time:now});
  }
});

test('Safari export and installed import require explicit actions, keep radius, and survive native denial without claiming a live fix', async () => {
  const {createRequire} = await import('node:module');
  const {readFileSync} = await import('node:fs');
  const require = createRequire(import.meta.url);
  const React = require('react');
  const {act,create} = require('react-test-renderer');
  const ts = require('typescript');
  const jsx = readFileSync(new URL('../src/components/poker-near-me/modals/SafariLocation.jsx', import.meta.url),'utf8');
  const {outputText} = ts.transpileModule(jsx, {compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,
  }});
  const exports = {};
  new Function('require','exports',outputText)(id => id.endsWith('safariLocation.mjs')
    ? {importSafariLocation,parseSafariLocation,safariLocationCode} : require(id), exports);
  const {discardDeniedGps} = await import('../src/lib/poker-near-me/localDiscovery.mjs');
  const data = new Map([['poker-near-me-search-filters','{"radius":10}'],['pnm_last_location','old']]);
  const localStorage = {getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)};
  const events=[];
  let code, point, tree, reads = 0;
  const timestamp = Date.now();
  const navigator = {standalone:false,
    geolocation:{getCurrentPosition(ok,fail,opts) {
      reads++;
      assert.equal(opts.maximumAge,0);
      ok({timestamp,coords:{latitude:41.71,longitude:-87.75}});
    }},
    clipboard:{writeText:async text=>{code=text;}},
  };
  const world = {navigator,localStorage,dispatchEvent:e=>events.push(e.type)};
  const globals = {navigator,localStorage,window:world, IS_REACT_ACT_ENVIRONMENT:true};
  const before = Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  try {
    for (const [k,value] of Object.entries(globals)) Object.defineProperty(globalThis,k,{value,configurable:true});
    const open = () => act(async()=>{tree=create(React.createElement(exports.default,{onImport:p=>{point=p;}}));});
    await open();
    assert.equal(reads,0);
    await act(async()=>tree.root.findByType('button').props.onClick());
    assert.equal(code,undefined);
    assert.equal(tree.root.findAllByType('p').length,0,'replace the introduction with the transfer controls');
    const css = readFileSync(new URL('../src/styles/worlds/poker-near-me-console-dialogs.css',import.meta.url),'utf8');
    assert.match(css,/\.pnm-console-dialog-overlay--location \.pnm-console-dialog \.pnc__body\s*\{\s*max-height: none;\s*overflow: visible;/);
    await act(async()=>tree.root.findAllByType('button').at(-1).props.onClick());
    assert.ok(code);
    assert.equal(data.has('sp-user-gps'),false);
    await act(async()=>tree.unmount());
    navigator.standalone=true;
    await open();
    assert.equal(tree.root.findByType('button').props.disabled,true);
    await act(async()=>tree.root.findByType('input').props.onChange({target:{value:code}}));
    assert.equal(point,undefined);
    await act(async()=>tree.root.findByType('button').props.onClick());
    assert.equal(point.label,'Safari • Fixed');
    assert.equal(reads,1);
    assert.equal(data.has('pnm_last_location'),false);
    assert.equal(discardDeniedGps(world),false);
    assert.deepEqual(savedDiscovery(),{lat:41.71,lng:-87.75,radius:10});
    assert.throws(()=>importSafariLocation(code,world),/Already Used/);
    assert.deepEqual(events,['sp_user_gps_updated']);
    assert.equal(JSON.parse(data.get('sp-user-gps')).source,'safari');
    assert.equal(JSON.parse(data.get('sp-user-gps')).time,Math.floor(timestamp/1000)*1000);
  } finally {
    await act(async()=>tree?.unmount());
    for (const [k,descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis,k,descriptor);
      else delete globalThis[k];
    }
  }
});

import { travelGps } from '../src/lib/poker-near-me/travelGps.mjs';
function gpsFixture() {
  const target = new EventTarget();
  const calls = [], errors = [], fixes = [], cleared = [], timers = new Map();
  target.document = new EventTarget();
  target.setTimeout = (fn,ms) => { timers.set(fn,ms); return fn; };
  target.clearTimeout = fn => timers.delete(fn);
  target.navigator = {geolocation:{
    watchPosition(ok,fail,options) { calls.push({ok,fail,options}); return calls.length-1; },
    clearWatch(id) { cleared.push(id); },
  }};
  const controller = travelGps({target,onPending(){},onFailure:(...args)=>errors.push(args),
    onFix:(pos,explicit,valid)=>fixes.push({lat:pos.coords.latitude,explicit,valid})});
  return {target,controller,calls,errors,fixes,cleared,timers};
}
const position = latitude => ({coords:{latitude,longitude:-87},timestamp:Date.now()});
test('foreground travel follows movement, refreshes on return and rejects callbacks after stop',()=>{
  const {target,controller,calls,errors,fixes,cleared,timers} = gpsFixture();
  target.dispatchEvent(new Event('pageshow'));
  assert.equal(calls.length,0);
  controller.start();
  assert.equal(calls[0].options.maximumAge,0);
  calls[0].ok(position(41));
  assert.equal(timers.size,0);
  calls[0].ok(position(41.00001));
  calls[0].ok(position(42));
  assert.equal(fixes[0].valid(),false);
  assert.equal(fixes[1].valid(),true);
  target.document.hidden=true;
  target.document.dispatchEvent(new Event('visibilitychange'));
  calls[0].ok(position(43));
  target.document.hidden=false;
  target.document.dispatchEvent(new Event('visibilitychange'));
  target.dispatchEvent(new Event('pageshow'));
  assert.equal(calls.length,2);
  calls[1].ok(position(44));
  controller.stop();
  calls[1].ok(position(45));
  target.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(fixes.map(f=>[f.lat,f.explicit]),[[41,true],[42,false],[44,false]]);
  assert.deepEqual(cleared,[0,1]);
  assert.deepEqual(errors,[]);
  controller.dispose();
});
test('travel survives an unavailable reading before a new position without allowing stale timers to stop it',()=>{
  const {controller,calls,fixes,errors,timers,cleared,target}=gpsFixture();
  target.navigator.geolocation.getCurrentPosition=ok=>ok(position(41));
  controller.start();
  const watch=calls[0];
  watch.fail({code:2});
  const [[deadline,delay]]=timers;
  assert.equal(delay,5000);
  watch.fail({code:3});
  assert.deepEqual([...timers.keys()],[deadline]);
  watch.ok(position(36));
  deadline();
  assert.equal(timers.size,0);
  assert.equal(fixes[0].valid(),false);
  assert.deepEqual(fixes.map(f=>[f.lat,f.explicit]),[[41,true],[36,false]]);
  watch.fail({code:2});
  watch.ok(position(36.00001));
  assert.equal(timers.size,0);
  assert.equal(fixes.length,2);
  assert.deepEqual(errors,[]);
  assert.deepEqual(cleared,[]);
  assert.equal(calls.length,1);
  controller.dispose();
});

test('travel rejects persistent loss, revocation and invalid fixes; stop cancels recovery',()=>{
  for (const reason of ['lost','denied','invalid','stop']) {
    const {controller,calls,fixes,errors,timers,cleared}=gpsFixture();
    controller.start();
    calls[0].ok(position(41));
    calls[0].fail({code:2});
    const [deadline]=timers.keys();
    if (reason==='denied') calls[0].fail({code:1});
    if (reason==='invalid') calls[0].ok(position(91));
    if (reason==='stop') controller.stop();
    if (reason==='lost') calls[0].ok({...position(42),timestamp:Date.now()-120000});
    assert.equal(timers.size,reason==='lost'?1:0);
    deadline();
    calls[0].ok(position(42));
    assert.deepEqual(cleared,[0]);
    assert.equal(fixes.length,1);
    assert.equal(fixes[0].valid(),false);
    assert.equal(errors.length,reason==='stop'?0:1);
    if (errors.length) assert.equal(errors[0][1],reason==='denied');
    controller.dispose();
  }
});

test('missing API, denied permission, invalid reading and no callback all produce actionable GPS errors',()=>{
  for(const reason of ['missing','denied','throw','invalid','timeout']){
    const {controller,calls,errors,fixes,target,timers}=gpsFixture();
    if(reason==='missing') delete target.navigator.geolocation;
    if(reason==='throw') target.navigator.geolocation.watchPosition=()=>{throw new DOMException('blocked','SecurityError');};
    controller.start();
    if(reason==='denied') calls[0].fail({code:1});
    if(reason==='invalid') calls[0].ok(position(91));
    if(reason==='timeout'){
      calls[0].ok({...position(41),timestamp:Date.now()-120000});
      const [[expire,ms]]=timers;
      assert.equal(ms,20000);
      expire();
      assert.equal(errors.length,0);
      assert.equal(calls.length,2);
      assert.equal(timers.size,1);
      const [[finalTimeout,secondMs]]=timers;
      assert.equal(secondMs,20000);
      finalTimeout();
      assert.equal(calls.length,2);
    }
    calls[0]?.ok(position(42));
    assert.equal(errors.length,1);
    assert.match(errors[0][0],/Retry|Choose A City/);
    assert.equal(errors[0][1],['denied','throw'].includes(reason));
    assert.equal(errors[0][2],true);
    assert.equal(fixes.length,0);
    assert.equal(timers.size,0);
    controller.dispose();
  }
});

test('sensor fallback is bounded and the previous watch cannot override a denial',()=>{
  const {controller,calls,errors,fixes,cleared}=gpsFixture();
  controller.start();
  calls[0].fail({code:2});
  assert.equal(calls[1].options.enableHighAccuracy,false);
  calls[0].ok(position(41));
  calls[1].fail({code:1});
  assert.deepEqual(cleared,[0,1]);
  assert.equal(fixes.length,0);
  assert.equal(errors.length,1);
  assert.equal(errors[0][1],true);
  controller.dispose();
});

test('a stalled precision watch recovers a fresh standard fix and never reuses the stalled sensor',()=>{
  const {controller,calls,errors,fixes,cleared,timers}=gpsFixture();
  controller.start();
  const [[expire]]=timers;
  expire();
  assert.deepEqual(cleared,[0]);
  assert.equal(calls[1].options.enableHighAccuracy,false);
  assert.equal(calls[1].options.maximumAge,0);
  calls[0].ok(position(44));
  calls[1].ok(position(41));
  calls[1].ok(position(42));
  assert.deepEqual(fixes.map(f=>[f.lat,f.explicit]),[[41,true],[42,false]]);
  assert.equal(timers.size,0);
  assert.deepEqual(errors,[]);
  controller.dispose();
});

test('a granted session resumes after hidden mount and a second interruption during acquisition',()=>{
  const {target,controller,calls,errors,fixes}=gpsFixture();
  target.document.hidden=true;
  controller.start(false);
  assert.equal(calls.length,0);
  for(const hidden of [false,true,false]){
    target.document.hidden=hidden;
    target.document.dispatchEvent(new Event('visibilitychange'));
  }
  assert.equal(calls.length,2);
  calls[0].ok(position(43));
  calls[1].ok(position(41));
  assert.deepEqual(fixes.map(f=>[f.lat,f.explicit]),[[41,false]]);
  assert.deepEqual(errors,[]);
  controller.dispose();
});

test('immediate repeated denials have distinct visible receipts, and policy blocks are identified without raw browser text',()=>{
  const {controller,calls,errors}=gpsFixture();
  controller.start();
  calls[0].fail({code:1,message:'User denied Geolocation'});
  controller.start();
  calls[1].fail({code:1,message:'User denied Geolocation'});
  assert.match(errors[0][0],/GPS Attempt 1 .*Location Access Blocked/);
  assert.match(errors[1][0],/GPS Attempt 2 .*Location Access Blocked/);
  controller.start();
  calls[2].fail({code:2});
  calls[3].fail({code:1,message:'Origin does not have permission to use Geolocation service: private text'});
  assert.match(errors[2][0],/GPS Attempt 3 .*Page Policy/);
  assert.doesNotMatch(errors[2][0],/private text/);
  assert.equal(calls.length,4);
  controller.dispose();
});

test('the actual React GPS hook retains iOS recovery through permission cleanup and resets on retry',async()=>{
  const {createRequire}=await import('node:module');
  const {readFileSync}=await import('node:fs');
  const require=createRequire(import.meta.url);
  const React=require('react');
  const {act,create}=require('react-test-renderer');
  const ts=require('typescript');
  const source=readFileSync(new URL('../src/lib/poker-near-me/useTravelGps.js',import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }});
  const {target,calls,controller}=gpsFixture();
  controller.dispose();
  const exports={};
  new Function('require','exports','window',outputText)(id=>id.endsWith('travelGps.mjs')?{travelGps}:require(id),exports,target);
  let current,tree;
  function Probe(){
    const [denied,setDenied]=React.useState(false);
    const [travel,live,blocked]=exports.useTravelGps({
      onPending(){setDenied(false);},onFix(){},onFailure(_,value){setDenied(value);},
    });
    React.useEffect(()=>{if(denied)travel.stop();},[denied,travel]);
    current={travel,live,blocked};
    return null;
  }
  act(()=>{tree=create(React.createElement(Probe));});
  act(()=>current.travel.start(true));
  act(()=>calls[0].fail({code:1}));
  assert.equal(current.live,false);
  assert.equal(current.blocked,true);
  act(()=>current.travel.start(true));
  assert.equal(current.blocked,false);
  act(()=>calls[1].ok(position(41)));
  assert.equal(current.live,true);
  act(()=>tree.unmount());
});

test('map proximity alerts cannot request location from a restored or fixed origin',async()=>{
  const {readFileSync}=await import('node:fs');
  const page=readFileSync(new URL('../pages/hub/poker-near-me/[pnmTab].js',import.meta.url),'utf8');
  const start=page.indexOf('  // ---------- Geofence monitoring');
  const gate=page.slice(start,page.indexOf('geofenceRef.current.start(',start));
  assert.match(gate,/if \(!liveGps\) return;/);
  assert.match(page,/\[liveGps, userLocation, allVenuesForMap, preferences.geofenceAlerts\]/);
});

test('a single fresh location request owns permission before travel tracking on installed apps',()=>{
  const {target,controller,calls,errors,fixes,cleared}=gpsFixture();
  const requests=[];
  target.navigator.geolocation.getCurrentPosition=(ok,fail,options)=>requests.push({ok,fail,options});
  controller.start();
  assert.equal(requests.length,1);
  assert.equal(requests[0].options.timeout,15000);
  assert.equal(requests[0].options.maximumAge,0);
  requests[0].fail({code:1});
  assert.equal(calls.length,0);
  assert.equal(errors.length,1);
  controller.start();
  requests[1].fail({code:3});
  assert.equal(requests[2].options.timeout,10000);
  assert.equal(requests[2].options.enableHighAccuracy,false);
  requests[2].ok(position(41));
  assert.equal(calls.length,1);
  calls[0].ok(position(41));
  calls[0].ok(position(42));
  target.dispatchEvent(new Event('pagehide'));
  target.dispatchEvent(new Event('pageshow'));
  target.dispatchEvent(new Event('pageshow'));
  assert.equal(requests.length,4);
  assert.deepEqual(cleared,[0]);
  controller.stop();
  requests[3].ok(position(44));
  assert.equal(calls.length,1);
  assert.deepEqual(fixes.map(f=>[f.lat,f.explicit]),[[41,true],[42,false]]);
  controller.dispose();
});

test('installed iOS reload does not race modal history back, and ordinary retry still closes exactly once',async()=>{
  const {createRequire}=await import('node:module');
  const {readFileSync}=await import('node:fs');
  const require=createRequire(import.meta.url);
  const React=require('react');
  const {act,create}=require('react-test-renderer');
  const ts=require('typescript');
  const source=readFileSync(new URL('../src/components/poker-near-me/modals/LocationEnablePopup.js',import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(source,{fileName:'LocationEnablePopup.jsx',compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }});
  const events=[],exports={};
  const doc=new EventTarget();
  const win={location:{reload:()=>events.push('reload')}};
  function Console({plates}){return React.createElement('button',{onClick:plates.primary.onClick},plates.primary.label);}
  new Function('require','exports','window','document','requestAnimationFrame','cancelAnimationFrame',outputText)(
    id=>id.endsWith('PokerNearMeConsole')?Console:id.endsWith('SafariLocation')?
      {__esModule:true,default:()=>null,installedOnIOS:()=>true}:id.endsWith('scrollLock')?
      {acquireScrollLock:()=>()=>{}}:require(id),exports,win,doc,()=>1,()=>{});
  for(const blocked of [true,false]){
    let tree;
    act(()=>{tree=create(React.createElement(exports.default,{
      gpsBlocked:blocked,showEnablePopup:true,deviceType:'ios',
      setShowEnablePopup:()=>events.push('back'),handleGpsClick:()=>events.push('request'),
    }));});
    const primary=tree.root.findByType(Console).props.plates.primary;
    assert.equal(primary.label,blocked?'Reload App':'Try Location');
    act(()=>primary.onClick());
    assert.deepEqual(events,blocked?['reload']:['back','request']);
    events.length=0;
    act(()=>tree.unmount());
  }
});

import { manualOnly, saveManualPoint, zipPoint } from '../src/lib/poker-near-me/manualOrigin.mjs';

test('mobile discovery ignores prior grants and refuses automatic and explicit GPS calls', () => {
  for (const navigator of [
    {userAgent:'iPhone'}, {userAgent:'Android'}, {userAgent:'Mobile Safari'},
    {platform:'MacIntel', maxTouchPoints:5}, {userAgentData:{mobile:true}},
  ]) {
    const {target,controller,calls} = gpsFixture();
    Object.assign(target.navigator,navigator);
    assert.equal(manualOnly(target),true);
    controller.start(false);
    controller.start(true);
    assert.equal(calls.length,0);
    controller.dispose();
  }
  assert.equal(manualOnly({navigator:{platform:'MacIntel',maxTouchPoints:0}}),false);
});

test('US ZIP codes preserve leading zeros and reject mismatched or invalid coordinates', () => {
  const place = {latitude:'42.36', longitude:'-71.06','state abbreviation':'MA'};
  const response = {'post code':'02108','country abbreviation':'US',places:[place]};
  assert.deepEqual(zipPoint('02108',response),{lat:42.36,lng:-71.06,source:'zip',label:'02108',state:'MA'});
  for (const value of ['2108','02108-1234','02109','abcde','']) assert.equal(zipPoint(value,response),null);
  assert.equal(zipPoint('02108',{...response,places:[{...place,latitude:'95'}]}),null);
  assert.equal(zipPoint('02108',{...response,places:[]}),null);
});

test('mobile ignores last GPS and shares intentional ZIP and pin changes with the same radius', () => {
  const oldWindow = global.window, oldStorage = global.localStorage;
  const state = new Map([['sp-user-gps',JSON.stringify({lat:41,lng:-87,time:Date.now()})],
    ['poker-near-me-search-filters','{"radius":25}'],['pnm_last_state','IL']]);
  const storage = {getItem:k=>state.get(k) ?? null,setItem:(k,v)=>state.set(k,v),removeItem:k=>state.delete(k)};
  try {
    global.localStorage = storage;
    global.window = {navigator:{userAgent:'iPhone'},localStorage:storage,dispatchEvent(){}};
    assert.equal(savedDiscovery(),null);
    saveManualPoint({lat:42,lng:-71,label:'02108',state:'MA',source:'zip'});
    assert.deepEqual(savedDiscovery(),{lat:42,lng:-71,radius:25});
    saveManualPoint({lat:33,lng:-112,label:'Dropped Pin',source:'pin'});
    assert.equal(state.has('pnm_last_state'),false);
    assert.equal(state.get('pnm_location_mode'),'manual');
    assert.throws(()=>saveManualPoint({lat:100,lng:20,source:'pin'}));
    assert.deepEqual(savedDiscovery(),{lat:33,lng:-112,radius:25});
  } finally {
    global.window = oldWindow;
    global.localStorage = oldStorage;
  }
});

test('a chosen ZIP or pin survives reopening after 90 days, GPS overwrites and unrelated filter resets', async () => {
  const {AREA_KEY, manualArea, saveManualRadius, migrateManualArea} = await import('../src/lib/poker-near-me/manualOrigin.mjs');
  const oldWindow=global.window, oldStorage=global.localStorage;
  const values=new Map();
  const store={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const phone=()=>({navigator:{userAgent:'iPhone'},localStorage:store,dispatchEvent(){}});
  try {
    global.localStorage=store;
    global.window=phone();
    const old=Date.now()-90*86400000;
    store.setItem('sp-user-gps',JSON.stringify({lat:41,lng:-87,time:old,source:'zip',label:'60453'}));
    store.setItem('poker-near-me-search-filters','{"radius":10}');
    assert.deepEqual(savedDiscovery(),{lat:41,lng:-87,radius:10});
    migrateManualArea(store,'user');
    store.removeItem('sp-user-gps');
    assert.equal(manualArea().time,old);
    assert.equal(manualArea().account,'user');
    saveManualRadius(25,window,'user');
    assert.equal(manualArea().label,'60453');
    saveManualPoint({lat:32,lng:-111,label:'Dropped Pin',source:'pin'},window,'user');
    store.setItem(AREA_KEY,JSON.stringify({...manualArea(),time:old}));
    store.setItem('sp-user-gps',JSON.stringify({lat:51,lng:1,time:Date.now()}));
    store.removeItem('poker-near-me-search-filters');
    global.window=phone();
    assert.deepEqual(savedDiscovery(),{lat:32,lng:-111,radius:25});
    saveManualRadius(500,window,'user');
    assert.equal(savedDiscovery().radius,25);
    store.removeItem(AREA_KEY);
    assert.equal(savedDiscovery(),null);
  } finally { global.window=oldWindow;global.localStorage=oldStorage; }
});

test('manual home game searches intersect the chosen area with text and state', async () => {
  const {discoveryParams} = await import('../src/lib/home-games/savedSearchMatch.mjs');
  const request = {search:'holdem',filters:{selectedState:'IL',radius:10}};
  const params = discoveryParams(request,{lat:41,lng:-87},{keepRadius:true});
  assert.equal(params.radius_miles,'10');
  assert.equal(params.lat,'41');
  assert.equal(params.lng,'-87');
  assert.equal(params.state,'IL');
  assert.equal(params.search,'holdem');
});

test('local tour counts exclude distant and ended events even when the headquarters is nearby', () => {
  const center = {lat:41.71,lng:-87.75};
  const host = {latitude:41.71,longitude:-87.75,start_date:'2027-01-02',end_date:'2027-01-03'};
  const far = {...host,latitude:36};
  const ended = {...host,start_date:'2026-02-03',end_date:'2026-02-04'};
  const tour = {...host,upcoming_series:[host,far,ended],upcoming_series_total:3,stops_2026:[ended]};
  const [local] = localTours([tour],center,10,[],'2027-01-03');
  assert.deepEqual(local.upcoming_series,[host]);
  assert.equal(local.upcoming_series_total,1);
  assert.deepEqual(local.stops_2026,[]);
  assert.deepEqual(localTours([tour],center,10,[],'2027-01-04'),[]);
  assert.equal(tour.upcoming_series_total,3);
});
