#!/usr/bin/env node
/**
 * Render the re-made Course 1 clips (course1ClipScripts.mjs).
 *
 *   node scripts/academy-video/renderCourse1Clips.mjs [--silent] [--out DIR] [--stills DIR] [slug ...]
 *
 * For each clip this draws one picture per caption cue as SVG (the premium
 * dark #SmarterDesign look of the published Academy clips: gunmetal frame
 * with rivets and a blue LED line, felt table with real seat avatars, real
 * card art from public/cards), rasterizes it with rsvg-convert, crossfades
 * the pictures with ffmpeg and encodes H.264 + AAC with faststart.
 *
 *   lesson / bonus clips  1080x1414, public/academy/clips/<slug>.{mp4,webp,vtt}
 *   foundation clips      720x540,   public/academy/foundations/<slug>.{mp4,vtt}
 *
 * Narration (default): narrateCourse1Clips.py must have recorded every cue of
 * the current script into .cache/course1-narration/<slug>/<n>.wav and written
 * the lengths and the script hash to course1ClipNarration.json. Each cue is
 * placed at its caption start, the mix is normalized to -16 LUFS (two-pass
 * loudnorm) and muxed as mono 48 kHz AAC at 64 kbps. After a narrated render
 * the clip's title, seconds and transcript are written to lessonVideos.json /
 * academyBonusVideos.json from the render itself (seconds from the MP4's
 * own duration, transcript from its captions).
 *
 * --silent renders without narration, from estimated cue lengths, for frame
 * checks. It writes to --out (default .cache/course1-silent) and never to
 * public/ or the clip lists. --stills DIR also writes three stills per clip
 * and a contact sheet, taken from the MP4 with ffmpeg -ss before -i.
 *
 * Every MP4 is decoded completely (ffmpeg -v error -f null); any complaint,
 * a length over 60 seconds, a missing audio track (narrated) or a caption
 * file that differs from the script fails the render.
 *
 * Requirements: ffmpeg (FFMPEG env or /usr/local/bin/ffmpeg), ffprobe and
 * rsvg-convert with the Inter font installed.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSE1_CLIP_SCRIPTS, clipCues, clipFile } from './course1ClipScripts.mjs';
import { HAND_MATRIX_RANKS, matrixHandName } from './course1ClipChecks.mjs';
import {
  CROSSFADE, buildClipTimeline, clipVtt, mp4Duration, retimeVtt, scriptHash, statedSeconds, vttCueTexts,
} from './course1ClipTimeline.mjs';
import { lessonIdForTopic } from '../../src/content/academy/lessonRegistry.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FFMPEG = process.env.FFMPEG || (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');
const FFPROBE = process.env.FFPROBE || (existsSync('/usr/local/bin/ffprobe') ? '/usr/local/bin/ffprobe' : 'ffprobe');
const NARRATION_DIR = join(ROOT, '.cache', 'course1-narration');
export const NARRATION_FILE = join(ROOT, 'scripts', 'academy-video', 'course1ClipNarration.json');
const LOUDNESS = 'I=-16:TP=-1.5:LRA=11';
const FPS = 30;
const MAX_SECONDS = 60;
const FONT = 'Inter, DejaVu Sans, sans-serif';

const C = {
  white: '#F8FAFC', ice: '#BAE6FD', cyan: '#38BDF8', green: '#4ADE80', red: '#F87171', slate: '#94A3B8', gold: '#E8C872',
};
const tone = (name) => C[name] || C.white;
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
}

// ---------------------------------------------------------------- assets ---

const assetCache = new Map();
/** A public/ image as a PNG data URI, scaled to `width` (ffmpeg decodes WebP too). */
function asset(rel, width) {
  const key = `${rel}@${width}`;
  if (assetCache.has(key)) return assetCache.get(key);
  const dir = mkdtempSync(join(tmpdir(), 'c1asset-'));
  try {
    const out = join(dir, 'a.png');
    run(FFMPEG, ['-y', '-v', 'error', '-i', join(ROOT, 'public', rel), '-vf', `scale=${width}:-1:flags=lanczos`, '-frames:v', '1', out]);
    const uri = 'data:image/png;base64,' + readFileSync(out).toString('base64');
    assetCache.set(key, uri);
    return uri;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SUIT_FILE = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

/**
 * The deck a clip is drawn with. public/cards is the house four-colour deck
 * (diamonds blue, clubs green). A clip whose words name the colours of a
 * printed deck ("Hearts And Diamonds Are Both Red", "Both are black") sets
 * `deck: 'two-color'` and is drawn with red diamonds and black clubs, or its
 * pictures would contradict its captions (2026-12-11 frame review: suits,
 * flush and meet-the-cards said "both red" over a blue diamond).
 */
let currentDeck = 'four-color';
const TWO_COLOR_INK = {
  // suit: [four-colour ink in public/cards, printed-deck ink (the hearts red, the spades black)]
  diamonds: [[10, 76, 176], [178, 2, 2]],
  clubs: [[25, 134, 20], [0, 0, 0]],
};

/**
 * A diamonds or clubs card recoloured to the printed two-colour deck. Only
 * pixels that are the suit ink blended with white change, and on a jack, queen
 * or king only inside the corner index (the face art is the same picture in
 * every suit and has blues and greens of its own).
 */
function twoColorCard(rel, suit, face, width) {
  const key = `two-color:${rel}@${width}`;
  if (assetCache.has(key)) return assetCache.get(key);
  const file = join(ROOT, 'public', rel);
  const png = readFileSync(file);
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64 * 1024 * 1024 });
  if (raw.length !== w * h * 4) throw new Error(`unexpected card art size for ${rel}`);
  const [ink, to] = TWO_COLOR_INK[suit];
  const indexW = Math.round(w * 0.4);
  const indexH = Math.round(h * 0.55);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (face && (x >= indexW || y >= indexH)) continue;
      const p = (y * w + x) * 4;
      if (raw[p + 3] === 0) continue;
      const a = Math.min(1, Math.max(0, (255 - raw[p]) / (255 - ink[0])));
      if (a < 0.04) continue;
      const blend = (k) => ink[k] * a + 255 * (1 - a);
      if (Math.abs(raw[p] - blend(0)) > 24 || Math.abs(raw[p + 1] - blend(1)) > 24 || Math.abs(raw[p + 2] - blend(2)) > 24) continue;
      for (let k = 0; k < 3; k += 1) raw[p + k] = Math.round(to[k] * a + 255 * (1 - a));
    }
  }
  const out = spawnSync(FFMPEG, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-',
    '-vf', `scale=${width}:-1:flags=lanczos`, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { input: raw, maxBuffer: 64 * 1024 * 1024 });
  if (out.status !== 0 || !out.stdout?.length) throw new Error(`two-colour card ${rel}: ${String(out.stderr || '').trim()}`);
  const uri = 'data:image/png;base64,' + out.stdout.toString('base64');
  assetCache.set(key, uri);
  return uri;
}

function cardArt(code) {
  const rank = code.slice(0, -1).toUpperCase();
  const suit = SUIT_FILE[code.slice(-1)];
  if (!suit || !/^(?:[2-9]|T|10|J|Q|K|A)$/.test(rank)) throw new Error(`bad card ${code}`);
  const name = rank === 'T' ? '10' : rank.toLowerCase();
  const rel = `cards/${suit}_${name}.png`;
  if (currentDeck === 'two-color' && TWO_COLOR_INK[suit]) return twoColorCard(rel, suit, /^[JQK]$/.test(rank), 300);
  return asset(rel, 300);
}
const avatar = (name) => asset(`avatars/free/${name}.webp`, 220);
const logo = () => asset('smarter-poker-logo-nobg.png', 240);

// ---------------------------------------------------------------- text -----

