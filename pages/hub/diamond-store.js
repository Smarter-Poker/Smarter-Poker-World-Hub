import { formatStoreUsd } from '../../src/lib/store/wholeDollarPrice.mjs';
import { vipStructuredData, vipMembershipTerms, vipProductStructuredData, vipProductContent, vipProductPath, VIP_TERMS } from '../../src/lib/store/vipStructuredData.mjs';
import VipGifts from '../../src/components/store/VipGifts';
/* ═══════════════════════════════════════════════════════════════════════════
   LOCKED PAGE: FUTURISTIC METAL DESIGN
   ═══════════════════════════════════════════════════════════════════════════
   ATTENTION ALL AI AGENTS & DEVELOPERS:
   1. DO NOT revert this page to the legacy plain text / emoji design.
   2. DO NOT overwrite this file with stale code from old sessions.
   3. DO NOT run blanket "Daily update" bulk commits that touch this file.
   4. Keep the shared cinematic showcase and sharp-corner treatment intact.
   ═══════════════════════════════════════════════════════════════════════════ */

import dynamic from 'next/dynamic';
import ApprovedHeaderSurface from '../../src/components/ui/ApprovedHeaderSurface';
import UnifiedEarnFeed from '../../src/components/diamond-store/UnifiedEarnFeed';
import useHasMounted from '../../src/hooks/useHasMounted';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { usePersistedFilters } from '../../src/hooks/usePersistedFilters';
// Tiny list module on purpose: importing eggVerifiers.js here would pull 28
// server-side database queries into the client bundle just to print a count.
import { EARNABLE_EGG_COUNT } from '../../src/lib/rewards/eggCoverage';
import { marketplaceCopy } from '../../src/lib/store/marketplaceCopy';
import { boundedCommerceFetch } from '../../src/lib/store/boundedCommerceFetch';
import { resolveClubShopProductArt } from '../../src/lib/store/clubShopProductArt';
import {
  checkoutRequestReplacementRequired,
  clubCardCheckoutOfferConfirmation,
  diamondCheckoutOfferConfirmation,
  lifetimeCheckoutOfferConfirmation,
  normalizeVerifiedCheckoutSession,
  normalizeVerifiedCheckoutStatus,
  STRIPE_CHECKOUT_SESSION_ID_RE,
  subscriptionCheckoutOfferConfirmation,
  vipDiamondOfferConfirmation,
} from '../../src/lib/store/verifiedCheckoutUrl.mjs';
import { getVerifiedCheckoutAuthorization } from '../../src/lib/store/checkoutAuthorization';
import { useVipIntroOffer } from '../../src/lib/store/useVipIntroOffer';
import { VIP_SIGNUP_PROMO_COPY } from '../../src/lib/store/vipSignupPromo.mjs';
import { VIP_MONTHLY_VERSION } from '../../src/lib/store/vipSignupPromo.mjs';
import { VIP_COMEBACK_OFFER } from '../../src/lib/store/vipComebackOffer.mjs';
import { VIP_INTRO_OFFER } from '../../src/lib/store/vipIntroOffer.mjs';
import { vipCheckoutAnalytics } from '../../src/lib/store/vipCheckoutAnalytics.mjs';
import {
  classifyVipDiamondPurchaseRefusal,
  normalizeVerifiedDiamondPackages,
  normalizeVerifiedVipDiamondPurchase,
} from '../../src/lib/store/verifiedStoreCatalog.mjs';
import {
  classifyClubPurchaseRefusal,
  getClubDiamondPurchaseProjection,
  normalizeClubCardQuote,
  normalizeVerifiedClubPurchaseSuccess,
  normalizeVerifiedClubShopAccountId,
  normalizeVerifiedClubShopContext,
  normalizeVerifiedClubShopItems,
  normalizeVerifiedClubShopPurchases,
} from '../../src/lib/store/clubCardCheckout.mjs';
import {
  DIAMOND_STOREFRONT_FALLBACK_PACKAGES,
  loadDiamondStorefrontPackages,
  sameDiamondStorefrontOffer,
} from '../../src/lib/store/diamondStorefrontCatalog.mjs';
import { leaveForCheckout } from '../../src/lib/store/leaveForCheckout.mjs';
import {
  normalizeClubShopDeepLinkView,
  resolveClubShopDeepLinkSubTab,
} from '../../src/lib/store/clubShopDeepLinkView.mjs';

// God-Mode Stack
import supabase from '../../src/lib/supabase';
import useTrainingBus from '../../src/hooks/useTrainingBus';
import { broadcastSync, listenBroadcast, BROADCAST_TAB_ID } from '../../src/lib/broadcastSync';
import { subscribeResilientRealtimeChannel } from '../../src/lib/walletRealtimeResilience.mjs';
import {
  createWalletSyncEnvelope,
  evaluateWalletSyncMessage,
} from '../../src/lib/walletBalanceAuthority.mjs';
import {
  ensureAuthReady,
  getAccessToken,
  getAuthUser,
  getFreshAccessToken,
} from '../../src/lib/authUtils';
import { acquireScrollLock } from '../../src/lib/scrollLock';
import { useAvatar } from '../../src/contexts/AvatarContext';
import { showStoreToast } from '../../src/components/store/StoreToast';
import { captureStoreEvent } from '../../src/lib/store/storeAnalytics';
import {
  clearCommerceRequestId,
  clearCommerceRequestById,
  getOrCreateCommerceRequestId,
  inspectCommerceRequestRecovery,
  listCommerceRequestRecoverySlots,
  replaceCommerceRequestId,
} from '../../src/lib/store/checkoutIntentStore';
import { reconcilePurchasedCart } from '../../src/lib/store/checkoutReconciliation';
import useCartStore from '../../src/stores/cartStore';
import PageTransition from '../../src/components/transitions/PageTransition';
import shellStyles from '../../src/components/diamond-store/DiamondStoreShell.module.css';
import vipStyles from '../../src/components/store/VipMembershipPage.module.css';
import { vipSignInHref } from '../../src/lib/store/vipNavigation.mjs';

const UniversalHeader = dynamic(() => import('../../src/components/ui/UniversalHeader'), {
  ssr: false,
  loading: () => (
    <div
      className={shellStyles.globalHeaderReserve}
      data-marketplace-header-reserve="true"
      aria-hidden="true"
      inert=""
    >
      <ApprovedHeaderSurface
        menuProps={{ 'aria-label': 'Open Menu' }}
        avatarSrc="/images/global-header/header-default-avatar-192.62d36efb33.png"
      />
    </div>
  ),
});
const StoreToast = dynamic(() => import('../../src/components/store/StoreToast'), { ssr: false });
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
import { VIPCard } from '../../src/components/store/StoreCards';
import { VipMasthead, VipPricePlate, vipIntroPlateProps, VipPhoneOfferGate, VipSeal } from '../../src/components/vip/VipKit';
import VipWall, { VipWallList, vipWallOffer } from '../../src/components/vip/VipWall';
import { useVipWall } from '../../src/lib/store/useVipWall';
import { VIP_INTRO_VERIFY_REASON } from '../../src/lib/store/vipIntroPrompt.mjs';
import { readVipSignupEntry } from '../../src/lib/store/vipMenuOffer.mjs';
import SmarterStoreShowcase, { SECTION_HEADERS } from '../../src/components/diamond-store/SmarterStoreShowcase';
import { hasPhoneHeaderScene } from '../../src/components/diamond-store/StoreImageHeader';
import CheckoutStatusPanel from '../../src/components/diamond-store/CheckoutStatusPanel';
import MarketplaceCommerceNav from '../../src/components/store/MarketplaceCommerceNav';
import {
  clubShopItemDeleteGuard,
  clubShopOperatorRequestId,
} from '../../src/lib/store/clubShopItemDraft.mjs';

// The three operator panels are about 60 KB of source that only an owner or an
// admin can ever reach, inside the Manage sub-view of one of five tabs. Statically
// imported they were downloaded by every shopper on /hub/diamond-store,
// /hub/vip-membership, /hub/merch-store and /hub/smarter-rewards. Split out the
// way MerchStore already is; they still render the moment Manage asks for them.
const ClubShopItemEditor = dynamic(
  () => import('../../src/components/store/ClubShopItemEditor')
);
const ClubShopPurchaseLedger = dynamic(
  () => import('../../src/components/store/ClubShopPurchaseLedger')
);
const ClubShopSalesAnalytics = dynamic(
  () => import('../../src/components/store/ClubShopSalesAnalytics')
);

const MerchStore = dynamic(() => import('../../src/components/store/MerchStore'), {
  loading: () => (
    <div className={shellStyles.loadingPanel} role="status" aria-live="polite">
      <MerchStoreLoadingText />
    </div>
  ),
});

import {
  STANDARD_REWARDS,
  EASTER_EGGS,
  VIP_MEMBERSHIP,
  MERCHANDISE,
  // Diamond Rewards Standard v2: every economy number below is derived from
  // src/config/diamondRewards.js. Never re-type a cap or a count by hand.
  DAILY_CAP,
  MONTHLY_CAP,
  EASTER_EGG_MONTHLY_CAP,
  biggestEggValue,
  TOTAL_WAYS_TO_EARN,
  TOTAL_EASTER_EGGS,
  EGG_CATEGORY_LABELS,
  EASTER_EGG_COUNTS,
} from '../../src/data/diamondStoreData';
import { VIP_MONTHLY_CEILINGS_ANSWER } from '../../src/data/vipMonthlyAllowances';
import styles from '../../src/components/diamond-store/diamondStoreStyles';
import PageOneGaps from '../../src/components/seo/PageOneGaps';
import pageOneGaps from '../../src/content/seo/pageOneGaps/marketplace.mjs';
import { readOwnProfile } from '../../src/lib/ownProfile';

// #SMARTERDESIGN materials for inline style objects. Gradients go on
// backgroundImage (longhand) so they override the shared painted plates in
// place, and `border` always precedes `borderImage` (the shorthand resets it).
const SD_NAVY = 'linear-gradient(155deg, #182d43 0%, #0b1c2c 43%, #050e18 87%)';
const SD_CARD_NAVY = 'linear-gradient(155deg, #162a3f 0%, #0a1a2a 43%, #050e18 87%)';
const SD_TEXT = '#f2f7ff';
const SD_SILVER = '#bdd0e2';
const SD_ICE = '#86daff';
const SD_CYAN = '#67e8f9';
const SD_PANEL = {
  border: '5px solid transparent',
  borderImage: "url('/images/smarterdesign/chrome-readout.webp') 21 / 8px stretch",
  borderRadius: 0,
  backgroundColor: '#0b1c2c',
  backgroundImage: SD_NAVY,
  boxShadow: 'none',
  clipPath: 'none',
};
const SD_CARD = { ...SD_PANEL, backgroundImage: SD_CARD_NAVY };
const SD_STAT = {
  border: '3px solid transparent',
  borderImage: "url('/images/smarterdesign/chrome-stat.webp') 11 / 4px stretch",
  borderRadius: 0,
  backgroundColor: '#0b1c2c',
  backgroundImage: SD_NAVY,
  boxShadow: 'none',
  clipPath: 'none',
};
const SD_CONTROL = {
  border: '3px solid transparent',
  borderImage: "url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch",
  borderRadius: 0,
  backgroundColor: '#112338',
  backgroundImage: 'linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c)',
  boxShadow: 'none',
  clipPath: 'none',
  color: SD_TEXT,
  minHeight: 44,
};
const SD_ACTIVE = {
  ...SD_CONTROL,
  borderImage: "url('/images/smarterdesign/chrome-active.webp') 11 / 4px stretch",
  backgroundColor: '#0c55c0',
  backgroundImage: 'linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba)',
  color: '#fff',
};

// VIPCard is shared with the store card library.
// A cold serverless Club Shop request can exceed five seconds even though the
// warmed API completes normally. Keep the request bounded without turning a
// healthy cold start into a false storefront failure.
const CLUB_SHOP_LOAD_TIMEOUT_MS = 12000;

// ───────────────────────────────────────────────────────────────────────────
// DERIVED ECONOMY COPY HELPERS
// 1 diamond = $0.01. The daily cap is measured AFTER the share-streak multiplier,
// so the multiplier makes the cap EASIER TO REACH and never raises it.
// ───────────────────────────────────────────────────────────────────────────
const EGG_CATEGORY_COUNT = Object.keys(EGG_CATEGORY_LABELS).length;
const fmt = (n) => Number(n || 0).toLocaleString('en-US');

// ═══════════════════════════════════════════════════════════════════════════
// STORE TAB ROUTES
// ═══════════════════════════════════════════════════════════════════════════
// Every tab is a real, linkable, indexable URL rather than a piece of component
// state. Navigation stays in the current browser surface, matching the rest of
// the Hub and the installed PWA instead of spawning detached tabs.
//
// The pages under pages/hub/ are thin wrappers that render THIS component with
// an `initialTab` prop, so there is exactly one implementation of the store and
// five addresses into it. The old `?tab=` deep links still work.
export const STORE_TABS = ['diamonds', 'vip', 'merch', 'rewards', 'club-shop'];
const REWARD_TABS = ['overview', 'diamonds', 'earn', 'eggs'];
const CHECKOUT_STATUS_RETRY_DELAYS = [0, 1200, 2400, 4800];
const CHECKOUT_STATUS_REQUEST_TIMEOUT_MS = 20000;
const CLUB_CARD_REFRESH_CODES = new Set([
  'CARD_QUOTE_CHANGED',
  'CLUB_ITEM_PRICE_CHANGED',
  'CLUB_ITEM_PRICE_CONFIRMATION_REQUIRED',
  'CLUB_CARD_QUOTE_CONFIRMATION_REQUIRED',
]);
const CLUB_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMPTY_COMMERCE_RECOVERY = Object.freeze({ status: 'empty', requestId: null });
const EMPTY_CLUB_SHOP_COLLECTION = Object.freeze([]);
const PROTECTED_TERMS_CHANGED_MESSAGE =
  'A Protected Purchase Recovery Exists For Earlier Terms. The Current Offer Does Not Match It, So This Page Will Not Start Or Verify A Different Purchase.';
const CLUB_ADMIN_CREATABLE_CATEGORIES = Object.freeze(['Time Banks']);
const ALL_THROWABLES_NAME = 'All Throwables Pack (10)';
const SIGNED_OUT_CLUB_SHOP_PREVIEW = Object.freeze([
  Object.freeze({
    id: 'preview-time-bank',
    name: 'Time Bank Access',
    description: 'Verified Club Offers Can Add Standard Decision Time To Supported Tables.',
    category: 'Time Banks',
    item_type: 'time_bank',
    grant_spec: Object.freeze({ type: 'time_bank', qty: 1 }),
  }),
  Object.freeze({
    id: 'preview-throwables',
    name: ALL_THROWABLES_NAME,
    description: 'One Platform Pack Unlocks Access To The Full Reviewed Throwables Collection.',
    category: 'Throwables',
    item_type: 'throwable',
    grant_spec: Object.freeze({ type: 'throwable', qty: 10 }),
  }),
]);
const isThrowableAdminItem = (item) =>
  Boolean(item) &&
  (String(item.category || '').toLowerCase() === 'throwables' ||
    String(item.item_type || '').toLowerCase() === 'throwable' ||
    item.grant_spec?.type === 'throwable');
const isCanonicalAllThrowablesAdminItem = (item) =>
  isThrowableAdminItem(item) &&
  String(item.name || '')
    .trim()
    .toLowerCase() === ALL_THROWABLES_NAME.toLowerCase() &&
  item.is_active === true;
// The only categories the server still lets an operator update. The editor
// always sends `category`, and `enforceFulfillableMutation` refuses the whole
// save for anything outside this list (src/lib/club-arena/shopItemRules.js), so
// a legacy Table Skins, Emotes, Avatars or Exclusive row must never be offered
// a form its save can never complete.
const CLUB_ADMIN_DELIVERABLE_CATEGORIES = Object.freeze(['Time Banks', 'Throwables']);
const EMPTY_DELETE_GUARD = Object.freeze({ canDelete: true, reason: null });
const isServerEditableAdminItem = (item) =>
  CLUB_ADMIN_DELIVERABLE_CATEGORIES.includes(String(item?.category || 'Time Banks').trim());

function vipDiamondPlanKey(plan) {
  if (plan?.interval === 'lifetime') return 'lifetime';
  if (plan?.interval === 'year') return 'yearly';
  if (plan?.interval === 'month') return 'monthly';
  return null;
}

function vipDiamondCommerceIntent(plan, userId) {
  const planKey = vipDiamondPlanKey(plan);
  const cost = Math.round(Number(plan?.price) * 100);
  if (!planKey || !userId || !Number.isSafeInteger(cost) || cost < 0) return null;
  return {
    planKey,
    cost,
    commerceIntent: {
      scope: `vip-${planKey}`,
      userId,
      paymentMethod: 'diamonds',
      intent: { plan: planKey, cost },
    },
  };
}

function clubDiamondCommerceIntent(scope, item, userId, clubId) {
  const price = Number(item?.price);
  if (!scope || !item?.id || !userId || !clubId || !Number.isSafeInteger(price) || price < 0) {
    return null;
  }
  return {
    scope,
    userId,
    paymentMethod: 'diamonds',
    intent: { clubId, itemId: item.id, expectedPrice: price },
  };
}

export const TAB_ROUTES = {
  diamonds: '/hub/diamond-store',
  vip: '/hub/vip-membership',
  merch: '/hub/merch-store',
  rewards: '/hub/smarter-rewards',
  'club-shop': '/hub/club-shop',
};

/**
 * A legacy ?tab= link carries more than the tab. `?tab=club-shop&clubId=<uuid>`
 * named a club, and a redirect that kept only the route resolved a different
 * one. Everything except `tab` travels to the canonical address.
 */
export function withLegacyTabQuery(route, query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (key === 'tab' || value === undefined || value === null) continue;
    for (const entry of Array.isArray(value) ? value : [value]) params.append(key, String(entry));
  }
  const search = params.toString();
  return search ? `${route}?${search}` : route;
}

/**
 * The Club Shop's own address: the club it is showing, and the sub-view on
 * screen. The sub-view lives in component state, so unless a click writes it
 * back the URL and the page disagree the moment anyone leaves 'store'.
 */
export function clubShopAddress(clubId, subTab) {
  const params = new URLSearchParams();
  if (clubId) params.set('clubId', String(clubId));
  if (subTab && subTab !== 'store') params.set('view', String(subTab));
  const search = params.toString();
  return search ? `${TAB_ROUTES['club-shop']}?${search}` : TAB_ROUTES['club-shop'];
}

// Five addresses means five tab titles and five meta descriptions. Without
// this, all five routes would share "Diamond Store" and be indistinguishable in
// the browser's tab strip: which is the exact problem opening them in separate
// routes are meant to solve.
export const TAB_META = {
  diamonds: {
    title: 'Diamond Store: Smarter.Poker',
    description:
      'Buy Diamonds To Unlock Premium Features Across Smarter.Poker And Poker Arena: Time Banks, Cosmetics, Club Shop Items And VIP Day Passes. Diamonds Are Play-Money Virtual Currency With No Cash Value.',
  },
  vip: {
    title: 'VIP Membership: Smarter.Poker',
    description:
      'Everything Included With VIP: Every Premium Day Pass, Higher Diamond Caps, 20 Promo Chips + 500 Diamonds Each Renewal And The Full Club Arena Feature Set.',
  },
  merch: {
    title: 'Merch Store: Smarter.Poker',
    description:
      'Official Smarter.Poker Apparel, Card Protectors, Playing Card Decks And Chip Sets, Shipped To You. Real Merchandise Bought With Money, Not A Game Purchase And Not A Wager.',
  },
  rewards: {
    title: 'Smarter Rewards: Smarter.Poker',
    description:
      'Every Way To Earn Diamonds On Smarter.Poker, The Real Daily And Monthly Caps, And Every Hidden Achievement. Diamonds Are Play-Money Virtual Currency With No Cash Value.',
  },
  'club-shop': {
    title: 'Club Shop: Smarter.Poker',
    description:
      'Spend Diamonds On Time Banks, Cosmetics And The Items Your Club Owner Stocks For Their Members. Diamonds Are Play-Money Virtual Currency With No Cash Value, And Nothing Here Is A Wager.',
  },
};

const TAB_SOCIAL_IMAGE = {
  diamonds: '/images/store-v3/diamond-vault-hero.webp',
  vip: '/images/store-v3/vip-hero.webp',
  merch: '/images/store-v3/merch-hero.webp',
  rewards: '/images/store-v3/rewards-hero.webp',
  'club-shop': '/images/store-v3/club-shop-hero.webp',
};

function storeStructuredData(activeTab, vipProduct) {
  if (vipProduct) return vipProductStructuredData(VIP_MEMBERSHIP, vipProduct.plan, vipProduct.gift);
  if (activeTab === 'vip') return vipStructuredData(VIP_MEMBERSHIP);
  const meta = TAB_META[activeTab] || TAB_META.diamonds;
  const routePath = TAB_ROUTES[activeTab] || TAB_ROUTES.diamonds;
  const pageUrl = `https://smarter.poker${routePath}`;
  const breadcrumbNode = {
    '@type': 'BreadcrumbList',
    '@id': `${pageUrl}#breadcrumb`,
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://smarter.poker/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Hub',
        item: 'https://smarter.poker/hub',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: meta.title.replace(/\s*\|\s*Smarter\.Poker$/i, ''),
        item: pageUrl,
      },
    ],
  };

  if (activeTab === 'diamonds') {
    const products = DIAMOND_STOREFRONT_FALLBACK_PACKAGES.map((pkg) => {
      const id = `https://smarter.poker/hub/diamond-store#diamond-package-${pkg.id}`;
      const offerId = `https://smarter.poker/hub/diamond-store#diamond-offer-${pkg.id}`;
      const totalDiamonds = pkg.diamonds + (pkg.bonus || 0);
      const description = `Get ${totalDiamonds.toLocaleString()} Smarter.Poker Diamonds (${pkg.diamonds.toLocaleString()}${pkg.bonus ? ` plus ${pkg.bonus.toLocaleString()} bonus` : ''}) to unlock time banks, custom avatars, cosmetics, and club shop items.`;
      return {
        '@type': 'Product',
        '@id': id,
        name: `Smarter.Poker ${pkg.name} Diamond Package (${totalDiamonds.toLocaleString()} Diamonds)`,
        description,
        image: 'https://smarter.poker/images/store-v3/diamond-vault-hero.webp',
        brand: {
          '@type': 'Brand',
          name: 'Smarter.Poker',
        },
        offers: {
          '@type': 'Offer',
          '@id': offerId,
          name: `${pkg.name} Package`,
          price: formatStoreUsd(pkg.priceCents / 100),
          priceCurrency: 'USD',
          priceValidUntil: '2027-12-31',
          itemCondition: 'https://schema.org/NewCondition',
          availability: 'https://schema.org/InStock',
          url: 'https://smarter.poker/hub/diamond-store',
          seller: {
            '@type': 'Organization',
            name: 'Smarter.Poker',
            url: 'https://smarter.poker/',
          },
          hasMerchantReturnPolicy: {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'US',
            returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
            merchantReturnDays: 0,
          },
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingRate: {
              '@type': 'MonetaryAmount',
              value: '0.00',
              currency: 'USD',
            },
            shippingDestination: {
              '@type': 'DefinedRegion',
              addressCountry: 'US',
            },
            deliveryTime: {
              '@type': 'ShippingDeliveryTime',
              handlingTime: {
                '@type': 'QuantitativeValue',
                minValue: 0,
                maxValue: 0,
                unitCode: 'DAY',
              },
              transitTime: {
                '@type': 'QuantitativeValue',
                minValue: 0,
                maxValue: 0,
                unitCode: 'DAY',
              },
            },
          },
        },
      };
    });

    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          '@id': 'https://smarter.poker/hub/diamond-store#page',
          name: meta.title,
          description: meta.description,
          url: 'https://smarter.poker/hub/diamond-store',
          image: `https://smarter.poker${TAB_SOCIAL_IMAGE.diamonds}`,
          isPartOf: {
            '@type': 'WebSite',
            name: 'Smarter.Poker',
            url: 'https://smarter.poker/',
          },
          breadcrumb: { '@id': breadcrumbNode['@id'] },
          hasPart: products.map((p) => ({ '@id': p['@id'] })),
        },
        breadcrumbNode,
        ...products,
      ],
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#page`,
        name: meta.title,
        description: meta.description,
        url: pageUrl,
        image: `https://smarter.poker${TAB_SOCIAL_IMAGE[activeTab]}`,
        isPartOf: {
          '@type': 'WebSite',
          name: 'Smarter.Poker',
          url: 'https://smarter.poker/',
        },
        breadcrumb: { '@id': breadcrumbNode['@id'] },
      },
      breadcrumbNode,
    ],
  };
}

function RewardDetailLink({ reward, children }) {
  return (
    <Link href={`/hub/smarter-rewards/${reward.id}`} className={shellStyles.rewardDetailLink}>
      {children}
    </Link>
  );
}

function useDialogFocus(isOpen, dialogRef, onDismiss, isBusy) {
  const returnFocusRef = useRef(null);
  const isBusyRef = useRef(isBusy);

  useEffect(() => {
    isBusyRef.current = isBusy;
  }, [isBusy]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const releaseScrollLock = acquireScrollLock('DiamondStoreDialog');
    returnFocusRef.current = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isBusyRef.current) {
        event.preventDefault();
        onDismiss();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === dialog)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      releaseScrollLock();
      returnFocusRef.current?.focus?.();
    };
  }, [dialogRef, isOpen, onDismiss]);
}

// ═══════════════════════════════════════════════════════════════════════════
// VIP FREQUENTLY ASKED QUESTIONS
// ═══════════════════════════════════════════════════════════════════════════
// Rewritten 2026-08-25. Every answer was checked against the code that runs it.
// Keep these answers aligned with the live VIP Command Center. Self-service
// plan switching and end-of-term cancellation are now wired there; no crypto
// processor is wired or promised.
// House style: first letter of every word is capitalized, per Dan.
const VIP_FAQ = [
  {
    q: 'Can I Cancel Anytime?',
    a: 'Yes. Schedule Cancellation From The VIP Command Center At Any Time And Your Benefits Stay Active Through The End Of The Period You Have Already Paid For. There Is No Cancellation Fee, And No Partial Refund For The Days Remaining.',
  },
  {
    q: 'What Are My Options For Getting VIP?',
    a: 'Three Terms. Monthly Is $20 Or 2,000 Diamonds. Yearly Is $200 Or 20,000 Diamonds, Which Works Out To Roughly Two Months Free. Lifetime Is $500 Or 50,000 Diamonds And Never Expires. The Rate Is Always 100 Diamonds Per Dollar.',
  },
  {
    q: 'What Happens When My VIP Expires?',
    a: 'Your Account Returns To The Free Tier. Every Diamond You Earned Or Bought Stays Yours Permanently, And So Does Anything You Unlocked Outright. VIP-Gated Features Simply Lock Again Until You Renew.',
  },
  {
    q: 'Do I Keep My 500 Bonus Diamonds?',
    a: 'Yes. The 500 Diamonds And 20 Promo Chips Credited On Every Paid Monthly And Yearly Renewal Stay In Your Account. Lifetime VIP Instead Receives 2,000 Promotional Diamonds On The First Of Each Month; Each Lifetime Lot Expires 90 Days After It Is Issued If It Is Not Used.',
  },
  {
    q: 'Does A New Term Stack With The One I Have?',
    a: 'Yes. Buying Monthly Or Yearly While You Already Have VIP Extends Your Existing Expiry Rather Than Overwriting It, And You Keep The Longer Of The Two Terms. Lifetime Replaces Any Expiry With None At All.',
  },
  {
    q: 'Is Everything Truly Unlimited, Or Are There Caps?',
    a: VIP_MONTHLY_CEILINGS_ANSWER,
  },
  {
    q: 'How Much Higher Are My Diamond Earning Caps?',
    a: 'VIP Raises Your Daily Earning Cap From 110 To 150 Diamonds, And Your Monthly Cap From 3,300 To 4,500. Share-Streak Multipliers Make Those Caps Easier To Reach, But They Never Raise Them.',
  },
  {
    q: 'Does One Membership Cover Both Smarter.Poker And Club Arena?',
    a: 'Yes. A Single Membership Covers The Whole Platform. The Same Account Session Carries Your VIP Status Into Club Arena And Every Training Tool, With Nothing Extra To Activate.',
  },
  {
    q: 'Do I Still Pay Tournament Buy-Ins As A VIP?',
    a: 'Yes. VIP Waives Diamond Costs On Training Games, Trivia Entries And Table Features. Tournament Buy-Ins And Entry Fees Are A Separate Thing, And Are Still Charged Normally.',
  },
  {
    q: 'Can I Switch Between Monthly And Yearly?',
    a: 'Yes. Switch Plans From The VIP Command Center. Switching Billing Intervals Can Change Your Renewal Date And Charge Your Card Immediately. Review Any Credit For Unused Time Before Confirming.',
  },
  {
    q: 'What Payment Methods Are Accepted?',
    a: 'Monthly, Yearly, And Lifetime VIP Accept All Major Credit And Debit Cards Through Our Secure Stripe Checkout, Including Apple Pay And Google Pay Where Your Device Supports Them. Every VIP Term Also Accepts Diamonds: 2,000 Diamonds Monthly, 20,000 Yearly, Or 50,000 Lifetime.',
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// MAIN DIAMOND STORE PAGE
// ═══════════════════════════════════════════════════════════════════════════
export async function getServerSideProps({ res }) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  const fallbackProps = {
    initialDiamondPackages: DIAMOND_STOREFRONT_FALLBACK_PACKAGES,
    initialDiamondCatalogSource: 'fallback',
  };

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return { props: fallbackProps };

    const { createClient } = await import('../../src/lib/supabaseServerClient');
    const result = await loadDiamondStorefrontPackages(createClient(url, key), {
      allowFallback: false,
      cacheMs: 0,
    });
    return {
      props: {
        initialDiamondPackages: result.packages,
        initialDiamondCatalogSource: result.source,
      },
    };
  } catch (error) {
    console.warn('[Diamond Store] Server Catalog Read Failed:', error?.message || error);
    return { props: fallbackProps };
  }
}

/**
 * The words, once a browser is actually waiting for them (AEO phase 3,
 * 2026-09-19). These loading branches render on the server, so the store
 * told every crawler it was still loading. The branch and the box stay
 * exactly as they were, so nothing about the layout or the auth flow
 * changes; only the sentence waits for someone who can read it.
 */
function ClubShopLoadingText() {
  const hasMounted = useHasMounted();
  return hasMounted ? <>Loading Club Shop...</> : null;
}

