import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getVenueOpenStatus, isVenueOpenAtMinutes, parseVenueHoursRange } from '../src/lib/poker-near-me/openNow.mjs';

// 2027-01-03 is a Sunday. Central standard time is UTC-6 for this week.
const room = hours => ({hours, timezone:'America/Chicago'});
const at = (day, minute) => new Date(Date.UTC(2027, 0, 3 + day, 6, minute));
function check(venue, day, minute, state) {
  const now = at(day, minute);
  const result = getVenueOpenStatus(venue, now);
  assert.equal(result.state, state, JSON.stringify({venue, day, minute}));
  assert.equal(isVenueOpenAtMinutes(venue, minute, at(day, 720)), ['open','open_24h','closing_soon'].includes(state));
  return result;
}

test('overnight belongs to the previous local day even when the new day is closed', () => {
  const venue = room('Sun-Mon Closed, Tue-Sat 12pm-2am');
  assert.equal(check(venue, 0, 119, 'closing_soon').closesAt, '2:00 AM');
  check(venue, 0, 120, 'closed');
  check(venue, 1, 119, 'closed');
  check(venue, 2, 119, 'closed');
  check(venue, 2, 719, 'closed');
  check(venue, 2, 720, 'open');
  check(venue, 2, 1439, 'open');
  check(venue, 3, 0, 'open');
  assert.equal(getVenueOpenStatus({...venue,timezone:'America/Los_Angeles'},at(0,120)).state,'open');
});

test('slash lists, wrapped weeks, midnight, minutes and 24-hour segments stay local to their days', () => {
  const club = room('Mon/Wed Closed, Tue 12pm-2am, Thu-Sun 12pm-3am');
  assert.equal(check(club, 1, 150, 'closing_soon').closesAt,'3:00 AM');
  check(club, 3, 150, 'closed');
  check(club, 4, 75, 'closed');
  check(club, 0, 810, 'open');
  const mixed = room('Sun-Thu 8am-3am, Fri-Sat 24 hours');
  assert.equal(check(mixed, 5, 350, 'open_24h').always,false);
  check(mixed, 0, 350, 'closed');
  assert.equal(check(room('24/7'), 0, 0, 'open_24h').always,true);
  const timed = room('Sun-Thu 10am-1:45am, Fri-Sat 10am-3:45am');
  check(timed,5,105,'closed');
  check(timed,6,224,'closing_soon');
  check(timed,6,225,'closed');
  check(room('Sun 12pm-12am, Mon/Wed 6pm-12am, Tue/Thu 11am-12am, Fri 12pm-2am, Sat 6pm-2am'),1,0,'closed');
});

test('bulk defaults, malformed, contradictory and unlisted days do not create hours', () => {
  for (const venue of [
    {timezone:'UTC',hours_weekday:'24/7'},
    {timezone:'UTC',hours_weekday:'10:00am - 2:00am',hours_weekend:'10:00am - 4:00am'},
    {hours:'Sun-Thu 6pm-2am, Fri-Sat 24 hours'},
    room('Sun 24 hours, Tue Closed'),
    room('Mon 5pm-6pm'),
    room('Mon 24 hours, Mon-Wed Closed'),
    room('Mon 9am-6pm, garbage'),
    room('Mon 24 hours except holidays'),
  ]) check(venue,1,720,'unknown');
  assert.equal(parseVenueHoursRange('Sun-Thu 8am-3am, Fri-Sat 24 hours'),null);
  check({...room('Mon 6pm-12am'),hours_weekday:'24/7'},1,720,'closed');
});

