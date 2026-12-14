import { getGameAnswerSource } from '../../lib/training/gameAnswerSourceRegistry.mjs';

/**
 * Tells the player what kind of questions this game asks: computed push/fold
 * charts, verified solver spots, solver hands mixed with concept questions, a
 * mindset quiz, or concept questions. With `showNote`, a concepts-only or
 * mixed game also gets one line saying why.
 */
export default function GameAnswerSourceNote({ gameId, showNote = false, align = 'center' }) {
  if (!gameId) return null;
  const answerSource = gameId === 'adv-002' ? {
    id: 'concepts_only',
    label: 'PioSOLVER Comparison',
    startNote: 'Compare Check Rates For Two Holdings In One No-Rake Flop Solve With Specified Preflop Ranges.',
  } : gameId === 'adv-006' ? {
    id: 'concepts_only',
    label: 'Exact Pot Math',
    startNote: 'Use The Stated Pot, Bet And Equity. These Exercises Teach Arithmetic Without Estimating Hand Strength.',
  } : gameId === 'adv-013' ? {
    id: 'concepts_only',
    label: 'Exact Card Count',
    startNote: 'Count The Remaining Two-Card Combinations In The Listed Hand Classes. Each Holding Counts Once.',
  } : getGameAnswerSource(gameId);
  return (
    <div
      data-training-answer-source={answerSource.id}
      style={{ marginTop: 8, textAlign: align, maxWidth: '100%' }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          maxWidth: '100%',
          padding: '3px 10px',
          border: '1px solid rgba(134, 218, 255, 0.45)',
          borderRadius: 6,
          background: 'rgba(11, 116, 238, 0.22)',
          color: '#8de6ff',
          fontSize: 13,
          fontWeight: 700,
          lineHeight: 1.3,
        }}
      >
        {answerSource.label}
      </span>
      {showNote && answerSource.startNote ? (
        <p
          data-training-answer-source-note="true"
          style={{
            margin: '8px auto 0',
            maxWidth: 420,
            color: '#b7cede',
            fontSize: 13,
            fontWeight: 600,
            lineHeight: 1.4,
            overflowWrap: 'anywhere',
          }}
        >
          {answerSource.startNote}
        </p>
      ) : null}
    </div>
  );
}
