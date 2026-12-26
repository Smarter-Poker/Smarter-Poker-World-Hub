import { useId, useRef } from 'react';
import { X } from 'lucide-react';
import styles from './BankrollHelp.module.css';
import { SD_HEADER_HELP_ICON } from '../smarterdesign/headerHelp';

export default function BankrollHelp({ title, guide, faqs = [], children, onTutorial }) {
  const dialog = useRef(null);
  const launchTutorial = useRef(false);
  const trigger = useRef(null);
  const id = useId();
  const close = () => dialog.current?.close();
  const steps = guide || (children ? [] : [`Review your ${title.toLowerCase()} here. Use the top actions to add supported records or return to the dashboard.`]);
  return (
    <>
      <button ref={trigger} type="button" className="sd-header-help" data-focus-custom="" aria-label={`Help For ${title}`} aria-haspopup="dialog" aria-controls={id}
        onClick={() => { if (!dialog.current.open) dialog.current.showModal(); }}>
        <img src={SD_HEADER_HELP_ICON} alt="Help And Guide" width="36" height="37" draggable={false} />
      </button>
      <dialog id={id} ref={dialog} className={styles.dialog} aria-labelledby={id + '-heading'}
        onClose={() => { trigger.current?.focus({ preventScroll: true }); if (launchTutorial.current) { launchTutorial.current = false; onTutorial?.(); } }}>
        <div className={styles.heading}>
          <h2 id={id + '-heading'}>{title} Help</h2>
          <button type="button" className={styles.close} aria-label="Close Help" onClick={close}><X size={20} aria-hidden="true" /></button>
        </div>
        <div className={styles.body}>
          {steps.map(step => <p key={step}>{step}</p>)}
          {onTutorial && <button type="button" className="sd-button" onClick={() => { launchTutorial.current = true; close(); }}>Page Tutorial</button>}
          {children}
          {faqs.length > 0 && <section aria-label="Frequently Asked Questions"><h3>Frequently Asked Questions</h3>{faqs.map(faq =>
            <details key={faq.question}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</section>}
        </div>
      </dialog>
    </>
  );
}
