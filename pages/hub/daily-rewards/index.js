import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAvatar } from "../../../src/contexts/AvatarContext";
import UniversalHeader from "../../../src/components/ui/UniversalHeader";
import { requestPassport } from "../../../src/lib/rewards/passportClient";
import styles from "../../../src/components/rewards/Passport.module.css";

const images = "/rewards/daily-v2/";
const guide = "/hub/daily-rewards/collection";
const canonicalDate = /^\d{4}-\d{2}-\d{2}$/;
const defaultStamp = { id: "stamp-1", art: "stamp1", label: "Spade Stamp" };

function RewardImage({ item, small = false }) {
  return (
    <img
      className={small ? styles.thumb : styles.object}
      src={images + item.art + ".webp"}
      alt={item.label}
      width={small ? 60 : 184}
      height={small ? 60 : 184}
    />
  );
}

function InfoDialog({ item, day, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="passport-art-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <button
        autoFocus
        type="button"
        className={styles.close}
        onClick={onClose}
        aria-label="Close Reward Details"
      >
        ×
      </button>
      <RewardImage item={item} />
      <h2 id="passport-art-title">{item.label}</h2>
      {day && (
        <p className={styles.kicker}>
          World Hub · Visit {day.toLocaleString("en-US")}
        </p>
      )}
      <p>{item.desc}</p>
      <Link href={guide} className={styles.link}>
        Explore The Reward Collection
      </Link>
    </dialog>
  );
}

