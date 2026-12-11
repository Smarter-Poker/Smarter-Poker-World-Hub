/**
 * /admin/notification-health (Dan, 2026-12-11)
 *
 * Per notification type per Chicago day: created (the in-app record), queued
 * (push outbox), sent, digested, skipped, failed, waiting and displayed on a
 * device, plus join notice receipts that never reached the queue. Read only.
 * Every number is counted in PostgreSQL by fn_notification_health_by_type,
 * which also checks the viewer is an admin; this page never estimates.
 *
 * "Displayed" comes from service-worker device receipts, which only receipt
 * events mint, so it is shown as displayed of tracked and never as a rate over
 * every push.
 */
import Head from 'next/head';
import { useMemo, useState } from 'react';
import useNotificationHealth from '../../src/hooks/useNotificationHealth';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import s from '../../src/components/admin/NotificationHealth.module.css';
import { dayLabel, rowsFor, rowTone, totals, typeLabel, windowDays } from '../../src/lib/notificationHealth.mjs';

const FOCUS_TYPES = new Set(['club_invite_joined', 'join_request', 'new_message']);
const STATE_LABEL = { queued: 'Queued', pending: 'Pending', failed: 'Failed' };

function Num({ value, tone }) {
    if (!value) return <span className={s.zero}>0</span>;
    return <span className={tone === 'danger' ? s.bad : tone === 'attention' ? s.warn : undefined}>{value.toLocaleString()}</span>;
}

function Tile({ label, value, tone, note }) {
    return (
        <div className={`${consoleStyles.metric} ${s.tile}`}>
            <p className={s.tileLabel}>{label}</p>
            <p className={s.tileValue} data-tone={tone}>{value}</p>
            {note && <p className={s.tileNote}>{note}</p>}
        </div>
    );
}

