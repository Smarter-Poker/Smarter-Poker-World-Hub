import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import ts from 'typescript';
import React from 'react';
import renderer from 'react-test-renderer';
import * as ops from '../src/lib/poker-near-me/venueIntegrityOperations.js';
import { syncVenueIntegrityState, buildVenueIntegrityStateRows } from '../src/lib/poker-near-me/venueIntegrityState.js';

const require = createRequire(import.meta.url);

function compile(path, modules) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const out = {};
  new Function('exports', 'require', outputText)(out, key => {
    if (key === 'react' || key === 'react/jsx-runtime') return require(key);
    const name = key.split('/').pop();
    if (!modules[name]) throw new Error('Unexpected dependency ' + name);
    return modules[name];
  });
  return out.default;
}

// Exercise the actual PostgREST query encoder without touching the live DB.
test('coverage totals and pages share active, source, and indexed predicates before pagination', async () => {
  const queries = [];
  const db = createClient('https://fixture.invalid', 'fixture', { global: { fetch: async (url, opts) => {
    queries.push({ params: new URL(url).searchParams, method: opts.method });
    return new Response('[]', { headers: { 'content-range': '*/120' } });
  } } });
  for (const status of ['hours', 'logo', 'unmapped', 'feed', 'photo', 'duplicate', 'all']) {
    await ops.venueSignalQuery(db, status, 'venue_id', true);
    await ops.venueSignalQuery(db, status).order('venue_id').range(100,199);
    const [count, page] = queries.splice(0);
    assert.equal(count.method, 'HEAD');
    assert.equal(page.params.get('offset'), '100');
    assert.equal(page.params.get('active'), 'eq.true');
    for (const [key, value] of count.params) assert.equal(page.params.get(key), value);
    if (status === 'all') assert.equal(page.params.get('primary_issue'), 'not.is.null');
    else assert.equal(page.params.has('primary_issue'), false);
    if (status === 'feed') assert.equal(page.params.get('scrape_status'), 'eq.error');
    if (status === 'unmapped') assert.equal(page.params.get('mappable'), 'eq.false');
    if (status === 'photo') assert.equal(page.params.get('missing_fields'), 'cs.{artwork}');
    if (status === 'duplicate') assert.equal(page.params.get('issue_types'), 'cs.{duplicate}');
    if (status === 'hours' || status === 'logo') {
      assert.match(page.params.get('select'), /poker_venues!inner/);
      const fields = status === 'hours' ? ['hours','hours_weekday','hours_weekend'] : ['logo_url'];
      const filter = fields.map(field => 'or(' + field + '.is.null,' + field + '.eq."")').join(',');
      assert.equal(page.params.get('poker_venues.or'), '(and(' + filter + '))');
    }
  }
});

test('a cover photo is not a logo, weekend hours count, and secondary duplicates remain reachable', () => {
  const row = { primary_issue: 'conflict', issue_types: ['conflict','duplicate'], scrape_status: 'error', mappable: false };
  const detail = ops.signalDetails(row, { cover_photo_url: '/photo.jpg', hours_weekend: 'Open' }, 'duplicate');
  assert.equal(detail.issue_type, 'duplicate');
  assert.deepEqual(detail.issue_types, ['conflict','duplicate','feed','unmapped','logo']);
  assert.deepEqual(ops.signalDetails({}, { logo_url:'/logo.webp' }, 'hours').issue_types, ['hours']);
  assert.deepEqual(row.issue_types, ['conflict','duplicate']);
});

