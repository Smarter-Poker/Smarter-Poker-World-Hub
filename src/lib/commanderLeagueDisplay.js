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
      leader_bounty_bonus: 0,
      best_flight_per_day: false,
      max_cash_hours_per_day: 0,
      semi_final_enabled: false,
      semi_final_name: 'Semi-Final Playoff',
      semi_final_qualify_count: 0,
      semi_final_advance_count: 0,
      parent_league_id: null,
      parent_league_name: '',
      divisions_enabled: false,
      wildcard_enabled: false,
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
    leader_bounty_bonus: Math.max(0, toSafeNumber(obj.leader_bounty_bonus, 0)),
    best_flight_per_day: Boolean(obj.best_flight_per_day),
    max_cash_hours_per_day: Math.max(0, toSafeNumber(obj.max_cash_hours_per_day, 0)),
    semi_final_enabled: Boolean(obj.semi_final_enabled),
    semi_final_name: pickString(obj, ['semi_final_name'], 'Semi-Final Playoff'),
    semi_final_qualify_count: Math.max(0, Math.round(toSafeNumber(obj.semi_final_qualify_count, 0))),
    semi_final_advance_count: Math.max(0, Math.round(toSafeNumber(obj.semi_final_advance_count, 0))),
    parent_league_id: pickString(obj, ['parent_league_id'], '') || null,
    parent_league_name: pickString(obj, ['parent_league_name', 'regional_circuit_name', 'circuit_name'], ''),
    divisions_enabled: Boolean(obj.divisions_enabled || (Array.isArray(obj.divisions) && obj.divisions.length > 0)),
    wildcard_enabled: Boolean(obj.wildcard_enabled || toSafeNumber(obj.wildcard_slots, 0) > 0),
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

  const rawHistory = Array.isArray(raw.history) ? raw.history : (Array.isArray(raw.rank_history) ? raw.rank_history : []);
  const history = rawHistory
    .filter(h => h && typeof h === 'object')
    .map(h => {
      const played = isHistoryEntryPlayed(h);
      return {
        event_date: h.event_date || null,
        tournament_id: h.tournament_id || null,
        tournament_name: played ? safeText(h.tournament_name, 'League Event') : 'Did Not Play',
        finish_position: played ? toPositiveIntOrNull(h.finish_position) : null,
        points: played ? toSafeNumber(h.points, 0) : 0,
        rank_after: toPositiveIntOrNull(h.rank_after),
        played,
      };
    });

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
      // null means "this league has no cut": Number(null) is 0, so read it explicitly.
      make_final_pct: rawProjection.make_final_pct === null || rawProjection.make_final_pct === undefined
        ? null : toSafeNumber(rawProjection.make_final_pct, null),
      win_season_pct: rawProjection.win_season_pct === null || rawProjection.win_season_pct === undefined
        ? null : toSafeNumber(rawProjection.win_season_pct, null),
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
    .map((d, idx) => {
      const rawStatus = String(d.status || '').toLowerCase().trim();
      const status = (rawStatus === 'resolved' || rawStatus === 'answered')
        ? 'resolved'
        : (rawStatus === 'reviewing' || rawStatus === 'in_review' || rawStatus === 'under_review')
          ? 'reviewing'
          : (rawStatus === 'dismissed' || rawStatus === 'closed')
            ? 'dismissed'
            : 'open';
      return {
        id: safeText(d.id, '') || `dispute-${idx}`,
        message: safeText(d.message, '').trim(),
        status,
        resolution: safeText(d.resolution, '').trim(),
        resolved_by: safeText(d.resolved_by, '').trim(),
        opened_at: d.opened_at || null,
        resolved_at: d.resolved_at || null,
      };
    })
    .filter(d => d.message);
  return { disputes: list, hasOpen: list.some(d => d.status === 'open' || d.status === 'reviewing') };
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

// ---------------------------------------------------------------------------
// Player league pages: response shapes and states (2026-12-13 hardening).
// Each helper maps one Commander response field into what the hub renders, so
// the pages never read a field the server does not send.
// ---------------------------------------------------------------------------

const VISIBLE_LEAGUE_STATUSES = new Set(['active', 'upcoming', 'completed']);

/**
 * Map /api/commander/leagues/my rows into My Leagues cards. Rows whose league
 * is not active, upcoming or completed (draft, cancelled, archived, practice)
 * never render, even if an older server sends them.
 */
export function mapMyLeagueRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(row => row && typeof row === 'object')
    .map(row => {
      const nested = row.commander_leagues && typeof row.commander_leagues === 'object' ? row.commander_leagues : {};
      const status = String(nested.status || row.league_status || row.status || '').toLowerCase();
      let rawScoring = nested.scoring_system ?? row.scoring_system;
      if (typeof rawScoring === 'string' && rawScoring.trim().startsWith('{')) {
        try { rawScoring = JSON.parse(rawScoring); } catch { rawScoring = null; }
      }
      const isPractice = Boolean(
        nested.is_practice
        || row.is_practice
        || (rawScoring && typeof rawScoring === 'object' && rawScoring.practice)
      );
      return {
        id: row.league_id || nested.id || null,
        name: safeText(nested.name || row.league_name || row.name, 'League'),
        status,
        is_practice: isPractice,
        rank: toPositiveIntOrNull(row.rank),
        points: toSafeNumber(row.points, 0),
        events_played: Math.max(0, Math.trunc(toSafeNumber(row.events_played, 0))),
        total_players: Math.max(0, Math.trunc(toSafeNumber(row.total_players, 0))),
        qualified: Boolean(row.qualified),
        clinched: Boolean(row.clinched),
      };
    })
    .filter(l => l.id && !l.is_practice && VISIBLE_LEAGUE_STATUSES.has(l.status));
}

/** 'Rank #4 Of 31', 'Rank #4' or 'Not Yet Ranked' (never 'Rank #--'). */
export function formatMyLeagueRank(rank, totalPlayers = 0) {
  const r = toPositiveIntOrNull(rank);
  if (!r) return 'Not Yet Ranked';
  const total = toPositiveIntOrNull(totalPlayers);
  return total ? `Rank #${r} Of ${total.toLocaleString()}` : `Rank #${r}`;
}

/**
 * What a non-OK HTTP status means on a player league read:
 * 'ok' | 'sign_in' (401) | 'not_found' (404) | 'error' (5xx, network, anything else).
 */
export function classifyLeagueStatus(status) {
  const s = Number(status) || 0;
  if (s >= 200 && s < 300) return 'ok';
  if (s === 401) return 'sign_in';
  if (s === 404) return 'not_found';
  return 'error';
}

/** Typed error thrown by the page fetchers so the screen can tell 404 from 5xx. */
export class LeagueLoadError extends Error {
  constructor(status) {
    const kind = classifyLeagueStatus(status);
    super(kind === 'not_found' ? 'League Not Found' : `Request Failed (${Number(status) || 'Network Error'})`);
    this.status = Number(status) || 0;
    this.kind = kind;
  }
}

