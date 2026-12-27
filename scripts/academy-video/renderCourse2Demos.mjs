#!/usr/bin/env node
/**
 * Render the twenty Course 2 demonstration videos.
 *
 *   node scripts/academy-video/renderCourse2Demos.mjs [slug ...]
 *
 * For each demonstration in src/content/academy/course2/course2Demos.mjs this
 * draws every frame of its script (course2DemoScripts.mjs) as SVG, rasterizes
 * it with rsvg-convert, and encodes a silent H.264 MP4 with ffmpeg
 * (-preset veryfast, faststart). It also writes the WebP poster, English and
 * Spanish WebVTT captions and a transcript JSON into public/academy/course2/,
 * then decodes the MP4 completely (ffmpeg -v error -f null) and fails on any
 * error.
 *
 * Narration: run scripts/academy-video/narrateCourse2Demos.py first. It
 * records every English cue with Kokoro-82M (voice af_heart) into
 * .cache/course2-narration/<slug>/<n>.wav and writes the spoken lengths to
 * course2DemoNarration.json, which stretches any frame its cue does not fit.
 * This script places each cue NARRATION_OFFSET seconds into its frame,
 * normalizes the mix to -16 LUFS (two-pass loudnorm) and muxes it as a mono
 * 48 kHz AAC track at 64 kbps, so each MP4 has exactly one audio stream.
 *
 * When only frame text changes and every cue keeps its words and timing, run
 * with --keep-audio to redraw the frames and keep each MP4's recorded
 * narration track as it is (no new recording needed):
 *
 *   node scripts/academy-video/renderCourse2Demos.mjs --keep-audio c2-seat-selection
 *
 * --keep-audio refuses when the captions' words or timing changed (other than
 * letter case): those need a new recording first.
 *
 * Look (2026-12-11, owner rules): cards are the four-colour card art of
 * public/cards (cardArt.mjs: spades black, hearts red, diamonds blue, clubs
 * green), the same cards the Course 1 clips, the Academy pages and the Club
 * Arena tables show. Every other colour comes from clipPalette.mjs
 * (#SmarterDesign: ink navy, steel rim, cobalt, ice blue, white and silver;
 * no green and no yellow), the palette the Course 1 clips use too. Every drawn string is Title Cased.
 *
 * Cache revisions: each render records a hash of what it was drawn from (the
 * script, the drawing revision, the palette and the card art it shows) in
 * course2DemoRenders.json and writes src/content/academy/course2/
 * course2DemoRevisions.mjs, so players request every re-rendered demonstration
 * under a new ?v= and no browser, offline pack or CDN keeps the older files.
 *
 *   node scripts/academy-video/renderCourse2Demos.mjs --plan
 *
 * lists the demonstrations whose published files are not a render of their
 * current hash. --stills DIR also writes a PNG of every frame.
 * .github/workflows/academy-course2-demos.yml runs both on a pull request.
 *
 * Requirements: ffmpeg (FFMPEG env or /usr/local/bin/ffmpeg) and rsvg-convert
 * with the Inter font installed.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSE2_DEMOS } from '../../src/content/academy/course2/course2Demos.mjs';
import { COURSE2_LESSONS } from '../../src/content/academy/course2/course2Curriculum.mjs';
import { COURSE2_DEMO_SCRIPTS } from './course2DemoScripts.mjs';
import { NARRATION_OFFSET, buildDemoTimeline, demoTranscript, demoVtt } from './course2DemoTimeline.mjs';
import { cardArtBytes, cardArtFile } from './cardArt.mjs';
import { CARD, INK, SD, STEEL, TABLE, TONES as PALETTE_TONES } from './clipPalette.mjs';

// The surfaces these frames use, by job, all read from the one shared palette.
const P = Object.freeze({
  navyTop: INK.canvasTop,
  navyBottom: INK.canvasBottom,
  panel: INK.sunk,
  panelEdge: INK.trackLine,
  well: INK.well,
  feltTop: TABLE.feltMid,
  feltBottom: TABLE.feltEdge,
  rail: STEEL.chromeLow,
  feltLine: TABLE.feltLine,
  steelLight: STEEL.hi,
  steel: STEEL.chromeLow,
  steelDark: STEEL.dark,
  idle: INK.idle,
  white: SD.white,
  silver: SD.silver,
  ice: SD.ice,
  iceStrong: SD.iceStrong,
  cobalt2: SD.cobalt2,
  cobalt3: SD.cobalt3,
  cardFace: CARD.stock,
  cardEdge: CARD.edge,
});
import { titleCase } from '../../src/lib/learn/titleCase.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'public', 'academy', 'course2');
const FFMPEG = process.env.FFMPEG || (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');
const W = 720;
const H = 944;
const FONT = 'Inter, DejaVu Sans, sans-serif';
const NARRATION = join(ROOT, '.cache', 'course2-narration');
const LOUDNESS = 'I=-16:TP=-1.5:LRA=11';

/**
 * What the frames are drawn with. Bump it when the look changes without a
 * script change, so every demonstration re-renders under a new revision.
 */
