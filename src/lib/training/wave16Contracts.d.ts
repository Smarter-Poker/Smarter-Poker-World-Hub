/**
 * WAVE 16 TRAINING TYPE CONTRACTS
 * -----------------------------------------------------------------------------
 * Shared TypeScript declarations for Training questions, sealed receipts,
 * canonical solver policies, attempt delivery, user preferences, range library,
 * coach homework assignments, exploit archetypes, and forensic report bundles.
 */

export type TrainingStreet = 'preflop' | 'flop' | 'turn' | 'river';
export type TrainingVariant = 'nlh' | 'plo4' | 'plo5' | 'plo6' | 'plo8';
export type TrainingBettingStructure = 'no_limit' | 'pot_limit' | 'fixed_limit';
export type TrainingFormat = 'cash' | 'mtt' | 'spins' | 'hu' | '9max';
export type TrainingDifficulty = 'beginner' | 'standard' | 'expert' | 'simple' | 'grouped' | 'exact';

export interface TrainingOption {
  id: string;
  text: string;
  label?: string;
  frequency?: number;
  ev?: number | null;
}

export interface TrainingScenario {
  heroHand?: string;
  heroPosition?: string;
  villainPosition?: string;
  board?: string;
  boardCards?: string[];
  street?: TrainingStreet;
  pot?: number;
  toCall?: number;
  stackDepth?: number;
  heroStack?: number;
  variant?: TrainingVariant;
  bettingStructure?: TrainingBettingStructure;
  format?: TrainingFormat;
  isICM?: boolean;
  isPKO?: boolean;
  bountyBb?: number;
  bubbleFactor?: number;
  spotType?: string;
}

export interface GradingReceipt {
  receipt: string;
  snapshotKey?: string;
  policyVersion?: string;
  policyChecksum?: string;
  solverEvidenceAvailable?: boolean;
  issuedAt?: string;
}

export interface CanonicalPolicy {
  kind: 'exact' | 'chart' | 'curated' | 'scenario';
  optimalAction: string;
  frequencies: Record<string, number>;
  actionEVs?: Record<string, number> | null;
  policyVersion?: string;
  policyChecksum?: string;
  solverVerified?: boolean;
  key?: {
    gameId?: string;
    variant?: TrainingVariant;
    street?: TrainingStreet;
    scenarioHash?: string;
  };
}

export interface TrainingQuestion {
  id: string;
  gameId: string;
  type?: string;
  question: string;
  options: TrainingOption[];
  correctAnswer?: string;
  gtoFrequencies?: Record<string, number>;
  actionEVs?: Record<string, number> | null;
  heroCards?: string[];
  boardCards?: string[];
  explanation?: string;
  scenario?: TrainingScenario;
  solverPolicy?: CanonicalPolicy;
  _gradingContext?: GradingReceipt;
  source?: string;
  sourceClassification?: string;
  variant?: TrainingVariant;
  bettingStructure?: TrainingBettingStructure;
  format?: TrainingFormat;
}

export interface AttemptDelivery {
  success: boolean;
  gameId: string;
  level: number;
  sessionId: string;
  attemptId: string;
  sessionKind: 'campaign' | 'custom';
  targetHands: number;
  count: number;
  questions: TrainingQuestion[];
  variant?: TrainingVariant;
  bettingStructure?: TrainingBettingStructure;
  format?: TrainingFormat;
}

export interface ArenaSessionConfig {
  gameId: string;
  level: number;
  difficulty: TrainingDifficulty;
  gameMode: 'full' | 'street' | 'custom';
  handSelection: 'all' | 'close' | 'no-trivial' | 'mixed';
  targetStreet?: TrainingStreet | null;
  targetPositions?: string[] | null;
  variant?: TrainingVariant;
  bettingStructure?: TrainingBettingStructure;
  format?: TrainingFormat;
  rated?: boolean;
}

export interface TrainingPushPreferences {
  streakAtRisk: boolean;
  customSolveReady: boolean;
  pvpInvite: boolean;
  coachHomework: boolean;
}

export interface TrainingUserPreferences {
  customHotkeys: Record<string, string>;
  thumbMode: boolean;
  fourColorDeck: boolean;
  feltTheme: 'obsidian' | 'emerald' | 'midnight' | 'slate';
  colorblindMatrix: boolean;
  displayMode: 'bb' | 'chips' | 'percent';
  textScale: number;
  audioCoaching: boolean;
  speedGrindMode: boolean;
  soundMuted: boolean;
  pushPrefs: TrainingPushPreferences;
}

export interface CustomRangeEntry {
  id?: string;
  recordKey: string;
  name: string;
  tag: string;
  position: string;
  stackDepth: number;
  grid: Record<string, number | Record<string, number>>;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CoachAssignmentProgress {
  handsCompleted: number;
  correctHands: number;
  accuracyPct: number;
  avgEvLossBb: number | null;
  progressPct: number;
  verifiedComplete: boolean;
}

export interface CoachAssignment {
  id?: string;
  recordKey: string;
  title: string;
  gameId: string;
  targetHands: number;
  targetAccuracyPct: number;
  dueDate: string | null;
  groupId: string | null;
  notes: string;
  status: 'active' | 'completed' | 'archived';
  createdAt?: string;
  updatedAt?: string;
  progress?: CoachAssignmentProgress;
}

export interface ExploitArchetypeProfile {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly exploitBias: string;
  readonly evGainRule: string;
}

export interface ForensicReportBundle {
  schemaVersion: 'wave16.forensic.v1';
  capturedAt: string;
  attemptId: string | null;
  snapshotKey: string | null;
  commitSha: string | null;
  viewport: {
    width: number | null;
    height: number | null;
    dpr: number | null;
  } | null;
  trainerConfig: Record<string, unknown> | null;
  question: {
    id: string | null;
    gameId: string | null;
    type: string | null;
    street: string | null;
    heroCards: string[];
    boardCards: string[];
    heroPosition: string | null;
    villainPosition: string | null;
    pot: number | null;
    stackDepth: number | null;
    options: Array<{ id: string; text: string }>;
  } | null;
  actionTimeline: unknown[];
}
