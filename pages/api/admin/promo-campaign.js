import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import promoCampaignHandler from '../news/promo-campaign';

export { config } from '../news/promo-campaign';
// adminSession 'handler': this route authorises its own callers. authorizeAdmin in pages/api/news/promo-campaign.js: cron, operator key or a platform admin.
// Listed in __tests__/admin-wrapper-requires-the-admin-role.law.test.mjs.
export default withAdminSecondFactor(promoCampaignHandler, { adminSession: 'handler' });
