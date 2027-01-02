/**
 * GET /api/admin/pnm-search-gaps?days=30&limit=100
 *
 * Staff report of the Poker Near Me searches that found nothing, most
 * searched first (discovery item 3). Same admin posture as
 * /api/admin/daily-content: an x-admin-secret header matching
 * ADMIN_ROUTE_SECRET, or a Bearer token whose profile has is_admin = true.
 * pnm_search_gaps is service-role only, so nothing here is readable with the
 * anon key. Rows hold a query, filters and a coarse city/state, never a user.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { FEATURE_SWITCHES } from '../../../src/lib/home-games/featureSwitches.mjs';
import { createClient } from '@supabase/supabase-js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';

import { ROOM_FACTS, ROOM_TYPES, roomsDue } from '../../../src/lib/poker-near-me/roomsDue.mjs';
import { answerStaffReview, readStaffReview } from '../../../src/lib/home-games/staffReview.mjs';
import {cameraHealth} from '../../../src/lib/home-games/cameraHealth.mjs';

async function streamMetrics(){
  const clean=v=>(v||'').replace(/\\n|\\r|[\r\n]/g,'').trim();
  const url=clean(process.env.NEXT_PUBLIC_LIVEKIT_URL);
  const key=clean(process.env.LIVEKIT_API_KEY);
  const secret=clean(process.env.LIVEKIT_API_SECRET);
  if(!url.startsWith('wss://')||!key||!secret)throw new Error('Camera Service Unavailable');
  const {RoomServiceClient}=await import('livekit-server-sdk');
  return cameraHealth(new RoomServiceClient(url.replace(/^wss:/,'https:'),key,secret));
}

async function authorize(req, res, url, anonKey, srKey) {
  // [2026-12-10] Constant-time compare (authorizedAlert). Was `===`.
  if (req.method === 'GET' && authorizedAlert(req, process.env.ADMIN_ROUTE_SECRET, 'x-admin-secret')) return true;
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Auth token required' });
    return false;
  }
  const sb = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: userData, error: userError } = await sb.auth.getUser(auth.slice(7));
  if (userError || !userData?.user) {
    res.status(401).json({ success: false, error: 'Invalid or expired token' });
    return false;
  }
  const gate = createClient(url, srKey, { auth: { persistSession: false } });
  const { data: profile, error: profileError } = await gate
    .from('profiles').select('is_admin').eq('id', userData.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.is_admin !== true) {
    res.status(403).json({ success: false, error: 'Forbidden - admin only' });
    return false;
  }
  return userData.user.id;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const closing = req.method === 'POST' && req.query.home === '1';
  if (req.method !== 'GET' && !closing) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, closing ? LIMITS.write : LIMITS.read)) return;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const srKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !srKey) return res.status(503).json({ success: false, error: 'Report unavailable' });
  try {
    const actor = await authorize(req, res, url, anonKey, srKey);
    if (!actor) return;
    const days = Math.min(Math.max(parseInt(String(req.query.days || '30'), 10) || 30, 1), 365);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '100'), 10) || 100, 1), 500);
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const adm = createClient(url, srKey, { auth: { persistSession: false } });
    if (req.query.home === '1') {
      if (closing) {
        // body.resolve closes a member help case (hg_help); body.resolveReport
        // closes a listing or host report (hg_reports).
        // body.switch pauses or resumes one Home Games feature
        // (hg_feature_switches); a pause needs a reason.
        if (req.body?.switch && typeof req.body.switch==='object') {
          const {key,enabled,reason}=req.body.switch;
          if (typeof actor!=='string' || !Object.hasOwn(FEATURE_SWITCHES,key) || typeof enabled!=='boolean'
              || (reason!=null && (typeof reason!=='string' || reason.length>200))) return res.status(400).json({success:false});
          const set=await adm.rpc('hg_set_feature_switch',{p_key:key,p_enabled:enabled,p_reason:reason??null,p_admin:actor});
          if (set.error?.message==='REASON_REQUIRED') return res.status(400).json({success:false,error:'Give A Reason To Pause A Feature.'});
          if (set.error) throw set.error;
        } else if (req.body?.review && typeof req.body.review==='object') {
          // body.review answers a safety report or a possible underage flag.
          const status=await answerStaffReview(adm,req.body.review,actor);
          if (status!==200) return res.status(status).json({success:false});
        } else if (req.body?.mergeDuplicate && typeof req.body.mergeDuplicate === 'object') {
          const { sourceGroupId, targetGroupId, reason } = req.body.mergeDuplicate;
          const uuidRe = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
          if (typeof actor !== 'string' || !uuidRe.test(String(sourceGroupId || '')) || !uuidRe.test(String(targetGroupId || ''))
              || sourceGroupId === targetGroupId || typeof reason !== 'string' || reason.trim().length < 5) {
            return res.status(400).json({ success: false, error: 'Provide Two Distinct Group IDs And A Reason (5+ Characters).' });
          }
          const merged = await adm.rpc('hg_admin_merge_duplicate_group', {
            p_source_group: sourceGroupId,
            p_target_group: targetGroupId,
            p_staff: actor,
            p_reason: reason.trim().slice(0, 200),
          });
          if (merged.error) throw merged.error;
        } else {
        const report=typeof req.body?.resolveReport==='string';
        const id=report?req.body.resolveReport:req.body?.resolve;
        if (typeof actor!=='string' || typeof id!=='string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return res.status(400).json({success:false});
        const result=await adm.rpc(report?'hg_close_report':'hg_close_help',{p_id:id,p_admin:actor});
        if (result.error) throw result.error;
        if (!result.data) return res.status(409).json({success:false});
        }
      }
      const result = await adm.rpc('hg_desk_ops');
      if (result.error) throw result.error;
      const quality=await adm.rpc('hg_read_quality');
      // Listing and host reports (keys: listingReports, listingReportsOpen,
      // listingReportTopics). hg_plan_ops already returns 'reports'.
      const reports=await adm.rpc('hg_report_ops');
      // Player Journey over the requested window (?days=, 1 to 365). Counts only.
      const journey=await adm.rpc('hg_journey_ops',{p_days:days});
      // Launch-Week Funnel & Health Telemetry (additive RPC; gracefully null if not yet installed).
      const telemetry=await adm.rpc('hg_admin_launch_telemetry',{p_days:Math.min(days, 90)});
      const cohorts=await adm.rpc('hg_admin_channel_cohorts',{p_days:Math.min(days, 90)});
      const opsDiagnostics=await adm.rpc('hg_admin_ops_diagnostics');
      // Feature switches, with who paused each and why (staff only).
      const switchRows=await adm.from('hg_feature_switches').select('key, enabled, reason, updated_at');
      // Open safety reports and age flags, with the names staff need to act.
      const review=await readStaffReview(adm).catch((error)=>{try{reportApiError(error,req);}catch(_){/* best effort */}return null;});
      let timer;
      const streams=await Promise.race([
        streamMetrics().catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3500);})
      ]).finally(()=>clearTimeout(timer));
      res.setHeader('Cache-Control','private, no-store');
      return res.status(200).json({ success: true, home: {...result.data,...(quality.error?{}:quality.data),...(reports.error?{}:reports.data),...streams,journey:journey.error?null:journey.data,telemetry:telemetry.error?null:telemetry.data,cohorts:cohorts.error?null:cohorts.data,opsDiagnostics:opsDiagnostics.error?null:opsDiagnostics.data,switches:switchRows.error?null:switchRows.data,review} });
    }
    const { data, error } = await adm
      .from('pnm_search_gaps')
      .select('surface, query_norm, filters, city, state, search_count, first_seen_at, last_seen_at')
      .gte('last_seen_at', since)
      .order('search_count', { ascending: false })
      .order('last_seen_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    const usage = await adm.rpc('pnm_usage_report', { p_days: days });
    // in-list: bounded to four room types
    const facts = await adm.from('poker_venues').select(ROOM_FACTS).eq('is_active', true).in('venue_type', ROOM_TYPES).limit(1000);
    return res.status(200).json({ success: true, days, generatedAt: new Date().toISOString(), gaps: data || [], usage: usage.error ? null : usage.data, due: facts.error ? null : roomsDue(facts.data) });
  } catch (error) {
    try { reportApiError(error, req); } catch (_) { /* reporting is best effort */ }
    return res.status(500).json({ success: false, error: 'Report unavailable' });
  }
}

export default withAdminSecondFactor(handler);
