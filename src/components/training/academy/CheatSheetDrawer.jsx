/**
 * CheatSheetDrawer.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Pocket Reference Drawer accessible during Academy lessons & labs (hidden
 * during graded Boss Exams):
 *   1. Hand Rankings Ladder (Royal Flush -> High Card)
 *   2. 6-Max & 9-Max Seat Positions & Preflop/Postflop Order
 *   3. Live Computed Rule-of-4-and-2 & Pot Odds Cheat Table (pokerMath.js)
 *   4. Top 10 Live Casino & Home-Game Etiquette Laws
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import { X, BookMarked, Layers, Compass, Calculator, ShieldAlert } from 'lucide-react';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
} from '../../../lib/learn/pokerMath';

const HAND_LADDER = [
  { rank: 1, name: 'Royal Flush', example: 'A♠ K♠ Q♠ J♠ T♠', note: 'Highest possible hand; unbeatable.' },
  { rank: 2, name: 'Straight Flush', example: '9♥ 8♥ 7♥ 6♥ 5♥', note: 'Five in sequence, same suit.' },
  { rank: 3, name: 'Four Of A Kind', example: 'Q♠ Q♥ Q♦ Q♣ A♠', note: 'Quads + highest kicker.' },
  { rank: 4, name: 'Full House', example: 'K♠ K♥ K♦ 7♣ 7♠', note: 'Three of a kind + pair (trips break ties first).' },
  { rank: 5, name: 'Flush', example: 'A♦ J♦ 8♦ 5♦ 2♦', note: 'Any 5 same suit; beats a Straight.' },
  { rank: 6, name: 'Straight', example: '8♣ 7♦ 6♥ 5♠ 4♣', note: '5 in sequence, mixed suits (A-2-3-4-5 is lowest).' },
  { rank: 7, name: 'Three Of A Kind', example: '9♠ 9♥ 9♦ A♣ J♠', note: 'Set (pocket pair) or Trips (board pair).' },
  { rank: 8, name: 'Two Pair', example: 'A♠ A♣ T♥ T♦ K♠', note: 'Highest pair wins; then 2nd pair; then kicker.' },
  { rank: 9, name: 'One Pair', example: 'J♥ J♣ A♠ 9♦ 4♣', note: '3 kickers play; never forget your kicker.' },
  { rank: 10, name: 'High Card', example: 'A♠ K♦ 9♣ 6♥ 2♠', note: 'No pair; compare highest card down to 5th.' },
];

const POT_ODDS_ROWS = [
  { label: '1/4 Pot Bet', bet: 25, pot: 100 },
  { label: '1/3 Pot Bet', bet: 33.33, pot: 100 },
  { label: '1/2 Pot Bet', bet: 50, pot: 100 },
  { label: '2/3 Pot Bet', bet: 66.67, pot: 100 },
  { label: 'Full Pot Bet', bet: 100, pot: 100 },
  { label: '1.5x Overbet', bet: 150, pot: 100 },
];

const OUTS_ROWS = [
  { draw: 'Pocket Pair To Set', outs: 2 },
  { draw: 'Gutshot Straight Draw', outs: 4 },
  { draw: 'Two Overcards', outs: 6 },
  { draw: 'Open-Ended Straight (OESD)', outs: 8 },
  { draw: 'Flush Draw', outs: 9 },
  { draw: 'Flush + Gutshot Combo', outs: 12 },
  { draw: 'Flush + OESD Monster Draw', outs: 15 },
];

const ETIQUETTE_LAWS = [
  'One-Chip Rule: Silently tossing ONE oversized chip facing a bet is ALWAYS a Call - say "Raise" first.',
  'No String Bets: Announce your raise amount verbally OR move all chips in ONE continuous motion.',
  'Verbal Is Binding: Saying "Call", "Raise", or "All-In" in turn locks your action immediately.',
  'Act In Turn: Never fold, check, or gesture before the action reaches your seat.',
  'Protect Your Cards: Place a chip on your hole cards; cards touching the muck are dead.',
  'One Player To A Hand: Never discuss folded cards, react to the board, or advise anyone mid-hand.',
  'Showdown Order: Last river aggressor shows first; if checked down, left of the Button shows first.',
  'No Slowrolling: Flip winning hands promptly at showdown - stalling to tease is bad form.',
  'Big Chips In Front: Always keep your highest-denomination chips visible at the front of your stack.',
  'When In Doubt, Call Floor: Stay calm and ask the dealer to call the Floor Director for any rule dispute.',
];

export default function CheatSheetDrawer({ isOpen, onClose }) {
  const [tab, setTab] = useState('rankings');

  if (!isOpen) return null;

  const tabs = [
    { id: 'rankings', label: 'Rankings', Icon: Layers },
    { id: 'positions', label: 'Positions', Icon: Compass },
    { id: 'math', label: 'Math', Icon: Calculator },
    { id: 'etiquette', label: 'Live Rules', Icon: ShieldAlert },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Poker Pocket Cheat Sheet"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(3, 7, 18, 0.72)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose?.(); }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        style={{
          width: 'min(520px, 100vw)',
          height: '100%',
          background: '#0B1220',
          borderLeft: '1px solid rgba(0, 212, 255, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          color: '#F1F5F9',
        }}
      >
        <div
          style={{
            padding: '16px 18px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={18} color="#00D4FF" aria-hidden="true" />
            <strong style={{ fontSize: 16 }}>Pocket Reference Cheat Sheet</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pocket Reference"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(148, 163, 184, 0.25)',
              background: 'rgba(255,255,255,0.04)',
              color: '#E2E8F0',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Cheat sheet sections"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 6,
            padding: '10px 14px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
          }}
        >
          {tabs.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                style={{
                  minHeight: 44,
                  borderRadius: 10,
                  border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.2)',
                  background: active ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255,255,255,0.03)',
                  color: active ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
          {tab === 'rankings' && (
            <div style={{ display: 'grid', gap: 8 }}>
              <p style={{ margin: '0 0 6px', fontSize: 13, color: '#94A3B8' }}>
                Best 5-Card Hand Wins Using Any Mix Of Your 2 Hole Cards And 5 Board Cards. Suits Never Break Ties.
              </p>
              {HAND_LADDER.map((h) => (
                <div
                  key={h.rank}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(148,163,184,0.14)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                      #{h.rank} {h.name}
                    </strong>
                    <code style={{ fontSize: 12, color: '#00D4FF', fontWeight: 700 }}>{h.example}</code>
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 3 }}>{h.note}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'positions' && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.25)' }}>
                <strong style={{ fontSize: 13, color: '#00D4FF' }}>Action Order Shift (Crucial!)</strong>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <strong>Preflop:</strong> Starts Immediately Left Of The Big Blind (<strong>UTG</strong>) And Ends With The Big Blind.<br />
                  <strong>Postflop (Flop/Turn/River):</strong> Starts Immediately Left Of The Dealer Button (<strong>SB</strong>) And Ends With The <strong>Button (BTN)</strong>.
                </p>
              </div>
              {[
                { seat: 'UTG (Under The Gun)', open: 'about 15%', note: 'First to act preflop. Play tightest - premiums, strong pairs & top broadways.' },
                { seat: 'HJ / MP (Hijack / Middle)', open: 'about 20-24%', note: 'Add suited broadways, medium pairs & top suited connectors.' },
                { seat: 'CO (Cutoff)', open: 'about 28%', note: 'Second-best seat. Only the Button has position on you.' },
                { seat: 'BTN (Dealer Button)', open: 'about 42%+', note: 'Most profitable seat at the table - acts LAST on Flop, Turn & River.' },
                { seat: 'SB (Small Blind)', open: 'Raise or Fold', note: 'Worst postflop seat (acts first every street). Avoid weak limping.' },
                { seat: 'BB (Big Blind)', open: 'Defend Wide', note: 'Already invested 1BB and closes preflop action - good pot odds to defend.' },
              ].map((row) => (
                <div
                  key={row.seat}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(148,163,184,0.14)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <strong style={{ color: '#F8FAFC' }}>{row.seat}</strong>
                    <span style={{ color: '#4ADE80', fontWeight: 700 }}>{row.open}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 3 }}>{row.note}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'math' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14, color: '#00D4FF' }}>
                  Pot Odds Break-Even Equity (Live Computed)
                </h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', textAlign: 'left', color: '#94A3B8' }}>
                      <th style={{ padding: '6px 4px' }}>Villain Bet Size</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Equity Needed To Call</th>
                    </tr>
                  </thead>
                  <tbody>
                    {POT_ODDS_ROWS.map((r) => (
                      <tr key={r.label} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                        <td style={{ padding: '7px 4px' }}>{r.label}</td>
                        <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700, color: '#4ADE80' }}>
                          {pct(requiredEquity(r.bet, r.pot), 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14, color: '#38BDF8' }}>
                  Outs &amp; Rule Of 4 And 2 Vs. Exact Odds
                </h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', textAlign: 'left', color: '#94A3B8' }}>
                      <th style={{ padding: '6px 4px' }}>Draw</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Outs</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Flop (×4 / Exact)</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Turn (×2 / Exact)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {OUTS_ROWS.map((r) => (
                      <tr key={r.draw} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                        <td style={{ padding: '7px 4px' }}>{r.draw}</td>
                        <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700 }}>{r.outs}</td>
                        <td style={{ padding: '7px 4px', textAlign: 'right', color: '#00D4FF' }}>
                          {r.outs * 4}% / {pct(hitByRiver(r.outs), 1)}
                        </td>
                        <td style={{ padding: '7px 4px', textAlign: 'right', color: '#CBD5E1' }}>
                          {r.outs * 2}% / {pct(hitOnRiver(r.outs), 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'etiquette' && (
            <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 10, fontSize: 13, lineHeight: 1.5 }}>
              {ETIQUETTE_LAWS.map((rule, idx) => (
                <li key={idx} style={{ color: '#E2E8F0' }}>
                  {rule}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
