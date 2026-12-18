/** GET /api/internal/commander-cashier-probe: Open Claw entry point for Commander's hourly cashier probe. See src/lib/commanderCashierJobRelay.js. */
import { relayCommanderCashierJob } from '../../../src/lib/commanderCashierJobRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  return relayCommanderCashierJob(req, res, 'cashier-probe');
}
