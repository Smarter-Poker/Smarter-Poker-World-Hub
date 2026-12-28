import { labBestKey } from '../../../../lib/academy/learnerPractice.mjs';
import { getAuthUser } from '../../../../lib/authUtils';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
    MessageSquare,
    BookOpen,
    CheckCircle2,
    XCircle,
    ChevronRight,
    RotateCcw,
    Award,
    Trophy,
    Flame,
    Sparkles,
    Volume2,
    VolumeX,
    Zap,
} from 'lucide-react';
import Card from '../../Card';
import { trainingSounds } from '../../../../utils/trainingSounds';
import { useHaptics } from '../../../../hooks/useHaptics';
import { ACADEMY_LINGO } from '../../../../content/academy/lingo';
import { reportAcademyLabRun } from './reportAcademyLabRun';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { useClubArenaTableTheme } from '../../../../lib/academy/useClubArenaTableTheme';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../../lib/academy/academyPrefs';

/**
 * LingoDecoderLab - Lab 4: Poker Lingo Decoder & Hand Notation Builder
 * Mode A ("Decode the Table Talk"): 8 realistic live/online poker sentences with
 *   interactive phrase decoding.
 * Mode B ("Shorthand Notation Builder"): Shows 2 real visual cards via Card.tsx
 *   and lets learners build the exact shorthand (e.g. KQs, AJo, 88, T9s).
 */

