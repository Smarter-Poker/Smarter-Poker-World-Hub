/**
 * ZERO-TO-HERO POKER ACADEMY - PUBLIC CERTIFICATE VERIFICATION PAGE
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/verify/[code]
 *
 * Queries GET /api/training/academy/certificate?code=<code_param> and displays
 * the verified graduation certificate when backed by a real DB graduation row.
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

export default function VerifyAcademyCertificatePage() {
  const router = useRouter();
  const code = typeof router.query.code === 'string' ? router.query.code.trim() : '';

  const [loading, setLoading] = useState(true);
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!router.isReady || !code) return;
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
  }, [router.isReady, code]);

  const ogParams = new URLSearchParams();
  if (code) ogParams.set('code', code);
  if (certificate?.graduateName) ogParams.set('name', certificate.graduateName);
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
