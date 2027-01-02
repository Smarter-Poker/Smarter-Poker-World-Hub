/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DIAMOND WALLET MODAL: Transaction History Popup
 *  Opens when user clicks the diamond balance in the header
 *
 *  ENHANCEMENTS (R3):
 *  1. Date grouping (Today, Yesterday, This Week, Earlier)
 *  2. Transaction search bar
 *  3. "Load More" pagination (beyond 50 limit)
 *  4. Auto-refresh transaction list while modal is open
 *  5. Dynamic skeleton count based on viewport
 *  6. Running balance sparkline chart
 *
 *  ENHANCEMENTS (R6):
 *  A. Animated balance counter (count up/down)
 *  B. Expandable transaction rows (click for details)
 *  C. Empty state diamond illustration (inline SVG)
 *  D. Keyboard accessibility (Escape, aria-labels)
 *  E. Pull-to-refresh on mobile
 *  F. Filter persistence (localStorage)
 *  G. Transaction analytics stats panel
 *
 *  ENHANCEMENTS (R7):
 *  H1. Transaction receipt copy
 *  H2. Filter badge counts
 *  H3. Enhanced empty state CTA
 *  H4. Optimistic balance update
 *  H5. Stats skeleton loading
 *  H6. Confetti on first purchase
 *  H7. Diamond transfer to friends (with anti-abuse)
 *
 *  ENHANCEMENTS (R8):
 *  I1. Inline SVG empty-state diamond (replaces broken PNG)
 *  I2. Persistent recent recipients (localStorage)
 *  I3. Rate-limit countdown UX for transfers
 *  I4. Date range filter (7d, 30d, 90d, All)
 *  I5. Monthly spending/earning summary with trends
 *  I6. Transaction category donut chart (SVG)
 *  I7. Quick-amount buttons: REMOVED (manual amount entry only)
 *  I8. VIP badge on transfer recipients
 *  I10. Lucide React icons (replaces emoji icons)
 *  I11. Swipe-to-copy receipt gesture (mobile)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { getAuthUser } from '../../lib/authUtils';
import { showStoreToast } from './StoreToast';
import { eventBus, EventType, busEmit } from '../../engine/EventBus';
import supabase from '../../lib/supabase';
import { broadcastSync, BROADCAST_TAB_ID } from '../../lib/broadcastSync';
import { subscribeResilientRealtimeChannel } from '../../lib/walletRealtimeResilience.mjs';
import {
  createWalletSyncEnvelope,
  recordWalletBalanceMutation,
} from '../../lib/walletBalanceAuthority.mjs';
import CapHitPopup from '../diamonds/CapHitPopup';
// One definition of what each wallet tab means, shared with the API that counts
// and queries them. See the file header for why it is not a list of type names.
import { matchesFilter } from '../../lib/diamonds/ledgerFilters';
import { boundedCommerceFetch } from '../../lib/store/boundedCommerceFetch';
import {
  clearCommerceRequestId,
  getOrCreateCommerceRequestId,
} from '../../lib/store/checkoutIntentStore';
import { marketplaceCopy } from '../../lib/store/marketplaceCopy';
import {
  FRIEND_SEARCH_MIN,
  findFriends,
  friendSearchLength,
} from '../../lib/store/friendSmartFind.mjs';
import { formatWalletDescriptionParts } from '../../lib/store/walletDescription.mjs';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../lib/resolveAvatarDisplay';
// #SMARTERDESIGN: chrome nine-slice surfaces, cobalt selection; see the header.
import { SD_HEADER_HELP_ICON } from '../smarterdesign/headerHelp';
import styles from './DiamondWalletModal.module.css';

// ─────────────────────────────────────────────────────────────────────────────
// Decorative marks inherit the wallet's silver and ice palette.
const walletPaths = {
  close: 'M5 5L19 19M5 19L19 5',
  buy: 'M3 12H21M12 3V21',
  send: 'M2 10L22 2L14 22L11 13L2 10ZM11 13L22 2',
  next: 'M9 5L16 12L9 19',
  stats: 'M4 20V14H6V20ZM11 20V9H13V20ZM18 20V4H20V20Z',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10ZM15 15L21 21',
  gift: 'M3 12H21V7H3ZM5 12V21H19V12M12 21V7C4 7 6 0 10 4L12 7L14 4C18 0 20 7 12 7',
  refund: 'M4 5V11H10M4 11A8 8 0 1 1 6 18',
  diamond: 'M2 9L7 3H17L22 9L12 21ZM2 9H22M12 21L8 9L12 3L16 9Z',
};

function WalletMark({ name, size = 20 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={walletPaths[name]} />
    </svg>
  );
}

// Transaction type config: labels and colors for a plain-language ledger.
// ─────────────────────────────────────────────────────────────────────────────
const MARKETPLACE_ANALYTICS_COLORS = [
  '#00d4ff',
  '#58d9ff',
  '#3b82f6',
  '#8aa8b8',
  '#1981ec',
  '#67e8f9',
  '#c4d3da',
  '#06b6d4',
];
const TX_TYPES = {
  purchase: { label: 'Purchase' },
  feature_unlock: { label: 'Feature Unlock' },
  game_cost: { label: 'Game Entry' },
  arcade_entry: { label: 'Arcade Entry' },
  bonus: { label: 'Bonus' },
  signup_bonus: { label: 'Welcome Bonus' },
  daily_bonus: { label: 'Daily Bonus' },
  daily_login: { label: 'Daily Login' },
  daily_v1_mission: { label: 'Funded Daily Mission Reward' },
  daily_trivia: { label: 'Daily Trivia' },
  streak_reward: { label: 'Streak Reward' },
  vip_reward: { label: 'VIP Reward' },
  vip_stipend: { label: 'VIP Stipend' },
  achievement: { label: 'Achievement' },
  challenge: { label: 'Challenge' },
  tournament_prize: { label: 'Tournament Prize' },
  tournament_refund: { label: 'Tournament Refund' },
  pvp_win: { label: 'PvP Win' },
  pvp_refund: { label: 'PvP Refund' },
  game_reward: { label: 'Game Reward' },
  trivia_reward: { label: 'Trivia Reward' },
  social_post: { label: 'Social Post' },
  follow: { label: 'Follow Reward' },
  reaction: { label: 'Reaction Reward' },
  comment: { label: 'Comment Reward' },
  share: { label: 'Share Reward' },
  referral: { label: 'Referral Bonus' },
  profile_complete: { label: 'Profile Bonus' },
  profile_pic: { label: 'Profile Pic Bonus' },
  video_watch: { label: 'Video Watch' },
  video_favorite: { label: 'Video Favorite' },
  hendonmob_link: { label: 'HendonMob Link' },
  venue_review: { label: 'Venue Review' },
  table_report_confirmed: { label: 'Confirmed Table Report' },
  table_report_confirmed_launch: { label: 'Confirmed Table Report' },
  promo_code: { label: 'Promo Code' },
  diamond_gift_sent: { label: 'Gift Sent' },
  diamond_gift_received: { label: 'Gift Received' },
  diamond_gift_refund: { label: 'Gift Refunded' },
  diamond_received: { label: 'Diamonds Received' },
  vip_daily: { label: 'Daily VIP Pass' },
  refund: { label: 'Refund' },
  adjustment: { label: 'Adjustment' },
  arena_deposit: { label: 'Diamond Arena Buy-In' },
  arena_withdraw: { label: 'Diamond Arena Cash-Out' },
  live_gift_sent: { label: 'Live Gift Sent' },
  live_gift_received: { label: 'Live Gift Received' },
  debt_settlement: { label: 'Owed Diamonds Settled' },
  daily_challenge_claim: { label: 'Daily Challenge' },
  daily_challenge_reroll: { label: 'Challenge Reroll' },
  daily_mission_milestone: { label: 'Mission Milestone' },
  training_reward: { label: 'Training Reward' },
  easter_egg: { label: 'Easter Egg' },
  pvp_stake: { label: 'PvP Stake' },
  plinko_drop: { label: 'Plinko Drop' },
  crash_bet: { label: 'Crash Bet' },
  wheel_spin: { label: 'Wheel Spin' },
  wheel_prize: { label: 'Wheel Prize' },
  chip_mint: { label: 'Chip Mint' },
  reconciliation: { label: 'Balance Reconciliation' },
  transfer: { label: 'Transfer' },
  credit: { label: 'Diamond Credit' },
};

/**
 * A kind nobody has taught the map about must still read like English - never
 * a confident "Adjustment" that claims an admin touched the account when
 * nobody did (2026-09-13: that is what every daily challenge claim said here).
 * Underscores become spaces and each word takes a capital, so a
 * `weekly_streak_bonus` added server-side tomorrow reads "Weekly Streak Bonus"
 * on the day it appears. Same rule as Club Arena's diamondTxLabel.
 */
function txConfigFor(rawType) {
  const known = rawType ? TX_TYPES[rawType] : undefined;
  if (known) return known;
  const text = String(rawType || '').trim();
  return { label: text ? marketplaceCopy(text) : 'Diamond Movement' };
}

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'purchase', label: 'Purchases' },
  { value: 'earned', label: 'Earned' },
  { value: 'spent', label: 'Spent' },
  { value: 'gifts', label: 'Gifts' },
  { value: 'refund', label: 'Refunds' },
];

/*
 * EARNED_TYPES, SPENT_TYPES_EXCLUDE and GIFT_TX_TYPES lived here until
 * 2026-09-05 and are now in src/lib/diamonds/ledgerFilters.js, shared with the
 * API so the count, the query and the rendered list are one opinion.
 *
 * EARNED_TYPES was a hand-written allowlist of thirty type names, and it had
 * fallen behind by ten live kinds: `reconciliation` (420 rows, 679,549
 * diamonds), `pvp_refund` (488 rows), `adjustment` (45,645 diamonds),
 * `live_gift_received`, `easter_egg`, `training_reward` and others - 941 credit
 * rows worth 740,908 diamonds a player had been paid and could not find under
 * Earned. It is replaced by the sign of the amount, which is a fact about the
 * row rather than a fact about our list, so it cannot go stale. Club Arena
 * settled this identically on 2026-08-25; the shared module records both.
 *
 * If you are about to add a type name to a list to make a tab show a row:
 * that is the bug, not the fix.
 */

