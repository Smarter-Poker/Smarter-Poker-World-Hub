/**
 * WELCOME PACKAGE NUDGE
 * ═══════════════════════════════════════════════════════════════════════════
 * A transient, tappable card for players who have not verified a phone number
 * and therefore have not claimed the 500 phone-verification Diamonds (never
 * VIP; Dan, 2026-12-17). Shown on the hub once per session, in the same corner and with
 * the same lifetime as DiamondToast, so it never sits on the artwork for long
 * and never covers the featured cards permanently (Dan, 2026-08-29: no ads in
 * random places or overlapping images).
 *
 *   - Shown only when the hub has read profile.phone_verified === false.
 *   - Never on the first visit of a brand-new player: they get the full
 *     welcome screen instead (pages/hub/index.js redirect).
 *   - Once per browser session (sessionStorage), auto-hides after 8 seconds,
 *     and can be dismissed or tapped to open /hub/verify-phone.
 *   - After a dismiss it waits 24 hours (localStorage) before returning.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { X } from 'lucide-react';
import { capture } from '../../lib/analytics';
import { RewardRow, rewardArt } from '../rewards/RewardPop';
import pop from '../rewards/RewardPop.module.css';
import { CITY_WELCOME_PATH } from '../../lib/growth/cityWelcome.mjs';

const SESSION_KEY = 'sp_welcome_nudge_shown';
const SNOOZE_KEY = 'sp_welcome_nudge_snoozed_until';
const KINGS_CLUB_SESSION_KEY = 'sp_kings_club_nudge_shown';
const KINGS_CLUB_SNOOZE_KEY = 'sp_kings_club_nudge_snoozed_until';
const CITY_SESSION_KEY = 'sp_city_nudge_shown';
const CITY_SNOOZE_KEY = 'sp_city_nudge_snoozed_until';
const SNOOZE_MS = 24 * 60 * 60 * 1000;
const KINGS_CLUB_SNOOZE_MS = 72 * 60 * 60 * 1000;
const VISIBLE_MS = 8000;

export default function WelcomePackageNudge({
    eligible,
    userId,
    isVip = false,
    phoneUnverified = false,
    decemberChips = false,
    unclubbedKingsClub = false,
    cityMissing = false,
    step2Pending = false,
    step2ClubName = '',
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);

    const kingsClubMode = !step2Pending && !isVip && !phoneUnverified && unclubbedKingsClub === true;
    // Last in line: every other reminder comes before a player's city.
    const cityMode = !step2Pending && !isVip && !phoneUnverified && !kingsClubMode && cityMissing === true;
    const sessionKey = kingsClubMode ? KINGS_CLUB_SESSION_KEY : (cityMode ? CITY_SESSION_KEY : SESSION_KEY);
    const snoozeKey = kingsClubMode ? KINGS_CLUB_SNOOZE_KEY : (cityMode ? CITY_SNOOZE_KEY : SNOOZE_KEY);
    const snoozeMs = kingsClubMode || cityMode ? KINGS_CLUB_SNOOZE_MS : SNOOZE_MS;
    const eventName = kingsClubMode ? 'kings_club_nudge' : (cityMode ? 'city_nudge' : 'welcome_nudge');
    const modeRef = useRef({ eventName, sessionKey, snoozeKey });
    modeRef.current = { eventName, sessionKey, snoozeKey };

    useEffect(() => {
        setOpen(false);
        if (eligible !== true || !userId) return undefined;
        const { sessionKey: sKey, snoozeKey: snKey } = modeRef.current;
        try {
            if (sessionStorage.getItem(`${sKey}:${userId}`) === '1') return undefined;
            const until = Number(localStorage.getItem(`${snKey}:${userId}`) || 0);
            if (until > Date.now()) return undefined;
        } catch (_e) { /* storage unavailable: show once, never persist */ }

        const show = setTimeout(() => {
            const { eventName: showEvent, sessionKey: showKey } = modeRef.current;
            setOpen(true);
            try { sessionStorage.setItem(`${showKey}:${userId}`, '1'); } catch (_e) { /* ignore */ }
            try {
                capture(`${showEvent}_shown`, { surface: 'hub' });
            } catch (_e) { /* best-effort */ }
        }, 2500);
        return () => clearTimeout(show);
    }, [eligible, userId]);

    useEffect(() => {
        if (!open) return undefined;
        const hide = setTimeout(() => setOpen(false), VISIBLE_MS);
        return () => clearTimeout(hide);
    }, [open]);

    if (!open || eligible !== true || !userId) return null;

    const dismiss = () => {
        setOpen(false);
        try { localStorage.setItem(`${snoozeKey}:${userId}`, String(Date.now() + snoozeMs)); } catch (_e) { /* ignore */ }
        try {
            capture(`${eventName}_dismissed`, { surface: 'hub' });
        } catch (_e) { /* best-effort */ }
    };

    const go = () => {
        setOpen(false);
        if (step2Pending) {
            try { capture('step2_resume_nudge_tapped', { surface: 'hub' }); } catch (_e) { /* best-effort */ }
            router.push('/auth/signup?profile=social');
            return;
        }
        if (kingsClubMode) {
            try { capture('kings_club_nudge_tapped', { surface: 'hub' }); } catch (_e) { /* best-effort */ }
            window.location.assign('/hub/club-arena');
            return;
        }
        if (cityMode) {
            try { capture('city_nudge_tapped', { surface: 'hub' }); } catch (_e) { /* best-effort */ }
            router.push(CITY_WELCOME_PATH);
            return;
        }
        try { capture('welcome_nudge_tapped', { surface: 'hub', pendingVipChips: isVip }); } catch (_e) { /* best-effort */ }
        router.push(isVip ? '/hub/verify-phone?choice=phone' : '/hub/verify-phone');
    };

    const clubLabel = step2ClubName ? String(step2ClubName).trim() : 'Your Club';
    // The verified-phone bonus is independent of VIP membership.
    const oneStep = decemberChips === true && phoneUnverified === true;
    const title = step2Pending
        ? 'Pick Your Poker Alias & Avatar'
        : kingsClubMode ? 'Join KINGS CLUB Free In Poker Arena'
            : cityMode ? 'Find Poker Games Near You'
            : oneStep ? '1 Step Left: 25 Free Chips' : 'Claim Your 500 Free Diamonds';
    const sub = step2Pending
        ? `Tap To Finish Joining ${clubLabel} & Claim Your Ticket`
        : kingsClubMode ? 'Tap To Enter Live Cash & Tournament Tables'
            : cityMode ? 'Pick Your City To See Rooms And Tournaments'
            : oneStep ? 'Verify Your Phone For 25 Chips And 500 Diamonds' : 'Verify Your Phone For 500 Free Diamonds';
    const aria = step2Pending
        ? `Pick Your Poker Alias And Avatar To Finish Joining ${clubLabel}`
        : kingsClubMode ? 'Join KINGS CLUB Free In Poker Arena: Tap To Enter Live Cash And Tournament Tables'
            : cityMode ? 'Find Poker Games Near You: Pick Your City'
            : oneStep ? '1 Step Left: Verify Your Phone Number For 25 Free Chips And 500 Diamonds'
                : 'Claim Your 500 Free Diamonds: Verify Your Phone Number';
    const art = step2Pending ? 'profilepin'
        : kingsClubMode ? 'stamp3'
            : cityMode ? 'stamp2'
                : oneStep ? 'stamp16' : 'diamonds';

    return (
        <div style={styles.wrap} role="status" aria-live="polite">
            <div className={pop.strip} style={styles.card}>
                <button type="button" onClick={go} className={pop.open} aria-label={aria}>
                    <RewardRow src={rewardArt(art)} title={title} sub={sub} />
                </button>
                <button type="button" onClick={dismiss} className={pop.shut} aria-label="Not Now">
                    <X size={18} strokeWidth={2.5} aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}

const styles = {
    wrap: {
        // The band just under the global header, whatever height the phone's
        // safe area gives it. One line on purpose so it never sits on the
        // featured artwork (Dan, 2026-08-29).
        position: 'fixed',
        top: 'calc(var(--sp-header-height, 48px) + 6px)',
        left: '12px',
        right: '12px',
        // Below HamburgerMenu (10099/10100) so an open menu is never covered.
        zIndex: 9000,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
    },
    card: { pointerEvents: 'auto', width: '100%', maxWidth: 420 },
};
