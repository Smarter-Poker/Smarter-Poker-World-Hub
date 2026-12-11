import { isCourseOneMilestone } from '../../content/academy/curriculum.js';
import { summarizeAcademyMilestones } from './certificateStats.mjs';

/** Most milestone rows read for one graduate (an Academy holds well under 100). */
export const CERTIFICATE_MILESTONE_READ_LIMIT = 500;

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
      .select('milestone_key, badge_slug, diamonds_awarded')
      .eq('user_id', enrollment.user_id)
      .order('awarded_at', { ascending: true })
      .limit(CERTIFICATE_MILESTONE_READ_LIMIT),
  ]);

  if (profileRes.error) throw profileRes.error;
  if (capstoneRes.error) throw capstoneRes.error;
  if (milestonesRes.error) throw milestonesRes.error;

  const profile = profileRes.data || {};
  const milestoneRows = (milestonesRes.data || []).filter(isCourseOneMilestone);
  // Public counts only: never the keys, dates or reasons themselves.
  const stats = summarizeAcademyMilestones(milestoneRows);
  const displayName = profile.display_name || profile.username || 'Smarter.Poker Graduate';

  return {
    code: enrollment.certificate_code,
    recipientName: displayName,
    graduatedAt: enrollment.graduated_at,
    startedAt: enrollment.started_at,
    goalTrack: enrollment.goal_track,
    bestStreakDays: enrollment.best_streak_days || 0,
    capstoneScorePct: capstoneRes.data?.score_pct ?? null,
    badgesEarned: milestoneRows.map((m) => m.badge_slug),
    perfectExamCount: stats.perfectExamCount,
    coursesPassedCount: stats.coursesPassedCount,
    academyDiamondsEarned: stats.academyDiamondsEarned,
    issuer: 'Smarter.Poker Training Academy',
  };
}
