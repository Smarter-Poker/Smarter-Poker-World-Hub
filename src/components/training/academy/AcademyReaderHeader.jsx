import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Menu, X } from 'lucide-react';
import AcademyCourseNav from './AcademyCourseNav';
import AcademyCourseLanguageToggle from './AcademyCourseLanguageToggle';
import styles from './AcademyReaderHeader.module.css';

const ReportedSpotPreview = dynamic(
  () => import('./AcademySpotReport').then((m) => m.ReportedSpotPreview),
  { ssr: false }
);

// `courseLang` and `onCourseLangChange` show the English / Spanish course
// text switch under the bar, outside the menu, so it is one tap away.
export default function AcademyReaderHeader({ children, courseReference, courseLang, onCourseLangChange }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    // Fragment links, including reports, can navigate without remounting the reader.
    const dismissOnNavigation = () => {
      if (dialog.current?.open) dialog.current.close();
    };
    window.addEventListener('hashchange', dismissOnNavigation);
    window.addEventListener('popstate', dismissOnNavigation);
    return () => {
      window.removeEventListener('hashchange', dismissOnNavigation);
      window.removeEventListener('popstate', dismissOnNavigation);
    };
  }, [open]);
  function openMenu() {
    dialog.current.showModal();
    setOpen(true);
  }
  function closeMenu() {
    dialog.current.close();
  }
  return <>
    <header className={styles.bar}>
      <Link href="/hub/poker-academy" className={styles.home} prefetch={false}>
        <ArrowLeft aria-hidden="true" size={17} /> Poker Academy
      </Link>
      <button type="button" ref={trigger} className={styles.toggle}
        data-training-raw-control="true" aria-haspopup="dialog" aria-controls="academy-reader-menu"
        aria-expanded={open} onClick={openMenu}>
        <Menu aria-hidden="true" size={18} /> {courseLang === 'es' ? 'Menú del curso' : 'Course Menu'}
      </button>
    </header>
    {typeof onCourseLangChange === 'function' && <div className={styles.language}>
      <AcademyCourseLanguageToggle lang={courseLang} onChange={onCourseLangChange} />
    </div>}
    <dialog id="academy-reader-menu" ref={dialog} aria-labelledby="academy-reader-menu-title" className={styles.dialog}
      onClick={event => {
        if (event.target.closest('a[href], [data-close-reader-menu]')) closeMenu();
      }}
      onClose={() => { setOpen(false); trigger.current?.focus({ preventScroll: true }); }}>
      <div className={styles.top}>
        <h2 id="academy-reader-menu-title">{courseLang === 'es' ? 'Menú del curso' : 'Course Menu'}</h2>
        <button type="button" className="sd-button" aria-label={courseLang === 'es' ? 'Cerrar el menú del curso' : 'Close Course Menu'} onClick={closeMenu}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <AcademyCourseNav activeTab="chapters" />
      <div className={styles.tools}>
        {open && children}
        {courseReference}
      </div>
    </dialog>
    <ReportedSpotPreview />
  </>;
}
