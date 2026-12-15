/**
 * Dynamic End-Of-Season "League Wrapped" Shareable 1200x630 PNG Card
 * GET /api/og/league-wrapped/[id]?player=<name>&format=svg
 *
 * Fetches public league + public standings from Commander API, renders a
 * 1200x630 #SMARTERDESIGN card via `sharp` (`image/png`) with `?format=svg`
 * fallback and zero dollar earnings.
 */
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { formatMilestoneBadges, safeText, shortenPublicName } from '../../../../src/lib/commanderLeagueDisplay';
import { renderLeagueWrappedSvg } from '../../../../src/lib/og/leagueWrappedSvg';

export const LEAGUE_WRAPPED_CACHE_CONTROL = 'public, max-age=300, s-maxage=900';
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const COMMANDER_API = process.env.COMMANDER_API_ORIGIN || 'https://commander.smarter.poker';

function queryString(value) {
  if (Array.isArray(value)) value = value[0];
  return typeof value === 'string' ? value.trim() : null;
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function renderPngOrFallbackSvg(svg, forceSvg) {
  if (forceSvg) {
    return { contentType: 'image/svg+xml; charset=utf-8', body: svg };
  }
  try {
    const sharpMod = await import('sharp');
    const sharp = sharpMod?.default || sharpMod;
    if (typeof sharp === 'function') {
      const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
      if (Buffer.isBuffer(png) && png.length > 0) {
        return { contentType: 'image/png', body: png };
      }
    }
  } catch (_) {
    // Graceful fallback to SVG when sharp is unavailable
  }
  return { contentType: 'image/svg+xml; charset=utf-8', body: svg };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const id = queryString(req.query?.id);
  if (!id || !UUID_RE.test(id)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ success: false, error: 'Valid league id required' });
  }

  const requestedPlayer = queryString(req.query?.player) || '';
  const forceSvg = queryString(req.query?.format)?.toLowerCase() === 'svg';

  try {
    const url = `${COMMANDER_API}/api/commander/leagues/${encodeURIComponent(id)}/public-standings`;
    const standingsJson = await fetchJson(url);
    const data = standingsJson?.success !== false ? (standingsJson?.data || {}) : {};
    const league = data.league && typeof data.league === 'object' ? data.league : {};
    const standings = Array.isArray(data.standings) ? data.standings : [];
    const totalPlayers = Number(data.summary?.total_players ?? league.player_count) || standings.length || 0;

    let selectedRow = null;
    const shortenedRequested = shortenPublicName(requestedPlayer);
    if (shortenedRequested) {
      const needle = shortenedRequested.toLowerCase();
      selectedRow = standings.find(
        (r) => shortenPublicName(r?.player_name).toLowerCase() === needle
      ) || null;
    } else if (standings.length > 0) {
      selectedRow = standings[0];
    }

    const rowRank = selectedRow
      ? (Number(selectedRow.rank) > 0 ? Number(selectedRow.rank) : standings.indexOf(selectedRow) + 1)
      : 0;
    const isCompleted = String(league.status || '').toLowerCase() === 'completed';

    const svg = renderLeagueWrappedSvg({
      leagueName: safeText(league.name, 'Club Commander Poker League'),
      season: safeText(league.season ?? league.season_label, ''),
      venueName: safeText(league.venue_name, ''),
      playerName: shortenPublicName(selectedRow?.player_name || requestedPlayer) || 'League Player',
      rank: rowRank,
      totalPlayers,
      points: Number(selectedRow?.points) || 0,
      eventsPlayed: Number(selectedRow?.events_played) || 0,
      bestFinish: Number(selectedRow?.best_finish) || (Number(selectedRow?.wins) > 0 ? 1 : 0),
      wins: Number(selectedRow?.wins) || 0,
      knockouts: Number(selectedRow?.knockouts) || 0,
      streak: Number(selectedRow?.streak_weeks) || 0,
      badges: formatMilestoneBadges(selectedRow || {}, 'en'),
      qualified: Boolean(selectedRow?.qualified || selectedRow?.clinched),
      champion: Boolean(selectedRow?.champion || (isCompleted && rowRank === 1)),
    });

    const rendered = await renderPngOrFallbackSvg(svg, forceSvg);
    res.setHeader('Content-Type', rendered.contentType);
    res.setHeader('Cache-Control', LEAGUE_WRAPPED_CACHE_CONTROL);
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(rendered.body);
  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) {}
    const fallbackSvg = renderLeagueWrappedSvg({
      leagueName: 'Club Commander Poker League',
      season: 'Smarter.Poker',
      playerName: shortenPublicName(requestedPlayer) || 'League Player',
    });
    const rendered = await renderPngOrFallbackSvg(fallbackSvg, forceSvg);
    res.setHeader('Content-Type', rendered.contentType);
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120');
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(rendered.body);
  }
}
