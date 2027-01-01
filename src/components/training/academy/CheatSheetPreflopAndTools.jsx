/**
 * CheatSheetPreflopAndTools.jsx
 * ===========================================================================
 * Lazy-loaded "Tools & Lookup" tab for CheatSheetDrawer.jsx containing 3
 * compact beginner utility calculators:
 *   1. Instant "Should I Play This Hand?" 1-Second Preflop Lookup
 *   2. Live Rake & Tipping Reality Calculator (Loose Limper vs Disciplined TAG)
 *   3. Home-Game Chip Set & Blind-Clock Builder + Printable 1-Page Table Card
 * ===========================================================================
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calculator,
  Clock,
  Coins,
  ExternalLink,
  Printer,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';

const RANK_ORDER = Object.freeze(['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']);
const SEATS = Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);

const PREMIUM_THREE_BET = new Set(['AA', 'KK', 'QQ', 'JJ', 'AKs', 'AKo', 'AQs']);
const STRONG_OPEN_UTG = new Set([
  'AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', '66', '55',
  'AKs', 'AQs', 'AJs', 'ATs', 'A9s', 'A8s', 'A7s', 'A6s', 'A5s', 'A4s', 'A3s', 'A2s',
  'KQs', 'KJs', 'KTs', 'K9s',
  'QJs', 'QTs', 'Q9s',
  'JTs', 'J9s',
  'T9s', '98s',
  'AKo', 'AQo', 'AJo', 'KQo',
]);
const OPEN_HJ = new Set([
  ...STRONG_OPEN_UTG,
  '44', '33',
  'K8s', 'K7s', 'Q8s', 'J8s', 'T8s',
  '97s', '87s', '76s', '65s', '54s',
  'ATo', 'KJo', 'QJo',
]);
const OPEN_CO = new Set([
  ...OPEN_HJ,
  '22',
  'K6s', 'K5s', 'Q7s', 'J7s', 'T7s',
  '86s', '75s', '64s',
  'A9o', 'KTo', 'QTo', 'JTo',
]);
const OPEN_BTN = new Set([
  ...OPEN_CO,
  'K4s', 'K3s', 'K2s', 'Q6s', 'Q5s', 'Q4s', 'J6s', 'T6s',
  '96s', '85s', '53s', '43s',
  'A8o', 'A7o', 'A6o', 'A5o', 'A4o', 'A3o', 'A2o',
  'K9o', 'Q9o', 'J9o', 'T9o', 'T8o', '98o', '87o',
]);
const SB_EXCLUDED_FROM_BTN = new Set(['A3o', 'A2o', 'T8o', '87o', '96s', '85s', '53s', '43s']);
const OPEN_SB = new Set([...OPEN_BTN].filter((h) => !SB_EXCLUDED_FROM_BTN.has(h)));

const FACING_THREE_BET_LATE = new Set(['AA', 'KK', 'QQ', 'JJ', 'TT', 'AKs', 'AKo', 'AQs', 'AQo', 'AJs', 'KQs', 'A5s', 'A4s']);
const FACING_CALL_IP = new Set([
  'TT', '99', '88', '77', '66', '55', '44',
  'AJs', 'ATs', 'A9s', 'KQs', 'KJs', 'KTs', 'QJs', 'QTs', 'JTs', 'T9s', '98s', '87s', '76s',
  'AQo', 'AJo', 'KQo',
]);
const FACING_CALL_BB = new Set([
  ...FACING_CALL_IP,
  '33', '22', 'A8s', 'A7s', 'A6s', 'A3s', 'A2s', 'K9s', 'K8s', 'K7s', 'Q9s', 'Q8s', 'J9s', 'J8s', 'T8s', '97s', '86s', '65s', '54s',
  'ATo', 'KJo', 'KTo', 'QJo', 'QTo', 'JTo',
]);

export function formatCanonicalHand(rank1, rank2, suited) {
  const i1 = RANK_ORDER.indexOf(rank1);
  const i2 = RANK_ORDER.indexOf(rank2);
  if (i1 < 0 || i2 < 0) return 'AKs';
  if (i1 === i2) return `${rank1}${rank2}`;
  const high = i1 < i2 ? rank1 : rank2;
  const low = i1 < i2 ? rank2 : rank1;
  return `${high}${low}${suited ? 's' : 'o'}`;
}

export function evaluatePreflopLookup({ rank1 = 'A', rank2 = 'K', suited = true, seat = 'BTN', facing = 'unopened' }) {
  const code = formatCanonicalHand(rank1, rank2, suited);
  const isPair = rank1 === rank2;

  // No straddle or prior action by this player. UTG acts first, and a
  // folded small blind gives the big blind a walk rather than a decision.
  if (seat === 'UTG' || (facing === 'sb_limp' && seat !== 'BB')) facing = 'unopened';
  if (seat === 'BB' && facing === 'sb_limp') {
    if (STRONG_OPEN_UTG.has(code)) {
      return {
        code,
        verdict: 'RAISE',
        tone: 'cyan',
        reason: `The small blind completed to 1 BB. With ${code}, try raising to 3.5 BB in position. Checking is also legal.`,
      };
    }
    return {
      code,
      verdict: 'CHECK',
      tone: 'sky',
      reason: `The small blind matched your big blind. Check with ${code} to see the flop for free and act last after the flop.`,
    };
  }
  if (facing === 'unopened') {
    if (seat === 'BB') {
      return {
        code,
        verdict: 'WALK',
        tone: 'green',
        reason: 'Everyone folded, including the small blind. You win the pot without acting or showing your cards.',
      };
    }

    const openSet =
      seat === 'UTG'
        ? STRONG_OPEN_UTG
        : seat === 'HJ'
          ? OPEN_HJ
          : seat === 'CO'
            ? OPEN_CO
            : seat === 'BTN'
              ? OPEN_BTN
              : OPEN_SB;

    if (openSet.has(code)) {
      const sizeNote = seat === 'SB' ? '3 BB' : '2.5 BB';
      return {
        code,
        verdict: 'RAISE / OPEN',
        tone: 'cyan',
        reason: `${code} Fits A Disciplined ${seat} Opening Range. Open-Raise To ${sizeNote} Instead Of Limping.`,
      };
    }

    return {
      code,
      verdict: 'FOLD',
      tone: 'red',
      reason: `${code} falls outside this sample opening range for ${seat}. Consider a tighter or wider range depending on the players behind you.`,
    };
  }

  // Facing 2.5BB Open
  if (PREMIUM_THREE_BET.has(code)) {
    return {
      code,
      verdict: '3-BET',
      tone: 'green',
      reason: `${code} is a value 3-bet in this example from ${seat}. A reraise builds the pot when weaker hands call.`,
    };
  }

  if ((seat === 'BTN' || seat === 'SB' || seat === 'BB') && FACING_THREE_BET_LATE.has(code)) {
    return {
      code,
      verdict: '3-BET',
      tone: 'green',
      reason: `${code} is a sample 3-bet from ${seat} against a 2.5 BB open. Consider how often the opener folds and which hands would call.`,
    };
  }

  if (seat === 'BB' && FACING_CALL_BB.has(code)) {
    return {
      code,
      verdict: 'CALL',
      tone: 'sky',
      reason: `You already posted 1 BB. Against this single raise to 2.5 BB, calling 1.5 BB more with ${code} closes the action.`,
    };
  }

  if ((seat === 'BTN' || seat === 'CO' || seat === 'HJ') && FACING_CALL_IP.has(code)) {
    return {
      code,
      verdict: 'CALL',
      tone: 'sky',
      reason: `${code} can call in ${seat} with position on the opener. Players behind can still reraise.`,
    };
  }

  if (seat === 'SB') {
    return {
      code,
      verdict: 'FOLD',
      tone: 'red',
      reason: `The small blind acts first after the flop. This example uses a 3-bet or fold strategy and folds ${code}.`,
    };
  }

  return {
    code,
    verdict: 'FOLD',
    tone: 'red',
    reason: isPair
      ? `With ${code} in ${seat}, check the effective stacks. You need enough chips behind to profit when you hit a set.`
      : `${code} falls outside this sample defense range in ${seat} against a 2.5 BB open.`,
  };
}

const RAKE_STAKES = Object.freeze([
  {
    id: 'live-1-2',
    label: '1/2 Live Ring (10% Cap 2.5 BB + 0.5 BB Drop)',
    handsPerHour: 30,
    avgRakeAndTipPerPot: 5.5,
    unitLabel: 'Chips',
    note: 'This 1/2 example assumes 30 hands per hour and an average cost of 5.5 chips per charged pot, including drop and tip.',
  },
  {
    id: 'live-2-5',
    label: '2/5 Live Ring (10% Cap 5 Chips + 1-Chip Drop)',
    handsPerHour: 30,
    avgRakeAndTipPerPot: 6.5,
    unitLabel: 'Chips',
    note: 'This 2/5 example assumes 30 hands per hour and an average cost of 6.5 chips per charged pot, including drop and tip.',
  },
  {
    id: 'club-arena',
    label: 'Online Example (5% Cap 2 BB)',
    handsPerHour: 60,
    avgRakeAndTipPerPot: 1.6,
    unitLabel: 'BB',
    note: 'This online example assumes 60 hands per hour, an average charge of 1.6 big blinds and no tips. Check the actual table settings.',
  },
]);

const VPIP_PRESETS = Object.freeze([
  { id: 'loose-45', vpip: 45, label: '45% VPIP' },
  { id: 'splashy-32', vpip: 32, label: '32% VPIP' },
  { id: 'tag-22', vpip: 22, label: '22% VPIP' },
]);

export function calculateLiveRakeReality({ stakesId = 'live-1-2', userVpip = 45, baselineVpip = 22 }) {
  const stakes = RAKE_STAKES.find((s) => s.id === stakesId) || RAKE_STAKES[0];
  // Fraction of played hands that see a raked flop and are attributable to your share of pots (assume 48% of VPIP hands reach a raked pot you pay share of)
  const shareFactor = 0.48;
  const userHourlyRake = Number(
    (stakes.handsPerHour * (userVpip / 100) * shareFactor * stakes.avgRakeAndTipPerPot).toFixed(2)
  );
  const tightHourlyRake = Number(
    (stakes.handsPerHour * (baselineVpip / 100) * shareFactor * stakes.avgRakeAndTipPerPot).toFixed(2)
  );
  const hourlySaved = Number(Math.max(0, userHourlyRake - tightHourlyRake).toFixed(2));
  const drag100Hr = Math.round(userHourlyRake * 100);
  const tightDrag100Hr = Math.round(tightHourlyRake * 100);
  const saved100Hr = Math.round(hourlySaved * 100);

  return {
    stakes,
    userVpip,
    baselineVpip,
    userHourlyRake,
    tightHourlyRake,
    hourlySaved,
    drag100Hr,
    tightDrag100Hr,
    saved100Hr,
  };
}

export function buildHomeGameChipPlan({
  players = 6,
  gameType = 'tournament',
  stackPreset = '100bb',
  levelMinutes = 15,
}) {
  const safePlayers = Math.max(4, Math.min(9, Number(players) || 6));
  const safeMinutes = levelMinutes === 20 ? 20 : 15;

  let stackLabel = '';
  let stackTotal = 0;
  let perPlayerChips = [];
  let blinds = [];
  let colorUpNote = '';

  if (gameType === 'cash') {
    if (stackPreset === '200bb') {
      stackLabel = '200 BB (400 Units · Blinds 1/2)';
      stackTotal = 400;
      perPlayerChips = [
        { color: 'White', value: 1, count: 15 },
        { color: 'Red', value: 5, count: 17 },
        { color: 'Green', value: 25, count: 8 },
        { color: 'Black', value: 100, count: 1 },
      ];
    } else {
      stackLabel = '100 BB (200 Units · Blinds 1/2)';
      stackTotal = 200;
      perPlayerChips = [
        { color: 'White', value: 1, count: 15 },
        { color: 'Red', value: 5, count: 12 },
        { color: 'Green', value: 25, count: 5 },
      ];
    }
    blinds = [
      { level: 'Cash Session', blinds: '1 / 2 Fixed', duration: 'No Escalation (Optional Straddle 4)' },
      { level: 'Rebuys', blinds: 'Up To 100-200 BB', duration: 'Keep Extra Green (25) & Black (100) In Bank' },
    ];
    colorUpNote = 'Keep 100+ extra Red (5) and Green (25) chips in the host bank for clean rebuys.';
  } else {
    if (stackPreset === '200bb') {
      stackLabel = '10,000 Starting Stack (200 BB · Start 25/50)';
      stackTotal = 10000;
      perPlayerChips = [
        { color: 'Green', value: 25, count: 12 },
        { color: 'Black', value: 100, count: 12 },
        { color: 'Blue', value: 500, count: 7 },
        { color: 'Cyan', value: 1000, count: 5 },
      ];
      const levels = [
        '25 / 50',
        '50 / 100',
        '75 / 150',
        '100 / 200',
        '150 / 300',
        '200 / 400',
        '300 / 600',
        '500 / 1,000',
      ];
      blinds = levels.map((b, idx) => ({
        level: `Level ${idx + 1}`,
        blinds: b,
        duration: `${safeMinutes} Min (${idx * safeMinutes}-${(idx + 1) * safeMinutes}m)`,
      }));
      colorUpNote = 'Color up 25-value Green chips into 100-value Black chips after Level 5 (150 / 300) during a 10-minute break.';
    } else {
      stackLabel = '5,000 Starting Stack (100 BB · Start 25/50)';
      stackTotal = 5000;
      perPlayerChips = [
        { color: 'Green', value: 25, count: 12 },
        { color: 'Black', value: 100, count: 12 },
        { color: 'Blue', value: 500, count: 5 },
        { color: 'Cyan', value: 1000, count: 1 },
      ];
      const levels = [
        '25 / 50',
        '50 / 100',
        '75 / 150',
        '100 / 200',
        '150 / 300',
        '200 / 400',
        '300 / 600',
        '500 / 1,000',
      ];
      blinds = levels.map((b, idx) => ({
        level: `Level ${idx + 1}`,
        blinds: b,
        duration: `${safeMinutes} Min (${idx * safeMinutes}-${(idx + 1) * safeMinutes}m)`,
      }));
      colorUpNote = 'Color up 25-value Green chips into 100-value Black chips after Level 5 (150 / 300) during a 10-minute break.';
    }
  }

  const totalChipsPerPlayer = perPlayerChips.reduce((sum, c) => sum + c.count, 0);
  const totalChipsRequired = totalChipsPerPlayer * safePlayers;
  const recommendedCaseSize = totalChipsRequired <= 260 ? 300 : totalChipsRequired <= 460 ? 500 : 750;

  return {
    players: safePlayers,
    gameType,
    stackPreset,
    levelMinutes: safeMinutes,
    stackLabel,
    stackTotal,
    perPlayerChips,
    totalChipsPerPlayer,
    totalChipsRequired,
    recommendedCaseSize,
    blinds,
    colorUpNote,
  };
}

export default function CheatSheetPreflopAndTools({ onPrintHomeGameCard }) {
  // Tool 1: Instant 1-Second Preflop Lookup
  const [rank1, setRank1] = useState('A');
  const [rank2, setRank2] = useState('K');
  const [suited, setSuited] = useState(true);
  const [seat, setSeat] = useState('BTN');
  const [facing, setFacing] = useState('unopened');

  // Tool 2: Live Rake & Tipping Reality Calculator
  const [stakesId, setStakesId] = useState('live-1-2');
  const [userVpip, setUserVpip] = useState(45);

  // Tool 3: Home-Game Chip Set & Blind-Clock Builder
  const [players, setPlayers] = useState(6);
  const [gameType, setGameType] = useState('tournament');
  const [stackPreset, setStackPreset] = useState('100bb');
  const [levelMinutes, setLevelMinutes] = useState(15);

  const isPair = rank1 === rank2;

  const preflopResult = useMemo(
    () => evaluatePreflopLookup({ rank1, rank2, suited: isPair ? false : suited, seat, facing }),
    [rank1, rank2, suited, isPair, seat, facing]
  );

  const rakeResult = useMemo(
    () => calculateLiveRakeReality({ stakesId, userVpip, baselineVpip: 22 }),
    [stakesId, userVpip]
  );

  const homeGamePlan = useMemo(
    () => buildHomeGameChipPlan({ players, gameType, stackPreset, levelMinutes }),
    [players, gameType, stackPreset, levelMinutes]
  );

  const verdictStyle =
    preflopResult.tone === 'green'
      ? { bg: 'rgba(244, 248, 255, 0.16)', border: '1px solid #F4F8FF', fg: '#F5F9FF' }
      : preflopResult.tone === 'cyan'
        ? { bg: 'rgba(0, 212, 255, 0.16)', border: '1px solid #00D4FF', fg: '#00D4FF' }
        : preflopResult.tone === 'sky'
          ? { bg: 'rgba(56, 189, 248, 0.16)', border: '1px solid #38BDF8', fg: '#BAE6FD' }
          : { bg: 'rgba(248, 113, 113, 0.16)', border: '1px solid #F87171', fg: '#FCA5A5' };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {/* SUB-TOOL 1: INSTANT "SHOULD I PLAY THIS HAND?" 1-SECOND PREFLOP LOOKUP */}
      <section
        aria-labelledby="sp-preflop-lookup-h"
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(0, 212, 255, 0.34)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Search size={16} color="#00D4FF" aria-hidden="true" />
            <h3 id="sp-preflop-lookup-h" style={{ margin: 0, fontSize: 15, color: '#00D4FF' }}>
              Should I Play This Hand? (6-Max Examples Without A Straddle)
            </h3>
          </div>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
            {preflopResult.code} · {seat}
          </span>
        </div>

        {/* Card 1, Card 2, Suited/Offsuit */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: 8 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
            <span>Card 1 Rank</span>
            <select
              value={rank1}
              onChange={(e) => setRank1(e.target.value)}
              style={{
                minHeight: 44,
                padding: '0 8px',
                borderRadius: 6,
                background: '#040D18',
                border: '1px solid rgba(0, 212, 255, 0.35)',
                color: '#F8FAFC',
                fontSize: 16,
                fontWeight: 800,
              }}
            >
              {RANK_ORDER.map((r) => (
                <option key={`r1-${r}`} value={r}>
                  {r === 'T' ? '10 (T)' : r}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>
            <span>Card 2 Rank</span>
            <select
              value={rank2}
              onChange={(e) => setRank2(e.target.value)}
              style={{
                minHeight: 44,
                padding: '0 8px',
                borderRadius: 6,
                background: '#040D18',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#F8FAFC',
                fontSize: 16,
                fontWeight: 800,
              }}
            >
              {RANK_ORDER.map((r) => (
                <option key={`r2-${r}`} value={r}>
                  {r === 'T' ? '10 (T)' : r}
                </option>
              ))}
            </select>
          </label>

          <div style={{ display: 'grid', gap: 4 }}>
            <span style={{ fontSize: 12, color: '#CBD5E1', fontWeight: 700 }}>Suited / Offsuit</span>
            <div role="group" aria-label="Suited or Offsuit" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              <button
                type="button"
                disabled={isPair}
                aria-pressed={!isPair && suited}
                onClick={() => setSuited(true)}
                style={{
                  minHeight: 38,
                  borderRadius: 6,
                  border: !isPair && suited ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.28)',
                  background: !isPair && suited ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                  color: isPair ? '#64748B' : !isPair && suited ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: isPair ? 'not-allowed' : 'pointer',
                  opacity: isPair ? 0.5 : 1,
                }}
              >
                Suited
              </button>
              <button
                type="button"
                disabled={isPair}
                aria-pressed={!isPair && !suited}
                onClick={() => setSuited(false)}
                style={{
                  minHeight: 38,
                  borderRadius: 6,
                  border: !isPair && !suited ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.28)',
                  background: !isPair && !suited ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                  color: isPair ? '#64748B' : !isPair && !suited ? '#00D4FF' : '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: isPair ? 'not-allowed' : 'pointer',
                  opacity: isPair ? 0.5 : 1,
                }}
              >
                Offsuit
              </button>
            </div>
          </div>
        </div>

        {/* My Seat + Action Facing */}
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gap: 4 }}>
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>My Seat (6-Max):</span>
            <div role="group" aria-label="My Table Seat" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
              {SEATS.map((s) => {
                const active = seat === s;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (s === 'UTG' || (s !== 'BB' && facing === 'sb_limp')) setFacing('unopened');
                      setSeat(s);
                    }}
                    style={{
                      minHeight: 36,
                      borderRadius: 6,
                      border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.24)',
                      background: active ? 'rgba(0, 212, 255, 0.18)' : '#0B1220',
                      color: active ? '#FFFFFF' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          <div role="group" aria-label="Preflop Action Facing" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {[
              { id: 'unopened', label: seat === 'BB' ? 'Everyone Folds' : 'Unopened Pot' },
              ...(seat === 'BB' ? [{ id: 'sb_limp', label: 'Small Blind Limps' }] : []),
              ...(seat === 'UTG' ? [] : [{ id: 'facing_open', label: 'Facing 2.5BB Open' }]),
            ].map((opt) => {
              const active = facing === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFacing(opt.id)}
                  style={{
                    minHeight: 38,
                    padding: '0 10px',
                    borderRadius: 6,
                    border: active ? '1px solid #F4F8FF' : '1px solid rgba(148,163,184,0.24)',
                    background: active ? 'rgba(244, 248, 255, 0.14)' : '#0B1220',
                    color: active ? '#F4F8FF' : '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Instant Verdict Output */}
        <div
          role="status"
          aria-live="polite"
          style={{
            padding: 12,
            borderRadius: 8,
            background: verdictStyle.bg,
            border: verdictStyle.border,
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ fontSize: 16, fontWeight: 900, color: verdictStyle.fg, letterSpacing: '0.02em' }}>
              {preflopResult.verdict}
            </strong>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#F8FAFC' }}>
              {preflopResult.code} {isPair ? '(Pocket Pair)' : suited ? '(Suited)' : '(Offsuit)'}
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: '#F8FAFC', lineHeight: 1.5 }}>
            {preflopResult.reason}
          </div>
        </div>
      </section>

      {/* SUB-TOOL 2: LIVE RAKE & TIPPING REALITY CALCULATOR */}
      <section
        aria-labelledby="sp-rake-calc-h"
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(56, 189, 248, 0.34)',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <Calculator size={16} color="#38BDF8" aria-hidden="true" />
          <h3 id="sp-rake-calc-h" style={{ margin: 0, fontSize: 15, color: '#38BDF8' }}>
            Live Rake &amp; Tipping Reality Calculator
          </h3>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
          Compare Example Costs At Different Rates Of Voluntarily Putting Chips In Preflop. The Model Assigns A Cost To 48% Of Those Hands. VPIP Alone Does Not Tell You How Often A Player Raises. Actual Fees And Results Vary.
        </p>

        {/* Stakes Selector */}
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Game Stakes &amp; Rake Structure:</span>
          <div style={{ display: 'grid', gap: 6 }}>
            {RAKE_STAKES.map((st) => {
              const active = stakesId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStakesId(st.id)}
                  style={{
                    minHeight: 38,
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: active ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.24)',
                    background: active ? 'rgba(0, 212, 255, 0.14)' : '#0B1220',
                    color: active ? '#FFFFFF' : '#CBD5E1',
                    fontSize: 12.5,
                    fontWeight: 700,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* VPIP Presets */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Hands Played Voluntarily (VPIP)</span>
            <strong style={{ fontSize: 12.5, color: '#00D4FF' }}>{userVpip}% VPIP Vs 22% Baseline</strong>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {VPIP_PRESETS.map((preset) => {
              const active = userVpip === preset.vpip;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setUserVpip(preset.vpip)}
                  style={{
                    minHeight: 38,
                    padding: '4px 6px',
                    borderRadius: 6,
                    border: active ? '1px solid #F4F8FF' : '1px solid rgba(148,163,184,0.24)',
                    background: active ? 'rgba(244, 248, 255, 0.14)' : '#0B1220',
                    color: active ? '#F4F8FF' : '#CBD5E1',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Rake Outputs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(248, 113, 113, 0.3)' }}>
            <div style={{ fontSize: 12, color: '#FCA5A5', fontWeight: 700 }}>Est. Cost / Hr</div>
            <strong style={{ fontSize: 16, color: '#F8FAFC' }}>
              {rakeResult.userHourlyRake.toFixed(1)} {rakeResult.stakes.unitLabel} / Hr
            </strong>
          </div>
          <div style={{ padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
            <div style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700 }}>Est. Cost Over 100 Hours</div>
            <strong style={{ fontSize: 16, color: '#F8FAFC' }}>
              {rakeResult.drag100Hr.toLocaleString()} {rakeResult.stakes.unitLabel}
            </strong>
          </div>
          <div style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(244, 248, 255, 0.12)', border: '1px solid rgba(244, 248, 255, 0.4)' }}>
            <div style={{ fontSize: 12, color: '#F4F8FF', fontWeight: 700 }}>Difference At 22% VPIP</div>
            <strong style={{ fontSize: 16, color: '#F4F8FF' }}>
              {rakeResult.hourlySaved.toFixed(1)} {rakeResult.stakes.unitLabel} / Hr
            </strong>
          </div>
        </div>

        <div style={{ fontSize: 12, color: '#CBD5E1', lineHeight: 1.5, padding: '8px 10px', borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
          {rakeResult.hourlySaved > 0 ? (
            <>
              Tightening From <strong>{userVpip}%</strong> To <strong>22%</strong> Reduces Estimated Costs By{' '}
              <strong style={{ color: '#F4F8FF' }}>{rakeResult.hourlySaved.toFixed(1)} {rakeResult.stakes.unitLabel} / Hr</strong> (
              <strong style={{ color: '#F4F8FF' }}>{rakeResult.saved100Hr.toLocaleString()} {rakeResult.stakes.unitLabel}</strong> Over 100 Hours).
            </>
          ) : (
            <>
              At The <strong>22% Baseline</strong>, The Model Estimates <strong>{rakeResult.tightHourlyRake.toFixed(1)} {rakeResult.stakes.unitLabel} / Hr</strong> ({rakeResult.tightDrag100Hr.toLocaleString()} {rakeResult.stakes.unitLabel} / 100 Hrs).
            </>
          )}{' '}
          <span style={{ color: '#94A3B8' }}>{rakeResult.stakes.note}</span>
        </div>
      </section>

      {/* SUB-TOOL 3: HOME-GAME CHIP SET & BLIND-CLOCK BUILDER */}
      <section
        aria-labelledby="sp-home-builder-h"
        style={{
          padding: 14,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(244, 248, 255, 0.36)',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Coins size={16} color="#F4F8FF" aria-hidden="true" />
            <h3 id="sp-home-builder-h" style={{ margin: 0, fontSize: 15, color: '#F4F8FF' }}>
              Home-Game Chip Set &amp; Blind-Clock Builder
            </h3>
          </div>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
            {homeGamePlan.totalChipsRequired} Total Chips ({homeGamePlan.recommendedCaseSize}-Chip Case)
          </span>
        </div>

        {/* Controls */}
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gap: 4 }}>
            <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
              <Users size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
              Player Count (4 To 9 Seats):
            </span>
            <div role="group" aria-label="Home Game Player Count" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }}>
              {[4, 5, 6, 7, 8, 9].map((cnt) => {
                const active = players === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlayers(cnt)}
                    style={{
                      minHeight: 36,
                      borderRadius: 6,
                      border: active ? '1px solid #F4F8FF' : '1px solid rgba(148,163,184,0.24)',
                      background: active ? 'rgba(244, 248, 255, 0.16)' : '#0B1220',
                      color: active ? '#F4F8FF' : '#CBD5E1',
                      fontSize: 12.5,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {cnt}P
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div style={{ display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Game Type:</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                {[
                  { id: 'cash', label: 'Cash' },
                  { id: 'tournament', label: 'Tournament' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={gameType === opt.id}
                    onClick={() => setGameType(opt.id)}
                    style={{
                      minHeight: 36,
                      borderRadius: 6,
                      border: gameType === opt.id ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.24)',
                      background: gameType === opt.id ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                      color: gameType === opt.id ? '#FFFFFF' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 4 }}>
              <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Starting Stack:</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                {[
                  { id: '100bb', label: gameType === 'cash' ? '100 BB' : '5,000 (100 BB)' },
                  { id: '200bb', label: gameType === 'cash' ? '200 BB' : '10,000 (200 BB)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={stackPreset === opt.id}
                    onClick={() => setStackPreset(opt.id)}
                    style={{
                      minHeight: 36,
                      borderRadius: 6,
                      border: stackPreset === opt.id ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.24)',
                      background: stackPreset === opt.id ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                      color: stackPreset === opt.id ? '#FFFFFF' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {gameType === 'tournament' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={13} aria-hidden="true" />
                <span>Blind Level Clock:</span>
              </span>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                {[15, 20].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={levelMinutes === mins}
                    onClick={() => setLevelMinutes(mins)}
                    style={{
                      minHeight: 34,
                      padding: '0 10px',
                      borderRadius: 6,
                      border: levelMinutes === mins ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.24)',
                      background: levelMinutes === mins ? 'rgba(56, 189, 248, 0.16)' : '#0B1220',
                      color: levelMinutes === mins ? '#BAE6FD' : '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {mins} Min
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Per-Player & Total Set Breakdown */}
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 12.5, color: '#F8FAFC' }}>{homeGamePlan.stackLabel}</strong>
            <span style={{ fontSize: 12, color: '#F4F8FF', fontWeight: 800 }}>
              {homeGamePlan.totalChipsPerPlayer} Chips / Seat
            </span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', color: '#94A3B8', textAlign: 'left' }}>
                <th style={{ padding: '4px 2px' }}>Chip Color</th>
                <th style={{ padding: '4px 2px', textAlign: 'right' }}>Value</th>
                <th style={{ padding: '4px 2px', textAlign: 'right' }}>Per Seat</th>
                <th style={{ padding: '4px 2px', textAlign: 'right' }}>Total ({homeGamePlan.players}P)</th>
              </tr>
            </thead>
            <tbody>
              {homeGamePlan.perPlayerChips.map((chip) => (
                <tr key={chip.color} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                  <td style={{ padding: '5px 2px', fontWeight: 700, color: '#F8FAFC' }}>{chip.color}</td>
                  <td style={{ padding: '5px 2px', textAlign: 'right', color: '#BAE6FD' }}>{chip.value.toLocaleString()}</td>
                  <td style={{ padding: '5px 2px', textAlign: 'right', color: '#E2E8F0' }}>{chip.count}x</td>
                  <td style={{ padding: '5px 2px', textAlign: 'right', fontWeight: 800, color: '#F4F8FF' }}>
                    {chip.count * homeGamePlan.players} Chips
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: '#94A3B8' }}>
            {homeGamePlan.colorUpNote}
          </div>
        </div>

        {/* Blind Schedule */}
        <div style={{ padding: 10, borderRadius: 6, background: '#0B1220', border: '1px solid rgba(148,163,184,0.2)', display: 'grid', gap: 6 }}>
          <strong style={{ fontSize: 12.5, color: '#00D4FF' }}>
            {gameType === 'tournament' ? `${homeGamePlan.levelMinutes}-Minute Blind Clock Schedule` : 'Cash-Game Structure'}
          </strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 6 }}>
            {homeGamePlan.blinds.map((row) => (
              <div
                key={row.level}
                style={{
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: '#040D18',
                  border: '1px solid rgba(148,163,184,0.16)',
                  fontSize: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <strong style={{ color: '#F8FAFC' }}>{row.level}: {row.blinds}</strong>
                <span style={{ color: '#94A3B8' }}>{row.duration}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Action Buttons: Print 1-Page Home-Game Table Card + /hub/home-games Link */}
        <div className="sp-no-print" style={{ display: 'grid', gap: 8 }}>
          <button
            type="button"
            onClick={() => onPrintHomeGameCard?.(homeGamePlan)}
            style={{
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid #00D4FF',
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 13,
              fontWeight: 900,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Printer size={15} aria-hidden="true" />
            <span>Print 1-Page Home-Game Table Card</span>
          </button>

          <Link
            href="/hub/home-games"
            style={{
              minHeight: 42,
              padding: '0 14px',
              borderRadius: 6,
              border: '1px solid rgba(244, 248, 255, 0.42)',
              background: 'rgba(244, 248, 255, 0.14)',
              color: '#F4F8FF',
              fontSize: 13,
              fontWeight: 800,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={14} aria-hidden="true" />
              <span>Organize Your Roster On Smarter.Poker Home Games</span>
            </span>
            <ExternalLink size={14} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
