/**
 * /api/club-arena/union-application
 *
 * Club owners apply to join a union.
 * Union leads (union_lead role) OR platform admins review/approve/reject their union's applications.
 *
 * Actions:
 *   apply    - Club owner submits an application (POST)
 *   list     - Union lead or platform admin lists applications for a union (POST)
 *   approve  - Union lead or platform admin approves + integrates club into union (POST)
 *   reject   - Union lead or platform admin rejects application (POST)
 *   status   - Club owner checks their own application and leave request (POST)
 *   withdraw - Club owner takes back his own open application or leave request (POST)
 *
 * "Midway Union" is resolved dynamically - the union whose name ILIKE '%midway%'.
 * For list/approve/reject: if unionId is provided, scoped to that union.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { validateUnionApplication } from '../../../src/contracts/orb4_syndicate';
import { checkIdempotency } from '../../../src/lib/club-arena/idempotency';
import { requirePlatformAuthoritySecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { refuseWhileFrozen } from '../../../src/lib/club-arena/platformFreeze';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { requestIdOf } from '../../../src/lib/horses/apiEnvelope.js';
import { operatorHoldsPermission } from '../../../src/lib/horses/operatorGate.js';
import { PERMISSIONS } from '../../../src/lib/horses/permissions.js';
import { alreadyOpen, runUnionDoor } from '../../../src/lib/club-arena/unionDoors.js';

// Lazy accessor - a module-scope createClient() throws at IMPORT time when the
// service-role key is missing, which takes the whole route down before any
// request handler can report why.
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

// Resolve Midway Union ID dynamically
async function getMidwayUnionId() {
  const { data } = await getSupabase()
    .from('unions')
    .select('id, name, owner_id')
    .ilike('name', '%midway%')
    .limit(1)
    .maybeSingle();
  return data || null;
}

// The caller's real profiles.role, or null. Read once per request and passed
// down so the authorisation check and the audit row agree about who this is.
async function fetchProfileRole(userId) {
  const { data } = await getSupabase()
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  return data?.role ?? null;
}

// Is the caller platform staff for union review? Whoever holds clubs.write,
// resolved the way the console resolves it (re-verification M-3): the three
// legacy profile roles ('god' is the one the real owner accounts carry, and
// omitting it once locked them out of every union review action) carry it
// until enforce_named_roles is on, a granted finance or operations operator
// carries it through the grant, and a narrowed legacy account does not. The
// resolver fails open to the legacy set when its RPC is unreachable. Union
// leads are authorised through union_admins below exactly as before.
async function isPlatformAdmin(userId, knownRole) {
  const role = knownRole !== undefined ? knownRole : await fetchProfileRole(userId);
  const gate = await operatorHoldsPermission(getSupabase(), { userId, profileRole: role }, PERMISSIONS.CLUBS_WRITE);
  return gate.ok === true;
}

// Check if caller is union_lead for the given unionId
async function isUnionLead(userId, unionId) {
  const { data } = await getSupabase()
    .from('union_admins')
    .select('role')
    .eq('union_id', unionId)
    .eq('user_id', userId)
    .maybeSingle();
  return data?.role === 'union_lead';
}

// Check if caller can administer this union (platform admin OR union_lead)
async function canAdminUnion(userId, unionId, knownRole) {
  const [admin, lead] = await Promise.all([
    isPlatformAdmin(userId, knownRole),
    isUnionLead(userId, unionId),
  ]);
  return admin || lead;
}

export default async function handler(req, res) {
  try {

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
  }

  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

  // CONCURRENCY LOCKDOWN: Idempotency guard for mutation actions
  const readOnlyActions = ['list', 'status', 'list_leave_requests'];
  if (!readOnlyActions.includes(req.body?.action)) {
    if (checkIdempotency(req, res)) return;
  }

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, error: 'Auth required' });

  const { data: authData, error: authErr } = await getSupabase().auth.getUser(token);
  const user = authData?.user;
  if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

  const { action } = req.body;
  if (!action) return res.status(400).json({ success: false, error: 'action required' });

  // The operator context the shared audit helper wants. Auth is unchanged
  // (canAdminUnion still decides every branch below); this only gives the audit
  // rows the same actor, role, ip, user agent, request id and before/after
  // stamp every other console write now carries.
  //
  // `role` is the caller's REAL profiles.role, never a literal. canAdminUnion
  // also authorises union leads and union owners who hold no platform role at
  // all, and filing every one of their decisions as `admin` made the audit row
  // assert a privilege the actor may not have. A union lead with no platform
  // role is filed with their actual role (often null) and the union authority
  // that let them act is recorded in `union_authority`.
  const actorRole = await fetchProfileRole(user.id);
  const auditOp = {
    user: { id: user.id },
    role: actorRole,
    db: getSupabase(),
    requestId: requestIdOf(req),
  };
  const platformAdmin = await isPlatformAdmin(user.id, actorRole);

  // Zod validation - reject malformed payloads before DB queries
  const validation = validateUnionApplication(req.body);
  if (!validation.success) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  // Use Zod-validated data (not raw req.body) for all downstream logic
  const {
    clubId,
    applicationId,
    leaveRequestId,
    unionId: bodyUnionId,
    message,
    reason,
    commissionRate,
    statusFilter: validatedStatusFilter,
  } = validation.data;

  try {
    // ═══════════════════════════════════════════════════════════════
    // APPLY - Club owner submits application to Midway Union
    // ═══════════════════════════════════════════════════════════════
    if (action === 'apply') {
      if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });

      // Verify caller owns this club
      const { data: club } = await getSupabase()
        .from('clubs')
        .select('id, name, club_id, union_id, owner_id, member_count')
        .eq('id', clubId)
        .maybeSingle();

      if (!club) return res.status(404).json({ success: false, error: 'Club not found' });
      if (club.owner_id !== user.id) return res.status(403).json({ success: false, error: 'Only the club owner can apply' });
      if (club.union_id) return res.status(400).json({ success: false, error: 'Club is already in a union' });

      // UNION AUDIT FIX 2026-07-21: accept an explicit target unionId (the SPA
      // apply-to-join flow targets ANY union, not just Midway). The Midway
      // ILIKE lookup remains only as the legacy fallback for old callers.
      let union = null;
      if (bodyUnionId) {
        const { data: target } = await getSupabase()
          .from('unions').select('id, name, owner_id').eq('id', bodyUnionId).maybeSingle();
        if (!target) return res.status(404).json({ success: false, error: 'Union not found' });
        union = target;
      } else {
        union = await getMidwayUnionId();
        if (!union) return res.status(500).json({ success: false, error: 'Midway Union not found on this platform' });
      }

      // One OPEN application per union and club; the database holds that. A club that
      // was declined, or has left, may ask again: answered applications are history.
      // Insert application
      const { data: app, error: insertErr } = await getSupabase()
        .from('union_applications')
        .insert({
          union_id: union.id,
          club_id: clubId,
          applicant_user_id: user.id,
          club_name: club.name,
          club_code: club.club_id,
          member_count: club.member_count || 0,
          message: message || null,
          status: 'pending',
          applied_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (alreadyOpen(insertErr)) {
        return res.status(409).json({ success: false, error: 'You Already Have An Open Application To This Union' });
      }
      if (insertErr) throw insertErr;

      return res.status(200).json({
        success: true,
        application: app,
        unionName: union.name,
        message: `Application submitted to ${union.name}. You will be notified when reviewed.`,
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // STATUS - Club owner checks their application status
    // ═══════════════════════════════════════════════════════════════
    if (action === 'status') {
      if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });

      // Somebody else's club is nobody's to ask about.
      const { data: mine } = await getSupabase()
        .from('clubs').select('id, owner_id, union_id').eq('id', clubId).maybeSingle();
      if (!mine || mine.owner_id !== user.id) {
        return res.status(403).json({ success: false, error: 'Only The Club Owner Can See This' });
      }

      // The union the caller names, else the one the club is in, else Midway.
      let union = null;
      const askedUnion = bodyUnionId || mine.union_id;
      if (askedUnion) {
        const { data: target } = await getSupabase()
          .from('unions').select('id, name').eq('id', askedUnion).maybeSingle();
        union = target;
      } else {
        union = await getMidwayUnionId();
      }
      if (!union) return res.status(200).json({ success: true, application: null, union: null });
      const inUnion = mine.union_id === union.id;

      const [{ data: app, error: appErr }, { data: leave, error: leaveErr }] = await Promise.all([
        getSupabase()
          .from('union_applications')
          .select('id, club_id, union_id, status, applied_at, reviewed_at, review_note')
          .eq('club_id', clubId)
          .eq('union_id', union.id)
          .order('applied_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        getSupabase()
          .from('union_leave_requests')
          .select('id, club_id, union_id, status, requested_at, reviewed_at')
          .eq('club_id', clubId)
          .eq('union_id', union.id)
          .order('requested_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      // A failed read is not "no application".
      if (appErr || leaveErr) throw appErr || leaveErr;

      // What the club still has to do before it can join, in the database's own words.
      let toDo = null;
      if (!mine.union_id) {
        const { data: holds, error: holdsErr } = await getSupabase()
          .rpc('fn_club_union_join_blockers', { p_club_id: clubId });
        if (holdsErr || typeof holds?.is_empty !== 'boolean') throw holdsErr || new Error('join check answered nothing');
        toDo = {
          ready: holds.is_empty && holds.rake_this_week !== true,
          steps: Array.isArray(holds.steps) ? holds.steps : [],
          rakeThisWeek: holds.rake_this_week === true,
        };
      }

      return res.status(200).json({
        success: true,
        application: app || null,
        leaveRequest: leave || null,
        inUnion,
        union: { id: union.id, name: union.name },
        toDo,
        unionName: union.name,
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // WITHDRAW - Club owner takes back his own open request. While an
    // application is open the club's Horses stay off, so an owner whose
    // union never answers needs a way out of it.
    // ═══════════════════════════════════════════════════════════════
    if (action === 'withdraw') {
      const { data: mine } = await getSupabase()
        .from('clubs').select('id, owner_id').eq('id', clubId).maybeSingle();
      if (!mine || mine.owner_id !== user.id) {
        return res.status(403).json({ success: false, error: 'Only The Club Owner Can Withdraw This' });
      }
      const change = { status: 'withdrawn', reviewed_by: user.id, reviewed_at: new Date().toISOString() };
      const open = validation.data.what === 'leave'
        ? getSupabase().from('union_leave_requests').update(change)
        : getSupabase().from('union_applications').update(change);
      const { data: closed, error: withdrawErr } = await open
        .eq('club_id', clubId)
        .eq('union_id', bodyUnionId)
        .eq('status', 'pending')
        .select('id');
      if (withdrawErr) throw withdrawErr;
      if (!closed?.length) {
        return res.status(409).json({ success: false, error: 'There Is No Open Request To Withdraw. It May Have Been Answered Already.' });
      }
      return res.status(200).json({ success: true, message: 'Request Withdrawn' });
    }

    // ═══════════════════════════════════════════════════════════════
    // LIST - Union lead or platform admin lists applications for a union
    // ═══════════════════════════════════════════════════════════════
    if (action === 'list') {
      // Resolve target union: caller-provided unionId (for union dashboard) or Midway Union (for horses)
      let targetUnionId = bodyUnionId;
      if (!targetUnionId) {
        const midway = await getMidwayUnionId();
        if (!midway) return res.status(404).json({ success: false, error: 'Union not found' });
        targetUnionId = midway.id;
      }

      if (!(await canAdminUnion(user.id, targetUnionId, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }

      const statusFilter = validatedStatusFilter || 'pending';
      let query = getSupabase()
        .from('union_applications')
        .select('*, unions(name)')
        .eq('union_id', targetUnionId)
        .order('applied_at', { ascending: false });

      if (statusFilter !== 'all') query = query.eq('status', statusFilter);

      const { data: apps, error: listErr } = await query;
      if (listErr) throw listErr;

      return res.status(200).json({ success: true, applications: apps || [] });
    }

    // ═══════════════════════════════════════════════════════════════
    // APPROVE - Union lead or platform admin approves + integrates club into union
    // ═══════════════════════════════════════════════════════════════
    if (action === 'approve') {
      if (!applicationId) return res.status(400).json({ success: false, error: 'applicationId required' });

      // Load application first to get union_id for auth check
      const { data: app } = await getSupabase()
        .from('union_applications')
        .select('id, club_id, union_id, club_name, status, applied_at')
        .eq('id', applicationId)
        .maybeSingle();

      if (!app) return res.status(404).json({ success: false, error: 'Application not found' });
      if (app.status !== 'pending') return res.status(400).json({ success: false, error: `Application is already ${app.status}` });

      if (!(await canAdminUnion(user.id, app.union_id, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }
      // A decision taken on platform authority, not as this union's lead,
      // needs the second factor (2026-12-10, lane W3-B).
      if (platformAdmin && !(await isUnionLead(user.id, app.union_id))
          && !(await requirePlatformAuthoritySecondFactor(req, res, user.id))) return;

      // Approving cashes out every seat of the club's tables with the service key.
      if (await refuseWhileFrozen(getSupabase(), res, { route: 'union-application' })) return;

      const rate = parseFloat(commissionRate) || 0.90;

      // ASK BEFORE ANYTHING CLOSES (2027-01-01), AND CHANGE EVERYTHING OR NOTHING
      // (2027-01-02). The database asks what the club still holds and whether it took
      // rake of its own this week, closes its games, writes the membership, the club
      // record and the application, and tells both sides, in one transaction. It was
      // four calls, and a failure between two of them left a club half in a union.
      const joined = await runUnionDoor(getSupabase(), res, 'fn_union_admit_club', {
        p_union_id: app.union_id,
        p_club_id: app.club_id,
        p_rate: rate,
        p_actor_id: user.id,
        p_application_id: applicationId,
        p_note: reason || null,
      });
      if (!joined) return;
      const closedTables = joined.tables_closed ?? 0;
      // A club joins with no chips left in it, so no seat is ever paid out by a join.
      const refundedSeats = 0;

      // Admin console audit trail - the club is now fully in the union and
      // its own tables have been closed and refunded.
      await auditOperatorAction(auditOp, req, {
        action: 'union.review_application',
        targetType: 'union_application',
        targetId: applicationId,
        details: {
          decision: 'approved',
          union_authority: platformAdmin ? 'platform_admin' : 'union_lead',
          club_id: app.club_id,
          club_name: app.club_name,
          union_id: app.union_id,
          commission_rate: rate,
          tables_closed: closedTables,
          seats_refunded: refundedSeats,
          review_note: reason || null,
        },
        before: { status: app.status },
        after: { status: 'approved' },
      });

      return res.status(200).json({
        success: true,
        closedTables,
        refundedSeats,
        message:
          `${app.club_name} approved and added to union with ${(rate * 100).toFixed(0)}% commission rate` +
          (closedTables > 0
            ? `. ${closedTables} club table(s) were closed - union tables take over from here.`
            : ''),
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // REJECT - Union lead or platform admin rejects application
    // ═══════════════════════════════════════════════════════════════
    if (action === 'reject') {
      if (!applicationId) return res.status(400).json({ success: false, error: 'applicationId required' });

      const { data: app } = await getSupabase()
        .from('union_applications')
        .select('club_id, club_name, status, union_id')
        .eq('id', applicationId)
        .maybeSingle();

      if (!app) return res.status(404).json({ success: false, error: 'Application not found' });
      if (app.status !== 'pending') return res.status(400).json({ success: false, error: `Application is already ${app.status}` });

      if (!(await canAdminUnion(user.id, app.union_id, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }
      // A decision taken on platform authority, not as this union's lead,
      // needs the second factor (2026-12-10, lane W3-B).
      if (platformAdmin && !(await isUnionLead(user.id, app.union_id))
          && !(await requirePlatformAuthoritySecondFactor(req, res, user.id))) return;

      // Only an application still open is declined: an approval may have landed since it was read.
      const { data: declined, error: err_union_applications_wozws } = await getSupabase()
        .from('union_applications')
        .update({ status: 'rejected', reviewed_by: user.id, reviewed_at: new Date().toISOString(), review_note: reason || null })
        .eq('id', applicationId)
        .eq('status', 'pending')
        .select('id');

      if (err_union_applications_wozws) {
        console.error('[union-application] reject update failed:', err_union_applications_wozws);
        return res.status(500).json({
          success: false,
          error: 'Could not reject the application. Please try again.',
        });
      }

      if (!declined?.length) {
        return res.status(409).json({ success: false, error: 'That Application Was Already Answered.' });
      }

      // Admin console audit trail.
      await auditOperatorAction(auditOp, req, {
        action: 'union.review_application',
        targetType: 'union_application',
        targetId: applicationId,
        details: {
          decision: 'rejected',
          union_authority: platformAdmin ? 'platform_admin' : 'union_lead',
          club_id: app.club_id,
          club_name: app.club_name,
          union_id: app.union_id,
          review_note: reason || null,
        },
        before: { status: app.status },
        after: { status: 'rejected' },
      });

      return res.status(200).json({ success: true, message: `${app.club_name} application rejected` });
    }

    // ═══════════════════════════════════════════════════════════════
    // LIST_LEAVE_REQUESTS - Union lead or platform admin lists clubs
    // asking to leave the union
    // ═══════════════════════════════════════════════════════════════
    if (action === 'list_leave_requests') {
      let targetUnionId = bodyUnionId;
      if (!targetUnionId) {
        const midway = await getMidwayUnionId();
        if (!midway) return res.status(404).json({ success: false, error: 'Union not found' });
        targetUnionId = midway.id;
      }

      if (!(await canAdminUnion(user.id, targetUnionId, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }

      const leaveStatusFilter = validatedStatusFilter || 'pending';
      let leaveQuery = getSupabase()
        .from('union_leave_requests')
        .select('id, union_id, club_id, requester_user_id, club_name, club_code, reason, status, requested_at, reviewed_by, reviewed_at, unions(name)')
        .eq('union_id', targetUnionId)
        .order('requested_at', { ascending: false });

      if (leaveStatusFilter !== 'all') leaveQuery = leaveQuery.eq('status', leaveStatusFilter);

      const { data: rows, error: leaveErr } = await leaveQuery;
      if (leaveErr) throw leaveErr;

      // union_leave_requests.requester_user_id has NO foreign key to profiles,
      // so PostgREST cannot embed it. Fetch the requesters separately and
      // attach them under the `profiles` key the panel reads.
      const requesterIds = [...new Set((rows || []).map((r) => r.requester_user_id).filter(Boolean))];
      const profileById = new Map();
      if (requesterIds.length > 0) {
        const { data: requesters } = await getSupabase()
          .from('profiles')
          .select('id, display_name, username')
          .in('id', requesterIds);
        for (const p of requesters || []) profileById.set(p.id, p);
      }

      const leaveRequests = (rows || []).map((r) => {
        const p = profileById.get(r.requester_user_id) || null;
        return {
          ...r,
          // A union lead is not platform staff: no email (ruling 25).
          profiles: p ? { display_name: p.display_name, username: p.username } : null,
        };
      });

      return res.status(200).json({ success: true, leaveRequests });
    }

    // ═══════════════════════════════════════════════════════════════
    // APPROVE_LEAVE - Union lead or platform admin lets a club out of
    // the union. Reverses exactly what `approve` writes: the
    // union_clubs membership row AND the clubs mirror. Both, or the
    // club is half-out and rake routes to the wrong treasury.
    // ═══════════════════════════════════════════════════════════════
    if (action === 'approve_leave') {
      if (!leaveRequestId) return res.status(400).json({ success: false, error: 'leaveRequestId required' });

      const { data: lr } = await getSupabase()
        .from('union_leave_requests')
        .select('id, club_id, union_id, club_name, status')
        .eq('id', leaveRequestId)
        .maybeSingle();

      if (!lr) return res.status(404).json({ success: false, error: 'Leave request not found' });
      if (lr.status !== 'pending') return res.status(400).json({ success: false, error: `Leave request is already ${lr.status}` });

      if (!(await canAdminUnion(user.id, lr.union_id, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }
      // A decision taken on platform authority, not as this union's lead,
      // needs the second factor (2026-12-10, lane W3-B).
      if (platformAdmin && !(await isUnionLead(user.id, lr.union_id))
          && !(await requirePlatformAuthoritySecondFactor(req, res, user.id))) return;

      if (await refuseWhileFrozen(getSupabase(), res, { route: 'union-application' })) return;

      // The same checks a removal makes: nobody of this club in a union game, and no
      // union week of its own still open. Refused, the request stays open.
      const left = await runUnionDoor(getSupabase(), res, 'fn_union_decide_leave', {
        p_request_id: leaveRequestId, p_approve: true, p_actor_id: user.id, p_note: null,
      });
      if (!left) return;

      // Admin console audit trail - the club has been removed from the union
      // and its rake routing has moved back to its own treasury.
      await auditOperatorAction(auditOp, req, {
        action: 'union.review_leave_request',
        targetType: 'union_leave_request',
        targetId: leaveRequestId,
        details: {
          decision: 'approved',
          union_authority: platformAdmin ? 'platform_admin' : 'union_lead',
          club_id: lr.club_id,
          club_name: lr.club_name,
          union_id: lr.union_id,
        },
        before: { status: lr.status },
        after: { status: 'approved' },
      });

      return res.status(200).json({
        success: true,
        message: `${lr.club_name} has been released from the union`,
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // REJECT_LEAVE - Union lead or platform admin denies a leave request
    // ═══════════════════════════════════════════════════════════════
    if (action === 'reject_leave') {
      if (!leaveRequestId) return res.status(400).json({ success: false, error: 'leaveRequestId required' });

      const { data: lr } = await getSupabase()
        .from('union_leave_requests')
        .select('id, club_id, club_name, status, union_id')
        .eq('id', leaveRequestId)
        .maybeSingle();

      if (!lr) return res.status(404).json({ success: false, error: 'Leave request not found' });
      if (lr.status !== 'pending') return res.status(400).json({ success: false, error: `Leave request is already ${lr.status}` });

      if (!(await canAdminUnion(user.id, lr.union_id, actorRole))) {
        return res.status(403).json({ success: false, error: 'Union lead or platform admin access required' });
      }
      // A decision taken on platform authority, not as this union's lead,
      // needs the second factor (2026-12-10, lane W3-B).
      if (platformAdmin && !(await isUnionLead(user.id, lr.union_id))
          && !(await requirePlatformAuthoritySecondFactor(req, res, user.id))) return;

      // union_leave_requests has no review-note column: the club's own `reason` lives
      // there. The reviewer's reason goes into the owner's notice and the audit row.
      if (await refuseWhileFrozen(getSupabase(), res, { route: 'union-application' })) return;
      const denied = await runUnionDoor(getSupabase(), res, 'fn_union_decide_leave', {
        p_request_id: leaveRequestId, p_approve: false, p_actor_id: user.id, p_note: reason || null,
      });
      if (!denied) return;

      // Admin console audit trail. The reviewer's reason has no column on
      // union_leave_requests, so the audit row is the only record of it.
      await auditOperatorAction(auditOp, req, {
        action: 'union.review_leave_request',
        targetType: 'union_leave_request',
        targetId: leaveRequestId,
        details: {
          decision: 'denied',
          union_authority: platformAdmin ? 'platform_admin' : 'union_lead',
          club_id: lr.club_id,
          club_name: lr.club_name,
          union_id: lr.union_id,
          review_note: reason || null,
        },
        before: { status: lr.status },
        after: { status: 'denied' },
      });

      return res.status(200).json({
        success: true,
        message: `${lr.club_name} leave request denied${reason ? `: ${reason}` : ''}`,
      });
    }

    return res.status(400).json({ success: false, error: `Unknown action: ${action}` });

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[union-application]', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }

  } catch (err) {
    console.error('[union-application] Unhandled exception in handler:', err);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }
  }
}
