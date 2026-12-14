import React, { useId } from 'react';
import { formatTriviaDisplayNumber } from '../../lib/trivia/formatTriviaDisplayNumber';
import styles from './TriviaResultSummaryCard.module.css';

function resolvePerformanceTier(pct, settlementPending) {
    if (settlementPending) {
        return {
            tier: 'Verifying',
            headline: 'Syncing Your Results',
            tone: 'cyan',
            emblem: 'shield',
        };
    }
    if (pct >= 0.9) {
        return {
            tier: 'Table Legend',
            headline: 'Masterclass Session!',
            tone: 'platinum',
            emblem: 'crown',
        };
    }
    if (pct >= 0.75) {
        return {
            tier: 'Sharp Pro',
            headline: 'Crushing The Table!',
            tone: 'green',
            emblem: 'trophy',
        };
    }
    if (pct >= 0.5) {
        return {
            tier: 'Winning Grinder',
            headline: 'Solid Session!',
            tone: 'cyan',
            emblem: 'spade',
        };
    }
    return {
        tier: 'Back To The Lab',
        headline: 'Session Complete',
        tone: 'silver',
        emblem: 'spade',
    };
}

function EmblemSvg({ emblem, tone }) {
    const strokeClass = styles[`emblemTone_${tone}`] || styles.emblemTone_cyan;
    if (emblem === 'crown') {
        return (
            <svg viewBox="0 0 48 48" className={`${styles.emblemSvg} ${strokeClass}`} aria-hidden="true">
                <path
                    d="M7 33L11 16L19 23.5L24 11L29 23.5L37 16L41 33H7Z"
                    fill="currentColor"
                    fillOpacity="0.24"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                />
                <circle cx="24" cy="10" r="2" fill="currentColor" />
                <circle cx="10.5" cy="15" r="1.8" fill="currentColor" />
                <circle cx="37.5" cy="15" r="1.8" fill="currentColor" />
                <rect x="8" y="36" width="32" height="4" rx="2" fill="currentColor" />
            </svg>
        );
    }
    if (emblem === 'trophy') {
        return (
            <svg viewBox="0 0 48 48" className={`${styles.emblemSvg} ${strokeClass}`} aria-hidden="true">
                <path
                    d="M14 10H34V21C34 26.8 29.5 31 24 31C18.5 31 14 26.8 14 21V10Z"
                    fill="currentColor"
                    fillOpacity="0.22"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                />
                <path d="M14 14H9C9 20 11 23 14.5 23.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M34 14H39C39 20 37 23 33.5 23.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M24 31V37M17 39H31" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
        );
    }
    if (emblem === 'shield') {
        return (
            <svg viewBox="0 0 48 48" className={`${styles.emblemSvg} ${strokeClass}`} aria-hidden="true">
                <path
                    d="M24 8L38 14V24C38 32 32 38 24 41C16 38 10 32 10 24V14L24 8Z"
                    fill="currentColor"
                    fillOpacity="0.2"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                />
                <path d="M18 24L22 28L31 19" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 48 48" className={`${styles.emblemSvg} ${strokeClass}`} aria-hidden="true">
            <path
                d="M24 9C16 17 11 22.5 11 27.5C11 31.8 14.4 34.5 18.2 34.5C20.5 34.5 22.2 33.4 23.2 31.9C22.8 35.4 21.4 38 19.2 39.5H28.8C26.6 38 25.2 35.4 24.8 31.9C25.8 33.4 27.5 34.5 29.8 34.5C33.6 34.5 37 31.8 37 27.5C37 22.5 32 17 24 9Z"
                fill="currentColor"
                fillOpacity="0.22"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function ringGradientStops(tone) {
    if (tone === 'green') {
        return { start: '#c8ffd2', mid: '#4ade80', end: '#22c55e' };
    }
    if (tone === 'platinum') {
        return { start: '#f4f7fb', mid: '#9ee3ff', end: '#1981ec' };
    }
    if (tone === 'cyan') {
        return { start: '#9ee3ff', mid: '#86daff', end: '#1981ec' };
    }
    return { start: '#f2f7ff', mid: '#bdd0e2', end: '#445e77' };
}

function formatDurationLabel(seconds) {
    const safeSec = Math.max(0, Math.round(Number(seconds) || 0));
    const mins = Math.floor(safeSec / 60);
    const secs = safeSec % 60;
    return mins > 0 ? `${mins} Min ${secs} Sec` : `${secs} Sec`;
}

export function classifyTriviaPacing(timeSpentSeconds, totalQuestions) {
    const secs = Number(timeSpentSeconds);
    const count = Number(totalQuestions);
    if (!Number.isFinite(secs) || secs <= 0 || !Number.isFinite(count) || count <= 0) return null;
    const avgSec = Math.round((secs / count) * 10) / 10;
    if (avgSec <= 4.5) return { avgSec, band: 'Fast Pace', tone: 'cyan' };
    if (avgSec <= 10.5) return { avgSec, band: 'Optimal Tempo', tone: 'green' };
    return { avgSec, band: 'Deliberate Pace', tone: 'silver' };
}

/**
 * Club Arena-grade High-Def 3D Metallic Summary Card for all Trivia modes.
 * Displays clean player performance telemetry (beveled brushed-chrome chassis,
 * tier emblem medallion, glowing SVG radial accuracy gauge, 2x2 recessed 3D
 * metallic stat plates) with ZERO raw UUIDs or settlement hashes.
 */
export default function TriviaResultSummaryCard({
    modeTitle = 'Poker Trivia',
    correct = 0,
    total = 0,
    diamondsAwarded = 0,
    dailyBonusDiamonds = 0,
    userDiamonds = null,
    nextEntryLabel = null,
    streak = null,
    voidedCount = 0,
    settlementPending = false,
    verifiedLabel = 'Verified',
    sessionId = null,
    resultHash = null,
    timeSpent = null,
    personalBest = null,
    beatPersonalBest = false,
    opponentScore = null,
    opponentName = null,
    skippedCount = 0,
    streakMultiplier = 1,
    subtitleNote = null,
    flawless = false,
    cashedOut = false,
    dailyRank = null,
    beatPercentile = null,
    dailyPercentile = null,
    children = null,
}) {
    const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const safeCorrect = Math.max(0, Number(correct) || 0);
    const safeTotal = Math.max(0, Number(total) || 0);
    const pct = !settlementPending && safeTotal > 0 ? Math.min(1, safeCorrect / safeTotal) : 0;
    const pctRounded = Math.round(pct * 100);
    const tierInfo = resolvePerformanceTier(pct, settlementPending);
    const stops = ringGradientStops(tierInfo.tone);

    const ringRadius = 46;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference * (1 - pct);

    const safeDailyBonus = Math.max(0, Number(dailyBonusDiamonds) || 0);
    const totalDiamonds = Math.max(0, Number(diamondsAwarded) || 0) + safeDailyBonus;
    const streakNum = streak !== null && streak !== undefined && Number.isFinite(Number(streak))
        ? Math.max(0, Math.floor(Number(streak)))
        : 0;
    const hasStreak = streakNum > 0;
    const hasPersonalBest = personalBest !== null && personalBest !== undefined && Number.isFinite(Number(personalBest));
    const personalBestNum = hasPersonalBest ? Number(personalBest) : 0;
    const hasTime = timeSpent !== null && timeSpent !== undefined && Number.isFinite(Number(timeSpent)) && Number(timeSpent) > 0;
    const hasOpponent = opponentScore !== null && opponentScore !== undefined && Number.isFinite(Number(opponentScore));
    const safeSkipped = Math.max(0, Number(skippedCount) || 0);
    const safeVoided = Math.max(0, Number(voidedCount) || 0);
    const hasMultiplier = Number.isFinite(Number(streakMultiplier)) && Number(streakMultiplier) > 1;

    const shownInTiles = new Set();
    const statTiles = [
        {
            label: 'Accuracy',
            value: settlementPending ? 'Pending' : `${pctRounded}%`,
            tone: pct >= 0.75 ? 'green' : pct >= 0.5 ? 'cyan' : 'silver',
        },
        {
            label: cashedOut ? 'Cashed Out' : 'Diamonds Won',
            value: settlementPending
                ? 'Syncing'
                : totalDiamonds > 0
                    ? `+${formatTriviaDisplayNumber(totalDiamonds)}`
                    : '0',
            tone: totalDiamonds > 0 ? 'green' : 'silver',
        },
    ];

    if (userDiamonds !== null && userDiamonds !== undefined && !settlementPending) {
        statTiles.push({
            label: 'Diamond Vault',
            value: formatTriviaDisplayNumber(userDiamonds),
            tone: 'cyan',
        });
        shownInTiles.add('userDiamonds');
    } else if (safeDailyBonus > 0) {
        statTiles.push({
            label: 'Daily Bonus',
            value: `+${formatTriviaDisplayNumber(safeDailyBonus)}`,
            tone: 'platinum',
        });
        shownInTiles.add('dailyBonus');
    } else if (hasStreak) {
        statTiles.push({
            label: 'Streak',
            value: `${formatTriviaDisplayNumber(streakNum)} ${streakNum === 1 ? 'Day' : 'Days'}`,
            tone: 'platinum',
        });
        shownInTiles.add('streak');
    } else if (hasPersonalBest && !settlementPending) {
        statTiles.push({
            label: beatPersonalBest ? 'New Best' : 'Personal Best',
            value: formatTriviaDisplayNumber(personalBestNum),
            tone: beatPersonalBest ? 'green' : 'platinum',
        });
        shownInTiles.add('personalBest');
    } else if (hasTime && !settlementPending) {
        statTiles.push({
            label: 'Time',
            value: formatDurationLabel(timeSpent),
            tone: 'silver',
        });
        shownInTiles.add('time');
    } else {
        statTiles.push({
            label: 'Questions',
            value: settlementPending
                ? 'Pending'
                : `${formatTriviaDisplayNumber(safeCorrect)} Of ${formatTriviaDisplayNumber(safeTotal)}`,
            tone: 'silver',
        });
    }

    if (nextEntryLabel && !settlementPending) {
        statTiles.push({
            label: 'Next Entry',
            value: nextEntryLabel,
            tone: 'silver',
        });
        shownInTiles.add('nextEntry');
    } else if (hasTime && !shownInTiles.has('time') && !settlementPending) {
        statTiles.push({
            label: 'Time',
            value: formatDurationLabel(timeSpent),
            tone: 'silver',
        });
        shownInTiles.add('time');
    } else {
        statTiles.push({
            label: 'Status',
            value: settlementPending ? 'Pending' : verifiedLabel,
            tone: settlementPending ? 'cyan' : 'green',
        });
        shownInTiles.add('status');
    }

    const metaChips = [];
    if (!settlementPending) {
        if (safeDailyBonus > 0 && !shownInTiles.has('dailyBonus')) {
            metaChips.push({
                key: 'dailyBonus',
                label: 'Daily Bonus',
                value: `+${formatTriviaDisplayNumber(safeDailyBonus)} Diamonds`,
                tone: 'platinum',
            });
        }
        if (hasStreak && !shownInTiles.has('streak')) {
            metaChips.push({
                key: 'streak',
                label: 'Streak',
                value: `${formatTriviaDisplayNumber(streakNum)} ${streakNum === 1 ? 'Day' : 'Days'}`,
                tone: 'cyan',
            });
        }
        if (hasMultiplier) {
            metaChips.push({
                key: 'multiplier',
                label: 'Streak Bonus',
                value: `${streakMultiplier}X`,
                tone: 'cyan',
            });
        }
        if (hasPersonalBest && !shownInTiles.has('personalBest')) {
            metaChips.push({
                key: 'best',
                label: beatPersonalBest ? 'New Best' : 'Personal Best',
                value: formatTriviaDisplayNumber(personalBestNum),
                tone: beatPersonalBest ? 'green' : 'silver',
            });
        }
        if (hasTime && safeTotal > 0) {
            const pacing = classifyTriviaPacing(timeSpent, safeTotal);
            if (pacing) {
                metaChips.push({
                    key: 'pacing',
                    label: 'Pacing',
                    value: `${pacing.avgSec}s / Q (${pacing.band})`,
                    tone: pacing.tone,
                });
            }
        }
        if (hasOpponent) {
            const oppScore = Number(opponentScore) || 0;
            const outcome = safeCorrect > oppScore ? 'Win' : safeCorrect === oppScore ? 'Tie' : 'Loss';
            const outcomeTone = outcome === 'Win' ? 'green' : outcome === 'Loss' ? 'red' : 'silver';
            metaChips.push({
                key: 'opponent',
                label: 'Head To Head',
                value: `${outcome} ${formatTriviaDisplayNumber(safeCorrect)} To ${formatTriviaDisplayNumber(oppScore)} Vs ${opponentName || 'Opponent'}`,
                tone: outcomeTone,
            });
        }
    }

    const showVerifiedPill = !settlementPending && Boolean(verifiedLabel) && !shownInTiles.has('status');
    const dpObj = dailyPercentile && typeof dailyPercentile === 'object' ? dailyPercentile : null;
    const dpRankRaw = dpObj?.rank ?? dailyRank;
    const dpTotalRaw = dpObj?.totalFinishers ?? dpObj?.totalPlayers ?? dpObj?.total ?? null;
    const dpTopPctRaw = dpObj
        ? (dpObj.topPct ?? dpObj.topPercentile ?? (Number.isFinite(Number(dpObj.beatPct ?? dpObj.beatPercentile)) ? Math.max(1, 100 - Math.round(Number(dpObj.beatPct ?? dpObj.beatPercentile))) : null))
        : (typeof dailyPercentile === 'number' && Number.isFinite(dailyPercentile) ? dailyPercentile : null);
    const dailyRankNum = dpRankRaw !== null && dpRankRaw !== undefined
        && Number.isFinite(Number(dpRankRaw)) && Number(dpRankRaw) >= 1
        ? Math.floor(Number(dpRankRaw))
        : null;
    const dailyTotalNum = dpTotalRaw !== null && dpTotalRaw !== undefined
        && Number.isFinite(Number(dpTotalRaw)) && Number(dpTotalRaw) >= 1
        ? Math.floor(Number(dpTotalRaw))
        : null;
    const topPctNum = dpTopPctRaw !== null && dpTopPctRaw !== undefined
        && Number.isFinite(Number(dpTopPctRaw)) && Number(dpTopPctRaw) >= 1 && Number(dpTopPctRaw) <= 100
        ? Math.round(Number(dpTopPctRaw))
        : null;
    const beatPctNum = beatPercentile !== null && beatPercentile !== undefined
        && Number.isFinite(Number(beatPercentile)) && Number(beatPercentile) >= 0 && Number(beatPercentile) <= 100
        ? Math.round(Number(beatPercentile))
        : null;
    const dailyPercentileLabel = !settlementPending
        ? (topPctNum !== null && dailyRankNum !== null && dailyTotalNum !== null
            ? `Top ${topPctNum}% Today \u00b7 Rank #${formatTriviaDisplayNumber(dailyRankNum)} of ${formatTriviaDisplayNumber(dailyTotalNum)}`
            : topPctNum !== null && dailyRankNum !== null
                ? `Top ${topPctNum}% Today \u00b7 Rank #${formatTriviaDisplayNumber(dailyRankNum)}`
                : topPctNum !== null
                    ? `Top ${topPctNum}% Today`
                    : dailyRankNum !== null && dailyTotalNum !== null
                        ? `Rank #${formatTriviaDisplayNumber(dailyRankNum)} of ${formatTriviaDisplayNumber(dailyTotalNum)} Today`
                        : dailyRankNum !== null && beatPctNum !== null
                            ? `Rank #${formatTriviaDisplayNumber(dailyRankNum)} Today \u2022 Beat ${beatPctNum}%`
                            : dailyRankNum !== null
                                ? `Rank #${formatTriviaDisplayNumber(dailyRankNum)} Today`
                                : beatPctNum !== null
                                    ? `Beat ${beatPctNum}% Today`
                                    : null)
        : null;

    return (
        <section
            className={`${styles.card} ${styles[`cardTone_${tierInfo.tone}`] || ''}`}
            aria-label={`${modeTitle} Summary`}
            data-trivia-summary-card="metallic-3d"
            data-session-id={sessionId || undefined}
            data-result-hash={resultHash || undefined}
        >
            <div className={styles.metallicSheen} aria-hidden="true" />
            <div className={styles.lightSweep} aria-hidden="true" />
            <div className={styles.chromeTopRail} aria-hidden="true" />

            <div className={styles.header}>
                <div className={`${styles.emblemPlate} ${styles[`emblemPlate_${tierInfo.tone}`] || ''}`}>
                    <EmblemSvg emblem={tierInfo.emblem} tone={tierInfo.tone} />
                </div>
                <div className={styles.headerText}>
                    <div className={styles.badgeRow}>
                        <span className={styles.modeTag}>{modeTitle}</span>
                        <span className={`${styles.tierBadge} ${styles[`tierBadge_${tierInfo.tone}`] || ''}`}>
                            {tierInfo.tier}
                        </span>
                        {showVerifiedPill ? (
                            <span className={styles.verifiedBadge}>{verifiedLabel}</span>
                        ) : null}
                        {!settlementPending && flawless ? (
                            <span className={styles.flawlessBadge} role="status">Flawless Victory</span>
                        ) : null}
                        {!settlementPending && beatPersonalBest ? (
                            <span className={styles.bestBadge}>New Personal Best</span>
                        ) : null}
                        {dailyPercentileLabel ? (
                            <span className={styles.dailyPercentileBadge} data-daily-percentile="true">
                                {dailyPercentileLabel}
                            </span>
                        ) : null}
                    </div>
                    <h2 className={styles.headline}>{tierInfo.headline}</h2>
                </div>
            </div>

            <div className={styles.gaugeRow}>
                <div
                    className={`${styles.ringWrap} ${styles[`ringWrap_${tierInfo.tone}`] || ''}`}
                    aria-label={settlementPending ? 'Score Pending' : `${safeCorrect} Of ${safeTotal} Correct, ${pctRounded} Percent`}
                >
                    <svg className={styles.ringSvg} viewBox="0 0 112 112" aria-hidden="true">
                        <defs>
                            <linearGradient id={`ring-grad-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor={stops.start} />
                                <stop offset="52%" stopColor={stops.mid} />
                                <stop offset="100%" stopColor={stops.end} />
                            </linearGradient>
                        </defs>
                        <circle
                            className={styles.ringBevel}
                            cx="56"
                            cy="56"
                            r="51"
                        />
                        <circle
                            className={styles.ringTrack}
                            cx="56"
                            cy="56"
                            r={ringRadius}
                        />
                        <circle
                            className={`${styles.ringProgress} ${styles[`ringTone_${tierInfo.tone}`] || ''}`}
                            cx="56"
                            cy="56"
                            r={ringRadius}
                            stroke={`url(#ring-grad-${gradientId})`}
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringOffset}
                        />
                    </svg>
                    <div className={styles.ringCenter}>
                        <span className={styles.scoreBig}>
                            {settlementPending ? '--' : formatTriviaDisplayNumber(safeCorrect)}
                        </span>
                        <span className={styles.scoreDenom}>
                            {settlementPending ? 'Sync' : `/ ${formatTriviaDisplayNumber(safeTotal)}`}
                        </span>
                    </div>
                </div>

                <div className={styles.statGrid}>
                    {statTiles.slice(0, 4).map((tile) => (
                        <div key={tile.label} className={styles.statPlate}>
                            <span className={styles.statLabel}>{tile.label}</span>
                            <span className={`${styles.statValue} ${styles[`statTone_${tile.tone}`] || ''}`}>
                                {tile.value}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {metaChips.length > 0 ? (
                <div className={styles.metaStrip}>
                    {metaChips.map((chip) => (
                        <span key={chip.key} className={styles.metaChip}>
                            <span className={styles.metaChipLabel}>{chip.label}</span>
                            <span className={`${styles.metaChipValue} ${styles[`statTone_${chip.tone}`] || ''}`}>
                                {chip.value}
                            </span>
                        </span>
                    ))}
                </div>
            ) : null}

            {subtitleNote ? (
                <p className={styles.subtitleNote}>{subtitleNote}</p>
            ) : null}

            {safeSkipped > 0 && (
                <p className={styles.voidedNote}>
                    {safeSkipped === 1
                        ? '1 Skipped Question Was Scored Neutral And Excluded From Your Accuracy.'
                        : `${formatTriviaDisplayNumber(safeSkipped)} Skipped Questions Were Scored Neutral And Excluded From Your Accuracy.`}
                </p>
            )}

            {safeVoided > 0 && (
                <p className={styles.voidedNote}>
                    {safeVoided === 1
                        ? '1 Voided Question Was Excluded From Your Score.'
                        : `${formatTriviaDisplayNumber(safeVoided)} Voided Questions Were Excluded From Your Score.`}
                </p>
            )}

            {children ? <div className={styles.actions}>{children}</div> : null}

            <div className={styles.chromeBottomRail} aria-hidden="true" />
        </section>
    );
}
