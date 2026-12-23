/**
 * Provider registry. A partner joins the Earn Diamonds feed when its adapter
 * is listed here and its required env keys are set.
 *
 * To add a partner: create the adapter file, then import it below.
 * The Earn Diamonds panel and the club Micro Tasks feed read this list.
 * No UI change is required.
 */
import admantum from './admantum.mjs';
import offerwallgg from './offerwallgg.mjs';
import ogads from './ogads.mjs';
import rapidoreach from './rapidoreach.mjs';
import rewardtym from './rewardtym.mjs';
import { adapterEnabled } from './shared.mjs';

export const OFFERWALL_ADAPTERS = [
  offerwallgg,
  rewardtym,
  admantum,
  ogads,
  rapidoreach,
];

export function enabledOfferwallAdapters(env = process.env) {
  return OFFERWALL_ADAPTERS.filter((adapter) => adapterEnabled(adapter, env));
}
