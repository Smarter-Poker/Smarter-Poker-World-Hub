#!/usr/bin/env node
/**
 * Render the product demo videos from the pictures capture.mjs filmed.
 *
 *   CHROMIUM=/path/to/chrome node scripts/product-video/render.mjs [slug ...]
 *   ... render.mjs --stills DIR [slug]   one still per step, no encoding
 *   ... render.mjs --sound [slug]        add the narration to a finished film
 *
 * 1920x1080, 30 fps, H.264, faststart. The page itself is never redrawn: it is
 * the filmed picture, moved under a camera, with a ring where it was tapped.
 *
 * Narration: narrate.py records each cue with the Academy's Kokoro voice into
 * .cache/product-narration/<slug>/. While those recordings do not exist the
 * film ships silent, with the narration drawn on every frame and in the
 * captions. `--sound` mixes them (-16 LUFS, one mono AAC stream) and copies
 * the picture, so nothing is drawn again.
 */
import { createRequire } from 'node:module';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SD, INK, STEEL } from '../academy-video/clipPalette.mjs';
import { NARRATION_OFFSET, STORYBOARDS, timeline, vtt } from './storyboards.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'public', 'videos', 'product');
const FPS = 30;
const LOUDNESS = 'I=-16:TP=-1.5:LRA=11';
const VIEW = { x: 640, y: 40, w: 1240, h: 850 };
const ffmpeg = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
const cacheOf = (slug) => join(ROOT, '.cache', 'product-video', slug);

