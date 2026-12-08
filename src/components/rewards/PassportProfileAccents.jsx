import { useEffect, useState } from "react";
import {
  publicAccents,
  profileAccents,
} from "../../lib/rewards/profileCosmetics.mjs";
import styles from "./ProfileAccents.module.css";

/** Mounted directly over the existing avatar. Only opted-in public display slots are requested. */
export default function PassportProfileAccents({ username }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!username) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          "/api/profile/public?view=reward-cosmetics&username=" +
            encodeURIComponent(username),
          {
            cache: "no-store",
            signal: controller.signal,
            headers: { Accept: "application/json" },
          },
        );
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted)
          setState({ username, ids: publicAccents(data.cosmetics) });
      } catch (_) {
        /* The profile and its photograph remain usable if the optional artwork is unavailable. */
      }
    }
    load();
    window.addEventListener("pageshow", load);
    window.addEventListener("sp:passport-equipped", load);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", load);
      window.removeEventListener("sp:passport-equipped", load);
    };
  }, [username]);
  if (!state || state.username !== username || !state.ids.length) return null;
  return (
    <span className={styles.accents}>
      {state.ids.map((id) => {
        const a = profileAccents[id];
        return (
          <img
            key={id}
            alt={a.label}
            title={a.label}
            className={styles[a.slot]}
            src={"/rewards/daily-v2/" + a.art + ".webp"}
            width={a.slot === "frame" ? 152 : 34}
            height={a.slot === "frame" ? 164 : 34}
          />
        );
      })}
    </span>
  );
}
