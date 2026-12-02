/**
 * LessonCanvas.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Renders a complete Zero-to-Hero micro-lesson with:
 *   - Real custom deck visuals via Card.tsx
 *   - Real chip denomination visuals via Chip.tsx
 *   - Table position highlight rings
 *   - Live math boxes (computed by pokerMath.js)
 *   - Clickable inline Lingo popovers (reading academy/lingo.js & /glossary)
 *   - Myth-Buster card, Beginner Trap alert, Pro Tip box
 *   - Ungraded inline Quick Comprehension Check
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Sparkles,
  BookOpen,
  HelpCircle,
  ExternalLink,
  Volume2,
  Square,
} from 'lucide-react';
import Card from '../Card';
import Chip from '../Chip';
import { getLingoBySlug } from '../../../content/academy/lingo';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';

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

export default function LessonCanvas({ lesson }) {
  const { success, error: hapticError } = useHaptics();
  const [selectedQuickIdx, setSelectedQuickIdx] = useState(null);
  const [activeLingo, setActiveLingo] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speechSupported, setSpeechSupported] = useState(false);

  useEffect(() => {
    setSpeechSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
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

  return (
    <article style={{ display: 'grid', gap: 18 }}>
      {/* Answer-first Summary Banner + Hands-Free Audio Narrator */}
      <div
        style={{
          padding: '16px 18px',
          borderRadius: 8,
          background: 'rgba(0, 212, 255, 0.08)',
          border: '1px solid rgba(0, 212, 255, 0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#00D4FF' }}>
            Core Takeaway · About {lesson.durationMin || 4} Min Read
          </div>

          {speechSupported && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
            </div>
          )}
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: 'clamp(19px, 2.5vw, 24px)', fontWeight: 800, color: '#F8FAFC' }}>
          {lesson.headline}
        </h2>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: '#E2E8F0' }}>{lesson.summary}</p>
      </div>

      {/* Rich Lesson Sections */}
      {(lesson.sections || []).map((section, idx) => (
        <section
          key={idx}
          style={{
            padding: '18px 20px',
            borderRadius: 8,
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#F8FAFC' }}>{section.heading}</h3>

          {(section.paragraphs || []).map((para, pIdx) => (
            <p key={pIdx} style={{ margin: 0, fontSize: 14.5, lineHeight: 1.68, color: '#CBD5E1' }}>
              {para}
            </p>
          ))}

          {Array.isArray(section.bullets) && section.bullets.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: 14, lineHeight: 1.55, color: '#E2E8F0' }}>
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
                background: 'rgba(6, 16, 31, 0.85)',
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
                <div style={{ flex: '1 1 220px', fontSize: 13, color: '#94A3B8', lineHeight: 1.5 }}>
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
                background: 'rgba(6, 16, 31, 0.85)',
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
                  <div style={{ fontSize: 12.5 }}>
                    <strong style={{ color: '#F8FAFC', display: 'block' }}>{c.label}</strong>
                    {c.count != null && <span style={{ color: '#94A3B8' }}>× {c.count} Chips</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {section.tableHighlight && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'rgba(6, 16, 31, 0.85)',
                border: '1px solid rgba(74, 222, 128, 0.22)',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {(section.tableHighlight.seats || []).map((seat) => {
                  const isActive = (section.tableHighlight.active || []).includes(seat);
                  return (
                    <span
                      key={seat}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 800,
                        background: isActive ? '#00D4FF' : 'rgba(255,255,255,0.06)',
                        color: isActive ? '#06101F' : '#CBD5E1',
                        border: isActive ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.2)',
                      }}
                    >
                      {seat}
                    </span>
                  );
                })}
              </div>
              {section.tableHighlight.note && (
                <div style={{ fontSize: 13, color: '#94A3B8' }}>{section.tableHighlight.note}</div>
              )}
            </div>
          )}

          {section.mathBox && (
            <div
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'rgba(74, 222, 128, 0.08)',
                border: '1px solid rgba(74, 222, 128, 0.28)',
                display: 'grid',
                gap: 6,
                fontSize: 13.5,
              }}
            >
              <strong style={{ color: '#4ADE80' }}>{section.mathBox.formula}</strong>
              {section.mathBox.inputs && <div style={{ color: '#CBD5E1' }}>{section.mathBox.inputs}</div>}
              <div style={{ color: '#F8FAFC', fontWeight: 700 }}>{section.mathBox.result}</div>
              {section.mathBox.ruleOf4And2 && (
                <div style={{ fontSize: 12.5, color: '#94A3B8' }}>{section.mathBox.ruleOf4And2}</div>
              )}
            </div>
          )}
        </section>
      ))}

      {/* Myth-Buster + Beginner Trap + Pro Tip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {lesson.mythBuster && (
          <div style={{ padding: 14, borderRadius: 8, background: 'rgba(96, 165, 250, 0.1)', border: '1px solid rgba(96, 165, 250, 0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
              <Sparkles size={14} aria-hidden="true" /> MYTH-BUSTER
            </div>
            <div style={{ fontSize: 13, color: '#E2E8F0', marginBottom: 6 }}>
              <strong>Myth:</strong> &ldquo;{lesson.mythBuster.myth}&rdquo;
            </div>
            <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
              <strong>Truth:</strong> {lesson.mythBuster.truth}
            </div>
          </div>
        )}

        {lesson.beginnerTrap && (
          <div style={{ padding: 14, borderRadius: 8, background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#60A5FA', marginBottom: 6 }}>
              <AlertTriangle size={14} aria-hidden="true" /> BEGINNER TRAP
            </div>
            <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{lesson.beginnerTrap}</div>
          </div>
        )}

        {lesson.proTip && (
          <div style={{ padding: 14, borderRadius: 8, background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', marginBottom: 6 }}>
              <Lightbulb size={14} aria-hidden="true" /> WINNING HABIT
            </div>
            <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{lesson.proTip}</div>
          </div>
        )}
      </div>

      {/* Key Takeaways */}
      {Array.isArray(lesson.keyTakeaways) && lesson.keyTakeaways.length > 0 && (
        <div style={{ padding: 16, borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
            Lesson Summary
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 13.5, color: '#E2E8F0' }}>
            {lesson.keyTakeaways.map((k, idx) => (
              <li key={idx}>{k}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Lingo Chips */}
      {lingoItems.length > 0 && (
        <div style={{ padding: 14, borderRadius: 8, background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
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
            <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#060C18', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: 13, lineHeight: 1.55 }}>
              <strong style={{ color: '#38BDF8' }}>{activeLingo.term}</strong> ({activeLingo.category}):{' '}
              <span style={{ color: '#E2E8F0' }}>{activeLingo.shortDef}</span>
              {activeLingo.example && (
                <div style={{ marginTop: 4, color: '#94A3B8' }}>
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
        <div style={{ padding: 16, borderRadius: 8, background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(0, 212, 255, 0.24)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', marginBottom: 8 }}>
            <HelpCircle size={15} aria-hidden="true" /> QUICK SELF-CHECK (UNGRADED)
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700, color: '#F8FAFC' }}>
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
                    borderRadius: 10,
                    border,
                    background: bg,
                    color: '#F1F5F9',
                    fontSize: 13.5,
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
            <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: 'rgba(74, 222, 128, 0.08)', fontSize: 13, color: '#E2E8F0', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{lesson.quickCheck.feedback}</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