const stage = (slug, film, board) => `<!DOCTYPE html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{width:1920px;height:1080px;overflow:hidden;background:radial-gradient(1200px 700px at 300px 0,${INK.glow}66,transparent),linear-gradient(${INK.canvasTop},${INK.canvasBottom});color:${SD.white};font-family:Inter,sans-serif}
#brand{position:absolute;left:56px;top:48px;font:700 34px Inter;letter-spacing:.01em}#brand i{font-style:normal;color:${SD.ice}}
#left{position:absolute;left:56px;top:250px;width:548px}
h1{font:800 82px/1.04 "Roboto Condensed",Roboto,sans-serif;font-stretch:75%;letter-spacing:-.005em;text-wrap:balance}
#support{margin-top:28px;padding-top:26px;border-top:3px solid ${SD.cobalt1};font:500 36px/1.3 Inter;color:${SD.silver};overflow-wrap:anywhere}#support.link{white-space:pre;color:${SD.iceStrong};font-weight:700;font-size:33px}
#sample{position:absolute;left:56px;top:808px;padding:14px 24px;border:2px solid ${SD.ice};background:${INK.pill};color:${SD.white};font:700 32px Inter}
#view{position:absolute;left:${VIEW.x}px;top:${VIEW.y}px;width:${VIEW.w}px;height:${VIEW.h}px;overflow:hidden;background:${INK.canvasBottom};box-shadow:0 0 0 3px ${STEEL.low},0 0 0 5px ${STEEL.edge},0 24px 60px ${INK.shadow}}
#view img{position:absolute;left:0;top:0;transform-origin:0 0;width:${film.width}px;height:${film.height}px;will-change:transform}
#ring{position:absolute;width:96px;height:96px;margin:-48px;border-radius:50%;border:7px solid ${SD.iceStrong};background:${SD.iceStrong}33}
#say{position:absolute;left:40px;right:40px;top:916px;height:132px;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 50px;background:${INK.narration};border:2px solid ${STEEL.low};font:600 42px/1.24 Inter;text-wrap:balance}
#bar{position:absolute;left:0;bottom:0;height:8px;background:${SD.cobalt1}}
</style><div id=brand>Smarter<i>.Poker</i></div><div id=left><h1 id=h></h1><p id=support></p></div>${board.sample ? '<div id=sample>Sample Data</div>' : ''}
<div id=view>${Object.keys(film.shots).map((n) => `<img id="s-${n}" src="${pathToFileURL(join(cacheOf(slug), n + '.jpg'))}">`).join('')}<div id=ring></div></div><div id=say></div><div id=bar></div>
<script>
const V=${JSON.stringify(VIEW)},film=${JSON.stringify(film)},scenes=${JSON.stringify(board.scenes)};
let at=0,flat=[];scenes.forEach((s,i)=>{const d=s.seconds/s.steps.length;s.steps.forEach((n,j)=>{flat.push({scene:i,shot:n,start:at+j*d,end:at+(j+1)*d,first:j===0,pan:s.pan,box:s.focus?.[n]})});at+=s.seconds});
const total=at,ease=x=>{x=Math.min(1,Math.max(0,x));return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2},mix=(a,b,k)=>a+(b-a)*k,$=id=>document.getElementById(id);
function camera(step,t){const o=step.box,f=o?{x:o[0],y:o[1],w:o[2],h:o[3]}:film.shots[step.shot].focus,wide=Math.min(film.width,f.w+28);
 const fit=Math.min(3,V.w/wide,V.h/(f.h+28)),z=step.pan?Math.min(3,V.w/wide):fit;let cx=f.x+f.w/2,cy=f.y+f.h/2;
 if(step.pan){const half=V.h/z/2-14,k=ease((t-step.start-1.4)/(step.end-step.start-2.8));cy=mix(f.y+half,f.y+f.h-half,k)}
 const seen=V.h/z;cy=Math.min(film.height-seen/2,Math.max(seen/2,cy));if(film.width*z>=V.w)cx=Math.min(film.width-V.w/z/2,Math.max(V.w/z/2,cx));else cx=film.width/2;
 return{z,x:V.w/2-cx*z,y:V.h/2-cy*z}}
window.render=t=>{let i=flat.findIndex(s=>t<s.end);if(i<0)i=flat.length-1;const s=flat[i],p=flat[i-1],sc=scenes[s.scene];
 const c=camera(s,t),k=p?ease((t-s.start)/.7):1,q=p?camera(p,p.end):c;const cam={z:mix(q.z,c.z,k),x:mix(q.x,c.x,k),y:mix(q.y,c.y,k)};
 const fade=p&&p.shot!==s.shot?Math.min(1,(t-s.start)/.3):1;
 for(const n in film.shots){const e=$('s-'+n),on=n===s.shot?1:(p&&n===p.shot&&fade<1?1:0);e.style.visibility=on?'visible':'hidden';e.style.zIndex=n===s.shot?2:1;e.style.opacity=n===s.shot?fade:1;e.style.transform=\`translate(\${cam.x}px,\${cam.y}px) scale(\${cam.z})\`}
 const tap=film.shots[s.shot].tap,last=i===flat.length-1,age=t-(s.end-.75),r=$('ring');const next=flat[i+1];
 if(tap&&!last&&age>=0&&next&&!next.first||tap&&s.first===false&&age>=0){const g=Math.min(1,age/.35);r.style.visibility='visible';r.style.zIndex=3;r.style.left=cam.x+tap.x*cam.z+'px';r.style.top=cam.y+tap.y*cam.z+'px';r.style.transform=\`scale(\${mix(1.7,1,ease(g))})\`;r.style.opacity=g}else r.style.visibility='hidden';
 const inn=Math.min(1,(t-flat.find(f=>f.scene===s.scene).start)/.35),show=s.scene===0?1:inn;
 $('h').textContent=sc.headline;$('support').textContent=sc.support;$('support').className=sc.link?'link':'';$('say').textContent=sc.say;$('left').style.opacity=show;$('left').style.transform=\`translateY(\${(1-ease(show))*18}px)\`;$('say').style.color=\`rgba(242,247,255,\${mix(.35,1,show)})\`;
 $('bar').style.width=t/total*1920+'px'};
window.steps=flat;window.total=total;
</script>`;

/** A figure the narration states must be on the filmed page. */
function prove(slug, film) {
  const facts = JSON.stringify(film.facts);
  for (const text of STORYBOARDS[slug].proof) if (!facts.includes(text)) throw new Error(`${slug}: the filmed page does not say ${text}`);
  for (const item of STORYBOARDS[slug].scenes) for (const shot of item.steps) if (!film.shots[shot]) throw new Error(`${slug}: ${shot} was not filmed`);
}

function narration(slug) {
  const folder = join(ROOT, '.cache', 'product-narration', slug);
  const files = STORYBOARDS[slug].scenes.map((_, i) => join(folder, `${i + 1}.wav`));
  return files.every(existsSync) ? files : null;
}