export const DRAWING_REVISION = 'smarterdesign-four-colour-2026-12-11';

const TONES = PALETTE_TONES;
export const TONE_NAMES = Object.freeze(Object.keys(TONES));
const tone = (name) => {
  if (name && !TONES[name]) throw new Error(`unknown tone ${name}`);
  return TONES[name] || TONES.white;
};

const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Every string drawn on a frame goes through here: Title Cased, then escaped. */
const show = (value) => esc(titleCase(value));

function wrap(text, size, width) {
  const max = Math.max(8, Math.floor(width / (size * 0.56)));
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(line);
  return lines;
}

function textBlock(x, y, text, { size = 28, weight = 600, fill = TONES.white, width = 640, anchor = 'start', lineHeight = 1.22 } = {}) {
  const lines = wrap(text, size, width);
  const svg = lines.map((line, i) => `<text x="${x}" y="${y + i * size * lineHeight}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${show(line)}</text>`).join('');
  return { svg, height: lines.length * size * lineHeight };
}

const artCache = new Map();
/** The card's four-colour art (public/cards) as a PNG data URI. */
function cardArt(code) {
  if (!artCache.has(code)) artCache.set(code, 'data:image/png;base64,' + cardArtBytes(code).toString('base64'));
  return artCache.get(code);
}