/** Wrap at about `width` pixels for Inter at `size` (average glyph 0.55 em). */
function wrap(text, size, width, weight = 700) {
  const per = size * (weight >= 700 ? 0.54 : 0.51);
  const max = Math.max(6, Math.floor(width / per));
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(line);
  return lines;
}

function text(x, y, value, { size = 30, weight = 700, fill = C.white, anchor = 'start', width = 900, lh = 1.2, maxLines = 9, spacing = 0 } = {}) {
  const lines = wrap(value, size, width, weight);
  if (lines.length > maxLines) throw new Error(`text does not fit in ${maxLines} lines: ${value}`);
  const svg = lines.map((line, i) => `<text x="${x}" y="${y + i * size * lh}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${spacing ? ` letter-spacing="${spacing}"` : ''}>${esc(line)}</text>`).join('');
  return { svg, height: lines.length * size * lh, lines: lines.length };
}
const textWidth = (value, size, weight = 700) => String(value).length * size * (weight >= 700 ? 0.56 : 0.52);

// ---------------------------------------------------------- shared defs ----

const DEFS = `
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A1830"/><stop offset="0.55" stop-color="#050D1B"/><stop offset="1" stop-color="#02060D"/></linearGradient>
<radialGradient id="glow" cx="0.5" cy="0" r="0.75"><stop offset="0" stop-color="#1D4E89" stop-opacity="0.55"/><stop offset="1" stop-color="#1D4E89" stop-opacity="0"/></radialGradient>
<radialGradient id="vignette" cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
<linearGradient id="gunmetal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D5DEE8"/><stop offset="0.22" stop-color="#6B7889"/><stop offset="0.5" stop-color="#2B3442"/><stop offset="0.78" stop-color="#8794A6"/><stop offset="1" stop-color="#E2E8F0"/></linearGradient>
<linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0F2136"/><stop offset="1" stop-color="#060F1C"/></linearGradient>
<linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#132A44"/><stop offset="1" stop-color="#0A1729"/></linearGradient>
<linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="0.45" stop-color="#CBD5E1"/><stop offset="0.55" stop-color="#8A99AD"/><stop offset="1" stop-color="#E2E8F0"/></linearGradient>
<linearGradient id="led" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38BDF8" stop-opacity="0"/><stop offset="0.5" stop-color="#38BDF8"/><stop offset="1" stop-color="#38BDF8" stop-opacity="0"/></linearGradient>
<radialGradient id="rivet" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#F1F5F9"/><stop offset="0.5" stop-color="#7C8798"/><stop offset="1" stop-color="#1E2530"/></radialGradient>
<radialGradient id="felt" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="#23895A"/><stop offset="0.7" stop-color="#11553A"/><stop offset="1" stop-color="#0A3524"/></radialGradient>
<linearGradient id="rail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9A6534"/><stop offset="0.35" stop-color="#6B3F1D"/><stop offset="0.7" stop-color="#4A2A12"/><stop offset="1" stop-color="#8A5A2E"/></linearGradient>
<linearGradient id="btn-red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EF4444"/><stop offset="1" stop-color="#7F1D1D"/></linearGradient>
<linearGradient id="btn-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B82F6"/><stop offset="1" stop-color="#1E3A8A"/></linearGradient>
<linearGradient id="btn-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22C55E"/><stop offset="1" stop-color="#14532D"/></linearGradient>
<linearGradient id="btn-gray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#1E293B"/></linearGradient>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000" flood-opacity="0.6"/></filter>
<filter id="glowcyan" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="9" flood-color="#38BDF8" flood-opacity="0.95"/></filter>
<filter id="glowgreen" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="8" flood-color="#4ADE80" flood-opacity="0.9"/></filter>
<filter id="glowgold" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="#E8C872" flood-opacity="0.9"/></filter>`;

const rivet = (x, y, r = 7) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#rivet)" stroke="#0B0F16" stroke-width="1.2"/>`;

/** A bevelled gunmetal plate with a blue LED line and rivets at the corners. */
function plate(x, y, w, h, { rx = 22, rivets = true, led = true } = {}) {
  let svg = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#panel)" filter="url(#shadow)"/>`;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="url(#gunmetal)" stroke-width="5"/>`;
  svg += `<rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" rx="${rx - 6}" fill="none" stroke="#38BDF8" stroke-opacity="${led ? 0.55 : 0.18}" stroke-width="1.6"/>`;
  if (led) svg += `<rect x="${x + w * 0.2}" y="${y + 3}" width="${w * 0.6}" height="3" rx="1.5" fill="url(#led)" filter="url(#glowcyan)"/>`;
  if (rivets) svg += [rivet(x + 18, y + 18), rivet(x + w - 18, y + 18), rivet(x + 18, y + h - 18), rivet(x + w - 18, y + h - 18)].join('');
  return svg;
}

// -------------------------------------------------------------- visuals ----

function cardImage(x, y, w, code, { hi = false, dim = false } = {}) {
  const h = Math.round(w * 1.4);
  let svg = `<g opacity="${dim ? 0.3 : 1}">`;
  if (hi) svg += `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="${w * 0.1}" fill="none" stroke="${C.cyan}" stroke-width="5" filter="url(#glowcyan)"/>`;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.08}" fill="#FFFFFF" filter="url(#shadow)"/>`;
  svg += `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" href="${cardArt(code)}"/>`;
  svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${w * 0.08}" fill="none" stroke="#CBD5E1" stroke-width="1.5"/>`;
  return svg + '</g>';
}

const SEAT_LAYOUT = {
  2: [90, 270],
  3: [90, 215, 325],
  4: [90, 180, 270, 0],
  6: [90, 135, 225, 270, 315, 45],
};

function chipStack(x, y, amount) {
  let svg = '';
  for (let i = 0; i < 3; i += 1) {
    svg += `<ellipse cx="${x}" cy="${y - i * 6}" rx="17" ry="7" fill="${i === 2 ? '#2563EB' : '#1E40AF'}" stroke="#E2E8F0" stroke-width="2" stroke-dasharray="5 4"/>`;
  }
  svg += `<rect x="${x + 22}" y="${y - 30}" width="${textWidth(amount, 24) + 20}" height="36" rx="10" fill="#06101F" stroke="#334155"/>`;
  svg += `<text x="${x + 32}" y="${y - 5}" font-family="${FONT}" font-size="24" font-weight="800" fill="${C.white}">${esc(amount)}</text>`;
  return svg;
}

function pill(cx, cy, label, toneName) {
  const w = textWidth(label, 22, 800) + 34;
  const fill = { blue: 'url(#btn-blue)', green: 'url(#btn-green)', red: 'url(#btn-red)', gray: 'url(#btn-gray)' }[toneName] || 'url(#btn-blue)';
  return `<rect x="${cx - w / 2}" y="${cy - 19}" width="${w}" height="38" rx="19" fill="${fill}" stroke="url(#chrome)" stroke-width="1.6"/>`
    + `<text x="${cx}" y="${cy + 8}" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.white}" text-anchor="middle">${esc(label)}</text>`;
}

// Where the pot label goes. Above the board it sits under the top seat's name
// plate (angle 270), which hid "Pot: 32 Chips" completely in the multiway
// continuation-bet clip; so a table with a board and a top seat puts the pot
// below the board instead.
export const TABLE_LAYOUT_REVISION = 'pot-clear-of-top-seat-1';
export function potLabelPlacement(v) {
  if (!v.board) return 'center';
  return (SEAT_LAYOUT[v.seats.length] || []).includes(270) ? 'below-board' : 'above-board';
}

