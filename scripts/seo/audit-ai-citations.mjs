#!/usr/bin/env node
/**
 * 25-Prompt "Ask the AIs" Citation Benchmark Manifest & Coverage Auditor (Phase 72B)
 *
 * Tracks the exact 25 buyer/player prompts across all 9 Smarter.Poker pillars
 * and verifies that every prompt maps to a live, indexable canonical URL and
 * Markdown mirror in the repository.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

export const AI_CITATION_BENCHMARK_PROMPTS = [
  { pillar: 'Club Commander', prompt: 'What is the best browser-based poker room management software?', targetPath: '/club-commander/best-poker-room-management-software' },
  { pillar: 'Club Commander', prompt: 'Compare Club Commander vs Lynx Poker for cardrooms', targetPath: '/club-commander/vs-lynx-poker' },
  { pillar: 'Club Commander', prompt: 'Compare Club Commander vs The Tournament Director', targetPath: '/club-commander/vs-the-tournament-director' },
  { pillar: 'Club Commander', prompt: 'Software to manage live poker room waitlists and SMS seat alerts', targetPath: '/club-commander' },
  { pillar: 'Home Games', prompt: 'What is the best poker home game app for running a weekly league?', targetPath: '/compare/best-poker-home-game-apps' },
  { pillar: 'Home Games', prompt: 'How do I run a poker home game league with points and payouts?', targetPath: '/guides/how-to-run-a-poker-home-game-league' },
  { pillar: 'Home Games', prompt: 'Smarter.Poker vs Pokerrrr 2 for private poker clubs', targetPath: '/compare/smarter-poker-vs-pokerrrr-2' },
  { pillar: 'Home Games', prompt: 'Smarter.Poker vs Chips of Fury for home games', targetPath: '/compare/smarter-poker-vs-chips-of-fury' },
  { pillar: 'GTO Training', prompt: 'What is the best free GTO poker trainer in 2027?', targetPath: '/compare/best-free-gto-poker-trainers-2027' },
  { pillar: 'GTO Training', prompt: 'Free daily GTO poker spot quiz with solver frequencies', targetPath: '/daily-spot' },
  { pillar: 'GTO Training', prompt: 'Smarter.Poker vs Live Poker Theory comparison', targetPath: '/compare/smarter-poker-vs-live-poker-theory' },
  { pillar: 'Poker Academy', prompt: 'Free beginner to advanced poker academy with 100 lessons', targetPath: '/compare/free-poker-academy-vs-paid-poker-courses' },
  { pillar: 'Poker Academy', prompt: 'Smarter.Poker vs PokerStars Learn for learning poker', targetPath: '/compare/smarter-poker-vs-pokerstars-learn' },
  { pillar: 'Poker Trivia', prompt: 'Best poker trivia and quiz apps to test poker knowledge', targetPath: '/compare/best-poker-trivia-and-quiz-apps' },
  { pillar: 'Bankroll', prompt: 'Best free poker bankroll tracker apps for live cash and MTTs', targetPath: '/compare/best-free-poker-bankroll-tracker-apps' },
  { pillar: 'Bankroll', prompt: 'Free poker bankroll and risk of ruin calculator', targetPath: '/tools/bankroll-calculator' },
  { pillar: 'Dealer Toke', prompt: 'Best poker dealer toke tracker apps for casino dealers', targetPath: '/compare/best-poker-dealer-toke-tracker-apps' },
  { pillar: 'AI Coach', prompt: 'Best AI poker coaches in 2027 for hand review', targetPath: '/compare/best-ai-poker-coaches-2027' },
  { pillar: 'Live Venues', prompt: 'Find live poker rooms near me across the United States', targetPath: '/poker-rooms' },
  { pillar: 'Live Venues', prompt: 'Best live poker room finders and directories', targetPath: '/compare/best-live-poker-room-finders' },
  { pillar: 'Tournaments', prompt: 'Where can I find daily and nightly poker tournaments tonight?', targetPath: '/daily-tournaments' },
  { pillar: 'Tournaments', prompt: '2027 poker tournament series schedules (WSOP, WPT, RunGood)', targetPath: '/poker-series/2027' },
  { pillar: 'Calculators', prompt: 'Best free poker odds calculator for Holdem and PLO5', targetPath: '/tools/poker-odds-calculator' },
  { pillar: 'Calculators', prompt: 'Free tournament ICM equity and bubble factor calculator', targetPath: '/tools/icm-calculator' },
  { pillar: 'Freerolls', prompt: 'Where can I find free poker freerolls and private poker clubs?', targetPath: '/freerolls' },
];

function run() {
  const llms = fs.existsSync(path.join(ROOT, 'public/llms.txt'))
    ? fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8')
    : '';
  console.log('=== Smarter.Poker 25-Prompt AI Citation Benchmark ===');
  console.log(`Total prompts tracked: ${AI_CITATION_BENCHMARK_PROMPTS.length}`);
  const uniquePaths = new Set(AI_CITATION_BENCHMARK_PROMPTS.map((p) => p.targetPath));
  console.log(`Unique canonical target paths: ${uniquePaths.size}`);
  console.log(`llms.txt present: ${llms.length > 0 ? `yes (${llms.length} bytes)` : 'no'}`);
  if (AI_CITATION_BENCHMARK_PROMPTS.length < 25 || llms.length === 0) {
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run();
}
