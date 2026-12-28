import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import React, { act } from 'react';
import renderer from 'react-test-renderer';

const file = 'src/components/ui/PwaUpdatePill.jsx';
const js = ts.transpileModule(readFileSync(file,'utf8'), {fileName:file, compilerOptions:{
  jsx:ts.JsxEmit.React, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS,
}}).outputText;
const minute = 60000;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function open(clock, storage, path='/hub/poker-near-me/lobby') {
  const router = {asPath:path, pathname:path};
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  const win = {localStorage:storage,location:{reload(){clock.reloads++;}}};
  const out = {};
  let seed, tree;
  const deps = {react:React,'next/router':{useRouter:()=>router}};
  Function('exports','require','React','window','document','navigator','fetch','Date','process','setTimeout','clearTimeout',js)(
    out,k=>deps[k],React,win,doc,{locks:{request:async (_,fn)=>fn()}},
    async ()=>({ok:true,json:async()=>({commitSha:clock.sha})}),
    {now:()=>clock.now},{env:{NODE_ENV:'production'}},fn=>{seed=fn;},()=>{});
  const render = () => React.createElement(out.default);
  await act(async()=>{ tree=renderer.create(render()); });
  await act(async()=>{seed();});
  return {
    visible:()=>tree.toJSON()!==null,
    resume:async()=>act(async()=>{doc.dispatchEvent(new Event('visibilitychange'));}),
    navigate:async next=>act(async()=>{router.asPath=router.pathname=next;tree.update(render());}),
    click:async index=>act(async()=>{await tree.root.findAllByType('button')[index].props.onClick();}),
    close:async()=>act(async()=>{tree.unmount();}),
  };
}

test('one notice across releases, Nearby routes, tabs and restarts for two hours after dismissal', async()=>{
  const clock={now:1700000000000,sha:'original',reloads:0};
  const storage=new Map();
  const store={getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v)};
  const first=await open(clock,store);
  const second=await open(clock,store);
  clock.sha='next';clock.now+=5*minute;
  await first.resume();await second.resume();
  assert.ok(first.visible());assert.ok(!second.visible());
  clock.now+=10*minute;
  await first.click(1);
  assert.ok(!first.visible());
  await first.close();await second.close();
  const app=await open(clock,store);
  clock.sha='another';clock.now+=115*minute;
  await app.resume();assert.ok(!app.visible());
  clock.now+=5*minute;
  await app.resume();assert.ok(app.visible());
  await app.navigate('/hub/poker-near-me/map');
  assert.ok(!app.visible());
  clock.now+=5*minute;clock.sha='fourth';
  await app.resume();assert.ok(!app.visible());
  assert.equal(clock.reloads,0);
  clock.now+=115*minute;
  await app.resume();assert.ok(app.visible());
  await app.click(0);assert.equal(clock.reloads,1);
  await app.close();
});

test('no hidden or restricted-route prompt and blocked storage still limits interruptions',async()=>{
  const clock={now:1700000000000,sha:'a',reloads:0};
  const store={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  const app=await open(clock,store,'/auth/login');
  clock.sha='b';clock.now+=5*minute;
  await app.resume();assert.ok(!app.visible());
  await app.navigate('/hub/poker-near-me/lobby');
  clock.now+=5*minute;await app.resume();assert.ok(app.visible());
  await app.navigate('/hub/poker-near-me/alerts');
  clock.sha='c';clock.now+=10*minute;await app.resume();assert.ok(!app.visible());
  await app.close();
});
