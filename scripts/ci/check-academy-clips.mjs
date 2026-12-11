#!/usr/bin/env node
/**
 * ACADEMY CLIP FRAME CHECK, BEFORE RELEASE
 * ===========================================================================
 * Run by the Academy regression gate (.github/workflows/academy-regression-gate.yml)
 * on every pull request that touches the Academy, and with --decode on every
 * pull request that touches a clip, its lists or the clip scripts.
 *
 *  1. The numbers on the Course 1 renderer's table scenes add up
 *     (scripts/academy-video/course1ClipScripts.mjs, read from the scene data,
 *     not by OCR):
 *       - every seat: chips behind + bet in front + inPot == its starting
 *         stack (the table's `start`, 200 by default, or the seat's own);
 *       - "Pot: N Chips" == every seat's bet + inPot, plus the table's `dead`;
 *       - an action label "Bet N", "Call N" or "Raise To N", and a "Facing A
 *         Bet Of N" label, agree with the chips in front.
 *     A small blind drawn as 197 behind with 1 in front (the 2026-12-10 bug
 *     that shipped as 197 against 199) cannot pass.
 *     Everything else a script draws is held to the same standard
 *     (scripts/academy-video/course1ClipChecks.mjs):
 *       - every sum written on screen, in a tile, a list row, a formula line
 *         or a table label, is recomputed ("20 / 60 = 33.3%");
 *       - every showdown and named hand is judged from the cards drawn: the
 *         hand a row says it makes, the winner marked, ties, and no card
 *         dealt twice;
 *       - every chart mark is a hand of the 13x13 chart, every card a card.
 *  2. Every clip in the lists (lessonVideos.json, academyBonusVideos.json) has
 *     its MP4, captions and WebP poster, and every MP4 in public/academy/clips
 *     is listed; its stated seconds are the MP4's own length.
 *  3. --decode: every Academy MP4 (clips, foundations, Course 2) decodes from
 *     the first frame to the last with no decoder error (ffmpeg -xerror), has
 *     a video and an audio stream, and its decoded length agrees with its
 *     header.
 *
 * Exit 0 when everything holds, 1 with a list of problems otherwise.
 * ===========================================================================
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COURSE1_CLIP_SCRIPTS } from '../academy-video/course1ClipScripts.mjs';
import { mp4Duration, statedSeconds } from '../academy-video/course1ClipTimeline.mjs';
import { screenProblems } from '../academy-video/course1ClipChecks.mjs';

export const DEFAULT_START_STACK = 200;
const ROOT = process.cwd();
const num = (text) => Number(String(text).replace(/,/g, ''));

/** Every arithmetic problem on the table scenes of one script. */
export function tableSceneProblems(slug, script) {
  const problems = [];
  script.frames.forEach((frame, f) => {
    frame.visuals.forEach((v) => {
      if (v.type !== 'table') return;
      const where = `${slug} frame ${f + 1} (${frame.step})`;
      const start = v.start ?? DEFAULT_START_STACK;
      let inMiddle = Number(v.dead || 0);
      for (const s of v.seats) {
        const who = `${where} seat ${s.tag || s.name}`;
        for (const key of ['chips', 'bet', 'inPot']) {
          if (s[key] !== undefined && !(Number.isInteger(s[key]) && s[key] >= 0)) problems.push(`${who}: ${key} must be a whole number of chips, got ${s[key]}`);
        }
        const bet = s.bet || 0;
        const inPot = s.inPot || 0;
        const own = s.start ?? start;
        if (s.chips + bet + inPot !== own) {
          problems.push(`${who}: ${s.chips} behind + ${bet} in front + ${inPot} in the pot = ${s.chips + bet + inPot}, but the seat started with ${own}`);
        }
        inMiddle += bet + inPot;
        const action = String(s.action || '');
        const said = /^(?:Bet|Call|Raise To|All In)\s+([\d,]+)$/i.exec(action);
        if (said && num(said[1]) !== bet) problems.push(`${who}: the label says "${action}" but ${bet} chips are in front`);
      }
      const pot = /Pot:\s*([\d,]+)\s*Chips?/i.exec(String(v.pot || ''));
      if (pot && num(pot[1]) !== inMiddle) {
        problems.push(`${where}: the pot says ${num(pot[1])} but the bets, earlier chips and dead money add up to ${inMiddle}`);
      }
      for (const label of [v.pot, v.note]) {
        const facing = /Facing A Bet Of\s+([\d,]+)/i.exec(String(label || ''));
        if (facing && !v.seats.some((s) => !s.hero && (s.bet || 0) === num(facing[1]))) {
          problems.push(`${where}: "${label}" but no opponent has ${num(facing[1])} chips in front`);
        }
      }
    });
  });
  return problems;
}

