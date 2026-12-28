/**
 * ZERO-TO-HERO POKER ACADEMY - PLAY WITHIN YOUR LIMITS
 * ===========================================================================
 * Route: /hub/poker-academy/play-within-your-limits
 *
 * The required page at the end of Course 1. A Course 1 graduate reads it and
 * saves a time limit and a loss limit before the Academy home offers "Take
 * Your First Seat". Five short pages (bankroll limits, a time limit and a
 * stop-loss, recognising tilt, when to stop), each with the Academy's
 * recorded voice (phrases.json, 'limits:<page>'), then the limits form and a
 * one-question tilt check. Content: src/content/academy/playWithinLimits.mjs.
 * ===========================================================================
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../src/components/ui/HubPageShell';
import AcademyShellHeader from '../../../src/components/training/academy/AcademyShellHeader';
import { authedFetch, getAccessToken } from '../../../src/lib/authUtils';
import films from '../../../src/content/academy/limitsFilms.json';
import { masterUrl } from '../../../src/components/training/academy/masterUrl.mjs';
import { PHRASE_VOICE_BASE, playPhrase, stopPhrase } from '../../../src/lib/academy/phraseVoice.mjs';
import {
  PLAY_LIMITS_PAGES,
  SESSION_MINUTE_CHOICES,
  STOP_LOSS_BUYIN_CHOICES,
  TILT_CHECK,
  playLimitsLabel,
  playLimitsPageNarration,
} from '../../../src/content/academy/playWithinLimits.mjs';
import ui from '../../../src/components/training/academy/AcademyLearningFeatures.module.css';

export default function PlayWithinYourLimitsPage() {
  const [signedIn, setSignedIn] = useState(null);
  const [saved, setSaved] = useState(null);
  const [minutes, setMinutes] = useState(60);
  const [buyins, setBuyins] = useState(2);
  const [tilt, setTilt] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState('');
  const doneRef = useRef(null);
  const currentFilm = useRef(null);
  const [unavailable, setUnavailable] = useState({});

  function startFilm(event) {
    const film = event.currentTarget;
    if (currentFilm.current !== film) currentFilm.current?.pause();
    currentFilm.current = film;
    stopPhrase();
    setSpeaking('');
  }

  useEffect(() => {
    const token = getAccessToken();
    setSignedIn(Boolean(token));
    if (!token) return () => stopPhrase();
    let live = true;
    authedFetch('/api/training/academy/play-limits')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!live || !data?.success || !data.limits) return;
        setSaved(data.limits);
        setMinutes(data.limits.sessionMinutes);
        setBuyins(data.limits.stopLossBuyins);
      })
      .catch(() => {});
    return () => { live = false; stopPhrase(); };
  }, []);

  function listen(page) {
    currentFilm.current?.pause();
    if (speaking === page.id) { stopPhrase(); setSpeaking(''); return; }
    setSpeaking(page.id);
    playPhrase({ key: `limits:${page.id}`, lang: 'en', text: playLimitsPageNarration(page), onEnd: () => setSpeaking('') });
  }

  async function save(event) {
    event.preventDefault();
    if (tilt !== TILT_CHECK.answerId) {
      setStatus(tilt ? 'Not Quite. ' + TILT_CHECK.feedback : 'Answer The Tilt Question First.');
      return;
    }
    setSaving(true);
    setStatus('');
    try {
      const res = await authedFetch('/api/training/academy/play-limits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionMinutes: minutes, stopLossBuyins: buyins, tiltAnswer: tilt }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.limits) {
        setSaved(data.limits);
        requestAnimationFrame(() => doneRef.current?.focus());
      } else {
        setStatus(data?.error || 'Your Limits Could Not Be Saved. Please Try Again.');
      }
    } catch {
      setStatus('Your Limits Could Not Be Saved. Please Try Again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SEOHead title="Play Within Your Limits | Poker Academy"
        description="Before Your First Real Session: Set A Bankroll, A Time Limit And A Loss Limit, Learn To Spot Tilt And Know When To Stop."
        canonical="/hub/poker-academy/play-within-your-limits" noindex />
      <HubPageShell className="training" maxWidth={820} header={<UniversalHeader />}>
        <main id="main" className="smarterdesign" data-academy-play-limits=""
          style={{ display: 'grid', gap: 14, paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          <AcademyShellHeader activeTab="home" pageTitle="Play Within Your Limits"
            helpContent={<p>Watch, Read Or Listen To Each Of The Five Pages. Then Save A Time Limit And A Loss Limit. Your First Seat Opens On The Academy Home Once They Are Saved.</p>} />

          <section className={`sd-panel ${ui.panel}`} aria-labelledby="limits-intro">
            <div className={ui.kicker}>Course 1 · Before Your First Seat</div>
            <h2 id="limits-intro" className={ui.title}>Plan At Home, Play With A Clear Head</h2>
            <p className={ui.lead}>Five Short Pages, About Three Minutes. Then Set The Two Limits You Will Bring To Every Session.</p>
          </section>

          {PLAY_LIMITS_PAGES.map((page, index) => (
            <section key={page.id} className={`sd-panel ${ui.panel}`} aria-labelledby={`limits-${page.id}`} data-limits-page={page.id}>
              <div className={ui.kicker}>Page {index + 1} Of {PLAY_LIMITS_PAGES.length}</div>
              <div className={ui.pageText}>
                <h2 id={`limits-${page.id}`}>{page.heading}</h2>
                {page.paragraphs.map((text) => <p key={text.slice(0, 32)}>{text}</p>)}
              </div>
              {!unavailable[page.id] ? (
                <video
                  aria-label={`Captioned Film · ${page.heading}`}
                  controls
                  playsInline
                  preload="none"
                  style={{display:'block',width:'100%',aspectRatio:'16 / 9',borderRadius:12,background:'#030912'}}
                  poster={`/academy/limits/limit${index}.webp`}
                  src={masterUrl(films, index, 'en', PHRASE_VOICE_BASE + '/en/' + films[index].en.voice + '.m4a')}
                  onPlay={startFilm}
                  onError={() => setUnavailable(prev => ({...prev, [page.id]:true}))}
                />
              ) : <p role="status">Film Unavailable. Listen Or Read Above.</p>}
              <div className={ui.actions}>
                <button type="button" className="sd-button" aria-pressed={speaking === page.id} onClick={() => listen(page)}>
                  {speaking === page.id ? 'Stop' : 'Listen'}
                </button>
              </div>
            </section>
          ))}

          {signedIn === false && (
            <section className={`sd-panel ${ui.panel}`}>
              <h2 className={ui.title}>Sign In To Save Your Limits</h2>
              <div className={ui.actions}>
                <a className="sd-button sd-primary" href="/auth/login?redirect=/hub/poker-academy/play-within-your-limits">Sign In</a>
              </div>
            </section>
          )}

          {signedIn && (
            <form className={`sd-panel ${ui.panel}`} onSubmit={save} aria-labelledby="limits-form">
              <div className={ui.kicker}>Your Plan</div>
              <h2 id="limits-form" className={ui.title}>Set Your Limits</h2>
              <div className={ui.selectRow} role="group" aria-labelledby="limits-minutes">
                <span id="limits-minutes">Time Limit Per Session</span>
                <div className={ui.options}>
                  {SESSION_MINUTE_CHOICES.map((value) => (
                    <button key={value} type="button" className="sd-button" aria-pressed={minutes === value} onClick={() => setMinutes(value)}>
                      {value} Min
                    </button>
                  ))}
                </div>
              </div>
              <div className={ui.selectRow} role="group" aria-labelledby="limits-buyins">
                <span id="limits-buyins">Stop-Loss Per Session</span>
                <div className={ui.options}>
                  {STOP_LOSS_BUYIN_CHOICES.map((value) => (
                    <button key={value} type="button" className="sd-button" aria-pressed={buyins === value} onClick={() => setBuyins(value)}>
                      {value} {value === 1 ? 'Buy-In' : 'Buy-Ins'}
                    </button>
                  ))}
                </div>
              </div>
              <fieldset className={ui.question}>
                <legend>{TILT_CHECK.prompt}</legend>
                <ul className={ui.choiceList}>
                  {TILT_CHECK.options.map((option) => (
                    <li key={option.id}>
                      <label className={ui.choice}>
                        <input type="radio" name="tilt-check" value={option.id} checked={tilt === option.id} onChange={() => setTilt(option.id)} />
                        <span>{option.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              {status && <p className={ui.status} role="alert">{status}</p>}
              <div className={ui.actions}>
                <button type="submit" className="sd-button sd-primary" disabled={saving}>
                  {saving ? 'Saving…' : saved ? 'Update My Limits' : 'Save My Limits'}
                </button>
              </div>
            </form>
          )}

          {saved && (
            <section className={`sd-panel ${ui.panel}`} aria-labelledby="limits-saved" data-limits-saved="">
              <div className={ui.kicker}>Saved</div>
              <h2 id="limits-saved" className={ui.title} tabIndex={-1} ref={doneRef}>Your Limits: {playLimitsLabel(saved)}</h2>
              <p className={ui.lead}>Bring Them To Every Session. Your First Seat And Your First Week At The Tables Are Waiting On The Academy Home.</p>
              <div className={ui.actions}>
                <Link className="sd-button sd-primary" href="/hub/poker-academy">Go To My First Seat</Link>
                <Link className="sd-button" href="/hub/training/academy/first-session-card">Print A First Session Card</Link>
              </div>
            </section>
          )}
        </main>
      </HubPageShell>
    </>
  );
}
