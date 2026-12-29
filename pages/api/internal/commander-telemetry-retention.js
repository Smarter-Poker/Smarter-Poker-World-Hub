/** GET /api/internal/commander-telemetry-retention: Open Claw entry point for Commander's daily telemetry retention job. See src/lib/commanderCashierJobRelay.js. */
import { relayCommanderCashierJob } from '../../../src/lib/commanderCashierJobRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return relayCommanderCashierJob(req, res, 'telemetry-retention');
}
