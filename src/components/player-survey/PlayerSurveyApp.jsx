import { useEffect, useMemo, useRef, useState } from 'react';
import { getFreshAccessToken } from '../../lib/authUtils';
import NextEasyTask from './NextEasyTask';
import { SURVEY_MINUTES } from '../../lib/playerSurvey/constants.mjs';
import { SLOW_DOWN_PROMPT, answeredTooFast } from '../../lib/playerSurvey/readingFloor.mjs';

const wrap = { maxWidth: 720, margin: '0 auto', padding: '16px 16px 96px', color: '#f2f7ff', overflowWrap: 'anywhere' };
const card = {
  border: '1px solid rgba(134, 218, 255, 0.35)',
  background: 'rgba(8, 20, 40, 0.88)',
  borderRadius: 8,
  padding: 16,
  display: 'grid',
  gap: 12,
};
const btn = {
  minHeight: 44,
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.45)',
  background: 'linear-gradient(180deg, #1981ec, #0c55c0)',
  color: '#f4f8ff',
  cursor: 'pointer',
};
const ghost = { ...btn, background: 'rgba(8, 20, 40, 0.85)' };
const chip = {
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid rgba(134, 218, 255, 0.35)',
  background: 'rgba(8, 20, 40, 0.72)',
  color: '#f2f7ff',
  cursor: 'pointer',
  textAlign: 'left',
};
const chipOn = { ...chip, background: 'linear-gradient(180deg, #1981ec, #0c55c0)' };

async function tokenOrThrow() {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to take the survey.');
  return token;
}

async function api(path, options = {}) {
  const token = await tokenOrThrow();
  const response = await fetch(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(payload.error || 'Survey request failed.'), { questionId: payload.questionId });
  }
  return payload;
}

