import { Heart, ReceiptText, ShoppingCart, Store } from 'lucide-react';

const icons = { store: Store, orders: ReceiptText, cart: ShoppingCart, wishlist: Heart };

export default function MarketplaceRouteIcon({ id }) {
  const Icon = icons[id];
  return <Icon size={18} strokeWidth={1.8} aria-hidden="true" />;
}
