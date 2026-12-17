#!/usr/bin/env node
/**
 * Generator: heads-up push or fold Nash tables and the single-caller push chart.
 *
 *   node scripts/tools/generate-heads-up-nash.mjs            write both data files
 *   node scripts/tools/generate-heads-up-nash.mjs --check    recompute and compare with the committed files
 *   node scripts/tools/generate-heads-up-nash.mjs --equity-cache /tmp/eq169.json   reuse a saved equity matrix
 *
 * Fully deterministic: there is no random sampling anywhere.
 *
 * Step 1. Preflop all-in equity for every pair of the 169 starting-hand
 *   classes, by EXACT enumeration. Every one of the C(52,5) = 2,598,960 boards
 *   is covered (through its suit-relabelling class and that class's size), and
 *   on each board every pair of the 1,081 remaining two-card hands that share
 *   no card is compared. Each hand-versus-hand matchup is therefore decided
 *   over all 1,712,304 boards it can see. The generator proves the count: the
 *   wins, losses and ties recorded for every class pair must sum to
 *   (disjoint combination pairs) x 1,712,304, or it aborts.
 *
 * Step 2. Push or fold equilibrium by fictitious play (Brown 1951; Robinson
 *   1951 proves convergence for two-player zero-sum games). Each round both
 *   sides best-respond to the other's average strategy so far and the
 *   response is folded into the average. The stored range is the average
 *   strategy rounded to a pure range; the cost of that rounding is measured
 *   and stored as epsilonBb (the most any single hand could gain, in big
 *   blinds, by switching against the stored ranges).
 *
 *   Heads up (small blind against big blind) this is the Nash equilibrium of
 *   the push or fold game: src/content/tools/headsUpNash.generated.json.
 *
 *   With more than one player left to act there is no heads-up equity matrix
 *   that solves the real game. The second file,
 *   src/content/tools/pushChartSingleCaller.generated.json, is the equilibrium
 *   of a stated SIMPLIFIED game (see SINGLE_CALLER_MODEL below). It is an
 *   approximation and is never to be published as Nash.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const HU_FILE = path.join(ROOT, 'src/content/tools/headsUpNash.generated.json');
const CHART_FILE = path.join(ROOT, 'src/content/tools/pushChartSingleCaller.generated.json');

const N = 169;
const RANKS = 'AKQJT98765432';
const BOARDS_PER_MATCHUP = 1712304; // C(48,5)

export const SINGLE_CALLER_MODEL = Object.freeze({
  name: 'Single-Caller Push Or Fold Model',
  assumptions: [
    'Every Player Has The Same Stack And May Only Push All In Or Fold.',
    'Everyone Before The Pusher Has Folded.',
    'At Most One Player Calls: The First Player Behind With A Calling Hand. Overcalls Are Ignored.',
    'Each Player Behind Decides As If Nobody After Them Can Wake Up With A Hand.',
    'Hands Of The Players Behind Are Treated As Independent Of Each Other (Card Removal Is Applied Against The Pusher Only).',
    'Chip EV Only: No ICM, No Bounties, No Future Hands.',
  ],
});

/* ------------------------------------------------------------------ */
/* Hand classes                                                        */
/* ------------------------------------------------------------------ */

/** Grid index (row-major, rows and columns A..2) of a two-card hand. card = rank*4+suit, rank 0 = deuce. */
function classIndex(c1, c2) {
  const r1 = 12 - (c1 >> 2);
  const r2 = 12 - (c2 >> 2);
  if (r1 === r2) return r1 * 13 + r1;
  const hi = Math.min(r1, r2);
  const lo = Math.max(r1, r2);
  return (c1 & 3) === (c2 & 3) ? hi * 13 + lo : lo * 13 + hi;
}

export function className(idx) {
  const r = Math.floor(idx / 13);
  const c = idx % 13;
  if (r === c) return RANKS[r] + RANKS[c];
  return r < c ? `${RANKS[r]}${RANKS[c]}s` : `${RANKS[c]}${RANKS[r]}o`;
}

const NCOMBOS = new Int32Array(N);
for (let i = 0; i < N; i += 1) {
  const r = Math.floor(i / 13);
  const c = i % 13;
  NCOMBOS[i] = r === c ? 6 : r < c ? 4 : 12;
}

