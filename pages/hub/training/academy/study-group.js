/**
 * ZERO-TO-HERO POKER ACADEMY - STUDY GROUPS
 * ===========================================================================
 * Route: /hub/training/academy/study-group        (optionally ?code=ABCD2345)
 *
 * A learner starts a small private study group, shares its code or link,
 * joins a friend's group, and sees each member's lessons toward the group's
 * goal. An invite link opens this page with the code filled in; joining still
 * takes one press, and a guest is asked to sign in first.
 *
 * The page is a shell: AcademyStudyGroupBoard does the work through
 * /api/training/academy/study-groups. It is private to its members, so search
 * engines are asked not to index it.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../../src/components/training/academy/AcademyShellHeader';
import AcademyStudyGroupBoard from '../../../../src/components/training/academy/AcademyStudyGroupBoard';
import { ACADEMY_PROVENANCE } from '../../../../src/content/academy/curriculum';
import styles from '../../../../src/components/training/academy/AcademyActivities.module.css';

export default function AcademyStudyGroupPage() {
  const router = useRouter();
  const inviteCode = router.isReady && typeof router.query.code === 'string' ? router.query.code : '';
  return (
    <>
      <SEOHead
        title="Study Groups | Poker Academy"
        description="Start A Private Poker Academy Study Group, Share Its Code With Friends, And Watch Your Lessons Add Up Toward One Goal Together."
        canonical="/hub/training/academy/study-group"
        noindex
      />
      <HubPageShell className="training" maxWidth={820} header={<UniversalHeader />}>
        <main id="main" className={`smarterdesign ${styles.page}`} data-academy-study-group-page=""
          data-training-authority={ACADEMY_PROVENANCE.authority}>
          <div className="sd-back-row">
            <Link href="/hub/poker-academy" className="sd-button">Back To Poker Academy</Link>
          </div>
          <AcademyShellHeader activeTab="home" pageTitle="Study Groups"
            helpContent={<p>A Study Group Is A Private Group Of Up To 8 Friends. Start One, Share Its Code, And See How Many Lessons Each Of You Has Finished. Your Friends See Only Your Player Name And Your Lesson Count.</p>}
          />
          <h1 className="sd-section-title" style={{ margin: 0 }}>Study Groups</h1>
          <AcademyStudyGroupBoard inviteCode={inviteCode} />
        </main>
      </HubPageShell>
    </>
  );
}
