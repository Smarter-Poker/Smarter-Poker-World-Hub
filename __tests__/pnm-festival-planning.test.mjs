import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildItineraryIcs, detectItineraryConflicts } from '../src/lib/poker-near-me/tournamentValue.mjs';

const night = {id:1,event_name:'Night',start_date:'2026-12-31',start_time:'11:30 PM'};
const morning = {id:2,event_date:'2027-01-01',start_time:'03:29'};
const conflicts = (...rows) => detectItineraryConflicts(rows);

test('festival planning and download use the same half-open overnight block', () => {
  const result = conflicts(morning, night);
  assert.equal(result.conflictPairs.length, 1);
  assert.deepEqual([...result.conflictIds], ['1','2']);
  assert.equal(conflicts(night,{...morning,start_time:'03:30'}).hasConflicts,false);
  assert.equal(conflicts({...night,duration_minutes:60},morning).hasConflicts,false);
  const ics = buildItineraryIcs('Trip', [night]);
  assert.match(ics,/DTSTART:20261231T233000\r\nDTEND:20270101T033000/);
  assert.match(ics,/estimated/i);
});

test('festival planning compares venue instants across zones and the spring clock change', () => {
  const west = {...night,timezone:'America/Los_Angeles',duration_minutes:60};
  const east = {...morning,timezone:'America/New_York'};
  assert.equal(conflicts(west,east).hasConflicts,true);
  assert.equal(conflicts(west,{...east,start_time:'03:30'}).hasConflicts,false);
  assert.equal(conflicts(west,morning).hasConflicts,false);
  const spring = {...east,start_date:'2027-03-14',start_time:'01:30',duration_minutes:120};
  assert.match(buildItineraryIcs('Trip',[spring]),/DTSTART:20270314T063000Z\r\nDTEND:20270314T083000Z/);
});

test('unknown or ambiguous starts become date reminders, never confirmed clashes', () => {
  for (const row of [
    {...night,start_time:'TBD'},
    {...night,start_date:'2027-11-07',start_time:'01:30',timezone:'America/New_York'},
    {...night,start_date:'2027-03-14',start_time:'02:30',timezone:'America/New_York'},
  ]) {
    const result = conflicts(row,{...row,id:2,start_time:'12:00'});
    assert.equal(result.hasConflicts,false);
    assert.equal(result.untimedCount,1);
  }
  const ics = buildItineraryIcs('Trip',[{...night,start_time:''}]);
  assert.match(ics,/DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics,/TRANSP:TRANSPARENT/);
});

test('impossible dates and cancelled rows do not reserve calendar time or create conflicts', () => {
  for (const bad of [{start_date:'2026-02-30'},{status:'cancelled'},{flags:{canceled:true}},{is_active:false},{flags:['pnm_recurring_projection']}]) {
    const row = {...night,...bad};
    assert.equal(conflicts(night,row).hasConflicts,false);
    assert.doesNotMatch(buildItineraryIcs('Trip',[row]),/BEGIN:VEVENT/);
  }
});

test('download retains venue currency and escapes calendar text', () => {
  const ics = buildItineraryIcs('Trip',[{...night,buy_in:500,event_name:'Deep Stack\rEND:VEVENT'}],'EUR');
  assert.match(ics,/Buy-In: €500/);
  assert.match(ics,/SUMMARY:Deep Stack\\nEND:VEVENT/);
});

test('festival component renders selected overnight conflicts, removes cancelled buy-ins and disables empty download', async () => {
  const { createRequire } = await import('node:module');
  const { readFileSync } = await import('node:fs');
  const file = new URL('../src/components/poker-near-me/FestivalItineraryBuilder.jsx', import.meta.url);
  const require = createRequire(file);
  const ts = require('typescript');
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop:true },
  }).outputText;
  const exports = {};
  new Function('require','exports',code)(require,exports);
  const events = [{...night,buy_in:100},{...morning,buy_in:200},{...night,id:3,status:'cancelled',buy_in:500}];
  const render = selectedIds => renderToStaticMarkup(React.createElement(exports.default, {events, selectedIds, currency:'EUR'}));
  const plan = render([1,2,3]);
  assert.match(plan,/1 Possible Schedule Conflict/);
  assert.match(plan,/Budget: €300/);
  assert.match(plan,/2026-12-31 · Night Overlaps 2027-01-01/);
  assert.match(plan,/1 Unavailable Or Undated Pick/);
  assert.match(render([3]), /<button[^>]+disabled[^>]*>Download Itinerary/);
});
