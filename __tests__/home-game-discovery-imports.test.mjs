import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourceInput, publicFilters, publicImports, requestInput } from '../src/lib/home-games/importServer.mjs';
import { problems } from './home-game-migrations-meet-the-applier-laws.law.test.mjs';
import { liveNames } from './home-game-migrations-pass-the-live-table-guard.law.test.mjs';
import { lintMigration } from '../scripts/ci/migration-security-lint.mjs';

const id='11111111-1111-4111-8111-111111111111';
const source={city:'Amarillo',state:'TX',country:'US',timezone:'America/Chicago',url:'https://example.org/feed',permission:'Partner feed rights',authorized:true,format:'json'};
test('only curated feeds can enter the registry',()=>{
  assert.equal(sourceInput({...source,enabled:true,created_by:'fake'},id).created_by,id);
  for(const invalid of [{city:'111 Maple Street'},{authorized:false},{timezone:'nil'},{permission:''},{url:'http://example.org'},{url:'https://example.org/?token=private'}]){
    assert.equal(sourceInput({...source,...invalid},id),null);
  }
});
test('search and request parameters cannot control ownership, approval or arbitrary filters',()=>{
  for(const bad of [{city:'%'},{id:'*'},{state:['TX']},{offset:'-1'},{limit:'51'}]) assert.equal(publicFilters(bad),null);
  const input={id,action:'claim',reason:'  I own this group  ',reporter_id:'fake',resolved_by:id,group_id:id};
  assert.deepEqual(requestInput(input,id),{listing_id:id,action:'claim',reason:'I own this group',reporter_id:id,group_id:id});
  assert.equal(requestInput({...input,action:'report'},id),null);
  assert.equal(requestInput({...input,reason:'short'},id),null);
});
test('public discovery requires publication, enabled source and freshness and strips private fields',async()=>{
  const calls=[];
  const db=new Proxy({}, {get(_,k){return (...args)=>{
    calls.push([k,...args]);
    return k==='range'?{data:[{id,permission:'private',url:'private',pnm_game_sources:{enabled:true},reviewed_by:id},{}]}:db;
  };}});
  const result=await publicImports(db,publicFilters({id,limit:'1'}),new Date(0));
  assert.equal(result.hasMore,true);
  assert.deepEqual(JSON.parse(JSON.stringify(result.listings)),[{id}]);
  assert.deepEqual(calls.slice(2,6),[['eq','status','published'],['eq','pnm_game_sources.enabled',true],['gt','expires_at','1970-01-01T00:00:00.000Z'],['eq','id',id]]);
});
test('discovery migration safety and live table boundaries',()=>{
  for(const file of ['20261230175335_pnm_game_request_routing','20261230175814_pnm_game_discovery','20261230180500_pnm_game_history_metrics','20261230180334_pnm_game_metro_search']){
    const sql=readFileSync(new URL('../supabase/migrations/'+file+'.sql',import.meta.url),'utf8');
    assert.deepEqual(problems(sql),[]);
    assert.deepEqual(lintMigration(sql),[]);
    if(!file.endsWith('routing')) assert.deepEqual(liveNames(sql).named,[]);
  }
});
