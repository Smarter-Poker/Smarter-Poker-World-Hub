/**
 * InlineLingoHighlighter
 * Lightweight shared Poker Academy component that lazy-loads `ACADEMY_LINGO`
 * on mount (never statically bundled) and highlights recognized poker terms
 * inside instructional paragraphs as accessible inline definition popovers.
 */
import AcademyCopy from './AcademyCopy';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';

function escapeRegexChars(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildLingoMatcher(lingoList = []) {
  const phraseMap = new Map();
  for (const item of lingoList) {
    if (!item?.term || !item?.slug) continue;
    const base = item.term.replace(/\s*\([^)]*\)/g, '').trim();
    const candidates = base.includes('/') || base.includes('&') ? [] : [base];
    for (const raw of [...candidates, ...(item.aliases || [])]) {
      const clean = raw.trim();
      if (clean.length < 4) continue;
      const key = clean.toLowerCase();
      if (!phraseMap.has(key)) {
        phraseMap.set(key, item);
      }
    }
  }
  const phrases = Array.from(phraseMap.keys()).sort((a, b) => b.length - a.length);
  if (phrases.length === 0) return { phraseMap, regex: null };
  const pattern = `(?<![A-Za-z0-9-])(${phrases.map(escapeRegexChars).join('|')})(?![A-Za-z0-9-])`;
  return { phraseMap, regex: new RegExp(pattern, 'gi') };
}

let cachedMatcher = null;
let lingoLoadPromise = null;

function loadLingoMatcherLazy() {
  if (cachedMatcher) return Promise.resolve(cachedMatcher);
  if (!lingoLoadPromise) {
    lingoLoadPromise = import('../../../content/academy/lingo')
      .then((mod) => {
        cachedMatcher = buildLingoMatcher(mod?.ACADEMY_LINGO || []);
        return cachedMatcher;
      })
      .catch(() => {
        lingoLoadPromise = null;
        return null;
      });
  }
  return lingoLoadPromise;
}

function tokenizeText(text, matcher, maxHighlights) {
  if (typeof text !== 'string' || !text || !matcher?.regex || maxHighlights <= 0) {
    return [{ type: 'text', value: typeof text === 'string' ? text : '' }];
  }
  const tokens = [];
  const seenSlugs = new Set();
  let lastIndex = 0;
  let matchCount = 0;

  matcher.regex.lastIndex = 0;
  let match = matcher.regex.exec(text);
  while (match && matchCount < maxHighlights) {
    const matchedText = match[0];
    const item = matcher.phraseMap.get(matchedText.toLowerCase());
    if (item && !seenSlugs.has(item.slug)) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      tokens.push({ type: 'lingo', label: matchedText, item });
      seenSlugs.add(item.slug);
      lastIndex = match.index + matchedText.length;
      matchCount += 1;
    }
    match = matcher.regex.exec(text);
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens.length > 0 ? tokens : [{ type: 'text', value: text }];
}

