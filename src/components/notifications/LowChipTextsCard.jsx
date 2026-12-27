import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import { LOW_CHIP_TEXTS_LABEL, LOW_CHIP_TEXTS_TERMS, LOW_CHIP_TEXTS_VERSION } from '../../config/lowChipTexts.mjs';
import styles from '../../../styles/LowChips.module.css';

const ask = async (init = {}) => {
    const res = await fetch('/api/notifications/low-chip-texts', {
        ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken() || ''}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Could Not Reach Your Settings. Try Again.');
    return body;
};

/** One choice, never checked for the player, saved only when they press Save. */
export default function LowChipTextsCard() {
    const [saved, setSaved] = useState(null);
    const [checked, setChecked] = useState(false);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let live = true;
        ask().then((b) => { if (live) { setSaved(b); setChecked(b.on); } }).catch((e) => { if (live) setNote(e.message); });
        return () => { live = false; };
    }, []);

    const save = async () => {
        setBusy(true);
        setNote('');
        try {
            const b = await ask({ method: 'POST', body: JSON.stringify({ on: checked, wordingVersion: LOW_CHIP_TEXTS_VERSION }) });
            setSaved(b);
            setChecked(b.on);
            setNote(b.on ? 'Saved. Texts Are On.' : 'Saved. Texts Are Off.');
        } catch (e) {
            setNote(e.message);
        } finally {
            setBusy(false);
        }
    };

    const ready = Boolean(saved?.phoneVerified);
    return (
        <section className={styles.card} aria-labelledby="low-chip-texts-title">
            <h2 id="low-chip-texts-title" className={styles.title}>Low Chips Texts</h2>
            <label className={styles.choice}>
                <input type="checkbox" checked={checked} disabled={!ready || busy} onChange={(e) => { setChecked(e.target.checked); setNote(''); }} aria-describedby="low-chip-texts-terms" />
                <span>{LOW_CHIP_TEXTS_LABEL}</span>
            </label>
            {saved && (ready
                ? <p className={styles.number}>Texts Go To Your Verified Number Ending In {saved.phoneEnding}.</p>
                : <p className={styles.number}><Link href="/hub/verify-phone">Verify Your Phone Number</Link> To Turn This On.</p>)}
            <p id="low-chip-texts-terms" className={styles.terms}>{LOW_CHIP_TEXTS_TERMS} <Link href="/terms">Terms And Privacy</Link></p>
            <div className={styles.row}>
                <button type="button" className={styles.blue} onClick={save} disabled={!ready || busy || checked === saved?.on}>{busy ? 'Saving' : 'Save My Choice'}</button>
                <span role="status" className={styles.note}>{note}</span>
            </div>
        </section>
    );
}
