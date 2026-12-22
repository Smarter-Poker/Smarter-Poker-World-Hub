/**
 * Magazine outreach review (admin newsletter page), Dan 2026-12-22.
 *
 * Two drafts that wait for Dan's approval before anything goes out:
 *   1. The Club Commander room invite for free print copies, with every room it
 *      would reach, the address and where that address came from, and every
 *      room left out with the reason.
 *   2. The permission requests for this month's player stories (Club Champion,
 *      Hand Of The Month player), with the exact notification words and story.
 *
 * Loading this panel sends nothing. Each Send button asks the admin to confirm
 * that one room or that one player, and the server checks the confirmation
 * against the exact draft before it sends (src/lib/magazine/roomInvites.mjs,
 * src/lib/magazine/playerStories.mjs).
 */
import { useCallback, useEffect, useState } from 'react';
import styles from './MagazineOutreachPanel.module.css';

const ANSWER_LABEL = {
    requested: 'Asked, No Answer Yet',
    granted: 'Player Said Yes',
    declined: 'Player Said No',
    withdrawn: 'Player Took Back Yes',
};

async function readJson(res) {
    try {
        return await res.json();
    } catch {
        return {};
    }
}

export default function MagazineOutreachPanel({ token, issuePeriod }) {
    const [rooms, setRooms] = useState(null);
    const [stories, setStories] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState('');

    const load = useCallback(async () => {
        if (!token) return;
        setError('');
        const headers = { Authorization: `Bearer ${token}` };
        try {
            const [roomRes, storyRes] = await Promise.all([
                fetch('/api/news/magazine-room-invites', { headers }),
                fetch(`/api/news/magazine-player-stories?period=${encodeURIComponent(issuePeriod || '')}`, { headers }),
            ]);
            const [roomBody, storyBody] = await Promise.all([readJson(roomRes), readJson(storyRes)]);
            if (!roomRes.ok || roomBody?.success === false) throw new Error(roomBody?.error || 'Room Invites Could Not Load.');
            if (!storyRes.ok || storyBody?.success === false) throw new Error(storyBody?.error || 'Player Story Requests Could Not Load.');
            setRooms(roomBody);
            setStories(storyBody);
        } catch (err) {
            setError(err?.message || 'Outreach Drafts Could Not Load.');
        }
    }, [token, issuePeriod]);

    useEffect(() => {
        load();
    }, [load]);

    const sendInvite = async (r) => {
        const ok = typeof window !== 'undefined' && window.confirm(
            `Send this invite to ${r.roomName} at ${r.email}?\n\nSubject: ${r.subject}\n\nThis sends one email now.`
        );
        if (!ok) return;
        setBusy(`room-${r.venueId}`);
        setNotice('');
        setError('');
        try {
            const res = await fetch('/api/news/magazine-room-invites', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'send',
                    venueId: r.venueId,
                    confirm: { venueId: r.venueId, email: r.email, draftHash: r.draftHash, confirmedByAdmin: true },
                }),
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'The Invite Did Not Send.');
            setNotice(`Invite Sent To ${r.roomName}.`);
            await load();
        } catch (err) {
            setError(err?.message || 'The Invite Did Not Send.');
        } finally {
            setBusy('');
        }
    };

    const sendRequest = async (d) => {
        const ok = typeof window !== 'undefined' && window.confirm(
            `Ask ${d.screenName} for permission to print the ${d.label} story?\n\n${d.notification.message}\n\nThis records the request and notifies the player now.`
        );
        if (!ok) return;
        setBusy(`story-${d.kind}`);
        setNotice('');
        setError('');
        try {
            const res = await fetch('/api/news/magazine-player-stories', {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'request',
                    period: stories?.period || issuePeriod,
                    confirm: { kind: d.kind, userId: d.userId, token: d.confirmToken, confirmedByAdmin: true },
                }),
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'The Request Did Not Send.');
            setNotice(`Permission Request Sent To ${d.screenName}.`);
            await load();
        } catch (err) {
            setError(err?.message || 'The Request Did Not Send.');
        } finally {
            setBusy('');
        }
    };

    const recipients = Array.isArray(rooms?.recipients) ? rooms.recipients : [];
    const leftOut = Array.isArray(rooms?.leftOut) ? rooms.leftOut : [];
    const requests = Array.isArray(stories?.requests) ? stories.requests : [];

    return (
        <div className="smarterdesign">
        <section className={`sd-panel ${styles.panel}`} aria-labelledby="magazine-outreach-title">
            <div className={styles.head}>
                <div>
                    <p className={styles.eyebrow}>Waits For Your Approval</p>
                    <h2 id="magazine-outreach-title" className={styles.title}>
                        Magazine Outreach
                    </h2>
                </div>
                <button type="button" className="sd-button" onClick={load} disabled={!token || Boolean(busy)}>
                    Refresh Drafts
                </button>
            </div>
            <p className={styles.note}>Nothing Here Goes Out Until You Press Send And Confirm It.</p>
            {notice && <p className={styles.ok} role="status">{notice}</p>}
            {error && <p className={styles.bad} role="alert">{error}</p>}

            <h3 className={styles.subTitle}>
                Print Copy Invite For Club Commander Rooms ({recipients.length} To Review)
            </h3>
            {rooms?.sample && (
                <details className={styles.draft}>
                    <summary>Read The Invite Draft</summary>
                    <p className={styles.mono}>{rooms.sample.subject}</p>
                    <pre className={styles.mono}>{rooms.sample.text}</pre>
                </details>
            )}
            {recipients.length === 0 && rooms && (
                <p className={styles.empty}>No Club Commander Room Is Ready For An Invite.</p>
            )}
            {recipients.length > 0 && (
                <div className={styles.tableWrap}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Room</th>
                                <th>Address</th>
                                <th>Address Came From</th>
                                <th>Send</th>
                            </tr>
                        </thead>
                        <tbody>
                            {recipients.map((r) => (
                                <tr key={r.venueId}>
                                    <td>
                                        <strong>{r.roomName}</strong>
                                        <span className={styles.meta}>{[r.city, r.state].filter(Boolean).join(', ')}</span>
                                    </td>
                                    <td className={styles.mono}>{r.email}</td>
                                    <td>{r.sourceLabel}</td>
                                    <td>
                                        {r.sendStatus === 'sent' ? (
                                            <span className={styles.ok}>Sent</span>
                                        ) : (
                                            <button
                                                type="button"
                                                className="sd-button sd-primary"
                                                disabled={Boolean(busy)}
                                                onClick={() => sendInvite(r)}
                                            >
                                                Send Invite
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {leftOut.length > 0 && (
                <details className={styles.draft}>
                    <summary>Rooms Left Out ({leftOut.length})</summary>
                    <ul className={styles.list}>
                        {leftOut.map((r) => (
                            <li key={r.venueId}>
                                <strong>{r.roomName}</strong>: {r.reasonLabel}
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            <h3 className={styles.subTitle}>
                Player Story Permission Requests ({stories?.period || issuePeriod})
            </h3>
            {requests.length === 0 && stories && (
                <p className={styles.empty}>No Player Qualifies For A Story This Month Yet.</p>
            )}
            {requests.map((d) => (
                <div key={`${d.kind}-${d.userId}`} className={styles.request}>
                    <div className={styles.requestHead}>
                        <div>
                            <p className={styles.eyebrow}>{d.label}</p>
                            <p className={styles.player}>
                                {d.screenName} <span className={styles.mono}>{d.userId}</span>
                            </p>
                        </div>
                        {d.existing ? (
                            <span className={styles.ok}>{ANSWER_LABEL[d.existing.status] || ANSWER_LABEL.requested}</span>
                        ) : (
                            <button
                                type="button"
                                className="sd-button sd-primary"
                                disabled={Boolean(busy)}
                                onClick={() => sendRequest(d)}
                            >
                                Send Request
                            </button>
                        )}
                    </div>
                    <p className={styles.label}>Notification</p>
                    <p className={styles.copy}>
                        <strong>{d.notification.title}</strong> {d.notification.message}
                    </p>
                    <p className={styles.label}>Story That Prints If They Say Yes</p>
                    <p className={styles.copy}>
                        <strong>{d.story.headline}</strong> {d.story.body.join(' ')}
                    </p>
                </div>
            ))}
        </section>
        </div>
    );
}
