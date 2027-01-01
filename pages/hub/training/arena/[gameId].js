/**
 * Training Arena Page — GodModeArena Host
 * ====================================================
 * Hosts the GodModeArena component for all 100+ training games.
 * Receives gameId, level, and session from URL query params
 * (set by LevelSelector after user selects a level).
 *
 * Route: /hub/training/arena/[gameId]?level=X&session=Y
 */

import { watchLanguage } from '../../../../src/lib/training/lessonLanguage.mjs';
import { trainingPortugueseTitle } from '../../../../src/lib/training/trainingPortugueseTitles.mjs';
import { isFixedFlopGame } from '../../../../src/lib/training/pioV31GameIds.mjs';
import { useRouter } from 'next/router';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { getAuthUser, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { authedFetch } from '../../../../src/lib/authUtils.js';
import { canStartTrainingGame } from '../../../../src/lib/training/trainingLobbyFilter.mjs';
import { getGameById } from '../../../../src/data/TRAINING_LIBRARY';
import ErrorBanner from '../../../../src/components/training/ErrorBanner';
import ConnectionToast from '../../../../src/components/training/ConnectionToast';
import { clearBodyScrollLockIfUnheld } from '../../../../src/lib/scrollLock';
import {
    customTrainingConfigFromQuery,
    isCanonicalTrainingGameId,
    normalizeTrainingVariant,
    normalizeLaunchBettingStructure,
    normalizeLaunchFormat,
} from '../../../../src/lib/training/customTrainingLaunchContract.mjs';

function sanitizeHubReturnTo(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed.startsWith('/hub/') || trimmed.startsWith('//') || trimmed.includes('://')) return null;
    return trimmed;
}
import {
    FORMAT_METADATA,
    VARIANT_METADATA,
    resolveArenaPresetForGame,
    saveResumableTrainingSession,
    decodeSharedDrillPack,
    decodeCoopStudyRoom,
    decodeClubCoachAssignment,
} from '../../../../src/lib/training/trainingPresets.mjs';

// Keep translated presentation separate from session identity and signed configuration.
const PortugueseArena = React.createContext(false);

function portugueseLaunchError({ error, field }) {
    if (!error) return 'Jogo de treino não encontrado.';
    if (error === 'Invalid Hand Reference.') return 'Referência de mão inválida.';
    if (error.startsWith('This Flop Exercise')) return 'Este exercício usa ranges fixos no flop. Remova o perfil de exploração.';
    if (error.endsWith('positions must be different.')) return 'Escolha posições diferentes para você e o adversário.';
    const name = {
        'game type': 'tipo de jogo', 'hero position': 'sua posição', 'villain position': 'posição do adversário',
        'action scenario': 'cenário de ação', 'stack depth': 'tamanho do stack', street: 'rodada de apostas',
        'hand class': 'tipo de mão', 'board texture': 'textura da mesa', 'spot type': 'situação', 'hand count': 'número de mãos',
    }[field];
    if (!name) return 'Configuração de treino inválida.';
    if (error.endsWith('must be one value.')) return `Escolha um único valor para o campo “${name}”.`;
    if (error.endsWith('must be an exact integer.')) return `Use um número inteiro no campo “${name}”.`;
    return `Valor não aceito no campo “${name}”.`;
}

function studyLabel(pack, pt) {
    if (!pt) return <>{pack.title} ({pack.summary})</>;
    const generated = `${FORMAT_METADATA[pack.format]?.label} · ${VARIANT_METADATA[pack.variant]?.label}`;
    const useTitle = ![generated, `${generated} Co-Op Study Room`, 'Shared GTO Drill Pack'].includes(pack.title);
    const format = { cash: 'Cash', mtt: 'Torneio', spins: 'Spins', hu: 'Heads-up', '9max': '9 jogadores' }[pack.format];
    const structure = { no_limit: 'NL', fixed_limit: 'FL', pot_limit: 'PL' }[pack.bettingStructure];
    const variant = pack.variant === 'nlh' ? "Hold'em" : typeof pack.variant === 'string' && pack.variant.toUpperCase();
    const difficulty = { beginner: 'Iniciante', expert: 'Avançado' }[pack.preset?.difficulty] || 'Padrão';
    const timer = { blitz: '7 s', quick: '15 s', standard: '25 s' }[pack.preset?.timer] || 'Sem tempo limite';
    return [useTitle && pack.title, format, variant, structure, pack.stackDepthBb && `${pack.stackDepthBb} BB`,
        pack.preset && difficulty, pack.preset && timer].filter(Boolean).join(' · ') || 'Treino GTO';
}

