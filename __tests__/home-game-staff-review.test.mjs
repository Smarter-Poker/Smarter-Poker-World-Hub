// Staff can see and answer everything the round three buttons create
// (2026-12-18). The age flag holds an account out of every new Home Game until
// staff answer; it first shipped with no screen that could.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { answerStaffReview, readStaffReview } from '../src/lib/home-games/staffReview.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const STAFF = id(99);

function fakeDb(tables, rpc = async () => ({ data: {}, error: null })) {
  return { rpc, from: (table) => {
    let rows = tables[table];
    const q = { select: () => q, order: () => q, limit: () => q,
      is: (c, v) => { if (Array.isArray(rows)) rows = rows.filter((r) => (r[c] ?? null) === v); return q; },
      in: (c, v) => { rows = rows.filter((r) => v.includes(r[c])); return q; },
      then: (ok, no) => Promise.resolve(Array.isArray(rows) ? { data: rows, error: null } : { data: null, error: rows }).then(ok, no) };
    return q;
  } };
}

test('open items only, emergencies first, with the names staff need and no address', async () => {
  const out = await readStaffReview(fakeDb({
    hg_safety_alerts: [
      { id: id(1), game_id: id(10), user_id: id(20), kind: 'other', note: 'Loud', created_at: '2026-12-18T01:00:00Z' },
      { id: id(2), game_id: id(10), user_id: id(21), kind: 'emergency', note: null, created_at: '2026-12-18T02:00:00Z' },
      { id: id(3), game_id: id(10), user_id: id(20), kind: 'unsafe', created_at: '2026-12-17T02:00:00Z', resolved_at: '2026-12-17T03:00:00Z' },
    ],
    hg_age_flags: [{ id: id(4), user_id: id(22), group_id: id(30), note: 'Looked 16', created_at: '2026-12-18T01:00:00Z' }],
    commander_home_games: [{ id: id(10), title: 'Friday', group_id: id(30), address: '12 Main St' }],
    commander_home_groups: [{ id: id(30), name: 'Lakeview' }],
    profiles: [{ id: id(20), display_name: 'Ann', username: 'ann' }, { id: id(21), username: 'bob' }],
  }));
  assert.deepEqual(out.safety.map((r) => [r.kind, r.player.name, r.game, r.group]), [['emergency', 'bob', 'Friday', 'Lakeview'], ['other', 'Ann', 'Friday', 'Lakeview']]);
  assert.deepEqual(out.ageFlags.map((r) => [r.player.name, r.group, r.note]), [['Account Removed', 'Lakeview', 'Looked 16']]);
  assert.doesNotMatch(JSON.stringify(out), /Main St/);
});

test('a failed read is an error, never an empty list', async () => {
  await assert.rejects(readStaffReview(fakeDb({ hg_safety_alerts: { message: 'down' }, hg_age_flags: [] })));
  assert.match(read('pages/hub/admin/home-game-operations.js'), /!review && <p role="alert"[^>]*>Safety Reports And Age Flags Are Unavailable/);
});

test('each answer calls its database function as the signed-in admin', async () => {
  const calls = [];
  const db = fakeDb({}, async (name, args) => { calls.push([name, args]); return { data: {}, error: null }; });
  assert.equal(await answerStaffReview(db, { safety: id(1) }, STAFF), 200);
  assert.equal(await answerStaffReview(db, { ageFlag: id(4), outcome: 'cleared' }, STAFF), 200);
  assert.equal(await answerStaffReview(db, { ageFlag: id(4), outcome: 'confirmed' }, STAFF), 200);
  assert.deepEqual(calls, [
    ['hg_resolve_safety_alert', { p_alert: id(1), p_staff: STAFF }],
    ['hg_review_age_flag', { p_flag: id(4), p_outcome: 'cleared', p_staff: STAFF }],
    ['hg_review_age_flag', { p_flag: id(4), p_outcome: 'confirmed', p_staff: STAFF }],
  ]);
  for (const [body, staff] of [[{}, STAFF], [{ ageFlag: id(4), outcome: 'maybe' }, STAFF], [{ safety: 'x' }, STAFF], [{ safety: id(1) }, true]]) assert.equal(await answerStaffReview(db, body, staff), 400);
  assert.equal(calls.length, 3, 'a malformed answer, or one with no admin account, never reaches the database');
  const refuse = (message) => fakeDb({}, async () => ({ data: null, error: { message } }));
  assert.equal(await answerStaffReview(refuse('FLAG_UNAVAILABLE'), { ageFlag: id(4), outcome: 'cleared' }, STAFF), 409);
  await assert.rejects(answerStaffReview(refuse('boom'), { safety: id(1) }, STAFF));
});