function card(x, y, code, { dim = false, hi = false } = {}) {
  const w = 96;
  const h = 134;
  let svg = `<g opacity="${dim ? 0.32 : 1}">`;
  if (hi) svg += `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="11" fill="none" stroke="${P.iceStrong}" stroke-width="5"/>`;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${P.cardFace}"/>`;
  svg += `<image x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" preserveAspectRatio="xMidYMid meet" href="${cardArt(code)}"/>`;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="none" stroke="${P.cardEdge}" stroke-width="2"/>`;
  return svg + '</g>';
}

function renderCards(visual, top) {
  let y = top;
  let svg = '';
  for (const group of visual.groups) {
    svg += textBlock(40, y + 26, group.label, { size: 24, weight: 700, fill: TONES.silver }).svg;
    y += 44;
    const n = group.cards.length;
    const start = (W - (n * 96 + (n - 1) * 16)) / 2;
    group.cards.forEach((code, i) => {
      svg += card(start + i * 112, y, code, { dim: group.dim?.includes(i), hi: group.hi?.includes(i) });
    });
    y += 160;
  }
  return { svg, height: y - top };
}

function renderStat(visual, top) {
  let y = top;
  let svg = '';
  for (const item of visual.items) {
    svg += `<rect x="40" y="${y}" width="640" height="112" rx="8" fill="${P.panel}" stroke="${P.panelEdge}" stroke-width="2"/>`;
    svg += textBlock(64, y + 38, item.label, { size: 23, weight: 600, fill: TONES.silver, width: 590 }).svg;
    svg += `<text x="64" y="${y + 92}" font-family="${FONT}" font-size="42" font-weight="800" fill="${tone(item.tone)}" style="font-variant-numeric: tabular-nums">${show(item.value)}</text>`;
    y += 128;
  }
  return { svg, height: y - top };
}

function renderBars(visual, top) {
  let y = top;
  let svg = '';
  for (const item of visual.items) {
    const width = Math.max(8, Math.round(640 * Math.min(1, item.value / item.max)));
    svg += textBlock(40, y + 28, item.label, { size: 24, weight: 600, fill: TONES.silver, width: 400 }).svg;
    svg += `<text x="680" y="${y + 30}" font-family="${FONT}" font-size="30" font-weight="800" fill="${tone(item.tone)}" text-anchor="end">${show(item.display)}</text>`;
    svg += `<rect x="40" y="${y + 46}" width="640" height="30" rx="4" fill="${P.panel}" stroke="${P.panelEdge}"/>`;
    svg += `<rect x="40" y="${y + 46}" width="${width}" height="30" rx="4" fill="${tone(item.tone)}" opacity="0.9"/>`;
    y += 104;
  }
  return { svg, height: y - top };
}

function renderFormula(visual, top) {
  const height = 40 + visual.lines.length * 52;
  let svg = `<rect x="40" y="${top}" width="640" height="${height}" rx="8" fill="${P.panel}" stroke="${P.ice}" stroke-width="2"/>`;
  visual.lines.forEach((line, i) => {
    const last = i === visual.lines.length - 1;
    svg += `<text x="360" y="${top + 58 + i * 52}" font-family="${FONT}" font-size="${last ? 34 : 30}" font-weight="${last ? 800 : 600}" fill="${last ? TONES.ice : TONES.white}" text-anchor="middle">${show(line)}</text>`;
  });
  return { svg, height: height + 20 };
}

function renderList(visual, top) {
  let y = top;
  let svg = '';
  visual.items.forEach((item, i) => {
    const done = i < (visual.done || 0);
    svg += `<rect x="40" y="${y}" width="44" height="44" rx="6" fill="${done ? P.cobalt2 : P.panel}" stroke="${done ? P.ice : P.idle}" stroke-width="3"/>`;
    if (done) svg += `<path d="M ${50} ${y + 23} l 9 10 l 17 -20" fill="none" stroke="${P.white}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const block = textBlock(104, y + 32, item, { size: 28, weight: 600, fill: TONES.white, width: 570 });
    svg += block.svg;
    y += Math.max(64, block.height + 28);
  });
  return { svg, height: y - top };
}

function renderTable(visual, top) {
  const cx = 360;
  const cy = top + 215;
  let svg = `<defs><radialGradient id="felt" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="${P.feltTop}"/><stop offset="1" stop-color="${P.feltBottom}"/></radialGradient></defs>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="250" ry="150" fill="url(#felt)" stroke="${P.rail}" stroke-width="8"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="226" ry="128" fill="none" stroke="${P.feltLine}" stroke-opacity="0.6" stroke-width="2"/>`;
  const seats = visual.seats;
  seats.forEach((seat, i) => {
    const angle = (i * Math.PI * 2) / seats.length + Math.PI / 2 + Math.PI / seats.length;
    const x = cx + 300 * Math.cos(angle);
    const y = cy + 185 * Math.sin(angle);
    const active = visual.active?.includes(seat);
    const hero = visual.hero === seat;
    svg += `<circle cx="${x}" cy="${y}" r="44" fill="${active ? P.cobalt3 : P.panel}" stroke="${hero ? P.iceStrong : active ? P.ice : P.idle}" stroke-width="${hero ? 6 : 3}"/>`;
    svg += `<text x="${x}" y="${y + 9}" font-family="${FONT}" font-size="24" font-weight="800" fill="${TONES.white}" text-anchor="middle">${show(seat)}</text>`;
    const tag = visual.tags?.[seat];
    if (tag) {
      const ty = y + (Math.sin(angle) > 0 ? 74 : -58);
      const tx = Math.min(W - 82, Math.max(82, x));
      svg += `<rect x="${tx - 62}" y="${ty - 28}" width="124" height="38" rx="6" fill="${P.well}" stroke="${P.ice}"/>`;
      svg += `<text x="${tx}" y="${ty}" font-family="${FONT}" font-size="22" font-weight="800" fill="${TONES.ice}" text-anchor="middle">${show(tag)}</text>`;
    }
    if (hero) svg += `<text x="${x}" y="${y + (Math.sin(angle) > 0 ? -54 : 70)}" font-family="${FONT}" font-size="20" font-weight="800" fill="${TONES.ice}" text-anchor="middle">${show('You')}</text>`;
  });
  return { svg, height: 470 };
}

