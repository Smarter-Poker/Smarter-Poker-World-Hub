import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The dial is a physical prop. Each applied index, crown, pivot and
// hand has its own depth, so the light travels across the cut edges.
export function instrument(world,own,silver,gold,dark,mode){
  const compass=mode==='compass';
  const group=new T.Group();
  world.add(group);
  const tau=Math.PI*2;
  const ice=own(new T.MeshStandardMaterial({color:0x91e4ff,emissive:0x328ec1,metalness:.3,roughness:.22}));
  const enamel=own(new T.MeshPhysicalMaterial({color:0x03132b,clearcoat:.12,roughness:.71,metalness:.78}));
  const metal=own(new T.MeshPhysicalMaterial({color:0x7891af,metalness:.96,roughness:.18,clearcoat:.75}));
  const mesh=(parent,g,m,x,y,z)=>{
    const part=new T.Mesh(g,m);
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  };
  const ring=(r,w,z,m)=>mesh(group,own(new T.TorusGeometry(r,w,16,160)),m,0,0,z);
  const disk=(r,h,z,m)=>{
    const part=mesh(group,own(new T.CylinderGeometry(r,r,h,128)),m,0,0,z);
    part.rotation.x=Math.PI/2;
    return part;
  };
  disk(1.56,.38,-.15,metal);
  disk(1.53,.085,.06,enamel);
  ring(1.56,.052,.075,silver);
  ring(1.46,.043,.105,metal);
  ring(1.393,.013,.112,gold);
  ring(1.04,.009,.118,silver);
  for(let i=0;i<9;i++)ring(.56+.05*i,.005,.109,metal);
  const major=own(new RoundedBoxGeometry(.052,.19,.04,3,.012));
  const minor=own(new T.BoxGeometry(.014,.082,.024));
  const knurl=own(new T.BoxGeometry(.024,.039,.27));
  for(let i=0;i<180;i++){
    const a=i*tau/180;
    const radial=(g,r,z,m)=>{
      const part=mesh(group,g,m,Math.sin(a)*r,Math.cos(a)*r,z);
      part.rotation.z=-a;
    };
    radial(knurl,1.56,-.13,i%2?silver:metal);
    if(i%3===0)radial(i%15?minor:major,i%15?1.31:1.25,.146,i%15?silver:ice);
  }
  const crown=mesh(group,own(new T.CylinderGeometry(.17,.17,.26,32)),silver,0,1.68,-.1);
  for(let i=-2;i<=2;i++){
    const groove=ring(.17,.012,-.1,metal);
    groove.position.y=crown.position.y+i*.044;
    groove.rotation.x=Math.PI/2;
  }
  if(compass){
    const loop=ring(.3,.053,-.1,gold);loop.position.y=2.02;
  }else{
    const lug=own(new T.CylinderGeometry(.114,.147,.245,32));
    for(const d of [-1,1])mesh(group,lug,metal,d*1.17,1.17,-.12).rotation.z=-d*Math.PI/4;
  }
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#e5f5ff';
  ctx.font='bold 68px Arial';
  ctx.strokeStyle='#021126';ctx.lineWidth=14;ctx.lineJoin='round';
  const words=compass?['TIME','LOSS','COST']:['60','15','30','45'];
  words.forEach((s,j)=>{
    const a=j*tau/words.length;
    ctx.strokeText(s,512+320*Math.sin(a),512-320*Math.cos(a),216);
    ctx.fillText(s,512+320*Math.sin(a),512-320*Math.cos(a),216);
  });
  const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
  mesh(group,own(new T.PlaneGeometry(2.74,2.74)),own(new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})),0,0,.172);
  const pointer=new T.Group();group.add(pointer);
  mesh(pointer,own(new RoundedBoxGeometry(.066,1.51,.049,3,.019)),gold,0,.45,.215);
  mesh(pointer,own(new T.ConeGeometry(.102,.26,4)),ice,0,1.14,.229);
  const counter=new T.Group();group.add(counter);
  mesh(counter,own(new RoundedBoxGeometry(.079,.78,.061,3,.02)),silver,0,.285,.27);
  counter.visible=!compass;
  disk(.118,.091,.304,metal);disk(.065,.04,.368,ice);
  return (time,burst,i,p)=>{
    const t=i+p;
    const ease=x=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
    group.position.set(.18*Math.sin(.59*time),compass?.16:.34,.08);
    group.rotation.set(-.21+.13*Math.cos(.51*time),.36*Math.sin(.42*time)-.76*(1-burst),-.06*Math.sin(.75*time));
    group.scale.setScalar(burst*(compass?.91:1.03));
    pointer.rotation.z=compass?tau/3*(1-ease((t-3)*3)-ease((t-3.4)*3)):-tau*ease((t-1)/3.4);
    counter.rotation.z=-tau*Math.floor(4*time)/240;
    if(!compass&&i>=4)counter.rotation.z=-tau/2;
  };
}