// ── R8-I4: Date range filter options ──
const DATE_RANGE_OPTIONS = [
  { value: 'all', label: 'All Time' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
];

// ── R8-I7: Quick-amount preset buttons for transfers ──
// Quick amounts removed: users must type amounts manually

// ── R8-I2: Recent recipients localStorage ──
const RECENT_RECIPIENTS_KEY = 'sp-wallet-recent-recipients';
function getPersistedRecipients() {
  try {
    const raw = localStorage.getItem(RECENT_RECIPIENTS_KEY);
    if (!raw) return [];
    return JSON.parse(raw).slice(0, 5);
  } catch (_) {
    return [];
  }
}
function persistRecipients(recipients) {
  try {
    localStorage.setItem(RECENT_RECIPIENTS_KEY, JSON.stringify(recipients.slice(0, 5)));
  } catch (_) {
    console.warn('[App] Handled exception:', _?.message || _);
  }
}

// ── R8-I3: Rate-limit error parser ──
function parseRateLimitError(errorText) {
  if (!errorText) return null;
  // Parse "wait X seconds between transfers" and "X second(s) remaining/cooldown/left" formats
  const secondsMatch = errorText.match(/(\d+)\s*seconds?/i);
  const minutesMatch = errorText.match(/(\d+)\s*minutes?/i);
  const isCooldownText = /wait|cooldown|remaining|left/i.test(errorText);
  if (isCooldownText && secondsMatch) {
    return { type: 'cooldown', seconds: parseInt(secondsMatch[1]) };
  }
  if (isCooldownText && minutesMatch) {
    return { type: 'cooldown', seconds: parseInt(minutesMatch[1]) * 60 };
  }
  // Parse "Daily transfer limit reached" type messages (Guard 3)
  if (/daily\s*(transfer\s*)?limit\s*reached/i.test(errorText)) return { type: 'daily_limit' };
  // Parse "per day to the same friend" messages (Guard 10)
  if (/per\s*day\s*to\s*(the\s*)?same\s*friend/i.test(errorText)) return { type: 'friend_limit' };
  // Parse "daily receive limit" messages (Guard 12)
  if (/daily\s*receive\s*limit/i.test(errorText)) return { type: 'daily_limit' };
  // Parse "per-friend limit" or "per-recipient" messages (generic)
  if (/per[- ]?(friend|recipient)/i.test(errorText)) return { type: 'friend_limit' };
  return null;
}

// ── H1: Copy receipt to clipboard ──
const WalletDescription = ({ value }) => {
  const { copy, identity } = formatWalletDescriptionParts(value);
  return (
    <>
      {copy}
      {identity != null && (
        <>
          {' '}
          <span data-user-content="true" data-preserve-case="true">
            {identity}
          </span>
        </>
      )}
    </>
  );
};

async function copyReceiptToClipboard(tx) {
  const txType = tx.transaction_type || tx.type;
  const config = txConfigFor(txType);
  const dt = new Date(tx.created_at);
  const receipt = `Smarter.Poker Diamond Receipt\nRef: ${tx.id || 'N/A'}\nType: ${config.label}\nAmount: ${tx.amount >= 0 ? '+' : ''}${tx.amount} Diamonds\nBalance After: ${tx.balance_after ?? 'N/A'} Diamonds\nDate: ${dt.toLocaleString()}`;
  try {
    // Await the async clipboard write so permission/focus failures
    // don't falsely report success
    await navigator.clipboard.writeText(receipt);
    return true;
  } catch (_) {
    return false;
  }
}

// ── H6: Confetti CSS animation helper ──
function showConfettiAnimation() {
  const container = document.createElement('div');
  container.id = 'wallet-confetti';
  container.style.cssText =
    'position:fixed;inset:0;z-index:99999;pointer-events:none;overflow:hidden;';
  const colors = ['#00d4ff', '#58d9ff', '#f59e0b', '#8aa8b8', '#d7edf7', '#FFD700'];
  for (let i = 0; i < 60; i++) {
    const p = document.createElement('div');
    const c = colors[i % colors.length];
    p.style.cssText = `position:absolute;width:${6 + Math.random() * 6}px;height:${6 + Math.random() * 6}px;background:${c};border-radius:${Math.random() > 0.5 ? '50%' : '2px'};left:${Math.random() * 100}%;top:-10%;opacity:0.9;animation:confettiFall ${1.5 + Math.random() * 2}s ease-out ${Math.random() * 0.5}s forwards;`;
    container.appendChild(p);
  }
  document.body.appendChild(container);
  setTimeout(() => {
    container.remove();
  }, 4000);
}

// ── R8-I6: Transaction category donut chart (SVG) ──
const DonutChart = ({ data }) => {
  if (!data || data.length === 0) return null;
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (total === 0) return null;
  const size = 100;
  const cx = size / 2,
    cy = size / 2,
    r = 36;
  const donutWidth = 8;

  let cumAngle = -90; // Start at top
  const slices = data.map((d, i) => {
    // Clamp to just under 360 so a single 100% slice still draws
    // (an SVG arc from a point back to itself renders nothing)
    const angle = Math.min((d.value / total) * 360, 359.99);
    const startAngle = cumAngle;
    const endAngle = cumAngle + angle;
    cumAngle = endAngle;

    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;
    const x1 = cx + r * Math.cos(startRad);
    const y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad);
    const y2 = cy + r * Math.sin(endRad);
    const largeArc = angle > 180 ? 1 : 0;

    return (
      <path
        key={i}
        d={`M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`}
        fill="none"
        stroke={d.color}
        strokeWidth={donutWidth}
        strokeLinecap="butt"
        opacity="0.9"
      />
    );
  });

  return (
    <div className={styles.donut}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={styles.donutRing}>
        {/* Background ring */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="#13263a"
          strokeWidth={donutWidth}
        />
        {slices}
        {/* Center text */}
        <text
          x={cx}
          y={cy - 3}
          textAnchor="middle"
          fill="#f2f7ff"
          fontSize="13"
          fontWeight="700"
          fontFamily="var(--font-roboto-condensed), 'Roboto Condensed', Arial, sans-serif"
        >
          {total.toLocaleString()}
        </text>
        <text x={cx} y={cy + 11} textAnchor="middle" fill="#bdd0e2" fontSize="12">
          Total
        </text>
      </svg>
      <div className={styles.donutLegend}>
        {data.slice(0, 5).map((d, i) => (
          <div key={i} className={styles.donutLegendRow}>
            {/* The slice colour is data; it rides in as a custom property. */}
            <div className={styles.donutSwatch} style={{ '--swatch': d.color }} />
            <span className={styles.donutLegendLabel}>{marketplaceCopy(d.label)}</span>
            <span className={styles.donutLegendValue}>{d.value.toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── PERF-2: localStorage cache key for instant modal re-opens ──
const CACHE_KEY = 'sp-cached-wallet-txns';
const CACHE_TTL_MS = 60_000; // 60 seconds
const PAGE_SIZE = 50;
const FILTER_CACHE_KEY = 'sp-wallet-last-filter';
const DATE_RANGE_CACHE_KEY = 'sp-wallet-date-range';

/**
 * THE CACHE IS STAMPED WITH WHOSE IT IS.
 *
 * This held a whole ledger - rows, balance, VIP tier - under a key nothing
 * cleared on sign-out (the sweep in HamburgerMenu clears six other keys, not
 * this one) and with no record of which account it belonged to. Sign out, let
 * somebody else sign in on the same device inside the 60-second TTL, open the
 * wallet: they saw the previous person's transactions and balance until the
 * fetch landed.
 *
 * `UniversalHeader.js` already had the answer for its own cache - refuse a
 * cached blob whose `userId` is not the current one - so this copies it rather
 * than inventing a second approach. Owner-stamping is the load-bearing half:
 * it holds even if a sign-out path forgets to sweep, or the tab is closed
 * before the sweep runs.
 */
function getCachedTransactions(userId) {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { transactions, balance, total, vip_expiration_date, is_vip, vip_tier, ts, uid } =
      JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL_MS) return null; // stale
    // No owner recorded means it was written before this fix; treat it as
    // somebody else's and drop it rather than guessing it is ours.
    if (!uid || !userId || uid !== userId) return null;
    return { transactions, balance, total, vip_expiration_date, is_vip, vip_tier };
  } catch (_) {
    return null;
  }
}

function setCachedTransactions(
  userId,
  transactions,
  balance,
  total,
  vip_expiration_date,
  is_vip,
  vip_tier
) {
  try {
    // Refuse to write an unattributable ledger; an unstamped blob is exactly
    // what the next account would read.
    if (!userId) return;
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        uid: userId,
        transactions,
        balance,
        total,
        vip_expiration_date,
        is_vip,
        vip_tier,
        ts: Date.now(),
      })
    );
  } catch (_) {
    console.warn('[App] Handled exception:', _?.message || _);
  }
}

// ── PERF-4: Read cached balance from header cache ──
function getCachedBalance() {
  try {
    const raw = localStorage.getItem('sp-cached-header-user');
    if (raw) {
      const { diamonds } = JSON.parse(raw);
      return diamonds ?? 0;
    }
  } catch (_) {
    console.warn('[App] Handled exception:', _?.message || _);
  }
  return 0;
}

// ── ENH-1: Date grouping helper ──
function getDateGroup(dateStr) {
  const now = new Date();
  const dt = new Date(dateStr);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);

  if (dt >= today) return 'Today';
  if (dt >= yesterday) return 'Yesterday';
  if (dt >= weekAgo) return 'This Week';
  return 'Earlier';
}

// ── ENH-6: Sparkline SVG component ──

// ── ENH-5: Dynamic skeleton row count ──
function getSkeletonCount() {
  if (typeof window === 'undefined') return 5;
  // Each skeleton row is ~60px. Available space = viewport - header(~220px) - filter(~48px)
  const available = window.innerHeight - 268;
  return Math.max(3, Math.min(10, Math.floor(available / 60)));
}

// ── Skeleton shimmer row ──
const SkeletonRow = () => (
  <div className={styles.skeletonRow}>
    <div className={`${styles.skeletonBone} ${styles.skeletonIcon}`} />
    <div className={styles.skeletonBody}>
      <div className={`${styles.skeletonBone} ${styles.skeletonTitle}`} />
      <div className={`${styles.skeletonBone} ${styles.skeletonSub}`} />
    </div>
    <div className={`${styles.skeletonBone} ${styles.skeletonAmount}`} />
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Modal Component
// ─────────────────────────────────────────────────────────────────────────────
/**
 * ── ENH-A: Animated balance counter hook ──
 *
 * Three defects, all of the class Club Arena's own counter was audited for on
 * 2026-08-25 (`useAnimatedNumber` in PlayerWalletPage.tsx). The same fix is
 * applied here so the two wallets animate the same number the same way.
 *
 *  1. THE START POINT WENT STALE ON EVERY INTERRUPTION. `prevRef` was set to
 *     the TARGET the moment an animation began, not to what was on screen, and
 *     the cleanup cancels the frame as soon as the target moves. Two balance
 *     values landing inside 600ms - the normal case here, since a realtime
 *     `balance_after` is followed by the refetch's own `setBalance` - made the
 *     second animation start from the first one's destination, so the figure
 *     snapped instead of counting. `currentRef` now tracks what was actually
 *     drawn, written by the frame that draws it.
 *
 *  2. A NON-FINITE TARGET WAS PERMANENT. `NaN - 0` is NaN and `NaN === NaN` is
 *     false, so the guard never caught it, `Math.round(NaN)` committed NaN, and
 *     every later target computed `NaN - NaN`. The readout would have read
 *     "NaN" for the life of the modal. One undefined balance from a failed read
 *     is all it takes.
 *
 *  3. REDUCED MOTION IS A SETTING, NOT A SUGGESTION. A player who asked the OS
 *     for no motion got 600ms of rolling digits on every balance change.
 */
function useAnimatedCounter(target, duration = 600) {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const [display, setDisplay] = useState(safeTarget);
  /** What the screen is showing RIGHT NOW, not what it last settled on. */
  const currentRef = useRef(safeTarget);
  const rafRef = useRef(null);

  useEffect(() => {
    const from = currentRef.current;
    const diff = safeTarget - from;
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!Number.isFinite(diff) || diff === 0 || reduceMotion) {
      currentRef.current = safeTarget;
      setDisplay(safeTarget);
      return;
    }

    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + diff * eased);
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        currentRef.current = safeTarget;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [safeTarget, duration]);

  return display;
}

/* One bar list for both sides of the Stats panel: the longest bar is the
   side's biggest bucket, each bar a share of that one. */
function StatsBars({ rows }) {
  if (!rows.length) return null;
  return rows.map(([name, amount], i) => (
    <div key={name} className={styles.statsBarRow}>
      <div className={styles.statsBarTrack}>
        <div
          className={styles.statsBarFill}
          style={{
            '--bar-width': `${(amount / rows[0][1]) * 100}%`,
            '--bar-color': MARKETPLACE_ANALYTICS_COLORS[i % MARKETPLACE_ANALYTICS_COLORS.length],
          }}
        />
      </div>
      <span className={styles.statsBarLabel}>
        {marketplaceCopy(name)}: {amount.toLocaleString()}
      </span>
    </div>
  ));
}

/*
 * MONTH ON MONTH, SAID HONESTLY (2026-10-17). "Up 0% Vs Last Month" was
 * printed for 104,011 against 103,825: a real 0.18% rounded to a claim of no
 * change, and a player with no prior month was shown nothing at all. A rate
 * keeps one decimal and is rounded DOWN so it never overstates; no basis is
 * said in words. This month is still running, so it is compared against the
 * whole of last month and the line says so.
 */
function trendWords(change) {
  if (change === null || change === undefined || !Number.isFinite(change)) {
    return 'No Prior Month To Compare';
  }
  const tenths = Math.floor(Math.abs(change) * 10) / 10;
  if (tenths === 0) return 'Level With All Of Last Month';
  return `${change > 0 ? 'Up' : 'Down'} ${tenths.toFixed(1)}% Vs All Of Last Month`;
}

export default function DiamondWalletModal({ isOpen, onClose, onBuyClick, initialBalance }) {
  const [transactions, setTransactions] = useState([]);
  // ── PERF-4: Initialize balance from prop (header cache) or localStorage ──
  const [balance, setBalance] = useState(() => initialBalance ?? getCachedBalance());
  const [vipExpirationDate, setVipExpirationDate] = useState(null);
  const [isVipStatus, setIsVipStatus] = useState(false);
  const [vipTier, setVipTier] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  // ── ENH-F: Restore last filter from localStorage ──
  const [filter, setFilter] = useState(() => {
    try {
      return localStorage.getItem(FILTER_CACHE_KEY) || 'all';
    } catch (_) {
      return 'all';
    }
  });
  const [total, setTotal] = useState(0);
  /* Every tab's size over the WHOLE ledger, from the API. `null` until the
       first response, and again if the count query fails - the badges then
       render without a number rather than with a wrong one. */
  const [serverCounts, setServerCounts] = useState(null);
  /* Lifetime earned / spent / gifts / monthly, summed over the WHOLE ledger
       by the API. Sent only with a first page, so it is not overwritten with
       `null` by a Load More. */
  const [lifetime, setLifetime] = useState(null);
  /*
   * WHICH KIND OF "NO STATS" THIS IS (2026-09-30, 10.86 rule 1).
   *
   * 'pending'     the first-page read has not answered yet - the skeleton.
   * 'ok'          the figures arrived and `lifetime` holds them.
   * 'unavailable' the read SETTLED and could not be told. Terminal: the panel
   *               says so and stops animating, in the same voice the
   *               breakdown already uses one level down.
   *
   * Before this existed the panel had two states, `!stats` and `stats`, and
   * `!stats` drew a skeleton with no loading gate behind it. The route
   * answers 200 with a bare `lifetime: null` when its stats read throws, so
   * the transactions rendered, no error was set, and a player who opened
   * Stats watched that skeleton for ever, told nothing. UNKNOWN was folded
   * into PENDING; it now has its own name, sent as `lifetimeStatus`.
   */
  const [statsRead, setStatsRead] = useState('pending');
  /* on_hand / sendable / collateral / in_arena from the same first-page read.
     null until read, and null when the API could not read it - the Send
     panel then falls back to the balance check and says nothing it does not
     know (10.86). THE DIAMOND ARENA IS DIAMONDS ONLY. */
  const [walletSummary, setWalletSummary] = useState(null);
  /* Every source and gift bucket, summed over the WHOLE ledger in SQL by
     `fn_diamond_flow_by_kind` (phase 7). First-page read, like the totals.
     `null` means the breakdown could not be read, and the panel says exactly
     that - it never falls back to a sum over the loaded page and presents it
     as the whole ledger, and it never draws zeros (10.86). */
  const [flow, setFlow] = useState(null);
  /* The tab the in-flight request belongs to. A ref, not the state value,
       because `fetchTransactions` must keep one identity: it is what the
       balance-event subscriptions and the pull-to-refresh are built from, and
       a new identity per tab change would tear those down and rebuild them. */
  const filterRef = useRef(filter);
  /* How many rows are currently rendered. A ref, so the fetch's catch block can
     ask "is there anything on screen to protect?" without taking `transactions`
     as a dependency and rebuilding every subscription built on this callback. */
  const rowCountRef = useRef(0);
  /* The "Copied!" reset. Held so it can be cancelled on unmount and so a second
     copy restarts the two seconds rather than inheriting the first one's. */
  const copyTimerRef = useRef(null);
  /* The re-run of a fetch that arrived while another was in flight. */
  const deferredFetchRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTxId, setExpandedTxId] = useState(null); // ENH-B
  const [showHelp, setShowHelp] = useState(false);
  const [showStats, setShowStats] = useState(false); // ENH-G
  const [pullDistance, setPullDistance] = useState(0); // ENH-E
  const [isRefreshing, setIsRefreshing] = useState(false); // ENH-E
  const fetchInFlightRef = useRef(false);
  // ── BALANCE-AUTHORITY: a balance-change event landed mid-fetch; refetch after ──
  const pendingRefetchRef = useRef(false);
  // ── BUS-FIX: Guard against self-feedback when modal emits its own busEvent ──
  const skipNextBusRef = useRef(false);
  const skeletonCount = useRef(getSkeletonCount());
  const touchStartY = useRef(0); // ENH-E
  const scrollContainerRef = useRef(null); // ENH-E

  // ── H1: Receipt copy feedback ──
  const [copiedTxId, setCopiedTxId] = useState(null);
  // ── H7: Transfer state ──
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferFriends, setTransferFriends] = useState(null); // null until read
  const friendsRequestedRef = useRef(false);
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferRecipient, setTransferRecipient] = useState(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferError, setTransferError] = useState('');
  const [transferSuccess, setTransferSuccess] = useState('');
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendSearch, setFriendSearch] = useState(''); // #8: Friend search
  const [confirmTransfer, setConfirmTransfer] = useState(null); // #5: Confirmation dialog
  // ── R8-I2: Persistent recent recipients ──
  const [recentRecipients, setRecentRecipients] = useState(() => getPersistedRecipients());
  const [dailyLimitInfo, setDailyLimitInfo] = useState(null); // P2-4: Daily limit display
  const [popupData, setPopupData] = useState(null);

  // ── R8-I4: Date range filter ──
  const [dateRange, setDateRange] = useState(() => {
    try {
      return localStorage.getItem(DATE_RANGE_CACHE_KEY) || 'all';
    } catch (_) {
      return 'all';
    }
  });

  // ── R8-I3: Transfer cooldown countdown ──
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const cooldownTimerRef = useRef(null);
  // Double-submit guard: set synchronously before the transfer POST so a
  // second click can't slip through before React re-renders
  const transferInFlightRef = useRef(false);
  const successTimeoutRef = useRef(null);

  // ── R8-I11: Swipe-to-copy gesture refs ──
  const swipeStartX = useRef(0);
  const swipeTxId = useRef(null);

  // ── ENH-A: Animated balance counter ──
  const animatedBalance = useAnimatedCounter(balance ?? 0);

  // ── GAP-2 FIX: Sync initialBalance prop when header gets realtime updates ──
  useEffect(() => {
    if (initialBalance !== undefined && initialBalance !== null) {
      setBalance(initialBalance);
    }
  }, [initialBalance]);

  // ── GAP-1 FIX + ENH-4: Update balance AND refetch transactions in real time while modal is open ──
  useEffect(() => {
    if (!isOpen) return;
    const handleBalanceRefresh = (e) => {
      // ── BALANCE-AUTHORITY: the server is the only source of truth ──
      // H4: Read from event detail first (premiumFeatureGate, AvatarContext pass newBalance).
      // If the emitter did NOT include an authoritative value we deliberately
      // leave the current balance alone and let the refetch below supply it :
      // re-reading the localStorage header cache can be OLDER than the value
      // we already hold and would visibly roll the balance backwards.
      const fromEvent = e?.detail?.newBalance;
      if (fromEvent !== undefined && fromEvent !== null) {
        setBalance(fromEvent);
      }
      // H6: Confetti on first purchase
      if (e?.detail?.source === 'diamond-store-purchase') {
        try {
          if (!localStorage.getItem('sp-first-purchase-celebrated')) {
            localStorage.setItem('sp-first-purchase-celebrated', '1');
            showConfettiAnimation();
          }
        } catch (_) {
          console.warn('[App] Handled exception:', _?.message || _);
        }
      }
      // ENH-4: Also re-fetch transaction list so new transactions appear,
      // and (re)read the authoritative balance from the API.
      refreshBalanceFromServer();
    };
    window.addEventListener('diamond-balance-refresh', handleBalanceRefresh);

    // ── EVENTBUS SYNC: Listen for DIAMONDS_EARNED / DIAMONDS_SPENT from global EventBus ──
    // This ensures the wallet modal refreshes when ANY part of the app
    // (Training Engine, Trivia, Store, etc.) mutates diamond balance.
    // NOTE: skipNextBusRef prevents double-deduction when the modal ITSELF emits an event.
    const handleBusEvent = (event) => {
      // ── BUS-FIX: Skip self-originated events to prevent double-deduction ──
      // The modal only ever self-emits DIAMONDS_SPENT, so only consume the
      // flag for that type: an external DIAMONDS_EARNED arriving first
      // must not be swallowed.
      if (skipNextBusRef.current && event?.type === EventType.DIAMONDS_SPENT) {
        skipNextBusRef.current = false;
        return;
      }
      // ── BALANCE-AUTHORITY: prefer a server-computed balance from the
      //    payload; otherwise refetch. We deliberately do NOT do
      //    `prev ± payload.amount`: VIP/streak multipliers and the
      //    server-side clamping in the deduct RPC mean the delta the
      //    emitter reports is not always the delta the ledger applied,
      //    so the arithmetic drifts. We also never fall back to the
      //    localStorage header cache, which can be staler than the
      //    value currently on screen.
      const serverBalance = event?.payload?.newBalance ?? event?.payload?.balance_after;
      if (serverBalance !== undefined && serverBalance !== null) {
        setBalance(serverBalance);
      }
      // Re-fetch for the fresh list AND the authoritative balance
      refreshBalanceFromServer();
    };
    const unsubEarned = eventBus.on(EventType.DIAMONDS_EARNED, handleBusEvent);
    const unsubSpent = eventBus.on(EventType.DIAMONDS_SPENT, handleBusEvent);

    // ── REALTIME DB SYNC: Listen for raw database inserts on diamond_transactions ──
    // Self-recovering channel with bounded backoff, retirement, wake/network-handoff,
    // and proactive 30s JWT expiry refresh.
    let realtimeSub = null;
    const user = getAuthUser();
    if (user && user.id) {
      realtimeSub = subscribeResilientRealtimeChannel({
        supabase,
        isPrivate: true,
        onReconnect: () => {
          refreshBalanceFromServer();
        },
        createChannel: (instanceSuffix) =>
          supabase
            .channel(`diamond-wallet-${user.id}-${instanceSuffix}`)
            .on(
              'postgres_changes',
              {
                event: 'INSERT',
                schema: 'public',
                table: 'diamond_transactions',
                filter: `user_id=eq.${user.id}`,
              },
              (payload) => {
                // balance_after is written by the ledger itself: authoritative
                if (payload.new && payload.new.balance_after != null) {
                  recordWalletBalanceMutation(user.id, payload.new.balance_after);
                  setBalance(payload.new.balance_after);
                }
                // Refetch the transaction list to show the new item
                refreshBalanceFromServer();
              }
            ),
      });
    }

    return () => {
      window.removeEventListener('diamond-balance-refresh', handleBalanceRefresh);
      unsubEarned();
      unsubSpent();
      if (realtimeSub) {
        realtimeSub.dispose();
      }
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Helper: get auth session for API calls ──
  const getSession = useCallback(() => {
    try {
      return {
        access_token: JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}').access_token,
      };
    } catch (_) {
      return null;
    }
  }, []);

  const fetchTransactions = useCallback(
    async (offset = 0) => {
      /*
       * A DROPPED FETCH IS NOT A DEFERRED ONE.
       *
       * This mutex used to `return` outright, and `pendingRefetchRef` was set
       * only by the balance refresher - so a fetch requested while any other
       * was running was thrown away. That mattered most for the one caller who
       * had already destroyed the old state to make room: selecting a filter
       * clears the rows, sets total to 0 and asks for page one of the new tab.
       * If a background refresh happened to be in flight - and this component
       * starts one on a bus event, a DOM event and a realtime INSERT - the tab
       * change was swallowed, the list stayed empty with `loading` false
       * (the return happened before setLoading), and the previous tab's
       * response then landed and was applied to the new tab.
       *
       * That is exactly the defect the server-side filter was built to remove.
       * A request that arrives during another one is now REMEMBERED and re-run
       * when the current one finishes.
       */
      if (fetchInFlightRef.current) {
        pendingRefetchRef.current = true;
        return;
      }
      fetchInFlightRef.current = true;
      if (offset === 0) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      if (offset === 0) setError(null);
      /* A retry (pull to refresh, a balance event, the Retry key) puts the
         panel back into PENDING so the skeleton means "asking again" rather
         than leaving a stale refusal on screen. Figures already read stay
         read: 'ok' is never downgraded to a skeleton mid-refresh. */
      if (offset === 0) setStatsRead((prev) => (prev === 'ok' ? prev : 'pending'));
      try {
        const user = getAuthUser();
        if (!user) {
          if (offset === 0) setError('Please sign in to view your transactions.');
          return;
        }

        const session = getSession();
        if (!session?.access_token) {
          if (offset === 0) setError('Please sign in to view your transactions.');
          return;
        }

        /* The active tab goes to the server, so a page of "Refunds" is a
               page of refunds rather than 50 raw rows the browser then sieves
               down to whatever happened to be in them. */
        const requestedFilter = filterRef.current;
        const res = await fetch(
          `/api/store/diamond-transactions?limit=${PAGE_SIZE}&offset=${offset}&filter=${encodeURIComponent(requestedFilter)}`,
          { headers: { Authorization: `Bearer ${session.access_token}` } }
        );

        /*
         * A RESPONSE BELONGS TO THE TAB THAT ASKED FOR IT.
         *
         * The tab can change while this request is in the air. Applying a page
         * of Earned rows under Refunds is the same lie the server-side filter
         * removed, arriving by a different route - so a response whose tab is
         * no longer selected is dropped. The `finally` below re-runs the fetch
         * for whatever tab is current, so nothing is lost by dropping it.
         */
        if (filterRef.current !== requestedFilter) {
          pendingRefetchRef.current = true;
          return;
        }

        if (res.ok) {
          const data = await res.json();
          const txns = data.transactions || [];
          /* The route sends `balance: null` with `profileRead: false` when it
             could not read the profile (10.86). An unread balance never
             overwrites the figure on screen, and is never cached as 0. */
          const balanceRead = typeof data.balance === 'number' && Number.isFinite(data.balance);
          const bal = balanceRead ? data.balance : null;
          const tot = data.total || 0;
          if (data.counts) setServerCounts(data.counts);
          // Only a first page carries it; never clear it on a Load More.
          if (data.lifetime) setLifetime(data.lifetime);
          /*
           * THE THIRD OUTCOME, NAMED BY THE ROUTE.
           *
           * `lifetimeStatus` is 'ok', 'unavailable' or 'paged'; only a first
           * page is ever allowed to decide, because 'paged' is not a verdict
           * about anything. A route that predates the field (a rollout in
           * flight) sends neither, and then the presence of `lifetime` is the
           * only evidence there is - absent, on a first page, it is UNKNOWN,
           * which is what the panel will say. Never a silent skeleton.
           */
          if (offset === 0) {
            setStatsRead(data.lifetimeStatus === 'ok' || data.lifetime ? 'ok' : 'unavailable');
          }
          if (offset === 0) setWalletSummary(data.summary ?? null);
          /* Same first-page rule as the summary, and the same honesty: a
             missing or unreadable breakdown lands as null, never as {}. */
          if (offset === 0) setFlow(data.flow ?? null);

          if (offset === 0) {
            // Merge the fresh first page into any already-loaded pages so
            // a background refresh doesn't snap a long list back to 50 rows
            setTransactions((prev) => {
              if (prev.length <= txns.length) return txns;
              const seen = new Set(txns.map((t) => t.id));
              return [...txns, ...prev.filter((t) => !seen.has(t.id))];
            });
          } else {
            // ENH-3: Append for "Load More": dedupe by id since the offset
            // drifts when new transactions arrive between page fetches
            setTransactions((prev) => {
              const seen = new Set(prev.map((t) => t.id));
              return [...prev, ...txns.filter((t) => !seen.has(t.id))];
            });
          }
          if (balanceRead) {
            setBalance(bal);
            setVipExpirationDate(data.vip_expiration_date || null);
            setIsVipStatus(data.is_vip || false);
            setVipTier(data.vip_tier || null);
          }
          setTotal(tot);
          /* ── PERF-2: Cache first page for instant re-opens ──
             Only the unfiltered first page: a cached page of "Refunds" would be
             restored on the next open under whatever tab was then selected. */
          if (offset === 0 && filterRef.current === 'all' && balanceRead) {
            setCachedTransactions(
              user.id,
              txns,
              bal,
              tot,
              data.vip_expiration_date || null,
              data.is_vip || false,
              data.vip_tier || null
            );
          }
        } else {
          throw new Error(`Server error ${res.status}`);
        }
      } catch (err) {
        console.warn('Failed to load transactions:', err);
        /*
         * A FAILED REFRESH MUST NOT ERASE WHAT IS ON SCREEN.
         *
         * This read `if (offset === 0) setError(...)`, and the render checks
         * `error` before anything else - so one dropped request on a flaky
         * connection replaced fifty rendered transactions with an error panel.
         * `fetchTransactions(0)` is also the BACKGROUND refresh path (after a
         * cache hit, and on every balance event), so the failure the player
         * saw was usually not one they had asked for.
         *
         * The error panel is for the case where there is nothing else to show.
         * With rows on screen the read simply did not refresh, which is not
         * worth destroying the ledger over.
         */
        if (offset === 0 && rowCountRef.current === 0) {
          setError('Failed to load transactions. Please try again.');
        }
      } finally {
        fetchInFlightRef.current = false;
        setLoading(false);
        setLoadingMore(false);
        /*
         * THE SKELETON TERMINATES ON EVERY PATH, NOT JUST THE HAPPY ONE.
         *
         * A first-page read can end without an answer in more ways than a
         * failed stats query: no signed-in user, no session, a thrown fetch,
         * a non-ok response. Every one of those returns or throws before the
         * success branch above sets a verdict, and each of them used to leave
         * the Stats panel animating for ever because `!stats` was the only
         * gate it had. Here the read has demonstrably SETTLED, so a still
         * 'pending' panel is an outcome nobody could tell - which is its own
         * state and says so (10.86 rule 1).
         *
         * A response dropped because the tab changed is NOT settled: the
         * block below re-runs the fetch, so it stays pending rather than
         * flashing a refusal the player never had a reason to see.
         */
        if (offset === 0 && !pendingRefetchRef.current) {
          setStatsRead((prev) => (prev === 'pending' ? 'unavailable' : prev));
        }
        // A balance-changing event arrived while this fetch was in flight :
        // run one more first-page fetch so the newest mutation isn't missed.
        if (pendingRefetchRef.current) {
          pendingRefetchRef.current = false;
          deferredFetchRef.current = setTimeout(() => {
            deferredFetchRef.current = null;
            fetchTransactions(0);
          }, 0);
        }
      }
    },
    [getSession]
  );

  // ── BALANCE-AUTHORITY: coalesced server refresh ──
  // Balance-change events tell us the balance CHANGED, not what it changed TO.
  // Instead of client-side arithmetic or a stale localStorage read, re-read the
  // authoritative balance from /api/store/diamond-transactions. If a fetch is
  // already in flight, flag a follow-up rather than silently dropping the update.
  const refreshBalanceFromServer = useCallback(() => {
    if (fetchInFlightRef.current) {
      pendingRefetchRef.current = true;
      return;
    }
    fetchTransactions(0);
  }, [fetchTransactions]);

  // ── Cleanup: clear timers if the component unmounts while the modal is open
  //    (route change) so the interval doesn't keep firing setState ──
  useEffect(
    () => () => {
      if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
      if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
      // The receipt-copy reset was neither stored nor cleared before.
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      /* And the deferred refetch: it fired `fetchTransactions(0)` on a zero
         timer, so navigating away in that instant sent a request for a
         component that no longer exists. */
      if (deferredFetchRef.current) clearTimeout(deferredFetchRef.current);
    },
    []
  );

  /* Mirror the rendered row count into the ref the fetch's error path reads.
     Done in one effect rather than beside all four setTransactions call sites,
     so the two cannot drift apart. It holds what the last render showed, which
     is exactly the question "is there anything on screen to protect". */
  useEffect(() => {
    rowCountRef.current = transactions.length;
  }, [transactions]);

  // ── ENH-D: Keyboard accessibility: Escape to close ──
  /* ESCAPE BACKS OUT ONE LAYER, NOT ALL OF THEM (2026-09-13). With the
     Confirm Transfer dialog or a gate popup open, Escape used to close the
     whole wallet - so a keyboard user backing out of "Send 500 Diamonds?"
     lost the modal, the recipient and the amount together. The innermost
     surface is what Escape dismisses; the wallet closes on the next press. */
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (popupData) {
        setPopupData(null);
        return;
      }
      if (confirmTransfer) {
        setConfirmTransfer(null);
        return;
      }
      if (showHelp) {
        setShowHelp(false);
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, popupData, confirmTransfer, showHelp]);

  // ── ENH-F: Persist filter selection ──
  const handleFilterChange = useCallback(
    (value) => {
      setFilter(value);
      /* Selecting a tab is now a new QUERY, not a sieve over what is loaded.
           The rows on screen belong to the old tab, so they are cleared and
           page one of the new tab is fetched - otherwise "Refunds" would show
           whichever refunds happened to be among the last tab's rows, which is
           the defect this whole change exists to remove. */
      filterRef.current = value;
      setTransactions([]);
      setTotal(0);
      fetchTransactions(0);
      try {
        localStorage.setItem(FILTER_CACHE_KEY, value);
      } catch (_) {
        console.warn('[App] Handled exception:', _?.message || _);
      }
    },
    [fetchTransactions]
  );

  // ── ENH-E: Pull-to-refresh on mobile ──
  const handleTouchStart = useCallback((e) => {
    if (scrollContainerRef.current?.scrollTop === 0) {
      touchStartY.current = e.touches[0].clientY;
    } else {
      touchStartY.current = 0;
    }
  }, []);

  const handleTouchMove = useCallback((e) => {
    if (!touchStartY.current) return;
    const delta = e.touches[0].clientY - touchStartY.current;
    if (delta > 0 && delta < 120) {
      setPullDistance(delta);
    }
  }, []);

  const handleTouchEnd = useCallback(async () => {
    /* A pull is honoured even if a background refresh is running. It used to
       read `&& !fetchInFlightRef.current`, so pulling during one of this
       component's several automatic refreshes did nothing at all - the banner
       just vanished with no "Refreshing..." and no result, which reads as a
       broken gesture. The fetch now defers itself rather than being dropped. */
    if (pullDistance > 60) {
      setIsRefreshing(true);
      await fetchTransactions();
      setIsRefreshing(false);
    }
    setPullDistance(0);
    touchStartY.current = 0;
  }, [pullDistance, fetchTransactions]);

  /* iOS fires `touchcancel` with NO `touchend` when the system takes the
     gesture - an incoming call, the app switcher, an edge swipe. Without this
     the pull banner stayed wedged open at the top of the list, with its
     padding, until the player happened to touch the screen again. */
  const handleTouchCancel = useCallback(() => {
    setPullDistance(0);
    touchStartY.current = 0;
  }, []);

  // H7: the friends are read when something is typed in the search bar, never
  // when the Send panel opens (owner, 2027-01-01). Once per opening; a failed
  // read is asked again on the next letter.
  const fetchFriends = useCallback(async () => {
    if (friendsRequestedRef.current) return;
    friendsRequestedRef.current = true;
    let loaded = false;
    setFriendsLoading(true);
    try {
      const session = getSession();
      if (!session?.access_token) return;
      const res = await fetch('/api/friends?action=list', {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setTransferFriends(data.data?.friends || []);
        loaded = true;
      }
    } catch (_) {
      console.warn('[App] Handled exception:', _?.message || _);
    } finally {
      // ── BUG-FIX: Always clear loading state, even on early returns ──
      setFriendsLoading(false);
      if (!loaded) friendsRequestedRef.current = false;
    }
  }, [getSession]);

  // ── H7: Send diamonds to friend ──
  const handleTransfer = useCallback(async () => {
    // Double-submit guard: the ref is set synchronously before the POST,
    // closing the window where a second click lands before React re-renders
    if (transferLoading || transferInFlightRef.current) return;
    // #5 FIX: When invoked from the Confirm button, send the exact values
    // shown in the dialog: NOT the live input, which may have been edited
    // after the dialog opened
    const recipient = confirmTransfer ? confirmTransfer.recipient : transferRecipient;
    if (!recipient || (!confirmTransfer && !transferAmount)) return;
    // Digits only: "1e3" used to pass the whole-number check and send 1.
    const typedAmount = String(transferAmount).trim();
    const amount = confirmTransfer
      ? confirmTransfer.amount
      : /^\d+$/.test(typedAmount)
        ? Number(typedAmount)
        : NaN;
    if (!Number.isSafeInteger(amount) || amount < 1) {
      setTransferError('Enter A Whole Number Of Diamonds');
      return;
    }
    if (amount > (balance ?? 0)) {
      setTransferError('Insufficient diamond balance');
      return;
    }
    /* The server refuses purchased diamonds still inside the refund window
       (insufficient_transferable_diamonds). Say so here, in the player's own
       terms, before the round trip. Only when the figure was read. */
    if (walletSummary && amount > walletSummary.sendable) {
      setTransferError(
        `Only ${walletSummary.sendable.toLocaleString()} Diamonds Can Be Sent Right Now. ${walletSummary.collateral.toLocaleString()} Bought Recently Are Held Until The Refund Window Closes.`
      );
      return;
    }
    // #5: Show confirmation dialog first
    if (!confirmTransfer) {
      setConfirmTransfer({ amount, recipient });
      return;
    }
    setConfirmTransfer(null);
    transferInFlightRef.current = true;
    setTransferLoading(true);
    setTransferError('');
    setTransferSuccess('');
    try {
      const session = getSession();
      if (!session?.access_token) {
        setTransferError('Session expired. Please sign in again.');
        return;
      }
      const currentUser = getAuthUser();
      if (!currentUser?.id) {
        setTransferError('Session Expired. Please Sign In Again.');
        return;
      }
      const transferIntent = {
        scope: 'diamond-transfer',
        userId: currentUser.id,
        paymentMethod: 'diamonds',
        intent: {
          recipientId: recipient.id,
          amount,
        },
      };
      // Keep the same identity through timeouts, connection loss, and
      // uncertain responses. Only an authoritative success or refusal retires it.
      const transferRequestId = getOrCreateCommerceRequestId(transferIntent);
      const res = await boundedCommerceFetch('/api/store/diamond-transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          'X-Idempotency-Key': transferRequestId,
        },
        body: JSON.stringify({
          recipientId: recipient.id,
          amount,
        }),
      });
      let data;
      try {
        data = await res.json();
      } catch (_) {
        // Non-JSON error page (e.g. 502 HTML): show a clean message
        data = { error: `Server error ${res.status}. Please try again.` };
      }
      if (data.success) {
        clearCommerceRequestId({ ...transferIntent, expectedRequestId: transferRequestId });
        const tierLabel = data.tier === 'vip' ? ' (VIP Friend)' : '';
        const successMsg = `Sent ${amount} Diamonds To ${recipient.display_name || recipient.username}${tierLabel}!`;
        setTransferSuccess(successMsg);
        // P2-1: StoreToast for premium notification
        showStoreToast(
          'success',
          'Diamond Transfer Completed.' +
            (data.dailyRemaining != null ? ` ${data.dailyRemaining} diamonds remaining today.` : '')
        );
        setTransferAmount('');
        // P2-3 + R8-I2: Save and persist recent recipients
        setRecentRecipients((prev) => {
          const filtered = prev.filter((r) => r.id !== recipient.id);
          const updated = [
            { ...recipient, lastAmount: amount, lastSent: Date.now() },
            ...filtered,
          ].slice(0, 5);
          persistRecipients(updated);
          return updated;
        });
        // P2-4: Update daily limit info.
        // NOTE: /api/store/diamond-transfer currently returns only
        // { success, transferred, newBalance, tier, graduated, recipientName },
        // so these fields are absent and the progress bar below stays hidden
        // (by design: no empty panel is rendered). The guards are kept so the
        // panel lights up automatically if the API starts returning them.
        // `limit > 0` is required because the bar divides by it.
        const dailySent = Number(data.dailySent);
        const dailyLimit = Number(data.dailyLimit);
        if (
          data.dailySent != null &&
          data.dailyLimit != null &&
          Number.isFinite(dailySent) &&
          Number.isFinite(dailyLimit) &&
          dailyLimit > 0
        ) {
          setDailyLimitInfo({ sent: dailySent, limit: dailyLimit, tier: data.tier });
        }
        setTransferRecipient(null);
        const senderUid = getAuthUser()?.id || null;
        const authoritativeSenderBalance = Number.isFinite(Number(data.newBalance))
          ? Number(data.newBalance)
          : null;
        if (senderUid) {
          broadcastSync(
            'smarter_poker_diamond_sync',
            createWalletSyncEnvelope({
              userId: senderUid,
              balance: authoritativeSenderBalance,
              action: 'diamond_transfer',
              tabId: BROADCAST_TAB_ID,
            })
          );
        }
        refreshBalanceFromServer();
        window.dispatchEvent(
          new CustomEvent('diamond-balance-refresh', {
            detail: { source: 'diamond-transfer', userId: senderUid },
          })
        );
        // #7: Recipient notification event (other components can listen)
        window.dispatchEvent(
          new CustomEvent('diamond-gift-sent', {
            detail: {
              recipientId: recipient.id,
              recipientName: data.recipientName || recipient.display_name,
              amount,
            },
          })
        );
        // P2-5: Sparkle animation on success
        showConfettiAnimation();
        if (successTimeoutRef.current) clearTimeout(successTimeoutRef.current);
        successTimeoutRef.current = setTimeout(() => setTransferSuccess(''), 4000);
      } else {
        if (data.idempotencyTerminal === true) {
          clearCommerceRequestId({ ...transferIntent, expectedRequestId: transferRequestId });
        }
        const errMsg = data.error || 'Transfer failed';
        if (data?.gateType) {
          setPopupData(data);
          setTransferError('');
        } else {
          // R8-I3: Parse rate-limit error and start countdown
          const rateLimit = parseRateLimitError(errMsg);
          if (rateLimit?.type === 'cooldown' && rateLimit.seconds > 0) {
            setCooldownSeconds(rateLimit.seconds);
            if (cooldownTimerRef.current) clearInterval(cooldownTimerRef.current);
            cooldownTimerRef.current = setInterval(() => {
              /* A STATE UPDATER IS NOT A PLACE FOR SIDE EFFECTS.
                 This block used to clearInterval, null a ref and call
                 setTransferError from INSIDE the updater. React StrictMode
                 double-invokes updaters in development, so all three ran twice;
                 they happen to be idempotent, so nothing broke, but the next
                 effect added there would not be. The decision is made in the
                 updater; the effects are done outside it. */
              let expired = false;
              setCooldownSeconds((prev) => {
                if (prev <= 1) {
                  expired = true;
                  return 0;
                }
                return prev - 1;
              });
              if (expired) {
                clearInterval(cooldownTimerRef.current);
                cooldownTimerRef.current = null;
                // Clear the stale "Cooldown: Xs remaining" text
                // so the error box doesn't linger after expiry
                setTransferError('');
              }
            }, 1000);
            setTransferError(`Cooldown: ${rateLimit.seconds}s remaining`);
          } else if (rateLimit?.type === 'daily_limit') {
            setTransferError('Daily transfer limit reached. Try again tomorrow.');
          } else if (rateLimit?.type === 'friend_limit') {
            setTransferError('Per-friend transfer limit reached. Wait 5 minutes.');
          } else {
            setTransferError(errMsg);
          }
          showStoreToast('error', errMsg);
        }
      }
    } catch (err) {
      setTransferError(err.message || 'Transfer failed');
    } finally {
      transferInFlightRef.current = false;
      setTransferLoading(false);
    }
  }, [
    transferRecipient,
    transferAmount,
    balance,
    getSession,
    fetchTransactions,
    confirmTransfer,
    transferLoading,
    refreshBalanceFromServer,
  ]);

  const prevWalletSubViewRef = useRef(`${filter}|0|0`);
  useEffect(() => {
    const nextKey = `${filter}|${showTransfer ? 1 : 0}|${showStats ? 1 : 0}`;
    if (prevWalletSubViewRef.current !== nextKey) {
      prevWalletSubViewRef.current = nextKey;
      setSearchQuery('');
      setFriendSearch('');
    }
  }, [filter, showTransfer, showStats]);

  useEffect(() => {
    if (!isOpen) {
      // Reset state when closing so next open starts fresh
      setSearchQuery('');
      setExpandedTxId(null);
      setShowHelp(false);
      setShowStats(false);
      setPullDistance(0);
      setShowTransfer(false);
      setTransferError('');
      setTransferSuccess('');
      setFriendSearch('');
      setConfirmTransfer(null);
      setDailyLimitInfo(null);
      setPopupData(null);
      /* THREE THAT WERE LEFT BEHIND.
         `transferRecipient` and `transferAmount` survived a close, so reopening
         the Send panel found it armed with the previous recipient and a
         pre-filled amount - one tap from re-sending. `error` survived too, so a
         failed load left the error panel showing on the next open until a fetch
         replaced it. */
      setTransferRecipient(null);
      setTransferAmount('');
      setError(null);
      // R8-I3: Clear cooldown timer
      setCooldownSeconds(0);
      if (cooldownTimerRef.current) {
        clearInterval(cooldownTimerRef.current);
        cooldownTimerRef.current = null;
      }
      if (successTimeoutRef.current) {
        clearTimeout(successTimeoutRef.current);
        successTimeoutRef.current = null;
      }
      return;
    }

    /* ── PERF-2: Show cached data immediately, then refresh in background ──
       Only ever the CURRENT user's cache, and only under the unfiltered tab -
       the cached page is page one of "all", so restoring it under "Refunds"
       would show non-refunds beneath a Refunds heading. */
    const cached = filterRef.current === 'all' ? getCachedTransactions(getAuthUser()?.id) : null;
    if (cached) {
      setTransactions(cached.transactions);
      /*
       * BALANCE-AUTHORITY, and this line used to break it.
       *
       * It read `cached.balance ?? getCachedBalance()` and assigned
       * unconditionally - so reopening the wallet inside the 60s TTL after
       * spending diamonds elsewhere rolled the figure BACKWARDS to the
       * pre-spend number before the refetch corrected it. The prop sync has
       * already put the live header value in `balance` by this point, so a
       * cached number may only fill a gap, never overwrite.
       */
      setBalance((prev) =>
        prev === null || prev === undefined ? (cached.balance ?? getCachedBalance()) : prev
      );
      setTotal(cached.total);
      if (cached.vip_expiration_date) setVipExpirationDate(cached.vip_expiration_date);
      setIsVipStatus(cached.is_vip || false);
      setVipTier(cached.vip_tier || null);
      setLoading(false);
      // Still refresh in background for freshness
      fetchTransactions();
    } else {
      // ── PERF-4: At least show the cached balance while loading ──
      // BALANCE-AUTHORITY: only as a placeholder when we have nothing :
      // never let the header cache clobber a value we already got from
      // the server (or from the initialBalance prop).
      setBalance((prev) => (prev === null || prev === undefined ? getCachedBalance() : prev));
      fetchTransactions();
    }
  }, [isOpen, fetchTransactions]);

  // ── BUG-1 FIX: Client-side filter + ENH-2: search + R8-I4: date range ──
  const filteredTx = useMemo(() => {
    let result = transactions;

    // R8-I4: Apply date range filter
    if (dateRange !== 'all') {
      const now = new Date();
      const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
      const days = daysMap[dateRange] || 0;
      if (days > 0) {
        const cutoff = new Date(now);
        cutoff.setDate(cutoff.getDate() - days);
        result = result.filter((tx) => new Date(tx.created_at) >= cutoff);
      }
    }

    /*
     * The type filter is applied by the SERVER now (the request carries
     * `filter`), so what arrives is already the right set. This pass is
     * kept as a sieve using the SAME shared predicate, for the one case
     * where the two can differ: a cached first page rendered before the
     * refetch for a newly-selected tab has landed.
     */
    if (filter !== 'all') {
      result = result.filter((tx) => matchesFilter(tx, filter));
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((tx) => {
        const txType = tx.transaction_type || tx.type;
        const config = txConfigFor(txType);
        return (
          config.label.toLowerCase().includes(q) ||
          (tx.player_line || '').toLowerCase().includes(q) ||
          String(tx.amount).includes(q)
        );
      });
    }

    return result;
  }, [transactions, filter, searchQuery, dateRange]);

  /*
   * ── H2: Filter badge counts ── THESE COME FROM THE SERVER.
   *
   * They used to be counted here, over `transactions` - the rows currently
   * LOADED. Measured on production 2026-09-05, a 416-row wallet rendered
   * All (50), Refunds (31), Earned (48 by sign, 15 by the old allowlist),
   * Spent (2), Gifts (0), Purchases (0). The ledger actually held 416, 246,
   * 390, 25, 18 and 11. Every badge was a fact about the first page wearing
   * the costume of a fact about the account - and Gifts and Purchases told a
   * player with 18 gifts and 11 purchases that they had none.
   *
   * A count of a page cannot be repaired by counting the page more carefully.
   * `/api/store/diamond-transactions` counts each tab over the whole ledger.
   * `null` means that count failed; the badge then shows no number rather
   * than a wrong one.
   */
  const filterCounts = serverCounts;

  /*
   * What the caption strip says, from THIS viewer's tier.
   *
   * The artwork's baked-in line promised "30 Days" to everybody. A Lifetime
   * VIP read that as an expiry they do not have, and a player with no VIP at
   * all read it as a benefit they had not bought. Every branch below is a
   * statement that is true for the person looking at it.
   */
  const vipCaption = useMemo(() => {
    if (vipTier === 'lifetime' || vipTier === 'founder') {
      return 'Never Expires';
    }
    if (isVipStatus && vipExpirationDate) {
      const days = Math.ceil((new Date(vipExpirationDate) - new Date()) / 86400000);
      if (days > 1)
        return `Your VIP Membership Unlocks All Premium Features For ${days} More Days.`;
      if (days === 1) return 'Your VIP Membership Unlocks All Premium Features For One More Day.';
      return 'Your VIP Membership Has Expired. Renew To Restore Premium Features.';
    }
    if (isVipStatus) return 'Your VIP Membership Unlocks All Premium Features.';
    return 'VIP Unlocks All Premium Features.';
  }, [vipTier, isVipStatus, vipExpirationDate]);

  // ── ENH-1: Group filtered transactions by date ──
  const groupedTx = useMemo(() => {
    const groups = [];
    let currentGroup = null;

    filteredTx.forEach((tx) => {
      const group = getDateGroup(tx.created_at);
      if (group !== currentGroup) {
        groups.push({ type: 'header', label: group });
        currentGroup = group;
      }
      groups.push({ type: 'tx', data: tx });
    });

    return groups;
  }, [filteredTx]);

  // ── ENH-3: Can load more? ──
  const canLoadMore = transactions.length < total;

  /* One definition of "close to the daily cap", read by both the remaining
     figure and the bar. They each computed it separately before, so a change to
     one threshold would have left the number warning while the bar did not. */
  const nearDailyCap = !!dailyLimitInfo && dailyLimitInfo.sent >= dailyLimitInfo.limit * 0.8;

  /*
   * ── ENH-G: Transaction analytics ── LIFETIME FIGURES COME FROM THE SERVER.
   *
   * This block used to open `if (!transactions.length) return null` and then
   * sum `transactions` - the LOADED rows - under the headline "Total Earned".
   * Its own comment said "computed from loaded transactions". On a 416-row
   * wallet displaying 50, that lifetime headline was built from 12% of the
   * ledger, and it moved every time the player pressed Load More.
   *
   * `lifetime.earned` / `.spent` are summed IN SQL over the whole ledger by
   * /api/store/diamond-transactions (`fn_diamond_lifetime_totals`, the same
   * RPC the Club Arena wallet reads, so one ledger cannot report two
   * lifetimes); `lifetime.exact` says the SQL sum answered.
   *
   * PHASE 7, 2026-09-29: THE SOURCE AND GIFT BREAKDOWNS ARE SQL TOO.
   * Until today the headline came from SQL while the bars, the donut and
   * the gift plates directly beneath it were `Object.entries` over
   * `lifetime.bySource` / `.recipients` - reductions the API had made over
   * its 5,000 most recent rows. Two halves of ONE panel, computed from two
   * different populations: exact above, windowed below, guaranteed to
   * disagree the moment a ledger outgrew the page. They now read `flow`,
   * which `fn_diamond_flow_by_kind` sums over the WHOLE ledger per bucket.
   * The client reduce is GONE, not kept as a second path beside it: a second
   * path here is precisely the silent partial sum 10.86 forbids.
   *
   * What is still windowed, and is labelled as such on screen when the
   * window did not cover the ledger: "This Week" (the RPC reports lifetime
   * and last 30 days, never 7 - so `lifetime.weekExact` PROVES whether the
   * window reached past the week boundary), the calendar month-on-month
   * comparison, and Top Recipients (no per-recipient SQL exists; the names
   * are parsed out of the description text).
   *
   * `null` means nothing could be computed and the panel says so.
   */
  const stats = useMemo(() => {
    if (!lifetime) return null;
    const totalEarned = lifetime.earned || 0;
    const totalSpent = lifetime.spent || 0;
    const weekEarned = lifetime.weekEarned || 0;
    const weekSpent = lifetime.weekSpent || 0;

    /*
     * SOURCES ARE CREDITS AND SPENDING IS DEBITS (2026-10-17). This list used
     * to merge earned and spent buckets by label, so "Top Sources" named
     * Store Items And Perks and Gifts To Friends - places diamonds WENT - and
     * the donut built from it totalled 959,253 for a player who had earned
     * 719,606 and spent 260,869: neither figure, because it was the top five
     * of both sides added together. Each side now reads its own buckets over
     * the whole ledger. `flow === null` is "could not tell".
     */
    const sideTotals = (lines) => {
      const map = {};
      for (const line of lines) map[line.label] = (map[line.label] || 0) + line.lifetime;
      return Object.entries(map)
        .filter(([, amount]) => amount > 0)
        .sort((a, b) => b[1] - a[1]);
    };
    const earnedSide = flow ? sideTotals(flow.earned) : null;
    const spentSide = flow ? sideTotals(flow.spent) : null;

    // Top 5 of each side for the bars.
    const topSources = earnedSide ? earnedSide.slice(0, 5) : null;
    const topSpending = spentSide ? spentSide.slice(0, 5) : null;

    /* P2-2: Transfer analytics, now over the whole ledger. The two gift
       buckets are the RPC's own, so a player who gifted before the window
       begins is no longer told they have never gifted. `giftCount` keeps
       its old meaning: gifts SENT, which is what the plate is beside. */
    const giftLine = (lines, bucket) => lines.find((l) => l.bucket === bucket) || null;
    const sentLine = flow ? giftLine(flow.spent, 'gifts_sent') : null;
    const receivedLine = flow ? giftLine(flow.earned, 'gifts_received') : null;
    const giftsSent = sentLine ? sentLine.lifetime : null;
    const giftsReceived = receivedLine ? receivedLine.lifetime : null;
    const giftCount = sentLine ? sentLine.lifetimeCount : null;
    /* Recipient NAMES have no SQL behind them - they are parsed out of the
       description - so this one list stays windowed, and says so when the
       window was short. */
    const topRecipients = Object.entries(lifetime.recipients || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    /* R8-I5: Monthly summary. Computed in the BROWSER it compared "this
       month" against "last month" using only the rows loaded, so a month
       that had scrolled off read as zero. It moved to the server's pass and
       is exact for any ledger inside the window; `lifetime.truncated` is
       what says the window was full, and the panel prints that. Calendar
       months are not the RPC's last-30-days, so this cannot simply read
       `flow`. */
    const thisMonthEarned = lifetime.thisMonthEarned || 0;
    const thisMonthSpent = lifetime.thisMonthSpent || 0;
    const lastMonthEarned = lifetime.lastMonthEarned || 0;
    const lastMonthSpent = lifetime.lastMonthSpent || 0;
    const monthlyTrend = {
      thisMonthEarned,
      thisMonthSpent,
      lastMonthEarned,
      lastMonthSpent,
      /* `null` = no prior month to compare against, which is not "Up 0%". */
      earnedChange:
        lastMonthEarned > 0 ? ((thisMonthEarned - lastMonthEarned) / lastMonthEarned) * 100 : null,
      spentChange:
        lastMonthSpent > 0 ? ((thisMonthSpent - lastMonthSpent) / lastMonthSpent) * 100 : null,
    };

    /* R8-I6: Donut chart data: EVERY earned bucket, so the ring is the whole
       of Total Earned and its slices add up to the figure above it. `null`
       when the breakdown could not be read: no donut, not an empty one. */
    const donutData = earnedSide
      ? earnedSide.map(([name, amount], i) => ({
          label: name,
          value: amount,
          color: MARKETPLACE_ANALYTICS_COLORS[i % MARKETPLACE_ANALYTICS_COLORS.length],
        }))
      : null;

    return {
      totalEarned,
      totalSpent,
      weekEarned,
      weekSpent,
      /* false = the week figures could not be proved to cover the whole
         week, and the plate says so instead of implying they do. */
      weekExact: lifetime.weekExact !== false,
      /* null = the whole-ledger breakdown could not be read. Distinct from
         an empty list, which means a ledger with nothing in it. */
      topSources,
      topSpending,
      /* true when the windowed sections below the SQL ones are short. */
      windowed: lifetime.truncated === true,
      giftsSent,
      giftsReceived,
      giftCount,
      topRecipients,
      monthlyTrend,
      donutData,
    };
  }, [lifetime, flow]);

  if (!isOpen) return null;

  return (
    <>
      <CapHitPopup open={!!popupData} data={popupData} onClose={() => setPopupData(null)} />
      {/* Backdrop */}
      <div onClick={onClose} className={styles.backdrop} />

      {/* Modal: Full Screen */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Diamond Wallet"
        className={`${styles.preserveIdentityScope} ${styles.wallet} ${styles.dialog}`}
      >
        {/* Scrollable Modal Content */}
        <div
          ref={scrollContainerRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className={styles.scrollBody}
        >
          <section className={styles.art} aria-label="Wallet Overview">
            <img className={styles.artImage} src="/images/diamond-wallet-sapphire.webp" alt="" />
            <button type="button" className={`${styles.help} sd-header-help`} data-focus-custom=""
              aria-label="Diamond Wallet Help" aria-expanded={showHelp} onClick={() => setShowHelp((open) => !open)}>
              <img src={SD_HEADER_HELP_ICON} alt="" />
            </button>
            <button type="button" onClick={onClose} aria-label="Close" className={styles.closeBtn}>
              <WalletMark name="close" size={26} />
            </button>
            <h2 className={styles.title}>Diamond<br />Wallet</h2>
            <div className={styles.artLabel}>Available Diamonds</div>
            <div className={styles.artFigure}>{balance == null ? '…' : animatedBalance.toLocaleString()}</div>
            <div className={styles.actions}>
              <button
                type="button"
                className={`${styles.artHitbox} ${styles.artHitboxBuy}`}
                onClick={() => {
                  onClose();
                  onBuyClick?.();
                }}
              >
                <WalletMark name="buy" /> Buy Diamonds
              </button>

              <button
                type="button"
                className={`${styles.artHitbox} ${styles.artHitboxSend}`}
                aria-expanded={showTransfer}
                onClick={() => {
                  setShowTransfer((value) => !value);
                  friendsRequestedRef.current = false;
                  setTransferFriends(null);
                }}
              >
                <WalletMark name="send" /> Send<span className={styles.srOnly}> Diamonds To A Friend</span>
              </button>

            </div>
          </section>
          {showHelp && (
            <section className={styles.helpPanel} aria-label="Using Your Wallet">
              <strong>Using Your Wallet</strong>
              <p>Buy Diamonds Opens The Store. To Send Diamonds, Choose A Friend And An Amount, Then Review Before Confirming.</p>
              <p>Search Checks Loaded Transactions. Filter By Date Or Type. Select A Row To View Or Copy A Receipt. Stats Shows Lifetime Activity.</p>
            </section>
          )}
          <div className={styles.membership}>
            <img alt="" src="/images/wallet-crown.png" width="48" height="44" />
            <div className={styles.vipStatus}>
              {(() => {
                let daysLeftText = '--';
                let isVipActive = isVipStatus;

                /*
                 * A LIFETIME TIER OUTRANKS ANY DATE ON THE ROW.
                 *
                 * This used to test `vipExpirationDate` FIRST and
                 * only reach the lifetime branch when that column
                 * was null. 692 of the 1,021 lifetime members carry
                 * a future `vip_expires_at` anyway - measured on
                 * production 2026-09-05 - so two thirds of the
                 * people who bought a membership that never expires
                 * were shown "Expires: N Days" counting down.
                 *
                 * The tier is the fact about what was bought; the
                 * date is a leftover from how it was granted.
                 */
                if (vipTier === 'lifetime' || vipTier === 'founder') {
                  daysLeftText = 'Lifetime VIP';
                  isVipActive = true;
                } else if (vipExpirationDate) {
                  const diff = new Date(vipExpirationDate).getTime() - new Date().getTime();
                  if (diff > 0) {
                    daysLeftText = `Expires: ${Math.ceil(diff / (1000 * 60 * 60 * 24))} Days`;
                    isVipActive = true;
                  } else {
                    daysLeftText = 'Inactive';
                    isVipActive = false;
                  }
                } else if (isVipStatus) {
                  daysLeftText = 'Active VIP';
                } else {
                  daysLeftText = 'Inactive';
                }

                return (
                  <div className={`${styles.artLabel} ${isVipActive ? '' : styles.artLabelDim}`}>
                    {daysLeftText}
                  </div>
                );
              })()}
              <div className={styles.artCaption} aria-live="polite">
                {vipCaption}
              </div>
            </div>
            <a className={styles.passportEntry} href="/hub/daily-rewards?from=wallet">
              World Hub Passport <WalletMark name="next" />
            </a>
          </div>

          {/* H7: Diamond Transfer Panel: Type-to-search UX */}
          {/* One definition of "close to the cap", so the figure and the bar
              cannot disagree about whether to warn. */}
          {showTransfer && (
            <div className={styles.sendPanel}>
              <div className={styles.sendTitle}>Send Diamonds To A Friend</div>
              {/* Anti-abuse info */}
              <div className={styles.sendRules}>
                Send Available Diamonds To An Accepted Friend. Current Sending Limits Apply.
                <br />
                Game Custody And Purchased Refund Collateral Stay Protected.
              </div>
              {/* P2-4: Daily limit progress bar */}
              {dailyLimitInfo && (
                <div className={styles.sendMeter}>
                  <div className={styles.sendMeterRow}>
                    <span>
                      Today: {dailyLimitInfo.sent.toLocaleString()} /{' '}
                      {dailyLimitInfo.limit.toLocaleString()}
                    </span>
                    <span
                      className={`${styles.sendMeterLeft} ${nearDailyCap ? styles.sendMeterLeftLow : ''}`}
                    >
                      {(dailyLimitInfo.limit - dailyLimitInfo.sent).toLocaleString()} Remaining
                    </span>
                  </div>
                  <div
                    className={styles.sendMeterTrack}
                    role="progressbar"
                    aria-label="Diamonds Sent Today"
                    aria-valuemin={0}
                    aria-valuemax={dailyLimitInfo.limit}
                    aria-valuenow={dailyLimitInfo.sent}
                  >
                    <div
                      className={`${styles.sendMeterFill} ${nearDailyCap ? styles.sendMeterFillLow : ''}`}
                      style={{
                        width: `${Math.min((dailyLimitInfo.sent / dailyLimitInfo.limit) * 100, 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
              {/* Friend search + Amount: side by side on larger screens, stacked on mobile */}
              <div className={styles.sendForm}>
                {/* Friend type-to-search input with autocomplete dropdown */}
                <div className={styles.sendRecipient}>
                  <div className={styles.sendFieldLabel}>Recipient</div>
                  {transferRecipient ? (
                    /* Selected friend display */
                    <div className={styles.sendChosen}>
                      {transferRecipient.avatar_url && (
                        <img
                          src={transferRecipient.avatar_url}
                          alt=""
                          className={styles.sendChosenAvatar}
                        />
                      )}
                      <span
                        data-user-content="true"
                        data-preserve-case="true"
                        className={styles.sendChosenName}
                      >
                        {transferRecipient.display_name || transferRecipient.username}
                      </span>
                      {transferRecipient.is_vip && <span className={styles.vipMark}>VIP</span>}
                      <button
                        type="button"
                        aria-label="Choose A Different Friend"
                        onClick={() => {
                          setTransferRecipient(null);
                          setFriendSearch('');
                          setTransferAmount('');
                          setConfirmTransfer(null);
                        }}
                        className={styles.sendClear}
                      >
                        Clear
                      </button>
                    </div>
                  ) : (
                    /* Search input */
                    <>
                      {/* R8-I2: Recent recipients: one-tap re-send chips */}
                      {recentRecipients.length > 0 && (
                        <div className={styles.sendRecent}>
                          {recentRecipients.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                setTransferRecipient(r);
                                setFriendSearch('');
                              }}
                              className={styles.sendRecentChip}
                            >
                              <span data-user-content="true" data-preserve-case="true">
                                {r.display_name || r.username}
                              </span>
                              {r.lastAmount != null && (
                                <span className={styles.sendRecentAmount}>{r.lastAmount}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className={styles.sendField}>
                        <input
                          data-preserve-case="true"
                          type="text"
                          value={friendSearch}
                          onChange={(e) => {
                            setFriendSearch(e.target.value);
                            if (e.target.value.trim()) fetchFriends();
                          }}
                          autoComplete="off"
                          spellCheck={false}
                          onKeyDown={(e) => { if (e.key === 'Escape' && (friendSearch)) { e.preventDefault(); e.stopPropagation(); setFriendSearch(''); } }}
                          placeholder="Type 2 Letters To Find A Friend"
                          aria-label="Search Your Friends"
                          autoFocus
                          className={styles.sendInput}
                        />
                        {friendSearch && (
                          <button
                            type="button"
                            aria-label="Clear Search"
                            onClick={() => setFriendSearch('')}
                            className={`${styles.sendClear} ${styles.sendClearSmall}`}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      {/* Autocomplete dropdown: shows after 2 letters typed */}
                      {friendSearchLength(friendSearch) >= FRIEND_SEARCH_MIN && (
                        <div className={styles.sendDropdown}>
                          {friendsLoading ? (
                            <div className={styles.sendDropdownNote}>Finding Friends...</div>
                          ) : transferFriends === null ? (
                            <div className={styles.sendDropdownNote} role="alert">
                              Could Not Load Friends. Keep Typing To Try Again.
                            </div>
                          ) : (
                            (() => {
                              const matches = findFriends(transferFriends, friendSearch);
                              if (matches.length === 0) {
                                return (
                                  <div className={styles.sendDropdownNote}>
                                    No Friend Matches That Name Or Player Number.
                                  </div>
                                );
                              }
                              const rows = matches.slice(0, 10).map((f) => (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() => {
                                    setTransferRecipient(f);
                                    setFriendSearch('');
                                  }}
                                  className={styles.sendMatch}
                                >
                                  <img
                                    src={resolveAvatarDisplay(f.avatar_url, f.display_name || f.username || 'Player')}
                                    alt=""
                                    onError={handleAvatarImageError}
                                    className={styles.sendMatchAvatar}
                                  />
                                  <div className={styles.sendMatchBody}>
                                    <div
                                      data-user-content="true"
                                      data-preserve-case="true"
                                      className={styles.sendMatchName}
                                    >
                                      {f.display_name || f.username}
                                    </div>
                                    {f.display_name && f.username && (
                                      <div
                                        data-user-content="true"
                                        data-preserve-case="true"
                                        className={styles.sendMatchHandle}
                                      >
                                        @{f.username}
                                      </div>
                                    )}
                                    {f.player_number && (
                                      <div className={styles.sendMatchHandle}>
                                        Player #{f.player_number}
                                      </div>
                                    )}
                                  </div>
                                  {f.is_vip && <span className={styles.vipMark}>VIP</span>}
                                </button>
                              ));
                              if (matches.length > rows.length) {
                                rows.push(
                                  <div key="more" className={styles.sendDropdownNote}>
                                    {`Showing ${rows.length} Of ${matches.length.toLocaleString()}. Keep Typing To Narrow It Down.`}
                                  </div>
                                );
                              }
                              return rows;
                            })()
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Amount input: only shown when recipient selected */}
                {transferRecipient && (
                  <div>
                    <div className={styles.sendFieldLabel}>Amount</div>
                    {walletSummary && (
                      <div className={styles.sendHint} role="status">
                        {`Sendable: ${walletSummary.sendable.toLocaleString()} Diamonds`}
                        {walletSummary.collateral > 0
                          ? `. ${walletSummary.collateral.toLocaleString()} Bought Recently Are Held Until The Refund Window Closes.`
                          : ''}
                      </div>
                    )}
                    <div className={styles.sendAmountRow}>
                      <div className={`${styles.sendField} ${styles.sendFieldGrow}`}>
                        <input
                          type="number"
                          min="1"
                          max="2147483647"
                          value={transferAmount}
                          onChange={(e) => setTransferAmount(e.target.value)}
                          placeholder="Enter Diamond Amount..."
                          aria-label="Diamonds To Send"
                          autoFocus
                          className={styles.sendAmountInput}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleTransfer}
                        /* Disabled while the confirm dialog is open: otherwise a second
                           click on Send executes the transfer (confirmTransfer is truthy
                           in handleTransfer) without the user ever pressing Confirm */
                        disabled={
                          transferLoading ||
                          !transferAmount ||
                          cooldownSeconds > 0 ||
                          !!confirmTransfer
                        }
                        className={styles.sendGo}
                      >
                        {transferLoading
                          ? 'Sending...'
                          : cooldownSeconds > 0
                            ? `Wait ${cooldownSeconds}s`
                            : 'Send'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Error / Success feedback */}
              {transferError && (
                <div className={`${styles.sendNote} ${styles.sendNoteError}`} role="alert">
                  {cooldownSeconds > 0
                    ? `Cooldown: ${cooldownSeconds}s Remaining`
                    : marketplaceCopy(transferError)}
                </div>
              )}
              {transferSuccess && (
                <div className={`${styles.sendNote} ${styles.sendNoteOk}`} role="status">
                  <span data-user-content="true" data-preserve-case="true">
                    {transferSuccess}
                  </span>
                </div>
              )}
              {/* #5: Confirmation dialog */}
              {confirmTransfer && (
                <div className={styles.sendConfirm} role="group" aria-label="Confirm Transfer">
                  <div className={styles.sendConfirmTitle}>Confirm Transfer</div>
                  <div className={styles.sendConfirmText}>
                    Send{' '}
                    <strong className={styles.sendConfirmAmount}>
                      {confirmTransfer.amount} Diamonds
                    </strong>{' '}
                    To{' '}
                    <strong
                      data-user-content="true"
                      data-preserve-case="true"
                      className={styles.sendConfirmWho}
                    >
                      {confirmTransfer.recipient?.display_name ||
                        confirmTransfer.recipient?.username}
                    </strong>
                    ? This Cannot Be Undone.
                  </div>
                  <div className={styles.sendConfirmActions}>
                    <button
                      type="button"
                      onClick={() => setConfirmTransfer(null)}
                      className={styles.sendConfirmCancel}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleTransfer}
                      disabled={transferLoading || cooldownSeconds > 0}
                      className={styles.sendConfirmGo}
                    >
                      {transferLoading
                        ? 'Sending...'
                        : `Confirm Send ${confirmTransfer.amount} Diamonds`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className={styles.heading}>
            <h3>Transactions</h3>
            {/* ENH-G: Stats toggle */}
            <button
              type="button"
              onClick={() => setShowStats((v) => !v)}
              aria-pressed={showStats}
              aria-expanded={showStats}
              className={`${styles.statsToggle} ${showStats ? styles.statsToggleOn : ''}`}
            >
              <WalletMark name="stats" /> Stats
            </button>
          </div>
          {/* ENH-2: Search Bar */}
          <div className={styles.searchWrap}>
            <div className={styles.searchField}>
              <WalletMark name="search" />
              <input
                data-preserve-case="true"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                placeholder="Search Transactions..."
                aria-label="Search Transactions"
                className={styles.searchInput}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={styles.searchClear}
                >
                  Clear
                </button>
              )}
            </div>
            {/* Date Range Selector */}
            <select
              aria-label="Filter By Date Range"
              value={dateRange}
              onChange={(e) => {
                const v = e.target.value;
                setDateRange(v);
                try {
                  localStorage.setItem(DATE_RANGE_CACHE_KEY, v);
                } catch (_) {
                  console.warn('[App] Handled exception:', _?.message || _);
                }
              }}
              className={`${styles.rangeSelect} ${dateRange !== 'all' ? styles.rangeSelectActive : ''}`}
            >
              {DATE_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className={styles.rangeOption}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* R8-I4: Date Range Dropdown + Filter Bar + Stats Toggle */}
          <div className={styles.filterRail}>
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleFilterChange(opt.value)}
                aria-pressed={filter === opt.value}
                className={`${styles.filterChip} ${filter === opt.value ? styles.filterChipOn : ''}`}
              >
                {/* H2: Show filter badge counts */}
                {/* The number appears only when the SERVER has
                                supplied it. It used to be gated on
                                `transactions.length > 0`, which is why every
                                badge described the loaded page; and `?? 0`
                                turned "not counted yet" into the confident
                                claim "you have none". A tab with an unknown
                                size now shows its name alone. */}
                {opt.label}
                {filterCounts && typeof filterCounts[opt.value] === 'number'
                  ? ` (${filterCounts[opt.value].toLocaleString()})`
                  : ''}
              </button>
            ))}
          </div>



          {/*
            * H5: THREE STATES, NOT TWO (2026-09-30, 10.86 rule 1).
            *
            * This skeleton used to be the ONLY non-success branch, written as
            * `showStats && !stats` with no loading gate and no terminal state
            * behind it. `stats` is null whenever `lifetime` is null, and the
            * route answers HTTP 200 with a bare `lifetime: null` when its
            * stats read throws - so the ledger rendered, no error was set,
            * and a player who opened Stats watched an animated skeleton for
            * ever, told nothing. PENDING was standing in for UNKNOWN.
            *
            * The skeleton now means only "still asking". A read that has
            * settled without an answer gets the sentence below, in the same
            * voice the breakdown one level down has used since phase 7.
            * Never a permanent skeleton, and never a zero: a figure nobody
            * could compute is not the figure 0.
            */}
          {showStats && !stats && statsRead === 'pending' && (
            <div className={styles.statsPanel} aria-busy="true">
              <div className={`${styles.statsGrid2} ${styles.statsGridTight}`}>
                <div className={styles.statsSkeletonPlate} />
                <div className={`${styles.statsSkeletonPlate} ${styles.statsSkeletonPlateLate}`} />
              </div>
            </div>
          )}
          {showStats && !stats && statsRead !== 'pending' && (
            <div className={styles.statsPanel} aria-busy="false">
              <div className={styles.statsFoot}>
                Stats Unavailable Right Now. Pull Down To Refresh.
              </div>
            </div>
          )}
          {/* ENH-G: Analytics Stats Panel */}
          {showStats && stats && (
            <div className={styles.statsPanel}>
              <div className={styles.statsGrid2}>
                <div className={`${styles.statsPlate} ${styles.statsPlateIn}`}>
                  <div className={styles.statsLabel}>Total Earned</div>
                  <div className={`${styles.statsFigure} ${styles.statsFigureIn}`}>
                    +{stats.totalEarned.toLocaleString()}
                  </div>
                  <div className={styles.statsFoot}>
                    This Week: +{stats.weekEarned.toLocaleString()}
                    {!stats.weekExact && ' Or More'}
                  </div>
                </div>
                <div className={`${styles.statsPlate} ${styles.statsPlateOut}`}>
                  <div className={styles.statsLabel}>Total Spent</div>
                  <div className={`${styles.statsFigure} ${styles.statsFigureOut}`}>
                    -{stats.totalSpent.toLocaleString()}
                  </div>
                  <div className={styles.statsFoot}>
                    This Week: -{stats.weekSpent.toLocaleString()}
                    {!stats.weekExact && ' Or More'}
                  </div>
                </div>
              </div>
              <div className={`${styles.statsHeading} ${styles.statsHeadingTight}`}>
                Top Sources
              </div>
              {/*
               * COULD NOT TELL IS ITS OWN OUTCOME (10.86). `topSources` is
               * null only when fn_diamond_flow_by_kind could not be read.
               * An empty ARRAY is a different thing - a ledger with nothing
               * in it - and draws no bars and no message. Neither case is
               * ever filled in from the loaded page.
               */}
              {stats.topSources === null ? (
                <div className={styles.statsFoot}>
                  Breakdown Unavailable Right Now. Pull Down To Refresh.
                </div>
              ) : (
                <StatsBars rows={stats.topSources} />
              )}
              {stats.topSpending !== null && stats.topSpending.length > 0 && (
                <>
                  <div className={`${styles.statsHeading} ${styles.statsHeadingTight}`}>
                    Top Spending
                  </div>
                  <StatsBars rows={stats.topSpending} />
                </>
              )}
              {/* R8-I6: Donut Chart: Category Breakdown */}
              {stats.donutData?.length > 0 && (
                <div className={styles.statsSub}>
                  <div className={styles.statsHeading}>Where Your Diamonds Come From</div>
                  <DonutChart data={stats.donutData} />
                </div>
              )}

              {/* R8-I5: Monthly Trends */}
              {stats.monthlyTrend && (
                <div className={styles.statsSub}>
                  <div className={styles.statsHeading}>Monthly Comparison</div>
                  {/* Calendar months are not the breakdown RPC's rolling
                      30 days, so this pair is still summed over the API's
                      window. It is exact for any ledger that fits; when the
                      window was full, it says so. */}
                  {stats.windowed && (
                    <div className={styles.statsFoot}>
                      From Your 5,000 Most Recent Entries, Not Your Whole History.
                    </div>
                  )}
                  <div className={`${styles.statsGrid2} ${styles.statsGridTight}`}>
                    <div
                      className={`${styles.statsPlate} ${styles.statsPlateIn} ${styles.statsPlateSmall}`}
                    >
                      <div className={`${styles.statsLabel} ${styles.statsLabelSmall}`}>
                        This Month Earned
                      </div>
                      <div
                        className={`${styles.statsFigure} ${styles.statsFigureSmall} ${styles.statsFigureIn}`}
                      >
                        +{stats.monthlyTrend.thisMonthEarned.toLocaleString()}
                      </div>
                      <div
                        className={`${styles.statsTrend} ${
                          stats.monthlyTrend.earnedChange === null ||
                          Math.floor(Math.abs(stats.monthlyTrend.earnedChange) * 10) === 0
                            ? ''
                            : stats.monthlyTrend.earnedChange >= 0
                              ? styles.statsTrendUp
                              : styles.statsTrendDown
                        }`}
                      >
                        {trendWords(stats.monthlyTrend.earnedChange)}
                      </div>
                    </div>
                    <div
                      className={`${styles.statsPlate} ${styles.statsPlateOut} ${styles.statsPlateSmall}`}
                    >
                      <div className={`${styles.statsLabel} ${styles.statsLabelSmall}`}>
                        This Month Spent
                      </div>
                      <div
                        className={`${styles.statsFigure} ${styles.statsFigureSmall} ${styles.statsFigureOut}`}
                      >
                        -{stats.monthlyTrend.thisMonthSpent.toLocaleString()}
                      </div>
                      <div
                        className={`${styles.statsTrend} ${
                          stats.monthlyTrend.spentChange === null ||
                          Math.floor(Math.abs(stats.monthlyTrend.spentChange) * 10) === 0
                            ? ''
                            : stats.monthlyTrend.spentChange <= 0
                              ? styles.statsTrendUp
                              : styles.statsTrendDown
                        }`}
                      >
                        {trendWords(stats.monthlyTrend.spentChange)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          {/* P2-2: Gift Analytics (shown when stats are open and gifts exist) */}
          {/*
           * The gift plates are whole-ledger figures now, so the panel
           * appears whenever the ledger HAS gift history, not merely
           * whenever the loaded page does. `null` means the breakdown was
           * unreadable: the panel stays away rather than reporting zero
           * gifts to a player who has sent hundreds.
           */}
          {showStats && stats && (stats.giftsSent > 0 || stats.giftsReceived > 0) && (
            <div className={`${styles.statsPanel} ${styles.statsPanelGifts}`}>
              <div className={styles.statsHeading}>Gift Activity</div>
              <div className={styles.statsGrid3}>
                <div className={`${styles.statsPlate} ${styles.statsPlateCenter}`}>
                  <div className={`${styles.statsLabel} ${styles.statsLabelSmall}`}>Sent</div>
                  <div
                    className={`${styles.statsFigure} ${styles.statsFigureSmall} ${styles.statsFigureOut}`}
                  >
                    {stats.giftsSent.toLocaleString()}
                  </div>
                </div>
                <div
                  className={`${styles.statsPlate} ${styles.statsPlateIn} ${styles.statsPlateCenter}`}
                >
                  <div className={`${styles.statsLabel} ${styles.statsLabelSmall}`}>Received</div>
                  <div
                    className={`${styles.statsFigure} ${styles.statsFigureSmall} ${styles.statsFigureIn}`}
                  >
                    {stats.giftsReceived.toLocaleString()}
                  </div>
                </div>
                <div
                  className={`${styles.statsPlate} ${styles.statsPlateIn} ${styles.statsPlateCenter}`}
                >
                  <div className={`${styles.statsLabel} ${styles.statsLabelSmall}`}>Gifts</div>
                  <div
                    className={`${styles.statsFigure} ${styles.statsFigureSmall} ${styles.statsFigureIn}`}
                  >
                    {stats.giftCount.toLocaleString()}
                  </div>
                </div>
              </div>
              {stats.topRecipients.length > 0 && (
                <>
                  <div className={`${styles.statsHeading} ${styles.statsHeadingTight}`}>
                    Top Recipients
                  </div>
                  {/* Recipient names are parsed from the description, so
                      this list has no whole-ledger SQL behind it. When the
                      window it is built from did not reach the end of the
                      ledger, it says so rather than reading as complete. */}
                  {stats.windowed && (
                    <div className={styles.statsFoot}>
                      From Your 5,000 Most Recent Entries, Not Your Whole History.
                    </div>
                  )}
                  {stats.topRecipients.map(([name, amount], i) => (
                    <div key={name} className={`${styles.statsBarRow} ${styles.statsBarRowTight}`}>
                      <div className={`${styles.statsBarTrack} ${styles.statsBarTrackThin}`}>
                        <div
                          className={styles.statsBarFill}
                          style={{
                            '--bar-width': `${(amount / stats.topRecipients[0][1]) * 100}%`,
                            '--bar-color':
                              MARKETPLACE_ANALYTICS_COLORS[
                                (i + 4) % MARKETPLACE_ANALYTICS_COLORS.length
                              ],
                          }}
                        />
                      </div>
                      <span
                        data-user-content="true"
                        data-preserve-case="true"
                        className={`${styles.statsBarLabel} ${styles.statsBarLabelSmall}`}
                      >
                        {name}: {amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* ENH-E: Pull-to-refresh indicator */}
          {pullDistance > 0 && (
            <div
              className={`${styles.pullBanner} ${pullDistance > 60 ? styles.pullBannerArmed : ''} ${
                pullDistance === 0 ? styles.pullBannerSettling : ''
              }`}
              style={{ '--pull-pad': `${Math.min(pullDistance / 2, 30)}px` }}
              aria-live="polite"
            >
              {isRefreshing
                ? 'Refreshing...'
                : pullDistance > 60
                  ? 'Release To Refresh'
                  : 'Pull Down To Refresh'}
            </div>
          )}

          {/* Transaction List */}
          <div role="list" aria-label="Diamond Transactions" className={styles.list}>
            {/* ── BUG-3: Error state with retry button ── */}
            {error ? (
              <div className={styles.stateBox} role="alert">
                <div className={styles.stateText}>{marketplaceCopy(error)}</div>
                <button type="button" onClick={() => fetchTransactions()} className={styles.litKey}>
                  Retry
                </button>
              </div>
            ) : loading && transactions.length === 0 ? (
              /* ── ENH-5 + POLISH-1: Dynamic skeleton rows ── */
              <>
                {Array.from({ length: skeletonCount.current }, (_, i) => (
                  <SkeletonRow key={i} />
                ))}
              </>
            ) : groupedTx.length === 0 ? (
              <div className={`${styles.stateBox} ${styles.stateBoxEmpty}`}>
                {/* R8-I1: Inline SVG diamond (replaces broken PNG) */}
                <span className={styles.emptyStateMark} aria-hidden="true">
                  No Ledger Entries
                </span>
                {/*
                    AN EMPTY VIEW IS NOT AN EMPTY WALLET.
                    ═══════════════════════════════════════════════════════════
                    The search box and the date range are applied to the rows
                    the browser has LOADED; only the tab is a server query. So a
                    player who once picked "Last 7 Days", then had a quiet week,
                    opened a wallet holding hundreds of transactions and was
                    told "No transactions yet" - followed by advice on how to
                    earn their first diamonds. Every branch below now says which
                    narrowing produced the blank, and offers to undo it.
                */}
                <div className={styles.stateTitle}>
                  {searchQuery ? (
                    <>
                      No Loaded Transactions Match "
                      <span data-preserve-case="true" data-user-content="true">
                        {searchQuery}
                      </span>
                      "
                    </>
                  ) : dateRange !== 'all' ? (
                    `Nothing In The ${DATE_RANGE_OPTIONS.find((o) => o.value === dateRange)?.label || 'Selected Range'}`
                  ) : filter === 'all' ? (
                    'No Transactions Yet'
                  ) : (
                    `No ${FILTER_OPTIONS.find((o) => o.value === filter)?.label || ''} Yet`
                  )}
                </div>
                {/* The way out of a filter the player may have forgotten. */}
                {(searchQuery || dateRange !== 'all') && (
                  <button
                    type="button"
                    className={styles.emptyReset}
                    onClick={() => {
                      setSearchQuery('');
                      setDateRange('all');
                      try {
                        localStorage.setItem(DATE_RANGE_CACHE_KEY, 'all');
                      } catch (_) {
                        console.warn('[App] Handled exception:', _?.message || _);
                      }
                    }}
                  >
                    Show Everything
                  </button>
                )}
                {filter === 'all' && !searchQuery && dateRange === 'all' && (
                  <>
                    <div className={styles.stateHint}>
                      Earn Diamonds Through Funded Missions, Trivia, And More
                    </div>
                    {/* H3: Enhanced empty state CTA */}
                    {(balance ?? 0) === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onBuyClick?.();
                        }}
                        className={`${styles.litKey} ${styles.litKeyLarge}`}
                      >
                        Get Your First Diamonds
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <div className={styles.columns} aria-hidden="true">
                <span>Transaction</span><span>Time</span><span>Diamonds</span>
              </div>
              {groupedTx.map((item, idx) => {
                  // ── ENH-1: Date group header ──
                  if (item.type === 'header') {
                    return (
                      <div
                        key={`header-${idx}`}
                        className={`${styles.groupHeader} ${idx > 0 ? styles.groupHeaderRuled : ''}`}
                      >
                        {item.label}
                      </div>
                    );
                  }

                  // Transaction row
                  const tx = item.data;
                  const txType = tx.transaction_type || tx.type;
                  const config = txConfigFor(txType);
                  const isPositive = tx.amount >= 0;
                  const dt = new Date(tx.created_at);

                  const mark = /gift|transfer/i.test(txType) ? (isPositive ? 'gift' : 'send')
                    : /refund/i.test(txType) ? 'refund' : 'diamond';
                  const isExpanded = expandedTxId === tx.id;

                  return (
                    <div
                      key={tx.id}
                      role="listitem"
                      aria-label={`${config.label}: ${isPositive ? '+' : ''}${tx.amount ?? 0} Diamonds`}
                      onClick={() => setExpandedTxId(isExpanded ? null : tx.id)}
                      /* R8-I11: Swipe-to-copy gesture (mobile) */
                      onTouchStart={(e) => {
                        swipeStartX.current = e.touches[0].clientX;
                        swipeTxId.current = tx.id;
                      }}
                      onTouchEnd={async (e) => {
                        if (swipeTxId.current === tx.id) {
                          const deltaX = (e.changedTouches[0]?.clientX ?? 0) - swipeStartX.current;
                          swipeStartX.current = 0;
                          swipeTxId.current = null;
                          if (deltaX > 60) {
                            // Swipe right: copy receipt
                            const ok = await copyReceiptToClipboard(tx);
                            if (ok) {
                              setCopiedTxId(tx.id);
                              showStoreToast('success', 'Receipt copied');
                              clearTimeout(copyTimerRef.current);
                              copyTimerRef.current = setTimeout(() => setCopiedTxId(null), 2000);
                            }
                          }
                        } else {
                          swipeStartX.current = 0;
                          swipeTxId.current = null;
                        }
                      }}
                      className={`${styles.txRow} ${isExpanded ? styles.txRowOpen : ''}`}
                    >
                      <div className={styles.txRowMain} role="button" tabIndex={0} aria-expanded={isExpanded}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            event.currentTarget.click();
                          }
                        }}>
                        {/* Details */}
                        <div className={styles.txBody}>
                          <div className={styles.txLabel}><WalletMark name={mark} size={19} />{marketplaceCopy(config.label)}</div>
                          <div className={styles.txDesc}>
                            {/* Phase 6: the ledger's own player line, never
                                the raw description an operator wrote. */}
                            <WalletDescription
                              value={tx.player_line || config.label}
                            />
                          </div>
                        </div>

                        <span className={styles.txWhen}>
                          {dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{' '}
                          {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>

                        <div className={styles.txSide}>
                          <span
                            className={`${styles.txAmount} ${isPositive ? styles.txAmountIn : styles.txAmountOut}`}
                          >
                            {isPositive ? '+' : ''}
                            {(tx.amount ?? 0).toLocaleString()}
                          </span>
                          {tx.balance_after != null && (
                            <span className={styles.txAfter}>
                              Balance {tx.balance_after.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* ENH-B: Expanded transaction details */}
                      {isExpanded && (
                        <div className={styles.txDetail}>
                          <div className={styles.txDetailGrid}>
                            <div>
                              <span className={styles.txDetailKey}>Type: </span>
                              <span className={styles.txDetailValue}>{config.label}</span>
                            </div>
                            <div>
                              <span className={styles.txDetailKey}>Date: </span>
                              <span className={styles.txDetailValue}>{dt.toLocaleString()}</span>
                            </div>
                            {tx.reference_id && (
                              <div className={styles.txDetailWide}>
                                <span className={styles.txDetailKey}>Ref: </span>
                                <span className={styles.txDetailRef} data-preserve-case="true">
                                  {tx.reference_id}
                                </span>
                              </div>
                            )}
                            {tx.player_line && tx.player_line !== config.label && (
                              <div className={styles.txDetailWide}>
                                <span className={styles.txDetailKey}>Details: </span>
                                <span className={styles.txDetailValue}>
                                  <WalletDescription value={tx.player_line} />
                                </span>
                              </div>
                            )}
                          </div>
                          {/* H1: Copy receipt button */}
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (await copyReceiptToClipboard(tx)) {
                                setCopiedTxId(tx.id);
                                clearTimeout(copyTimerRef.current);
                                copyTimerRef.current = setTimeout(() => setCopiedTxId(null), 2000);
                              }
                            }}
                            className={`${styles.copyKey} ${copiedTxId === tx.id ? styles.copyKeyDone : ''}`}
                          >
                            {copiedTxId === tx.id ? 'Copied!' : 'Copy Receipt'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* ENH-3: Load More button */}
                {canLoadMore && (
                  <div className={styles.loadMore}>
                    <button
                      type="button"
                      onClick={() => fetchTransactions(transactions.length)}
                      disabled={loadingMore}
                      className={styles.litKey}
                    >
                      {loadingMore
                        ? 'Loading...'
                        : `Load More (${transactions.length} Of ${total})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>{' '}
        {/* End Scrollable Modal Content */}
        {/* Footer */}
        {!loading && total > 0 && (
          <div className={styles.footer}>
            <span>{total.toLocaleString()} Total Transactions</span>
            {filteredTx.length !== transactions.length && <span>| {filteredTx.length} Shown</span>}
          </div>
        )}
      </div>

      {/* Keyframe animations */}
      <style>{`
                @keyframes walletFadeScale {
                    from { opacity: 0; transform: scale(0.97) translateY(6px); }
                    to { opacity: 1; transform: scale(1) translateY(0); }
                }
                @keyframes walletFadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                @keyframes walletShimmer {
                    0% { opacity: 0.4; }
                    50% { opacity: 0.8; }
                    100% { opacity: 0.4; }
                }
                @keyframes confettiFall {
                    0% { transform: translateY(0) rotate(0deg); opacity: 1; }
                    100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
                }
            `}</style>
    </>
  );
}