export default function DailyPassport() {
  const { user, initializing } = useAvatar();
  const userId = user?.id;
  const [catalog, setCatalog] = useState(null);
  const [catalogIssue, setCatalogIssue] = useState(false);
  const [revision, setRevision] = useState(0);
  const [record, setRecord] = useState(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  const sequence = useRef(0);
  const activeId = useRef(userId);
  const account = record && record.userId === userId ? record.state : null;
  const items = catalog?.index || [];
  const lookup = (id) => items.find((entry) => entry.id === id);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogIssue(false);
    fetch(images + "catalog.json", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((data) => {
        if (!Array.isArray(data.index)) throw new Error();
        setCatalog(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogIssue(true);
      });
    return () => controller.abort();
  }, [revision]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const generation = ++sequence.current;
    try {
      const state = await requestPassport();
      if (sequence.current === generation && activeId.current === userId) {
        setRecord({ userId, state });
        setIssue("");
      }
    } catch (error) {
      if (sequence.current === generation && activeId.current === userId)
        setIssue(error.message);
    }
  }, [userId]);

  useEffect(() => {
    activeId.current = userId;
    setRecord(null);
    setIssue("");
    setBusy(false);
    setDetail(null);
    if (!userId) return;
    const updated = (event) => {
      if (event.detail?.userId === userId) {
        sequence.current += 1;
        setRecord({ userId, state: event.detail.state });
        setIssue("");
      }
    };
    window.addEventListener("sp:passport-updated", updated);
    refresh();
    return () => {
      sequence.current += 1;
      window.removeEventListener("sp:passport-updated", updated);
    };
  }, [userId, refresh]);

  async function claim(date, id) {
    if (busy || !userId || !canonicalDate.test(date)) return;
    setBusy(true);
    setIssue("");
    const idAtClick = userId;
    try {
      const state = await requestPassport("claim", { date, item: id });
      if (activeId.current === idAtClick) {
        sequence.current += 1;
        setRecord({ userId: idAtClick, state });
      }
    } catch (error) {
      if (activeId.current === idAtClick) setIssue(error.message);
    } finally {
      if (activeId.current === idAtClick) setBusy(false);
    }
  }

  const enrolled = account?.program === "daily_v1";
  const day = Math.max(0, Number(account?.day) || 0);
  const slot = Math.max(1, Number(account?.slot) || ((day - 1 + 28) % 28) + 1);
  const hero = (enrolled && lookup("stamp-" + slot)) || defaultStamp;
  const receipts = Array.isArray(account?.history) ? account.history : [];
  const pending =
    account?.pendingChoices ||
    (account?.choicePending
      ? [
          {
            date: account.receipt?.date || account.date,
            day,
            choices: account.choices,
          },
        ]
      : []);
  const owned = [...new Set(account?.owned || [])].map(lookup).filter(Boolean);
  const retry = () => {
    setRevision((n) => n + 1);
    refresh();
  };

  return (
    <>
      <Head>
        <title>World Hub Passport | Smarter.Poker</title>
        <meta
          name="description"
          content="Your Daily Stamps, Collection Choices, And World Hub Visit History."
        />
      </Head>
      <UniversalHeader pageDepth={2} />
      <main className={styles.page}>
        <div className={styles.wrap}>
          <Link href="/hub" className={styles.back}>
            ‹ World Hub
          </Link>
          <header>
            <p className={styles.kicker}>Daily Rewards</p>
            <h1>World Hub Passport</h1>
          </header>
          <section className={styles.hero} aria-live="polite">
            <div>
              <p className={styles.kicker}>
                {enrolled && day
                  ? "Chapter " +
                    account.chapter +
                    " · Visit " +
                    day.toLocaleString("en-US")
                  : "Passport Collection"}
              </p>
              <h2>{enrolled && day ? hero.label : "Your Visit Album"}</h2>
              <p>
                {enrolled && day
                  ? "Your Qualifying Visits Build One Collection Across World Hub."
                  : "Collect A Stamp For Each Qualifying Visit And Choose A Permanent Reward Every Seven Visits."}
              </p>
            </div>
            <button
              type="button"
              className={styles.artButton}
              onClick={() =>
                setDetail({
                  item: lookup(hero.id) || hero,
                  day: enrolled && day,
                })
              }
              aria-label={"Inspect " + hero.label}
            >
              <RewardImage item={hero} />
            </button>
          </section>
          {initializing || (userId && !account && !issue) ? (
            <p role="status">Loading Your Passport…</p>
          ) : null}
          {!initializing && !userId && (
            <p>
              <Link
                className={styles.primary}
                href="/auth/signin?redirect=/hub/daily-rewards"
              >
                Sign In To View Your Passport
              </Link>
            </p>
          )}
          {userId && account?.program === "legacy" && (
            <section className={styles.panel}>
              <h2>Your Current Rewards</h2>
              <p>
                Your Account Uses The Current Daily Login Rewards. You Can
                Explore The Passport Collection Here.
              </p>
              <Link className={styles.link} href="/hub/smarter-rewards">
                Open Smarter Rewards
              </Link>
            </section>
          )}
          {(issue || catalogIssue) && (
            <div className={styles.panel} role="alert">
              <p>{issue || "Reward Artwork Could Not Be Loaded."}</p>
              <button
                className={styles.secondary}
                type="button"
                onClick={retry}
              >
                Try Again
              </button>
            </div>
          )}
          {enrolled && (
            <>
              {pending.map((offer) => (
                <section className={styles.panel} key={offer.date}>
                  <p className={styles.kicker}>
                    Visit {offer.day} · {offer.date}
                  </p>
                  <h2>Choose Your Collection Reward</h2>
                  <div className={styles.choices}>
                    {(offer.choices || []).map((id) => {
                      const item = lookup(id);
                      return item ? (
                        <button
                          key={id}
                          type="button"
                          disabled={busy}
                          className={styles.tile}
                          onClick={() => claim(offer.date, id)}
                        >
                          <RewardImage item={item} small />
                          <span>{item.label}</span>
                        </button>
                      ) : null;
                    })}
                  </div>
                </section>
              ))}
              {owned.length > 0 && (
                <section className={styles.panel}>
                  <h2>My Collection</h2>
                  <div className={styles.grid}>
                    {owned.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={styles.tile}
                        onClick={() => setDetail({ item })}
                      >
                        <RewardImage item={item} small />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className={styles.panel}>
                <h2>Visit History</h2>
                {receipts.length === 0 ? (
                  <p>Your Stamped Visits Will Appear Here.</p>
                ) : (
                  <ol className={styles.history}>
                    {receipts.map((receipt) => (
                      <li key={receipt.date}>
                        <div>
                          <b>Visit {receipt.day}</b>
                          <span>{receipt.date}</span>
                        </div>
                        <div>
                          {(receipt.items || []).map((id) => {
                            const item = lookup(id);
                            return item ? (
                              <button
                                type="button"
                                className={styles.link}
                                key={id}
                                onClick={() =>
                                  setDetail({ item, day: receipt.day })
                                }
                              >
                                {item.label}
                              </button>
                            ) : null;
                          })}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
          <nav className={styles.nav} aria-label="Daily Reward Destinations">
            <Link className={styles.primary} href={guide}>
              Explore All Daily Rewards
            </Link>
            <Link className={styles.secondary} href="/hub/club-arena">
              Open Club Arena
            </Link>
          </nav>
        </div>
        {detail && <InfoDialog {...detail} onClose={() => setDetail(null)} />}
      </main>
    </>
  );
}
