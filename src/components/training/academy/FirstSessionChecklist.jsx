/**
 * FirstSessionChecklist.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Interactive First-Session Casino & Home-Game Readiness Checklist embedded
 * in Course 2.4 ("Your First Live Cardroom Or Home Game"). Persists checked
 * readiness milestones in localStorage and links directly to Poker Near Me
 * and Club Arena rehearsal tables.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ClipboardCheck, Compass, Gamepad2, RotateCcw } from 'lucide-react';
import { useHaptics } from '../../../hooks/useHaptics';
import { trainingSounds } from '../../../utils/trainingSounds';

const STORAGE_KEY = 'sp_academy_first_session_checklist_v1';

const CHECKLIST_ITEMS = [
  {
    id: 'waitlist',
    title: 'Check Live Waitlists & Stakes Before Leaving',
    detail: 'Use Poker Near Me & Club Commander to verify game stakes, open seats, and active rake structure.',
  },
  {
    id: 'bankroll',
    title: 'Set A Hard Session Buy-In & Stop-Loss Cap',
    detail: 'Decide your exact session stop-loss BEFORE sitting down and never chase losses on tilt.',
  },
  {
    id: 'verbal',
    title: 'Commit To Verbal-First Action Declarations',
    detail: 'Say "Call", "Raise To Fifteen", or "All-In" clearly before moving chips to avoid string bets or one-chip mistakes.',
  },
  {
    id: 'protect',
    title: 'Keep Your Cards Protected & Big Chips Visible',
    detail: 'Place a chip or card protector on your hole cards, keep high denominations in front, and wait for the Big Blind.',
  },
  {
    id: 'rehearse',
    title: 'Complete 10 Practice Hands In The Felt Lab Or Club Arena',
    detail: 'Build smooth clockwise action instincts in play-credit practice before stepping into a live room.',
  },
  {
    id: 'logging',
    title: 'Keep A 15-Second Hand Log Note Ready',
    detail: 'Jot down 2-3 tough hands after the session (Stakes, Seat, Cards, Board, Turn/River Action) to review in Training Games.',
  },
];

export default function FirstSessionChecklist() {
  const haptic = useHaptics();
  const [checked, setChecked] = useState({});

  useEffect(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
      if (raw) setChecked(JSON.parse(raw));
    } catch {}
  }, []);

  function toggleItem(id) {
    const willCheck = !checked[id];
    const next = { ...checked, [id]: willCheck };
    setChecked(next);
    if (willCheck) {
      haptic('success');
      trainingSounds.play('correct');
    } else {
      haptic('light');
    }
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
    } catch {}
  }

  function resetAll() {
    haptic('light');
    setChecked({});
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  const doneCount = CHECKLIST_ITEMS.filter((item) => Boolean(checked[item.id])).length;
  const allReady = doneCount === CHECKLIST_ITEMS.length;

  return (
    <section
      aria-label="First Live Cardroom Readiness Checklist"
      style={{
        marginTop: 18,
        padding: 18,
        borderRadius: 8,
        background: 'rgba(15, 23, 42, 0.84)',
        border: allReady ? '1px solid rgba(244, 248, 255, 0.45)' : '1px solid rgba(0, 212, 255, 0.28)',
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ClipboardCheck size={18} color={allReady ? '#F4F8FF' : '#00D4FF'} aria-hidden="true" />
          <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
            First-Session Live Cardroom Readiness Checklist ({doneCount}/{CHECKLIST_ITEMS.length})
          </strong>
        </div>

        <button
          type="button"
          onClick={resetAll}
          style={{
            minHeight: 38,
            padding: '0 10px',
            borderRadius: 6,
            border: '1px solid rgba(148,163,184,0.25)',
            background: 'rgba(255,255,255,0.04)',
            color: '#CBD5E1',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        {CHECKLIST_ITEMS.map((item) => {
          const isChecked = Boolean(checked[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isChecked}
              onClick={() => toggleItem(item.id)}
              style={{
                minHeight: 52,
                padding: '10px 14px',
                borderRadius: 6,
                border: isChecked ? '1px solid rgba(244, 248, 255, 0.45)' : '1px solid rgba(148,163,184,0.2)',
                background: isChecked ? 'rgba(244, 248, 255, 0.1)' : '#06101F',
                color: '#F1F5F9',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
              <CheckCircle2
                size={18}
                color={isChecked ? '#F4F8FF' : '#475569'}
                style={{ flexShrink: 0, marginTop: 2 }}
                aria-hidden="true"
              />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: isChecked ? '#BAE6FD' : '#F8FAFC' }}>
                  {item.title}
                </div>
                <div style={{ fontSize: 12.5, color: '#94A3B8', marginTop: 2, lineHeight: 1.45 }}>
                  {item.detail}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Link
          href="/hub/training/academy/felt-lab?tier=2"
          style={{
            minHeight: 44,
            padding: '0 14px',
            borderRadius: 6,
            background: '#00D4FF',
            color: '#06101F',
            fontWeight: 800,
            fontSize: 13,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Gamepad2 size={15} aria-hidden="true" />
          <span>Rehearse In Felt Lab Tier 2</span>
        </Link>
        <Link
          href="/hub/poker-near-me/lobby"
          style={{
            minHeight: 44,
            padding: '0 14px',
            borderRadius: 6,
            border: '1px solid rgba(56, 189, 248, 0.35)',
            background: 'rgba(56, 189, 248, 0.1)',
            color: '#BAE6FD',
            fontWeight: 700,
            fontSize: 13,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Compass size={15} aria-hidden="true" />
          <span>Browse Poker Near Me Rooms</span>
        </Link>
      </div>
    </section>
  );
}
