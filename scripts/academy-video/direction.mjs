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
    pot:(i,p)=>[0,.08,i<3?1.18:.7],place:(c,i)=>i<3?null:i<5?row(queen,c,1,-.58):table(c,true)},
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
    hands:(i,p)=>[1,i===0?1:i===1?1-ease(p*1.7):0,1],pot:i=>[0,-.28,i===0?.45:.68]},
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
  const tracks=cuts.map(([at,layout,high=''])=>({at,groups:layout.split('/').map(s=>s.match(/../g)),high:high.match(/../g)||[]}));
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
const names=[
 montage('ace-king-suffix',[.2,.12,-.87],[0,'KhQh'],[1,'AsKd'],[2,'AsKs'],[2.5,'AsKd'],[3,'AsAh'],[4,'KhQh']),
 montage('high-rank-first',[-.28,.13,.73],[0,'QsJd'],[4,'QsJs'],[4.47,'QsJd'],[5,'JsJd'],[6,'QsJd','Qs']),
 montage('four-suited-combos',[.26,.07,-.67],[0,'KsTs'],[1.56,'AhTc'],[2,'KsTs'],[4,'AsKs'],[7.25,'AhKh'],[7.5,'AdKd'],[7.75,'AcKc']),
 montage('snowmen-ducks',[-.28,.1,.86],[0,'QsJd'],[3.62,'QsJs'],[4,'JsJh'],[4.36,'8h8c'],[4.68,'2s2c'],[7,'8h8c'],[7.68,'2s2c'],[8,'AcKc'],[9.37,'AsKh']),
 exhibit('missing-nine',[.28,.12,-.89],[0,'TsJhQcKdAs'],[2,'KhQh'],[3,'8h7h'],[4,'Td8d']),
 exhibit('nuts-can-change',[-.2,.09,.77],[0,'As8c3d/AhAc','AsAhAc'],[2,'As8c3d3s/3h3c','3d3s3h3c']),
 exhibit('over-the-board',[.24,.13,-.82],[0,'Qd8s3h/AhQc','QdQcAh'],[2,'Jc7d2h/QsQc','QsQc']),
 montage('rockets-to-hammer',[-.31,.13,.79],[0,'AsAd'],[2.23,'KcKh'],[2.38,'QsQh'],[2.51,'AcKs'],[2.64,'7d2c']),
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

export function direction(topic,index){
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
