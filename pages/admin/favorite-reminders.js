/**
 * /admin/favorite-reminders -- Favorite Tournament Reminders for operators.
 *
 * A player who starred a tournament is told before it starts, every day it
 * runs (owner order, 2026-12-31). This page answers three questions: are the
 * reminders going out, why were the others held, and do players who were told
 * go on to register. The numbers come from one Club Arena database function
 * through /api/admin/favorite-reminders; nothing is worked out from samples.
 *
 * Three states, never two: the report, "not installed yet" and unavailable.
 * A missing report is never drawn as a row of zeros.
 */
import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import styles from '../../src/components/admin/FavoriteRemindersAdmin.module.css';
import { adminFetch } from '../../src/lib/admin/adminClientFetch';
import {
    REPORT_DAY_CHOICES, DEFAULT_REPORT_DAYS, isFavoriteReminderReport, summarizeFavoriteReminderReport, reasonLabel,
} from '../../src/lib/admin/favoriteReminderReport.mjs';

const UNAVAILABLE = 'The Favorite Reminder Report Is Unavailable. Please Try Again.';

const number = (n) => Number(n || 0).toLocaleString();
const percent = (rate) => (rate === null ? 'No Data' : `${rate.toLocaleString()}%`);
const dayLabel = (day) => {
    const date = new Date(`${day}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? day
        : date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
};

export default function FavoriteRemindersPage() {
    const [days, setDays] = useState(DEFAULT_REPORT_DAYS);
    const [state, setState] = useState({ loading: true, error: '', installed: null, summary: null });

    const load = useCallback(async (period) => {
        setState((prev) => ({ ...prev, loading: true, error: '' }));
        try {
            const result = await adminFetch(`/api/admin/favorite-reminders?days=${period}`, { cache: 'no-store' });
            const response = typeof result?.json === 'function' ? result : result?.response;
            if (result?.redirected || result?.tokenMissing || !response) return;
            const body = await response.json();
            if (response.status === 403) throw new Error('Admin Required');
            if (!response.ok) throw new Error(body?.error || UNAVAILABLE);
            if (body.installed === false) {
                setState({ loading: false, error: '', installed: false, summary: null });
                return;
            }
            if (body.installed !== true || !isFavoriteReminderReport(body.report)) throw new Error(UNAVAILABLE);
            setState({ loading: false, error: '', installed: true, summary: summarizeFavoriteReminderReport(body.report) });
        } catch (err) {
            setState({ loading: false, error: err?.message || UNAVAILABLE, installed: null, summary: null });
        }
    }, []);

    useEffect(() => { load(days); }, [load, days]);

    const { loading, error, installed, summary } = state;

    return (
        <>
            <Head><title>Favorite Reminders | Smarter Poker Admin</title></Head>
            <main className={consoleStyles.surface} style={{ minHeight: '100vh' }}>
                <div style={{ maxWidth: 1180, margin: '0 auto' }}>
                    <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: '#fff' }}>Favorite Tournament Reminders</h1>
                    <p className={consoleStyles.secondary} style={{ fontSize: 14, margin: '4px 0 0' }}>
                        A Player Who Starred A Tournament Is Told Before It Starts, Every Day It Runs.
                        {' '}<a href="/admin/push-health" style={{ color: '#7dd3fc' }}>Push Health</a>
                        {' · '}<a href="/admin/notification-health" style={{ color: '#7dd3fc' }}>Notification Health</a>
                    </p>

                    <div className={styles.keys} role="group" aria-label="Report Period">
                        {REPORT_DAY_CHOICES.map((choice) => (
                            <button key={choice} type="button" disabled={loading}
                                aria-pressed={days === choice}
                                className={`${styles.key} ${days === choice ? styles.keyLit : ''}`}
                                onClick={() => setDays(choice)}>
                                Last {choice} Days
                            </button>
                        ))}
                    </div>

                    {error && (
                        <p className={consoleStyles.state} role="alert"
                            style={{ marginTop: 20, padding: 14, border: '1px solid #991b1b', color: '#fca5a5' }}>
                            {error}{' '}
                            <button type="button" className={styles.key} style={{ marginLeft: 8 }} onClick={() => load(days)}>Try Again</button>
                        </p>
                    )}
                    {loading && !summary && !error && (
                        <p className={consoleStyles.secondary} role="status" style={{ marginTop: 20 }}>Loading...</p>
                    )}
                    {installed === false && !error && (
                        <p className={`${consoleStyles.panel} ${consoleStyles.state}`} role="status" style={{ marginTop: 20, padding: 16, color: '#eaf4f7' }}>
                            Favorite Reminders Are Not Installed In The Database Yet. There Is No Report To Show.
                            This Is Not A Report Of Zero Reminders.
                        </p>
                    )}

                    {summary && !error && (
                        <>
                            {summary.generatedAt && (
                                <p className={consoleStyles.secondary} style={{ fontSize: 12, marginTop: 14 }}>
                                    Checked {new Date(summary.generatedAt).toLocaleString()}. Counts Include Every Matching Record.
                                </p>
                            )}
                            <div className={consoleStyles.responsiveGrid} data-testid="favorite-reminder-tiles"
                                style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginTop: 14 }}>
                                <Tile label="Players With Stars" value={number(summary.playersWithStars)}
                                    note={`${number(summary.playersWithDevice)} With A Device. ${number(summary.activeStars)} Active Stars.`} />
                                <Tile label="Pushes Sent" value={number(summary.sent)}
                                    note={summary.failed > 0 ? `${number(summary.failed)} Failed` : 'None Failed'}
                                    noteBad={summary.failed > 0} />
                                <Tile label="Registered After Being Told" value={percent(summary.conversion)}
                                    note={`${number(summary.registeredAfter)} Of ${number(summary.toldUnregistered)} Told While Not Registered`} />
                                <Tile label="Stuck Now" value={number(summary.stuckNow)} bad={summary.stuckNow > 0} good={summary.stuckNow === 0}
                                    note={summary.stuckNow > 0 ? 'Queued And Never Finished By The Sender' : 'Nothing Is Waiting On The Sender'} />
                            </div>
                            {summary.queuedLate > 0 && (
                                <p className={consoleStyles.state} role="alert"
                                    style={{ marginTop: 12, padding: 12, border: '1px solid #991b1b', color: '#fca5a5', fontSize: 14 }}>
                                    {number(summary.queuedLate)} Reminder{summary.queuedLate === 1 ? ' Was' : 's Were'} Queued Late In This Period. The Reminder Tick Ran Late.
                                </p>
                            )}

                            <h2 className={styles.heading}>Day By Day</h2>
                            {summary.days.length === 0 ? (
                                <p className={consoleStyles.secondary} style={{ marginTop: 12 }}>No Reminder Activity In This Period.</p>
                            ) : (
                                <div className={consoleStyles.tableWell} tabIndex={0} role="region" aria-label="Favorite Reminders Day By Day" style={{ marginTop: 12 }}>
                                    <table className={styles.table}>
                                        <thead>
                                            <tr>
                                                <th scope="col">Day</th>
                                                <th scope="col">Events Told</th>
                                                <th scope="col">Players</th>
                                                <th scope="col">Queued</th>
                                                <th scope="col">Sent</th>
                                                <th scope="col">Held</th>
                                                <th scope="col">Failed</th>
                                                <th scope="col">Waiting</th>
                                                <th scope="col">Bell Only</th>
                                                <th scope="col">Skipped By Player</th>
                                                <th scope="col">Told Unregistered</th>
                                                <th scope="col">Registered After</th>
                                                <th scope="col">Conversion</th>
                                                <th scope="col">Change Notices</th>
                                                <th scope="col">Queued Late</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {summary.days.map((d) => [
                                                <tr key={d.day}>
                                                    <td>{dayLabel(d.day)}</td>
                                                    <td>{number(d.editionsTold)}</td>
                                                    <td>{number(d.players)}</td>
                                                    <td>{number(d.queued)}</td>
                                                    <td>{number(d.sent)}</td>
                                                    <td>{number(d.skipped)}</td>
                                                    <td className={d.failed > 0 ? styles.bad : undefined}>{number(d.failed)}</td>
                                                    <td>{number(d.waiting)}</td>
                                                    <td>{number(d.bellOnly)}</td>
                                                    <td>{number(d.skippedByPlayer)}</td>
                                                    <td>{number(d.toldUnregistered)}</td>
                                                    <td>{number(d.registeredAfter)}</td>
                                                    <td>{percent(d.conversion)}</td>
                                                    <td>{number(d.changeNotices)}</td>
                                                    <td className={d.queuedLate > 0 ? styles.bad : undefined}>{number(d.queuedLate)}</td>
                                                </tr>,
                                                <tr key={`${d.day}-held`} className={styles.heldRow}>
                                                    <td colSpan={15}>
                                                        Held: {d.skipReasons.length === 0 ? 'Nothing Held'
                                                            : d.skipReasons.map((r) => `${reasonLabel(r.reason)} ${number(r.count)}`).join(', ')}
                                                    </td>
                                                </tr>,
                                            ])}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            <h2 className={styles.heading}>Why Reminders Were Held</h2>
                            <p className={consoleStyles.secondary} style={{ fontSize: 13, marginTop: 8 }}>
                                A Held Reminder Is A Player&apos;s Own Choice Or A Phone With No Device Enrolled. It Is Not A Failed Send.
                            </p>
                            <div className={consoleStyles.panel} style={{ marginTop: 12, overflow: 'hidden', padding: 0 }}>
                                {summary.skipReasons.length === 0 && (
                                    <p className={consoleStyles.secondary} style={{ padding: 16, margin: 0 }}>Nothing Was Held In This Period.</p>
                                )}
                                {summary.skipReasons.map((r) => (
                                    <div key={r.reason} className={styles.row}>
                                        <span style={{ minWidth: 0 }}>
                                            {reasonLabel(r.reason)}
                                            <span className={consoleStyles.secondary} style={{ marginLeft: 8, fontSize: 12 }}>{r.reason}</span>
                                        </span>
                                        <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{number(r.count)}</span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </main>
        </>
    );
}

function Tile({ label, value, note, bad, good, noteBad }) {
    return (
        <div className={consoleStyles.metric} style={{ padding: 16 }}>
            <p className={styles.metricLabel}>{label}</p>
            <p className={`${styles.metricValue} ${bad ? styles.bad : ''} ${good ? styles.good : ''}`}>{value}</p>
            {note && <p className={`${styles.metricNote} ${noteBad ? styles.bad : ''}`}>{note}</p>}
        </div>
    );
}
