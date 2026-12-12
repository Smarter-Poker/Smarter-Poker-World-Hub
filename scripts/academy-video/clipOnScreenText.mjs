/**
 * Every word an Academy clip draws on screen, and the Title Case rule for it.
 *
 * Owner, 2026-12-11: "why aren't the first letter of every word on every
 * forward facing page capitalized?" The Course 1 card clips (`suits`,
 * `read-card`, ...) drew their step titles, card labels and captions in
 * sentence case. The words are cased at their source, the clip scripts, so
 * the picture, the captions and the transcript all say the same thing.
 * scripts/ci/check-title-case.mjs runs clipTitleCaseProblems() beside its page
 * scan, and __tests__/academy-clip-title-case.law.test.mjs pins it.
 *
 * Two lowercase forms are kept on purpose: the multiplication sign in a sum
 * ("13 x 4 = 52") and a hand's quoted suffix letter (“s” is suited, “o” is
 * offsuit, academy-hand-accuracy.test.mjs).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleCaseText } from '../ci/check-title-case.mjs';
import { COURSE1_CLIP_SCRIPTS } from './course1ClipScripts.mjs';
import { visualTexts } from './course1ClipChecks.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Title Case as a clip writes it: titleCaseText, keeping the sum's x and a hand's quoted s or o. */
export function clipTitleCase(text) {
  return titleCaseText(String(text))
    .replace(/(\d)\s+X\s+(?=\d)/g, '$1 x ')
    .replace(/“([SO])”/g, (_, c) => `“${c.toLowerCase()}”`);
}

/** Every string a Course 1 clip script puts in its pictures and captions: [where, text]. */
export function clipOnScreenStrings(slug, script) {
  const out = [];
  const push = (where, value) => { if (typeof value === 'string' && /[A-Za-z]/.test(value)) out.push([`${slug} ${where}`, value]); };
  push('title', script.title);
  push('header', script.header);
  script.frames.forEach((frame, f) => {
    push(`frame ${f + 1} step`, frame.step);
    frame.cues.forEach((cue, c) => push(`frame ${f + 1} caption ${c + 1}`, cue));
    frame.visuals.forEach((v, i) => {
      for (const text of visualTexts(v)) push(`frame ${f + 1} ${v.type} ${i + 1}`, text);
      if (v.type === 'table') v.seats.forEach((s) => push(`frame ${f + 1} seat`, s.tag));
    });
  });
  return out;
}

/** Strings in a re-shoot script file (reshootScripts.json): every string value except ids and topic slugs. */
export function reshootOnScreenStrings(file = join(HERE, 'reshootScripts.json')) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const out = [];
  const skip = new Set(['slug', 'id', 'topics', 'lessons', 'kind', 'type', 'tone', 'avatar', 'cards', 'board', 'heroCards', 'hand', 'file', 'voice']);
  const walk = (where, v) => {
    if (typeof v === 'string') { if (/[A-Za-z]/.test(v) && !/^[a-z0-9-]+$/.test(v)) out.push([where, v]); return; }
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${where}[${i}]`, x));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!skip.has(k)) walk(`${where}.${k}`, x);
  };
  walk('reshootScripts.json', data);
  return out;
}

/** Every on-screen clip string that is not Title Case, as "where: text" lines. */
export function clipTitleCaseProblems(scripts = COURSE1_CLIP_SCRIPTS) {
  const strings = [
    ...Object.entries(scripts).flatMap(([slug, script]) => clipOnScreenStrings(slug, script)),
    ...reshootOnScreenStrings(),
  ];
  return strings.filter(([, text]) => clipTitleCase(text) !== text).map(([where, text]) => `scripts/academy-video ${where}: ${text}`);
}
