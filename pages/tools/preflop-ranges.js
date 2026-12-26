/**
 * Clean Root Alias -- /tools/preflop-ranges
 * ==============================================================================
 * Clean URL entry point for GTO Preflop Range Matrix Hub.
 */

import PreflopRangeMatrixHub from '../../src/components/seo/PreflopRangeMatrixHub';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import { openQuickSignup } from '../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import styles from '../../src/components/seo/PreflopRangeMatrixHub.module.css';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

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
  const isEmbed = isEmbedQuery(query?.embed);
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
      embed={isEmbed}
      unlockGateSlot={
        isEmbed ? null : (
        <>
          <section
            data-testid="preflop-printable-chart-bar"
            className={'sd-panel ' + styles.printBar}
          >
            <div className={styles.printCopy}>
              <h2 className={styles.printTitle}>
                Printable 6-Max 100BB Preflop Cheat Sheet (PDF / Print)
              </h2>
              <p className={styles.printText}>
                Save A Clean Printable 13x13 GTO Opening Range Reference For Desk Study Or Live Session Warmups.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrintChart}
              data-testid="preflop-printable-chart-btn"
              className="sd-button sd-primary"
            >
              Download Printable Chart Free
            </button>
          </section>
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
          <AiQuickAnswerBox
            label="Quick Answer: 13x13 GTO Preflop Range Charts (2027)"
            summary="Explore Free 100BB 6-Max And 9-Max Opening Preflop Range Matrices Across Every Seat Position (UTG, HJ, CO, BTN, SB, BB) On Smarter.Poker, Plus Interactive Drills."
            links={[
              { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
              { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
              { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
            ]}
          />
          <SmarterAccountUnlockGate
            variant="solver-matrix"
            context="tools-preflop-ranges"
            redirectPath="/tools/preflop-ranges"
          />
          <SmarterExitIntentOffer
            context="tools-preflop-ranges"
            redirectPath="/tools/preflop-ranges"
            headline="Before You Go: Save Mobile Preflop Charts & Claim 500 Diamonds"
            subline="Create Your Free Smarter.Poker Account To Save Opening Charts, Drill GTO Spots, And Join KINGS CLUB."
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
