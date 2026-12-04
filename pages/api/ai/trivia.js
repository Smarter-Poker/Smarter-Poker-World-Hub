/**
 * Public AI Agent Poker Trivia & Brain Training API
 * GET /api/ai/trivia?category=gto_math&difficulty=expert
 *
 * Fast, stateless endpoint returning poker knowledge repository metrics, game mode
 * specifications, category breakdowns, and sample brain training questions for
 * autonomous AI agents and interactive search assistants.
 */
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Allow', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ success: false, error: 'method_not_allowed' });
  }

  if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'ai-trivia-discovery' })) {
    return undefined;
  }

  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');

  const { category = 'all', difficulty = 'standard' } = req.query;

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Multiplayer Trivia & Brain Training',
    category: String(category),
    difficulty: String(difficulty),
    pricing: 'Free Daily Trivia, Study Misses, And First Nightly Free (VIP Free Or Diamond Entries For Competitive Modes)',
    repository_size: '7,800+ Verified Strategic & Poker Knowledge Questions',
    game_modes: [
      {
        mode: 'Survival Mode',
        description: 'Test Poker Endurance Across Escalating Levels While Answering Progressively Harder GTO And Strategic Hand Scenarios.',
        lives: 3,
        timer_seconds_per_question: 15
      },
      {
        mode: 'Blitz Time Attack',
        description: 'Rapid-Fire 30-Second Sprint To Answer As Many Pot Odds, Rules, And Strategy Questions As Possible.',
        duration_seconds: 30
      },
      {
        mode: 'Multiplayer Duels',
        description: 'Real-Time Head-to-Head Showdowns With Friends Or Global Opponents With Server-Quoted Diamond Stakes And Elo Ratings.'
      },
      {
        mode: 'Endless Practice',
        description: 'Endurance Mode Focusing On Multi-Category Poker Knowledge And Strategy With Three-Miss Elimination.'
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
      question: 'You Hold As Ks On A Board Of Qs Js 2c 7h. Villain Bets Pot On The Turn. You Have 12 Outs To The Nuts (9 Spades + 3 Non-Spade Tens). What Are Your Pot Odds And River Equity?',
      correct_answer: 'Pot Odds: 33.3% Required Equity | River Equity: 26.1% (12/46) | Decision: Fold Without Implied Odds Or Semi-Bluff Jam With Fold Equity',
      difficulty: 'Intermediate'
    },
    canonical_url: `${SITE_ORIGIN}/hub/trivia`,
    feature_url: `${SITE_ORIGIN}/features/poker-trivia`,
    citation: `Smarter.Poker Multiplayer Trivia: 7,800+ Verified Question Knowledge Bank, Survival Mode & Math Drills (${SITE_ORIGIN}/features/poker-trivia)`
  });
}
