/**
 * GLOSSARY STUDY TOOL
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Search, filter and save the poker glossary. The definitions come from
 * src/content/glossary/terms.js, the one source of truth; the indexable
 * reference for them is /glossary, so this page canonicals there.
 *
 * Route: /hub/training/glossary
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-17 — hex sweep batch 5: literals routed to --sp-* tokens
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import { buildTrainingSeoMeta } from '../../../src/lib/training/trainingSeoSchema.mjs';
import { useOnlineStatus } from '../../../src/hooks/useOnlineStatus';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
import { GLOSSARY_TERMS, GLOSSARY_CATEGORIES, glossaryTermPath } from '../../../src/content/glossary/terms';
import { authedFetch, getAccessToken } from '../../../src/lib/authUtils';
import { TOOL_RECORDS_SAVE, notePacedSend } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import {
  KEEPALIVE_BODY_LIMIT_BYTES,
  classifySnapshotSaveResponse,
  createSnapshotSaveCoalescer,
} from '../../../src/lib/training/snapshotSaveCoalescer.mjs';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import TRAINING_LIBRARY from '../../../src/data/TRAINING_LIBRARY';
import {
  GTO_TRUTH_CLASSIFICATIONS,
  trainingTruthClassificationForGame,
} from '../../../src/lib/training/trainingReviewCoverage.mjs';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import st from '../../../src/styles/training/study-tools.module.css';
// TRAIN-WIRE-EMPTY-3c — adoption: shared empty-state primitive





// BUG FIX (TRAIN-GLOSSARY-A11Y-1): SVG icon components replacing emoji
// where they appear in interactive controls: back arrow, search empty
// state, and the per-term favorite star toggle. Same surface-specific
// a11y pattern as PR #320/#322/#324/#327/#328/#329/#330/#331/#332.
const ICON_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};
function StarToggleIcon({ filled=false, size=14 }) {
  // Filled uses currentColor for both fill+stroke; outline uses stroke only.
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
    </svg>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   ONE PAGE PER REAL THING (AEO section 3.4, 2026-09-22). The 50 terms that
   lived here as a local TERMS array moved to src/content/glossary/terms.js,
   were rewritten as 40 to 80 word answer-first definitions and joined by
   the club poker, live room and basics vocabulary. /glossary renders the
   same module as the indexable reference, one server-rendered page per
   term, and carries the DefinedTermSet this page used to ship. Two pages
   showing the same definitions would compete for the same questions, so
   this one is the study tool: it canonicals to /glossary, is not in the
   sitemap, and links every card to its term page.
   ───────────────────────────────────────────────────────────────────────── */
const TERMS = GLOSSARY_TERMS;
const CATS = ['All', ...GLOSSARY_CATEGORIES];
const GLOSSARY_SEO_META = buildTrainingSeoMeta({
  pageKey: 'glossary',
  title: 'GTO Poker Glossary & Solver Terminology | Smarter.Poker',
  description: 'Search, Filter And Save The Smarter.Poker Poker Glossary While You Train. Every Definition Links To Its Full Entry In The Poker Glossary.',
  path: '/hub/training/glossary',
  terms: GLOSSARY_TERMS.slice(0, 60).map((t) => ({
    term: t.term,
    definition: t.definition,
    slug: t.slug,
  })),
});

