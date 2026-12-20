/**
 * PROGRAMMATIC HAND-VS-HAND EQUITY PAGE -- /tools/odds/[matchup]
 * ===============================================================
 * Static pre-rendered poker odds and equity breakdown for the 30 iconic
 * No-Limit Hold'em and 4-Card Pot-Limit Omaha (PLO4) head-to-head matchups.
 *
 * House style: #SMARTERDESIGN (0px corners, navy/chrome hardware, zero banned
 * gold hexes), Title Case, zero em dashes, zero en dashes.
 */

import { useState } from 'react';
import Link from 'next/link';
import SEOHead, { schemas } from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import SmarterSeoMasthead from '../../../src/components/seo/SmarterSeoMasthead';
import SmarterCalculatorSaveBar from '../../../src/components/seo/SmarterCalculatorSaveBar';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterHandPasteTeaser from '../../../src/components/seo/SmarterHandPasteTeaser';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import { computeMatchupMathInsights } from '../../../src/lib/seo/matchupMathInsights.mjs';
import { buildCanonicalShareUrl, readStoredReferralCode, shareOrCopyCard } from '../../../src/lib/seo/shareResultCard.mjs';
import { trackSeoFunnelEvent } from '../../../src/lib/seo/seoFunnelTelemetry';
import FaqSection from '../../../src/components/seo/FaqSection';
import ToolPageShell from '../../../src/components/tools/ToolPageShell';
import r2 from '../../../src/components/tools/ToolPagesR2.module.css';

