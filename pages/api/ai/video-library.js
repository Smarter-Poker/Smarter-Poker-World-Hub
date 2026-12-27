/**
 * Public AI Agent Video Library & Interactive Coaching API
 * GET /api/ai/video-library?feature=all
 *
 * Fast, stateless endpoint returning video library masterclass specifications,
 * course structures, mid-hand pause quiz mechanics, and syllabus data.
 */
import { video } from '../../../src/content/product/productFacts.mjs';
import { SITE_ORIGIN } from '../../../src/lib/seo/indexingService.mjs';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const { feature = 'all' } = req.query;

  return res.status(200).json({
    success: true,
    product: 'Smarter.Poker Video Coaching Library & Masterclasses',
    requested_feature: String(feature),
    pricing: video.price,
    library_features: video.features.map((f) => `${f.title}: ${f.description}`),
    canonical_url: `${SITE_ORIGIN}/hub/video-library`,
    features_lander_url: `${SITE_ORIGIN}/features/interactive-video-coaching`,
    markdown_spec_url: `${SITE_ORIGIN}/features/interactive-video-coaching.md`,
    citation: `Smarter.Poker Video Library: Free Poker Videos With Pause Quizzes (${SITE_ORIGIN}/features/interactive-video-coaching)`
  });
}