export function allTableSceneProblems(scripts = COURSE1_CLIP_SCRIPTS) {
  return Object.entries(scripts).flatMap(([slug, script]) => tableSceneProblems(slug, script));
}

/**
 * Everything else a script draws with numbers or cards (course1ClipChecks.mjs):
 * every sum written on screen, every showdown's hands and winner, every chart
 * mark and every card code.
 */
export function allScreenProblems(scripts = COURSE1_CLIP_SCRIPTS) {
  return Object.entries(scripts).flatMap(([slug, script]) => screenProblems(slug, script));
}

/** How many sums and judged hands the scripts put on screen, so the check cannot pass on nothing. */
export function screenCheckCount(scripts = COURSE1_CLIP_SCRIPTS) {
  let sums = 0;
  let hands = 0;
  for (const script of Object.values(scripts)) for (const frame of script.frames) for (const v of frame.visuals) {
    const texts = [v.pot, v.note, ...(v.items || []).flatMap((i) => (typeof i === 'string' ? [i] : [i.label, i.value, i.sub])), ...(v.lines || [])];
    sums += texts.filter((t) => /\d\s+[+\-x/]\s+\d[\d,.]*\s+=\s+\d/.test(String(t || ''))).length;
    if (v.type === 'hands') hands += v.rows.filter((r) => r.makes).length;
    if (v.type === 'cards') hands += v.groups.filter((g) => g.makes).length + (v.makes ? 1 : 0);
  }
  return { sums, hands };
}

/** Count of table scenes checked, so a check that finds nothing to check cannot pass silently. */
export function tableSceneCount(scripts = COURSE1_CLIP_SCRIPTS) {
  return Object.values(scripts).reduce((n, s) => n + s.frames.reduce((m, f) => m + f.visuals.filter((v) => v.type === 'table').length, 0), 0);
}

/** Every listed clip has its MP4, captions and poster; every MP4 is listed; stated seconds are real. */
export function clipListProblems(root = ROOT) {
  const problems = [];
  const dir = join(root, 'public/academy/clips');
  const lists = ['src/content/academy/lessonVideos.json', 'src/content/academy/academyBonusVideos.json']
    .flatMap((rel) => JSON.parse(readFileSync(join(root, rel), 'utf8')).map((clip) => ({ ...clip, list: rel })));
  const listed = new Set();
  for (const clip of lists) {
    if (listed.has(clip.slug)) problems.push(`${clip.slug}: listed twice`);
    listed.add(clip.slug);
    const mp4 = join(dir, `${clip.slug}.mp4`);
    const poster = join(dir, `${clip.slug}.webp`);
    if (!existsSync(mp4)) { problems.push(`${clip.slug}: ${clip.list} lists it but public/academy/clips/${clip.slug}.mp4 is missing`); continue; }
    if (!existsSync(join(dir, `${clip.slug}.vtt`))) problems.push(`${clip.slug}: captions ${clip.slug}.vtt are missing`);
    if (!existsSync(poster)) problems.push(`${clip.slug}: poster ${clip.slug}.webp is missing`);
    else {
      const head = readFileSync(poster).subarray(0, 12);
      if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WEBP') problems.push(`${clip.slug}: ${clip.slug}.webp is not a WebP picture`);
    }
    try {
      const seconds = mp4Duration(readFileSync(mp4));
      if (clip.seconds !== statedSeconds(seconds)) problems.push(`${clip.slug}: ${clip.list} says ${clip.seconds}s but the MP4 is ${seconds.toFixed(2)}s`);
    } catch (error) {
      problems.push(`${clip.slug}: the MP4 header cannot be read (${error.message})`);
    }
  }
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.mp4'))) {
    const slug = file.replace(/\.mp4$/, '');
    if (!listed.has(slug)) problems.push(`${slug}: public/academy/clips/${file} is in no clip list`);
  }
  return problems;
}

