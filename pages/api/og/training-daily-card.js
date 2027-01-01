/**
 * GET /api/og/training-daily-card
 * -----------------------------------------------------------------------------
 * Zero-dependency, XSS-escaped 1200x630 spoiler-free SVG share card for
 * Smarter.Poker Daily GTO Challenge results.
 * Query params: ?date=&streak=&grade=&evLoss=
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { withTiming } from '../../../src/utils/trainingApiUtils';
import { getTodayCST } from '../../../src/lib/trivia/getTodayCST';

function escapeXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanAscii(raw, maxLen = 40) {
  return String(raw ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function resolveGradeBadge(rawGrade) {
  const norm = cleanAscii(rawGrade, 20).toUpperCase();
  if (norm === 'PERFECT' || norm === 'OPTIMAL' || norm === 'BEST') {
    return { label: 'PERFECT', color: '#F4F8FF', bg: 'rgba(244, 248, 255, 0.16)', blocks: [true, true, true] };
  }
  if (norm === 'CLOSE' || norm === 'ACCEPTABLE' || norm === 'GOOD') {
    return { label: 'CLOSE', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.16)', blocks: [true, true, false] };
  }
  if (norm === 'LEAK' || norm === 'BLUNDER' || norm === 'MISTAKE' || norm === 'MISS') {
    return { label: 'LEAK', color: '#EF4444', bg: 'rgba(239, 68, 68, 0.16)', blocks: [true, false, false] };
  }
  return { label: 'SOLVED', color: '#00D4FF', bg: 'rgba(0, 212, 255, 0.16)', blocks: [true, true, true] };
}

export default function handler(req, res) {
  withTiming(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const isSpotCardMode = String(req.query?.spoilerFree || '') === '1'
    || Boolean(cleanAscii(req.query?.spot || '', 64))
    || Boolean(cleanAscii(req.query?.gameId || '', 64));

  const rawDate = cleanAscii(req.query?.date || '', 24);
  const fallbackDate = getTodayCST();
  const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : fallbackDate;

  const streakNum = Number.parseInt(String(req.query?.streak ?? '0'), 10);
  const streak = Number.isFinite(streakNum) ? Math.min(9999, Math.max(0, streakNum)) : 0;

  const rawEv = req.query?.evLoss;
  const evParsed = rawEv !== undefined && rawEv !== null && String(rawEv).trim() !== '' ? Number(rawEv) : null;
  const evLossLabel = evParsed !== null && Number.isFinite(evParsed)
    ? `${(Math.min(100, Math.max(0, evParsed)) || 0).toFixed(2)} BB`
    : 'Unmeasured';

  const badge = resolveGradeBadge(req.query?.grade);

  const safeDate = escapeXml(dateLabel);
  const safeStreak = escapeXml(`${streak} Day${streak === 1 ? '' : 's'}`);
  const safeGrade = escapeXml(badge.label);
  const safeEvLoss = escapeXml(evLossLabel);

  const rawSpot = cleanAscii(req.query?.spot || '', 48) || 'BTN vs BB 100BB';
  const rawStreet = cleanAscii(req.query?.street || 'flop', 20);
  const formattedStreet = rawStreet ? rawStreet.charAt(0).toUpperCase() + rawStreet.slice(1).toLowerCase() : 'Flop';
  const rawGameId = cleanAscii(req.query?.gameId || 'cash-002', 32) || 'cash-002';
  const rawBoard = cleanAscii(req.query?.board || '', 28);

  const safeSpot = escapeXml(rawSpot);
  const safeStreet = escapeXml(formattedStreet);
  const safeGameId = escapeXml(rawGameId);
  const safeBoard = escapeXml(rawBoard || 'Solver Study Node');

  const blockRects = badge.blocks.map((filled, idx) => {
    const x = 86 + idx * 78;
    const fill = filled ? badge.color : '#1E293B';
    const stroke = filled ? badge.color : '#334155';
    return `<rect x="${x}" y="352" width="62" height="62" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
  }).join('\n    ');

  const svg = isSpotCardMode
    ? `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker Spoiler-Free Study Spot Card">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0A0E17" />
      <stop offset="60%" stop-color="#0F172A" />
      <stop offset="100%" stop-color="#0A192F" />
    </linearGradient>
    <linearGradient id="accentLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#00D4FF" />
      <stop offset="100%" stop-color="#38BDF8" />
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect x="36" y="36" width="1128" height="558" rx="8" fill="#111827" fill-opacity="0.72" stroke="#1E293B" stroke-width="2" />
  <rect x="36" y="36" width="1128" height="6" fill="url(#accentLine)" />

  <text x="86" y="108" fill="#00D4FF" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="700" letter-spacing="2.5">SMARTER.POKER GTO STUDY SPOT</text>
  <text x="86" y="172" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="48" font-weight="800">${safeSpot}</text>
  <text x="86" y="216" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="24" font-weight="500">Module: ${safeGameId} | Street: ${safeStreet} | Spoiler-Free Card</text>

  <rect x="86" y="256" width="490" height="106" rx="8" fill="#0A0E17" stroke="#00D4FF" stroke-width="2" />
  <text x="118" y="294" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600" letter-spacing="1.5">BOARD / TEXTURE</text>
  <text x="118" y="342" fill="#38BDF8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="36" font-weight="800">${safeBoard}</text>

  <rect x="640" y="256" width="474" height="106" rx="8" fill="#0A0E17" stroke="#1E293B" stroke-width="2" />
  <text x="672" y="294" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600" letter-spacing="1.5">DECISION STREET</text>
  <text x="672" y="342" fill="#F4F8FF" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="36" font-weight="800">${safeStreet}</text>

  <rect x="86" y="384" width="1028" height="96" rx="8" fill="rgba(14, 165, 233, 0.1)" stroke="rgba(56, 189, 248, 0.35)" stroke-width="2" />
  <text x="118" y="424" fill="#38BDF8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700">What Is Your GTO Line Here?</text>
  <text x="118" y="458" fill="#CBD5E1" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="500">Test This Spot Live In Club Arena Training - Zero Solver Answers Revealed On Card</text>

  <line x1="86" y1="520" x2="1114" y2="520" stroke="#1E293B" stroke-width="2" />
  <text x="86" y="560" fill="#38BDF8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="700">smarter.poker/hub/training/drills/${safeGameId}</text>
  <text x="1114" y="560" text-anchor="end" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="600">No Hand Spoilers Shown</text>
</svg>`
    : `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker Daily GTO Challenge Card">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0A0E17" />
      <stop offset="60%" stop-color="#0F172A" />
      <stop offset="100%" stop-color="#0A192F" />
    </linearGradient>
    <linearGradient id="accentLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#00D4FF" />
      <stop offset="100%" stop-color="#38BDF8" />
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect x="36" y="36" width="1128" height="558" rx="8" fill="#111827" fill-opacity="0.72" stroke="#1E293B" stroke-width="2" />
  <rect x="36" y="36" width="1128" height="6" fill="url(#accentLine)" />

  <text x="86" y="108" fill="#00D4FF" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="700" letter-spacing="2.5">SMARTER.POKER DAILY GTO CHALLENGE</text>
  <text x="86" y="168" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="52" font-weight="800">Spoiler-Free Solver Card</text>
  <text x="86" y="212" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="24" font-weight="500">Challenge Date: ${safeDate} | PioSOLVER Verified Spot</text>

  <rect x="86" y="256" width="248" height="64" rx="8" fill="${badge.bg}" stroke="${badge.color}" stroke-width="2" />
  <text x="210" y="298" text-anchor="middle" fill="${badge.color}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="30" font-weight="800" letter-spacing="2">${safeGrade}</text>

  ${blockRects}

  <rect x="640" y="250" width="474" height="106" rx="8" fill="#0A0E17" stroke="#1E293B" stroke-width="2" />
  <text x="672" y="288" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600" letter-spacing="1.5">ACTIVE STREAK</text>
  <text x="672" y="336" fill="#00D4FF" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="40" font-weight="800">${safeStreak}</text>

  <rect x="640" y="376" width="474" height="106" rx="8" fill="#0A0E17" stroke="#1E293B" stroke-width="2" />
  <text x="672" y="414" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600" letter-spacing="1.5">MEASURED EV LOSS</text>
  <text x="672" y="462" fill="#E4E6EB" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="40" font-weight="800">${safeEvLoss}</text>

  <line x1="86" y1="520" x2="1114" y2="520" stroke="#1E293B" stroke-width="2" />
  <text x="86" y="560" fill="#38BDF8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="22" font-weight="700">smarter.poker/hub/training/daily-challenge</text>
  <text x="1114" y="560" text-anchor="end" fill="#94A3B8" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="600">No Hand Spoilers Shown</text>
</svg>`;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).end(svg);
}