export function NotificationHealthView({ data }) {
    const days = useMemo(() => windowDays(data), [data]);
    const [selected, setSelected] = useState(data.lastDay);
    const rows = useMemo(() => rowsFor(data, selected), [data, selected]);
    const sum = useMemo(() => totals(rows), [rows]);
    const states = data.joinReceipts.states;
    const unqueued = data.joinReceipts.unqueued;
    return (
        <>
            <div className={s.keys} role="group" aria-label="Choose A Day">
                {[...days, 'all'].map((d) => (
                    <button key={d} type="button" className={s.key} aria-pressed={selected === d} onClick={() => setSelected(d)}>
                        {dayLabel(d, data.lastDay)}
                    </button>
                ))}
            </div>

            <div className={s.tiles}>
                <Tile label="Created" value={sum.created.toLocaleString()} note="In-App Notices" />
                <Tile label="Queued" value={sum.queued.toLocaleString()} note="Push Outbox" />
                <Tile label="Sent" value={sum.sent.toLocaleString()} tone="live" />
                <Tile label="Digested" value={sum.digested.toLocaleString()} note="Folded Into One Push" />
                <Tile label="Skipped" value={sum.skipped.toLocaleString()} note="Settings, No Device, Stale" />
                <Tile label="Failed" value={sum.failed.toLocaleString()} tone={sum.failed ? 'danger' : undefined} />
                <Tile label="Displayed" value={`${sum.displayed.toLocaleString()} / ${sum.tracked.toLocaleString()}`} note="Device Receipts Of Tracked" />
            </div>

            <h2 className={s.sectionTitle}>
                By Notification Type
                <small>{dayLabel(selected, data.lastDay)} {selected === 'all' ? '' : 'Chicago'}</small>
            </h2>
            {rows.length === 0 ? (
                <div className={consoleStyles.panel}><p className={s.allClear}>No Notifications On This Day.</p></div>
            ) : (
                <div className={consoleStyles.tableWell} tabIndex={0} aria-label="Notification Health By Type">
                    <table className={s.ledger}>
                        <thead>
                            <tr>
                                <th scope="col">Type</th>
                                <th scope="col">Created</th>
                                <th scope="col">Queued</th>
                                <th scope="col">Sent</th>
                                <th scope="col">Digested</th>
                                <th scope="col">Skipped</th>
                                <th scope="col">Failed</th>
                                <th scope="col">Waiting</th>
                                <th scope="col">Displayed</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.type} data-tone={rowTone(r)} data-focus={FOCUS_TYPES.has(r.type) || undefined}>
                                    <td>
                                        <span className={s.typeName}>{typeLabel(r.type)}</span>
                                        <span className={s.typeKey}>{r.type}</span>
                                    </td>
                                    <td><Num value={r.created} /></td>
                                    <td><Num value={r.queued} /></td>
                                    <td><Num value={r.sent} /></td>
                                    <td><Num value={r.digested} /></td>
                                    <td><Num value={r.skipped} /></td>
                                    <td><Num value={r.failed} tone="danger" /></td>
                                    <td><Num value={r.waiting} tone="attention" /></td>
                                    <td>{r.tracked ? `${r.displayed} / ${r.tracked}` : <span className={s.na}>Not Tracked</span>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <h2 className={s.sectionTitle}>
                Join Notice Receipts
                <small>Every Join Writes A Receipt In The Join Transaction</small>
            </h2>
            <div className={s.receipts}>
                {['queued', 'pending', 'failed'].map((k) => (
                    <Tile key={k} label={STATE_LABEL[k]} value={(states[k] || 0).toLocaleString()}
                        tone={k === 'failed' && states[k] ? 'danger' : k === 'queued' ? 'live' : undefined} />
                ))}
            </div>
            <div className={consoleStyles.panel} style={{ marginTop: 10 }}>
                {unqueued.length === 0 ? (
                    <p className={s.allClear}>Every Join Notice Receipt Reached The Queue.</p>
                ) : unqueued.map((u) => (
                    <div key={`${u.clubId}:${u.memberUsername}:${u.recipientUsername}:${u.updatedAt}`} className={s.receiptRow}>
                        <p><strong>{u.memberUsername || 'Unknown Player'}</strong> To {u.recipientUsername || 'Unknown Recipient'}</p>
                        <p className={s.bad}>{u.lastSqlstate || 'Not Queued'}</p>
                        <p className={s.receiptMeta}>
                            {u.clubName || 'Club'} . {u.attempts} Attempt{u.attempts === 1 ? '' : 's'} . Last {new Date(u.updatedAt).toLocaleString()}
                            {u.lastError ? ` . ${u.lastError}` : ''}
                        </p>
                    </div>
                ))}
            </div>
        </>
    );
}

export default function NotificationHealthPage() {
    const { data, error } = useNotificationHealth();
    return (
        <>
            <Head><title>Notification Health | Smarter Poker Admin</title></Head>
            <main className={consoleStyles.surface}>
                <div style={{ maxWidth: 1120, margin: '0 auto' }}>
                    <header className={`${consoleStyles.panel} ${s.mast}`}>
                        <p className={s.eyebrow}>Operations</p>
                        <h1 className={s.title}>Notification Health</h1>
                        <p className={s.lede}>
                            Every Notification Type, Day By Day: What Was Created, Queued, Sent, Folded Into A Digest,
                            Skipped Or Failed, And What A Device Reported On Screen. Counted In The Database, Never Sampled.
                        </p>
                        {data && <p className={s.tileNote}>Checked {new Date(data.observedAt).toLocaleString()}. Days Are Chicago Days.</p>}
                    </header>
                    {error && <p className={consoleStyles.state} role="alert" style={{ color: '#FCA5A5', marginTop: 20, padding: 14 }}>{error}</p>}
                    {!data && !error && <p className={consoleStyles.secondary} role="status" style={{ marginTop: 20 }}>Loading...</p>}
                    {data && !error && <NotificationHealthView data={data} />}
                </div>
            </main>
        </>
    );
}
