import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { blocking, direction } from './direction.mjs';

// A move advances the button clockwise. Keep avatars fixed to their chair.
export function seating({labels,lit,turn}) {
  const offset=Math.round(turn);
  const seats=labels.map((_,i)=>labels[((i-offset)%labels.length+labels.length)%labels.length]);
  const active=labels.filter((_,i)=>lit.includes(i));
  return {seats,active};
}

export async function arenaCamera(browser) {
  const camera=await browser.newPage({viewport:{width:360,height:740},deviceScaleFactor:2,reducedMotion:'reduce'});
  const bundle=await build({entryPoints:[fileURLToPath(new URL('./arenaTake.jsx',import.meta.url))],
    write:false,bundle:true,loader:{'.js':'jsx'},define:{'process.env.NODE_ENV':'"production"'}});
  await camera.route('**/*',async route=>{
    const {origin,pathname}=new URL(route.request().url());
    if(origin!=='https://smarter.poker')return route.abort();
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui}</style><main></main>'});
    if(/^\/(avatars\/table|images\/academy)\/[\w.-]+$/.test(pathname))return route.fulfill({path:'public'+pathname});
    if(/^\/hub\/(table-theme|club-arena\/cards)\//.test(pathname))return route.continue();
    return route.abort();
  });
  await camera.goto('https://smarter.poker/');
  await camera.addScriptTag({content:bundle.outputFiles[0].text});
  const cache=new Map();
  return async (topic,index,beats,frames)=>{
    const original=direction(topic,index);
    const shot=original.forBeats?.(beats.length)??original;
    if(!shot.table)return null;
    const {frame}=blocking(shot,beats,frames/30);
    const keys=[],plates=[],used=new Map();
    for(let n=0;n<frames;n++){
      const {i,p}=frame((n+.01)/30);
      const table=shot.table(i,p,beats.length);
      if(!table){keys.push(-1);continue}
      const state=seating(table);
      const key=JSON.stringify(state);
      if(!cache.has(key)){
        await camera.evaluate(props=>window.seatPlayers(props),state);
        const png=await camera.locator('[data-arena-table]').screenshot({animations:'disabled'});
        cache.set(key,'data:image/png;base64,'+png.toString('base64'));
      }
      if(!used.has(key)){
        used.set(key,plates.length);
        plates.push({src:cache.get(key),active:state.active});
      }
      keys.push(used.get(key));
    }
    return {keys,plates};
  };
}
