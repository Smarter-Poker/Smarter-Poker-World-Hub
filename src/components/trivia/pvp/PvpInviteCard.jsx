import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '../../../lib/authUtils';
import { runAfterLoadIdle } from '../../../lib/trivia/afterLoadIdle.mjs';
import { pvpEntryPointView } from '../../../lib/trivia/pvpEntryPointModel.mjs';
// One quote cache shared with the World Hub's First Match Free badge.
import { readPvpQuote } from '../../../lib/trivia/pvpQuoteClient.mjs';
import styles from './PvpInviteCard.module.css';

/**
 * The PvP call to action used on the trivia lobby and the Nightly result.
 * One fixed geometry rendered on the server, so reading the account's quote
 * (First Match Free eligibility) never shifts the page.
 */
export default function PvpInviteCard({ pvpEnabled = false, authState = 'loading', accountKey = null, surface = 'lobby' }) {
    const [quote, setQuote] = useState(null);

    useEffect(() => {
        setQuote(null);
        if (pvpEnabled !== true || authState !== 'authenticated' || !accountKey) return undefined;
        let active = true;
        const cancel = runAfterLoadIdle(() => {
            void readPvpQuote(accountKey, { fetchImpl: authedFetch }).then((next) => {
                if (active) setQuote(next);
            });
        }, { delayMs: 0 });
        return () => {
            active = false;
            if (typeof cancel === 'function') cancel();
        };
    }, [accountKey, authState, pvpEnabled]);

    const view = pvpEntryPointView({ pvpEnabled, authState, quote, surface });
    if (!view) return null;
    const titleId = `pvp-invite-title-${view.surface}`;
    return (
        <section
            className={styles.card}
            aria-labelledby={titleId}
            data-pvp-entry-point={view.surface}
            data-pvp-first-match-free={view.firstMatchFree ? 'true' : 'false'}
        >
            <div className={styles.copy}>
                <div className={styles.heading}>
                    <h2 id={titleId} className={styles.title}>{view.title}</h2>
                    {view.badge ? <span className={styles.badge} data-pvp-free-badge="true">{view.badge}</span> : null}
                </div>
                <p className={styles.facts}>{view.facts.join(' / ')}</p>
                {view.phoneLink ? (
                    <Link href={view.phoneLink.href} prefetch={false} className={styles.phoneLink} data-pvp-verify-phone="true">
                        {view.phoneLink.label}
                    </Link>
                ) : null}
            </div>
            <Link href={view.href} prefetch={false} className={styles.action} data-pvp-entry-cta="true">
                {view.cta}
            </Link>
        </section>
    );
}