const LINGO_SCENARIOS = [
    {
        id: 'co-3bet-rainbow',
        sentence:
            'The CO opens to 3 BB, BTN 3-bets with AQs, BB cold-calls and CO folds. The flop is a dry K-high rainbow flop.',
        questions: [
            {
                token: 'BTN 3-bets',
                prompt: 'What does "BTN 3-bets" mean here?',
                options: [
                    'The Button re-raises the Cutoff\'s opening raise',
                    'The Button bets 3 Chips on the flop',
                    'Three players call the blinds',
                    'The Button goes all-in preflop',
                ],
                answer: 'The Button re-raises the Cutoff\'s opening raise',
                explanation:
                    'Blinds count as the 1st bet, the opening raise is the 2-bet, and the first re-raise preflop is called a "3-bet."',
            },
            {
                token: 'rainbow flop',
                prompt: 'What does a "dry K-high rainbow flop" look like?',
                options: [
                    'Three different suits with few immediate draws (e.g., K♠ 7♦ 2♣)',
                    'All three flop cards are the same suit',
                    'Three connected middle cards like 9-8-7',
                    'A flop with two Kings on the board',
                ],
                answer: 'Three different suits with few immediate draws (e.g., K♠ 7♦ 2♣)',
                explanation:
                    'A rainbow flop has three suits. In Hold’em you can still make a backdoor flush if both remaining cards help. A dry flop offers few immediate draws.',
            },
        ],
    },
    {
        id: 'flat-oesd-cbet',
        sentence:
            'Hero flats in position with 98s, flops an OESD + backdoor flush draw, and calls a half-pot c-bet.',
        questions: [
            {
                token: 'OESD',
                prompt: 'What is an "OESD"?',
                options: [
                    'Open-Ended Straight Draw (8 outs to complete a straight on either end)',
                    'Overpair Edge Shove Decision',
                    'One-Card Easy Showdown Draw',
                    'Out-of-Position Early Street Defense',
                ],
                answer: 'Open-Ended Straight Draw (8 outs to complete a straight on either end)',
                explanation:
                    'Holding 9-8 on a 7-6-2 flop gives you an Open-Ended Straight Draw: any Ten (4 cards) OR any Five (4 cards) completes your straight - 8 total outs.',
            },
            {
                token: 'c-bet',
                prompt: 'What is a "c-bet" (continuation bet)?',
                options: [
                    'A flop bet made by the player who was the preflop aggressor',
                    'A mandatory chip bet from the Cutoff',
                    'Calling a bet on two consecutive streets',
                    'Checking to conceal a strong hand',
                ],
                answer: 'A flop bet made by the player who was the preflop aggressor',
                explanation:
                    'A continuation bet ("c-bet") continues the aggression from preflop by betting the flop first.',
            },
        ],
    },
    {
        id: 'shove-iso-flip',
        sentence:
            'The short stack shoves 14 BB from UTG, MP isolates, everyone else folds - classic flip: AKo vs QQ.',
        questions: [
            {
                token: 'MP isolates',
                prompt: 'Why does Middle Position "isolate"?',
                options: [
                    'Re-raises to knock out other players and play heads-up against the short stack',
                    'Folds early to sit out the next orbit',
                    'Calls silently hoping five other players join',
                    'Splits the pot before the flop is dealt',
                ],
                answer: 'Re-raises to knock out other players and play heads-up against the short stack',
                explanation:
                    'Isolating ("iso-raising") aims to get the remaining players to fold so you battle one targeted opponent heads-up instead of multiway.',
            },
            {
                token: 'classic flip',
                prompt: 'Why is AKo vs QQ called a "flip"?',
                options: [
                    'The hands have fairly close chances of winning (like a coin flip) before the board runs out',
                    'The dealer accidentally flipped a card face-up',
                    'One player flips their stack upside down',
                    'AKo is a 90% favorite over pocket Queens',
                ],
                answer: 'The hands have fairly close chances of winning (like a coin flip) before the board runs out',
                explanation:
                    'A-K offsuit against pocket queens is roughly 43% versus 57% - close to a 50/50 "coin flip" or "race."',
            },
        ],
    },
    {
        id: 'limp-wet-twotone',
        sentence:
            'Villain limps from EP, Hero bumps it to 5x, wet JT9 two-tone board hits the caller\'s range.',
        questions: [
            {
                token: 'limps',
                prompt: 'What does it mean when Villain "limps"?',
                options: [
                    'Just calls the 1 Big Blind preflop instead of raising',
                    'Raises to 5x the Big Blind',
                    'Checks the flop with a weak hand',
                    'Goes all-in with a short stack',
                ],
                answer: 'Just calls the 1 Big Blind preflop instead of raising',
                explanation:
                    'Limping means merely calling the Big Blind preflop. Strong players generally prefer open-raising rather than open-limping.',
            },
            {
                token: 'two-tone board',
                prompt: 'What does a "two-tone" flop mean?',
                options: [
                    'Two flop cards share the same suit (creating a live flush draw)',
                    'All three flop cards are red',
                    'The flop has two cards of the exact same rank',
                    'Only two players see the flop',
                ],
                answer: 'Two flop cards share the same suit (creating a live flush draw)',
                explanation:
                    'Two-tone = 2 cards of one suit + 1 card of another suit (e.g., J♠ T♠ 9♦), making flush draws possible right away.',
            },
        ],
    },
    {
        id: 'nut-blocker-barrel',
        sentence:
            'Hero bets the K♠ 8♦ 3♠ flop. The turn is 6♠. Holding the nut flush blocker with a red kicker, Hero fires a barrel for 75% of the pot.',
        questions: [
            {
                token: 'nut flush blocker',
                prompt: 'Which card is the "nut flush blocker" on K♠ 8♦ 3♠ 6♠?',
                options: [
                    'The Ace of Spades (which prevents anyone else from holding the Ace-high Nut Flush)',
                    'Any low spade like the 2♠',
                    'Two red Aces in the hole',
                    'The King of Hearts',
                ],
                answer: 'The Ace of Spades (which prevents anyone else from holding the Ace-high Nut Flush)',
                explanation:
                    'A♠ blocks the highest possible flush. With three board spades and only one in hand, Hero still needs another spade to make a flush.',
            },
            {
                token: 'fires a barrel',
                prompt: 'What does "firing a barrel" mean?',
                options: [
                    'Betting aggressively on a later street (Turn = 2nd barrel, River = 3rd barrel)',
                    'Checking three streets in a row',
                    'Adding extra buy-in chips to your stack',
                    'Showing one hole card after folding',
                ],
                answer: 'Betting aggressively on a later street (Turn = 2nd barrel, River = 3rd barrel)',
                explanation:
                    'Continuing to bet across consecutive streets is called "firing barrels" (double barrel on Turn, triple barrel on River).',
            },
        ],
    },
    {
        id: 'set-slowplay-jam',
        sentence:
            'Hero flops bottom set with 4♠ 4♥ on K♦ 9♣ 4♦, slow-plays by checking back, then jams for value on the river.',
        questions: [
            {
                token: 'bottom set',
                prompt: 'How is a "set" different from "trips"?',
                options: [
                    'A set uses a pocket pair + 1 board card; trips uses 1 hole card + a pair on the board',
                    'A set is Four of a Kind; trips is Three of a Kind',
                    'A set is always made on the river; trips on the flop',
                    'They are identical terms with no difference',
                ],
                answer: 'A set uses a pocket pair + 1 board card; trips uses 1 hole card + a pair on the board',
                explanation:
                    'Holding 4♠ 4♥ on a K-9-4 flop is a disguised "bottom set." Sets are far harder for opponents to spot than trips!',
            },
            {
                token: 'jams for value',
                prompt: 'What does "jams for value" mean?',
                options: [
                    'Moves all-in with a strong hand hoping to get called by worse hands',
                    'Moves all-in with zero equity hoping to force a fold',
                    'Min-bets 2 Chips to see a cheap showdown',
                    'Folds a strong hand face-up',
                ],
                answer: 'Moves all-in with a strong hand hoping to get called by worse hands',
                explanation:
                    '"Jamming" = shoving all-in. Doing it "for value" means you expect worse hands to call you.',
            },
        ],
    },
    {
        id: 'complete-monotone-donk',
        sentence:
            'The button raises and the big blind calls. On a monotone flop the big blind checks, the button bets and the big blind calls. The big blind leads the turn with a donk bet.',
        questions: [
            {
                token: 'monotone flop',
                prompt: 'What is a "monotone" flop?',
                options: [
                    'All three flop cards are the exact same suit (e.g., Q♥ 8♥ 3♥)',
                    'All three flop cards are face cards',
                    'A flop with three different suits',
                    'A flop that contains a pair',
                ],
                answer: 'All three flop cards are the exact same suit (e.g., Q♥ 8♥ 3♥)',
                explanation:
                    'Mono = one. A monotone flop has all three cards in one suit, meaning made flushes are already possible on the flop!',
            },
            {
                token: 'donk bet',
                prompt: 'What is a "donk bet" (or lead)?',
                options: [
                    'An out-of-position player betting INTO the previous street\'s aggressor instead of checking',
                    'Folding the winning hand by mistake',
                    'Betting less than one Big Blind',
                    'Raising from the Button',
                ],
                answer: 'An out-of-position player betting INTO the previous street\'s aggressor instead of checking',
                explanation:
                    'Normally the caller checks to the previous aggressor. Leading out first from out of position is nicknamed a "donk bet."',
            },
        ],
    },
    {
        id: 'deep-minclick-semibluff',
        sentence:
            'The table is 200 BB deep; Hero defends BB vs BTN min-click, check-raises the flop as a semi-bluff.',
        questions: [
            {
                token: 'min-click',
                prompt: 'What is a "min-click" (min-raise)?',
                options: [
                    'Raising to the smallest legal raise amount (e.g., 2 BB in an unopened pot)',
                    'Folding immediately with one mouse click',
                    'Calling an all-in with pocket Deuces',
                    'Checking back on the river',
                ],
                answer: 'Raising to the smallest legal raise amount (e.g., 2 BB in an unopened pot)',
                explanation:
                    'A "min-click" is a minimum legal raise (such as opening to 2x the Big Blind).',
            },
            {
                token: 'semi-bluff',
                prompt: 'What makes a bet or raise a "semi-bluff"?',
                options: [
                    'Betting a drawing hand that can win NOW via a fold OR improve to the best hand later',
                    'Betting half of your chip stack blindly',
                    'Bluffing with zero outs on the river',
                    'Checking behind with a flush draw',
                ],
                answer: 'Betting a drawing hand that can win NOW via a fold OR improve to the best hand later',
                explanation:
                    'A semi-bluff (like check-raising a flush or straight draw on the flop) has two ways to win: fold equity now, or hitting your outs on the turn/river!',
            },
        ],
    },
];

