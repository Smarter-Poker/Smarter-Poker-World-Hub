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
import { ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import { authedFetch } from '../../../../../src/lib/authUtils';
import GraduationCertificateCard from '../../../../../src/components/training/academy/GraduationCertificateCard';

const CODE_RE = /^SP-Z2H-\d{4}-[A-F0-9]{6}$/i;

export async function getServerSideProps(context) {
  const rawCode = typeof context.params?.code === 'string' ? context.params.code.trim().toUpperCase() : '';
  if (!rawCode || !CODE_RE.test(rawCode)) {
    return {
      props: {
        initialCode: rawCode,
        initialCertificate: null,
        initialError: rawCode ? 'Invalid certificate code format.' : null,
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
          initialError: error ? null : 'No verified graduation certificate found.',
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
  const code =
    initialCode ||
    (typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '');

  const [loading, setLoading] = useState(!ssrChecked);
  const [certificate, setCertificate] = useState(initialCertificate);
  const [error, setError] = useState(initialError);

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
          setError(data?.error || 'Certificate could not be verified.');
        }
      })
      .catch(() => {
        if (active) setError('Unable to verify certificate right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ssrChecked, router.isReady, code]);

  const ogParams = new URLSearchParams();
  if (code) ogParams.set('code', code);
  if (certificate?.recipientName) ogParams.set('name', certificate.recipientName);
  if (certificate?.graduatedAt) {
    ogParams.set('date', new Date(certificate.graduatedAt).toISOString().slice(0, 10));
  }
  if (certificate?.goalTrack) ogParams.set('track', certificate.goalTrack.replace(/_/g, ' '));
  const ogImageUrl = `/api/og/academy-certificate?${ogParams.toString()}`;

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={`Verify Certificate ${code || ''} - Smarter.Poker Zero-To-Hero Academy`}
        description="Official Verification Page For Smarter.Poker Zero-To-Hero Poker Academy Graduate Certificates."
        canonical={`/hub/training/academy/verify/${code || ''}`}
        ogImage={ogImageUrl}
      />

      <HubPageShell className="training" maxWidth={860} header={<UniversalHeader />}>
        <main id="main" style={{ padding: '24px 16px 64px', color: '#F1F5F9', display: 'grid', gap: 18 }}>
          <Link
            href="/hub/training/academy"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#94A3B8', fontWeight: 700, fontSize: 13, textDecoration: 'none', minHeight: 44 }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Explore Zero-To-Hero Poker Academy</span>
          </Link>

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

          {!loading && certificate && <GraduationCertificateCard certificate={certificate} />}
        </main>
      </HubPageShell>
    </PageTransition>
  );
}
