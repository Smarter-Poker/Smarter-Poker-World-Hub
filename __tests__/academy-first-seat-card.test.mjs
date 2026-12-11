import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildClubArenaFirstTwentyHref } from '../src/lib/academy/graduationHandoff.mjs';

const card = fs.readFileSync('src/components/training/academy/AcademyFirstSeatCard.jsx', 'utf8');
const home = fs.readFileSync('pages/hub/training/academy/index.js', 'utf8');

test('a Course 1 graduate sees Take Your First Seat at the top of the Academy home', () => {
  // Offered after Play Within Your Limits (2026-12-11): the saved limits travel with it.
  assert.match(home, /<AcademyFirstSeatCard graduated=\{Boolean\(progress\?\.enrollment\?\.graduatedAt\)\} limits=\{progress\?\.playLimits \|\| null\} goalTrack=\{goalTrackId\} certificate=\{certificate\} \/>/);
  assert.match(card, /if \(!limits\) return <AcademyPlayLimitsCard \/>;/, 'the limits page comes before the seat');
  const homeTabAt = home.indexOf("{activeTab === 'home' && (");
  const seatAt = home.indexOf('<AcademyFirstSeatCard ');
  const deskAt = home.indexOf('<AcademyCourseDesk lang=');
  assert.ok(homeTabAt > 0 && homeTabAt < seatAt && seatAt < deskAt, 'the first card on the home tab, above the course card');
  assert.match(card, /if \(!graduated\) return null;/, 'only graduates see it');
});

test('Take My Seat uses the existing Club Arena graduation handoff, never a new money path', () => {
  assert.match(card, /buildClubArenaFirstTwentyHref\(\{ goalTrack, certificateCode: certificate\?\.code \|\| '' \}\)/);
  assert.match(card, /onClick=\{takeSeat\}/);
  assert.match(card, /prepareClubArenaGraduationHandoff\(/);
  assert.doesNotMatch(card, /fetch\(|award|credit|diamond|promo/i, 'the card moves no chips and pays nothing');
  // Its only other call is the anonymous First Seat telemetry (2026-12-11),
  // through the existing Academy telemetry queue: no fetch of its own.
  assert.doesNotMatch(card, /authedFetch/);
  assert.match(card, /recordFirstSeatStep\(FIRST_SEAT_SEEN_EVENT, \{ record: recordAcademyFunnelEvent \}\)/);
  assert.match(card, /recordFirstSeatStep\(FIRST_SEAT_PRESSED_EVENT, \{ record: recordAcademyFunnelEvent \}\)/);
  const tracking = fs.readFileSync('src/lib/academy/firstSeatTracking.mjs', 'utf8');
  assert.doesNotMatch(tracking, /fetch\(/);
  const href = buildClubArenaFirstTwentyHref({ goalTrack: 'live_cash', certificateCode: 'ABC', deckStyle: '4color' });
  assert.match(href, /^\/hub\/club-arena\/clubs\/kings-club\?academy=first20&track=live_cash&cert=ABC&deck=4color$/);
});

test('the card keeps the Academy rules: no emoji, 8px corners, 12px type at least', () => {
  const css = fs.readFileSync('src/components/training/academy/AcademyFirstSeatCard.module.css', 'utf8');
  assert.doesNotMatch(card, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  for (const radius of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(radius[1]) <= 8, radius[0]);
  for (const size of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(size[1]) >= 12, size[0]);
});
