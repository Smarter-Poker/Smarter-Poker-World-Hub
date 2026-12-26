import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './TriviaReminderDock.module.css';

/**
 * A REMINDER NEVER MOVES THE PAGE (2026-12-26). The countdown can only be known
 * after the page has painted, so in the page's own flow it pushed everything
 * below it down 100 pixels or more, under a player about to tap an answer. It
 * floats above the footer instead; the page gets room at its end so nothing
 * stays covered.
 *
 * Several consoles on one page each mount the reminder. The first one shows it.
 */
const waiting = [];
const announce = () => waiting.forEach((entry, index) => entry.set(index === 0));

export default function TriviaReminderDock({ children }) {
    const [mine, setMine] = useState(false);
    const dock = useRef(null);

    useEffect(() => {
        const entry = { set: setMine };
        waiting.push(entry);
        announce();
        return () => {
            waiting.splice(waiting.indexOf(entry), 1);
            announce();
        };
    }, []);

    useEffect(() => {
        if (!mine) return undefined;
        const { body } = document;
        const before = body.style.paddingBottom;
        body.style.paddingBottom = `${(dock.current?.offsetHeight || 64) + 16}px`;
        return () => {
            body.style.paddingBottom = before;
        };
    }, [mine]);

    return mine
        ? createPortal(<div ref={dock} className={styles.dock} data-trivia-reminder-dock="true">{children}</div>, document.body)
        : null;
}
