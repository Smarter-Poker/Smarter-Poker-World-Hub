/**
 * LAW: customer reviews are real, unpaid and not filtered by rating (2026-12-23).
 *
 * Smarter.Poker had nowhere to review a product. The risk in adding one is a
 * page of invented, bought or cherry-picked praise, so each of those is refused
 * here: in the shared rules, in the API, in the operator queue, in the installed
 * database functions and in the structured data.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HIDDEN_REASONS, OUTSIDE_REVIEW_LINKS, REVIEW_BODY_MAX, REVIEW_PRODUCTS, REVIEWER_ROLES, checkReview, publicReview, ratingLine, reviewJsonLd, reviewProduct, reviewProductForPath,
} from '../src/lib/reviews/productReviews.mjs';
import { readPublishedReviews, readReviewSummaries } from '../src/lib/reviews/readProductReviews.js';
import { PRODUCT_FACTS } from '../src/content/product/productFacts.mjs';
import { spec as queueSpec, handle as queue } from '../pages/api/horses/product-reviews.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const migrations = fs.readdirSync(path.join(ROOT, 'supabase/migrations'))
  .filter((f) => /_product_reviews_(storage|written_by_real_customers|server_role_least_privilege)\.sql$/.test(f)).map((f) => read(`supabase/migrations/${f}`));
const good = { product: 'club-commander', rating: 1, role: 'room-operator', name: 'Sam', body: 'The waitlist froze twice on a busy Friday night.' };

test('every product can be reviewed, and each points at a page that exists', () => {
  assert.deepEqual(REVIEW_PRODUCTS.map((p) => p.id).sort(), Object.keys(PRODUCT_FACTS).sort());
  for (const p of REVIEW_PRODUCTS) {
    assert.ok(['.js', '/index.js'].some((end) => fs.existsSync(path.join(ROOT, `pages${p.page}${end}`))), p.page);
    assert.equal(reviewProductForPath(p.page), p);
  }
  assert.equal(reviewProductForPath('/features/club-commander').id, 'club-commander');
  assert.equal(reviewProductForPath('/features'), null);
});

test('a one-star review is as acceptable as a five-star one', () => {
  for (const rating of [1, 2, 3, 4, 5]) assert.equal(checkReview({ ...good, rating }).value.rating, rating);
  for (const rating of [0, 6, 4.5, '5', null]) assert.ok(checkReview({ ...good, rating }).error, String(rating));
});

test('bad input is refused in words, and hidden characters cannot disguise a name', () => {
  for (const bad of [null, {}, { ...good, product: 'nope' }, { ...good, role: 'staff' }, { ...good, name: 'A' }, { ...good, name: 7 }, { ...good, body: 'Too short' }, { ...good, body: 'x'.repeat(REVIEW_BODY_MAX + 1) }]) {
    assert.match(checkReview(bad).error, /^[A-Z]/);
  }
  assert.equal(checkReview({ ...good, name: 'Sam\u202e\u200b  Lee' }).value.name, 'Sam Lee');
  assert.equal(checkReview({ ...good, body: `${good.body}\r\n\r\n\r\n\r\nSecond part.` }).value.body, `${good.body}\n\nSecond part.`);
});

test('a public review never carries the account behind it', () => {
  const row = { id: 'r1', user_id: 'secret', product: 'club-commander', rating: 2, body: 'b', reviewer_name: 'Sam', reviewer_role: 'player', published_at: '2026-12-23T10:00:00Z', moderated_by: 'op' };
  assert.deepEqual(Object.keys(publicReview(row)).sort(), ['body', 'date', 'id', 'name', 'product', 'rating', 'role']);
  assert.doesNotMatch(read('src/lib/reviews/readProductReviews.js'), /user_id|moderated_by/);
});

/** A stand-in for the database client: records the filters and answers with `answer`. */
function fakeDb(answer, log = []) {
  const chain = new Proxy({}, {
    get: (_, key) => {
      if (key === 'then') return (ok) => ok(answer);
      return (...args) => { log.push([key, ...args]); return chain; };
    },
  });
  return { log, from: (...a) => { log.push(['from', ...a]); return chain; }, rpc: (...a) => { log.push(['rpc', ...a]); return Promise.resolve(answer); } };
}

test('pages read published reviews only, and an outage is never shown as no reviews', async () => {
  const db = fakeDb({ data: [], error: null });
  await readPublishedReviews(db, { product: 'club-commander' });
  assert.ok(db.log.some((c) => c[0] === 'eq' && c[1] === 'status' && c[2] === 'published'));
  const down = fakeDb({ data: null, error: { message: 'down' } });
  await assert.rejects(readPublishedReviews(down), /down/);
  await assert.rejects(readReviewSummaries(down), /down/);
  for (const page of ['pages/reviews/index.js', 'pages/reviews/[product].js']) {
    assert.match(read(page), /Reviews Could Not Be Loaded Right Now/, page);
    assert.match(read(page), /'no-store'/, page);
  }
});

