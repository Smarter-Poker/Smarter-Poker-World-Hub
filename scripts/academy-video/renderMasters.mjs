import {prepareCaptions} from './readerCaptions.mjs';
import { masterIdentity, reusableMaster } from './masterIdentity.mjs';
import { arenaCamera } from './arenaCamera.mjs';
import { direction, readingCards, reelKeys } from './direction.mjs';
// Render the complete catalogue or a zero-based slice. All I/O stays in
// the supplied external work directory. No credentials or publishing.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../../src/content/academy/es/loadSpanish.mjs';
import { authoredKeyFor } from '../../src/content/academy/activities/authoredKey.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { filmPlan } from '../../src/components/training/academy/filmPlan.mjs';
import { voiceManifestUrl, pageVoiceUrl, pageVoiceTimings } from '../../src/lib/academy/lessonVoice.mjs';
import {PLAY_LIMITS_PAGES,playLimitsPageNarration} from '../../src/content/academy/playWithinLimits.mjs';
import {NARRATION_BASE,narrationHash,speakable} from '../../src/lib/academy/narrationScript.mjs';
import scenes from '../../src/content/academy/openerScenes.json' with {type:'json'};

// Invalidate cached shots when a cut, material or caption treatment changes.
const edition=createHash('sha256');
for(const name of ['readerCaptions.mjs','../../src/lib/academy/filmStudy.mjs','arenaCamera.mjs','arenaTake.jsx','../../src/components/training/academy/AcademySeatView.jsx',
  '../../src/components/sandbox/SandboxPokerTable.jsx','../../src/lib/training/clubArenaTableGeometry.mjs',
  '../../src/lib/clubArenaTheme.js','exposure.mjs','filigree.mjs','instrument.mjs','direction.mjs','lighting.mjs','encodeMaster.mjs','../../src/components/training/academy/filmStudio.mjs','../../src/components/training/academy/filmPlan.mjs']){
  edition.update(await fs.readFile(new URL(name,import.meta.url)));
}
const renderEdition=edition.digest('hex');

