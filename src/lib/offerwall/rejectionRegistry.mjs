/**
 * Durable rejection and withheld registry for Micro Task campaigns.
 *
 * Seeded from the December 26 listing-decisions audit, plus Earn Haus and
 * Fun Surveys which were removed after that file was written. Ambiguous
 * entries stay withheld pending review; they are not labelled fraud.
 */
import { campaignIdentity, identitiesMatch, normalizeCampaignName } from './campaignIdentity.mjs';
import { REJECTION_REGISTRY, REJECTION_REGISTRY_COUNTS } from './rejectionRegistryData.mjs';

export { REJECTION_REGISTRY, REJECTION_REGISTRY_COUNTS };

const BY_ID = new Map(REJECTION_REGISTRY.map((row) => [row.id, row]));

const INDEX = REJECTION_REGISTRY.map((row) => ({
  ...row,
  identity: campaignIdentity({
    id: row.id,
    provider: row.id.split(':')[0],
    offer_id: row.id.slice(row.id.indexOf(':') + 1),
    title: row.title,
    originalCampaignId: row.id.slice(row.id.indexOf(':') + 1),
  }),
  name: normalizeCampaignName(row.title),
}));

export function registryEntry(listingId) {
  return BY_ID.get(String(listingId || '').trim()) || null;
}

export function registryCounts() {
  return { ...REJECTION_REGISTRY_COUNTS };
}

/**
 * Registry rows whose normalized campaign title matches this offer.
 * Comparison uses real titles, never listing IDs.
 */
export function registryTitleMatches(offer) {
  const identity = campaignIdentity(offer);
  const name = identity.appName || normalizeCampaignName(offer?.title || offer?.name || '');
  if (!name) return [];
  return INDEX.filter((row) => row.id !== identity.listingId && row.name && row.name === name);
}

/**
 * Find a rejected or withheld equivalent. Rejection beats withheld when both
 * match. A normalized-title match against another listing is an identity
 * signal: rejection beats approval from another account, and a withheld
 * title match stays unpublished unless the approval is marked proven-different.
 */
export function matchRegistry(offer) {
  const identity = campaignIdentity(offer);
  if (identity.listingId && BY_ID.has(identity.listingId)) {
    return { entry: BY_ID.get(identity.listingId), how: 'listing_id', identity };
  }
  let withheld = null;
  for (const row of INDEX) {
    const sameTitle = Boolean(identity.appName && row.name && identity.appName === row.name && row.id !== identity.listingId);
    const matched = sameTitle || identitiesMatch(identity, row.identity, { withheld: row.standing === 'withheld' });
    if (!matched) continue;
    if (row.standing === 'rejected') return { entry: row, how: sameTitle ? 'normalized_title' : 'equivalent', identity };
    if (!withheld) withheld = { entry: row, how: sameTitle ? 'normalized_title_withheld' : 'equivalent_withheld', identity };
  }
  return withheld;
}
