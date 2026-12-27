import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from './SEOHead';
import UniversalHeader from '../ui/UniversalHeader';
import { SIGNUP_DIAMONDS_SENTENCE } from '../../lib/seo/round2DiscoveryPaths.mjs';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const pageStyle = {
  minHeight: '100vh',
  background: '#06101f',
  color: '#e8eef7',
  fontFamily: 'Inter, Arial, sans-serif',
};

const mainStyle = {
  maxWidth: 920,
  margin: '0 auto',
  padding: '24px 16px 80px',
};

export default function Round2PublicPage({
  title,
  description,
  canonical,
  heading,
  intro,
  schema,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
  children,
}) {
  return (
    <div style={pageStyle}>
      <SEOHead
        title={`${title} | Smarter.Poker`}
        description={description}
        canonical={canonical}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(title)}&statLabel=SMARTER.POKER&statValue=FREE%20TO%20PLAY`}
      />
      {schema ? (
        <Head>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
          />
        </Head>
      ) : null}
      <UniversalHeader pageDepth={2} />
      <main style={mainStyle}>
        <h1 style={{ fontSize: 'clamp(28px, 5vw, 40px)', lineHeight: 1.15, margin: '12px 0 16px' }}>{heading}</h1>
        <p style={{ fontSize: 18, lineHeight: 1.6, color: '#d5e4f5' }}>{intro}</p>
        <p style={{ color: '#9fb4cc' }}>{SIGNUP_DIAMONDS_SENTENCE} No Buy-In Necessary.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, margin: '20px 0 28px' }}>
          {primaryHref ? (
            <Link
              href={primaryHref}
              onClick={() => trackSeoFunnelEvent('round2_primary_cta', { path: canonical, label: primaryLabel })}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: '#0b6bcb',
                color: '#fff',
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              {primaryLabel}
            </Link>
          ) : null}
          {secondaryHref ? (
            <Link
              href={secondaryHref}
              onClick={() => trackSeoFunnelEvent('round2_secondary_cta', { path: canonical, label: secondaryLabel })}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                border: '1px solid rgba(148,163,184,0.45)',
                color: '#e8eef7',
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              {secondaryLabel}
            </Link>
          ) : null}
        </div>
        {children}
      </main>
    </div>
  );
}
