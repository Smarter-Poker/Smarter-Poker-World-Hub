import { useMemo, useState } from 'react';
import Link from 'next/link';
import TriviaResultSummaryCard from '../TriviaResultSummaryCard';
import ShareResultCardModal from '../ShareResultCardModal';
import PostSettlementReviewDrawer from '../PostSettlementReviewDrawer';

function resolveModeSlug(modeLabel) {
    const normalized = String(modeLabel || 'run').trim().toLowerCase();
    if (normalized.startsWith('survival')) return 'survival';
    if (normalized.startsWith('time attack') || normalized.startsWith('time-attack')) return 'time-attack';
    if (normalized.startsWith('endless')) return 'endless';
    if (normalized.startsWith('mixed')) return 'mixed';
    if (normalized.startsWith('arcade') || normalized.startsWith('quick stakes')) return 'arcade';
    if (normalized.startsWith('history')) return 'history';
    if (normalized.startsWith('rules')) return 'rules';
    if (normalized.startsWith('pro')) return 'pro';
    return normalized.replace(/[^a-z0-9-]+/g, '-') || 'daily';
}

/** Render server-verified results in the Club Arena 3D metallic summary card. */
export default function Phase9SettlementReceipt({
    settlement,
    modeLabel = 'Run',
    correctCount,
    totalQuestions,
    streak = 0,
    playerName = '',
    showShareReviewActions = true,
}) {
    const [shareCardOpen, setShareCardOpen] = useState(false);
    const [reviewDrawerOpen, setReviewDrawerOpen] = useState(false);

    const receipt = settlement?.receipt && typeof settlement.receipt === 'object'
        ? settlement.receipt
        : null;
    const sessionId = receipt?.sessionId || settlement?.sessionId;
    const isSettled = Boolean(
        sessionId
        && settlement?.settled !== false
        && (receipt || settlement?.replayed === true || settlement?.submittedAt || settlement?.success !== false),
    );

    const shareGrid = useMemo(() => {
        if (!Array.isArray(settlement?.perQuestion) || settlement.perQuestion.length === 0) return '';
        return settlement.perQuestion.slice(0, 20).map((entry) => {
            if (entry?.wasSkipped || entry?.outcome === 'skip' || entry?.outcome === 'voided') return 'S';
            return entry?.wasCorrect ? 'C' : 'W';
        }).join('');
    }, [settlement?.perQuestion]);

    if (!sessionId) return null;
    const reward = Math.max(0, Number(settlement?.diamondsAwarded) || 0);
    const correct = Number.isFinite(Number(correctCount))
        ? Number(correctCount)
        : Math.max(0, Number(settlement?.correct) || 0);
    const total = Number.isFinite(Number(totalQuestions))
        ? Number(totalQuestions)
        : Math.max(0, Number(settlement?.total) || 0);
    const modeSlug = resolveModeSlug(modeLabel);
    const canShowActions = Boolean(showShareReviewActions && isSettled);

    return (
        <div className="phase9-settlement">
            {!receipt && (
                <p className="trivia-challenge-alert" role="alert">
                    The Server Grade Was Received, But Its Verified Confirmation Is Currently Unavailable.
                </p>
            )}

            <TriviaResultSummaryCard
                modeTitle={modeLabel}
                correct={correct}
                total={total}
                diamondsAwarded={reward}
                streak={streak}
                voidedCount={Math.max(0, Number(settlement?.voided) || 0)}
                verifiedLabel={settlement?.replayed ? 'Synced' : 'Verified'}
                sessionId={sessionId}
                resultHash={receipt?.resultHash}
            >
                {canShowActions ? (
                    <>
                        <button
                            type="button"
                            className="tc-word tc-ink--cyan phase9-settlement__action"
                            onClick={() => setShareCardOpen(true)}
                        >
                            Share Result Card
                        </button>
                        <button
                            type="button"
                            className="tc-word tc-ink--blue phase9-settlement__action"
                            onClick={() => setReviewDrawerOpen(true)}
                        >
                            Review Answers
                        </button>
                        {total > correct ? (
                            <Link
                                href="/hub/trivia/study"
                                className="tc-word tc-ink--blue phase9-settlement__action"
                            >
                                Study Your Misses
                            </Link>
                        ) : null}
                    </>
                ) : null}
            </TriviaResultSummaryCard>

            {canShowActions ? (
                <>
                    <ShareResultCardModal
                        open={shareCardOpen}
                        onClose={() => setShareCardOpen(false)}
                        mode={modeSlug}
                        score={correct}
                        total={total}
                        diamonds={reward}
                        streak={streak}
                        player={playerName || 'Smarter.Poker Player'}
                        grid={shareGrid}
                        sessionId={sessionId}
                    />
                    <PostSettlementReviewDrawer
                        open={reviewDrawerOpen}
                        onClose={() => setReviewDrawerOpen(false)}
                        sessionId={sessionId}
                        title={`${modeLabel} Question Review`}
                    />
                </>
            ) : null}
        </div>
    );
}
