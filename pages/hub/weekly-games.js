import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { getAccessToken } from '../../src/lib/authUtils';
import { WEEKLY_GAMES_EMAIL_ON } from '../../src/lib/retention/weeklyGamesSwitch.mjs';
import styles from '../../src/components/retention/WeeklyGamesPage.module.css';

const ERRORS = {
    city_not_found: 'We Could Not Place That City. Check The Spelling And Try Again.',
    city_invalid: 'Enter A City Name.',
    state_invalid: 'Enter Your State, Like IL Or Illinois.',
    email_invalid: 'Enter A Valid Email Address.',
    confirm_email_failed: 'The Confirmation Email Could Not Be Sent. Please Try Again In A Few Minutes.',
    not_open: 'The Weekly Games Email Is Not Open Yet.',
};

const RADIUS_OPTIONS = [
    { value: 10, label: '10 Miles' },
    { value: 25, label: '25 Miles' },
    { value: 50, label: '50 Miles' },
    { value: 100, label: '100 Miles' },
];

export default function WeeklyGamesPage() {
    const [city, setCity] = useState('');
    const [state, setState] = useState('');
    const [radiusMiles, setRadiusMiles] = useState(25);
    const [email, setEmail] = useState('');
    const [signedIn, setSignedIn] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    useEffect(() => { setSignedIn(Boolean(getAccessToken())); }, []);

    const onSubmit = useCallback(async (event) => {
        event.preventDefault();
        setBusy(true);
        setNotice('');
        setError('');
        try {
            const token = getAccessToken();
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers.Authorization = `Bearer ${token}`;
            const response = await fetch('/api/retention/weekly-games-subscribe', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    city,
                    state,
                    radiusMiles,
                    email: token ? undefined : email,
                }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body?.ok) {
                // The session ended: ask for the address it was going to supply.
                if (body?.error === 'email_invalid') setSignedIn(false);
                setError(response.status === 429
                    ? 'That Was Asked A Few Times Already. Check Your Email, Or Try Again Tomorrow.'
                    : ERRORS[body?.error] || 'Weekly Games Could Not Be Saved. Try Again.');
                return;
            }
            setNotice(body.message || 'Check Your Email To Confirm Weekly Games.');
        } catch {
            setError('Weekly Games Could Not Be Saved. Try Again.');
        } finally {
            setBusy(false);
        }
    }, [city, state, radiusMiles, email]);

    return (
        <div className={styles.page}>
            <SEOHead title="Weekly Games | Smarter.Poker" description="Get A Weekly Email Of Room Tournaments And Public Home Games Near Your City." canonical="/hub/weekly-games" noindex={!WEEKLY_GAMES_EMAIL_ON} />
            <UniversalHeader pageTitle="Weekly Games" />
            <main className={styles.main}>
                <section className={styles.card}>
                    <p className={styles.kicker}>Smarter.Poker</p>
                    <h1 className={styles.title}>Weekly Games Near You</h1>
                    <p className={styles.lead}>
                        {WEEKLY_GAMES_EMAIL_ON
                            ? 'Pick Your City And Radius. We Email Room Tournaments And Public Home Games Once A Week.'
                            : 'The Weekly Email Is Not Open Yet. You Can See Nearby Games Any Time In Poker Near Me.'}
                    </p>
                    {WEEKLY_GAMES_EMAIL_ON ? <form className={styles.form} onSubmit={onSubmit}>
                        <label className={styles.label} htmlFor="weekly-games-city">City</label>
                        <input
                            id="weekly-games-city"
                            className={styles.input}
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            autoComplete="address-level2"
                            required
                            maxLength={80}
                        />
                        <label className={styles.label} htmlFor="weekly-games-state">State</label>
                        <input
                            id="weekly-games-state"
                            className={styles.input}
                            value={state}
                            onChange={(e) => setState(e.target.value)}
                            autoComplete="address-level1"
                            maxLength={20}
                            required
                            placeholder="IL"
                        />
                        <label className={styles.label} htmlFor="weekly-games-radius">Radius</label>
                        <select
                            id="weekly-games-radius"
                            className={styles.input}
                            value={radiusMiles}
                            onChange={(e) => setRadiusMiles(Number(e.target.value))}
                        >
                            {RADIUS_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                        </select>
                        {!signedIn && (
                            <>
                                <label className={styles.label} htmlFor="weekly-games-email">Email</label>
                                <input
                                    id="weekly-games-email"
                                    className={styles.input}
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    autoComplete="email"
                                    required
                                    maxLength={254}
                                />
                            </>
                        )}
                        <button className={styles.button} type="submit" disabled={busy}>
                            {busy ? 'Sending Confirmation' : 'Send Confirmation'}
                        </button>
                    </form> : null}
                    {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
                    {error ? <p className={styles.error} role="alert">{error}</p> : null}
                    {WEEKLY_GAMES_EMAIL_ON ? (
                        <p className={styles.fine}>Nothing Is Sent Until You Confirm From Your Own Email. Every Email Has An Unsubscribe Link.</p>
                    ) : null}
                    <p className={styles.links}>
                        <Link href="/hub/poker-near-me/lobby">Poker Near Me</Link>
                        <Link href="/hub/home-games/near-me">Home Games Near Me</Link>
                    </p>
                </section>
            </main>
        </div>
    );
}
