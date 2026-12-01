import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    Gavel,
    Shield,
    CheckCircle2,
    XCircle,
    ChevronRight,
    RotateCcw,
    Trophy,
    Flame,
    Award,
    AlertTriangle,
    Info,
    Volume2,
    VolumeX,
} from 'lucide-react';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';

/**
 * FloorRulingLab - Lab 5: TDA Casino Floor Director & Angle-Shoot Ruling Simulator
 * 12 authentic live-casino & home-game disputes covering One-Chip Rule, String Bet,
 * Verbal Is Binding, Acting Out of Turn, Unprotected Cards Touched the Muck,
 * Showdown Order, Cards Speak, Show One Show All, Hidden Big Chips, Angle-Shoot
 * Pump-Check, Predatory Uncapped Home-Game Rake, and One Player to a Hand.
 */

const RULINGS = [
    {
        id: 'one-chip-rule',
        ruleRef: 'TDA Rule 45 · Oversized Chip',
        venue: '$1/$3 Casino Cash Game',
        title: 'The Silent One-Chip Rule',
        incident:
            'Seat 2 bets $15 on the flop. Seat 4 says NOTHING and tosses a single $100 black chip silently across the betting line.',
        options: [
            'Call of $15 - dealer returns $85 in change',
            'Raise to $100 automatically because a $100 chip entered the pot',
            'Minimum raise to $30 with $70 change returned',
            'Seat 4 is forced to fold because they did not announce an amount',
        ],
        answerIndex: 0,
        rationale:
            'Under the universal One-Chip Rule (TDA Rule 45 and virtually every live cardroom), tossing a single oversized chip without first announcing "raise" is ALWAYS a CALL.',
        etiquette:
            'Always verbalize "Raise to $100" BEFORE dropping a single large chip so there is zero ambiguity.',
    },
    {
        id: 'string-bet',
        ruleRef: 'TDA Rule 42 · Forward Motion',
        venue: '$2/$5 Live Cash Game',
        title: 'The String Raise',
        incident:
            'Facing a $25 bet, Seat 6 says nothing, pushes $25 forward to match the bet, then pauses and reaches back to their stack to grab $50 more to raise.',
        options: [
            'Only the first motion ($25 call) stands; the extra $50 must be pulled back',
            'The full $75 raise stands because Seat 6 intended to raise',
            'Seat 6\'s hand is declared dead for a string bet',
            'The pot is frozen and split evenly between active players',
        ],
        answerIndex: 0,
        rationale:
            'Without a clear prior verbal declaration ("Raise"), all chips for a bet or raise must enter the pot in ONE continuous forward motion. Going back for more chips is a string bet designed to gauge opponent reactions.',
        etiquette:
            'Either state the full amount out loud first ("Raise to $75") or cut out the entire chip stack behind the line and push it in one motion.',
    },
    {
        id: 'verbal-binding',
        ruleRef: 'TDA Rule 41 · Verbal Declarations',
        venue: '$1/$2 Casino Cash Game',
        title: 'Verbal Is Binding + Single Chip',
        incident:
            'Facing a $20 bet, Seat 3 clearly says "Raise!" and then drops a single $100 black chip onto the felt without stating a smaller number.',
        options: [
            'Raise to $100 - saying "Raise" overrides the silent one-chip call rule',
            'Still just a $20 call because only one chip crossed the line',
            'Seat 3 may choose any raise size from $40 to $100 after seeing Seat 4 react',
            'Seat 3 must forfeit the $100 chip as a dead penalty',
        ],
        answerIndex: 0,
        rationale:
            'Verbal declarations in turn are binding. Once Seat 3 announces "Raise" and puts out a single oversized chip with no smaller amount stated, the raise stands for the full value of that chip ($100).',
        etiquette:
            'State both the action AND exact total ("Raise to $60") if you intend to raise with a $100 chip for less than its face value.',
    },
    {
        id: 'out-of-turn',
        ruleRef: 'TDA Rule 53 · Action Out of Turn',
        venue: 'Daily $150 Casino Tournament',
        title: 'Acting Out of Turn',
        incident:
            'On the turn, it is Seat 3\'s turn to act, but Seat 5 jumps ahead and loudly announces "Bet $40." The dealer pauses and backs action up to Seat 3, who then CHECKS.',
        options: [
            'Seat 5\'s $40 bet stands as binding because Seat 3\'s check did not change action',
            'Seat 5 gets to pull the $40 back and choose freely since they spoke early',
            'Seat 5 is forced to fold their hand immediately',
            'The turn card is reshuffled and re-dealt because action was interrupted',
        ],
        answerIndex: 0,
        rationale:
            'Under TDA Rule 53, substantial action out of turn is BINDING if action to that player does not change (checks/folds do not change action). If Seat 3 had bet or raised instead, Seat 5\'s options would reopen.',
        etiquette:
            'Always verify the action has reached your seat before touching chips or speaking - acting early leaks information and locks you in.',
    },
    {
        id: 'unprotected-muck',
        ruleRef: 'TDA Rule 65 · Protecting Hands',
        venue: '$1/$3 Live Cash Game',
        title: 'Unprotected Cards Touched the Muck',
        incident:
            'Seat 1 sets Pocket Aces face-down near the betting line with no chip protector. Thinking Seat 1 folded, the dealer sweeps them into the muck pile where they mix indistinguishably with folded cards.',
        options: [
            'The hand is DEAD - players are solely responsible for protecting their cards',
            'The floor digs through the muck and returns any two Aces found',
            'Seat 1 receives a full refund of all chips put into the pot',
            'The dealer deals Seat 1 two fresh replacement cards from the remaining deck',
        ],
        answerIndex: 0,
        rationale:
            'Every player is solely responsible for protecting their own hand until the pot is pushed. Once unprotected cards mix unidentifiably into the muck, the hand is dead and cannot be reconstructed.',
        etiquette:
            'Always keep a chip or card guard on top of your hole cards, keep them close to your rail, and never release them until the dealer pushes you the pot.',
    },
    {
        id: 'showdown-order',
        ruleRef: 'TDA Rule 16 · Showdown Order',
        venue: '$2/$5 Casino Cash Game',
        title: 'Who Shows First at Showdown?',
        incident:
            'On the river, Seat 7 (Button) bets $60 and Seat 2 (Big Blind) calls. Both players stare at each other waiting for the other to table their cards first.',
        options: [
            'Seat 7 must show first - the last aggressor on the final betting street shows first',
            'Seat 2 must show first because Big Blind is first left of the Button',
            'Both players flip one card at a time simultaneously',
            'The player with the larger remaining chip stack always shows first',
        ],
        answerIndex: 0,
        rationale:
            'The player who made the LAST aggressive action (bet or raise) on the final betting street (the river) must show first. Only when the river checks through completely does action revert to first active seat left of the Button.',
        etiquette:
            'If you made the river bet and got called, table both cards promptly face-up - stalling slows the entire table down.',
    },
    {
        id: 'cards-speak',
        ruleRef: 'TDA Rule 13 · Cards Speak',
        venue: '$1/$2 Live Cash Game',
        title: '"Cards Speak" vs Misread Hand',
        incident:
            'Board: 9♥ 8♥ 5♣ 2♥ K♦. At showdown, Seat 2 tables 7♥ 6♥ face-up and sighs "Just a missed draw, seven high." Seat 4 tables A♣ K♣ (Pair of Kings) and reaches for the pot - before the dealer spots Seat 2\'s Straight!',
        options: [
            'Seat 2 wins the pot - tabled cards speak for themselves regardless of misdeclaration',
            'Seat 4 wins because Seat 2 verbally declared "seven high"',
            'The pot is split because both players misread the board',
            'The dealer forfeits the pot to the house because Seat 2 misspoke',
        ],
        answerIndex: 0,
        rationale:
            'Once a hand is properly tabled face-up on the felt, "Cards Speak" - the dealer and floor MUST award the pot to the actual best 5-card hand, even if the player misread their own hand.',
        etiquette:
            'Never muck your cards face-down at showdown if there is any doubt! Table both cards face-up and let the dealer read them.',
    },
    {
        id: 'show-one-show-all',
        ruleRef: 'Standard Cardroom Rule · Show One, Show All',
        venue: '$1/$3 Live Cash Game',
        title: 'Show One, Show All',
        incident:
            'Everyone folds to Seat 8\'s turn bet. Before sliding their cards to the muck, Seat 8 flashes the A♠ privately ONLY to their friend sitting in Seat 9.',
        options: [
            'The entire table is entitled to see the exposed card(s) - dealer turns them over for all',
            'Allowed as long as Seat 8 already won the pot',
            'Seat 8 forfeits the pot to the last player who folded',
            'Only players sitting to the left of Seat 8 may inspect the card',
        ],
        answerIndex: 0,
        rationale:
            'Poker is a game of asymmetric information, not team play. Showing a live or winning hand privately to one neighbor creates an unfair edge; "Show one, show all" equalizes table information.',
        etiquette:
            'Either keep your folded/uncalled hand hidden from everyone, or table it cleanly for the whole table to see.',
    },
    {
        id: 'hidden-big-chips',
        ruleRef: 'TDA Rule 25 · Visible High Denominations',
        venue: '$300 Weekend Tournament',
        title: 'Hidden Big Chips Behind Small Chips',
        incident:
            'Seat 5 stacks two purple $500 chips hidden directly behind tall stacks of $25 green chips. Seat 1 shoves thinking Seat 5 is short-stacked, only for Seat 5 to snap-call and pull out the hidden $1,000.',
        options: [
            'Rule violation - highest denomination chips MUST remain clearly visible in front or on top',
            'Legal strategy - opponents should ask for an exact count every hand',
            'Hidden chips are confiscated by the tournament director',
            'Only cash games require big chips to stay visible; tournaments allow hiding them',
        ],
        answerIndex: 0,
        rationale:
            'TDA Rule 25 strictly mandates that highest-denomination chips be clearly visible and easily countable at all times. Hiding big chips behind small stacks is an illegal angle shoot.',
        etiquette:
            'Stack chips in clean towers of 20 with your largest denominations front and center where every seat and the dealer can clearly see them.',
    },
    {
        id: 'angle-pump-check',
        ruleRef: 'TDA Rule 70 · Ethical Play / Angle Shooting',
        venue: '$2/$5 Casino Cash Game',
        title: 'The Forward-Motion Pump Fake',
        incident:
            'Heads-up on the river, Seat 4 thrusts a tall handful of $25 chips over the betting line, pauses to watch if Seat 6 flinches toward their cards, then pulls them back saying "Haha, just checking."',
        options: [
            'Floor warning and possible binding bet ruling - deliberate forward-motion fakes are illegal angle shoots',
            'Clever live-poker gamesmanship that is completely encouraged',
            'Automatic split pot whenever a player hesitates',
            'Seat 6 must show their cards first to prove they were not folding',
        ],
        answerIndex: 0,
        rationale:
            'Forward motion with chips beyond the betting line can be ruled a binding bet, and repeated pump fakes are penalized as unethical angle shooting under TDA Rule 70.',
        etiquette:
            'Keep chip motions crisp, decisive, and honest. Winning through deceptive rules tricks ruins the game and gets players banned.',
    },
    {
        id: 'uncapped-rake',
        ruleRef: 'Bankroll Protection · Game Integrity',
        venue: 'Private $1/$2 Home Game',
        title: 'Predatory Uncapped Home-Game Rake',
        incident:
            'You arrive at an unfamiliar $1/$2 private game and notice the host takes 10% out of EVERY pot with NO CAP - pulling $35 out of a single $350 all-in pot!',
        options: [
            'Politely decline and leave - uncapped 10% rake makes the game mathematically unbeatable',
            'Stay and play tighter; 10% uncapped is standard in casinos',
            'Ask the host to deal faster so you can play more hands per hour',
            'Limp every pot so the rake stays smaller',
        ],
        answerIndex: 0,
        rationale:
            'Standard regulated casinos cap rake around $5-$7 per hand. An uncapped 10% rake pulls hundreds of dollars off the table every hour, draining every player\'s stack faster than even a world-class pro can overcome.',
        etiquette:
            'Always ask the rake structure (percentage AND cap) before buying chips at any unfamiliar game.',
    },
    {
        id: 'one-player-hand',
        ruleRef: 'TDA Rule 68 · One Player to a Hand',
        venue: '$1/$3 Casino Cash Game',
        title: 'One Player to a Hand',
        incident:
            'Facing a massive river all-in, Seat 2 peels their cards up to show their friend standing on the rail behind them and whispers, "Should I call with Top Pair?"',
        options: [
            'Violation of "One Player to a Hand" - railbirds may NEVER advise or view live cards during a hand',
            'Permitted as long as the friend is not seated at the same table',
            'Permitted once per hour as a "table timeout"',
            'Allowed only when facing an all-in bet on the river',
        ],
        answerIndex: 0,
        rationale:
            'Every player must make their own independent decisions during a live hand without consulting spectators, friends, phones, or solvers. Violating "One Player to a Hand" can result in a dead hand or ejection.',
        etiquette:
            'Save hand discussions with friends until AFTER the hand is completely finished and the pot is pushed.',
    },
];

