import Head from "next/head";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAvatar } from "../../../src/contexts/AvatarContext";
import UniversalHeader from "../../../src/components/ui/UniversalHeader";
import {
  announceAnswer,
  answerStreakChoice,
  requestPassport,
} from "../../../src/lib/rewards/passportClient";
import { selectedAlbumCover } from "../../../src/lib/rewards/profileCosmetics.mjs";
import ClubCheckIn from "../../../src/components/rewards/ClubCheckIn";
import PassportStudy from "../../../src/components/rewards/PassportStudy";
import {
  checkInLine,
  dateCopy,
  diamondsCopy,
  protectCopy,
  protectionLine,
  recognitionDay,
  streakChoice,
} from "../../../src/lib/rewards/passportMember.mjs";
import {
  RewardClose,
  RewardStage,
  rewardArt,
} from "../../../src/components/rewards/RewardPop";
import pop from "../../../src/components/rewards/RewardPop.module.css";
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

function InfoDialog({
  item,
  day,
  upcoming,
  owned,
  equipped,
  busy,
  onEquip,
  onClose,
}) {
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
      className={pop.pop}
      data-place="dialog"
      aria-labelledby="passport-art-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <RewardStage src={rewardArt(item.art)} />
      <div className={pop.body}>
        {item.kind === "Engraved Recognition" && day && (
          <span className={styles.engraving}>
            World Hub · {day.toLocaleString("en-US")} Visits
            {day % 365 === 0 ? " · Year " + day / 365 : ""}
          </span>
        )}
        <h2 id="passport-art-title" className={pop.title}>
          {item.label}
        </h2>
        {day && (
          <p className={pop.kicker}>
            World Hub · {upcoming ? "Upcoming Visit " : "Visit "}
            {day.toLocaleString("en-US")}
          </p>
        )}
        <p className={pop.note}>{item.desc}</p>
        {owned && item.kind === "Passport Stamp" && (
          <PassportStudy key={item.id} slot={item.firstDay} />
        )}
        {owned &&
          ["Cabinet Display", "Permanent Cosmetic"].includes(item.kind) && (
            <button
              type="button"
              disabled={busy || equipped}
              className={pop.primary}
              onClick={() => onEquip(item.id)}
            >
              {equipped ? "Currently Equipped" : "Equip This Item"}
            </button>
          )}
        <Link href={guide} className={pop.link}>
          Explore The Reward Collection
        </Link>
      </div>
      <RewardClose autoFocus label="Close Reward Details" onClick={onClose} />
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
  const [older, setOlder] = useState([]);
  const [legacyRows, setLegacyRows] = useState(null);
  const [legacyEnd, setLegacyEnd] = useState(false);
  const [historyEnd, setHistoryEnd] = useState(false);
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
    setOlder([]);
    setLegacyRows(null);
    setLegacyEnd(false);
    setHistoryEnd(false);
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

  async function grant(action, date, id) {
    if (busy || !userId || (action === "claim" && !canonicalDate.test(date)))
      return;
    setBusy(true);
    setIssue("");
    const idAtClick = userId;
    try {
      const state = await requestPassport(action, { date, item: id });
      if (activeId.current === idAtClick) {
        sequence.current += 1;
        setRecord({ userId: idAtClick, state });
        if (action === "equip")
          window.dispatchEvent(new Event("sp:passport-equipped"));
      }
    } catch (error) {
      if (activeId.current === idAtClick) {
        if (error.rewardState) {
          sequence.current += 1;
          setRecord({ userId: idAtClick, state: error.rewardState });
        }
        setIssue(error.message);
      }
    } finally {
      if (activeId.current === idAtClick) setBusy(false);
    }
  }

  async function answer(protect) {
    if (busy || !userId) return;
    setBusy(true);
    setIssue("");
    const idAtClick = userId;
    try {
      const state = await answerStreakChoice(
        idAtClick,
        protect,
        Boolean(missed),
      );
      announceAnswer(state, protect);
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

  const missed = streakChoice(account);
  const enrolled = account?.program === "daily_v1";
  const day = Math.max(0, Number(account?.day) || 0);
  const slot = Math.max(1, Number(account?.slot) || ((day - 1 + 28) % 28) + 1);
  const hero = (enrolled && lookup("stamp-" + slot)) || defaultStamp;
  const newest = Array.isArray(account?.history) ? account.history : [];
  const receipts = [
    ...new Map([...older, ...newest].map((r) => [r.date, r])).values(),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const earned = Math.max(
    0,
    ...newest.map((r) => Number(r.day) || 0),
    day - (account?.claimed ? 0 : 1),
  );
  const worn = new Set((account?.equipped || []).map((entry) => entry.item));
  const firstSlot = 1 + 7 * Math.floor((slot - 1) / 7);
  async function earlier() {
    if (busy || !userId || !receipts.length) return;
    const before = receipts[receipts.length - 1].date;
    setBusy(true);
    setIssue("");
    try {
      const response = await requestPassport("history", { date: before });
      if (activeId.current === userId) {
        const rows = (response.history || []).filter((r) => r.date < before);
        setOlder((old) => [...old, ...rows]);
        setHistoryEnd(rows.length < 28);
      }
    } catch (error) {
      if (activeId.current === userId) setIssue(error.message);
    } finally {
      if (activeId.current === userId) setBusy(false);
    }
  }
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
  const owned = [...new Set(account?.owned || [])]
    .map(lookup)
    .filter((item) => item?.group === "hub");
  async function readLegacy() {
    if (busy || !userId) return;
    setBusy(true);
    setIssue("");
    try {
      const page = await requestPassport("legacy", {
        date: legacyRows?.at(-1)?.date,
      });
      if (activeId.current === userId) {
        const rows = page.legacyHistory || [];
        setLegacyRows((previous) => [...(previous || []), ...rows]);
        setLegacyEnd(new Set(rows.map((r) => r.date)).size < 28);
      }
    } catch (error) {
      if (activeId.current === userId) setIssue(error.message);
    } finally {
      if (activeId.current === userId) setBusy(false);
    }
  }
  const cover = lookup(selectedAlbumCover(account?.equipped));
  const coverStamp =
    cover &&
    owned.find(
      (item) =>
        item.kind === "Passport Stamp" &&
        (cover.id === "cosmetic-replaycover"
          ? item.firstDay >= 15 && item.firstDay <= 21
          : item.firstDay >= 22),
    );
  const currentHonors = (account?.receipt?.items || [])
    .map(lookup)
    .filter((item) => item?.kind === "Engraved Recognition");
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
          content="Track your daily Smarter.Poker World Hub passport stamps, free reward collection choices, streak milestones, and member visit history."
        />
        <link rel="canonical" href="https://smarter.poker/hub/daily-rewards" />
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
                    (account.claimed ? " · Visit " : " · Upcoming Visit ") +
                    day.toLocaleString("en-US")
                  : "Passport Collection"}
              </p>
              <h2>{enrolled && day ? hero.label : "Your Visit Album"}</h2>
              <p>
                {enrolled && day
                  ? "Your Qualifying Visits Build One Collection Across World Hub."
                  : "Collect A Stamp For Each Qualifying Visit And Choose A Permanent Reward Every Seven Visits."}
              </p>
              {enrolled && !missed && checkInLine(account) && (
                <p role="status">{checkInLine(account)}</p>
              )}
              {enrolled && missed && (
                <p role="status">
                  <strong>You Missed A Day.</strong> Protect {dateCopy(missed)}{" "}
                  And Keep Your Streak, Or Start Again At Day 1.
                </p>
              )}
              {enrolled && !missed && account.protection?.dates?.[0] && (
                <p>{dateCopy(account.protection.dates[0].date)} · Protected</p>
              )}
              {enrolled && !missed && protectionLine(account) && (
                <p>{protectionLine(account)}</p>
              )}
              {enrolled && account.protection?.canBuy && (
                <div className={styles.protect}>
                  <button
                    type="button"
                    className={missed ? styles.primary : styles.secondary}
                    disabled={busy}
                    onClick={() => answer(true)}
                  >
                    {busy ? "Checking…" : protectCopy(account)}
                  </button>
                  {missed && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={busy}
                      onClick={() => answer(false)}
                    >
                      Start Again
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              className={styles.artButton}
              onClick={() =>
                setDetail({
                  item: lookup(hero.id) || hero,
                  day: enrolled && day,
                  upcoming: enrolled && !account.claimed,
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
                href="/auth/login?redirect=/hub/daily-rewards"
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
            <ClubCheckIn
              userId={userId}
              state={account}
              onState={(state) => {
                if (activeId.current !== userId) return;
                sequence.current += 1;
                setRecord({ userId, state });
              }}
            />
          )}
          {enrolled && (
            <>
              {currentHonors.length > 0 && (
                <section className={styles.panel}>
                  <p className={styles.kicker}>World Hub Recognition</p>
                  {currentHonors.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={styles.tile}
                      onClick={() =>
                        setDetail({ item, day: account.receipt.day })
                      }
                    >
                      <RewardImage item={item} small />
                      <strong>{item.label}</strong>
                      <span>
                        {account.receipt.day.toLocaleString("en-US")} Visits
                      </span>
                    </button>
                  ))}
                </section>
              )}
              <section className={styles.panel}>
                <p className={styles.kicker}>Visit Passport</p>
                <h2>Chapter {account.chapter}</h2>
                <div className={styles.strip}>
                  {Array.from({ length: 7 }, (_, i) => firstSlot + i).map(
                    (s) => {
                      const item = lookup("stamp-" + s),
                        ordinal = day + s - slot;
                      return item ? (
                        <button
                          key={s}
                          type="button"
                          aria-current={s === slot ? "true" : undefined}
                          aria-label={"Visit " + ordinal + " · " + item.label}
                          onClick={() =>
                            setDetail({
                              item,
                              day: ordinal,
                              upcoming: ordinal > earned,
                            })
                          }
                        >
                          <img
                            src={images + item.art + ".webp"}
                            alt=""
                            width="50"
                            height="50"
                          />
                          {ordinal.toLocaleString("en-US")}
                        </button>
                      ) : null;
                    },
                  )}
                </div>
                <p className={styles.stripCaption}>
                  {earned.toLocaleString("en-US")} Qualifying Visits
                </p>
              </section>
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
                          onClick={() => grant("claim", offer.date, id)}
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
                  {cover && (
                    <div className={styles.cover}>
                      <RewardImage item={cover} small />
                      <div>
                        <p className={styles.kicker}>Equipped Album Cover</p>
                        <h3>{cover.label}</h3>
                        {coverStamp && (
                          <button
                            type="button"
                            className={styles.link}
                            onClick={() => setDetail({ item: coverStamp })}
                          >
                            {cover.id === "cosmetic-replaycover"
                              ? "Open Final Table Replays"
                              : "Open Position Lab"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <h2>My Collection</h2>
                  <div
                    className={
                      styles.grid +
                      (worn.has("shelf-shelfgallery")
                        ? " " + styles.gallery
                        : "")
                    }
                  >
                    {owned.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={styles.tile}
                        onClick={() =>
                          setDetail({ item, day: recognitionDay(item, earned) })
                        }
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
                {(account.protection?.dates || []).map((row) => (
                  <p key={row.date}>
                    <b>{dateCopy(row.date)} · Protected</b> By{" "}
                    {row.source === "vip" ? "VIP" : "Your Streak Shield"}
                  </p>
                ))}
                {receipts.length === 0 ? (
                  <p>Your Stamped Visits Will Appear Here.</p>
                ) : (
                  <ol className={styles.history}>
                    {receipts.map((receipt) => (
                      <li key={receipt.date}>
                        <div>
                          <b>Visit {receipt.day}</b>
                          <span>{receipt.date}</span>
                          {receipt.diamonds > 0 && (
                            <span>{diamondsCopy(receipt.diamonds)}</span>
                          )}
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
                {legacyRows && (
                  <section>
                    <h3>Saved Login Rewards</h3>
                    {legacyRows.length === 0 ? (
                      <p>No Earlier Login Credits Were Found.</p>
                    ) : (
                      <ol className={styles.history}>
                        {legacyRows.map((r) => (
                          <li key={r.reference || r.claimedAt}>
                            <div>
                              <b>{r.diamonds} Diamonds</b>
                              <span>{r.date}</span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )}
                {!legacyEnd && (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={readLegacy}
                  >
                    {legacyRows
                      ? "Earlier Login Credits"
                      : "Saved Login Rewards"}
                  </button>
                )}
                {!historyEnd && newest.length >= 28 && (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={earlier}
                  >
                    Earlier Receipts
                  </button>
                )}
              </section>
            </>
          )}
          <nav className={styles.nav} aria-label="Daily Reward Destinations">
            <Link className={styles.primary} href={guide}>
              Explore All Daily Rewards
            </Link>
            <a className={styles.secondary} href="/hub/club-arena">
              Open Club Arena
            </a>
          </nav>
        </div>
        {detail && (
          <InfoDialog
            {...detail}
            owned={
              !detail.upcoming && owned.some((x) => x.id === detail.item.id)
            }
            equipped={worn.has(detail.item.id)}
            busy={busy}
            onEquip={(id) => grant("equip", null, id)}
            onClose={() => setDetail(null)}
          />
        )}
      </main>
    </>
  );
}