test('star markup exists only when the page has published reviews, and says what the page says', () => {
  const product = reviewProduct('club-commander');
  const reviews = [{ id: '1', product: product.id, rating: 2, body: good.body, name: 'Sam', role: 'player', date: '2026-12-23' }];
  assert.equal(reviewJsonLd(product, [], null), null);
  assert.equal(reviewJsonLd(product, [], { reviews: 0, average: 0 }), null);
  assert.equal(reviewJsonLd(product, [], { reviews: 3, average: 5 }), null);
  const node = reviewJsonLd(product, reviews, { reviews: 1, average: 2 });
  assert.equal(node.aggregateRating.ratingValue, 2);
  assert.equal(node.aggregateRating.reviewCount, 1);
  assert.equal(node.review[0].reviewBody, reviews[0].body);
  assert.equal(ratingLine({ reviews: 1, average: 2 }), '2.0 Out Of 5 From 1 Review');
  assert.equal(ratingLine(null), 'No Reviews Yet');
  assert.match(read('pages/reviews/[product].js'), /noindex=\{!markup\}/);
});

test('the installed database refuses fake customers and rating-based hiding', () => {
  assert.equal(migrations.length, 3);
  const sql = migrations.join('\n');
  assert.match(sql, /smarter_private\.sp_real_humans/);
  assert.match(sql, /'not_a_customer'/);
  assert.match(sql, /UNIQUE \(user_id, product\)/);
  const listed = /hidden_reason IN \(([^)]+)\)/.exec(sql)[1].match(/[a-z-]+/g);
  assert.deepEqual(listed, HIDDEN_REASONS.map((r) => r.id));
  assert.ok(!listed.some((r) => /rating|negative|star|score/.test(r)));
  assert.deepEqual(/reviewer_role IN \(([^)]+)\)/.exec(sql)[1].match(/[a-z-]+/g), REVIEWER_ROLES.map((r) => r.id));
  assert.match(sql, /REVOKE ALL ON public\.product_reviews FROM PUBLIC, anon, authenticated/);
  // The server reads and removes; only the functions write.
  assert.match(sql, /REVOKE ALL ON TABLE public\.product_reviews FROM [^;]*service_role;\s*GRANT SELECT, DELETE ON TABLE/);
});

test('nobody is paid for a review, and the rating never decides whether it is published', () => {
  const api = read('pages/api/reviews/index.js');
  const code = [api, read('src/components/reviews/ReviewForm.jsx'), migrations.join('\n')].join('\n');
  assert.doesNotMatch(code, /add_diamonds|award|credit_|promo_chips|grant_/i);
  assert.match(api, /passesFilter\(`\$\{review\.name\}\\n\$\{review\.body\}`\)/);
  assert.match(api, /decision === 'PASS'/);
  assert.match(api, /if \(!process\.env\.XAI_API_KEY\) return false/);
});

test('an operator needs a listed reason to hide, and every decision is recorded', async () => {
  assert.equal(queueSpec.permission.PATCH, 'moderation.write');
  const id = '11111111-1111-4111-8111-111111111111';
  const op = { user: { id } };
  const call = (body, answer) => { const db = fakeDb(answer); return { db, done: queue({ req: { method: 'PATCH', headers: {} }, op, db, body, query: {} }) }; };
  for (const reason of [undefined, 'low-rating', 'negative']) {
    const { db, done } = call({ review_id: id, action: 'hide', reason }, { data: { ok: true }, error: null });
    await assert.rejects(done, /A Low Rating Is Not One/);
    assert.equal(db.log.length, 0, 'nothing reaches the database');
  }
  await assert.rejects(call({ review_id: id, action: 'delete' }, {}).done, /Publish Or Hide/);
  await assert.rejects(call({ review_id: id, action: 'publish' }, { data: { ok: false, code: 'not_found' }, error: null }).done, /No Longer Exists/);
  assert.match(read('pages/api/horses/product-reviews.js'), /auditOperatorAction/);
});

test('reviews are reachable: product pages, Club Commander, Help, both sitemaps, the operator console', () => {
  assert.match(read('src/components/features/FeatureLanderLayout.js'), /<CustomerReviews product=\{reviewProductForPath\(canonical\)\?\.id\} \/>/);
  assert.match(read('pages/club-commander/index.js'), /<CustomerReviews product="club-commander" \/>/);
  assert.match(read('pages/hub/help.js'), /href="\/reviews"/);
  for (const f of ['pages/sitemap.js', 'pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) assert.match(read(f), /'\/reviews'/, f);
  assert.match(read('src/components/horses/ReviewsPanel.jsx'), /<ProductReviewsPanel \{\.\.\.props\} \/>/);
  assert.deepEqual(Object.keys(OUTSIDE_REVIEW_LINKS), ['club-commander']);
});

test('the form signs its requests with the shared helper, never with the raw saved session', () => {
  // getAuthToken() returns the whole saved session as JSON. Sent as a bearer
  // token it is refused, and every signed-in customer is told to sign in.
  const form = read('src/components/reviews/ReviewForm.jsx');
  assert.match(form, /authedFetch\('\/api\/reviews', \{/);
  assert.doesNotMatch(form, /getAuthToken|Bearer/);
});
