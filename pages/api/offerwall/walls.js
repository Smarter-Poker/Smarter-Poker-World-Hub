/**
 * GET /api/offerwall/walls
 * Signed-in players receive one curated Earn Diamonds list ranked across
 * providers. Hosted iframes stay off. Unfilterable walls stay hidden.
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
import { loadOfferwallGgOffers } from '../../../src/lib/offerwall/offerwallGgOffers.mjs';
import { iframeWallMayBeShown } from '../../../src/lib/offerwall/qualityGate.mjs';
import { curateOffers, readCuratedMax } from '../../../src/lib/offerwall/curatedRank.mjs';
import {
  attachCategoryActivity,
  loadOfferwallActivity,
} from '../../../src/lib/offerwall/qualityActivity.mjs';
import { loadPlayerProfile } from '../../../src/lib/offerwall/playerProfile.mjs';

function qualityOptions(summary, offers, provider) {
  const withCategories = attachCategoryActivity(summary, offers, provider);
  return {
    provider,
    activityById: withCategories.byOffer,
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
  const profile = await loadPlayerProfile(supabase, userId);
  const collected = [];
  const walls = [];
  const providerCounts = {};

  for (const provider of visibleOfferwallProviders(process.env)) {
    try {
      if (provider.id === 'ogads') {
        const offers = await loadOgadsOffers({
          req,
          userId: stableId,
          env: process.env,
          applyQuality: false,
        });
        providerCounts.ogads = { before: offers.length };
        collected.push(...offers.map((offer) => ({ ...offer, provider: 'ogads' })));
        continue;
      }
      if (provider.id === 'admantum') {
        const loaded = await loadAdmantumOffers({
          req,
          userId: stableId,
          env: process.env,
          applyQuality: false,
        });
        providerCounts.admantum = {
          before: loaded.ok ? loaded.offers.length : 0,
          native: loaded.ok === true,
          iframe: false,
        };
        if (loaded.ok) {
          collected.push(...loaded.offers.map((offer) => ({ ...offer, provider: 'admantum' })));
        }
        continue;
      }
      if (provider.id === 'offerwallgg') {
        const loaded = await loadOfferwallGgOffers({
          req,
          userId: stableId,
          env: process.env,
        });
        providerCounts.offerwallgg = {
          before: loaded.ok ? loaded.offers.length : 0,
          native: loaded.ok === true,
          iframe: false,
        };
        if (loaded.ok) collected.push(...loaded.offers);
        continue;
      }
      if (provider.id === 'rewardtym') {
        providerCounts.rewardtym = {
          before: null,
          iframe: false,
          reason: 'hosted_wall_unfilterable',
        };
        continue;
      }
      if (provider.kind === 'native') continue;
      if (!iframeWallMayBeShown(provider, process.env)) continue;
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

  const curatedMax = readCuratedMax(process.env);
  const ranked = curateOffers(collected, {
    ...qualityOptions(activity, collected, ''),
    max: curatedMax,
    profile,
  });

  for (const offer of ranked.curated) {
    const key = offer.provider || 'unknown';
    if (!providerCounts[key]) providerCounts[key] = { before: 0 };
    providerCounts[key].after = (providerCounts[key].after || 0) + 1;
  }

  walls.unshift({
    id: 'curated',
    name: 'Top Offers',
    category: 'offers',
    kind: 'native',
    offers: ranked.curated.map((offer) => ({ ...offer, disclosure: SCREENOUT_DISCLOSURE })),
    disclosure: SCREENOUT_DISCLOSURE,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    userId: stableId,
    dailyCap: readDailyCap(process.env),
    disclosure: SCREENOUT_DISCLOSURE,
    curatedMax,
    curatedCount: ranked.curated.length,
    eligibleCount: ranked.eligible,
    providerCounts,
    suggested: ranked.suggested,
    profile: profile ? { consented: true } : { consented: false },
    walls,
  });
}
