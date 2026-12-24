import { reviewProduct, reviewRoleLabel } from '../../lib/reviews/productReviews.mjs';
import styles from './ProductReviews.module.css';

const STAR = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z';

export function Stars({ rating }) {
  return (
    <span className={styles.stars} role="img" aria-label={`${rating} Out Of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 24 24" aria-hidden="true">
          <path d={STAR} fill={n <= rating ? '#6cc4ff' : '#0a1a2b'} stroke="#a9d9ff" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  );
}

const shownDate = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Reviews exactly as their authors wrote them. */
export default function ReviewList({ reviews, showProduct = false }) {
  return (
    <ul className={styles.list}>
      {reviews.map((r) => (
        <li key={r.id} className={styles.review}>
          <p className={styles.head}>
            <b>{r.name}</b>
            <Stars rating={r.rating} />
            <span>{reviewRoleLabel(r.role)}</span>
            {showProduct && <span>{reviewProduct(r.product)?.name}</span>}
            <time dateTime={r.date}>{shownDate(r.date)}</time>
          </p>
          <p className={styles.body}>{r.body}</p>
        </li>
      ))}
    </ul>
  );
}
