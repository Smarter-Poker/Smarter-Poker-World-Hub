import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HELP_TOPICS, diagnose, DISCOVERY_INACTIVE_DAYS } from '../src/lib/home-games/hostHelp.mjs';

const g = 'group-1';
const game = { id: 'e1', title: 'Friday Game', max_players: 9, address_visible_to: 'rsvp' };

test('the seven questions are asked in the brief order', () => {
  assert.deepEqual(HELP_TOPICS.map((t) => t.id), ['alert', 'reserve', 'listing', 'seats', 'address', 'stream', 'handoff']);
  for (const t of HELP_TOPICS) assert.match(t.title, /^(Why|How) /);
});

test('alerts: unread report is unknown, nothing sent, muted host, held pushes, all accepted', () => {
  assert.equal(diagnose('alert', { groupId: g }).status, 'unknown');
  assert.equal(diagnose('alert', { groupId: g, report: [] }).fix.label, 'Message Everyone');
  assert.match(diagnose('alert', { groupId: g, report: [{ created: 3 }], hostMuted: ['rsvp'] }).finding, /Mute 1 Alert Type/);
  const held = diagnose('alert', { groupId: g, report: [{ created: 5, skipped: 2, unconfirmed: 1 }], hostMuted: [] });
  assert.equal(held.status, 'action'); assert.match(held.finding, /2 Held .* 1 Without A Phone Push/);
  assert.equal(diagnose('alert', { groupId: g, report: [{ created: 5 }], hostMuted: [] }).status, 'ok');
});

test('reservations: no game, tables unknown, no open table, full, open', () => {
  assert.equal(diagnose('reserve', { groupId: g }).fix.label, 'Schedule A Game');
  assert.equal(diagnose('reserve', { groupId: g, game }).status, 'unknown');
  assert.equal(diagnose('reserve', { groupId: g, game, openTables: 0 }).fix.label, 'Manage Seating');
  assert.equal(diagnose('reserve', { groupId: g, game, openTables: 1, counts: { yes: 9, max: 9 } }).fix.label, 'Open Second Table');
  const open = diagnose('reserve', { groupId: g, game, openTables: 2, counts: { yes: 4, max: 9 } });
  assert.equal(open.status, 'ok'); assert.match(open.finding, /2 Tables Are Open · 5 Seats Left/);
});

test('listing: co-host cannot read it, private, paused, inactive, listed', () => {
  assert.match(diagnose('listing', { groupId: g, owner: false }).finding, /Only The Owner/);
  assert.equal(diagnose('listing', { groupId: g, owner: true, listing: { private: true } }).status, 'action');
  assert.match(diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: false } }).finding, /Paused/);
  const stale = diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: true, fresh: false } });
  assert.match(stale.finding, new RegExp(DISCOVERY_INACTIVE_DAYS + ' Days'));
  assert.equal(DISCOVERY_INACTIVE_DAYS, 45, 'matches hg_listing: 45 days');
  assert.equal(diagnose('listing', { groupId: g, owner: true, listing: { private: false, listed: true, fresh: true } }).status, 'ok');
});

test('seats, address, streaming and hand-off', () => {
  assert.equal(diagnose('seats', { groupId: g, game, openTables: 0 }).status, 'action');
  assert.equal(diagnose('seats', { groupId: g, game, openTables: 1 }).status, 'ok');
  for (const rule of ['all','approved','rsvp',null]) {
    const result = diagnose('address', { groupId:g, game:{...game,address_visible_to:rule} });
    assert.equal(result.status,'ok');
    assert.match(result.finding,/Contact You Directly/);
  }
  assert.equal(diagnose('stream', { groupId: g, staff: false }).status, 'action');
  assert.equal(diagnose('stream', { groupId: g, staff: true }).fix.href, '/room-live?group=group-1');
  assert.equal(diagnose('handoff', { groupId: g, owner: false }).status, 'action');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: 0 }).status, 'action');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: null }).status, 'unknown');
  assert.equal(diagnose('handoff', { groupId: g, owner: true, coHosts: 2 }).status, 'ok');
});

test('every fix is a link inside this group or the room camera, and no answer is blank', () => {
  for (const t of HELP_TOPICS) for (const facts of [{}, { groupId: g, owner: true, staff: true, game, openTables: 1, report: [], listing: { private: false, listed: true, fresh: true }, coHosts: 1 }]) {
    const d = diagnose(t.id, facts);
    assert.ok(['ok', 'action', 'unknown'].includes(d.status));
    assert.ok(d.finding.length > 10);
    if (d.fix) assert.match(d.fix.href, /^\/(hub\/commander\/home-games\/|room-live\?group=)/);
  }
});

test('GameDesk shows Help And Troubleshooting to staff with the manage page data', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /\{canManage&&<HostHelp groupId=\{groupId\} row=\{row\} gameId=\{gameId\} events=\{events\} members=\{members\}\/>\}/);
  const manage = readFileSync(new URL('../pages/hub/commander/home-games/[id]/manage.js', import.meta.url), 'utf8');
  assert.match(manage, /<GameDesk manage key=\{id\+currentUserId\} groupId=\{id\} userId=\{currentUserId\} events=\{events\} members=\{members\}/);
  const help = readFileSync(new URL('../src/components/home-games/HostHelp.jsx', import.meta.url), 'utf8');
  assert.match(help, /<summary>Help And Troubleshooting<\/summary>/);
  assert.match(help, /diagnose\(t\.id,facts\)/);
});

import { hostTopics } from '../src/lib/home-games/hostHelp.mjs';
test('host help uses current controls and distinguishes a closed event from a full table',()=>{
  assert.deepEqual(hostTopics('Why is my listing not visible?').map(t=>t.id),['listing']);
  assert.ok(hostTopics('How do I transfer ownership?').some(t=>t.id==='handoff'));
  assert.equal(hostTopics('unrecognized question').length,0);
  assert.equal(diagnose('handoff',{groupId:g, owner:true, coHosts:2}).fix.href,'/hub/commander/home-games/group-1/manage?tab=settings#transfer-group');
  assert.equal(diagnose('reserve',{groupId:g,game:{...game,rsvp_closed:true},openTables:1}).status,'action');
  assert.match(diagnose('listing',{groupId:g,listing:{listed:true,fresh:false}}).fix.href,/tab=settings&action=announce/);
});
