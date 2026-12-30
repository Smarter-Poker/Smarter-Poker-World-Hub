import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/agent-analytics
 * 
 * Agent Intelligence Dashboard — Real-time analytics for agent network performance.
 * 
 * Actions:
 *   'pulse'        - 7-day rolling metrics: rake, commissions, player churn
 *   'heat_map'     - Color-coded player activity map (active/at-risk/churned)
 *   'leaderboard'  - Sub-agent ranking by revenue generated
 *   'trends'       - Daily commission/rake data for sparkline charts
 * 
 * Body: { clubId, action, agentId?, days? }
 * Auth: Bearer token (agent/owner/admin)
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { withRealActivity } from '../../../src/lib/clubMembership.mjs';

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

/**
 * What an agent has earned in a window, from agent_commissions.
 *
 * PHASE 7 (2026-09-01). This replaces `sum_agent_commissions`, which read
 * commission_history - a table with zero rows in it - and answered
 * {total: 0, paid: 0} to every question ever asked of it. Club Arena's phase 6
 * DROPPED that function on 2026-08-31, so the two callers below have been
 * asking PostgREST for a function that no longer exists; supabase-js hands back
 * an error rather than throwing, and both callers read `commsData?.total || 0`,
 * so the failure rendered as a zero either way.
 *
 * `paid` means settled: a commission row is settled when the agent has claimed
 * it through fn_agent_claim_commission and the club bank has paid for it.
 */
async function sumAgentCommissions(supabase, clubId, agentUserId, sinceIso) {
    const { data, error } = await supabase
        .from('agent_commissions')
        .select('amount, settled_at')
        .eq('club_id', clubId)
        .eq('user_id', agentUserId)
        .gte('created_at', sinceIso)
        .limit(50000);

    if (error) return { total: 0, paid: 0, pending: 0, error };

    let total = 0;
    let paid = 0;
    for (const row of data || []) {
        const amount = Number(row.amount) || 0;
        total += amount;
        if (row.settled_at) paid += amount;
    }
    return { total, paid, pending: total - paid, error: null };
}

