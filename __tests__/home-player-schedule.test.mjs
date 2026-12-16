import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarFile,playerSchedule} from '../src/lib/home-games/playerSchedule.mjs';
const game={id:'1',title:'Friday, Poker',status:'scheduled',scheduled_date:'2026-12-18',start_time:'21:00:00',end_time:'01:00:00',timezone:'America/Chicago',my_rsvp:'yes',address:'PRIVATE'};
test('room time, cross-midnight conflict, ignored cancellations and no false endpoint conflict',()=>{
  const slots=playerSchedule([game,{...game,id:'2',status:'cancelled'}, {...game,id:'3',scheduled_date:'2026-12-19',start_time:'00:00',end_time:'01:00'}, {...game,id:'4',scheduled_date:'2026-12-19',start_time:'01:00',end_time:null}]);
  assert.deepEqual(slots.map(s=>s.conflict),[true,true,false]);
  const file=calendarFile(slots[0]);
  assert.match(file,/DTSTART:20261219T030000Z/);
  assert.match(file,/DTEND:20261219T070000Z/);
  assert.ok(!file.includes('PRIVATE'));
});
test('never exports invalid local times or injects calendar fields',()=>{
  const [missing]=playerSchedule([{...game,scheduled_date:'2026-03-08',start_time:'02:30'}]);
  assert.equal(calendarFile(missing),null);
  const [safe]=playerSchedule([{...game,title:'Hi\r\nLOCATION:private'}]);
  assert.ok(!calendarFile(safe).includes('\r\nLOCATION:'));
});
