import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  POKER_GLOSSARY_INLINE,
  extractPokerGlossaryTerms,
} from '../../../lib/training/wave16Core.mjs';
import { questionCardTokens } from '../../../lib/training/questionPresentation.mjs';
import { QuestionCards } from './QuestionCardText';

const GLOSSARY_BASE_PATH = '/hub/training/glossary';

function normalizeGlossaryEntries(rawGlossary) {
  const rawList = Array.isArray(rawGlossary)
    ? rawGlossary
    : rawGlossary && typeof rawGlossary === 'object'
      ? Object.entries(rawGlossary).map(([key, value]) => {
          if (value && typeof value === 'object') {
            return {
              term: value.term || value.label || value.title || key,
              slug: value.slug || String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
              definition: value.definition || value.summary || value.description || '',
              aliases: Array.isArray(value.aliases) ? value.aliases : [],
            };
          }
          return {
            term: key,
            slug: String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
            definition: String(value || ''),
            aliases: [],
          };
        })
      : [];

  return rawList
    .map((entry) => {
      const term = String(entry?.term || entry?.label || '').trim();
      const slug = String(
        entry?.slug || term.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      ).trim();
      const definition = String(entry?.shortDef || entry?.definition || entry?.summary || '').trim();
      const aliases = Array.isArray(entry?.aliases)
        ? entry.aliases.map((a) => String(a || '').trim()).filter(Boolean)
        : [];
      return { term, slug, definition, aliases };
    })
    .filter((entry) => entry.term && entry.slug);
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function segmentTextByGlossary(text, entries) {
  const input = String(text || '');
  if (!input || !entries.length) return [{ type: 'text', value: input }];

  const lookup = new Map();
  const patterns = [];
  for (const entry of entries) {
    const variants = [entry.term, ...(entry.aliases || [])];
    for (const variant of variants) {
      const clean = String(variant || '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (!lookup.has(lower)) {
        lookup.set(lower, entry);
        patterns.push(clean);
      }
    }
  }
  if (!patterns.length) return [{ type: 'text', value: input }];

  patterns.sort((a, b) => b.length - a.length);
  const regex = new RegExp(`(?<![A-Za-z0-9])(${patterns.map(escapeRegExp).join('|')})(?![A-Za-z0-9])`, 'gi');

  const segments = [];
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }
    const matchedText = match[0];
    const entry = lookup.get(matchedText.toLowerCase());
    if (entry) {
      segments.push({ type: 'term', value: matchedText, entry });
    } else {
      segments.push({ type: 'text', value: matchedText });
    }
    lastIndex = match.index + matchedText.length;
  }
  if (lastIndex < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

export default function ArenaGlossaryText({ text }) {
  const [activeKey, setActiveKey] = useState(null);
  const containerRef = useRef(null);

  const normalizedText = String(text || '');

  const glossaryEntries = useMemo(() => {
    const baseEntries = normalizeGlossaryEntries(POKER_GLOSSARY_INLINE);
    if (typeof extractPokerGlossaryTerms === 'function') {
      try {
        const extracted = extractPokerGlossaryTerms(normalizedText);
        if (Array.isArray(extracted) && extracted.length > 0) {
          const extra = normalizeGlossaryEntries(extracted);
          const merged = new Map();
          for (const item of baseEntries) merged.set(item.slug, item);
          for (const item of extra) {
            if (!merged.has(item.slug)) merged.set(item.slug, item);
          }
          return Array.from(merged.values());
        }
      } catch (_) {
        // Fallback to normalized POKER_GLOSSARY_INLINE catalog
      }
    }
    return baseEntries;
  }, [normalizedText]);

  const activeEntry = useMemo(() => {
    if (!activeKey) return null;
    const slug = activeKey.split('::')[0];
    return glossaryEntries.find((e) => e.slug === slug) || null;
  }, [activeKey, glossaryEntries]);

  useEffect(() => {
    setActiveKey(null);
  }, [normalizedText]);

  useEffect(() => {
    if (!activeKey || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setActiveKey(null);
      }
    };
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setActiveKey(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [activeKey]);

  const cardTokens = useMemo(() => questionCardTokens(normalizedText), [normalizedText]);

  return (
    <span ref={containerRef} data-arena-glossary-text="true" style={{ position: 'relative' }}>
      {cardTokens.map((token, tokenIdx) => {
        if (token.cards) {
          return <QuestionCards key={`cards-${tokenIdx}`} cards={token.cards} compact />;
        }
        const segments = segmentTextByGlossary(token.text, glossaryEntries);
        return (
          <React.Fragment key={`txt-${tokenIdx}`}>
            {segments.map((seg, segIdx) => {
              if (seg.type !== 'term') {
                return <React.Fragment key={`plain-${segIdx}`}>{seg.value}</React.Fragment>;
              }
              const key = `${seg.entry.slug}::${tokenIdx}-${segIdx}`;
              const isOpen = activeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-glossary-term={seg.entry.slug}
                  aria-expanded={isOpen}
                  aria-haspopup="dialog"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveKey((prev) => (prev === key ? null : key));
                  }}
                  style={{
                    display: 'inline',
                    padding: '0 1px',
                    margin: 0,
                    background: isOpen ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    border: 'none',
                    borderBottom: '1px dotted #38BDF8',
                    borderRadius: 4,
                    color: '#E4E6EB',
                    fontFamily: 'inherit',
                    fontSize: 'inherit',
                    fontWeight: 600,
                    lineHeight: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {seg.value}
                </button>
              );
            })}
          </React.Fragment>
        );
      })}

      {activeEntry && (
        <div
          role="dialog"
          aria-label="Glossary Term Definition"
          data-glossary-popover="true"
          data-glossary-slug={activeEntry.slug}
          style={{
            marginTop: 8,
            padding: '10px 12px',
            borderRadius: 8,
            background: '#071524',
            border: '1px solid #38BDF8',
            color: '#E4E6EB',
            fontSize: 13,
            lineHeight: 1.45,
            boxShadow: '0 10px 24px rgba(0, 0, 0, 0.55)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 4,
            }}
          >
            <span style={{ color: '#00D4FF', fontWeight: 800, fontSize: 13 }}>
              {activeEntry.term}
            </span>
            <button
              type="button"
              aria-label="Close Glossary Definition"
              onClick={() => setActiveKey(null)}
              style={{
                padding: '2px 8px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.4)',
                background: 'rgba(15, 23, 42, 0.7)',
                color: '#94A3B8',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
          <div style={{ color: '#E4E6EB', fontSize: 13, marginBottom: 6 }}>
            {activeEntry.definition}
          </div>
          <a
            href={`${GLOSSARY_BASE_PATH}#term-${encodeURIComponent(activeEntry.slug)}`}
            style={{
              color: '#38BDF8',
              fontSize: 12,
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            Open Full Glossary Entry
          </a>
        </div>
      )}
    </span>
  );
}
