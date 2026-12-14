/**
 * Commander League v2 Display & Parsing Helpers
 *
 * Pure, zero-dependency utilities for safely parsing legacy string,
 * JSON-encoded string, legacy flat place-map, and v2 structured
 * `commander_leagues.scoring_system` JSONB objects for World Hub player pages.
 * Guarantees human-readable primitive strings so raw objects are never
 * rendered as React children.
 */

export const DEFAULT_POINTS_BY_PLACE = Object.freeze({
  1: 100,
  2: 70,
  3: 50,
  4: 40,
  5: 30,
  6: 25,
  7: 20,
  8: 15,
  9: 10,
  10: 5,
});

export const FORMULA_META = Object.freeze({
  placement_table: {
    type: 'placement_table',
    label: 'Placement Points Table',
    shortLabel: 'Placement Table',
    description: 'Fixed Points Awarded By Finishing Position (1st Through 10th) Plus Attendance And Optional Bonuses.',
  },
  field_linear: {
    type: 'field_linear',
    label: 'Field-Size Linear',
    shortLabel: 'Field Linear',
    description: 'Scales With Turnout: (Field Size - Finish + 1) X Multiplier, So Winning A Larger Field Earns More Points.',
  },
  logarithmic_gpi: {
    type: 'logarithmic_gpi',
    label: 'GPI / POY Formula (Field + Buy-In)',
    shortLabel: 'GPI / POY Formula',
    description: 'Industry Player Of The Year Curve Combining Field Size, Finishing Rank, And Optional Buy-In Weight.',
  },
  bounty_ko: {
    type: 'bounty_ko',
    label: 'Knockout / Bounty Hybrid',
    shortLabel: 'Bounty / KO',
    description: 'Rewards Eliminations With Per-Knockout Points Alongside Attendance And Optional Placement Points.',
  },
  itm_percentage: {
    type: 'itm_percentage',
    label: 'ITM & Final Table Ladder',
    shortLabel: 'ITM + Final Table',
    description: 'Awards Attendance, In-The-Money Bonus, Final Table Bonus, And Placement Ladder Points For Deep Runs.',
  },
  chips: {
    type: 'chips',
    label: 'Chip Count Scoring',
    shortLabel: 'Chip Count',
    description: 'Awards Leaderboard Points Based On Tournament Chip Performance.',
  },
  custom: {
    type: 'custom',
    label: 'Custom Points System',
    shortLabel: 'Custom Points',
    description: 'Custom Venue-Defined Poker League Points Rules.',
  },
});

export const FUNDING_LABELS = Object.freeze({
  withholding: 'Buy-In Withholding',
  house_guaranteed: 'House Funded / Guaranteed',
  sponsor_bar: 'Venue / Sponsor Funded (Free-To-Play)',
  dues: 'Season Membership Dues',
});

export const QUALIFY_MODE_LABELS = Object.freeze({
  top_n_points: 'Top N Leaderboard Players',
  top_pct: 'Top % Of Active Field',
  min_points: 'Minimum Points Threshold',
  weekly_winners_plus_top_n: 'Event Winners + Top N Points',
});

export const STACK_MODE_LABELS = Object.freeze({
  base_plus_bonus: 'Base Stack + Chips Per Point',
  points_to_chips: 'Proportional (Chips Per Point Only)',
  equal_stacks: 'Equal Starting Stacks',
});

export const TIEBREAKER_LABELS = Object.freeze({
  wins: 'Most 1st-Place Wins',
  cashes: 'Most Cashes (ITM)',
  earnings: 'Total Season Earnings',
  events_played: 'Most Events Played',
  best_finish: 'Best Single Finish',
  knockouts: 'Most Knockouts',
  final_tables: 'Most Final Tables',
});

export const CADENCE_LABELS = Object.freeze({
  weekly: 'Weekly',
  biweekly: 'Bi-Weekly',
  monthly: 'Monthly',
  multi_day_series: 'Multi-Day Series',
  custom: 'Custom Schedule',
});

export const EVENT_FILTER_LABELS = Object.freeze({
  all_completed: 'All Completed Room Tournaments In Season',
  min_buyin: 'Tournaments Meeting Minimum Buy-In',
  matching_game_type: 'Tournaments Matching Game Variant',
});