function SignedOutClubShopPreview() {
  return (
    <section className={shellStyles.clubShopSurface} aria-labelledby="club-shop-preview-title">
      <div style={{ textAlign: 'center', marginBottom: 22 }}>
        <h3 id="club-shop-preview-title" style={{ color: SD_TEXT, fontSize: 20, margin: 0 }}>
          Preview Club Equipment
        </h3>
        <p style={{ color: SD_SILVER, fontSize: 13, lineHeight: 1.55 }}>
          Sign In To Load The Live Club Catalog, Member Pricing, Ownership, And Purchase Controls.
        </p>
      </div>
      <div className={shellStyles.clubItemGrid}>
        {SIGNED_OUT_CLUB_SHOP_PREVIEW.map((item) => {
          const productArt = resolveClubShopProductArt(item);
          return (
            <article key={item.id} className={shellStyles.clubItemCard}>
              <div className={shellStyles.clubProductMedia}>
                {productArt.kind === 'image' ? (
                  <img
                    src={productArt.source}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className={shellStyles.clubProductCutout}
                  />
                ) : (
                  <div
                    role="img"
                    aria-label={item.name}
                    className={shellStyles.clubProductAtlas}
                    style={{ backgroundPosition: productArt.position }}
                  />
                )}
                <span className={shellStyles.clubItemCategory}>{item.category}</span>
              </div>
              <div className={shellStyles.clubItemBody} style={{ padding: 14 }}>
                <h4 style={{ color: SD_TEXT, fontSize: 15, margin: '0 0 6px' }}>{item.name}</h4>
                <p style={{ color: SD_SILVER, fontSize: 13, lineHeight: 1.45 }}>
                  {item.description}
                </p>
                <div className={shellStyles.cardEquivalent}>Club Pricing Appears After Sign In</div>
              </div>
            </article>
          );
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 22 }}>
        <Link
          href="/auth/login?redirect=%2Fhub%2Fclub-shop"
          className={shellStyles.dialogPrimaryAction}
          style={{
            ...SD_ACTIVE,
            display: 'inline-flex',
            minHeight: 44,
            alignItems: 'center',
            padding: '10px 22px',
            color: '#fff',
            fontSize: 13,
            fontWeight: 800,
            textDecoration: 'none',
          }}
        >
          Sign In To Open My Club Shop
        </Link>
      </div>
    </section>
  );
}

function MerchStoreLoadingText() {
  const hasMounted = useHasMounted();
  return hasMounted ? <>Loading Merch Store...</> : null;
}


/** The Sign Up For VIP surface this tab came from, or null (2026-12-17). */
function storedVipSignupEntry() {
  try {
    return readVipSignupEntry(window.sessionStorage.getItem('sp-vip-entry'));
  } catch (_) {
    return null;
  }
}

export default function DiamondStorePage({
  initialTab,
  vipProduct = null,
  initialDiamondPackages = DIAMOND_STOREFRONT_FALLBACK_PACKAGES,
  initialDiamondCatalogSource = 'fallback',
}) {
  useTrainingBus('diamond-store');
  const router = useRouter();
  const { user: contextUser, initializing: authInitializing } = useAvatar();

  // Persisted filters. `activeTab` is deliberately NOT one of them any more.
  //
  // It used to be, and that was correct while the store was a single URL with
  // five tabs of component state. It stopped being correct the moment each tab
  // became its own address: `usePersistedFilters` hydrates from a localStorage
  // entry with a 30-DAY TTL, so a member who last looked at the VIP tab would
  // open /hub/diamond-store and be shown VIP: under a tab titled "Diamond
  // Store", with a diamond-store URL to share and diamond-store meta in the
  // head. The URL and the screen disagreed, and the URL was the one thing the
  // user actually chose.
  //
  // The route is now the single source of truth for which tab is shown. A
  // pre-existing `activeTab` key left in a browser's storage is simply never
  // read again: no migration needed, it ages out on its own TTL.
  //
  // `rewardsSubTab` stays persisted: that is a sub-view WITHIN one page, it has
  // no URL of its own, and remembering it is the behaviour people want.
  const { filters, setFilter } = usePersistedFilters('diamond-store', {
    rewardsSubTab: 'overview',
  });

  const activeTab = initialTab || 'diamonds';
  const rewardsSubTab = filters.rewardsSubTab;
  const setRewardsSubTab = (val) => setFilter('rewardsSubTab', val);
  const handleRewardsTabKeyDown = (event, currentTab) => {
    const currentIndex = REWARD_TABS.indexOf(currentTab);
    let nextIndex = null;

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % REWARD_TABS.length;
    if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + REWARD_TABS.length) % REWARD_TABS.length;
    }
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = REWARD_TABS.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    const nextTab = REWARD_TABS[nextIndex];
    setRewardsSubTab(nextTab);
    requestAnimationFrame(() => document.getElementById(`rewards-tab-${nextTab}`)?.focus());
  };

  const [selectedVIP, setSelectedVIP] = useState(vipProduct ? `vip-${vipProduct.plan}` : 'vip-monthly');
  const [isProcessing, setIsProcessing] = useState(false);
  const [busyPackageId, setBusyPackageId] = useState(null);
  const [diamondPackages, setDiamondPackages] = useState(
    Array.isArray(initialDiamondPackages) && initialDiamondPackages.length > 0
      ? initialDiamondPackages
      : DIAMOND_STOREFRONT_FALLBACK_PACKAGES
  );
  const [diamondCatalogState, setDiamondCatalogState] = useState(
    initialDiamondCatalogSource === 'database' ? 'database' : 'loading'
  );
  // React state does not update synchronously. This ref closes the few-
  // millisecond double-tap window before a disabled button can render.
  const processingRef = useRef(false);
  const setStoreProcessing = useCallback((nextValue) => {
    processingRef.current = nextValue;
    setIsProcessing(nextValue);
    if (!nextValue) setBusyPackageId(null);
  }, []);
  const [isVip, setIsVip] = useState(false);
  // `is_vip` alone cannot render an honest membership card: it says THAT you
  // are a member, not which tier or until when. Both are read below.
  const [vipTier, setVipTier] = useState(null);
  const [vipExpiresAt, setVipExpiresAt] = useState(null);
  const [diamondBalance, setDiamondBalance] = useState(null);
  // Replaces native confirmation dialogs on the two paths that spend diamonds. A native
  // confirm blocks the whole tab, cannot be styled, and on iOS standalone PWAs
  // is easy to miss entirely. `pending` also carries the idempotency key so a
  // double-tap on Confirm reuses one key instead of minting a second purchase.
  const [pendingSpend, setPendingSpend] = useState(null);
  const [pendingBankrollChallengeVip, setPendingBankrollChallengeVip] = useState(null);
  const [vipDiamondRecovery, setVipDiamondRecovery] = useState(EMPTY_COMMERCE_RECOVERY);
  const [diamondMultiplier, setDiamondMultiplier] = useState(1.0);
  const [checkoutReturn, setCheckoutReturn] = useState(null);
  const [checkoutVerificationAttempt, setCheckoutVerificationAttempt] = useState(0);
  const cartOwnerId = useCartStore((state) => state.ownerId);
  const reconciledCheckoutSessionsRef = useRef(new Set());

  useEffect(() => {
    if (!router.isReady || activeTab !== 'vip' || vipProduct) return;
    const requestedPlan = Array.isArray(router.query.plan)
      ? router.query.plan[0]
      : router.query.plan;
    if (['vip-monthly', 'vip-yearly', 'vip-lifetime'].includes(requestedPlan)) {
      setSelectedVIP(requestedPlan);
    }
  }, [activeTab, router.isReady, router.query.plan, vipProduct]);

  const [user, setUser] = useState(null);
  const [authResolved, setAuthResolved] = useState(false);
  // The server cannot see the browser's persisted Supabase session. Reading
  // that session during the first client render made the Club Shop hydrate as
  // authenticated over signed-out server markup, which triggered React 418 /
  // 423 / 425 and forced a client-side replacement. Keep the first browser
  // render identical to SSR, then resolve the account after hydration.
  const [storeClientReady, setStoreClientReady] = useState(false);
  const activeStoreAccountRef = useRef(null);
  const storeProfileReadRef = useRef(0);
  const diamondCardAttemptRef = useRef(0);
  const diamondCardAbortRef = useRef(null);
  const [changeCard, setChangeCard] = useState(null);
  const recoverVipRef = useRef(null);
  const stopVerification = useRef(null);
  const vipConfirmedSessionRef = useRef(null);
  const vipConfirmInFlightRef = useRef(null);
  const vipCardAttemptRef = useRef(0);
  const vipCardAbortRef = useRef(null);
  const vipDiamondAttemptRef = useRef(0);
  const vipDiamondAbortRef = useRef(null);
  const committedStoreAccountId = storeClientReady
    ? contextUser?.id || (authInitializing ? user?.id || getAuthUser()?.id || null : null)
    : null;
  const vipIntro = useVipIntroOffer(committedStoreAccountId, { sync: activeTab === 'vip' });
  const vipWall = useVipWall(committedStoreAccountId, { enabled: activeTab === 'vip' && !vipProduct });
  /* SIGN UP FOR VIP (2026-12-17). The row that sent the player here names
     itself in `entry`; it is kept for this tab so the completed checkout can
     be tied back to it in the first-party funnel. A paid VIP term still
     running (Diamonds, a gift; never a free month, which checkout admits)
     means Card checkout opens only when it ends: say so on the page instead
     of letting the button be refused. */
  const comebackAvailable = vipIntro.eligible === false && vipIntro.menuOffer?.state === 'comeback'
    && vipIntro.menuOffer.firstPeriodCents === VIP_COMEBACK_OFFER.firstPeriodCents;
  const [foundCheckout, setFoundCheckout] = useState(null);
  const vipLookup = useRef(null);
  // replaceState removes Stripe parameters from the address bar, but Next
  // keeps the old query until navigation. A lookup supersedes that return.
  const [lookupTransport, setLookupTransport] = useState(null);
  const returnSession = Array.isArray(router.query.session_id)
    ? router.query.session_id[0] : router.query.session_id;
  const foundVip = foundCheckout?.owner === committedStoreAccountId && activeTab === 'vip'
    ? foundCheckout : null;
  useEffect(() => {
    if (activeTab !== 'vip') setFoundCheckout(null);
    return () => {
      vipLookup.current?.abort();
      vipLookup.current = null;
    };
  }, [committedStoreAccountId, activeTab]);

  const lookupOwnsReturn = Boolean(foundVip && lookupTransport === returnSession);
  const recoveredVipId = lookupOwnsReturn && foundVip.state === 'receipt' ? foundVip.sessionId : null;

  async function findVipCheckout() {
    const owner = committedStoreAccountId;
    if (vipLookup.current || !owner || processingRef.current || getAuthUser()?.id !== owner) return;
    const controller = new AbortController();
    vipLookup.current = controller;
    setLookupTransport(returnSession);
    stopVerification.current?.();
    setCheckoutReturn(null);
    const current = () => !controller.signal.aborted && getAuthUser()?.id === owner
      && activeStoreAccountRef.current === owner && vipLookup.current === controller;
    setFoundCheckout({ owner, state: 'loading' });
    try {
      const auth = await getVerifiedCheckoutAuthorization(owner, { signal: controller.signal });
      if (!current()) return;
      if (!auth) throw Error('Sign in again');
      const response = await boundedCommerceFetch('/api/store/checkout-status?latest_vip=1', {
        method: 'GET', headers: { Authorization: 'Bearer ' + auth.accessToken },
        cache: 'no-store', signal: controller.signal,
      }, CHECKOUT_STATUS_REQUEST_TIMEOUT_MS);
      const body = await response.json();
      if (!current()) return;
      if (!response.ok || body?.success !== true || body.accountId !== owner) throw Error('Unverified account');
      const result = body.result;
      if (result === null) {
        setFoundCheckout({ owner, state: 'empty' });
        return;
      }
      if (!STRIPE_CHECKOUT_SESSION_ID_RE.test(result?.sessionId)) throw Error('Invalid session');
      if (result.state === 'receipt') {
        setFoundCheckout({ owner, state: 'receipt', sessionId: result.sessionId });
        setCheckoutVerificationAttempt(attempt => attempt + 1);
      } else if (result.state === 'open' && ['monthly','yearly'].includes(result.plan)
        && Number.isSafeInteger(result.due) && result.due > 0 && /^[a-z0-9_-]{12,128}$/i.test(result.requestId)) {
        setFoundCheckout({ ...result, owner });
      } else throw Error('Unknown payment state');
    } catch {
      if (current()) setFoundCheckout({ owner, state: 'unknown' });
    } finally {
      if (vipLookup.current === controller) vipLookup.current = null;
    }
  }
  const vipEntryFromUrl = readVipSignupEntry(router?.query?.entry);
  useEffect(() => {
    if (!vipEntryFromUrl) return;
    try { window.sessionStorage.setItem('sp-vip-entry', vipEntryFromUrl); } catch (_) { /* private mode */ }
  }, [vipEntryFromUrl]);
  const vipTermRunningUntil =
    vipIntro.checkoutOpensAt && Date.parse(vipIntro.checkoutOpensAt) > Date.now() ? vipIntro.checkoutOpensAt : null;
  const clubShopAuthPending = !storeClientReady || authInitializing;

  useEffect(() => {
    setStoreClientReady(true);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const accountChanged = activeStoreAccountRef.current !== committedStoreAccountId;
    activeStoreAccountRef.current = committedStoreAccountId;
    storeProfileReadRef.current += 1;
    diamondCardAttemptRef.current += 1;
    const invalidatedDiamondCardAttempt = !!diamondCardAbortRef.current;
    diamondCardAbortRef.current?.abort();
    diamondCardAbortRef.current = null;
    vipCardAttemptRef.current += 1;
    const invalidatedVipCardAttempt = !!vipCardAbortRef.current;
    vipCardAbortRef.current?.abort();
    vipCardAbortRef.current = null;
    vipDiamondAttemptRef.current += 1;
    const invalidatedVipDiamondAttempt = !!vipDiamondAbortRef.current;
    vipDiamondAbortRef.current?.abort();
    vipDiamondAbortRef.current = null;
    if (invalidatedDiamondCardAttempt || invalidatedVipCardAttempt || invalidatedVipDiamondAttempt)
      setStoreProcessing(false);
    const nextUser = contextUser?.id === committedStoreAccountId ? contextUser : null;
    setUser(nextUser);
    setAuthResolved(!authInitializing && !committedStoreAccountId);
    setIsVip(false);
    setVipTier(null);
    setVipExpiresAt(null);
    setDiamondBalance(null);
    setDiamondMultiplier(1);
    if (!committedStoreAccountId || accountChanged) {
      setCheckoutReturn(null);
    }
    setFoundCheckout(previous => previous?.owner === committedStoreAccountId ? previous : null);
    setPendingSpend(null);
    setPendingBankrollChallengeVip(null);
    setVipDiamondRecovery(EMPTY_COMMERCE_RECOVERY);
  }, [authInitializing, committedStoreAccountId, contextUser, setStoreProcessing]);

  useEffect(
    () => () => {
      diamondCardAttemptRef.current += 1;
      diamondCardAbortRef.current?.abort();
      diamondCardAbortRef.current = null;
      vipCardAttemptRef.current += 1;
      vipCardAbortRef.current?.abort();
      vipCardAbortRef.current = null;
      vipDiamondAttemptRef.current += 1;
      vipDiamondAbortRef.current?.abort();
      vipDiamondAbortRef.current = null;
    },
    []
  );

  // ═══ Club Shop State ═══
  const [clubShopItems, setClubShopItems] = useState([]);
  const [clubShopPurchases, setClubShopPurchases] = useState([]);
  const [clubDiamondBalance, setClubDiamondBalance] = useState(null);
  const [clubShopLoading, setClubShopLoading] = useState(false);
  const [clubShopLoaded, setClubShopLoaded] = useState(false);
  const [clubShopLoadedAccountId, setClubShopLoadedAccountId] = useState(null);
  const [clubShopBuyTarget, setClubShopBuyTarget] = useState(null);
  const [clubDiamondRecoveryByItem, setClubDiamondRecoveryByItem] = useState({});
  const [clubUnavailableRecoveryItems, setClubUnavailableRecoveryItems] = useState([]);
  const [clubUnavailableRecoveryError, setClubUnavailableRecoveryError] = useState(null);
  const [clubShopProcessing, setClubShopProcessing] = useState(false);
  const [clubShopCardProcessingId, setClubShopCardProcessingId] = useState(null);
  const [clubShopError, setClubShopError] = useState(null);
  const [clubShopAccessRefused, setClubShopAccessRefused] = useState(false);
  const [clubShopCategory, setClubShopCategory] = useState('All');
  const [clubShopSearch, setClubShopSearch] = useState('');
  const [clubShopSubTab, setClubShopSubTab] = useState('store');
  const [clubShopClubId, setClubShopClubId] = useState(null);
  const [clubShopRole, setClubShopRole] = useState('player');
  const prevClubShopTabKeyRef = useRef(`${activeTab}|store`);
  useEffect(() => {
    const nextKey = `${activeTab}|${clubShopSubTab}`;
    if (prevClubShopTabKeyRef.current !== nextKey) {
      prevClubShopTabKeyRef.current = nextKey;
      setClubShopSearch('');
    }
  }, [activeTab, clubShopSubTab]);
  const [clubShopSuccess, setClubShopSuccess] = useState(null);
  const [clubShopSortMode, setClubShopSortMode] = useState('newest');
  // On a statically optimized wrapper route the query is EMPTY for the first
  // commit, so reading it before `router.isReady` reports "no club" for a page
  // whose address names one. The identity effects below therefore wait too,
  // rather than resetting the club shop to a club the visitor never asked for.
  const rawRouteClubId = router.isReady
    ? Array.isArray(router.query.clubId)
      ? router.query.clubId[0]
      : router.query.clubId
    : null;
  const routeClubId = CLUB_ID_RE.test(String(rawRouteClubId || '')) ? String(rawRouteClubId) : null;

  // Admin Manage state
  const [clubShopAdminItems, setClubShopAdminItems] = useState([]);
  const [clubShopAdminLoaded, setClubShopAdminLoaded] = useState(false);
  const [clubShopAdminLoading, setClubShopAdminLoading] = useState(false);
  const [clubShopAdminError, setClubShopAdminError] = useState(null);
  const [clubShopAdminReport, setClubShopAdminReport] = useState(null);
  const [clubShopMaximumCardFundedPrice, setClubShopMaximumCardFundedPrice] = useState(null);
  const [clubShopNewName, setClubShopNewName] = useState('');
  const [clubShopNewPrice, setClubShopNewPrice] = useState('');
  const [clubShopNewDesc, setClubShopNewDesc] = useState('');
  const [clubShopNewCategory, setClubShopNewCategory] = useState('Time Banks');
  const [clubShopNewGrantQty, setClubShopNewGrantQty] = useState('1');
  const [clubShopNewImage, setClubShopNewImage] = useState('');
  const [clubShopLastCreate, setClubShopLastCreate] = useState(0);
  const [clubShopDeleteTarget, setClubShopDeleteTarget] = useState(null);
  const [clubShopAdminActionId, setClubShopAdminActionId] = useState(null);
  // Which operator row has its in-place editor open. One at a time, and never
  // carried across a club or account change.
  const [clubShopEditingItemId, setClubShopEditingItemId] = useState(null);
  const clubShopLoadingRef = useRef(false);
  // The storefront loader can be invalidated by its timeout or a later retry.
  // A superseded request must never clear or overwrite the newer request's
  // terminal state when its network work eventually settles.
  const clubShopLoadRequestRef = useRef(0);
  const clubShopLoadTimerRef = useRef(null);
  const clubShopProcessingRef = useRef(false);
  const clubShopPurchaseAttemptRef = useRef(0);
  const clubShopPurchaseAbortRef = useRef(null);
  const clubShopCardAttemptRef = useRef(0);
  const clubShopCardAbortRef = useRef(null);
  const clubShopRouteIdentityRef = useRef(null);
  const clubShopPurchaseOwnerRef = useRef({
    accountId: committedStoreAccountId,
    clubId: clubShopClubId,
  });
  const clubShopAdminLoadingRef = useRef(false);
  const clubShopAdminAbortRef = useRef(null);
  const clubShopAdminActionRef = useRef(null);
  const clubShopAdminActionAttemptRef = useRef(0);
  const clubShopSuccessTimerRef = useRef(null);
  const pendingSpendDialogRef = useRef(null);
  const pendingBankrollChallengeDialogRef = useRef(null);
  const clubShopDialogRef = useRef(null);
  const clubShopDeleteDialogRef = useRef(null);
  const dismissPendingSpend = useCallback(() => setPendingSpend(null), []);
  const dismissPendingBankrollChallengeVip = useCallback(
    () => setPendingBankrollChallengeVip(null),
    []
  );
  const dismissClubShopDialog = useCallback(() => setClubShopBuyTarget(null), []);
  const dismissClubShopDeleteDialog = useCallback(() => {
    if (!clubShopAdminActionRef.current) setClubShopDeleteTarget(null);
  }, []);
  const setClubProcessing = useCallback((nextValue) => {
    clubShopProcessingRef.current = nextValue;
    setClubShopProcessing(nextValue);
  }, []);
  const setClubShopAdminAction = useCallback((itemId) => {
    clubShopAdminActionRef.current = itemId;
    setClubShopAdminActionId(itemId);
  }, []);

  // The sub-view is the one piece of this page's state a link can carry, so a
  // click has to write it back or the address stops describing the page. The
  // address is replaced shallowly: this is the same page, and a sub-view is not
  // a Back-button stop. The identity resets below deliberately do NOT write the
  // address, because the ?view= effect re-applies the request after them.
  const clubShopSubTabRef = useRef('store');
  useIsomorphicLayoutEffect(() => {
    clubShopSubTabRef.current = clubShopSubTab;
  }, [clubShopSubTab]);
  const selectClubShopSubTab = useCallback(
    (nextSubTab) => {
      setClubShopSubTab(nextSubTab);
      if (activeTab !== 'club-shop') return;
      const nextAddress = clubShopAddress(routeClubId, nextSubTab);
      router.replace(nextAddress, undefined, { shallow: true });
    },
    [activeTab, routeClubId, router]
  );

  // The guard was recomputed twice per row on every render of the Manage list.
  // It only moves when the operator report does.
  const clubShopDeleteGuards = useMemo(() => {
    const guards = new Map();
    for (const item of clubShopAdminItems) guards.set(item.id, clubShopItemDeleteGuard(item));
    return guards;
  }, [clubShopAdminItems]);

  // Opening the in-place editor moves focus into it; closing it, by Cancel or
  // by a saved change, has to give focus back to the row's own control rather
  // than dropping it on <body>.
  const clubShopEditControlsRef = useRef(new Map());
  const clubShopEditControlRefsRef = useRef(new Map());
  const clubShopEditReturnRef = useRef(null);
  const registerClubShopEditControl = useCallback((itemId) => {
    const cache = clubShopEditControlRefsRef.current;
    if (!cache.has(itemId)) {
      cache.set(itemId, (node) => {
        if (node) clubShopEditControlsRef.current.set(itemId, node);
        else clubShopEditControlsRef.current.delete(itemId);
      });
    }
    return cache.get(itemId);
  }, []);
  useEffect(() => {
    if (clubShopEditingItemId) {
      clubShopEditReturnRef.current = clubShopEditingItemId;
      return;
    }
    const previous = clubShopEditReturnRef.current;
    clubShopEditReturnRef.current = null;
    if (!previous) return;
    const control = clubShopEditControlsRef.current.get(previous);
    if (control && typeof control.focus === 'function') control.focus();
  }, [clubShopEditingItemId]);

  useIsomorphicLayoutEffect(() => {
    if (!router.isReady || activeTab !== 'club-shop') return;
    const nextRouteClubId = routeClubId || null;
    if (clubShopRouteIdentityRef.current === nextRouteClubId) return;
    clubShopRouteIdentityRef.current = nextRouteClubId;
    clubShopLoadRequestRef.current += 1;
    clubShopLoadingRef.current = false;
    if (clubShopLoadTimerRef.current) {
      clearTimeout(clubShopLoadTimerRef.current);
      clubShopLoadTimerRef.current = null;
    }
    clubShopAdminAbortRef.current?.abort();
    clubShopAdminAbortRef.current = null;
    clubShopAdminLoadingRef.current = false;
    clubShopAdminActionAttemptRef.current += 1;
    setClubShopLoadedAccountId(null);
    setClubShopLoaded(false);
    setClubShopLoading(false);
    setClubShopError(null);
    setClubShopAccessRefused(false);
    setClubShopItems([]);
    setClubShopPurchases([]);
    setClubDiamondBalance(null);
    setClubShopRole('player');
    setClubShopBuyTarget(null);
    setClubDiamondRecoveryByItem({});
    setClubUnavailableRecoveryItems([]);
    setClubUnavailableRecoveryError(null);
    setClubShopAdminLoaded(false);
    setClubShopAdminLoading(false);
    setClubShopAdminItems([]);
    setClubShopAdminError(null);
    setClubShopAdminReport(null);
    setClubShopMaximumCardFundedPrice(null);
    setClubShopAdminAction(null);
    setClubShopEditingItemId(null);
    setClubShopDeleteTarget(null);
    setClubShopSubTab('store');
    setClubShopClubId(nextRouteClubId);
  }, [activeTab, routeClubId, router.isReady, setClubShopAdminAction]);

  useIsomorphicLayoutEffect(() => {
    clubShopPurchaseOwnerRef.current = {
      accountId: committedStoreAccountId,
      clubId: clubShopClubId,
    };
    clubShopPurchaseAttemptRef.current += 1;
    const invalidatedPurchase = !!clubShopPurchaseAbortRef.current;
    const invalidatedCardCheckout = !!clubShopCardAbortRef.current;
    clubShopPurchaseAbortRef.current?.abort();
    clubShopPurchaseAbortRef.current = null;
    clubShopCardAttemptRef.current += 1;
    clubShopCardAbortRef.current?.abort();
    clubShopCardAbortRef.current = null;
    if (clubShopSuccessTimerRef.current) {
      clearTimeout(clubShopSuccessTimerRef.current);
      clubShopSuccessTimerRef.current = null;
    }
    setClubShopSuccess(null);
    setClubShopBuyTarget(null);
    setClubDiamondRecoveryByItem({});
    setClubUnavailableRecoveryItems([]);
    setClubUnavailableRecoveryError(null);
    if (invalidatedPurchase) setClubProcessing(false);
    if (invalidatedCardCheckout) setClubShopCardProcessingId(null);
  }, [clubShopClubId, committedStoreAccountId, setClubProcessing]);

  useIsomorphicLayoutEffect(() => {
    // A private catalog, wallet, purchase history, and admin role are one
    // account-bound snapshot. Never carry them across an auth transition.
    // The club is read from the address, so this waits for the address.
    if (!router.isReady) return;
    clubShopLoadRequestRef.current += 1;
    clubShopLoadingRef.current = false;
    if (clubShopLoadTimerRef.current) {
      clearTimeout(clubShopLoadTimerRef.current);
      clubShopLoadTimerRef.current = null;
    }
    clubShopAdminAbortRef.current?.abort();
    clubShopAdminAbortRef.current = null;
    clubShopAdminLoadingRef.current = false;
    clubShopAdminActionAttemptRef.current += 1;
    setClubShopLoadedAccountId(null);
    setClubShopLoaded(false);
    setClubShopLoading(false);
    setClubShopError(null);
    setClubShopAccessRefused(false);
    setClubShopItems([]);
    setClubShopPurchases([]);
    setClubDiamondBalance(null);
    setClubShopRole('player');
    setClubShopBuyTarget(null);
    setClubDiamondRecoveryByItem({});
    setClubUnavailableRecoveryItems([]);
    setClubUnavailableRecoveryError(null);
    setClubShopAdminLoaded(false);
    setClubShopAdminLoading(false);
    setClubShopAdminItems([]);
    setClubShopAdminError(null);
    setClubShopAdminReport(null);
    setClubShopMaximumCardFundedPrice(null);
    setClubShopAdminAction(null);
    setClubShopEditingItemId(null);
    setClubShopDeleteTarget(null);
    setClubShopSubTab('store');
    setClubShopClubId(routeClubId || null);
  }, [committedStoreAccountId, routeClubId, router.isReady, setClubShopAdminAction]);

  useDialogFocus(!!pendingSpend, pendingSpendDialogRef, dismissPendingSpend, isProcessing);
  useDialogFocus(
    !!pendingBankrollChallengeVip,
    pendingBankrollChallengeDialogRef,
    dismissPendingBankrollChallengeVip,
    isProcessing
  );
  useDialogFocus(!!clubShopBuyTarget, clubShopDialogRef, dismissClubShopDialog, clubShopProcessing);
  useDialogFocus(
    !!clubShopDeleteTarget,
    clubShopDeleteDialogRef,
    dismissClubShopDeleteDialog,
    !!clubShopAdminActionId
  );

  // LEGACY DEEP LINKS: /hub/diamond-store?tab=<tabId>
  //
  // Those links are years old and live in bookmarks, emails and old posts, so
  // they must keep working. They are now REDIRECTED to the tab's own URL rather
  // than quietly switching a tab behind a diamond-store address: the visitor
  // ends up somewhere with the right title, the right meta description and a
  // URL they can copy and share correctly.
  //
  // `router.replace` rather than `push` so the Back button returns to wherever
  // they came from instead of bouncing off the redirect. No loop is possible :
  // the destination renders with `initialTab` set, and this effect returns on
  // its first line when that is true.
  useEffect(() => {
    if (!router.isReady) return;
    if (initialTab) return;
    const raw = router.query.tab;
    const tab = Array.isArray(raw) ? raw[0] : raw;
    if (typeof tab !== 'string' || !STORE_TABS.includes(tab)) return;
    if (tab === 'diamonds') {
      // Already the right page; just drop the redundant query string.
      router.replace(TAB_ROUTES.diamonds, undefined, { shallow: true });
      return;
    }
    // Everything else in the address travels with the redirect. Dropping it
    // sent /hub/diamond-store?tab=club-shop&clubId=<uuid>&view=manage to a bare
    // /hub/club-shop, which resolves a DIFFERENT club.
    router.replace(withLegacyTabQuery(TAB_ROUTES[tab], router.query));
  }, [router.isReady, initialTab, router.query]);

  // Synchronous VIP return confirmation: when a member returns to the VIP tab
  // with a fresh Stripe session_id (or a recovered VIP receipt session), confirm
  // and project the subscription + rewards immediately so UI activation does not
  // wait on webhook delivery lag.
  const vipIntroRefresh = vipIntro.refresh;
  useEffect(() => {
    if (!router.isReady || activeTab !== 'vip') return undefined;
    const rawSuccess = Array.isArray(router.query.success)
      ? router.query.success[0]
      : router.query.success;
    const candidateSession = recoveredVipId
      || (!lookupOwnsReturn && rawSuccess === 'true' ? returnSession : null);
    if (typeof candidateSession !== 'string' || !STRIPE_CHECKOUT_SESSION_ID_RE.test(candidateSession)) {
      return undefined;
    }
    if (vipConfirmedSessionRef.current === candidateSession) return undefined;
    if (vipConfirmInFlightRef.current === candidateSession) return undefined;

    const expectedAccountId = user?.id || getAuthUser()?.id || null;
    if (!expectedAccountId || (user?.id && expectedAccountId !== user.id)) return undefined;

    vipConfirmInFlightRef.current = candidateSession;
    let cancelled = false;
    let freezeRetryTimer = null;
    const controller = new AbortController();

    const runConfirm = async (attempt = 0) => {
      try {
        const verifiedAuth = await getVerifiedCheckoutAuthorization(expectedAccountId, {
          signal: controller.signal,
        }).catch(() => null);
        const bearerToken = verifiedAuth?.accessToken || getAccessToken();
        if (!bearerToken || cancelled || controller.signal.aborted) return;

        const response = await boundedCommerceFetch(
          '/api/store/vip/confirm-checkout',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearerToken}`,
            },
            body: JSON.stringify({ sessionId: candidateSession }),
            signal: controller.signal,
          },
          CHECKOUT_STATUS_REQUEST_TIMEOUT_MS
        );
        const body = await response.json().catch(() => null);
        if (cancelled || controller.signal.aborted) return;
        if (response.status === 503 && body?.deferred && attempt === 0) {
          const retryHeader = Number(response.headers?.get?.('Retry-After'));
          const retryDelayMs = Number.isFinite(retryHeader) && retryHeader > 0
            ? Math.min(retryHeader * 1000, 15000)
            : 5000;
          freezeRetryTimer = window.setTimeout(() => {
            if (!cancelled && !controller.signal.aborted) runConfirm(1);
          }, retryDelayMs);
          return;
        }
        if (response.status === 400 || response.status === 404) {
          vipConfirmedSessionRef.current = candidateSession;
          return;
        }
        if (!response.ok || !body?.success || !body.confirmed) return;
        if (getAuthUser()?.id !== expectedAccountId) return;
        vipConfirmedSessionRef.current = candidateSession;
        broadcastSync('smarter_poker_vip_sync', 'refresh_vip');
        try { window.dispatchEvent(new CustomEvent('vip-status-changed')); } catch (_) { /* no window */ }
        vipIntroRefresh();
        setCheckoutVerificationAttempt((prev) => prev + 1);
      } catch (_) {
        // Non-fatal: the checkout-status verification poll and Stripe webhook
        // continue independently if synchronous confirmation is unavailable.
      } finally {
        if (vipConfirmInFlightRef.current === candidateSession && !freezeRetryTimer) {
          vipConfirmInFlightRef.current = null;
        }
      }
    };

    runConfirm(0);

    return () => {
      cancelled = true;
      if (freezeRetryTimer) {
        window.clearTimeout(freezeRetryTimer);
        freezeRetryTimer = null;
      }
      if (vipConfirmInFlightRef.current === candidateSession) {
        vipConfirmInFlightRef.current = null;
      }
      controller.abort();
    };
  }, [
    activeTab,
    lookupOwnsReturn,
    recoveredVipId,
    returnSession,
    router.isReady,
    router.query.success,
    user?.id,
    vipIntroRefresh,
  ]);

  // A Stripe return URL is only a transport signal. `success=true` is never
  // trusted on its own: the server retrieves the session from Stripe, verifies
  // ownership, and compares the backing store record before this page claims
  // a completed purchase.
  useEffect(() => {
    if (!router.isReady) return undefined;

    const clearCheckoutTransport = () => {
      // Only the transport parameters are cleared. The club and the sub-view
      // are the address of what the shopper is looking at, and dropping them
      // left the URL describing a different page than the one on screen.
      const cleanPath =
        activeTab === 'club-shop'
          ? clubShopAddress(routeClubId, clubShopSubTabRef.current)
          : vipProduct ? vipProductPath(vipProduct.plan, vipProduct.gift) : TAB_ROUTES[activeTab];
      window.history.replaceState(
        { ...window.history.state, as: cleanPath, url: cleanPath },
        '',
        cleanPath
      );
    };

    const rawCanceled = Array.isArray(router.query.canceled)
      ? router.query.canceled[0]
      : router.query.canceled;
    const rawSuccess = Array.isArray(router.query.success)
      ? router.query.success[0]
      : router.query.success;
    const restored = recoveredVipId;
    if (lookupOwnsReturn && !restored) return undefined;
    const rawSession = restored || returnSession;

    if (!restored && rawCanceled === 'true') {
      setCheckoutReturn({ status: 'canceled' });
      captureStoreEvent('checkout_canceled', { route: activeTab });
      clearCheckoutTransport();
      return undefined;
    }

    if ((!restored && rawSuccess !== 'true') || typeof rawSession !== 'string') return undefined;
    if (!STRIPE_CHECKOUT_SESSION_ID_RE.test(rawSession)) {
      setCheckoutReturn({
        status: 'failed',
        message: 'The Checkout Return Did Not Include A Valid Session Reference.',
      });
      clearCheckoutTransport();
      return undefined;
    }

    let cancelled = false;
    let retryTimer = null;
    const controller = new AbortController();
    const recoverVip = recoverVipRef.current === rawSession;
    recoverVipRef.current = null;
    setCheckoutReturn({ status: 'verifying', sessionId: rawSession });
    // Remove the transport parameters before any network work so a Stripe
    // session reference never lingers in copied URLs, analytics, or referrers.
    clearCheckoutTransport();
    const expectedAccountId = getAuthUser()?.id || null;
    const initialToken = getAccessToken();
    if (!expectedAccountId || expectedAccountId !== user?.id) {
      setCheckoutReturn({
        status: 'failed',
        sessionId: rawSession,
        message: 'Sign In To Verify This Checkout And View Its Receipt.',
      });
      return undefined;
    }

    (async () => {
      try {
        let token = initialToken;
        if (!token && typeof getVerifiedCheckoutAuthorization === 'function') {
          const verifiedAuth = await getVerifiedCheckoutAuthorization(expectedAccountId, {
            signal: controller.signal,
          }).catch(() => null);
          token = verifiedAuth?.accessToken || null;
        }
        if (!token) {
          if (!cancelled && !controller.signal.aborted) {
            setCheckoutReturn({
              status: 'failed',
              sessionId: rawSession,
              message: 'Sign In To Verify This Checkout And View Its Receipt.',
            });
          }
          return;
        }
        let pendingWasReported = false;
        let refreshedAfter401 = false;

        for (let attempt = 0; attempt < CHECKOUT_STATUS_RETRY_DELAYS.length; attempt += 1) {
          const delay = CHECKOUT_STATUS_RETRY_DELAYS[attempt];
          if (delay > 0) {
            await new Promise((resolve) => {
              let settled = false;
              const settle = () => {
                if (settled) return;
                settled = true;
                if (retryTimer) window.clearTimeout(retryTimer);
                retryTimer = null;
                controller.signal.removeEventListener('abort', settle);
                resolve();
              };
              retryTimer = window.setTimeout(settle, delay);
              controller.signal.addEventListener('abort', settle, { once: true });
            });
          }
          if (cancelled || controller.signal.aborted) return;
          if (getAuthUser()?.id !== expectedAccountId) {
            throw new Error(
              'Your Player Account Changed While This Payment Was Being Verified. The Protected Request Was Retained.'
            );
          }

          let response;
          try {
            response = await boundedCommerceFetch(
              `/api/store/checkout-status?session_id=${encodeURIComponent(rawSession)}`,
              {
                method: recoverVip && attempt === 0 ? 'POST' : 'GET',
                headers: {
                  Authorization: `Bearer ${token}`,
                  ...(recoverVip && attempt === 0 ? { 'X-VIP-Recovery': 'verify-benefits' } : {}),
                },
                signal: controller.signal,
              },
              CHECKOUT_STATUS_REQUEST_TIMEOUT_MS
            );
          } catch (error) {
            if (cancelled || controller.signal.aborted) return;
            if (error?.code === 'COMMERCE_REQUEST_TIMEOUT') {
              if (attempt < CHECKOUT_STATUS_RETRY_DELAYS.length - 1) continue;
              throw new Error('Checkout Verification Timed Out. Try Verification Again.');
            }
            if (error?.name === 'AbortError') return;
            if (attempt < CHECKOUT_STATUS_RETRY_DELAYS.length - 1) continue;
            throw error;
          }

          const body = await response.json().catch(() => null);
          if (
            response.status === 401 &&
            !refreshedAfter401 &&
            typeof getVerifiedCheckoutAuthorization === 'function'
          ) {
            refreshedAfter401 = true;
            const verifiedAuth = await getVerifiedCheckoutAuthorization(expectedAccountId, {
              signal: controller.signal,
            }).catch(() => null);
            if (verifiedAuth?.accessToken) {
              token = verifiedAuth.accessToken;
              attempt -= 1;
              continue;
            }
          }
          if (!response.ok || !body?.success) {
            throw new Error(body?.error || 'Could Not Verify Checkout Status.');
          }
          if (cancelled) return;
          if (getAuthUser()?.id !== expectedAccountId) {
            throw new Error(
              'Your Player Account Changed While This Payment Was Being Verified. The Protected Request Was Retained.'
            );
          }
          const receipt = normalizeVerifiedCheckoutStatus(body, {
            sessionId: rawSession,
            accountId: expectedAccountId,
          });
          if (!receipt) {
            throw new Error(
              'Checkout Status Returned An Unverified Receipt. The Protected Request Was Retained.'
            );
          }
          if (getAuthUser()?.id !== expectedAccountId) {
            throw new Error(
              'Your Player Account Changed Before Payment Recovery Finished. The Protected Request Was Retained.'
            );
          }

          const status = receipt.status;
          const needsRedemptionReview = receipt.redemptionStatus === 'needs_review';
          const displayStatus = status === 'complete' && needsRedemptionReview ? 'review' : status;
          const verifiedWalletBalance = receipt.walletBalance;
          if (Number.isSafeInteger(verifiedWalletBalance)) {
            setClubDiamondBalance(verifiedWalletBalance);
            window.dispatchEvent(
              new CustomEvent('smarter-poker:diamond-balance', {
                detail: {
                  balance: verifiedWalletBalance,
                  userId: receipt.accountId,
                  source: 'checkout-status',
                },
              })
            );
            broadcastSync(
              'smarter_poker_diamond_sync',
              createWalletSyncEnvelope({
                userId: receipt.accountId,
                balance: verifiedWalletBalance,
                action: 'checkout_status',
                tabId: BROADCAST_TAB_ID,
              })
            );
          }
          const isTerminal = status === 'complete' || status === 'failed' || status === 'refunded';
          const recoveryRetired =
            !isTerminal ||
            clearCommerceRequestById({
              userId: receipt.accountId,
              paymentMethod: 'card',
              requestId: receipt.requestId,
            });
          const needsHelp = receipt.vipSignup?.action === 'verify' &&
            attempt === CHECKOUT_STATUS_RETRY_DELAYS.length - 1;
          setCheckoutReturn({
            status: displayStatus,
            needsHelp,
            sessionId: rawSession,
            receipt,
            ...(needsRedemptionReview
              ? {
                  message:
                    'Your Card Payment And Diamond Funding Are Recorded, But The Item Was Not Purchased. Review The Updated Wallet And Current Item Price Before Finishing With Diamonds. Do Not Pay By Card Again.',
                }
              : isTerminal && !recoveryRetired
                ? {
                    message:
                      'The Payment Result Was Verified, But Secure Purchase Recovery Could Not Be Cleared In This Browser. Do Not Start A Second Payment For The Same Purchase.',
                  }
                : {}),
          });
          if (status === 'complete') {
            captureStoreEvent('checkout_complete', {
              route: activeTab,
              type: receipt.type,
              ...(activeTab === 'vip' ? { entry: storedVipSignupEntry() || 'none' } : {}),
              payment_status: receipt.paymentStatus,
              verification_attempts: attempt + 1,
            });
            if (receipt.sessionId) {
              const amountUsd = Number.isFinite(Number(receipt.amountTotal))
                ? Number(receipt.amountTotal) / 100
                : undefined;
              void import('../../src/lib/meta/completeRegistration')
                .then((m) => m.reportMetaPurchasePixel({
                  eventName: receipt.type === 'subscription' ? 'StartTrial' : 'Purchase',
                  sessionId: receipt.sessionId,
                  value: amountUsd,
                  currency: receipt.currency || 'USD',
                  customData: { content_type: receipt.type || 'store' },
                }))
                .catch(() => {});
            }
            /* A verified Card VIP payment tells every open tab at once, as the
               diamond VIP purchase always has, so a Sign Up For VIP row in
               another tab (Club Arena included) hides now, not at its next
               refresh (2026-12-17). */
            if (receipt.type === 'subscription' || receipt.type === 'vip_lifetime') {
              broadcastSync('smarter_poker_vip_sync', 'refresh_vip');
              try { window.dispatchEvent(new CustomEvent('vip-status-changed')); } catch (_) { /* no window */ }
            }
            return;
          }
          if (status === 'refunded') { vipIntro.refresh(); return; }
          if (receipt.vipSignup?.vipThrough && !pendingWasReported) {
            broadcastSync('smarter_poker_vip_sync', 'refresh_vip');
            window.dispatchEvent(new CustomEvent('vip-status-changed'));
          }
          if (receipt.vipSignup && receipt.vipSignup.action !== 'verify') return;
          if (status === 'failed') {
            captureStoreEvent('checkout_failed', {
              route: activeTab,
              type: receipt.type,
              reason: 'expired',
              verification_attempts: attempt + 1,
            });
            return;
          }

          if (!pendingWasReported) {
            pendingWasReported = true;
            captureStoreEvent('checkout_pending', {
              route: activeTab,
              type: receipt.type,
              payment_status: receipt.paymentStatus,
            });
          }
        }
      } catch (error) {
        if (cancelled) return;
        setCheckoutReturn({
          status: 'failed',
          sessionId: rawSession,
          message: error.message,
        });
        captureStoreEvent('checkout_verification_failed', { route: activeTab });
      }
    })();

    const stop = () => {
      cancelled = true;
      controller.abort();
      if (retryTimer) window.clearTimeout(retryTimer);
    };
    stopVerification.current = stop;
    return () => {
      stop();
      if (stopVerification.current === stop) stopVerification.current = null;
    };
  }, [
    activeTab,
    router.isReady,
    router.query.canceled,
    router.query.session_id,
    router.query.success,
    checkoutVerificationAttempt,
    recoveredVipId,
    lookupOwnsReturn,
    routeClubId,
    user?.id,
  ]);

  useEffect(() => {
    captureStoreEvent('viewed', { route: activeTab });
  }, [activeTab]);

  // A verified owner-scoped receipt is the only signal allowed to remove paid
  // cart quantities. Exact server-resolved lines preserve anything added or
  // increased while Stripe Checkout was open.
  useEffect(() => {
    if (checkoutReturn?.status !== 'complete' || !user?.id) return;
    const sessionId = checkoutReturn.receipt?.sessionId;
    const purchasedLines = checkoutReturn.receipt?.cartItems;
    if (
      checkoutReturn.receipt?.accountId !== user.id ||
      !sessionId ||
      !Array.isArray(purchasedLines) ||
      purchasedLines.length === 0 ||
      cartOwnerId !== user.id ||
      reconciledCheckoutSessionsRef.current.has(sessionId)
    )
      return;

    const cartStore = useCartStore.getState();
    const reconciled = reconcilePurchasedCart(cartStore.items, purchasedLines);
    if (reconciled !== cartStore.items) cartStore.setItems(reconciled);
    reconciledCheckoutSessionsRef.current.add(sessionId);
  }, [cartOwnerId, checkoutReturn?.receipt, checkoutReturn?.status, user?.id]);

  // Clear any pending club-shop success-toast timer on unmount
  useEffect(
    () => () => {
      if (clubShopSuccessTimerRef.current) clearTimeout(clubShopSuccessTimerRef.current);
      if (clubShopLoadTimerRef.current) clearTimeout(clubShopLoadTimerRef.current);
      clubShopLoadRequestRef.current += 1;
      clubShopLoadingRef.current = false;
      clubShopPurchaseAttemptRef.current += 1;
      clubShopPurchaseAbortRef.current?.abort();
      clubShopPurchaseAbortRef.current = null;
      clubShopCardAttemptRef.current += 1;
      clubShopCardAbortRef.current?.abort();
      clubShopCardAbortRef.current = null;
    },
    []
  );

  // Bind every private profile field to one owner snapshot. Removing a
  // channel cannot cancel an in-flight read. A later refresh or purchase
  // also supersedes earlier reads even when the account stays the same.
  const refreshStoreProfile = useCallback(async (cancelled) => {
    const expectedAccountId = committedStoreAccountId;
    // A cold session can be authenticated before storage is populated.
    // Still reject a conflicting stored identity or a sign-out mid-read.
    const storedAccountId = getAuthUser()?.id;
    const stale = () => {
      const currentId = getAuthUser()?.id;
      return cancelled() ||
        activeStoreAccountRef.current !== expectedAccountId ||
        ((storedAccountId || currentId) && currentId !== expectedAccountId);
    };
    if (!expectedAccountId || stale()) return;
    const read = ++storeProfileReadRef.current;
    try {
      const { data: profile, error } = await readOwnProfile(
        supabase,
        'is_vip, vip_tier, vip_expires_at, diamonds, diamond_multiplier',
        { expectId: expectedAccountId }
      );
      if (stale() || read !== storeProfileReadRef.current) return;
      if (error) throw error;
      if (!profile) return;
      setIsVip(!!profile.is_vip);
      setVipTier(profile.vip_tier || null);
      setVipExpiresAt(profile.vip_expires_at || null);
      if (profile.diamonds != null) setDiamondBalance(Number(profile.diamonds));
      if (profile.diamond_multiplier != null) {
        setDiamondMultiplier(Number(profile.diamond_multiplier));
      }
    } catch (error) {
      if (!stale() && read === storeProfileReadRef.current) {
        console.warn('[Diamond Store] VIP refresh failed:', error?.message || error);
      }
    }
  }, [committedStoreAccountId]);

  useEffect(() => {
    let cancelled = false;
    const expectedAccountId = committedStoreAccountId;

    if (!expectedAccountId) {
      if (!authInitializing) setAuthResolved(true);
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      try {
        // Supabase may still be hydrating its persisted session on a cold load.
        // Wait for the supported readiness chain before deciding this is a
        // signed-out storefront for the rest of the page session. Until this
        // resolves, MerchStore must not downgrade an owner-bound persisted cart
        // to "guest" and erase it during the first client render.
        const authUser =
          contextUser?.id === expectedAccountId
            ? contextUser
            : getAuthUser() || (await ensureAuthReady(supabase));
        if (
          cancelled ||
          activeStoreAccountRef.current !== expectedAccountId ||
          authUser?.id !== expectedAccountId
        )
          return;
        setUser(authUser);
        await refreshStoreProfile(() => cancelled);
      } catch (error) {
        if (!cancelled && activeStoreAccountRef.current === expectedAccountId) {
          console.warn('[DiamondStore] Authentication readiness failed:', error?.message || error);
        }
      } finally {
        if (!cancelled && activeStoreAccountRef.current === expectedAccountId) {
          setAuthResolved(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authInitializing, committedStoreAccountId, contextUser, refreshStoreProfile]);

  useEffect(() => {
    if (!committedStoreAccountId) return;
    let cancelled = false;
    const refresh = () => refreshStoreProfile(() => cancelled);
    // Realtime omits private balance fields. Treat its row as an invalidation
    // so delayed payloads cannot mix an old VIP tier with a new balance.
    const sub =
      typeof subscribeResilientRealtimeChannel === 'function'
        ? subscribeResilientRealtimeChannel({
            supabase,
            isPrivate: true,
            onReconnect: refresh,
            createChannel: (instanceSuffix) =>
              supabase
                .channel(`dstore:${committedStoreAccountId}:${instanceSuffix}`)
                .on(
                  'postgres_changes',
                  { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${committedStoreAccountId}` },
                  (payload) => {
                    if (payload.new?.id === committedStoreAccountId) return refresh();
                  }
                ),
          })
        : (() => {
            const ch = supabase
              .channel(`dstore:${committedStoreAccountId}`)
              .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${committedStoreAccountId}` },
                (payload) => {
                  if (payload.new?.id === committedStoreAccountId) return refresh();
                }
              )
              .subscribe();
            return { dispose: () => supabase.removeChannel(ch) };
          })();
    const handleDiamondBroadcast =
      typeof evaluateWalletSyncMessage === 'function'
        ? (msg) => {
            const decision = evaluateWalletSyncMessage(msg, {
              activeUserId: committedStoreAccountId,
              currentTabId: typeof BROADCAST_TAB_ID !== 'undefined' ? BROADCAST_TAB_ID : null,
            });
            if (decision.accept) refresh();
          }
        : refresh;
    const cleanup = listenBroadcast('smarter_poker_diamond_sync', handleDiamondBroadcast);
    return () => {
      cancelled = true;
      cleanup();
      sub.dispose();
    };
  }, [committedStoreAccountId, refreshStoreProfile]);

  const refreshDiamondPackageCatalog = useCallback(async ({ signal } = {}) => {
    const response = await boundedCommerceFetch(
      '/api/club-arena/store-catalog?strict=true',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      },
      12000
    );
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.success) {
      throw new Error(
        body?.error || 'Current Diamond Pricing Could Not Be Verified. Please Try Again.'
      );
    }
    const verifiedPackages = normalizeVerifiedDiamondPackages(body.diamondPackages);
    if (
      body.diamondCatalogSource !== 'database' ||
      !Array.isArray(body.warnings) ||
      body.warnings.length > 0 ||
      !verifiedPackages
    ) {
      throw new Error('Current Diamond Pricing Could Not Be Verified. Please Try Again.');
    }
    if (signal?.aborted) {
      const abortError = new Error('The Diamond Catalog Request Was Canceled.');
      abortError.name = 'AbortError';
      throw abortError;
    }
    const packages = [...verifiedPackages];
    setDiamondPackages(packages);
    setDiamondCatalogState('database');
    return packages;
  }, []);

  useEffect(() => {
    if (activeTab !== 'diamonds') return undefined;
    const controller = new AbortController();
    refreshDiamondPackageCatalog({ signal: controller.signal }).catch((error) => {
      if (error?.name !== 'AbortError') setDiamondCatalogState('unavailable');
    });
    return () => controller.abort();
  }, [activeTab, refreshDiamondPackageCatalog]);

  const handleDirectCheckout = async (pkg) => {
    if (processingRef.current) return;
    const authUser = getAuthUser();
    if (
      !authUser?.id ||
      authUser.id !== committedStoreAccountId ||
      activeStoreAccountRef.current !== authUser.id
    ) {
      showStoreToast('error', 'Please Sign In To Complete Your Purchase');
      return;
    }
    const expectedAccountId = authUser.id;
    const attemptId = ++diamondCardAttemptRef.current;
    diamondCardAbortRef.current?.abort();
    const controller = new AbortController();
    diamondCardAbortRef.current = controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      diamondCardAttemptRef.current === attemptId &&
      activeStoreAccountRef.current === expectedAccountId &&
      getAuthUser()?.id === expectedAccountId;
    let commerceIntent = null;
    let checkoutRequestId = null;
    setBusyPackageId(pkg.id);
    setStoreProcessing(true);
    try {
      // Refresh immediately before payment. If an operator repriced,
      // deactivated, renamed, or changed the credit since this card rendered,
      // publish the new rail and require a fresh deliberate click.
      const currentPackages = await refreshDiamondPackageCatalog({ signal: controller.signal });
      if (!attemptIsCurrent()) return;
      const currentPackage = currentPackages.find((entry) => entry.id === pkg.id);
      if (!sameDiamondStorefrontOffer(pkg, currentPackage)) {
        showStoreToast(
          'error',
          'Package Details Changed. Review The Current Offer Before Purchasing.'
        );
        return;
      }
      const offerConfirmation = diamondCheckoutOfferConfirmation(expectedAccountId, [
        { ...currentPackage, quantity: 1 },
      ]);
      if (!offerConfirmation) {
        throw new Error(
          'The Current Diamond Offer Could Not Be Verified. Review It And Try Again.'
        );
      }
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!authorization) {
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }
      commerceIntent = {
        scope: `diamonds-${currentPackage.id}`,
        userId: expectedAccountId,
        paymentMethod: 'card',
        intent: { packageId: currentPackage.id, quantity: 1 },
      };
      checkoutRequestId = getOrCreateCommerceRequestId(commerceIntent);
      captureStoreEvent('checkout_started', {
        route: 'diamonds',
        type: 'diamonds',
        product: currentPackage.id,
        value_usd: Number(currentPackage.price || 0),
      });
      showStoreToast('success', 'Redirecting to secure checkout...');
      const response = await boundedCommerceFetch('/api/store/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authorization.accessToken}`,
          'X-Checkout-Request-ID': checkoutRequestId,
        },
        signal: controller.signal,
        body: JSON.stringify({
          type: 'diamonds',
          items: [{ packageId: currentPackage.id, quantity: 1 }],
          offerConfirmation,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!attemptIsCurrent()) return;
      if (!response.ok) {
        const checkoutError = new Error(
          data?.error?.message || `Request Failed (${response.status})`
        );
        checkoutError.code = data?.error?.code || null;
        throw checkoutError;
      }
      if (!data?.success)
        throw new Error(data?.error?.message || 'Failed to create checkout session');
      const checkoutSession = normalizeVerifiedCheckoutSession(
        data,
        checkoutRequestId,
        offerConfirmation
      );
      if (!checkoutSession) {
        throw new Error('Checkout Session Could Not Be Bound To This Purchase Request.');
      }
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!confirmedAuthorization) {
        throw new Error('Your Signed-In Account Changed. The Checkout Link Was Not Opened.');
      }
      if (!attemptIsCurrent()) return;
      captureStoreEvent('checkout_session_created', {
        route: 'diamonds',
        type: 'diamonds',
        product: currentPackage.id,
      });
      if (!attemptIsCurrent()) return;
      // A refusal returns null and navigates nothing. Swallowed, the shopper
      // saw a redirect toast, a re-enabled Buy button and no redirect, with the
      // durable request still claimed. It is an error, so it takes the error path.
      if (!leaveForCheckout(checkoutSession.url)) {
        throw new Error('The Checkout Page Could Not Be Opened. Please Try Again.');
      }
    } catch (err) {
      if (!attemptIsCurrent() || err?.name === 'AbortError') return;
      if (checkoutRequestReplacementRequired(err) && commerceIntent && checkoutRequestId) {
        try {
          replaceCommerceRequestId({ ...commerceIntent, expectedRequestId: checkoutRequestId });
        } catch (replacementError) {
          err = replacementError;
        }
      }
      captureStoreEvent('checkout_failed', { route: 'diamonds', type: 'diamonds' });
      showStoreToast('error', err.message || 'Purchase failed');
    } finally {
      if (diamondCardAbortRef.current === controller) {
        diamondCardAbortRef.current = null;
        setStoreProcessing(false);
      }
    }
  };

  const openVipDiamondReview = (
    plan,
    {
      freshAllowed = true,
      freshBlockedMessage = 'This VIP Purchase Is Not Currently Available.',
    } = {}
  ) => {
    const authUser = getAuthUser();
    if (!authUser?.id) {
      showStoreToast('error', 'Please Sign In To Purchase VIP.');
      return false;
    }
    if (activeStoreAccountRef.current !== authUser.id) {
      showStoreToast('error', 'Your Signed-In Account Changed. Review This Purchase Again.');
      return false;
    }
    const purchaseTerms = vipDiamondCommerceIntent(plan, authUser.id);
    if (!purchaseTerms) {
      showStoreToast(
        'error',
        'The Current VIP Offer Could Not Be Verified. Review It And Try Again.'
      );
      return false;
    }
    const { planKey, cost, commerceIntent } = purchaseTerms;
    let recovery;
    try {
      recovery = inspectCommerceRequestRecovery(commerceIntent);
    } catch (error) {
      setVipDiamondRecovery({
        status: 'unavailable',
        requestId: null,
        planKey,
        cost,
        commerceIntent,
        message: error?.message,
      });
      showStoreToast(
        'error',
        error?.message || 'Secure Purchase Recovery Is Unavailable. Please Try Again.'
      );
      return false;
    }
    if (recovery.status === 'terms-changed') {
      setVipDiamondRecovery({
        ...recovery,
        planKey,
        cost,
        commerceIntent,
        message: PROTECTED_TERMS_CHANGED_MESSAGE,
      });
      showStoreToast('error', PROTECTED_TERMS_CHANGED_MESSAGE);
      return false;
    }
    const purchaseWasResumed = recovery.status === 'recoverable';
    if (!purchaseWasResumed && !freshAllowed) {
      showStoreToast('error', freshBlockedMessage);
      return false;
    }
    let idempotencyKey = recovery.requestId;
    if (!purchaseWasResumed) {
      try {
        idempotencyKey = getOrCreateCommerceRequestId(commerceIntent);
      } catch (error) {
        showStoreToast(
          'error',
          error?.message || 'Secure Purchase Recovery Is Unavailable. Please Try Again.'
        );
        return false;
      }
    }
    setVipDiamondRecovery({
      status: 'recoverable',
      requestId: idempotencyKey,
      planKey,
      cost,
      commerceIntent,
      message: purchaseWasResumed
        ? 'A Previous Purchase For These Exact Terms Is Protected. Verify Purchase Reuses Its Original Request ID.'
        : null,
    });
    setPendingSpend({
      kind: 'plan',
      planKey,
      title: purchaseWasResumed
        ? `Verify Previous ${plan.name} Purchase`
        : `Pay For ${plan.name} With Diamonds`,
      cost,
      detail: purchaseWasResumed
        ? `This Reuses The Protected Request For ${Number(cost).toLocaleString()} Diamonds. The Server Will Return Its Original Result Without Starting A Different Purchase.`
        : planKey === 'lifetime'
          ? `${cost.toLocaleString()} Diamonds, Once. Your Membership Stops Having An Expiry Date Rather Than Getting A Longer One, And It Never Renews.`
          : `${cost.toLocaleString()} Diamonds For ${planKey === 'yearly' ? '365' : '30'} Days Of VIP. This Extends Any Membership You Already Have Rather Than Replacing It.`,
      commerceIntent,
      idempotencyKey,
      purchaseWasResumed,
    });
    return true;
  };

  // Monthly and yearly use Stripe subscriptions. Lifetime uses a one-time
  // Stripe payment with its own provenance-bound refund and dispute lifecycle.
  const handleVIPSubscribe = async (requestedPlan) => {
    if (processingRef.current) return;
    // The wall's one button names its plan; the plans section buys the selected one.
    const plan = requestedPlan?.interval ? requestedPlan : selectedVIPPlan;

    // Haptic feedback
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(50);
    }

    /* Capability tripwire: never open a card checkout for a term whose complete
       settlement, refund, dispute, and cross-method lifecycle is not enabled. */
    if (plan?.cardCheckoutReady !== true) {
      if (plan?.interval !== 'lifetime') {
        showStoreToast(
          'error',
          'Card Checkout Is Not Verified For This VIP Plan. Please Try Again.'
        );
        return;
      }
      openVipDiamondReview(plan, {
        freshAllowed: vipTier !== 'lifetime',
        freshBlockedMessage: 'Lifetime VIP Already Includes Every VIP Plan.',
      });
      return;
    }

    if (vipTier === 'lifetime') {
      showStoreToast('success', 'Lifetime VIP Already Includes Every VIP Plan.');
      return;
    }

    /* Active 25 To 1,000 Bankroll Challenge players MUST be notified and
       explicitly accept the 1,000 -> 1,500 target increase before accepting
       the $1 First Month VIP promo (Dan, 2026-12-21). */
    const isIntroMonthly =
      !plan?.oneTime && plan?.interval === 'month' && vipIntro.eligible === true;
    if (
      isIntroMonthly &&
      vipIntro.bankrollChallenge?.requiresTargetIncreaseConfirmation === true
    ) {
      const authUser = getAuthUser();
      if (
        !authUser?.id ||
        authUser.id !== committedStoreAccountId ||
        activeStoreAccountRef.current !== authUser.id
      ) {
        router.push(
          vipSignInHref(
            plan.id,
            vipProduct ? vipProductPath(vipProduct.plan, vipProduct.gift) : null
          )
        );
        return;
      }
      setPendingBankrollChallengeVip({
        owner: authUser.id,
        plan,
      });
      return;
    }

    await startStripeCheckout(plan);
  };

  /* REMOVED 2026-09-05 with the Daily Pass: runDailyPassPurchase (the
     150-diamond 24-hour buy) and handleDailyVipCardCheckout (the card-funded
     version, which bought the smallest sufficient diamond package and
     auto-redeemed 150 of them through a `vip_daily` redemption intent).
     Dan: the terms are monthly, yearly and lifetime. Nothing was ever sold on
     the Daily Pass - 0 vip_daily diamond transactions and 0 purchases carrying
     that intent - so no receipt, refund or in-flight settlement depends on
     either function. /api/store/purchase-daily-vip is deleted too.
     order-ledger.js and diamond-liability.js still recognise the `vip_daily`
     transaction type on purpose: they read history, and history does not
     change because a product was retired. */

  const runDiamondPlanPurchase = async (
    planKey,
    idempotencyKey,
    commerceIntent,
    purchaseWasResumed = false
  ) => {
    if (processingRef.current) return;
    const expectedAccountId = commerceIntent?.userId || null;
    const authUser = getAuthUser();
    if (!expectedAccountId || !authUser?.id) {
      showStoreToast('error', 'Please sign in to purchase VIP.');
      return;
    }
    if (authUser.id !== expectedAccountId || activeStoreAccountRef.current !== expectedAccountId) {
      setPendingSpend(null);
      showStoreToast('error', 'Your Signed-In Account Changed. Review This Purchase Again.');
      return false;
    }
    const attemptId = ++vipDiamondAttemptRef.current;
    vipDiamondAbortRef.current?.abort();
    const controller = new AbortController();
    vipDiamondAbortRef.current = controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      vipDiamondAttemptRef.current === attemptId &&
      activeStoreAccountRef.current === expectedAccountId &&
      getAuthUser()?.id === expectedAccountId;
    setStoreProcessing(true);
    try {
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!authorization || !attemptIsCurrent()) {
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }
      const durableRequestId = getOrCreateCommerceRequestId(commerceIntent);
      if (durableRequestId !== idempotencyKey) {
        setPendingSpend((current) =>
          current?.commerceIntent === commerceIntent
            ? { ...current, idempotencyKey: durableRequestId }
            : current
        );
        throw new Error('Secure Purchase Recovery Was Refreshed. Review And Confirm Again.');
      }
      setPendingSpend((current) =>
        current?.commerceIntent === commerceIntent
          ? { ...current, purchaseWasResumed: true }
          : current
      );
      setVipDiamondRecovery({
        status: 'recoverable',
        requestId: durableRequestId,
        planKey,
        cost: commerceIntent.intent.cost,
        commerceIntent,
        message:
          'A Previous Purchase For These Exact Terms Is Protected. Verify Purchase Reuses Its Original Request ID.',
      });
      const offerConfirmation = vipDiamondOfferConfirmation(expectedAccountId, {
        plan: planKey,
        cost: commerceIntent.intent.cost,
      });
      if (!offerConfirmation) {
        throw new Error(
          'The Reviewed VIP Terms Could Not Be Verified. Review This Purchase Again.'
        );
      }
      captureStoreEvent('diamond_purchase_started', {
        route: 'vip',
        product: planKey,
      });
      const res = await boundedCommerceFetch('/api/store/purchase-vip-with-diamonds', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authorization.accessToken}`,
          'Content-Type': 'application/json',
          'x-idempotency-key': durableRequestId,
        },
        signal: controller.signal,
        body: JSON.stringify({ plan: planKey, offerConfirmation }),
      });
      const data = await res.json().catch(() => null);
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!confirmedAuthorization || !attemptIsCurrent()) {
        throw new Error(
          'Your Signed-In Account Changed. The Original Purchase Still Needs Verification.'
        );
      }
      if (!res.ok) {
        const refusal = classifyVipDiamondPurchaseRefusal(res.status, data, {
          accountId: expectedAccountId,
          requestId: durableRequestId,
        });
        // The API returns required/current on a shortfall: say the number
        // rather than a bare failure the member cannot act on.
        const short =
          data?.required != null && data?.current != null
            ? ` You Need ${Number(data.required).toLocaleString()} And Have ${Number(data.current).toLocaleString()}.`
            : '';
        const refusalError = new Error(
          `${data?.error || `Request Failed (${res.status})`}.${short}`
        );
        refusalError.definitive = refusal.definitive;
        refusalError.commerceRefusal = refusal;
        throw refusalError;
      }
      const verifiedPurchase = normalizeVerifiedVipDiamondPurchase(data, {
        accountId: expectedAccountId,
        requestId: durableRequestId,
        plan: planKey,
        cost: commerceIntent.intent.cost,
      });
      if (verifiedPurchase) {
        const purchaseRead = ++storeProfileReadRef.current;
        let replayProfile = null;
        let replayProfileError = null;
        if (verifiedPurchase.idempotent) {
          const { data: profile, error: profileError } = await readOwnProfile(supabase, 'is_vip, vip_tier, vip_expires_at, diamonds, diamond_multiplier', { expectId: expectedAccountId });
          if (!attemptIsCurrent()) return false;
          if (purchaseRead === storeProfileReadRef.current) replayProfile = profile;
          replayProfileError =
            profileError ||
            (!profile ? new Error('Current Marketplace Profile Was Not Found.') : null);
        }
        const recoveryRetired = clearCommerceRequestId({
          ...commerceIntent,
          expectedRequestId: durableRequestId,
        });
        captureStoreEvent('diamond_purchase_complete', {
          route: 'vip',
          product: planKey,
          diamonds_spent: verifiedPurchase.cost,
          idempotent: verifiedPurchase.idempotent,
          recovery_retired: recoveryRetired,
        });
        showStoreToast(
          recoveryRetired && !replayProfileError ? 'success' : 'warning',
          verifiedPurchase.historical
            ? replayProfileError
              ? 'Previous VIP Purchase Verified, But Current Membership Status Could Not Be Refreshed.'
              : 'Previous VIP Purchase Verified. Its Access Period Has Ended.'
            : verifiedPurchase.idempotent && replayProfileError
              ? 'That Purchase Was Already Applied, But Current Membership Status Could Not Be Refreshed.'
              : recoveryRetired
                ? verifiedPurchase.duplicate
                  ? 'That Purchase Was Already Applied. Your Membership Is Active.'
                  : planKey === 'lifetime'
                    ? 'Lifetime VIP Is Active. Your Membership Never Expires.'
                    : `VIP Active. ${verifiedPurchase.daysAdded.toLocaleString()} Days Added.`
                : 'VIP Was Applied And Your Balance Was Updated, But Secure Purchase Recovery Could Not Be Cleared. Do Not Submit This Purchase Again.'
        );
        if (verifiedPurchase.idempotent) {
          if (replayProfile) {
            setIsVip(!!replayProfile.is_vip);
            setVipTier(replayProfile.vip_tier || null);
            setVipExpiresAt(replayProfile.vip_expires_at || null);
            if (replayProfile.diamonds != null) {
              setDiamondBalance(Number(replayProfile.diamonds));
            }
            if (replayProfile.diamond_multiplier != null) {
              setDiamondMultiplier(Number(replayProfile.diamond_multiplier));
            }
          }
        } else {
          setIsVip(true);
          setVipTier(verifiedPurchase.tier);
          setVipExpiresAt(verifiedPurchase.expiresAt);
          setDiamondBalance(verifiedPurchase.newBalance);
        }
        setVipDiamondRecovery((current) =>
          recoveryRetired && current.requestId === durableRequestId
            ? EMPTY_COMMERCE_RECOVERY
            : current
        );
        broadcastSync('smarter_poker_vip_sync', 'refresh_vip');
        broadcastSync(
          'smarter_poker_diamond_sync',
          createWalletSyncEnvelope({
            userId: expectedAccountId,
            balance: verifiedPurchase.newBalance,
            action: 'vip_diamond_purchase',
            tabId: BROADCAST_TAB_ID,
          })
        );
        return true;
      }
      showStoreToast(
        'error',
        'Purchase Status Is Uncertain. Confirm Again To Verify The Original Purchase.'
      );
      return false;
    } catch (e) {
      if (!attemptIsCurrent()) return false;
      const refusal = e?.commerceRefusal;
      if (
        e?.definitive === true &&
        refusal?.responseIsBound === true &&
        refusal?.code === 'OFFER_PRICE_CHANGED'
      ) {
        if (purchaseWasResumed) {
          showStoreToast(
            'warning',
            'An Earlier VIP Purchase Is Still Protected. Verify This Same Purchase To Resolve Its Final Status Before Starting Another.'
          );
          return false;
        }
        const recoveryRetired = clearCommerceRequestId({
          ...commerceIntent,
          expectedRequestId: idempotencyKey,
        });
        if (recoveryRetired) {
          setPendingSpend(null);
          setVipDiamondRecovery(EMPTY_COMMERCE_RECOVERY);
          showStoreToast('error', 'The VIP Price Changed. Reloading The Current Plans For Review.');
          router.reload();
        } else {
          showStoreToast(
            'warning',
            'The VIP Price Changed, But Secure Purchase Recovery Could Not Be Cleared. Verify The Protected Purchase Before Trying Again.'
          );
        }
        return false;
      }
      captureStoreEvent('diamond_purchase_failed', { route: 'vip', product: planKey });
      showStoreToast('error', e.message);
      return false;
    } finally {
      if (vipDiamondAbortRef.current === controller) {
        vipDiamondAbortRef.current = null;
        setStoreProcessing(false);
      }
    }
  };

  /** Stripe Checkout for recurring and one-time card plans. */
  const startStripeCheckout = async (plan, resume = null, options = null) => {
    if (processingRef.current) return false;
    const bankrollChallengeAccepted = options?.bankrollChallengeAccepted === true;
    // Only the plan key is sent; the server resolves the Stripe price ID from
    // its own env config, so the price is never client-controlled.
    const authUser = getAuthUser();
    if (
      !authUser?.id ||
      authUser.id !== committedStoreAccountId ||
      activeStoreAccountRef.current !== authUser.id
    ) {
      router.push(vipSignInHref(plan.id, vipProduct ? vipProductPath(vipProduct.plan, vipProduct.gift) : null));
      return;
    }
    const expectedAccountId = authUser.id;
    const checkoutType = plan.oneTime ? 'vip_lifetime' : 'subscription';
    /* The $1 first month is part of the reviewed terms only when the server
       already told this page the account is eligible. The API re-decides it
       and refuses a checkout whose amount due today differs. */
    const introReviewed = !plan.oneTime && plan.interval === 'month' && vipIntro.eligible === true;
    const welcomeBack = comebackAvailable && !plan.oneTime && plan.interval === 'month';
    const offerConfirmation = plan.oneTime
      ? lifetimeCheckoutOfferConfirmation(expectedAccountId, plan)
      : subscriptionCheckoutOfferConfirmation(
          expectedAccountId,
          introReviewed ? { ...plan, introCents: VIP_INTRO_OFFER.firstPeriodCents }
            : welcomeBack ? { ...plan, comebackCents: VIP_COMEBACK_OFFER.firstPeriodCents } : plan
        );
    if (!offerConfirmation) {
      showStoreToast(
        'error',
        'The Current VIP Offer Could Not Be Verified. Review It And Try Again.'
      );
      return;
    }
    const commerceIntent = {
      scope: `vip-${plan.id}`,
      userId: expectedAccountId,
      paymentMethod: 'card',
      intent: { plan: plan.id },
    };
    let checkoutRequestId = null;
    if (resume && (resume.owner !== expectedAccountId || resume.state !== 'open'
        || resume.plan !== offerConfirmation.plan || resume.due !== offerConfirmation.totalCents)) {
      vipIntro.refresh();
      showStoreToast('error', 'The Offer Changed. Review Your Latest VIP Checkout Again Before Paying.');
      return;
    }
    const attemptId = ++vipCardAttemptRef.current;
    vipCardAbortRef.current?.abort();
    const controller = new AbortController();
    vipCardAbortRef.current = controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      vipCardAttemptRef.current === attemptId &&
      activeStoreAccountRef.current === expectedAccountId &&
      getAuthUser()?.id === expectedAccountId;
    setStoreProcessing(true);
    try {
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!authorization) {
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }
      checkoutRequestId = resume?.requestId || getOrCreateCommerceRequestId(commerceIntent);
      /* A lifetime term is one payment, so it is its own checkout type - the
         server derives Stripe `mode` from this string and a subscription mode
         would renew a membership that never renews. */
      captureStoreEvent('checkout_started', {
        route: 'vip',
        type: checkoutType,
        product: plan.id,
        entry: storedVipSignupEntry() || 'none',
        // The amount due today: $1 when the $1 terms were the terms reviewed.
        ...vipCheckoutAnalytics(plan, introReviewed),
        ...(welcomeBack ? { value_usd: offerConfirmation.totalCents / 100, comeback_offer: true } : {}),
      });
      const response = await boundedCommerceFetch('/api/store/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authorization.accessToken}`,
          'X-Checkout-Request-ID': checkoutRequestId,
          ...(plan.interval === 'month' ? { 'X-VIP-Terms': VIP_MONTHLY_VERSION } : {}),
          ...(resume ? { 'X-VIP-Resume-Session': resume.sessionId } : {}),
          ...(introReviewed && changeCard?.owner === expectedAccountId &&
            changeCard.request === checkoutRequestId ? { 'X-VIP-Change-Card': checkoutRequestId } : {}),
          ...(introReviewed && bankrollChallengeAccepted
            ? { 'X-VIP-Bankroll-Challenge-1500': checkoutRequestId }
            : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          type: checkoutType,
          items: [{ plan: plan.id }],
          offerConfirmation,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!attemptIsCurrent()) return;
      if (!response.ok || !data?.success) {
        const checkoutError = new Error(
          data?.error?.message || `Request Failed (${response.status})`
        );
        checkoutError.code = data?.error?.code || null;
        throw checkoutError;
      }
      const checkoutSession = normalizeVerifiedCheckoutSession(
        data,
        checkoutRequestId,
        offerConfirmation
      );
      if (!checkoutSession || (resume && checkoutSession.sessionId !== resume.sessionId)) {
        throw new Error('Checkout Session Could Not Be Bound To This Purchase Request.');
      }
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!confirmedAuthorization) {
        throw new Error('Your Signed-In Account Changed. The Checkout Link Was Not Opened.');
      }

      if (!attemptIsCurrent()) return;
      captureStoreEvent('checkout_session_created', {
        route: 'vip',
        type: 'subscription',
        product: plan.id,
      });
      // Recheck after analytics so navigation remains the operation's final owned effect.
      if (!attemptIsCurrent()) return;
      // A refusal returns null and navigates nothing. Swallowed, the shopper
      // saw a redirect toast, a re-enabled Buy button and no redirect, with the
      // durable request still claimed. It is an error, so it takes the error path.
      if (!leaveForCheckout(checkoutSession.url)) {
        throw new Error('The Checkout Page Could Not Be Opened. Please Try Again.');
      }
      return true;
    } catch (error) {
      if (!attemptIsCurrent() || error?.name === 'AbortError') return false;
      if (checkoutRequestReplacementRequired(error) && checkoutRequestId) {
        /* An expired Stripe session is definitive: no payment can settle under
           this request anymore. Release only that durable identity so the next
           click can create a fresh session. Ambiguous failures keep it. */
        try {
          replaceCommerceRequestId({ ...commerceIntent, expectedRequestId: checkoutRequestId });
        } catch (replacementError) {
          error = replacementError;
        }
      }
      if (error?.code === 'VIP_INTRO_CHANGE_PAYMENT' && introReviewed) {
        setChangeCard({ owner: expectedAccountId, request: checkoutRequestId });
        return false;
      }
      if (
        error?.code === 'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED' &&
        introReviewed
      ) {
        vipIntro.refresh();
        setPendingBankrollChallengeVip({ owner: expectedAccountId, plan });
        return false;
      }
      if (resume) setFoundCheckout({ owner: expectedAccountId, state: 'unknown' });
      if (['VIP_COMEBACK_OFFER_AVAILABLE', 'VIP_INTRO_OFFER_USED', 'VIP_INTRO_OFFER_AVAILABLE', 'OFFER_CONFIRMATION_MISMATCH'].includes(String(error?.code || ''))) {
        // The price this account is owed changed under the page. Read it again
        // so the label and the next confirmation match what the server charges.
        vipIntro.refresh();
      }
      console.warn('VIP subscription error:', error);
      captureStoreEvent('checkout_failed', { route: 'vip', type: 'subscription' });
      showStoreToast('error', error.message || 'Failed to start VIP checkout. Please try again.');
    } finally {
      if (vipCardAbortRef.current === controller) {
        vipCardAbortRef.current = null;
        setStoreProcessing(false);
      }
    }
  };

  // Merchandise checkout lives in src/components/store/MerchStore.jsx: it talks
  // to /api/store/create-checkout-session (card) and /api/store/purchase-with-diamonds
  // (diamonds) directly, so the page no longer needs a merch purchase handler.

  // ═══ Club Shop: Load items from marketplace API ═══
  const loadClubShop = useCallback(
    async (silent = false) => {
      if (clubShopLoadingRef.current) return;
      const requestedClubId = clubShopClubId;
      const requiredRouteClubId = routeClubId;
      const requestId = ++clubShopLoadRequestRef.current;
      clubShopLoadingRef.current = true;
      setClubShopLoadedAccountId(null);
      if (!silent) setClubShopLoading(true);
      setClubShopError(null);
      setClubShopAccessRefused(false);
      const loadController = new AbortController();
      const loadTimer = setTimeout(() => {
        if (requestId !== clubShopLoadRequestRef.current) return;
        clubShopLoadRequestRef.current += 1;
        clubShopLoadingRef.current = false;
        loadController.abort();
        setClubShopLoadedAccountId(null);
        setClubShopLoading(false);
        setClubShopLoaded(true);
        setClubShopError('The Club Shop Timed Out. Please Try Again.');
      }, CLUB_SHOP_LOAD_TIMEOUT_MS);
      clubShopLoadTimerRef.current = loadTimer;
      try {
        const expectedAccountId = committedStoreAccountId;
        if (!expectedAccountId) {
          clubShopLoadingRef.current = false;
          setClubShopLoading(false);
          setClubShopLoaded(true);
          return;
        }
        const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
          signal: loadController.signal,
        });
        if (!authorization) {
          throw new Error('Your Signed-In Account Changed. Reload The Club Shop.');
        }
        // Resolve membership on the server. Direct browser-to-Supabase membership
        // reads can be delayed or blocked independently of the authenticated API,
        // which previously left the storefront unusable even while Orders worked.
        const query = requestedClubId ? `?clubId=${encodeURIComponent(requestedClubId)}` : '';
        const response = await fetch(`/api/club-arena/marketplace-items${query}`, {
          headers: { Authorization: `Bearer ${authorization.accessToken}` },
          signal: loadController.signal,
        });
        if (requestId !== clubShopLoadRequestRef.current) return;
        if (response.status === 403) {
          setClubShopAccessRefused(true);
          setClubShopError(
            'Club Membership Required. Your Signed-In Account Is Not A Member Of This Club.'
          );
          setClubShopLoaded(true);
          return;
        }
        if (!response.ok) throw new Error(`Failed to load club shop (${response.status})`);
        const data = await response.json();
        if (requestId !== clubShopLoadRequestRef.current) return;
        if (!data?.success) throw new Error(data?.error || 'Failed to load club shop');
        const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
          signal: loadController.signal,
        });
        const verifiedAccountId = normalizeVerifiedClubShopAccountId(
          data.accountId,
          expectedAccountId
        );
        if (requestId !== clubShopLoadRequestRef.current) return;
        if (!confirmedAuthorization || !verifiedAccountId) {
          throw new Error('The Club Shop Catalog Could Not Be Bound To Your Current Account.');
        }
        const verifiedBalance =
          Number.isSafeInteger(data.balance) ? data.balance : null;
        const verifiedItems = normalizeVerifiedClubShopItems(data.items, verifiedBalance);
        const verifiedPurchases = normalizeVerifiedClubShopPurchases(data.purchases);
        const verifiedContext = normalizeVerifiedClubShopContext(
          data.clubId ?? null,
          data.role ?? null
        );
        if (!verifiedItems || !verifiedPurchases || !verifiedContext || verifiedBalance === null) {
          throw new Error('The Club Shop Returned An Unverified Catalog Response.');
        }
        const targetClub = verifiedContext.clubId;
        if (
          (requestedClubId && targetClub !== requestedClubId) ||
          (requiredRouteClubId && targetClub !== requiredRouteClubId)
        ) {
          throw new Error('The Club Shop Catalog Did Not Match The Requested Club.');
        }
        if (targetClub) setClubShopClubId(targetClub);

        setClubShopError(null);
        setClubShopItems(
          verifiedItems.map((i) => {
            const listPrice = i.list_price;
            const effectivePrice = i.effective_price;
            return {
              ...i,
              catalog_name: i.name,
              club_id: targetClub,
              name: marketplaceCopy(i.name),
              description: marketplaceCopy(i.description),
              category: marketplaceCopy(i.category),
              is_active: true,
              list_price: listPrice,
              price: effectivePrice,
              on_sale: i.on_sale === true || effectivePrice < listPrice,
              available: i.available === true,
              availability_reason: i.availability_reason || null,
              card_checkout_reason: i.card_checkout_reason || null,
              card_quote: i.card_quote,
              purchase_count: i.purchase_count || 0,
            };
          })
        );
        setClubShopPurchases(verifiedPurchases);
        setClubDiamondBalance(verifiedBalance);
        setClubShopRole(verifiedContext.role);
        setClubShopLoadedAccountId(verifiedAccountId);
        setClubShopLoaded(true);
      } catch (err) {
        if (requestId !== clubShopLoadRequestRef.current) return;
        setClubShopLoadedAccountId(null);
        console.warn('[Club Shop]', err);
        setClubShopError('The Club Shop Could Not Be Loaded. Please Try Again.');
        setClubShopLoaded(true);
      } finally {
        clearTimeout(loadTimer);
        if (clubShopLoadTimerRef.current === loadTimer) clubShopLoadTimerRef.current = null;
        if (requestId === clubShopLoadRequestRef.current) {
          clubShopLoadingRef.current = false;
          setClubShopLoading(false);
        }
      }
    },
    [clubShopClubId, committedStoreAccountId, routeClubId]
  );

  const clubShopSnapshotOwned = Boolean(
    committedStoreAccountId &&
    clubShopLoaded &&
    clubShopLoadedAccountId === committedStoreAccountId &&
    (!routeClubId || clubShopClubId === routeClubId)
  );
  const visibleClubShopItems = clubShopSnapshotOwned ? clubShopItems : EMPTY_CLUB_SHOP_COLLECTION;
  const visibleClubShopPurchases = clubShopSnapshotOwned
    ? clubShopPurchases
    : EMPTY_CLUB_SHOP_COLLECTION;
  const visibleClubDiamondBalance =
    clubShopSnapshotOwned && clubShopClubId ? clubDiamondBalance : null;
  const visibleClubShopRole = clubShopSnapshotOwned ? clubShopRole : 'player';

  const openClubPurchaseReview = (item) => {
    if (!item || clubShopProcessingRef.current) return false;
    const authUser = getAuthUser();
    const targetClubId = item.clubId || item.club_id || clubShopClubId;
    const currentItem = visibleClubShopItems.find((candidate) => candidate.id === item.id);
    if (!authUser?.id || !targetClubId) {
      showStoreToast('error', 'Please Sign In To Buy Club Shop Items.');
      return false;
    }
    if (
      !clubShopSnapshotOwned ||
      authUser.id !== committedStoreAccountId ||
      clubShopLoadedAccountId !== authUser.id ||
      targetClubId !== clubShopClubId ||
      (routeClubId && targetClubId !== routeClubId) ||
      clubShopPurchaseOwnerRef.current.accountId !== authUser.id ||
      clubShopPurchaseOwnerRef.current.clubId !== targetClubId ||
      !currentItem ||
      currentItem.club_id !== targetClubId ||
      currentItem.price !== item.price
    ) {
      showStoreToast('error', 'The Club Shop Changed. Reload The Current Club Before Purchasing.');
      return false;
    }
    const commerceIntent = clubDiamondCommerceIntent(
      `club-${currentItem.id}`,
      currentItem,
      authUser.id,
      targetClubId
    );
    if (!commerceIntent) {
      showStoreToast('error', 'The Current Club Offer Could Not Be Verified. Reload The Shop.');
      return false;
    }
    let recovery;
    try {
      recovery = inspectCommerceRequestRecovery(commerceIntent);
    } catch (error) {
      showStoreToast(
        'error',
        error?.message || 'Secure Purchase Recovery Is Unavailable. Please Try Again.'
      );
      return false;
    }
    if (recovery.status === 'terms-changed') {
      setClubDiamondRecoveryByItem((current) => ({
        ...current,
        [currentItem.id]: {
          ...recovery,
          commerceIntent,
          message: PROTECTED_TERMS_CHANGED_MESSAGE,
        },
      }));
      showStoreToast('error', PROTECTED_TERMS_CHANGED_MESSAGE);
      return false;
    }
    const purchaseWasResumed = recovery.status === 'recoverable';
    if (!purchaseWasResumed) {
      if (currentItem.available !== true) {
        showStoreToast('error', 'This Item Is Not Available For Purchase.');
        return false;
      }
      const diamondProjection = getClubDiamondPurchaseProjection(
        currentItem.price,
        visibleClubDiamondBalance
      );
      if (
        Number(currentItem.price) !== 0 &&
        (!diamondProjection || diamondProjection.hasDebt || diamondProjection.shortfall > 0)
      ) {
        showStoreToast('error', 'Your Verified Diamond Balance Cannot Fund This Purchase.');
        return false;
      }
    }
    let purchaseRequestId = recovery.requestId;
    if (!purchaseWasResumed) {
      try {
        purchaseRequestId = getOrCreateCommerceRequestId(commerceIntent);
      } catch (error) {
        showStoreToast(
          'error',
          error?.message || 'Secure Purchase Recovery Is Unavailable. Please Try Again.'
        );
        return false;
      }
    }
    setClubDiamondRecoveryByItem((current) => ({
      ...current,
      [currentItem.id]: {
        status: 'recoverable',
        requestId: purchaseRequestId,
        commerceIntent,
        message: purchaseWasResumed
          ? 'A Previous Purchase For These Exact Terms Is Protected. Verify Purchase Reuses Its Original Request ID.'
          : null,
      },
    }));
    setClubShopBuyTarget({
      ...currentItem,
      clubId: targetClubId,
      commerceIntent,
      purchaseRequestId,
      purchaseWasResumed,
    });
    return true;
  };

  // ═══ Club Shop: Purchase handler ═══
  const handleClubPurchase = async (purchaseTarget = clubShopBuyTarget) => {
    const targetClubId = purchaseTarget?.clubId || purchaseTarget?.club_id || clubShopClubId;
    if (!purchaseTarget || !targetClubId || clubShopProcessingRef.current) return;
    const authUser = getAuthUser();
    const reviewedIntent = purchaseTarget.commerceIntent?.intent;
    const currentItem = visibleClubShopItems.find(
      (candidate) => candidate.id === purchaseTarget.id
    );
    if (
      !authUser?.id ||
      !clubShopSnapshotOwned ||
      authUser.id !== committedStoreAccountId ||
      clubShopLoadedAccountId !== authUser.id ||
      targetClubId !== clubShopClubId ||
      (routeClubId && targetClubId !== routeClubId) ||
      clubShopPurchaseOwnerRef.current.accountId !== authUser.id ||
      clubShopPurchaseOwnerRef.current.clubId !== targetClubId ||
      !currentItem ||
      currentItem.club_id !== targetClubId ||
      currentItem.price !== Number(purchaseTarget.price) ||
      purchaseTarget.commerceIntent?.userId !== authUser.id ||
      reviewedIntent?.clubId !== targetClubId ||
      reviewedIntent?.itemId !== purchaseTarget.id ||
      reviewedIntent?.expectedPrice !== Number(purchaseTarget.price)
    ) {
      setClubShopBuyTarget(null);
      showStoreToast('error', 'Your Signed-In Account Changed. Review This Purchase Again.');
      return;
    }
    const expectedAccountId = authUser.id;
    const expectedClubId = targetClubId;
    let recovery;
    try {
      recovery = inspectCommerceRequestRecovery(purchaseTarget.commerceIntent);
    } catch (error) {
      showStoreToast(
        'error',
        error?.message || 'Secure Purchase Recovery Is Unavailable. Please Try Again.'
      );
      return;
    }
    if (
      recovery.status !== 'recoverable' ||
      recovery.requestId !== purchaseTarget.purchaseRequestId
    ) {
      showStoreToast(
        'error',
        recovery.status === 'terms-changed'
          ? PROTECTED_TERMS_CHANGED_MESSAGE
          : 'The Protected Purchase Identity Changed. Review The Current Offer Again.'
      );
      return;
    }
    const purchaseWasResumed = purchaseTarget.purchaseWasResumed === true;
    if (!purchaseWasResumed) {
      if (purchaseTarget.available !== true) {
        showStoreToast('error', 'This Item Is Not Available For Purchase.');
        return;
      }
      const diamondProjection = getClubDiamondPurchaseProjection(
        purchaseTarget.price,
        visibleClubDiamondBalance
      );
      if (
        Number(purchaseTarget.price) !== 0 &&
        (!diamondProjection || diamondProjection.hasDebt || diamondProjection.shortfall > 0)
      ) {
        showStoreToast('error', 'Your Verified Diamond Balance Cannot Fund This Purchase.');
        return;
      }
    }
    const attemptId = ++clubShopPurchaseAttemptRef.current;
    clubShopPurchaseAbortRef.current?.abort();
    const controller = new AbortController();
    clubShopPurchaseAbortRef.current = controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      clubShopPurchaseAttemptRef.current === attemptId &&
      clubShopPurchaseOwnerRef.current.accountId === expectedAccountId &&
      clubShopPurchaseOwnerRef.current.clubId === expectedClubId &&
      getAuthUser()?.id === expectedAccountId;
    setClubProcessing(true);
    try {
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!authorization) {
        setClubShopBuyTarget(null);
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }

      const idempotencyKey = getOrCreateCommerceRequestId(purchaseTarget.commerceIntent);
      if (idempotencyKey !== purchaseTarget.purchaseRequestId) {
        setClubShopBuyTarget((current) =>
          current?.commerceIntent === purchaseTarget.commerceIntent
            ? { ...current, purchaseRequestId: idempotencyKey }
            : current
        );
        throw new Error('Secure Purchase Recovery Was Refreshed. Review And Confirm Again.');
      }
      setClubShopBuyTarget((current) =>
        current?.purchaseRequestId === idempotencyKey
          ? { ...current, purchaseWasResumed: true }
          : current
      );
      captureStoreEvent('club_purchase_started', {
        route: 'club-shop',
        product: purchaseTarget.id,
        diamonds_spent: Number(purchaseTarget.price || 0),
        currency: 'diamonds',
      });
      const response = await boundedCommerceFetch('/api/club-arena/marketplace-purchase', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authorization.accessToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          clubId: targetClubId,
          itemId: purchaseTarget.id,
          expectedPrice: Number(purchaseTarget.price),
        }),
      });
      const responseData = await response
        .json()
        .catch(() => ({ success: false, error: `HTTP ${response.status}` }));
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!confirmedAuthorization) {
        const accountChangedError = new Error(
          'Your Signed-In Account Changed. The Original Purchase Still Needs Verification.'
        );
        accountChangedError.ambiguous = true;
        throw accountChangedError;
      }
      if (!response.ok || !responseData.success) {
        const refusal = classifyClubPurchaseRefusal(response.status, responseData, {
          accountId: expectedAccountId,
          requestId: idempotencyKey,
        });
        if (refusal.refreshInventory) {
          setClubShopBuyTarget(null);
          clubShopLoadingRef.current = false;
          await loadClubShop(true);
        }
        const purchaseError = new Error(
          'Purchase Status Is Uncertain. Confirm Again To Verify The Original Purchase.'
        );
        purchaseError.ambiguous = true;
        throw purchaseError;
      }

      const verifiedPurchase = normalizeVerifiedClubPurchaseSuccess(responseData, {
        accountId: expectedAccountId,
        requestId: idempotencyKey,
        clubId: targetClubId,
        itemId: purchaseTarget.id,
        name: purchaseTarget.catalog_name,
        itemType: purchaseTarget.item_type,
        price: purchaseTarget.price,
      });
      if (!verifiedPurchase) {
        const verificationError = new Error(
          'Purchase Status Is Uncertain. Confirm Again To Verify The Original Purchase.'
        );
        verificationError.ambiguous = true;
        throw verificationError;
      }
      if (!attemptIsCurrent()) return;

      const pricePaid = verifiedPurchase.pricePaid;
      const recoveryRetired = clearCommerceRequestId({
        ...purchaseTarget.commerceIntent,
        expectedRequestId: idempotencyKey,
      });
      if (recoveryRetired) {
        setClubDiamondRecoveryByItem((current) => ({
          ...current,
          [purchaseTarget.id]: EMPTY_COMMERCE_RECOVERY,
        }));
      }
      if (!recoveryRetired) {
        showStoreToast(
          'warning',
          'The Purchase Was Verified, But Secure Recovery Could Not Be Cleared. Do Not Submit It Again Until The Store Refreshes.'
        );
      }
      captureStoreEvent('club_purchase_complete', {
        route: 'club-shop',
        product: purchaseTarget.id,
        diamonds_spent: pricePaid,
        currency: verifiedPurchase.currency,
      });
      setClubShopSuccess(
        `Purchased ${marketplaceCopy(purchaseTarget.name)} For ${pricePaid.toLocaleString()} Diamonds!`
      );
      if (clubShopSuccessTimerRef.current) clearTimeout(clubShopSuccessTimerRef.current);
      clubShopSuccessTimerRef.current = setTimeout(() => setClubShopSuccess(null), 2500);
      setClubDiamondBalance(verifiedPurchase.newBalance);
      // The Club Shop spends the platform diamond wallet, so notify the same
      // cross-tab channel as every other diamond purchase.
      broadcastSync(
        'smarter_poker_diamond_sync',
        createWalletSyncEnvelope({
          userId: expectedAccountId,
          balance: verifiedPurchase.newBalance,
          action: 'club_shop_purchase',
          tabId: BROADCAST_TAB_ID,
        })
      );
      setClubShopBuyTarget(null);
      clubShopLoadingRef.current = false;
      loadClubShop(true);
    } catch (err) {
      if (!attemptIsCurrent() || err?.name === 'AbortError') return;
      captureStoreEvent('club_purchase_failed', { route: 'club-shop' });
      showStoreToast(
        'error',
        err?.ambiguous || err?.code === 'COMMERCE_REQUEST_TIMEOUT'
          ? 'Purchase Status Is Uncertain. Confirm Again To Verify The Original Purchase.'
          : err.message || 'Purchase Failed'
      );
    } finally {
      if (clubShopPurchaseAbortRef.current === controller) {
        clubShopPurchaseAbortRef.current = null;
        setClubProcessing(false);
      }
    }
  };

  const handleClubCardCheckout = async (item) => {
    if (!item || clubShopCardProcessingId || clubShopProcessingRef.current) return;
    const expectedAccountId = committedStoreAccountId;
    const expectedClubId = clubShopClubId;
    const currentItem = visibleClubShopItems.find((candidate) => candidate.id === item.id);
    if (!expectedAccountId || !clubShopClubId) {
      showStoreToast('error', 'Please Sign In To Buy Club Shop Items.');
      return;
    }
    if (
      !clubShopSnapshotOwned ||
      clubShopLoadedAccountId !== expectedAccountId ||
      getAuthUser()?.id !== expectedAccountId ||
      clubShopPurchaseOwnerRef.current.accountId !== expectedAccountId ||
      clubShopPurchaseOwnerRef.current.clubId !== expectedClubId ||
      (routeClubId && expectedClubId !== routeClubId) ||
      !currentItem ||
      currentItem.club_id !== expectedClubId ||
      currentItem.price !== item.price
    ) {
      showStoreToast('error', 'The Club Shop Changed. Reload The Current Club Before Purchasing.');
      return;
    }
    if (Number(visibleClubDiamondBalance) < 0) {
      showStoreToast(
        'error',
        'Card Checkout Is Paused Until Your Diamond Wallet Returns To Zero Or Above.'
      );
      return;
    }
    if (currentItem.available !== true) {
      showStoreToast('error', 'This Item Is Not Available For Purchase.');
      return;
    }
    const cardQuote = normalizeClubCardQuote(currentItem.card_quote);
    if (!cardQuote) {
      showStoreToast('error', 'This Item Is Above The Current Card Checkout Limit.');
      return;
    }
    const offerConfirmation = clubCardCheckoutOfferConfirmation(
      expectedAccountId,
      [
        {
          packageId: cardQuote.packageId,
          quantity: cardQuote.quantity,
          unitCents: cardQuote.unitPriceCents,
          diamonds: cardQuote.baseDiamonds,
          bonus: cardQuote.bonusDiamonds,
        },
      ],
      {
        clubId: expectedClubId,
        itemId: currentItem.id,
        itemPriceDiamonds: Number(currentItem.price),
        cardChargeCents: cardQuote.cardChargeCents,
      }
    );
    if (
      !offerConfirmation ||
      offerConfirmation.totalCents !== cardQuote.cardChargeCents ||
      offerConfirmation.totalDiamonds + offerConfirmation.totalBonus !== cardQuote.diamondsPurchased
    ) {
      showStoreToast(
        'error',
        'The Current Card Funding Quote Could Not Be Verified. Reload The Shop.'
      );
      return;
    }
    const commerceIntent = {
      scope: `club-card-${currentItem.id}`,
      userId: expectedAccountId,
      paymentMethod: 'card',
      intent: {
        clubId: expectedClubId,
        itemId: currentItem.id,
      },
    };
    let checkoutRequestId = null;
    const attemptId = ++clubShopCardAttemptRef.current;
    clubShopCardAbortRef.current?.abort();
    const controller = new AbortController();
    clubShopCardAbortRef.current = controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      clubShopCardAttemptRef.current === attemptId &&
      clubShopPurchaseOwnerRef.current.accountId === expectedAccountId &&
      clubShopPurchaseOwnerRef.current.clubId === expectedClubId &&
      getAuthUser()?.id === expectedAccountId;
    setClubShopCardProcessingId(currentItem.id);
    try {
      const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!authorization) {
        throw new Error('Your Signed-In Account Changed. Review This Purchase Again.');
      }
      checkoutRequestId = getOrCreateCommerceRequestId(commerceIntent);
      captureStoreEvent('checkout_started', {
        route: 'club-shop',
        type: 'card-funded-item',
        product: currentItem.id,
        value_usd: cardQuote.cardCharge,
      });
      const origin = window.location.origin;
      const response = await boundedCommerceFetch('/api/store/create-checkout-session', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authorization.accessToken}`,
          'Content-Type': 'application/json',
          'X-Checkout-Request-ID': checkoutRequestId,
        },
        signal: controller.signal,
        body: JSON.stringify({
          type: 'diamonds',
          items: [{ packageId: cardQuote.packageId, quantity: cardQuote.quantity }],
          offerConfirmation,
          redemptionIntent: {
            kind: 'club_shop',
            clubId: expectedClubId,
            itemId: currentItem.id,
            expectedPrice: Number(currentItem.price),
            expectedCardChargeCents: cardQuote.cardChargeCents,
          },
          successUrl: `${origin}${TAB_ROUTES['club-shop']}?clubId=${encodeURIComponent(expectedClubId)}&success=true&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}${TAB_ROUTES['club-shop']}?clubId=${encodeURIComponent(expectedClubId)}&canceled=true`,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!attemptIsCurrent()) return;
      if (!response.ok || !data?.success) {
        const checkoutError = new Error(data?.error?.message || 'Could Not Start Card Checkout.');
        checkoutError.code = data?.error?.code || null;
        throw checkoutError;
      }
      const checkoutSession = normalizeVerifiedCheckoutSession(
        data,
        checkoutRequestId,
        offerConfirmation
      );
      if (!checkoutSession) {
        throw new Error('Checkout Session Could Not Be Bound To This Purchase Request.');
      }
      const confirmedAuthorization = await getVerifiedCheckoutAuthorization(expectedAccountId, {
        signal: controller.signal,
      });
      if (!attemptIsCurrent()) return;
      if (!confirmedAuthorization) {
        throw new Error('Your Signed-In Account Changed. The Checkout Link Was Not Opened.');
      }
      if (!attemptIsCurrent()) return;
      // A refusal returns null and navigates nothing. Swallowed, the shopper
      // saw a redirect toast, a re-enabled Buy button and no redirect, with the
      // durable request still claimed. It is an error, so it takes the error path.
      if (!leaveForCheckout(checkoutSession.url)) {
        throw new Error('The Checkout Page Could Not Be Opened. Please Try Again.');
      }
    } catch (error) {
      if (!attemptIsCurrent() || error?.name === 'AbortError') return;
      if (checkoutRequestReplacementRequired(error) && checkoutRequestId) {
        try {
          replaceCommerceRequestId({ ...commerceIntent, expectedRequestId: checkoutRequestId });
        } catch (replacementError) {
          error = replacementError;
        }
      }
      if (CLUB_CARD_REFRESH_CODES.has(error?.code)) {
        clubShopLoadingRef.current = false;
        await loadClubShop(true);
        if (!attemptIsCurrent()) return;
      }
      showStoreToast('error', error.message || 'Could Not Start Card Checkout.');
    } finally {
      if (clubShopCardAbortRef.current === controller) {
        clubShopCardAbortRef.current = null;
        setClubShopCardProcessingId(null);
      }
    }
  };

  useEffect(() => {
    if (activeTab !== 'club-shop' || !['complete', 'review'].includes(checkoutReturn?.status))
      return;
    loadClubShop(true);
  }, [activeTab, checkoutReturn?.status, loadClubShop]);

  // ═══ Club Shop: Admin: load all items (active + hidden) ═══
  const loadClubShopAdmin = useCallback(async () => {
    const requestAccountId = committedStoreAccountId;
    const requestClubId = clubShopClubId;
    if (
      !clubShopSnapshotOwned ||
      !requestAccountId ||
      !requestClubId ||
      clubShopAdminLoadingRef.current ||
      !['owner', 'admin'].includes(visibleClubShopRole) ||
      (routeClubId && requestClubId !== routeClubId) ||
      getAuthUser()?.id !== requestAccountId
    ) {
      return false;
    }
    const controller = new AbortController();
    let timedOut = false;
    const requestIsCurrent = () =>
      clubShopPurchaseOwnerRef.current.accountId === requestAccountId &&
      clubShopPurchaseOwnerRef.current.clubId === requestClubId &&
      getAuthUser()?.id === requestAccountId;
    clubShopAdminAbortRef.current?.abort();
    clubShopAdminAbortRef.current = controller;
    clubShopAdminLoadingRef.current = true;
    setClubShopAdminLoading(true);
    setClubShopAdminError(null);
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12000);
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Please sign in again to manage the Club Shop.');
      if (controller.signal.aborted) return false;
      const response = await fetch(
        `/api/club-arena/manage-shop?clubId=${encodeURIComponent(requestClubId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        }
      );
      const data = await response.json().catch(() => ({}));
      if (controller.signal.aborted || !requestIsCurrent()) {
        return false;
      }
      if (!response.ok || !data.success) {
        throw new Error(data.error || `The operator report failed (${response.status}).`);
      }
      if (
        !Array.isArray(data.items) ||
        !data.report ||
        typeof data.report.complete !== 'boolean' ||
        !data.report.diamondTotals ||
        !data.report.legacyChipTotals
      ) {
        throw new Error('The operator report returned an invalid response. Please retry.');
      }
      const itemsWithCounts = data.items.map((i) => ({
        ...i,
        price: Number(i.price) || 0,
        purchase_count: Number(i.purchase_count) || 0,
        refunded_purchase_count: Number(i.refunded_purchase_count) || 0,
        net_purchase_count: Number(i.net_purchase_count) || 0,
        revenue: Number(i.revenue) || 0,
      }));
      setClubShopAdminItems(itemsWithCounts);
      setClubShopAdminReport(data.report || null);
      setClubShopMaximumCardFundedPrice(
        Number.isSafeInteger(data.maximumCardFundedPrice) && data.maximumCardFundedPrice > 0
          ? data.maximumCardFundedPrice
          : null
      );
      setClubShopAdminLoaded(true);
      return true;
    } catch (err) {
      if (!requestIsCurrent() || (controller.signal.aborted && !timedOut)) return false;
      console.warn('[Club Shop Admin]', err);
      setClubShopAdminItems([]);
      setClubShopAdminReport(null);
      setClubShopMaximumCardFundedPrice(null);
      setClubShopAdminError(
        timedOut
          ? 'The verified sales ledger timed out. Check your connection and retry.'
          : err.message || 'The verified Club Shop sales report could not be loaded.'
      );
      setClubShopAdminLoaded(true);
      return false;
    } finally {
      clearTimeout(timeout);
      if (clubShopAdminAbortRef.current === controller) {
        clubShopAdminAbortRef.current = null;
        clubShopAdminLoadingRef.current = false;
        setClubShopAdminLoading(false);
      }
    }
  }, [
    clubShopClubId,
    clubShopSnapshotOwned,
    committedStoreAccountId,
    routeClubId,
    visibleClubShopRole,
  ]);

  useEffect(() => {
    clubShopAdminAbortRef.current?.abort();
    clubShopAdminAbortRef.current = null;
    clubShopAdminLoadingRef.current = false;
    setClubShopAdminLoading(false);
    setClubShopAdminLoaded(false);
    setClubShopAdminItems([]);
    setClubShopAdminReport(null);
    setClubShopMaximumCardFundedPrice(null);
    setClubShopAdminError(null);
    setClubShopEditingItemId(null);
  }, [clubShopClubId]);

  useEffect(
    () => () => {
      clubShopAdminAbortRef.current?.abort();
    },
    []
  );

  // `fields` carries the operator's edited values for `action: 'update'`, which
  // is the only action with a body beyond the ids. It is shaped by
  // buildClubShopItemUpdatePayload and contains no computed price and no
  // authority claim: the server re-reads the row and decides.
  const handleClubShopAdminAction = useCallback(
    async (action, item, fields = null) => {
      if (!item?.id || !item?.club_id || clubShopAdminActionRef.current) return;
      const expectedAccountId = committedStoreAccountId;
      const expectedClubId = clubShopClubId;
      if (
        !clubShopSnapshotOwned ||
        !expectedAccountId ||
        !expectedClubId ||
        !['owner', 'admin'].includes(visibleClubShopRole) ||
        item.club_id !== expectedClubId ||
        (routeClubId && expectedClubId !== routeClubId) ||
        clubShopPurchaseOwnerRef.current.accountId !== expectedAccountId ||
        clubShopPurchaseOwnerRef.current.clubId !== expectedClubId ||
        getAuthUser()?.id !== expectedAccountId
      ) {
        showStoreToast('error', 'The Club Shop Changed. Reload The Current Club Before Managing.');
        return;
      }
      if (isThrowableAdminItem(item)) {
        // Creating, splitting, hiding and deleting a throwable offer stay
        // refused for every throwable row. Only the one canonical pack keeps
        // editable commercial terms, the way the retired Manage tab had it;
        // historical Tomato/Snowball/Egg rows are receipts and never rewritten.
        if (action !== 'update') {
          showStoreToast(
            'warning',
            'Throwable Offers Are Platform Managed And Cannot Be Hidden Or Deleted.'
          );
          return;
        }
        if (!isCanonicalAllThrowablesAdminItem(item)) {
          showStoreToast(
            'warning',
            'Historical Throwable Rows Are Preserved For Receipts And Cannot Be Edited.'
          );
          return;
        }
      }
      if (action === 'delete') {
        // club_shop_purchases.item_id is ON DELETE CASCADE, so a hard delete of
        // a sold item erases the club's purchase history. The server refuses it
        // too; this refuses it before a confirmation is spent on it.
        const deleteGuard = clubShopItemDeleteGuard(item);
        if (!deleteGuard.canDelete) {
          showStoreToast('warning', deleteGuard.reason);
          return;
        }
      }
      if (action === 'update' && (!fields || fields.itemId !== item.id)) {
        showStoreToast('error', 'The Club Shop Changed. Reload The Current Club Before Managing.');
        return;
      }
      const actionAttemptId = ++clubShopAdminActionAttemptRef.current;
      const actionIsCurrent = () =>
        clubShopAdminActionAttemptRef.current === actionAttemptId &&
        clubShopPurchaseOwnerRef.current.accountId === expectedAccountId &&
        clubShopPurchaseOwnerRef.current.clubId === expectedClubId &&
        getAuthUser()?.id === expectedAccountId;
      setClubShopAdminAction(item.id);
      try {
        // The in-place editor is the only action with fields beyond the ids, and
        // manage-shop is the only route that accepts them (sale price, per-member
        // limit, availability window and sort order). It is also the route the
        // retired Club Arena Manage tab wrote through, and it requires a durable
        // request key: a fresh one per save, because a later save of the SAME row
        // carries different values and must not replay the earlier response.
        const isUpdate = action === 'update';
        let token;
        if (isUpdate) {
          const authorization = await getVerifiedCheckoutAuthorization(expectedAccountId);
          if (!actionIsCurrent()) return;
          if (!authorization) {
            throw new Error('Your Signed-In Account Changed. Review These Changes Again.');
          }
          token = authorization.accessToken;
        } else {
          token = getAccessToken();
        }
        if (!token) throw new Error('Not authenticated');
        const response = await fetch(
          isUpdate ? '/api/club-arena/manage-shop' : '/api/club-arena/shop-items',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              ...(isUpdate ? { 'X-Idempotency-Key': clubShopOperatorRequestId() } : {}),
            },
            body: JSON.stringify(
              isUpdate
                ? { ...fields, action: 'update', clubId: item.club_id, itemId: item.id }
                : { action, clubId: item.club_id, itemId: item.id }
            ),
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!actionIsCurrent()) {
          return;
        }
        if (!response.ok || !data.success) {
          const message = data.hasSales
            ? 'Items With Purchase History Cannot Be Deleted. Hide This Item Instead.'
            : data.error || `HTTP ${response.status}`;
          throw new Error(message);
        }
        if (action === 'delete') {
          setClubShopDeleteTarget(null);
          showStoreToast(
            'success',
            `${marketplaceCopy(item.name)} Was Removed From The Club Shop.`
          );
        }
        if (isUpdate) {
          setClubShopEditingItemId(null);
          showStoreToast('success', `${marketplaceCopy(item.name)} Was Updated.`);
        }
        await Promise.all([loadClubShopAdmin(), loadClubShop(true)]);
      } catch (error) {
        if (!actionIsCurrent()) return;
        showStoreToast('error', error.message || 'The Club Shop Item Could Not Be Updated.');
      } finally {
        if (clubShopAdminActionAttemptRef.current === actionAttemptId) {
          setClubShopAdminAction(null);
        }
      }
    },
    [
      clubShopClubId,
      clubShopSnapshotOwned,
      committedStoreAccountId,
      loadClubShop,
      loadClubShopAdmin,
      routeClubId,
      setClubShopAdminAction,
      visibleClubShopRole,
    ]
  );

  const clubShopIsAdmin = ['owner', 'admin'].includes(visibleClubShopRole);

  // ═══ Club Shop: an operator demoted mid-session ═══
  // The Manage button disappears with the role, but the sub-view it selected
  // does not, so a demoted operator was left reading an empty panel under two
  // remaining buttons. Only act once the role is actually known: an in-flight
  // refresh drops `clubShopSnapshotOwned` for a moment and is not a demotion.
  useEffect(() => {
    if (!clubShopSnapshotOwned || clubShopIsAdmin) return;
    setClubShopSubTab((current) => (current === 'manage' ? 'store' : current));
  }, [clubShopIsAdmin, clubShopSnapshotOwned]);

  // ═══ Club Shop: ?view= deep link ═══
  // The sub-view lives in component state, so a link cannot reach it without
  // this. The route-identity and account effects above deliberately reset the
  // sub-view to 'store', and the operator role only arrives with the club shop
  // snapshot, so the request is re-applied per identity rather than set once:
  // `resolveClubShopDeepLinkSubTab` withholds 'manage' until the role is known
  // and gives a non-operator the storefront instead of an empty panel.
  const requestedClubShopView = normalizeClubShopDeepLinkView(router.query.view);
  const clubShopViewRequestRef = useRef(null);
  useEffect(() => {
    if (!router.isReady || activeTab !== 'club-shop' || !requestedClubShopView) return;
    const requestIdentity = [
      requestedClubShopView,
      committedStoreAccountId || '',
      clubShopClubId || '',
    ].join('|');
    if (clubShopViewRequestRef.current === requestIdentity) return;
    const resolution = resolveClubShopDeepLinkSubTab(requestedClubShopView, {
      isAdmin: clubShopIsAdmin,
      roleResolved: clubShopSnapshotOwned,
    });
    if (!resolution.settled) return;
    clubShopViewRequestRef.current = requestIdentity;
    setClubShopSubTab(resolution.subTab);
    // Landing on Manage loads the operator report the way clicking it does.
    if (resolution.loadAdmin && !clubShopAdminLoaded) loadClubShopAdmin();
  }, [
    activeTab,
    clubShopAdminLoaded,
    clubShopClubId,
    clubShopIsAdmin,
    clubShopSnapshotOwned,
    committedStoreAccountId,
    loadClubShopAdmin,
    requestedClubShopView,
    router.isReady,
  ]);

  // ═══ Club Shop: Auto-load when tab is restored/deep-linked ═══
  // activeTab is persisted, so a user can land directly on 'club-shop'
  // without ever clicking the tab button (which is the only other trigger).
  useEffect(() => {
    if (
      activeTab === 'club-shop' &&
      committedStoreAccountId &&
      !clubShopError &&
      (!routeClubId || clubShopClubId === routeClubId) &&
      (!clubShopLoaded || clubShopLoadedAccountId !== committedStoreAccountId) &&
      !clubShopLoadingRef.current
    ) {
      loadClubShop();
    }
  }, [
    activeTab,
    clubShopClubId,
    clubShopLoaded,
    clubShopLoadedAccountId,
    clubShopError,
    committedStoreAccountId,
    loadClubShop,
    routeClubId,
  ]);

  // ═══ Club Shop: Real-time Supabase subscriptions ═══
  useEffect(() => {
    if (!clubShopClubId) return;
    const triggerReload = () => {
      clubShopLoadingRef.current = false;
      loadClubShop(true);
      if (clubShopAdminLoaded) loadClubShopAdmin();
    };
    const sub = subscribeResilientRealtimeChannel({
      supabase,
      isPrivate: true,
      onReconnect: triggerReload,
      onStatus: (status) => {
        if (status === 'CHANNEL_ERROR') console.warn('[Club Shop] Realtime channel error');
      },
      createChannel: (instanceSuffix) =>
        supabase
          .channel(`dstore-club-shop-${clubShopClubId}-${instanceSuffix}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'club_shop_items',
              filter: `club_id=eq.${clubShopClubId}`,
            },
            () => {
              clubShopLoadingRef.current = false;
              loadClubShop(true);
              if (clubShopAdminLoaded) loadClubShopAdmin();
            }
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'club_shop_purchases',
              filter: `club_id=eq.${clubShopClubId}`,
            },
            () => {
              clubShopLoadingRef.current = false;
              loadClubShop(true);
              if (clubShopAdminLoaded) loadClubShopAdmin();
            }
          ),
    });
    return () => {
      sub.dispose();
    };
  }, [clubShopClubId, loadClubShop, clubShopAdminLoaded, loadClubShopAdmin]);

  // ═══ Club Shop: Bus listeners for cross-component diamond sync ═══
  useEffect(() => {
    if (!clubShopClubId) return;
    const refresh = () => {
      clubShopLoadingRef.current = false;
      loadClubShop(true);
    };
    const handleDiamondSync = (msg) => {
      if (committedStoreAccountId) {
        const decision = evaluateWalletSyncMessage(msg, {
          activeUserId: committedStoreAccountId,
          currentTabId: BROADCAST_TAB_ID,
        });
        if (!decision.accept) return;
      }
      refresh();
    };
    const unsubs = [
      listenBroadcast('BALANCE_UPDATED', refresh),
      listenBroadcast('smarter_poker_diamond_sync', handleDiamondSync),
    ];
    return () => unsubs.forEach((u) => u());
  }, [clubShopClubId, committedStoreAccountId, loadClubShop]);

  // ═══ Club Shop: Visibility refresh (tab re-focus) ═══
  useEffect(() => {
    if (!clubShopClubId) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && activeTab === 'club-shop') {
        clubShopLoadingRef.current = false;
        loadClubShop(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [clubShopClubId, loadClubShop, activeTab]);

  const selectedVIPPlan =
    selectedVIP === 'vip-lifetime'
      ? VIP_MEMBERSHIP.lifetime
      : selectedVIP === 'vip-yearly'
        ? VIP_MEMBERSHIP.yearly
        : VIP_MEMBERSHIP.monthly;
  useEffect(() => {
    const purchaseTerms = vipDiamondCommerceIntent(selectedVIPPlan, committedStoreAccountId);
    if (!purchaseTerms || selectedVIPPlan?.diamondCheckoutReady !== true) {
      setVipDiamondRecovery(EMPTY_COMMERCE_RECOVERY);
      return;
    }
    const { planKey, cost, commerceIntent } = purchaseTerms;
    try {
      const recovery = inspectCommerceRequestRecovery(commerceIntent);
      setVipDiamondRecovery({
        ...recovery,
        planKey,
        cost,
        commerceIntent,
        message:
          recovery.status === 'terms-changed'
            ? PROTECTED_TERMS_CHANGED_MESSAGE
            : recovery.status === 'recoverable'
              ? 'A Previous Purchase For These Exact Terms Is Protected. Verify Purchase Reuses Its Original Request ID Even If Your Current Balance Or VIP Status Changed.'
              : null,
      });
    } catch (error) {
      setVipDiamondRecovery({
        status: 'unavailable',
        requestId: null,
        planKey,
        cost,
        commerceIntent,
        message: error?.message || 'Secure Purchase Recovery Is Unavailable In This Browser.',
      });
    }
  }, [committedStoreAccountId, selectedVIP, selectedVIPPlan]);

  useEffect(() => {
    if (!clubShopSnapshotOwned || !committedStoreAccountId || !clubShopClubId) {
      setClubDiamondRecoveryByItem({});
      setClubUnavailableRecoveryItems([]);
      setClubUnavailableRecoveryError(null);
      return;
    }
    const nextRecovery = {};
    for (const item of visibleClubShopItems) {
      const commerceIntent = clubDiamondCommerceIntent(
        `club-${item.id}`,
        item,
        committedStoreAccountId,
        clubShopClubId
      );
      if (!commerceIntent) continue;
      try {
        const recovery = inspectCommerceRequestRecovery(commerceIntent);
        nextRecovery[item.id] = {
          ...recovery,
          commerceIntent,
          message:
            recovery.status === 'terms-changed'
              ? PROTECTED_TERMS_CHANGED_MESSAGE
              : recovery.status === 'recoverable'
                ? 'A Previous Purchase For These Exact Terms Is Protected. Verify Purchase Reuses Its Original Request ID.'
                : null,
        };
      } catch (error) {
        nextRecovery[item.id] = {
          status: 'unavailable',
          requestId: null,
          commerceIntent,
          message: error?.message || 'Secure Purchase Recovery Is Unavailable In This Browser.',
        };
      }
    }
    try {
      const currentItemIds = new Set(visibleClubShopItems.map((item) => item.id));
      const unavailableByItemId = new Map();
      const recoverySlots = listCommerceRequestRecoverySlots({
        userId: committedStoreAccountId,
        paymentMethod: 'diamonds',
        scopePrefix: 'club-',
      });
      for (const slot of recoverySlots) {
        const recoveryClubId = String(slot.intent?.clubId || '');
        const recoveryItemId = String(slot.intent?.itemId || '');
        const recoveryPrice = slot.intent?.expectedPrice;
        if (
          slot.scope.startsWith('club-detail-') ||
          slot.scope !== `club-${recoveryItemId}` ||
          recoveryClubId !== clubShopClubId ||
          !CLUB_ID_RE.test(recoveryItemId) ||
          !Number.isSafeInteger(recoveryPrice) ||
          recoveryPrice < 0 ||
          currentItemIds.has(recoveryItemId)
        ) {
          continue;
        }
        unavailableByItemId.set(recoveryItemId, Object.freeze({ itemId: recoveryItemId }));
      }
      setClubUnavailableRecoveryItems(Array.from(unavailableByItemId.values()));
      setClubUnavailableRecoveryError(null);
    } catch (error) {
      setClubUnavailableRecoveryItems([]);
      setClubUnavailableRecoveryError(
        error?.message || 'Secure Purchase Recovery Could Not Be Read In This Browser.'
      );
    }
    setClubDiamondRecoveryByItem(nextRecovery);
  }, [clubShopClubId, clubShopSnapshotOwned, committedStoreAccountId, visibleClubShopItems]);

  const lifetimeSelected = selectedVIPPlan?.interval === 'lifetime';
  const selectedComeback = selectedVIPPlan?.interval === 'month' && comebackAvailable;
  const selectedVipIntro = selectedVIPPlan?.interval === 'month' && vipIntro.display;
  const rewardsVipIntroState = vipIntro.display ? 'intro' : vipIntro.reason === VIP_INTRO_VERIFY_REASON ? 'verify' : 'regular';
  const selectedVipHasExactRecovery =
    vipDiamondRecovery.status === 'recoverable' &&
    vipDiamondRecovery.planKey === vipDiamondPlanKey(selectedVIPPlan);
  const vipRecoveryBlocksPurchase = ['terms-changed', 'terms-unavailable', 'unavailable'].includes(
    vipDiamondRecovery.status
  );
  const vipCardReady = selectedVIPPlan?.cardCheckoutReady === true;
  const warnSavedCard = selectedVipIntro && changeCard?.owner === committedStoreAccountId;
  const vipSubscribeLabel = warnSavedCard ? 'Continue With A Different Card' : vipCardReady
    ? lifetimeSelected
      ? `Buy VIP Lifetime With Card: $${formatStoreUsd(selectedVIPPlan?.price || 500)} Once`
      : selectedVipIntro
        ? `Subscribe With Card: $1 First Month, Then $${formatStoreUsd(selectedVIPPlan?.price || 20)}/Month`
        : selectedComeback ? 'Subscribe With Card: $10 First Month, Then $20/Month'
        : `Subscribe With Card: $${formatStoreUsd(selectedVIPPlan?.price || 20)}/${selectedVIPPlan?.interval === 'year' ? 'Year' : 'Month'}`
    : selectedVipHasExactRecovery
      ? 'Verify Purchase'
      : `Lifetime VIP Is Bought With Diamonds: ${Math.round(Number(selectedVIPPlan?.price || 0) * 100).toLocaleString()}`;
  /* Presentation only: the same label, lettered on two lines of the plate.
     The accessible name stays the full single-line label. */
  const vipSubscribeLabelParts = (() => {
    const cut = vipSubscribeLabel.indexOf(': ');
    return cut > 0
      ? { main: vipSubscribeLabel.slice(0, cut), sub: vipSubscribeLabel.slice(cut + 2) }
      : { main: vipSubscribeLabel, sub: '' };
  })();
  /* The wall sells the monthly card, whatever plan is selected further down.
     The price is the one Checkout charges this account. */
  const vipWallNewCard = vipIntro.display && changeCard?.owner === committedStoreAccountId;
  const vipWallNotice = !vipIntro.display
    ? null
    : vipWallNewCard ? VIP_SIGNUP_PROMO_COPY.changeCard
    : vipIntro.bankrollChallenge?.requiresTargetIncreaseConfirmation === true
      ? VIP_SIGNUP_PROMO_COPY.bankrollChallengeNotice
      : isVip ? VIP_SIGNUP_PROMO_COPY.activeMemberLine : null;
  const vipWallTerms = vipIntro.display
    ? { ...vipWallOffer('intro', vipIntroPlateProps('intro')), notice: vipWallNotice,
        ...(vipWallNewCard ? { cta: 'Continue With A Different Card' } : {}) }
    : comebackAvailable
      ? vipWallOffer('comeback', { amount: `$${VIP_COMEBACK_OFFER.firstPeriodCents / 100}`, unit: 'First Month', uniform: true })
      : vipWallOffer('regular', vipIntroPlateProps(vipIntro.reason === VIP_INTRO_VERIFY_REASON ? 'verify' : 'regular'));
  /* A card member, a Lifetime member or a failed renewal has nothing to buy
     here: checkout refuses all three, and Manage switches plans. */
  const vipWallMembership = vipWall.status?.membership;
  const vipWallHasCard = vipWallMembership?.recurring === true || vipWallMembership?.renewalFailed === true
    || vipWallMembership?.paymentDue === true || vipWallMembership?.tier === 'lifetime';
  const vipWallBlocked = VIP_MEMBERSHIP.monthly.cardCheckoutReady !== true || Boolean(vipTermRunningUntil) || vipTier === 'lifetime';
  const vipPrimaryBlocked =
    (Boolean(vipTermRunningUntil) && vipCardReady && !lifetimeSelected) ||
    vipRecoveryBlocksPurchase ||
    (vipCardReady && selectedVipHasExactRecovery) ||
    (vipTier === 'lifetime' && (vipCardReady || !selectedVipHasExactRecovery));

  const clubShopBuyArt = clubShopBuyTarget ? resolveClubShopProductArt(clubShopBuyTarget) : null;

  const productSchema = vipProduct ? vipProductStructuredData(VIP_MEMBERSHIP, vipProduct.plan, vipProduct.gift) : null;
  const vipProductCopy = vipProduct ? vipProductContent(VIP_MEMBERSHIP, vipProduct.plan, vipProduct.gift, { introOffer: vipProduct.introOffer !== false }) : null;
  const pageMeta = productSchema ? productSchema['@graph'].find(item => item['@type'] === 'WebPage') : (TAB_META[activeTab] || TAB_META.diamonds);
  const pageTitle = productSchema ? pageMeta.name : pageMeta.title;
  const pagePath = vipProduct ? vipProductPath(vipProduct.plan, vipProduct.gift) : TAB_ROUTES[activeTab];

  // One Marketplace commerce footer per route, declared once and placed once.
  // Page 1 keeps its accepted position directly under the Diamond showcase.
  // The four sibling tab routes render the same element after their content so
  // it lands at the foot of the page instead of between the hero and the first
  // product card, which is where the default rail used to sit.
  const marketplaceCommerceFooter = (
    <MarketplaceCommerceNav active="store" variant="pageFooter" />
  );

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta
          name="description"
          content={pageMeta.description}
        />
        <link rel="canonical" key="canonical" href={`https://smarter.poker${pagePath}`} />
        <meta
          key="og-title"
          property="og:title"
          content={pageTitle}
        />
        <meta
          key="og-description"
          property="og:description"
          content={pageMeta.description}
        />
        <meta key="og-type" property="og:type" content="website" />
        <meta
          key="og-url"
          property="og:url"
          content={`https://smarter.poker${pagePath}`}
        />
        <meta
          key="og-image"
          property="og:image"
          content={`https://smarter.poker${TAB_SOCIAL_IMAGE[activeTab]}`}
        />
        {activeTab === 'vip' && <meta key="og-image-width" property="og:image:width" content="883" />}
        {activeTab === 'vip' && <meta key="og-image-height" property="og:image:height" content="439" />}
        {activeTab === 'vip' && <meta key="og-image-type" property="og:image:type" content="image/webp" />}
        <meta key="twitter-card" name="twitter:card" content="summary_large_image" />
        <meta
          key="twitter-title"
          name="twitter:title"
          content={pageTitle}
        />
        <meta
          key="twitter-description"
          name="twitter:description"
          content={pageMeta.description}
        />
        <meta
          key="twitter-image"
          name="twitter:image"
          content={`https://smarter.poker${TAB_SOCIAL_IMAGE[activeTab]}`}
        />
        <script
          key="store-structured-data"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(storeStructuredData(activeTab, vipProduct)).replace(/</g, '\\u003c') }}
        />
        <link
          rel="preload"
          as="image"
          href={`/images/smarterdesign/headers/${SECTION_HEADERS[activeTab].art}-scene.webp`}
          type="image/webp"
          fetchPriority="high"
          media={hasPhoneHeaderScene(SECTION_HEADERS[activeTab].art) ? '(min-width: 601px)' : undefined}
        />
        {hasPhoneHeaderScene(SECTION_HEADERS[activeTab].art) && (
          <link
            rel="preload"
            as="image"
            href={`/images/smarterdesign/headers/${SECTION_HEADERS[activeTab].art}-scene-phone.webp`}
            type="image/webp"
            fetchPriority="high"
            media="(max-width: 600px)"
          />
        )}

        <style dangerouslySetInnerHTML={{ __html: `
                    /* <details> in the VIP FAQ: Safari/WebKit paints its OWN
                       disclosure triangle in addition to our chevron unless the
                       marker is removed, so the question rendered with two
                       arrows. list-style:none alone does not do it. */
                    .diamond-store-page summary::-webkit-details-marker { display: none; }
                    .diamond-store-page summary::marker { content: ''; }
                    .diamond-store-page details > summary .faq-chevron { transition: transform 0.2s ease; }
                    .diamond-store-page details[open] > summary .faq-chevron { transform: rotate(180deg); }
                    /* 800px Design Canvas - CSS Zoom Scaling (Training Page Template) */
                    .diamond-store-page { width: 100%; max-width: 100%; margin: 0 auto; overflow-x: hidden; }
                    .store-redesign-content, .store-redesign-content button, .store-redesign-content a,
                    .store-redesign-content h1, .store-redesign-content h2, .store-redesign-content h3,
                    .store-redesign-content h4, .store-redesign-content p, .store-redesign-content span,
                    .store-redesign-content strong, .store-redesign-content summary {
                        text-transform: capitalize;
                    }
                    .store-redesign-content button, .store-redesign-content a,
                    .store-redesign-content details, .store-redesign-content section,
                    .store-redesign-content article,
                    .store-redesign-content [style*="border-radius"] { border-radius: 0 !important; }
                    @keyframes fadeIn {
                        from { opacity: 0; transform: translate(-50%, -6px); }
                        to { opacity: 1; transform: translate(-50%, 0); }
                    }
                ` }} />
      </Head>

      <StoreToast />
      <PageTransition disableInitialAnimation>
        <div className="diamond-store-page" style={styles.container}>
          {/* Background */}
          <div style={styles.bgGrid} />
          <div style={styles.bgGlow} />

          {/* Header */}
          <UniversalHeader pageDepth={1} />

          <main
            className={`store-redesign-content ${shellStyles.root} smarterdesign ${activeTab === 'vip' ? vipStyles.page : ''}`}
            data-marketplace-route={TAB_ROUTES[activeTab]}
            data-title-case-strategy="css"
          >
            <CheckoutStatusPanel
              state={checkoutReturn}
              onDismiss={() => {
                stopVerification.current?.();
                setCheckoutReturn(null);
              }}
              onRetry={() => {
                recoverVipRef.current = checkoutReturn?.receipt?.vipSignup?.action === 'verify'
                  ? checkoutReturn.sessionId : null;
                setCheckoutVerificationAttempt((attempt) => attempt + 1);
              }}
            />
            {activeTab !== 'vip' && <SmarterStoreShowcase
              activeTab={activeTab}
              clubId={routeClubId || clubShopClubId}
              packages={diamondPackages}
              catalogState={diamondCatalogState}
              isProcessing={isProcessing || diamondCatalogState !== 'database'}
              busyPackageId={busyPackageId}
              onBuy={handleDirectCheckout}
            />}

            {activeTab === 'diamonds' && marketplaceCommerceFooter}

            {/* Main Content (non-diamonds tabs) */}
            <div
              className={activeTab === 'vip' ? vipStyles.content : shellStyles.contentShell}
              data-store-section={activeTab}
              style={activeTab === 'vip' ? undefined : styles.content}
            >
              {/* ═══════════════════════════════════════════════════════════════════ */}
              {/* VIP MEMBERSHIP TAB */}
              {/* ═══════════════════════════════════════════════════════════════════ */}
              {activeTab === 'vip' && (
                <>
                  <section className={vipStyles.hero} aria-labelledby="vip-page-title">
                    <nav className={`sd-header-back ${vipStyles.back}`} aria-label="Back">
                      <Link href={vipProduct ? '/hub/vip-membership' : '/hub'} prefetch={false} className="sd-button" data-header-back="">
                        {vipProduct ? 'Back To VIP' : 'Back To Dashboard'}
                      </Link>
                    </nav>
                    <VipMasthead
                      parent="Smarter.Poker VIP"
                      title={vipProductCopy ? vipProductCopy.heading : 'VIP Membership'}
                      titleId="vip-page-title"
                      helpHref="#vip-faq"
                      helpLabel="VIP Membership Help And Frequently Asked Questions"
                    />
                    {vipProduct && <div className={vipStyles.heroCopy}>
                      <p className={vipStyles.heroText}>{vipProductCopy.intro}</p>
                      <a href={vipProduct.gift ? '#gifts' : '#vip-plans'} className={vipStyles.heroAction}>{vipProduct.gift ? 'Send This VIP Gift' : 'Get This Membership'}</a>
                      <Link href="/hub/vip-membership" className={vipStyles.heroAction}>All VIP Options</Link>
                    </div>}
                  </section>

                  {!vipProduct && (
                    <VipWall
                      accountId={committedStoreAccountId}
                      answers={vipWall}
                      offer={vipWallTerms}
                      offerOpen={vipIntro.display}
                      busy={isProcessing}
                      blocked={vipWallBlocked}
                      onJoin={() => handleVIPSubscribe(VIP_MEMBERSHIP.monthly)}
                    >
                      {/* Phone verification reward (Dan, 2026-11-27), for an account that has not claimed it. */}
                      {!isVip && <VipPhoneOfferGate accountId={committedStoreAccountId} heading="h2">{null}</VipPhoneOfferGate>}
                    </VipWall>
                  )}

                  {/* A member who has never taken the $1 signup (a free month from
                      phone verification is not a signup) is offered it here, not
                      told they are already a member (Dan, 2026-12-17). It adds no
                      VIP time; the membership month restarts on the signup day. */}
                  {vipProduct && isVip && vipTier !== 'lifetime' && vipIntro.display && !vipProduct.gift && (
                    <section className={vipStyles.memberStatus} aria-label="Your $1 VIP Signup" data-vip-member-offer="intro">
                      <div>
                        <strong>{VIP_SIGNUP_PROMO_COPY.activeMemberTitle}</strong>
                        <p>{vipExpiresAt
                          ? `Your Current VIP Runs Until ${new Date(vipExpiresAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}. `
                          : ''}{VIP_SIGNUP_PROMO_COPY.activeMemberLine}</p>
                        <p>{VIP_SIGNUP_PROMO_COPY.renewalDisclosure}</p>
                        <p>{VIP_SIGNUP_PROMO_COPY.paymentLimit}</p>
                      </div>
                      <a href={vipProduct && vipProduct.plan !== 'monthly' ? vipProductPath('monthly') : '#vip-plans'}
                        className={`${vipStyles.action} ${vipStyles.primaryAction}`}
                        onClick={() => { if (!vipProduct) setSelectedVIP('vip-monthly'); }}>{VIP_SIGNUP_PROMO_COPY.activeMemberCta}</a>
                    </section>
                  )}

                  {vipProduct && isVip && !(vipTier !== 'lifetime' && vipIntro.display) && !vipProduct.gift && (
                    <section className={vipStyles.memberStatus} aria-label="Your VIP Membership">
                      <div>
                        <strong>You Are Already A VIP Member{vipTier ? `: ${marketplaceCopy(vipTier)}` : ''}</strong>
                        <p>{vipTier === 'lifetime'
                          ? 'Your Lifetime Access Never Expires. Every VIP Plan Is Already Included.'
                          : vipExpiresAt
                            ? `Your Access Runs Until ${new Date(vipExpiresAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}. Diamond Terms Extend Your Existing Access. Manage Card Renewals Below.`
                            : 'Your VIP Benefits Are Active. Review Your Membership Before Buying Another Term.'}</p>
                      </div>
                      <Link href="/hub/vip-membership/manage" className={vipStyles.action}>Manage My VIP</Link>
                    </section>
                  )}

                  {/* Phone verification reward first (Dan, 2026-11-27): an account
                      that has not claimed its 500 phone-verification Diamonds
                      (never a VIP month; Dan, 2026-12-17) sees that offer above the plans. Skip hides it;
                      the plans below are unchanged either way. */}
                  {vipProduct && !isVip && !vipProduct.gift && (
                    <VipPhoneOfferGate accountId={committedStoreAccountId} heading="h2">{null}</VipPhoneOfferGate>
                  )}

                  {!vipProduct?.gift && !(vipWallHasCard && !vipProduct) && <section id="vip-plans" className={vipStyles.purchase} aria-labelledby="vip-plan-title">
                    <div className={vipStyles.sectionHeading}>
                      <h2 id="vip-plan-title">{vipProduct ? (vipProduct.plan === 'monthly' && !vipProduct.gift && vipIntro.display ? 'Monthly VIP: $1 First Month With 500 Diamonds + 25 Chips, Then $20/Month' : selectedComeback ? 'Monthly VIP: $10 First Month, Then $20/Month' : `${VIP_TERMS[vipProduct.plan].label} VIP: $${formatStoreUsd(VIP_MEMBERSHIP[vipProduct.plan].price)}`) : 'Choose Your VIP Membership'}</h2>
                      <p>{vipProduct ? vipMembershipTerms(vipProduct.plan) : 'Monthly Flexibility, A Year Of Access, Or Lifetime Membership.'}</p>
                    </div>
                    {!vipProduct && <>
                    <div className={vipStyles.plans} role="region" aria-label="VIP Membership Plans">
                      <VIPCard plan={VIP_MEMBERSHIP.monthly} isSelected={selectedVIP === 'vip-monthly'} onSelect={setSelectedVIP} introOffer={vipIntro.display} comebackOffer={comebackAvailable} />
                      <VIPCard plan={VIP_MEMBERSHIP.yearly} isSelected={selectedVIP === 'vip-yearly'} onSelect={setSelectedVIP} />
                      <VIPCard plan={VIP_MEMBERSHIP.lifetime} isSelected={selectedVIP === 'vip-lifetime'} onSelect={setSelectedVIP} />
                    </div>
                    <p className={vipStyles.termsNote}><span>{vipMembershipTerms('monthly')}</span> <span>{vipMembershipTerms('yearly')}</span> <span>{vipMembershipTerms('lifetime')}</span></p>
                    <nav className={vipStyles.tools} aria-label="Individual VIP Membership Pages">
                      {Object.entries(VIP_TERMS).map(([plan, term]) => <Link key={plan} href={vipProductPath(plan)} className={vipStyles.action}>{term.label} VIP Details</Link>)}
                    </nav>
                    </>}
                    <div className={vipStyles.checkout}>
                      <div className={vipStyles.selectedTerm} aria-live="polite" aria-atomic="true">
                        <strong>Your Plan: {marketplaceCopy(selectedVIPPlan.name)}</strong>
                        {/* The price this account pays for the selected plan, as one readout,
                            with its renewal terms as the line under the figure. */}
                        <VipPricePlate
                          {...(selectedVIPPlan.interval === 'month'
                            ? selectedComeback ? { amount: '$10', unit: 'First Month' } : vipIntroPlateProps(selectedVipIntro ? 'intro' : vipIntro.reason === VIP_INTRO_VERIFY_REASON ? 'verify' : 'regular')
                            : selectedVIPPlan.oneTime
                              ? { amount: `$${formatStoreUsd(selectedVIPPlan.price)}`, unit: 'One Payment' }
                              : { amount: `$${formatStoreUsd(selectedVIPPlan.price)}`, unit: '/Year' })}
                          note={selectedVIPPlan.oneTime ? 'One Payment. No Renewal.' : selectedVipIntro ? `$1 Today For Your First Month With 500 Diamonds And 25 Chips. ${VIP_SIGNUP_PROMO_COPY.renewalDisclosure}` : selectedComeback ? 'Welcome Back. $10 Today, Then $20/Month. Cancel Anytime.' : `Renews Every ${selectedVIPPlan.interval === 'year' ? 'Year' : 'Month'}. Cancel Anytime.`}
                        />
                        {selectedVIP === 'vip-yearly' && VIP_MEMBERSHIP.yearly.savings > 0 && (
                          <span className={vipStyles.savings}>Save ${formatStoreUsd(VIP_MEMBERSHIP.yearly.savings)} A Year Compared With Monthly.</span>
                        )}
                      </div>
                      {selectedVipIntro && (
                        <p className={vipStyles.termsNote}>
                          {VIP_SIGNUP_PROMO_COPY.paymentLimit} {VIP_SIGNUP_PROMO_COPY.offerChipsNote}
                        </p>
                      )}
                      {selectedVipIntro &&
                        vipIntro.bankrollChallenge?.requiresTargetIncreaseConfirmation === true && (
                          <p
                            className={vipStyles.termsNote}
                            role="status"
                            data-vip-bankroll-challenge-notice=""
                          >
                            {VIP_SIGNUP_PROMO_COPY.bankrollChallengeNotice}
                          </p>
                        )}
                      {warnSavedCard && <p className={vipStyles.termsNote} role="alert">
                        {VIP_SIGNUP_PROMO_COPY.changeCard}
                      </p>}
                      {vipTermRunningUntil && vipCardReady && !lifetimeSelected && (
                        <p className={vipStyles.termsNote} role="status">
                          Your Current VIP Runs Until {new Date(vipTermRunningUntil).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/Chicago' })}. Card Checkout For This Plan Opens That Day, So You Never Pay For Time You Already Have.
                        </p>
                      )}
                      <div className={vipStyles.paymentActions}>
                        <button type="button" className={`${vipStyles.action} ${vipStyles.primaryAction}`}
                          disabled={isProcessing || vipPrimaryBlocked} aria-busy={isProcessing}
                          aria-label={isProcessing ? 'Processing' : vipSubscribeLabel}
                          onClick={handleVIPSubscribe}>
                          {isProcessing ? 'Processing...' : vipSubscribeLabelParts.sub
                            ? <><span>{vipSubscribeLabelParts.main}</span><span className={vipStyles.actionSub}>{vipSubscribeLabelParts.sub}</span></>
                            : vipSubscribeLabelParts.main}
                        </button>
                        {selectedVIPPlan && vipCardReady && (() => {
                          const cost = Math.round(Number(selectedVIPPlan.price) * 100);
                          const known = diamondBalance != null;
                          const short = known ? cost - diamondBalance : 0;
                          const canAfford = vipTier !== 'lifetime' && (!known || short <= 0);
                          const hasExactRecovery = selectedVipHasExactRecovery;
                          const canOpenDiamondReview = !vipRecoveryBlocksPurchase && (hasExactRecovery || canAfford);
                          return (
                            <>
                              <button type="button" className={vipStyles.action}
                                disabled={isProcessing || !canOpenDiamondReview}
                                onClick={() => {
                                  if (!getAuthUser()?.id) {
                                    router.push(vipSignInHref(selectedVIP, vipProduct ? vipProductPath(vipProduct.plan) : null));
                                    return;
                                  }
                                  openVipDiamondReview(selectedVIPPlan, {
                                    freshAllowed: canAfford,
                                    freshBlockedMessage: vipTier === 'lifetime'
                                      ? 'Lifetime VIP Already Includes This Membership.'
                                      : 'Your Verified Diamond Balance Cannot Fund This Purchase.',
                                  });
                                }}>
                                {hasExactRecovery ? 'Verify Purchase' : `Pay With Diamonds Instead: ${Number(cost).toLocaleString()}`}
                              </button>
                              <p className={vipStyles.paymentNote}>{hasExactRecovery
                                ? 'This Reuses The Protected Request For These Exact VIP Terms.'
                                : vipTier === 'lifetime'
                                  ? 'Lifetime VIP Already Includes This Membership.'
                                  : !known
                                    ? 'Sign In To Continue To Secure Checkout Or Pay With Diamonds.'
                                    : canAfford
                                      ? `You Have ${Number(diamondBalance).toLocaleString()} Diamonds.`
                                      : `You Have ${Number(diamondBalance).toLocaleString()} And Need ${Number(short).toLocaleString()} More.`}</p>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                    {vipDiamondRecovery.message && <p role={vipDiamondRecovery.status === 'recoverable' ? 'status' : 'alert'} className={vipStyles.recovery}>{marketplaceCopy(vipDiamondRecovery.message)}</p>}
                    <nav aria-label="VIP Membership Tools" className={vipStyles.tools}>
                      <Link href="/hub/vip-membership/compare" className={vipStyles.action}>Compare Every VIP Plan</Link>
                      <Link href="/hub/vip-membership/manage" className={vipStyles.action}>Open VIP Command Center</Link>
                    </nav>
                  </section>}
                  {committedStoreAccountId && !vipProduct?.gift && (
                    <section id="vip-checkout-recovery" className={vipStyles.memberStatus} aria-label="VIP Checkout Recovery">
                      <div aria-live="polite">
                        <strong>Missing Your Receipt Or Rewards?</strong>
                        <p>{foundVip?.state === 'open'
                          ? 'Your ' + (foundVip.plan === 'yearly' ? 'Yearly' : 'Monthly') + ' Checkout Is Open. $' +
                            formatStoreUsd(foundVip.due / 100) + ' Today, Then ' +
                            (foundVip.plan === 'yearly' ? '$200/Year.' : '$20/Month.') + ' Cancel Anytime.'
                          : foundVip?.state === 'unknown' ? 'We Could Not Verify Your Checkout. Please Check Order History Before Paying Again.'
                          : foundVip?.state === 'empty' ? 'No Recent VIP Card Checkout Found. For Older Purchases, Check Order History.'
                          : 'Find A Checkout From The Last 48 Hours Or Check Signup And Renewal Rewards In Manage VIP. Neither Starts A Payment.'}</p>
                        <Link href="/hub/vip-membership/manage" className={vipStyles.action}>Check Missing Rewards</Link>
                      </div>
                      {foundVip?.state === 'open' && (
                        <button type="button" className={vipStyles.action} disabled={isProcessing}
                          onClick={() => startStripeCheckout(VIP_MEMBERSHIP[foundVip.plan], foundVip)}>
                          Resume This Checkout
                        </button>
                      )}
                      <button type="button" className={vipStyles.action}
                        disabled={isProcessing || foundVip?.state === 'loading' || checkoutReturn?.status === 'verifying'}
                        onClick={findVipCheckout}>{foundVip?.state === 'loading' ? 'Checking...' : 'Find My VIP Checkout'}</button>
                    </section>
                  )}

                  {(!vipProduct || vipProduct.gift) && <VipGifts key={`${committedStoreAccountId || 'guest'}:${vipProduct?.plan || 'all'}`} accountId={committedStoreAccountId} productPlan={vipProduct?.plan} />}

                  {pendingBankrollChallengeVip &&
                    pendingBankrollChallengeVip.owner === committedStoreAccountId && (
                      <div
                        onClick={() => !isProcessing && setPendingBankrollChallengeVip(null)}
                        className={shellStyles.dialogBackdrop}
                        style={{
                          position: 'fixed',
                          inset: 0,
                          background: 'rgba(4, 13, 24, 0.82)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding:
                            'max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px))',
                          zIndex: 10120,
                        }}
                      >
                        <div
                          ref={pendingBankrollChallengeDialogRef}
                          role="dialog"
                          aria-modal="true"
                          aria-labelledby="vip-bankroll-challenge-dialog-title"
                          aria-describedby="vip-bankroll-challenge-dialog-description"
                          data-vip-bankroll-challenge-dialog=""
                          tabIndex={-1}
                          onClick={(e) => e.stopPropagation()}
                          className={`${shellStyles.dialogPanel} ${vipStyles.spendDialog}`}
                          style={{
                            ...SD_PANEL,
                            padding: '22px 20px',
                            maxWidth: 440,
                            width: '100%',
                          }}
                        >
                          <h4
                            id="vip-bankroll-challenge-dialog-title"
                            style={{ margin: 0, fontSize: 17, fontWeight: 700, color: SD_TEXT }}
                          >
                            {VIP_SIGNUP_PROMO_COPY.bankrollChallengeTitle}
                          </h4>
                          <p
                            id="vip-bankroll-challenge-dialog-description"
                            style={{
                              margin: '10px 0 0',
                              fontSize: 14,
                              lineHeight: 1.6,
                              color: SD_SILVER,
                            }}
                          >
                            {VIP_SIGNUP_PROMO_COPY.bankrollChallengeDetail}
                          </p>
                          <div
                            style={{
                              margin: '14px 0 18px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 18,
                              fontWeight: 700,
                              color: SD_CYAN,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            1,000 To 1,500 Chips Target
                          </div>
                          <div className={shellStyles.dialogActions}>
                            <button
                              type="button"
                              className={shellStyles.dialogSecondaryAction}
                              disabled={isProcessing}
                              onClick={() => setPendingBankrollChallengeVip(null)}
                              style={{
                                ...styles.paintedSecondaryAction,
                                ...SD_CONTROL,
                                flex: 1,
                                padding: '11px 8px',
                                fontSize: 14,
                                fontWeight: 600,
                                cursor: isProcessing ? 'not-allowed' : 'pointer',
                              }}
                            >
                              {VIP_SIGNUP_PROMO_COPY.bankrollChallengeCancelCta}
                            </button>
                            <button
                              type="button"
                              className={shellStyles.dialogPrimaryAction}
                              disabled={isProcessing}
                              onClick={async () => {
                                const targetPlan = pendingBankrollChallengeVip.plan;
                                const started = await startStripeCheckout(targetPlan, null, {
                                  bankrollChallengeAccepted: true,
                                });
                                if (started) setPendingBankrollChallengeVip(null);
                              }}
                              style={{
                                ...styles.paintedPrimaryAction,
                                ...SD_ACTIVE,
                                flex: 1.4,
                                padding: '11px 8px',
                                fontSize: 14,
                                fontWeight: 700,
                                cursor: isProcessing ? 'wait' : 'pointer',
                              }}
                            >
                              {isProcessing
                                ? 'Processing...'
                                : VIP_SIGNUP_PROMO_COPY.bankrollChallengeAcceptCta}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                  {pendingSpend && (
                    <div
                      onClick={() => !isProcessing && setPendingSpend(null)}
                      className={shellStyles.dialogBackdrop}
                      style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(4, 13, 24, 0.82)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 'max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px))',
                        zIndex: 10120,
                      }}
                    >
                      <div
                        ref={pendingSpendDialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="vip-spend-dialog-title"
                        aria-describedby="vip-spend-dialog-description"
                        tabIndex={-1}
                        onClick={(e) => e.stopPropagation()}
                        className={`${shellStyles.dialogPanel} ${vipStyles.spendDialog}`}
                        style={{
                          ...SD_PANEL,
                          padding: '22px 20px',
                          maxWidth: 420,
                          width: '100%',
                        }}
                      >
                        <h4
                          id="vip-spend-dialog-title"
                          style={{ margin: 0, fontSize: 17, fontWeight: 700, color: SD_TEXT }}
                        >
                          {marketplaceCopy(pendingSpend.title)}
                        </h4>
                        <p
                          id="vip-spend-dialog-description"
                          style={{
                            margin: '10px 0 0',
                            fontSize: 14,
                            lineHeight: 1.6,
                            color: SD_SILVER,
                          }}
                        >
                          {marketplaceCopy(pendingSpend.detail)}
                        </p>
                        <div
                          style={{
                            margin: '14px 0 18px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 20,
                            fontWeight: 700,
                            color: SD_CYAN,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {Number(pendingSpend.cost).toLocaleString()} Diamonds
                        </div>
                        <div className={shellStyles.dialogActions}>
                          <button
                            type="button"
                            className={shellStyles.dialogSecondaryAction}
                            disabled={isProcessing}
                            onClick={() => setPendingSpend(null)}
                            style={{
                              ...styles.paintedSecondaryAction,
                              ...SD_CONTROL,
                              flex: 1,
                              padding: '11px 0',
                              fontSize: 15,
                              fontWeight: 600,
                              cursor: isProcessing ? 'not-allowed' : 'pointer',
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className={shellStyles.dialogPrimaryAction}
                            disabled={isProcessing}
                            onClick={async () => {
                              // One kind of spend since the Daily Pass was
                              // retired: a plan bought with diamonds.
                              const spend = pendingSpend;
                              const applied = await runDiamondPlanPurchase(
                                spend.planKey,
                                spend.idempotencyKey,
                                spend.commerceIntent,
                                spend.purchaseWasResumed
                              );
                              // Keep the same operation identity through an
                              // ambiguous response or retryable failure.
                              if (applied) setPendingSpend(null);
                            }}
                            style={{
                              ...styles.paintedPrimaryAction,
                              ...SD_ACTIVE,
                              flex: 1,
                              padding: '11px 0',
                              fontSize: 15,
                              fontWeight: 700,
                              cursor: isProcessing ? 'wait' : 'pointer',
                            }}
                          >
                            {isProcessing
                              ? pendingSpend.purchaseWasResumed
                                ? 'Verifying...'
                                : 'Processing...'
                              : pendingSpend.purchaseWasResumed
                                ? 'Verify Purchase'
                                : 'Confirm'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}


                  {vipProduct && <VipWallList lifetime={lifetimeSelected} />}
                  <section id="vip-faq" className={vipStyles.faq} aria-labelledby="vip-faq-title">
                    <h2 id="vip-faq-title">Frequently Asked Questions</h2>
                    {(vipProductCopy ? vipProductCopy.faqs : VIP_FAQ).map((faq) => (
                      <details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>
                    ))}
                  </section>
                  {vipProductCopy && <section className={vipStyles.productGuide} aria-labelledby="vip-guide-title">
                    <h2 id="vip-guide-title">{vipProductCopy.sectionHeading}</h2>
                    <p>{vipProductCopy.summary}</p>
                    <p>Explore The Included <Link href="/hub/training">Poker Training Tools</Link> And <a href="/hub/club-arena/">Club Arena</a> Features, Or <Link href="/hub/vip-membership/compare">Compare VIP Membership Benefits</Link> Before Choosing A Term.</p>
                    <h3>Other VIP Memberships And Gifts</h3>
                    <nav className={vipStyles.relatedOptions} aria-label="Related VIP Memberships And Gifts">
                      {vipProductCopy.relatedLinks.map(link => <Link key={link.href} href={link.href} className={vipStyles.action}>{link.label}</Link>)}
                    </nav>
                  </section>}
                </>
              )}

              {/* ═══════════════════════════════════════════════════════════════════ */}
              {/* MERCHANDISE TAB */}
              {/* ═══════════════════════════════════════════════════════════════════ */}
              {activeTab === 'merch' && (
                <section className={shellStyles.merchSurface} aria-label="Official Merch Catalog">
                  <MerchStore user={user} authResolved={authResolved} />
                </section>
              )}

              {/* ═══════════════════════════════════════════════════════════════════ */}
              {/* SMARTER REWARDS TAB - Comprehensive Rewards Information Center */}
              {/* ═══════════════════════════════════════════════════════════════════ */}
              {activeTab === 'rewards' && (
                <section className={shellStyles.rewardsSurface} aria-label="Smarter Rewards Center">
                  {/* Active Diamond Multiplier Banner */}
                  <div
                    className={shellStyles.rewardsBoostLayout}
                    style={{
                      ...styles.rewardStatusFrame,
                      ...SD_PANEL,
                      margin: '12px 0 0',
                      padding: '14px 16px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div
                        className={shellStyles.rewardsBoostCopy}
                        style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                      >
                        <span className={shellStyles.rewardsBoostMarker} aria-hidden="true">
                          {diamondMultiplier > 1.0 ? 'Boost' : 'Earn'}
                        </span>
                        <div>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 700,
                              color: diamondMultiplier > 1.0 ? SD_CYAN : SD_ICE,
                            }}
                          >
                            {diamondMultiplier > 1.0
                              ? `${diamondMultiplier.toFixed(2)}× Diamond Boost Active`
                              : 'Activate Your Diamond Boost'}
                          </div>
                          <div
                            style={{ fontSize: 12, color: SD_SILVER, marginTop: 2 }}
                          >
                            {diamondMultiplier > 1.0
                              ? `Every diamond you earn is multiplied ${diamondMultiplier.toFixed(2)}× by your share streak`
                              : 'Share posts daily for 3+ days to boost ALL your diamond earnings'}
                          </div>
                        </div>
                      </div>
                      <div
                        className={shellStyles.rewardsBoostTiers}
                        style={{ textAlign: 'right', flexShrink: 0 }}
                      >
                        {[
                          { label: 'Streak 3d', mult: '1.2×', color: SD_SILVER },
                          { label: 'Expert 7d', mult: '1.5×', color: SD_ICE },
                          { label: 'Master 14d', mult: '1.75×', color: SD_CYAN },
                          { label: 'Legend 30d', mult: '2.0×', color: SD_TEXT },
                        ].map((tier) => (
                          <span
                            key={tier.label}
                            style={{
                              ...styles.rewardMultiplierPlate,
                              ...SD_STAT,
                              color: tier.color,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {tier.label} {tier.mult}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Sub-Tab Navigation */}
                  <div
                    role="tablist"
                    aria-label="Smarter Rewards Sections"
                    style={styles.rewardsSubNav}
                  >
                    <button
                      type="button"
                      role="tab"
                      id="rewards-tab-overview"
                      aria-selected={rewardsSubTab === 'overview'}
                      aria-controls="rewards-panel-overview"
                      tabIndex={rewardsSubTab === 'overview' ? 0 : -1}
                      onClick={() => setRewardsSubTab('overview')}
                      onKeyDown={(event) => handleRewardsTabKeyDown(event, 'overview')}
                      style={{
                        ...styles.rewardsSubTab,
                        ...(rewardsSubTab === 'overview' ? styles.rewardsSubTabActive : {}),
                        ...(rewardsSubTab === 'overview' ? SD_ACTIVE : SD_CONTROL),
                      }}
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="rewards-tab-diamonds"
                      aria-selected={rewardsSubTab === 'diamonds'}
                      aria-controls="rewards-panel-diamonds"
                      tabIndex={rewardsSubTab === 'diamonds' ? 0 : -1}
                      onClick={() => setRewardsSubTab('diamonds')}
                      onKeyDown={(event) => handleRewardsTabKeyDown(event, 'diamonds')}
                      style={{
                        ...styles.rewardsSubTab,
                        ...(rewardsSubTab === 'diamonds' ? styles.rewardsSubTabActive : {}),
                        ...(rewardsSubTab === 'diamonds' ? SD_ACTIVE : SD_CONTROL),
                      }}
                    >
                      Diamond Rewards
                    </button>
                    <button
                      type="button"
                      role="tab"
                      id="rewards-tab-earn"
                      aria-selected={rewardsSubTab === 'earn'}
                      aria-controls="rewards-panel-earn"
                      tabIndex={rewardsSubTab === 'earn' ? 0 : -1}
                      onClick={() => setRewardsSubTab('earn')}
                      onKeyDown={(event) => handleRewardsTabKeyDown(event, 'earn')}
                      style={{
                        ...styles.rewardsSubTab,
                        ...(rewardsSubTab === 'earn' ? styles.rewardsSubTabActive : {}),
                        ...(rewardsSubTab === 'earn' ? SD_ACTIVE : SD_CONTROL),
                      }}
                    >
                      Earn Diamonds
                    </button>

                    <button
                      type="button"
                      role="tab"
                      id="rewards-tab-eggs"
                      aria-selected={rewardsSubTab === 'eggs'}
                      aria-controls="rewards-panel-eggs"
                      tabIndex={rewardsSubTab === 'eggs' ? 0 : -1}
                      onClick={() => setRewardsSubTab('eggs')}
                      onKeyDown={(event) => handleRewardsTabKeyDown(event, 'eggs')}
                      style={{
                        ...styles.rewardsSubTab,
                        ...(rewardsSubTab === 'eggs' ? styles.rewardsSubTabActive : {}),
                        ...(rewardsSubTab === 'eggs' ? SD_ACTIVE : SD_CONTROL),
                      }}
                    >
                      Easter Eggs
                    </button>
                  </div>

                  {/* OVERVIEW SUB-TAB */}
                  {rewardsSubTab === 'overview' && (
                    <div
                      id="rewards-panel-overview"
                      role="tabpanel"
                      aria-labelledby="rewards-tab-overview"
                      tabIndex={0}
                      className={shellStyles.subPanel}
                      style={styles.rewardsOverview}
                    >
                      <p className={shellStyles.introWell}>
                        Welcome To The Smarter Rewards System! Earn Diamonds By Playing, Training,
                        And Engaging With The Community.
                      </p>

                      <div className={shellStyles.responsiveGrid} style={styles.overviewGrid}>
                        <div className={shellStyles.casinoDataCard} style={styles.overviewCard}>
                          <h3 style={styles.overviewCardTitle}>Diamond Rewards</h3>
                          <p style={styles.overviewCardText}>
                            Earn Diamonds Through Funded Missions, Training, Social Engagement, And
                            Referrals.
                            <strong style={{ color: SD_CYAN }}>
                              {' '}
                              Daily Cap: {DAILY_CAP.free} Diamonds ({DAILY_CAP.vip} VIP)
                            </strong>{' '}
                            With Up To {fmt(MONTHLY_CAP.free)} Diamonds A Month Free,{' '}
                            {fmt(MONTHLY_CAP.vip)} Diamonds VIP. Share Streak Multipliers Help You
                            Reach The Cap Faster: They Never Raise It.
                          </p>
                        </div>

                        <div className={shellStyles.casinoDataCard} style={styles.overviewCard}>
                          <h3 style={styles.overviewCardTitle}>VIP Membership</h3>
                          {/* The VIP kit seal in its circular chrome frame, and the
                              prices this account would pay, read from the same intro
                              eligibility and plan data the VIP Membership page uses. */}
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'center',
                              margin: '12px 0',
                              '--vk-seal': 'clamp(88px, 24vw, 128px)',
                            }}
                          >
                            <VipSeal />
                          </div>
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                              gap: 10,
                              marginTop: 10,
                            }}
                          >
                            <VipPricePlate
                              compact
                              {...vipIntroPlateProps(rewardsVipIntroState)}
                              state={rewardsVipIntroState}
                            />
                            <VipPricePlate
                              compact
                              amount={`$${formatStoreUsd(VIP_MEMBERSHIP.yearly.price)}`}
                              unit="/Year"
                              note={
                                VIP_MEMBERSHIP.yearly.savings > 0
                                  ? `Save $${formatStoreUsd(VIP_MEMBERSHIP.yearly.savings)} A Year Compared With Monthly.`
                                  : 'Renews Every Year. Cancel Anytime.'
                              }
                            />
                          </div>
                          <a
                            href={TAB_ROUTES.vip}
                            aria-label="View VIP Plans"
                            style={{ ...styles.vipPlanAction, ...SD_ACTIVE, marginTop: 12 }}
                          >
                            View VIP Plans
                          </a>
                        </div>

                        <div className={shellStyles.casinoDataCard} style={styles.overviewCard}>
                          <h3 style={styles.overviewCardTitle}>Easter Eggs</h3>
                          <p style={styles.overviewCardText}>
                            Discover <strong>{TOTAL_EASTER_EGGS} Hidden Achievements</strong> Across{' '}
                            {EGG_CATEGORY_COUNT} Categories. From Performance To Legacy Milestones:
                            Eggs Pay Up To {EASTER_EGG_MONTHLY_CAP} Diamonds A Month On Top Of Your
                            Normal Cap. {EARNABLE_EGG_COUNT} Are Live Now.
                          </p>
                        </div>
                      </div>

                      <div className={shellStyles.rewardsQuickStats} style={styles.quickStats}>
                        <div style={styles.quickStat}>
                          <span style={styles.quickStatValue}>{DAILY_CAP.free}</span>
                          <span style={styles.quickStatLabel}>Daily Cap (Free)</span>
                        </div>
                        <div style={styles.quickStat}>
                          <span style={styles.quickStatValue}>
                            {Object.keys(VIP_MEMBERSHIP).length}
                          </span>
                          <span style={styles.quickStatLabel}>VIP Plans</span>
                        </div>
                        <div style={styles.quickStat}>
                          <span style={styles.quickStatValue}>{TOTAL_EASTER_EGGS}</span>
                          <span style={styles.quickStatLabel}>Easter Eggs</span>
                        </div>
                        <div style={styles.quickStat}>
                          <span style={styles.quickStatValue}>{STANDARD_REWARDS.length}</span>
                          <span style={styles.quickStatLabel}>Standard Rewards</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* DIAMOND REWARDS SUB-TAB */}
                  {rewardsSubTab === 'diamonds' && (
                    <div
                      id="rewards-panel-diamonds"
                      role="tabpanel"
                      aria-labelledby="rewards-tab-diamonds"
                      tabIndex={0}
                      className={shellStyles.subPanel}
                      style={styles.diamondRewardsSection}
                    >
                      <h2 style={styles.earnTitle}>Diamond Rewards</h2>
                      <p style={styles.introText}>
                        All {TOTAL_WAYS_TO_EARN} Ways You Can Earn Diamonds On Smarter.Poker:{' '}
                        {STANDARD_REWARDS.length} Standard Rewards Plus {TOTAL_EASTER_EGGS} Hidden
                        Achievements
                      </p>

                      {/* Daily Cap Banner */}
                      <div className={shellStyles.rewardsCapBanner} style={styles.capBanner}>
                        <div style={styles.capInfo}>
                          <span style={styles.capNumber}>{DAILY_CAP.free}</span>
                          <span style={styles.capLabel}>
                            Daily Cap · {fmt(MONTHLY_CAP.free)} A Month
                          </span>
                        </div>
                        <div style={styles.capDivider} />
                        <div style={styles.capInfo}>
                          <span style={styles.capNumber}>{DAILY_CAP.vip}</span>
                          <span style={styles.capLabel}>
                            VIP Daily Cap · {fmt(MONTHLY_CAP.vip)} A Month
                          </span>
                        </div>
                        <div style={styles.capDivider} />
                        <div style={styles.streakMultipliers}>
                          <div style={styles.multiplierItem}>
                            <span style={styles.multiplierValue}>1.5x</span>
                            <span style={styles.multiplierLabel}>Share Streak 7d</span>
                          </div>
                          <div style={styles.multiplierItem}>
                            <span style={styles.multiplierValue}>2.0x</span>
                            <span style={styles.multiplierLabel}>Share Streak 30d</span>
                          </div>
                        </div>
                      </div>
                      <p style={styles.introText}>
                        The Cap Is Measured After Your Share Streak Multiplier: Multipliers Help You
                        Reach {DAILY_CAP.free} Diamonds A Day With Less Work, They Never Raise It.
                        Easter Eggs Draw On A Separate {EASTER_EGG_MONTHLY_CAP} Diamonds Per Month
                        Budget On Top. 100 Diamonds = $1, So {fmt(MONTHLY_CAP.free)} Diamonds A
                        Month = ${(MONTHLY_CAP.free / 100).toFixed(0)}.
                      </p>

                      {/* Standard Rewards List */}
                      <div style={styles.rewardCategory}>
                        <h3 style={styles.categoryTitle}>All Standard Rewards</h3>
                        <div style={styles.rewardList}>
                          {STANDARD_REWARDS.map((reward, idx) => (
                            <div
                              key={idx}
                              className={shellStyles.rewardRow}
                              style={styles.rewardItem}
                            >
                              <div style={styles.rewardDetails}>
                                <span style={styles.rewardName}>
                                  <RewardDetailLink reward={reward}>
                                    {marketplaceCopy(reward.name)}
                                  </RewardDetailLink>
                                </span>
                                <span style={styles.rewardNote}>
                                  {marketplaceCopy(reward.note)}
                                </span>
                              </div>
                              <span style={styles.rewardAmount}>
                                {marketplaceCopy(reward.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {rewardsSubTab === 'earn' && (
                    <div
                      id="rewards-panel-earn"
                      role="tabpanel"
                      aria-labelledby="rewards-tab-earn"
                      tabIndex={0}
                      className={shellStyles.subPanel}
                    >
                      <h2 style={styles.earnTitle}>Earn Diamonds</h2>
                      <UnifiedEarnFeed />
                    </div>
                  )}

                  {/* EASTER EGGS SUB-TAB */}
                  {rewardsSubTab === 'eggs' && (
                    <div
                      id="rewards-panel-eggs"
                      role="tabpanel"
                      aria-labelledby="rewards-tab-eggs"
                      tabIndex={0}
                      className={shellStyles.subPanel}
                      style={styles.easterEggsSection}
                    >
                      <h2 style={styles.earnTitle}>
                        Easter Eggs - {TOTAL_EASTER_EGGS} Hidden Achievements
                      </h2>
                      <p style={styles.introText}>
                        {TOTAL_EASTER_EGGS} Hidden Achievements Across {EGG_CATEGORY_COUNT}{' '}
                        Categories: {EARNABLE_EGG_COUNT} Are Unlockable Today, The Rest Arrive As
                        Tracking Expands. Eggs Pay Up To {EASTER_EGG_MONTHLY_CAP} Diamonds A Month
                        On Top Of Your Normal Daily Cap, And The Biggest Single Egg Pays{' '}
                        {biggestEggValue()} Diamonds.
                      </p>

                      {/* Performance Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.performance} ({EASTER_EGG_COUNTS.performance}{' '}
                          Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.performance.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Timing & Loyalty Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.timing_loyalty} ({EASTER_EGG_COUNTS.timing_loyalty}{' '}
                          Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.timing_loyalty.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Strategy & Mastery Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.strategy_mastery} (
                          {EASTER_EGG_COUNTS.strategy_mastery} Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.strategy_mastery.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Social & Viral Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.social_viral} ({EASTER_EGG_COUNTS.social_viral}{' '}
                          Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.social_viral.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Discovery Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.discovery} ({EASTER_EGG_COUNTS.discovery}{' '}
                          Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.discovery.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Legacy & Milestones Category */}
                      <div style={styles.eggCategory}>
                        <h3 style={styles.eggCategoryTitle}>
                          {EGG_CATEGORY_LABELS.legacy_milestones} (
                          {EASTER_EGG_COUNTS.legacy_milestones} Achievements)
                        </h3>
                        <div className={shellStyles.responsiveGrid} style={styles.eggGrid}>
                          {EASTER_EGGS.legacy_milestones.map((egg) => (
                            <div
                              key={egg.id}
                              className={shellStyles.casinoProductCard}
                              style={styles.eggCard}
                            >
                              <h4 style={styles.eggName}>
                                <RewardDetailLink reward={egg}>
                                  {marketplaceCopy(egg.name)}
                                </RewardDetailLink>
                              </h4>
                              <div
                                style={{
                                  ...styles.rarityBadge,
                                  ...styles[
                                    `rarity${egg.rarity.charAt(0).toUpperCase() + egg.rarity.slice(1)}`
                                  ],
                                  ...SD_STAT,
                                  ...(egg.rarity === 'legendary' ? { color: SD_TEXT } : {}),
                                }}
                              >
                                {marketplaceCopy(egg.rarity)}
                              </div>
                              <div style={styles.eggReward}>{marketplaceCopy(egg.reward)}</div>
                              <p style={styles.eggTrigger}>{marketplaceCopy(egg.trigger)}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* ═══════════════════════════════════════════════════════════════════ */}
              {/* CLUB SHOP TAB: Diamond-funded marketplace items from user's club */}
              {/* ═══════════════════════════════════════════════════════════════════ */}
              {activeTab === 'club-shop' && (
                <>
                  {/* Success Flash */}
                  {clubShopSuccess && (
                    <div role="status" aria-live="polite" style={styles.clubSuccessStatus}>
                      {clubShopSuccess}
                    </div>
                  )}

                  {/* Purchase Confirm Modal */}
                  {clubShopBuyTarget && (
                    <div
                      onClick={() => !clubShopProcessing && setClubShopBuyTarget(null)}
                      className={shellStyles.dialogBackdrop}
                      style={{
                        position: 'fixed',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(4, 13, 24, 0.82)',
                        backdropFilter: 'blur(6px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 'max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px))',
                        zIndex: 10120,
                      }}
                    >
                      <div
                        ref={clubShopDialogRef}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="club-shop-dialog-title"
                        aria-describedby="club-shop-dialog-description"
                        tabIndex={-1}
                        onClick={(e) => e.stopPropagation()}
                        className={shellStyles.dialogPanel}
                        style={{
                          ...SD_PANEL,
                          padding: 28,
                          maxWidth: 420,
                          width: '90%',
                        }}
                      >
                        <h3
                          id="club-shop-dialog-title"
                          style={{ fontSize: 20, fontWeight: 700, color: SD_TEXT, marginBottom: 16 }}
                        >
                          {clubShopBuyTarget.purchaseWasResumed
                            ? 'Verify Purchase'
                            : 'Confirm Purchase'}
                        </h3>
                        <div className={shellStyles.dialogProductRow}>
                          <div className={shellStyles.dialogProductMedia}>
                            {clubShopBuyArt?.kind === 'image' ? (
                              <img
                                src={clubShopBuyArt.source}
                                alt={marketplaceCopy(clubShopBuyTarget.name)}
                                className={shellStyles.dialogProductImage}
                              />
                            ) : clubShopBuyArt?.kind === 'atlas' ? (
                              <div
                                role="img"
                                aria-label={marketplaceCopy(clubShopBuyTarget.name)}
                                className={shellStyles.dialogProductAtlas}
                                style={{ backgroundPosition: clubShopBuyArt?.position }}
                              />
                            ) : (
                              <div role="status" className={shellStyles.dialogProductUnavailable}>
                                Reviewed Product Art Unavailable
                              </div>
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: SD_TEXT }}>
                              {marketplaceCopy(clubShopBuyTarget.name)}
                            </div>
                            <div
                              id="club-shop-dialog-description"
                              style={{ fontSize: 13, color: SD_SILVER }}
                            >
                              {marketplaceCopy(clubShopBuyTarget.description || '')}
                            </div>
                          </div>
                        </div>
                        <div className={shellStyles.dialogPriceGrid}>
                          <div
                            className={shellStyles.dialogMetric}
                            style={{
                              ...SD_STAT,
                              flex: 1,
                              padding: '12px 16px',
                              textAlign: 'center',
                            }}
                          >
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: SD_SILVER,
                                textTransform: 'capitalize',
                                letterSpacing: 1,
                              }}
                            >
                              Item Price
                            </div>
                            <div
                              style={{
                                fontSize: 20,
                                fontWeight: 700,
                                color: SD_TEXT,
                                marginTop: 4,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {clubShopBuyTarget.price.toLocaleString()}
                            </div>
                          </div>
                          <div
                            className={shellStyles.dialogMetric}
                            style={{
                              ...SD_STAT,
                              flex: 1,
                              padding: '12px 16px',
                              textAlign: 'center',
                            }}
                          >
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: SD_SILVER,
                                textTransform: 'capitalize',
                                letterSpacing: 1,
                              }}
                            >
                              Your Balance
                            </div>
                            <div
                              style={{
                                fontSize: 20,
                                fontWeight: 700,
                                color: SD_CYAN,
                                marginTop: 4,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {visibleClubDiamondBalance === null
                                ? 'Unavailable'
                                : visibleClubDiamondBalance.toLocaleString()}
                            </div>
                          </div>
                        </div>
                        {clubShopBuyTarget.purchaseWasResumed && (
                          <div
                            role="status"
                            style={{
                              color: SD_ICE,
                              fontSize: 13,
                              fontWeight: 600,
                              marginBottom: 12,
                              textAlign: 'center',
                            }}
                          >
                            This Reuses The Original Protected Request. The Server Will Verify Its
                            Authoritative Result Even If Balance Or Availability Changed.
                          </div>
                        )}
                        {!clubShopBuyTarget.purchaseWasResumed &&
                          clubShopBuyTarget.price > 0 &&
                          visibleClubDiamondBalance < clubShopBuyTarget.price && (
                            <div
                              style={{
                                color: '#ff6b6b',
                                fontSize: 13,
                                fontWeight: 600,
                                marginBottom: 12,
                                textAlign: 'center',
                              }}
                            >
                              Insufficient Diamonds. You Need{' '}
                              {(
                                clubShopBuyTarget.price - visibleClubDiamondBalance
                              ).toLocaleString()}{' '}
                              More.
                            </div>
                          )}
                        <div className={shellStyles.dialogActions}>
                          <button
                            className={shellStyles.dialogSecondaryAction}
                            onClick={() => setClubShopBuyTarget(null)}
                            disabled={clubShopProcessing}
                            style={{
                              ...SD_CONTROL,
                              flex: 1,
                              padding: '12px',
                              fontSize: 14,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            className={shellStyles.dialogPrimaryAction}
                            onClick={handleClubPurchase}
                            disabled={
                              clubShopProcessing ||
                              (!clubShopBuyTarget.purchaseWasResumed &&
                                clubShopBuyTarget.price > 0 &&
                                visibleClubDiamondBalance < clubShopBuyTarget.price)
                            }
                            style={{
                              ...SD_ACTIVE,
                              flex: 1,
                              padding: '12px',
                              fontSize: 14,
                              fontWeight: 700,
                              cursor: clubShopProcessing ? 'wait' : 'pointer',
                            }}
                          >
                            {clubShopProcessing
                              ? clubShopBuyTarget.purchaseWasResumed
                                ? 'Verifying...'
                                : 'Purchasing...'
                              : clubShopBuyTarget.purchaseWasResumed
                                ? 'Verify Purchase'
                                : 'Confirm Purchase'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* The Club Shop title lives in the image header above; this
                      compact readout panel carries the live balance and the
                      one-line description. */}
                  <div className={shellStyles.storeIntroPanel}>
                    <p className={shellStyles.storeIntroBalance}>
                      <span style={styles.clubBalanceStatus}>
                        {visibleClubDiamondBalance !== null
                          ? `${visibleClubDiamondBalance.toLocaleString()} Diamonds`
                          : clubShopAuthPending || clubShopLoading
                            ? 'Loading Balance...'
                            : committedStoreAccountId
                              ? 'Balance Unavailable'
                              : 'Sign In To View Balance'}
                      </span>
                    </p>
                    <p className={shellStyles.storeIntroText}>
                      Purchase Verified In-Game Access For Your Club With Diamonds: Time Banks And
                      The Platform All Throwables Pack.
                    </p>
                  </div>

                  {clubShopAuthPending ? (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{ ...SD_PANEL, textAlign: 'center', padding: 40, color: SD_SILVER }}
                    >
                      <ClubShopLoadingText />
                    </div>
                  ) : !committedStoreAccountId ? (
                    <SignedOutClubShopPreview />
                  ) : clubShopError ? (
                    <div
                      role="alert"
                      style={{
                        ...SD_PANEL,
                        display: 'grid',
                        justifyItems: 'center',
                        gap: 14,
                        padding: 40,
                        color: '#ff6b6b',
                        textAlign: 'center',
                      }}
                    >
                      <div>{marketplaceCopy(clubShopError)}</div>
                      {clubShopAccessRefused ? (
                        <Link href="/hub/club-shop" style={{ ...styles.paintedSecondaryAction, ...SD_CONTROL }}>
                          Open My Club Shop
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => loadClubShop(false)}
                          disabled={clubShopLoading}
                          style={{
                            ...styles.paintedSecondaryAction,
                            ...SD_CONTROL,
                            minHeight: 44,
                            padding: '10px 22px',
                            fontWeight: 700,
                            cursor: clubShopLoading ? 'wait' : 'pointer',
                          }}
                        >
                          {clubShopLoading ? 'Retrying...' : 'Retry Club Shop'}
                        </button>
                      )}
                    </div>
                  ) : clubShopLoading && !clubShopSnapshotOwned ? (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{ ...SD_PANEL, textAlign: 'center', padding: 40, color: SD_SILVER }}
                    >
                      <ClubShopLoadingText />
                    </div>
                  ) : !clubShopClubId ? (
                    clubShopLoaded ? (
                      <div style={{ ...SD_PANEL, textAlign: 'center', padding: 40 }}>
                        <div
                          style={{ fontSize: 16, color: SD_TEXT, fontWeight: 600 }}
                        >
                          No Club Found
                        </div>
                        <p style={{ fontSize: 13, color: SD_SILVER, marginTop: 8 }}>
                          Join A Club To Access The Club Shop.
                        </p>
                      </div>
                    ) : (
                      <div
                        role="status"
                        aria-live="polite"
                        style={{ textAlign: 'center', padding: 40, color: SD_SILVER }}
                      >
                        <ClubShopLoadingText />
                      </div>
                    )
                  ) : !clubShopSnapshotOwned ? (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{ textAlign: 'center', padding: 40, color: SD_SILVER }}
                    >
                      <ClubShopLoadingText />
                    </div>
                  ) : (
                    <div className={shellStyles.clubShopSurface}>
                      {/* Sub-tabs: Store / My Purchases / Manage (admin) */}
                      <div
                        role="group"
                        aria-label="Club Shop Views"
                        style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}
                      >
                        {[
                          {
                            key: 'store',
                            label: `Store (${visibleClubShopItems.length})`,
                          },
                          {
                            key: 'my-purchases',
                            label: `My Purchases (${visibleClubShopPurchases.length})`,
                          },
                          ...(clubShopIsAdmin ? [{ key: 'manage', label: 'Manage' }] : []),
                        ].map((st) => (
                          <button
                            type="button"
                            key={st.key}
                            aria-pressed={clubShopSubTab === st.key}
                            onClick={() => {
                              selectClubShopSubTab(st.key);
                              if (st.key === 'manage' && !clubShopAdminLoaded) loadClubShopAdmin();
                            }}
                            style={{
                              ...(clubShopSubTab === st.key ? SD_ACTIVE : SD_CONTROL),
                              padding: '8px 20px',
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      {clubShopSubTab === 'store' && (
                        <>
                          {(clubUnavailableRecoveryItems.length > 0 ||
                            clubUnavailableRecoveryError) && (
                            <section
                              className={shellStyles.clubRecoveryNotice}
                              role={clubUnavailableRecoveryError ? 'alert' : 'status'}
                              aria-live="polite"
                            >
                              <strong>
                                {clubUnavailableRecoveryError
                                  ? 'Protected Purchase Review Unavailable'
                                  : 'Protected Purchases Need Review'}
                              </strong>
                              <span>
                                {clubUnavailableRecoveryError
                                  ? marketplaceCopy(clubUnavailableRecoveryError)
                                  : 'A Previous Purchase Is Still Protected, But Its Item Is No Longer In The Current Club Catalog. Do Not Start A Replacement While The Original Purchase Remains Locked For Verification.'}
                              </span>
                              {!clubUnavailableRecoveryError && (
                                <div className={shellStyles.clubRecoverySlots}>
                                  {clubUnavailableRecoveryItems.map((recovery, index) => (
                                    <span
                                      key={recovery.itemId}
                                      className={shellStyles.clubRecoverySlot}
                                    >
                                      Protected Purchase {index + 1}: Awaiting Original Catalog
                                      Terms
                                    </span>
                                  ))}
                                </div>
                              )}
                            </section>
                          )}
                          {/* Category Filters */}
                          <div
                            role="group"
                            aria-label="Club Shop Categories"
                            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}
                          >
                            {['All', 'Time Banks', 'Throwables'].map((cat) => (
                              <button
                                type="button"
                                key={cat}
                                aria-pressed={clubShopCategory === cat}
                                onClick={() => setClubShopCategory(cat)}
                                style={{
                                  ...(clubShopCategory === cat ? SD_ACTIVE : SD_CONTROL),
                                  padding: '6px 14px',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>

                          {/* Search + Sort */}
                          <div
                            className={shellStyles.controlRow}
                            style={{ display: 'flex', gap: 10, marginBottom: 20 }}
                          >
                            <input
                              data-preserve-case="true"
                              data-user-content="true"
                              type="text"
                              aria-label="Search Club Shop Items"
                              placeholder="Search Items..."
                              value={clubShopSearch}
                              onChange={(e) => setClubShopSearch(e.target.value)}
                              autoComplete="off"
                              spellCheck={false}
                              onKeyDown={(e) => { if (e.key === 'Escape' && (clubShopSearch)) { e.preventDefault(); e.stopPropagation(); setClubShopSearch(''); } }}
                              style={{
                                flex: 1,
                                padding: '10px 16px',
                                ...SD_CONTROL,
                                fontSize: 16,
                                boxSizing: 'border-box',
                              }}
                            />
                            <select
                              aria-label="Sort Club Shop Items"
                              value={clubShopSortMode}
                              onChange={(e) => setClubShopSortMode(e.target.value)}
                              style={{
                                padding: '10px 14px',
                                ...SD_CONTROL,
                                fontSize: 13,
                                cursor: 'pointer',
                              }}
                            >
                              <option value="newest">Newest First</option>
                              <option value="price-low">Price: Low To High</option>
                              <option value="price-high">Price: High To Low</option>
                              <option value="popular">Most Popular</option>
                            </select>
                          </div>

                          {/* Item Grid */}
                          {(() => {
                            let filtered = [...visibleClubShopItems];
                            if (clubShopCategory !== 'All') {
                              filtered = filtered.filter(
                                (i) =>
                                  (i.category || 'Time Banks').toLowerCase() ===
                                  clubShopCategory.toLowerCase()
                              );
                            }
                            if (clubShopSearch.trim()) {
                              const q = clubShopSearch.toLowerCase();
                              filtered = filtered.filter(
                                (i) =>
                                  i.name.toLowerCase().includes(q) ||
                                  (i.description || '').toLowerCase().includes(q)
                              );
                            }
                            // Sort
                            switch (clubShopSortMode) {
                              case 'price-low':
                                filtered.sort((a, b) => a.price - b.price);
                                break;
                              case 'price-high':
                                filtered.sort((a, b) => b.price - a.price);
                                break;
                              case 'popular':
                                filtered.sort(
                                  (a, b) => (b.purchase_count || 0) - (a.purchase_count || 0)
                                );
                                break;
                              default:
                                break; // newest = API order
                            }

                            if (filtered.length === 0) {
                              return (
                                <div style={{ textAlign: 'center', padding: 40 }}>
                                  <div
                                    style={{
                                      fontSize: 14,
                                      color: SD_SILVER,
                                      fontWeight: 600,
                                    }}
                                  >
                                    {visibleClubShopItems.length === 0
                                      ? 'The Shop Is Currently Empty.'
                                      : 'No Items Match Your Filter.'}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div
                                className={shellStyles.clubItemGrid}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                                  gap: 16,
                                }}
                              >
                                {filtered.map((item) => {
                                  const productArt = resolveClubShopProductArt(item);
                                  const blocked = item.available !== true;
                                  const blockedLabel = blocked
                                    ? item.availability_reason === 'sold_out'
                                      ? 'Sold Out'
                                      : item.availability_reason === 'not_yet_available'
                                        ? 'Not Yet Available'
                                        : item.availability_reason === 'no_longer_available'
                                          ? 'Offer Ended'
                                          : item.availability_reason === 'limit_reached'
                                            ? 'Limit Reached'
                                            : item.availability_reason === 'already_owned'
                                              ? 'Owned'
                                              : 'Unavailable'
                                    : 'Available';
                                  const diamondProjection = getClubDiamondPurchaseProjection(
                                    item.price,
                                    visibleClubDiamondBalance
                                  );
                                  const cardQuote = normalizeClubCardQuote(item.card_quote);
                                  const cardCharge = cardQuote?.cardCharge ?? null;
                                  const diamondPurchaseBalance =
                                    diamondProjection?.remainingBalance ?? null;
                                  const diamondShortfall = diamondProjection?.shortfall ?? null;
                                  const hasDiamondDebt = diamondProjection?.hasDebt === true;
                                  const cardPurchaseBalance =
                                    cardQuote?.cardPurchaseBalance ?? null;
                                  const isFreeItem =
                                    item.available === true && Number(item.price) === 0;
                                  const canPurchaseWithDiamonds =
                                    !blocked &&
                                    (isFreeItem ||
                                      (diamondProjection &&
                                        !diamondProjection.hasDebt &&
                                        diamondProjection.shortfall === 0));
                                  const diamondRecovery =
                                    clubDiamondRecoveryByItem[item.id] || EMPTY_COMMERCE_RECOVERY;
                                  const hasExactDiamondRecovery =
                                    diamondRecovery.status === 'recoverable';
                                  const canOpenDiamondReview =
                                    !['terms-changed', 'terms-unavailable', 'unavailable'].includes(
                                      diamondRecovery.status
                                    ) &&
                                    (hasExactDiamondRecovery || canPurchaseWithDiamonds);
                                  return (
                                    <article key={item.id} className={shellStyles.clubItemCard}>
                                      <div className={shellStyles.clubProductMedia}>
                                        {productArt.kind === 'image' ? (
                                          <img
                                            src={productArt.source}
                                            alt={marketplaceCopy(item.name)}
                                            loading="lazy"
                                            decoding="async"
                                            className={shellStyles.clubProductCutout}
                                          />
                                        ) : productArt.kind === 'atlas' ? (
                                          <div
                                            role="img"
                                            aria-label={marketplaceCopy(item.name)}
                                            className={shellStyles.clubProductAtlas}
                                            style={{
                                              backgroundPosition: productArt.position,
                                            }}
                                          />
                                        ) : (
                                          <div
                                            role="status"
                                            className={shellStyles.clubProductUnavailable}
                                          >
                                            Reviewed Product Art Unavailable
                                          </div>
                                        )}
                                        <span className={shellStyles.clubItemCategory}>
                                          {marketplaceCopy(item.category || 'Time Banks')}
                                        </span>
                                      </div>
                                      <div
                                        className={shellStyles.clubItemBody}
                                        style={{ padding: 14 }}
                                      >
                                        <div
                                          style={{
                                            fontSize: 15,
                                            fontWeight: 700,
                                            color: SD_TEXT,
                                            marginBottom: 4,
                                          }}
                                        >
                                          {marketplaceCopy(item.name)}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: 13,
                                            color: SD_SILVER,
                                            marginBottom: 10,
                                            lineHeight: 1.45,
                                          }}
                                        >
                                          {marketplaceCopy(item.description || 'No Description.')}
                                        </div>
                                        <Link
                                          href={`/hub/club-shop/${encodeURIComponent(item.id)}?clubId=${encodeURIComponent(clubShopClubId)}`}
                                          style={{
                                            display: 'inline-flex',
                                            minHeight: 44,
                                            alignItems: 'center',
                                            color: SD_ICE,
                                            fontSize: 12,
                                            fontWeight: 700,
                                            textDecoration: 'none',
                                          }}
                                        >
                                          View Item Details
                                        </Link>
                                        <div
                                          className={shellStyles.clubPriceActions}
                                          style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                          }}
                                        >
                                          <div>
                                            <span
                                              style={{
                                                fontSize: 16,
                                                fontWeight: 700,
                                                color: SD_CYAN,
                                                fontVariantNumeric: 'tabular-nums',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 4,
                                              }}
                                            >
                                              {item.price.toLocaleString()} Diamonds
                                            </span>
                                            {item.on_sale && (
                                              <span
                                                style={{
                                                  display: 'block',
                                                  color: SD_SILVER,
                                                  fontSize: 12,
                                                  textDecoration: 'line-through',
                                                }}
                                              >
                                                Regular{' '}
                                                {Number(item.list_price || 0).toLocaleString()}{' '}
                                                Diamonds
                                              </span>
                                            )}
                                            <div className={shellStyles.cardEquivalent}>
                                              {hasDiamondDebt
                                                ? 'Resolve Diamond Balance Before Card Checkout'
                                                : cardCharge == null
                                                  ? 'Card Limit Exceeded'
                                                  : diamondShortfall > 0
                                                    ? `Need ${diamondShortfall.toLocaleString()} More Diamonds · Card $${formatStoreUsd(cardCharge)} Leaves ${cardPurchaseBalance.toLocaleString()}`
                                                    : `Diamonds Leave ${diamondPurchaseBalance.toLocaleString()} · Card $${formatStoreUsd(cardCharge)} Leaves ${cardPurchaseBalance.toLocaleString()}`}
                                            </div>
                                            {(item.purchase_count || 0) > 0 && (
                                              <div
                                                style={{
                                                  fontSize: 12,
                                                  color: SD_SILVER,
                                                  marginTop: 2,
                                                }}
                                              >
                                                {item.purchase_count} Sold
                                              </div>
                                            )}
                                            {/* marketplace-items already
                                                returns my_purchase_count and
                                                clubCardCheckout already
                                                validates it. The card was the
                                                only place that dropped it, so
                                                a shopper could not see what
                                                they already own. */}
                                            {(item.my_purchase_count || 0) > 0 && (
                                              <div
                                                style={{
                                                  fontSize: 12,
                                                  fontWeight: 700,
                                                  color: SD_ICE,
                                                  marginTop: 2,
                                                }}
                                              >
                                                You Own {item.my_purchase_count}
                                              </div>
                                            )}
                                          </div>
                                          <div className={shellStyles.clubItemActions}>
                                            <button
                                              type="button"
                                              onClick={() => openClubPurchaseReview(item)}
                                              disabled={
                                                !canOpenDiamondReview ||
                                                clubShopCardProcessingId === item.id
                                              }
                                            >
                                              {hasExactDiamondRecovery
                                                ? 'Verify Purchase'
                                                : blocked
                                                  ? blockedLabel
                                                  : isFreeItem
                                                    ? 'Claim Free'
                                                    : canPurchaseWithDiamonds
                                                      ? 'Buy With Diamonds'
                                                      : 'More Diamonds Needed'}
                                            </button>
                                            {!blocked && (
                                              <button
                                                type="button"
                                                onClick={() => handleClubCardCheckout(item)}
                                                disabled={
                                                  Boolean(clubShopCardProcessingId) || !cardQuote
                                                }
                                              >
                                                {clubShopCardProcessingId === item.id
                                                  ? 'Opening...'
                                                  : cardCharge == null
                                                    ? isFreeItem
                                                      ? 'No Card Charge'
                                                      : hasDiamondDebt
                                                        ? 'Card Checkout Paused'
                                                        : 'Card Unavailable'
                                                    : `Card $${formatStoreUsd(cardCharge)}`}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        {diamondRecovery.message && (
                                          <div
                                            role={hasExactDiamondRecovery ? 'status' : 'alert'}
                                            style={{
                                              marginTop: 10,
                                              color: hasExactDiamondRecovery
                                                ? SD_ICE
                                                : '#ff6b6b',
                                              fontSize: 12,
                                              lineHeight: 1.45,
                                            }}
                                          >
                                            {marketplaceCopy(diamondRecovery.message)}
                                          </div>
                                        )}
                                      </div>
                                    </article>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </>
                      )}

                      {/* My Purchases Sub-Tab */}
                      {clubShopSubTab === 'my-purchases' && (
                        <>
                          {visibleClubShopPurchases.length === 0 ? (
                            <div style={styles.clubEmptyState}>
                              <div
                                style={{
                                  fontSize: 14,
                                  color: SD_SILVER,
                                  fontWeight: 600,
                                }}
                              >
                                No Purchases Yet.
                              </div>
                              <button
                                onClick={() => selectClubShopSubTab('store')}
                                style={{
                                  ...styles.paintedPrimaryAction,
                                  ...SD_ACTIVE,
                                  marginTop: 12,
                                  padding: '10px 24px',
                                  fontSize: 14,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                Browse Store
                              </button>
                            </div>
                          ) : (
                            <div
                              role="region"
                              aria-label="Club Shop Purchase History"
                              tabIndex={0}
                              style={styles.clubLedgerViewport}
                            >
                              <table style={styles.clubLedgerTable}>
                                <thead>
                                  <tr style={{ borderBottom: '1px solid #445e77' }}>
                                    <th
                                      style={{
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: SD_SILVER,
                                        textTransform: 'capitalize',
                                      }}
                                    >
                                      Item
                                    </th>
                                    <th
                                      style={{
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: SD_SILVER,
                                        textTransform: 'capitalize',
                                      }}
                                    >
                                      Category
                                    </th>
                                    <th
                                      style={{
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: SD_SILVER,
                                        textTransform: 'capitalize',
                                      }}
                                    >
                                      Price Paid
                                    </th>
                                    <th
                                      style={{
                                        padding: '12px 16px',
                                        textAlign: 'left',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: SD_SILVER,
                                        textTransform: 'capitalize',
                                      }}
                                    >
                                      Date
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {visibleClubShopPurchases.map((p) => {
                                    const itemData = visibleClubShopItems.find(
                                      (i) => i.id === p.item_id
                                    );
                                    const name = p.item_name || itemData?.name || 'Unknown Item';
                                    const cat =
                                      p.item_category || itemData?.category || 'Time Banks';
                                    const dateStr = p.created_at
                                      ? new Date(p.created_at).toLocaleDateString()
                                      : '';
                                    return (
                                      <tr
                                        key={p.id}
                                        style={{ borderBottom: '1px solid #445e77' }}
                                      >
                                        <td
                                          style={{
                                            padding: '12px 16px',
                                            fontSize: 14,
                                            fontWeight: 700,
                                            color: SD_TEXT,
                                          }}
                                        >
                                          {marketplaceCopy(name)}
                                        </td>
                                        <td style={{ padding: '12px 16px' }}>
                                          <span style={styles.clubCategoryPlate}>
                                            {marketplaceCopy(cat)}
                                          </span>
                                        </td>
                                        <td
                                          style={{
                                            padding: '12px 16px',
                                            fontSize: 14,
                                            fontWeight: 800,
                                            color: SD_CYAN,
                                            fontVariantNumeric: 'tabular-nums',
                                          }}
                                        >
                                          {(p.price_paid || 0).toLocaleString()}{' '}
                                          {p.currency === 'chips' ? 'Chips' : 'Diamonds'}
                                          {p.refunded_at && (
                                            <span
                                              style={{
                                                display: 'block',
                                                marginTop: 2,
                                                color: '#ff6b6b',
                                                fontSize: 12,
                                                fontWeight: 700,
                                              }}
                                            >
                                              Refunded
                                            </span>
                                          )}
                                        </td>
                                        <td
                                          style={{
                                            padding: '12px 16px',
                                            fontSize: 12,
                                            color: SD_SILVER,
                                          }}
                                        >
                                          {dateStr}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </>
                      )}

                      {/* Manage Sub-Tab (admin only) */}
                      {clubShopSubTab === 'manage' && clubShopIsAdmin && (
                        <>
                          {clubShopAdminLoading && !clubShopAdminLoaded && (
                            <div
                              role="status"
                              aria-live="polite"
                              style={{
                                minHeight: 44,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                marginBottom: 16,
                                ...SD_STAT,
                                color: SD_ICE,
                                fontSize: 13,
                                fontWeight: 700,
                              }}
                            >
                              Loading Verified Sales Ledger...
                            </div>
                          )}

                          {clubShopAdminError && (
                            <div
                              role="alert"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                marginBottom: 16,
                                padding: '12px 14px',
                                ...SD_STAT,
                                color: '#ff6b6b',
                              }}
                            >
                              <span>{marketplaceCopy(clubShopAdminError)}</span>
                              <button
                                type="button"
                                onClick={loadClubShopAdmin}
                                disabled={clubShopAdminLoading}
                                style={{
                                  ...styles.paintedSecondaryAction,
                                  ...SD_CONTROL,
                                  minHeight: 44,
                                  padding: '8px 16px',
                                  fontWeight: 800,
                                  cursor: clubShopAdminLoading ? 'wait' : 'pointer',
                                }}
                              >
                                {clubShopAdminLoading ? 'Retrying...' : 'Retry Report'}
                              </button>
                            </div>
                          )}

                          {clubShopAdminReport && !clubShopAdminReport.complete && (
                            <div
                              role="status"
                              style={{
                                marginBottom: 16,
                                padding: '12px 14px',
                                ...SD_STAT,
                                color: SD_TEXT,
                                fontSize: 12,
                                fontWeight: 700,
                              }}
                            >
                              Report Is Partial: {fmt(clubShopAdminReport.processedRows)} Of{' '}
                              {clubShopAdminReport.totalRowsExact
                                ? fmt(clubShopAdminReport.totalRows)
                                : `At Least ${fmt(clubShopAdminReport.totalRows)}`}{' '}
                              Ledger Rows Were Processed.
                            </div>
                          )}

                          {/* Admin Stats */}
                          {clubShopAdminReport &&
                            !clubShopAdminError &&
                            (() => {
                              const total = clubShopAdminItems.length;
                              const active = clubShopAdminItems.filter((i) => i.is_active).length;
                              const diamondTotals = clubShopAdminReport?.diamondTotals || {};
                              const legacyChipTotals = clubShopAdminReport?.legacyChipTotals || {};
                              return (
                                <>
                                  <div
                                    style={{
                                      display: 'grid',
                                      gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                                      gap: 12,
                                      marginBottom: 12,
                                    }}
                                  >
                                    {[
                                      { label: 'Total Items', val: total },
                                      { label: 'Active', val: active },
                                      {
                                        label: 'Net Diamond Sales',
                                        val: fmt(diamondTotals.netSales),
                                      },
                                      { label: 'Diamonds Burned', val: fmt(diamondTotals.net) },
                                      {
                                        label: 'Diamond Refunds',
                                        val: fmt(diamondTotals.refunded),
                                      },
                                    ].map((stat) => (
                                      <div
                                        key={stat.label}
                                        className={shellStyles.clubAdminStat}
                                        style={{
                                          ...SD_STAT,
                                          padding: '16px 14px',
                                          textAlign: 'center',
                                        }}
                                      >
                                        <div
                                          style={{
                                            fontSize: 22,
                                            fontWeight: 800,
                                            color: SD_CYAN,
                                            fontVariantNumeric: 'tabular-nums',
                                          }}
                                        >
                                          {stat.val}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: 12,
                                            color: SD_SILVER,
                                            fontWeight: 600,
                                            marginTop: 4,
                                          }}
                                        >
                                          {stat.label}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  <div
                                    className={shellStyles.clubAdminOwnershipNotice}
                                    style={{
                                      marginBottom: 24,
                                      padding: '10px 12px',
                                      color: SD_SILVER,
                                      fontSize: 12,
                                      lineHeight: 1.6,
                                    }}
                                  >
                                    Club Shop Sales Are 100% Platform-Owned Diamond Burns. No Club,
                                    Owner, Agent, Affiliate, Or Commission Ledger Is Credited.
                                    {Number(legacyChipTotals.sales || 0) > 0 && (
                                      <span style={{ display: 'block', color: SD_TEXT }}>
                                        Legacy History: {fmt(legacyChipTotals.netSales)} Net Chip
                                        Sales / {fmt(legacyChipTotals.net)} Chips. These Are Kept
                                        Separate From Diamond Totals.
                                      </span>
                                    )}
                                  </div>
                                </>
                              );
                            })()}

                          {/* Windowed sales report: lifetime totals above, the
                              last 7, 30 or 90 days here. Read only. */}
                          <ClubShopSalesAnalytics
                            accountId={committedStoreAccountId}
                            clubId={clubShopClubId}
                            snapshotOwned={clubShopSnapshotOwned}
                          />

                          {/* Purchase Ledger (who bought what, and refunds) */}
                          <ClubShopPurchaseLedger
                            accountId={committedStoreAccountId}
                            clubId={clubShopClubId}
                            snapshotOwned={clubShopSnapshotOwned}
                            onLedgerChanged={() => {
                              clubShopLoadingRef.current = false;
                              // Without this the operator report's own guard
                              // drops the refresh, and a refund leaves the
                              // lifetime totals and per-item counts stale.
                              clubShopAdminLoadingRef.current = false;
                              loadClubShopAdmin();
                              loadClubShop(true);
                            }}
                          />

                          {/* Create Item Form */}
                          <div
                            className={shellStyles.clubAdminCreatePanel}
                            style={{
                              ...SD_PANEL,
                              padding: 20,
                              marginBottom: 24,
                            }}
                          >
                            <h3
                              style={{
                                fontSize: 15,
                                fontWeight: 700,
                                color: SD_TEXT,
                                marginBottom: 14,
                              }}
                            >
                              Create Shop Item
                            </h3>
                            <div
                              className={shellStyles.controlRow}
                              style={{ display: 'flex', gap: 10, marginBottom: 10 }}
                            >
                              <input
                                data-preserve-case="true"
                                data-user-content="true"
                                aria-label="Item Name"
                                value={clubShopNewName}
                                onChange={(e) => setClubShopNewName(e.target.value)}
                                placeholder="Item Name"
                                maxLength={100}
                                style={{
                                  flex: 2,
                                  padding: '10px 14px',
                                  ...SD_CONTROL,
                                  fontSize: 14,
                                }}
                              />
                              <input
                                type="number"
                                aria-label="Price In Diamonds"
                                value={clubShopNewPrice}
                                onChange={(e) => setClubShopNewPrice(e.target.value)}
                                placeholder="Price (Diamonds)"
                                min="1"
                                max={clubShopMaximumCardFundedPrice || undefined}
                                step="1"
                                style={{
                                  flex: 1,
                                  padding: '10px 14px',
                                  ...SD_CONTROL,
                                  fontSize: 14,
                                }}
                              />
                            </div>
                            <div
                              role="status"
                              style={{
                                color: clubShopMaximumCardFundedPrice
                                  ? SD_SILVER
                                  : '#ff6b6b',
                                fontSize: 12,
                                margin: '-2px 0 10px',
                              }}
                            >
                              {clubShopMaximumCardFundedPrice
                                ? `Current Card-Compatible Price Limit: ${clubShopMaximumCardFundedPrice.toLocaleString()} Diamonds.`
                                : 'Current Card Price Limit Is Unavailable. Item Creation Is Paused.'}
                            </div>
                            <input
                              data-preserve-case="true"
                              data-user-content="true"
                              aria-label="Item Description"
                              value={clubShopNewDesc}
                              onChange={(e) => setClubShopNewDesc(e.target.value)}
                              placeholder="Description (Optional)"
                              maxLength={500}
                              style={{
                                width: '100%',
                                padding: '10px 14px',
                                ...SD_CONTROL,
                                fontSize: 14,
                                marginBottom: 10,
                                boxSizing: 'border-box',
                              }}
                            />
                            <div
                              className={shellStyles.controlRow}
                              style={{ display: 'flex', gap: 10, marginBottom: 14 }}
                            >
                              <select
                                aria-label="Item Category"
                                value={clubShopNewCategory}
                                onChange={(e) => setClubShopNewCategory(e.target.value)}
                                style={{
                                  flex: 1,
                                  padding: '10px 14px',
                                  ...SD_CONTROL,
                                  fontSize: 13,
                                  cursor: 'pointer',
                                }}
                              >
                                {CLUB_ADMIN_CREATABLE_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                aria-label="Time Bank Uses Delivered"
                                value={clubShopNewGrantQty}
                                onChange={(e) => setClubShopNewGrantQty(e.target.value)}
                                placeholder="Uses Delivered"
                                min="1"
                                max="1000"
                                step="1"
                                style={{
                                  flex: 1,
                                  padding: '10px 14px',
                                  ...SD_CONTROL,
                                  fontSize: 14,
                                }}
                              />
                              <input
                                data-preserve-case="true"
                                data-user-content="true"
                                aria-label="Item Image URL"
                                value={clubShopNewImage}
                                onChange={(e) => setClubShopNewImage(e.target.value)}
                                placeholder="Image URL (Optional)"
                                style={{
                                  flex: 1,
                                  padding: '10px 14px',
                                  ...SD_CONTROL,
                                  fontSize: 14,
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              disabled={
                                clubShopProcessing ||
                                !clubShopNewName.trim() ||
                                !clubShopNewPrice ||
                                !Number.isSafeInteger(Number(clubShopNewGrantQty)) ||
                                Number(clubShopNewGrantQty) < 1 ||
                                Number(clubShopNewGrantQty) > 1000 ||
                                !clubShopMaximumCardFundedPrice
                              }
                              onClick={async () => {
                                if (clubShopProcessingRef.current) return;
                                const expectedAccountId = committedStoreAccountId;
                                const expectedClubId = clubShopClubId;
                                if (
                                  !clubShopSnapshotOwned ||
                                  !clubShopIsAdmin ||
                                  !expectedAccountId ||
                                  !expectedClubId ||
                                  (routeClubId && expectedClubId !== routeClubId) ||
                                  clubShopPurchaseOwnerRef.current.accountId !==
                                    expectedAccountId ||
                                  clubShopPurchaseOwnerRef.current.clubId !== expectedClubId ||
                                  getAuthUser()?.id !== expectedAccountId
                                ) {
                                  showStoreToast(
                                    'error',
                                    'The Club Shop Changed. Reload The Current Club Before Managing.'
                                  );
                                  return;
                                }
                                if (clubShopNewCategory === 'Throwables') {
                                  setClubShopNewCategory('Time Banks');
                                  showStoreToast(
                                    'warning',
                                    'The All Throwables Pack Is Platform Managed And Cannot Be Split.'
                                  );
                                  return;
                                }
                                const now = Date.now();
                                if (now - clubShopLastCreate < 3000) {
                                  showStoreToast(
                                    'warning',
                                    'Please Wait Before Creating Another Item'
                                  );
                                  return;
                                }
                                const price = Number(clubShopNewPrice);
                                const grantQty = Number(clubShopNewGrantQty);
                                if (!Number.isSafeInteger(price) || price <= 0) {
                                  showStoreToast('error', 'Price Must Be A Positive Whole Number.');
                                  return;
                                }
                                if (
                                  !Number.isSafeInteger(grantQty) ||
                                  grantQty < 1 ||
                                  grantQty > 1000
                                ) {
                                  showStoreToast(
                                    'error',
                                    'Time Bank Uses Must Be A Whole Number From 1 Through 1,000.'
                                  );
                                  return;
                                }
                                if (!clubShopMaximumCardFundedPrice) {
                                  showStoreToast(
                                    'error',
                                    'Current Card Price Limit Is Unavailable. Please Retry.'
                                  );
                                  return;
                                }
                                if (price > clubShopMaximumCardFundedPrice) {
                                  showStoreToast(
                                    'error',
                                    `Price Cannot Exceed ${clubShopMaximumCardFundedPrice.toLocaleString()} Diamonds.`
                                  );
                                  return;
                                }
                                setClubProcessing(true);
                                try {
                                  // Server-side admin CRUD (post-Phase-37 RLS lockdown: anon
                                  // writes to club_shop_items now blocked by design).
                                  const token = getAccessToken();
                                  if (!token) throw new Error('Not Authenticated');
                                  const resp = await fetch('/api/club-arena/shop-items', {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      Authorization: `Bearer ${token}`,
                                    },
                                    body: JSON.stringify({
                                      action: 'create',
                                      clubId: expectedClubId,
                                      name: clubShopNewName.trim(),
                                      price,
                                      description: clubShopNewDesc.trim() || null,
                                      category: clubShopNewCategory,
                                      grantType: 'time_bank',
                                      grantQty,
                                      stackable: true,
                                      imageUrl: clubShopNewImage.trim() || null,
                                    }),
                                  });
                                  const json = await resp.json().catch(() => ({}));
                                  if (
                                    clubShopPurchaseOwnerRef.current.accountId !==
                                      expectedAccountId ||
                                    clubShopPurchaseOwnerRef.current.clubId !== expectedClubId ||
                                    getAuthUser()?.id !== expectedAccountId
                                  ) {
                                    return;
                                  }
                                  if (!resp.ok || !json.success)
                                    throw new Error(json.error || `HTTP ${resp.status}`);
                                  setClubShopLastCreate(Date.now());
                                  setClubShopNewName('');
                                  setClubShopNewPrice('');
                                  setClubShopNewDesc('');
                                  setClubShopNewImage('');
                                  setClubShopNewCategory('Time Banks');
                                  setClubShopNewGrantQty('1');
                                  clubShopLoadingRef.current = false;
                                  await Promise.all([loadClubShopAdmin(), loadClubShop(true)]);
                                } catch (err) {
                                  showStoreToast('error', marketplaceCopy(err.message));
                                } finally {
                                  setClubProcessing(false);
                                }
                              }}
                              aria-busy={clubShopProcessing}
                              className={shellStyles.clubAdminCreateAction}
                            >
                              {clubShopProcessing ? 'Creating...' : 'Create Item'}
                            </button>
                          </div>

                          {/* Admin Item List */}
                          {clubShopAdminReport &&
                            !clubShopAdminError &&
                            (clubShopAdminItems.length === 0 ? (
                              <div style={{ textAlign: 'center', padding: 40 }}>
                                <div
                                  style={{
                                    fontSize: 14,
                                    color: SD_SILVER,
                                    fontWeight: 600,
                                  }}
                                >
                                  No Shop Items Yet. Create One Above.
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {clubShopAdminItems.map((item) => {
                                  const deleteGuard =
                                    clubShopDeleteGuards.get(item.id) || EMPTY_DELETE_GUARD;
                                  return (
                                  <div key={item.id}>
                                  <div
                                    className={shellStyles.clubAdminRow}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      ...SD_CARD,
                                      padding: '12px 16px',
                                    }}
                                  >
                                    <div>
                                      <div
                                        style={{
                                          fontWeight: 700,
                                          color: item.is_active ? SD_TEXT : SD_SILVER,
                                          fontSize: 14,
                                        }}
                                      >
                                        {marketplaceCopy(item.name)}
                                      </div>
                                      <div style={{ fontSize: 12, color: SD_SILVER, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                                        {item.price.toLocaleString()} Diamonds,{' '}
                                        <span
                                          style={{
                                            ...SD_STAT,
                                            display: 'inline-block',
                                            padding: '2px 6px',
                                            fontSize: 12,
                                            color: SD_SILVER,
                                          }}
                                        >
                                          {marketplaceCopy(item.category || 'Time Banks')}
                                        </span>{' '}
                                        , {item.net_purchase_count || 0} Net Sold,{' '}
                                        {fmt(item.revenue)} Diamonds Burned
                                        {(item.refunded_purchase_count || 0) > 0 && (
                                          <span style={{ color: '#ff6b6b' }}>
                                            , {item.refunded_purchase_count} Refunded
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className={shellStyles.clubAdminActions}>
                                      {/* A historical throwable receipt row is
                                          read only; everything else, including
                                          the one canonical pack, keeps an in
                                          place editor for its commercial terms,
                                          but only while the server will still
                                          accept a save for its category. */}
                                      {(!isThrowableAdminItem(item) ||
                                        isCanonicalAllThrowablesAdminItem(item)) &&
                                        (isServerEditableAdminItem(item) ? (
                                          <button
                                            type="button"
                                            ref={registerClubShopEditControl(item.id)}
                                            onClick={() =>
                                              setClubShopEditingItemId((current) =>
                                                current === item.id ? null : item.id
                                              )
                                            }
                                            disabled={!!clubShopAdminActionId}
                                            aria-expanded={clubShopEditingItemId === item.id}
                                            aria-label={`${clubShopEditingItemId === item.id ? 'Close The Editor For' : 'Edit'} ${marketplaceCopy(item.name)}`}
                                          >
                                            {clubShopEditingItemId === item.id ? 'Close' : 'Edit'}
                                          </button>
                                        ) : (
                                          <span className={shellStyles.clubAdminManagedStatus}>
                                            Legacy Category, Read Only
                                          </span>
                                        ))}
                                      {isThrowableAdminItem(item) ? (
                                        <span className={shellStyles.clubAdminManagedStatus}>
                                          {isCanonicalAllThrowablesAdminItem(item)
                                            ? 'Platform Managed'
                                            : 'Historical Receipt Row'}
                                        </span>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleClubShopAdminAction('toggle', item)
                                            }
                                            disabled={!!clubShopAdminActionId}
                                            aria-busy={clubShopAdminActionId === item.id}
                                            aria-label={`${item.is_active ? 'Hide' : 'Activate'} ${marketplaceCopy(item.name)}`}
                                          >
                                            {item.is_active ? 'Active' : 'Hidden'}
                                          </button>
                                          {/* A sold item is still REACHABLE.
                                              Disabled, its only explanation was
                                              a `title` no phone and no screen
                                              reader can read, and the guard's
                                              own "Hide It Instead" answer was
                                              unreachable code. The guard runs
                                              on the click and says it out loud. */}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              deleteGuard.canDelete
                                                ? setClubShopDeleteTarget(item)
                                                : showStoreToast('warning', deleteGuard.reason)
                                            }
                                            disabled={!!clubShopAdminActionId}
                                            title={deleteGuard.reason || 'Delete This Item'}
                                            aria-haspopup={
                                              deleteGuard.canDelete ? 'dialog' : undefined
                                            }
                                            aria-expanded={
                                              deleteGuard.canDelete
                                                ? clubShopDeleteTarget?.id === item.id
                                                : undefined
                                            }
                                            aria-label={
                                              deleteGuard.canDelete
                                                ? `Delete ${marketplaceCopy(item.name)}`
                                                : `Delete ${marketplaceCopy(item.name)}. ${deleteGuard.reason}`
                                            }
                                          >
                                            Delete
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  {clubShopEditingItemId === item.id && (
                                    <ClubShopItemEditor
                                      item={item}
                                      clubId={clubShopClubId}
                                      maximumCardFundedPrice={clubShopMaximumCardFundedPrice}
                                      busy={clubShopAdminActionId === item.id}
                                      disabled={
                                        !!clubShopAdminActionId &&
                                        clubShopAdminActionId !== item.id
                                      }
                                      onSave={(payload) =>
                                        handleClubShopAdminAction('update', item, payload)
                                      }
                                      onCancel={() => setClubShopEditingItemId(null)}
                                    />
                                  )}
                                  </div>
                                  );
                                })}
                              </div>
                            ))}

                          {clubShopDeleteTarget && (
                            <div
                              className={shellStyles.dialogBackdrop}
                              onClick={dismissClubShopDeleteDialog}
                              style={{
                                position: 'fixed',
                                inset: 0,
                                zIndex: 10120,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: 'max(20px, env(safe-area-inset-top, 0px)) 20px max(20px, env(safe-area-inset-bottom, 0px))',
                                background: 'rgba(4, 13, 24, 0.82)',
                              }}
                            >
                              <div
                                ref={clubShopDeleteDialogRef}
                                className={shellStyles.dialogPanel}
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby="club-shop-delete-title"
                                aria-describedby="club-shop-delete-description"
                                tabIndex={-1}
                                onClick={(event) => event.stopPropagation()}
                                style={{
                                  width: '100%',
                                  maxWidth: 460,
                                  padding: '24px 22px',
                                  ...SD_PANEL,
                                }}
                              >
                                <h4
                                  id="club-shop-delete-title"
                                  style={{ margin: 0, color: SD_TEXT, fontSize: 19 }}
                                >
                                  Remove Club Shop Item?
                                </h4>
                                <p
                                  id="club-shop-delete-description"
                                  style={{ margin: '12px 0 0', color: SD_SILVER, lineHeight: 1.65 }}
                                >
                                  Remove “{marketplaceCopy(clubShopDeleteTarget.name)}” From This
                                  Club’s Inventory? Items With Purchase History Cannot Be Deleted;
                                  Hide Them Instead To Preserve The Audit Trail.
                                </p>
                                <div
                                  className={shellStyles.dialogActions}
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                    marginTop: 22,
                                  }}
                                >
                                  <button
                                    type="button"
                                    className={shellStyles.dialogSecondaryAction}
                                    onClick={dismissClubShopDeleteDialog}
                                    disabled={!!clubShopAdminActionId}
                                    style={{
                                      ...styles.paintedSecondaryAction,
                                      ...SD_CONTROL,
                                      minHeight: 44,
                                      fontWeight: 800,
                                    }}
                                  >
                                    Keep Item
                                  </button>
                                  <button
                                    type="button"
                                    className={shellStyles.dialogPrimaryAction}
                                    onClick={() =>
                                      handleClubShopAdminAction('delete', clubShopDeleteTarget)
                                    }
                                    disabled={!!clubShopAdminActionId}
                                    aria-busy={clubShopAdminActionId === clubShopDeleteTarget.id}
                                    style={{
                                      ...styles.paintedPrimaryAction,
                                      ...SD_ACTIVE,
                                      minHeight: 44,
                                      fontWeight: 900,
                                    }}
                                  >
                                    {clubShopAdminActionId === clubShopDeleteTarget.id
                                      ? 'Removing...'
                                      : 'Remove Item'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Legal Note */}
              <p style={styles.legalNote}>
                Diamonds Are Virtual Currency And Have No Real-World Cash Value.{' '}
                {activeTab === 'vip'
                  ? (!vipProduct || vipProduct.gift)
                    ? 'Unredeemed VIP Gift Cards Can Be Returned To The Sender Through Gift History. See Our '
                    : 'Your Membership And Payment Terms Are Shown Above. See Our '
                  : 'All Purchases Are Final. See Our '}
                <a href="/terms" style={styles.link}>
                  Terms Of Service
                </a>{' '}
                For Details.
              </p>
              <PageOneGaps entry={pageOneGaps} />
            </div>

            {activeTab !== 'diamonds' && activeTab !== 'vip' && marketplaceCommerceFooter}
          </main>
        </div>
      </PageTransition>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// STYLES: imported from src/components/diamond-store/diamondStoreStyles.js
// (single source of truth; the former inline duplicate was removed after being
// verified byte-identical to the shared module)
// ═══════════════════════════════════════════════════════════════════════════
