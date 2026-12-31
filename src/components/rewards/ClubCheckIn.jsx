import { useEffect, useRef, useState } from "react";
import {
  announceAnswer,
  claimClubCheckIn,
  protectClubStreak,
  requestPassport,
} from "../../lib/rewards/passportClient";
import {
  dateCopy,
  diamondsCopy,
  protectCopy,
  readyToClaim,
  withClubCheckIn,
} from "../../lib/rewards/passportMember.mjs";
import styles from "./Passport.module.css";

const images = "/rewards/daily-v2/";
const rewards = "/hub/club-arena/bonuses";
let catalog = null;
function readCatalog() {
  catalog ||= fetch(images + "catalog.json")
    .then((response) => (response.ok ? response.json() : Promise.reject()))
    .catch(() => {
      catalog = null;
      return { index: [] };
    });
  return catalog;
}

/**
 * Today's Club Arena check-in, claimed without leaving World Hub. Used by the notice on
 * every Hub page and by the Passport page, so both say and do the same thing.
 */
export default function ClubCheckIn({ userId, state, onState, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [item, setItem] = useState(null);
  const pressed = useRef(false);
  const club = state?.clubCheckIn;
  useEffect(() => {
    let active = true;
    setItem(null);
    if (club?.item)
      readCatalog().then((read) => {
        if (active)
          setItem(read.index.find((row) => row.id === club.item) || null);
      });
    return () => {
      active = false;
    };
  }, [club?.item]);
  if (!club) return null;
  const ready = readyToClaim(state);
  const shield = state.protection;
  const missed = ready && shield?.canBuy ? shield.covers : null;

  async function press(work) {
    if (pressed.current) return;
    pressed.current = true;
    setBusy(true);
    setIssue("");
    try {
      await work();
    } catch (error) {
      setIssue(error.message);
      if (error.rewardState?.error)
        requestPassport()
          .then(onState)
          .catch(() => {});
    } finally {
      pressed.current = false;
      setBusy(false);
    }
  }
  const claim = () =>
    press(async () => {
      const answer = await claimClubCheckIn(ready);
      announceAnswer(
        { receipt: { diamonds: answer.clubCheckIn?.diamonds || 0 } },
        false,
      );
      onState(withClubCheckIn(state, answer));
    });
  const protect = () =>
    press(async () => {
      const answer = await protectClubStreak(userId, missed);
      announceAnswer({ protection: shield }, true);
      onState(withClubCheckIn(state, answer));
    });
  const prize = [
    club.diamonds > 0 ? diamondsCopy(club.diamonds) : "",
    item?.label || "",
  ]
    .filter(Boolean)
    .join(" And ");

  return (
    <section
      className={compact ? styles.clubCompact : styles.panel + " " + styles.club}
      aria-label="Today's Club Check-In"
    >
      {item && (
        <img
          src={images + item.art + ".webp"}
          alt=""
          width={compact ? 56 : 84}
          height={compact ? 56 : 84}
        />
      )}
      <div>
        <strong role="status">
          {ready ? "Your Daily Reward Is Ready" : "Claimed For Today"}
        </strong>
        {prize && <p>{prize}</p>}
        {missed && (
          <p>
            You Missed {dateCopy(missed)}. Protect It Before You Claim To Keep
            Your Streak.
          </p>
        )}
        {issue && <p role="alert">{issue}</p>}
        {missed && (
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            onClick={protect}
          >
            {protectCopy(state)}
          </button>
        )}
        {ready ? (
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={claim}
          >
            {busy ? "Checking\u2026" : "Claim Today's Reward"}
          </button>
        ) : (
          <a href={rewards} className={styles.link}>
            View My Rewards
          </a>
        )}
      </div>
    </section>
  );
}
