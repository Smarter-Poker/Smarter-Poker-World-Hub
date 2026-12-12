/**
 * ZERO-TO-HERO POKER ACADEMY - PUBLIC CERTIFICATE VERIFICATION PAGE
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/verify/[code]
 *
 * Performs server-side verification in getServerSideProps so social crawlers
 * receive the authentic graduate name, track, and date inside the dynamic
 * /api/og/academy-certificate OpenGraph image meta tag, with client hydration
 * fallback via GET /api/training/academy/certificate?code=<code_param>.
 *
 * The certificate shows the capstone score, perfect exams, courses passed and
 * Academy Diamonds earned, all read on the server (certificateDetails.server),
 * and nothing private beyond them. Sharing is one tap: Web Share API with a
 * copy-link backup.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  Copy,
  Download,
  ExternalLink,
  GraduationCap,
  Loader2,
  Printer,
  Share2,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import styles from '../../../../../src/components/training/academy/AcademyActivities.module.css';
import AcademyShellHeader from '../../../../../src/components/training/academy/AcademyShellHeader';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import { authedFetch } from '../../../../../src/lib/authUtils.js';
import { loadCertificateDetails } from '../../../../../src/lib/academy/certificateDetails.server.mjs';
import { copyAcademyText, shareOrCopy } from '../../../../../src/lib/academy/shareUtils';
import { certificateAchievementLine } from '../../../../../src/lib/academy/certificateStats.mjs';
import GraduationCertificateCard from '../../../../../src/components/training/academy/GraduationCertificateCard';

const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/i;
// The static page wrapper matches PageTransition disableInitialAnimation
// without shipping unused framer-motion JS in the verification bundle.
const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };

export async function getServerSideProps(context) {
  const rawCode = typeof context.params?.code === 'string' ? context.params.code.trim().toUpperCase() : '';
  if (!rawCode || !CODE_RE.test(rawCode)) {
    return {
      props: {
        initialCode: rawCode,
        initialCertificate: null,
        initialError: rawCode ? 'Invalid Certificate Code Format.' : null,
        ssrChecked: Boolean(rawCode),
      },
    };
  }

  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return {
        props: {
          initialCode: rawCode,
          initialCertificate: null,
          initialError: null,
          ssrChecked: false,
        },
      };
    }

    const { createClient } = await import('../../../../../src/lib/supabaseServerClient');
    const supabase = createClient(supabaseUrl, serviceKey);
    const { data: enrollment, error } = await supabase
      .from('academy_enrollments')
      .select('user_id, graduated_at, certificate_code, goal_track, best_streak_days, started_at')
      .eq('certificate_code', rawCode)
      .not('graduated_at', 'is', null)
      .maybeSingle();

    if (error || !enrollment) {
      return {
        props: {
          initialCode: rawCode,
          initialCertificate: null,
          initialError: error ? null : 'No Verified Graduation Certificate Found.',
          ssrChecked: !error,
        },
      };
    }

    const initialCertificate = await loadCertificateDetails(supabase, enrollment);
    return {
      props: {
        initialCode: rawCode,
        initialCertificate,
        initialError: null,
        ssrChecked: true,
      },
    };
  } catch {
    return {
      props: {
        initialCode: rawCode,
        initialCertificate: null,
        initialError: null,
        ssrChecked: false,
      },
    };
  }
}

export default function VerifyAcademyCertificatePage({
  initialCode = '',
  initialCertificate = null,
  initialError = null,
  ssrChecked = false,
}) {
  const router = useRouter();
  const routeCode =
    typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const code = routeCode || initialCode;

  const [loading, setLoading] = useState(!ssrChecked);
  const [certificate, setCertificate] = useState(initialCertificate);
  const [error, setError] = useState(initialError);
  const [retryable, setRetryable] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [copyError, setCopyError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [sharedDiploma, setSharedDiploma] = useState(false);
  const [shareMethod, setShareMethod] = useState('clipboard');

  // Sync SSR props cleanly on client-side navigation between /verify/CODE1 and /verify/CODE2
  useEffect(() => {
    setCertificate(initialCertificate);
    setError(initialError);
    setLoading(!ssrChecked);
    setCopiedLink(false);
    setSharedDiploma(false);
    setRetryable(false);
    setCopyError('');
  }, [initialCode, router.query.code, initialCertificate, initialError, ssrChecked]);

  useEffect(() => {
    if (ssrChecked || !router.isReady || !code) return;
    let active = true;
    setLoading(true);
    setError(null);
    setRetryable(false);
    authedFetch(`/api/training/academy/certificate?code=${encodeURIComponent(code)}`, { anonymous: true })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (res.ok && data?.verified && data.certificate?.code === code) {
          setCertificate(data.certificate);
        } else if (res.status === 400 || res.status === 404) {
          setError(data?.error || 'Certificate Could Not Be Verified.');
        } else {
          setError('Please Try Again To Verify This Certificate.');
          setRetryable(true);
        }
      })
      .catch(() => {
        if (active) {
          setError('Please Try Again To Verify This Certificate.');
          setRetryable(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ssrChecked, router.isReady, code, lookupAttempt]);

  const recipientName = certificate?.recipientName || 'Smarter.Poker Graduate';
  const parsedGradDate = certificate?.graduatedAt ? new Date(certificate.graduatedAt) : null;
  const isValidGradDate = Boolean(parsedGradDate && !Number.isNaN(parsedGradDate.getTime()));
  const issuedDate = isValidGradDate ? parsedGradDate.toISOString().slice(0, 10) : '';
  const diplomaTrack =
    certificate?.track ||
    (certificate?.goalTrack ? certificate.goalTrack.replace(/_/g, ' ') : '') ||
    'Zero-To-Hero Poker Academy';
  const diplomaScore =
    certificate?.capstoneScorePct ?? certificate?.scorePct ?? null;

  const ogParams = new URLSearchParams();
  if (code) ogParams.set('code', code);
  if (certificate?.recipientName) ogParams.set('name', certificate.recipientName);
  if (issuedDate) ogParams.set('date', issuedDate);
  if (diplomaTrack) ogParams.set('track', diplomaTrack);
  if (diplomaScore != null && Number.isFinite(Number(diplomaScore))) {
    ogParams.set('score', String(Math.round(Number(diplomaScore))));
  }
  const ogImageUrl = `/api/og/academy-certificate?${ogParams.toString()}`;

  const canonicalVerifyUrl = `https://smarter.poker/hub/training/academy/verify/${code}`;
  const downloadScoreParam =
    diplomaScore != null && Number.isFinite(Number(diplomaScore))
      ? `&score=${encodeURIComponent(Math.round(Number(diplomaScore)))}`
      : '';
  const downloadDiplomaUrl = `/api/og/academy-certificate?code=${encodeURIComponent(code)}&name=${encodeURIComponent(recipientName)}&date=${encodeURIComponent(issuedDate)}&track=${encodeURIComponent(diplomaTrack)}${downloadScoreParam}`;
  const achievementLine = certificate ? certificateAchievementLine(certificate) : '';
  const shareText = achievementLine
    ? `I just graduated from the Smarter.Poker Zero-to-Hero Poker Academy: ${achievementLine}. Free play-credit poker education:`
    : `I just graduated from the Smarter.Poker Zero-to-Hero Poker Academy! 100 interactive poker lessons, 10 Felt Labs, and a verified Day 30 Capstone diploma. Free play-credit poker education:`;
  const shareToXUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(canonicalVerifyUrl)}`;
  const linkedInDateSuffix = isValidGradDate
    ? `&issueYear=${parsedGradDate.getUTCFullYear()}&issueMonth=${parsedGradDate.getUTCMonth() + 1}`
    : '';
  const linkedInUrl = `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=Smarter.Poker+Zero-to-Hero+Poker+Academy+Graduate&organizationName=Smarter.Poker&certUrl=${encodeURIComponent(canonicalVerifyUrl)}&certId=${encodeURIComponent(code)}${linkedInDateSuffix}`;

  async function handleShareVerifiedDiploma() {
    if (typeof window === 'undefined') return;
    const result = await shareOrCopy({
      title: `Verified Zero-To-Hero Poker Academy Diploma (${code})`,
      text: shareText,
      url: canonicalVerifyUrl,
    });
    if (result?.cancelled) {
      return;
    }
    if (result?.ok) {
      setShareMethod(result.method || 'clipboard');
      setSharedDiploma(true);
      window.setTimeout(() => setSharedDiploma(false), 2400);
    }
  }

  async function handleCopyVerificationLink() {
    if (typeof window === 'undefined') return;
    setCopyError('');
    const result = await copyAcademyText(canonicalVerifyUrl);
    if (result?.ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } else {
      setCopiedLink(false);
      setCopyError('Select And Copy The Verification Link Below.');
    }
  }

  function handlePrintDiploma() {
    try {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      }
    } catch {
      // Ignore print errors in restricted environments
    }
  }

  return (
    <div style={STATIC_PAGE_STYLE}>
      <SEOHead
        title={`Verify Certificate ${code || ''} - Smarter.Poker Zero-To-Hero Academy`}
        description="Official Verification Page For Smarter.Poker Zero-To-Hero Poker Academy Graduate Certificates."
        canonical={`/hub/training/academy/verify/${code || ''}`}
        ogImage={ogImageUrl}
      />

      <HubPageShell className="training" maxWidth={920} header={<UniversalHeader />}>
        <main
          id="main"
          className={`smarterdesign ${styles.page} ${styles.resultPage}`}
        >
          <AcademyShellHeader activeTab="study" pageTitle="Graduate Certificate" helpContent={<p>This Page Checks The Certificate Code And Displays The Verified Graduate Details When A Match Is Found.</p>} />

          {loading && (
            <div role="status" className={`sd-panel ${styles.status}`}>
              <Loader2 size={24} aria-hidden="true" />
              <p>Verifying Certificate <span data-preserve-case="true">{code}</span>...</p>
            </div>
          )}

          {!loading && error && (
            <div className="sd-panel" role="status"
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
              }}
            >
              <AlertTriangle size={20} color="#60A5FA" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <div>
                <strong style={{ display: 'block', marginBottom: 4 }}>{retryable ? 'Verification Unavailable' : 'Certificate Not Found'}</strong>
                <span style={{ fontSize: 13.5, color: '#CBD5E1' }}>{error}</span>
                {retryable && <button type="button" className="sd-button" onClick={() => setLookupAttempt(attempt => attempt + 1)}>Try Again</button>}
              </div>
            </div>
          )}

          {!loading && certificate && (
            <>
              <GraduationCertificateCard certificate={certificate} publicReadOnlyView showStandaloneActions={false} />

              {/* Keep the common save action visible and group optional sharing routes. */}
              <section className="sd-panel"
                aria-label="Credential Actions And Sharing"
                style={{ display: 'grid', gap: 12 }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'grid', gap: 3 }}>
                    <strong style={{ fontSize: 15, color: '#F8FAFC' }}>Your Certificate Is Verified</strong>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>Save It Or Choose Another Way To Share.</span>
                  </div>
                  <span data-preserve-case="true" style={{ fontSize: 12, color: '#94A3B8', fontVariantNumeric: 'tabular-nums' }}>{code}</span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <a
                    href={downloadDiplomaUrl}
                    download={`smarter-poker-academy-diploma-${code || 'verified'}.png`}
                    className="sd-button sd-primary"
                    style={{
                      minHeight: 48,
                      justifySelf: 'start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '0 16px',
                    }}
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>Download Certificate</span>
                  </a>

                  <button className="sd-button sd-primary"
                    type="button"
                    onClick={handleShareVerifiedDiploma}
                    style={{
                      minHeight: 48,
                      padding: '0 16px',
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {sharedDiploma ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      <Share2 size={15} aria-hidden="true" />
                    )}
                    <span>
                      {sharedDiploma
                        ? shareMethod === 'native'
                          ? 'Diploma Shared!'
                          : 'Diploma Link Copied!'
                        : 'Share Verified Diploma'}
                    </span>
                  </button>

                </div>

                <details>
                  <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: '#86DAFF', fontWeight: 700 }}>
                    More Ways To Share
                  </summary>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 8 }}>
                  <button className="sd-button"
                    type="button"
                    onClick={handleCopyVerificationLink}
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {copiedLink ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    <span>{copiedLink ? 'Copied!' : 'Copy Verification Link'}</span>
                  </button>

                  {copyError && <p role="status">{copyError}</p>}
                  <a className="sd-button"
                    href={shareToXUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>Share To X</span>
                  </a>

                  <a className="sd-button"
                    href={linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Award size={15} aria-hidden="true" />
                    <span>Add To LinkedIn</span>
                  </a>

                  <button className="sd-button"
                    type="button"
                    onClick={handlePrintDiploma}
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      fontSize: 13,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Printer size={15} aria-hidden="true" />
                    <span>Print Diploma</span>
                  </button>
                  </div>
                </details>
              </section>

              {/* Inline Scannable Verification QR Code Panel */}
              <section className="sd-panel"
                aria-label="Scannable Verification QR Code"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                }}
              >
                <div style={{ flex: '1 1 280px', display: 'grid', gap: 6 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#4ADE80', fontWeight: 800, fontSize: 13 }}>
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>Authentic Smarter.Poker Credential Record</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                    Anyone Can Verify This Diploma Instantly By Scanning The QR Code Or Visiting The Canonical Verification Link Below.
                  </p>
                  <a data-preserve-case="true" href={canonicalVerifyUrl}
                    style={{
                      fontSize: 12,
                      color: '#BAE6FD',
                      background: '#06101F',
                      padding: '6px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.22)',
                      wordBreak: 'break-all',
                    }}
                  >
                    {canonicalVerifyUrl}
                  </a>
                </div>

                <div
                  style={{
                    display: 'grid',
                    justifyItems: 'center',
                    gap: 6,
                    padding: 10,
                    borderRadius: 8,
                    background: '#06101F',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                  }}
                >
                  <div style={{ padding: 6, borderRadius: 6, background: '#FFFFFF', lineHeight: 0 }}>
                    <img
                      src={`/api/seo/qr?path=${encodeURIComponent(new URL(canonicalVerifyUrl).pathname)}&label=Verify%20Academy%20Certificate`}
                      alt={`Scan To Verify Certificate ${code}`}
                      width={160} height={160} className={styles.verificationQr}
                    />
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
                    First-Party Verification Seal
                  </span>
                </div>
              </section>
            </>
          )}

          {/* Club Arena Graduation Bridge + Start Your Own Academy CTAs */}
          <section
            aria-label="Next Steps After Graduation"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
              gap: 14,
              marginTop: 4,
            }}
          >
            <div className={`sd-panel ${styles.destination}`}
              style={{ display: 'grid', gap: 10, alignContent: 'space-between' }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--sd-ice)', fontWeight: 800, fontSize: 13 }}>
                  <Trophy size={16} aria-hidden="true" />
                  <span>{"King's Club Free Play Tables"}</span>
                </div>
                <strong style={{ fontSize: 16, color: '#F8FAFC', lineHeight: 1.35 }}>
                  {"Put Your Graduation Skills To Work At King's Club Free Play Tables"}
                </strong>
                <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  Apply Your Preflop Ranges, Pot Odds, And Postflop Discipline Against Live Opponents On 100% Free Play-Credit Tables In Club Arena.
                </p>
              </div>
              <a className="sd-button sd-primary"
                href="/hub/club-arena"
                style={{
                  minHeight: 48,
                  padding: '0 14px',
                  fontSize: 13,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{"Open King's Club Free Play Tables"}</span>
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>

            <div className={`sd-panel ${styles.destination}`}
              style={{
                display: 'grid',
                gap: 10,
                alignContent: 'space-between',
              }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#00D4FF', fontWeight: 800, fontSize: 13 }}>
                  <GraduationCap size={16} aria-hidden="true" />
                  <span>Zero-To-Hero Poker Academy</span>
                </div>
                <strong style={{ fontSize: 16, color: '#F8FAFC', lineHeight: 1.35 }}>
                  Start Your Own Free 30-Day Academy
                </strong>
                <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  Go From Complete Beginner To Confident Table Regular With 100 Interactive Lessons, 10 Felt Labs, And A Verified Graduation Diploma.
                </p>
              </div>
              <Link className="sd-button sd-primary"
                href="/hub/poker-academy"
                style={{
                  minHeight: 48,
                  padding: '0 14px',
                  fontSize: 13,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>Start Your Own Free Zero-To-Hero Course</span>
                <ExternalLink size={15} aria-hidden="true" />
              </Link>
            </div>
          </section>
        </main>
      </HubPageShell>
    </div>
  );
}
