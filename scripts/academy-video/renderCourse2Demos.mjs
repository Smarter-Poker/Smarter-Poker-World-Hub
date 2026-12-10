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
 * Requirements: ffmpeg (FFMPEG env or /usr/local/bin/ffmpeg) and rsvg-convert
 * with the Inter font installed.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSE2_DEMOS } from '../../src/content/academy/course2/course2Demos.mjs';
import { COURSE2_LESSONS } from '../../src/content/academy/course2/course2Curriculum.mjs';
import { COURSE2_DEMO_SCRIPTS } from './course2DemoScripts.mjs';
import { NARRATION_OFFSET, buildDemoTimeline, demoTranscript, demoVtt } from './course2DemoTimeline.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'public', 'academy', 'course2');
const FFMPEG = process.env.FFMPEG || (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');
const W = 720;
const H = 944;
const FONT = 'Inter, DejaVu Sans, sans-serif';
const NARRATION = join(ROOT, '.cache', 'course2-narration');
const LOUDNESS = 'I=-16:TP=-1.5:LRA=11';

const TONES = {
  white: '#F8FAFC',
  ice: '#BAE6FD',
  cyan: '#38BDF8',
  green: '#4ADE80',
  red: '#F87171',
};
const tone = (name) => TONES[name] || TONES.white;

const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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
  const svg = lines.map((line, i) => `<text x="${x}" y="${y + i * size * lineHeight}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(line)}</text>`).join('');
  return { svg, height: lines.length * size * lineHeight };
}

const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
const RED = new Set(['h', 'd']);

function card(x, y, code, { dim = false, hi = false } = {}) {
  const rank = code.slice(0, -1).replace('T', '10');
  const suit = code.slice(-1);
  const ink = RED.has(suit) ? '#DC2626' : '#0F172A';
  return `<g opacity="${dim ? 0.32 : 1}">
    <rect x="${x}" y="${y}" width="96" height="134" rx="8" fill="#F8FAFC" stroke="${hi ? TONES.cyan : '#94A3B8'}" stroke-width="${hi ? 5 : 2}"/>
    <text x="${x + 12}" y="${y + 38}" font-family="${FONT}" font-size="32" font-weight="800" fill="${ink}">${esc(rank)}</text>
    <text x="${x + 48}" y="${y + 104}" font-family="DejaVu Sans, ${FONT}" font-size="58" fill="${ink}" text-anchor="middle">${SUIT[suit]}</text>
  </g>`;
}

function renderCards(visual, top) {
  let y = top;
  let svg = '';
  for (const group of visual.groups) {
    svg += textBlock(40, y + 26, group.label, { size: 24, weight: 700, fill: TONES.ice }).svg;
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
    svg += `<rect x="40" y="${y}" width="640" height="112" rx="8" fill="#0B1B2E" stroke="#1E3A5F" stroke-width="2"/>`;
    svg += textBlock(64, y + 38, item.label, { size: 23, weight: 600, fill: TONES.ice, width: 590 }).svg;
    svg += `<text x="64" y="${y + 92}" font-family="${FONT}" font-size="42" font-weight="800" fill="${tone(item.tone)}" style="font-variant-numeric: tabular-nums">${esc(item.value)}</text>`;
    y += 128;
  }
  return { svg, height: y - top };
}

function renderBars(visual, top) {
  let y = top;
  let svg = '';
  for (const item of visual.items) {
    const width = Math.max(8, Math.round(640 * Math.min(1, item.value / item.max)));
    svg += textBlock(40, y + 28, item.label, { size: 24, weight: 600, fill: TONES.ice, width: 400 }).svg;
    svg += `<text x="680" y="${y + 30}" font-family="${FONT}" font-size="30" font-weight="800" fill="${tone(item.tone)}" text-anchor="end">${esc(item.display)}</text>`;
    svg += `<rect x="40" y="${y + 46}" width="640" height="30" rx="4" fill="#0B1B2E" stroke="#1E3A5F"/>`;
    svg += `<rect x="40" y="${y + 46}" width="${width}" height="30" rx="4" fill="${tone(item.tone)}" opacity="0.9"/>`;
    y += 104;
  }
  return { svg, height: y - top };
}

function renderFormula(visual, top) {
  const height = 40 + visual.lines.length * 52;
  let svg = `<rect x="40" y="${top}" width="640" height="${height}" rx="8" fill="#0B1B2E" stroke="${TONES.cyan}" stroke-width="2"/>`;
  visual.lines.forEach((line, i) => {
    const last = i === visual.lines.length - 1;
    svg += `<text x="360" y="${top + 58 + i * 52}" font-family="${FONT}" font-size="${last ? 34 : 30}" font-weight="${last ? 800 : 600}" fill="${last ? TONES.green : TONES.white}" text-anchor="middle">${esc(line)}</text>`;
  });
  return { svg, height: height + 20 };
}

