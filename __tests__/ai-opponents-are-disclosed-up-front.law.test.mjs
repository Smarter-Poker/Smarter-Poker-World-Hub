// PLAYERS ARE TOLD UP FRONT THAT AI OPPONENTS MAY PLAY (owner ruling 2026-10-25).
//
// Poker Arena said so at sign-up and in its terms. Smarter.Poker's own sign-up
// form and terms said nothing until 2026-12-18, while Trivia put the same
// opponents in events and 1v1 matches entered with Diamonds. Told once, up
// front; never which accounts they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_OPPONENTS_DISCLOSURE, AI_OPPONENTS_SHORT } from '../src/config/aiOpponentsDisclosure.mjs';
import { TRIVIA_MODES } from '../src/config/triviaModeRegistry.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the terms carry the disclosure in their own numbered section', () => {
  const terms = read('pages/terms.js');
  assert.match(terms, /6\. AI Opponents<\/h2>\s*<p style=\{styles\.paragraph\}>\{AI_OPPONENTS_DISCLOSURE\}<\/p>/);
  for (const part of [/Trivia Events/, /1v1 Matches/, /Entered With Diamonds/, /AI Opponents Run By Smarter\.Poker/, /Can Win/]) {
    assert.match(AI_OPPONENTS_DISCLOSURE, part);
  }
});

test('the sign-up form says it where the player agrees to the terms', () => {
  assert.match(read('pages/auth/signup.js'), /Terms Of Service<\/a>\. \{AI_OPPONENTS_SHORT\}<\/label>/);
  assert.match(AI_OPPONENTS_SHORT, /AI Opponents Run By Smarter\.Poker/);
});

test('the 1v1 card and the event rules say it before a player enters', () => {
  assert.match(TRIVIA_MODES.find((mode) => mode.id === 'pvp').description, /AI Opponents/);
  assert.match(read('src/components/trivia/tournaments/TournamentSections.jsx'), /AI Opponents May Participate\./);
});
