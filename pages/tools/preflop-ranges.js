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
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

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
  return { props: {} };
}

export default function PreflopRangesEntry() {
  return (
    <PreflopRangeMatrixHub
      unlockGateSlot={
        <>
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
            canonicalPath="/tools/preflop-ranges"
          />
        </>
      }
    />
  );
}
