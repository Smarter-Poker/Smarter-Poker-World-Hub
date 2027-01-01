import { readArenaRewards, afterPhoneReward } from '../../src/lib/rewards/arenaRewards.mjs';
import { shouldOfferPhoneWelcome } from '../../src/lib/phoneWelcome';
import { savePendingPhoneVerification, readPendingPhoneVerification, clearPendingPhoneVerification } from '../../src/lib/pendingPhoneVerification.mjs';
import { clearPrefillPhone, readPrefillPhone } from '../../src/lib/signupPrefill.mjs';
import {
    COUNTRY_CODES,
    normalizePhone,
    isValidPhoneE164,
    formatPhoneDisplay,
    splitStoredPhone,
    OTP_RESEND_SECONDS,
} from '../../src/lib/phoneVerification.mjs';
/* ═══════════════════════════════════════════════════════════════════════════
   SMARTER.POKER — VERIFY PHONE / PICK YOUR WELCOME
   /hub/verify-phone

   Owner instruction (Dan, 2026-10-07): phone verification no longer happens
   on the signup form. A brand-new player confirms their email, logs in, and
   this is their first screen. Anyone who skipped finds "Verify Phone Number"
   in the hub hamburger menu until they verify.

   VIP SIGNUP PROMO (Dan, 2026-12-14): "it should be a pick one option. Sign
   up for vip for one dollar and get 25 chips 500 diamonds and 1 month vip, or
   just verify your phone only, don't sign up and just get one month vip, or
   skip all together." The first screen is that pick:
     vip    verify the phone, then the $1 monthly VIP checkout (or straight to
            checkout). The Stripe webhook pays the 500 Diamonds and 25 chips
            when the $1 invoice is paid (src/lib/store/vipPromoAwards.mjs).
     phone  verify the phone for 500 free Diamonds, nothing else.
     skip   no offer today.
   ?choice=vip|phone|both opens straight on that path (the hamburger's item opens
   phone).

   PHONE VERIFICATION PAYS 500 DIAMONDS, NEVER VIP (Dan, 2026-12-17):
   "eliminate the 'verify your phone number' for one month free vip, that
   doesn't exist anymore, its $1 VIP Only." then "no don't retire it
   completly, they can still get 500 diamonds for verifying there phone
   number... make that the promo and thing to do to get more phone number
   validations." pages/api/sms/verify-otp.js pays the 500 Diamonds once per
   account on the first verification; VIP comes only with the $1 signup.
   ═══════════════════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { isDecemberSignup } from '../../src/lib/decemberSignupChips.mjs';
import { useRouter } from 'next/router';
import VerificationConsole from '../../src/components/gates/VerificationConsole';
import VerifyWelcomeChoice from '../../src/components/gates/VerifyWelcomeChoice';
import { useFirstSignInOpening } from '../../src/world/components/FirstSignInOpening';
import { TAKE_A_SEAT_PATH, WELCOME_PAGE_PATH, chipsLanding } from '../../src/lib/firstStops.mjs';
import { useVipIntroPrompt } from '../../src/lib/store/useVipIntroOffer';
import { VIP_MONTHLY_PURCHASE_PATH } from '../../src/lib/store/vipIntroPrompt.mjs';
import { capture, FunnelEvents } from '../../src/lib/analytics';
import SEOHead from '../../src/components/seo/SEOHead';
import { supabase } from '../../src/lib/supabase';
import { recordWelcomeStep } from '../../src/lib/welcomeProgress.mjs';
import { useRequireAuth, authedFetch, getAccessToken } from '../../src/lib/authUtils';
import { busEmit } from '../../src/engine/EventBus';
import { fetchPendingJoinPath, isSafeRelativePath, safeClubArenaPath } from '../../src/lib/clubInvite';
import { safePostAuthInvitePath } from '../../src/lib/commanderMemberInvite';
import { codeNotDeliveredMessage } from '../../src/lib/sms/codeDelivery.mjs';
import {
    cleanPromoTokenShape,
    clearPendingPromoSignupToken,
    getOrCreateClubArenaDeviceId,
    rememberPromoSignupToken,
} from '../../src/lib/promoCampaigns/promoSignupStorage.mjs';
import {
    ACCOUNT_RECOVERY_HINT_STORAGE_KEY,
    buildSwitchToExistingAccountLoginHref,
    describeExistingAccountSignInCallout,
    formatRecoveryPhoneForCard,
} from '../../src/lib/auth/activeSignupSessionGuard.mjs';

const RESEND_COOLDOWN_S = OTP_RESEND_SECONDS;
const DISMISS_KEY = 'phone_prompt_dismissed_at';
const WELCOME_CHOICES = ['vip', 'phone', 'both'];
const CHOICE_KEY = 'sp_verify_welcome_choice';

/** The pick from ?choice=, or null. VIP, Phone and Both are the only valid picks. */
export function readWelcomeChoice(raw) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    return WELCOME_CHOICES.includes(value) ? value : null;
}

function rememberWelcomeChoice(userId, value) {
    try { if (userId) sessionStorage.setItem(`${CHOICE_KEY}:${userId}`, value); } catch (_e) { /* storage unavailable */ }
}

function recallWelcomeChoice(userId) {
    try { return userId ? readWelcomeChoice(sessionStorage.getItem(`${CHOICE_KEY}:${userId}`)) : null; } catch (_e) { return null; }
}

const SEO_UNLOCK_PREFIXES = [
    '/tools/',
    '/learn/',
    '/hub/series/',
    '/hub/venues/',
    '/hub/poker-near-me',
    '/hub/tours/',
    '/hub/tournaments/',
    '/hub/video-library/watch/',
    '/poker-rooms/',
    '/glossary/',
    '/rules/',
    '/compare/',
    '/freerolls',
    '/games/',
];

export function appendSeoUnlockedParam(rawPath) {
    if (typeof rawPath !== 'string' || !rawPath.startsWith('/') || rawPath.startsWith('//')) return rawPath;
    const hashIdx = rawPath.indexOf('#');
    const pathAndQuery = hashIdx >= 0 ? rawPath.slice(0, hashIdx) : rawPath;
    const hashPart = hashIdx >= 0 ? rawPath.slice(hashIdx) : '';
    const queryIdx = pathAndQuery.indexOf('?');
    const pathname = queryIdx >= 0 ? pathAndQuery.slice(0, queryIdx) : pathAndQuery;
    const queryPart = queryIdx >= 0 ? pathAndQuery.slice(queryIdx + 1) : '';
    const isSeoRoute = SEO_UNLOCK_PREFIXES.some((prefix) => {
        const bare = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
        return pathname === bare || pathname.startsWith(prefix);
    });
    if (!isSeoRoute) return rawPath;
    if (/(?:^|&)unlocked(?:=|&|$)/.test(queryPart)) return rawPath;
    const nextQuery = queryPart ? `${queryPart}&unlocked=1` : 'unlocked=1';
    return `${pathname}?${nextQuery}${hashPart}`;
}

export function describePendingDestination(nextPath) {
    if (typeof nextPath !== 'string') return null;
    const trimmed = nextPath.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
    const pathname = trimmed.split(/[?#]/, 1)[0].toLowerCase().replace(/\/+$/, '') || '/';
    if (pathname === '/' || pathname === '/hub') return 'Your Smarter.Poker Hub';
    if (pathname === '/tools/gto-leak-finder' || pathname.startsWith('/tools/gto-leak-finder/')) {
        return 'Your Full GTO Leak Report';
    }
    if (pathname === '/tools/preflop-ranges' || pathname.startsWith('/tools/preflop-ranges/')) {
        return 'Your Saved GTO Preflop Range';
    }
    if (
        pathname === '/tools/odds'
        || pathname.startsWith('/tools/odds/')
        || pathname === '/tools/poker-odds-calculator'
    ) {
        return 'Your Saved Hand Equity Spot';
    }
    if (pathname === '/tools/icm-calculator') {
        return 'Your Saved ICM Calculation';
    }
    if (pathname === '/tools' || pathname.startsWith('/tools/')) {
        return 'Your Saved Poker Tool Spot';
    }
    if (pathname === '/hub/series' || pathname.startsWith('/hub/series/') || pathname === '/hub/poker-series') {
        return 'Your Tournament Event Reminder';
    }
    if (
        pathname === '/hub/venues'
        || pathname.startsWith('/hub/venues/')
        || pathname.startsWith('/hub/poker-near-me')
        || pathname.startsWith('/poker-rooms')
    ) {
        return 'Your Followed Poker Room';
    }
    if (pathname === '/learn' || pathname.startsWith('/learn/')) {
        return 'Your GTO Strategy Drill';
    }
    if (pathname === '/hub/training/academy' || pathname.startsWith('/hub/training/academy/') || pathname === '/hub/poker-academy') {
        return 'Your Free Poker Academy';
    }
    if (pathname === '/hub/training' || pathname.startsWith('/hub/training/')) {
        return 'Your 107 GTO Training Games';
    }
    if (pathname.startsWith('/hub/club-arena/invite/')) {
        return 'Your Kings Club Invite';
    }
    if (pathname === '/hub/club-arena' || pathname.startsWith('/hub/club-arena/')) {
        return 'Your Club Arena Table';
    }
    if (pathname.startsWith('/club-invite/')) {
        return 'Your Poker Club Invitation';
    }
    if (pathname === '/hub/profile-edit' || pathname.startsWith('/hub/profile-edit/')) {
        return 'Your Profile Picture & Details';
    }
    if (pathname === '/hub/bankroll-manager') {
        return 'Your Cloud Bankroll Manager';
    }
    if (pathname === '/compare' || pathname.startsWith('/compare/')) {
        return 'Your Poker Platform Comparison';
    }
    if (pathname === '/freerolls' || pathname.startsWith('/freerolls/')) {
        return 'Your Free Daily Freeroll Schedule';
    }
    if (pathname === '/glossary' || pathname.startsWith('/glossary/')) {
        return 'Your Interactive Poker Concept & GTO Drills';
    }
    if (pathname === '/rules' || pathname.startsWith('/rules/')) {
        return 'Your Poker Floor Rule & Table Tools';
    }
    if (pathname === '/games' || pathname.startsWith('/games/')) {
        return 'Your Poker Variant Strategy & GTO Drills';
    }
    if (pathname.startsWith('/hub/video-library/watch')) {
        return 'Your Bookmarked Strategy Video & GTO Drills';
    }
    if (pathname === '/hub/tours' || pathname.startsWith('/hub/tours/')) {
        return 'Your Live Poker Tour Schedule';
    }
    if (pathname === '/hub/tournaments' || pathname.startsWith('/hub/tournaments/')) {
        return 'Your Upcoming Tournament Reminders';
    }
    return 'Your Smarter.Poker Destination';
}

function phoneChallengeStorage() {
    try { return sessionStorage; } catch { return null; }
}

function formatPhone(value, countryCode = '+1') {
    if (typeof formatPhoneDisplay === 'function') return formatPhoneDisplay(value, countryCode);
    const cleaned = String(value || '').replace(/\D/g, '').slice(0, 10);
    if (cleaned.length <= 3) return cleaned;
    if (cleaned.length <= 6) return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3)}`;
    return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6, 10)}`;
}

