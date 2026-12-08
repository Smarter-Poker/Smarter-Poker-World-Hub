"""REFERENCE COPY of scripts/nash-pushfold/solver_nway.py for check (b) of solver_resteal.py,
patched only for six-handed seats (lines marked PATCH) and the opener's fold value
(-0.5 for the small blind; the original, which never solves a small-blind opener, uses 0).

Jam/fold equilibrium for a first-in opener with ANY number of players
behind, every all-in modelled up to nine-way, and the folded seats in front
dealt the hands they fold (2026-11-30).

WHY THIS FILE
  solver_multiway.py stops the action once two players have called, and
  solver_fourway.py adds the fourth player only for the cutoff. From the
  hijack and earlier at 8 BB and under, five-way and larger all-ins are
  common (multiway_charts.json withholds those openers: 'truncation'), so
  those seats had no chart. Every solver here also treats the hands of the
  players who folded in front as independent of the live hands; the
  folded-cards guard (solver_fourway.py, folded_cards_measure.py) exists to
  cover that. This solver needs neither shortcut.

THE GAME (one table size T, one depth S, 1 BB big-blind ante a)
  Seats in order UTG .. BTN, SB, BB. Everyone before the opener folded. The
  opener jams or folds (fold = 0). Each player behind, in order, sees exactly
  WHO has called so far and calls all-in or folds. Equal stacks S. The small
  blind has posted 0.5, the big blind 1 plus the ante a; the ante is dead
  money in the main pot, so an all-in big blind plays for S - a and the other
  all-in players make a side pot of a each. Chip EV, real showdowns.

  Every information set of every player is solved: the player behind in
  position q (1 = first behind the opener) has 2^(q-1) of them, one per set
  of earlier callers, times 169 hand classes.

THE SAMPLE
  `deals` writes pools of real deals: nine hands and a board from one deck,
  the hand class and the 7-card value (eval7, higher is better) of every
  seat. One pool serves every opener and depth. The seats in front of the
  opener keep their dealt hands and each deal is weighted by the chance that
  all of them folded those hands (their own solved first-in strategies at the
  same depth). So the card removal of a folded seat is real, and nothing is
  assumed independent.

THE SOLVE
  On the fixed training pool (1,000,000 deals), every information set at
  once, with the exact expectation over every later action in each deal:
  CFR+ first, then damped best response (the method of the other solvers
  here) until no player can gain more than 0.0001 BB per decision by
  deviating on those deals (300 + 300 iterations at most). With up to nine
  players neither method is guaranteed to converge, and in the rarely
  reached multiway spots a residual remains (at 2 BB with eight players
  behind, about 0.004 BB per decision for the small blind). So publication
  asks more than convergence of the published spots (gain <= 0.0005 BB at
  the opener's jam and each blind's first call): every OTHER information set
  is set to its pure best response (the swing profile) and a hand is pure
  only if its margin keeps its sign, beyond 3 standard errors, under both
  profiles and in both seeds. Two training pools (seeds) are solved separately
  and each solution is EVALUATED on the other pool, which it never saw:
  margins (EV of the jam or call minus EV of the fold, BB) and their standard
  errors, over 2,000,000 deals.

  A hand is published pure only if both seeds play it the same way, it is
  pure in both average strategies, and its margin is more than 3 standard
  errors from zero in both evaluations. Anything else is mixed, stored
  0.11..0.89 and never asked.

Usage (inside a Python with numpy and eval7):
  python3 solver_nway.py deals  <pool_dir> <seed> <n_deals> [workers]
  python3 solver_nway.py solve  <pool_dir> <out.json> [openers|-] [depths|-] [workers]
"""
import json
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'wt', 'scripts', 'nash-pushfold'))  # PATCH: read-only import of CLASSES
from build_facing_jam_migration import CLASSES, INDEX  # noqa: E402

SEATS9 = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']  # PATCH: six-handed
SB_SEAT, BB_SEAT = 4, 5
ANTE = 1.0
N = 169
RANK_CHARS = '23456789TJQKA'
SUITS = 'cdhs'


# ----------------------------------------------------------------- classes

def class_of(c1, c2):
    """Hand class index (CLASSES order) of two card ids 0..51 (rank*4+suit)."""
    r1, s1, r2, s2 = c1 // 4, c1 % 4, c2 // 4, c2 % 4
    hi, lo = max(r1, r2), min(r1, r2)
    if hi == lo:
        name = RANK_CHARS[hi] * 2
    else:
        name = RANK_CHARS[hi] + RANK_CHARS[lo] + ('s' if s1 == s2 else 'o')
    return INDEX[name]


