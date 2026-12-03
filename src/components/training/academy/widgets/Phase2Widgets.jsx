/**
 * Phase2Widgets.jsx
 * ===========================================================================
 * Lazy-loaded Phase 2 inline interactive sandboxes (Courses 2.1 - 2.4):
 *   - InlineVerbalActionSimulator
 *   - InlineFirstCasinoWalkthrough
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, MessageSquare, Play, ShieldAlert, XCircle } from 'lucide-react';
import Card from '../../Card';
import Chip from '../../Chip';

/**
 * 7. Interactive "Say It First - Live Casino Action Builder" (Phase 2, Course 2.2)
 */
const VERBAL_ACTION_SCENARIOS = [
  {
    id: 'one-chip-raise',
    shortLabel: 'Raise To $45 With $100 Chip',
    situation: 'Facing A $15 Bet And You Want To Raise To $45 Using One $100 Black Chip',
    silentTrap:
      'Tossing A Single $100 Chip Across The Line Silently Triggers The One-Chip Rule (TDA Rule 45). The Dealer Must Rule It A $15 Call And Return $85 Change - Your Raise Is Lost.',
    spokenWords: '"Raise to forty-five."',
    dealerRuling:
      'Spoken Intent Is Binding First. Say "Raise to forty-five", Then Drop The $100 Chip - The Dealer Makes $55 Change And Puts $45 Into Play.',
  },
  {
    id: 'call-25',
    shortLabel: 'Call $25 Bet',
    situation: 'Facing A $25 Bet And You Want To Call Cleanly Using A Larger Chip Or Stack',
    silentTrap:
      'Saying "I see your $25 and..." Or Dropping Two $25 Chips Silently Can Trigger A String-Bet Warning Or An Unintended $50 Min-Raise.',
    spokenWords: '"Call."',
    dealerRuling:
      'One Crisp Word Locks In The $25 Call Immediately. Place Your Chip(s) Forward And Let The Dealer Handle Any Change.',
  },
  {
    id: 'all-in-140',
    shortLabel: 'All-In For $140',
    situation: 'Moving Your Entire $140 Stack Into The Middle Across Multiple Barrels',
    silentTrap:
      'Pushing One Stack Forward And Reaching Back For A Second Stack Without Speaking Is A String Bet - Only The First Motion Counts.',
    spokenWords: '"All-in."',
    dealerRuling:
      'Once You Declare "All-in" Clearly In Turn, You May Slide Your Stacks Forward In Separate Neat Motions With Zero String-Bet Risk.',
  },
  {
    id: 'flop-check',
    shortLabel: 'First To Act Flop Check',
    situation: 'You Are First To Act On The Flop And Want To Pass Action Without Betting',
    silentTrap:
      'Waving Your Hand Casually Or Saying "I pass" Can Be Misread As A Fold By The Dealer Or Seat To Your Left.',
    spokenWords: '"Check." (Plus Two Clear Taps On The Felt)',
    dealerRuling:
      'A Crisp Spoken "Check" Paired With Two Taps Keeps Your Cards Live And Signals Action Unmistakably Clockwise.',
  },
  {
    id: 'iso-limpers',
    shortLabel: 'Raise To $15 Over Limpers',
    situation: 'Preflop At $1/$2 Over Two $2 Limpers - You Want To Isolate To $15 Total',
    silentTrap:
      'Saying "Raise $15" Without The Word "To" Can Be Ruled As $15 MORE On Top Of $2 ($17 Total), And Pushing Chips One By One Risks A String Bet.',
    spokenWords: '"Raise to fifteen."',
    dealerRuling:
      'Including The Word "To" Eliminates Ambiguity Between Total Bet And Raise Increment. Slide Three $5 Red Chips Forward In One Clean Motion.',
  },
];

