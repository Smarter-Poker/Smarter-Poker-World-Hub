import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { getFreshAccessToken } from '../../lib/authUtils';
import { synthAudio } from '../../lib/SynthAudioEngine';
import BankrollImageHeader from '../bankroll/BankrollImageHeader';
import NextEasyTask from './NextEasyTask';
import SurveyAnswer from './SurveyAnswer';
import SurveyCelebration from './SurveyCelebration';
import { SURVEY_MINUTES, SURVEY_REWARD_DIAMONDS, QUALITY_FAIL_FINAL_MESSAGE, QUALITY_FAIL_MESSAGE } from '../../lib/playerSurvey/constants.mjs';
import { SLOW_DOWN_PROMPT, answeredTooFast } from '../../lib/playerSurvey/readingFloor.mjs';
import styles from './PlayerSurvey.module.css';

const wrap = 'smarterdesign ' + styles.wrap;
const panel = 'sd-panel ' + styles.panel;
const reward = SURVEY_REWARD_DIAMONDS.toLocaleString('en-US');
const warning = 'If You Rush Through Or Give Answers That Aren’t Genuine, You Won’t Receive The Diamond Reward.';
const scenes = {
  basics: ['About You', 'signup-id-badge-avatar'],
  devices: ['Your Tech', 'phone-diamond-chip-burst'],
  interests: ['Interests', 'glass-play-button-screen'],
  spending: ['Spending', 'shopping-bag-diamonds-chips'],
  poker: ['Your Game', 'card-backs-lightning-table'],
  grids: ['Play Habits', 'rising-chip-stacks-diamond'],
  open: ['Your Words', 'survey-opinion-chest-speech-bubbles'],
  site: ['The Hub', 'monitor-diamond-burst-skyline'],
};

function SurveyHeader({ section }) {
  const [title, art] = scenes[section] || ['Player Survey', 'survey-holo-clipboard-checkmarks'];
  return (
    <BankrollImageHeader art="player-survey" title={title} className={styles.hero}
      parent={section ? 'Player Survey' : 'Smarter.Poker'}
      artwork={{
        seal: '/images/smarterdesign/headers/training-session-notes-seal.webp',
        scene: '/images/micro-tasks/' + art + '@600.webp',
      }}
      helpContent={<>
        <p>Read Each Question And Answer In Your Own Words. Drag The Sliders Or Tap An Answer. Choose Save And Continue To Save Your Progress. You Can Return To Finish Later.</p>
        <p>{warning} A Passing Survey Earns {reward} Diamonds Once.</p>
        <p>Your Answers Stay Linked To Your Account. They Won’t Appear On Your Public Profile Or In Settings.</p>
      </>}
    />
  );
}

async function api(path, options = {}) {
  const token = await getFreshAccessToken();
  if (!token) throw new Error('Sign in to take the survey.');
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw Object.assign(new Error(payload?.error || 'Survey request failed.'), {
      questionId: payload?.questionId, reason: payload?.reason, status: response.status,
    });
  }
  return payload;
}

function complete(attemptNumber) {
  return api('/api/player-survey/complete', { method: 'POST', body: JSON.stringify({ attemptNumber }) });
}

function firstOpen(session) {
  const open = session.questions.findIndex((q) => session.answers?.[q.id] == null);
  return open < 0 ? session.questions.length - 1 : open;
}

