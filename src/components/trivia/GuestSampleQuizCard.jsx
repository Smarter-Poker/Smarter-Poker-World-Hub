import { useState } from 'react';
import Link from 'next/link';

/**
 * Curated 3-question zero-auth poker sample hook for signed-out visitors on
 * /hub/trivia. Zero database writes, zero Diamond movement, pure client state.
 */
export const GUEST_SAMPLE_QUESTIONS = Object.freeze([
    {
        id: 'guest-sample-pot-odds',
        categoryLabel: 'Cash Game Math',
        question: 'The Pot Is 100 Chips And Your Opponent Bets 50 Chips On The River. What Minimum Equity Do You Need To Call Break-Even?',
        options: ['20%', '25%', '33%', '50%'],
        correctIndex: 1,
        explanation: 'You Must Call 50 To Win A Final Pot Of 200 (100 + 50 + 50). 50 / 200 = 25% Minimum Equity.',
    },
    {
        id: 'guest-sample-icm-bubble',
        categoryLabel: 'ICM And Chip EV',
        question: 'On A Tournament Money Bubble With Two Short Stacks Left, How Does A Medium Stack Adjust Calling Ranges Against The Chip Leader?',
        options: [
            'Tighten Calling Ranges Because Busting Hurts More Than Doubling Helps',
            'Call Wider Than Chip EV Because Every Chip Counts Equally',
            'Always Call With Any Ace Or Pocket Pair Regardless Of Stack Depth',
            'Ignore Stack Sizes And Play Pure Cash-Game Calling Ranges',
        ],
        correctIndex: 0,
        explanation: 'Under ICM, Tournament Equity Has Diminishing Marginal Value: Busting Costs Your Entire Prize Share, So Medium Stacks Tighten Calls Against Covering Stacks.',
    },
    {
        id: 'guest-sample-rules-minraise',
        categoryLabel: 'Rules And Etiquette',
        question: 'In No-Limit Holdem With Blinds 100/200, Player A Raises To 600. What Is The Minimum Legal Re-Raise Total For Player B?',
        options: ['600', '800', '1,000', '1,200'],
        correctIndex: 2,
        explanation: 'Player A Raised By 400 (From 200 To 600). A Legal Minimum Re-Raise Must Add At Least That Same 400 Increment, Making The Total 1,000.',
    },
]);