test('targeted identity changes refresh former and current peers without touching unrelated records', async () => {
  const rows = ['Current', 'Old', 'Current', 'Unrelated'].map((name, i) => ({
    id:i+1, name, city:'Reno', state:'NV', latitude:39.52, longitude:-119.81,
  }));
  const writes = [];
  const db = { from(table) {
    const query = {
      select(){ return query; }, order(){ return query; },
      overlaps(field, values) {
        assert.equal(field,'related_ids');
        assert.deepEqual(values,[1]);
        return query;
      },
      range(){return {data:table === 'poker_venues' ? rows : [{venue_id:2}]};},
      upsert(records){writes.push(...records);return {};},
    };
    return query;
  } };
  const result = await syncVenueIntegrityState(db, { venueIds: [1] });
  assert.equal(result.synced_rows,3);
  assert.deepEqual(writes.map(r=>[r.venue_id,r.related_ids]), [[1,[3]],[2,[]],[3,[1]]]);
  const [retired,future] = buildVenueIntegrityStateRows([
    {...rows[0],canonical_venue_id:3},
    {...rows[1],last_verified_at:'2032-01-01T00:00:00Z'},
  ], Date.parse('2026-12-28'));
  assert.equal(retired.active,false);
  assert.ok(future.issue_types.includes('stale'));
});

test('a committed venue write is never reported as failed when rebuilding the index fails', async () => {
  let commits = 0;
  const db = {
    from() { const q = {select:()=>q,eq:()=>q,maybeSingle:()=>({data:{role:'admin'}})}; return q; },
    async rpc(name) { assert.equal(name, 'retire_duplicate_poker_venue'); commits++;return { data: {ok:true} }; },
  };
  const handler = compile('pages/api/admin/venue-integrity.js', {
    'adminSecondFactor.js':{withAdminSecondFactor:f=>f}, supabaseServerClient:{createClient:()=>db},
    serverAuth:{getServerUserWithFallback:async()=>({user:{id:'admin'}})},mfaGate:{requireMfaEnrolled:async()=>({ok:true})},
    apiRateLimit:{applyRateLimit:()=>true,LIMITS:{}},'pacedRouteBudget.mjs':{},apiErrorHandler:{},
    venueIntegrityServer:{},venueIntegrityState:{syncVenueIntegrityState:async()=>{throw new Error('offline');}},
    'venueIntegrityOperations.js':ops,locationPages:{invalidatePokerVenueLocationCache:()=>{}},
  });
  const res = {setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;}};
  await handler({method:'POST',body:{action:'retire_duplicate',id:2,canonical_venue_id:3,
    expected_revision:'2026-12-28T12:01:23Z',reason:'Confirmed source identity'}},res);
  assert.equal(commits,1);
  assert.equal(res.code,200);
  assert.equal(res.body.index_current,false);
  assert.equal(res.body.success,true);
});

test('real admin queue ignores late responses, resets filters, and distinguishes failure from zero matches', async () => {
  const requests = [];
  const Page = compile('pages/admin/venue-integrity.js', {
    head:{ default:()=>null },'VenueIntegrityConsole.module.css':{default:{}},authUtils:{},
    adminClientFetch:{ adminFetch: url => new Promise(resolve=>requests.push({url,resolve})) },
    'pacedRouteBudget.mjs':{ pacedTimeout:(_,cb)=>{cb();return undefined;} },
  });
  let tree;
  const press = text => renderer.act(async()=>{
    const button = tree.root.findAllByType('button').find(node=>node.findAllByType('small').some(label=>label.children[0]===text)||node.children.includes(text));
    assert.ok(button,text);
    button.props.onClick();
  });
  const finish = (index,name,ok=true) => renderer.act(async()=>{
    requests[index].resolve({response:{ok,json:async()=>ok?{summary:{input:8,logo:1},issues:[{name,id:1,issue_type:'logo',issue_types:['logo']}]}
      :{error:'Queue Unavailable'}}});
  });
  try {
    await renderer.act(async()=>{tree=renderer.create(React.createElement(Page));});
    await press('Missing Hours');
    await press('Missing Logo');
    assert.match(requests[1].url,/status=hours/);
    assert.match(requests[2].url,/status=logo/);
    await finish(2,'Newer');
    await finish(1,'Older');
    await finish(0,'Oldest');
    assert.match(JSON.stringify(tree.toJSON()), /Newer/);
    assert.doesNotMatch(JSON.stringify(tree.toJSON()), /Older|Oldest/);
    await press('Missing Phone');
    await press('Duplicate Rows');
    assert.match(requests[3].url,/status=phone/);
    assert.match(requests[4].url,/status=duplicate/);
    assert.doesNotMatch(requests[4].url,/phone/);
    await finish(4,'',false);
    assert.match(JSON.stringify(tree.toJSON()),/Queue Unavailable/);
    assert.doesNotMatch(JSON.stringify(tree.toJSON()),/Newer|No Matching Venues/);
  } finally { await renderer.act(async()=>tree?.unmount()); }
});

