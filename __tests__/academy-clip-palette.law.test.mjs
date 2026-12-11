/**
 * THE ACADEMY CLIP PALETTE LAW (owner, 2026-12-11)
 *
 * "why the fuck is that green background when we don't use green or yellow
 * anywhere on smarter.poker." The Course 1 clips were drawn on green felt with
 * a gold wordmark and a gold progress bar. They now use the #SmarterDesign
 * inks from scripts/academy-video/clipPalette.mjs, and this law keeps it so:
 *
 *   1. no colour in clipPalette.mjs has a green, yellow, gold, amber, purple
 *      or pink hue;
 *   2. a clip renderer (renderCourse1Clips.mjs, and any renderer that imports
 *      the palette) writes no colour literal and no named colour of its own;
 *   3. every tone a clip script names is one the palette defines (no 'green');
 *   4. the renderer checks every rendered picture for green or yellow pixels
 *      outside the card and avatar art, and the check counts the right pixels;
 *   5. a palette change re-renders every clip (PALETTE_REVISION is part of
 *      the picture hash, so every clip gets a new cache revision).
 *
 * The only green allowed in a clip frame is the club suit on a four-colour
 * card, which is card art (public/cards), never a colour in this code.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BUTTON, TONES, clearlyGreenOrYellow, hsl, paletteColours, refusedHue,
} from '../scripts/academy-video/clipPalette.mjs';
import { COURSE1_CLIP_SCRIPTS } from '../scripts/academy-video/course1ClipScripts.mjs';
import {
  OFF_PALETTE_LIMIT, PALETTE_REVISION, clipFrameSvg, frameArtRegions, foundationFrameSvg, offPaletteInRgb, offPalettePixels, pictureHash,
} from '../scripts/academy-video/renderCourse1Clips.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const COLOUR_LITERAL = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b(?![-\w])|\brgba?\s*\(|\bhsla?\s*\(/g;
const NAMED = /(?:fill|stroke|stop-color|flood-color|color)\s*[=:]\s*["']?(?:green|lime|olive|yellow|gold|goldenrod|orange|amber|khaki|chartreuse|teal|purple|violet|magenta|pink|fuchsia|lavender)\b/gi;

/** The clip renderers: Course 1, and every other renderer that draws with the palette. */
function clipRenderers() {
  const dir = 'scripts/academy-video';
  return readdirSync(join(ROOT, dir))
    .filter((f) => /^render.*\.mjs$/.test(f))
    .map((f) => `${dir}/${f}`)
    .filter((rel) => rel.endsWith('renderCourse1Clips.mjs') || /from '\.\/clipPalette\.mjs'/.test(read(rel)));
}

test('the hue test refuses green, yellow, gold, amber, purple and pink and passes navy, steel, cobalt, ice and red', () => {
  for (const bad of ['#22C55E', '#4ADE80', '#0B3B2A', '#11553A', '#E8C872', '#F59E0B', '#FACC15', '#7C5E12', '#A855F7', '#EC4899']) {
    assert.ok(refusedHue(bad), `${bad} is refused`);
  }
  for (const ok of ['#050d1b', '#0a1830', '#1981ec', '#0c55c0', '#86daff', '#74dfff', '#bdd0e2', '#f2f7ff', '#ff5b6e', '#6b7889', '#ffffff', '#000000']) {
    assert.equal(refusedHue(ok), null, `${ok} passes`);
  }
  assert.equal(Math.round(hsl('#22C55E').h), 142);
});

