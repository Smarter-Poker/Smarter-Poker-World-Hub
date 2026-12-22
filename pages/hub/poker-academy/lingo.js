/**
 * ZERO-TO-HERO POKER ACADEMY - BILINGUAL POKER LINGO & SPANISH OVERVIEW HUB
 * ============================================================================
 * Canonical URL: https://smarter.poker/hub/poker-academy/lingo
 * Internal Page: pages/hub/poker-academy/lingo.js
 *
 * Exposes all 143 Poker Lingo & Live Cardroom Etiquette terms across 7
 * categories with Bilingual English, Spanish & Portuguese hand rankings and
 * translations, instant search/category filtering, Speakable AEO blocks,
 * hreflang alternates, and 1-hop links into every Academy Phase & Course.
 *
 * House style: Title Case headings, borderRadius <= 8, fontSize >= 12,
 * zero em/en dashes, zero $<digit> or ~<digit>.
 * ============================================================================
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AcademyCopy from '../../../src/components/training/academy/AcademyCopy';
import referenceStyles from '../../../src/components/training/academy/AcademyReference.module.css';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../src/components/training/academy/AcademyShellHeader';
import lingoStyles from '../../../src/components/training/academy/LingoHub.module.css';
import { loadPhraseManifest, playPhrase, stopPhrase } from '../../../src/lib/academy/phraseVoice.mjs';
import {
  LINGO_MASTERED_KEY,
  buildLingoDrillDeck,
  createDrillState,
  gradeDrillCard,
  phraseKey,
  readMasteredLingoSlugs,
  recordMasteredLingoSlug,
  resolveLingoDrillShortcut,
  revealDrillCard,
} from '../../../src/lib/academy/lingoDrill.mjs';
import { hasOpenModalDialog } from '../../../src/lib/academy/readerShortcuts.mjs';
import { ACADEMY_PHASES, ACADEMY_PROVENANCE, ALL_COURSES, ALL_LESSONS } from '../../../src/content/academy/curriculum';
import { ACADEMY_LINGO, LINGO_CATEGORIES, rankLingoResults } from '../../../src/content/academy/lingo';
import {
  BILINGUAL_HAND_RANKINGS,
  BILINGUAL_LINGO_MAP,
} from '../../../src/content/academy/lingoBilingual';

const LINGO_CANONICAL_URL = 'https://smarter.poker/hub/poker-academy/lingo';

export default function PokerAcademyBilingualLingoPage({
  lingoSeoTitle = 'Bilingual Poker Lingo Dictionary (EN & ES)',
  lingoSeoDescription = 'Search 146 Free Poker Terms & Hand Rankings In English, Spanish & Portuguese With Audio Pronunciation, Casino Rules & Smarter.Poker Academy Links.',
  lingoOgImage = '/api/og/tool-card?title=Bilingual+Poker+Lingo+Dictionary&subtitle=146+Poker+Terms+In+English+%26+Spanish&badge=100%25+Free',
  lingoJsonLd = null,
}) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLang, setDisplayLang] = useState('bilingual');
  const [viewMode, setViewMode] = useState('browse');
  const [unmasteredOnly, setUnmasteredOnly] = useState(false);
  const [masteredSlugs, setMasteredSlugs] = useState([]);
  const [mounted, setMounted] = useState(false);

  const masteredSlugsRef = useRef([]);
  masteredSlugsRef.current = masteredSlugs;
  const drillPanelRef = useRef(null);
  const masteredSet = useMemo(() => new Set(masteredSlugs), [masteredSlugs]);

  const categoryDeck = useMemo(
    () => buildLingoDrillDeck(ACADEMY_LINGO, selectedCategory, { lessons: ALL_LESSONS }),
    [selectedCategory]
  );
  const categoryMasteredCount = useMemo(
    () => categoryDeck.filter((card) => masteredSet.has(card.slug)).length,
    [categoryDeck, masteredSet]
  );
  const [drillState, setDrillState] = useState(() => createDrillState(categoryDeck));

  const startDrillSession = useCallback(
    (onlyUnmastered, masteredList) => {
      stopPhrase();
      const deck = buildLingoDrillDeck(ACADEMY_LINGO, selectedCategory, {
        lessons: ALL_LESSONS,
        unmasteredOnly: onlyUnmastered,
        masteredSlugs: masteredList,
      });
      setDrillState(createDrillState(deck));
    },
    [selectedCategory]
  );

  useEffect(() => {
    setMounted(true);
    const initial = readMasteredLingoSlugs();
    masteredSlugsRef.current = initial;
    setMasteredSlugs(initial);

    const syncFromStorage = () => {
      const next = readMasteredLingoSlugs();
      masteredSlugsRef.current = next;
      setMasteredSlugs(next);
    };
    const onStorage = (event) => {
      if (!event || !event.key || event.key === LINGO_MASTERED_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener('sp-academy-bookmarks-updated', syncFromStorage);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('sp-academy-bookmarks-updated', syncFromStorage);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    startDrillSession(unmasteredOnly, masteredSlugsRef.current);
  }, [startDrillSession, unmasteredOnly]);

  // The recorded voice (public/academy/voice/phrases.json); playPhrase falls
  // back to the browser's speechSynthesis for a term with no recording yet.
  useEffect(() => {
    loadPhraseManifest();
    return () => stopPhrase();
  }, []);

  const speakTerm = useCallback((key, text, lang) => {
    if (!text) return;
    playPhrase({ key, lang, text, speechLang: lang === 'es' ? 'es-ES' : 'en-US' });
  }, []);

  const handleGradeKnown = useCallback((slug) => {
    stopPhrase();
    if (slug) {
      const nextMastered = recordMasteredLingoSlug(slug);
      masteredSlugsRef.current = nextMastered;
      setMasteredSlugs(nextMastered);
      Promise.all([
        import('../../../src/lib/authUtils'),
        import('../../../src/lib/academy/studyNotesSync'),
      ])
        .then(([{ authedFetch, getAccessToken }, { syncAcademyExtendedState }]) => {
          if (typeof getAccessToken === 'function' && getAccessToken()) {
            syncAcademyExtendedState(
              { lingoMastered: nextMastered },
              { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
            );
          }
        })
        .catch(() => {});
    }
    setDrillState((prev) => gradeDrillCard(prev, 'known'));
  }, []);

  const handleGradeAgain = useCallback(() => {
    stopPhrase();
    setDrillState((prev) => gradeDrillCard(prev, 'again'));
  }, []);

  useEffect(() => {
    if (viewMode === 'drill') {
      drillPanelRef.current?.focus?.({ preventScroll: true });
    }
  }, [viewMode]);

  useEffect(() => {
    if (viewMode !== 'drill') return undefined;
    const onKeyDown = (event) => {
      const modalOpen = hasOpenModalDialog();
      const card = drillState.currentCard;
      const action = resolveLingoDrillShortcut(event, {
        revealed: drillState.revealed,
        done: drillState.done || !card,
        modalOpen,
      });
      if (!action || !card) return;
      event.preventDefault();
      if (action === 'reveal') {
        setDrillState((prev) => revealDrillCard(prev));
      } else if (action === 'listen-term') {
        speakTerm(phraseKey('lingo-term', card.slug), card.term, 'en');
      } else if (action === 'listen-def') {
        speakTerm(phraseKey('lingo', card.slug), card.shortDef, 'en');
      } else if (action === 'known') {
        handleGradeKnown(card.slug);
      } else if (action === 'again') {
        handleGradeAgain();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    viewMode,
    drillState.revealed,
    drillState.done,
    drillState.currentCard,
    speakTerm,
    handleGradeKnown,
    handleGradeAgain,
  ]);

  const handleSwitchMode = useCallback((nextMode) => {
    stopPhrase();
    setViewMode(nextMode);
  }, []);

  const filteredTerms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const categoryTerms = selectedCategory === 'All' ? ACADEMY_LINGO
      : ACADEMY_LINGO.filter(item => item.category === selectedCategory);
    return rankLingoResults(categoryTerms, q, BILINGUAL_LINGO_MAP);
  }, [selectedCategory, searchQuery]);

  return (
    <div style={{ width: '100%', minHeight: '100dvh' }}>
      <SEOHead
        title={lingoSeoTitle}
        description={lingoSeoDescription}
        canonical="/hub/poker-academy/lingo"
        ogImage={lingoOgImage}
        jsonLd={lingoJsonLd}
      >
        <link rel="alternate" hrefLang="en" href={LINGO_CANONICAL_URL} />
        <link rel="alternate" hrefLang="es" href={`${LINGO_CANONICAL_URL}#lingo-es-overview`} />
        <link rel="alternate" hrefLang="pt" href={`${LINGO_CANONICAL_URL}#bilingual-hand-rankings-heading`} />
        <link rel="alternate" hrefLang="x-default" href={LINGO_CANONICAL_URL} />
      </SEOHead>

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <main
          id="main"
          className={`smarterdesign ${referenceStyles.reference}`}
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{ display: 'grid', gap: 18, paddingBottom: 40 }}
        >
          <AcademyShellHeader
            activeTab="chapters"
            interior
            counts={{
              chapters: ACADEMY_PHASES.length,
              courses: ALL_COURSES.length,
              lessons: ALL_LESSONS.length,
            }}
          />

          <section
            id="lingo-aeo-summary"
            style={{
              padding: '20px 18px',
              borderRadius: 8,
              background: 'rgba(6, 16, 31, 0.92)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              display: 'grid',
              gap: 12,
            }}
          >
            <div
              style={{
                fontSize: 'var(--academy-detail)',
                fontWeight: 800,
                color: '#38BDF8',
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
              }}
            >
              100% Always Free · {ACADEMY_LINGO.length} Poker Terms · English, Espanol &amp; Portugues
            </div>
            <h1 style={{ margin: 0, fontSize: 'var(--academy-heading)', fontWeight: 900, color: '#F8FAFC', lineHeight: 1.25 }}>
              Bilingual Poker Lingo Dictionary &amp; Spanish Academy Guide
            </h1>
            <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.6 }}>
              Master Every Table Term, Hand Ranking, Betting Action, And Live Casino Floor Rule Used
              In Modern Cardrooms. Built Directly Into The{' '}
              <Link href="/hub/poker-academy" style={{ color: '#38BDF8', fontWeight: 700 }}>
                Smarter.Poker Zero-To-Hero Poker Academy
              </Link>{' '}
              Alongside 54 Narrated Coaching Films With English And Spanish Closed Captions And{' '}
              <Link href="/hub/training/academy/felt-lab" style={{ color: '#38BDF8', fontWeight: 700 }}>
                The Felt Lab Playable 6-Max Practice Table
              </Link>
              .
            </p>

            <div
              id="lingo-es-overview"
              lang="es"
              style={{
                padding: '12px 14px',
                borderRadius: 8,
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(74, 222, 128, 0.3)',
                display: 'grid',
                gap: 4,
              }}
            >
              <strong style={{ fontSize: 'var(--academy-copy)', color: '#86EFAC' }}>
                Academia De Poker Gratis En Espanol E Ingles (Sin Suscripcion)
              </strong>
              <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#E2E8F0', lineHeight: 1.55 }}>
                Aprende Texas Holdem Desde Cero Con 5 Fases, 20 Cursos, 100 Micro-Lecciones, 54
                Videos Con Subtitulos En Espanol, Mesa Interactiva 6-Max Con Fichas De
                Practica Y Certificado Verificable Totalmente Gratis.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <Link
                href="/hub/poker-academy"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 'var(--academy-copy)',
                  fontWeight: 900,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Open Free 20-Course Poker Academy
              </Link>
              <Link
                href="/hub/training/academy/felt-lab"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  color: '#BAE6FD',
                  fontSize: 'var(--academy-copy)',
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Play Free 6-Max Felt Lab Table
              </Link>
              <Link
                href="/glossary"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#06101F',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  color: '#E2E8F0',
                  fontSize: 'var(--academy-copy)',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Explore Advanced GTO Glossary
              </Link>
            </div>
          </section>

          <section
            aria-labelledby="bilingual-hand-rankings-heading"
            style={{
              padding: '18px 16px',
              borderRadius: 8,
              background: 'rgba(6, 16, 31, 0.88)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              display: 'grid',
              gap: 12,
            }}
          >
            <h2
              id="bilingual-hand-rankings-heading"
              style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}
            >
              Bilingual Poker Hand Rankings Ladder (English · Espanol · Portugues)
            </h2>
            <div style={{ overflowX: 'auto' }}>
              <table className={referenceStyles.matrix} role="table"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 'var(--academy-copy)',
                  color: '#E2E8F0',
                }}
              >
                <thead role="rowgroup">
                  <tr role="row" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.28)', textAlign: 'left' }}>
                    <th role="columnheader" style={{ padding: '8px 10px', color: '#38BDF8' }}>Rank</th>
                    <th role="columnheader" style={{ padding: '8px 10px', color: '#F8FAFC' }}>English</th>
                    <th role="columnheader" style={{ padding: '8px 10px', color: '#86EFAC' }}>Spanish</th>
                    <th role="columnheader" style={{ padding: '8px 10px', color: '#BAE6FD' }}>Portuguese</th>
                    <th role="columnheader" style={{ padding: '8px 10px', color: '#CBD5E1' }}>Showdown Rule</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {BILINGUAL_HAND_RANKINGS.map((row) => (
                    <tr role="row"
                      key={row.id}
                      style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}
                    >
                      <td role="cell" data-label="Rank" style={{ padding: '8px 10px', fontWeight: 800, color: '#38BDF8' }}>
                        #{row.rank}
                      </td>
                      <td role="cell" data-label="English" style={{ padding: '8px 10px', fontWeight: 700, color: '#F8FAFC' }}>
                        {row.en.name}
                      </td>
                      <td role="cell" data-label="Spanish" style={{ padding: '8px 10px', fontWeight: 700, color: '#DCFCE7' }}>
                        {row.es.name}
                      </td>
                      <td role="cell" data-label="Portuguese" style={{ padding: '8px 10px', color: '#BAE6FD' }}>{row.pt.name}</td>
                      <td role="cell" data-label="Showdown Rule" style={{ padding: '8px 10px', color: '#CBD5E1' }}>
                        {row.en.summary} ({row.es.summary})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section
            aria-labelledby="lingo-lexicon-heading"
            style={{
              padding: '18px 16px',
              borderRadius: 8,
              background: 'rgba(6, 16, 31, 0.88)',
              border: '1px solid rgba(56, 189, 248, 0.22)',
              display: 'grid',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <h2
                id="lingo-lexicon-heading"
                style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}
              >
                Complete {ACADEMY_LINGO.length}-Term Poker Table &amp; Cardroom Lexicon
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {[
                  { id: 'bilingual', label: 'EN + ES + PT' },
                  { id: 'en', label: 'English Only' },
                  { id: 'es', label: 'Spanish Priority' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDisplayLang(opt.id)}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border:
                        displayLang === opt.id
                          ? '1px solid #38BDF8'
                          : '1px solid rgba(148, 163, 184, 0.25)',
                      background:
                        displayLang === opt.id ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                      color: displayLang === opt.id ? '#F8FAFC' : '#CBD5E1',
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              <div
                role="group"
                aria-label="Poker Lingo Study Mode"
                style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
              >
                {[
                  { id: 'browse', label: 'Browse Dictionary' },
                  { id: 'drill', label: 'Flashcard Drill' },
                ].map((tab) => {
                  const active = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSwitchMode(tab.id)}
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 6,
                        border: active
                          ? '1px solid #38BDF8'
                          : '1px solid rgba(148, 163, 184, 0.28)',
                        background: active ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                        color: active ? '#F8FAFC' : '#CBD5E1',
                        fontSize: 'var(--academy-detail)',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {viewMode === 'browse' && (
                <input
                  type="search"
                  aria-label="Search Poker Lingo In English Or Spanish"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
                  placeholder="Search Any Term In English Or Spanish (Button, Ciega, Nuts, Straddle, ICM...)"
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 6,
                    background: '#06101F',
                    border: '1px solid rgba(56, 189, 248, 0.34)',
                    color: '#F8FAFC',
                    fontSize: 'var(--academy-copy)',
                  }}
                />
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {['All', ...LINGO_CATEGORIES].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border:
                        selectedCategory === cat
                          ? '1px solid #38BDF8'
                          : '1px solid rgba(148, 163, 184, 0.22)',
                      background:
                        selectedCategory === cat ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                      color: selectedCategory === cat ? '#F8FAFC' : '#CBD5E1',
                      fontSize: 'var(--academy-detail)',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {viewMode === 'drill' ? (
              <div
                ref={drillPanelRef}
                tabIndex={-1}
                data-lingo-flashcard-drill="true"
                style={{
                  padding: '18px 16px',
                  borderRadius: 8,
                  background: '#0B1520',
                  border: '1px solid rgba(56, 189, 248, 0.36)',
                  display: 'grid',
                  gap: 14,
                }}
              >
                <div style={{ display: 'grid', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>
                      Mastered {drillState.knownCount} Of {drillState.total}
                    </strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      {mounted && (
                        <span
                          data-lingo-saved-mastery="true"
                          style={{ fontSize: 'var(--academy-detail)', color: '#BAE6FD', fontWeight: 700 }}
                        >
                          Saved Mastery: {categoryMasteredCount} Of {categoryDeck.length}
                        </span>
                      )}
                      <span style={{ fontSize: 'var(--academy-detail)', color: '#94A3B8', fontWeight: 700 }}>
                        {selectedCategory} · {drillState.masteryPct}%
                      </span>
                      <button
                        type="button"
                        aria-pressed={unmasteredOnly}
                        data-lingo-unmastered-toggle="true"
                        onClick={() => setUnmasteredOnly((prev) => !prev)}
                        style={{
                          minHeight: 44,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: unmasteredOnly
                            ? '1px solid #38BDF8'
                            : '1px solid rgba(148, 163, 184, 0.28)',
                          background: unmasteredOnly ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                          color: unmasteredOnly ? '#F8FAFC' : '#CBD5E1',
                          fontSize: 'var(--academy-detail)',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Unmastered Only
                      </button>
                    </div>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Flashcard Drill Progress"
                    aria-valuemin={0}
                    aria-valuemax={drillState.total}
                    aria-valuenow={drillState.knownCount}
                    style={{
                      height: 8,
                      borderRadius: 4,
                      background: '#06101F',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${drillState.masteryPct}%`,
                        background: '#00D4FF',
                      }}
                    />
                  </div>
                </div>

                {drillState.done || !drillState.currentCard ? (
                  <div
                    data-lingo-drill-complete="true"
                    style={{
                      padding: '18px 16px',
                      borderRadius: 8,
                      background: '#06101F',
                      border: '1px solid rgba(56, 189, 248, 0.34)',
                      display: 'grid',
                      gap: 12,
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}>
                      {unmasteredOnly && drillState.total === 0
                        ? `All Terms In ${selectedCategory} Mastered`
                        : 'Flashcard Drill Complete'}
                    </h3>
                    <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.55 }}>
                      {unmasteredOnly && drillState.total === 0
                        ? `You Have Saved Mastery For Every Term In ${selectedCategory}. Practice The Full Category Anytime To Keep Recall Sharp.`
                        : `Mastered ${drillState.knownCount} Of ${drillState.total} Poker Terms In ${selectedCategory} Across ${drillState.reviewedCount} Reviews.`}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      {unmasteredOnly && drillState.total === 0 ? (
                        <button
                          type="button"
                          onClick={() => setUnmasteredOnly(false)}
                          style={{
                            minHeight: 44,
                            padding: '0 16px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#00D4FF',
                            color: '#06101F',
                            fontSize: 'var(--academy-copy)',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          Practice Full Category Again
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startDrillSession(unmasteredOnly, masteredSlugsRef.current)}
                          style={{
                            minHeight: 44,
                            padding: '0 16px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#00D4FF',
                            color: '#06101F',
                            fontSize: 'var(--academy-copy)',
                            fontWeight: 900,
                            cursor: 'pointer',
                          }}
                        >
                          Practice Again
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSwitchMode('browse')}
                        style={{
                          minHeight: 44,
                          padding: '0 16px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: '#0B1520',
                          color: '#BAE6FD',
                          fontSize: 'var(--academy-copy)',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Back To Dictionary
                      </button>
                    </div>
                  </div>
                ) : (
                  (() => {
                    const card = drillState.currentCard;
                    return (
                      <div
                        data-lingo-drill-card={card.slug}
                        style={{
                          padding: '18px 16px',
                          borderRadius: 8,
                          background: '#06101F',
                          border: '1px solid rgba(56, 189, 248, 0.3)',
                          display: 'grid',
                          gap: 14,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#38BDF8' }}>
                            {card.category}
                          </span>
                          <span style={{ fontSize: 'var(--academy-detail)', color: '#94A3B8', fontWeight: 700 }}>
                            {drillState.queue.length} Remaining In Deck
                          </span>
                        </div>

                        <h3 style={{ margin: 0, fontSize: 'var(--academy-heading)', fontWeight: 900, color: '#F8FAFC', lineHeight: 1.25 }}>
                          {card.term}
                        </h3>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                          <button
                            type="button"
                            onClick={() => speakTerm(phraseKey('lingo-term', card.slug), card.term, 'en')}
                            style={{
                              minHeight: 44,
                              padding: '0 14px',
                              borderRadius: 6,
                              border: '1px solid rgba(56, 189, 248, 0.45)',
                              background: '#0B1520',
                              color: '#BAE6FD',
                              fontSize: 'var(--academy-copy)',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            Listen To Term
                          </button>

                          {!drillState.revealed && (
                            <button
                              type="button"
                              onClick={() => setDrillState((prev) => revealDrillCard(prev))}
                              style={{
                                minHeight: 44,
                                padding: '0 16px',
                                borderRadius: 6,
                                border: 'none',
                                background: '#00D4FF',
                                color: '#06101F',
                                fontSize: 'var(--academy-copy)',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              Reveal Definition
                            </button>
                          )}
                        </div>

                        {drillState.revealed && (
                          <div style={{ display: 'grid', gap: 12 }}>
                            <div
                              style={{
                                padding: '14px',
                                borderRadius: 6,
                                background: '#0B1520',
                                border: '1px solid rgba(148, 163, 184, 0.24)',
                                display: 'grid',
                                gap: 10,
                              }}
                            >
                              <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#F8FAFC', lineHeight: 1.55 }}>
                                <AcademyCopy text={card.shortDef} />
                              </p>
                              {card.example && (
                                <p style={{ margin: 0, fontSize: 'var(--academy-detail)', color: '#CBD5E1', lineHeight: 1.5 }}>
                                  <strong>Example:</strong> <AcademyCopy text={card.example} />
                                </p>
                              )}
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => speakTerm(phraseKey('lingo', card.slug), card.shortDef, 'en')}
                                  style={{
                                    minHeight: 44,
                                    padding: '0 14px',
                                    borderRadius: 6,
                                    border: '1px solid rgba(56, 189, 248, 0.45)',
                                    background: '#06101F',
                                    color: '#BAE6FD',
                                    fontSize: 'var(--academy-detail)',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Listen To Definition
                                </button>
                                {card.lessonHref && (
                                  <Link
                                    href={card.lessonHref}
                                    style={{
                                      minHeight: 44,
                                      padding: '0 14px',
                                      borderRadius: 6,
                                      border: '1px solid rgba(56, 189, 248, 0.38)',
                                      background: 'rgba(56, 189, 248, 0.14)',
                                      color: '#F8FAFC',
                                      fontSize: 'var(--academy-detail)',
                                      fontWeight: 800,
                                      textDecoration: 'none',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                    }}
                                  >
                                    {card.lessonTitle
                                      ? `Open Lesson: ${card.lessonTitle}`
                                      : 'Open Teaching Lesson'}
                                  </Link>
                                )}
                                {card.glossarySlug && (
                                  <Link
                                    href={`/glossary/${card.glossarySlug}`}
                                    style={{
                                      minHeight: 44,
                                      padding: '0 12px',
                                      borderRadius: 6,
                                      border: '1px solid rgba(148, 163, 184, 0.28)',
                                      background: '#06101F',
                                      color: '#CBD5E1',
                                      fontSize: 'var(--academy-detail)',
                                      fontWeight: 700,
                                      textDecoration: 'none',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                    }}
                                  >
                                    Deep-Dive Strategy Entry
                                  </Link>
                                )}
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                              <button
                                type="button"
                                onClick={() => handleGradeKnown(card.slug)}
                                style={{
                                  minHeight: 44,
                                  padding: '0 18px',
                                  borderRadius: 6,
                                  border: 'none',
                                  background: '#00D4FF',
                                  color: '#06101F',
                                  fontSize: 'var(--academy-copy)',
                                  fontWeight: 900,
                                  cursor: 'pointer',
                                }}
                              >
                                Got It
                              </button>
                              <button
                                type="button"
                                onClick={handleGradeAgain}
                                style={{
                                  minHeight: 44,
                                  padding: '0 18px',
                                  borderRadius: 6,
                                  border: '1px solid rgba(56, 189, 248, 0.45)',
                                  background: '#0B1520',
                                  color: '#BAE6FD',
                                  fontSize: 'var(--academy-copy)',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                Review Again
                              </button>
                            </div>
                          </div>
                        )}

                        <p className={lingoStyles.drillKbdHint}>
                          Shortcuts: Space Reveal · L Listen · 1 Got It · 2 Review Again
                        </p>
                      </div>
                    );
                  })()
                )}
              </div>
            ) : (
              <div className={lingoStyles.grid} data-speech-audio="enabled">
                {filteredTerms.map((entry) => {
                  const bi = BILINGUAL_LINGO_MAP[entry.slug];
                  return (
                    <article
                      key={entry.slug}
                      id={`term-${entry.slug}`}
                    >
                      <header>
                        <strong>{entry.term}</strong>
                        <div className={lingoStyles.headerMeta}>
                          {mounted && masteredSet.has(entry.slug) && (
                            <span data-lingo-mastered="true" className={lingoStyles.masteredBadge}>
                              Mastered
                            </span>
                          )}
                          <span>{entry.category}</span>
                        </div>
                      </header>
                      {(displayLang !== 'es' || !bi?.es?.shortDef) && (
                        <p lang="en">{displayLang === 'es' && <strong>English Definition · </strong>}<AcademyCopy text={entry.shortDef} /></p>
                      )}
                      {displayLang !== 'en' && bi?.es && (
                        <p lang="es">
                          <strong>ES ({bi.es.label}):</strong> <AcademyCopy text={bi.es.shortDef} />
                        </p>
                      )}
                      {displayLang === 'bilingual' && bi?.pt && (
                        <p lang="pt">
                          <strong>PT ({bi.pt.label}):</strong> <AcademyCopy text={bi.pt.shortDef} />
                        </p>
                      )}
                      {(mounted || entry.glossarySlug) && (
                        <footer>
                          {mounted && (
                            <div className={lingoStyles.speakGroup}>
                              <button
                                type="button"
                                className={lingoStyles.speakBtn}
                                aria-label={`Hear English Pronunciation Of ${entry.term}`}
                                onClick={() => speakTerm('lingo-term:' + entry.slug, entry.term, 'en')}
                              >
                                Hear EN
                              </button>
                              {bi?.es?.label && (
                                <button
                                  type="button"
                                  className={lingoStyles.speakBtn}
                                  aria-label={`Hear Spanish Pronunciation Of ${entry.term}`}
                                  onClick={() => speakTerm('lingo-es:' + entry.slug, bi.es.label, 'es')}
                                >
                                  Hear ES
                                </button>
                              )}
                            </div>
                          )}
                          {entry.glossarySlug && (
                            <Link
                              href={`/glossary/${entry.glossarySlug}`}
                            >
                              Deep-Dive Strategy Entry
                            </Link>
                          )}
                        </footer>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section
            id="lingo-faq-section"
            style={{
              padding: '16px',
              borderRadius: 8,
              background: 'rgba(6, 16, 31, 0.88)',
              border: '1px solid rgba(148, 163, 184, 0.18)',
              display: 'grid',
              gap: 10,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900, color: '#F8FAFC' }}>
              Frequently Asked Questions About The Bilingual Poker Lingo Dictionary
            </h2>
            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ padding: '10px 12px', borderRadius: 6, background: '#06101F' }}>
                <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>
                  What Is The Smarter.Poker Bilingual Poker Lingo Dictionary?
                </strong>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.5 }}>
                  It Is Smarter.Poker Academy Free {ACADEMY_LINGO.length}-Term Reference Covering
                  Poker Hand Rankings, Table Shorthand, Preflop And Postflop Actions, Player Types,
                  And Live Casino TDA Etiquette In English, Spanish, And Portuguese.
                </p>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 6, background: '#06101F' }}>
                <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>
                  Does Smarter.Poker Academy Offer Spanish Poker Video Captions?
                </strong>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.5 }}>
                  Yes. All 54 Narrated Poker Academy Coaching Videos Include English WebVTT Closed
                  Captions, And 13 Also Include Spanish Captions, Alongside Bilingual Hand Rankings.
                </p>
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 6, background: '#06101F' }}>
                <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>
                  Is The Bilingual Poker Lingo Vault Completely Free To Use?
                </strong>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.5 }}>
                  Yes. Every Term, Translation, Live Cardroom Example, And Linked Interactive Lesson
                  Is 100% Free Forever With Zero Paywalls.
                </p>
              </div>
            </div>
          </section>
        </main>
      </HubPageShell>
    </div>
  );
}

export async function getServerSideProps({ res }) {
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400');
    res.setHeader('Vary', 'Accept');
    res.setHeader(
      'Link',
      '<https://smarter.poker/hub/poker-academy/lingo.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="llms-txt"'
    );
  }
  const {
    POKER_ACADEMY_LINGO_OG_IMAGE,
    POKER_ACADEMY_LINGO_SEO_DESCRIPTION,
    POKER_ACADEMY_LINGO_SEO_TITLE,
    buildPokerAcademyLingoJsonLd,
  } = await import('../../../src/lib/seo/pokerAcademySeo.mjs');
  return {
    props: {
      lingoSeoTitle: POKER_ACADEMY_LINGO_SEO_TITLE,
      lingoSeoDescription: POKER_ACADEMY_LINGO_SEO_DESCRIPTION,
      lingoOgImage: POKER_ACADEMY_LINGO_OG_IMAGE,
      lingoJsonLd: buildPokerAcademyLingoJsonLd(),
    },
  };
}