/** The screen a failed league read shows: 'not_found' or 'error'. */
export function leagueErrorKind(err) {
  if (!err) return null;
  return err.kind === 'not_found' || Number(err.status) === 404 ? 'not_found' : 'error';
}

function isLiveStatus(status) {
  return status === 'running' || status === 'live' || status === 'active' || status === 'in_progress';
}

/**
 * Merge the scored events from public-standings
 *   { tournament_id, status, name, date (YYYY-MM-DD), players, buyin, multiplier, winner_name, points_awarded }
 * with the upcoming scheduled events from /leagues/[id]
 *   { id, name, scheduled_start (ISO), buyin, status, multiplier }
 * into one display list. A scored event wins over a scheduled one with the same id.
 */
export function normalizeLeagueEvents({ scored, scheduled } = {}) {
  const out = [];
  const seen = new Set();
  for (const e of Array.isArray(scored) ? scored : []) {
    if (!e || typeof e !== 'object') continue;
    const id = e.tournament_id || e.id || null;
    const status = String(e.status || 'completed').toLowerCase();
    const live = isLiveStatus(status);
    if (id) seen.add(String(id));
    out.push({
      key: id ? String(id) : `${safeText(e.name, 'event')}-${e.date || out.length}`,
      tournament_id: id,
      name: safeText(e.name, 'League Event'),
      date: e.date || null,
      scheduled_start: null,
      has_time: false,
      buyin: Math.max(0, toSafeNumber(e.buyin, 0)),
      players: Math.max(0, Math.trunc(toSafeNumber(e.players, 0))),
      multiplier: toSafeNumber(e.multiplier, 1) || 1,
      winner_name: safeText(e.winner_name, '').trim(),
      points_awarded: Math.max(0, toSafeNumber(e.points_awarded, 0)),
      is_live: live,
      is_completed: !live,
    });
  }
  for (const e of Array.isArray(scheduled) ? scheduled : []) {
    if (!e || typeof e !== 'object') continue;
    const id = e.id || e.tournament_id || null;
    if (id && seen.has(String(id))) continue;
    const status = String(e.status || 'scheduled').toLowerCase();
    if (status === 'completed' || status === 'finished' || status === 'cancelled') continue;
    const start = e.scheduled_start || null;
    const dt = start ? new Date(start) : null;
    const hasTime = Boolean(dt && !Number.isNaN(dt.getTime()) && !/^\d{4}-\d{2}-\d{2}$/.test(String(start).trim()));
    out.push({
      key: id ? String(id) : `${safeText(e.name, 'event')}-${start || out.length}`,
      tournament_id: id,
      name: safeText(e.name, 'League Event'),
      date: null,
      scheduled_start: start,
      has_time: hasTime,
      buyin: Math.max(0, toSafeNumber(e.buyin, 0)),
      players: 0,
      multiplier: toSafeNumber(e.multiplier, 1) || 1,
      winner_name: '',
      points_awarded: 0,
      is_live: isLiveStatus(status),
      is_completed: false,
    });
  }
  const when = ev => {
    const raw = ev.scheduled_start || ev.date;
    if (!raw) return 0;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(String(raw)) ? new Date(`${raw}T12:00:00`).getTime() : new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  const upcoming = out.filter(ev => !ev.is_completed).sort((a, b) => when(a) - when(b));
  const completed = out.filter(ev => ev.is_completed).sort((a, b) => when(b) - when(a));
  return { upcoming, completed };
}

/** The clock time for an upcoming event, or '' when the event has no time (never 'TBD' for a date-only event). */
export function formatLeagueEventTime(ev) {
  if (!ev?.has_time || !ev.scheduled_start) return '';
  const dt = new Date(ev.scheduled_start);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A rank-history entry the player sat out renders 'Did Not Play' with no points. */
export function isHistoryEntryPlayed(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.played === false) return false;
  if (entry.played === true) return true;
  // Older server: an entry with no tournament is a week the player missed.
  return Boolean(entry.tournament_id || entry.tournament_name || entry.finish_position);
}

/** The Chance To Make The Final tile only exists when the league has a cut. */
export function showMakeFinalChance(projection) {
  return Boolean(projection) && projection.make_final_pct !== null && projection.make_final_pct !== undefined
    && Number.isFinite(Number(projection.make_final_pct));
}

/** 'Based On 5,000 Simulated Finishes', or '' when fewer than two were run. */
export function formatSimulationsLine(projection) {
  const n = Math.trunc(toSafeNumber(projection?.simulations, 0));
  if (n < 2) return '';
  return `Based On ${n.toLocaleString()} Simulated Finishes`;
}

/** Final-standings banner text, or '' when the season is not finalized. */
export function formatFinalizationBanner(summary, now = Date.now()) {
  if (!summary || !summary.finalized) return '';
  const until = summary.review_until ? new Date(summary.review_until) : null;
  if (until && !Number.isNaN(until.getTime()) && until.getTime() > now) {
    const when = until.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    return `Final Standings Published - Questions Accepted Until ${when}`;
  }
  return 'Final Standings Published - Review Window Closed';
}

/** Only an absolute https URL becomes a link. */
export function safeHttpsUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch (_) {
    return null;
  }
}

/** Normalize data.league.sponsor; null when there is no sponsor name. */
export function normalizeSponsor(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = safeText(raw.name ?? raw.sponsor_name, '').trim();
  if (!name) return null;
  return {
    name,
    tagline: safeText(raw.tagline ?? raw.sponsor_tagline, '').trim(),
    logo_url: safeHttpsUrl(raw.logo_url ?? raw.sponsor_logo_url),
    url: safeHttpsUrl(raw.url ?? raw.sponsor_url),
  };
}

/** Resolve sponsor attribution across public-standings, league row, or scoring_system JSONB. */
export function resolveLeagueSponsor(league, publicStandingsData = null) {
  const candidates = [
    publicStandingsData?.league?.sponsor,
    publicStandingsData?.sponsor,
    league?.sponsor,
  ];
  let parsedScoring = league?.scoring_system;
  if (typeof parsedScoring === 'string' && parsedScoring.trim().startsWith('{')) {
    try { parsedScoring = JSON.parse(parsedScoring); } catch (_) { parsedScoring = null; }
  }
  if (parsedScoring && typeof parsedScoring === 'object' && !Array.isArray(parsedScoring)) {
    candidates.push(parsedScoring.sponsor, parsedScoring);
  }
  for (const candidate of candidates) {
    const normalized = normalizeSponsor(candidate);
    if (normalized) return normalized;
  }
  return null;
}

