import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import ClubCheckIn from "./ClubCheckIn";
import RewardPop, { rewardArt } from "./RewardPop";
import styles from "./RewardPop.module.css";
import { useRouter } from "next/router";
import { useAvatar } from "../../contexts/AvatarContext";
import {
  announceAnswer,
  answerStreakChoice,
  requestPassport,
} from "../../lib/rewards/passportClient";
import { eventBus, EventType } from "../../engine/EventBus";
import {
  chicagoRewardDate,
  dateCopy,
  diamondsCopy,
  dismissReward,
  isPassportVisit,
  protectCopy,
  readyToClaim,
  rewardDismissed,
  streakChoice,
} from "../../lib/rewards/passportMember.mjs";

export default function PassportVisit() {
  const { user } = useAvatar();
  const router = useRouter();
  const [notice, setNotice] = useState(null);
  const [choice, setChoice] = useState(null);
  const [club, setClub] = useState(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const asked = useRef("");
  const path = router.asPath.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
  const qualifies =
    router.isReady && isPassportVisit(path, router.query.from === "wallet");
  useEffect(() => {
    setNotice(null);
    setChoice(null);
    setClub(null);
    setIssue("");
    asked.current = "";
    if (!user?.id || !qualifies || window.self !== window.top) return;
    let inFlight = false;
    let active = true;
    let completed = "";
    async function visit() {
      if (!active || inFlight || document.visibilityState !== "visible") return;
      const key = "sp:hub-passport:claim:" + user.id;
      const date = chicagoRewardDate();
      try {
        if (completed === date || window.sessionStorage.getItem(key) === date)
          return;
      } catch (_) {
        if (completed === date) return;
      }
      // The question is on screen. Asking the server again would only repeat it.
      if (asked.current === date) return;
      inFlight = true;
      try {
        const result = await requestPassport("visit", { canAsk: true });
        if (result.program !== "daily_v1" && result.program !== "legacy")
          return;
        if (streakChoice(result)) {
          if (!active) return;
          asked.current = date;
          if (path !== "/hub/daily-rewards")
            setChoice({ id: user.id, state: result });
          window.dispatchEvent(
            new CustomEvent("sp:passport-updated", {
              detail: { userId: user.id, state: result },
            }),
          );
          return;
        }
        // Whether a club check-in is waiting could not be read, so this visit is asked again.
        if (!result.clubCheckInUnread) {
          completed = date;
          try {
            window.sessionStorage.setItem(key, result.date || date);
          } catch (_) {}
        }
        if (active && readyToClaim(result)) {
          if (path !== "/hub/daily-rewards" && !rewardDismissed(user.id, date))
            setClub({ id: user.id, state: result });
        } else if (
          active &&
          result.program === "daily_v1" &&
          result.newVisit === true &&
          path !== "/hub/daily-rewards"
        ) {
          setNotice({
            id: user.id,
            slot: result.slot,
            choice: result.choicePending,
            diamonds: result.receipt?.diamonds || 0,
          });
        }
        // A visit that paid the daily check-in tells the wallet readers, as every other earn does.
        if (
          result.program === "daily_v1" &&
          result.newVisit === true &&
          result.receipt?.diamonds > 0
        ) {
          try {
            eventBus.emit(EventType.DIAMONDS_EARNED, {
              amount: result.receipt.diamonds,
              source: "daily_v1_checkin",
            });
          } catch (_) {
            /* Best Effort: The Wallet Reads Its Balance From The Server. */
          }
        }
        if (active)
          window.dispatchEvent(
            new CustomEvent("sp:passport-updated", {
              detail: { userId: user.id, state: result },
            }),
          );
      } catch (_) {
        // A lost response stays retryable. The database owns the member/date receipt.
      } finally {
        inFlight = false;
      }
    }
    visit();
    const interval = window.setInterval(visit, 60000);
    document.addEventListener("visibilitychange", visit);
    window.addEventListener("pageshow", visit);
    window.addEventListener("online", visit);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", visit);
      window.removeEventListener("pageshow", visit);
      window.removeEventListener("online", visit);
    };
  }, [user?.id, qualifies, path]);
  // With nothing left to press, the notice leaves by itself: the install bar waits for it.
  const finished = club ? !readyToClaim(club.state) : Boolean(notice && !notice.choice);
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => {
      setClub(null);
      setNotice(null);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [finished]);
  async function answer(protect) {
    if (busy || !user?.id) return;
    const id = user.id;
    setBusy(true);
    setIssue("");
    try {
      const result = await answerStreakChoice(id, protect);
      asked.current = "";
      setChoice(null);
      try {
        window.sessionStorage.setItem("sp:hub-passport:claim:" + id, result.date);
      } catch (_) {}
      setNotice({
        id,
        slot: result.slot,
        choice: result.choicePending,
        diamonds: result.receipt?.diamonds || 0,
      });
      announceAnswer(result, protect);
      window.dispatchEvent(
        new CustomEvent("sp:passport-updated", {
          detail: { userId: id, state: result },
        }),
      );
    } catch (error) {
      setIssue(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (choice && qualifies && choice.id === user?.id)
    return (
      <RewardPop label="You Missed A Day" src={rewardArt("stamp4")}>
        <strong role="status" className={styles.title}>
          You Missed A Day
        </strong>
        <p className={styles.note}>
          Protect {dateCopy(streakChoice(choice.state))} And Keep Your Streak,
          Or Start Again At Day 1.
        </p>
        {issue && (
          <p role="alert" className={styles.issue}>
            {issue}
          </p>
        )}
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => answer(true)}
        >
          {busy ? "Checking…" : protectCopy(choice.state)}
        </button>
        <button
          type="button"
          className={styles.secondary}
          disabled={busy}
          onClick={() => answer(false)}
        >
          Start Again
        </button>
      </RewardPop>
    );
  if (club && qualifies && club.id === user?.id)
    return (
      <ClubCheckIn
        compact
        userId={club.id}
        state={club.state}
        onDismiss={() => {
          dismissReward(club.id);
          setClub(null);
        }}
        onState={(state) => {
          setClub(state.clubCheckIn ? { id: club.id, state } : null);
          window.dispatchEvent(
            new CustomEvent("sp:passport-updated", {
              detail: { userId: club.id, state },
            }),
          );
        }}
      />
    );
  if (!notice || !qualifies || notice.id !== user?.id) return null;
  return (
    <RewardPop
      label="Passport Update"
      src={rewardArt("stamp" + notice.slot)}
      gems={notice.diamonds > 0}
      onDismiss={() => setNotice(null)}
      dismissLabel="Dismiss Passport Update"
    >
      <strong role="status" className={styles.title}>
        Passport Stamped Today
      </strong>
      {notice.diamonds > 0 && (
        <p className={styles.prize}>
          <b>{diamondsCopy(notice.diamonds)}</b>
        </p>
      )}
      <Link href="/hub/daily-rewards" className={styles.primary}>
        {notice.choice ? "Choose Your Milestone Reward" : "View My Passport"}
      </Link>
    </RewardPop>
  );
}
