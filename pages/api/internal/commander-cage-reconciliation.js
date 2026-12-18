/** GET /api/internal/commander-cage-reconciliation: Open Claw entry point for Commander's nightly cage reconciliation. See src/lib/commanderCashierJobRelay.js. */
import { relayCommanderCashierJob } from '../../../src/lib/commanderCashierJobRelay.js';

export const config = { maxDuration: 60 };

export default function handler(req, res) {
  return relayCommanderCashierJob(req, res, 'cage-reconciliation');
}
