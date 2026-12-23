import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./Passport.module.css";
import { useRouter } from "next/router";
import { useAvatar } from "../../contexts/AvatarContext";
import { requestPassport } from "../../lib/rewards/passportClient";
import { eventBus, EventType } from "../../engine/EventBus";
import {
  chicagoRewardDate,
  diamondsCopy,
  isPassportVisit,
} from "../../lib/rewards/passportMember.mjs";

export default function PassportVisit() {
  const { user } = useAvatar();
  const router = useRouter();
  const [notice, setNotice] = useState(null);
  const path = router.asPath.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
  const qualifies =
    router.isReady && isPassportVisit(path, router.query.from === "wallet");
  useEffect(() => {
    setNotice(null);
    if (!user?.id || !qualifies || window.self !== window.top) return;
    let inFlight = false;
    let active = true;
    let completed = "";
    async function visit() {
      if (!active || inFlight || document.visibilityState !== "visible") return;
      const key = "sp:hub-passport:" + user.id;
      const date = chicagoRewardDate();
      try {
        if (completed === date || window.sessionStorage.getItem(key) === date)
          return;
      } catch (_) {
        if (completed === date) return;
      }
      inFlight = true;
      try {
        const result = await requestPassport("visit");
        if (result.program !== "daily_v1" && result.program !== "legacy")
          return;
        completed = date;
        try {
          window.sessionStorage.setItem(key, result.date || date);
        } catch (_) {}
        if (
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
  if (!notice || !qualifies || notice.id !== user?.id) return null;
  return (
    <aside className={styles.visitNotice} aria-label="Passport Update">
      <img
        src={"/rewards/daily-v2/stamp" + notice.slot + ".webp"}
        width={48}
        height={48}
        alt=""
      />
      <div>
        <strong role="status">
          Passport Stamped Today
          {notice.diamonds > 0 ? " · " + diamondsCopy(notice.diamonds) : ""}
        </strong>
        <Link href="/hub/daily-rewards">
          {notice.choice ? "Choose Your Milestone Reward" : "View My Passport"}
        </Link>
      </div>
      <button
        aria-label="Dismiss Passport Update"
        type="button"
        onClick={() => setNotice(null)}
      >
        ×
      </button>
    </aside>
  );
}
