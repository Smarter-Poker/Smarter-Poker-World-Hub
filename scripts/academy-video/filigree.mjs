import * as T from 'three';

// World-space paths, swept in depth, with moving reflection points. Keep
// every highlight behind the instructional plane, even on the macro cuts.
export function filigree({world,own,gold,silver,lights},shot,setup){
  const {shape,count,arc,bank,depth,tint,speed}=setup;
  const [truck,tilt,spin]=shot.lens;
  const group=new T.Group();
  world.add(group);
  const wire=own(new T.MeshStandardMaterial({color:tint,metalness:.93,roughness:.21,emissive:tint,emissiveIntensity:.18}));
  const spark=own(new T.SpriteMaterial({map:lights,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  const trails=[];
  const tau=Math.PI*2;
  for(let j=0;j<count;j++){
    const flip=j%2?-1:1;
    const points=[];
    for(let k=0;k<=84;k++){
      const u=k/84-.5;
      const a=u*arc+j*tau/count+truck;
      const r=4.2+j*.36;
      let x=r*Math.cos(a),y=r*Math.sin(a),z=depth*Math.sin(a+j);
      switch(shape){
        case 'jewel': x*=1.15;y*=.82;z+=.49*Math.cos(3*a);break;
        case 'twin': x+=flip*2.45;y*=.87;z*=flip;break;
        case 'vault': x*=1.35;y*=.79;z=-j*.66;break;
        case 'stair': x=16*u;y=1.9*Math.sin(4*u)+flip*(2.35+j*.48);z-=j*.32;break;
        case 'river': x=17*u;y=flip*(3+.32*j)+1.24*Math.cos(7*u+tilt*4+j);break;
        case 'horizon': x=17*u;y=flip*(2.4+5*u*u);break;
        case 'rail': x*=1.56;y*=.91;z*=.36;break;
        case 'dial': z=-j*.24;break;
        case 'orbit': z=depth*Math.cos(2*a);break;
        default: throw Error(shape);
      }
      points.push(new T.Vector3(x,y,z));
    }
    const path=new T.CatmullRomCurve3(points);
    const trail=new T.Group();
    group.add(trail);
    const normal=new T.Vector3();
    const binormal=new T.Vector3();
    const axis=new T.Vector3(0,0,1);
    for(const strand of [-1,0,1]){
      const line=points.map((v,k)=>{
        path.getTangent(k/84,normal);
        binormal.crossVectors(normal,axis).normalize();
        return v.clone().addScaledVector(binormal,strand*.074);
      });
      const tube=own(new T.TubeGeometry(new T.CatmullRomCurve3(line),96,strand?.009:shape==='rail'?.045:.019,6,false));
      trail.add(new T.Mesh(tube,strand===1?gold:strand===-1?silver:wire));
    }
    const flare=new T.Group();
    for(const [x,y] of [[2,2],[4,.09],[.08,1.3]]){
      const light=new T.Sprite(spark);
      light.scale.set(x,y,1);flare.add(light);
    }
    trail.add(flare);
    trails.push({trail,flare,path,j,flip});
  }
  const rim=new T.PointLight(tint,90);
  world.add(rim);
  return (time,burst,shine)=>{
    const drift=time*speed*spin;
    group.position.set(truck,.23,-6.6);
    group.rotation.set(bank*.42,tilt*.46,.12*spin+.06*Math.sin(drift));
    group.scale.setScalar(.38+.67*burst);
    rim.position.set(4*Math.cos(drift+truck),2.7*Math.sin(1.4*drift),-2.5);
    rim.intensity=65+shine*160;
    for(const {trail,flare,path,j,flip} of trails){
      const phase=drift+j*1.7;
      trail.rotation.set(.13*Math.cos(phase),.14*Math.sin(phase),
        flip*((1-burst)*1.9+bank*.17*Math.sin(phase))+(shape==='orbit'||shape==='jewel'?drift*.52:0));
      const u=.5+.496*Math.sin(phase*1.8+truck);
      path.getPoint(u,flare.position);
      flare.position.z+=.09;
      flare.scale.setScalar((.26+.85*Math.pow(Math.cos(phase*3),8)+shine)*Math.sin(Math.PI*u));
    }
  };
}
