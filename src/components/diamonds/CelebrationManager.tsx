/* ═══════════════════════════════════════════════════════════════════════════
   DIAMOND CELEBRATION SYSTEM
   A paid reward, shown on the one reward card every pop-up uses.
   ═══════════════════════════════════════════════════════════════════════════ */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import RewardPop, { rewardArt } from '../rewards/RewardPop';
import pop from '../rewards/RewardPop.module.css';

interface CelebrationData {
    id: string;
    reward_id?: string;
    diamonds: number;
    rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    multiplier: number;
    message?: React.ReactNode;
}

/** How long each stays, in milliseconds, and the piece that stands on the table. */
const DURATION = { common: 3200, uncommon: 3600, rare: 4000, epic: 4500, legendary: 5200 };
const PIECE = { common: 'diamonds', uncommon: 'diamonds', rare: 'medal', epic: 'stamp19', legendary: 'stamp6' };

function CelebrationPopup({
    celebration,
    onDismiss,
}: {
    celebration: CelebrationData;
    onDismiss: () => void;
}) {
    const { rarity, diamonds, multiplier, message } = celebration;
    const duration = DURATION[rarity];
    const dismissRef = useRef(onDismiss);
    dismissRef.current = onDismiss;

    useEffect(() => {
        const timer = setTimeout(() => dismissRef.current(), duration);
        return () => clearTimeout(timer);
    }, [duration]);

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                margin: 'auto',
                width: 'fit-content',
                height: 'fit-content',
                zIndex: 10160,
            }}
        >
            <RewardPop
                label="Reward Earned"
                place="center"
                src={rewardArt(PIECE[rarity])}
                gems={PIECE[rarity] !== 'diamonds'}
                onDismiss={onDismiss}
                dismissLabel="Dismiss Reward"
            >
                <strong role="status" className={pop.title}>{message}</strong>
                <p className={pop.prize}>
                    <b>+{diamonds.toLocaleString('en-US')} {diamonds === 1 ? 'Diamond' : 'Diamonds'}</b>
                    {multiplier > 1 && <>{multiplier}x Streak Bonus</>}
                </p>
                <button type="button" className={pop.primary} onClick={onDismiss}>Continue</button>
            </RewardPop>
        </div>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// CELEBRATION MANAGER — Handles queue of celebrations
// ═══════════════════════════════════════════════════════════════════════════

export function CelebrationManager() {
    const [queue, setQueue] = useState<CelebrationData[]>([]);
    const [currentCelebration, setCurrentCelebration] = useState<CelebrationData | null>(null);

    // Listen for diamond reward events
    useEffect(() => {
        const handleReward = (e: CustomEvent) => {
            const data = e.detail as Partial<CelebrationData> | undefined;
            const diamonds = Number(data?.diamonds);
            if (!data || !Number.isFinite(diamonds) || diamonds <= 0) return;

            const celebration: CelebrationData = {
                ...data,
                id: data.id || `${Date.now()}-${Math.random()}`,
                diamonds,
                rarity: data.rarity && data.rarity in DURATION ? data.rarity : 'common',
                multiplier: Number(data.multiplier) > 0 ? Number(data.multiplier) : 1,
                message: data.message || 'Diamonds Earned',
            };

            setQueue(prev => {
                // De-dupe: the same reward may be dispatched on both event names
                if (data.id && prev.some(c => c.id === data.id)) return prev;
                return [...prev, celebration];
            });
        };

        window.addEventListener('diamond-reward', handleReward as EventListener);
        window.addEventListener('diamond-celebration', handleReward as EventListener);

        return () => {
            window.removeEventListener('diamond-reward', handleReward as EventListener);
            window.removeEventListener('diamond-celebration', handleReward as EventListener);
        };
    }, []);

    // Process queue
    useEffect(() => {
        if (!currentCelebration && queue.length > 0) {
            const [next, ...rest] = queue;
            setCurrentCelebration(next);
            setQueue(rest);
        }
    }, [queue, currentCelebration]);

    const handleDismiss = useCallback(() => {
        setCurrentCelebration(null);
    }, []);

    if (!currentCelebration) return null;

    return (
        <>
            {/* Backdrop */}
            <div
                onClick={handleDismiss}
                style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'radial-gradient(ellipse at 50% 46%, #06305fd9, #01060fe6 70%)',
                    backdropFilter: 'blur(4px)',
                    zIndex: 10155,
                    animation: 'fadeIn 0.3s ease-out',
                }}
            />

            {/* Popup — keyed by id so each celebration remounts with fresh state */}
            <CelebrationPopup
                key={currentCelebration.id}
                celebration={currentCelebration}
                onDismiss={handleDismiss}
            />

            <style>{`
                @keyframes fadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
            `}</style>
        </>
    );
}

// ═══════════════════════════════════════════════════════════════════════════
// HOOK FOR TRIGGERING CELEBRATIONS
// ═══════════════════════════════════════════════════════════════════════════

export function useCelebration() {
    const celebrate = useCallback((data: Partial<CelebrationData>) => {
        const event = new CustomEvent('diamond-celebration', { detail: data });
        window.dispatchEvent(event);
    }, []);

    return { celebrate };
}

export default CelebrationManager;
