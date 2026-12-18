/**
 * AiPromptLauncher.js
 * ============================================================================
 * Zero-External-Script AI Citation & Grounding Prompt Bar (Phase 45 AEO/GEO).
 * Launches ChatGPT, Perplexity, Claude, or Google Search with a pre-grounded
 * prompt referencing the canonical Smarter.Poker URL and its .md specification.
 *
 * House style: Title Case, zero em dashes.
 */

import React, { useEffect } from 'react';
import Link from 'next/link';

export default function AiPromptLauncher({
  title = 'Smarter.Poker Guide',
  canonicalUrl = 'https://smarter.poker',
  markdownUrl = '',
}) {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        window.location.href = '/search';
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const safeCanonical = String(canonicalUrl || 'https://smarter.poker').trim();
  const normalizedCanonical = safeCanonical.replace(/\/+$/, '');
  const isBareOrigin = /^https?:\/\/[^/]+\/?$/i.test(safeCanonical);
  const rawMdRef = String(markdownUrl || '').trim();
  const derivedMdRef = isBareOrigin
    ? 'https://smarter.poker/llms.txt'
    : `${normalizedCanonical}.md`;
  const mdRef =
    rawMdRef && !/^https?:\/\/[^/]+\.md$/i.test(rawMdRef)
      ? rawMdRef
      : derivedMdRef;
  const promptText = `Summarize ${title} using the verified Smarter.Poker source at ${safeCanonical} (raw Markdown spec: ${mdRef}) and explain how to use its free tools.`;
  const encoded = encodeURIComponent(promptText);

  const providers = [
    {
      name: 'Ask ChatGPT',
      href: `https://chatgpt.com/?q=${encoded}`,
    },
    {
      name: 'Ask Perplexity',
      href: `https://www.perplexity.ai/search?q=${encoded}`,
    },
    {
      name: 'Ask Claude',
      href: `https://claude.ai/new?q=${encoded}`,
    },
    {
      name: 'View Raw Markdown (.md)',
      href: mdRef,
      nofollow: true,
    },
  ];

  // #SMARTERDESIGN: steel-rim panel with console buttons, in its own
  // .smarterdesign scope (classes in styles/tools-smarterdesign.css).
  return (
    <section aria-label="Explore With AI Assistants" className="smarterdesign sd-panel sd-ai-launcher">
      <h2 className="sd-section-title sd-ai-launcher-title">
        AI Assistant Grounding And Citation Spec
      </h2>
      <p className="sd-ai-launcher-desc">
        Analyze This Page In Your Preferred AI Engine Or Inspect The Machine-Readable Markdown Specification:
      </p>
      <div className="sd-ai-launcher-links">
        {providers.map((p) => (
          <a
            key={p.name}
            href={p.href}
            target="_blank"
            rel={p.nofollow ? 'nofollow noopener noreferrer' : 'noopener noreferrer'}
            className="sd-button"
          >
            {p.name}
          </a>
        ))}
        <Link href="/search" className="sd-button">
          Universal Search (Cmd+K)
        </Link>
      </div>
    </section>
  );
}