const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');
const { checkIdempotency } = require('../../../src/lib/club-arena/idempotency');
export default async function handler(req, res) {
  // Idempotency guard — prevents duplicate mutations from laggy mobile networks
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (checkIdempotency(req, res)) return;
  }

  try {
      // Rate limit
      if (!applyRateLimit(req, res, 'club-arena/agent-analytics')) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ error: 'No auth token' });

      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ error: 'Invalid token' });

      const { clubId, action, agentId, days = 7 } = req.body;
      if (!clubId) return res.status(400).json({ error: 'clubId required' });

      // SECURITY FIX 2026-07-19: this route previously ran with NO authorization
      // — it authenticated the JWT then queried by the body-supplied clubId/
      // agentId with no membership/role check, so any authenticated user could
      // read ANY club's player balances + PII and every agent's commissions.
      // Gate on the caller's own membership + role (mirrors agent-dashboard.js),
      // and force an agent to their OWN downline (they cannot inspect a peer by
      // passing agentId).
      const { data: callerMember } = await getSupabase()
        .from('club_members')
        .select('user_id, role')
        .eq('club_id', clubId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!callerMember) {
        return res.status(403).json({ error: 'Not a member of this club' });
      }
      const isOwnerAdmin = ['owner', 'admin'].includes(callerMember.role);
      const isAgent = ['agent', 'sub_agent', 'super_agent'].includes(callerMember.role);
      if (!isOwnerAdmin && !isAgent) {
        return res.status(403).json({ error: 'Agent, owner, or admin role required' });
      }

      // Owners/admins may inspect any agent in their club; agents are pinned to
      // their own user id regardless of the agentId they pass.
      const targetAgent = isOwnerAdmin ? agentId || user.id : user.id;
      const daysAgo = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

      // ─── PULSE: 7-Day Rolling Metrics ────────────────────────
      if (action === 'pulse') {
          try {
              // Total commissions earned in the window
              const commsData = await sumAgentCommissions(getSupabase(), clubId, targetAgent, daysAgo);
              const totalCommissions = commsData.total;
              const paidCommissions = commsData.paid;
              const pendingCommissions = commsData.pending;

              // Player count under this agent
              const { data: playerRows, error: playersError } = await getSupabase()
                  .from('club_members')
                  .select('user_id, chip_balance, role')
                  .eq('club_id', clubId)
                  .eq('agent_id', targetAgent)
                  .limit(10000);
              if (playersError) throw playersError;
              const players = await withRealActivity(getSupabase(), playerRows || []);

              const now = new Date();
              let activeCount = 0, atRiskCount = 0, churnedCount = 0;
              for (const p of (players || [])) {
                  const lastActive = p.last_active ? new Date(p.last_active) : new Date(0);
                  const daysSince = Math.floor((now - lastActive) / (24 * 60 * 60 * 1000));
                  if (daysSince <= 5) activeCount++;
                  else if (daysSince <= 14) atRiskCount++;
                  else churnedCount++;
              }

              // Transaction volume
              const { data: totalVolume } = await getSupabase().rpc('sum_agent_volume', {
                  p_club_id: clubId, p_agent_id: targetAgent, p_start: daysAgo
              });

              return res.status(200).json({
                  success: true,
                  pulse: {
                      totalCommissions,
                      paidCommissions,
                      pendingCommissions,
                      playerCount: (players || []).length,
                      activeCount,
                      atRiskCount,
                      churnedCount,
                      totalVolume: totalVolume || 0,
                      periodDays: days,
                  },
              });
          } catch (err) {
              return res.status(500).json({ error: 'Pulse failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      // ─── HEAT_MAP: Player Activity Color Codes ────────────────
      if (action === 'heat_map') {
          try {
              const { data: playerRows, error: playersError } = await getSupabase()
                  .from('club_members')
                  .select('user_id, chip_balance, role')
                  .eq('club_id', clubId)
                  .eq('agent_id', targetAgent)
                  .limit(10000);
              if (playersError) throw playersError;
              const players = await withRealActivity(getSupabase(), playerRows || []);

              const userIds = (players || []).map(p => p.user_id);
              const { data: profiles } = await getSupabase()
                  .from('profiles')
                  .select('id, display_name, username')
                  .in('id', userIds);

              const nameMap = {};
              for (const p of (profiles || [])) nameMap[p.id] = p.display_name || p.username || p.id.substring(0, 8);

              const now = new Date();
              const heatMap = (players || []).map(p => {
                  const lastActive = p.last_active ? new Date(p.last_active) : new Date(0);
                  const daysSince = Math.floor((now - lastActive) / (24 * 60 * 60 * 1000));
                  let status = 'active', color = 'green';
                  if (daysSince > 14) { status = 'churned'; color = 'red'; }
                  else if (daysSince > 5) { status = 'at_risk'; color = 'yellow'; }

                  return {
                      userId: p.user_id,
                      name: nameMap[p.user_id] || p.user_id.substring(0, 8),
                      chipBalance: p.chip_balance || 0,
                      lastActive: p.last_active,
                      daysSinceActive: daysSince,
                      status,
                      color,
                  };
              }).sort((a, b) => b.daysSinceActive - a.daysSinceActive);

              return res.status(200).json({ success: true, heatMap });
          } catch (err) {
              return res.status(500).json({ error: 'Heat map failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      // ─── LEADERBOARD: Sub-Agent Ranking ───────────────────────
      if (action === 'leaderboard') {
          try {
              // Get all agents in the club
              const { data: agents } = await getSupabase()
                  .from('agents')
                  .select('user_id, commission_rate, parent_agent_id')
                  .eq('club_id', clubId)
                  .eq('status', 'active')
                  .limit(5000);

              const agentIds = (agents || []).map(a => a.user_id);

              // Get commission totals per agent.
              //
              // PHASE 7 (2026-09-01): off commission_history, onto
              // agent_commissions. The 2026-08-15 fix below was real - `amount`
              // is not a column on commission_history - but it fixed the column
              // name on a table that has never held a single row, so every
              // agent on this leaderboard was ranked on 0 earnings. The ledger
              // the engine actually writes is agent_commissions, keyed by the
              // agent's auth user_id, and its column IS called amount.
              // commission_history is dropped in club-arena migration
              // 20260901133348.
              const { data: commissions } = await getSupabase()
                  .from('agent_commissions')
                  .select('user_id, amount')
                  .eq('club_id', clubId)
                  .in('user_id', agentIds)
                  .gte('created_at', daysAgo)
                  .limit(50000);

              const earningsMap = {};
              for (const c of (commissions || [])) {
                  earningsMap[c.user_id] = (earningsMap[c.user_id] || 0) + (Number(c.amount) || 0);
              }

              // Get player counts per agent
              const { data: members } = await getSupabase()
                  .from('club_members')
                  .select('agent_id')
                  .eq('club_id', clubId)
                  .in('agent_id', agentIds)
                  .limit(50000);

              const playerCountMap = {};
              for (const m of (members || [])) {
                  playerCountMap[m.agent_id] = (playerCountMap[m.agent_id] || 0) + 1;
              }

              // Resolve names
              const { data: profiles } = await getSupabase()
                  .from('hub_listed_profiles')
                  .select('id, display_name, username')
                  .in('id', agentIds);

              const nameMap = {};
              for (const p of (profiles || [])) nameMap[p.id] = p.display_name || p.username || p.id.substring(0, 8);

              const leaderboard = (agents || []).filter(a => nameMap[a.user_id]).map(a => ({
                  agentId: a.user_id,
                  name: nameMap[a.user_id] || a.user_id.substring(0, 8),
                  commissionRate: a.commission_rate,
                  earnings: earningsMap[a.user_id] || 0,
                  playerCount: playerCountMap[a.user_id] || 0,
                  parentAgentId: a.parent_agent_id,
              })).sort((a, b) => b.earnings - a.earnings);

              return res.status(200).json({ success: true, leaderboard, periodDays: days });
          } catch (err) {
              return res.status(500).json({ error: 'Leaderboard failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      // ─── TRENDS: Daily commission data for sparklines ─────────
      if (action === 'trends') {
          try {
              const { data: dailyBuckets } = await getSupabase().rpc('get_daily_commission_summary', {
                  p_club_id: clubId, p_agent_id: targetAgent, p_days: days
              });

              // Ensure all days are present
              const trendData = [];
              for (let d = days - 1; d >= 0; d--) {
                  const date = new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                  trendData.push({ date, amount: dailyBuckets?.[date] || 0 });
              }

              return res.status(200).json({ success: true, trends: trendData });
          } catch (err) {
              return res.status(500).json({ error: 'Trends failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      // ─── AGENT_SCORE: Composite Performance Scoring ────────────
      if (action === 'agent_score') {
          try {
              const { data: agent } = await getSupabase()
                  .from('agents')
                  // CHECK 13 (2026-08-14): player_count is not a column (real:
                  // active_player_count) — the select 42703'd and agent_score
                  // answered 404 for every agent.
                  .select('id, user_id, commission_rate, weekly_rake_generated, status, role, parent_agent_id, active_player_count, created_at')
                  .eq('user_id', targetAgent)
                  .eq('club_id', clubId)
                  .maybeSingle();

              if (!agent) return res.status(404).json({ error: 'Agent not found' });

              // Get players for retention/churn scoring
              const { data: playerRows, error: playersError } = await getSupabase()
                  .from('club_members')
                  .select('user_id, chip_balance, created_at')
                  .eq('club_id', clubId)
                  .eq('agent_id', targetAgent)
                  .limit(10000);
              if (playersError) throw playersError;
              const players = await withRealActivity(getSupabase(), playerRows || []);

              const now = new Date();
              let activeCount = 0, atRiskCount = 0, churnedCount = 0, newLast30 = 0;
              const totalPlayers = (players || []).length;

              for (const p of (players || [])) {
                  const lastActive = p.last_active ? new Date(p.last_active) : new Date(0);
                  const daysSince = Math.floor((now - lastActive) / (24 * 60 * 60 * 1000));
                  const playerAge = Math.floor((now - new Date(p.created_at)) / (24 * 60 * 60 * 1000));
                  if (daysSince <= 5) activeCount++;
                  else if (daysSince <= 14) atRiskCount++;
                  else churnedCount++;
                  if (playerAge <= 30) newLast30++;
              }

              // Commissions earned last 30 days
              const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
              const commsData = await sumAgentCommissions(getSupabase(), clubId, targetAgent, thirtyDaysAgo);
              const totalCommissions = commsData.total;

              // Cashouts processed last 30 days
              const { data: cashouts } = await getSupabase()
                  .from('action_audit_logs')
                  .select('amount, created_at')
                  .eq('club_id', clubId)
                  .eq('user_id', targetAgent)
                  .in('action_type', ['cashout_approved', 'cashout_processed'])
                  .gte('created_at', thirtyDaysAgo)
                  .limit(5000);
              const cashoutVolume = (cashouts || []).reduce((s, c) => s + Math.abs(c.amount || 0), 0);

              // ─── COMPOSITE SCORE CALCULATION ───
              // Player Retention (30%): % of active players / total
              const retentionScore = totalPlayers > 0 ? Math.min(100, (activeCount / totalPlayers) * 100) : 0;

              // Rake Generation (25%): Relative to commission target ($5000/month = 100%)
              const rakeScore = Math.min(100, (totalCommissions / 5000) * 100);

              // Cashout Velocity (20%): How quickly agent processes cashouts
              const cashoutScore = (cashouts || []).length > 0 ? Math.min(100, ((cashouts || []).length / Math.max(1, totalPlayers)) * 200) : 50; // Default 50 if no cashouts

              // Churn Rate (15%): Inverse of churn
              const churnScore = totalPlayers > 0 ? Math.max(0, 100 - (churnedCount / totalPlayers) * 100) : 50;

              // Growth (10%): New players in last 30 days
              const growthScore = Math.min(100, newLast30 * 20); // 5 new players = 100%

              const compositeScore = Math.round(
                  retentionScore * 0.30 +
                  rakeScore * 0.25 +
                  cashoutScore * 0.20 +
                  churnScore * 0.15 +
                  growthScore * 0.10
              );

              return res.status(200).json({
                  success: true,
                  score: {
                      composite: compositeScore,
                      grade: compositeScore >= 80 ? 'A' : compositeScore >= 60 ? 'B' : compositeScore >= 40 ? 'C' : compositeScore >= 20 ? 'D' : 'F',
                      breakdown: {
                          retention: { score: Math.round(retentionScore), weight: 30, detail: `${activeCount}/${totalPlayers} active` },
                          rakeGeneration: { score: Math.round(rakeScore), weight: 25, detail: `$${totalCommissions.toLocaleString()} / $5,000 target` },
                          cashoutVelocity: { score: Math.round(cashoutScore), weight: 20, detail: `${(cashouts || []).length} processed` },
                          churnRate: { score: Math.round(churnScore), weight: 15, detail: `${churnedCount} churned of ${totalPlayers}` },
                          growth: { score: Math.round(growthScore), weight: 10, detail: `${newLast30} new in 30d` },
                      },
                      totalPlayers,
                      activeCount,
                      atRiskCount,
                      churnedCount,
                  },
              });
          } catch (err) {
              return res.status(500).json({ error: 'Score failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      // ─── HIERARCHY_TREE: Recursive Agent Hierarchy ─────────────
      if (action === 'hierarchy_tree') {
          try {
              const { data: agents } = await getSupabase()
                  .from('agents')
                  .select('id, user_id, commission_rate, status, role, parent_agent_id, active_player_count, weekly_rake_generated')
                  .eq('club_id', clubId)
                  .limit(5000);

              const agentUserIds = (agents || []).map(a => a.user_id);
              const { data: profiles } = await getSupabase()
                  .from('profiles')
                  .select('id, display_name, username, avatar_url')
                  .in('id', agentUserIds);

              const nameMap = {};
              for (const p of (profiles || [])) nameMap[p.id] = { name: p.display_name || p.username || p.id.substring(0, 8), avatar: p.avatar_url };

              // Build tree structure
              const agentMap = new Map();
              const rootAgents = [];

              for (const a of (agents || [])) {
                  agentMap.set(a.id, {
                      id: a.id,
                      userId: a.user_id,
                      name: nameMap[a.user_id]?.name || a.user_id.substring(0, 8),
                      avatar: nameMap[a.user_id]?.avatar || null,
                      commissionRate: a.commission_rate,
                      status: a.status,
                      role: a.role,
                      playerCount: a.active_player_count || 0,
                      weeklyRake: a.weekly_rake_generated || 0,
                      parentAgentId: a.parent_agent_id,
                      children: [],
                  });
              }

              // Link children to parents
              for (const [id, node] of agentMap) {
                  if (node.parentAgentId && agentMap.has(node.parentAgentId)) {
                      agentMap.get(node.parentAgentId).children.push(node);
                  } else {
                      rootAgents.push(node);
                  }
              }

              return res.status(200).json({
                  success: true,
                  tree: rootAgents,
                  totalAgents: (agents || []).length,
                  activeAgents: (agents || []).filter(a => a.status === 'active').length,
              });
          } catch (err) {
              return res.status(500).json({ error: 'Hierarchy tree failed', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
          }
      }

      return res.status(400).json({ error: `Unknown action: ${action}` });

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
