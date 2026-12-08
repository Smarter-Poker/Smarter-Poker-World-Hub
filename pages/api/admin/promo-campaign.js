import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import promoCampaignHandler from '../news/promo-campaign';

export { config } from '../news/promo-campaign';
export default withAdminSecondFactor(promoCampaignHandler);
