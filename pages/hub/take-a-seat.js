/**
 * /hub/take-a-seat - where a new player's first chips take them (2026-12-26).
 *
 * They used to land on the club lobby, where nearly every game asks for twice
 * what they were given, and 42 of 171 verified players never played a hand. This
 * page names one game their own balance covers right now (public.hub_first_game,
 * through /api/hub/my-games) and opens it. Nothing to offer, already played, or no
 * answer in a few seconds: the club lobby, exactly as before.
 */
import { useEffect } from 'react';
import SEOHead from '../../src/components/seo/SEOHead';
import ChipsLanded, { useFirstGame } from '../../src/components/gates/ChipsLanded';
import { useRequireAuth } from '../../src/lib/authUtils';
import { CHIPS_LOBBY_PATH } from '../../src/lib/firstStops.mjs';

export default function TakeASeatPage() {
    const { user, checking } = useRequireAuth('/hub/take-a-seat');
    const game = useFirstGame(checking ? null : user?.id || null);

    useEffect(() => {
        if (game === null) window.location.replace(CHIPS_LOBBY_PATH);
    }, [game]);

    return (
        <>
            <SEOHead title="Take A Seat" description="Your First Game On Smarter.Poker." canonical="/hub/take-a-seat" noindex />
            {game
                ? <ChipsLanded game={game} />
                : <main style={{ minHeight: '100dvh', background: '#01040a' }} aria-busy="true" role="status" aria-label="Finding Your First Game" />}
        </>
    );
}
