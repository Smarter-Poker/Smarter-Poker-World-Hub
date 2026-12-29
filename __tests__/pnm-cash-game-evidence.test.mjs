import test from 'node:test';
import assert from 'node:assert/strict';
import { cashRoomView } from '../src/lib/poker-near-me/cashGameView.mjs';
import { fetchCommanderLiveBridge } from '../src/lib/poker-near-me/commanderBridge.mjs';
import {
  buildLiveCashGameEntry, buildVenueDirectoryIdentityIndex, findVenueDirectoryEntry,
  liveCashGameEntrySignature, buildLiveCashGameIndex, findLiveCashGameEntry, expireCachedLiveCashGameEntry,
} from '../src/lib/poker-near-me/liveCashGameData.js';

const now = Date.parse('2026-12-28T18:00:00Z');
const fresh = new Date(now - 60000).toISOString();
const nlh = {
  game: '1/3 NLH', source:'commander', scraped_at:fresh, tables_running:2,
  open_seats:1, players_waiting:0, buyin:'$100-$500',
};
const mixed = {games:[
  {...nlh, game:'2/5 PLO8', tables_running:0, players_waiting:5},
  {...nlh, game:'2/5 Pot Limit Omaha Hi', tables_running:4, is_simulated:true},
  {...nlh, game:'3/6 LHE', source:'pokeratlas', runs:'Thursday'},
  nlh,
]};
const view = (filters, room = mixed) => cashRoomView(room, filters, now);

test('cash filters intersect on the same row and only matched games contribute to totals', () => {
  assert.equal(view({variant:'NLH', stakes:'2/5'}), null);
  assert.equal(view({variant:'NLH', stakes:'100/500'}), null);
  assert.equal(view({variant:'PLO8', status:'running'}), null);
  assert.equal(view({variant:'PLO', status:'interest'}), null);
  assert.equal(view({gameType:'nlh',variant:'LHE'}), null);
  assert.equal(view({gameType:'none'}), null);
  assert.equal(view({variant:'NLH'}, {games:[{game:'1/3'}]}), null);
  const room = view({status:'running', stakes:'1/3'});
  assert.equal(room.totalTables, 2);
  assert.equal(room.totalWait, 0);
  assert.equal(room.walkIn, true);
  assert.equal(room.games[0].facts.buyin, '$100-$500');
  assert.equal(view({status:'interest'}).totalWait, 5);
  assert.equal(view({status:'interest'})._isLive, false);
  assert.equal(view({status:'seats'}).games.length, 1);
  assert.equal(view({status:'estimated'}).games[0].facts.seats, null);
  assert.equal(view({status:'listed'}).games[0].facts.schedule, 'Thursday');
  assert.equal(view({status:'listed'}).totalTables, null);
});

test('stale, future, unverified, invalid and catalog observations cannot claim seats or activity', () => {
  for (const change of [
    {is_stale:true}, {scraped_at:new Date(now-10800001).toISOString()},
    {scraped_at:new Date(now+60000).toISOString()}, {scraped_at:'invalid'},
    {observation_kind:'unknown'}, {source:'pokeratlas', observation_kind:'observed'},
    {tables_running:-1}, {tables_running:null}, {tables_running:1.5}, {live_count_known:false},
  ]) {
    const room = view({}, {games:[{...nlh,...change}]});
    assert.equal(room.walkIn, false);
    assert.equal(room._isLive, false);
    assert.equal(room.totalTables, null);
    assert.equal(room.games[0].open_seats, null);
  }
});

test('unknown queues and estimated or stale games never inherit room-wide live claims', () => {
  const unknown = {...nlh, players_waiting:null};
  const entry = buildLiveCashGameEntry({games:[unknown, {...nlh,is_stale:true}], tables_running_total:4});
  assert.equal(entry.players_waiting, null);
  assert.equal(entry.tables_running, 2);
  assert.equal(view({}, entry).walkIn, false);
  const cached = expireCachedLiveCashGameEntry({...entry,last_updated:fresh},now,1000);
  assert.equal(cached.games[0].open_seats,null);
  assert.equal(cached.games[0].players_waiting,null);
  assert.notEqual(liveCashGameEntrySignature(entry),
    liveCashGameEntrySignature(buildLiveCashGameEntry({games:[{...unknown,open_seats:0}, {...nlh,is_stale:true}]})));
  assert.equal(buildLiveCashGameEntry({data_mode:'live',games:[{...nlh,is_simulated:true}]}).data_mode,'estimated');
});

test('authoritative room IDs and state boundaries beat same-name guesses', () => {
  const index = buildVenueDirectoryIdentityIndex([{name:'River Club', id:5,state:'IL'}]);
  assert.equal(findVenueDirectoryEntry({venue_id:5},index).id,5);
  assert.equal(findVenueDirectoryEntry({venue_id:6,venue_name:'River Club'},index),null);
  assert.equal(findVenueDirectoryEntry({state:'TX',venue_name:'River Club'},index),null);
  const reverse = buildLiveCashGameIndex({venues:[{venue_id:5,venue_name:'River Club',state:'IL',games:[nlh]}]});
  assert.equal(findLiveCashGameEntry({id:6,name:'River Club'},reverse),null);
  assert.equal(findLiveCashGameEntry({id:5,name:'New Name'},reverse).tables_running,2);
});

async function bridge(capacity, failure, capped = false) {
  const table = {id:1,venue_id:5, table_number:2,game_type:'NLH', stakes:'1/3', max_seats:capacity};
  const rows = {
    commander_tables:[table], commander_table_sessions:[{venue_id:5,table_number:2,player_name:'Player'}],
    commander_waitlist:capped ? Array(1000).fill(table) : [],
    poker_venues:[{id:5,name:'River Club',is_active:true}],
  };
  const client = {from(name) {
    const query = new Proxy({}, {get: (_,key) => key === 'then'
      ? resolve => resolve(name === failure ? {error:{message:'unavailable'}} : {data:rows[name] || []})
      : () => query});
    return query;
  }};
  return fetchCommanderLiveBridge(client, {nowMs:now,venueId:5});
}

test('Commander requires known capacity and successful, uncapped reads to infer walk-ins', async () => {
  const normal = await bridge(8);
  assert.equal(normal.commanderVenues[0].games[0].open_seats, 7);
  assert.equal(view({}, normal.commanderVenues[0]).walkIn, true);
  assert.equal((await bridge(null)).commanderVenues[0].games[0].open_seats, null);
  for (const result of [await bridge(8,'commander_waitlist'), await bridge(8,null,true)]) {
    assert.equal(result.degraded, true);
    assert.equal(result.commanderVenues[0].games[0].players_waiting,null);
    assert.equal(result.commanderVenues[0].games[0].estimated_wait_minutes,null);
    assert.equal(view({},result.commanderVenues[0]).walkIn,false);
  }
  assert.deepEqual((await bridge(8,'commander_table_sessions')).commanderVenues, []);
});
