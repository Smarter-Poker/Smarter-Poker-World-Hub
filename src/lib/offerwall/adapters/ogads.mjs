import { loadOgadsOffers } from '../ogads.mjs';
import { verifyWithProvider } from './shared.mjs';

const adapter = {
  id: 'ogads',
  name: 'OGAds',
  category: 'offers',
  requiredEnv: ['OGADS_API_KEY', 'OGADS_AFFILIATE_ID', 'OGADS_API_ENDPOINT'],

  async fetchOffers(ctx) {
    const offers = await loadOgadsOffers({
      req: ctx.req,
      userId: ctx.userId,
      env: ctx.env,
      fetchImpl: ctx.fetchImpl,
    });
    return offers.map((offer) => ({
      provider: 'ogads',
      providerName: 'OGAds',
      id: offer.id,
      title: offer.name,
      description: offer.description,
      image: offer.picture,
      categoryText: `${offer.name} ${offer.description}`,
      diamonds: offer.diamonds,
      requirements: offer.description,
      clickUrl: offer.link,
      repeatable: false,
    }));
  },

  async buildClickUrl(ctx) {
    return ctx.offer?.clickUrl || '';
  },

  verifyPostback(input) {
    return verifyWithProvider('ogads', input);
  },

  getFallbackTile() {
    return null;
  },
};

export default adapter;
