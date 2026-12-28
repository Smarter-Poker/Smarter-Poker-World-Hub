import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { zipPoint } from '../../../src/lib/poker-near-me/manualOrigin.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  const { zip } = req.query;
  if (typeof zip !== 'string' || !/^\d{5}$/.test(zip)) return res.status(400).end();
  try {
    const response = await fetch('https://api.zippopotam.us/us/' + zip, {
      signal: AbortSignal.timeout(6000), redirect: 'error',
    });
    if (response.status === 404) return res.status(404).end();
    const point = response.ok && zipPoint(zip, await response.json());
    if (!point) return res.status(502).end();
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json(point);
  } catch {
    return res.status(503).end();
  }
}
