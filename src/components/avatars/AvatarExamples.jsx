import React from 'react';
import styles from './AvatarExamples.module.css';

/**
 * Real results of the avatar creator. The photo is of an invented person: never
 * put a player's photo or portrait here. No price and no promise about access;
 * the creator asks the server who may use it.
 */
export default function AvatarExamples({ onCreate }) {
  const body = <>
    <strong>{onCreate ? 'Your Photo Or Idea, Your Avatar' : 'See What You Can Create'}</strong>
    <span className={styles.row}>
      <span className={styles.item}>
        <img src="/images/avatar-examples/photo.webp" alt="Example Photo" width="320" height="320" loading="lazy" />
        <small>A Photo</small>
      </span>
      <span className={styles.arrow} aria-hidden="true">{'→'}</span>
      <span className={styles.item}>
        <img src="/images/avatar-examples/from-photo.webp" alt="Avatar Made From The Example Photo" width="320" height="320" loading="lazy" />
        <small>Your Avatar</small>
      </span>
      <span className={styles.item}>
        <img src="/images/avatar-examples/from-words.webp" alt="Fox Avatar Made From A Description" width="320" height="320" loading="lazy" />
        <small>{'“A Red Fox In A Blue Jacket”'}</small>
      </span>
    </span>
  </>;
  return onCreate
    ? <button type="button" className={styles.examples} onClick={onCreate}>{body}<span className={styles.go}>Create Yours</span></button>
    : <div className={styles.examples}>{body}</div>;
}
