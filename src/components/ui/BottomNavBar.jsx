/**
 * BottomNavBar — centralized, route-aware World Hub footer navigation.
 *
 * MOUNTING CONTRACT: pages/_app.js is the only owner. Individual pages and
 * feature shells must never import or mount this component. The app shell
 * resolves the active world from src/config/world-footer-navigation.json and
 * renders one fixed footer plus one clearance spacer.
 *
 * POSITION CONTRACT: the footer is welded to the viewport bottom. It never
 * animates and never becomes horizontally scrollable. It translates on the Y
 * axis for exactly one reason: the Facebook reading behaviour described below,
 * which every footer has. No other movement is permitted.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  Brain,
  Calculator,
  CalendarDays,
  CircleHelp,
  CirclePlus,
  Clock3,
  Club,
  Coins,
  Crown,
  Download,
  Film,
  Flame,
  FlaskConical,
  Gamepad2,
  Gem,
  Globe2,
  GraduationCap,
  Grid3X3,
  Heart,
  History,
  Home,
  LayoutGrid,
  MapPin,
  MapPinned,
  Medal,
  MessageCircle,
  Newspaper,
  Package,
  Pencil,
  Percent,
  Play,
  Radar,
  ReceiptText,
  Route,
  Rss,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sigma,
  Spade,
  Swords,
  Target,
  Timer,
  Trophy,
  User,
  Users,
  Vault,
  Video,
  WalletCards,
  Zap,
} from 'lucide-react';
import { useUnreadCount } from '../../hooks/useUnreadCount';
import { openPageOverlay } from '../../stores/pageOverlayStore';
import { getFallbackFooter, resolveWorldFooter } from '../../config/worldFooterNavigation';

// Keep navigation above ordinary page content but below dialogs and other
// intentional overlays. A near-integer-max z-index made the footer's six real
// link hit zones cover confirmation buttons even though its artwork frame was
// pointer-transparent.
export const BOTTOM_NAV_Z = 900;
export const BOTTOM_NAV_H = 'calc(56px + env(safe-area-inset-bottom, 0px))';
export const BOTTOM_NAV_CLEARANCE = 'calc(var(--sp-footer-dock-height) + env(safe-area-inset-bottom, 0px))';

/**
 * THE FOOTER GETS OUT OF THE WAY WHILE YOU READ (Dan, 2026-09-04, binding).
 *
 * Dan, verbatim: "the footer on social media needs to disappear when you
 * scroll up and reappear when you scroll down like it does on facebook. it
 * needs to be real time instant change." Then, once he had it: "any other
 * pages that you can 'scroll up to see more' need this same disappearing
 * footer functionality... implement this everywhere its needed."
 *
 * So it is EVERY world, and the fallback footer too. It shipped for a day as
 * an opt-in `hideOnScroll` flag on one world; the flag survives only as an
 * explicit `false` escape hatch, and no footer sets it.
 *
 * "Everywhere it's needed" is self-limiting and needs no route list: a page
 * that does not scroll never fires a scroll event, so its footer never moves.
 *
 * That is Facebook's rule exactly: a swipe up (reading further down the page)
 * drops the bar; a swipe back down brings it straight back. This replaces the
 * older blanket "never auto-hides" clause of the position contract, which was
 * written to stop the bar coming UNSTUCK from the viewport on iOS — a
 * different failure. Everything that clause was defending is still defended:
 * the bar stays `position: fixed` at `bottom: 0`, it is never a scroller, and
 * the clearance spacer never moves, so no content reflows when it goes.
 *
 * "REAL TIME INSTANT" IS PART OF THE REQUIREMENT, NOT A DETAIL. There is no
 * transition, no easing and no timer anywhere in this path — the transform is
 * applied on the animation frame that follows the scroll event that caused it,
 * which is the same frame the browser was going to paint anyway. Do not add a
 * `transition` here to make it "smoother": smooth is the thing Dan rejected.
 */
/**
 * Pixels of travel in one direction before the bar flips.
 *
 * RAISED FROM 4 TO 24 (2026-09-06), and ported here from Club Arena's
 * `useHideFooterOnScroll`, which this hook's own docblock calls its twin: "the
 * two apps have to feel like one product, so if the behaviour changes in one it
 * changes in both." It changed in one this morning and not here, which is the
 * gap this closes.
 *
 * Dan, on the Club Arena side: "THE FOOTER IS NOT STAYING ON THE BOTTOM WHEN
 * SCROLLING." Four pixels is not a reader travelling down the page - it is a
 * thumb resting on a momentum scroll, a rubber-band settling, a focus ring
 * nudging a field into view, an image finishing its load and reflowing the
 * column underneath. Every one of those took the bar away. 24px is about a line
 * of text. The behaviour is unchanged and still instant; this only decides what
 * counts as travelling.
 */
const HIDE_ON_SCROLL_THRESHOLD = 24;

