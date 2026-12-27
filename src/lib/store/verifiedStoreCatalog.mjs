const PUBLIC_CATALOG_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

/**
 * Validate the public Diamond-package serialization before any card action is
 * enabled. Coercion is deliberately forbidden here: the live server contract
 * must already contain exact JSON numbers and booleans.
 */
export function normalizeVerifiedDiamondPackages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const seen = new Set();
  const packages = [];
  for (const item of raw) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      typeof item.id !== 'string' ||
      !PUBLIC_CATALOG_ID.test(item.id) ||
      seen.has(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      item.name === item.id ||
      !Number.isSafeInteger(item.diamonds) ||
      item.diamonds <= 0 ||
      !Number.isSafeInteger(item.bonus) ||
      item.bonus < 0 ||
      typeof item.price !== 'number' ||
      !Number.isFinite(item.price) ||
      item.price <= 0 ||
      !Number.isSafeInteger(item.priceCents) ||
      item.priceCents <= 0 ||
      Math.round(item.price * 100) !== item.priceCents ||
      typeof item.popular !== 'boolean' ||
      typeof item.hasDiscount !== 'boolean' ||
      item.hasDiscount !== item.bonus > 0 ||
      (item.bonusLabel !== undefined &&
        (typeof item.bonusLabel !== 'string' ||
          !item.bonusLabel.trim() ||
          item.bonusLabel.length > 40)) ||
      item.cardCheckoutReady !== true ||
      item.diamondCheckoutReady !== false
    )
      return null;
    seen.add(item.id);
    packages.push(
      Object.freeze({
        id: item.id,
        name: item.name,
        diamonds: item.diamonds,
        bonus: item.bonus,
        price: item.price,
        priceCents: item.priceCents,
        popular: item.popular,
        hasDiscount: item.hasDiscount,
        ...(item.bonusLabel ? { bonusLabel: item.bonusLabel } : {}),
      })
    );
  }
  return Object.freeze(packages);
}
