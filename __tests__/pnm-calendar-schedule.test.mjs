import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeriesIcs, buildSingleEventIcs, buildGoogleCalendarUrl } from '../src/lib/poker-near-me/calendarExport.mjs';
import { calendarStart, calendarOccurrences, planEventKey, readTournamentSelection, tournamentSelectionQuery } from '../src/lib/poker-near-me/calendarSchedule.mjs';
import { qualifyVenueTournamentRows } from '../src/lib/poker-near-me/dailyTournamentData.mjs';

const row={id:'dc7ded17-edbf-4a55-b215-93cfcd343975',venue_id:10,event_date:'2027-01-04',start_time:'11PM',
  tournament_name:'Evening',timezone:'America/Chicago',latitude:42.01,longitude:-87.54,address:'Private Lane'};
test('public calendar selection accepts only bounded IDs and real dated occurrences without source coordinates',()=>{
  const query=tournamentSelectionQuery([row,{...row,id:'cmd_123'}]);
  const parsed=new URLSearchParams(query);
  assert.deepEqual([...parsed.keys()],['venue_ids','tournament_ids']);
  assert.equal(parsed.get('venue_ids'),'10');
  assert.doesNotMatch(query,/42.01|87.54|Private|Evening/);
  const selection=readTournamentSelection(parsed.get('tournament_ids'));
  assert.deepEqual([...selection.get(row.id)],['2027-01-04']);
  const rescheduled={...row,event_date:'2027-01-11',is_recurring:true};
  assert.deepEqual(calendarOccurrences(rescheduled,selection,'2027-01-01',null),[rescheduled]);
  for (const change of [{event_date:null},{event_date:'1970-01-01'},
    {flags:['pnm_recurring_projection']},{flags:{pnm_recurring_projection:true}}]) {
    const candidate={...row,is_recurring:true,day_of_week:'Monday',...change};
    assert.deepEqual(calendarOccurrences(candidate,selection,'2027-01-01',null),[]);
    assert.deepEqual(calendarOccurrences(candidate,null,'2027-01-01',null),[]);
    assert.equal(tournamentSelectionQuery([candidate]),null);
  }
  assert.equal(calendarOccurrences({...row,id:'998'},selection,'2027-01-01',null).length,0);
  for (const patch of [{id:'bad'},{event_date:'2027-02-29'},{is_private:true},{home_group_id:4},{venueType:'Home Game'},{venue_type:'home_group'}]) {
    assert.equal(tournamentSelectionQuery([row,{...row,...patch}]),null);
  }
  assert.equal(tournamentSelectionQuery(Array(41).fill(row)),null);
  assert.equal(readTournamentSelection('123~2026-02-29'),null);
  assert.notEqual(planEventKey(row),planEventKey({...row,event_date:'2027-01-11'}));
});

test('calendar dates preserve venue clock, DST gaps, multi-day exclusivity, cancellation and privacy',()=>{
  const series={id:4,name:'Phoenix Festival',state:'AZ',start_date:'2027-07-04',end_date:'2027-07-06'};
  const event={event_name:'Main Event',start_date:'2027-07-04',start_time:'8PM',status:'cancelled'};
  assert.match(buildSeriesIcs(series),/DTEND;VALUE=DATE:20270707/);
  assert.match(buildSingleEventIcs(event,series),/DTSTART;TZID=America\/Phoenix:20270704T200000/);
  assert.match(buildSingleEventIcs(event,series),/STATUS:CANCELLED/);
  assert.equal(buildSingleEventIcs({...event,start_date:null},series),null);
  assert.equal(buildGoogleCalendarUrl({...series,status:'cancelled'}),null);
  assert.equal(buildSeriesIcs({...series,start_date:'2027-02-29'}),null);
  assert.equal(buildSeriesIcs({...series,end_date:'2027-01-01'}),null);
  assert.equal(buildSeriesIcs({...series,venue_type:'home_game'}),null);
  assert.equal(buildSingleEventIcs({...event,is_private:true},series),null);
  assert.equal(calendarStart({...row,event_date:'2027-03-14',start_time:'2:30 AM'}),null);
  assert.equal(calendarStart({...row,event_date:'2027-11-07',start_time:'1:30 AM'}),null);
  assert.equal(calendarStart(row).instant,calendarStart({...row,event_date:'2027-01-05',start_time:'12AM',timezone:'America/New_York'}).instant);
  assert.doesNotMatch(buildSingleEventIcs({...event,id:'x\rSTATUS:CONFIRMED',event_name:'x\rURL:evil'},series),/\rSTATUS:CONFIRMED|\rURL:evil/);
});