test('every colour in clipPalette.mjs is a #SmarterDesign colour: no green, yellow, gold, amber, purple or pink', () => {
  const colours = paletteColours();
  assert.ok(colours.length >= 40, 'the palette is the whole set of clip colours');
  const bad = colours.map((c) => [c, refusedHue(c)]).filter(([, why]) => why);
  assert.deepEqual(bad, []);
  // The tokens are the #SmarterDesign values (docs/SMARTERDESIGN.md).
  const src = read('scripts/academy-video/clipPalette.mjs');
  for (const token of ['#f2f7ff', '#bdd0e2', '#9fbacc', '#86daff', '#74dfff', '#1981ec', '#0c55c0', '#07377e', '#125bba']) {
    assert.ok(src.includes(`'${token}'`), `clipPalette.mjs carries ${token}`);
  }
  // Every literal in the palette file is one the law checked.
  const literals = (src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map((c) => c.toLowerCase());
  for (const c of literals) assert.ok(colours.includes(c), `${c} in clipPalette.mjs is exported and checked`);
});

test('the clip renderers write no colour of their own: every colour comes from clipPalette.mjs', () => {
  const renderers = clipRenderers();
  assert.ok(renderers.includes('scripts/academy-video/renderCourse1Clips.mjs'));
  for (const rel of renderers) {
    const src = read(rel);
    assert.match(src, /from '\.\/clipPalette\.mjs'/, `${rel} draws with clipPalette.mjs`);
    // Comments may name colours; code may not.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    assert.deepEqual(code.match(COLOUR_LITERAL) || [], [], `${rel} has no hex, rgb() or hsl() colour literal`);
    assert.deepEqual(code.match(NAMED) || [], [], `${rel} has no named green, yellow, gold or purple colour`);
    assert.doesNotMatch(code, /\bC\.(?:gold|green|yellow|amber)\b|glow(?:green|gold)|btn-green/, `${rel} has no green or gold tone left`);
  }
});

test('every tone a clip script names is a palette tone (no green)', () => {
  const tones = new Set();
  for (const script of Object.values(COURSE1_CLIP_SCRIPTS)) {
    for (const frame of script.frames) {
      for (const v of frame.visuals) {
        for (const item of [...(v.items || []), ...(v.seats || []), ...(v.rows || []), ...(v.mark || [])]) {
          if (item && typeof item === 'object' && item.tone) tones.add(item.tone);
        }
      }
    }
  }
  const known = new Set([...Object.keys(TONES), ...Object.keys(BUTTON)]);
  for (const t of tones) assert.ok(known.has(t), `tone '${t}' is a palette tone`);
  assert.ok(!tones.has('green') && !tones.has('gold'), 'no script asks for green or gold');
});

test('the frame check counts clearly green or yellow pixels, outside the card and avatar art only', () => {
  assert.equal(clearlyGreenOrYellow(0x22, 0xc5, 0x5e), true, 'button green');
  assert.equal(clearlyGreenOrYellow(0x11, 0x55, 0x3a), true, 'felt green');
  assert.equal(clearlyGreenOrYellow(0xe8, 0xc8, 0x72), true, 'wordmark gold');
  assert.equal(clearlyGreenOrYellow(0x0a, 0x18, 0x30), false, 'ink navy');
  assert.equal(clearlyGreenOrYellow(0x86, 0xda, 0xff), false, 'ice');
  assert.equal(clearlyGreenOrYellow(0x19, 0x81, 0xec), false, 'cobalt');
  assert.equal(clearlyGreenOrYellow(0xbd, 0xd0, 0xe2), false, 'silver');
  // A 4x2 picture: navy, then three green pixels, one of them inside a card.
  const W = 4;
  const H = 2;
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i += 1) rgb.set([0x0a, 0x18, 0x30], i * 3);
  rgb.set([0x22, 0xc5, 0x5e], (0 * W + 1) * 3);
  rgb.set([0x22, 0xc5, 0x5e], (1 * W + 2) * 3);
  rgb.set([0x22, 0xc5, 0x5e], (1 * W + 3) * 3);
  assert.deepEqual(offPaletteInRgb(rgb, W, H, []), { count: 3, first: [1, 0] });
  assert.deepEqual(offPaletteInRgb(rgb, W, H, [[3, 1, 1, 1]]), { count: 2, first: [1, 0] }, 'a club on a card is card art');
});

