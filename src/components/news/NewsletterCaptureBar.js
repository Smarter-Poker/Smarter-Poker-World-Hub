import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/router';
import { getAccessToken, getAuthUserId } from '../../lib/authUtils';
import { getActiveGuestOffer, isPokerNearMePath, subscribeGuestOffers } from '../../lib/seo/guestOffers.mjs';
import styles from './NewsletterCaptureBar.module.css';

export const WIRE_SUBSCRIBED_KEY = 'sp_wire_subscribed_v1';
export const WIRE_DISMISSED_KEY = 'sp_wire_dismissed_v1';
export const WIRE_SESSION_CHECKED_KEY = 'sp_wire_session_checked_v1';
export const WIRE_SUBSCRIPTION_CHANGED_EVENT = 'sp-wire-subscription-changed';

const SUBSCRIBED_PREFERENCE_MODES = new Set(['all', 'wire_only', 'snooze_30d']);
const UNSUBSCRIBED_PREFERENCE_MODES = new Set(['unsubscribe', 'unsubscribed']);

// Single owner of the cross-surface "this browser is a Weekly Wire subscriber" state. Every
// preference screen calls this after the server confirms a change, so every mounted capture bar
// hides (or returns for an opt-out) immediately and the next session check re-reads the server.
export function applyWireSubscriptionMode(mode) {
    if (typeof window === 'undefined') return;
    const cleanMode = String(mode || '').trim();
    try {
        if (SUBSCRIBED_PREFERENCE_MODES.has(cleanMode)) {
            window.localStorage.setItem(WIRE_SUBSCRIBED_KEY, '1');
        } else if (UNSUBSCRIBED_PREFERENCE_MODES.has(cleanMode)) {
            window.localStorage.removeItem(WIRE_SUBSCRIBED_KEY);
        }
    } catch {
        /* ignore storage restrictions */
    }
    try {
        window.sessionStorage.removeItem(WIRE_SESSION_CHECKED_KEY);
    } catch {
        /* ignore storage restrictions */
    }
    try {
        window.dispatchEvent(new Event(WIRE_SUBSCRIPTION_CHANGED_EVENT));
    } catch {
        /* ignore environments without Event */
    }
}

// One subscribe bar per screen (Dan, 2026-12-22). Every inline bar that mounts registers here,
// in mount order. The first inline bar on the page owns the slot; any later inline bar and the
// global floating bar yield to it. This is the runtime half of the rule: a page that mounts an
// inline bar never has to be added to a hand-kept list for the floating bar to step aside.
const inlineCaptureBarRegistry = [];
export const WIRE_INLINE_BAR_CHANGED_EVENT = 'sp-wire-inline-bar-changed';

function announceInlineCaptureBarChange() {
    if (typeof window === 'undefined') return;
    try {
        window.dispatchEvent(new Event(WIRE_INLINE_BAR_CHANGED_EVENT));
    } catch {
        /* ignore environments without Event */
    }
}

export function registerInlineCaptureBar(token) {
    if (!inlineCaptureBarRegistry.includes(token)) inlineCaptureBarRegistry.push(token);
    announceInlineCaptureBarChange();
    return () => {
        const at = inlineCaptureBarRegistry.indexOf(token);
        if (at >= 0) inlineCaptureBarRegistry.splice(at, 1);
        announceInlineCaptureBarChange();
    };
}

export function readInlineCaptureBarSlot() {
    return { count: inlineCaptureBarRegistry.length, owner: inlineCaptureBarRegistry[0] || null };
}

// Which signed-in member the session check last read; keyed per member so switching accounts in
// one tab re-checks, and de-duplicates the check while its request is still in flight.
let sessionCheckInFlightFor = '';

