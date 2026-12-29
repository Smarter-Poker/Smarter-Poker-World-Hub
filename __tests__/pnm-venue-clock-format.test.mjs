import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeLateRegWindow, findNextStartingTournament, matchesTournamentFormat, registrationLabel } from '../src/lib/poker-near-me/tournamentValue.mjs';
import { computeLateRegStatus } from '../src/lib/poker-near-me/tournamentIntelligence.mjs';

const venue = { venue_timezone:'America/Chicago', event_date:'2026-12-14', start_time:'11:30 PM' };
const afterMidnight = new Date('2026-12-15T06:15:00Z');
const status = (input, now = afterMidnight) => describeLateRegWindow({...venue,...input},null,now);

test('a dated registration window crosses midnight once and expires at its actual boundary', () => {
  const t = { late_registration:'1 hour 30 minutes' };
  assert.equal(status(t).minutesRemaining,45);
  assert.equal(status(t).closesAt,'2026-12-15T07:00:00.000Z');
  assert.equal(status(t,new Date('2026-12-15T06:59:59Z')).minutesRemaining,1);
  assert.equal(status(t,new Date('2026-12-15T07:00:00Z')).label,null);
  assert.equal(status({...t,event_date:'2026-12-15'}).status,'upcoming');
  assert.equal(status({...t,event_date:'2026-12-16'}).label,null);
  assert.equal(status({...t,event_date:null,day_of_week:'Monday'}).minutesRemaining,45);
  assert.equal(status({...t,event_date:null,day_of_week:'Wednesday'}).label,null);
});

test('registration never assumes missing levels, missing zone, cancellation or a negated duration', () => {
  const t = {late_registration:'Level 6'};
  for (const obj of [t,{late_registration:'No late registration 60m'},{late_registration:'90m',status:'CANCELLED'},
    {late_registration:'90m',late_reg_open:false},{late_registration:'90m',venue_timezone:null},
    {late_registration:'90m',event_date:null},{late_registration:'90m',venue_timezone:'invalid'},
    {late_registration:'90m',start_time:'23:45:72'}]) {
    assert.equal(status(obj).label,null);
  }
  const est=status({...t,level_duration_minutes:20});
  assert.equal(est.minutesRemaining,75);
  assert.match(registrationLabel(est),/^Est\./);
  assert.equal(computeLateRegStatus({...venue,...t},afterMidnight),null);
  assert.equal(computeLateRegStatus({...venue,...t,level_duration_minutes:20},afterMidnight).minutesRemaining,75);
});

test('DST gaps and repeated starts are suppressed and the banner uses elapsed minutes across the spring jump', () => {
  const spring = new Date('2026-03-08T07:30:00Z');
  const t = {...venue,event_date:'2026-03-08',start_time:'03:30'};
  assert.equal(status({...t,start_time:'02:30'},spring).label,null);
  assert.equal(status({event_date:'2026-11-01',start_time:'01:30'},new Date('2026-11-01T05:40:00Z')).label,null);
  assert.equal(status(t,spring).minutesRemaining,60);
  assert.equal(findNextStartingTournament([t],null,spring).minutesRemaining,60);
  assert.equal(findNextStartingTournament([{...t,status:'completed'}],null,spring),null);
});

test('published tournament formats compose and never infer re-entry from a prohibition', () => {
  const t={tournament_name:'Mystery Bounty Deep-Stack Turbo Satellite', format:'No Re-Entry'};
  for (const name of ['bounty','mystery','deepstack','turbo','satellite','freezeout']) assert.ok(matchesTournamentFormat(t,name));
  assert.equal(matchesTournamentFormat(t,'reentry'),false);
  assert.ok(matchesTournamentFormat({rebuy_addon:'Unlimited Re-Entries'},'reentry'));
  assert.equal(matchesTournamentFormat({tournament_name:'PKO'},'mystery'),false);
  assert.equal(matchesTournamentFormat({level_duration_minutes:10},'turbo'),false);
});

test('daily filter reruns on the same clock as the cards, and both panels apply format before pagination', () => {
  const page=readFileSync('pages/hub/daily-tournaments.js','utf8');
  assert.match(page,/describeLateRegWindow\(t, t.timezone, viewerNow\)/);
  assert.match(page,/lateRegOpenOnly, viewerNow, smartSearchParsed/);
  assert.match(page,/nextQuery\.format = formatFilter/);
  for (const source of [page,readFileSync('src/components/poker-near-me/DailyTournamentsTabPanel.jsx','utf8')]) {
    assert.match(source,/<TournamentFormatSelect /);
    assert.match(source,/filter\(t => matchesTournamentFormat\(t, formatFilter\)\)/);
    assert.match(source,/setFormatFilter\('all'\)/);
  }
});
