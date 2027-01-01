/**
 * FeltLabChampionRun.jsx
 * ===========================================================================
 * The graded Felt Lab Champion Run. The server picks fifteen spots and keeps
 * the answers; this screen shows one spot at a time, collects one action per
 * spot, and sends only those actions back. Score, pass and Diamonds come from
 * the server's receipt. Mobile-first: one column at 375px.
 * ===========================================================================
 */

import React, { useEffect, useState } from 'react';
import { countLabel } from '../../../../lib/format/countLabel.mjs';
import { authedFetch, getAccessToken } from '../../../../lib/authUtils';
import { academyRewardReceiptText } from '../../../../lib/academy/rewardReceipts.mjs';

export const CHAMPION_RUN_API = '/api/training/academy/felt-champion-run';

const SUITS = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_NAMES = {s:'spades', h:'hearts', d:'diamonds', c:'clubs'};
const RANK_NAMES = {A:'Ace', K:'King', Q:'Queen', J:'Jack'};
const RED = new Set(['h', 'd']);
const ACTION_NAMES = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' };

function Card({ code }) {
  const rank = code.slice(0, -1).replace('T', '10');
  const suit = code.slice(-1);
  return (
    <span role="img" aria-label={`${RANK_NAMES[rank] || rank} of ${SUIT_NAMES[suit]}`}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 40, height: 52,
        padding: '0 6px', borderRadius: 6, background: '#F8FAFC', fontWeight: 800, fontSize: 18,
        color: RED.has(suit) ? '#DC2626' : '#0F172A',
      }}
    >
      {rank}{SUITS[suit] || suit}
    </span>
  );
}

function CardRow({ cards, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {cards.map((code) => <Card key={code} code={code} />)}
    </div>
  );
}

const panel = {
  padding: 16, borderRadius: 8, background: 'rgba(15, 23, 42, 0.9)',
  border: '1px solid rgba(56, 189, 248, 0.35)', display: 'grid', gap: 12, color: '#E2E8F0',
};
const actionButton = { minHeight: 48, flex: '1 1 30%', fontWeight: 800 };

