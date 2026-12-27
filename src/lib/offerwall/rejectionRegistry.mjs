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
 * Find a rejected or withheld equivalent. Rejection beats withheld when both
 * match. Name-only withheld matches are not used: withheld is pending review,
 * not a finding that every listing of that app is the same campaign.
 */
export function matchRegistry(offer) {
  const identity = campaignIdentity(offer);
  if (identity.listingId && BY_ID.has(identity.listingId)) {
    return { entry: BY_ID.get(identity.listingId), how: 'listing_id', identity };
  }
  let withheld = null;
  for (const row of INDEX) {
    const matched = identitiesMatch(identity, row.identity, { withheld: row.standing === 'withheld' });
    if (!matched) continue;
    if (row.standing === 'rejected') return { entry: row, how: 'equivalent', identity };
    if (!withheld) withheld = { entry: row, how: 'equivalent_withheld', identity };
  }
  return withheld;
}
