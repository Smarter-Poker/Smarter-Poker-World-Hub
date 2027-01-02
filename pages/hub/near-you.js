/**
 * /hub/near-you - pick a city, see the poker in it. Opened from the World Hub's
 * second box or corner reminder, or by address; nobody is ever sent here (CLAUDE.md 10.73).
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getAccessToken, useRequireAuth } from '../../src/lib/authUtils';

async function homeCity(body) {
    const res = await fetch('/api/growth/home-city', {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${getAccessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const answer = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(answer.error || 'That Did Not Work. Please Try Again.');
    return answer;
}
const explain = (err) => (err instanceof TypeError ? 'You Appear To Be Offline. Please Try Again.' : err.message);

export default function NearYouPage() {
    const router = useRouter();
    const { user, checking } = useRequireAuth('/hub/near-you');
    const [city, setCity] = useState('');
    const [state, setState] = useState('');
    const [shown, setShown] = useState(null); // { city, nearby } for the saved city
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const run = useCallback(async (work) => {
        setBusy(true);
        setError('');
        try { await work(); } catch (err) { setError(explain(err)); } finally { setBusy(false); }
    }, []);

    useEffect(() => {
        if (!user?.id) return;
        run(async () => {
            const answer = await homeCity();
            if (!answer.city) return;
            setCity(answer.city);
            setState(answer.state || '');
            setShown({ city: answer.city, nearby: answer.nearby });
        });
    }, [user?.id, run]);

    const save = (event) => {
        event.preventDefault();
        run(async () => {
            const answer = await homeCity({ city, state });
            setCity(answer.city);
            if (answer.state) setState(answer.state);
            setShown({ city: answer.city, nearby: answer.nearby });
        });
    };
    const skip = () => run(async () => {
        await homeCity({ skip: true });
        await router.replace('/hub');
    });
    const locate = () => {
        if (!navigator.geolocation) { setError('This Browser Cannot Share Location. Enter Your City Instead.'); return; }
        setBusy(true);
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => run(async () => {
                const found = await homeCity({ lat: coords.latitude, lng: coords.longitude });
                setCity(found.city);
                setState(found.state || '');
            }),
            () => { setBusy(false); setError('Location Was Not Shared. Enter Your City Instead.'); },
            { timeout: 10000, maximumAge: 600000 },
        );
    };

    return (
        <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
            <SEOHead title="Games Near You | Smarter.Poker" description="Pick Your City To See Nearby Poker." canonical="/hub/near-you" noindex />
            <UniversalHeader pageDepth={1} />
            <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 120px' }}>
                <h1 style={{ fontSize: 28, margin: '0 0 8px' }}>Find Games Near You</h1>
                <p style={{ color: '#cbd5e1', lineHeight: 1.5 }}>Pick Your City To See Its Poker Rooms, Tournaments And Public Home Games. Your City Is Saved To Your Profile.</p>
                <form onSubmit={save}>
                    <label htmlFor="city-name">City</label>
                    <input id="city-name" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" maxLength={80} required style={input} />
                    <label htmlFor="city-state">State Or Region</label>
                    <input id="city-state" value={state} onChange={(e) => setState(e.target.value)} autoComplete="address-level1" maxLength={40} required style={input} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                        <button type="submit" disabled={busy || checking} style={btn}>Show Games Near Me</button>
                        <button type="button" onClick={locate} disabled={busy || checking} style={btn}>Use My Location</button>
                        {!shown ? <button type="button" onClick={skip} disabled={busy || checking} style={btn}>Skip For Now</button> : null}
                    </div>
                </form>
                <p role="alert" style={{ minHeight: 24, color: '#fca5a5' }}>{error}</p>
                {shown ? (
                    <section style={{ marginTop: 12 }}>
                        <h2 style={{ fontSize: 22 }}>Near {shown.city}</h2>
                        <p role="status">Your Town Is Saved. <Link href="/hub" style={{ ...link, display: 'inline-block', padding: '12px 0' }}>Back To The Hub</Link></p>
                        {shown.nearby ? (
                            <>
                                <NearbyList title="Next Tournaments" rows={shown.nearby.tournaments} href={(row) => row.href} label={(row) => [row.when, row.name, row.room].filter(Boolean).join(', ')} />
                                <NearbyList title="Bar And League Poker Nights" rows={shown.nearby.barNights} href={(row) => `/hub/home-games/imported/${row.id}`} label={(row) => [row.name, row.when, row.miles > 0 && `${row.miles} Mi Away`].filter(Boolean).join(', ')} none="None Listed Within 25 Miles Yet." />
                                <NearbyList title="Poker Rooms" rows={shown.nearby.venues} href={(row) => `/hub/venues/${row.id}`} label={(row) => (row.miles > 0 ? `${row.name}, ${row.miles} Mi Away` : row.name)} none="None Listed Within 50 Miles Yet." />
                                <NearbyList title="Public Home Games" rows={shown.nearby.homeGames} href={(row) => `/hub/home-games/${encodeURIComponent(row.slug)}`} label={(row) => row.name} />
                            </>
                        ) : <p>Nearby Games Could Not Be Loaded Just Now.</p>}
                        <p><Link href="/hub/poker-near-me/lobby" style={link}>Search A Wider Area In Poker Near Me</Link></p>
                    </section>
                ) : null}
                {shown ? null : <p style={{ marginTop: 24 }}><Link href="/hub" style={link}>Back To The Hub</Link></p>}
            </main>
        </div>
    );
}

function NearbyList({ title, rows, href, label, none = 'None Listed In This City Yet.' }) {
    return (
        <div style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 18, margin: '0 0 6px' }}>{title}</h3>
            {!rows ? <p>Could Not Be Loaded Just Now.</p> : rows.length === 0 ? <p>{none}</p> : (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {rows.map((row) => (
                        <li key={row.id}><Link href={href(row)} style={{ ...link, display: 'inline-block', padding: '8px 0', overflowWrap: 'anywhere' }}>{label(row)}</Link></li>
                    ))}
                </ul>
            )}
        </div>
    );
}

const link = { color: '#7dd3fc' };
const input = { display: 'block', boxSizing: 'border-box', width: '100%', margin: '6px 0 12px', padding: 12, fontSize: 16, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc' };
const btn = { minHeight: 44, padding: '10px 14px', borderRadius: 8, border: '1px solid #38bdf8', background: '#0c4a6e', color: '#f8fafc', font: '700 15px Inter, system-ui, sans-serif', cursor: 'pointer' };
