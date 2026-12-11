/**
 * ZERO-TO-HERO POKER ACADEMY - PLACEMENT TEST
 * ===========================================================================
 * Route: /hub/training/academy/placement-test
 *
 * "Already Know The Rules? Take The Placement Test." A full page (never a
 * pop-up) with ten beginner questions. The questions arrive without their
 * answers; the server grades the signed attempt, credits the Chapter 1
 * lessons the learner proved and says where to start (the placement-test
 * API route). A placement pays no Diamonds and never passes a quiz; the credit
 * and reward rules live with the server-side question bank.
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../../src/components/training/academy/AcademyShellHeader';
import { cardAccessibleName } from '../../../../src/components/training/academy/cardAccessibleName.mjs';
import { authedFetch, getAccessToken, getAuthUser } from '../../../../src/lib/authUtils';
import { FIRST_LESSON_HREF } from '../../../../src/content/academy/lessonRegistry.mjs';
import ui from '../../../../src/components/training/academy/AcademyLearningFeatures.module.css';

const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const RANKS = { A: 'a', K: 'k', Q: 'q', J: 'j', T: '10' };

/** /cards/<suit>_<rank>.png for a card code such as 'As' or 'Td'. */
export function placementCardSrc(code) {
  const text = String(code || '');
  const rank = text[0] || '';
  const suit = SUITS[text[1]];
  if (!suit) return null;
  return `/cards/${suit}_${RANKS[rank] || rank}.png`;
}

function CardRow({ label, cards }) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  return (
    <div className={ui.cards}>
      <span className={ui.cardsLabel}>{label}</span>
      {cards.map((code) => (
        <img key={code} src={placementCardSrc(code)} alt={cardAccessibleName(code)} width="44" height="62" />
      ))}
    </div>
  );
}

const COURSE_NAMES = Object.freeze({
  'course-1-1': 'Cards, Blinds And Your First Hand',
  'course-1-2': 'Hand Rankings',
  'course-1-3': 'Chips, Raises And All-In',
  'course-1-4': 'Seats And Turn Order',
});