/** Normalize data.payout_ladder [{ place, pct, amount, player_name }]. */
export function normalizePayoutLadder(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(r => r && typeof r === 'object' && toPositiveIntOrNull(r.place))
    .map(r => ({
      place: toPositiveIntOrNull(r.place),
      pct: Math.max(0, toSafeNumber(r.pct, 0)),
      amount: Math.max(0, toSafeNumber(r.amount, 0)),
      player_name: safeText(r.player_name, '').trim(),
    }))
    .sort((a, b) => a.place - b.place);
}

/** Normalize hall_of_fame entries so each names its league and season. */
export function normalizeHallOfFame(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter(h => h && typeof h === 'object')
    .map((h, idx) => ({
      key: safeText(h.id, '') || `${safeText(h.league_name, '')}-${safeText(h.season_label || h.season, '')}-${idx}`,
      champion_name: safeText(h.champion_name || h.player_name, '').trim() || 'Champion',
      league_name: safeText(h.league_name, '').trim(),
      season_label: safeText(h.season_label || h.season, '').trim(),
      points: Math.max(0, toSafeNumber(h.points, 0)),
      prize: Math.max(0, toSafeNumber(h.prize_won ?? h.earnings, 0)),
    }));
}

/** 'Spring League - Season 3', 'Spring League', 'Season 3' or 'Past Season'. */
export function formatHallOfFameSubtitle(entry) {
  const parts = [entry?.league_name, entry?.season_label].filter(Boolean);
  return parts.length ? parts.join(' - ') : 'Past Season';
}

/** Normalize /api/commander/public/league-rankings to at most `limit` rows. */
export function normalizeLeagueRankings(raw, limit = 25) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const rankings = (Array.isArray(data.rankings) ? data.rankings : [])
    .filter(r => r && typeof r === 'object' && safeText(r.name, '').trim())
    .map((r, idx) => {
      const best = r.best_finish && typeof r.best_finish === 'object' ? r.best_finish : null;
      return {
        rank: toPositiveIntOrNull(r.rank) || idx + 1,
        name: safeText(r.name, '').trim(),
        rating: toSafeNumber(r.rating, 0),
        leagues: Math.max(0, Math.trunc(toSafeNumber(r.leagues, 0))),
        league_leads: Math.max(0, Math.trunc(toSafeNumber(r.league_leads, 0))),
        wins: Math.max(0, Math.trunc(toSafeNumber(r.wins, 0))),
        events: Math.max(0, Math.trunc(toSafeNumber(r.events, 0))),
        best_finish: best && toPositiveIntOrNull(best.rank)
          ? { rank: toPositiveIntOrNull(best.rank), field: toPositiveIntOrNull(best.field), league: safeText(best.league, '').trim() }
          : null,
      };
    })
    .slice(0, Math.max(0, limit));
  return {
    leagues_counted: Math.max(0, Math.trunc(toSafeNumber(data.leagues_counted, 0))),
    players_ranked: Math.max(0, Math.trunc(toSafeNumber(data.players_ranked, 0))),
    rankings,
  };
}

/** Join-league failure text a player can read. */
export function joinErrorMessage(code, status) {
  if (code === 'ALREADY_JOINED') return 'You Are Already In This League';
  if (code === 'LEAGUE_CLOSED') return 'This League Is Closed To New Entries';
  if (code === 'NOT_FOUND' || Number(status) === 404) return 'This League Is No Longer Available';
  if (Number(status) === 401) return 'Sign In To Join This League';
  return 'Could Not Join The League. Please Try Again';
}

/** Question My Points failure text a player can read. */
export function disputeErrorMessage(code, status, serverMessage = '') {
  if (code === 'NOT_IN_LEAGUE' || (Number(status) === 403 && !serverMessage)) {
    return 'Only Players In This League Can Question Points';
  }
  if (Number(status) === 401) return 'Sign In To Ask The Director';
  return safeText(serverMessage, '').trim() || 'Could Not Send Your Question';
}

// ---------------------------------------------------------------------------
// Phase 3 Ecosystem Extensions (2026-12-14):
//   - Multi-Stage Semi-Final, Regional Circuit & Advanced Scoring Rules
//   - XSS-Safe Schema.org EventSeries / CollectionPage / ItemList JSON-LD
//   - 1-Click Share Standings Summary Builder
//   - Bilingual English / Español (EN / ES) Player UI Dictionary
// ---------------------------------------------------------------------------

const SAFE_ROUTE_ID_RE = /^[0-9a-zA-Z_-]{1,64}$/;

function cleanCopyText(value, fallback = '') {
  const str = safeText(value, fallback)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return str || fallback;
}

/**
 * Summarize Multi-Stage Semi-Final, Regional Circuit, Leader Bounty, Multi-Flight
 * Best-Flight, and Daily Cash Hours Cap rules when configured on a league.
 */
export function buildCircuitAndAdvancedRules(cfgInput, league = null) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput ?? league?.scoring_system);
  const rawParentId = safeText(league?.parent_league_id || cfg.parent_league_id, '').trim();
  const parentLeagueId = SAFE_ROUTE_ID_RE.test(rawParentId) ? rawParentId : null;
  const parentLeagueName = cleanCopyText(league?.parent_league_name || cfg.parent_league_name, '');
  const semiFinalEnabled = Boolean(cfg.semi_final_enabled);
  const leaderBountyBonus = Math.max(0, toSafeNumber(cfg.leader_bounty_bonus, 0));
  const bestFlightPerDay = Boolean(cfg.best_flight_per_day);
  const maxCashHoursPerDay = Math.max(0, toSafeNumber(cfg.max_cash_hours_per_day, 0));

  let semiFinalSummary = '';
  if (semiFinalEnabled) {
    if (cfg.semi_final_qualify_count > 0 && cfg.semi_final_advance_count > 0) {
      semiFinalSummary = `Top ${cfg.semi_final_qualify_count} Enter ${cfg.semi_final_name}, Top ${cfg.semi_final_advance_count} Advance To Final`;
    } else if (cfg.semi_final_qualify_count > 0) {
      semiFinalSummary = `Top ${cfg.semi_final_qualify_count} Qualify For ${cfg.semi_final_name}`;
    } else {
      semiFinalSummary = `${cfg.semi_final_name} Stage Precedes Championship Final`;
    }
  }

  const items = [];
  if (parentLeagueId || parentLeagueName) {
    items.push({
      key: 'regional_circuit',
      label: 'Regional Circuit Qualifier',
      value: parentLeagueName || 'Linked Regional Circuit Championship',
      href: parentLeagueId ? `/hub/commander/leagues/${encodeURIComponent(parentLeagueId)}` : null,
    });
  }
  if (semiFinalEnabled) {
    items.push({
      key: 'semi_final',
      label: 'Multi-Stage Playoff',
      value: semiFinalSummary,
      href: null,
    });
  }
  if (leaderBountyBonus > 0) {
    items.push({
      key: 'leader_bounty_bonus',
      label: 'Points Leader Bounty',
      value: `+${leaderBountyBonus.toLocaleString()} Bonus Pts`,
      href: null,
    });
  }
  if (bestFlightPerDay) {
    items.push({
      key: 'best_flight_per_day',
      label: 'Multi-Flight Day Rule',
      value: 'Best Flight Per Day Counts',
      href: null,
    });
  }
  if (maxCashHoursPerDay > 0) {
    items.push({
      key: 'max_cash_hours_per_day',
      label: 'Daily Cash Hours Cap',
      value: `Max ${maxCashHoursPerDay} ${maxCashHoursPerDay === 1 ? 'Hour' : 'Hours'} / Day`,
      href: null,
    });
  }

  return {
    hasAdvancedRules: items.length > 0,
    parentLeagueId,
    parentLeagueName,
    parentLeagueHref: parentLeagueId ? `/hub/commander/leagues/${encodeURIComponent(parentLeagueId)}` : null,
    semiFinalEnabled,
    semiFinalName: cfg.semi_final_name,
    semiFinalSummary,
    leaderBountyBonus,
    bestFlightPerDay,
    maxCashHoursPerDay,
    items,
  };
}

