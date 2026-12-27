/**
 * The reader desk under the magazine flipbook (Dan, 2026-12-23), #SmarterDesign:
 *   1. The Smarter.Poker Test board: this month's top 10 (screen name, picture,
 *      score), the reader's own rank and score. Every player is ranked alike;
 *      nobody is labelled. No reward of any kind.
 *   2. Send Us A Hand: game, stakes, the hand in the player's own words or a
 *      replay link they shared, and the required permission box. Up to 3 a
 *      month. A hand prints only after an admin approves and picks it.
 * Full-width page sections, never a pop-up.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { authedFetch } from '../../lib/authUtils';
import { READER_HAND_GAMES, READER_HAND_PERMISSION_TEXT, READER_HAND_TEXT_MAX } from '../../lib/magazine/readerHands.mjs';
import { useMagazineQuiz } from './useMagazineQuiz';
import styles from './MagazineReaderDesk.module.css';

const DEFAULT_AVATAR = '/images/global-header/header-default-avatar-192.62d36efb33.png';

async function readJson(res) {
    try {
        return await res.json();
    } catch {
        return {};
    }
}

function loginHref(slug) {
    return `/auth/login?redirect=${encodeURIComponent(`/hub/magazine/${slug || 'latest'}`)}`;
}

function QuizBoard({ slug, quizPage, onOpenQuiz }) {
    const [loaded] = useMagazineQuiz(slug);
    // No slug (a draft preview): the board opens once the issue is published.
    const quiz = slug ? loaded : { ...loaded, status: 'unavailable' };
    const board = quiz.board;
    const entries = board?.entries || [];
    const you = board?.you || null;
    const month = board?.monthLabel || 'This Month';
    return (
        <section className={`sd-panel ${styles.panel}`} aria-labelledby="mag-quiz-board-title">
            <div className={styles.head}>
                <div>
                    <p className={styles.eyebrow}>The Smarter.Poker Test</p>
                    <h2 id="mag-quiz-board-title" className={styles.title}>
                        {`${month} Top 10`}
                    </h2>
                </div>
                {quizPage ? (
                    <button type="button" className="sd-button sd-primary" onClick={() => onOpenQuiz?.(quizPage)}>
                        {you ? 'See Your Answers' : 'Take The Test'}
                    </button>
                ) : null}
            </div>
            <div className={styles.metrics}>
                <div className="sd-metric">
                    <span className={styles.metricLabel}>Your Rank</span>
                    <strong className={styles.metricValue}>{you ? `#${you.rank}` : 'Not Yet'}</strong>
                </div>
                <div className="sd-metric">
                    <span className={styles.metricLabel}>Your Score</span>
                    <strong className={styles.metricValue}>{you ? `${you.correct} Of ${you.total}` : 'Not Yet'}</strong>
                </div>
                <div className="sd-metric">
                    <span className={styles.metricLabel}>Players This Month</span>
                    <strong className={styles.metricValue}>{(board?.players || 0).toLocaleString('en-US')}</strong>
                </div>
            </div>
            {quiz.status === 'loading' || quiz.status === 'idle' ? <p className={styles.note}>Loading The Board.</p> : null}
            {quiz.status === 'unavailable' ? <p className={styles.note}>The Board Opens Once This Issue Is Published.</p> : null}
            {quiz.status === 'ready' && entries.length === 0 ? (
                <p className={styles.note}>No Scores Yet. Be The First On The {month} Board.</p>
            ) : null}
            {entries.length > 0 ? (
                <ol className={styles.board}>
                    {entries.map((e) => (
                        <li key={e.rank} className={`${styles.row} ${e.isYou ? styles.rowYou : ''}`}>
                            <span className={styles.rank}>{e.rank}</span>
                            <img
                                className={styles.avatar}
                                src={e.avatarUrl || DEFAULT_AVATAR}
                                alt=""
                                width={36}
                                height={36}
                                loading="lazy"
                                onError={(ev) => {
                                    if (ev.currentTarget.dataset.fb) return;
                                    ev.currentTarget.dataset.fb = '1';
                                    ev.currentTarget.src = DEFAULT_AVATAR;
                                }}
                            />
                            <span className={styles.name}>
                                {e.displayName}
                                {e.isYou ? <span className={styles.youTag}>You</span> : null}
                            </span>
                            <span className={styles.score}>{`${e.correct} / ${e.total}`}</span>
                        </li>
                    ))}
                </ol>
            ) : null}
            <p className={styles.fine}>
                One Score Per Player Per Issue: Your First Attempt Is The One That Counts. Ties Go To Whoever Finished First.
            </p>
            {quiz.status === 'ready' && !quiz.signedIn ? (
                <p className={styles.note}>
                    Guests Can Take The Test, But The Score Is Not Saved.{' '}
                    <Link className={styles.link} href={loginHref(slug)}>
                        Sign In To Save Your Score
                    </Link>
                </p>
            ) : null}
        </section>
    );
}

function HandForm({ slug }) {
    const [state, setState] = useState('loading'); // loading | signed-out | ready | error
    const [info, setInfo] = useState(null);
    const [game, setGame] = useState('nlh');
    const [stakes, setStakes] = useState('');
    const [handText, setHandText] = useState('');
    const [replay, setReplay] = useState('');
    const [permission, setPermission] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        try {
            const res = await authedFetch('/api/news/magazine-hands');
            if (res.status === 401) {
                setState('signed-out');
                return;
            }
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'The Form Could Not Load.');
            setInfo(body);
            setState('ready');
        } catch (err) {
            setError(err?.message || 'The Form Could Not Load.');
            setState('error');
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const send = async (ev) => {
        ev.preventDefault();
        if (!permission) {
            setError('Tick The Box To Give Permission To Print Your Hand.');
            return;
        }
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await authedFetch('/api/news/magazine-hands', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'submit', game, stakes, handText, replay, permissionToPrint: permission }),
            });
            const body = await readJson(res);
            if (!res.ok || body?.success === false) throw new Error(body?.error || 'Your Hand Did Not Send.');
            setNotice('Thanks. Your Hand Is In. An Editor Reviews Every Hand Before Anything Prints.');
            setStakes('');
            setHandText('');
            setReplay('');
            setPermission(false);
            await load();
        } catch (err) {
            setError(err?.message || 'Your Hand Did Not Send.');
        } finally {
            setBusy(false);
        }
    };

    const remaining = Number(info?.remainingThisMonth ?? 0);
    const submissions = Array.isArray(info?.submissions) ? info.submissions : [];
    const games = Array.isArray(info?.games) && info.games.length ? info.games : READER_HAND_GAMES;

    return (
        <section className={`sd-panel ${styles.panel}`} aria-labelledby="mag-hand-title">
            <div className={styles.head}>
                <div>
                    <p className={styles.eyebrow}>Reader Hand Of The Month</p>
                    <h2 id="mag-hand-title" className={styles.title}>
                        Send Us A Hand
                    </h2>
                </div>
            </div>
            <p className={styles.lede}>
                Played A Hand Worth Printing? Tell It In Your Own Words Or Paste A Replay Link You Shared From Club Arena.
                Each Month The Editors Pick One For The Issue.
            </p>
            {state === 'loading' ? <p className={styles.note}>Loading.</p> : null}
            {state === 'signed-out' ? (
                <Link className="sd-button sd-primary" href={loginHref(slug)}>
                    Sign In To Send A Hand
                </Link>
            ) : null}
            {state === 'error' ? <p className={styles.bad}>{error}</p> : null}
            {state === 'ready' ? (
                <form className={styles.form} onSubmit={send} noValidate>
                    <div className={styles.fieldRow}>
                        <label className={styles.field}>
                            <span className={styles.label}>Game</span>
                            <select className={styles.input} value={game} onChange={(e) => setGame(e.target.value)} disabled={busy || remaining < 1}>
                                {games.map((g) => (
                                    <option key={g.key} value={g.key}>
                                        {g.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Stakes</span>
                            <input
                                className={styles.input}
                                value={stakes}
                                maxLength={40}
                                placeholder="1/2, 5/10, 25K Buy-In"
                                onChange={(e) => setStakes(e.target.value)}
                                disabled={busy || remaining < 1}
                            />
                        </label>
                    </div>
                    <label className={styles.field}>
                        <span className={styles.label}>The Hand In Your Words</span>
                        <textarea
                            className={`${styles.input} ${styles.textarea}`}
                            value={handText}
                            maxLength={READER_HAND_TEXT_MAX}
                            rows={5}
                            placeholder="Positions, Stacks, The Action On Each Street, And What You Were Thinking."
                            onChange={(e) => setHandText(e.target.value)}
                            disabled={busy || remaining < 1}
                        />
                        <span className={styles.count}>{`${handText.length} / ${READER_HAND_TEXT_MAX}`}</span>
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Replay Link (Optional)</span>
                        <input
                            className={styles.input}
                            value={replay}
                            maxLength={80}
                            placeholder="smarter.poker/h/TSbeXaMy"
                            onChange={(e) => setReplay(e.target.value)}
                            disabled={busy || remaining < 1}
                        />
                    </label>
                    <label className={styles.check}>
                        <input
                            type="checkbox"
                            checked={permission}
                            required
                            onChange={(e) => setPermission(e.target.checked)}
                            disabled={busy || remaining < 1}
                        />
                        <span>{info?.permissionText || READER_HAND_PERMISSION_TEXT}</span>
                    </label>
                    <div className={styles.actions}>
                        <button type="submit" className="sd-button sd-primary" disabled={busy || !permission || remaining < 1}>
                            {busy ? 'Sending' : 'Send My Hand'}
                        </button>
                        <span className={styles.note}>
                            {remaining > 0
                                ? `You Can Send ${remaining} More This Month.`
                                : `You Have Sent ${Number(info?.monthlyLimit) || 3} Hands This Month. Send Another Next Month.`}
                        </span>
                    </div>
                    {notice ? <p className={styles.ok} role="status">{notice}</p> : null}
                    {error ? <p className={styles.bad} role="alert">{error}</p> : null}
                </form>
            ) : null}
            {state === 'ready' && submissions.length > 0 ? (
                <div className={styles.mine}>
                    <p className={styles.label}>Your Hands</p>
                    <ul className={styles.mineList}>
                        {submissions.map((s) => (
                            <li key={s.id} className={styles.mineRow}>
                                <span>{`${s.game}, ${s.stakes}`}</span>
                                <span className={s.status === 'picked' ? styles.ok : styles.note}>{s.statusLabel}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </section>
    );
}

export default function MagazineReaderDesk({ slug, quizPage = 0, onOpenQuiz }) {
    return (
        <div className={`smarterdesign ${styles.desk}`} data-magazine-reader-desk="1">
            <QuizBoard slug={slug} quizPage={quizPage} onOpenQuiz={onOpenQuiz} />
            <HandForm slug={slug} />
        </div>
    );
}
