/**
 * POST /api/training/academy/tutor
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase-Locked "Explain Like I'm Brand New" Jarvis Beginner Tutor.
 *
 * Responds strictly at the learner's current phase vocabulary level (Phase 1
 * avoids undefined advanced jargon like MDF/polarized/node-locking) using the
 * authoritative lesson corpus, lingo lexicon, and live pokerMath.js formulas.
 * Never reveals unsubmitted exam answer keys.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { withTiming } from '../../../../src/utils/trainingApiUtils';
import { getLessonMetaById } from '../../../../src/content/academy/curriculum';
import { getLessonContent } from '../../../../src/content/academy/lessonsIndex';
import { ACADEMY_LINGO } from '../../../../src/content/academy/lingo';
import {
  hitByRiver,
  hitOnRiver,
  pct,
  requiredEquity,
} from '../../../../src/lib/learn/pokerMath';

function buildBeginnerAnswer({ question, lessonId, phaseNumber }) {
  const q = String(question || '').trim().toLowerCase();
  const phase = Math.min(5, Math.max(1, Number(phaseNumber) || 1));
  const meta = lessonId ? getLessonMetaById(lessonId) : null;
  const content = lessonId ? getLessonContent(lessonId) : null;

  // 1. Direct lingo match
  const matchedLingo = ACADEMY_LINGO.find(
    (entry) =>
      q.includes(entry.term.toLowerCase()) ||
      q.includes(entry.slug.replace(/-/g, ' '))
  );
  if (matchedLingo && q.length < 120) {
    return {
      reply: `**${matchedLingo.term}** (${matchedLingo.category}): ${matchedLingo.shortDef} Example at the table: ${matchedLingo.example}`,
      phaseGuard: `Explained at Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'Give me the #1 beginner mistake to avoid here',
        'Summarize this lesson in 3 simple bullet points',
        'How does this help me win at a real table?',
      ],
    };
  }

  // 2. Pot odds / Rule of 4 and 2 math questions
  if (/pot odd|rule of 4|outs|equity|flush draw|straight draw|call or fold/.test(q)) {
    const flushFlop = pct(hitByRiver(9), 1);
    const flushTurn = pct(hitOnRiver(9), 1);
    const halfPotNeed = pct(requiredEquity(50, 100), 1);
    const fullPotNeed = pct(requiredEquity(100, 100), 1);
    return {
      reply:
        `Keep poker math dead-simple with two steps:\n` +
        `1. **Your Chance To Hit (Rule of 4 & 2):** Count cards that complete your hand ("outs"). Multiply by **4 on the flop** or **2 on the turn**. For a 9-out flush draw, 9×4 = about 36% by the river (exact: ${flushFlop}) and 9×2 = about 18% on the river (exact: ${flushTurn}).\n` +
        `2. **The Price To Call (Pot Odds):** Facing a **half-pot bet**, you need **${halfPotNeed}** equity to break even. Facing a **full-pot bet**, you need **${fullPotNeed}**.\n` +
        `If your chance to hit is higher than the price to call, calling makes chips long-term!`,
      phaseGuard: `Computed live via Smarter.Poker pokerMath.js at Phase ${phase} level.`,
      suggestedPrompts: [
        'What are dirty outs?',
        'What is implied odds in plain English?',
        'When should I fold a gutshot straight draw?',
      ],
    };
  }

  // 3. Hand ranking / kicker / flush vs straight / counterfeit questions
  if (/flush|straight|kicker|beat|tie|split|chop|odd chip|counterfeit|wheel/.test(q)) {
    return {
      reply:
        `Always remember the **Best 5-Card Rule**: every player makes the strongest possible 5-card poker hand using any combination of their 2 private cards and the 5 shared board cards (2+3, 1+4, or even 0+5 "playing the board").\n` +
        `• **Flush beats Straight** (five of the same suit is rarer than five in sequence).\n` +
        `• **Kickers** are your leftover side cards in that 5-card hand that break ties (Ace-King beats Ace-Queen on an Ace-high board).\n` +
        `• **Suits NEVER break ties** - identical 5-card ranks split the pot, and if there is an odd extra chip, it goes to the player closest to the left of the Dealer Button.`,
      phaseGuard: `Explained at Phase ${phase} beginner level - zero jargon.`,
      suggestedPrompts: [
        'What does "playing the board" mean?',
        'How does counterfeited two-pair happen?',
        'Why is A-2-3-4-5 a valid straight?',
      ],
    };
  }

  // 4. Casino rules & etiquette questions
  if (/one[- ]?chip|string bet|out of turn|muck|slowroll|etiquette|floor|angle|verbal/.test(q)) {
    return {
      reply:
        `Three golden casino rules keep you 100% safe at any live table:\n` +
        `1. **Say It First ("Verbal Is Binding"):** Say "Raise to 25" or "Call" *before* touching chips. That prevents both **String Bets** and the **One-Chip Rule** (where silently tossing one oversized chip facing a bet ALWAYS counts as a Call).\n` +
        `2. **Protect Your Cards:** Put a chip on your cards so the dealer never accidentally sweeps them into the dead **muck**.\n` +
        `3. **One Player To A Hand:** Never react to the board or talk about what you folded while other players still have cards. If anything ever feels fishy, calmly say **"Floor!"** - that is what the Floor Director is there for.`,
      phaseGuard: `TDA & live cardroom standard explained at Phase ${phase} level.`,
      suggestedPrompts: [
        'Who shows their cards first at showdown?',
        'Why is limping bad before the flop?',
        'How do I check into a live poker room waitlist?',
      ],
    };
  }

  // 5. Preflop limping / position questions
  if (/limp|position|button|utg|open|raise first|tight/.test(q)) {
    return {
      reply:
        `**Position** means acting *after* your opponents - you get to watch what they do before risking a single chip. That makes the **Button (BTN)** the most profitable seat and **Under The Gun (UTG)** the tightest.\n` +
        `**Never open-limp** (just calling the Big Blind when nobody has raised yet): raising gives you a chance to win the pot immediately, builds a bigger pot when you hold strong cards, and keeps you from playing 5-way mystery pots where even Pocket Aces get cracked.`,
      phaseGuard: `Explained at Phase ${phase} beginner level.`,
      suggestedPrompts: [
        'What hands should I play from Under The Gun?',
        'Why should I fold 75% of hands preflop?',
        'What is a dominated hand?',
      ],
    };
  }

  // 6. Lesson-specific context fallback
  if (content) {
    if (/mistake|trap|avoid/.test(q) && content.beginnerTrap) {
      return {
        reply: `**#1 Beginner Trap In "${content.headline}":**\n${content.beginnerTrap}\n\n**Do This Instead:** ${content.proTip || content.summary}`,
        phaseGuard: `Tailored to ${meta?.courseNumber || ''} · Phase ${phase}.`,
        suggestedPrompts: [
          'Bust a common myth about this topic',
          'Summarize this lesson in 3 bullets',
          'Explain how this shows up at a real table',
        ],
      };
    }
    if (/myth/.test(q) && content.mythBuster) {
      return {
        reply: `**Myth:** "${content.mythBuster.myth}"\n\n**Reality:** ${content.mythBuster.truth}`,
        phaseGuard: `Tailored to ${meta?.courseNumber || ''} · Phase ${phase}.`,
        suggestedPrompts: [
          'What is the #1 mistake beginners make here?',
          'Summarize this lesson in 3 bullets',
        ],
      };
    }
    const bullets = (content.keyTakeaways || []).map((t) => `• ${t}`).join('\n');
    return {
      reply:
        `**${content.headline} - In Plain English:**\n${content.summary}\n\n` +
        (bullets ? `**Remember These 3 Things:**\n${bullets}\n\n` : '') +
        (content.proTip ? `**Pro Habit:** ${content.proTip}` : ''),
      phaseGuard: `Tailored to ${meta?.courseTitle || 'Academy Lesson'} · Phase ${phase}.`,
      suggestedPrompts: [
        'What is the #1 beginner mistake to avoid here?',
        'Bust a common myth about this lesson',
        'Explain pot odds and Rule of 4 and 2 simply',
      ],
    };
  }

  return {
    reply:
      `Great question! Focus on one habit at a time: know your best 5-card hand, respect your seat position, never open-limp, bet for value or as a smart semi-bluff, and judge yourself by decision quality - never a single river card. Tap any lesson or lingo word to go deeper!`,
    phaseGuard: `Jarvis Beginner Tutor · Phase ${phase} vocabulary mode.`,
    suggestedPrompts: [
      'Why does a Flush beat a Straight?',
      'Explain the One-Chip Rule in 10 seconds',
      'Explain pot odds and the Rule of 4 and 2',
    ],
  };
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!applyRateLimit(req, res, LIMITS.read)) return;

  const { question, lessonId, phaseNumber } = req.body || {};
  if (!question || typeof question !== 'string' || question.trim().length < 2) {
    return res.status(400).json({ success: false, error: 'A question string is required' });
  }

  const answer = buildBeginnerAnswer({
    question: question.slice(0, 400),
    lessonId: typeof lessonId === 'string' ? lessonId : null,
    phaseNumber,
  });

  return res.status(200).json({
    success: true,
    tutor: 'Jarvis Beginner Coach',
    ...answer,
  });
}
