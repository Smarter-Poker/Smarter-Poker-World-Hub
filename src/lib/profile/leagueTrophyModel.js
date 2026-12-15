/**
 * Public League Trophy Case Sanitizer & Badge Derivation Model
 *
 * Pure zero-dependency helpers that transform raw service-role rows from
 * `commander_leagues` and `commander_league_standings` into a strictly
 * non-PII, non-financial public trophy payload:
 *   { league_id, league_name, season, rank, points, titles, badges, clinched, qualified }
 *
 * PRIVACY LAW:
 *   - NEVER emits `earnings`, dollar figures (`$`), `member_id`, `player_id`,
 *     `organizer_id`, `email`, or `phone`.
 *   - Excludes draft, cancelled, archived, practice, and non-public leagues.
 */
import { parseScoringConfig, safeText } from '../commanderLeagueDisplay.js';

export const PUBLIC_LEAGUE_STATUSES = new Set(['active', 'upcoming', 'completed']);
const SAFE_ID_RE = /^[0-9a-zA-Z_-]{1,64}$/;

export const VERIFIED_BADGE_CATALOG = Object.freeze({
  season_champion: {
    id: 'season_champion',
    label: 'Season Champion',
  },
  clinched_finalist: {
    id: 'clinched_finalist',
    label: 'Clinched Finalist',
  },
  top_3_podium: {
    id: 'top_3_podium',
    label: 'Top 3 Podium',
  },
  bounty_leader: {
    id: 'bounty_leader',
    label: 'Bounty Leader',
  },
  iron_man: {
    id: 'iron_man',
    label: 'Iron Man',
  },
});

const EXPLICIT_BADGE_ALIASES = Object.freeze({
  season_champion: 'season_champion',
  'season champion': 'season_champion',
  champion: 'season_champion',
  clinched_finalist: 'clinched_finalist',
  'clinched finalist': 'clinched_finalist',
  clinched: 'clinched_finalist',
  top_3_podium: 'top_3_podium',
  'top 3 podium': 'top_3_podium',
  podium: 'top_3_podium',
  bounty_leader: 'bounty_leader',
  'bounty leader': 'bounty_leader',
  bounty_hunter: 'bounty_leader',
  'bounty hunter': 'bounty_leader',
  iron_man: 'iron_man',
  'iron man': 'iron_man',
});

