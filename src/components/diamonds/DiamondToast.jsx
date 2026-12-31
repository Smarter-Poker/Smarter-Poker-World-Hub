/**
 * 💎 DIAMOND TOAST — 3-second auto-dismiss popup
 * ═══════════════════════════════════════════════════════════════════════════
 * Shows when user earns diamonds with reason + amount.
 * Uses custom DOM events so any module can trigger it without React context.
 *
 * Usage: window.dispatchEvent(new CustomEvent('diamond-earned', {
 *   detail: { diamonds: 10, reason: 'Post Reward' }
 * }));
 *
 * Or use the helper: import { showDiamondToast } from './DiamondToast';
 *                     showDiamondToast(10, 'Post Reward');
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { RewardRow, rewardArt } from '../rewards/RewardPop';
import pop from '../rewards/RewardPop.module.css';

// ── Helper function (usable from any module) ──
export function showDiamondToast(diamonds, reason) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('diamond-earned', {
            detail: { diamonds, reason }
        }));
    }
}

// ── React component (mounted once in _app.js) ──
export default function DiamondToast() {
    const [toasts, setToasts] = useState([]);
    const timeoutsRef = useRef(new Set());

    const addToast = useCallback((diamonds, reason) => {
        const id = Date.now() + Math.random();
        // Cap the visible stack so a burst of events can't flood the viewport
        setToasts(prev => [...prev, { id, diamonds, reason }].slice(-4));

        // Auto-remove after 3 seconds
        const timeoutId = setTimeout(() => {
            timeoutsRef.current.delete(timeoutId);
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 3000);
        timeoutsRef.current.add(timeoutId);
    }, []);

    // Clear any pending auto-remove timers on unmount
    useEffect(() => {
        const timeouts = timeoutsRef.current;
        return () => {
            timeouts.forEach(clearTimeout);
            timeouts.clear();
        };
    }, []);

    useEffect(() => {
        const handler = (e) => {
            const { diamonds, reason } = e.detail || {};
            if (diamonds && diamonds > 0) {
                addToast(diamonds, reason || 'Reward');
            }
        };

        window.addEventListener('diamond-earned', handler);
        return () => window.removeEventListener('diamond-earned', handler);
    }, [addToast]);

    if (toasts.length === 0) return null;

    return (
        <div style={container}>
            {toasts.map(toast => (
                <div key={toast.id} role="status" className={pop.strip} data-leaves="">
                    <RewardRow
                        src={rewardArt('diamonds')}
                        title={`+${Number(toast.diamonds).toLocaleString('en-US')} ${Number(toast.diamonds) === 1 ? 'Diamond' : 'Diamonds'}`}
                        sub={toast.reason}
                    />
                </div>
            ))}
        </div>
    );
}

const container = {
    position: 'fixed',
    top: 'calc(var(--sp-header-height, 64px) + 10px)',
    right: 12,
    zIndex: 99999,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    pointerEvents: 'none',
};