test('the renderer runs the frame check on every picture and fails the render on green or yellow', () => {
  const src = read('scripts/academy-video/renderCourse1Clips.mjs');
  const render = src.slice(src.indexOf('export function renderClip('), src.indexOf('/** Decode the whole MP4'));
  assert.match(render, /draw\(\{[\s\S]*frameArtRegions\(\)[\s\S]*offPalettePixels\(pngPath, W, H, regions\)[\s\S]*OFF_PALETTE_LIMIT[\s\S]*throw new Error/);
  // Only card faces, avatars and the logo are art; the table, bars, wordmark and text are checked.
  const arts = src.match(/\n\s+art\(/g) || [];
  assert.equal(arts.length, 4, 'card faces, seat avatars, online avatars and the logo are the only art regions');
  assert.ok(OFF_PALETTE_LIMIT <= 40);
});

test('a palette change re-renders every clip: the revision is part of every picture hash', () => {
  assert.match(PALETTE_REVISION, /smarterdesign/);
  const src = read('scripts/academy-video/renderCourse1Clips.mjs');
  assert.match(src.slice(src.indexOf('export function pictureHash')), /\+ PALETTE_REVISION\)/);
  const [slug, script] = Object.entries(COURSE1_CLIP_SCRIPTS)[0];
  assert.match(pictureHash(script), /^[0-9a-f]{16}$/, slug);
});

const tool = (cmd) => spawnSync(cmd, ['-version'], { encoding: 'utf8' }).status === 0 || spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0;
const FFMPEG = process.env.FFMPEG || (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');
const canRender = tool(FFMPEG) && tool('rsvg-convert');

test('rendered frames carry no green or yellow outside the card art (a table scene and the four-suit card clip)', { skip: !canRender && 'needs ffmpeg and rsvg-convert' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-palette-'));
  try {
    const cases = [
      ['your-turn', 0, clipFrameSvg, 1080, 1414],
      ['suits', 1, foundationFrameSvg, 720, 540],
    ];
    for (const [slug, frameIndex, draw, W, H] of cases) {
      const script = COURSE1_CLIP_SCRIPTS[slug];
      const svg = join(dir, `${slug}.svg`);
      const png = join(dir, `${slug}.png`);
      writeFileSync(svg, draw({ slug, script, frameIndex, cue: script.frames[frameIndex].cues[0] }));
      const regions = frameArtRegions();
      const r = spawnSync('rsvg-convert', ['-w', String(W), '-h', String(H), svg, '-o', png]);
      assert.equal(r.status, 0, `${slug} rasterizes`);
      // `suits` frame 2 shows the queen of clubs: green inside the card art, none outside it.
      assert.ok(regions.length > 0, `${slug} drew its card art`);
      const off = offPalettePixels(png, W, H, regions);
      assert.ok(off.count <= OFF_PALETTE_LIMIT, `${slug}: ${off.count} green or yellow pixels outside the art (first at ${off.first})`);
      if (slug === 'suits') assert.ok(offPalettePixels(png, W, H, []).count > OFF_PALETTE_LIMIT, 'the club on the card is green card art, which the art region excludes');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Hex and rgb() colours in a source file whose hue #SmarterDesign refuses. */
function refusedColours(src) {
  const bad = [];
  for (const m of src.matchAll(/#[0-9a-fA-F]{6}\b/g)) if (refusedHue(m[0])) bad.push(m[0]);
  for (const m of src.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) {
    const hex = `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
    if (refusedHue(hex)) bad.push(m[0]);
  }
  return bad;
}

test('the Academy certificate share image and the certificate and duel cards use no green, gold or yellow', () => {
  for (const rel of [
    'pages/api/og/academy-certificate.js',
    'src/components/training/academy/GraduationCertificateCard.jsx',
    'src/components/training/academy/ChallengeFriendDuelCard.jsx',
  ]) {
    assert.deepEqual(refusedColours(read(rel)), [], `${rel} draws only #SmarterDesign hues`);
  }
});

test('the certificate share image prints Title Case labels, not shouting capitals', () => {
  const og = read('pages/api/og/academy-certificate.js');
  // Acronyms (TDA, HMAC, PLO, SP) may stay capitals; a label of capital words may not.
  const shouted = [...og.matchAll(/'([^'\n]*)'|^\s*([^<>{}'"`\n]+)$/gm)]
    .map((m) => (m[1] ?? m[2] ?? '').trim())
    .filter((t) => !t.startsWith('#') && t !== 'SP-Z2H-VERIFIED' && /\b(?!TDA\b|HMAC\b|PLO\b|SPR\b)[A-Z]{3,}\b/.test(t) && !/[a-z]/.test(t));
  assert.deepEqual(shouted, []);
});