const RENDERERS = { cards: renderCards, stat: renderStat, bars: renderBars, formula: renderFormula, list: renderList, table: renderTable };

export function frameSvg({ entry, lesson, frame, index, count }) {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.navyTop}"/><stop offset="1" stop-color="${P.navyBottom}"/></linearGradient>
  <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.steelLight}"/><stop offset="0.5" stop-color="${P.steelDark}"/><stop offset="1" stop-color="${P.steel}"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="8" fill="none" stroke="url(#steel)" stroke-width="4"/>`;
  svg += `<text x="40" y="64" font-family="${FONT}" font-size="22" font-weight="700" fill="${P.silver}" letter-spacing="1">${show(`Course 2 · Day ${lesson.day}`)}</text>`;
  const title = textBlock(40, 108, entry.title.en, { size: 30, weight: 800, fill: TONES.white });
  svg += title.svg;
  let y = 108 + title.height + 26;
  svg += `<line x1="40" y1="${y - 8}" x2="680" y2="${y - 8}" stroke="${P.panelEdge}" stroke-width="2"/>`;
  const heading = textBlock(40, y + 40, frame.heading, { size: 34, weight: 800, fill: P.ice });
  svg += heading.svg;
  y += 40 + heading.height + 20;
  for (const visual of frame.visuals) {
    const render = RENDERERS[visual.type];
    if (!render) throw new Error(`Unknown visual type ${visual.type} in ${entry.slug}`);
    const out = render(visual, y);
    svg += out.svg;
    y += out.height + 12;
  }
  if (y > H - 70) throw new Error(`${entry.slug} frame ${index + 1} overflows (${Math.round(y)}px)`);
  const dots = Array.from({ length: count }, (_, i) =>
    `<circle cx="${360 - (count - 1) * 14 + i * 28}" cy="${H - 42}" r="7" fill="${i === index ? P.iceStrong : P.panelEdge}"/>`).join('');
  svg += dots + '</svg>';
  return svg;
}

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

/** Mix the cue recordings onto one track, each at its frame start plus the offset. */
function narrationTrack(entry, script, work) {
  const inputs = [];
  const chains = [];
  let at = 0;
  script.forEach((frame, i) => {
    const wav = join(NARRATION, entry.slug, `${i + 1}.wav`);
    if (!existsSync(wav)) throw new Error(`${entry.slug}: missing ${wav}; run narrateCourse2Demos.py first`);
    inputs.push('-i', wav);
    const ms = Math.round((at + NARRATION_OFFSET) * 1000);
    chains.push(`[${i}:a]aresample=48000,adelay=${ms}:all=1[a${i}]`);
    at += frame.dur;
  });
  const mix = `${chains.join(';')};${script.map((_, i) => `[a${i}]`).join('')}amix=inputs=${script.length}:normalize=0:duration=longest,apad=whole_dur=${entry.seconds},atrim=0:${entry.seconds}[out]`;
  const raw = join(work, 'narration.wav');
  run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-filter_complex', mix, '-map', '[out]', '-ac', '1', '-ar', '48000', raw]);
  const probe = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', raw, '-af', `loudnorm=${LOUDNESS}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  if (probe.status !== 0) throw probe.error || new Error(probe.stderr);
  const measured = readDemoLoudness(probe.stderr);
  return {
    path: raw,
    filter: `loudnorm=${LOUDNESS}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true,aresample=48000`,
  };
}

