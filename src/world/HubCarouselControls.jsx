import styles from './HubCardNavigation.module.css';

/** The arrows and counter shared by both carousel renderers. */
export function HubCarouselControls({ index, total, label, onStep }) {
    return (
        <div className={styles.controls}>
            <button type="button" className={styles.arrow} aria-label="Previous world" disabled={total < 2} onClick={() => onStep(-1)}>
                <span aria-hidden="true">‹</span>
            </button>
            <span className={styles.position} role="status" aria-live="polite" aria-atomic="true">
                <span className={styles.srOnly}>{label}, </span>{index + 1} / {total}
            </span>
            <button type="button" className={styles.arrow} aria-label="Next world" disabled={total < 2} onClick={() => onStep(1)}>
                <span aria-hidden="true">›</span>
            </button>
        </div>
    );
}

/** The spatial carousel paints into a canvas, so its controls sit above it. */
export function SpatialCarouselControls(props) {
    return <div className={styles.overlay} data-hub-spatial-controls><HubCarouselControls {...props} /></div>;
}
