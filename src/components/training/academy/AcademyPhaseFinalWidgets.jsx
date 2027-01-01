/**
 * AcademyPhaseFinalWidgets.jsx
 * ===========================================================================
 * Final 4 contextual interactive sandboxes completing 20/20 Zero-To-Hero
 * Poker Academy course coverage:
 *   1. InlineDeckAndChipsExplorer - Course 1.1 (52-Card Deck & Casino Chip Color Reference)
 *   2. InlineTableTalkTranslator  - Course 2.1 (Live Table-Talk Sentence Decoder via ACADEMY_LINGO)
 *   3. InlineEtiquetteMeter       - Course 2.3 (6-Scenario Live Poker Etiquette Meter)
 *   4. InlineFacingRaiseMatrix    - Course 3.3 (Facing-A-Raise & Big Blind Defense Matrix via pokerMath)
 * ===========================================================================
 */

import AcademyCopy from './AcademyCopy';
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Layers,
  MessageSquare,
  Scale,
  ShieldAlert,
  Sparkles,
  Swords,
} from 'lucide-react';
import Card from './AcademyLessonCard';
import Chip from '../Chip';
import { getBilingualLingo } from '../../../content/academy/lingoBilingual';
import * as spanish from '../../../content/academy/es/phaseFinalWidgets.mjs';
import { ACADEMY_LINGO } from '../../../content/academy/lingo';
import { pct, requiredEquity } from '../../../lib/learn/pokerMath';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../lib/academy/academyPrefs';

const FINAL_WIDGET_STYLES = `
  .sp-academy-final-widget button:focus-visible,
  .sp-academy-final-widget a:focus-visible {
    outline: 2px solid #00D4FF;
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    .sp-academy-final-widget *, .sp-academy-final-widget *::before, .sp-academy-final-widget *::after {
      transition: none !important;
      animation: none !important;
    }
  }
`;

// ============================================================================
// 1. COURSE 1.1: 52-CARD DECK & CASINO CHIP COLOR REFERENCE
// ============================================================================

const DECK_SUITS = [
  { code: 's', name: 'Spades', symbol: '♠', accent: '#E2E8F0', note: 'Look for the spade shape.' },
  { code: 'h', name: 'Hearts', symbol: '♥', accent: '#F87171', note: 'Look for the heart shape.' },
  { code: 'd', name: 'Diamonds', symbol: '♦', accent: '#38BDF8', note: 'Look for the diamond shape.' },
  { code: 'c', name: 'Clubs', symbol: '♣', accent: '#4ADE80', note: 'Look for the club shape.' },
];

const DECK_RANKS = [
  { code: 'A', label: 'Ace', detail: 'Highest Card (Also Plays Low As 1 In An A-2-3-4-5 Wheel Straight)' },
  { code: 'K', label: 'King', detail: 'Second Highest Card - Part Of The 5 Broadway Ranks (A-K-Q-J-T)' },
  { code: 'Q', label: 'Queen', detail: 'Third Highest Card - Strong Top-Pair & Broadway Card' },
  { code: 'J', label: 'Jack', detail: 'Fourth Highest Card - Connects Smoothly With Both High & Mid Straights' },
  { code: 'T', label: 'Ten', detail: 'Lowest Broadway Rank - Crucial For Making The Highest Straight (A-K-Q-J-T)' },
  { code: '9', label: 'Nine', detail: 'A nine and a ten of the same suit are suited connectors.' },
  { code: '8', label: 'Eight', detail: 'An eight completes the straight 5-6-7-8-9.' },
  { code: '7', label: 'Seven', detail: 'A seven and a six of the same suit can make both straights and flushes.' },
  { code: '6', label: 'Six', detail: 'A six makes the straight 2-3-4-5-6 one rank higher than a wheel.' },
  { code: '5', label: 'Five', detail: 'Every Straight In Poker Must Contain Either A Five Or A Ten' },
  { code: '4', label: 'Four', detail: 'Low Card - Plays Inside A-2-3-4-5 Through 4-5-6-7-8 Straights' },
  { code: '3', label: 'Three', detail: 'Two threes in your hand make a pocket pair. A three can also help make a wheel.' },
  { code: '2', label: 'Deuce', detail: 'A pair of twos beats ace-high.' },
];

const CASINO_CHIPS = [
  {
    denomination: 1,
    colorName: 'White / Slate',
    accent: '#E2E8F0',
    border: 'rgba(226, 232, 240, 0.45)',
    bg: 'rgba(226, 232, 240, 0.1)',
    barrelTotal: '20',
    role: 'Small Blinds, Antes & Dealer Tips In 1/2 And 1/3 Cash Games',
    stack12: '5 White (5) + 39 Red (195) = 200 Starting Stack (100 BB)',
    stack13: '10 White (10) + 58 Red (290) = 300 Starting Stack (100 BB)',
  },
  {
    denomination: 5,
    colorName: 'Red',
    accent: '#F87171',
    border: 'rgba(248, 113, 113, 0.45)',
    bg: 'rgba(248, 113, 113, 0.12)',
    barrelTotal: '100',
    role: 'Often used at 1/2 and 1/3 tables. Chip colors vary by room.',
    stack12: '2 Full Red Barrels (40 Red) = 200 Standard 100 BB Buy-In',
    stack13: '3 Full Red Barrels (60 Red) = 300 Standard 100 BB Buy-In',
  },
  {
    denomination: 25,
    colorName: 'Emerald',
    accent: '#4ADE80',
    border: 'rgba(74, 222, 128, 0.45)',
    bg: 'rgba(74, 222, 128, 0.12)',
    barrelTotal: '500',
    role: 'Clean Mid-Size Raises, 3-Bets & Reload Stacks Keep Pots Tidy',
    stack12: '4 Emerald (100) + 1 Red Barrel (100) = 200 Compact Stack',
    stack13: '4 Emerald (100) + 2 Red Barrels (200) = 300 Compact Stack',
  },
  {
    denomination: 100,
    colorName: 'Obsidian / Cyan',
    accent: '#00D4FF',
    border: 'rgba(0, 212, 255, 0.45)',
    bg: 'rgba(0, 212, 255, 0.12)',
    barrelTotal: '2,000',
    role: 'High-Denomination Stack Anchor - Always Place Big Chips Clearly In Front',
    stack12: '1 Obsidian (100) + 1 Red Barrel (100) = 200 Top-Off Mix',
    stack13: '1 Obsidian (100) + 2 Red Barrels (200) = 300 Top-Off Mix',
  },
  {
    denomination: 500,
    colorName: 'Brushed Chrome',
    accent: '#BAE6FD',
    border: 'rgba(186, 230, 253, 0.45)',
    bg: 'rgba(186, 230, 253, 0.12)',
    barrelTotal: '10,000',
    role: 'Deep-Stack & Higher-Stakes Marker Kept Visible On Top Or In Front',
    stack12: 'At 1/2, one 500-value chip is worth 250 big blinds.',
    stack13: 'At 1/3, one 500-value chip covers a 300-credit buy-in with 200 left over.',
  },
];

