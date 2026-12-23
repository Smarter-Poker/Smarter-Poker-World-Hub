import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import { fetchJson, verifyWithProvider, wallTile } from './shared.mjs';

function ggDiamonds(reward, currency, share) {
  const amount = Number(reward);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const perUsd = Number(currency?.perUsd);
  if (Number.isFinite(perUsd) && perUsd > 0) return diamondsFromUsd(amount / perUsd, share);
  return diamondsFromProviderCurrency(amount, share);
}

function mapOffer(offer, currency, share) {
  const diamonds = ggDiamonds(offer.reward, currency, share);
  if (diamonds <= 0 || !offer.clickUrl) return null;
  return {
    provider: 'offerwallgg',
    providerName: 'Offerwall.GG',
    id: String(offer.id),
    title: String(offer.name || offer.title || 'Offer'),
    description: String(offer.description || ''),
    image: String(offer.image || ''),
    categoryText: [...(offer.categories || []), offer.type, offer.name, offer.title].filter(Boolean).join(' '),
    diamonds,
    estimatedMinutes: offer.lengthMinutes,
    requirements: offer.requirements || offer.description || '',
    devices: offer.devices || [],
    clickUrl: offer.clickUrl,
    repeatable: Boolean(offer.multipleConversions) || offer.type === 'multistep',
    multiStep: offer.type === 'multistep',
  };
}

const adapter = {
  id: 'offerwallgg',
  name: 'Offerwall.GG',
  category: 'offers',
  requiredEnv: ['OFFERWALLGG_PUBLIC_KEY', 'OFFERWALLGG_SECRET_KEY', 'OFFERWALLGG_PLACEMENT_ID'],

  async fetchOffers(ctx) {
    const share = readShare(ctx.env, 'offerwallgg');
    const headers = { 'X-Api-Key': ctx.env.OFFERWALLGG_SECRET_KEY, Accept: 'application/json' };
    const offersUrl = new URL('https://offerwall.gg/api/v1/offers');
    offersUrl.searchParams.set('appId', ctx.env.OFFERWALLGG_PUBLIC_KEY);
    offersUrl.searchParams.set('userId', ctx.userId);
    offersUrl.searchParams.set('limit', '50');
    const payload = await fetchJson(offersUrl, { headers, fetchImpl: ctx.fetchImpl });
    const currency = payload?.data?.currency || payload?.currency || {};
    const rows = payload?.data?.offers || payload?.offers || [];
    const offers = rows.map((offer) => mapOffer(offer, currency, share)).filter(Boolean);

    if (ctx.ip && ctx.country) {
      try {
        const surveysUrl = new URL('https://offerwall.gg/api/v1/surveys');
        surveysUrl.searchParams.set('appId', ctx.env.OFFERWALLGG_PUBLIC_KEY);
        surveysUrl.searchParams.set('userId', ctx.userId);
        surveysUrl.searchParams.set('ip', ctx.ip);
        surveysUrl.searchParams.set('country', ctx.country);
        if (ctx.userAgent) surveysUrl.searchParams.set('userAgent', ctx.userAgent);
        const surveys = await fetchJson(surveysUrl, { headers, fetchImpl: ctx.fetchImpl });
        const surveyRows = surveys?.data?.surveys || surveys?.surveys || [];
        const surveyCurrency = surveys?.data?.currency || currency;
        for (const survey of surveyRows) {
          const mapped = mapOffer({
            ...survey,
            name: survey.title,
            categories: ['survey'],
            requirements: survey.description,
          }, surveyCurrency, share);
          if (mapped) offers.push(mapped);
        }
      } catch (error) {
        console.warn('[offerwall] offerwallgg surveys failed', error?.message || error);
      }
    }
    return offers;
  },

  async buildClickUrl(ctx) {
    return ctx.offer?.clickUrl || adapter.getFallbackTile(ctx)?.clickUrl || '';
  },

  verifyPostback(input) {
    return verifyWithProvider('offerwallgg', input);
  },

  getFallbackTile(ctx) {
    const wallUrl = `https://offerwall.gg/wall/${encodeURIComponent(ctx.env.OFFERWALLGG_PUBLIC_KEY)}?userId=${encodeURIComponent(ctx.userId)}`;
    return wallTile({ adapter, wallUrl, diamonds: 80 });
  },
};

export default adapter;
