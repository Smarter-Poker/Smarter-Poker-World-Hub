/**
 * GET /api/offerwall/walls
 * Signed-in players receive the enabled offerwall list and a wall URL
 * built for their stable user id. Providers without keys are omitted.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId, visibleOfferwallProviders } from '../../../src/lib/offerwall/providers.mjs';
import { readDailyCap } from '../../../src/lib/offerwall/money.mjs';
import { loadOgadsOffers } from '../../../src/lib/offerwall/ogads.mjs';
import { SCREENOUT_DISCLOSURE } from '../../../src/lib/offerwall/screenout.mjs';
import { loadAdmantumOffers } from '../../../src/lib/offerwall/admantumOffers.mjs';
import { filterOffersByQuality, iframeWallMayBeShown } from '../../../src/lib/offerwall/qualityGate.mjs';
import {
  activityForOffer,
  attachCategoryActivity,
  loadOfferwallActivity,
} from '../../../src/lib/offerwall/qualityActivity.mjs';

function qualityOptions(summary, offers, provider) {
  const withCategories = attachCategoryActivity(summary, offers, provider);
  const activityById = {};
  for (const offer of Array.isArray(offers) ? offers : []) {
    const counts = activityForOffer(withCategories, provider, offer?.id);
    if (counts) activityById[offer.id] = counts;
  }
  return {
    provider,
    activityById,
    categoryActivity: withCategories.byProviderCategory,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/walls'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ error: 'Account id cannot be used with offerwalls' });

  const activity = await loadOfferwallActivity(supabase);
  const walls = [];
  for (const provider of visibleOfferwallProviders(process.env)) {
    try {
      if (provider.id === 'ogads') {
        const offers = await loadOgadsOffers({
          req,
          userId: stableId,
          env: process.env,
          applyQuality: false,
        });
        walls.push({
          id: provider.id,
          name: provider.name,
          category: provider.category,
          kind: 'native',
          offers: filterOffersByQuality(offers, qualityOptions(activity, offers, 'ogads')).map((offer) => ({ ...offer, disclosure: SCREENOUT_DISCLOSURE })),
          disclosure: SCREENOUT_DISCLOSURE,
        });
        continue;
      }
      if (provider.id === 'admantum') {
        const loaded = await loadAdmantumOffers({
          req,
          userId: stableId,
          env: process.env,
          applyQuality: false,
        });
        if (loaded.ok) {
          walls.push({
            id: provider.id,
            name: provider.name,
            category: provider.category,
            kind: 'native',
            offers: filterOffersByQuality(loaded.offers, qualityOptions(activity, loaded.offers, 'admantum')).map((offer) => ({ ...offer, disclosure: SCREENOUT_DISCLOSURE })),
            disclosure: SCREENOUT_DISCLOSURE,
          });
          continue;
        }
      }
      if (provider.kind === 'native') {
        walls.push({
          id: provider.id,
          name: provider.name,
          category: provider.category,
          kind: 'native',
          offers: [],
        });
        continue;
      }
      // Offerwall.GG stays on its iframe. RewardTym stays on its iframe
      // until a native list API answers. Other unfilterable iframes stay hidden.
      if (!iframeWallMayBeShown(provider)) continue;
      const wallUrl = await provider.buildWallUrl({ userId: stableId, env: process.env });
      if (!wallUrl) {
        walls.push({
          id: provider.id,
          name: provider.name,
          category: provider.category,
          error: `${provider.name} Could Not Be Opened.`,
          disclosure: SCREENOUT_DISCLOSURE,
        });
        continue;
      }
      walls.push({
        id: provider.id,
        name: provider.name,
        category: provider.category,
        wallUrl,
        disclosure: SCREENOUT_DISCLOSURE,
      });
    } catch (error) {
      console.warn('[offerwall] wall url failed', provider.id, error?.message || error);
      walls.push({
        id: provider.id,
        name: provider.name,
        category: provider.category,
        error: `${provider.name} Could Not Be Opened.`,
        disclosure: SCREENOUT_DISCLOSURE,
      });
    }
  }

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    userId: stableId,
    dailyCap: readDailyCap(process.env),
    disclosure: SCREENOUT_DISCLOSURE,
    walls,
  });
}