export const DEAL_CHOP_LABELS = Object.freeze({
  icm_average: 'Average Points Among Chopping Players',
  average_points: 'Average Points Among Chopping Players',
  split_equal: 'Split Placement Points Equally',
  chip_leader_order: 'Awarded By Chip Count Order At Deal',
  payout_order: 'Awarded By Deal Payout Order',
  full_finish_order: 'Standard Official Finish Order',
  official_order: 'Standard Official Finish Order',
  none: 'Standard Official Finish Order',
});

export const REENTRY_LABELS = Object.freeze({
  best_finish_only: 'Best Finish Only (One Points Entry Per Event)',
  best_finish: 'Best Finish Only (One Points Entry Per Event)',
  attendance_once: 'Attendance Once, Best Finish Counts',
  each_entry: 'Each Entry Eligible For Points',
  first_entry_only: 'First Entry Only Counts',
  no_reentry: 'Freezeout / Single Entry',
});

const WORD_PLACE_MAP = Object.freeze({
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
});

const DEFAULT_TIEBREAKERS = Object.freeze(['wins', 'cashes', 'earnings', 'events_played']);

function toSafeNumber(value, fallback = 0) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Guarantee a safe string for React text rendering (never renders raw objects).
 */
export function safeText(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : fallback;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return fallback;
}

/**
 * Convert an integer rank/place into an English ordinal ('1st', '2nd', '3rd', '11th').
 */
export function formatOrdinal(n) {
  const num = Math.trunc(Number(n));
  if (!Number.isFinite(num) || num <= 0) return '--';
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  const mod10 = num % 10;
  if (mod10 === 1) return `${num}st`;
  if (mod10 === 2) return `${num}nd`;
  if (mod10 === 3) return `${num}rd`;
  return `${num}th`;
}

/**
 * Format a dollar amount cleanly ('$5,000' or '$125.50').
 */
