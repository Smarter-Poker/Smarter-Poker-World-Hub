import {instrument} from './instrument.mjs';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as T from 'three';
import {blocking} from './direction.mjs';

// Offline stage. The gilt shell splits into individually rotating facets.
// Keep the entire debris field behind the plane of the lesson cards.
export function lightStage(shot,beats,duration){
  shot=shot.forBeats?.(beats.length)??shot;
  const {codes,frame}=blocking(shot,beats,duration);
  return {codes, mount({world,own,camera,hero,background,key,edge,flash,glow,arcs,streaks,
    bokeh,shards,bodies,inserts,rims,marker,cards,lights,symbol,gold,silver}){
    const [truck,tilt,spin]=shot.lens;
    const dark=own(new T.MeshPhysicalMaterial({color:0x10264b,metalness:.87,roughness:.12,clearcoat:1}));
    const seal=new T.Mesh(symbol,[dark,gold]);
    world.add(seal);
    const core=new T.Mesh(own(new T.OctahedronGeometry(.8)),own(new T.MeshPhysicalMaterial({
      color:0xe0a752,metalness:.94,roughness:.135,flatShading:true,clearcoat:1
    })));
    seal.add(core);
    core.position.z=.18;
    core.scale.set(.7,.67,.27);
    const halo=new T.Sprite(own(new T.SpriteMaterial({map:lights,blending:T.AdditiveBlending,depthWrite:false})));
    world.add(halo);
    const shell=new T.Group();
    world.add(shell);
    const faces=[];
    // Triangulate the spade silhouette itself, using a raised centre ridge.
    const border=symbol.parameters.shapes.extractPoints(8).shape;
    const centre=new T.Vector3(0,-.13,.48);
    for(let j=0;j<border.length-1;j++){
      const a=border[j],b=border[j+1];
      const outer=new T.Vector3(a.x,a.y,.15),next=new T.Vector3(b.x,b.y,.15);
      const pivot=centre.clone().add(outer).add(next).divideScalar(3);
      const geometry=own(new T.BufferGeometry().setFromPoints([centre.clone().sub(pivot),outer.sub(pivot),next.sub(pivot)]));
      geometry.computeVertexNormals();
      const material=own((j%6===0?silver:j%4===0?dark:gold).clone());
      material.side=T.DoubleSide;
      const face=new T.Mesh(geometry,material);
      shell.add(face);
      faces.push({face,pivot,angle:Math.atan2(a.y,a.x),speed:1+(j*17%19)/18});
    }
    const shadow=own(new T.SpriteMaterial({map:lights,color:0x000000,transparent:true,opacity:.53,depthWrite:false}));
    const shadows=cards.map(()=>{
      const sprite=new T.Sprite(shadow);world.add(sprite);return sprite;
    });
    background.material.color.setHex(0x201a20);
    world.background=new T.Color(0x060408);
    edge.color.setHex(0xffb05d);
    const sweep=new T.PointLight(0xffdb94,110);
    world.add(sweep);
    // Product photography setup for the expected-value sequence. Each card
    // is mounted on a recessed enamel back with a milled steel perimeter.
    const macro=shot.optics;
    if(cards.length){
      background.material.color.setHex(0x102447);
      edge.color.setHex(0x6ebfff);
      sweep.color.setHex(0x99ccff);
      const billet=own(new RoundedBoxGeometry(1.054,1.481,.102,5,.046));
      const inset=own(new RoundedBoxGeometry(1.026,1.446,.075,4,.028));
      for(const card of cards){
        const lip=new T.Mesh(billet,silver);
        lip.position.z=-.084;
        const recess=new T.Mesh(inset,dark);
        recess.position.z=-.031;
        card.add(lip,recess);
      }
    }
    // Optical cutaway. Deep concentric tracks and edge-lit crystal facets
    // surround a clear projection area for the deal, chart or action.
    const ring=new T.Group();
    // Sightlines stay open down the middle for dense boards. Isolated
    // objects get a closer, tilted rim and a moving highlight behind them.
    const detail=shot.guard||shot.discard||codes.length===1;
    const banking=shot.chart||shot.rack?-.28:detail?.52:.26;
    const phase=spin*Math.atan2(tilt,truck);
    const trim=shot.rack?0x3794cc:shot.chart?0x1c76eb:0x59baff;
    world.add(ring);
    const blue=own(new T.MeshPhysicalMaterial({color:0x0a377d,metalness:.82,roughness:.19,clearcoat:1}));
    const fire=own(new T.MeshBasicMaterial({color:trim,toneMapped:false}));
    const ribs=own(new T.InstancedMesh(own(new RoundedBoxGeometry(1,1,1,2,.07)),blue,168));
    const cuts=own(new T.InstancedMesh(own(new T.OctahedronGeometry(1)),silver,112));
    const ticks=own(new T.InstancedMesh(own(new T.BoxGeometry(1,1,1)),fire,168));
    const dummy=new T.Object3D();
    ring.add(ribs,cuts,ticks);
    for(let n=0;n<168;n++){
      const a=n*Math.PI/84;
      const length=1.1+.85*Math.sin(n*12.2)+.32*Math.cos(n*.24);
      dummy.rotation.set(0,.23*Math.sin(n*.5),a);
      dummy.position.set(6.36*Math.cos(a),6.36*Math.sin(a),.6*Math.cos(n*.29));
      dummy.scale.set(2.9+length,.204,.31);
      dummy.updateMatrix();
      ribs.setMatrixAt(n,dummy.matrix);
      dummy.position.set(4.38*Math.cos(a),4.38*Math.sin(a),.86);
      dummy.scale.set(n%7?.091:.36,.026,.017);
      dummy.updateMatrix();
      ticks.setMatrixAt(n,dummy.matrix);
      if(n<112){
        const angle=n*2.39996;
        const r=4.9+n*1.37%3;
        dummy.position.set(r*Math.cos(angle),r*Math.sin(angle),1.6+Math.sin(n*5.89));
        dummy.rotation.set(n*.73,n*.27,angle);
        dummy.scale.set(.06+(n%13)*.037,.033+(n%7)*.014,.13);
        dummy.updateMatrix();
        cuts.setMatrixAt(n,dummy.matrix);
      }
    }
    for(const [r,t,m] of [[4.09,.024,silver],[4.17,.008,fire],[4.67,.071,dark],[4.78,.019,silver],[5.15,.042,blue]]){
      const track=new T.Mesh(own(new T.TorusGeometry(r,t,10,192)),m);
      track.position.z=.75;
      ring.add(track);
    }
    const lamps=[];
    for(let k=0;k<6;k++){
      const spot=new T.Sprite(own(new T.SpriteMaterial({map:lights,color:k%3?0x1682ff:0xffb967,blending:T.AdditiveBlending,depthWrite:false})));
      const a=k*Math.PI/3+.18+phase;
      spot.position.set(4.46*Math.cos(a),4.46*Math.sin(a),1.7);
      spot.scale.set(5.1,3.5,1);
      ring.add(spot);lamps.push(spot);
    }
    const kick=new T.PointLight(0x147dff,68);
    world.add(kick);
    // Printed ink with a satin finish. Soft fill keeps suits legible.
    for(const card of cards){
      const face=card.children[1];
      const map=face.material.map;
      face.material=own(new T.MeshStandardMaterial({map,alphaTest:.5,roughness:.88,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.78,envMapIntensity:.12}));
    }

    const muck=[];
    if(shot.hands||shot.burn||shot.discard||shot.guard){
      const box=own(new RoundedBoxGeometry(.78,1.11,.043,3,.035));
      const inset=own(new RoundedBoxGeometry(.71,1.03,.035,3,.026));
      for(let j=0;j<6;j++){
        const back=new T.Mesh(box,silver);
        const panel=new T.Mesh(inset,dark);
        panel.position.z=.012;
        const logo=new T.Mesh(symbol,gold);
        logo.scale.setScalar(.235);
        logo.position.z=.04;
        back.add(panel,logo);
        world.add(back);
        muck.push(back);
      }
    }
    let weight;
    if(shot.guard){
      weight=new T.Mesh(own(new T.CylinderGeometry(.42,.42,.14,72)),gold);
      const face=new T.Mesh(own(new T.CircleGeometry(.37,72)),dark);
      face.rotation.x=-Math.PI/2;
      face.position.y=.071;
      const emblem=new T.Mesh(symbol,silver);
      emblem.scale.setScalar(.22);
      emblem.position.z=.014;
      face.add(emblem);
      weight.add(face);
      world.add(weight);
    }
    const pot=new T.Group();
    if(shot.pot){
      const body=own(new T.CylinderGeometry(.41,.41,.127,64));
      const band=own(new T.TorusGeometry(.372,.021,8,48));
      const spot=own(new T.BoxGeometry(.073,.13,.099));
      for(let j=0;j<15;j++){
        const column=j%3,height=Math.floor(j/3);
        const clay=new T.Mesh(body,column===1?gold:dark);
        const stripe=new T.Mesh(band,silver);
        stripe.rotation.x=Math.PI/2;
        stripe.position.y=.063;
        clay.add(stripe);
        for(let m=0;m<8;m++){
          const tab=new T.Mesh(spot,silver);
          tab.rotation.y=m*Math.PI/4;
          tab.position.set(.37*Math.sin(tab.rotation.y),0,.37*Math.cos(tab.rotation.y));
          clay.add(tab);
        }
        clay.position.set((column-1)*.85,height*.137-.28,column===1?.56:0);
        clay.rotation.y=j*.3;
        pot.add(clay);
      }
      world.add(pot);
    }
    const rig=new T.Group();
    world.add(rig);
    function medal(text,r){
      const node=new T.Group();
      const disk=new T.Mesh(own(new T.CylinderGeometry(r,r,.13,72)),silver);
      disk.rotation.x=Math.PI/2;
      node.add(disk);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=512;
      const c=canvas.getContext('2d');
      c.fillStyle='#051733';c.fillRect(0,0,512,512);
      c.fillStyle='#effaff';c.font='bold 186px Arial';c.textAlign='center';c.textBaseline='middle';
      c.fillText(text,256,270,428);
      const map=own(new T.CanvasTexture(canvas));
      map.colorSpace=T.SRGBColorSpace;
      const label=new T.Mesh(own(new T.CircleGeometry(.91*r,72)),own(new T.MeshBasicMaterial({map,toneMapped:false})));
      label.position.z=.072;
      const rim=new T.Mesh(own(new T.TorusGeometry(r,.033,10,72)),gold);
      rim.position.z=.05;
      node.add(label,rim);
      rig.add(node);
      return {node,rim};
    }
    const plates=new Map();
    if(shot.table){
      const cloth=new T.Mesh(own(new T.CylinderGeometry(1.68,1.68,.21,128)),dark);
      cloth.rotation.x=Math.PI/2;
      cloth.scale.set(1.71,1,1);
      cloth.position.set(0,.33,-.44);
      const rail=new T.Mesh(own(new T.TorusGeometry(1.64,.074,10,112)),silver);
      rail.scale.x=1.71;
      rail.position.set(0,.33,-.31);
      rig.add(cloth,rail);
      for(const label of ['BTN','SB','BB','UTG','HJ','CO','BTN / SB','UTG+1','UTG+2','LJ'])plates.set(label,medal(label,.445));
    }
    const banks=[],bankLabels=[];
    if(shot.wagers){
      for(let n=0;n<2;n++){
        const x=n?1.41:-1.41;
        const {node}=medal(shot.wagers(7,1)[n],.38);
        node.position.set(x,-.92,0);
        world.add(node);bankLabels.push(node);
        const chips=[];
        for(let j=0;j<8;j++){
          const chip=new T.Mesh(own(new T.CylinderGeometry(.64,.64,.179,64)),n?dark:gold);
          const ring=new T.Mesh(own(new T.TorusGeometry(.579,.024,8,64)),silver);
          ring.rotation.x=Math.PI/2;
          ring.position.y=.091;
          chip.add(ring);
          world.add(chip);
          chips.push(chip);
        }
        banks.push(chips);
      }
    }
    // Quantitative shots use a single linear scale across all the columns.
    // Each readout follows its physical column, clear of the subtitle area.
    let drawPlot;
    if(shot.plot){
      const frame=new T.Group();
      const glass=own(new T.MeshPhysicalMaterial({color:0x0b55bf,clearcoat:1,metalness:.46,roughness:.18}));
      const base=new T.Mesh(own(new RoundedBoxGeometry(5.2,.13,1,5,.06)),silver);
      frame.add(base);
      const peak=Math.max(...shot.plot.map(row=>row[1]));
      const width=5/shot.plot.length;
      const pillars=shot.plot.map(([legend,value,unit],j)=>{
        const column=new T.Group();
        column.position.x=width*(j-(shot.plot.length-1)/2);
        const core=new T.Mesh(own(new RoundedBoxGeometry(Math.min(.94,width*.66),1,.58,6,.08)),j%2?gold:glass);
        const cap=new T.Mesh(own(new RoundedBoxGeometry(Math.min(.98,width*.69),.081,.62,5,.038)),silver);
        const canvas=document.createElement('canvas');
        canvas.width=512;canvas.height=212;
        const c=canvas.getContext('2d');
        c.fillStyle='#081932';c.fillRect(0,0,512,212);
        c.strokeStyle='#92caff';c.lineWidth=7;c.strokeRect(0,0,512,212);
        c.textBaseline='middle';c.textAlign='center';
        c.fillStyle='#bbe3ff';c.font='bold 69px Arial';c.fillText(legend,256,56,484);
        c.fillStyle='white';c.font='bold 96px Arial';c.fillText(value+unit,256,146,484);
        const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
        const readout=new T.Mesh(own(new T.PlaneGeometry(width*.91,width*.37)),own(new T.MeshBasicMaterial({map,toneMapped:false})));
        column.add(core,cap,readout);frame.add(column);
        return (t)=>{
          const progress=Math.min(1,Math.max(0,(t-.48-j*.22)*1.2));
          const h=.001+1.88*value/peak*(1-(1-progress)**3);
          core.scale.y=h;core.position.y=.065+h/2;
          cap.position.y=h+.09;readout.position.set(0,h+.21+width*.19,.26);
        };
      });
      world.add(frame);
      drawPlot=(t,burst)=>{
        frame.scale.setScalar(burst);
        frame.position.y=-.96;
        frame.rotation.y=.17*Math.sin(t*.55);
        frame.rotation.x=.13;
        for(const place of pillars)place(t);
      };
    }
    let contactPlaque;
    if(shot.inscription){
      contactPlaque=new T.Group();
      const canvas=document.createElement('canvas');
      canvas.width=1536;canvas.height=512;
      const c=canvas.getContext('2d');
      const ink=c.createLinearGradient(0,0,0,512);
      ink.addColorStop(0,'#1d5285');ink.addColorStop(.47,'#071831');ink.addColorStop(1,'#112d4f');
      c.fillStyle=ink;c.fillRect(0,0,1536,512);
      c.textAlign='center';c.textBaseline='middle';
      shot.inscription.forEach((text,n)=>{
        c.fillStyle=n?'#aadeff':'#ffffff';
        c.font=n?'600 114px Arial':'bold 155px Arial';
        c.fillText(text,768,n?355:164,1450);
      });
      const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
      const face=new T.Mesh(own(new T.PlaneGeometry(4.8,1.6)),own(new T.MeshBasicMaterial({map,toneMapped:false})));
      face.position.z=.111;
      contactPlaque.add(new T.Mesh(own(new T.BoxGeometry(4.91,1.71,.22)),silver),face);
      contactPlaque.position.y=.4;world.add(contactPlaque);
    }
    function playTable(i,p,burst){
      if(contactPlaque){
        contactPlaque.visible=i>=(shot.inscriptionAt??0);
        contactPlaque.scale.setScalar(burst);
        contactPlaque.rotation.y=.2*Math.sin((i+p)*1.4);
        contactPlaque.rotation.x=.065*Math.cos(i+p);
      }
      const labels=shot.table?.(i,p,beats.length);
      rig.visible=!!labels;
      if(labels){
        for(const {node} of plates.values())node.visible=false;
        labels.labels.forEach((label,j)=>{
          const {node,rim}=plates.get(label);
          const a=Math.PI/2-(j+labels.turn)*2*Math.PI/labels.labels.length;
          const lit=labels.lit.includes(j);
          node.visible=true;
          node.position.set(2.25*Math.cos(a),.33+1.19*Math.sin(a),lit?.22:-.17);
          node.scale.setScalar((lit?1.18:.91)*(labels.labels.length>6?.79:1));
          rim.material=lit?gold:silver;
        });
        rig.scale.setScalar(burst);
      }
      const wager=shot.wagers?.(i,p);
      for(const label of bankLabels)label.visible=!!wager;
      if(!wager)return;
      for(let n=0;n<2;n++){
        const count=wager[2][n];
        bankLabels[n].scale.setScalar(burst);
        banks[n].forEach((chip,j)=>{
          chip.visible=j<count;
          chip.rotation.x=.42;
          chip.scale.setScalar(burst);
          chip.position.set(n?1.41:-1.41,.02+j*.211+Math.max(0,j+1-count)*2,j*.1);
        });
      }
      if(!shot.table)rig.visible=true;
    }
    const columns=[];
    if(shot.rack){
      const body=own(new T.CylinderGeometry(.52,.52,.099,64));
      const ring=own(new T.TorusGeometry(.478,.012,6,48));
      const line=own(new T.MeshStandardMaterial({color:0xe4f1ff,metalness:.54,roughness:.23}));
      const colors={0.5:0x358ac6,1:0xe1e5eb,2:0x154cab,5:0xbe1029,10:0x168884,25:0x007a50,100:0x10151e,500:0x147e91,1000:0x2345b8};
      const finishes=new Map();
      for(const [value,color] of Object.entries(colors)){
        finishes.set(+value,own(new T.MeshPhysicalMaterial({color,clearcoat:.5,roughness:.44})));
      }
      const markerBlock=own(new T.BoxGeometry(.088,.091,.071));
      const medallion=own(new T.CylinderGeometry(.34,.34,.01,48));
      const regular=beats.map((_,i)=>shot.rack(i));
      const layouts=shot.layouts??regular;
      const detailed=shot.stackTotals;
      const inlay= detailed&&own(new T.TorusGeometry(.349,.009,8,72));
      const bevel= detailed&&own(new T.TorusGeometry(.506,.015,8,72));
      for(let n=0;n<Math.max(...layouts.map(r=>r.length));n++){
        const group=new T.Group();
        const pieces=[];
        world.add(group);
        for(let j=0;j<Math.max(...layouts.map(r=>r[n]?.[0]||0));j++){
          const cylinder=new T.Mesh(body,dark);
          const rim=new T.Mesh(ring,line);
          rim.rotation.x=Math.PI/2;
          rim.position.y=.052;
          cylinder.add(rim);
          {
            const centre=new T.Mesh(medallion,dark);
            centre.position.y=.05;
            const mark=new T.Mesh(symbol,silver);
            mark.scale.set(.199,.199,.052);
            mark.rotation.x=-Math.PI/2;
            mark.position.y=.06;
            cylinder.add(centre,mark);
            if(detailed){
              for(const [mesh,finish,h] of [[inlay,gold,.055],[bevel,line,.036],[bevel,dark,-.036]]){
                const rim=new T.Mesh(mesh,finish);
                rim.rotation.x=Math.PI/2;
                rim.position.y=h;
                cylinder.add(rim);
              }
            }
            for(let slot=0;slot<12;slot++){
              const theta=slot*Math.PI/6;
              const insert=new T.Mesh(markerBlock,slot%3?blue:silver);
              insert.position.set(.485*Math.sin(theta),0,.485*Math.cos(theta));
              insert.rotation.y=theta;
              cylinder.add(insert);
            }
          }
          group.add(cylinder);
          pieces.push(cylinder);
        }
        const labels=new Map();
        for(const value of new Set(layouts.map(r=>detailed&&r[n]?r[n][0]+'×'+r[n][1]:r[n]?.[1]).filter(Boolean))){
          const {node}=medal(detailed?String(value.split('×').reduce((a,b)=>a*b)):String(value),detailed?.34:.29);
          if(detailed){
            const canvas=document.createElement('canvas');
            canvas.width=512;canvas.height=128;
            const c=canvas.getContext('2d');
            c.font='bold 90px Arial';c.textAlign='center';c.textBaseline='middle';
            c.fillStyle='#dbf4ff';c.fillText(value,256,64,492);
            const map=own(new T.CanvasTexture(canvas));
            map.colorSpace=T.SRGBColorSpace;
            const legend=new T.Mesh(own(new T.PlaneGeometry(1.3,.325)),own(new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false})));
            legend.position.set(0,.57,.08);
            node.add(legend);
          }
          world.add(node);
          labels.set(value,node);
        }
        columns.push((layout,i,p,t)=>{
          const [count,denom]=layout[n]||[0,0];
          const x=(n-(layout.length-1)/2)*(layout.length>3?1.36:1.72);
          group.visible=count>0;
          const travel=shot.push?.(i,p,n)??0;
          if(detailed)group.scale.setScalar(Math.min(layout.length>2?1.17:1.36,12/Math.max(1,count)));
          group.position.set(x,(detailed?.58:-.47)+travel*.74,-.36*travel);
          group.rotation.set((macro?.48:.29)+.06*Math.sin(t),.19*Math.sin(t*.6),0);
          for(const [value,node] of labels){
            node.visible=detailed?value===count+'×'+denom:denom===value;
            node.position.set(x,(detailed?-.62:-1.01)+.74*travel,.43-.36*travel);
          }
          for(const [j,chip] of pieces.entries()){
            chip.visible=j<count;
            if(!chip.visible)continue;
            chip.material=finishes.get(denom);
            const age=t-beats[i].start;
            const changed=!i||regular[i-1][n]?.[1]!==denom||j>=(regular[i-1][n]?.[0]||0);
            const lift=changed?Math.exp(-10*Math.max(0,age-j*.02)):0;
            chip.position.set(.012*Math.cos(23*j),j*.108+lift*3.42,.012*Math.sin(13*j));
            chip.rotation.set(.08*lift,j*.72+.17*Math.sin(j*17),.26*lift);
          }
        });
      }
    }
    const opening=Math.min(1.34,(beats[1]?.start||duration)*.88);
    // Raise individual enamel tiles over their backing, keeping the selected
    // combination legible in the larger, adjacent inset at phone size.
    let playChart;
    if(shot.chart){
      const chart=new T.Group();
      world.add(chart);
      const ranks='AKQJT98765432';
      const plate=new T.Mesh(own(new RoundedBoxGeometry(3.39,3.39,.14,3,.07)),silver);
      plate.position.z=-.14;
      chart.add(plate);
      const tile=own(new RoundedBoxGeometry(.238,.238,.082,2,.013));
      const selected=own(new T.MeshBasicMaterial({color:0x1761bd,toneMapped:false}));
      const idle=own(new T.MeshBasicMaterial({color:0x081830,toneMapped:false}));
      const keys=[];
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=1664;
      const c=canvas.getContext('2d');
      c.fillStyle='#f4faff';c.font='bold 52px Arial';c.textAlign='center';c.textBaseline='middle';
      const map=own(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
      const ink=own(new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
      for(let r=0;r<13;r++)for(let col=0;col<13;col++){
        const label=ranks[Math.min(r,col)]+ranks[Math.max(r,col)]+(r===col?'':r<col?'s':'o');
        const cap=new T.Mesh(tile,dark);
        cap.position.set((col-6)*.25,(6-r)*.25,0);
        c.fillText(label,128*col+64,128*r+68,120);
        const decal=own(new T.PlaneGeometry(.225,.225));
        const uv=decal.getAttribute('uv');
        for(let n=0;n<uv.count;n++)uv.setXY(n,(uv.getX(n)+col)/13,(uv.getY(n)+12-r)/13);
        const tag=new T.Mesh(decal,ink);tag.position.z=.043;
        cap.add(tag);chart.add(cap);keys.push({cap,r,col,label});
      }
      map.needsUpdate=true;
      playChart=(i,p,burst,t)=>{
        const code=shot.chart(i,p);
        chart.scale.setScalar(burst);
        chart.position.set(-1.27,.35,-.1);
        chart.rotation.set(-.09,.12+.075*Math.sin(t*.51),.024*Math.cos(t*.66));
        for(const {cap,label,r,col} of keys){
          const hit=code==='pairs'?r===col:code==='suited'?r<col:code==='offsuit'?r>col:
            code==='top'?r===0:code.includes(label);
          cap.position.z=hit?.095+.021*Math.cos(4*t-.32*r-.16*col):0;
          cap.material=hit?selected:idle;
        }
      };
    }
    const dial=shot.instrument&&instrument(world,own,silver,gold,dark,shot.instrument);
    return time=>{
      const {cards:layout,beat,i,p}=frame(time);
      const t=time/opening;
      const wave=Math.max(0,t-.18);
      const burst=1-Math.exp(-wave*4.5);
      if(dial)dial(time,i>=shot.inscriptionAt?0:burst,i,p);
      const shine=Math.exp(-((t-.28)**2)*36);
      const orbit=spin*(.13*time+.11*Math.sin(time)+2.4*burst);
      const slide=Math.sin(time*.57)*.32;
      const depth=Math.exp(-time*4);
      camera.position.set(truck*(1+slide)+.82*depth,tilt+.09*Math.sin(time*.47),8.65-2.1*depth+.13*Math.cos(time));
      if(macro){
        camera.position.x+=.72*Math.sin(orbit*1.6);
        camera.position.y+=.4*Math.cos(.76*time);
        camera.position.z+=.17*Math.cos(orbit*3);
      }
      camera.lookAt(0,0,0);
      key.position.set(3.5*Math.cos(orbit),2.4,3.8);
      sweep.position.set(3.2*Math.sin(orbit),1.8*Math.cos(orbit),1.35);
      sweep.intensity=52+shine*130;
      hero.visible=false;
      seal.visible=t<1.2;
      shell.visible=wave>0&&t<2;
      seal.position.set(0,.23,.24-burst*10);
      seal.rotation.set(.17*(1-burst),spin*(-.38+burst*4),-.12);
      seal.scale.setScalar(1.19-burst*.9);
      shell.position.set(0,.23,.3-burst*1.8);
      shell.rotation.set(.12,spin*(-.38+burst*.47),-.12);
      shell.scale.setScalar(1.19);
      if(shell.visible)for(const {face,pivot,angle,speed} of faces){
        const r=wave*5.8*speed;
        face.position.copy(pivot);
        face.position.x+=r*Math.cos(angle+spin*wave);
        face.position.y+=r*Math.sin(angle+spin*wave)-wave*wave*.78;
        face.position.z-=wave*speed;
        face.rotation.set(r,speed*r,r*.35);
      }
      halo.position.set(0,.27,-.6);
      halo.scale.setScalar(15+shine*17);
      halo.material.opacity=.22+.52*shine;
      flash.position.set(Math.sin(time*1.32)*3.7,.34,-.9);
      flash.scale.set(16,.26+.38*shine,1);
      flash.material.opacity=.14+.73*shine;
      glow.position.set(.22,-.32,-4);
      glow.material.opacity=.19;
      arcs.position.set(0,.2,-4.2);
      arcs.rotation.set(.56,.14,orbit);
      arcs.scale.setScalar(1.72+.35*burst);
      streaks.position.set(.04,.24,-3);
      streaks.rotation.set(tilt,.22,orbit*.77);
      streaks.scale.setScalar(.39+2*burst);
      bokeh.position.z=-2.8;
      bokeh.rotation.z=orbit*.41;
      shards.position.z=-3.7;
      for(const g of [bodies,inserts,rims])g.visible=false;
      ring.position.set((shot.chart?-1:0)+.31*Math.sin(orbit),.24,-4.8);
      ring.rotation.set(banking+.09*Math.sin(orbit),-.21+truck*.1,phase+spin*time*.044+spin*.41*burst);
      ring.scale.setScalar((detail?.7:.82)+.23*burst);
      cuts.rotation.z=spin*.08*time;
      kick.position.set(4.2*Math.cos(orbit),3.2*Math.sin(orbit),-2.25);
      lamps.forEach((l,k)=>{l.material.opacity=.48+.27*Math.cos(orbit+k)+shine*.22;});
      halo.material.color.setHex(0x257cff);
      glow.material.color.setHex(0x007cff);
      bokeh.material.color.setHex(0x94ccff);
      bokeh.material.opacity=.64;
      arcs.visible=false;
      streaks.visible=t<1.6;
      background.material.color.setHex(0x081325);
      edge.color.setHex(0x7ac6ff);
      edge.intensity=30;
      key.intensity=26;
      sweep.intensity=4+shine*116;

      playTable(i,p,burst);
      drawPlot?.(time,burst);
      playChart?.(i,p,burst,time);
      for(const column of columns)column(shot.rack(i,p),i,p,time);
      if(shot.burn){
        const count=shot.burn(i,p);
        muck.forEach((back,j)=>{
          back.visible=j<count;
          back.position.set(-1.9+j*.93,-.66,0);
          back.rotation.z=.12-j*.11;
          back.scale.setScalar(burst*Math.min(1,Math.max(0,count-j)));
        });
      }
      if(shot.guard){
        muck.forEach((card,j)=>{
          card.visible=j<2;
          card.position.set(j?.46:-.48,.4,j*.14);
          card.rotation.set(-.23,0,j?-.21:.14);
          card.scale.setScalar(1.85*burst);
        });
        const drop=1-Math.min(1,Math.max(0,(i+p-shot.guard)*2.4));
        weight.visible=drop<1;
        weight.rotation.set(1.34,0,drop*3.1);
        weight.position.set(.06,.2+drop*drop*3,.34+drop);
        weight.scale.setScalar(burst);
      }
      if(shot.discard){
        const [start,x,y]=shot.discard;
        const t=Math.min(1,Math.max(0,(i+p-start)*2));
        muck.forEach((card,j)=>{
          const travel=j<4?1:t*t*(3-2*t);
          const angle=j*2.32;
          card.visible=true;
          card.position.set(x*(1-travel)+travel*(1.28+.27*Math.cos(angle)),
            y*(1-travel)+travel*(.55+.19*Math.sin(angle))+(j%2)*.14,
            .068*j+.21*Math.sin(Math.PI*travel));
          card.rotation.set(-.27,.09,travel*angle+(1-travel)*(j===4?-.16:.16));
          card.scale.setScalar(1.31*burst);
        });
      }
      if(shot.hands){
        const left=shot.hands(i,p);
        muck.forEach((back,j)=>{
          const seat=Math.floor(j/2), h=j%2;
          const alive=left[seat];
          back.visible=alive>0;
          back.position.set([-2.56,2.58,0][seat]+(h-.5)*.49+3*(1-alive),seat===2?-1.02:-.36+2.4*(1-alive),.08+h*.11);
          back.rotation.set(-.16,.06,(h?-.16:.12)+2*(1-alive));
          back.scale.setScalar(.65+.35*burst);
        });
      }
      if(shot.pot){
        const [x,y,s]=shot.pot(i,p);
        pot.position.set(x,y,.32);
        pot.rotation.set(.39,.12*Math.sin(time*.67),0);
        pot.scale.setScalar(s*burst);
      }
      marker.visible=false;
      cards.forEach((card,j)=>{
        const tr=layout.get(codes[j]);
        const shade=shadows[j];
        card.visible=shade.visible=!!tr;
        if(!tr)return;
        const [x,y,s,z,roll,yaw,pitch]=tr;
        card.position.set(x,y,z);
        card.rotation.set(pitch,yaw,roll);
        if(macro){
          card.rotation.y+=-.089*x+.075*Math.sin(orbit);
          card.rotation.x-=.09+.04*Math.cos(orbit);
          card.position.z+=.09*Math.cos(.85*time+x*.6)-.036*x*x;
        }
        card.scale.setScalar(s);
        shade.position.set(x+.06,y-.1,z-.24);
        shade.scale.set(3*s,4*s,1);
        if(shot.name==='queen-index-2'&&i>=2&&i<=5){
          const pip=i===4||(i===5&&p>.52);
          marker.visible=true;
          marker.position.set(-.29,pip?.1:.44,.042).multiplyScalar(s).applyEuler(card.rotation).add(card.position);
          marker.rotation.copy(card.rotation);
          marker.scale.setScalar(pip?1.12:1.28);
        }
      });
    };
  }};
}
