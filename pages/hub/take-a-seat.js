/**
 * /hub/take-a-seat - where a new player's first chips take them (2026-12-26).
 *
 * They used to land on the club lobby, where nearly every game asks for twice
 * what they were given, and 42 of 171 verified players never played a hand. This
 * page names one game their own balance covers right now (public.hub_first_game,
 * through /api/hub/my-games) and opens it. Nothing to offer, already played, or no
 * answer in a few seconds: the club lobby, exactly as before.
 */
import { useEffect, useState } from 'react';
import SEOHead from '../../src/components/seo/SEOHead';
import styles from '../../src/components/gates/FirstStopCards.module.css';
import { getAccessToken, useRequireAuth } from '../../src/lib/authUtils';
import { firstGame, startsIn } from '../../src/lib/hub/myGames.mjs';
import { CHIPS_LOBBY_PATH } from '../../src/lib/firstStops.mjs';

const WAIT_MS = 5000;

function sayHow(game) {
    const cost = game.cost.toLocaleString();
    if (game.kind === 'table') return `A Seat Is Open. Sit Down With ${cost} Chips.`;
    if (game.kind === 'waitlist') return `This Table Is Full. Join The Waiting List And Sit Down With ${cost} Chips.`;
    const when = startsIn(game.startsAt);
    const entry = game.cost > 0 ? `Entry Is ${cost} Chips.` : 'Entry Is Free.';
    return when ? `Starts ${when}. ${entry}` : entry;
}

export default function TakeASeatPage() {
    const { user, checking } = useRequireAuth('/hub/take-a-seat');
    const userId = user?.id || null;
    const [game, setGame] = useState(null);
    const [leaving, setLeaving] = useState(false);

    useEffect(() => {
        if (checking || !userId) return undefined;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), WAIT_MS);
        let current = true;
        (async () => {
            let found = null;
            try {
                const response = await fetch('/api/hub/my-games', { headers: { Authorization: `Bearer ${getAccessToken()}` }, cache: 'no-store', signal: controller.signal });
                if (response.ok) found = firstGame((await response.json())?.firstGame);
            } catch { /* The lobby below is always a way in. */ }
            if (!current) return;
            if (found) setGame(found);
            else window.location.replace(CHIPS_LOBBY_PATH);
        })();
        return () => { current = false; clearTimeout(timer); controller.abort(); };
    }, [checking, userId]);
    // The Back button brings this page back as it was left.
    useEffect(() => {
        const restored = () => setLeaving(false);
        window.addEventListener('pageshow', restored);
        return () => window.removeEventListener('pageshow', restored);
    }, []);

    // Club Arena is a separate app behind a rewrite: a document navigation.
    const go = (path) => { setLeaving(true); window.location.assign(path); };
    return (
        <>
            <SEOHead title="Take A Seat" description="Your First Game On Smarter.Poker." canonical="/hub/take-a-seat" noindex />
            {game ? (
                <main className={`${styles.page} ${styles.plainPage}`} data-testid="take-a-seat">
                    <section className={styles.plain} aria-labelledby="take-a-seat-title">
                        <h1 id="take-a-seat-title">You Have {game.chips.toLocaleString()} Chips</h1>
                        <p>{game.name}</p>
                        <p>{sayHow(game)}</p>
                        <button type="button" className={styles.plainClaim} disabled={leaving} onClick={() => go(game.href)}>
                            {game.kind === 'table' ? 'Take A Seat' : game.kind === 'waitlist' ? 'Join The Waiting List' : 'See The Tournament'}
                        </button>
                        <button type="button" className={styles.plainSkip} disabled={leaving} onClick={() => go(CHIPS_LOBBY_PATH)}>See Every Game</button>
                    </section>
                </main>
            ) : <main className={`${styles.page} ${styles.plainPage}`} aria-busy="true" role="status" aria-label="Finding Your First Game" />}
        </>
    );
}
