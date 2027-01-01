/**
 * One Poker Near Me map page downloaded about 6 MB of small pictures on a phone: a
 * 2.9 MB room logo shown at 44 pixels, and painted icons of 170 KB each (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { roomLogo } from '../src/lib/poker-near-me/roomLogo.mjs';

const root = new URL('../', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8');
const stored = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/1842.png';

test('an uploaded logo is asked for at the size it is shown', () => {
  assert.equal(roomLogo(stored), `/_next/image?url=${encodeURIComponent(stored)}&w=128&q=75`);
  assert.equal(roomLogo(roomLogo(stored)), roomLogo(stored), 'never wrapped twice');
  assert.equal(roomLogo(stored.replace('.png', '.svg')), stored.replace('.png', '.svg'));
  assert.equal(roomLogo('/images/tour.webp'), '/images/tour.webp');
  assert.equal(roomLogo(null), '');
  assert.equal(roomLogo('javascript:alert(1)'), '');
  const sizes = read('next.config.js').match(/imageSizes: \[([^\]]+)\]/)[1].split(',').map(Number);
  for (const width of [64, 128, 256]) assert.ok(sizes.includes(width), `${width}`);
});

test('no icon sits in a heavy metal frame or is a flat drawing, and every icon is small', () => {
  // Dan, 2026-12-31: "every single bulky icon needs to be fully replaced".
  const styles = fs.readdirSync(new URL('src/styles/worlds/', root)).filter((name) => name.endsWith('.css'))
    .map((name) => read(`src/styles/worlds/${name}`)).join('\n');
  assert.doesNotMatch(styles, /painted-controls-v1\/icon-/);
  const retired = fs.readdirSync(new URL('public/images/pnm-console/painted-controls-v1/', root)).filter((name) => /^icon-/.test(name));
  assert.deepEqual(retired, []);
  // The first replacements were vector drawings. Dan: "generic and not dynamic premium icons".
  assert.equal(fs.existsSync(new URL('scripts/art/render-smarterdesign-icons.mjs', root)), false);
  const studio = read('scripts/art/render-smarterdesign-icons.py');
  assert.match(studio, /bpy\.ops\.render\.render/);
  const used = new Set([...styles.matchAll(/smarterdesign\/icons-v3\/([a-z-]+)\.webp/g)].map((match) => match[1]));
  assert.ok(used.size >= 20);
  for (const icon of used) {
    assert.match(studio, new RegExp(`'${icon}'`), `${icon} is made by scripts/art/render-smarterdesign-icons.py`);
    const size = fs.statSync(new URL(`public/images/smarterdesign/icons-v3/${icon}.webp`, root)).size;
    assert.ok(size < 20_000, `${icon} is ${size} bytes`);
  }
});

test('map pins and cards use the sized logo', () => {
  for (const file of ['mapPresentation.js', 'PokerIdentityMark.jsx', 'VenueCard.js', 'LiveGamesFeed.jsx',
    'TourCard.js', 'RichTourCard.jsx', 'DailyTournamentsPanel.jsx', 'GlobalSearchOverlay.jsx']) {
    assert.match(read(`src/components/poker-near-me/${file}`), /roomLogo\(/, file);
  }
});

test('the square framed tiles are gone and section choices are one row', () => {
  assert.equal(fs.existsSync(new URL('public/images/smarterdesign/pnm', root)), false);
  for (const file of ['pages/hub/home-games.js', 'pages/hub/commander/home-games/[id].js',
    'src/components/home-games/manage/EventsTab.jsx', 'src/components/home-games/manage/SettingsOverview.jsx']) {
    assert.doesNotMatch(read(file), /pnm\/tile-/, file);
    assert.match(read(file), /smarterdesign\/icons-v3\//, file);
  }
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'), /nav\.pnm-sub-tabs\.pnm-sub-tabs \{\s*display: flex !important;\s*width: 100%;\s*flex-wrap: nowrap !important;/);
});

test('changed icon art gets a new address, because browsers keep a picture for 30 days', () => {
  // The 3D icons first shipped under the flat ones' names, and every device that had
  // seen the flat ones kept showing them.
  const folder = new URL('public/images/smarterdesign/icons-v3/', root);
  const hash = createHash('sha256');
  const names = fs.readdirSync(folder).sort();
  assert.equal(names.length, 24);
  for (const name of names) hash.update(name).update(fs.readFileSync(new URL(name, folder)));
  assert.equal(hash.digest('hex'), 'a007f475f9f07dd3fcd4995f8d1c0ddb0345f331bdcbb037cec78215c604ba18',
    'the art changed: put it in a new folder (icons-v4), point the styles there, and update this fingerprint');
});

test('every icon faces straight forward', async () => {
  // Dan: "they all need to be forward facing, not weirdly on an angle". An object seen
  // square on is the same left and right, so a turn or a tilt shows up as a lopsided outline.
  const { default: sharp } = await import('sharp');
  const lopsided = async (image, flip) => {
    const { data, info } = await sharp(image).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info;
    const on = (x, y) => data[y * w + x] > 127;
    let solid = 0, differs = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const other = flip === 'x' ? on(w - 1 - x, y) : on(x, h - 1 - y);
      if (on(x, y)) solid += 1;
      if (on(x, y) !== other) differs += 1;
    }
    return differs / solid;
  };
  const folder = new URL('public/images/smarterdesign/icons-v3/', root);
  const upright = ['alert', 'calendar', 'close', 'community', 'directions', 'edit', 'event-ticket', 'fullscreen',
    'globe', 'info', 'live-games', 'location', 'menu', 'more', 'review', 'roadtrip', 'saved', 'search', 'trophy'];
  for (const name of upright) {
    const off = await lopsided(fileURLToPath(new URL(`${name}.webp`, folder)), 'x');
    assert.ok(off < 0.08, `${name} is turned or tilted: ${(off * 100).toFixed(1)}% of its outline does not mirror`);
  }
  for (const name of ['back', 'phone', 'share']) {
    const off = await lopsided(fileURLToPath(new URL(`${name}.webp`, folder)), 'y');
    assert.ok(off < 0.08, `${name} is turned or tilted: ${(off * 100).toFixed(1)}% of its outline does not mirror`);
  }
  // The tabs along the top read the same objects from one sheet, by position. The house
  // has one chimney and the folded map one pin, so those are left to the eye.
  const sheet = fileURLToPath(new URL('public/images/pnm-redesign/controls-v2.webp', root));
  const cell = (await sharp(sheet).metadata()).width / 4;
  for (let index = 0; index < 16; index += 1) {
    if (index === 3) continue;
    const one = await sharp(sheet).extract({ left: (index % 4) * cell, top: Math.floor(index / 4) * cell, width: cell, height: cell }).png().toBuffer();
    const off = await lopsided(one, 'x');
    assert.ok(off < 0.08, `sheet picture ${index} is turned or tilted: ${(off * 100).toFixed(1)}%`);
  }
});
