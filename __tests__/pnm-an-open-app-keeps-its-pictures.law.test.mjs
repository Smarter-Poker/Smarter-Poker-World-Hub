/**
 * A phone app left open over a release keeps running the old stylesheet, which asks for
 * the old picture. Each time the icons were redrawn the file was renamed and the old one
 * deleted, so every open phone lost its icons: seen on a real iPhone on 2027-01-01.
 * An earlier name of a picture still in use must go on answering with the current one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { pathToRegexp, compile } = require('next/dist/compiled/path-to-regexp');
const root = fileURLToPath(new URL('../', import.meta.url));
const config = fs.readFileSync(path.join(root, 'next.config.js'), 'utf8');
const rules = [...config.matchAll(/\{ source: '(\/images\/[^']+)', destination: '(\/images\/[^']+)', permanent: (true|false) \}/g)];

function answer(url) {
  for (const [, source, destination, permanent] of rules) {
    const keys = [];
    const match = pathToRegexp(source, keys).exec(url);
    if (!match) continue;
    assert.equal(permanent, 'false', 'the next redraw must be able to move it again');
    return compile(destination)(Object.fromEntries(keys.map((key, i) => [key.name, match[i + 1]])));
  }
  return fs.existsSync(path.join(root, 'public', url)) ? url : null;
}

test('every earlier version of the navigation sheet and of each icon still answers', () => {
  const css = fs.readdirSync(path.join(root, 'src/styles/worlds')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(root, 'src/styles/worlds', f), 'utf8')).join('\n');
  const sheet = Number(css.match(/pnm-redesign\/controls-v(\d+)\.webp/)[1]);
  const earlier = (base, n) => [base, ...Array.from({ length: n - 2 }, (_, i) => `${base}-v${i + 2}`)];
  for (const name of earlier('controls', sheet)) assert.equal(answer(`/images/pnm-redesign/${name}.webp`), `/images/pnm-redesign/controls-v${sheet}.webp`, name);
  const folders = fs.readdirSync(path.join(root, 'public/images/smarterdesign')).map((d) => /^icons-v(\d+)$/.exec(d)).filter(Boolean).map((m) => Number(m[1]));
  const icons = Math.max(...folders);
  const files = fs.readdirSync(path.join(root, `public/images/smarterdesign/icons-v${icons}`));
  assert.ok(files.length >= 20);
  for (const folder of earlier('icons', icons)) for (const file of files) {
    assert.equal(answer(`/images/smarterdesign/${folder}/${file}`), `/images/smarterdesign/icons-v${icons}/${file}`, `${folder}/${file}`);
  }
});

test('the current pictures are served as themselves', () => {
  for (const [, , destination] of rules) if (!destination.includes(':')) assert.equal(answer(destination), destination);
});

test('a button is as round as the link beside it', () => {
  // An old rule squared every button and not one link, so a row mixed both.
  const old = fs.readFileSync(path.join(root, 'src/styles/worlds/poker-near-me-machined.css'), 'utf8');
  const rule = /:is\(button, input, select, textarea, \[role='button'\]\)[^{]*\{([^}]*)\}/.exec(old)[1];
  assert.match(rule, /border-radius: 12px !important/);
});