/**
 * Serialize JSON-LD safely for <script type="application/ld+json"> so </script>,
 * HTML comments, or line separators can never break out into the page DOM.
 */
export function serializeSafeJsonLd(doc) {
  return JSON.stringify(doc ?? {})
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function toIsoDateOrNull(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{4}-\d{2}-\d{2})T/.exec(s);
  return m ? m[1] : null;
}

/**
 * Build Schema.org CollectionPage + ItemList nodes for /hub/commander/leagues.
 */
export function buildLeaguesDirectorySchemas(leagues = []) {
  const list = (Array.isArray(leagues) ? leagues : [])
    .filter(l => l && typeof l === 'object' && SAFE_ROUTE_ID_RE.test(String(l.id || '')))
    .slice(0, 50);

  const collectionNode = {
    '@type': 'CollectionPage',
    '@id': 'https://smarter.poker/hub/commander/leagues#collection',
    name: 'Club Commander Poker Leagues',
    url: 'https://smarter.poker/hub/commander/leagues',
    description: 'Season Long Poker Leagues At Club Commander Venues With Points Standings, Schedules And Leaderboards For Every Member.',
    mainEntity: { '@id': 'https://smarter.poker/hub/commander/leagues#list' },
  };

  const itemListNode = {
    '@type': 'ItemList',
    '@id': 'https://smarter.poker/hub/commander/leagues#list',
    name: 'Active And Upcoming Club Commander Poker Leagues',
    numberOfItems: list.length,
    itemListElement: list.map((l, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: `https://smarter.poker/hub/commander/leagues/${encodeURIComponent(String(l.id))}`,
      name: cleanCopyText(l.name, 'Poker League'),
    })),
  };

  return [collectionNode, itemListNode];
}

/**
 * Build Schema.org EventSeries + ItemList nodes for /hub/commander/leagues/[id].
 */
export function buildLeagueDetailJsonLd({ id, league, standings = [], events = [], sponsor = null } = {}) {
  const safeId = SAFE_ROUTE_ID_RE.test(String(id || '')) ? String(id) : null;
  if (!safeId || !league || typeof league !== 'object') return [];

  const name = cleanCopyText(league.name, 'Poker League');
  const season = cleanCopyText(league.season, '');
  const fullName = season ? `${name} (${season})` : name;
  const pageUrl = `https://smarter.poker/hub/commander/leagues/${encodeURIComponent(safeId)}`;
  const ogUrl = `https://smarter.poker/api/og/league/${encodeURIComponent(safeId)}`;
  // A season nobody dated, or a league night without a day, is not an event we tell Google about.
  const startDate = toIsoDateOrNull(league.season_start);
  const rawEnd = toIsoDateOrNull(league.season_end);
  const endDate = startDate && rawEnd && rawEnd >= startDate ? rawEnd : startDate;
  const description = cleanCopyText(
    league.description,
    `Official Standings, Points Formula, And Event Schedule For ${fullName} On Club Commander.`
  );

  const eventSeries = {
    '@type': 'EventSeries',
    '@id': `${pageUrl}#series`,
    name: fullName,
    description,
    url: pageUrl,
    image: ogUrl,
    startDate,
    endDate,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: cleanCopyText(league.venue_name, 'Club Commander Partner Poker Room'),
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'US',
      },
    },
    organizer: {
      '@type': 'Organization',
      name: 'Club Commander On Smarter.Poker',
      url: 'https://smarter.poker/hub/commander',
    },
    performer: {
      '@type': 'Organization',
      name: 'Club Commander League Players',
    },
  };

  const resolvedSponsor = sponsor || resolveLeagueSponsor(league);
  if (resolvedSponsor) {
    eventSeries.sponsor = {
      '@type': 'Organization',
      name: cleanCopyText(resolvedSponsor.name),
      ...(resolvedSponsor.url ? { url: resolvedSponsor.url } : {}),
    };
  }

  const dayOf = (ev) => toIsoDateOrNull(ev?.scheduled_start || ev?.date);
  const allEvents = (Array.isArray(events) ? events : []).filter(dayOf).slice(0, 12);
  if (allEvents.length > 0) {
    eventSeries.subEvent = allEvents.map((ev) => {
      const evStart = dayOf(ev);
      return {
        '@type': 'Event',
        name: cleanCopyText(ev.name, 'League Event'),
        startDate: evStart,
        endDate: evStart,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        image: ogUrl,
        description: `${cleanCopyText(ev.name, 'League Event')} In ${fullName}.`,
        location: eventSeries.location,
        organizer: eventSeries.organizer,
        performer: eventSeries.performer,
      };
    });
  }

  const topStandings = (Array.isArray(standings) ? standings : [])
    .filter(s => s && typeof s === 'object' && cleanCopyText(s.player_name, ''))
    .slice(0, 25);

  const standingsList = {
    '@type': 'ItemList',
    '@id': `${pageUrl}#standings`,
    name: `${fullName} Leaderboard Standings`,
    numberOfItems: topStandings.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: topStandings.map((entry, idx) => {
      const rank = toPositiveIntOrNull(entry.rank) || idx + 1;
      const pts = Math.max(0, toSafeNumber(entry.points, 0));
      const pName = cleanCopyText(entry.player_name, 'Player');
      return {
        '@type': 'ListItem',
        position: rank,
        name: `#${rank} ${pName} - ${pts.toLocaleString()} Pts`,
      };
    }),
  };

  return [...(startDate ? [eventSeries] : []), standingsList];
}

/**
 * Build Web Share API / Clipboard payload for 1-Click Share Standings.
 */
