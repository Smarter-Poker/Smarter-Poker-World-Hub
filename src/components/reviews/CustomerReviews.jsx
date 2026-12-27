/**
 * Customer reviews on a product's own page: the rating, up to three reviews and
 * the way to write one. Read after load so it never holds up the page; the
 * reviews and their markup live on /reviews/<product>.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { OUTSIDE_REVIEW_LINKS, ratingLine, reviewPath, reviewProduct } from '../../lib/reviews/productReviews.mjs';
import ReviewList from './ReviewList';
import styles from './ProductReviews.module.css';

export default function CustomerReviews({ product: id }) {
  const product = reviewProduct(id);
  const [read, setRead] = useState(null);
  useEffect(() => {
    if (!product) return undefined;
    const stop = new AbortController();
    fetch(`/api/reviews?product=${product.id}`, { signal: stop.signal })
      .then((res) => res.json())
      .then((data) => { if (data?.success) setRead(data); })
      .catch(() => {});
    return () => stop.abort();
  }, [product]);
  if (!product) return null;

  const outside = OUTSIDE_REVIEW_LINKS[product.id];
  const reviews = read ? read.reviews.slice(0, 3) : [];
  return (
    <section className={styles.band} aria-labelledby="customer-reviews-title">
      <h2 id="customer-reviews-title">Customer Reviews Of {product.name}</h2>
      <p className={styles.total}>{read ? ratingLine(read.summary) : 'Reviews From Smarter.Poker Members'}</p>
      {reviews.length > 0
        ? <ReviewList reviews={reviews} />
        : <p className={styles.empty}>Used It? Tell Other Players What Works And What Does Not.</p>}
      <div className={styles.actions}>
        <Link href={`${reviewPath(product.id)}#write`} className={styles.primary}>Write A Review</Link>
        {read?.summary?.reviews > 3 && <Link href={reviewPath(product.id)} className={styles.button}>Read All Reviews</Link>}
        {outside && <a href={outside.href} target="_blank" rel="noopener" className={styles.button}>{outside.label}</a>}
      </div>
    </section>
  );
}
