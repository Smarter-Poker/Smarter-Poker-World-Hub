import React, { useEffect, useRef, useState } from 'react';
import { academyMediaCoordinator } from '../../../lib/academy/academyMediaCoordinator.mjs';
import { loadVoiceManifest, voiceManifestUrl, pageVoiceTimings, pageVoiceUrl, voiceLangFor } from '../../../lib/academy/lessonVoice.mjs';
import { lessonIdForAuthoredKey } from '../../../content/academy/activities/authoredKey.mjs';
import scenes from '../../../content/academy/openerScenes.json';
import { readAlongPlan, voiceHashFromUrl } from '../../../lib/academy/readAlong.mjs';
// The server only emits a loading status. Keep the canvas renderer and its
// environment assets out of the server compilation and the normal movie path.
import { loadFilmStudio } from './loadFilmStudio.mjs';
import { masterUrl } from './masterUrl.mjs';
import dynamic from 'next/dynamic';
import FilmStudy from './FilmStudy';
import { filmCues } from '../../../lib/academy/filmStudy.mjs';
import styles from './PageFilm.module.css';

const AcademySeatView = dynamic(() => import('./AcademySeatView'), { ssr: false });

function LiveScene({ topic, page, index, lang }) {
  const canvas = useRef(null);
  const audio = useRef(null);
  const [cues, setCues] = useState([]);
  const [diagram, setDiagram] = useState(null);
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
          if (signal.aborted || !loadFilmStudio) return;
          const { filmPlan, studio } = await loadFilmStudio();
          if (signal.aborted) return;
          setCues(filmCues(page,language,url,track.duration,timings));
          const plan = filmPlan(page,language,url,track.duration,timings,topic);
          if (plan.seats) setDiagram({ seats: plan.seats, active: plan.active });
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
    {diagram && beat && !beat.cards.length && !beat.count && !failed && <AcademySeatView {...diagram} />}
    <div className={styles.stage} hidden={failed || Boolean(diagram && beat && !beat.cards.length && !beat.count)}>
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
    {beat && !failed && <FilmStudy cues={cues} media={audio} language={language} topic={topic} index={index} />}
  </div>;
}

function Movie({url,page,lang,topic,index,onFallback,voice,timings}) {
  const [cues,setCues]=useState([]);
  const video=useRef(null);
  useEffect(()=>{
    const track=video.current;
    const media=academyMediaCoordinator();
    const id='film-'+topic+'-'+index;
    const pause=()=>track.pause();
    const unregister=media.register(id,{
      kind:'video',silence:pause,
      metadata:{title:page.title,artist:'Smarter.Poker',album:'Poker Academy'},
      handlers:{play:()=>track.play().catch(onFallback),pause,stop:pause},
    });
    const playing=()=>media.setPlaying(id,true);
    const paused=()=>media.setPlaying(id,false);
    const ready=()=>setCues(filmCues(page,lang,voice,track.duration,timings));
    track.addEventListener('loadedmetadata',ready);
    track.addEventListener('play',playing);
    track.addEventListener('pause',paused);
    track.addEventListener('error',onFallback);
    track.src=url+'#t=0.01';
    return ()=>{
      track.removeEventListener('loadedmetadata',ready);
      track.removeEventListener('error',onFallback);
      track.removeEventListener('play',playing);
      track.removeEventListener('pause',paused);
      pause();
      unregister();
      track.removeAttribute('src');
      track.load();
    };
  },[url,page,topic,index,onFallback,lang,voice,timings]);
  return <div className={styles.player}>
    <video ref={video} className={styles.movie} controls playsInline preload="metadata"
      aria-label={(lang==='es'?'Vídeo con subtítulos · ':'Captioned film · ')+page.title} />
    <FilmStudy cues={cues} media={video} language={lang} topic={topic} index={index} />
  </div>;
}

function PageScreen(props) {
  const {topic,index,lang,page}=props;
  const [file,setFile]=useState(undefined);
  const fallback=React.useCallback(()=>setFile(null),[]);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const lesson=lessonIdForAuthoredKey(topic);
    if (motion.matches || !lesson || !/^[a-z0-9-]+$/.test(topic)) {
      fallback();
      return;
    }
    motion.addEventListener('change',fallback,{signal});
    Promise.all([
      loadVoiceManifest(voiceManifestUrl(lesson)),
      fetch('/academy/films/'+topic+'.json',{signal}).then(res=>res.ok?res.json():null),
    ]).then(([manifest,entries])=>{
      if(signal.aborted || motion.matches)return;
      const language=voiceLangFor(lesson,lang);
      const voice=pageVoiceUrl(manifest,lesson,index,language);
      // Check that the current page still matches its recording.
      if (!voice || !readAlongPlan(page,language,voiceHashFromUrl(voice))) return fallback();
      const url=masterUrl(entries,index,language,voice);
      setFile(url ? {url,voice,lang:language,timings:pageVoiceTimings(manifest,lesson,index,language)} : null);
    }).catch(()=>{if(!signal.aborted)fallback()});
    return ()=>controller.abort();
  },[topic,index,lang,page,fallback]);
  if(file===undefined)return <span role="status">{lang==='es'?'Preparando la escena…':'Preparing the scene…'}</span>;
  return file?<Movie {...props} {...file} onFallback={fallback} />:<LiveScene {...props}/>;
}

export default function PageFilm(props){
  return <PageScreen key={[props.topic,props.index,props.lang].join('/')} {...props}/>;
}