export function buildLeagueSharePayload({ id, league, standings = [], lang = 'en' } = {}) {
  const safeId = SAFE_ROUTE_ID_RE.test(String(id || '')) ? String(id) : '';
  const url = safeId
    ? `https://smarter.poker/hub/commander/leagues/${encodeURIComponent(safeId)}`
    : 'https://smarter.poker/hub/commander/leagues';
  const name = cleanCopyText(league?.name, 'Poker League');
  const season = cleanCopyText(league?.season, '');
  const title = season ? `${name} - ${season}` : name;

  const topThree = (Array.isArray(standings) ? standings : [])
    .filter(s => s && cleanCopyText(s.player_name, ''))
    .slice(0, 3)
    .map((s, idx) => {
      const r = toPositiveIntOrNull(s.rank) || idx + 1;
      const pts = Math.max(0, toSafeNumber(s.points, 0));
      return `#${r} ${cleanCopyText(s.player_name)} (${pts.toLocaleString()} Pts)`;
    });

  const isEs = String(lang || 'en').toLowerCase() === 'es';
  const text = topThree.length > 0
    ? (isEs
      ? `Clasificacion en vivo de ${title}: ${topThree.join(' | ')}`
      : `Live Standings For ${title}: ${topThree.join(' | ')}`)
    : (isEs
      ? `Consulta la clasificacion y reglas de ${title} en Club Commander.`
      : `Check Out Standings And Rules For ${title} On Club Commander.`);

  return { title, text, url };
}

export const LEAGUE_UI_ES = Object.freeze({
  'Back': 'Volver',
  'League Details': 'Detalles De La Liga',
  'League Not Found': 'Liga No Encontrada',
  'All Leagues': 'Todas Las Ligas',
  'Players': 'Jugadores',
  'Events': 'Eventos',
  'Your Position': 'Tu Posicion',
  'Points': 'Puntos',
  'Projected Stack': 'Stack Proyectado',
  'Presented By': 'Presentado Por',
  'Join League': 'Unirse A La Liga',
  'You Joined The League': 'Te Uniste A La Liga',
  'Share Standings': 'Compartir Clasificacion',
  'Link Copied': 'Enlace Copiado',
  'My Season': 'Mi Temporada',
  'Standings': 'Clasificacion',
  'Awards': 'Premios',
  'Rules': 'Reglas',
  'Qualified': 'Clasificados',
  'Cut Line': 'Linea De Corte',
  'Championship Cut Line': 'Linea De Corte Al Campeonato',
  'Clinched': 'Asegurado',
  'Sign In To See Standings': 'Inicia Sesion Para Ver La Clasificacion',
  'Sign In': 'Iniciar Sesion',
  'Standings Are Not Available For This League': 'La Clasificacion No Esta Disponible Para Esta Liga',
  'Standings Could Not Load': 'No Se Pudo Cargar La Clasificacion',
  'No Standings Yet': 'Aun No Hay Clasificacion',
  'Upcoming Events': 'Proximos Eventos',
  'Completed Events': 'Eventos Completados',
  'No Events Scheduled': 'No Hay Eventos Programados',
  'Live': 'En Vivo',
  'Completed': 'Completado',
  'Upcoming': 'Proximo',
  'Season Secondary Awards': 'Premios Secundarios De La Temporada',
  'No Secondary Awards Yet': 'Aun No Hay Premios Secundarios',
  'Team Standings': 'Clasificacion Por Equipos',
  'Hall Of Fame': 'Salon De La Fama',
  'Scoring Formula': 'Formula De Puntuacion',
  'Game Variant': 'Variante De Juego',
  'Schedule Cadence': 'Frecuencia De Juego',
  'Bonus Points': 'Puntos De Bonificacion',
  'Attendance Points': 'Puntos Por Asistencia',
  'Knockout Bonus': 'Bono Por Eliminacion',
  'Final Table Bonus': 'Bono De Mesa Final',
  'In-The-Money Bonus': 'Bono En Premios (ITM)',
  'Early-Bird Bonus': 'Bono Por Puntualidad',
  'Points Leader Bounty': 'Bounty Al Lider De Puntos',
  'Season Rules & Eligibility': 'Reglas De Temporada Y Elegibilidad',
  'Best-N Event Cap': 'Limite De Mejores Eventos',
  'Drop Lowest Weeks': 'Descarte De Semanas Bajas',
  'Min Events To Qualify': 'Minimo De Eventos Para Clasificar',
  'Min Field Size': 'Minimo De Jugadores',
  'Min Qualifying Buy-In': 'Buy-In Minimo Clasificatorio',
  'Qualifying Events': 'Eventos Clasificatorios',
  'Regional Circuit & Multi-Stage Rules': 'Circuito Regional Y Reglas De Etapas',
  'Regional Circuit Qualifier': 'Clasificatorio De Circuito Regional',
  'View Regional Circuit': 'Ver Circuito Regional',
  'Multi-Stage Playoff': 'Eliminatoria Multi-Etapa',
  'Multi-Flight Day Rule': 'Regla De Multiples Vuelos Por Dia',
  'Best Flight Per Day Counts': 'Cuenta El Mejor Vuelo Del Dia',
  'Daily Cash Hours Cap': 'Tope Diario De Horas En Cash',
  'Placement Points Table': 'Tabla De Puntos Por Posicion',
  'Tiebreaker Priority Order': 'Orden De Desempate',
  'Prize Pool & Payout Ladder': 'Pozo De Premios Y Pagos',
  'Funding Source': 'Fuente Del Pozo',
  'Accrued Prize Pool': 'Pozo Acumulado',
  'Guaranteed Prize Pool': 'Pozo Garantizado',
  'Projected Season Payouts': 'Pagos Proyectados De Temporada',
  'Championship Final': 'Final De Campeonato',
  'Event Name': 'Nombre Del Evento',
  'Qualification Rule': 'Regla De Clasificacion',
  'Starting Stack Formula': 'Formula De Stack Inicial',
  'Deal / Chop & Re-Entry Rules': 'Reglas De Pacto Y Reentrada',
  'Deal / Chop Points': 'Puntos En Pacto / Chop',
  'Re-Entry Policy': 'Politica De Reentrada',
  'What You Need': 'Lo Que Necesitas',
  'Rank': 'Rango',
  'Wins': 'Victorias',
  'Not Yet Ranked': 'Sin Rango Aun',
  'Chance To Make The Final': 'Probabilidad De Llegar A La Final',
  'Chance To Win The Season': 'Probabilidad De Ganar La Temporada',
  'Rank History': 'Historial De Rango',
  'Did Not Play': 'No Jugo',
  'Rivals': 'Rivales',
  'Badges': 'Insignias',
  'Question My Points': 'Consultar Mis Puntos',
  'Retry': 'Reintentar',
  'My Path To Clinch': 'Mi Camino Para Clasificar',
  'Add Schedule To Calendar': 'Agregar Calendario',
  'Season Wrapped Card': 'Tarjeta De Temporada',
  'Notification Preferences': 'Preferencias De Notificacion',
  'Team Captain Roster Request': 'Solicitud De Plantilla Del Capitan',
  'Search Standings': 'Buscar En Clasificacion',
  'Live As-It-Stands': 'En Vivo Proyectado',
  'Previous': 'Anterior',
  'Next': 'Siguiente',
  'Download Standings CSV': 'Descargar Clasificacion CSV',
  'Biggest Movers & Bubble Watch': 'Mayores Ascensos Y Zona De Corte',
  'All-Time Career Leaders': 'Lideres Historicos De Carrera',
  'All-Time Venue Leaders': 'Lideres Historicos Del Club',
});