const NOTATION_HANDS = [
    { cards: ['Ks', 'Qs'], target: 'KQs', ruleTip: 'Higher rank first (K before Q), same suit -> "s" (suited).' },
    { cards: ['Ah', 'Jc'], target: 'AJo', ruleTip: 'Ace first, Jack second, different suits -> "o" (offsuit).' },
    { cards: ['8d', '8c'], target: '88', ruleTip: 'Pocket pairs NEVER take "s" or "o" - you cannot hold two identical suited 8s!' },
    { cards: ['9d', 'Td'], target: 'T9s', ruleTip: 'Always write Ten as "T" (never "10") and place the higher rank first: T9s.' },
    { cards: ['5c', 'Ac'], target: 'A5s', ruleTip: 'Even if the 5 appears on the left, notation always puts the higher card first: A5s.' },
    { cards: ['Ts', 'Qh'], target: 'QTo', ruleTip: 'Queen outranks Ten ("T"), mixed suits -> QTo.' },
    { cards: ['Js', 'Jh'], target: 'JJ', ruleTip: 'Pocket Jacks are written simply as "JJ" - no suit suffix.' },
    { cards: ['6d', '7c'], target: '76o', ruleTip: 'Higher rank first (7 before 6), different suits -> 76o.' },
    { cards: ['2d', 'Kd'], target: 'K2s', ruleTip: 'King first, 2 second, both diamonds -> K2s.' },
    { cards: ['As', 'Ks'], target: 'AKs', ruleTip: 'Big Slick suited! Ace first, King second, both spades -> AKs.' },
    { cards: ['Tc', 'Td'], target: 'TT', ruleTip: 'Pocket Tens use "T" twice with no suffix -> TT.' },
    { cards: ['4c', '9s'], target: '94o', ruleTip: 'Higher rank first (9 before 4), mixed suits -> 94o.' },
];

const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const COMPLETE_TARGET = 5;
const BLITZ_MIN_PERSIST = 5;
const PERSONAL_BEST_STORAGE_KEY = 'sp_academy_lingo_decoder_best_streak';