export function InlineVerbalActionSimulator() {
  const [selectedId, setSelectedId] = useState(VERBAL_ACTION_SCENARIOS[0].id);

  const active = useMemo(
    () => VERBAL_ACTION_SCENARIOS.find((item) => item.id === selectedId) || VERBAL_ACTION_SCENARIOS[0],
    [selectedId],
  );

  return (
    <section
      aria-label="Say It First Live Casino Action Builder"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <MessageSquare size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            Say It First - Live Casino Action Builder
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(74, 222, 128, 0.14)',
            border: '1px solid rgba(74, 222, 128, 0.35)',
            color: '#86EFAC',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          100% TDA Rule Safe
        </span>
      </div>

      {/* 5 Live Situation Switcher */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {VERBAL_ACTION_SCENARIOS.map((item) => {
          const selected = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              aria-pressed={selected}
              style={{
                minHeight: 38,
                padding: '6px 12px',
                borderRadius: 6,
                border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: selected ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {item.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Current Spot Banner */}
      <div
        style={{
          padding: 12,
          borderRadius: 6,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          fontSize: 13.5,
          color: '#F8FAFC',
          fontWeight: 700,
        }}
      >
        <span style={{ color: '#38BDF8', fontSize: 12, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
          Table Situation
        </span>
        {active.situation}
      </div>

      {/* Side-By-Side Trap vs Safe Comparison */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'rgba(248, 113, 113, 0.1)',
            border: '1px solid rgba(248, 113, 113, 0.4)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
            <XCircle size={15} aria-hidden="true" />
            <span>Silent Chip Trap (What Goes Wrong)</span>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>{active.silentTrap}</p>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'rgba(74, 222, 128, 0.1)',
            border: '1px solid rgba(74, 222, 128, 0.42)',
            display: 'grid',
            gap: 8,
            alignContent: 'start',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Exact Binding Spoken Words (100% TDA Safe)</span>
          </div>
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 6,
              background: '#040D18',
              border: '1px solid #00D4FF',
              color: '#00D4FF',
              fontSize: 17,
              fontWeight: 900,
            }}
          >
            {active.spokenWords}
          </div>
          <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.55 }}>{active.dealerRuling}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * 8. Interactive 5-Step First Live Poker Room Walkthrough (Phase 2, Course 2.4)
 */
const CASINO_WALKTHROUGH_STEPS = [
  {
    step: 1,
    title: 'Brush Desk & Waitlist',
    subtitle: 'Check In At The Poker Room Podium First',
    summary:
      'Walk Straight To The Front Desk (The Brush Podium), Ask For The Stake You Want (Such As $1/$2 Or $1/$3 No-Limit Holdem), And Give Your First Name Or Players Card.',
    dialogue: [
      { speaker: 'You', line: '"Hi, can I get on the $1/$2 No-Limit list under Alex?"' },
      { speaker: 'Brush Desk', line: '"You are third on the board, Alex. Have a seat nearby and listen for your name."' },
    ],
    rookieMistake:
      'Walking Past The Podium And Sitting At An Empty Chair Unannounced - That Seat Often Belongs To Someone On Dinner Break Or Already Assigned From The Waitlist.',
  },
  {
    step: 2,
    title: 'Cage Buy-In & Chip Rack',
    subtitle: 'Convert Cash To Table Chips Before Sitting',
    summary:
      'Ask The Brush Whether To Buy Chips At The Main Cage Or From A Table Chip Runner. A Standard First Buy-In Is 100 Big Blinds ($200 At $1/$2) Carried In A Clear Plastic Rack.',
    dialogue: [
      { speaker: 'You', line: '"$200 in red $5 chips for $1/$2 Holdem, please."' },
      { speaker: 'Cashier', line: '"Forty reds in a rack - good luck at the table."' },
    ],
    rookieMistake:
      'Buying In For The Table Minimum (20-30 Big Blinds) Where A Single Flop Bet Commits Your Stack, Or Handing Cash To A Dealer Mid-Hand.',
  },
  {
    step: 3,
    title: 'Sitting Down & Posting Blinds',
    subtitle: 'Unload In 20-Chip Stacks And Wait For The Big Blind',
    summary:
      'Take Your Called Seat, Stack Your Chips Neatly In Barrels Of 20 With Big Denominations Visible In Front, And Tell The Dealer You Will Wait For The Big Blind.',
    dialogue: [
      { speaker: 'Dealer', line: '"Welcome in! Do you want to post the $2 blind now or wait for the Big Blind?"' },
      { speaker: 'You', line: '"I will wait for the Big Blind, thank you."' },
    ],
    rookieMistake:
      'Posting A Dead Blind From Early Position Just To Get Dealt Two Hands Earlier - Waiting For The Big Blind Saves Free Chips Every Session.',
  },
  {
    step: 4,
    title: 'Tipping Dealers & Protecting Cards',
    subtitle: 'Protect Your Hole Cards And Tip Smoothly After Winning Pots',
    summary:
      'Keep A Single Chip Or Card Guard On Top Of Your Two Cards Whenever You Are In A Hand. Slide A $1 White Chip (Or $2-$5 On Big Pots) Toward The Dealer When You Drag A Pot.',
    dialogue: [
      { speaker: 'Dealer', line: '"Two pair holds - pot pushes to Seat 4."' },
      { speaker: 'You', line: '(Slide a $1 white chip forward) "Thank you, dealer."' },
    ],
    rookieMistake:
      'Leaving Unprotected Cards Near The Center Muck Line Where A Fast Dealer Can Accidentally Sweep Them Dead, Or Tossing Tips Into The Next Pot.',
  },
  {
    step: 5,
    title: 'Racking Up & Cashing Out',
    subtitle: 'Finish The Hand, Rack Up Cleanly, And Verify At The Cage',
    summary:
      'Wait Until The Hand Is Complete, Ask The Brush Or Dealer For An Empty Rack, Fill Your 20-Chip Barrels, Thank The Table, And Walk Straight To The Casino Cage To Cash Out.',
    dialogue: [
      { speaker: 'You', line: '"Could I grab a rack please? Good playing with everyone."' },
      { speaker: 'Cashier', line: '"Total comes to $345 - three hundreds, two twenties, and a five."' },
    ],
    rookieMistake:
      'Removing Chips Into Your Pocket While Still Seated (Going South Is Strictly Prohibited) Or Leaving Your Rack Unattended While Stepping Away.',
  },
];

export function InlineFirstCasinoWalkthrough() {
  const [stepIndex, setStepIndex] = useState(0);
  const active = CASINO_WALKTHROUGH_STEPS[stepIndex] || CASINO_WALKTHROUGH_STEPS[0];

  return (
    <section
      aria-label="First Live Poker Room Walkthrough"
      style={{
        padding: 18,
        borderRadius: 8,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Building2 size={16} color="#00D4FF" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
            First Live Poker Room Walkthrough
          </h3>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            background: 'rgba(0, 212, 255, 0.14)',
            border: '1px solid rgba(0, 212, 255, 0.32)',
            color: '#BAE6FD',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          Step {active.step} Of {CASINO_WALKTHROUGH_STEPS.length}
        </span>
      </div>

      {/* 5-Step Navigation Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
        {CASINO_WALKTHROUGH_STEPS.map((item, idx) => {
          const selected = idx === stepIndex;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-pressed={selected}
              style={{
                minHeight: 40,
                padding: '6px 10px',
                borderRadius: 6,
                border: selected ? '1px solid #00D4FF' : '1px solid rgba(148, 163, 184, 0.25)',
                background: selected ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                color: selected ? '#00D4FF' : '#CBD5E1',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {item.step}. {item.title}
            </button>
          );
        })}
      </div>

      {/* Step Content Card */}
      <div
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(56, 189, 248, 0.28)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Step {active.step} - {active.subtitle}
          </div>
          <div style={{ fontSize: 17, fontWeight: 900, color: '#F8FAFC', marginTop: 2 }}>{active.title}</div>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>{active.summary}</p>
        </div>

        {/* Realistic Table Dialogue */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: '#040D18',
            border: '1px solid rgba(0, 212, 255, 0.24)',
            display: 'grid',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
            Realistic Table Dialogue
          </div>
          {active.dialogue.map((row, idx) => (
            <div key={idx} style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
              <strong style={{ color: row.speaker === 'You' ? '#4ADE80' : '#38BDF8' }}>{row.speaker}:</strong>{' '}
              <span>{row.line}</span>
            </div>
          ))}
        </div>

        {/* Rookie Mistake To Avoid */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: 'rgba(248, 113, 113, 0.1)',
            border: '1px solid rgba(248, 113, 113, 0.38)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#F87171', textTransform: 'uppercase' }}>
            <ShieldAlert size={15} aria-hidden="true" />
            <span>Rookie Mistake To Avoid</span>
          </div>
          <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>{active.rookieMistake}</div>
        </div>

        {/* Prev / Next Stepper Controls */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
            style={{
              minHeight: 36,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: '#040D18',
              color: stepIndex === 0 ? '#94A3B8' : '#E2E8F0',
              fontSize: 12,
              fontWeight: 700,
              cursor: stepIndex === 0 ? 'not-allowed' : 'pointer',
              opacity: stepIndex === 0 ? 0.55 : 1,
            }}
          >
            Previous Step
          </button>
          <button
            type="button"
            disabled={stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1}
            onClick={() => setStepIndex((prev) => Math.min(CASINO_WALKTHROUGH_STEPS.length - 1, prev + 1))}
            style={{
              minHeight: 36,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid #00D4FF',
              background: 'rgba(0, 212, 255, 0.16)',
              color: '#00D4FF',
              fontSize: 12,
              fontWeight: 700,
              cursor: stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1 ? 'not-allowed' : 'pointer',
              opacity: stepIndex === CASINO_WALKTHROUGH_STEPS.length - 1 ? 0.55 : 1,
            }}
          >
            Next Step
          </button>
        </div>
      </div>
    </section>
  );
}
