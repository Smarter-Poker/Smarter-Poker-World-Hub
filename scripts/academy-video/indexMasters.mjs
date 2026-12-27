// Build small on-demand indexes only from files already available at the
// public delivery URL. The voice digest guards against stale translations.
import fs from 'node:fs/promises';
import path from 'node:path';
import { VOICE_ORIGIN } from '../../src/lib/academy/lessonVoice.mjs';

const root=process.argv[2];
const rows=(await fs.readdir(root)).filter(f=>/^\d{4}\.json$/.test(f)).sort();
const folders=new Map();
for(const dir of await fs.readdir(path.dirname(root))){
  if(!/^b\d+$/.test(dir))continue;
  for(const file of await fs.readdir(path.join(path.dirname(root),dir)))folders.set(file,dir+'/');
}
const receipts=process.argv[3];
const verified=new Set();
if(receipts){
  try { for(const line of (await fs.readFile(receipts,'utf8')).split('\n'))verified.add(line); }
  catch(e){if(e.code!=='ENOENT')throw e;}
}
const failures=[];
const topics=new Map();
let count=0;
async function check(){
  while(rows.length){
    const entry=JSON.parse(await fs.readFile(path.join(root,rows.shift()),'utf8'));
    const {topic,index,lang,voice,size}=entry;
    if(!/^[a-z0-9-]+$/.test(topic)||!/^[a-f0-9]{64}\.mp4$/.test(entry.file))throw Error(topic);
    const file=(folders.get(entry.file)||'')+entry.file;
    const url=VOICE_ORIGIN+'/storage/v1/object/public/academy-films/'+file;
    const key=url+' '+size;
    if(!verified.has(key)){
      try{
        const res=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(45000)});
        if(!res.ok||res.headers.get('content-type')!=='video/mp4'||Number(res.headers.get('content-length'))!==size)throw Error('Check '+url+' '+res.status);
        if(receipts)await fs.appendFile(receipts,key+'\n');
      }catch(e){failures.push([entry.n,url,e.message]);continue;}
    }
    if(!topics.has(topic))topics.set(topic,[]);
    const entries=topics.get(topic);
    entries[index]??={};
    if(entries[index][lang])throw Error('Duplicate '+topic);
    entries[index][lang]={voice,file};
    count++;
  }
}
await Promise.all(Array.from({length:6},check));
if(failures.length){console.error(failures);throw Error('Failed checks '+failures.length);}
if(count!==2497||topics.size!==120)throw Error('Incomplete film library '+count);
await fs.mkdir('public/academy/films',{recursive:true});
for(const [topic,entries] of topics){
  await fs.writeFile('public/academy/films/'+topic+'.json',JSON.stringify(entries)+'\n');
}
console.log('Verified',count,'published films across',topics.size,'topics');
