import { ACADEMY_PAID_ELSEWHERE_REASONS } from './academyRewardCatalog.mjs';
import { COURSE2_BASE_HREF } from '../../content/academy/course2/course2Curriculum.mjs';

/** Where the Academy's Course 2 entry sends a learner, and what the button says. */
export function course2EntryAction({ graduated, summary }) {
  if (!graduated) return { href: '/hub/training/academy/exam/capstone', label: 'Graduate From Course 1 To Unlock' };
  if (summary?.finalPassed) return { href: COURSE2_BASE_HREF, label: 'Review Course 2' };
  const started = Number(summary?.completedLessonsCount || 0) > 0;
  return { href: summary?.next?.href || COURSE2_BASE_HREF, label: started ? 'Continue Course 2' : 'Start Course 2' };
}

/** The line a Course 2 result screen shows for one reward receipt from the server. */
export function course2RewardText(receipt) {
  if (!receipt) return '';
  if (receipt.diamondsAwarded > 0) return `+${receipt.diamondsAwarded} ${Number(receipt.diamondsAwarded) === 1 ? 'Diamond' : 'Diamonds'}: ${receipt.badgeName}`;
  if (ACADEMY_PAID_ELSEWHERE_REASONS.includes(receipt.awardReason)) return `${receipt.badgeName}: Already Paid`;
  return `${receipt.badgeName}: Diamonds Pending · Check Earn Diamonds As You Learn`;
}
