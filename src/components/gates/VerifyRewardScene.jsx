import styles from './VerifyRewardScene.module.css';

/** Our own artwork, one scene for each moment (Dan, 2026-12-31: "a dynamic image and not this
 * flat basic and boring confirmation. we don't use green anywhere either!"). */
const SCENES = {
    email: { src: '/images/micro-tasks/email-verify-envelope-burst.webp', focus: '12%' },
    phone: { src: '/images/micro-tasks/shield-checkmark-chips.webp', focus: '50%' },
    chips: { src: '/images/micro-tasks/vault-door-chip-spill.webp', focus: '55%' },
    ticket: { src: '/images/micro-tasks/kings-club-crown-cushion-chip-wall.webp', focus: '14%' },
};

/**
 * The full-screen scene behind a verification step or its confirmation. The art runs edge to
 * edge and moves: a slow push in, a breathing light, a passing glint and rising sparks, all
 * still for a player who asks for less motion. Words and controls are live text.
 */
export default function VerifyRewardScene({ scene = 'email', eyebrow, amount, unit, title, children, ...rest }) {
    const art = SCENES[scene] || SCENES.email;
    return (
        <div className={styles.page} data-scene={scene} {...rest}>
            <div className={styles.stage} aria-hidden="true">
                <img className={styles.art} src={art.src} alt="" draggable={false} style={{ objectPosition: `${art.focus} 40%` }} />
                <span className={styles.light} />
                <span className={styles.glint} />
                <span className={styles.sparks}>{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>
            </div>
            <div className={styles.copy}>
                {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
                {amount && <p className={styles.amount}><strong>{amount}</strong> <span>{unit}</span></p>}
                <h1 className={styles.title}>{title}</h1>
                {children}
            </div>
        </div>
    );
}

export { styles as verifySceneStyles };