test('admin GET filters before page two, includes rooms without a primary issue and counts cross-page duplicate pairs once', async () => {
  const requests = [];
  let signedIn = false;
  const db = createClient('https://fixture.invalid', 'fixture', {global:{fetch: async(url,opts) => {
    const {pathname,searchParams:q}=new URL(url);
    requests.push(q);
    let rows=[], count=0;
    if (pathname.endsWith('/profiles')) rows=[{role:'admin'}];
    if (pathname.endsWith('/venue_location_integrity_state')) {
      if (opts.method==='HEAD') {
        count=q.get('issue_types')==='cs.{duplicate}'?502:q.get('poker_venues.or')?.includes('logo_url')?101:617;
      } else if (q.get('select')==='venue_id,related_ids') {
        const page=Number(q.get('offset'));
        rows=Array.from({length:page===0?500:2},(_,i)=>{
          const id=i+page+1;
          const paired=id===1?501:id===501?1:id===2?502:id===502?2:id%2?id+1:id-1;
          return {venue_id:id,related_ids:[paired]};
        });
      } else {
        rows=[{venue_id:201,issue_types:[],primary_issue:null}];
        count=101;
      }
    }
    if (pathname.endsWith('/poker_venues')) rows=[{id:201,name:'Second Page',logo_url:null,hours:'Open'}];
    return new Response(JSON.stringify(rows),{headers:{'content-range':'*/'+count,'content-type':'application/json'}});
  }}});
  const handler=compile('pages/api/admin/venue-integrity.js',{
    'adminSecondFactor.js':{withAdminSecondFactor:f=>f}, supabaseServerClient:{createClient:()=>db},
    serverAuth:{getServerUserWithFallback:async()=>({user:signedIn?{id:'admin'}:null})},
    mfaGate:{},apiRateLimit:{applyRateLimit:()=>true},'pacedRouteBudget.mjs':{VENUE_INTEGRITY_QUEUE:{limit:1}},
    apiErrorHandler:{},venueIntegrityServer:{},venueIntegrityState:{},'venueIntegrityOperations.js':ops,locationPages:{},
  });
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(body){this.body=body;}};
  const req={method:'GET',query:{page:'2',pageSize:'100',status:'logo',search:'Reno'}};
  await handler(req,res);
  assert.equal(res.code,401);
  assert.equal(requests.length,0);
  signedIn=true;
  await handler(req,res);
  assert.equal(res.code,200);
  assert.equal(res.headers['Cache-Control'],'private, no-store');
  assert.equal(res.body.pagination.total,101);
  assert.equal(res.body.summary.logo,101);
  assert.equal(res.body.summary.duplicate_groups,251);
  assert.equal(res.body.issues[0].issue_type,'logo');
  const page=requests.find(q=>q.get('offset')==='100');
  assert.match(page.get('poker_venues.or'),/logo_url/);
  assert.equal(page.get('search_vector'),'wfts(simple).Reno');
  assert.match(page.get('order'),/venue_id.asc$/);
});

test('integrity uses the newest real scrape across legacy and current writers without inventing a scrape on verification', () => {
  const recent = '2026-12-27T10:00:00.000Z';
  const rows = buildVenueIntegrityStateRows([
    { id: 1, last_scraped: recent, last_scraped_at: '2025-01-01' },
    { id: 2, last_scraped: 'invalid', last_scraped_at: '2030-01-01', last_verified_at: recent },
    { id: 3, last_scraped_at: '2030-01-01' },
  ], Date.parse('2026-12-29'));
  assert.deepEqual(rows.map(row => row.last_scraped_at), [recent, null, null]);
  assert.deepEqual(rows.map(row => row.issue_types.includes('stale')), [false, false, true]);
});