test('all verified migration labels resolve on every day and agree with the local-time search filter', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229054008_pnm_verified_room_hours.sql',import.meta.url),'utf8');
  const labels = new Set([...sql.matchAll(/\(\d+,\s*'[A-Z]{2}',\s*'[^']+',\s*'([^']+)'/g)].map(m=>m[1]));
  assert.ok(labels.size >= 16);
  for (const hours of labels) {
    for (let day=0;day<7;day++) {
      for (const minute of [60,810,1380]) {
        const venue = room(hours);
        const status = getVenueOpenStatus(venue,at(day,minute));
        assert.notEqual(status.state, 'unknown', hours);
        assert.equal(isVenueOpenAtMinutes(venue,minute,at(day,0)),status.state !== 'closed', hours);
      }
    }
  }
});

test('continuous weekend sessions cross midnight without inventing nightly closings', () => {
  const v = room('Mon-Wed 10am-6am, Thu 10am through Mon 6am');
  check(v,4,550,'closed');
  assert.equal(check(v,4,630,'open').closesAt,null);
  check(v,5,490,'open_24h');
  check(v,0,1439,'open_24h');
  assert.equal(check(v,1,330,'closing_soon').closesAt,'6:00 AM');
  check(v,1,360,'closed');
  check(v,1,600,'open');
  check(room('Thu 10am through Mon 6am, Fri Closed'),5,600,'unknown');
  const onRequest = room('Thu-Sat 10am-4am, Sun-Wed by request');
  check(onRequest,0,150,'open');
  check(onRequest,0,300,'unknown');
  check(onRequest,6,610,'open');
  check(room('Mon-Wed Closed, Thu-Sun 3pm until last card'),5,960,'unknown');
});

test('published hours remain readable, conditional play stays unknown and Texas sessions roll over', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229070515_pnm_first_party_poker_hours.sql',import.meta.url),'utf8');
  const hours = [...sql.matchAll(/'https?:\/\/[^']+', '([^']+)'\)/g)].map(m => m[1]);
  assert.equal(hours.length,30);
  for (const text of hours) {
    assert.ok(text.length <= 80);
    if (/subject to play|until late|closed Christmas/.test(text)) continue;
    const states = Array.from({length:7},(_,day)=>getVenueOpenStatus(room(text),at(day,1100)).state);
    assert.ok(states.some(state=>state !== 'unknown'),text);
  }
  const contacts = readFileSync(new URL('../supabase/migrations/20261229070835_pnm_texas_contact_evidence.sql',import.meta.url),'utf8');
  const canton = room(contacts.match(/v.id=2928 then '([^']+)'/)[1]);
  check(canton,1,20,'closing_soon');
  check(canton,1,60,'closed');
  check(canton,0,830,'closed');
  check(canton,0,840,'open');
  assert.doesNotMatch(contacts,/\b(?:last_verified_at|last_scraped|schedule_last_scraped_at|scrape_status|logo_url)\s*=/);
});

test('midnight starts and door times never imply an unverified daily closing time', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229082605_pnm_local_poker_desk_hours.sql',import.meta.url),'utf8');
  const hoursFor = id => room(sql.split('(' + id + ', ')[1].split('\n')[0].split("'").at(-2));
  check(hoursFor(2862),4,0,'open');
  check(hoursFor(2862),0,1350,'open_24h');
  check(hoursFor(2862),1,179,'closing_soon');
  check(hoursFor(2862),1,180,'closed');
  check(hoursFor(3032),0,210,'closing_soon');
  check(hoursFor(3032),1,90,'unknown');
  check(hoursFor(2870),0,121,'closed');
  for (const id of [2850,2953,3362,3078]) check(hoursFor(id),6,720,'unknown');
});

test('directory listings without days or closing times never assert open now', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229130000_pnm_reviewed_directory_hours.sql', import.meta.url), 'utf8');
  const records = [...sql.matchAll(/^    \((\d+), .*?, '([^']+)', '(operator|pokerlog)'\)/gm)];
  assert.equal(records.length, 74);
  assert.equal(new Set(records.map(m => m[1])).size, records.length);
  for (const [, , hours] of records) {
    assert.ok(hours.length <= 80);
    if (/confirm days|call for|until last/i.test(hours)) {
      for (let day = 0; day < 7; day++) check(room(hours), day, 1200, 'unknown');
    }
  }
  for (const guard of ['s.address=v.address', 's.site is not distinct from v.website',
    'v.is_claimed is false', 'v.commander_enabled is false', 'v.hours is null',
    'v.is_suppressed is false', 'v.retired_at is null', 'v.canonical_venue_id is null']) {
    assert.ok(sql.includes(guard), guard);
  }
});

test('poker starts, changing hosts and partial days cannot advertise an open room', () => {
  for (const listing of [
    'First tournaments Fri/Sat 2pm, Sun noon (confirm host and date)',
    'Operator lists poker nightly from 6pm (call to confirm)',
    'Most events 1pm-2am (confirm location and date)',
    'Thu/Fri from 5:30pm (confirm closing time)',
  ]) check(room(listing), 5, 1200, 'unknown');
  const listed = room('Wed/Fri 6pm-2am');
  check(listed, 5, 1200, 'open');
  check(listed, 6, 60, 'closing_soon');
  check(listed, 6, 1200, 'unknown');
});