/* ------------------------------------------------------------------ */
/* Seven-card evaluator                                                */
/* ------------------------------------------------------------------ */

const STRAIGHT_HIGH = new Int8Array(8192).fill(-1);
const TOP5 = new Int32Array(8192);
const TOP3 = new Int32Array(8192);
const TOP2 = new Int32Array(8192);
const TOP1 = new Int32Array(8192).fill(-1);
for (let m = 0; m < 8192; m += 1) {
  for (let h = 12; h >= 4; h -= 1) {
    if (((m >> (h - 4)) & 31) === 31) { STRAIGHT_HIGH[m] = h; break; }
  }
  if (STRAIGHT_HIGH[m] < 0 && (m & 0x100f) === 0x100f) STRAIGHT_HIGH[m] = 3;
  let packed = 0;
  let n = 0;
  for (let r = 12; r >= 0 && n < 5; r -= 1) {
    if ((m >> r) & 1) {
      packed = (packed << 4) | r;
      n += 1;
      if (n === 1) TOP1[m] = r;
      if (n === 2) TOP2[m] = packed;
      if (n === 3) TOP3[m] = packed;
    }
  }
  TOP5[m] = packed;
}

const rc = new Int8Array(13);
const sm = new Int32Array(4);
const sc = new Int8Array(4);

function evalState() {
  for (let s = 0; s < 4; s += 1) {
    if (sc[s] >= 5) {
      const m = sm[s];
      const sh = STRAIGHT_HIGH[m];
      return sh >= 0 ? (8 << 20) | sh : (5 << 20) | TOP5[m];
    }
  }
  let quad = -1; let t1 = -1; let t2 = -1; let p1 = -1; let p2 = -1; let p3 = -1;
  let rmask = 0; let smask = 0;
  for (let r = 12; r >= 0; r -= 1) {
    const k = rc[r];
    if (k === 0) continue;
    rmask |= 1 << r;
    if (k === 1) smask |= 1 << r;
    else if (k === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; else p3 = r; }
    else if (k === 3) { if (t1 < 0) t1 = r; else t2 = r; }
    else quad = r;
  }
  if (quad >= 0) return (7 << 20) | (quad << 4) | TOP1[rmask & ~(1 << quad)];
  if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return (6 << 20) | (t1 << 4) | Math.max(t2, p1);
  const sh = STRAIGHT_HIGH[rmask];
  if (sh >= 0) return (4 << 20) | sh;
  if (t1 >= 0) return (3 << 20) | (t1 << 8) | TOP2[smask];
  if (p2 >= 0) return (2 << 20) | (p1 << 8) | (p2 << 4) | Math.max(TOP1[smask], p3);
  if (p1 >= 0) return (1 << 20) | (p1 << 12) | TOP3[smask];
  return TOP5[smask];
}

/* ------------------------------------------------------------------ */
/* Exact 169 x 169 equity matrix                                       */
/* ------------------------------------------------------------------ */

const SUIT_PERMS = [];
for (let a = 0; a < 4; a += 1) for (let b = 0; b < 4; b += 1) for (let c = 0; c < 4; c += 1) for (let d = 0; d < 4; d += 1) {
  if (new Set([a, b, c, d]).size === 4) SUIT_PERMS.push([a, b, c, d]);
}

function boardKey(cards) {
  // cards sorted ascending
  return (((cards[0] * 52 + cards[1]) * 52 + cards[2]) * 52 + cards[3]) * 52 + cards[4];
}

/** Returns 0 when the board is not the smallest of its suit-relabelling class, else the class size. */
function canonicalWeight(board, scratch, keys) {
  const own = boardKey(board);
  let distinct = 0;
  for (let p = 0; p < 24; p += 1) {
    const perm = SUIT_PERMS[p];
    for (let i = 0; i < 5; i += 1) scratch[i] = (board[i] & ~3) | perm[board[i] & 3];
    // insertion sort of five
    for (let i = 1; i < 5; i += 1) {
      const v = scratch[i];
      let j = i - 1;
      while (j >= 0 && scratch[j] > v) { scratch[j + 1] = scratch[j]; j -= 1; }
      scratch[j + 1] = v;
    }
    const k = boardKey(scratch);
    if (k < own) return 0;
    let seen = false;
    for (let i = 0; i < distinct; i += 1) if (keys[i] === k) { seen = true; break; }
    if (!seen) { keys[distinct] = k; distinct += 1; }
  }
  return distinct;
}

