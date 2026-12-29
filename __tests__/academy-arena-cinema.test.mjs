import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { seating } from '../scripts/academy-video/arenaCamera.mjs';
import { direction } from '../scripts/academy-video/direction.mjs';
import { exposure } from '../scripts/academy-video/exposure.mjs';
import { CLUB_ARENA_SEAT_LAYOUTS } from '../src/lib/training/clubArenaTableGeometry.mjs';

test('every directed seating cue uses an Arena layout with a single dealer and real positions',()=>{
  let n=0;
  for(const [topic,row] of Object.entries(exposure)){
    for(let page=0;page<row.length;page++){
      const shot=direction(topic,page);
      if(!shot.table)continue;
      n++;
      for(let i=0;i<8;i++)for(const p of [0,.25,.5,.99]){
        const cue=shot.table(i,p,8);
        if(!cue)continue;
        const {seats,active}=seating(cue);
        assert.equal(new Set(seats).size,CLUB_ARENA_SEAT_LAYOUTS[seats.length]?.length,shot.name);
        assert.equal(seats.filter(x=>x.startsWith('BTN')).length,1,shot.name);
        assert.ok(active.every(x=>seats.includes(x)),shot.name);
        assert.equal(seats.indexOf(cue.labels[0]),(Math.round(cue.turn)%seats.length+seats.length)%seats.length);
      }
    }
  }
  assert.ok(n>50);
});

test('seat-only shots use the actual Arena renderer without suggesting cards are already dealt',()=>{
  const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const academy='src/components/training/academy/';
  for(const file of [academy+'LessonCanvas.jsx',academy+'PageFilm.jsx','scripts/academy-video/arenaTake.jsx']){
    assert.match(read(file),/<AcademySeatView\b/);
  }
  assert.match(read(academy+'AcademySeatView.jsx'),/<SandboxPokerTable readOnly diagramOnly positionsOnly/);
  assert.match(read('src/components/sandbox/SandboxPokerTable.jsx'),/!positionsOnly && !seat.folded/);
  assert.doesNotMatch(read('scripts/academy-video/lighting.mjs'),/shot\.table|const cloth=/);
  assert.doesNotMatch(read(academy+'filmStudio.mjs'),/mesh\(pad,/);
});

test('gold highlights stay behind the deal and reverse seeks reproduce the same frame',async()=>{
  const {bullion}=await import('../scripts/academy-video/filigree.mjs');
  const resources=[];
  const world=new T.Scene();
  const animate=bullion({world,own:r=>{resources.push(r);return r},gold:new T.MeshBasicMaterial(),lights:null},
    direction('meet-the-cards',0),{speed:.17});
  const metal=world.children[0];
  animate(3,1,0);
  const snap=metal.instanceMatrix.array.slice();
  for(let j=14;j<snap.length;j+=16)assert.ok(snap[j]<-.7);
  animate(9,1,0);
  assert.notDeepEqual(metal.instanceMatrix.array,snap);
  animate(3,1,0);
  assert.deepEqual(metal.instanceMatrix.array,snap);
  metal.material.dispose();
  resources.forEach(r=>r.dispose());
});

test('overlapping exports isolate their video tracks and publish receipts atomically',()=>{
  const renderer=fs.readFileSync(new URL('../scripts/academy-video/renderMasters.mjs',import.meta.url),'utf8');
  assert.match(renderer,/const scratch=base\+'\.'\+process\.pid/);
  assert.match(renderer,/const video=scratch\+'\.h264'/);
  assert.match(renderer,/const mp4=scratch\+'\.tmp\.mp4'/);
  assert.match(renderer,/await fs\.rename\(mp4,[\s\S]+await fs\.rename\(scratch\+'\.receipt',result\)/);
  assert.doesNotMatch(renderer,/writeFile\(result,/);
});

test('same voice with changed cue timing or art must not reuse its old export',async()=>{
  const { masterIdentity, reusableMaster }=await import('../scripts/academy-video/masterIdentity.mjs');
  const item={topic:'meet-the-cards',index:1,lang:'es',page:{title:'A'},timings:[[250,1230],[1700,2400]]};
  const id=(input,art='table')=>masterIdentity(input,'edition',art,'angle','same-voice');
  assert.equal(id(item),id(structuredClone(item)));
  assert.notEqual(id(item),id({...item,timings:[[250,1100],[1600,2400]]}));
  assert.notEqual(id(item),id(item,'new-art'));
  assert.notEqual(id(item),id({...item,page:{title:'B'}}));
  assert.equal(await reusableMaster('.', {file:'../file.mp4',size:1,identity:id(item)},id(item)),false);
});

test('list numbers introduce their headings without merging numeric answers or pot totals',async()=>{
  const {prepareCaptions,captionPages}=await import('../scripts/academy-video/readerCaptions.mjs');
  const beats=['3.','El Lastre Del Rake:','31.','El bote crece.'].map((text,i)=>({text,start:i}));
  const item={page:{kind:'teaching'}};
  assert.ok(prepareCaptions(beats,item,4));
  assert.deepEqual(beats[0].captionPages,['3. El Lastre Del Rake:']);
  assert.equal(beats[2].captionPages,undefined);
  assert.deepEqual(beats.map(b=>b.start),[0,1,2,3]);
  const options=[{text:'2.'},{text:'Next:'}];
  assert.equal(prepareCaptions(options,{page:{kind:'check'}},2),false);
  const long='Los asientos que actúan antes del botón incluyen el cutoff y las ciegas. '.repeat(8).trim();
  const pages=captionPages(long);
  assert.ok(pages.length>1&&pages.every(p=>p.length<=150));
  assert.equal(pages.join(' '),long);
});

test('comfortable-table lights the named group, then the cutoff and then both blinds',()=>{
  const shot=direction('comfortable-table',6);
  const lit=i=>{
    const cue=shot.table(i,.5,9);
    return cue.lit.map(s=>cue.labels[s]);
  };
  assert.deepEqual(lit(6),['CO','BTN','SB']);
  assert.deepEqual(lit(7),['CO','BTN']);
  assert.deepEqual(lit(8),['SB','BB']);
});

test('nickname captions change on the five matching card cuts',async()=>{
  const {prepareCaptions}=await import('../scripts/academy-video/readerCaptions.mjs');
  const {blocking}=await import('../scripts/academy-video/direction.mjs');
  const item={topic:'read-a-hand-name',index:7,lang:'es',page:{kind:'teaching'}};
  const beats=['Apodos','Por ejemplo','los ases son cohetes, los reyes son vaqueros, las reinas son damas, as-rey y 7-2.']
    .map((text,start)=>({text,start,cards:[]}));
  prepareCaptions(beats,item,12);
  const take=blocking(direction(item.topic,item.index),beats,12);
  const names=['los ases','los reyes','las reinas','as-rey','7-2'];
  const cards=['AsAd','KcKh','QsQh','AcKs','7d2c'];
  assert.equal(beats[2].captionCuts.length,names.length);
  for(const [i,cut] of beats[2].captionCuts.entries()){
    assert.ok(beats[2].captionPages[i].startsWith(names[i]));
    const frame=take.frame(2+(cut+.08)*10);
    assert.deepEqual(new Set(frame.cards.keys()),new Set(cards[i].match(/../g)));
  }
});