function addSound(slug) {
  const files = narration(slug);
  if (!files) throw new Error(`${slug}: run narrate.py first`);
  const { seconds, cues } = timeline(slug);
  const lengths = files.map((file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' })));
  cues.forEach((cue, i) => { if (NARRATION_OFFSET + lengths[i] > cue.end - cue.start) throw new Error(`${slug} cue ${i + 1}: ${lengths[i]}s of speech does not fit its scene; give the scene more seconds and render again`); });
  const chains = cues.map((cue, i) => `[${i}:a]aresample=48000,adelay=${Math.round((cue.start - 0.1 + NARRATION_OFFSET) * 1000)}:all=1[a${i}]`).join(';');
  const raw = join(cacheOf(slug), 'narration.wav');
  ffmpeg([...files.flatMap((file) => ['-i', file]), '-filter_complex', `${chains};${cues.map((_, i) => `[a${i}]`).join('')}amix=inputs=${cues.length}:normalize=0:duration=longest,apad=whole_dur=${seconds},atrim=0:${seconds}[out]`, '-map', '[out]', '-ac', '1', raw]);
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-i', raw, '-af', `loudnorm=${LOUDNESS}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = JSON.parse(probe.stderr.slice(probe.stderr.lastIndexOf('{')));
  const mp4 = join(OUT, `${slug}.mp4`);
  const next = join(cacheOf(slug), 'with-sound.mp4');
  ffmpeg(['-i', mp4, '-i', raw, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', `loudnorm=${LOUDNESS}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`,
    '-c:a', 'aac', '-b:a', '80k', '-ac', '1', '-movflags', '+faststart', next]);
  renameSync(next, mp4);
  console.log(slug, 'narrated; set narrated: true in src/content/product/videos.mjs');
}

async function draw(slug, browser, stills) {
  const board = STORYBOARDS[slug];
  const film = JSON.parse(readFileSync(join(cacheOf(slug), 'shots.json'), 'utf8'));
  prove(slug, film);
  film.shots = Object.fromEntries(Object.entries(film.shots).filter(([name]) => board.scenes.some((s) => s.steps.includes(name))));
  const html = join(cacheOf(slug), 'stage.html');
  writeFileSync(html, stage(slug, film, board));
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(pathToFileURL(html).href);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]));
  const frame = async (t) => { await page.evaluate((time) => window.render(time), t); return page.screenshot({ type: 'jpeg', quality: 92 }); };
  const steps = await page.evaluate(() => window.steps);
  if (stills) {
    mkdirSync(stills, { recursive: true });
    for (const [i, step] of steps.entries()) writeFileSync(join(stills, `${slug}-${String(i + 1).padStart(2, '0')}.jpg`), await frame(step.end - 0.2));
    return page.close();
  }
  const { seconds } = timeline(slug);
  const part = join(cacheOf(slug), 'film.mp4');
  const encoder = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
    '-vf', 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-g', '90', '-movflags', '+faststart', part], { stdio: ['pipe', 'inherit', 'inherit'] });
  const finished = new Promise((done, fail) => encoder.on('close', (code) => (code ? fail(new Error(`ffmpeg ${code}`)) : done())));
  for (let n = 0; n < seconds * FPS; n += 1) {
    if (!encoder.stdin.write(await frame(n / FPS))) await new Promise((next) => encoder.stdin.once('drain', next));
  }
  encoder.stdin.end();
  await finished;
  mkdirSync(OUT, { recursive: true });
  renameSync(part, join(OUT, `${slug}.mp4`));
  const posterStep = steps.find((step) => step.shot === board.poster);
  writeFileSync(join(cacheOf(slug), 'poster.jpg'), await frame(posterStep.end - 1));
  ffmpeg(['-i', join(cacheOf(slug), 'poster.jpg'), '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libwebp', '-quality', '82', join(OUT, `${slug}.webp`)]);
  writeFileSync(join(OUT, `${slug}.vtt`), vtt(slug));
  const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', join(OUT, `${slug}.mp4`), '-f', 'null', '-'], { encoding: 'utf8' });
  if (decode.status !== 0 || decode.stderr.trim()) throw new Error(`${slug} did not decode cleanly: ${decode.stderr}`);
  console.log('rendered', slug, `${seconds}s`);
  await page.close();
  if (narration(slug)) addSound(slug);
}

const args = process.argv.slice(2);
const stillsAt = args.indexOf('--stills');
const stills = stillsAt >= 0 ? args.splice(stillsAt, 2)[1] : null;
const sound = args.includes('--sound');
const slugs = args.filter((arg) => !arg.startsWith('--'));
const wanted = slugs.length ? slugs : Object.keys(STORYBOARDS);
if (sound) wanted.forEach(addSound);
else {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try { for (const slug of wanted) await draw(slug, browser, stills); } finally { await browser.close(); }
}
