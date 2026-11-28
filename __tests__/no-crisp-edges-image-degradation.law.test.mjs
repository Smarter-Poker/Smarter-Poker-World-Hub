/**
 * LAW TEST: Playing cards and global images must never be degraded by
 * `image-rendering: crisp-edges`, `pixelated`, or `-webkit-optimize-contrast`.
 *
 * Root cause (2026-11-28): `src/styles/premium.css` previously applied
 * `image-rendering: -webkit-optimize-contrast; image-rendering: crisp-edges;`
 * globally to every `img`, `svg`, and `.icon`. When browsers downscale
 * high-resolution 360x504 playing card assets (or 150x210 PNG cards) to
 * 36-56px display widths under `crisp-edges`, nearest-neighbor resampling
 * drops pixels and shreds ranks, suit pips, and court faces across the site.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

test('global stylesheets never apply crisp-edges, pixelated, or -webkit-optimize-contrast to img or svg', () => {
  const globalSheets = [
    'src/styles/premium.css',
    'src/styles/worlds/PersonalAssistantReview.module.css',
    'src/styles/worlds/PersonalAssistantHub.module.css',
  ];

  for (const rel of globalSheets) {
    const raw = stripCssComments(read(rel));
    assert.doesNotMatch(
      raw,
      /image-rendering\s*:\s*(?:crisp-edges|pixelated|-webkit-optimize-contrast)/i,
      `${rel} must never set crisp-edges, pixelated, or -webkit-optimize-contrast (degrades downscaled playing cards and UI art)`
    );
  }

  const premium = stripCssComments(read('src/styles/premium.css'));
  assert.match(
    premium,
    /img,\s*svg,\s*\.icon\s*\{[^}]*image-rendering\s*:\s*auto\s*;/i,
    'src/styles/premium.css must keep global img/svg rendering set to smooth auto'
  );
});

test('playing card renderers enforce smooth anti-aliased image-rendering: auto', () => {
  const cardComponents = [
    'src/components/poker/PlayingCard.jsx',
    'src/components/sandbox/SandboxPokerTable.jsx',
    'src/styles/worlds/PersonalAssistantReview.module.css',
  ];

  for (const rel of cardComponents) {
    const src = read(rel);
    assert.match(
      src,
      /image-?rendering\s*:\s*['"]?auto['"]?/i,
      `${rel} must explicitly enforce smooth image-rendering: auto for playing cards`
    );
    assert.doesNotMatch(
      stripCssComments(src),
      /image-?rendering\s*:\s*['"]?(?:crisp-edges|pixelated|-webkit-optimize-contrast)['"]?/i,
      `${rel} must never apply nearest-neighbor image-rendering to playing cards`
    );
  }
});
