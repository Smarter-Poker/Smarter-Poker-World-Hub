/**
 * CitationBacklinkBox.js
 * ============================================================================
 * Zero-External-Script One-Click Citation, HTML Backlink, SVG Authority Badge,
 * Journalist Quote, and BibTeX Attribution Box for Research Reports & Tools.
 *
 * House style: Title Case, zero em dashes.
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { copySource, escapeHtml, resolveEditorialDeskByPath, spotSuffix } from '../../lib/seo/authorityLinkGraph.mjs';
// The solved-spot engine (~90KB of source) is loaded on demand. It only
// produces a result for a URL that carries a spot in its query string; for a
// bare URL, which is every server render and most visits, every tool key
// returns no validated spot and the box shows its static summary. Importing it
// up front made every page that renders this box ship the whole engine at
// first load (e2e/mobile-budget.spec.ts: /hub/poker-tools). 2026-11-28.
const loadSolvedSpotEngine = () => import('../../lib/seo/solvedSpotEngine');
// Every /tools/<slug> page renders this box, so this is the one place that
// links a calculator to its worked guide on /guides/tools/<slug>. The map is
// written by scripts/sync-guides-content.mjs from the guides themselves, so a
// tool without a guide shows nothing and a guide that is removed takes its
// link with it. Law: __tests__/the-guides-live-on-smarter-poker.law.test.mjs
import TOOL_GUIDES from '../../content/field-guides/tool-guides.json';
// A tool page also states how its numbers are computed, links its
// corrections, and offers a way to report a wrong number. One place, so no
// calculator can ship without them. Law:
// __tests__/tool-pages-state-their-method.law.test.mjs
import { toolMethodFor } from '../../content/tools/toolMethods.mjs';
import { correctionsFor, errorReportHref } from '../../content/corrections.mjs';

const TOOL_PAGE_PATTERN = /^(?:https:\/\/smarter\.poker)?\/tools\/[a-z0-9-]+/;

export function toolGuideFor(pagePath) {
  const match = /^(?:https:\/\/smarter\.poker)?\/tools\/([a-z0-9-]+)\/?(?:[?#].*)?$/.exec(String(pagePath || ''));
  if (!match || !Object.prototype.hasOwnProperty.call(TOOL_GUIDES, match[1])) return null;
  return { href: `/guides/tools/${match[1]}`, title: TOOL_GUIDES[match[1]] };
}

export default function CitationBacklinkBox({
  title = 'Smarter.Poker Empirical Research Study',
  canonicalUrl = 'https://smarter.poker/research',
  badgeType = 'research',
  badgeLabel = 'Empirical Data Source',
  badgeValue = 'Smarter.Poker Research',
  summary = 'Verified poker industry benchmark data and mathematical analysis published by Smarter.Poker.',
  publishedYear = '2026',
  slug = 'smarter-poker-study',
  doi = null,
  canonicalPath = null,
}) {
  const toolGuide = toolGuideFor(canonicalPath || canonicalUrl);
  const isToolPage = TOOL_PAGE_PATTERN.test(String(canonicalPath || canonicalUrl || ''));
  const toolMethod = toolMethodFor(canonicalPath || canonicalUrl);
  const toolCorrections = isToolPage ? correctionsFor(canonicalPath || canonicalUrl) : [];
  const [copiedKey, setCopiedKey] = useState(null);
  const [liveQuerySuffix, setLiveQuerySuffix] = useState('');
  const [solution, setSolvedSpot] = useState(null);

  useEffect(() => {
    const syncSearchFromLocation = () => {
      if (typeof window !== 'undefined' && window.location) {
        const rawSearch = String(window.location.search || '');
        if (rawSearch.length > 1 && !rawSearch.includes('embed=true')) {
          setLiveQuerySuffix(rawSearch);
        } else {
          setLiveQuerySuffix('');
        }
      }
    };
    syncSearchFromLocation();
    if (typeof window !== 'undefined') {
      window.addEventListener('smarterpoker:urlchange', syncSearchFromLocation);
      window.addEventListener('popstate', syncSearchFromLocation);
      return () => {
        window.removeEventListener('smarterpoker:urlchange', syncSearchFromLocation);
        window.removeEventListener('popstate', syncSearchFromLocation);
      };
    }
    return undefined;
  }, []);

  const editorialDesk = resolveEditorialDeskByPath(canonicalUrl);

  const solvedSpotKey = slug || badgeType;
  useEffect(() => {
    if (!liveQuerySuffix.startsWith('?')) {
      setSolvedSpot(null);
      return undefined;
    }
    let live = true;
    const params = {};
    new URLSearchParams(liveQuerySuffix.slice(1)).forEach((v, k) => { params[k] = v; });
    loadSolvedSpotEngine()
      .then((engine) => { if (live) setSolvedSpot({ key: solvedSpotKey, query: liveQuerySuffix, spot: engine.computeValidatedSolvedSpot(solvedSpotKey, params) }); })
      .catch(() => { if (live) setSolvedSpot(null); });
    return () => { live = false; };
  }, [liveQuerySuffix, solvedSpotKey]);
  const solvedSpot = solution?.key === solvedSpotKey && solution.query === liveQuerySuffix ? solution.spot : null;
  const suffix = spotSuffix(solvedSpot);
  const sharePermalink = suffix && !canonicalUrl.includes('?') ? canonicalUrl + suffix : canonicalUrl;
  const effectiveSummary = solvedSpot?.hasValidatedSpot && solvedSpot.summaryText
    ? solvedSpot.summaryText
    : summary;
  const effectiveBadgeValue = solvedSpot?.hasValidatedSpot && solvedSpot.statValue
    ? solvedSpot.statValue
    : badgeValue;

  const badgeUrl = `https://smarter.poker/api/seo/badge?type=${encodeURIComponent(badgeType)}&label=${encodeURIComponent(badgeLabel)}&value=${encodeURIComponent(effectiveBadgeValue)}`;

  const htmlBacklink = `<a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener">${escapeHtml(title)} (Smarter.Poker)</a>`;
  const htmlBadgeSnippet = `<a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener" title="${escapeHtml(title)}"><img src="${escapeHtml(badgeUrl)}" alt="${escapeHtml(badgeLabel)}: ${escapeHtml(effectiveBadgeValue)}" height="28" /></a>`;
  const markdownSnippet = `[${title} (${effectiveBadgeValue})](${sharePermalink})`;
  const bbcodeSnippet = `[url=${sharePermalink}]${title} (${effectiveBadgeValue})[/url]`;
  const doiUrl = doi ? `https://doi.org/${doi}` : null;
  const journalistQuote = `According to ${title} published by Smarter.Poker (${sharePermalink}${doiUrl ? `, DOI: ${doiUrl}` : ''}), ${effectiveSummary}`;
  const apaCitation = `Smarter.Poker Research Division. (${publishedYear}). ${title}. Smarter Software Inc. ${canonicalUrl}${doiUrl ? ` (DOI: ${doiUrl})` : ''}`;
  const mlaCitation = `Smarter.Poker Research Division. "${title}." Smarter.Poker, Smarter Software Inc., ${publishedYear}, ${canonicalUrl}.${doiUrl ? ` DOI: ${doiUrl}.` : ''}`;
  const wikipediaSnippet = `{{cite web |title=${title} |url=${canonicalUrl} |website=Smarter.Poker |publisher=Smarter Software Inc.${doi ? ` |doi=${doi}` : ''} |year=${publishedYear} }}`;
  const bibtexKey = String(slug || 'smarterpoker2026').replace(/[^a-zA-Z0-9]/g, '_');
  const bibtexSnippet = `@techreport{${bibtexKey}_${publishedYear},\n  title = {${title}},\n  author = {{Smarter.Poker Research Division}},\n  institution = {Smarter.Poker},\n  year = {${publishedYear}},${doi ? `\n  doi = {${doi}},` : ''}\n  url = {${canonicalUrl}}\n}`;

  const safeTitle = String(title || 'Smarter.Poker Quantitative Poker Research').replace(/\|/g, '-');
  const safeSummary = String(effectiveSummary || 'Verified poker industry benchmark data and mathematical analysis published by Smarter.Poker.').replace(/\|/g, '-');
  const redditCitation = `| Resource | Key Benchmark Summary | Source |\n| :--- | :--- | :--- |\n| **${safeTitle}** | ${safeSummary} | [Smarter.Poker: ${safeTitle}](${sharePermalink}) |`;
  const discordCitation = `> **${safeTitle}**\n> ${safeSummary}\n> Solve & Verify Live: <${sharePermalink}>`;
  const dynamicOgPreviewUrl = `https://smarter.poker/api/og/tool-card?tool=${encodeURIComponent(slug || badgeType)}${suffix ? `&${suffix.slice(1)}` : ''}`;

  const formats = [
    {
      key: 'html',
      label: 'HTML Contextual Backlink',
      code: htmlBacklink,
      value: htmlBacklink,
    },
    {
      key: 'badge',
      label: 'SVG Authority Badge Embed',
      code: htmlBadgeSnippet,
      value: htmlBadgeSnippet,
    },
    {
      key: 'markdown',
      label: 'Markdown / Substack Citation',
      code: markdownSnippet,
      value: markdownSnippet,
    },
    {
      key: 'reddit',
      label: 'Reddit Table & Link',
      code: redditCitation,
      value: redditCitation,
    },
    {
      key: 'discord',
      label: 'Discord Quote & Link',
      code: discordCitation,
      value: discordCitation,
    },
    {
      key: 'bbcode',
      label: 'Forum BBCode (TwoPlusTwo / CardsChat)',
      code: bbcodeSnippet,
      value: bbcodeSnippet,
    },
    {
      key: 'wikipedia',
      label: 'Wikipedia / MediaWiki Citation ({{cite web}})',
      code: wikipediaSnippet,
      value: wikipediaSnippet,
    },
    {
      key: 'press',
      label: 'Journalist / Media Attribution Quote',
      code: journalistQuote,
      value: journalistQuote,
    },
    {
      key: 'apa',
      label: 'APA 7th Edition Academic Citation (With DOI)',
      code: apaCitation,
      value: apaCitation,
    },
    {
      key: 'mla',
      label: 'MLA 9th Edition Citation (With DOI)',
      code: mlaCitation,
      value: mlaCitation,
    },
    {
      key: 'bibtex',
      label: 'Academic / Game Theory BibTeX',
      code: bibtexSnippet,
      value: bibtexSnippet,
    },
  ];

  const handleCopy = async (key, text) => {
    setCopiedKey(null);
    if (!(await copySource(text, navigator.clipboard))) {
      window.prompt('Copy This Text Manually', text);
      return;
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(current => current === key ? null : current), 2200);
    try {
      if (typeof fetch === 'function') {
        fetch(
          `/api/seo/referral-stats?event=record&category=solved_spot_shares&item=${encodeURIComponent(slug || key)}&source=citation-box`,
          { method: 'POST', keepalive: true }
        ).catch(() => {});
      }
    } catch {
      // Ignore telemetry error
    }
  };

  return (
    <section
      aria-label="Cite Or Link To This Research"
      style={{
        marginTop: 28,
        marginBottom: 28,
        padding: '22px 24px',
        background:
          'radial-gradient(120% 70% at 50% -10%, #1b426e 0%, transparent 62%), linear-gradient(160deg, #15293e 0%, #0a1a2b 44%, #040d18 100%)',
        border: '6px solid transparent',
        borderImage: "url('/images/smarterdesign/chrome-readout.webp') 21 / 8px stretch",
        borderRadius: 0,
        boxShadow: '0 14px 28px rgba(0, 0, 0, 0.65), 0 0 0 1px #02070d',
      }}
    >
      {isToolPage && (
        <div data-tool-method-note style={{ margin: '0 0 16px', paddingBottom: 14, borderBottom: '1px solid rgba(148, 163, 184, 0.25)' }}>
          {toolMethod && (
            <>
              <p style={{ margin: '0 0 6px', fontSize: 14, lineHeight: 1.55, color: '#dce7f3' }}>
                <span style={{ fontWeight: 700, color: '#94a3b8' }}>How This Is Calculated: </span>
                {toolMethod.method}
              </p>
              <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.55, color: '#b6c4d6' }}>
                <span style={{ fontWeight: 700, color: '#94a3b8' }}>Not Modelled: </span>
                {toolMethod.notModelled}
              </p>
            </>
          )}
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: '#b6c4d6' }}>
            <a
              href={errorReportHref(title, `${canonicalUrl}${liveQuerySuffix}`)}
              style={{ color: '#38bdf8', fontWeight: 700 }}
            >
              Report A Wrong Number
            </a>
            {' '}
            <span>If A Result Here Does Not Match Your Own Calculation, Tell Us And We Will Check It.</span>
            {' '}
            <Link href="/corrections" style={{ color: '#38bdf8', fontWeight: 700 }}>
              {toolCorrections.length > 0
                ? `Corrected ${toolCorrections[0].date}: See What Changed`
                : 'Corrections Log'}
            </Link>
          </p>
        </div>
      )}
      {toolGuide && (
        <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.5, color: '#dce7f3' }}>
          <span style={{ fontWeight: 700, color: '#94a3b8' }}>Worked Example: </span>
          <Link href={toolGuide.href} style={{ color: '#38bdf8', fontWeight: 700 }}>
            {toolGuide.title}
          </Link>
        </p>
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: '#38bdf8',
          }}
        >
          Cite This Page Or Embed A Badge
        </div>
        <a
          href="/tools/embeds"
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: '#60a5fa',
            textDecoration: 'none',
          }}
        >
          All Webmaster Widgets & Badges
        </a>
      </div>

      <p style={{ margin: '0 0 14px 0', fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
        Choose A Citation Format Below. Check The Source License Before Reusing Data.
      </p>

      <div
        aria-label="Solved Spot Permalink And Instant Share Bar"
        style={{
          marginBottom: 16,
          padding: '12px 14px',
          background: '#050d17',
          border: '1px solid #2b4663',
          borderRadius: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>
          {suffix ? 'Share This Calculation' : 'Share This Page'}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            onClick={() => handleCopy('permalink', sharePermalink)}
            style={{
              background: copiedKey === 'permalink' ? '#059669' : 'linear-gradient(180deg, #1f6feb 0%, #11449e 100%)',
              color: '#ffffff',
              border: '1px solid #5bc0ff',
              borderRadius: 0,
              padding: '8px 12px',
              minHeight: 38,
              fontSize: 11.5,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {copiedKey === 'permalink' ? 'Copied Permalink URL!' : suffix ? 'Copy Solved-Spot Permalink' : 'Copy Page Link'}
          </button>
          <button
            type="button"
            onClick={() => handleCopy('discord-quick', discordCitation)}
            style={{
              background: copiedKey === 'discord-quick' ? '#059669' : 'linear-gradient(180deg, #172b42 0%, #0b1827 100%)',
              color: '#f2f7ff',
              border: '1px solid #3f5d7b',
              borderRadius: 0,
              padding: '8px 12px',
              minHeight: 38,
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {copiedKey === 'discord-quick'
              ? 'Copied Discord Summary!'
              : 'Copy 1-Click Discord / Forum Summary'}
          </button>
          <a
            href={dynamicOgPreviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: '#081626',
              color: '#86daff',
              border: '1px solid #2b4663',
              borderRadius: 0,
              padding: '8px 10px',
              minHeight: 38,
              fontSize: 11.5,
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            View Social OG Card
          </a>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {formats.map((item) => {
          const isCopied = copiedKey === item.key;
          return (
            <div
              key={item.key}
              style={{
                background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
                border: '1px solid #2b4663',
                borderRadius: 0,
                padding: '10px 12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>
                  {item.label}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(item.key, item.code)}
                  style={{
                    background: isCopied ? '#059669' : 'linear-gradient(180deg, #1f6feb 0%, #11449e 100%)',
                    color: '#ffffff',
                    border: '1px solid #5bc0ff',
                    borderRadius: 0,
                    padding: '5px 12px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isCopied ? 'Copied!' : 'Copy Snippet'}
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  fontSize: 12,
                  color: '#86daff',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                  lineHeight: 1.45,
                }}
              >
                {item.code}
              </pre>
            </div>
          );
        })}
      </div>
      <div
        data-testid="citation-editorial-desk-bar"
        style={{
          marginTop: 14,
          paddingTop: 12,
          borderTop: '1px solid #1e3a5f',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          fontSize: 12.5,
        }}
      >
        <span style={{ color: '#94a3b8' }}>
          Audited By{' '}
          <Link href={editorialDesk.href} style={{ color: '#86daff', fontWeight: 700, textDecoration: 'none' }}>
            {editorialDesk.name}
          </Link>
        </span>
        <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 14 }}>
          <Link href="/compare/decision-matrix" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>
            20-Scenario Poker Decision Matrix
          </Link>
          <Link href="/authors" style={{ color: '#cbd5e1', fontWeight: 600, textDecoration: 'none' }}>
            Editorial Audit Desks
          </Link>
        </span>
      </div>
    </section>
  );
}
