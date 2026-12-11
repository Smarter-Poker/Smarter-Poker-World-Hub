/**
 * POKER ACADEMY: PUBLIC SHARED COURSE 1 CERTIFICATE
 * ===========================================================================
 * Route: /hub/training/academy/certificate/[token]
 *
 * The page a graduate shares. Server-rendered so link previews read the
 * Open Graph title and image (/api/og/academy-certificate?share=<token>).
 * It shows only what the graduate chose for this link: their display name
 * or none, plus the graduation date and the public counts. Never the
 * certificate code, the profile name or the account. The token is opaque and
 * cannot be guessed (src/lib/academy/certificateShare.server.mjs); the record
 * behind it is re-read on every view. Not indexed by search engines.
 * ===========================================================================
 */

import Link from 'next/link';
import { Award } from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../../../src/components/training/academy/AcademyShellHeader';
import activity from '../../../../../src/components/training/academy/AcademyActivities.module.css';
import styles from '../../../../../src/components/training/academy/AcademyCertificateShare.module.css';

export async function getServerSideProps({ params, res }) {
  const token = typeof params?.token === 'string' ? params.token : '';
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  const { SHARE_TOKEN_RE, loadSharedCertificate } = await import('../../../../../src/lib/academy/certificateShare.server.mjs');
  if (!SHARE_TOKEN_RE.test(token)) return { notFound: true };
  try {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { props: { token, view: null } };
    const { createClient } = await import('../../../../../src/lib/supabaseServerClient');
    const { loadCertificateDetails } = await import('../../../../../src/lib/academy/certificateDetails.server.mjs');
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const view = await loadSharedCertificate(supabase, token, { loadDetails: loadCertificateDetails });
    if (!view) return { notFound: true };
    return { props: { token, view } };
  } catch {
    return { props: { token, view: null } };
  }
}

function dateLabel(iso) {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

export default function SharedAcademyCertificate({ token, view }) {
  const name = view?.displayName || null;
  const graduated = dateLabel(view?.graduatedAt);
  const title = name ? `${name} Graduated From The Smarter.Poker Poker Academy` : 'A Smarter.Poker Poker Academy Graduate';
  const stats = view ? [
    { label: 'Capstone Score', value: view.capstoneScorePct != null ? `${view.capstoneScorePct}%` : 'Passed' },
    { label: 'Courses Passed', value: String(view.coursesPassedCount) },
    { label: 'Perfect Exams', value: String(view.perfectExamCount) },
    { label: 'Academy Diamonds', value: String(view.academyDiamondsEarned) },
  ] : [];
  return (
    <>
      <SEOHead
        title={`${title} - Smarter.Poker`}
        description="A Verified Certificate Of Completion For Course 1 Of The Free Smarter.Poker Zero-To-Hero Poker Academy."
        canonical={`/hub/training/academy/certificate/${token}`}
        ogImage={`/api/og/academy-certificate?share=${encodeURIComponent(token)}`}
        noindex
      />
      <HubPageShell className="training" maxWidth={920} header={<UniversalHeader />}>
        <main id="main" className={`smarterdesign ${activity.page}`} data-certificate-share="">
          <AcademyShellHeader activeTab="study" pageTitle="Graduate Certificate" helpContent={<p>A Certificate Of Completion Shared By A Poker Academy Graduate. Smarter.Poker Checks The Record Each Time This Page Opens.</p>} />
          {view ? (
            <article className={styles.diploma} aria-labelledby="certificate-title">
              <span className={styles.seal} aria-hidden="true"><Award size={34} /></span>
              <p className={styles.kicker}>Smarter.Poker Zero-To-Hero Poker Academy</p>
              <h1 id="certificate-title" className={styles.title}>Certificate Of Completion</h1>
              <p className={styles.certifies}>This Certifies That</p>
              <p className={styles.name} data-user-content="true">{name || 'A Smarter.Poker Graduate'}</p>
              <p className={styles.course}>Completed Course 1, All Five Chapters, And Passed The Graduation Capstone{graduated ? ` On ${graduated}` : ''}.</p>
              <dl className={styles.stats}>
                {stats.map((stat) => (
                  <div key={stat.label} className={styles.stat}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
                ))}
              </dl>
              <p className={styles.issued}>Issued And Verified By Smarter.Poker.</p>
            </article>
          ) : (
            <section className={`sd-panel ${styles.missing}`} role="status">
              <h1 className={styles.title}>Certificate Unavailable</h1>
              <p>The Certificate Could Not Be Checked Right Now. Please Try Again In A Moment.</p>
            </section>
          )}
          <section className={`sd-panel ${styles.cta}`} aria-label="Start The Poker Academy">
            <p>Learn Poker From Your First Hand, One Short Lesson At A Time.</p>
            <Link href="/hub/training/academy" prefetch={false} className="sd-button sd-primary">Start The Free Poker Academy</Link>
          </section>
        </main>
      </HubPageShell>
    </>
  );
}
