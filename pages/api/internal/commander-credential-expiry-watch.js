/** GET /api/internal/commander-credential-expiry-watch: Open Claw entry point for Commander's daily credential expiry watch. See src/lib/commanderCashierJobRelay.js. */
import { relayCommanderCashierJob } from '../../../src/lib/commanderCashierJobRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  return relayCommanderCashierJob(req, res, 'credential-expiry-watch');
}
