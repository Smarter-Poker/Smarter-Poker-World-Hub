import { useEffect, useMemo, useRef, useState } from 'react';
import TriviaConsoleDialog from './console/TriviaConsoleDialog';
import { TriviaGlassAction } from './console/TriviaConsole';
import {
    buildWordleShareText,
    isValidTriviaUuid,
    normalizeGridString,
} from '../../lib/trivia/socialGrowthHelpers.mjs';
import {
    buildTriviaResultCardUrl,
    downloadResultCardAsPng,
    sanitizeCardFilenameBase,
} from '../../lib/trivia/resultCardDownload.mjs';
import { triviaRecordFromQuery, triviaSharePath } from '../../lib/trivia/triviaShare.mjs';
import {
    buildDailyGhostChallengeUrl,
    buildDailyWordleShareBlock,
} from '../../lib/trivia/dailyGridShare.mjs';

export default function ShareResultCardModal({
    open,
    onClose,
    mode = 'daily',
    score = 0,
    total = 10,
    diamonds = 0,
    streak = 0,
    player = 'Smarter.Poker Player',
    grid = '',
    shareUrl = 'https://smarter.poker/hub/trivia',
    sessionId = null,
    matchId = null,
    tournamentId = null,
    entryId = null,
    elapsedSeconds = null,
    eloTier = null,
}) {
    const [copyState, setCopyState] = useState('idle');
    const [linkCopyState, setLinkCopyState] = useState('idle');
    const [ghostCopyState, setGhostCopyState] = useState('idle');
    const [shareState, setShareState] = useState('idle');
    const [downloadState, setDownloadState] = useState('idle');
    const [origin, setOrigin] = useState('https://smarter.poker');
    const [imageState, setImageState] = useState('loading');
    const resetTimersRef = useRef(new Map());

    useEffect(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            setOrigin(window.location.origin);
        }
    }, []);

    useEffect(() => () => {
        for (const timer of resetTimersRef.current.values()) {
            clearTimeout(timer);
        }
        resetTimersRef.current.clear();
    }, []);

    const verifiedMatchId = isValidTriviaUuid(matchId) ? matchId.trim() : null;
    const verifiedSessionId = !verifiedMatchId && isValidTriviaUuid(sessionId) ? sessionId.trim() : null;
    const verifiedTournamentRecap = !verifiedMatchId && isValidTriviaUuid(tournamentId) && isValidTriviaUuid(entryId)
        ? { tournamentId: tournamentId.trim(), entryId: entryId.trim() }
        : null;
    const isVerifiedCard = Boolean(verifiedMatchId || verifiedTournamentRecap || verifiedSessionId);

    const normalizedGrid = useMemo(
        () => normalizeGridString(grid, score, total),
        [grid, score, total],
    );

    const cardUrl = useMemo(() => {
        if (verifiedMatchId) {
            return `/api/trivia/og-result-card?matchId=${encodeURIComponent(verifiedMatchId)}`;
        }
        if (verifiedTournamentRecap) {
            return `/api/trivia/og-result-card?tournamentId=${encodeURIComponent(verifiedTournamentRecap.tournamentId)}&entryId=${encodeURIComponent(verifiedTournamentRecap.entryId)}`;
        }
        if (verifiedSessionId) {
            return `/api/trivia/og-result-card?sessionId=${encodeURIComponent(verifiedSessionId)}`;
        }
        return buildTriviaResultCardUrl({
            mode,
            score,
            total,
            diamonds,
            streak,
            player,
            grid: normalizedGrid,
            settled: false,
        });
    }, [diamonds, mode, normalizedGrid, player, score, streak, total, verifiedMatchId, verifiedSessionId, verifiedTournamentRecap]);

    // The page that shows this result, not the picture file the card is drawn from.
    const resultPageUrl = useMemo(() => {
        const record = triviaRecordFromQuery({
            match: verifiedMatchId,
            tournament: verifiedTournamentRecap?.tournamentId,
            entry: verifiedTournamentRecap?.entryId,
            session: verifiedSessionId,
        });
        return record ? `${origin}${triviaSharePath(record)}` : shareUrl;
    }, [origin, shareUrl, verifiedMatchId, verifiedSessionId, verifiedTournamentRecap]);
    const isDailyGhostEligible = mode === 'daily' && Boolean(verifiedSessionId);
    const dailyGhostUrl = useMemo(
        () => (isDailyGhostEligible ? buildDailyGhostChallengeUrl({ sessionId: verifiedSessionId, origin }) : null),
        [isDailyGhostEligible, origin, verifiedSessionId],
    );

    const shareText = useMemo(() => {
        if (mode === 'daily') {
            return buildDailyWordleShareBlock({
                correctCount: score,
                totalQuestions: total,
                elapsedSeconds,
                streak,
                grid: normalizedGrid,
                sessionId: verifiedSessionId,
                origin,
            }).text;
        }
        return buildWordleShareText({
            mode,
            score,
            total,
            diamonds,
            streak,
            grid: normalizedGrid,
            url: resultPageUrl,
        });
    }, [diamonds, elapsedSeconds, mode, normalizedGrid, origin, resultPageUrl, score, streak, total, verifiedSessionId]);

    useEffect(() => {
        setImageState('loading');
    }, [cardUrl]);

    const scheduleReset = (key, setter) => {
        const existing = resetTimersRef.current.get(key);
        if (existing) clearTimeout(existing);
        const timer = setTimeout(() => {
            resetTimersRef.current.delete(key);
            setter('idle');
        }, 2200);
        resetTimersRef.current.set(key, timer);
    };

    const handleCopyGrid = async () => {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            setCopyState('unavailable');
            scheduleReset('copy', setCopyState);
            return;
        }
        try {
            await navigator.clipboard.writeText(shareText);
            setCopyState('copied');
            scheduleReset('copy', setCopyState);
        } catch {
            setCopyState('failed');
            scheduleReset('copy', setCopyState);
        }
    };

    const handleCopyCardLink = async () => {
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            setLinkCopyState('unavailable');
            scheduleReset('link', setLinkCopyState);
            return;
        }
        try {
            await navigator.clipboard.writeText(resultPageUrl);
            setLinkCopyState('copied');
            scheduleReset('link', setLinkCopyState);
        } catch {
            setLinkCopyState('failed');
            scheduleReset('link', setLinkCopyState);
        }
    };

    const handleNativeShare = async () => {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: 'Smarter.Poker Trivia Result',
                    text: shareText,
                    url: resultPageUrl,
                });
                setShareState('shared');
                scheduleReset('share', setShareState);
                return;
            } catch (err) {
                if (err?.name === 'AbortError') return;
            }
        }
        await handleCopyGrid();
    };

    const handleCopyGhostChallenge = async () => {
        if (!dailyGhostUrl) return;
        if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            setGhostCopyState('unavailable');
            scheduleReset('ghost', setGhostCopyState);
            return;
        }
        try {
            await navigator.clipboard.writeText(dailyGhostUrl);
            setGhostCopyState('copied');
            scheduleReset('ghost', setGhostCopyState);
        } catch {
            setGhostCopyState('failed');
            scheduleReset('ghost', setGhostCopyState);
        }
    };

    const handleDownloadPng = async () => {
        setDownloadState('saving');
        try {
            await downloadResultCardAsPng(cardUrl, sanitizeCardFilenameBase(mode));
            setDownloadState('saved');
            scheduleReset('download', setDownloadState);
        } catch (_err) {
            if (typeof window !== 'undefined') window.open(cardUrl, '_blank', 'noopener,noreferrer');
            setDownloadState('idle');
        }
    };

    return (
        <TriviaConsoleDialog
            open={open}
            onClose={onClose}
            eyebrow={isVerifiedCard ? 'Verified Result Card' : 'Sample Preview Card'}
            title="Casino Realism Result Card"
            subtitle={isVerifiedCard
                ? 'Server-Verified Settled Result Card Ready To Share'
                : 'Preview Card Only (Unverified Without A Settled Session Record)'}
            pill={copyState === 'copied' || linkCopyState === 'copied' || ghostCopyState === 'copied'
                ? 'Copied'
                : downloadState === 'saved'
                    ? 'Saved'
                    : shareState === 'shared'
                        ? 'Shared'
                        : isVerifiedCard ? 'Verified' : 'Preview'}
            pillInk={copyState === 'copied' || linkCopyState === 'copied' || ghostCopyState === 'copied' || downloadState === 'saved' || shareState === 'shared' || isVerifiedCard ? 'green' : 'blue'}
            secondaryAction={{ label: 'Close', onClick: onClose }}
            primaryAction={{
                label: copyState === 'copied' ? 'Score Grid Copied' : 'Copy Score Grid',
                onClick: handleCopyGrid,
            }}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ border: '1px solid #445e77', borderRadius: '8px', background: '#040d18', padding: '8px' }}>
                    {eloTier ? (
                        <div
                            data-share-elo-tier-badge={String(eloTier).toLowerCase()}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                marginBottom: '6px',
                                padding: '4px 10px',
                                borderRadius: '999px',
                                border: '1px solid #86daff',
                                background: 'rgba(25, 129, 236, 0.24)',
                                color: '#86daff',
                                fontSize: '12px',
                                fontWeight: 700,
                            }}
                        >
                            {`Ranked Tier: ${eloTier}`}
                        </div>
                    ) : null}
                    <div
                        style={{
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '1200 / 630',
                            background: '#050607',
                            borderRadius: '6px',
                            overflow: 'hidden',
                        }}
                    >
                        {imageState === 'loading' ? (
                            <div
                                role="status"
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#bdd0e2',
                                    fontSize: '13px',
                                }}
                            >
                                Rendering Result Card...
                            </div>
                        ) : null}
                        {imageState === 'error' ? (
                            <div
                                role="status"
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: '12px',
                                    textAlign: 'center',
                                    color: '#ff5b6e',
                                    fontSize: '13px',
                                }}
                            >
                                Result Card Preview Could Not Load. You Can Still Copy The Score Grid Below.
                            </div>
                        ) : (
                            <img
                                src={cardUrl}
                                alt={isVerifiedCard ? 'Verified Trivia Result Card' : 'Trivia Result Card Sample Preview'}
                                onLoad={() => setImageState('loaded')}
                                onError={() => setImageState('error')}
                                style={{
                                    display: 'block',
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'contain',
                                    opacity: imageState === 'loaded' ? 1 : 0,
                                }}
                            />
                        )}
                    </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#86daff' }}>Wordle Share Grid</div>
                    <pre
                        aria-label="Copyable Trivia Score Grid"
                        style={{
                            margin: 0,
                            padding: '10px 12px',
                            background: '#040d18',
                            border: '1px solid #445e77',
                            borderRadius: '8px',
                            color: '#e4e7ec',
                            fontSize: '12px',
                            lineHeight: 1.5,
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                        }}
                    >
                        {shareText}
                    </pre>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                    <TriviaGlassAction
                        label={shareState === 'shared' ? 'Shared' : 'Share Via Device'}
                        ink="blue"
                        onClick={handleNativeShare}
                    />
                    <TriviaGlassAction
                        label={linkCopyState === 'copied' ? 'Card Link Copied' : 'Copy Card Link'}
                        ink="green"
                        onClick={handleCopyCardLink}
                    />
                    {dailyGhostUrl ? (
                        <button
                            type="button"
                            data-copy-ghost-challenge="true"
                            onClick={handleCopyGhostChallenge}
                            className="tc-word tc-ink--green"
                            style={{
                                padding: '10px 14px',
                                minHeight: '44px',
                                borderRadius: '8px',
                                border: '1px solid #4ade80',
                                background: '#050607',
                                cursor: 'pointer',
                                fontWeight: 700,
                            }}
                        >
                            {ghostCopyState === 'copied' ? 'Beat-My-Run Link Copied' : 'Copy Beat-My-Run Link'}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        data-download-card-png="true"
                        onClick={handleDownloadPng}
                        className="tc-word tc-ink--cyan"
                        style={{
                            padding: '10px 14px',
                            minHeight: '44px',
                            borderRadius: '8px',
                            border: '1px solid #86daff',
                            background: '#050607',
                            cursor: 'pointer',
                            fontWeight: 700,
                        }}
                    >
                        {downloadState === 'saving' ? 'Saving PNG...' : downloadState === 'saved' ? 'PNG Saved!' : 'Save Card PNG'}
                    </button>
                    <a
                        href={cardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tc-word tc-ink--cyan"
                        style={{ padding: '10px 12px', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
                    >
                        Open Card Image
                    </a>
                </div>
                {copyState === 'failed'
                    || copyState === 'unavailable'
                    || linkCopyState === 'failed'
                    || linkCopyState === 'unavailable'
                    || ghostCopyState === 'failed'
                    || ghostCopyState === 'unavailable' ? (
                    <p className="trivia-console-copy tc-ink--red" role="status" aria-live="polite">
                        Clipboard Access Was Unavailable. Copy The Score Grid Above Manually.
                    </p>
                ) : null}
            </div>
        </TriviaConsoleDialog>
    );
}
