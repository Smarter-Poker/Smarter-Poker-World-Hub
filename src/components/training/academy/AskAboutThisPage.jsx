import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import styles from './AskAboutThisPage.module.css';
import { getLessonMetaById } from '../../../content/academy/curriculum.js';
import { getActionLinksForLesson } from '../../../lib/academy/trainingBridge.mjs';

const JarvisBeginnerTutor = dynamic(() => import('./JarvisBeginnerTutor'), { ssr: false });

/** Starter questions for a single reader page. Stable, so the tutor does not reset. */
export const PAGE_PROMPTS = Object.freeze([
  'Explain this page like I am brand new',
  'Give me an example hand for this page',
  'What is the #1 beginner mistake here?',
]);

const SPANISH_PROMPTS = Object.freeze([
  'Explica esta página desde cero',
  'Dame un ejemplo',
  '¿Qué error debo evitar?',
]);

const SPANISH_LINKS = {
  'felt-lab': 'Practica En El Laboratorio',
  training: 'Entrena Esta Situación',
  glossary: 'Consulta El Glosario',
  clip: 'Ver El Video',
};

/** The Academy phase a lesson belongs to, from the curriculum; Course 2 reads as 1. */
export function phaseForLesson(lessonId) {
  const match = /^phase-([1-5])$/.exec(String(getLessonMetaById(lessonId)?.phaseId || ''));
  return match ? Number(match[1]) : 1;
}

/**
 * "Ask About This Page": on every teaching page of the reader, opens the
 * Academy tutor about exactly this page. The tutor API rebuilds the page from
 * the lesson itself on the server and explains it.
 */
export default function AskAboutThisPage({ lessonId, pageIndex, pageKind, pageTitle, lang = 'en' }) {
  const es = lang === 'es';
  const [open, setOpen] = useState(false);
  const sheetRef = useRef(null);
  const closeRef = useRef(null);
  const openerRef = useRef(null);
  useEffect(() => { setOpen(false); }, [lessonId, pageIndex, lang]);
  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') { setOpen(false); openerRef.current?.focus(); }
      if (event.key !== 'Tab') return;
      const items = sheetRef.current?.querySelectorAll('a[href], button:enabled, input:enabled, select:enabled');
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!lessonId || pageKind !== 'teaching' || !Number.isInteger(pageIndex)) return null;
  const close = () => { setOpen(false); openerRef.current?.focus(); };
  const actionLinks = getActionLinksForLesson({ lessonId, pageTitle });
  return (
    <>
      <div className={styles.row}>
        <button ref={openerRef} type="button" className={styles.ask} aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(true)} data-ask-about-page={pageIndex}>
          {es ? 'Pregunta Sobre Esta Página' : 'Ask About This Page'}
        </button>
      </div>
      {open && (
        <div className={styles.backdrop} onClick={close} onKeyDown={(event) => { if (event.key === 'Escape') close(); }} role="presentation">
          <section ref={sheetRef} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="ask-about-page-title"
            onClick={(event) => event.stopPropagation()}>
            <div className={styles.grab} aria-hidden="true" />
            <div className={styles.head}>
              <p id="ask-about-page-title" className={styles.context}>{es ? 'Sobre ' : 'Asking About: '}{pageTitle || (es ? 'Esta Página' : 'This Page')}</p>
              <button ref={closeRef} type="button" className={styles.close} onClick={close}>{es ? 'Cerrar' : 'Close'}</button>
            </div>
            {actionLinks.length > 0 && (
              <nav className={styles.actionLinks} aria-label={es ? 'Práctica Rápida' : 'Quick Practice Actions'} data-ask-action-links="">
                {actionLinks.map((item) => (
                  <Link key={item.kind} href={item.href} prefetch={false} className={styles.actionLink} onClick={close}>
                    {es ? SPANISH_LINKS[item.kind] : item.label}
                  </Link>
                ))}
              </nav>
            )}
            <JarvisBeginnerTutor lessonId={lessonId} phaseNumber={phaseForLesson(lessonId)} lessonTitle={pageTitle || ''}
              pageIndex={pageIndex} lang={lang} pagePrompts={es ? SPANISH_PROMPTS : PAGE_PROMPTS} defaultOpen />
          </section>
        </div>
      )}
    </>
  );
}
