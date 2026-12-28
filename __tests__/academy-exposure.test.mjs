import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {direction,reelKeys} from '../scripts/academy-video/direction.mjs';
import {exposure,exposureFor} from '../scripts/academy-video/exposure.mjs';
import {filigree} from '../scripts/academy-video/filigree.mjs';

test('every published scene has a deliberate exposure and lens, including demos and limits',()=>{
  const root=new URL('../public/academy/films/',import.meta.url);
  const lengths=Object.fromEntries(fs.readdirSync(root).filter(f=>f.endsWith('.json')).map(file=>
    [file.slice(0,-5),JSON.parse(fs.readFileSync(new URL(file,root))).length]));
  lengths.supplement=reelKeys.length;
  lengths.limits=JSON.parse(fs.readFileSync(new URL('../src/content/academy/limitsFilms.json',import.meta.url))).length;
  assert.deepEqual(Object.keys(exposure).sort(),Object.keys(lengths).sort());
  let total=0;
  for(const [topic,n] of Object.entries(lengths)){
    assert.equal(exposure[topic].length,n,topic);
    for(let i=0;i<n;i++){
      const shot=direction(topic,i);
      assert.ok(shot.name&&shot.lens.length===3&&shot.lens.every(Number.isFinite),topic+'/'+i);
      assert.ok(exposureFor(topic,i).arc>0);
      total++;
    }
    assert.throws(()=>exposureFor(topic,n),/Missing exposure/);
  }
  assert.equal(total,1450);
});

test('all camera rigs can seek backward to the exact same lighting and geometry',()=>{
  for(const code of new Set(Object.values(exposure).join(''))){
    const [topic,line]=Object.entries(exposure).find(([,line])=>line.includes(code));
    const i=line.indexOf(code);
    const world=new T.Scene();
    const resources=new Set();
    function own(x){resources.add(x);return x}
    const draw=filigree({world,own,gold:own(new T.MeshStandardMaterial()),silver:own(new T.MeshStandardMaterial()),lights:own(new T.Texture())},direction(topic,i),exposureFor(topic,i));
    const at=(t,burst,shine)=>{
      draw(t,burst,shine);
      world.updateMatrixWorld(true);
      const values=[];
      world.traverse(node=>{
        values.push(...node.matrixWorld.elements);
        if(node.isLight)values.push(node.intensity);
        if(node.isMesh)assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));
      });
      assert.ok(values.every(Number.isFinite));
      return values;
    };
    const original=at(.25,.33,.94);
    assert.notDeepEqual(original,at(11,1,0));
    assert.deepEqual(original,at(.25,.33,.94));
    for(const r of resources)r.dispose();
  }
});
