import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isListedRoom } from '../src/lib/poker-near-me/listedRooms.mjs';

// Exercise the real handlers with deterministic database outcomes. No credentials,
// network requests or live records are needed for failures and suppressed rooms.
async function request(path, replies) {
  const source = readFileSync(new URL('../pages/api/' + path, import.meta.url), 'utf8');
  const statements = [];
  const db = {
    from(table) {
      const statement = { table, filters: [] };
      statements.push(statement);
      return {
        select(fields, options) { statement.fields = fields; statement.count = !!options?.head; return this; },
        eq(field, value) { statement.filters.push([field, value]); return this; },
        in() { return this; }, gte() { return this; }, order() { return this; },
        range() { return this; }, or() { return this; }, maybeSingle() { return this; },
        limit(n) { statement.limit = n; return this; },
        then(resolve, reject) {
          const reply = statement.count ? { count:0 } : replies[table];
          if (reply instanceof Error) reject(reply);
          else resolve(reply || { data:[], error:null });
        },
      };
    },
  };
  const deps = {
    getSupabase: () => db, isListedRoom, console:{ warn() {} },
    applyCors:() => true, applyRateLimit:() => true, LIMITS:{read:{}},
    countedCaller:req => ({ request:req }), verifiedAccountId:() => null, CLUB_FLOOR_REFRESH:{},
    reportApiError:() => {}, sendServiceKeyMissing:() => false,
    isPublicCanonicalVenue:isListedRoom, redactPublicVenue:v => ({ ...v }),
    canonicalPublicUrl:v => v,
    readVenueTournamentRows:async () => ({ rows:[] }), orderDiscoverySchedules:v => v,
    fetchLiveClubFloorDetail:async () => ({ games:[{id:77}], summary:{tables_running:1} }),
    buildNameLookups:() => ({}), lookupPageName:() => null,
    sendJsonWithEtag:(_req,_res,body,cache) => ({ body,cache }),
  };
  const handler = new Function(...Object.keys(deps), 'return ' + source.slice(source.indexOf('export default async function handler') + 'export default '.length))(...Object.values(deps));
  const headers = {};
  const res = {
    setHeader(name,value) { headers[name] = value; },
    status(status) { this.code = status; return this; },
    json(body) { return {body, headers, code:this.code}; },
  };
  const response = await handler({ method:'GET', query:{id:'42',page_type:'venue',page_id:'42',limit:'5'} },res);
  return { ...response, statements };
}

const venue = { id:42, is_active:true, is_suppressed:false, commander_enabled:true, venue_type:'casino' };
const promotion = {id:8, name:'Room Offer', venue_id:42, promotion_type:'special'};
const failure = {error:{message:'private diagnostic'}};

test('the public venue differentiates an empty promotion list from failed data and still returns the floor', async () => {
  for (const reply of [failure,new Error('private diagnostic'),{data:null},{data:[]},{data:[promotion]}]) {
    const {body,code,headers,statements} = await request('public/venue/[id].js',{
      poker_venues:{data:venue},commander_promotions:reply,
    });
    assert.equal(code,200);
    assert.equal(body.data.promotions_unavailable,!Array.isArray(reply.data));
    assert.equal(body.data.live_games[0].id,77);
    assert.equal(body.data.promotions.length,reply.data?.length || 0);
    assert.doesNotMatch(JSON.stringify(body),/private diagnostic/);
    assert.match(headers['Cache-Control'],/no-store/);
    const query = statements.find(s => s.table === 'commander_promotions');
    assert.equal(query.limit,5);
    assert.deepEqual(query.filters,[['venue_id','42'],['is_active',true]]);
  }
});

test('visibility errors, nonpublic rooms and unverified registrations never expose Commander offers', async () => {
  for (const reply of [failure,{data:null}, {data:[{...venue,is_suppressed:true}]},
    {data:[{...venue,venue_type:'home_game'}]},{data:[{...venue,is_sandbox:true}]},
    {data:[{...venue,source:'self_registration',data_quality:'unverified'}]},{data:[venue]}]) {
    const {body,cache,statements} = await request('poker/promotions.js',{
      poker_venues:reply, commander_promotions:{data:[promotion]},
    });
    assert.equal(body.promotions.length,reply.data?.[0] === venue ? 1 : 0);
    assert.equal(body.promotions_unavailable,!Array.isArray(reply.data));
    if (body.promotions_unavailable) assert.match(cache.cacheControl,/no-store/);
    assert.match(statements.find(s => s.table === 'poker_venues').fields,/venue_type, source, data_quality, is_sandbox/);
  }
});

test('a failed optional source preserves independently sourced promotions and prevents shared caching', async () => {
  for (const table of ['commander_high_hands','commander_progressive_jackpots','page_notifications','commander_promotions']) {
    const {body,cache} = await request('poker/promotions.js',{
      [table]:failure,page_activity:{data:[{id:1,page_id:42,page_type:'venue',content:'Public post'}]},
    });
    assert.equal(body.promotions_unavailable,true);
    assert.equal(body.promotions[0].content,'Public post');
    assert.match(cache.cacheControl,/no-store/);
    assert.equal(cache.skipEtag,true);
  }
});
