/**
 * GAME UI ROUTER — Routes to Game-Specific UIs
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * UPDATED: GTO Wizard-style training with GTOW scoring
 * All poker games use UniversalDynamicTable with action buttons + frequency bars
 * Psychology/Scenario games still use specialized UIs
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import React from 'react';

// Import game-specific UIs
import UniversalDynamicTable from './games/UniversalDynamicTable';
import PsychologyTiltControlUI from './games/PsychologyTiltControlUI';

// Game ID to Game Type mapping (for table configuration)
const GAME_TYPE_MAP = {
    // Cash Games (6-Max) — 25 games
    'cash-001': '6max', 'cash-002': '6max', 'cash-003': '6max',
    'cash-004': '6max', 'cash-005': '6max', 'cash-006': '6max',
    'cash-007': '6max', 'cash-008': '6max', 'cash-009': '6max',
    'cash-010': '6max', 'cash-011': '6max', 'cash-012': '6max',
    'cash-013': '6max', 'cash-014': '6max', 'cash-015': '6max',
    'cash-016': '6max', 'cash-017': '6max',
    'cash-018': '6max', // Blind vs Blind (6-Max Cash SB vs BB)
    'cash-019': '6max', 'cash-020': '6max',
    'cash-021': '6max', 'cash-022': '6max', 'cash-023': '6max',
    'cash-024': '6max', 'cash-025': '6max',

    // MTT Games (9-Max default, with exceptions) — 25 + 2 special
    'mtt-001': 'mtt', 'mtt-002': 'mtt', 'mtt-003': 'mtt',
    'mtt-004': 'mtt', 'mtt-005': 'mtt', 'mtt-006': 'mtt',
    'mtt-007': 'mtt', 'mtt-008': 'mtt', 'mtt-009': 'mtt',
    'mtt-010': 'mtt', 'mtt-011': 'mtt', 'mtt-012': 'mtt',
    'mtt-013': 'mtt',
    'mtt-014': 'spins', // 3-Max Blitz (3-Max Tournament per GAME_CONFIGS)
    'mtt-015': 'heads-up', // Heads Up Duel (2-max)
    'mtt-016': 'mtt', 'mtt-017': 'mtt', 'mtt-018': 'mtt',
    'mtt-019': 'mtt', 'mtt-020': 'mtt',
    'mtt-021': 'mtt', 'mtt-022': 'mtt', 'mtt-023': 'mtt',
    'mtt-024': 'mtt', 'mtt-025': 'mtt',
    'tournament-prep': 'mtt', 'final-table-sim': 'mtt',

    // Spins/SNG Games (3-Max default; spins-008 is Heads-Up Spin) — 10 games
    'spins-001': 'spins', 'spins-002': 'spins', 'spins-003': 'spins',
    'spins-004': 'spins', // SNG Endgame (3-Max Spin & Go)
    'spins-005': 'spins', 'spins-006': 'spins',
    'spins-007': 'spins',
    'spins-008': 'heads-up', // Aggression Mode (Heads-Up Spin 2-Max)
    'spins-009': 'spins',
    'spins-010': 'spins',

    // Psychology / Mental Game (6-Max Cash / 9-Max Live table stage) — 20 games
    'psy-001': '6max', 'psy-002': '6max', 'psy-003': '6max', 'psy-004': '6max',
    'psy-005': 'mtt', 'psy-006': '6max', 'psy-007': '6max', 'psy-008': '6max',
    'psy-009': '6max', 'psy-010': '6max', 'psy-011': '6max', 'psy-012': '6max',
    'psy-013': 'mtt', 'psy-014': '6max', 'psy-015': '6max', 'psy-016': '6max',
    'psy-017': '6max', 'psy-018': 'mtt', 'psy-019': '6max', 'psy-020': '6max',

    // Advanced Games (6-Max Cash) — 20 + 5 special
    'adv-001': '6max', 'adv-002': '6max', 'adv-003': '6max',
    'adv-004': '6max', 'adv-005': '6max', 'adv-006': '6max',
    'adv-007': '6max', // Indifference Theory (6-Max Cash per GAME_CONFIGS)
    'adv-008': '6max', 'adv-009': '6max',
    'adv-010': '6max', 'adv-011': '6max', 'adv-012': '6max',
    'adv-013': '6max', 'adv-014': '6max', 'adv-015': '6max',
    'adv-016': '6max', 'adv-017': '6max', 'adv-018': '6max',
    'adv-019': '6max', 'adv-020': '6max',
    'hand-lab': '6max', 'bluff-catcher': '6max',
    'mixed-strategy-lab': '6max', 'study-group': '6max',
    'quiz-gauntlet': '6max',
};

// Psychology games use specialized UI (no table needed)
const PSYCHOLOGY_GAMES = [
    'psy-001', 'psy-002', 'psy-003', 'psy-004', 'psy-005',
    'psy-006', 'psy-007', 'psy-008', 'psy-009', 'psy-010',
    'psy-011', 'psy-012', 'psy-013', 'psy-014', 'psy-015',
    'psy-016', 'psy-017', 'psy-018', 'psy-019', 'psy-020',
];

export default function GameUIRouter({
    gameId,
    gameName,
    userId = null,
    presetOnly = false,
    trainingSessionId = null,
    streak,
    question,
    level,
    questionNumber,
    totalQuestions,
    onAnswer,
    showFeedback,
    answerSaveState,
    feedbackResult,
    explanation,
    structuredExplanation = null,
    // GTOW scoring props (new)
    moveClassification = null,
    evLoss = null,
    evLossMeasured = false,
    gtoFrequencies = null,
    gtowScore = 100,
    totalSessionEVLoss = null,
    measuredEVDecisions = 0,
    sessionMistakes = 0,
    // Phase 37: Enhanced session metrics
    classificationCounts = null,
    gtowCurrentStreak = 0,
    bestGTOWStreak = 0,
    lastClassification = null,
    gtowAccuracy = 100,
    // Phase 38: Position & street accuracy
    positionAccuracy = null,
    streetAccuracy = null,
    weakestPosition = null,
    // Phase 49: Live leak detection
    mistakePatterns = null,
    // UI-2: Manual advance callback
    onNextHand = null,
    // Multi-street props
    isMultiStreetActive = false,
    currentStreet = 'flop',
    dealingNextStreet = false,
    handSummary = null,
    // Quit/Back
    onExit = null,
    // Phase 2: Adaptive difficulty
    difficultyLevel = 0,
    // Settings config
    onConfigClick = null,
    onTableConfigChange = null,
    onNavigateLinkedNodeInline = null,
    trainerConfig = null,
    customHotkeys = null,
    onOpenMultiStreetSim = null,
    externalModalOpen = false,
    // Phase 261-280: Deep coaching callbacks
    getTeachingPrinciple = null,
    getPositionReminder = null,
    getTextureStrategyGuide = null,
    getSPRStrategyGuide = null,
    getVillainRangeNarration = null,
    getMultiStreetPlanningGuide = null,
    getFrequencyCorrectionPrompt = null,
    getTiltRecoveryAdvice = null,
    classifyHandStrength = null,
    estimateEquityVsRange = null,
    getActionEVComparison = null,
    getSolverLineComparison = null,
    generateHints = null,
    getRunoutImpactPreview = null,
    // Phase 291-300 coaching callbacks
    getRangeConstructionDrill = null,
    getHandReadingDrill = null,
    getExploitativeAdjustments = null,
    getVarianceSimulator = null,
    getOptimalLineNarration = null,
    // Phase 351+: Pre-decision hints & concept reminders
    getPreDecisionPreview = null,
    getKeyConceptReminders = null,
    isFocused = true,
}) {
    // Determine which UI to use based on game type
    const isPsychologyGame = PSYCHOLOGY_GAMES.includes(gameId) || gameId?.startsWith('psy-');
    const gameType = GAME_TYPE_MAP[gameId] || '6max'; // Default to 6-max

    // Card removal is a counting question. Only a recorded hand can supply
    // the seats, pot and action controls of a strategy table.
    const isCountingExercise = ['adv-006', 'adv-013'].includes(gameId) && question?.scenario?.isExactArithmetic === true;
    const isCatalogExercise = question?.scenario?.isCatalogExercise === true && question?.scenario?.isConceptQuestion === true;
    if (isCatalogExercise || isPsychologyGame || isCountingExercise || (gameId === 'adv-002' && question?.scenario?.isSuitComparison === true)) {
        return (
            <PsychologyTiltControlUI
                gameId={gameId}
                gameName={gameName}
                question={question}
                level={level}
                questionNumber={questionNumber}
                totalQuestions={totalQuestions}
                onAnswer={onAnswer}
                showFeedback={showFeedback}
                answerSaveState={answerSaveState}
                feedbackResult={feedbackResult}
                explanation={explanation}
                onNextHand={onNextHand}
                onExit={onExit}
                isFocused={isFocused}
            />
        );
    }

    // ALL poker games use GTO Wizard-style dynamic table
    return (
        <UniversalDynamicTable
            presetOnly={presetOnly}
            gameId={gameId}
            userId={userId}
            question={question}
            level={level}
            questionNumber={questionNumber}
            totalQuestions={totalQuestions}
            onAnswer={onAnswer}
            showFeedback={showFeedback}
            answerSaveState={answerSaveState}
            feedbackResult={feedbackResult}
            explanation={explanation}
            structuredExplanation={structuredExplanation}
            gameType={gameType}
            gameTitle={gameName}
            trainingSessionId={trainingSessionId}
            isFocused={isFocused}
            streak={streak || 0}
            // GTOW scoring props
            moveClassification={moveClassification}
            evLoss={evLoss}
            evLossMeasured={evLossMeasured}
            gtoFrequencies={gtoFrequencies}
            gtowScore={gtowScore}
            totalSessionEVLoss={totalSessionEVLoss}
            measuredEVDecisions={measuredEVDecisions}
            sessionMistakes={sessionMistakes}
            // Phase 37: Enhanced session metrics
            classificationCounts={classificationCounts}
            gtowCurrentStreak={gtowCurrentStreak}
            bestGTOWStreak={bestGTOWStreak}
            lastClassification={lastClassification}
            gtowAccuracy={gtowAccuracy}
            positionAccuracy={positionAccuracy}
            streetAccuracy={streetAccuracy}
            weakestPosition={weakestPosition}
            // Phase 49: Live leak detection
            mistakePatterns={mistakePatterns}
            // UI-2: Manual advance
            onNextHand={onNextHand}
            // Multi-street props
            isMultiStreetActive={isMultiStreetActive}
            currentStreet={currentStreet}
            dealingNextStreet={dealingNextStreet}
            handSummary={handSummary}
            // Quit/Back
            onExit={onExit}
            // Phase 2: Adaptive difficulty
            difficultyLevel={difficultyLevel}
            // Settings config — render gear in scenario area
            onConfigClick={onConfigClick}
            onTableConfigChange={onTableConfigChange}
            onNavigateLinkedNodeInline={onNavigateLinkedNodeInline}
            trainerConfig={trainerConfig}
            customHotkeys={customHotkeys}
            onOpenMultiStreetSim={onOpenMultiStreetSim}
            externalModalOpen={externalModalOpen}
            // Phase 261-280: Deep coaching
            getTeachingPrinciple={getTeachingPrinciple}
            getPositionReminder={getPositionReminder}
            getTextureStrategyGuide={getTextureStrategyGuide}
            getSPRStrategyGuide={getSPRStrategyGuide}
            getVillainRangeNarration={getVillainRangeNarration}
            getMultiStreetPlanningGuide={getMultiStreetPlanningGuide}
            getFrequencyCorrectionPrompt={getFrequencyCorrectionPrompt}
            getTiltRecoveryAdvice={getTiltRecoveryAdvice}
            classifyHandStrength={classifyHandStrength}
            estimateEquityVsRange={estimateEquityVsRange}
            getActionEVComparison={getActionEVComparison}
            getSolverLineComparison={getSolverLineComparison}
            generateHints={generateHints}
            getRunoutImpactPreview={getRunoutImpactPreview}
            getRangeConstructionDrill={getRangeConstructionDrill}
            getHandReadingDrill={getHandReadingDrill}
            getExploitativeAdjustments={getExploitativeAdjustments}
            getVarianceSimulator={getVarianceSimulator}
            getOptimalLineNarration={getOptimalLineNarration}
            getPreDecisionPreview={getPreDecisionPreview}
            getKeyConceptReminders={getKeyConceptReminders}
        />
    );
}
