/**
 * TRAINING LOBBY FILTER, SORT & METADATA ENGINE
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure, deterministic filtering, sorting, grouping, and metadata resolution
 * for all 107 games in TRAINING_LIBRARY, powering the Poker Arena-style
 * Training Games lobby without mutating canonical catalog records.
 */

import { lobbyName, lobbyFocus, lobbyLabel } from './trainingLobbyPortuguese.mjs';
export { lobbyName, lobbyFocus, lobbyLabel };
import { isFixedFlopGame } from './pioV31GameIds.mjs';
import { resolvePresetForGame, VARIANT_METADATA } from './trainingPresets.mjs';

import { reviewedGameId, trainingTruthClassificationForGame } from './trainingReviewCoverage.mjs';

// This is a catalog check only. The server still validates each delivered question.
export function canStartTrainingGame(game) {
  return reviewedGameId(game?.id);
}

export function reviewedFirst(items) {
  return [...items].sort((a, b) => Number(canStartTrainingGame(b.game)) - Number(canStartTrainingGame(a.game)));
}

export const LOBBY_GROUPS = Object.freeze({
  ALL: Object.freeze({ id: 'ALL', label: 'All Games', categories: ['MTT', 'CASH', 'SPINS', 'ADVANCED', 'PSYCHOLOGY'] }),
  DRILLS: Object.freeze({ id: 'DRILLS', label: 'Game Drills', categories: ['MTT', 'CASH', 'SPINS'] }),
  LABS: Object.freeze({ id: 'LABS', label: 'Strategy Labs', categories: ['ADVANCED', 'PSYCHOLOGY'] }),
});

export const LOBBY_CATEGORY_META = Object.freeze({
  MTT: Object.freeze({ id: 'MTT', label: 'Tournaments', shortLabel: 'Tournaments', group: 'DRILLS', ledTone: 'cobalt' }),
  CASH: Object.freeze({ id: 'CASH', label: 'Cash Games', shortLabel: 'Cash', group: 'DRILLS', ledTone: 'emerald' }),
  SPINS: Object.freeze({ id: 'SPINS', label: 'Spins & SNGs', shortLabel: 'Spins', group: 'DRILLS', ledTone: 'ice' }),
  ADVANCED: Object.freeze({ id: 'ADVANCED', label: 'Poker Strategy', shortLabel: 'Strategy', group: 'LABS', ledTone: 'ice' }),
  PSYCHOLOGY: Object.freeze({ id: 'PSYCHOLOGY', label: 'Mental Game', shortLabel: 'Mental Game', group: 'LABS', ledTone: 'steel' }),
});

export const LOBBY_CATEGORY_ORDER = Object.freeze(['CASH', 'MTT', 'SPINS', 'ADVANCED', 'PSYCHOLOGY']);

/**
 * Curated EV-impact & spot-frequency priority across all 107 games.
 * Replaces raw catalog creation order (mtt-001, mtt-002, ...) so the highest-value,
 * most practical everyday winning poker drills appear first globally and inside
 * every category shelf.
 */
