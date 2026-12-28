/**
 * AcademyDiamondRewardsCard.jsx
 * ===========================================================================
 * One place that tells a learner every Poker Academy Diamond reward, in
 * course order, and how many they have already earned. Amounts come from the
 * curriculum (which mirrors diamond_reward_catalog); earned totals come from
 * the server's academy_milestones rows. The server is the only payer.
 *
 * A reward refused at the daily wallet cap (or during an outage) stays
 * earned: the card shows what is waiting and a Collect button that asks the
 * server to pay it through the same once-only ledger reference.
 * ===========================================================================
 */

import React, { useState } from 'react';
import { Gem } from 'lucide-react';
import { authedFetch, getAuthUser } from '../../../lib/authUtils';
import { collectionMessage, unpaidAcademyRewards } from '../../../lib/academy/academyRewardCatalog.mjs';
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

export const ACADEMY_REWARDS_ENDPOINT = '/api/training/academy/rewards';

export default function AcademyDiamondRewardsCard({ milestones = [], signedIn = false, userId = null }) {
  const totals = academyDiamondRewardTotal();
  const [collection, setCollection] = useState(null);
  const [collecting, setCollecting] = useState(false);
  const earned = collection?.userId === userId ? collection.paidDiamonds : earnedAcademyDiamonds(milestones);
  const owed = collection?.userId === userId ? collection.owedDiamonds : unpaidAcademyRewards(milestones).diamonds;

  async function collect() {
    if (collecting || !userId) return;
    setCollecting(true);
    try {
      const response = await authedFetch(ACADEMY_REWARDS_ENDPOINT, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedUserId: userId }),
      });
      const body = await response.json().catch(() => null);
      // A reply for an account that is no longer signed in is never shown.
      if (getAuthUser()?.id !== userId || body?.userId !== userId) return;
      if (!response.ok || !body?.success) throw new Error('collect failed');
      setCollection({ ...body, message: collectionMessage(body) });
    } catch {
      if (getAuthUser()?.id === userId) setCollection((prev) => ({ ...(prev || {}), userId: prev?.userId ?? null, message: 'Your Diamonds Stay Earned. Try Collecting Again In A Moment.' }));
    } finally {
      setCollecting(false);
    }
  }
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
        Each Reward Pays Once. If Payment Is Pending, Use Collect My Diamonds When It Appears Here. Retakes Are Free.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {rows.map(row => (
          <li key={row.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, color: '#E2E8F0' }}>
            <span>{row.label}</span>
            <strong style={{ color: '#38BDF8', whiteSpace: 'nowrap' }}>{row.diamonds}</strong>
          </li>
        ))}
      </ul>
      {signedIn && userId && owed > 0 && (
        <div data-academy-diamonds-owed style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: '#BAE6FD' }}>{owed} {owed === 1 ? "Diamond Is" : "Diamonds Are"} Pending</span>
          <button type="button" className="sd-button sd-primary" onClick={collect} disabled={collecting} style={{ minHeight: 44 }}>
            {collecting ? 'Collecting' : 'Collect My Diamonds'}
          </button>
        </div>
      )}
      {collection?.message && (
        <p role="status" style={{ margin: 0, fontSize: 13, color: '#BAE6FD' }}>{collection.message}</p>
      )}
      {!signedIn && (
        <p style={{ margin: 0, fontSize: 12.5, color: '#94A3B8' }}>Sign In To Have Your Diamonds Paid To Your Wallet.</p>
      )}
    </section>
  );
}
