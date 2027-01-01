import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/manage-union
 * 
 * Actions: create, update_settings, add_club, remove_club, add_admin, remove_admin
 * Auth: Bearer token
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { validateManageUnion } from '../../../src/contracts/orb4_syndicate';
const { checkIdempotency, cacheResponse } = require('../../../src/lib/club-arena/idempotency');
import { refuseWhileFrozen } from '../../../src/lib/club-arena/platformFreeze';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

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

function generateCode(len = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < len; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export default async function handler(req, res) {
  try {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

    // CONCURRENCY LOCKDOWN: Idempotency guard for mutation actions
    // Read-only actions (search_user, list_leave) are exempted
    const readOnlyActions = ['search_user', 'list_leave'];
    if (!readOnlyActions.includes(req.body?.action)) {
      if (checkIdempotency(req, res)) return;
    }

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ success: false, error: 'No auth token' });

    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

    // RED TEAM: Payload size guard (4KB max for management endpoints)
    if (JSON.stringify(req.body).length > 4096) {
      return res.status(413).json({ success: false, error: 'Request body too large (max 4KB)' });
    }

    // RED TEAM: Zod Contract Validation (MANDATE: Reject 100% with 400 Bad Request before hitting Postgres)
    const validation = validateManageUnion(req.body);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    const payload = validation.data;
    const { action, unionId, name, description, settings, clubId, adminUserId, adminRole, leaveRequestId } = payload;

    try {
      // ═══════════════════════════════════════════════════════════
      // CREATE UNION
      // ═══════════════════════════════════════════════════════════
      if (action === 'create') {
        // UNION CREATION IS AN ALLOWLIST (Dan 2026-09-04). This handler runs
        // as the SERVICE ROLE, so RLS does not apply to it and hiding the
        // page in Club Arena hides nothing from anyone who can POST here.
        // The decision lives in the database - fn_can_create_union reads
        // public.union_creators, and trg_union_creation_is_allowlisted on
        // public.unions refuses the insert regardless of what this file does.
        // Asking first is only so the answer is a sentence rather than a
        // constraint violation.
        const { data: mayCreate, error: allowErr } = await getSupabase()
          .rpc('fn_can_create_union', { p_user_id: user.id });
        if (allowErr) throw allowErr;
        if (mayCreate !== true) {
          return res.status(403).json({
            success: false,
            error: 'Union creation is not open on this account.',
          });
        }

        // A new union opens its two wallets with the service key.
        if (await refuseWhileFrozen(getSupabase(), res, { route: 'manage-union' })) return;

        // RED TEAM: Sanitize name before insert
        const safeName = name.trim().replace(/[;'"\\<>]/g, '').slice(0, 100);
        if (!safeName) return res.status(400).json({ success: false, error: 'Union name required (after sanitization)' });
        const safeDesc = (description?.trim() || '').replace(/[;'"\\<>]/g, '').slice(0, 1000);

        const unionCode = generateCode(8);
        const { data: union, error: createErr } = await getSupabase()
          .from('unions')
          .insert({
            name: safeName,
            description: safeDesc,
            code: unionCode,
            owner_id: user.id,
            settings: settings || { union_rake_hold: 0.10, default_agent_commission: 0.50, default_club_commission_rate: 0.90 },
          })
          .select()
          .maybeSingle();

        if (createErr) throw createErr;

        // Add creator as union admin (owner role)
        const { error: adminErr } = await getSupabase().from('union_admins').insert({
          union_id: union.id,
          user_id: user.id,
          role: 'union_lead',
          permissions: { full_access: true },
        });
        if (adminErr) throw adminErr;

        // UNION AUDIT FIX 2026-07-21: provision the union's money infrastructure
        // at creation. Previously neither the union_wallets row (the REAL wallet
        // store all money RPCs operate on) nor a union-level bbj_pools row (the
        // shared jackpot the engine contributes to and get_bbj_pool reads) was
        // ever created — union rake landed via RPC upsert, but the shared BBJ
        // silently skipped contributions forever ("no pool found").
        const { error: walletSeedErr } = await getSupabase()
          .from('union_wallets')
          .insert({ union_id: union.id })
          .select('id')
          .maybeSingle();
        if (walletSeedErr && walletSeedErr.code !== '23505') {
          console.warn('[manage-union] union_wallets seed failed:', walletSeedErr.message);
        }
        const { error: bbjSeedErr } = await getSupabase()
          .from('bbj_pools')
          // The balances are the table's defaults (0). A route never names a
          // balance column, not even to write a zero: every chip moves through
          // a registered door, and the second-writer audit reads this file
          // (Club Arena scripts/ci/audit-second-writer.mjs, 2026-09-07).
          .insert({ union_id: union.id, status: 'active', pool_amount: 0 })
          .select('id')
          .maybeSingle();
        if (bbjSeedErr && bbjSeedErr.code !== '23505') {
          console.warn('[manage-union] union bbj_pools seed failed:', bbjSeedErr.message);
        }

        return res.status(200).json({ success: true, union });
      }

      // All other actions require unionId
      if (!unionId) return res.status(400).json({ success: false, error: 'unionId required' });

      // ═══════════════════════════════════════════════════════════
      // REQUEST LEAVE — CLUB OWNER (not union admin) asks to exit the union.
      // IMPROVE 2026-07-21: the approve/deny side existed but nothing could
      // ever SUBMIT a leave request. Sits before the union-admin gate because
      // the caller is a club owner.
      // ═══════════════════════════════════════════════════════════
      if (action === 'request_leave') {
        if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });

        const { data: leaveClub } = await getSupabase()
          .from('clubs')
          .select('id, name, owner_id, union_id')
          .eq('id', clubId)
          .maybeSingle();
        if (!leaveClub) return res.status(404).json({ success: false, error: 'Club not found' });
        if (leaveClub.owner_id !== user.id) {
          return res.status(403).json({ success: false, error: 'Only the club owner can request to leave' });
        }
        if (leaveClub.union_id !== unionId) {
          return res.status(400).json({ success: false, error: 'Club is not in this union' });
        }

        const { data: existingLeave } = await getSupabase()
          .from('union_leave_requests')
          .select('id')
          .eq('union_id', unionId)
          .eq('club_id', clubId)
          .eq('status', 'pending')
          .maybeSingle();
        if (existingLeave) {
          return res.status(409).json({ success: false, error: 'A leave request is already pending' });
        }

        const safeReason = (payload.message?.trim() || '').replace(/[;'"\\<>]/g, '').slice(0, 500);
        const { data: leaveRow, error: leaveErr } = await getSupabase()
          .from('union_leave_requests')
          .insert({
            union_id: unionId,
            club_id: clubId,
            club_name: leaveClub.name,
            reason: safeReason || null,
            status: 'pending',
            requested_at: new Date().toISOString(),
          })
          .select('id')
          .maybeSingle();
        if (leaveErr) throw leaveErr;

        return res.status(200).json({
          success: true,
          leaveRequestId: leaveRow?.id || null,
          message: 'Leave request submitted - the union lead will review it.',
        });
      }

      // Verify caller is union admin (with owner fallback)
      let callerAdmin;
      const { data: adminRow } = await getSupabase()
        .from('union_admins')
        .select('role, permissions')
        .eq('union_id', unionId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (adminRow) {
        callerAdmin = adminRow;
      } else {
        // Fallback: check if user is the union owner
        const { data: ownerCheck } = await getSupabase()
          .from('unions')
          .select('id')
          .eq('id', unionId)
          .eq('owner_id', user.id)
          .maybeSingle();
        if (ownerCheck) {
          callerAdmin = { role: 'union_lead', permissions: { full_access: true } };
        }
      }

      if (!callerAdmin) return res.status(403).json({ success: false, error: 'Not a union admin' });

      // ═══════════════════════════════════════════════════════════
      // UPDATE SETTINGS
      // ═══════════════════════════════════════════════════════════
      if (action === 'update_settings') {
        if (callerAdmin.role !== 'union_lead') return res.status(403).json({ success: false, error: 'Only union owner can update settings' });

        const updates = {};
        if (name?.trim()) updates.name = name.trim().replace(/[;'"\\<>]/g, '').slice(0, 100);
        if (description !== undefined) updates.description = description.trim().replace(/[;'"\\<>]/g, '').slice(0, 1000);
        if (settings) {
          // BUG #272 FIX: Validate critical financial settings to prevent abuse
          const safeSettings = { ...settings };
          if (safeSettings.union_rake_hold !== undefined) {
            const hold = parseFloat(safeSettings.union_rake_hold);
            if (isNaN(hold) || hold < 0 || hold > 0.50) {
              return res.status(400).json({ success: false, error: 'union_rake_hold must be between 0 and 0.50 (50%)' });
            }
            safeSettings.union_rake_hold = hold;
          }
          if (safeSettings.default_agent_commission !== undefined) {
            const comm = parseFloat(safeSettings.default_agent_commission);
            if (isNaN(comm) || comm < 0 || comm > 1.0) {
              return res.status(400).json({ success: false, error: 'default_agent_commission must be between 0 and 1.0' });
            }
            safeSettings.default_agent_commission = comm;
          }
          if (safeSettings.default_club_commission_rate !== undefined) {
            const rate = parseFloat(safeSettings.default_club_commission_rate);
            if (isNaN(rate) || rate < 0.01 || rate > 1.0) {
              return res.status(400).json({ success: false, error: 'default_club_commission_rate must be between 0.01 and 1.0' });
            }
            safeSettings.default_club_commission_rate = rate;
          }
          // Validate BBJ split percentages
          if (safeSettings.bbj_main_pct !== undefined || safeSettings.bbj_backup_pct !== undefined || safeSettings.bbj_promo_pct !== undefined) {
            const main = parseInt(safeSettings.bbj_main_pct);
            const backup = parseInt(safeSettings.bbj_backup_pct);
            const promo = parseInt(safeSettings.bbj_promo_pct);
            if ([main, backup, promo].some(v => isNaN(v) || v < 0 || v > 100)) {
              return res.status(400).json({ success: false, error: 'BBJ split percentages must be between 0 and 100' });
            }
            if (main + backup + promo !== 100) {
              return res.status(400).json({ success: false, error: 'BBJ split must total exactly 100%' });
            }
            safeSettings.bbj_main_pct = main;
            safeSettings.bbj_backup_pct = backup;
            safeSettings.bbj_promo_pct = promo;
          }
          updates.settings = safeSettings;
        }

        if (Object.keys(updates || {}).length === 0) return res.status(400).json({ success: false, error: 'Nothing to update' });

        // The database locks the current settings and merges this patch. Keep
        // the authenticated owner identity through the RPC instead of replacing
        // the complete JSON with a stale form or impersonating an actor ID.
        const ownerClient = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false } }
        );
        const { data, error } = await ownerClient.rpc('fn_union_patch_settings', {
          p_union_id: unionId, p_settings: updates.settings || {},
          p_name: updates.name ?? null, p_description: updates.description ?? null,
        });
        if (error) {
          if (error.code === '42501') return res.status(403).json({ success: false, error: 'Only union owner can update settings' });
          if (error.code === '22023') return res.status(400).json({ success: false, error: 'Union settings are invalid' });
          throw error;
        }
        if (data?.success !== true || !data.union) throw new Error('Union settings receipt is unavailable');
        return res.status(200).json(data);
      }

      // ═══════════════════════════════════════════════════════════
      // ADD CLUB TO UNION
      // ═══════════════════════════════════════════════════════════
      if (action === 'add_club') {
        if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });

        // BUG #255 FIX: Only union lead can add clubs (consistent with remove_club)
        if (callerAdmin.role !== 'union_lead') {
          return res.status(403).json({ success: false, error: 'Only union owner can add clubs' });
        }

        // Verify club exists — support both UUID and numeric club_id
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clubId);
        const { data: club } = await getSupabase()
          .from('clubs')
          .select('id, name, union_id, owner_id')
          .eq(isUUID ? 'id' : 'club_id', isUUID ? clubId : parseInt(clubId))
          .maybeSingle();

        if (!club) return res.status(404).json({ success: false, error: 'Club not found' });
        if (club.union_id && club.union_id !== unionId) {
          return res.status(400).json({ success: false, error: 'Club already belongs to another union' });
        }

        // SECURITY FIX 2026-07-19: require the club owner's CONSENT before
        // annexing. Previously a union_lead could pull ANY unaffiliated club
        // (guessable 5-digit code) into their union at 90% commission with
        // auto-settlement on, with no owner approval. Allow the link only when
        // the caller owns the club, OR an approved union application exists for
        // (club, union). This is the consent handshake union-application.js
        // implements (club owner applies -> union approves).
        if (club.owner_id !== user.id) {
          const { data: approvedApp } = await getSupabase()
            .from('union_applications')
            .select('id')
            .eq('club_id', club.id)
            .eq('union_id', unionId)
            .eq('status', 'approved')
            .maybeSingle();
          if (!approvedApp) {
            return res.status(403).json({
              success: false,
              error:
                'Club owner has not consented - an approved union application is required before adding this club',
            });
          }
        }

        // Add to union_clubs with commission rate
        const clubCommissionRate = payload.clubCommissionRate || 0.90;  // 90% default for clubs

        const { error: linkErr } = await getSupabase()
          .from('union_clubs')
          .upsert({ union_id: unionId, club_id: club.id, club_commission_rate: clubCommissionRate }, { onConflict: 'union_id,club_id' });

        // The database refuses a club that still holds chips and says what to empty.
        // That is the owner's answer, not a fault of ours.
        if (linkErr?.code === '23514') {
          return res.status(409).json({
            success: false,
            error: [linkErr.message, linkErr.hint].filter(Boolean).join(' '),
          });
        }
        if (linkErr) throw linkErr;

        // Update club's union_id and commission rate
        const { error: err_clubs_anag7 } = await getSupabase()
          .from('clubs')
          .update({
            union_id: unionId,
            club_commission_rate: clubCommissionRate,
            auto_settlement_enabled: true,
          })
          .eq('id', club.id);
        if (err_clubs_anag7) {
          // FAIL-LOUD 2026-08-19: union_clubs and clubs.union_id are a PAIR.
          // The membership row already landed; if the mirror does not, the club
          // is half-joined and its rake routes to its own treasury instead of
          // the union's — which is exactly what happened to Club JAQK for
          // months before it was found.
          return res.status(500).json({
            success: false,
            error: `${club.name} was added to union_clubs but its club record could not be `
              + `updated: ${err_clubs_anag7.message}. The club is half-joined - re-run add_club.`,
            halfJoined: true,
          });
        }

        return res.status(200).json({ success: true, clubName: club.name, club_commission_rate: clubCommissionRate });
      }

      // ═══════════════════════════════════════════════════════════
      // REMOVE CLUB FROM UNION
      // ═══════════════════════════════════════════════════════════
      if (action === 'remove_club') {
        if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });
        if (callerAdmin.role !== 'union_lead') return res.status(403).json({ success: false, error: 'Only union owner can remove clubs' });

        const { error: err_union_clubs_zmfv7 } = await getSupabase()

          .from('union_clubs')

          .delete()
          .eq('union_id', unionId)
          .eq('club_id', clubId);

        if (err_union_clubs_zmfv7) {
          return res.status(500).json({
            success: false,
            error: `Could not remove the club from the union: ${err_union_clubs_zmfv7.message}. `
              + `Nothing was changed.`,
          });
        }

        // BUG-IDOR FIX: Only update clubs that actually belong to this union
        // Prevents a union_lead from clearing another union's club.union_id
        const { error: err_clubs_esutn } = await getSupabase()
          .from('clubs')
          .update({ union_id: null, auto_settlement_enabled: false, club_commission_rate: 0 })
          .eq('id', clubId)
          .eq('union_id', unionId);
        if (err_clubs_esutn) {
          // Membership is gone but the mirror still points at the union: the
          // club would keep being treated as a member by anything reading
          // clubs.union_id. Loud, so it is repaired rather than left drifting.
          return res.status(500).json({
            success: false,
            error: `The club was removed from union_clubs but its club record still points at `
              + `the union: ${err_clubs_esutn.message}. Re-run remove_club.`,
            halfRemoved: true,
          });
        }

        return res.status(200).json({ success: true });
      }

      // ═══════════════════════════════════════════════════════════
      // ADD UNION ADMIN
      // ═══════════════════════════════════════════════════════════
      if (action === 'add_admin') {
        if (!adminUserId) return res.status(400).json({ success: false, error: 'adminUserId required' });
        if (callerAdmin.role !== 'union_lead') return res.status(403).json({ success: false, error: 'Only union owner can add admins' });

        // Verify user exists
        const { data: profile } = await getSupabase()
          .from('profiles')
          .select('id, username, display_name')
          .eq('id', adminUserId)
          .maybeSingle();

        if (!profile) return res.status(404).json({ success: false, error: 'User not found' });

        // BUG #261 FIX: Prevent adding someone as 'owner' — only 'admin' role allowed
        const safeRole = 'union_admin';
        const { error } = await getSupabase()
          .from('union_admins')
          .upsert({
            union_id: unionId,
            user_id: adminUserId,
            role: safeRole,
            permissions: { manage_clubs: true, mint_chips: true, view_reports: true },
          }, { onConflict: 'union_id,user_id' });

        if (error) throw error;
        return res.status(200).json({ success: true, admin: profile });
      }

      // ═══════════════════════════════════════════════════════════
      // REMOVE UNION ADMIN
      // ═══════════════════════════════════════════════════════════
      if (action === 'remove_admin') {
        if (!adminUserId) return res.status(400).json({ success: false, error: 'adminUserId required' });
        if (callerAdmin.role !== 'union_lead') return res.status(403).json({ success: false, error: 'Only union owner can remove admins' });
        if (adminUserId === user.id) return res.status(400).json({ success: false, error: 'Cannot remove yourself' });

        const { error } = await getSupabase()
          .from('union_admins')
          .delete()
          .eq('union_id', unionId)
          .eq('user_id', adminUserId);

        if (error) throw error;
        return res.status(200).json({ success: true });
      }

      // ═══════════════════════════════════════════════════════════
      // SEARCH USER — find user by username/display_name for admin addition
      // No union_lead requirement — any union admin can search
      // ═══════════════════════════════════════════════════════════
      if (action === 'search_user') {
        const { query: searchQuery } = payload;
        if (!searchQuery?.trim() || searchQuery.trim().length < 2) {
          return res.status(400).json({ success: false, error: 'query must be at least 2 characters' });
        }
        // Escape ILIKE wildcards and cap length; then use two separate .ilike() calls
        // to avoid PostgREST filter injection via comma-delimited .or() string interpolation
        const term = searchQuery.trim().replace(/%/g, '\\%').replace(/_/g, '\\_').slice(0, 50);
        const [{ data: byUsername }, { data: byDisplay }] = await Promise.all([
          getSupabase().from('hub_listed_profiles').select('id, username, display_name, avatar_url')
            .ilike('username', `%${term}%`).limit(10),
          getSupabase().from('hub_listed_profiles').select('id, username, display_name, avatar_url')
            .ilike('display_name', `%${term}%`).limit(10),
        ]);
        // Deduplicate by id
        const seen = new Set();
        const profiles = [...(byUsername || []), ...(byDisplay || [])].filter(p => {
          if (seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        }).slice(0, 10);

        return res.status(200).json({ success: true, users: profiles });
      }

      // ═══════════════════════════════════════════════════════════
      // UPDATE CLUB COMMISSION — change a specific club's commission rate
      // union_lead only
      // ═══════════════════════════════════════════════════════════
      if (action === 'update_club_commission') {
        if (!clubId) return res.status(400).json({ success: false, error: 'clubId required' });
        if (callerAdmin.role !== 'union_lead') {
          return res.status(403).json({ success: false, error: 'Only union owner can update club commission rates' });
        }

        const newRate = payload.commissionRate;
        if (!Number.isFinite(newRate) || isNaN(newRate) || newRate < 0.01 || newRate > 1.0) {
          return res.status(400).json({ success: false, error: 'commissionRate must be between 0.01 (1%) and 1.0 (100%)' });
        }

        // Verify club is actually in this union (IDOR guard)
        const { data: uc } = await getSupabase()
          .from('union_clubs')
          .select('club_id')
          .eq('union_id', unionId)
          .eq('club_id', clubId)
          .maybeSingle();

        if (!uc) return res.status(404).json({ success: false, error: 'Club not found in this union' });

        // Update both union_clubs join table AND clubs table (keep in sync)
        const { error: err_union_clubs_rycsh } = await getSupabase()
          .from('union_clubs')
          .update({ club_commission_rate: newRate })
          .eq('union_id', unionId)
          .eq('club_id', clubId);
        if (err_union_clubs_rycsh) console.warn('[Supabase] Silent mutation failed in union_clubs:', err_union_clubs_rycsh.message);

        const { error: err_clubs_dtq1a } = await getSupabase()

          .from('clubs')

          .update({ club_commission_rate: newRate })
          .eq('id', clubId)
          .eq('union_id', unionId);

        if (err_clubs_dtq1a) console.warn('[Supabase] Silent mutation failed in clubs:', err_clubs_dtq1a.message); // IDOR guard: only update clubs in this union

        return res.status(200).json({ success: true, commissionRate: newRate });
      }

      // ═══════════════════════════════════════════════════════════
      // UNION ANNOUNCEMENT BROADCAST
      // Sends an in-app announcement to all members of union clubs
      // or to a specific club. Uses clubs.announcements table.
      // ═══════════════════════════════════════════════════════════
      if (action === 'union_announcement') {
        if (callerAdmin.role !== 'union_lead') {
          return res.status(403).json({ success: false, error: 'Only union lead can broadcast announcements' });
        }
        const { message: annMsg, clubId: targetClub } = payload;
        if (!annMsg?.trim()) return res.status(400).json({ success: false, error: 'message required' });
        if (annMsg.length > 500) return res.status(400).json({ success: false, error: 'message max 500 chars' });

        // RED TEAM: Sanitize announcement content
        const safeAnnMsg = annMsg.trim().replace(/[;'"\\<>]/g, '').slice(0, 500);

        // Determine target clubs
        const { data: unionClubs } = await getSupabase()
          .from('union_clubs')
          .select('club_id')
          .eq('union_id', unionId);

        const unionClubIds = (unionClubs || []).map(uc => uc.club_id);
        // SECURITY FIX 2026-07-19: a targeted announcement must go to a club
        // that actually belongs to this union — previously `targetClub` was
        // used verbatim, letting a union lead inject an announcement into ANY
        // club's feed on the platform.
        const targetClubIds = targetClub
          ? (unionClubIds.includes(targetClub) ? [targetClub] : [])
          : unionClubIds;
        if (targetClub && targetClubIds.length === 0) {
          return res.status(403).json({ success: false, error: 'Target club is not in this union' });
        }

        if (targetClubIds.length === 0) {
          return res.status(400).json({ success: false, error: 'No clubs found in this union' });
        }

        // Insert announcement into each target club using correct club_announcements table
        const announcements = targetClubIds.map(cid => ({
          club_id: cid,
          author_id: user.id,
          title: `Union Announcement`,
          content: safeAnnMsg,
          is_pinned: false,
        }));

        const { error: annErr } = await getSupabase()
          .from('club_announcements')
          .insert(announcements);

        if (annErr) throw annErr;

        return res.status(200).json({
          success: true,
          clubsReached: targetClubIds.length,
          message: `Announcement sent to ${targetClubIds.length} club${targetClubIds.length !== 1 ? 's' : ''}`,
        });
      }

      // ═══════════════════════════════════════════════════════════
      // LEAVE REQUEST ACTIONS (list, approve, deny)
      // Union lead manages club leave requests
      // ═══════════════════════════════════════════════════════════
      if (action === 'list_leave') {
        const { data: leaveReqs, error: leaveReadError } = await getSupabase()
          .from('union_leave_requests')
          .select('id, union_id, club_id, club_name, reason, status, requested_at, reviewed_by, reviewed_at')
          .eq('union_id', unionId)
          .eq('status', 'pending')
          .order('requested_at', { ascending: false });

        if (leaveReadError) throw leaveReadError;
        if (!Array.isArray(leaveReqs)) throw new Error('Union leave request read returned invalid rows');
        return res.status(200).json({ success: true, leaveRequests: leaveReqs });
      }

      if (action === 'approve_leave' || action === 'deny_leave') {
        if (callerAdmin.role !== 'union_lead') {
          return res.status(403).json({ success: false, error: 'Only union lead can handle leave requests' });
        }
        if (!leaveRequestId) return res.status(400).json({ success: false, error: 'leaveRequestId required' });

        const { data: leaveReq } = await getSupabase()
          .from('union_leave_requests')
          .select('club_id, status, union_id')
          .eq('id', leaveRequestId)
          .maybeSingle();

        if (!leaveReq) return res.status(404).json({ success: false, error: 'Leave request not found' });
        if (leaveReq.union_id !== unionId) return res.status(403).json({ success: false, error: 'Leave request belongs to a different union' });
        if (leaveReq.status !== 'pending') return res.status(400).json({ success: false, error: `Already ${leaveReq.status}` });

        const newStatus = action === 'approve_leave' ? 'approved' : 'denied';

        const { error: err_union_leave_requests_dc2c4 } = await getSupabase()

          .from('union_leave_requests')

          .update({ status: newStatus, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
          .eq('id', leaveRequestId);

        if (err_union_leave_requests_dc2c4) {
          // Nothing has been removed yet, so this is a clean failure.
          return res.status(500).json({
            success: false,
            error: `Could not record the leave decision: ${err_union_leave_requests_dc2c4.message}. `
              + `Nothing was changed.`,
          });
        }

        if (action === 'approve_leave') {
          // FAIL-LOUD 2026-08-19: union_clubs and clubs.union_id are a PAIR.
          // Half-removing a club leaves it a member to anything reading the
          // mirror and a non-member to anything reading union_clubs — the same
          // divergence that misrouted Club JAQK's rake for months. The leave
          // request has already been marked approved above, so say that too.
          const { error: err_union_clubs_3g8br } = await getSupabase().from('union_clubs').delete().eq('union_id', unionId).eq('club_id', leaveReq.club_id);
          if (err_union_clubs_3g8br) {
            return res.status(500).json({
              success: false,
              error: `The leave request was approved but the club could not be removed from `
                + `union_clubs: ${err_union_clubs_3g8br.message}. The club is still a union `
                + `member - re-run approve_leave.`,
              leaveApproved: true,
            });
          }
          const { error: err_clubs_kcht8 } = await getSupabase().from('clubs').update({ union_id: null }).eq('id', leaveReq.club_id).eq('union_id', unionId);
          if (err_clubs_kcht8) {
            return res.status(500).json({
              success: false,
              error: `The club was removed from union_clubs but its club record still points at `
                + `the union: ${err_clubs_kcht8.message}. Half-removed - re-run approve_leave.`,
              halfRemoved: true,
            });
          }
        }

        return res.status(200).json({ success: true, status: newStatus });
      }

      return res.status(400).json({ success: false, error: `Unknown action: ${action}` });
    } catch (err) {
      console.warn('[manage-union]', err);
      return res.status(500).json({ success: false, error: 'Union management failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
    }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
