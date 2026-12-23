import { diamondsFromUsd, readShare } from '../money.mjs';
import { fetchJson, verifyWithProvider, wallTile } from './shared.mjs';

function deviceFromAgent(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone/.test(ua)) return 'iphone';
  if (/ipad/.test(ua)) return 'ipad';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

const adapter = {
  id: 'admantum',
  name: 'AdMantum',
  category: 'offers',
  requiredEnv: ['ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY'],

  async fetchOffers(ctx) {
    const url = new URL('https://admantum.com/api/v3/offers/');
    url.searchParams.set('appid', ctx.env.ADMANTUM_APP_ID);
    url.searchParams.set('uid', ctx.userId);
    if (ctx.ip) url.searchParams.set('ip', ctx.ip);
    url.searchParams.set('device', deviceFromAgent(ctx.userAgent));
    const payload = await fetchJson(url, { fetchImpl: ctx.fetchImpl });
    const share = readShare(ctx.env, 'admantum');
    const rows = Array.isArray(payload?.offers) ? payload.offers : [];
    const offers = [];
    for (const row of rows) {
      const payout = Number(row.offer_payout);
      const diamonds = diamondsFromUsd(payout, share);
      const clickUrl = String(row.offer_link || '').trim();
      if (!clickUrl || diamonds <= 0) continue;
      const events = Array.isArray(row.offer_events) ? row.offer_events : [];
      offers.push({
        provider: 'admantum',
        providerName: 'AdMantum',
        id: String(row.offer_id),
        title: String(row.offer_title || 'Offer'),
        description: String(row.offer_description || ''),
        image: String(row.offer_image || ''),
        categoryText: [...(row.offer_categories || []), row.offer_type, row.offer_title].filter(Boolean).join(' '),
        diamonds,
        requirements: row.offer_instructions || row.offer_requirements || '',
        devices: row.offer_devices || [],
        clickUrl,
        repeatable: events.length > 0,
        multiStep: events.length > 0,
        remainingDiamonds: diamonds,
      });
      if (offers.length >= 80) break;
    }
    return offers;
  },

  async buildClickUrl(ctx) {
    return ctx.offer?.clickUrl || '';
  },

  verifyPostback(input) {
    return verifyWithProvider('admantum', input);
  },

  getFallbackTile(ctx) {
    const wallUrl = `https://www.admantum.com/offers?appid=${encodeURIComponent(ctx.env.ADMANTUM_APP_ID)}&uid=${encodeURIComponent(ctx.userId)}`;
    return wallTile({ adapter, wallUrl, diamonds: 60 });
  },
};

export default adapter;