function renderTable(v, top, W) {
  const cx = W / 2;
  const rx = 290;
  const ry = 128;
  const seatRy = ry + 56;
  const cy = top + seatRy + 46 + 52;
  let svg = `<ellipse cx="${cx}" cy="${cy + 14}" rx="${rx + 44}" ry="${ry + 44}" fill="#000" opacity="0.55" filter="url(#soft)"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + 34}" ry="${ry + 34}" fill="url(#rail)" stroke="#2A170A" stroke-width="3"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + 6}" ry="${ry + 6}" fill="none" stroke="${C.gold}" stroke-width="3" stroke-opacity="0.85"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#felt)"/>`;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="${rx - 30}" ry="${ry - 26}" fill="none" stroke="#E8C872" stroke-opacity="0.35" stroke-width="2"/>`;
  const place = potLabelPlacement(v);
  const potY = place === 'below-board' ? cy + 82 : place === 'above-board' ? cy - 92 : cy - 8;
  svg += `<text x="${cx}" y="${potY}" font-family="${FONT}" font-size="26" font-weight="800" fill="${C.white}" text-anchor="middle">${esc(v.pot || '')}</text>`;
  // Below the board the note sits right under the pot line, clear of the bottom seat's avatar.
  if (v.note) svg += pill(cx, cy + (place === 'below-board' ? 110 : v.board ? 112 : 42), v.note, 'gray');
  if (v.board) {
    const w = 74;
    const gap = 10;
    const start = cx - (v.board.length * w + (v.board.length - 1) * gap) / 2;
    v.board.forEach((code, i) => { svg += cardImage(start + i * (w + gap), cy - 62, w, code); });
  }
  const angles = SEAT_LAYOUT[v.seats.length];
  if (!angles) throw new Error(`no seat layout for ${v.seats.length} seats`);
  v.seats.forEach((s, i) => {
    const a = (angles[i] * Math.PI) / 180;
    const sx = cx + (rx + 92) * Math.cos(a);
    const sy = cy + seatRy * Math.sin(a);
    const r = 46;
    const avatarClip = `clip-${i}-${Math.round(sx)}`;
    svg += `<defs><clipPath id="${avatarClip}"><circle cx="${sx}" cy="${sy}" r="${r - 4}"/></clipPath></defs>`;
    svg += `<g opacity="${s.folded ? 0.45 : 1}">`;
    svg += `<circle cx="${sx}" cy="${sy}" r="${r + 5}" fill="#0B1220" stroke="url(#gunmetal)" stroke-width="5"${s.hero ? ' filter="url(#glowgreen)"' : ''}/>`;
    svg += `<image x="${sx - r + 4}" y="${sy - r + 4}" width="${2 * r - 8}" height="${2 * r - 8}" clip-path="url(#${avatarClip})" href="${avatar(s.avatar || 'shark')}"/>`;
    if (s.hero) svg += `<circle cx="${sx}" cy="${sy}" r="${r + 5}" fill="none" stroke="${C.green}" stroke-width="3"/>`;
    const plateW = Math.max(170, textWidth(s.name, 22) + 30);
    const py = sy + r + 8;
    svg += `<rect x="${sx - plateW / 2}" y="${py}" width="${plateW}" height="58" rx="12" fill="#07111F" stroke="${s.hero ? C.green : '#475569'}" stroke-width="2"/>`;
    svg += `<text x="${sx}" y="${py + 25}" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.white}" text-anchor="middle">${esc(s.name)}</text>`;
    svg += `<text x="${sx}" y="${py + 49}" font-family="${FONT}" font-size="19" font-weight="600" fill="${C.ice}" text-anchor="middle">${s.tag ? `${esc(s.tag)} · ` : ''}${esc(s.chips)} Chips</text>`;
    svg += '</g>';
    if (s.action) svg += pill(sx, sy - r - 26, s.action, s.tone);
    if (s.bet) {
      // Top and bottom seats put their chips beside the seat; side seats put them toward the pot.
      const vertical = Math.abs(Math.cos(a)) < 0.3;
      const bx = vertical ? sx + (s.heroCards ? -1 : 1) * (r + 110) : sx + (cx - sx) * 0.42 - 10;
      const by = vertical ? sy + (Math.sin(a) > 0 ? -18 : 40) : sy + (cy - sy) * 0.42 + 10;
      svg += chipStack(bx, by, s.bet);
    }
    if (v.dealer === s.tag) {
      const side = sx > cx + 1 ? -1 : sx < cx - 1 ? 1 : -1;
      const dx = sx + side * (r + 34);
      const dy = sy - (Math.sin(a) > 0.5 ? 6 : -4);
      svg += `<circle cx="${dx}" cy="${dy}" r="20" fill="url(#chrome)" stroke="#0F172A" stroke-width="2"/>`;
      svg += `<text x="${dx}" y="${dy + 8}" font-family="${FONT}" font-size="22" font-weight="900" fill="#0F172A" text-anchor="middle">D</text>`;
    }
    if (s.heroCards) {
      s.heroCards.forEach((code, k) => { svg += cardImage(sx + r + 104 + k * 62, sy - 52, 76, code, { hi: true }); });
    }
  });
  return { svg, height: 2 * seatRy + 46 * 2 + 52 + 72 };
}

function renderButtons(v, top, W) {
  const n = v.items.length;
  const gap = 20;
  const w = (W - 120 - gap * (n - 1)) / n;
  let svg = '';
  v.items.forEach((item, i) => {
    const x = 60 + i * (w + gap);
    svg += `<rect x="${x}" y="${top}" width="${w}" height="96" rx="16" fill="url(#btn-${item.tone || 'blue'})" stroke="${item.on ? '#FFFFFF' : 'url(#chrome)'}" stroke-width="${item.on ? 4 : 2}"${item.on ? ' filter="url(#glowcyan)"' : ''}/>`;
    svg += `<rect x="${x + 10}" y="${top + 6}" width="${w - 20}" height="30" rx="12" fill="#FFFFFF" opacity="0.12"/>`;
    svg += `<text x="${x + w / 2}" y="${top + 44}" font-family="${FONT}" font-size="30" font-weight="900" fill="${C.white}" text-anchor="middle">${esc(item.label)}</text>`;
    svg += text(x + w / 2, top + 76, item.sub || '', { size: 19, weight: 600, fill: '#E2E8F0', anchor: 'middle', width: w - 20, maxLines: 1 }).svg;
  });
  return { svg, height: 100 };
}

function renderCards(v, top, W, { alone = false, cardW = v.groups.length > 1 ? (alone ? 128 : 100) : (alone ? 150 : 130), labelSize = 28, labelFill = C.ice, gap = 16, after = 24 } = {}) {
  let y = top;
  let svg = '';
  for (const group of v.groups) {
    const n = group.cards.length;
    const w = Math.min(cardW, Math.floor((W - 140 - (n - 1) * gap) / n));
    svg += `<text x="${W / 2}" y="${y + labelSize}" font-family="${FONT}" font-size="${labelSize}" font-weight="800" fill="${labelFill}" text-anchor="middle">${esc(group.label)}</text>`;
    y += labelSize + 20;
    const start = (W - (n * w + (n - 1) * gap)) / 2;
    group.cards.forEach((code, i) => {
      svg += cardImage(start + i * (w + gap), y, w, code, { hi: group.hi?.includes(i), dim: group.dim?.includes(i) });
    });
    y += Math.round(w * 1.4) + after;
  }
  return { svg, height: y - top };
}

