import Link from 'next/link';
import { useMemo } from 'react';
import { buildTriviaLeakProfile } from '../../lib/trivia/leakProfileModel.mjs';

/**
 * Personal Trivia "Leak Profile" Scorecard rendered on /hub/trivia/stats.
 *
 * Surfaces the player's strongest category, biggest leak, slowest category
 * (when timing telemetry is available), and overall readiness score with
 * 1-click Study Drill and verified GTO Training deep-links.
 */
export default function TriviaLeakProfileCard({ categoryMastery = [], upheldReportCount = 0 }) {
    const profile = useMemo(() => {
        const rows = (Array.isArray(categoryMastery) ? categoryMastery : []).map((row) => ({
            category: row.category,
            answered: row.questions_answered ?? row.answered ?? row.total ?? 0,
            correct: row.questions_correct ?? row.correct ?? 0,
            accuracy: row.accuracy,
            avgResponseMs: row.avg_response_ms ?? row.avgResponseMs ?? null,
        }));
        return buildTriviaLeakProfile({ categoryStats: rows });
    }, [categoryMastery]);

    return (
        <section
            aria-label="Personal Poker Leak Profile"
            data-trivia-leak-profile="true"
            style={{
                borderRadius: '12px',
                border: '1px solid #445e77',
                background: '#0a1829',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>
                        Personal Leak Profile
                    </div>
                    <h2 style={{ margin: '2px 0 0', fontSize: '1.05rem', color: '#f2f7ff' }}>
                        {profile.hasData
                            ? `Arena Readiness Score: ${profile.readinessScore}/100`
                            : 'Complete 3+ Questions In Any Category To Unlock Your Leak Profile'}
                    </h2>
                </div>
                {upheldReportCount > 0 ? (
                    <span
                        data-upheld-reports-badge="true"
                        style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            border: '1px solid #4ade80',
                            background: 'rgba(20, 83, 45, 0.35)',
                            color: '#86efac',
                            fontSize: '12px',
                            fontWeight: 700,
                        }}
                    >
                        {`${upheldReportCount} ${upheldReportCount === 1 ? 'Report' : 'Reports'} Helped Fix The Pool`}
                    </span>
                ) : null}
            </div>

            {profile.hasData ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
                    {profile.strongest ? (
                        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#050607', border: '1px solid rgba(74, 222, 128, 0.4)' }}>
                            <div style={{ fontSize: '12px', color: '#86efac', fontWeight: 700 }}>Strongest Edge</div>
                            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f2f7ff', marginTop: '2px' }}>
                                {profile.strongest.label}
                            </div>
                            <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                {`${profile.strongest.accuracy}% (${profile.strongest.correct}/${profile.strongest.answered})`}
                            </div>
                        </div>
                    ) : null}
                    {profile.biggestLeak ? (
                        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#050607', border: '1px solid rgba(248, 113, 113, 0.45)' }}>
                            <div style={{ fontSize: '12px', color: '#fca5a5', fontWeight: 700 }}>Biggest Leak</div>
                            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f2f7ff', marginTop: '2px' }}>
                                {profile.biggestLeak.label}
                            </div>
                            <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                {`${profile.biggestLeak.accuracy}% (${profile.biggestLeak.correct}/${profile.biggestLeak.answered})`}
                            </div>
                        </div>
                    ) : null}
                    {profile.slowest ? (
                        <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#050607', border: '1px solid rgba(134, 218, 255, 0.4)' }}>
                            <div style={{ fontSize: '12px', color: '#86daff', fontWeight: 700 }}>Slowest Spot</div>
                            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f2f7ff', marginTop: '2px' }}>
                                {profile.slowest.label}
                            </div>
                            <div style={{ fontSize: '12px', color: '#bdd0e2' }}>
                                {`${(profile.slowest.avgResponseMs / 1000).toFixed(1)}s Avg Decision`}
                            </div>
                        </div>
                    ) : null}
                </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <Link
                    href={profile.studyHref}
                    data-fix-biggest-leak-cta="true"
                    style={{
                        minHeight: '44px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: '#0c55c0',
                        border: '1px solid #86daff',
                        color: '#f2f7ff',
                        fontSize: '13px',
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                    }}
                >
                    Fix My Biggest Leak (Study Drill)
                </Link>
                <Link
                    href={profile.trainingHref}
                    data-leak-profile-training-cta="true"
                    style={{
                        minHeight: '44px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: '#050607',
                        border: '1px solid #445e77',
                        color: '#86daff',
                        fontSize: '13px',
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                    }}
                >
                    {profile.trainingLabel}
                </Link>
            </div>
        </section>
    );
}