const GodModeArena = dynamic(() => import('../../../../src/components/training/GodModeArena'), {
    ssr: false,
    loading: () => (
        <div className="smarterdesign" style={{
            minHeight: '100dvh', paddingBottom: 70, width: '100%', maxWidth: '100vw', overflowX: 'clip', boxSizing: 'border-box',
            background: 'radial-gradient(circle at 50% 0%, rgba(16, 118, 226, 0.14), transparent 36%), linear-gradient(180deg, #040d18 0%, #02070d 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#bdd0e2',
            fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}>
            <div className="sd-panel" style={{ textAlign: 'center', padding: '24px 32px' }}>
                <div style={{
                    width: 40, height: 40, border: '3px solid rgba(134,218,255,0.22)',
                    borderTopColor: '#86daff', borderRadius: '50%',
                    animation: 'spin 0.8s linear infinite',
                    margin: '0 auto 14px',
                }} />
                <div style={{ fontSize: 14, fontWeight: 700, color: '#f2f7ff' }}><PortugueseArena.Consumer>{pt => pt ? 'Carregando a mesa…' : 'Loading Arena...'}</PortugueseArena.Consumer></div>
            </div>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    ),
});

// ●●● DEBUG ERROR BOUNDARY — captures exact crash message ●●●
class ArenaErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
        this.handleResetBoundary = this.handleResetBoundary.bind(this);
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }
    componentDidCatch(error, errorInfo) {
        this.setState({ errorInfo });
        console.warn('[ArenaErrorBoundary] Crash:', error?.message);
    }
    handleResetBoundary() {
        this.setState({ hasError: false, error: null, errorInfo: null });
    }
    render() {
        if (this.state.hasError) {
            const err = this.state.error;
            const { pt } = this.props;
            const showDevDiagnostics = process.env.NODE_ENV !== 'production';
            return (
                <div className="smarterdesign" style={{
                    minHeight: '100dvh',
                    background: 'radial-gradient(circle at 50% 0%, rgba(16, 118, 226, 0.14), transparent 36%), linear-gradient(180deg, #040d18 0%, #02070d 100%)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#bdd0e2', fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", padding: 24,
                }}>
                    <div className="sd-panel" style={{ maxWidth: 600, width: '100%', textAlign: 'center', padding: 24 }}>
                        <div style={{ fontSize: 40, marginBottom: 12, color: '#86daff' }}>▲</div>
                        <h2 style={{ color: '#f2f7ff', fontSize: 22, marginBottom: 12, fontFamily: "var(--sd-type, var(--font-rajdhani, 'Arial Narrow'), sans-serif)" }}>{pt ? 'Sessão interrompida' : 'Arena Session Interrupted'}</h2>
                        <div style={{
                            background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
                            padding: 14, textAlign: 'left', fontSize: 13,
                            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                            maxHeight: 260, overflow: 'auto', marginBottom: 16,
                        }}>
                            <div style={{ color: '#fca5a5', fontWeight: 700, marginBottom: showDevDiagnostics ? 8 : 0 }}>
                                {showDevDiagnostics
                                    ? (err?.message || 'Unexpected rendering error')
                                    : pt ? 'Ocorreu um erro. Tente recuperar a mesa ou recarregar a página.'
                                    : 'The training table encountered an unexpected error. Reset the table or reload to resume.'}
                            </div>
                            {showDevDiagnostics && (
                                <>
                                    <div style={{ color: '#94a3b8', fontSize: 12 }}>
                                        {err?.stack?.substring(0, 800) || 'No stack trace'}
                                    </div>
                                    {this.state.errorInfo?.componentStack && (
                                        <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 8 }}>
                                            {this.state.errorInfo.componentStack.substring(0, 500)}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className="sd-button sd-primary"
                                onClick={this.handleResetBoundary}
                            >
                                {pt ? 'Recuperar mesa' : 'Try Recovering Table'}
                            </button>
                            <button
                                type="button"
                                className="sd-button"
                                onClick={() => window.location.reload()}
                            >
                                {pt ? 'Recarregar página' : 'Reload Arena'}
                            </button>
                        </div>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export default function TrainingArenaPage() {
    const router = useRouter();
    const [language, setLanguage] = useState('en');
    useEffect(() => typeof window === 'undefined' ? undefined : watchLanguage(setLanguage), []);
    const pt = language === 'pt';
    const { gameId } = router.query;
    const game = typeof gameId === 'string' && isCanonicalTrainingGameId(gameId)
        ? getGameById(gameId)
        : null;

    // A saved link can outlive a question bank. Keep session allocation,
    // sign-in redirects and resume writes behind the same gate as the lobby.
    const hidden = router.isReady && game && !canStartTrainingGame(game);
    useEffect(() => {
        if (hidden) void router.replace('/hub/training');
    }, [hidden, router]);

    if (hidden) return <a href="/hub/training">{pt ? 'Voltar aos treinos' : 'Return To Training'}</a>;

    return <TrainingArenaSession router={router} game={game} pt={pt} />;
}

function matchesHandReference(reference, handId, gameId, sessionId) {
    return Boolean(handId && gameId && sessionId
        && reference?.participantVerified === true
        && reference.handId === handId
        && reference.gameId === gameId
        && reference.sessionId === sessionId
        && Array.isArray(reference.heroCards)
        && Array.isArray(reference.boardCards));
}

function TrainingArenaSession({ router, game, pt }) {
    const { gameId, level: queryLevel, session: querySession, sessionId: querySessionId } = router.query;
    const sessionId = querySession || querySessionId;
    useTrainingBus('training-arena', { gameId });

    const [userId, setUserId] = useState(null);
    const [ready, setReady] = useState(false);
    const [fetchError, setFetchError] = useState(null);
    const [resolvedSessionId, setResolvedSessionId] = useState(null);
    const syncedHandId = typeof router.query.syncedHandId === 'string' ? router.query.syncedHandId.trim() : '';
    const [serverSyncedHand, setServerSyncedHand] = useState(null);
    const [leakReviewSync, setLeakReviewSync] = useState({
        status: 'idle',
        message: null,
        lastResults: null,
    });
    const submittedLeakOpsRef = useRef(new Set());
    const pendingSyncPromiseRef = useRef(null);
    const pendingSyncKeyRef = useRef(null);

    useEffect(() => {
        setServerSyncedHand(null);
        if (typeof window === 'undefined' || !syncedHandId || !resolvedSessionId) return undefined;
        const onSyncedHand = (event) => {
            if (matchesHandReference(event?.detail, syncedHandId, gameId, resolvedSessionId)) {
                setServerSyncedHand(event.detail);
            }
        };
        window.addEventListener('sp-training-synced-hand', onSyncedHand);
        return () => window.removeEventListener('sp-training-synced-hand', onSyncedHand);
    }, [syncedHandId, gameId, resolvedSessionId]);

    const [serverDrillPack, setServerDrillPack] = useState(null);

    useEffect(() => {
        if (!router.isReady) {
            setServerDrillPack(null);
            return undefined;
        }
        const rawPack = typeof router.query.pack === 'string' ? router.query.pack.trim() : '';
        if (!rawPack || rawPack.startsWith('sp1.')) {
            setServerDrillPack(null);
            return undefined;
        }
        let cancelled = false;
        authedFetch(`/api/training/drill-pack?pack=${encodeURIComponent(rawPack)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
                if (cancelled) return;
                if (json?.success && json?.pack) {
                    const p = json.pack;
                    setServerDrillPack({
                        title: p.title || 'Shared GTO Drill Pack',
                        gameId: p.gameId || null,
                        variant: p.variant || null,
                        format: p.format || null,
                        targetStreet: p.street && p.street !== 'all' ? p.street : null,
                        heroPosition: p.position && p.position !== 'all' ? p.position : null,
                        stackDepthBb: Number(p.stackDepth) || 100,
                        questionsCount: Number(p.handCount) || 12,
                        studyMode: p.mode && p.mode !== 'standard' ? p.mode : null,
                        creatorName: p.creatorName || null,
                        drillPackToken: rawPack,
                    });
                } else {
                    setServerDrillPack(null);
                }
            })
            .catch(() => {
                if (!cancelled) setServerDrillPack(null);
            });
        return () => { cancelled = true; };
    }, [router.isReady, router.query.pack]);

    const sharedDrillPack = useMemo(() => {
        if (!router.isReady) return null;
        const rawPack = typeof router.query.pack === 'string' ? router.query.pack.trim() : '';
        if (!rawPack) return null;
        return decodeSharedDrillPack(rawPack) || serverDrillPack;
    }, [router.isReady, router.query.pack, serverDrillPack]);

    const coopStudyRoom = useMemo(() => {
        if (!router.isReady) return null;
        const rawCoop = typeof router.query.coopRoom === 'string' ? router.query.coopRoom.trim() : '';
        return rawCoop ? decodeCoopStudyRoom(rawCoop) : null;
    }, [router.isReady, router.query.coopRoom]);

    const clubCoachAssignment = useMemo(() => {
        if (!router.isReady) return null;
        const rawAssign = typeof router.query.assignment === 'string' ? router.query.assignment.trim() : '';
        return rawAssign ? decodeClubCoachAssignment(rawAssign) : null;
    }, [router.isReady, router.query.assignment]);

    const customLaunch = useMemo(() => {
        if (!router.isReady) return { config: null, error: null };
        try {
            if (router.query.syncedHandId !== undefined && !syncedHandId) {
                return { config: null, error: 'Invalid Hand Reference.' };
            }
            const baseConfig = syncedHandId ? null : customTrainingConfigFromQuery(router.query);
            const rawVariant = typeof router.query.variant === 'string'
                ? router.query.variant.trim().toLowerCase()
                : (sharedDrillPack?.variant || coopStudyRoom?.variant || clubCoachAssignment?.variant || '');
            const variant = normalizeTrainingVariant(rawVariant);
            const rawBettingStructure = typeof router.query.bettingStructure === 'string'
                ? router.query.bettingStructure.trim().toLowerCase()
                : (sharedDrillPack?.bettingStructure || coopStudyRoom?.bettingStructure || clubCoachAssignment?.bettingStructure || '');
            const bettingStructure = normalizeLaunchBettingStructure(rawBettingStructure, variant || rawVariant);
            const rawFormatInput = typeof router.query.format === 'string'
                ? router.query.format.trim().toLowerCase()
                : (sharedDrillPack?.format || coopStudyRoom?.format || clubCoachAssignment?.format || '');
            const rawFormat = normalizeLaunchFormat(rawFormatInput) || rawFormatInput;
            const format = ['cash', 'mtt', 'spins', 'hu', '9max'].includes(rawFormat) ? rawFormat : null;
            const rawStreet = typeof (router.query.street || router.query.targetStreet) === 'string'
                ? String(router.query.street || router.query.targetStreet).trim().toLowerCase()
                : (sharedDrillPack?.targetStreet || coopStudyRoom?.targetStreet || clubCoachAssignment?.targetStreet || '');
            const targetStreet = ['preflop', 'flop', 'turn', 'river'].includes(rawStreet) ? rawStreet : null;
            const rawPosition = typeof (router.query.position || router.query.targetPositions) === 'string'
                ? String(router.query.position || router.query.targetPositions).trim().toUpperCase()
                : (sharedDrillPack?.heroPosition || coopStudyRoom?.heroPosition || clubCoachAssignment?.heroPosition || '');
            const allowedPosSet = new Set(['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
            const parsedPositions = rawPosition
                ? rawPosition.split(',').map((p) => p.trim().toUpperCase()).filter((p) => allowedPosSet.has(p))
                : [];
            const targetPosition = parsedPositions.length > 0 ? parsedPositions.join(',') : null;
            const primaryHeroPosition = parsedPositions[0] || null;
            const duelToken = typeof router.query.duelToken === 'string' && router.query.duelToken.trim()
                ? router.query.duelToken.trim()
                : null;
            const duelRole = router.query.duelRole === 'opponent'
                ? 'opponent'
                : router.query.duelRole === 'challenger'
                    ? 'challenger'
                    : null;
            const rawArtifactId = typeof router.query.artifactId === 'string' ? router.query.artifactId.trim() : '';
            const artifactId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawArtifactId)
                ? rawArtifactId
                : null;
            const holding = typeof router.query.holding === 'string' && router.query.holding.trim()
                ? router.query.holding.trim()
                : null;
            const rawStudyMode = typeof router.query.mode === 'string' ? router.query.mode.trim().toLowerCase() : '';
            const studyMode = ['adaptive', 'strict_rng'].includes(rawStudyMode)
                ? rawStudyMode
                : (sharedDrillPack?.studyMode || null);
            const exploitPreset = typeof router.query.preset === 'string' ? router.query.preset.trim() : '';
            const rawExploitArchetype = typeof router.query.exploitArchetype === 'string' && router.query.exploitArchetype.trim()
                ? router.query.exploitArchetype.trim()
                : (typeof router.query.archetype === 'string' && router.query.archetype.trim()
                    ? router.query.archetype.trim()
                    : (typeof router.query.exploit === 'string' ? router.query.exploit.trim() : ''));
            const exploitArchetype = rawExploitArchetype || null;
            if (isFixedFlopGame(gameId) && (exploitArchetype || exploitPreset)) {
                return { config: null, error: 'This Flop Exercise Uses Fixed Ranges And Does Not Support Exploit Profiles.' };
            }
            const rawRitual = typeof router.query.ritual === 'string' ? router.query.ritual.trim().toLowerCase() : '';
            const ritualMode = rawRitual === 'warmup' || rawRitual === 'cooldown' ? rawRitual : null;
            const replayHandId = typeof router.query.replayHandId === 'string' && router.query.replayHandId.trim()
                ? router.query.replayHandId.trim()
                : null;
            const rawPackQuery = typeof router.query.pack === 'string' ? router.query.pack.trim() : '';
            const drillPackToken = rawPackQuery && !rawPackQuery.startsWith('sp1.') ? rawPackQuery : (sharedDrillPack?.drillPackToken || null);
            const matchCode = typeof router.query.matchCode === 'string' && router.query.matchCode.trim()
                ? router.query.matchCode.trim().toUpperCase()
                : null;
            const rawShotClock = Number.parseInt(String(router.query.shotClockSec || ''), 10);
            const shotClockSec = matchCode
                ? (Number.isFinite(rawShotClock) && rawShotClock >= 5 && rawShotClock <= 60 ? rawShotClock : 15)
                : null;
            if (!baseConfig && !variant && !bettingStructure && !format && !targetStreet && !targetPosition && !duelToken && !duelRole && !syncedHandId && !sharedDrillPack && !coopStudyRoom && !clubCoachAssignment && !artifactId && !studyMode && !exploitPreset && !exploitArchetype && !ritualMode && !replayHandId && !drillPackToken && !matchCode) {
                return { config: null, error: null };
            }
            return {
                config: {
                    ...(baseConfig || {}),
                    ...(sharedDrillPack ? {
                        stackDepthBb: sharedDrillPack.stackDepthBb,
                        questionsCount: sharedDrillPack.questionsCount,
                        sharedPackTitle: sharedDrillPack.title,
                    } : {}),
                    ...(coopStudyRoom ? {
                        stackDepthBb: coopStudyRoom.stackDepthBb,
                        coopRoomId: coopStudyRoom.roomId,
                        coopCoachName: coopStudyRoom.coachName,
                        coopRoomTitle: coopStudyRoom.title,
                    } : {}),
                    ...(clubCoachAssignment ? {
                        stackDepthBb: clubCoachAssignment.stackDepthBb,
                        clubAssignmentId: clubCoachAssignment.assignmentId,
                        clubAssignmentTitle: clubCoachAssignment.title,
                        clubTargetAccuracyPct: clubCoachAssignment.targetAccuracyPct,
                    } : {}),
                    ...(variant ? { variant } : {}),
                    ...(bettingStructure ? { bettingStructure } : {}),
                    ...(format ? { format } : {}),
                    ...(targetStreet ? { targetStreet, gameMode: 'street' } : {}),
                    ...(targetPosition ? {
                        targetPositions: targetPosition,
                        heroPosition: primaryHeroPosition,
                    } : {}),
                    ...(duelToken ? { duelToken } : {}),
                    ...(duelRole ? { duelRole } : {}),
                    ...(syncedHandId ? { syncedHandId, questionsCount: 10 } : {}),
                    ...(artifactId ? { artifactId } : {}),
                    ...(holding ? { holding } : {}),
                    ...(studyMode ? { studyMode } : {}),
                    ...(exploitPreset ? { exploitPreset } : {}),
                    ...(exploitArchetype ? { exploitArchetype } : {}),
                    ...(ritualMode ? { ritualMode } : {}),
                    ...(replayHandId ? { replayHandId } : {}),
                    ...(drillPackToken ? { drillPackToken } : {}),
                    ...(matchCode ? { matchCode, shotClockSec: shotClockSec || 15 } : {}),
                },
                error: null,
            };
        } catch (error) {
            return {
                config: null,
                field: error?.field,
                error: error?.message || 'This Focused Training Configuration Is Invalid.',
            };
        }
    }, [router.isReady, router.asPath, gameId, syncedHandId, sharedDrillPack, coopStudyRoom, clubCoachAssignment]);

    useEffect(() => {
        if (!router.isReady || !gameId) return;
        if (typeof sessionId === 'string' && sessionId) {
            setResolvedSessionId(sessionId);
            return;
        }
        const launchId = globalThis.crypto?.randomUUID
            ? `session-${globalThis.crypto.randomUUID()}`
            : `session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        setResolvedSessionId(launchId);
        if (router.query.start === '1') {
            // Anchor this launch to the current history entry so refresh can
            // recover its exact attempt while a new Play creates a new entry.
            void router.replace({
                pathname: router.pathname,
                query: { ...router.query, session: launchId },
            }, undefined, { shallow: true, scroll: false }).catch(() => {});
        }
    }, [router.isReady, gameId, sessionId, syncedHandId]);

    // Resolve user ID.
    // 2026-07-19 AUDIT FIX: previously minted `anon-<ts>` ids for logged-out
    // visitors, but useGTOTrainer's question APIs all require a Bearer token
    // (401 otherwise) — anonymous arenas could never load a single question.
    // Redirect to login and return here afterwards (login.js honors ?redirect=).
    useEffect(() => {
        if (!router.isReady) return;
        try {
            const authUser = getAuthUser();
            if (authUser?.id) {
                setUserId(authUser.id);
                setReady(true);
                return;
            }
        } catch (e) {
            // fall through to redirect
        }
        router.replace(`/auth/login?redirect=${encodeURIComponent(router.asPath)}`);
    }, [router.isReady]); // eslint-disable-line react-hooks/exhaustive-deps

    // Clear a stale body lock on exit when no arena owns it.
    useEffect(() => () => { clearBodyScrollLockIfUnheld(); }, []);

    const gameName = game?.name || 'Training Game';
    const presetLaunch = !['custom', 'pack', 'coopRoom', 'assignment', 'duelToken', 'duelRole', 'syncedHandId']
            .some((key) => router.query[key] !== undefined);
    const homeHands = /^[1-9][0-9]?$/.test(String(router.query.hands || ''))
        ? Number(router.query.hands)
        : null;
    const startsWithPreset = Boolean(game && !customLaunch.error && (presetLaunch || !customLaunch.config));
    const initialConfig = useMemo(() => {
        if (!startsWithPreset) return customLaunch.config;
        return {
            ...resolveArenaPresetForGame(game),
            ...customLaunch.config,
            configType: 'catalog-preset',
            ...(homeHands && homeHands <= 50 ? { questionsCount: homeHands } : {}),
        };
    }, [customLaunch.config, game, startsWithPreset, homeHands]);
    const level = parseInt(queryLevel, 10) || 1;
    useEffect(() => {
        if (!startsWithPreset || !userId || !resolvedSessionId) return;
        saveResumableTrainingSession({ ...initialConfig, gameId, gameName, level }, userId);
    }, [startsWithPreset, userId, resolvedSessionId, initialConfig, gameId, gameName, level]);
    // Handle arena exit — await any in-flight mastery sync, then return preserving active context
    const handleExit = useCallback(async () => {
        if (pendingSyncPromiseRef.current) {
            try {
                await Promise.race([
                    pendingSyncPromiseRef.current,
                    new Promise((r) => setTimeout(r, 3500)),
                ]);
            } catch (_) {
                // Best-effort flush before navigation
            }
        }
        const safeReturnTo = sanitizeHubReturnTo(router.query?.returnTo);
        if (safeReturnTo) {
            router.push(safeReturnTo);
            return;
        }
        const fromParam = typeof router.query?.from === 'string' ? router.query.from.trim() : '';
        const sourceParam = typeof router.query?.source === 'string' ? router.query.source.trim() : '';
        if (fromParam === 'leak-finder' || sourceParam === 'leak-finder' || sourceParam.startsWith('personal-assistant') || fromParam.startsWith('personal-assistant')) {
            const leakParam = typeof router.query?.leak === 'string' && router.query.leak.trim()
                ? router.query.leak.trim()
                : (typeof router.query?.leakSlug === 'string' ? router.query.leakSlug.trim() : '');
            router.push(leakParam ? `/hub/personal-assistant/leaks?leak=${encodeURIComponent(leakParam)}` : '/hub/personal-assistant/leaks');
            return;
        }
        if (startsWithPreset && router.query.source === 'training-home') {
            router.push('/hub/training');
            return;
        }
        if (startsWithPreset && router.query.source === 'training-category') {
            router.push(`/hub/training/category/${game.category.toLowerCase()}`);
            return;
        }
        const exitParams = new URLSearchParams();
        for (const key of ['variant', 'bettingStructure', 'format', 'street', 'position', 'source']) {
            const val = router.query?.[key];
            if (typeof val === 'string' && val.trim()) {
                exitParams.set(key, val.trim());
            }
        }
        if (!exitParams.get('street') && typeof router.query?.targetStreet === 'string' && router.query.targetStreet.trim()) {
            exitParams.set('targetStreet', router.query.targetStreet.trim());
        }
        for (const extraKey of ['targetStreet', 'targetPositions', 'hands']) {
            const val = router.query?.[extraKey];
            if (typeof val === 'string' && val.trim()) {
                exitParams.set(extraKey, val.trim());
            }
        }
        const qs = exitParams.toString();
        router.push(qs ? `/hub/training/play/${gameId}?${qs}` : `/hub/training/play/${gameId}`);
    }, [router, gameId, game, startsWithPreset]);

    // Handle session complete
    const handleComplete = useCallback(async (results) => {
        const leakId = typeof router.query?.leak === 'string' && router.query.leak.trim()
            ? router.query.leak.trim()
            : (typeof router.query?.leakSlug === 'string' ? router.query.leakSlug.trim() : '');
        if (!leakId || !results || typeof results !== 'object') return null;

        const questionsAnswered = Number(results.questionsAnswered);
        if (!Number.isFinite(questionsAnswered) || questionsAnswered <= 0) return null;

        const operationId = `arena:${resolvedSessionId || gameId}:${results.level || level}:${results.questionsAnswered}:${results.questionsCorrect}`;
        if (pendingSyncKeyRef.current === operationId && pendingSyncPromiseRef.current) {
            return pendingSyncPromiseRef.current;
        }
        if (submittedLeakOpsRef.current.has(operationId)) return null;

        const syncPromise = (async () => {
            const accessToken = await getFreshAccessToken();
            if (!accessToken) return null;
            if (submittedLeakOpsRef.current.has(operationId)) return null;
            submittedLeakOpsRef.current.add(operationId);

            setLeakReviewSync({
                status: 'saving',
                message: 'Saving Leak Progress...',
                lastResults: results,
            });

            try {
                const res = await authedFetch('/api/assistant/leaks/review', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify({
                        leakId,
                        correct: Number(results.questionsCorrect),
                        total: Number(results.questionsAnswered),
                        operationId: `arena:${resolvedSessionId || gameId}:${results.level || level}:${results.questionsAnswered}:${results.questionsCorrect}`,
                        source: 'training_arena',
                        gameId,
                        sessionId: resolvedSessionId,
                    }),
                });
                const json = await res.json().catch(() => null);
                if (res.status === 403 || json?.blocked === true) {
                    submittedLeakOpsRef.current.delete(operationId);
                    setLeakReviewSync({
                        status: 'rta_blocked',
                        message: 'Leak Progress Paused During Live Play Or Cooldown',
                        lastResults: results,
                    });
                    return json;
                }
                if (res.ok && json?.persisted === true) {
                    const reviewState = json?.state || json?.record || null;
                    const hasExplicitAccuracy = results.accuracy !== null && results.accuracy !== undefined && String(results.accuracy).trim() !== '' && Number.isFinite(Number(results.accuracy));
                    const accuracy = hasExplicitAccuracy
                        ? Math.round(Number(results.accuracy))
                        : (questionsAnswered > 0 ? Math.round((Number(results.questionsCorrect || 0) / questionsAnswered) * 100) : 0);
                    const newStatus = json?.newStatus
                        || (reviewState?.retired === true
                            ? 'retired'
                            : (Number(reviewState?.strongStreak) > 0 ? 'improving' : 'reviewing'));
                    const nextReviewAt = json?.nextReviewAt || reviewState?.dueAt || null;
                    setLeakReviewSync({
                        status: 'saved',
                        message: 'Leak Mastery Synced',
                        lastResults: results,
                    });
                    if (typeof window !== 'undefined') {
                        try {
                            window.sessionStorage?.setItem(
                                'pa_arena_review_receipt_v1',
                                JSON.stringify({
                                    leakId,
                                    gameId,
                                    accuracy,
                                    masterySynced: true,
                                    newStatus,
                                    nextReviewAt,
                                    savedAt: Date.now(),
                                }),
                            );
                        } catch (_) {
                            // Ignore storage write errors in restricted browsing modes
                        }
                        window.dispatchEvent(new Event('pa-leak-review-updated'));
                        window.dispatchEvent(new Event('pa-data-updated'));
                    }
                    return json;
                }
                submittedLeakOpsRef.current.delete(operationId);
                setLeakReviewSync({
                    status: 'error',
                    message: 'Leak Sync Failed',
                    lastResults: results,
                });
                return json;
            } catch (err) {
                submittedLeakOpsRef.current.delete(operationId);
                setLeakReviewSync({
                    status: 'error',
                    message: 'Leak Sync Failed',
                    lastResults: results,
                });
                return null;
            } finally {
                if (pendingSyncKeyRef.current === operationId) {
                    pendingSyncKeyRef.current = null;
                    pendingSyncPromiseRef.current = null;
                }
            }
        })();

        pendingSyncKeyRef.current = operationId;
        pendingSyncPromiseRef.current = syncPromise;
        return syncPromise;
    }, [router.query?.leak, router.query?.leakSlug, resolvedSessionId, gameId, level]);

    if (router.isReady && gameId && (!game || customLaunch.error)) {
        return (
            <main className="sp-training-state">
                <section className="sd-panel" role="alert">
                    <h1 className="sd-section-title">{pt ? 'Não foi possível iniciar o treino' : 'Training Launch Unavailable'}</h1>
                    <p>{pt ? portugueseLaunchError(customLaunch) : customLaunch.error || 'This Training Game Could Not Be Found.'}</p>
                    <button
                        type="button"
                        className="sd-button sd-primary"
                        onClick={() => router.replace('/hub/training')}
                    >
                        {pt ? 'Voltar aos treinos' : 'Return To Training'}
                    </button>
                </section>
            </main>
        );
    }

    if (!router.isReady || !gameId || !ready || !resolvedSessionId) {
        return (
            <main className="sp-training-state">
                <div className="sd-panel" role="status">
                    <p className="sd-section-title">{pt ? 'Preparando o treino…' : 'Preparing Your Training Session…'}</p>
                </div>
            </main>
        );
    }

    const duelToken = typeof router.query.duelToken === 'string' ? router.query.duelToken.trim() : '';
    const queryExploitArchetype = typeof router.query.exploitArchetype === 'string' && router.query.exploitArchetype.trim()
        ? router.query.exploitArchetype.trim()
        : (typeof router.query.archetype === 'string' && router.query.archetype.trim()
            ? router.query.archetype.trim()
            : (typeof router.query.exploit === 'string' && router.query.exploit.trim()
                ? router.query.exploit.trim()
                : null));
    const queryMatchCode = typeof router.query.matchCode === 'string' && router.query.matchCode.trim()
        ? router.query.matchCode.trim().toUpperCase()
        : null;
    const rawQueryRitual = typeof router.query.ritual === 'string' ? router.query.ritual.trim().toLowerCase() : '';
    const queryRitualMode = rawQueryRitual === 'warmup' || rawQueryRitual === 'cooldown' ? rawQueryRitual : null;
    const queryReplayHandId = typeof router.query.replayHandId === 'string' && router.query.replayHandId.trim()
        ? router.query.replayHandId.trim()
        : null;
    const validatedReturnTo = sanitizeHubReturnTo(router.query.returnTo);
    const queryFrom = typeof router.query.from === 'string' ? router.query.from.trim() : '';
    const querySource = typeof router.query.source === 'string' ? router.query.source.trim() : '';
    const queryLeak = typeof router.query.leak === 'string' && router.query.leak.trim()
        ? router.query.leak.trim()
        : (typeof router.query.leakSlug === 'string' ? router.query.leakSlug.trim() : '');
    const isPersonalAssistantOrigin = queryFrom === 'leak-finder'
        || queryFrom.startsWith('personal-assistant')
        || querySource === 'leak-finder'
        || querySource.startsWith('personal-assistant')
        || Boolean(queryLeak);
    const isFromPersonalAssistant = isPersonalAssistantOrigin;
    const personalAssistantReturnHref = validatedReturnTo || (
        queryLeak
            ? `/hub/personal-assistant/leaks?leak=${encodeURIComponent(queryLeak)}`
            : '/hub/personal-assistant/leaks'
    );
    const syncedHandReturnHref = validatedReturnTo || (
        querySource === 'personal-assistant-live-spot' || isPersonalAssistantOrigin
            ? personalAssistantReturnHref
            : querySource === 'hand-history-upload'
                ? '/hub/training/hand-history-upload'
                : '/hub/training/live-hud-sync'
    );
    const assistantLabel = pt ? '← Voltar ao assistente pessoal' : '← Return To Personal Assistant';
    const syncedHandReturnLabel = (querySource === 'personal-assistant-live-spot' || isPersonalAssistantOrigin)
        ? assistantLabel
        : querySource === 'hand-history-upload'
            ? (pt ? '← Voltar à revisão de mãos' : '← Return To Hand History Review')
            : (pt ? '← Voltar à sincronização ao vivo' : '← Return To Live Hand Sync');
    const reference = matchesHandReference(serverSyncedHand, syncedHandId, gameId, resolvedSessionId)
        ? serverSyncedHand
        : null;

    return (
        <>
            <Head>
                <title>{pt ? `${trainingPortugueseTitle(gameId) || gameName} - Nível ${level} | Treinos Smarter.Poker` : `${gameName} - Level ${level} | Smarter.Poker GTO Training`}</title>
                <meta name="description" content={pt ? `Pratique ${trainingPortugueseTitle(gameId) || gameName} no nível ${level} da Smarter.Poker.` : `Play ${gameName} Level ${level} in the Smarter.Poker GTO Training Arena with instant solver EV feedback and leak diagnostics.`} />
                <link rel="canonical" href={`https://smarter.poker/hub/training/arena/${encodeURIComponent(String(gameId || ''))}`} />
            </Head>
            {/* The page draws under the iPhone status bar like every other page here. */}
            <div aria-hidden="true" data-testid="arena-status-bar-space" style={{ height: 'env(safe-area-inset-top, 0px)', background: '#030b14' }} />
            {isPersonalAssistantOrigin && !syncedHandId && (
                <div
                    data-pa-return-banner="true"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        overflowWrap: 'anywhere',
                        gap: 10,
                        padding: '8px 16px',
                        background: 'linear-gradient(180deg, #091727 0%, #030b14 100%)',
                        borderBottom: '1px solid rgba(103, 232, 249, 0.35)',
                        color: '#e6f3ff',
                        fontSize: 12,
                        fontWeight: 700,
                        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        zIndex: 50,
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span>
                            {pt ? 'Treino de erros do assistente pessoal' : '◆ Focused Personal Assistant Leak Drill Active'}
                        </span>
                        {leakReviewSync.status !== 'idle' && (
                            <span
                                data-testid="pa-leak-review-sync-pill"
                                data-sync-status={leakReviewSync.status}
                                role="status"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '3px 10px',
                                    borderRadius: 0,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    background: leakReviewSync.status === 'saved'
                                        ? 'rgba(244, 248, 255, 0.2)'
                                        : leakReviewSync.status === 'error' || leakReviewSync.status === 'rta_blocked'
                                            ? 'rgba(239, 68, 68, 0.2)'
                                            : 'rgba(14, 165, 233, 0.2)',
                                    border: leakReviewSync.status === 'saved'
                                        ? '1px solid rgba(92, 200, 251, 0.5)'
                                        : leakReviewSync.status === 'error' || leakReviewSync.status === 'rta_blocked'
                                            ? '1px solid rgba(248, 113, 113, 0.5)'
                                            : '1px solid rgba(103, 232, 249, 0.45)',
                                    color: leakReviewSync.status === 'saved'
                                        ? '#f4f8ff'
                                        : leakReviewSync.status === 'error' || leakReviewSync.status === 'rta_blocked'
                                            ? '#fca5a5'
                                            : '#bae6fd',
                                }}
                            >
                                <span>{pt ? ({
                                    saving: 'Salvando progresso…',
                                    saved: 'Progresso sincronizado',
                                    rta_blocked: 'Progresso pausado durante o jogo ou o intervalo de segurança',
                                    error: 'Falha ao sincronizar o progresso',
                                })[leakReviewSync.status] : leakReviewSync.message}</span>
                                {leakReviewSync.status === 'error' && leakReviewSync.lastResults && (
                                    <button
                                        type="button"
                                        data-testid="pa-leak-review-retry-btn"
                                        onClick={() => {
                                            void handleComplete(leakReviewSync.lastResults);
                                        }}
                                        style={{
                                            background: 'rgba(248, 113, 113, 0.22)',
                                            color: '#fecaca',
                                            border: '1px solid rgba(248, 113, 113, 0.6)',
                                            borderRadius: 0,
                                            minHeight: 44,
                                            padding: '10px 14px',
                                            fontSize: 12,
                                            fontWeight: 800,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {pt ? 'Tentar salvar de novo' : 'Retry Save'}
                                    </button>
                                )}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        data-testid="pa-return-banner-btn"
                        onClick={handleExit}
                        style={{
                            background: 'rgba(131, 222, 255, 0.1)',
                            border: '1px solid rgba(131, 222, 255, 0.35)',
                            borderRadius: 8,
                            color: '#83deff',
                            fontWeight: 800,
                            fontSize: 12,
                            minHeight: 44,
                            padding: '10px 14px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                        }}
                    >
                        {assistantLabel}
                    </button>
                </div>
            )}
            {syncedHandId && (
                <div
                    data-synced-hand-banner="true"
                    data-synced-hand-id={reference?.handId}
                    data-synced-hand-verified={reference ? 'true' : 'pending'}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        columnGap: 12,
                        padding: '8px 16px',
                        background: '#102341',
                        borderBottom: '1px solid #506789',
                        color: '#f0f6ff',
                        fontSize: 14,
                        lineHeight: 1.45,
                        overflowWrap: 'anywhere',
                    }}
                >
                    <span role="status">
                        {reference ? (
                            <>
                                <strong>{pt ? 'Mão sem pontuação' : 'Ungraded Hand'}</strong> · {reference.heroCards.join(' ')}
                                {reference.boardCards.length > 0 && ` · ${pt ? 'Mesa' : 'Board'} ${reference.boardCards.join(' ')}`}
                                <br />
                                {pt ? 'Só as 10 perguntas separadas valem pontos.' : 'Only The 10 Separate Questions Count.'}
                            </>
                        ) : pt ? 'Mão indisponível até a verificação.' : 'Hand Reference Unavailable Until Verified.'}
                    </span>
                    <a
                        href={syncedHandReturnHref}
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            minHeight: 44,
                            color: '#b3deff',
                            fontWeight: 700,
                        }}
                    >
                        {syncedHandReturnLabel}
                    </a>
                </div>
            )}
            {sharedDrillPack && (
                <div
                    data-shared-drill-pack-banner="true"
                    data-shared-pack-title={sharedDrillPack.title}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        overflowWrap: 'anywhere',
                        gap: 10,
                        padding: '8px 16px',
                        background: 'linear-gradient(180deg, #091727 0%, #030b14 100%)',
                        borderBottom: '1px solid #688299',
                        color: '#e6f3ff',
                        fontSize: 12,
                        fontWeight: 700,
                        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        zIndex: 50,
                    }}
                >
                    <span>
                        {pt ? 'Série compartilhada' : '◆ Shared Study Group Drill Pack Active'} · {studyLabel(sharedDrillPack, pt)}
                    </span>
                    <a
                        href="/hub/training/drill-builder"
                        style={{
                            color: '#83deff',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: 12,
                        }}
                    >
                        {pt ? 'Personalizar série →' : 'Customize Pack In Drill Builder →'}
                    </a>
                </div>
            )}
            {coopStudyRoom && (
                <div
                    data-coop-study-room-banner="true"
                    data-coop-room-id={coopStudyRoom.roomId}
                    data-coop-coach-name={coopStudyRoom.coachName}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        overflowWrap: 'anywhere',
                        gap: 10,
                        padding: '8px 16px',
                        background: 'linear-gradient(180deg, #13253a 0%, #091727 55%, #060e18 100%)',
                        borderBottom: '1px solid #56d8ff',
                        color: '#f4fbff',
                        fontSize: 12,
                        fontWeight: 800,
                        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        zIndex: 50,
                    }}
                >
                    <span>
                        {pt ? 'Sala de estudo ao vivo ·' : '★ Real-Time CO-Op Study Room Active · Host:'} {pt && coopStudyRoom.coachName === 'Club Study Host' ? 'Anfitrião do clube' : coopStudyRoom.coachName} · {studyLabel(coopStudyRoom, pt)}
                    </span>
                    <a
                        href="/hub/training/coach-mode"
                        style={{
                            color: '#83deff',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: 12,
                        }}
                    >
                        {pt ? 'Voltar à transmissão →' : 'Return To Coach Broadcast →'}
                    </a>
                </div>
            )}
            {clubCoachAssignment && (
                <div
                    data-club-assignment-banner="true"
                    data-club-assignment-id={clubCoachAssignment.assignmentId}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        overflowWrap: 'anywhere',
                        gap: 10,
                        padding: '8px 16px',
                        background: 'linear-gradient(180deg, #13253a 0%, #091727 55%, #060e18 100%)',
                        borderBottom: '1px solid #688299',
                        color: '#f4fbff',
                        fontSize: 12,
                        fontWeight: 800,
                        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        zIndex: 50,
                    }}
                >
                    <span>
                        {pt ? 'Tarefa semanal' : '◆ Club Coach Weekly Assignment'} · {clubCoachAssignment.clubName} ({pt && clubCoachAssignment.coachName === 'Head Club Coach' ? 'Treinador do clube' : clubCoachAssignment.coachName})
                        {' · '}{pt ? 'Meta:' : 'Target:'} {clubCoachAssignment.targetAccuracyPct}% {pt ? 'de acertos' : 'Accuracy'}
                    </span>
                    <a
                        href="/hub/training/leaderboard"
                        style={{
                            color: '#83deff',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: 12,
                        }}
                    >
                        {pt ? 'Ver classificação do clube →' : 'View Club Leaderboard →'}
                    </a>
                </div>
            )}
            {duelToken && (
                <div
                    data-arena-duel-bar="true"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        overflowWrap: 'anywhere',
                        gap: 10,
                        padding: '8px 16px',
                        background: 'linear-gradient(90deg, rgba(14, 165, 233, 0.22), rgba(30, 58, 138, 0.35))',
                        borderBottom: '1px solid rgba(103, 232, 249, 0.45)',
                        color: '#f0f9ff',
                        fontSize: 12,
                        fontWeight: 700,
                        fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        zIndex: 50,
                    }}
                >
                    <span>
                        {pt ? 'Duelo assíncrono · Mesmas situações na mesma ordem. O servidor calcula os pontos.' : '◆ Signed Asynchronous Duel Active · Identical Canonical Scenario Sequence & Server Grading'}
                    </span>
                    <a
                        href={`/hub/training/pvp-lobby?duelToken=${encodeURIComponent(duelToken)}`}
                        style={{
                            color: '#7dd3fc',
                            textDecoration: 'none',
                            fontWeight: 800,
                            fontSize: 12,
                        }}
                    >
                        {pt ? 'Ver placar verificado →' : 'View Verified Two-Player Scoreboard →'}
                    </a>
                </div>
            )}
            <ArenaErrorBoundary pt={pt}>
                <PortugueseArena.Provider value={pt}>
                    <GodModeArena
                        key={syncedHandId || undefined}
                        userId={userId}
                        gameId={gameId}
                        gameName={gameName}
                        level={level}
                        sessionId={resolvedSessionId}
                        initialConfig={initialConfig}
                        presetOnly={startsWithPreset}
                        exploitArchetype={queryExploitArchetype}
                        matchCode={queryMatchCode}
                        ritualMode={queryRitualMode}
                        replayHandId={queryReplayHandId}
                        onComplete={handleComplete}
                        onExit={handleExit}
                        exitLabel={isFromPersonalAssistant ? assistantLabel : undefined}
                    />
                </PortugueseArena.Provider>
            </ArenaErrorBoundary>
            {fetchError && <ErrorBanner message={fetchError} onRetry={() => setFetchError(null)} />}
            <ConnectionToast />
        </>
    );
}
