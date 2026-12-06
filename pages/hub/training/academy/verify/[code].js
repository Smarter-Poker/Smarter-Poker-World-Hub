/**
 * ZERO-TO-HERO POKER ACADEMY - PUBLIC CERTIFICATE VERIFICATION PAGE
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/verify/[code]
 *
 * Performs server-side verification in getServerSideProps so social crawlers
 * receive the authentic graduate name, track, and date inside the dynamic
 * /api/og/academy-certificate OpenGraph image meta tag, with client hydration
 * fallback via GET /api/training/academy/certificate?code=<code_param>.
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
import BankrollImageHeader from '../../../../../src/components/bankroll/BankrollImageHeader';
import AcademyCourseNav from '../../../../../src/components/training/academy/AcademyCourseNav';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import { authedFetch } from '../../../../../src/lib/authUtils';
import { shareOrCopy } from '../../../../../src/lib/academy/shareUtils';
import GraduationCertificateCard from '../../../../../src/components/training/academy/GraduationCertificateCard';

const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/i;

function buildVerificationMatrixCells(seedText) {
  const size = 21;
  const cells = [];
  let h = 2166136261 >>> 0;
  const src = String(seedText || 'SMARTER-POKER-VERIFIED');
  for (let i = 0; i < src.length; i += 1) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const inFinder = (r, c) =>
    (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
  const inCenterSeal = (r, c) => r >= 8 && r <= 12 && c >= 8 && c <= 12;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (inFinder(r, c) || inCenterSeal(r, c)) continue;
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) cells.push({ r, c });
        continue;
      }
      h ^= ((r * 31 + c * 17 + 13) & 0xff) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
      if ((h & 3) === 0 || (h & 7) === 3) {
        cells.push({ r, c });
      }
    }
  }
  return cells;
}

function FirstPartyVerificationSeal({ code, verifyUrl }) {
  const matrixCells = buildVerificationMatrixCells(`${code}|${verifyUrl}`);
  const renderFinder = (ox, oy) => (
    <g key={`finder-${ox}-${oy}`}>
      <rect x={ox} y={oy} width="7" height="7" rx="1" fill="#06101F" />
      <rect x={ox + 1} y={oy + 1} width="5" height="5" rx="0.6" fill="#FFFFFF" />
      <rect x={ox + 2} y={oy + 2} width="3" height="3" rx="0.4" fill="#00D4FF" />
    </g>
  );

  return (
    <svg
      viewBox="0 0 25 25"
      width="140"
      height="140"
      role="img"
      aria-label={`First-Party Verification Matrix Seal For Certificate ${code}`}
      style={{ display: 'block', width: 140, height: 140 }}
    >
      <rect x="0" y="0" width="25" height="25" rx="1.5" fill="#FFFFFF" />
      <g transform="translate(2, 2)">
        {renderFinder(0, 0)}
        {renderFinder(14, 0)}
        {renderFinder(0, 14)}
        <rect x="8" y="8" width="5" height="5" rx="0.8" fill="#06101F" />
        <rect x="9" y="9" width="3" height="3" rx="0.5" fill="#10B981" />
        {matrixCells.map(({ r, c }) => (
          <rect
            key={`m-${r}-${c}`}
            x={c + 0.1}
            y={r + 0.1}
            width="0.82"
            height="0.82"
            rx="0.15"
            fill="#06101F"
          />
        ))}
      </g>
    </svg>
  );
}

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
        .select('badge_slug')
        .eq('user_id', enrollment.user_id),
    ]);

    const profile = profileRes.data || {};
    const recipientName = profile.display_name || profile.username || 'Smarter.Poker Graduate';

    return {
      props: {
        initialCode: rawCode,
        initialCertificate: {
          code: enrollment.certificate_code,
          recipientName,
          graduatedAt: enrollment.graduated_at,
          startedAt: enrollment.started_at,
          goalTrack: enrollment.goal_track,
          bestStreakDays: enrollment.best_streak_days || 0,
          capstoneScorePct: capstoneRes.data?.score_pct ?? null,
          badgesEarned: (milestonesRes.data || []).map((m) => m.badge_slug),
          issuer: 'Smarter.Poker Training Academy',
        },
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
  }, [initialCode, router.query.code, initialCertificate, initialError, ssrChecked]);

  useEffect(() => {
    if (ssrChecked || !router.isReady || !code) return;
    let active = true;
    setLoading(true);
    setError(null);
    authedFetch(`/api/training/academy/certificate?code=${encodeURIComponent(code)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.success && data.verified && data.certificate) {
          setCertificate(data.certificate);
        } else {
          setError(data?.error || 'Certificate Could Not Be Verified.');
        }
      })
      .catch(() => {
        if (active) setError('Unable To Verify Certificate Right Now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ssrChecked, router.isReady, code]);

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
  const shareText = `I just graduated from the Smarter.Poker Zero-to-Hero Poker Academy! 100 interactive poker lessons, 10 Felt Labs, and a verified Day 30 Capstone diploma. Free play-credit poker education:`;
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
    const result = await shareOrCopy({ url: canonicalVerifyUrl });
    if (result?.ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } else {
      setCopiedLink(false);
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
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={`Verify Certificate ${code || ''} - Smarter.Poker Zero-To-Hero Academy`}
        description="Official Verification Page For Smarter.Poker Zero-To-Hero Poker Academy Graduate Certificates."
        canonical={`/hub/training/academy/verify/${code || ''}`}
        ogImage={ogImageUrl}
      />

      <HubPageShell className="training" maxWidth={920} header={<UniversalHeader />}>
        <main
          id="main"
          style={{
            padding: '24px 16px',
            paddingBottom: 'max(80px, env(safe-area-inset-bottom))',
            color: '#F1F5F9',
            display: 'grid',
            gap: 18,
          }}
        >
          <AcademyCourseNav compact />
          <BankrollImageHeader art="training-achievements" title="Graduate Certificate" helpContent={<p>This Page Checks The Certificate Code And Displays The Verified Graduate Details When A Match Is Found.</p>} />

          {loading && (
            <div style={{ padding: 36, textAlign: 'center', color: '#94A3B8' }}>
              <Loader2 size={24} aria-hidden="true" />
              <p>Verifying Certificate {code}...</p>
            </div>
          )}

          {!loading && error && (
            <div
              style={{
                padding: 20,
                borderRadius: 8,
                background: 'rgba(59, 130, 246, 0.12)',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
              }}
            >
              <AlertTriangle size={20} color="#60A5FA" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <div>
                <strong style={{ display: 'block', marginBottom: 4 }}>Certificate Not Found</strong>
                <span style={{ fontSize: 13.5, color: '#CBD5E1' }}>{error}</span>
              </div>
            </div>
          )}

          {!loading && certificate && (
            <>
              <GraduationCertificateCard certificate={certificate} publicReadOnlyView />

              {/* Keep the common save action visible and group optional sharing routes. */}
              <section
                aria-label="Credential Actions And Sharing"
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(0, 212, 255, 0.32)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'grid', gap: 3 }}>
                    <strong style={{ fontSize: 15, color: '#F8FAFC' }}>Your Certificate Is Verified</strong>
                    <span style={{ fontSize: 12, color: '#94A3B8' }}>Save It Or Choose Another Way To Share.</span>
                  </div>
                  <span style={{ fontSize: 12, color: '#94A3B8', fontVariantNumeric: 'tabular-nums' }}>{code}</span>
                </div>

                <a
                  href={downloadDiplomaUrl}
                  download={`smarter-poker-academy-diploma-${code || 'verified'}.png`}
                  className="sd-button sd-primary"
                  style={{ minHeight: 48, justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: 7, padding: '0 16px', textDecoration: 'none' }}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>Download Certificate</span>
                </a>

                <details>
                  <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: '#86DAFF', fontWeight: 700 }}>
                    More Ways To Share
                  </summary>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 8 }}>
                  <button className="sd-button"
                    type="button"
                    onClick={handleShareVerifiedDiploma}
                    style={{
                      minHeight: 48,
                      padding: '0 16px',
                      borderRadius: 6,
                      border: 'none',
                      background: sharedDiploma ? '#4ADE80' : '#00D4FF',
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: 'pointer',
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

                  <button className="sd-button"
                    type="button"
                    onClick={handleCopyVerificationLink}
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: copiedLink
                        ? '1px solid #4ADE80'
                        : '1px solid rgba(56, 189, 248, 0.42)',
                      background: copiedLink
                        ? 'rgba(74, 222, 128, 0.16)'
                        : 'rgba(56, 189, 248, 0.12)',
                      color: copiedLink ? '#86EFAC' : '#BAE6FD',
                      fontWeight: 800,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    {copiedLink ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    <span>{copiedLink ? 'Copied!' : 'Copy Verification Link'}</span>
                  </button>

                  <a
                    href={shareToXUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      background: '#0B1220',
                      color: '#F8FAFC',
                      fontWeight: 700,
                      fontSize: 13,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>Share To X</span>
                  </a>

                  <a
                    href={linkedInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      minHeight: 48,
                      padding: '0 14px',
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(14, 165, 233, 0.16)',
                      color: '#E0F2FE',
                      fontWeight: 700,
                      fontSize: 13,
                      textDecoration: 'none',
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
                      borderRadius: 6,
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      background: 'rgba(255, 255, 255, 0.05)',
                      color: '#E2E8F0',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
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
              <section
                aria-label="Scannable Verification QR Code"
                style={{
                  padding: 18,
                  borderRadius: 8,
                  background: '#0B1220',
                  border: '1px solid rgba(148, 163, 184, 0.24)',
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
                  <code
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
                  </code>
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
                    <FirstPartyVerificationSeal code={code} verifyUrl={canonicalVerifyUrl} />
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
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 14,
              marginTop: 4,
            }}
          >
            <div
              style={{
                padding: 18,
                borderRadius: 8,
                background: 'rgba(74, 222, 128, 0.08)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                display: 'grid',
                gap: 10,
                alignContent: 'space-between',
              }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: '#86EFAC', fontWeight: 800, fontSize: 13 }}>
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
              <a
                href="/hub/club-arena"
                style={{
                  minHeight: 48,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>{"Open King's Club Free Play Tables"}</span>
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>

            <div
              style={{
                padding: 18,
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.08)',
                border: '1px solid rgba(0, 212, 255, 0.34)',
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
              <Link
                href="/hub/training/academy"
                style={{
                  minHeight: 48,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13,
                  textDecoration: 'none',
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
    </PageTransition>
  );
}
