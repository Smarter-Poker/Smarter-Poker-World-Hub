/**
 * One Poker Near Me map page downloaded about 6 MB of small pictures on a phone: a
 * 2.9 MB room logo shown at 44 pixels, and painted icons of 170 KB each (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

test('every painted icon the pages load is small', () => {
  const styles = fs.readdirSync(new URL('src/styles/worlds/', root)).filter((name) => name.endsWith('.css'))
    .map((name) => read(`src/styles/worlds/${name}`)).join('\n');
  const icons = new Set([...styles.matchAll(/painted-controls-v1\/(icon-[a-z-]+\.[a-z]+)/g)].map((match) => match[1]));
  assert.ok(icons.size >= 20);
  for (const icon of icons) {
    assert.ok(icon.endsWith('.webp'), `${icon}: use the small copy`);
    const size = fs.statSync(new URL(`public/images/pnm-console/painted-controls-v1/${icon}`, root)).size;
    assert.ok(size < 40_000, `${icon} is ${size} bytes`);
    const master = new URL(`docs/art/pnm-painted-icons/${icon.replace('.webp', '.png')}`, root);
    assert.ok(fs.existsSync(master), `${icon} has its full-size original`);
  }
});

test('map pins and cards use the sized logo', () => {
  for (const file of ['mapPresentation.js', 'PokerIdentityMark.jsx', 'VenueCard.js', 'LiveGamesFeed.jsx',
    'TourCard.js', 'RichTourCard.jsx', 'DailyTournamentsPanel.jsx', 'GlobalSearchOverlay.jsx']) {
    assert.match(read(`src/components/poker-near-me/${file}`), /roomLogo\(/, file);
  }
});
