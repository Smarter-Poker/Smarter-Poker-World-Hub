/**
 * MyLead S2S postback.
 * GET or POST /api/offerwall/mylead
 *
 * Rate limited, then handed to the shared offerwall postback handler, which
 * verifies the signature or secret (403 when unsigned or wrong), enforces the
 * optional IP allowlist, settles through fn_offerwall_settle once per txid
 * (credit, reversal, 50% screen-out consolation) and answers duplicates 200.
 * The adapter stays dark unless MYLEAD_ENABLED is on and a key is present.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import providerHandler, { config as providerConfig } from './[provider]';

export const config = providerConfig;

export default async function handler(req, res) {
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  req.query = { ...(req.query || {}), provider: 'mylead' };
  return providerHandler(req, res);
}
