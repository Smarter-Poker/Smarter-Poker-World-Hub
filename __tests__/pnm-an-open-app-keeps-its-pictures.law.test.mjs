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

const root = fileURLToPath(new URL('../', import.meta.url));
const at = (...parts) => path.join(root, 'public/images', ...parts);
const same = (one, two) => fs.readFileSync(one).equals(fs.readFileSync(two));

// The one before the current one is kept, holding the current picture. Older ones may go.
test('the last version of the navigation sheet and of each icon still answers', () => {
  const folder = path.join(root, 'src/styles/worlds');
  const css = fs.readdirSync(folder).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(folder, f), 'utf8')).join('\n');
  const sheet = Number(css.match(/pnm-redesign\/controls-v(\d+)\.webp/)[1]);
  assert.ok(same(at('pnm-redesign', `controls-v${sheet - 1}.webp`), at('pnm-redesign', `controls-v${sheet}.webp`)));
  const icons = Number(css.match(/smarterdesign\/icons-v(\d+)\//)[1]);
  const files = fs.readdirSync(at('smarterdesign', `icons-v${icons}`));
  assert.ok(files.length >= 20);
  for (const file of files) assert.ok(same(at('smarterdesign', `icons-v${icons - 1}`, file), at('smarterdesign', `icons-v${icons}`, file)), file);
});

test('a button is as round as the link beside it', () => {
  // An old rule squared every button and not one link, so a row mixed both.
  const old = fs.readFileSync(path.join(root, 'src/styles/worlds/poker-near-me-machined.css'), 'utf8');
  const rule = /:is\(button, input, select, textarea, \[role='button'\]\)[^{]*\{([^}]*)\}/.exec(old)[1];
  assert.match(rule, /border-radius: 12px !important/);
});
