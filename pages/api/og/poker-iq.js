/**
 * GET /api/og/poker-iq
 * Dynamic, zero-PII, edge-cached 1200x630 OpenGraph SVG score card for
 * Championship Spot Quiz, Poker IQ Diagnostic (0-200), Poker Academy, and Felt Lab shares.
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

function clampScore(raw, maxScore) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return maxScore === 200 ? 150 : 92;
  return Math.max(0, Math.min(maxScore, Math.round(n)));
}

export default function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const rawTier = String(req.query?.tier || '').trim().slice(0, 48);
  const rawScoreNum = Number(req.query?.score);
  const is200Scale =
    String(req.query?.scale || '') === '200' ||
    Boolean(rawTier) ||
    (Number.isFinite(rawScoreNum) && rawScoreNum > 100);
  const maxScore = is200Scale ? 200 : 100;

  const score = clampScore(req.query?.score, maxScore);
  const verdict = String(
    req.query?.verdict || (rawTier ? `${rawTier} Tier` : 'Solver Approved (+2.4 BB EV)')
  )
    .trim()
    .slice(0, 48);
  const spot = String(
    req.query?.spot ||
      (rawTier ? 'Smarter.Poker 10-Domain Poker IQ Test' : '18 BB Final-Table Bracelet Spot')
  )
    .trim()
    .slice(0, 64);
  const spotFontSize = spot.length > 44 ? 32 : spot.length > 32 ? 40 : 48;
  const scoreLabel = `${score}/${maxScore}`;
  const scoreFontSize = scoreLabel.length >= 7 ? 56 : 68;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker Poker IQ Result">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050b16"/>
      <stop offset="100%" stop-color="#0c1c36"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="44" y="44" width="1112" height="542" fill="#091426" stroke="#38bdf8" stroke-width="2"/>
  <rect x="44" y="44" width="1112" height="6" fill="#00d4ff"/>
  <text x="90" y="122" fill="#38bdf8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="24" font-weight="800" letter-spacing="4">SMARTER.POKER  |  POKER IQ RESULT</text>
  <text x="90" y="210" fill="#f8fafc" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${spotFontSize}" font-weight="900">${escXml(spot)}</text>
  <text x="90" y="274" fill="#34d399" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="34" font-weight="800">${escXml(verdict)}</text>
  <rect x="90" y="328" width="350" height="156" fill="#06101f" stroke="#1e3a5f" stroke-width="2"/>
  <text x="120" y="378" fill="#94a3b8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="20" font-weight="700" letter-spacing="2">POKER IQ SCORE</text>
  <text x="120" y="454" fill="#00d4ff" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${scoreFontSize}" font-weight="900">${scoreLabel}</text>
  <rect x="472" y="328" width="638" height="156" fill="#06101f" stroke="#1e3a5f" stroke-width="2"/>
  <text x="504" y="384" fill="#f8fafc" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="28" font-weight="800">Can You Beat This GTO Line?</text>
  <text x="504" y="428" fill="#cbd5e1" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="22">100 Free Interactive Poker Academy Lessons + 6-Max Felt Lab</text>
  <text x="504" y="464" fill="#38bdf8" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="22" font-weight="700">smarter.poker/hub/poker-academy</text>
  <text x="90" y="548" fill="#64748b" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="20">Always Free  |  Zero Paywalls  |  Live Daily Tournament Schedules &amp; Solvers</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(svg);
}
