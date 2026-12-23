import { useEffect, useState } from "react";
import {
  publicAccents,
  profileAccents,
} from "../../lib/rewards/profileCosmetics.mjs";
import styles from "./ProfileAccents.module.css";

const ACCENT_CACHE_TTL_MS = 15_000;
const ACCENT_CACHE_MAX_ENTRIES = 256;
const _accentCache = new Map();
const _accentInFlight = new Map();
let _accentGeneration = 0;

export function invalidatePassportProfileAccentsCache() {
  _accentGeneration += 1;
  _accentCache.clear();
  _accentInFlight.clear();
}

async function loadPassportAccentsCoalesced(rawUsername, { force = false } = {}) {
  const key = String(rawUsername || "").trim().toLowerCase();
  if (!key) return null;

  if (force) {
    _accentCache.delete(key);
    _accentInFlight.delete(key);
  } else {
    const now = Date.now();
    const hit = _accentCache.get(key);
    if (hit && hit.generation === _accentGeneration && hit.expiresAt > now) {
      _accentCache.delete(key);
      _accentCache.set(key, hit);
      return [...hit.ids];
    }
    if (hit) _accentCache.delete(key);
  }

  const existing = _accentInFlight.get(key);
  if (existing && existing.generation === _accentGeneration) {
    const shared = await existing.promise;
    return Array.isArray(shared) ? [...shared] : null;
  }

  const startGen = _accentGeneration;
  const flight = {
    generation: startGen,
    promise: (async () => {
      try {
        const response = await fetch(
          "/api/profile/public?view=reward-cosmetics&username=" +
            encodeURIComponent(rawUsername),
          {
            cache: "no-store",
            headers: { Accept: "application/json" },
          },
        );
        if (!response.ok) return null;
        const data = await response.json();
        const ids = publicAccents(data?.cosmetics);
        if (_accentGeneration === startGen) {
          const writeNow = Date.now();
          if (_accentCache.size >= ACCENT_CACHE_MAX_ENTRIES) {
            for (const [k, entry] of _accentCache) {
              if (entry.expiresAt <= writeNow || entry.generation !== _accentGeneration) {
                _accentCache.delete(k);
              }
              if (_accentCache.size < ACCENT_CACHE_MAX_ENTRIES) break;
            }
          }
          while (_accentCache.size >= ACCENT_CACHE_MAX_ENTRIES) {
            const oldestKey = _accentCache.keys().next().value;
            if (oldestKey === undefined) break;
            _accentCache.delete(oldestKey);
          }
          _accentCache.set(key, {
            ids: [...ids],
            expiresAt: writeNow + ACCENT_CACHE_TTL_MS,
            generation: startGen,
          });
        }
        return ids;
      } finally {
        if (_accentInFlight.get(key) === flight) {
          _accentInFlight.delete(key);
        }
      }
    })(),
  };

  _accentInFlight.set(key, flight);
  const resolved = await flight.promise;
  return Array.isArray(resolved) ? [...resolved] : null;
}

/** Mounted directly over the existing avatar. Only opted-in public display slots are requested. */
export default function PassportProfileAccents({ username }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    async function load(force = false) {
      try {
        const ids = await loadPassportAccentsCoalesced(username, { force });
        if (!cancelled && Array.isArray(ids)) {
          setState({ username, ids });
        }
      } catch (_) {
        /* The profile and its photograph remain usable if the optional artwork is unavailable. */
      }
    }
    const handlePageShow = (event) => {
      load(Boolean(event?.persisted));
    };
    const handlePassportEquipped = () => {
      invalidatePassportProfileAccentsCache();
      load(true);
    };
    load(false);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("sp:passport-equipped", handlePassportEquipped);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("sp:passport-equipped", handlePassportEquipped);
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