/**
 * A scroller has to be able to go somewhere before it may hide the global bar.
 *
 * The listener is on the document's CAPTURE phase so it sees every scroller on
 * the page, which is what makes it work where the scroll lives on an inner
 * panel. The cost is that it also sees the small ones: a chat log, a filter
 * row, a scrollable card. Those are not the reader travelling down the page,
 * and taking the footer away because a 60px list moved is the other half of the
 * same report.
 */
const MIN_SCROLLER_RANGE = 96;

const isDocumentScroller = (source) =>
  !source ||
  source === window ||
  source === document ||
  source === document.documentElement ||
  source === document.body;

const scrollTopOf = (source) => {
  if (typeof window === 'undefined') return 0;
  if (isDocumentScroller(source)) {
    return (
      window.scrollY ||
      document.documentElement?.scrollTop ||
      document.body?.scrollTop ||
      0
    );
  }
  return source.scrollTop || 0;
};

const scrollLimitOf = (source) => {
  if (typeof window === 'undefined') return 0;
  if (isDocumentScroller(source)) {
    const doc = document.documentElement;
    return doc ? Math.max(0, doc.scrollHeight - window.innerHeight) : 0;
  }
  return Math.max(0, (source.scrollHeight || 0) - (source.clientHeight || 0));
};

const contentHeightOf = (source) => {
  if (typeof window === 'undefined') return 0;
  if (isDocumentScroller(source)) return document.documentElement?.scrollHeight || 0;
  return source.scrollHeight || 0;
};

/**
 * THE TWIN, AND WHY IT DRIFTED (2026-09-06).
 *
 * This is the twin of `useHideFooterOnScroll` in Club Arena
 * (src/components/club/useHideFooterOnScroll.ts), and that file has said since
 * it was written that "the two apps have to feel like one product, so if the
 * behaviour changes in one it changes in both."
 *
 * On 2026-09-05 Dan reported "THE FOOTER IS NOT STAYING ON THE BOTTOM WHEN
 * SCROLLING" on Club Arena, three defects were fixed there - a 4px threshold
 * that any settling motion cleared, a small inner list able to take the global
 * bar with it, and a bottom-of-page dead end the bar could not be recovered
 * from - and this file was not touched. One product, two behaviours, for a day.
 * The three fixes are ported above and below; the sentence in that file is the
 * reason, so read it before changing either.
 */

/**
 * ONLY A SCROLLER THAT CAN MOVE VERTICALLY MAY STEER A VERTICAL BEHAVIOUR.
 *
 * The video library's filter rail (`.vl-type-toggle-row`) is `overflow-x: auto`
 * with `scroll-snap-type: x mandatory` below 900px, and the page smooth-scrolls
 * it on mount to keep the pressed button in view. It therefore emits a stream
 * of scroll events whose `scrollTop` is permanently 0.
 *
 * Read as vertical travel, `0` means "the reader is at the top of the page",
 * which force-revealed the footer; measured against a fresh seed it could as
 * easily have read as travel downward and force-hidden it. It is neither. A
 * row of filter chips moving sideways has no opinion about where the reader is,
 * and a footer that listens to it is a footer steered by the wrong finger.
 */