// FFmpeg may append stream statistics after the loudnorm report.
export function readDemoLoudness(log) {
  const start = log.lastIndexOf('{');
  return JSON.parse(log.slice(start, log.indexOf('}', start) + 1));
}

// ------------------------------------------------- renders and revisions ---

const RENDERS_FILE = join(ROOT, 'scripts', 'academy-video', 'course2DemoRenders.json');
const REVISIONS_FILE = join(ROOT, 'src', 'content', 'academy', 'course2', 'course2DemoRevisions.mjs');

/** A hash of everything a demonstration's pictures are drawn from. */
export function demoPictureHash(slug, script = COURSE2_DEMO_SCRIPTS[slug]) {
  const hash = createHash('sha256').update(JSON.stringify({ slug, script, drawing: DRAWING_REVISION, palette: P, tones: TONES }));
  const cards = [...new Set(script.flatMap((frame) => frame.visuals.flatMap((v) => (v.groups || []).flatMap((g) => g.cards))))].sort();
  for (const code of cards) hash.update(cardArtFile(code)).update(cardArtBytes(code));
  return hash.digest('hex').slice(0, 16);
}

export function readDemoRenders() {
  return existsSync(RENDERS_FILE) ? JSON.parse(readFileSync(RENDERS_FILE, 'utf8')) : { demos: {} };
}

export function demoRevisionsSource(renders = readDemoRenders()) {
  const entries = Object.entries(renders.demos || {}).sort(([a], [b]) => a.localeCompare(b));
  return '// Generated by scripts/academy-video/renderCourse2Demos.mjs from course2DemoRenders.json.\n' +
    '// Each Course 2 demonstration file is requested as <file>?v=<revision>; a re-render changes it.\n' +
    'export const COURSE2_DEMO_REVISIONS = Object.freeze({\n' +
    entries.map(([slug, hash]) => `  '${slug}': '${String(hash).slice(0, 10)}',\n`).join('') + '});\n';
}

