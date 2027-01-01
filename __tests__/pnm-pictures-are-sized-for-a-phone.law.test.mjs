/**
 * One Poker Near Me map page downloaded about 6 MB of small pictures on a phone: a
 * 2.9 MB room logo shown at 44 pixels, and painted icons of 170 KB each (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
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
  const used = new Set([...styles.matchAll(/smarterdesign\/icons-v2\/([a-z-]+)\.webp/g)].map((match) => match[1]));
  assert.ok(used.size >= 20);
  for (const icon of used) {
    assert.match(studio, new RegExp(`'${icon}': `), `${icon} is made by scripts/art/render-smarterdesign-icons.py`);
    const size = fs.statSync(new URL(`public/images/smarterdesign/icons-v2/${icon}.webp`, root)).size;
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
    assert.match(read(file), /smarterdesign\/icons-v2\//, file);
  }
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'), /nav\.pnm-sub-tabs\.pnm-sub-tabs \{\s*display: flex !important;\s*width: 100%;\s*flex-wrap: nowrap !important;/);
});

test('changed icon art gets a new address, because browsers keep a picture for 30 days', () => {
  // The 3D icons first shipped under the flat ones' names, and every device that had
  // seen the flat ones kept showing them.
  const folder = new URL('public/images/smarterdesign/icons-v2/', root);
  const hash = createHash('sha256');
  const names = fs.readdirSync(folder).sort();
  assert.equal(names.length, 24);
  for (const name of names) hash.update(name).update(fs.readFileSync(new URL(name, folder)));
  assert.equal(hash.digest('hex'), '0d92c67fc11c642e91dc9623b4ad74db0614abded37ca9cf389213422190593b',
    'the art changed: put it in a new folder (icons-v3), point the styles there, and update this fingerprint');
});
