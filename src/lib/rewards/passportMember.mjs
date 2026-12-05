/** Classify member-facing visits independently of the wallet's read-only presentation. */
export function isPassportVisit(path, fromWallet = false) {
  if (fromWallet || !/^\/hub(?:\/|$)/.test(path)) return false;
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
  return ["status", "visit", "claim"].includes(body.action)
    ? body.action
    : null;
}

export function hasPassportMigration(error) {
  return !(
    error?.code === "PGRST202" &&
    /(?:public\.)?sp_daily_rewards_v1\b/.test(error.message || "")
  );
}