export default function InlineLingoHighlighter({ text = '', maxHighlights = 4, renderText, concise = false }) {
  const [prefs] = useAcademyPrefs();
  const [matcher, setMatcher] = useState(() => cachedMatcher);
  const [activeItem, setActiveItem] = useState(null);
  const popoverId = useId();
  const trigger = useRef(null);

  function closeDefinition() {
    setActiveItem(null);
    trigger.current?.focus();
  }

  const lingoLang = prefs?.lingoLang === 'es' || prefs?.lingoLang === 'pt' ? prefs.lingoLang : 'en';

  // The translation pack loads only for a learner who chose Spanish or
  // Portuguese, so English lesson pages never download it.
  const [bilingualPack, setBilingualPack] = useState(null);
  useEffect(() => {
    if (lingoLang === 'en' || bilingualPack) return undefined;
    let active = true;
    import('../../../content/academy/lingoBilingual')
      .then((mod) => { if (active) setBilingualPack(mod); })
      .catch(() => {});
    return () => { active = false; };
  }, [lingoLang, bilingualPack]);

  const bilingualEntry = useMemo(() => {
    if (!activeItem?.slug || lingoLang === 'en' || !bilingualPack) return null;
    const entry = bilingualPack.getBilingualLingo(activeItem.slug, lingoLang);
    return entry && entry.isTranslated ? entry : null;
  }, [activeItem?.slug, lingoLang, bilingualPack]);

  useEffect(() => {
    let active = true;
    if (!cachedMatcher) {
      loadLingoMatcherLazy().then((resolved) => {
        if (active && resolved) {
          setMatcher(resolved);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const tokens = useMemo(
    () => tokenizeText(text, matcher, maxHighlights),
    [text, matcher, maxHighlights]
  );

  return (
    <span style={{ display: 'inline' }} onKeyDown={(event) => {
      if (activeItem && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeDefinition();
      }
    }}>
      {tokens.map((tok, idx) => {
        if (tok.type !== 'lingo') {
          return <React.Fragment key={`t-${idx}`}>{renderText ? renderText(tok.value) : <AcademyCopy text={tok.value} />}</React.Fragment>;
        }
        const isOpen = activeItem?.slug === tok.item.slug;
        return (
          <button
            key={`l-${tok.item.slug}-${idx}`}
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? popoverId : undefined}
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setActiveItem((prev) => (prev?.slug === tok.item.slug ? null : tok.item));
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: 24,
              padding: '0 3px',
              margin: '0 1px',
              background: isOpen ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
              border: 'none',
              borderBottom: '1px dotted #38BDF8',
              borderRadius: 2,
              color: isOpen ? '#00D4FF' : '#BAE6FD',
              fontSize: 'inherit',
              fontWeight: 600,
              fontFamily: 'inherit',
              lineHeight: 'inherit',
              cursor: 'pointer',
              verticalAlign: 'baseline',
            }}
          >
            <AcademyCopy text={tok.label} />
          </button>
        );
      })}

      {activeItem && (
        <span
          id={popoverId}
          role="region"
          aria-label={`Poker lingo definition for ${activeItem.term}`}
          style={{
            display: 'block',
            marginTop: 10,
            marginBottom: 6,
            padding: '12px 14px',
            backgroundColor: '#0B1220',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderLeft: '3px solid #38BDF8',
            borderRadius: 4,
            color: '#E2E8F0',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 6,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
                {activeItem.term}
              </strong>
              {!concise && activeItem.category && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#38BDF8',
                    backgroundColor: 'rgba(56, 189, 248, 0.12)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: 4,
                    padding: '2px 7px',
                  }}
                >
                  {activeItem.category}
                </span>
              )}
            </span>

            <button
              type="button"
              onClick={closeDefinition}
              style={{
                minHeight: 44,
                padding: '4px 10px',
                backgroundColor: '#0F172A',
                border: '1px solid rgba(148, 163, 184, 0.4)',
                borderRadius: 4,
                color: '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </span>

          <span
            style={{
              display: 'block',
              fontSize: 13,
              lineHeight: 1.5,
              color: '#CBD5E1',
            }}
          >
            <AcademyCopy text={activeItem.shortDef} />
          </span>

          {bilingualEntry && (
            <span
              data-lingo-lang={bilingualEntry.lang}
              style={{
                display: 'block',
                marginTop: 8,
                padding: '8px 10px',
                backgroundColor: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                borderRadius: 4,
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                  marginBottom: 4,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#06101F',
                    backgroundColor: '#38BDF8',
                    borderRadius: 3,
                    padding: '1px 5px',
                  }}
                >
                  {bilingualPack?.ACADEMY_LANG_META?.[bilingualEntry.lang]?.shortLabel || bilingualEntry.lang.toUpperCase()}
                </span>
                <strong style={{ fontSize: 13, fontWeight: 800, color: '#E0F2FE' }}>
                  {bilingualEntry.label}
                </strong>
              </span>
              <span
                style={{
                  display: 'block',
                  fontSize: 12.5,
                  lineHeight: 1.48,
                  color: '#CBD5E1',
                }}
              >
                <AcademyCopy text={bilingualEntry.shortDef} />
              </span>
            </span>
          )}

          {!concise && activeItem.example && (
            <span
              style={{
                display: 'block',
                marginTop: 6,
                paddingTop: 6,
                borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                fontSize: 12,
                lineHeight: 1.45,
                color: '#94A3B8',
              }}
            >
              Example: {renderText ? renderText(activeItem.example) : activeItem.example}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