export function computeEquityMatrix({ log = () => {} } = {}) {
  const CLS = new Int16Array(52 * 52);
  for (let a = 0; a < 52; a += 1) for (let b = 0; b < 52; b += 1) if (a !== b) CLS[a * 52 + b] = classIndex(a, b);

  const L = new Float64Array(N * N); // L[a*N+b]: boards-and-combos where a hand of class a beats a hand of class b
  const T = new Float64Array(N * N); // ties, counted from both sides

  const board = new Int32Array(5);
  const scratch = new Int32Array(5);
  const keys = new Float64Array(24);
  const inBoard = new Uint8Array(52);
  const rem = new Int32Array(47);
  const HANDS = 1081;
  const handA = new Int32Array(HANDS);
  const handB = new Int32Array(HANDS);
  const handCls = new Int32Array(HANDS);
  const handRank = new Int32Array(HANDS);
  const sortKeys = new Float64Array(HANDS);
  const order = new Int32Array(HANDS);
  const cntLower = new Float64Array(N);
  const cntGroup = new Float64Array(N);
  const byCard = new Int32Array(52 * 46);
  const byCardN = new Int32Array(52);

  let canonical = 0;
  let covered = 0;
  const started = Date.now();

  for (let c0 = 0; c0 < 48; c0 += 1) {
    for (let c1 = c0 + 1; c1 < 49; c1 += 1) for (let c2 = c1 + 1; c2 < 50; c2 += 1) for (let c3 = c2 + 1; c3 < 51; c3 += 1) for (let c4 = c3 + 1; c4 < 52; c4 += 1) {
      board[0] = c0; board[1] = c1; board[2] = c2; board[3] = c3; board[4] = c4;
      const w = canonicalWeight(board, scratch, keys);
      if (w === 0) continue;
      canonical += 1;
      covered += w;

      rc.fill(0); sm.fill(0); sc.fill(0); inBoard.fill(0);
      for (let i = 0; i < 5; i += 1) {
        const c = board[i];
        inBoard[c] = 1; rc[c >> 2] += 1; sm[c & 3] |= 1 << (c >> 2); sc[c & 3] += 1;
      }
      let nr = 0;
      for (let c = 0; c < 52; c += 1) if (!inBoard[c]) { rem[nr] = c; nr += 1; }

      byCardN.fill(0);
      let h = 0;
      for (let i = 0; i < 47; i += 1) {
        const a = rem[i];
        const ra = a >> 2; const sa = a & 3;
        rc[ra] += 1; sm[sa] |= 1 << ra; sc[sa] += 1;
        for (let j = i + 1; j < 47; j += 1) {
          const b = rem[j];
          const rb = b >> 2; const sb = b & 3;
          rc[rb] += 1; sm[sb] |= 1 << rb; sc[sb] += 1;
          const rank = evalState();
          rc[rb] -= 1; sm[sb] &= ~(1 << rb); sc[sb] -= 1;
          handA[h] = a; handB[h] = b; handCls[h] = CLS[a * 52 + b]; handRank[h] = rank;
          sortKeys[h] = rank * 2048 + h;
          byCard[a * 46 + byCardN[a]] = h; byCardN[a] += 1;
          byCard[b * 46 + byCardN[b]] = h; byCardN[b] += 1;
          h += 1;
        }
        rc[ra] -= 1; sm[sa] &= ~(1 << ra); sc[sa] -= 1;
      }

      sortKeys.sort();
      for (let i = 0; i < HANDS; i += 1) order[i] = sortKeys[i] % 2048;

      // Sweep from the weakest hand up, as if no two hands shared a card.
      cntLower.fill(0);
      let g0 = 0;
      while (g0 < HANDS) {
        const rank = handRank[order[g0]];
        let g1 = g0 + 1;
        while (g1 < HANDS && handRank[order[g1]] === rank) g1 += 1;
        const size = g1 - g0;
        for (let i = g0; i < g1; i += 1) {
          const base = handCls[order[i]] * N;
          for (let a = 0; a < N; a += 1) L[base + a] += w * cntLower[a];
        }
        if (size <= 64) {
          for (let i = g0; i < g1; i += 1) {
            const base = handCls[order[i]] * N;
            for (let j = g0; j < g1; j += 1) T[base + handCls[order[j]]] += w;
          }
        } else {
          cntGroup.fill(0);
          for (let i = g0; i < g1; i += 1) cntGroup[handCls[order[i]]] += 1;
          for (let i = g0; i < g1; i += 1) {
            const base = handCls[order[i]] * N;
            for (let a = 0; a < N; a += 1) T[base + a] += w * cntGroup[a];
          }
        }
        for (let i = g0; i < g1; i += 1) cntLower[handCls[order[i]]] += 1;
        g0 = g1;
      }

      // Take back every pair that cannot be dealt: a hand against itself, and two hands sharing a card.
      for (let i = 0; i < HANDS; i += 1) T[handCls[i] * N + handCls[i]] -= w;
      for (let k = 0; k < 47; k += 1) {
        const off = rem[k] * 46;
        for (let i = 0; i < 46; i += 1) {
          const x = byCard[off + i];
          const rx = handRank[x]; const cx = handCls[x];
          for (let j = i + 1; j < 46; j += 1) {
            const y = byCard[off + j];
            const ry = handRank[y]; const cy = handCls[y];
            if (rx > ry) L[cx * N + cy] -= w;
            else if (rx < ry) L[cy * N + cx] -= w;
            else { T[cx * N + cy] -= w; T[cy * N + cx] -= w; }
          }
        }
      }
    }
    log(`  boards with lowest card ${c0 + 1}/48 done, ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
  if (covered !== 2598960) throw new Error(`board coverage ${covered} is not C(52,5)`);

  // Ordered disjoint combination pairs for every class pair, by direct count.
  const W = new Float64Array(N * N);
  for (let a = 0; a < 52; a += 1) for (let b = a + 1; b < 52; b += 1) {
    const ca = CLS[a * 52 + b];
    for (let c = 0; c < 52; c += 1) {
      if (c === a || c === b) continue;
      for (let d = c + 1; d < 52; d += 1) {
        if (d === a || d === b) continue;
        W[ca * N + CLS[c * 52 + d]] += 1;
      }
    }
  }

  const EQ = new Float64Array(N * N);
  for (let a = 0; a < N; a += 1) for (let b = 0; b < N; b += 1) {
    const total = L[a * N + b] + L[b * N + a] + T[a * N + b];
    const expected = W[a * N + b] * BOARDS_PER_MATCHUP;
    if (total !== expected) {
      throw new Error(`count mismatch ${className(a)} v ${className(b)}: ${total} vs ${expected}`);
    }
    if (T[a * N + b] !== T[b * N + a]) throw new Error('tie counts are not symmetric');
    EQ[a * N + b] = expected === 0 ? 0.5 : (L[a * N + b] + T[a * N + b] / 2) / expected;
  }
  return { EQ, W, canonicalBoards: canonical };
}

/* ------------------------------------------------------------------ */
/* Push or fold equilibrium by fictitious play                         */
/* ------------------------------------------------------------------ */

/**
 * @param {object} m          { WN, WEQ } row-normalised deal weights and weight x equity
 * @param {number} S          effective stack in big blinds, blinds included, antes excluded
 * @param {number} A          dead ante money in big blinds
 * @param {number} bp         blind already posted by the pusher (0.5 for the small blind, else 0)
 * @param {Array<{posted:number,count:number}>} callers  players behind, in action order, grouped by blind posted
 * @param {number} iters
 */
export function solvePushFold(m, { S, A, bp, callers, iters, polish = 200 }) {
  const { WN, WEQ } = m;
  const D = 1.5 + A;
  const nt = callers.length;
  const push = new Float64Array(N).fill(1);
  const call = callers.map(() => new Float64Array(N).fill(0.5));
  const q = callers.map(() => new Float64Array(N));
  const e = callers.map(() => new Float64Array(N));
  const pq = new Float64Array(N);
  const pe = new Float64Array(N);
  const pot = callers.map((c) => 2 * S + D - bp - c.posted);

  const cols = new Int32Array(N);
  const rowStats = (strategy, outQ, outE) => {
    let nc = 0;
    for (let c = 0; c < N; c += 1) if (strategy[c] !== 0) { cols[nc] = c; nc += 1; }
    for (let r = 0; r < N; r += 1) {
      let sq = 0; let se = 0;
      const base = r * N;
      for (let i = 0; i < nc; i += 1) {
        const c = cols[i];
        const s = strategy[c];
        sq += WN[base + c] * s;
        se += WEQ[base + c] * s;
      }
      outQ[r] = sq; outE[r] = se;
    }
  };

  /** EV in big blinds of pushing hand h (relative to the stack before posting), from the q and e rows last filled. */
  const pushEv = (h) => {
    let reach = 1;
    let ev = 0;
    for (let j = 0; j < nt; j += 1) {
      const qj = q[j][h];
      const called = e[j][h] * pot[j] - qj * S; // sum over calling hands of weight x (equity x pot - S)
      for (let i = 0; i < callers[j].count; i += 1) {
        ev += reach * called;
        reach *= 1 - qj;
      }
    }
    return ev + reach * (D - bp);
  };

  const bestPush = (callStrategies, out) => {
    for (let j = 0; j < nt; j += 1) rowStats(callStrategies[j], q[j], e[j]);
    for (let h = 0; h < N; h += 1) out[h] = pushEv(h) > -bp ? 1 : 0;
  };
  const bestCalls = (pushStrategy, out) => {
    rowStats(pushStrategy, pq, pe);
    for (let j = 0; j < nt; j += 1) {
      const fold = -callers[j].posted;
      for (let v = 0; v < N; v += 1) out[j][v] = pq[v] === 0 ? 1 : ((pe[v] / pq[v]) * pot[j] - S > fold ? 1 : 0);
    }
  };

  /**
   * Most any single hand gains, in big blinds, by deviating from the given pure ranges.
   * worstSide is -1 for the pusher or the caller group index; worstHand is that hand.
   */
  let worstSide = -1; let worstHand = -1;
  const epsilon = (purePush, pureCall) => {
    for (let j = 0; j < nt; j += 1) rowStats(pureCall[j], q[j], e[j]);
    let worst = 0;
    worstSide = -1; worstHand = -1;
    for (let h = 0; h < N; h += 1) {
      const diff = pushEv(h) + bp;
      const loss = purePush[h] ? -diff : diff;
      if (loss > worst) { worst = loss; worstSide = -1; worstHand = h; }
    }
    rowStats(purePush, pq, pe);
    for (let j = 0; j < nt; j += 1) {
      for (let v = 0; v < N; v += 1) {
        const diff = pq[v] === 0 ? 0 : (pe[v] / pq[v]) * pot[j] - S + callers[j].posted;
        const loss = pureCall[j][v] ? -diff : diff;
        if (loss > worst) { worst = loss; worstSide = j; worstHand = v; }
      }
    }
    return worst;
  };

  // Start from mutual best responses to "push everything" so hands that are never played stay at exactly zero.
  const brPush = new Float64Array(N);
  const brCall = callers.map(() => new Float64Array(N));
  bestCalls(push, brCall);
  for (let j = 0; j < nt; j += 1) call[j].set(brCall[j]);
  bestPush(call, brPush);
  push.set(brPush);

  for (let it = 1; it <= iters; it += 1) {
    bestPush(call, brPush);
    bestCalls(push, brCall);
    const a = 1 / (it + 1);
    for (let h = 0; h < N; h += 1) push[h] += a * (brPush[h] - push[h]);
    for (let j = 0; j < nt; j += 1) {
      const cj = call[j]; const bj = brCall[j];
      for (let v = 0; v < N; v += 1) cj[v] += a * (bj[v] - cj[v]);
    }
  }

  // Round the average strategy to a pure range. A pure equilibrium need not exist (a few hands mix),
  // so repair the rounding one hand at a time: switch the single hand that gains most by deviating,
  // re-measure, and keep the pure profile with the smallest measured deviation gain.
  const curP = push.map((x) => (x >= 0.5 ? 1 : 0));
  const curC = call.map((c) => c.map((x) => (x >= 0.5 ? 1 : 0)));
  let bestP = Float64Array.from(curP);
  let bestC = curC.map((c) => Float64Array.from(c));
  let bestEps = epsilon(curP, curC);
  for (let step = 0; step < polish && bestEps > 0; step += 1) {
    if (worstHand < 0) break;
    const target = worstSide < 0 ? curP : curC[worstSide];
    target[worstHand] = target[worstHand] ? 0 : 1;
    const eps = epsilon(curP, curC);
    if (eps < bestEps) { bestEps = eps; bestP = Float64Array.from(curP); bestC = curC.map((c) => Float64Array.from(c)); }
  }
  return { push: bestP, call: bestC, epsilonBb: bestEps };
}

/* ------------------------------------------------------------------ */
/* Output                                                              */
/* ------------------------------------------------------------------ */

function toHex(set) {
  let out = '';
  for (let i = 0; i < 172; i += 4) {
    let nib = 0;
    for (let b = 0; b < 4; b += 1) nib = (nib << 1) | (i + b < N && set[i + b] ? 1 : 0);
    out += nib.toString(16);
  }
  return out;
}

function pct(set) {
  let combos = 0;
  for (let i = 0; i < N; i += 1) if (set[i]) combos += NCOMBOS[i];
  return Math.round((combos / 1326) * 1000) / 10;
}

const round = (x, dp) => Math.round(x * 10 ** dp) / 10 ** dp;

export const STACKS = Array.from({ length: 20 }, (_, i) => i + 1);
export const ANTES = [
  { key: 'none', deadBb: 0 },
  { key: 'bba', deadBb: 1 },
];
export const CHART_POSITIONS = [
  { key: 'BTN', playersBehind: 2 },
  { key: 'CO', playersBehind: 3 },
  { key: 'HJ', playersBehind: 4 },
  { key: 'MP', playersBehind: 5 },
  { key: 'UTG', playersBehind: 7 },
];
const HU_ITERS = 6000;
const CHART_ITERS = 1500;

function build({ log }) {
  const cacheFlag = process.argv.indexOf('--equity-cache');
  const cachePath = cacheFlag > 0 ? process.argv[cacheFlag + 1] : null;
  let EQ; let W;
  if (cachePath && fs.existsSync(cachePath)) {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    EQ = Float64Array.from(cached.EQ); W = Float64Array.from(cached.W);
    log(`equity matrix loaded from ${cachePath}`);
  } else {
    log('enumerating every board for the 169 x 169 equity matrix ...');
    ({ EQ, W } = computeEquityMatrix({ log }));
    if (cachePath) fs.writeFileSync(cachePath, JSON.stringify({ EQ: Array.from(EQ), W: Array.from(W) }));
  }

  const WN = new Float64Array(N * N);
  const WEQ = new Float64Array(N * N);
  for (let r = 0; r < N; r += 1) {
    let rowSum = 0;
    for (let c = 0; c < N; c += 1) rowSum += W[r * N + c];
    for (let c = 0; c < N; c += 1) {
      WN[r * N + c] = W[r * N + c] / rowSum;
      WEQ[r * N + c] = WN[r * N + c] * EQ[r * N + c];
    }
  }
  const m = { WN, WEQ };
  const idx = (name) => { for (let i = 0; i < N; i += 1) if (className(i) === name) return i; throw new Error(name); };
  const eqOf = (a, b) => round(EQ[idx(a) * N + idx(b)], 4);
  const equityChecks = {
    'AA v KK': eqOf('AA', 'KK'),
    'AKs v QQ': eqOf('AKs', 'QQ'),
    'AKo v 22': eqOf('AKo', '22'),
    'JTs v AKo': eqOf('JTs', 'AKo'),
    '72o v AA': eqOf('72o', 'AA'),
  };
  // Equity against one random hand, used by the pages as a sanity anchor.
  const vsRandom = (name) => {
    const r = idx(name);
    let s = 0;
    for (let c = 0; c < N; c += 1) s += WEQ[r * N + c];
    return round(s, 4);
  };
  equityChecks['AA v Random'] = vsRandom('AA');
  equityChecks['72o v Random'] = vsRandom('72o');

  const equitySource = 'Exact Enumeration: Every Hand Against Every Hand Over All 1,712,304 Possible Boards, No Sampling';

  const hu = {
    generatedBy: 'scripts/tools/generate-heads-up-nash.mjs',
    game: 'Heads-Up Push Or Fold: Small Blind Pushes All In Or Folds, Big Blind Calls Or Folds, Chip EV',
    method: `Fictitious Play, ${HU_ITERS} Rounds, Average Strategy Rounded To A Pure Range And Repaired One Hand At A Time`,
    equitySource,
    equityChecks,
    stackConvention: 'Effective Stack In Big Blinds Including The Blind Posted, Measured After Any Ante Is Paid',
    antes: { none: 'No Ante', bba: 'Big Blind Ante: 1 BB Of Dead Money In The Pot' },
    handOrder: 'Row-Major 13 x 13 Grid, Ranks A To 2; Row Above Column Is Suited, Below Is Offsuit; Hex, Most Significant Bit First',
    spots: {},
  };
  for (const ante of ANTES) {
    hu.spots[ante.key] = {};
    for (const S of STACKS) {
      const r = solvePushFold(m, { S, A: ante.deadBb, bp: 0.5, callers: [{ posted: 1, count: 1 }], iters: HU_ITERS });
      hu.spots[ante.key][S] = {
        pushPct: pct(r.push), callPct: pct(r.call[0]), epsilonBb: round(r.epsilonBb, 4), push: toHex(r.push), call: toHex(r.call[0]),
      };
    }
    log(`heads-up ${ante.key}: 10 BB push ${hu.spots[ante.key][10].pushPct}% call ${hu.spots[ante.key][10].callPct}%`);
  }

  const chart = {
    generatedBy: 'scripts/tools/generate-heads-up-nash.mjs',
    game: SINGLE_CALLER_MODEL.name,
    notNash: 'Approximation. Equilibrium Of A Simplified Game, Not A Full Multi-Player Nash Solve.',
    assumptions: SINGLE_CALLER_MODEL.assumptions,
    method: `Fictitious Play On The Simplified Game, ${CHART_ITERS} Rounds, Average Strategy Rounded To A Pure Range And Repaired One Hand At A Time`,
    equitySource,
    stackConvention: hu.stackConvention,
    antes: hu.antes,
    handOrder: hu.handOrder,
    positions: Object.fromEntries(CHART_POSITIONS.map((p) => [p.key, { playersBehind: p.playersBehind }])),
    spots: {},
  };
  for (const pos of CHART_POSITIONS) {
    chart.spots[pos.key] = {};
    for (const ante of ANTES) {
      chart.spots[pos.key][ante.key] = {};
      for (const S of STACKS) {
        const callers = [{ posted: 0, count: pos.playersBehind - 2 }, { posted: 0.5, count: 1 }, { posted: 1, count: 1 }]
          .filter((c) => c.count > 0);
        const r = solvePushFold(m, { S, A: ante.deadBb, bp: 0, callers, iters: CHART_ITERS });
        const bb = r.call[r.call.length - 1];
        const sb = r.call[r.call.length - 2];
        const entry = {
          pushPct: pct(r.push), bbCallPct: pct(bb), sbCallPct: pct(sb), epsilonBb: round(r.epsilonBb, 4),
          push: toHex(r.push), bbCall: toHex(bb), sbCall: toHex(sb),
        };
        if (callers.length === 3) { entry.otherCallPct = pct(r.call[0]); entry.otherCall = toHex(r.call[0]); }
        chart.spots[pos.key][ante.key][S] = entry;
      }
      log(`chart ${pos.key} ${ante.key}: 10 BB push ${chart.spots[pos.key][ante.key][10].pushPct}%`);
    }
  }
  return { hu, chart };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const started = Date.now();
  const { hu, chart } = build({ log: (s) => console.log(s) });
  const huText = `${JSON.stringify(hu, null, 1)}\n`;
  const chartText = `${JSON.stringify(chart, null, 1)}\n`;
  if (process.argv.includes('--check')) {
    const same = fs.readFileSync(HU_FILE, 'utf8') === huText && fs.readFileSync(CHART_FILE, 'utf8') === chartText;
    console.log(same ? 'OK: committed files match the generator' : 'MISMATCH: committed files differ from the generator');
    process.exit(same ? 0 : 1);
  }
  fs.writeFileSync(HU_FILE, huText);
  fs.writeFileSync(CHART_FILE, chartText);
  console.log(`wrote ${path.relative(ROOT, HU_FILE)} and ${path.relative(ROOT, CHART_FILE)} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
}
