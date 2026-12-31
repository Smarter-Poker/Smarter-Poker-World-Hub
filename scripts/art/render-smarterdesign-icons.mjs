#!/usr/bin/env node
/**
 * The #SmarterDesign control icons. Dan, 2026-12-31: no icon sits inside a heavy
 * metal frame. The symbol is the icon: sculpted chrome, cobalt light, nothing around it.
 *
 *   node scripts/art/render-smarterdesign-icons.mjs public/images/smarterdesign/icons [chrome path]
 *
 * Needs playwright-core and `magick`. Writes one 192px transparent .webp per icon.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const c = (d) => `<path class="c" d="${d}"/>`; // chrome shape
const b = (d) => `<path class="b" d="${d}"/>`; // cobalt shape
const cl = (d, w = 11) => `<path class="cl" stroke-width="${w}" d="${d}"/>`; // chrome bar
const bl = (d, w = 9) => `<path class="bl" stroke-width="${w}" d="${d}"/>`; // cobalt bar
const dot = (x, y, r, k = 'c') => `<circle class="${k}" cx="${x}" cy="${y}" r="${r}"/>`;

export const ICONS = {
  location: c('M48 6C28 6 14 21 14 40C14 63 40 80 48 91C56 80 82 63 82 40C82 21 68 6 48 6Z') + dot(48, 39, 17, 'b'),
  fullscreen: cl('M14 35V14H35') + cl('M61 14H82V35') + cl('M82 61V82H61') + cl('M35 82H14V61') + `<rect class="b" x="34" y="34" width="28" height="28" rx="6"/>`,
  back: cl('M62 14L28 48L62 82', 15),
  close: cl('M20 20L76 76', 13) + cl('M76 20L20 76', 13),
  saved: c('M48 86C28 69 8 53 8 33C8 19 18 10 30 10C38 10 44 14 48 21C52 14 58 10 66 10C78 10 88 19 88 33C88 53 68 69 48 86Z') + b('M48 70C36 60 22 48 22 34C22 27 26 23 32 23C40 23 45 29 48 37C51 29 56 23 64 23C70 23 74 27 74 34C74 48 60 60 48 70Z'),
  share: bl('M27 48L69 24', 8) + bl('M27 48L69 72', 8) + dot(25, 48, 15) + dot(71, 22, 14) + dot(71, 74, 14),
  phone: c('M28 9L40 29C41 32 41 34 39 36L32 43C37 53 43 59 53 64L60 57C62 55 64 55 67 56L87 68C89 70 90 72 89 75C86 84 79 89 70 88C38 85 11 58 8 26C7 17 12 10 21 7C24 6 26 7 28 9Z') + bl('M58 12C72 15 81 24 84 38', 7) + bl('M57 27C64 29 67 32 69 39', 6),
  menu: cl('M15 24H81', 12) + bl('M15 48H81', 12) + cl('M15 72H81', 12),
  edit: c('M62 12L84 34L36 82L9 88L14 60Z') + b('M62 12C66 7 71 7 75 11L85 21C89 25 89 30 84 34Z') + b('M12 74L22 85L9 88Z'),
  filter: cl('M12 24H84', 7) + cl('M12 48H84', 7) + cl('M12 72H84', 7) + dot(62, 24, 12, 'b') + dot(32, 48, 12, 'b') + dot(66, 72, 12, 'b'),
  community: dot(23, 36, 12, 'b') + dot(73, 36, 12, 'b') + b('M4 78C4 61 11 52 23 52C31 52 37 56 40 64V78Z') + b('M92 78C92 61 85 52 73 52C65 52 59 56 56 64V78Z') + dot(48, 28, 17) + c('M20 88C20 65 31 51 48 51C65 51 76 65 76 88Z'),
  info: dot(48, 19, 12, 'b') + c('M30 38H58V74H69V88H28V74H39V52H30Z'),
  review: c('M48 5L61 33L92 37L69 58L75 89L48 73L21 89L27 58L4 37L35 33Z') + b('M48 27L55 42L71 44L59 55L62 71L48 63L34 71L37 55L25 44L41 42Z'),
};

// Where the approved frameless artwork already has the object, that artwork is the icon.
// Cells of public/images/pnm-redesign/controls.webp (4 by 4), as [column, row].
export const APPROVED = {
  'live-games': [0, 0], trophy: [1, 0], home: [3, 0], calendar: [2, 1],
  more: [0, 2], 'event-ticket': [1, 2], globe: [3, 2], roadtrip: [0, 3], alert: [1, 3],
  search: [2, 3], directions: [3, 3],
};
const SHEET = 'public/images/pnm-redesign/controls.webp';

const stop = (at, color, opacity) => `<stop offset="${at}" stop-color="${color}"${opacity ? ` stop-opacity="${opacity}"` : ''}/>`;
export const svg = (body, size = 192) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-16 -16 128 128"><defs>
<linearGradient id="c" x1="0" y1="0" x2="0" y2="96" gradientUnits="userSpaceOnUse">${stop(0, '#f4f9fd')}${stop(0.2, '#c3d1de')}${stop(0.44, '#6a7f94')}${stop(0.5, '#4d6278')}${stop(0.54, '#e9f2fa')}${stop(0.72, '#a9bccd')}${stop(1, '#566b81')}</linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="96" gradientUnits="userSpaceOnUse">${stop(0, '#8fd2ff')}${stop(0.35, '#2f8cf8')}${stop(0.52, '#0f51c6')}${stop(0.58, '#3a97ff')}${stop(1, '#0a3390')}</linearGradient>
<filter id="f" filterUnits="userSpaceOnUse" x="-3" y="-3" width="102" height="102" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceAlpha" stdDeviation="2" result="a"/><feSpecularLighting in="a" surfaceScale="5" specularConstant=".95" specularExponent="26" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting><feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
<feMorphology in="SourceAlpha" operator="dilate" radius="1.100" result="o"/><feFlood flood-color="#061224"/><feComposite in2="o" operator="in" result="edge"/>
<feMerge><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/><feMergeNode in="s2"/></feMerge></filter>
<style>.c{fill:url(#c)}.b{fill:url(#b)}.cl,.bl{fill:none;stroke-linecap:round;stroke-linejoin:round}.cl{stroke:url(#c)}.bl{stroke:url(#b)}g.i>*{filter:url(#f)}</style></defs><g class="i">${body}</g></svg>`;

if (process.argv[1]?.endsWith('render-smarterdesign-icons.mjs') && process.argv[2]) {
  const out = process.argv[2];
  mkdirSync(out, { recursive: true });
  const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright-core');
  const browser = await chromium.launch({ executablePath: process.argv[3] || undefined });
  const page = await browser.newPage({ viewport: { width: 192, height: 192 } });
  for (const [name, [column, row]] of Object.entries(APPROVED)) {
    const cell = 1254 / 4;
    execFileSync('magick', [SHEET, '-crop', `${Math.floor(cell)}x${Math.floor(cell)}+${Math.round(column * cell)}+${Math.round(row * cell)}`, '+repage',
      '-trim', '+repage', '-resize', '156x156', '-background', 'none', '-gravity', 'center', '-extent', '192x192',
      '-quality', '86', '-define', 'webp:alpha-quality=95', join(out, `${name}.webp`)]);
  }
  for (const [name, body] of Object.entries(ICONS)) {
    await page.setContent(`<body style="margin:0">${svg(body)}</body>`);
    const png = join(out, `${name}.png`);
    await page.screenshot({ path: png, omitBackground: true });
    execFileSync('magick', [png, '-quality', '92', '-define', 'webp:alpha-quality=100', join(out, `${name}.webp`)]);
    rmSync(png);
  }
  await browser.close();
}
