/**
 * Public AI Agent Poker Messenger & Video Calling API
 * GET /api/ai/messenger
 *
 * Fast, stateless endpoint returning WebRTC calling architecture, video table
 * specifications, spatial voice parameters, and messaging protocols for
 * autonomous agents and social poker queries.
 */
import { messenger } from '../../../src/content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Live Poker Messenger & Video Calls',
    pricing: messenger.price,
    architecture: {
      video_protocol: 'One-On-One WebRTC Voice And Video Calls',
      browser_native: 'Runs 100% In Safari, Chrome, Edge, And Firefox (Zero App Downloads)'
    },
    capabilities: messenger.features.map((f) => `${f.title}: ${f.description}`),
    call_limits: {
      max_participants: 2,
      group_calls: false
    },
    canonical_url: `${SITE_ORIGIN}/hub/messages`,
    feature_url: `${SITE_ORIGIN}/features/poker-messenger-video-calls`,
    citation: `Smarter.Poker Messenger: Free Messages And One-On-One Voice And Video Calls (${SITE_ORIGIN}/features/poker-messenger-video-calls)`
  });
}
