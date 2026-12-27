/**
 * Customer reviews of Smarter.Poker products.
 *   GET    /api/reviews?product=club-commander   published reviews and the total
 *   GET    /api/reviews?mine=1                   the caller's own reviews, any status
 *   POST   /api/reviews                          write or replace the caller's review
 *   DELETE /api/reviews?product=club-commander   remove the caller's review
 *
 * Who may review, and what a hidden review may do next, is decided in the
 * database (fn_product_review_submit). A review is published at once when the
 * language filter clearly passes it; anything else, including a filter that is
 * down, waits for an operator. The rating is never an input to that decision.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS, durableRateLimitAllows } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getGrokClient } from '../../../src/lib/grokClient';
import { moderateReviewText } from '../../../src/lib/ai/reviewModeration.mjs';
import { checkReview, reviewProduct } from '../../../src/lib/reviews/productReviews.mjs';
import { readPublishedReviews, readReviewSummaries } from '../../../src/lib/reviews/readProductReviews';

export const REVIEWS_PER_DAY = 20;

const REFUSALS = {
  not_a_customer: 'This Account Cannot Review Our Products. Reviews Come From Customers, Not Staff Or Test Accounts',
  review_restricted: 'This Account Is Restricted From Leaving Reviews',
};

function serverDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('reviews'));
}

async function passesFilter(text) {
  if (!process.env.XAI_API_KEY) return false;
  const { decision } = await moderateReviewText(getGrokClient(), text);
  return decision === 'PASS';
}

export function createReviewsHandler(deps = {}) {
  const d = {
    db: serverDb,
    user: getServerUserWithFallback,
    rateLimit: (req, res) => applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write),
    dailyAllowed: (db, userId) => durableRateLimitAllows(db, { key: `product-review:day:${userId}`, max: REVIEWS_PER_DAY, windowSeconds: 86400 }),
    passesFilter,
    ...deps,
  };

  return async function reviews(req, res) {
    if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, DELETE');
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    if (!d.rateLimit(req, res)) return undefined;
    res.setHeader('Cache-Control', 'private, no-store');

    try {
      const db = d.db();
      const mine = req.query?.mine === '1';

      if (req.method === 'GET' && !mine) {
        const product = req.query?.product ? reviewProduct(String(req.query.product)) : null;
        if (req.query?.product && !product) return res.status(400).json({ success: false, error: 'Unknown Product' });
        const [list, summaries] = await Promise.all([
          readPublishedReviews(db, { product: product?.id || null, limit: 10 }),
          readReviewSummaries(db),
        ]);
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
        return res.status(200).json({ success: true, reviews: list, summary: product ? summaries[product.id] || null : summaries });
      }

      const { user, status } = await d.user(req, db);
      if (!user?.id && status === 503) {
        res.setHeader('Retry-After', '30');
        return res.status(503).json({ success: false, error: 'Your Sign-In Could Not Be Checked. Please Try Again' });
      }
      if (!user?.id) return res.status(401).json({ success: false, error: 'Sign In To Leave A Review' });

      if (req.method === 'GET') {
        const { data, error } = await db
          .from('product_reviews')
          .select('product, rating, body, reviewer_name, reviewer_role, status, hidden_reason')
          .eq('user_id', user.id);
        if (error) throw new Error(error.message);
        return res.status(200).json({ success: true, reviews: data || [] });
      }

      if (req.method === 'DELETE') {
        const product = reviewProduct(String(req.query?.product || ''));
        if (!product) return res.status(400).json({ success: false, error: 'Unknown Product' });
        // A review an operator acted on stays on record, so deleting and
        // rewriting it is not a way past that decision.
        const { data, error } = await db
          .from('product_reviews').delete()
          .eq('user_id', user.id).eq('product', product.id).is('moderated_by', null)
          .select('id');
        if (error) throw new Error(error.message);
        if (!data?.length) return res.status(409).json({ success: false, error: 'This Review Cannot Be Removed Here. Email Support@Smarter.Poker' });
        return res.status(200).json({ success: true });
      }

      const checked = checkReview(req.body);
      if (checked.error) return res.status(400).json({ success: false, error: checked.error });
      if (!(await d.dailyAllowed(db, user.id))) {
        res.setHeader('Retry-After', '86400');
        return res.status(429).json({ success: false, error: 'Too Many Reviews Today. Please Try Again Tomorrow' });
      }
      const review = checked.value;
      const passed = await d.passesFilter(`${review.name}\n${review.body}`);
      const { data, error } = await db.rpc('fn_product_review_submit', {
        p_user: user.id,
        p_product: review.product,
        p_rating: review.rating,
        p_body: review.body,
        p_name: review.name,
        p_role: review.role,
        p_passed_moderation: passed === true,
      });
      if (error) throw new Error(error.message);
      if (!data?.ok) return res.status(403).json({ success: false, code: data?.code, error: REFUSALS[data?.code] || 'This Review Could Not Be Saved' });
      return res.status(200).json({ success: true, status: data.status });
    } catch (error) {
      if (sendServiceKeyMissing(res, error)) return undefined;
      reportApiError(error, req);
      return res.status(500).json({ success: false, error: 'Reviews Are Unavailable Right Now. Please Try Again' });
    }
  };
}

export default createReviewsHandler();
