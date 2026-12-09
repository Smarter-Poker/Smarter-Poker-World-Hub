/**
 * AcademyDiamondRewardsCard.jsx
 * ===========================================================================
 * One place that tells a learner every Poker Academy Diamond reward, in
 * course order, and how many they have already earned. Amounts come from the
 * curriculum (which mirrors diamond_reward_catalog); earned totals come from
 * the server's academy_milestones rows. The server is the only payer.
 * ===========================================================================
 */

import React from 'react';
import { Gem } from 'lucide-react';
import {
  ACADEMY_BONUS_REWARDS,
  ACADEMY_PHASES,
  CAPSTONE_EXAM,
  academyDiamondRewardTotal,
} from '../../../content/academy/curriculum';

import { summarizeAcademyMilestones } from '../../../lib/academy/certificateStats.mjs';

export function earnedAcademyDiamonds(milestones) {
  return summarizeAcademyMilestones(milestones).academyDiamondsEarned;
}

export default function AcademyDiamondRewardsCard({ milestones = [], signedIn = false }) {
  const totals = academyDiamondRewardTotal();
  const earned = earnedAcademyDiamonds(milestones);
  const courseCount = ACADEMY_PHASES.reduce((sum, phase) => sum + phase.courses.length, 0);
  const rows = [
    { label: `Pass Each Course Quiz (${courseCount} Courses)`, diamonds: `${ACADEMY_BONUS_REWARDS.courseComplete.diamonds} Each` },
    ...ACADEMY_PHASES.map(phase => ({ label: `Pass The Phase ${phase.number} Exam`, diamonds: `${phase.rewardDiamonds}` })),
    { label: 'Perfect Score On Any Phase Exam Or The Capstone', diamonds: `${ACADEMY_BONUS_REWARDS.perfectExam.diamonds} Each` },
    { label: 'Pass A Felt Lab Champion Run', diamonds: `${ACADEMY_BONUS_REWARDS.feltLabChampion.diamonds}` },
    { label: 'Graduate By Passing The Day 30 Capstone', diamonds: `${CAPSTONE_EXAM.rewardDiamonds}` },
  ];

  return (
    <section
      aria-labelledby="academy-diamond-rewards-h"
      data-academy-diamond-rewards
      style={{
        padding: 18,
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.85)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        display: 'grid',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2 id="academy-diamond-rewards-h" style={{ margin: 0, fontSize: 17, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Gem size={16} color="#38BDF8" aria-hidden="true" />
          <span>Earn Diamonds As You Learn</span>
        </h2>
        {signedIn && (
          <span data-academy-diamonds-earned style={{ fontSize: 13, fontWeight: 800, color: '#BAE6FD' }}>
            {earned} Of {totals.total} Earned
          </span>
        )}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
        Every Reward Is Paid Once, By The Server, The First Time You Earn It. Retakes Never Cost You Anything.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {rows.map(row => (
          <li key={row.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: '#E2E8F0' }}>
            <span>{row.label}</span>
            <strong style={{ color: '#38BDF8', whiteSpace: 'nowrap' }}>{row.diamonds}</strong>
          </li>
        ))}
      </ul>
      {!signedIn && (
        <p style={{ margin: 0, fontSize: 12.5, color: '#94A3B8' }}>Sign In To Have Your Diamonds Paid To Your Wallet.</p>
      )}
    </section>
  );
}
