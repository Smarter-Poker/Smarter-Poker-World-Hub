import { useEffect, useState } from 'react';
import VerifyRewardScene, { verifySceneStyles as scene } from './VerifyRewardScene';
import { getAccessToken } from '../../lib/authUtils';
import { firstGame, sayFirstGame } from '../../lib/hub/myGames.mjs';
import { CHIPS_LOBBY_PATH } from '../../lib/firstStops.mjs';
import * as push from '../../lib/push-client';
import { PUSH_MENU_DESTINATIONS, pushMenuState } from '../../lib/pushMenuState.mjs';

const WAIT_MS = 5000;

/** One game this player's own chips cover right now. undefined while asking, null when there is none. */
export function useFirstGame(userId) {
    const [game, setGame] = useState(undefined);
    useEffect(() => {
        if (!userId) return undefined;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), WAIT_MS);
        let current = true;
        (async () => {
            let found = null;
            try {
                const response = await fetch('/api/hub/my-games', { headers: { Authorization: `Bearer ${getAccessToken()}` }, cache: 'no-store', signal: controller.signal });
                if (response.ok) found = firstGame((await response.json())?.firstGame);
            } catch { /* The lobby is always a way in. */ }
            if (current) setGame(found);
        })();
        return () => { current = false; clearTimeout(timer); controller.abort(); };
    }, [userId]);
    return game;
}

/**
 * One line that turns phone alerts on, where the player can see what they are for.
 * Nothing is shown to a device that is on, blocked, unable, or that said no.
 */
function AlertsLine() {
    const [state, setState] = useState(null); // null | 'ask' | 'install' | 'busy' | 'on' | 'failed'
    useEffect(() => {
        let current = true;
        if (push.isOptedOut()) return undefined;
        pushMenuState(push).then((next) => { if (current && next !== 'blocked') setState(next); }).catch(() => {});
        return () => { current = false; };
    }, []);
    // iOS honours the permission dialog only inside the tap, so enablePush() comes first.
    const turnOn = () => {
        const answer = push.enablePush();
        setState('busy');
        answer.then((result) => setState(result.ok ? 'on' : push.notificationPermission() === 'denied' ? null : 'failed'), () => setState('failed'));
    };
    if (!state) return null;
    if (state === 'on') return <p role="status" className={scene.info}>Notifications Are On</p>;
    return (
        <div className={scene.links} data-testid="chips-alerts">
            {state === 'install'
                ? <a href={PUSH_MENU_DESTINATIONS.install}>Get Seat And Tournament Alerts On Your iPhone</a>
                : <button type="button" disabled={state === 'busy'} onClick={turnOn}>
                    {state === 'busy' ? 'Turning On...' : state === 'failed' ? 'That Did Not Work. Try Again' : 'Turn On Seat And Tournament Alerts'}
                </button>}
        </div>
    );
}

/**
 * The player's chips have landed (Dan, 2027-01-01): the vault, the amount, and one lit
 * button that opens a real game those chips cover. 71 of the 335 players paid before
 * this never played a hand. Every door that gives a new player chips ends here: the
 * phone step, the email step, and /hub/take-a-seat for every link already sent.
 */
export default function ChipsLanded({ game, amount = null, note = '', children }) {
    const [leaving, setLeaving] = useState(false);
    // The Back button brings this page back as it was left.
    useEffect(() => {
        const restored = () => setLeaving(false);
        window.addEventListener('pageshow', restored);
        return () => window.removeEventListener('pageshow', restored);
    }, []);
    // Club Arena is a separate app behind a rewrite: a document navigation.
    const go = (path) => { setLeaving(true); window.location.assign(path); };
    const finding = game === undefined;
    return (
        <main className="smarterdesign" data-testid="take-a-seat" aria-busy={finding || undefined}>
            <VerifyRewardScene
                scene="chips"
                eyebrow={amount ? 'Unlocked In KINGS CLUB' : `In Your ${game?.club || 'Club'} Wallet`}
                amount={(amount ?? game?.chips ?? 0).toLocaleString()}
                unit={amount ? 'Free Chips' : 'Chips'}
                title={finding ? 'Finding Your First Game' : game ? game.name : 'They Are In Your Wallet'}
            >
                <p className={scene.lead} role="status">{finding ? 'One Moment.' : game ? sayFirstGame(game) : 'Pick Any Game That Fits Your Chips.'}</p>
                {note && <p className={scene.info}>{note}</p>}
                <button type="button" className={scene.primary} disabled={leaving || finding} onClick={() => go(game ? game.href : CHIPS_LOBBY_PATH)}>
                    {finding ? 'Finding Your Seat...' : !game ? 'Enter KINGS CLUB' : game.kind === 'table' ? 'Take A Seat' : game.kind === 'waitlist' ? 'Join The Waiting List' : 'See The Tournament'}
                </button>
                <AlertsLine />
                <div className={scene.links}>
                    {game && <button type="button" className={scene.quiet} disabled={leaving} onClick={() => go(CHIPS_LOBBY_PATH)}>See Every Game</button>}
                    {children}
                </div>
            </VerifyRewardScene>
        </main>
    );
}
