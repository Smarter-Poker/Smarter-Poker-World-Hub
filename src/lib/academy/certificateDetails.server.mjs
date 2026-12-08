export async function loadCertificateDetails(supabase, enrollment) {
  const [profileRes, capstoneRes, milestonesRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('username, display_name')
      .eq('id', enrollment.user_id)
      .maybeSingle(),
    supabase
      .from('academy_assessment_attempts')
      .select('score_pct')
      .eq('user_id', enrollment.user_id)
      .eq('assessment_type', 'capstone')
      .eq('passed', true)
      .order('score_pct', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('academy_milestones')
      .select('badge_slug')
      .eq('user_id', enrollment.user_id),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (capstoneRes.error) throw capstoneRes.error;
  if (milestonesRes.error) throw milestonesRes.error;

  const profile = profileRes.data || {};
  const displayName = profile.display_name || profile.username || 'Smarter.Poker Graduate';

  return {
    code: enrollment.certificate_code,
    recipientName: displayName,
    graduatedAt: enrollment.graduated_at,
    startedAt: enrollment.started_at,
    goalTrack: enrollment.goal_track,
    bestStreakDays: enrollment.best_streak_days || 0,
    capstoneScorePct: capstoneRes.data?.score_pct ?? null,
    badgesEarned: (milestonesRes.data || []).map((m) => m.badge_slug),
    issuer: 'Smarter.Poker Training Academy',
  };
}