const canScrollVertically = (source) => {
  if (isDocumentScroller(source)) return true;
  return (source.scrollHeight || 0) - (source.clientHeight || 0) > 1;
};
export function useHideOnScroll(enabled, resetKey) {
  const [hidden, setHidden] = useState(false);
  // True once the scroll listener is actually installed. Server-rendered
  // markup and the first client paint both precede the effect that arms the
  // listener, and on a slow device that gap is real: a flick delivered before
  // it is armed is a flick nobody saw. The footer publishes this so anything
  // that needs to know (the E2E contract, first) can wait for the fact rather
  // than guess at the timing.
  const [armed, setArmed] = useState(false);
  const reveal = useCallback(() => setHidden(false), []);

  // A route change always hands the reader a fresh screen, and the bar belongs
  // on it. Without this, arriving at a new page from a scrolled one inherits
  // the hidden state and the footer looks broken until the reader scrolls.
  useEffect(() => {
    setHidden(false);
  }, [resetKey]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setHidden(false);
      setArmed(false);
      return undefined;
    }

    // Not every hub page scrolls the document. Several put the scroll on an
    // inner panel, and a scroll event on an element does not bubble — so this
    // listens on the CAPTURE phase at the document, which sees a scroll from
    // any scroller on the page, and tracks each one's position separately so
    // switching between two panels cannot read as a jump.
    const travel = new Map();
    let frame = 0;
    // A SET, NOT A SLOT. This used to be one `pending` variable, so when two
    // different scrollers fired inside one frame the second overwrote the
    // first and that scroller's travel was never measured at all. The one
    // that lost was usually the document - the only scroller this footer
    // actually follows - and losing a single document event leaves
    // `travel.get(document).last` stale, so the NEXT event is measured from
    // the wrong place and the bar sticks. That is the shape of the failure
    // the video library showed on 2026-09-06: the reader scrolled back up,
    // the rail's snap fired in the same frame, and the footer stayed parked.
    const pending = new Set();

    // THE FIRST FLICK MUST COUNT (2026-09-04). The first scroll event from a
    // scroller used to do nothing but record where it was, so the bar could
    // not hide until the SECOND settle. A real flick fires dozens of events
    // and nobody noticed on a phone - but a fresh page that receives one
    // burst of scrolling (the footer contract in e2e/global-footer-visual
    // does exactly that, and so does a programmatic jump) never hid at all,
    // and that check has been red on main since it landed. The document's
    // starting position is known at install, so it is seeded here and its
    // first flick counts. Any other scroller is seeded by settleOne at the
    // position its first event reports - see the note there; seeding a panel
    // at 0 when it is already scrolled invents travel nobody performed.
    // Scroll anchoring can adjust a scroller that is already away from its
    // start. From the top, growth and the reader's first swipe can coincide.
    // Only consider matching movement and growth when anchoring is possible.
    const browserAnchorsScroll =
      typeof window.CSS === 'undefined' ||
      typeof window.CSS.supports !== 'function' ||
      window.CSS.supports('overflow-anchor', 'auto');
    const seed = (source, y) => {
      travel.set(source, { last: y, anchor: y, direction: 0, height: contentHeightOf(source) });
    };
    seed(document, scrollTopOf(document));

    // Height is otherwise sampled only when a scroll event arrives. Trivia's
    // lobby grows by 600px after this listener is armed, while the reader is
    // still at the top, and that growth fires no scroll event. The footer
    // contract then travels down by that same 600px, and the anchoring rule
    // below reads the stale height and throws the real travel away. Refresh
    // the stored height when the reader has not moved. A growth that arrives
    // in the same turn as anchoring has already changed scroll position, so
    // this leaves that case to the scroll handler.
    let resizeObserver;
    if (typeof ResizeObserver === 'function' && document.documentElement) {
      resizeObserver = new ResizeObserver(() => {
        const state = travel.get(document);
        if (!state) return;
        if (scrollTopOf(document) !== state.last) return;
        state.height = contentHeightOf(document);
      });
      resizeObserver.observe(document.documentElement);
    }

    const settleOne = (source) => {
      // A sideways-only scroller reports `scrollTop: 0` forever; it is not a
      // reader travelling the page. See canScrollVertically.
      if (!canScrollVertically(source)) return;

      const y = scrollTopOf(source);
      const limit = scrollLimitOf(source);

      /* Too small to be "the page" any more - and if the bar is down, PUT IT
         BACK (2026-09-06, ported from Club Arena). Returning bare here strands
         the footer: a list that collapses under a filter, images that unload,
         or a soft keyboard cutting clientHeight can all drop a scroller below
         this floor WHILE the bar is hidden, and from there no amount of
         scrolling reveals it - only a route change. The travel entry goes too,
         so if the scroller grows back the next event starts from a fresh anchor
         instead of comparing against a stale one.

         A scroller that STARTED below this floor is different: it never owned
         the footer and must not reveal one hidden by the document. Chromium's
         Video Library rail can briefly gain a few pixels of vertical overflow
         while its late content settles; its scroll event produced the exact
         795.9375px (fully shown) geometry seen in CI. Only a source that was
         previously admitted to `travel` may use the shrink recovery. */
      if (limit < MIN_SCROLLER_RANGE) {
        const wasTracked = travel.delete(source);
        if (wasTracked) setHidden(false);
        return;
      }

      let state = travel.get(source);
      if (!state) {
        // SEED A NEW SCROLLER WHERE IT ACTUALLY IS, and take no decision from
        // this first event. Seeding at 0 while a panel sits at 120 invents
        // 120px of downward travel that nobody performed, and hides the bar.
        // One sample carries no direction. The document does not pay this
        // cost - it is seeded with its real position when the listener is
        // installed, so the first flick on the page still counts.
        seed(source, y);
        return;
      }

      /* THE PAGE MOVING IS NOT THE READER MOVING (2026-10-19, ported from
         Club Arena #7437). When content ABOVE the viewport changes height - a
         feed card or an image re-rendering shorter and back - the browser's
         scroll anchoring moves scrollTop by exactly that change so the
         reader's place stays put, and fires a scroll event. A shrink and
         restore is an up-then-down pair nobody made, and its down leg cleared
         the threshold: the bar left while the reader sat still. A scroll whose
         distance is the scroller's own change in content height is the page
         keeping its place, not travel: rebase on it and decide nothing, except
         that the bottom still brings the bar back (a page that shrank under a
         reader at its end is clamped up to the new end). */
      const height = contentHeightOf(source);
      const previousHeight = state.height;
      const moved = y - state.last;
      const grew = height - previousHeight;
      state.height = height;
      if (
        browserAnchorsScroll &&
        state.last > 0 &&
        previousHeight > 0 &&
        grew !== 0 &&
        moved !== 0 &&
        Math.abs(moved - grew) <= 1
      ) {
        state.last = y;
        state.anchor = y;
        state.direction = 0;
        if (y >= limit - 1) setHidden(false);
        return;
      }

      const direction = y > state.last ? 1 : y < state.last ? -1 : 0;
      if (direction !== 0 && direction !== state.direction) {
        // Where the current run of travel in one direction began. Measuring
        // the threshold from here rather than from the previous event means a
        // single fast flick still flips immediately, while sub-pixel jitter
        // inside a momentum scroll cannot rattle the bar open and shut.
        state.anchor = state.last;
        state.direction = direction;
      }
      const anchor = state.anchor;
      state.last = y;

      // At the top of the page the bar is always present.
      if (y <= 0) {
        setHidden(false);
        return;
      }
      /* AND AT THE BOTTOM IT COMES BACK (2026-09-06, ported from Club Arena).
         This returned bare, on the reasoning that rubber-band overscroll past
         the end is not a reader travelling further down - true, and it still
         must not HIDE anything. But leaving it hidden is a state the reader
         cannot get out of: you reach the end of a page, there is nothing below
         to reveal it with, and the bar is simply gone. Nothing is covered - the
         clearance under the content is reserved whether the bar is up or not.

         The `- 1` matters and is not cosmetic: `scrollY` is fractional while
         `scrollHeight` is an integer, so on a fractional-DPR or zoomed phone
         the true bottom is routinely `limit - 0.5` and an exact `>=` never
         fires - on precisely the class of device this was written for. */
      if (y >= limit - 1) {
        setHidden(false);
        return;
      }

      if (direction === 1 && y - anchor > HIDE_ON_SCROLL_THRESHOLD) setHidden(true);
      else if (direction === -1 && anchor - y > HIDE_ON_SCROLL_THRESHOLD) setHidden(false);
    };

    const settle = () => {
      frame = 0;
      const sources = [...pending];
      pending.clear();
      // Every scroller that moved this frame is measured. Coalescing to one
      // frame is the point; coalescing to one SCROLLER was the bug.
      for (const source of sources) settleOne(source);
    };

    const onScroll = (event) => {
      pending.add(event?.target || document);
      if (frame) return;
      frame = window.requestAnimationFrame(settle);
    };

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    setArmed(true);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      document.removeEventListener('scroll', onScroll, { capture: true });
      travel.clear();
      setArmed(false);
    };
  }, [enabled]);

  return { hidden: enabled && hidden, armed: enabled && armed, reveal };
}

