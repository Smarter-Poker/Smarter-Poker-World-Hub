/**
 * CUSTOMER REVIEWS OF SMARTER.POKER PRODUCTS (2026-12-23).
 *
 * The rules, in one place, shared by the form, the API and the pages:
 *
 *   - only a signed-in member can review, once per product. The database
 *     (fn_product_review_submit) refuses staff, test and platform accounts;
 *   - a review is published as written, whatever its rating. An operator can
 *     hide one only for a reason in HIDDEN_REASONS, and the database refuses
 *     any other reason. A low rating is not a reason;
 *   - nobody is paid, credited or given VIP for a review;
 *   - star ratings go into structured data only from published reviews that are
 *     on the same page.
 *
 * Law: __tests__/customer-reviews-are-real.law.test.mjs
 */

/** Keys are the product fact ids (src/content/product/productFacts.mjs). Names are short because a form prints them. */
export const REVIEW_PRODUCTS = Object.freeze([
  { id: 'club-commander', name: 'Club Commander', page: '/club-commander' },
  { id: 'home-poker-games', name: 'Home Games', page: '/features/home-poker-games' },
  { id: 'private-poker-clubs', name: 'Poker Arena Clubs', page: '/features/private-poker-clubs' },
  { id: 'poker-training-games', name: 'Training Games', page: '/features/poker-training-games' },
  { id: 'poker-academy', name: 'Poker Academy', page: '/hub/poker-academy' },
  { id: 'poker-equity-calculators', name: 'Odds And Equity Calculators', page: '/features/poker-equity-calculators' },
  { id: 'preflop-charts-matrix', name: 'Preflop Charts', page: '/features/preflop-charts-matrix' },
  { id: 'virtual-poker-sandbox', name: 'Virtual Sandbox', page: '/features/virtual-poker-sandbox' },
  { id: 'poker-ai-coach', name: 'Personal Assistant', page: '/features/poker-ai-coach' },
  { id: 'interactive-video-coaching', name: 'Video Library', page: '/features/interactive-video-coaching' },
  { id: 'poker-near-me', name: 'Poker Near Me', page: '/features/poker-near-me' },
  { id: 'bankroll-tax-tracker', name: 'Bankroll Tracker', page: '/features/bankroll-tax-tracker' },
  { id: 'poker-dealer-toke-tracker', name: 'Toke Tracker', page: '/features/poker-dealer-toke-tracker' },
  { id: 'poker-trivia', name: 'Poker Trivia', page: '/features/poker-trivia' },
  { id: 'poker-messenger-video-calls', name: 'Messenger And Video Calls', page: '/features/poker-messenger-video-calls' },
  { id: 'poker-reels-social-feed', name: 'Social Feed And Reels', page: '/features/poker-reels-social-feed' },
].map(Object.freeze));

export const REVIEWER_ROLES = Object.freeze([
  { id: 'player', label: 'Player' },
  { id: 'dealer', label: 'Dealer' },
  { id: 'home-game-host', label: 'Home Game Host' },
  { id: 'room-operator', label: 'Room Or Club Operator' },
].map(Object.freeze));

/** The only reasons a review may be hidden. The same list is a CHECK on the table. */
export const HIDDEN_REASONS = Object.freeze([
  { id: 'spam', label: 'Spam' },
  { id: 'abusive-language', label: 'Abusive Language' },
  { id: 'private-information', label: 'Private Information' },
  { id: 'not-about-the-product', label: 'Not About The Product' },
  { id: 'not-a-real-customer', label: 'Not A Real Customer' },
].map(Object.freeze));

/** Where else a customer can review. Only a listing whose public review form was opened and seen. */
export const OUTSIDE_REVIEW_LINKS = Object.freeze({
  'club-commander': Object.freeze({ label: 'Review Club Commander On G2', href: 'https://www.g2.com/products/club-commander/take_survey' }),
});

