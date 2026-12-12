/**
 * Public AI Agent Poker Trivia & Brain Training API
 * GET /api/ai/trivia?category=gto_math&difficulty=expert
 *
 * Fast, stateless endpoint returning poker knowledge repository metrics, game mode
 * specifications, category breakdowns, and sample brain training questions for
 * autonomous AI agents and interactive search assistants.
 */
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { category = 'all', difficulty = 'standard' } = req.query;

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Multiplayer Trivia & Brain Training',
    category: String(category),
    difficulty: String(difficulty),
    pricing: 'Free Daily & Knowledge Modes; Optional VIP Or Diamond Entry For Competitive Modes',
    repository_size: '10,000+ Verified Strategic Questions',
    game_modes: [
      {
        mode: 'Survival Mode',
        description: 'Climb 10 Accuracy-Gated Levels Answering Progressively Harder GTO, ICM, And Strategic Hand Scenarios.',
        levels: 10,
        timer_seconds_per_question: 15
      },
      {
        mode: 'Time Attack',
        description: 'Rapid-Fire 30-Second Shot-Clock Sprint To Answer As Many Poker Math And Strategy Questions As Possible.',
        duration_seconds: 30
      },
      {
        mode: 'Multiplayer Duels',
        description: 'Real-Time Head-to-Head Showdowns With Friends Or Global Opponents In Private Or Public Match Rooms.'
      },
      {
        mode: 'Endless Mode',
        description: '3-Miss Survival Marathon Across Pot Odds, Combinatorics, GTO Strategy, Rules, And Poker History.',
        max_misses: 3
      }
    ],
    categories: [
      'Game Theory Optimal (GTO) Mathematics',
      'Pot Odds, Outs & Combinatorics',
      'Preflop Range Construction & Defense',
      'World Series of Poker (WSOP) Lore & Champions',
      'Tournament ICM & Bubble Play',
      'High Stakes Poker & Iconic Televised Hands'
    ],
    sample_drill: {
      question: 'Hero Holds A♠ K♠ On A Board Of Q♠ J♠ 2♣ 7♦. Villain Bets Pot On The Turn. Hero Has 12 Outs To The Nuts (9 Remaining Spades + 3 Non-Spade Tens). What Are Hero\'s Pot Odds And River Equity?',
      correct_answer: 'Pot Odds: 33.3% Required Equity | River Equity: 26.1% (12/46) | Decision: Fold Without Implied Odds Or Semi-Bluff Jam With Fold Equity',
      difficulty: 'Intermediate'
    },
    canonical_url: `${SITE_ORIGIN}/hub/trivia`,
    feature_url: `${SITE_ORIGIN}/features/poker-trivia`,
    citation: `Smarter.Poker Multiplayer Trivia: 10,000+ Question Knowledge Bank, Survival Mode & Math Drills (${SITE_ORIGIN}/features/poker-trivia)`
  });
}
