/**
 * Clean Root Alias -- /tools/preflop-ranges
 * ==============================================================================
 * Clean URL entry point for GTO Preflop Range Matrix Hub.
 */

import PreflopRangeMatrixHub from '../../src/components/seo/PreflopRangeMatrixHub';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import { openQuickSignup } from '../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

function hasActiveSession() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('smarter-poker-auth');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.access_token || parsed?.user) return true;
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && /^sb-.*-auth-token$/.test(k)) {
        const val = window.localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.access_token || parsed?.user) return true;
        }
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

export async function getServerSideProps({ req, res, query }) {
  const acceptHeader = String(req?.headers?.accept || '');
  const isMarkdownRequested =
    acceptHeader.includes('text/markdown') ||
    query?.format === 'md' ||
    req?.url?.includes('format=md');
  if (isMarkdownRequested) {
    const { renderPreflopRangesMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
    const position = query?.pos || query?.position || 'UTG';
    const mdContent = renderPreflopRangesMarkdown({ position });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(mdContent);
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res);
  const isEmbed = query?.embed === 'true' || query?.embed === '1';
  return { props: { isEmbed } };
}

export default function PreflopRangesEntry({ isEmbed = false }) {
  const handlePrintChart = () => {
    trackSeoFunnelEvent('seo_preflop_printable_chart_click', { route: '/tools/preflop-ranges' });
    if (hasActiveSession() && typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      return;
    }
    openQuickSignup({
      unlockKey: 'preflop-printable-chart',
      eyebrow: 'Free Printable 6-Max GTO Chart',
      title: 'Download Printable 6-Max 100BB Preflop Range Charts Free',
      subtitle: 'Create Your Free 10-Second Account To Print Or Save PDF Copies Of All 6-Max & 9-Max GTO Preflop Ranges.',
      benefits: ['Printable 13x13 GTO Matrices', '100% Free Forever', 'Sync Custom Ranges Across Devices'],
      redirectPath: '/tools/preflop-ranges',
      source: 'preflop-printable-chart-cta',
    });
  };

  return (
    <PreflopRangeMatrixHub
      showCitationBox={false}
      unlockGateSlot={
        isEmbed ? null : (
        <>
          <div
            data-testid="preflop-printable-chart-bar"
            style={{
              background: '#081828',
              border: '1px solid rgba(0, 212, 255, 0.4)',
              padding: '14px 18px',
              marginBottom: 16,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ flex: '1 1 280px' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc' }}>
                Printable 6-Max 100BB Preflop Cheat Sheet (PDF / Print)
              </div>
              <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2 }}>
                Save A Clean Printable 13x13 GTO Opening Range Reference For Desk Study Or Live Session Warmups.
              </div>
            </div>
            <button
              type="button"
              onClick={handlePrintChart}
              data-testid="preflop-printable-chart-btn"
              style={{
                minHeight: 44,
                padding: '10px 16px',
                background: '#00d4ff',
                color: '#06101f',
                fontWeight: 900,
                fontSize: 13,
                border: 'none',
                borderRadius: 0,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Download Printable Chart Free
            </button>
          </div>
          <SmarterScheduleAlertBar
            variant="tool"
            label="GTO Preflop Ranges"
            redirectPath="/tools/preflop-ranges"
          />
          <SmarterScheduleEmbedBox
            embedUrl="https://smarter.poker/tools/preflop-ranges?embed=true"
            label="Embed GTO Preflop Range Charts Free On Your Site"
            iframeTitle="Smarter.Poker GTO Preflop Ranges"
          />
          <SmarterAccountUnlockGate
            variant="solver-matrix"
            context="tools-preflop-ranges"
            redirectPath="/tools/preflop-ranges"
          />
          <CitationBacklinkBox
            title="13x13 GTO Preflop Range Matrix"
            canonicalUrl="https://smarter.poker/tools/preflop-ranges"
          />
        </>
        )
      }
    />
  );
}
