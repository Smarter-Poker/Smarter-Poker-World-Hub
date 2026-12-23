import { useEffect, useState } from 'react';
import { authedFetch } from '../../lib/authUtils';
import { runAfterLoadIdle } from '../../lib/trivia/afterLoadIdle.mjs';
import { loadHubFirstMatchFreeBadge } from '../../lib/trivia/hubFirstMatchFreeBadge.mjs';
import styles from './HubFirstMatchFreeBadge.module.css';

/**
 * "First Match Free" badge for the World Hub's Trivia card. Like the Nightly
 * countdown plate it belongs to that card: WorldHub renders it only while the
 * Trivia card is centred, in the band above the card, and it reserves no
 * layout (absolute inside the carousel stage), so it never shifts the hub.
 *
 * It shows only when the server's PvP quote says this signed-in account's
 * first match is free. Signed out: no request. Ineligible or any failure:
 * nothing renders. It ignores the pointer so a tap or swipe still reaches the
 * card under it, and the card itself opens Trivia.
 */
export default function HubFirstMatchFreeBadge({ active = false, accountKey = null }) {
    const [badge, setBadge] = useState(null);

    useEffect(() => {
        setBadge(null);
        if (active !== true || !accountKey) return undefined;
        let live = true;
        const cancel = runAfterLoadIdle(() => {
            void loadHubFirstMatchFreeBadge({ accountKey, fetchImpl: authedFetch }).then((next) => {
                if (live) setBadge(next);
            });
        }, { delayMs: 0 });
        return () => {
            live = false;
            if (typeof cancel === 'function') cancel();
        };
    }, [active, accountKey]);

    if (active !== true || !accountKey || !badge) return null;
    return (
        <span className={styles.badge} data-hub-first-match-free="true">
            <span className={styles.lamp} aria-hidden="true" />
            {badge.label}
        </span>
    );
}
