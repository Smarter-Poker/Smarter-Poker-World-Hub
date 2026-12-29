import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarLinkForMatch, alertGameMatches, alertOccurrences, upcomingAlertMatches } from '../src/lib/poker-near-me/alertWindow.mjs';

const now = Date.parse('2026-12-29T05:30:00Z'); // Monday 11:30 PM Central
const room = {timezone:'America/Chicago'};
const rooms = new Map([['12',room]]);
const row = {id:34, venue_id:12, event_date:'2026-12-29', day_of_week:'Daily', start_time:'12:15AM'};
test('preview and deep link identify one local occurrence within the next 24 hours',()=>{
  const events=upcomingAlertMatches([row,row,{...row,id:35,start_time:'11:30PM'},
    {...row,id:36,start_time:'11:31PM'},{...row,id:37,event_date:'2026-12-28',start_time:'11:30PM'}],rooms,now);
  assert.deepEqual(events.map(e=>e.id),[34,35]);
  assert.equal(events[0].day_of_week,'Tuesday');
  const query = new URL(calendarLinkForMatch(events[0]),'https://smarter.poker').searchParams;
  assert.equal(query.get('tournament_ids'),'34~2026-12-29');
  assert.equal(query.get('venue_ids'),'12');
  assert.equal(upcomingAlertMatches([row],rooms,now+45*60000).length,0);
  assert.equal(calendarLinkForMatch({...row,id:'unknown'}),null);
});
test('no stale, cancelled, private, non-existent or ambiguous starts enter the alert window',()=>{
  for (const change of [{is_cancelled:true},{status:'postponed'},{is_suppressed:true},{is_private:true},{home_group_id:7},{flags:{cancelled:true}},{event_date:null},{start_time:'TBD'}]) {
    assert.deepEqual(alertOccurrences({...row,...change},room,now),[]);
  }
  for (const [date,time] of [['2026-11-01','1:30AM'],['2026-03-08','2:30AM']]) {
    assert.deepEqual(alertOccurrences({...row,event_date:date,start_time:time},room,Date.parse(date)),[]);
  }
});
test('a fresh weekly read never creates an alert or calendar link without a published date',()=>{
  const dated={...row,is_recurring:true,last_scraped:new Date(now).toISOString()};
  assert.equal(alertOccurrences(dated,room,now,true).length,1);
  assert.deepEqual(alertOccurrences({...dated,last_scraped:'2026-09-01'},room,now,true),[]);
  for (const change of [{event_date:null},{event_date:'1970-01-01'},
    {flags:['pnm_recurring_projection']},{flags:{pnm_recurring_projection:true}}]) {
    const candidate={...dated,...change};
    assert.deepEqual(alertOccurrences(candidate,room,now,true),[]);
    assert.deepEqual(upcomingAlertMatches([candidate],rooms,now),[]);
    assert.equal(calendarLinkForMatch(candidate),null);
  }
});
test('preview aliases match digest semantics without crossing game families',()=>{
  assert.ok(!alertGameMatches(['PLO'],'PLO8'));
  assert.ok(alertGameMatches(['Omaha Hi-Lo'],'PLO8'));
  assert.ok(alertGameMatches(['Stud'],'Stud8'));
  assert.ok(!alertGameMatches(['NLH'],null));
  assert.ok(!alertGameMatches(['Mixed'],'Other'));
});
