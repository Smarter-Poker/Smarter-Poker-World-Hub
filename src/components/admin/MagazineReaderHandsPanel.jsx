/**
 * Reader hands review (Magazine Studio, admin newsletter page), Dan 2026-12-23.
 *
 * Every hand a player sent in, with the player's own words, the permission
 * they gave, and the box that would print if it is picked. An admin approves
 * or declines each hand and may pick ONE approved hand for the issue month.
 * Nothing prints without that pick, and nothing here sends anything to anyone.
 * The server allows these actions to a signed-in admin only
 * (/api/news/magazine-hands, readerHands.mjs decideReaderHandReview).
 */
import { useCallback, useEffect, useState } from 'react';
import styles from './MagazineOutreachPanel.module.css';

const STATUS_LABEL = {
    submitted: 'Waiting For Review',
    approved: 'Approved',
    declined: 'Declined',
    picked: 'Picked For The Issue',
};

async function readJson(res) {
    try {
        return await res.json();
    } catch {
        return {};
    }
}

export default function MagazineReaderHandsPanel({ token, issuePeriod }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState('');
    const [filter, setFilter] = useState('open');

    const load = useCallback(async () => {
        if (!token) return;
        setError('');
        try {
            const res = await fetch(`/api/news/magazine-hands?review=1&period=${encodeURIComponent(issuePeriod || '')}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'Reader Hands Could Not Load.');
            setData(body);
        } catch (err) {
            setError(err?.message || 'Reader Hands Could Not Load.');
        }
    }, [token, issuePeriod]);

    useEffect(() => {
        load();
    }, [load]);

    const review = async (hand, decision) => {
        if (decision === 'pick') {
            const ok =
                typeof window !== 'undefined' &&
                window.confirm(`Print ${hand.screenName}'s hand in the ${data?.period || issuePeriod} issue?\n\nIt prints exactly as shown under "Would Print".`);
            if (!ok) return;
        }
        setBusy(`${hand.id}-${decision}`);
        setError('');
        setNotice('');
        try {
            const res = await fetch('/api/news/magazine-hands', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'review', id: hand.id, decision, period: data?.period || issuePeriod }),
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'That Review Did Not Save.');
            setNotice(`${hand.screenName}: ${STATUS_LABEL[body?.submission?.status] || 'Saved'}.`);
            await load();
        } catch (err) {
            setError(err?.message || 'That Review Did Not Save.');
        } finally {
            setBusy('');
        }
    };

    const all = Array.isArray(data?.submissions) ? data.submissions : [];
    const shown = filter === 'open' ? all.filter((h) => h.status === 'submitted' || h.status === 'approved' || h.status === 'picked') : all;
    const picked = data?.picked || null;

    return (
        <div className="smarterdesign">
            <section className={`sd-panel ${styles.panel}`} aria-labelledby="magazine-reader-hands-title">
                <div className={styles.head}>
                    <div>
                        <p className={styles.eyebrow}>Waits For Your Review</p>
                        <h2 id="magazine-reader-hands-title" className={styles.title}>
                            Reader Hands
                        </h2>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className={`sd-button${filter === 'open' ? ' sd-primary' : ''}`}
                            aria-pressed={filter === 'open'}
                            onClick={() => setFilter('open')}
                        >
                            Open
                        </button>
                        <button
                            type="button"
                            className={`sd-button${filter === 'all' ? ' sd-primary' : ''}`}
                            aria-pressed={filter === 'all'}
                            onClick={() => setFilter('all')}
                        >
                            All
                        </button>
                        <button type="button" className="sd-button" onClick={load} disabled={!token || Boolean(busy)}>
                            Refresh
                        </button>
                    </div>
                </div>
                <p className={styles.note}>
                    Nothing Prints Until You Approve A Hand And Pick It. One Hand Per Issue ({data?.period || issuePeriod}).
                </p>
                <p className={styles.note}>
                    {picked ? `Picked For This Issue: ${picked.screenName}, ${picked.game}, ${picked.stakes}.` : 'No Hand Is Picked For This Issue Yet.'}
                </p>
                {notice && <p className={styles.ok} role="status">{notice}</p>}
                {error && <p className={styles.bad} role="alert">{error}</p>}
                {data && shown.length === 0 && <p className={styles.empty}>No Reader Hands To Review.</p>}
                {shown.map((h) => (
                    <div key={h.id} className={styles.request}>
                        <div className={styles.requestHead}>
                            <div>
                                <p className={styles.eyebrow}>{`${h.game}, ${h.stakes}, Sent ${String(h.submittedAt || '').slice(0, 10)}`}</p>
                                <p className={styles.player}>
                                    {h.screenName} <span className={styles.mono}>{h.userId}</span>
                                </p>
                            </div>
                            <span className={h.status === 'picked' || h.status === 'approved' ? styles.ok : styles.note}>
                                {STATUS_LABEL[h.status] || h.status}
                                {h.status === 'picked' && h.pickedForPeriod ? ` (${h.pickedForPeriod})` : ''}
                            </span>
                        </div>
                        <p className={styles.label}>The Hand In Their Words</p>
                        <p className={styles.copy}>{h.handText || 'No Words, Replay Link Only.'}</p>
                        {h.replayPath ? (
                            <p className={styles.copy}>
                                Replay:{' '}
                                <a href={h.replayPath} target="_blank" rel="noopener noreferrer" className={styles.mono}>
                                    {`smarter.poker${h.replayPath}`}
                                </a>
                            </p>
                        ) : null}
                        <p className={styles.label}>Permission</p>
                        <p className={styles.copy}>{h.permissionToPrint ? 'Player Gave Permission To Print Under Their Screen Name.' : 'No Permission.'}</p>
                        {h.wouldPrint ? (
                            <>
                                <p className={styles.label}>Would Print</p>
                                <p className={styles.copy}>
                                    <strong>{h.wouldPrint.headline}</strong> {h.wouldPrint.body.join(' ')}
                                </p>
                            </>
                        ) : null}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                            {h.status !== 'approved' && h.status !== 'picked' ? (
                                <button type="button" className="sd-button" disabled={Boolean(busy)} onClick={() => review(h, 'approve')}>
                                    Approve
                                </button>
                            ) : null}
                            {h.status === 'approved' ? (
                                <button type="button" className="sd-button sd-primary" disabled={Boolean(busy)} onClick={() => review(h, 'pick')}>
                                    Pick For This Issue
                                </button>
                            ) : null}
                            {h.status === 'picked' ? (
                                <button type="button" className="sd-button" disabled={Boolean(busy)} onClick={() => review(h, 'unpick')}>
                                    Unpick
                                </button>
                            ) : null}
                            {h.status !== 'declined' ? (
                                <button type="button" className="sd-button" disabled={Boolean(busy)} onClick={() => review(h, 'decline')}>
                                    Decline
                                </button>
                            ) : null}
                        </div>
                    </div>
                ))}
            </section>
        </div>
    );
}
