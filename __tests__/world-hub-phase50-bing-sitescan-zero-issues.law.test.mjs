import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 50 Bing Site Scan Law 1 (SEO013): Global header, footer, SEO masthead, Academy header, and PNM venue cards provide non-empty descriptive alt attributes', () => {
  const masthead = read('src/components/seo/SmarterSeoMasthead.jsx');
  assert.doesNotMatch(masthead, /\balt=""/);
  assert.match(masthead, /alt=\{title \? `\$\{title\} - Smarter\.Poker` : art\.alt\}/);

  const header = read('src/components/ui/ApprovedHeaderSurface.jsx');
  assert.doesNotMatch(header, /\balt=""/);
  assert.match(header, /alt="Smarter\.Poker Member Avatar"/);

  const bottomNav = read('src/components/ui/BottomNavBar.jsx');
  assert.match(bottomNav, /alt="Smarter\.Poker Bottom Navigation Bar"/);

  const bankrollHeader = read('src/components/bankroll/BankrollImageHeader.jsx');
  assert.doesNotMatch(bankrollHeader, /\balt=""/);

  const bankrollHelp = read('src/components/bankroll/BankrollHelp.jsx');
  assert.doesNotMatch(bankrollHelp, /\balt=""/);

  const academyHeader = read('src/components/training/academy/AcademyShellHeader.jsx');
  assert.doesNotMatch(academyHeader, /\balt=""/);

  const pnmLocation = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.doesNotMatch(pnmLocation, /\balt=""/);
});

test('Phase 50 Bing Site Scan Law 2 (SEO050): State rooms, city guides, state daily tournaments, and famous hands keep <SEOHead title> <= 54 chars (<= 70 chars total with suffix)', () => {
  const stateRooms = read('pages/poker-rooms/states/[state].js');
  assert.match(stateRooms, /title=\{`\$\{stateGuide\.name\} Poker Rooms & Laws \(\$\{stateGuide\.code\}\)`\}/);

  const cityGuides = read('pages/poker-rooms/guides/[city].js');
  assert.match(cityGuides, /Poker Rooms & Casino Guide`\.length <= 52/);

  const stateTournaments = read('pages/daily-tournaments/[state].js');
  assert.match(stateTournaments, /if \(full\.length <= 54\) return full;/);

  const famousHands = read('pages/learn/famous-hands/[slug].js');
  assert.match(famousHands, /String\(hand\.title \|\| ''\)\.length <= 52/);
});
