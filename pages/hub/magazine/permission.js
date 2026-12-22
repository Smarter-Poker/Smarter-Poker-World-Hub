/**
 * /hub/magazine/permission: where a player answers a magazine story request.
 *
 * Dan, 2026-12-22: player stories print only with that player's permission.
 * This page lists the signed-in player's own requests (and nobody else's),
 * shows the exact story each one would print, and lets them say yes, say no,
 * or take back a yes. Answers go to /api/news/magazine-story-consent, which
 * runs with the player's own session so row level security decides.
 *
 * #SmarterDesign: Back row above the masthead, one steel rim per surface,
 * the shared chrome "?" in the masthead corner, cobalt primary action.
 */
import Head from 'next/head';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { authedFetch } from '../../../src/lib/authUtils';
import { SD_HEADER_HELP_ICON } from '../../../src/components/smarterdesign/headerHelp';
import styles from '../../../src/components/magazine/MagazinePermission.module.css';

const STATUS_LABEL = {
    requested: 'Waiting For Your Answer',
    granted: 'You Said Yes',
    declined: 'You Said No',
    withdrawn: 'You Took Back Your Yes',
};

async function readJson(res) {
    try {
        return await res.json();
    } catch {
        return {};
    }
}

function RequestCard({ request, busy, onAnswer }) {
    const isGranted = request.status === 'granted';
    const isOpen = request.status === 'requested';
    return (
        <section className={`sd-panel ${styles.card}`} aria-labelledby={`story-${request.id}`}>
            <div className={styles.cardHead}>
                <div>
                    <p className={styles.eyebrow}>
                        {request.label} {'\u00b7'} {request.periodLabel} Issue
                    </p>
                    <h2 id={`story-${request.id}`} className={styles.cardTitle}>
                        {request.story.headline}
                    </h2>
                </div>
                <span className={`${styles.status} ${isGranted ? styles.statusYes : ''}`} role="status">
                    {STATUS_LABEL[request.status] || STATUS_LABEL.requested}
                </span>
            </div>
            <div className={styles.storyBox}>
                <p className={styles.storyLabel}>What Would Print</p>
                {request.story.body.map((line) => (
                    <p key={line} className={styles.storyLine}>
                        {line}
                    </p>
                ))}
                <p className={styles.storyNote}>
                    Only Your Screen Name Prints. Nothing Prints Unless You Say Yes.
                </p>
            </div>
            <div className={styles.actions}>
                {!isGranted && (
                    <button
                        type="button"
                        className="sd-button sd-primary"
                        disabled={busy}
                        onClick={() => onAnswer(request, 'grant')}
                    >
                        Yes, Feature Me
                    </button>
                )}
                {isOpen && (
                    <button type="button" className="sd-button" disabled={busy} onClick={() => onAnswer(request, 'decline')}>
                        No Thanks
                    </button>
                )}
                {isGranted && (
                    <button type="button" className="sd-button" disabled={busy} onClick={() => onAnswer(request, 'withdraw')}>
                        Take Back My Yes
                    </button>
                )}
            </div>
        </section>
    );
}

export default function MagazinePermissionPage() {
    const [state, setState] = useState('loading');
    const [requests, setRequests] = useState([]);
    const [busyId, setBusyId] = useState('');
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setError('');
        try {
            const res = await authedFetch('/api/news/magazine-story-consent');
            if (res.status === 401) {
                setState('signed-out');
                return;
            }
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'Your Requests Could Not Load.');
            setRequests(Array.isArray(body.requests) ? body.requests : []);
            setState('ready');
        } catch (err) {
            setError(err?.message || 'Your Requests Could Not Load.');
            setState('error');
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const answer = async (request, decision) => {
        setBusyId(request.id);
        setNotice('');
        setError('');
        try {
            const res = await authedFetch('/api/news/magazine-story-consent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: request.id, decision }),
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false || !body?.request) {
                throw new Error(body?.error || 'That Answer Could Not Be Saved.');
            }
            setRequests((list) => list.map((r) => (r.id === body.request.id ? body.request : r)));
            setNotice(
                body.request.status === 'granted'
                    ? 'Thanks. Your Story Can Print In This Issue.'
                    : 'Got It. Your Story Will Not Print.'
            );
        } catch (err) {
            setError(err?.message || 'That Answer Could Not Be Saved.');
        } finally {
            setBusyId('');
        }
    };

    return (
        <>
            <Head>
                <title>Magazine Story Permission | Smarter.Poker</title>
                <meta name="robots" content="noindex, nofollow" />
                <meta name="description" content="Answer a Smarter.Poker Magazine story request." />
            </Head>
            <main className={`smarterdesign ${styles.page}`}>
                <div className={styles.column}>
                    <nav className="sd-header-back" aria-label="Back">
                        <Link href="/hub/magazine" className="sd-button">
                            Back To The Magazine
                        </Link>
                    </nav>
                    <header className={`sd-masthead ${styles.masthead}`}>
                        <p className={styles.eyebrow}>Smarter.Poker Magazine</p>
                        <h1>Your Story Permission</h1>
                        <p className={styles.lede}>
                            Some Months We Would Like To Feature A Player. It Only Prints If You Say Yes.
                        </p>
                        <a
                            href="#how-it-works"
                            className="sd-header-help"
                            data-focus-custom=""
                            aria-label="Help For Your Story Permission"
                        >
                            <img src={SD_HEADER_HELP_ICON} alt="" width="36" height="37" draggable={false} />
                        </a>
                    </header>

                    {notice && (
                        <p className={styles.notice} role="status">
                            {notice}
                        </p>
                    )}
                    {error && (
                        <p className={styles.error} role="alert">
                            {error}
                        </p>
                    )}

                    {state === 'loading' && (
                        <section className={`sd-panel ${styles.empty}`} role="status">
                            Loading Your Requests...
                        </section>
                    )}
                    {state === 'signed-out' && (
                        <section className={`sd-panel ${styles.empty}`}>
                            <p>Sign In To See And Answer Your Story Requests.</p>
                            <Link href="/auth/login?redirect=/hub/magazine/permission" className="sd-button sd-primary">
                                Sign In
                            </Link>
                        </section>
                    )}
                    {state === 'error' && (
                        <section className={`sd-panel ${styles.empty}`}>
                            <button type="button" className="sd-button" onClick={load}>
                                Try Again
                            </button>
                        </section>
                    )}
                    {state === 'ready' && requests.length === 0 && (
                        <section className={`sd-panel ${styles.empty}`}>
                            You Have No Story Requests Right Now.
                        </section>
                    )}
                    {state === 'ready' &&
                        requests.map((request) => (
                            <RequestCard key={request.id} request={request} busy={busyId === request.id} onAnswer={answer} />
                        ))}

                    <section id="how-it-works" className={`sd-panel ${styles.help}`} aria-labelledby="how-it-works-title">
                        <h2 id="how-it-works-title" className={styles.cardTitle}>
                            How It Works
                        </h2>
                        <ul className={styles.helpList}>
                            <li>We Only Ask When You Earned A Spot, Like Club Champion Or The Hand Of The Month.</li>
                            <li>The Story Shows Your Screen Name And The Results Above. Nothing Else.</li>
                            <li>If You Say No Or Never Answer, The Story Is Left Out And Your Name Is Not Printed.</li>
                            <li>You Can Take Back A Yes Here Until The Issue Is Printed.</li>
                        </ul>
                    </section>
                </div>
            </main>
        </>
    );
}
