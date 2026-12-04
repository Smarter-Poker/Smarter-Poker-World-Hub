import { useEffect, useRef } from 'react';
import { resolveTriviaKeyAction } from '../lib/trivia/keyboardControlsModel.mjs';
import { toggleMute, unlockTriviaAudio } from '../lib/trivia/triviaAudio';

export { resolveTriviaKeyAction };

export const TRIVIA_SHORTCUTS_EVENT = 'sp:trivia-shortcuts-toggle';

export default function useTriviaKeyboardControls({
    enabled = true,
    optionCount = 4,
    canSelect = false,
    canAdvance = false,
    eliminatedIndices = [],
    onSelectOption,
    onAdvance,
    onPrev,
    onNext,
    onToggleMute,
    onToggleHelp,
}) {
    const latestRef = useRef({
        enabled,
        optionCount,
        canSelect,
        canAdvance,
        eliminatedIndices,
        onSelectOption,
        onAdvance,
        onPrev,
        onNext,
        onToggleMute,
        onToggleHelp,
    });
    latestRef.current = {
        enabled,
        optionCount,
        canSelect,
        canAdvance,
        eliminatedIndices,
        onSelectOption,
        onAdvance,
        onPrev,
        onNext,
        onToggleMute,
        onToggleHelp,
    };

    // Silently unlock Web Audio on first user gesture (iOS Safari requirement).
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        let unlocked = false;
        const handleFirstGesture = () => {
            if (unlocked) return;
            unlocked = true;
            unlockTriviaAudio();
            window.removeEventListener('pointerdown', handleFirstGesture);
            window.removeEventListener('keydown', handleFirstGesture);
        };
        window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
        window.addEventListener('keydown', handleFirstGesture, { passive: true });
        return () => {
            window.removeEventListener('pointerdown', handleFirstGesture);
            window.removeEventListener('keydown', handleFirstGesture);
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const onKeyDown = (event) => {
            const cfg = latestRef.current;
            const action = resolveTriviaKeyAction(event, {
                optionCount: cfg.enabled ? cfg.optionCount : 0,
                canSelect: Boolean(cfg.enabled && cfg.canSelect),
                canAdvance: Boolean(cfg.enabled && cfg.canAdvance),
                eliminatedIndices: cfg.eliminatedIndices,
                allowArrows: Boolean(cfg.enabled && (cfg.onPrev || cfg.onNext)),
            });
            if (!action) return;
            if (action.type === 'select' && cfg.enabled && typeof cfg.onSelectOption === 'function') {
                event.preventDefault();
                cfg.onSelectOption(action.index);
            } else if (action.type === 'advance' && cfg.enabled && typeof cfg.onAdvance === 'function') {
                event.preventDefault();
                cfg.onAdvance();
            } else if (action.type === 'prev' && cfg.enabled && typeof cfg.onPrev === 'function') {
                event.preventDefault();
                cfg.onPrev();
            } else if (action.type === 'next' && cfg.enabled && typeof cfg.onNext === 'function') {
                event.preventDefault();
                cfg.onNext();
            } else if (action.type === 'mute') {
                event.preventDefault();
                if (typeof cfg.onToggleMute === 'function') cfg.onToggleMute();
                else toggleMute();
            } else if (action.type === 'help') {
                event.preventDefault();
                if (typeof cfg.onToggleHelp === 'function') cfg.onToggleHelp();
                else window.dispatchEvent(new CustomEvent(TRIVIA_SHORTCUTS_EVENT));
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);
}