const artworkDisplayBounds = (artwork) =>
  artwork.cropToContentBounds !== false && artwork.contentBounds
    ? artwork.contentBounds
    : { x: 0, y: 0, width: artwork.width, height: artwork.height };

// Club Arena uses this touch floor and the responsive height of its desktop and phone frames.
export const FOOTER_ARTWORK_HEIGHT = 'var(--sp-footer-dock-height)';
const FOOTER_FRAME_HEIGHT = 'min(132px, var(--sp-footer-frame-scale))';
const MIN_FOOTER_HIT_ZONE = 44;

const artworkImageStyle = (artwork) => {
  const display = artworkDisplayBounds(artwork);
  return {
    left: `${(-display.x / display.width) * 100}%`,
    top: `${(-display.y / display.height) * 100}%`,
    width: `${(artwork.width / display.width) * 100}%`,
    height: `${(artwork.height / display.height) * 100}%`,
    // THE GLOBAL `img, video { max-width: 100% }` RESET BREAKS THIS CROP.
    // Every width above is deliberately LARGER than the stage — the stage is
    // the measured frame, the image is the whole source canvas, and the
    // overflow is the margin being cropped away. The reset clamped that width
    // back to 100%, which left `object-fit: contain` letterboxing the artwork
    // inside its own box: the frame rendered ~2.5% small, ~4px low, and the
    // measured crop no longer lined up with the stage — a black strip down the
    // right edge and a shaved, misaligned bottom bevel. Opting out of the
    // reset is what makes the arithmetic above mean what it says.
    maxWidth: 'none',
    maxHeight: 'none',
  };
};

export const BottomNavSpacer = ({ config = null, noSafeArea = false }) => {
  const height = config?.artwork || noSafeArea ? FOOTER_ARTWORK_HEIGHT : BOTTOM_NAV_CLEARANCE;
  return (
    <div
      aria-hidden="true"
      data-bottom-nav-clearance="true"
      data-footer-artwork-clearance={config?.artwork ? config.id : undefined}
      style={{ height, minHeight: height, flexShrink: 0 }}
    />
  );
};

const THEMES = {
  light: {
    bg: '#ffffff',
    border: '#dddfe2',
    inactive: '#565b64',
    active: '#1877f2',
    badge: '#f02849',
    badgeText: '#ffffff',
  },
  dark: {
    bg: '#111318',
    border: '#343842',
    inactive: '#c2c7d0',
    active: '#4599ff',
    badge: '#ef4444',
    badgeText: '#ffffff',
  },
};

