/**
 * Renders the prose of the two matchup registries
 * (src/content/tools/handMatchups.js, src/content/learn/matchups.js).
 *
 * Prose never types a number. Every percentage, "1 In N", odds ratio and
 * board count is a token that this module replaces with a value computed from
 * the generated showdown counts (HAND_MATCHUP_COUNTS) or the generated exact
 * facts (HAND_MATCHUP_FACTS), both written by
 * scripts/tools/generate-hand-matchup-equities.mjs.
 *
 * Token grammar: {expr} or {expr|d} where d is the number of decimals.
 *   eqA eqB winA winB tie        this entry's headline (percent, default 2 dp)
 *   tools:<slug>.eqA             another entry's headline (also learn:, class:)
 *   f.<name>                     this entry's fact (declared under `facts`)
 *   tools:<slug>#<name>          another entry's fact
 *   diff(X,Y)                    X minus Y in points (operands rounded to d first)
 *   inv(X)                       100 / X, for "1 In N" (default 1 dp)
 *   ratio(X,Y)                   X / Y, for "N To 1" (default 1 dp)
 *   rest(X)                      100 minus X
 *   boards pairings              boards per pairing and suit pairings (integers)
 *   comb(n,k)                    binomial coefficient (integer)
 *
 * A token that cannot be resolved renders as [[Unresolved ...]] so the law
 * test (__tests__/matchup-prose-numbers-are-computed.law.test.mjs) fails
 * instead of a wrong number shipping.
 */
import * as GENERATED from './handMatchupCounts.generated.mjs';

// Namespace import: the generator imports the registries before it has
// written HAND_MATCHUP_FACTS the first time, so a missing export must not
// stop the module from loading (missing facts render as unresolved).
const HAND_MATCHUP_COUNTS = GENERATED.HAND_MATCHUP_COUNTS;
const HAND_MATCHUP_FACTS = GENERATED.HAND_MATCHUP_FACTS || {};

const HEADLINE = new Set(['eqA', 'eqB', 'winA', 'winB', 'tie']);
export const MATCHUP_PROSE_TOKEN = /\{([^{}|]+)(?:\|(\d))?\}/g;

class Unresolved extends Error {}

function headline2dp({ boards, winA, winB, tie }) {
  const pct = (x) => Math.round((x / boards) * 10000) / 100;
  const eqA = Math.round(((winA + tie / 2) / boards) * 10000) / 100;
  return { winA: pct(winA), winB: pct(winB), tie: pct(tie), eqA, eqB: Math.round((100 - eqA) * 100) / 100 };
}

function exactPct(c, field) {
  const b = c.boards;
  if (!b) throw new Unresolved('no boards');
  switch (field) {
    case 'winA': return (c.winA / b) * 100;
    case 'winB': return (c.winB / b) * 100;
    case 'tie': return (c.tie / b) * 100;
    case 'eqA': return ((c.winA + c.tie / 2) / b) * 100;
    case 'eqB': return ((c.winB + c.tie / 2) / b) * 100;
    default: throw new Unresolved(field);
  }
}

/** Percentage of a counts record, rounded the way the headline fields are. */
function countsValue(c, field, d) {
  if (!c) throw new Unresolved('counts');
  if (!HEADLINE.has(field)) throw new Unresolved(field);
  if (d === 2) return headline2dp(c)[field];
  return exactPct(c, field);
}

function factValue(key, name, entryFacts) {
  const stored = HAND_MATCHUP_FACTS[key]?.[name];
  if (!stored) throw new Unresolved(`fact ${key}#${name}`);
  // A fact whose declaration changed since generation is stale, never shown.
  if (entryFacts && JSON.stringify(entryFacts[name]) !== JSON.stringify(stored.spec)) {
    throw new Unresolved(`stale fact ${key}#${name}`);
  }
  if (stored.spec.kind === 'freq') {
    if (!stored.den) throw new Unresolved(`fact ${key}#${name} has no boards`);
    return (stored.num / stored.den) * 100;
  }
  return exactPct(stored, stored.spec.value || 'eqA');
}

function splitArgs(text) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const roundTo = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

/** Numeric value of a percentage expression (rounded only when d says so). */
function evalPct(expr, ctx, d) {
  const e = expr.trim();
  const fn = /^(diff|rest)\((.*)\)$/.exec(e);
  if (fn) {
    const args = splitArgs(fn[2]);
    if (fn[1] === 'rest') return 100 - roundTo(evalPct(args[0], ctx, d), d);
    return roundTo(evalPct(args[0], ctx, d), d) - roundTo(evalPct(args[1], ctx, d), d);
  }
  if (HEADLINE.has(e)) return countsValue(HAND_MATCHUP_COUNTS[ctx.key], e, d);
  const self = /^f\.([A-Za-z0-9]+)$/.exec(e);
  if (self) return factValue(ctx.key, self[1], ctx.facts);
  const other = /^((?:tools|learn|class):[a-z0-9-]+)([.#])([A-Za-z0-9]+)$/.exec(e);
  if (other) {
    if (other[2] === '#') return factValue(other[1], other[3], null);
    return countsValue(HAND_MATCHUP_COUNTS[other[1]], other[3], d);
  }
  throw new Unresolved(e);
}

function choose(n, k) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

const withCommas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Render one token expression to text. */
export function renderToken(expr, digits, ctx) {
  const e = expr.trim();
  const fn = /^(inv|ratio|comb)\((.*)\)$/.exec(e);
  if (e === 'boards' || e === 'pairings') {
    const c = HAND_MATCHUP_COUNTS[ctx.key];
    if (!c) throw new Unresolved(e);
    const pairings = c.pairings || 1;
    return withCommas(e === 'boards' ? c.boards / pairings : pairings);
  }
  if (fn && fn[1] === 'comb') {
    const [n, k] = splitArgs(fn[2]).map(Number);
    return withCommas(choose(n, k));
  }
  if (fn) {
    const d = digits ?? 1;
    const args = splitArgs(fn[2]);
    const v = fn[1] === 'inv'
      ? 100 / evalPct(args[0], ctx, 2)
      : evalPct(args[0], ctx, 2) / evalPct(args[1], ctx, 2);
    return v.toFixed(d);
  }
  const d = digits ?? 2;
  return evalPct(e, ctx, d).toFixed(d);
}

/** Replace every token in one string. */
export function renderProseString(text, ctx) {
  return text.replace(MATCHUP_PROSE_TOKEN, (whole, expr, digits) => {
    try {
      return renderToken(expr, digits === undefined ? undefined : Number(digits), ctx);
    } catch (err) {
      if (err instanceof Unresolved) return `[[Unresolved ${expr}: ${err.message}]]`;
      throw err;
    }
  });
}

/** Keys whose values are identifiers or card lists, never prose. */
const NOT_PROSE = new Set(['slug', 'game', 'handACards', 'handBCards', 'relatedSlugs', 'facts', 'path', 'calculatorUrl']);

/** Render every prose string of an entry (deep), leaving identifiers alone. */
export function renderMatchupEntry(entry, key) {
  const ctx = { key, facts: entry.facts || {} };
  const walk = (value) => {
    if (typeof value === 'string') return renderProseString(value, ctx);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = walk(v);
      return out;
    }
    return value;
  };
  const out = {};
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'facts') continue;
    out[k] = NOT_PROSE.has(k) || typeof v === 'number' ? v : walk(v);
  }
  return out;
}
