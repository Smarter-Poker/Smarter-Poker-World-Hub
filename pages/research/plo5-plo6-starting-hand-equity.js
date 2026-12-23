/**
 * PLO5 and PLO6 starting-hand equity tables: original data.
 *
 * Every number comes from src/content/research/ploStartingHands.json, written by
 * scripts/research/plo-starting-hands/build.mjs. The sentences are built from
 * that same file (src/lib/research/ploStartingHands.mjs); none is typed here.
 */
import shell from '../../src/components/tools/ToolPageShell.module.css';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import data from '../../src/content/research/ploStartingHands.json';
import {
  PLO_HANDS_CSV, PLO_HANDS_DATE, PLO_HANDS_PATH, equityCell, pairName, ploHandFaqs, ploHandFindings, ploHandMethod,
  renderPloHandsMarkdown, straightName, suitName,
} from '../../src/lib/research/ploStartingHands.mjs';

const TITLE = 'PLO5 And PLO6 Starting Hand Equity Tables';
const DESCRIPTION = 'Win Rates For Every PLO5 And PLO6 Starting Hand Group By Pair And Suits, Heads-Up And Four-Way, With Sampling Error, Method And A Free CSV Download.';
const URL_ = `https://smarter.poker${PLO_HANDS_PATH}`;

export async function getServerSideProps({ req, res, query }) {
  if (query?.format === 'md' || String(req?.headers?.accept || '').includes('text/markdown')) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.write(renderPloHandsMarkdown(data));
    res.end();
    return { props: {} };
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}

function jsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        '@id': `${URL_}#dataset`,
        name: TITLE,
        description: DESCRIPTION,
        url: URL_,
        inLanguage: 'en-US',
        datePublished: PLO_HANDS_DATE,
        dateModified: PLO_HANDS_DATE,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        isAccessibleForFree: true,
        creator: { '@id': 'https://smarter.poker/#organization' },
        publisher: { '@id': 'https://smarter.poker/#organization' },
        measurementTechnique: 'Monte Carlo Simulation With A Fixed Seed; Hand Frequencies By Full Enumeration',
        variableMeasured: ['Heads-Up Equity', 'Four-Way Equity', 'Share Of Starting Hands'],
        distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `https://smarter.poker${PLO_HANDS_CSV}` }],
      },
      {
        '@type': 'FAQPage',
        mainEntity: ploHandFaqs(data).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Research', item: 'https://smarter.poker/research' },
          { '@type': 'ListItem', position: 3, name: TITLE, item: URL_ },
        ],
      },
    ],
  };
}