const ICONS = {
  bell: Bell,
  book: BookOpen,
  bookmark: Bookmark,
  brain: Brain,
  calculator: Calculator,
  calendar: CalendarDays,
  cards: Spade,
  chart: BarChart3,
  clock: Clock3,
  club: Club,
  coins: Coins,
  compose: Pencil,
  crown: Crown,
  download: Download,
  film: Film,
  flame: Flame,
  flask: FlaskConical,
  gamepad: Gamepad2,
  gem: Gem,
  globe: Globe2,
  graduation: GraduationCap,
  grid: Grid3X3,
  heart: Heart,
  help: CircleHelp,
  history: History,
  home: Home,
  layout: LayoutGrid,
  map: MapPin,
  mapPinned: MapPinned,
  medal: Medal,
  message: MessageCircle,
  newspaper: Newspaper,
  package: Package,
  percent: Percent,
  play: Play,
  plus: CirclePlus,
  radar: Radar,
  receipt: ReceiptText,
  route: Route,
  rss: Rss,
  shield: ShieldCheck,
  shirt: Shirt,
  shopping: ShoppingCart,
  sigma: Sigma,
  spade: Spade,
  swords: Swords,
  target: Target,
  timer: Timer,
  trophy: Trophy,
  user: User,
  users: Users,
  vault: Vault,
  video: Video,
  wallet: WalletCards,
  zap: Zap,
};

const parseLocation = (value) => {
  const [pathWithHash, queryWithHash = ''] = String(value || '/').split('?');
  const path = pathWithHash.split('#')[0].replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(queryWithHash.split('#')[0]);
  return { path, query };
};

/**
 * NOTIFICATIONS OPENS A POPUP, IT DOES NOT NAVIGATE (Dan, 2026-09-02, verbatim):
 * "WHEN YOU CLICK ON NOTIFICATIONS, IT SHOULDN'T OPEN TO ITS OWN PAGE, IT
 * SHOULD CREATE A 'FULL SCREEN POP UP' SO YOU STAY ON THE PAGE YOU WERE ON."
 *
 * The header bell has behaved this way for a while. This footer did not — the
 * "Alerts" tab was a plain <Link>, so the same word did two different things
 * depending on which control you touched, and the footer is the one most
 * players reach for on a phone.
 *
 * It stays a real <Link href="/hub/notifications">: the popup has no address,
 * and a modified click (cmd, ctrl, shift, alt, middle button) should still do
 * what the browser promises and open the page in a new tab. Only a plain left
 * click is intercepted.
 */
