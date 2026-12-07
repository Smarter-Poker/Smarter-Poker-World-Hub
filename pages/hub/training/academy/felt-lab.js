/**
 * ZERO-TO-HERO POKER ACADEMY - THE FELT LAB (1:1 CLUB ARENA PRACTICE TABLE)
 * ===========================================================================
 * Route: /hub/training/academy/felt-lab
 *
 * Playable 6-Max NLHE beginner-to-winning practice table against 4 named AI
 * archetypes with Phase 1-5 progressive Training Wheels overlays, Tier 6
 * Endless Arena procedural 6-Max mode, server-persisted mastery strip,
 * Pocket Cheat Sheet, and 120-Term Lingo Vault.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { FOUNDATION_DRILLS } from '../../../../src/lib/academy/foundationPractice.mjs';
import { FIRST_TABLE_HOME, firstTableLessonHref } from '../../../../src/lib/academy/firstTablePath.mjs';
import { useRouter } from 'next/router';
import styles from '../../../../src/components/training/academy/AcademyActivities.module.css';
import AcademyCourseNav from '../../../../src/components/training/academy/AcademyCourseNav';
import BankrollImageHeader from '../../../../src/components/bankroll/BankrollImageHeader';
import AcademySpotReport from '../../../../src/components/training/academy/AcademySpotReport';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import { authedFetch, getAccessToken } from '../../../../src/lib/authUtils';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import { useClubArenaTableTheme } from '../../../../src/lib/academy/useClubArenaTableTheme';
import {
  ARENA_BACKGROUND_SIZE,
  ARENA_BACKGROUND_REPEAT,
  ARENA_BACKDROP_COLOR,
} from '../../../../src/lib/clubArenaTheme';
import LabDispatcher from '../../../../src/components/training/academy/labs/LabDispatcher';

const FoundationPractice = dynamic(() => import('../../../../src/components/training/academy/labs/AcademyFoundationPractice'));

const CheatSheetDrawer = dynamic(
  () => import('../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const LingoEncyclopediaModal = dynamic(
  () => import('../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);

export default function FeltLabPage({ feltLabJsonLd = [], feltLabOgImage = '/cards/poker-academy.webp' }) {
  const router = useRouter();
  const arenaTheme = useClubArenaTableTheme('NLH');
  const guided = typeof router.query.drill === 'string' && Object.hasOwn(FOUNDATION_DRILLS, router.query.drill);
  const freePractice = router.query.mode === 'free';
  const initialTier = freePractice ? 6 : Math.min(6, Math.max(1, Math.trunc(Number(router.query.tier)) || 1));
  // Deep links: ?pack=<nine-max|multiway|plo|bubble|live-rules> opens a practice pack and
  // ?spot=<lessonId> opens the pack hand that matches a lesson. The table
  // validates both and keeps Guided Hands for anything it does not recognize.
  const packId = typeof router.query.pack === 'string' ? router.query.pack : null;
  const spotId = typeof router.query.spot === 'string' ? router.query.spot : null;
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const [clearedTiers, setClearedTiers] = useState([]);
  const [isChampion, setIsChampion] = useState(false);
  const [masteryStatus, setMasteryStatus] = useState('loading');

  const loadMastery = useCallback(() => {
    if (!getAccessToken()) {
      setMasteryStatus('guest');
      return;
    }
    setMasteryStatus('loading');
    authedFetch('/api/training/academy/progress')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.success) {
          setMasteryStatus('error');
          return;
        }
        setMasteryStatus('ready');
        setClearedTiers(
          Array.isArray(data.labSummary?.feltLabTiersCleared)
            ? data.labSummary.feltLabTiersCleared
            : []
        );
        setIsChampion(Boolean(data.labSummary?.feltLabChampion));
      })
      .catch(() => setMasteryStatus('error'));
  }, []);

  useEffect(() => {
    loadMastery();
  }, [loadMastery]);

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title="The Felt Lab: Free Playable 6-Max Poker Practice Table"
        description="Play Guided 6-Max Texas Hold'em Hands Free In Smarter.Poker Academy's Felt Lab: Step-By-Step Coaching Overlays, AI Archetypes & 5 Live Practice Packs."
        canonical="/hub/training/academy/felt-lab"
        ogImage={feltLabOgImage}
        jsonLd={feltLabJsonLd}
      />

      <div
        style={{
          minHeight: '100vh',
          background: arenaTheme?.backgroundLayers || ARENA_BACKDROP_COLOR,
          backgroundColor: ARENA_BACKDROP_COLOR,
          backgroundSize: ARENA_BACKGROUND_SIZE,
          backgroundRepeat: ARENA_BACKGROUND_REPEAT,
        }}
      >
        <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
          <main
            id="main"
            data-training-authority={ACADEMY_PROVENANCE.authority}
            className={`smarterdesign ${styles.page}`}
            style={{ paddingBottom: 'max(80px, env(safe-area-inset-bottom))' }}
          >
            <AcademyCourseNav current="practice" compact />
            <BankrollImageHeader
              art="training-hand-lab"
              title="Practice Table"
              parent="Poker Academy"
              helpContent={<><p>Look At Your Two Private Cards. When It Is Your Turn, Choose An Action Below The Table. After Each Choice, The Coach Explains What Happened. Every Chip Here Is For Practice.</p><AcademySpotReport label="Practice Table" includeLab /></>}
            />
            {guided ? <FoundationPractice /> : <>
              <div className={styles.practiceEntries}>
                {freePractice && <p><strong>Free Practice</strong> · Play At Your Own Pace With Practice Chips.</p>}
                <details className={`guided-practice-option sd-panel ${styles.guided}`}>
                  <summary>Want A Guided Hand? <span>Optional Step-By-Step Practice</span></summary>
                  <p>Choose A Sample Hand And Get A Coach Explanation After Each Decision.</p>
                  <Link className="sd-button" href={{ pathname: '/hub/training/academy/felt-lab',
                    query: { drill: 'showdown', ...(router.query.path === 'first-table' ? { path: 'first-table', lesson: router.query.lesson || 'lesson-1-2-3' } : {}) } }}>
                    Start Guided Practice
                  </Link>
                </details>
                {router.query.path === 'first-table' && <>
                  <Link className="sd-button" href={firstTableLessonHref(router.query.lesson || 'lesson-1-2-3')}>Back To My Lesson</Link>
                  <Link className="sd-button" href={FIRST_TABLE_HOME}>My First Table Path</Link>
                </>}
              </div>
              {router.isReady ? (
                <LabDispatcher labId="felt-lab" phaseNumber={initialTier} packId={packId} spotId={spotId} onComplete={loadMastery} />
              ) : (
                <div role="status" className={`sd-panel ${styles.status}`}>
                  Loading Practice Table…
                </div>
              )}
            </>}
            <details className={`sd-panel ${styles.reference}`}>
              <summary style={{ cursor: 'pointer', minHeight: 44, alignContent: 'center', fontWeight: 750 }}>Practice Progress And Reference</summary>
              <p>Score At Least 80% In The Ten-Hand Graduation Match To Earn The Felt Lab Champion Badge.</p>
              {masteryStatus === 'guest' && <p>Sign In To Save Practice Levels To Your Account.</p>}
              {masteryStatus === 'loading' && <p role="status">Loading Saved Progress…</p>}
              {masteryStatus === 'error' && <p role="status">Saved Progress Is Unavailable. <button type="button" className="sd-button" onClick={loadMastery}>Try Again</button></p>}
              {masteryStatus === 'ready' && isChampion && <p><strong>Felt Lab Champion</strong></p>}
              <ul className={styles.levels} aria-label="Level progress">
                {[1, 2, 3, 4, 5].map((level) => (
                  <li key={level} className="sd-metric">
                    <strong>Tier {level}</strong>{clearedTiers.includes(level) && <small>Cleared</small>}
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="sd-button" onClick={() => setLingoOpen(true)}>Poker Dictionary</button>
                <button type="button" className="sd-button" onClick={() => setCheatSheetOpen(true)}>Pocket Cheat Sheet</button>
              </div>
            </details>
          </main>
        </HubPageShell>
      </div>

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
    </PageTransition>
  );
}

export async function getServerSideProps({ res }) {
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400');
    res.setHeader('Vary', 'Accept');
  }
  const { POKER_ACADEMY_FELT_LAB_OG_IMAGE, buildFeltLabJsonLd } = await import(
    '../../../../src/lib/seo/pokerAcademySeo.mjs'
  );
  return {
    props: {
      feltLabOgImage: POKER_ACADEMY_FELT_LAB_OG_IMAGE,
      feltLabJsonLd: buildFeltLabJsonLd(),
    },
  };
}
