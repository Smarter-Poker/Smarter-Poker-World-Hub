// Editorial cues follow the recorded sentence boundaries in each language.
// Positions are in stage units. The lower strip is reserved for subtitles.
const holes=['Ac','4d'];
const board=['Ah','Ks','Kd','7c','2s'];
const seven=[...holes,...board];
const winning=['Ac','Ah','Ks','Kd','7c'];
const ladder=['2c','3d','4s','5h','6c','7d','8s','9h','Tc','Jd','Qs','Kh','Ac'];
const wheel=['Ac','2c','3d','4s','5h'];
const ease=x=>{const u=Math.max(0,Math.min(1,x));return u*u*(3-2*u)};
const pose=(x,y,s,z=0,roll=0,yaw=0,pitch=0)=>[x,y,s,z,roll,yaw,pitch];
function row(group,code,s=1.34,y=.36){
  const i=group.indexOf(code);
  return i<0?null:pose((i-(group.length-1)/2)*s*1.085,y,s);
}
function spread(code){
  const h=holes.indexOf(code);
  return h<0?row(board,code,1.02,1.21):pose((h-.5)*1.27,-.53,1.1,.12,h?-.072:.072);
}
function mix(a,b,k){
  if(!a&&!b)return null;
  const away=p=>pose(p[0]+1.8,4.6,p[2]*.78,-1,-.7,1.48);
  const from=a||away(b),to=b||away(a);
  return from.map((v,i)=>v+(to[i]-v)*k);
}

const opening=[
  // Queen. Push into the index, track vertically from the letter to the pip.
  {name:'queen-index-2', lens:[-.45,.12,1.05], place:(c,i,p)=>{
    if(i===2||i===3||i===4||i===5){
      const vertical=i===4?1:i===5?ease((p-.39)*4):0;
      return pose(.94,-.64+vertical*.69,3.18,.42,-.055,.075);
    }
    return pose(0,.37,1.87,.1,.055*Math.cos(p*2),.19*Math.sin(p*2));
  }},
  // Ranks. A travelling line of thirteen, then the ace crosses to the low end.
  {name:'ace-crossing',lens:[.16,-.19,-1],extra:ladder,place:(c,i,p,b)=>{
    const n=ladder.indexOf(c);
    if(i<3){
      const lead=i===2?12*p:-3;
      const lift=Math.exp(-((n-lead)**2)*2);
      return pose((n-6)*.576,.33+.38*lift,.525+.09*lift,.57*lift);
    }
    if(i<5)return c==='Ac'?pose(0,.36,1.85,.18,0,-.16):null;
    if(i<7)return row(wheel,c);
    return row(b.cards,c,1.35);
  }},
  // Four equal queens. Tilt each suit toward the light in spoken order.
  {name:'equal-queens',lens:[0,.25,.5],place:(c,i,p,b)=>{
    const j=b.cards.indexOf(c);
    const a=row(b.cards,c,1.53);
    const scan=i===4||i===6||i===7;
    a[5]=scan?.22*Math.sin((j-3*p)*1.6):0;
    a[3]=scan?.24*Math.exp(-((j-3*p)**2)*3):0;
    return a;
  }},
  // Hold the flop in three fixed slots. The turn and river enter from the shoe.
  {name:'street-lock',lens:[-.32,-.21,1],extra:seven,place:(c,i,p,b)=>{
    if(i===2)return row(holes,c,1.05,-.53);
    if(i===4&&c==='2s')return mix(null,row(board,c),ease((p-.49)*5));
    if(b.cards.length===2)return row(holes,c,1.7);
    return b.cards.includes(c)?row(board,c):null;
  }},
  // The river. Rack both rows together, then extract the best five.
  {name:'kicker-extraction',lens:[.28,.15,-.75],extra:seven,place:(c,i)=>{
    if(i===0||i===1||i===3)return spread(c);
    if(i===5||i===6){
      const a=row(holes,c,1.6);
      if(c==='Ac')a[1]+=.3;
      return a;
    }
    if(i===7||i===8){
      const a=row(board,c);
      if(a&&c==='2s'){a[1]-=.45;a[3]=-.72;}
      return a;
    }
    const a=row(winning,c);
    if(a&&i>=11&&c==='7c'){a[1]+=.24;a[3]=.32;}
    return a;
  }},
  // Show the pair travelling up one rung while the kickers stay together.
  {name:'nines-rise',lens:[.31,-.22,.8],place:(c,i,p,b)=>{
    const a=row(b.cards,c);
    if(i===2)a[1]+=(b.cards.indexOf(c)-2)*.18;
    if(i>=4&&c[0]==='9'){a[1]+=.37;a[3]=.4;}
    return a;
  }},
  // Question. Open a symmetric fan and level it for inspection, no hints.
  {name:'queens-blind-test',lens:[0,.1,-.5],place:(c,i,p,b)=>{
    const a=row(b.cards,c);
    const arc=i===0?(1-ease(p*1.75)):0;
    a[4]=-a[0]*.11*arc;
    a[1]+=(.42-.08*a[0]**2)*arc;
    return a;
  }},
  // Keep board and hole cards in separate rows throughout the answer choices.
  {name:'seven-blind-test',lens:[-.14,.27,1],extra:seven,place:(c,i)=>i===0?row(holes,c,1.65):spread(c)},
];

const queen=['Ah','Qd'],river=['Qs','8c','4h','2d','7s'],king=['Kc','Jd'];
const queens=['Qd','Qs','Ah','8c','7s'],kingHigh=['Kc','Jd','Qs','8c','7s'];
const showdown=[...queen,...river,...king];
function table(c,flop=false){
  const h=queen.indexOf(c),v=king.indexOf(c);
  if(h>=0)return pose(-2.48+h*1.08,-.48,.97,.22,h?-.05:.05);
  if(v>=0)return flop?null:pose(1.4+v*1.08,-.48,.97,.22,v?-.05:.05);
  return row(flop?river.slice(0,3):river,c,1.02,1.17);
}
const collect=[
  {name:'pot-between-queens',lens:[-.4,.18,-.6],extra:[...queen,...river.slice(0,3)],
    pot:i=>[i<3?0:1.97,i<3?.08:-.42,i<3?1.18:.58],place:(c,i)=>i<3?null:i<5?row(queen,c,1,-.58):table(c,true)},
  {name:'two-rail-showdown',lens:[.19,-.16,1],extra:showdown,place:(c,i)=>{
    if(i===1||i===5||i===6)return row(queen,c,1.76);
    if(i===2||i===7||i===8)return row(river,c);
    if(i>=9)return row(king,c,1.72);
    return table(c);
  }},
  {name:'queen-vs-king-high',lens:[.15,.1,-1],extra:showdown,place:(c,i)=>{
    if(!i)return table(c);
    const set=i===2||i===3?kingHigh:queens;
    const a=row(set,c);
    if(a&&(i===3?c==='Kc':set===queens&&c[0]==='Q')){a[1]+=.26;a[3]=.36;}
    return a;
  }},
  {name:'uncontested-push',lens:[-.12,.26,.55],extra:[],place:()=>null,
    hands:(i,p)=>[1,i<3?1:i===3?1-ease(p*2):0,0],
    pot:(i,p)=>[i>=5?-1.87*ease(p*2):0,.27,i===1?.42+.5*ease(p*3):.92]},
  {name:'win-face-down',lens:[.17,-.24,-.84],extra:river.slice(0,3),
    hands:()=>[1,0,0],pot:(i,p)=>[-.56,.04,.6],
    place:(c,i)=>row(river.slice(0,3),c,.96,1.17)},
  {name:'match-a-queen',lens:[-.2,-.09,.79],extra:showdown,
    place:(c,i)=>i<2?row(queen,c,1.58):i===2?table(c):row(queens,c)},
  {name:'third-player-live',lens:[.22,-.23,-1],extra:river.slice(0,3),place:c=>row(river.slice(0,3),c,1,1.2),
    hands:(i,p)=>[1,i===0?1:i===1?1-ease(p*1.7):0,1],pot:i=>[1.32,-.18,i===0?.39:.44]},
  {name:'double-fold',lens:[-.21,.11,.74],place:()=>null,
    hands:(i,p)=>[1,i?0:1-ease((p-.24)*4),i?0:1-ease((p-.6)*4)],pot:()=>[0,.13,.75]},
];

// Each stop in the camera path is tied to the sentence that names the seat.
const clock=['BTN','SB','BB','UTG','HJ','CO'];
function seats(name,lens,focus,rotate=()=>0){
  return {name,lens,place:()=>null,table:(i,p,count)=>({labels:clock,lit:focus(i,p,count),turn:rotate(i,p)})};
}
function wagers(name,lens,left,right,stake){
  return {name,lens,place:()=>null,wagers:(i,p)=>[left,right,stake(i,p)]};
}
const heads={labels:['BTN / SB','BB'],lit:[0,1],turn:0};
const blinds=[
  seats('clockwise-deal',[-.18,.15,1],(i,p)=>i===2?[1]:i===3||i>=6?[1,2]:[0]),
  seats('forced-bets-solo',[.43,-.06,-.6],(i,p)=>i<3?[]:i===3&&p<.43?[1]:[1,2]),
  seats('moving-button',[.04,.42,.6],()=>[0],(i,p)=>i<2?0:i===2?ease(p*1.6):1),
  {name:'button-exception',lens:[.21,-.2,1],place:()=>null,
    table:i=>i===3?heads:{labels:clock,lit:[i<3?0:1],turn:0}},
  {name:'second-clockwise',lens:[-.27,.13,.78],place:()=>null,
    table:i=>i<4?{labels:clock,lit:[2],turn:0}:null,wagers:i=>i<4?null:['SB','BB',[1,2]]},
  wagers('blind-credit',[.18,.27,-.8],'BB','6',(i,p)=>[i<4?2:i===4?2+4*ease(p*2):6,6]),
  seats('option-stays-open',[.28,.2,.8],i=>i===2?[1,2]:[2]),
  {name:'two-seats',lens:[-.06,.39,-1],place:()=>null,table:()=>heads},
  wagers('ante-separation',[-.19,.35,.54],'ANTE','BB',(i,p)=>[1,i>=4?1:0]),
  seats('button-recap',[-.32,.13,-.68],i=>[[0],[1],[2],[1,2]][i]||[1,2]),
  wagers('one-posted',[.35,.13,.9],'SB','8',()=>[1,8]),
  wagers('two-posted',[-.12,-.17,-.5],'BB','6',i=>[2,i?6:0]),
];

const draw=['Js','Ts'], runout=['Qs','9d','4s','2c','8h'];
const starter=['9h','8c'], complete=['Qd','6s','2h','Tc','3d'];
function deal(name,lens,pocket,shared,when){
  return {name,lens,extra:[...pocket,...shared],place:(c,i,p)=>{
    const count=when(i,p);
    if(!count)return row(pocket,c,1.66);
    return shared.indexOf(c)<count?row(shared,c):null;
  }};
}
const streets=[
  deal('ten-on-turn',[-.2,.09,.76],starter,complete,(i,p)=>i===2?p<.52?3:p<.82?4:5:i===3||i>=6?5:0),
  deal('connector-runout',[.07,.25,-1],draw,runout,(i,p)=>i===3?3+Math.min(2,Math.floor(3*p)):i<6?0:i<=7?3:i===8?4:5),
  {name:'preflop-to-flop',lens:[.23,-.16,1],extra:[...draw,...runout.slice(0,3)],
    place:(c,i)=>i<4?row(draw,c,1.55):row(runout.slice(0,3),c,1.46)},
  deal('fourth-fifth',[-.19,-.08,.43],[],runout,i=>i<2?3:i<5?4:5),
  {name:'top-card-aside',lens:[-.32,.06,-.82],place:(c,i)=>i>=2?row(runout.slice(0,3),c,1.05,.68):null,
    extra:runout.slice(0,3),burn:(i,p)=>i===0?0:i===1?ease(p*2):1},
  {name:'three-unseen',lens:[.29,.15,.32],place:()=>null,burn:(i,p)=>i===0?1:i===1?1+2*p:3},
  seats('action-closes',[-.18,.11,.8],(i,p)=>i===1?[(1+Math.min(5,Math.floor(p*6)))%6]:i===2?[1]:[1,2,3]),
  {name:'no-turn',lens:[.14,.26,-.68],extra:runout.slice(0,3),place:c=>row(runout.slice(0,3),c,.92,1.13),
    hands:(i,p)=>[1,i===0?1:i===1?1-ease(p*1.65):0,0],pot:(i,p)=>[i<2?0:-1.21,.03,.62]},
  deal('deal-recap',[.16,-.11,.79],starter,complete,(i,p)=>i<2?0:i===2?3+Math.min(2,Math.floor(3*p)):5),
  deal('river-prediction',[.15,.21,-1],[],complete.slice(0,4),()=>4),
  deal('turn-prediction',[-.21,.16,.56],[],runout.slice(0,3),()=>3),
];

const actions=[
  wagers('six-to-match',[.12,.05,1],'BTN','BB',(i,p)=>i===2?[0,6]:i<5?[0,0]:[6*ease(p*2+i-5),6]),
  seats('check-passes',[.31,.13,-.81],i=>i<5?[1]:[2]),
  wagers('minimum-and-short-stack',[.19,.03,.57],'BB','SB',i=>[2,i<2?0:i<4?2:1]),
  {name:'fold-to-rail',lens:[-.27,.2,.75],place:()=>null,
    hands:(i,p)=>[i<4?1:i===4?1-ease(p*2):0,1,0],pot:()=>[0,.23,.76]},
  wagers('limp-level',[.24,.14,-.73],'CO','BB',(i,p)=>[i<2?0:i===2?2*ease(p*1.8):2,2]),
  wagers('raise-above',[.26,.19,.62],'BTN','BB',(i,p)=>[i<2?0:i===2?6*ease(p*1.6):i<4?6:8,3]),
  {name:'free-flop',lens:[-.24,.18,-.94],extra:['7c','2d','Jh','8d','5s'],
    place:(c,i)=>i<4?row(['7c','2d'],c,1.66):row(['Jh','8d','5s'],c,1.48)},
  wagers('check-raise-return',[.29,.08,1],'BB','BTN',(i,p)=>[i<3?0:i===3?6*ease(p*2):6,i<2?0:3]),
  rack('call-or-twenty',[-.16,.14,.92],[0,[2,5]],[1,[2,5],[4,5]],[2,[2,5],[2,5]],[3,[2,5],[4,5]],[4,[2,5],[2,5]]),
  wagers('six-even',[.32,.17,-.86],'SB','BB',i=>i<2?[0,6]:i===2?[6,6]:[0,0]),
  wagers('unanswered-six',[-.27,.21,.78],'BTN','SB',()=>[0,6]),
  {name:'no-new-chips',lens:[-.16,-.07,-.56],place:()=>null,hands:()=>[1,1,0],pot:()=>[0,.38,.84]},
];

// An authored cut gives the first sentence, the exact ordered cards,
// and (optionally) which ranks move into the light. Two rows represent
// independent five-card examples unless a common board is supplied.
function exhibit(name,lens,...cuts){
  const tracks=cuts.map(([at,layout,high=''])=>({at,groups:layout?layout.split('/').map(s=>s.match(/../g)):[],high:high.match(/../g)||[]}));
  const extra=tracks.flatMap(t=>t.groups.flat());
  return {name,lens,extra,place:(c,i,p)=>{
    const {groups,high}=tracks.findLast(t=>t.at<=i);
    const line=groups.findIndex(g=>g.includes(c));
    if(line===-1)return null;
    const a=groups.length===1?row(groups[0],c,Math.min(1.77,6.75/groups[0].length)):
      row(groups[line],c,1.04,line?-.54:1.18);
    if(line===1&&groups[1].length===4)a[0]+=groups[1].indexOf(c)<2?-.54:.54;
    if(high.includes(c)){a[1]+=.12;a[3]=.22;}
    return a;
  }};
}
const pairs=[
  exhibit('treys-beat-ace',[.21,.09,-1],[0,'3h3c'],[2,'3h3c/AsKd','3h3c'],[3,'3h3c'],[5,'Jh9d7s4c2h'],[7,'AsKd']),
  exhibit('set-beats-two-pair',[-.16,-.09,.8],[0,'8s8d'],[3,'Kc8h7s4d2c','8h'],[4,'8s8d'],[6,'Kc8h7s4d2c'],[8,'Ks7d'],[10,'KsKc7d7s8h','KsKc7d7s']),
  exhibit('three-kickers',[.07,.14,1],[0,'JhJdAs8c4s'],[2,'JhJdAs8c4s','JhJd'],[3,'JhJdAs8c4s','As8c4s']),
  exhibit('high-card-to-pair',[.27,-.16,.66],[0,'AsKdJc8h4s'],[3,'AsKdJc8h4s','As'],[5,'QsQhAd9c5s','QsQh']),
  exhibit('two-pair-to-trips',[-.42,.18,.59],[0,'KsKd7c7hAs','KsKd7c7h'],[4,'8s8d8cAhTs','8s8d8c']),
  exhibit('pocket-eights',[.42,-.12,-1],[0,'8s8d'],[2,'8hKc3d/8s8d','8h8s8d'],[3,'8hKc3d','8h']),
  exhibit('last-eight',[-.14,.17,1],[0,'8h8c5s'],[2,'8h8c5s/As8d'],[3,'8h8c5s/Kc8s'],[5,'As8d/Kc8s','AsKc'],[7,'8hKc3d/8s8d','8h8s8d']),
  exhibit('trip-ranks',[.36,.21,-.76],[0,'8h8c5s/As8d','8h8c8d'],[4,'9s9h9d/8s8h8c']),
  exhibit('treys-category',[-.11,.28,.5],[0,'3c3dKd9s7c/AhJsTc8d2s'],[3,'3c3dKd9s7c','3c3d']),
  exhibit('king-high-question',[.17,.24,-.72],[0,'3h3sQc8h5d'],[1,'3h3sQc8h5d/KsJc9s6h2s']),
  exhibit('deuces-question',[-.28,.16,.63],[0,'2h2sKd8s4h'],[1,'2h2sKd8s4h/AdQd9c6h3d']),
];
const strong=[
  exhibit('hearts-over-ten-high',[.32,.12,-.75],[0,'Ah8h'],[1,'Th9c8s7s6h'],[2,'AhTh8h6h2h'],[3,'KcKhKd7c7h'],[4,'Ah8h'],[6,'Th6h5d2h8s'],[8,'9c7s'],[10,'Th9c8s7s6h']),
  exhibit('high-end-straight',[-.27,.14,.78],[0,'Ts9d8c7h6s'],[2,'AsKsQsJsTs'],[4,'9s8d7c6h5s','9s'],[8,'Ts9d'],[10,'8c7h6sKdKc'],[12,'KhQc'],[14,'KhKdKcQc8c']),
  exhibit('heart-symbols',[.07,.25,-.63],[0,'AhJh9h5h2h'],[4,'AhJh9h5h2h','Ah'],[5,'AhJh9h5h2h/KdTd8d6d3d'],[6,'AhJh9h5h2h','AhJh']),
  exhibit('kings-full',[-.2,-.29,1],[0,'KsKdKc6h6s'],[2,'KsKdKc6h6s','KsKdKc'],[4,'KsKdKc6h6s','6h6s'],[5,'KsKdKc6h6s','KsKdKc']),
  exhibit('four-jacks',[.36,-.07,.8],[0,'JsJhJdJcAs'],[2,'JsJhJdJcAs','JsJhJdJc'],[3,'JsJhJdJc']),
  exhibit('diamonds-to-royal',[-.35,.23,.7],[0,'8d7d6d5d4d'],[4,'AsKsQsJsTs']),
  exhibit('full-house-priority',[.17,.17,1],[0,'9s9d9h2c2s/8d8h8cAsAh'],[1,'9s9d9h2c2s/8d8h8cAsAh','9s9d9h8d8h8c'],[3,'9s9d9h2c2s','2c2s']),
  exhibit('flush-tiebreak',[-.32,.17,.85],[0,'Kh9h6h2cJd'],[1,'Ah3h/QhTh'],[2,'AhKh9h6h3h','Ah'],[3,'AhKh9h6h3h/9s8d7c6d5s']),
  exhibit('paired-board-danger',[.1,.21,-1],[0,'KsKdKc7s7d/As9s6s4s2s'],[2,'7s7dKs4s2h','7s7d']),
  exhibit('straight-and-flush',[-.19,-.21,.75],[0,'AhJh9h5h2h'],[2,'9s8d7c6h5s'],[3,'AhJh9h5h2h/9s8d7c6h5s']),
  exhibit('full-flush-test',[.33,.16,-.82],[0,'KcKsKhJsJh/AcTc8c6c3c']),
  exhibit('mixed-run-test',[.06,-.13,.91],[0,'Ts9h8c7s6d'],[1,'Ts9h8c7s6d/AdJd8d5d2d']),
];

const fives=[
 exhibit('board-broadway',[.23,.21,-.9],[0,'ThJdQcKsAh/3d4s'],[3,'3d4s'],[5,'ThJdQcKsAh']),
 exhibit('ace-heart-plays',[-.32,.13,.56],[0,'Kh9h6h2hQc/Ah3d'],[2,'AhKh9h6h2h','Ah'],[3,'Ah3d'],[5,'Kh9h6h2hQc'],[7,'QhJh'],[9,'KhQhJh9h6h']),
 exhibit('private-options',[.32,-.09,-1],[0,'Js9s2s7d4c/KsQs'],[1,'KsQsJs9s2s','KsQs'],[2,'AsKdQhJcTs']),
 exhibit('two-then-one',[.14,-.27,.67],[0,'Js9s2s7d4c/KsQs'],[3,'KsQsJs9s2s','KsQs'],[4,'Kh9h6h2hQc/Ah3d'],[6,'AhKh9h6h2h','Ah']),
 exhibit('board-untouched',[-.38,.11,-.7],[0,'AsKdQhJcTs/5c4c'],[3,'AsKdQhJcTs']),
 exhibit('one-more-heart',[.29,.12,.81],[0,'Kh9h6h2hQc','Kh9h6h2h'],[2,'AhKh9h6h2h','Ah'],[3,'9s8d7c6h2s','9s8d7c6h']),
 exhibit('flush-upgrade',[.12,.23,-.88],[0,'Kh9h6h2hQc/Jh4c'],[1,'KhJh9h6h2h','Jh'],[2,'KhJh9h6h2h/Ah4c'],[3,'JhTh9h8h7h']),
 exhibit('show-both-cards',[-.12,-.19,.83],[0,'AsKdQhJcTs'],[1,'AsKdQhJcTs/5c4c'],[2,'AsKdQhJcTs']),
 exhibit('ten-through-ace',[.18,-.26,1],[0,'TcJdQsKhAc'],[1,'TcJdQsKhAc/3d4h'],[2,'TcJdQsKhAc']),
 exhibit('unmarked-eight-deuce',[-.14,.21,-1],[0,'AcKdQhJsTc'],[1,'AcKdQhJsTc/8d2h']),
 exhibit('board-only-test',[-.16,-.07,.67],[0,'AsKhQdJsTc'],[1,'AsKhQdJsTc/7h3s']),
];
const ties=[
 exhibit('kicker-after-queens',[.12,.14,.56],[0,'QcQd8c6d3s'],[2,'Ac5h/KsTh','AcKs'],[3,'QsQh9s9cAd','QsQh'],[4,'Ac5h'],[7,'QcQd8c6d3s'],[9,'KsTh']),
 exhibit('first-difference',[-.19,.28,-.98],[0,'QsQh7c4d2s'],[1,'As8d/KdJc','AsKd'],[4,'As8d/AhJc','8dJc'],[5,'As/Kd'],[6,'As8d'],[8,'QsQh7c4d2s'],[10,'KdJc'],[12,'As/Kd','As']),
 exhibit('equal-aces',[.26,.11,-.6],[0,'QsQh9c9d2s'],[2,'AsKd/AhJc','AsAh'],[5,'AsKd'],[7,'QsQh9c9d2s'],[9,'AhJc'],[11,'As/Ah']),
 exhibit('ace-over-king',[.12,-.21,-.48],[0,'Qd9c6s4h2d'],[1,'QhAc/QsKh'],[2,'QhAc/QsKh','AcKh'],[3,'QhAc/QsKh','Ac']),
 exhibit('second-kicker-test-split',[-.16,.13,.48],[0,'TcTdAs5h2c'],[1,'8c4c/7h6h'],[2,'TcTdAs5h2c/8c4c7h6h']),
 exhibit('equal-pair-test',[-.28,.24,-.68],[0,'QhQcAs7c6h/QsQdKd9s8d']),
];
const aces=[
 exhibit('ace-at-either-end',[.13,-.2,1],[0,'Ad3s'],[1,'ThJcQdKsAd'],[2,'KdAd2s3s4c'],[3,'Ad3s'],[5,'5h4c2sKd9h'],[7,'6c3d'],[9,'6c5h4c3d2s']),
 exhibit('ace-boundaries',[.26,-.19,.8],[0,'5c4h3d2sAs'],[2,'KdAs2s','As'],[3,'As3d'],[5,'5c4h2sKd9c'],[7,'6h3c'],[9,'6h5c4h3c2s']),
 exhibit('high-low-six',[-.32,.14,-.75],[0,'AsKdQcJhTs','As'],[2,'5s4d3h2cAh','5s'],[3,'6h5d4s3c2h','6h']),
 exhibit('no-wrap',[.22,-.14,-.76],[0,'AsKhQdJcTs','As'],[4,'5d4h3s2sAc','5d'],[7,'KsAh2c3d4h/QhKdAc2s3c']),
 exhibit('equal-wheels',[.17,.21,-.78],[0,'As2s3s4s5s/Ah2h3h4h5h'],[4,'Ad2s3h4c5d']),
 exhibit('discard-the-four',[.12,-.18,.56],[0,'9c8s7h6d5c4d'],[2,'9c8s7h6d5c'],[3,'8s7h6d5c2h/9c4d','9c8s7h6d5c']),
 exhibit('steel-wheel',[-.21,-.14,.88],[0,'Ac2s3h4d5s'],[2,'As2s3s4s5s','As5s'],[4,'As2s3s4s5s']),
 exhibit('ace-between',[.36,.13,-.81],[0,'QsKhAd2c3s'],[1,'QsKhAd2c3s','Ad'],[2,'AsKsQhJcTc/5h4d3c2sAc']),
 exhibit('six-beats-wheel',[-.24,.09,.71],[0,'5d4s2cKh9d/Ah3c'],[2,'Ah2c3c4s5d','5d'],[3,'2c3d4s5d6s','6s']),
 exhibit('straight-duel-split',[.16,.21,.85],[0,'3s4d5h9cKs/Ac2d'],[1,'3s4d5h9cKs/Ac2d6c7s']),
 exhibit('wheel-test',[-.19,.14,-.86],[0,'As2s3d4h5c']),
];

// Each column is [number of physical chips, value on each chip].
// Rebuilding the columns at a cue keeps comparisons independent of language.
function rack(name,lens,...takes){
  return {name,lens,place:()=>null,rack:i=>takes.findLast(([start])=>start<=i).slice(1)};
}
const counts=[
 rack('forty-against-two',[-.27,.19,1],[0,[20,1],[20,1]],[5,[20,1],[20,1],[2,1]]),
 rack('read-denomination',[.32,.17,-1],[0,[5,1],[4,5],[2,25]],[4,[5,1]],[5,[4,5]],[6,[2,25]]),
 rack('stack-in-blinds',[.38,-.15,.7],[0,[8,5]],[1,[2,1]],[2,[8,5],[2,1]]),
 rack('two-different-tables',[-.24,-.14,-.7],[0,[8,25],[2,1]],[2,[20,25],[2,25]]),
 rack('twenty-blinds',[.2,.07,.6],[0,[8,5],[2,1]],[2,[20,2]]),
 rack('forty-eight-test',[-.32,.22,-.91],[0,[4,1]],[1,[9,5],[3,1],[4,1]]),
 rack('sixty-test',[.1,.09,.67],[0,[12,5]],[1,[12,5],[3,1]]),
];
const stacks=[
 rack('loose-reds',[.27,.19,-.64],[0,[20,5]],[3,[20,5],[20,5]],[5,[20,5],[20,5],[2,5]]),
 rack('two-ways-to-one-hundred',[-.11,.3,.8],[0,[20,5]],[3,[20,5],[20,5]],[5,[20,5]],[6,[20,5],[4,25]]),
 rack('white-to-red',[.35,.14,-.53],[0,[20,1]],[3,[20,5]]),
 rack('green-to-black',[-.23,.12,-.92],[0,[20,25]],[2,[20,100]]),
 rack('effective-limit',[.26,.21,.79],[0,[12,25],[16,5]]),
 rack('big-chips-visible',[-.17,.19,-.81],[0,[20,5],[20,5]],[2,[20,5],[4,100],[20,5]]),
 rack('request-a-count',[.24,-.18,.9],[0,[20,5],[8,25],[2,100]]),
 rack('stack-and-spares',[-.15,.24,.7],[0,[20,5]],[2,[20,5],[20,5],[2,5]]),
 rack('three-green-four-red',[.22,.05,-.46],[0,[3,25],[4,5]]),
 rack('twenty-plus-two',[-.29,.17,.61],[0,[20,5],[2,25]]),
];
const raises=[
 rack('minimum-reraise',[.12,.12,-1],[0,[2,1]],[3,[2,1],[6,1]],[5,[2,1],[6,1],[10,1]]),
 rack('full-increment',[-.33,.25,.66],[0,[2,1]],[5,[2,1],[2,5]],[6,[2,1],[2,5],[18,1]]),
 rack('doubling-error',[.2,.18,-.52],[0,[2,1],[10,1],[18,1]],[3,[2,1]],[4,[1,1]]),
 rack('eight-increase',[-.31,.25,1],[0,[2,1],[10,1]],[3,[2,1],[10,1],[18,1]]),
 rack('ten-thirty-five-sixty',[.18,.14,-.63],[0,[2,5],[7,5]],[2,[2,5],[7,5],[12,5]]),
 rack('three-short',[.29,.07,-1],[0,[10,1]],[3,[10,1],[13,1]]),
 rack('call-three-more',[-.26,.17,.79],[0,[10,1],[13,1]],[2,[10,1],[13,1],[13,1]]),
 rack('short-raises-combine',[.12,.29,.9],[0,[10,1],[13,1]],[2,[10,1],[13,1],[18,1]]),
 rack('two-six-ten',[-.29,.18,-1],[0,[2,1]],[1,[2,1],[6,1]],[3,[2,1],[6,1],[10,1]]),
 rack('raise-over-twelve',[.34,-.12,.7],[0,[4,1],[12,1]]),
 rack('raise-over-six',[-.17,.16,-.74],[0,[2,1],[6,1]]),
];
const pots=[
 rack('three-invest',[.15,.19,1],[0,[8,1],[20,1],[20,1]],[5,[8,1],[8,1],[8,1],[12,1],[12,1]]),
 rack('table-stakes',[-.24,.17,-1],[0,[20,5],[8,25]]),
 rack('smaller-stack',[.26,.16,-.8],[0,[8,25],[12,5]],[5,[12,5],[12,5]]),
 rack('return-excess',[-.26,.15,.66],[0,[14,5],[10,5]],[3,[10,5],[10,5],[4,5]]),
 rack('three-all-in',[.39,.14,-1],[0,[2,25],[6,25],[6,25]],[3,[2,25],[2,25],[2,25]],[5,[6,25],[8,25]]),
 rack('side-pot-only',[-.24,.21,.69],[0,[4,25],[4,25]],[3,[6,25],[8,25]]),
 rack('side-first',[.24,-.12,-.73],[0,[6,25],[8,25]],[1,[8,25],[6,25]]),
 rack('two-winners',[-.29,.07,.74],[0,[6,25],[8,25]],[2,[8,25]],[3,[6,25]]),
 rack('preserve-eligibility',[.17,.24,-.84],[0,[8,25],[6,25]],[3,[8,25]]),
 rack('equal-pots',[-.32,.24,.74],[0,[8,1],[20,1],[20,1]],[3,[8,1],[8,1],[8,1]],[4,[12,1],[12,1]]),
 rack('five-versus-twelve',[.3,.12,-.6],[0,[5,1],[12,1],[12,1]]),
 rack('eight-versus-twenty',[-.16,.11,.92],[0,[8,1]],[1,[8,1],[20,1],[20,1]]),
];

const format=[
 rack('split-schedule',[.36,.12,-.78],[0,[5,5],[10,5]],[1,[5,5]],[2,[1,5],[2,5]],[3,[5,5]],[5,[2,5],[4,5]],[6,[4,5],[8,5]]),
 rack('fixed-stakes',[-.37,.05,.68],[0,[1,1],[2,1],[11,5]],[5,[11,5]]),
 rack('level-clock',[.35,-.06,-.68],[0,[1,25],[2,25]],[2,[2,25],[4,25]],[3,[4,25],[8,25]]),
 rack('practice-credits',[-.34,.17,.87],[0,[10,1],[10,5],[10,25]],[2,[5,1],[5,1],[5,1]]),
 rack('exit-or-play',[.21,.22,-.98],[0,[8,5],[6,5]],[1,[14,5]],[2,[1,5],[2,5]]),
 rack('nine-hundred',[-.28,.24,.75],[0,[15,100]],[1,[9,100]]),
 rack('racking-up',[.26,.23,-.73],[0,[11,1],[8,5],[7,25]],[1,[11,1],[8,5],[7,25]]),
];
const nine=['BTN','SB','BB','UTG','UTG+1','UTG+2','LJ','HJ','CO'];
const ring=(name,lens,focus)=>({name,lens,place:()=>null,table:(i,p)=>({labels:nine,lit:focus(i,p),turn:0})});
const sweep=(start,p)=>[(start+Math.min(5,Math.floor(6*p)))%6];
const positions=[
 seats('chase-cutoff',[-.27,.13,.81],i=>i<3?[0]:[5,0],(i,p)=>i<2?0:i===2?ease(p):1),
 seats('orbit-six',[.26,.08,-.75],(i,p)=>i<4?[0]:sweep(3,(i-4+p)/4),(i,p)=>i<3?0:i===3?ease(p):1),
 seats('known-three',[-.22,.14,.6],(i,p)=>i<2?[0,1,2]:i===2?[3,4,5]:sweep(3,p)),
 seats('approach-dealer',[.14,.18,-.82],i=>i<5?[3]:i<8?[4]:[5]),
 seats('past-the-button',[-.27,-.05,.76],i=>i<4?[0]:i<8?[1]:[2]),
 ring('insert-lojack',[.1,.11,-.72],i=>i<3?[]:i===3?[7,8,0,1,2]:[4,5,6]),
 ring('three-zones',[-.16,.14,.6],i=>i<3?[3,4,5]:i<5?[6,7]:[8,0]),
 ring('outside-zones',[.14,-.08,-.55],i=>i===1?[1]:[1,2]),
 seats('cutoff-to-hijack',[-.28,.07,.9],(i,p)=>i<2?[0]:i<3||p<.5?[5]:[4],(i,p)=>i===3?ease(p):0),
 seats('after-cutoff',[.21,.15,-.86],()=>[5]),
 seats('before-dealer',[-.24,.16,.71],()=>[0]),
];

const order=[
 seats('two-start-lines',[.17,.24,-.65],i=>i===1||i===4||i===5?[3]:i===3?[]:[1]),
 seats('last-to-first',[-.28,.16,.57],(i,p)=>i===2?sweep(3,p):i>3?sweep(1,(i-4+p)/3):[2]),
 seats('postflop-circuit',[.22,.12,-.76],(i,p,n)=>i>=n-2?sweep(3,(i-n+2+p)/2):i<2?[]:sweep(1,(i-2+p)/(n-4))),
 {name:'heads-up-switch',lens:[-.2,.23,.8],place:()=>null,table:(i,p)=>i===5?{...heads,lit:p<.61?[0]:[1,0]}:{labels:clock,lit:i<3?sweep(1,(i+p)/3):[2],turn:0}},
 seats('find-live-seat',[.28,.05,-.67],(i,p,n)=>i===n-2?[2,3]:i===0?[0]:[1]),
 seats('action-returns',[-.3,.11,.62],(i,p)=>i<2?[0]:sweep(1,p)),
 seats('first-on-each',[.27,.13,-.71],i=>i===1?[3]:[1]),
 seats('three-see-flop',[-.24,.17,.5],()=>[0,2,5]),
 seats('all-six-live',[.16,.14,-.81],()=>[]),
];
const advantage=[
 exhibit('check-through',[.17,.06,-.95],[0,'Jc7s3d/KhJh'],[5,'Jc7s3d5h/KhJh','5h']),
 seats('first-reveal',[-.21,.17,.81],(i,p)=>i<2?[2]:p<.52?[5]:[0]),
 seats('information-gap',[.28,.17,-.71],(i,p)=>i===3||i===2&&p<.63?[2]:[0]),
 exhibit('take-a-free-turn',[-.24,.09,.74],[0,'Ks8c3d/8h6h'],[1,'Ks8c3d5s/8h6h','5s'],[2,'Ks8c3d/8h6h'],[3,'Ks8c3d/8h8s','8c8h8s']),
 {...exhibit('queen-jack-shifts',[.25,.13,-.86],[0,'QsJs']),table:(i,p,n)=>i<2?null:{labels:clock,lit:[i===3||n===3&&p>.53?1:0],turn:0},
   place:(c,i)=>i<2?row(['Qs','Js'],c,1.57):null},
 seats('before-or-after',[-.22,.16,.54],(i,p)=>i<3?[0,2]:i<5?[0]:[2]),
 seats('relative-cutoff',[.21,.17,-.91],(i,p)=>i<2?[5]:p<.55?[3,5]:[5,0]),
 exhibit('check-to-ace',[-.23,.07,.74],[0,'Kc8d3s/Ah6h'],[3,'Kc8d3sJh/Ah6h','Jh']),
 exhibit('bet-on-fourth',[.32,.08,-.71],[0,'Ts6c4d'],[1,'Ts6c4d9s','9s']),
 exhibit('wait-for-fourth',[-.28,.15,.61],[0,'Qc9h3s/JcTh']),
];

const buttonPlay=[
 seats('watch-the-blinds',[.23,.16,-.69],i=>i<2?[0]:i===2?[1,2]:i<5?[0,2]:i===5?[2]:[0]),
 seats('seat-value',[-.22,.17,.55],i=>i===2?[5]:i===3?[1,2]:[0]),
 rack('hundred-posts',[.26,.15,-.81],[0,[1,1]],[3,[20,1],[20,1],[20,1],[20,1],[20,1]]),
 seats('three-seat-costs',[-.28,.09,.73],i=>i<4?[0]:i<7?[5]:[1]),
 seats('big-blind-order',[.21,.08,-.63],(i,p)=>i===2&&p<.4?[1,2]:[2]),
 exhibit('fresh-decision',[-.25,.11,.81],[0,'7s2h'],[1,'9d3c'],[2,'4h2s'],[3,'KdJd']),
 seats('three-habits',[.19,.18,-.83],(i,p,n)=>{const step=n===2?Math.floor(p*3)+2:i;return step<3?[5,0]:step===3?[3]:[1,2]}),
 {...exhibit('eight-three-price',[-.15,.12,.67],[0,'8c3d']),place:(c,i)=>i<3?row(['8c','3d'],c,1.72):null,table:i=>i>=3?{labels:clock,lit:[5,0],turn:0}:null},
 seats('blind-then-dealer',[.22,.16,-.58],i=>i<2?[2,0]:i===2?[2]:[0]),
 seats('two-to-river',[-.29,.1,.78],()=>[5,0]),
 seats('flop-duel',[.23,.13,-.8],()=>[2,0]),
];

const fiveBehind=[4,5,0,1,2];
const starting=[
 seats('field-contracts',[.19,.11,-.72],i=>i===2||i>=5?[1,2]:fiveBehind),
 seats('approach-the-button',[-.25,.18,.87],(i,p)=>i<2?fiveBehind:i===2?sweep(3,p*.62):[5,0]),
 seats('count-the-field',[.26,.07,-.93],(i,p)=>i<2?[3]:i===2?fiveBehind.slice(0,1+Math.floor(7*p)):[1,2]),
 seats('caller-changes',[-.21,.16,.72],(i,p,n)=>i<n-3?[0,2]:i===n-3?[3,0]:[3]),
 {...exhibit('king-nine-late',[.19,.09,-.62],[0,'Kd9c']),table:i=>i<3?{labels:clock,lit:[5,0],turn:0}:null,place:(c,i)=>i<3?null:row(['Kd','9c'],c,1.61)},
 exhibit('first-finish',[-.22,.17,.83],[0,'AcKc'],[2,'QcJcTc/AcKc'],[3,'QcJcTc9s4h/AcKc','AcKcQcJcTc'],[4,'AcKcQcJcTc']),
 seats('table-ready',[.18,.11,-.75],(i,p)=>i===1?sweep(3,p):i===2?[0]:[0,1,2,3,4,5]),
 {...exhibit('locate-then-peek',[-.28,.13,.67],[0,'JsTh']),table:(i,p)=>i<2||i===2&&p<.5?{labels:clock,lit:[5],turn:0}:null,place:(c,i,p)=>i<2||i===2&&p<.5?null:row(['Js','Th'],c,1.72)},
 seats('two-behind',[.2,.15,-.68],i=>i<2?[0]:i===2?[1,2]:fiveBehind),
 seats('unopened-button',[-.21,.12,.59],()=>[0]),
 exhibit('button-choice',[.23,.09,-.77],[0,'Kd9c']),
];

// The nickname and suit lists share a single spoken sentence. Re-deal
// within that sentence, reserving the longer hold for its last example.
function montage(name,lens,...cuts){
  const film=exhibit(name,lens,...cuts);
  return {...film,place:(code,i,p)=>film.place(code,i+Math.min(.9999,p),p)};
}
export const nicknameCuts=[0,.23,.38,.51,.64];
const names=[
 montage('ace-king-suffix',[.2,.12,-.87],[0,'KhQh'],[1,'AsKd'],[2,'AsKs'],[2.5,'AsKd'],[3,'AsAh'],[4,'KhQh']),
 montage('high-rank-first',[-.28,.13,.73],[0,'QsJd'],[4,'QsJs'],[4.47,'QsJd'],[5,'JsJd'],[6,'QsJd','Qs']),
 montage('four-suited-combos',[.26,.07,-.67],[0,'KsTs'],[1.56,'AhTc'],[2,'KsTs'],[4,'AsKs'],[7.25,'AhKh'],[7.5,'AdKd'],[7.75,'AcKc']),
 montage('snowmen-ducks',[-.28,.1,.86],[0,'QsJd'],[3.62,'QsJs'],[4,'JsJh'],[4.36,'8h8c'],[4.68,'2s2c'],[7,'8h8c'],[7.68,'2s2c'],[8,'AcKc'],[9.37,'AsKh']),
 exhibit('missing-nine',[.28,.12,-.89],[0,'TsJhQcKdAs'],[2,'KhQh'],[3,'8h7h'],[4,'Td8d']),
 exhibit('nuts-can-change',[-.2,.09,.77],[0,'As8c3d/AhAc','AsAhAc'],[2,'As8c3d3s/3h3c','3d3s3h3c']),
 exhibit('over-the-board',[.24,.13,-.82],[0,'Qd8s3h/AhQc','QdQcAh'],[2,'Jc7d2h/QsQc','QsQc']),
 montage('rockets-to-hammer',[-.31,.13,.79],...['AsAd','KcKh','QsQh','AcKs','7d2c'].map((cards,i)=>[i?2+nicknameCuts[i]:0,cards])),
 exhibit('where-trips-live',[.24,.15,-.68],[0,'9hKc4d/9s9d','9s9d9h'],[4,'KdKh4d/KcQs','KcKdKh']),
 exhibit('king-queen-suits',[-.28,.19,.8],[0,'KhQh'],[2,'KsQd'],[3,'KhQh/KsQd']),
 exhibit('read-tee',[.25,.15,-.64],[0,'JsTc/JhTh']),
 exhibit('read-suffix',[-.24,.17,.73],[0,'KsQd/KhQh']),
];

const firstBets=[
 rack('match-or-open',[.24,.15,-.76],[0,[2,1]],[1,[2,1],[2,1]],[2,[2,1],[6,1]],[3,[2,1],[2,1]],[5,[2,1],[2,1],[8,1]]),
 seats('number-the-bets',[-.26,.1,.61],i=>i<2||i===5||i===6?[2]:i<5?[2,5,0]:i<9?[5]:[0]),
 rack('first-in',[.29,.04,-.77],[0,[2,1]],[2,[2,1],[2,1]],[4,[2,1],[6,1]]),
 rack('isolate-or-reraise',[-.28,.09,.73],[0,[2,1],[2,1]],[2,[2,1],[2,1],[10,1]],[3,[1,1],[3,1],[9,1]]),
 rack('fourth-wager',[.19,.16,-.63],[0,[1,1],[3,1]],[1,[1,1],[3,1],[8,1]],[2,[1,1],[3,1],[8,1],[18,1]]),
 rack('cold-call-six',[-.26,.17,.75],[0,[2,1]],[1,[2,1],[6,1]],[3,[2,1],[6,1],[6,1]]),
 seats('middle-caller',[.25,.19,-.86],(i,p)=>i<2?[4]:i===2?[4,5,0]:p<.36?[4]:p<.68?[5]:[0]),
 seats('live-straddle',[-.23,.13,.81],(i,p)=>i===2?sweep(4,p):[3]),
 rack('raise-over-limp',[.27,.17,-.75],[0,[2,1]],[2,[2,1],[2,1],[8,1]]),
 rack('one-three-match',[-.15,.21,.69],[0,[1,1],[3,1]],[1,[1,1],[3,1],[3,1]]),
 rack('match-deuce',[.23,.14,-.7],[0,[2,1]],[1,[2,1],[2,1]]),
];

const postBets=[
 exhibit('keep-betting',[.21,.14,-.84],[0,'AhKh'],[1,'Kd7c2s/AhKh','KdKh'],[2,'AhKh'],[4,'Kd7c2s/AhKh']),
 seats('preflop-lead',[-.22,.13,.76],(i,p)=>i<2?[0,2]:i===2&&p<.39?[0]:[2]),
 rack('check-raise-twenty',[.27,.14,-.71],[0,[13,1]],[2,[13,1],[6,1]],[4,[13,1]],[5,[13,1],[6,1],[20,1]]),
 seats('lead-into-raiser',[-.26,.18,.81],i=>i===0?[0,2]:[2]),
 exhibit('later-streets',[.23,.11,-.78],[0,'Ts6d2c'],[1,'Ts6d2cJs','Js'],[2,'Ts6d2cJs5h','5h']),
 exhibit('float-versus-probe',[-.27,.17,.69],[0,'Kh8s4d/JsTs'],[3,'Kh8s4d'],[4,'Kh8s4d2c','2c']),
 montage('three-barrels',[.28,.14,-.87],[0,'Ad7h3c'],[3.48,'Ad7h3c8h','8h'],[4,'Ad7h3c8h2s','2s']),
 seats('option-to-continue',[-.24,.12,.75],i=>i===2?[2]:[0]),
 exhibit('caller-stabs',[.23,.17,-.83],[0,'9h8h'],[1,'Js6c4d/9h8h']),
 exhibit('aggressor-fires',[-.21,.14,.8],[0,'AsQc'],[1,'Qh7d3h/AsQc']),
];

const boards=[
 exhibit('rainbow-or-connected',[.27,.1,-.73],[0,'Kh7c2s'],[3,'JhTh8c'],[4,'Kh7c2s']),
 montage('both-spades-needed',[-.24,.12,.71],[0,'Ks7d2c'],[5,'Ks7d2c/AsQs'],[5.47,'Ks7d2c4s/AsQs','4s'],[5.74,'Ks7d2c4s8s/AsQs','AsQsKs4s8s'],[6,'Ks7d2c']),
 exhibit('four-or-five',[.19,.15,-.69],[0,'JhTh8c'],[3,'JhTh8c/Ah5h','JhThAh5h'],[4,'Qs8s3s'],[6,'Qs8s3s/As5s','Qs8s3sAs5s']),
 exhibit('texture-change',[-.23,.16,.79],[0,'Ks7d2c'],[4,'JhTh8c'],[6,'JhTh8c9h','9h']),
 exhibit('brick-or-scare',[.21,.09,-.64],[0,'JhTh8c'],[2,'JhTh8c2s','2s'],[3,'JhTh8c'],[4,'JhTh8cQh','Qh']),
 exhibit('two-kinds-of-loss',[-.29,.15,.85],[0,'KdKc/AsAh'],[2,'AhAd/7c2s']),
 exhibit('collision',[.29,.17,-.74],[0,'KcKd'],[2,'KcKd/AsAh']),
 montage('seven-deuce-river-split',[-.27,.17,.67],[0,'AhAd/7c2s'],[2.44,'7d2h9c/AhAd7c2s'],[2.68,'7d2h9cKc/AhAd7c2s'],[2.84,'7d2h9cKc3s/AhAd7c2s','7d2h7c2sKc']),
 montage('three-colors',[.21,.15,-.85],[0,'Kh'],[1.42,'Kh7c'],[1.7,'Kh7c2s']),
 exhibit('two-diamonds-test',[-.21,.11,.82],[0,'Ad8d3s']),
 exhibit('rainbow-test',[.31,.16,-.81],[0,'Kh7c2s']),
];

const discard=(name,lens,...discard)=>({name,lens,discard,place:()=>null});
const tableTalk=[
 discard('into-the-muck',[.22,.16,-.67],3,-1.8,.14),
 exhibit('narrow-selection',[-.25,.11,.74],[0,'Jh9s'],[2,'7c6c/KhTs'],[4,'AsAd']),
 montage('tight-and-loose',[.22,.14,-.78],[0,'AhKh'],[2,'QsQh'],[4,'9h8h'],[5,'As5s'],[6,'KsJs']),
 rack('call-or-pressure',[-.16,.18,.8],[0,[6,1]],[2,[6,1],[6,1]],[3,[6,1]],[4,[6,1],[18,1]]),
 seats('two-perspectives',[.26,.16,-.65],(i,p)=>i===5?p<.51?[0]:[2]:[0,2]),
 discard('unseen-showdown',[-.26,.17,.83],3,-1.17,-.25),
 rack('room-fees',[.24,.11,-.73],[0,[20,5]],[3,[19,5],[1,5]],[4,[1,5]],[5,[10,5],[1,5]]),
 seats('voluntary-only',[-.21,.18,.83],i=>i===3?[1,2]:[5,0]),
 discard('release-hand',[.21,.15,-.72],2,-1.49,.65),
 discard('discarded-king',[-.25,.12,.71],.51,-1.66,.33),
 discard('dealer-collects',[.24,.12,-.85],.26,-1.42,-.34),
];

const overchip=[
 rack('five-and-change',[.22,.15,-.87],[0,[1,25]],[3,[1,5],[1,25]],[5,[1,5],[4,5]]),
 rack('green-silence',[-.28,.12,.73],[0,[1,25]],[3,[1,1],[2,1]],[4,[2,5]],[5,[2,5],[1,25]],[6,[2,5],[3,5]]),
 rack('blind-is-a-bet',[.26,.13,-.81],[0,[1,25]],[2,[2,5],[1,25]],[3,[2,1],[1,25]]),
 rack('name-twenty-five',[-.21,.15,.83],[0,[2,5],[1,25]],[2,[2,5],[3,5]],[3,[2,1],[1,5]],[4,[2,1],[1,25]]),
 rack('unopened-street',[.29,.18,-.72],[0,[1,25]]),
 rack('remove-smallest',[-.23,.16,.77],[0,[1,25],[1,5]],[1,[1,25]],[2,[2,5]],[3,[2,5],[2,1]],[4,[3,5]],[5,[1,25],[1,5]]),
 rack('same-chip-two-rulings',[.22,.17,-.82],[0,[1,25]],[3,[2,5],[1,25]],[4,[1,25]]),
 rack('amount-before-motion',[-.26,.11,.69],[0,[2,5]],[2,[2,5],[1,100]]),
 rack('change-of-twenty',[.2,.16,-.72],[0,[1,5]],[2,[1,5],[1,25]],[3,[1,5],[4,5]]),
 rack('announce-over-eight',[-.29,.14,.76],[0,[8,1]],[1,[8,1],[1,25]]),
 rack('silent-quarter',[.23,.16,-.82],[0,[1,5],[1,25]]),
];

const send=(film,at,column=0)=>({...film,push:(i,p,n)=>n<column?0:ease((i+p-at)*2.7)});
const motion=[
 send(rack('speak-then-slide',[.24,.16,-.79],[0,[12,1]]),5),
 send(rack('movie-call',[-.22,.15,.64],[0,[2,25],[2,25]]),1.27,1),
 send(rack('no-fishing',[.26,.11,-.8],[0,[2,5],[6,5]]),3.47,1),
 send(rack('binding-call',[-.21,.17,.61],[0,[2,5],[2,5]]),4,1),
 send(rack('declare-thirty',[.23,.11,-.76],[0,[6,5]],[4,[15,1],[15,1]]),5.52),
 send(rack('single-push',[-.24,.12,.8],[0,[8,5]]),1.31),
 send(rack('raise-to-thirty-five',[.24,.17,-.7],[0,[2,5],[7,5]]),1.49,1),
 send(rack('bet-twelve',[-.26,.14,.69],[0,[12,1]]),2.68),
 rack('name-forty',[.25,.14,-.79],[0,[8,5]]),
 rack('name-thirty-five',[-.2,.17,.83],[0,[7,5]]),
];

const declare=[
 rack('price-then-call',[.18,.15,-.73],[0,[4,5]],[5,[4,5],[4,5]]),
 exhibit('misread-river',[-.21,.12,.8],[0,'Js9d8d4s3c/QdTd'],[3,'Js9d8d4s3c/QdTd','8d9dTdJsQd']),
 send(rack('verbal-all-in',[.26,.16,-.71],[0,[10,5],[8,25]]),2.1),
 rack('at-least-double',[-.29,.14,.81],[0,[2,5]],[2,[9,5]],[3,[2,5],[4,5]]),
 send(rack('cross-the-line',[.23,.17,-.69],[0,[7,5]]),2.17),
 send(rack('wait-for-decision',[-.24,.18,.72],[0,[4,5]]),2.6),
 rack('conflicting-actions',[.24,.16,-.74],[0,[4,5]],[4,[4,5],[2,25]]),
 rack('larger-than-expected',[-.19,.14,.81],[0,[5,5]],[2,[5,5],[4,25]]),
 rack('mixed-stack-question',[.18,.17,-.69],[0,[3,25],[7,5]]),
 rack('ask-the-count',[-.25,.13,.77],[0,[4,25],[6,5],[3,1]]),
];

const guard=(name,lens,at)=>({name,lens,guard:at,place:()=>null});
const protect=[
 guard('visible-to-dealer',[.25,.17,-.73],1.2),
 seats('skipping-a-player',[-.22,.15,.7],(i,p)=>i===1&&p>.5?[4]:[3]),
 seats('unchanged-action',[.27,.11,-.84],i=>i===2?[3,4]:[5]),
 discard('fold-is-final',[-.25,.18,.77],3,-1.25,.32),
 guard('keep-control',[.19,.12,-.76],1),
 guard('protector-lands',[-.29,.15,.73],2.18),
 discard('unidentifiable',[.26,.11,-.67],2.23,-1.75,.31),
 guard('count-before-you',[-.21,.13,.81],.65),
 seats('wait-for-cutoff',[.24,.14,-.78],()=>[5]),
 guard('pending-decision',[-.19,.14,.66],.33),
];

const showOrder=[
 exhibit('table-both',[.21,.13,-.74],[0,'5s6d7c8dKs'],[1,'5s6d7c8dKs/8h9c'],[2,'5s6d7c8dKs/8h9c','5s6d7c8d9c']),
 exhibit('miscalled-king-split',[-.26,.12,.71],[0,'9d8c5hKd2s/7s6s'],[5,'9d8c5hKd2s/7s6s','9d8c7s6s5h'],[8,'9d8c5hKd2s/7s6s7h6h']),
 seats('aggressor-shows',[.26,.12,-.78],i=>i<2?[0]:[2]),
 seats('checked-river',[-.21,.15,.68],(i,p)=>i===1?sweep(1,p):[0]),
 exhibit('speak-straight',[.22,.18,-.82],[0,'7c6d5sKc2d'],[1,'7c6d5sKc2d/9h8h'],[2,'7c6d5sKc2d/9h8h','9h8h7c6d5s']),
 seats('two-show-orders',[-.25,.13,.83],(i,p)=>i<3?[0]:i<5?[2]:[0,2]),
 montage('turn-up-before-runout-split',[.21,.19,-.71],[0,'AcAd/KhKs'],[1.61,'Qh9h3c/AcAdKhKs'],[1.77,'Qh9h3c6s/AcAdKhKs'],[1.9,'Qh9h3c6s2h/AcAdKhKs']),
 rack('black-green-red',[-.26,.11,.87],[0,[2,100],[4,25],[20,5]],[5,[2,100]],[7,[2,100],[4,25]],[9,[2,100],[4,25],[20,5]]),
 rack('highest-visible',[.22,.14,-.89],[0,[16,1],[3,100],[16,1]]),
 exhibit('show-without-delay',[-.26,.17,.74],[0,'8h7s6dKh2c'],[3,'8h7s6dKh2c/Tc9c','Tc9c8h7s6d']),
 exhibit('find-hidden-straight',[.25,.16,-.73],[0,'8c7d5s6hAc/8s9h','8s8c'],[2,'8c7d5s6hAc/8s9h','9h8s7d6h5s']),
 exhibit('claimed-straight',[-.28,.09,.67],[0,'Jh8d7s5h2c/Jc9s']),
 exhibit('claimed-pair',[.18,.16,-.88],[0,'Ts9d8s7c2h/TcJs']),
];

const privacy=[
 exhibit('private-seven',[.21,.13,-.82],[0,'7c3d'],[5,'Kh7s2c']),
 montage('folded-nine',[-.24,.19,.74],[0,'As9c'],[3.47,'9h9d2s']),
 exhibit('information-leak',[.28,.09,-.72],[0,'9h9d2s/As9c','9c'],[2,'9h9d2s']),
 discard('no-reaction',[-.19,.12,.81],1.16,-1.45,.38),
 exhibit('all-in-privacy',[.25,.1,-.77],[0,'AcKd/QhQs']),
 seats('two-to-three',[-.21,.16,.64],i=>i<3?[2,0]:[2,5,0]),
 seats('silent-rail',[.27,.1,-.81],i=>i<3?[4]:i<5?[2,5,0]:[]),
 exhibit('seven-next',[-.2,.13,.74],[0,'7s2d'],[2,'Jh3c7h']),
 exhibit('two-hearts-out',[.28,.11,-.79],[0,'Jh6h'],[1,'8h4hKs']),
 exhibit('private-fold',[-.24,.18,.67],[0,'7d4s'],[1,'As7h6c']),
];

const manners=[
 send(rack('tidy-ten',[.23,.16,-.72],[0,[10,1]],[5,[10,1],[10,1]]),5,1),
 exhibit('royal-no-pause',[-.24,.18,.66],[0,'QhJhTh3c/AhKh'],[2,'QhJhTh3c/AhKh','AhKhQhJhTh']),
 exhibit('double-check-flush',[.25,.13,-.79],[0,'Kh9h6h4h2h/Th3c'],[2,'Kh9h6h4h2h/Th3c','KhTh9h6h4h']),
 exhibit('show-straight-split',[-.21,.14,.7],[0,'8h7s6dKh2c/Tc9c'],[3,'8h7s6dKh2c/Kd8dTc9c','Kd8dKh8h'],[4,'8h7s6dKh2c/Kd8dTc9c','Tc9c8h7s6d']),
 send(rack('separate-the-call',[.19,.11,-.68],[0,[4,5]],[2,[4,5],[5,5]],[3,[4,5],[4,5]],[4,[8,5]]),3,1),
 exhibit('no-rabbit',[-.24,.11,.72],[0,'Jd7c4sTh']),
 send(rack('one-visible-column',[.27,.17,-.84],[0,[6,5]]),1.2),
 send(rack('match-ten',[-.18,.14,.83],[0,[10,1]],[2,[10,1],[10,1]]),2,1),
 rack('dealer-counts',[.21,.17,-.71],[0,[12,1]]),
 rack('unmixed-call',[-.24,.1,.69],[0,[3,5],[3,5]]),
];

const ruling=[
 guard('protect-and-pause',[.23,.14,-.77],1.17),
 seats('gray-areas',[-.24,.17,.82],()=>[5,0]),
 guard('keep-both',[.27,.14,-.73],.46),
 {...rack('feigned-push',[-.21,.13,.79],[0,[8,5]]),push:(i,p)=>i===2?.77*Math.sin(Math.PI*p):0},
 rack('uncover-high-values',[.23,.1,-.84],[0,[17,1],[17,1]],[3,[17,1],[4,100],[17,1]]),
 send(rack('single-hundred',[-.22,.15,.72],[0,[2,5],[1,100]]),2,1),
 seats('wrong-turn',[.26,.11,-.72],i=>i===2?[0]:[5]),
 rack('fee-ceiling',[-.23,.14,.65],[0,[8,25]],[2,[7,25],[4,5],[1,5]],[3,[7,25],[1,5],[4,5]]),
 guard('summon-floor',[.25,.12,-.68],2.15),
 rack('compare-caps',[-.28,.14,.7],[0,[1,5]],[3,[4,5]]),
 {...rack('pause-and-confirm',[.19,.16,-.81],[0,[4,5],[2,5]]),push:(i,p,n)=>i===1&&n===1?.7*Math.sin(Math.PI*p):0},
 rack('preserve-the-bet',[-.24,.15,.83],[0,[2,25],[3,5]]),
 rack('disputed-raise',[.29,.16,-.78],[0,[4,5],[9,5]]),
];
const pace=[
 seats('leave-time',[-.22,.13,.72],(i,p)=>i===1?sweep(3,p):[5]),
 seats('welcome-the-table',[.28,.08,-.63],()=>[0,1,2,3,4,5]),
 exhibit('lucky-river',[-.26,.11,.74],[0,'Qc7s3d4h/AsAh7d2c'],[2,'Qc7s3d4h7c/AsAh7d2c','7s7c7d']),
 seats('courtesy',[.24,.14,-.71],i=>i<2?[0,5]:[0,1,2,3,4,5]),
 seats('three-places-away',[-.23,.17,.72],(i,p)=>i===3?sweep(3,p*.64):[0]),
 guard('phone-away',[.25,.14,-.79],1.53),
 send(rack('optional-tip',[-.27,.18,.73],[0,[15,5],[1,1]]),2.46,1),
 rack('price-question',[.26,.16,-.73],[0,[6,5]]),
 rack('confirm-twelve',[-.21,.12,.73],[0,[12,1]]),
 rack('dealer-confirms',[.23,.11,-.77],[0,[2,5],[3,1]]),
];
// Omaha has a single hand of four, unlike two Hold'em opponents.
function omaha(name,lens,start){
  const hand=['As','Kc','Qd','Jd'],community=['9s','7s','5s','2s','4c'];
  return {name,lens,extra:[...hand,...community],place:(c,i,p)=>{
    const h=hand.includes(c);
    if(start&&i===3)return h?row(hand.slice(0,2),c,1.03,-.53):row(community,c,1.04,1.14);
    if(!start&&i<5)return row(hand,c,1.4);
    const at=h?row(hand,c,1.04,-.53):row(community,c,1.04,1.14);
    if(start&&i>=5&&(h?hand.slice(0,2):community.slice(0,3)).includes(c)){at[1]+=.1;at[3]+=.22}
    return at;
  }};
}
const online=[
 seats('turn-indicator',[.14,.16,-.73],i=>i<1?[]:[5]),
 rack('read-the-button',[-.27,.15,.76],[0,[4,1]],[2,[4,1],[12,1]]),
 seats('auto-post',[.22,.14,-.76],()=>[1,2],(i,p)=>i===2?ease(p):0),
 exhibit('save-your-clock',[-.24,.17,.81],[0,'7c2d']),
 discard('private-chat',[.22,.14,-.74],2,-1.36,.11),
 rack('call-any-thirty',[-.24,.13,.69],[0,[6,5]],[3,[10,5],[6,5]]),
 exhibit('advance-action',[.21,.17,-.78],[0,'8c3h']),
 exhibit('suit-palette',[-.24,.17,.73],[0,'AsAhAdAc']),
 send(rack('read-call-four',[.22,.13,-.76],[0,[4,1]],[2,[4,1],[4,1]]),2.48,1),
 rack('raise-to-eighteen',[-.23,.11,.68],[0,[18,1]]),
 rack('match-four',[.25,.16,-.8],[0,[4,1]]),
];
const visit=[
 rack('check-stakes',[.25,.12,-.73],[0,[1,1],[2,1]],[2,[4,25],[12,25]]),
 seats('vacancy',[-.23,.16,.64],i=>i===3?[4]:[]),
 rack('limits-on-the-door',[.23,.13,-.76],[0,[1,1],[2,1]],[2,[1,1],[3,1]],[3,[4,25],[12,25]]),
 seats('waiting-list',[-.24,.19,.71],()=>[0,1,2,3,4,5]),
 seats('check-in',[.24,.15,-.67],i=>i<2?[]:[3]),
 seats('must-move',[-.26,.12,.78],(i,p)=>i<2||p<.56?[5]:[2]),
 omaha('read-the-game',[.23,.16,-.64],false),
 exhibit('four-or-two',[-.26,.12,.81],[0,'AsKcQdJd'],[2,'AsKc']),
 omaha('one-spade-short',[.24,.16,-.74],true),
 exhibit('count-private-cards',[-.21,.13,.78],[0,'AsKc'],[3,'AsKcQdJd']),
 rack('two-expenses',[.22,.15,-.71],[0,[20,5]],[2,[19,5],[1,5]],[5,[18,5],[4,1],[1,1]]),
 guard('id-at-the-door',[-.21,.09,.67],1.41),
 rack('session-limit',[.25,.14,-.78],[0,[4,25]]),
 rack('first-buy-in',[-.28,.13,.82],[0,[1,100]],[3,[20,5]]),
 seats('game-running',[.23,.12,-.75],()=>[5,0,1,2,3]),
 rack('compare-minimums',[-.22,.13,.7],[0,[16,5],[20,5]]),
 seats('room-list',[.19,.17,-.81],()=>[2,3,5]),
];
const join=[
 seats('assigned-place',[.27,.11,-.61],i=>i<5?[5]:[2]),
 rack('three-buy-in-paths',[-.24,.17,.78],[0,[1,100]],[2,[20,5]]),
 rack('hundred-at-two',[.21,.12,-.89],[0,[2,1]],[2,[8,25]]),
 rack('start-of-hand',[-.21,.17,.72],[0,[12,5]],[4,[20,5]]),
 rack('runner-in-transit',[.25,.11,-.69],[0,[2,100]],[3,[8,25]]),
 rack('view-the-greens',[-.21,.19,.73],[0,[15,1],[8,5],[4,25]]),
 seats('post-or-wait',[.25,.17,-.78],i=>i<2?[5]:[2]),
 seats('watch-three-hands',[-.17,.12,.68],()=>[2],(i,p)=>Math.min(3,Math.max(0,i-2+p))),
 seats('between-button-small',[.21,.14,-.85],i=>i<4?[0,1]:[2]),
 seats('watch-the-pass',[-.23,.16,.76],i=>i<2?[5,4]:[0],(i,p)=>i===3?ease(p):0),
 seats('wait-for-blind',[.24,.12,-.7],i=>i<2?[3]:[2],(i,p)=>i===2?ease(p):0),
 seats('blind-just-passed',[-.24,.16,.82],()=>[1,2]),
 seats('empty-chair',[.21,.11,-.76],()=>[4]),
];
const stackMath=[
 rack('first-column',[.26,.15,-.8],[0,[20,5],[20,5]],[3,[20,5]],[5,[20,5],[1,25]]),
 rack('three-hundreds',[-.24,.17,.68],[0,[20,5]],[2,[20,5],[10,5],[5,5]],[4,[1,100]],[6,[1,100],[4,25]],[8,[1,100],[4,25],[20,5]]),
 rack('equal-height',[.24,.14,-.81],[0,[20,1],[20,5],[20,25]]),
 rack('loose-blinds',[-.25,.13,.77],[0,[20,5],[20,5],[3,1]]),
 rack('street-by-street',[.23,.19,-.82],[0,[6,5]],[3,[6,5],[4,5],[4,5]],[4,[14,5]]),
 rack('thirty-one-to-sixty-one',[-.25,.17,.72],[0,[1,1],[2,1]],[2,[2,5],[2,5],[1,1],[2,5]],[4,[6,5],[1,1]],[5,[6,5],[1,1],[3,5],[3,5]],[6,[12,5],[1,1]]),
 rack('three-rounds',[.23,.15,-.7],[0,[3,5]],[1,[3,5],[4,5]],[2,[3,5],[4,5],[6,5]]),
 rack('pot-limit-count',[-.26,.14,.71],[0,[8,5]],[1,[8,5],[8,5]]),
 rack('forty-to-eight',[.28,.13,-.81],[0,[20,1],[20,1]],[1,[8,5]]),
 rack('rack-before-cage',[-.17,.15,.72],[0,[20,5],[20,5],[20,5]],[3,[3,100]],[4,[10,25],[10,100]]),
 rack('color-up-first',[.28,.14,-.72],[0,[20,5]],[1,[4,25]],[2,[1,100]]),
 rack('one-twenty-five',[-.26,.11,.83],[0,[20,5]],[1,[20,5],[1,25]]),
 rack('five-tens',[.25,.17,-.7],[0,[5,10],[3,1]]),
 rack('twenty-red-one-green',[-.24,.18,.81],[0,[20,5],[1,25]]),
];
const optional=[
 seats('ask-before-deal',[.24,.15,-.77],i=>i===1?[3]:[0,2]),
 rack('live-four',[-.27,.11,.82],[0,[1,1],[2,1]],[3,[1,1],[2,1],[4,1]],[8,[8,25]]),
 seats('chop-the-blinds',[.28,.19,-.73],()=>[1,2],(i,p)=>i<3?0:i===3?ease(p):1),
 rack('extra-or-return',[-.21,.16,.77],[0,[1,1],[2,1],[4,1]],[2,[1,1],[2,1]]),
 montage('two-distinct-runouts',[.23,.14,-.72],[0,'Qc6h5s'],[2.54,'Qc6h5s/Ks2c'],[3,'Qc6h5s/AsJh'],[4,'Qc6h5s/Ks2cAsJh']),
 exhibit('double-flop',[-.25,.16,.73],[0,'Ks6h4d'],[3,'Ks6h4d/8d2cTs']),
 rack('same-pot-halves',[.22,.13,-.79],[0,[12,5]],[2,[6,5],[6,5]]),
 seats('mutual-consent',[-.16,.13,.8],()=>[2,0]),
 rack('one-pot-only',[.21,.16,-.83],[0,[18,5]]),
 exhibit('remaining-cards',[-.23,.09,.71],[0,'JhTc3s']),
];
const rehearse=[
 seats('find-price',[.22,.13,-.78],i=>i<2?[1]:[0,1]),
 seats('right-of-you',[-.24,.17,.69],i=>i===3?[0,1]:[1]),
 seats('locate-button',[.21,.11,-.76],i=>i<2?[1]:[0]),
 rack('one-to-six',[-.22,.17,.81],[0,[1,1]],[2,[1,1],[2,1],[6,1]],[3,[1,1],[5,1],[6,1]],[5,[6,1],[10,1]]),
 rack('subtract-your-post',[.18,.12,-.78],[0,[2,1],[7,1]],[1,[2,1],[5,1],[7,1]]),
 seats('practice-round',[-.23,.16,.77],(i,p)=>sweep(3,p)),
 exhibit('holdem-confirmed',[.22,.15,-.74],[0,'JsTs']),
 guard('protect-at-arrival',[-.23,.12,.71],5.2),
 rack('leave-between-hands',[.25,.17,-.83],[0,[10,25],[10,5]],[4,[3,100]]),
 seats('decision-first',[-.29,.12,.74],i=>i===1?[0]:[2]),
 rack('read-lit-price',[.22,.13,-.74],[0,[14,1]]),
 seats('practice-quiz',[-.26,.16,.72],()=>[5]),
];

function matrix(name,lens,...cues){
 const takes=cues.map(([at,zone,pair])=>({at,zone,cards:pair.match(/../g)}));
 function select(i,p){return takes.findLast(t=>t.at<=i+Math.min(.999,p))}
 return {name:name+'-enamel',lens,extra:takes.flatMap(t=>t.cards),chart:(i,p)=>select(i,p).zone,place:(code,i,p)=>{
   const cards=select(i,p).cards,index=cards.indexOf(code);
   if(index===-1)return null;
   if(cards.length===3)return pose(1.82+(index-1)*.98,.36,.91,.15);
   const side=index%2-.5;
   return pose(1.98+side*1.17,cards.length>2?(index<2?1.21:-.48):.36,1.04,.15,-side*.1);
 }};
}
const charts=[
 matrix('find-suited',[.17,.11,-.81],[0,['AKs'],'AsKs'],[2,'pairs','AsAd'],[3,['AKs','AKo'],'AsKsAhKd'],[4,['AKs'],'AsKs']),
 matrix('collapse-to-classes',[-.19,.17,.69],[0,['AKs','AKo'],'AsKsAhKd'],[3,['AA','22'],'AsAh2d2c'],[4,['AKs','AKo'],'AsKsAhKd']),
 matrix('suit-indifference',[.17,.1,-.74],[0,['AKs'],'AsKsAhKh'],[3,'pairs','AsAd'],[4,'suited','AsKs'],[5,'offsuit','AhKd']),
 matrix('diagonal-to-suited',[-.16,.13,.8],[0,'pairs','AsAh'],[2.51,'pairs','2d2h'],[4,'suited','AsKs'],[5.44,'suited','QdJd'],[5.75,'suited','7h6h']),
 matrix('lower-left',[.14,.15,-.73],[0,'offsuit','AsKd'],[2.46,'offsuit','KhQs'],[2.72,'offsuit','7d2s']),
 matrix('travel-ace-row',[-.17,.09,.76],[0,['AA','KK','QQ','AKs','AKo'],'AsAhKdKh'],[2,'top','AhQh'],[2.63,['A2s'],'Ah2h'],[3,'pairs','AsAh'],[3.66,['22'],'2c2d']),
 matrix('range-as-set',[.16,.12,-.69],[0,['AA'],'AcAd'],[1,['AA','KK','QQ','AKs','AKo'],'AcAdAsKs']),
 matrix('weight-per-cell',[-.16,.09,.74],[0,['K9s'],'Kh9h'],[3,['K9o'],'Kh9d']),
 matrix('mirror-row-column',[.13,.13,-.72],[0,['AKs'],'AsKs'],[3,['AKo'],'AhKc'],[5,['AKs','KQs','QJs'],'AsKsQhJh']),
 exhibit('two-blocked-aces',[-.23,.16,.81],[0,'AsAcAhAd'],[2,'As/AcAhAd'],[3,'AsAh/AcAd','AcAd']),
 matrix('zone-rehearsal',[.18,.12,-.77],[0,'pairs','TsTh'],[1.3,'suited','JsTs'],[1.67,'offsuit','QhTd']),
 matrix('ace-king-neighbors',[-.17,.16,.65],[0,['AA'],'AsAc'],[1.44,['AKs'],'AhKh'],[1.78,['AKo'],'AsKd'],[2,['AKs','AKo'],'AhKhAsKd']),
 matrix('quiz-aq',[.17,.13,-.78],[0,[],'AhQc']),
 matrix('quiz-ak-suffix',[-.13,.14,.7],[0,[],'AcKcAdKh']),
];

const groups=[
 'AA KK QQ JJ AKs AKo',
 'TT 99 88 AQs AJs ATs KQs KJs KTs QJs QTs JTs AQo AJo KQo',
 '77 66 A9s A8s A7s A6s K9s K8s Q9s J9s T9s 98s ATo A9o A8o KJo KTo QJo QTo JTo',
 '55 44 33 22 A5s A4s A3s A2s K7s K6s K5s K4s K3s K2s Q8s Q7s Q6s Q5s Q4s J8s J7s J6s T8s T7s 97s 87s 86s 76s 75s 65s 54s A7o K9o Q9o J9o T9o 98o'
].map(s=>s.split(' '));
const ranksForGrid=[...'AKQJT98765432'];
const weakCells=ranksForGrid.flatMap((a,i)=>ranksForGrid.slice(i+1).flatMap(b=>[a+b+'s',a+b+'o'])).filter(h=>!groups.flat().includes(h));
const tiersFilm=[
 exhibit('aces-against-seven',[-.18,.14,.8],[0,'AcAh/7s2h'],[1,'AcAh/7s2h','AcAh'],[3,'AcAh'],[5,'7s2h']),
 matrix('sort-two-examples',[.19,.13,-.7],[0,[],'AhAdKsQs'],[2,groups[0],'AhAd'],[3,groups[1],'KsQs'],[4,['AA','KQs'],'AhAdKsQs']),
 matrix('three-duties',[-.15,.12,.76],[0,groups[0],'KsKh'],[2.32,groups[3],'8c7c'],[2.67,weakCells,'7s2d']),
 matrix('complement-of-four',[.14,.1,-.67],[0,groups.flat(),'AsKs5d4d'],[2,weakCells,'9c4h']),
 matrix('decoding-intervals',[-.17,.14,.7],[0,['TT','99','88'],'ThTc8d8s'],[4,['AQs','AJs','ATs'],'AhQhAdTd'],[6,['JTs','T9s','98s','87s','76s'],'JsTs7h6h'],[8,'pairs','6c6dAsAd'],[9,['66','77','88','99','TT','JJ','QQ','KK','AA'],'6c6dAsAd'],[9.3,['A7s','A8s','A9s','ATs','AJs','AQs','AKs'],'As7sAcKc'],[9.71,['AQs','AQo','AKs','AKo'],'AsQcAdKd']),
 matrix('first-six',[.16,.14,-.76],[0,groups[0],'AsAc'],[2,groups[0],'KsKhQhQd'],[2.43,groups[0],'JsJd'],[2.63,groups[0],'AsKsAhKc']),
 matrix('broadway-band',[-.17,.1,.74],[0,groups[1],'ThTd'],[2.15,groups[1],'AcQcKhTh'],[2.55,groups[1],'QdJdJsTs'],[2.78,groups[1],'AsJdKsQc']),
 matrix('third-shelf-cues',[.13,.16,-.78],[0,groups[2],'7h7c'],[2.24,groups[2],'Ks8s9c8c'],[2.59,groups[2],'Ac8dJcTh'],[3,groups[2],'AhTdKsJd'],[4,groups[2],'QhJd']),
 matrix('speculative-fringe-v2',[-.12,.09,.65],[0,groups[3],'5s5d2c2h'],[2.12,groups[3],'Ad5dKh2h'],[2.4,groups[3],'Qd4dJc6c'],[2.59,groups[3],'9h7h5s4s'],[2.81,groups[3],'7s5s5h4h'],[3,groups[3],'Ac7s9s8c'],[4,groups[3],'8s7s']),
 matrix('weak-and-exceptions',[.12,.11,-.69],[0,weakCells,'7h2d'],[4,weakCells,'As6hAc2d'],[4.6,weakCells,'Kd5h9s4d'],[7,['A6o','A5o','A4o','A3o','A2o','64s'],'Ad2s6c4c']),
 seats('seat-unlocks',[-.26,.19,.84],i=>i<2?[3,4,5,0]:i===2?[3]:i===3?[0]:i<6?[3,4,5,0]:[[3],[4],[5],[0],[3,4,5,0]][i-6]||[0]),
 matrix('discard-low-off',[.17,.11,-.68],[0,weakCells,'Qd4sJc3d'],[2,['72o','94o'],'7h2d9c4s']),
 exhibit('contrast-made-pair',[-.24,.1,.86],[0,'AsAd/7h2c'],[2,'AsAd/7h2c','AsAd'],[3,'AsAd/7h2c','7h2c']),
 exhibit('quiz-jacks-or-ace',[.18,.14,-.75],[0,'AsKs/JdJc'],[2,'AsKs'],[3,'JdJc']),
 exhibit('quiz-preflop-pair',[-.22,.12,.86],[0,'AhAc'],[3,'7h2c'],[4,'AhKh'])
];

const connections=[
 exhibit('neighboring-hearts',[.15,.13,-.8],[0,'8h7h'],[1,'Kh4h2h/8h7h'],[2,'Tc9d6s/8h7h'],[3,'8h7h']),
 exhibit('split-credit',[-.21,.15,.87],[0,'As5s/9h8h'],[2,'TcJdQsKhAc/As5s9h8h'],[3,'As5s/9h8h']),
 exhibit('same-ranks-new-suit',[.23,.12,-.76],[0,'As5s'],[3,'As5d'],[4,'As5d/Ah5h'],[6,'Ks9s2d/As5s']),
 montage('three-vs-two',[-.24,.11,.7],[0,'8c7c'],[2,'Ac5cQc/8c7c'],[2.33,'Ac5cQd/8c7c'],[2.75,'Ac5cQd3c/8c7c','3c']),
 montage('two-chances',[.13,.16,-.77],[0,'Kh9h2c/Ah5h'],[1.61,'Kh9h2c8s/Ah5h'],[1.83,'Kh9h2c8sJh/Ah5h','Jh']),
 montage('running-diamonds',[-.25,.15,.83],[0,'Kd4s2c/8d7d'],[2.41,'Kd4s2c3d/8d7d','3d'],[2.73,'Kd4s2c3dQd/8d7d','3dQd'],[3,'Kd4s2c/8d7d']),
 montage('overflush',[.22,.12,-.73],[0,'As5s/7s4s'],[2,'Ks9s2s/As5s7s4s'],[2.56,'Ks9s2sQh3d/As5s7s4s','As']),
 montage('four-ways-two-ways',[-.14,.14,.75],[0,'9s8s'],[1,'QdJcTh/9s8s'],[1.12,'JdTc7c/9s8s'],[1.21,'Td7d6h/9s8s'],[1.29,'7h6c5d/9s8s'],[1.43,'9s6s'],[1.56,'Td8c7h/9s6s'],[1.68,'8c7h5d/9s6s'],[1.84,'8c5dQh/9s6s']),
 montage('concealed-two-pair',[.21,.12,-.78],[0,'Ts9s'],[1.11,'9h8h'],[1.2,'8c7c'],[1.29,'7d6d'],[1.58,'5s8h9c/7d6d'],[1.81,'Kh7s6c/7d6d']),
 montage('two-ends',[-.18,.09,.79],[0,'JsTs'],[1.34,'9h8c2h/JsTs'],[1.55,'9h8c2h7s/JsTs','7s'],[1.77,'9h8c2hQd/JsTs','Qd'],[2,'KhQc/7s6s']),
 montage('too-far-apart',[.15,.15,-.77],[0,'9d3d'],[1.17,'Jh3h'],[1.4,'Kd8d5d/9d3dAd4d'],[1.71,'9h6c2s/9d3d'],[2,'9d3d']),
 exhibit('two-routes-for-eight',[-.16,.11,.73],[0,'8h7h'],[1,'Kh4h2h/8h7h'],[2,'Tc9d6s/8h7h']),
 exhibit('quiz-five-six',[.19,.13,-.69],[0,'6s5s'],[3,'4d3c2h/6s5s'],[4,'9h3c2d/6s5s']),
 exhibit('quiz-eight-seven',[-.2,.09,.71],[0,'8h7h'],[3,'2c3s4d/8h7h'],[4,'6s9dTc/8h7h'],[5,'9hJcKs/8h7h'])
];

const kickersFilm=[
 exhibit('compare-nine-to-king',[.13,.13,-.8],[0,'Ad5s/AhKc'],[1,'As9c3d2h8s/Ad5sAhKc'],[2,'As9c3d2h8s/Ad5sAhKc','9cKc'],[3,'Ad5s'],[5,'As9c3d2h8s/Ad5s'],[7,'As9c3d2h8s/Ad5sAhKc','Kc9c']),
 montage('dominated-high-card',[-.21,.17,.75],[0,'Ad5c/AsQs'],[2.53,'Kh8d/KsJs'],[3,'Ad5c'],[5,'Ac9d3s/Ad5c'],[7,'Ac9d3s/Ad5cAsQs','Qs']),
 montage('unseen-fives-cues',[.22,.1,-.73],[0,'Ad5c/AsQs'],[3,'Ac9d3s/Ad5cAsQs','AcAdAs'],[5,'Ac9d3s/Ad5cAsQs','5c'],[7,'Ac9d3s5s/Ad5cAsQs','5s'],[8,'Ac9d3s5d/Ad5cAsQs','5d'],[9,'Ac9d3s5h/Ad5cAsQs','5h'],[10,'Ac9d3s5hQh/Ad5cAsQs','QhQs']),
 exhibit('miss-and-connect',[-.15,.14,.81],[0,'Ad9c/AsKh'],[1,'Qc7c2d/Ad9cAsKh'],[2,'Ah7c2d/Ad9cAsKh','Kh']),
 exhibit('queen-redraw',[.2,.16,-.78],[0,'Ah9c3d/Ac5cAdQs'],[1,'Ah9c3d5s/Ac5cAdQs','5s5c'],[2,'Ah9c3d5sQh/Ac5cAdQs','QsQh']),
 rack('future-streets',[-.19,.1,.73],[0,[3,5],[3,5]],[2,[9,5],[9,5]],[3,[15,5],[15,5]],[4,[20,5],[20,5]]),
 montage('set-over-set',[.18,.15,-.76],[0,'KsTh'],[2,'KhTd'],[2.23,'QsTc'],[2.4,'JdTs'],[2.68,'As8c'],[3,'5c5s'],[4,'Kd5h2c/5c5s'],[4.69,'Kd5h2c/5c5sKcKh','KcKhKd']),
 montage('test-top-pair',[-.17,.15,.72],[0,'KdJs'],[3,'Kc8d3s/KdJs'],[4,'KdJs'],[5,'As9c'],[5.4,'KdJs'],[5.75,'QcJd']),
 montage('wheel-versus-flush',[.21,.11,-.83],[0,'As5s'],[2,'2c3s4d/As5s'],[2.5,'2c3s4d/As5d'],[3,'2s7sKs/As5s'],[4,'2s7sKs/As5d'],[4.57,'2s7sKs9s/As5d','9s']),
 exhibit('best-five-kicker',[-.16,.12,.77],[0,'Ac5d/AsKh'],[2,'Ad9c3h2s8d/Ac5dAsKh'],[3,'Ad9c3h2s8d/Ac5dAsKh','9cKh']),
 exhibit('quiz-queen-eight',[.16,.14,-.73],[0,'Ac9s6h3c2d/AsQdAh8c']),
 exhibit('quiz-rank-kickers',[-.19,.09,.76],[0,'Ac5h'],[1,'Ac5h/AsKd'],[2,'Ah9d3s2c8h/Ac5hAsKd'])
];

const foldingFilm=[
 exhibit('no-suit-no-run',[.21,.11,-.8],[0,'7c2d']),
 seats('voluntary-entry',[-.28,.18,.91],i=>i===2?[2]:i===4?clock.map((_,i)=>i):[3,4,5,0],(i,p)=>i===4?.21*p:0),
 rack('quarter-of-hands',[.18,.12,-.78],[0,[5,1],[15,1]],[2,[4,1],[16,1]],[3,[5,1],[15,1]]),
 montage('saved-open',[-.21,.1,.69],[0,'Js5d/Qc7h'],[2,'Js5d'],[2.5,'Qc7h'],[3,'Js5d/Qc7h']),
 seats('credit-for-a-raise',[.26,.16,-.87],i=>i===1?[3]:[4,5,0,1,2],(i,p)=>.22*p),
 montage('boredom-cycle',[-.23,.11,.82],[0,'7c2h'],[1,'Js5c'],[1.2,'Qd4s'],[1.38,'9s3h'],[1.52,'Kc2h'],[1.68,'Th7c']),
 montage('middle-pair-call',[.22,.15,-.73],[0,'Kh8d3s/8c9c'],[1.28,'Kh8d3s2h/8c9c'],[1.48,'Kh8d3s2h4d/8c9c'],[2,'AcAh/KsQs'],[3,'Kh8d3s2h4d/8c9c']),
 seats('watch-tight-blinds',[-.29,.2,.92],(i,p)=>i===1&&p<.6?[1,2]:[0],(i,p)=>.25*(i+p)),
 exhibit('let-seven-go',[.25,.1,-.82],[0,'7d2c']),
 rack('posted-two',[-.16,.15,.74],[0,[2,1],[18,1]]),
 exhibit('quiz-folded-stack',[.19,.13,-.83],[0,'7s2c'])
];

const firstRaiseFilm=[
 exhibit('unopened-queens',[.23,.12,-.87],[0,'QdQc']),
 exhibit('limp-example',[-.18,.14,.71],[0,'AcJd']),
 rack('risk-five-to-win-three-cues',[.13,.16,-.79],[0,[1,1],[2,1]],[3,[5,1],[1,1],[2,1]]),
 seats('last-option',[-.21,.14,.81],i=>i===4?[0,1,2]:[2]),
 seats('field-expansion',[.29,.19,-.87],(i,p)=>i===4&&p<.52?[3,0]:[3,4,5,0,2],(i,p)=>.15*p),
 seats('isolate-the-limper',[-.27,.14,.85],i=>i<4?[3]:[3,5]),
 montage('overlimp-threes',[.18,.1,-.69],[0,'3c3s'],[2,'3c3s'],[2.61,'Qd3d7s/3c3s'],[3,'3c3s']),
 matrix('raise-or-release',[-.16,.12,.76],[0,['KQs'],'KhQh'],[2,['KQs','88','AA'],'KhQh8c8s'],[3,['AA'],'AsAc']),
 montage('identical-sizing',[.22,.11,-.74],[0,'AhAc'],[2,'AhAc/7s8sTcJd'],[3,'KhQh'],[3.51,'8s8d'],[3.75,'AhAc']),
 exhibit('first-in-queens',[-.16,.13,.8],[0,'QsQd']),
 rack('quiz-price-to-see',[.21,.15,-.85],[0,[1,1],[2,1]],[4,[1,1],[2,1],[2,1]],[5,[1,1],[2,1],[6,1]]),
 exhibit('quiz-preflop-win',[-.25,.14,.87],[0,'QhQs'])
];

const earlySix=[...groups[0],...groups[1],...groups[2].filter(h=>!h.endsWith('o')&&h!=='K8s'),'55','A5s','A4s','A3s','A2s'];
const earlyNine=earlySix.filter(h=>!['66','55','AJo','A7s','A6s','Q9s','J9s','T9s','98s'].includes(h));
const earlyFilm=[
 exhibit('weak-king-up-front',[.23,.14,-.74],[0,'Kc8d'],[1,'Kc8d/KhQs'],[3,'Kc8d']),
 {...exhibit('five-or-eight',[-.22,.15,.77],[0,'AhJs/KdQd']),table:(i,p)=>i>=3?null:i===1&&p>.58?{labels:nine,lit:[4,5,6,7,8,0,1,2],turn:0}:{labels:clock,lit:[4,5,0,1,2],turn:0},place:(c,i)=>i<3?null:row(['Ah','Js','Kd','Qd'],c,1.28)},
 ring('early-and-early-plus',[.26,.16,-.79],(i,p)=>i<2?p<.55?[3,8]:[3,0]:[3,4]),
 matrix('six-handed-core-cues',[-.15,.14,.74],[0,earlySix,'AsAh'],[2,earlySix,'5c5h'],[2.39,earlySix,'AdKdQhJh'],[2.82,earlySix,'AsQcKdQh'],[3,earlySix,'Ah2h'],[3.68,earlySix,'Ts9s9d8d']),
 matrix('tighten-to-nine',[.16,.12,-.67],[0,earlySix,'AdJc'],[2,earlyNine,'AcKc'],[3,earlyNine,'6d6hAdJc'],[3.68,earlyNine,'Qd9d9s8s'],[4,earlyNine,'AsThKdJh'],[5.62,earlyNine,'QcJdJsTh']),
 montage('high-board-contact',[-.15,.14,.77],[0,'Ad8c3h/AsKs'],[1.46,'Kc7s2h/AsKs'],[1.76,'Qc8c4s/QsQh'],[2,'Kc7s2h/KhKd']),
 matrix('offsuit-filter',[.16,.09,-.72],[0,earlySix,'As8cKh7s'],[2,earlySix,'AhQdAcKc']),
 montage('defending-the-core',[-.22,.11,.72],[0,'KdKc'],[1.5,'AsAc'],[1.83,'QhQs']),
 montage('five-behind-king',[.23,.09,-.82],[0,'Kd8s'],[2,'Kd8s/KhJd'],[2.67,'Kd8s/9h9c'],[3,'Kd8s']),
 ring('quiz-full-ring-count',[-.23,.15,.74],()=>[3]),
 seats('quiz-first-seat',[.28,.17,-.86],()=>[3])
];

const suitedExpansion='K8s K7s Q8s J8s T8s 97s 87s 76s 65s 54s'.split(' ');
const middleCore=[...earlySix,...suitedExpansion,'44','33','ATo','KJo','QJo'];
const middleFilm=[
 matrix('pair-of-nines',[.17,.1,-.78],[0,['99'],'9c9d'],[2,middleCore,'9c9d'],[3,['99'],'9c9d']),
 {...exhibit('find-the-hijack',[-.24,.15,.8],[0,'8s7s/4d4c']),table:i=>i>=3?null:i===2?{labels:nine,lit:[7],turn:0}:{labels:clock,lit:[4],turn:0},place:(c,i)=>i<3?null:row(['8s','7s','4d','4c'],c,1.3)},
 matrix('walk-down-pairs',[.18,.12,-.79],[0,earlySix,'5c5s'],[1.52,middleCore,'4d4h3c3s'],[2,['44','33'],'4d4h3c3s'],[4,['22'],'2c2d'],[5,middleCore,'4d4h3c3s']),
 matrix('expand-suited',[-.13,.13,.75],[0,suitedExpansion,'Ks8sKd7d'],[2,suitedExpansion.slice(0,5),'Qd8dJc8c'],[2.65,['T8s'],'Ts8s'],[4,suitedExpansion.slice(5),'9c7c8d7d'],[4.66,suitedExpansion.slice(5),'7h6h5d4d']),
 matrix('three-off-additions',[.15,.1,-.78],[0,['ATo','KJo','QJo'],'AsTcKsJd'],[2,middleCore,'QcJd'],[2.46,middleCore,'As9cKh9d']),
 matrix('ten-plus-three-cues',[-.18,.13,.71],[0,earlySix,'AsAh'],[1.62,suitedExpansion,'Kh8h5s4s'],[2.59,['44','33'],'4h4s3c3s'],[2.74,['ATo','KJo','QJo'],'AhTsKcJd']),
 matrix('four-suits-one-cell',[.16,.14,-.74],[0,['76s'],'7c6c7d6d'],[1.44,['76s'],'7h6h7s6s']),
 seats('pressure-on-left',[-.27,.16,.87],i=>i===0?[4]:i===3?[4,5,0]:[5,0],(i,p)=>.16*p),
 ring('nines-two-positions',[.22,.17,-.81],i=>i===2?[4,5,6,7,8,0,1,2]:[8,0,1,2]),
 exhibit('quiz-seven-six',[-.26,.14,.86],[0,'7h6h']),
 exhibit('quiz-two-nines',[.19,.13,-.78],[0,'9s9h'])
];

const cutoffCore=[...middleCore,...'22 K6s K5s Q7s J7s T7s 86s 75s 64s A9o KTo QTo JTo'.split(' ')];
const buttonCore=[...cutoffCore,...'K4s K3s K2s Q6s Q5s Q4s J6s T6s 96s 85s 53s 43s A8o A7o A6o A5o A4o A3o A2o K9o Q9o J9o T9o T8o 98o 87o'.split(' ')];
const lateFilm=[
 exhibit('ace-seven-near-button',[.23,.12,-.78],[0,'Ac7c']),
 {...exhibit('cutoff-to-button',[-.22,.15,.8],[0,'Kh5h/7d6d']),table:i=>i>=3?null:{labels:clock,lit:i===1?[0,1,2]:[1,2],turn:0},place:(c,i)=>i<3?null:row(['Kh','5h','7d','6d'],c,1.24)},
 seats('act-after-the-blinds',[.28,.18,-.84],(i,p)=>i===1?p<.5?[1,2]:[0]:[5,0]),
 matrix('cutoff-blueprint-cues',[-.13,.14,.7],[0,cutoffCore,'Ks5s'],[2,cutoffCore,'2s2hAd2d'],[2.45,cutoffCore,'Ks5sQd7d'],[2.81,cutoffCore,'Jh7h'],[3,cutoffCore,'Th7h9d7d'],[3.43,cutoffCore,'8c6c5s4s'],[3.71,cutoffCore,'Ah9dKcTs'],[4,cutoffCore,'QdThJcTd']),
 matrix('button-blueprint',[.14,.11,-.74],[0,buttonCore,'Qd4d'],[3,buttonCore,'2d2sAh2h'],[3.44,buttonCore,'Kd2dQs4s'],[3.81,buttonCore,'Jh6hTc6c'],[4,buttonCore,'9c6c8h5h'],[4.37,buttonCore,'6h4h4s3s'],[4.7,buttonCore,'As2dKc9s'],[5,buttonCore,'Qd9cJd9h'],[5.57,buttonCore,'9h8d8s7c']),
 seats('adjust-to-the-blinds',[-.24,.16,.85],i=>i<2?[0]:[1,2]),
 matrix('pressure-trims',[.15,.13,-.7],[0,buttonCore,'Qs9h'],[2,buttonCore,'Ac7s'],[3,buttonCore.filter(h=>!['Q9o','A7o'].includes(h)),'Qs9hAc7s']),
 matrix('three-profitable-candidates',[-.17,.09,.77],[0,buttonCore,'Kh5h'],[3,['K5s'],'Kh5h'],[3.43,['86s'],'8d6d'],[3.7,['A8o'],'Ac8d'],[4,buttonCore,'As8d']),
 exhibit('ace-seven-plan',[.22,.11,-.83],[0,'Ah7h']),
 seats('quiz-vacant-button',[-.29,.16,.86],i=>i?[5,2]:[0]),
 seats('quiz-both-call',[.24,.15,-.84],()=>[1,2,0])
];

const sizesFilm=[
 rack('blind-units',[.24,.15,-.85],[0,[1,1],[2,1]],[5,[1,1],[2,1],[6,1]]),
 montage('sizing-tell-cues',[-.19,.15,.73],[0,'8s8h/AsAh'],[3,'8s8h'],[3.55,'AsAh'],[4,'8s8h/AsAh']),
 rack('online-open',[.22,.11,-.76],[0,[1,1],[2,1]],[4,[1,1],[2,1],[5,1]],[5,[6,1],[2,1]]),
 rack('live-one-three',[-.19,.14,.83],[0,[1,1],[3,1]],[3,[1,1],[3,1],[9,1]],[4,[1,1],[3,1],[12,1]]),
 rack('add-two-limpers',[.21,.16,-.8],[0,[2,1],[2,1]],[3,[6,1],[2,1],[2,1]],[5,[10,1],[12,1]]),
 seats('blind-battle',[-.25,.19,.86],(i,p)=>i<2?[1,2]:i===2?[2]:i===3?[1]:[1,2]),
 rack('three-blind-option',[.17,.16,-.81],[0,[1,1],[2,1]],[2,[6,1],[2,1]]),
 rack('charge-for-position',[-.19,.14,.79],[0,[5,1],[2,1]],[2,[6,1],[2,1]]),
 montage('avoid-cheap-completes',[.19,.11,-.79],[0,'9d3c'],[2.36,'Jh4d'],[2.56,'Ks2d'],[4,'AcAd'],[5,'7h6h'],[6,'AcAd/7h6h']),
 rack('declare-six',[-.2,.12,.83],[0,[1,1],[2,1]],[1,[1,1],[2,1],[6,1]],[2,[6,1]]),
 rack('quiz-twelve',[.18,.14,-.76],[0,[2,1],[4,1]],[1,[2,1],[4,1],[12,1]]),
 rack('quiz-open-six',[-.18,.13,.71],[0,[1,1],[2,1]],[1,[1,1],[2,1],[6,1]])
];

const gapFilm=[
 exhibit('king-jack-v-opener',[.22,.12,-.83],[0,'KcJd'],[2,'KcJd/KhQs'],[3,'KcJd']),
 matrix('same-ten-different-price',[-.15,.12,.73],[0,cutoffCore,'AdTc'],[3,earlySix,'AdTc'],[5,['AKo','AQo','AJo'],'AdTcAhKc'],[7,[],'AdTc']),
 rack('cold-call-cost-cues',[.16,.15,-.71],[0,[1,1],[2,1],[5,1]],[6,[8,1],[5,1]],[8,[13,1]]),
 seats('caller-cannot-win-yet',[-.27,.18,.79],i=>i<4?[3]:[3,5]),
 matrix('early-versus-random',[.16,.13,-.76],[0,earlySix,'AdTc'],[3,[],'7s3c'],[4,earlySix,'AsKsQhQd'],[5,earlySix,'AdTcAhKs']),
 rack('include-your-call',[-.2,.13,.81],[0,[8,5],[2,5]],[3,[10,5]],[5,[5,5],[5,5]]),
 montage('suited-ace-jack',[.25,.13,-.79],[0,'AhJh/AdJc'],[2,'AhJh'],[2.51,'Kh8h3s/AhJh'],[2.72,'Kh8h3s4h/AhJh']),
 matrix('tight-opener-gap',[-.14,.11,.72],[0,earlySix,'KsJd'],[2,earlySix,'KcJdQsJh'],[2.55,earlySix,'AcTdAh9s']),
 matrix('who-raised',[.18,.12,-.69],[0,buttonCore,'Qd9s'],[4,earlySix,'AsQc'],[5,buttonCore,'Kh5h']),
 exhibit('domination-cost',[-.19,.16,.81],[0,'AcTd/KhJs'],[2,'6h6s/8d7d']),
 montage('two-better-kings',[.22,.11,-.75],[0,'KhJc'],[2,'KhJc/AsKd'],[2.53,'KhJc/KcQd']),
 exhibit('quiz-reassess-kj',[-.19,.12,.77],[0,'KdJc']),
 exhibit('quiz-king-high-flop',[.24,.14,-.85],[0,'KhJs'],[1,'Ks7c2d/KhJs'],[3,'Ks7c2d/KhJsQcJd'],[4,'Ks7c2d/KhJsAc9d'],[5,'Ks7c2d/KhJsAcKd'])
];

const reraisedFilm=[
 rack('six-to-eighteen',[.22,.15,-.84],[0,[2,1]],[1,[2,1],[6,1],[18,1]],[4,[2,1],[6,1]],[6,[2,1],[6,1],[18,1]]),
 exhibit('value-queens',[-.23,.13,.8],[0,'QdQh'],[5,'As5s/QdQh']),
 montage('count-without-an-ace',[.19,.16,-.78],[0,'AsKs/AdKc'],[2,'QsQd/AsKs'],[2.69,'JsJd/AhQh'],[5,'As5s'],[6,'AcAdAhAs/KcKdKhKs'],[7,'AcAdAh/KcKdKhKs'],[8,'As5s/AcAdAh','As']),
 rack('four-times-open',[-.2,.14,.73],[0,[5,1]],[3,[5,1],[20,1]]),
 exhibit('charge-with-queens',[.18,.13,-.73],[0,'QsQc']),
 matrix('add-light-hands',[-.13,.12,.7],[0,['AA','KK','QQ','AKs','AKo'],'AsAhQsQh'],[2,['A5s','A4s','KTs'],'Ah5hKdTd'],[3,['A4s'],'As4s']),
 montage('ace-removal',[.21,.14,-.78],[0,'AcAdAhAs'],[1,'As/AcAdAh','As'],[2,'As5s/Ah4h'],[3,'As5s/AcAdAh'],[3.53,'Ks8s3d/As5s'],[3.77,'2d3s4c/As5s']),
 exhibit('below-call-threshold',[-.2,.16,.75],[0,'Ah4h'],[2,'Ah4h/KsTs'],[3,'Ah4h']),
 seats('avoid-tight-raises',[.23,.16,-.82],i=>i?[3]:[5,0]),
 rack('rebuild-the-sequence',[-.17,.13,.74],[0,[2,1]],[2,[2,1],[6,1]],[3,[2,1],[6,1],[18,1]]),
 rack('quiz-raise-to-fifteen',[.23,.15,-.8],[0,[1,1],[2,1]],[1,[2,1],[5,1],[15,1]]),
 rack('quiz-count-the-bets',[-.21,.17,.79],[0,[2,1]],[1,[2,1],[6,1],[18,1]])
];

const blindFilm=[
 rack('already-posted',[.21,.15,-.8],[0,[2,1]],[3,[2,1],[5,1]],[5,[2,1],[3,1]]),
 exhibit('defend-suited',[-.25,.12,.82],[0,'Kd7d/9c7c'],[3,'Kd7d'],[4,'9c7c']),
 rack('one-and-a-half-more',[.21,.13,-.78],[0,[5,1],[1,1],[2,1]],[3,[8,1],[3,1]],[6,[11,1]]),
 rack('discount-denominator',[-.21,.11,.8],[0,[8,1],[3,1]],[3,[11,1]]),
 rack('no-blind-posted',[.19,.12,-.76],[0,[8,1],[5,1]],[2,[13,1]]),
 rack('larger-open-price',[-.15,.15,.81],[0,[6,1],[1,1],[2,1]],[1,[9,1],[4,1]],[2,[13,1]]),
 seats('which-blind-has-position',[.24,.18,-.82],i=>i<3?[2,0]:i===4?[1,2]:[2]),
 montage('clean-draw-defence',[-.21,.14,.76],[0,'8d7d'],[2,'7s6s/6h5h'],[2.29,'9c7c/8d6d'],[2.52,'Kh7h/Qd8d'],[2.84,'4c4s'],[3,'Js4d/Td3s'],[3.62,'8h3c']),
 exhibit('connected-off-defence',[.19,.12,-.76],[0,'Ts9h'],[2,'Ts9h/9c8d']),
 montage('tighten-facing-utg',[-.23,.15,.82],[0,'KcTd'],[2,'KcTd/QhTs'],[2.48,'As9c'],[2.71,'QsQd/AhKh']),
 rack('sunk-blind',[.2,.14,-.82],[0,[2,1]],[2,[2,1],[3,1]]),
 rack('three-more-or-five',[-.16,.12,.74],[0,[2,1],[5,1]],[2,[2,1],[3,1]],[3,[5,1]]),
 rack('quiz-four-to-fourteen',[.17,.13,-.79],[0,[4,1]],[1,[4,1],[14,1]]),
 rack('quiz-two-to-five',[-.17,.14,.76],[0,[2,1],[5,1]])
];

const squeezeFilm=[
 rack('reprice-two-players',[.18,.15,-.81],[0,[6,1],[6,1]],[5,[6,1],[6,1],[12,2]]),
 {...exhibit('two-flat-examples',[-.22,.15,.76],[0,'AcJc/KsQs']),table:i=>i<4?{labels:clock,lit:i===2?[4,5]:[1,2,4,5],turn:0}:null,place:(c,i)=>i<4?null:row(['Ac','Jc','Ks','Qs'],c,1.25)},
 seats('opener-in-the-middle',[.24,.17,-.84],i=>i<3?[5]:i<5?[4,5]:[0,1,2,4,5]),
 seats('squeeze-needs-every-fold',[-.24,.17,.8],i=>i===1?[4,5]:[0,4,5]),
 rack('add-per-caller',[.19,.14,-.82],[0,[5,1],[5,1]],[2,[10,2],[2,2]],[3,[11,2],[13,2]]),
 matrix('widen-for-value',[-.16,.11,.76],[0,['AA','KK','QQ','JJ','AKs','AKo','AQs'],'JhJsAhQh'],[2.49,['AA','KK','QQ','JJ','AKs','AKo','AQs','TT','AJs','KQs'],'ThTsKsQs']),
 matrix('block-and-play',[.14,.14,-.76],[0,['A5s','A4s','A3s','A2s','AJs','ATs'],'Ad4dAcTc'],[2.5,['KQs','KJs','QJs'],'KhJhQsJs']),
 seats('tight-open-sticky-call',[-.25,.17,.79],i=>i===2?[3,5]:[3,5,0]),
 seats('four-way-risk',[.25,.17,-.82],i=>i===2?[4,5,0,2]:[4,5,0]),
 rack('two-flat-sizing',[-.16,.13,.73],[0,[10,2]],[1,[10,2],[2,2],[2,2]],[2,[14,2],[16,2]]),
 rack('two-decisions',[.18,.14,-.8],[0,[6,1],[6,1]],[2,[6,1],[6,1],[12,2]]),
 rack('quiz-squeeze-twenty',[-.17,.15,.81],[0,[20,1]]),
 rack('quiz-new-price',[.21,.14,-.83],[0,[6,1],[6,1],[12,2]])
];

const smallFilm=[
 seats('small-blind-still-open',[.27,.16,-.83],i=>i<2?[1]:[2]),
 exhibit('tempting-cold-call',[-.23,.13,.78],[0,'AhTd/KdJc'],[1,'AhTd'],[2,'KdJc'],[3,'AhTd/KdJc']),
 seats('squeeze-from-big-blind',[.25,.18,-.82],(i,p)=>i===0?[5]:i<3?[1]:[2]),
 seats('first-on-every-street',[-.24,.15,.78],i=>i<3?[1]:[1,2,5]),
 seats('three-bet-seats',[.23,.16,-.79],i=>i<2?[1]:[4,5]),
 matrix('king-queen-defence',[-.16,.13,.73],[0,['AA','KK','QQ','JJ','TT','AQs','AKs','AKo','KQs'],'KdQd'],[2,['A5s','A4s'],'Ad5dAs4s']),
 matrix('deep-pair-exception',[.15,.1,-.72],[0,['77','66','55','44','33','22'],'4s4c']),
 seats('primary-calling-seats',[-.24,.14,.8],i=>i===1?[4]:i===2?[0,2]:[1]),
 seats('call-then-squeeze',[.27,.17,-.84],i=>i===0?[0]:i===1?[1]:[2]),
 seats('quiz-blind-action',[-.21,.15,.77],()=>[1,2]),
 seats('quiz-unacted-blind',[.22,.16,-.83],()=>[0,1,2])
];

const outsFilm=[
 exhibit('four-hearts-visible',[.24,.15,-.79],[0,'Kh8h2s/Ah4h'],[1,'Kh8h2s/Ah4h','Kh8hAh4h'],[3,'Ah4h'],[5,'Kh8h2s/Ah4h','Kh8h']),
 exhibit('from-ranges-to-outs',[-.23,.16,.83],[0,'8s7s'],[2,'9s6s2d/8s7s'],[3,'9s6s2dTs/8s7s','Ts'],[4,'9s6s2d/8s7s']),
 exhibit('five-known-then-six',[.26,.12,-.77],[0,'9s6s2d/8s7s'],[3,'9s6s2d5h/8s7s','5h'],[5,'9s6s2d/8s7s'],[7,'9s6s2d5h/8s7s']),
 exhibit('two-ends-eight-cards',[-.21,.19,.81],[0,'8c7d'],[2,'Kh8h2s/Ah4h','Kh8hAh4h'],[4,'9h6s2c/8c7d'],[5,'5c5d5h5s/TcTdThTs']),
 exhibit('missing-queen-pair-sevens',[.23,.17,-.8],[0,'JdTc'],[1,'Ks9c4h/JdTc'],[2,'QcQdQhQs'],[3,'KsJc4h/7d7s'],[4,'7h7c']),
 montage('overlap-at-the-ends',[-.22,.15,.82],[0,'9s6s2d/8s7s'],[2,'AsKsQsJsTs/5s4s3s2s'],[2.49,'5c5d5h/TcTdTh'],[3,'5sTs']),
 exhibit('straight-loses-to-flush',[.25,.14,-.83],[0,'Qs9s3c/JdTd'],[1,'Qs9s3c8s/JdTd','8s'],[2,'Qs9s3c8s/As5s','Qs9s8sAs5s']),
 montage('six-safe-straight-turns',[-.22,.16,.79],[0,'Qs9s3c/JdTd'],[2,'Qs9s3c/As5s'],[2.5,'Ks8s'],[3,'KcKdKh/8c8d8h']),
 exhibit('price-the-spade-risk',[.27,.13,-.81],[0,'Qs9s3c/JdTd'],[1,'Ks8s/As5s'],[2,'KcKdKh/8c8d8h']),
 montage('set-to-boat',[-.26,.16,.78],[0,'Js8c5c/AcKc'],[1,'Js8c5c/8d8h'],[2,'Js8c5cJc/AcKc','Jc'],[2.5,'Js8c5cJc/8d8h','Js8cJc8d8h']),
 montage('top-pair-or-second-best',[.24,.15,-.84],[0,'Jc9h4d/AsKd'],[1,'AcAdAh/KcKhKs'],[2,'Jc9h4dAc/AsKd','AsAc'],[2.46,'Jc9h4dAc/AhJs','JcAcAhJs']),
 exhibit('thirteen-minus-four',[-.24,.17,.82],[0,'Kh6h'],[1,'Qh8h3s/Kh6h','Qh8hKh6h'],[2,'AhJhTh9h7h/5h4h3h2h']),
 exhibit('quiz-count-clubs',[.21,.15,-.78],[0,'Qc7c'],[1,'Kc9c3h/Qc7c']),
 exhibit('quiz-remaining-hearts',[-.23,.16,.83],[0,'Jh9h'],[1,'Ah7h4c/Jh9h'])
];

const estimateFilm=[
 exhibit('one-card-or-two',[-.24,.17,.8],[0,'Ts6s4h/AsJs'],[1,'Ts6s4h3c/AsJs'],[2,'Ts6s4h/AsJs'],[3,'Ts6s4h3c/AsJs','Ts6sAsJs']),
 exhibit('draw-comparison-by-street',[.22,.14,-.81],[0,'9h6h2s/AhKh'],[2,'9h6h2sKd/AhKh'],[3,'9h6h2s/AhKh'],[7,'9h6h2s/8c7d'],[8,'9h6h2s/8c5d'],[9,'9h6h2s/7c7d'],[10,'9h6h2sKd/AhKh'],[12,'9h6h2sKd/8c7d'],[13,'9h6h2sKd/8c5d'],[14,'9h6h2sKd/7c7d']),
 exhibit('gutshot-two-chances',[-.26,.16,.79],[0,'Kh9s4d/JcTd'],[2,'QcQdQhQs'],[3,'Kh9s4d2c/JcTd'],[4,'QcQdQhQs']),
 montage('river-access',[.25,.17,-.82],[0,'9s5s2c/KsQs'],[2,'9s5s2c7d/KsQs','7d'],[3,'9s5s2c/KsQs'],[3.5,'9s5s2c7d4s/KsQs','7d4s']),
 exhibit('nine-spade-comparison',[-.21,.14,.78],[0,'Js7s2h/AsTs'],[2,'KsQs9s8s6s/5s4s3s2s'],[3,'Js7s2hQs8d/AsTs','Qs']),
 montage('one-success-two-hits',[.24,.17,-.84],[0,'9s6s2d/8s7s'],[1,'9s6s2d5c/8s7s','5c'],[2,'9s6s2d5cQs/8s7s','5cQs'],[3,'9s6s2d/8s7s'],[4,'AsKsQsJsTs/5s4s3s2s'],[5,'5c5d5h/TcTdTh'],[6,'9s6s2d/8s7s']),
 montage('turn-diamonds',[-.25,.14,.82],[0,'Kd7d2h9s/AdTd'],[1,'Kd7d2h9s/AdTd','Kd7dAdTd'],[1.54,'QdJd9d8d6d/5d4d3d2d']),
 exhibit('turn-stops-the-draw',[.23,.16,-.8],[0,'Qc8c3h/AcKc'],[1,'Qc8c3h5d/AcKc','5d'],[2,'Qc8c3h/AcKc']),
 exhibit('rule-two-hearts',[-.25,.13,.84],[0,'Kh8h2c5s/Ah7h'],[1,'QhJhTh9h6h/5h4h3h2h'],[2,'Kh8h2c5s/Ah7h','Kh8hAh7h']),
 exhibit('quiz-six-candidates',[.24,.16,-.81],[0,'AsAhAd/KcKhKd']),
 exhibit('quiz-nine-diamonds',[-.22,.15,.77],[0,'Jd5d3h2c/KdQd'],[1,'Jd5d3h2c/KdQd','Jd5dKdQd'])
];

// Left to right, the pot, the bet and then the matching call.
const slideIn=(film,at,first)=>({...film,push:(i,p,n)=>n>=first?ease((i+p-at)*2.4):0});
const priceFilm=[
 slideIn(rack('ten-of-forty',[.2,.12,-.75],[0,[3,10]],[1,[3,10],[1,10]],[3,[3,10]],[4,[3,10],[1,10]]),5,1),
 slideIn(rack('price-after-matching',[-.24,.15,.78],[0,[8,10]],[2,[8,10],[4,10]],[3,[8,10],[4,10],[4,10]]),4,2),
 slideIn(rack('one-in-five',[.25,.14,-.79],[0,[3,1]],[2,[3,1],[1,1]],[3,[3,1],[1,1],[1,1]]),3,2),
 rack('four-then-seven',[-.23,.17,.81],[0,[2,1],[1,1]],[2,[2,1],[1,1],[1,1]],[3,[3,1],[2,1]],[4,[3,1],[2,1],[2,1]]),
 slideIn(rack('one-in-three',[.21,.14,-.8],[0,[1,1]],[1,[1,1],[1,1]],[2,[1,1],[1,1],[1,1]]),2,2),
 exhibit('winning-diamond-rivers',[-.25,.17,.82],[0,'Ad7d3c2s/QdJd'],[2,'Ad7d3c2s6d/QdJd','6d'],[3,'Ad7d3c2s6s/QdJd','6s'],[4,'Ad7d3c2s/QdJd']),
 slideIn(rack('thirty-three-into-one-hundred',[.18,.11,-.7],[0,[4,25]],[2,[4,25],[3,10],[3,1]],[4,[4,25],[3,10],[3,1],[3,10],[3,1]]),4,3),
 rack('pot-sized-turn-pressure',[-.23,.14,.77],[0,[4,25]],[1,[4,25],[4,25]],[2,[4,25],[4,25],[4,25]],[3,[4,25],[4,25]]),
 slideIn(rack('include-the-fifty',[.22,.13,-.79],[0,[4,25],[2,25]],[2,[4,25],[2,25],[2,25]]),3,2),
 montage('river-bluff-catcher',[-.26,.14,.76],[0,'Kh9h5c3d2s/KdTc'],[1,'Kh9h5c3d2s/AhQh'],[1.53,'Kh9h5c3d2s/KdTc','KhKd']),
 slideIn(rack('three-red-pairs',[.23,.16,-.82],[0,[6,5]],[2,[6,5],[2,5]]),3,1),
 rack('quiz-eight-into-twenty-four',[-.25,.12,.78],[0,[12,2],[4,2]]),
 rack('quiz-thirty-plus-ten',[.25,.15,-.77],[0,[3,10]],[1,[3,10],[1,10]])
];

const evFilm=[
 montage('same-call-different-rivers',[.23,.15,-.77],[0,'Kh4h2c/Qh7h'],[1,'Kh4h2c9s3h/Qh7h','3h'],[2,'Kh4h2c9s/Qh7h'],[5,'Kh4h2c9s3d/Qh7h','3d']),
 rack('ev-fifty-to-win-one-fifty',[-.23,.16,.82],[0,[6,25],[2,25]],[3,[6,25]],[4,[2,25]],[5,[6,25],[2,25]]),
 slideIn(rack('bet-into-a-hundred',[.24,.15,-.78],[0,[4,25]],[3,[4,25],[2,25],[2,25]],[4,[4,25],[2,25]],[5,[4,25],[2,25],[2,25]]),5,2),
 exhibit('weighted-flush-outcomes',[-.25,.14,.81],[0,'Kh4h2c/Qh7h'],[2,'Kh4h2c9s3h/Qh7h','Kh4h3hQh7h'],[3,'Kh4h2c9s3d/Qh7h','3d'],[4,'Kh4h2c/Qh7h']),
 exhibit('one-card-left-to-hit',[.22,.17,-.82],[0,'Kh4h2c/Qh7h'],[2,'Kh4h2c9s/Qh7h','9s'],[3,'AhJhTh9h8h/6h5h3h2h'],[4,'Kh4h2c9s/Qh7h']),
 exhibit('pocket-fives-payoff',[-.26,.15,.79],[0,'5s5d'],[2,'Kc5h2d/5s5d','5h5s5d'],[3,'5s5d']),
 exhibit('two-fives-in-fifty',[.21,.13,-.83],[0,'5s5d'],[2,'5h5c'],[3,'Kc5h2d/5s5d','5h'],[4,'KcJh2d/5s5d']),
 rack('set-mining-stack-test',[-.24,.17,.79],[0,[3,1]],[2,[9,5],[3,1],[9,5]],[3,[15,10],[1,10],[15,10]]),
 montage('four-spades-on-board',[.24,.14,-.83],[0,'Ks9s5c3s/AsQh'],[1.45,'Ks9s5c3s2s/AsQh','2s']),
 exhibit('profitable-call-losing-river',[-.26,.16,.77],[0,'Kh4h2c/Qh7h'],[1,'Kh4h2c9sJc/Qh7h','Jc'],[2,'Kh4h2c9sJh/Qh7h','Jh']),
 exhibit('quiz-river-reversal',[.23,.15,-.82],[0,'Ad8s5c2d/AsKs'],[1,'Ad8s5c2d8d/AsKs','8d']),
 rack('quiz-risk-and-reward',[-.22,.17,.78],[0,[4,5],[1,5]])
];

const sprFilm=[
 rack('sixty-into-twenty',[.23,.16,-.77],[0,[6,10],[2,10],[10,10]],[3,[6,10]],[5,[6,10],[2,10]]),
 exhibit('flop-snapshot',[-.25,.14,.8],[0,'AhKd'],[1,'Kc8s3d/AhKd'],[3,'Kc8s3d/AhKd','Kc8s3d']),
 seats('who-posted-the-blinds',[.21,.12,-.78],i=>i<5?[0,2]:[4,5]),
 exhibit('short-stack-overpair',[-.26,.15,.83],[0,'QdQh'],[2,'Js7h2d/QdQh'],[3,'Js7h2d/AsJc'],[4,'Js7h2d/Ts9s']),
 exhibit('middle-depth-dry-board',[.22,.17,-.78],[0,'Tc5d2s/JhJs'],[2,'Tc5d2s/AsTh']),
 montage('deep-stack-made-hands',[-.25,.13,.81],[0,'Kc8s3d/AhKd'],[3,'Kc8s3d/Ks8h'],[4,'Kc8s3d/8h8c'],[4.32,'Kc8s3d6s7s/9d5c'],[4.67,'Kc8s3d6s7s/AsQs']),
 exhibit('top-kicker-price',[.25,.14,-.8],[0,'AhKd'],[2,'Kc8s3d/AhKd','KcKd'],[3,'Kc8s3d/AhKd','Ah']),
 exhibit('king-faces-river-pressure',[-.23,.17,.79],[0,'Kc8s3d/AhKd'],[1,'Kc8s3d5h/AhKd','5h'],[2,'Kc8s3d5h2c/AhKd','2c']),
 matrix('build-or-preserve-depth',[.12,.1,-.72],[0,['AA','KK','QQ','AKs','AKo'],'QhQcAsKd'],[3,['76s','98s','44'],'7d6d4h4s']),
 rack('uncallable-excess',[-.21,.16,.8],[0,[3,100],[2,10],[8,10]],[2,[8,10],[2,10],[8,10]]),
 slideIn(rack('one-third-moves-in',[.23,.13,-.77],[0,[6,10],[2,10]],[3,[4,10],[2,10],[2,10]]),3,2),
 rack('quiz-fifteen-pot',[-.2,.16,.83],[0,[3,5]],[1,[9,5],[3,5],[18,5]]),
 rack('quiz-short-stack-limit',[.22,.14,-.78],[0,[2,10]],[1,[10,10],[2,10],[6,10]])
].map(shot=>({...shot,optics:true}));

const flopFilm=[
 exhibit('queen-on-rainbow',[.29,.16,-.86],[0,'AcQd'],[1,'Qh7c2s/AcQd'],[2,'Qh7c2s/AcQd','QhQd'],[3,'AcQd'],[5,'Qh7c2s/AcQd','QhQd']),
 exhibit('rebuild-the-best-five',[-.26,.15,.84],[0,'AhQc'],[2,'Qd7s2c/AhQc'],[3,'Qd7s2c/AhQc','QdQc'],[4,'AhQc'],[6,'Qd7s2c/AhQc','QdQcAh']),
 exhibit('top-pair-ace-kicker',[.23,.16,-.79],[0,'AsQd'],[2,'Qh7c2s/AsQd'],[3,'Qh7c2s/AsQd','QhQd'],[5,'Qh7c2s/AsQd','As']),
 montage('pair-against-the-board',[-.24,.15,.8],[0,'JhJc'],[1,'9s6d2c/JhJc','JhJc'],[3,'Kh7c2d/As7d','7c7d'],[3.48,'Kh7c2d/As2c','2c2d'],[4,'Kh7c2d/9c9s']),
 montage('three-paths-to-improve',[.22,.17,-.8],[0,'Jc7s2d/7h7d'],[2,'9d8h7c/6s5h'],[3,'Kd8d2c/Ad4d'],[4,'Kd8d2c/Ad4d','Kd8dAd4d'],[4.33,'9h6s2c/8d7d','9h6s8d7d'],[4.68,'9h6s2c/8d5d','9h6s8d5d']),
 exhibit('king-high-no-direct-draw',[-.24,.14,.78],[0,'KsQd'],[2,'9c5h2d/KsQd']),
 montage('four-strength-examples',[.25,.17,-.81],[0,'Kh7d2c'],[1,'Kh7d2c/7c7s'],[1.55,'Kh7d2c/AsKc'],[2,'Kh7d2c/As7s'],[2.55,'Kh7d2c/9s4c'],[3,'Kh7d2c']),
 exhibit('two-kinds-of-top-pair',[-.23,.15,.8],[0,'Kh7d2c/AsKc'],[2,'Kh7d2c/AsKc','KhKc'],[3,'JsTs9h/AcJd','JsJd']),
 exhibit('set-versus-one-pair',[.25,.16,-.83],[0,'Kh7d2c/7c7s'],[1,'Kh7d2c/7c7s','7d7c7s'],[3,'Kh7d2c/AsKc','KhKc']),
 exhibit('medium-draw-air',[-.25,.14,.82],[0,'Kd7s2h/9h9c'],[3,'Js9s2c/AsTs'],[5,'Js9s2c/7d4h']),
 montage('queens-on-third-heart',[.24,.16,-.8],[0,'QcQd'],[2,'Jh8s3h/QcQd'],[3,'Jh8s3hTh/QcQd','Th'],[3.33,'Jh8s3hTh/AhKh','Jh3hThAhKh'],[3.67,'Jh8s3hTh/9d7c','Jh8sTh9d7c'],[4,'Jh8s3hTh/QcQd'],[5,'QcQd'],[7,'Jh8s3hTh/QcQd','Th']),
 montage('value-left-behind',[-.24,.16,.84],[0,'Kh7d2c/9s9h'],[1.51,'Kh7d2c/7s7h','7d7s7h']),
 montage('queen-pair-to-broadway',[.26,.14,-.8],[0,'AcQd'],[2,'Qh7c2s/AcQd','QhQd'],[3,'JhTs4c/AcQd'],[3.55,'JhTs4cKs/AcQd','AcKsQdJhTs'],[4,'JhTs4c/AcQd']),
 exhibit('quiz-jack-nine-run',[-.22,.16,.8],[0,'QhTc3s/Jc9d']),
 exhibit('quiz-missing-broadway-rank',[.23,.14,-.8],[0,'JcTd4h/AsQd'])
].map(shot=>({...shot,optics:true}));

const textureFilm=[
 exhibit('unconnected-to-connected',[.26,.17,-.81],[0,'JhTh9c'],[1,'Ks7d2c'],[2,'JhTh9c','JhTh'],[3,'JhTh9c']),
 exhibit('three-suits-three-gaps',[-.28,.14,.82],[0,'Ks7d2c'],[4,'Ks7d2c/AsJs','KsAsJs'],[5,'Ks7d2c']),
 montage('dry-texture-tour',[.25,.15,-.79],[0,'Ks7d2c'],[5,'Ah8d3c'],[5.4,'Qh6d2c'],[5.72,'QsQd4h']),
 exhibit('one-pair-no-direct-draw',[-.23,.16,.84],[0,'Ks7d2c'],[2,'Ks7d2c/Qd7c','7d7c'],[3,'Ks7d2c/QdJc']),
 montage('straights-already-made',[.24,.14,-.81],[0,'JhTh8s'],[3,'JhTh8s/Ah4h','JhThAh4h'],[4,'JhTh8s/Qc9d'],[4.32,'JhTh8s/9s7c'],[4.66,'JhTh8s/KdQs'],[5,'JhTh8s']),
 montage('texture-changing-turns',[-.23,.17,.83],[0,'JhTh8s'],[3,'JhTh8sAh','Ah'],[3.32,'JhTh8sQd','Qd'],[3.62,'JhTh8s9s','9s'],[3.82,'JhTh8s7d','7d'],[4,'JhTh8s'],[6,'Th9h7s'],[6.6,'9c8c6d']),
 montage('vulnerable-middle-pair',[.25,.16,-.79],[0,'JhTh8s/AcTd'],[2,'JhTh8s/AhKh'],[2.5,'JhTh8s/Jd8d'],[2.77,'JhTh8s/Qd9c'],[3,'JhTh8s/AcTd']),
 montage('suit-count-three-two-one',[-.26,.13,.81],[0,'8c5h2d'],[4.34,'8c5c2d'],[4.7,'8c5c2c']),
 exhibit('window-of-five-ranks',[.22,.17,-.83],[0,'Ks7d2c'],[2,'8s9dThJhQc','8sThJh']),
 exhibit('contrast-two-flops',[-.23,.14,.82],[0,'Ks7d2c/JhTh8s'],[2,'Ks7d2c'],[3,'JhTh8s']),
 exhibit('quiz-connected-ranks',[.25,.16,-.8],[0,'9h8h7c/Ks7h2d'],[2,'Ks7h2d'],[3,'9h8h7c']),
 exhibit('quiz-draw-density',[-.24,.15,.82],[0,'JhTh9c'],[3,'Kh7c2s'],[4,'Ac8d3h'])
].map(shot=>({...shot,optics:true}));

const pairedFilm=[
 exhibit('pair-to-monotone',[.23,.15,-.83],[0,'Kc8c3c'],[1,'QsQd5c/5h5s'],[2,'Kc8c3c/AcJc'],[3,'Kc8c3c']),
 exhibit('two-unaccounted-queens',[-.25,.17,.79],[0,'QsQd5c'],[1,'QsQd5c','QsQd'],[2,'QhQc'],[3,'QsQd5c']),
 exhibit('fives-full',[.24,.15,-.81],[0,'QsQd5c'],[2,'QsQd5c/5s5d','5c5s5d'],[3,'QsQd5c/5s5d','QsQd']),
 montage('trips-and-overpairs',[-.26,.16,.83],[0,'QsQd5c'],[1.5,'KsKc4d'],[3,'6c6d2h/7s6s','6c6d6s'],[4,'6c6d2h/AsAh']),
 exhibit('three-spades-plus-two',[.22,.15,-.8],[0,'Js8s4s'],[2,'Js8s4s/As2s','As2s'],[3,'Js8s4s/Ac9s','9s'],[4,'KhKd'],[6,'Js8s4s/KhKd']),
 montage('flush-on-the-board',[-.23,.14,.83],[0,'Js8s4s/KhKd'],[1.45,'Js8s4s6s/KhKd','6s'],[2,'Js8s4s6sQs/KhKd','Js8s4s6sQs'],[3,'Js8s4s/KhKd']),
 exhibit('block-the-ace-high-flush',[.24,.16,-.77],[0,'Js8s4s'],[1,'Js8s4s/AsQd','As'],[3,'Js8s4s/AsQs','AsQs']),
 montage('aces-in-the-opening-range',[-.26,.15,.81],[0,'Ad9c4h'],[2,'Ad9c4h/AsKd'],[2.33,'Ad9c4h/AsQc'],[2.67,'Ad9c4h/AhJs'],[3,'Ad9c4h/AsAc'],[4,'KcKh'],[6,'Ad9c4h/KcKh']),
 exhibit('kings-facing-an-ace',[.25,.14,-.81],[0,'KcKh'],[1,'Ad9c4h/KcKh','Ad'],[2,'KcKh'],[3,'Ad9c4h/KcKh']),
 exhibit('fourth-club-arrives',[-.22,.16,.8],[0,'9c6c2c'],[2,'9c6c2c/Ac5c'],[3,'9c6c2c8c/JcTh','8cJc']),
 exhibit('quiz-one-diamond',[.24,.15,-.83],[0,'Kd7d4d/AdQc']),
 exhibit('quiz-all-clubs',[-.25,.17,.78],[0,'Qc7c3c'])
].map(shot=>({...shot,optics:true}));

const nutFilm=[
 exhibit('eight-high-on-six-five-four',[.25,.14,-.83],[0,'6h5s4c'],[1,'6h5s4c/AdAh'],[2,'6h5s4c/8s7s'],[3,'6h5s4c']),
 matrix('possible-hands-not-one-hand',[-.13,.14,.79],[0,['AA','KK','AKs','AKo'],'AcKh'],[2,['AA','KK','AKs','AQs','AJs','ATs','KQs','QQ','JJ','TT','99','88','77','AKo','AQo'],'AcKhQhQd'],[6,['AA','KK','AKs','AKo','55'],'AsKd5c']),
 montage('early-opener-and-blind',[.25,.15,-.81],[0,'AsKd5c'],[3,'AsKd5c/AhAd'],[3.31,'AsKd5c/KsKc'],[3.62,'AsKd5c/AcKh'],[3.83,'AsKd5c/AhQs'],[4,'AsKd5c/8h7h'],[4.52,'AsKd5c/Qd9s']),
 exhibit('average-equity',[-.25,.16,.83],[0,'AsKd5c'],[1,'AsKd5c/AcQh8h7h'],[2,'AsKd5c/Qd9s']),
 exhibit('nut-straight-nine-high',[.22,.17,-.8],[0,'7h6c5d'],[1,'7h6c5d/7s7c'],[2,'7h6c5d/8c4c'],[3,'7h6c5d/9c8c','9c8c'],[4,'7h6c5d']),
 montage('low-board-caller',[-.24,.15,.81],[0,'7h6c5d'],[2,'7h6c5d/AdAs'],[2.5,'7h6c5d/6s6h'],[3,'7h6c5d/9s8s'],[4,'7h6c5d/8c4c'],[4.33,'7h6c5d/7s6s'],[4.54,'7h6c5d/7c5c'],[4.78,'7h6c5d/6h5h']),
 exhibit('strongest-hand-pot-size',[.23,.14,-.79],[0,'7h6c5d'],[1,'7h6c5d/9d8d'],[2,'7h6c5d/AsAh']),
 montage('high-flops-low-flops',[-.23,.17,.82],[0,'AsKd5c'],[2.51,'KhQc4s'],[3,'8h7d5c'],[3.51,'6s5d4c']),
 montage('same-seats-different-nuts',[.23,.14,-.78],[0,'AsKd5c'],[2,'AsKd5c/AcKh'],[3,'7h6c5d/8c4c'],[3.62,'7h6c5d/6s5s']),
 exhibit('quiz-straight-in-a-range',[-.26,.15,.8],[0,'4d7c8h/AdAhKsKc'],[1,'4d7c8h/6s5s9d9h'],[2,'4d7c8h']),
 exhibit('quiz-seven-six-four',[.24,.17,-.81],[0,'7h6c4s'],[3,'7h6c4s/8d5d'],[4,'7h6c4s/AcKd'],[5,'7h6c4s/7d7s'])
].map(shot=>({...shot,optics:true}));

const rangeFilm=[
 montage('king-seven-decision-tree',[.21,.18,-.78],[0,'Ks7c2d'],[2,'Ks7c2d/KhQs'],[2.39,'Ks7c2d/8c8h'],[2.7,'Ks7c2d/AsJh'],[3,'Ks7c2d']),
 montage('replace-pocket-jacks',[-.28,.14,.84],[0,'JdJh'],[2,'JdJhKhQh'],[3,'KhQhAh9c'],[4,'AcKd'],[8,'Ks9h4d/AcKd'],[9,'Ks9h4d2c/AcKd'],[10,'Ks9h4d2c7c/AcKd']),
 montage('blind-flatting-examples',[.24,.12,-.87],[0,'AcKd'],[2,'AsAhKcKh'],[2.64,'AsKc'],[3,'8h8d'],[3.25,'Ah6h'],[3.53,'KcQd'],[3.78,'8c7c']),
 montage('third-pot-continuations',[-.26,.17,.78],[0,'Ks9h4d'],[2,'Ks9h4d/AcKd'],[3,'Ks9h4d/7d6cQs3h'],[4,'Ks9h4d/KhQcAh9s'],[4.25,'Ks9h4d/As4s8h8c'],[4.48,'Ks9h4d/QsJcJhTd'],[4.76,'Ks9h4d/QhTh4s4c']),
 montage('deuce-facing-half-pot',[.25,.15,-.8],[0,'Ks9h4d'],[1,'Ks9h4d2c'],[2,'Ks9h4d2c/AcKd'],[3,'Ks9h4d2c/6h6sQhJs'],[4,'Ks9h4d2c/KhQhAs9s'],[4.6,'Ks9h4d2c/Kc9c4s4h']),
 montage('river-seven-catches-nine',[-.21,.17,.8],[0,'Ks9h4d2c'],[1,'Ks9h4d2c7c'],[3,'Ks9h4d2c7c/KhQhAs9s'],[3.6,'Ks9h4d2c7c/QsJs'],[4,'Ks9h4d2c7c/4s4h9d7d'],[5,'Ks9h4d2c7c/AcKdAhKc']),
 montage('three-ways-to-hold-fours',[.29,.14,-.77],[0,'Ks9h4d2c7c/AcKd'],[2,'Ks9h4d2c7c/4c4h'],[2.35,'Ks9h4d2c7c/4h4s'],[2.67,'Ks9h4d2c7c/4c4s'],[3,'Ks9h4d2c7c/KhJsQs9s']),
 montage('bluff-into-sticky-pairs',[-.23,.12,.85],[0,'Ks9h4d2c7c/QsJs'],[2,'Ks9h4d2c7c/KhTh9d8d'],[3,'AhAdKhKc'],[4,'9s8sKcJd']),
 montage('compare-before-next-street',[.22,.19,-.81],[0,'Ks9h4d2c7c/AcKd'],[2,'Ks9h4d2c7c/4h4c'],[2.36,'Ks9h4d2c7c/AhKc'],[2.7,'Ks9h4d2c7c/KcJh'],[3,'Ks9h4d2c7c/QdJs'],[4,'Ks9h4d/AcKd'],[5,'Ks9h4d2c/AcKd'],[5.56,'Ks9h4dTh/AcKd']),
 montage('kings-pairs-air',[-.26,.17,.8],[0,'Ks7c2d'],[2,'Ks7c2d/KhQh'],[2.35,'Ks7c2d/9s9c'],[2.6,'Ks7c2d/QsJh'],[2.8,'Ks7c2d/AcKd']),
 exhibit('quiz-ace-high-lead',[.26,.13,-.76],[0,'Ah8c3s'],[2,'Ah8c3s']),
 exhibit('quiz-weigh-several-hands',[-.24,.16,.86],[0,'Ks7c2d'],[3,'Ks7c2d/AhKh'],[4,'Ks7c2d'],[5,'Ks7c2d/QsJh'])
].map(shot=>({...shot,optics:true}));

const purposeFilm=[
 exhibit('weaker-queen-calls',[.26,.15,-.78],[0,'AsQh'],[1,'Qc7d4h/AsQhKdQs'],[3,'AsQh'],[5,'Qc7d4h/AsQh'],[7,'Qc7d4h/AsQhKdQs']),
 rack('choose-a-betting-goal',[-.21,.12,.83],[0,[6,5]],[2,[6,5],[2,5]],[4,[6,5],[2,5],[2,5]]),
 montage('kicker-value-and-bluff',[.25,.18,-.86],[0,'Kd8s3c/AhKc'],[2,'Kd8s3c/AhKcKsJh'],[3,'Kd8s3c2d6s/AhKcKsTh'],[4,'Kd8s3c2d6s/QhJh'],[5,'Kd8s3c2d6s/QhJh7c7d'],[6,'Kd8s3c2d6s/QhJh']),
 montage('deny-the-overcards',[-.25,.17,.81],[0,'8h8d'],[2,'7c5s2h/8h8dQcJd'],[3,'7c5s2h/QcJd'],[3.46,'QsQdQh'],[3.72,'JsJhJc'],[4,'7c5s2h/8h8d7h7s']),
 exhibit('can-nines-get-paid',[.23,.15,-.8],[0,'Js9s'],[2,'Kd9c4h2dAc/Js9s8h8s'],[3,'Kd9c4h2dAc/Js9sKhQc'],[4,'Kd9c4h2dAc/Js9s'],[5,'Js9s'],[7,'Kd9c4h/Js9s'],[8,'Kd9c4h2d/Js9s'],[9,'Kd9c4h2dAc/Js9s']),
 montage('free-showdown-for-nines',[-.22,.18,.74],[0,'Js9s'],[2,'Kd9c4h2dAc/Js9s'],[3,'Kd9c4h2dAc/KhQc'],[3.65,'Kd9c4h2dAc/AdTh'],[4,'Kd9c4h2dAc/Js9s'],[5,'Kd9c4h2dAc/Js9sQdTd']),
 exhibit('three-river-decisions',[.27,.14,-.86],[0,'Kd9c4h2dAc'],[1,'Kd9c4h2dAc/AdKhAhQc'],[3,'Kd9c4h2dAc/QdTd8s8h'],[5,'Kd9c4h2dAc/Js9s']),
 exhibit('which-pair-calls',[-.23,.16,.87],[0,'Jh6s3d5h2c'],[1,'Jh6s3d5h2c/AdJsThTs'],[3,'Jh6s3d5h2c/KcQcThTs']),
 exhibit('quiz-pair-against-pair',[.25,.18,-.76],[0,'Qc7h3d2s5c/AhQh'],[1,'Qc7h3d2s5c/AhQhJsJd']),
 exhibit('quiz-name-that-bet',[-.2,.12,.86],[0,'Ks7c4d8h2s/KcQh'],[1,'Ks7c4d8h2s/KcQh9d9s'])
].map(shot=>({...shot,optics:true,...(shot.rack?{name:shot.name+'-stack-totals',stackTotals:true}:{})}));

function timedRack(name,lens,...takes){
  const shot=rack(name,lens,...takes);
  return {...shot,layouts:takes.map(t=>t.slice(1)),rack:(i,p=0)=>shot.rack(i+Math.min(.9999,p))};
}
const dryFlopFilm=[
 rack('thirty-before-ten',[.24,.12,-.86],[0,[6,5]],[4,[6,5],[2,5]]),
 timedRack('one-third-half-full',[-.24,.15,.77],[0,[6,5]],[2,[6,5],[2,5]],[2.46,[6,5],[3,5]],[2.77,[6,5],[6,5]],[3,[6,5],[2,5],[2,5]],[4,[6,5],[2,5]],[6,[6,5],[2,5],[2,5]],[7,[6,5],[2,5]]),
 rack('bet-plus-pot-denominator',[.24,.13,-.83],[0,[3,10]],[1,[3,10],[1,10]],[2,[3,10],[1,10],[1,10]],[3,[3,10],[1,10]]),
 rack('five-stacks-or-four',[-.24,.13,.78],[0,[2,5],[2,5],[2,5]],[1,[6,5],[2,5]],[2,[6,5],[2,5],[2,5]],[3,[6,5],[2,5]],[4,[3,10],[1,10]]),
 exhibit('dry-king-button',[.26,.15,-.87],[0,'Kh8c3d'],[2,'Kh8c3d/AsKcAhAd'],[3,'Kh8c3d']),
 exhibit('last-raiser-follows-through',[-.23,.14,.82],[0,'AsQs'],[1,'Kh8c3d/AsQs'],[2,'Kh8c3d/AsQs7h5c'],[3,'Kh8c3d/AsQs']),
 montage('protect-a-small-sizing',[.23,.17,-.82],[0,'Kh8c3d/AcKs'],[1,'Kh8c3d/AcKs8s7s'],[1.56,'Kh8c3d/AcKs6d6h'],[2,'Kh8c3d/AcKs'],[2.48,'Kh8c3d/QcJc']),
 rack('break-thirty-in-thirds',[-.22,.18,.79],[0,[6,5]],[1,[2,5],[2,5],[2,5]],[2,[6,5],[2,5]]),
 rack('quiz-forty-eight-pile',[.25,.14,-.81],[0,[8,5],[4,2]],[3,[8,5],[4,2],[6,2]],[4,[8,5],[4,2],[8,2]]),
 rack('quiz-ten-fifteen-thirty',[-.2,.17,.87],[0,[6,5]],[2,[6,5],[2,5]],[3,[6,5],[3,5]],[4,[6,5],[6,5]])
].map(shot=>({...shot,optics:true,...(shot.rack?{name:shot.name+'-stack-totals',stackTotals:true}:{})}));

const wetFilm=[
 montage('kings-and-hearts-call',[.24,.17,-.85],[0,'8c8s'],[1,'8hKh2c/8c8s'],[2,'8hKh2c/KdQc'],[2.5,'8hKh2c/Ah5h'],[3,'8c8s'],[5,'8hKh2c/8c8s']),
 montage('diamonds-under-the-queen',[-.22,.16,.83],[0,'Qd9d7c'],[1,'Qd9d7c/Ad5d'],[2,'Qd9d7c/JcTs'],[3,'Qd9d7c/AdTd'],[4,'7h7s'],[6,'Qd9d7c/7h7s']),
 montage('nine-unseen-diamonds',[.26,.16,-.83],[0,'Qd9d7c/Ad5d'],[3,'Qd9d7c/Ad5d','Qd9dAd5d'],[3.54,'2d3d4d6d7d/8dTdJdKd'],[4,'Qd9d7c/Ad5d'],[6,'Qd9d7c7d/Ad5d9c9h'],[7,'Qd9d7c/Ad5d'],[10,'Qd9d7c4d/Ad5d']),
 timedRack('sizing-range-into-thirty',[-.21,.14,.84],[0,[6,5]],[2,[6,5],[10,2]],[2.57,[6,5],[11,2]]),
 montage('large-call-three-branches',[.24,.18,-.77],[0,'Td9d5c'],[1,'Td9d5c/JhJc'],[1.52,'Td9d5c/AdKd'],[2,'Td9d5c/AcTh'],[2.37,'Td9d5c/9c9s'],[2.67,'Td9d5c/QcJs']),
 montage('made-value-and-live-draws',[-.24,.16,.83],[0,'Qd9d7c'],[2,'Qd9d7c/AsAh'],[2.22,'Qd9d7c/AcQs'],[2.44,'Qd9d7c/Qs9s'],[2.62,'Qd9d7c/7h7s'],[2.82,'Jd9d7c/Tc8h'],[3,'Qd9d7c'],[4,'Qd9d7c/AdKd'],[4.56,'Qd9d7c/JsTh']),
 montage('fours-on-jack-ten-eight',[.22,.15,-.87],[0,'JhTh8s'],[2,'JhTh8s/Td3d'],[2.36,'JhTh8s/4c4d'],[2.72,'JhTh8s/3c2d']),
 montage('diamonds-against-sevens',[-.23,.14,.83],[0,'7s7c'],[1,'7dKd2h/7s7c'],[2,'7dKd2h/KhQc'],[2.54,'7dKd2h/Ad4d'],[3,'7dKd2h/7s7c']),
 exhibit('quiz-price-of-diamonds',[.2,.14,-.79],[0,'7dKd2h/7s7c'],[1,'7dKd2h/7s7cAd4d']),
 exhibit('quiz-set-two-hearts',[-.27,.17,.86],[0,'Kh8h2c/8d8s'],[4,'Kh8h2c/8d8sAh5h'],[5,'Kh8h2c/8d8s'])
].map(shot=>({...shot,optics:true,...(shot.rack?{name:shot.name+'-stack-totals',stackTotals:true}:{})}));

const behindFilm=[
 exhibit('close-with-eights',[.23,.16,-.82],[0,'8s9h'],[1,'Qc8h2s/8s9h'],[3,'8s9h'],[5,'Qc8h2s/8s9h']),
 exhibit('second-pair-ten',[-.24,.18,.81],[0,'KsTc5d'],[4,'KsTc5d/AhTd'],[5,'AhTd'],[7,'KsTc5d/AhTd'],[10,'KsTc5d/AhTd','TcTd']),
 montage('keep-the-bluffs-live',[.25,.17,-.83],[0,'AhTd'],[2,'KsTc5d/AhTd'],[5,'KsTc5d/AhTd8c7c'],[6,'KsTc5d2h/AhTd8c7c'],[6.54,'KsTc5d2h3s/AhTd8c7c']),
 exhibit('free-turn-with-tens',[-.26,.13,.82],[0,'KsTc5d/AhTd'],[2,'KsTc5d/AhTdQhJh'],[3,'KsTc5d/AhTd'],[4,'KsTc5dAs/AhTd']),
 seats('probe-from-big-blind',[.25,.18,-.78],(i,p)=>i<2?[0,2]:i===2?(p<.33?[0]:p<.65?[2]:[0]):[2],()=>0),
 montage('jacks-protect-the-check',[-.24,.14,.86],[0,'Qd8c3s'],[1,'Qd8c3s/8d7d'],[1.28,'Qd8c3s/Qh5h'],[1.49,'Qd8c3s/JcJh'],[1.76,'Qd8c3s2h/JcJh']),
 montage('showdown-hands-behind',[.26,.15,-.8],[0,'Qd8c3s'],[2,'Qd8c3s/8s7s'],[2.24,'Qd8c3s/Qc5c'],[2.46,'Qd8c3s/TsTh'],[2.73,'Qd8c3s/AcJh'],[3,'Qd8c3s2d/TsTh']),
 exhibit('nine-eight-free-turn',[-.22,.15,.86],[0,'9h8h'],[1,'Ks9c4d/9h8h'],[2,'Ks9c4d8d/9h8h']),
 exhibit('quiz-eights-in-position',[.24,.17,-.85],[0,'Qd7h2c/8c8s']),
 exhibit('quiz-last-check',[-.26,.16,.77],[0,'Kh9d3c/As9h'],[6,'Kh9d3c4h/As9h'])
].map(shot=>({...shot,optics:true}));

const multiFilm=[
 montage('ace-jack-three-callers',[.27,.14,-.86],[0,'AsJc'],[1,'8d7c6h/9s5s'],[1.52,'8d7c6h/Td9c'],[2,'8d7c6h/8s8h'],[3,'AsJc'],[5,'8d7c6h/AsJc']),
 exhibit('ace-queen-rainbow-ten',[-.25,.16,.8],[0,'AhQc'],[3,'Ts8d5c/AhQc'],[5,'AhQc'],[7,'Ts8d5c/AhQc']),
 montage('three-ways-to-respond',[.24,.15,-.81],[0,'Ts8d5c/AhQc'],[1,'Ts8d5c/Kh3s'],[2,'Ts8d5c/ThJd'],[3,'Ts8d5c/9h7h'],[3.38,'Ts8d5c6s/9h7h'],[3.68,'Ts8d5cJs/9h7h'],[4,'Ts8d5c/ThJd9h7h']),
 seats('independent-fold-model',[-.23,.17,.85],(i,p)=>i===3?[0,2,3,5].slice(0,4-Math.floor(3.99*p)):[0,2,3,5],()=>0),
 exhibit('missed-clubs-check',[.21,.14,-.86],[0,'AcQc'],[1,'8h7d6s/AcQc'],[3,'8h7d6s/AcQc9s9d'],[4,'8h7d6s3c/AcQc']),
 seats('count-call-raise',[-.26,.15,.83],(i,p)=>i<2?[0,1,2,5]:i===2?[1,2,5]:[2],()=>0),
 seats('two-can-still-continue',[.24,.15,-.77],(i,p)=>i<2?[0,1,2,4]:i===2?[2,4]:[0,2,4],()=>0),
 seats('quiz-one-caller-remains',[-.25,.16,.86],(i,p)=>i<1?[0,1,2]:[0,2],()=>0),
 seats('quiz-three-live-hands',[.27,.14,-.81],(i,p)=>i<3?[0,2,4,5]:i===3?[0]:i===4?[0,2,4]:[0,2],()=>0)
].map(shot=>({...shot,optics:true}));

const cbetFilm=[
 montage('low-flop-caller-connections',[.24,.15,-.8],[0,'AcQd'],[1,'7h6c4s/8s5s'],[1.5,'7h6c4s/7d6d'],[2,'7h6c4s/5h3h'],[3,'AcQd'],[5,'7h6c4s/AcQd']),
 seats('caller-checks-to-raiser',[-.22,.18,.87],(i,p)=>i<3?[0,2]:i===3&&p>.36?[2]:[0],()=>0),
 montage('both-ranks-miss',[.24,.17,-.82],[0,'9h8s'],[1,'Kc7d2h/9h8s'],[2,'Tc7d2h/9h8s'],[2.57,'Tc7d6h/9h8s','Tc7d6h9h8s'],[3,'AcKd4h/AsKh']),
 seats('last-actor-option',[-.26,.15,.83],(i,p)=>i<3?[0]:i<5?[2]:[0],()=>0),
 exhibit('ace-jack-never-compelled',[.26,.13,-.79],[0,'AdJc'],[1,'8s7s6h/AdJc']),
 montage('compare-three-textures',[-.21,.17,.86],[0,'AcQd'],[3,'AhKs4c/AcQd'],[4,'8h7s5c/9c6c'],[5,'8h7s5c/8s7h9c6c'],[7,'AcQd'],[9,'9h8h7c/AcQd']),
 montage('three-cbet-motives',[.25,.18,-.79],[0,'As7s2c'],[2,'As7s2c/AcKh'],[2.33,'As7s2c/QhJd'],[2.61,'As7s2c/KsQs'],[3,'As7s2c/Jc9d']),
 montage('ace-queen-on-seven-six-five',[-.23,.16,.82],[0,'AhQd'],[1,'7c6d5c/AhQd'],[2,'7c6d5c/8s9s'],[2.5,'7c6d5c/7d6h']),
 exhibit('quiz-check-on-nine-eight-seven',[.22,.18,-.84],[0,'AcQd'],[1,'9h8h7c/AcQd'],[5,'9h8h7c/JcTs']),
 exhibit('quiz-cbet-options',[-.24,.14,.83],[0,'KdQc'],[1,'8s7s6h/KdQc'])
].map(shot=>({...shot,optics:true}));

const growFilm=[
 exhibit('small-set-against-a-king',[.23,.16,-.8],[0,'5c5d'],[1,'Kh5h2s/5c5dKsQc'],[3,'5c5d'],[5,'Kh5h2s/5c5d']),
 exhibit('seven-set-trap',[-.26,.15,.87],[0,'7s7h'],[1,'Kd7c4s/7s7h'],[3,'Kd7c4s/7s7hKhJd'],[4,'7s7h'],[6,'Kd7c4s/7s7h']),
 {...timedRack('pot-growth-with-one-caller',[.24,.12,-.81],[0,[6,1]],[2,[6,1],[4,1],[4,1]],[2.34,[7,2],[2,5],[2,5]],[2.65,[15,2],[4,1],[1,25],[1,25]],[3,[7,2]],[3.48,[3,10],[4,1]],[3.76,[8,10],[4,1]],[4,[6,1]],[5,[6,1],[4,1],[4,1]],[5.49,[7,2],[2,5],[2,5]],[5.86,[3,10],[4,1]]),stackTotals:true},
 montage('free-card-danger',[-.21,.14,.84],[0,'Jh9h6c/9d9s'],[1,'Jh9h6c/JsQs'],[1.32,'Jh9h6c/9c8c'],[1.65,'Jh9h6c/KhTh'],[2,'Jh9h6c/9d9s'],[3,'Jh9h6cAc/9d9s'],[3.49,'Jh9h6c8h/9d9sKhTh'],[3.75,'Jh9h6c8d/9d9sTc7s']),
 montage('value-before-scare-card',[.25,.15,-.82],[0,'Kd7c4s/7s7h'],[1,'Kd7c4s/KsQc'],[1.56,'Kd7c4s/KhJs'],[2,'Kd7c4sAc/7s7hKhJs']),
 exhibit('one-remaining-king',[-.25,.14,.84],[0,'Kd7c2s'],[2,'Kd7c2s/KsKh','KdKsKh'],[3,'Kd7c2s/KsKh9h8d']),
 montage('draw-heavy-value',[.24,.16,-.83],[0,'Js9s5c/9h9d'],[1,'Js9s5c/9h9dAs7s'],[1.33,'Js9s5c/9h9dTc8d'],[1.6,'Js9s5c/9h9dJhQd']),
 exhibit('set-paid-by-queens',[-.24,.13,.85],[0,'7d7s'],[1,'7cQh2d/7d7s'],[2,'7cQh2d/7d7sQsJd']),
 exhibit('quiz-charge-a-draw',[.25,.15,-.87],[0,'8cKh5h/8s8d'],[1,'8cKh5h/8s8dAh4h']),
 exhibit('quiz-set-versus-top-pair',[-.27,.14,.79],[0,'9d4s2h/4h4d'],[1,'9d4s2h/4h4d9sAs'])
].map(shot=>({...shot,optics:true}));

const thinFilm=[
 montage('queen-ten-small-price',[.24,.15,-.8],[0,'QhTc'],[1,'Qd8h6s3d2c/QhTcQs9h'],[1.55,'Qd8h6s3d2c/QhTc8s7d'],[2,'Qd8h6s3d2c/QhTcJhJd'],[3,'QhTc'],[5,'Qd8h6s3d2c/QhTc']),
 montage('narrow-edge-on-calls',[-.23,.16,.85],[0,'AsJd'],[1,'Jc8s4d2h6c/AsJd'],[2,'Jc8s4d2h6c/AsJdKsJh'],[2.55,'Jc8s4d2h6c/AsJdQhQs'],[3,'Jc8s4d2h6c/AsJdQhJs'],[4,'AsJd'],[6,'Jc8s4d2h6c/AsJd']),
 montage('jacks-and-seven-five',[.23,.14,-.82],[0,'AsJd'],[2,'Jc8s4d2h6c/AsJd'],[4,'Jc8s4d2h6c/KsJhQhJs'],[4.32,'Jc8s4d2h6c/JsTh8h9d'],[4.69,'Jc8s4d2h6c/9d9cTsTc'],[5,'Jc8s4d2h6c/QdQcJh8h'],[5.58,'Jc8s4d2h6c/6s6d7s5s','8s7s6c5s4d']),
 {...rack('sixteen-into-forty',[-.24,.15,.84],[0,[8,5]],[3,[8,5],[8,2]],[4,[8,5],[8,2],[8,2]]),stackTotals:true},
 {...rack('thin-bet-faces-raise',[.25,.14,-.82],[0,[8,5]],[1,[8,5],[2,5]],[2,[8,5],[2,5],[7,5]]),stackTotals:true},
 exhibit('from-weaker-pair-to-set',[-.22,.17,.84],[0,'Jc8s4d2h6c/AsJd'],[1,'Jc8s4d2h6c/AsJd9s9h'],[2,'Jc8s4d2h6c/AsJd4c4h'],[3,'Jc8s4d2h6c/AsJd8h7h']),
 montage('four-to-a-flush-or-straight',[.25,.15,-.87],[0,'Jc8s4d2h6c/AsJd'],[2,'Js8s4s2h6s/AcJd'],[2.53,'Jc8s7d6h5c/AcJd'],[3,'Jc8s7d6h5c/AcJd9h9c']),
 montage('king-queen-thin-river',[-.25,.14,.8],[0,'KhQs'],[1,'Kc9d5s3h2c/KhQs'],[2,'Kc9d5s3h2c/KsJh'],[2.52,'Kc9d5s3h2c/AsKd']),
 exhibit('quiz-smaller-payoff',[.24,.17,-.83],[0,'KhJd8s4h2c/8c9c'],[1,'KhJd8s4h2c/KsQs8c9c']),
 exhibit('quiz-king-kicker',[-.23,.14,.81],[0,'Ks9h7h4c2d/KcJh'],[4,'Ks9h7h4c2d/KcJh9s8s'])
].map(shot=>({...shot,optics:true}));

const mediumFilm=[
 exhibit('jacks-behind-kings',[.23,.14,-.83],[0,'Jc9h'],[1,'KsJh6c2d/Jc9h'],[3,'Jc9h'],[5,'KsJh6c2d/Jc9h']),
 montage('compare-medium-pairs',[-.27,.15,.79],[0,'QhJd'],[2,'Qs9c4d/QhJd'],[2.55,'Jc7h2s/9s9d'],[3,'Jc7h2s3dKh/9s9dAhJs'],[4,'QhJd'],[6,'Qs9c4d/QhJd']),
 {...timedRack('rest-on-the-turn',[.25,.12,-.81],[0,[6,5]],[1,[6,5],[2,5],[2,5]],[2,[10,5]],[2.73,[10,5],[4,5],[4,5]]),stackTotals:true},
 montage('two-controlled-lines',[-.22,.16,.83],[0,'Jh8h3s/JcTd'],[1,'Jh8h3s2d/JcTd'],[1.66,'Jh8h3s2d5s/JcTd'],[2,'Jh8h3s/JcTdAh7h'],[3,'Ks7d2c'],[4,'Ks7d2c/ThTc']),
 {...rack('modest-bet-first-actor',[.26,.13,-.81],[0,[6,5]],[2,[6,5],[2,5]],[3,[6,5],[2,5],[2,5]]),stackTotals:true},
 seats('close-action-or-leave-open',[-.23,.17,.85],(i,p)=>i===1?(p<.51?[2]:[0]):i===2?[0]:p<.5?[2]:[0],()=>0),
 montage('river-options-after-check',[.26,.16,-.86],[0,'Qs9c4d2s/QhJd'],[2,'Qs9c4d2s6c/QhJdKsTs'],[3,'Qs9c4d2s6c/QhJdQcTh']),
 exhibit('second-pair-queen-ten',[-.25,.17,.85],[0,'QdTc'],[1,'AhQc6s3d/QdTc'],[2,'AhQc6s3d8s/QdTc']),
 exhibit('quiz-nines-free-river',[.24,.15,-.86],[0,'Ks9h4d2c/Ad9c'],[5,'Ks9h4d2c7h/Ad9c']),
 exhibit('quiz-second-pair-turn',[-.25,.18,.83],[0,'AsQc7h3s/Qs9h'],[6,'AsQc7h3s2d/Qs9h'])
].map(shot=>({...shot,optics:true}));

const raiseFilm=[
 montage('turn-eight-straights',[.23,.14,-.85],[0,'AcKh'],[1,'Kd9s7d8c/JsTc'],[1.54,'Kd9s7d8c/Th6h'],[2,'Kd9s7d8c/9h8h'],[3,'AcKh'],[5,'Kd9s7d8c/AcKh']),
 exhibit('reweigh-top-pair',[-.25,.16,.79],[0,'AhKs'],[2,'Kd9c6s4d/AhKs'],[3,'AhKs'],[5,'Kd9c6s4d/AhKs']),
 montage('value-or-a-draw',[.25,.15,-.81],[0,'Kd9c6s4d'],[2,'Kd9c6s4d/Kh9d'],[3,'Kd9c6s4d/9s9h'],[3.47,'Kd9c6s8d/Tc7c'],[3.75,'Kd9d6s4d/AdTd'],[4,'Kd9c6s4d/AdTd']),
 montage('kings-dead-to-set',[-.24,.17,.83],[0,'AhKs'],[2,'Kd9c6s/AhKs'],[3,'Kd9c6s4d/AhKs'],[4,'Kd9c6s4d/Kh9s'],[4.54,'Kd9c6s4d/6c4h'],[5,'Kd9c6s4d/AhKs9s9h'],[5.53,'Kd9c6s4d/AhKs6c6h']),
 exhibit('draw-with-one-card-left',[.26,.16,-.84],[0,'Kd9c6s4d/AhKs'],[2,'Kh9c6d4d/AdKd'],[3,'Kh9c6d4d2s/AdKd']),
 montage('a-chip-kept',[-.25,.16,.8],[0,'Kd9c6s4d/AhKs'],[3,'Kd9c6s4d/QdJd'],[4,'Kd9c6s4d/8h7h'],[4.53,'Kd9c6s4d2s/8h7h']),
 montage('what-a-king-really-does',[.25,.17,-.83],[0,'Kd9c6s4d/AhKs'],[1,'Kd9c6s4d/AhKs9s9h'],[2,'Kd9c6s4dKh/AhKs9s9h','9c9s9hKdKh'],[3,'Kd9c6s4dKh/AhKs6h6c','6h6c6sKdKh']),
 {...rack('flat-call-turn-raise',[-.21,.14,.82],[0,[4,5]],[1,[4,5],[2,5],[2,5]],[2,[8,5],[4,5],[12,5]]),stackTotals:true},
 {...rack('quiz-river-price-rises',[.25,.14,-.8],[0,[5,5],[2,5]],[1,[5,5],[2,5],[5,5]]),stackTotals:true},
 exhibit('quiz-the-turn-stays-put',[-.22,.16,.84],[0,'Kd9c6s/AhKs'],[1,'Kd9c6s4d/AhKs'])
].map(shot=>({...shot,optics:true}));

const turnFilm=[
 exhibit('third-club-arrives',[.26,.14,-.8],[0,'Ac8c4d'],[1,'Ac8c4dJc'],[2,'Ac8c4dJc/KcQc','Ac8cJcKcQc'],[3,'Ac8c4dJc']),
 exhibit('ace-over-jack',[-.24,.16,.83],[0,'Jc8s4d'],[1,'Jc8s4dAd'],[3,'Jc8s4dAd/AhQd'],[4,'Jc8s4dAd']),
 montage('blank-except-for-deuces',[.23,.16,-.81],[0,'Ks9d5h'],[1,'Ks9d5h2c'],[2,'Ks9d5h2c/2d2s','2c2d2s'],[3,'Jc8s4dAd'],[4,'Jc8s4dAd/JsTh']),
 montage('heart-nine-crossroads',[-.26,.15,.87],[0,'Qh8h6c'],[1,'Qh8h6c9h'],[2,'Qh8h6c9h/AhKh'],[2.39,'Qh8h6c9h/Ts7d','6c7d8h9hTs'],[2.7,'Qh8h6c9h/JcTd','8h9hTdJcQh'],[3,'Qh8h6c9h/AcQs']),
 montage('paired-eight-three-outcomes',[.23,.15,-.84],[0,'Qs8c3h'],[1,'Qs8c3h8d'],[2,'Qs8c3h8d/As8s'],[2.33,'Qs8c3h8d/Qd8s'],[2.66,'Qs8c3h8d/8h8s'],[3,'Qs8c3h8d']),
 montage('queen-ten-turn-map',[-.24,.14,.87],[0,'QsTs'],[1,'Jc8d4s/QsTs'],[3,'Jc8d4s9h/QsTs','8d9hTsJcQs'],[4,'Jc8d4s3s/QsTs','4s3sQsTs'],[5,'Jc8d4sKh/QsTs'],[5.56,'Jc8d4sQd/QsTs'],[6,'Jc8d4s9h/QsTs'],[7,'Jc8d4s2h/QsTs']),
 exhibit('river-price-or-brake',[.21,.16,-.8],[0,'Qh8h6c/AcQs'],[1,'Qh8h6c2s/AcQs'],[2,'Qh8h6cQd/AcQs'],[3,'Qh8h6c9h/AcQs']),
 montage('two-clubs-in-hand',[-.24,.17,.82],[0,'9c6c2d'],[1,'9c6c2dKc'],[2,'9c6c2dKc/AcQh'],[2.5,'9c6c2dKc/AcQc','9c6cKcAcQc']),
 exhibit('quiz-count-diamonds',[.26,.17,-.87],[0,'Ad5d'],[1,'Kd8d3c2d/Ad5d']),
 exhibit('quiz-three-plus-two-clubs',[-.21,.14,.81],[0,'Kc9c3d'],[1,'Kc9c3d7c/AcJc'])
].map(shot=>({...shot,optics:true}));

const semiFilm=[
 exhibit('turn-hearts-two-routes',[.26,.14,-.85],[0,'Ah6h'],[1,'Jh5h3cKs/Ah6h'],[2,'Jh5h3cKs8h/Ah6h','Jh5h8hAh6h'],[4,'Ah6h'],[6,'Jh5h3cKs/Ah6h']),
 exhibit('nut-spades-with-overcard',[-.24,.15,.86],[0,'AsQs'],[1,'Ks7s4d/9h8h'],[3,'Ks7s4d/AsQs'],[5,'AsQs'],[7,'Ks7s4d/AsQs','Ks7sAsQs']),
 montage('small-pair-or-ace',[.23,.16,-.81],[0,'Kh6h2c/JhTh'],[2,'Kh6h2c/JhTh4s4c'],[2.51,'Kh6h2c/JhThAs7c'],[2.84,'Kh6h2c/JhTh']),
 exhibit('nine-river-hearts',[-.24,.18,.82],[0,'Kh8h3c/Ah5h'],[2,'Kh8h3c6h/Ah5h'],[3,'Kh8h3c/Ah5h'],[5,'Kh8h3c2d/Ah5h']),
 montage('flush-against-a-boat',[.22,.17,-.8],[0,'Kh8h3c2d6h/JhTh'],[2,'Kh8h3c2d6h/JhThAh5h'],[2.56,'Kh8h3c2h3d/JhThKsKc']),
 montage('weak-showdown-strong-draw',[-.26,.16,.83],[0,'9s6s2d/8s7s'],[1,'9s6s2d/8s7s','9s6s8s7s'],[2,'9s6s2d/8s7s4h4c'],[3,'9s6s2dTs/8s7s']),
 montage('three-live-draws',[.21,.16,-.86],[0,'9s6s2d/8s7s'],[2,'Kh8h3c/Ah5h'],[2.22,'Qd9h3s/JsTc'],[2.53,'9s6s2d/8s7s'],[2.81,'9s6s2d/8s7s','9s6s8s7s']),
 exhibit('pair-and-gutshot',[-.25,.15,.84],[0,'8s7s'],[1,'Th8c6s/8s7s'],[2,'Th8c6s9h/8s7s','Th8c6s9h7s'],[3,'Th8c6s/8s7s'],[4,'Th8c3s/6h5d']),
 exhibit('heart-seven-called',[.24,.14,-.79],[0,'Ah7h'],[1,'Kh9h4c2s/Ah7h'],[3,'Kh9h4c2s8h/Ah7h','Kh9h8hAh7h']),
 exhibit('quiz-eight-seven-still-live',[-.24,.18,.81],[0,'9c6s2d/8h7c'],[1,'9c6s2d/8h7c']),
 exhibit('quiz-final-heart',[.25,.14,-.8],[0,'Kh9h4c2s/Ah7h'],[5,'Kh9h4c2sJh/Ah7h'])
].map(shot=>({...shot,optics:true}));

const bluffFilm=[
 exhibit('missed-eight-seven-king-high',[.26,.15,-.83],[0,'8c7d'],[1,'Ks6c5h/8c7d'],[2,'Ks6c5h2dQh/8c7d'],[3,'8c7d'],[5,'Ks6c5h2dQh/8c7d'],[8,'Ks6c5h2dQh/8c7d','KsQh8c7d6c']),
 exhibit('ace-blocks-spade-calls',[-.24,.17,.8],[0,'AsJd'],[1,'Ks9d6s3c2s/AsJd'],[3,'Ks9d6s3c2s/AsJd','As'],[5,'AsJd'],[7,'Ks9d6s3c2s/AsJd']),
 montage('compare-missed-high-cards',[.22,.16,-.87],[0,'Ks6c5h2dTh'],[2,'Ks6c5h2dTh/8c7d'],[2.48,'Ks6c5h2dTh/QsJd'],[3,'Ks6c5h2dTh/9s9c']),
 exhibit('lone-ace-needs-another',[-.25,.15,.8],[0,'Ks9d6s3c2s'],[1,'Ks9d6s3c2s/As5d','As'],[3,'Ks9d6s3c2s/As5s','AsKs6s5s2s']),
 exhibit('two-checks-rivered-set',[.23,.14,-.86],[0,'Ks8d3h/5s5c'],[1,'Ks8d3h2d/5s5c'],[2,'Ks8d3h2d5h/5s5c','5h5s5c'],[3,'Ks8d3h2d5h/Kh9c']),
 montage('remove-or-release',[-.26,.16,.83],[0,'Ks9d6s3c2s/AsJd'],[1,'Ks9d6s3c2s/AsJd','As'],[1.52,'Jd9d4c2s7c/QsTs']),
 exhibit('diamonds-left-available',[.23,.14,-.82],[0,'Jd9d4c'],[1,'Jd9d4c2s7c'],[2,'Jd9d4c2s7c/KdTd','KdTd'],[3,'Jd9d4c2s7c/QsTs'],[4,'Jd9d4c2s7c/QsTsKdTd']),
 exhibit('three-bluff-profiles',[-.22,.16,.87],[0,'Ks9d6s3c2s/AsJd'],[2,'Ks9d6s3c2s/AsJd','As'],[4,'Jd9d4c2s7c/QsTs'],[6,'Jd9d4c2s7c/8s8hAcTs']),
 exhibit('missed-nine-eight',[.24,.15,-.79],[0,'JhTd3c/9s8s'],[1,'JhTd3c2s4h/9s8s'],[2,'JhTd3c2s4h/9s8s6d6c']),
 exhibit('quiz-lone-heart',[-.27,.13,.84],[0,'Kh9h7c3d2h'],[1,'Kh9h7c3d2h/AhJd']),
 exhibit('quiz-lone-spade',[.25,.18,-.8],[0,'Ks9d6s3c'],[1,'Ks9d6s3c2s/AsJd'])
].map(shot=>({...shot,optics:true}));

const whoFilm=[
 montage('who-calls-light',[.25,.15,-.86],[0,'Kh9s5c4d2h'],[1,'Kh9s5c4d2h/QdJc'],[2,'Kh9s5c4d2h/AcKs9dTd'],[3,'Kh9s5c4d2h/5d6h'],[5,'Kh9s5c4d2h/9dTd']),
 {...rack('forty-versus-fifty',[-.24,.16,.83],[0,[6,5]],[2,[6,5],[4,5]],[3,[6,5],[6,5]]),stackTotals:true},
 montage('reluctant-to-release',[.22,.14,-.8],[0,'Ad9h6c5d2s'],[1,'Ad9h6c5d2s/9cTc'],[2,'Ad9h6c5d2s/6s7h'],[3,'Ad9h6c5d2s/JcTh6s7h'],[4,'Ad9h6c5d2s/9cTc']),
 montage('two-river-opponents',[-.23,.16,.86],[0,'Qd8s5h3c2h'],[2,'Qd8s5h3c2h/Qh7h'],[2.57,'Qd8s5h3c2h/Ah8h'],[3,'Jd8c4s2h'],[4,'Jd8c4s2hAs/KcQc']),
 exhibit('river-range-ceiling',[.25,.15,-.83],[0,'Jd8c4s2hAs'],[1,'Jd8c4s2hAs/JsTc8d9d'],[2,'Jd8c4s2hAs/KhJh'],[3,'Jd8c4s2hAs']),
 montage('ace-river-after-checks',[-.22,.17,.79],[0,'KcQc'],[2,'Jd8c4s/KcQc'],[3,'Jd8c4s2h/KcQc'],[4,'Jd8c4s2hAs/KcQc'],[5,'Jd8c4s2hAs/JsTh8d9h'],[5.68,'Jd8c4s2hAs/7d7c'],[6,'Jd8c4s2hAs/AcJh']),
 seats('missed-raise-opportunities',[.26,.13,-.84],(i,p)=>i===1?[0,2]:p<.5?[2]:[0],()=>0),
 {...timedRack('pressure-on-one-pair',[-.24,.14,.85],[0,[6,5]],[1,[6,5],[2,5]],[1.45,[6,5],[6,5]]),stackTotals:true},
 montage('prior-weak-calls',[.26,.18,-.84],[0,'KhJc7d5c2h'],[1,'KhJc7d5c2h/8d7c'],[1.56,'AhTh6c4d2s/6s8s'],[2,'KhJc7d5c2h/7c8d']),
 seats('quiz-two-opponent-histories',[-.22,.16,.86],(i,p)=>i===1?(p<.5?[2]:[5]):[2,5],()=>0),
 exhibit('quiz-calls-with-fives',[.24,.17,-.79],[0,'Qs9s5d4c2h/5c7d'],[1,'Qs9s5d4c2h/5c7dTs8s'])
].map(shot=>({...shot,optics:true}));

const riverFilm=[
 {...timedRack('sixty-including-wager',[.26,.15,-.82],[0,[8,5]],[2,[8,5],[4,5]],[3,[6,10]],[5,[6,10],[4,5]]),stackTotals:true},
 montage('last-card-royal-split',[-.21,.16,.79],[0,'AcKcQc'],[1,'AcKcQcJc/AsAh9c8c'],[2,'AcKcQcJc2s/AsAh9c8c'],[3,'AcKcQcJc2s/AsAh9c8c','AcKcQcJc9c'],[3.55,'AcKcQcJcTc/AsAh9c8c','AcKcQcJcTc']),
 montage('two-poles-same-bet',[.23,.17,-.84],[0,'Ks8h5d2cJh'],[1,'Ks8h5d2cJh/8d8c'],[1.36,'Ks8h5d2cJh/7s6s'],[1.7,'Ks8h5d2cJh/9s9d'],[2,'Ks8h5d2cJh/8d8c7s6s']),
 exhibit('set-of-eights-value',[-.24,.17,.82],[0,'8d8c'],[1,'Ks8h5d2cJh/8d8c'],[2,'Ks8h5d2cJh/8d8c','8d8c8h'],[4,'Ks8h5d2cJh/8d8cKhQd']),
 montage('nine-kicker-response',[.22,.13,-.75],[0,'Kh9h'],[1,'Kc8d5s2h3c/Kh9h'],[2,'Kc8d5s2h3c/Kh9hKs7s'],[2.52,'Kc8d5s2h3c/Kh9h8s7h'],[4,'Kc8d5s2h3c/Kh9hKdJd'],[5,'Kc8d5s2h3c/9s9d']),
 exhibit('give-up-missed-six',[-.27,.14,.84],[0,'7c6c'],[1,'Ks8h5d/7c6c'],[2,'Ks8h5d2c/7c6c'],[3,'Ks8h5d2cJh/7c6c'],[4,'Ks8h5d2cJh/7c6c','KsJh8h7c6c']),
 montage('queen-jack-isolate',[.24,.17,-.79],[0,'QcJc'],[2,'Qh9h5c2d3s/QcJc'],[3,'QcJc'],[5,'Qh9h5c2d3s/QcJc'],[6,'Qh9h5c2d3s/QcJcAhTh'],[7,'Qh9h5c2d3s/QcJcQsKs']),
 {...timedRack('river-price-doubles',[-.23,.18,.81],[0,[8,5]],[2,[8,5],[4,5]],[3,[8,5],[4,5],[4,5]],[5,[8,5],[8,5],[8,5]],[6,[8,5],[4,5],[4,5]],[8,[6,10],[2,10]]),stackTotals:true},
 montage('empty-hearts-combos',[.21,.16,-.83],[0,'Qh9h5c2d3s'],[2,'Qh9h5c2d3s/QcJc'],[3,'Qh9h5c2d3s/QcJcKhTh'],[4,'Qh9h5c2d3s/QcJc9s9d'],[4.45,'Qh9h5c2d3s/QcJcJhTh']),
 exhibit('threshold-and-raise',[-.24,.15,.78],[0,'QcJc'],[1,'Qh9h5c2d3s/QcJc'],[2,'Qh9h5c2d3s/QcJcAhKh'],[3,'Qh9h5c2d3s/QcJcQd9c'],[4,'Qh9h5c2d3s/QcJcJhTh']),
 exhibit('missed-hearts-last-card',[.26,.14,-.78],[0,'QcJc'],[2,'Qh9h5c2d3s/QcJc'],[3,'Qh9h5c2d3s/QcJcAhTh','Qh9hAhTh'],[4,'Qh9h5c2d3s/QcJc']),
 montage('two-pair-floor',[-.22,.18,.8],[0,'Qh9h5c2d3s/QcJc'],[1,'Qh9h5c2d3s/QcJcKhJh'],[1.55,'Qh9h5c2d3s/QcJcAh8h'],[3,'Qh9h5c2d3s/QcJcQd9s'],[3.53,'Qh9h5c2d3s/QcJc5d5s']),
 {...timedRack('one-quarter-or-third',[.24,.15,-.86],[0,[4,10]],[2,[4,10],[2,10],[2,10]],[3,[4,10],[4,10],[4,10]]),stackTotals:true},
 montage('phase-four-runout',[-.24,.17,.83],[0,'AsKs'],[1,'8sJd2s/AsKs'],[2,'8sJd2sQc/AsKs'],[2.55,'8sJd2sQc5s/AsKs','AsKs8s5s2s'],[3,'8sJd2sQc5s/AsKsJsJc']),
 {...timedRack('quarter-share-recap',[.22,.14,-.79],[0,[4,10],[2,10]],[1,[6,10]],[2,[6,10],[4,5]],[3,[4,5],[4,5],[4,5],[4,5]]),stackTotals:true},
 {...timedRack('quiz-forty-five-after',[-.26,.14,.82],[0,[9,5]],[1,[9,5],[3,5]]),stackTotals:true},
 {...timedRack('quiz-sixty-after',[.23,.18,-.8],[0,[6,10]],[1,[6,10],[2,10]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const patternFilm=[
 seats('track-the-cutoff',[.24,.13,-.85],(i,p)=>i<2?[3,4,5,0]:i<5?[5,0,2]:[5],(i,p)=>Math.min(i,3)),
 matrix('watch-range-shrink',[-.25,.15,.78],[0,'pairs','7d7c'],[1,['AA','KK','QQ','JJ','TT','99','88','77','AKs','AQs','AJs'],'AsJs'],[2,['AA','KK','QQ','AKs'],'AhAd'],[3,['AA','KK'],'KsKc']),
 seats('voluntary-before-flop',[.22,.16,-.8],i=>i<3?[3,4,5]:i===3?[3]:i===4?[3,4,5,0,1]:i===5?[4,0,1]:[1,2]),
 {...timedRack('match-or-raise',[-.25,.18,.84],[0,[6,5]],[2,[6,5],[2,5]],[3,[6,5],[2,5],[2,5]],[4,[6,5],[2,5],[6,5]]),stackTotals:true},
 montage('weak-pair-and-draw',[.24,.17,-.81],[0,'8s7s'],[3,'Kh8c2s/8s7s'],[4,'Kh8c2s/8s7s'],[4.49,'Kh8c2s/As5s'],[5,'Kh8c2s/8d8h']),
 matrix('rare-entry-rock',[-.22,.14,.86],[0,['AA','KK','QQ','AKs','AKo'],'AdKd'],[2,['AA','KK','QQ'],'QcQs'],[2.53,['AA','KK'],'AcAh']),
 montage('pressure-with-air',[.23,.15,-.84],[0,'9c4d'],[1,'Ks8h2s/9c4d'],[2,'Ks8h2s6h/9c4d'],[2.5,'Ks8h2s6h2c/9c4d'],[3,'Ts9s']),
 matrix('selected-broadways',[-.25,.17,.86],[0,['AA','KK','QQ','JJ','TT','AKs','AKo','AQs','AJs','KQs'],'KhQh'],[2,['AKs','AKo'],'AsKc'],[3,['AA','KK','QQ','JJ','TT'],'TcTs']),
 montage('repeated-limp-small-pair',[.25,.15,-.78],[0,'7c2d'],[2,'Qd9h4c6s2h/4s5s'],[3,'4s5s'],[4,'Qc8d3s/3c5c'],[4.5,'Qc8d3sJdKh/3c5c'],[5,'Qc8d3sJdKh/3c5c','3s3c']),
 seats('one-orbit-is-a-clue',[-.23,.17,.83],(i,p)=>i<3?[3]:i<5?[Math.floor(p*6)%6]:[5,0],(i,p)=>i<3?0:i<5?Math.floor(p*6):5),
 seats('read-one-opponent',[.22,.15,-.81],i=>i<3?[0,1,2,3,4,5]:[0,2],i=>i<3?i:2),
 montage('three-style-studies',[-.21,.18,.81],[0,'Jd8s'],[2,'Ks8c2d/Jd8s'],[2.35,'AdAc'],[2.68,'7h6h']),
 seats('observe-separated-actions',[.26,.17,-.81],i=>i===0?[0,1,2,3,4,5]:i===1?[2,3,5]:[3],i=>Math.min(i,2)),
 montage('quiz-three-river-calls',[-.23,.15,.84],[0,'Qd8c6s2d3c/Qs7s'],[1,'KsJs9h4d2c/JcTc'],[2,'Ah9h7d3s2c/9s8c']),
 seats('quiz-opponent-entry',[.25,.14,-.82],i=>i<1?[3,4,5]:[4,2],i=>i<1?0:1)
].map(shot=>({...shot,optics:true}));

const callerFilm=[
 montage('ace-king-weaker-pairs',[.24,.15,-.79],[0,'AhKd'],[1,'Ad7h2c/AhKd'],[3,'AhKd'],[5,'Ad7h2c/AhKd'],[6,'Ad7h2c/AhKdAcQs'],[7,'Ad7h2c/AhKd7c8c']),
 exhibit('pair-paying-price',[-.23,.14,.82],[0,'AsQd'],[1,'Qh8c4d/AsQd'],[2,'Qh8c4d/AsQd8s9s'],[3,'Qh8c4d/JcTs']),
 montage('dry-king-three-value-hands',[.25,.16,-.83],[0,'Ks8d3c'],[2,'Ks8d3c/KhQd'],[2.42,'Ks8d3c/AcAd'],[2.71,'Ks8d3c/8s3h'],[3,'Ks8d3c/KhQd8h9h'],[4,'Ks8d3c8c/KhQd8h9h']),
 {...timedRack('call-rate-two-prices',[-.21,.17,.82],[0,[6,5]],[1,[6,5],[2,5]],[2,[6,5],[2,5],[2,5]],[2.55,[6,5],[4,5],[4,5]],[3,[6,5]]),stackTotals:true},
 montage('passive-raise-of-kings',[.24,.15,-.84],[0,'KhJd'],[1,'Kc9s5d/KhJd'],[2,'Kc9s5d2h/KhJd'],[2.5,'Kc9s5d2h3c/KhJd'],[3,'Kc9s5d2h3c/KhJd5c5h']),
 montage('king-kicker-lead',[-.24,.18,.83],[0,'AhKd'],[2,'Ad7h2c/AhKd'],[3,'Ad7h2c/AhKdAsJc'],[3.49,'Ad7h2c/AhKd6d6s'],[4,'AhKd'],[6,'Ad7h2c/AhKd','AdAhKd']),
 montage('weaker-ace-or-set',[.23,.16,-.79],[0,'Ad7h2c/AhKd'],[2,'Ad7h2c/AhKdAcQs'],[2.35,'Ad7h2c/AhKd7s8s'],[2.7,'Ad7h2c/AhKd5d2d'],[3,'Ad7h2cJs/AhKd7d7c']),
 seats('isolate-from-the-button',[-.22,.15,.8],i=>i<2?[4]:i===2?[4,0,1,2]:[4,0]),
 {...timedRack('one-blind-per-limper',[.25,.16,-.82],[0,[3,1]],[1,[3,1],[1,1]],[1.55,[3,1],[1,1],[1,1]],[2,[5,1]]),stackTotals:true},
 exhibit('weak-call-river-trips',[-.25,.18,.83],[0,'Ad7h2c/AhKd7s8s'],[1,'Ad7h2cJc7d/AhKd7s8s','7h7d7s'],[2,'Ad7h2cJc/AhKd7s8s'],[3,'Ad7h2c/AhKd']),
 exhibit('queen-and-bottom-pair',[.23,.15,-.8],[0,'AsQc'],[1,'Qd7c3h/AsQc3c4c'],[2,'Qd7c3h/AsQc'],[3,'Qd7c3h3d/AsQc3c4c']),
 exhibit('quiz-a-weaker-pair',[-.22,.18,.82],[0,'Kh8c4s3d2s/KcQd'],[1,'Kh8c4s3d2s/KcQd8s7s']),
 exhibit('quiz-small-river-history',[.24,.16,-.81],[0,'Jc9d6h2s3d/AsJh'],[1,'Jc9d6h2s3d/AsJh9h8c'],[2,'Jc9d6h2s3d/AsJh'])
].map(shot=>({...shot,optics:true}));

const selectiveFilm=[
 matrix('reopen-selectively',[.21,.16,-.77],[0,['AA','KK','QQ','JJ','TT','AKs','AKo','AQs','KQs'],'KcQc'],[2,['AA','KK','QQ','AKs','AKo'],'AhKd'],[5,['AA','KK','QQ','AKs','AKo'],'QsQh']),
 seats('both-blinds-together',[-.25,.16,.82],i=>i<3?[1,2]:i<5?[0,1,2]:i<7?[1,2]:[0]),
 exhibit('check-can-hide-a-set',[.26,.14,-.8],[0,'AcJd'],[1,'7s5h2d/AcJd'],[3,'7s5h2d/AcJd5s5c','5h5s5c']),
 {...timedRack('first-and-second-reraise',[-.24,.17,.85],[0,[1,1],[2,1]],[1,[1,1],[2,1],[5,1]],[1.49,[1,1],[2,1],[5,1],[8,2]],[2,[1,1],[2,1],[8,2],[8,5]]),stackTotals:true},
 montage('offsuit-queen-pressure',[.22,.15,-.84],[0,'AdQs'],[1,'AdQsQhQc'],[1.47,'AdQsAcKh'],[2,'AdQsKsKd'],[3,'AdQs']),
 montage('deuces-two-left',[-.23,.16,.79],[0,'2c2s'],[1,'2c2s2h2d','2h2d'],[1.49,'Kh7c3s/2c2s'],[2,'Kh7c2d/2c2s','2c2s2d']),
 matrix('strong-range-contrast',[.25,.15,-.83],[0,['AA','KK','QQ','AKs','AKo'],'AsAh'],[1,['AA','KK','QQ','AKs','AKo'],'KdKc'],[2,['AA','KK','QQ','AKs','AKo'],'AcKh']),
 seats('quiz-no-peek-at-aces',[-.26,.15,.84],i=>i===0?[4,0]:[0]),
 {...timedRack('quiz-unseen-reraise',[.21,.18,-.78],[0,[1,1],[2,1],[6,1]],[1,[1,1],[2,1],[6,1],[9,2]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const aggressiveFilm=[
 matrix('pressure-can-be-premium',[.22,.16,-.85],[0,['AA','KK','QQ','JJ','AKs','AJs','76s','65s'],'7c6c'],[1,['AA','KK','QQ','JJ','AKs','AJs','76s','65s'],'AsAh'],[3,['AA','KK','QQ','JJ','AKs','AJs','76s','65s'],'AcJc'],[5,['AA','KK','QQ','JJ','AKs','AJs','76s','65s'],'KdKh6s5s']),
 montage('hold-king-jack',[-.23,.15,.81],[0,'KdJh'],[2,'Kc8s4d/KdJh'],[3,'Kc8s4d/KdJh6c5c'],[5,'Kc8s4d/KdJh'],[6,'KdJh'],[8,'Kc8s4d/KdJh','KdKc']),
 montage('made-pair-or-high-cards',[.25,.16,-.79],[0,'AsJd'],[2,'Js8h2c/AsJd'],[2.53,'Ks7h4d/KhQc'],[3,'9d9c'],[4,'8d5s2h/9d9c']),
 exhibit('invite-half-pot-bluff',[-.21,.18,.87],[0,'AhKc'],[1,'Kd8s3h/AhKc'],[2,'Kd8s3h/AhKcQcJs']),
 montage('bluff-catch-the-size',[.24,.16,-.78],[0,'QcTh'],[1,'Qh8h5s2d3c/QcTh'],[2,'Qh8h5s2d3c/QcThJh9h'],[3,'Qh8h5s2d3c/QcThAsQd']),
 montage('swing-on-seven',[-.23,.17,.78],[0,'AsKc7s4s'],[1,'Ac7d2h/AsKc7s4s'],[1.45,'Ac7d2hJc/AsKc7s4s'],[1.74,'Ac7d2hJc7h/AsKc7s4s','7s7d7h'],[3,'7s4s'],[4,'AsKc']),
 seats('immediate-left-observer',[.22,.14,-.81],(i,p)=>i<2?[4,5]:i===2?p<.48?[4]:[5]:[4,5]),
 {...timedRack('price-against-pressure',[-.24,.16,.85],[0,[8,5]],[1,[8,5],[4,5]],[3,[8,5],[4,5],[4,5]]),stackTotals:true},
 {...timedRack('quiz-three-streets',[.23,.17,-.83],[0,[4,5],[2,5],[2,5]],[1,[8,5],[4,5],[4,5]],[2,[8,10],[4,10]]),stackTotals:true},
 seats('quiz-unseen-aggressor',[-.21,.16,.81],i=>i===0?[5,0,2]:[0,2])
].map(shot=>({...shot,optics:true}));
const paceFilm=[
 seats('compare-clock-speed',[.23,.16,-.86],(i,p)=>i<3?[1,2]:[Math.floor(p*(i<5?6:3))%6],i=>i<5?0:2),
 montage('omaha-or-holdem',[-.25,.14,.82],[0,'AhKh'],[2,'AhKhJcTc'],[2.59,'AhKh']),
 seats('preflop-next-to-act',[.24,.17,-.77],(i,p)=>i<2?[1,2]:[(3+Math.floor((i+p-2)*3))%6]),
 exhibit('bottom-pair-practice',[-.22,.16,.83],[0,'AsQd'],[1,'Qh7d2c/AsQd2s5s'],[2,'Qh7d2c/AsQd'],[3,'Qh7d2c/AsQd7s8s']),
 seats('left-until-order-changes',[.25,.16,-.83],(i,p)=>i<2?[4,5]:i<4?p<.5?[4]:[5]:[0,1],i=>i<4?0:2),
 {...timedRack('pot-before-and-after-fee',[-.24,.17,.86],[0,[10,2]],[1,[10,2]],[2,[9,2],[1,1],[1,1]],[3,[9,2],[1,1]]),stackTotals:true},
 seats('four-see-flop',[.22,.18,-.82],(i,p)=>i<2?[0]:i<4?[5,0]:i<7?[5,0,1]:i===7?[5,0]:[1,2],i=>i<2?1:0),
 seats('compare-practice-tempo',[-.24,.17,.83],(i,p)=>i<2?[1,2]:i===2?[(3+Math.floor(p*6))%6]:[3+Math.floor(p*2)]),
 {...timedRack('quiz-count-the-call',[.25,.15,-.79],[0,[6,5]],[1,[6,5],[3,5]],[3,[6,5],[3,5],[3,5]]),stackTotals:true},
 seats('quiz-find-next-actor',[-.22,.16,.85],(i,p)=>i<1?[1,2]:[(3+i-1)%6])
].map(shot=>({...shot,optics:true}));

const formatFilm=[
 {...timedRack('same-stack-blinds-double',[.24,.16,-.84],[0,[10,100],[10,100]],[3,[10,100],[10,100],[1,100]],[5,[10,100],[10,100],[2,100]]),stackTotals:true},
 {...timedRack('rebuy-versus-entry',[-.22,.18,.85],[0,[8,5]],[2,[8,5],[6,5]],[3,[10,100],[10,100]],[4,[1,100]],[5,[10,100],[10,100]]),stackTotals:true},
 {...timedRack('big-blind-from-two-to-four',[.25,.14,-.8],[0,[20,100],[20,100]],[1,[20,100],[20,100],[2,100]],[2.55,[20,100],[20,100],[4,100]]),stackTotals:true},
 {...timedRack('big-blind-ante-five-hundred',[-.24,.17,.81],[0,[1,100],[2,100]],[2,[1,100],[2,100],[2,100]],[3,[5,100]]),stackTotals:true},
 seats('finishers-at-the-table',[.23,.16,-.86],i=>i<4?[0,1,2,3,4,5]:i===4?[5,0,2]:[0]),
 {...timedRack('two-or-two-and-half',[-.25,.14,.81],[0,[1,1],[2,1]],[2,[1,1],[2,1],[4,1]],[2.5,[1,1],[2,1],[5,1]]),stackTotals:true},
 seats('cash-seat-departs',[.22,.17,-.82],i=>i<1?[0,1,2,3,4,5]:[1,2,3,4,5]),
 seats('from-early-to-bubble',[-.22,.18,.83],i=>i<2?[3,4,5,0,1,2]:i===2?[1,2]:[0,1,2,5],i=>i<2?0:1),
 {...timedRack('two-thousand-new-level',[.24,.15,-.84],[0,[20,100]],[1,[20,100],[1,100]],[1.57,[20,100],[2,100]]),stackTotals:true},
 {...timedRack('quiz-twelve-hundred',[-.23,.16,.81],[0,[12,100],[6,10]],[1,[12,100],[12,10]]),stackTotals:true},
 {...timedRack('quiz-twenty-hundreds',[.26,.16,-.78],[0,[10,100],[10,100]],[1,[10,100],[10,100],[1,100]],[1.6,[10,100],[10,100],[2,100]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const depthFilm=[
 {...timedRack('three-thousand-two-levels',[.24,.16,-.83],[0,[3,1000]],[3,[3,1000],[1,100]],[5,[3,1000],[2,100]]),stackTotals:true},
 {...timedRack('m-cost-of-one-orbit',[-.24,.15,.81],[0,[10,1000]],[5,[1,500],[1,1000],[1,1000]],[6,[5,500]],[7,[15,1000],[5,500]],[9,[10,1000],[5,500]]),stackTotals:true},
 montage('deep-straight-or-set',[.22,.14,-.78],[0,'5h5c'],[2,'Ks8h5d/5h5c'],[3,'7s6s'],[3.54,'8d5c4h/7s6s','8d7s6s5c4h']),
 seats('big-blind-resteal',[-.26,.16,.81],i=>i<3?[0,1,2]:i===3?[0]:[2]),
 matrix('eleven-blinds-first-in',[.24,.15,-.83],[0,'pairs','9d9h'],[2,['AA','KK','QQ','JJ','AKs','AKo'],'AcKd'],[3,['AA','KK','QQ','JJ','AKs','AKo'],'QhQs']),
 {...timedRack('danger-eight-blinds',[-.22,.15,.81],[0,[8,1]],[2,[6,1],[2,1]],[3,[8,1]]),stackTotals:true},
 exhibit('seven-six-straight-potential',[.26,.16,-.78],[0,'7s6s'],[1,'9c8d5h/7s6s','9c8d7s6s5h'],[2,'7s6s'],[3,'Kc8h2d/7s6s']),
 montage('late-open-dominated',[-.21,.18,.82],[0,'Ah9c'],[1,'Ah9c'],[1.32,'KsJd'],[1.63,'QcTh'],[2,'Ah9cAsKh']),
 {...timedRack('sixty-plays-twelve',[.25,.14,-.8],[0,[6,10],[12,1]],[2,[6,10],[12,1]],[3,[12,1],[12,1]]),stackTotals:true},
 {...timedRack('three-of-eleven',[-.25,.17,.84],[0,[11,1]],[1,[8,1],[3,1]],[2,[8,1]]),stackTotals:true},
 {...timedRack('thirty-falls-to-fifteen',[.22,.15,-.81],[0,[6,500]],[1,[6,500],[1,100]],[2,[6,500],[2,100]]),stackTotals:true},
 {...timedRack('quiz-twenty-four-hundreds',[-.24,.16,.85],[0,[12,100],[12,100]],[1,[12,100],[12,100],[2,100]]),stackTotals:true},
 {...timedRack('quiz-three-thousands',[.26,.14,-.79],[0,[3,1000]],[1,[3,1000],[1,100]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

// Nine-handed examples, counted by combinations. Offsuit connectors end at jack-ten.
const shoveCells=(pairs,suited,offsuit)=>{
 const list=ranksForGrid.slice(0,ranksForGrid.indexOf(pairs)+1).map(r=>r+r);
 for(const [suffix,minima] of [['s',suited],['o',offsuit]]){
   for(const [high,low] of minima.split(' ')){
     for(const kicker of ranksForGrid.slice(ranksForGrid.indexOf(high)+1,ranksForGrid.indexOf(low)+1)){
       list.push(high+kicker+suffix);
     }
   }
 }
 return list;
};
const shoveUTG=shoveCells('3','A7 KT QT JT','AT KQ');
const shoveCO=shoveCells('2','A2 K5 Q9 J9 T9','A2 KT QT JT');
const shoveBTN=shoveCells('2','A2 K2 Q2 J5 T7 97 86 76 65','A2 K2 Q8 J9 T9');
const shoveSB=shoveCells('2','A2 K2 Q2 J2 T2 92 82 72 62 52 42 32','A2 K2 Q2 JT T9 98 87 76 65 54');
function timedChart(name,lens,length,...cuts){
 const shot=matrix(name,lens,...cuts.map(([en,,...rest])=>[en,...rest]));
 const spanish=matrix(name,lens,...cuts.map(([,es,...rest])=>[es,...rest]));
 return {...shot,forBeats:n=>n===length?{...spanish,optics:true}:{...shot,optics:true}};
}
const shoveFilm=[
 {...timedRack('three-from-eight',[.22,.17,-.85],[0,[8,1]],[3,[5,1],[3,1]],[5,[5,1]]),stackTotals:true},
 exhibit('ace-seven-button',[-.23,.16,.79],[0,'Ac7d'],[3,'Ac7d','Ac'],[4,'Ac7d']),
 {...timedRack('live-blind-dead-ante',[.23,.16,-.82],[0,[12,1]],[2,[12,1],[1,.5],[1,1],[1,1]],[4,[12,1],[5,.5],[11,1]],[6,[5,5],[1,.5]]),stackTotals:true},
 {...timedRack('eleven-gains-two-half',[-.25,.18,.87],[0,[11,1]],[1,[11,1],[1,.5],[1,1],[1,1]],[2,[11,1],[5,.5]],[3,[13,1],[1,.5]]),stackTotals:true},
 montage('live-king-nine-spades',[.22,.16,-.81],[0,'Ks9sAdQc'],[1,'7sTd2h/Ks9sAdQc'],[2,'7sTd2h4s/Ks9sAdQc'],[2.5,'7sTd2h4s3s/Ks9sAdQc','Ks9s7s4s3s'],[3,'Ks9sAdQc']),
 {...timedRack('eleven-to-call',[-.26,.16,.79],[0,[14,1],[1,.5]],[2,[14,1],[1,.5],[11,1]],[3,[5,5],[1,.5]]),stackTotals:true},
 matrix('four-opening-shoves',[.23,.17,-.84],[0,shoveUTG,'AdAs'],[4,shoveUTG,'3s3d'],[5,shoveCO,'Th9h'],[6,shoveBTN,'Qs8d'],[7,shoveSB,'5d4h']),
 matrix('pairs-suited-off-plus',[-.25,.16,.78],[0,shoveUTG,'3d3h'],[3,shoveUTG.filter(c=>c.length===2),'3h3sAhAd'],[4,shoveUTG.filter(c=>c[0]==='A'&&c[2]==='s'),'As7sAhKh'],[5,shoveUTG.filter(c=>c[0]==='A'&&c[2]==='o'),'AcThAdKs']),
 timedChart('early-and-cutoff-ranges',[.22,.16,-.81],7,[0,0,shoveUTG,'3s3d'],[2,3,shoveUTG,'KhQcJdTd'],[3,4,shoveCO,'2c2h'],[4,6,shoveCO,'As9c']),
 timedChart('button-and-blind-ranges',[-.21,.17,.84],7,[0,0,shoveBTN,'Qs8d'],[3,4,shoveBTN,'7s6s'],[4,5,shoveSB,'5d4h'],[5,6,shoveSB,'3c2c']),
 seats('shover-stays-in',[.25,.17,-.81],i=>i<2?[0,1,2]:i===2?[0,1]:[0,1,2]),
 {...timedRack('bubble-two-stacks',[-.23,.16,.78],[0,[8,1],[8,5]],[1,[8,1],[8,5]],[2,[8,5],[8,1]]),stackTotals:true},
 {...timedRack('decision-before-three',[.21,.17,-.83],[0,[8,1]],[1,[5,1],[3,1]],[2,[5,1],[3,1],[8,1]]),stackTotals:true},
 seats('quiz-plan-from-cutoff',[-.25,.16,.85],i=>i<1?[5]:[5,0,1,2]),
 {...timedRack('quiz-eight-starting',[.23,.14,-.8],[0,[8,1]],[1,[8,1]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const bubbleFilm=[
 seats('six-chasing-five',[.24,.15,-.82],i=>i<4?[0,1,2,3,4,5]:i<5?[0,1,2,3,4]:[0,1,2,3,4,5]),
 seats('bubble-seat-departs',[-.22,.16,.8],(i,p)=>i<2||p<.56?[0,1,2,3,4,5]:[1,2,3,4,5]),
 {...timedRack('chip-or-prize-double',[.25,.15,-.81],[0,[3,1000]],[1,[6,1000]],[2,[3,1000],[9,500],[2,1000],[1,500]],[3,[15,500],[2,1000],[1,500]]),stackTotals:true},
 {...timedRack('icm-four-live-stacks',[-.22,.14,.87],[0,[3,1000],[9,500],[2,1000],[1,500]],[3,[5,10],[3,10],[2,10]],[4,[3,1000],[9,500],[2,1000],[1,500]],[9,[6,1000],[3,500],[2,1000],[1,500]],[11,[5,500],[5,500],[5,500],[5,500]]),stackTotals:true},
 {...timedRack('three-thousand-to-six',[.24,.16,-.83],[0,[3,1000],[9,500],[2,1000],[1,500]],[2,[3,1000]],[3,[1,500]],[4,[3,1000],[9,500],[2,1000],[1,500]],[5,[6,1000],[3,500],[2,1000],[1,500]]),stackTotals:true},
 {...timedRack('fourth-earns-nothing',[-.23,.17,.84],[0,[3,1000],[9,500],[2,1000],[1,500]],[2,[15,500],[2,1000],[1,500]],[3,[3,1000],[9,500],[2,1000],[1,500]]),stackTotals:true},
 {...timedRack('premium-for-being-covered',[.22,.16,-.8],[0,[3,1000],[9,500],[2,1000],[1,500]],[2,[3,1000],[9,500]],[3,[9,500],[2,1000],[1,500]]),stackTotals:true},
 {...timedRack('medium-and-short-pressure',[-.26,.16,.83],[0,[9,500],[3,1000],[1,500]],[2,[9,500],[3,1000],[2,1000],[1,500]],[3,[1,500]],[5,[1,500],[3,1000]]),stackTotals:true},
 seats('scan-for-the-shortest',[.24,.15,-.85],(i,p)=>i<2?[0,1,2,3,4,5]:i===2?[2,5]:[Math.floor(p*6)%6]),
 {...timedRack('quiz-one-blind-left',[-.23,.18,.78],[0,[10,5],[15,1],[8,1],[1,1]],[1,[10,5],[15,1],[8,1],[1,1]]),stackTotals:true},
 seats('quiz-six-for-five',[.22,.17,-.8],i=>[0,1,2,3,4,5])
].map(shot=>({...shot,optics:true}));

function shrinkingTable(name,lens,setup){
  return {name,lens,place:()=>null,table:(i,p)=>{
    const [size,lit,turn=0]=setup(i,Math.min(.9999,p));
    const labels=size===2?heads.labels:[...nine.slice(0,3),...nine.slice(12-size)];
    return {labels,lit,turn};
  }};
}
const finalTableFilm=[
 shrinkingTable('nine-hands-to-four',[.22,.17,-.85],(i,p)=>i<5?[9,[2],Math.floor(p*9)]:[4,[2],Math.floor(p*4)]),
 shrinkingTable('one-place-higher',[-.24,.16,.8],i=>i<2?[4,[0,1,2,3]]:i<3?[3,[0,1,2]]:[2,[0,1]]),
 {...timedRack('leader-and-middle',[.22,.17,-.83],[0,[10,5],[4,5],[3,5],[1,5]],[2,[10,5],[4,5],[3,5]]),stackTotals:true},
 {...timedRack('recount-after-knockout',[-.24,.14,.8],[0,[9,5],[4,5],[3,5],[1,5]],[3,[10,5],[4,5],[3,5]]),stackTotals:true},
 shrinkingTable('heads-up-equity',[.26,.15,-.84],i=>[2,[0,1],i<2?0:1]),
 shrinkingTable('four-first-is-cutoff',[-.23,.17,.81],i=>i<2?[9,[8]]:i<5?[4,[3]]:[4,[(i-5+3)%4]]),
 shrinkingTable('hijack-to-cutoff',[.23,.14,-.82],(i,p)=>i<4?[5,[i===3?(3+Math.floor(5*p))%5:3]]:[4,[i===5?(3+Math.floor(4*p))%4:3]]),
 shrinkingTable('button-becomes-small-blind',[-.26,.16,.82],(i,p)=>i<3?[3,[i===2?Math.floor(p*3):0]]:[2,[i===4&&p>.34&&p<.6?1:0]]),
 shrinkingTable('compare-blind-rotation',[.24,.15,-.79],(i,p)=>i===1&&p>.49?[9,[1,2]]:[4,[1,2]]),
 shrinkingTable('quiz-three-handed-orbit',[-.22,.16,.81],i=>[3,[2],i%3]),
 shrinkingTable('quiz-four-handed-orbit',[.24,.16,-.84],i=>[4,[2],i%4])
].map(shot=>({...shot,optics:true}));

const budgetFilm=[
 {...timedRack('reserve-forty',[.22,.17,-.81],[0,[8,5]],[3,[4,5],[4,5]],[4,[4,5]],[5,[0,5]]),stackTotals:true},
 seats('check-before-sitting',[-.24,.15,.86],i=>i<2?[0,1,2,3,4,5]:[]),
 {...timedRack('separate-play-credits',[.21,.17,-.8],[0,[8,10],[4,5]],[2,[8,10],[4,5]],[3,[4,5]]),stackTotals:true},
 {...timedRack('model-twenty-versus-thirty',[-.23,.16,.82],[0,[1,100]],[1,[10,100],[10,100]],[2,[10,100]],[4,[1,100]],[5,[10,100],[10,100]],[6,[10,100],[10,100],[10,100]]),stackTotals:true},
 {...timedRack('two-hundred-times-twenty',[.24,.14,-.81],[0,[1,1],[2,1]],[1,[2,100]],[2,[4,1000]],[3,[4,1000],[6,1000]]),stackTotals:true},
 {...timedRack('fifty-or-hundred-entries',[-.24,.17,.84],[0,[1,10]],[1,[5,100]],[2,[5,100],[10,100]]),stackTotals:true},
 {...timedRack('down-or-stop',[.22,.16,-.8],[0,[8,5]],[1,[4,5]],[2,[4,1]],[3,[0,1]]),stackTotals:true},
 {...timedRack('fixed-stakes-sample',[-.23,.15,.83],[0,[10,100],[10,100]],[1,[10,100],[7,100]],[2,[8,100]],[3,[0,100]]),stackTotals:true},
 seats('leave-when-uncomfortable',[.23,.17,-.82],i=>i<3?[0]:[]),
 {...timedRack('separate-session-stack',[-.25,.17,.84],[0,[10,5]],[1,[5,5],[5,5]],[2,[5,5]]),stackTotals:true},
 {...timedRack('quiz-forty-limit',[.24,.14,-.83],[0,[8,5]],[1,[0,5]]),stackTotals:true},
 seats('quiz-session-limit',[-.21,.17,.86],i=>i===0?[0]:[])
].map(shot=>({...shot,optics:true}));

const swingFilm=[
 montage('eight-of-spades-upset',[.23,.15,-.82],[0,'AsAc8d8h'],[1,'8sQc5d/AsAc8d8h'],[2,'8sQc5d3c2s/AsAc8d8h'],[3,'AsAc'],[5,'8sQc5d3c2s/AsAc'],[7,'8sQc5d3c2s/AsAc8d8h','8s8d8h']),
 {...timedRack('ten-trials',[-.23,.17,.84],[0,[10,1]],[1,[5,1],[5,1]],[2,[4,1],[6,1]],[3,[3,1],[7,1]]),stackTotals:true},
 montage('kings-and-nine-outs',[.25,.15,-.82],[0,'AsAhKcKd'],[2,'Kh8c2s/AsAhKcKd'],[3,'Qs8s4c/AsJs'],[4,'Qs8s4c7d3s/AsJs','AsJsQs8s3s']),
 montage('same-pairs-different-rivers',[-.24,.16,.83],[0,'Kc8h3s6c/AsAh9h9d'],[1,'Kc8h3s6c9s/AsAh9h9d'],[1.51,'Kc8h3s6c2s/AsAh9h9d']),
 {...timedRack('blocks-of-one-hundred',[.25,.16,-.81],[0,[6,100]],[1,[6,5]],[2,[1,5]],[4,[8,10]],[6,[10,1000]]),stackTotals:true},
 {...timedRack('sample-mean-five-hundred',[-.23,.15,.82],[0,[10,1000]],[2,[5,100]],[3,[1,500]],[4,[10,1000]]),stackTotals:true},
 exhibit('beginner-river-reversal',[.23,.15,-.84],[0,'AdAs4c4s'],[1,'Kc8h3d/AdAs4c4s'],[2,'Kc8h3d9c4d/AdAs4c4s','4d4c4s'],[3,'Kc8h3d9c/AdAs4c4s']),
 exhibit('rewind-to-the-choice',[-.24,.17,.8],[0,'Kh8d2c6s8h/AcAd8s7s'],[1,'Kh8d2c6s/AcAd8s7s'],[2,'Kh8d2c/AcAd']),
 montage('nine-on-the-river',[.25,.16,-.79],[0,'AdAc9s9h'],[1,'2c7dKs/AdAc9s9h'],[1.5,'2c7dKs4h/AdAc9s9h'],[2,'2c7dKs4h9d/AdAc9s9h','9d9s9h']),
 exhibit('quiz-queens-and-sevens',[-.21,.18,.84],[0,'QdQh7s7c'],[1,'Ac8d4s2h/QdQh7s7c']),
 exhibit('quiz-aces-versus-fives',[.23,.17,-.79],[0,'AhAd5h5s'],[1,'Kc6h8s2c5d/AhAd5h5s'])
].map(shot=>({...shot,optics:true}));

const verdictFilm=[
 montage('hide-the-six',[.23,.15,-.8],[0,'Ks8s3d4h/AsJs'],[4,'Ks8s3d4h6c/AsJs'],[5,'Ks8s3d4h/AsJs']),
 montage('separate-outcome',[-.24,.17,.8],[0,'QhQs9d9c'],[1,'QhQs9d9c'],[1.35,'Ks3d7c5h9s/QhQs9d9c'],[1.65,'QhQs9d9c']),
 montage('alternate-king-river',[.25,.14,-.81],[0,'AsAdKcKh'],[1,'3d8cJs2h7c/AsAdKcKh','AsAd'],[2,'3d8cJs2h/AsAdKcKh'],[2.48,'3d8cJs2hKd/AsAdKcKh','KcKhKd']),
 {...timedRack('ten-percent-vs-a-third',[-.23,.15,.84],[0,[10,1]],[1,[10,1],[10,1]],[1.4,[10,1],[10,1],[10,1]],[1.78,[1,10],[1,10],[1,10]]),stackTotals:true},
 montage('one-of-four-sevens',[.24,.15,-.82],[0,'9d6s2hKc/8h5c'],[1.38,'9d6s2hKc7h/8h5c','9d8h7h6s5c'],[1.77,'9d6s2hKc/8h5c']),
 exhibit('grade-before-showdown',[-.22,.16,.8],[0,'Js8h2d6s5c/AsQs'],[1,'Js8h2d6s/AsQs'],[2,'AsQs'],[3,'Js8h2d6s/AsQs']),
 {...timedRack('compare-two-prices',[.24,.16,-.82],[0,[8,5]],[1,[8,5],[2,5]],[2,[8,5],[6,5]]),stackTotals:true},
 montage('rewind-a-missed-flush',[-.24,.16,.83],[0,'Ac7c5d9s/KcQc'],[1.28,'Ac7c5d9s3h/KcQc'],[1.53,'Ac7c5d9s/KcQc','Ac7cKcQc']),
 {...timedRack('quiz-twenty-into-thirty',[.23,.14,-.8],[0,[2,5],[4,5]],[1,[2,5],[4,5],[4,5]]),stackTotals:true},
 exhibit('quiz-missed-open-ender',[-.23,.15,.83],[0,'Qh9s4c3d/JhTh'],[1,'Qh9s4c3d2c/JhTh'])
].map(shot=>({...shot,optics:true}));

const pauseFilm=[
 seats('leave-the-button',[.21,.15,-.84],i=>i<4?[0]:[],(i,p)=>i<4?0:i===4?ease(p):1),
 montage('angry-after-river',[-.23,.16,.8],[0,'KdKsJsJd'],[1,'7h2c4d9s/KdKsJsJd'],[2,'7h2c4d9sJc/KdKsJsJd','JcJsJd']),
 montage('replaying-a-loose-call',[.22,.16,-.84],[0,'7h3s'],[1,'Kc8h2s/7h3s'],[1.7,'7h3s'],[2,'Kc8h2s9d4c/7h3sAhQs']),
 {...timedRack('winnings-have-value',[-.25,.17,.81],[0,[6,25]],[1,[6,25],[4,25]],[1.7,[10,25]]),stackTotals:true},
 {...timedRack('stop-at-two-buy-ins',[.23,.16,-.8],[0,[2,100]],[1,[1,100],[1,100]],[2,[1,100],[1,100]]),stackTotals:true},
 seats('step-away-reset',[-.22,.14,.8],(i,p)=>i+p<1.33?[4]:[],(i,p)=>ease((i+p-1.33)*1.6)),
 montage('unplanned-call-warning',[.25,.15,-.8],[0,'Qs2c'],[1,'8c3d'],[1.6,'7d2h']),
 {...timedRack('limit-before-the-session',[-.22,.16,.82],[0,[8,1]],[1,[5,1],[3,1]],[1.55,[3,1]]),stackTotals:true},
 {name:'us-helpline-dial',lens:[.17,.12,-.54],place:()=>null,inscription:['1-800-MY-RESET','1-800-697-3738']},
 seats('request-exclusion',[-.21,.15,.85],i=>i<2?[2]:[],(i,p)=>i<2?0:ease(p)),
 seats('an-empty-rail',[.23,.14,-.84],()=>[],(i,p)=>ease((i+p)*.44)),
 seats('sit-out-before-raising',[-.24,.16,.83],(i,p)=>i+p<1.48?[5]:[],(i,p)=>ease((i+p-1.48)*2)),
 exhibit('quiz-after-loss',[.22,.15,-.82],[0,'QhQs8s8d'],[1,'3h5cKd9s8h/QhQs8s8d']),
 seats('quiz-next-action',[-.21,.16,.81],()=>[3])
].map(shot=>({...shot,optics:true}));

const prepFilm=[
 montage('one-hand-to-repeat',[.21,.14,-.8],[0,'AhJh'],[2,'AhJh'],[4,'Kh9h2s6d/AhJh'],[5,'Kh9h2s/AhJh']),
 {name:'five-minute-check',lens:[-.17,.14,.54],place:()=>null,inscription:['05:00','→ 00:00']},
 {...timedRack('warm-up-counting-pot',[.24,.15,-.81],[0,[4,5]],[1,[4,5],[2,5]],[2,[4,5],[2,5],[2,5]]),stackTotals:true},
 {...timedRack('record-the-stop-loss',[-.24,.17,.84],[0,[5,10]],[1,[2,25]]),stackTotals:true},
 {name:'session-review-times',lens:[.17,.14,-.6],place:()=>null,inscription:['30 min','→ 10 min']},
 montage('save-two-decisions',[-.22,.15,.81],[0,'KcQc'],[1,'JcTd3h/KcQc'],[1.46,'Ad7c2d/KdQd'],[2,'KdQd'],[3,'KcQcKdQd']),
 {...timedRack('practice-call-size',[.23,.14,-.79],[0,[4,10]],[1,[4,10],[1,10]],[1.72,[4,10],[1,10],[1,10]]),stackTotals:true},
 exhibit('quiz-record-eight-outs',[-.21,.18,.84],[0,'9s8d2c3h/JhTc'],[1,'JhTc']),
 exhibit('quiz-note-the-action',[.22,.17,-.79],[0,'9c4c2s/AcJc'],[1,'9c4c2sKh/AcJc'])
].map(shot=>({...shot,optics:true}));

const checkFilm=[
 exhibit('repeat-on-the-two',[.23,.17,-.81],[0,'Qh8h5h/AcQs'],[3,'Qh8h5h/AcQs','QhQs'],[5,'Qh8h5h2c/AcQs']),
 matrix('start-with-selection',[-.23,.15,.84],[0,['AA','AKs','AKo','KK'],'AsKh'],[2,['AA','KK','QQ','JJ'],'JdJc']),
 seats('action-before-the-cutoff',[.23,.14,-.79],i=>i<3?[3]:i===3?[5,0]:[3,4,5]),
 exhibit('offsuit-king-eight',[-.22,.16,.81],[0,'Kc8d'],[3,'Kc8dKsQh'],[4,'Kc8d']),
 montage('monotone-queen-high',[.24,.17,-.81],[0,'AcQs'],[1,'Qh8h5h/AcQs'],[2,'Qh8h5h2c/AcQs'],[3,'Qh8h5h2c/AcQs','Qh8h5h']),
 {...timedRack('call-against-six',[-.21,.15,.83],[0,[6,1]],[2,[6,1],[2,1],[2,1]],[3,[6,1],[3,1],[3,1]],[3.4,[6,1],[4,1],[4,1]],[3.75,[6,1],[6,1],[6,1]]),stackTotals:true},
 montage('river-value-target',[.22,.16,-.8],[0,'Ks9d6c4h2c/KhQd'],[2,'Ks9d6c4h2c/KhQdKcJs'],[2.54,'Ks9d6c4h2c/8d7dAsJh']),
 montage('select-then-value',[-.21,.16,.83],[0,'AhKs'],[2,'AhKs'],[3,'Ad7c3h/AhKs'],[4,'Ad7c3h6s2c/AhKsAcTs']),
 exhibit('jacks-face-raise',[.25,.14,-.81],[0,'AsJs'],[1,'Jd7c4h/AsJs'],[2,'Jd7c4h9s/AsJs']),
 exhibit('private-flop-review',[-.22,.16,.79],[0,'Kh8c2d/QhJh'],[2,'Kh8c2dTh/QhJh']),
 exhibit('quiz-paired-eight',[.24,.16,-.84],[0,'Qc8s5c'],[1,'Qc8s5c8d']),
 exhibit('quiz-completing-draw',[-.24,.16,.83],[0,'JsTs2d'],[1,'JsTs2d9s'])
].map(shot=>({...shot,optics:true}));

const recordFilm=[
 seats('button-opens-blind-calls',[.24,.15,-.82],i=>i<3?[0,2]:i===3?[0]:i===4?[2]:[0,2]),
 exhibit('note-ace-kicker',[-.24,.16,.81],[0,'AhQd'],[3,'AhQd'],[5,'Qs9s4d/AhQd','QsQdAh']),
 {...timedRack('note-cutoff-twelve',[.22,.15,-.8],[0,[1,1],[3,1]],[2,[3,100],[3,100]],[3,[6,2],[1,1],[3,1]],[5,[6,2],[1,1],[6,2]]),stackTotals:true},
 {...timedRack('note-flop-sixty-one',[-.24,.14,.82],[0,[1,25]],[4,[1,25],[9,2]],[4.6,[1,25],[9,2],[9,2]]),stackTotals:true},
 montage('note-deuce-of-clubs',[.21,.17,-.84],[0,'Qs9s4d/AhQd'],[1,'Qs9s4d2c/AhQd','2c'],[2,'Qs9s4d2c/AhQd']),
 {...timedRack('note-raise-to-one-thirty-five',[-.22,.15,.83],[0,[9,5]],[1,[9,5],[9,10]],[2,[9,5],[9,10],[9,5]]),stackTotals:true},
 montage('note-before-result',[.23,.17,-.8],[0,'AhQd'],[1,'Qs9s4d/AhQd'],[1.52,'Qs9s4d2c/AhQd']),
 {...timedRack('note-each-six',[-.21,.15,.8],[0,[6,1]],[1.47,[6,1],[6,1]]),stackTotals:true},
 exhibit('quiz-river-kq',[.22,.16,-.8],[0,'KdQs'],[1,'Kc9h6d3c2s/KdQs']),
 seats('quiz-remember-stacks',[-.21,.16,.83],i=>i<3?[]:[0,2])
].map(shot=>({...shot,optics:true}));

const fiveFilm=[
 exhibit('five-decision-opener',[.24,.16,-.82],[0,'Ah5h'],[3,'Kh9d4h2c/Ah5h'],[5,'Kh9d4h2c/Ah5h','AhKh9d5h4h']),
 montage('ace-five-turn-price',[-.23,.16,.81],[0,'Ah5h'],[2,'Kh9d4h2c/Ah5h'],[5,'Ah5h'],[7,'Kh9d4h2c/Ah5h']),
 montage('three-of-hearts-once',[.24,.16,-.82],[0,'Kh9d4h2c/Ah5h'],[2,'2h3h6h7h8h/9hThJhQh'],[3,'3c3s3d'],[5,'Kh9d4h2c3h/Ah5h','Ah5hKh4h3h'],[7,'Kh9d4h2c3c/Ah5h','Ah2c3c4h5h'],[9,'Kh9d4h2c/Ah5h']),
 exhibit('rainbow-king-high',[-.24,.17,.83],[0,'AsJd'],[4,'Kd7c2s/AsJd'],[6,'AsJd'],[8,'Kd7c2s/AsJd']),
 montage('ace-high-showdown-option',[.23,.15,-.81],[0,'Kd7c2s/AsJd'],[2,'Kd7c2s/AsJdQsTh'],[3,'Kd7c2s/AsJd'],[4,'Kd7c2s8h4c/AsJdQsTh','AsKdJd8h7c']),
 exhibit('button-flops-bottom-set',[-.24,.16,.82],[0,'8h8c'],[3,'Js9s8d/8h8c'],[5,'8h8c'],[7,'Js9s8d/8h8c']),
 montage('jacks-draws-straights',[.23,.16,-.8],[0,'Js9s8d/8h8c'],[2,'Js9s8d/8h8cJdTh'],[3,'Js9s8d/8h8cAsKs'],[4,'Js9s8d/8h8cQcTd'],[4.49,'Js9s8d/8h8cTs7d'],[5,'Js9s8d/8h8cJdJh']),
 exhibit('queen-ten-checkback',[-.23,.14,.83],[0,'QsTs'],[4,'Qd8c3s/QsTs'],[6,'Qd8c3s4h/QsTs'],[8,'QsTs'],[10,'Qd8c3s4h/QsTs']),
 montage('deuce-opens-wheel',[.24,.16,-.8],[0,'Qd8c3s4h/QsTs'],[3,'Qd8c3s4h2d/QsTs'],[4,'Qd8c3s4h2d/QsTsAh5s'],[4.48,'Qd8c3s4h2d/QsTs6h5h'],[5,'Qd8c3s4h2d/QsTsQc9h'],[6,'Qd8c3s4h2d/QsTs']),
 exhibit('name-the-best-five',[-.21,.16,.82],[0,'Js9s8d/8h8c'],[1,'Js9s8d/8h8c','8h8c8dJs9s']),
 exhibit('quiz-set-of-fours',[.24,.15,-.79],[0,'Th9h4c/4h4s']),
 exhibit('quiz-under-jack-nine',[-.22,.16,.82],[0,'8h8c'],[1,'Js9s8d/8h8c'])
].map(shot=>({...shot,optics:true}));

const situationsFilm=[
 seats('compare-two-opponents',[.21,.16,-.8],i=>i<3?[2,5]:i<5?[2]:[5]),
 exhibit('ace-king-no-pair',[-.23,.16,.83],[0,'AcKs'],[5,'Td8h6d/AcKs']),
 montage('ace-king-four-way',[.25,.14,-.81],[0,'AcKs'],[5,'Td8h6d/AcKs'],[7,'Td8h6d/AcKs','AcKs']),
 montage('river-calls-with-one-pair',[-.23,.14,.81],[0,'AdJc'],[3,'As9c4d/AdJc'],[3.56,'As9c4d6h/AdJc'],[4,'As9c4d6h2s/AdJc'],[6,'As9c4d6h2s/AdJcAhTd']),
 montage('kings-against-a-set',[.23,.16,-.8],[0,'KsKh'],[3,'Qd8c5s3h/KsKh'],[4,'Qd8c5s3h/KsKh8d8s'],[7,'KcKd']),
 matrix('ten-blind-suited-king',[-.22,.16,.83],[0,['K8s'],'Kh8h']),
 {...timedRack('bubble-ace-jack',[.23,.15,-.81],[0,[9,500],[6,500],[4,500],[1,500]],[7,[3,500],[12,500],[4,500],[1,500]],[8,[9,500],[6,500],[4,500],[1,500]]),stackTotals:true},
 seats('a-call-and-a-raise',[-.23,.16,.82],i=>i<2?[2]:[5]),
 seats('quiz-three-fold-one-left',[.25,.14,-.8],i=>i<1?[0,1,2,4,5]:[0,2]),
 exhibit('quiz-four-way-overcards',[-.22,.15,.82],[0,'AcKs'],[1,'Td8h6d/AcKs'])
].map(shot=>({...shot,optics:true}));

const capFilm=[
 seats('session-map',[.21,.16,-.81],i=>i<4?[]:[3],(i,p)=>i===5?ease(p):i>5?1:0),
 montage('return-to-the-first-card',[-.22,.16,.82],[0,'Qh'],[1,'Qh'],[2,'QhJd'],[3,'Qs8s4d/QhJd']),
 seats('speak-in-turn',[.23,.17,-.8],i=>i<2?[1,2]:[3],(i,p)=>i===4?ease(p):0),
 montage('preflop-to-river',[-.23,.14,.82],[0,'JdJs'],[3,'Qd8c2s/JdJs'],[4,'Qd8c2sJc/JdJs'],[4.58,'Qd8c2sJc7d/JdJs']),
 {...timedRack('review-tournament-depth',[.21,.16,-.8],[0,[5,100],[8,100],[2,100]],[2,[5,100],[8,100],[2,100],[9,100]]),stackTotals:true},
 {...timedRack('one-budget-envelope',[-.24,.16,.83],[0,[10,1]],[2,[8,1],[2,1]],[3,[2,1]]),stackTotals:true},
 {name:'time-before-stakes',lens:[.17,.12,-.55],place:()=>null,inscription:['90 min','4 h = 240 min']},
 matrix('one-early-focus',[-.24,.14,.8],[0,['AKo','AQo','AA','KK'],'AsKd']),
 seats('readiness-at-the-door',[.22,.14,-.84],i=>i<4?[]:[0],(i,p)=>ease((i+p)*.18)),
 seats('watch-one-orbit',[-.23,.16,.82],(i,p)=>[Math.floor(i+p+3)%6]),
 montage('button-king-ten',[.24,.15,-.81],[0,'KdTd'],[1,'KdTd'],[2,'Kh8c3d/KdTdKs9d']),
 {...timedRack('reprice-facing-raise',[-.23,.15,.81],[0,[4,5]],[1,[4,5],[2,5]],[2,[4,5],[2,5],[8,5]]),stackTotals:true},
 {...timedRack('clean-single-stack',[.23,.16,-.82],[0,[4,5]],[1,[4,5],[3,5]]),stackTotals:true},
 seats('stop-before-tilt',[-.22,.14,.83],(i,p)=>i+p<1.7?[1]:[],(i,p)=>ease((i+p-1.7)*1.6)),
 montage('session-variance-return',[.24,.17,-.8],[0,'AcAs7d7h'],[1,'Tc8s2c5h7s/AcAs7d7h'],[2,'AcAs7d7h'],[3,'AcAs']),
 montage('two-hands-in-the-log',[-.24,.15,.82],[0,'QcJc'],[2,'Th9d2s/QcJc'],[2.5,'Ac7h4s/AsKh'],[3,'AsKh']),
 exhibit('next-session-focus',[.23,.16,-.81],[0,'Ts9s'],[1,'8h7c3s/Ts9s']),
 seats('practice-with-credits',[-.22,.16,.82],i=>[i%6],(i,p)=>ease((i+p)/4)),
 {...timedRack('stakes-step-down',[.21,.16,-.8],[0,[6,10]],[2,[6,5]],[3,[6,1]]),stackTotals:true},
 montage('two-hands-at-the-bell',[-.24,.16,.81],[0,'7c2s'],[2,'Kh8d'],[3,'AcQs'],[3.58,'Qh9d4h/AcQs']),
 {name:'quiz-two-hour-plan',lens:[.16,.13,-.55],place:()=>null,inscription:['02:00','120 min']},
 seats('quiz-last-orbit',[-.22,.16,.8],i=>[i%6])
].map(shot=>({...shot,optics:true}));

function plot(name,lens,...rows){return {name,lens,place:()=>null,plot:rows}}
const bankFilm=[
 {...timedRack('separate-funds',[.23,.16,-.81],[0,[10,100]],[2,[8,100],[2,100]]),stackTotals:true},
 {...timedRack('session-and-reserve',[-.22,.15,.82],[0,[8,500]],[2,[7,500],[5,100]]),stackTotals:true},
 {...timedRack('twenty-hundred-blind-entries',[.23,.15,-.81],[0,[2,100]],[2,[2,100],[2,100]],[4,[8,500]]),stackTotals:true},
 plot('mean-and-standard-deviation',[-.21,.15,.81],['Mean',5,' BB'],['Std. dev.',80,' BB']),
 plot('expected-over-blocks',[.23,.15,-.84],['100 hands',5,' BB'],['500 hands',25,' BB'],['1,000 hands',50,' BB']),
 plot('ruin-versus-reserves',[-.24,.14,.8],['1,917 BB',5,'%'],['2,947 BB',1,'%']),
 plot('one-percent-equal-risk',[.21,.17,-.82],['5 BB/100',29.5,' buy-ins'],['2 BB/100',73.7,' buy-ins']),
 {...timedRack('cash-buffer',[-.22,.16,.83],[0,[10,100],[10,100]],[2,[10,100],[10,100],[10,100]]),stackTotals:true},
 {...timedRack('negative-drift',[.23,.14,-.81],[0,[10,100]],[1,[8,100]],[1.33,[6,100]],[1.66,[3,100]],[2,[1,100]]),stackTotals:true},
 plot('missed-cashes',[-.23,.16,.82],['10 entries',19.7,'%'],['20 entries',3.9,'%']),
 {...timedRack('one-hundred-entries',[.21,.16,-.81],[0,[10,10]],[1,[5,10],[5,10]]),stackTotals:true},
 plot('compare-ruin-thresholds',[-.22,.16,.83],['5% risk',19.2,' buy-ins'],['1% risk',29.5,' buy-ins']),
 {...timedRack('quiz-equal-stakes',[.23,.16,-.82],[0,[1,1],[1,2]],[1,[5,1],[2,1]]),stackTotals:true},
 {...timedRack('quiz-three-thousand',[-.21,.16,.83],[0,[6,500]],[1,[6,500],[2,100]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const lesson70=[
{...timedRack('risk-ceiling',[.23,.16,-.82],[0,[12,500]],[1,[9,500],[3,500]]),stackTotals:true},
 plot('two-written-limits',[-.21,.17,.81],['Trial budget',3,' buy-ins'],['Regular play',25,' buy-ins']),
 {...timedRack('set-aside-three',[.21,.16,-.82],[0,[9,500],[3,500]],[1,[9,500]]),stackTotals:true},
 plot('six-thousand-two-games',[-.23,.14,.84],['1 / 2',30,' buy-ins'],['2 / 5',12,' buy-ins']),
 {...timedRack('return-with-4500',[.23,.16,-.81],[0,[12,500]],[1,[3,500],[9,500]],[2,[9,500]]),stackTotals:true},
 plot('written-downshift',[-.24,.14,.81],['Start',25,' BI'],['Floor',20,' BI'],['Now',18,' BI']),
 seats('stop-the-trial',[.22,.15,-.84],i=>i<2?[5]:[]),
 {...timedRack('four-up-this-week',[-.24,.16,.82],[0,[4,100]],[1,[8,100]]),stackTotals:true},
 plot('shot-capital',[.23,.16,-.81],['Start',6000,''],['At risk',1500,''],['Left',4500,'']),
 {...timedRack('quiz-next-level',[-.22,.14,.83],[0,[8,500]],[1,[1,100],[3,100]]),stackTotals:true},
 {...timedRack('quiz-trial-loss',[.21,.17,-.8],[0,[3,500]],[1,[1,500],[1,500],[1,500]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const lesson71=[
plot('complete-results',[.23,.15,-.83],['Logged',8,' wins'],['Logged',6,' losses']),
 {name:'entry-and-exit',lens:[-.17,.12,.6],place:()=>null,inscription:['14:00 → 18:00','4 h']},
 plot('cash-out-minus-buy-ins',[.21,.14,-.82],['Buy-ins',400,''],['Cash-out',520,''],['Net',120,'']),
 {name:'rate-by-the-hour',lens:[-.17,.12,.6],place:()=>null,inscription:['1,050 ÷ 70','15 / h']},
 plot('normalize-by-volume',[.23,.14,-.81],['4,000 hands',200,' BB'],['8,000 hands',400,' BB'],['12,000 hands',600,' BB']),
 {name:'sampling-range',lens:[-.15,.12,.6],place:()=>null,inscription:['−10.7 … 20.7','BB / 100']},
 {...timedRack('record-all-four', [.24,.16,-.82],[0,[4,100]],[1,[2,100],[2,100]],[2,[1,100],[1,100],[1,100],[1,100]]),stackTotals:true},
 seats('late-session-attention',[-.21,.16,.82],i=>[i%6],(i,p)=>ease((i+p)/3)),
 {name:'two-sided-interval',lens:[.17,.12,-.6],place:()=>null,inscription:['−9.3 … 19.3','95%  •  BB / 100']},
 {...timedRack('quiz-log-a-loss',[-.24,.14,.83],[0,[4,100]],[1,[2,100],[2,100]]),stackTotals:true},
 {...timedRack('quiz-rate-three-hundred',[.22,.15,-.82],[0,[3,100]],[1,[6,25],[6,25]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const lesson72=[
{...timedRack('house-share',[.21,.14,-.82],[0,[8,5]],[1,[7,5],[1,1],[4,1]]),stackTotals:true},
 seats('uncontested-blind',[-.24,.16,.81],i=>i<2?[0,1,2]:[2]),
 plot('pot-cap-comparison',[.22,.15,-.81],['Pot 40',4,' fee'],['Pot 120',5,' fee']),
 plot('divide-by-nine',[-.23,.16,.83],['Table',150,' BB'],['Seat avg.',16.7,' BB']),
 {...timedRack('tips-count-once',[.22,.15,-.82],[0,[10,1]],[1,[9,1],[1,1]]),stackTotals:true},
 plot('entry-share',[-.21,.16,.82],['100 + 12',10.7,'%'],['200 + 15',7,'%']),
 exhibit('cutoff-jack-four',[.22,.14,-.81],[0,'Jc4d'],[2,'Jc4d','4d']),
 plot('same-pot-two-fees',[-.22,.17,.81],['10% of 40',4,''],['5% of 40',2,'']),
 shrinkingTable('equal-share-example',[.23,.14,-.82],i=>[9,i<2?[0,1,2,3,4,5,6,7,8]:[0],0]),
 {...timedRack('quiz-entry-fees',[-.24,.17,.81],[0,[5,10],[1,10]],[1,[10,10],[1,10]]),stackTotals:true},
 {...timedRack('quiz-thirty-pot',[.23,.15,-.83],[0,[6,5]],[1,[3,10]]),stackTotals:true}
].map(shot=>({...shot,optics:true}));

const lesson73=[
seats('seek-position',[.25,.16,-.83],i=>i<2?[5]:[5,0]),
 montage('different-calling-frequencies',[-.22,.17,.8],[0,'AsKs'],[1,'Ac9h6c3s2c/AsKsAhTd'],[2,'Ac9h6c3s2c/AsKs9d8d']),
 shrinkingTable('five-players-see-the-flop',[.22,.15,-.84],i=>[9,i<2?[0,1,2,3,4,5,6,7,8]:[0,2,4,6,7],0]),
 {...timedRack('capped-by-shorter-stack',[-.24,.16,.84],[0,[6,25],[10,25]],[1,[6,25],[6,25],[4,25]]),stackTotals:true},
 seats('cutoff-before-button',[.21,.16,-.79],(i,p)=>i<2?[5]:i+p<3.5?[0]:[5,0]),
 seats('seat-switch-left',[-.24,.16,.81],(i,p)=>i+p<1.5?[3,4]:[4,5]),
 shrinkingTable('two-seats-open',[.22,.17,-.82],(i,p)=>i+p<1.5?[8,[4,5],0]:[6,[],0]),
 seats('observe-and-leave',[-.21,.15,.8],i=>i<2?[0,3]:[]),
 seats('compare-flop-attendance',[.23,.16,-.81],i=>i<2?[0,1,2,4,5]:i===2?[4]:[0,1,2,4,5]),
 shrinkingTable('quiz-tough-regulars',[-.22,.15,.8],()=>[7,[1,2,3,4,5,6],0]),
 seats('quiz-two-adjacent-seats',[.24,.16,-.83],()=>[2,3,4])
].map(shot=>({...shot,optics:true}));

const lesson74=[
matrix('street-filter',[.24,.16,-.81],[0,['AA','KK','QQ','JJ','TT','99','88','77','AKs','AKo','AQs','AQo','AJs','KQs'],'AsJs'],[2,['AA','KK','88','AKs','AKo','KQs'],'KhQh']),
 matrix('many-hands-not-one',[-.21,.15,.82],[0,'pairs','AdAh'],[1,['AKs','AQs','AJs','ATs'],'AsKs']),
 matrix('early-open-eighty-eight',[.24,.16,-.84],[0,['AA','KK','QQ','JJ','TT','99','88','77'],'AdAc'],[1,['AA','KK','QQ','JJ','TT','99','88','77','AKs','AKo','AQs','AQo','AJs','KQs'],'KsQs']),
 plot('classes-to-combinations',[-.24,.15,.81],['Pair',6,''],['Suited',4,''],['Offsuit',12,'']),
 montage('six-surviving-sets',[.21,.16,-.83],[0,'Ks8h3d'],[2,'Ks8h3d/KcKd'],[2.55,'Ks8h3d/8c8s'],[3,'Ks8h3d/KcKh8c8d']),
 {...timedRack('twenty-to-sixty',[-.22,.17,.8],[0,[4,5]],[1,[4,5],[6,10]]),stackTotals:true},
 montage('ten-fails-flop-filter',[.23,.14,-.81],[0,'Ks8h3d'],[1,'Ks8h3dTc'],[2,'Ks8h3dTc/TsTd'],[2.55,'Ks8h3d/TsTd'],[3,'Ks8h3dTc/KdKh8s8c'],[3.5,'Ks8h3dTc/AsAhKcQc']),
 matrix('leave-room-for-traps',[-.21,.16,.83],[0,['AA','KK','QQ','JJ','TT','99','88'],'JsJd'],[2,['JJ','TT','99','88','AA'],'AcAd']),
 seats('repeated-observations',[.22,.13,-.8],()=>[4],(i,p)=>ease((i+p)/3)),
 matrix('uncertain-read',[-.24,.16,.8],[0,['AKo','AKs'],'AcKd'],[1,['AKo','AKs','AQo','AQs','KQs'],'AhQh'],[2,['AKo','AKs','AQo','AQs','KQs','KJs','AJs','ATs','QQ','JJ','TT'],'QdQc']),
 exhibit('count-after-blockers',[.23,.17,-.8],[0,'Ks8h3d'],[2,'Ks8h3dTc']),
 exhibit('quiz-check-call',[-.24,.16,.83],[0,'9s6d2c']),
 exhibit('quiz-one-visible-king',[.22,.16,-.82],[0,'Ks8h3d'])
].map(shot=>({...shot,optics:true}));

const lesson75=[
exhibit('one-ace-visible',[.22,.14,-.81],[0,'AsQd'],[1,'7h4c2s/AsQd'],[2,'7h4c2s/AsQd','As']),
 montage('six-pairs-of-jacks',[-.24,.16,.82],[0,'JcJdJhJs'],[2,'JcJd'],[2.16,'JcJh'],[2.33,'JcJs'],[2.5,'JdJh'],[2.66,'JdJs'],[2.83,'JhJs'],[3,'AcKcAdKd'],[3.5,'AhKhAsKs']),
 matrix('ace-king-sixteen',[.22,.14,-.83],[0,['AKo'],'AsKd'],[2,['AKo','AKs'],'AsKdAhKh']),
 montage('remove-ace-then-king',[-.23,.16,.82],[0,'Ah'],[1,'AsAcAd/Ah'],[2,'AhKd'],[3,'AsAcAd/KcKhKs'],[5,'AhKd']),
 plot('range-reweight',[.24,.15,-.82],['Full',34,''],['A♥ K♦ held',21,''],['QQ left',6,'']),
 exhibit('remove-value-not-bluffs',[-.23,.16,.8],[0,'As9d'],[2,'Ac8d6s3h2d/As9d'],[3,'Ac8d6s3h2d/As9d','AsAc']),
 montage('hearts-were-on-the-flop',[.21,.14,-.83],[0,'9h6h2h'],[1,'9h6h2hKc'],[1.42,'9h6h2hKc4s'],[1.77,'9h6h2hKc4s/AhQs']),
 exhibit('third-visible-king',[-.21,.16,.81],[0,'KdKc7h5s2d'],[1,'KdKc7h5s2d/Kh8c','KdKcKh']),
 matrix('hold-ace-king-against-four-classes',[.21,.17,-.81],[0,['AA','KK','QQ','AKs','AKo'],'AhKd'],[2,['AA','KK','AKs','AKo'],'AhKd']),
 matrix('quiz-king-removal',[-.21,.14,.8],[0,['QQ','AKs','AKo'],'Ks2c']),
 exhibit('quiz-one-club-ace',[.23,.14,-.82],[0,'Ac'])
].map(shot=>({...shot,optics:true}));

const lesson76=[
seats('observe-from-the-rail',[.32,.1,-.73],i=>i===2?[4]:[0,4],i=>i),
exhibit('showdown-size-ledger',[-.26,.12,-.68],[0,'Qc8s3d6dJh'],[2,'Qc8s3d6dJh/QhJs','QhJs'],[4,'Ks6c3s2d8c/KdKh','KsKdKh']),
exhibit('trace-a-draw',[.21,.18,-.72],[0,'7d8dKh/Ad3d','7d8dAd3d'],[2,'7d8dKh2c/Ad3d'],[3,'7d8dKh2c4d/Ad3d','7d8d4dAd3d']),
shrinkingTable('baseline-behaviour',[-.3,.07,-.71],i=>[8,i<3?[1,2,3,4,5,6,7,0]:[3],i<4?1:2]),
timedRack('routine-chip-handling',[.36,.15,-.8],[0,[7,1],[7,5]],[2,[6,1],[1,1],[7,5]],[4,[7,1],[7,5]],[6,[6,1],[1,1],[7,5]]),
seats('preselected-response',[-.18,.22,-.63],i=>i<3?[5]:[0],i=>i>3?1:0),
shrinkingTable('attention-elsewhere',[.22,.08,-.7],i=>i<4?[6,[1],2]:[9,[6],1]),
exhibit('connected-board-size-up',[.26,.19,-.82],[0,'Qs9s5d/As2s','As2s'],[1,'Ks7h5d/7c7s','7h7c7s'],[2,'JhTh8c','JhTh8c']),
seats('sudden-silence',[-.29,.09,-.9],i=>[2,5],i=>i>2?2:1),
timedRack('compare-tells',[.33,.07,-.61],[0,[2,5],[4,5]],[2,[4,5],[2,5]],[4,[3,5],[3,5]]),
].map(shot=>({...shot,optics:true}));

const lesson77=[
plot('first-player-profile',[.18,.12,-.62],['VPIP',30,'%'],['PFR',18,'%'],['3B',8,'%']),
plot('passive-gap',[.28,.08,-.71],['VPIP',45,'%'],['PFR',5,'%'],['VPIP',22,'%'],['PFR',18,'%']),
seats('exclude-forced-blinds',[-.24,.13,-.8],i=>i===3?[1,2]:i>=5?[3]:[3,5,0],i=>i>=5?2:1),
timedRack('first-reraise-opportunity',[.27,.08,-.79],[0,[1,1]],[1,[1,1],[3,1]],[2,[1,1],[3,1],[9,1]]),
plot('precision-from-more-hands',[-.23,.22,-.7],['50',13,' pp'],['500',4,' pp']),
exhibit('record-specific-action',[.31,.09,-.68],[0,'AcJd7s3c6h/JhQh','JdJh'],[4,'Kc4d7dTh/Ad5d','4d7dAd5d'],[5,'Kc4d7dTh2s/Ad5d']),
seats('keep-notes-neutral',[-.19,.11,-.91],i=>i<3?[1]:[0,1,2,3,4,5],i=>i>3?3:2),
plot('fifteen-entries-in-fifty',[.34,.16,-.73],['VPIP',15,''],['HANDS',50,'']),
timedRack('short-sample',[-.22,.09,-.75],[0,[10,1],[10,1]],[2,[5,1],[5,1],[5,1],[5,1]]),
plot('identify-forty-two',[.24,.23,-.66],['VPIP',42,'%'],['PFR',6,'%']),
].map(shot=>({...shot,optics:true}));

const lesson78=[
seats('read-the-action-first',[.29,.08,-.65],i=>i<2?[0,2,3,5]:[5],i=>1),
plot('wide-entry-gap',[-.25,.16,-.67],['VPIP',48,'%'],['PFR',7,'%']),
plot('narrow-entry-gap',[.25,.13,-.68],['VPIP',21,'%'],['PFR',18,'%']),
exhibit('weaker-kings-call',[.29,.14,-.76],[0,'Ks9c5h3d2s'],[1,'Ks9c5h3d2s/AhKd','KsKdAh'],[3,'Ks9c5h3d2s/KcQd','KsKc']),
seats('button-over-limp',[-.3,.08,-.64],i=>i===0?[4]:i===1?[4,0]:[0,1,2,3,4,5],i=>i>0?1:0),
shrinkingTable('blind-defence-watch',[.21,.12,-.78],i=>[6,i<3?[0]:[1,2],i]),
exhibit('turn-combo-draw',[-.24,.21,-.73],[0,'Kh6s2c/8s7s'],[1,'Kh6s2c9s/8s7s','6s9s8s7s']),
seats('frequent-limper-isolation',[.28,.12,-.9],i=>i===0?[3]:i===1?[3,0]:[4,0],i=>1),
timedRack('two-limpers-in-front',[.29,.15,-.68],[0,[1,1]],[.7,[1,1],[1,1]]),
exhibit('missed-turn-no-equity',[-.23,.11,-.78],[0,'Kc8d3s/JsTh'],[.65,'Kc8d3s2h/JsTh','2h']),
].map(shot=>({...shot,optics:true}));

const lesson79=[
plot('fixed-chip-depth',[.26,.13,-.72],['200',100,' BB'],['500',40,' BB'],['2K',10,' BB']),
{...timedRack('orbit-cost',[-.29,.09,-.81],[0,[10,1000],[10,1000]],[2,[10,1000],[10,1000],[10,1000]],[4,[1,1000],[2,1000],[2,1000]]),stackTotals:true},
exhibit('deep-button-connectors',[.34,.12,-.71],[0,'7s6s'],[1,'7s6s/4d5c8h','7s6s4d5c8h']),
exhibit('top-pair-pressure',[-.28,.13,-.7],[0,'Qh9s5c/AdQc','QhQc'],[1,'Qh9s5c8d/AdQc','9s8d']),
{...timedRack('antes-enlarge-reward',[.22,.13,-.8],[0,[1,500],[1,1000]],[1,[1,500],[1,1000],[1,1000]]),stackTotals:true},
seats('reshove-from-the-blind',[-.23,.17,-.7],i=>i===0?[5]:[5,2],i=>i),
shrinkingTable('short-stack-check-behind',[.33,.14,-.65],i=>[6,i===0?[5]:[0,1,2],1]),
plot('more-chips-less-depth',[-.21,.18,-.61],['20K',100,' BB'],['30K',15,' BB']),
seats('first-in-with-antes',[.21,.08,-.72],i=>i<2?[0]:[0,1,2],i=>1),
timedRack('eighteen-thousand',[-.34,.1,-.73],[0,[9,1000],[9,1000]],[1,[6,1000],[6,1000],[6,1000]]),
].map(shot=>({...shot,optics:true}));

const lesson80=[
shrinkingTable('five-places-paid',[.33,.08,-.72],i=>[5,i<1?[0,1,2,3,4]:[1,4],i]),
plot('payout-staircase',[-.28,.12,-.76],['5th',10,'%'],['4th',12,'%'],['3rd',18,'%'],['2nd',25,'%']),
plot('prize-equity-vs-chips',[.26,.19,-.68],['CHIPS',40,'%'],['ICM',26.2,'%'],['CHIPS',5,'%'],['ICM',13.5,'%']),
plot('risk-of-fifth',[-.32,.15,-.77],['1st',40,'K'],['2nd',25,'K'],['5th',5,'K']),
exhibit('king-queen-threshold',[.28,.08,-.71],[0,'KsQd'],[2,'KsQd','KsQd']),
shrinkingTable('ladder-pressure',[-.21,.16,-.71],i=>[5,i<2?[0,1,2]:[4],i]),
plot('compare-call-thresholds',[.25,.14,-.76],['40K',69.7,'%'],['5K',51.7,'%']),
shrinkingTable('medium-blind-protection',[.29,.07,-.81],i=>[4,i===0?[0]:[0,2],1]),
plot('opposing-stack-depths',[-.25,.08,-.75],['A',25,'K'],['B',40,'K'],['C',5,'K']),
].map(shot=>({...shot,optics:true}));

const lesson81=[
timedRack('equal-seats-knockout-premium',[.32,.08,-.65],[0,[5,100],[5,100]],[2,[5,100],[5,100],[1,500]]),
plot('equal-ticket-value',[-.28,.15,-.68],['1st',1,''],['5th',1,''],['10th',1,'']),
exhibit('ace-king-seat-defence',[.26,.18,-.8],[0,'AsKh'],[2,'AsKh','AsKh']),
timedRack('last-cash-prize',[-.31,.1,-.67],[0,[6,100],[6,100]],[1,[6,100],[6,100],[2,100]]),
timedRack('split-progressive-bounty',[.28,.09,-.7],[0,[10,500]],[2,[5,500],[5,500]]),
plot('knockout-discount',[-.22,.15,-.77],['POT',46.5,'%'],['KO',37.7,'%']),
shrinkingTable('ticket-to-main-event',[.32,.08,-.72],i=>i<2?[4,[0],0]:[9,[5],1]),
timedRack('entry-budget',[-.29,.13,-.79],[0,[4,25],[1,10]],[2,[4,25],[1,10],[4,25],[1,10]]),
exhibit('satellite-aces-at-risk',[.21,.16,-.65],[0,'AhAd'],[3,'AhAd','AhAd']),
timedRack('bounty-call-test',[-.25,.09,-.76],[0,[10,1000],[1,1000],[1,500]],[1,[10,1000],[1,1000],[1,500],[5,1000]]),
plot('satellite-bubble-stacks',[.26,.07,-.72],['A',25,'K'],['B',20,'K'],['C',9,'K'],['D',2,'K']),
].map(shot=>({...shot,optics:true}));

const lesson82=[
exhibit('four-cards-two-play',[.26,.15,-.69],[0,'AsKsQhJh'],[1,'Ts4s2s/AsKsQhJh','AsKsTs4s2s']),
exhibit('omaha-two-plus-three',[-.3,.12,-.65],[0,'AsKsQhJh'],[1,'Ts9d8h3c2c/AsKsQhJh','Ts9d8hQhJh']),
montage('six-pairs-ten-triples',[.25,.16,-.77],[0,'AsKsQhJh','AsKs'],[1,'AsKsQhJh','AsQh'],[1.6,'AsKsQhJh','AsJh'],[2,'AsKsQhJh','KsQh'],[2.5,'AsKsQhJh','KsJh'],[3,'AsKsQhJh','QhJh']),
exhibit('double-suited-rundown',[-.21,.09,-.8],[0,'AsKsQhJh','AsKs'],[2,'JdTd9c8c','JdTd9c8c'],[3,'JdTd9c8c','9c8c']),
exhibit('nut-spade-potential',[.25,.16,-.83],[0,'Ks8s3d/As5sJdTc','Ks8sAs5s'],[2,'AhAdKhQc','AhKh']),
exhibit('blocked-suit-in-hand',[-.23,.13,-.72],[0,'Ah9h6h3h'],[2,'Ah9h6h3h','6h3h']),
exhibit('dangler-in-focus',[.29,.11,-.8],[0,'7c7sKd2h','7c7s'],[1,'8h6hQdJd','8h6h'],[2,'JhTh9s3c','3c']),
exhibit('nine-hearts-to-come',[-.3,.08,-.62],[0,'Kh7h2s/AhQhTc9d','Kh7hAhQh'],[2,'Kh7h2s4d3h/AhQhTc9d','Kh7h3hAhQh']),
exhibit('sevens-pair-vs-nut-flush',[.31,.18,-.76],[0,'Kh7h2s3h/AhQhTc9d','Kh7h3hAhQh'],[2,'Kh7h2s3h7d/KdKc4s5c','KhKdKc7h7d']),
exhibit('broadway-against-sevens',[-.28,.14,-.81],[0,'AsKsQhJh','AsKs'],[1,'AsKsQhJh','QhJh'],[2,'Kd7c7s2h','7c7s']),
exhibit('eight-six-hearts',[.23,.12,-.69],[0,'Kh9h4c/8h6hQdJs','Kh9h8h6h']),
montage('compare-three-omaha-hands',[-.27,.1,-.68],[0,'Kd7c7s2h'],[3,'QhJhTs9s'],[4,'9h6h4h2h']),
].map(shot=>({...shot,optics:true}));

const lesson83=[
timedRack('pot-increment-and-total',[.33,.1,-.7],[0,[4,5]],[1,[4,5],[4,5]],[2,[4,5],[4,5],[4,5]]),
{...timedRack('one-two-opening-limit',[-.25,.18,-.69],[0,[1,1],[2,1]],[2,[1,1],[2,1],[2,1]],[3,[1,1],[2,1],[7,1]]),stackTotals:true},
{...timedRack('blind-reraise-to-twenty-two',[.24,.12,-.79],[0,[1,1],[2,1],[7,1]],[1,[1,1],[7,1],[7,1]],[2,[1,1],[2,10],[2,1],[7,1]]),stackTotals:true},
seats('ask-for-a-count',[-.28,.12,-.67],i=>i===0?[3,0]:[0],i=>1),
exhibit('different-pairs-wrap',[.29,.15,-.72],[0,'9d6h2c/JhTd8s7c'],[1,'9d6h2c5s/JhTd8s7c','9d6h5s8s7c'],[2,'9d6h2c7s/JhTd8s7c','9d6h7sTd8s']),
montage('thirteen-original-outs',[-.29,.11,-.8],[0,'9d6h2c/JhTd8s7c'],[3,'5s5d5c5h'],[3.25,'7h7d7s'],[3.5,'8h8d8c'],[3.75,'ThTsTc'],[4,'9d6h2c/JhTd8s7c']),
exhibit('diamond-river-chance',[.21,.19,-.74],[0,'Td7d3s/AdKdQc8h'],[1,'Td7d3s2c/AdKdQc8h','Td7dAdKd']),
exhibit('semibluff-turn-plan',[-.3,.11,-.71],[0,'9d6h2d/AdKd8s7c','AdKd9d2d'],[2,'9d6h2d5c/AdKd8s7c','5c6h7c8s9d']),
{...timedRack('compare-pot-opens',[.3,.16,-.68],[0,[1,1],[2,1],[7,1]],[2,[4,5],[4,5],[8,10]]),stackTotals:true},
exhibit('count-seven-known',[-.31,.12,-.65],[0,'Js5h3h/AhKhQcTd']),
timedRack('thirty-into-thirty',[.29,.08,-.77],[0,[3,10]],[1,[3,10],[3,10]]),
].map(shot=>({...shot,optics:true}));

const lesson84=[
seats('notice-the-impulse',[.23,.13,-.68],i=>i===0?[0,3]:[0],i=>0),
exhibit('river-bad-beat',[-.31,.08,-.72],[0,'Qs8h4c2d/AhAd','AhAd'],[3,'Qs8h4c2dKs/KcKd','KsKcKd']),
seats('revenge-fixation',[.28,.1,-.74],i=>i<3?[0,5]:[0],i=>i>2?1:0),
{name:'fatigue-after-midnight',lens:[-.24,.12,-.69],place:()=>null,inscription:['21:00 → 01:00','4 h']},
timedRack('catch-the-fidget',[.21,.09,-.68],[0,[6,5],[4,5]],[1,[5,5],[5,5]],[2,[6,5],[4,5]]),
timedRack('hurried-call',[-.25,.16,-.76],[0,[8,5]],[1,[4,5],[4,5]]),
seats('step-away-after-hand',[.27,.09,-.82],i=>i===0?[0]:[],i=>0),
{name:'one-minute-breath',lens:[-.26,.17,-.64],place:()=>null,inscription:['01:00','']},
exhibit('river-king-pause',[.22,.1,-.68],[0,'Qs8h4c2d/AhAd'],[1,'Qs8h4c2dKs/KcKd','KsKcKd']),
seats('urge-to-chase',[-.21,.11,-.74],i=>[0,2],i=>0),
timedRack('winning-week-stakes',[.3,.14,-.72],[0,[3,5]],[1,[3,5],[3,5]]),
].map(shot=>({...shot,optics:true}));

const lesson85=[
{name:'session-window',lens:[.22,.12,-.69],place:()=>null,inscription:['20:00 → 23:00','3 h']},
timedRack('missed-sizing-change',[-.27,.13,-.71],[0,[5,5]],[1,[6,5]],[2,[7,5]]),
{name:'first-last-hour',lens:[.23,.17,-.62],place:()=>null,inscription:['20:00 → 21:00','22:00 → 23:00']},
{name:'firm-stop',lens:[-.29,.09,-.75],place:()=>null,inscription:['23:00','']},
seats('focus-lost',[.26,.11,-.8],i=>i===0?[0]:[],i=>1),
{name:'reserve-time-for-sleep',lens:[-.31,.13,-.68],place:()=>null,inscription:['23:00 → 07:00','8 h']},
shrinkingTable('leave-seat-empty',[.29,.07,-.72],i=>[6,[],i]),
{name:'second-break-end',lens:[-.25,.14,-.78],place:()=>null,inscription:['20:00 → 22:00','2 h']},
seats('foggy-day-choice',[.33,.1,-.68],i=>[1,2,3,4,5],i=>0),
{name:'five-before-midnight',lens:[-.3,.11,-.66],place:()=>null,inscription:['23:55 → 00:00','5 min']},
].map(shot=>({...shot,optics:true}));

const lesson86=[
plot('study-week-overview',[.27,.1,-.7],['MON',30,''],['WED',45,''],['FRI',30,''],['SUN',15,'']),
plot('drill-and-review',[-.3,.14,-.75],['MON',30,' min'],['WED',45,' min']),
plot('lesson-and-check-in',[.21,.16,-.71],['FRI',30,' min'],['SUN',15,' min']),
exhibit('river-study-focus',[-.29,.11,-.69],[0,'Qs9d5c4h/QhJh'],[1,'Qs9d5c4h2s/QhJh','2s']),
matrix('recall-ranges',[.26,.14,-.78],[0,'pairs','TcTs'],[2,['AKs','AQs'],'AsKs']),
{name:'dated-study-log',lens:[-.28,.13,-.74],place:()=>null,inscription:['01 → 31','']},
plot('share-of-study-time',[.24,.12,-.8],['WED',45,' min'],['ALL',120,' min']),
{name:'restart-after-two-weeks',lens:[-.22,.1,-.68],place:()=>null,inscription:['14 d','']},
timedRack('river-price-notebook',[.27,.13,-.73],[0,[9,10]],[1,[9,10],[3,10]]),
].map(shot=>({...shot,optics:true}));

const lesson87=[
exhibit('review-without-showdown',[.26,.14,-.74],[0,'Qs9d5c/QhJh'],[1,'Qs9d5c4h/QhJh'],[2,'Qs9d5c4h2s/QhJh']),
timedRack('small-pot-tough-call',[-.27,.09,-.71],[0,[8,10],[4,10]],[2,[4,1],[2,1]]),
exhibit('routine-under-gun-fold',[.31,.11,-.65],[0,'7d2c']),
seats('rebuild-positions',[-.22,.17,-.8],i=>i===0?[4,0]:i===1?[4]:[0],i=>1),
{...timedRack('river-price-denominator',[.25,.12,-.69],[0,[9,10]],[1,[9,10],[3,10]],[2,[9,10],[3,10],[3,10]]),stackTotals:true},
exhibit('save-one-hand',[-.26,.14,-.74],[0,'QhJh'],[1,'Qs9d5c/QhJh'],[2,'Qs9d5c4h2s/QhJh']),
exhibit('calculator-opponent-comparison',[.32,.09,-.71],[0,'Qs9d5c4h/QhJh'],[1,'Qs9d5c4h/AsQd'],[2,'Qs9d5c4h/JsTs']),
plot('equity-versus-price',[-.31,.13,-.68],['MIN',25,'%'],['EST',35,'%']),
plot('lost-call-analysis',[.27,.15,-.77],['MIN',25,'%'],['EST',35,'%']),
exhibit('hide-future-information',[-.27,.12,-.76],[0,'Qs9d5c/QhJh'],[1,'Qs9d5c4h/QhJh']),
].map(shot=>({...shot,optics:true}));

const lesson88=[
{name:'one-month-practice',lens:[.27,.12,-.75],place:()=>null,inscription:['30 d','']},
exhibit('three-hand-review',[-.23,.15,-.73],[0,'AhJh'],[1,'9s9d'],[2,'KsQh']),
{name:'stop-time-in-the-log',lens:[.29,.11,-.71],place:()=>null,inscription:['18:00 → 20:00','2 h']},
plot('four-study-commitments',[-.26,.12,-.78],['MON',30,''],['WED',45,''],['FRI',30,''],['SUN',15,'']),
timedRack('separate-entertainment-budget',[.32,.13,-.69],[0,[4,5],[6,5]],[2,[4,5]]),
{name:'leave-time-for-life',lens:[-.3,.14,-.73],place:()=>null,inscription:['19:00 → 20:00','1 h']},
seats('break-the-chase',[.23,.1,-.72],i=>i===0?[0]:[],i=>0),
{name:'support-day-and-night',lens:[-.19,.1,-.6],place:()=>null,inscription:['1-800-MY-RESET','1-800-697-3738']},
{name:'four-sunday-reviews',lens:[.21,.15,-.69],place:()=>null,inscription:['7 · 14 · 21 · 28','']},
{name:'weekly-variance-window',lens:[-.26,.12,-.7],place:()=>null,inscription:['1,500','−35 → +45 BB/100']},
timedRack('respect-monthly-limit',[.25,.09,-.76],[0,[5,5]],[1,[3,5]]),
exhibit('personal-process-choice',[-.24,.14,-.72],[0,'JdTc'],[1,'9s8s']),
].map(shot=>({...shot,optics:true}));

const limits=[
  {name:'choose-your-boundaries',lens:[.29,.24,-.78],place:()=>null,instrument:'compass'},
  {...timedRack('separate-the-play-budget',[-.29,.16,.8],[0,[8,5]],[2,[6,5],[2,5]],[3,[5,5],[3,5]],[4,[7,5],[1,5]]),stackTotals:true},
  {name:'stopwatch-at-the-rail',lens:[-.38,.14,.69],place:()=>null,instrument:'watch'},
  {...montage('release-the-next-hand',[.24,.12,-.82],[0,'AsAh'],[2,'7s7c2h/AsAh'],[3,'7d2c'],[5,'']),optics:true},
  {name:'help-is-available',lens:[.17,.16,-.59],place:()=>null,inscription:['1-800-MY-RESET','1-800-697-3738']},
];

// The quick-start cuts use the original recorded tracks. Each switch is
// relative to a caption cue. A decimal marks a move inside the spoken cue.
// A string is a deal, a number list lights seats and pairs count chips.
function insert(name,lens,...cuts){
 const at=(i,p=0)=>cuts.findLast(c=>c[0]<=i+Math.min(p,.99999));
 const layouts=cuts.map(c=>c[1]).filter(v=>Array.isArray(v)&&Array.isArray(v[0]));
 const hasTable=cuts.some(c=>Array.isArray(c[1])&&typeof c[1][0]==='number');
 const shot=montage(name,lens,...cuts.map(([n,v,h])=>[n,typeof v==='string'?v:'',h]));
 return {...shot,optics:true,layouts,stackTotals:true,
   table:hasTable?(i,p)=>{
     const v=at(i,p)[1];
     return Array.isArray(v)&&typeof v[0]==='number'?{labels:clock,lit:v,turn:0}:null;
   }:null,
   rack:layouts.length?(i,p)=>{
     const v=at(i,p)[1];
     return Array.isArray(v)&&Array.isArray(v[0])?v:[];
   }:null};
}
const reels=[
 insert('first-seat',[.48,.2,-.91],[0,'AsKs'],[1,'QsJsTs/AsKs'],[2,[[5,1],[5,1],[5,1],[5,1],[5,1]]],[3,[0,1,2,3,4,5]],[4,'TsJsQsKsAs'],[5,[0]]),
 insert('two-kickers',[-.37,.09,.77],[0,'KcKh7s5d2h/AsQd'],[1,'KcKh7s5d2h/AsQdAcJd'],[2,'KcKh7s5d2h/AsQdAcJd','QdJd'],[3,'TcJhQdKsAh/9s8h6c4d'],[4,[[2,5],[2,5]]],[5,'Kh9h6h2hQc'],[6,'Kh9h6h2hQc/Ah3d','AhKh9h6h2h'],[7,[0,1]]),
 insert('separate-pots',[.53,-.16,-.81],[0,[[1,1],[1,5],[1,25]]],[2,[[3,5],[2,1]]],[2.55,[[20,5]]],[3,[[10,5]]],[4,[[2,5],[6,5],[10,5]]],[5,[[2,5],[2,5],[2,5]]],[6,[[4,5],[4,5]]],[7.5,[[4,5]]]),
 insert('wet-dry-contrast',[-.34,.22,.62],[0,[0,2]],[1,'As8c3d'],[2,'As8c3d/AhKd'],[3,[[6,5],[2,5]]],[4,'JhTh6c/KhQh'],[5,'JhTh6c/AdTs'],[6,[0,1,2]]),
 insert('clockwise-to-showdown',[.18,.28,-.76],[0,[0]],[1,[1,2]],[2,[[1,1],[2,1]]],[3,'AsKd'],[4,[[2,1],[2,1],[2,1]]],[5,'Ah7c2s/AsKd'],[5.68,'Ah7c2s4d/AsKd'],[6,'Ah7c2s4d9c/AsKd'],[7,'Ah7c2s4d9c/5h5s7hQh'],[7.6,'Ah7c2s4d9c/AsKd','AhAs'],[8,'Ah7c2s'],[8.38,[[6,1],[4,1]]]),
 insert('floor-and-turn',[-.42,.25,.72],[0,[4]],[1,[5]],[2,[[12,5],[2,100]]],[3,[[1,1],[2,1],[4,1]]],[4,[3]],[5,[0,3]],[6,[0]],[7,[[1,1],[2,1]]]),
 insert('squeeze-the-open',[.37,.26,-.78],[0,[0]],[1,[3]],[2,[[1,1],[3,1],[9,1]]],[3,'QhQc'],[3.54,'AsKd'],[4,[[3,1],[9,1],[12,1]]],[5,[[3,1],[3,1],[11,1]]],[6,[[5,.5],[5,.5],[10,1]]],[7,[1]],[7.62,[0,2]]),
 insert('cash-room-declarations',[-.28,.3,.83],[0,[0]],[1,[2]],[2,[[2,5],[1,100]]],[3,[[1,100]]],[4,[[6,5]]],[5,'AcJs'],[6,[[5,5]]],[6.45,'AcJs'],[7,'AsJh3c6s2h/AcJs']),
 {name:'first-session-clock',lens:[.25,.16,-1],place:()=>null,instrument:'watch'},
 insert('texture-deck',[-.2,.21,.65],[0,'Kc7h2d/KhKd'],[1,'Kc7h2d/AsKs'],[1.6,'Kc7h2d/As7s'],[2,'Kc7h2d/AcKd'],[3,'Kc7h2d/Qs7s'],[4,'Kc7h2d'],[5,'9d8d6c'],[6,'QsQc5d/Qd5s'],[7,'Kh9h6h/Ah3h'],[8,[0,2]]),
 insert('log-a-decision',[.39,.06,-.77],[0,[0]],[.5,'AsJd'],[1,'Jh6d2c/AsJd'],[2,[0,2]],[3,[[8,25],[6,25]]],[4,'Jh6d2c9s4d/AsJd'],[5,[[2,5],[1,5]]],[6,'Jh6d2c9s4d/AsJd','JhJd']),
 insert('graduate-orbit',[-.27,.24,.92],[0,[[20,5]]],[1,'TsJsQsKsAs'],[2,[0,1,2,3,4,5]],[3,[0]]),
 insert('rank-run',[.24,.14,-.79],[0,'AsKh9d6c3h'],[1.16,'AsAh9d6c3h'],[1.32,'AsAh9d9c3h'],[1.49,'AsAhAd6c3h'],[1.66,'4s5h6d7c8h'],[1.83,'AsKs9s6s3s'],[2,'AsAhAd6c6h'],[2.28,'AsAhAdAc6h'],[2.55,'4s5s6s7s8s'],[2.79,'TsJsQsKsAs'],[4,'AsKs9s6s3s/4d5h6c7s8h'],[5,'Ac2h3d4c5s'],[6,'TsJdQhKcAs'],[7,'QsKdAh2c3s']),
 insert('bubble-six',[-.36,.25,.69],[0,[0,1,2,3,4,5]],[1,[1,2,3,4,5]],[2,[[4,5],[8,5]]],[3,[[12,5],[6,5],[1,5]]],[4,'AsAh'],[5,[[12,5],[6,5],[1,5]]],[6,[[12,5],[1,5]]]),
 {...timedRack('count-forty-four',[.32,.23,-.8],[0,[1,25],[3,5],[4,1]]),optics:true},
 insert('practice-wheel',[-.41,.2,.78],[0,[1,2,3,4]],[1,[0]],[2,'Jc7d4s/JhQs'],[2.5,[[4,5],[2,5],[2,5]]],[3,[0,1,2,3,4,5]]),
 insert('one-silent-chip',[.51,.07,-.73],[0,[[2,5],[1,100]]],[2,[[2,5],[2,5],[9,10]]],[3,[[1,100]]],[4,[[2,5],[6,5]]],[5,[0,1]]),
 matrix('jack-off-diagonal',[-.26,.18,.79],[0,['KJo'],'KsJd'],[1,[],'KsJd'],[2,['KJo'],'KsJd']),
 insert('decode-the-open',[.43,.22,-.9],[0,[3]],[.55,[0]],[1,'Kc7d2h'],[2,[3]],[2.44,[0]],[2.73,'Kc7d2h'],[3,'AsAh/KsKh']),
 seats('who-goes-first',[-.44,.16,.83],(i,p)=>i<2?[]:i===2?p<.53?[3]:[1]:sweep(3,p)),
 insert('compare-draw-price',[.28,.26,-.87],[0,'Kh7h3c2d/Ah9h','Kh7hAh9h'],[1,[[5,5],[5,5],[5,5]]],[2,'Kh7h3c2d/Ah9h'],[3,[[5,5],[5,5],[5,5]]]),
 insert('two-pair-trial',[-.31,.17,.76],[0,'KsKd7c7dAs'],[1,'KsKd7c7dAs/5s5hAh2d'],[2,'KsKd7c7dAs/Ah2d','AhAsKsKd7c'],[3,'KsKd7c7dAs/5s5h','KsKd7c7dAs'],[4,[[2,5],[2,5]]]),
 seats('six-seat-spin',[.45,.15,-.78],(i,p)=>i===1?p<.56?[3]:[0]:i===3?[5,0]:[0],(i,p)=>i===0?ease(p):i===2?1+6*ease(p):i===1?1:7),
 {name:'burn-and-fan',lens:[-.28,.09,.8],extra:['Qc','5s','Th'],burn:(i,p)=>i?1:ease(p*2),place:(c,i)=>i>=2?row(['Qc','5s','Th'],c,1.23,1):null},
 insert('freeze-the-pot',[.28,.18,-.7],[0,[[12,1],[1,100]]],[1,[0]],[2,[0,4]],[3,[[6,5]]]),
 insert('wait-for-big-blind',[-.37,.16,.74],[0,[0,1,2,3,4,5]],[1,[[8,25]]],[2,[2]],[3,'JsJc']),
 insert('one-move-only',[.49,.13,-.7],[0,[[5,1]]],[.5,[[5,1],[10,1]]],[1,[[5,1]]],[2,[[15,1]]]),
 insert('declaration-first',[-.44,.22,.84],[0,[[1,5],[1,25]]],[1,[[1,5],[1,5],[4,5]]],[2,[[1,5],[1,25]]]),
 insert('prompt-reveal',[.24,.24,-.93],[0,'AsAh'],[1,'AcAd5s9d6c/AsAh'],[2,[[2,5],[1,1],[2,5]]],[3,[0,1]]),
 guard('shield-the-corners',[-.39,.18,.72],2),
 insert('twenty-in-a-barrel',[.43,.06,-.75],[0,[[20,5],[20,1]]],[1,[[20,5]]],[2,[[20,5],[20,1],[2,100]]]),
 insert('read-the-pack',[-.33,.16,.73],[0,'QsQhQdQc'],[1,'2s3s4s5s6s'],[1.5,'TsJsQsKsAs'],[2,'Qs'],[3.6,'Ts'],[4,'QsQhQdQc'],[6,'Ac4d'],[6.4,'AhKsKd7c2s/Ac4d'],[8,'AhKsKd7c2s/Ac4d','AcAhKsKd7c'],[9,'AcAhKsKd7c']),
 insert('exact-two-spades',[.4,.2,-.72],[0,'AsKdQhJc'],[1,'9s6s2s7d4c/AsKdQhJc'],[2,'9s6s2s7d4c/AsKdQhJc','As9s6s2s'],[3,'9s6s2s7d4c/AsKsQhJc','AsKs9s6s2s'],[4,'AsKs9s6s2s']),
 insert('steal-from-late',[-.47,.18,.71],[0,[3]],[1,[1,2,4,5,0]],[2,[0]],[2.6,[1,2]],[3,[0]],[4,[[5,.5],[3,1]]],[5,[[3,1],[1,1]]]),
 insert('phase-one-deck',[.57,.12,-.67],[0,'QsQhQcQd'],[1,'AsAhKd9h7s/AcAdQh9s7d','KdQh'],[2,[[1,1],[2,1]]],[3,[0]]),
 insert('phase-two-motion',[-.52,.24,.94],[0,[0,3]],[1,'AsJs'],[1.36,[[2,1],[6,1],[18,1]]],[1.72,'Jd6h3c/AsJs'],[2,[[2,5],[1,100]]],[3,[2]]),
 insert('phase-three-price',[.43,.15,-.8],[0,'AcKd'],[1,[3]],[1.55,[0]],[2,'Ah7h3s/KhQh'],[2.6,'Ah7h3s4d/KhQh'],[3,[[8,5],[4,5],[4,5]]]),
 insert('phase-four-textures',[-.29,.12,.77],[0,'Ks7d2c'],[.43,'JsTs8d'],[.64,'QsQd5c'],[.82,'9h6h2h'],[1,[[6,5],[2,5]]],[2,'Qs7d2s/AsJs'],[3,'Qs7d2s'],[3.33,'Qs7d2s3h'],[3.67,'Qs7d2s3h9c']),
 insert('phase-five-finish',[.49,.19,-.92],[0,[1,3,5]],[1,[[14,5],[6,5],[1,5]]],[2,[[4,25],[2,25]]],[3,[0]],[3.58,'ThJhQhKhAh']),
 insert('variance-river',[-.26,.12,.78],[0,[0]],[1,[[4,5]]],[2,[[4,5],[6,5]]],[3,[[10,5],[20,5]]],[4,[[4,5]]],[5,'AsAh/KsKh'],[6,'4h7c2dJs/AsAhKsKh'],[6.53,'4h7c2dJsKd/AsAhKsKh','KsKhKd'],[7,'AsAh/KsKh']),
 insert('observe-before-labels',[.32,.26,-.72],[0,[1,2,3,4,5]],[1,[1]],[1.55,[2]],[2,[3]],[2.55,[4]],[3,'Kh8d2c/AsKd'],[4,[0,2]],[5,'AsAh'],[6,[3,4]],[7,[1,2,3,4,5]]),
 insert('blinds-and-clock',[-.32,.14,.95],[0,[1,2]],[1,[[1,1],[2,1]]],[2,[[8,25]]],[3,[[1,5],[2,5]]],[3.5,[[2,5],[4,5]]],[4,[[3,25],[2,25],[1,25]]],[5,[0]],[6,'AsAh']),
 insert('nine-plus-three',[.29,.19,-.77],[0,'Kh9h3c2d/Ah5h'],[1,'Kh9h3c2d/Ah5h','Kh9hAh5h'],[1.52,'4s4d4c'],[2,'Kh9h3c2d/Ah5h'],[4,[[4,5],[4,5],[4,5]]],[6,'Ah5h'],[7,[0]]),
 insert('friends-face-off',[-.31,.08,.85],[0,'KhKc/AsAd'],[1,'Ks8h7c3d2s/KhKcAsAd'],[2,[[4,1],[3,1]]],[3,[0,3]]),
 insert('revisit-the-river',[.21,.16,-.65],[0,'Kc8h4c'],[.55,'Kc8h4cTc'],[1,'Kc8h4cTc/KhQd'],[2,'Th4h2c/QhJh'],[3,'Th4h2c/QhJh','Th4hQhJh'],[4,'Ks9s3d2s7h/As5c','As'],[6,[1]],[7,'Ks9s3d2s7h/As5c']),
 seats('six-max-orbit',[-.43,.22,.78],(i,p)=>i===1?sweep(1,p):i===3?[3]:i===4?[1]:i===6?[1,2,4,5,0]:i===7?[1,2]:[0],(i,p)=>i<2?0:i===2?ease(p):1),
 insert('stack-versus-pot',[.34,.1,-.74],[0,[[8,5],[4,5]]],[2,'Ks7h2c/AsKh'],[3,[[8,25],[4,5]]],[4,'Ks7h2c/7s7d']),
 matrix('read-the-diagonal',[-.38,.19,.78],[0,'pairs','QsQh'],[1,'suited','AsKs'],[1.5,'offsuit','AcKd'],[2,['A7o','AQo'],'As7dAhQc'],[4,['98s'],'9s8s'],[5,['93o'],'9c3h']),
 insert('spoken-shorthand',[.42,.17,-.62],[0,'AsKs'],[.53,'AsKh'],[1,[[2,1]]],[1.35,[[2,1],[6,1]]],[1.68,[[2,1],[6,1],[18,1]]],[2,'Ks7c2d'],[3,'JhTh8d'],[4,[[6,5],[4,5]]],[5,[0]],[6,'KsKdAc4d2c/KhKcAsAh']),
 insert('last-ten-decisions',[-.49,.19,.83],[0,'Kh7h2s/AhQh'],[1,'Ks7c2d'],[1.52,'Js9s8d/JhJd'],[2,'Ks7c2d/Kc9s'],[2.5,'Ks7c2d4h3s/KcQd'],[3,[1,2,3]],[3.5,'As7c3d/AcAd'],[4,'KsKh'],[5,[[10,1]]],[6,'AdJc']),
 {name:'pause-at-the-rail',inscriptionAt:6,inscription:['1-800-MY-RESET','1-800-697-3738'],lens:[.36,.19,-.82],place:()=>null,instrument:'watch'},
 insert('falling-stack-depth',[-.43,.25,.87],[0,[[15,1000],[1,500]]],[1,[[15,1000],[1,1000]]],[1.5,[[15,1000],[3,500]]],[3,[[9,1],[3,1]]],[4,[[12,1]]]),
 insert('find-a-caller',[.3,.23,-.81],[0,'Ac8s4d/AsKd'],[1,'JcTs4d/KhQh'],[2,'JcTs4d/JhJd'],[3,'Ks9c5h2d4s/KdQc'],[4,[[10,5],[4,5]]],[5,'Ks9c5h2d4s/Kd8c'],[6,'Ks9c5h2d/KdQc'],[7,'Ks9c5h2d/9h9d']),
 insert('reopen-to-ten',[-.4,.16,.69],[0,[2]],[1,[[2,1],[2,1],[2,1]]],[2,[[2,1],[2,1],[4,1]]],[3,[[6,1],[1,1],[2,1]]],[5,[[2,1],[4,1]]],[6,[[6,1],[4,1]]],[7,[[10,1]]]),
 insert('extract-five',[.35,.1,-.85],[0,'AhKsKd7c2s/Ac4d'],[1,'AhKsKd7c2s/Ac4d','AhAcKsKd7c'],[3,'AhKsKd7c2s/Ac4d','AhAc'],[4,'AhKsKd7c2s/Ac4d','AhAcKsKd7c'],[5,'AhAcKsKd7c'],[6,'KsKd7c9s3h/7d7h'],[7,'KsKd7c9s3h/7d7h','7c7d7hKsKd'],[8,'7c7d7hKsKd'],[9,'TsJdQcKhAs/3d2c'],[11,'TsJdQcKhAs']),
 insert('deal-three-one-one',[-.36,.16,.87],[0,'AsKd'],[3,'Ah7c2s/AsKd'],[6,'Ah7c2s4d/AsKd'],[8,'Ah7c2s4d9c/AsKd']),
 insert('flush-suit-test',[.39,.17,-.62],[0,'AhJh8h4h2h'],[5,'AhJh8h4h2h','Ah'],[6,'AhJh8h4h2d','2d']),
 insert('three-then-two',[-.31,.11,.77],[0,'QsQhQd5h5s'],[1,'QsQhQd5h5s','QsQhQd'],[2,'QsQhQd5h5s','5h5s'],[3,'QsQhQd5h5s'],[4,'QsQhQd5h5s','QsQhQd'],[5,'QsQhQd5h5s']),
 insert('ace-leads',[.45,.15,-.79],[0,'AsJh8c5h2d'],[3,'AsJh8c5h2d','As'],[4,'AsJh8c5h2d','Jh8c5h2d']),
 insert('find-the-nines',[-.29,.23,.86],[0,'Kh9d9s6c2h'],[1,'Kh9d9s6c2h','9d9s'],[3,'Kh9d9s6c2h','Kh6c2h'],[4,'9d9sKh6c2h']),
 insert('four-eights',[.47,.07,-.73],[0,'8s8c8h8d'],[3,'8s8c8h8d','8s'],[3.25,'8s8c8h8d','8c'],[3.5,'8s8c8h8d','8h'],[3.75,'8s8c8h8d','8d'],[4,'8s8c8h8d'],[5,'8s8c8h8dKh','Kh']),
 insert('read-thirteen',[-.36,.12,.79],[0,'2c3d4s5h6c'],[3,'7d8s9hTc'],[4,'7d8s9hTc','Tc'],[5,'JdQsKhAc'],[7,'JdQsKhAc','Ac'],[8,'QsQh']),
 insert('corner-and-pip',[.28,.18,-.74],[0,'Qs'],[8,'8h']),
 insert('suited-run',[-.29,.14,.76],[0,'5s6s7s8s9s'],[4,'5s6s7s8s9s','9s'],[5,'ThJhQhKhAh'],[7,'TsJsQsKsAs']),
 insert('both-ends-of-the-ace',[.28,.23,-.78],[0,'5s6h7c8d9s'],[4,'Ac2d3h4c5s'],[6,'TcJhQsKdAc'],[8,'QsKdAh2h3d']),
 insert('suit-silhouettes',[-.35,.11,.91],[0,'QsQcQhQd'],[3,'Qs'],[4,'Qc'],[5,'QsQc'],[6,'Qh'],[7,'Qd'],[8,'QhQd'],[9,'QsQcQhQd'],[11,'AhJh8h4h2h']),
 insert('seven-from-the-board',[.31,.18,-.82],[0,'7c7s7d'],[1,'Kc9d7c3h2s/7s7d'],[2,'7s7d'],[3,'Kc9d7c3h2s/7s7d','7c7s7d'],[5,'7c7s7dKc9d'],[6,'Kc7c7d3h2s/7sAh'],[7,'Kc7c7d3h2s/7sAh','7c7d'],[8,'Kc7c7d3h2s/7sAh','7c7d7s'],[10,'7c7d7sAhKc']),
 insert('kings-and-fours',[-.33,.17,.71],[0,'KsKd9c4d4h','KsKd'],[2,'KsKd9c4d4h','9c4d4h'],[3,'KsKd9c4d4h','4d4h'],[5,'KsKd4d4h9c','KsKd4d4h'],[6,'KsKd4d4h9c','9c'],[7,'KsKd4d4h9c']),
 plot('cash-buy-ins',[.36,.18,-.73],['5 BB · 5%',19.2,''],['5 BB · 1%',29.5,''],['2 BB · 1%',73.7,'']),
 insert('sizing-pattern',[-.36,.12,.84],[0,[[2,5],[9,5]]],[1,'JhTh8d'],[1.53,[[9,5]]],[2,[[2,5],[9,5]]]),
 matrix('remove-two-blockers',[.37,.18,-.84],[0,'pairs','AcAd'],[.42,'suited','AsKs'],[.63,'offsuit','AcKh'],[1,['AA'],'AhAsAc'],[2,['AA','KK','QQ','AKs','AKo'],'AhKd']),
 insert('decision-over-result',[-.27,.12,.83],[0,'AsKh/9h9s'],[1,[[5,1]]],[2,'Ac8h6s2c9d/AsKh9h9s'],[3,'AsKh']),
 plot('icm-call-threshold',[.45,.12,-.91],['40,000',69.7,'%'],['5,000',51.7,'%']),
 insert('one-limper',[-.38,.14,.74],[0,[4]],[1,[0,4]],[1.55,'AsQh'],[2,'Qc8h3d/AsQh'],[3,[0,2]]),
 insert('remove-board-cards',[.4,.19,-.72],[0,[3]],[1,'Ks8d3h'],[2,'Ks8d3h/TdTc'],[2.65,'Ks8d3h/AsKh'],[3,'Ks8d3h/KcQd']),
 insert('double-suited',[-.28,.16,.76],[0,'AsKsQhJh'],[1,'9s6s2c7d4s/AsKsQhJh','9s6s4sAsKs'],[2,'Ks7h7d2c'],[3,'9s6s2c/AsKsQhJh']),
 insert('pot-raise-wrap',[.41,.17,-.65],[0,[[1,1],[2,1],[2,1]]],[.58,[[2,1],[5,1]]],[1,[[4,5],[4,5],[4,5]]],[1.6,[[4,5],[12,5]]],[2,'9c6d2s/JhTs8d7c'],[3,'9c6d2s5h/JhTs8d7c','9c6d5h8d7c']),
 {name:'process-direction',inscriptionAt:3,inscription:['1-800-MY-RESET','1-800-697-3738'],lens:[-.3,.16,.86],place:()=>null,instrument:'compass'},
 insert('rake-cap',[.52,.12,-.72],[0,[[8,5],[4,1]]],[.48,[[12,10],[5,1]]],[1,[[3,1]]],[2,[[15,10]]],[3,[[1,100],[12,1]]],[3.6,[[2,100],[3,5]]]),
 insert('equal-prize',[-.46,.16,.87],[0,[[20,1000],[2,1000]]],[1,'AsAd'],[2,[[4,25],[2,25]]]),
 seats('choose-the-seat',[.36,.19,-.68],(i,p)=>i===0?sweep(0,p):i===1?[5]:i===2?[5,0]:[0]),
 {name:'end-at-the-break',lens:[-.31,.16,.9],place:()=>null,instrument:'watch'},
 insert('three-buy-in-shot',[.38,.2,-.81],[0,[[6,1000]]],[1,[[1,500],[1,500],[1,500]]],[2,[[9,500]]],[3,[[9,500],[3,500]]]),
 plot('sample-uncertainty',[-.3,.18,.66],['50',12.7,' pp'],['500',4,' pp'],['30',9.7,' pp'],['300',3.1,' pp']),
 insert('river-reset',[.29,.19,-.94],[0,'AsAd/KcKh'],[1,'7s9h2c4d/AsAdKcKh'],[1.35,'7s9h2c4dKd/AsAdKcKh','KcKhKd'],[2,[2]],[3,[0]]),
 insert('tournament-clock',[-.39,.24,.7],[0,[[20,1000],[1,100],[2,100]]],[1,[[15,1000],[15,1000]]],[1.52,[[1,1000],[2,1000],[2,1000]]],[2,[[3,1]]],[3,[[15,1]]]),
 plot('study-week',[.36,.19,-.87],['1',30,' min'],['2',45,' min'],['3',30,' min'],['4',15,' min']),
 {name:'win-rate-interval',lens:[-.48,.11,.84],place:()=>null,inscription:['−9.3  to  +19.3','BB / 100']},


];
export const reelKeys=[
  "clips/academy-welcome-zero-to-hero",
  "clips/best-five",
  "clips/chips-and-side-pots",
  "clips/continuation-betting-and-multiway",
  "clips/deal-to-pot",
  "clips/etiquette-and-floor-safety",
  "clips/facing-raises-3bets-and-squeezes",
  "clips/first-live-table",
  "clips/first-real-session",
  "clips/flop-textures-and-range-advantage",
  "clips/four-step-hand-checklist-and-logging",
  "clips/graduation-bridge-first-20-hands",
  "clips/hand-rankings-ladder",
  "clips/icm-money-bubble-and-final-tables",
  "clips/lab-demo-chip-stack-five-second-count",
  "clips/lab-demo-felt-lab-training-wheels",
  "clips/lab-demo-floor-director-ruling-quiz",
  "clips/lab-demo-hand-matrix-snap-drill",
  "clips/lab-demo-lingo-decoder-challenge",
  "clips/lab-demo-position-radar-drill",
  "clips/lab-demo-pot-odds-rule-of-4-and-2",
  "clips/lab-demo-showdown-judge-speed-arena",
  "clips/lab-demo-six-max-orbit-simulator",
  "clips/live-cam-burn-and-turn-dealer-procedure",
  "clips/live-cam-calling-floor-calmly",
  "clips/live-cam-cardroom-arrival-to-first-big-blind",
  "clips/live-cam-one-motion-vs-string-bet",
  "clips/live-cam-oversized-chip-call-vs-raise",
  "clips/live-cam-prompt-showdown-vs-slowroll",
  "clips/live-cam-shielded-peek-and-card-protector",
  "clips/live-cam-twenty-chip-barrels-and-big-chips-front",
  "clips/meet-the-cards",
  "clips/omaha-two-cards",
  "clips/open-raising-by-position",
  "clips/phase-1-intro-absolute-basics",
  "clips/phase-2-intro-lingo-and-live-etiquette",
  "clips/phase-3-intro-preflop-and-math",
  "clips/phase-4-intro-postflop-mastery",
  "clips/phase-5-intro-exploits-tournaments-mindset",
  "clips/play-budget-variance-and-ev-review",
  "clips/player-archetypes-and-exploits",
  "clips/poker-formats-and-goals",
  "clips/price-a-draw",
  "clips/reel-challenge-a-friend-five-hand-duel",
  "clips/semi-bluffs-blockers-and-river-reads",
  "clips/six-max-positions",
  "clips/stack-to-pot-ratio-commitment",
  "clips/starting-hand-chart-and-dominance",
  "clips/table-talk-decoded",
  "clips/ten-graduation-spot-rehearsals",
  "clips/tilt-reset-and-session-ritual",
  "clips/tournament-stacks-and-push-fold",
  "clips/value-betting-pot-control-and-raises",
  "clips/your-turn",
  "foundations/best-five",
  "foundations/deal",
  "foundations/flush",
  "foundations/full-house",
  "foundations/high-card",
  "foundations/pair",
  "foundations/quads",
  "foundations/ranks",
  "foundations/read-card",
  "foundations/straight-flush",
  "foundations/straight",
  "foundations/suits",
  "foundations/three-kind",
  "foundations/two-pair",
  "course2/c2-bankroll-buy-ins",
  "course2/c2-betting-patterns",
  "course2/c2-blockers",
  "course2/c2-hand-review-routine",
  "course2/c2-icm-who-covers",
  "course2/c2-isolate-recreational",
  "course2/c2-narrow-range",
  "course2/c2-plo-starting-hands",
  "course2/c2-pot-sized-raise",
  "course2/c2-process-goals",
  "course2/c2-rake-per-100",
  "course2/c2-satellite-bounty",
  "course2/c2-seat-selection",
  "course2/c2-session-plan",
  "course2/c2-shot-budget",
  "course2/c2-stat-sample-size",
  "course2/c2-tilt-reset-plan",
  "course2/c2-tournament-stages",
  "course2/c2-weekly-study",
  "course2/c2-win-rate-range"
];

export function direction(topic,index){
  if(topic==='supplement')return reels[index];
  if(topic==='limits')return limits[index];
  if(topic==='meet-the-cards')return opening[index];
  if(topic==='choose-a-game-format')return format[index];
  if(topic==='find-your-seat')return positions[index];
  if(topic==='whose-turn-is-it')return order[index];
  if(topic==='why-acting-last-helps')return advantage[index];
  if(topic==='play-from-the-button')return buttonPlay[index];
  if(topic==='hands-by-position')return starting[index];
  if(topic==='read-a-hand-name')return names[index];
  if(topic==='name-the-first-bets')return firstBets[index];
  if(topic==='name-bets-after-the-flop')return postBets[index];
  if(topic==='describe-the-board')return boards[index];
  if(topic==='table-talk')return tableTalk[index];
  if(topic==='call-with-one-chip')return overchip[index];
  if(topic==='bet-in-one-motion')return motion[index];
  if(topic==='say-what-you-mean')return declare[index];
  if(topic==='protect-your-cards')return protect[index];
  if(topic==='show-for-the-pot')return showOrder[index];
  if(topic==='let-each-player-decide')return privacy[index];
  if(topic==='move-chips-clearly')return manners[index];
  if(topic==='ask-for-a-ruling')return ruling[index];
  if(topic==='keep-the-game-moving')return pace[index];
  if(topic==='take-your-seat-online')return online[index];
  if(topic==='before-your-first-visit')return visit[index];
  if(topic==='join-a-live-table')return join[index];
  if(topic==='stack-and-count-chips')return stackMath[index];
  if(topic==='optional-rules')return optional[index];
  if(topic==='rehearse-first-session')return rehearse[index];
  if(topic==='read-a-starting-hand-chart')return charts[index];
  if(topic==='compare-starting-hands')return tiersFilm[index];
  if(topic==='connected-cards')return connections[index];
  if(topic==='second-best-pair')return kickersFilm[index];
  if(topic==='fold-and-wait')return foldingFilm[index];
  if(topic==='be-first-to-raise')return firstRaiseFilm[index];
  if(topic==='open-early-position')return earlyFilm[index];
  if(topic==='open-middle-position')return middleFilm[index];
  if(topic==='open-late-position')return lateFilm[index];
  if(topic==='opening-size')return sizesFilm[index];
  if(topic==='face-an-opening-raise')return gapFilm[index];
  if(topic==='understand-a-re-raise')return reraisedFilm[index];
  if(topic==='defend-the-big-blind')return blindFilm[index];
  if(topic==='raise-after-raise-and-call')return squeezeFilm[index];
  if(topic==='think-before-calling')return smallFilm[index];
  if(topic==='count-helpful-cards')return outsFilm[index];
  if(topic==='estimate-a-draw')return estimateFilm[index];
  if(topic==='price-of-a-call')return priceFilm[index];
  if(topic==='beyond-one-result')return {...evFilm[index],optics:true};
  if(topic==='stacks-and-the-pot')return sprFilm[index];
  if(topic==='what-the-flop-gave-you')return flopFilm[index];
  if(topic==='read-the-flop')return textureFilm[index];
  if(topic==='paired-and-single-suit-boards')return pairedFilm[index];
  if(topic==='strongest-possible-hand')return nutFilm[index];
  if(topic==='groups-of-hands')return rangeFilm[index];
  if(topic==='bet-with-a-purpose')return purposeFilm[index];
  if(topic==='small-flop-bet')return dryFlopFilm[index];
  if(topic==='larger-bet')return wetFilm[index];
  if(topic==='check-behind')return behindFilm[index];
  if(topic==='several-opponents')return multiFilm[index];
  if(topic==='bet-again')return cbetFilm[index];
  if(topic==='build-a-pot')return growFilm[index];
  if(topic==='small-river-value-bet')return thinFilm[index];
  if(topic==='medium-hand-control')return mediumFilm[index];
  if(topic==='big-raise-reconsider')return raiseFilm[index];
  if(topic==='read-the-turn-card')return turnFilm[index];
  if(topic==='bluff-with-a-draw')return semiFilm[index];
  if(topic==='bluff-candidate')return bluffFilm[index];
  if(topic==='who-to-bluff')return whoFilm[index];
  if(topic==='decide-on-the-river')return riverFilm[index];
  if(topic==='playing-patterns')return patternFilm[index];
  if(topic==='frequent-callers')return callerFilm[index];
  if(topic==='selective-opponents')return selectiveFilm[index];
  if(topic==='frequent-raisers')return aggressiveFilm[index];
  if(topic==='comfortable-table')return paceFilm[index];
  if(topic==='cash-games-and-tournaments')return formatFilm[index];
  if(topic==='tournament-stack')return depthFilm[index];
  if(topic==='short-stack')return shoveFilm[index];
  if(topic==='money-bubble')return bubbleFilm[index];
  if(topic==='final-table')return finalTableFilm[index];
  if(topic==='play-budget')return budgetFilm[index];
  if(topic==='ups-and-downs')return swingFilm[index];
  if(topic==='review-the-decision')return verdictFilm[index];
  if(topic==='know-when-to-pause')return pauseFilm[index];
  if(topic==='prepare-and-reflect')return prepFilm[index];
  if(topic==='hand-checklist')return checkFilm[index];
  if(topic==='record-a-hand')return recordFilm[index];
  if(topic==='five-common-decisions')return fiveFilm[index];
  if(topic==='five-new-situations')return situationsFilm[index];
  if(topic==='first-real-session')return capFilm[index];
  if(topic==='lesson-c2-a-1')return bankFilm[index];
  if(topic==='lesson-c2-a-2')return lesson70[index];
  if(topic==='lesson-c2-a-3')return lesson71[index];
  if(topic==='lesson-c2-a-4')return lesson72[index];
  if(topic==='lesson-c2-a-5')return lesson73[index];
  if(topic==='lesson-c2-b-1')return lesson74[index];
  if(topic==='lesson-c2-b-2')return lesson75[index];
  if(topic==='lesson-c2-b-3')return lesson76[index];
  if(topic==='lesson-c2-b-4')return lesson77[index];
  if(topic==='lesson-c2-b-5')return lesson78[index];
  if(topic==='lesson-c2-c-1')return lesson79[index];
  if(topic==='lesson-c2-c-2')return lesson80[index];
  if(topic==='lesson-c2-c-3')return lesson81[index];
  if(topic==='lesson-c2-c-4')return lesson82[index];
  if(topic==='lesson-c2-c-5')return lesson83[index];
  if(topic==='lesson-c2-d-1')return lesson84[index];
  if(topic==='lesson-c2-d-2')return lesson85[index];
  if(topic==='lesson-c2-d-3')return lesson86[index];
  if(topic==='lesson-c2-d-4')return lesson87[index];
  if(topic==='lesson-c2-d-5')return lesson88[index];
  if(topic==='count-your-chips')return counts[index];
  if(topic==='read-a-stack')return stacks[index];
  if(topic==='size-a-legal-raise')return raises[index];
  if(topic==='what-all-in-means')return pots[index];
  if(topic==='best-five-cards')return fives[index];
  if(topic==='break-a-tie')return ties[index];
  if(topic==='where-an-ace-fits')return aces[index];
  if(topic==='spot-a-pair')return pairs[index];
  if(topic==='stronger-hands')return strong[index];
  if(topic==='the-five-actions')return actions[index];
  if(topic==='follow-the-deal')return streets[index];
  if(topic==='find-button-and-blinds')return blinds[index];
  if(topic==='how-a-hand-is-won')return collect[index];
}

export function blocking(shot,beats,duration){
  const codes=[...new Set([...beats.flatMap(b=>b.cards),...(shot.extra||[])])];
  function frame(time){
    const i=Math.max(0,beats.findLastIndex(b=>b.start<=time));
    const beat=beats[i],age=Math.max(0,time-beat.start);
    const length=(beats[i+1]?.start??duration)-beat.start;
    const p=Math.min(1,age/Math.max(.01,length));
    const cards=new Map();
    for(const c of codes){
      const end=shot.place(c,i,p,beat);
      const start=i?shot.place(c,i-1,1,beats[i-1]):null;
      const arrival=i?Math.min(.46,length*.28):Math.min(.9,length*.71);
      const f=ease((age-(i?0:arrival*.36))/(arrival*(i?1:.64)));
      const transform=f===1?end:mix(start,end,f);
      if(transform)cards.set(c,transform);
    }
    return {cards,beat,p,i};
  }
  return {codes,frame};
}
// Long spoken lists can span several breaths within one source sentence.
// Use the notation in the written lesson for each corresponding breath.
export function readingCards(plan,topic,index,lang){
  const key=topic+'/'+index;
  const es=lang==='es';
  // Synchronize the caption with the street or comparison being shown.
  const flop='Flop';
  const turn='Turn';
  const kickers='Kickers';
  const labels={
    'follow-the-deal/1':{6:flop+' · Q♠ 9♦ 4♠',7:flop+' · Q♠ 9♦ 4♠',8:turn+' · Q♠ 9♦ 4♠ 2♣'},
    'break-a-tie/1':{12:kickers+' · A♠ / K♦',13:kickers+' · A♠ / K♦'},
    'break-a-tie/2':{11:kickers+' · A♠ / A♥'},
    'defend-the-big-blind/1':{3:'K♦ 7♦',4:'9♣ 7♣'},
    'groups-of-hands/1':{8:flop+' · K♠ 9♥ 4♦',9:turn+' · K♠ 9♥ 4♦ 2♣'},
    'bet-with-a-purpose/4':{7:flop+' · K♦ 9♣ 4♥',8:turn+' · K♦ 9♣ 4♥ 2♦'},
  }[key];
  for(const [at,text] of Object.entries(labels||{}))plan.beats[at].text=text;
  const cards={
    'compare-starting-hands/7':es?['Nivel 3, manos jugables (11%)','77, 66, A9s-A6s, K9s, K8s, Q9s, J9s, T9s, 98s, ATo-A8o, KJo, KTo','QJo, QTo, JTo','Posición media · Pares, manos suited, ATo, KJo y QJo','Cutoff · Casi todo el nivel. Botón · Todo el nivel.']:null,
    'open-middle-position/5':es?['De UTG al hijack','K8s, K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s y los pares 44 y 33','Tres broadways offsuit · ATo, KJo y QJo']:null,
    'compare-starting-hands/8':es?[
      'Nivel 4, manos especulativas y de posición tardía (15%)',
      '55-22, A5s-A2s, K7s-K2s, Q8s-Q4s, J8s-J6s, T8s, T7s, 97s, 87s',
      '86s, 76s, 75s, 65s, 54s, A7o, K9o, Q9o, J9o, T9o, 98o',
      'Busca posición y stacks profundos para aprovechar una escalera, un color o un trío.'
    ]:[
      'Tier 4, speculative and late-position hands (15%)',
      '55-22, A5s-A2s, K7s-K2s, Q8s-Q4s, J8s-J6s, T8s, T7s, 97s, 87s, 86s, 76s, 75s, 65s, 54s',
      'A7o, K9o, Q9o, J9o, T9o, 98o',
      'Look for position and deep stacks to get paid when you make a straight, flush or set.'
    ],
    'compare-starting-hands/9':es?[
      'Nivel 5, manos débiles (64%)','Todas las demás manos.','Ejemplos',
      'A6o-A2o, K5o, Q4o, J3o, 94o, 72o','Casi siempre conviene retirarse.',
      'Excepciones','Puedes pasar gratis en la ciega grande o abrir algunas manos como 64s desde el botón.',
      'Juego desde las ciegas · Lecciones 3.2.5 y 3.3.3'
    ]:[
      'Tier 5, weak hands (64%)','All remaining hands.','Examples',
      'A6o-A2o, K5o, Q4o, J3o, 94o, 72o','Usually fold these hands.',
      'Exceptions','Check for free in the big blind. Some hands like 64s can open on the button. Study blind play in Lessons 3.2.5 and 3.3.3.'
    ],
    'connected-cards/7':es?[
      '9♠ 8♠ puede formar escalera en cuatro tipos de flop. Con 9♠ 6♠ solo sirven T-8-7 y 8-7-5.',
      'En una escalera interna falta un valor intermedio.'
    ]:[
      '9♠ 8♠ can flop four different straights. With 9♠ 6♠, only T-8-7 and 8-7-5 work.',
      'A gutshot needs one inside rank.'
    ],
    'open-early-position/3':es?['UTG · 6 jugadores · 15%','55+, AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs, AKo','AQo, AJo, KQo, A9s-A2s, K9s, Q9s, J9s, T9s, 98s']:['UTG · 6 players · 15%','55+, AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs, AKo, AQo, AJo, KQo, A9s-A2s','K9s, Q9s, J9s, T9s, 98s'],
    'open-late-position/3':es?['Cutoff · 27% a 30%','22+, A2s+, KQs-K5s, QJs-Q7s','JTs-J7s, T9s-T7s, 98s, 97s, 87s, 86s','76s, 75s, 65s, 64s, 54s, AKo-A9o, KQo-KTo, QJo, QTo','JTo']:['Cutoff · 27% to 30%','22+, A2s+, KQs-K5s, QJs-Q7s, JTs-J7s','T9s-T7s, 98s, 97s, 87s, 86s, 76s, 75s, 65s, 64s, 54s, AKo-A9o, KQo-KTo','QJo, QTo, JTo'],
    'open-late-position/4':es?['Botón · 43% a 45%','Casi la mitad de las combinaciones.','22+, A2s+, K2s+, QJs-Q4s','JTs-J6s, T9s-T6s, 98s-96s, 87s-85s, 76s','75s, 65s, 64s, 54s, 53s, 43s, A2o+, KQo-K9o','QJo-Q9o, JTo, J9o, T9o, T8o, 98o, 87o']:['Button · 43% to 45%','Nearly half of all starting combinations.','22+, A2s+, K2s+, QJs-Q4s, JTs-J6s, T9s-T6s','98s-96s, 87s-85s, 76s, 75s, 65s, 64s, 54s, 53s, 43s, A2o+, KQo-K9o','QJo-Q9o, JTo, J9o, T9o, T8o, 98o, 87o'],
    'estimate-a-draw/1':es?[
      '47 cartas sin ver en el flop, 46 en el turn.',
      'Cálculo mental · La regla del 4 y del 2',
      'Dos cartas · 1 − (47 − outs) / 47 × (46 − outs) / 46',
      'Probabilidad calculada y estimación',
      'Dos cartas por salir · Multiplica los outs por cuatro',
      'Color · 9 outs · 35% frente a 36%',
      'Escalera abierta · 8 outs · 31.5% frente a 32%',
      'Escalera interna · 4 outs · 16.5% frente a 16%',
      'Set · 2 outs · 8.4% frente a 8%',
      'Una carta por salir · Multiplica los outs por dos',
      'Color · 19.6% frente a 18%',
      'Escalera abierta · 17.4% frente a 16%',
      'Escalera interna · 8.7% frente a 8%',
      'Set · 4.3% frente a 4%'
    ]:['47 unseen cards after the flop, 46 after the turn.','Estimate at the table.','Two cards · 1 − (47 − outs) / 47 × (46 − outs) / 46','Exact odds compared with the rule of four and two','Two cards to come · Multiply outs by four','Flush draw · 9 outs · 35% vs 36%','Open-ended straight draw · 8 outs · 31.5% vs 32%','Gutshot · 4 outs · 16.5% vs 16%','Set · 2 outs · 8.4% vs 8%','One card to come · Multiply outs by two','Flush draw · 19.6% vs 18%','Open-ended straight draw · 17.4% vs 16%','Gutshot · 8.7% vs 8%','Set · 4.3% vs 4%']
  }[key];
  const maths={
    'beyond-one-result/1':es?[6,
      'EV = Equity × Bote por ganar − (1 − Equity) × Call',
      'Flop · Arriesgas 50 para ganar 150 · 9 outs · 35%',
      'Flop · EV de igualar ≈ +19.9 fichas',
      'Turn · 19.6% · EV de igualar ≈ −10.9 fichas',
      'Para quedar en equilibrio, gana 55.6 fichas extra de media cada vez que ligas.'
    ]:[6,
      'EV = Equity × Pot to win − (1 − Equity) × Call',
      'Flop · Risk 50 to win 150 · 9 outs · 35%',
      'Flop · Average gain ≈ 19.9 chips',
      'Turn · 19.6% · Average loss ≈ 10.9 chips',
      'To break even, win an extra 55.6 chips on average each time you hit.'
    ],
    'second-best-pair/2':es?[4,'Probabilidad de un cinco en el turn','Siete cartas conocidas','Cuatro cartas privadas y tres cartas del flop','Quedan tres cincos entre 45 cartas no vistas.','3 ÷ 45 ≈ 6.7%','Probabilidad de un cinco en el turn · 6.7%','El river aún puede cambiar el resultado.']:null,
    'be-first-to-raise/2':es?[2,'Frecuencia de equilibrio = Riesgo / (Riesgo + Ciegas)','Arriesgas 2.5BB para ganar 1.5BB.','2.5 / (2.5 + 1.5) = 62.5%','Supón que pierdes la subida cada vez que una ciega sigue en la mano.','Por encima del 62.5% de retiradas, el robo da beneficios.']:[2,'Break-even fold rate = Risk / (Risk + Blinds)','Risk 2.5BB to win 1.5BB.','2.5 / (2.5 + 1.5) = 62.5%','Assume you lose the raise each time either blind continues.'],
    'open-late-position/3':es?[6,'Riesgo / (Riesgo + Ciegas)','Arriesgas 2.5BB desde el botón para ganar 1.5BB.','Equilibrio inmediato si ambas ciegas se retiran el 62.5% de las veces.']:null,
    'opening-size/1':es?[6,'Aislamiento = Base + 1BB por limper','En vivo · 3BB de base, dos limpers, en posición','3BB + 2BB = 5BB · 15 fichas con ciegas de 1 y 3','Online · 2.5BB + 2BB = 4.5BB']:null,
    'face-an-opening-raise/2':es?[5,'Igualar en frío una apertura de 2.5BB','Bote de 4BB + 2.5BB = 6.5BB','2.5 / 6.5 ≈ 38.5%','Equilibrio sin más apuestas ni comisión','Un jugador detrás todavía puede subir.']:null
  }[key];
  if(maths)maths.slice(1).forEach((text,i)=>{plan.beats[maths[0]+i].text=text;});
  if(cards)cards.forEach((text,i)=>{
    if(!plan.beats[i+1])throw Error('Check narration timing for '+key);
    plan.beats[i+1].text=text;
  });
  // Keep each distractor identifiable even if playback resumes mid-choice.
  const question=plan.beats.findIndex(b=>b.text===(es?'Elige una opción':'Choose an option'));
  if(question>=0)plan.beats.slice(question+1).forEach((beat,i)=>{
    beat.text=(es?'Opción ':'Option ')+String.fromCharCode(65+i)+' · '+beat.text;
  });
  return plan;
}
