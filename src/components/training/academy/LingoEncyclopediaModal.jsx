/**
 * LingoEncyclopediaModal.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Searchable 120-Term Poker Lingo & Live Etiquette Encyclopedia + 1-Tap
 * Flashcard Speed Drill powered by src/content/academy/lingo.js.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { ACADEMY_LINGO, LINGO_CATEGORIES } from '../../../content/academy/lingo';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';

export default function LingoEncyclopediaModal({ isOpen, onClose, initialCategory = 'All' }) {
  const { tap, success } = useHaptics();
  const [mode, setMode] = useState('browse'); // 'browse' | 'flashcards'
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState('');
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownSlugs, setKnownSlugs] = useState(() => new Set());
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speakingSlug, setSpeakingSlug] = useState(null);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setSpeakingSlug(null);
  }, []);

  useEffect(() => {
    const supported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance === 'function';
    setSpeechSupported(supported);
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  useEffect(() => {
    if (!isOpen) {
      stopSpeech();
      return undefined;
    }
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopSpeech();
    };
  }, [isOpen, onClose, stopSpeech]);

  function handleSpeakTerm(entry) {
    if (!entry || !speechSupported || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    tap();
    if (speakingSlug === entry.slug) {
      stopSpeech();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(`${entry.term}. ${entry.shortDef}`);
      utterance.lang = 'en-US';
      utterance.rate = 0.98;
      utterance.onend = () => {
        setSpeakingSlug((current) => (current === entry.slug ? null : current));
      };
      utterance.onerror = () => {
        setSpeakingSlug((current) => (current === entry.slug ? null : current));
      };
      setSpeakingSlug(entry.slug);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingSlug(null);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ACADEMY_LINGO.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.shortDef.toLowerCase().includes(q) ||
        (item.example || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const activeCard = filtered.length > 0 ? filtered[cardIdx % filtered.length] : null;

  if (!isOpen) return null;

  function markKnown() {
    if (!activeCard) return;
    success();
    trainingSounds.play('correct');
    setKnownSlugs((prev) => {
      const next = new Set(prev);
      next.add(activeCard.slug);
      return next;
    });
    setFlipped(false);
    setCardIdx((i) => (i + 1) % Math.max(1, filtered.length));
  }

  function drillAgain() {
    tap();
    setFlipped(false);
    setCardIdx((i) => (i + 1) % Math.max(1, filtered.length));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="120-Term Poker Lingo And Etiquette Vault"
      onClick={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose?.(); }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1260,
        background: 'rgba(3, 7, 18, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        style={{
          width: 'min(920px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(0, 212, 255, 0.32)',
          padding: 20,
          color: '#F1F5F9',
          display: 'grid',
          gap: 14,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={20} color="#00D4FF" aria-hidden="true" />
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                120-Term Poker Lingo &amp; Etiquette Vault
              </h2>
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                Plain-English Table Talk, Hand Shorthand &amp; Official Live Rules
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Lingo Vault"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 6,
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(255,255,255,0.04)',
              color: '#E2E8F0',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Mode Toggle + Search */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button
            type="button"
            aria-pressed={mode === 'browse'}
            onClick={() => setMode('browse')}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              border: mode === 'browse' ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.24)',
              background: mode === 'browse' ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
              color: mode === 'browse' ? '#E0F2FE' : '#CBD5E1',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Layers size={14} aria-hidden="true" />
            <span>Browse Dictionary ({filtered.length})</span>
          </button>

          <button
            type="button"
            aria-pressed={mode === 'flashcards'}
            onClick={() => {
              setMode('flashcards');
              setFlipped(false);
            }}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              border: mode === 'flashcards' ? '1px solid #4ADE80' : '1px solid rgba(148,163,184,0.24)',
              background: mode === 'flashcards' ? 'rgba(74, 222, 128, 0.16)' : 'rgba(255,255,255,0.03)',
              color: mode === 'flashcards' ? '#86EFAC' : '#CBD5E1',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Flashcard Drill ({knownSlugs.size} Mastered)</span>
          </button>

          <div style={{ flex: '1 1 220px', position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={15} color="#94A3B8" aria-hidden="true" style={{ position: 'absolute', left: 12, pointerEvents: 'none' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCardIdx(0);
                setFlipped(false);
              }}
              placeholder="Search Lingo (e.g., String Bet, 3-Bet, Kicker, Nuts)..."
              aria-label="Search poker lingo terms"
              style={{
                width: '100%',
                minHeight: 44,
                padding: '0 12px 0 36px',
                borderRadius: 6,
                border: '1px solid rgba(148,163,184,0.26)',
                background: '#06101F',
                color: '#F8FAFC',
                fontSize: 13.5,
              }}
            />
          </div>
        </div>

        {/* Category Filter Row */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {['All', ...LINGO_CATEGORIES].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCategory(cat);
                  setCardIdx(0);
                  setFlipped(false);
                }}
                style={{
                  minHeight: 38,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: active ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.2)',
                  background: active ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#BAE6FD' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Flashcard Drill View */}
        {mode === 'flashcards' && activeCard && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#94A3B8' }}>
              <span>
                Card {(cardIdx % filtered.length) + 1} Of {filtered.length} · Category: {activeCard.category}
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  disabled={!speechSupported}
                  onClick={() => handleSpeakTerm(activeCard)}
                  aria-label={`Pronounce ${activeCard.term}`}
                  aria-pressed={speakingSlug === activeCard.slug}
                  title={speechSupported ? 'Hear It Spoken' : 'Speech Synthesis Unavailable'}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border:
                      speakingSlug === activeCard.slug
                        ? '1px solid #00D4FF'
                        : '1px solid rgba(56, 189, 248, 0.32)',
                    background:
                      speakingSlug === activeCard.slug
                        ? 'rgba(0, 212, 255, 0.2)'
                        : '#06101F',
                    color:
                      speakingSlug === activeCard.slug
                        ? '#00D4FF'
                        : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: speechSupported ? 'pointer' : 'not-allowed',
                    opacity: speechSupported ? 1 : 0.45,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Volume2 size={15} aria-hidden="true" />
                  <span>{speakingSlug === activeCard.slug ? 'Speaking' : 'Hear It Spoken'}</span>
                </button>
                <span>Mastered This Session: {knownSlugs.size}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                tap();
                setFlipped((f) => !f);
              }}
              style={{
                minHeight: 200,
                padding: 24,
                borderRadius: 8,
                border: flipped ? '1px solid #4ADE80' : '1px solid rgba(0, 212, 255, 0.35)',
                background: '#06101F',
                color: '#F8FAFC',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'grid',
                gap: 10,
                alignContent: 'center',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                {flipped ? 'Definition & Table Example' : 'Tap Card To Reveal Plain-English Meaning'}
              </span>
              <strong style={{ fontSize: 22, color: '#F8FAFC' }}>{activeCard.term}</strong>
              {flipped && (
                <>
                  <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: '#E2E8F0' }}>
                    {activeCard.shortDef}
                  </p>
                  {activeCard.example && (
                    <p style={{ margin: 0, fontSize: 13, color: '#94A3B8', fontStyle: 'italic' }}>
                      Example: {activeCard.example}
                    </p>
                  )}
                </>
              )}
            </button>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                onClick={markKnown}
                style={{
                  flex: '1 1 200px',
                  minHeight: 46,
                  padding: '0 16px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>I Know This Term</span>
              </button>
              <button
                type="button"
                onClick={drillAgain}
                style={{
                  flex: '1 1 200px',
                  minHeight: 46,
                  padding: '0 16px',
                  borderRadius: 6,
                  border: '1px solid rgba(148,163,184,0.3)',
                  background: 'rgba(255,255,255,0.05)',
                  color: '#F1F5F9',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Keep Drilling · Next Card</span>
              </button>
            </div>
          </div>
        )}

        {/* Browse Dictionary View */}
        {mode === 'browse' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 20, color: '#94A3B8', fontSize: 13.5 }}>
                No Lingo Terms Matched &ldquo;{query}&rdquo;. Try Searching &ldquo;Flop&rdquo;, &ldquo;Blinds&rdquo;, Or &ldquo;Check-Raise&rdquo;.
              </div>
            ) : (
              filtered.map((entry) => {
                const isSpeaking = speakingSlug === entry.slug;
                return (
                  <div
                    key={entry.slug}
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: isSpeaking ? 'rgba(0, 212, 255, 0.08)' : '#06101F',
                      border: isSpeaking
                        ? '1px solid #00D4FF'
                        : '1px solid rgba(148,163,184,0.18)',
                      display: 'grid',
                      gap: 6,
                      alignContent: 'start',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ display: 'grid', gap: 2 }}>
                        <strong style={{ fontSize: 14.5, color: isSpeaking ? '#00D4FF' : '#F8FAFC' }}>
                          {entry.term}
                        </strong>
                        <span style={{ fontSize: 12, color: '#38BDF8', fontWeight: 700 }}>
                          {entry.category}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={!speechSupported}
                        onClick={() => handleSpeakTerm(entry)}
                        aria-label={`Pronounce ${entry.term}`}
                        aria-pressed={isSpeaking}
                        title={speechSupported ? 'Hear It Spoken' : 'Speech Synthesis Unavailable'}
                        style={{
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 6,
                          border: isSpeaking
                            ? '1px solid #00D4FF'
                            : '1px solid rgba(56, 189, 248, 0.32)',
                          background: isSpeaking
                            ? 'rgba(0, 212, 255, 0.2)'
                            : 'rgba(56, 189, 248, 0.08)',
                          color: isSpeaking ? '#00D4FF' : '#BAE6FD',
                          cursor: speechSupported ? 'pointer' : 'not-allowed',
                          opacity: speechSupported ? 1 : 0.45,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Volume2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>{entry.shortDef}</p>
                    {entry.example && (
                      <div style={{ fontSize: 12, color: '#94A3B8', fontStyle: 'italic' }}>{entry.example}</div>
                    )}
                    {entry.glossarySlug && (
                      <Link
                        href={`/glossary/${entry.glossarySlug}`}
                        style={{ color: '#00D4FF', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                      >
                        <span>Full Glossary Entry</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
