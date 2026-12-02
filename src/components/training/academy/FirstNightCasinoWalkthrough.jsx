/**
 * FirstNightCasinoWalkthrough.jsx
 * ===========================================================================
 * Interactive 6-Scene "First Night At A Casino" Etiquette Walkthrough Simulator
 * for /hub/training/academy.
 *
 * Covers the 6 real-world live cardroom moments beginners feel most nervous
 * about, with reassuring green-optimal vs warm-amber beginner-trap coach
 * feedback, localStorage persistence (`sp_academy_first_night_v1`), and a
 * direct Poker Near Me CTA upon earning the "Live Room Ready!" badge.
 * ===========================================================================
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  MapPin,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { safeGetItem, safeSetItem } from '../../../lib/academy/academyPrefs';

const FIRST_NIGHT_STORAGE_KEY = 'sp_academy_first_night_v1';

export const FIRST_NIGHT_SCENES = Object.freeze([
  {
    id: 'scene-1-podium',
    number: 1,
    title: 'Walking Up To The Podium',
    subtitle: 'Joining The 1/2 Waitlist & Checking Board Etiquette',
    scenario:
      'You walk into a live poker room for the first time. A board shows two 1/2 No-Limit tables running and a short waitlist. What is the smoothest way to get seated?',
    optimalId: 'podium-checkin',
    choices: [
      {
        id: 'sit-empty',
        label: 'Walk directly to an open chair at a running 1/2 table and sit down',
        feedback:
          'Beginner Trap: Never claim an open seat on your own. That seat may belong to someone on break or next on the waitlist. Always check in with the podium brush first.',
      },
      {
        id: 'podium-checkin',
        label: 'Tell the podium desk your first name and ask to be added to the 1/2 No-Limit list',
        feedback:
          'Perfect! Simply give your first name (or initials), confirm the stake, and ask if you should buy chips now or wait until your name is called.',
      },
      {
        id: 'ask-dealer',
        label: 'Tap a seated dealer on the shoulder mid-hand to ask for a seat',
        feedback:
          'Beginner Trap: Dealers manage the active pot and cannot add names to the board. The podium desk (brush) handles all seating smoothly.',
      },
      {
        id: 'wait-silently',
        label: 'Stand behind the rail without signing up and hope someone waves you over',
        feedback:
          'Beginner Trap: Without your name on the board, the brush will seat newer arrivals ahead of you. Always check in at the podium first.',
      },
    ],
  },
  {
    id: 'scene-2-chips',
    number: 2,
    title: 'Buying Chips At The Cage Or Brush',
    subtitle: 'Table Buy-In Minimums & Keeping Large Chips Visible',
    scenario:
      'Your name is called for Seat 4 at 1/2 No-Limit (standard 100BB buy-in). You pick up your chips and walk to the table. How should you arrange your stack?',
    optimalId: 'visible-big-chips',
    choices: [
      {
        id: 'visible-big-chips',
        label: 'Stack chips cleanly in neat stacks of 20 with your highest-denomination chips clearly visible in front',
        feedback:
          'Pro habit right away! Stacking in 20s makes counting effortless, and cardroom rules require your largest chips to remain clearly visible at all times.',
      },
      {
        id: 'hide-green',
        label: 'Tuck your larger chips behind tall stacks of smaller chips so nobody knows your stack size',
        feedback:
          'Beginner Trap: Hiding high-value chips violates standard cardroom rules (TDA Rule 25). Every player at the table has the right to clearly see your stack.',
      },
      {
        id: 'pile-loose',
        label: 'Dump all chips into one loose unsorted pile and keep extra chips in your pocket for later',
        feedback:
          'Beginner Trap: Loose piles slow down pot counts, and adding or removing chips from your pocket mid-session ("going south") is strictly prohibited.',
      },
      {
        id: 'keep-rack',
        label: 'Leave your entire buy-in sitting inside the plastic chip rack throughout the session',
        feedback:
          'Beginner Trap: Players must remove chips from the rack onto the felt once seated so the dealer and opponents can clearly see active chips in play.',
      },
    ],
  },
  {
    id: 'scene-3-seat-blinds',
    number: 3,
    title: 'Taking Your Seat & Blinds',
    subtitle: 'Waiting For The Big Blind vs. Posting Behind',
    scenario:
      'You sit down in Seat 4 just as the Button is two seats to your right. The dealer asks if you want to post a Big Blind now or wait for the Big Blind. What saves you chips?',
    optimalId: 'wait-bb',
    choices: [
      {
        id: 'wait-bb',
        label: 'Say "I will wait for the Big Blind, thank you" and relax for a few hands while watching table flow',
        feedback:
          'Smartest beginner move! Waiting for the Big Blind saves a dead blind payment and gives you 2-3 calm minutes to watch the dealer pace and table rhythm.',
      },
      {
        id: 'post-immediately',
        label: 'Post extra blinds out of position immediately so nobody thinks you are slow',
        feedback:
          'Beginner Trap: Posting early out of position puts dead chips into the pot with random cards. Regulars wait for the Big Blind all the time - nobody minds.',
      },
      {
        id: 'demand-button',
        label: 'Ask the dealer to move the Dealer Button directly to your seat for your first hand',
        feedback:
          'Beginner Trap: The Button always rotates clockwise seat by seat. Simply wait patiently until the Big Blind reaches you.',
      },
      {
        id: 'post-both-blinds',
        label: 'Offer to pay both the Small Blind and Big Blind together out of turn to join faster',
        feedback:
          'Beginner Trap: Paying extra dead blinds immediately lowers your starting stack before you even see a playable hand. Waiting two hands is always free.',
      },
    ],
  },
  {
    id: 'scene-4-verbal-raises',
    number: 4,
    title: 'Verbalizing Raises & Avoiding String Bets',
    subtitle: 'One-Chip Rule & Saying "Raise" Before Touching Chips',
    scenario:
      'A player bets 10 units on the flop. You have Top Pair and want to raise to 30 using a single large 100-unit chip. How do you guarantee your raise stands?',
    optimalId: 'say-raise-first',
    choices: [
      {
        id: 'silent-chip',
        label: 'Stay silent and drop your single 100-unit chip cleanly across the betting line',
        feedback:
          'Beginner Trap: Under the universal One-Chip Rule, dropping one oversized chip silently facing a bet is ALWAYS a binding call of 10, never a raise.',
      },
      {
        id: 'two-trips',
        label: 'Push 10 units forward to call, then reach back to your stack to add 20 more',
        feedback:
          'Beginner Trap: Reaching back twice without speaking first is an illegal String Bet - only the initial 10-unit call will be allowed.',
      },
      {
        id: 'say-raise-first',
        label: 'Wait for your turn, clearly announce "Raise to 30," and then place your chip forward',
        feedback:
          'Flawless! Verbal declarations in turn are binding and protect you 100% from both the One-Chip Rule and accidental String Bets.',
      },
      {
        id: 'say-call-and-raise',
        label: 'Say "I call your 10, and I raise you 20 more" before sliding your chip out',
        feedback:
          'Beginner Trap: In real poker rooms, saying "I call" first binds you to a call only! Never say the movie phrase "I see your bet and raise" - simply say "Raise to 30."',
      },
    ],
  },
  {
    id: 'scene-5-protect-cards',
    number: 5,
    title: 'Protecting Your Cards & Acting In Turn',
    subtitle: 'Card Protector, Clean Action & Never Splashing The Pot',
    scenario:
      'You are dealt Pocket Kings in Middle Position. Action is still on the player to your right who is thinking. What is the right live-table posture?',
    optimalId: 'protect-and-wait',
    choices: [
      {
        id: 'protect-and-wait',
        label: 'Keep a chip resting on your cards, wait for action to reach you, and place chips neatly in front of your seat',
        feedback:
          'Exact pro etiquette! Placing a chip on your cards prevents accidental dealer sweeps, waiting preserves fairness, and neat bets never splash the pot.',
      },
      {
        id: 'splash-early',
        label: 'Toss your raise straight into the center pile while your neighbor is still deciding to speed things up',
        feedback:
          'Beginner Trap: Acting out of turn leaks free information and tossing chips into the center ("splashing the pot") makes it impossible for the dealer to verify your bet.',
      },
      {
        id: 'lift-high',
        label: 'Hold your cards up off the table so you can inspect them comfortably before your turn',
        feedback:
          'Beginner Trap: Lifting cards off the felt exposes them to neighbors. Always peek discreetly with both cards flat on the felt cupped by your hands.',
      },
      {
        id: 'announce-out-of-turn',
        label: 'Say "I am raising when it gets to me" so your neighbor folds faster',
        feedback:
          'Beginner Trap: Announcing your future action out of turn violates table etiquette and may even bind your action while giving opponents free information.',
      },
    ],
  },
  {
    id: 'scene-6-tip-colorup',
    number: 6,
    title: 'Tipping The Dealer & Coloring Up To Leave',
    subtitle: 'Standard Winning-Pot Toke & Smoothly Leaving The Table',
    scenario:
      'You win a nice pot and decide it is a great time to wrap up your first live session. How do you tip and leave smoothly?',
    optimalId: 'toke-and-colorup',
    choices: [
      {
        id: 'toke-and-colorup',
        label: 'Slide a standard 1-unit chip to the dealer after winning a pot, finish your orbit, and ask the dealer to color up small chips',
        feedback:
          'Class act! A single small chip (standard $1-unit equivalent toke) on won pots is customary, and asking the dealer for a rack or color-up between hands keeps the table moving.',
      },
      {
        id: 'grab-midhand',
        label: 'Rack up your chips and walk away while your hand is still live in the middle of a pot',
        feedback:
          'Beginner Trap: Always finish the active hand (or fold cleanly) before racking up. Leaving between hands after the Button passes is great etiquette.',
      },
      {
        id: 'leave-tip-in-pot',
        label: 'Leave chips scattered across the betting line without telling the dealer you are leaving',
        feedback:
          'Beginner Trap: Clearly say "Good game everyone, I am heading out" and ask for a chip rack so the brush can call the next player on the waitlist.',
      },
      {
        id: 'pocket-chips-slowly',
        label: 'Quietly pocket half your chips for a few orbits before standing up to leave',
        feedback:
          'Beginner Trap: Removing chips from your active stack while continuing to play ("going south") is against every cardroom rule. Rack up cleanly all at once when done.',
      },
    ],
  },
]);

function loadSavedWalkthrough() {
  const raw = safeGetItem(FIRST_NIGHT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export default function FirstNightCasinoWalkthrough({ onClose = null }) {
  const [sceneIdx, setSceneIdx] = useState(0);
  const [picks, setPicks] = useState({});
  const [completedSaved, setCompletedSaved] = useState(false);
  const [showComplete, setShowComplete] = useState(false);

  useEffect(() => {
    const saved = loadSavedWalkthrough();
    if (saved?.completed) {
      setCompletedSaved(true);
      if (saved.picks && typeof saved.picks === 'object') {
        setPicks(saved.picks);
      }
      setShowComplete(true);
    }
  }, []);

  const currentScene = FIRST_NIGHT_SCENES[sceneIdx] || FIRST_NIGHT_SCENES[0];
  const selectedId = picks[currentScene.id] || null;
  const selectedChoice = currentScene.choices.find((c) => c.id === selectedId) || null;
  const isOptimal = selectedId !== null && selectedId === currentScene.optimalId;

  const optimalScore = FIRST_NIGHT_SCENES.filter((s) => picks[s.id] === s.optimalId).length;
  const answeredCount = FIRST_NIGHT_SCENES.filter((s) => Boolean(picks[s.id])).length;

  function handleSelectChoice(choiceId) {
    if (picks[currentScene.id]) return;
    const nextPicks = { ...picks, [currentScene.id]: choiceId };
    setPicks(nextPicks);

    const allDone = FIRST_NIGHT_SCENES.every((s) => Boolean(nextPicks[s.id]));
    if (allDone) {
      const score = FIRST_NIGHT_SCENES.filter((s) => nextPicks[s.id] === s.optimalId).length;
      safeSetItem(
        FIRST_NIGHT_STORAGE_KEY,
        JSON.stringify({
          completed: true,
          optimalScore: score,
          totalScenes: FIRST_NIGHT_SCENES.length,
          picks: nextPicks,
          completedAt: new Date().toISOString(),
        })
      );
      setCompletedSaved(true);
    }
  }

  function handleNextScene() {
    if (sceneIdx < FIRST_NIGHT_SCENES.length - 1) {
      setSceneIdx((prev) => prev + 1);
    } else {
      setShowComplete(true);
    }
  }

  function handleReplay() {
    setPicks({});
    setSceneIdx(0);
    setShowComplete(false);
  }

  return (
    <section
      aria-labelledby="first-night-walkthrough-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.97) 0%, rgba(6, 16, 31, 0.96) 60%, rgba(0, 212, 255, 0.1) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.38)',
        display: 'grid',
        gap: 14,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: '#38BDF8',
              textTransform: 'uppercase',
            }}
          >
            <Compass size={14} aria-hidden="true" />
            <span>
              First Night At A Casino · {showComplete ? 'All 6 Scenes Complete' : `Scene ${sceneIdx + 1} Of 6`}
            </span>
          </div>
          <h2
            id="first-night-walkthrough-heading"
            style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}
          >
            Live Cardroom Etiquette Walkthrough Simulator
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {completedSaved && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(74, 222, 128, 0.16)',
                border: '1px solid rgba(74, 222, 128, 0.45)',
                color: '#86EFAC',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <Award size={14} color="#4ADE80" aria-hidden="true" />
              <span>Live Room Ready!</span>
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close First Night Walkthrough"
              style={{
                minHeight: 36,
                minWidth: 36,
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.28)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#CBD5E1',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* 6-Scene Step Progress Strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FIRST_NIGHT_SCENES.map((sc, idx) => {
            const picked = picks[sc.id];
            const right = picked === sc.optimalId;
            const active = !showComplete && idx === sceneIdx;
            const clickable = Boolean(picked) || idx <= answeredCount;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={!clickable}
                onClick={() => {
                  if (!clickable) return;
                  setShowComplete(false);
                  setSceneIdx(idx);
                }}
                style={{
                  minHeight: 32,
                  padding: '0 10px',
                  borderRadius: 5,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: clickable ? 'pointer' : 'default',
                  border: picked
                    ? right
                      ? '1px solid #4ADE80'
                      : '1px solid #F87171'
                    : active
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.22)',
                  background: picked
                    ? right
                      ? 'rgba(74, 222, 128, 0.16)'
                      : 'rgba(248, 113, 113, 0.16)'
                    : active
                      ? 'rgba(0, 212, 255, 0.18)'
                      : '#06101F',
                  color: picked
                    ? right
                      ? '#86EFAC'
                      : '#FDBA74'
                    : active
                      ? '#BAE6FD'
                      : '#94A3B8',
                }}
              >
                {sc.number}. {sc.title.split(' ').slice(0, 2).join(' ')}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
          Educational Rehearsal · Zero Real-Money Risk
        </span>
      </div>

      {/* Completion Screen OR Active Scene */}
      {showComplete ? (
        <div
          style={{
            padding: 18,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(74, 222, 128, 0.45)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 6,
                  background: 'rgba(74, 222, 128, 0.16)',
                  border: '1px solid rgba(74, 222, 128, 0.5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldCheck size={24} color="#4ADE80" aria-hidden="true" />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', textTransform: 'uppercase' }}>
                  Badge Unlocked · Live Room Ready!
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 900, color: '#F8FAFC' }}>
                  You Completed All 6 Casino Etiquette Scenes ({optimalScore}/6 Optimal First Try)
                </h3>
              </div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
            You Now Know How To Join A Waitlist At The Podium, Stack Chips Cleanly With Big Chips In Front, Wait For The Big Blind, Protect Raises Verbally, Guard Your Cards, And Tip Or Color Up Like A Seasoned Regular.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="/hub/poker-near-me/lobby"
              style={{
                minHeight: 44,
                padding: '0 16px',
                borderRadius: 6,
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 900,
                fontSize: 13.5,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <MapPin size={16} aria-hidden="true" />
              <span>Find A Beginner-Friendly Poker Room Near You</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={handleReplay}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(255, 255, 255, 0.04)',
                color: '#E2E8F0',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Replay All 6 Scenes</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: 16,
            borderRadius: 6,
            background: '#06101F',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'grid', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                Scene {currentScene.number} Of 6 · {currentScene.subtitle}
              </span>
            </div>
            <h3 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, color: '#F8FAFC' }}>
              {currentScene.title}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 14, color: '#E2E8F0', lineHeight: 1.55 }}>
              {currentScene.scenario}
            </p>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {currentScene.choices.map((choice, idx) => {
              const isPicked = selectedId === choice.id;
              const isRight = choice.id === currentScene.optimalId;
              const revealed = selectedId !== null;
              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={revealed}
                  onClick={() => handleSelectChoice(choice.id)}
                  style={{
                    minHeight: 46,
                    padding: '10px 14px',
                    borderRadius: 6,
                    textAlign: 'left',
                    fontSize: 13.5,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    cursor: revealed ? 'default' : 'pointer',
                    border:
                      revealed && isRight
                        ? '1px solid #4ADE80'
                        : isPicked && !isRight
                          ? '1px solid #F87171'
                          : '1px solid rgba(148, 163, 184, 0.25)',
                    background:
                      revealed && isRight
                        ? 'rgba(74, 222, 128, 0.16)'
                        : isPicked && !isRight
                          ? 'rgba(248, 113, 113, 0.16)'
                          : 'rgba(255, 255, 255, 0.03)',
                    color: '#F8FAFC',
                  }}
                >
                  <span style={{ color: '#94A3B8', fontWeight: 800, marginRight: 8 }}>
                    {idx + 1}.
                  </span>
                  {choice.label}
                </button>
              );
            })}
          </div>

          {selectedChoice && (
            <div
              style={{
                padding: 14,
                borderRadius: 6,
                background: isOptimal
                  ? 'rgba(74, 222, 128, 0.12)'
                  : 'rgba(248, 113, 113, 0.14)',
                border: isOptimal
                  ? '1px solid rgba(74, 222, 128, 0.4)'
                  : '1px solid rgba(248, 113, 113, 0.45)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 800,
                  color: isOptimal ? '#86EFAC' : '#FCA5A5',
                }}
              >
                {isOptimal ? (
                  <CheckCircle2 size={17} aria-hidden="true" />
                ) : (
                  <AlertTriangle size={17} aria-hidden="true" />
                )}
                <span>
                  {isOptimal
                    ? 'Optimal Table Etiquette!'
                    : 'Reassuring Coach Correction - Now You Will Never Make This Rookie Mistake'}
                </span>
              </div>

              <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.55 }}>
                {selectedChoice.feedback}
              </p>

              <div>
                <button
                  type="button"
                  onClick={handleNextScene}
                  style={{
                    minHeight: 42,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>
                    {sceneIdx < FIRST_NIGHT_SCENES.length - 1
                      ? `Next: Scene ${sceneIdx + 2} Of 6`
                      : 'Claim Live Room Ready! Badge'}
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