export default function PlayerSurveyApp() {
  const [phase, setPhase] = useState('loading');
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);
  const [collecting, setCollecting] = useState(false);
  const [slowDown, setSlowDown] = useState(false);
  const shownAt = useRef({ id: '', at: 0 });
  const slowedIds = useRef(new Set());

  const questions = session?.questions || [];
  const question = questions[index] || null;
  const progress = questions.length ? Math.round((index / questions.length) * 100) : 0;

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const st = await api('/api/player-survey/status');
        if (cancelled) return;
        setStatus(st);
        if (st.rewarded) {
          setPhase('done');
          setResult({ passed: true, paid: true, alreadyPaid: true, phoneVerified: st.phoneVerified, inviteCode: st.inviteCode });
          return;
        }
        if (st.rewardPending) {
          const collected = await api('/api/player-survey/complete', { method: 'POST', body: '{}' });
          if (cancelled) return;
          setResult(collected);
          setPhase('done');
          return;
        }
        if (!st.canStart && st.status === 'failed') {
          setPhase('failed');
          setError(st.retryAt ? "Some answers didn't pass our quality check. You can retake it in 24 hours." : "Some answers didn't pass our quality check.");
          return;
        }
        const existing = await api('/api/player-survey/session');
        if (cancelled) return;
        if (existing.started && existing.questions) {
          setSession(existing);
          const firstOpen = existing.questions.findIndex((q) => existing.answers?.[q.id] == null);
          setIndex(firstOpen < 0 ? existing.questions.length - 1 : firstOpen);
          setPhase('survey');
          return;
        }
        setPhase('consent');
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Survey Could Not Load.');
          setPhase('error');
        }
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!question) return;
    setDraft(session?.answers?.[question.id] ?? (question.type === 'multi' ? [] : question.type === 'grid' ? {} : question.type === 'slider' ? 5 : ''));
  }, [question, session]);

  // When this question came on screen. Saving another answer does not restart it.
  useEffect(() => {
    if (!question || shownAt.current.id === question.id) return;
    shownAt.current = { id: question.id, at: Date.now() };
    setSlowDown(false);
  }, [question]);

  const answeredCount = useMemo(() => Object.keys(session?.answers || {}).length, [session]);

  async function startSurvey() {
    setError('');
    try {
      const started = await api('/api/player-survey/session', {
        method: 'POST',
        body: JSON.stringify({ consent: true }),
      });
      setSession(started);
      setIndex(0);
      setPhase('survey');
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveAndNext() {
    if (!question) return;
    setError('');
    // One gentle word, the same for every question, before a rushed answer is saved.
    if (answeredTooFast(question, {
      shownAt: shownAt.current.at,
      now: Date.now(),
      alreadyAnswered: session?.answers?.[question.id] != null,
      alreadyAsked: slowedIds.current.has(question.id),
    })) {
      slowedIds.current.add(question.id);
      setSlowDown(true);
      return;
    }
    setSlowDown(false);
    try {
      await api('/api/player-survey/answer', {
        method: 'POST',
        body: JSON.stringify({ questionId: question.id, value: draft }),
      });
      const answers = { ...(session.answers || {}), [question.id]: draft };
      setSession({ ...session, answers });
      if (index + 1 >= questions.length) {
        const done = await api('/api/player-survey/complete', { method: 'POST', body: '{}' });
        setResult(done);
        setPhase(done.passed ? 'done' : 'failed');
        if (!done.passed) setError(done.message);
        return;
      }
      setIndex(index + 1);
    } catch (err) {
      // The server names the question that still needs an answer.
      const at = questions.findIndex((item) => item.id === err.questionId);
      if (at >= 0) setIndex(at);
      setError(err.message);
    }
  }

  async function collectReward() {
    if (collecting) return;
    setCollecting(true);
    setError('');
    try {
      setResult(await api('/api/player-survey/complete', { method: 'POST', body: '{}' }));
    } catch (err) {
      setError(err.message);
    } finally {
      setCollecting(false);
    }
  }

  if (phase === 'loading') return <main style={wrap}><p>Loading Survey...</p></main>;
  if (phase === 'error') return <main style={wrap}><p style={{ color: '#ff8a93' }}>{error}</p></main>;

  if (phase === 'consent') {
    return (
      <main style={wrap} data-survey-screen="consent">
        <section style={card}>
          <h1 style={{ margin: 0 }}>Smarter.Poker Player Survey</h1>
          <p style={{ color: '#bdd0e2', margin: 0 }}>
            This Survey Takes About {SURVEY_MINUTES} Minutes. We Save Your Answers To Your Profile To Personalize Offers, Suggested Micro Tasks, And Product Decisions. We Never Sell This Data.
          </p>
          <p style={{ color: '#bdd0e2', margin: 0 }}>
            We Ask About Demographics, Devices, Interests, Spending Ranges, And Your Poker Play. We Do Not Ask For Social Security Numbers, Government ID, Bank Or Card Numbers, Exact Income, Health, Biometrics, Sexual Orientation, Religion, Political Party, Or Criminal History.
          </p>
          <div>
            <strong>Before You Start</strong>
            <ul style={{ color: '#bdd0e2', margin: '6px 0 0', paddingLeft: 20 }}>
              <li>Read Each Question All The Way Through.</li>
              <li>Some Questions Check That You Are Reading.</li>
              <li>Answer Honestly. There Are No Wrong Opinions.</li>
              <li>If The Check Fails, You Wait 24 Hours Before Your One Retake.</li>
            </ul>
          </div>
          <p style={{ color: '#bdd0e2', margin: 0 }}>
            Completing A Quality Response Pays 1,000 Diamonds Once. Diamonds Are Play Money With No Cash Value. You Can View And Edit Your Answers Later In Settings.
          </p>
          <p style={{ margin: 0 }}>
            <a href="/privacy" style={{ color: '#86daff' }}>Read The Privacy Policy</a>
          </p>
          {error && <p style={{ color: '#ff8a93', margin: 0 }}>{error}</p>}
          <button type="button" style={btn} onClick={startSurvey}>Agree And Start</button>
        </section>
      </main>
    );
  }

  if (phase === 'failed') {
    return (
      <main style={wrap} data-survey-screen="failed">
        <section style={card}>
          <h1 style={{ margin: 0 }}>Quality Check</h1>
          <p>{error || "Some answers didn't pass our quality check. You can retake it in 24 hours."}</p>
          {status?.retryAt && <p style={{ color: '#bdd0e2' }}>Retake Opens After {new Date(status.retryAt).toLocaleString()}</p>}
        </section>
      </main>
    );
  }

  if (phase === 'done') {
    const phoneVerified = result?.phoneVerified ?? status?.phoneVerified;
    const invite = result?.inviteCode || status?.inviteCode;
    return (
      <main style={wrap} data-survey-screen="complete">
        <section style={card}>
          <h1 style={{ margin: 0 }}>Survey Complete</h1>
          <p>{result?.alreadyPaid ? 'Your 1,000 Diamonds Are In Your Balance.' : (result?.message || 'Thank you.')}</p>
          {result?.rewardPending && (
            <button type="button" style={btn} disabled={collecting} onClick={collectReward}>
              {collecting ? 'Collecting...' : 'Collect 1,000 Diamonds'}
            </button>
          )}
          {error && <p style={{ color: '#ff8a93', margin: 0 }}>{error}</p>}
          {!phoneVerified && (
            <a href="/hub/verify-phone?choice=phone&from=player-survey" style={{ ...btn, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
              Verify Your Phone Now For Another 500 Diamonds
            </a>
          )}
        </section>
        {result?.rewardPending ? null : <NextEasyTask />}
        <section style={{ ...card, marginTop: 24 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Refer A Friend, Get 10 Chips</h2>
            <p style={{ color: '#bdd0e2' }}>
              Chips Pay After Your Friend Verifies Phone And Email And Joins The Kings Club. One Reward Per Friend. Self Referrals Do Not Pay.
            </p>
            {invite && <p>Your Invite Code: {invite}</p>}
            <a href="/hub/settings?section=privacy" style={{ color: '#86daff', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>Open Invite And Survey Answers In Settings</a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main style={wrap} data-survey-screen="question">
      <section style={card}>
        <div style={{ color: '#bdd0e2' }}>Question {index + 1} Of {questions.length} · Saved {answeredCount}</div>
        <div style={{ height: 8, background: '#0b1a30', borderRadius: 8 }}>
          <div style={{ width: `${progress}%`, height: 8, background: '#1981ec', borderRadius: 8 }} />
        </div>
        <h1 style={{ margin: 0, fontSize: 22 }}>{question?.prompt}</h1>
        {question?.type === 'open' && <p style={{ color: '#bdd0e2', margin: 0 }}>Use At Least Three Words Of Your Own.</p>}
        {question?.optional && <p style={{ color: '#bdd0e2', margin: 0 }}>Optional. You May Choose Prefer Not To Say.</p>}

        {question?.type === 'single' && (question.options || []).map((option) => (
          <button key={option.id} type="button" style={draft === option.id ? chipOn : chip} onClick={() => setDraft(option.id)}>
            {option.label}
          </button>
        ))}

        {question?.type === 'multi' && (question.options || []).map((option) => {
          const selected = Array.isArray(draft) && draft.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              style={selected ? chipOn : chip}
              onClick={() => {
                const current = Array.isArray(draft) ? draft : [];
                setDraft(selected ? current.filter((id) => id !== option.id) : [...current, option.id]);
              }}
            >
              {option.label}
            </button>
          );
        })}

        {question?.type === 'slider' && (
          <label>
            {draft}
            <input
              type="range"
              min={question.min}
              max={question.max}
              value={Number(draft) || question.min}
              onChange={(event) => setDraft(Number(event.target.value))}
              style={{ width: '100%' }}
            />
          </label>
        )}

        {(question?.type === 'text' || question?.type === 'open') && (
          <textarea
            value={draft || ''}
            maxLength={question.maxLength || 280}
            onChange={(event) => setDraft(event.target.value)}
            rows={question.type === 'open' ? 4 : 2}
            style={{ width: '100%', minHeight: 44, fontSize: 16, padding: 8, borderRadius: 8 }}
          />
        )}

        {question?.type === 'grid' && (question.rows || []).map((row) => (
          <div key={row.id} style={{ display: 'grid', gap: 6 }}>
            <strong>{row.label}</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(question.columns || []).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  style={draft?.[row.id] === col.id ? chipOn : chip}
                  onClick={() => setDraft({ ...(draft || {}), [row.id]: col.id })}
                >
                  {col.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        {slowDown && <p role="status" style={{ color: '#86daff', margin: 0 }}>{SLOW_DOWN_PROMPT}</p>}
        {error && <p style={{ color: '#ff8a93', margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          {index > 0 && <button type="button" style={ghost} onClick={() => setIndex(index - 1)}>Back</button>}
          <button type="button" style={btn} onClick={saveAndNext}>
            {index + 1 >= questions.length ? 'Finish Survey' : 'Save And Continue'}
          </button>
        </div>
      </section>
    </main>
  );
}
