/**
 * Pure 1200x630 #SMARTERDESIGN SVG Social Preview Card Generator for
 * Club Commander Poker Leagues (`/api/og/league/[id]`).
 *
 * Palette (#SMARTERDESIGN metallic navy — zero yellow/gold/amber/purple/pink):
 *   - Ground: #0A1628, #0D192E, #060E1A
 *   - Cobalt & Steel: #1054AE, #1981EC, #445E77
 *   - Ice & White Inks: #F2F7FF, #BDD0E2, #86DAFF, #22D3EE
 *   - Prize Pool Green: #4DC660
 */
import {
  formatPrizePoolSummary,
  getScoringLabel,
  resolveLeagueSponsor,
  safeText,
} from '../commanderLeagueDisplay.js';

export function escapeSvgXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampText(raw, maxLen) {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 3)).trim()}...`;
}

export function wrapSvgTitleLines(rawTitle, maxCharsPerLine = 24, maxLines = 2) {
  const title = String(rawTitle ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim() || 'Club Commander Poker League';

  const words = title.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else if (!current) {
      lines.push(clampText(word, maxCharsPerLine));
    } else {
      lines.push(current);
      current = word;
    }

    if (lines.length === maxLines) {
      const hasMore = i < words.length - 1 || (current && lines[maxLines - 1] !== current);
      if (hasMore) {
        lines[maxLines - 1] = clampText(`${lines[maxLines - 1]} ${current}`, maxCharsPerLine);
      }
      current = '';
      break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(clampText(current, maxCharsPerLine));
  }

  return lines.length > 0 ? lines : ['Club Commander Poker League'];
}

export function redactPublicDisplayName(profileRow) {
  if (!profileRow || typeof profileRow !== 'object') return 'Player';
  const displayName = safeText(profileRow.display_name, '').trim();
  if (displayName) return displayName;
  const username = safeText(profileRow.username, '').trim();
  if (username) return username;
  const fullName = safeText(profileRow.full_name, '').trim();
  if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
  }
  return 'Player';
}

export function renderLeagueOgSvg({
  league = null,
  standings = [],
  sponsor = null,
  accruedPrizePool = null,
} = {}) {
  const safeLeague = league && typeof league === 'object' ? league : {};
  const leagueName = safeText(safeLeague.name, 'Club Commander Poker League').trim() || 'Club Commander Poker League';
  const titleLines = wrapSvgTitleLines(leagueName, 24, 2);
  const seasonRaw = safeText(safeLeague.season ?? safeLeague.season_label, '').trim();
  const statusRaw = String(safeLeague.status || 'active').toLowerCase().trim();
  const seasonBadge = clampText(
    seasonRaw || (statusRaw === 'completed' ? 'Completed Season' : statusRaw === 'upcoming' ? 'Upcoming Season' : 'Active Season'),
    28
  );

  const scoringLabel = clampText(getScoringLabel(safeLeague.scoring_system), 26);
  const overrideAccrued = accruedPrizePool !== null && accruedPrizePool !== undefined && Number(accruedPrizePool) > 0
    ? Number(accruedPrizePool)
    : null;
  const prizeSummary = formatPrizePoolSummary(safeLeague, overrideAccrued);
  const prizeDisplay = clampText(
    prizeSummary.primaryText || 'Points Race',
    24
  );
  const prizeSubDisplay = prizeSummary.detailText ? clampText(prizeSummary.detailText, 24) : '';

  const resolvedSponsor = sponsor || resolveLeagueSponsor(safeLeague);
  const sponsorLine = resolvedSponsor
    ? clampText(`Presented By ${resolvedSponsor.name}`, 44)
    : '';
  const sponsorTagline = resolvedSponsor?.tagline
    ? clampText(resolvedSponsor.tagline, 48)
    : '';

  const topThree = (Array.isArray(standings) ? standings : [])
    .filter((row) => row && typeof row === 'object')
    .slice(0, 3)
    .map((row, idx) => {
      const rankNum = Number(row.rank) > 0 ? Math.trunc(Number(row.rank)) : idx + 1;
      const name = clampText(safeText(row.player_name, 'Player').trim() || 'Player', 20);
      const pts = Math.max(0, Math.round((Number(row.points) || 0) * 10) / 10);
      return {
        rank: rankNum,
        name,
        pointsText: `${pts.toLocaleString('en-US')} Pts`,
      };
    });

  const titleFontSize = titleLines.length > 1 ? 42 : 48;
  const titleSvgNodes = titleLines
    .map(
      (line, idx) =>
        `<text x="56" y="${198 + idx * 52}" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="${titleFontSize}" font-weight="800" letter-spacing="-0.5">${escapeSvgXml(line)}</text>`
    )
    .join('\n    ');

  const statsTopY = titleLines.length > 1 ? 286 : 262;

  const rankBadgePalette = [
    { fill: '#22D3EE', text: '#0A1628', border: '#86DAFF' },
    { fill: '#BDD0E2', text: '#0A1628', border: '#F2F7FF' },
    { fill: '#1054AE', text: '#F2F7FF', border: '#86DAFF' },
  ];

  const leaderboardBodySvg = topThree.length > 0
    ? topThree
        .map((entry, idx) => {
          const rowY = 204 + idx * 108;
          const badge = rankBadgePalette[idx] || rankBadgePalette[2];
          return `
      <g>
        <rect x="688" y="${rowY}" width="440" height="88" rx="12" fill="#0A1628" stroke="#445E77" stroke-width="1.5" />
        <circle cx="732" cy="${rowY + 44}" r="22" fill="${badge.fill}" stroke="${badge.border}" stroke-width="1.5" />
        <text x="732" y="${rowY + 51}" text-anchor="middle" fill="${badge.text}" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="18" font-weight="800">#${entry.rank}</text>
        <text x="772" y="${rowY + 49}" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">${escapeSvgXml(entry.name)}</text>
        <text x="1104" y="${rowY + 49}" text-anchor="end" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="800">${escapeSvgXml(entry.pointsText)}</text>
      </g>`;
        })
        .join('')
    : `
      <g>
        <rect x="688" y="238" width="440" height="224" rx="14" fill="#0A1628" stroke="#1054AE" stroke-width="2" stroke-dasharray="6 4" />
        <circle cx="908" cy="312" r="28" fill="#0D192E" stroke="#86DAFF" stroke-width="2" />
        <path d="M896 312 L905 321 L922 303" fill="none" stroke="#22D3EE" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
        <text x="908" y="376" text-anchor="middle" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="800">Open Enrollment - Join This Season</text>
        <text x="908" y="410" text-anchor="middle" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="16" font-weight="600">Compete At Events To Claim The #1 Spot</text>
      </g>`;

  const sponsorSvg = sponsorLine
    ? `
    <g>
      <rect x="56" y="486" width="568" height="82" rx="12" fill="#0D192E" stroke="#1054AE" stroke-width="1.5" />
      <text x="80" y="${sponsorTagline ? 521 : 534}" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="20" font-weight="800">${escapeSvgXml(sponsorLine)}</text>
      ${sponsorTagline ? `<text x="80" y="548" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="600">${escapeSvgXml(sponsorTagline)}</text>` : ''}
    </g>`
    : `
    <g>
      <rect x="56" y="502" width="568" height="64" rx="12" fill="#0D192E" stroke="#445E77" stroke-width="1.5" />
      <text x="80" y="541" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="18" font-weight="700">Live Standings, Schedule &amp; Rules On Smarter.Poker</text>
    </g>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeSvgXml(leagueName)} - Smarter.Poker Club Commander">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0A1628" />
      <stop offset="52%" stop-color="#0D192E" />
      <stop offset="100%" stop-color="#060E1A" />
    </linearGradient>
    <linearGradient id="cobaltPill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1981EC" />
      <stop offset="55%" stop-color="#1054AE" />
      <stop offset="100%" stop-color="#07377E" />
    </linearGradient>
    <radialGradient id="iceGlow" cx="0.82" cy="0.18" r="0.48">
      <stop offset="0%" stop-color="#1054AE" stop-opacity="0.38" />
      <stop offset="100%" stop-color="#0A1628" stop-opacity="0" />
    </radialGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)" />
  <rect width="1200" height="630" fill="url(#iceGlow)" />
  <rect x="20" y="20" width="1160" height="590" rx="22" fill="none" stroke="#445E77" stroke-width="2" />
  <rect x="24" y="24" width="1152" height="582" rx="19" fill="none" stroke="#1054AE" stroke-opacity="0.55" stroke-width="1" />

  <!-- Top Branding & Season Badge -->
  <g>
    <rect x="56" y="56" width="388" height="44" rx="10" fill="url(#cobaltPill)" stroke="#86DAFF" stroke-opacity="0.6" stroke-width="1.5" />
    <text x="76" y="84" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="18" font-weight="800" letter-spacing="0.6">Smarter.Poker | Club Commander</text>

    <rect x="460" y="56" width="196" height="44" rx="10" fill="#0D192E" stroke="#86DAFF" stroke-opacity="0.45" stroke-width="1.5" />
    <text x="558" y="84" text-anchor="middle" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="16" font-weight="700">${escapeSvgXml(seasonBadge)}</text>
  </g>

  <!-- League Title -->
  <g>
    ${titleSvgNodes}
  </g>

  <!-- Prize Pool & Scoring Formula Cards -->
  <g>
    <rect x="56" y="${statsTopY}" width="274" height="128" rx="14" fill="#0D192E" stroke="#1054AE" stroke-width="1.8" />
    <text x="80" y="${statsTopY + 38}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">Prize Pool</text>
    <text x="80" y="${statsTopY + 78}" fill="#4DC660" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="28" font-weight="800">${escapeSvgXml(prizeDisplay)}</text>
    ${prizeSubDisplay ? `<text x="80" y="${statsTopY + 106}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="14" font-weight="600">${escapeSvgXml(prizeSubDisplay)}</text>` : ''}

    <rect x="350" y="${statsTopY}" width="274" height="128" rx="14" fill="#0D192E" stroke="#1054AE" stroke-width="1.8" />
    <text x="374" y="${statsTopY + 38}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">Scoring Formula</text>
    <text x="374" y="${statsTopY + 78}" fill="#86DAFF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="24" font-weight="800">${escapeSvgXml(scoringLabel)}</text>
    <text x="374" y="${statsTopY + 106}" fill="#BDD0E2" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="14" font-weight="600">Official Season Points</text>
  </g>

  <!-- Sponsor / Footer Callout -->
  ${sponsorSvg}

  <!-- Right Column: Top 3 Leaderboard Panel -->
  <g>
    <rect x="664" y="124" width="488" height="444" rx="18" fill="#0D192E" stroke="#1054AE" stroke-width="2" />
    <text x="692" y="172" fill="#F2F7FF" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif" font-size="22" font-weight="800">Top 3 Leaderboard</text>
    <line x1="688" y1="188" x2="1128" y2="188" stroke="#445E77" stroke-width="1.5" />
    ${leaderboardBodySvg}
  </g>
</svg>`;
}
