import { rapidoreachUid } from '../crypto.mjs';
import { verifyWithProvider, wallTile } from './shared.mjs';

const adapter = {
  id: 'rapidoreach',
  name: 'RapidoReach',
  category: 'surveys',
  requiredEnv: ['RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET'],

  async fetchOffers() {
    return [];
  },

  async buildClickUrl(ctx) {
    return adapter.getFallbackTile(ctx)?.clickUrl || '';
  },

  verifyPostback(input) {
    return verifyWithProvider('rapidoreach', input);
  },

  getFallbackTile(ctx) {
    const internalUserId = String(ctx.userId).replace(/-/g, '');
    const uid = rapidoreachUid(internalUserId, ctx.env.RAPIDOREACH_APP_ID, ctx.env.RAPIDOREACH_APP_KEY);
    const wallUrl = `https://www.rapidoreach.com/ofw/?userId=${encodeURIComponent(uid)}`;
    return wallTile({ adapter, wallUrl, diamonds: 40 });
  },
};

export default adapter;
