/**
 * AcademyFirstWeekPlan.jsx: "First Week At The Tables" on the Academy home.
 * ===========================================================================
 * For a Course 1 graduate with saved limits. Seven days, one goal and one
 * hand to review each day, 5 Diamonds per completed day (at most one day per
 * calendar day, 35 in all), and session coaching from the graduate's recent
 * Club Arena Hold'em hands. Everything is decided and paid on the server
 * (GET/POST /api/training/academy/first-week); the hand's answer arrives
 * only after the day is completed.
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { authedFetch, getAuthUser } from '../../../lib/authUtils';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import { FIRST_WEEK_DAY_DIAMONDS, FIRST_WEEK_DAYS } from '../../../content/academy/firstWeekPlan.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import ui from './AcademyLearningFeatures.module.css';

const SUITS = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const RANKS = { A: 'a', K: 'k', Q: 'q', J: 'j', T: '10' };
const cardSrc = (code) => `/cards/${SUITS[String(code)[1]]}_${RANKS[String(code)[0]] || String(code)[0]}.png`;

function Cards({ label, cards }) {
  if (!Array.isArray(cards) || !cards.length) return null;
  return (
    <div className={ui.cards}>
      <span className={ui.cardsLabel}>{label}</span>
      {cards.map((code) => <img key={code} src={cardSrc(code)} alt={cardAccessibleName(code)} width="44" height="62" />)}
    </div>
  );
}

function CoachingHandReplayer({ sampleHand }) {
  const streets = Array.isArray(sampleHand?.streets) ? sampleHand.streets : [];
  const [streetIdx, setStreetIdx] = useState(0);

  useEffect(() => {
    setStreetIdx(0);
  }, [sampleHand]);

  if (!sampleHand || streets.length === 0) return null;
  const clampedIdx = Math.min(streetIdx, streets.length - 1);
  const current = streets[clampedIdx];
  const canPrev = clampedIdx > 0;
  const canNext = clampedIdx < streets.length - 1;

  return (
    <div className={ui.replayer} data-coaching-hand-replayer="" aria-label="Review Your Hand">
      <div className={ui.replayerHead}>
        <h4 className={ui.replayerTitle}>Review Your Hand</h4>
        <div className={ui.replayerMeta}>
          {sampleHand.blindsLabel && <span>{sampleHand.blindsLabel}</span>}
          {sampleHand.heroPosition && <span>{sampleHand.heroPosition}</span>}
          {sampleHand.playedDate && <span>{sampleHand.playedDate}</span>}
          <span>Lost {sampleHand.costBb} BB</span>
        </div>
      </div>

      <div className={ui.replayerStreetBar} role="status" aria-live="polite">
        <strong>
          Street {clampedIdx + 1} Of {streets.length} · {current.street}
        </strong>
        <span>Pot {current.potBb} BB</span>
      </div>

      <ol className={ui.replayerActions} aria-label={`${current.street} Actions`}>
        {current.actions.map((entry, idx) => (
          <li
            key={`${current.streetKey}-${idx}`}
            className={ui.replayerActionRow}
            data-actor-hero={entry.actor === 'Hero' ? 'true' : undefined}
          >
            <span className={ui.replayerActor}>{entry.actor}</span>
            <span className={ui.replayerMove}>
              {entry.action}
              {entry.amountBb > 0 ? ` ${entry.amountBb} BB` : ''}
            </span>
          </li>
        ))}
      </ol>

      {sampleHand.heroMistakeSummary && (
        <p className={ui.replayerSummary}>{sampleHand.heroMistakeSummary}</p>
      )}

      <div className={ui.replayerControls}>
        <button
          type="button"
          className="sd-button"
          disabled={!canPrev}
          onClick={() => setStreetIdx((idx) => Math.max(0, idx - 1))}
        >
          Previous Street
        </button>
        <button
          type="button"
          className="sd-button sd-primary"
          disabled={!canNext}
          onClick={() => setStreetIdx((idx) => Math.min(streets.length - 1, idx + 1))}
        >
          Next Street
        </button>
      </div>
    </div>
  );
}

function Coaching({ coaching }) {
  if (!coaching) return null;
  if (coaching.status === 'ready' && coaching.leak) {
    const { leak, sampleHand } = coaching;
    return (
      <div className={ui.coach} data-first-week-coaching="ready">
        <h3>Your Coach: {leak.title}</h3>
        <p>Of The {coaching.handsAnalyzed} Hold'em Hands Reviewed, {leak.hands} Losing Hands Fit This Pattern. You Lost About {countLabel(leak.costBb, 'Big Blind')} Across Those Hands. A Loss Alone Does Not Show Whether A Decision Was Wrong.</p>
        <p>{leak.advice}</p>
        {sampleHand && <CoachingHandReplayer sampleHand={sampleHand} />}
        {leak.lessonHref && <div className={ui.actions}><Link className="sd-button" href={leak.lessonHref}>Review: {leak.lessonTitle}</Link></div>}
      </div>
    );
  }
  const text = coaching.status === 'not_enough_hands'
    ? `Your coach needs at least ${coaching.minHands || 20} recent Hold'em hands at Club Arena to look for patterns. Hands available so far · ${coaching.handsAnalyzed || 0}.`
    : coaching.status === 'no_clear_leak'
      ? `No pattern met the review threshold in these ${coaching.handsAnalyzed} Hold'em hands.`
      : 'Your Coach Could Not Read Your Recent Hands Right Now. The Plan Works Without It.';
  return <div className={ui.coach} data-first-week-coaching={coaching.status}><h3>Your Coach</h3><p>{text}</p></div>;
}

export default function AcademyFirstWeekPlan() {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [choice, setChoice] = useState('');
  const [goalDone, setGoalDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const owner = useRef(null);

  function load() {
    owner.current = getAuthUser()?.id || null;
    authedFetch('/api/training/academy/first-week')
      .then(async (res) => ({ res, data: await res.json().catch(() => null) }))
      .then(({ res, data }) => {
        if ((getAuthUser()?.id || null) !== owner.current) return;
        if (res.ok && data?.success) { setPlan(data); setError(''); }
        else setError(data?.error || 'The First Week Plan Could Not Load.');
      })
      .catch(() => setError('The First Week Plan Could Not Load.'));
  }
  useEffect(load, []);

  // Coaching loads on its own after the plan, so the plan never waits for it.
  const [coaching, setCoaching] = useState(null);
  const planReady = Boolean(plan);
  useEffect(() => {
    if (!planReady) return undefined;
    let live = true;
    const mine = owner.current;
    authedFetch('/api/training/academy/first-week?part=coaching')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!live || (getAuthUser()?.id || null) !== mine) return;
        setCoaching(data?.success && data.coaching ? data.coaching : { status: 'unavailable' });
      })
      .catch(() => { if (live) setCoaching({ status: 'unavailable' }); });
    return () => { live = false; };
  }, [planReady]);

  async function complete(event) {
    event.preventDefault();
    if (!plan?.nextDay || !choice || !goalDone || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await authedFetch('/api/training/academy/first-week', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day: plan.nextDay, selectedOptionId: choice, goalDone: true }),
      });
      const data = await res.json().catch(() => null);
      if ((getAuthUser()?.id || null) !== owner.current) return;
      if (res.ok && data?.success) { setPlan(data); setChoice(''); setGoalDone(false); }
      else setError(data?.error || 'The Day Could Not Be Saved. Please Try Again.');
    } catch {
      setError('The Day Could Not Be Saved. Please Try Again.');
    } finally {
      setBusy(false);
    }
  }

  if (!plan) {
    return error ? (
      <section className={`sd-panel ${ui.panel}`} aria-label="First Week At The Tables"><p className={ui.status} role="alert">{error}</p></section>
    ) : null;
  }
  const today = plan.nextDay ? plan.days.find((d) => d.day === plan.nextDay) : null;
  const hand = plan.todayHand;
  const done = plan.completion;
  return (
    <section className={`sd-panel ${ui.panel}`} aria-labelledby="academy-first-week" data-academy-first-week="">
      <div className={ui.kicker}>Graduate Plan · {FIRST_WEEK_DAY_DIAMONDS} Diamonds A Day</div>
      <h2 id="academy-first-week" className={ui.title}>First Week At The Tables</h2>
      <ol className={ui.days} aria-label="Your Seven Days">
        {plan.days.map((d) => (
          <li key={d.day} className={ui.day} data-state={d.completed ? 'done' : d.day === plan.nextDay ? 'today' : 'later'}
            aria-label={`Day ${d.day}: ${d.title}${d.completed ? ', Done' : ''}`}>
            {d.day}
          </li>
        ))}
      </ol>
      <p className={ui.note}>{plan.completedDays} Of {countLabel(FIRST_WEEK_DAYS, 'Day')} Done · Your Limits Travel With You Every Day.</p>

      {done && (
        <div className={ui.question} role="status" data-first-week-completion={done.day}>
          <p className={ui.rowTitle}>Day {done.day} Done: {done.title}</p>
          <p className={done.handCorrect ? ui.good : ui.bad}>{done.handCorrect ? 'You Read The Hand Right.' : 'Not Quite On The Hand, And That Is How It Sticks.'}</p>
          <p className={ui.note}>{done.explanation}</p>
          <p className={ui.lead}>
            {done.reward?.diamondsAwarded > 0
              ? `+${done.reward.diamondsAwarded} Diamonds.`
              : done.reward?.awardReason === 'already_awarded' ? 'This Day Is Already Paid.' : 'Your Diamonds For This Day Are Earned And Will Be Collected From Your Rewards Card.'}
          </p>
        </div>
      )}

      {plan.finished && <p className={ui.goal}>Your First Week Is Complete. Keep Your Limits, Keep Reviewing, And Keep The Review Queue Short.</p>}

      {today && !plan.availableToday && !done && (
        <p className={ui.goal}>Today Is Done. Day {today.day}, {today.title}, Opens Tomorrow.</p>
      )}

      {today && plan.availableToday && hand && (
        <form onSubmit={complete} className={ui.panel} style={{ padding: 0 }} aria-labelledby="first-week-today">
          <h3 id="first-week-today" className={ui.rowTitle}>Day {today.day}: {today.title}</h3>
          <p className={ui.goal}>{today.goal}</p>
          {today.lessonHref && <Link className={ui.note} href={today.lessonHref}>Reread The Lesson Behind Today’s Goal</Link>}
          <fieldset className={ui.question}>
            <legend>Today’s Hand: {hand.prompt}</legend>
            {hand.visual && <>
              <Cards label="You" cards={hand.visual.heroCards} />
              <Cards label="Opponent" cards={hand.visual.villainCards} />
              <Cards label="Board" cards={hand.visual.board} />
            </>}
            <ul className={ui.choiceList}>
              {hand.options.map((option) => (
                <li key={option.id}>
                  <label className={ui.choice}>
                    <input type="radio" name={`first-week-${hand.id}`} value={option.id} checked={choice === option.id} onChange={() => setChoice(option.id)} />
                    <span>{option.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <label className={ui.check}>
            <input type="checkbox" checked={goalDone} onChange={(event) => setGoalDone(event.target.checked)} />
            <span>I Did Today’s Goal</span>
          </label>
          {error && <p className={ui.status} role="alert">{error}</p>}
          <div className={ui.actions}>
            <button type="submit" className="sd-button sd-primary" disabled={!choice || !goalDone || busy}>
              {busy ? 'Saving…' : `Complete Day ${today.day}`}
            </button>
          </div>
        </form>
      )}

      <Coaching coaching={coaching} />
    </section>
  );
}