export function InlineDeckAndChipsExplorer({ lang = 'en' } = {}) {
  const es = lang === 'es';
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const [selectedSuit, setSelectedSuit] = useState('s');
  const [selectedRank, setSelectedRank] = useState('A');
  const [selectedDenom, setSelectedDenom] = useState(5);
  const [buyInGame, setBuyInGame] = useState('1/2');

  const suits = es ? DECK_SUITS.map((suit) => ({ ...suit, name: spanish.SUITS[suit.code] })) : DECK_SUITS;
  const ranks = es ? DECK_RANKS.map((rank) => ({ ...rank, ...spanish.RANKS[rank.code] })) : DECK_RANKS;
  const chips = es ? CASINO_CHIPS.map((chip) => ({ ...chip, ...spanish.CHIPS[chip.denomination] })) : CASINO_CHIPS;
  const activeSuit = suits.find((s) => s.code === selectedSuit) || suits[0];
  const activeRank = ranks.find((r) => r.code === selectedRank) || ranks[0];
  const activeChip = chips.find((c) => c.denomination === selectedDenom) || chips[1];

  return (
    <section
      className="sp-academy-final-widget"
      lang={es ? 'es' : 'en'}
      aria-label={es ? "Explorador de la baraja de 52 cartas y las fichas" : "52-Card Deck And Casino Chip Color Explorer"}
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 16,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FINAL_WIDGET_STYLES }} />

      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Layers size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            {es ? "Explora la baraja y las fichas" : "Explore The Deck And Chips"}
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(244, 248, 255, 0.14)',
            border: '1px solid rgba(244, 248, 255, 0.35)',
            color: '#F5F9FF',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {es ? "Los palos no desempatan" : "Suits Never Break Ties"}
        </span>
      </div>

      {/* Part 1: Interactive 52-Card Suit & Rank Explorer */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            {es ? "Elige un palo y un valor" : "Choose A Suit And A Rank"}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {suits.map((suit) => {
              const active = suit.code === selectedSuit;
              return (
                <button
                  key={suit.code}
                  type="button"
                  onClick={() => setSelectedSuit(suit.code)}
                  aria-pressed={active}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 6,
                    border: active ? `1px solid ${suit.accent}` : '1px solid rgba(148, 163, 184, 0.25)',
                    background: active ? 'rgba(0, 212, 255, 0.16)' : '#040D18',
                    color: active ? suit.accent : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {suit.symbol} {suit.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 13 Rank Selector Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ranks.map((rank) => {
            const active = rank.code === selectedRank;
            return (
              <button
                key={rank.code}
                type="button"
                onClick={() => setSelectedRank(rank.code)}
                aria-label={es ? `${rank.label} de ${activeSuit.name}` : `${rank.label} of ${activeSuit.name}`}
                aria-pressed={active}
                style={{
                  minWidth: 40,
                  minHeight: 44,
                  padding: '0 8px',
                  borderRadius: 6,
                  border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.22)',
                  background: active ? 'rgba(0, 212, 255, 0.2)' : '#040D18',
                  color: active ? '#FFFFFF' : '#CBD5E1',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {rank.code === 'T' ? '10' : rank.code}
                {activeSuit.symbol}
              </button>
            );
          })}
        </div>

        {/* Featured Card & Tie-Rule Proof */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#040D18',
            border: '1px solid rgba(56, 189, 248, 0.24)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <Card
            rank={activeRank.code}
            suit={activeSuit.code}
            size="medium"
            animate="none"
            fourColorDeck={prefs.fourColorDeck}
            colorBlindDeck={prefs.colorBlindDeck}
            deckStyle={resolvedDeckStyle}
            lang={lang}
          />
          <div style={{ flex: '1 1 240px', display: 'grid', gap: 4 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
              {activeRank.label} {es ? 'de' : 'Of'} {activeSuit.name} ({activeRank.code === 'T' ? '10' : activeRank.code}
              {activeSuit.symbol})
            </div>
            <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>{activeRank.detail}</div>
            <div style={{ fontSize: 12.5, color: '#F4F8FF', fontWeight: 700 }}>
              {es ? "El as de picas y el as de corazones valen lo mismo. En Hold’em, el palo no deshace un empate." : "The ace of spades and ace of hearts have the same rank. Suits never break a Hold’em showdown tie."}
            </div>
          </div>
        </div>
      </div>

      {/* Part 2: Interactive Casino Chip Color Reference */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            <Coins size={14} aria-hidden="true" />
            <span>{es ? "Colores y pilas de 20 fichas" : "Example Chip Colors And Stacks Of 20"}</span>
          </div>

          <div role="group" aria-label={es ? "Ciegas del ejemplo de entrada" : "Buy-In Stakes Toggle"} style={{ display: 'inline-flex', gap: 6 }}>
            {['1/2', '1/3'].map((stake) => {
              const active = buyInGame === stake;
              return (
                <button
                  key={stake}
                  type="button"
                  onClick={() => setBuyInGame(stake)}
                  aria-pressed={active}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 6,
                    border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.24)',
                    background: active ? 'rgba(0, 212, 255, 0.18)' : '#040D18',
                    color: active ? '#00D4FF' : '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {es ? `Entrada ${stake}` : `${stake} Stack`}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Chip Denomination Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 8 }}>
          {chips.map((chip) => {
            const active = chip.denomination === selectedDenom;
            return (
              <button
                key={chip.denomination}
                type="button"
                onClick={() => setSelectedDenom(chip.denomination)}
                aria-pressed={active}
                style={{
                  minHeight: 74,
                  padding: '10px 10px',
                  borderRadius: 6,
                  border: active ? `1px solid ${chip.accent}` : '1px solid rgba(148, 163, 184, 0.2)',
                  background: active ? chip.bg : '#040D18',
                  color: '#F8FAFC',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  textAlign: 'left',
                }}
              >
                <Chip denomination={chip.denomination} size="medium" animate={false} />
                <div style={{ display: 'grid', gap: 2 }}>
                  <span style={{ fontSize: 14, fontWeight: 900, color: chip.accent }}>
                    {es ? `Ficha de ${chip.denomination}` : `Value: ${chip.denomination}`}
                  </span>
                  <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>{chip.colorName}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Chip Readout */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#040D18',
            border: `1px solid ${activeChip.border}`,
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>{es ? "Valor de la ficha" : "Selected Denomination"}</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: activeChip.accent, marginTop: 2 }}>
                {activeChip.denomination} ({activeChip.colorName})
              </div>
            </div>
            <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.16)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                {es ? 'Una pila (20 fichas)' : `1 Barrel (${countLabel(20, 'Chip')})`}
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, color: '#F4F8FF', marginTop: 2 }}>
                {es ? `Valor total: ${Number(activeChip.barrelTotal.replace(',', '')).toLocaleString('es')}` : `${activeChip.barrelTotal} Total Value`}
              </div>
            </div>
          </div>

          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
            <strong style={{ color: '#00D4FF' }}>{es ? "Uso en la mesa:" : "Table Role:"}</strong> {activeChip.role}
          </div>
          <div style={{ fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
            <strong style={{ color: '#F4F8FF' }}>{es ? `Ejemplo de entrada en ${buyInGame}:` : `Standard ${buyInGame} Buy-In Example:`}</strong>{' '}
            {buyInGame === '1/2' ? activeChip.stack12 : activeChip.stack13}
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 2. COURSE 2.1: LIVE TABLE-TALK SENTENCE TRANSLATOR (ACADEMY_LINGO)
// ============================================================================

const TABLE_TALK_SENTENCES = [
  {
    id: 'preflop-pressure',
    label: 'Sentence 1: Flop & Turn Aggression',
    parts: [
      { text: 'The ' },
      { label: 'Button', slug: 'dealer-button' },
      { text: ' ' },
      { label: '3-bet', slug: '3-bet' },
      { text: ' light, ' },
      { label: 'c-bet', slug: 'c-bet' },
      { text: ' a ' },
      { label: 'dry board', slug: 'dry-board' },
      { text: ', and ' },
      { label: 'barreled', slug: 'barrel' },
      { text: ' a ' },
      { label: 'blank', slug: 'brick' },
      { text: ' ' },
      { label: 'turn', slug: 'turn' },
      { text: '.' },
    ],
  },
  {
    id: 'live-rules',
    label: 'Sentence 2: Live Betting Rules',
    parts: [
      { text: 'After ' },
      { label: 'limping', slug: 'limp' },
      { text: ' ' },
      { label: 'under the gun', slug: 'under-the-gun' },
      { text: ', the ' },
      { label: 'Villain', slug: 'villain' },
      { text: ' tried a ' },
      { label: 'string bet', slug: 'string-bet' },
      { text: '. In the next hand, a silent oversized chip facing a bet was a call under the ' },
      { label: 'one-chip rule', slug: 'one-chip-rule' },
      { text: '.' },
    ],
  },
  {
    id: 'position-draws',
    label: 'Sentence 3: Position & Draws',
    parts: [
      { text: 'Playing ' },
      { label: 'in position', slug: 'in-position' },
      { text: ' with a ' },
      { label: 'suited connector', slug: 'suited-connector' },
      { text: ', ' },
      { label: 'Hero', slug: 'hero' },
      { text: ' fired a ' },
      { label: 'semi-bluff', slug: 'semi-bluff' },
      { text: ' against a ' },
      { label: 'calling station', slug: 'calling-station' },
      { text: '.' },
    ],
  },
  {
    id: 'showdown-table',
    label: 'Sentence 4: Showdown Protocol',
    parts: [
      { text: 'At ' },
      { label: 'showdown', slug: 'showdown' },
      { text: ', ' },
      { label: 'the nuts', slug: 'the-nuts' },
      { text: ' won the ' },
      { label: 'side pot', slug: 'side-pot' },
      { text: ', so never ' },
      { label: 'slowroll', slug: 'slowroll' },
      { text: ' or ' },
      { label: 'muck', slug: 'muck' },
      { text: ' a winner when ' },
      { label: 'cards speak', slug: 'cards-speak' },
      { text: '.' },
    ],
  },
];

export function InlineTableTalkTranslator({ lang = 'en' } = {}) {
  const es = lang === 'es';
  const [sentenceIdx, setSentenceIdx] = useState(0);
  const [selectedSlug, setSelectedSlug] = useState('dealer-button');
  const [decodedSlugs, setDecodedSlugs] = useState(['dealer-button']);

  const lingoBySlug = useMemo(() => {
    const map = new Map();
    for (const item of ACADEMY_LINGO) {
      map.set(item.slug, item);
    }
    return map;
  }, []);

  const sentences = es ? spanish.TALK : TABLE_TALK_SENTENCES;
  const currentSentence = sentences[sentenceIdx] || sentences[0];
  const currentTokens = currentSentence.parts.filter((part) => Boolean(part.slug));
  const original = lingoBySlug.get(selectedSlug) || lingoBySlug.get(currentTokens[0]?.slug) || null;
  const definition = es && original ? getBilingualLingo(original.slug, 'es') : null;
  const activeEntry = definition ? {
    ...original, term: definition.label, shortDef: definition.shortDef,
    category: spanish.CATEGORIES[original.category], example: spanish.EXAMPLES[original.slug],
  } : original;
  const decodedInSentence = currentTokens.filter((token) => decodedSlugs.includes(token.slug)).length;

  function handleSelectSentence(idx) {
    setSentenceIdx(idx);
    const nextTokens = sentences[idx].parts.filter((part) => Boolean(part.slug));
    const firstSlug = nextTokens[0]?.slug || '';
    setSelectedSlug(firstSlug);
    if (firstSlug && !decodedSlugs.includes(firstSlug)) {
      setDecodedSlugs((prev) => [...prev, firstSlug]);
    }
  }

  function handlePickToken(slug) {
    setSelectedSlug(slug);
    if (!decodedSlugs.includes(slug)) {
      setDecodedSlugs((prev) => [...prev, slug]);
    }
  }

  return (
    <section
      className="sp-academy-final-widget"
      lang={es ? 'es' : 'en'}
      aria-label={es ? "Descifra las frases de la mesa" : "Live Table-Talk Sentence Translator"}
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(56, 189, 248, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FINAL_WIDGET_STYLES }} />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <MessageSquare size={16} color="#38BDF8" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            {es ? "Descifra las frases de la mesa" : "Live Table-Talk Sentence Translator"}
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.14)',
            border: '1px solid rgba(0, 212, 255, 0.3)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {es ? `Términos consultados: ${decodedInSentence}/${currentTokens.length}` : `Decoded ${decodedInSentence}/${countLabel(currentTokens.length, 'Term')}`}
        </span>
      </div>

      {/* 4 Sentence Selector Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {sentences.map((item, idx) => {
          const active = idx === sentenceIdx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSentence(idx)}
              aria-pressed={active}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 6,
                border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.24)',
                background: active ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: active ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Clickable Table-Talk Sentence Box */}
      <div
        style={{
          padding: 16,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(148, 163, 184, 0.22)',
          fontSize: 16,
          lineHeight: 1.8,
          color: '#F8FAFC',
          fontWeight: 600,
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', marginBottom: 8 }}>
          {es ? "Toca un término resaltado para ver qué significa" : "Tap Any Highlighted Poker Word To Decode It Live"}
        </div>
        <p style={{ margin: 0 }}>
          &ldquo;
          {currentSentence.parts.map((part, idx) => {
            if (!part.slug) {
              return <React.Fragment key={idx}>{part.text}</React.Fragment>;
            }
            const isSelected = activeEntry?.slug === part.slug;
            return (
              <button
                key={`${part.slug}-${idx}`}
                type="button"
                onClick={() => handlePickToken(part.slug)}
                aria-pressed={isSelected}
                style={{
                  display: 'inline',
                  margin: '0 1px',
                  padding: '2px 7px',
                  borderRadius: 4,
                  border: isSelected ? '1px solid #00D4FF' : '1px solid rgba(56, 189, 248, 0.35)',
                  background: isSelected ? 'rgba(0, 212, 255, 0.22)' : 'rgba(56, 189, 248, 0.1)',
                  color: isSelected ? '#FFFFFF' : '#BAE6FD',
                  fontSize: 15,
                  fontWeight: 800,
                  cursor: 'pointer',
                  lineHeight: 1.4,
                }}
              >
                {part.label}
              </button>
            );
          })}
          &rdquo;
        </p>
      </div>

      {/* Live Decoded Definition Panel */}
      {activeEntry && (
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: 14,
            borderRadius: 8,
            background: '#040D18',
            border: '1px solid rgba(0, 212, 255, 0.32)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#00D4FF' }}>{activeEntry.term}</div>
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {activeEntry.category}
            </span>
          </div>
          <div style={{ fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.6 }}><AcademyCopy text={activeEntry.shortDef} /></div>
          {activeEntry.example && (
            <div style={{ fontSize: 13, color: '#94A3B8', lineHeight: 1.55 }}>
              <strong style={{ color: '#CBD5E1' }}>{es ? "Ejemplo en la mesa:" : "Table Example:"}</strong> {activeEntry.example}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 3. COURSE 2.3: 6-SCENARIO UNWRITTEN LIVE POKER ETIQUETTE METER
// ============================================================================

const ETIQUETTE_SCENARIOS = [
  {
    id: 'showdown-speed',
    title: 'Fast Showdown vs. Slowrolling',
    proMove: 'Table Your Winning Hand Face-Up Right Away When Called On The River.',
    violationMove: 'Pause For 10 Seconds Staring At The Nuts Before Smiling And Rolling Over A Full House.',
    proVerdict: 'Pro Approval - Keeps Games Friendly, Fast & Respected',
    violationVerdict: 'Table Friction & Floor Attention - Major Etiquette Violation',
    explanation:
      'Slowrolling wastes everyone else\'s time and humiliates the opponent who called. Flipping your hand promptly earns instant respect from regulars and dealers.',
  },
  {
    id: 'multiway-talk',
    title: 'Talking During A Multiway Pot',
    proMove: 'Stay Silent About Your Folded Cards And Never Coach Or Speculate While 2+ Players Remain.',
    violationMove: 'Say "Oh Man, I Folded The King!" Or Discuss Possible Flush Draws Mid-Hand.',
    proVerdict: 'Pro Approval - Protects One-Player-To-A-Hand Integrity',
    violationVerdict: 'Floor Warning - Directly Alters Action In An Active Pot',
    explanation:
      'Mentioning folded cards or reading the board aloud during a multiway hand violates One Player To A Hand and routinely draws a formal Floor warning.',
  },
  {
    id: 'protect-cards',
    title: 'Protecting Your Hole Cards',
    proMove: 'Place A Chip Or Card Protector Directly On Your Cards Every Single Hand.',
    violationMove: 'Leave Unprotected Cards Near The Betting Line Where The Dealer Can Accidentally Sweep Them.',
    proVerdict: 'Good Practice - Easier To Identify Your Live Hand',
    violationVerdict: 'Preventable Disaster - Mucked Unprotected Hand Is Usually Dead',
    explanation:
      'Protect your hand. If the dealer sweeps it away, speak up immediately. The floor must be able to identify the cards with certainty to return them.',
  },
  {
    id: 'out-of-turn',
    title: 'Acting Out Of Turn',
    proMove: 'Follow the action clockwise and wait until it is your turn. Ask the dealer if you are unsure.',
    violationMove: 'Toss In A Call Or Fold Early While Two Seats Ahead Of You Are Still Thinking.',
    proVerdict: 'Pro Approval - Clean Table Flow & Zero Free Info Leaked',
    violationVerdict: 'Floor Warning - Binding Action Rule & Unfair Information Leak',
    explanation:
      'With three or more players, TDA Rule 55A makes an out-of-turn fold binding. An early call binds you if the price stays the same. A check, call or fold by a skipped player leaves that price unchanged.',
  },
  {
    id: 'rabbit-hunting',
    title: 'Rabbit Hunting',
    proMove: 'Accept The Fold Cleanly, Let The Dealer Clear The Deck, And Move Straight To The Next Hand.',
    violationMove: 'Repeatedly Ask The Dealer To Flip Unused Turn Or River Cards After Everyone Folded.',
    proVerdict: 'Pro Approval - Faster Hands Per Hour & Zero Tilt Fuel',
    violationVerdict: 'Table Friction - Banned In Most Rooms & Slows Down The Game',
    explanation:
      'Most casino poker rooms ban rabbit hunting altogether. Seeing the card you "would have hit" only invites emotional tilt and slows the dealer down.',
  },
  {
    id: 'tipping-dealer',
    title: 'Tipping The Dealer',
    proMove: 'Thank the dealer. Where tips are allowed, you can offer one after receiving the pot.',
    violationMove: 'Berate The Dealer For Bad River Cards Or Never Acknowledge Good Pace And Clean Pots.',
    proVerdict: 'Pro Approval - Smooth Room Energy & Great Table Karma',
    violationVerdict: 'Table Friction - Dealers Control Zero Cards And Keep The Game Fair',
    explanation:
      'Treat the dealer respectfully regardless of the result. Tipping customs vary by room.',
  },
];

export function InlineEtiquetteMeter({ lang = 'en' } = {}) {
  const es = lang === 'es';
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [stance, setStance] = useState('pro'); // 'pro' | 'violation'
  const [checkedIds, setCheckedIds] = useState([ETIQUETTE_SCENARIOS[0].id]);

  const scenarios = es ? ETIQUETTE_SCENARIOS.map((item) => ({ ...item, ...spanish.ETIQUETTE[item.id] })) : ETIQUETTE_SCENARIOS;
  const activeScenario = scenarios[scenarioIdx] || scenarios[0];
  const isPro = stance === 'pro';

  function handleSelectScenario(idx) {
    setScenarioIdx(idx);
    const nextId = ETIQUETTE_SCENARIOS[idx].id;
    if (!checkedIds.includes(nextId)) {
      setCheckedIds((prev) => [...prev, nextId]);
    }
  }

  return (
    <section
      className="sp-academy-final-widget"
      lang={es ? 'es' : 'en'}
      aria-label={es ? "Práctica de etiqueta en la mesa" : "Unwritten Live Poker Etiquette Meter"}
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(244, 248, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FINAL_WIDGET_STYLES }} />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Scale size={16} color="#F4F8FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            {es ? "Etiqueta en la mesa: seis situaciones" : "Unwritten Live Poker Etiquette Meter (6 Scenarios)"}
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(244, 248, 255, 0.14)',
            border: '1px solid rgba(244, 248, 255, 0.32)',
            color: '#F4F8FF',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {es ? `Situaciones vistas: ${checkedIds.length}/${scenarios.length}` : `Reviewed ${checkedIds.length}/${countLabel(ETIQUETTE_SCENARIOS.length, 'Scenario')}`}
        </span>
      </div>

      {/* 6 Scenario Picker Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
        {scenarios.map((item, idx) => {
          const active = idx === scenarioIdx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectScenario(idx)}
              aria-pressed={active}
              style={{
                minHeight: 44,
                padding: '8px 10px',
                borderRadius: 6,
                border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.22)',
                background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                color: active ? '#FFFFFF' : '#CBD5E1',
                fontSize: 12.5,
                fontWeight: 700,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              {idx + 1}. {item.title}
            </button>
          );
        })}
      </div>

      {/* Compare Toggle: Pro Move vs Violation */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <button
          type="button"
          onClick={() => setStance('pro')}
          aria-pressed={isPro}
          style={{
            minHeight: 72,
            padding: 12,
            borderRadius: 6,
            border: isPro ? '1px solid #F4F8FF' : '1px solid rgba(148, 163, 184, 0.22)',
            background: isPro ? 'rgba(244, 248, 255, 0.14)' : '#0B1220',
            color: '#F8FAFC',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'grid',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#F4F8FF', textTransform: 'uppercase' }}>
            {es ? "Buena conducta" : "Pro Table Conduct"}
          </span>
          <span style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>{activeScenario.proMove}</span>
        </button>

        <button
          type="button"
          onClick={() => setStance('violation')}
          aria-pressed={!isPro}
          style={{
            minHeight: 72,
            padding: 12,
            borderRadius: 6,
            border: !isPro ? '1px solid #F87171' : '1px solid rgba(148, 163, 184, 0.22)',
            background: !isPro ? 'rgba(248, 113, 113, 0.14)' : '#0B1220',
            color: '#F8FAFC',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'grid',
            gap: 4,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
            {es ? "Falta de etiqueta" : "Etiquette Violation"}
          </span>
          <span style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>{activeScenario.violationMove}</span>
        </button>
      </div>

      {/* Meter Gauge & Verdict */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: 14,
          borderRadius: 8,
          background: isPro ? 'rgba(244, 248, 255, 0.12)' : 'rgba(248, 113, 113, 0.12)',
          border: isPro ? '1px solid #F4F8FF' : '1px solid #F87171',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 800 }}>
          <span style={{ color: '#FCA5A5' }}>{es ? "Posible advertencia de sala" : "Floor Warning / Friction"}</span>
          <span style={{ color: '#F4F8FF' }}>{es ? "Conducta respetuosa" : "Pro Approval"}</span>
        </div>
        <div
          style={{
            height: 10,
            borderRadius: 4,
            background: '#040D18',
            border: '1px solid rgba(148, 163, 184, 0.24)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: isPro ? '94%' : '18%',
              background: isPro ? '#F4F8FF' : '#F87171',
            }}
          />
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 14,
            fontWeight: 900,
            color: isPro ? '#F4F8FF' : '#FCA5A5',
          }}
        >
          {isPro ? <CheckCircle2 size={16} aria-hidden="true" /> : <ShieldAlert size={16} aria-hidden="true" />}
          <span>{isPro ? activeScenario.proVerdict : activeScenario.violationVerdict}</span>
        </div>

        <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{activeScenario.explanation}</div>
      </div>
    </section>
  );
}

// ============================================================================
// 4. COURSE 3.3: FACING-A-RAISE & BIG BLIND DEFENSE MATRIX (pokerMath)
// ============================================================================

const DEFENSE_HANDS = [
  { id: 'premiums', label: 'AA / KK / QQ', sample: ['As', 'Ad'], eqVsUtg: 0.78, eqVsBtn: 0.83 },
  { id: 'big-broadway', label: 'AK / AQs', sample: ['As', 'Ks'], eqVsUtg: 0.56, eqVsBtn: 0.65 },
  { id: 'mid-broadway', label: 'AJs / KQs', sample: ['Kh', 'Qh'], eqVsUtg: 0.45, eqVsBtn: 0.57 },
  { id: 'mid-spec', label: '88 / 77 / 76s', sample: ['7d', '6d'], eqVsUtg: 0.37, eqVsBtn: 0.47 },
  { id: 'offsuit-trap', label: 'KJo / QTo', sample: ['Kd', 'Jc'], eqVsUtg: 0.31, eqVsBtn: 0.43 },
];

const OPENER_POSITIONS = [
  { id: 'UTG', label: 'UTG Tight (13% Range)', tightness: 'Tight Early-Position Openers Carry Heavy Premiums And Big Kickers.' },
  { id: 'BTN', label: 'BTN Wide (45% Range)', tightness: 'Button Openers Steal Wide With Suited Connectors, Low Pairs & Weak Broadways.' },
];

const RAISE_SIZES = [
  { id: '2.5x', label: '2.5x Open (Call 1.5 BB)', openBB: 2.5 },
  { id: '4x', label: '4x Open (Call 3.0 BB)', openBB: 4.0 },
];

function evaluateBigBlindDecision({ handId, openerId, raiseId, reqEq, rawEq, es }) {
  if (handId === 'premiums') {
    return {
      verdict: es ? 'Resubir por valor' : '3-Bet For Value',
      tone: 'cyan',
      rationale: es ? `Con una equidad estimada del ${pct(rawEq, 1)}, estas parejas van por delante de este rango. Resube para que te paguen manos peores.` : `At ${pct(rawEq, 1)} illustrative equity against this range, these pairs are ahead. A reraise can build the pot against weaker hands.`,
    };
  }
  if (handId === 'big-broadway') {
    if (openerId === 'BTN' || raiseId === '2.5x') {
      return {
        verdict: es ? 'Resubir por valor' : '3-Bet For Value',
        tone: 'cyan',
        rationale: es ? `Con un ${pct(rawEq, 1)} frente a ese rango, resubir puede extraer valor de manos peores.` : `With ${pct(rawEq, 1)} illustrative equity against this range, reraising can earn value if weaker hands call.`,
      };
    }
    return {
      verdict: es ? 'Defender igualando' : 'Defend Call',
      tone: 'emerald',
      rationale: es ? `Frente a una subida a 4 ciegas desde primera posición, igualar exige un ${pct(reqEq, 1)} para cubrir el precio. Así controlas el tamaño del bote estando fuera de posición.` : `Calling the 4 BB open costs 3 BB. The break-even equity is ${pct(reqEq, 1)} before future betting or fees. Calling keeps the pot smaller than reraising out of position.`,
    };
  }
  if (handId === 'mid-broadway') {
    if (openerId === 'BTN' && raiseId === '2.5x') {
      return {
        verdict: es ? 'Resubir por valor' : '3-Bet For Value',
        tone: 'cyan',
        rationale: es ? `Cuando el botón abre a 2,5 ciegas con muchas manos, AJs y KQs superan a varios de sus ases y reyes. La resubida puede cobrar a esas manos.` : `Against a wide 2.5 BB button open, AJs can dominate weaker aces and KQs can dominate weaker kings. A reraise can earn value from those hands.`,
      };
    }
    if (openerId === 'UTG' && raiseId === '4x') {
      return {
        verdict: es ? 'Retirarse' : 'Disciplined Fold',
        tone: 'rose',
        rationale: es ? `Ante una apertura a 4 ciegas desde primera posición, igualar exige un ${pct(reqEq, 1)} de equidad sin más apuestas ni comisión. AK, AQ y las parejas altas pueden dominar tu mano.` : `Calling requires ${pct(reqEq, 1)} equity before future betting or fees. Against a tight early opener, even a flopped top pair can lose to a stronger kicker or an overpair.`,
      };
    }
    return {
      verdict: es ? 'Defender igualando' : 'Defend Call',
      tone: 'emerald',
      rationale: es ? `Estas cartas altas del mismo palo pueden ligar pareja alta o proyecto de color. El precio de igualar exige un ${pct(reqEq, 1)}.` : `Calling needs ${pct(reqEq, 1)} equity before future betting or fees. These suited hands can flop top pair or a flush draw.`,
    };
  }
  if (handId === 'mid-spec') {
    if (raiseId === '2.5x') {
      return {
        verdict: es ? 'Defender igualando' : 'Defend Call',
        tone: 'emerald',
        rationale: es ? `Igualar 1,5 ciegas exige un ${pct(reqEq, 1)}. Puedes cerrar la acción y ganar más fichas después si ligas una mano fuerte.` : `A 1.5 BB call closes the action. Its break-even equity is ${pct(reqEq, 1)} before future betting or fees. A set or straight could win more chips if stacks are deep enough.`,
      };
    }
    if (openerId === 'BTN') {
      return {
        verdict: es ? 'Defender igualando' : 'Defend Call',
        tone: 'emerald',
        rationale: es ? `Incluso ante 4 ciegas del botón, tu mano conserva posibilidades frente a un rango amplio. El precio exige un ${pct(reqEq, 1)}.` : `Even Against A 4x Button Open (${pct(reqEq, 1)} Price), Your Hand Retains Solid Playability Against A Wide Button Range.`,
      };
    }
    return {
      verdict: es ? 'Retirarse' : 'Disciplined Fold',
      tone: 'rose',
      rationale: es ? `Pagar 3 ciegas fuera de posición exige un ${pct(reqEq, 1)}. Contra un rango estrecho, a menudo te enfrentarás a una pareja mayor.` : `Calling 3 BB Out Of Position Against A Tight 4x UTG Range Demands ${pct(reqEq, 1)} Equity And Leaves You Facing Overpairs Too Often.`,
    };
  }
  // KJo / QTo offsuit trap hands
  if (openerId === 'BTN' && raiseId === '2.5x') {
    return {
      verdict: es ? 'Defender igualando' : 'Defend Call',
      tone: 'emerald',
      rationale: es ? `Ante 2,5 ciegas del botón, KJo y QTo tienen un ${pct(rawEq, 1)} frente a ese rango. El precio exige un ${pct(reqEq, 1)}.` : `In this example KJo and QTo have ${pct(rawEq, 1)} equity against a wide button range. The 1.5 BB call requires ${pct(reqEq, 1)} before future betting or fees.`,
    };
  }
  return {
    verdict: es ? 'Retirarse' : 'Disciplined Fold',
    tone: 'rose',
    rationale: es ? `Contra un rango fuerte o una apertura grande, una pareja media puede costarte fichas adicionales. El precio exige un ${pct(reqEq, 1)}.` : `The call requires ${pct(reqEq, 1)} equity before future betting or fees. Pairing a king or queen can cost you more chips against a better kicker.`,
  };
}

export function InlineFacingRaiseMatrix({ lang = 'en' } = {}) {
  const es = lang === 'es';
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle = resolveAcademyDeckStyle(prefs);
  const [handId, setHandId] = useState('mid-broadway');
  const [openerId, setOpenerId] = useState('BTN');
  const [raiseId, setRaiseId] = useState('2.5x');

  const activeHand = DEFENSE_HANDS.find((h) => h.id === handId) || DEFENSE_HANDS[0];
  const openers = es ? OPENER_POSITIONS.map((item) => ({ ...item, ...spanish.OPENERS[item.id] })) : OPENER_POSITIONS;
  const activeOpener = openers.find((p) => p.id === openerId) || openers[0];
  const activeRaise = RAISE_SIZES.find((r) => r.id === raiseId) || RAISE_SIZES[0];

  // BB already posted 1 BB (SB 0.5 BB + BB 1.0 BB + opener's matching 1.0 BB = 2.5 BB base)
  // Calling callBB = openBB - 1 into 2.5 BB base matches exact BB pot odds: callBB / (2.5 + 2 * callBB)
  const callBB = activeRaise.openBB - 1;
  const reqEq = requiredEquity(callBB, 2.5);
  const rawEq = openerId === 'UTG' ? activeHand.eqVsUtg : activeHand.eqVsBtn;
  const totalPotAfterCall = (2.5 + 2 * callBB).toFixed(1);

  const decision = evaluateBigBlindDecision({
    handId: activeHand.id,
    openerId: activeOpener.id,
    raiseId: activeRaise.id,
    reqEq,
    rawEq,
    es,
  });

  const tonePalette = {
    cyan: { border: '#00D4FF', bg: 'rgba(0, 212, 255, 0.14)', text: '#00D4FF' },
    emerald: { border: '#F4F8FF', bg: 'rgba(244, 248, 255, 0.14)', text: '#F5F9FF' },
    rose: { border: '#F87171', bg: 'rgba(248, 113, 113, 0.14)', text: '#FCA5A5' },
  }[decision.tone];

  return (
    <section
      className="sp-academy-final-widget"
      lang={es ? 'es' : 'en'}
      aria-label={es ? "Defensa de la ciega grande ante una subida" : "Facing-A-Raise And Big Blind Defense Matrix"}
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FINAL_WIDGET_STYLES }} />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Swords size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            {es ? "Defiende la ciega grande ante una subida" : "Facing-A-Raise & Big Blind Defense Matrix"}
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          {es ? "Precio de igualar" : "Pot Odds Before Future Bets Or Fees"}
        </span>
      </div>

      {/* Step 1: Pick Your Hand */}
      <div style={{ display: 'grid', gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
          {es ? "1. Elige tu mano en la ciega grande" : "1. Pick Your Big Blind Hand"}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {DEFENSE_HANDS.map((hand) => {
            const active = hand.id === handId;
            return (
              <button
                key={hand.id}
                type="button"
                onClick={() => setHandId(hand.id)}
                aria-pressed={active}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: active ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.24)',
                  background: active ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                  color: active ? '#FFFFFF' : '#CBD5E1',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {hand.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2 & 3: Opener Position & Raise Size */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
            {es ? "2. Posición de quien subió" : "2. Opener Position"}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {openers.map((pos) => {
              const active = pos.id === openerId;
              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => setOpenerId(pos.id)}
                  aria-pressed={active}
                  style={{
                    minHeight: 44,
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: active ? '1px solid #38BDF8' : '1px solid rgba(148, 163, 184, 0.22)',
                    background: active ? 'rgba(56, 189, 248, 0.16)' : '#0B1220',
                    color: active ? '#BAE6FD' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 700,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {pos.label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
            {es ? "3. Tamaño de la subida" : "3. Open Raise Size"}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {RAISE_SIZES.map((sz) => {
              const active = sz.id === raiseId;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => setRaiseId(sz.id)}
                  aria-pressed={active}
                  style={{
                    minHeight: 44,
                    padding: '6px 12px',
                    borderRadius: 6,
                    border: active ? '1px solid #F4F8FF' : '1px solid rgba(148, 163, 184, 0.22)',
                    background: active ? 'rgba(244, 248, 255, 0.14)' : '#0B1220',
                    color: active ? '#F4F8FF' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 700,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {es ? `Subida a ${sz.openBB.toLocaleString('es')} BB (igualar ${(sz.openBB - 1).toLocaleString('es')} BB)` : sz.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Math Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 10 }}>
        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(0, 212, 255, 0.24)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>{es ? "Equidad necesaria sin más apuestas ni comisión" : "Break-Even Equity Before Future Bets Or Fees"}</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#00D4FF', marginTop: 2 }}>{pct(reqEq, 1)}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>
            {es ? `Igualas ${callBB.toLocaleString('es')} BB para un bote tras igualar de ${Number(totalPotAfterCall).toLocaleString('es')} BB` : `Call ${callBB.toFixed(1)} BB Into ${totalPotAfterCall} BB Pot After Calling`}
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(56, 189, 248, 0.24)' }}>
          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>{es ? 'Equidad ilustrativa frente a' : 'Illustrative Equity Vs'} {openerId}</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: '#38BDF8', marginTop: 2 }}>{pct(rawEq, 1)}</div>
          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>{es ? `Frente al rango de ${activeOpener.id}` : `${activeOpener.id} Range Matchup`}</div>
        </div>

        <div style={{ padding: 12, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148, 163, 184, 0.2)', display: 'flex', alignItems: 'center', gap: 8 }}>
          {activeHand.sample.map((code) => (
            <Card
              key={code}
              rank={code[0]}
              suit={code[1]}
              size="small"
              animate="none"
              fourColorDeck={prefs.fourColorDeck}
              colorBlindDeck={prefs.colorBlindDeck}
              deckStyle={resolvedDeckStyle}
            lang={lang}
            />
          ))}
        </div>
      </div>

      {/* Action Verdict */}
      <div
        role="status"
        aria-live="polite"
        style={{
          padding: 14,
          borderRadius: 8,
          background: tonePalette.bg,
          border: `1px solid ${tonePalette.border}`,
          display: 'grid',
          gap: 6,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 900, color: tonePalette.text }}>
          <Sparkles size={16} aria-hidden="true" />
          <span>{es ? 'Decisión:' : 'Verdict:'} {decision.verdict}</span>
        </div>
        <div style={{ fontSize: 13.5, color: '#F8FAFC', lineHeight: 1.55 }}>{decision.rationale}</div>
        <div style={{ fontSize: 12.5, color: '#CBD5E1' }}>{activeOpener.tightness}</div>
      </div>
    </section>
  );
}