const BOARD_TEXTURE_PROFILES = Object.freeze([
  {
    id: 'dry_high',
    label: 'Dry High-Card (A-7-2 Rainbow)',
    rangeEdge: 'IP Preflop Raiser Advantage',
    cbetProfile: 'High-Frequency Small Sizing (25% To 33% Pot)',
    keyConcept: 'Strong Range Advantage And Low Draw Density Allow Frequent Small Continuation Bets With Both Thin Value And Backdoor Bluffs.',
    recommendedGameId: 'cash-002',
    recommendedGameLabel: 'Practice In C-Bet Academy',
  },
  {
    id: 'paired_low',
    label: 'Paired Low Board (8-8-3 Two-Tone)',
    rangeEdge: 'IP Overpair Density Advantage',
    cbetProfile: 'Polarized Mix Between Check And Small Bet',
    keyConcept: 'Trips Are Rare For Both Ranges, So IP Leverages Overpair Advantage While Protecting Check-Backs With Medium Showdown Value.',
    recommendedGameId: 'cash-021',
    recommendedGameLabel: 'Practice In Mixed Strategies',
  },
  {
    id: 'coordinated_wet',
    label: 'Coordinated Wet Board (J-T-8 Two-Tone)',
    rangeEdge: 'Closer Equity And Strong OOP Nut Density',
    cbetProfile: 'Lower C-Bet Frequency With Larger Polarized Sizing',
    keyConcept: 'Defender Connects Heavily With Straights And Two-Pair Combos; Aggressor Checks Medium Pairs Often And Sizes Up With Nutted Draws And Sets.',
    recommendedGameId: 'cash-022',
    recommendedGameLabel: 'Practice In Texture Reading',
  },
  {
    id: 'suit_blocker',
    label: 'Suited Blocker Sensitivity (K-9-4 Two-Tone)',
    rangeEdge: 'Card Removal Drives Check Vs Bet Frequency',
    cbetProfile: 'Identical Hand Class Splits Sharply By Suit',
    keyConcept: 'Holding A Backdoor Flush Draw Or Blocking Opponent Continuing Combos Shifts Equilibrium Check Frequency By 48+ Percentage Points On Identical Ranks.',
    recommendedGameId: 'adv-002',
    recommendedGameLabel: 'Practice In Suit & Blocker Lab',
  },
]);

const METHODOLOGY_BREAKDOWN = Object.freeze(
  Object.values(GTO_TRUTH_CLASSIFICATIONS)
    .filter((item) => item.code !== 'UNVERIFIED')
    .map((item) => {
      const matchingGames = TRAINING_LIBRARY.filter((g) => trainingTruthClassificationForGame(g.id).code === item.code);
      return {
        code: item.code,
        label: item.label,
        summary: item.summary,
        games: matchingGames.length,
      };
    }),
);

