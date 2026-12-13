/**
 * AcademyCourseDeskExtras.jsx
 * ===========================================================================
 * Client-only code-split (#SmarterDesign) growth & training-bridge widgets
 * for AcademyCourseDesk and the Chapters view, loaded via `next/dynamic(...,
 * { ssr: false })` so first-load JS on /hub/training/academy and
 * /hub/poker-academy stays strictly within the 420 KB budget.
 *
 * Sections:
 *   - "growth":        Guest Lesson 1 carryover claim effect, honest pending
 *                      reward hook banner, and mid-course fast-track offer.
 *   - "bridge":        Active chapter Training drill + Felt Lab pack strip.
 *   - "chapter-drill": Compact "Drill This Spot In Training" CTA button.
 * ===========================================================================
 */

import { reviewedGameId } from '../../../lib/training/trainingReviewCoverage.mjs';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getAccessToken } from '../../../lib/authUtils';
import {
  claimGuestCompletedLessons,
  collectGuestCompletedLessons,
  guestPendingRewardSummary,
} from '../../../lib/academy/guestCarryover.mjs';
import {
  FAST_TRACK_OFFER_COPY,
  dismissFastTrackOffer,
  isFastTrackDismissed,
  shouldOfferFastTrack,
} from '../../../lib/academy/fastTrackOffer.mjs';
import { getTrainingBridgeForPhase } from '../../../lib/academy/trainingBridge.mjs';
import styles from './AcademyCourseDeskExtras.module.css';

