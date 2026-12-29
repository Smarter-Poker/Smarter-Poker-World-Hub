import { savedLanguage, watchLanguage } from '../../../lib/training/lessonLanguage.mjs';
import { portugueseCatalog } from '../../../lib/training/catalogPortuguese.mjs';
import React, { useEffect, useState } from 'react';
import GTOQuestionCard from '../GTOQuestionCard';
import PlayingCard from '../../poker/PlayingCard';
import { exactQuestionCards, recordedSeatStackBb } from '../../../lib/training/questionPresentation.mjs';
import {
    getClubArenaTheme,
    fetchClubArenaThemeFromSupabase,
    readCachedArenaAvatar,
    fetchClubArenaAvatarFromSupabase,
    onClubArenaThemeChange,
} from '../../../lib/clubArenaTheme';

function recordedAmount(value) {
    if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

const normalizeText = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Mental-game and card-counting concepts retain their authored context and signed choices.
 * A Club Arena hand readout appears only for recorded hand fields; a missing
 * position, balance, pot or holding never acquires a sample value.
 */
export default function PsychologyTiltControlUI({
    gameId,
    gameName = 'Mental Game',
    question,
    onAnswer,
    showFeedback,
    answerSaveState = 'ready',
    feedbackResult,
    explanation,
    questionNumber,
    totalQuestions,
    level,
    onNextHand,
    onExit = null,
    isFocused = true,
}) {
    const scenario = question?.scenario || {};
    const [language, setLanguage] = useState(savedLanguage);
    useEffect(() => {
        if ((scenario.isConceptQuestion || scenario.isPsychology) && typeof window !== 'undefined' && window.addEventListener) {
            return watchLanguage(setLanguage);
        }
    }, [scenario.isConceptQuestion, scenario.isPsychology]);
    const pt = language === 'pt' ? portugueseCatalog(gameId, question) : null;
    const heroPos = typeof scenario.heroPosition === 'string' ? scenario.heroPosition.trim().toUpperCase() : '';
    const villainPos = typeof scenario.villainPosition === 'string' ? scenario.villainPosition.trim().toUpperCase() : '';
    const heroCards = exactQuestionCards(question?.heroCards ?? scenario.heroCards ?? scenario.heroHand);
    const boardCards = exactQuestionCards(question?.boardCards ?? scenario.boardCards ?? scenario.board);
    const potBb = recordedAmount(scenario.pot);
    // stackDepth is an effective cap, not either player's recorded balance.
    const heroStackBb = (heroPos ? recordedSeatStackBb(scenario, heroPos) : null)
        ?? recordedAmount(scenario.heroStackBb ?? scenario.heroStack);
    const villainStackBb = (villainPos ? recordedSeatStackBb(scenario, villainPos) : null)
        ?? recordedAmount(scenario.villainStackBb ?? scenario.villainStack);
    const hasRecordedHand = Boolean(heroPos || villainPos || heroCards.length || boardCards.length
        || potBb !== null || heroStackBb !== null || villainStackBb !== null);
    const [arenaTheme, setArenaTheme] = useState(null);
    const [arenaAvatarUrl, setArenaAvatarUrl] = useState(null);

    useEffect(() => {
        if (!hasRecordedHand) return undefined;
        let alive = true;
        setArenaTheme(getClubArenaTheme('6max'));
        const cachedAvatar = readCachedArenaAvatar();
        if (cachedAvatar) setArenaAvatarUrl(cachedAvatar);
        fetchClubArenaThemeFromSupabase('6max').then((fresh) => {
            if (alive && fresh) setArenaTheme(fresh);
        }).catch(() => {});
        fetchClubArenaAvatarFromSupabase().then((freshAvatar) => {
            if (alive && freshAvatar) setArenaAvatarUrl(freshAvatar);
        }).catch(() => {});
        const unsub = onClubArenaThemeChange((nextTheme) => {
            if (!alive) return;
            setArenaTheme(nextTheme);
            const nextAvatar = readCachedArenaAvatar();
            if (nextAvatar) setArenaAvatarUrl(nextAvatar);
        }, '6max');
        return () => {
            alive = false;
            unsub();
        };
    }, [hasRecordedHand]);

    if (!question) return null;

    const tiltMeta = question.metadata || {};
    const promptText = normalizeText(question.question);
    const contextParts = [];
    for (const value of [scenario.description, scenario.context, scenario.action]) {
        if (typeof value !== 'string' || !value.trim()) continue;
        const normalized = normalizeText(value);
        if (promptText.includes(normalized) || contextParts.some(part => normalizeText(part).includes(normalized))) continue;
        contextParts.push(value.trim());
    }
    const isComparison = gameId === 'adv-002' && scenario.isSuitComparison === true;
    const scenarioDescription = pt?.context || (isComparison ? '' : contextParts.join('\n\n'));
    const seats = [
        { role: 'Opponent', position: villainPos, stack: villainStackBb, avatar: '/avatars/table/free_business.webp' },
        { role: 'Hero', position: heroPos, stack: heroStackBb, avatar: arenaAvatarUrl || '/avatars/table/free_cowboy.webp' },
    ].filter(seat => seat.position || seat.stack !== null);

    return (
        <div
            className="smarterdesign"
            lang={pt ? 'pt' : undefined}
            data-training-game-id={gameId}
            data-training-ui="psychology-scenario"
            data-training-question-kind={hasRecordedHand ? 'recorded-hand' : 'standalone-concept'}
            style={{
                width: '100%', maxWidth: 1120, minWidth: 0, margin: '0 auto',
                display: 'flex', flexDirection: 'column', gap: 10,
                fontFamily: "var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
        >
            <div className="sd-panel" style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                flexWrap: 'wrap', gap: 10, padding: '8px 14px',
            }}>
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--sd-white-ink)' }}>{pt?.title || gameName}</span>
                    {gameId === 'adv-013' && scenario.isExactArithmetic === true && (
                        <span style={{ fontSize: 13, color: 'var(--sd-ice)' }}>{pt ? 'AKs = mesmo naipe · AKo = naipes diferentes' : 'AKs = Suited · AKo = Offsuit'}</span>
                    )}
                    {tiltMeta.tiltLevel && (
                        <span data-psychology-tilt-badge="true" style={{ fontSize: 12, fontWeight: 700, color: 'var(--sd-ice)' }}>
                            {[`Pressure: ${tiltMeta.tiltLevel}`, tiltMeta.emotionalState, tiltMeta.triggerType].filter(Boolean).join(' · ')}
                        </span>
                    )}
                </div>
                {typeof onExit === 'function' && (
                    <button
                        type="button"
                        className="sd-button"
                        data-psychology-exit-btn="true"
                        onClick={onExit}
                        style={{ minHeight: 44, minWidth: 74, padding: '8px 14px', flexShrink: 0 }}
                    >
                        {pt ? '← Sair' : '← Exit'}
                    </button>
                )}
            </div>

            <div className="sd-panel" style={{ padding: 0, minWidth: 0 }}>
                {hasRecordedHand && (
                    <section
                        data-club-arena-table-stage="true"
                        data-club-arena-racetrack="true"
                        aria-label="Recorded Hand"
                        style={{
                            position: 'relative', display: 'flex', flexDirection: 'column', gap: 12,
                            padding: '14px clamp(12px, 3vw, 28px)', overflow: 'hidden',
                            background: '#061420', borderBottom: '1px solid var(--sd-silver-dim)',
                        }}
                    >
                        <div aria-hidden="true" style={{
                            position: 'absolute', inset: 0,
                            backgroundImage: `url("${arenaTheme?.feltUrl || '/hub/club-arena/assets/skin_carbon_ion-CEYiGucA-v6.png'}")`,
                            backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.44, pointerEvents: 'none',
                        }} />
                        {potBb !== null && (
                            <div style={{ position: 'relative', alignSelf: 'center', padding: '6px 14px', background: '#061420', color: 'var(--sd-white-ink)', fontWeight: 800 }}>
                                Pot {potBb} BB
                            </div>
                        )}
                        {boardCards.length > 0 && (
                            <div aria-label="Board Cards" style={{ position: 'relative', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 4 }}>
                                {boardCards.map((card, index) => <PlayingCard arena key={`${card}-${index}`} card={card} width={38} style={{ boxShadow: 'none' }} />)}
                            </div>
                        )}
                        {seats.length > 0 && (
                            <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
                                {seats.map(seat => (
                                    <div key={seat.role} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        {seat.position && <img src={seat.avatar} alt={`${seat.role} ${seat.position} Seat`} width={48} height={48} style={{ objectFit: 'contain' }} />}
                                        <div style={{ padding: '6px 10px', background: '#061420', color: 'var(--sd-white-ink)', lineHeight: 1.5 }}>
                                            <div style={{ fontSize: 12, fontWeight: 800 }}>{seat.role}{seat.position ? ` · ${seat.position}` : ''}</div>
                                            {seat.stack !== null && <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--sd-ice)' }}>{seat.stack} BB</div>}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {heroCards.length > 0 && (
                            <div aria-label="Hero Cards" style={{ position: 'relative', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                                <span style={{ marginRight: 6, color: 'var(--sd-silver)', fontSize: 12, fontWeight: 700 }}>Your Hand</span>
                                {heroCards.map((card, index) => <PlayingCard arena key={`${card}-${index}`} card={card} width={38} style={{ boxShadow: 'none' }} />)}
                            </div>
                        )}
                    </section>
                )}
                {isComparison && (
                    <div role="group" aria-label={pt ? 'Flop e mãos alternativas' : 'Flop And Alternative Holdings'} style={{
                        display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center',
                        background: '#071929', padding: '10px 4px', borderRadius: 6,
                    }}>
                        {[['Flop', scenario.flopText], ['A', scenario.holdingA], ['B', scenario.holdingB]].map(([label, text]) => (
                            <div key={label} role="group" aria-label={label + ' ' + text}
                                data-comparison-cards={text}
                                style={{ display: 'grid', gap: 4, justifyItems: 'center', color: 'var(--sd-ice)', fontWeight: 800 }}>
                                <span>{label}</span>
                                <div style={{ display: 'flex', gap: 2 }}>
                                    {String(text || '').split(' ').map(card => (
                                        <PlayingCard arena key={card} card={card} width={32} style={{ boxShadow: 'none' }} />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                <GTOQuestionCard
                    gameId={gameId}
                    question={question}
                    scenarioDescription={scenarioDescription}
                    portuguesePrompt={pt?.prompt}
                    level={level}
                    questionNumber={questionNumber}
                    totalQuestions={totalQuestions}
                    onAnswer={onAnswer}
                    showFeedback={showFeedback}
                    answerSaveState={answerSaveState}
                    feedbackResult={feedbackResult}
                    explanation={explanation}
                    onNextHand={onNextHand}
                    isFocused={isFocused}
                />
            </div>
        </div>
    );
}
