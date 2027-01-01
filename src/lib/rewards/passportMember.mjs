/** Classify member-facing visits independently of the wallet's read-only presentation. */
export function isPassportVisit(path, fromWallet = false) {
  if (fromWallet) return false;
  if (path === "/") return true;
  if (!/^\/hub(?:\/|$)/.test(path)) return false;
  return !/^\/hub\/(?:club-arena|admin|operator|wallet|verify-phone)(?:\/|$)/.test(
    path,
  );
}

export function chicagoRewardDate(at = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Chicago",
  }).format(at);
}

const DISMISSED = "sp:daily-reward:dismissed:";

/** Closed once is closed until tomorrow, on every page and after a restart. */
export function dismissReward(userId, date = chicagoRewardDate()) {
  try {
    window.localStorage.setItem(DISMISSED + userId, date);
  } catch {
    /* Private browsing keeps it for this page only. */
  }
}

export function rewardDismissed(userId, date = chicagoRewardDate()) {
  try {
    return window.localStorage.getItem(DISMISSED + userId) === date;
  } catch {
    return false;
  }
}

export function passportAction(method, body = {}) {
  if (method === "GET") return "status";
  if (method !== "POST") return null;
  // Pre-passport wallet clients POST without an explicit action. Never generate attendance.
  if (body?.action === undefined) return "status";
  return ["status", "visit", "claim", "equip", "protect"].includes(body.action)
    ? body.action
    : null;
}

export function hasPassportMigration(error) {
  return !(
    error?.code === "PGRST202" &&
    /(?:public\.)?sp_daily_rewards_v1\b/.test(error.message || "")
  );
}

export function recognitionDay(item, earned, historicalDay) {
  if (item?.kind !== "Engraved Recognition") return undefined;
  if (Number.isInteger(historicalDay) && historicalDay > 0)
    return historicalDay;
  if (item.firstDay > earned) return undefined;
  return item.firstDay === 730 ? Math.floor(earned / 365) * 365 : item.firstDay;
}

export function diamondsCopy(count) {
  return (
    Number(count).toLocaleString("en-US") +
    (Number(count) === 1 ? " Diamond" : " Diamonds")
  );
}

/**
 * The one line a Passport surface shows about today's check-in Diamonds. Every
 * number comes from the status response's `terms` (the reward terms in force in
 * the database); a response without them (an older database) shows nothing.
 */
export function checkInLine(state) {
  const terms = state?.terms;
  if (!terms || !Array.isArray(terms.ladder)) return "";
  const paid = terms.checkIn?.diamonds || 0;
  const reason = terms.checkIn?.fundingReason;
  const today = terms.ladder[(terms.streakDay || 1) - 1] || 0;
  if (paid > 0) return "Check-In Diamonds Recorded · " + diamondsCopy(paid);
  if (reason === "issuer_unavailable")
    return "Check-In Saved · Diamond Payout Pending";
  if (reason === "rolling_cap") return "Check-In Saved · Diamond Limit Reached";
  if (reason && reason !== "funded")
    return "Check-In Saved · Diamond Funding Unavailable";
  if (terms.offer > 0)
    return (
      "Day " +
      terms.streakDay +
      " Of 7 · Check-In Pays " +
      diamondsCopy(terms.offer)
    );
  if (today > 0) return "Day " + terms.streakDay + " Of 7 · Diamond Limit Reached";
  return "";
}

/** A reward date as players read it: December 22. */
export function dateCopy(date) {
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The missed date a player is being asked about, or null. The visit is stamped
 * and its check-in Diamonds wait: a shield bought first keeps the streak day
 * they are paid for. The server decides all of it (smarter_private.
 * daily_v1_waits_for_choice); this only reads the answer.
 */
export function streakChoice(state) {
  return state?.program === "daily_v1" && state.waitsForChoice === true
    ? state.protection?.covers || null
    : null;
}

/** The one line about streak protection. Nothing while the reward terms have none. */
export function protectionLine(state) {
  const shield = state?.protection;
  if (!shield) return "";
  if (shield.willProtect)
    return dateCopy(shield.willProtect) + " Is Protected When You Check In Today";
  if (shield.canBuy)
    return shield.covers
      ? "You Missed " + dateCopy(shield.covers) + ". A Streak Shield Forgives It."
      : "A Streak Shield Forgives Your Next Missed Date.";
  if (shield.held) return "Streak Shield Ready For Your Next Missed Date";
  if (shield.automatic) return "VIP Forgives One Missed Date In Any 7";
  if (shield.availableOn)
    return "Next Streak Shield Available " + dateCopy(shield.availableOn);
  return "";
}

export function protectCopy(state) {
  return "Protect My Streak, " + diamondsCopy(state.protection.price);
}

/**
 * The Club Arena check-in as World Hub shows it. A club member's Diamonds are paid
 * only by a claim (reward terms version 4, December 30, 2026), and the claim is one
 * receipt a day wherever it is pressed. Reduced from the Arena lane of
 * sp_daily_rewards_v1; every number is the server's.
 */
export function clubCheckIn(arena) {
  if (arena?.program !== "daily_v1" || arena.lane !== "arena") return null;
  if (!arena.claimed && arena.eligible !== true) return null;
  return {
    date: arena.date,
    day: arena.day,
    claimed: arena.claimed === true,
    item: (arena.claimed ? arena.receipt?.items : arena.choices)?.[0] || null,
    diamonds: arena.claimed
      ? arena.terms?.checkIn?.diamonds || 0
      : arena.terms?.offer || 0,
  };
}

/** Whether today's check-in may still be waiting for a claim, from the Hub's own status. */
export function mayWaitForClaim(state) {
  return (
    state?.program === "daily_v1" &&
    state.terms?.version > 3 &&
    !state.terms.checkIn
  );
}

/** The Hub's record with the claim's answer in it. Stamps and visits stay the Hub's. */
export function withClubCheckIn(state, answer) {
  return {
    ...state,
    clubCheckIn: answer.clubCheckIn,
    terms: answer.terms ?? state?.terms,
    protection: answer.protection ?? state?.protection,
  };
}

/** Today's unclaimed club check-in, or null. */
export function readyToClaim(state) {
  const ready = state?.clubCheckIn;
  return ready && !ready.claimed && ready.item ? ready : null;
}
