/**
 * POKER ACADEMY: PLAY WITHIN YOUR LIMITS (the required page at the end of
 * Course 1, before the First Seat card)
 * ===========================================================================
 * A short, supportive lesson page every Course 1 graduate reads before the
 * Academy home offers "Take Your First Seat": bankroll limits, a time limit
 * and a loss limit set before play, recognising tilt, and when to stop. It
 * gathers what lessons 5.3.1 (Set a Play Budget), 5.3.4 (Know When to Pause)
 * and 5.4.5 (Play Your First Real Session) taught into one plan the graduate
 * saves (public.academy_play_limits, /api/training/academy/play-limits).
 *
 * Plain data, client-safe, English only (owner, 2026-12-10: no new Spanish
 * Academy work for now). Every page is spoken with the Academy's recorded
 * voice: each page is one phrase in public/academy/voice/phrases.json under
 * the 'limits' kind (src/lib/academy/narrationScript.mjs PHRASE_KINDS),
 * rendered by .github/workflows/academy-voice.yml when it merges.
 * ===========================================================================
 */

export const PLAY_LIMITS_PAGE_HREF = '/hub/training/academy/play-within-your-limits';

export const PLAY_LIMITS_PAGES = Object.freeze([
  Object.freeze({
    id: 'why-limits',
    heading: 'Why Limits Come First',
    paragraphs: Object.freeze([
      'You finished the course, and the next step is a real table. Before you sit down, make three small decisions: how much you can spend, how long you will play, and how much you are willing to lose in one session.',
      'Limits are not a sign that something is wrong. Strong players use them because the best time to decide is at home, when nothing is at stake yet.',
    ]),
  }),
  Object.freeze({
    id: 'bankroll',
    heading: 'Your Bankroll Limit',
    paragraphs: Object.freeze([
      'Your bankroll is the money you set aside for poker. It must be money you can afford to lose, kept apart from rent, bills, food and savings.',
      'Smarter.Poker uses play credits, so practice here costs you nothing. For a real-money game, play stakes where one buy-in is a small part of your bankroll, and move down, never up, when it shrinks.',
    ]),
  }),
  Object.freeze({
    id: 'time-and-loss',
    heading: 'A Time Limit and a Loss Limit',
    paragraphs: Object.freeze([
      'Pick a stop time before you start, such as one hour. Long sessions make tired decisions.',
      'Pick a stop-loss too, such as one or two buy-ins. When you reach it, the session is over, whatever just happened. Winning it back is a decision for another day.',
    ]),
  }),
  Object.freeze({
    id: 'tilt',
    heading: 'Recognising Tilt',
    paragraphs: Object.freeze([
      'Tilt is when feelings start making your decisions. It can follow a bad beat, a mistake, or even a big win that makes you feel unbeatable.',
      'Watch for the signs: acting faster than usual, wanting to win back the last pot, playing hands you would normally fold, or feeling hot and tense. Any one of them means take a break.',
    ]),
  }),
  Object.freeze({
    id: 'when-to-stop',
    heading: 'When to Stop',
    paragraphs: Object.freeze([
      'Stop when you reach your stop time, your stop-loss, or the first sign of tilt. Stop if you are tired, upset or rushed. Stop if playing stops being fun.',
      'If poker ever feels hard to control, you are not alone, and help is free and confidential. In the United States, the National Problem Gambling Helpline is open 24 hours a day: call 1-800-GAMBLER or text 800GAM. Outside the United States, search for the problem gambling helpline in your country.',
    ]),
  }),
]);

export const SESSION_MINUTE_CHOICES = Object.freeze([30, 45, 60, 90, 120]);
export const STOP_LOSS_BUYIN_CHOICES = Object.freeze([1, 2, 3]);

/** The check at the end of the page. Its answer is checked on the server too. */
export const TILT_CHECK = Object.freeze({
  prompt: 'You lost a big pot two hands ago and you want to raise the next hand to win it back. What does your plan say?',
  options: Object.freeze([
    Object.freeze({ id: 'pause', label: 'Take a break before the next decision' }),
    Object.freeze({ id: 'raise', label: 'Raise to win the pot back quickly' }),
    Object.freeze({ id: 'bigger', label: 'Move to a bigger game to recover faster' }),
  ]),
  answerId: 'pause',
  feedback: 'Wanting to win back the last pot is a classic sign of tilt. A short break lets your judgment, not the last hand, make the next decision.',
});

/** Validates a limits submission. Returns { ok, value } or { ok: false, error }. */
export function validatePlayLimits(body) {
  const minutes = Number(body?.sessionMinutes);
  const buyins = Number(body?.stopLossBuyins);
  if (!SESSION_MINUTE_CHOICES.includes(minutes)) return { ok: false, error: 'Choose A Time Limit.' };
  if (!STOP_LOSS_BUYIN_CHOICES.includes(buyins)) return { ok: false, error: 'Choose A Loss Limit.' };
  if (body?.tiltAnswer !== TILT_CHECK.answerId) return { ok: false, error: 'Read The Tilt Question Again: The Plan Says Take A Break.' };
  return { ok: true, value: { session_minutes: minutes, stop_loss_buyins: buyins } };
}

/** "60 Minutes · 2 Buy-Ins" for a saved limits row. */
export function playLimitsLabel(limits) {
  const minutes = Number(limits?.sessionMinutes ?? limits?.session_minutes);
  const buyins = Number(limits?.stopLossBuyins ?? limits?.stop_loss_buyins);
  if (!minutes || !buyins) return '';
  return `${minutes} Minutes · ${buyins} ${buyins === 1 ? 'Buy-In' : 'Buy-Ins'}`;
}

/** The spoken text of one page: heading, then its paragraphs. */
export function playLimitsPageNarration(page) {
  return [page.heading + '.', ...page.paragraphs].join(' ');
}
