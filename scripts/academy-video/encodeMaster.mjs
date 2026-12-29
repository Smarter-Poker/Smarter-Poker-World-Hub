import {exposureFor} from './exposure.mjs';
import { direction } from './direction.mjs';
import { lightStage } from './lighting.mjs';
import { studio } from '../../src/components/training/academy/filmStudio.mjs';
const screen = document.createElement('canvas');
const film = document.createElement('canvas');
film.width=1920;
film.height=1080;
const ctx=film.getContext('2d',{alpha:false});
const plate=document.createElement('canvas');
plate.width=1920;
plate.height=1080;
const c=plate.getContext('2d');

function caption(beat,title,wide){
  c.clearRect(0,0,1920,1080);
  const side=!wide&&!beat.cards.length;
  const width=side?810:1740;
  const x=side?1370:960;
  let lines, size=side?70:58;
  do {
    c.font='bold '+size+'px Arial';
    lines=[''];
    for(const word of (beat.text||title).split(/\s+/)){
      const next=(lines.at(-1)+' '+word).trim();
      if(c.measureText(next).width>width)lines.push(word);
      else lines[lines.length-1]=next;
    }
    if(lines.length*size*1.18<(side?680:210))break;
    size-=2;
  }while(size>20);
  const shade=side?c.createLinearGradient(710,0,1170,0):c.createLinearGradient(0,740,0,975);
  shade.addColorStop(0,'rgba(1,9,24,0)');
  shade.addColorStop(1,'rgba(1,9,24,.94)');
  c.fillStyle=shade;
  c.fillRect(0,0,1920,1080);
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillStyle='#f4faff';
  const y=(side?560:922)-(lines.length-1)*size*.59;
  lines.forEach((line,i)=>c.fillText(line,x,y+i*size*1.18,width));
  if(side&&title&&title.length<=70&&title.toLowerCase().replace(/\W/g,"")!==beat.text.toLowerCase().replace(/\W/g,"")){
    c.font='bold 35px Arial';
    c.fillStyle='#83ceff';
    c.fillText(title,x,y-95,width);
  }
}

// Some hardware encoders discard frames on a high-motion cut. Rebuild
// from frame zero at higher bitrate, draining the encoder once per second.
// The same strict frame-count check also applies to the second pass.
export async function encode(data){
  try {
    return await encodePass(data,false);
  } catch(error) {
    if(!/^Dropped frames /.test(error.message))throw error;
    return encodePass(data,true);
  }
}

async function encodePass({plan,frames,backdrop,title,topic,index,arena},paced){
  const controller=new AbortController();
  const parts=[];
  let error;
  const encoder=new VideoEncoder({
    output(chunk){
      const bytes=new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      parts.push(bytes);
    },
    error(e){error=e}
  });
  try{
    const shot=direction(topic,index);
    const draw=await studio(screen,plan,backdrop,controller.signal,lightStage(shot,plan.beats,frames/30,exposureFor(topic,index)));
    encoder.configure({codec:'avc1.640028',width:1920,height:1080,framerate:30,bitrate:paced?8200000:5400000,hardwareAcceleration:'prefer-hardware',latencyMode:'realtime',avc:{format:'annexb'}});
    const plates=await Promise.all((arena?.plates||[]).map(async ({src,active})=>{
      const image=new Image();
      image.src=src;
      await image.decode();
      return {image,active};
    }));
    const opening=Math.min(1.34,(plan.beats[1]?.start||frames/30)*.88);
    let previous,previousText;
    const ends=new Map(plan.beats.map((b,n)=>[b,plan.beats[n+1]?.start??frames/30]));
    for(let i=0;i<frames;i++){
      const beat=draw((i+.01)/30,false);
      const pages=beat.captionPages;
      const fraction=Math.min(.999999,Math.max(0,((i+.01)/30-beat.start)/Math.max(.001,ends.get(beat)-beat.start)));
      const text=pages?pages[beat.captionCuts?.findLastIndex(start=>start<=fraction)??Math.floor(fraction*pages.length)]:beat.text;
      if((previous!==beat||previousText!==text)&&topic!=='supplement')caption({...beat,text},title,shot);
      previous=beat;previousText=text;
      ctx.drawImage(screen,0,0);
      const view=plates[arena?.keys[i]];
      if(view){
        const reveal=Math.min(1,Math.max(0,(i/30/opening-.18)*2.4));
        const h=topic==='supplement'?830:748;
        const w=h*view.image.width/view.image.height;
        ctx.save();
        ctx.globalAlpha=reveal;
        ctx.shadowBlur=36;ctx.shadowColor='#02050b';
        ctx.drawImage(view.image,960-w/2,24,w,h);
        // Repeat highlighted seats at phone size, never a guessed action.
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 66px system-ui';
        ctx.fillStyle='#ffe5ae';
        view.active.forEach((label,k)=>{
          const left=k<Math.ceil(view.active.length/2);
          const group=left?Math.ceil(view.active.length/2):Math.floor(view.active.length/2);
          const offset=left?k:k-Math.ceil(view.active.length/2);
          ctx.fillText(label,left?415:1505,h/2+24+(offset-(group-1)/2)*101,430);
        });
        ctx.restore();
      }
      if(topic!=='supplement')ctx.drawImage(plate,0,0);
      const frame=new VideoFrame(film,{timestamp:Math.round(i*1e6/30),duration:33333});
      try{encoder.encode(frame,{keyFrame:i%60===0})}finally{frame.close()}
      if(paced&&i%30===29)await encoder.flush();
      if(encoder.encodeQueueSize>(paced?2:8))await new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true}));
      if(error)throw error;
    }
    await encoder.flush();
    if(parts.length!==frames)throw Error('Dropped frames '+parts.length+'/'+frames);
    const blob=new Blob(parts);
    const size=1048576;
    window.readChunk=async i=>new Uint8Array(await blob.slice(i*size,(i+1)*size).arrayBuffer()).toBase64();
    return Math.ceil(blob.size/size);
  }finally{
    if(encoder.state!=='closed')encoder.close();
    controller.abort();
  }
}
