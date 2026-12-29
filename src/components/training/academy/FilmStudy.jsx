import React, { useEffect, useState } from 'react';
import { sentenceAtTime } from '../../../lib/academy/readAlong.mjs';
import { VOICE_RATES } from '../../../lib/academy/lessonVoice.mjs';
import { filmSpot, timeLabel } from '../../../lib/academy/filmStudy.mjs';
import { getAuthUser } from '../../../lib/authUtils';
import AcademySpotReport from './AcademySpotReport';
import styles from './PageFilm.module.css';

export default function FilmStudy({ media, cues, language, topic, index }) {
  const [active, setActive] = useState(-1);
  const [speed, setSpeed] = useState(1);
  const [issue, setIssue] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [playFailed, setPlayFailed] = useState(false);
  const es = language === 'es';
  useEffect(() => {
    const player = media.current;
    const sync = () => setActive(sentenceAtTime(cues, player.currentTime));
    const rate = () => setSpeed(player.playbackRate);
    const clear = () => setPlayFailed(false);
    sync();
    rate();
    player.addEventListener('timeupdate', sync);
    player.addEventListener('ratechange', rate);
    player.addEventListener('play', clear);
    return () => {
      player.removeEventListener('timeupdate', sync);
      player.removeEventListener('ratechange', rate);
      player.removeEventListener('play', clear);
    };
  }, [media, cues]);
  function jump(line) {
    const player = media.current;
    player.currentTime = line.start;
    player.play().catch(() => setPlayFailed(true));
  }
  function report(event) {
    const category = event.target.value;
    setIssue(category);
    if (!category) return setSnapshot(null);
    const player = media.current;
    player.pause();
    const now = player.currentTime;
    const line = cues[sentenceAtTime(cues, now)];
    setSnapshot(filmSpot(topic, index, language, now, line?.text, category));
  }
  return <section className={styles.study} data-film-study="" lang={language} aria-label={es ? 'Estudiar el vídeo' : 'Study This Film'}>
    <div className={styles.tools}>
      <button type="button" data-training-raw-control="true" disabled={!cues.length}
        onClick={() => jump(cues[active < 0 ? cues.length - 1 : active])}>
        {es ? 'Repetir frase' : 'Replay Sentence'}
      </button>
      <label>{es ? 'Velocidad' : 'Speed'}
        <select value={speed} onChange={e => { media.current.playbackRate = Number(e.target.value); }}>
          {[...new Set([...VOICE_RATES, 2, speed])].sort((a,b) => a-b).map(rate =>
            <option key={rate} value={rate}>{rate}×</option>)}
        </select>
      </label>
    </div>
    {playFailed && <p role="alert">{es ? 'Pulsa reproducir para continuar.' : 'Press Play To Continue.'}</p>}
    {cues.length > 0 && <details>
      <summary>{es ? 'Transcripción interactiva' : 'Interactive Transcript'}</summary>
      <ol className={styles.lines}>
        {cues.map((cue, i) => <li key={i}>
          <button type="button" data-training-raw-control="true" data-preserve-case="true"
            aria-current={i === active ? 'time' : undefined} onClick={() => jump(cue)}>
            <span>{timeLabel(cue.start)}</span><span>{cue.text}</span>
          </button>
        </li>)}
      </ol>
    </details>}
    <details onToggle={e => { if (!e.currentTarget.open) { setSnapshot(null); setIssue(''); } }}>
      <summary>{es ? 'Informar de un problema' : 'Report A Film Issue'}</summary>
      <label>{es ? '¿Qué problema encontraste?' : 'What Happened?'}
        <select value={issue} onChange={report}>
          <option value="">{es ? 'Elige una opción' : 'Choose An Issue'}</option>
          <option>{es ? 'El vídeo no se reproduce' : 'Playback Problem'}</option>
          <option>{es ? 'El audio y la imagen no coinciden' : 'Audio And Picture Disagree'}</option>
          <option>{es ? 'La explicación no está clara' : 'Unclear Explanation'}</option>
          <option>{es ? 'Parece haber un error de póker' : 'Possible Poker Error'}</option>
          <option>{es ? 'Error de pronunciación o traducción' : 'Pronunciation Or Translation'}</option>
        </select>
      </label>
      {snapshot && <div>
        <p data-preserve-case="true">{snapshot.label}</p>
        {getAuthUser()?.id ? <AcademySpotReport film key={snapshot.excerpt} {...snapshot} language={language} /> :
          <p>{es ? 'Inicia sesión para enviar el informe.' : 'Sign In To Send A Report.'}</p>}
      </div>}
    </details>
  </section>;
}
