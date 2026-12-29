// Flag underage, transfer group, roster export, my data (2026-12-18).
import assert from 'node:assert/strict';
import { readManageConsole } from './helpers/home-game-manage-source.mjs';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { csvCell, exportRoster, fileName, flagUnderage, myDataExport, rowsToCsv, transferCandidates, transferGroup } from '../src/lib/home-games/hostTools.mjs';

const db = (data = null) => { const calls = []; return { calls, rpc: async (n, a) => { calls.push([n, a]); return { data, error: null }; } }; };

test('each tool calls its RPC with the contract parameters', async () => {
  let d = db(); await flagUnderage(d, { group: 'g', user: 'u', note: ' looked young ' });
  assert.deepEqual(d.calls[0], ['hg_flag_underage', { p_group: 'g', p_user: 'u', p_note: 'looked young' }]);
  d = db(); await transferGroup(d, { group: 'g', to: 'u2' });
  assert.deepEqual(d.calls[0], ['hg_transfer_group', { p_group: 'g', p_to_user: 'u2' }]);
  d = db({ members: [{ name: 'Ann', games: 3 }] }); assert.equal(await exportRoster(d, 'g'), 'name,games\r\nAnn,3\r\n');
  assert.deepEqual(d.calls[0], ['hg_host_roster_export', { p_group: 'g' }]);
  await assert.rejects(exportRoster(db({ people: [] }), 'g'), /Unreadable/, 'an unknown shape is never an empty file');
  // 2026-12-22: the download also carries the player's saved searches, read
  // through their own function. A list this cannot read is an error.
  const answers = { hg_my_data_export: { groups: [] }, hg_my_saved_searches: { searches: [{ id: 's1', name: 'Friday Nearby',
    value: { search: '', sortBy: 'default', filters: { radius: 25 }, prefs: {} }, seen: ['x'], alerts: true, hasLocation: true, alertedAt: null }] } };
  d = { calls: [], rpc: async (n, a) => { d.calls.push([n, a]); return { data: answers[n], error: null }; } };
  const exported = JSON.parse(await myDataExport(d));
  assert.deepEqual(exported.groups, []);
  assert.deepEqual(exported.savedSearches, [{ name: 'Friday Nearby', search: answers.hg_my_saved_searches.searches[0].value,
    alerts: true, approximateLocationStored: true, lastAlertAt: null }]);
  assert.deepEqual(d.calls, [['hg_my_data_export', undefined], ['hg_my_saved_searches', undefined]]);
  await assert.rejects(myDataExport(db({ groups: [] })), /Unreadable Saved Searches/, 'the export never silently leaves the searches out');
});

