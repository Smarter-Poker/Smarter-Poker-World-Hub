import { useCallback, useEffect, useRef } from 'react';

/**
 * Pure helper unifying the keyboard-lock contract across all solo Trivia modes
 * (endless, survival-game, mixed, time-attack, and [mode]).
 *
 * Gameplay answer hotkeys (1-4 / A-D / Enter) must never fire while a session
 * is paused, a settings panel is open, or a blocking modal dialog is visible.
 */
export function shouldAllowGameplayKeyboard({
    enabled = true,
    isPaused = false,
    showSettingsPanel = false,
    hasBlockingModal = false,
} = {}) {
    return Boolean(enabled && !isPaused && !showSettingsPanel && !hasBlockingModal);
}

/**
 * Shared timeout registry that automatically clears every pending timer on
 * unmount so mode transitions can never fire stale state updates.
 */
export function useManagedTimeouts() {
    const timersRef = useRef(new Set());

    const clearAll = useCallback(() => {
        for (const id of timersRef.current) {
            window.clearTimeout(id);
        }
        timersRef.current.clear();
    }, []);

    const schedule = useCallback((fn, delayMs) => {
        const id = window.setTimeout(() => {
            timersRef.current.delete(id);
            fn();
        }, delayMs);
        timersRef.current.add(id);
        return id;
    }, []);

    const cancel = useCallback((id) => {
        if (!id) return;
        window.clearTimeout(id);
        timersRef.current.delete(id);
    }, []);

    useEffect(() => clearAll, [clearAll]);

    return { schedule, cancel, clearAll };
}

/**
 * Shared account-switch isolation guard. Fires `onAccountChange(prevId, nextId)`
 * whenever the authenticated user transitions A -> B or A -> null without
 * firing spuriously on initial mount.
 */
export function useAccountSwitchGuard(userId, onAccountChange) {
    const prevUserIdRef = useRef(undefined);
    const handlerRef = useRef(onAccountChange);
    handlerRef.current = onAccountChange;

    useEffect(() => {
        const normalized = userId || null;
        if (prevUserIdRef.current === undefined) {
            prevUserIdRef.current = normalized;
            return;
        }
        if (prevUserIdRef.current !== normalized) {
            const previous = prevUserIdRef.current;
            prevUserIdRef.current = normalized;
            handlerRef.current?.(previous, normalized);
        }
    }, [userId]);
}

/**
 * Unified solo-mode Trivia session shell hook.
 *
 * Provides consistent keyboard-lock evaluation, unmount-safe managed timers,
 * and cross-account state reset orchestration across solo gameplay routes.
 */
export function useTriviaSessionShell({
    userId = null,
    enabled = true,
    isPaused = false,
    showSettingsPanel = false,
    hasBlockingModal = false,
    onAccountSwitch,
} = {}) {
    const timers = useManagedTimeouts();

    useAccountSwitchGuard(userId, (previousUserId, nextUserId) => {
        timers.clearAll();
        onAccountSwitch?.(previousUserId, nextUserId);
    });

    const keyboardActive = shouldAllowGameplayKeyboard({
        enabled,
        isPaused,
        showSettingsPanel,
        hasBlockingModal,
    });

    return {
        keyboardActive,
        scheduleTimeout: timers.schedule,
        cancelTimeout: timers.cancel,
        clearAllTimeouts: timers.clearAll,
    };
}

export default useTriviaSessionShell;
