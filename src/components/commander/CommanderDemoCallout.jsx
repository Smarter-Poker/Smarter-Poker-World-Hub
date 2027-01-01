/**
 * The one way from any Club Commander page to the demo: see it, or ask for one.
 * Every page under /club-commander renders this near its top, pinned by
 * __tests__/a-demo-request-is-never-lost.law.test.mjs.
 */
import Link from 'next/link';
import { DEMO_FORM_HREF, DEMO_PAGE_PATH, DEMO_SOURCE_STORAGE_KEY } from '../../lib/growth/commanderDemoRequest.mjs';
import styles from './CommanderDemo.module.css';

const COPY = {
  en: { title: 'See Club Commander Running', line: 'Open The Sample Room Now, Or Have Us Walk You Through It.', see: 'See The Demo', ask: 'Ask For A Demo' },
  es: { title: 'Mira Club Commander En Marcha', line: 'Abre La Sala De Ejemplo O Pide Que Te La Mostremos.', see: 'Ver La Demo', ask: 'Pedir Una Demo' },
  pt: { title: 'Veja O Club Commander Funcionando', line: 'Abra A Sala De Exemplo Ou Peça Para Mostrarmos.', see: 'Ver A Demo', ask: 'Pedir Uma Demo' },
};

/** The form reads this back, so each request says which page it came from. */
function rememberPage() {
  try { window.sessionStorage.setItem(DEMO_SOURCE_STORAGE_KEY, window.location.pathname); } catch { /* the request still sends */ }
}

export default function CommanderDemoCallout({ lang = 'en' }) {
  const copy = COPY[lang] || COPY.en;
  return (
    <aside className={styles.callout} aria-label={copy.title} data-testid="commander-demo-callout">
      <p className={styles.words} style={{ margin: 0 }}>
        <b>{copy.title}</b>
        <span>{copy.line}</span>
      </p>
      <div className={styles.actions}>
        <Link href={DEMO_PAGE_PATH} prefetch={false} onClick={rememberPage} className={styles.primary}>{copy.see}</Link>
        <Link href={DEMO_FORM_HREF} prefetch={false} onClick={rememberPage} className={styles.button}>{copy.ask}</Link>
      </div>
    </aside>
  );
}
