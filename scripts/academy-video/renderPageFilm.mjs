// Usage from repo root: node scripts/academy-video/renderPageFilm.mjs lesson-1-1-1 4 en /external/output.mp4
// Deterministic 1080p master. The same geometry, recording and page data as
// the interactive reader, sampled offline so no frame is dropped on slow GPUs.
import fs from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../../src/content/academy/es/loadSpanish.mjs';
import { authoredKeyFor } from '../../src/content/academy/activities/authoredKey.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { filmPlan } from '../../src/components/training/academy/filmPlan.mjs';
import { voiceManifestUrl, pageVoiceUrl, pageVoiceTimings } from '../../src/lib/academy/lessonVoice.mjs';
import scenes from '../../src/content/academy/openerScenes.json' with {type:'json'};

const [id,num,lang,out] = process.argv.slice(2);
const index = Number(num)-1;
let lesson = Object.values({...ALL_LESSON_CONTENT,...COURSE2_LESSON_CONTENT}).find(l=>l.id===id);
if (!lesson || !out?.endsWith('.mp4') || !['en','es'].includes(lang)) throw Error('Expected lesson, page, language, output.mp4');
if (lang==='es') {
  const loader = createSpanishLoader();
  const topics = {};
  for (let i=1;i<=5;i++) Object.assign(topics,await loader.lessonsForPhase('phase-'+i));
  lesson = lessonForCourseLang(lesson,lang,topics);
}
const page = buildLessonReaderPages(lesson)[index];
const manifest = JSON.parse(await fs.readFile('public'+voiceManifestUrl(id),'utf8'));
const url = pageVoiceUrl(manifest,id,index,lang);
if (!page || !url) throw Error('Missing page or recording');
const timings = pageVoiceTimings(manifest,id,index,lang);
const duration = Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',url]));
const plan = filmPlan(page,lang,url,duration,timings);
const backdrop = '/images/smarterdesign/headers/'+scenes[authoredKeyFor(id)]+'-scene.webp';
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
let encoder;
try {
  const tab = await browser.newPage();
  await tab.route('**/*',async route=>{
    const { pathname:p,origin } = new URL(route.request().url());
    if (origin !== 'https://studio.invalid') return route.abort();
    if (p==='/') return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>'});
    if (p.startsWith('/hub/club-arena/cards/4color/')) return route.fulfill({path:'public/cards/'+p.split('/').pop().replace('.webp','.png')});
    if (p===backdrop) return route.fulfill({path:'public'+p});
    if (/^\/(src|node_modules\/three)\/.+\.m?js$/.test(p)) return route.fulfill({path:'.'+p,contentType:'text/javascript'});
    return route.abort();
  });
  await tab.goto('https://studio.invalid/');
  await tab.evaluate(async ({plan,backdrop})=>{
    const {studio} = await import('/src/components/training/academy/filmStudio.mjs');
    const canvas = document.createElement('canvas');
    const draw = await studio(canvas,plan,backdrop,new AbortController().signal);
    const output = document.createElement('canvas');
    output.width=1920; output.height=1080;
    const ctx = output.getContext('2d');
    window.frameAt = time=>{
      const beat = draw(time,false);
      ctx.drawImage(canvas,0,0);
      const focus = beat.cards.length>0;
      const width = focus ? 1740 : 880;
      const x = focus ? 960 : 1390;
      const caption = beat.text;
      let size = focus ? 48 : 66;
      let lines;
      do {
        ctx.font = '600 '+size+'px Arial';
        lines=[''];
        for(const word of caption.split(/\s+/)) {
          const next = (lines.at(-1)+' '+word).trim();
          if(ctx.measureText(next).width>width) lines.push(word);
          else lines[lines.length-1]=next;
        }
        if (lines.length*size*1.18 <= (focus ? 225 : 770)) break;
        size-=2;
      } while(size>=20);
      ctx.textAlign='center';
      ctx.shadowBlur=16; ctx.shadowColor='black';
      ctx.fillStyle='#f4f9ff';
      const y = focus ? 1010-(lines.length-1)*size*1.18 : 550-(lines.length-1)*size*.59;
      lines.forEach((line,i)=>ctx.fillText(line,x,y+i*size*1.18,width));
      return output.toDataURL('image/jpeg',.97).split(',')[1];
    };
  },{plan,backdrop});
  encoder = spawn('ffmpeg',['-v','error','-nostdin','-n','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-i',url,
    '-map','0:v','-map','1:a','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',out],{stdio:['pipe','ignore','inherit']});
  const result = once(encoder,'close');
  for(let f=0;f<Math.ceil(duration*30);f++) {
    const jpeg = await tab.evaluate(t=>window.frameAt(t),f/30);
    if(encoder.stdin.destroyed) throw Error('Encoder stopped');
    if(!encoder.stdin.write(Buffer.from(jpeg,'base64'))) await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  const [status] = await result;
  if(status!==0) throw Error('Failed to encode '+out);
  console.log(id,num,lang,duration,out);
} finally {
  if (encoder && encoder.exitCode===null) encoder.kill();
  await browser.close();
}