export const DECODE_DIRS = Object.freeze(['public/academy/clips', 'public/academy/foundations', 'public/academy/course2']);

export function academyMp4s(root = ROOT) {
  return DECODE_DIRS.flatMap((d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).filter((f) => f.endsWith('.mp4')).sort().map((f) => join(d, f)) : []));
}

/** Decodes one MP4 completely. Returns a list of problems (empty when it is sound). */
export function decodeProblems(rel, root = ROOT, run = execFileSync) {
  const file = join(root, rel);
  const problems = [];
  let streams;
  try {
    streams = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8' }));
  } catch (error) {
    return [`${rel}: ffprobe cannot read it (${String(error.stderr || error.message).trim().slice(0, 200)})`];
  }
  const types = (streams.streams || []).map((s) => s.codec_type);
  if (!types.includes('video')) problems.push(`${rel}: no video stream`);
  if (!types.includes('audio')) problems.push(`${rel}: no audio stream`);
  let stderr = '';
  try {
    stderr = run('ffmpeg', ['-v', 'error', '-xerror', '-nostdin', '-i', file, '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '';
  } catch (error) {
    problems.push(`${rel}: does not decode (${String(error.stderr || error.message).trim().slice(0, 300)})`);
    return problems;
  }
  if (String(stderr).trim()) problems.push(`${rel}: decoder reported: ${String(stderr).trim().slice(0, 300)}`);
  try {
    const header = mp4Duration(readFileSync(file));
    const probed = Number(streams.format?.duration);
    if (Number.isFinite(probed) && Math.abs(probed - header) > 0.25) problems.push(`${rel}: header says ${header.toFixed(2)}s but it decodes as ${probed.toFixed(2)}s`);
  } catch (error) {
    problems.push(`${rel}: the MP4 header cannot be read (${error.message})`);
  }
  return problems;
}

function main(argv = process.argv.slice(2)) {
  const problems = [...allTableSceneProblems(), ...allScreenProblems(), ...clipListProblems()];
  const counted = screenCheckCount();
  console.log(`Checked ${counted.sums} sums and ${counted.hands} judged hands written on screen.`);
  if (counted.sums === 0 || counted.hands === 0) problems.push('no sums or judged hands were found to check');
  const scenes = tableSceneCount();
  console.log(`Checked ${scenes} table scenes in ${Object.keys(COURSE1_CLIP_SCRIPTS).length} Course 1 clip scripts.`);
  if (scenes === 0) problems.push('no table scenes were found to check');
  if (argv.includes('--decode')) {
    const files = academyMp4s();
    if (files.length === 0) problems.push('no Academy MP4 was found to decode');
    for (const rel of files) problems.push(...decodeProblems(rel));
    console.log(`Decoded ${files.length} Academy MP4 files end to end.`);
  }
  if (problems.length) {
    console.error(`ACADEMY_CLIP_CHECK_FAILED: ${problems.length} problem(s)`);
    for (const p of problems) console.error(' - ' + p);
    return 1;
  }
  console.log('ACADEMY_CLIP_CHECK_PASSED');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
