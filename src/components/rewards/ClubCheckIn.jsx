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
import RewardPop, { rewardArt } from "./RewardPop";
import styles from "./RewardPop.module.css";

const rewards = "/hub/club-arena/bonuses";
let catalog = null;
function readCatalog() {
  catalog ||= fetch("/rewards/daily-v2/catalog.json")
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
export default function ClubCheckIn({
  userId,
  state,
  onState,
  onDismiss,
  compact = false,
}) {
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
  const paid = club.diamonds > 0 ? diamondsCopy(club.diamonds) : "";
  const named = item?.label || "";

  return (
    <RewardPop
      label="Today's Club Check-In"
      place={compact ? "dock" : "inline"}
      src={item ? rewardArt(item.art) : ""}
      gems={Boolean(paid)}
      onDismiss={onDismiss}
      dismissLabel="Dismiss Daily Reward"
    >
      <strong role="status" className={styles.title}>
        {ready ? "Your Daily Reward Is Ready" : "Claimed For Today"}
      </strong>
      {(paid || named) && (
        <p className={styles.prize}>
          {paid && <b>{paid}</b>}
          {paid && named ? "And " + named : named}
        </p>
      )}
      {missed && (
        <p className={styles.note}>
          You Missed {dateCopy(missed)}. Protect It Before You Claim To Keep
          Your Streak.
        </p>
      )}
      {issue && (
        <p role="alert" className={styles.issue}>
          {issue}
        </p>
      )}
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
        <a href={rewards} className={styles.primary}>
          View My Rewards
        </a>
      )}
    </RewardPop>
  );
}