/**
 * Translate a Title Case UI label to Espanol when lang === 'es', falling back
 * cleanly to the original English string.
 */
export function translateLeagueUi(label, lang = 'en') {
  const text = safeText(label, '');
  if (String(lang || 'en').toLowerCase() !== 'es') return text;
  return LEAGUE_UI_ES[text] || text;
}

// ---------------------------------------------------------------------------
// Phase 6 Ecosystem Helpers (2026-12-15):
//   - Interactive Path To Clinch calculator
//   - Calendar .ics subscription URL builder
//   - Division, Milestone Badge, and Dispute Status formatters (EN / ES)
// ---------------------------------------------------------------------------

/**
 * Compute an actionable "Path To Clinch" summary and scenario list for a player.
 */
export function computePathToClinch(board = null, myRow = null, cfgInput = null) {
  const cfg = cfgInput?.formula ? cfgInput : parseScoringConfig(cfgInput ?? board?.league?.scoring_system);
  const standings = Array.isArray(board)
    ? board
    : (Array.isArray(board?.standings) ? board.standings : []);
  const summaryObj = board && !Array.isArray(board) && typeof board.summary === 'object' ? board.summary : null;

  const explicitRemaining = board && !Array.isArray(board)
    ? (board.events_remaining ?? summaryObj?.events_remaining)
    : undefined;
  let eventsRemaining = 0;
  if (explicitRemaining !== undefined && explicitRemaining !== null && Number.isFinite(Number(explicitRemaining))) {
    eventsRemaining = Math.max(0, Math.trunc(Number(explicitRemaining)));
  } else if (Array.isArray(board?.upcomingEvents)) {
    eventsRemaining = board.upcomingEvents.length;
  } else if (Array.isArray(board?.upcoming)) {
    eventsRemaining = board.upcoming.length;
  } else if (cfg.planned_events > 0) {
    const completed = Math.max(
      0,
      Math.trunc(toSafeNumber(summaryObj?.total_events ?? board?.completed_events, 0))
    );
    eventsRemaining = Math.max(0, cfg.planned_events - completed);
  }

  let cutLinePoints = null;
  const rawCut = summaryObj?.cut_line_points ?? board?.cut_line_points;
  if (rawCut !== undefined && rawCut !== null && Number.isFinite(Number(rawCut)) && Number(rawCut) > 0) {
    cutLinePoints = Number(rawCut);
  } else if (cfg.championship_enabled && standings.length > 0) {
    if (cfg.championship_qualify_mode === 'min_points' && cfg.championship_min_points > 0) {
      cutLinePoints = cfg.championship_min_points;
    } else {
      const cutIdx = Math.min(standings.length - 1, Math.max(0, (cfg.championship_qualify_count || 18) - 1));
      const cutRow = standings[cutIdx];
      if (cutRow && Number.isFinite(Number(cutRow.points))) {
        cutLinePoints = Number(cutRow.points);
      }
    }
  }

  if (!myRow || typeof myRow !== 'object') {
    return {
      status: 'open',
      pointsGap: 0,
      eventsRemaining,
      summary: eventsRemaining > 0
        ? `Season Race Is Open With ${eventsRemaining} Remaining ${eventsRemaining === 1 ? 'Event' : 'Events'}`
        : 'Season Race Is Open',
      scenarios: ['Play Upcoming League Events To Build Your Leaderboard Points'],
    };
  }

  const myPoints = Math.max(0, toSafeNumber(myRow.points, 0));
  const myEventsPlayed = Math.max(0, Math.trunc(toSafeNumber(myRow.events_played, 0)));
  const minEventsNeeded = cfg.min_events_to_qualify > myEventsPlayed
    ? cfg.min_events_to_qualify - myEventsPlayed
    : 0;

  if (myRow.clinched) {
    return {
      status: 'clinched',
      pointsGap: 0,
      eventsRemaining,
      summary: 'Championship Seat Clinched',
      scenarios: [
        'Your Championship Qualification Is Locked In',
        'Every Additional Point Strengthens Your Starting Stack',
      ],
    };
  }

  const explicitGap = toSafeNumber(myRow.points_from_cut, NaN);
  const computedGap = Number.isFinite(explicitGap) && explicitGap > 0
    ? Math.ceil(explicitGap)
    : (cutLinePoints !== null && cutLinePoints > myPoints ? Math.ceil(cutLinePoints - myPoints) : 0);

  if (myRow.qualified && computedGap === 0 && minEventsNeeded === 0) {
    const cushion = cutLinePoints !== null ? Math.max(0, Math.round(myPoints - cutLinePoints)) : 0;
    const scenarios = [];
    if (cushion > 0 && eventsRemaining > 0) {
      scenarios.push(`Hold Your +${cushion.toLocaleString()} Pts Cushion Across ${eventsRemaining} Remaining ${eventsRemaining === 1 ? 'Event' : 'Events'}`);
    } else if (cushion > 0) {
      scenarios.push(`Currently +${cushion.toLocaleString()} Pts Above The Cut Line`);
    } else {
      scenarios.push('One More Cash Or Attendance Finish Locks In Your Cushion');
    }
    if (cfg.championship_enabled) {
      scenarios.push('Higher Finish Positions Boost Your Championship Starting Chips');
    }
    return {
      status: 'qualified',
      pointsGap: 0,
      eventsRemaining,
      summary: cushion > 0
        ? `Inside The Cut Line (+${cushion.toLocaleString()} Pts Cushion)`
        : 'Inside The Championship Cut Line',
      scenarios,
    };
  }

  if (computedGap > 0 || minEventsNeeded > 0) {
    const scenarios = [];
    const participation = Math.max(0, toSafeNumber(cfg.participation, 10));
    const placeRows = Array.isArray(cfg.points_by_place) ? cfg.points_by_place : [];

    if (computedGap > 0) {
      // Find lowest place in points_by_place that covers the gap in a single event
      const singleCover = [...placeRows]
        .reverse()
        .find((row) => (Number(row.points) || 0) + participation >= computedGap);
      if (singleCover) {
        scenarios.push(`One Top-${singleCover.place} Finish Covers The ${computedGap.toLocaleString()} Pts Gap`);
      } else if (placeRows.length > 0) {
        const topPts = (Number(placeRows[0]?.points) || 100) + participation;
        const winsNeeded = Math.max(1, Math.ceil(computedGap / Math.max(1, topPts)));
        scenarios.push(`Target ${winsNeeded} Deep Final-Table ${winsNeeded === 1 ? 'Run' : 'Runs'} To Close The Gap`);
      }

      if (eventsRemaining >= 2) {
        const perEventNeeded = Math.ceil(computedGap / Math.min(eventsRemaining, 2));
        const twoEventCover = [...placeRows]
          .reverse()
          .find((row) => (Number(row.points) || 0) + participation >= perEventNeeded);
        if (twoEventCover) {
          scenarios.push(`Two Top-${twoEventCover.place} Finishes Average ${perEventNeeded.toLocaleString()} Pts Per Event`);
        } else {
          scenarios.push(`Average ${Math.ceil(computedGap / eventsRemaining).toLocaleString()} Pts Across ${eventsRemaining} Remaining Events`);
        }
      }
    }

    if (minEventsNeeded > 0) {
      scenarios.push(`Play ${minEventsNeeded} More ${minEventsNeeded === 1 ? 'Event' : 'Events'} To Meet The ${cfg.min_events_to_qualify}-Event Minimum`);
    }

    const summary = computedGap > 0 && eventsRemaining > 0
      ? `Need ${computedGap.toLocaleString()} Pts Across ${eventsRemaining} Remaining ${eventsRemaining === 1 ? 'Event' : 'Events'}`
      : computedGap > 0
        ? `Need ${computedGap.toLocaleString()} Pts To Reach The Cut Line`
        : `Need ${minEventsNeeded} More ${minEventsNeeded === 1 ? 'Event' : 'Events'} To Qualify`;

    return {
      status: 'chasing',
      pointsGap: computedGap,
      eventsRemaining,
      summary,
      scenarios: scenarios.length > 0 ? scenarios : ['Earn Points In Remaining Events To Cross The Cut Line'],
    };
  }

  return {
    status: 'open',
    pointsGap: 0,
    eventsRemaining,
    summary: eventsRemaining > 0
      ? `Season Race Open With ${eventsRemaining} Remaining ${eventsRemaining === 1 ? 'Event' : 'Events'}`
      : 'Season Race Is Open',
    scenarios: ['Keep Playing Upcoming Events To Climb The Leaderboard'],
  };
}

