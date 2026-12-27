/**
 * GET /api/offerwall/walls
 * Signed-in players receive only native curated Earn Diamonds offers ranked
 * across first-party APIs. Third-party hosted wall iframes are permanently
 * disabled (hostedWallsDisabled: true) and no provider wall URL is ever built
 * or returned.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId, visibleOfferwallProviders } from '../../../src/lib/offerwall/providers.mjs';
import { readDailyCap, readScreenoutConsolationCap } from '../../../src/lib/offerwall/money.mjs';
import { loadOgadsOffers } from '../../../src/lib/offerwall/ogads.mjs';
import { SCREENOUT_DISCLOSURE } from '../../../src/lib/offerwall/screenout.mjs';
import { loadAdmantumOffers } from '../../../src/lib/offerwall/admantumOffers.mjs';
import { loadOfferwallGgOffers } from '../../../src/lib/offerwall/offerwallGgOffers.mjs';
import { iframeWallMayBeShown } from '../../../src/lib/offerwall/qualityGate.mjs';
import { screenCampaign } from '../../../src/lib/offerwall/campaignScreen.mjs';
import { curateOffers, readCuratedMax } from '../../../src/lib/offerwall/curatedRank.mjs';
import {
  attachCategoryActivity,
  loadOfferwallActivity,
} from '../../../src/lib/offerwall/qualityActivity.mjs';
import { loadPlayerProfile } from '../../../src/lib/offerwall/playerProfile.mjs';
import { filterOffersByKill, loadPartnerKillState } from '../../../src/lib/offerwall/partnerKillSwitch.mjs';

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
        providerCounts.ogads = { before: offers.length, native: true, iframe: false };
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
      // Hosted third-party walls are permanently locked off (even if an env flag
      // were passed to iframeWallMayBeShown) so unfilterable iframe walls never render.
      const mayShow = iframeWallMayBeShown(provider, {}) && provider.kind === 'native';
      providerCounts[provider.id] = {
        before: null,
        native: mayShow,
        iframe: false,
        reason: 'hosted_wall_unfilterable',
      };
    } catch (error) {
      console.warn('[offerwall] native offer load failed', provider.id, error?.message || error);
      providerCounts[provider.id] = {
        before: 0,
        native: false,
        iframe: false,
      };
    }
  }

  const killState = await loadPartnerKillState(supabase);
  const visible = filterOffersByKill(collected, killState).filter((offer) => screenCampaign(offer).publish);
  const curatedMax = readCuratedMax(process.env);
  const ranked = curateOffers(visible, {
    ...qualityOptions(activity, visible, ''),
    max: curatedMax,
    profile,
  });

  for (const offer of ranked.curated) {
    const key = offer.provider || 'unknown';
    if (!providerCounts[key]) providerCounts[key] = { before: 0 };
    providerCounts[key].after = (providerCounts[key].after || 0) + 1;
  }

  const walls = [
    {
      id: 'curated',
      name: 'Top Offers',
      category: 'offers',
      kind: 'native',
      offers: ranked.curated.map((offer) => ({ ...offer, disclosure: SCREENOUT_DISCLOSURE })),
      disclosure: SCREENOUT_DISCLOSURE,
    },
  ];

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({
    userId: stableId,
    dailyCap: readDailyCap(process.env),
    consolationDailyCap: readScreenoutConsolationCap(process.env),
    hostedWallsDisabled: true,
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
