import React, { useEffect, useState } from 'react';
import { arenaCandidate } from '../../lib/messenger/arenaRewards.mjs';
import { trackClick } from '../../lib/onboarding/trackClick';
import styles from './ArenaRewards.module.css';

// One eligibility read per conversation, never one request per bubble.
// Refresh after returning from verification or the wheel, including bfcache.
export function useArenaRewards(client, actorId, messages) {
    const ids = messages.filter(m => arenaCandidate(m, actorId)).map(m => m.id).join(',');
    const [state, setState] = useState(null);
    useEffect(() => {
        if (!actorId || !ids) { setState(null); return; }
        let active = true;
        let reading = false;
        async function refresh() {
            if (document.hidden || reading) return;
            reading = true;
            try {
                const { data, error } = await client.rpc('fn_my_arena_rewards');
                if (active) setState(!error && data?.user_id === actorId ? { ids, data } : null);
            } catch {
                // The normal text (and original link) is still usable offline.
                if (active) setState(null);
            } finally { reading = false; }
        }
        void refresh();
        window.addEventListener('focus', refresh);
        window.addEventListener('pageshow', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            active = false;
            window.removeEventListener('focus', refresh);
            window.removeEventListener('pageshow', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [actorId, ids, client]);
    return ids && state?.ids === ids && state.data.user_id === actorId ? state.data : null;
}

export function ArenaRewardMessage({ card, messageId }) {
    return <div className={styles.reward}>
        <span>{card.text}</span>
        {card.actions.map(({ action, href, label }) =>
            <a key={href} href={href} className={styles.action}
                onClick={event => { event.stopPropagation(); if (action) trackClick(messageId, action); }}>
                {label}
            </a>)}
    </div>;
}