/**
 * Shorten a full personal name to "First L." for public URLs and OG cards.
 * Single-word handles pass through unchanged; already-shortened names stay idempotent.
 */
export function shortenPublicName(name) {
  const cleaned = safeText(name, '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (!cleaned) return '';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  const lastToken = parts[parts.length - 1].replace(/\.+$/, '');
  if (!lastToken) return parts[0];
  return `${parts[0]} ${lastToken.charAt(0).toUpperCase()}.`;
}

/**
 * Resolve a league's venue_id across direct venue_id, summary.venue_id, and
 * legacy `venues: [id]` arrays when `venue_id` is null.
 */
export function resolveLeagueVenueId(league, summary = null) {
  const direct = league?.venue_id ?? summary?.venue_id;
  if (direct !== null && direct !== undefined && String(direct).trim() !== '') {
    const str = String(direct).trim();
    const num = Number(str);
    if (!Number.isFinite(num) || num > 0) {
      return str;
    }
  }
  if (Array.isArray(league?.venues)) {
    const found = league.venues.find((v) => Number.isFinite(Number(v)) && Number(v) > 0);
    if (found !== undefined && found !== null) return String(found).trim();
  }
  return '';
}

/**
 * Build the same-origin Commander public calendar (.ics) subscription URL for a league.
 */
export function buildLeagueCalendarUrl(leagueId) {
  const id = safeText(leagueId, '').trim();
  if (!id) return '';
  return `/api/commander/public/league-calendar?league_id=${encodeURIComponent(id)}`;
}

/**
 * Format a league division or wildcard tier label in English or Espanol.
 * Returns '' for empty or default 'open' divisions so non-division leagues do not show bogus pills.
 */
export function formatDivisionLabel(division, lang = 'en') {
  const key = safeText(division, '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (!key || key === 'open') return '';
  const isEs = String(lang || 'en').toLowerCase() === 'es';
  if (key === 'championship' || key === 'gold' || key === 'premier' || key === 'division_a' || key === 'a') {
    return isEs ? 'Campeonato' : 'Championship';
  }
  if (key === 'silver' || key === 'division_b' || key === 'b') {
    return isEs ? 'Plata' : 'Silver';
  }
  if (key === 'wildcard' || key === 'wild_card' || key === 'play_in' || key === 'playin') {
    return isEs ? 'Comodin' : 'Wildcard';
  }
  return key
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Derive non-PII milestone badges from a player standing row (EN / ES).
 */
export function formatMilestoneBadges(row, lang = 'en') {
  if (!row || typeof row !== 'object') return [];
  const isEs = String(lang || 'en').toLowerCase() === 'es';
  const out = [];
  const seen = new Set();
  const pushBadge = (label) => {
    const clean = cleanCopyText(label, '');
    if (!clean || clean.includes('$')) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  if (row.defending_champion || row.is_defending_champion) {
    pushBadge(isEs ? 'Campeon Defensor' : 'Defending Champ');
  }
  if (toSafeNumber(row.streak_weeks, 0) >= 3) {
    pushBadge(isEs ? 'Hombre De Hierro' : 'Ironman');
  }
  if (toSafeNumber(row.final_tables, 0) >= 3) {
    pushBadge(isEs ? 'Maquina De Mesa Final' : 'Final Table Machine');
  }
  if (toSafeNumber(row.knockouts, 0) >= 5) {
    pushBadge(isEs ? 'Cazador De Bounties' : 'Bounty Hunter');
  }

  if (Array.isArray(row.badges)) {
    for (const b of row.badges) {
      if (typeof b === 'string') {
        pushBadge(b);
      } else if (b && typeof b === 'object' && typeof b.label === 'string') {
        pushBadge(b.label);
      }
    }
  }

  return out;
}

/**
 * Format a dispute resolution status in clean Title Case (EN / ES).
 */
export function formatDisputeStatus(status, lang = 'en') {
  const key = safeText(status, '').toLowerCase().trim();
  const isEs = String(lang || 'en').toLowerCase() === 'es';
  if (key === 'reviewing' || key === 'in_review' || key === 'under_review') {
    return isEs ? 'En Revision' : 'Reviewing';
  }
  if (key === 'resolved' || key === 'answered') {
    return isEs ? 'Resuelto' : 'Resolved';
  }
  if (key === 'dismissed' || key === 'closed') {
    return isEs ? 'Desestimado' : 'Dismissed';
  }
  return isEs ? 'Abierto' : 'Open';
}

// ---------------------------------------------------------------------------
// Phase 7 Career Leaderboard, Public CSV Export & Bubble Watch Helpers
// ---------------------------------------------------------------------------

/**
 * Build the same-origin Commander public standings CSV download URL for a league.
 */
export function buildLeagueCsvDownloadUrl(leagueId) {
  const id = safeText(leagueId, '').trim();
  if (!id) return '';
  return `/api/commander/public/league-standings?league_id=${encodeURIComponent(id)}&format=csv`;
}

/**
 * Build the same-origin Commander public venue all-time career leaderboard URL.
 */
export function buildVenueCareerLeaderboardUrl(venueId, limit = 25) {
  const id = safeText(venueId, '').trim();
  if (!id) return '';
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(toSafeNumber(limit, 25)) || 25));
  return `/api/commander/public/league-career?venue_id=${encodeURIComponent(id)}&limit=${encodeURIComponent(safeLimit)}`;
}

/**
 * Safely normalize the venue all-time career leaderboard payload.
 */
export function normalizeCareerLeaders(payload) {
  const unwrapped = payload && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      && !Array.isArray(payload.leaders) && !Array.isArray(payload.leaderboard)
      ? payload.data
      : payload)
    : null;

  const seasonsCounted = Math.max(0, Math.trunc(toSafeNumber(unwrapped?.seasons_counted, 0)));
  const rawLeaders = Array.isArray(payload)
    ? payload
    : (Array.isArray(unwrapped?.leaders)
      ? unwrapped.leaders
      : (Array.isArray(unwrapped?.leaderboard) ? unwrapped.leaderboard : []));

  const leaders = [];
  for (let i = 0; i < rawLeaders.length; i++) {
    const row = rawLeaders[i];
    if (!row || typeof row !== 'object') continue;
    const playerName = safeText(row.player_name ?? row.name, '').trim();
    if (!playerName) continue;
    leaders.push({
      rank: toPositiveIntOrNull(row.rank) ?? (leaders.length + 1),
      player_name: playerName,
      titles: Math.max(0, Math.trunc(toSafeNumber(row.titles ?? row.championship_titles, 0))),
      lifetime_points: Math.max(0, Math.round(toSafeNumber(row.lifetime_points ?? row.career_points ?? row.points, 0))),
      career_wins: Math.max(0, Math.trunc(toSafeNumber(row.career_wins ?? row.wins, 0))),
      career_final_tables: Math.max(0, Math.trunc(toSafeNumber(row.career_final_tables ?? row.final_tables, 0))),
      best_season_points: Math.max(0, Math.round(toSafeNumber(row.best_season_points, 0))),
    });
  }

  return {
    seasons_counted: seasonsCounted,
    leaders,
  };
}

/**
 * Safely normalize the public-standings bubble_watch payload.
 */
export function normalizeBubbleWatch(payload) {
  const empty = {
    leader: null,
    top_climbers: [],
    newly_clinched: [],
    bubble_players: [],
  };
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return empty;

  const src = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
    && !payload.leader && !payload.top_climbers && !payload.biggest_climbers
    && !payload.newly_clinched && !payload.bubble_players && !payload.bubble_watch
    ? payload.data
    : payload;

  let leader = null;
  if (src.leader && typeof src.leader === 'object') {
    const leaderName = safeText(src.leader.player_name ?? src.leader.name, '').trim();
    if (leaderName) {
      leader = {
        player_name: leaderName,
        rank: toPositiveIntOrNull(src.leader.rank) ?? 1,
        points: Math.max(0, Math.round(toSafeNumber(src.leader.points, 0))),
        events_played: Math.max(0, Math.trunc(toSafeNumber(src.leader.events_played, 0))),
        wins: Math.max(0, Math.trunc(toSafeNumber(src.leader.wins, 0))),
      };
    }
  }

  const rawClimbers = Array.isArray(src.top_climbers)
    ? src.top_climbers
    : (Array.isArray(src.biggest_climbers) ? src.biggest_climbers : []);
  const topClimbers = rawClimbers
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const playerName = safeText(item.player_name ?? item.name, '').trim();
      if (!playerName) return null;
      return {
        player_name: playerName,
        rank: toPositiveIntOrNull(item.rank),
        rank_delta: Math.trunc(toSafeNumber(item.rank_delta ?? item.delta, 0)),
        points: Math.max(0, Math.round(toSafeNumber(item.points, 0))),
      };
    })
    .filter(Boolean);

  const newlyClinched = (Array.isArray(src.newly_clinched) ? src.newly_clinched : [])
    .map((item) => {
      if (typeof item === 'string') {
        const name = item.trim();
        return name ? { player_name: name, rank: null, points: 0 } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const playerName = safeText(item.player_name ?? item.name, '').trim();
      if (!playerName) return null;
      return {
        player_name: playerName,
        rank: toPositiveIntOrNull(item.rank),
        points: Math.max(0, Math.round(toSafeNumber(item.points, 0))),
      };
    })
    .filter(Boolean);

  const rawBubble = Array.isArray(src.bubble_players)
    ? src.bubble_players
    : (Array.isArray(src.bubble_watch) ? src.bubble_watch : []);
  const bubblePlayers = rawBubble
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const playerName = safeText(item.player_name ?? item.name, '').trim();
      if (!playerName) return null;
      const rawGap = item.points_from_cut ?? item.gap_to_cut ?? item.gap ?? item.points_to_cut;
      const positionVsCut = safeText(item.position_vs_cut, '').trim().toLowerCase();
      let pointsFromCut = rawGap === null || rawGap === undefined || rawGap === ''
        ? null
        : Math.round(toSafeNumber(rawGap, 0));
      if (pointsFromCut !== null && pointsFromCut > 0 && (positionVsCut === 'above' || positionVsCut === 'above_cut' || positionVsCut === 'in' || positionVsCut === 'safe')) {
        pointsFromCut = -pointsFromCut;
      } else if (pointsFromCut !== null && pointsFromCut < 0 && (positionVsCut === 'below' || positionVsCut === 'below_cut' || positionVsCut === 'out' || positionVsCut === 'behind')) {
        pointsFromCut = Math.abs(pointsFromCut);
      }
      return {
        player_name: playerName,
        rank: toPositiveIntOrNull(item.rank),
        points: Math.max(0, Math.round(toSafeNumber(item.points, 0))),
        points_from_cut: pointsFromCut,
        position_vs_cut: positionVsCut || null,
        qualified: Boolean(item.qualified || positionVsCut === 'above' || positionVsCut === 'above_cut'),
        clinched: Boolean(item.clinched),
      };
    })
    .filter(Boolean);

  return {
    leader,
    top_climbers: topClimbers,
    newly_clinched: newlyClinched,
    bubble_players: bubblePlayers,
  };
}
