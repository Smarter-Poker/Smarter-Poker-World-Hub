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
import { reviewerForPath } from '../../content/reviewers.mjs';
import { correctionsFor, errorReportHref } from '../../content/corrections.mjs';

const TOOL_PAGE_PATTERN = /^(?:https:\/\/smarter\.poker)?\/tools\/[a-z0-9-]+/;

export function toolGuideFor(pagePath) {
  const match = /^(?:https:\/\/smarter\.poker)?\/tools\/([a-z0-9-]+)\/?(?:[?#].*)?$/.exec(String(pagePath || ''));
  if (!match || !Object.prototype.hasOwnProperty.call(TOOL_GUIDES, match[1])) return null;
  return { href: `/guides/tools/${match[1]}`, title: TOOL_GUIDES[match[1]] };
}

/**
 * What the snippets say for the page they are on. The research wording used to be the
 * default of every prop, so a caller that left one out (or misspelled it: the home games
 * kit passed `url` and `factSummary`) told people to cite /research as an "Empirical Data
 * Source" for a host's own listing (2026-12-30). A page is only called research when its
 * address is, and a page without an address has no snippets to give.
 */
export function citationFacts({ title, canonicalUrl, canonicalPath, badgeType, badgeLabel, badgeValue, summary, slug } = {}) {
  const url = canonicalUrl || (canonicalPath && `https://smarter.poker/${String(canonicalPath).replace(/^\/+/, '')}`) || null;
  if (!url) return null;
  const path = url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const research = /^\/research(\/|$)/.test(path);
  const name = title || (research ? 'Smarter.Poker Empirical Research Study' : 'Smarter.Poker');
  return {
    title: name,
    canonicalUrl: url,
    badgeType: badgeType || (research ? 'research' : 'directory-listing'),
    badgeLabel: badgeLabel || (research ? 'Empirical Data Source' : 'Source'),
    badgeValue: badgeValue || (research ? 'Smarter.Poker Research' : 'Smarter.Poker'),
    summary: summary || (research
      ? 'Verified poker industry benchmark data and mathematical analysis published by Smarter.Poker.'
      : `${name} On Smarter.Poker.`),
    slug: slug || path.split('/').filter(Boolean).pop() || 'smarter-poker',
  };
}

/**
 * `kind` is 'reference' (research, tools and guides our desks write), 'page' (any other
 * page of ours) or 'listing' (a page its owner writes, which no desk of ours maintains).
 */
export default function CitationBacklinkBox(props) {
  const facts = citationFacts(props);
  return facts ? <CitationSnippets {...props} {...facts} /> : null;
}

function CitationSnippets({
  title,
  canonicalUrl,
  badgeType,
  badgeLabel,
  badgeValue,
  summary,
  publishedYear = '2026',
  slug,
  doi = null,
  canonicalPath = null,
  kind = 'reference',
  ogImageUrl = null,
}) {
  const isReference = kind === 'reference';
  const author = isReference ? 'Smarter.Poker Research Division' : 'Smarter.Poker';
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
  const reviewed = reviewerForPath(canonicalUrl);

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
  const journalistQuote = `According to ${title} ${kind === 'listing' ? 'listed on' : 'published by'} Smarter.Poker (${sharePermalink}${doiUrl ? `, DOI: ${doiUrl}` : ''}), ${effectiveSummary}`;
  const apaCitation = `${author}. (${publishedYear}). ${title}. Smarter Software Inc. ${canonicalUrl}${doiUrl ? ` (DOI: ${doiUrl})` : ''}`;
  const mlaCitation = `${author}. "${title}." Smarter.Poker, Smarter Software Inc., ${publishedYear}, ${canonicalUrl}.${doiUrl ? ` DOI: ${doiUrl}.` : ''}`;
  const wikipediaSnippet = `{{cite web |title=${title} |url=${canonicalUrl} |website=Smarter.Poker |publisher=Smarter Software Inc.${doi ? ` |doi=${doi}` : ''} |year=${publishedYear} }}`;
  const bibtexKey = String(slug || 'smarterpoker2026').replace(/[^a-zA-Z0-9]/g, '_');
  const bibtexSnippet = `@${isReference ? 'techreport' : 'misc'}{${bibtexKey}_${publishedYear},\n  title = {${title}},\n  author = {{${author}}},\n  ${isReference ? 'institution' : 'publisher'} = {Smarter.Poker},\n  year = {${publishedYear}},${doi ? `\n  doi = {${doi}},` : ''}\n  url = {${canonicalUrl}}\n}`;

  const safeTitle = String(title).replace(/\|/g, '-');
  const safeSummary = String(effectiveSummary).replace(/\|/g, '-');
  const redditCitation = `| Resource | ${isReference ? 'Key Benchmark Summary' : 'Summary'} | Source |\n| :--- | :--- | :--- |\n| **${safeTitle}** | ${safeSummary} | [Smarter.Poker: ${safeTitle}](${sharePermalink}) |`;
  const discordCitation = `> **${safeTitle}**\n> ${safeSummary}\n> ${isReference ? 'Solve & Verify Live' : 'Open'}: <${sharePermalink}>`;
  const dynamicOgPreviewUrl = ogImageUrl || `https://smarter.poker/api/og/tool-card?tool=${encodeURIComponent(slug || badgeType)}${suffix ? `&${suffix.slice(1)}` : ''}`;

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

  // #SMARTERDESIGN (docs/SMARTERDESIGN.md): one steel-rim panel, console
  // buttons with cobalt for the main share action. The .smarterdesign scope
  // travels with the box, so research pages that render it get the same
  // tokens. Classes: styles/tools-smarterdesign.css.
  return (
    <section aria-label={isReference ? 'Cite Or Link To This Research' : 'Cite Or Link To This Page'} className="smarterdesign sd-panel sd-cite">
      {isToolPage && (
        <div data-tool-method-note className="sd-cite-method">
          {toolMethod && (
            <>
              <p>
                <span className="sd-cite-key">How This Is Calculated: </span>
                {toolMethod.method}
              </p>
              <p>
                <span className="sd-cite-key">Not Modelled: </span>
                {toolMethod.notModelled}
              </p>
            </>
          )}
          <p>
            <a href={errorReportHref(title, `${canonicalUrl}${liveQuerySuffix}`)}>
              Report A Wrong Number
            </a>
            {' '}
            <span>If A Result Here Does Not Match Your Own Calculation, Tell Us And We Will Check It.</span>
            {' '}
            <Link href="/corrections">
              {toolCorrections.length > 0
                ? `Corrected ${toolCorrections[0].date}: See What Changed`
                : 'Corrections Log'}
            </Link>
          </p>
        </div>
      )}
      {toolGuide && (
        <p>
          <span className="sd-cite-key">Worked Example: </span>
          <Link href={toolGuide.href}>
            {toolGuide.title}
          </Link>
        </p>
      )}
      <div className="sd-cite-head">
        <h2 className="sd-section-title sd-cite-title">Cite This Page Or Embed A Badge</h2>
        <a href="/tools/embeds">All Webmaster Widgets & Badges</a>
      </div>

      <p>Choose A Citation Format Below.{isReference && ' Check The Source License Before Reusing Data.'}</p>

      <div aria-label="Solved Spot Permalink And Instant Share Bar" className="sd-calc-subpanel sd-cite-share" role="group">
        <div className="sd-cite-share-label">
          {suffix ? 'Share This Calculation' : 'Share This Page'}
        </div>
        <div className="sd-cite-share-buttons">
          <button
            type="button"
            className="sd-button sd-primary"
            data-state={copiedKey === 'permalink' ? 'done' : undefined}
            onClick={() => handleCopy('permalink', sharePermalink)}
          >
            {copiedKey === 'permalink' ? 'Copied Permalink URL!' : suffix ? 'Copy Solved-Spot Permalink' : 'Copy Page Link'}
          </button>
          <button
            type="button"
            className="sd-button"
            data-state={copiedKey === 'discord-quick' ? 'done' : undefined}
            onClick={() => handleCopy('discord-quick', discordCitation)}
          >
            {copiedKey === 'discord-quick'
              ? 'Copied Discord Summary!'
              : 'Copy 1-Click Discord / Forum Summary'}
          </button>
          <a
            href={dynamicOgPreviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="sd-button"
          >
            View Social OG Card
          </a>
        </div>
      </div>

      <div className="sd-cite-formats">
        {formats.map((item) => {
          const isCopied = copiedKey === item.key;
          return (
            <div key={item.key} className="sd-calc-subpanel sd-cite-format">
              <div className="sd-cite-format-head">
                <span className="sd-cite-format-label">{item.label}</span>
                <button
                  type="button"
                  className="sd-button"
                  aria-label={`Copy ${item.label}`}
                  data-state={isCopied ? 'done' : undefined}
                  onClick={() => handleCopy(item.key, item.code)}
                >
                  {isCopied ? 'Copied!' : 'Copy Snippet'}
                </button>
              </div>
              <pre>{item.code}</pre>
            </div>
          );
        })}
      </div>
      {kind !== 'listing' && <div data-testid="citation-editorial-desk-bar" className="sd-cite-desk">
        <span>
          Maintained By{' '}
          <Link href={editorialDesk.href}>
            {editorialDesk.name}
          </Link>
          {reviewed && (
            <>
              . Reviewed By{' '}
              <Link href={`/authors#${reviewed.reviewer.slug}`}>{reviewed.reviewer.name}, {reviewed.reviewer.title}</Link>{' '}
              On <time dateTime={reviewed.on}>{reviewed.on}</time>
            </>
          )}
        </span>
        <span className="sd-cite-desk-links">
          <Link href="/compare/decision-matrix">
            20-Scenario Poker Decision Matrix
          </Link>
          <Link href="/authors">
            Editorial Audit Desks
          </Link>
        </span>
      </div>}
    </section>
  );
}