const NOTIFICATIONS_HREF = '/hub/notifications';
const isClubArenaHref = (href) =>
  typeof href === 'string' && (href === '/hub/club-arena' || /^\/hub\/club-arena[/?#]/.test(href));

const openAsOverlayIfNotifications = (href) => (event) => {
  if (href !== NOTIFICATIONS_HREF) return;
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  openPageOverlay('notifications');
};

const activeDestination = (items, currentLocation) => {
  const current = parseLocation(currentLocation);
  let winner = null;

  for (const item of items) {
    const target = parseLocation(item.href);
    const pathMatches =
      current.path === target.path || current.path.startsWith(`${target.path}/`);
    if (!pathMatches) continue;

    const expectedQuery = [...target.query.entries()];
    if (expectedQuery.some(([key, value]) => current.query.get(key) !== value)) continue;

    const score = target.path.length + expectedQuery.length * 1000;
    if (!winner || score > winner.score) winner = { href: item.href, score };
  }

  return winner?.href || items[0]?.href;
};

/**
 * --sp-footer-height lives on <html>, so EVERY write re-styles the whole page
 * (2026-10-12). Measured on /hub/training (5,600 elements) in WebKit: ~470ms
 * per write, and the footer wrote the same 48.0625px four times while the
 * page started, plus a remove/re-add when the client footer replaced the
 * server one. That startup work kept the page unresponsive for ~9s in Safari's
 * engine (and is why the WebKit footer contract timed out waiting for the
 * scroll listener to arm). Write only a value that differs from what is
 * already there, measure from the ResizeObserver entry instead of forcing a
 * layout, and defer the unmount removal one frame so a footer that is
 * immediately replaced by its successor costs nothing.
 */
let pendingFooterHeightRemoval = 0;
const publishFooterHeight = (height) => {
  if (typeof document === 'undefined' || !(height > 0)) return;
  if (pendingFooterHeightRemoval) {
    window.cancelAnimationFrame(pendingFooterHeightRemoval);
    pendingFooterHeightRemoval = 0;
  }
  const style = document.documentElement.style;
  const value = `${height}px`;
  if (style.getPropertyValue('--sp-footer-height') !== value) style.setProperty('--sp-footer-height', value);
};
const scheduleFooterHeightRemoval = () => {
  if (typeof window === 'undefined' || pendingFooterHeightRemoval) return;
  pendingFooterHeightRemoval = window.requestAnimationFrame(() => {
    pendingFooterHeightRemoval = 0;
    document.documentElement.style.removeProperty('--sp-footer-height');
  });
};

function ArtworkBottomNav({ footer, activeHref, warm, hidden = false, armed = false, reveal }) {
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    publishFooterHeight(nav.getBoundingClientRect().height);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const box = entry?.borderBoxSize?.[0] || entry?.borderBoxSize;
      publishFooterHeight(box?.blockSize ?? nav.getBoundingClientRect().height);
    });
    observer.observe(nav);
    return () => {
      observer.disconnect();
      scheduleFooterHeightRemoval();
    };
  }, [footer.id]);
  const artwork = footer.artwork;
  const items = footer.items || [];
  const bounds = artwork.contentBounds || {
    x: 0,
    y: 0,
    width: artwork.width,
    height: artwork.height,
  };
  const displayBounds = artworkDisplayBounds(artwork);
  const segmentWidth = bounds.width / items.length;
  const topPercent = ((bounds.y - displayBounds.y) / displayBounds.height) * 100;
  const heightPercent = (bounds.height / displayBounds.height) * 100;

  // THE FOOTER ART IS FOUND IN THE HEAD (2026-11-28). The artwork is the
  // largest thing a phone paints on most World roots, so it is their Largest
  // Contentful Paint. It was always in the server HTML, but at the very END
  // of it: on a 270 KB page the request started 230-340 ms in, after the
  // deferred scripts had been queued, and WebKit could not finish and paint
  // it until hydration let go of the main thread (painted 1.2-3.5 s on the
  // mobile budget, which is a flake on a 2.5 s budget). Announcing the exact
  // <source> the <picture> below selects - same srcset, same sizes, same type,
  // so the preload and the <img> are one request - from the head lets it
  // arrive before the scripts run. Nothing about the footer's look, position
  // or behaviour changes. Pinned by
  // __tests__/the-shell-artwork-is-in-the-server-html.law.test.mjs.
  const preloadSource = (artwork.sources || [])[0] || null;

  return (
    <>
    <Head>
      {preloadSource ? (
        <link
          key="world-footer-artwork"
          rel="preload"
          as="image"
          type={preloadSource.type}
          imageSrcSet={preloadSource.srcSet}
          imageSizes={preloadSource.sizes}
          fetchpriority="high"
        />
      ) : (
        <link key="world-footer-artwork" rel="preload" as="image" href={artwork.src} fetchpriority="high" />
      )}
    </Head>
    <nav
      aria-label={`${footer.label} footer`}
      ref={navRef}
      className="bn-nav bn-artwork-nav"
      data-global-bottom-nav="true"
      data-footer-world={footer.id}
      data-footer-artwork={artwork.src}
      data-footer-artwork-sha256={artwork.sha256}
      data-footer-cropped={artwork.contentBounds && artwork.cropToContentBounds !== false ? 'true' : 'false'}
      data-footer-hide-on-scroll={footer.hideOnScroll === false ? 'false' : 'true'}
      data-footer-hidden={hidden ? 'true' : 'false'}
      data-footer-scroll-armed={armed ? 'true' : 'false'}
      // Keyboard focus has no scroll direction to read, so tabbing into a
      // footer that scroll has parked off-screen would move focus somewhere
      // invisible. Reaching it brings it back.
      onFocusCapture={reveal}
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        width: '100%',
        maxWidth: '100vw',
        // Give the fixed shell its own gold-standard height instead of asking
        // WebKit to infer it from an aspect-ratio child. At 1920x1080 WebKit
        // can briefly report the inferred shell as a zero-size rectangle even
        // while its controls are visible, which also makes the footer an
        // unreliable pointer target during that layout frame.
        height: FOOTER_ARTWORK_HEIGHT,
        margin: 0,
        overflow: 'hidden',
        boxSizing: 'border-box',
        display: 'flex',
        justifyContent: 'center',
        // Narrow artwork can be shorter than the 44px shell once its native
        // aspect ratio is preserved. Weld that stage to the viewport edge;
        // flex-start leaves a visible bottom gap at 320px.
        alignItems: 'flex-end',
        zIndex: BOTTOM_NAV_Z,
        padding: 0,
        background: 'transparent',
        // Its own height, straight down, and nothing else. See
        // useHideOnScroll: no transition, by requirement.
        transform: hidden ? 'translateY(100%)' : 'none',
        translate: 'none',
        transition: 'none',
        animation: 'none',
        // Only the authored controls should receive pointer input. Transparent
        // artwork capture margins must never become an invisible click shield.
        pointerEvents: 'none',
      }}
    >
      <div
        className="bn-artwork-stage"
        data-footer-source-width={artwork.width}
        data-footer-source-height={artwork.height}
        style={{
          width: '100%',
          height: FOOTER_FRAME_HEIGHT,
          flex: '0 0 auto',
          position: 'relative',
          minWidth: 0,
          overflow: 'hidden',
          // Only the six explicit destination hit zones should capture input.
          // The transparent remainder of the full artwork frame otherwise
          // blocks buttons and links near the bottom of marketplace pages.
          pointerEvents: 'none',
        }}
      >
        <picture>
          {(artwork.sources || []).map((source) => (
            <source
              key={`${source.type}:${source.srcSet}`}
              type={source.type}
              srcSet={source.srcSet}
              sizes={source.sizes}
            />
          ))}
          <img
            src={artwork.src}
            alt="Smarter.Poker Bottom Navigation Bar"
            aria-hidden="true"
            draggable="false"
            // Decoded in the frame that first paints it, like the header art.
            // With "async" WebKit painted the stage empty, decoded off-thread
            // and showed the art only at the NEXT frame - which, behind the
            // page's post-hydration work, came 0.8-1.6 s later on the mobile
            // budget. Same pixels either way; only the frame it lands in moves.
            decoding="sync"
            className="bn-artwork-image"
            data-exact-approved-artwork="true"
            width={artwork.width}
            height={artwork.height}
            style={{
              position: 'absolute',
              ...artworkImageStyle(artwork),
              display: 'block',
              objectFit: 'fill',
              // A uniform downscale of a fine quilted texture still aliases on
              // low-DPR screens. High-quality resampling is what keeps the
              // diamonds and the bevel clean.
              imageRendering: 'auto',
              userSelect: 'none',
              pointerEvents: 'none',
            }}
          />
        </picture>

        {items.map((item, index) => {
          const leftPercent =
            ((bounds.x - displayBounds.x + segmentWidth * index) / displayBounds.width) * 100;
          const widthPercent = (segmentWidth / displayBounds.width) * 100;
          const active = item.href === activeHref;

          const HitTag = isClubArenaHref(item.href) ? 'a' : Link;
          const hitExtraProps = isClubArenaHref(item.href) ? {} : { prefetch: false };
          return (
            <HitTag
              key={item.href}
              href={item.href}
              {...hitExtraProps}
              className="bn-artwork-hit-zone"
              data-footer-control={index + 1}
              data-footer-destination={item.href}
              aria-label={item.title || item.label}
              aria-current={active ? 'page' : undefined}
              title={item.title || item.label}
              onClick={openAsOverlayIfNotifications(item.href)}
              onTouchStart={() => warm(item.href)}
              onMouseEnter={() => warm(item.href)}
              style={{
                position: 'absolute',
                left: `${leftPercent}%`,
                top: `${topPercent}%`,
                width: `${widthPercent}%`,
                height: `${heightPercent}%`,
                minWidth: MIN_FOOTER_HIT_ZONE,
                minHeight: 44,
                margin: 0,
                padding: 0,
                border: 0,
                background: 'transparent',
                boxShadow: 'none',
                textDecoration: 'none',
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'manipulation',
                pointerEvents: 'auto',
              }}
            />
          );
        })}
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            .bn-artwork-hit-zone:focus { outline: none; }
            .bn-artwork-hit-zone:focus-visible {
              outline: 2px solid rgba(255, 255, 255, .92);
              outline-offset: -4px;
            }
            @media (prefers-reduced-motion: reduce) {
              .bn-artwork-nav, .bn-artwork-hit-zone { transition: none !important; }
            }
            html {
              scroll-padding-bottom: calc(${FOOTER_ARTWORK_HEIGHT} + 16px + env(safe-area-inset-bottom, 0px));
            }
            :root {
              --active-world-footer-height: ${FOOTER_ARTWORK_HEIGHT};
            }
          `,
        }}
      />
    </nav>
    </>
  );
}

function BottomNavBar({ config = null, theme = 'auto', noSafeArea = false }) {
  const router = useRouter();
  const path = router.asPath || router.pathname || '/';
  const { notificationCount } = useUnreadCount() || {};
  const footer = config || resolveWorldFooter(path) || getFallbackFooter();
  const items = footer.items || [];
  const resolvedTheme = theme === 'auto' ? footer.theme || 'light' : theme;
  const base = THEMES[resolvedTheme] || THEMES.light;
  const c = { ...base, active: footer.accent || base.active };
  const activeHref = useMemo(() => activeDestination(items, path), [items, path]);
  // Every footer hides while you read (Dan, 2026-09-04). `hideOnScroll: false`
  // is the only way out and nothing sets it.
  const { hidden, armed, reveal } = useHideOnScroll(footer.hideOnScroll !== false, path);

  // The installed iPhone app measures the screen one status bar short until the
  // page is as tall as the glass. src/index.css uses this height; see there.
  useEffect(() => {
    if (window.navigator?.standalone !== true) return undefined;
    const publish = () => {
      const { width, height } = window.screen;
      const tall = window.innerWidth > window.innerHeight ? Math.min(width, height) : Math.max(width, height);
      document.documentElement.style.setProperty('--sp-screen-height', `${tall}px`);
    };
    publish();
    window.addEventListener('resize', publish);
    return () => window.removeEventListener('resize', publish);
  }, []);

  const warm = useCallback(
    (href) => {
      if (isClubArenaHref(href)) return;
      try {
        // router.prefetch is async; a warm-up cancelled by navigation must
        // not become an unhandled rejection.
        Promise.resolve(router.prefetch(href)).catch(() => {});
      } catch (_) {
        // Prefetch is best-effort; navigation itself remains a normal Link.
      }
    },
    [router]
  );

  const count = Number(notificationCount) || 0;

  if (footer.artwork) {
    return (
      <ArtworkBottomNav
        footer={footer}
        activeHref={activeHref}
        warm={warm}
        hidden={hidden}
        armed={armed}
        reveal={reveal}
      />
    );
  }

  // The plain footer is the legacy fallback ("global") on pages no world owns.
  // It reads while you scroll like any other page, so it hides like any other
  // footer; the weld underneath it is identical to the artwork nav's.
  return (
    <nav
      aria-label={`${footer.label} footer`}
      className="bn-nav"
      data-global-bottom-nav="true"
      data-footer-world={footer.id}
      data-footer-hide-on-scroll={footer.hideOnScroll === false ? 'false' : 'true'}
      data-footer-hidden={hidden ? 'true' : 'false'}
      data-footer-scroll-armed={armed ? 'true' : 'false'}
      onFocusCapture={reveal}
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        width: '100%',
        maxWidth: '100vw',
        margin: 0,
        overflow: 'hidden',
        boxSizing: 'border-box',
        height: FOOTER_ARTWORK_HEIGHT,
        background: `linear-gradient(180deg, ${c.active}18 0%, ${c.bg} 42%)`,
        borderTop: `1px solid ${c.border}`,
        display: 'grid',
        gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        alignItems: 'stretch',
        zIndex: BOTTOM_NAV_Z,
        paddingBottom: noSafeArea ? 0 : 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
        transform: hidden ? 'translateY(100%)' : 'none',
        translate: 'none',
        transition: 'none',
        animation: 'none',
        ['--bn-active']: c.active,
      }}
    >
      {items.map((item) => {
        const Icon = ICONS[item.icon] || LayoutGrid;
        const active = item.href === activeHref;
        const hasNotificationBadge = item.badge === 'notifications';
        const ariaLabel =
          hasNotificationBadge && count > 0
            ? `${item.title || item.label}, ${count} unread notification${count === 1 ? '' : 's'}`
            : item.title || item.label;

        const TabTag = isClubArenaHref(item.href) ? 'a' : Link;
        const tabExtraProps = isClubArenaHref(item.href) ? {} : { prefetch: false };
        return (
          <TabTag
            key={item.href}
            href={item.href}
            {...tabExtraProps}
            className="bn-tab"
            data-footer-destination={item.href}
            aria-label={ariaLabel}
            aria-current={active ? 'page' : undefined}
            title={item.title || item.label}
            onClick={openAsOverlayIfNotifications(item.href)}
            onTouchStart={() => warm(item.href)}
            onMouseEnter={() => warm(item.href)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textDecoration: 'none',
              color: active ? c.active : c.inactive,
              minWidth: 0,
              minHeight: 0,
              padding: '5px 1px 4px',
              position: 'relative',
              boxSizing: 'border-box',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                left: '20%',
                right: '20%',
                height: 3,
                borderRadius: 999,
                background: active ? c.active : 'transparent',
              }}
            />
            <Icon className="bn-icon" size={22} strokeWidth={2} aria-hidden="true" />
            {hasNotificationBadge && count > 0 && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 3,
                  right: 'calc(50% - 20px)',
                  background: c.badge,
                  color: c.badgeText,
                  borderRadius: 999,
                  minWidth: 17,
                  height: 17,
                  fontSize: 11,
                  lineHeight: '17px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  padding: '0 4px',
                  boxSizing: 'border-box',
                }}
              >
                {count > 99 ? '99+' : count}
              </span>
            )}
            <span className="bn-label">{item.label}</span>
          </TabTag>
        );
      })}

      <style
        dangerouslySetInnerHTML={{
          __html: `
        .bn-tab {
          -webkit-tap-highlight-color: transparent;
          touch-action: manipulation;
          transition: transform .12s ease, opacity .12s ease;
        }
        .bn-tab:active { opacity: .65; transform: scale(.94); }
        /* NO BOXES OVER FOOTER ICONS (Dan, 2026-09-01, binding). Same law as
           the global header: the icon is the control, an outline on top of it
           is a rectangle on the artwork. Focus stays visible as a soft glow. */
        .bn-tab:focus,
        .bn-tab:focus-visible {
          outline: none;
          box-shadow: none;
        }
        .bn-tab:focus-visible {
          background: radial-gradient(
            closest-side,
            rgba(24, 119, 242, 0.26),
            rgba(24, 119, 242, 0) 78%
          );
        }
        .bn-icon {
          display: block;
          flex: 0 0 auto;
          width: clamp(18px, 5.8vw, 22px);
          height: clamp(18px, 5.8vw, 22px);
        }
        .bn-label {
          display: block;
          width: 100%;
          margin-top: 2px;
          padding-inline: 1px;
          box-sizing: border-box;
          overflow: visible;
          white-space: nowrap;
          text-align: center;
          font-size: clamp(8.5px, 2.55vw, 12px);
          line-height: 1;
          letter-spacing: -.025em;
          font-weight: 650;
        }
        @media (min-width: 640px) {
          .bn-label { font-size: 12px; letter-spacing: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .bn-tab, .bn-nav { transition: none !important; }
          .bn-tab:active { transform: none; }
        }
      `,
        }}
      />
    </nav>
  );
}

export default memo(BottomNavBar);
