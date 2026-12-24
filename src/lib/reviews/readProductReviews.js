/** Published product reviews, read on the server. Throws when they cannot be read: an outage is not "No Reviews Yet". */
import { publicReview, reviewProduct } from './productReviews.mjs';

export const REVIEWS_PER_PAGE = 50;
export const PUBLIC_COLUMNS = 'id, product, rating, body, reviewer_name, reviewer_role, published_at';

export async function readReviewSummaries(db) {
  const { data, error } = await db.rpc('fn_product_review_summary');
  if (error) throw new Error(`product review totals: ${error.message}`);
  return Object.fromEntries(
    (data || [])
      .filter((row) => reviewProduct(row.product))
      .map((row) => [row.product, { reviews: Number(row.reviews), average: Number(row.average) }]),
  );
}

export async function readPublishedReviews(db, { product = null, limit = REVIEWS_PER_PAGE } = {}) {
  let query = db.from('product_reviews').select(PUBLIC_COLUMNS).eq('status', 'published');
  if (product) query = query.eq('product', product);
  const { data, error } = await query.order('published_at', { ascending: false }).order('id').limit(limit);
  if (error) throw new Error(`product reviews: ${error.message}`);
  return (data || []).filter((row) => reviewProduct(row.product)).map(publicReview);
}