export default function AcademyPlacementTestPage() {
  const [state, setState] = useState('loading');
  const [questions, setQuestions] = useState([]);
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const owner = useRef(null);

  useEffect(() => {
    if (!getAccessToken()) { setState('guest'); return; }
    owner.current = getAuthUser()?.id || null;
    let live = true;
    authedFetch('/api/training/academy/placement-test')
      .then(async (res) => ({ res, data: await res.json().catch(() => null) }))
      .then(({ res, data }) => {
        if (!live) return;
        if (res.ok && data?.success) {
          setQuestions(data.questions || []);
          setAttempt(data.attempt || null);
          setState('ready');
        } else if (res.status === 409) {
          setError(data?.error || 'The Placement Test Is Not Available For This Account.');
          setState('closed');
        } else {
          setError('The Placement Test Could Not Load. Please Try Again.');
          setState('error');
        }
      })
      .catch(() => { if (live) { setError('The Placement Test Could Not Load. Please Try Again.'); setState('error'); } });
    return () => { live = false; };
  }, []);

  const answered = questions.filter((q) => answers[q.id]).length;
  const allAnswered = questions.length > 0 && answered === questions.length;

  async function submit(event) {
    event.preventDefault();
    if (!allAnswered || state === 'grading') return;
    setState('grading');
    setError('');
    try {
      const res = await authedFetch('/api/training/academy/placement-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempt: attempt?.token,
          expectedUserId: owner.current,
          answers: questions.map((q) => ({ questionId: q.id, versionId: q.versionId, selectedOptionId: answers[q.id] })),
        }),
      });
      const data = await res.json().catch(() => null);
      if ((getAuthUser()?.id || null) !== owner.current) return;
      if (res.ok && data?.success) {
        setResult(data);
        setState('done');
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        setError(data?.error || 'Your Answers Could Not Be Graded. Please Try Again.');
        setState('ready');
      }
    } catch {
      setError('Your Answers Could Not Be Graded. Please Try Again.');
      setState('ready');
    }
  }

  return (
    <>
      <SEOHead title="Poker Academy Placement Test" description="Already Know The Rules? Ten Quick Questions Credit The Beginner Lessons You Already Know." canonical="/hub/training/academy/placement-test" noindex />
      <HubPageShell className="training" maxWidth={820} header={<UniversalHeader />}>
        <main id="main" className="smarterdesign" data-academy-placement-page=""
          style={{ display: 'grid', gap: 14, paddingBottom: 'max(80px, env(safe-area-inset-bottom))' }}>
          <AcademyShellHeader activeTab="home" pageTitle="Placement Test"
            helpContent={<p>Ten Beginner Questions. Answer Every One, Then Submit. If You Score 8 Or More, The Chapter 1 Lessons You Proved Are Credited. The Test Pays No Diamonds, And You Can Take It Once.</p>} />

          {state === 'loading' && <p className={ui.note} role="status">Loading The Placement Test…</p>}
          {state === 'guest' && (
            <section className={`sd-panel ${ui.panel}`}>
              <h2 className={ui.title}>Sign In To Take The Placement Test</h2>
              <p className={ui.lead}>Your Result Credits Lessons On Your Account, So The Test Needs You Signed In.</p>
              <div className={ui.actions}>
                <a className="sd-button sd-primary" href="/auth/login?redirect=/hub/training/academy/placement-test">Sign In</a>
                <Link className="sd-button" href={FIRST_LESSON_HREF}>Start Lesson 1 Instead</Link>
              </div>
            </section>
          )}
          {(state === 'closed' || state === 'error') && (
            <section className={`sd-panel ${ui.panel}`}>
              <p className={ui.status} role="alert">{error}</p>
              <div className={ui.actions}>
                <Link className="sd-button sd-primary" href="/hub/poker-academy">Back To The Poker Academy</Link>
              </div>
            </section>
          )}

          {(state === 'ready' || state === 'grading') && (
            <form className={`sd-panel ${ui.panel}`} onSubmit={submit} aria-labelledby="placement-intro">
              <div className={ui.kicker}>Already Know The Rules?</div>
              <h2 id="placement-intro" className={ui.title}>Ten Quick Questions</h2>
              <p className={ui.lead}>Score 8 Or More And The Chapter 1 Lessons You Proved Are Credited. If Not, Lesson 1 Teaches Everything From The First Card. Either Way Is A Good Start.</p>
              <div className={ui.progressBar} role="progressbar" aria-label="Questions Answered"
                aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answered}>
                <span style={{ width: `${questions.length ? Math.round((answered / questions.length) * 100) : 0}%` }} />
              </div>
              <p className={ui.note}>{answered} Of {questions.length} Answered</p>
              {questions.map((q, index) => (
                <fieldset key={q.id} className={ui.question} data-placement-question={q.id}>
                  <legend>{index + 1}. {q.prompt}</legend>
                  {q.visual && <>
                    <CardRow label="You" cards={q.visual.heroCards} />
                    <CardRow label="Opponent" cards={q.visual.villainCards} />
                    <CardRow label="Board" cards={q.visual.board} />
                  </>}
                  <ul className={ui.choiceList}>
                    {q.options.map((option) => (
                      <li key={option.id}>
                        <label className={ui.choice}>
                          <input type="radio" name={q.id} value={option.id} checked={answers[q.id] === option.id}
                            onChange={() => setAnswers((current) => ({ ...current, [q.id]: option.id }))} />
                          <span>{option.label}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              ))}
              {error && <p className={ui.status} role="alert">{error}</p>}
              <div className={ui.actions}>
                <button type="submit" className="sd-button sd-primary" disabled={!allAnswered || state === 'grading'}>
                  {state === 'grading' ? 'Grading…' : allAnswered ? 'Submit My Answers' : `Answer All ${questions.length} To Submit`}
                </button>
                <Link className="sd-button" href={FIRST_LESSON_HREF}>Skip It And Start Lesson 1</Link>
              </div>
            </form>
          )}

          {state === 'done' && result && (
            <>
              <section className={`sd-panel ${ui.panel}`} aria-labelledby="placement-result" data-placement-tier={result.tier}>
                <div className={ui.kicker}>Your Placement</div>
                <h2 id="placement-result" className={ui.title}>{result.correctCount} Of {result.totalCount} Correct</h2>
                <p className={ui.lead}>{result.message}</p>
                {result.creditedCourseIds?.length > 0 && (
                  <ul className={ui.rows} aria-label="Credited Courses">
                    {result.creditedCourseIds.map((courseId) => (
                      <li key={courseId} className={ui.row} data-due="">
                        <span className={ui.rowMain}><span className={ui.rowTitle}>{COURSE_NAMES[courseId] || courseId}</span>
                          <span className={ui.rowMeta}>Lessons Credited. Pass Its Course Quiz To Move On.</span></span>
                        <span className={ui.badge} data-due="">Credited</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className={ui.note}>A Placement Credits Lessons Only. It Pays No Diamonds; Course Quiz Diamonds Are Still Yours To Earn When You Pass Each Quiz.</p>
                <div className={ui.actions}>
                  <a className="sd-button sd-primary" href={result.next?.href || FIRST_LESSON_HREF}>
                    {result.tier === 'strong' && result.next?.kind !== 'lesson' ? `Start Here: ${result.next?.title || 'Your Next Step'}` : 'Start Lesson 1'}
                  </a>
                  <Link className="sd-button" href="/hub/poker-academy">Back To The Poker Academy</Link>
                </div>
              </section>
              <section className={`sd-panel ${ui.panel}`} aria-label="Answers Explained">
                <h2 className={ui.title}>Answers Explained</h2>
                {result.results.map((r, index) => (
                  <div key={r.questionId} className={ui.question}>
                    <p className={ui.rowTitle}>{index + 1}. {r.prompt}</p>
                    <p className={r.isCorrect ? ui.good : ui.bad}>
                      {r.isCorrect ? 'Correct' : `Not Quite. The Answer Is: ${r.options.find((o) => o.id === r.correctOptionId)?.label || ''}`}
                    </p>
                    <p className={ui.note}>{r.explanation}</p>
                  </div>
                ))}
              </section>
            </>
          )}
        </main>
      </HubPageShell>
    </>
  );
}
