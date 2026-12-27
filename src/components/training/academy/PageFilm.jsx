import React, { useEffect, useRef, useState } from 'react';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
import { loadVoiceManifest, voiceManifestUrl, pageVoiceTimings, pageVoiceUrl, voiceLangFor } from '../../../lib/academy/lessonVoice.mjs';
import { lessonIdForAuthoredKey } from '../../../content/academy/activities/authoredKey.mjs';
import scenes from '../../../content/academy/openerScenes.json';
import { filmPlan } from './filmPlan.mjs';
import { studio } from './filmStudio.mjs';
import styles from './PageFilm.module.css';

export default function PageFilm({ topic, page, index, lang }) {
  const canvas = useRef(null);
  const audio = useRef(null);
  const [beat, setBeat] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lesson = lessonIdForAuthoredKey(topic);
  const language = voiceLangFor(lesson,lang);
  const es = language === 'es';
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const track = audio.current;
    const surface = canvas.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const media = academyMediaCoordinator();
    const id = 'film-' + topic + '-' + index;
    let frame, draw, last;
    const pause = () => track.pause();
    const fail = () => {
      if (!signal.aborted) {
        pause();
        setFailed(true);
      }
    };
    const unregister = media.register(id,{
      kind:'video', silence:pause,
      metadata:{ title:page.title,artist:'Smarter.Poker',album:'Poker Academy' },
      handlers:{ play:() => track.play().catch(fail),pause,stop:pause },
    });
    function paint() {
      cancelAnimationFrame(frame);
      if (signal.aborted || !draw) return;
      const current = draw(track.currentTime,motion.matches);
      if (last !== current) setBeat(current);
      last = current;
      if (!track.paused && !motion.matches) frame = requestAnimationFrame(paint);
    }
    track.addEventListener('play',() => { media.setPlaying(id,true); paint(); },{signal});
    track.addEventListener('pause',() => { media.setPlaying(id,false); paint(); },{signal});
    track.addEventListener('seeked',paint,{signal});
    track.addEventListener('timeupdate',() => { if (motion.matches) paint(); },{signal});
    track.addEventListener('error',fail,{signal});
    surface.addEventListener('webglcontextlost',fail,{signal});
    motion.addEventListener('change',paint,{signal});
    loadVoiceManifest(voiceManifestUrl(lesson)).then(manifest => {
      if (signal.aborted) return;
      const url = pageVoiceUrl(manifest,lesson,index,language);
      if (!url) return fail();
      track.addEventListener('loadedmetadata',async () => {
        try {
          const timings = pageVoiceTimings(manifest,lesson,index,language);
          const plan = filmPlan(page,language,url,track.duration,timings);
          draw = await studio(surface,plan,'/images/smarterdesign/headers/'+scenes[topic]+'-scene.webp',signal);
          paint();
        } catch { fail(); }
      },{signal,once:true});
      track.src = url;
    }).catch(fail);
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      unregister();
      pause();
      track.removeAttribute('src');
      track.load();
    };
  },[lesson,topic,language,page,index,attempt]);
  return <div className={styles.player}>
    <div className={styles.stage} hidden={failed}>
      <canvas ref={canvas} aria-hidden="true" />
      {!beat && <span role="status">{es ? 'Preparando la escena…' : 'Preparing the scene…'}</span>}
      {beat && <div className={beat.cards.length ? styles.cards : styles.copy} aria-hidden="true">
        <strong>{beat.label?.length > 80 ? page.title : beat.label}</strong>
        {!beat.cards.length && beat.detail?.length <= 105 && beat.detail !== beat.label && <span>{beat.detail}</span>}
      </div>}
    </div>
    {failed ? <button data-training-raw-control="true" type="button" onClick={()=>{
      setFailed(false); setBeat(null); setAttempt(value=>value+1);
    }}>{es ? 'Reintentar vídeo' : 'Retry Video'}</button> : beat && <p>{beat.text}</p>}
    <audio ref={audio} preload="metadata" controls hidden={!beat || failed} aria-label={es ? 'Controles del vídeo' : 'Film controls'} />
  </div>;
}
