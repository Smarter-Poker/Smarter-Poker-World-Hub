import { verifyWithProvider, wallTile } from './shared.mjs';

const adapter = {
  id: 'rewardtym',
  name: 'RewardTym',
  category: 'offers',
  requiredEnv: ['REWARDTYM_PARTNER_ID', 'REWARDTYM_WEBHOOK_SECRET'],

  async fetchOffers() {
    // RewardTym publishes a hosted wall. No partner offer-list endpoint is
    // documented for this account, so the feed uses the wall tile.
    return [];
  },

  async buildClickUrl(ctx) {
    return adapter.getFallbackTile(ctx)?.clickUrl || '';
  },

  verifyPostback(input) {
    return verifyWithProvider('rewardtym', input);
  },

  getFallbackTile(ctx) {
    const wallUrl = `https://rewardtym.online/offerwall?partnerid=${encodeURIComponent(ctx.env.REWARDTYM_PARTNER_ID)}&userid=${encodeURIComponent(ctx.userId)}`;
    return wallTile({ adapter, wallUrl, diamonds: 70 });
  },
};

export default adapter;
