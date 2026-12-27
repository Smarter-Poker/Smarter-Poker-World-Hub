/**
 * POKER ACADEMY PLACEMENT TEST (server only: holds the answer key)
 * ===========================================================================
 * "Already Know The Rules? Take The Placement Test." Ten beginner questions,
 * offered once on the Academy home to a signed-in learner who has not started
 * Course 1. Each question proves one Chapter 1 course (the cards and the
 * deal, the hand ranks, chips and all-in, seats and turn order). Delivery
 * strips the key (sanitizeQuestionForClient); grading happens only in
 * /api/training/academy/placement-test against this file.
 *
 * WHAT A PLACEMENT GIVES (decided 2026-12-11, read by placementCredit below):
 *   - A STRONG score (8 of 10 or better) credits the lessons of every Chapter
 *     1 course whose placement questions were ALL answered correctly. Those
 *     lessons count as completed for ordering, exactly like a course
 *     test-out's credited lessons.
 *   - A WEAK score (fewer than 5) credits nothing and sends the learner to
 *     lesson 1 with encouragement. A middle score also credits nothing: the
 *     learner starts at lesson 1 and can still use each course's test-out.
 *   - REWARDS: a placement pays no Diamonds, ever. Lessons never paid
 *     Diamonds, and the course quiz bonus (5 Diamonds) is paid only when the
 *     learner passes that course quiz itself, which a placement never does.
 *     The test is offered once per account and only before any lesson is
 *     finished, so it cannot be repeated or farmed.
 *   - GRADUATION: a placement credits lessons only. It never passes a course
 *     quiz, a chapter quiz or the final quiz, never unlocks a chapter, and
 *     never issues a badge or certificate. A placed learner's next step is
 *     the quiz of the first credited course; graduation still needs every
 *     course quiz, every chapter quiz and the final quiz.
 * ===========================================================================
 */

import { createHash } from 'node:crypto';
import { lessonSlotsForCourse } from './lessonRegistry.mjs';

export const PLACEMENT_TEST_ID = 'placement-test';
export const PLACEMENT_TEST_ASSESSMENT_TYPE = 'placement';
export const PLACEMENT_TEST_BANK_VERSION = 'academy-placement-test-2026-12-11-v1';
export const PLACEMENT_STRONG_CORRECT = 8;
export const PLACEMENT_WEAK_BELOW = 5;