function toFiniteNumber(value, fallback = 0) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toPositiveIntOrNull(value) {
  const n = Math.trunc(toFiniteNumber(value, NaN));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function cleanPublicLabel(value, fallback = '') {
  const str = safeText(value, fallback)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\$[\d,]+(?:\.\d+)?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return str || fallback;
}

export function isPubliclyVisibleLeague(league) {
  if (!league || typeof league !== 'object') return false;
  if (Boolean(league.is_practice)) return false;
  const status = String(league.status || '').toLowerCase().trim();
  if (!PUBLIC_LEAGUE_STATUSES.has(status)) return false;
  if (league.public_standings === false) return false;

  let rawScoring = league.scoring_system;
  if (typeof rawScoring === 'string' && rawScoring.trim().startsWith('{')) {
    try { rawScoring = JSON.parse(rawScoring); } catch { rawScoring = null; }
  }
  if (rawScoring && typeof rawScoring === 'object') {
    if (rawScoring.public_standings === false) return false;
    if (Boolean(rawScoring.practice)) return false;
  }
  return true;
}

function compareStandingsRows(a, b) {
  const ptsDiff = toFiniteNumber(b?.points, 0) - toFiniteNumber(a?.points, 0);
  if (ptsDiff !== 0) return ptsDiff;
  const winsDiff = toFiniteNumber(b?.wins, 0) - toFiniteNumber(a?.wins, 0);
  if (winsDiff !== 0) return winsDiff;
  const cashesDiff = toFiniteNumber(b?.cashes, 0) - toFiniteNumber(a?.cashes, 0);
  if (cashesDiff !== 0) return cashesDiff;
  return toFiniteNumber(b?.events_played, 0) - toFiniteNumber(a?.events_played, 0);
}

function extractExplicitBadgeKeys(rawBadges) {
  if (!Array.isArray(rawBadges)) return [];
  const keys = [];
  for (const item of rawBadges) {
    const candidate = typeof item === 'string'
      ? item
      : (item && typeof item === 'object' ? (item.id || item.key || item.label || '') : '');
    const normalized = String(candidate || '').toLowerCase().trim();
    const mapped = EXPLICIT_BADGE_ALIASES[normalized];
    if (mapped && !keys.includes(mapped)) keys.push(mapped);
  }
  return keys;
}

/**
 * Transform raw standings + league rows into strictly allowlisted public trophy
 * entries and aggregate summary metrics.
 */
export function sanitizePublicLeagueTrophyEntries({
  playerId = null,
  playerStandings = [],
  leagues = [],
  allStandingsForLeagues = [],
} = {}) {
  const leaguesById = new Map();
  for (const league of Array.isArray(leagues) ? leagues : []) {
    if (!isPubliclyVisibleLeague(league)) continue;
    const id = String(league.id || '').trim();
    if (SAFE_ID_RE.test(id)) leaguesById.set(id, league);
  }

  const peerRowsByLeague = new Map();
  for (const row of Array.isArray(allStandingsForLeagues) ? allStandingsForLeagues : []) {
    if (!row || typeof row !== 'object') continue;
    const lid = String(row.league_id || '').trim();
    if (!leaguesById.has(lid)) continue;
    if (!peerRowsByLeague.has(lid)) peerRowsByLeague.set(lid, []);
    peerRowsByLeague.get(lid).push(row);
  }

  for (const [, rows] of peerRowsByLeague) {
    rows.sort(compareStandingsRows);
  }

  const trophies = [];
  const seenLeagues = new Set();

  for (const row of Array.isArray(playerStandings) ? playerStandings : []) {
    if (!row || typeof row !== 'object') continue;
    if (playerId && row.player_id && String(row.player_id) !== String(playerId)) continue;

    const nestedLeague = row.commander_leagues && typeof row.commander_leagues === 'object'
      ? row.commander_leagues
      : null;
    const lid = String(row.league_id || nestedLeague?.id || '').trim();
    if (!SAFE_ID_RE.test(lid) || seenLeagues.has(lid)) continue;

    const league = leaguesById.get(lid) || (isPubliclyVisibleLeague(nestedLeague) ? nestedLeague : null);
    if (!league) continue;
    seenLeagues.add(lid);

    const status = String(league.status || 'active').toLowerCase().trim();
    const cfg = parseScoringConfig(league.scoring_system);
    const peers = peerRowsByLeague.get(lid) || [row];
    const points = Math.max(0, Math.round(toFiniteNumber(row.points, 0) * 100) / 100);
    const eventsPlayed = Math.max(0, Math.trunc(toFiniteNumber(row.events_played, 0)));
    const knockouts = Math.max(0, Math.trunc(toFiniteNumber(row.knockouts, 0)));

    let effectiveRank = toPositiveIntOrNull(row.rank);
    if (!effectiveRank && peers.length > 0 && (points > 0 || eventsPlayed > 0)) {
      const idx = peers.findIndex((p) => (
        (playerId && String(p.player_id) === String(playerId)) || p === row
      ));
      if (idx >= 0) effectiveRank = idx + 1;
    }

    let maxKnockouts = 0;
    let maxEvents = 0;
    for (const p of peers) {
      const pKo = Math.max(0, Math.trunc(toFiniteNumber(p.knockouts, 0)));
      const pEv = Math.max(0, Math.trunc(toFiniteNumber(p.events_played, 0)));
      if (pKo > maxKnockouts) maxKnockouts = pKo;
      if (pEv > maxEvents) maxEvents = pEv;
    }

    const clinched = Boolean(row.clinched);
    const meetsMinEvents = cfg.min_events_to_qualify === 0 || eventsPlayed >= cfg.min_events_to_qualify;
    const derivedQualified = Boolean(
      cfg.championship_enabled
      && cfg.championship_qualify_mode === 'top_n_points'
      && effectiveRank !== null
      && effectiveRank <= cfg.championship_qualify_count
      && points > 0
      && meetsMinEvents
    );
    const qualified = Boolean(row.qualified || clinched || derivedQualified);

    const badgeSet = new Set(extractExplicitBadgeKeys(row.badges));
    const isSeasonChampion = (status === 'completed' && effectiveRank === 1 && points > 0)
      || badgeSet.has('season_champion');
    if (isSeasonChampion) badgeSet.add('season_champion');
    if (clinched) badgeSet.add('clinched_finalist');
    if (effectiveRank !== null && effectiveRank >= 1 && effectiveRank <= 3 && points > 0) {
      badgeSet.add('top_3_podium');
    }
    if (knockouts > 0 && maxKnockouts > 0 && knockouts === maxKnockouts) {
      badgeSet.add('bounty_leader');
    }
    if (eventsPlayed >= 2 && maxEvents >= 2 && eventsPlayed === maxEvents) {
      badgeSet.add('iron_man');
    }

    const orderedBadgeKeys = [
      'season_champion',
      'clinched_finalist',
      'top_3_podium',
      'bounty_leader',
      'iron_man',
    ].filter((k) => badgeSet.has(k));

    const badges = orderedBadgeKeys.map((k) => VERIFIED_BADGE_CATALOG[k].label);
    const explicitTitles = Math.max(0, Math.trunc(toFiniteNumber(row.titles, 0)));
    const titles = Math.max(explicitTitles, isSeasonChampion ? 1 : 0);

    // STRICT ALLOWLIST: zero earnings, zero member_id, zero player_id.
    trophies.push({
      league_id: lid,
      league_name: cleanPublicLabel(league.name, 'Poker League'),
      season: cleanPublicLabel(league.season ?? league.season_label, ''),
      rank: effectiveRank,
      points,
      titles,
      badges,
      clinched,
      qualified,
    });
  }

  trophies.sort((a, b) => {
    if (b.titles !== a.titles) return b.titles - a.titles;
    if (Number(b.clinched) !== Number(a.clinched)) return Number(b.clinched) - Number(a.clinched);
    const rankA = a.rank ?? 999999;
    const rankB = b.rank ?? 999999;
    if (rankA !== rankB) return rankA - rankB;
    return b.points - a.points;
  });

  const summary = {
    titles: trophies.reduce((sum, t) => sum + t.titles, 0),
    podiums: trophies.filter((t) => t.rank !== null && t.rank >= 1 && t.rank <= 3 && t.points > 0).length,
    active_races: trophies.length,
    total_badges: trophies.reduce((sum, t) => sum + t.badges.length, 0),
  };

  return { trophies, summary };
}