const EMAIL_SHAPE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeCapturePath(rawPath) {
    const base = String(rawPath || '').split(/[?#]/, 1)[0].trim();
    if (!base) return '';
    return base.length > 1 ? base.replace(/\/+$/, '') : base;
}

export function isNewsletterCaptureRoute(rawPath) {
    const raw = String(rawPath || '').split(/[?#]/, 1)[0].trim();
    if (!raw) return false;
    const norm = normalizeCapturePath(raw);
    if (
        norm === '/hub/magazine/print' ||
        norm.startsWith('/hub/magazine/print/') ||
        norm === '/hub/magazine/table-tent' ||
        norm.startsWith('/hub/magazine/table-tent/') ||
        norm === '/hub/magazine/poker-rooms' ||
        norm.startsWith('/hub/magazine/poker-rooms/') ||
        norm === '/hub/magazine/rss.xml'
    ) {
        return false;
    }
    return (
        raw.startsWith('/tools/') ||
        norm === '/hub/article' ||
        norm.startsWith('/hub/article/') ||
        raw.startsWith('/hub/poker-near-me') ||
        raw.startsWith('/hub/poker-series') ||
        raw.startsWith('/hub/series/') ||
        norm === '/hub/wire' ||
        norm.startsWith('/hub/wire/') ||
        norm === '/hub/magazine' ||
        norm.startsWith('/hub/magazine/') ||
        norm === '/hub/news' ||
        norm.startsWith('/hub/news/') ||
        norm === '/learn' ||
        norm.startsWith('/learn/') ||
        norm === '/rules' ||
        norm.startsWith('/rules/') ||
        norm === '/games' ||
        norm.startsWith('/games/') ||
        norm === '/poker-rooms' ||
        norm.startsWith('/poker-rooms/') ||
        norm === '/freerolls' ||
        norm === '/weekend-tournaments' ||
        norm === '/research' ||
        norm.startsWith('/research/') ||
        norm === '/glossary' ||
        norm.startsWith('/glossary/') ||
        raw.startsWith('/hub/venues/') ||
        raw.startsWith('/hub/tours/') ||
        norm === '/hub/poker-tours' ||
        norm === '/hub/daily-tournaments' ||
        norm === '/hub/events-calendar'
    );
}

export function deriveCaptureSource(rawPath) {
    const raw = String(rawPath || '').split(/[?#]/, 1)[0].trim();
    const norm = normalizeCapturePath(raw);
    if (raw.startsWith('/tools/')) return 'capture:tools';
    if (norm === '/hub/article' || norm.startsWith('/hub/article/')) return 'capture:article';
    if (raw.startsWith('/hub/poker-near-me')) return 'capture:poker-near-me';
    if (raw.startsWith('/hub/poker-series') || raw.startsWith('/hub/series/')) return 'capture:series';
    if (norm === '/hub/magazine' || norm.startsWith('/hub/magazine/')) return 'capture:magazine';
    if (norm === '/hub/wire' || norm.startsWith('/hub/wire/')) return 'capture:wire';
    if (norm === '/hub/news' || norm.startsWith('/hub/news/')) return 'capture:news';
    if (norm === '/learn' || norm.startsWith('/learn/')) return 'capture:learn';
    if (norm === '/rules' || norm.startsWith('/rules/')) return 'capture:rules';
    if (norm === '/games' || norm.startsWith('/games/')) return 'capture:games';
    if (norm === '/poker-rooms' || norm.startsWith('/poker-rooms/')) return 'capture:poker-rooms';
    if (norm === '/freerolls' || norm === '/weekend-tournaments') return 'capture:freerolls';
    if (norm === '/research' || norm.startsWith('/research/')) return 'capture:research';
    if (norm === '/glossary' || norm.startsWith('/glossary/')) return 'capture:glossary';
    if (raw.startsWith('/hub/venues/')) return 'capture:venues';
    if (raw.startsWith('/hub/tours/') || norm === '/hub/poker-tours' || norm === '/hub/daily-tournaments' || norm === '/hub/events-calendar') return 'capture:tours';
    return 'capture:hub';
}

export function deriveCaptureHeadline(rawPath) {
    const raw = String(rawPath || '').split(/[?#]/, 1)[0].trim();
    const norm = normalizeCapturePath(raw);
    if (norm === '/hub/magazine' || norm.startsWith('/hub/magazine/')) {
        return 'Get Smarter.Poker Magazine & Weekly Wire Free';
    }
    if (
        raw.startsWith('/poker-rooms') ||
        raw.startsWith('/hub/venues/') ||
        raw.startsWith('/hub/poker-near-me') ||
        norm === '/freerolls' ||
        norm === '/weekend-tournaments'
    ) {
        return 'Get Live Tournament Schedules And Weekly Solver Spots In Your Inbox';
    }
    if (
        raw.startsWith('/learn') ||
        raw.startsWith('/tools/') ||
        raw.startsWith('/rules') ||
        raw.startsWith('/games')
    ) {
        return 'Get Weekly GTO Solver Spots, Leaks And Calculator Drops';
    }
    return 'Get Curated World Poker News, Solver Spots And Club Rewards';
}

const INTERACTIVE_CONVERSION_EXACT = new Set([
    '/tools',
    '/learn',
    '/features',
    '/poker-rooms',
    '/hub/poker-near-me',
    '/compare',
    '/freerolls',
    '/glossary',
    '/rules',
]);

const INTERACTIVE_CONVERSION_PREFIXES = [
    '/tools/',
    '/learn/',
    '/hub/series/',
    '/features/',
    '/poker-rooms/',
    '/hub/venues/',
    '/hub/poker-near-me/',
    '/hub/tours/',
    '/hub/tournaments/',
    '/hub/video-library/watch/',
    '/compare/',
    '/glossary/',
    '/rules/',
    '/games/',
];

export function isInteractiveConversionRoute(rawPath) {
    const norm = normalizeCapturePath(rawPath);
    if (!norm) return false;
    return (
        INTERACTIVE_CONVERSION_EXACT.has(norm) ||
        INTERACTIVE_CONVERSION_PREFIXES.some((prefix) => norm.startsWith(prefix))
    );
}

// Routes whose page mounts <NewsletterCaptureBar variant="inline" /> in flow. The floating bar
// yields on these from the first paint, before the inline bar's mount registers at runtime.
// Every page under /hub/magazine/ that takes a bar (the newsstand, the Live Edition and every
// issue) carries its own inline bar, so the whole magazine tree is listed, not page by page.
export function routeMountsInlineCaptureBar(rawPath) {
    const cleanPath = normalizeCapturePath(rawPath);
    return (
        cleanPath === '/hub/article' ||
        cleanPath.startsWith('/hub/article/') ||
        cleanPath === '/hub/wire' ||
        cleanPath === '/hub/magazine' ||
        cleanPath.startsWith('/hub/magazine/')
    );
}

// Whether this bar must step aside so the screen shows exactly one subscribe bar.
// Floating: yields on a route that mounts an inline bar, or whenever any inline bar is mounted.
// Inline: yields to an earlier inline bar that already owns the slot.
export function shouldCaptureBarYield({
    isInline = false,
    pathname = '',
    inlineCount = 0,
    inlineOwner = null,
    self = null,
} = {}) {
    if (isInline) return Boolean(inlineOwner) && inlineOwner !== self;
    return Number(inlineCount) > 0 || routeMountsInlineCaptureBar(pathname);
}

export function shouldSuppressNewsletterBar({
    pathname = '',
    quickSignupOpen = false,
    toolEngaged = false,
    viewportWidth = 1280,
    scrollRatio = 0,
    guestBarDismissed = false,
    isEmbed = false,
    signupOfferActive = false,
} = {}) {
    if (isEmbed || /[?&]embed=(?:1|true)(?:&|$)/i.test(String(pathname || ''))) return true;
    if (quickSignupOpen) return true;
    // One offer at a time: a guest who still has the signup bar on screen does
    // not get this one floated over the page as well (2026-12-23).
    if (signupOfferActive) return true;
    if (!isInteractiveConversionRoute(pathname)) return false;
    if (toolEngaged) return true;
    const width = Number.isFinite(Number(viewportWidth)) ? Number(viewportWidth) : 1280;
    const ratio = Number.isFinite(Number(scrollRatio)) ? Number(scrollRatio) : 0;
    if (width < 768 && !guestBarDismissed && ratio < 0.85) {
        return true;
    }
    return false;
}

export default function NewsletterCaptureBar({
    pathname: pathnameProp,
    variant = 'floating',
    alwaysVisible = false,
    source = '',
    // 'smarterdesign' gives the inline box the page's own #SmarterDesign finish
    // (chrome .sd-panel rim, recessed field, cobalt .sd-button.sd-primary,
    // .sd-metric badge). Opt-in so a page only changes once its look is approved.
    finish = '',
}) {
    const router = useRouter();
    const activePath = pathnameProp || router?.asPath || router?.pathname || '';
    const isInline = variant === 'inline';

    const signupOffer = useSyncExternalStore(subscribeGuestOffers, getActiveGuestOffer, () => null);
    const [ready, setReady] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [quickSignupOpen, setQuickSignupOpen] = useState(false);
    const [toolEngaged, setToolEngaged] = useState(false);
    const [viewportWidth, setViewportWidth] = useState(1280);
    const [scrollRatio, setScrollRatio] = useState(0);
    const [guestBarDismissed, setGuestBarDismissed] = useState(false);
    // A guest who just closed the signup offer is not asked again on this page.
    const [offerClosedHere, setOfferClosedHere] = useState(false);
    const [hasScrolled, setHasScrolled] = useState(false);
    const [email, setEmail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [subscribed, setSubscribed] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const slotTokenRef = useRef(null);
    if (slotTokenRef.current === null) slotTokenRef.current = {};
    const [inlineSlot, setInlineSlot] = useState({ count: 0, owner: null });

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncSlot = () => setInlineSlot(readInlineCaptureBarSlot());
        window.addEventListener(WIRE_INLINE_BAR_CHANGED_EVENT, syncSlot);
        const release = isInline ? registerInlineCaptureBar(slotTokenRef.current) : null;
        syncSlot();
        return () => {
            window.removeEventListener(WIRE_INLINE_BAR_CHANGED_EVENT, syncSlot);
            if (release) release();
        };
    }, [isInline]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        let active = true;
        setToolEngaged(false);
        setOfferClosedHere(false);
        const readHidden = () => {
            let alreadySubscribed = false;
            let dismissedSession = false;
            let guestDismissed = false;
            try {
                alreadySubscribed = window.localStorage.getItem(WIRE_SUBSCRIBED_KEY) === '1';
            } catch {
                alreadySubscribed = false;
            }
            try {
                dismissedSession = window.sessionStorage.getItem(WIRE_DISMISSED_KEY) === '1';
                guestDismissed = window.sessionStorage.getItem('sp_guest_conversion_bar_dismissed_v1') === '1';
            } catch {
                dismissedSession = false;
                guestDismissed = false;
            }
            return { alreadySubscribed, hiddenNow: alreadySubscribed || dismissedSession, guestDismissed };
        };

        const { alreadySubscribed, hiddenNow, guestDismissed } = readHidden();
        setHidden(hiddenNow);
        setGuestBarDismissed(guestDismissed);
        setReady(true);

        if (!alwaysVisible && !alreadySubscribed) {
            try {
                const token = getAccessToken();
                const memberKey = token ? String(getAuthUserId() || '') : '';
                const checkedFor = window.sessionStorage.getItem(WIRE_SESSION_CHECKED_KEY) || '';
                if (token && memberKey && checkedFor !== memberKey && sessionCheckInFlightFor !== memberKey) {
                    sessionCheckInFlightFor = memberKey;
                    fetch('/api/news/subscribe?preferences=session', {
                        headers: { Authorization: `Bearer ${token}` },
                    })
                        .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => null) }))
                        .then(({ ok, body }) => {
                            // Only a valid answer for this member is cached; 401/500 or a malformed body retries next route.
                            if (!ok || !body?.success || !body?.currentMode) return;
                            try {
                                window.sessionStorage.setItem(WIRE_SESSION_CHECKED_KEY, memberKey);
                            } catch {
                                /* ignore storage restrictions */
                            }
                            if (body.currentMode !== 'unsubscribed' && active) {
                                try {
                                    window.localStorage.setItem(WIRE_SUBSCRIBED_KEY, '1');
                                } catch {
                                    /* ignore storage restrictions */
                                }
                                setHidden(true);
                            }
                        })
                        .catch(() => {})
                        .finally(() => {
                            if (sessionCheckInFlightFor === memberKey) sessionCheckInFlightFor = '';
                        });
                }
            } catch {
                /* ignore storage or network restrictions */
            }
        }

        const syncFromStorage = () => {
            if (!active) return;
            const state = readHidden();
            setHidden(state.hiddenNow);
            setGuestBarDismissed(state.guestDismissed);
        };
        const syncQuickSignup = (ev) => {
            if (active) setQuickSignupOpen(Boolean(ev?.detail?.open));
        };
        const syncToolEngaged = () => {
            if (active) setToolEngaged(true);
        };
        const syncGuestBarDismissed = () => {
            if (!active) return;
            setGuestBarDismissed(true);
            setOfferClosedHere(true);
        };
        const syncViewport = () => {
            if (active && typeof window.innerWidth === 'number') {
                setViewportWidth(window.innerWidth);
            }
        };
        const syncScroll = () => {
            if (!active) return;
            if (window.scrollY >= 320) {
                setHasScrolled(true);
            }
            const docEl = typeof document !== 'undefined' ? document.documentElement : null;
            const maxScroll = Math.max(1, (docEl?.scrollHeight || 0) - (window.innerHeight || 0));
            const ratio = Math.min(1, Math.max(0, (window.scrollY || 0) / maxScroll));
            setScrollRatio(ratio);
        };
        syncViewport();
        syncScroll();
        window.addEventListener(WIRE_SUBSCRIPTION_CHANGED_EVENT, syncFromStorage);
        window.addEventListener('storage', syncFromStorage);
        window.addEventListener('sp:quick-signup-state', syncQuickSignup);
        window.addEventListener('sp:seo-tool-engaged', syncToolEngaged);
        window.addEventListener('sp:guest-bar-dismissed', syncGuestBarDismissed);
        window.addEventListener('resize', syncViewport, { passive: true });
        window.addEventListener('scroll', syncScroll, { passive: true });
        return () => {
            active = false;
            window.removeEventListener(WIRE_SUBSCRIPTION_CHANGED_EVENT, syncFromStorage);
            window.removeEventListener('storage', syncFromStorage);
            window.removeEventListener('sp:quick-signup-state', syncQuickSignup);
            window.removeEventListener('sp:seo-tool-engaged', syncToolEngaged);
            window.removeEventListener('sp:guest-bar-dismissed', syncGuestBarDismissed);
            window.removeEventListener('resize', syncViewport);
            window.removeEventListener('scroll', syncScroll);
        };
    }, [activePath, alwaysVisible]);

    const cleanPath = normalizeCapturePath(activePath);
    const routeEligible = isNewsletterCaptureRoute(activePath) && !isPokerNearMePath(activePath);
    const effectiveSource = String(source || '').trim() || deriveCaptureSource(cleanPath);

    // Article, Weekly Wire index, Magazine newsstand, Live Edition and issue pages mount
    // <NewsletterCaptureBar variant="inline" /> directly in flow, so the global floating bar
    // yields there (route list for the first paint, registry for any other inline mount) and
    // a second inline bar yields to the first: one subscribe bar per screen.
    const suppressedForInlineArticle = shouldCaptureBarYield({
        isInline,
        pathname: cleanPath,
        inlineCount: inlineSlot.count,
        inlineOwner: inlineSlot.owner,
        self: slotTokenRef.current,
    });

    const isCalculatorLander = ['/tools/poker-odds-calculator', '/tools/icm-calculator'].includes(cleanPath);
    if (!ready || !routeEligible || suppressedForInlineArticle || (!isInline && isCalculatorLander)) {
        return null;
    }

    if (hidden && !subscribed && !alwaysVisible) {
        return null;
    }

    if (!isInline && !alwaysVisible && (quickSignupOpen || !hasScrolled)) {
        return null;
    }

    if (
        !isInline &&
        !alwaysVisible &&
        shouldSuppressNewsletterBar({
            pathname: cleanPath,
            quickSignupOpen,
            toolEngaged,
            viewportWidth,
            scrollRatio,
            guestBarDismissed,
            signupOfferActive: Boolean(signupOffer) || offerClosedHere,
        })
    ) {
        return null;
    }

    const handleDismiss = () => {
        if (typeof window !== 'undefined') {
            try {
                window.sessionStorage.setItem(WIRE_DISMISSED_KEY, '1');
            } catch {
                /* ignore storage restrictions */
            }
        }
        setHidden(true);
        setSubscribed(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmed = email.trim().toLowerCase();
        if (!EMAIL_SHAPE_RE.test(trimmed)) {
            setErrorMsg('Please Enter A Valid Email Address');
            return;
        }

        setSubmitting(true);
        setErrorMsg('');
        try {
            const response = await fetch('/api/news/subscribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: trimmed,
                    source: effectiveSource,
                }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body?.success) {
                setErrorMsg('Unable To Subscribe Right Now - Please Try Again');
                return;
            }
            setSubscribed(true);
            applyWireSubscriptionMode('all');
            setEmail('');
        } catch {
            setErrorMsg('Unable To Subscribe Right Now - Please Try Again');
        } finally {
            setSubmitting(false);
        }
    };

    const sd = isInline && finish === 'smarterdesign';
    const wrapClass = sd ? styles.sdWrap : isInline ? styles.inlineWrap : styles.floatingWrap;
    const cardClass = sd ? `sd-panel ${styles.sdCard}` : isInline ? styles.inlineCard : styles.floatingCard;

    return (
        <aside className={wrapClass} aria-label="Smarter.Poker Weekly Wire Subscription">
            <div className={cardClass}>
                {subscribed ? (
                    <div className={styles.confirmedRow} role="status">
                        <div className={sd ? styles.sdConfirmedText : styles.confirmedText}>
                            You Are Subscribed - Check Your Inbox For Your 500 Free Diamonds Offer
                        </div>
                        {!alwaysVisible && (
                            <button
                                type="button"
                                className={styles.dismissBtn}
                                onClick={handleDismiss}
                                aria-label="Close Subscription Confirmation"
                                title="Close Subscription Confirmation"
                            >
                                &times;
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className={styles.innerRow}>
                            <div className={styles.copyCol}>
                                <div className={styles.eyebrowRow}>
                                    <span className={sd ? styles.sdEyebrow : styles.eyebrow}>Smarter.Poker Weekly Wire</span>
                                    <span className={sd ? `sd-metric ${styles.sdBadge}` : styles.badge}>500 Free Diamonds</span>
                                </div>
                                <p className={sd ? styles.sdHeadline : styles.headline}>
                                    {deriveCaptureHeadline(cleanPath)}
                                </p>
                                {isInline && (
                                    <p className={sd ? styles.sdSubcopy : styles.subcopy}>
                                        New Subscribers Also Receive Instant Instructions For A 500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips.
                                    </p>
                                )}
                            </div>
                            <form className={styles.formRow} onSubmit={handleSubmit} noValidate>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(ev) => setEmail(ev.target.value)}
                                    placeholder="Enter Your Email Address"
                                    aria-label="Enter Your Email Address"
                                    className={`${sd ? styles.sdEmailInput : styles.emailInput} no-capitalize`}
                                    autoComplete="email"
                                    disabled={submitting}
                                />
                                <button type="submit" className={sd ? `sd-button sd-primary ${styles.sdSubmit}` : styles.submitBtn} disabled={submitting}>
                                    {submitting ? 'Joining...' : 'Get Weekly Wire'}
                                </button>
                                {!isInline && !alwaysVisible && (
                                    <button
                                        type="button"
                                        className={styles.dismissBtn}
                                        onClick={handleDismiss}
                                        aria-label="Dismiss Weekly Wire Bar"
                                        title="Dismiss Weekly Wire Bar"
                                    >
                                        &times;
                                    </button>
                                )}
                            </form>
                        </div>
                        {errorMsg && (
                            <div className={styles.errorText} role="alert">
                                {errorMsg}
                            </div>
                        )}
                    </>
                )}
            </div>
        </aside>
    );
}
