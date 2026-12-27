import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { face } from './filmPlan.mjs';

const tau = Math.PI * 2;
function crest() {
  const path = new T.Shape();
  path.moveTo(0, 1);
  path.bezierCurveTo(-.24,.61,-.91,.23,-.91,-.21);
  path.bezierCurveTo(-.91,-.74,-.29,-.84,-.09,-.39);
  path.quadraticCurveTo(-.1,-.72,-.41,-.91);
  path.lineTo(.41,-.91);
  path.quadraticCurveTo(.1,-.72,.09,-.39);
  path.bezierCurveTo(.29,-.84,.91,-.74,.91,-.21);
  path.bezierCurveTo(.91,.23,.24,.61,0,1);
  return new T.ExtrudeGeometry(path,{ depth:.13, bevelSegments:5, bevelThickness:.055, bevelSize:.035, curveSegments:28 });
}

function studioTexture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  draw(canvas.getContext('2d'));
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// The audio clock drives every transform, including the particles. Scrubbing
// backwards reconstructs the same frame without integrating a physics loop.
export async function studio(canvas, plan, backdrop, signal, director) {
  const loader = new T.TextureLoader();
  const codes = director?.codes ?? [...new Set(plan.beats.flatMap(beat => beat.cards))];
  const images = await Promise.allSettled([backdrop, ...codes.map(face)].map(path => loader.loadAsync(path)));
  const textures = images.map(item => item.value);
  const resources = new Set(textures.filter(Boolean));
  const own = resource => { resources.add(resource); return resource; };
  const dispose = () => { for (const item of resources) item.dispose(); resources.clear(); };
  if (signal.aborted || textures.some(t => !t)) {
    dispose();
    throw Error('Scene unavailable');
  }
  signal.addEventListener('abort', dispose, { once:true });
  for (const t of textures) { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; }
  const renderer = own(new T.WebGLRenderer({ canvas, antialias:true, alpha:false, powerPreference:'high-performance' }));
  renderer.setSize(1920,1080,false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(34,16/9,.1,55);
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  world.environment = own(pmrem.fromScene(room,.025)).texture;
  room.dispose();
  pmrem.dispose();
  const mesh = (parent, geometry, material, z=0) => {
    const object = new T.Mesh(own(geometry),own(material));
    object.position.z = z;
    parent.add(object);
    return object;
  };
  const metal = (color, roughness=.19) => own(new T.MeshStandardMaterial({ color, metalness:.96, roughness }));
  const silver = metal(0xe4f4ff);
  const gold = metal(0xffb65a,.23);
  const enamel = own(new T.MeshPhysicalMaterial({ color:0x06235e, metalness:.56, roughness:.3, clearcoat:1 }));
  const background = mesh(world,new T.PlaneGeometry(32,18),
    new T.MeshBasicMaterial({ map:textures[0], color:0x506994 }),-16);
  const key = new T.PointLight(0xffdfae,110);
  const edge = new T.PointLight(0x308aff,175);
  edge.position.set(-4,1,2);
  world.add(key,edge);
  const hero = new T.Group();
  world.add(hero);
  const disc = mesh(hero,new T.CylinderGeometry(1.4,1.4,.29,128),enamel);
  disc.rotation.x = Math.PI/2;
  for (const [radius, width, z, material] of [[1.38,.041,.13,silver],[1.38,.041,-.13,silver],
    [1.11,.022,.15,gold],[1.04,.008,.15,silver],[1.32,.009,.15,silver]]) {
    mesh(hero,new T.TorusGeometry(radius,width,12,144), material,z);
  }
  const inset = new T.InstancedMesh(own(new T.BoxGeometry(.105,.13,.32)),silver,48);
  const stamp = new T.Object3D();
  for (let i=0;i<48;i++) {
    const a = i*tau/48;
    stamp.position.set(1.244*Math.cos(a),1.244*Math.sin(a),0);
    stamp.rotation.z = a;
    stamp.scale.y = i%4===0 ? 2.15 : .24;
    stamp.updateMatrix();
    inset.setMatrixAt(i,stamp.matrix);
  }
  hero.add(own(inset));
  const symbol = own(crest());
  const spade = new T.Mesh(symbol,[gold,silver]);
  spade.position.z = .175;
  hero.add(spade);
  const reverse = spade.clone();
  reverse.position.z = -.175;
  reverse.rotation.y = Math.PI;
  reverse.scale.setScalar(.9);
  hero.add(reverse);
  spade.scale.setScalar(.87);
  const glass = own(new T.MeshPhysicalMaterial({ color:0x183874,metalness:.83,roughness:.09,flatShading:true,clearcoat:1 }));
  const gem = mesh(hero,new T.OctahedronGeometry(.47,0),glass,.34);
  gem.scale.set(.96,1.16,.43);
  const lights = own(studioTexture(ctx => {
    const g = ctx.createRadialGradient(256,256,0,256,256,256);
    for (const [p,c] of [[0,'#fff'],[.04,'#ffefcf'],[.2,'#ffae5566'],[1,'#f8941100']]) g.addColorStop(p,c);
    ctx.fillStyle=g; ctx.fillRect(0,0,512,512);
  }));
  const glint = new T.Sprite(own(new T.SpriteMaterial({map:lights,blending:T.AdditiveBlending,depthWrite:false})));
  hero.add(glint);
  const arcs = new T.Group();
  world.add(arcs);
  for (let k=0;k<5;k++) {
    const points = [];
    for(let j=0;j<=96;j++) {
      const a = j*.048;
      const r = 1.9 + .19*a + k*.039;
      points.push(new T.Vector3(r*Math.cos(a), r*Math.sin(a), -.5-a*.32));
    }
    mesh(arcs,new T.TubeGeometry(new T.CatmullRomCurve3(points),96,k===2?.014:.005,6,false),k===2?silver:gold);
  }
  const sparks = new T.BufferGeometry();
  const dust = [];
  for(let i=1;i<=380;i++){
    const angle = i*2.39996;
    const r = 2.1+(i*1.317%5);
    dust.push(Math.cos(angle)*r,Math.sin(angle)*r,(i*.317%7)-5);
  }
  sparks.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  const bokeh = new T.Points(own(sparks),own(new T.PointsMaterial({
    size:.37, map:lights, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
  })));
  world.add(bokeh);
  const shards = new T.InstancedMesh(own(new T.OctahedronGeometry(1)),gold,168);
  world.add(own(shards));
  // A second depth layer of tumbling, milled ceramic chips. One draw call
  // for all bodies and one for their segmented rims.
  const stackLimit = Math.max(0,...plan.beats.map(beat => beat.count || 0));
  const countChips = Math.max(18,stackLimit);
  const stackColours = {1:0xf4f6ff,5:0xaf1625,25:0x047755,100:0x0c0c14};
  const bodies = new T.InstancedMesh(own(new T.CylinderGeometry(.47,.47,.106,64)),own(new T.MeshPhysicalMaterial({roughness:.34,clearcoat:.55})),countChips);
  const inserts = new T.InstancedMesh(own(new T.BoxGeometry(.084,.111,.13)),silver,countChips*12);
  const rims = new T.InstancedMesh(own(new T.TorusGeometry(.335,.012,6,64)),gold,countChips*2);
  world.add(own(bodies),own(inserts),own(rims));
  const chip = new T.Object3D();
  const local = new T.Matrix4();
  const combined = new T.Matrix4();
  const cards = codes.map((code,i) => {
    const model = new T.Group();
    world.add(model);
    mesh(model,new RoundedBoxGeometry(1,1.42,.043,3,.035),silver);
    mesh(model,new T.PlaneGeometry(.98,1.4),new T.MeshBasicMaterial({map:textures[i+1],alphaTest:.5,toneMapped:false}),.023);
    return model;
  });
  // Heavy cut crystal, a polished gold fillet and two curved, illuminated
  // trails. Every flare has a world position so it passes behind the card.
  const amber=own(new T.MeshPhysicalMaterial({
    color:0xffbb59,roughness:.14,metalness:.86,clearcoat:1,flatShading:true
  }));
  const crystal=new T.InstancedMesh(own(new T.IcosahedronGeometry(.078)),amber,36);
  for(let i=0;i<36;i++){
    const angle=tau*i/36;
    stamp.position.set(1.21*Math.cos(angle),1.21*Math.sin(angle),.185);
    stamp.rotation.set(.5,angle,angle);
    stamp.scale.set(.75,1.15,.77);
    stamp.updateMatrix();
    crystal.setMatrixAt(i,stamp.matrix);
  }
  hero.add(own(crystal));
  const streaks=new T.Group();
  world.add(streaks);
  const filaments=own(new T.MeshBasicMaterial({color:0xffca81,transparent:true,opacity:.58,blending:T.AdditiveBlending,depthWrite:false}));
  const motes=[];
  for(let k=0;k<3;k++){
    const curve=[];
    for(let i=0;i<=96;i++){
      const a=k*2.094+i*.048;
      const r=1.54+(i/96)**2*4.25;
      curve.push(new T.Vector3(r*Math.cos(a),r*Math.sin(a),.09-i*.031));
    }
    mesh(streaks,new T.TubeGeometry(new T.CatmullRomCurve3(curve),96,.006,5,false),filaments);
    for(let i=0;i<200;i++){
      const pt=curve[(i*37)%97];
      motes.push(pt.x+.14*Math.cos(i*5),pt.y+.09*Math.sin(i*7),pt.z+.1*Math.sin(i));
    }
  }
  const flecks=own(new T.BufferGeometry());
  flecks.setAttribute('position',new T.Float32BufferAttribute(motes,3));
  streaks.add(new T.Points(flecks,own(new T.PointsMaterial({size:.31,map:lights,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))));
  const flash=new T.Sprite(own(new T.SpriteMaterial({map:lights,transparent:true,depthWrite:false,blending:T.AdditiveBlending})));
  world.add(flash);
  const glow=flash.clone();
  glow.material=own(flash.material.clone());
  world.add(glow);
  const marker=new T.Group();
  world.add(marker);
  mesh(marker,new T.TorusGeometry(.438,.021,8,72),gold);
  mesh(marker,new T.TorusGeometry(.456,.007,8,72),filaments);
  const spot=glint.clone();
  marker.add(spot);
  spot.scale.setScalar(.32);
  const pad=new T.Group();
  world.add(pad);
  const felt=own(studioTexture(ctx=>{
    ctx.fillStyle='#043051';
    ctx.fillRect(0,0,512,512);
    for(let i=0;i<512;i+=3){
      ctx.fillStyle=i%2?'#0d4466':'#092e4c';
      ctx.fillRect(i,0,1,512);
      ctx.fillRect(0,i,512,1);
    }
  }));
  if(!director && plan.seats){
    mesh(pad,new T.CylinderGeometry(1.45,1.45,.31,96),enamel).rotation.x=Math.PI/2;
    mesh(pad,new T.CircleGeometry(1.35,96),new T.MeshStandardMaterial({map:felt,roughness:1}),.16);
    mesh(pad,new T.TorusGeometry(1.4,.063,12,96),silver,.17);
    mesh(pad,new T.TorusGeometry(.8,.008,8,96),gold,.17);
    plan.seats.forEach((seat,i)=>{
      const a=Math.PI/2-i*tau/plan.seats.length;
      const lit=plan.active.includes(seat);
      const puck=mesh(pad,new T.CylinderGeometry(.293,.293,.12,64),lit?gold:silver,.236);
      puck.rotation.x=Math.PI/2;
      puck.position.x=1.13*Math.cos(a);
      puck.position.y=1.13*Math.sin(a);
      const tag=own(studioTexture(ctx=>{
        ctx.fillStyle=lit?'#0759c4':'#091933';
        ctx.fillRect(0,0,512,512);
        ctx.fillStyle='#fff';
        ctx.textAlign='center';
        ctx.font='bold 168px Arial';
        ctx.fillText(seat,256,316,455);
      }));
      const badge=mesh(pad,new T.CircleGeometry(.266,64),new T.MeshBasicMaterial({map:tag,toneMapped:false}),.3);
      badge.position.x=puck.position.x;
      badge.position.y=puck.position.y;
    });
  }
  const accent = new T.PointLight(0xffc581,32);
  world.add(accent);
  // Each raised key represents one class, with ranks ordered high to low.
  // Build the legends once so a camera move never redraws 169 labels.
  const grid=new T.Group();
  world.add(grid);
  const cells=[];
  if(!director && plan.matrix){
    const ranks='AKQJT98765432';
    const board=mesh(grid,new RoundedBoxGeometry(3.44,3.44,.12,3,.06),silver,-.1);
    board.rotation.z=0;
    const keyShape=own(new RoundedBoxGeometry(.246,.246,.096,1,.012));
    const faceShape=own(new T.PlaneGeometry(.224,.224));
    const blue=own(new T.MeshStandardMaterial({color:0x146bd2,metalness:.7,roughness:.2,emissive:0x169fff,emissiveIntensity:2}));
    const legend=document.createElement('canvas');
    legend.width=legend.height=1664;
    const ink=legend.getContext('2d');
    ink.textAlign='center';
    ink.textBaseline='middle';
    ink.font='bold 51px Arial';
    const atlas=own(new T.CanvasTexture(legend));
    atlas.colorSpace=T.SRGBColorSpace;
    atlas.anisotropy=4;
    const label=own(new T.MeshBasicMaterial({map:atlas,toneMapped:false}));
    for(let r=0;r<13;r++)for(let col=0;col<13;col++){
      const value=ranks[Math.min(r,col)]+ranks[Math.max(r,col)]+(r===col?'':r<col?'s':'o');
      ink.fillStyle=r===col?'#dceeff':r<col?'#125bb1':'#0b1d37';
      ink.fillRect(col*128,r*128,128,128);
      ink.fillStyle=r===col?'#051d3f':'#ffffff';
      ink.fillText(value,col*128+64,r*128+67,120);
      const key=mesh(grid,keyShape,enamel);
      key.position.set((col-6)*.253,(6-r)*.253,0);
      const geo=faceShape.clone();
      const uv=geo.getAttribute('uv');
      for(let j=0;j<uv.count;j++)uv.setXY(j,(col+uv.getX(j))/13,(12-r+uv.getY(j))/13);
      mesh(key,geo,label,.05);
      cells.push({key,value,r,col,blue});
    }
    atlas.needsUpdate=true;
  }
  let cue;
  let matches=[];
  const placeChart=(beat,t,age,reduced)=>{
    grid.visible=!!plan.matrix&&!beat.cards.length;
    if(!grid.visible)return;
    hero.visible=false;
    pad.visible=false;
    grid.position.set(-2.01,.09,.05);
    grid.rotation.set(-.09+.046*Math.sin(t),.15*Math.cos(t*.7),.018*Math.sin(t));
    if(cue!==beat){
      cue=beat;
      const hands=new Set(beat.text.match(/\b[AKQJT2-9]{2}[so]?\b/g)||[]);
      const pair=/diagonal|pares|pairs/i.test(beat.text);
      const low=/offsuit|below|debajo/i.test(beat.text);
      const high=/suited|above|encima/i.test(beat.text);
      matches=cells.map(({value,r,col})=>hands.size?hands.has(value):
        (low&&r>col)||(high&&r<col)||(pair&&!low&&!high&&r===col));
    }
    cells.forEach(({key,r,col,blue},i)=>{
      const dt=reduced?2:Math.max(0,age-(r+col)*.018);
      key.position.z=matches[i]?.09*(1-Math.exp(-dt*6)*Math.cos(11*dt)):0;
      key.material=matches[i]?blue:enamel;
    });
  };
  const stage=director?.mount({world,own,camera,hero,background,key,edge,flash,glow,arcs,streaks,
    bokeh,shards,bodies,inserts,rims,marker,cards,lights,symbol,gold,silver});
  const seed = plan.seed % 997 / 997;
  return (time, reduced) => {
    const t = reduced || time === 0 ? 3 : time;
    const index = Math.max(0,plan.beats.findLastIndex(b => b.start <= time));
    const beat = plan.beats[index];
    const enter = Math.exp(-t*3.2);
    const focus = beat.cards.length > 0;
    const phase = seed*tau + t*.44;
    camera.position.set(.34*Math.sin(phase),.23*Math.cos(phase),8.3+.32*Math.cos(phase)-2*enter);
    camera.lookAt(0,0,0);
    background.position.x = .6*Math.sin(phase);
    key.position.set(3*Math.cos(phase*2),3,3.4);
    hero.position.set((focus ? 0 : -2.22)*(1-enter),.18,focus ? -4+enter*6 : 0);
    hero.rotation.set(.18*Math.sin(phase),.42*Math.cos(phase)+enter*5,.13*Math.sin(phase*.65));
    hero.scale.setScalar(focus ? 1.65 : 1.05);
    arcs.position.copy(hero.position);
    arcs.rotation.set(.4+.18*Math.sin(phase),.6,phase+enter*4);
    bokeh.rotation.z = phase*.23+enter;
    gem.rotation.z = phase;
    glint.position.set(1.37*Math.cos(phase),1.37*Math.sin(phase),.32);
    glint.scale.setScalar(.67+.45*Math.cos(phase*3));
    for (let i=0;i<shards.count;i++) {
      const u = (i*.618034+seed)%1;
      const speed = (i*.75487766+seed)%1;
      const a = tau*u + .14*t*(speed+.4) + enter*2;
      const radius = (3.4+speed*4)*(1-enter);
      const z = (i%13)*.78-6+enter*2;
      stamp.position.set(radius*Math.cos(a),radius*.76*Math.sin(a),z);
      stamp.rotation.set(i+t,i*.67+t*speed,i+a);
      const size = (.018+.067*speed)*(.65+enter*3);
      stamp.scale.set(size,size*2.5,size*.55);
      stamp.updateMatrix();
      shards.setMatrixAt(i,stamp.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
    const stack = beat.count || 0;
    bodies.count = stack || 18;
    inserts.count = bodies.count*12;
    rims.count = bodies.count*2;
    const age = Math.max(0,time-beat.start);
    const rush = reduced ? 0 : Math.exp(-age*3.6);
    const angle = phase+seed*3;
    const stacked = !!beat.count;
    pad.visible = !director && !!plan.seats && !focus && !stacked;
    pad.position.set(-2,.12,.18);
    pad.rotation.set(-.38+.17*Math.cos(phase),.19*Math.cos(angle),.04*Math.sin(angle));
    hero.visible = !stacked && !pad.visible;
    const pulse = reduced ? 0 : Math.exp(-t*1.74);
    streaks.position.copy(hero.position);
    streaks.rotation.set(.52*Math.cos(angle),.55*Math.sin(phase),phase*.6-pulse*5);
    streaks.scale.setScalar(.94+1.3*pulse+.05*Math.cos(phase));
    flash.position.set(hero.position.x+1.39*Math.cos(angle),hero.position.y+1.39*Math.sin(angle),.49);
    flash.scale.set(6.3,.31,1);
    flash.material.opacity=stacked||pad.visible?0:.25+.68*Math.max(0,Math.sin(angle*2));
    glow.position.set(hero.position.x,hero.position.y,hero.position.z-.6);
    glow.scale.setScalar(12+7*pulse);
    glow.material.opacity=.41+pulse*.56;
    accent.position.set(hero.position.x+.94*Math.cos(angle*1.5),1.7*Math.sin(angle),1.32);
    marker.visible=false;
    if(!focus && hero.visible){
      hero.rotation.y+=rush*.74*(index%2?1:-1);
      hero.scale.setScalar(1.06+.09*Math.sin(angle)+.16*rush);
    }
    const macro=plan.corner && beat.cards.length===1 && /\b(rank|suit|corner|esquina|valor|palo)\b/i.test(beat.text);
    const suit=!/rank|valor/i.test(beat.text) && /\b(suit|palo)\b/i.test(beat.text);

    const clay = new T.Color(stack ? stackColours[beat.denomination] : 0x06235e);
    for (let j=0;j<bodies.count;j++) {
      bodies.setColorAt(j,clay);
      const u = (j*.618+seed)%1;
      const a = tau*j/countChips + phase*.31 + enter*2;
      const z = -4.5 + u*7;
      const r = (1-enter)*(.44+.12*u)*(8.3-z);
      chip.position.set(r*Math.cos(a)*1.16,r*Math.sin(a)*.79,z);
      chip.rotation.set(t*.69+5*j,phase+j*2,.53*t+j);
      chip.scale.setScalar(.51+.85*u);
      if (stack) {
        const drop = reduced ? 0 : Math.exp(-9*Math.max(0,time-beat.start-j*.045));
        const scale = Math.min(2.35, 3.3/(.11*stack+.68));
        const y = (j-(stack-1)*.5)*.112*scale;
        chip.scale.setScalar(scale);
        chip.rotation.set(.39,phase+j*.11,drop*.36);
        chip.position.set(-2.13,y*.925+drop*4.5,y*.38);
      }
      chip.updateMatrix();
      bodies.setMatrixAt(j,chip.matrix);
      for(let k=0;k<12;k++) {
        const angle=k*tau/12;
        local.makeRotationY(-angle).setPosition(.43*Math.cos(angle),0,.43*Math.sin(angle));
        inserts.setMatrixAt(j*12+k,combined.multiplyMatrices(chip.matrix,local));
      }
      for(let k=0;k<2;k++) {
        local.makeRotationX(Math.PI/2).setPosition(0,k ? .052 : -.052,0);
        rims.setMatrixAt(2*j+k,combined.multiplyMatrices(chip.matrix,local));
      }
    }
    bodies.instanceColor.needsUpdate=true;
    for(const group of [bodies,inserts,rims]) {
      group.frustumCulled=false;
      group.instanceMatrix.needsUpdate=true;
    }
    const count = beat.cards.length;
    const scale = Math.min(1.78,7.1/count);
    cards.forEach((card,i) => {
      const slot = beat.cards.indexOf(codes[i]);
      card.visible = slot>=0;
      if (!card.visible) return;
      const centered = slot-(count-1)/2;
      let first = index;
      while (first > 0 && plan.beats[first-1].cards[slot] === codes[i]) first--;
      const arrival = plan.beats[first].start;
      const flip = reduced || time === 0 ? 0 : Math.exp(-5*Math.max(0,time-Math.max(.44,arrival)-slot*.055));
      card.scale.setScalar(macro?2.24:scale);
      card.position.set(1.055*scale*centered,.12+flip*3.8,.22-Math.abs(centered)*.06);
      card.rotation.set(-.06,flip*1.5-centered*.044,-centered*.02+flip*.3);
      if(macro){
        card.position.set(.36,-.09, .84);
        card.rotation.set(-.04,.08*Math.sin(angle),-.05);
        marker.visible=true;
        marker.position.set(suit?-.29:-.27,suit?.10:.44,.036).multiplyScalar(2.24).applyEuler(card.rotation).add(card.position);
        marker.rotation.copy(card.rotation);
        marker.scale.setScalar(suit?.84:1);
        spot.position.set(.44*Math.cos(angle*3),.44*Math.sin(angle*3),.02);
      }else if(count===1){
        card.rotation.y+=.24*Math.cos(angle);
        card.rotation.z+=.115*Math.sin(angle);
        card.position.z+=.32*Math.sin(angle)+.28*rush;
      }
    });
    if(!director && plan.matrix)placeChart(beat,t,age,reduced);
    stage?.(time);
    renderer.render(world,camera);
    return beat;
  };
}
