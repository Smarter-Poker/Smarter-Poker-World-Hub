/**
 * LAW: Forward-facing pages, signup forms, Terms of Service, invite previews,
 * trivia cards, SEO summaries, and social media specs NEVER disclose or mention
 * Horses, AI Opponents, "Run By Smarter.Poker", or "(+0 Configured)"
 * (Owner ruling 2026-12-23, superseding 2026-10-25).
 *
 * AI opponents are only referenced inside Academy practice training drills
 * (e.g. Felt Lab).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRIVIA_MODES } from '../src/config/triviaModeRegistry.mjs';
import { HUB_PAGE_SUMMARIES } from '../src/lib/seo/hubPageSummariesData.js';
import { inviteDescription, inviteFigureLines } from '../src/lib/clubInvite.js';
import { resolveClubInvitePromo } from '../src/lib/clubInvitePromo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('src/config/aiOpponentsDisclosure.mjs is removed from existence', () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src/config/aiOpponentsDisclosure.mjs')),
    false,
    'src/config/aiOpponentsDisclosure.mjs must not exist',
  );
});

test('the sign-up checkbox says ONLY "I Am 18 Or Older And Agree To The Terms Of Service." and nothing else', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(
    signup,
    /<label htmlFor=\{fid\('terms'\)\}>I Am 18 Or Older And Agree To The <a className="bridge-link" href="\/terms" target="_blank" rel="noopener noreferrer">Terms Of Service<\/a>\.<\/label>/,
  );
  assert.doesNotMatch(signup, /AI Opponents|Run By Smarter\.Poker|Includes Horses|aiOpponentsDisclosure/i);
});

test('the Terms of Service page contains no AI Opponents or Horses section', () => {
  const terms = read('pages/terms.js');
  assert.doesNotMatch(terms, /AI Opponents|Run By Smarter\.Poker|Includes Horses|aiOpponentsDisclosure/i);
});

test('Trivia mode descriptions, tournament rules, SEO summaries, and FAQ schema never mention AI Opponents or Horses', () => {
  for (const mode of TRIVIA_MODES) {
    assert.doesNotMatch(mode.description, /AI Opponent|\bHorses?\b|Run By Smarter\.Poker/i);
  }
  assert.doesNotMatch(
    read('src/components/trivia/tournaments/TournamentSections.jsx'),
    /AI Opponent|\bHorses?\b|Run By Smarter\.Poker/i,
  );
  for (const key of ['trivia-pvp', 'trivia-tournaments', 'club-arena']) {
    if (HUB_PAGE_SUMMARIES[key]) {
      assert.doesNotMatch(HUB_PAGE_SUMMARIES[key].lead, /AI Opponent|\bHorses?\b|Run By Smarter\.Poker/i);
    }
  }
  assert.doesNotMatch(
    read('src/components/seo/HubPageSummary.js'),
    /AI Opponent Run By Smarter\.Poker|AI Opponents May Participate|Includes Horses/i,
  );
  assert.doesNotMatch(
    read('src/lib/seo/summarySchema.js'),
    /AI opponents?|Run By Smarter\.Poker|Includes Horses/i,
  );
});

test('inviteFigureLines and resolveClubInvitePromo strip Includes Horses, (+0 Configured), and technical Display Total jargon', () => {
  const rawClub = {
    members_line: '1,880 KINGS CLUB Member Display Total (+1,500 Configured)',
    club_active_display_line: '173 KINGS CLUB Active Display Total (+0 Configured)',
    activity_line: '173 Players Across Midway Union Now · Includes Horses',
  };
  const simplified = inviteFigureLines(rawClub);
  assert.deepEqual(simplified, [
    '1,880 Members In KINGS CLUB',
    '173 Players Across Midway Union Now',
  ]);
  const desc = inviteDescription(simplified, 25450);
  assert.doesNotMatch(desc, /Includes Horses|Configured|Display Total/i);

  const promo = resolveClubInvitePromo({
    kind: 'club',
    clubNumber: '25450',
    clubName: 'KINGS CLUB',
    playerNumber: '1',
    alias: 'KingFish',
    figureLines: [
      '1,880 KINGS CLUB Member Display Total (+1,500 Configured)',
      '173 KINGS CLUB Active Display Total (+0 Configured)',
      '173 Players Across Midway Union Now · Includes Horses',
    ],
  });
  assert.deepEqual(promo.figureLines, [
    '1,880 Members In KINGS CLUB',
    '173 Players Across Midway Union Now',
  ]);
});