test('a spreadsheet never runs a cell as a formula', () => {
  for (const evil of ['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']) assert.ok(csvCell(evil).replace(/^"/, '').startsWith("'"), evil);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(rowsToCsv([]), '');
});

test('only approved co-hosts can receive a group, never the owner', () => {
  const members = [
    { user_id: 'o', role: 'owner', status: 'approved' },
    { user_id: 'c', role: 'admin', status: 'approved' },
    { user_id: 'p', role: 'admin', status: 'pending' },
    { user_id: 'h', role: 'member', can_host: true, status: 'approved' },
    { user_id: 'b', role: 'admin', status: 'approved', banned_at: '2026-01-01' },
    { user_id: 'm', role: 'member', status: 'approved' },
  ];
  assert.deepEqual(transferCandidates(members, 'o').map((m) => m.user_id), ['c', 'h']);
});

test('files get a safe dated name', () => {
  assert.equal(fileName('Friday Night Game!', 'csv', new Date('2026-12-18T00:00:00Z')), 'friday-night-game-2026-12-18.csv');
});

test('the tools are wired where hosts and players find them', () => {
  const manage = readManageConsole();
  assert.match(manage, /<ExportRoster groupId=\{id\}/);
  assert.match(manage, /const ownerActions=!!currentUserId && current\.id===id && isGroupOwner && editable && !draft && current.owner_id===currentUserId/);
  assert.match(manage, /\{ownerActions && <div id="transfer-group"><TransferGroup /);
  assert.match(manage, /flagGroupId=\{isGroupStaff \? id : undefined\}/);
  assert.match(manage, /!isPending && !isHost && flagGroupId && member\.user_id && <FlagUnderage/);
  assert.match(readFileSync(new URL('../pages/hub/my-poker-nights.js', import.meta.url), 'utf8'), /<MyHomeGamesData\/>/);
});

import { campaignCaption, campaignProfile, sizes, verifyCampaign } from '../src/lib/home-games/promotion.mjs';

const profileUrl='https://smarter.poker/hub/home-games/friday';
const beforeGame=Date.parse('2027-04-03T18:00:00Z');
const profile=()=>({success:true,data:{
  page:{slug:'friday',city:'Oak Lawn',state:'IL',cover_url:'https://untrusted.invalid/door.jpeg'},
  group:{id:'room',name:'Friday Night',default_game_type:'PLO',default_stakes:'1/2',
    invite_code:'NEVER',description:'NEVER',street_address:'88 Main Street',latitude:41.731257,contact_phone:'3125550100'},
  host:{display_name:'NEVER'},posts:[{content:'NEVER'}],
  upcoming_games:[{id:'event1',title:'NEVER',status:'confirmed',game_type:'NLH',stakes:'2/5',
    scheduled_date:'2027-04-03',start_time:'19:00:00',timezone:'America/Chicago',address:'88 Main Street'}],
}});

test('artwork and captions disclose only a public room, general area and confirmed time in room time',()=>{
  const body=profile();
  const details=campaignProfile(body,'room',profileUrl,beforeGame);
  assert.deepEqual(Object.keys(details).sort(),['area','format','name','url','when']);
  assert.equal(details.name,'Friday Night');
  assert.equal(details.area,'Oak Lawn, IL');
  assert.equal(details.format,'NLH · 2/5');
  assert.match(details.when,/Apr 3, 2027.*7:00.*PM CDT/);
  const caption=campaignCaption(details);
  assert.match(caption,/Contact The Host Directly For The Address/);
  assert.ok(caption.endsWith(profileUrl));
  assert.doesNotMatch(caption,/NEVER|Main|312555|41\.731|jpeg|untrusted/);
  assert.deepEqual(sizes,{Story:[1080,1920],Flyer:[1200,1500],Post:[1080,1080],Badge:[1600,1600]});
});

test('promotion rejects foreign, private, suspended and unsafe profiles rather than exporting their text',()=>{
  for (const patch of [{is_private:true},{is_active:false},{id:'other'},{name:'12 North Main Road'},{name:'Gate PIN 1234'},
    {name:'House Fee'},{name:'Call (312) 555-0100'},{name:'Host@Example.org'},{name:'Club\n41.7322,-88.2334'}]) {
    const body=profile();
    Object.assign(body.data.group,patch);
    assert.equal(campaignProfile(body,'room',profileUrl,beforeGame),null);
  }
  for (const patch of [{slug:'other'},{is_public:false},{home_listing:{paused:true}}]) {
    const body=profile();
    Object.assign(body.data.page,patch);
    assert.equal(campaignProfile(body,'room',profileUrl,beforeGame),null);
  }
  for (const url of [profileUrl+'?invite=NEVER',profileUrl+'#arrival','https://example.org/hub/home-games/friday',profileUrl+'/../room'])
    assert.equal(campaignProfile(profile(),'room',url,beforeGame),null);
  const body=profile();
  body.data.page.city='42 Main Street';
  body.data.upcoming_games[0].stakes='Door Code 1111';
  const details=campaignProfile(body,'room',profileUrl,beforeGame);
  assert.equal(details.area,'IL');
  assert.equal(details.format,'NLH');
});

test('missing confirmation or timezone, invalid clock and started dates do not invent a public schedule',()=>{
  for (const patch of [{status:'scheduled'},{status:'cancelled'},{status:'in_progress'},{timezone:null},{timezone:'Unknown'},
    {start_time:null},{scheduled_date:'2026-01-01'},{scheduled_date:'2027-03-14',start_time:'02:30:00'}]){
    const body=profile();
    Object.assign(body.data.upcoming_games[0],patch);
    const info=campaignProfile(body,'room',profileUrl,beforeGame);
    assert.equal(info.when,'');
    assert.equal(info.format,'1/2 · PLO');
  }
});

test('an export repeats the anonymous read, refusing a paused or aborted request',async()=>{
  const original=globalThis.fetch;
  const controller=new AbortController();
  const body=profile();
  const calls=[];
  try {
    globalThis.fetch=async (path,options)=>{
      calls.push({path,...options});
      return {ok:true,json:async()=>body};
    };
    assert.equal((await verifyCampaign('room',profileUrl,controller.signal)).name,'Friday Night');
    body.data.group.is_private=true;
    assert.equal(await verifyCampaign('room',profileUrl,controller.signal),null);
    assert.equal(calls.length,2);
    for (const call of calls) assert.deepEqual(call,{path:'/api/public/home-games/friday?preview=1',
      credentials:'omit',cache:'no-store',signal:controller.signal});
    controller.abort();
    body.data.group.is_private=false;
    assert.equal(await verifyCampaign('room',profileUrl,controller.signal),null);
  } finally {globalThis.fetch=original;}
});
