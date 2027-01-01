import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scheduleSource } from '../src/lib/poker-near-me/scheduleSources.mjs';
import { operatorRows } from '../src/lib/poker-near-me/operatorRows.server.mjs';
import { reliableVenueHours,hasContinuousHours } from '../src/lib/poker-near-me/venueHours.mjs';
import { buildLiveCashGameEntry } from '../src/lib/poker-near-me/liveCashGameData.js';
const read = file => fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const {venues} = JSON.parse(read('data/poker-venue-directory-snapshot.json'));
test('organizer links require the reviewed room and cannot assert a host or start time',()=>{
  const supported = venues.filter(scheduleSource);
  assert.equal(supported.length,17);
  for (const v of supported) {
    const ref = scheduleSource(v);
    assert.equal(new URL(ref.url).protocol,'https:');
    assert.deepEqual(Object.keys(ref),['url','label']);
    assert.equal(scheduleSource({...v,slug:'renamed'}),null);
    assert.equal(scheduleSource({...v,commander_enabled:true}),null);
    if([2810,2811,2812,2825,2827,2829].includes(v.id)) assert.ok(read('scripts/pnm_review_sources.py').includes(ref.url));
  }
});
test('event-only rooms never advertise daily or continuous hours',()=>{
  const sql=read('supabase/migrations/20261230200500_pnm_event_only_hours.sql');
  for(const id of [1884,2812,2827,3639]) {
    const v=venues.find(x=>x.id===id);
    assert.ok(reliableVenueHours(v));
    assert.equal(hasContinuousHours(v),false);
    assert.ok(sql.includes(v.hours));
    assert.equal(v.hours_weekday,null);
  }
  assert.match(sql,/not v.is_claimed/);
  assert.match(sql,/not v.commander_enabled/);
  assert.doesNotMatch(sql,/set (?:last_scraped|scrape_status|schedule_last_scraped_at)/i);
});
test('only a scoped, public, unchanged room can contribute recent operator counts',async()=>{
  const v=venues.find(v=>v.id===2806);
  const directory=new Map([['2806',v]]);
  const room={...v,is_active:true,is_sandbox:false,is_suppressed:false};
  const db={from:()=>db,select:()=>db,in:()=>db,eq:()=>db,abortSignal:()=>({data:[room]})};
  const snapshot={venueId:2806,sourceUrl:'https://sharktank.cardopz.com/',observedAt:new Date().toISOString(),
    games:[{game:'1/2 NLH',tables_running:1,players_waiting:2}]};
  const get=(filter={})=>operatorRows(db,directory,filter,async()=>snapshot);
  const rows=await get({venueIdParam:'2806',parsedState:'OH'});
  assert.equal(rows.length,1);
  const game={...rows[0],game:rows[0].game_name,scraped_at:snapshot.observedAt};
  const entry={games:[game],venue_name:v.name};
  assert.equal(buildLiveCashGameEntry(entry).tables_running,1);
  assert.equal(buildLiveCashGameEntry(entry,{},Date.now()+121000).live_count_known,false);
  for (const filter of [{venueIdParam:'5'},{parsedState:'IL'},{venue:'wrong'},{search:'different'},{parsedBbox:{west:0,east:1,south:0,north:1}}]) assert.deepEqual(await get(filter),[]);
  for (const key of ['is_suppressed','is_sandbox','commander_enabled']){
    room[key]=true;assert.deepEqual(await get(),[]);room[key]=false;
  }
  room.address='Other';assert.deepEqual(await get(),[]);
});

test('reviewed additions carry attributable marks and hours without inventing a live schedule',()=>{
  const sql=read('supabase/migrations/20261230201500_pnm_reviewed_rooms.sql');
  const admitted=venues.filter(v=>v.id>=3713 && v.id<=3720);
  assert.equal(admitted.length,8);
  assert.equal(new Set(admitted.map(v=>v.logo_url)).size,8);
  for (const v of admitted) {
    assert.ok(reliableVenueHours(v),v.name);
    assert.match(v.logo_url,/\/venue-logos\/verified-[a-z0-9-]+-[0-9a-f]{12}\.(png|jpg)$/);
    for(const field of ['slug','logo_url','hours']) assert.ok(sql.includes(v[field]));
  }
  assert.match(sql,/where not exists \(\s+select 1 from public.poker_venues/);
  assert.match(sql,/l.new_data->>'slug'=e.slug/);
  assert.doesNotMatch(sql,/update public.poker_venues/i);
});

test('DFW tour keeps separately scheduled rooms with distinct local series',()=>{
  const stops=JSON.parse(read('data/tour-source-registry.json')).tours.PAT.stops_2026.filter(s=>s.start_date.startsWith('2027-01'));
  assert.deepEqual(stops.map(s=>[s.series_id,s.venue_id,s.events_count]),[[5001451,1830,50],[5001457,1921,4]]);
  for(const s of stops) {
    assert.equal(venues.find(v=>v.id===s.venue_id)?.city,s.location.split(',')[0]);
    assert.equal(new URL(s.source_url).hostname,'www.pokeratlas.com');
  }
});
