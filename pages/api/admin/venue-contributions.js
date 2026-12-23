import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { contributionPrivate, contributionBody, contributionSession, contributionId, contributionUuid, contributionRpc, contributionReviewReplay, contributionError, contributionInvalid, reviewPayload } from '../../../src/lib/poker-near-me/venueContributionsServer';
import { assessVenueLocation } from '../../../src/lib/poker-near-me/venueIntegrityServer';
import { syncVenueIntegrityState } from '../../../src/lib/poker-near-me/venueIntegrityState';
import { invalidatePokerVenueLocationCache } from '../../../src/lib/poker-near-me/locationPages';

export const config = { api: { bodyParser: { sizeLimit: '24kb' } } };

async function handler(req, res) {
  contributionPrivate(res);
  if (!['GET', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ success: false, error: 'Method not allowed' }); }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  let operationId;
  try {
    // Queue contact/proof data is privileged too, not merely the review write.
    const session = await contributionSession(req, res, { staff: true, mfa: true });
    if (!session) return;
    if (req.method === 'GET') {
      const offset = req.query.offset == null ? 0 : Number(req.query.offset);
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw contributionInvalid('Invalid queue offset');
      const status = req.query.status || 'pending';
      const venueId = req.query.venue_id == null ? null : contributionId(req.query.venue_id);
      if (!['pending', 'approved', 'rejected', 'revoked', 'applied', 'all'].includes(status)) throw contributionInvalid('Invalid queue status');
      const read = async (table, statuses) => {
        let query = session.service.from(table).select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 50);
        if (venueId !== null) query = query.eq('venue_id', venueId);
        if (status !== 'all') query = query.in('status', statuses);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
      };
      const [claims, corrections] = await Promise.all([read('venue_claims', status === 'pending' ? ['pending', 'under_review'] : [status]), read('pnm_venue_corrections', [status])]);
      // Verification codes are never review evidence and never leave the server.
      const slicedClaims = claims.slice(0, 50);
      const claimVenueIds = Array.from(new Set(slicedClaims.map((c) => Number(c.venue_id)).filter((n) => Number.isFinite(n) && n > 0)));
      const venueMetaById = new Map();
      if (claimVenueIds.length > 0) {
        const { data: vRows } = await session.service
          .from('poker_venues')
          .select('id, name, city, state, website')
          // in-list: bounded at most 50 venue IDs from the current admin queue page
          .in('id', claimVenueIds);
        for (const v of vRows || []) venueMetaById.set(Number(v.id), v);
      }
      const extractHost = (raw) => {
        try {
          const u = new URL(/^https?:\/\//i.test(String(raw || '')) ? String(raw) : `https://${raw}`);
          return u.hostname.replace(/^www\./i, '').toLowerCase();
        } catch { return ''; }
      };
      const safeClaims = slicedClaims.map(({ verification_code, verification_attempts, ...claim }) => {
        const vm = venueMetaById.get(Number(claim.venue_id)) || null;
        const emailDomain = String(claim.claimant_email || '').split('@')[1]?.trim().toLowerCase() || '';
        const siteHost = vm?.website ? extractHost(vm.website) : '';
        const domainMatch = Boolean(emailDomain && siteHost && (emailDomain === siteHost || siteHost.endsWith(`.${emailDomain}`)));
        return {
          ...claim,
          venue_name: vm?.name || null,
          venue_city: vm?.city || null,
          venue_state: vm?.state || null,
          venue_website: vm?.website || null,
          domain_match: domainMatch,
          contact_name: claim.claimant_name,
          contact_email: claim.claimant_email,
          contact_phone: claim.claimant_phone,
          notes: claim.claimant_notes,
          source_url: claim.submitted_source_url,
        };
      });
      return res.status(200).json({ success: true, claims: safeClaims, corrections: corrections.slice(0, 50), offset, has_more: claims.length > 50 || corrections.length > 50, next_offset: offset + 50 });
    }
    const body = contributionBody(req);
    operationId = contributionUuid(body.operation_id);
    if (!['claim', 'correction'].includes(body.kind)) throw contributionInvalid('Invalid review kind');
    const id = contributionUuid(body.id, 'id');
    const payload = reviewPayload(body.payload || body, body.kind);
    const original = await contributionReviewReplay(session, operationId, body.kind, id, payload);
    if (original) return res.status(200).json({ success: true, ...original });
    let appliedVenueIdForSync = null;
    if (body.kind === 'correction' && payload.action === 'apply') {
      const { data: correction, error: correctionError } = await session.service.from('pnm_venue_corrections').select('id,venue_id,category,proposal').eq('id', id).maybeSingle();
      if (correctionError) throw correctionError;
      if (!correction) throw Object.assign(new Error('Correction not found'), { code: 'P0002' });
      if (correction.venue_id && ['location', 'closure'].includes(correction.category)) {
        appliedVenueIdForSync = correction.venue_id;
      }
      if (correction.category === 'location') {
        // The preserved location-integrity transaction accepts at most 500
        // characters. Other decisions retain the broader review contract.
        if (payload.reason.length > 500) throw contributionInvalid('Location application reason must contain at most 500 characters');
        const { data: venue, error: venueError } = await session.service.from('poker_venues').select('id,name,venue_type,address,city,state,latitude,longitude,lat,lng').eq('id', correction.venue_id).maybeSingle();
        if (venueError) throw venueError;
        if (!venue) throw Object.assign(new Error('Venue not found'), { code: 'P0002' });
        const proposal = correction.proposal;
        if (!proposal || !['latitude', 'longitude'].every(field => typeof proposal[field] === 'number' && Number.isFinite(proposal[field]))) throw contributionInvalid('Location correction requires numeric latitude and longitude');
        const resolved = { address: proposal.address ?? venue.address, city: proposal.city ?? venue.city, state: proposal.state ?? venue.state,
          latitude: proposal.latitude, longitude: proposal.longitude };
        const assessment = assessVenueLocation({ ...venue, ...resolved, lat: resolved.latitude, lng: resolved.longitude });
        if (!['verified', 'border'].includes(assessment.status)) throw Object.assign(new Error('Correction conflicts with the published state boundary'), { status: 422 });
        payload.resolved_location = { ...resolved, integrity_status: assessment.status, integrity_reason: assessment.reason };
      }
    }
    const receipt = await contributionRpc(session.service, body.kind === 'claim' ? 'pnm_review_venue_claim' : 'pnm_review_venue_correction', {
      p_request_id: operationId, p_actor_id: session.user.id,
      ...(body.kind === 'claim' ? { p_claim_id: id } : { p_correction_id: id }), p_payload: payload,
    }, operationId);
    invalidatePokerVenueLocationCache();
    if (appliedVenueIdForSync) {
      try { await syncVenueIntegrityState(session.service, { venueIds: [appliedVenueIdForSync] }); } catch (_syncErr) { /* best-effort state sync */ }
    }
    // Notify the claimant when a venue claim is approved or rejected (best-effort, non-blocking)
    if (body.kind === 'claim' && ['approve', 'reject'].includes(payload.action)) {
      try {
        const { data: reviewedClaim } = await session.service
          .from('venue_claims')
          .select('user_id, venue_id')
          .eq('id', id)
          .maybeSingle();
        if (reviewedClaim?.user_id) {
          const approved = payload.action === 'approve';
          const actionUrl = approved
            ? `https://commander.smarter.poker/commander/register?venue_id=${encodeURIComponent(String(reviewedClaim.venue_id))}&from=pnm_claim_approved`
            : `/hub/venues/${encodeURIComponent(String(reviewedClaim.venue_id))}`;
          await session.service.from('notifications').insert({
            user_id: reviewedClaim.user_id,
            type: approved ? 'venue_claim_approved' : 'venue_claim_rejected',
            title: approved ? 'Your Venue Claim Was Approved' : 'Update On Your Venue Claim',
            message: approved
              ? 'Your Poker Near Me venue claim is approved. Activate Club Commander to publish live tables, waitlists, and tournaments.'
              : (payload.reason || 'Your venue claim could not be verified. Review details and resubmit.'),
            action_url: actionUrl,
            link: actionUrl,
            is_read: false,
            read: false,
            data: { venue_id: reviewedClaim.venue_id, claim_id: id, action: payload.action },
          });
        }
      } catch (_notifyErr) { /* best-effort notification */ }
    }
    return res.status(200).json({ success: true, ...receipt });
  } catch (error) { if (operationId && !error.code && !error.status) error.operationId = operationId; return contributionError(res, error); }
}

export default withAdminSecondFactor(handler);
