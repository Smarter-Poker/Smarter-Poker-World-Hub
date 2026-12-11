import { courseQuizRewardState } from './courseQuizReward.mjs';

// The Diamond reward beside a course quiz link: the amount before the first
// pass, "Earned" once the academy_course_complete milestone exists, and the
// amount with "Sign In To Earn" for a signed-out visitor.
export default function AcademyCourseQuizReward({ courseId, signedIn, milestones }) {
  const reward = courseQuizRewardState({ courseId, signedIn, milestones });
  return (
    <span data-course-quiz-reward={reward.state} role="group"
      aria-label={reward.state === 'earned' ? 'Course Quiz Diamonds Earned'
        : `Course Quiz Reward ${reward.label}${reward.note ? `, ${reward.note}` : ''}`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 13, fontWeight: 700,
        color: reward.state === 'earned' ? '#86daff' : '#dbe7f0' }}>
      <span style={{ padding: '2px 8px', borderRadius: 8, border: '1px solid #58758e', background: '#071523', whiteSpace: 'nowrap' }}>
        {reward.label}
      </span>
      {reward.note && <span style={{ color: '#bdd0e2', fontWeight: 600 }}>{reward.note}</span>}
    </span>
  );
}