CLASS_TABLE = np.zeros((52, 52), dtype=np.uint8)
for _a in range(52):
    for _b in range(52):
        if _a != _b:
            CLASS_TABLE[_a, _b] = class_of(_a, _b)

COMBOS = np.zeros(N)
for _a in range(52):
    for _b in range(_a + 1, 52):
        COMBOS[CLASS_TABLE[_a, _b]] += 1


# ------------------------------------------------------------------- deals

def _deal_worker(args):
    seed, n = args
    import eval7
    cards = [eval7.Card(RANK_CHARS[i // 4] + SUITS[i % 4]) for i in range(52)]
    rng = np.random.default_rng(seed)
    cls = np.zeros((n, 9), dtype=np.uint8)
    val = np.zeros((n, 9), dtype=np.int32)
    ev = eval7.evaluate
    order = np.argsort(rng.random((n, 52)), axis=1)[:, :23]
    for d in range(n):
        o = order[d]
        board = [cards[o[18]], cards[o[19]], cards[o[20]], cards[o[21]], cards[o[22]]]
        for p in range(9):
            a, b = o[2 * p], o[2 * p + 1]
            cls[d, p] = CLASS_TABLE[a, b]
            val[d, p] = ev([cards[a], cards[b]] + board)
    return cls, val


def cmd_deals(pool_dir, seed, n, workers=24):
    from multiprocessing import Pool
    os.makedirs(pool_dir, exist_ok=True)
    per = -(-n // workers)
    t = time.time()
    with Pool(workers) as pool:
        parts = pool.map(_deal_worker, [(seed * 1000 + w, per) for w in range(workers)])
    cls = np.concatenate([p[0] for p in parts])[:n]
    val = np.concatenate([p[1] for p in parts])[:n]
    np.save(os.path.join(pool_dir, f'cls_{seed}.npy'), cls)
    np.save(os.path.join(pool_dir, f'val_{seed}.npy'), val)
    print(f'seed {seed}: {n:,} deals in {time.time() - t:.0f}s')


# -------------------------------------------------------------------- game

class Game:
    """One opener subgame. Players: 0 = opener, 1..k = seats behind in order."""

    def __init__(self, depth, opener_seat, table=6, ante=ANTE):
        assert table == 6, 'six-handed copy'
        self.S, self.a, self.o = float(depth), float(ante), opener_seat
        self.seats = list(range(opener_seat, table))
        self.k = len(self.seats) - 1
        self.P = self.k + 1
        self.M = 1 << self.k
        k, S, a = self.k, self.S, self.a
        is_bb = np.array([s == BB_SEAT for s in self.seats])
        is_sb = np.array([s == SB_SEAT for s in self.seats])
        self.is_bb = is_bb
        posted = np.where(is_sb, 0.5, 0.0) + np.where(is_bb, 1.0 + a, 0.0)
        self.posted = posted
        live = np.zeros((self.M, self.P), dtype=bool)
        live[:, 0] = True
        for m in range(self.M):
            for q in range(1, k + 1):
                live[m, q] = bool(m >> (q - 1) & 1)
        self.live = live
        main = np.zeros(self.M)
        side = np.zeros(self.M)
        cost = np.zeros((self.M, self.P))
        for m in range(self.M):
            lv = live[m]
            n_live = lv.sum()
            folded_blinds = (0.5 if is_sb.any() and not lv[is_sb].any() else 0.0) + \
                            (1.0 if is_bb.any() and not lv[is_bb].any() else 0.0)
            bb_live = bool((lv & is_bb).any())
            if bb_live:
                main[m] = n_live * (S - a) + folded_blinds + a
                side[m] = (n_live - 1) * a
            else:
                main[m] = n_live * S + folded_blinds + a
            for p in range(self.P):
                if lv[p]:
                    cost[m, p] = S  # an all-in big blind put S - a live plus the ante a
                else:
                    cost[m, p] = posted[p]
        self.main, self.side, self.cost = main.astype(np.float32), side.astype(np.float32), cost.astype(np.float32)
        self.side_ok = (live & ~is_bb[None, :])

    def call_cost_zero(self, q):
        """True when player q (a big blind already all-in) has no decision."""
        return bool(self.is_bb[q]) and self.S - self.a - 1.0 <= 1e-9

    def payoffs(self, val):
        """val: (b, P) int32 hand values -> U (b, M, P) float32 net chip result."""
        live = self.live[None, :, :]
        v = val[:, None, :].astype(np.int64)
        vm = np.where(live, v, -1)
        best = vm.max(axis=2, keepdims=True)
        win = (vm == best) & live
        share = win / win.sum(axis=2, keepdims=True)
        U = share.astype(np.float32) * self.main[None, :, None]
        if self.side.any():
            so = self.side_ok[None, :, :]
            vs = np.where(so, v, -1)
            bs = vs.max(axis=2, keepdims=True)
            ws = (vs == bs) & so
            cnt = ws.sum(axis=2, keepdims=True)
            ss = np.where(cnt > 0, ws / np.maximum(cnt, 1), 0.0)
            U += ss.astype(np.float32) * self.side[None, :, None]
        U -= self.cost[None, :, :]
        return U


def strategy_from_regret(rc, rf):
    tot = rc + rf
    return np.where(tot > 0, rc / np.where(tot > 0, tot, 1.0), 0.5)


def sweep(game, cls, U, w, J, C, want_eval=False):
    """One pass over a batch (U: payoffs, Game.payoffs or payoffs_cached). J: (169,), C[q]: (2^(q-1), 169) for q=1..k.
    Returns, per player q and information set, the sums
      d = sum R * (v_call - v_fold)    r = sum R
    where R is the counterfactual reach (chance weight times every other
    player's probability of the actions leading there). With want_eval also
      r2 = sum R^2, rd2 = sum R^2 d, rdd2 = sum R^2 d^2
    for the standard error of the weighted mean margin d / r."""
    k = game.k
    V = [None] * (k + 2)
    V[k + 1] = U
    pcs = [None] * (k + 1)
    for q in range(k, 0, -1):
        half = 1 << (q - 1)
        pc = C[q][:, cls[:, q]].T.astype(np.float32)  # (b, half)
        pcs[q] = pc
        Vn = V[q + 1]
        V[q] = pc[:, :, None] * Vn[:, half:, :] + (1 - pc)[:, :, None] * Vn[:, :half, :]
    keys = ('d', 'r', 'r2', 'rd2', 'rdd2') if want_eval else ('d', 'r')
    out = {key: [None] * (k + 1) for key in keys}

    def add(q, idx, R, d, size):
        Rf, df = R.ravel().astype(np.float64), d.ravel().astype(np.float64)
        out['d'][q] = np.bincount(idx, weights=Rf * df, minlength=size)
        out['r'][q] = np.bincount(idx, weights=Rf, minlength=size)
        if want_eval:
            R2 = Rf * Rf
            out['r2'][q] = np.bincount(idx, weights=R2, minlength=size)
            out['rd2'][q] = np.bincount(idx, weights=R2 * df, minlength=size)
            out['rdd2'][q] = np.bincount(idx, weights=R2 * df * df, minlength=size)

    # the opener: fold is worth 0, the jam is worth V[1]
    add(0, cls[:, 0], w, V[1][:, 0, 0] + float(game.posted[0]), N)  # PATCH: fold is worth -posted (the SB opener)
    R = (w * J[cls[:, 0]])[:, None].astype(np.float32)
    for q in range(1, k + 1):
        half = 1 << (q - 1)
        Vn = V[q + 1]
        d = Vn[:, half:, q] - Vn[:, :half, q]  # (b, half)
        idx = (np.arange(half)[None, :] * N + cls[:, q][:, None]).ravel()
        add(q, idx, R, d, half * N)
        for key in keys:
            out[key][q] = out[key][q].reshape(half, N)
        pc = pcs[q]
        R = np.concatenate([R * (1 - pc), R * pc], axis=1)
    if want_eval:
        out['term'] = [R.sum(axis=0).astype(np.float64)]  # reach of every final set of callers
    return out


# ------------------------------------------------------------ parallel run
#
# One set of worker processes for the whole run. Worker i owns deals
# i, i+W, i+2W, ... of BOTH seed pools, so any prefix of a pool splits evenly.
# For the opener being solved it caches, per deal and per final set of
# callers, which players win the main pot and the side pot (bitmasks): those
# depend on the cards only, never on the strategies or the depth, so an
# iteration only gathers them.

def _winner_masks(game, val):
    """(b, M) uint16 bitmasks of the main-pot and side-pot winners."""
    live = game.live[None, :, :]
    v = val[:, None, :].astype(np.int64)
    bits = (1 << np.arange(game.P, dtype=np.int64))[None, None, :]
    vm = np.where(live, v, -1)
    win = (vm == vm.max(axis=2, keepdims=True)) & live
    wm = (win * bits).sum(axis=2).astype(np.uint16)
    so = game.side_ok[None, :, :]
    vs = np.where(so, v, -1)
    ws = ((vs == vs.max(axis=2, keepdims=True)) & so)
    ws = (ws * bits).sum(axis=2).astype(np.uint16)
    return wm, ws


def _share_table(P):
    t = np.zeros((1 << P, P), dtype=np.float32)
    for m in range(1, 1 << P):
        members = [p for p in range(P) if m >> p & 1]
        for p in members:
            t[m, p] = 1.0 / len(members)
    return t


def payoffs_cached(game, wm, ws, table):
    U = table[wm] * game.main[None, :, None]
    if game.side.any():
        U += table[ws] * game.side[None, :, None]
    U -= game.cost[None, :, :]
    return U


def _worker(conn, pool_dir, seeds, i, W, chunk):
    data = {}
    for s in seeds:
        c = np.load(os.path.join(pool_dir, f'cls_{s}.npy'), mmap_mode='r')
        v = np.load(os.path.join(pool_dir, f'val_{s}.npy'), mmap_mode='r')
        data[s] = (np.ascontiguousarray(c[i::W]), np.ascontiguousarray(v[i::W]))
    cache = {}
    tables = {}
    while True:
        msg = conn.recv()
        if msg is None:
            break
        seed, n_deals, depth, opener, early, J, C, want_eval, use_cache = msg
        cl_all, va_all = data[seed]
        n = max(0, -(-(n_deals - i) // W))
        game = Game(depth, opener)
        if game.P not in tables:
            tables[game.P] = _share_table(game.P)
        key = (seed, n, opener)
        if use_cache and key not in cache:
            cache.clear()
            masks = [_winner_masks(game, va_all[s0:min(n, s0 + chunk), opener:6]) for s0 in range(0, n, chunk)]
            cache[key] = masks
        acc = None
        for ci, s0 in enumerate(range(0, n, chunk)):
            s1 = min(n, s0 + chunk)
            cl = cl_all[s0:s1]
            w = np.ones(s1 - s0)
            for seat, Je in early:
                w = w * (1.0 - Je[cl[:, seat]])
            if use_cache:
                wm, ws = cache[key][ci]
            else:
                wm, ws = _winner_masks(game, va_all[s0:s1, opener:6])
            keep = w > 0
            if not keep.all():
                cl, w, wm, ws = cl[keep], w[keep], wm[keep], ws[keep]
            if len(w) == 0:
                continue
            U = payoffs_cached(game, wm, ws, tables[game.P])
            part = sweep(game, cl[:, opener:6].astype(np.int64), U, w, J, C, want_eval)
            if acc is None:
                acc = part
            else:
                for k2 in acc:
                    for q in range(len(acc[k2])):
                        acc[k2][q] += part[k2][q]
        conn.send(acc)


class Runner:
    def __init__(self, pool_dir, seeds=(1, 2), workers=24, chunk=2048):
        import multiprocessing as mp
        self.W = workers
        self.conns, self.procs = [], []
        for i in range(workers):
            a, b = mp.Pipe()
            p = mp.Process(target=_worker, args=(b, pool_dir, seeds, i, workers, chunk), daemon=True)
            p.start()
            self.conns.append(a)
            self.procs.append(p)

    def run(self, seed, n_deals, depth, opener, early, J, C, want_eval=False, use_cache=True):
        for c in self.conns:
            c.send((seed, n_deals, depth, opener, early, J, C, want_eval, use_cache))
        parts = [p for p in (c.recv() for c in self.conns) if p is not None]
        acc = {k2: [x.copy() for x in parts[0][k2]] for k2 in parts[0]}
        for part in parts[1:]:
            for k2 in acc:
                for q in range(len(acc[k2])):
                    acc[k2][q] += part[k2][q]
        return acc

    def close(self):
        for c in self.conns:
            c.send(None)
        for p in self.procs:
            p.join()


def solve_subgame(runner, seed, n_train, depth, opener, early, cfr_iters=300, fp_iters=300,
                  target_gain=1e-4, log=None):
    """Equilibrium of one opener subgame on the training deals.

    Stage 1, CFR+ (cfr_iters): fast from scratch, but with more than two
    players its average strategy is not guaranteed to be an equilibrium and
    in practice it stalls a little above one (about 0.004 BB per decision at
    2 BB with eight players behind).
    Stage 2, damped best response from the CFR+ average (the method of
    solver_multiway.py and solver_fourway.py): every information set moves a
    step 1/(t + 10) toward its best response to the current strategies.
    Stops as soon as no player can gain more than target_gain BB per decision
    by deviating (checked every 25 iterations), when that gain has not
    improved by 10% over 100 iterations, or after fp_iters.
    Returns (strategy, iterations, gains)."""
    game = Game(depth, opener)
    k = game.k
    shapes = [(N,)] + [(1 << (q - 1), N) for q in range(1, k + 1)]
    rc = [np.zeros(sh) for sh in shapes]
    rf = [np.zeros(sh) for sh in shapes]
    avg = [np.zeros(sh) for sh in shapes]
    wsum = 0.0
    forced = [q for q in range(1, k + 1) if game.call_cost_zero(q)]

    def fix(strat):
        for q in forced:
            strat[q][:] = 1.0
        return strat

    def check(strat, t, stage):
        _, gains, _ = evaluate(runner, seed, n_train, depth, opener, early, strat)
        if log:
            log(f'  seed {seed} {stage} {t}: in-sample gain {max(gains):.6f} BB (by player {[round(g, 5) for g in gains]})')
        return gains

    for t in range(1, cfr_iters + 1):
        sig = fix([strategy_from_regret(rc[q], rf[q]) for q in range(k + 1)])
        d = runner.run(seed, n_train, depth, opener, early, sig[0], {q: sig[q] for q in range(1, k + 1)})['d']
        for q in range(k + 1):
            p = sig[q]
            rc[q] = np.maximum(rc[q] + (1 - p) * d[q], 0)
            rf[q] = np.maximum(rf[q] - p * d[q], 0)
        if t > cfr_iters // 4:
            wt = t - cfr_iters // 4
            for q in range(k + 1):
                avg[q] += wt * sig[q]
            wsum += wt
    strat = fix([a / wsum for a in avg])
    gains = check(strat, cfr_iters, 'cfr+')
    if max(gains) < target_gain:
        return strat, cfr_iters, gains
    history = [max(gains)]
    for t in range(1, fp_iters + 1):
        d = runner.run(seed, n_train, depth, opener, early, strat[0], {q: strat[q] for q in range(1, k + 1)})['d']
        step = 1.0 / (t + 10)
        for q in range(k + 1):
            br = (d[q] > 0).astype(float)
            # an information set nobody reaches keeps its strategy
            br = np.where(d[q] == 0, strat[q], br)
            strat[q] = strat[q] + step * (br - strat[q])
        strat = fix(strat)
        if t % 25 == 0:
            gains = check(strat, t, 'best-response')
            history.append(max(gains))
            if max(gains) < target_gain:
                return strat, cfr_iters + t, gains
            # stalled: no 10% improvement over the last 100 iterations
            if len(history) >= 5 and history[-1] > 0.9 * min(history[:-4]):
                return strat, cfr_iters + t, gains
    return strat, cfr_iters + fp_iters, gains


def evaluate(runner, seed, n_deals, depth, opener, early, strat, use_cache=True):
    """Margins (BB), their standard errors and every player's deviation gain
    for a strategy, on the first n_deals of a pool."""
    game = Game(depth, opener)
    k = game.k
    acc = runner.run(seed, n_deals, depth, opener, early, strat[0], {q: strat[q] for q in range(1, k + 1)},
                     want_eval=True, use_cache=use_cache)
    res, gains = {}, []
    for q in range(k + 1):
        r = acc['r'][q]
        rr = np.where(r > 0, r, 1.0)
        m = acc['d'][q] / rr
        se2 = np.maximum(acc['rdd2'][q] - 2 * m * acc['rd2'][q] + m * m * acc['r2'][q], 0) / (rr * rr)
        se = np.where(r > 0, np.sqrt(se2), np.inf)
        res[q] = dict(margin=m, se=se, reach=r)
        p = strat[q]
        g = (np.maximum(m, 0) - p * m) * r
        gains.append(float(g.sum() / max(r.sum(), 1e-12)))
    term = acc['term'][0]
    players = np.array([bin(m).count('1') + 1 for m in range(game.M)])
    by_size = {int(n): float(term[players == n].sum() / max(term.sum(), 1e-12)) for n in range(2, game.P + 1)}
    called = 1.0 - float(term[0] / max(term.sum(), 1e-12))
    return res, gains, dict(called=called, all_in_players=by_size)


def published_nodes(game):
    """(player, state) of the rows this solve publishes: the opener's jam
    (state None: the opener has one information set per hand) and each
    blind's call with nobody in yet (state 0)."""
    nodes = [(0, None)]
    for q in (game.k - 1, game.k):
        if q >= 1 and not game.call_cost_zero(q):  # PATCH: SB opener has no SB caller
            nodes.append((q, 0))
    return nodes


def node_gain(res, strat, q, state):
    m, r = res[q]['margin'], res[q]['reach']
    p = strat[q]
    if state is not None:
        m, r, p = m[state], r[state], p[state]
    return float(((np.maximum(m, 0) - p * m) * r).sum() / max(r.sum(), 1e-12))


def swing_profile(runner, seed, n_train, depth, opener, early, strat):
    """Every information set except the published ones replaced by its pure
    best response to the solved strategies. If a published answer keeps its
    sign under this profile too, the residual of the rarely reached nodes
    cannot be what decides it."""
    game = Game(depth, opener)
    res, _, _ = evaluate(runner, seed, n_train, depth, opener, early, strat)
    keep = {(q, st) for q, st in published_nodes(game)}
    out = [x.copy() for x in strat]
    for q in range(1, game.k + 1):
        if game.call_cost_zero(q):
            continue
        br = np.where(res[q]['margin'] > 0, 1.0, np.where(res[q]['margin'] < 0, 0.0, strat[q]))
        for st in range(br.shape[0]):
            if (q, st) not in keep:
                out[q][st] = br[st]
    return out


# ----------------------------------------------------------------- driver

def summarize(m1, se1, p1, m2, se2, p2, w1, w2):
    """Publication of one information set from two seeds (margins evaluated on
    the other seed's pool; w1, w2 the same under the swing profile). Returns
    (play, mixed dict, near_folds)."""
    play, mixed, folds = [], {}, []
    for i in range(N):
        pure_play = (p1[i] >= 0.995 and p2[i] >= 0.995 and m1[i] > 3 * se1[i] and m2[i] > 3 * se2[i]
                     and w1[i] > 3 * se1[i] and w2[i] > 3 * se2[i])
        pure_fold = (p1[i] <= 0.005 and p2[i] <= 0.005 and m1[i] < -3 * se1[i] and m2[i] < -3 * se2[i]
                     and w1[i] < -3 * se1[i] and w2[i] < -3 * se2[i])
        if pure_play:
            play.append(i)
        elif pure_fold:
            folds.append(i)
        else:
            mixed[CLASSES[i]] = round(float((p1[i] + p2[i]) / 2), 3)
    near = sorted(folds, key=lambda i: -(m1[i] + m2[i]))[:40]
    return [CLASSES[i] for i in play], mixed, [CLASSES[i] for i in near]


def cmd_solve(pool_dir, out_path, openers=None, depths=None, workers=24, n_train=1000000, n_eval=2000000):
    openers = openers or ['UTG', 'HJ', 'CO', 'BTN', 'SB']
    depths = depths or [12, 15, 20, 25]
    seeds = (1, 2)
    t0 = time.time()

    def log(msg):
        print(f'[{time.time() - t0:7.0f}s] {msg}', flush=True)

    runner = Runner(pool_dir, seeds, workers)
    results = json.load(open(out_path)) if os.path.exists(out_path) else dict(
        model='jam_fold_nash_chip_ev_nway_bb_ante_v1', ante_bb=ANTE, n_train=n_train, n_eval=n_eval,
        charts=[], strategies={}, solves=[])
    done = {(c['stack_depth'], c['opener']) for c in results['charts'] if c['node'] == 'fold_to_hero'}
    for depth in depths:
        for opener_name in openers:
            opener = SEATS9.index(opener_name)
            if (depth, opener_name) in done:
                continue
            log(f'{opener_name} {depth} BB')
            sol, ev, info, swings, sw = {}, {}, {}, {}, {}
            for s in seeds:
                early = [(e, np.array(results['strategies'][f'{depth}|{SEATS9[e]}|{s}'])) for e in range(opener)]
                sol[s], iters, g_in = solve_subgame(runner, s, n_train, depth, opener, early, log=log)
                res_in, _, _ = evaluate(runner, s, n_train, depth, opener, early, sol[s])
                g_pub = {f'{q}:{st}': round(node_gain(res_in, sol[s], q, st), 6)
                         for q, st in published_nodes(Game(depth, opener))}
                info[s] = dict(iterations=iters, in_sample_gain_bb=round(max(g_in), 6),
                               in_sample_gain_by_player=[round(g, 6) for g in g_in],
                               published_node_gain_bb=g_pub)
                swings[s] = swing_profile(runner, s, n_train, depth, opener, early, sol[s])
                results['strategies'][f'{depth}|{opener_name}|{s}'] = [round(float(x), 6) for x in sol[s][0]]
            for s in seeds:
                other = 2 if s == 1 else 1
                early = [(e, np.array(results['strategies'][f'{depth}|{SEATS9[e]}|{s}'])) for e in range(opener)]
                ev[s] = evaluate(runner, other, n_eval, depth, opener, early, sol[s], use_cache=False)
                sw[s] = evaluate(runner, other, n_eval, depth, opener, early, swings[s], use_cache=False)
            game = Game(depth, opener)
            results['solves'].append(dict(stack_depth=depth, opener=opener_name, seeds=info,
                                          held_out_gain_bb=round(max(ev[1][1] + ev[2][1]), 5),
                                          jam_outcomes=ev[1][2]))
            for q, hero in [(0, opener_name), (game.k - 1, 'SB'), (game.k, 'BB')]:
                if (q == 0 and hero != opener_name) or (q > 0 and game.call_cost_zero(q)):  # PATCH
                    continue
                # q = 0: the opener; a blind's row is its call with nobody in yet (state 0)
                pick = (lambda arr: arr) if q == 0 else (lambda arr: arr[0])
                e1, e2 = ev[1][0][q], ev[2][0][q]
                m1, se1, m2, se2 = pick(e1['margin']), pick(e1['se']), pick(e2['margin']), pick(e2['se'])
                p1, p2 = pick(sol[1][q]), pick(sol[2][q])
                w1, w2 = pick(sw[1][0][q]['margin']), pick(sw[2][0][q]['margin'])
                play, mixed, near = summarize(m1, se1, p1, m2, se2, p2, w1, w2)
                node_key = f'{q}:{None if q == 0 else 0}'
                node_gain_bb = max(info[1]['published_node_gain_bb'][node_key], info[2]['published_node_gain_bb'][node_key])
                pct = float(((p1 + p2) / 2 * COMBOS).sum() / COMBOS.sum() * 100)
                results['charts'].append(dict(
                    table_size=9, stack_depth=depth, opener=opener_name, hero_position=hero,
                    node='fold_to_hero' if q == 0 else f'facing_jam:{opener_name}',
                    pct=round(pct, 1), gain_bb=node_gain_bb,
                    subgame_gain_bb=max(info[1]['in_sample_gain_bb'], info[2]['in_sample_gain_bb']),
                    swing_max_bb=round(float(max(np.abs(w1 - m1).max(), np.abs(w2 - m2).max())), 4),
                    max_se_bb=round(float(max(se1.max(), se2.max())), 5),
                    play=','.join(play), mixed=mixed, near_folds=','.join(near),
                    margins={CLASSES[i]: round(float((m1[i] + m2[i]) / 2), 4) for i in range(N)},
                    se={CLASSES[i]: round(float(max(se1[i], se2[i])), 4) for i in range(N)}))
            json.dump(results, open(out_path, 'w'), indent=1)
            log(f'  saved {opener_name} {depth} BB: {info}')
    runner.close()


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'deals':
        cmd_deals(sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5]) if len(sys.argv) > 5 else 24)
    elif cmd == 'solve':
        openers = sys.argv[4].split(',') if len(sys.argv) > 4 and sys.argv[4] != '-' else None
        depths = [int(x) for x in sys.argv[5].split(',')] if len(sys.argv) > 5 and sys.argv[5] != '-' else None
        workers = int(sys.argv[6]) if len(sys.argv) > 6 else 24
        cmd_solve(sys.argv[2], sys.argv[3], openers, depths, workers)
    else:
        raise SystemExit(__doc__)
