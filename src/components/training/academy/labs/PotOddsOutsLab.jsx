import React, { useMemo, useState } from 'react';
import {
  Calculator,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  ChevronRight,
  RotateCcw,
  Award,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Sparkles,
  Scale,
} from 'lucide-react';
import Card from '../../Card';
import {
  requiredEquity,
  priceOfCall,
  hitOnTurn,
  hitOnRiver,
  hitByRiver,
  pct,
  ruleOfFour,
  ruleOfTwo,
} from '../../../../lib/learn/pokerMath';

const SCENARIOS = [
  {
    id: 'nut-flush-flop',
    title: 'Nut Flush Draw on the Flop',
    street: 'flop',
    drawType: 'Flush Draw',
    hero: [
      { rank: 'A', suit: 'h' },
      { rank: '9', suit: 'h' },
    ],
    board: [
      { rank: 'K', suit: 'h' },
      { rank: '7', suit: 'h' },
      { rank: '2', suit: 'c' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'There are 13 hearts in the deck. You see 4 of them (Ah, 9h, Kh, 7h), leaving 9 unseen hearts to make the Nut Flush.',
    pot: 100,
    bet: 35,
    situation: 'Villain fires a small 35% pot continuation bet into $100 on the flop.',
    decisionTip:
      'With two cards to come, your 9-out flush draw clears the break-even threshold with massive room to spare - an easy +EV call.',
  },
  {
    id: 'oesd-flop',
    title: 'Open-Ended Straight Draw (OESD)',
    street: 'flop',
    drawType: 'OESD',
    hero: [
      { rank: 'J', suit: 'd' },
      { rank: 'T', suit: 'd' },
    ],
    board: [
      { rank: '9', suit: 'c' },
      { rank: '8', suit: 's' },
      { rank: '2', suit: 'h' },
    ],
    cleanOuts: 8,
    outsOptions: [4, 6, 8, 9],
    outsExplanation:
      'Any Queen (4 cards) or any Seven (4 cards) completes your straight on this rainbow flop: 4 + 4 = 8 clean outs.',
    pot: 80,
    bet: 40,
    situation: 'Villain bets half-pot ($40 into $80) on a rainbow 9-8-2 flop.',
    decisionTip:
      'Half-pot asks for 25% equity. With two streets left, an 8-out OESD delivers comfortably above 30% - a textbook profitable call.',
  },
  {
    id: 'gutshot-turn',
    title: 'Gutshot Straight Draw on the Turn',
    street: 'turn',
    drawType: 'Gutshot',
    hero: [
      { rank: 'Q', suit: 'h' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: 'T', suit: 's' },
      { rank: '8', suit: 'c' },
      { rank: '3', suit: 'h' },
      { rank: '2', suit: 's' },
    ],
    cleanOuts: 4,
    outsOptions: [2, 4, 6, 8],
    outsExplanation:
      'Only a Nine fills your inside straight (Q-J-T-9-8). Four Nines remain in the deck = 4 clean outs.',
    pot: 100,
    bet: 60,
    situation: 'Turn bricks off. Villain fires $60 into the $100 pot with one card left.',
    decisionTip:
      'With only the river left to come, 4 outs is well under 10% equity while the bet demands over 27%. Disciplined fold!',
  },
  {
    id: 'combo-draw-flop',
    title: 'Monster Combo Draw (Flush + OESD)',
    street: 'flop',
    drawType: 'Combo Draw',
    hero: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
    ],
    board: [
      { rank: '7', suit: 's' },
      { rank: '6', suit: 's' },
      { rank: '2', suit: 'd' },
    ],
    cleanOuts: 15,
    outsOptions: [9, 12, 15, 17],
    outsExplanation:
      '9 remaining spades make a flush, plus 6 non-spade Tens and Fives complete your straight without double-counting Ts and 5s: 9 + 6 = 15 clean outs.',
    pot: 120,
    bet: 100,
    situation: 'Villain blasts $100 into a $120 flop pot trying to price out draws.',
    decisionTip:
      'A 15-out combo draw on the flop is actually an equity FAVORITE against one-pair hands! Never fold a monster combo draw here.',
  },
  {
    id: 'two-overcards-flop',
    title: 'Two Clean Overcards Facing Heavy Pressure',
    street: 'flop',
    drawType: 'Two Overcards',
    hero: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'd' },
    ],
    board: [
      { rank: 'J', suit: 'c' },
      { rank: '7', suit: 'h' },
      { rank: '3', suit: 's' },
    ],
    cleanOuts: 6,
    outsOptions: [3, 6, 8, 9],
    outsExplanation:
      'Assuming villain holds a Jack (top pair), any remaining Ace (3) or King (3) pairs you up for a better top pair: 3 + 3 = 6 clean outs.',
    pot: 60,
    bet: 50,
    situation: 'Tight villain bets $50 into $60 (83% pot) on a dry J-7-3 board.',
    decisionTip:
      'Even with two cards to come, 6 outs is shy of the steep break-even price demanded by an 83% pot bet. Save your chips!',
  },
  {
    id: 'set-draw-turn',
    title: 'Pocket Pair Hunting a 2-Outer Set',
    street: 'turn',
    drawType: 'Set Draw',
    hero: [
      { rank: '6', suit: 'h' },
      { rank: '6', suit: 'd' },
    ],
    board: [
      { rank: 'A', suit: 's' },
      { rank: 'K', suit: 'c' },
      { rank: '9', suit: 's' },
      { rank: '4', suit: 'd' },
    ],
    cleanOuts: 2,
    outsOptions: [2, 4, 6, 8],
    outsExplanation:
      'You already hold two Sixes. Only the 6c and 6s remain in the deck to improve you to a set = 2 outs.',
    pot: 90,
    bet: 45,
    situation: 'Villain barrels $45 into $90 on the turn on an Ace-King-high board.',
    decisionTip:
      'Chasing a 2-outer on the turn gives you under 5% equity against a 25% pot-odds price. Instant disciplined fold.',
  },
  {
    id: 'dirty-outs-turn',
    title: 'Dirty Outs Caution (Flush Board Straight Draw)',
    street: 'turn',
    drawType: 'Dirty Outs Check',
    hero: [
      { rank: 'J', suit: 'd' },
      { rank: 'T', suit: 'c' },
    ],
    board: [
      { rank: '9', suit: 's' },
      { rank: '8', suit: 's' },
      { rank: '2', suit: 'd' },
      { rank: '5', suit: 's' },
    ],
    cleanOuts: 6,
    outsOptions: [4, 6, 8, 10],
    outsExplanation:
      'You have 8 raw straight cards (four Queens + four Sevens), BUT three spades are already on board! The Qs and 7s put a 4-flush out there and are DIRTY outs: 8 - 2 = 6 clean outs.',
    pot: 100,
    bet: 50,
    situation: 'Third spade lands on the turn and villain bets $50 into $100.',
    decisionTip:
      'Always discount dirty outs that improve your opponent to a stronger hand. Six clean outs on the turn falls far short of the 25% required equity.',
  },
  {
    id: 'flush-turn-overbet',
    title: 'Flush Draw Facing Big Turn Barrel',
    street: 'turn',
    drawType: 'Flush Draw (Turn)',
    hero: [
      { rank: 'K', suit: 's' },
      { rank: 'Q', suit: 's' },
    ],
    board: [
      { rank: 'T', suit: 's' },
      { rank: '5', suit: 's' },
      { rank: '2', suit: 'd' },
      { rank: '7', suit: 'c' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'Four spades are visible (Ks, Qs, Ts, 5s), leaving 9 unseen spades for the river = 9 clean outs.',
    pot: 100,
    bet: 90,
    situation: 'With only the river left, villain fires a chunky $90 bet into $100.',
    decisionTip:
      'A flush draw on the TURN only has about 19.6% equity (Rule of 2 = 18%), not 36%! Against a near-pot bet requiring 32%+, calling is a costly leak.',
  },
  {
    id: 'flush-gutshot-turn',
    title: 'Flush Draw + Gutshot on the Turn',
    street: 'turn',
    drawType: '12-Out Combo (Turn)',
    hero: [
      { rank: 'Q', suit: 'd' },
      { rank: 'J', suit: 'd' },
    ],
    board: [
      { rank: 'T', suit: 'd' },
      { rank: '8', suit: 'd' },
      { rank: '3', suit: 'c' },
      { rank: '2', suit: 'h' },
    ],
    cleanOuts: 12,
    outsOptions: [9, 11, 12, 15],
    outsExplanation:
      '9 remaining diamonds make a flush, plus the 3 non-diamond Nines (9s, 9h, 9c) complete your straight without double-counting the 9d: 9 + 3 = 12 clean outs.',
    pot: 100,
    bet: 50,
    situation: 'Villain bets half-pot ($50 into $100) on the turn.',
    decisionTip:
      'Those 3 extra gutshot outs push your exact river equity just past the 25% break-even line! Plus implied odds make this a clear +EV call.',
  },
  {
    id: 'short-stack-shove',
    title: 'Short-Stack Push/Fold Pot Odds',
    street: 'turn',
    drawType: 'Short-Stack Call',
    hero: [
      { rank: 'A', suit: 'c' },
      { rank: '8', suit: 'c' },
    ],
    board: [
      { rank: 'K', suit: 'c' },
      { rank: '6', suit: 'c' },
      { rank: '2', suit: 'd' },
      { rank: '4', suit: 's' },
    ],
    cleanOuts: 9,
    outsOptions: [6, 8, 9, 12],
    outsExplanation:
      'Four clubs are visible (Ac, 8c, Kc, 6c), leaving 9 remaining clubs for the nut flush.',
    pot: 110,
    bet: 25,
    situation: 'A short-stacked opponent shoves their final $25 all-in into a $110 pot on the turn.',
    decisionTip:
      'Calling $25 to win $135 gives you incredible pot odds (requiring only about 15.6% equity). Your 9-out flush draw beats the price effortlessly!',
  },
];

function computeScenarioMath(scenario) {
  const isFlop = scenario.street === 'flop';
  const reqEq = requiredEquity(scenario.bet, scenario.pot);
  const callPrice = priceOfCall(scenario.bet, scenario.pot + scenario.bet);
  const exactEq = isFlop ? hitByRiver(scenario.cleanOuts) : hitOnRiver(scenario.cleanOuts);
  const nextCardEq = isFlop ? hitOnTurn(scenario.cleanOuts) : hitOnRiver(scenario.cleanOuts);
  const approxEq = isFlop ? ruleOfFour(scenario.cleanOuts) : ruleOfTwo(scenario.cleanOuts);
  const correctAction = exactEq >= reqEq ? 'call' : 'fold';
  const ratio = (scenario.pot + scenario.bet) / Math.max(scenario.bet, 1);

  return {
    isFlop,
    reqEq,
    callPrice,
    exactEq,
    nextCardEq,
    approxEq,
    correctAction,
    ratio,
  };
}

export default function PotOddsOutsLab({ onComplete }) {
  const [activeTab, setActiveTab] = useState('trainer'); // 'trainer' | 'sandbox'

  // Trainer state
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(1); // 1: count outs, 2: rule of 4&2 vs exact, 3: call/fold
  const [outsPicked, setOutsPicked] = useState(null);
  const [actionPicked, setActionPicked] = useState(null);
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [correctDecisions, setCorrectDecisions] = useState(0);
  const [finishedAll, setFinishedAll] = useState(false);
  const [completionFired, setCompletionFired] = useState(false);

  // Sandbox state
  const [sbStreet, setSbStreet] = useState('flop');
  const [sbPot, setSbPot] = useState(100);
  const [sbBet, setSbBet] = useState(50);
  const [sbOuts, setSbOuts] = useState(9);

  const scenario = SCENARIOS[index];
  const math = useMemo(() => computeScenarioMath(scenario), [scenario]);

  const sandboxMath = useMemo(() => {
    const isFlop = sbStreet === 'flop';
    const reqEq = requiredEquity(sbBet, sbPot);
    const callPrice = priceOfCall(sbBet, sbPot + sbBet);
    const exactEq = isFlop ? hitByRiver(sbOuts) : hitOnRiver(sbOuts);
    const nextCardEq = isFlop ? hitOnTurn(sbOuts) : hitOnRiver(sbOuts);
    const approxEq = isFlop ? ruleOfFour(sbOuts) : ruleOfTwo(sbOuts);
    const isProfitable = exactEq >= reqEq;
    const edgePct = (exactEq - reqEq) * 100;
    const ratio = (sbPot + sbBet) / Math.max(sbBet, 1);

    return {
      isFlop,
      reqEq,
      callPrice,
      exactEq,
      nextCardEq,
      approxEq,
      isProfitable,
      edgePct,
      ratio,
    };
  }, [sbStreet, sbPot, sbBet, sbOuts]);

  const handleOutsPick = (val) => {
    if (outsPicked !== null) return;
    setOutsPicked(val);
  };

  const handleActionPick = (choice) => {
    if (actionPicked !== null) return;
    setActionPicked(choice);
    if (choice === math.correctAction) {
      setCorrectDecisions((c) => c + 1);
    }

    const nextSet = new Set(completedIds);
    nextSet.add(scenario.id);
    setCompletedIds(nextSet);

    if (nextSet.size >= 6 && !completionFired) {
      setCompletionFired(true);
      onComplete?.();
    }
  };

  const handleNextScenario = () => {
    if (index + 1 < SCENARIOS.length) {
      setIndex((i) => i + 1);
      setStep(1);
      setOutsPicked(null);
      setActionPicked(null);
    } else {
      setFinishedAll(true);
    }
  };

  const handleRestartTrainer = () => {
    setIndex(0);
    setStep(1);
    setOutsPicked(null);
    setActionPicked(null);
    setCompletedIds(new Set());
    setCorrectDecisions(0);
    setFinishedAll(false);
  };

  return (
    <div className="sp-po-root">
      <style dangerouslySetInnerHTML={{ __html: `
        .sp-po-root {
          width: 100%;
          max-width: 920px;
          margin: 0 auto;
          color: var(--sp-text-primary, #f1f5f9);
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-sizing: border-box;
        }
        .sp-po-root * {
          box-sizing: border-box;
        }
        .sp-po-root button:focus-visible,
        .sp-po-root input:focus-visible {
          outline: 2px solid #00D4FF;
          outline-offset: 2px;
        }
        .sp-po-card {
          background: var(--sp-surface-1, #131321);
          border: 1px solid var(--sp-border, #2f2f44);
          border-radius: 16px;
          padding: 16px;
        }
        .sp-po-tabs {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          background: var(--sp-bg, #0a0a0a);
          padding: 4px;
          border-radius: 12px;
          border: 1px solid var(--sp-border, #2f2f44);
          margin-bottom: 16px;
        }
        .sp-po-tab {
          min-height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          border-radius: 9px;
          border: 1px solid transparent;
          background: transparent;
          color: #94a3b8;
          font-size: 13px;
          font-weight: 700;
          padding: 8px 10px;
          cursor: pointer;
        }
        .sp-po-tab[data-active="true"] {
          background: rgba(0, 212, 255, 0.14);
          border-color: rgba(0, 212, 255, 0.45);
          color: #00D4FF;
        }
        .sp-po-cards-stage {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 18px;
          padding: 16px 12px;
          border-radius: 14px;
          background: radial-gradient(circle at top, rgba(16, 185, 129, 0.12), rgba(10, 10, 10, 0.85));
          border: 1px solid var(--sp-border-strong, #44446a);
          margin-bottom: 16px;
        }
        .sp-po-outs-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 600px) {
          .sp-po-outs-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .sp-po-choice-btn {
          min-height: 48px;
          border-radius: 12px;
          border: 1px solid var(--sp-border, #2f2f44);
          background: var(--sp-surface-2, #1c1c2e);
          color: #f8fafc;
          font-size: 15px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 10px 14px;
          transition: all 0.15s ease;
        }
        .sp-po-choice-btn:hover:not(:disabled) {
          border-color: #00D4FF;
          background: var(--sp-surface-3, #2a2a40);
        }
        .sp-po-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 600px) {
          .sp-po-two-col {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-po-primary-btn {
          min-height: 46px;
          border-radius: 10px;
          border: none;
          background: linear-gradient(135deg, #00D4FF, #0284C7);
          color: #04131c;
          font-weight: 800;
          font-size: 14px;
          padding: 10px 18px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .sp-po-range {
          width: 100%;
          accent-color: #00D4FF;
          height: 28px;
          cursor: pointer;
        }
      ` }} />

      <div className="sp-po-card">
        {/* Header */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Calculator size={18} color="#00D4FF" />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#00D4FF',
                }}
              >
                Lab 7 · Pot Odds, Outs &amp; Rule Of 4 &amp; 2
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#f1f5f9' }}>
              Live Poker Math Speed Trainer
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                background: completionFired
                  ? 'rgba(74, 222, 128, 0.14)'
                  : 'var(--sp-surface-2, #1c1c2e)',
                border: `1px solid ${
                  completionFired ? 'rgba(74, 222, 128, 0.45)' : 'var(--sp-border, #2f2f44)'
                }`,
                color: completionFired ? '#4ADE80' : '#cbd5e1',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {completionFired && <Award size={14} />}
              {completedIds.size} / 6 Hands To Complete ({completedIds.size} Of {SCENARIOS.length} Played)
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="sp-po-tabs" role="tablist" aria-label="Pot odds lab views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trainer'}
            data-active={activeTab === 'trainer'}
            className="sp-po-tab"
            onClick={() => setActiveTab('trainer')}
          >
            <Calculator size={16} />
            <span>Speed Trainer (10 Hands)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sandbox'}
            data-active={activeTab === 'sandbox'}
            className="sp-po-tab"
            onClick={() => setActiveTab('sandbox')}
          >
            <SlidersHorizontal size={16} />
            <span>Pot Odds Sandbox Slider</span>
          </button>
        </div>

        {/* TAB 1: SPEED TRAINER */}
        {activeTab === 'trainer' && !finishedAll && (
          <div>
            {/* Progress & Step Pills */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: math.isFlop ? 'rgba(0, 212, 255, 0.14)' : 'rgba(56, 189, 248, 0.14)',
                    color: math.isFlop ? '#00D4FF' : '#38BDF8',
                    textTransform: 'uppercase',
                  }}
                >
                  {math.isFlop ? 'Flop · 2 Cards to Come (×4)' : 'Turn · 1 Card to Come (×2)'}
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0' }}>
                  Hand {index + 1}/{SCENARIOS.length}: {scenario.title}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {[1, 2, 3].map((s) => (
                  <span
                    key={s}
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background:
                        step === s
                          ? '#00D4FF'
                          : step > s
                          ? 'rgba(74, 222, 128, 0.18)'
                          : 'var(--sp-surface-2, #1c1c2e)',
                      color: step === s ? '#04131c' : step > s ? '#4ADE80' : '#64748b',
                    }}
                  >
                    Step {s}
                  </span>
                ))}
              </div>
            </div>

            {/* Cards Stage */}
            <div className="sp-po-cards-stage">
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Your Hand
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  {scenario.hero.map((c) => (
                    <Card key={`${scenario.id}-h-${c.rank}${c.suit}`} rank={c.rank} suit={c.suit} size="medium" />
                  ))}
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#cbd5e1',
                    textTransform: 'uppercase',
                    marginBottom: 8,
                  }}
                >
                  Community Board ({math.isFlop ? 'Flop' : 'Turn'})
                </div>
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {scenario.board.map((c) => (
                    <Card key={`${scenario.id}-b-${c.rank}${c.suit}`} rank={c.rank} suit={c.suit} size="medium" />
                  ))}
                </div>
              </div>
            </div>

            {/* STEP 1: COUNT CLEAN OUTS */}
            {step === 1 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid var(--sp-border, #2f2f44)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 1 Of 3 · Count Your Clean Outs
                </div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#f8fafc', marginBottom: 12 }}>
                  How Many CLEAN Outs Improve Your Hand To The Likely Winner?
                </div>

                <div className="sp-po-outs-grid">
                  {scenario.outsOptions.map((opt) => {
                    const isPicked = outsPicked === opt;
                    const isCorrect = opt === scenario.cleanOuts;
                    let borderColor = 'var(--sp-border, #2f2f44)';
                    let bg = 'var(--sp-surface-1, #131321)';

                    if (outsPicked !== null) {
                      if (isCorrect) {
                        borderColor = '#4ADE80';
                        bg = 'rgba(74, 222, 128, 0.16)';
                      } else if (isPicked && !isCorrect) {
                        borderColor = '#F87171';
                        bg = 'rgba(248, 113, 113, 0.16)';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        className="sp-po-choice-btn"
                        disabled={outsPicked !== null}
                        onClick={() => handleOutsPick(opt)}
                        style={{ borderColor, background: bg }}
                      >
                        <span>{opt} Outs</span>
                        {outsPicked !== null && isCorrect && <CheckCircle2 size={16} color="#4ADE80" />}
                        {outsPicked !== null && isPicked && !isCorrect && <XCircle size={16} color="#F87171" />}
                      </button>
                    );
                  })}
                </div>

                {outsPicked !== null && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderRadius: 10,
                      background:
                        outsPicked === scenario.cleanOuts
                          ? 'rgba(74, 222, 128, 0.1)'
                          : 'rgba(59, 130, 246, 0.1)',
                      border: `1px solid ${
                        outsPicked === scenario.cleanOuts
                          ? 'rgba(74, 222, 128, 0.4)'
                          : 'rgba(59, 130, 246, 0.45)'
                      }`,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>
                      {outsPicked === scenario.cleanOuts
                        ? `Correct - ${scenario.cleanOuts} clean outs!`
                        : `Actually ${scenario.cleanOuts} clean outs.`}
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.5, color: '#cbd5e1', marginBottom: 12 }}>
                      {scenario.outsExplanation}
                    </div>
                    <button type="button" className="sp-po-primary-btn" onClick={() => setStep(2)}>
                      <span>Compare Rule-Of-4-And-2 Vs Exact Equity</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: RULE OF 4 & 2 VS EXACT MATH */}
            {step === 2 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid var(--sp-border, #2f2f44)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 2 Of 3 · Mental Shortcut Vs Exact Probability
                </div>
                <div style={{ fontSize: 14, color: '#cbd5e1', marginBottom: 14 }}>
                  Computed Live For <strong style={{ color: '#f8fafc' }}>{scenario.cleanOuts} Clean Outs</strong> On the{' '}
                  <strong style={{ color: '#f8fafc' }}>{math.isFlop ? 'Flop' : 'Turn'}</strong>:
                </div>

                <div className="sp-po-two-col" style={{ marginBottom: 14 }}>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: 'rgba(56, 189, 248, 0.08)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                      {math.isFlop ? 'Rule of 4 (Table Shortcut)' : 'Rule of 2 (Table Shortcut)'}
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#38BDF8', margin: '4px 0' }}>
                      {pct(math.approxEq)}
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                      {scenario.cleanOuts} Outs × {math.isFlop ? '4' : '2'} = {scenario.cleanOuts * (math.isFlop ? 4 : 2)}%
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: 'rgba(0, 212, 255, 0.08)',
                      border: '1px solid rgba(0, 212, 255, 0.4)',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                      Exact Probability ({math.isFlop ? 'By River' : 'On River'})
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#00D4FF', margin: '4px 0' }}>
                      {pct(math.exactEq)}
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                      {math.isFlop
                        ? `Next card (turn) alone: ${pct(math.nextCardEq)} (${scenario.cleanOuts}/47)`
                        : `Single river card: ${scenario.cleanOuts}/46 unseen cards`}
                    </div>
                  </div>
                </div>

                <button type="button" className="sp-po-primary-btn" onClick={() => setStep(3)}>
                  <span>Step 3: Face Villain&apos;S Bet (${scenario.bet} Into ${scenario.pot})</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {/* STEP 3: POT ODDS DECISION */}
            {step === 3 && (
              <div
                style={{
                  background: 'var(--sp-surface-2, #1c1c2e)',
                  border: '1px solid var(--sp-border, #2f2f44)',
                  borderRadius: 8,
                  padding: 16,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase', marginBottom: 4 }}>
                  Step 3 Of 3 · Pot Odds Decision (+EV Vs -EV)
                </div>
                <div style={{ fontSize: 14, color: '#e2e8f0', marginBottom: 12 }}>{scenario.situation}</div>

                {/* Pot / Bet / Equity Summary Strip */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.55)', border: '1px solid #2f2f44' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Pot Before Bet</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>${scenario.pot}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.55)', border: '1px solid #2f2f44' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Cost To Call</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#60A5FA' }}>${scenario.bet}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.55)', border: '1px solid #2f2f44' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Break-Even Needed</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#38BDF8' }}>{pct(math.reqEq)}</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.55)', border: '1px solid #2f2f44' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Your Draw Equity</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#00D4FF' }}>{pct(math.exactEq)}</div>
                  </div>
                </div>

                <div className="sp-po-two-col">
                  <button
                    type="button"
                    className="sp-po-choice-btn"
                    disabled={actionPicked !== null}
                    onClick={() => handleActionPick('call')}
                    style={{
                      minHeight: 54,
                      borderColor:
                        actionPicked !== null && math.correctAction === 'call'
                          ? '#4ADE80'
                          : actionPicked === 'call' && math.correctAction !== 'call'
                          ? '#F87171'
                          : 'rgba(74, 222, 128, 0.4)',
                      background:
                        actionPicked !== null && math.correctAction === 'call'
                          ? 'rgba(74, 222, 128, 0.2)'
                          : 'rgba(74, 222, 128, 0.08)',
                      color: '#4ADE80',
                    }}
                  >
                    <TrendingUp size={18} />
                    <span>Profitable Call (+EV)</span>
                  </button>

                  <button
                    type="button"
                    className="sp-po-choice-btn"
                    disabled={actionPicked !== null}
                    onClick={() => handleActionPick('fold')}
                    style={{
                      minHeight: 54,
                      borderColor:
                        actionPicked !== null && math.correctAction === 'fold'
                          ? '#4ADE80'
                          : actionPicked === 'fold' && math.correctAction !== 'fold'
                          ? '#F87171'
                          : 'rgba(248, 113, 113, 0.4)',
                      background:
                        actionPicked !== null && math.correctAction === 'fold'
                          ? 'rgba(74, 222, 128, 0.2)'
                          : 'rgba(248, 113, 113, 0.08)',
                      color: '#F87171',
                    }}
                  >
                    <TrendingDown size={18} />
                    <span>Disciplined Fold (-EV)</span>
                  </button>
                </div>

                {actionPicked !== null && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: 14,
                      borderRadius: 8,
                      background:
                        actionPicked === math.correctAction
                          ? 'rgba(74, 222, 128, 0.1)'
                          : 'rgba(248, 113, 113, 0.1)',
                      border: `1px solid ${
                        actionPicked === math.correctAction
                          ? 'rgba(74, 222, 128, 0.45)'
                          : 'rgba(248, 113, 113, 0.45)'
                      }`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      {actionPicked === math.correctAction ? (
                        <CheckCircle2 size={18} color="#4ADE80" />
                      ) : (
                        <AlertTriangle size={18} color="#F87171" />
                      )}
                      <span style={{ fontWeight: 800, fontSize: 15, color: '#f8fafc' }}>
                        {actionPicked === math.correctAction ? 'Exact Math Approved · ' : 'Check the Price · '}
                        {math.correctAction === 'call' ? 'Profitable Call (+EV)' : 'Disciplined Fold (-EV)'}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: '#cbd5e1', marginBottom: 6 }}>
                      Price Of Call: ${scenario.bet} / (${scenario.pot + scenario.bet} + ${scenario.bet}) ={' '}
                      <strong style={{ color: '#38BDF8' }}>{pct(math.callPrice)}</strong> ({math.ratio.toFixed(1)} : 1 Pot Odds) vs{' '}
                      <strong style={{ color: '#00D4FF' }}>{pct(math.exactEq)}</strong> Draw Equity.
                    </div>
                    <p style={{ margin: '0 0 12px', fontSize: 13, lineHeight: 1.5, color: '#e2e8f0' }}>
                      {scenario.decisionTip}
                    </p>

                    <button type="button" className="sp-po-primary-btn" onClick={handleNextScenario}>
                      <span>{index + 1 < SCENARIOS.length ? 'Next Scenario' : 'View Session Summary'}</span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TRAINER COMPLETE SUMMARY */}
        {activeTab === 'trainer' && finishedAll && (
          <div
            style={{
              padding: 24,
              borderRadius: 8,
              background: 'var(--sp-surface-2, #1c1c2e)',
              border: '1px solid rgba(74, 222, 128, 0.45)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Sparkles size={34} color="#4ADE80" />
            <div style={{ fontSize: 26, fontWeight: 900, color: '#4ADE80' }}>
              {correctDecisions} / {SCENARIOS.length} Correct Calls &amp; Folds
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              All 10 Pot Odds Scenarios Completed
            </div>
            <p style={{ margin: 0, maxWidth: 500, fontSize: 13, lineHeight: 1.55, color: '#cbd5e1' }}>
              Whenever Your Clean Draw Equity Beats The Break-Even Pot Odds Price, Calling Prints Money In The Long Run.
              Experiment With Any Bet Size In The Sandbox Tab Or Replay The 10-Hand Gauntlet.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 6 }}>
              <button type="button" className="sp-po-primary-btn" onClick={handleRestartTrainer}>
                <RotateCcw size={16} />
                <span>Replay All 10 Hands</span>
              </button>
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setActiveTab('sandbox')}
              >
                <SlidersHorizontal size={16} />
                <span>Open Pot Odds Sandbox</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: POT ODDS SANDBOX SLIDER */}
        {activeTab === 'sandbox' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Street Switch */}
            <div className="sp-po-two-col">
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setSbStreet('flop')}
                style={{
                  borderColor: sbStreet === 'flop' ? '#00D4FF' : 'var(--sp-border, #2f2f44)',
                  background: sbStreet === 'flop' ? 'rgba(0, 212, 255, 0.14)' : 'var(--sp-surface-2, #1c1c2e)',
                  color: sbStreet === 'flop' ? '#00D4FF' : '#94a3b8',
                  fontSize: 13,
                }}
              >
                Flop (2 Cards To Come · Rule Of 4)
              </button>
              <button
                type="button"
                className="sp-po-choice-btn"
                onClick={() => setSbStreet('turn')}
                style={{
                  borderColor: sbStreet === 'turn' ? '#38BDF8' : 'var(--sp-border, #2f2f44)',
                  background: sbStreet === 'turn' ? 'rgba(56, 189, 248, 0.14)' : 'var(--sp-surface-2, #1c1c2e)',
                  color: sbStreet === 'turn' ? '#38BDF8' : '#94a3b8',
                  fontSize: 13,
                }}
              >
                Turn (1 Card To Come · Rule Of 2)
              </button>
            </div>

            {/* Sliders */}
            <div
              style={{
                background: 'var(--sp-surface-2, #1c1c2e)',
                border: '1px solid var(--sp-border, #2f2f44)',
                borderRadius: 8,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
                  <label htmlFor="sp-po-pot" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    Pot Size (Before Villain&apos;S Bet)
                  </label>
                  <strong style={{ color: '#f8fafc' }}>${sbPot}</strong>
                </div>
                <input
                  id="sp-po-pot"
                  type="range"
                  min={20}
                  max={500}
                  step={10}
                  value={sbPot}
                  onChange={(e) => setSbPot(Number(e.target.value))}
                  className="sp-po-range"
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
                  <label htmlFor="sp-po-bet" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    Villain Bet Size ({Math.round((sbBet / sbPot) * 100)}% Pot)
                  </label>
                  <strong style={{ color: '#60A5FA' }}>${sbBet}</strong>
                </div>
                <input
                  id="sp-po-bet"
                  type="range"
                  min={10}
                  max={500}
                  step={5}
                  value={sbBet}
                  onChange={(e) => setSbBet(Number(e.target.value))}
                  className="sp-po-range"
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
                  <label htmlFor="sp-po-outs" style={{ fontWeight: 700, color: '#cbd5e1' }}>
                    Your Clean Outs
                  </label>
                  <strong style={{ color: '#00D4FF' }}>{sbOuts} Outs</strong>
                </div>
                <input
                  id="sp-po-outs"
                  type="range"
                  min={1}
                  max={18}
                  step={1}
                  value={sbOuts}
                  onChange={(e) => setSbOuts(Number(e.target.value))}
                  className="sp-po-range"
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {[
                    { label: 'Gutshot (4)', v: 4 },
                    { label: 'Overcards (6)', v: 6 },
                    { label: 'OESD (8)', v: 8 },
                    { label: 'Flush (9)', v: 9 },
                    { label: 'Combo (15)', v: 15 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setSbOuts(preset.v)}
                      style={{
                        minHeight: 36,
                        padding: '4px 10px',
                        borderRadius: 8,
                        border: `1px solid ${sbOuts === preset.v ? '#00D4FF' : '#2f2f44'}`,
                        background: sbOuts === preset.v ? 'rgba(0, 212, 255, 0.16)' : '#131321',
                        color: sbOuts === preset.v ? '#00D4FF' : '#94a3b8',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Verdict Banner */}
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                background: sandboxMath.isProfitable
                  ? 'rgba(74, 222, 128, 0.12)'
                  : 'rgba(248, 113, 113, 0.12)',
                border: `1px solid ${
                  sandboxMath.isProfitable ? 'rgba(74, 222, 128, 0.55)' : 'rgba(248, 113, 113, 0.55)'
                }`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Scale size={20} color={sandboxMath.isProfitable ? '#4ADE80' : '#F87171'} />
                  <span
                    style={{
                      fontSize: 17,
                      fontWeight: 900,
                      color: sandboxMath.isProfitable ? '#4ADE80' : '#F87171',
                    }}
                  >
                    {sandboxMath.isProfitable ? 'PROFITABLE CALL (+EV)' : 'DISCIPLINED FOLD (-EV)'}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'rgba(10, 10, 10, 0.6)',
                    color: sandboxMath.isProfitable ? '#4ADE80' : '#F87171',
                  }}
                >
                  Edge: {sandboxMath.edgePct >= 0 ? '+' : ''}
                  {sandboxMath.edgePct.toFixed(1)}%
                </span>
              </div>

              {/* Dual Bar Comparison */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                    <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Break-Even Equity Required</span>
                    <strong style={{ color: '#38BDF8' }}>{pct(sandboxMath.reqEq)}</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 6, background: 'rgba(10,10,10,0.65)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, sandboxMath.reqEq * 100)}%`,
                        background: '#38BDF8',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                    <span style={{ color: '#cbd5e1', fontWeight: 700 }}>Your Exact Draw Equity</span>
                    <strong style={{ color: sandboxMath.isProfitable ? '#4ADE80' : '#F87171' }}>
                      {pct(sandboxMath.exactEq)}
                    </strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 6, background: 'rgba(10,10,10,0.65)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, sandboxMath.exactEq * 100)}%`,
                        background: sandboxMath.isProfitable ? '#4ADE80' : '#F87171',
                        transition: 'width 0.15s ease',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Live Formula Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 8,
                  fontSize: 12,
                }}
              >
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Pot Odds Ratio</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#f8fafc' }}>
                    {sandboxMath.ratio.toFixed(2)} : 1
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Price Of Call</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#38BDF8' }}>
                    {pct(sandboxMath.callPrice)}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>{sandboxMath.isFlop ? 'Rule of 4' : 'Rule of 2'}</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#00D4FF' }}>
                    {pct(sandboxMath.approxEq)}
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, background: 'rgba(10,10,10,0.5)' }}>
                  <div style={{ color: '#94a3b8' }}>Next Card Only</div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#cbd5e1' }}>
                    {pct(sandboxMath.nextCardEq)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
