/**
 * Wishlist Page
 * ═══════════════════════════════════════════════════════════════════════════
 * User's saved products from Diamond Store
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { isApprovedMerch } from '../../../src/data/signatureMerch.mjs';
import SEOHead from '../../../src/components/seo/SEOHead';
import Link from 'next/link';
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { wishlistService } from '../../../src/services/preferences-service';
import toast from '../../../src/stores/toastStore';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { getAuthUser, useRequireAuth } from '../../../src/lib/authUtils';
import { useAvatar } from '../../../src/contexts/AvatarContext';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import MarketplaceSubpageShell from '../../../src/components/store/MarketplaceSubpageShell';
import { marketplaceCopy } from '../../../src/lib/store/marketplaceCopy';
import { resolveReviewedMerchArt } from '../../../src/lib/store/merchProductArt';
import { formatUsd } from '../../../src/lib/store/formatStoreMoney.mjs';
import accountControls from './marketplace-account-controls.module.css';

function AccountPanel({ title, primaryAction = null, children }) {
  return (
    <section className={accountControls.panel}>
      <header className={accountControls.panelHeader}>
        <h2 className={accountControls.panelTitle}>{marketplaceCopy(title)}</h2>
        {primaryAction &&
          (primaryAction.href ? (
            <Link
              href={primaryAction.href}
              className={`${accountControls.action} ${accountControls.actionPrimary} ${accountControls.panelAction}`}
            >
              {marketplaceCopy(primaryAction.label)}
            </Link>
          ) : (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className={`${accountControls.action} ${accountControls.actionPrimary} ${accountControls.panelAction}`}
            >
              {marketplaceCopy(primaryAction.label)}
            </button>
          ))}
      </header>
      {children}
    </section>
  );
}

function AccountStatusRow({ label, value, detail, valueInk = 'white', live = false }) {
  const tone =
    valueInk === 'red'
      ? 'danger'
      : valueInk === 'blue'
        ? 'accent'
        : valueInk === 'muted'
          ? 'muted'
          : 'default';
  return (
    <div className={accountControls.statusRow} aria-live={live ? 'polite' : undefined}>
      <span className={accountControls.statusLabel}>{marketplaceCopy(label)}</span>
      <strong className={accountControls.statusValue} data-tone={tone}>
        {marketplaceCopy(value)}
      </strong>
      {detail && <p className={accountControls.statusDetail}>{marketplaceCopy(detail)}</p>}
    </div>
  );
}
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function Wishlist() {
  const { user, checking: authChecking } = useRequireAuth('/hub/diamond-store/wishlist');
  const { user: contextUser, initializing: authInitializing } = useAvatar();
  useTrainingBus('diamond-store-wishlist');
  const synchronousAccountId = getAuthUser()?.id || null;
  const committedAccountId =
    contextUser?.id === synchronousAccountId
      ? contextUser.id
      : authInitializing || authChecking
        ? user?.id === synchronousAccountId
          ? user.id
          : synchronousAccountId
        : null;
  const [loadedWishlist, setWishlist] = useState([]);
  const [wishlistOwnerId, setWishlistOwnerId] = useState(null);
  const wishlist = wishlistOwnerId === committedAccountId ? loadedWishlist : [];
  const changingOwner = Boolean(committedAccountId) && wishlistOwnerId !== committedAccountId;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [removeError, setRemoveError] = useState(null);
  const projectedLoadError = wishlistOwnerId === committedAccountId ? loadError : null;
  const projectedRemoveError = wishlistOwnerId === committedAccountId ? removeError : null;
  const [removingId, setRemovingId] = useState(null);
  const activeAccountIdRef = useRef(committedAccountId);
  const loadRequestRef = useRef(0);
  const loadAbortRef = useRef(null);
  const removeRequestRef = useRef(0);
  const removeAbortRef = useRef(null);
  const removeBusyRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    activeAccountIdRef.current = committedAccountId;
    loadRequestRef.current += 1;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    removeRequestRef.current += 1;
    removeAbortRef.current?.abort();
    removeAbortRef.current = null;
    removeBusyRef.current = false;
    setWishlist([]);
    setWishlistOwnerId(committedAccountId);
    setLoadError(null);
    setRemoveError(null);
    setRemovingId(null);
    setLoading(Boolean(committedAccountId));
  }, [committedAccountId]);

  const loadWishlist = useCallback(async () => {
    const expectedAccountId = committedAccountId;
    if (
      !expectedAccountId ||
      activeAccountIdRef.current !== expectedAccountId ||
      getAuthUser()?.id !== expectedAccountId
    )
      return;
    const requestId = ++loadRequestRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const generationOwnsCurrentAccount = () =>
      loadRequestRef.current === requestId && activeAccountIdRef.current === expectedAccountId;
    const operationOwnsCurrentAccount = () =>
      generationOwnsCurrentAccount() && loadAbortRef.current === controller;
    const attemptIsCurrent = () =>
      !controller.signal.aborted &&
      operationOwnsCurrentAccount() &&
      getAuthUser()?.id === expectedAccountId;
    const commitIsCurrent = () =>
      !controller.signal.aborted &&
      generationOwnsCurrentAccount() &&
      getAuthUser()?.id === expectedAccountId;
    const errorCommitIsCurrent = () => generationOwnsCurrentAccount();
    let operationSettled = false;
    setLoading(true);
    setLoadError(null);
    try {
      const items = await wishlistService.getWishlist(expectedAccountId);
      if (!attemptIsCurrent()) return;
      let catalogById = {};
      try {
        // The wishlist rows come from wishlistService under the signed-in
        // session above; this catalog read only enriches them for display.
        // public-api: /api/store/merch-catalog is PUBLIC (no user, no token; see its header).
        const response = await fetch('/api/store/merch-catalog', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!attemptIsCurrent()) return;
        const body = response.ok ? await response.json() : null;
        if (!attemptIsCurrent()) return;
        const catalog = Array.isArray(body?.data?.items) ? body.data.items : [];
        catalogById = Object.fromEntries(catalog.map((item) => [item.id, item]));
      } catch (catalogError) {
        if (!operationOwnsCurrentAccount()) return;
        if (catalogError?.name === 'AbortError') return;
        console.warn('Could not enrich wishlist from live catalog:', catalogError);
      }
      if (!attemptIsCurrent()) return;
      operationSettled = true;
      setWishlist((current) => {
        if (!commitIsCurrent()) return current;
        return (Array.isArray(items) ? items : [])
          .filter((item) => ['diamond', 'diamonds', 'vip'].includes(item.product_type) ||
            isApprovedMerch(item.product_id))
          .map((item) => ({
            ...item,
            catalog: catalogById[item.product_id] || null,
          }));
      });
    } catch (error) {
      if (!operationOwnsCurrentAccount()) return;
      if (error?.name === 'AbortError') return;
      operationSettled = true;
      console.warn('Error loading wishlist:', error);
      setLoadError((current) =>
        errorCommitIsCurrent()
          ? 'Your Wishlist Could Not Be Loaded. Check Your Connection And Try Again.'
          : current
      );
    } finally {
      if (loadRequestRef.current === requestId && loadAbortRef.current === controller) {
        loadAbortRef.current = null;
        if (!operationSettled) {
          setLoadError((current) =>
            errorCommitIsCurrent()
              ? 'Your Account Changed Before The Wishlist Could Be Verified. Retry The Secure Read.'
              : current
          );
        }
        if (activeAccountIdRef.current === expectedAccountId) {
          setLoading((current) => (errorCommitIsCurrent() ? false : current));
        }
      }
    }
  }, [committedAccountId]);

  const removeFromWishlist = useCallback(
    async (productId) => {
      const expectedAccountId = committedAccountId;
      if (
        removeBusyRef.current ||
        !expectedAccountId ||
        wishlistOwnerId !== expectedAccountId ||
        activeAccountIdRef.current !== expectedAccountId ||
        getAuthUser()?.id !== expectedAccountId
      )
        return;
      const requestId = ++removeRequestRef.current;
      removeAbortRef.current?.abort();
      const controller = new AbortController();
      removeAbortRef.current = controller;
      removeBusyRef.current = true;
      const generationOwnsCurrentAccount = () =>
        removeRequestRef.current === requestId && activeAccountIdRef.current === expectedAccountId;
      const operationOwnsCurrentAccount = () =>
        generationOwnsCurrentAccount() && removeAbortRef.current === controller;
      const attemptIsCurrent = () =>
        !controller.signal.aborted &&
        operationOwnsCurrentAccount() &&
        getAuthUser()?.id === expectedAccountId;
      const commitIsCurrent = () =>
        !controller.signal.aborted &&
        generationOwnsCurrentAccount() &&
        getAuthUser()?.id === expectedAccountId;
      const errorCommitIsCurrent = () => generationOwnsCurrentAccount();
      setRemovingId(productId);
      setRemoveError(null);
      try {
        // This service call cannot accept an AbortSignal. It may still finish for
        // the captured account, but every browser-side effect below is fenced.
        await wishlistService.removeFromWishlist(expectedAccountId, productId);
        if (!attemptIsCurrent()) return;
        setWishlist((current) =>
          commitIsCurrent() ? current.filter((item) => item.product_id !== productId) : current
        );
        toast.success('Removed From Wishlist');
      } catch (error) {
        if (!operationOwnsCurrentAccount()) return;
        if (error?.name === 'AbortError') return;
        if (getAuthUser()?.id !== expectedAccountId) return;
        console.warn('Error removing from wishlist:', error);
        setRemoveError((current) =>
          errorCommitIsCurrent() ? 'Could Not Remove Item. Please Try Again.' : current
        );
        toast.error('Could Not Remove Item. Please Try Again.');
      } finally {
        if (removeRequestRef.current === requestId && removeAbortRef.current === controller) {
          removeAbortRef.current = null;
          removeBusyRef.current = false;
          if (activeAccountIdRef.current === expectedAccountId) {
            setRemovingId((current) => (errorCommitIsCurrent() ? null : current));
          }
        }
      }
    },
    [committedAccountId, wishlistOwnerId]
  );

  useEffect(() => {
    if (authChecking || authInitializing || !committedAccountId) return;
    void loadWishlist();
  }, [authChecking, authInitializing, committedAccountId, loadWishlist]);

  useEffect(
    () => () => {
      loadRequestRef.current += 1;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      removeRequestRef.current += 1;
      removeAbortRef.current?.abort();
      removeAbortRef.current = null;
      removeBusyRef.current = false;
    },
    []
  );

  return (
    <PageTransition>
      <SEOHead
        title="Wishlist: Diamond Store"
        description="Your Saved Items In The Diamond Store Wishlist."
        canonical="/hub/diamond-store/wishlist"
        noindex={true}
      />

      <div style={styles.container}>
        <UniversalHeader pageDepth={2} />

        <MarketplaceSubpageShell
          active="wishlist"
          art="store-wishlist"
          eyebrow="Saved Marketplace Gear"
          title="Wishlist"
          description="Keep A Shortlist Of Gear And Marketplace Access, Then Return To The Live Product Page For Current Options, Availability, And Payment Choice."
        >
          {loading || changingOwner || !committedAccountId ? (
            <div role="status" aria-live="polite">
              <AccountPanel title="Verifying Wishlist">
                <AccountStatusRow
                  label="Private Wishlist"
                  value="Loading Saved Gear"
                  detail="Binding Saved Items To Your Active Account"
                  live
                />
              </AccountPanel>
            </div>
          ) : projectedLoadError ? (
            <div role="alert">
              <AccountPanel
                title="Could Not Load Wishlist"
                primaryAction={{ label: 'Retry Wishlist', onClick: loadWishlist }}
              >
                <AccountStatusRow
                  label="Wishlist Status"
                  value="Secure Read Failed"
                  detail={marketplaceCopy(projectedLoadError)}
                  valueInk="red"
                />
              </AccountPanel>
            </div>
          ) : wishlist.length === 0 ? (
            <AccountPanel
              title="Your Wishlist Is Empty"
              primaryAction={{ label: 'Browse Merch', href: '/hub/merch-store' }}
            >
              <AccountStatusRow
                label="Private Wishlist"
                value="No Saved Items"
                detail="Save Marketplace Gear To Build A Shortlist Here"
              />
            </AccountPanel>
          ) : (
            <div style={styles.wishlistGrid}>
              {projectedRemoveError && (
                <div role="alert" style={styles.gridNotice}>
                  <AccountStatusRow
                    label="Wishlist Update"
                    value="Item Was Not Removed"
                    detail={marketplaceCopy(projectedRemoveError)}
                    valueInk="red"
                    live
                  />
                </div>
              )}
              {wishlist.map((item) => {
                const catalog = item.catalog;
                const productArt = resolveReviewedMerchArt(String(item.product_id || ''));
                const priceUsd = Number(catalog?.price_usd ?? item.product_price) || 0;
                const priceDiamonds = Number(catalog?.price_diamonds) || Math.ceil(priceUsd * 100);
                const destination =
                  item.product_type === 'vip'
                    ? '/hub/vip-membership'
                    : item.product_type === 'diamond' || item.product_type === 'diamonds'
                      ? '/hub/diamond-store'
                      : `/hub/merch-store/${encodeURIComponent(item.product_id)}`;
                return (
                  <article key={item.id ?? item.product_id} style={styles.wishlistItem}>
                    <div style={styles.wishlistFrameBody}>
                      <div style={styles.productMedia}>
                        {productArt.image && !productArt.atlasPosition ? (
                          <img
                            src={productArt.image}
                            alt={marketplaceCopy(item.product_name)}
                            style={styles.productImage}
                            loading="lazy"
                          />
                        ) : productArt.image && productArt.atlasPosition ? (
                          <div
                            role="img"
                            aria-label={marketplaceCopy(item.product_name)}
                            style={{
                              ...styles.productAtlasImage,
                              backgroundImage: `url(${productArt.image})`,
                              backgroundPosition: productArt.atlasPosition,
                            }}
                          />
                        ) : (
                          <span role="status" style={styles.productFallback}>
                            Product Artwork Requires Review
                          </span>
                        )}
                      </div>
                      <div style={styles.productBody}>
                        <span style={styles.productType}>
                          {marketplaceCopy(catalog?.category || item.product_type || 'Marketplace')}
                        </span>
                        <h2 style={styles.productName}>
                          {marketplaceCopy(catalog?.name || item.product_name)}
                        </h2>
                        <div style={styles.priceRow}>
                          <span style={styles.price}>{formatUsd(priceUsd)}</span>
                          {item.product_type === 'vip' && (
                            <span style={styles.diamondPrice}>
                              {priceDiamonds.toLocaleString()} Diamonds
                            </span>
                          )}
                        </div>
                        <div style={styles.actions}>
                          <Link
                            href={destination}
                            className={`${accountControls.action} ${accountControls.actionPrimary}`}
                          >
                            View Live Item
                          </Link>
                          <button
                            type="button"
                            aria-label={`Remove ${marketplaceCopy(item.product_name)} From Wishlist`}
                            onClick={() => removeFromWishlist(item.product_id)}
                            disabled={removingId === item.product_id}
                            className={`${accountControls.action} ${accountControls.actionDanger}`}
                          >
                            {removingId === item.product_id ? 'Removing' : 'Remove'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </MarketplaceSubpageShell>
      </div>
    </PageTransition>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    paddingBottom: 12,
    width: '100%',
    maxWidth: '100vw',
    overflowX: 'hidden',
    boxSizing: 'border-box',
    background: '#040d18',
    color: '#f2f7ff',
  },
  content: { maxWidth: '1200px', margin: '0 auto', padding: '80px 24px 40px' },
  title: { fontSize: '32px', fontWeight: 700, marginBottom: '32px' },
  wishlistGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
    gap: '20px',
  },
  // Saved gear keeps its information-first layout inside a restrained chrome
  // frame with space reserved for product art, ownership, and the next action.
  wishlistItem: {
    display: 'flex',
    width: '100%',
    maxWidth: 900,
    minWidth: 0,
    flexDirection: 'column',
    justifySelf: 'center',
    overflow: 'visible',
    boxSizing: 'border-box',
    border: '5px solid transparent',
    borderImage: "url('/images/smarterdesign/chrome-readout.webp') 21 / 8px stretch",
    borderRadius: 0,
    background: 'linear-gradient(155deg, #162a3f 0%, #0a1a2a 43%, #050e18 87%)',
    color: '#f2f7ff',
  },
  wishlistFrameBody: {
    display: 'flex',
    flex: '1 1 auto',
    flexDirection: 'column',
    padding: '16px 20px',
  },
  productMedia: {
    display: 'flex',
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#050e18',
  },
  productImage: { width: '100%', height: '100%', objectFit: 'cover' },
  productAtlasImage: {
    width: 105,
    height: 210,
    flex: '0 0 auto',
    backgroundRepeat: 'no-repeat',
    backgroundSize: '400% 100%',
  },
  productFallback: {
    color: '#86daff',
    fontFamily:
      "var(--font-roboto-condensed), 'Roboto Condensed', 'Arial Narrow', Arial, sans-serif",
    fontSize: 17,
    fontWeight: 800,
    letterSpacing: '0.08em',
  },
  productBody: { display: 'flex', minHeight: 210, flexDirection: 'column', padding: '18px' },
  productType: {
    color: '#bdd0e2',
    fontFamily:
      "var(--font-roboto-condensed), 'Roboto Condensed', 'Arial Narrow', Arial, sans-serif",
    fontSize: 12,
    letterSpacing: '0.14em',
    textTransform: 'capitalize',
  },
  productName: { margin: '10px 0 14px', color: '#f2f7ff', fontSize: 18, fontWeight: 700 },
  priceRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  price: {
    color: '#f2f7ff',
    fontSize: '18px',
    fontWeight: 600,
    margin: '8px 0',
    fontVariantNumeric: 'tabular-nums',
  },
  diamondPrice: {
    color: '#bdd0e2',
    fontSize: 12,
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
  actions: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 8,
    marginTop: 'auto',
    paddingTop: 20,
  },
  gridNotice: { gridColumn: '1 / -1' },
};