const COMPLETE_TARGET = 6;

export function FloorRulingLab({ onComplete, soundEnabled = true }) {
    const haptic = useHaptics();
    const [index, setIndex] = useState(0);
    const [choice, setChoice] = useState(null);
    const [score, setScore] = useState(0);
    const [answered, setAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [localSound, setLocalSound] = useState(soundEnabled);
    const [completedBanner, setCompletedBanner] = useState(false);
    const completedRef = useRef(false);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    const ruling = RULINGS[index % RULINGS.length];
    const isRevealed = choice !== null;
    const isCorrect = choice === ruling.answerIndex;
    const accuracy = answered > 0 ? Math.round((score / answered) * 100) : 0;

    const playSfx = useCallback(
        (name) => {
            if (!localSound) return;
            try {
                trainingSounds.init();
                trainingSounds.setEnabled(true);
                trainingSounds.play(name);
            } catch (_) {
                // ignore
            }
        },
        [localSound]
    );

    const handleSelect = (optIdx) => {
        if (isRevealed) return;
        setChoice(optIdx);
        const ok = optIdx === ruling.answerIndex;
        const nextAnswered = answered + 1;
        const nextScore = ok ? score + 1 : score;
        setAnswered(nextAnswered);
        setScore(nextScore);

        if (ok) {
            const nextStreak = streak + 1;
            setStreak(nextStreak);
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            setStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        if (nextAnswered >= COMPLETE_TARGET && !completedRef.current) {
            completedRef.current = true;
            setCompletedBanner(true);
            playSfx('mastery');
            onComplete?.({ score: nextScore, total: nextAnswered });
        }
    };

    const handleNext = () => {
        haptic('light');
        playSfx('questionLoad');
        setChoice(null);
        setIndex((i) => (i + 1) % RULINGS.length);
    };

    const handleReset = () => {
        haptic('light');
        setIndex(0);
        setChoice(null);
        setScore(0);
        setAnswered(0);
        setStreak(0);
    };

    return (
        <section className="fr-lab" aria-label="TDA Casino Floor Director Ruling Simulator">
            <style dangerouslySetInnerHTML={{ __html: `
                .fr-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F1F5F9);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 16px;
                    padding: 16px;
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                .fr-lab *, .fr-lab *::before, .fr-lab *::after {
                    box-sizing: border-box;
                }
                .fr-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .fr-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                .fr-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .fr-icon-box {
                    width: 40px;
                    height: 40px;
                    border-radius: 10px;
                    background: rgba(56, 189, 248, 0.14);
                    border: 1px solid rgba(56, 189, 248, 0.4);
                    color: #38BDF8;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .fr-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                }
                .fr-subtitle {
                    margin: 2px 0 0;
                    font-size: 0.8rem;
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .fr-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 999px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: 0.78rem;
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .fr-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 10px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #CBD5E1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
                .fr-progress-wrap {
                    margin-bottom: 14px;
                }
                .fr-progress-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: 0.78rem;
                    color: #94A3B8;
                    margin-bottom: 6px;
                }
                .fr-progress-track {
                    height: 6px;
                    border-radius: 999px;
                    background: var(--sp-surface-2, #18233C);
                    overflow: hidden;
                }
                .fr-progress-fill {
                    height: 100%;
                    border-radius: 999px;
                    background: linear-gradient(90deg, #38BDF8, #4ADE80);
                    transition: width 0.25s ease;
                }
                .fr-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 12px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: 0.84rem;
                    font-weight: 600;
                }
                .fr-incident-card {
                    background: linear-gradient(135deg, #111A2E 0%, #172136 100%);
                    border: 1px solid rgba(59, 130, 246, 0.4);
                    border-radius: 14px;
                    padding: 16px;
                    margin-bottom: 14px;
                }
                .fr-incident-top {
                    display: flex;
                    flex-wrap: wrap;
                    justify-content: space-between;
                    align-items: center;
                    gap: 8px;
                    margin-bottom: 10px;
                }
                .fr-call-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 4px 10px;
                    border-radius: 999px;
                    background: rgba(59, 130, 246, 0.16);
                    border: 1px solid rgba(59, 130, 246, 0.45);
                    color: #93C5FD;
                    font-size: 0.74rem;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                }
                .fr-venue-badge {
                    font-size: 0.76rem;
                    font-weight: 600;
                    color: #94A3B8;
                }
                .fr-case-title {
                    margin: 0 0 6px;
                    font-size: 1.02rem;
                    font-weight: 800;
                    color: #F1F5F9;
                }
                .fr-case-body {
                    margin: 0;
                    font-size: 0.9rem;
                    line-height: 1.55;
                    color: #CBD5E1;
                }
                .fr-options {
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                .fr-opt-btn {
                    min-height: 50px;
                    padding: 12px 14px;
                    border-radius: 12px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F1F5F9;
                    font-size: 0.88rem;
                    font-weight: 600;
                    text-align: left;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    line-height: 1.4;
                    transition: all 0.15s ease;
                }
                .fr-opt-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: var(--sp-surface-2, #18233C);
                }
                .fr-opt-btn.correct {
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.15);
                    color: #4ADE80;
                }
                .fr-opt-btn.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.15);
                    color: #FCA5A5;
                }
                .fr-ruling-box {
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 14px;
                    padding: 14px;
                }
                .fr-ruling-box.ok {
                    border-color: rgba(74, 222, 128, 0.5);
                }
                .fr-ruling-box.bad {
                    border-color: rgba(248, 113, 113, 0.5);
                }
                .fr-etiquette {
                    margin-top: 10px;
                    padding: 10px 12px;
                    border-radius: 10px;
                    background: rgba(0, 212, 255, 0.08);
                    border: 1px solid rgba(0, 212, 255, 0.28);
                    font-size: 0.83rem;
                    color: #E2E8F0;
                    line-height: 1.45;
                }
                .fr-next-btn {
                    min-height: 46px;
                    padding: 10px 18px;
                    border-radius: 12px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #0EA5E9 100%);
                    color: #07101D;
                    font-size: 0.9rem;
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
            ` }} />

            <div className="fr-header">
                <div className="fr-title-row">
                    <div className="fr-icon-box" aria-hidden="true">
                        <Gavel size={20} />
                    </div>
                    <div>
                        <h3 className="fr-title">Floor Director &amp; Angle-Shoot Simulator</h3>
                        <p className="fr-subtitle">
                            Make The Official TDA / Casino Ruling And Protect Yourself From Table Angles.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="fr-stat-pill">
                        <Trophy size={14} color="#38BDF8" />
                        {score}/{answered} ({accuracy}%)
                    </span>
                    <span className="fr-stat-pill">
                        <Flame size={14} color="#60A5FA" />
                        {streak}
                    </span>
                    <button
                        type="button"
                        className="fr-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound' : 'Unmute sound'}
                    >
                        {localSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
                    </button>
                    <button
                        type="button"
                        className="fr-icon-btn"
                        onClick={handleReset}
                        aria-label="Reset floor rulings"
                    >
                        <RotateCcw size={17} />
                    </button>
                </div>
            </div>

            <div className="fr-progress-wrap">
                <div className="fr-progress-meta">
                    <span>
                        Dispute {(index % RULINGS.length) + 1} Of {RULINGS.length}
                    </span>
                    <span>
                        Goal: {Math.min(answered, COMPLETE_TARGET)}/{COMPLETE_TARGET} Official Rulings
                    </span>
                </div>
                <div className="fr-progress-track">
                    <div
                        className="fr-progress-fill"
                        style={{ width: `${Math.min(100, (answered / COMPLETE_TARGET) * 100)}%` }}
                    />
                </div>
            </div>

            {completedBanner && (
                <div className="fr-complete-banner" role="status">
                    <Award size={18} />
                    Floor Certification Earned! Complete All {RULINGS.length} Disputes To Cover Every Major Casino Rule.
                </div>
            )}

            <div className="fr-incident-card">
                <div className="fr-incident-top">
                    <span className="fr-call-badge">
                        <AlertTriangle size={13} />
                        Floor Call!
                    </span>
                    <span className="fr-venue-badge">{ruling.venue}</span>
                </div>
                <h4 className="fr-case-title">{ruling.title}</h4>
                <p className="fr-case-body">{ruling.incident}</p>
            </div>

            <div
                style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: '#00D4FF',
                    marginBottom: 8,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                }}
            >
                You Are The Floor Director - What Is The Official Ruling?
            </div>

            <div className="fr-options" role="group" aria-label="Floor ruling options">
                {ruling.options.map((opt, idx) => {
                    let cls = '';
                    if (isRevealed) {
                        if (idx === ruling.answerIndex) cls = 'correct';
                        else if (idx === choice) cls = 'wrong';
                    }
                    return (
                        <button
                            key={idx}
                            type="button"
                            className={`fr-opt-btn ${cls}`}
                            disabled={isRevealed}
                            onClick={() => handleSelect(idx)}
                        >
                            {isRevealed && idx === ruling.answerIndex && (
                                <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                            )}
                            {isRevealed && idx === choice && idx !== ruling.answerIndex && (
                                <XCircle size={18} style={{ flexShrink: 0 }} />
                            )}
                            <span>{opt}</span>
                        </button>
                    );
                })}
            </div>

            {isRevealed && (
                <div className={`fr-ruling-box ${isCorrect ? 'ok' : 'bad'}`} role="status">
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 8,
                        }}
                    >
                        <span
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontWeight: 800,
                                fontSize: '0.94rem',
                                color: isCorrect ? '#4ADE80' : '#F87171',
                            }}
                        >
                            {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                            {isCorrect ? 'Correct Floor Ruling!' : 'Official Ruling Overruled Your Call'}
                        </span>
                        <span
                            style={{
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                color: '#38BDF8',
                                background: 'rgba(56, 189, 248, 0.12)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                padding: '2px 8px',
                                borderRadius: 6,
                            }}
                        >
                            {ruling.ruleRef}
                        </span>
                    </div>

                    <p
                        style={{
                            margin: 0,
                            fontSize: '0.86rem',
                            lineHeight: 1.55,
                            color: '#CBD5E1',
                        }}
                    >
                        <Info size={14} color="#00D4FF" style={{ verticalAlign: '-2px', marginRight: 6 }} />
                        {ruling.rationale}
                    </p>

                    <div className="fr-etiquette">
                        <strong style={{ color: '#00D4FF', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Shield size={14} />
                            Table Etiquette &amp; Protection:
                        </strong>{' '}
                        {ruling.etiquette}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                        <button type="button" className="fr-next-btn" onClick={handleNext}>
                            Next Floor Call
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}

export default FloorRulingLab;
