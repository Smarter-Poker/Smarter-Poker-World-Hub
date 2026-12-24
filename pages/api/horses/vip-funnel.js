/**
 * GET /api/horses/vip-funnel - the VIP funnel for the staff console.
 *
 * One read of one service_role-only function (fn_vip_funnel_report): counts by
 * Chicago week of first seat and in total, real people only, no names and no
 * ids. A stage nothing has recorded yet is null and stays null all the way to
 * the page, which prints Not Measured Yet; it is never turned into a zero here.
 */
import { withOperatorRoute } from '../../../src/lib/horses/operatorRoute.js';
import { PERMISSIONS } from '../../../src/lib/horses/permissions.js';
import { ApiError } from '../../../src/lib/horses/apiEnvelope.js';

export const spec = {
  name: 'horses.vip-funnel',
  methods: ['GET'],
  permission: PERMISSIONS.MONEY_READ,
  limit: 'read',
};

export async function handle({ db, requestId }) {
  const { data, error } = await db.rpc('fn_vip_funnel_report');
  if (error || !data || typeof data !== 'object' || !Array.isArray(data.weeks)) {
    // The database's own sentence is for the log, never for the browser.
    console.error(`[horses.vip-funnel] ${requestId}:`, error?.message || 'the function returned no report');
    throw new ApiError(503, 'The VIP Funnel Could Not Be Read. Try Again.', 'vip_funnel_unavailable');
  }
  return { report: data };
}

export default withOperatorRoute(spec, handle);
