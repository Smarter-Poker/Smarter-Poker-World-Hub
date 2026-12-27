import test from 'node:test';
import assert from 'node:assert/strict';
import { direction, readingCards, blocking } from '../scripts/academy-video/direction.mjs';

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

test('every page across both courses has distinct direction and valid stage geometry',async()=>{
  const {ALL_LESSON_CONTENT}=await import('../src/content/academy/lessonsIndex.js');
  const {buildLessonReaderPages}=await import('../src/components/training/academy/lessonReaderPages.mjs');
  const {authoredKeyFor}=await import('../src/content/academy/activities/authoredKey.mjs');
  const names=new Set();
  const {COURSE2_LESSON_CONTENT}=await import('../src/content/academy/course2/course2Lessons.mjs');
  for(const lesson of [...Object.values(ALL_LESSON_CONTENT),...Object.values(COURSE2_LESSON_CONTENT)]){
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
  }
  assert.equal(names.size,1357);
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

test('hand charts have disjoint tiers and the stated opening combinations',()=>{
  const combinations=cells=>cells.reduce((sum,key)=>sum+(key.endsWith('s')?4:key.endsWith('o')?12:6),0);
  const tiers=[5,6,7,8,9].map(i=>direction('compare-starting-hands',i).chart(0,0));
  assert.equal(new Set(tiers.flat()).size,169);
  assert.equal(tiers.flat().length,169);
  assert.deepEqual(tiers.map(combinations),[40,90,148,204,844]);
  for(const [topic,i,beat,total] of [
    ['open-early-position',3,0,200],['open-early-position',4,2,152],
    ['open-middle-position',2,5,288],['open-late-position',3,0,374],
    ['open-late-position',4,0,590]
  ]){
    const range=direction(topic,i).chart(beat,0);
    assert.equal(new Set(range).size,range.length);
    assert.equal(combinations(range),total);
    for(const key of range)assert.ok(tiers.flat().includes(key));
  }
});
test('the nine on the board is the highest kicker for ace-five',()=>{
  const duel=blocking(direction('second-best-pair',9),beats,20);
  const cards=duel.frame(3.9).cards;
  assert.equal(cards.size,9);
  assert.ok(cards.get('9c')[3]>cards.get('8d')[3]);
  assert.ok(cards.get('Kh')[3]>cards.get('5d')[3]);
});
test('the four straights with nine-eight become only two with nine-six',()=>{
  const cut=blocking(direction('connected-cards',7),beats,20);
  for(const [p,required] of [[.1,'QJT98'],[.15,'JT798'],[.24,'T7698'],[.32,'76598'],[.6,'T8796'],[.71,'87596']]){
    assert.equal([...cut.frame(1+p).cards.keys()].map(c=>c[0]).sort().join(''),required.split('').sort().join(''));
  }
});
test('the chart tracks different Spanish and English narration lengths',()=>{
  const english=readingCards({beats:Array.from({length:6},()=>({}))},'open-late-position',4,'en');
  const spanish=readingCards({beats:Array.from({length:7},()=>({}))},'open-late-position',4,'es');
  assert.match(english.beats[5].text,/87o$/);
  assert.match(spanish.beats[6].text,/87o$/);
});

test('flush and straight overlap counts exactly once in the combo draw',()=>{
  const shot=blocking(direction('count-helpful-cards',5),beats,20);
  const cards=t=>[...shot.frame(t).cards.keys()];
  const flush=cards(2.28),straight=cards(2.85);
  assert.equal(flush.length,9);
  assert.ok(flush.every(c=>c[1]==='s'));
  assert.equal(straight.length,6);
  assert.ok(straight.every(c=>/^[5T][hdc]$/.test(c)));
  assert.equal(new Set([...flush,...straight]).size,15);
  assert.deepEqual(cards(3.85).sort(),['5s','Ts']);
});
test('the dirty straight outs against ace-five of spades are excluded',()=>{
  const shot=blocking(direction('count-helpful-cards',7),beats,20);
  assert.deepEqual([...shot.frame(3.85).cards.keys()].sort(),['8c','8d','8h','Kc','Kd','Kh']);
});
test('pot odds examples include the matching call and distinguish future chips',()=>{
  for(const [page,beat,total,call] of [[2,3,5,1],[3,2,4,1],[3,4,7,2],[4,2,3,1],[6,4,166,33],[8,3,200,50]]){
    const values=direction('price-of-a-call',page).rack(beat).map(([n,v])=>n*v);
    assert.equal(values.reduce((a,b)=>a+b),total);
    assert.equal(values.slice(page===6?-2:-1).reduce((a,b)=>a+b),call);
  }
  assert.ok(9/46*166<33);
  assert.ok(9/46*169>33);
});

test('each draw comparison shows the correct hand in both languages on both streets',()=>{
  const shot=direction('estimate-a-draw',1);
  for(const lang of ['en','es']){
    const plan=readingCards({beats:beats.map(b=>({...b}))},'estimate-a-draw',1,lang);
    const frame=blocking(shot,plan.beats,20).frame;
    for(const start of [6,11]){
      for(const [offset,pair] of ['AhKh','8c7d','8c5d','7c7d'].entries()){
        const view=frame(start+offset+.8);
        assert.deepEqual([...view.cards.keys()].sort(),((start===6?'9h6h2s':'9h6h2sKd')+pair).match(/../g).sort());
        assert.match(view.beat.text,[/Color|Flush/,/abierta|Open-ended/,/interna|Gutshot/,/Set/][offset]);
      }
    }
  }
});

test('value callers trail ace king and the pure bluff question asks about breaking even',async()=>{
  const {AUTHORED_ACTIVITIES:a}=await import('../src/content/academy/activities/authored-phase-4.mjs');
  for(const lang of ['en','es']){
    const value=a['bet-with-a-purpose'][2][lang];
    assert.deepEqual(value.scenario.board,['Kd','8s','3c']);
    assert.deepEqual(value.scenario.heroCards,['Ah','Kc']);
    assert.match(value.prompt,/K-J .*K-10/);
    assert.doesNotMatch(value.prompt,/8-8/);
    const bluff=a['small-flop-bet'][3][lang];
    assert.match(bluff.prompt,/breaks even|ni ganas ni pierdes/);
    assert.equal(bluff.options.find(o=>o.id===bluff.answer).label,'25%');
  }
  const film=direction('small-flop-bet',1);
  assert.deepEqual([.1,.6,.9].map(p=>film.rack(2,p)[1].reduce((a,b)=>a*b)),[10,15,30]);
});

test('pot growth includes a matching call on every bet and compares the checked flop',()=>{
  const shot=direction('build-a-pot',2);
  const pot=(i,p)=>shot.rack(i,p).reduce((sum,[count,value])=>sum+count*value,0);
  assert.deepEqual([pot(1,0),pot(2,0),pot(2,.4),pot(2,.8),pot(3,.9),pot(4,0),pot(5,.95)],[6,14,34,84,84,6,34]);
});

test('the missed eight-seven draw plays king high in both languages',async()=>{
  const {AUTHORED_ACTIVITIES:a}=await import('../src/content/academy/activities/authored-phase-4.mjs');
  for(const lang of ['en','es']){
    const hand=a['bluff-candidate'][0][lang];
    assert.deepEqual(hand.scenario.heroCards,['8c','7d']);
    assert.deepEqual(hand.scenario.board,['Ks','6c','5h','2d','Qh']);
    assert.match(hand.options.find(o=>o.id===hand.answer).label,/King-high|Rey alto/);
  }
});
test('a blank for most hands gives pocket deuces a set',()=>{
  const shot=blocking(direction('read-the-turn-card',2),beats,20);
  assert.deepEqual([...shot.frame(2.92).cards.keys()],['Ks','9d','5h','2c','2d','2s']);
});
test('the royal flush plays for both hands and the river price includes the call once',()=>{
  const shot=blocking(direction('decide-on-the-river',1),beats,20);
  assert.deepEqual(new Set(shot.frame(3.96).cards.keys()),new Set(['Ac','Kc','Qc','Jc','Tc','As','Ah','9c','8c']));
  const price=direction('decide-on-the-river',0);
  const total=i=>price.rack(i,0).reduce((s,[n,v])=>s+n*v,0);
  assert.deepEqual([total(3),total(5)],[60,80]);
});

test('ten blind chart combinations and language-specific cuts stay aligned',()=>{
  const shot=direction('short-stack',6);
  const combos=zone=>zone.reduce((n,c)=>n+(c.length===2?6:c.endsWith('s')?4:12),0);
  assert.deepEqual([4,5,6,7].map(i=>combos(shot.chart(i,0))),[184,398,630,870]);
  const last=direction('short-stack',9);
  for(const [length,transition] of [[6,4],[7,5]]){
    const adapted=last.forBeats(length);
    assert.equal(combos(adapted.chart(transition-1,.9)),630);
    assert.equal(combos(adapted.chart(transition,0)),870);
  }
});

test('bubble exercise keeps all ten thousand chips and the help screen shows dialable digits',async()=>{
  await import('../scripts/academy-video/lighting.mjs');
  const shot=direction('five-new-situations',6);
  for(const beat of [0,7,8])assert.equal(shot.rack(beat).reduce((s,[n,v])=>s+n*v,0),10000);
  assert.deepEqual(direction('know-when-to-pause',8).inscription,['1-800-MY-RESET','1-800-697-3738']);
});

test('Course 2 uses the actual player stats, board and helpline in its films',()=>{
  assert.deepEqual(direction('lesson-c2-b-4',9).plot,[['VPIP',42,'%'],['PFR',6,'%']]);
  assert.deepEqual(direction('lesson-c2-c-2',6).plot.map(r=>r[1]),[69.7,51.7]);
  assert.deepEqual(direction('lesson-c2-d-5',7).inscription,['1-800-MY-RESET','1-800-697-3738']);
  const wrap=blocking(direction('lesson-c2-c-5',4),beats,20);
  for(const card of ['Jh','Td','8s','7c','9d','6h','2c'])assert.ok([...wrap.codes].includes(card));
});

test('the five-card board builds street by street in captions and in the shot',()=>{
  for(const lang of ['en','es']){
    const plan=readingCards({beats:beats.map(beat=>({...beat,text:''}))},'follow-the-deal',1,lang);
    const scene=blocking(direction('follow-the-deal',1),plan.beats,20);
    for(const [i,cards,text] of [[6,['Qs','9d','4s'],'Flop · Q♠ 9♦ 4♠'],[7,['Qs','9d','4s'],'Flop · Q♠ 9♦ 4♠'],[8,['Qs','9d','4s','2c'],'Turn · Q♠ 9♦ 4♠ 2♣']]){
      assert.equal(plan.beats[i].text,text);
      assert.deepEqual([...scene.frame(i+.85).cards.keys()],cards);
    }
  }
});

test('a paused choice cannot masquerade as instruction in either language',()=>{
  for(const [lang,prompt,label] of [['en','Choose an option','Option'],['es','Elige una opción','Opción']]){
    const plan={beats:['?',prompt,'1','2','3','4'].map(text=>({text}))};
    readingCards(plan,'follow-the-deal',9,lang);
    assert.deepEqual(plan.beats.map(b=>b.text),['?',prompt,...['A','B','C','D'].map((c,i)=>label+' '+c+' · '+(i+1))]);
  }
});

test('every published demonstration has one distinct HD cut tied to its exact local edition', async () => {
  const { reelKeys } = await import('../scripts/academy-video/direction.mjs');
  const { supplementFilm, supplementPoster } = await import('../src/components/training/academy/supplementFilm.mjs');
  const { academyMediaFilename, foundationMediaFilename } = await import('../src/content/academy/videoEdition.mjs');
  const { COURSE2_DEMO_REVISIONS } = await import('../src/content/academy/course2/course2DemoRevisions.mjs');
  const { readFileSync } = await import('node:fs');
  const movies = new Set(), scenes = new Set();
  for (const [i,key] of reelKeys.entries()) {
    const [folder,slug] = key.split('/');
    const version = folder === 'course2' ? slug + '.mp4?v=' + COURSE2_DEMO_REVISIONS[slug]
      : (folder === 'clips' ? academyMediaFilename : foundationMediaFilename)(slug, 'mp4');
    const src = '/academy/' + folder + '/' + version;
    const url = supplementFilm(src);
    assert.ok(url?.endsWith('.mp4'), key);
    assert.equal(supplementFilm(src + '0'), null);
    assert.equal(supplementFilm('https://example.org' + src), null);
    const poster = new URL('../public' + supplementPoster(url),import.meta.url);
    assert.equal(readFileSync(poster).toString('ascii',8,12),'WEBP',key);
    movies.add(url);
    const shot = direction('supplement',i);
    scenes.add(shot.name);
    const vtt = readFileSync(new URL('../public/academy/'+key+'.vtt',import.meta.url),'utf8');
    const cues = vtt.match(/ --> /g).map((_,start)=>({start,cards:[]}));
    const stage = blocking(shot,cues,cues.length);
    for (const c of stage.codes) assert.match(c,/^[2-9TJQKA][shdc]$/,key);
    for (let t=.5;t<cues.length;t+=.25) {
      const {cards,i,p} = stage.frame(t);
      for (const v of cards.values()) assert.ok(v.every(Number.isFinite), key);
      assert.ok(cards.size || shot.rack?.(i,p)?.length || shot.table?.(i,p) ||
        shot.plot || shot.instrument || shot.inscription || shot.guard || shot.burn, key+' cue '+t);
    }
  }
  assert.equal(scenes.size,88);
  assert.equal(movies.size,88);
});