export default function VerifyPhonePage() {
    const router = useRouter();
    // Auth captures its return path on the first render. Next can still have an
    // empty query at hydration, so recover only allowlisted values from the URL.
    const initialQuery = router.isReady === false && typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search) : null;
    const isWelcome = (router.query.welcome ?? initialQuery?.get('welcome')) === '1';
    // Honour any safe same-origin relative path passed in ?next= or ?redirect=
    // (such as a Share & Invite club join page or /hub/personal-assistant/review?hand=<uuid>).
    const isSafeInternalPath = (raw) => {
        if (typeof isSafeRelativePath === 'function') return isSafeRelativePath(raw);
        if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return false;
        if (/[\u0000-\u0020\u007f\\]/.test(raw)) return false;
        if (typeof URL === 'function') {
            try {
                return new URL(raw, 'https://same.origin.invalid').origin === 'https://same.origin.invalid';
            } catch {
                return false;
            }
        }
        return !/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) && !raw.includes('://');
    };
    const rawQueryNext = (Array.isArray(router.query.next) ? router.query.next[0] : router.query.next)
        ?? initialQuery?.get('next') ?? undefined;
    const rawQueryRedirect = (Array.isArray(router.query.redirect)
        ? router.query.redirect[0]
        : router.query.redirect) ?? initialQuery?.get('redirect') ?? undefined;
    const resolveSafeNext = (raw) => {
        if (typeof safePostAuthInvitePath === 'function') {
            const inviteTarget = safePostAuthInvitePath(raw);
            if (inviteTarget) return inviteTarget;
        }
        return isSafeInternalPath(raw) ? raw : null;
    };
    const safeQueryNext = resolveSafeNext(rawQueryNext) || resolveSafeNext(rawQueryRedirect);
    const queryNext = safeQueryNext ? appendSeoUnlockedParam(safeQueryNext) : null;
    // Opened without ?next= (the hamburger's verify phone entry): the account's
    // own pending invite, if any, is where the player continues to.
    const [pendingNext, setPendingNext] = useState(null);
    const nextPath = queryNext || pendingNext;
    const pendingDestinationLabel = nextPath ? describePendingDestination(nextPath) : null;
    const safePtShape = (raw) => {
        if (typeof cleanPromoTokenShape === 'function') return cleanPromoTokenShape(raw);
        const val = typeof raw === 'string' ? raw.trim() : '';
        return /^[A-Za-z0-9_-]{8,256}\.[A-Za-z0-9_-]{16,128}$/.test(val) ? val : null;
    };
    const readPtFromSearch = (searchStr) => {
        if (typeof searchStr !== 'string' || !searchStr) return null;
        const m = searchStr.match(/(?:^\?|&)pt=([^&#]+)/);
        if (!m) return null;
        try { return safePtShape(decodeURIComponent(m[1])); } catch { return null; }
    };
    const rawQueryPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
    const initialPt = safePtShape(rawQueryPt) || (
        typeof window !== 'undefined' ? readPtFromSearch(window.location?.search) : null
    );
    const queryChoice = readWelcomeChoice(router.query.choice ?? initialQuery?.get('choice'));
    const fromRewards = (router.query.from ?? initialQuery?.get('from')) === 'rewards';
    // An older profile may show a verified flag without the service-recorded
    // proof required for the survey. Let that player complete the normal OTP.
    const surveyCheck = (router.query.from ?? initialQuery?.get('from')) === 'survey-check'
        && queryNext === '/hub/player-survey';
    const selfParts = [];
    if (surveyCheck) selfParts.push('from=survey-check');
    if (queryChoice) selfParts.push(`choice=${queryChoice}`);
    if (fromRewards) selfParts.push('from=rewards');
    if (isWelcome) selfParts.push('welcome=1');
    if (queryNext) selfParts.push(`next=${encodeURIComponent(queryNext)}`);
    if (initialPt) selfParts.push(`pt=${encodeURIComponent(initialPt)}`);
    const selfPath = `/hub/verify-phone${selfParts.length ? `?${selfParts.join('&')}` : ''}`;

    useEffect(() => {
        try {
            const candidatePt = initialPt || (
                typeof window !== 'undefined' ? readPtFromSearch(window.location?.search) : null
            );
            if (candidatePt && typeof rememberPromoSignupToken === 'function') {
                rememberPromoSignupToken(candidatePt);
            }
        } catch (_ptErr) { /* non-blocking */ }
    }, [initialPt]);

    // The repo's guard: resolves the session through every recovery layer
    // and only bounces to /auth/login when the player really is signed out.
    const { user, checking: authChecking } = useRequireAuth(selfPath);
    const [profileChecked, setProfileChecked] = useState(false);
    const [alreadyVerified, setAlreadyVerified] = useState(false);
    const [profileEmailVerified, setProfileEmailVerified] = useState(true);

    const [countryCode, setCountryCode] = useState('+1');
    const countryCodeRef = useRef('+1');
    countryCodeRef.current = countryCode;
    const [channel, setChannel] = useState('sms'); // 'sms' | 'call' | 'whatsapp'
    const [whatsappEnabled, setWhatsappEnabled] = useState(false);
    const [pendingAdOffer, setPendingAdOffer] = useState(null);
    const [emailCodeInput, setEmailCodeInput] = useState('');
    const [emailCodeBusy, setEmailCodeBusy] = useState(false);
    const [emailCodeError, setEmailCodeError] = useState('');
    const [emailCodeInfo, setEmailCodeInfo] = useState('');
    const [emailCodeCooldown, setEmailCodeCooldown] = useState(0);
    const [emailMasked, setEmailMasked] = useState('');
    // A Facebook signup can have no email at all: ask for one, never for a code to it.
    const [noEmailOnFile, setNoEmailOnFile] = useState(false);
    const askForEmail = noEmailOnFile && !emailMasked;
    const [emailBounceReason, setEmailBounceReason] = useState('');
    const [editingEmailTypo, setEditingEmailTypo] = useState(false);
    const [correctedEmail, setCorrectedEmail] = useState('');
    const [emailOfferUnlocked, setEmailOfferUnlocked] = useState(null);
    const [phone, setPhone] = useState('');
    const phoneRef = useRef('');
    // The number the code went to, as the server spelled it. Checking a code uses
    // this and never rebuilds it from the box: a pasted +33 number under another
    // country's code was texted correctly and then refused with the right code.
    const [sentPhone, setSentPhone] = useState('');
    phoneRef.current = phone;
    const [prefilledFromLink, setPrefilledFromLink] = useState(false);
    const [code, setCode] = useState('');
    // 'choose' (the pick-one welcome) | 'phone' | 'code' | 'done'
    const [stage, setStage] = useState(queryChoice ? 'phone' : 'choose');
    const [choice, setChoice] = useState(queryChoice || 'phone');
    useEffect(() => {
        if (!queryChoice) return;
        setChoice(queryChoice);
        setStage((current) => (current === 'choose' ? 'phone' : current));
    }, [queryChoice]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [vipOffRamp, setVipOffRamp] = useState(false);
    const [cooldown, setCooldown] = useState(0);
    const [result, setResult] = useState(null);
    const codeRef = useRef(null);
    const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
    const [pwaDismissed, setPwaDismissed] = useState(false);
    const [isStandalonePwa, setIsStandalonePwa] = useState(true);
    const [isIosSafari, setIsIosSafari] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        try {
            const standalone = Boolean(
                window.matchMedia?.('(display-mode: standalone)')?.matches
                || window.navigator?.standalone === true,
            );
            setIsStandalonePwa(standalone);
            const ua = window.navigator?.userAgent || '';
            setIsIosSafari(/iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua) && !/CriOS|FxiOS|FBAN|FBAV|Instagram/i.test(ua));
            if (window.localStorage?.getItem('sp_pwa_prompt_dismissed_v1') === '1') {
                setPwaDismissed(true);
            }
        } catch {
            /* ignore storage / matchMedia errors */
        }
        if (typeof window.addEventListener !== 'function') return undefined;
        const onBeforeInstall = (ev) => {
            try { ev.preventDefault(); } catch { /* noop */ }
            setDeferredInstallPrompt(ev);
        };
        window.addEventListener('beforeinstallprompt', onBeforeInstall);
        return () => {
            if (typeof window.removeEventListener === 'function') {
                window.removeEventListener('beforeinstallprompt', onBeforeInstall);
            }
        };
    }, []);

    const handlePwaInstall = useCallback(async () => {
        if (!deferredInstallPrompt || typeof deferredInstallPrompt.prompt !== 'function') return;
        try {
            await deferredInstallPrompt.prompt();
            setDeferredInstallPrompt(null);
            setPwaDismissed(true);
        } catch {
            /* user dismissed native install dialog */
        }
    }, [deferredInstallPrompt]);

    const dismissPwaPrompt = useCallback(() => {
        setPwaDismissed(true);
        try { window.localStorage?.setItem('sp_pwa_prompt_dismissed_v1', '1'); } catch { /* noop */ }
    }, []);

    // Discover configured OTP channels (SMS + Voice Call are always on; WhatsApp activates automatically when configured).
    // When signed in, also checks whether this player has a reserved Kings Club ad offer (25 Chips / 35 Ticket)
    // so we surface it clearly and skip the $1 VIP upsell wall that causes ad leads to skip phone verification.
    useEffect(() => {
        if (typeof fetch !== 'function') return undefined;
        let cancelled = false;
        const doFetch = user?.id && typeof authedFetch === 'function'
            ? authedFetch('/api/sms/send-otp', { method: 'GET', cache: 'no-store' })
            : fetch('/api/sms/send-otp', { method: 'GET', cache: 'no-store' });
        Promise.resolve(doFetch)
            .then((r) => (r && r.ok ? r.json() : null))
            .then((info) => {
                if (cancelled || !info) return;
                if (info.channels) setWhatsappEnabled(Boolean(info.channels.whatsapp));
                // Start on the player's own country. A number already restored,
                // prefilled or typed, or a country already picked, is left alone.
                if (COUNTRY_CODES.some((entry) => entry.code === info.homeDialCode)
                    && countryCodeRef.current === '+1' && !phoneRef.current) {
                    setCountryCode(info.homeDialCode);
                    countryCodeRef.current = info.homeDialCode;
                }
                if (info.pendingAdOffer?.offerType === 'chips25' || info.pendingAdOffer?.offerType === 'ticket35') {
                    setPendingAdOffer(info.pendingAdOffer);
                    if (!queryChoice) {
                        setChoice('phone');
                        setStage((current) => (current === 'choose' ? 'phone' : current));
                    }
                }
            })
            .catch(() => { /* best-effort capability check */ });
        return () => { cancelled = true; };
    }, [user?.id, queryChoice]);

    // A tab reload, auth refresh or application remount must not discard an
    // in-flight ten-minute SMS challenge. Scope recovery to this account.
    useEffect(() => {
        if (!user?.id) return;
        const pending = readPendingPhoneVerification(phoneChallengeStorage(), user.id);
        if (pending) {
            setSentPhone(pending.phone);
            if (typeof splitStoredPhone === 'function' && String(pending.phone || '').startsWith('+')) {
                const split = splitStoredPhone(pending.phone);
                setCountryCode(split.countryCode);
                countryCodeRef.current = split.countryCode;
                setPhone(split.localPhone);
            } else {
                setPhone(pending.phone);
            }
            setChoice(recallWelcomeChoice(user.id) || 'phone');
            setStage('code');
            setCooldown(Math.max(0, Math.ceil((pending.sentAt + RESEND_COOLDOWN_S * 1000 - Date.now()) / 1000)));
            return;
        }
        // Route A personal signup link carried the lead's phone (signupPrefill.mjs).
        // Only an editable prefill: nothing is sent until the person taps Send.
        const linked = typeof readPrefillPhone === 'function' ? readPrefillPhone() : '';
        if (linked && typeof splitStoredPhone === 'function') {
            const split = splitStoredPhone(linked);
            setCountryCode(split.countryCode);
            countryCodeRef.current = split.countryCode;
            setPhone((current) => current || split.localPhone);
            setPrefilledFromLink(true);
        }
    }, [user?.id]);

    // For Kings Club / Meta Lead Ad players whose browser no longer holds the
    // short-lived prefill cookie (e.g. switched from FB IAB to Safari/Chrome),
    // fetch their own server-matched phone + inbox auto-verify status once.
    useEffect(() => {
        if (!user?.id || alreadyVerified || !pendingAdOffer?.offerType) return undefined;
        if (typeof authedFetch !== 'function' || typeof splitStoredPhone !== 'function') return undefined;
        if (typeof readPrefillPhone === 'function' && readPrefillPhone()) return undefined;
        if (readPendingPhoneVerification(phoneChallengeStorage(), user.id)) return undefined;
        let cancelled = false;
        authedFetch('/api/email/verify-code', { method: 'GET', cache: 'no-store' })
            .then((r) => (r && r.ok ? r.json() : null))
            .then((info) => {
                if (cancelled || !info?.ok) return;
                if (info.emailVerified === true) setProfileEmailVerified(true);
                else if (info.emailMasked === '') { setNoEmailOnFile(true); setProfileEmailVerified(false); }
                if (info.suggestedPhone) {
                    if (phoneRef.current) return;
                    const split = splitStoredPhone(info.suggestedPhone);
                    setCountryCode(split.countryCode);
                    countryCodeRef.current = split.countryCode;
                    setPhone(split.localPhone);
                    setPrefilledFromLink(true);
                }
            })
            .catch(() => { /* best-effort owner phone prefill */ });
        return () => { cancelled = true; };
    }, [user?.id, alreadyVerified, pendingAdOffer?.offerType]);

    // ── WebOTP 1-tap SMS code autofill (Android Chrome / supported browsers) ──
    useEffect(() => {
        if (stage !== 'code' || typeof window === 'undefined' || typeof navigator === 'undefined') return undefined;
        if (!('OTPCredential' in window) || typeof navigator.credentials?.get !== 'function') return undefined;
        const ac = new AbortController();
        navigator.credentials
            .get({ otp: { transport: ['sms'] }, signal: ac.signal })
            .then((otp) => {
                const digits = String(otp?.code || '').replace(/\D/g, '').slice(0, 6);
                if (digits.length >= 4) {
                    setCode(digits);
                    setError('');
                }
            })
            .catch(() => { /* user dismissed or timed out */ });
        return () => { try { ac.abort(); } catch { /* ignore */ } };
    }, [stage]);

    // ── Does this player still need this? ───────────────────────────────
    useEffect(() => {
        if (!user?.id) return undefined;
        let cancelled = false;
        (async () => {
            try {
                // profiles.phone is not readable by the browser (column grant
                // withheld on purpose); phone_verified is.
                const { data: profile, error: readErr } = await supabase
                    .from('profiles')
                    .select('phone_verified, is_vip, vip_tier')
                    .eq('id', user.id)
                    .maybeSingle();
                if (cancelled) return;
                if (readErr) console.warn('[verify-phone] profile read failed:', readErr.message);
                if (profile?.phone_verified === true && !surveyCheck) setAlreadyVerified(true);
                if (!readErr && profile && isWelcome && !shouldOfferPhoneWelcome(profile)) {
                    window.location.replace(queryNext || '/hub');
                    return;
                }
            } catch (_e) { /* show the form anyway */ }
            if (!cancelled) setProfileChecked(true);
        })();
        return () => { cancelled = true; };
    }, [user?.id, isWelcome, queryNext, surveyCheck]);

    // No ?next=: ask the database whether this account still owes a visit to
    // an invited club's join page.
    useEffect(() => {
        if (!user?.id || queryNext) return undefined;
        let cancelled = false;
        (async () => {
            try {
                const path = await fetchPendingJoinPath(getAccessToken());
                if (!cancelled && path) setPendingNext(path);
            } catch (_e) { /* no pending invite: the page ends on /hub as before */ }
        })();
        return () => { cancelled = true; };
    }, [user?.id, queryNext]);

    // useRequireAuth only resolves with a null user on its way to /auth/login,
    // so a missing user keeps the skeleton up instead of flashing the form.
    // THE SPADE BOOM IS FIRST (Dan, 2026-12-25; CLAUDE.md 10.73). On a welcome
    // visit nothing but the loading state may draw until the opening has been
    // shown for this account, so the gate is part of `checking`: the gift, the
    // destination banner and every offer below already wait for it.
    const { openingSettled, OpeningComponent } = useFirstSignInOpening({
        ready: router.isReady,
        enabled: isWelcome,
        userId: user?.id || null,
    });
    const checking = authChecking || !user?.id || !profileChecked || !openingSettled;

    const [adOfferStatusChecked, setAdOfferStatusChecked] = useState(false);
    const [dupDeniedModal, setDupDeniedModal] = useState(null);
    const [existingAccountRecovery, setExistingAccountRecovery] = useState(null);
    const [switchingAccount, setSwitchingAccount] = useState(false);

    useEffect(() => {
        if (!alreadyVerified || !pendingAdOffer?.offerType || typeof authedFetch !== 'function') {
            setAdOfferStatusChecked(true);
            return undefined;
        }
        let cancelled = false;
        authedFetch('/api/email/verify-code', { method: 'GET', cache: 'no-store' })
            .then((r) => (r && r.ok ? r.json() : null))
            .then((info) => {
                if (cancelled) return;
                if (info?.ok) {
                    setProfileEmailVerified(info.emailVerified === true);
                    if (info.emailMasked) setEmailMasked(info.emailMasked);
                    else if (info.emailVerified !== true) setNoEmailOnFile(true);
                    if (info.offer?.emailBounceReason) setEmailBounceReason(info.offer.emailBounceReason);
                    if (info.offer?.cooldownRemainingSec > 0) setEmailCodeCooldown(info.offer.cooldownRemainingSec);
                    if (
                        info.deniedDuplicateAccount
                        || (
                            info.offer?.status === 'declined'
                            && ['duplicate_device', 'duplicate_identity'].includes(String(info.offer?.holdReason || '').toLowerCase())
                        )
                    ) {
                        const dismissKey = user?.id
                            ? `sp_kc_dup_denied_dismissed_v1:${user.id}`
                            : 'sp_kc_dup_denied_dismissed_v1';
                        let alreadyDismissed = false;
                        try { alreadyDismissed = localStorage.getItem(dismissKey) === '1'; } catch { /* ignore */ }
                        if (!alreadyDismissed) {
                            setDupDeniedModal({
                                offerType: info.offer?.offerType || 'chips25',
                                reason: info.offer?.holdReason || 'duplicate_device',
                            });
                        }
                    }
                }
                setAdOfferStatusChecked(true);
            })
            .catch(() => { if (!cancelled) setAdOfferStatusChecked(true); });
        return () => { cancelled = true; };
    }, [alreadyVerified, pendingAdOffer?.offerType, user?.id]);

    const needsInPageEmailCodeForReturningPhone = Boolean(
        alreadyVerified && adOfferStatusChecked && !profileEmailVerified && pendingAdOffer?.offerType
    );

    // A completed account continues immediately without another verification form,
    // UNLESS they already verified their phone and returned here to enter their
    // 6-digit email code to unlock a pending Kings Club ad offer (or need to read
    // the duplicate-device denial popup).
    useEffect(() => {
        if (!checking && alreadyVerified && adOfferStatusChecked && !needsInPageEmailCodeForReturningPhone && !dupDeniedModal) {
            window.location.replace(nextPath || (fromRewards ? '/hub/new-player-rewards' : '/hub'));
        }
    }, [checking, alreadyVerified, adOfferStatusChecked, needsInPageEmailCodeForReturningPhone, dupDeniedModal, nextPath, fromRewards]);

    useEffect(() => {
        if (emailCodeCooldown <= 0) return undefined;
        const t = setTimeout(() => setEmailCodeCooldown((c) => Math.max(0, c - 1)), 1000);
        return () => clearTimeout(t);
    }, [emailCodeCooldown]);

    // Funnel: how many players reach this screen, and from where.
    useEffect(() => {
        if (checking || alreadyVerified) return;
        try { capture(FunnelEvents.PHONE_VERIFY_SHOWN, { welcome: isWelcome }); } catch (_e) { /* analytics is best-effort */ }
    }, [checking, alreadyVerified, isWelcome]);
    // The referral lane's place in the account's record of its first screens.
    // An ad lead's welcome opens on the phone form (choose is
    // skipped for them); it is the same lane, and until 2026-12-25 it was never counted.
    const toFirstStop = Boolean(nextPath?.startsWith(WELCOME_PAGE_PATH));
    const offerShown = isWelcome && !toFirstStop && (stage === 'choose' || stage === 'phone') && !checking && !alreadyVerified;
    useEffect(() => {
        if (!offerShown || typeof recordWelcomeStep !== 'function') return;
        for (const step of ['opening', 'offer']) recordWelcomeStep(step, { token: getAccessToken() });
    }, [offerShown]);

    // ── Resend cooldown ─────────────────────────────────────────────────
    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    const digits = phone.replace(/\D/g, '');
    const normalizedPhone = typeof normalizePhone === 'function'
        ? normalizePhone(phone, countryCode)
        : (digits.length === 10 ? '+1' + digits : '+' + digits);
    const phoneValid = typeof isValidPhoneE164 === 'function'
        ? isValidPhoneE164(normalizedPhone)
        : digits.length === 10;

    const deliveryWatch = useRef(0);
    const watchCodeDelivery = useCallback((messageId) => {
        const watchId = ++deliveryWatch.current;
        const startedAt = Date.now();
        const poll = async () => {
            if (deliveryWatch.current !== watchId || Date.now() - startedAt > 90000) return;
            try {
                const res = await fetch(`/api/sms/otp-status?sid=${encodeURIComponent(messageId)}`, { cache: 'no-store' });
                const answer = await res.json().catch(() => ({}));
                if (deliveryWatch.current !== watchId) return;
                if (answer.state === 'delivered') return;
                if (answer.state === 'not_delivered') {
                    setError(codeNotDeliveredMessage(answer.reason));
                    setCooldown(0);
                    return;
                }
            } catch (_e) { /* keep waiting; the timer still offers a resend */ }
            setTimeout(poll, 4000);
        };
        setTimeout(poll, 4000);
    }, []);
    useEffect(() => () => { deliveryWatch.current += 1; }, []);

    const sendCode = useCallback(async (overrideChannel) => {
        const activeChannel = typeof overrideChannel === 'string' ? overrideChannel : channel;
        if (busy || (cooldown > 0 && typeof overrideChannel !== 'string')) return;
        if (!phoneValid) {
            setError(
                countryCode === '+1'
                    ? 'Please Enter A Valid 10-Digit US/Canada Number, Or Pick Your Country Code'
                    : 'Please Enter A Valid International Phone Number'
            );
            return;
        }
        setBusy(true);
        setError('');
        setVipOffRamp(false);
        try {
            const payloadPhone =
                countryCode === '+1' && digits.length === 10 && !phone.trim().startsWith('+')
                    ? digits
                    : phone.trim();
            const hwFp = await import('../../src/lib/security/hardwareFingerprint.mjs')
                .then((m) => (typeof m?.getHardwareFingerprintHash === 'function' ? m.getHardwareFingerprintHash() : null))
                .catch(() => null);
            const res = await authedFetch('/api/sms/send-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: payloadPhone,
                    countryCode,
                    channel: activeChannel,
                    ...(hwFp ? { hwFp } : {}),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
                setVipOffRamp(Boolean(data.vipOffRamp));
                if (data.reason === 'phone_taken') {
                    clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
                    deliveryWatch.current += 1;
                    setCode('');
                    setSentPhone('');
                    setStage('phone');
                    setCooldown(0);
                }
                if (data.suggestedChannel) setCooldown(0);
                throw new Error(data.error || 'Failed To Send Code');
            }
            const storedDest = data.phone || normalizedPhone;
            setSentPhone(storedDest);
            // "Phone Call Sent" only when one was: a repeat tap sends nothing new.
            if (typeof overrideChannel === 'string' && !data.alreadySent) setChannel(overrideChannel);
            savePendingPhoneVerification(phoneChallengeStorage(), user.id, storedDest);
            setStage('code');
            setCode('');
            setCooldown(data.alreadySent ? data.retryAfter : RESEND_COOLDOWN_S);
            if (data.alreadySent) setError(data.message);
            // A CODE THAT NEVER ARRIVES IS SAID SO (2026-11-07): the carrier's
            // answer lands in sms_delivery_receipts; on a refusal the player is
            // told at once and may send a new code without waiting out the timer.
            if (data.messageId) watchCodeDelivery(data.messageId);
            if (!data.alreadySent) try { capture(FunnelEvents.PHONE_VERIFY_CODE_SENT, { welcome: isWelcome, channel: activeChannel }); } catch (_e) { /* best-effort */ }
            setTimeout(() => codeRef.current?.focus(), 50);
        } catch (err) {
            setError(err.message || 'Failed To Send Code');
        } finally {
            setBusy(false);
        }
    }, [busy, cooldown, digits, phone, countryCode, channel, normalizedPhone, phoneValid, isWelcome, user?.id, watchCodeDelivery]);

    const verifyCode = useCallback(async () => {
        if (busy) return;
        if (!/^\d{4,6}$/.test(code)) {
            setError('Please Enter The Verification Code');
            return;
        }
        setBusy(true);
        setError('');
        setVipOffRamp(false);
        try {
            // authedFetch attaches the bearer token; verify-otp only pays the
            // 500 phone Diamonds on the authenticated path.
            const verifyPhone = sentPhone || normalizedPhone;
            const deviceId = typeof getOrCreateClubArenaDeviceId === 'function'
                ? getOrCreateClubArenaDeviceId()
                : null;
            const res = await authedFetch('/api/sms/verify-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: verifyPhone,
                    countryCode: countryCodeRef.current || '+1',
                    code,
                    ...(deviceId ? { deviceId } : {}),
                }),
            });
            if (res.status === 401) throw new Error('Your Session Expired. Please Sign In Again.');
            const data = await res.json().catch(() => ({}));
            if (data.code === 'PHONE_BOUND_TO_EXISTING_ACCOUNT') {
                deliveryWatch.current += 1;
                clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
                setCode('');
                setSentPhone('');
                setStage('phone');
                setCooldown(0);
                setError('');
                setExistingAccountRecovery({
                    phone: verifyPhone,
                    existingAccount: data.existingAccount || {},
                });
                return;
            }
            if (data.reason === 'phone_taken') {
                deliveryWatch.current += 1;
                clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
                setCode('');
                setSentPhone('');
                setStage('phone');
                setCooldown(0);
            }
            if (!res.ok || !data.success) throw new Error(data.error || 'Verification Failed');
            clearPendingPhoneVerification(phoneChallengeStorage(), user.id);
            if (typeof clearPrefillPhone === 'function') clearPrefillPhone();
            try {
                if (typeof clearPendingPromoSignupToken === 'function') clearPendingPromoSignupToken();
            } catch (_promoClearErr) { /* ignore */ }
            deliveryWatch.current += 1;
            setResult(data);
            if (data.emailMasked) setEmailMasked(data.emailMasked);
            if (data.emailCodeSent) setEmailCodeCooldown(60);
            if (data.adOffer?.needsEmailAddress === true) setNoEmailOnFile(true);
            if (
                data.adOffer?.status === 'declined'
                && ['duplicate_device', 'duplicate_identity'].includes(String(data.adOffer.reason || '').toLowerCase())
            ) {
                setDupDeniedModal({
                    offerType: data.adOffer.offerType || 'chips25',
                    reason: data.adOffer.reason || 'duplicate_device',
                });
            }
            if (data.adOffer?.success && (data.adOffer.status === 'auto_issued' || data.adOffer.status === 'already_issued')) {
                setEmailOfferUnlocked({
                    ok: true,
                    verified: true,
                    adOffer: data.adOffer,
                    nextTournament35: data.adOffer.nextTournament35 || null,
                    playUrl: data.adOffer.playUrl || '/hub/club-arena/',
                });
                setProfileEmailVerified(true);
            }
            setStage('done');
            try {
                capture(FunnelEvents.PHONE_VERIFIED, {
                    welcome: isWelcome,
                    vip_granted: !!data.vipGranted,
                    welcome_choice: choice,
                    package_status: data.packageStatus || null,
                });
                import('../../src/lib/meta/completeRegistration')
                    .then((m) => m.reportMetaActivation({
                        eventName: 'PhoneVerified',
                        userId: user?.id,
                        email: user?.email,
                        phone: digits,
                        customData: { welcome: isWelcome },
                    }))
                    .catch(() => {});
            } catch (_e) { /* best-effort */ }
            // Hydrate the header and balance the way the old welcome popup did:
            // the VIP badge flips on and the diamonds land without a reload.
            try {
                const welcome = Number(data.welcomeDiamonds || 0);
                const bonus = Number(data.diamondsAwarded || 0);
                if (data.vipGranted) {
                    window.dispatchEvent(new CustomEvent('vip-status-changed', { detail: { vipGranted: true } }));
                }
                if (welcome > 0) {
                    busEmit.diamondsEarned(welcome, 'Phone Verified');
                }
                if (bonus > 0) {
                    busEmit.diamondsEarned(bonus, 'Phone Verified');
                }
                window.dispatchEvent(new Event('profile-updated'));
                // The official popup is for a package already in hand; this
                // screen just delivered it, so it never needs to show again.
                localStorage.setItem(`sp-welcome-shown-${user?.id}`, 'true');
            } catch (_e) { /* cosmetic */ }
        } catch (err) {
            setError(err.message || 'Verification Failed');
        } finally {
            setBusy(false);
        }
    }, [busy, code, sentPhone, normalizedPhone, user?.id, isWelcome, nextPath, choice]);

    const handleSwitchToExistingAccount = useCallback(async () => {
        if (switchingAccount) return;
        setSwitchingAccount(true);
        const existingAcct = existingAccountRecovery?.existingAccount || {};
        try {
            if (typeof sessionStorage !== 'undefined' && typeof ACCOUNT_RECOVERY_HINT_STORAGE_KEY === 'string') {
                sessionStorage.setItem(
                    ACCOUNT_RECOVERY_HINT_STORAGE_KEY,
                    JSON.stringify({
                        handle: existingAcct.handle || null,
                        maskedEmail: existingAcct.maskedEmail || null,
                        providers: Array.isArray(existingAcct.providers) ? existingAcct.providers : [],
                    })
                );
            }
        } catch { /* sessionStorage optional */ }
        try {
            clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
            await supabase.auth.signOut({ scope: 'local' });
        } catch { /* sign-out best effort */ }
        const loginHref = typeof buildSwitchToExistingAccountLoginHref === 'function'
            ? buildSwitchToExistingAccountLoginHref({ existingAccount: existingAcct, nextPath })
            : '/auth/login';
        if (typeof window !== 'undefined') {
            window.location.assign(loginHref);
        } else {
            router.replace(loginHref);
        }
    }, [switchingAccount, existingAccountRecovery, nextPath, router, user?.id]);

    const skip = useCallback(() => {
        if (busy) return;
        clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
        setBusy(true);
        // This session's flag first so the hub never bounces back; the metadata
        // write (for later sessions) is fired without holding the navigation.
        try { sessionStorage.setItem('phone_prompt_skipped', '1'); } catch (_e) { /* ignore */ }
        // The player just said "not now": the hub's reminder card waits for
        // the next session instead of popping up on the screen they land on.
        try { sessionStorage.setItem('sp_welcome_nudge_shown', '1'); } catch (_e) { /* ignore */ }
        try { capture(FunnelEvents.PHONE_VERIFY_SKIPPED, { welcome: isWelcome }); } catch (_e) { /* best-effort */ }
        if (stage === 'choose') {
            try { capture('vip_welcome_choice_picked', { choice: 'skip', welcome: isWelcome }); } catch (_e) { /* best-effort */ }
        }
        try {
            supabase.auth.updateUser({ data: { [DISMISS_KEY]: new Date().toISOString() } })
                .catch(() => { /* non-blocking */ });
        } catch (_e) { /* non-blocking */ }
        // Club Arena is a separate app behind a rewrite, so a club path is a
        // full navigation rather than a Next route change.
        if (nextPath) window.location.replace(nextPath);
        else router.replace('/hub');
    }, [router, busy, isWelcome, nextPath, user?.id]);

    const promoChips = Number(result?.promoChipsGranted || 0);

    // The pick-one welcome. A pick is remembered for this account and session
    // so a reload during the code step keeps it.
    const pickWelcome = useCallback((value) => {
        if (busy) return;
        setChoice(value);
        rememberWelcomeChoice(user?.id, value);
        try { capture('vip_welcome_choice_picked', { choice: value, welcome: isWelcome }); } catch (_e) { /* best-effort */ }
        setError('');
        setStage('phone');
    }, [busy, user?.id, isWelcome]);
    const changePick = useCallback(() => {
        if (busy) return;
        clearPendingPhoneVerification(phoneChallengeStorage(), user?.id);
        deliveryWatch.current += 1;
        setCode('');
        setError('');
        setStage('choose');
    }, [busy, user?.id]);
    const { state: introState } = useVipIntroPrompt(user?.id || null, { enabled: Boolean(user?.id) });

    const [rewards, setRewards] = useState(null);
    const granted = result?.packageStatus === 'granted' && Number(result.welcomeDiamonds) > 0;
    const needsReview = result?.packageStatus === 'mint_refused';
    useEffect(() => {
        if (!granted || !user?.id || stage !== 'done') return undefined;
        let active = true;
        // Read the settled balance. Never add the grant to a potentially stale cache.
        readArenaRewards(supabase, user.id)
            .then(snapshot => { if (active) setRewards(snapshot); })
            .catch(() => { /* Keep the verified receipt and original destination. */ });
        return () => { active = false; };
    }, [granted, stage, user?.id]);
    const currentRewards = rewards?.user_id === user?.id ? rewards : null;
    const wheelPath = currentRewards && afterPhoneReward(currentRewards, nextPath, choice, granted, promoChips);
    const rememberVipJourney = useCallback(() => {
        if (!user?.id) return;
        try {
            sessionStorage.setItem('phone_prompt_shown', '1');
        } catch (_e) { /* optional navigation state */ }
    }, [user?.id]);
    const goHub = useCallback(() => {
        // Picked the $1 VIP signup: the phone is verified, preserve nextPath through checkout.
        if (choice === 'vip' || choice === 'both') {
            rememberVipJourney();
            const vipUrl = nextPath
                ? `${VIP_MONTHLY_PURCHASE_PATH}?next=${encodeURIComponent(nextPath)}`
                : VIP_MONTHLY_PURCHASE_PATH;
            window.location.assign(vipUrl);
        }
        // A new player with no referral code comes back for Choose Your First
        // Stop, verified or skipped (Dan, 2026-12-25), ahead of every other landing.
        else if (nextPath && nextPath.startsWith(WELCOME_PAGE_PATH)) window.location.replace(nextPath);
        else if (emailOfferUnlocked?.playUrl) window.location.replace(chipsLanding(emailOfferUnlocked.playUrl));
        else if (result?.adOffer?.success && (result.adOffer.status === 'auto_issued' || result.adOffer.status === 'already_issued')) {
            window.location.replace(chipsLanding(result.adOffer.playUrl || TAKE_A_SEAT_PATH));
        }
        else if (wheelPath) window.location.replace(wheelPath);
        else if (nextPath && nextPath.startsWith('/hub/club-arena/invite/')) window.location.replace(nextPath);
        else if (promoChips > 0) window.location.replace(TAKE_A_SEAT_PATH);
        else if (nextPath) window.location.replace(nextPath);
        else router.replace(fromRewards ? '/hub/new-player-rewards' : '/hub');
    }, [router, nextPath, promoChips, choice, wheelPath, fromRewards, emailOfferUnlocked, result, rememberVipJourney]);

    const adOfferResult = result?.adOffer || null;
    const waitingEmailForAdOffer = Boolean(
        !emailOfferUnlocked
        && (adOfferResult?.status === 'waiting_email_verification' || needsInPageEmailCodeForReturningPhone)
    );
    const activeAdOfferType = emailOfferUnlocked?.adOffer?.offerType
        || adOfferResult?.offerType
        || pendingAdOffer?.offerType
        || null;

    // Retargeting custom pixel event for leads who verified phone but paused before email code
    const pendingEmailPixelFiredRef = useRef(false);
    useEffect(() => {
        if (!waitingEmailForAdOffer || !activeAdOfferType || pendingEmailPixelFiredRef.current) return;
        pendingEmailPixelFiredRef.current = true;
        try {
            if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
                window.fbq('trackCustom', 'OfferPendingEmail', { offer_type: activeAdOfferType });
            }
        } catch { /* non-blocking pixel event */ }
    }, [waitingEmailForAdOffer, activeAdOfferType]);

    const [buddyShareStatus, setBuddyShareStatus] = useState('');
    const handleShareKingsClub = useCallback(async () => {
        const shareUrl = 'https://smarter.poker/i/ZG9YGMZ';
        const shareText = 'Join me in KINGS CLUB on Smarter.Poker! Sign up and play nightly poker tournaments.';
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                await navigator.share({ title: 'Join KINGS CLUB On Smarter.Poker', text: shareText, url: shareUrl });
                setBuddyShareStatus('Shared!');
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(shareUrl);
                setBuddyShareStatus('Invite Link Copied!');
                return;
            }
        } catch { /* user cancelled share */ }
    }, []);

    const submitEmailCode = useCallback(async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (emailCodeBusy) return;
        const cleanDigits = emailCodeInput.replace(/\D/g, '');
        if (cleanDigits.length !== 6) {
            setEmailCodeError('Please Enter The 6-Digit Code From Your Email.');
            return;
        }
        setEmailCodeBusy(true);
        setEmailCodeError('');
        setEmailCodeInfo('');
        try {
            const res = await authedFetch('/api/email/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify_code', code: cleanDigits }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                throw new Error(data.error || 'Could Not Verify Email Code');
            }
            if (
                data.adOffer?.status === 'declined'
                && ['duplicate_device', 'duplicate_identity'].includes(String(data.adOffer.reason || '').toLowerCase())
            ) {
                setProfileEmailVerified(true);
                setDupDeniedModal({
                    offerType: data.adOffer.offerType || 'chips25',
                    reason: data.adOffer.reason || 'duplicate_device',
                });
                return;
            }
            setProfileEmailVerified(true);
            if (data.adOffer?.success === true && (data.adOffer.status === 'auto_issued' || data.adOffer.status === 'already_issued')) {
                setEmailOfferUnlocked(data);
                setEmailCodeInfo(
                    data.adOffer?.offerType === 'ticket35'
                        ? 'Email Verified! Your 35 Free Tournament Ticket Has Been Added To Your KINGS CLUB Cashier.'
                        : 'Email Verified! Your 25 Free Bankroll Builder Chips Have Been Added To Your KINGS CLUB Wallet.',
                );
            } else {
                setEmailCodeInfo('Email Verified! Continue To KINGS CLUB To Check Your Account Status.');
            }
        } catch (err) {
            setEmailCodeError(err.message || 'Could Not Verify Email Code');
        } finally {
            setEmailCodeBusy(false);
        }
    }, [emailCodeBusy, emailCodeInput]);

    const resendEmailCode = useCallback(async (withNewEmail = false) => {
        if (emailCodeBusy || (emailCodeCooldown > 0 && !withNewEmail)) return;
        setEmailCodeBusy(true);
        setEmailCodeError('');
        setEmailCodeInfo('');
        try {
            const payload = { action: 'resend' };
            if (withNewEmail && correctedEmail.trim()) {
                payload.newEmail = correctedEmail.trim();
            }
            const res = await authedFetch('/api/email/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                if (data.retryAfter) setEmailCodeCooldown(Number(data.retryAfter));
                throw new Error(data.error || 'Could Not Send Email Code');
            }
            if (data.emailMasked) setEmailMasked(data.emailMasked);
            setEmailBounceReason('');
            setEditingEmailTypo(false);
            setCorrectedEmail('');
            setEmailCodeCooldown(Number(data.cooldownSec || 60));
            setEmailCodeInfo(`Fresh 6-Digit Code Sent To ${data.emailMasked || 'Your Email'}.`);
        } catch (err) {
            setEmailCodeError(err.message || 'Could Not Send Email Code');
        } finally {
            setEmailCodeBusy(false);
        }
    }, [emailCodeBusy, emailCodeCooldown, correctedEmail]);

    // A refused grant must stay visible with a recovery path. Never initiate
    // a second verification or a new award just because the read was slow.
    const continueRef = useRef(goHub);
    useEffect(() => { continueRef.current = goHub; }, [goHub]);
    // Cancel navigation if this page unmounts before the toast ends.
    // Stay on screen while waiting for the in-page 6-digit email code so mobile
    // Facebook/Instagram In-App Browser users never get bounced away mid-step.
    useEffect(() => {
        if (stage !== 'done' || needsReview || waitingEmailForAdOffer || emailOfferUnlocked || dupDeniedModal) return undefined;
        const timer = setTimeout(() => continueRef.current(), 2000);
        return () => clearTimeout(timer);
    }, [stage, needsReview, waitingEmailForAdOffer, emailOfferUnlocked, dupDeniedModal]);

    const welcomeDiamonds = Number(result?.welcomeDiamonds || 0);
    const bonusDiamonds = Number(result?.diamondsAwarded || 0);
    const packageStatus = result?.packageStatus || (welcomeDiamonds > 0 ? 'granted' : 'already_claimed');
    const isDecFreeChipsPromo = isDecemberSignup(user?.created_at);
    const doneLead = packageStatus === 'withheld_disposable'
        ? 'Your Phone Number Is Verified. The 500 Free Diamonds Are Not Available To Accounts Registered With A Temporary Email Address.'
        : result?.packageStatus === 'already_claimed' && !adOfferResult
            ? 'Your Phone Number Is Verified. The 500 Free Diamonds Were Already Paid For This Account Or This Phone Number.'
        : adOfferResult?.status === 'declined' && ['duplicate_device', 'duplicate_identity'].includes(String(adOfferResult?.reason || '').toLowerCase())
            ? 'Your Phone Number Is Verified. You Already Have Another Account On This Device And Are Not Eligible For Free Chips.'
            : (emailOfferUnlocked?.adOffer?.status === 'auto_issued' || adOfferResult?.status === 'auto_issued') && activeAdOfferType === 'ticket35'
            ? 'Your Phone And Email Are Verified. Your 35 Free Tournament Ticket Has Been Added To Your KINGS CLUB Cashier (Valid 30 Days)!'
            : (emailOfferUnlocked?.adOffer?.status === 'auto_issued' || adOfferResult?.status === 'auto_issued') && activeAdOfferType === 'chips25'
                ? 'Your Phone And Email Are Verified. 25 Free Bankroll Builder Chips Have Been Added To Your KINGS CLUB Wallet!'
                : waitingEmailForAdOffer && activeAdOfferType === 'ticket35'
                    ? 'Phone Verified! Final Step: Enter The 6-Digit Code We Just Emailed You Below (Or Tap The Email Link) To Auto-Unlock Your 35 Free Tournament Ticket.'
                    : waitingEmailForAdOffer && activeAdOfferType === 'chips25'
                        ? 'Phone Verified! Final Step: Enter The 6-Digit Code We Just Emailed You Below (Or Tap The Email Link) To Auto-Unlock Your 25 Free Bankroll Builder Chips.'
                        : (choice === 'vip' || choice === 'both')
                            ? 'Your Phone Number Is Verified. Next, Join VIP For $1 To Get 500 Diamonds And 25 Chips.'
                            : result?.promoChipsStatus === 'unconfirmed'
                                ? 'Your Phone Number Is Verified. Check Your Player Wallet To Confirm Your Chips.'
                                : 'Your Phone Number Is Verified.';

    return (
        <>
            {OpeningComponent}
            <SEOHead
                title={isDecFreeChipsPromo ? 'Verify Your Phone For 25 Free Chips + 500 Diamonds' : 'Verify Your Phone For 500 Free Diamonds'}
                description={isDecFreeChipsPromo
                    ? 'Verify Your Phone Number On Smarter.Poker For 25 Free Chips And 500 Diamonds, Plus Another 25 Chips When You Join VIP For $1.'
                    : 'Verify Your Phone Number On Smarter.Poker For 500 Free Diamonds, Or Join VIP For $1 To Also Get 500 Diamonds And 25 Chips.'}
                canonical="/hub/verify-phone"
                noindex
            />
            {existingAccountRecovery && (() => {
                const existingAcct = existingAccountRecovery.existingAccount || {};
                const formattedPhone = typeof formatRecoveryPhoneForCard === 'function'
                    ? formatRecoveryPhoneForCard(existingAccountRecovery.phone)
                    : (existingAccountRecovery.phone || 'Your Phone Number');
                const handlePart = existingAcct.handle ? ` (${existingAcct.handle})` : '';
                const providerCallout = typeof describeExistingAccountSignInCallout === 'function'
                    ? describeExistingAccountSignInCallout(existingAcct)
                    : 'Sign In To Your Existing Smarter.Poker Account';
                return (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="verify-phone-account-recovery-title"
                        data-testid="verify-phone-account-recovery-card"
                        style={{
                            position: 'fixed',
                            inset: 0,
                            zIndex: 9999,
                            background: 'rgba(2, 6, 23, 0.86)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 16,
                            boxSizing: 'border-box',
                            fontFamily: "var(--font-inter), system-ui, -apple-system, sans-serif",
                        }}
                    >
                        <div
                            style={{
                                width: 'min(460px, 100%)',
                                background: '#0f172a',
                                border: '1.5px solid #38bdf8',
                                borderRadius: 14,
                                padding: 24,
                                color: '#f8fafc',
                                boxShadow: '0 24px 60px rgba(0,0,0,0.72)',
                                textAlign: 'left',
                            }}
                        >
                            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7dd3fc', marginBottom: 8 }}>
                                Existing Account Found
                            </div>
                            <h2 id="verify-phone-account-recovery-title" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#ffffff', lineHeight: 1.3 }}>
                                Phone Already Verified On Your Existing Account
                            </h2>
                            <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.55, color: '#e2e8f0' }}>
                                {`This phone number (${formattedPhone}) is already verified on your existing account${handlePart} - along with any chips or Diamonds on it.`}
                            </p>
                            <div
                                data-testid="verify-phone-account-recovery-hint"
                                style={{
                                    margin: '0 0 18px',
                                    padding: '12px 14px',
                                    borderRadius: 10,
                                    background: 'rgba(14, 116, 144, 0.22)',
                                    border: '1px solid rgba(56, 189, 248, 0.45)',
                                    color: '#dff4ff',
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    lineHeight: 1.45,
                                }}
                            >
                                {providerCallout}
                            </div>
                            <button
                                type="button"
                                data-testid="verify-phone-switch-existing-account"
                                disabled={switchingAccount}
                                onClick={handleSwitchToExistingAccount}
                                style={{
                                    width: '100%',
                                    minHeight: 46,
                                    padding: '12px 16px',
                                    borderRadius: 10,
                                    border: 0,
                                    background: '#38bdf8',
                                    color: '#06121f',
                                    fontWeight: 800,
                                    fontSize: 15,
                                    cursor: switchingAccount ? 'wait' : 'pointer',
                                }}
                            >
                                {switchingAccount ? 'Switching Accounts...' : 'Switch To My Existing Account'}
                            </button>
                            <button
                                type="button"
                                data-testid="verify-phone-use-different-number"
                                disabled={switchingAccount}
                                onClick={() => {
                                    setExistingAccountRecovery(null);
                                    setStage('phone');
                                }}
                                style={{
                                    width: '100%',
                                    marginTop: 10,
                                    minHeight: 40,
                                    padding: '9px 14px',
                                    borderRadius: 10,
                                    border: '1px solid #334155',
                                    background: 'transparent',
                                    color: '#cbd5e1',
                                    fontWeight: 600,
                                    fontSize: 13,
                                    cursor: switchingAccount ? 'not-allowed' : 'pointer',
                                }}
                            >
                                Use A Different Phone Number
                            </button>
                        </div>
                    </div>
                );
            })()}
            {dupDeniedModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="verify-phone-dup-denied-title"
                    data-testid="verify-phone-dup-denied-popup"
                    style={{
                        position: 'fixed',
                        inset: 0,
                        zIndex: 9999,
                        background: 'rgba(2, 6, 23, 0.82)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 16,
                        boxSizing: 'border-box',
                    }}
                >
                    <div
                        style={{
                            width: 'min(440px, 100%)',
                            background: '#0f172a',
                            border: '1px solid #f43f5e',
                            borderRadius: 12,
                            padding: 24,
                            color: '#f8fafc',
                            boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
                            textAlign: 'center',
                        }}
                    >
                        <h2 id="verify-phone-dup-denied-title" style={{ margin: '0 0 10px', fontSize: 19, fontWeight: 800, color: '#fda4af' }}>
                            Not Eligible For Free Chips
                        </h2>
                        <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, color: '#e2e8f0' }}>
                            You Already Have Another Account On This Device And Are Not Eligible For Free Chips.
                        </p>
                        <p style={{ margin: '0 0 20px', fontSize: 12, lineHeight: 1.5, color: '#94a3b8' }}>
                            A Copy Of This Notice Has Also Been Sent To Your Club Messenger Thread With Dan (KingFish).
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setDupDeniedModal(null);
                                const dismissKey = user?.id
                                    ? `sp_kc_dup_denied_dismissed_v1:${user.id}`
                                    : 'sp_kc_dup_denied_dismissed_v1';
                                try { localStorage.setItem(dismissKey, '1'); } catch { /* ignore */ }
                            }}
                            style={{
                                width: '100%',
                                padding: '11px 16px',
                                borderRadius: 8,
                                border: 0,
                                background: '#38bdf8',
                                color: '#06121f',
                                fontWeight: 800,
                                fontSize: 14,
                                cursor: 'pointer',
                            }}
                        >
                            OK, Got It
                        </button>
                    </div>
                </div>
            )}
            {pendingAdOffer?.offerType && !checking && !alreadyVerified && stage !== 'done' && (
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="verify-phone-ad-offer-banner"
                    style={{
                        width: '100%',
                        background: '#000',
                        padding: '12px 12px 0',
                        display: 'flex',
                        justifyContent: 'center',
                        boxSizing: 'border-box',
                    }}
                >
                    <div
                        style={{
                            width: 'min(620px, 100%)',
                            padding: '11px 14px',
                            borderRadius: 6,
                            border: pendingAdOffer.offerType === 'ticket35' ? '1px solid #38bdf8' : '1px solid #10b981',
                            background: pendingAdOffer.offerType === 'ticket35'
                                ? 'linear-gradient(180deg, rgba(14, 116, 144, 0.72) 0%, rgba(11, 17, 32, 0.96) 100%)'
                                : 'linear-gradient(180deg, rgba(6, 78, 59, 0.72) 0%, rgba(11, 17, 32, 0.96) 100%)',
                            color: '#f2f7ff',
                            fontFamily: "var(--font-inter), system-ui, -apple-system, sans-serif",
                            fontSize: 13,
                            fontWeight: 600,
                            lineHeight: 1.45,
                            textAlign: 'center',
                        }}
                    >
                        <span style={{ color: pendingAdOffer.offerType === 'ticket35' ? '#7dd3fc' : '#6ee7b7', fontWeight: 800 }}>
                            {pendingAdOffer.offerType === 'ticket35'
                                ? 'Reserved In KINGS CLUB: 35 Free Tournament Ticket (Valid 30 Days)'
                                : 'Reserved In KINGS CLUB: 25 Free Bankroll Builder Chips'}
                        </span>
                        <span>
                            {profileEmailVerified
                                ? (pendingAdOffer.offerType === 'ticket35'
                                    ? ' · 1 Quick Step: Verify Your Phone Below To Auto-Drop Your 35 Free Ticket Immediately'
                                    : ' · 1 Quick Step: Verify Your Phone Below To Auto-Drop Your 25 Free Chips Immediately')
                                : (pendingAdOffer.offerType === 'ticket35'
                                    ? ' · Verify Your Phone Below & Enter Your 6-Digit Email Code To Auto-Drop Your 35 Free Ticket'
                                    : (askForEmail
                                        ? ' · Verify Your Phone Below, Then Your Email, To Get Your 25 Free Chips'
                                        : ' · Verify Your Phone Below & Enter Your 6-Digit Email Code To Auto-Drop Your 25 Free Chips'))}
                        </span>
                    </div>
                </div>
            )}
            {isWelcome && nextPath && pendingDestinationLabel && !pendingAdOffer?.offerType && !checking && !alreadyVerified && stage !== 'done' && stage !== 'choose' && (
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="verify-phone-continuity-bar"
                    style={{
                        width: '100%',
                        background: '#000',
                        padding: '12px 12px 0',
                        display: 'flex',
                        justifyContent: 'center',
                        boxSizing: 'border-box',
                    }}
                >
                    <div
                        style={{
                            width: 'min(620px, 100%)',
                            padding: '10px 14px',
                            borderRadius: 0,
                            border: '1px solid #3a7fbd',
                            background: 'linear-gradient(180deg, #10243a 0%, #0b1120 100%)',
                            boxShadow: 'inset 0 1px 0 rgba(134, 218, 255, 0.34)',
                            color: '#f2f7ff',
                            fontFamily: "var(--font-inter), system-ui, -apple-system, sans-serif",
                            fontSize: 13,
                            fontWeight: 600,
                            lineHeight: 1.45,
                            textAlign: 'center',
                        }}
                    >
                        <span style={{ color: '#38bdf8', fontWeight: 800 }}>
                            {`Waiting Next: ${pendingDestinationLabel}`}
                        </span>
                        <span>
                            {' · Claim Your 500 Free Diamonds In 15 Seconds, Or Skip Straight There'}
                        </span>
                    </div>
                </div>
            )}
            {prefilledFromLink && !checking && !alreadyVerified && stage === 'phone' && (
                <div
                    role="status"
                    data-testid="verify-phone-prefilled-note"
                    style={{
                        maxWidth: 460,
                        margin: '12px auto 0',
                        padding: '0 16px',
                    }}
                >
                    <div
                        style={{
                            padding: '9px 12px',
                            borderRadius: 9,
                            background: 'rgba(18, 158, 210, 0.16)',
                            border: '1px solid rgba(79, 197, 255, 0.4)',
                            color: '#dff4ff',
                            fontSize: 13,
                            fontWeight: 600,
                            textAlign: 'center',
                        }}
                    >
                        Phone Number Prefilled From Your Invite. Tap Send Code Below To Verify In One Tap.
                    </div>
                </div>
            )}
            {waitingEmailForAdOffer && !checking && (stage === 'done' || needsInPageEmailCodeForReturningPhone) ? (
                <div
                    data-testid="verify-email-code-step"
                    style={{
                        minHeight: '100vh',
                        background: '#050912',
                        color: '#eef6ff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '24px 16px',
                        boxSizing: 'border-box',
                        fontFamily: "var(--font-inter), system-ui, -apple-system, sans-serif",
                    }}
                >
                    <div
                        style={{
                            width: 'min(480px, 100%)',
                            background: '#0d1626',
                            border: activeAdOfferType === 'ticket35' ? '1px solid #38bdf8' : '1px solid #10b981',
                            borderRadius: 14,
                            padding: '24px 20px',
                            boxShadow: '0 18px 50px rgba(0, 0, 0, 0.55)',
                        }}
                    >
                        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: activeAdOfferType === 'ticket35' ? '#7dd3fc' : '#6ee7b7', marginBottom: 8 }}>
                            Step 2 Of 2 · Instant Email Unlock
                        </div>
                        <h1 style={{ margin: '0 0 10px', fontSize: 22, fontWeight: 800, color: '#ffffff', lineHeight: 1.25 }}>
                            {askForEmail
                                ? `Verify Your Email To Get Your ${activeAdOfferType === 'ticket35' ? '35 Free Ticket' : '25 Free Chips'}`
                                : activeAdOfferType === 'ticket35'
                                ? 'Enter Your 6-Digit Email Code For Your 35 Free Ticket'
                                : 'Enter Your 6-Digit Email Code For Your 25 Free Chips'}
                        </h1>
                        <p style={{ margin: '0 0 16px', fontSize: 14, color: '#cbd5e1', lineHeight: 1.5 }}>
                            {askForEmail
                                ? 'Your Phone Is Verified. Facebook Did Not Share An Email, So Enter Yours Below And We Will Send A 6-Digit Code.'
                                : `Your phone is verified${welcomeDiamonds > 0 ? ` (+${welcomeDiamonds} Diamonds)` : ''}. Enter the 6-digit code we emailed to ${emailMasked || 'your email'} (or tap the link inside that email) so your reward drops into KINGS CLUB immediately.`}
                        </p>
                        {emailBounceReason && (
                            <div style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 8, background: 'rgba(190, 18, 60, 0.2)', border: '1px solid #fb7185', color: '#fecdd3', fontSize: 13 }}>
                                Our Last Email Bounced. Tap Fix Email Typo Below To Update Your Email And Send A Fresh Code.
                            </div>
                        )}
                        {!askForEmail && <form onSubmit={submitEmailCode} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <input
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={emailCodeInput}
                                onChange={(e) => { setEmailCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6)); setEmailCodeError(''); }}
                                placeholder="000000"
                                aria-label="6-Digit Email Verification Code"
                                style={{
                                    width: '100%',
                                    padding: '14px 16px',
                                    borderRadius: 10,
                                    border: activeAdOfferType === 'ticket35' ? '1px solid #38bdf8' : '1px solid #10b981',
                                    background: '#050b14',
                                    color: '#ffffff',
                                    fontSize: 24,
                                    fontWeight: 800,
                                    letterSpacing: '0.28em',
                                    textAlign: 'center',
                                    boxSizing: 'border-box',
                                }}
                            />
                            {emailCodeError && <div role="alert" style={{ color: '#fda4af', fontSize: 13, fontWeight: 600 }}>{emailCodeError}</div>}
                            {emailCodeInfo && <div role="status" style={{ color: '#6ee7b7', fontSize: 13, fontWeight: 600 }}>{emailCodeInfo}</div>}
                            <button
                                type="submit"
                                disabled={emailCodeBusy || emailCodeInput.length !== 6}
                                style={{
                                    width: '100%',
                                    minHeight: 48,
                                    borderRadius: 10,
                                    border: 0,
                                    background: activeAdOfferType === 'ticket35' ? '#38bdf8' : '#10b981',
                                    color: '#06121f',
                                    fontSize: 15,
                                    fontWeight: 800,
                                    cursor: emailCodeBusy || emailCodeInput.length !== 6 ? 'not-allowed' : 'pointer',
                                    opacity: emailCodeBusy || emailCodeInput.length !== 6 ? 0.6 : 1,
                                }}
                            >
                                {emailCodeBusy
                                    ? 'Verifying Code...'
                                    : activeAdOfferType === 'ticket35'
                                        ? 'Verify Email & Unlock 35 Free Ticket'
                                        : 'Verify Email & Unlock 25 Free Chips'}
                            </button>
                        </form>}
                        {askForEmail && emailCodeError && <div role="alert" style={{ color: '#fda4af', fontSize: 13, fontWeight: 600 }}>{emailCodeError}</div>}
                        {!askForEmail && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                disabled={emailCodeBusy || emailCodeCooldown > 0}
                                onClick={() => resendEmailCode(false)}
                                style={{
                                    background: 'transparent',
                                    border: '1px solid #334155',
                                    color: '#e2e8f0',
                                    borderRadius: 8,
                                    padding: '8px 12px',
                                    fontSize: 13,
                                    fontWeight: 600,
                                    cursor: emailCodeBusy || emailCodeCooldown > 0 ? 'not-allowed' : 'pointer',
                                }}
                            >
                                {emailCodeCooldown > 0 ? `Resend Code In ${emailCodeCooldown}s` : 'Send New Code'}
                            </button>
                            <button
                                type="button"
                                disabled={emailCodeBusy}
                                onClick={() => { setEditingEmailTypo((v) => !v); setEmailCodeError(''); }}
                                style={{
                                    background: 'transparent',
                                    border: 0,
                                    color: '#7dd3fc',
                                    fontSize: 13,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    textDecoration: 'underline',
                                }}
                            >
                                {editingEmailTypo ? 'Cancel Email Edit' : 'Wrong Email? Fix Typo'}
                            </button>
                        </div>}
                        {(editingEmailTypo || askForEmail) && (
                            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <input
                                    type="email"
                                    value={correctedEmail}
                                    onChange={(e) => setCorrectedEmail(e.target.value)}
                                    placeholder={askForEmail ? 'Enter Your Email Address' : 'Enter Your Correct Email Address'}
                                    autoComplete="email"
                                    aria-label={askForEmail ? 'Email Address' : 'Correct Email Address'}
                                    style={{
                                        width: '100%',
                                        padding: '10px 12px',
                                        borderRadius: 8,
                                        border: '1px solid #475569',
                                        background: '#050b14',
                                        color: '#ffffff',
                                        fontSize: 14,
                                        boxSizing: 'border-box',
                                    }}
                                />
                                <button
                                    type="button"
                                    disabled={emailCodeBusy || !correctedEmail.trim()}
                                    onClick={() => resendEmailCode(true)}
                                    style={{
                                        width: '100%',
                                        minHeight: 42,
                                        borderRadius: 8,
                                        border: 0,
                                        background: '#2563eb',
                                        color: '#ffffff',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        cursor: emailCodeBusy ? 'not-allowed' : 'pointer',
                                    }}
                                >
                                    Save Email & Send 6-Digit Code
                                </button>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={goHub}
                            style={{
                                width: '100%',
                                marginTop: 16,
                                minHeight: 40,
                                background: 'transparent',
                                border: 0,
                                color: '#94a3b8',
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                            }}
                        >
                            Skip For Now And Enter KINGS CLUB
                        </button>
                    </div>
                </div>
            ) : emailOfferUnlocked ? (
                <div
                    data-testid="verify-email-code-unlocked"
                    style={{
                        minHeight: '100vh',
                        background: '#050912',
                        color: '#eef6ff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '24px 16px',
                        boxSizing: 'border-box',
                        fontFamily: "var(--font-inter), system-ui, -apple-system, sans-serif",
                    }}
                >
                    <div
                        style={{
                            width: 'min(480px, 100%)',
                            background: '#0d1626',
                            border: '1px solid #10b981',
                            borderRadius: 14,
                            padding: '28px 22px',
                            textAlign: 'center',
                        }}
                    >
                        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#6ee7b7', marginBottom: 8 }}>
                            Reward Unlocked In KINGS CLUB
                        </div>
                        <h1 style={{ margin: '0 0 12px', fontSize: 23, fontWeight: 800, color: '#ffffff' }}>
                            {activeAdOfferType === 'ticket35'
                                ? 'Your 35 Free Tournament Ticket Is Live!'
                                : 'Your 25 Free Chips Are In Your Wallet!'}
                        </h1>
                        <p style={{ margin: '0 0 18px', fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
                            {emailOfferUnlocked.nextTournament35?.name
                                ? `Next 35-Chip Tournament: ${emailOfferUnlocked.nextTournament35.name}${emailOfferUnlocked.nextTournament35.startLabel ? ` (${emailOfferUnlocked.nextTournament35.startLabel})` : ''}.`
                                : doneLead}
                        </p>
                        {activeAdOfferType === 'ticket35' && (
                            <ol style={{ margin: '0 0 18px', padding: '12px 14px 12px 30px', background: '#081220', border: '1px solid #1e3a5f', borderRadius: 10, textAlign: 'left', fontSize: 13, color: '#dbeafe', lineHeight: 1.6 }}>
                                <li>Tap Redeem In KINGS CLUB Cashier Tickets.</li>
                                <li>Register For The Nightly 35K Tournament.</li>
                            </ol>
                        )}
                        <a
                            href={emailOfferUnlocked.playUrl || nextPath || '/hub/club-arena/'}
                            style={{
                                display: 'inline-block',
                                width: '100%',
                                padding: '14px 18px',
                                borderRadius: 10,
                                background: '#10b981',
                                color: '#052e16',
                                fontWeight: 800,
                                fontSize: 15,
                                textDecoration: 'none',
                                boxSizing: 'border-box',
                            }}
                        >
                            {emailOfferUnlocked.nextTournament35?.name ? 'Register For Next 35 Tournament' : 'Enter KINGS CLUB Now'}
                        </a>
                        <button
                            type="button"
                            onClick={handleShareKingsClub}
                            style={{
                                width: '100%',
                                marginTop: 10,
                                padding: '11px 16px',
                                borderRadius: 10,
                                border: '1px solid #38bdf8',
                                background: 'transparent',
                                color: '#7dd3fc',
                                fontWeight: 700,
                                fontSize: 13,
                                cursor: 'pointer',
                                boxSizing: 'border-box',
                            }}
                        >
                            {buddyShareStatus || 'Share KINGS CLUB With A Poker Friend'}
                        </button>
                    </div>
                </div>
            ) : stage === 'choose' && !checking && !alreadyVerified ? (
                <VerifyWelcomeChoice
                    introState={introState}
                    signedUpAt={user?.created_at}
                    destinationLabel={pendingDestinationLabel}
                    busy={busy}
                    onChooseBoth={() => pickWelcome('both')}
                    onChooseVip={() => {
                        if (busy) return;
                        rememberVipJourney();
                        rememberWelcomeChoice(user?.id, 'vip');
                        try { capture('vip_welcome_choice_picked', { choice: 'vip', welcome: isWelcome }); } catch (_e) { /* best-effort */ }
                        window.location.assign(nextPath ? `${VIP_MONTHLY_PURCHASE_PATH}?next=${encodeURIComponent(nextPath)}` : VIP_MONTHLY_PURCHASE_PATH);
                    }}
                    onChoosePhone={() => pickWelcome('phone')}
                    onSkip={skip}
                />
            ) : (
            <VerificationConsole signedUpAt={user?.created_at} checking={checking} alreadyVerified={alreadyVerified} stage={stage}
                balance={currentRewards?.diamond_balance}
                wheelPath={toFirstStop ? null : wheelPath}
                toFirstStop={toFirstStop}
                returningToRewards={fromRewards && !nextPath && !promoChips}
                busy={busy} error={error} vipOffRamp={vipOffRamp} phone={phone} digits={digits} code={code} codeRef={codeRef}
                cooldown={cooldown} formatPhone={(val) => formatPhone(val, countryCode)}
                countryCode={countryCode} countryCodes={COUNTRY_CODES}
                onCountryCodeChange={(event) => {
                    const nextCode = event.target.value;
                    setCountryCode(nextCode);
                    countryCodeRef.current = nextCode;
                    setError('');
                    setVipOffRamp(false);
                }}
                channel={channel}
                onChannelChange={(nextChannel) => { setChannel(nextChannel); setError(''); setVipOffRamp(false); }}
                whatsappEnabled={whatsappEnabled}
                phoneValid={phoneValid}
                normalizedPhone={stage === 'code' && sentPhone ? sentPhone : normalizedPhone}
                sendCode={() => sendCode()}
                sendViaChannel={(altChannel) => sendCode(altChannel)}
                verifyCode={verifyCode}
                skip={skip} goHub={goHub} doneLead={doneLead}
                welcomeDiamonds={welcomeDiamonds} bonusDiamonds={bonusDiamonds} promoChips={promoChips} packageStatus={packageStatus}
                continueLabel={
                    (choice === 'vip' || choice === 'both')
                        ? 'Continue To VIP Checkout'
                        : toFirstStop
                        ? 'Choose Your First Stop'
                        : promoChips > 0
                        || safeClubArenaPath(nextPath)
                        || (typeof safePostAuthInvitePath === 'function' && Boolean(safePostAuthInvitePath(nextPath)?.startsWith('/club-invite/')))
                        ? 'Continue To The Club'
                        : (nextPath ? 'Continue' : undefined)
                }
                onPhoneChange={(event) => { setPhone(event.target.value); setError(''); setVipOffRamp(false); }}
                onCodeChange={(event) => {
                    setCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setError('');
                }}
                changePhone={() => { if (!busy) { deliveryWatch.current += 1; setCode(''); clearPendingPhoneVerification(phoneChallengeStorage(), user?.id); setStage('phone'); setError(''); } }}
                choice={choice}
                onChangeChoice={changePick}
                onVipCheckout={rememberVipJourney}
                checkoutHref={nextPath ? `${VIP_MONTHLY_PURCHASE_PATH}?next=${encodeURIComponent(nextPath)}` : VIP_MONTHLY_PURCHASE_PATH}
                showVipUpgradeNudge={choice === 'phone' && (introState === 'intro' || introState === 'verify')}
                canInstallPwa={!isStandalonePwa && !pwaDismissed && Boolean(deferredInstallPrompt)}
                isIosSafari={!isStandalonePwa && !pwaDismissed && isIosSafari}
                onInstallPwa={handlePwaInstall}
                onDismissPwa={dismissPwaPrompt}
            />
            )}
        </>
    );
}
