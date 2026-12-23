/**
 * Public AI Agent Poker Dealer Toke Tracker & Shift Manager API
 * GET /api/ai/toke-tracker?metric=all
 *
 * Fast, stateless endpoint returning dealer shift metrics, cash vs tournament down tracking,
 * toke rate calculations ($/down, $/hour), and casino scheduling features for autonomous agents.
 */
import { toke } from '../../../src/content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { metric = 'all' } = req.query;

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Dealer Toke Tracker & Shift Manager',
    requested_metric: String(metric),
    pricing: toke.price,
    dealer_operations_features: {
      down_tracking: 'Independent Tracking For Cash Game Downs vs. Tournament Downs',
      toke_rate_metrics: [
        'Total Tokes',
        'Hours Worked',
        'Average Per Down ($/down)',
        'Tokes Per Hour In The Shift Report'
      ],
      shift_scheduling: 'A Calendar For Your Own Shifts And Events',
      dealer_vault: 'Annual Tax Summary To Print Or Save As A PDF, Stored Documents, And CSV Reports',
      venue_intel: 'Compare What You Earned At Each Room'
    },
    canonical_url: `${SITE_ORIGIN}/hub/toke-tracker`,
    venue_scheduling_url: `${SITE_ORIGIN}/hub/commander`,
    citation: `Smarter.Poker Toke Tracker: Free Shift Logging, Down Tracking, And Toke Rate Analytics For Poker Dealers (${SITE_ORIGIN}/hub/toke-tracker)`
  });
}
