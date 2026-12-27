import test from 'node:test';
import assert from 'node:assert/strict';
import { direction, blocking } from '../scripts/academy-video/direction.mjs';

const beats=Array.from({length:20},(_,start)=>({start,cards:[]}));
const testFrame=(page,t)=>blocking(direction('meet-the-cards',page),beats,20).frame(t).cards;
test('a five-card hand is extracted from seven, with a seven kicker',()=>{
  assert.deepEqual([...testFrame(4,1.8).keys()],['Ac','4d','Ah','Ks','Kd','7c','2s']);
  assert.deepEqual([...testFrame(4,2.8).keys()],['Ac','Ah','Ks','Kd','7c']);
  for(const t of [1.8,2.8,4.8,6.8])assert.equal(testFrame(7,t).size,7);
});
test('the deck shows the entire rank sequence then demonstrates the low ace',()=>{
  assert.equal(testFrame(1,2.9).size,13);
  assert.deepEqual([...testFrame(1,3.9).keys()],['Ac']);
  const wheel=testFrame(1,5.9);
  assert.equal(wheel.size,5);
  assert.ok(wheel.get('Ac')[0]<wheel.get('2c')[0]);
});
test('turn and river questions freeze before the card under discussion',()=>{
  for(const [idx,n] of [[9,4],[10,3]]){
    const shot=blocking(direction('follow-the-deal',idx),beats,20);
    for(const time of [1.8,2.9,4.6])assert.equal(shot.frame(time).cards.size,n);
  }
});
test('the uncalled bet ends with a fold, while the three-way example leaves two players',()=>{
  assert.deepEqual(direction('how-a-hand-is-won',3).hands(4,.8),[1,0,0]);
  assert.deepEqual(direction('how-a-hand-is-won',6).hands(2,.8),[1,0,1]);
});
test('the button and blinds change with the player count',()=>{
  const button=direction('find-button-and-blinds',3);
  assert.deepEqual(button.table(3).labels,['BTN / SB','BB']);
  assert.deepEqual(button.table(5).labels.slice(0,3),['BTN','SB','BB']);
});

test('one seat map at a time, including nine-handed and heads-up switches',()=>{
  const ring=direction('find-your-seat',5).table(4,.9);
  assert.deepEqual(ring.labels,['BTN','SB','BB','UTG','UTG+1','UTG+2','LJ','HJ','CO']);
  assert.deepEqual(ring.lit.map(i=>ring.labels[i]),['UTG+1','UTG+2','LJ']);
  const skip=direction('whose-turn-is-it',3);
  assert.deepEqual(skip.table(4,.9).lit,[2]);
  assert.deepEqual(skip.table(5,.9).labels,['BTN / SB','BB']);
  for (const count of [3,4]){
    const shot=direction('why-acting-last-helps',4);
    assert.deepEqual(shot.table(2,.1,count).lit,[0]);
    assert.deepEqual(shot.table(count-1,.9,count).lit,[1]);
  }
});

test('every page through chip handling has distinct direction and valid stage geometry',async()=>{
  const {ALL_LESSON_CONTENT}=await import('../src/content/academy/lessonsIndex.js');
  const {buildLessonReaderPages}=await import('../src/components/training/academy/lessonReaderPages.mjs');
  const {authoredKeyFor}=await import('../src/content/academy/activities/authoredKey.mjs');
  const names=new Set();
  for(const lesson of Object.values(ALL_LESSON_CONTENT)){
    const topic=authoredKeyFor(lesson.id);
    for(const index of buildLessonReaderPages(lesson).keys()){
      const shot=direction(topic,index);
      assert.ok(shot?.name,topic+' '+index);
      assert.ok(!names.has(shot.name),shot.name);
      names.add(shot.name);
      const scene=blocking(shot,beats,20);
      for(const code of scene.codes)assert.match(code,/^[2-9TJQKA][shdc]$/);
      for(const {start} of beats){
        for(const pose of scene.frame(start+.75).cards.values())assert.ok(pose.every(Number.isFinite),shot.name);
        const table=shot.table?.(start,.75,beats.length);
        if(table)assert.ok(table.lit.every(i=>table.labels[i]),shot.name);
      }
    }
    if(topic==='move-chips-clearly')break;
  }
  assert.equal(names.size,330);
});

test('calling 10 matches two 5 chips, raising to 20 requires four',()=>{
  const shot=direction('the-five-actions',8);
  for (const [beat,total] of [[1,20],[2,10],[3,20],[4,10]]){
    const [bet,response]=shot.rack(beat);
    assert.equal(bet[0]*bet[1],10);
    assert.equal(response[0]*response[1],total);
  }
});
test('the showdown example tables both hands when the board produces a tie',()=>{
  const sample=blocking(direction('show-for-the-pot',1),beats,20);
  assert.deepEqual(new Set(sample.frame(8.9).cards.keys()),new Set(['9d','8c','5h','Kd','2s','7s','6s','7h','6h']));
});

test('two opponents show separated hands beneath one common board',()=>{
  for(const [topic,page,at] of [
    ['break-a-tie',4,2],['where-an-ace-fits',9,1],['describe-the-board',7,3],
    ['show-for-the-pot',1,8],['show-for-the-pot',6,1],['move-chips-clearly',3,3]
  ]){
    const view=blocking(direction(topic,page),beats,20).frame(at+.99);
    const xs=[...view.cards.values()].filter(p=>p[1]<0).map(p=>p[0]).sort((a,b)=>a-b);
    assert.equal(xs.length,4,topic);
    assert.ok(xs[2]-xs[1]>xs[1]-xs[0]+.8,topic);
  }
});
