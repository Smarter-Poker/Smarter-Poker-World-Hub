/**
 * GET /api/og/daily-spot
 * Dynamic, zero-PII, edge-cached 1200x630 OpenGraph SVG streak & result card
 * for the Smarter.Poker Daily GTO Poker Spot Challenge (/daily-spot).
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';

function escXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const day = clampInt(req.query?.day, 1, 99999, 1);
  const streak = clampInt(req.query?.streak, 0, 9999, 1);
  const solved = String(req.query?.result || 'solved').toLowerCase() !== 'missed';
  const category = String(req.query?.category || '100BB Cash & Final-Table ICM').trim().slice(0, 48);
  const verdictText = solved ? 'SOLVER APPROVED LINE' : 'EV LEAK IDENTIFIED';
  const verdictColor = solved ? '#34d399' : '#38bdf8';
  const catFontSize = category.length > 36 ? 34 : category.length > 26 ? 40 : 48;
  const streakLabel = `${streak} DAY${streak === 1 ? '' : 'S'}`;
  const streakFontSize = streakLabel.length >= 9 ? 42 : streakLabel.length >= 7 ? 52 : 66;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker Daily GTO Spot Result">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050b16"/>
      <stop offset="100%" stop-color="#0c1c36"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="44" y="44" width="1112" height="542" fill="#091426" stroke="#38bdf8" stroke-width="2"/>
  <rect x="44" y="44" width="1112" height="6" fill="#00d4ff"/>
  <text x="90" y="122" fill="#38bdf8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="24" font-weight="800" letter-spacing="4">SMARTER.POKER  |  DAILY GTO SPOT #${day}</text>
  <text x="90" y="210" fill="#f8fafc" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${catFontSize}" font-weight="900">${escXml(category)}</text>
  <text x="90" y="274" fill="${verdictColor}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="34" font-weight="800">${escXml(verdictText)}</text>
  <rect x="90" y="328" width="330" height="156" fill="#06101f" stroke="#1e3a5f" stroke-width="2"/>
  <text x="120" y="378" fill="#94a3b8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="20" font-weight="700" letter-spacing="2">ACTIVE STREAK</text>
  <text x="120" y="454" fill="#00d4ff" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${streakFontSize}" font-weight="900">${streakLabel}</text>
  <rect x="454" y="328" width="656" height="156" fill="#06101f" stroke="#1e3a5f" stroke-width="2"/>
  <text x="486" y="384" fill="#f8fafc" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="28" font-weight="800">Play Today's Free GTO Spot</text>
  <text x="486" y="428" fill="#cbd5e1" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="22">New Solver Spot Daily At 00:00 UTC + 100 Free Academy Lessons</text>
  <text x="486" y="464" fill="#38bdf8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="22" font-weight="700">smarter.poker/daily-spot</text>
  <text x="90" y="548" fill="#64748b" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="20">Always Free  |  Zero Paywalls  |  52 Calculators &amp; Live US Poker Schedules</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(svg);
}