test('every hold or report a screen can create has a staff answer, from the page to the database', () => {
  const sql = read('supabase/migrations/20261218041100_home_game_round3.sql');
  const route = read('pages/api/admin/pnm-search-gaps.js');
  const page = read('pages/hub/admin/home-game-operations.js');
  const lib = read('src/lib/home-games/staffReview.mjs');
  for (const [creates, screen, answers, button] of [
    ['hg_flag_underage', 'src/lib/home-games/hostTools.mjs', 'hg_review_age_flag', 'Clear Player'],
    ['hg_safety_alert', 'src/lib/home-games/safety.mjs', 'hg_resolve_safety_alert', 'Mark Handled'],
  ]) {
    assert.ok(read(screen).includes(creates), creates + ' is called by a screen');
    assert.match(sql, new RegExp(`FUNCTION public\\.${answers}\\(`));
    assert.ok(lib.includes(`'${answers}'`), answers + ' has a caller');
    assert.ok(page.includes('>' + button + '<'), button + ' is on the staff page');
  }
  assert.match(route, /answerStaffReview\(adm,req\.body\.review,actor\)/);
  assert.match(route, /review\}/);
  assert.match(route, /export default withAdminSecondFactor\(handler\)/);
});

test('launch inventory scopes hosts by group and distinguishes upcoming dates, gaps and unreadable schedules',async()=>{
  const {inventoryFigures,launchInventory}=await import('../src/lib/home-games/staffReview.mjs');
  const room={id:'a',owner_id:'one',timezone:'America/Chicago',typical_day:'Friday',typical_time:'19:00'};
  const event={group_id:'a',scheduled_date:'2028-01-01',start_time:'19:00',host_id:'one',max_players:9,rsvp_yes:4};
  const staff={group_id:'a',user_id:'one',role:'owner',status:'approved'};
  const sample=partial=>inventoryFigures([room,{...room,id:'b',typical_day:null}],
    [event,{...event,host_id:'two',rsvp_yes:12},{...event,timezone:'invalid'},{...event,scheduled_date:'2025-01-01'}],
    [staff,{...staff,user_id:'two',banned_at:'2026-01-01'}],Date.parse('2027-01-01'),partial);
  assert.deepEqual(sample(false),{groups:2,upcoming:2,missing:1,invalid:1,duplicate:1,capacity:1,partial:false,empty:1,owners:1,coverage:1});
  for (const k of ['owners','coverage','empty']) assert.equal(sample(true)[k],null);
  const db={from(table){
    const q={select:()=>q,eq:()=>q,order:()=>q,in:()=>q,gte:()=>q,limit:async()=>({data:[{commander_home_groups:room,commander_home_games:event,commander_home_members:staff}[table]]})};
    return q;
  }};
  assert.equal((await launchInventory(db,Date.parse('2027-01-01'))).upcoming,1);
  await assert.rejects(launchInventory({from:()=>{throw Error('offline')}}));
});

test('large directories bound each staff and event lookup and report truncation',async()=>{
  const {launchInventory}=await import('../src/lib/home-games/staffReview.mjs');
  const rooms=Array.from({length:51},(_,i)=>({id:String(i)}));
  const requests=[];
  const db={from(table){
    const q={select:()=>q,eq:()=>q,order:()=>q,gte:()=>q,
      in:(field,values)=>{if(field==='group_id')requests.push([table,values]);return q;},
      limit:async()=>({data:table==='commander_home_groups'?rooms:[]})};
    return q;
  }};
  const report=await launchInventory(db);
  assert.equal(report.groups,50);
  assert.equal(report.partial,true);
  assert.equal(report.owners,null);
  assert.equal(report.empty,null);
  for(const table of ['commander_home_games','commander_home_members']){
    const batches=requests.filter(([name])=>name===table).map(([,ids])=>ids);
    assert.deepEqual(batches.map(ids=>ids.length),[25,25]);
    assert.deepEqual(batches.flat(),rooms.slice(0,50).map(r=>r.id));
  }
});