export function formatCurrency(amount) {
  const n = toSafeNumber(amount, NaN);
  if (!Number.isFinite(n)) return '$0';
  const isWhole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString(undefined, {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  })}`;
}

/**
 * Format an ISO date or timestamp safely without UTC off-by-one shifts on YYYY-MM-DD.
 */
export function formatShortDate(dateValue) {
  if (!dateValue) return 'TBD';
  const str = String(dateValue).trim();
  if (!str) return 'TBD';
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  let dt;
  if (dateOnly) {
    dt = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  } else {
    dt = new Date(str);
  }
  if (Number.isNaN(dt.getTime())) return 'TBD';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Format a timestamp's local time ('7:00 PM') when an explicit time is present.
 */
export function formatEventTime(event) {
  if (typeof event?.time === 'string' && event.time.trim()) return event.time.trim();
  const raw = event?.scheduled_start || event?.date;
  if (!raw) return 'TBD';
  const str = String(raw).trim();
  // Pure YYYY-MM-DD strings do not carry a clock time
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return 'TBD';
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return 'TBD';
  return dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function normalizePlaceEntries(rawMap) {
  const source = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap) ? rawMap : null;
  const parsed = [];
  if (source) {
    for (const [k, v] of Object.entries(source)) {
      const lowered = String(k).toLowerCase().trim();
      const pos = WORD_PLACE_MAP[lowered] || Number(k);
      const pts = toSafeNumber(v, NaN);
      if (Number.isInteger(pos) && pos >= 1 && pos <= 50 && Number.isFinite(pts) && pts >= 0) {
        parsed.push({ place: pos, label: formatOrdinal(pos), points: Math.round(pts) });
      }
    }
  }
  if (parsed.length === 0) {
    return Object.entries(DEFAULT_POINTS_BY_PLACE).map(([k, v]) => ({
      place: Number(k),
      label: formatOrdinal(Number(k)),
      points: v,
    }));
  }
  parsed.sort((a, b) => a.place - b.place);
  return parsed;
}

function normalizePayoutTiers(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw
    .slice(0, 20)
    .map((tier, idx) => {
      if (!tier || typeof tier !== 'object') return null;
      const place = Number.isInteger(Number(tier.place)) && Number(tier.place) > 0
        ? Number(tier.place)
        : idx + 1;
      const pct = Math.max(0, Math.min(100, toSafeNumber(tier.pct, 0)));
      const label = typeof tier.label === 'string' && tier.label.trim()
        ? tier.label.trim()
        : `${formatOrdinal(place)} Place`;
      return { place, pct, label };
    })
    .filter(Boolean);
}

function normalizeTiebreakers(raw) {
  const list = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_TIEBREAKERS;
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = String(item || '').toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      label: TIEBREAKER_LABELS[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    });
  }
  return out.length > 0
    ? out
    : DEFAULT_TIEBREAKERS.map(key => ({ key, label: TIEBREAKER_LABELS[key] }));
}

function pickString(obj, keys, fallback = '') {
  for (const k of keys) {
    if (typeof obj?.[k] === 'string' && obj[k].trim()) return obj[k].trim();
  }
  return fallback;
}

/**
 * Parse any stored `scoring_system` (legacy string, JSON-encoded string,
 * legacy flat place-map object, or v2 structured JSONB object) into a safe,
 * normalized display model.
 */
export function parseScoringConfig(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      try {
        obj = JSON.parse(trimmed);
      } catch {
        obj = trimmed;
      }
    } else {
      obj = trimmed;
    }
  }

  // Legacy plain string or empty/invalid input
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    const modeStr = String(obj || 'points').toLowerCase().trim();
    const isBounty = modeStr === 'bounty';
    const formulaType = isBounty
      ? 'bounty_ko'
      : modeStr === 'chips'
        ? 'chips'
        : modeStr === 'custom'
          ? 'custom'
          : 'placement_table';
    const placeRows = normalizePlaceEntries(null);
    return {
      isLegacy: true,
      legacyMode: modeStr || 'points',
      version: 1,
      formula_type: formulaType,
      formula: FORMULA_META[formulaType] || FORMULA_META.placement_table,
      game_variant: 'NLH',
      cadence: 'weekly',
      cadence_label: CADENCE_LABELS.weekly,
      schedule_note: '',
      planned_events: 0,
      event_filter: 'all_completed',
      event_filter_label: EVENT_FILTER_LABELS.all_completed,
      min_buyin_amount: 0,
      min_players_for_points: 0,
      participation: 10,
      per_knockout: isBounty ? 25 : 0,
      bounty_include_placement: false,
      final_table_bonus: 0,
      itm_bonus: 0,
      early_bird_bonus: 0,
      linear_multiplier: 2,
      gpi_scale: 40,
      field_size_multiplier: false,
      buyin_multiplier: false,
      points_by_place: placeRows,
      best_n_events: 0,
      drop_lowest_n: 0,
      min_events_to_qualify: 0,
      tiebreakers: normalizeTiebreakers(null),
      funding_source: 'withholding',
      withholding_pct: 0,
      withholding_flat: 0,
      season_dues: 0,
      payout_structure: [],
      championship_enabled: false,
      championship_name: 'Season Championship',
      championship_qualify_mode: 'top_n_points',
      championship_qualify_count: 18,
      championship_qualify_pct: 20,
      championship_min_points: 0,
      championship_stack_mode: 'base_plus_bonus',
      championship_base_stack: 20000,
      championship_chips_per_point: 100,
      deal_chop_rule: 'official_order',
      reentry_rule: 'best_finish_only',
      teams_enabled: false,
    };
  }

  // Legacy flat place-map like { first: 100, second: 70, third: 50 } or { "1": 100 }
  const isLegacyPlaceMap = !obj.formula_type && !obj.mode && !obj.points_by_place && (
    obj.first !== undefined || obj.second !== undefined || obj['1'] !== undefined
  );

  const rawFormula = String(obj.formula_type || '').toLowerCase().trim();
  const formulaType = FORMULA_META[rawFormula]
    ? rawFormula
    : (obj.mode === 'bounty' ? 'bounty_ko' : 'placement_table');

  const placeRows = isLegacyPlaceMap
    ? normalizePlaceEntries(obj)
    : normalizePlaceEntries(obj.points_by_place);

  const cadence = String(obj.cadence || 'weekly').toLowerCase().trim();
  const eventFilter = String(obj.event_filter || 'all_completed').toLowerCase().trim();
  const fundingSource = String(obj.funding_source || 'withholding').toLowerCase().trim();
  const qualifyMode = String(obj.championship_qualify_mode || 'top_n_points').toLowerCase().trim();
  const stackMode = String(obj.championship_stack_mode || 'base_plus_bonus').toLowerCase().trim();
  const dealRule = pickString(obj, ['deal_chop_rule', 'chop_rule', 'deal_rule', 'chop_points_rule', 'deal_policy'], 'official_order').toLowerCase();
  const reentryRule = pickString(obj, ['reentry_rule', 're_entry_rule', 'reentry_policy', 'reentry_points_rule'], 'best_finish_only').toLowerCase();

  return {
    isLegacy: isLegacyPlaceMap,
    legacyMode: isLegacyPlaceMap ? 'place_map' : null,
    version: toSafeNumber(obj.version, 2),
    formula_type: formulaType,
    formula: FORMULA_META[formulaType] || FORMULA_META.placement_table,
    game_variant: pickString(obj, ['game_variant'], 'NLH'),
    cadence,
    cadence_label: CADENCE_LABELS[cadence] || 'Weekly',
    schedule_note: pickString(obj, ['schedule_note'], ''),
    planned_events: Math.max(0, Math.round(toSafeNumber(obj.planned_events, 0))),
    event_filter: eventFilter,
    event_filter_label: EVENT_FILTER_LABELS[eventFilter] || EVENT_FILTER_LABELS.all_completed,
    min_buyin_amount: Math.max(0, toSafeNumber(obj.min_buyin_amount, 0)),
    min_players_for_points: Math.max(0, Math.round(toSafeNumber(obj.min_players_for_points, 0))),
    participation: Math.max(0, toSafeNumber(obj.participation, isLegacyPlaceMap ? 0 : 10)),
    per_knockout: Math.max(0, toSafeNumber(obj.per_knockout, formulaType === 'bounty_ko' ? 25 : 0)),
    bounty_include_placement: obj.bounty_include_placement !== undefined
      ? Boolean(obj.bounty_include_placement)
      : (toSafeNumber(obj.version, 2) === 2 && formulaType === 'bounty_ko'),
    final_table_bonus: Math.max(0, toSafeNumber(obj.final_table_bonus, 0)),
    itm_bonus: Math.max(0, toSafeNumber(obj.itm_bonus, 0)),
    early_bird_bonus: Math.max(0, toSafeNumber(obj.early_bird_bonus, 0)),
    linear_multiplier: Math.max(0, toSafeNumber(obj.linear_multiplier, 2)),
    gpi_scale: Math.max(0, toSafeNumber(obj.gpi_scale, 40)),
    field_size_multiplier: Boolean(obj.field_size_multiplier),
    buyin_multiplier: Boolean(obj.buyin_multiplier),
    points_by_place: placeRows,
    best_n_events: Math.max(0, Math.round(toSafeNumber(obj.best_n_events, 0))),
    drop_lowest_n: Math.max(0, Math.round(toSafeNumber(obj.drop_lowest_n, 0))),
    min_events_to_qualify: Math.max(0, Math.round(toSafeNumber(obj.min_events_to_qualify, 0))),
    tiebreakers: normalizeTiebreakers(obj.tiebreakers),
    funding_source: FUNDING_LABELS[fundingSource] ? fundingSource : 'withholding',
    withholding_pct: Math.max(0, toSafeNumber(obj.withholding_pct, 0)),
    withholding_flat: Math.max(0, toSafeNumber(obj.withholding_flat, 0)),
    season_dues: Math.max(0, toSafeNumber(obj.season_dues, 0)),
    payout_structure: normalizePayoutTiers(obj.payout_structure),
    championship_enabled: Boolean(obj.championship_enabled),
    championship_name: pickString(obj, ['championship_name'], 'Season Championship'),
    championship_qualify_mode: QUALIFY_MODE_LABELS[qualifyMode] ? qualifyMode : 'top_n_points',
    championship_qualify_count: Math.max(1, Math.round(toSafeNumber(obj.championship_qualify_count, 18))),
    championship_qualify_pct: Math.max(1, Math.min(100, Math.round(toSafeNumber(obj.championship_qualify_pct, 20)))),
    championship_min_points: Math.max(0, toSafeNumber(obj.championship_min_points, 0)),
    championship_stack_mode: STACK_MODE_LABELS[stackMode] ? stackMode : 'base_plus_bonus',
    championship_base_stack: Math.max(0, Math.round(toSafeNumber(obj.championship_base_stack, 20000))),
    championship_chips_per_point: Math.max(0, Math.round(toSafeNumber(obj.championship_chips_per_point, 100))),
    deal_chop_rule: dealRule,
    reentry_rule: reentryRule,
    teams_enabled: Boolean(obj.teams_enabled || obj.team_scoring_enabled),
  };
}

/**
 * Short human-readable scoring label safe for React badges and cards.
 */
export function getScoringLabel(raw) {
  const cfg = parseScoringConfig(raw);
  return cfg.formula?.shortLabel || 'Placement Table';
}

/**
 * Full formula info object ({ type, label, shortLabel, description }).
 */
export function getScoringFormulaInfo(raw) {
  const cfg = parseScoringConfig(raw);
  return cfg.formula || FORMULA_META.placement_table;
}

/**
 * Compute projected Championship starting stack from points and scoring_system.
 */
export function computeProjectedChampionshipStack(points, scoringSystem) {
  const cfg = scoringSystem && typeof scoringSystem === 'object' && scoringSystem.formula
    ? scoringSystem
    : parseScoringConfig(scoringSystem);
  if (!cfg.championship_enabled) return null;
  const pts = Math.max(0, toSafeNumber(points, 0));
  if (cfg.championship_stack_mode === 'equal_stacks') {
    return Math.round(cfg.championship_base_stack || 20000);
  }
  if (cfg.championship_stack_mode === 'points_to_chips') {
    return Math.round(pts * (cfg.championship_chips_per_point || 100));
  }
  return Math.round((cfg.championship_base_stack || 0) + pts * (cfg.championship_chips_per_point || 0));
}

/**
 * Summarize Accrued vs Guaranteed/Projected prize pool for cards & detail headers.
 */
export function formatPrizePoolSummary(league, overrideAccrued = null) {
  const guaranteed = Math.max(0, toSafeNumber(league?.prize_pool, 0));
  const rawAccrued = overrideAccrued !== null && overrideAccrued !== undefined
    ? overrideAccrued
    : league?.accrued_prize_pool;
  const accrued = Math.max(0, toSafeNumber(rawAccrued, 0));
  const hasGuaranteed = guaranteed > 0;
  const hasAccrued = accrued > 0;
  const displayTotal = Math.max(guaranteed, accrued);

  let primaryText = '';
  let detailText = '';
  if (hasAccrued && hasGuaranteed) {
    primaryText = `${formatCurrency(accrued)} Accrued`;
    detailText = `${formatCurrency(guaranteed)} GTD`;
  } else if (hasAccrued) {
    primaryText = `${formatCurrency(accrued)} Accrued`;
  } else if (hasGuaranteed) {
    primaryText = `${formatCurrency(guaranteed)} GTD`;
  }

  return {
    guaranteed,
    accrued,
    hasGuaranteed,
    hasAccrued,
    displayTotal,
    primaryText,
    detailText,
  };
}

/**
 * Human-readable Championship Final qualification summary.
 */
export function formatQualificationRule(cfgInput) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  let base;
  switch (cfg.championship_qualify_mode) {
    case 'top_pct':
      base = `Top ${cfg.championship_qualify_pct}% Of Active Field`;
      break;
    case 'min_points':
      base = `Minimum ${cfg.championship_min_points.toLocaleString()} Points`;
      break;
    case 'weekly_winners_plus_top_n':
      base = `Event Winners + Top ${cfg.championship_qualify_count} Points`;
      break;
    case 'top_n_points':
    default:
      base = `Top ${cfg.championship_qualify_count} Leaderboard Players`;
      break;
  }
  if (cfg.min_events_to_qualify > 0) {
    return `${base} (Min ${cfg.min_events_to_qualify} Events)`;
  }
  return base;
}

/**
 * Human-readable Championship starting stack conversion summary.
 */
export function formatStackConversionRule(cfgInput) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  if (cfg.championship_stack_mode === 'equal_stacks') {
    return `${cfg.championship_base_stack.toLocaleString()} Equal Starting Stack`;
  }
  if (cfg.championship_stack_mode === 'points_to_chips') {
    return `${cfg.championship_chips_per_point.toLocaleString()} Chips Per Point`;
  }
  return `${cfg.championship_base_stack.toLocaleString()} Base + ${cfg.championship_chips_per_point.toLocaleString()} Chips Per Point`;
}

/**
 * Human-readable Prize Pool funding rule.
 */
export function formatFundingRule(cfgInput) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  if (cfg.funding_source === 'withholding') {
    if (cfg.withholding_pct > 0 && cfg.withholding_flat > 0) {
      return `${cfg.withholding_pct}% + ${formatCurrency(cfg.withholding_flat)} Buy-In Withholding`;
    }
    if (cfg.withholding_pct > 0) {
      return `${cfg.withholding_pct}% Buy-In Withholding Per Entry`;
    }
    if (cfg.withholding_flat > 0) {
      return `${formatCurrency(cfg.withholding_flat)} Per Entry Withholding`;
    }
    return FUNDING_LABELS.withholding;
  }
  if (cfg.funding_source === 'dues' && cfg.season_dues > 0) {
    return `Season Membership Dues (${formatCurrency(cfg.season_dues)})`;
  }
  return FUNDING_LABELS[cfg.funding_source] || 'Season Prize Pool';
}

/**
 * Human-readable Deal / Chop points rule.
 */
export function getDealChopLabel(cfgInput) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  const key = String(cfg.deal_chop_rule || '').toLowerCase().trim();
  if (DEAL_CHOP_LABELS[key]) return DEAL_CHOP_LABELS[key];
  if (key && key !== 'official_order') {
    return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }
  return DEAL_CHOP_LABELS.official_order;
}

/**
 * Human-readable Re-Entry points rule.
 */
export function getReentryLabel(cfgInput) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  const key = String(cfg.reentry_rule || '').toLowerCase().trim();
  if (REENTRY_LABELS[key]) return REENTRY_LABELS[key];
  if (key && key !== 'best_finish_only') {
    return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }
  return REENTRY_LABELS.best_finish_only;
}

/**
 * Compute rank delta (+N moved up, -N moved down, 0 unchanged, null unavailable).
 */
export function resolveRankDelta(entry, effectiveRank) {
  if (entry?.rank_delta !== undefined && entry?.rank_delta !== null && entry?.rank_delta !== '') {
    const d = Number(entry.rank_delta);
    if (Number.isFinite(d)) return Math.trunc(d);
  }
  const prev = Number(entry?.previous_rank);
  const cur = Number(effectiveRank ?? entry?.rank);
  if (Number.isFinite(prev) && prev > 0 && Number.isFinite(cur) && cur > 0) {
    return Math.trunc(prev - cur);
  }
  return null;
}

/**
 * Find the index in `standings` directly AFTER which the visual Championship Cut Line
 * divider should render. Returns -1 when no cut line applies.
 */
export function findCutLineIndex(standings, cfgInput) {
  if (!Array.isArray(standings) || standings.length < 2) return -1;
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput);
  const anyQualified = standings.some(s => Boolean(s?.qualified || s?.clinched));
  const anyUnqualified = standings.some(s => !s?.qualified && !s?.clinched);

  if (
    cfg.championship_enabled &&
    (cfg.championship_qualify_mode === 'top_n_points' || cfg.championship_qualify_mode === 'weekly_winners_plus_top_n') &&
    cfg.championship_qualify_count > 0 &&
    cfg.championship_qualify_count < standings.length
  ) {
    return cfg.championship_qualify_count - 1;
  }

  if (anyQualified && anyUnqualified) {
    let lastTransition = -1;
    for (let i = 0; i < standings.length - 1; i++) {
      const curQ = Boolean(standings[i]?.qualified || standings[i]?.clinched);
      const nextQ = Boolean(standings[i + 1]?.qualified || standings[i + 1]?.clinched);
      if (curQ && !nextQ) lastTransition = i;
    }
    return lastTransition;
  }

  return -1;
}

/**
 * Safely normalize a secondary award entry from `/public-standings` into display fields.
 */
export function normalizeSecondaryAward(raw, metricSuffix = 'Pts') {
  if (!raw || typeof raw !== 'object') return null;
  const playerName = safeText(raw.player_name || raw.name, '').trim();
  if (!playerName) return null;

  let metricText = '';
  if (typeof raw.metric === 'string' && raw.metric.trim()) {
    metricText = raw.metric.trim();
  } else if (typeof raw.label === 'string' && raw.label.trim()) {
    metricText = raw.label.trim();
  } else {
    const numericCandidate = raw.value ?? raw.points ?? raw.knockouts ?? raw.events_played ?? raw.final_tables ?? raw.rank_delta ?? raw.delta ?? raw.count;
    const n = toSafeNumber(numericCandidate, NaN);
    if (Number.isFinite(n)) {
      const prefix = metricSuffix === 'Spots' && n > 0 ? '+' : '';
      metricText = `${prefix}${n.toLocaleString()} ${metricSuffix}`;
    }
  }

  return {
    player_id: raw.player_id || null,
    player_name: playerName,
    avatar_url: typeof raw.avatar_url === 'string' ? raw.avatar_url : null,
    metricText: metricText || '--',
    subtitle: safeText(raw.subtitle || raw.period || raw.month, '').trim(),
  };
}

// ---------------------------------------------------------------------------
// My Season (2026-12-13): the signed-in player's own season view, fed by
// GET /api/commander/leagues/[id]/my-season. Every helper below tolerates a
// missing or partial payload so an older Commander deploy never breaks the page.
// ---------------------------------------------------------------------------

function toPositiveIntOrNull(value) {
  const n = Math.trunc(toSafeNumber(value, NaN));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Normalize the my-season payload into a safe display shape.
 * Returns null when there is nothing to show (no payload at all).
 */
export function normalizeMySeason(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const rawMe = raw.me && typeof raw.me === 'object' ? raw.me : null;
  const me = rawMe
    ? {
      rank: toPositiveIntOrNull(rawMe.rank),
      points: toSafeNumber(rawMe.points, 0),
      player_name: safeText(rawMe.player_name, 'Player'),
      events_played: Math.max(0, Math.trunc(toSafeNumber(rawMe.events_played, 0))),
      wins: Math.max(0, Math.trunc(toSafeNumber(rawMe.wins, 0))),
      qualified: Boolean(rawMe.qualified),
      clinched: Boolean(rawMe.clinched),
      points_from_cut: rawMe.points_from_cut === null || rawMe.points_from_cut === undefined
        ? null
        : toSafeNumber(rawMe.points_from_cut, null),
    }
    : null;

  const history = (Array.isArray(raw.history) ? raw.history : [])
    .filter(h => h && typeof h === 'object')
    .map(h => ({
      event_date: h.event_date || null,
      tournament_name: safeText(h.tournament_name, 'League Event'),
      finish_position: toPositiveIntOrNull(h.finish_position),
      points: toSafeNumber(h.points, 0),
      rank_after: toPositiveIntOrNull(h.rank_after),
    }));

  const rawNeeded = raw.needed && typeof raw.needed === 'object' ? raw.needed : null;
  const neededMessage = rawNeeded ? safeText(rawNeeded.message, '').trim() : '';
  const needed = rawNeeded && neededMessage
    ? {
      cut_rank: toPositiveIntOrNull(rawNeeded.cut_rank),
      points_to_cut: toSafeNumber(rawNeeded.points_to_cut, null),
      finish_needed_next: toPositiveIntOrNull(rawNeeded.finish_needed_next),
      message: neededMessage,
    }
    : null;

  const rivals = (Array.isArray(raw.rivals) ? raw.rivals : [])
    .filter(r => r && typeof r === 'object' && safeText(r.player_name, '').trim())
    .map(r => ({
      player_name: safeText(r.player_name, '').trim(),
      rank: toPositiveIntOrNull(r.rank),
      points: toSafeNumber(r.points, 0),
      ahead: Math.max(0, Math.trunc(toSafeNumber(r.ahead, 0))),
      behind: Math.max(0, Math.trunc(toSafeNumber(r.behind, 0))),
    }));

  const rawProjection = raw.projection && typeof raw.projection === 'object' ? raw.projection : null;
  const projection = rawProjection
    ? {
      make_final_pct: toSafeNumber(rawProjection.make_final_pct, null),
      win_season_pct: toSafeNumber(rawProjection.win_season_pct, null),
      simulations: Math.max(0, Math.trunc(toSafeNumber(rawProjection.simulations, 0))),
    }
    : null;

  const badges = (Array.isArray(raw.badges) ? raw.badges : [])
    .filter(b => b && typeof b === 'object' && safeText(b.label, '').trim())
    .map((b, idx) => ({
      id: safeText(b.id, '') || `badge-${idx}`,
      label: safeText(b.label, '').trim(),
      description: safeText(b.description, '').trim(),
      earned_at: b.earned_at || null,
    }));

  const alerts = (Array.isArray(raw.alerts) ? raw.alerts : [])
    .filter(a => a && typeof a === 'object' && safeText(a.message, '').trim())
    .map(a => ({ type: safeText(a.type, 'info'), message: safeText(a.message, '').trim() }));

  return {
    me,
    history,
    needed,
    rivals,
    projection,
    badges,
    alerts,
    titles: Math.max(0, Math.trunc(toSafeNumber(raw.titles, 0))),
  };
}

/**
 * Lay out a season rank history as an SVG polyline. Rank is inverted so a
 * better (lower) rank sits higher on the chart. Entries without rank_after
 * are skipped. Returns null when fewer than one plottable point exists.
 */
export function buildRankChart(history, { width = 320, height = 120, padding = 12 } = {}) {
  const rows = (Array.isArray(history) ? history : [])
    .map(h => toPositiveIntOrNull(h?.rank_after))
    .filter(r => r !== null);
  if (rows.length === 0) return null;

  const bestRank = Math.min(...rows);
  const worstRank = Math.max(...rows);
  const span = worstRank - bestRank;
  const innerW = Math.max(1, width - padding * 2);
  const innerH = Math.max(1, height - padding * 2);

  const points = rows.map((rank, i) => {
    const x = rows.length === 1 ? padding + innerW / 2 : padding + (innerW * i) / (rows.length - 1);
    const y = span === 0 ? padding + innerH / 2 : padding + (innerH * (rank - bestRank)) / span;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, rank };
  });

  return {
    width,
    height,
    points,
    polyline: points.map(p => `${p.x},${p.y}`).join(' '),
    bestRank,
    worstRank,
  };
}

/**
 * Format a 0-100 probability for a stat tile ('42%', 'Under 1%', 'Over 99%', '--').
 */
export function formatChancePercent(pct) {
  const n = toSafeNumber(pct, NaN);
  if (!Number.isFinite(n)) return '--';
  const clamped = Math.min(100, Math.max(0, n));
  if (clamped === 0) return '0%';
  if (clamped === 100) return '100%';
  if (clamped < 1) return 'Under 1%';
  if (clamped > 99) return 'Over 99%';
  return `${Math.round(clamped)}%`;
}

/**
 * Head-to-head record text for a rival ('Ahead 5 / Behind 2').
 */
export function formatRivalRecord(rival) {
  const ahead = Math.max(0, Math.trunc(toSafeNumber(rival?.ahead, 0)));
  const behind = Math.max(0, Math.trunc(toSafeNumber(rival?.behind, 0)));
  return `Ahead ${ahead} / Behind ${behind}`;
}

export const DISPUTE_MIN_LENGTH = 10;
export const DISPUTE_MAX_LENGTH = 600;

/**
 * Client-side check for a "Question My Points" message, mirroring the
 * Commander API (trimmed, whitespace collapsed, 10 to 600 characters).
 */
export function validateDisputeMessage(message) {
  const text = typeof message === 'string' ? message.trim().replace(/\s+/g, ' ') : '';
  if (text.length < DISPUTE_MIN_LENGTH) {
    return { ok: false, text, error: 'Tell The Director What Looks Wrong (At Least 10 Characters)' };
  }
  return { ok: true, text: text.slice(0, DISPUTE_MAX_LENGTH), error: '' };
}

/**
 * Normalize the dispute list and report whether one is still open.
 */
export function normalizeDisputes(raw) {
  const list = (Array.isArray(raw) ? raw : [])
    .filter(d => d && typeof d === 'object')
    .map((d, idx) => ({
      id: safeText(d.id, '') || `dispute-${idx}`,
      message: safeText(d.message, '').trim(),
      status: String(d.status || '').toLowerCase() === 'resolved' ? 'resolved' : 'open',
      resolution: safeText(d.resolution, '').trim(),
      resolved_by: safeText(d.resolved_by, '').trim(),
      opened_at: d.opened_at || null,
      resolved_at: d.resolved_at || null,
    }))
    .filter(d => d.message);
  return { disputes: list, hasOpen: list.some(d => d.status === 'open') };
}

/**
 * Pick the tab to show: an explicit choice made on this visit wins; otherwise
 * a signed-in player with a season lands on My Season.
 */
export function resolveLeagueTab({ persistedTab, pickedThisVisit, hasMySeason, validTabs }) {
  const valid = validTabs instanceof Set ? validTabs : new Set(validTabs || []);
  if (pickedThisVisit && valid.has(persistedTab) && (persistedTab !== 'mine' || hasMySeason)) return persistedTab;
  if (hasMySeason) return 'mine';
  if (valid.has(persistedTab) && persistedTab !== 'mine') return persistedTab;
  return 'standings';
}
