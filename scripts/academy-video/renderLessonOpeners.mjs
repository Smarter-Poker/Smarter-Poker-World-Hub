// Run from the repository root with a directory of content-addressed English
// Academy recordings. Only lesson openings are needed. No learner data.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import sharp from 'sharp';
import { ALL_LESSON_CONTENT } from '../../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../../src/components/training/academy/lessonReaderPages.mjs';
import { renderedSentences } from '../../src/lib/academy/readAlong.mjs';
import { buildNarrationCatalog } from '../academy-voice/exportNarrationManifest.mjs';
import { cardArtBytes } from './cardArt.mjs';
import scenes from '../../src/content/academy/openerScenes.json' with { type: 'json' };
import timings from '../academy-voice/voiceTimings.json' with { type: 'json' };

const out = 'public/academy/openers';
const audio = process.argv[2];
const lessons = { ...ALL_LESSON_CONTENT, ...COURSE2_LESSON_CONTENT };
const stamp = ms => new Date(ms).toISOString().slice(11, 23);
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function label(text, y, size, color = '#f5faff') {
  return '<text x="360" y="' + y + '" fill="' + color + '" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="' + size + '">' + escape(text) + '</text>';
}
function lines(text, middle, maxSize, maxRows) {
  for (let size = maxSize; size >= 19; size--) {
    const rows = [''];
    for (const word of text.split(/\s+/)) {
      const candidate = (rows.at(-1) + ' ' + word).trim();
      if (candidate.length * size * .57 > 635) rows.push(word);
      else rows[rows.length - 1] = candidate;
    }
    if (rows.length <= maxRows) return rows.map((row, i) =>
      label(row, middle + (i - (rows.length - 1) / 2) * size * 1.18 + size * .32, size)).join('');
  }
  throw Error('Split this cue: ' + text);
}
function svg(content) {
  return Buffer.from('<svg width="720" height="840" xmlns="http://www.w3.org/2000/svg">' + content + '</svg>');
}
async function render({ key, text, hash, lessonId }) {
  const file = out + '/' + key;
  const page = buildLessonReaderPages(lessons[lessonId])[0];
  const cues = renderedSentences(text);
  const spans = timings[hash];
  if (spans?.length !== cues.length) throw Error(key + ' needs measured narration');
  const picture = await sharp('public/images/smarterdesign/headers/' + scenes[key] + '-scene.webp')
    .resize(720, 350, { position: 'right' }).png().toBuffer();
  const backdrop = await sharp({ create: { width: 720, height: 840, channels: 3, background: '#061426' } })
    .composite([{ input: picture, left: 0, top: 0 }, { input: svg(
      '<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#00122c" stop-opacity=".15"/><stop offset="1" stop-color="#061426"/></linearGradient></defs><rect width="720" height="350" fill="url(#g)"/>' +
      lines(page.title, 303, 44, 2) + '<rect y="371" x="60" width="600" height="2" fill="#689dc6"/>') }]).png().toBuffer();
  const groups = page.examples ? [['Rank And Suit', page.examples[0].cards]] :
    [['Your Cards', page.cards?.hero], ['Board', page.cards?.board], ['Opponent', page.cards?.villain]].filter(([, cards]) => cards?.length);
  const cards = await Promise.all(groups.map(async ([name, codes]) => {
    const art = await Promise.all(codes.map(async (code, i) => ({
      input: await sharp(cardArtBytes(code)).resize(104, 146).png().toBuffer(),
      left: 308 + (2 * i - codes.length + 1) * 58, top: 442,
    })));
    return { name, art };
  }));
  const fps = 15;
  const proc = spawn('ffmpeg', ['-nostdin','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-i','pipe:0','-i',audio+'/'+hash+'.m4a',
    '-vf',"fade=in:d=0.22",'-c:v','libx264','-threads','3','-preset','veryfast','-crf','24','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',file+'.mp4'], {stdio:['pipe','ignore','inherit']});
  const exit = once(proc, 'close');
  let frame = 0, group = 0;
  const vtt = ['WEBVTT\n'];
  for (const [i, cue] of cues.entries()) {
    const [start, end] = spans[i];
    vtt.push(stamp(start)+' --> '+stamp(end)+'\n'+cue.text+'\n');
    if (/^Shared cards/i.test(cue.text)) group = cards.findIndex(g => g.name === 'Board');
    if (/^Opponent/i.test(cue.text)) group = cards.findIndex(g => g.name === 'Opponent');
    let hand = cards[group] || cards[0];
    if (key === 'follow-the-deal' && i >= cues.length - 3) {
      const count = i - cues.length + 6;
      hand = { name: ['Flop', 'Turn', 'River'][count-3] + ' · ' + count + ' Board Cards',
        art: cards[1].art.slice(0,count) };
    }
    const lastLabel = page.situation?.[1]?.[0];
    const second = lastLabel && cues.findIndex(c => c.text.startsWith(lastLabel));
    const prompt = page.situation?.[i < (second > 0 ? second : cues.length / 2) ? 0 : 1];
    const focus = hand ? label(hand.name, 418, 27, '#86daff') :
      prompt ? label(prompt[0], 426, Math.min(30, Math.floor(1020 / prompt[0].length)), '#86daff') + lines(prompt[1], 514, 37, 3) :
      lines(i === 0 && cues.length > 1 ? cues[1].text : cue.text, 490, 36, 5);
    const marks = cues.map((_, j) => '<rect x="'+(48+j*624/cues.length)+'" y="618" width="'+(624/cues.length-5)+'" height="7" rx="3" fill="'+(j<=i?'#86daff':'#284562')+'"/>').join('');
    const image = await sharp(backdrop).composite([{ input: svg(focus + marks) }, ...hand?.art || []]).jpeg({quality:94}).toBuffer();
    const until = Math.ceil(((spans[i+1]?.[0] ?? end+350) / 1000) * fps);
    for (;frame < until; frame++) if (!proc.stdin.write(image)) await once(proc.stdin,'drain');
  }
  proc.stdin.end();
  if ((await exit)[0]) throw Error(key);
  fs.writeFileSync(file+'.vtt',vtt.join('\n'));
  console.log(key, frame);
}
fs.mkdirSync(out,{recursive:true});
const queue = (await buildNarrationCatalog()).filter(r => r.lang === 'en' && !r.pageIndex && (!process.argv[3] || r.key === process.argv[3] || (process.argv[3] === '--missing' && !fs.existsSync(out + '/' + r.key + '.vtt'))));
await Promise.all(Array.from({length:3},async () => { while(queue.length) await render(queue.shift()); }));
