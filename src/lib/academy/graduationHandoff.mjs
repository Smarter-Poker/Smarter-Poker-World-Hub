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

// ============================================================================
// END-OF-PHASE TABLE HAND-OFF (Phases 1 to 4)
// Every phase now ends at a table. Phases 1 to 4 hand off to a 20-hand practice
// session at the Felt Lab practice table (play credits, practice opponents);
// Phase 5 keeps the Club Arena First 20 Hands graduation hand-off above.
// ============================================================================

export const PHASE_PRACTICE_SESSION_HANDS = 20;
export const FELT_LAB_PRACTICE_PATH = '/hub/training/academy/felt-lab';

/** The Felt Lab URL for a phase's practice session, or null when the phase has none (Phase 5). */
export function buildPhasePracticeSessionHref(phase) {
  const match = /^(?:phase-)?([1-4])$/.exec(String(phase ?? '').trim());
  return match ? `${FELT_LAB_PRACTICE_PATH}?session=phase-${match[1]}` : null;
}

/** Where a phase hands the learner to a table: a practice session (1 to 4) or graduation (5). */
export function phaseTableHandoff(phase) {
  const match = /^(?:phase-)?([1-5])$/.exec(String(phase ?? '').trim());
  if (!match) return null;
  const number = Number(match[1]);
  if (number === 5) {
    return { phase: 5, kind: 'graduation', hands: 20, label: 'Play Your First 20 Hands In Club Arena', href: null };
  }
  return {
    phase: number,
    kind: 'practice',
    hands: PHASE_PRACTICE_SESSION_HANDS,
    label: 'Play 20 Practice Hands',
    href: buildPhasePracticeSessionHref(number),
  };
}

/**
 * The call to action shown on an exam result screen: only after a PASSED
 * phase exam for Phases 1 to 4. Course quizzes, failed attempts, the Phase 5
 * exam and the final exam (which has the graduation card) get none.
 */
export function phaseExamPracticeCta({ assessmentType, targetId, passed } = {}) {
  if (assessmentType !== 'phase_exam' || passed !== true) return null;
  const handoff = phaseTableHandoff(targetId);
  return handoff?.kind === 'practice' ? handoff : null;
}
