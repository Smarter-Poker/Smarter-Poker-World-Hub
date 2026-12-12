/**
 * GET /api/og/training-diagnostic-card
 * -----------------------------------------------------------------------------
 * Zero-dependency, XSS-escaped 1200x630 SVG share card rendering a 5-axis
 * Training Diagnostic radar polygon (Preflop, Flop, Turn, River, ICM).
 * Query params: ?bb100=&preflop=&flop=&turn=&river=&icm=&hands=
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';

function escapeXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampScore(raw, fallback = 0) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(100, Math.max(0, n)));
}

function polarPoint(cx, cy, radius, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: Math.round((cx + radius * Math.cos(rad)) * 10) / 10,
    y: Math.round((cy + radius * Math.sin(rad)) * 10) / 10,
  };
}

export default function handler(req, res) {
  withTiming(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const axes = [
    { label: 'Preflop', score: clampScore(req.query?.preflop, 0), angle: 0 },
    { label: 'Flop', score: clampScore(req.query?.flop, 0), angle: 72 },
    { label: 'Turn', score: clampScore(req.query?.turn, 0), angle: 144 },
    { label: 'River', score: clampScore(req.query?.river, 0), angle: 216 },
    { label: 'ICM', score: clampScore(req.query?.icm, 0), angle: 288 },
  ];

  const rawBb100 = req.query?.bb100;
  const bb100Num = rawBb100 !== undefined && rawBb100 !== null && String(rawBb100).trim() !== ''
    ? Number(rawBb100)
    : null;
  let bb100Label = 'Calibrating';
  if (bb100Num !== null && Number.isFinite(bb100Num)) {
    const clampedBb100 = Math.max(-200, Math.min(200, bb100Num));
    const normalizedBb100 = Math.abs(clampedBb100) < 0.05 ? 0 : clampedBb100;
    bb100Label = `${normalizedBb100 >= 0 ? '+' : ''}${normalizedBb100.toFixed(1)} BB/100`;
  }

  const rawHands = Number.parseInt(String(req.query?.hands ?? '0'), 10);
  const handsCount = Number.isFinite(rawHands) ? Math.min(1000000, Math.max(0, rawHands)) : 0;
  const avgScore = Math.round(axes.reduce((sum, a) => sum + a.score, 0) / axes.length);
  const accentColor = avgScore >= 80 ? '#22C55E' : (avgScore >= 65 ? '#00D4FF' : '#EF4444');

  const cx = 310;
  const cy = 342;
  const maxR = 178;

  const gridRings = [0.25, 0.5, 0.75, 1].map((fraction) => {
    const pts = axes.map((a) => {
      const pt = polarPoint(cx, cy, maxR * fraction, a.angle);
      return `${pt.x},${pt.y}`;
    }).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="#1E293B" stroke-width="1.5" />`;
  }).join('\n    ');

  const spokes = axes.map((a) => {
    const outer = polarPoint(cx, cy, maxR, a.angle);
    return `<line x1="${cx}" y1="${cy}" x2="${outer.x}" y2="${outer.y}" stroke="#1E293B" stroke-width="1.5" />`;
  }).join('\n    ');

  const dataPoints = axes.map((a) => polarPoint(cx, cy, (maxR * a.score) / 100, a.angle));
  const polygonPoints = dataPoints.map((pt) => `${pt.x},${pt.y}`).join(' ');

  const vertexDots = dataPoints.map((pt) => (
    `<circle cx="${pt.x}" cy="${pt.y}" r="6" fill="${accentColor}" stroke="#0A0E17" stroke-width="2" />`
  )).join('\n    ');

  const axisLabels = axes.map((a) => {
    const labelPt = polarPoint(cx, cy, maxR + 34, a.angle);
    return `<text x="${labelPt.x}" y="${labelPt.y + 6}" text-anchor="middle" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="700">${escapeXml(a.label)} ${a.score}%</text>`;
  }).join('\n    ');

  const metricRows = axes.map((a, idx) => {
    const y = 336 + idx * 36;
    const barW = Math.round((a.score / 100) * 260);
    return `
    <text x="640" y="${y}" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600">${escapeXml(a.label)}</text>
    <rect x="750" y="${y - 14}" width="260" height="14" rx="4" fill="#1E293B" />
    <rect x="750" y="${y - 14}" width="${barW}" height="14" rx="4" fill="#38BDF8" />
    <text x="1096" y="${y}" text-anchor="end" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="700">${a.score}%</text>`;
  }).join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker GTO Diagnostic Radar Card">
  <defs>
    <linearGradient id="bgDiag" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0A0E17" />
      <stop offset="55%" stop-color="#0F172A" />
      <stop offset="100%" stop-color="#0B192C" />
    </linearGradient>
    <linearGradient id="topAccent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#00D4FF" />
      <stop offset="100%" stop-color="#22C55E" />
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgDiag)" />
  <rect x="32" y="32" width="1136" height="566" rx="8" fill="#111827" fill-opacity="0.78" stroke="#1E293B" stroke-width="2" />
  <rect x="32" y="32" width="1136" height="6" fill="url(#topAccent)" />

  <text x="72" y="92" fill="#00D4FF" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700" letter-spacing="2.2">SMARTER.POKER GTO DIAGNOSTIC RADAR</text>
  <text x="1128" y="92" text-anchor="end" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="600">Composite Score: ${avgScore}%</text>

  <g>
    ${gridRings}
    ${spokes}
    <polygon points="${polygonPoints}" fill="${accentColor}" fill-opacity="0.26" stroke="${accentColor}" stroke-width="3" />
    ${vertexDots}
    ${axisLabels}
  </g>

  <rect x="616" y="136" width="512" height="142" rx="8" fill="#0A0E17" stroke="#1E293B" stroke-width="2" />
  <text x="644" y="174" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="16" font-weight="600" letter-spacing="1.4">SOLVER EV EFFICIENCY</text>
  <text x="644" y="222" fill="${accentColor}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="38" font-weight="800">${escapeXml(bb100Label)}</text>
  <text x="644" y="258" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="600">Hands Graded: ${escapeXml(handsCount.toLocaleString('en-US'))}</text>

  <rect x="616" y="296" width="512" height="214" rx="8" fill="#0A0E17" stroke="#1E293B" stroke-width="2" />
  ${metricRows}

  <line x1="72" y1="536" x2="1128" y2="536" stroke="#1E293B" stroke-width="2" />
  <text x="72" y="572" fill="#38BDF8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700">smarter.poker/hub/training/diagnostic</text>
  <text x="1128" y="572" text-anchor="end" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600">5-Axis Street And ICM Skill Profile</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).end(svg);
}
