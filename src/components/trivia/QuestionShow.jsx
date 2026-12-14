import React, { useEffect, useRef, useState } from 'react';
import * as sound from '../../lib/trivia/triviaAudio';
import { triggerTriviaHaptic } from '../../lib/trivia/triviaHaptics';
import { playQuizClip, playQuestion, questionSeconds, questionStage, readingDuration } from '../../lib/trivia/questionShow.mjs';
import styles from './QuestionShow.module.css';

function preference(key, fallback) {
    try { return JSON.parse(localStorage.getItem('trivia-show-' + key) ?? 'null') ?? fallback; }
    catch { return fallback; }
}

function save(key, value) {
    try { localStorage.setItem('trivia-show-' + key, JSON.stringify(value)); }
    catch { /* Private browsing still supports this round. */ }
}

// The caller keeps ownership of locked answers, retries and settlement.
// An existing match/round deadline is never extended by an audio callback.
export function useQuestionRace({ mode, question, sessionId, level, active, locked, onExpire, external = false }) {
    const id = question?.id ?? question?.position;
    const prompt = question?.question;
    const key = active && id && prompt ? JSON.stringify([mode, sessionId, id]) : '';
    const seconds = questionSeconds(mode, level);
    const [clock, setClock] = useState(null);
    const [voice, setVoice] = useState(true);
    const [music, setMusic] = useState(false);
    const [silent, setSilent] = useState(false);
    const [progress, setProgress] = useState(0);
    const silentRead = useRef(null);
    const [caption, setCaption] = useState(false);
    const [enabled, setEnabled] = useState(false);

    const fired = useRef(null);
    const expire = useRef(onExpire);
    useEffect(() => { expire.current = onExpire; });
    useEffect(() => {
        setVoice(preference('voice', true));
        setMusic(preference('music', false));
        setSilent(sound.isMuted());
        setEnabled(true);
        return sound.onMuteChange(setSilent);
    }, []);
    const current = clock?.key === key ? clock : null;
    const reading = Boolean(key && !locked && !current);
    useEffect(() => {
        if (!key) {
            silentRead.current = null;
            fired.current = null;
            setClock(null);
            return;
        }
        if (!enabled || !reading) return;
        let live = true;
        let cancel = () => {};
        let delay;
        let captionInterval;
        const storage = 'window-' + mode;
        if (fired.current !== key) fired.current = null;
        const previous = sessionId && !external ? preference(storage, null) : null;
        const resume = previous?.key === key && Number.isFinite(previous.end);
        const begin = () => {
            if (!live) return;
            live = false;
            clearTimeout(delay);
            cancel();
            const end = resume ? previous.end : Date.now() + seconds * 1000;
            const next = { key, end, left: Math.min(seconds, Math.max(0, Math.ceil((end - Date.now()) / 1000))) };
            if (sessionId && !external && !resume) save(storage, next);
            setClock(next);
            if (!resume && !silent) sound.playDealerClick();
        };

        setProgress(0);
        setCaption(false);
        const readSilently = () => {
            if (!live) return;
            silentRead.current = key;
            setCaption(true);
            const duration = readingDuration(prompt);
            const started = Date.now();
            const update = setInterval(() => setProgress(Math.min(1, (Date.now() - started) / duration)), 125);
            captionInterval = update;
            delay = setTimeout(begin, duration);
        };
        if (resume) begin();
        else if (!voice || silent || silentRead.current === key) readSilently();
        else if (mode === 'preview') cancel = playQuizClip(prompt, begin, readSilently, setProgress);
        else cancel = playQuestion(prompt, begin, readSilently, setProgress);
        return () => { live = false; cancel(); clearTimeout(delay); clearInterval(captionInterval);  };
    }, [enabled, key, reading, prompt, seconds, sessionId, mode, voice, silent, external]);

    const end = current?.end;

    useEffect(() => {
        if (external || !key || !end || locked) return;
        let handle;
        const tick = () => {
            const left = Math.max(0, Math.min(seconds, Math.ceil((end - Date.now()) / 1000)));
            setClock(old => old?.key === key && old.left !== left ? { ...old, left } : old);
            if (!left) clearInterval(handle);
            if (!left && fired.current !== key) {
                fired.current = key;
                if (expire.current && !sound.isMuted()) sound.wrongBuzz();
                expire.current?.();
            }
        };
        handle = setInterval(tick, 125);
        tick();
        document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(handle); document.removeEventListener('visibilitychange', tick); };
    }, [key, end, locked, external, seconds]);

    return {
        key, mode, seconds, reading, progress, caption, locked, silent, voice, music,
        left: current?.left ?? seconds, external,

        changeVoice: () => { save('voice', !voice); setVoice(!voice); },
        changeMusic: () => { sound.unlockTriviaAudio(); save('music', !music); setMusic(!music); },
    };
}

