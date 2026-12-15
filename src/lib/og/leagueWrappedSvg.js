/**
 * Pure 1200x630 #SMARTERDESIGN SVG End-Of-Season "League Wrapped" Card Generator
 * for Club Commander Poker Leagues (`/api/og/league-wrapped/[id]`).
 *
 * Palette (#SMARTERDESIGN metallic navy - zero yellow/gold/amber/purple/pink):
 *   - Ground: #0A1628, #0D192E, #060E1A
 *   - Cobalt & Steel: #1054AE, #1981EC, #07377E, #445E77
 *   - Ice & White Inks: #F2F7FF, #BDD0E2, #86DAFF, #22D3EE
 *   - Accent Green: #4DC660
 *
 * Privacy contract: ZERO dollar earnings, currency values, emails, or member IDs.
 */
import { formatOrdinal, safeText } from '../commanderLeagueDisplay.js';
import { escapeSvgXml, wrapSvgTitleLines } from './leagueOgSvg.js';

function clampText(raw, maxLen) {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 3)).trim()}...`;
}

function safeNonNegativeInt(value) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function safePoints(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 10) / 10;
}

export function renderLeagueWrappedSvg({
  leagueName = 'Club Commander Poker League',
  season = '',
  venueName = '',
  playerName = 'League Player',
  rank = 0,
  totalPlayers = 0,
  points = 0,
  eventsPlayed = 0,
  bestFinish = 0,
  wins = 0,
  knockouts = 0,
  streak = 0,
  badges = [],
  qualified = false,
  champion = false,
} = {}) {
  const safeLeague = clampText(safeText(leagueName, 'Club Commander Poker League'), 48) || 'Club Commander Poker League';
  const safeSeason = clampText(safeText(season, ''), 24) || 'Official Season';
  const safeVenue = clampText(safeText(venueName, ''), 42);
  const safePlayer = clampText(safeText(playerName, 'League Player'), 28) || 'League Player';
  const playerLines = wrapSvgTitleLines(safePlayer, 20, 2);

  const rankNum = safeNonNegativeInt(rank);
  const totalNum = safeNonNegativeInt(totalPlayers);
  const pointsNum = safePoints(points);
  const eventsNum = safeNonNegativeInt(eventsPlayed);
  const bestFinishNum = safeNonNegativeInt(bestFinish);
  const winsNum = safeNonNegativeInt(wins);
  const koNum = safeNonNegativeInt(knockouts);
  const streakNum = safeNonNegativeInt(streak);

  const rankLabel = rankNum > 0 ? `#${rankNum}` : '--';
  const rankSub = rankNum > 0 && totalNum > 0
    ? `Of ${totalNum.toLocaleString('en-US')} Players`
    : 'Official Standings';

  const statusPill = champion
    ? { label: 'Season Champion', fill: '#4DC660', text: '#060E1A', stroke: '#86DAFF' }
    : qualified
      ? { label: 'Qualified Finalist', fill: '#22D3EE', text: '#060E1A', stroke: '#86DAFF' }
      : { label: 'Season Contender', fill: '#1054AE', text: '#F2F7FF', stroke: '#86DAFF' };

  const cleanBadges = (Array.isArray(badges) ? badges : [])
    .map((b) => (typeof b === 'string' ? b : b?.label))
    .map((label) => clampText(label, 22))
    .filter(Boolean)
    .slice(0, 4);

  const statTiles = [
    { label: 'Season Points', value: `${pointsNum.toLocaleString('en-US')} Pts`, accent: '#22D3EE' },
    { label: 'Events Played', value: eventsNum.toLocaleString('en-US'), accent: '#F2F7FF' },
    { label: 'Best Finish', value: bestFinishNum > 0 ? formatOrdinal(bestFinishNum) : '--', accent: '#86DAFF' },
    { label: 'Event Wins', value: winsNum.toLocaleString('en-US'), accent: '#4DC660' },
    { label: 'Knockouts', value: koNum.toLocaleString('en-US'), accent: '#86DAFF' },
    { label: 'Best Streak', value: streakNum > 0 ? `${streakNum} Wks` : '--', accent: '#F2F7FF' },
  ];

  const playerFontSize = playerLines.length > 1 ? 44 : 52;
  const playerSvgNodes = playerLines
    .map(
      (line, idx) =>
        `<text x="56" y="${208 + idx * 54}" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="${playerFontSize}" font-weight="800" letter-spacing="-0.6">${escapeSvgXml(line)}</text>`
    )
    .join('\n    ');

  const metaTopY = playerLines.length > 1 ? 298 : 254;

  const statTilesSvg = statTiles
    .map((tile, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 668 + col * 244;
      const y = 132 + row * 124;
      return `
      <g>
        <rect x="${x}" y="${y}" width="224" height="106" rx="14" fill="#0D192E" stroke="#1054AE" stroke-width="1.8" />
        <text x="${x + 22}" y="${y + 38}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">${escapeSvgXml(tile.label)}</text>
        <text x="${x + 22}" y="${y + 80}" fill="${tile.accent}" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="30" font-weight="800">${escapeSvgXml(tile.value)}</text>
      </g>`;
    })
    .join('');

  const badgesSvg = cleanBadges.length > 0
    ? cleanBadges
        .map((label, idx) => {
          const x = 56 + idx * 144;
          return `
        <g>
          <rect x="${x}" y="492" width="134" height="40" rx="10" fill="#0D192E" stroke="#22D3EE" stroke-opacity="0.65" stroke-width="1.4" />
          <text x="${x + 67}" y="517" text-anchor="middle" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="13" font-weight="700">${escapeSvgXml(clampText(label, 16))}</text>
        </g>`;
        })
        .join('')
    : `
        <g>
          <rect x="56" y="492" width="568" height="44" rx="10" fill="#0D192E" stroke="#445E77" stroke-width="1.5" />
          <text x="80" y="520" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">Official Season Summary Powered By Club Commander</text>
        </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeSvgXml(safePlayer)} - ${escapeSvgXml(safeLeague)} Season Wrapped">
  <defs>
    <linearGradient id="wrappedBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0A1628" />
      <stop offset="52%" stop-color="#0D192E" />
      <stop offset="100%" stop-color="#060E1A" />
    </linearGradient>
    <linearGradient id="wrappedCobalt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1981EC" />
      <stop offset="55%" stop-color="#1054AE" />
      <stop offset="100%" stop-color="#07377E" />
    </linearGradient>
    <radialGradient id="wrappedGlow" cx="0.2" cy="0.2" r="0.55">
      <stop offset="0%" stop-color="#1981EC" stop-opacity="0.32" />
      <stop offset="100%" stop-color="#0A1628" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#wrappedBg)" />
  <rect width="1200" height="630" fill="url(#wrappedGlow)" />
  <rect x="20" y="20" width="1160" height="590" rx="22" fill="none" stroke="#445E77" stroke-width="2" />
  <rect x="24" y="24" width="1152" height="582" rx="19" fill="none" stroke="#1054AE" stroke-opacity="0.55" stroke-width="1" />

  <!-- Top Branding & Season Badge -->
  <g>
    <rect x="56" y="54" width="356" height="44" rx="10" fill="url(#wrappedCobalt)" stroke="#86DAFF" stroke-opacity="0.6" stroke-width="1.5" />
    <text x="76" y="82" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" letter-spacing="0.5">Smarter.Poker | Season Wrapped</text>

    <rect x="428" y="54" width="196" height="44" rx="10" fill="#0D192E" stroke="#86DAFF" stroke-opacity="0.45" stroke-width="1.5" />
    <text x="526" y="82" text-anchor="middle" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">${escapeSvgXml(safeSeason)}</text>
  </g>

  <!-- Player Name -->
  <g>
    ${playerSvgNodes}
    <text x="56" y="${metaTopY}" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">${escapeSvgXml(safeLeague)}</text>
    ${safeVenue ? `<text x="56" y="${metaTopY + 30}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="16" font-weight="600">${escapeSvgXml(safeVenue)}</text>` : ''}
  </g>

  <!-- Final Rank Hero Card -->
  <g>
    <rect x="56" y="346" width="568" height="122" rx="16" fill="#0D192E" stroke="#22D3EE" stroke-width="2" />
    <text x="84" y="384" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">Final Standing</text>
    <text x="84" y="440" fill="#22D3EE" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="52" font-weight="800">${escapeSvgXml(rankLabel)}</text>
    <text x="236" y="422" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="20" font-weight="700">${escapeSvgXml(rankSub)}</text>
    <rect x="236" y="432" width="196" height="28" rx="8" fill="${statusPill.fill}" stroke="${statusPill.stroke}" stroke-width="1" />
    <text x="334" y="451" text-anchor="middle" fill="${statusPill.text}" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="14" font-weight="800">${escapeSvgXml(statusPill.label)}</text>
  </g>

  <!-- Milestone Badges Row -->
  ${badgesSvg}

  <!-- Right Column: 2x3 Stat Grid -->
  <g>
    <text x="668" y="106" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="800">Season Highlights</text>
    ${statTilesSvg}
  </g>

  <!-- Footer -->
  <text x="56" y="576" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="600">Smarter.Poker | Club Commander Poker Leagues</text>
</svg>`;
}