export const CURATED_VALUE_ORDER = Object.freeze([
  // Top Cross-Format Essentials (highest real-table EV impact)
  'cash-001', 'cash-002', 'mtt-001', 'cash-007', 'mtt-018', 'mtt-002',
  'cash-003', 'mtt-003', 'cash-006', 'mtt-017', 'cash-005', 'psy-001',
  // Cash Games — ranked by real win-rate impact
  'cash-018', 'cash-004', 'cash-012', 'cash-022', 'cash-014', 'cash-024',
  'cash-016', 'cash-008', 'cash-015', 'cash-023', 'cash-013', 'cash-011',
  'cash-009', 'cash-017', 'cash-020', 'cash-021', 'cash-019', 'cash-010', 'cash-025',
  // Tournaments (MTT) — ranked by ROI & spot frequency
  'mtt-008', 'mtt-004', 'mtt-005', 'mtt-012', 'mtt-007', 'mtt-009',
  'mtt-010', 'mtt-011', 'final-table-sim', 'mtt-014', 'mtt-015', 'mtt-021',
  'mtt-024', 'mtt-013', 'mtt-006', 'mtt-020', 'mtt-016', 'mtt-019',
  'tournament-prep', 'mtt-023', 'mtt-022', 'mtt-025',
  // Spins & SNGs — ranked by 3-max & HU endgame EV
  'spins-001', 'spins-004', 'spins-003', 'spins-005', 'spins-008',
  'spins-009', 'spins-006', 'spins-007', 'spins-002', 'spins-010',
  // Poker Strategy (Advanced) — ranked by practical solver leverage
  'adv-011', 'adv-013', 'adv-008', 'adv-012', 'adv-004', 'adv-014',
  'adv-002', 'adv-006', 'adv-009', 'adv-015', 'adv-016', 'bluff-catcher',
  'adv-010', 'adv-017', 'adv-001', 'adv-005', 'hand-lab', 'quiz-gauntlet',
  'mixed-strategy-lab', 'study-group', 'adv-003', 'adv-007', 'adv-018',
  'adv-019', 'adv-020',
  // Mental Game (Psychology) — ranked by bankroll-saving impact
  'psy-014', 'psy-003', 'psy-007', 'psy-006', 'psy-005', 'psy-019',
  'psy-004', 'psy-009', 'psy-016', 'psy-008', 'psy-015', 'psy-010',
  'psy-011', 'psy-012', 'psy-002', 'psy-018', 'psy-013', 'psy-017', 'psy-020',
]);

const VALUE_RANK_INDEX = new Map(CURATED_VALUE_ORDER.map((id, idx) => [id, idx]));

export function getCuratedGameValueRank(gameId) {
  const rank = VALUE_RANK_INDEX.get(gameId);
  return rank !== undefined ? rank : CURATED_VALUE_ORDER.length + 100;
}

export const QUICK_FILTER_PILLS = Object.freeze([
  { id: 'ALL', label: 'All' },
  { id: 'FOR_YOU', label: 'For You' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'BEGINNER', label: 'Beginner' },
  { id: 'PRO', label: 'Advanced' },
]);

export const DEFAULT_LOBBY_FILTERS = Object.freeze({
  group: 'ALL',
  category: 'ALL',
  favoritesOnly: false,
  quickFilter: 'ALL',
  difficultyTier: 'ALL',
  styleTag: 'ALL',
  statusFilter: 'ALL',
  accessFilter: 'ALL',
  answerSource: 'ALL',
  truthClassification: 'ALL',
  variant: 'ALL',
  query: '',
  sortKey: 'recommended',
  sortDir: 'asc',
});

const FORMAT_BADGE_LABEL = Object.freeze({
  cash: '6-Max',
  mtt: 'MTT',
  spins: '3-Max',
  hu: 'Heads-Up',
  '9max': '9-Max',
});

const STYLE_LABELS = Object.freeze({
  gto: 'GTO',
  math: 'Math',
  exploitative: 'Exploit',
});

// Players type poker terms with or without spaces, apostrophes and hyphens.
function searchWords(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\bthree[\s-]*bets?\b/g, '3bet')
    .replace(/\b([3-5])[\s-]*bets?\b/g, '$1bet')
    .replace(/\bsit[\s-]+(?:and[\s-]+|n[\s-]+|&[\s-]+)?go(?:s|es)?\b/g, 'sng')
    .match(/[a-z0-9]+/g) || [];
}

/**
 * Enrich a canonical TRAINING_LIBRARY game entry with deterministic Arena-row
 * telemetry derived from its real fields + resolvePresetForGame().
 */
