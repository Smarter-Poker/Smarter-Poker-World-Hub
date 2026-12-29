/**
 * GET /api/datasets/home-games-2027.json
 *
 * Edge-cached, rate-limited open dataset for the 2027 State Of Home Poker Games
 * Benchmark Report. Supports JSON (default) and CSV (?format=csv) downloads
 * with Schema.org Dataset metadata for Google Dataset Search, journalists, and AI engines.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  HOME_GAMES_BENCHMARK_2027_DATASET,
  formatBenchmark2027Csv,
} from '../../../src/lib/home-games/homeGameSolvers.mjs';

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).end('Method Not Allowed');
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return undefined;

  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');

  if (String(req.query?.format || '').toLowerCase() === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="smarter-poker-home-games-benchmark-2027.csv"');
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(formatBenchmark2027Csv());
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'HEAD') return res.status(200).end();
  return res.status(200).send(
    JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        ...HOME_GAMES_BENCHMARK_2027_DATASET,
      },
      null,
      2
    )
  );
}