function shuffleItems(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function dealLingoBlitzQuestion(recentSlugs = []) {
    const recentSet = new Set(recentSlugs);
    const eligible = ACADEMY_LINGO.filter((entry) => !recentSet.has(entry.slug));
    const pool = eligible.length > 0 ? eligible : ACADEMY_LINGO;
    const target = pool[Math.floor(Math.random() * pool.length)];

    const sameCategory = shuffleItems(
        ACADEMY_LINGO.filter(
            (entry) =>
                entry.slug !== target.slug &&
                entry.category === target.category &&
                entry.shortDef !== target.shortDef
        )
    );
    const otherCategory = shuffleItems(
        ACADEMY_LINGO.filter(
            (entry) =>
                entry.slug !== target.slug &&
                entry.category !== target.category &&
                entry.shortDef !== target.shortDef
        )
    );

    const distractors = [];
    const seenDefs = new Set([target.shortDef]);
    for (const candidate of [...sameCategory.slice(0, 2), ...otherCategory, ...sameCategory.slice(2)]) {
        if (!seenDefs.has(candidate.shortDef)) {
            seenDefs.add(candidate.shortDef);
            distractors.push(candidate.shortDef);
        }
        if (distractors.length === 3) break;
    }

    return {
        slug: target.slug,
        term: target.term,
        category: target.category,
        answer: target.shortDef,
        example: target.example,
        options: shuffleItems([target.shortDef, ...distractors]),
    };
}

export function LingoDecoderLab({ onComplete, soundEnabled = true, scoreOwner = null }) {
    const haptic = useHaptics();
    const arenaTheme = useClubArenaTableTheme();
    const [prefs] = useAcademyPrefs();
    const [mode, setMode] = useState('lingo'); // 'lingo' | 'notation' | 'blitz'
    const [localSound, setLocalSound] = useState(soundEnabled);
    const [mastered, setMastered] = useState(0);
    const [curatedAnswered, setCuratedAnswered] = useState(0);
    const [streak, setStreak] = useState(0);
    const [bestStreak, setBestStreak] = useState(0);
    const [completedBanner, setCompletedBanner] = useState(false);
    const completedRef = useRef(false);
    const curatedPersistedRef = useRef(false);
    const runStartRef = useRef(Date.now());

    // Mode A: Lingo Decoder state
    const [scenarioIdx, setScenarioIdx] = useState(0);
    const [questionIdx, setQuestionIdx] = useState(0);
    const [lingoChoice, setLingoChoice] = useState(null);

    // Mode B: Notation Builder state
    const [handIdx, setHandIdx] = useState(0);
    const [firstRank, setFirstRank] = useState('');
    const [secondRank, setSecondRank] = useState('');
    const [suffix, setSuffix] = useState(''); // 's' | 'o' | 'none'
    const [notationSubmitted, setNotationSubmitted] = useState(false);

    // Mode C: Endless 120-Term Blitz state
    const recentSlugsRef = useRef([]);
    const [blitzRound, setBlitzRound] = useState(1);
    const [blitzQuestion, setBlitzQuestion] = useState(() => {
        const first = dealLingoBlitzQuestion([]);
        recentSlugsRef.current = [first.slug];
        return first;
    });
    const [blitzChoice, setBlitzChoice] = useState(null);
    const [blitzScore, setBlitzScore] = useState(0);
    const [blitzAnswered, setBlitzAnswered] = useState(0);
    const [blitzStreak, setBlitzStreak] = useState(0);
    const [blitzBestStreak, setBlitzBestStreak] = useState(0);
    const [personalBestStreak, setPersonalBestStreak] = useState(0);
    const lastPersistedBlitzRef = useRef(0);

    useEffect(() => {
        setLocalSound(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const saved = Number(localStorage.getItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner)) || 0);
            if (Number.isFinite(saved) && saved > 0) {
                setPersonalBestStreak(saved);
            }
        } catch (_) {
            // ignore storage errors
        }
    }, []);

    const persistLabRun = useCallback((mode, correctCount, totalCount, bestStreak, completed = false) => {
        const durationSec = Math.max(0, Math.round((Date.now() - runStartRef.current) / 1000));
        return reportAcademyLabRun(onComplete, {
            labId: 'lingo-decoder', mode, correctCount, totalCount, bestStreak, durationSec, completed,
        });
    }, [onComplete]);
    const flushPendingBlitzRun = useCallback(
        (curScore, curAnswered, curBest) => {
            if (curAnswered >= BLITZ_MIN_PERSIST && curAnswered !== lastPersistedBlitzRef.current) {
                lastPersistedBlitzRef.current = curAnswered;
                persistLabRun('endless_120_term_blitz', curScore, curAnswered, curBest);
            }
        },
        [persistLabRun]
    );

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

    const recordCuratedOutcome = useCallback(
        (ok, sourceMode) => {
            const nextAnswered = curatedAnswered + 1;
            const nextMastered = ok ? mastered + 1 : mastered;
            const nextStreak = ok ? streak + 1 : 0;
            const nextBest = Math.max(bestStreak, nextStreak);
            setCuratedAnswered(nextAnswered);
            if (ok) {
                setMastered(nextMastered);
            }
            setStreak(nextStreak);
            setBestStreak(nextBest);

            if (nextMastered >= COMPLETE_TARGET && !completedRef.current) {
                completedRef.current = true;
                setCompletedBanner(true);
                playSfx('mastery');
                if (!curatedPersistedRef.current) {
                    curatedPersistedRef.current = true;
                    persistLabRun(`curated_${sourceMode}`, nextMastered, nextAnswered, nextBest, true);
                }
            }
        },
        [bestStreak, curatedAnswered, mastered, onComplete, persistLabRun, playSfx, streak]
    );

    const handleModeSwitch = (nextMode) => {
        if (nextMode === mode) return;
        haptic('light');
        if (mode === 'blitz') {
            flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
        }
        setMode(nextMode);
        runStartRef.current = Date.now();
    };

    // --- Mode A handlers ---
    const scenario = LINGO_SCENARIOS[scenarioIdx % LINGO_SCENARIOS.length];
    const currentQ = scenario.questions[questionIdx];

    const handleLingoPick = (opt) => {
        if (lingoChoice !== null) return;
        setLingoChoice(opt);
        const ok = opt === currentQ.answer;
        if (ok) {
            haptic('success');
            playSfx('correct');
        } else {
            haptic('medium');
            playSfx('incorrect');
        }
        recordCuratedOutcome(ok, 'lingo');
    };

    const handleNextLingo = () => {
        haptic('light');
        playSfx('questionLoad');
        setLingoChoice(null);
        if (questionIdx + 1 < scenario.questions.length) {
            setQuestionIdx(questionIdx + 1);
        } else {
            setQuestionIdx(0);
            setScenarioIdx((i) => (i + 1) % LINGO_SCENARIOS.length);
        }
    };

    // --- Mode B handlers ---
    const currentHand = NOTATION_HANDS[handIdx % NOTATION_HANDS.length];
    const builtNotation = `${firstRank}${secondRank}${suffix === 'none' ? '' : suffix}`;

    const handleRankTap = (r) => {
        if (notationSubmitted) return;
        haptic('light');
        if (!firstRank) {
            setFirstRank(r);
        } else if (!secondRank) {
            setSecondRank(r);
            if (r === firstRank) {
                setSuffix('none');
            }
        } else {
            // Restart rank selection smoothly
            setFirstRank(r);
            setSecondRank('');
            setSuffix('');
        }
    };

    const handleClearBuilder = () => {
        if (notationSubmitted) return;
        haptic('light');
        setFirstRank('');
        setSecondRank('');
        setSuffix('');
    };

    const handleCheckNotation = () => {
        if (!firstRank || !secondRank || !suffix || notationSubmitted) return;
        setNotationSubmitted(true);
        const ok = builtNotation === currentHand.target;
        if (ok) {
            haptic('success');
            playSfx('correct');
        } else {
            haptic('medium');
            playSfx('incorrect');
        }
        recordCuratedOutcome(ok, 'notation');
    };

    const handleNextHand = () => {
        haptic('light');
        playSfx('deal');
        setFirstRank('');
        setSecondRank('');
        setSuffix('');
        setNotationSubmitted(false);
        setHandIdx((i) => (i + 1) % NOTATION_HANDS.length);
    };

    // --- Mode C handlers (Endless 120-Term Blitz) ---
    const handleBlitzPick = (opt) => {
        if (blitzChoice !== null) return;
        setBlitzChoice(opt);
        const ok = opt === blitzQuestion.answer;
        const nextAnswered = blitzAnswered + 1;
        const nextScore = ok ? blitzScore + 1 : blitzScore;
        setBlitzAnswered(nextAnswered);
        setBlitzScore(nextScore);

        let nextBest = blitzBestStreak;
        if (ok) {
            const nextStreak = blitzStreak + 1;
            setBlitzStreak(nextStreak);
            nextBest = Math.max(blitzBestStreak, nextStreak);
            setBlitzBestStreak(nextBest);
            if (nextBest > personalBestStreak) {
                setPersonalBestStreak(nextBest);
                try {
                    if ((getAuthUser()?.id || null) === scoreOwner) {
                      localStorage.setItem(labBestKey(PERSONAL_BEST_STORAGE_KEY, scoreOwner), String(nextBest));
                    }
                } catch (_) {
                    // ignore
                }
            }
            haptic('success');
            playSfx(nextStreak >= 3 ? 'streak' : 'correct');
        } else {
            setBlitzStreak(0);
            haptic('medium');
            playSfx('incorrect');
        }

        const masteredNow = nextScore >= COMPLETE_TARGET && !completedRef.current;
        if (masteredNow || (nextAnswered >= BLITZ_MIN_PERSIST && nextAnswered % 5 === 0)) {
            lastPersistedBlitzRef.current = nextAnswered;
            persistLabRun('endless_120_term_blitz', nextScore, nextAnswered, nextBest, masteredNow);
        }

        if (masteredNow) {
            completedRef.current = true;
            setCompletedBanner(true);
            playSfx('mastery');

        }
    };

    const handleNextBlitz = () => {
        haptic('light');
        playSfx('questionLoad');
        const nextQ = dealLingoBlitzQuestion(recentSlugsRef.current);
        recentSlugsRef.current = [...recentSlugsRef.current.slice(-11), nextQ.slug];
        setBlitzRound((r) => r + 1);
        setBlitzChoice(null);
        setBlitzQuestion(nextQ);
    };

    const handleResetBlitz = () => {
        haptic('light');
        flushPendingBlitzRun(blitzScore, blitzAnswered, blitzBestStreak);
        const nextQ = dealLingoBlitzQuestion([]);
        recentSlugsRef.current = [nextQ.slug];
        setBlitzRound(1);
        setBlitzChoice(null);
        setBlitzScore(0);
        setBlitzAnswered(0);
        setBlitzStreak(0);
        setBlitzBestStreak(0);
        lastPersistedBlitzRef.current = 0;
        runStartRef.current = Date.now();
        setBlitzQuestion(nextQ);
    };

    const blitzAccuracy = blitzAnswered > 0 ? Math.round((blitzScore / blitzAnswered) * 100) : 0;

    const keyHandlerRef = useRef(null);
    keyHandlerRef.current = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (
            e.target &&
            (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)
        ) {
            return;
        }
        const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3 };

        if (mode === 'lingo') {
            if (lingoChoice === null) {
                if (e.key in idxMap && currentQ.options[idxMap[e.key]] !== undefined) {
                    e.preventDefault();
                    handleLingoPick(currentQ.options[idxMap[e.key]]);
                }
            } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
                e.preventDefault();
                handleNextLingo();
            }
            return;
        }

        if (mode === 'blitz') {
            if (blitzChoice === null) {
                if (e.key in idxMap && blitzQuestion.options[idxMap[e.key]] !== undefined) {
                    e.preventDefault();
                    handleBlitzPick(blitzQuestion.options[idxMap[e.key]]);
                }
            } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
                e.preventDefault();
                handleNextBlitz();
            }
            return;
        }

        if (mode === 'notation') {
            if (notationSubmitted && (e.key === 'Enter' || e.key === 'ArrowRight')) {
                e.preventDefault();
                handleNextHand();
            } else if (!notationSubmitted && e.key === 'Enter' && firstRank && secondRank && suffix) {
                e.preventDefault();
                handleCheckNotation();
            }
        }
    };

    useEffect(() => {
        const onKeyDown = (e) => keyHandlerRef.current?.(e);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const renderHighlightedSentence = () => {
        const token = currentQ.token;
        const idx = scenario.sentence.toLowerCase().indexOf(token.toLowerCase());
        if (idx === -1) return scenario.sentence;
        const before = scenario.sentence.slice(0, idx);
        const match = scenario.sentence.slice(idx, idx + token.length);
        const after = scenario.sentence.slice(idx + token.length);
        return (
            <>
                {before}
                <mark
                    style={{
                        background: 'rgba(0, 212, 255, 0.22)',
                        color: '#67E8F9',
                        border: '1px solid rgba(0, 212, 255, 0.5)',
                        borderRadius: 6,
                        padding: '1px 6px',
                        fontWeight: 800,
                    }}
                >
                    {match}
                </mark>
                {after}
            </>
        );
    };

    return (
        <section className="ld-lab" aria-label="Poker Lingo Decoder and Notation Builder">
            <style dangerouslySetInnerHTML={{ __html: `
                .ld-lab {
                    box-sizing: border-box;
                    width: 100%;
                    max-width: 100%;
                    overflow-x: hidden;
                    background: var(--sp-bg, #0B1220);
                    color: var(--sp-text-primary, #F8FAFC);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 16px;
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                .ld-lab *, .ld-lab *::before, .ld-lab *::after {
                    box-sizing: border-box;
                }
                .ld-lab button:focus-visible {
                    outline: 3px solid var(--sp-accent-cyan, #00D4FF);
                    outline-offset: 2px;
                }
                .ld-header {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    margin-bottom: 14px;
                }
                .ld-title-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .ld-icon-box {
                    width: 40px;
                    height: 40px;
                    border-radius: 8px;
                    background: rgba(0, 212, 255, 0.14);
                    border: 1px solid rgba(0, 212, 255, 0.35);
                    color: #00D4FF;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }
                .ld-title {
                    margin: 0;
                    font-size: 1.05rem;
                    font-weight: 700;
                }
                .ld-subtitle {
                    margin: 2px 0 0;
                    font-size: var(--academy-copy, 1.125rem);
                    color: var(--sp-text-tertiary, #94A3B8);
                }
                .ld-stat-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 6px 10px;
                    border-radius: 6px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                    color: #CBD5E1;
                }
                .ld-icon-btn {
                    min-width: 44px;
                    min-height: 44px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #CBD5E1;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }
                .ld-tabs {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 8px;
                    margin-bottom: 14px;
                }
                @media (max-width: 600px) {
                    .ld-tabs {
                        grid-template-columns: 1fr;
                    }
                }
                .ld-tab-btn {
                    min-height: 46px;
                    padding: 10px 12px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #CBD5E1;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    gap: 7px;
                }
                .ld-tab-btn[aria-selected="true"] {
                    background: rgba(0, 212, 255, 0.16);
                    border-color: #00D4FF;
                    color: #00D4FF;
                }
                .ld-complete-banner {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 10px 14px;
                    margin-bottom: 14px;
                    border-radius: 8px;
                    background: rgba(74, 222, 128, 0.12);
                    border: 1px solid rgba(74, 222, 128, 0.4);
                    color: #4ADE80;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 600;
                }
                .ld-quote-box {
                    background: linear-gradient(135deg, #111A2E 0%, #152238 100%);
                    border: 1px solid rgba(0, 212, 255, 0.3);
                    border-radius: 8px;
                    padding: 16px;
                    margin-bottom: 14px;
                }
                .ld-quote-text {
                    margin: 8px 0 0;
                    font-size: 1rem;
                    line-height: 1.65;
                    color: #F8FAFC;
                    font-weight: 500;
                }
                .ld-options-col {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    margin-top: 10px;
                }
                .ld-opt-btn {
                    min-height: 48px;
                    padding: 12px 14px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F8FAFC;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 600;
                    text-align: left;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    transition: all 0.14s ease;
                }
                .ld-opt-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: var(--sp-surface-2, #18233C);
                }
                .ld-opt-btn.correct {
                    border-color: #4ADE80;
                    background: rgba(74, 222, 128, 0.14);
                    color: #4ADE80;
                }
                .ld-opt-btn.wrong {
                    border-color: #F87171;
                    background: rgba(248, 113, 113, 0.14);
                    color: #FCA5A5;
                }
                .ld-feedback {
                    margin-top: 12px;
                    background: var(--sp-surface-1, #111A2E);
                    border: 1px solid var(--sp-border, #283654);
                    border-radius: 8px;
                    padding: 12px 14px;
                    font-size: var(--academy-copy, 1.125rem);
                    line-height: 1.5;
                    color: #CBD5E1;
                }
                .ld-example-box {
                    margin-top: 10px;
                    padding: 10px 12px;
                    border-radius: 6px;
                    background: rgba(0, 212, 255, 0.08);
                    border: 1px solid rgba(0, 212, 255, 0.3);
                    color: #BAE6FD;
                    font-size: var(--academy-copy, 1.125rem);
                    line-height: 1.5;
                }
                .ld-next-btn {
                    min-height: 46px;
                    padding: 10px 18px;
                    border-radius: 8px;
                    border: none;
                    background: linear-gradient(135deg, #00D4FF 0%, #3B82F6 100%);
                    color: #040D18;
                    font-size: var(--academy-copy, 1.125rem);
                    font-weight: 800;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .ld-next-btn:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }
                .ld-builder-stage {
                    background: radial-gradient(ellipse at center, #132A2E 0%, #0D1928 75%, #06101F 100%);
                    border: 1px solid rgba(0, 212, 255, 0.28);
                    border-radius: 8px;
                    padding: 16px;
                    text-align: center;
                    margin-bottom: 14px;
                }
                .ld-preview-pill {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 120px;
                    min-height: 48px;
                    padding: 8px 20px;
                    margin-top: 14px;
                    border-radius: 8px;
                    background: #0B1220;
                    border: 2px solid #00D4FF;
                    font-size: 1.4rem;
                    font-weight: 800;
                    letter-spacing: 0.08em;
                    color: #22D3EE;
                }
                .ld-rank-grid {
                    display: grid;
                    grid-template-columns: repeat(13, 1fr);
                    gap: 6px;
                    margin-bottom: 12px;
                }
                @media (max-width: 600px) {
                    .ld-rank-grid {
                        grid-template-columns: repeat(7, 1fr);
                    }
                }
                .ld-key-btn {
                    min-height: 44px;
                    border-radius: 8px;
                    border: 1px solid var(--sp-border, #283654);
                    background: var(--sp-surface-1, #111A2E);
                    color: #F8FAFC;
                    font-size: var(--academy-detail, 1rem);
                    font-weight: 800;
                    cursor: pointer;
                }
                .ld-key-btn:hover:not(:disabled) {
                    border-color: #00D4FF;
                    background: var(--sp-surface-2, #18233C);
                }
                .ld-key-btn.active {
                    border-color: #00D4FF;
                    background: rgba(0, 212, 255, 0.18);
                    color: #22D3EE;
                }
                .ld-suffix-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 8px;
                    margin-bottom: 12px;
                }
                @media (prefers-reduced-motion: reduce) {
                    .ld-lab *, .ld-lab *::before, .ld-lab *::after {
                        transition: none !important;
                        animation: none !important;
                    }
                }
            ` }} />

            <div className="ld-header">
                <div className="ld-title-row">
                    <div className="ld-icon-box" aria-hidden="true">
                        <MessageSquare size={20} />
                    </div>
                    <div>
                        <h3 className="ld-title">Poker Lingo Decoder &amp; Notation Builder</h3>
                        <p className="ld-subtitle">
                            Translate Real Poker Table Talk, Build Shorthand Notation, And Drill All {ACADEMY_LINGO.length} Terms.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    {mode === 'blitz' ? (
                        <>
                            <span className="ld-stat-pill">
                                <Trophy size={14} color="#38BDF8" />
                                {blitzScore}/{blitzAnswered} ({blitzAccuracy}%)
                            </span>
                            <span className="ld-stat-pill">
                                <Flame size={14} color="#60A5FA" />
                                {blitzStreak}
                            </span>
                            <span className="ld-stat-pill">
                                <Award size={14} color="#4ADE80" />
                                {scoreOwner ? 'Personal Best' : 'Device Best'} {personalBestStreak}
                            </span>
                        </>
                    ) : (
                        <>
                            <span className="ld-stat-pill">
                                <Trophy size={14} color="#38BDF8" />
                                Mastered {mastered}/{COMPLETE_TARGET}
                            </span>
                            <span className="ld-stat-pill">
                                <Flame size={14} color="#60A5FA" />
                                {streak}
                            </span>
                        </>
                    )}
                    <button
                        type="button"
                        className="ld-icon-btn"
                        onClick={() => setLocalSound((s) => !s)}
                        aria-label={localSound ? 'Mute sound' : 'Unmute sound'}
                    >
                        {localSound ? <Volume2 size={17} /> : <VolumeX size={17} />}
                    </button>
                </div>
            </div>

            {completedBanner && (
                <div className="ld-complete-banner" role="status">
                    <Award size={18} />
                    Fluent In Poker Lingo! You Mastered {countLabel(Math.max(mastered, blitzScore), 'Round')} - Keep Practicing Across All Modes.
                </div>
            )}

            <div className="ld-tabs" role="tablist" aria-label="Lingo lab modes">
                <button
                    type="button"
                    role="tab"
                    className="ld-tab-btn"
                    aria-selected={mode === 'lingo'}
                    onClick={() => handleModeSwitch('lingo')}
                >
                    <MessageSquare size={16} />
                    Decode Table Talk (8)
                </button>
                <button
                    type="button"
                    role="tab"
                    className="ld-tab-btn"
                    aria-selected={mode === 'notation'}
                    onClick={() => handleModeSwitch('notation')}
                >
                    <BookOpen size={16} />
                    Notation Builder (12)
                </button>
                <button
                    type="button"
                    role="tab"
                    className="ld-tab-btn"
                    aria-selected={mode === 'blitz'}
                    onClick={() => handleModeSwitch('blitz')}
                >
                    <Zap size={16} />
                    Endless {ACADEMY_LINGO.length}-Term Blitz
                </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <span
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: '#06101F',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        color: '#94A3B8',
                        fontSize: 'var(--academy-detail, 1rem)',
                        fontWeight: 700,
                    }}
                >
                    {mode === 'notation'
                        ? 'Keys: Enter Check / Right Arrow Next Hand'
                        : 'Keys: 1-4 Pick Option · Enter / Right Arrow Next'}
                </span>
            </div>

            {mode === 'lingo' && (
                <div>
                    <div className="ld-quote-box">
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: '#00D4FF',
                                textTransform: 'uppercase',
                                letterSpacing: '0.05em',
                            }}
                        >
                            <span>
                                Scenario {(scenarioIdx % LINGO_SCENARIOS.length) + 1} Of{' '}
                                {LINGO_SCENARIOS.length}
                            </span>
                            <span>
                                Term {questionIdx + 1} Of {scenario.questions.length}
                            </span>
                        </div>
                        <p className="ld-quote-text">&ldquo;{renderHighlightedSentence()}&rdquo;</p>
                    </div>

                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#F8FAFC' }}>
                        {currentQ.prompt}
                    </div>

                    <div className="ld-options-col" role="group" aria-label="Meaning options">
                        {currentQ.options.map((opt) => {
                            let cls = '';
                            if (lingoChoice !== null) {
                                if (opt === currentQ.answer) cls = 'correct';
                                else if (opt === lingoChoice) cls = 'wrong';
                            }
                            return (
                                <button
                                    key={opt}
                                    type="button"
                                    className={`ld-opt-btn ${cls}`}
                                    disabled={lingoChoice !== null}
                                    onClick={() => handleLingoPick(opt)}
                                >
                                    {lingoChoice !== null && opt === currentQ.answer && (
                                        <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                                    )}
                                    {lingoChoice !== null &&
                                        opt === lingoChoice &&
                                        opt !== currentQ.answer && (
                                            <XCircle size={17} style={{ flexShrink: 0 }} />
                                        )}
                                    <span>{opt}</span>
                                </button>
                            );
                        })}
                    </div>

                    {lingoChoice !== null && (
                        <div
                            className="ld-feedback"
                            style={{
                                borderColor:
                                    lingoChoice === currentQ.answer
                                        ? 'rgba(74, 222, 128, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color: lingoChoice === currentQ.answer ? '#4ADE80' : '#F87171',
                                    marginBottom: 4,
                                }}
                            >
                                {lingoChoice === currentQ.answer
                                    ? 'Decoded Correctly!'
                                    : `Correct Meaning: ${currentQ.answer}`}
                            </div>
                            <div>{currentQ.explanation}</div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                                <button type="button" className="ld-next-btn" onClick={handleNextLingo}>
                                    Next Term
                                    <ChevronRight size={17} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {mode === 'notation' && (
                <div>
                    <div
                        className="ld-builder-stage"
                        style={{
                            background:
                                arenaTheme?.feltLayers ||
                                'radial-gradient(ellipse at center, #132A2E 0%, #0D1928 75%, #06101F 100%)',
                        }}
                    >
                        <div
                            style={{
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: '#E2E8F0',
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                marginBottom: 10,
                            }}
                        >
                            Hand {(handIdx % NOTATION_HANDS.length) + 1} Of {NOTATION_HANDS.length} - Build
                            The Exact Shorthand Notation
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                            {currentHand.cards.map((code) => (
                                <Card
                                    key={code}
                                    rank={code[0]}
                                    suit={code[1]}
                                    size="large"
                                    animate="none"
                                    fourColorDeck={prefs.fourColorDeck}
                                    colorBlind={Boolean(prefs.colorBlindDeck)}
                                    deckStyle={resolveAcademyDeckStyle(prefs)}
                                    cardBackUrl={arenaTheme?.cardBackUrl}
                                    highlighted={notationSubmitted && builtNotation === currentHand.target}
                                />
                            ))}
                        </div>

                        <div className="ld-preview-pill" aria-live="polite">
                            {builtNotation || '- -'}
                        </div>
                    </div>

                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: 6 }}>
                        1. Tap Higher Rank, Then Second Rank (Use T For Ten):
                    </div>
                    <div className="ld-rank-grid">
                        {RANKS.map((r) => (
                            <button
                                key={r}
                                type="button"
                                className={`ld-key-btn ${
                                    firstRank === r || secondRank === r ? 'active' : ''
                                }`}
                                disabled={notationSubmitted}
                                onClick={() => handleRankTap(r)}
                            >
                                {r}
                            </button>
                        ))}
                    </div>

                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: 6 }}>
                        2. Tap Suit Suffix:
                    </div>
                    <div className="ld-suffix-grid">
                        {[
                            { id: 's', label: 's (Suited)' },
                            { id: 'o', label: 'o (Offsuit)' },
                            { id: 'none', label: 'None (Pair)' },
                        ].map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                className={`ld-key-btn ${suffix === item.id ? 'active' : ''}`}
                                disabled={notationSubmitted}
                                onClick={() => {
                                    haptic('light');
                                    setSuffix(item.id);
                                }}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="ld-icon-btn"
                            style={{ padding: '0 14px', gap: 6, fontSize: '0.82rem', fontWeight: 700 }}
                            disabled={notationSubmitted}
                            onClick={handleClearBuilder}
                        >
                            <RotateCcw size={15} />
                            Clear
                        </button>

                        {!notationSubmitted ? (
                            <button
                                type="button"
                                className="ld-next-btn"
                                disabled={!firstRank || !secondRank || !suffix}
                                onClick={handleCheckNotation}
                            >
                                <Sparkles size={16} />
                                Check Notation
                            </button>
                        ) : (
                            <button type="button" className="ld-next-btn" onClick={handleNextHand}>
                                Next Hand
                                <ChevronRight size={17} />
                            </button>
                        )}
                    </div>

                    {notationSubmitted && (
                        <div
                            className="ld-feedback"
                            style={{
                                borderColor:
                                    builtNotation === currentHand.target
                                        ? 'rgba(74, 222, 128, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontWeight: 700,
                                    color:
                                        builtNotation === currentHand.target ? '#4ADE80' : '#F87171',
                                    marginBottom: 4,
                                }}
                            >
                                {builtNotation === currentHand.target ? (
                                    <CheckCircle2 size={17} />
                                ) : (
                                    <XCircle size={17} />
                                )}
                                {builtNotation === currentHand.target
                                    ? `Exact Match: ${currentHand.target}!`
                                    : `Correct Notation: ${currentHand.target} (You Built: ${builtNotation})`}
                            </div>
                            <div>{currentHand.ruleTip}</div>
                        </div>
                    )}
                </div>
            )}

            {mode === 'blitz' && (
                <div>
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 12,
                        }}
                    >
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            <span className="ld-stat-pill" style={{ color: '#00D4FF', borderColor: 'rgba(0, 212, 255, 0.4)' }}>
                                <Zap size={14} />
                                {countLabel(blitzRound, 'Term')} - {ACADEMY_LINGO.length}-Term Lexicon
                            </span>
                            <span className="ld-stat-pill">{blitzQuestion.category}</span>
                        </div>
                        <button
                            type="button"
                            className="ld-icon-btn"
                            style={{ padding: '0 12px', gap: 6, fontSize: '0.8rem', fontWeight: 700 }}
                            onClick={handleResetBlitz}
                        >
                            <RotateCcw size={14} />
                            Reset Blitz ({countLabel(blitzAnswered, 'Term')})
                        </button>
                    </div>

                    <div className="ld-quote-box">
                        <div
                            style={{
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                color: '#38BDF8',
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                marginBottom: 6,
                            }}
                        >
                            Decode This Poker Term ({blitzQuestion.category})
                        </div>
                        <div
                            style={{
                                fontSize: '1.3rem',
                                fontWeight: 800,
                                color: '#F8FAFC',
                                lineHeight: 1.3,
                            }}
                        >
                            {blitzQuestion.term}
                        </div>
                    </div>

                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#CBD5E1' }}>
                        Pick The Exact Table Meaning:
                    </div>

                    <div className="ld-options-col" role="group" aria-label="Blitz Definitions">
                        {blitzQuestion.options.map((opt) => {
                            let cls = '';
                            if (blitzChoice !== null) {
                                if (opt === blitzQuestion.answer) cls = 'correct';
                                else if (opt === blitzChoice) cls = 'wrong';
                            }
                            return (
                                <button
                                    key={opt}
                                    type="button"
                                    className={`ld-opt-btn ${cls}`}
                                    disabled={blitzChoice !== null}
                                    onClick={() => handleBlitzPick(opt)}
                                >
                                    {blitzChoice !== null && opt === blitzQuestion.answer && (
                                        <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                                    )}
                                    {blitzChoice !== null &&
                                        opt === blitzChoice &&
                                        opt !== blitzQuestion.answer && (
                                            <XCircle size={17} style={{ flexShrink: 0 }} />
                                        )}
                                    <span>{opt}</span>
                                </button>
                            );
                        })}
                    </div>

                    {blitzChoice !== null && (
                        <div
                            className="ld-feedback"
                            style={{
                                borderColor:
                                    blitzChoice === blitzQuestion.answer
                                        ? 'rgba(74, 222, 128, 0.5)'
                                        : 'rgba(248, 113, 113, 0.5)',
                            }}
                            role="status"
                        >
                            <div
                                style={{
                                    fontWeight: 700,
                                    color: blitzChoice === blitzQuestion.answer ? '#4ADE80' : '#F87171',
                                    marginBottom: 4,
                                }}
                            >
                                {blitzChoice === blitzQuestion.answer
                                    ? `Decoded Correctly - ${blitzQuestion.term}!`
                                    : `Exact Meaning Of ${blitzQuestion.term}:`}
                            </div>
                            <div>{blitzQuestion.answer}</div>
                            <div className="ld-example-box">
                                <strong style={{ color: '#00D4FF' }}>Real Table Example: </strong>
                                {blitzQuestion.example}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                                <button type="button" className="ld-next-btn" onClick={handleNextBlitz}>
                                    Next Lexicon Term
                                    <ChevronRight size={17} />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}

export default LingoDecoderLab;
