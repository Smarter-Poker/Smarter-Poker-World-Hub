import React, { useEffect, useState } from 'react';
import { calibration, confidenceKey, readRecall } from '../../../lib/academy/readerConfidence.mjs';
import ui from './AcademyLearningFeatures.module.css';

export default function ReviewConfidence({owner,lang}) {
  const [plan,setPlan] = useState(null);
  const es = lang === 'es';
  useEffect(() => {
    const key = confidenceKey(owner);
    let timer;
    function update() {
      clearTimeout(timer);
      const now = Date.now();
      const next = calibration(readRecall(key), now, lang);
      setPlan(next);
      if (next.nextAt > now) timer = setTimeout(update,Math.min(next.nextAt-now+100,2147483647));
    }
    update();
    window.addEventListener('focus',update);
    window.addEventListener('storage',update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus',update);
      window.removeEventListener('storage',update);
    };
  },[owner,lang]);
  if (!plan?.nextAt) return null;
  const date = new Date(plan.nextAt);
  const empty = es ? 'Sin respuestas' : 'No Answers Yet';
  const metrics = [
    [es ? 'Aciertos con confianza' : 'Confident And Correct',plan.sure ? plan.right+'/'+plan.sure : empty],
    [es ? 'Aciertos con dudas' : 'Unsure And Correct',plan.unsure ? plan.unsureRight+'/'+plan.unsure : empty],
    [es ? 'Errores con confianza' : 'Confident Misses',plan.confidentMisses],
    [es ? 'Para repasar' : 'Due Now',plan.due],
  ];
  return <section className={'sd-panel '+ui.panel} data-confidence-review="" aria-labelledby="confidence-title">
    <h3 className={ui.title} id="confidence-title">{es ? 'Confianza y precisión' : 'Confidence And Accuracy'}</h3>
    <p className={ui.lead}>{es ? 'Solo se cuentan las respuestas que calificaste en este dispositivo. La primera respuesta de cada repaso es la que cuenta.' : 'Only Questions You Rated On This Device Count. Each Review Uses Your First Answer.'}</p>
    <dl className={ui.tiles}>{metrics.map(([label,value])=><div key={label} className={ui.tile}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {plan.confidentMisses > 0 && <p className={ui.lead}>{es ? 'Al repasar un error que cometiste con confianza, identifica el dato que cambia tu decisión.' : 'When You Review A Confident Miss, Identify The Detail That Changes Your Decision.'}</p>}
    {plan.due > 0 ? <a className="sd-button sd-primary" style={{minHeight:44}} href={plan.target}>
      {es ? 'Repasar lección' : 'Review Lesson'} {plan.lesson}
    </a> : <p className={ui.lead}>{es ? 'Próximo repaso' : 'Next Review'} · <time dateTime={date.toISOString()}>
      {date.toLocaleString(es?'es':'en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
    </time></p>}
  </section>;
}