function renderTiles(v, top, W, { alone = false } = {}) {
  const cols = v.items.length === 1 ? 1 : 2;
  const gap = 24;
  const w = (W - 120 - gap * (cols - 1)) / cols;
  const h = alone ? 210 : 150;
  let svg = '';
  v.items.forEach((item, i) => {
    const x = 60 + (i % cols) * (w + gap);
    const y = top + Math.floor(i / cols) * (h + gap);
    svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="url(#tile)" stroke="url(#gunmetal)" stroke-width="3"/>`;
    svg += `<rect x="${x + 18}" y="${y + 1}" width="${w - 36}" height="3" fill="url(#led)"/>`;
    const fit = (value, max, weight) => Math.min(max, Math.floor((w - 40) / (String(value).length * (weight >= 700 ? 0.58 : 0.54))));
    svg += text(x + w / 2, y + (alone ? 66 : 48), item.label, { size: fit(item.label, alone ? 30 : 25, 700), weight: 700, fill: C.ice, anchor: 'middle', width: w - 30, maxLines: 1 }).svg;
    const size = fit(item.value, alone ? 66 : 54, 900);
    svg += text(x + w / 2, y + (alone ? 152 : 112), item.value, { size, weight: 900, fill: tone(item.tone), anchor: 'middle', width: w - 30, maxLines: 1 }).svg;
  });
  const rows = Math.ceil(v.items.length / cols);
  return { svg, height: rows * h + (rows - 1) * gap + 10 };
}

function renderList(v, top, W, { alone = false } = {}) {
  let y = top;
  let svg = '';
  v.items.forEach((item, i) => {
    const done = i < (v.done || 0);
    const rowH = alone ? 108 : 86;
    const mid = y + rowH / 2;
    svg += `<rect x="60" y="${y}" width="${W - 120}" height="${rowH}" rx="16" fill="url(#tile)" stroke="url(#gunmetal)" stroke-width="2"/>`;
    svg += `<rect x="60" y="${y + 14}" width="6" height="${rowH - 28}" rx="3" fill="${done ? C.green : '#475569'}"${done ? ' filter="url(#glowgreen)"' : ''}/>`;
    svg += `<circle cx="118" cy="${mid}" r="26" fill="${done ? 'rgba(74,222,128,0.2)' : '#0B1B2E'}" stroke="${done ? C.green : '#475569'}" stroke-width="3"${done ? ' filter="url(#glowgreen)"' : ''}/>`;
    if (done) svg += `<path d="M 105 ${mid + 1} l 9 10 l 17 -20" fill="none" stroke="${C.green}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    svg += text(170, mid + (alone ? 14 : 12), item, { size: alone ? 40 : 34, weight: 700, fill: C.white, width: W - 270, maxLines: 1 }).svg;
    y += rowH + (alone ? 22 : 18);
  });
  return { svg, height: y - top };
}

function renderFormula(v, top, W) {
  const h = 50 + v.lines.length * 64;
  let svg = `<rect x="60" y="${top}" width="${W - 120}" height="${h}" rx="18" fill="url(#tile)" stroke="${C.cyan}" stroke-width="2.5"/>`;
  v.lines.forEach((line, i) => {
    const last = i === v.lines.length - 1;
    svg += `<text x="${W / 2}" y="${top + 70 + i * 64}" font-family="${FONT}" font-size="${last ? 46 : 38}" font-weight="${last ? 900 : 700}" fill="${last ? C.green : C.white}" text-anchor="middle">${esc(line)}</text>`;
  });
  return { svg, height: h + 24 };
}

function renderOnline(v, top, W) {
  const x = 120;
  const w = W - 240;
  const h = 560;
  let svg = `<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="34" fill="#030812" stroke="url(#gunmetal)" stroke-width="6"/>`;
  svg += `<rect x="${x + 16}" y="${top + 16}" width="${w - 32}" height="${h - 32}" rx="22" fill="#0A1422"/>`;
  const cx = W / 2;
  const cy = top + 190;
  svg += `<ellipse cx="${cx}" cy="${cy}" rx="250" ry="110" fill="#0B3B2A" stroke="#1F2937" stroke-width="10"/>`;
  svg += `<text x="${cx}" y="${cy + 10}" font-family="${FONT}" font-size="26" font-weight="800" fill="${C.white}" text-anchor="middle">Pot: 14</text>`;
  [[cx - 300, cy - 40, 'cowboy'], [cx + 300, cy - 40, 'fox'], [cx, cy - 150, 'detective']].forEach(([sx, sy, who], i) => {
    svg += `<defs><clipPath id="on-${i}"><circle cx="${sx}" cy="${sy}" r="32"/></clipPath></defs>`;
    svg += `<circle cx="${sx}" cy="${sy}" r="36" fill="#111827" stroke="url(#gunmetal)" stroke-width="4"/>`;
    svg += `<image x="${sx - 32}" y="${sy - 32}" width="64" height="64" clip-path="url(#on-${i})" href="${avatar(who)}" opacity="0.8"/>`;
  });
  const hy = cy + 150;
  svg += `<circle cx="${cx}" cy="${hy}" r="46" fill="none" stroke="#1E3A5F" stroke-width="8"/>`;
  svg += `<path d="M ${cx} ${hy - 46} A 46 46 0 1 1 ${cx - 40} ${hy + 23}" fill="none" stroke="${C.green}" stroke-width="8" stroke-linecap="round" filter="url(#glowgreen)"/>`;
  svg += `<circle cx="${cx}" cy="${hy}" r="34" fill="#0F2A1C" stroke="${C.green}" stroke-width="3"/>`;
  svg += `<text x="${cx}" y="${hy + 8}" font-family="${FONT}" font-size="22" font-weight="900" fill="${C.white}" text-anchor="middle">You</text>`;
  svg += pill(cx + 150, hy - 10, 'Your Turn', 'green');
  const by = top + h - 150;
  const bw = (w - 32 - 2 * 16 - 40) / 3;
  [['Fold', 'red'], [`Call ${v.toCall}`, 'blue'], [`Raise To ${v.raiseTo}`, 'green']].forEach(([label, t], i) => {
    const bx = x + 36 + i * (bw + 16);
    svg += `<rect x="${bx}" y="${by}" width="${bw}" height="70" rx="14" fill="url(#btn-${t})" stroke="${i === 1 ? '#FFFFFF' : 'url(#chrome)'}" stroke-width="${i === 1 ? 3 : 1.5}"${i === 1 ? ' filter="url(#glowcyan)"' : ''}/>`;
    svg += `<text x="${bx + bw / 2}" y="${by + 45}" font-family="${FONT}" font-size="28" font-weight="900" fill="${C.white}" text-anchor="middle">${esc(label)}</text>`;
  });
  const ty = top + h - 52;
  svg += `<text x="${x + 40}" y="${ty + 6}" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.ice}">Time Bank</text>`;
  svg += `<rect x="${x + 190}" y="${ty - 12}" width="${w - 240}" height="20" rx="10" fill="#0B1B2E" stroke="#334155"/>`;
  svg += `<rect x="${x + 190}" y="${ty - 12}" width="${(w - 240) * v.timeBank}" height="20" rx="10" fill="${C.cyan}" filter="url(#glowcyan)"/>`;
  return { svg, height: h + 20 };
}

/**
 * Hands side by side: each row is a name, a line under it, and its cards.
 * Used for showdowns (two private cards per row, with the board as a row)
 * and for the hand ladder (five cards per row). `hi` marks cards by index.
 */
function renderHands(v, top, W) {
  const rowH = v.rows.length > 5 ? 104 : v.rows.length > 4 ? 114 : 128;
  const cw = v.rows.length > 5 ? 54 : v.rows.length > 4 ? 60 : 68;
  const ch = Math.round(cw * 1.4);
  const gap = 8;
  let y = top;
  let svg = '';
  for (const row of v.rows) {
    const win = row.tone === 'green';
    svg += `<rect x="60" y="${y}" width="${W - 120}" height="${rowH - 14}" rx="16" fill="url(#tile)" stroke="${win ? C.green : 'url(#gunmetal)'}" stroke-width="${win ? 3 : 2}"${win ? ' filter="url(#glowgreen)"' : ''}/>`;
    const n = row.cards.length;
    const cardsW = n * cw + (n - 1) * gap;
    const cx0 = W - 84 - cardsW;
    const labelW = cx0 - 84 - 20;
    const mid = y + (rowH - 14) / 2;
    const fit = (value, max) => Math.min(max, Math.floor(labelW / (String(value).length * 0.57)));
    if (row.note) {
      svg += `<text x="84" y="${mid - 8}" font-family="${FONT}" font-size="${fit(row.label, 30)}" font-weight="800" fill="${C.white}">${esc(row.label)}</text>`;
      svg += `<text x="84" y="${mid + 26}" font-family="${FONT}" font-size="${fit(row.note, 23)}" font-weight="700" fill="${tone(row.tone || 'ice')}">${esc(row.note)}</text>`;
    } else {
      svg += `<text x="84" y="${mid + 10}" font-family="${FONT}" font-size="${fit(row.label, 30)}" font-weight="800" fill="${C.white}">${esc(row.label)}</text>`;
    }
    row.cards.forEach((code, i) => {
      svg += cardImage(cx0 + i * (cw + gap), mid - ch / 2, cw, code, { hi: row.hi?.includes(i), dim: row.dim?.includes(i) });
    });
    y += rowH;
  }
  return { svg, height: y - top };
}