export default function GuestSampleQuizCard({ tournamentsEnabled = true } = {}) {
    const [step, setStep] = useState(0);
    const [picked, setPicked] = useState(null);
    const [correctCount, setCorrectCount] = useState(0);
    const [finished, setFinished] = useState(false);

    const current = GUEST_SAMPLE_QUESTIONS[step] || GUEST_SAMPLE_QUESTIONS[0];
    const isAnswered = picked !== null;
    const isCorrect = isAnswered && picked === current.correctIndex;

    const handleSelect = (idx) => {
        if (isAnswered) return;
        setPicked(idx);
        if (idx === current.correctIndex) {
            setCorrectCount((count) => count + 1);
        }
    };

    const handleNext = () => {
        if (step + 1 >= GUEST_SAMPLE_QUESTIONS.length) {
            setFinished(true);
            return;
        }
        setStep((prev) => prev + 1);
        setPicked(null);
    };

    const handleRestart = () => {
        setStep(0);
        setPicked(null);
        setCorrectCount(0);
        setFinished(false);
    };

    return (
        <section
            data-guest-sample-quiz="true"
            aria-labelledby="guest-sample-quiz-title"
            className="smarterdesign sd-panel"
            style={{
                marginTop: '18px',
                padding: '16px 18px',
                border: '1px solid #86daff',
                background: '#0a1829',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                    <span className="tc-label" style={{ color: '#86daff' }}>Try 3 Poker Questions Free</span>
                    <h2 id="guest-sample-quiz-title" style={{ margin: '2px 0 0', fontSize: '1.08rem', color: '#f2f7ff' }}>
                        {finished
                            ? `Sample Complete: ${correctCount} Of ${GUEST_SAMPLE_QUESTIONS.length} Correct`
                            : `Sample ${step + 1} Of ${GUEST_SAMPLE_QUESTIONS.length} | ${current.categoryLabel}`}
                    </h2>
                </div>
                <span className="tc-ink--silver" style={{ fontSize: '0.82rem' }}>
                    No Sign-Up Needed To Preview
                </span>
            </div>

            {finished ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <p style={{ margin: 0, color: '#bdd0e2', fontSize: '0.92rem' }}>
                        {tournamentsEnabled
                            ? 'Create Your Free Account To Track Verified Accuracy, Build A Daily Streak, And Enter Tonight’s Nightly Trivia Free.'
                            : 'Create Your Free Account To Track Verified Accuracy, Build A Daily Streak, And Play Free Daily Poker Trivia.'}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <Link
                            href={tournamentsEnabled
                                ? '/auth/login?redirect=/hub/trivia/tournaments'
                                : '/auth/login?redirect=/hub/trivia/daily'}
                            className="sd-button sd-primary"
                            data-guest-sample-signup="true"
                            style={{
                                minHeight: '44px',
                                padding: '8px 16px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                textDecoration: 'none',
                            }}
                        >
                            {tournamentsEnabled ? 'Sign In Free For Tonight’s Nightly' : 'Sign In Free For Daily Trivia'}
                        </Link>
                        <button
                            type="button"
                            className="sd-button"
                            onClick={handleRestart}
                            style={{ minHeight: '44px', padding: '8px 14px' }}
                        >
                            Try Sample Again
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    <p style={{ margin: 0, color: '#f2f7ff', fontWeight: 600, lineHeight: 1.45 }}>
                        {current.question}
                    </p>
                    <div
                        role="group"
                        aria-label="Sample Poker Trivia Answer Choices"
                        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}
                    >
                        {current.options.map((opt, idx) => {
                            const isSelected = picked === idx;
                            const showCorrect = isAnswered && idx === current.correctIndex;
                            const showWrong = isAnswered && isSelected && idx !== current.correctIndex;
                            return (
                                <button
                                    key={`${current.id}-${idx}`}
                                    type="button"
                                    disabled={isAnswered}
                                    data-guest-option={idx}
                                    onClick={() => handleSelect(idx)}
                                    className={`sd-button${isSelected ? ' sd-primary' : ''}`}
                                    style={{
                                        minHeight: '44px',
                                        padding: '10px 12px',
                                        textAlign: 'left',
                                        borderColor: showCorrect ? '#4ade80' : showWrong ? '#f02849' : undefined,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '8px',
                                    }}
                                >
                                    <span>{`${String.fromCharCode(65 + idx)}. ${opt}`}</span>
                                    {showCorrect ? <span className="tc-ink--green">Correct</span> : null}
                                    {showWrong ? <span className="tc-ink--red">Missed</span> : null}
                                </button>
                            );
                        })}
                    </div>
                    {isAnswered ? (
                        <div
                            role="status"
                            style={{
                                padding: '10px 12px',
                                border: isCorrect ? '1px solid #4ade80' : '1px solid #86daff',
                                borderRadius: '8px',
                                background: '#050607',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px',
                            }}
                        >
                            <strong className={isCorrect ? 'tc-ink--green' : 'tc-ink--blue'}>
                                {isCorrect ? 'Correct Read' : `Answer: Option ${String.fromCharCode(65 + current.correctIndex)}`}
                            </strong>
                            <p style={{ margin: 0, color: '#bdd0e2', fontSize: '0.86rem', lineHeight: 1.45 }}>
                                {current.explanation}
                            </p>
                            <div>
                                <button
                                    type="button"
                                    className="sd-button sd-primary"
                                    onClick={handleNext}
                                    style={{ minHeight: '44px', padding: '8px 16px' }}
                                >
                                    {step + 1 >= GUEST_SAMPLE_QUESTIONS.length ? 'See Sample Score' : 'Next Sample Question'}
                                </button>
                            </div>
                        </div>
                    ) : null}
                </>
            )}
        </section>
    );
}