export const REVIEW_BODY_MIN = 20;
export const REVIEW_BODY_MAX = 2000;
export const REVIEW_NAME_MIN = 2;
export const REVIEW_NAME_MAX = 40;

export const reviewProduct = (id) => REVIEW_PRODUCTS.find((p) => p.id === id) || null;
export const reviewRoleLabel = (id) => REVIEWER_ROLES.find((r) => r.id === id)?.label || '';
export const reviewPath = (id) => `/reviews/${id}`;
/** The product a feature page describes, or null. */
export const reviewProductForPath = (path) => {
  const clean = String(path || '').split(/[?#]/, 1)[0].replace(/\/+$/, '');
  return REVIEW_PRODUCTS.find((p) => p.page === clean) || (clean === '/features/club-commander' ? reviewProduct('club-commander') : null);
};

// Control, zero-width and direction-changing characters: they let a name or a
// review display as something other than what was written.
const INVISIBLE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const cleanLine = (value) => value.replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
const cleanBody = (value) => value.replace(/\r\n?/g, '\n').replace(INVISIBLE, ' ').replace(/[ ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

/** Returns { value } or { error }. The form and the API both call this. */
export function checkReview(input) {
  const raw = input && typeof input === 'object' ? input : {};
  if (!reviewProduct(raw.product)) return { error: 'Choose A Product To Review' };
  if (!Number.isInteger(raw.rating) || raw.rating < 1 || raw.rating > 5) return { error: 'Choose A Rating From 1 To 5' };
  if (!REVIEWER_ROLES.some((r) => r.id === raw.role)) return { error: 'Choose How You Use It' };
  if (typeof raw.name !== 'string' || typeof raw.body !== 'string') return { error: 'Add Your Name And Your Review' };
  const name = cleanLine(raw.name);
  const body = cleanBody(raw.body);
  if (name.length < REVIEW_NAME_MIN || name.length > REVIEW_NAME_MAX) return { error: `Use A Name Of ${REVIEW_NAME_MIN} To ${REVIEW_NAME_MAX} Characters` };
  if (body.length < REVIEW_BODY_MIN) return { error: `Write At Least ${REVIEW_BODY_MIN} Characters` };
  if (body.length > REVIEW_BODY_MAX) return { error: `Keep It Under ${REVIEW_BODY_MAX} Characters` };
  return { value: { product: raw.product, rating: raw.rating, role: raw.role, name, body } };
}

/** What the public may see of a stored review. Never the account behind it. */
export function publicReview(row) {
  return {
    id: row.id,
    product: row.product,
    rating: row.rating,
    body: row.body,
    name: row.reviewer_name,
    role: row.reviewer_role,
    date: String(row.published_at || '').slice(0, 10),
  };
}

const wholeReviews = (n) => `${n} ${n === 1 ? 'Review' : 'Reviews'}`;
/** "4.5 Out Of 5 From 2 Reviews", or "No Reviews Yet". */
export const ratingLine = (summary) =>
  (summary && summary.reviews > 0 ? `${Number(summary.average).toFixed(1)} Out Of 5 From ${wholeReviews(summary.reviews)}` : 'No Reviews Yet');

/**
 * Review markup for one product page, or null when it has no published review.
 * The rating and every review are the ones the page prints.
 */
export function reviewJsonLd(product, reviews, summary) {
  if (!product || !summary || !(summary.reviews > 0) || !Array.isArray(reviews) || reviews.length === 0) return null;
  return {
    '@type': 'SoftwareApplication',
    '@id': `https://smarter.poker${reviewPath(product.id)}#product`,
    name: `Smarter.Poker ${product.name}`,
    url: `https://smarter.poker${product.page}`,
    applicationCategory: product.id === 'club-commander' ? 'BusinessApplication' : 'GameApplication',
    operatingSystem: 'Web',
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: Number(summary.average),
      reviewCount: summary.reviews,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviews.map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.name },
      datePublished: r.date,
      reviewBody: r.body,
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
    })),
  };
}