/**
 * The 13x13 starting-hand chart: pairs on the diagonal, suited hands above it,
 * offsuit hands below. `shade` colors a region ('pairs', 'suited', 'offsuit');
 * `mark` highlights named hands (AKs, 77, KJo) in `tone`.
 */
function renderMatrix(v, top, W) {
  const cell = 48;
  const size = cell * 13;
  const x0 = (W - size) / 2;
  const marks = new Map((v.mark || []).map((m) => [m.hand, m.tone || 'cyan']));
  let svg = `<rect x="${x0 - 8}" y="${top - 8}" width="${size + 16}" height="${size + 16}" rx="14" fill="#06101F" stroke="url(#gunmetal)" stroke-width="3"/>`;
  for (let r = 0; r < 13; r += 1) {
    for (let c = 0; c < 13; c += 1) {
      const name = matrixHandName(r, c);
      const region = r === c ? 'pairs' : c > r ? 'suited' : 'offsuit';
      const shaded = (v.shade || []).includes(region);
      const base = { pairs: '#7C5E12', suited: '#14532D', offsuit: '#1E3A5F' }[region];
      const x = x0 + c * cell;
      const y = top + r * cell;
      const mark = marks.get(name);
      svg += `<rect x="${x + 1.5}" y="${y + 1.5}" width="${cell - 3}" height="${cell - 3}" rx="6" fill="${mark ? tone(mark) : base}" opacity="${mark || shaded ? 1 : 0.32}"/>`;
      svg += `<text x="${x + cell / 2}" y="${y + cell / 2 + 6}" font-family="${FONT}" font-size="${name.length === 3 ? 15 : 17}" font-weight="800" fill="${mark ? '#04101C' : C.white}" fill-opacity="${mark || shaded ? 1 : 0.55}" text-anchor="middle">${esc(name)}</text>`;
      if (mark) svg += `<rect x="${x + 1.5}" y="${y + 1.5}" width="${cell - 3}" height="${cell - 3}" rx="6" fill="none" stroke="#FFFFFF" stroke-width="2.5"/>`;
    }
  }
  if (HAND_MATRIX_RANKS.length !== 13) throw new Error('the chart has thirteen ranks');
  return { svg, height: size + 16 };
}

const RENDERERS = { table: renderTable, buttons: renderButtons, cards: renderCards, tiles: renderTiles, list: renderList, formula: renderFormula, online: renderOnline, hands: renderHands, matrix: renderMatrix };

// ------------------------------------------------------------- frames ------

/** The header line naming where a clip plays: its lessons, or a bonus clip's own label. */
export function clipHeader(slug, script) {
  if (script.header) return script.header;
  const ids = script.topics.map(lessonIdForTopic);
  const nums = ids.map((id) => id.replace(/^lesson-/, '').replace(/-/g, '.'));
  const phases = [...new Set(nums.map((n) => n.split('.')[0]))];
  const phaseLabel = phases.length === 1 ? `Phase ${phases[0]}` : `Phase ${phases.slice(0, -1).join(', ')} & ${phases.at(-1)}`;
  // Collapse runs inside one course: 4.2.2, 4.2.3, 4.2.4, 4.2.5 -> 4.2.2 To 4.2.5.
  const parts = [];
  let run = [nums[0]];
  const next = (a, b) => {
    const [p1, c1, l1] = a.split('.').map(Number);
    const [p2, c2, l2] = b.split('.').map(Number);
    return p1 === p2 && c1 === c2 && l2 === l1 + 1;
  };
  for (const n of nums.slice(1)) {
    if (next(run.at(-1), n)) run.push(n);
    else { parts.push(run); run = [n]; }
  }
  parts.push(run);
  const labels = parts.flatMap((r) => (r.length >= 3 ? [`${r[0]} To ${r.at(-1)}`] : r));
  const lessonWord = nums.length === 1 ? 'Lesson' : 'Lessons';
  const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} & ${labels.at(-1)}`;
  return `${phaseLabel} · ${lessonWord} ${list}`;
}

export function clipFrameSvg({ slug, script, frameIndex, cue }) {
  currentDeck = script.deck || 'four-color';
  const W = 1080;
  const H = 1414;
  const frame = script.frames[frameIndex];
  const count = script.frames.length;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${DEFS}</defs>`;
  svg += `<rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H * 0.5}" fill="url(#glow)"/>`;
  for (let i = -H; i < W; i += 46) svg += `<line x1="${i}" y1="0" x2="${i + H}" y2="${H}" stroke="#FFFFFF" stroke-opacity="0.018" stroke-width="2"/>`;
  svg += `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="30" fill="none" stroke="url(#gunmetal)" stroke-width="7"/>`;
  svg += `<rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="22" fill="none" stroke="#38BDF8" stroke-opacity="0.45" stroke-width="1.5"/>`;
  svg += [rivet(32, 32, 8), rivet(W - 32, 32, 8), rivet(32, H - 32, 8), rivet(W - 32, H - 32, 8)].join('');

  // Header: logo, brand and the lessons this clip plays in.
  svg += `<image x="44" y="42" width="120" height="120" href="${logo()}"/>`;
  svg += `<text x="180" y="96" font-family="${FONT}" font-size="46" font-weight="900" fill="url(#chrome)">Smarter.Poker</text>`;
  const pillX = 180 + textWidth('Smarter.Poker', 46, 900) + 8;
  svg += `<rect x="${pillX}" y="62" width="214" height="44" rx="22" fill="#0B2540" stroke="${C.cyan}" stroke-width="2" filter="url(#glowcyan)"/>`;
  svg += `<text x="${pillX + 107}" y="92" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.ice}" text-anchor="middle">Poker Academy</text>`;
  const header = clipHeader(slug, script);
  // The longest lesson list (nine lessons) is shrunk to stay on its one line.
  const headerSize = Math.min(27, Math.floor(860 / (header.length * 0.545)));
  svg += text(180, 144, header, { size: headerSize, weight: 700, fill: C.ice, width: 860, maxLines: 1 }).svg;
  svg += `<rect x="44" y="180" width="${W - 88}" height="2" fill="url(#led)"/>`;

  // Title, step and progress.
  const title = text(48, 244, script.title, { size: 46, weight: 900, fill: C.white, width: W - 96, lh: 1.16, maxLines: 2 });
  svg += title.svg;
  let y = 244 + title.height - 18;
  const step = `Step ${frameIndex + 1} Of ${count} · ${frame.step}`;
  const stepW = Math.min(W - 96, textWidth(step, 24, 800) + 44);
  svg += `<rect x="48" y="${y}" width="${stepW}" height="48" rx="24" fill="#0B2540" stroke="${C.cyan}" stroke-width="2"/>`;
  svg += `<text x="70" y="${y + 33}" font-family="${FONT}" font-size="24" font-weight="800" fill="${C.cyan}">${esc(step)}</text>`;
  y += 66;
  const seg = (W - 96 - (count - 1) * 10) / count;
  for (let i = 0; i < count; i += 1) {
    svg += `<rect x="${48 + i * (seg + 10)}" y="${y}" width="${seg}" height="8" rx="4" fill="${i <= frameIndex ? C.cyan : '#1E293B'}"${i === frameIndex ? ' filter="url(#glowcyan)"' : ''}/>`;
  }
  y += 28;

  // Main panel with the frame's visuals.
  const panelTop = y;
  const panelBottom = 1118;
  svg += plate(36, panelTop, W - 72, panelBottom - panelTop);
  const options = { alone: frame.visuals.length === 1 };
  const visualsHeight = frame.visuals.reduce((sum, v) => sum + RENDERERS[v.type](v, 0, W, options).height, 0) + (frame.visuals.length - 1) * 16;
  let vy = panelTop + Math.max(20, (panelBottom - panelTop - visualsHeight) / 2);
  for (const visual of frame.visuals) {
    const render = RENDERERS[visual.type];
    if (!render) throw new Error(`Unknown visual ${visual.type} in ${slug}`);
    const out = render(visual, vy, W, options);
    svg += out.svg;
    vy += out.height + 16;
  }
  if (vy - 16 > panelBottom - 14) throw new Error(`${slug} frame ${frameIndex + 1} overflows its panel (${Math.round(vy)} > ${panelBottom - 20})`);

  // Coach narration box with the words being spoken.
  const boxTop = 1136;
  svg += `<rect x="36" y="${boxTop}" width="${W - 72}" height="176" rx="22" fill="#08121F" stroke="url(#gunmetal)" stroke-width="3"/>`;
  svg += `<rect x="60" y="${boxTop + 1}" width="${W - 120}" height="3" fill="url(#led)"/>`;
  svg += `<text x="64" y="${boxTop + 40}" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.cyan}">Coach Narration · Step ${frameIndex + 1} Of ${count}</text>`;
  svg += `<text x="${W - 64}" y="${boxTop + 40}" font-family="${FONT}" font-size="20" font-weight="700" fill="${C.slate}" text-anchor="end">Play-Credit Training Example</text>`;
  svg += text(64, boxTop + 88, cue, { size: 34, weight: 800, fill: C.white, width: W - 128, lh: 1.25, maxLines: 3 }).svg;

  svg += `<rect x="200" y="1336" width="${W - 400}" height="1.5" fill="url(#led)"/>`;
  svg += `<text x="${W / 2}" y="1374" font-family="${FONT}" font-size="26" font-weight="800" fill="#E2E8F0" text-anchor="middle">Practice Every Decision Free In Smarter.Poker Academy</text>`;
  svg += `<rect width="${W}" height="${H}" fill="url(#vignette)" pointer-events="none"/>`;
  return svg + '</svg>';
}

