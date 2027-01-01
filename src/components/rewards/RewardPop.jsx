import { useEffect, useState } from "react";
import styles from "./RewardPop.module.css";

/**
 * Every reward pop-up on World Hub is this one object (Dan, 2026-12-31): the reward itself,
 * large and lit on a poker table, inside the one steel rim. A new reward brings its picture
 * and its words; it never brings its own card.
 */
/** The query asks for the large picture where a browser still holds the small one it replaced. */
export const rewardArt = (art) => "/rewards/daily-v2/" + art + ".webp?v=hd";
export const GIFT = "/rewards/pop/gift-v1.webp";
const GEM = rewardArt("diamonds");

export function RewardStage({ src, gems = false }) {
  const art = src || GIFT;
  return (
    <div className={styles.stage} aria-hidden="true">
      <span className={styles.rays} />
      <span className={styles.halo} />
      {gems && (
        <>
          <img className={styles.gem} data-side="left" src={GEM} alt="" />
          <img className={styles.gem} data-side="right" src={GEM} alt="" />
        </>
      )}
      <span className={styles.mirror} key={art + "-mirror"}>
        <img src={art} alt="" />
      </span>
      <span className={styles.object} key={art}>
        <img src={art} alt="" />
      </span>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

export function RewardClose({ label, ...rest }) {
  return (
    <button type="button" className={styles.close} aria-label={label} {...rest}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

/** `dock` floats over the page, `inline` sits in it, `center` is placed by its owner. */
export default function RewardPop({
  label,
  src,
  gems,
  place = "dock",
  onDismiss,
  dismissLabel,
  children,
}) {
  const Tag = place === "dock" ? "aside" : "section";
  // It slides over the page by itself, so a tap already on its way to the page below
  // must not press it. A tap meant for it comes later than this.
  const [armed, setArmed] = useState(place !== "dock");
  useEffect(() => {
    if (armed) return undefined;
    const timer = window.setTimeout(() => setArmed(true), 700);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <Tag
      className={styles.pop}
      data-place={place}
      aria-label={label}
      onClickCapture={
        armed
          ? undefined
          : (event) => {
              event.preventDefault();
              event.stopPropagation();
            }
      }
    >
      <RewardStage src={src} gems={gems} />
      <div className={styles.body}>{children}</div>
      {onDismiss && <RewardClose label={dismissLabel} onClick={onDismiss} />}
    </Tag>
  );
}

/** The same object on one line, for a pop-up that leaves by itself. */
export function RewardRow({ src, title, sub }) {
  return (
    <span className={styles.row}>
      <span className={styles.plinth} aria-hidden="true">
        <img src={src} alt="" />
      </span>
      <span className={styles.words}>
        <strong>{title}</strong>
        {sub && <span>{sub}</span>}
      </span>
    </span>
  );
}
