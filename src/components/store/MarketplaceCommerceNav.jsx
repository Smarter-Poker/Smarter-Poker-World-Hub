import Link from 'next/link';

import MarketplaceRouteIcon from './MarketplaceRouteIcon';
import useCartStore from '../../stores/cartStore';
import styles from './MarketplaceCommerceNav.module.css';

export default function MarketplaceCommerceNav({ active = 'store', variant = 'default' }) {
  const itemCount = useCartStore((state) =>
    state.items.reduce((total, item) => total + (Number(item.quantity) || 1), 0)
  );

  return (
    <nav
      className={`${styles.rail} ${variant === 'pageFooter' ? styles.pageFooter : ''}`}
      aria-label="Marketplace Commerce"
      data-marketplace-page-footer={variant === 'pageFooter' ? 'true' : undefined}
      data-footer-layout={variant === 'pageFooter' ? 'in-flow' : undefined}
    >
      <div className={styles.links}>
        <Link
          href="/hub/diamond-store"
          className={styles.link}
          aria-current={active === 'store' ? 'page' : undefined}
        >
          {variant !== 'pageFooter' && <MarketplaceRouteIcon id="store" />}
          <span>Marketplace</span>
        </Link>
        <Link
          href="/hub/diamond-store/cart"
          className={styles.link}
          aria-current={active === 'cart' ? 'page' : undefined}
        >
          {variant !== 'pageFooter' && <MarketplaceRouteIcon id="cart" />}
          <span>Cart</span>
          {itemCount > 0 && (
            <strong className={styles.count} aria-label={`${itemCount} Items In Cart`}>
              {itemCount > 99 ? '99+' : itemCount}
            </strong>
          )}
        </Link>
        <Link
          href="/hub/diamond-store/orders"
          className={styles.link}
          aria-current={active === 'orders' ? 'page' : undefined}
        >
          {variant !== 'pageFooter' && <MarketplaceRouteIcon id="orders" />}
          <span>Orders</span>
        </Link>
        <Link
          href="/hub/diamond-store/wishlist"
          className={styles.link}
          aria-current={active === 'wishlist' ? 'page' : undefined}
        >
          {variant !== 'pageFooter' && <MarketplaceRouteIcon id="wishlist" />}
          <span>Wishlist</span>
        </Link>
      </div>
    </nav>
  );
}
