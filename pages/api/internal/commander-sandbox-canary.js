/** GET /api/internal/commander-sandbox-canary: Open Claw entry point for Commander's weekly pre-Friday sandbox lifecycle canary. See src/lib/commanderCashierJobRelay.js. */
import { relayCommanderCashierJob } from '../../../src/lib/commanderCashierJobRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return relayCommanderCashierJob(req, res, 'sandbox-lifecycle-canary');
}
