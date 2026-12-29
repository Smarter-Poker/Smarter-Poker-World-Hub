import { watchGuide } from '../../tutorials/pageGuideRoutes.mjs';
import styles from './InstallTutorialRow.module.css';

export default function InstallTutorialRow({ onClose }) {
  return (
    <section className={styles.panel} aria-label="Install The Web App">
      <a className={styles.title} href="/hub/install" onClick={() => onClose?.()}>
        <img src="/icons/smarter-crest-192.png" alt="" width={41} height={41} />
        <span>Install The Web App<small>Watch With Geeves</small></span>
        <span aria-hidden="true" className={styles.arrow}>›</span>
      </a>
      {['iPhone', 'Android'].map(phone => (
        <button
          type="button"
          key={phone}
          data-pa-verbatim={phone === 'iPhone' ? 'true' : undefined}
          aria-label={'Watch ' + phone + ' Web App Tutorial'}
          onClick={() => {
            onClose?.();
            watchGuide('hub-' + phone.toLowerCase());
          }}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="11" stroke="#a2dafa" strokeWidth="1.5" fill="#063867" />
            <path d="M10 6L18 12 10 18Z" fill="white" />
          </svg>
          {phone}
        </button>
      ))}
    </section>
  );
}
