import dynamic from 'next/dynamic';

const SpanishPractice = dynamic(() => import('./SpanishPractice'), {
  loading: () => <p role="status" lang="es">{'Cargando la práctica…'}</p>,
});

// The English view stays synchronous. Spanish loads its ungraded scenario
// copy only when a practice tool is actually open.
export default function PracticeLanguage({ lang, children }) {
  return lang === 'es' ? <SpanishPractice>{children}</SpanishPractice> : children;
}
