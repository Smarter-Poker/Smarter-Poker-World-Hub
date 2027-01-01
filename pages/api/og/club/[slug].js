/**
 * Dynamic OpenGraph Live Club Microsite Social Card (`GET /api/og/club/[slug]`, P4-25).
 *
 * Renders a crisp 1200x630 `image/svg+xml` OpenGraph social preview card in the
 * Royal Cobalt (`#0C55C0` / `#1054AE`) and Satin Dark (`#040D18` / `#0A1829` / `#132A42`)
 * `#SMARTERDESIGN` palette with strict XML entity escaping (`&`, `<`, `>`, `"`, `'`).
 *
 * Displays club name, city/state, active tables count, waitlist count, and live
 * tournament status indicator with short edge caching (`s-maxage=60, stale-while-revalidate=300`).
 */
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit.js';
import { createClient } from '../../../../src/lib/supabaseServerClient.js';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey.js';
import {
  parseClubSlugIdentifier,
  resolveClubVenueFromDb,
  shapePublicClubVenue,
  normalizeLiveSnapshotPayload,
} from '../../../../src/lib/commander/publicClubMicrositeHelpers.mjs';

export const CLUB_OG_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300';
const SNAPSHOT_TIMEOUT_MS = 2500;

export function sanitizeOgPlainText(value, maxLen = 72) {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 3)).trim()}...`;
}

export function escapeOgXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function humanizeSlugFallback(slugPart) {
  const clean = sanitizeOgPlainText(String(slugPart || '').replace(/-/g, ' '), 56);
  if (!clean) return 'Live Poker Club';
  return clean.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

async function fetchJsonWithTimeout(url, timeoutMs = SNAPSHOT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function renderClubOgSvg({
  clubName = 'Live Poker Club',
  locationLabel = 'United States',
  activeTablesCount = 0,
  waitlistCount = 0,
  activeTournamentCount = 0,
  featuredTournamentName = '',
  liveSync = false,
} = {}) {
  const safeName = escapeOgXml(sanitizeOgPlainText(clubName, 46) || 'Live Poker Club');
  const safeLocation = escapeOgXml(
    sanitizeOgPlainText(locationLabel, 48) || 'Verified Live Poker Room'
  );
  const tablesNum = Math.max(0, Math.trunc(Number(activeTablesCount) || 0));
  const waitingNum = Math.max(0, Math.trunc(Number(waitlistCount) || 0));
  const tournNum = Math.max(0, Math.trunc(Number(activeTournamentCount) || 0));

  const rawTournHeadline = tournNum > 0
    ? (tournNum === 1 ? '1 Active Clock' : `${tournNum} Active Clocks`)
    : 'Daily Schedule';
  const safeTournHeadline = escapeOgXml(rawTournHeadline);

  const rawTournSub = featuredTournamentName
    ? sanitizeOgPlainText(featuredTournamentName, 34)
    : (tournNum > 0 ? 'Tournament Clock Running' : 'Check Live Event Sheet');
  const safeTournSub = escapeOgXml(rawTournSub);

  const safeStatusBadge = escapeOgXml(
    liveSync ? 'Live Telemetry Synced' : 'Club Commander Directory'
  );
  const titleFontSize = safeName.length > 34 ? 42 : 50;

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Smarter.Poker Club Commander Live Room Card">',
    '  <defs>',
    '    <linearGradient id="bgSatin" x1="0" y1="0" x2="1" y2="1">',
    '      <stop offset="0%" stop-color="#040D18" />',
    '      <stop offset="55%" stop-color="#0A1829" />',
    '      <stop offset="100%" stop-color="#132A42" />',
    '    </linearGradient>',
    '    <linearGradient id="cobaltAccent" x1="0" y1="0" x2="1" y2="0">',
    '      <stop offset="0%" stop-color="#0C55C0" />',
    '      <stop offset="100%" stop-color="#1054AE" />',
    '    </linearGradient>',
    '  </defs>',
    '  <rect width="1200" height="630" fill="url(#bgSatin)" />',
    '  <rect x="0" y="0" width="1200" height="8" fill="url(#cobaltAccent)" />',
    '  <rect x="44" y="40" width="1112" height="550" rx="24" fill="#0A1829" stroke="#1E3A5F" stroke-width="2" />',
    '  <g transform="translate(84, 82)">',
    '    <rect x="0" y="0" width="246" height="38" rx="19" fill="#040D18" stroke="#0C55C0" stroke-width="1.5" />',
    '    <circle cx="20" cy="19" r="5" fill="#5B9DFF" />',
    `    <text x="34" y="24" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="14" font-weight="700">${safeStatusBadge}</text>`,
    '    <text x="1032" y="25" text-anchor="end" fill="#BDD0E2" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="18" font-weight="800" letter-spacing="1.5">SMARTER.POKER</text>',
    '  </g>',
    '  <g transform="translate(84, 178)">',
    `    <text x="0" y="0" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="800">${safeName}</text>`,
    `    <text x="0" y="42" fill="#BDD0E2" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="24" font-weight="600">${safeLocation}</text>`,
    '  </g>',
    '  <g transform="translate(84, 272)">',
    '    <rect x="0" y="0" width="324" height="176" rx="18" fill="#040D18" stroke="#1E3A5F" stroke-width="1.5" />',
    '    <text x="26" y="42" fill="#9FB3C8" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">Active Cash Tables</text>',
    `    <text x="26" y="114" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="60" font-weight="800">${tablesNum}</text>`,
    '    <text x="26" y="148" fill="#5B9DFF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="14" font-weight="700">Live Table Telemetry</text>',
    '    <rect x="354" y="0" width="324" height="176" rx="18" fill="#040D18" stroke="#1E3A5F" stroke-width="1.5" />',
    '    <text x="380" y="42" fill="#9FB3C8" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">Players On Waitlist</text>',
    `    <text x="380" y="114" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="60" font-weight="800">${waitingNum}</text>`,
    '    <text x="380" y="148" fill="#BDD0E2" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="14" font-weight="700">Calibrated P50-P80 Bands</text>',
    '    <rect x="708" y="0" width="324" height="176" rx="18" fill="#132A42" stroke="#0C55C0" stroke-width="1.5" />',
    '    <text x="734" y="42" fill="#BDD0E2" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">Tournament Status</text>',
    `    <text x="734" y="102" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="32" font-weight="800">${safeTournHeadline}</text>`,
    `    <text x="734" y="144" fill="#5B9DFF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">${safeTournSub}</text>`,
    '  </g>',
    '  <g transform="translate(84, 492)">',
    '    <rect x="0" y="0" width="1032" height="58" rx="14" fill="url(#cobaltAccent)" />',
    '    <text x="28" y="36" fill="#F2F7FF" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="19" font-weight="800">Join Live Cash Waitlists And View Real-Time Tournament Clocks On Smarter.Poker</text>',
    '  </g>',
    '</svg>',
  ].join('\n');
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const rawParam = Array.isArray(req.query?.slug) ? req.query.slug[0] : req.query?.slug;
  const rawSlug = String(rawParam || '').trim();
  if (!rawSlug) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ success: false, error: 'Club Slug Required' });
  }

  const parsed = parseClubSlugIdentifier(rawSlug);
  const commanderOrigin = String(
    process.env.COMMANDER_ORIGIN || 'https://commander.smarter.poker'
  ).replace(/\/+$/, '');

  let venue = null;
  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serverKey = serviceRoleKeyOrNull('pages/api/og/club/[slug]');

  if (parsed.valid && !parsed.isOnlineArenaSlug && supabaseUrl && serverKey) {
    try {
      const db = createClient(supabaseUrl, serverKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      venue = await resolveClubVenueFromDb(db, rawSlug);
    } catch {
      venue = null;
    }
  }

  if (!venue && parsed.valid && parsed.numericId) {
    const fallbackPayload = await fetchJsonWithTimeout(
      `${commanderOrigin}/api/venues/${encodeURIComponent(String(parsed.numericId))}`
    );
    const candidate = fallbackPayload?.data?.venue || fallbackPayload?.venue || null;
    venue = shapePublicClubVenue(candidate);
  }

  let snapshot = null;
  if (venue?.id != null) {
    const rawSnapshot = await fetchJsonWithTimeout(
      `${commanderOrigin}/api/commander/public/venue-live-snapshot?venue_id=${encodeURIComponent(String(venue.id))}`
    );
    snapshot = normalizeLiveSnapshotPayload(rawSnapshot);
  }

  const tournaments = Array.isArray(snapshot?.tournaments) ? snapshot.tournaments : [];
  const liveTournaments = tournaments.filter((t) => t.is_live);
  const featuredTournament = liveTournaments[0] || tournaments[0] || null;

  const locationLabel = venue
    ? [venue.city, venue.state].filter(Boolean).join(', ') || 'Verified Live Poker Room'
    : 'Club Commander Live Poker Room';

  const clubName = venue?.name || humanizeSlugFallback(parsed.slugPart || rawSlug);

  const svg = renderClubOgSvg({
    clubName,
    locationLabel,
    activeTablesCount: snapshot?.total_active_tables ?? 0,
    waitlistCount: snapshot?.total_waiting ?? 0,
    activeTournamentCount: liveTournaments.length > 0 ? liveTournaments.length : tournaments.length,
    featuredTournamentName: featuredTournament?.name || '',
    liveSync: Boolean(snapshot?.reachable),
  });

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', CLUB_OG_CACHE_CONTROL);
  return res.status(200).send(svg);
}
