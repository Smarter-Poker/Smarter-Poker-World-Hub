/**
 * LessonCanvas.jsx
 * ===========================================================================
 * Renders a complete Zero-To-Hero micro-lesson with:
 *   - Real custom deck visuals via Card.tsx
 *   - Real chip denomination visuals via Chip.tsx
 *   - Responsive 6-Max / 9-Max SVG Oval Poker Table diagrams
 *   - Contextual interactive sandboxes across all 5 Phases (Hand Rankings, Bet Sizing, Verbal Actions, Casino Walkthrough, Matchup, Pot Odds, Board Texture & SPR, Exploit Matrix, Variance, PLO Checker)
 *   - Live math boxes (computed by pokerMath.js)
 *   - Clickable inline Lingo popovers (reading academy/lingo.js & /glossary)
 *   - In-lesson bookmarks ("Save To My Study Sheet")
 *   - Reading Comfort Toggle ("Large / High-Contrast Mode")
 *   - Myth-Buster card, Beginner Trap alert, Winning Habit box
 *   - Ungraded inline Quick Comprehension Check
 * ===========================================================================
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  HelpCircle,
  Lightbulb,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import Card from '../Card';
import Chip from '../Chip';
import {
  InlineBetSizingSimulator,
  InlineBoardTextureClassifier,
  InlineExploitAndPloWidget,
  InlineFirstCasinoWalkthrough,
  InlineHandRankingsExplorer,
  InlineMatchupVisualizer,
  InlinePotOddsSandbox,
  InlineVarianceSimulator,
  InlineVerbalActionSimulator,
  SvgOvalPokerTable,
} from './AcademyInlineWidgets';
import { getLingoBySlug } from '../../../content/academy/lingo';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const BOOKMARKS_KEY = 'sp_academy_bookmarks_v1';
const READING_COMFORT_KEY = 'sp_academy_reading_comfort_v1';

function readBookmarksSafe() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeBookmarksSafe(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('sp-academy-bookmarks-updated'));
  } catch {}
}

function parseCardCode(code) {
  if (!code || typeof code !== 'string') return { rank: 'A', suit: 's' };
  const trimmed = code.trim();
  if (trimmed.length === 3 && trimmed.startsWith('10')) {
    return { rank: 'T', suit: trimmed[2].toLowerCase() };
  }
  return { rank: trimmed[0].toUpperCase(), suit: trimmed[1]?.toLowerCase() || 's' };
}

function CardRow({ codes = [], label }) {
  if (!codes || codes.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {label && (
        <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {label}
        </span>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {codes.map((code, idx) => {
          const { rank, suit } = parseCardCode(code);
          return <Card key={`${code}-${idx}`} rank={rank} suit={suit} size="small" animate="none" />;
        })}
      </div>
    </div>
  );
}

function buildTableHighlightProps(tableHighlight) {
  const rawSeats = Array.isArray(tableHighlight?.seats) ? tableHighlight.seats : [];
  const rawActive = Array.isArray(tableHighlight?.active) ? tableHighlight.active : [];
  const isPostflop =
    (rawSeats[0] === 'SB' && rawSeats[1] === 'BB') ||
    /postflop/i.test(tableHighlight?.note || '') ||
    /postflop/i.test(tableHighlight?.label || '');
  const hasSubsetOnly = rawActive.length === 0 && rawSeats.length > 0 && rawSeats.length < 6;
  const isNineMax = rawSeats.some((s) => ['UTG+1', 'UTG+2', 'LJ'].includes(s));

  let seats = rawSeats;
  if (hasSubsetOnly) {
    if (isNineMax) {
      seats = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else if (rawSeats.includes('MP')) {
      seats = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    } else {
      seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    }
  }

  const highlightSeats = rawActive.length > 0 ? rawActive : rawSeats;

  return {
    seats,
    highlightSeats,
    buttonSeat: 'BTN',
    activeSeat: highlightSeats[0] || null,
    caption: tableHighlight?.note || '',
    label: tableHighlight?.label || '',
    showPostflopArrows: isPostflop,
  };
}

export default function LessonCanvas({ lesson }) {
  const { success, error: hapticError } = useHaptics();
  const [selectedQuickIdx, setSelectedQuickIdx] = useState(null);
  const [activeLingo, setActiveLingo] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [bookmarks, setBookmarks] = useState([]);
  const [readingComfort, setReadingComfort] = useState(false);

  useEffect(() => {
    setSpeechSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    setBookmarks(readBookmarksSafe());
    if (typeof window !== 'undefined') {
      try {
        setReadingComfort(window.localStorage.getItem(READING_COMFORT_KEY) === '1');
      } catch {}
    }
    const syncBookmarks = () => setBookmarks(readBookmarksSafe());
    if (typeof window !== 'undefined') {
      window.addEventListener('sp-academy-bookmarks-updated', syncBookmarks);
      window.addEventListener('storage', syncBookmarks);
      return () => {
        window.removeEventListener('sp-academy-bookmarks-updated', syncBookmarks);
        window.removeEventListener('storage', syncBookmarks);
      };
    }
    return undefined;
  }, []);

  // Reset per-lesson interactive state & stop narration cleanly whenever lesson changes
  useEffect(() => {
    setSelectedQuickIdx(null);
    setActiveLingo(null);
    setSpeaking(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    };
  }, [lesson?.id, lesson?.headline]);

  if (!lesson) return null;

  const lessonId = String(lesson.id || '');
  const fontBump = readingComfort ? 2.5 : 0;
  const bodyLineHeight = readingComfort ? 1.75 : 1.65;
  const primaryTextColor = readingComfort ? '#FFFFFF' : '#E2E8F0';
  const secondaryTextColor = readingComfort ? '#FFFFFF' : '#CBD5E1';
  const cardSurfaceBg = readingComfort ? '#040D18' : 'rgba(15, 23, 42, 0.72)';
  const bannerSurfaceBg = readingComfort ? '#040D18' : 'rgba(0, 212, 255, 0.08)';

  function handleToggleReadingComfort() {
    setReadingComfort((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(READING_COMFORT_KEY, next ? '1' : '0');
        } catch {}
      }
      return next;
    });
  }

  function isBookmarked(type) {
    const bookmarkId = `${lessonId}::${type}`;
    return bookmarks.some((item) => item.id === bookmarkId);
  }

  function handleToggleBookmark(type, text) {
    if (!text) return;
    const bookmarkId = `${lessonId}::${type}`;
    const current = readBookmarksSafe();
    const exists = current.some((item) => item.id === bookmarkId);
    let updated;
    if (exists) {
      updated = current.filter((item) => item.id !== bookmarkId);
    } else {
      updated = [
        {
          id: bookmarkId,
          lessonId,
          headline: lesson.headline || 'Academy Lesson',
          type,
          text,
          savedAt: new Date().toISOString(),
        },
        ...current,
      ];
    }
    writeBookmarksSafe(updated);
    setBookmarks(updated);
  }

  function buildLessonSpeechText() {
    const parts = [lesson.headline, lesson.summary];
    for (const sec of lesson.sections || []) {
      if (sec.heading) parts.push(sec.heading);
      if (Array.isArray(sec.paragraphs)) parts.push(...sec.paragraphs);
      if (Array.isArray(sec.bullets)) parts.push(...sec.bullets);
    }
    if (lesson.mythBuster) {
      parts.push(`Myth Buster. Myth: ${lesson.mythBuster.myth}. Truth: ${lesson.mythBuster.truth}.`);
    }
    if (lesson.beginnerTrap) parts.push(`Beginner Trap: ${lesson.beginnerTrap}`);
    if (lesson.proTip) parts.push(`Winning Habit: ${lesson.proTip}`);
    return parts.filter(Boolean).join('. ');
  }

  function handleToggleSpeech() {
    if (!speechSupported || typeof window === 'undefined') return;
    const synth = window.speechSynthesis;
    if (speaking) {
      try {
        synth.cancel();
      } catch {}
      setSpeaking(false);
      return;
    }
    try {
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(buildLessonSpeechText());
      utter.rate = speechRate;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      synth.speak(utter);
    } catch {
      setSpeaking(false);
    }
  }

  function handleSelectQuick(idx) {
    setSelectedQuickIdx(idx);
    const isRight = idx === lesson.quickCheck?.answerIndex;
    if (isRight) {
      trainingSounds.play('correct');
      success();
    } else {
      trainingSounds.play('wrong');
      hapticError();
    }
  }

  const lingoItems = (lesson.lingoSlugs || [])
    .map((slug) => getLingoBySlug(slug))
    .filter(Boolean);

  const trapSaved = isBookmarked('trap');
  const takeawaySaved = isBookmarked('takeaway');
  const proTipSaved = isBookmarked('proTip');

  return (
    <article style={{ display: 'grid', gap: 18 }}>
      {/* Answer-First Summary Banner + Hands-Free Audio Narrator + Reading Comfort Toggle */}
      <div
        style={{
          padding: '16px 18px',
          borderRadius: 8,
          background: bannerSurfaceBg,
          border: readingComfort ? '1px solid #00D4FF' : '1px solid rgba(0, 212, 255, 0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF' }}>
            Core Takeaway · About {lesson.durationMin || 4} Min Read
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={handleToggleReadingComfort}
              aria-pressed={readingComfort}
              style={{
                minHeight: 38,
                padding: '0 12px',
                borderRadius: 6,
                border: readingComfort ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.28)',
                background: readingComfort ? 'rgba(0, 212, 255, 0.2)' : 'rgba(6, 16, 31, 0.72)',
                color: readingComfort ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{readingComfort ? 'Large / High-Contrast On' : 'Large / High-Contrast'}</span>
            </button>

            {speechSupported && (
              <>
                <button
                  type="button"
                  onClick={handleToggleSpeech}
                  aria-pressed={speaking}
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: speaking ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                    background: speaking ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                    color: speaking ? '#86EFAC' : '#E0F2FE',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {speaking ? <Square size={12} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  <span>{speaking ? 'Stop Audio' : 'Listen To Lesson'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rates = [0.9, 1.0, 1.25, 1.5];
                    const next = rates[(rates.indexOf(speechRate) + 1) % rates.length];
                    setSpeechRate(next);
                  }}
                  aria-label="Change narration playback speed"
                  style={{
                    minHeight: 38,
                    padding: '0 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: 'rgba(6, 16, 31, 0.72)',
                    color: '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {speechRate}x
                </button>
              </>
            )}
          </div>
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: readingComfort ? 'clamp(22px, 2.8vw, 27px)' : 'clamp(19px, 2.5vw, 24px)', fontWeight: 800, color: '#FFFFFF' }}>
          {lesson.headline}
        </h2>
        <p style={{ margin: 0, fontSize: 15 + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>{lesson.summary}</p>
      </div>

      {/* Rich Lesson Sections */}
      {(lesson.sections || []).map((section, idx) => (
        <section
          key={idx}
          style={{
            padding: '18px 20px',
            borderRadius: 8,
            background: cardSurfaceBg,
            border: readingComfort ? '1px solid rgba(56, 189, 248, 0.32)' : '1px solid rgba(148, 163, 184, 0.16)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 17 + fontBump, fontWeight: 700, color: '#FFFFFF' }}>{section.heading}</h3>

          {(section.paragraphs || []).map((para, pIdx) => (
            <p key={pIdx} style={{ margin: 0, fontSize: 14.5 + fontBump, lineHeight: bodyLineHeight, color: secondaryTextColor }}>
              {para}
            </p>
          ))}

          {Array.isArray(section.bullets) && section.bullets.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: 14 + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>
              {section.bullets.map((b, bIdx) => (
                <li key={bIdx}>{b}</li>
              ))}
            </ul>
          )}

          {section.cards && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(6, 16, 31, 0.85)',
                border: '1px solid rgba(0, 212, 255, 0.18)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 18,
                alignItems: 'center',
              }}
            >
              <CardRow codes={section.cards.hero} label="Your Hand" />
              <CardRow codes={section.cards.board} label="Community Board" />
              <CardRow codes={section.cards.villain} label="Opponent Hand" />
              {section.cards.caption && (
                <div style={{ flex: '1 1 220px', fontSize: 13 + fontBump, color: readingComfort ? '#FFFFFF' : '#94A3B8', lineHeight: bodyLineHeight }}>
                  {section.cards.caption}
                </div>
              )}
            </div>
          )}

          {Array.isArray(section.chips) && section.chips.length > 0 && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(6, 16, 31, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 16,
                alignItems: 'center',
              }}
            >
              {section.chips.map((c, cIdx) => (
                <div key={cIdx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Chip denomination={c.denomination} size="medium" animate={false} />
                  <div style={{ fontSize: 12.5 + fontBump }}>
                    <strong style={{ color: '#F8FAFC', display: 'block' }}>{c.label}</strong>
                    {c.count != null && <span style={{ color: readingComfort ? '#FFFFFF' : '#94A3B8' }}>X {countLabel(c.count, 'Chip')}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {section.tableHighlight && (
            <SvgOvalPokerTable {...buildTableHighlightProps(section.tableHighlight)} />
          )}

          {section.mathBox && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: readingComfort ? '#040D18' : 'rgba(74, 222, 128, 0.08)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                display: 'grid',
                gap: 6,
                fontSize: 13.5 + fontBump,
                lineHeight: bodyLineHeight,
              }}
            >
              <strong style={{ color: '#4ADE80' }}>{section.mathBox.formula}</strong>
              {section.mathBox.inputs && <div style={{ color: secondaryTextColor }}>{section.mathBox.inputs}</div>}
              <div style={{ color: '#FFFFFF', fontWeight: 700 }}>{section.mathBox.result}</div>
              {section.mathBox.ruleOf4And2 && (
                <div style={{ fontSize: 12.5 + fontBump, color: readingComfort ? '#FFFFFF' : '#94A3B8' }}>{section.mathBox.ruleOf4And2}</div>
              )}
            </div>
          )}
        </section>
      ))}

      {/* Contextual Interactive Sandboxes Across All 5 Phases */}
      {lessonId.startsWith('lesson-1-2-') && <InlineHandRankingsExplorer />}
      {lessonId.startsWith('lesson-1-3-') && <InlineBetSizingSimulator />}
      {lessonId.startsWith('lesson-2-2-') && <InlineVerbalActionSimulator />}
      {lessonId.startsWith('lesson-2-4-') && <InlineFirstCasinoWalkthrough />}
      {lessonId.startsWith('lesson-3-1-') && <InlineMatchupVisualizer />}
      {lessonId.startsWith('lesson-3-4-') && <InlinePotOddsSandbox />}
      {(lessonId.startsWith('lesson-4-1-') || lessonId.startsWith('lesson-4-2-')) && <InlineBoardTextureClassifier />}
      {lessonId.startsWith('lesson-5-1-') && <InlineExploitAndPloWidget variant="exploit" />}
      {lessonId.startsWith('lesson-5-3-') && <InlineVarianceSimulator />}
      {lessonId.startsWith('lesson-5-4-') && <InlineExploitAndPloWidget variant="plo" />}

      {/* Myth-Buster + Beginner Trap + Pro Tip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {lesson.mythBuster && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(96, 165, 250, 0.1)', border: '1px solid rgba(96, 165, 250, 0.35)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
              <Sparkles size={14} aria-hidden="true" /> MYTH-BUSTER
            </div>
            <div style={{ fontSize: 13 + fontBump, color: primaryTextColor, lineHeight: bodyLineHeight, marginBottom: 6 }}>
              <strong>Myth:</strong> &ldquo;{lesson.mythBuster.myth}&rdquo;
            </div>
            <div style={{ fontSize: 13 + fontBump, color: secondaryTextColor, lineHeight: bodyLineHeight }}>
              <strong>Truth:</strong> {lesson.mythBuster.truth}
            </div>
          </div>
        )}

        {lesson.beginnerTrap && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
                <AlertTriangle size={14} aria-hidden="true" /> BEGINNER TRAP
              </div>
              <div style={{ fontSize: 13 + fontBump, color: primaryTextColor, lineHeight: bodyLineHeight }}>{lesson.beginnerTrap}</div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('trap', lesson.beginnerTrap)}
                aria-pressed={trapSaved}
                style={{
                  minHeight: 34,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: trapSaved ? '1px solid #4ADE80' : '1px solid rgba(56, 189, 248, 0.35)',
                  background: trapSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: trapSaved ? '#86EFAC' : '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {trapSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{trapSaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
              </button>
            </div>
          </div>
        )}

        {lesson.proTip && (
          <div style={{ padding: 14, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', marginBottom: 6 }}>
                <Lightbulb size={14} aria-hidden="true" /> WINNING HABIT
              </div>
              <div style={{ fontSize: 13 + fontBump, color: primaryTextColor, lineHeight: bodyLineHeight }}>{lesson.proTip}</div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => handleToggleBookmark('proTip', lesson.proTip)}
                aria-pressed={proTipSaved}
                style={{
                  minHeight: 34,
                  padding: '0 10px',
                  borderRadius: 6,
                  border: proTipSaved ? '1px solid #4ADE80' : '1px solid rgba(74, 222, 128, 0.35)',
                  background: proTipSaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                  color: proTipSaved ? '#86EFAC' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {proTipSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
                <span>{proTipSaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Key Takeaways */}
      {Array.isArray(lesson.keyTakeaways) && lesson.keyTakeaways.length > 0 && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: readingComfort ? '#040D18' : 'rgba(255,255,255,0.03)',
            border: readingComfort ? '1px solid rgba(0, 212, 255, 0.35)' : '1px solid rgba(148,163,184,0.16)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Key Takeaways &amp; Lesson Summary
            </div>
            <button
              type="button"
              onClick={() => handleToggleBookmark('takeaway', lesson.keyTakeaways.join(' | '))}
              aria-pressed={takeawaySaved}
              style={{
                minHeight: 34,
                padding: '0 10px',
                borderRadius: 6,
                border: takeawaySaved ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                background: takeawaySaved ? 'rgba(74, 222, 128, 0.16)' : 'rgba(6, 16, 31, 0.72)',
                color: takeawaySaved ? '#86EFAC' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {takeawaySaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
              <span>{takeawaySaved ? 'Saved To Study Sheet' : 'Save To My Study Sheet'}</span>
            </button>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13.5 + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor }}>
            {lesson.keyTakeaways.map((k, idx) => (
              <li key={idx}>{k}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Lingo Chips */}
      {lingoItems.length > 0 && (
        <div style={{ padding: 14, borderRadius: 8, background: cardSurfaceBg, border: '1px solid rgba(148, 163, 184, 0.16)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#38BDF8', marginBottom: 8 }}>
            <BookOpen size={14} aria-hidden="true" /> TAP ANY LINGO WORD TO DECODE IT
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {lingoItems.map((item) => {
              const isSelected = activeLingo?.slug === item.slug;
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setActiveLingo(isSelected ? null : item)}
                  style={{
                    minHeight: 38,
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: isSelected ? '1px solid #38BDF8' : '1px solid rgba(56, 189, 248, 0.3)',
                    background: isSelected ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.06)',
                    color: '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {item.term}
                </button>
              );
            })}
          </div>
          {activeLingo && (
            <div style={{ marginTop: 10, padding: 12, borderRadius: 8, background: '#040D18', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: 13 + fontBump, lineHeight: bodyLineHeight }}>
              <strong style={{ color: '#38BDF8' }}>{activeLingo.term}</strong> ({activeLingo.category}):{' '}
              <span style={{ color: primaryTextColor }}>{activeLingo.shortDef}</span>
              {activeLingo.example && (
                <div style={{ marginTop: 4, color: readingComfort ? '#E2E8F0' : '#94A3B8' }}>
                  <em>Example:</em> {activeLingo.example}
                </div>
              )}
              {activeLingo.glossarySlug && (
                <div style={{ marginTop: 6 }}>
                  <Link
                    href={`/glossary/${activeLingo.glossarySlug}`}
                    style={{ color: '#00D4FF', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    Read Full Glossary Page <ExternalLink size={12} aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Ungraded Quick Check */}
      {lesson.quickCheck && (
        <div style={{ padding: 16, borderRadius: 8, background: readingComfort ? '#040D18' : 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(0, 212, 255, 0.24)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', marginBottom: 8 }}>
            <HelpCircle size={15} aria-hidden="true" /> QUICK SELF-CHECK (UNGRADED)
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 14 + fontBump, lineHeight: bodyLineHeight, fontWeight: 700, color: '#FFFFFF' }}>
            {lesson.quickCheck.prompt}
          </p>
          <div style={{ display: 'grid', gap: 8 }}>
            {(lesson.quickCheck.options || []).map((opt, idx) => {
              const chosen = selectedQuickIdx === idx;
              const isAnswer = idx === lesson.quickCheck.answerIndex;
              const showState = selectedQuickIdx !== null;
              let border = '1px solid rgba(148,163,184,0.22)';
              let bg = 'rgba(255,255,255,0.03)';
              if (showState && isAnswer) {
                border = '1px solid #4ADE80';
                bg = 'rgba(74, 222, 128, 0.14)';
              } else if (showState && chosen && !isAnswer) {
                border = '1px solid #F87171';
                bg = 'rgba(248, 113, 113, 0.14)';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectQuick(idx)}
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    borderRadius: 8,
                    border,
                    background: bg,
                    color: '#FFFFFF',
                    fontSize: 13.5 + fontBump,
                    lineHeight: bodyLineHeight,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {selectedQuickIdx !== null && (
            <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(74, 222, 128, 0.08)', fontSize: 13 + fontBump, lineHeight: bodyLineHeight, color: primaryTextColor, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{lesson.quickCheck.feedback}</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