export async function getStaticPaths() {
  const { TOOL_HAND_MATCHUPS } = await import('../../../src/content/tools/handMatchups');
  return {
    paths: TOOL_HAND_MATCHUPS.map((item) => ({
      params: { matchup: item.slug },
    })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const [{ TOOL_HAND_MATCHUPS, getToolHandMatchup }, { resolveMatchupLinkMesh }] = await Promise.all([
    import('../../../src/content/tools/handMatchups'),
    import('../../../src/lib/seo/internalLinkMesh.mjs'),
  ]);
  const matchup = getToolHandMatchup(params?.matchup);
  if (!matchup) {
    return { notFound: true };
  }
  const related = (matchup.relatedSlugs || [])
    .map((slug) => getToolHandMatchup(slug))
    .filter(Boolean)
    .map((item) => ({
      slug: item.slug,
      path: item.path,
      handA: item.handA,
      handB: item.handB,
      equityA: item.equityA,
      equityB: item.equityB,
      gameLabel: item.gameLabel,
    }));

  const linkMesh = resolveMatchupLinkMesh(matchup, TOOL_HAND_MATCHUPS);

  return {
    props: {
      matchup,
      related,
      linkMesh,
    },
  };
}

export default function ToolHandMatchupPage({ matchup, related = [], linkMesh = null }) {
  const [shareCopied, setShareCopied] = useState(false);
  const canonicalPath =
    matchup.path || `/tools/odds/${encodeURIComponent(String(matchup.slug || '').trim().toLowerCase())}`;
  const resolvedLinkMesh = linkMesh || { primaryHub: null, calculator: null, peerPages: [] };
  const mathInsights = computeMatchupMathInsights(matchup);
  const matchupOgImage = `/api/og/tool-card?tool=matchup&handA=${encodeURIComponent(matchup.handA)}&handB=${encodeURIComponent(matchup.handB)}&eqA=${matchup.equityA.toFixed(1)}&eqB=${matchup.equityB.toFixed(1)}&game=${encodeURIComponent(matchup.gameLabel || matchup.game || 'NLHE')}`;
  const faqs = matchup.faqs;

  const handleShareMatchupCard = async () => {
    const refCode = readStoredReferralCode();
    const shareUrl = buildCanonicalShareUrl(canonicalPath, {}, refCode);
    await shareOrCopyCard({
      url: shareUrl,
      title: `${matchup.handA} (${matchup.equityA.toFixed(1)}%) Vs ${matchup.handB} (${matchup.equityB.toFixed(1)}%) - Smarter.Poker`,
      text: `${matchup.handA} Has ${matchup.equityA.toFixed(2)}% Equity Against ${matchup.handB} (${matchup.equityB.toFixed(2)}%) In ${matchup.gameLabel}.`,
    });
    trackSeoFunnelEvent('seo_calculator_share_click', {
      tool: 'matchup-card',
      slug: matchup.slug,
      has_ref: Boolean(refCode),
    });
    if (refCode) {
      trackSeoFunnelEvent('seo_member_referral_link_copied', {
        source: 'matchup-card',
        slug: matchup.slug,
      });
    }
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2600);
  };
  const schemaNodes = hubProductSchema({
    path: canonicalPath,
    name: matchup.h1,
    description: matchup.description,
    applicationCategory: 'GameApplication',
    trail: [
      ['Poker Tools', '/tools'],
      ['Poker Odds Calculator', '/tools/poker-odds-calculator'],
      [`${matchup.handA} Vs ${matchup.handB}`, canonicalPath],
    ],
    faqs,
  });

  const winAPct = `${matchup.winA.toFixed(2)}%`;
  const winBPct = `${matchup.winB.toFixed(2)}%`;
  const tiePct = `${matchup.tie.toFixed(2)}%`;
  const eqAPct = `${matchup.equityA.toFixed(2)}%`;
  const eqBPct = `${matchup.equityB.toFixed(2)}%`;

  // The image header's live title: the two hands, when they fit the phone header.
  const matchupTitle = `${matchup.handA} Vs ${matchup.handB}`;
  const headerTitle = matchupTitle.length <= 24 ? matchupTitle : undefined;

  return (
    <>
      <SEOHead
        title={matchup.title}
        description={matchup.description}
        canonical={canonicalPath}
        ogImage={matchupOgImage}
        jsonLd={[schemas.organization, ...schemaNodes]}
      />

      <ToolPageShell
        slug="odds-matchup"
        crumb={`${matchup.handA} Vs ${matchup.handB}`}
        title={headerTitle}
        heading={matchup.h1}
        helpAnswer={matchup.description}
        faqs={faqs}
        intro={<p className="sd-tool-lead">{matchup.description}</p>}
      >
        {/* The free-account funnel and the headline stats. The page's own h1
            and lead sit in the intro panel above, so the masthead carries no
            title of its own. */}
        <SmarterSeoMasthead
          vertical="tools"
          showArt={false}
          eyebrow={`${matchup.gameLabel} Preflop Equity`}
          stats={[
            { label: `${matchup.handA} Equity`, value: eqAPct },
            { label: `${matchup.handB} Equity`, value: eqBPct },
            { label: 'Split Pot Rate', value: tiePct },
            { label: 'Matchup Type', value: matchup.category },
          ]}
          redirectPath={canonicalPath}
          unlockKey={`tools-odds-${matchup.slug}`}
          primaryCtaLabel="Save Spot Free"
          secondaryHref={matchup.calculatorUrl}
          secondaryLabel="Launch In Odds Calculator"
        />

        <section
          aria-label="Preflop Equity Comparison"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <div className={r2.headText}>
              <p className={r2.eyebrow}>{matchup.equityMethod === 'monte-carlo' ? 'Sampled Equity Split' : 'Exact Equity Split'}</p>
              <h2 className="sd-section-title">
                {matchup.handAName} ({matchup.handA}) Vs {matchup.handBName} ({matchup.handB})
              </h2>
              <p className="sd-tool-note">
                {matchup.equityMethod === 'monte-carlo'
                  ? `Method: Monte Carlo, ${Number(matchup.equityBoards).toLocaleString('en-US')} Seeded Random Deals (Standard Error Under 0.04 Points). Not Exact.`
                  : `Method: Exact Enumeration Of All ${Number(matchup.equityBoards).toLocaleString('en-US')} Showdowns For ${matchup.handACards.replace(/,/g, ' ')}${matchup.handBCards ? ` Against ${matchup.handBCards.replace(/,/g, ' ')}` : ' Against Every Random Hand'}.`}{' '}
                Not Modelled: Ranges, Betting, Fold Equity.
              </p>
            </div>
          </div>
          <div className="sd-tool-actions">
            <Link
              href={matchup.calculatorUrl}
              rel="nofollow"
              prefetch={false}
              className="sd-button sd-primary"
            >
              Open Live In Odds Calculator
            </Link>
            <button
              type="button"
              data-testid="matchup-share-card-btn"
              onClick={handleShareMatchupCard}
              className="sd-button"
              aria-pressed={shareCopied}
            >
              {shareCopied ? 'Matchup Card Link Copied' : 'Share Matchup Card'}
            </button>
          </div>

          {/* The bar's widths are the matchup's own win and tie shares. The
              hand labels sit in the legend under it, so a short share never
              clips its label on a phone. */}
          <div className={r2.barWrap}>
            <div
              role="img"
              aria-label={`${matchup.handA} ${eqAPct} Equity Versus ${matchup.handB} ${eqBPct} Equity`}
              className={r2.bar}
            >
              <div className={r2.barA} style={{ width: `${matchup.winA}%` }} />
              {matchup.tie >= 0.5 && (
                <div
                  className={r2.barTie}
                  style={{ width: `${matchup.tie}%` }}
                  title={`Split Pot ${tiePct}`}
                />
              )}
              <div className={r2.barB} />
            </div>
            <div className={r2.barLegend} aria-hidden="true">
              <span><i className={r2.barA} />{matchup.handA} {eqAPct}</span>
              <span><i className={r2.barB} />{matchup.handB} {eqBPct}</span>
            </div>
          </div>

          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <thead>
                <tr>
                  <th scope="col">Hand</th>
                  <th scope="col">Outright Win</th>
                  <th scope="col">Split Pot</th>
                  <th scope="col">Outright Loss</th>
                  <th scope="col">Total Equity</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="sd-cell-head" data-label="Hand">
                    {matchup.handAName} ({matchup.handA})
                  </td>
                  <td className="sd-cell-value" data-label="Outright Win">
                    {winAPct}
                  </td>
                  <td data-label="Split Pot">
                    {tiePct}
                  </td>
                  <td data-label="Outright Loss">
                    {winBPct}
                  </td>
                  <td className="sd-cell-emphasis" data-label="Total Equity">
                    {eqAPct}
                  </td>
                </tr>
                <tr>
                  <td className="sd-cell-head" data-label="Hand">
                    {matchup.handBName} ({matchup.handB})
                  </td>
                  <td className="sd-cell-value" data-label="Outright Win">
                    {winBPct}
                  </td>
                  <td data-label="Split Pot">
                    {tiePct}
                  </td>
                  <td data-label="Outright Loss">
                    {winAPct}
                  </td>
                  <td className="sd-cell-emphasis" data-label="Total Equity">
                    {eqBPct}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div className={r2.twoCol}>
          <section
            aria-label="Flop Hit Notes"
            className="sd-panel sd-tool-panel"
          >
            <p className={r2.eyebrow}>Board Texture Math</p>
            <h2 className="sd-section-title">
              Flop Hit Notes And Equity Shifts
            </h2>
            <ul className={r2.list}>
              {matchup.flopHitNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>

          <section
            aria-label="Strategic Takeaways"
            className="sd-panel sd-tool-panel"
          >
            <p className={r2.eyebrow}>GTO Spot Guidance</p>
            <h2 className="sd-section-title">
              Strategic Takeaways
            </h2>
            <ul className={r2.list}>
              {matchup.strategicTakeaways.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        </div>

        <SmarterCalculatorSaveBar
          toolSlug={`odds-${matchup.slug}`}
          toolName={`${matchup.handA} Vs ${matchup.handB} Odds`}
          eyebrow="Free Equity Cloud Sync"
          title={`Save ${matchup.handA} Vs ${matchup.handB} To Your Free Cloud Account`}
          description="Sync Custom Preflop Matchups, Multiway Board Simulations And 107 Interactive GTO Training Drills Free."
          ctaLabel="Save Matchup Free"
          summaryText={`${matchup.handA} (${eqAPct}) Vs ${matchup.handB} (${eqBPct}) In ${matchup.gameLabel}`}
          redirectPath={canonicalPath}
          unlockKey={`tools-odds-${matchup.slug}`}
        />

        <SmarterHandPasteTeaser
          context={`odds-${matchup.slug}`}
          redirectPath={canonicalPath}
        />

        <section
          data-testid="internal-link-mesh"
          aria-label="Preflop Ranges, GTO Leak Finder, And Related Matchups"
          className="sd-panel sd-tool-related"
        >
          <p className={r2.eyebrow}>
            Connected GTO Tools &amp; Matchups
          </p>
          <h2 className="sd-section-title">
            Drill Preflop Ranges &amp; Sibling Equity Matchups
          </h2>
          <div className={r2.cards}>
            {resolvedLinkMesh.links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={r2.card + (item.kind === 'tool' ? ' ' + r2.cardTool : '')}
              >
                <span className={r2.cardEyebrow}>
                  {item.eyebrow}
                </span>
                <span className={r2.cardTitle}>
                  {item.label}
                </span>
                <span className={r2.cardNote}>
                  {item.description}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {mathInsights && (
          <section
            aria-label="Quantitative Pot Odds And Stack Depth Breakdown"
            data-testid="matchup-quantitative-math"
            className="sd-panel sd-tool-panel"
          >
            <p className={r2.eyebrow}>{mathInsights.edgeClassification}</p>
            <h2 className="sd-section-title">
              {matchup.handA} Vs {matchup.handB} Pot Odds, 100BB EV &amp; Stack-Depth Playbook
            </h2>
            <div className="sd-tool-metrics">
              <div className="sd-metric">
                <span className="sd-metric-label">
                  {matchup.handA} Break-Even Call Odds
                </span>
                <span className="sd-metric-value">
                  {mathInsights.breakEvenRatioA}
                </span>
                <span className="sd-metric-note">
                  Holds {mathInsights.favoriteHoldRate} All-In Showdowns
                </span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">
                  {matchup.handB} Break-Even Call Odds
                </span>
                <span className="sd-metric-value">
                  {mathInsights.breakEvenRatioB}
                </span>
                <span className="sd-metric-note">
                  Cracks {matchup.handA} {mathInsights.underdogCrackRate} Runouts
                </span>
              </div>
              <div className="sd-metric">
                <span className="sd-metric-label">
                  100BB All-In Pot EV Split
                </span>
                <span className="sd-metric-value sd-emphasis">
                  {mathInsights.evShareA100BB.toFixed(1)}<span className="sd-metric-unit">BB</span> Vs {mathInsights.evShareB100BB.toFixed(1)}<span className="sd-metric-unit">BB</span>
                </span>
                <span className="sd-metric-note">
                  Net EV For {matchup.handA}: {mathInsights.netEv100BB >= 0 ? '+' : ''}{mathInsights.netEv100BB.toFixed(2)} BB With 50BB Each In A 100BB Pot
                </span>
              </div>
            </div>
            <div className={r2.playbook}>
              {mathInsights.stackDepthPlaybook.map((row) => (
                <div key={row.depth} className={r2.sub}>
                  <p className={r2.subTitle}>
                    {row.depth}
                  </p>
                  <p>
                    <strong>{matchup.handA} Line:</strong> {row.favoritePlan}
                  </p>
                  <p>
                    <strong>{matchup.handB} Line:</strong> {row.underdogPlan}
                  </p>
                </div>
              ))}
            </div>
            <div className={r2.inlineLinks}>
              <span>Audited By:</span>
              <Link href={mathInsights.editorialDesk.href}>
                {mathInsights.editorialDesk.name}
              </Link>
              {mathInsights.recommendedComparisons.map((cmp) => (
                <Link key={cmp.href} href={cmp.href}>
                  {cmp.label}
                </Link>
              ))}
            </div>
          </section>
        )}

        <SmarterScheduleAlertBar
          variant="tool"
          label="Poker Odds Matchup"
          redirectPath="/tools/poker-odds-calculator"
        />
        <SmarterAccountUnlockGate
          variant="calculator-pro"
          context={`tools-odds-${matchup.slug}`}
          redirectPath={canonicalPath}
        />

        <FaqSection
          faqs={faqs}
          title={`${matchup.handA} Vs ${matchup.handB} Frequently Asked Questions`}
        />

        {related.length > 0 && (
          <section
            aria-label="Related Matchup Calculators"
            className="sd-panel sd-tool-related"
          >
            <p className={r2.eyebrow}>Explore More Matchups</p>
            <h2 className="sd-section-title">
              Related Hand-Vs-Hand Equity Calculators
            </h2>
            <div className={r2.cards}>
              {related.map((item) => (
                <Link
                  key={item.slug}
                  href={item.path}
                  className={r2.card}
                >
                  <span className={r2.cardTitle}>
                    {item.handA} Vs {item.handB}
                  </span>
                  <span className={r2.cardNote}>
                    {item.equityA.toFixed(2)}% Vs {item.equityB.toFixed(2)}%
                  </span>
                  <span className={r2.cardEyebrow}>
                    {item.gameLabel}
                  </span>
                </Link>
              ))}
            </div>
            <div className={r2.inlineLinks}>
              <Link href="/tools/poker-odds-calculator">
                Full Multiway Poker Odds Calculator
              </Link>
              <Link href="/compare/plo4-vs-plo5">
                PLO4 Vs PLO5 Equity And Variance Comparison
              </Link>
              <Link href="/tools">
                All Free Poker Tools And Calculators
              </Link>
            </div>
          </section>
        )}

        <CitationBacklinkBox
          title={`${matchup.handA} Vs ${matchup.handB} Preflop Odds`}
          canonicalPath={canonicalPath}
        />
      </ToolPageShell>
    </>
  );
}
