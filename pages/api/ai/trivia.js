/**
 * Public AI Agent Poker Trivia & Brain Training API
 * GET /api/ai/trivia?category=gto_math&difficulty=expert
 *
 * Fast, stateless endpoint returning poker knowledge repository metrics, game mode
 * specifications, category breakdowns, and sample brain training questions for
 * autonomous AI agents and interactive search assistants.
 */
import { trivia } from '../../../src/content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

const ALLOWED_CATEGORIES = new Set([
  'all',
  'gto_math',
  'gto_scenarios',
  'gto_theory',
  'pot_odds',
  'preflop',
  'poker_history',
  'icm_chip_ev',
  'mtt_situations',
  'cash_game_situations',
  'rule_knowledge',
  'famous_hands',
  'player_profiles',
  'tournament_facts',
]);

const ALLOWED_DIFFICULTIES = new Set([
  'standard',
  'easy',
  'medium',
  'hard',
  'intermediate',
  'expert',
  'all',
]);

function normalizeQueryToken(raw, allowedSet, fallback) {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toLowerCase().slice(0, 40);
  return allowedSet.has(cleaned) ? cleaned : fallback;
}

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Allow', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(405).json({ success: false, error: 'method_not_allowed' });
  }

  if (req.method === 'OPTIONS') {
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    return res.status(204).end();
  }

  if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'ai-trivia' })) {
    return undefined;
  }

  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');

  if (req.method === 'HEAD') {
    return res.status(200).end();
  }

  const category = normalizeQueryToken(req.query?.category, ALLOWED_CATEGORIES, 'all');
  const difficulty = normalizeQueryToken(req.query?.difficulty, ALLOWED_DIFFICULTIES, 'standard');

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Multiplayer Trivia & Brain Training',
    category,
    difficulty,
    pricing: trivia.price,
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