export function buildLobbyGameMeta(game) {
  if (!game) return null;
  const preset = resolvePresetForGame(game);
  const category = game.category || 'MTT';
  const catMeta = LOBBY_CATEGORY_META[category] || LOBBY_CATEGORY_META.MTT;
  const difficulty = Math.max(1, Math.min(5, Number(game.difficulty) || 2));
  const isCounting = game.id === 'adv-013';
  const stackBb = game.isCatalogExercise || category === 'PSYCHOLOGY' || isCounting || ['adv-002', 'adv-006'].includes(game.id) ? null : preset?.stackDepthBb ?? null;
  const tags = Array.isArray(game.tags) ? game.tags : [];

  const styleTokens = tags
    .map((tag) => STYLE_LABELS[String(tag).toLowerCase()])
    .filter(Boolean);
  const styleLabel = styleTokens.length > 0
    ? styleTokens.slice(0, 2).join(' · ')
    : category === 'PSYCHOLOGY'
      ? 'Mental'
      : 'Core';

  const formatShort = FORMAT_BADGE_LABEL[preset?.format] || catMeta.shortLabel;
  const stackLabel = stackBb ? `${stackBb}BB` : '';
  const plaqueLabel = game.isCatalogExercise ? (game.vipOnly ? 'VIP · Poker Math' : 'Poker Math') : game.id === 'adv-002' ? 'Suit Comparison' : game.id === 'adv-006' ? 'Pot Math' : isCounting ? 'Card Removal' : game.vipOnly
    ? `VIP · Lvl ${difficulty}`
    : category === 'PSYCHOLOGY'
      ? 'Mental Game'
      : [stackLabel, formatShort].filter(Boolean).join(' · ') || catMeta.shortLabel;

  const difficultyTier =
    difficulty <= 2 ? 'BEGINNER'
      : difficulty === 3 ? 'INTERMEDIATE'
        : difficulty === 4 ? 'ADVANCED'
          : 'BOSS';

  const variantShort = VARIANT_METADATA[preset?.variant]?.shortLabel || 'NLH';

  const words = searchWords([
    game.id,
    game.name,
    game.exerciseTitle,
    game.focus,
    catMeta.label,
    catMeta.shortLabel,
    plaqueLabel,
    styleLabel,
    VARIANT_METADATA[preset?.variant]?.label,
    variantShort,
    game.isCatalogExercise ? (game.id === 'cash-005' ? 'omaha plo4' : '') : preset?.variant.startsWith('plo') ? 'omaha plo4 plo5 plo6 plo8 5-card five-card 6-card six-card hi-lo' : '',
    ...tags,
    game.vipOnly ? 'vip boss level 10' : 'free',
    `level ${difficulty}`,
    `lvl ${difficulty}`,
  ]
    .filter(Boolean)
    .join(' '));

  const truthClassification = trainingTruthClassificationForGame(game.id);

  return {
    id: game.id,
    category,
    group: catMeta.group,
    categoryLabel: catMeta.label,
    categoryShort: catMeta.shortLabel,
    ledTone: game.vipOnly ? 'crimson' : catMeta.ledTone,
    difficulty,
    difficultyTier,
    stackBb,
    tags,
    styleLabel,
    plaqueLabel,
    variantShort,
    preset,
    truthClassification,
    vipOnly: Boolean(game.vipOnly),
    searchWords: words,
  };
}

/**
 * Count active filters inside the slide-up Filters drawer (excluding primary
 * group/category/favorites toggles already visible on the main deck).
 */
export function countAdvancedFilters(filters) {
  let count = 0;
  if (filters.quickFilter && filters.quickFilter !== 'ALL') count += 1;
  if (filters.difficultyTier && filters.difficultyTier !== 'ALL') count += 1;
  if (filters.styleTag && filters.styleTag !== 'ALL') count += 1;
  if (filters.statusFilter && filters.statusFilter !== 'ALL') count += 1;
  if (filters.accessFilter && filters.accessFilter !== 'ALL') count += 1;
  if (filters.answerSource && filters.answerSource !== 'ALL') count += 1;
  if (filters.truthClassification && filters.truthClassification !== 'ALL') count += 1;
  if (filters.variant && filters.variant !== 'ALL') count += 1;
  if (filters.sortKey && filters.sortKey !== 'recommended') count += 1;
  return count;
}

/**
 * Determine whether a game qualifies for the "For You" quick filter.
 */
export function isRecommendedForPlayer(game, meta, ctx = {}) {
  if (!game) return false;
  if (ctx.recommendedGameId && game.id === ctx.recommendedGameId) return true;
  if (ctx.leakGameId && game.id === ctx.leakGameId) return true;
  const progress = Number(ctx.getProgress?.(game.id) ?? 0);
  if (progress > 0 && progress < 100) return true;
  // Starter essentials when a player has no active recommendation or leak yet
  if (!ctx.recommendedGameId && !ctx.leakGameId) {
    return meta.difficulty <= 2 && !meta.vipOnly;
  }
  return false;
}

