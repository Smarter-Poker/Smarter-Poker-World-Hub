function displayedPrice(item) {
  const amount = item.preview ? item.launchUsd : item.priceUsd;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function sortMerch(items, mode) {
  return [...items].sort((a, b) => {
    const group = Number(!!a.preview) - Number(!!b.preview);
    if (group) return group;
    if (mode === 'name') return a.name.localeCompare(b.name);
    if (mode !== 'price-low' && mode !== 'price-high') return 0;
    const left = displayedPrice(a);
    const right = displayedPrice(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return mode === 'price-low' ? left - right : right - left;
  });
}
