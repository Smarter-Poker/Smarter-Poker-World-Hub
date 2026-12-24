/**
 * Operator queue for customer reviews of Smarter.Poker products.
 *   GET   ?status=pending|published|hidden&offset=&limit=
 *   PATCH { review_id, action: 'publish' | 'hide', reason }
 *
 * Hiding needs one of the listed conduct reasons (HIDDEN_REASONS). The database
 * refuses anything else, so a review cannot be hidden for its rating. There is
 * no delete: a hidden review and its reason stay on record.
 */
import { withOperatorRoute } from '../../../src/lib/horses/operatorRoute.js';
import { PERMISSIONS } from '../../../src/lib/horses/permissions.js';
import { ApiError, badRequest, notFound } from '../../../src/lib/horses/apiEnvelope.js';
import { auditOperatorAction } from '../../../src/lib/horses/operatorAudit.js';
import { enumOf, paging, uuid } from '../../../src/lib/horses/validate.js';
import { HIDDEN_REASONS } from '../../../src/lib/reviews/productReviews.mjs';

const STATUSES = ['pending', 'published', 'hidden'];
const COLUMNS = 'id, product, rating, body, reviewer_name, reviewer_role, status, hidden_reason, created_at, updated_at, published_at';

export const spec = {
  name: 'horses.product-reviews',
  methods: ['GET', 'PATCH'],
  permission: { GET: PERMISSIONS.PLAYERS_READ, PATCH: PERMISSIONS.MODERATION_WRITE },
  limit: { GET: 'read', PATCH: 'write' },
};

async function handleGet({ db, query }) {
  const status = enumOf(query.status, STATUSES, { fallback: 'pending' });
  const page = paging(query, { defaultLimit: 50, max: 200 });
  const [list, ...counts] = await Promise.all([
    db.from('product_reviews').select(COLUMNS, { count: 'exact' }).eq('status', status)
      .order('created_at', { ascending: false }).range(page.offset, page.rangeEnd),
    ...STATUSES.map((s) => db.from('product_reviews').select('id', { count: 'exact', head: true }).eq('status', s)),
  ]);
  if (list.error) {
    console.warn('[product-reviews GET] list failed:', list.error.message || list.error);
    throw new ApiError(500, 'Product Reviews Could Not Be Loaded', 'product_reviews_read_failed');
  }
  const rows = list.data || [];
  const total = typeof list.count === 'number' ? list.count : page.offset + rows.length;
  return {
    rows,
    total,
    limit: page.limit,
    offset: page.offset,
    hasMore: page.offset + rows.length < total,
    // null means the count could not be read. It is never shown as zero.
    stats: Object.fromEntries(STATUSES.map((s, i) => [s, counts[i].error ? null : counts[i].count ?? null])),
  };
}

async function handlePatch({ req, op, db, body }) {
  const reviewId = uuid(body.review_id);
  if (!reviewId) throw badRequest('A Valid Review Id Is Required', 'invalid_review_id');
  const action = enumOf(body.action, ['publish', 'hide']);
  if (!action) throw badRequest('Action Must Be Publish Or Hide', 'invalid_action');
  const reason = action === 'hide' ? enumOf(body.reason, HIDDEN_REASONS.map((r) => r.id)) : null;
  if (action === 'hide' && !reason) throw badRequest('Choose A Reason To Hide This Review. A Low Rating Is Not One', 'invalid_reason');

  const { data, error } = await db.rpc('fn_product_review_moderate', {
    p_operator: op.user.id, p_review: reviewId, p_action: action, p_reason: reason,
  });
  if (error) {
    console.warn('[product-reviews PATCH] failed:', error.message || error);
    throw new ApiError(500, 'The Review Could Not Be Updated', 'product_review_update_failed');
  }
  if (!data?.ok) {
    if (data?.code === 'not_found') throw notFound('That Review No Longer Exists', 'review_not_found');
    throw badRequest('That Change Is Not Allowed', data?.code || 'refused');
  }
  await auditOperatorAction(op, req, {
    action: `product_review.${action}`,
    targetType: 'product_review',
    targetId: reviewId,
    details: { product: data.product, rating: data.rating },
    before: data.before,
    after: data.after,
  });
  return { review_id: reviewId, status: data.after.status };
}

export async function handle(ctx) {
  return ctx.req.method === 'PATCH' ? handlePatch(ctx) : handleGet(ctx);
}

export default withOperatorRoute(spec, handle);