function renderList(visual, top) {
  let y = top;
  let svg = '';
  visual.items.forEach((item, i) => {
    const done = i < (visual.done || 0);
    svg += `<rect x="40" y="${y}" width="44" height="44" rx="6" fill="${done ? 'rgba(74,222,128,0.18)' : '#0B1B2E'}" stroke="${done ? TONES.green : '#475569'}" stroke-width="3"/>`;
    if (done) svg += `<path d="M ${50} ${y + 23} l 9 10 l 17 -20" fill="none" stroke="${TONES.green}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const block = textBlock(104, y + 32, item, { size: 28, weight: 600, fill: TONES.white, width: 570 });
    svg += block.svg;
    y += Math.max(64, block.height + 28);
  });
  return { svg, height: y - top };
}

function renderTable(visual, top) {
  const cx = 360;
  const cy = top + 215;
  let svg = `<ellipse cx="${cx}" cy="${cy}" rx="250" ry="150" fill="#0E4D3A" stroke="#94A3B8" stroke-width="8"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="226" ry="128" fill="none" stroke="#1F7A5C" stroke-width="2"/>`;
  const seats = visual.seats;
  seats.forEach((seat, i) => {
    const angle = (i * Math.PI * 2) / seats.length + Math.PI / 2 + Math.PI / seats.length;
    const x = cx + 300 * Math.cos(angle);
    const y = cy + 185 * Math.sin(angle);
    const active = visual.active?.includes(seat);
    const hero = visual.hero === seat;
    svg += `<circle cx="${x}" cy="${y}" r="44" fill="${active ? 'rgba(56,189,248,0.28)' : '#0B1B2E'}" stroke="${hero ? TONES.green : active ? TONES.cyan : '#475569'}" stroke-width="${hero ? 6 : 3}"/>`;
    svg += `<text x="${x}" y="${y + 9}" font-family="${FONT}" font-size="24" font-weight="800" fill="${TONES.white}" text-anchor="middle">${esc(seat)}</text>`;
    const tag = visual.tags?.[seat];
    if (tag) {
      const ty = y + (Math.sin(angle) > 0 ? 74 : -58);
      const tx = Math.min(W - 82, Math.max(82, x));
      svg += `<rect x="${tx - 62}" y="${ty - 28}" width="124" height="38" rx="6" fill="#06101F" stroke="${TONES.cyan}"/>`;
      svg += `<text x="${tx}" y="${ty}" font-family="${FONT}" font-size="22" font-weight="800" fill="${TONES.ice}" text-anchor="middle">${esc(tag)}</text>`;
    }
    if (hero) svg += `<text x="${x}" y="${y + (Math.sin(angle) > 0 ? -54 : 70)}" font-family="${FONT}" font-size="20" font-weight="800" fill="${TONES.green}" text-anchor="middle">YOU</text>`;
  });
  return { svg, height: 470 };
}

const RENDERERS = { cards: renderCards, stat: renderStat, bars: renderBars, formula: renderFormula, list: renderList, table: renderTable };

export function frameSvg({ entry, lesson, frame, index, count }) {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081A2E"/><stop offset="1" stop-color="#040B16"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="8" fill="none" stroke="#5B7A99" stroke-width="3"/>`;
  svg += `<text x="40" y="64" font-family="${FONT}" font-size="22" font-weight="700" fill="${TONES.ice}" letter-spacing="1.5">COURSE 2 · DAY ${lesson.day}</text>`;
  const title = textBlock(40, 108, entry.title.en, { size: 30, weight: 800, fill: TONES.white });
  svg += title.svg;
  let y = 108 + title.height + 26;
  svg += `<line x1="40" y1="${y - 8}" x2="680" y2="${y - 8}" stroke="#1E3A5F" stroke-width="2"/>`;
  const heading = textBlock(40, y + 40, frame.heading, { size: 34, weight: 800, fill: TONES.cyan });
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
    `<circle cx="${360 - (count - 1) * 14 + i * 28}" cy="${H - 42}" r="7" fill="${i === index ? TONES.cyan : '#334155'}"/>`).join('');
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
  const probe = spawnSync(FFMPEG, ['-hide_banner', '-i', raw, '-af', `loudnorm=${LOUDNESS}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const measured = JSON.parse(probe.stderr.slice(probe.stderr.lastIndexOf('{')));
  return {
    path: raw,
    filter: `loudnorm=${LOUDNESS}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true,aresample=48000`,
  };
}

function renderDemo(entry, { keepAudio = false } = {}) {
  const script = COURSE2_DEMO_SCRIPTS[entry.slug];
  if (!script) throw new Error(`No script for ${entry.slug}`);
  const lesson = COURSE2_LESSONS.find((item) => item.id === entry.lessonId);
  if (!lesson) throw new Error(`No lesson ${entry.lessonId}`);
  const timeline = buildDemoTimeline(script);
  if (timeline.seconds !== entry.seconds) throw new Error(`${entry.slug}: script runs ${timeline.seconds}s, mapping says ${entry.seconds}s`);
  const work = mkdtempSync(join(tmpdir(), 'c2demo-'));
  try {
    const list = [];
    script.forEach((frame, index) => {
      const svgPath = join(work, `f${index}.svg`);
      const pngPath = join(work, `f${index}.png`);
      writeFileSync(svgPath, frameSvg({ entry, lesson, frame, index, count: script.length }));
      run('rsvg-convert', [svgPath, '-o', pngPath]);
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
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(OUT, { recursive: true });
  const args = process.argv.slice(2);
  const keepAudio = args.includes('--keep-audio');
  const only = new Set(args.filter((arg) => !arg.startsWith('--')));
  for (const entry of COURSE2_DEMOS) {
    if (only.size && !only.has(entry.slug)) continue;
    renderDemo(entry, { keepAudio });
    console.log('rendered', entry.slug);
  }
}