/** The 720x540 narrated card clip layout of public/academy/foundations. */
export function foundationFrameSvg({ slug, script, frameIndex, cue }) {
  currentDeck = script.deck || 'four-color';
  const W = 720;
  const H = 540;
  const frame = script.frames[frameIndex];
  const count = script.frames.length;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${DEFS}
    <linearGradient id="fbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#123326"/><stop offset="1" stop-color="#071A13"/></linearGradient></defs>`;
  svg += `<rect width="${W}" height="${H}" fill="url(#fbg)"/>`;
  svg += `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="14" fill="none" stroke="url(#gunmetal)" stroke-width="3"/>`;
  svg += `<text x="32" y="40" font-family="${FONT}" font-size="17" font-weight="800" fill="${C.gold}" letter-spacing="1">SMARTER.POKER</text>`;
  svg += `<text x="${W - 32}" y="40" font-family="${FONT}" font-size="15" font-weight="700" fill="#A7B8AE" text-anchor="end" letter-spacing="1">POKER ACADEMY</text>`;
  svg += `<rect x="32" y="56" width="${W - 64}" height="1.5" fill="#E8C872" opacity="0.35"/>`;
  svg += `<text x="32" y="98" font-family="${FONT}" font-size="31" font-weight="800" fill="#F5F0E1">${esc(frame.step.charAt(0).toUpperCase() + frame.step.slice(1))}</text>`;
  let y = 118;
  for (const visual of frame.visuals) {
    if (visual.type !== 'cards') throw new Error(`${slug}: foundation clips show cards only`);
    const out = renderCards(visual, y, W, { cardW: visual.groups.length > 1 ? 70 : 96, labelSize: 17, labelFill: '#CFE3D6', gap: 12, after: 12 });
    svg += out.svg;
    y += out.height;
  }
  if (y > 432) throw new Error(`${slug} frame ${frameIndex + 1} overflows (${Math.round(y)})`);
  svg += `<rect x="32" y="440" width="${W - 64}" height="1.5" fill="#E8C872" opacity="0.35"/>`;
  svg += text(32, 478, cue, { size: 24, weight: 800, fill: '#F5F0E1', width: W - 64, maxLines: 2, lh: 1.2 }).svg;
  const seg = (W - 64 - (count - 1) * 6) / count;
  for (let i = 0; i < count; i += 1) {
    svg += `<rect x="${32 + i * (seg + 6)}" y="518" width="${seg}" height="5" rx="2.5" fill="${i <= frameIndex ? C.gold : '#29443A'}"/>`;
  }
  return svg + '</svg>';
}

// ---------------------------------------------------------- narration -----

// What each published clip was drawn from: a hash of its whole script, frames
// included. The narration hash covers only the spoken words, so without this a
// change to a picture alone (a stack, a card, a label) would never re-render.
const RENDERS_FILE = join(ROOT, 'scripts', 'academy-video', 'course1ClipRenders.json');

export function pictureHash(script) {
  // A clip whose table shows a board is drawn by the revised table layout, so
  // its hash names that revision and a layout change re-renders it.
  const boardTable = script.frames.some((f) => f.visuals.some((v) => v.type === 'table' && v.board));
  return createHash('sha256').update(JSON.stringify(script) + (boardTable ? TABLE_LAYOUT_REVISION : '')).digest('hex').slice(0, 16);
}

export function readRenders() {
  return existsSync(RENDERS_FILE) ? JSON.parse(readFileSync(RENDERS_FILE, 'utf8')) : { clips: {} };
}

// The cache revision players request each re-made clip with
// (src/content/academy/videoEdition.mjs). It is the clip's render hash, so a
// re-render always gets a new URL and no browser, offline pack or CDN keeps
// serving the older recording under the old one (2026-12-11: four clips were
// re-rendered and kept the 2026-12-10 revision their predecessors were cached
// under for thirty days).
const REVISIONS_FILE = join(ROOT, 'src', 'content', 'academy', 'clipRevisions.mjs');

export function clipRevisionsSource(renders = readRenders()) {
  const entries = Object.entries(renders.clips || {}).sort(([a], [b]) => a.localeCompare(b));
  return '// Generated by scripts/academy-video/renderCourse1Clips.mjs from course1ClipRenders.json.\n' +
    '// Each re-made clip is requested as <file>?v=<revision>; a re-render changes it.\n' +
    'export const CLIP_REVISIONS = Object.freeze({\n' +
    entries.map(([slug, hash]) => `  '${slug}': '${String(hash).slice(0, 10)}',\n`).join('') + '});\n';
}

function recordRender(slug) {
  const renders = readRenders();
  renders.clips = { ...renders.clips, [slug]: pictureHash(COURSE1_CLIP_SCRIPTS[slug]) };
  renders.clips = Object.fromEntries(Object.entries(renders.clips).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(RENDERS_FILE, JSON.stringify(renders, null, 2) + '\n');
  writeFileSync(REVISIONS_FILE, clipRevisionsSource(renders));
}

export function readNarration() {
  return existsSync(NARRATION_FILE) ? JSON.parse(readFileSync(NARRATION_FILE, 'utf8')) : { clips: {} };
}

/** Recorded cue lengths for the clip's CURRENT script, or null. */
export function recordedLengths(slug, script, narration = readNarration()) {
  const entry = narration.clips?.[slug];
  if (!entry || entry.hash !== scriptHash(script)) return null;
  return entry.cues;
}

function narrationTrack(slug, timeline, seconds, work) {
  const inputs = [];
  const chains = [];
  timeline.cues.forEach((cue, i) => {
    const wav = join(NARRATION_DIR, slug, `${i + 1}.wav`);
    if (!existsSync(wav)) throw new Error(`${slug}: missing ${wav}; run narrateCourse1Clips.py first`);
    inputs.push('-i', wav);
    chains.push(`[${i}:a]aresample=48000,adelay=${Math.round(cue.start * 1000)}:all=1[a${i}]`);
  });
  const n = timeline.cues.length;
  const mix = `${chains.join(';')};${timeline.cues.map((_, i) => `[a${i}]`).join('')}amix=inputs=${n}:normalize=0:duration=longest,apad=whole_dur=${seconds},atrim=0:${seconds}[out]`;
  const raw = join(work, 'narration.wav');
  run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-filter_complex', mix, '-map', '[out]', '-ac', '1', '-ar', '48000', raw]);
  const probe = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', raw, '-af', `loudnorm=${LOUDNESS}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  // Some ffmpeg builds print stream statistics after the loudnorm JSON, so take exactly the last {...} block.
  const open = probe.stderr.lastIndexOf('{');
  const measured = JSON.parse(probe.stderr.slice(open, probe.stderr.indexOf('}', open) + 1));
  return {
    path: raw,
    filter: `loudnorm=${LOUDNESS}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true,aresample=48000`,
  };
}