function recordRender(slug) {
  const renders = readDemoRenders();
  renders.demos = Object.fromEntries(Object.entries({ ...renders.demos, [slug]: demoPictureHash(slug) }).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(RENDERS_FILE, JSON.stringify(renders, null, 2) + '\n');
  writeFileSync(REVISIONS_FILE, demoRevisionsSource(renders));
}

/** Demonstrations whose published files are not a render of their current pictures. */
export function staleDemos(renders = readDemoRenders()) {
  return COURSE2_DEMOS.filter((entry) => renders.demos?.[entry.slug] !== demoPictureHash(entry.slug)).map((entry) => entry.slug);
}

/** --keep-audio is safe only when the spoken words and their timing are unchanged (letter case aside). */
function assertSameSpeech(entry, timeline) {
  const path = join(OUT, `${entry.slug}.vtt`);
  const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
  if (before.toLowerCase() !== demoVtt(timeline, 'en').toLowerCase()) {
    throw new Error(`${entry.slug}: the English cues changed; record them with narrateCourse2Demos.py and render without --keep-audio`);
  }
}

function renderDemo(entry, { keepAudio = false, stills = null } = {}) {
  const script = COURSE2_DEMO_SCRIPTS[entry.slug];
  if (!script) throw new Error(`No script for ${entry.slug}`);
  const lesson = COURSE2_LESSONS.find((item) => item.id === entry.lessonId);
  if (!lesson) throw new Error(`No lesson ${entry.lessonId}`);
  const timeline = buildDemoTimeline(script);
  if (timeline.seconds !== entry.seconds) throw new Error(`${entry.slug}: script runs ${timeline.seconds}s, mapping says ${entry.seconds}s`);
  if (keepAudio) assertSameSpeech(entry, timeline);
  const work = mkdtempSync(join(tmpdir(), 'c2demo-'));
  try {
    const list = [];
    script.forEach((frame, index) => {
      const svgPath = join(work, `f${index}.svg`);
      const pngPath = join(work, `f${index}.png`);
      writeFileSync(svgPath, frameSvg({ entry, lesson, frame, index, count: script.length }));
      run('rsvg-convert', [svgPath, '-o', pngPath]);
      if (stills) copyFileSync(pngPath, join(stills, `${entry.slug}-${index + 1}.png`));
      list.push(`file '${pngPath}'`, `duration ${frame.dur}`);
    });
    list.push(`file '${join(work, `f${script.length - 1}.png`)}'`);
    writeFileSync(join(work, 'list.txt'), list.join('\n') + '\n');
    const mp4 = join(OUT, `${entry.slug}.mp4`);
    const video = ['-vf', `fps=12,fade=t=in:st=0:d=0.4,fade=t=out:st=${entry.seconds - 0.5}:d=0.5,format=yuv420p`,
      '-t', String(entry.seconds), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-tune', 'stillimage'];
    if (keepAudio) {
      if (!existsSync(mp4)) throw new Error(`${entry.slug}: --keep-audio needs the existing ${mp4}`);
      const previous = join(work, 'previous.mp4');
      copyFileSync(mp4, previous);
      run(FFMPEG, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-i', previous,
        '-map', '0:v:0', '-map', '1:a:0', ...video, '-c:a', 'copy', '-movflags', '+faststart', mp4]);
    } else {
      const narration = narrationTrack(entry, script, work);
      run(FFMPEG, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'list.txt'), '-i', narration.path,
        '-af', narration.filter, '-map', '0:v:0', '-map', '1:a:0', ...video,
        '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '48000',
        '-movflags', '+faststart', mp4]);
    }
    run(FFMPEG, ['-y', '-v', 'error', '-i', join(work, `f${Math.min(1, script.length - 1)}.png`),
      '-c:v', 'libwebp', '-quality', '78', join(OUT, `${entry.slug}.webp`)]);
    writeFileSync(join(OUT, `${entry.slug}.vtt`), demoVtt(timeline, 'en'));
    writeFileSync(join(OUT, `${entry.slug}.es.vtt`), demoVtt(timeline, 'es'));
    writeFileSync(join(OUT, `${entry.slug}.transcript.json`), JSON.stringify(demoTranscript(entry, timeline), null, 2) + '\n');
    // Decode every frame; any decoder complaint fails the render.
    const decode = spawnSync(FFMPEG, ['-v', 'error', '-i', mp4, '-f', 'null', '-'], { encoding: 'utf8' });
    if (decode.status !== 0 || decode.stderr.trim()) throw new Error(`${entry.slug} did not decode cleanly: ${decode.stderr}`);
    recordRender(entry.slug);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  if (args.includes('--plan')) {
    for (const slug of staleDemos()) console.log(slug);
    process.exit(0);
  }
  mkdirSync(OUT, { recursive: true });
  const keepAudio = args.includes('--keep-audio');
  const stillsAt = args.indexOf('--stills');
  const stills = stillsAt >= 0 ? args[stillsAt + 1] : null;
  if (stillsAt >= 0 && (!stills || stills.startsWith('--'))) throw new Error('--stills needs a folder');
  if (stills) mkdirSync(stills, { recursive: true });
  const only = new Set(args.filter((arg, i) => !arg.startsWith('--') && !(stillsAt >= 0 && i === stillsAt + 1)));
  for (const entry of COURSE2_DEMOS) {
    if (only.size && !only.has(entry.slug)) continue;
    renderDemo(entry, { keepAudio, stills });
    console.log('rendered', entry.slug);
  }
}