const command=promisify(execFile);
const [output,first='0',limit='2497',step='1',limitsTimings]=process.argv.slice(2);
if(!output || !path.isAbsolute(output) || ![first,limit,step].every(x=>/^\d+$/.test(x)) || +step<1) throw Error('Expected absolute output directory, start, end, stride');
const loader=createSpanishLoader();
const topics={};
for(let n=1;n<=5;n++)Object.assign(topics,await loader.lessonsForPhase('phase-'+n));
const c1=Object.values(ALL_LESSON_CONTENT);
const catalogue=[];
const manifests=new Map();
for(const lesson of [...c1,...c1.map(l=>lessonForCourseLang(l,'es',topics)),...Object.values(COURSE2_LESSON_CONTENT)]){
  const id=lesson.id, lang=lesson.lang==='es'?'es':'en', topic=authoredKeyFor(id);
  const key=voiceManifestUrl(id);
  if(!manifests.has(key))manifests.set(key,JSON.parse(await fs.readFile('public'+key,'utf8')));
  const manifest=manifests.get(key);
  buildLessonReaderPages(lesson).forEach((page,index)=>{
    const url=pageVoiceUrl(manifest,id,index,lang);
    const timings=pageVoiceTimings(manifest,id,index,lang);
    if(!url||!scenes[topic])throw Error('No soundtrack or artwork '+topic);
    catalogue.push({topic,index,lang,page,url,timings});
  });
}
if(catalogue.length!==2497)throw Error('Review the new catalogue before rendering');
// Optional fifth argument: render the five closing pages in a separate
// directory using renderNarration.py --timings-out for the limits voices.
// Use 'supplement' in place of a timings path to cut the demo library.
// Preserve the exact audio stream, duration and external caption tracks.
if(limitsTimings==='supplement'){
  catalogue.length=0;
  for(const key of reelKeys){
    const source='public/academy/'+key;
    const vtt=await fs.readFile(source+'.vtt','utf8');
    const beats=[...vtt.matchAll(/^(\d+):(\d+):([\d.]+) --> .+$/gm)].map((m,i)=>({
      start:i?+m[1]*3600 + +m[2]*60 + +m[3]:0,cards:[],text:''
    }));
    if(!beats.length)throw Error(key);
    const index=catalogue.length;
    catalogue.push({topic:'supplement',index,lang:'en',page:{title:key},url:source+'.mp4',beats});
  }
}else if(limitsTimings){
  const measured=JSON.parse(await fs.readFile(limitsTimings,'utf8'));
  catalogue.length=0;
  PLAY_LIMITS_PAGES.forEach((page,index)=>{
    const hash=narrationHash(speakable(playLimitsPageNarration(page),'en'),'en');
    const timings=measured[hash];
    const lines=[page.heading,...page.paragraphs.flatMap(text=>text.split(/(?<=[.:]) +/))];
    if(!timings||lines.length!==timings.length)throw Error('Check limits recording '+page.id);
    const beats=lines.map((text,j)=>({text,start:j?timings[j][0]/1000:0,cards:[]}));
    const url=NARRATION_BASE+'/en/'+hash+'.m4a';
    catalogue.push({topic:'limits',index,lang:'en',page:{title:page.heading},url,beats});
  });
}
await fs.mkdir(output,{recursive:true});
const source=path.join(output,'audio');
await fs.mkdir(source,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
let camera;
const tab=await browser.newPage();
tab.on('pageerror',e=>console.error(e.message));
await tab.route('**/*',async route=>{
  const { pathname:p,origin } = new URL(route.request().url());
  if (origin !== 'https://studio.invalid') return route.abort();
  if (p==='/') return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>'});
  if (/^\/hub\/club-arena\/cards\/4color\/[a-z]+_[a-z0-9]+\.webp$/.test(p)) return route.fulfill({path:'public/cards/'+p.split('/').pop().replace('.webp','.png')});
  if (/^\/images\/smarterdesign\/headers\/[a-z0-9_-]+-scene\.webp$/i.test(p)) return route.fulfill({path:'public'+p});
  if (/^\/(src|node_modules\/three|scripts\/academy-video)\/.+\.m?js$/.test(p)) return route.fulfill({path:'.'+p,contentType:'text/javascript'});
  return route.abort();
});
await tab.goto('https://studio.invalid/');
const probe=async file=>JSON.parse((await command('ffprobe',['-v','error','-show_entries','stream=duration,codec_name,width,height,nb_frames','-of','json',file])).stdout).streams;
const exists=file=>fs.stat(file).then(stat=>stat.size>0,()=>false);
async function prepare(n){
  const item=catalogue[n];
  const demo=item.topic==='supplement';
  const hash=demo?createHash('sha256').update(await fs.readFile(item.url)).digest('hex'):path.basename(item.url,'.m4a');
  const backdrop='/images/smarterdesign/headers/'+(item.beats?'tool-session-planner':scenes[item.topic])+'-scene.webp';
  const identity=masterIdentity(item,renderEdition,backdrop,direction(item.topic,item.index)?.name,hash);
  const receipt=path.join(output,String(n).padStart(4,'0')+'.json');
  if(await exists(receipt)){
    const prior=JSON.parse(await fs.readFile(receipt,'utf8'));
    if(await reusableMaster(output,prior,identity))return null;
  }
  const audio=path.join(source,hash+'.m4a');
  const tempAudio=audio+'.'+process.pid+'.m4a';
  if(demo&&!await exists(audio)){
    await command('ffmpeg',['-v','error','-nostdin','-i',item.url,'-vn','-c:a','copy',tempAudio]);
    await fs.rename(tempAudio,audio);
  }
  if(!await exists(audio)){
    const res=await fetch(item.url,{signal:AbortSignal.timeout(60000)});
    if(!res.ok)throw Error('Audio '+res.status+' '+hash);
    const bytes=Buffer.from(await res.arrayBuffer());
    if(bytes.toString('ascii',4,8)!=='ftyp')throw Error('Bad audio '+hash);
    await fs.writeFile(tempAudio,bytes);
    await fs.rename(tempAudio,audio);
  }
  const [voice]=await probe(audio);
  const duration=demo?Number((await probe(item.url))[0].duration):Number(voice.duration);
  const plan=item.beats?{beats:item.beats,seed:147+item.index*158}:filmPlan(item.page,item.lang,item.url,duration,item.timings,item.topic);
  readingCards(plan,item.topic,item.index,item.lang);
  prepareCaptions(plan.beats,item,duration);
  return {n,item,audio,hash,duration,plan,backdrop,identity};
}
async function render({n,item,audio,hash,duration,plan,backdrop,identity}){
  const start=Date.now();
  const base=path.join(output,String(n).padStart(4,'0'));
  const result=base+'.json';
  const {topic,index,lang,page}=item;
  const frames=topic==='supplement'?Math.round(duration*30):Math.ceil(duration*30);
  // A resumed export can reach a shot still being encoded by another worker.
  // Only publish a complete receipt. Keep every intermediate private to its process.
  const scratch=base+'.'+process.pid;
  const video=scratch+'.h264';
  const mp4=scratch+'.tmp.mp4';
  const shot=direction(topic,index);
  const table=(shot.forBeats?.(plan.beats.length)??shot).table;
  if(table&&!camera)camera=await arenaCamera(browser);
  const arena=table?await camera(topic,index,plan.beats,frames):null;
  const chunks=await tab.evaluate(async data=>{
    const { encode }=await import('/scripts/academy-video/encodeMaster.mjs');
    return encode(data);
  },{plan,frames,backdrop,arena,title:page.topicHeading||page.title,topic,index,lang,kind:page.kind});
  const file=await fs.open(video,'w');
  try{
    for(let i=0;i<chunks;i++){
      const encoded=await tab.evaluate(i=>window.readChunk(i),i);
      await file.writeFile(Buffer.from(encoded,'base64'));
    }
  }finally{await file.close()}
  await command('ffmpeg',['-v','error','-nostdin','-y','-fflags','+genpts','-r','30','-f','h264','-i',video,'-i',audio,
    '-map','0:v','-map','1:a','-c','copy','-movflags','+faststart','-metadata','title='+(page.topicHeading||page.title),mp4]);
  const [v,a]=await probe(mp4);
  if(v?.width!==1920||v.height!==1080||v.codec_name!=='h264'||a?.codec_name!=='aac'||+v.nb_frames!==frames||Math.abs(+v.duration-duration)>.08)throw Error('Invalid export '+n+' '+JSON.stringify([v,a]));
  const bytes=await fs.readFile(mp4);
  const name=createHash('sha256').update(bytes).digest('hex')+'.mp4';
  await fs.rename(mp4,path.join(output,name));
  await fs.unlink(video);
  await fs.writeFile(scratch+'.receipt',JSON.stringify({n,topic,index,lang,identity,renderEdition,direction:direction(topic,index)?.name,matrix:plan.matrix,voice:hash,file:name,duration,frames,size:bytes.length})+'\n');
  await fs.rename(scratch+'.receipt',result);
  console.log(n,topic,index,lang,frames,bytes.length,Math.round(frames*1000/(Date.now()-start))+'fps');
}
const selection=process.argv[7] ? new Set(JSON.parse(await fs.readFile(process.argv[7],'utf8'))) : null;
if(selection&&[...selection].some(n=>!Number.isInteger(n)||!catalogue[n]))throw Error('Invalid master index');
try{
  for(let n=+first;n<Math.min(+limit,catalogue.length);n+=+step){
    try {
      if(selection&&!selection.has(n))continue;
      const job=await prepare(n);
      if(job)await render(job);
    } catch(error) {
      console.error('Render failed',n,error.message);
      process.exitCode=1;
      if(tab.isClosed() || !browser.isConnected())break;
    }
  }
} finally {await browser.close()}