export default function PlayerSurveyApp() {
  const [phase, setPhase] = useState('loading');
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState(null);
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slowDown, setSlowDown] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const shownAt = useRef(0);
  const slowedIds = useRef(new Set());
  const prompt = useRef(null);
  const questions = session?.questions || [];
  const question = questions[index];
  const answeredCount = questions.filter((item) => session.answers?.[item.id] != null).length;
  const answer = draft ?? session?.answers?.[question?.id] ??
    (question?.type === 'multi' ? [] : question?.type === 'grid' ? {} : '');

  function showAccessIssue(err) {
    if (err.reason === 'verify_phone' || err.reason === 'phone_changed') {
      setError(err.message);
      setPhase(err.reason);
      return true;
    }
    return false;
  }

  function showResult(done) {
    setResult(done);
    setPhase(done.passed ? 'done' : 'failed');
    setSession(null);
    setDraft(null);
    if (!done.passed) setError(done.message || QUALITY_FAIL_FINAL_MESSAGE);
  }

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const st = await api('/api/player-survey/status');
        if (cancelled) return;
        setStatus(st);
        if (!st.canStart && st.status === 'failed') {
          setPhase('failed');
          setError(st.retryAt ? QUALITY_FAIL_MESSAGE : QUALITY_FAIL_FINAL_MESSAGE);
          return;
        }
        const existing = st.rewarded || st.rewardPending ? null : await api('/api/player-survey/session');
        if (cancelled) return;
        if (st.rewarded || existing?.rewarded) {
          const source = st.rewarded ? st : existing;
          showResult({ passed: true, paid: true, alreadyPaid: true,
            totalSeconds: source.totalSeconds, creditedDiamonds: source.creditedDiamonds });
          return;
        }
        if (st.rewardPending || existing?.rewardPending || existing?.completionPending) {
          const collected = await complete();
          if (!cancelled) showResult(collected);
          return;
        }
        if (existing?.started && existing.questions?.length) {
          setSession(existing);
          setIndex(firstOpen(existing));
        }
        setPhase('consent');
      } catch (err) {
        if (!cancelled && !showAccessIssue(err)) {
          setError(err.message || 'Survey Could Not Load.');
          setPhase('error');
        }
      }
    }
    boot();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (phase !== 'survey' || !question) return;
    shownAt.current = Date.now();
    prompt.current?.focus({ preventScroll: true });
    prompt.current?.scrollIntoView({ block: 'nearest' });
  }, [phase, question]);

  function goTo(next) {
    setDraft(null);
    setSlowDown(false);
    setError('');
    setIndex(next);
  }

  async function startSurvey() {
    if (busy) return;
    if (soundEnabled) synthAudio.play('deal');
    setBusy(true);
    setError('');
    try {
      const started = await api('/api/player-survey/session', {
        method: 'POST', body: JSON.stringify({ consent: true }),
      });
      if (!started.questions?.length) throw new Error('Survey Could Not Be Started.');
      setSession(started);
      goTo(firstOpen(started));
      setPhase('survey');
    } catch (err) {
      if (showAccessIssue(err)) return;
      setError(err.message);
      if (err.status === 409) setPhase('error');
    } finally {
      setBusy(false);
    }
  }

  async function saveAndNext() {
    if (busy || !question) return;
    setError('');
    if (answeredTooFast(question, {
      shownAt: shownAt.current, now: Date.now(),
      alreadyAnswered: session.answers?.[question.id] != null,
      alreadyAsked: slowedIds.current.has(question.id),
    })) {
      slowedIds.current.add(question.id);
      setSlowDown(true);
      return;
    }
    setSlowDown(false);
    setBusy(true);
    let finishing = false;
    try {
      if (soundEnabled) synthAudio.play('deal');
      const saved = await api('/api/player-survey/answer', {
        method: 'POST',
        body: JSON.stringify({ attemptNumber: session.attemptNumber, questionId: question.id, value: answer }),
      });
      if (!saved.saved) throw new Error('Answer Could Not Be Saved.');
      if (index + 1 >= questions.length) {
        finishing = true;
        const done = await complete(session.attemptNumber);
        showResult({ ...done, questionCount: questions.length });
      } else {
        setSession({ ...session, answers: { ...session.answers, [question.id]: answer } });
        goTo(index + 1);
      }
    } catch (err) {
      if (showAccessIssue(err)) return;
      const at = questions.findIndex((item) => item.id === err.questionId);
      if (at >= 0 && at !== index) goTo(at);
      // A lost completion response can mean the attempt is already paid.
      // Read its status again before offering another action.
      if ((finishing && at < 0) || err.status === 409) setPhase('error');
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function collectReward() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (soundEnabled) synthAudio.play('button_click');
      showResult({ ...await complete(), questionCount: result.questionCount });
    } catch (err) {
      if (showAccessIssue(err)) return;
      setPhase('error');
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sound = (
    <button type="button" className={'sd-button ' + styles.sound} aria-label="Survey Sounds"
      aria-pressed={soundEnabled} disabled={busy} onClick={() => {
        setSoundEnabled(!soundEnabled);
        if (!soundEnabled) synthAudio.play('chips');
      }}>
      {soundEnabled ? <Volume2 aria-hidden="true" size={18} /> : <VolumeX aria-hidden="true" size={18} />}
      {soundEnabled ? 'Sound On' : 'Sound Off'}
    </button>
  );
  const issue = error && <p role="alert" className={styles.error}>{error}</p>;

  if (phase === 'loading') return <main className={wrap}><p role="status">Loading Survey...</p></main>;
  if (phase === 'verify_phone' || phase === 'phone_changed') return (
    <main className={wrap}>
      <SurveyHeader />
      <section className={panel}>
        {issue}
        {phase === 'verify_phone' ? (
          <a className="sd-button sd-primary" href="/hub/verify-phone?choice=phone&from=survey-check&next=%2Fhub%2Fplayer-survey">
            Verify Phone And Return
          </a>
        ) : <a className="sd-button sd-primary" href="/hub/help">Get Help</a>}
      </section>
    </main>
  );
  if (phase === 'error') return (
    <main className={wrap}>
      <section className={panel}>{issue}<button className="sd-button" type="button" onClick={() => window.location.reload()}>Check Survey Status</button></section>
    </main>
  );
  if (phase === 'consent') return (
    <main className={wrap} data-survey-screen="consent">
      <SurveyHeader />
      <section className={panel}>
        <div className={styles.line}>
          <div>
            <strong className={styles.reward}>{reward} Diamonds</strong>
            <p>{session ? answeredCount + ' Answers Saved' : 'About ' + SURVEY_MINUTES + ' Minutes'}</p>
          </div>
          {sound}
        </div>
        <div className={styles.notice}>
          <strong>{warning}</strong>
          <p>Read Each Question And Answer Honestly. Some Questions Check That You Are Reading. If You Fail, You Wait 24 Hours Before Your One Retake.</p>
        </div>
        <p>Tell Us About Your Background, Devices, Interests, Spending Ranges And Poker Play. We Save Your Answers Privately On Your Account To Personalize Offers, Suggest Tasks And Improve Smarter.Poker. We Never Sell This Data. Survey Matching With Partners Is A Separate Choice In Earn Diamonds And Stays Off Unless You Turn It On.</p>
        <p>A Verified Phone Is Required. One Survey Reward Per Account, Device And Verified Phone Number. We Check Device Cookies And A Private Code Derived From Your Verified Number To Prevent Repeat Rewards. Pass The Quality Check To Earn The Reward Once. Diamonds Are Play Money With No Cash Value.</p>
        <a className={styles.link} href="/privacy">Read The Privacy Policy</a>
        {' '}
        <a className={styles.link} href="/diamonds-terms">Read The Diamonds Terms</a>
        {issue}
        <button type="button" className="sd-button sd-primary" disabled={busy} onClick={startSurvey}>
          {busy ? 'Starting...' : session ? 'Resume Survey' : 'Agree And Start'}
        </button>
      </section>
    </main>
  );
  if (phase === 'failed') return (
    <main className={wrap} data-survey-screen="failed">
      <section className={panel}>
        <h1>Quality Check</h1>
        {issue}
        <p>No Diamonds Awarded.</p>
        {status?.retryAt && <p>Retake Opens After {new Date(status.retryAt).toLocaleString()}</p>}
        <a className="sd-button" href="/hub">Back To The Hub</a>
      </section>
    </main>
  );
  if (phase === 'done') {
    const phoneVerified = result?.phoneVerified ?? status?.phoneVerified;
    const invite = result?.inviteCode || status?.inviteCode;
    return (
      <main className={wrap} data-survey-screen="complete">
        {result?.paid ? (
          <SurveyCelebration result={result} soundEnabled={soundEnabled} questionCount={result.questionCount} />
        ) : (
          <section className={panel}>
            <h1>Reward Pending</h1>
            <p>{result?.message}</p>
            {result?.rewardPending && (
              <button type="button" className="sd-button sd-primary" disabled={busy} onClick={collectReward}>
                {busy ? 'Collecting...' : 'Collect 1,000 Diamonds'}
              </button>
            )}
          </section>
        )}
        {!phoneVerified && (
          <a href="/hub/verify-phone?choice=phone&from=player-survey" className="sd-button sd-primary">
            Verify Your Phone Now For Another 500 Diamonds
          </a>
        )}
        {result?.rewardPending ? null : <NextEasyTask />}
        <section className={panel}>
          <h2 className="sd-section-title">Refer A Friend, Get 10 Chips</h2>
          <p>Chips Pay After Your Friend Verifies Phone And Email And Joins The Kings Club. One Reward Per Friend. Self Referrals Do Not Pay.</p>
          {invite && <p>Your Invite Code: {invite}</p>}
          <a href="/hub/settings?section=privacy" className={styles.link}>Open Invite In Settings</a>
        </section>
      </main>
    );
  }

  return (
    <main className={wrap} data-survey-screen="question">
      <SurveyHeader section={question.section} />
      <section className={panel} aria-busy={busy}>
        <div className={styles.line}>
          <div>
            <strong>Question {index + 1} Of {questions.length}</strong>
            <p>{answeredCount} Saved</p>
          </div>
          {sound}
        </div>
        <div role="progressbar" aria-label="Answers Saved" aria-valuenow={answeredCount}
          aria-valuemin={0} aria-valuemax={questions.length} className={styles.track}>
          <div style={{ width: (answeredCount / questions.length) * 100 + '%' }} />
        </div>
        <fieldset key={question.id} disabled={busy} className={styles.step} aria-labelledby="survey-prompt">
          <h2 id="survey-prompt" ref={prompt} tabIndex={-1}>{question.prompt}</h2>
          {question.optional && <p>You May Choose Prefer Not To Say.</p>}
          <SurveyAnswer question={question} country={session.answers?.country} value={answer} onChange={(next) => {
            if (soundEnabled && !['open', 'text'].includes(question.type)) synthAudio.play('button_click');
            setDraft(next);
            setError('');
          }} />
        </fieldset>
        {slowDown && <p role="status" className={styles.notice}>{SLOW_DOWN_PROMPT}</p>}
        {issue}
        <div className={styles.actions}>
          {index > 0 && <button type="button" className="sd-button" disabled={busy} onClick={() => goTo(index - 1)}>Back</button>}
          <button type="button" className="sd-button sd-primary" disabled={busy} onClick={saveAndNext}>
            {busy ? 'Saving...' : index + 1 >= questions.length ? 'Finish Survey' : 'Save And Continue'}
          </button>
        </div>
      </section>
    </main>
  );
}
