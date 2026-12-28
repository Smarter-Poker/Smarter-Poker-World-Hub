/**
 * /admin/signup-attribution - owner report of signups by landing page and source.
 */
import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import { adminFetch, buildAdminMfaHref } from '../../src/lib/admin/adminClientFetch';

export default function SignupAttributionAdminPage() {
    const [report, setReport] = useState(null);
    const [error, setError] = useState('');
    const [days, setDays] = useState(30);

    const load = useCallback(async () => {
        setError('');
        const res = await adminFetch(`/api/admin/signup-attribution?days=${days}`).catch(() => null);
        if (!res) {
            setError('The Report Could Not Be Loaded.');
            setReport(null);
            return;
        }
        if (res.status === 401 || res.status === 403) {
            window.location.href = buildAdminMfaHref('/admin/signup-attribution');
            return;
        }
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
            setError(body.error || 'The Report Could Not Be Loaded.');
            setReport(null);
            return;
        }
        setReport(body);
    }, [days]);

    useEffect(() => { load(); }, [load]);

    return (
        <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif', padding: 24 }}>
            <Head><title>Signup Attribution | Smarter.Poker</title></Head>
            <h1>Signup Attribution</h1>
            <p>Counts Of New Accounts By First Landing Page And Source. No Personal Details.</p>
            <label>
                Days
                <select value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ marginLeft: 8 }}>
                    <option value={7}>7</option>
                    <option value={30}>30</option>
                    <option value={90}>90</option>
                </select>
            </label>
            {error ? <p role="alert">{error}</p> : null}
            <p>Total Recorded Signups: {report ? report.total : error ? 'Unknown' : 'Loading'}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
                <ReportTable title="By Landing Page" rows={report?.byLanding} />
                <ReportTable title="By Source" rows={report?.bySource} />
            </div>
        </div>
    );
}

function ReportTable({ title, rows }) {
    return (
        <section>
            <h2>{title}</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th align="left">Name</th><th align="right">Signups</th></tr></thead>
                <tbody>
                    {(rows || []).map((row) => (
                        <tr key={row.key}>
                            <td>{row.key}</td>
                            <td align="right">{row.count}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}
