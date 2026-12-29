// Editorial featured order, based on expected appeal rather than sales history.
// Use stable product keys so the order survives the move from preview to sale.
const featuredTees = new Map([
  'graphic-tee-a01',
  'graphic-tee-k08',
  'graphic-tee-q01',
  'graphic-tee-a07',
  'graphic-tee-a06',
  'graphic-tee-k01',
  'graphic-tee-r10',
  'graphic-tee-a09',
  'graphic-tee-q06',
  'graphic-tee-r16',
  'graphic-tee-f28',
  'graphic-tee-a02',
  'graphic-tee-r02',
  'graphic-tee-q02',
  'graphic-tee-e21',
  'graphic-tee-r22',
  'graphic-tee-k03',
  'graphic-tee-a05',
  'graphic-tee-r14',
  'graphic-tee-a08',
  'signature-tee-black-white-royal',
  'graphic-tee-r17',
  'graphic-tee-q10',
  'graphic-tee-f21',
  'graphic-tee-r04',
  'graphic-tee-e23',
  'graphic-tee-a10',
  'graphic-tee-r19',
  'graphic-tee-f24',
  'graphic-tee-q03',
  'graphic-tee-r18',
  'graphic-tee-k05',
  'graphic-tee-f26',
  'graphic-tee-r03',
  'graphic-tee-q08',
  'graphic-tee-a12',
  'graphic-tee-r01',
  'signature-tee-black-white',
  'graphic-tee-k02',
  'graphic-tee-r12',
  'graphic-tee-q04',
  'graphic-tee-f22',
  'graphic-tee-r21',
  'graphic-tee-a13',
  'graphic-tee-e09',
  'graphic-tee-r20',
  'graphic-tee-q09',
  'graphic-tee-f25',
  'graphic-tee-r08',
  'graphic-tee-k06',
  'graphic-tee-q05',
  'graphic-tee-r06',
  'graphic-tee-a03',
  'graphic-tee-e28',
  'graphic-tee-r05',
  'graphic-tee-a04',
  'signature-tee-navy-white-royal',
  'graphic-tee-r23',
  'graphic-tee-q07',
  'graphic-tee-a11',
  'graphic-tee-r09',
  'graphic-tee-k07',
  'graphic-tee-e25',
  'graphic-tee-r11',
  'graphic-tee-f23',
  'graphic-tee-k04',
  'graphic-tee-r15',
  'graphic-tee-e27',
  'signature-tee-white-royal',
  'graphic-tee-r13',
  'graphic-tee-e22',
  'graphic-tee-f27',
  'graphic-tee-r07',
  'graphic-tee-e26',
  'signature-tee-black-red',
  'graphic-tee-e24',
  'signature-tee-sand-black',
  'signature-tee-black-gunmetal',
  'signature-tee-forest-green-white',
  'signature-tee-red-red',
  'signature-tee-white-white',
].map((key, rank) => [key, rank]));

function displayedPrice(item) {
  const amount = item.preview ? item.launchUsd : item.priceUsd;
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function sortMerch(items, mode) {
  return [...items].sort((a, b) => {
    const group = Number(!!a.preview) - Number(!!b.preview);
    if (group) return group;
    if (mode === 'featured') {
      const rankA = featuredTees.get(a.key) ?? featuredTees.size;
      const rankB = featuredTees.get(b.key) ?? featuredTees.size;
      return rankA - rankB;
    }
    if (mode === 'name') return a.name.localeCompare(b.name);
    if (mode !== 'price-low' && mode !== 'price-high') return 0;
    const left = displayedPrice(a);
    const right = displayedPrice(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return mode === 'price-low' ? left - right : right - left;
  });
}
