const table = {
  time_bank_seconds: ['Time Bank', 'One 20-Second Extension', 'tool-shot-clock'],
  rabbit_hunt: ['Rabbit Hunt', 'Reveal The Remaining Board Once', 'tool-outs-calculator'],
  throwable: ['Single Throw', 'One Use Across All Throwables', 'tool-mystery-bounty-tracker'],
  all_in_squeeze: [
    'All-In Squeeze',
    'Slow Reveal For 8 Hours',
    'tool-heads-up-push-fold-calculator',
  ],
  emoji_pack: ['Premium Emoji', 'Permanent Table Reactions', 'store-wishlist'],
};
const passes = {
  daily_unlock_all: 'store-rewards',
  weekly_unlock_all: 'tournament-calendar',
  gto_training: 'training-range-builder',
  personal_assistant: 'jarvis',
  custom_avatar: 'staking-profile',
  poker_near_me: 'pnm-map',
  bankroll_pro: 'bankroll',
  lives: 'pnm-live',
  trivia_pvp: 'tool-poker-iq-test',
};
const groups = {
  table_id: 'Tables',
  background_id: 'Rooms',
  cards_id: 'Card Backs',
  theme_id: 'Themes',
  button_id: 'Controls',
  face_deck_id: 'Card Faces',
};
const seal = (key) => '/images/smarterdesign/headers/' + key + '-seal.webp';
const title = (id) =>
  id
    .replace(/^(place_|skin_)/, '')
    .split(/[_-]/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');

export function diamondOffers(data, account) {
  if (
    !account ||
    data?.account !== account ||
    !Number.isSafeInteger(data.balance) ||
    !Array.isArray(data.features) ||
    !Array.isArray(data.passes)
  )
    throw Error('Missing Account Catalog');
  const result = [];
  for (const { feature: key, price, owned, usage_type: term } of data.features) {
    if (!Number.isSafeInteger(price) || price < 0 || typeof owned !== 'boolean')
      throw Error('Invalid Quote');
    if (Object.hasOwn(table, key)) {
      const [name, detail, art] = table[key];
      result.push({
        key,
        name,
        detail,
        image: {
          emoji_pack: '/images/shop/laugh.webp',
          throwable: '/images/shop/tomato.webp',
          rabbit_hunt: '/images/shop/rabbit-hunt.png',
        }[key] || seal(art),
        group: 'Table Tools',
        price,
        owned,
        term,
      });
      continue;
    }
    const match = /^studio:([a-z_]+):([a-z0-9_-]+)$/.exec(key);
    const kind = match?.[1] || 'cards_id';
    const asset = match?.[2] || /^card_back_([a-z0-9_-]+)$/.exec(key)?.[1];
    if (!asset || !Object.hasOwn(groups, kind) || term !== 'permanent') continue;
    const image = {
      cards_id: 'compact-v2/',
      table_id: 'tables/skin_',
      background_id: 'backgrounds/bg_',
    }[kind];
    result.push({
      key,
      price,
      owned,
      term,
      asset,
      group: groups[kind],
      name: title(asset),
      detail: 'Permanent · ' + groups[kind],
      image: image ? '/images/shop/' + image + asset + '.webp' : null,
    });
  }
  for (const {
    feature_key: key,
    label: name,
    owned,
    diamond_cost: price,
    duration_hours: hours,
  } of data.passes) {
    if (
      !Number.isSafeInteger(price) ||
      price <= 0 ||
      typeof owned !== 'boolean' ||
      !Number.isSafeInteger(hours) ||
      hours <= 0 ||
      !/^[a-z][a-z0-9_]+$/.test(key) ||
      !name
    )
      throw Error('Invalid Pass');
    result.push({
      key,
      name,
      price,
      owned,
      pass: true,
      hours,
      group: 'Passes',
      image: seal(passes[key] || 'store-orders'),
      detail:
        (hours > 24 && hours % 24 === 0 ? hours / 24 + ' Days' : hours + ' Hours') +
        ' · Starts Immediately',
    });
  }
  if (!result.length || new Set(result.map((o) => o.key)).size !== result.length)
    throw Error('Incomplete Catalog');
  return result;
}

// Persist before sending. An uncertain request keeps its original intent across reloads.
const purchaseSlot = (account, offer) => 'diamond-shop:' + account + ':' + offer.key;
export function pendingPurchase(storage, account, offer) {
  return JSON.parse(storage.getItem(purchaseSlot(account, offer)) || 'null')?.id;
}

export function purchaseIntent(storage, account, offer, uuid) {
  const slot = purchaseSlot(account, offer);
  const saved = storage.getItem(slot);
  if (offer.pending && (!saved || JSON.parse(saved).id !== offer.pending))
    throw Error('Review Your Wallet History. This Request Has Already Changed.');
  const request = saved
    ? JSON.parse(saved)
    : { id: uuid(), price: offer.price, hours: offer.hours };
  if (request.price !== offer.price || request.hours !== offer.hours || !request.id)
    throw Error('Review Your Previous Purchase In Wallet History Before Buying Again.');
  if (!saved) storage.setItem(slot, JSON.stringify(request));
  return {
    slot,
    request,
    body: offer.pass
      ? { featureKey: offer.key, requestId: request.id }
      : { feature: offer.key, requestId: request.id, expectedPrice: request.price },
  };
}

export function verifiedReceipt(receipt, offer) {
  return (
    receipt?.success === true &&
    receipt.featureKey === offer.key &&
    receipt.cost === offer.price &&
    Number.isSafeInteger(receipt.balance) &&
    (!offer.pass ||
      (receipt.durationHours === offer.hours && Number.isFinite(Date.parse(receipt.expiresAt))))
  );
}

export function packReview(row) {
  const { type, qty } = row?.grant_snapshot || {};
  if (row?.status !== 'owned' || !row.id || !Number.isSafeInteger(qty) || qty < 1 || qty > 1000)
    return null;
  if (type !== 'time_bank' && type !== 'throwable') return null;
  const label = type === 'time_bank' ? qty * 20 + ' Seconds Of Table Time'
    : qty + (qty === 1 ? ' Throw' : ' Throws');
  return { id: row.id, type, qty, label };
}

export function grantMatches(pack, receipt) {
  const grant = receipt?.granted;
  return !!pack && receipt?.success === true && grant?.type === pack.type &&
    grant.uses === pack.qty && (pack.type !== 'time_bank' || grant.seconds === pack.qty * 20);
}

export function betterTimeBank(packs, single) {
  if (single?.key !== 'time_bank_seconds' || single.pending || single.owned || !single.price)
    return null;
  return packs.filter(p => p.available && p.grant_spec?.type === 'time_bank' &&
    p.grant_spec.qty > 1 && p.price <= single.price)
    .sort((a, b) => a.price - b.price || b.grant_spec.qty - a.grant_spec.qty)[0] || null;
}
