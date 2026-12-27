/**
 * /hub/near-you — skippable first-visit city welcome.
 * Never shown in front of the opening, welcome cards or Step 2.
 */
import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getAccessToken, useRequireAuth } from '../../src/lib/authUtils';
import { cityWelcomeSkipKey } from '../../src/lib/growth/cityWelcome.mjs';

export default function NearYouPage() {
    const router = useRouter();
    const { user, checking } = useRequireAuth('/hub/near-you');
    const [city, setCity] = useState('');
    const [state, setState] = useState('');
    const [nearby, setNearby] = useState(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const authHeaders = () => {
        const token = getAccessToken();
        return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
    };

    const load = useCallback(async () => {
        const res = await fetch('/api/growth/home-city', { headers: authHeaders() });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
            setError(body.error || 'Nearby Games Could Not Be Loaded.');
            return;
        }
        if (body.city) setCity(body.city);
        if (body.state) setState(body.state);
        if (body.nearby) setNearby(body.nearby);
    }, []);

    useEffect(() => {
        if (user?.id) load();
    }, [user?.id, load]);

    const save = async (skip) => {
        setSaving(true);
        setError('');
        try {
            const res = await fetch('/api/growth/home-city', {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify(skip ? { skip: true } : { city, state }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(body.error || 'Your City Could Not Be Saved.');
                return;
            }
            try { localStorage.setItem(cityWelcomeSkipKey(user.id), '1'); } catch { /* optional */ }
            if (skip) {
                router.replace('/hub');
                return;
            }
            setNearby(body.nearby || null);
        } finally {
            setSaving(false);
        }
    };

    const locate = () => {
        if (!navigator.geolocation) {
            setError('This Browser Cannot Share Location. Enter Your City Instead.');
            return;
        }
        navigator.geolocation.getCurrentPosition(async (pos) => {
            try {
                const res = await fetch(`/api/growth/home-city?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`, { headers: authHeaders() });
                const body = await res.json().catch(() => ({}));
                if (body?.city) setCity(body.city);
                if (body?.state) setState(body.state);
            } catch {
                setError('Your City Could Not Be Read From Location. Enter It Instead.');
            }
        }, () => setError('Location Was Not Shared. Enter Your City Instead.'));
    };

    if (checking) return <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', padding: 24 }}>Loading</div>;

    return (
        <div style={{ minHeight: '100vh', background: '#07111c', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
            <Head><title>Games Near You | Smarter.Poker</title></Head>
            <UniversalHeader pageDepth={1} />
            <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 96px' }}>
                <h1>Find Games Near You</h1>
                <p>Pick Your City To See Rooms, Tournaments And Public Home Games Nearby. You Can Skip This.</p>
                {error ? <p role="alert">{error}</p> : null}
                <label htmlFor="city-name">City</label>
                <input id="city-name" value={city} onChange={(e) => setCity(e.target.value)} style={input} />
                <label htmlFor="city-state">State Or Region</label>
                <input id="city-state" value={state} onChange={(e) => setState(e.target.value)} style={input} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                    <button type="button" onClick={() => save(false)} disabled={saving} style={btn}>Show Games Near Me</button>
                    <button type="button" onClick={locate} style={btn}>Use My Location</button>
                    <button type="button" onClick={() => save(true)} disabled={saving} style={btn}>Skip For Now</button>
                </div>
                {nearby ? (
                    <section style={{ marginTop: 28 }}>
                        <h2>Near {city || 'You'}</h2>
                        <NearbyList title="Poker Rooms" rows={nearby.venues} href={(row) => `/hub/venues/${row.id}`} label={(row) => row.name} />
                        <NearbyList title="Public Home Games" rows={nearby.homeGames} href={(row) => `/hub/home-games/${row.slug}`} label={(row) => row.name} />
                        <NearbyList title="Room Tournaments" rows={nearby.tournaments} href={(row) => `/hub/venues/${row.venue_id}`} label={(row) => `${row.tournament_name || 'Tournament'} At ${row.venue_name || 'A Room'}`} />
                    </section>
                ) : null}
                <p style={{ marginTop: 24 }}><Link href="/hub" style={{ color: '#7dd3fc' }}>Continue To The Hub</Link></p>
            </main>
        </div>
    );
}

function NearbyList({ title, rows, href, label }) {
    return (
        <div style={{ marginTop: 16 }}>
            <h3>{title}</h3>
            {!rows || rows.length === 0 ? <p>None Listed Nearby Yet.</p> : (
                <ul>
                    {rows.map((row) => (
                        <li key={row.id}><Link href={href(row)} style={{ color: '#7dd3fc' }}>{label(row)}</Link></li>
                    ))}
                </ul>
            )}
        </div>
    );
}

const input = { display: 'block', width: '100%', margin: '6px 0 12px', padding: 12, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc' };
const btn = { minHeight: 44, padding: '10px 14px', borderRadius: 8, border: '1px solid #38bdf8', background: '#0c4a6e', color: '#f8fafc', fontWeight: 700, cursor: 'pointer' };
