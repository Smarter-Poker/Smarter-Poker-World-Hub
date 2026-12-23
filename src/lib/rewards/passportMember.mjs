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

export function passportAction(method, body = {}) {
  if (method === "GET") return "status";
  if (method !== "POST") return null;
  // Pre-passport wallet clients POST without an explicit action. Never generate attendance.
  if (body?.action === undefined) return "status";
  return ["status", "visit", "claim", "equip"].includes(body.action)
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