/**
 * Filter and sort the canonical TRAINING_LIBRARY according to all lobby controls.
 */
export function filterAndSortTrainingGames(library, filters, ctx = {}) {
  const f = { ...DEFAULT_LOBBY_FILTERS, ...(filters || {}) };
  const query = String(f.query || '').trim().toLowerCase();
  const queryTerms = searchWords(query);
  const favoriteSet = ctx.favoriteIds instanceof Set ? ctx.favoriteIds : new Set(ctx.favoriteIds || []);
  const getProgress = typeof ctx.getProgress === 'function' ? ctx.getProgress : () => 0;

  const groupCategories = LOBBY_GROUPS[f.group]?.categories || LOBBY_GROUPS.ALL.categories;

  const enriched = [];
  for (let index = 0; index < library.length; index += 1) {
    const game = library[index];
    const meta = ctx.metaMap?.get(game.id) || buildLobbyGameMeta(game);
    const progress = Math.max(0, Math.min(100, Number(getProgress(game.id)) || 0));
    const isFavorite = favoriteSet.has(game.id);
    const isRecommended = Boolean(
      (ctx.recommendedGameId && game.id === ctx.recommendedGameId)
      || (ctx.leakGameId && game.id === ctx.leakGameId)
    );
    const isLeakTarget = Boolean(ctx.leakGameId && game.id === ctx.leakGameId);

    if (f.group !== 'ALL' && !groupCategories.includes(meta.category)) continue;
    if (f.category !== 'ALL' && meta.category !== f.category) continue;
    if (f.favoritesOnly && !isFavorite) continue;

    if (f.quickFilter === 'FOR_YOU' && !isRecommendedForPlayer(game, meta, ctx)) continue;
    if (f.quickFilter === 'IN_PROGRESS' && !(progress > 0 && progress < 100)) continue;
    if (f.quickFilter === 'BEGINNER' && meta.difficulty > 2) continue;
    if (f.quickFilter === 'PRO' && meta.difficulty < 4) continue;

    if (f.difficultyTier !== 'ALL' && meta.difficultyTier !== f.difficultyTier) continue;

    if (f.styleTag !== 'ALL') {
      if (f.styleTag === 'mental') {
        if (meta.category !== 'PSYCHOLOGY') continue;
      } else if (!meta.tags.includes(f.styleTag)) {
        continue;
      }
    }

    if (f.statusFilter === 'NEW' && progress !== 0) continue;
    if (f.statusFilter === 'IN_PROGRESS' && !(progress > 0 && progress < 100)) continue;
    if (f.statusFilter === 'MASTERED' && progress < 100) continue;

    if (f.accessFilter === 'FREE' && meta.vipOnly) continue;
    if (f.accessFilter === 'VIP' && !meta.vipOnly) continue;

    // Where the game's answers come from (gameAnswerSource.mjs). The caller
    // supplies the resolver; without one this filter cannot be applied.
    const answerSource = typeof ctx.getAnswerSource === 'function' ? ctx.getAnswerSource(game.id) : null;
    if (f.answerSource !== 'ALL' && answerSource && answerSource !== f.answerSource) continue;
    if (f.truthClassification && f.truthClassification !== 'ALL' && meta.truthClassification?.code !== f.truthClassification) continue;

    if (f.variant !== 'ALL') {
      if (game.isCatalogExercise && f.variant !== meta.preset?.variant) continue;
      if ((game.id === 'adv-002' || isFixedFlopGame(game.id)) && f.variant !== 'nlh') continue;
      const omahaPreset = meta.preset?.variant.startsWith('plo');
      if (f.variant === 'nlh' && omahaPreset) continue;
      if (f.variant !== 'nlh' && !omahaPreset && meta.category !== 'CASH') continue;
    }

    if (queryTerms.length > 0) {
      const words = ctx.pt
        ? meta.searchWords.concat(searchWords([lobbyName(game), lobbyFocus(game), lobbyLabel(meta.categoryLabel)].join(' ')))
        : meta.searchWords;
      if (!queryTerms.every((term) => words.some((word) => word.startsWith(term)))) continue;
    }

    enriched.push({
      game,
      meta,
      progress,
      isFavorite,
      isRecommended,
      isLeakTarget,
      answerSource,
      catalogIndex: index,
    });
  }

  const dir = f.sortDir === 'desc' ? -1 : 1;

  enriched.sort((a, b) => {
    if (f.sortKey === 'name') {
      if (ctx.pt) return lobbyName(a.game).localeCompare(lobbyName(b.game), 'pt-BR') * dir;
      return a.game.name.localeCompare(b.game.name) * dir;
    }
    if (f.sortKey === 'difficulty') {
      const diff = (a.meta.difficulty - b.meta.difficulty) * dir;
      return diff !== 0 ? diff : a.catalogIndex - b.catalogIndex;
    }
    if (f.sortKey === 'stack') {
      if (a.meta.stackBb == null || b.meta.stackBb == null) {
        return Number(a.meta.stackBb == null) - Number(b.meta.stackBb == null);
      }
      const diff = (a.meta.stackBb - b.meta.stackBb) * dir;
      return diff !== 0 ? diff : a.catalogIndex - b.catalogIndex;
    }
    if (f.sortKey === 'progress') {
      const diff = (a.progress - b.progress) * dir;
      return diff !== 0 ? diff : a.catalogIndex - b.catalogIndex;
    }

    // Default 'recommended' order:
    // 1) Active Leak target & Jarvis recommendation first
    // 2) Starred favorites next when not already isolated
    // 3) In-progress drills
    // 4) Curated EV-impact & spot-frequency value rank (never raw creation order)
    const rank = (item) => {
      if (item.isLeakTarget) return 0;
      if (item.isRecommended) return 1;
      if (item.isFavorite) return 2;
      if (item.progress > 0 && item.progress < 100) return 3;
      return 4;
    };
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    const vDiff = getCuratedGameValueRank(a.game.id) - getCuratedGameValueRank(b.game.id);
    return vDiff !== 0 ? vDiff : a.catalogIndex - b.catalogIndex;
  });

  return enriched;
}