const RAW_QUESTIONS = [
  {
    id: 'pt-1',
    courseId: 'course-1-1',
    prompt: "In Texas Hold'em, how many private cards is each player dealt face down?",
    options: [
      { id: 'a', label: 'Two' },
      { id: 'b', label: 'Three' },
      { id: 'c', label: 'Five' },
      { id: 'd', label: 'Seven' },
    ],
    correctOptionId: 'a',
    explanation: "Each player gets two private cards. If the hand reaches the river, the board has five shared cards. Three arrive on the flop, one on the turn and one on the river. Choose the best five of the seven available cards.",
  },
  {
    id: 'pt-2',
    courseId: 'course-1-1',
    prompt: 'At a full six-player table with a live button, which player posts the big blind?',
    options: [
      { id: 'a', label: 'The player directly to the left of the dealer button' },
      { id: 'b', label: 'The second player to the left of the dealer button' },
      { id: 'c', label: 'The player on the dealer button' },
      { id: 'd', label: 'The player directly to the right of the dealer button' },
    ],
    correctOptionId: 'b',
    explanation: 'The small blind sits directly left of the button and the big blind sits next to it, the second seat to the left of the button. Heads-up, the button posts the small blind and the other player posts the big blind.',
  },
  {
    id: 'pt-3',
    courseId: 'course-1-1',
    prompt: 'Nobody has bet yet on the flop and it is your turn. Which action keeps you in the hand without putting in any chips?',
    options: [
      { id: 'a', label: 'Fold' },
      { id: 'b', label: 'Check' },
      { id: 'c', label: 'Call' },
      { id: 'd', label: 'Raise' },
    ],
    correctOptionId: 'b',
    explanation: 'With no bet to match, you can check: you stay in the hand and pass the action on. Calling and raising need a bet to call or raise.',
  },
  {
    id: 'pt-4',
    courseId: 'course-1-2',
    prompt: 'Which of these hands ranks highest?',
    options: [
      { id: 'a', label: 'Two pair' },
      { id: 'b', label: 'Three of a kind' },
      { id: 'c', label: 'A straight' },
      { id: 'd', label: 'A flush' },
    ],
    correctOptionId: 'd',
    explanation: 'From lowest to highest: two pair, three of a kind, straight, flush. A flush (five cards of one suit) beats a straight.',
  },
  {
    id: 'pt-5',
    courseId: 'course-1-2',
    prompt: 'You hold the ace of spades and nine of diamonds. Your opponent holds the king of clubs and nine of clubs. The board is 9 of spades, 7 of hearts, 4 of diamonds, 2 of clubs, jack of spades. Who wins?',
    visual: { heroCards: ['As', '9d'], villainCards: ['Kc', '9c'], board: ['9s', '7h', '4d', '2c', 'Js'] },
    options: [
      { id: 'a', label: 'You win: both of you have a pair of nines, and your ace beats their king' },
      { id: 'b', label: 'Your opponent wins: clubs beat diamonds' },
      { id: 'c', label: 'The pot is split: you both have a pair of nines' },
      { id: 'd', label: 'Your opponent wins: their king and nine are both clubs' },
    ],
    correctOptionId: 'a',
    explanation: 'Both players pair the nine. Compare kickers from highest to lowest. Your ace beats the king before the shared jack and seven matter. Suits do not break ties.',
  },
  {
    id: 'pt-6',
    courseId: 'course-1-2',
    prompt: 'Can ace, 2, 3, 4, 5 make a straight?',
    options: [
      { id: 'a', label: 'Yes. The ace can play low, so it is a five-high straight' },
      { id: 'b', label: 'No. The ace only counts as the highest card' },
      { id: 'c', label: 'Only if all five cards are the same suit' },
      { id: 'd', label: 'Only in tournaments' },
    ],
    correctOptionId: 'a',
    explanation: 'An ace can be the lowest card of a straight (ace to five) or the highest (ten to ace). It cannot wrap around, so queen, king, ace, 2, 3 is not a straight.',
  },
  {
    id: 'pt-7',
    courseId: 'course-1-3',
    prompt: 'The blinds are 1 and 2. You have 200 chips. How many big blinds is your stack?',
    options: [
      { id: 'a', label: '2' },
      { id: 'b', label: '20' },
      { id: 'c', label: '100' },
      { id: 'd', label: '200' },
    ],
    correctOptionId: 'c',
    explanation: 'The big blind is 2, and 200 divided by 2 is 100. Counting your stack in big blinds lets you compare stacks at any stakes.',
  },
  {
    id: 'pt-8',
    courseId: 'course-1-3',
    prompt: 'You go all in for 50 chips. One opponent, who has 300 chips, calls. What is the most you can win from that opponent in this hand?',
    options: [
      { id: 'a', label: '50 chips' },
      { id: 'b', label: '150 chips' },
      { id: 'c', label: '300 chips' },
      { id: 'd', label: 'Everything in front of them' },
    ],
    correctOptionId: 'a',
    explanation: 'You can win from each opponent only as much as you put in. Your opponent matches your 50, and the rest of their chips stay with them.',
  },
  {
    id: 'pt-9',
    courseId: 'course-1-4',
    prompt: 'Six players are dealt in with two blinds and no straddle. Who acts first before the flop?',
    options: [
      { id: 'a', label: 'The small blind' },
      { id: 'b', label: 'The big blind' },
      { id: 'c', label: 'The player directly to the left of the big blind' },
      { id: 'd', label: 'The player on the dealer button' },
    ],
    correctOptionId: 'c',
    explanation: 'The player immediately left of the big blind acts first. The big blind gets the last initial decision if someone enters the pot. A raise can bring the action back to an earlier player.',
  },
  {
    id: 'pt-10',
    courseId: 'course-1-4',
    prompt: 'All six players can act on the flop. If nobody raises, who acts last?',
    options: [
      { id: 'a', label: 'The small blind' },
      { id: 'b', label: 'The big blind' },
      { id: 'c', label: 'The player on the dealer button' },
      { id: 'd', label: 'Whoever raised before the flop' },
    ],
    correctOptionId: 'c',
    explanation: 'After the flop the action starts left of the button, so the button acts last on the flop, turn and river. Acting last lets you see what everyone else did first.',
  },
];

export const PLACEMENT_TEST_QUESTIONS = Object.freeze(RAW_QUESTIONS.map((question) => {
  const content = [PLACEMENT_TEST_BANK_VERSION, question.id, question.prompt, question.options];
  const digest = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  return Object.freeze({ ...question, category: 'placement', conceptTag: question.courseId, versionId: `${question.id}@${digest}` });
}));

/** The Chapter 1 courses the test can prove, in course order. */
export const PLACEMENT_COURSE_IDS = Object.freeze([...new Set(PLACEMENT_TEST_QUESTIONS.map((q) => q.courseId))]);

/**
 * What a graded placement earns. `results` are gradeAssessment() results
 * ({ questionId, isCorrect }). Returns the verdict, the credited course ids
 * and their lesson ids (in course order).
 */
export function placementCredit(results) {
  const byQuestion = new Map((Array.isArray(results) ? results : []).map((r) => [r?.questionId, Boolean(r?.isCorrect)]));
  const correctCount = PLACEMENT_TEST_QUESTIONS.filter((q) => byQuestion.get(q.id) === true).length;
  const totalCount = PLACEMENT_TEST_QUESTIONS.length;
  const tier = correctCount >= PLACEMENT_STRONG_CORRECT ? 'strong' : correctCount < PLACEMENT_WEAK_BELOW ? 'weak' : 'steady';
  const courses = tier !== 'strong' ? [] : PLACEMENT_COURSE_IDS.filter((courseId) =>
    PLACEMENT_TEST_QUESTIONS.filter((q) => q.courseId === courseId).every((q) => byQuestion.get(q.id) === true));
  const lessonIds = courses.flatMap((courseId) => lessonSlotsForCourse(courseId).map((slot) => slot.id));
  return { tier, correctCount, totalCount, creditedCourseIds: courses, creditedLessonIds: lessonIds };
}