// ------------------------------------------------------------- render -----

function outputDir(script, out) {
  if (out) return out;
  return join(ROOT, 'public', 'academy', script.kind === 'foundation' ? 'foundations' : 'clips');
}

/**
 * One picture per cue. A picture shows from the end of the previous cue's
 * caption gap; pictures crossfade for CROSSFADE seconds.
 */
function segments(timeline) {
  return timeline.cues.map((cue, i) => {
    const start = i === 0 ? 0 : Math.max(timeline.cues[i - 1].end, cue.start - 0.3);
    const end = i === timeline.cues.length - 1 ? timeline.seconds : Math.max(timeline.cues[i].end, timeline.cues[i + 1].start - 0.3);
    return { start, end, cue };
  });
}

export function renderClip(slug, { silent = false, out = null, stills = null } = {}) {
  const script = COURSE1_CLIP_SCRIPTS[slug];
  if (!script) throw new Error(`No script for ${slug}`);
  const spoken = silent ? null : recordedLengths(slug, script);
  if (!silent && !spoken) throw new Error(`${slug}: no narration for the current script; run narrateCourse1Clips.py ${slug}`);
  const timeline = buildClipTimeline(script, spoken);
  if (timeline.seconds > MAX_SECONDS) throw new Error(`${slug} runs ${timeline.seconds}s, over ${MAX_SECONDS}s`);
  const dir = outputDir(script, out);
  mkdirSync(dir, { recursive: true });
  const foundation = script.kind === 'foundation';
  const [W, H] = foundation ? [720, 540] : [1080, 1414];
  const work = mkdtempSync(join(tmpdir(), 'c1clip-'));
  try {
    const segs = segments(timeline);
    const pngs = segs.map((seg, i) => {
      const svgPath = join(work, `c${i}.svg`);
      const pngPath = join(work, `c${i}.png`);
      const draw = foundation ? foundationFrameSvg : clipFrameSvg;
      writeFileSync(svgPath, draw({ slug, script, frameIndex: seg.cue.frame, cue: seg.cue.text }));
      run('rsvg-convert', ['-w', String(W), '-h', String(H), svgPath, '-o', pngPath]);
      return pngPath;
    });
    // Each picture is an input looped for its segment plus the crossfade it hands to the next.
    const inputs = [];
    segs.forEach((seg, i) => {
      const len = seg.end - seg.start + (i < segs.length - 1 ? CROSSFADE : 0);
      inputs.push('-loop', '1', '-framerate', String(FPS), '-t', len.toFixed(3), '-i', pngs[i]);
    });
    const chains = segs.map((_, i) => `[${i}:v]format=yuv420p,setsar=1[v${i}]`);
    let last = 'v0';
    for (let i = 1; i < segs.length; i += 1) {
      const label = i === segs.length - 1 ? 'vx' : `x${i}`;
      chains.push(`[${last}][v${i}]xfade=transition=fade:duration=${CROSSFADE}:offset=${segs[i].start.toFixed(3)}[${label}]`);
      last = label;
    }
    if (segs.length === 1) chains.push('[v0]null[vx]');
    chains.push(`[vx]fade=t=in:st=0:d=0.4,fade=t=out:st=${timeline.seconds - 0.5}:d=0.5,trim=0:${timeline.seconds},format=yuv420p[vout]`);
    const file = clipFile(slug);
    const mp4 = join(dir, `${file}.mp4`);
    const video = ['-map', '[vout]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', foundation ? '24' : '22',
      '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-t', String(timeline.seconds)];
    if (silent) {
      run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-filter_complex', chains.join(';'), ...video, '-an', '-movflags', '+faststart', mp4]);
    } else {
      const narration = narrationTrack(slug, timeline, timeline.seconds, work);
      const audioIndex = segs.length;
      run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-i', narration.path, '-filter_complex', `${chains.join(';')};[${audioIndex}:a]${narration.filter}[aout]`,
        ...video, '-map', '[aout]', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '48000', '-movflags', '+faststart', mp4]);
    }
    if (!foundation) {
      const posterCue = segs[Math.min(1, segs.length - 1)];
      run(FFMPEG, ['-y', '-v', 'error', '-i', pngs[segs.indexOf(posterCue)], '-c:v', 'libwebp', '-quality', '80', join(dir, `${file}.webp`)]);
    }
    writeFileSync(join(dir, `${file}.vtt`), clipVtt(timeline));
    // A clip that kept its published English words keeps its Spanish track, moved onto the new timing.
    if (script.spanish) writeFileSync(join(dir, `${file}.es.vtt`), retimeVtt(readFileSync(join(outputDir(script), `${file}.es.vtt`), 'utf8'), timeline));
    verifyClip(slug, { dir, silent, seconds: timeline.seconds });
    if (stills) contactSheet(slug, mp4, timeline.cues, stills, foundation);
    return { slug, seconds: timeline.seconds, mp4 };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Decode the whole MP4 and check streams, length, faststart and captions. Throws on any problem. */
export function verifyClip(slug, { dir = null, silent = false, seconds = null } = {}) {
  const script = COURSE1_CLIP_SCRIPTS[slug];
  const base = dir || outputDir(script);
  const file = clipFile(slug);
  const mp4 = join(base, `${file}.mp4`);
  const decode = spawnSync(FFMPEG, ['-v', 'error', '-i', mp4, '-f', 'null', '-'], { encoding: 'utf8' });
  if (decode.status !== 0 || decode.stderr.trim()) throw new Error(`${slug} did not decode cleanly: ${decode.stderr}`);
  const probe = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,sample_rate,channels', '-of', 'json', mp4]).toString());
  const v = probe.streams.filter((s) => s.codec_type === 'video');
  const a = probe.streams.filter((s) => s.codec_type === 'audio');
  const [W, H] = script.kind === 'foundation' ? [720, 540] : [1080, 1414];
  if (v.length !== 1 || v[0].codec_name !== 'h264' || v[0].width !== W || v[0].height !== H) throw new Error(`${slug}: expected one ${W}x${H} H.264 stream`);
  if (!silent && (a.length !== 1 || a[0].codec_name !== 'aac' || Number(a[0].sample_rate) !== 48000)) throw new Error(`${slug}: expected one 48 kHz AAC narration track`);
  const buffer = readFileSync(mp4);
  if (buffer.indexOf('moov') > buffer.indexOf('mdat')) throw new Error(`${slug}: moov must precede mdat (faststart)`);
  const duration = mp4Duration(buffer);
  if (duration > MAX_SECONDS + 0.05) throw new Error(`${slug}: ${duration}s is over ${MAX_SECONDS}s`);
  if (seconds !== null && statedSeconds(duration) !== seconds) throw new Error(`${slug}: rendered ${duration}s, timeline says ${seconds}s`);
  const captions = vttCueTexts(readFileSync(join(base, `${file}.vtt`), 'utf8'));
  if (JSON.stringify(captions) !== JSON.stringify(clipCues(script))) throw new Error(`${slug}: captions differ from the script`);
  if (script.kind !== 'foundation' && !existsSync(join(base, `${file}.webp`))) throw new Error(`${slug}: missing poster`);
  if (script.spanish && vttCueTexts(readFileSync(join(base, `${file}.es.vtt`), 'utf8')).length !== captions.length) throw new Error(`${slug}: the Spanish track does not have one cue per English cue`);
  return { duration };
}