export default function GlossaryPage() {
  const online = useOnlineStatus();
  const router = useRouter();
  useTrainingBus('glossary');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [expanded, setExpanded] = useState(null);
  const [leftTextureId, setLeftTextureId] = useState('dry_high');
  const [rightTextureId, setRightTextureId] = useState('coordinated_wet');
  const leftTexture = BOARD_TEXTURE_PROFILES.find((p) => p.id === leftTextureId) || BOARD_TEXTURE_PROFILES[0];
  const rightTexture = BOARD_TEXTURE_PROFILES.find((p) => p.id === rightTextureId) || BOARD_TEXTURE_PROFILES[2];

  useEffect(() => {
    if (!router.isReady || router.query?.section !== 'methodology') return;
    if (typeof document === 'undefined') return;
    const el = document.getElementById('methodology');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [router.isReady, router.query?.section]);
  const [favorites, setFavorites] = useState(new Set());



  // Load favorites
  useEffect(() => {
    try {
      const saved = localStorage.getItem('glossary-favorites');
      if (saved) setFavorites(new Set(JSON.parse(saved)));
    } catch (e) { console.warn('[App] Handled exception:', e); }
    if (!getAccessToken()) return;
    authedFetch('/api/training/tool-records?tool_id=glossary&limit=5')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const latest = Array.isArray(json?.records)
          ? json.records.find((r) => Array.isArray(r?.payload?.favorites))
          : null;
        if (latest) {
          setFavorites((prev) => {
            const merged = new Set([...(prev || []), ...(latest.payload.favorites || [])]);
            try {
              localStorage.setItem('glossary-favorites', JSON.stringify([...merged]));
            } catch (_) {}
            return merged;
          });
        }
      })
      .catch(() => {});
  }, []);

  // EventBus listener
  useEffect(() => {
    const unsub = eventBus.on(EventType?.SESSION_END || 'session:end', (e) => {
      if (e?.source === 'Glossary') return;
    });
    return unsub;
  }, []);

  const favoritesSaverRef = useRef(null);
  if (!favoritesSaverRef.current) {
    favoritesSaverRef.current = createSnapshotSaveCoalescer({
      pauseMs: 1_200,
      maxWaitMs: 3_000,
      minIntervalMs: 3_000,
      send: async (record, { keepalive }) => {
        if (!getAccessToken()) return { ok: false, terminal: true };
        notePacedSend(TOOL_RECORDS_SAVE);
        const body = JSON.stringify(record);
        const response = await authedFetch('/api/training/tool-records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          ...(keepalive && body.length <= KEEPALIVE_BODY_LIMIT_BYTES ? { keepalive: true } : {}),
        });
        return classifySnapshotSaveResponse(response);
      },
    });
  }

  useEffect(() => {
    const flushNow = () => { void favoritesSaverRef.current?.flush({ keepalive: true }); };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
      void favoritesSaverRef.current?.flush({ keepalive: true });
      favoritesSaverRef.current?.dispose();
    };
  }, []);

  const toggleFavorite = (term) => {
    const next = new Set(favorites);
    next.has(term) ? next.delete(term) : next.add(term);
    setFavorites(next);
    const list = [...next];
    try {
      localStorage.setItem('glossary-favorites', JSON.stringify(list));
    } catch (e) { console.warn('[App] Handled exception:', e); }
    if (!getAccessToken()) return;
    favoritesSaverRef.current?.update({
      tool_id: 'glossary',
      record_key: 'favorites_snapshot',
      record_type: 'favorites_snapshot',
      title: `Glossary Favorites (${list.length})`,
      summary: `Toggled ${term}`,
      payload: { favorites: list },
    });
  };

  const filtered = TERMS.filter((t) => {
    if (catFilter !== 'All' && t.category !== catFilter) return false;
    if (
      search &&
      !t.term.toLowerCase().includes(search.toLowerCase()) &&
      !t.definition.toLowerCase().includes(search.toLowerCase())
    )
      return false;
    return true;
  });

  return (
    <>
      <SEOHead
        title="Glossary Study Tool: Search And Save Terms"
        description="Search, Filter And Save The Smarter.Poker Poker Glossary While You Train. Every Definition Links To Its Full Entry In The Poker Glossary."
        canonical="/glossary"
        ogImage={GLOSSARY_SEO_META.ogImage}
        jsonLd={GLOSSARY_SEO_META.jsonLd}
      />
      <div className={st.shell}>
        <TrainingPageHead slug="training-glossary" />
        <div className={st.page}>

          {!online && <p role="status" className={st.notice}>Glossary Terms Are Available Offline.</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderRadius: 8, background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.25)', marginBottom: 12 }}>
            <span style={{ fontSize: 13 }}>Want Interactive Table-Talk Drills &amp; 120+ Beginner Lingo Cards?</span>
            <Link href="/hub/training/academy/phase-2/course-2-1?tab=lab" style={{ color: '#00D4FF', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
              Launch Lingo Decoder Course
            </Link>
          </div>
          {/* Search */}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (search)) { e.preventDefault(); e.stopPropagation(); setSearch(''); } }}
            placeholder="Search Terms..."
            aria-label="Search Glossary Terms"
            type="search"
            className={st.input}
          />

          {/* Category */}
          <div className={st.chips} role="group" aria-label="Filter Glossary By Category">
            {CATS.map((c) => (
              <motion.button
                key={c}
                type="button"
                aria-pressed={catFilter === c}
                aria-label={`Filter by ${c} terms`}
                whileTap={{ scale: 0.95 }}
                onClick={() => setCatFilter(c)}
                className="sd-button"
              >
                {c}
              </motion.button>
            ))}
          </div>

          {/* Results count */}
          {/* TRAIN-GLOSSARY-A11Y-1: live region for filtered count */}
          <div className={st.small} role="status" aria-live="polite" aria-atomic="true">
            {filtered.length} Terms
          </div>

          {/* Terms */}
          <div className={st.list}>
          {filtered.map((t, i) => (
            <motion.div
              key={t.term}
              // A stable anchor per term; the citable URL is the term page.
              id={`term-${t.slug}`}
              role="button"
              tabIndex={0}
              aria-expanded={expanded === t.term}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: Math.min(i, 20) * 0.015 }}
              onClick={() => setExpanded(expanded === t.term ? null : t.term)}
              onKeyDown={(e) => {
                if (e.target && e.target.closest && e.target.closest('button, a')) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setExpanded(expanded === t.term ? null : t.term);
                }
              }}
              className={`${st.item} ${st.termCard} ${favorites.has(t.term) ? st.itemActive : ''}`}
            >
              <div className={st.termHead}>
                <h2 className={st.itemTitle}>
                  {t.term}
                </h2>
                <span className={st.tag}>{t.category}</span>
                <motion.button
                  type="button"
                  aria-label={favorites.has(t.term) ? `Remove ${t.term} from favorites` : `Add ${t.term} to favorites`}
                  aria-pressed={favorites.has(t.term)}
                  whileTap={{ scale: 0.8 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(t.term);
                  }}
                  className={`sd-button ${st.close}`}
                >
                  {/* TRAIN-GLOSSARY-A11Y-1: SVG StarToggle replaces ★/☆ */}
                  <StarToggleIcon filled={favorites.has(t.term)} size={16} />
                </motion.button>
              </div>
              {expanded === t.term ? (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                >
                  <div className={st.copy}>
                    {t.definition}
                  </div>
                </motion.div>
              ) : (
                <div className={`${st.small} ${st.clamp}`}>
                  {t.definition}
                </div>
              )}
              <a
                href={glossaryTermPath(t.slug)}
                onClick={(e) => e.stopPropagation()}
                className={st.link}
              >
                Full Entry: {t.term}
              </a>
            </motion.div>
          ))}
          </div>

          {filtered.length === 0 && (
            <TrainerEmptyState
              variant="no-data"
              title="No Matching Terms"
              message="Try A Different Search Or Clear Your Filters."
              compact
            />
          )}

          {/* Wave P: Proof-Of-Math Methodology & Side-By-Side Board-Texture Comparison Explorer */}
          <section
            id="methodology"
            data-training-methodology-hero="true"
            style={{
              marginTop: 28,
              padding: 18,
              borderRadius: 8,
              border: '1px solid rgba(134, 218, 255, 0.25)',
              background: 'rgba(8, 22, 38, 0.92)',
              display: 'grid',
              gap: 16,
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: '#f4fbff' }}>
                Proof Of Math &amp; Content Verification
              </h2>
              <p style={{ margin: 0, color: '#bfd4e6', fontSize: 14, lineHeight: 1.55 }}>
                Every Question Served Across All {countLabel(TRAINING_LIBRARY.length, 'Playable Game')} Carries An Explicit Content Basis Label. PioSOLVER 3.8.0 Fixed-Flop Solves Enforce A 0.5% Root-Pot Exploitability Ceiling, Valid Mixed Actions (&gt;= 5%) Are Never Penalized, And Active Club Arena Seats Trigger HTTP 423 RTA Protection.
              </p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              {METHODOLOGY_BREAKDOWN.map((item) => (
                <div
                  key={item.code}
                  data-truth-code={item.code}
                  style={{ padding: 12, borderRadius: 8, border: '1px solid rgba(134, 218, 255, 0.2)', background: 'rgba(4, 14, 26, 0.85)' }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#86daff', marginBottom: 4 }}>{item.label}</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: '#f4fbff', marginBottom: 4 }}>
                    {countLabel(item.games, 'Game')}
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: '#bfd4e6', lineHeight: 1.45 }}>{item.summary}</p>
                </div>
              ))}
            </div>
            <div data-training-board-texture-explorer="true" style={{ display: 'grid', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#6ee7b7' }}>
                Side-By-Side Board-Texture Comparison Explorer
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                {[
                  { side: 'left', value: leftTextureId, onChange: setLeftTextureId, profile: leftTexture },
                  { side: 'right', value: rightTextureId, onChange: setRightTextureId, profile: rightTexture },
                ].map(({ side, value, onChange, profile }) => (
                  <div
                    key={side}
                    data-texture-compare-card={side}
                    style={{ padding: 12, borderRadius: 8, border: '1px solid rgba(134, 218, 255, 0.22)', background: 'rgba(4, 14, 26, 0.9)', display: 'grid', gap: 6 }}
                  >
                    <select
                      aria-label={side === 'left' ? 'First Board Texture' : 'Second Board Texture'}
                      value={value}
                      onChange={(e) => onChange(e.target.value)}
                      style={{ minHeight: 36, padding: '6px 8px', borderRadius: 8, background: '#07182b', color: '#f4fbff', border: '1px solid rgba(134, 218, 255, 0.35)', fontWeight: 700 }}
                    >
                      {BOARD_TEXTURE_PROFILES.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.label}</option>
                      ))}
                    </select>
                    <div style={{ fontSize: 12, color: '#86daff', fontWeight: 700 }}>Range Edge: {profile.rangeEdge}</div>
                    <div style={{ fontSize: 12, color: '#6ee7b7', fontWeight: 700 }}>C-Bet Profile: {profile.cbetProfile}</div>
                    <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1', lineHeight: 1.45 }}>{profile.keyConcept}</p>
                    <Link href={`/hub/training/drills/${profile.recommendedGameId}`} className="sd-button" style={{ justifySelf: 'start', marginTop: 4 }}>
                      {profile.recommendedGameLabel}
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