test('the local date boundary never relaxes the source freshness check',()=>{
  const now=Date.parse('2027-01-05T06:00Z');
  const record={...row,timezone:'America/Los_Angeles',data_quality:'manual_research',is_active:true};
  assert.equal(qualifyVenueTournamentRows([record],now).length,0);
  assert.equal(qualifyVenueTournamentRows([record],now,()=>row.event_date).length,1);
  assert.equal(qualifyVenueTournamentRows([{...record,is_recurring:true,last_scraped:'2026-11-01'}],now,()=>row.event_date).length,0);
});

test('opening a shared plan cannot overwrite a local session and clearing cannot resurrect offline rows', async () => {
  const {readFileSync} = await import('node:fs');
  const page = readFileSync('pages/hub/daily-tournaments.js','utf8');
  const linkParser = page.slice(page.indexOf('const sharedPlanRaw'), page.indexOf('// A shared URL'));
  assert.match(linkParser,/if \(tournamentSelectionQuery\(sanitized\)\) setSharedPreview\(sanitized\)/);
  assert.doesNotMatch(linkParser,/setPlannedEvents|setItem|syncCloudPlan/);
  assert.match(page,/removeItem\('pnm_offline_v1:saved_session_plan_v1'\)/);
  assert.match(page,/if \(!saved\).*Unable To Save This Plan Offline/);
  assert.match(page,/events\.length > 12[\s\S]*?return;[\s\S]*?setPlannedEvents\(events\)/);
});

test('offline schedules must match the selected date and state and cannot expand a narrower search', async () => {
  const {offlineStateSchedule} = await import('../src/lib/poker-near-me/calendarSchedule.mjs');
  const params = new URLSearchParams('state=IL&day=Monday&exact_date=2027-01-04&compact=1');
  const local = {...row, state:'IL'};
  const pack = {stateCode:'IL', tournaments:[local,{...row,state:'NV'},{...local,event_date:'2027-01-11'},{...local,is_private:true},
    {...local,flags:['pnm_recurring_projection']}]};
  assert.deepEqual(offlineStateSchedule(pack,params).tournaments,[local]);
  assert.equal(offlineStateSchedule({...pack,stateCode:'NV'},params),null);
  for (const key of ['venue','radius','minBuyin','game_type']) {
    assert.equal(offlineStateSchedule(pack,new URLSearchParams(params+'&'+key+'=1')),null);
  }
});

test('saved state pack round trip retains local time and excludes out-of-state, private and cancelled rows', async () => {
  const {prewarmStateOffline, getSavedOfflineState} = await import('../src/lib/poker-near-me/offlineCache.js');
  const {offlineStateSchedule} = await import('../src/lib/poker-near-me/calendarSchedule.mjs');
  const previous = globalThis.window;
  const storage = new Map();
  globalThis.window = {localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}};
  try {
    const local = {...row,state:'IL'};
    const rows = [local,{...local,state:'IN'},{...local,is_home_game:true},{...local,status:'cancelled'}];
    const result = await prewarmStateOffline('IL',{fetchImpl:async url=>({
      ok:true, json: async()=>url.includes('daily-tournaments') ? {tournaments:rows} : {venues:[]},
    })});
    assert.equal(result.ok,true);
    assert.equal(result.tournamentCount,1);
    const pack = getSavedOfflineState('IL').data;
    const restored = offlineStateSchedule(pack,new URLSearchParams('state=IL&day=Monday&exact_date=2027-01-04'));
    assert.equal(restored.tournaments.length,1);
    assert.equal(calendarStart(restored.tournaments[0]).instant,calendarStart(local).instant);
    assert.equal(tournamentSelectionQuery(restored.tournaments),tournamentSelectionQuery([local]));
    assert.doesNotMatch(JSON.stringify(pack),/Private Lane|42.01|87.54/);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
