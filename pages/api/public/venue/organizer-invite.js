import { getServiceSupabase } from '../../../../src/lib/apiSupabase';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { requireMfaIfEnrolled } from '../../../../src/lib/mfaGate';
import { organizerOperation, organizerPreview } from '../../../../src/lib/poker-near-me/organizerInviteServer.mjs';

import { markInvitationClaimed } from '../../../../src/lib/growth/claimInvitations.server.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status, error) => res.status(status).json({ success: false, error });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return fail(405, 'Method not allowed.');
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  if (req.body?.action === 'look') {
    try {
      const seen = await organizerPreview(getServiceSupabase(), req.body);
      return res.status(seen.status).json(seen.body);
    } catch {
      return fail(503, 'Invitation status unavailable. Reopen the invitation to check.');
    }
  }
  const jwt = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!jwt) return fail(401, 'Sign in to continue.');
  try {
    const db = getServiceSupabase();
    const { data, error } = await db.auth.getUser(jwt);
    if (error || !data?.user?.id) return fail(error?.status >= 500 ? 503 : 401, 'Sign in could not be verified.');
    const gate = await requireMfaIfEnrolled(req, db, data.user);
    if (!gate?.ok) return fail(gate?.status === 503 ? 503 : 403, 'Complete account verification and try again.');
    const result = await organizerOperation(db, data.user.id, req.body);
    // History only. A claim that succeeded is never reported as failed because of it.
    if (result.body?.status === 'accepted') await markInvitationClaimed(db, result.body.email).catch(() => {});
    return res.status(result.status).json(result.body);
  } catch {
    return fail(503, 'Invitation status unavailable. Reopen the invitation to check.');
  }
}