export default function AcademyCourseDeskExtras({
  section = 'growth',
  signedIn = false,
  loading = false,
  unknownProgress = false,
  courseTransferPending = false,
  userId = null,
  accessToken = null,
  completedLessonIds = [],
  quizScores = {},
  graduated = false,
  placementCompleted = false,
  onGuestCarryoverClaimed = null,
  currentPhase = 'phase-1',
}) {
  const [guestPendingBanner, setGuestPendingBanner] = useState(null);
  const [guestClaimMessage, setGuestClaimMessage] = useState('');
  const [fastTrackDismissed, setFastTrackDismissed] = useState(true);
  const carryoverClaimedRef = useRef(onGuestCarryoverClaimed);
  carryoverClaimedRef.current = onGuestCarryoverClaimed;

  useEffect(() => {
    if (section !== 'growth') return undefined;
    if (signedIn) {
      setGuestPendingBanner(null);
      return undefined;
    }
    const syncGuestReceipts = () => {
      const receipts = collectGuestCompletedLessons();
      setGuestPendingBanner(guestPendingRewardSummary(receipts));
    };
    syncGuestReceipts();
    window.addEventListener('storage', syncGuestReceipts);
    return () => window.removeEventListener('storage', syncGuestReceipts);
  }, [section, signedIn]);

  useEffect(() => {
    if (section !== 'growth') return undefined;
    // Wait until the initial Academy progress load + syncGuestProgressToAccount
    // finishes so we never race duplicate claim-preview writes on mount.
    if (!signedIn || loading || courseTransferPending) return undefined;
    const receipts = collectGuestCompletedLessons();
    if (receipts.length === 0) return undefined;
    const doneSet = new Set(Array.isArray(completedLessonIds) ? completedLessonIds : []);
    if (receipts.every((r) => doneSet.has(r.lessonId))) return undefined;
    const token =
      typeof accessToken === 'string' && accessToken.trim()
        ? accessToken.trim()
        : typeof getAccessToken === 'function'
          ? getAccessToken()
          : '';
    if (!token) return undefined;
    let live = true;
    void claimGuestCompletedLessons({
      accessToken: token,
      expectedUserId: userId,
      completedLessonIds,
    }).then((result) => {
      if (!live || result.claimedCount <= 0) return;
      setGuestClaimMessage(
        result.claimedCount === 1
          ? 'Saved Your Completed Preview Lesson To Your Account.'
          : `Saved ${result.claimedCount} Completed Preview Lessons To Your Account.`
      );
      carryoverClaimedRef.current?.(result);
    });
    return () => {
      live = false;
    };
  }, [section, signedIn, loading, courseTransferPending, accessToken, userId, completedLessonIds]);

  useEffect(() => {
    if (section !== 'growth') return;
    if (!signedIn) {
      setFastTrackDismissed(true);
      return;
    }
    setFastTrackDismissed(isFastTrackDismissed(userId));
  }, [section, signedIn, userId]);

  if (section === 'chapter-drill') {
    const bridge = getTrainingBridgeForPhase(currentPhase);
    if (!reviewedGameId(bridge.gameId)) return null;
    return (
      <Link href={bridge.drillHref} prefetch={false} className="sd-button" data-academy-chapter-drill={currentPhase}>
        {bridge.drillLabel}
      </Link>
    );
  }

  if (section === 'bridge') {
    const bridge = getTrainingBridgeForPhase(currentPhase);
    const playable = reviewedGameId(bridge.gameId);
    const phaseNumber = Number(/^phase-([1-5])$/.exec(String(currentPhase || ''))?.[1] || 1);
    return (
      <div className={styles.chapterBridge} data-academy-chapter-bridge={currentPhase}>
        <div className={styles.chapterBridgeText}>
          <span className={styles.chapterBridgeKicker}>Chapter {phaseNumber} Training Match</span>
          <strong>{playable ? bridge.gameName : bridge.packLabel}</strong>
        </div>
        <div className={styles.chapterBridgeActions}>
          {playable && <Link href={bridge.drillHref} prefetch={false} className="sd-button">
            {bridge.drillLabel} <ArrowRight size={16} aria-hidden="true" />
          </Link>}
          <Link href={bridge.feltLabHref} prefetch={false} className="sd-button">
            Felt Lab: {bridge.packLabel}
          </Link>
        </div>
      </div>
    );
  }

  const showFastTrack =
    signedIn &&
    !unknownProgress &&
    shouldOfferFastTrack({
      completedLessonIds,
      quizScores,
      graduated,
      placementCompleted,
      dismissed: fastTrackDismissed,
    });

  const handleDismissFastTrack = () => {
    dismissFastTrackOffer(userId);
    setFastTrackDismissed(true);
  };

  if (!guestPendingBanner && !guestClaimMessage && !showFastTrack) return null;

  return (
    <>
      {!signedIn && guestPendingBanner && (
        <div className={styles.carryoverBanner} role="status" data-academy-guest-carryover-banner="">
          <div className={styles.carryoverCopy}>
            <p className={styles.carryoverTitle}>{guestPendingBanner.headline}</p>
            <p className={styles.carryoverDetail}>{guestPendingBanner.detail}</p>
          </div>
          <div className={styles.carryoverActions}>
            <Link href={guestPendingBanner.ctaHref} prefetch={false} className="sd-button sd-primary">
              {guestPendingBanner.ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href={guestPendingBanner.loginHref} prefetch={false} className="sd-button">
              {guestPendingBanner.loginLabel}
            </Link>
          </div>
        </div>
      )}

      {signedIn && guestClaimMessage && (
        <p className={styles.carryoverSaved} role="status" data-academy-guest-carryover-claimed="">
          {guestClaimMessage}
        </p>
      )}

      {showFastTrack && (
        <section className={`sd-panel ${styles.fastTrack}`} aria-labelledby="academy-fast-track-title" data-academy-fast-track-offer="">
          <div className={styles.kicker}>{FAST_TRACK_OFFER_COPY.kicker}</div>
          <h2 id="academy-fast-track-title" className={styles.fastTrackTitle}>{FAST_TRACK_OFFER_COPY.title}</h2>
          <p className={styles.location}>{FAST_TRACK_OFFER_COPY.detail}</p>
          <div className={styles.fastTrackActions}>
            <Link href={FAST_TRACK_OFFER_COPY.ctaHref} prefetch={false} className="sd-button sd-primary">
              {FAST_TRACK_OFFER_COPY.ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <button type="button" className="sd-button" onClick={handleDismissFastTrack}>
              {FAST_TRACK_OFFER_COPY.dismissLabel}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
