/**
 * Zero-To-Hero Poker Academy -> Club Arena First 20 Hands Graduation Handoff
 * ===========================================================================
 * Pure same-origin handoff bridge that prepares a guided 20-hand graduation
 * session in Diamond Arena and synchronizes the graduate's chosen card deck
 * style (4-Color Standard, 2-Color Classic, or Color-Blind Safe) into
 * localStorage['club-arena-table-settings'].
 * ===========================================================================
 */

import {
  loadAcademyPrefs,
  resolveAcademyDeckStyle,
  safeGetItem,
  safeSetItem,
  syncDeckPrefsToClubArena,
} from './academyPrefs.js';

export const ACADEMY_GRADUATION_HANDOFF_KEY = 'ca_academy_graduation_handoff_v1';
export const DEFAULT_CLUB_ARENA_HANDOFF_PATH = '/hub/club-arena/clubs/kings-club';
export const DIAMOND_ARENA_FIRST_TWENTY_PATH = DEFAULT_CLUB_ARENA_HANDOFF_PATH;

export function buildClubArenaFirstTwentyHref({
  goalTrack = 'live_cash',
  certificateCode = '',
  deckStyle = '',
  prefs = null,
  clubPath = DEFAULT_CLUB_ARENA_HANDOFF_PATH,
} = {}) {
  const safePath =
    typeof clubPath === 'string' && clubPath.trim()
      ? clubPath.trim()
      : DEFAULT_CLUB_ARENA_HANDOFF_PATH;
  const safeTrack =
    typeof goalTrack === 'string' && goalTrack.trim() ? goalTrack.trim() : 'live_cash';
  const safeCert =
    typeof certificateCode === 'string' && certificateCode.trim() ? certificateCode.trim() : '';
  const resolvedDeckStyle =
    typeof deckStyle === 'string' && deckStyle.trim()
      ? deckStyle.trim()
      : resolveAcademyDeckStyle(prefs || loadAcademyPrefs());
  return `${safePath}?academy=first20&track=${encodeURIComponent(safeTrack)}${
    safeCert ? `&cert=${encodeURIComponent(safeCert)}` : ''
  }&deck=${encodeURIComponent(resolvedDeckStyle)}`;
}

export const buildDiamondArenaFirstTwentyHref = buildClubArenaFirstTwentyHref;

function readExistingHandoff() {
  const raw = safeGetItem(ACADEMY_GRADUATION_HANDOFF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function prepareClubArenaGraduationHandoff({
  certificate,
  prefs,
  arenaTheme,
} = {}) {
  const resolvedPrefs = prefs || loadAcademyPrefs();
  const fourColorDeck =
    resolvedPrefs?.fourColorDeck !== undefined ? Boolean(resolvedPrefs.fourColorDeck) : true;
  const colorBlindDeck = Boolean(resolvedPrefs?.colorBlindDeck);
  const deckStyle = resolveAcademyDeckStyle({ fourColorDeck, colorBlindDeck });

  const targetHands = 20;
  const certificateCode =
    typeof certificate?.code === 'string' && certificate.code.trim()
      ? certificate.code.trim()
      : null;
  const goalTrack =
    typeof certificate?.goalTrack === 'string' && certificate.goalTrack.trim()
      ? certificate.goalTrack.trim()
      : 'live_cash';

  const existing = readExistingHandoff();
  const existingCode =
    typeof existing?.certificateCode === 'string' && existing.certificateCode.trim()
      ? existing.certificateCode.trim()
      : null;
  const existingHandsPlayed = Math.max(0, Math.floor(Number(existing?.handsPlayed) || 0));
  const existingTarget = Math.max(1, Math.floor(Number(existing?.targetHands) || targetHands));
  const preserveActiveSession = Boolean(
    existing &&
      existing.active === true &&
      existingCode === certificateCode &&
      existingHandsPlayed < existingTarget
  );

  const nowIso = new Date().toISOString();
  const payload = {
    version: 1,
    active: true,
    targetHands,
    handsPlayed: preserveActiveSession ? existingHandsPlayed : 0,
    completedHandIds:
      preserveActiveSession && Array.isArray(existing.completedHandIds)
        ? existing.completedHandIds.filter((id) => typeof id === 'string')
        : [],
    goalTrack,
    certificateCode,
    deckStyle,
    tableId: arenaTheme?.tableId || 'classic_green',
    buttonId: arenaTheme?.buttonId || 'classic-white',
    startedAt:
      preserveActiveSession && typeof existing.startedAt === 'string' && existing.startedAt
        ? existing.startedAt
        : nowIso,
    dismissedAt: null,
  };

  safeSetItem(ACADEMY_GRADUATION_HANDOFF_KEY, JSON.stringify(payload));
  syncDeckPrefsToClubArena({ fourColorDeck, colorBlindDeck });

  return payload;
}

// End-of-phase table hand-off: see ./phaseTableHandoff.mjs.
export {
  PHASE_PRACTICE_SESSION_HANDS,
  FELT_LAB_PRACTICE_PATH,
  buildPhasePracticeSessionHref,
  phaseTableHandoff,
  phaseExamPracticeCta,
} from './phaseTableHandoff.mjs';