export default function FeltLabChampionRun({ onComplete }) {
  const [phase, setPhase] = useState('intro');
  const [run, setRun] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [message, setMessage] = useState('');

  const [signedIn, setSignedIn] = useState(null);
  useEffect(() => { setSignedIn(Boolean(getAccessToken())); }, []);

  const post = (body) => authedFetch(CHAMPION_RUN_API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }));

  const start = () => {
    setPhase('loading');
    setMessage('');
    post({ action: 'start' })
      .then(({ ok, data }) => {
        if (!ok || !data?.success || !Array.isArray(data.spots)) {
          setMessage(data?.error || 'The Champion Run Could Not Start. Try Again.');
          setPhase('intro');
          return;
        }
        setRun(data);
        setAnswers([]);
        setPhase('playing');
      })
      .catch(() => { setMessage('The Champion Run Could Not Start. Try Again.'); setPhase('intro'); });
  };

  const submit = (finalAnswers) => {
    setPhase('submitting');
    post({ action: 'submit', token: run.token, answers: finalAnswers })
      .then(({ ok, data }) => {
        if (!ok || !data?.success) {
          setMessage(data?.error || 'Your Answers Could Not Be Graded. Try Again.');
          setPhase('retry');
          return;
        }
        setReceipt(data);
        setPhase('result');
        if (onComplete) onComplete(data);
      })
      .catch(() => { setMessage('Your Answers Could Not Be Graded. Try Again.'); setPhase('retry'); });
  };

  const choose = (action) => {
    const next = [...answers, action];
    setAnswers(next);
    if (next.length >= run.spots.length) submit(next);
  };

  if (signedIn === null) {
    return <section data-felt-champion-run="loading" style={panel}><p role="status" style={{ margin: 0 }}>Loading Champion Run…</p></section>;
  }

  if (!signedIn) {
    return (
      <section data-felt-champion-run="guest" style={panel}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Champion Run</h2>
        <p style={{ margin: 0 }}>Sign In To Play A Graded Champion Run.</p>
      </section>
    );
  }

  if (phase === 'intro' || phase === 'loading') {
    return (
      <section data-felt-champion-run="intro" aria-labelledby="felt-champion-h" style={panel}>
        <h2 id="felt-champion-h" style={{ margin: 0, fontSize: 18 }}>Champion Run</h2>
        <p style={{ margin: 0, lineHeight: 1.5 }}>
          Fifteen Spots From The Felt Lab, Graded By The Server. No Coaching Until The End. Get 12 Right To Earn The
          Felt Lab Champion Badge And A One-Time Diamond Reward. Three Runs Per Day.
        </p>
        {message && <p role="alert" style={{ margin: 0, color: '#FCA5A5' }}>{message}</p>}
        <button type="button" className="sd-button" style={{ minHeight: 48 }} onClick={start} disabled={phase === 'loading'}>
          {phase === 'loading' ? 'Dealing Spots…' : 'Start Champion Run'}
        </button>
      </section>
    );
  }

  if (phase === 'submitting' || phase === 'retry') {
    return (
      <section data-felt-champion-run="submitting" style={panel}>
        <p role="status" style={{ margin: 0 }}>{phase === 'submitting' ? 'Grading Your Run…' : message}</p>
        {phase === 'retry' && (
          <button type="button" className="sd-button" style={{ minHeight: 48 }} onClick={() => submit(answers)}>Send Answers Again</button>
        )}
      </section>
    );
  }

  if (phase === 'result' && receipt) {
    const reward = receipt.badgeAwarded;
    return (
      <section data-felt-champion-run="result" aria-labelledby="felt-champion-result-h" style={panel}>
        <h2 id="felt-champion-result-h" style={{ margin: 0, fontSize: 18 }}>
          {receipt.passed ? 'Champion Run Passed' : 'Champion Run Not Passed'}
        </h2>
        <p style={{ margin: 0, fontWeight: 800 }}>
          {receipt.correctCount} Of {receipt.totalCount} Right ({receipt.accuracyPct}%). Pass Mark: {receipt.passMark.correct} Of {receipt.passMark.total}.
        </p>
        {reward && <p data-felt-champion-reward style={{ margin: 0, color: '#BAE6FD' }}>{academyRewardReceiptText(reward)}</p>}
        <p style={{ margin: 0, color: '#94A3B8' }}>Runs Left Today: {receipt.attemptsLeft}</p>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
          {receipt.review.map((row) => (
            <li key={row.index}>
              <strong style={{ color: row.correct ? '#BAE6FD' : '#FCA5A5' }}>
                {row.correct ? 'Right' : 'Missed'}
              </strong>
              {' · '}Your Action: {run?.spots?.[row.index]?.options.find(option => option.action === row.answer)?.label || ACTION_NAMES[row.answer] || 'None'}
              {!row.correct && <> · Best: {row.bestActions.map(a => run?.spots?.[row.index]?.options.find(option => option.action === a)?.label || ACTION_NAMES[a] || a).join(' Or ')}</>}
              <div style={{ fontSize: 13, color: '#CBD5E1' }}>{row.feedback}</div>
            </li>
          ))}
        </ol>
        {receipt.attemptsLeft > 0 && (
          <button type="button" className="sd-button" style={{ minHeight: 48 }} onClick={start}>Start Another Champion Run</button>
        )}
      </section>
    );
  }

  const spot = run.spots[answers.length];
  return (
    <section data-felt-champion-run="playing" aria-labelledby="felt-champion-spot-h" style={panel}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <h2 id="felt-champion-spot-h" style={{ margin: 0, fontSize: 17 }}>
          Spot {answers.length + 1} Of {run.spots.length}
        </h2>
        <span style={{ color: '#BAE6FD', fontWeight: 700 }}>{spot.table}</span>
      </div>
      <p style={{ margin: 0, color: '#94A3B8' }}>
        {spot.streetLabel} · You: {spot.heroPos} · {spot.villainName}: {spot.villainPos}
        {spot.variant === 'plo' ? ' · Pot Limit Omaha' : ''}
      </p>
      <CardRow cards={spot.heroCards} label="Your Cards" />
      {spot.board.length > 0 && <CardRow cards={spot.board} label="Shared Cards" />}
      <p style={{ margin: 0, lineHeight: 1.5 }}>{spot.situation}</p>
      {spot.toCall > 0 && <p style={{ margin: 0, fontWeight: 700 }}>To Call: {countLabel(spot.toCall, 'Chip')}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {spot.options.map((option) => (
          <button key={option.action} type="button" className="sd-button" data-champion-action={option.action}
            style={actionButton} onClick={() => choose(option.action)}>
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