export default function QuestionShow({ race, remaining, streak = 0, outcome, index = 0, total }) {
    const { mode, key, locked, reading, seconds, music, silent } = race;
    const left = remaining ?? race.left;
    const stage = questionStage(mode);
    const urgent = !reading && !locked && left <= 5;
    const final = total > 1 && index === total - 1;
    const [best, setBest] = useState(0);
    const previous = useRef(null);
    useEffect(() => {
        if (!key || !locked || !outcome || !streak) return;
        const record = preference('streak-' + mode, 0);
        if (streak > record) save('streak-' + mode, streak);
        setBest(Math.max(streak, record));
    }, [key, locked, outcome, streak, mode]);
    useEffect(() => {
        if (!key || silent || locked || reading || !music || left <= 0) return;
        let beat = 0;
        const interval = setInterval(() => {
            if (!document.hidden) sound.raceMusicBeat(beat++, urgent);
        }, urgent ? 265 : 510);
        return () => clearInterval(interval);
    }, [key, silent, locked, reading, music, urgent, left <= 0]);
    useEffect(() => {
        if (!key || silent || locked || reading || left <= 0 || (race.external && mode !== 'tournaments')) return;
        const tick = key + ':' + left;
        if (previous.current === tick) return;
        previous.current = tick;
        if (left <= 5) {
            sound.clockHeartbeatTick(left);
            triggerTriviaHaptic(left <= 3 ? 'lock' : 'tap');
        } else if (left <= 15 && sound.isShotClockTicksEnabled()) sound.timerTick();
    }, [key, left, reading, locked, silent, race.external, mode]);
    if (!key) return null;
    const fraction = Math.max(0, Math.min(1, left / seconds));
    return (
        <div className={styles.show} data-show={stage} data-urgent={urgent} data-phase={locked ? 'locked' : reading ? 'read' : 'race'}
            style={{ '--fraction': fraction, '--spoken': race.progress }}>
            <div className={styles.scene} key={key}>
                <div className={styles.caption}>
                    {locked ? (outcome === true ? 'Correct' : outcome === false ? 'Missed' : 'Locked')
                        : reading ? (race.caption ? 'Read The Question' : 'On Air')
                        : mode === 'pvp' ? (left ? 'Speed Target' : 'Keep Playing')
                        : final ? 'Final Question' : stage === 'table' ? 'Final Table' : stage === 'duel' ? 'Heads Up' : 'Beat The Clock'}
                </div>
                <strong role="timer" aria-live="off" className={styles.clock}>
                    {locked ? (outcome === false ? '×' : '✓') : reading ? '•••' : (stage === 'sprint' ? '00:' : '') + String(left).padStart(2, '0')}
                </strong>
                <div className={styles.meter} aria-hidden="true"><i /></div>
                {streak >= 2 && <span className={styles.streak}>{streak} In A Row{best > 0 ? ' · Best ' + best : ''}</span>}
            </div>
            <div className={styles.controls}>
                <button type="button" disabled={silent || (reading && race.caption)} aria-pressed={race.voice} onClick={race.changeVoice}>
                    {silent ? 'Muted' : race.voice ? 'Voice On' : 'Voice Off'}
                </button>

                <button type="button" disabled={silent} aria-pressed={music} onClick={race.changeMusic}>
                    {music && !silent ? 'Music On' : 'Music Off'}
                </button>
            </div>
        </div>
    );
}