/**
 * Group visible lobby items under Arena-style metallic section dividers when
 * browsing in default recommended order without an explicit column sort.
 */
export function buildLobbySections(items, filters) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const f = { ...DEFAULT_LOBBY_FILTERS, ...(filters || {}) };

  // When a specific sort column or search query or favorites-only is active,
  // keep one clean flat ranked list so sort order is never visually broken.
  if (f.sortKey !== 'recommended' || f.favoritesOnly || String(f.query || '').trim() || f.category !== 'ALL') {
    const label = f.favoritesOnly
      ? 'Favorite Training Games'
      : f.category !== 'ALL'
        ? (LOBBY_CATEGORY_META[f.category]?.label || 'Training Games')
        : 'Matching Training Games';
    return [{ id: 'flat', label, items }];
  }

  const sections = [];
  const featured = items.filter((it) => it.isLeakTarget || it.isRecommended || it.isFavorite);
  const featuredIds = new Set(featured.map((it) => it.game.id));

  if (featured.length > 0) {
    sections.push({
      id: 'featured',
      label: 'Recommended & Favorites',
      items: featured,
    });
  }

  for (const cat of LOBBY_CATEGORY_ORDER) {
    const catItems = items.filter((it) => it.meta.category === cat && !featuredIds.has(it.game.id));
    if (catItems.length > 0) {
      sections.push({
        id: cat.toLowerCase(),
        label: LOBBY_CATEGORY_META[cat].label,
        items: catItems,
      });
    }
  }

  return sections;
}

// Page the grouped, filtered order so a featured game is never repeated across pages.
export function getLobbyResultsPage(sections, requestedPage) {
  const pageSize = 8;
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageCount, Math.max(1, requestedPage));
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, total);
  let offset = 0;
  const groups = [];
  for (const section of sections) {
    const groupStart = offset;
    offset += section.items.length;
    if (offset <= start || groupStart >= end) continue;
    groups.push({
      ...section,
      items: section.items.slice(Math.max(start - groupStart, 0), end - groupStart),
      total: section.items.length,
      rowOffset: Math.max(groupStart - start, 0),
    });
  }
  return { groups, total, page, pageCount, first: total ? start + 1 : 0, last: end };
}