function contactSheet(slug, mp4, cues, stillsDir, foundation) {
  mkdirSync(stillsDir, { recursive: true });
  // The middle of an early, a middle and a late caption cue, so no still lands inside a crossfade.
  const pick = (p) => cues[Math.min(cues.length - 1, Math.floor(cues.length * p))];
  const points = [0.1, 0.5, 0.95].map((p) => ((pick(p).start + pick(p).end) / 2).toFixed(2));
  const files = points.map((t, i) => {
    const file = join(stillsDir, `${slug}-${i + 1}.png`);
    run(FFMPEG, ['-y', '-v', 'error', '-ss', t, '-i', mp4, '-frames:v', '1', file]);
    return file;
  });
  const scale = foundation ? 'scale=720:540' : 'scale=540:707';
  run(FFMPEG, ['-y', '-v', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex',
    `[0]${scale}[a];[1]${scale}[b];[2]${scale}[c];[a][b][c]hstack=3`, join(stillsDir, `${slug}-contact-sheet.png`)]);
}

// -------------------------------------------------- clip list metadata ----

const LISTS = {
  lesson: join(ROOT, 'src', 'content', 'academy', 'lessonVideos.json'),
  bonus: join(ROOT, 'src', 'content', 'academy', 'academyBonusVideos.json'),
};

/**
 * Write a narrated clip's title, seconds (from the MP4's own duration) and
 * transcript (from its own captions) into its clip list. Lesson clips also get
 * their script's topics.
 */
export function syncClipMetadata(slug) {
  const script = COURSE1_CLIP_SCRIPTS[slug];
  if (script.kind === 'foundation') return false;
  const dir = outputDir(script);
  const name = clipFile(slug);
  const duration = mp4Duration(readFileSync(join(dir, `${name}.mp4`)));
  const transcript = vttCueTexts(readFileSync(join(dir, `${name}.vtt`), 'utf8'));
  const file = LISTS[script.kind];
  const list = JSON.parse(readFileSync(file, 'utf8'));
  const entry = list.find((clip) => clip.slug === name);
  if (!entry) throw new Error(`${slug} is not in ${file}`);
  entry.title = script.title;
  if (script.kind === 'lesson') entry.topics = [...script.topics];
  if (script.kind === 'bonus' && script.header) entry.subtitle = script.header;
  entry.seconds = statedSeconds(duration);
  entry.transcript = transcript;
  writeJsonLike(file, list);
  return true;
}

/** Write JSON in the file's existing style: two-space indent, and \u escapes when the file already escapes non-ASCII. */
export function writeJsonLike(file, data) {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : '';
  let out = JSON.stringify(data, null, 2) + '\n';
  // eslint-disable-next-line no-control-regex
  if (/\\u[0-9a-f]{4}/i.test(before) && !/[^\x00-\x7F]/.test(before)) {
    out = out.replace(/[\u0080-\uffff]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  }
  writeFileSync(file, out);
}

/**
 * Clips whose published files do not match their current script: no narration
 * recorded from this exact script, or captions, transcript, title or seconds
 * that differ from what the recorded narration produces, or a missing file.
 * Returns [{ slug, reason }]. `--plan` prints the slugs, one per line.
 */
export function staleClips() {
  const narration = readNarration();
  const renders = readRenders();
  const out = [];
  for (const [slug, script] of Object.entries(COURSE1_CLIP_SCRIPTS)) {
    const spoken = recordedLengths(slug, script, narration);
    if (!spoken) { out.push({ slug, reason: 'no narration recorded from the current script' }); continue; }
    if (renders.clips?.[slug] !== pictureHash(script)) { out.push({ slug, reason: 'the pictures changed since the last render' }); continue; }
    const dir = outputDir(script);
    const name = clipFile(slug);
    const files = ['mp4', 'vtt', ...(script.kind === 'foundation' ? [] : ['webp'])].map((ext) => join(dir, `${name}.${ext}`));
    const missing = files.find((file) => !existsSync(file));
    if (missing) { out.push({ slug, reason: `missing ${missing}` }); continue; }
    const timeline = buildClipTimeline(script, spoken);
    if (readFileSync(join(dir, `${name}.vtt`), 'utf8') !== clipVtt(timeline)) { out.push({ slug, reason: 'captions differ from the recorded script' }); continue; }
    if (script.spanish) {
      const es = join(dir, `${name}.es.vtt`);
      if (!existsSync(es)) { out.push({ slug, reason: `missing ${es}` }); continue; }
      if (readFileSync(es, 'utf8') !== retimeVtt(readFileSync(es, 'utf8'), timeline)) { out.push({ slug, reason: 'the Spanish track is not timed to the recording' }); continue; }
    }
    if (statedSeconds(mp4Duration(readFileSync(join(dir, `${name}.mp4`)))) !== timeline.seconds) { out.push({ slug, reason: 'MP4 length differs from the recorded script' }); continue; }
    if (script.kind !== 'foundation') {
      const list = JSON.parse(readFileSync(LISTS[script.kind], 'utf8'));
      const entry = list.find((clip) => clip.slug === name);
      const same = entry && entry.title === script.title && entry.seconds === timeline.seconds
        && JSON.stringify(entry.transcript) === JSON.stringify(clipCues(script));
      if (!same) out.push({ slug, reason: 'clip list entry differs from the render' });
    }
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  if (flag('--plan')) {
    for (const { slug, reason } of staleClips()) {
      console.error(`${slug}: ${reason}`);
      console.log(slug);
    }
    process.exit(0);
  }
  if (flag('--verify')) {
    // Every clip must be current and decode cleanly with its narration.
    const stale = staleClips();
    for (const { slug, reason } of stale) console.error(`${slug}: ${reason}`);
    for (const slug of Object.keys(COURSE1_CLIP_SCRIPTS)) verifyClip(slug, { seconds: buildClipTimeline(COURSE1_CLIP_SCRIPTS[slug], recordedLengths(slug, COURSE1_CLIP_SCRIPTS[slug])).seconds });
    if (stale.length) process.exit(1);
    console.log(`verified ${Object.keys(COURSE1_CLIP_SCRIPTS).length} clips`);
    process.exit(0);
  }
  const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const silent = flag('--silent');
  const out = value('--out') || (silent ? join(ROOT, '.cache', 'course1-silent') : null);
  const stills = value('--stills');
  const skip = new Set([value('--out'), value('--stills')].filter(Boolean));
  const only = args.filter((a) => !a.startsWith('--') && !skip.has(a));
  const slugs = only.length ? only : Object.keys(COURSE1_CLIP_SCRIPTS);
  for (const slug of slugs) {
    const result = renderClip(slug, { silent, out, stills });
    if (!silent && !value('--out')) { syncClipMetadata(slug); recordRender(slug); }
    console.log(`rendered ${slug} ${result.seconds}s${silent ? ' (silent)' : ''}`);
  }
}
