import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { contributionPrivate, contributionBody, contributionSession, contributionAccess, contributionId, contributionUuid, claimPayload, correctionPayload, contributionRpc, contributionError, contributionInvalid } from '../../../src/lib/poker-near-me/venueContributionsServer';

export const config = { api: { bodyParser: { sizeLimit: '24kb' } } };

export default async function handler(req, res) {
  contributionPrivate(res);
  if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ success: false, error: 'Method not allowed' }); }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  let operationId;
  try {
    const session = await contributionSession(req, res, { required: req.method === 'POST' || Boolean(req.query.operation_id) });
    if (!session) return;
    if (req.method === 'GET') {
      if (req.query.operation_id) {
        const id = contributionUuid(req.query.operation_id);
        const { data, error } = await session.client.rpc('pnm_contribution_operation', { p_request_id: id });
        if (error) throw error;
        return res.status(200).json({ success: true, operation: data || null });
      }
      if (req.query.report === 'week') {
        if (!session.user) return res.status(401).json({ success: false, error: 'Authentication required' });
        const week = await contributionRpc(session.client, 'pnm_room_week', { p_venue_id: contributionId(req.query.venue_id) });
        return res.status(200).json({ success: true, week });
      }
      const access = await contributionAccess(session, contributionId(req.query.venue_id));
      return res.status(200).json({ success: true, access });
    }
    const body = contributionBody(req);
    if (body.kind === 'confirm') {
      // The room's own manager says hours, phone and stakes are right: that is a check like any other.
      const id = contributionId(body.venue_id);
      const access = await contributionAccess(session, id);
      if (access?.permissions?.can_edit_games !== true) return res.status(403).json({ success: false, error: 'Only The Room Can Confirm Its Details.' });
      const at = new Date().toISOString();
      const { data, error } = await session.service.from('poker_venues').update({ last_verified_at: at }).eq('id', id).eq('is_active', true).select('id').maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ success: false, error: 'Venue not found' });
      return res.status(200).json({ success: true, confirmed_at: at });
    }
    operationId = contributionUuid(body.operation_id);
    const venueId = contributionId(body.venue_id);
    if (!['claim', 'correction'].includes(body.kind)) throw contributionInvalid('Invalid contribution kind');
    const input = body.payload || body;
    const payload = body.kind === 'claim' ? claimPayload(input) : correctionPayload(input);
    const receipt = await contributionRpc(session.client, body.kind === 'claim' ? 'pnm_submit_venue_claim' : 'pnm_submit_venue_correction', { p_request_id: operationId, p_venue_id: venueId, p_payload: payload }, operationId);
    return res.status(201).json({ success: true, ...receipt });
  } catch (error) { if (operationId && !error.code && !error.status) error.operationId = operationId; return contributionError(res, error); }
}