function GameTables({ game, g }) {
  const label = game.toUpperCase();
  const suits = [...new Set(g.classes.map((c) => c.suits))].sort();
  const pairs = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 13];
  const worst = Math.max(...g.classes.flatMap((c) => [c.headsUpError, c.fourWayError]));
  return (
    <>
      <section aria-labelledby={`${game}-pairs`} className="sd-panel sd-tool-panel">
        <h2 id={`${game}-pairs`} className="sd-section-title">{label} Equity By Pair And Suits</h2>
        <p>
          Each Cell Shows Heads-Up Then Four-Way Equity Against Random Hands. The Margin Is At Most {worst.toFixed(2)} Points.
        </p>
        <div className="sd-tool-table-frame">
          <table className="sd-tool-table sd-stack">
            <thead>
              <tr>
                <th scope="col">Highest Pair</th>
                <th scope="col">Share Of Hands</th>
                {suits.map((s) => <th key={s} scope="col">{suitName(s)}</th>)}
              </tr>
            </thead>
            <tbody>
              {pairs.map((pair) => {
                const row = g.classes.filter((c) => c.pair === pair);
                return (
                  <tr key={pair}>
                    <td className="sd-cell-head" data-label="Highest Pair">{pairName(pair)}</td>
                    <td data-label="Share Of Hands">{row.reduce((sum, c) => sum + c.share, 0).toFixed(2)}%</td>
                    {suits.map((s) => (
                      <td key={s} data-label={suitName(s)} className="sd-cell-value">{equityCell(row.find((c) => c.suits === s))}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby={`${game}-runs`} className="sd-panel sd-tool-panel">
        <h2 id={`${game}-runs`} className="sd-section-title">{label} Straight Runs</h2>
        <p>{g.holeCards} Cards In A Row With Random Suits.</p>
        <div className="sd-tool-table-frame">
          <table className="sd-tool-table sd-stack">
            <thead><tr><th scope="col">Hand</th><th scope="col">Heads-Up</th><th scope="col">Four-Way</th></tr></thead>
            <tbody>
              {g.straights.map((s) => (
                <tr key={s.high}>
                  <td className="sd-cell-head" data-label="Hand">{straightName(s.high, g.holeCards)}</td>
                  <td className="sd-cell-value" data-label="Heads-Up">{s.headsUp.toFixed(2)}%</td>
                  <td className="sd-cell-value" data-label="Four-Way">{s.fourWay.toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export default function PloStartingHandEquityPage() {
  return (
    <>
      <SEOHead
        title={TITLE}
        description={DESCRIPTION}
        canonical={PLO_HANDS_PATH}
        ogType="article"
        ogImage={`/api/og/tool-card?tool=research&title=${encodeURIComponent(TITLE)}&subtitle=${encodeURIComponent('Heads-Up And Four-Way Win Rates With A Free CSV')}`}
        jsonLd={jsonLd()}
      />
      <UniversalHeader pageDepth={2} />
      <div className={`smarterdesign sd-tool-page ${shell.page}`}>
        <main id="main-content" className={`sd-tool-main ${shell.main}`}>
          <nav aria-label="Breadcrumb" style={{ marginBottom: 14 }}>
            <Link href="/">Smarter.Poker</Link> / <Link href="/research">Research</Link> / <span aria-current="page">PLO5 And PLO6 Hands</span>
          </nav>
          <section className="sd-panel sd-tool-panel">
            <h1 className={`sd-tool-h1 ${shell.h1}`}>{TITLE}</h1>
            <p className="sd-tool-lead">
              How Often Each Kind Of Five-Card And Six-Card Omaha Hand Wins, Heads-Up And Four-Way, Measured Over {data.games.plo5.deals.toLocaleString('en-US')} Deals Per Game.
            </p>
            <ul>{ploHandFindings(data).map((f) => <li key={f}>{f}</li>)}</ul>
            <div className="sd-tool-links">
              <a href={PLO_HANDS_CSV} download className="sd-button sd-primary">Download The CSV</a>
              <Link href="/tools/poker-odds-calculator?game=plo5" className="sd-button">Run A PLO5 Hand</Link>
              <Link href="/tools/poker-odds-calculator?game=plo6" className="sd-button">Run A PLO6 Hand</Link>
            </div>
          </section>

          {Object.entries(data.games).map(([game, g]) => <GameTables key={game} game={game} g={g} />)}

          <section id="method" aria-labelledby="method-title" className="sd-panel sd-tool-panel">
            <h2 id="method-title" className="sd-section-title">How It Was Measured</h2>
            <ul>{ploHandMethod(data).map((m) => <li key={m}>{m}</li>)}</ul>
          </section>

          <section aria-labelledby="faq-title" className="sd-panel sd-tool-panel">
            <h2 id="faq-title" className="sd-section-title">Questions</h2>
            {ploHandFaqs(data).map((f) => <div key={f.q}><h3>{f.q}</h3><p>{f.a}</p></div>)}
          </section>

          <section aria-labelledby="more-title" className="sd-panel sd-tool-related">
            <h2 id="more-title" className="sd-section-title">More Omaha Math</h2>
            <div className="sd-tool-links">
              <Link href="/tools/plo-matchups/plo5-double-suited-aces" className="sd-button">PLO5 Aces Vs A Rundown</Link>
              <Link href="/tools/plo-matchups/plo4-vs-plo5-equity-run-closer" className="sd-button">Why PLO5 Runs Closer</Link>
              <Link href="/tools/plo-outs-calculator" className="sd-button">PLO Outs Calculator</Link>
              <Link href="/research/pot-limit-omaha-plo4-plo5-plo6-equity-and-variance-study" className="sd-button">PLO Hand Counts</Link>
              <Link href="/tools/embeds" className="sd-button">Put The Calculator On Your Site</Link>
            </div>
          </section>

          <SmarterAccountUnlockGate variant="dataset-export" context="plo-starting-hands" redirectPath="/tools/poker-odds-calculator?game=plo5" />

          <CitationBacklinkBox title={TITLE} canonicalUrl={URL_} badgeType="research" badgeLabel="Original Data" badgeValue="PLO5 And PLO6" summary={DESCRIPTION} slug="plo5-plo6-starting-hand-equity" />
        </main>
      </div>
    </>
  );
}
